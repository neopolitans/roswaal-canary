/**
 * The images a place's Decals and Textures show, from what Sign in with Roblox
 * has downloaded: asked of the daemon, which fetches what the project lacks,
 * then read back and decoded for the GPU.
 *
 * A Decal *asset* (type 13) is not an image: it is a small model whose Decal
 * names the image it shows. Its own `Texture` is followed to that image, which
 * is downloaded in turn. An image asset (type 1) is the picture itself.
 *
 * Nothing is asked of anyone who is not signed in; their places keep the box
 * faces they have always had.
 */

import { api } from "../../../../app/api.js";
import { fromBase64 } from "../../../../core/base64.js";
import { assetIdOf } from "../../../../core/rbx/browse.js";
import { robloxApi } from "../robloxApi.js";
import type { NotAsked } from "./assetProgress.js";

/** Roblox's asset types for what a Decal or Texture can name. */
const IMAGE_TYPE = 1;
const DECAL_TYPE = 13;
/**
 * Downloads asked for in one request: small, so each lands and draws while
 * the rest download. The host takes up to 64.
 */
const BATCH = 16;
/** Kept copies asked about in one request: nothing is downloaded, so many at once. */
const HELD_BATCH = 1024;

/** Where a stage of `ensure` came from: kept already, or downloaded just now. */
export type Landed = "held" | "downloaded";

/** The image a Decal asset's model names, from its bytes as text. */
export function decalImageOf(bytes: Uint8Array): string | undefined {
	const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
	// An XML model's <url>, or a binary model's string; either way one of the two link forms.
	const found = /(rbxassetid:\/\/\d+|https?:\/\/(?:www\.)?roblox\.com\/\/?asset\/?\?id=\d+)/i.exec(
		text,
	);
	return found ? assetIdOf(found[1]) : undefined;
}

/** Why each asset that failed to download did, by id, for the progress card and the console. */
const failures = new Map<string, string>();
const failureListeners = new Set<() => void>();
let failureList: { reason: string; count: number; example: string }[] = [];

/** A reason without its asset's id, so the same failure counts once whatever the asset. */
export function generalReason(reason: string): string {
	return reason
		.replace(/\basset \d+/gi, "an asset")
		.replace(/\s+/g, " ")
		.trim();
}

function noteFailures(): void {
	const grouped = new Map<string, { count: number; example: string }>();
	for (const [id, reason] of failures) {
		const at = grouped.get(reason);
		if (at) at.count++;
		else grouped.set(reason, { count: 1, example: id });
	}
	failureList = [...grouped]
		.map(([reason, { count, example }]) => ({ reason, count, example }))
		.sort((a, b) => b.count - a.count);
	for (const listener of failureListeners) listener();
}

/** Why downloads failed, commonest first, with an asset each happened to. */
export function downloadFailures(): { reason: string; count: number; example: string }[] {
	return failureList;
}

export function onDownloadFailures(listener: () => void): () => void {
	failureListeners.add(listener);
	return () => failureListeners.delete(listener);
}

/**
 * Makes sure `ids` are here, and answers with those that are. Kept copies
 * first, asking Roblox nothing, so they draw at once; then the rest are
 * downloaded in small batches. `landed` hears each stage as it comes, so a
 * loader draws as assets arrive rather than once all have. A batch the host
 * refuses as a whole fails its own ids, not the rest.
 *
 * Stops once another project is opened, or the host stops a batch (Clear):
 * nothing more is asked for, and nothing that comes after is handed over.
 */
