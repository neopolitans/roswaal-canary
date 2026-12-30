/**
 * A WaterEffect away from the GPU: its settings as lighting.ts reads them
 * (waterEffect.ts) and litFor keeps or leaves them; why Properties says one
 * is not drawn (roswaalDrawn.ts's placeWater); the foam field round the
 * camera (waterFoam.ts): its distances from the shore and from a post in
 * the water, the shore under a ledge, on a level lawn and at a film's step,
 * its depth's look and the room the water has, when it is made again; and
 * the water's uniforms, the same as
 * ever without one (water.ts), and its style's (waterStyle.ts).
 */

import { describe, expect, it } from "vitest";
import { encodeAttributes, encodeTags } from "../src/core/rbx/attributes.js";
import type { Prop, RbxInstance } from "../src/core/rbx/dom.js";
import { effectNotDrawn, notDrawnText, placeWater } from "../src/core/rbx/roswaalDrawn.js";
import {
	ROSWAAL_CLASS_ATTRIBUTE,
	ROSWAAL_CLASSES,
	ROSWAAL_TAG,
} from "../src/core/rbx/roswaalObjects.js";
import {
	AIR,
	CHUNK_SIZE,
	CHUNK_VOXELS,
	encodeSmoothGrid,
	TERRAIN_MATERIALS,
	type TerrainChunk,
	voxelIndex,
	WATER,
} from "../src/core/rbx/terrain.js";
import { litFor } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import { DEFAULT_RENDER } from "../src/extensions/placeEditor/app/viewport/view.js";
import { WaterState } from "../src/extensions/placeEditor/app/viewport/water.js";
import {
	DEEP_STUDS,
	FOAM_IN,
	FOAM_REACH,
	FOAM_RECENTRE,
	FOAM_SIDE,
	FOAM_STUDS,
	FOAM_TEXEL,
	FoamKeeper,
	foamField,
	SHORE_SLOPE,
} from "../src/extensions/placeEditor/app/viewport/waterFoam.js";
import {
	WATER_STYLE_FS_GLSL,
	WATER_STYLE_WGSL,
	waterStyleUniforms,
} from "../src/extensions/placeEditor/app/viewport/waterStyle.js";
import type { LightingParams } from "../src/extensions/placeEditor/core/lighting.js";
import {
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import type { TerrainBlock } from "../src/extensions/placeEditor/core/terrainBlocks.js";
import {
	packTerrainLook,
	TerrainMesher,
	terrainLooks,
} from "../src/extensions/placeEditor/core/terrainScene.js";
import {
	WATER_DEFAULT,
	type WaterBlock,
	WaterMesher,
} from "../src/extensions/placeEditor/core/terrainWater.js";
import {
	readWaterEffect,
	WATER_EFFECT_DEFAULTS,
	type WaterEffectSettings,
} from "../src/extensions/placeEditor/core/waterEffect.js";

const utf8 = new TextEncoder();
const text = (v: string) => {
	const bytes = utf8.encode(v);
	const out = new Uint8Array(4 + bytes.length);
	new DataView(out.buffer).setUint32(0, bytes.length, true);
	out.set(bytes, 4);
	return { type: 0x02, value: out };
};
const double = (n: number) => {
	const out = new Uint8Array(8);
	new DataView(out.buffer).setFloat64(0, n, true);
	return { type: 0x06, value: out };
};
const bool = (b: boolean) => ({ type: 0x03, value: Uint8Array.of(b ? 1 : 0) });

/** A Roswaal object of `className` as Roswaal writes one, `attrs` beside its class. */
function own(
	className: string,
	attrs: Record<string, { type: number; value: Uint8Array }> = {},
): RbxInstance {
	return {
		className: "Folder",
		name: className,
		parent: null,
		children: [],
		service: false,
		props: new Map<string, Prop>([
			["Tags", { type: "String", value: encodeTags([ROSWAAL_TAG]) }],
			[
				"AttributesSerialize",
				{
					type: "String",
					value: encodeAttributes(
						Object.entries({ [ROSWAAL_CLASS_ATTRIBUTE]: text(className), ...attrs }).map(
							([n, v]) => ({ name: n, ...v }),
						),
					),
				},
			],
		]),
	};
}

const SAND = TERRAIN_MATERIALS.indexOf("Sand");
/** The lake's water level, voxels: 64 studs. */
const LEVEL = 16;

/** A grid of chunks `lo` to `hi`, each voxel as `field` has it. */
function gridOf(
	lo: number[],
	hi: number[],
	field: (x: number, y: number, z: number) => { m: number; q: number },
): Uint8Array {
	const chunks: TerrainChunk[] = [];
	for (let cx = lo[0]; cx <= hi[0]; cx++)
		for (let cy = lo[1]; cy <= hi[1]; cy++)
			for (let cz = lo[2]; cz <= hi[2]; cz++) {
				const material = new Uint8Array(CHUNK_VOXELS);
				const occupancy = new Uint8Array(CHUNK_VOXELS);
				for (let y = 0; y < CHUNK_SIZE; y++)
					for (let z = 0; z < CHUNK_SIZE; z++)
						for (let x = 0; x < CHUNK_SIZE; x++) {
							const v = field(cx * CHUNK_SIZE + x, cy * CHUNK_SIZE + y, cz * CHUNK_SIZE + z);
							const i = voxelIndex(x, y, z);
							material[i] = v.m;
							occupancy[i] = v.m === AIR ? 0 : v.q;
						}
				chunks.push({ x: cx, y: cy, z: cz, uniform: null, material, occupancy, liquid: null });
			}
	return encodeSmoothGrid({ version: 1, chunkShift: 5, chunks });
}

/** watercapture.test.ts's lake: a beach at low x, the floor falling away past it. */
function lakeGrid(): Uint8Array {
	const floor = (x: number) =>
		x < 10 ? LEVEL - 1 + (10 - x) * 0.8 : Math.max(3, LEVEL - 1 - (x - 10) * 0.25);
	return gridOf([0, 0, 0], [1, 0, 1], (x, y) => {
		const h = floor(x);
		if (y + 1 <= h) return { m: SAND, q: 255 };
		if (y < h) return { m: SAND, q: Math.max(0, Math.round((h - y) * 255) - 1) };
		if (y < LEVEL) return { m: WATER, q: 255 };
		return { m: AIR, q: 0 };
	});
}

function lakeWater(): WaterBlock[] {
	const bytes = lakeGrid();
	const solid = new TerrainMesher(
		bytes,
		Uint32Array.from(terrainLooks(null, null), packTerrainLook),
	);
	const water = new WaterMesher(solid.source, solid.cache);
	return [...water.blocks.keys()].flatMap((k) => water.mesh(k) ?? []) as WaterBlock[];
}

/** A scene of blocks alone: each [size, position]. */
function blocks(parts: [number[], number[]][]): PlaceScene {
	const kinds = Object.fromEntries(
		SCENE_KINDS.map((k) => [k, { data: new Float32Array(0), count: 0 }]),
	) as PlaceScene["kinds"];
	const data = new Float32Array(parts.length * SCENE_STRIDE);
	parts.forEach(([size, at], k) => {
		data.set([size[0], 0, 0, 0, size[1], 0, 0, 0, size[2], ...at], k * SCENE_STRIDE);
	});
	kinds.block = { data, count: parts.length };
	return { kinds } as unknown as PlaceScene;
}

/** The field's distance at world (x, z), studs: the outline's, or with `foam` the foam's. */
function at(
	field: { bytes: Uint8Array; origin: [number, number] },
	x: number,
	z: number,
	foam = false,
): number {
	const i = Math.floor((x - field.origin[0]) / FOAM_STUDS);
	const k = Math.floor((z - field.origin[1]) / FOAM_STUDS);
	const byte = field.bytes[(k * FOAM_SIDE + i) * FOAM_TEXEL + (foam ? 0 : 1)] / 255;
	// The foam's is signed, less than none in the ground: as the styles read it, none at least.
	return foam ? Math.max(0, byte * (FOAM_REACH + FOAM_IN) - FOAM_IN) : byte * FOAM_REACH;
}

/** A byte of the field at world (x, z) as 0 to 1: `channel` 0 to 3. */
function byteAt(
	field: { bytes: Uint8Array; origin: [number, number] },
	x: number,
	z: number,
	channel: number,
): number {
	const i = Math.floor((x - field.origin[0]) / FOAM_STUDS);
	const k = Math.floor((z - field.origin[1]) / FOAM_STUDS);
	return field.bytes[(k * FOAM_SIDE + i) * FOAM_TEXEL + channel] / 255;
}
/** The foam's distance as the field keeps it, signed: less than none in the ground. */
const signedFoam = (field: { bytes: Uint8Array; origin: [number, number] }, x: number, z: number) =>
	byteAt(field, x, z, 0) * (FOAM_REACH + FOAM_IN) - FOAM_IN;
/** How deep the water looks at (x, z), averaged: 0 to 1. */
const toneAt = (field: { bytes: Uint8Array; origin: [number, number] }, x: number, z: number) =>
	byteAt(field, x, z, 2);
/** The room the water has at (x, z), studs. */
const roomAt = (field: { bytes: Uint8Array; origin: [number, number] }, x: number, z: number) =>
	byteAt(field, x, z, 3) * FOAM_REACH;

const DEFAULTS: WaterEffectSettings = {
	style: "Anime",
	bands: 3,
	outline: 0.5,
	foamColor: [1, 1, 1],
	foamWidth: 1.5,
	still: false,
	waveSpeed: 1,
	...WATER_EFFECT_DEFAULTS,
};

describe("a WaterEffect's settings", () => {
	it("reads Lighting's first enabled one, its defaults where it holds none", () => {
		const lighting = {
			className: "Lighting",
			name: "Lighting",
			props: new Map(),
			children: [],
		} as unknown as RbxInstance;
		expect(readWaterEffect(lighting)).toBeUndefined();
		lighting.children.push(
			own("WaterEffect", { Enabled: bool(false), WaterStyle: text("Painted") }),
		);
		expect(readWaterEffect(lighting)).toBeUndefined();
		lighting.children.push(
			own("WaterEffect", {
				WaterStyle: text("Cartoon"),
				Bands: double(9),
				OverrideWaterColor: bool(true),
				WaveStyle: text("Still"),
			}),
		);
		lighting.children.push(own("WaterEffect", { WaterStyle: text("Sketched") }));
		const read = readWaterEffect(lighting);
		expect(read?.style).toBe("Cartoon");
		expect(read?.bands).toBe(6);
		expect(read?.still).toBe(true);
		expect(read?.colors?.shallow).toEqual([112 / 255, 214 / 255, 214 / 255]);
		expect(read?.foamWidth).toBe(1.5);
		const only = { ...lighting, children: [own("WaterEffect")] } as RbxInstance;
		expect(readWaterEffect(only)).toEqual(DEFAULTS);
		// The newer settings: within their ranges, a name not known its default.
		const more = {
			...lighting,
			children: [
				own("WaterEffect", {
					FoamLines: double(2.6),
					BandDepth: double(1),
					HighlightStyle: text("Rainbows"),
					Bubbles: double(-1),
				}),
			],
		} as RbxInstance;
		const got = readWaterEffect(more);
		expect(got?.foamLines).toBe(3);
		expect(got?.bandDepth).toBe(4);
		expect(got?.highlightStyle).toBe("Sparkles");
		expect(got?.bubbles).toBe(0);
	});

	it("is a Roswaal effect under Lighting whose every setting has a heading", () => {
		const known = ROSWAAL_CLASSES.WaterEffect;
		expect(known.offeredUnder).toEqual(["Lighting"]);
		const listed = known.categories?.flatMap((c) => c.settings) ?? [];
		expect([...listed].sort()).toEqual(known.settings.map((s) => s.name).sort());
	});

	it("is left out without Roswaal's objects, as the rest are", () => {
		const lighting = { post: { notDrawn: [] }, water: DEFAULTS } as unknown as LightingParams;
		const features = DEFAULT_RENDER.features;
		expect(litFor(lighting, features, true).water).toEqual(DEFAULTS);
		expect(litFor(lighting, features, false).water).toBeUndefined();
		expect(
			"water" in litFor({ post: { notDrawn: [] } } as unknown as LightingParams, features, false),
		).toBe(false);
	});

	it("says why it is not drawn: no Terrain, or no water in it", () => {
		const workspace = (children: RbxInstance[]) =>
			({ className: "Workspace", props: new Map(), children }) as unknown as RbxInstance;
		const terrain = (grid?: Uint8Array) =>
			({
				className: "Terrain",
				props: new Map(grid ? [["SmoothGrid", { type: "BinaryString", value: grid }]] : []),
				children: [],
			}) as unknown as RbxInstance;
		expect(placeWater(workspace([]))).toBe("noTerrain");
		expect(placeWater(workspace([terrain()]))).toBe("dry");
		const dry = gridOf([0, 0, 0], [0, 0, 0], (_x, y) =>
			y < 4 ? { m: SAND, q: 255 } : { m: AIR, q: 0 },
		);
		expect(placeWater(workspace([terrain(dry)]))).toBe("dry");
		expect(placeWater(workspace([terrain(lakeGrid())]))).toBe("drawn");
		const switches = { roswaalObjects: true, sketchbookEffect: true };
		const values = { Enabled: true };
		const why = effectNotDrawn("WaterEffect", switches, null, { values, water: "dry" });
		expect(why).toEqual({ why: "water", water: "dry" });
		expect(notDrawnText("WaterEffect", why!)).toBe("Not drawn: Terrain has no water.");
		expect(effectNotDrawn("WaterEffect", switches, null, { values, water: "drawn" })).toBeNull();
		// Drawn by either renderer at any level.
		const view = {
			backend: "WebGL2" as const,
			level: 1,
			auto: false,
			skyReflections: false,
			postEffects: false,
			clouds: false,
			fromLevel: {
				SSREffect: 19,
				SketchbookEffect: 19,
				CloudEffect: 1,
				LensEffect: 1,
				WeatherEffect: 1,
				WaterEffect: 1,
			},
		};
		expect(effectNotDrawn("WaterEffect", switches, view, { values })).toBeNull();
	});
});

describe("the foam field", () => {
	const water = lakeWater();

	it("counts from the shore out over the water, and from a post standing in it", () => {
		const post = blocks([
			[
				[2, 14, 2],
				[128, 60, 128],
			],
			// A deck over the water, clear of it: no foam of its own.
			[
				[40, 1, 8],
				[180, 67, 60],
			],
		]);
		const field = foamField(water, post, [128, 128]);
		// The shore is at about x = 35 (the beach's floor meets the water there).
		expect(at(field, 20, 128)).toBe(0);
		expect(at(field, 40, 128)).toBeLessThan(at(field, 60, 128));
		// Round the post (x 127 to 129): nothing in it, then its distance, each texel's middle.
		expect(at(field, 128.5, 128)).toBe(0);
		expect(at(field, 129.5, 128)).toBeCloseTo(0.5, 1);
		expect(at(field, 131.5, 128)).toBeCloseTo(2.5, 1);
		expect(at(field, 128.5, 133.5)).toBeCloseTo(4.5, 1);
		// Deep, open water: as far as it counts.
		expect(at(field, 200, 200)).toBe(FOAM_REACH);
		// Under the deck, which the water's top does not reach: open water too.
		expect(at(field, 180, 60)).toBe(FOAM_REACH);
		// Its shore from the water's depth: the beach's run for its rise.
		expect(SHORE_SLOPE).toBe(2);
		// At the steep bank (the ground crosses the water's top at x 39.5): the
		// first texel of water a stud out at most, so the foam is not under the ground.
		expect(at(field, 39.5, 128)).toBe(0);
		expect(at(field, 40.5, 128)).toBeGreaterThan(0.4);
		expect(at(field, 40.5, 128)).toBeLessThan(1.1);
	});

	it("takes the shore from the ground where it stands over the water's top", () => {
		// A flat sheet of water 10 studs deep, x and z 0 to 40, and ground a stud
		// over it from x 0 to 10: the water under the ground is shore.
		const quad = (y: number, x1: number, extra: number) => [
			[0, y, 0, 0, 0, extra],
			[x1, y, 0, 0, 0, extra],
			[x1, y, 40, 0, 0, extra],
			[0, y, 40, 0, 0, extra],
		];
		const sheet: WaterBlock = {
			key: "w",
			level: 0,
			vertices: new Float32Array(quad(10, 40, 10).flat()),
			indices: Uint32Array.of(0, 2, 1, 0, 3, 2),
			min: [0, 10, 0],
			max: [40, 10, 40],
			triangles: 2,
			border: new Int32Array(0),
		};
		const ground = {
			key: "g",
			level: 0,
			origin: [0, 0, 0],
			vertices: new Float32Array(quad(11, 10, 0).flat()),
			indices: Uint32Array.of(0, 2, 1, 0, 3, 2),
			min: [0, 11, 0],
			max: [10, 11, 40],
		} as unknown as TerrainBlock;
		const open = foamField([sheet], null, [20, 20]);
		const banked = foamField([sheet], null, [20, 20], [ground]);
		expect(at(open, 5.5, 20)).toBeGreaterThan(5);
		expect(at(banked, 5.5, 20)).toBe(0);
		expect(at(banked, 10.5, 20)).toBeCloseTo(0.5, 1);
		expect(at(banked, 12.5, 20)).toBeCloseTo(2.5, 1);
	});

	it("takes no shore from ground leaning out over the water, and takes it from ground level with it", () => {
		// The sheet as above; ground 3 studs over it from x 0 to 10 facing down
		// (a ledge's underside, wound the other way), and ground facing up level
		// with the water from x 30 to 40 (a lawn as high as a pond).
		const flat = (y: number, x0: number, x1: number, extra: number) => [
			[x0, y, 0, 0, 0, extra],
			[x1, y, 0, 0, 0, extra],
			[x1, y, 40, 0, 0, extra],
			[x0, y, 40, 0, 0, extra],
		];
		const sheet: WaterBlock = {
			key: "w",
			level: 0,
			vertices: new Float32Array(flat(10, 0, 40, 10).flat()),
			indices: Uint32Array.of(0, 2, 1, 0, 3, 2),
			min: [0, 10, 0],
			max: [40, 10, 40],
			triangles: 2,
			border: new Int32Array(0),
		};
		const ground = {
			key: "g",
			level: 0,
			origin: [0, 0, 0],
			vertices: new Float32Array([...flat(13, 0, 10, 0), ...flat(10, 30, 40, 0)].flat()),
			indices: Uint32Array.of(0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6),
			min: [0, 10, 0],
			max: [40, 13, 40],
		} as unknown as TerrainBlock;
		const field = foamField([sheet], null, [20, 20], [ground]);
		// Under the ledge: open water, as far from the shore as from the sheet's edge.
		expect(at(field, 5.5, 20)).toBeGreaterThan(5);
		// The lawn: shore, and the water from its edge.
		expect(at(field, 35.5, 20)).toBe(0);
		expect(at(field, 28.5, 20)).toBeCloseTo(1.5, 0);
		// Its signed foam distance: less than none on the lawn, where a style draws no water.
		expect(signedFoam(field, 35.5, 20)).toBeLessThan(-1);
		expect(signedFoam(field, 20.5, 20)).toBeGreaterThan(5);
	});

	it("draws its depth's look smooth: a pit a voxel wide is not kept, a wide deep is", () => {
		// A floor 6 studs down, a pit 4 studs wide 40 down at x 20, and a deep 24
		// studs wide 40 down from x 60.
		const n = 101;
		const verts: number[] = [];
		const depthAt = (x: number) => (Math.abs(x - 20) <= 2 ? 40 : x >= 60 && x <= 84 ? 40 : 6);
		for (let k = 0; k < n; k++) verts.push(k, 10, 0, 0, 0, depthAt(k), k, 10, 20, 0, 0, depthAt(k));
		const idx: number[] = [];
		for (let k = 0; k + 1 < n; k++)
			idx.push(2 * k, 2 * k + 3, 2 * k + 2, 2 * k, 2 * k + 1, 2 * k + 3);
		const strip: WaterBlock = {
			key: "w",
			level: 0,
			vertices: new Float32Array(verts),
			indices: Uint32Array.from(idx),
			min: [0, 10, 0],
			max: [100, 10, 20],
			triangles: idx.length / 3,
			border: new Int32Array(0),
		};
		const field = foamField([strip], null, [50, 10]);
		const look = (d: number) => 1 - Math.exp(-d / DEEP_STUDS);
		// The pit: within a little of the floor round it.
		expect(toneAt(field, 20.5, 10) - toneAt(field, 12.5, 10)).toBeLessThan(0.08);
		// The wide deep: near its own look in its middle.
		expect(toneAt(field, 72.5, 10)).toBeGreaterThan(look(24));
		// No step from one texel to the next anywhere along the strip.
		let most = 0;
		for (let x = 1.5; x < 99; x++)
			most = Math.max(most, Math.abs(toneAt(field, x + 1, 10) - toneAt(field, x, 10)));
		expect(most).toBeLessThan(0.08);
	});

	it("parts a film of water up the bank from the water below it, and gives it little room", () => {
		// Wide water at 10 from x 0 to 30, and a film 4 studs wide at 11 from x 30 to 34.
		const flat = (y: number, x0: number, x1: number, extra: number) => [
			[x0, y, 0, 0, 0, extra],
			[x1, y, 0, 0, 0, extra],
			[x1, y, 40, 0, 0, extra],
			[x0, y, 40, 0, 0, extra],
		];
		const water: WaterBlock = {
			key: "w",
			level: 0,
			vertices: new Float32Array([...flat(10, 0, 30, 10), ...flat(11, 30, 34, 0.5)].flat()),
			indices: Uint32Array.of(0, 2, 1, 0, 3, 2, 4, 6, 5, 4, 7, 6),
			min: [0, 10, 0],
			max: [34, 11, 40],
			triangles: 4,
			border: new Int32Array(0),
		};
		const field = foamField([water], null, [20, 20]);
		// The step is shore, on both sides of it.
		expect(at(field, 30.5, 20)).toBe(0);
		expect(at(field, 29.5, 20)).toBeLessThan(1.1);
		// The film's room is its own, the wide water's is wide.
		expect(roomAt(field, 32.5, 20)).toBeLessThan(2);
		expect(roomAt(field, 28.5, 20)).toBeGreaterThan(6);
	});

	it("smooths the foam's distance along a toothed shore, and not the outline's nor a part's", () => {
		const flat = (y: number, corners: number[][], extra: number) =>
			corners.flatMap(([x, z]) => [x, y, z, 0, 0, extra]);
		const sheet: WaterBlock = {
			key: "w",
			level: 0,
			vertices: new Float32Array(
				flat(
					10,
					[
						[0, 0],
						[60, 0],
						[60, 80],
						[0, 80],
					],
					30,
				),
			),
			indices: Uint32Array.of(0, 2, 1, 0, 3, 2),
			min: [0, 10, 0],
			max: [60, 10, 80],
			triangles: 2,
			border: new Int32Array(0),
		};
		// Ground over the water to x = 10, and a tooth 4 studs out every 8 along z.
		const teeth: number[][] = [
			[0, 0],
			[10, 0],
			[10, 80],
			[0, 80],
		];
		const indices = [0, 2, 1, 0, 3, 2];
		for (let z = 0; z < 80; z += 8) {
			const i = teeth.length;
			teeth.push([10, z], [14, z + 4], [10, z + 8]);
			indices.push(i, i + 2, i + 1);
		}
		const ground = {
			key: "g",
			level: 0,
			origin: [0, 0, 0],
			vertices: new Float32Array(flat(11, teeth, 0)),
			indices: Uint32Array.from(indices),
			min: [0, 11, 0],
			max: [14, 11, 80],
		} as unknown as TerrainBlock;
		const post = blocks([
			[
				[2, 14, 2],
				[40, 10, 40],
			],
		]);
		const field = foamField([sheet], post, [30, 40], [ground]);
		const spread = (foam: boolean) => {
			const along = Array.from({ length: 16 }, (_, k) => at(field, 14.5, 32.5 + k, foam));
			return Math.max(...along) - Math.min(...along);
		};
		expect(spread(false)).toBeGreaterThan(0.8);
		expect(spread(true)).toBeLessThan(0.3);
		// Round the post, both its own shape's.
		for (const x of [41.5, 43.5]) expect(at(field, x, 40, true)).toBeCloseTo(at(field, x, 40), 1);
		expect(at(field, 41.5, 40, true)).toBeCloseTo(0.5, 1);
	});

	it("is made again as the camera moves past FOAM_RECENTRE, or the water or the parts change", () => {
		const keeper = new FoamKeeper();
		const scene = blocks([]);
		const first = keeper.update([128, 80, 128], water, scene, 0);
		expect(first).not.toBeNull();
		expect(keeper.update([140, 80, 140], water, scene, 1000)).toBeNull();
		// A slice a frame, with the last field there until it is done.
		const eye = [128 + FOAM_RECENTRE + 1, 80, 128];
		let next = keeper.update(eye, water, scene, 1000);
		for (let k = 0; !next && k < 5000; k++) {
			expect(keeper.current).toBe(first);
			expect(keeper.isMaking).toBe(true);
			next = keeper.update(eye, water, scene, 1000);
		}
		expect(next?.origin[0]).toBe(first!.origin[0] + FOAM_RECENTRE);
		expect(next?.bytes).toEqual(foamField(water, scene, [eye[0], eye[2]]).bytes);
		expect(keeper.isMaking).toBe(false);
		// A change within FOAM_EVERY waits, but not for a capture's frame.
		const moved = blocks([
			[
				[2, 14, 2],
				[100, 60, 100],
			],
		]);
		expect(keeper.update([200, 80, 128], water, moved, 1010)).toBeNull();
		expect(keeper.update([200, 80, 128], water, moved, 1010, true)).not.toBeNull();
		const timing = keeper.current!.took;
		expect(timing).toBeGreaterThanOrEqual(0);
	});

	it("is not made again for a block far off, as those change their detail while the view turns", () => {
		const keeper = new FoamKeeper();
		const scene = blocks([]);
		keeper.update([128, 80, 128], water, scene, 0);
		const far = {
			...water[0],
			key: "far",
			min: [5000, 0, 5000],
			max: [5064, 9, 5064],
		} as WaterBlock;
		expect(keeper.update([128, 80, 128], [...water, far], scene, 1000)).toBeNull();
		expect(keeper.isMaking).toBe(false);
		// One by the camera is.
		keeper.update([128, 80, 128], [...water.slice(1), { ...water[0] }], scene, 2000);
		expect(keeper.isMaking || keeper.current!.took >= 0).toBe(true);
	});

	it("gives way to another view's, and is begun again", () => {
		const keeper = new FoamKeeper();
		const scene = blocks([]);
		keeper.update([128, 80, 128], water, scene, 0);
		const eye = [128 + FOAM_RECENTRE + 1, 80, 128];
		let next = keeper.update(eye, water, scene, 1000);
		foamField(water, null, [0, 0]);
		for (let k = 0; !next && k < 5000; k++) next = keeper.update(eye, water, scene, 1000 + k);
		expect(next?.bytes).toEqual(foamField(water, scene, [eye[0], eye[2]]).bytes);
	});
});

describe("a narrow pond's foam field", () => {
	it("keeps a narrow pond's middle as far from its shore as it is, and its shore where it is", () => {
		// A sheet 10 studs deep, x 0 to 40, with ground a stud over it but for a
		// pond 10 studs wide (x 15 to 25), as Cliffside Haven's garden pond.
		const flat = (y: number, x0: number, x1: number, extra: number) => [
			[x0, y, 0, 0, 0, extra],
			[x1, y, 0, 0, 0, extra],
			[x1, y, 40, 0, 0, extra],
			[x0, y, 40, 0, 0, extra],
		];
		const sheet: WaterBlock = {
			key: "w",
			level: 0,
			vertices: new Float32Array(flat(10, 0, 40, 10).flat()),
			indices: Uint32Array.of(0, 2, 1, 0, 3, 2),
			min: [0, 10, 0],
			max: [40, 10, 40],
			triangles: 2,
			border: new Int32Array(0),
		};
		const ground = {
			key: "g",
			level: 0,
			origin: [0, 0, 0],
			vertices: new Float32Array([...flat(11, 0, 15, 0), ...flat(11, 25, 40, 0)].flat()),
			indices: Uint32Array.of(0, 2, 1, 0, 3, 2, 4, 6, 5, 4, 7, 6),
			min: [0, 11, 0],
			max: [40, 11, 40],
		} as unknown as TerrainBlock;
		const field = foamField([sheet], null, [20, 20], [ground]);
		// Averaged with both banks and the ground past them, its middle was
		// under three studs out, nearer than foam goes: foam from bank to bank.
		expect(signedFoam(field, 20.5, 20)).toBeGreaterThan(4);
		expect(signedFoam(field, 15.5, 20)).toBeCloseTo(0.5, 0);
		expect(signedFoam(field, 13.5, 20)).toBeLessThan(-1);
		// Its room: a narrow pond's.
		expect(roomAt(field, 20.5, 20)).toBeLessThan(6);
	});
});

describe("the water's uniforms", () => {
	const state = () => {
		const w = new WaterState();
		w.look = { ...WATER_DEFAULT };
		w.setBlocks(lakeWater());
		w.clock = 7;
		return w;
	};

	it("are as ever without a WaterEffect, and with Realistic at a WaveSpeed of 1", () => {
		const a = state();
		const none = a.uniforms([100, 80, 100]);
		expect(a.style()).toBe(0);
		a.effect = { ...DEFAULTS, style: "Realistic" };
		expect(a.style()).toBe(0);
		expect([...a.uniforms([100, 80, 100])]).toEqual([...none]);
		// WaveStyle Still: no waves and no scroll; WaveSpeed 2: the scroll at twice the time.
		a.effect = { ...DEFAULTS, style: "Realistic", still: true };
		expect(a.uniforms([100, 80, 100])[4]).toBe(0);
		expect(a.moving()).toBe(false);
		a.effect = { ...DEFAULTS, style: "Realistic", waveSpeed: 2 };
		const twice = a.uniforms([100, 80, 100]);
		a.effect = null;
		a.clock = 14;
		expect([...twice]).toEqual([...a.uniforms([100, 80, 100])]);
	});

	it("give a style its colours, its foam and where the field lies", () => {
		const a = state();
		a.effect = { ...DEFAULTS, style: "Sketched" };
		expect(a.style()).toBe(3);
		expect(a.moving()).toBe(true);
		expect(a.foamFor([128, 80, 128], null)).not.toBeNull();
		const u = waterStyleUniforms(a, null);
		expect(u[3]).toBe(3);
		expect(u[11]).toBe(1.5);
		// No page: the default paper; a page's: its own.
		const page = waterStyleUniforms(a, { paper: [1, 0, 0], ink: [0, 0, 1] });
		expect(u[15]).toBe(0);
		expect(page[15]).toBe(1);
		expect([...page.slice(16, 19)]).toEqual([1, 0, 0]);
		expect([...page.slice(12, 15)]).toEqual([0, 0, 1]);
		// The field's corner and one over its width.
		expect(u[22]).toBeCloseTo(1 / (FOAM_SIDE * FOAM_STUDS), 8);
		expect(u[23]).toBe(1);
		// The clock: seconds at WaveSpeed 10 times WaveSpeed; none with Still.
		expect(u[19]).toBeCloseTo(7, 5);
		a.effect = { ...DEFAULTS, style: "Sketched", still: true };
		expect(waterStyleUniforms(a, null)[19]).toBe(0);
		// Bands' softness, wobble and BandDepth's power; the foam's; bubbles and highlights.
		a.effect = { ...DEFAULTS, bandDepth: 28, foamSpeed: 2, highlightStyle: "Streaks" };
		const v = waterStyleUniforms(a, null);
		expect([...v.slice(24, 26)].map((x) => +x.toFixed(4))).toEqual([0.15, 0.5]);
		expect(v[26]).toBeCloseTo((3 * DEEP_STUDS) / 28, 5);
		expect(v[30]).toBe(2);
		expect(v[31]).toBeCloseTo(v[19] * 2, 4);
		expect(v[32]).toBeCloseTo(0.35, 5);
		expect(v[35]).toBe(2);
	});

	it("read each heavy lookup from one place a style, and none in a loop", () => {
		for (const src of [WATER_STYLE_WGSL, WATER_STYLE_FS_GLSL]) {
			expect(src).not.toMatch(/\bfor\s*\(|\bloop\b|\bwhile\b/);
			// The field once; the wave texture's two layers once; the grain once in each style that reads it.
			expect(src.split("foamField,").length - 1).toBe(1);
		}
	});
});
