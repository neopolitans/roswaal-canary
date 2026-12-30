/**
 * Where a WaterEffect's foam and outlines go: how far each point of the
 * water round the camera is from where it ends, at the shore or at a part
 * standing in it, baked into a small texture so the water's shader reads
 * it once (waterStyle.ts). No depth texture is read and no pass is split:
 * the parts are known here, as boxes, balls and cylinders, and the water's
 * own top as its triangles.
 *
 * A texel FOAM_STUDS a side holds, for the highest water top over it, the
 * least of: its depth times SHORE_SLOPE (a beach's run for its rise, as the
 * shader takes past the field's edge); the distance from the point on the
 * water there to each part the water's top passes through, from the part's
 * own shape; and none where there is no water, or the water's top is in the
 * ground: where the nearest ground over it, or level with it (GROUND_LEVEL),
 * faces up, so it is the top of the ground the water runs into. The water's surface runs on a voxel under
 * the shore, so without the ground its edge, and the foam along it, lay
 * hidden under a steep bank; and the underside of a cliff leaning out over
 * the water faces down, as the water under it is open (counted as ground,
 * the foam began out on the water under it, studs wide, at any FoamWidth).
 * Then each texel takes the least of its neighbours'
 * plus the step to them (a chamfer distance, two passes), so the shore's
 * distance runs out over the water. Two are kept, each up to FOAM_REACH
 * studs in a byte: the distance as it is, for the outline, and one for the
 * foam and the rings, the shore's part of it averaged over SHORE_SMOOTH
 * texels each way, twice, as the ground meets the water in teeth a voxel
 * long and lines along the shore showed each; but as it is where the water
 * is narrow (keepNarrow), as a pond a few voxels across is, which averaged
 * was nearer its shore everywhere than FoamWidth.
 *
 * A third is how deep the water looks there, 0 to 1 (DEEP_STUDS), none
 * where there is no water, worked out at half the field's resolution: its
 * deeps narrower than TONE_OPEN each way taken out (the least over that
 * many each way, then the most), then averaged over TONE_SMOOTH each way,
 * twice (near enough a Gaussian): a style's colours by depth. The depth each vertex carries is
 * one sample a voxel, so colour edges drawn from it ran along the
 * triangles: a pit a voxel wide in a lake's floor was a dark hexagon, a
 * steep drop a stair of facets.
 *
 * The foam's distance is kept signed: less than none in the ground, how far
 * from the water, so a style draws none of the water's top past its
 * shore's zero, which lies in the ground or level with it (the pond's
 * surface run a voxel into a lawn as high as it showed as sheets of foam
 * over the lawn). A fourth is the room the water has (roomOf), so foam
 * takes no more than its share of a narrow sheet of water: a film of
 * shoreline water a voxel wide was foam from edge to edge.
 *
 * Made again as the camera moves FOAM_RECENTRE studs from the field's
 * middle, and as the parts, or the water's or the ground's blocks within
 * it, change, no more than once every FOAM_EVERY milliseconds while they
 * keep changing. A block far off that changes its detail is no reason:
 * they do all the while the view turns. It is made a little each frame
 * (FOAM_SLICE), and the last field stands until it is done: made at one go
 * it held up a frame for a tenth of a second where many parts stand in the
 * water.
 */

import type { PlaceScene } from "../../core/scene.js";
import { SCENE_KINDS, SCENE_STRIDE } from "../../core/scene.js";
import type { TerrainBlock } from "../../core/terrainBlocks.js";
import { WATER_VERTEX, type WaterBlock } from "../../core/terrainWater.js";

/** Texels a side. */
export const FOAM_SIDE = 512;
/** Studs a texel. */
export const FOAM_STUDS = 1;
/** Studs the field counts to: past this, as far as it matters. */
export const FOAM_REACH = 16;
/** Studs into the ground the foam's signed distance counts to. */
export const FOAM_IN = 2;
/** Texels at most from each texel the room the water has is looked for at. */
const ROOM = 12;
/** Studs of a beach's run for each stud of its rise: the shore's distance from the water's depth. */
export const SHORE_SLOPE = 2;
/** Texels each way the shore's distance is averaged over, twice: about a voxel. */
const SHORE_SMOOTH = 3;
/** Half-texels (two studs) each way the depth's look is averaged over, twice: a voxel and a half. */
const TONE_SMOOTH = 3;
/** Half-texels each way a deep must reach to be kept in the depth's look: a pit a voxel or two wide is not. */
const TONE_OPEN = 2;
/** Studs of water under a point at which it looks about two thirds deep (1 - 1/e). */
export const DEEP_STUDS = 14;
/** Studs the camera moves from the field's middle before it is made again round it. */
export const FOAM_RECENTRE = 64;
/** The least time between two makings while the water or the parts keep changing, ms. */
export const FOAM_EVERY = 300;
/** Milliseconds of a frame a field may take as it is made. */
export const FOAM_SLICE = 2;

