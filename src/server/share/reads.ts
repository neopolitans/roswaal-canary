/**
 * What a device that was let in may read, and all of it: six questions, each a
 * function of its own that passes on only what it names. The door
 * (`door.ts`) is given this and never the session or its routes, so there is
 * no way from it to any other.
 *
 * Beside what a second view of this computer's own may read, less:
 *
 * - **the place the editor shows, and no other file.** Which that is the
 *   editor says, as it tells its views.
 * - **assets the place names, and no others.** What was downloaded for the
 *   project came through your sign-in with Roblox, and a device asks by
 *   number: one the open place does not name is answered as not there. Nothing
 *   is ever downloaded for a device.
 * - **nothing of whose it is**: not the project's folder, not which of its
 *   files writes a script, not who is signed in.
 */

import { assetIdOf, decalImageOf } from "../../core/rbx/browse.js";
import type { ContentValue, RbxDocument } from "../../core/rbx/dom.js";
import { HttpError } from "../errors.js";
import type { ApiSession } from "../routes.js";

/** What the editor shows, as it told its views: the version, and the model file where it is one. */
export interface Shown {
	stamp: string;
	model: string | null;
}
type Asked = Readonly<Record<string, string | undefined>>;

export interface ShareReads {
	place(asked: Asked, shown: Shown): Promise<unknown>;
	scene(asked: Asked, shown: Shown, viewer: string): Promise<unknown>;
	terrain(asked: Asked, shown: Shown): Promise<unknown>;
	roblox(): Promise<unknown>;
	asset(id: string, shown: Shown): Promise<unknown>;
	held(ids: readonly string[], shown: Shown): Promise<unknown>;
}

const NOT_SHOWN = "The editor shows another place now.";

/** `place.rbxl` of `place.rbxl:12ab`. */
const fileOf = (stamp: string): string => stamp.slice(0, Math.max(0, stamp.lastIndexOf(":")));

/** A value as text: a string's bytes, or a Content's address. None for one too long to be an address. */
function wordsOf(value: unknown): string | undefined {
	if (value instanceof Uint8Array)
		return value.byteLength > LONGEST ? undefined : Buffer.from(value).toString("latin1");
	if (typeof value === "object" && value !== null)
		return (value as Partial<ContentValue>).uri?.slice(0, LONGEST);
	return typeof value === "string" && value.length <= LONGEST ? value : undefined;
}
const LONGEST = 200;
/** A Decal's kind of asset, whose file only names its image. */
const DECAL = 13;

/** Every asset that a value of the document names. Not what only its scripts write. */
export function assetsNamed(doc: RbxDocument): Set<string> {
	const found = new Set<string>();
	for (const { props } of doc.instances)
		for (const [name, { value }] of props) {
			const words = name === "Source" ? undefined : wordsOf(value);
			const id = words === undefined ? undefined : assetIdOf(words.trim());
			if (id) found.add(id);
		}
	return found;
}

export function shareReads(session: ApiSession): ShareReads {
	const { routes } = session;
	const [place, scene, terrain, roblox, asset, held] = [
		"GET /place",
		"GET /place/scene",
		"GET /place/terrain",
		"GET /roblox",
		"GET /roblox/asset",
		"POST /roblox/assets/held",
	].map((name) => routes[name]);

	const isShown = (stamp: string | undefined, shown: Shown): string => {
		if (stamp === undefined || fileOf(stamp) !== fileOf(shown.stamp))
			throw new HttpError(409, NOT_SHOWN);
		return stamp;
	};

	// Those of the version asked about last; a Decal names its image in a file of its own.
	let named: { of: string; ids: Set<string>; images: Set<string> } | null = null;
	const names = async ({ stamp, model }: Shown) => {
		if (named?.of !== stamp) {
			const doc = await session.placeShown(model);
			named = { of: stamp, ids: doc ? assetsNamed(doc) : new Set(), images: new Set() };
		}
		return named;
	};

	return {
		async place({ known, outline }, { model }) {
			const said = (await place({
				query: { known, outline, ...(model === null ? {} : { file: model }) },
				body: undefined,
			})) as Record<string, unknown>;
			// The parts a second view reads, by name: what is added to that answer later does not go out by itself.
			const { file, stamp, unchanged, sameOutline, model: facts } = said;
			return {
				...{ file, stamp, scripts: {} },
				...("outline" in said ? { outline: said.outline } : {}),
				...(unchanged ? { unchanged } : {}),
				...(sameOutline ? { sameOutline } : {}),
				...(facts ? { model: { unread: [], copyOnly: false } } : {}),
			};
		},
		scene: async ({ stamp, since }, shown, viewer) =>
			scene({ query: { stamp: isShown(stamp, shown), since, viewer }, body: undefined }),
		terrain: async ({ stamp }, shown) =>
			terrain({ query: { stamp: isShown(stamp, shown) }, body: undefined }),
		async roblox() {
			const said = (await roblox({ query: {}, body: undefined })) as Record<string, unknown>;
			return {
				available: said.available === true,
				downloads: said.downloads === true,
				signedIn: said.signedIn === true,
			};
		},
		async asset(id, shown) {
			const { ids, images } = await names(shown);
			if (!ids.has(id) && !images.has(id)) return { available: true, found: false };
			const said = (await asset({ query: { id }, body: undefined })) as {
				data?: Uint8Array;
				assetTypeId?: number;
			};
			// Only of one the place names itself, so that none leads on to a third.
			if (said.data && said.assetTypeId === DECAL && ids.has(id)) {
				const image = decalImageOf(said.data);
				if (image) images.add(image);
			}
			return said;
		},
		async held(asked, shown) {
			const { ids, images } = await names(shown);
			const own = asked.filter((id) => ids.has(id) || images.has(id));
			return own.length === 0 ? { assets: {} } : held({ query: {}, body: { ids: own } });
		},
	};
}
