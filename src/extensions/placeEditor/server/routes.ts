/**
 * The Place Editor's routes: the scene it draws, and Sign in with Roblox,
 * which fetches the meshes and images a place names.
 *
 * They join the session's route table through `src/extensions/server.ts`, so
 * the daemon and the website serve them alike. Both hosts load this file, so
 * it imports the sign-in and the downloads as types only: those are the
 * daemon's, made in `../daemon.ts`, and need Node.
 */

import { isModelFile, stampFile } from "../../../core/rbx/modelName.js";
import { isPlacesOwn, sketchFolders } from "../../../core/rbx/sketchPlace.js";
import { sketchesFromStudio, sketchFromStudio } from "../../../core/sketches/fromStudio.js";
import { readSketch, sketchMark, writeSketch } from "../../../core/sketches/sketchFile.js";
import { handOver } from "../../../core/wire.js";
import { HttpError, UserError } from "../../../server/errors.js";
import { fields, query, type RouteRequest, text } from "../../../server/request.js";
import type { RobloxAccount } from "../../../server/roblox/signin.js";
import type { LoadedPlace } from "../../../server/routes.js";
import { readSketches, sketchesOf, writeSketches } from "../../../server/sketches.js";
import type { ExtensionContext } from "../../server.js";
import { isolateLight, modelScene } from "../core/isolate.js";
import { type LightingParams, readLighting } from "../core/lighting.js";
import { type PlaceScene, SCENE_KINDS } from "../core/scene.js";
import { type TerrainChunks, terrainChunks, terrainRayHit } from "../core/terrainRay.js";
import { terrainData, terrainOf } from "../core/terrainScene.js";
import type { AssetOutcome } from "./roblox/assets.js";
import { PlaceScenes } from "./scenes.js";

/** The downloads' side of Sign in with Roblox, as the routes use it. */
export interface RobloxAssets {
	/** `open`: whether the project that asked is still open; once not, the rest stop. */
	fetchAll(
		root: string,
		ids: readonly string[],
		open?: () => boolean,
	): Promise<Record<string, AssetOutcome>>;
	held(root: string, ids: readonly string[]): Promise<Record<string, AssetOutcome>>;
	summary(root: string): Promise<{ count: number; bytes: number }>;
	clear(root: string): Promise<void>;
	/** `bytes` are read anew for each asking and kept by no one: the answer gives them away. */
	read(root: string, id: string): Promise<{ assetTypeId?: number; bytes: Uint8Array } | null>;
	/** Where copies are kept: the project's folder (the daemon), or this browser (the website). */
	readonly kept: "project" | "browser";
}

/**
 * What a host gives the Place Editor: the daemon and the website pass both. A
 * host passing neither has the Roblox routes answer 501 or `available: false`.
 */
export interface PlaceEditorCapabilities {
	/**
	 * Sign in with Roblox. The sign-in and its tokens stay on this computer
	 * (`src/server/roblox/signin.ts`).
	 */
	roblox?: RobloxAccount;
	/** What Sign in with Roblox downloads, kept in the project or the browser: `roblox/assets.ts`. */
	robloxAssets?: RobloxAssets;
}

type RouteHandler = (req: RouteRequest) => Promise<unknown>;

/** Each grid's chunks for `GET /place/terrain/hit`, kept while the place's version holds the grid. */
const gridChunks = new WeakMap<Uint8Array, TerrainChunks>();

/** Three numbers written `x,y,z`, or undefined. */
function vector3Of(v: string | undefined): number[] | undefined {
	const n = (v ?? "").split(",").map(Number);
	return n.length === 3 && n.every(Number.isFinite) ? n : undefined;
}

/** The most letters of a sketch file: a few hundred thousand points. */
const MOST_SKETCH = 24_000_000;
/** Refused for what it is, and not to be asked again. */
const SKETCHES_STAY = { code: "sketches-stay" };

/** The farthest `GET /place/terrain/hit` walks, in studs: a hit is wanted near the camera. */
const MOST_HIT_STUDS = 256;

/**
 * The session's routes that change the place, each answering with the
 * `stamp` of the version it made. Asked with `scene`, the version whose scene
 * the 3D view holds, each answers with that version's scene too: see `carrying`.
 */
