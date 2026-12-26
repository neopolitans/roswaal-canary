/**
 * The Place Editor's side of the API: the scene it draws, from
 * `GET /place/scene` (`../server/routes.ts`), or as a change's answer carried
 * it (`src/app/sceneCarry.ts`).
 */

import { apiRequest } from "../../../app/api.js";
import { isolateLight } from "../core/isolate.js";
import type { LightingParams } from "../core/lighting.js";
import { type PlaceScene, SCENE_KINDS } from "../core/scene.js";
import { applyScenePatch, type ScenePatch } from "../core/sceneDiff.js";
import { applyTreePatch, type TreeChange } from "../core/sceneTree.js";
import type { TerrainData } from "../core/terrainScene.js";

/** A scene as the viewer has it: with the place's lighting. */
export type ViewerScene = PlaceScene & { lighting: LightingParams };

const patches = new WeakMap<ViewerScene, ScenePatch>();
/** What made `scene` of the one before it, where the host sent only that. */
export function patchOf(scene: ViewerScene): ScenePatch | undefined {
	return patches.get(scene);
}

/** The place's scene as the viewer was last sent it, which `placeScene` can be sent the changes to. */
export interface SceneSince {
	stamp: string;
	scene: PlaceScene & { lighting: LightingParams };
}

/** Rows as they arrive: each kind's own array (`src/core/wire.ts`), for the view to keep. */
type Wire = Partial<PlaceScene["kinds"]>;

/** A scene as the host answers it: whole, or what changed since the one the viewer named. */
export type SceneAnswer = Omit<PlaceScene, "kinds" | "translucent" | "ghosts"> & {
	kinds: Wire;
	translucent?: Wire;
	ghosts?: Wire | null;
	lighting: LightingParams;
	patch?: true;
	changed?: number[];
	fields?: ScenePatch["fields"];
	/** With `patch`, where the outline is another than the viewer's scene has. */
	tree?: TreeChange;
};

/**
 * The place's Workspace as the viewport draws it. Given the scene the viewer
 * has, only what changed since is sent, and put into a copy of it.
 */
export async function placeScene(
	stamp: string,
	since?: SceneSince,
): Promise<PlaceScene & { lighting: LightingParams }> {
	const wire = await apiRequest<SceneAnswer>(
		`/api/place/scene?stamp=${encodeURIComponent(stamp)}${
			since ? `&since=${encodeURIComponent(since.stamp)}` : ""
		}`,
	);
	return sceneOf(wire, since);
}

/** The scene of the instances at `indexes` alone, as their model file would be drawn (`../core/isolate.ts`). */
export async function placeSceneOnly(
	stamp: string,
	indexes: readonly number[],
): Promise<PlaceScene> {
	const wire = await apiRequest<Omit<SceneAnswer, "lighting">>("/api/place/scene/only", {
		method: "POST",
		body: JSON.stringify({ stamp, indexes }),
	});
	return sceneOf({ ...wire, lighting: isolateLight() });
}

/**
 * The scene an answer holds: itself, or its changes put into a copy of
 * `since`'s, which must be the scene it was asked as the changes since.
 * `since` is the scene the viewer has, whichever the answer is.
 */
export function sceneOf(
	wire: SceneAnswer,
	since?: SceneSince,
): PlaceScene & { lighting: LightingParams } {
	const decode = (from: Wire | undefined) => {
		const out = {} as PlaceScene["kinds"];
		for (const k of SCENE_KINDS) {
			const { data, count } = from?.[k] ?? { data: new Float32Array(0), count: 0 };
			out[k] = { data, count };
		}
		return out;
	};
	if (wire.patch && since) {
		const patch: ScenePatch = {
			changed: wire.changed ?? [],
			fields: wire.fields ?? {},
			kinds: decode(wire.kinds),
			translucent: decode(wire.translucent),
			...(wire.ghosts === undefined ? {} : { ghosts: wire.ghosts ? decode(wire.ghosts) : null }),
		};
		if (wire.tree)
			return {
				...applyTreePatch(since.scene, { ...patch, tree: wire.tree }),
				lighting: wire.lighting,
			};
		const scene = { ...applyScenePatch(since.scene, patch), lighting: wire.lighting };
		patches.set(scene, patch);
		return scene;
	}
	const { ghosts, ...rest } = wire;
	const whole = {
		...rest,
		kinds: decode(wire.kinds),
		translucent: decode(wire.translucent),
		...(ghosts ? { ghosts: decode(ghosts) } : {}),
	};
	// Lights as the viewer's scene has them keep its list, as a patch that
	// does not name them does: the grid made for that list is theirs
	// (`prepare.ts`), and need not be worked out again before the scene is
	// drawn. A change sent whole most often leaves the lights as they were.
	const lights = since?.scene.lights;
	if (lights && whole.lights && sameNumbers(lights, whole.lights)) whole.lights = lights;
	return whole;
}

export function sameNumbers(a: readonly number[], b: readonly number[]): boolean {
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
	return true;
}

/**
 * Where a ray from `from` along `dir` first meets the place's Terrain,
 * within `max` lengths of `dir` (`GET /place/terrain/hit`), or null.
 */
export async function placeTerrainHit(
	stamp: string,
	from: readonly number[],
	dir: readonly number[],
	max: number,
): Promise<{ t: number; normal: number[] } | null> {
	const answer = await apiRequest<{ hit: { t: number; normal: number[] } | null }>(
		`/api/place/terrain/hit?stamp=${encodeURIComponent(stamp)}&from=${from.join(",")}&dir=${dir.join(",")}&max=${max}`,
	);
	return answer.hit;
}

/** What `GET /place/terrain` answers: Workspace's Terrain's grid and colours, or none. */
export async function placeTerrain(stamp: string): Promise<TerrainData | null> {
	const answer = await apiRequest<{ terrain: TerrainData | null }>(
		`/api/place/terrain?stamp=${encodeURIComponent(stamp)}`,
	);
	return answer.terrain;
}