/** Bytes a texel: the foam's distance (signed: see FOAM_IN), the outline's, how deep the water looks, and the room the water has. */
export const FOAM_TEXEL = 4;

/** A field: its texels, x fastest, FOAM_TEXEL bytes each, and the world's x and z at its first texel's corner. */
export interface FoamField {
	bytes: Uint8Array;
	origin: [number, number];
	/** Milliseconds it took to make. */
	took: number;
}

const N = FOAM_SIDE;
const heights = new Float32Array(N * N);
const dist = new Float32Array(N * N);
/** The foam's: `dist` averaged; and room to work it out in. */
const smooth = new Float32Array(N * N);
const turned = new Float32Array(N * N);
/** How deep the water looks at each texel, 0 to 1, then averaged. */
const tone = new Float32Array(N * N);
/** The nearest ground over each texel's water top, studs, and whether it faces up there. */
const groundAt = new Float32Array(N * N);
const groundUp = new Uint8Array(N * N);
/** The widest circle of water each texel is in: the room the water has. */
const room = new Float32Array(N * N);
/** The foam's distance before it is averaged, signed as `smooth`: what narrow water keeps (keepNarrow). */
const sharp = new Float32Array(N * N);

/** The water's top over the field: its lowest and highest, and the texels it is in. */
interface Top {
	lo: number;
	hi: number;
	x0: number;
	x1: number;
	z0: number;
	z1: number;
}

/**
 * The field round `centre` (x, z): the water's top from `blocks`, and the
 * solid parts of `scene` (its see-through ones left out, as foam round glass
 * would show through it).
 */
export function foamField(
	blocks: readonly WaterBlock[],
	scene: PlaceScene | null,
	centre: readonly [number, number],
	terrain: readonly TerrainBlock[] = NO_GROUND,
): FoamField {
	const job = making(blocks, scene, centre, terrain);
	for (;;) {
		const next = job.next();
		if (next.done) return next.value;
	}
}

/** Whether a block is over the field whose first corner is at `ox`, `oz`. */
const isOver = (
	b: { min: readonly number[]; max: readonly number[] },
	ox: number,
	oz: number,
): boolean => {
	const side = N * FOAM_STUDS;
	return !(b.max[0] < ox || b.min[0] > ox + side || b.max[2] < oz || b.min[2] > oz + side);
};

/** The arrays a field is made in are all fields' own: whose turn it is with them, by number. */
let turn = 0;

/** foamField's work, in pieces of a millisecond or a few: after each, somebody else may have the arrays (`turn`). */
function* making(
	blocks: readonly WaterBlock[],
	scene: PlaceScene | null,
	centre: readonly [number, number],
	terrain: readonly TerrainBlock[],
): Generator<void, FoamField, void> {
	turn++;
	const start = typeof performance === "undefined" ? 0 : performance.now();
	const half = (N * FOAM_STUDS) / 2;
	const ox = Math.round(centre[0] / FOAM_RECENTRE) * FOAM_RECENTRE - half;
	const oz = Math.round(centre[1] / FOAM_RECENTRE) * FOAM_RECENTRE - half;
	heights.fill(-Infinity);
	dist.fill(EDGE);
	tone.fill(0);
	const top: Top = { lo: Infinity, hi: -Infinity, x0: N, x1: -1, z0: N, z1: -1 };
	for (const b of blocks) {
		if (!isOver(b, ox, oz)) continue;
		rasterTops(b, ox, oz, top);
		yield;
	}
	smooth.fill(-FOAM_IN);
	room.fill(0);
	if (top.lo > top.hi) return finish(ox, oz, start);
	groundAt.fill(Infinity);
	for (const b of terrain) {
		if (!isOver(b, ox, oz)) continue;
		if (b.max[1] < top.lo - GROUND_LEVEL || b.min[1] > top.hi + GROUND_OVER) continue;
		groundOver(b, ox, oz, top);
		yield;
	}
	inGround(top);
	steps(top);
	yield;
	yield* smoothShore(top);
	yield* smoothTone(top);
	if (scene) yield* addParts(scene, ox, oz, top);
	yield;
	roomOf(top);
	yield;
	keepNarrow(top);
	yield;
	return finish(ox, oz, start);
}

const NO_GROUND: readonly TerrainBlock[] = [];
const NO_WATER: readonly WaterBlock[] = [];
/**
 * A texel with no water, or under the ground: half a texel short of none,
 * as the water's edge lies on average half a texel from its middle. Counted
 * from 0 the shore's distance was a texel too far out at a steep bank, and
 * the foam along it lay under the ground.
 */
const EDGE = -0.5 * FOAM_STUDS;
/** Studs over the water's top the ground is counted as its shore at most: higher is an overhang or a roof. */
const GROUND_OVER = 8;
/**
 * Studs under the water's top ground facing up is counted as level with it,
 * so the water there is in the ground: a lawn as high as a pond's water,
 * which the pond's surface runs a voxel into, was taken for open water, and
 * foam drawn round the voxel's edge out on the lawn.
 */
