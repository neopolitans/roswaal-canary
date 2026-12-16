/**
 * Assets downloaded through Sign in with Roblox: the meshes and images a
 * place refers to, kept so they can be drawn. Needs no Node: the daemon and
 * the website's worker both run it, each with its own shelf.
 *
 * - **Where.** A shelf the host gives. The daemon's (`projectShelf.ts`) is
 *   the project's `.roswaal/assets/`, out of Git, with a list of the folders
 *   holding copies so signing out can delete them all. The website's
 *   (`browserShelf.ts`) is one folder in the site's own browser storage,
 *   shared by every project opened in that browser and never written into a
 *   project.
 * - **What is fetched.** The Assets API (`asset:read`) names the creator
 *   first: Roblox's own assets (user 1, and its two official groups) are
 *   recorded as skipped and never downloaded, as the Privacy Policy says.
 *   Then asset delivery (`legacy-asset:manage`) gives the asset's type and a
 *   download address. Only the types the Place Editor draws are downloaded
 *   (DRAWN_ASSET_TYPES: images, meshes, decals, unions' geometry); any other
 *   -- audio above all, which Roblox's terms keep on Roblox -- is recorded as
 *   skipped (independent review, 9 Dec 2026). The address must be HTTPS on
 *   one of Roblox's download servers (`isRobloxCdn`), before and after any
 *   redirect (CASA 5.1). They are not sent the token. Each download is
 *   size-limited.
 * - **How long.** An asset unused for 30 days is deleted. Clear deletes what
 *   the shelf holds for the project (on the website, everything). Signing
 *   out, or losing access, deletes everything everywhere.
 *
 * Never sold, never put back online, never used to train AI: nothing here
 * sends an asset anywhere.
 */

import { readLimited } from "../../../../server/download.js";
import { HttpError, UserError } from "../../../../server/errors.js";

/** Where a project's downloads are kept, on the daemon. */
export const ASSET_FOLDER = ".roswaal/assets";
/** The most one asset may be. Meshes and images are a few MiB at most. */
export const LARGEST_ASSET = 32 * 1024 * 1024;
/** The most assets one request may ask for. */
export const ASSET_BUDGET = 64;
/** The most one request may ask about, when nothing is downloaded. */
export const HELD_BUDGET = 2048;
/** An asset unused this long is deleted. */
export const UNUSED_DAYS = 30;
/** Roblox's own account: what it made is never downloaded. */
export const ROBLOX_USER_ID = "1";
/**
 * Roblox's own groups, as its groups API gives them (9 Dec 2026): 7,
 * "Roblox", and 1200769, "Official Group of Roblox", both verified and both
 * owned by Roblox's Games account. What they made is Roblox's, as user 1's is.
 */
export const ROBLOX_GROUP_IDS: readonly string[] = ["7", "1200769"];
/**
 * The asset types the Place Editor draws, by Roblox's AssetType numbers:
 * Image (1), Mesh (4), Decal (13, for the image it names) and SolidModel
 * (39, a union's geometry). Nothing else is downloaded.
 */
export const DRAWN_ASSET_TYPES: ReadonlySet<number> = new Set([1, 4, 13, 39]);

const ASSETS_API = "https://apis.roblox.com/assets/v1/assets/";
const DELIVERY_API = "https://apis.roblox.com/asset-delivery-api/v1/assetId/";
const REQUEST_MS = 20_000;
/** Calls to Roblox under way at once, from every loader together. */
export const IN_FLIGHT = 4;
/** Times one call is tried again after Roblox says to slow down. */
export const RETRIES = 3;
/** The longest Roswaal waits before trying again, whatever Roblox says. */
export const LONGEST_WAIT_MS = 30_000;
const DAY_MS = 24 * 60 * 60_000;

/** What is known about one asset. */
export interface AssetRecord {
	assetId: string;
	/** Roblox's asset type: 1 an image, 4 a mesh, 13 a decal. */
	assetTypeId?: number;
	creatorUserId?: string;
	/** Not downloaded, and why. */
	skipped?: "roblox-made" | "not-drawn";
	size?: number;
	fetched: number;
	used: number;
}

/**
 * How one asked-for asset came out. Stopped: another project was opened, or
 * Clear pressed, before it came; the editor asks for no more.
 */
export type AssetOutcome =
	| { state: "ready"; assetTypeId?: number }
	| { state: "skipped"; reason: "roblox-made" | "not-drawn" }
	| { state: "failed"; reason: string }
	| { state: "stopped" };

/** A download given up: see `fetchAll`'s `open`. */
class Stopped extends Error {}

/**
 * Where downloads are kept. `root` is the open project's: the daemon keeps
 * each project's apart, the website keeps one shelf for the browser and
 * passes over it. Ids reaching a shelf are always digits.
 */
