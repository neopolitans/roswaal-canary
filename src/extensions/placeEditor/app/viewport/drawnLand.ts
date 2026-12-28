/**
 * Where a ray meets Terrain as it is drawn: the very triangles the view has,
 * at whatever level of detail they are, and the water's surface as it rests.
 * Asked on the page and answered at once, for a pen that is held over the land.
 *
 * Each node's triangles are boxed a few at a time, in the order the mesher made
 * them, which is by where they are: the first time a ray comes to the node, and
 * kept as long as that is. A ray is then asked of the boxes it goes through,
 * and of what is in them (after Moeller and Trumbore, "Fast, Minimum Storage
 * Ray/Triangle Intersection", 1997).
 */

import { isFarBack, offOf, seenFrom } from "../../../../core/sketches/stood.js";
import { type TerrainBlock, unfold } from "../../core/terrainBlocks.js";
import { WATER_VERTEX, type WaterBlock } from "../../core/terrainWater.js";

type V3 = readonly number[];
/** How far along the way asked, which way it faces there, and whether it is water. */
export interface LandHit {
	t: number;
	normal: [number, number, number];
	water: boolean;
}

/** So many triangles are in a box, and so many numbers say where that is. */
const FEW = 16;
const BOX = 6;
/** Numbers a vertex of the ground has: its place, its normal folded, and its look. */
const GROUND_VERTEX = 6;
/** Water that faces up so much is its top; and the side of it, no further before the ground than this, is the shore: studs, and a share of how far off that is. */
const LEVEL = 0.9;
const SHORE = { studs: 1.5, share: 0.01 };

interface Mesh {
	vertices: Float32Array;
	indices: Uint32Array;
	/** Of the indices, those of the surface: a skirt is only seen through a crack. */
	count: number;
	stride: number;
	origin: V3;
	min: V3;
	max: V3;
	water: boolean;
	boxes?: Float32Array;
}

function boxesOf({ vertices, indices, count, stride }: Mesh): Float32Array {
	const many = Math.ceil(count / 3 / FEW);
	const out = new Float32Array(many * BOX);
	for (let b = 0; b < many; b++) {
		const o = b * BOX;
		for (let a = 0; a < 3; a++) {
			let low = Number.POSITIVE_INFINITY;
			let high = Number.NEGATIVE_INFINITY;
			const end = Math.min(count, (b + 1) * FEW * 3);
			for (let i = b * FEW * 3; i < end; i++) {
				const v = vertices[indices[i] * stride + a];
				if (v < low) low = v;
				if (v > high) high = v;
			}
			out[o + a] = low;
			out[o + 3 + a] = high;
		}
	}
	return out;
}

/** Where along a ray from `x`, `y`, `z` it comes into a box, `u`, `v`, `w` one over the way it goes; Infinity where it does not, or not before `most`. */
function into(
	[x, y, z]: V3,
	[u, v, w]: V3,
	box: ArrayLike<number>,
	o: number,
	most: number,
): number {
	let near = 0;
	let far = most;
	let a = (box[o] - x) * u;
	let b = (box[o + 3] - x) * u;
	near = Math.max(near, Math.min(a, b));
	far = Math.min(far, Math.max(a, b));
	a = (box[o + 1] - y) * v;
	b = (box[o + 4] - y) * v;
	near = Math.max(near, Math.min(a, b));
	far = Math.min(far, Math.max(a, b));
	a = (box[o + 2] - z) * w;
	b = (box[o + 5] - z) * w;
	near = Math.max(near, Math.min(a, b));
	far = Math.min(far, Math.max(a, b));
	return near <= far ? near : Number.POSITIVE_INFINITY;
}

export class DrawnLand {
	private ground: Mesh[] = [];
	private water: Mesh[] = [];
	private readonly known = new WeakMap<object, Mesh>();

	setGround(blocks: readonly TerrainBlock[]): void {
		this.ground = blocks.map((block) =>
			this.meshOf(block, () => ({
				...block,
				count: (block.triangles - block.skirts) * 3,
				stride: GROUND_VERTEX,
				water: false,
			})),
		);
	}
	setWater(blocks: readonly WaterBlock[]): void {
		this.water = blocks.map((block) =>
			this.meshOf(block, () => ({
				...block,
				count: block.indices.length,
				stride: WATER_VERTEX,
				origin: [0, 0, 0],
				water: true,
			})),
		);
	}
	private meshOf(block: object, make: () => Mesh): Mesh {
		let mesh = this.known.get(block);
		if (!mesh) {
			mesh = make();
			this.known.set(block, mesh);
		}
		return mesh;
	}

	/** There is any, drawn by now. */
	get some(): boolean {
		return this.ground.length + this.water.length > 0;
	}
	get hasWater(): boolean {
		return this.water.length > 0;
	}