const GROUND_LEVEL = 0.1;

/**
 * For each texel the block's ground passes over the water's top in, from
 * GROUND_LEVEL under it to GROUND_OVER above it, the nearest such ground and whether
 * it faces up there (its triangles are wound counter-clockwise seen from
 * outside): inGround then makes shore what of the water's surface lies
 * under the bank.
 */
function groundOver(b: TerrainBlock, ox: number, oz: number, top: Top): void {
	const v = b.vertices;
	const idx = b.indices;
	const [bx0, by0, bz0] = b.origin;
	for (let t = 0; t + 2 < idx.length; t += 3) {
		const a = idx[t] * 6;
		const c1 = idx[t + 1] * 6;
		const c2 = idx[t + 2] * 6;
		const ya = v[a + 1] + by0;
		const yb = v[c1 + 1] + by0;
		const yc = v[c2 + 1] + by0;
		if (Math.max(ya, yb, yc) < top.lo - GROUND_LEVEL || Math.min(ya, yb, yc) > top.hi + GROUND_OVER)
			continue;
		const ax = (v[a] + bx0 - ox) / FOAM_STUDS;
		const az = (v[a + 2] + bz0 - oz) / FOAM_STUDS;
		const bx = (v[c1] + bx0 - ox) / FOAM_STUDS;
		const bz = (v[c1 + 2] + bz0 - oz) / FOAM_STUDS;
		const cx = (v[c2] + bx0 - ox) / FOAM_STUDS;
		const cz = (v[c2 + 2] + bz0 - oz) / FOAM_STUDS;
		const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
		// An upright face (a skirt, a cliff) covers nothing across x and z.
		if (Math.abs(area) < 1e-6) continue;
		// Its outward normal's y is less than none times its area across x and z.
		const up = area < 0 ? 1 : 0;
		const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx) - 0.5));
		const x1 = Math.min(N - 1, Math.ceil(Math.max(ax, bx, cx) - 0.5));
		const z0 = Math.max(0, Math.floor(Math.min(az, bz, cz) - 0.5));
		const z1 = Math.min(N - 1, Math.ceil(Math.max(az, bz, cz) - 0.5));
		if (x0 > x1 || z0 > z1) continue;
		const inv = 1 / area;
		for (let z = z0; z <= z1; z++) {
			const pz = z + 0.5;
			for (let x = x0; x <= x1; x++) {
				const k = z * N + x;
				const h = heights[k];
				if (h === -Infinity || dist[k] <= 0) continue;
				const px = x + 0.5;
				const wb = ((px - ax) * (cz - az) - (cx - ax) * (pz - az)) * inv;
				const wc = ((bx - ax) * (pz - az) - (px - ax) * (bz - az)) * inv;
				const wa = 1 - wb - wc;
				if (wa < -1e-3 || wb < -1e-3 || wc < -1e-3) continue;
				const y = wa * ya + wb * yb + wc * yc;
				if (y > h - GROUND_LEVEL && y < h + GROUND_OVER && y < groundAt[k]) {
					groundAt[k] = y;
					groundUp[k] = up;
				}
			}
		}
	}
}

/** Each texel whose water top's nearest ground over it faces up made shore: it is in the ground. */
function inGround(top: Top): void {
	for (let z = top.z0; z <= top.z1; z++)
		for (let k = z * N + top.x0; k <= z * N + top.x1; k++)
			if (groundAt[k] !== Infinity && groundUp[k]) {
				dist[k] = EDGE;
				tone[k] = 0;
			}
}

/** The field's texels as bytes. */
function finish(ox: number, oz: number, start: number): FoamField {
	const bytes = new Uint8Array(N * N * FOAM_TEXEL);
	const byte = (d: number) => (Math.min(Math.max(d, 0), FOAM_REACH) / FOAM_REACH) * 255 + 0.5;
	const signed = (d: number) =>
		((Math.min(Math.max(d, -FOAM_IN), FOAM_REACH) + FOAM_IN) / (FOAM_REACH + FOAM_IN)) * 255 + 0.5;
	for (let k = 0; k < N * N; k++) {
		bytes[k * FOAM_TEXEL] = signed(smooth[k]);
		bytes[k * FOAM_TEXEL + 1] = byte(dist[k]);
		bytes[k * FOAM_TEXEL + 2] = Math.min(Math.max(tone[k], 0), 1) * 255 + 0.5;
		bytes[k * FOAM_TEXEL + 3] = byte(room[k]);
	}
	const end = typeof performance === "undefined" ? 0 : performance.now();
	return { bytes, origin: [ox, oz], took: end - start };
}

/**
 * The block's triangles that face up, each texel whose middle is in one
 * given the water's height there and its depth times SHORE_SLOPE, where it
 * is the highest water over that texel.
 */
