/**
 * Terrain's grass (Terrain.Decoration): short blades standing on the Grass
 * material's ground near the camera, as Studio draws them on Grass terrain.
 *
 * The blades are Roswaal's own: a tuft of a few thin triangles, each from
 * its two base corners up to its tip, drawn once for every tuft as a part's
 * shape is drawn for every part (an instance each), in the ground's own
 * vertex layout, so it is lit and shadowed as the ground under it is and
 * takes the Grass material's colour from Terrain.MaterialColors, darker at
 * its roots. Nothing of Roblox's grass is used.
 *
 * Where the tufts stand is worked out once a node of the finest level
 * (terrainLod.ts) is meshed: scattered over its triangles facing up enough,
 * as many to a stud as asked, more where a triangle is more Grass where its
 * materials blend; each tuft's place, turn, height and rank from a hash of
 * the triangle and its number, so a node meshed again grows the same grass.
 * Which are drawn, and how tall, is the view's to say each frame from where
 * the camera is (app/viewport/grass.ts).
 */

import type { RbxInstance } from "../../../core/rbx/dom.js";
import { MATERIALS } from "./materials.js";
import {
	BLEND_ONE,
	BLEND_SHIFT,
	octahedron,
	SKIRT_SHIFT,
	type TerrainBlock,
} from "./terrainBlocks.js";

/** Terrain's grass as the file has it: Decoration, and GrassLength. */
export interface GrassLook {
	on: boolean;
	/** Terrain.GrassLength, 0.1 to 1. */
	length: number;
}

/** Studio's GrassLength for a new Terrain. */
export const GRASS_LENGTH_DEFAULT = 0.7;

/** Terrain's grass, as `terrain`'s properties say; none drawn where it has no Decoration. */
export function grassLook(terrain: RbxInstance | undefined): GrassLook {
	const on = terrain?.props.get("Decoration")?.value === true;
	const v = terrain?.props.get("GrassLength")?.value;
	const length =
		typeof v === "number" && Number.isFinite(v)
			? Math.max(0.1, Math.min(1, v))
			: GRASS_LENGTH_DEFAULT;
	return { on, length };
}

/** Workspace.GlobalWind, studs a second; still where the file has none. */
export function globalWind(workspace: RbxInstance | undefined): [number, number, number] {
	const v = workspace?.props.get("GlobalWind")?.value;
	if (
		Array.isArray(v) &&
		v.length >= 3 &&
		v.every((c) => typeof c === "number" && Number.isFinite(c))
	)
		return [v[0], v[1], v[2]];
	return [0, 0, 0];
}

/** A blade's height in studs for each unit of GrassLength, at a tuft's middling height. */
export const GRASS_STUDS = 1.3;

/** The Grass material's row in MATERIALS: where tufts stand. */
export const GRASS_ROW = MATERIALS.findIndex((m) => m.name === "Grass");

/** Blades in a tuft. */
export const TUFT_BLADES = 4;

/**
 * Floats a tuft: its root's x, y and z (world, studs), its turn's cosine and
 * sine, its height (a share), rank (0 to 1) and phase, and its lean across x
 * and z for each unit of height. The turn and the lean worked out once here,
 * not for every tuft each time the camera moves.
 */
export const TUFT_FLOATS = 10;

/** One node's tufts: TUFT_FLOATS each, and their box. */
export interface GrassTufts {
	data: Float32Array;
	count: number;
	min: [number, number, number];
	max: [number, number, number];
	/** The Grass material's colour as the node's vertices carry it, sRGB 0 to 255; null with no Grass. */
	colour: [number, number, number] | null;
}

/** A hash of three whole numbers to 0 to 1 (a 32-bit mix, as Murmur3's finaliser). */
function hash3(a: number, b: number, c: number): number {
	let h =
		Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca77) ^ Math.imul(c | 0, 0xc2b2ae3d);
	h ^= h >>> 16;
	h = Math.imul(h, 0x85ebca6b);
	h ^= h >>> 13;
	h = Math.imul(h, 0xc2b2ae35);
	h ^= h >>> 16;
	return (h >>> 0) / 4294967296;
}

/** A terrain vertex's look (packTerrainLook's 24 bits) from the z its normal slot carries. */
const lookOf = (z: number) => Math.round(-z - 2) & 0xffffff;