	/** What a ray from `eye` along `dir` meets first within `most` of its lengths, from the side it is seen from; `through`: water is none. Null for nothing. */
	hit(eye: V3, dir: V3, most: number, through = false): LandHit | null {
		// Nor what an orthographic view does not show, before where what is seen begins.
		if (seenFrom() > 0 && isFarBack(eye)) {
			const by = seenFrom() / Math.hypot(...dir);
			const from = eye.map((v, a) => v + dir[a] * by);
			const found = this.hit(from, dir, most - by, through);
			return found && { ...found, t: found.t + by };
		}
		const over = dir.map((v) => 1 / (v || 1e-12));
		const ground = this.first(this.ground, eye, dir, over, most);
		const water = through ? null : this.first(this.water, eye, dir, over, ground?.t ?? most);
		if (!ground || !water || water.normal[1] > LEVEL) return water ?? ground;
		// Where water reaches into the shore a little of its side is before that, here and there.
		const long = Math.hypot(...dir);
		return (ground.t - water.t) * long < SHORE.studs + offOf(ground.t * long) * SHORE.share
			? ground
			: water;
	}
	private first(from: readonly Mesh[], eye: V3, dir: V3, over: V3, most: number): LandHit | null {
		const meshes: { mesh: Mesh; near: number }[] = [];
		const box = [0, 0, 0, 0, 0, 0];
		for (const mesh of from) {
			for (let a = 0; a < 3; a++) {
				box[a] = mesh.min[a];
				box[a + 3] = mesh.max[a];
			}
			const near = into(eye, over, box, 0, most);
			if (near < Number.POSITIVE_INFINITY) meshes.push({ mesh, near });
		}
		meshes.sort((a, b) => a.near - b.near);
		let best: { t: number; mesh: Mesh; tri: number; u: number; v: number } | null = null;
		for (const { mesh, near } of meshes) {
			const least = best?.t ?? most;
			if (near > least) break;
			const found = this.inMesh(mesh, eye, dir, over, least);
			if (found) best = { ...found, mesh };
		}
		return best && { t: best.t, normal: this.normal(best.mesh, best), water: best.mesh.water };
	}

	private inMesh(mesh: Mesh, eye: V3, dir: V3, over: V3, most: number) {
		const { vertices: p, indices, count, stride, origin } = mesh;
		mesh.boxes ??= boxesOf(mesh);
		const { boxes } = mesh;
		const from = [eye[0] - origin[0], eye[1] - origin[1], eye[2] - origin[2]];
		const [x, y, z] = from;
		const [dx, dy, dz] = dir;
		let t = most;
		let tri = -1;
		let [u, v] = [0, 0];
		for (let b = 0; b * BOX < boxes.length; b++) {
			if (into(from, over, boxes, b * BOX, t) === Number.POSITIVE_INFINITY) continue;
			const end = Math.min(count, (b + 1) * FEW * 3);
			for (let i = b * FEW * 3; i < end; i += 3) {
				const [a, e, f] = [indices[i] * stride, indices[i + 1] * stride, indices[i + 2] * stride];
				const [ax, ay, az] = [p[a], p[a + 1], p[a + 2]];
				const [ex, ey, ez] = [p[e] - ax, p[e + 1] - ay, p[e + 2] - az];
				const [fx, fy, fz] = [p[f] - ax, p[f + 1] - ay, p[f + 2] - az];
				const [px, py, pz] = [dy * fz - dz * fy, dz * fx - dx * fz, dx * fy - dy * fx];
				const det = ex * px + ey * py + ez * pz;
				// Its front alone: from under the ground, or under water, there is none.
				if (det < 1e-12) continue;
				const [sx, sy, sz] = [x - ax, y - ay, z - az];
				const s = (sx * px + sy * py + sz * pz) / det;
				if (s < -1e-6 || s > 1 + 1e-6) continue;
				const [qx, qy, qz] = [sy * ez - sz * ey, sz * ex - sx * ez, sx * ey - sy * ex];
				const r = (dx * qx + dy * qy + dz * qz) / det;
				if (r < -1e-6 || s + r > 1 + 1e-6) continue;
				const at = (fx * qx + fy * qy + fz * qz) / det;
				if (at <= 1e-9 || at >= t) continue;
				[t, tri, u, v] = [at, i, s, r];
			}
		}
		return tri < 0 ? null : { t, tri, u, v };
	}

	/** The way it faces there: between its corners as the light has it, which is the slope and not one face of it. */
	private normal(
		{ vertices: p, indices, stride, water }: Mesh,
		{ tri, u, v }: { tri: number; u: number; v: number },
	): [number, number, number] {
		const [a, b, c] = [0, 1, 2].map((k) => indices[tri + k] * stride);
		let n: number[];
		if (water) {
			const [e, f] = [b, c].map((o) => [0, 1, 2].map((q) => p[o + q] - p[a + q]));
			n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
		} else {
			const shares = [1 - u - v, u, v];
			n = [0, 0, 0];
			[a, b, c].forEach((o, k) => {
				unfold(p[o + 3], p[o + 4]).forEach((w, q) => {
					n[q] += w * shares[k];
				});
			});
		}
		const long = Math.hypot(...n) || 1;
		return [n[0] / long, n[1] / long, n[2] / long];
	}
}