function rasterTops(b: WaterBlock, ox: number, oz: number, top: Top): void {
	const v = b.vertices;
	const idx = b.indices;
	const s = WATER_VERTEX;
	for (let t = 0; t + 2 < idx.length; t += 3) {
		const a = idx[t] * s;
		const c1 = idx[t + 1] * s;
		const c2 = idx[t + 2] * s;
		const ax = (v[a] - ox) / FOAM_STUDS;
		const az = (v[a + 2] - oz) / FOAM_STUDS;
		const bx = (v[c1] - ox) / FOAM_STUDS;
		const bz = (v[c1 + 2] - oz) / FOAM_STUDS;
		const cx = (v[c2] - ox) / FOAM_STUDS;
		const cz = (v[c2 + 2] - oz) / FOAM_STUDS;
		// Its area across x and z against its whole: a side, nearly upright, is left out.
		const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
		const e1 = [v[c1] - v[a], v[c1 + 1] - v[a + 1], v[c1 + 2] - v[a + 2]];
		const e2 = [v[c2] - v[a], v[c2 + 1] - v[a + 1], v[c2 + 2] - v[a + 2]];
		const nx = e1[1] * e2[2] - e1[2] * e2[1];
		const ny = e1[2] * e2[0] - e1[0] * e2[2];
		const nz = e1[0] * e2[1] - e1[1] * e2[0];
		if (Math.abs(ny) < 0.5 * Math.hypot(nx, ny, nz) || Math.abs(area) < 1e-9) continue;
		const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx) - 0.5));
		const x1 = Math.min(N - 1, Math.ceil(Math.max(ax, bx, cx) - 0.5));
		const z0 = Math.max(0, Math.floor(Math.min(az, bz, cz) - 0.5));
		const z1 = Math.min(N - 1, Math.ceil(Math.max(az, bz, cz) - 0.5));
		if (x0 > x1 || z0 > z1) continue;
		const inv = 1 / area;
		const ya = v[a + 1];
		const yb = v[c1 + 1];
		const yc = v[c2 + 1];
		const da = v[a + 5];
		const db = v[c1 + 5];
		const dc = v[c2 + 5];
		for (let z = z0; z <= z1; z++) {
			const pz = z + 0.5;
			for (let x = x0; x <= x1; x++) {
				const px = x + 0.5;
				// Barycentric weights; a little past the edges, so no texel between two is missed.
				const wb = ((px - ax) * (cz - az) - (cx - ax) * (pz - az)) * inv;
				const wc = ((bx - ax) * (pz - az) - (px - ax) * (bz - az)) * inv;
				const wa = 1 - wb - wc;
				if (wa < -1e-3 || wb < -1e-3 || wc < -1e-3) continue;
				const y = wa * ya + wb * yb + wc * yc;
				const k = z * N + x;
				if (y <= heights[k]) continue;
				heights[k] = y;
				// A depth of none or less is under the bank.
				const deep = wa * da + wb * db + wc * dc;
				dist[k] = deep > 0 ? Math.min(FOAM_REACH, deep * SHORE_SLOPE) : EDGE;
				tone[k] = deep > 0 ? 1 - Math.exp(-deep / DEEP_STUDS) : 0;
				if (y < top.lo) top.lo = y;
				if (y > top.hi) top.hi = y;
				if (x < top.x0) top.x0 = x;
				if (x > top.x1) top.x1 = x;
				if (z < top.z0) top.z0 = z;
				if (z > top.z1) top.z1 = z;
			}
		}
	}
}

/** Kinds of part by how their shape is measured: a box, a ball, a cylinder along its x. */
const SHAPE: Record<(typeof SCENE_KINDS)[number], 0 | 1 | 2> = {
	block: 0,
	wedge: 0,
	cornerWedge: 0,
	cylinder: 2,
	ball: 1,
	mesh: 0,
};

/** Texels the parts are asked about between two pieces of the work. */
const PARTS_AT_ONCE = 60_000;