export interface AssetShelf {
	/** Where copies are kept, for the editor to say: the project's folder, or this browser. */
	readonly kept: "project" | "browser";
	record(root: string, id: string): Promise<AssetRecord | null>;
	/** Writes the record, and the bytes when there are any. */
	keep(root: string, record: AssetRecord, bytes?: Uint8Array): Promise<void>;
	bytes(root: string, id: string): Promise<Uint8Array | null>;
	records(root: string): Promise<AssetRecord[]>;
	/** Deletes one asset, its bytes and its record. */
	remove(root: string, id: string): Promise<void>;
	/** Deletes what is kept for this project: on the website, everything. */
	clear(root: string): Promise<void>;
	/** Deletes every copy kept anywhere: for signing out, and for lost access. */
	clearEverywhere(): Promise<void>;
}

/** An address's scheme and host, and nothing of its path or query. */
function hostOf(address: unknown): string {
	try {
		const url = new URL(String(address));
		return `${url.protocol}//${url.hostname}`;
	} catch {
		return "no address";
	}
}

/**
 * Whether an address is one of Roblox's download servers, over HTTPS: the only
 * places an asset is fetched from. Its CDN, `rbxcdn.com`, and
 * `contentdelivery.roblox.com`, which asset delivery hands out for some
 * Creator Marketplace meshes (seen 13 Nov 2026). Named exactly rather than
 * all of `roblox.com`.
 */
export function isRobloxCdn(address: string): boolean {
	try {
		const url = new URL(address);
		return (
			url.protocol === "https:" &&
			(url.hostname === "rbxcdn.com" ||
				url.hostname.endsWith(".rbxcdn.com") ||
				url.hostname === "contentdelivery.roblox.com")
		);
	} catch {
		return false;
	}
}

/** Whether a text is an asset id, as every shelf may assume. */
const isAssetId = (id: string) => /^\d{1,20}$/.test(id);

export interface AssetCacheOptions {
	/** An access token from the sign-in, refreshed as it needs. */
	token: () => Promise<string>;
	shelf: AssetShelf;
	fetch?: typeof fetch;
	now?: () => number;
	/** Waits `ms`: a test's own clock passes one that does not. */
	sleep?: (ms: number) => Promise<void>;
}

/**
 * How long a `Retry-After` header asks to wait, in milliseconds: seconds, or
 * an HTTP date. Null where there is none or it cannot be read.
 */
export function retryAfterMs(header: string | null, now: number): number | null {
	if (!header) return null;
	const text = header.trim();
	if (/^\d+$/.test(text)) return Number(text) * 1000;
	const at = Date.parse(text);
	return Number.isNaN(at) ? null : Math.max(0, at - now);
}

export class AssetCache {
	private readonly token: () => Promise<string>;
	private readonly shelf: AssetShelf;
	private readonly fetch: typeof fetch;
	private readonly now: () => number;
	/** Downloads under way, so two requests for one asset share one. */
	private readonly pending = new Map<string, Promise<AssetOutcome>>();

	constructor(options: AssetCacheOptions) {
		this.token = options.token;
		this.shelf = options.shelf;
		// Called on its own, never as this object's method: a browser refuses that
		// ("Illegal invocation"), where Node does not mind.
		this.fetch = options.fetch ?? ((input, init) => fetch(input, init));
		this.now = options.now ?? Date.now;
		this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
	}

	get kept(): "project" | "browser" {
		return this.shelf.kept;
	}

	/** Clears so far: a download one overtook is neither kept nor carried on. */
	private clears = 0;

	/**
	 * Makes sure each asset is here: downloaded unless it already is, or is
	 * Roblox's own. Up to `ASSET_BUDGET` at once; one that fails is said so
	 * and the rest go on. `open`: whether the project that asked is still
	 * the open one. Once it is not, or once Clear is pressed, no more calls go
	 * to Roblox for these, nothing more is kept, and the rest are stopped.
	 */
	async fetchAll(
		root: string,
		ids: readonly string[],
		open: () => boolean = () => true,
	): Promise<Record<string, AssetOutcome>> {
		if (ids.length > ASSET_BUDGET) {
			throw new UserError(`At most ${ASSET_BUDGET} assets can be asked for at once.`);
		}
		await this.expire(root);
		const clears = this.clears;
		const going = () => this.clears === clears && open();
		const out: Record<string, AssetOutcome> = {};
		for (const id of new Set(ids)) {
			if (!going()) {
				out[id] = { state: "stopped" };
				continue;
			}
			try {
				out[id] = await this.fetchShared(root, id, going);
			} catch (err) {
				out[id] =
					err instanceof Stopped
						? { state: "stopped" }
						: { state: "failed", reason: err instanceof Error ? err.message : String(err) };
			}
		}
		return out;
	}