/**
 * Node `block`'s tufts (a node of the finest level), `perStud` to a square
 * stud of Grass at most: on triangles whose face is within 45 degrees of
 * up (a blade is lit as level ground is, so none stands on a steep slope), as many as their area holds, each kept by how much Grass its place
 * is where the triangle blends materials. No skirt grows any.
 */
export function grassTufts(block: TerrainBlock, perStud: number): GrassTufts {
	const work = grassTuftsOver(block, perStud);
	for (;;) {
		const step = work.next();
		if (step.done) return step.value;
	}
}

/** Triangles grassTuftsOver works through between its pauses: a tenth of a millisecond or so. */
const TRIANGLES_A_STEP = 64;

/** grassTufts a few triangles at a time, for a caller that shares the work out over frames. */
export function* grassTuftsOver(
	block: TerrainBlock,
	perStud: number,
): Generator<undefined, GrassTufts, undefined> {
	const v = block.vertices;
	const blend = block.blend;
	const idx = block.indices;
	const o = block.origin;
	const out: number[] = [];
	const min: [number, number, number] = [Infinity, Infinity, Infinity];
	const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
	let colour: [number, number, number] | null = null;
	const grassOf = new Float64Array(3);
	const p = [0, 0, 0, 0, 0, 0, 0, 0, 0];
	for (let t = 0; t < idx.length; t += 3) {
		if (t % (TRIANGLES_A_STEP * 3) === 0 && t > 0) yield;
		let any = false;
		let skirt = false;
		for (let k = 0; k < 3; k++) {
			const i = idx[t + k];
			if (blend[i * 2 + 1] >>> SKIRT_SHIFT !== 0) skirt = true;
			// The vertex's own material: its corner of the triangle's (see packBlock).
			const corner = blend[i * 2] >>> BLEND_SHIFT;
			const look =
				corner === BLEND_ONE || corner === 0
					? lookOf(v[i * 6 + 5])
					: corner === 1
						? blend[i * 2] & 0xffffff
						: blend[i * 2 + 1] & 0xffffff;
			const grass = (look & 63) === GRASS_ROW;
			grassOf[k] = grass ? 1 : 0;
			if (grass) {
				any = true;
				colour ??= [(look >> 6) & 63, (look >> 12) & 63, (look >> 18) & 63].map((c) =>
					Math.round((c * 255) / 63),
				) as [number, number, number];
			}
			for (let a = 0; a < 3; a++) p[k * 3 + a] = v[i * 6 + a] + o[a];
		}
		if (!any || skirt) continue;
		const e1 = [p[3] - p[0], p[4] - p[1], p[5] - p[2]];
		const e2 = [p[6] - p[0], p[7] - p[1], p[8] - p[2]];
		const n = [
			e1[1] * e2[2] - e1[2] * e2[1],
			e1[2] * e2[0] - e1[0] * e2[2],
			e1[0] * e2[1] - e1[1] * e2[0],
		];
		const len = Math.hypot(n[0], n[1], n[2]);
		if (len < 1e-9 || n[1] < 0.7 * len) continue;
		const area = len / 2;
		// The triangle's own seed: its middle, to an eighth of a stud.
		const sx = Math.round(((p[0] + p[3] + p[6]) / 3) * 8);
		const sy = Math.round(((p[1] + p[4] + p[7]) / 3) * 8);
		const sz = Math.round(((p[2] + p[5] + p[8]) / 3) * 8);
		const seed = Math.floor(hash3(sx, sy, sz) * 2147483647);
		const want = area * perStud;
		let count = Math.floor(want);
		if (hash3(seed, 1, 7) < want - count) count++;
		for (let s = 0; s < count; s++) {
			const r = (k: number) => hash3(seed, s, k);
			let u = r(11);
			let w = r(12);
			if (u + w > 1) {
				u = 1 - u;
				w = 1 - w;
			}
			const b0 = 1 - u - w;
			if (r(13) >= b0 * grassOf[0] + u * grassOf[1] + w * grassOf[2]) continue;
			const x = b0 * p[0] + u * p[3] + w * p[6];
			const y = b0 * p[1] + u * p[4] + w * p[7];
			const z = b0 * p[2] + u * p[5] + w * p[8];
			const turn = r(14) * Math.PI * 2;
			const phase = r(17) * Math.PI * 2;
			const lean = 0.1 * r(18);
			out.push(x, y, z, Math.cos(turn), Math.sin(turn), 0.65 + 0.7 * r(15), r(16), phase);
			out.push(Math.cos(phase) * lean, Math.sin(phase) * lean);
			if (x < min[0]) min[0] = x;
			if (y < min[1]) min[1] = y;
			if (z < min[2]) min[2] = z;
			if (x > max[0]) max[0] = x;
			if (y > max[1]) max[1] = y;
			if (z > max[2]) max[2] = z;
		}
	}
	const data = new Float32Array(out.length);
	for (let i = 0; i < out.length; i++) data[i] = out[i];
	return { data, count: out.length / TUFT_FLOATS, min, max, colour };
}