/** Each solid part the water's top passes through: its distance into the texels round it. */
function* addParts(scene: PlaceScene, ox: number, oz: number, top: Top): Generator<void> {
	const u = [0, 0, 0, 0, 0, 0, 0, 0, 0];
	const size = [0, 0, 0];
	const half = [0, 0, 0];
	const extent = [0, 0, 0];
	let done = 0;
	for (const kind of SCENE_KINDS) {
		const { data, count } = scene.kinds[kind];
		const shape = SHAPE[kind];
		for (let r = 0; r < count; r++) {
			const o = r * SCENE_STRIDE;
			const px = data[o + 9];
			const py = data[o + 10];
			const pz = data[o + 11];
			if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) continue;
			let ok = true;
			for (let ax = 0; ax < 3; ax++) {
				const cx = data[o + ax * 3];
				const cy = data[o + ax * 3 + 1];
				const cz = data[o + ax * 3 + 2];
				const len = Math.hypot(cx, cy, cz);
				if (!(len > 1e-4) || !Number.isFinite(len)) ok = false;
				size[ax] = len;
				u[ax * 3] = cx / len;
				u[ax * 3 + 1] = cy / len;
				u[ax * 3 + 2] = cz / len;
			}
			if (!ok) continue;
			// Its box square to the world: half of each column's reach along each axis.
			for (let w = 0; w < 3; w++)
				extent[w] =
					0.5 * (Math.abs(data[o + w]) + Math.abs(data[o + 3 + w]) + Math.abs(data[o + 6 + w]));
			if (py - extent[1] > top.hi || py + extent[1] < top.lo) continue;
			const x0 = Math.max(0, Math.floor((px - extent[0] - FOAM_REACH - ox) / FOAM_STUDS));
			const x1 = Math.min(N - 1, Math.floor((px + extent[0] + FOAM_REACH - ox) / FOAM_STUDS));
			const z0 = Math.max(0, Math.floor((pz - extent[2] - FOAM_REACH - oz) / FOAM_STUDS));
			const z1 = Math.min(N - 1, Math.floor((pz + extent[2] + FOAM_REACH - oz) / FOAM_STUDS));
			if (x0 > x1 || z0 > z1) continue;
			done += (x1 - x0 + 1) * (z1 - z0 + 1);
			if (done > PARTS_AT_ONCE) {
				yield;
				done = 0;
			}
			for (let a = 0; a < 3; a++) half[a] = size[a] / 2;
			const radius = Math.min(size[0], size[1], size[2]) / 2;
			const round = Math.min(size[1], size[2]) / 2;
			for (let z = z0; z <= z1; z++) {
				const wz = oz + (z + 0.5) * FOAM_STUDS - pz;
				const outZ = Math.max(0, Math.abs(wz) - extent[2]);
				for (let x = x0; x <= x1; x++) {
					const k = z * N + x;
					const h = heights[k];
					// Only a part the water's top passes through: not one over it, nor one under.
					if (h === -Infinity || dist[k] <= 0 || h > py + extent[1] || h < py - extent[1]) continue;
					const wx = ox + (x + 0.5) * FOAM_STUDS - px;
					// No nearer than its box square to the world is: where something is nearer yet, it is not asked.
					const outX = Math.max(0, Math.abs(wx) - extent[0]);
					const far = Math.max(dist[k], smooth[k], sharp[k]);
					if ((outX * outX + outZ * outZ) * 0.9999 >= far * far) continue;
					const wy = h - py;
					const l0 = u[0] * wx + u[1] * wy + u[2] * wz;
					const l1 = u[3] * wx + u[4] * wy + u[5] * wz;
					const l2 = u[6] * wx + u[7] * wy + u[8] * wz;
					let d: number;
					if (shape === 1) d = Math.hypot(l0, l1, l2) - radius;
					else if (shape === 2) {
						const across = Math.hypot(l1, l2) - round;
						const along = Math.abs(l0) - half[0];
						d =
							Math.hypot(Math.max(across, 0), Math.max(along, 0)) +
							Math.min(Math.max(across, along), 0);
					} else {
						const q0 = Math.abs(l0) - half[0];
						const q1 = Math.abs(l1) - half[1];
						const q2 = Math.abs(l2) - half[2];
						d =
							Math.hypot(Math.max(q0, 0), Math.max(q1, 0), Math.max(q2, 0)) +
							Math.min(Math.max(q0, q1, q2), 0);
					}
					d = Math.max(d, 0);
					if (d < dist[k]) dist[k] = d;
					if (d < smooth[k]) smooth[k] = d;
					if (d < sharp[k]) sharp[k] = d;
				}
			}
		}
	}
}

/**
 * The shore's distance run out over the water in `dist`, and averaged in
 * `smooth`, over the texels the water is in and those the averages reach.
 */
function* smoothShore(top: Top): Generator<void> {
	const r = SHORE_SMOOTH * 2;
	const x0 = Math.max(0, top.x0 - r);
	const x1 = Math.min(N - 1, top.x1 + r);
	const z0 = Math.max(0, top.z0 - r);
	const z1 = Math.min(N - 1, top.z1 + r);
	// Under the ground, how far from the water, less than none: both sides of
	// the shore in one array, or averaging would move the shore out.
	for (let z = z0; z <= z1; z++)
		for (let k = z * N + x0; k <= z * N + x1; k++) turned[k] = dist[k] <= 0 ? FOAM_REACH : EDGE;
	chamfer(dist, x0, x1, z0, z1);
	yield;
	chamfer(turned, x0, x1, z0, z1);
	for (let z = z0; z <= z1; z++)
		for (let k = z * N + x0; k <= z * N + x1; k++) {
			smooth[k] = dist[k] <= 0 ? -turned[k] : dist[k];
			sharp[k] = smooth[k];
		}
	yield;
	for (let pass = 0; pass < 2; pass++) {
		average(smooth, turned, x0, x1, z0, z1, SHORE_SMOOTH);
		average(turned, smooth, z0, z1, x0, x1, SHORE_SMOOTH);
		yield;
	}
}

