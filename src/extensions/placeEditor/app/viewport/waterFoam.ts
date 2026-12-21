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
 * own shape; and none where there is no water, or the ground stands over the
 * water's top. The water's surface runs on a voxel under the shore, so
 * without the ground its edge, and the foam along it, lay hidden under a
 * steep bank. Then each texel takes the least of its neighbours'
 * plus the step to them (a chamfer distance, two passes), so the shore's
 * distance runs out over the water. Two are kept, each up to FOAM_REACH
 * studs in a byte: the distance as it is, for the outline, and one for the
 * foam and the rings, the shore's part of it averaged over SHORE_SMOOTH
 * texels each way, twice, as the ground meets the water in teeth a voxel
 * long and lines along the shore showed each.
 *
 * Made again as the camera moves FOAM_RECENTRE studs from the field's
 * middle, and as the water's blocks or the parts change, no more than once
 * every FOAM_EVERY milliseconds while they keep changing.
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
/** Studs of a beach's run for each stud of its rise: the shore's distance from the water's depth. */
export const SHORE_SLOPE = 2;
/** Texels each way the shore's distance is averaged over, twice: about a voxel. */
const SHORE_SMOOTH = 3;
/** Studs the camera moves from the field's middle before it is made again round it. */
export const FOAM_RECENTRE = 64;
/** The least time between two makings while the water or the parts keep changing, ms. */
export const FOAM_EVERY = 300;

/** A field: its texels, x fastest, two bytes each (the foam's distance, then the outline's), and the world's x and z at its first texel's corner. */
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
	const start = typeof performance === "undefined" ? 0 : performance.now();
	const half = (N * FOAM_STUDS) / 2;
	const ox = Math.round(centre[0] / FOAM_RECENTRE) * FOAM_RECENTRE - half;
	const oz = Math.round(centre[1] / FOAM_RECENTRE) * FOAM_RECENTRE - half;
	heights.fill(-Infinity);
	dist.fill(EDGE);
	const top: Top = { lo: Infinity, hi: -Infinity, x0: N, x1: -1, z0: N, z1: -1 };
	for (const b of blocks) {
		if (b.max[0] < ox || b.min[0] > ox + 2 * half || b.max[2] < oz || b.min[2] > oz + 2 * half)
			continue;
		rasterTops(b, ox, oz, top);
	}
	smooth.fill(0);
	if (top.lo > top.hi) return finish(ox, oz, start);
	for (const b of terrain) {
		if (b.max[0] < ox || b.min[0] > ox + 2 * half || b.max[2] < oz || b.min[2] > oz + 2 * half)
			continue;
		if (b.max[1] < top.lo || b.min[1] > top.hi + GROUND_OVER) continue;
		groundOver(b, ox, oz, top);
	}
	smoothShore(top);
	if (scene) addParts(scene, ox, oz, top);
	return finish(ox, oz, start);
}

const NO_GROUND: readonly TerrainBlock[] = [];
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
 * Each texel the block's ground passes over the water's top in, from a
 * hair to GROUND_OVER studs above it, made shore (0): what of the water's
 * surface lies under the bank.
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
		if (Math.max(ya, yb, yc) < top.lo || Math.min(ya, yb, yc) > top.hi + GROUND_OVER) continue;
		const ax = (v[a] + bx0 - ox) / FOAM_STUDS;
		const az = (v[a + 2] + bz0 - oz) / FOAM_STUDS;
		const bx = (v[c1] + bx0 - ox) / FOAM_STUDS;
		const bz = (v[c1 + 2] + bz0 - oz) / FOAM_STUDS;
		const cx = (v[c2] + bx0 - ox) / FOAM_STUDS;
		const cz = (v[c2 + 2] + bz0 - oz) / FOAM_STUDS;
		const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
		// An upright face (a skirt, a cliff) covers nothing across x and z.
		if (Math.abs(area) < 1e-6) continue;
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
				if (y > h + 0.05 && y < h + GROUND_OVER) dist[k] = EDGE;
			}
		}
	}
}

