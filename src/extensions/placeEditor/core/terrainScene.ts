/**
 * A place's Terrain as the 3D view draws it: what the scene says of it, the
 * colours and materials its voxels are drawn in, and its chunks' surfaces
 * (`terrainMesh.ts`) packed into the vertices the renderers draw parts from.
 *
 * The scene carries only a key and what kind of terrain it is; the grid
 * itself, megabytes of it, is asked for once by the viewer
 * (`GET /place/terrain`) and asked for again only when the key changes, so
 * an edit elsewhere in the place never meshes the terrain again.
 *
 * Terrain is drawn by Roswaal's own mesher and shaders, from the voxels and
 * colours the file holds; nothing of Roblox's terrain is used.
 */

import type { RbxInstance } from "../../../core/rbx/dom.js";
import {
	decodeMaterialColors,
	decodeTerrainMaterials,
	TERRAIN_MATERIALS,
} from "../../../core/rbx/terrain.js";
import { MATERIALS, materialIndex } from "./materials.js";
import { SCENE_STRIDE } from "./scene.js";
import { type GrassLook, globalWind, grassLook } from "./terrainGrass.js";
import { type WaterLook, waterLook } from "./terrainWater.js";

/** What a scene says of its Terrain. */
export interface SceneTerrain {
	/**
	 * The grid and its colours, hashed: the viewer asks for the grid again
	 * only when this changes.
	 */
	key: string;
	/**
	 * "voxels", a grid drawn; "empty", none; "expanded", Expanded Terrain,
	 * whose voxels the file does not hold in its grid; "legacy", the block
	 * terrain before 2015, not drawn.
	 */
	kind: "voxels" | "empty" | "expanded" | "legacy";
	/** The grid's bytes. */
	bytes: number;
	/** Its water's colour, transparency and waves (terrainWater.ts), for a grid drawn. */
	water?: WaterLook;
	/** Its grass (Decoration, GrassLength: terrainGrass.ts), for a grid drawn. */
	grass?: GrassLook;
	/** Workspace.GlobalWind, studs a second, for a grid drawn: the grass sways with it in the preview. */
	wind?: [number, number, number];
}

/** Each property's bytes, hashed once a value: edits elsewhere hold the same arrays. */
const hashes = new WeakMap<Uint8Array, number>();

/** A quick 32-bit hash of `bytes` (FNV-1a over words), kept for the array. */
export function bytesHash(bytes: Uint8Array): number {
	const had = hashes.get(bytes);
	if (had !== undefined) return had;
	let h = 0x811c9dc5 ^ bytes.length;
	const words = Math.floor(bytes.length / 4);
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	for (let i = 0; i < words; i++) h = Math.imul(h ^ view.getUint32(i * 4, true), 0x01000193);
	for (let i = words * 4; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 0x01000193);
	h >>>= 0;
	hashes.set(bytes, h);
	return h;
}

const bytesProp = (inst: RbxInstance, name: string): Uint8Array | null => {
	const v = inst.props.get(name)?.value;
	return v instanceof Uint8Array ? v : null;
};

/** Workspace's Terrain, the first. */
export function terrainOf(workspace: RbxInstance | undefined): RbxInstance | undefined {
	return workspace?.children.find((c) => c.className === "Terrain");
}

/** The block terrain's grids, before smooth terrain. */
const LEGACY_GRIDS = ["ClusterGrid", "ClusterGridV2", "ClusterGridV3"];

/** What the scene says of `workspace`'s Terrain; none where it has none. */
export function sceneTerrain(workspace: RbxInstance | undefined): SceneTerrain | undefined {
	const terrain = terrainOf(workspace);
	if (!terrain) return undefined;
	const grid = bytesProp(terrain, "SmoothGrid") ?? new Uint8Array(0);
	const colors = bytesProp(terrain, "MaterialColors");
	const materials = bytesProp(terrain, "Materials");
	const key = [grid, colors, materials]
		.map((b) => (b ? `${b.length}.${bytesHash(b)}` : "-"))
		.join(":");
	let kind: SceneTerrain["kind"] = "voxels";
	if (grid.length > 0 && grid[0] === 3) kind = "expanded";
	else if (grid.length <= 2) {
		const legacy = LEGACY_GRIDS.some((name) => (bytesProp(terrain, name)?.length ?? 0) > 0);
		kind = legacy ? "legacy" : "empty";
	}
	return {
		key,
		kind,
		bytes: grid.length,
		...(kind === "voxels"
			? { water: waterLook(terrain), grass: grassLook(terrain), wind: globalWind(workspace) }
			: {}),
	};
}