/**
 * The foam's distance as it was before it was averaged where the water is
 * narrow, by the room it has: from none of it at NARROW[1] studs of room
 * to all of it at NARROW[0]. Averaged, a pond a few voxels across was
 * nearer its shore everywhere than FoamWidth (both its shores and the
 * ground past them in every average), and drawn as foam from bank to bank;
 * and its shore's zero, a stud or two out on the water, faded in over
 * studs. Wide water keeps its average: its shore's teeth.
 */
function keepNarrow(top: Top): void {
	const r = SHORE_SMOOTH * 2;
	const x0 = Math.max(0, top.x0 - r);
	const x1 = Math.min(N - 1, top.x1 + r);
	const z0 = Math.max(0, top.z0 - r);
	const z1 = Math.min(N - 1, top.z1 + r);
	const [lo, hi] = NARROW;
	for (let z = z0; z <= z1; z++)
		for (let k = z * N + x0; k <= z * N + x1; k++) {
			const t = Math.min(Math.max((room[k] - lo) / (hi - lo), 0), 1);
			const wide = t * t * (3 - 2 * t);
			smooth[k] = sharp[k] + (smooth[k] - sharp[k]) * wide;
		}
}

/** Studs of room under which the foam's distance is its own, and over which it is averaged (keepNarrow). */
const NARROW = [4, 8];

/**
 * How deep the water looks averaged, over the texels the water is in and
 * those the averages reach: at half the field's resolution (in `room`'s
 * corner, before the room is worked out), then bilinearly back.
 */
function* smoothTone(top: Top): Generator<void> {
	const r = TONE_SMOOTH * 2 + 1;
	const h = N / 2;
	const x0 = Math.max(0, (top.x0 >> 1) - r);
	const x1 = Math.min(h - 1, (top.x1 >> 1) + r);
	const z0 = Math.max(0, (top.z0 >> 1) - r);
	const z1 = Math.min(h - 1, (top.z1 >> 1) + r);
	const half = room;
	for (let z = z0; z <= z1; z++)
		for (let x = x0; x <= x1; x++) {
			const k = 2 * z * N + 2 * x;
			half[z * N + x] = (tone[k] + tone[k + 1] + tone[k + N] + tone[k + N + 1]) * 0.25;
		}
	extreme(half, turned, x0, x1, z0, z1, -1, TONE_OPEN);
	extreme(turned, half, z0, z1, x0, x1, -1, TONE_OPEN);
	extreme(half, turned, x0, x1, z0, z1, 1, TONE_OPEN);
	extreme(turned, half, z0, z1, x0, x1, 1, TONE_OPEN);
	yield;
	for (let pass = 0; pass < 2; pass++) {
		average(half, turned, x0, x1, z0, z1, TONE_SMOOTH);
		average(turned, half, z0, z1, x0, x1, TONE_SMOOTH);
	}
	yield;
	for (let z = 2 * z0; z <= 2 * z1 + 1; z++) {
		const fz = Math.min(Math.max((z + 0.5) / 2 - 0.5, z0), z1);
		const hz = Math.min(Math.floor(fz), z1 - 1);
		const tz = fz - hz;
		for (let x = 2 * x0; x <= 2 * x1 + 1; x++) {
			const fx = Math.min(Math.max((x + 0.5) / 2 - 0.5, x0), x1);
			const hx = Math.min(Math.floor(fx), x1 - 1);
			const tx = fx - hx;
			const k = hz * N + hx;
			const a = half[k] + (half[k + 1] - half[k]) * tx;
			const b = half[k + N] + (half[k + N + 1] - half[k + N]) * tx;
			tone[z * N + x] = a + (b - a) * tz;
		}
	}
	room.fill(0);
}

/**
 * Each texel whose water top stands more than STEP studs over a
 * neighbour's made shore: where shoreline water held in the ground stands
 * over the water beside it, a film a voxel up the bank. Without, the two
 * were one sheet, the foam along the film's outer edge, out on the bank.
 */
function steps(top: Top): void {
	for (let z = top.z0; z <= top.z1; z++)
		for (let x = top.x0; x <= top.x1; x++) {
			const k = z * N + x;
			const h = heights[k];
			if (h === -Infinity || dist[k] <= 0) continue;
			const over =
				(x > 0 && h - heights[k - 1] > STEP && heights[k - 1] !== -Infinity) ||
				(x < N - 1 && h - heights[k + 1] > STEP && heights[k + 1] !== -Infinity) ||
				(z > 0 && h - heights[k - N] > STEP && heights[k - N] !== -Infinity) ||
				(z < N - 1 && h - heights[k + N] > STEP && heights[k + N] !== -Infinity);
			if (over) {
				dist[k] = EDGE;
				tone[k] = 0;
			}
		}
}

/** Studs a texel's water top may stand over a neighbour's and be one sheet with it. */
const STEP = 0.5;

