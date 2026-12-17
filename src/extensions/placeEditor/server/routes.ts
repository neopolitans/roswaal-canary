/**
 * The Place Editor's routes: the scene it draws, and Sign in with Roblox,
 * which fetches the meshes and images a place names.
 *
 * They join the session's route table through `src/extensions/server.ts`, so
 * the daemon and the website serve them alike. Both hosts load this file, so
 * it imports the sign-in and the downloads as types only: those are the
 * daemon's, made in `../daemon.ts`, and need Node.
 */

import { toBase64 } from "../../../core/base64.js";
import { HttpError, UserError } from "../../../server/errors.js";
import { findPlaceFile } from "../../../server/project.js";
import { fields, query, type RouteRequest, text } from "../../../server/request.js";
import type { RobloxAccount } from "../../../server/roblox/signin.js";
import type { ExtensionContext } from "../../server.js";
import { readLighting } from "../core/lighting.js";
import { type PlaceScene, SCENE_KINDS } from "../core/scene.js";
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

/** The Place Editor's routes for one session. */
export function placeEditorRoutes(
	ctx: ExtensionContext,
	capabilities: PlaceEditorCapabilities = {},
): Record<string, RouteHandler> {
	const scenes = new PlaceScenes(ctx);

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
		 * shape, as base64, built once per version of the place, with its
		 * lighting and Studio's saved camera. A 409 when the place has
		 * changed since `stamp`, as for an instance.
		 *
		 * `since` names the version the viewer has. When this session built
		 * that one's scene lately and the outline is the same, the answer
		 * is a `patch`: the rows of the instances that changed, in `kinds`
		 * and `translucent`, every id whose rows go in `changed`, and the
		 * scene's other parts only where they differ. See `sceneDiff.ts`.
		 *
		 * After an edit made here the scene is not built again: the one
		 * before is changed where the place was. See `scenes.ts`.
		 */
		"GET /place/scene": async (req) => {
			const project = ctx.project();
			const file = await findPlaceFile(project.root, project.config);
			if (!file) throw new HttpError(404, "The project has no place file.");
			const loaded = await ctx.loadPlace(project, file);
			if (query(req, "stamp") !== loaded.stamp)
				throw new HttpError(409, "The place file has changed. Reload it.");
			const { scene, patch } = scenes.answer(loaded, text(req.query?.since) ?? "");
			const encode = (from: PlaceScene["kinds"]) => {
				const out: Record<string, { data: string; count: number }> = {};
				for (const k of SCENE_KINDS) {
					const { data, count } = from[k];
					out[k] = {
						data: toBase64(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)),
						count,
					};
				}
				return out;
			};
			if (patch) {
				return {
					patch: true,
					changed: patch.changed,
					// Highlights gone are null: JSON would drop an undefined, and the viewer keep the old.
					fields:
						"highlights" in patch.fields
							? { ...patch.fields, highlights: patch.fields.highlights ?? null }
							: patch.fields,
					kinds: encode(patch.kinds),
					translucent: encode(patch.translucent),
					...(patch.ghosts === undefined
						? {}
						: { ghosts: patch.ghosts ? encode(patch.ghosts) : null }),
					lighting: readLighting(loaded.doc),
				};
			}
			return {
				...scene,
				kinds: encode(scene.kinds),
				translucent: encode(scene.translucent),
				// Rows too, so encoded: JSON would make each array an object of indices.
				...(scene.ghosts ? { ghosts: encode(scene.ghosts) } : {}),
				lighting: readLighting(loaded.doc),
			};
		},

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
		 * One downloaded asset's bytes, for the place editor to draw: base64,
		 * as every answer is JSON. Reads only, and asks Roblox nothing; an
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
				data: toBase64(held.bytes),
			};
		},

		/** Deletes the open project's downloaded assets: on the website, this browser's. */
		"POST /roblox/assets/clear": async () => {
			await ability("robloxAssets").clear(ctx.project().root);
			return { ok: true };
		},
	};
}