	/**
	 * One request, saying which step and which host when it never got an
	 * answer. A browser says only "Failed to fetch" for a request it stopped
	 * (its security policy, a missing CORS header, the network), which names
	 * neither. The host alone: a download address is a signed link.
	 */
	private async reach(
		what: string,
		url: string,
		going: () => boolean,
		headers?: HeadersInit,
	): Promise<Response> {
		for (let attempt = 0; ; attempt++) {
			const response = await this.paced(async () => {
				// Stopped while it waited its turn: Roblox is not asked.
				if (!going()) throw new Stopped();
				try {
					return await this.fetch(url, {
						...(headers ? { headers } : {}),
						signal: AbortSignal.timeout(REQUEST_MS),
					});
				} catch (err) {
					if (err instanceof DOMException && err.name === "TimeoutError")
						throw new HttpError(504, `${what} did not answer in time (${hostOf(url)}).`);
					if (err instanceof TypeError)
						throw new HttpError(
							502,
							`${what} could not be reached (${hostOf(url)}): ${err.message}`,
						);
					throw err;
				}
			});
			// Too many requests, or too busy: every call waits as long as Roblox
			// asks (or longer each time it does not say), then this one again.
			if ((response.status !== 429 && response.status !== 503) || attempt >= RETRIES)
				return response;
			const asked = retryAfterMs(response.headers.get("Retry-After"), this.now());
			const wait = Math.min(LONGEST_WAIT_MS, asked ?? 1000 * 2 ** attempt);
			this.pausedUntil = Math.max(this.pausedUntil, this.now() + wait);
			await response.body?.cancel().catch(() => undefined);
		}
	}

	private readonly sleep: (ms: number) => Promise<void>;
	/** When Roblox last asked to slow down, the time every call waits for. */
	private pausedUntil = 0;
	private slotsFree = IN_FLIGHT;
	private readonly slotQueue: (() => void)[] = [];

	/** `call` once Roblox has not asked to wait and one of `IN_FLIGHT` calls is free. */
	private async paced<T>(call: () => Promise<T>): Promise<T> {
		for (let left = this.pausedUntil - this.now(); left > 0; left = this.pausedUntil - this.now())
			await this.sleep(left);
		if (this.slotsFree > 0) this.slotsFree--;
		else await new Promise<void>((resolve) => this.slotQueue.push(resolve));
		try {
			return await call();
		} finally {
			const next = this.slotQueue.shift();
			if (next) next();
			else this.slotsFree++;
		}
	}

	/**
	 * Which of `ids` are kept already, asking Roblox nothing: ready, or skipped
	 * as Roblox's own. One not kept is left out. Counts as a use, as `fetchAll`
	 * does. The editor asks this first, so what is here draws before anything
	 * downloads.
	 */
	async held(root: string, ids: readonly string[]): Promise<Record<string, AssetOutcome>> {
		if (ids.length > HELD_BUDGET) {
			throw new UserError(`At most ${HELD_BUDGET} assets can be asked about at once.`);
		}
		const out: Record<string, AssetOutcome> = {};
		for (const id of new Set(ids)) {
			if (!isAssetId(id)) continue;
			const known = await this.shelf.record(root, id);
			if (!known) continue;
			if (known.skipped) {
				out[id] = { state: "skipped", reason: known.skipped };
				continue;
			}
			await this.shelf.keep(root, { ...known, used: this.now() });
			out[id] = {
				state: "ready",
				...(known.assetTypeId !== undefined ? { assetTypeId: known.assetTypeId } : {}),
			};
		}
		return out;
	}

	private fetchShared(root: string, id: string, going: () => boolean): Promise<AssetOutcome> {
		const key = `${root}\0${id}`;
		const under = this.pending.get(key);
		if (under) return under;
		const started = this.fetchOne(root, id, going).finally(() => this.pending.delete(key));
		this.pending.set(key, started);
		return started;
	}