/** Where `room` looks for a wider circle of water each texel is in: eight ways, at four distances, as steps through the texels and how far each is. */
const ROOM_STEP: number[] = [];
const ROOM_FAR: number[] = [];
for (const r of [2, 4, 7, ROOM])
	for (let a = 0; a < 8; a++) {
		const dx = Math.round(Math.cos((a * Math.PI) / 4) * r);
		const dz = Math.round(Math.sin((a * Math.PI) / 4) * r);
		ROOM_STEP.push(dz * N + dx);
		ROOM_FAR.push(Math.hypot(dx, dz));
	}

/**
 * The room the water has at each texel: the widest circle of water (a
 * texel's distance from the shore, round it) that the texel is in, of those
 * centred at ROOM_STEP from it. A film beside wide water is in none of the
 * wide water's circles, as the shore between is nearer them.
 */
function roomOf(top: Top): void {
	const steps = ROOM_STEP.length;
	for (let z = top.z0; z <= top.z1; z++) {
		const inner = z >= ROOM && z < N - ROOM;
		for (let x = top.x0; x <= top.x1; x++) {
			const k = z * N + x;
			let most = dist[k];
			if (most <= 0) continue;
			// Far enough out the room is its own: no foam is drawn there.
			if (most >= ROOM || !inner || x < ROOM || x >= N - ROOM) {
				room[k] = most;
				continue;
			}
			for (let j = 0; j < steps; j++) {
				const d = dist[k + ROOM_STEP[j]];
				if (d > most && d >= ROOM_FAR[j]) most = d;
			}
			room[k] = most;
		}
	}
	// Out over the shore a little, from the water beside it, so the room read
	// between a texel of water and one of ground is the water's.
	const x0 = Math.max(0, top.x0 - 2);
	const x1 = Math.min(N - 1, top.x1 + 2);
	const z0 = Math.max(0, top.z0 - 2);
	const z1 = Math.min(N - 1, top.z1 + 2);
	// groundAt is done with: room to work in.
	extreme(room, groundAt, x0, x1, z0, z1, 1, 2);
	extreme(groundAt, turned, z0, z1, x0, x1, 1, 2);
	for (let z = z0; z <= z1; z++)
		for (let k = z * N + x0; k <= z * N + x1; k++) if (room[k] <= 0) room[k] = turned[k];
}

/** One row's worth of room for `extreme`: the most so far from a block's start, and from its end. */
const ahead = new Float32Array(N);
const behind = new Float32Array(N);

/**
 * `from`'s rectangle, each texel the least (`sign` -1) or the most (1) of
 * those within `r` either way along x, into `to` with x and z changed over:
 * van Herk's and Gil and Werman's way, the most from each block of 2r + 1's
 * start and from its end, so as many steps a texel whatever `r`.
 */
function extreme(
	from: Float32Array,
	to: Float32Array,
	x0: number,
	x1: number,
	z0: number,
	z1: number,
	sign: number,
	r: number,
): void {
	const span = 2 * r + 1;
	const n = x1 - x0 + 1;
	for (let z = z0; z <= z1; z++) {
		const row = z * N + x0;
		for (let i = 0, b = 0; i < n; i++, b++) {
			if (b === span) b = 0;
			const v = sign * from[row + i];
			ahead[i] = b === 0 || v > ahead[i - 1] ? v : ahead[i - 1];
		}
		// The last block's end is the row's: the blocks begin at 0.
		for (let i = n - 1, b = (n - 1) % span; i >= 0; i--, b--) {
			const v = sign * from[row + i];
			behind[i] = i === n - 1 || b === span - 1 || v > behind[i + 1] ? v : behind[i + 1];
			if (b === 0) b = span;
		}
		for (let i = 0; i < n; i++) {
			const lo = i > r ? i - r : 0;
			const hi = i + r < n ? i + r : n - 1;
			const a = behind[lo];
			const c = ahead[hi];
			to[(x0 + i) * N + z] = sign * (a > c ? a : c);
		}
	}
}

/**
 * Each texel of the rectangle the least of itself and its neighbours' plus
 * the step to them: forward, then back.
 */
function chamfer(into: Float32Array, x0: number, x1: number, z0: number, z1: number): void {
	const s = FOAM_STUDS;
	const diag = Math.SQRT2 * FOAM_STUDS;
	for (let z = z0; z <= z1; z++)
		for (let x = x0; x <= x1; x++) {
			const k = z * N + x;
			let d = into[k];
			if (d <= 0) continue;
			if (x > x0) d = Math.min(d, into[k - 1] + s);
			if (z > z0) {
				d = Math.min(d, into[k - N] + s);
				if (x > x0) d = Math.min(d, into[k - N - 1] + diag);
				if (x < x1) d = Math.min(d, into[k - N + 1] + diag);
			}
			into[k] = d;
		}
	for (let z = z1; z >= z0; z--)
		for (let x = x1; x >= x0; x--) {
			const k = z * N + x;
			let d = into[k];
			if (d <= 0) continue;
			if (x < x1) d = Math.min(d, into[k + 1] + s);
			if (z < z1) {
				d = Math.min(d, into[k + N] + s);
				if (x < x1) d = Math.min(d, into[k + N + 1] + diag);
				if (x > x0) d = Math.min(d, into[k + N - 1] + diag);
			}
			into[k] = d;
		}
}