/** A tuft's shape: the ground's vertex layout (position, then the folded normal and packed look), its indices and blend words. */
export interface TuftMesh {
	vertices: Float32Array;
	indices: Uint16Array;
	blend: Uint32Array;
}

/** How much darker a blade's root is than its tip, and how much lighter its tip than the ground's colour. */
const ROOT_SHADE = 0.72;
const TIP_SHADE = 1.12;

/**
 * The tuft every tuft is drawn as: TUFT_BLADES thin blades round its
 * middle, each a triangle from two base corners 0.12 studs apart to a tip
 * one unit up, leaning a little its own way, both its faces drawn. x and z
 * are studs; y is the height, which each tuft's row scales. Each vertex is
 * a terrain vertex of the Grass material in `colour` (sRGB 0 to 255),
 * darker at the root; its normal is up, tilted a little toward the blade's
 * face, so a blade is lit nearly as the ground it stands on.
 */
export function tuftMesh(colour: readonly number[]): TuftMesh {
	const look = (shade: number) => {
		const six = (c: number) => Math.round((Math.max(0, Math.min(255, c * shade)) * 63) / 255);
		return (
			(GRASS_ROW & 63) | (six(colour[0]) << 6) | (six(colour[1]) << 12) | (six(colour[2]) << 18)
		);
	};
	const root = look(ROOT_SHADE);
	const tip = look(TIP_SHADE);
	const vertices = new Float32Array(TUFT_BLADES * 3 * 6);
	const indices = new Uint16Array(TUFT_BLADES * 6);
	const blend = new Uint32Array(TUFT_BLADES * 3 * 2);
	const golden = Math.PI * (3 - Math.sqrt(5));
	for (let k = 0; k < TUFT_BLADES; k++) {
		const a = k * golden;
		const at = 0.08 + 0.22 * ((k * 0.618034) % 1);
		const cx = Math.cos(a) * at;
		const cz = Math.sin(a) * at;
		// Its face turned across the way out from the middle, a little off.
		const f = a + Math.PI / 2 + 0.4 * Math.sin(k * 2.3);
		const half = 0.06;
		const lean = 0.18 + 0.1 * Math.cos(k * 1.7);
		const corners = [
			[cx + Math.cos(f) * half, 0, cz + Math.sin(f) * half, root],
			[cx - Math.cos(f) * half, 0, cz - Math.sin(f) * half, root],
			[cx + Math.cos(a) * lean, 1, cz + Math.sin(a) * lean, tip],
		];
		// Up, tilted toward the blade's face.
		const ny = 1;
		const nx = Math.cos(f + Math.PI / 2) * 0.3;
		const nz = Math.sin(f + Math.PI / 2) * 0.3;
		const l = Math.hypot(nx, ny, nz);
		const [ox, oy] = octahedron(nx / l, ny / l, nz / l);
		corners.forEach(([x, y, z, packed], c) => {
			const i = k * 3 + c;
			vertices.set([x, y, z, ox, oy, -(2 + packed)], i * 6);
			blend[i * 2] = ((packed & 0xffffff) | (BLEND_ONE << BLEND_SHIFT)) >>> 0;
			blend[i * 2 + 1] = 0;
		});
		const b = k * 3;
		indices.set([b, b + 1, b + 2, b, b + 2, b + 1], k * 6);
	}
	return { vertices, indices, blend };
}