/** The field's texels as bytes. */
function finish(ox: number, oz: number, start: number): FoamField {
	const bytes = new Uint8Array(N * N * 2);
	const byte = (d: number) => (Math.min(Math.max(d, 0), FOAM_REACH) / FOAM_REACH) * 255 + 0.5;
	for (let k = 0; k < N * N; k++) {
		bytes[k * 2] = byte(smooth[k]);
		bytes[k * 2 + 1] = byte(dist[k]);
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

/** Each solid part the water's top passes through: its distance into the texels round it. */
function addParts(scene: PlaceScene, ox: number, oz: number, top: Top): void {
	const u = [0, 0, 0, 0, 0, 0, 0, 0, 0];
	const size = [0, 0, 0];
	const half = [0, 0, 0];
	const extent = [0, 0, 0];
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
			for (let a = 0; a < 3; a++) half[a] = size[a] / 2;
			const radius = Math.min(size[0], size[1], size[2]) / 2;
			const round = Math.min(size[1], size[2]) / 2;
			for (let z = z0; z <= z1; z++) {
				const wz = oz + (z + 0.5) * FOAM_STUDS - pz;
				for (let x = x0; x <= x1; x++) {
					const k = z * N + x;
					const h = heights[k];
					// Only a part the water's top passes through: not one over it, nor one under.
					if (h === -Infinity || dist[k] <= 0 || h > py + extent[1] || h < py - extent[1]) continue;
					const wx = ox + (x + 0.5) * FOAM_STUDS - px;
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
				}
			}
		}
	}
}

/**
 * The shore's distance run out over the water in `dist`, and averaged in
 * `smooth`, over the texels the water is in and those the averages reach.
 */
function smoothShore(top: Top): void {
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
	chamfer(turned, x0, x1, z0, z1);
	for (let z = z0; z <= z1; z++)
		for (let k = z * N + x0; k <= z * N + x1; k++) smooth[k] = dist[k] <= 0 ? -turned[k] : dist[k];
	for (let pass = 0; pass < 2; pass++) {
		average(smooth, turned, x0, x1, z0, z1);
		average(turned, smooth, z0, z1, x0, x1);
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

/** `from`'s rectangle averaged over SHORE_SMOOTH texels either way along x, into `to` with x and z changed over. */
function average(
	from: Float32Array,
	to: Float32Array,
	x0: number,
	x1: number,
	z0: number,
	z1: number,
): void {
	const r = SHORE_SMOOTH;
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

/**
 * When a view's field is made again: the camera's move, the water's blocks,
 * the parts and the ground it was made from.
 */
export class FoamKeeper {
	private field: FoamField | null = null;
	private blocks: readonly WaterBlock[] | null = null;
	private scene: PlaceScene | null = null;
	private terrain: readonly TerrainBlock[] | null = null;
	private madeAt = -Infinity;

	/** The field last made, if any. */
	get current(): FoamField | null {
		return this.field;
	}

	/**
	 * A new field for `eye`, where one is due; null where the last still
	 * stands. `now` in ms; `force` makes one for any change at once (a
	 * capture's frame).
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
		const moved =
			!f ||
			Math.abs(eye[0] - (f.origin[0] + half)) > FOAM_RECENTRE ||
			Math.abs(eye[2] - (f.origin[1] + half)) > FOAM_RECENTRE;
		const changed = blocks !== this.blocks || scene !== this.scene || terrain !== this.terrain;
		if (!moved && !changed) return null;
		if (!moved && !force && now - this.madeAt < FOAM_EVERY) return null;
		this.blocks = blocks;
		this.scene = scene;
		this.terrain = terrain;
		this.madeAt = now;
		this.field = foamField(blocks, scene, [eye[0], eye[2]], terrain);
		return this.field;
	}

	/** Let go: the next update makes one afresh. */
	drop(): void {
		this.field = null;
		this.blocks = null;
		this.scene = null;
		this.terrain = null;
	}
}