/** `from`'s rectangle averaged over `r` texels either way along x, into `to` with x and z changed over. */
function average(
	from: Float32Array,
	to: Float32Array,
	x0: number,
	x1: number,
	z0: number,
	z1: number,
	r: number,
): void {
	const inv = 1 / (2 * r + 1);
	for (let z = z0; z <= z1; z++) {
		const row = z * N;
		let sum = 0;
		for (let x = x0 - r; x <= x0 + r; x++) sum += from[row + Math.min(x1, Math.max(x0, x))];
		for (let x = x0; x <= x1; x++) {
			to[x * N + z] = sum * inv;
			sum += from[row + Math.min(x1, x + r + 1)] - from[row + Math.max(x0, x - r)];
		}
	}
}

/** Whether the blocks over a field are the very ones they were, though others changed. */
function sameOver(
	a: readonly (WaterBlock | TerrainBlock)[],
	b: readonly (WaterBlock | TerrainBlock)[],
	[ox, oz]: readonly [number, number],
): boolean {
	if (a === b) return true;
	const was = a.filter((one) => isOver(one, ox, oz));
	const now = b.filter((one) => isOver(one, ox, oz));
	if (was.length !== now.length) return false;
	const had = new Set(was);
	return now.every((one) => had.has(one));
}

/**
 * When a view's field is made again: the camera's move, the water's blocks,
 * the parts and the ground it was made from. It is made a slice a frame.
 */
export class FoamKeeper {
	private field: FoamField | null = null;
	private blocks: readonly WaterBlock[] = NO_WATER;
	private scene: PlaceScene | null = null;
	private terrain: readonly TerrainBlock[] = NO_GROUND;
	private madeAt = -Infinity;
	/** The field under way, and its turn with the arrays. */
	private job: { work: Generator<void, FoamField, void>; turn: number } | null = null;

	/** The field last made, if any. */
	get current(): FoamField | null {
		return this.field;
	}
	/** Whether one is under way, which wants more frames. */
	get isMaking(): boolean {
		return this.job !== null;
	}

	/**
	 * A new field for `eye`, where one is due and done; null where the last
	 * still stands. `now` in ms; `force` makes one for any change at once (a
	 * capture's frame), as the first is made.
	 */
	update(
		eye: readonly number[],
		blocks: readonly WaterBlock[],
		scene: PlaceScene | null,
		now: number,
		force = false,
		terrain: readonly TerrainBlock[] = NO_GROUND,
	): FoamField | null {
		const f = this.field;
		const half = (N * FOAM_STUDS) / 2;
		const atOnce = force || !f;
		if (this.job && !atOnce) return this.goOn(now);
		const moved =
			!f ||
			Math.abs(eye[0] - (f.origin[0] + half)) > FOAM_RECENTRE ||
			Math.abs(eye[2] - (f.origin[1] + half)) > FOAM_RECENTRE;
		if (!moved && !this.job) {
			if (blocks === this.blocks && scene === this.scene && terrain === this.terrain) return null;
			if (!force && now - this.madeAt < FOAM_EVERY) return null;
			if (
				scene === this.scene &&
				sameOver(this.blocks, blocks, f.origin) &&
				sameOver(this.terrain, terrain, f.origin)
			) {
				this.blocks = blocks;
				this.terrain = terrain;
				return null;
			}
		}
		this.blocks = blocks;
		this.scene = scene;
		this.terrain = terrain;
		this.madeAt = now;
		this.job = null;
		if (atOnce) {
			this.field = foamField(blocks, scene, [eye[0], eye[2]], terrain);
			return this.field;
		}
		this.job = { work: making(blocks, scene, [eye[0], eye[2]], terrain), turn: turn + 1 };
		return this.goOn(now);
	}

	/** A slice more of the one under way: the field once it is done. */
	private goOn(now: number): FoamField | null {
		const { job } = this;
		if (!job) return null;
		const clock = () => (typeof performance === "undefined" ? 0 : performance.now());
		const until = clock() + FOAM_SLICE;
		let first = true;
		do {
			// Another view's took the arrays: this one is begun again when it is next due.
			if (turn !== job.turn && !(first && turn === job.turn - 1)) {
				this.job = null;
				this.blocks = NO_WATER;
				return null;
			}
			first = false;
			const next = job.work.next();
			if (next.done) {
				this.job = null;
				this.madeAt = now;
				this.field = next.value;
				return this.field;
			}
		} while (clock() < until);
		return null;
	}

	/** Let go: the next update makes one afresh. */
	drop(): void {
		this.field = this.job = null;
		this.blocks = NO_WATER;
		this.scene = null;
		this.terrain = NO_GROUND;
	}
}