export async function ensure(
	ids: string[],
	landed?: (ready: string[], from: Landed) => Promise<void>,
): Promise<Set<string>> {
	const ready = new Set<string>();
	const project = api.projectRoot();
	const moved = () => api.projectRoot() !== project;
	const settle = async (got: string[], from: Landed) => {
		for (const id of got) {
			ready.add(id);
			failures.delete(id);
		}
		if (got.length > 0) await landed?.(got, from);
	};

	// What is kept already, and Roblox's own, need no download.
	const known = new Set<string>();
	for (let at = 0; at < ids.length && !moved(); at += HELD_BATCH) {
		try {
			const { assets } = await robloxApi.heldAssets(ids.slice(at, at + HELD_BATCH));
			if (moved()) return ready;
			const here: string[] = [];
			for (const [id, outcome] of Object.entries(assets)) {
				known.add(id);
				if (outcome.state === "ready") here.push(id);
			}
			await settle(here, "held");
		} catch {
			// A host without the question: every id is asked for below, as before.
		}
	}

	const missing = ids.filter((id) => !known.has(id));
	for (let at = 0; at < missing.length && !moved(); at += BATCH) {
		const batch = missing.slice(at, at + BATCH);
		const got: string[] = [];
		let stopped = false;
		try {
			const { assets } = await robloxApi.fetchAssets(batch);
			for (const [id, outcome] of Object.entries(assets)) {
				if (outcome.state === "ready") got.push(id);
				else if (outcome.state === "failed") failures.set(id, generalReason(outcome.reason));
				else if (outcome.state === "stopped") stopped = true;
			}
		} catch (err) {
			const reason = generalReason(err instanceof Error ? err.message : String(err));
			for (const id of batch) failures.set(id, reason);
		}
		if (moved()) return ready;
		await settle(got, "downloaded");
		if (stopped) break;
	}
	noteFailures();
	if (failureList.length > 0)
		console.warn(
			"Roswaal: assets that did not download, by reason",
			failureList.map((f) => `${f.count}× ${f.reason} (e.g. ${f.example})`),
		);
	return ready;
}

/** Why nothing can be asked of the daemon now; null while someone is signed in. */
export async function notAsked(): Promise<NotAsked | null> {
	const status = await robloxApi.status().catch(() => null);
	if (!status) return "offline";
	if (!status.available || status.downloads === false) return "unavailable";
	return status.signedIn ? null : "sign-in";
}

/** One downloaded asset's bytes and type, or null. */
export async function bytesOf(
	id: string,
): Promise<{ assetTypeId?: number; bytes: Uint8Array } | null> {
	const answer = await robloxApi.asset(id);
	if (!answer.found || !answer.data) return null;
	return { assetTypeId: answer.assetTypeId, bytes: fromBase64(answer.data) };
}

/**
 * Each of `assets` as a decoded image, handed to `show` as it arrives. A
 * Decal asset is followed to its image. Nothing happens unless someone is
 * signed in with Roblox; the answer is why not, or null.
 */
export async function loadImages(
	assets: readonly string[],
	show: (asset: string, image: ImageBitmap) => void,
): Promise<NotAsked | null> {
	// Only Roblox's ids, which are numbers: a benchmark's own is handed to the viewer, never asked for.
	const roblox = assets.filter((a) => /^\d+$/.test(a));
	if (roblox.length === 0) return null;
	const why = await notAsked();
	if (why) return why;
	const unique = [...new Set(roblox)];

	const draw = async (asked: string, bytes: Uint8Array) => {
		try {
			// Its colours as they are, not multiplied by its alpha: both renderers
			// take them so, and undoing the multiply later is lossy at faint edges
			// and, in WebGL2, a copy on the page's own thread.
			const bitmap = await createImageBitmap(new Blob([bytes as BlobPart]), {
				premultiplyAlpha: "none",
			});
			show(asked, bitmap);
		} catch {
			// Not an image a browser can read: that face keeps its box colour.
		}
	};

	// An image is drawn as it arrives; a Decal asset once the image it names has.
	const decals = new Map<string, string[]>();
	const held = new Map<string, Uint8Array>();
	await ensure(unique, async (ready) => {
		for (const id of ready) {
			const got = await bytesOf(id);
			if (!got) continue;
			if (got.assetTypeId === DECAL_TYPE) {
				const image = decalImageOf(got.bytes);
				if (image) decals.set(image, [...(decals.get(image) ?? []), id]);
			} else if (got.assetTypeId === undefined || got.assetTypeId === IMAGE_TYPE) {
				held.set(id, got.bytes);
				await draw(id, got.bytes);
			}
		}
	});
	const inner = [...decals.keys()].filter((id) => !held.has(id));
	if (inner.length > 0) {
		await ensure(inner, async (ready) => {
			for (const id of ready) {
				const got = await bytesOf(id);
				if (got) held.set(id, got.bytes);
			}
		});
	}
	for (const [image, asked] of decals) {
		const bytes = held.get(image);
		if (bytes) for (const id of asked) await draw(id, bytes);
	}
	return null;
}