	private async fetchOne(root: string, id: string, going: () => boolean): Promise<AssetOutcome> {
		if (!isAssetId(id)) throw new UserError(`"${id.slice(0, 24)}" is not an asset id.`);
		/** Kept only while still wanted: after a Clear, it would be back. */
		const keep = (record: AssetRecord, bytes?: Uint8Array) => {
			if (!going()) throw new Stopped();
			return this.shelf.keep(root, record, bytes);
		};
		const known = await this.shelf.record(root, id);
		if (known?.skipped) return { state: "skipped", reason: known.skipped };
		if (known) {
			await this.shelf.keep(root, { ...known, used: this.now() });
			return { state: "ready", assetTypeId: known.assetTypeId };
		}

		const bearer = { Authorization: `Bearer ${await this.token()}` };
		// Who made it, first: Roblox's own assets are not downloaded.
		const info = await this.reach("Roblox's Assets API", `${ASSETS_API}${id}`, going, bearer);
		if (!info.ok)
			throw new HttpError(502, `Roblox would not say what asset ${id} is (${info.status}).`);
		const about = (await info.json()) as {
			creationContext?: { creator?: { userId?: string; groupId?: string } };
		};
		const creatorUserId = about.creationContext?.creator?.userId;
		const creatorGroupId = about.creationContext?.creator?.groupId;
		const now = this.now();
		if (
			creatorUserId === ROBLOX_USER_ID ||
			(creatorGroupId !== undefined && ROBLOX_GROUP_IDS.includes(String(creatorGroupId)))
		) {
			await keep({
				assetId: id,
				creatorUserId,
				skipped: "roblox-made",
				fetched: now,
				used: now,
			});
			return { state: "skipped", reason: "roblox-made" };
		}

		const delivery = await this.reach(
			"Roblox's asset delivery",
			`${DELIVERY_API}${id}`,
			going,
			bearer,
		);
		if (!delivery.ok)
			throw new HttpError(502, `Roblox would not hand over asset ${id} (${delivery.status}).`);
		const { location, assetTypeId } = (await delivery.json()) as {
			location?: unknown;
			assetTypeId?: unknown;
		};
		// A type the Place Editor does not draw: never downloaded, and not asked for again.
		if (typeof assetTypeId === "number" && !DRAWN_ASSET_TYPES.has(assetTypeId)) {
			await keep({
				assetId: id,
				assetTypeId,
				...(creatorUserId ? { creatorUserId } : {}),
				skipped: "not-drawn",
				fetched: now,
				used: now,
			});
			return { state: "skipped", reason: "not-drawn" };
		}
		if (typeof location !== "string" || !isRobloxCdn(location)) {
			// The host alone: the rest of the address is a signed link, and not repeated.
			throw new HttpError(
				502,
				`Asset ${id}'s download address is not Roblox's (${hostOf(location)}).`,
			);
		}
		// The CDN gets no token, and wherever it redirects must be Roblox's too.
		const download = await this.reach("The download", location, going);
		if (download.url && !isRobloxCdn(download.url)) {
			await download.body?.cancel().catch(() => undefined);
			throw new HttpError(502, `Asset ${id} was redirected away from Roblox.`);
		}
		if (!download.ok)
			throw new HttpError(502, `Asset ${id} could not be downloaded (${download.status}).`);
		const bytes = await readLimited(download, LARGEST_ASSET, `Asset ${id}`);
		await keep(
			{
				assetId: id,
				...(typeof assetTypeId === "number" ? { assetTypeId } : {}),
				...(creatorUserId ? { creatorUserId } : {}),
				size: bytes.length,
				fetched: now,
				used: now,
			},
			bytes,
		);
		return { state: "ready", ...(typeof assetTypeId === "number" ? { assetTypeId } : {}) };
	}

	/**
	 * One downloaded asset's bytes and type, or null when it is not here (or was
	 * skipped as Roblox's own). Reads only: it does not count as a use, which
	 * `fetchAll` records.
	 */
	async read(
		root: string,
		id: string,
	): Promise<{ assetTypeId?: number; bytes: Uint8Array } | null> {
		if (!isAssetId(id)) return null;
		const record = await this.shelf.record(root, id);
		if (!record || record.skipped) return null;
		const bytes = await this.shelf.bytes(root, id);
		if (!bytes) return null;
		return {
			...(record.assetTypeId !== undefined ? { assetTypeId: record.assetTypeId } : {}),
			bytes,
		};
	}

	/** How many assets are kept for this project (on the website, in all), and how many bytes. Reads only. */
	async summary(root: string): Promise<{ count: number; bytes: number }> {
		let count = 0;
		let bytes = 0;
		for (const record of await this.shelf.records(root)) {
			if (record.skipped) continue;
			count++;
			bytes += record.size ?? 0;
		}
		return { count, bytes };
	}

	/** Deletes what has gone unused for `UNUSED_DAYS`. */
	async expire(root: string): Promise<number> {
		const before = this.now() - UNUSED_DAYS * DAY_MS;
		let gone = 0;
		for (const record of await this.shelf.records(root)) {
			if (record.used >= before || !isAssetId(record.assetId)) continue;
			await this.shelf.remove(root, record.assetId);
			gone++;
		}
		return gone;
	}

	/** Deletes the project's downloads: on the website, every download in this browser. Stops those under way. */
	clear(root: string): Promise<void> {
		this.clears++;
		return this.shelf.clear(root);
	}

	/** Deletes every download kept anywhere: for signing out, and for lost access. Stops those under way. */
	clearEverywhere(): Promise<void> {
		this.clears++;
		return this.shelf.clearEverywhere();
	}
}