export const PLACE_EDITS = [
	"POST /place/property",
	"POST /place/steps",
	"POST /place/attribute",
	"POST /place/tag",
	"POST /place/instance",
	"POST /place/remove-left",
] as const;

/**
 * Each kind's rows as they stand: sent as binary (`src/core/wire.ts`), and
 * still the scene's own here, which is kept for the next change.
 */
function encode(from: PlaceScene["kinds"]) {
	const out: Record<string, { data: Float32Array; count: number }> = {};
	for (const k of SCENE_KINDS) out[k] = { data: from[k].data, count: from[k].count };
	return out;
}

/** The light a place is drawn in: its own, or for a model file by itself Isolate's. */
function lightOf(loaded: LoadedPlace): LightingParams {
	return isModelFile(loaded.file) ? isolateLight() : readLighting(loaded.doc);
}

/**
 * What `GET /place/scene` answers for `loaded`, to a viewer holding the
 * scene of the version `since` names. `patched` says whether it is that
 * scene's changes under the same outline, so the viewer needs no other.
 */
function sceneAnswer(scenes: PlaceScenes, loaded: LoadedPlace, since: string, viewer?: string) {
	// Another file's scene is nothing to say what changed since.
	const { scene, patch, tree } = scenes.answer(
		loaded,
		stampFile(since) === loaded.file ? since : "",
		viewer,
	);
	if (patch) {
		return {
			patched: true,
			answer: {
				patch: true,
				changed: patch.changed,
				// One gone is null: JSON would drop an undefined, and the viewer keep the old.
				fields: Object.fromEntries(
					Object.entries(patch.fields).map(([key, value]) => [key, value ?? null]),
				),
				kinds: encode(patch.kinds),
				translucent: encode(patch.translucent),
				...(patch.ghosts === undefined
					? {}
					: { ghosts: patch.ghosts ? encode(patch.ghosts) : null }),
				lighting: lightOf(loaded),
			},
		};
	}
	if (tree) {
		return {
			patched: false,
			answer: {
				patch: true,
				...tree,
				kinds: encode(tree.kinds),
				translucent: encode(tree.translucent),
				...(tree.ghosts ? { ghosts: encode(tree.ghosts) } : {}),
				lighting: lightOf(loaded),
			},
		};
	}
	return {
		patched: false,
		answer: {
			...scene,
			kinds: encode(scene.kinds),
			translucent: encode(scene.translucent),
			// Rows too, so listed kind by kind as the others are.
			...(scene.ghosts ? { ghosts: encode(scene.ghosts) } : {}),
			lighting: lightOf(loaded),
		},
	};
}

/**
 * A route that changes the place, answering with the scene the change
 * left when the request asks for it: `scene` in its query names the
 * version whose scene the 3D view holds, as `since` does for
 * `GET /place/scene`, and the answer's `carried.scene` is what that route
 * would answer just then, so the view need not ask.
 *
 * `carried.outline` is the place's outline, where that may have changed (a
 * rename) and the answer does not hold it already.
 *
 * Never a reason for the change to fail: it is made by then. A scene that
 * cannot be answered, or a place changed again meanwhile, is left for the
 * view to ask for as it did.
 */
function carrying(ctx: ExtensionContext, scenes: PlaceScenes, edit: RouteHandler): RouteHandler {
	return async (req) => {
		const answer = await edit(req);
		const since = text(req.query?.scene);
		if (!since || typeof answer !== "object" || answer === null) return answer;
		const stamp = (answer as { stamp?: unknown }).stamp;
		// The same version: there is nothing to draw again.
		if (typeof stamp !== "string" || stamp === since) return answer;
		try {
			const project = ctx.project();
			// The place this change left, or none where another has changed it since.
			const loaded = ctx.placeAt?.(project, stamp);
			if (!loaded) return answer;
			const { answer: scene, patched } = sceneAnswer(scenes, loaded, since);
			return {
				...answer,
				carried: {
					scene,
					...(patched || "outline" in answer ? {} : { outline: loaded.outline }),
				},
			};
		} catch {
			return answer;
		}
	};
}

/**
 * The Place Editor's routes for one session. `core` is the session's own
 * routes: those that change the place are answered here too, with the scene
 * the change left.
 */