/** What the viewer is sent to draw a Terrain: its grid and the colours of its materials. */
export interface TerrainData {
	key: string;
	grid: Uint8Array;
	colors: Uint8Array | null;
	materials: Uint8Array | null;
}

/** `workspace`'s Terrain's grid and colours, copied out of the document for the viewer. */
export function terrainData(workspace: RbxInstance | undefined): TerrainData | null {
	const terrain = terrainOf(workspace);
	const summary = sceneTerrain(workspace);
	if (!terrain || !summary) return null;
	const copy = (b: Uint8Array | null) => (b ? b.slice() : null);
	return {
		key: summary.key,
		grid: copy(bytesProp(terrain, "SmoothGrid")) ?? new Uint8Array(0),
		colors: copy(bytesProp(terrain, "MaterialColors")),
		materials: copy(bytesProp(terrain, "Materials")),
	};
}

/**
 * How each grid material id is drawn: its row in `MATERIALS` and its colour,
 * sRGB bytes. Defaults from `Terrain.MaterialColors`; a material slot, or a
 * default `Terrain.Materials` recolours, from that. A MaterialVariant is not
 * drawn yet: a slot shows its base material in its tint.
 */
export interface TerrainLook {
	row: number;
	color: [number, number, number];
}

/** A colour where the file gives none: mid grey, the material's own tint over it. */
const NO_COLOR: [number, number, number] = [128, 128, 128];

export function terrainLooks(
	colors: Uint8Array | null,
	materials: Uint8Array | null,
): TerrainLook[] {
	const byColor = colors ? decodeMaterialColors(colors) : [];
	const looks: TerrainLook[] = Array.from({ length: 64 }, (_, id) => {
		const name = TERRAIN_MATERIALS[id];
		const row = name ? MATERIALS.findIndex((m) => m.name === name) : -1;
		return { row: Math.max(row, 0), color: byColor[id] ?? NO_COLOR };
	});
	for (const entry of (materials && decodeTerrainMaterials(materials)) ?? []) {
		if (entry.id < 2 || entry.id > 63) continue;
		looks[entry.id] = { row: materialIndex(entry.enumValue), color: entry.color };
	}
	return looks;
}

/**
 * A terrain vertex's normal, look and colour as one vertex's normal slot
 * carries them, so terrain draws with the parts' own vertex layout and
 * pipelines: x and y the normal folded onto an octahedron (unit length kept
 * by the shaders' unfolding), and z below -1.5, which no part's unit normal
 * reaches, as -(2 + packed): the material's row in the low six bits, then
 * the colour, six bits a channel. A whole number under 2^24, so a float holds
 * it exactly. The shaders read it in `shade` (WebGPU) and the vertex shader
 * (WebGL2).
 */
export function packTerrainLook(look: TerrainLook): number {
	const six = (c: number) => Math.round((Math.max(0, Math.min(255, c)) * 63) / 255);
	return (
		(look.row & 63) |
		(six(look.color[0]) << 6) |
		(six(look.color[1]) << 12) |
		(six(look.color[2]) << 18)
	);
}

/** A terrain row's id: none of the place's, so a click on terrain picks nothing. */
export const TERRAIN_ID = 0xffffffff;

/**
 * The row a terrain block is drawn with: the identity at `origin`, opaque
 * white, TERRAIN_ID, and a lit material's look (each vertex carries its own).
 */
export function terrainRow(origin: readonly number[]): Float32Array {
	const row = new Float32Array(SCENE_STRIDE);
	row.set([1, 0, 0, 0, 1, 0, 0, 0, 1, origin[0], origin[1], origin[2]]);
	const words = new Uint32Array(row.buffer);
	words[12] = 0xffffffff;
	words[13] = TERRAIN_ID;
	words[14] = Math.max(
		0,
		MATERIALS.findIndex((m) => m.name === "Grass"),
	);
	return row;
}

export * from "./terrainBlocks.js";
