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
 * own shape; and 0 where there is no water. Then each texel takes the least of its neighbours'
 * plus the step to them (a chamfer distance, two passes), so the shore's
 * distance runs out over the water. Up to FOAM_REACH studs, in a byte.
 *
 * Made again as the camera moves FOAM_RECENTRE studs from the field's
 * middle, and as the water's blocks or the parts change, no more than once
 * every FOAM_EVERY milliseconds while they keep changing.
 */

import type { PlaceScene } from "../../core/scene.js";
import { SCENE_KINDS, SCENE_STRIDE } from "../../core/scene.js";
import { WATER_VERTEX, type WaterBlock } from "../../core/terrainWater.js";

/** Texels a side. */
export const FOAM_SIDE = 512;
/** Studs a texel. */
export const FOAM_STUDS = 1;
/** Studs the field counts to: past this, as far as it matters. */
export const FOAM_REACH = 16;
/** Studs of a beach's run for each stud of its rise: the shore's distance from the water's depth. */
export const SHORE_SLOPE = 2;
/** Studs the camera moves from the field's middle before it is made again round it. */
export const FOAM_RECENTRE = 64;
/** The least time between two makings while the water or the parts keep changing, ms. */
export const FOAM_EVERY = 300;

/** A field: its texels, a byte each, x fastest, and the world's x and z at its first texel's corner. */
export interface FoamField {
	bytes: Uint8Array;
	origin: [number, number];
	/** Milliseconds it took to make. */
	took: number;
}

const N = FOAM_SIDE;
const heights = new Float32Array(N * N);
const dist = new Float32Array(N * N);

/**
 * The field round `centre` (x, z): the water's top from `blocks`, and the
 * solid parts of `scene` (its see-through ones left out, as foam round glass
 * would show through it).
 */
export function foamField(
	blocks: readonly WaterBlock[],
	scene: PlaceScene | null,
	centre: readonly [number, number],
): FoamField {
	const start = typeof performance === "undefined" ? 0 : performance.now();
	const half = (N * FOAM_STUDS) / 2;
	const ox = Math.round(centre[0] / FOAM_RECENTRE) * FOAM_RECENTRE - half;
	const oz = Math.round(centre[1] / FOAM_RECENTRE) * FOAM_RECENTRE - half;
	heights.fill(-Infinity);
	dist.fill(0);
	const top = { lo: Infinity, hi: -Infinity };
	for (const b of blocks) {
		if (b.max[0] < ox || b.min[0] > ox + 2 * half || b.max[2] < oz || b.min[2] > oz + 2 * half)
			continue;
		rasterTops(b, ox, oz, top);
	}
	if (top.lo > top.hi) return finish(ox, oz, start);
	if (scene) addParts(scene, ox, oz, top);
	chamfer();
	return finish(ox, oz, start);
}

/** The field's texels as bytes. */
function finish(ox: number, oz: number, start: number): FoamField {
	const bytes = new Uint8Array(N * N);
	for (let k = 0; k < N * N; k++)
		bytes[k] = Math.round((Math.min(dist[k], FOAM_REACH) / FOAM_REACH) * 255);
	const end = typeof performance === "undefined" ? 0 : performance.now();
	return { bytes, origin: [ox, oz], took: end - start };
}

/**
 * The block's triangles that face up, each texel whose middle is in one
 * given the water's height there and its depth times SHORE_SLOPE, where it
 * is the highest water over that texel.
 */
function rasterTops(b: WaterBlock, ox: number, oz: number, top: { lo: number; hi: number }): void {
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
				dist[k] = Math.min(FOAM_REACH, Math.max(0, wa * da + wb * db + wc * dc) * SHORE_SLOPE);
				if (y < top.lo) top.lo = y;
				if (y > top.hi) top.hi = y;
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
function addParts(
	scene: PlaceScene,
	ox: number,
	oz: number,
	top: { lo: number; hi: number },
): void {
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
					if (h === -Infinity || dist[k] === 0 || h > py + extent[1] || h < py - extent[1])
						continue;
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
					if (d < dist[k]) dist[k] = Math.max(d, 0);
				}
			}
		}
	}
}

/** Each texel the least of itself and its neighbours' plus the step to them: forward, then back. */
function chamfer(): void {
	const s = FOAM_STUDS;
	const diag = Math.SQRT2 * FOAM_STUDS;
	for (let z = 0; z < N; z++)
		for (let x = 0; x < N; x++) {
			const k = z * N + x;
			let d = dist[k];
			if (d === 0) continue;
			if (x > 0) d = Math.min(d, dist[k - 1] + s);
			if (z > 0) {
				d = Math.min(d, dist[k - N] + s);
				if (x > 0) d = Math.min(d, dist[k - N - 1] + diag);
				if (x < N - 1) d = Math.min(d, dist[k - N + 1] + diag);
			}
			dist[k] = d;
		}
	for (let z = N - 1; z >= 0; z--)
		for (let x = N - 1; x >= 0; x--) {
			const k = z * N + x;
			let d = dist[k];
			if (d === 0) continue;
			if (x < N - 1) d = Math.min(d, dist[k + 1] + s);
			if (z < N - 1) {
				d = Math.min(d, dist[k + N] + s);
				if (x < N - 1) d = Math.min(d, dist[k + N + 1] + diag);
				if (x > 0) d = Math.min(d, dist[k + N - 1] + diag);
			}
			dist[k] = d;
		}
}

/**
 * When a view's field is made again: the camera's move, the water's blocks
 * and the parts it was made from.
 */
export class FoamKeeper {
	private field: FoamField | null = null;
	private blocks: readonly WaterBlock[] | null = null;
	private scene: PlaceScene | null = null;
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
	): FoamField | null {
		const f = this.field;
		const half = (N * FOAM_STUDS) / 2;
		const moved =
			!f ||
			Math.abs(eye[0] - (f.origin[0] + half)) > FOAM_RECENTRE ||
			Math.abs(eye[2] - (f.origin[1] + half)) > FOAM_RECENTRE;
		const changed = blocks !== this.blocks || scene !== this.scene;
		if (!moved && !changed) return null;
		if (!moved && !force && now - this.madeAt < FOAM_EVERY) return null;
		this.blocks = blocks;
		this.scene = scene;
		this.madeAt = now;
		this.field = foamField(blocks, scene, [eye[0], eye[2]]);
		return this.field;
	}

	/** Let go: the next update makes one afresh. */
	drop(): void {
		this.field = null;
		this.blocks = null;
		this.scene = null;
	}
}