export function placeEditorRoutes(
	ctx: ExtensionContext,
	capabilities: PlaceEditorCapabilities = {},
	core: Readonly<Record<string, RouteHandler>> = {},
): Record<string, RouteHandler> {
	const scenes = new PlaceScenes(ctx);

	const edits: Record<string, RouteHandler> = {};
	for (const route of PLACE_EDITS)
		if (Object.hasOwn(core, route)) edits[route] = carrying(ctx, scenes, core[route]);

	function ability<K extends keyof PlaceEditorCapabilities>(
		name: K,
	): NonNullable<PlaceEditorCapabilities[K]> {
		const able = capabilities[name];
		if (!able) {
			throw new HttpError(
				501,
				`This copy of Roswaal cannot do that: no ${name} is available here.`,
			);
		}
		return able as NonNullable<PlaceEditorCapabilities[K]>;
	}

	return {
		/**
		 * The place's Workspace for the viewport: one instance buffer per
		 * shape, as binary (`src/core/wire.ts`), built once per version of the place, with its
		 * lighting and Studio's saved camera. A 409 when the place has
		 * changed since `stamp`, as for an instance.
		 *
		 * `since` names the version the viewer has. When this session built
		 * that one's scene lately, the answer is a `patch`: the rows of the
		 * instances that changed, in `kinds` and `translucent`, every id
		 * whose rows go in `changed`, and the scene's other parts only where
		 * they differ. See `sceneDiff.ts`. Where the outline is another, it
		 * says in `tree` where each id went (`sceneTree.ts`); the scene is
		 * sent whole where that is not much more to send.
		 *
		 * `viewer` names the second view that asks (`src/app/secondView/`), whose
		 * last scene is held for it however many edits ago that was.
		 *
		 * After an edit made here the scene is not built again: the one
		 * before is changed where the place was. See `scenes.ts`. And the
		 * edit's own answer carries this one, asked with `scene`: see `carrying`.
		 */
		"GET /place/scene": async (req) => {
			const project = ctx.project();
			const file = await ctx.placeFile(project, { stamp: req.query?.stamp });
			if (!file) throw new HttpError(404, "The project has no place file.");
			const loaded = await ctx.loadPlace(project, file);
			if (query(req, "stamp") !== loaded.stamp)
				throw new HttpError(409, "The place file has changed. Reload it.");
			const { since, viewer } = req.query ?? {};
			return sceneAnswer(scenes, loaded, text(since) ?? "", text(viewer)).answer;
		},

		/**
		 * The scene of the instances at `indexes` alone, from anywhere in the
		 * place, as the model file `POST /place/model` makes of them would be
		 * drawn (`../core/isolate.ts`), each by its own number. Read only: a
		 * POST for the length of its list. A 409 when the place has changed
		 * since `stamp`.
		 */
		"POST /place/scene/only": async (req) => {
			const { stamp, indexes } = fields<{ stamp: string; indexes: unknown }>(req);
			const project = ctx.project();
			const file = await ctx.placeFile(project, { stamp });
			if (!file) throw new HttpError(404, "The project has no place file.");
			const loaded = await ctx.loadPlace(project, file);
			if (stamp !== loaded.stamp)
				throw new HttpError(409, "The place file has changed. Reload it.");
			const picked = (Array.isArray(indexes) ? indexes : []).map((index) => {
				const inst = typeof index === "number" ? loaded.order[index] : undefined;
				if (!inst) throw new HttpError(404, `No instance ${index} in the place.`);
				return inst;
			});
			const scene = modelScene(picked, (inst) => loaded.index.get(inst));
			return {
				...scene,
				kinds: encode(scene.kinds),
				translucent: encode(scene.translucent),
				...(scene.ghosts ? { ghosts: encode(scene.ghosts) } : {}),
			};
		},

		/**
		 * Workspace's Terrain for the viewport: its voxel grid and its
		 * materials' colours, as binary, with the `key` the scene names it by
		 * (`../core/terrainScene.ts`). The viewer asks once for each key, so an
		 * edit elsewhere never sends the grid again. A 409 when the place has
		 * changed since `stamp`; null where the place has no Terrain.
		 */
		"GET /place/terrain": async (req) => {
			const project = ctx.project();
			const file = await ctx.placeFile(project, { stamp: req.query?.stamp });
			if (!file) throw new HttpError(404, "The project has no place file.");
			const loaded = await ctx.loadPlace(project, file);
			if (query(req, "stamp") !== loaded.stamp)
				throw new HttpError(409, "The place file has changed. Reload it.");
			const workspace = loaded.doc.roots.find((r) => r.className === "Workspace");
			const data = terrainData(workspace);
			if (!data) return { terrain: null };
			// Copies made for this answer alone: moved, not copied again.
			return {
				terrain: {
					key: data.key,
					grid: handOver(data.grid),
					colors: data.colors && handOver(data.colors),
					materials: data.materials && handOver(data.materials),
				},
			};
		},

		/**
		 * What is sketched in the place or model `file` (`src/core/sketches/`),
		 * as its own file has it, which is never the place's; null for none.
		 */
		"GET /place/sketches": async (req) => ({
			text: await readSketches(ctx.project().root, query(req, "file")),
		}),

		/**
		 * The sketch in the place itself, in the Folder an export put it in
		 * (`core/sketches/fromStudio.ts`), as a file; null for none. And
		 * `within`, those in Models, saved with their notes, all in one.
		 */
		"GET /place/sketches/found": async (req) => {
			const project = ctx.project();
			const file = await ctx.placeFile(project, { stamp: req.query?.stamp });
			if (!file) throw new HttpError(404, "The project has no place file.");
			const { doc } = await ctx.loadPlace(project, file);
			const inModels = sketchesFromStudio(sketchFolders(doc).filter((one) => !isPlacesOwn(one)));
			const pages = inModels.flatMap(({ sketch }) => sketch.pages);
			return {
				found: sketchFromStudio({ ...doc, instances: doc.instances.filter(isPlacesOwn) }),
				within: pages.length > 0 ? writeSketch({ pages }) : null,
			};
		},

		/**
		 * Keeps `text` as that, or with null has it gone. `was` is what the
		 * sender last read or wrote: a 409 where another window has written
		 * something else since, and nothing is written.
		 */
		"PUT /place/sketches": async (req) => {
			const { root } = ctx.project();
			const {
				file = "",
				text: next,
				was,
			} = fields<{ file: string; text: unknown; was: unknown }>(req);
			const kept = sketchesOf(String(file));
			if (!kept) throw new HttpError(400, "`file` is the place or model it is sketched in.");
			if (next !== null && (typeof next !== "string" || next.length > MOST_SKETCH))
				throw new HttpError(400, "`text` is a sketch file, or null.");
			if (next !== null) {
				const read = readSketch(next);
				if ("problem" in read)
					throw new HttpError(422, `The sketch cannot be kept: ${read.problem}.`, SKETCHES_STAY);
			}
			const now = await readSketches(root, String(file));
			if (typeof was !== "string" || was !== sketchMark(now))
				throw new HttpError(409, "The sketches were changed in another window.", SKETCHES_STAY);
			await writeSketches(root, kept, next);
			return { mark: sketchMark(next) };
		},

		/**
		 * Where a ray first meets Workspace's Terrain's solid surface, for
		 * Insert Object to rest a part on (`../core/terrainRay.ts`): `from`
		 * and `dir` as `x,y,z` in studs, walked at most `max` lengths of
		 * `dir` (no further than 256 studs). Answers `hit`, its `t` and
		 * `normal`, or null. A 409 when the place has changed since `stamp`.
		 */
		"GET /place/terrain/hit": async (req) => {
			const project = ctx.project();
			const file = await ctx.placeFile(project, { stamp: req.query?.stamp });
			if (!file) throw new HttpError(404, "The project has no place file.");
			const loaded = await ctx.loadPlace(project, file);
			if (query(req, "stamp") !== loaded.stamp)
				throw new HttpError(409, "The place file has changed. Reload it.");
			const from = vector3Of(text(req.query?.from));
			const dir = vector3Of(text(req.query?.dir));
			const max = Number(text(req.query?.max));
			if (!from || !dir || !Number.isFinite(max))
				throw new HttpError(400, "`from` and `dir` are x,y,z, and `max` a number.");
			const workspace = loaded.doc.roots.find((r) => r.className === "Workspace");
			const grid = terrainOf(workspace)?.props.get("SmoothGrid")?.value;
			if (!(grid instanceof Uint8Array) || grid.length === 0) return { hit: null };
			let chunks = gridChunks.get(grid);
			if (!chunks) {
				try {
					chunks = terrainChunks(grid);
				} catch {
					return { hit: null };
				}
				gridChunks.set(grid, chunks);
			}
			const len = Math.hypot(dir[0], dir[1], dir[2]);
			const most = len > 0 ? Math.min(max, MOST_HIT_STUDS / len) : 0;
			return { hit: terrainRayHit(chunks, from, dir, most) };
		},

		...edits,

		/** Whether anyone is signed in with Roblox, and who: never a token. */
		"GET /roblox": async () => {
			const account = capabilities.roblox;
			// `downloads`: whether this host keeps what the sign-in fetches, so the
			// editor can say why nothing comes from one that does not.
			return account
				? {
						available: true,
						downloads: capabilities.robloxAssets !== undefined,
						...(await account.status()),
					}
				: { available: false };
		},

		/** Starts a sign-in; the editor opens the address it is given. */
		"POST /roblox/signin": async () => ability("roblox").signIn(),

		/** Revokes the sign-in and deletes it and everything it downloaded. */
		"POST /roblox/signout": async () => {
			await ability("roblox").signOut();
			return { ok: true };
		},

		/**
		 * How many assets are kept from Sign in with Roblox, and where: the open
		 * project's (daemon), or this browser's (website). Reads only.
		 */
		"GET /roblox/assets": async () => {
			const assets = capabilities.robloxAssets;
			const current = ctx.current();
			if (!assets || !current) return { available: Boolean(assets), count: 0, bytes: 0 };
			return { available: true, kept: assets.kept, ...(await assets.summary(current.root)) };
		},

		/**
		 * Makes sure the open project has these assets, downloading what it
		 * lacks through the sign-in. Roblox's own are skipped. Answered per id.
		 */
		"POST /roblox/assets": async (req) => {
			const { ids } = fields<{ ids: unknown }>(req);
			if (!Array.isArray(ids) || ids.some((id) => typeof id !== "string")) {
				throw new UserError("Pass `ids`, a list of asset ids as strings.");
			}
			const status = await ability("roblox").status();
			if (!status.signedIn) throw new HttpError(409, "Sign in with Roblox first.");
			// Another project opened meanwhile stops the rest: none of them is
			// downloaded for a project that no longer asks.
			const { root } = ctx.project();
			return {
				assets: await ability("robloxAssets").fetchAll(
					root,
					ids as string[],
					() => ctx.current()?.root === root,
				),
			};
		},

		/**
		 * Which of these the open project has kept already, asking Roblox
		 * nothing; one not kept is left out. The editor draws these first and
		 * asks POST /roblox/assets for the rest.
		 */
		"POST /roblox/assets/held": async (req) => {
			const { ids } = fields<{ ids: unknown }>(req);
			if (!Array.isArray(ids) || ids.some((id) => typeof id !== "string")) {
				throw new UserError("Pass `ids`, a list of asset ids as strings.");
			}
			return {
				assets: await ability("robloxAssets").held(ctx.project().root, ids as string[]),
			};
		},

		/**
		 * One downloaded asset's bytes, for the place editor to draw: as
		 * binary (`src/core/wire.ts`). Reads only, and asks Roblox nothing; an
		 * asset not downloaded yet is `found: false`.
		 */
		"GET /roblox/asset": async (req) => {
			const assets = capabilities.robloxAssets;
			const current = ctx.current();
			if (!assets || !current) return { available: Boolean(assets), found: false };
			const held = await assets.read(current.root, query(req, "id") ?? "");
			if (!held) return { available: true, found: false };
			return {
				available: true,
				found: true,
				...(held.assetTypeId !== undefined ? { assetTypeId: held.assetTypeId } : {}),
				// Read for this answer and held nowhere else: moved, not copied.
				data: handOver(held.bytes),
			};
		},

		/** Deletes the open project's downloaded assets: on the website, this browser's. */
		"POST /roblox/assets/clear": async () => {
			await ability("robloxAssets").clear(ctx.project().root);
			return { ok: true };
		},
	};
}
