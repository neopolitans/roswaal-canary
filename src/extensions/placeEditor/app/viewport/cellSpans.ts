/**
 * Which of a block of lighting cells are worth filling: those within a few
 * cells of a part. A pixel reads the cells next to the surface it is on
 * (half a cell out, blended between the eight round it), and a cell's
 * second step averages the cells round it, so a cell further from every
 * part than that is never read: the open air over a place, empty ground,
 * the middle of a large room. About half a block, round a dense town's
 * streets (26 Nov 2026); more in open places.
 *
 * Each refill marks them in a mask the fill shaders read, which give the
 * rest the open sky without sampling the maps; and each slice of the block
 * (one y) is drawn only over the rectangle holding its marked cells, not at
 * all where it has none (1.1.0-canary.136, for a tablet's refills as the
 * camera moves).
 *
 * Every part counts, MeshParts, unions and parts seen through too: the box
 * each is turned in. The boxes are kept in buckets, so a refill looks only
 * at those near its block.
 */

import type { PlaceScene } from "../../core/scene.js";
import { SCENE_KINDS, SCENE_STRIDE, sizeless } from "../../core/scene.js";

/** Each part's box: its lowest corner then its highest, six numbers a part. */
export function sceneBoxes(scene: PlaceScene): Float32Array {
	let n = scene.unions?.length ?? 0;
	for (const set of [scene.kinds, scene.translucent])
		for (const kind of SCENE_KINDS) n += set[kind].count;
	const out = new Float32Array(n * 6);
	let i = 0;
	// A row's first twelve floats: each axis times its size, then its middle.
	const put = (data: ArrayLike<number>, o: number) => {
		if (sizeless(data, o)) return;
		for (let a = 0; a < 3; a++) {
			const half =
				0.5 * (Math.abs(data[o + a]) + Math.abs(data[o + 3 + a]) + Math.abs(data[o + 6 + a]));
			const at = data[o + 9 + a];
			if (!Number.isFinite(at) || !Number.isFinite(half)) return;
			out[i * 6 + a] = at - half;
			out[i * 6 + 3 + a] = at + half;
		}
		i++;
	};
	for (const u of scene.unions ?? []) put(u.box, 0);
	for (const set of [scene.kinds, scene.translucent])
		for (const kind of SCENE_KINDS) {
			const { data, count } = set[kind];
			for (let r = 0; r < count; r++) put(data, r * SCENE_STRIDE);
		}
	return out.subarray(0, i * 6);
}

/** A bucket's side, in studs. */
const BUCKET = 128;
/** A box over this many buckets on an axis is listed apart, not in each. */
const WIDE = 8;

/** A scene's boxes, and which reach each bucket. */
export interface BoxIndex {
	boxes: Float32Array;
	buckets: Map<string, number[]>;
	/** Boxes too large to list by bucket. */
	wide: number[];
	/** Terrain's, apart: they change as the camera moves, and the parts' do not (boxesWith). */
	more?: BoxIndex;
	/** The boxes by the cells they are in, for cells of a size: see byCells. */
	cells: Map<number, BoxIndex>;
}

/** So many boxes, and those in the same cells as another are left out before cells are marked. */
const CROWD = 8000;

/**
 * An index's boxes for cells `size` studs a side whose edges lie on multiples
 * of it: one for all that are in the same cells, from the first to the last of
 * them. A statue of 200,000 parts is in a tenth as many, and which cells are
 * worth filling is asked again and again as the camera moves.
 */
function byCells(index: BoxIndex, size: number): BoxIndex {
	if (index.boxes.length < CROWD * 6) return index;
	const had = index.cells.get(size);
	if (had) return had;
	const { boxes } = index;
	const out = new Float32Array(boxes.length);
	let n = 0;
	// Where in `out` a box is, plus one, by its cells: the next free place on, where others are.
	let bits = 1;
	while (2 ** bits < boxes.length / 3) bits++;
	const table = new Int32Array(2 ** bits);
	const at = [0, 0, 0, 0, 0, 0];
	for (let i = 0; i < boxes.length; i += 6) {
		let hash = 0;
		for (let a = 0; a < 6; a++) {
			at[a] = Math.floor(boxes[i + a] / size) * size;
			hash = Math.imul(hash ^ at[a], 0x9e3779b1);
			hash ^= hash >>> 15;
		}
		let slot = hash >>> (32 - bits);
		for (; ; slot = (slot + 1) & (table.length - 1)) {
			const o = table[slot] - 1;
			if (o < 0) {
				out.set(at, n);
				table[slot] = n + 1;
				n += 6;
				break;
			}
			let same = true;
			for (let a = 0; a < 6 && same; a++) same = out[o + a] === at[a];
			if (same) break;
		}
	}
	const made = boxIndex(out.slice(0, n));
	index.cells.set(size, made);
	return made;
}

export function boxIndex(boxes: Float32Array): BoxIndex {
	const buckets = new Map<string, number[]>();
	const wide: number[] = [];
	const lo = [0, 0, 0];
	const hi = [0, 0, 0];
	// Parts next to each other in a place lie by each other too: the last one's bucket, most often.
	const at = [Number.NaN, 0, 0];
	let list: number[] = [];
	for (let i = 0; i < boxes.length; i += 6) {
		let far = false;
		let one = true;
		for (let a = 0; a < 3; a++) {
			lo[a] = Math.floor(boxes[i + a] / BUCKET);
			hi[a] = Math.floor(boxes[i + 3 + a] / BUCKET);
			if (hi[a] - lo[a] >= WIDE) far = true;
			if (hi[a] !== lo[a] || lo[a] !== at[a]) one = false;
		}
		if (far) {
			wide.push(i);
			continue;
		}
		if (one) {
			list.push(i);
			continue;
		}
		for (let x = lo[0]; x <= hi[0]; x++)
			for (let y = lo[1]; y <= hi[1]; y++)
				for (let z = lo[2]; z <= hi[2]; z++) {
					const key = `${x},${y},${z}`;
					const had = buckets.get(key);
					if (had) list = had;
					else buckets.set(key, (list = []));
					list.push(i);
					at[0] = x;
					at[1] = y;
					at[2] = z;
				}
	}
	return { boxes, buckets, wide, cells: new Map() };
}

const indexKept = new WeakMap<PlaceScene, BoxIndex>();

/** A scene's boxes in buckets, worked out once a scene. */
export function boxesOf(scene: PlaceScene): BoxIndex {
	let index = indexKept.get(scene);
	if (!index) {
		index = boxIndex(sceneBoxes(scene));
		indexKept.set(scene, index);
	}
	return index;
}

const withKept = new WeakMap<PlaceScene, { extra: Float32Array; index: BoxIndex }>();

/** `scene`'s rows were written where they are: its boxes are worked out again when next asked for. */
export function forgetBoxes(scene: PlaceScene): void {
	indexKept.delete(scene);
	withKept.delete(scene);
}

/**
 * A scene's boxes and `extra` boxes (six numbers each: terrain's drawn
 * nodes), in buckets, worked out once for each pair; the scene's alone
 * where there are none.
 */
export function boxesWith(scene: PlaceScene, extra: Float32Array | null): BoxIndex {
	if (!extra || extra.length === 0) return boxesOf(scene);
	const had = withKept.get(scene);
	if (had && had.extra === extra) return had.index;
	const index = { ...boxesOf(scene), more: boxIndex(extra) };
	withKept.set(scene, { extra, index });
	return index;
}

/** Whether any part's box reaches into the box from `min` to `max`. */
export function anyBoxIn(index: BoxIndex, min: readonly number[], max: readonly number[]): boolean {
	const b = index.boxes;
	const hits = (i: number) =>
		b[i] <= max[0] &&
		b[i + 3] >= min[0] &&
		b[i + 1] <= max[1] &&
		b[i + 4] >= min[1] &&
		b[i + 2] <= max[2] &&
		b[i + 5] >= min[2];
	if (index.more && anyBoxIn(index.more, min, max)) return true;
	for (const i of index.wide) if (hits(i)) return true;
	const lo = min.map((v) => Math.floor(v / BUCKET));
	const hi = max.map((v) => Math.floor(v / BUCKET));
	for (let x = lo[0]; x <= hi[0]; x++)
		for (let y = lo[1]; y <= hi[1]; y++)
			for (let z = lo[2]; z <= hi[2]; z++)
				for (const i of index.buckets.get(`${x},${y},${z}`) ?? []) if (hits(i)) return true;
	return false;
}

/** A slice's cells worth filling: x from x0 to x1 and z from z0 to z1, inclusive. */
export interface CellSpan {
	x0: number;
	z0: number;
	x1: number;
	z1: number;
}

/** A block's cells worth filling: a byte a cell, 1 or 0, x fastest, then z, then y; and each slice's rectangle. */
export interface CellBlock {
	mask: Uint8Array;
	spans: (CellSpan | null)[];
	/** How many are marked. */
	marked: number;
}

/**
 * A block of cells, `dims` along x, y and z from `origin`, each marked where
 * it is within `pad` cells of a part's box. The mask's bytes are laid out as
 * the cells' 3D textures are: x across, z down, y the slice. `size`: a cell's
 * side in studs, or its sides along x, y and z.
 */
export function cellBlock(
	index: BoxIndex,
	origin: readonly number[],
	dims: readonly [number, number, number],
	size: number | readonly number[],
	pad: number,
): CellBlock {
	const cell = typeof size === "number" ? [size, size, size] : size;
	const [nx, ny, nz] = dims;
	const reach = (a: number) => origin[a] + dims[a] * cell[a];
	// The boxes that may reach the block: its buckets', and the wide ones. One in several, more than once.
	const near: Near[] = [];
	const lo = [0, 1, 2].map((a) => Math.floor((origin[a] - pad * cell[a]) / BUCKET));
	const hi = [0, 1, 2].map((a) => Math.floor((reach(a) + pad * cell[a]) / BUCKET));
	const level = cell.every((side, a) => side === cell[0] && Number.isInteger(origin[a] / side));
	for (let whole: BoxIndex | undefined = index; whole; whole = whole.more) {
		const of = level ? byCells(whole, cell[0]) : whole;
		const { boxes: b, buckets } = of;
		near.push({ b, list: of.wide });
		for (let x = lo[0]; x <= hi[0]; x++)
			for (let y = lo[1]; y <= hi[1]; y++)
				for (let z = lo[2]; z <= hi[2]; z++) {
					const list = buckets.get(`${x},${y},${z}`);
					if (list) near.push({ b, list });
				}
	}
	if (near.reduce((sum, { list }) => sum + list.length, 0) > MANY)
		return spreadBlock(near, origin, dims, cell, pad);
	const mask = new Uint8Array(nx * ny * nz);
	const spans: (CellSpan | null)[] = Array.from({ length: ny }, () => null);
	const from = [0, 0, 0];
	const to = [0, 0, 0];
	let marked = 0;
	for (const { b, list } of near)
		for (const i of list) {
			let inside = true;
			for (let a = 0; a < 3; a++) {
				from[a] = Math.max(0, Math.floor((b[i + a] - origin[a]) / cell[a]) - pad);
				to[a] = Math.min(dims[a] - 1, Math.floor((b[i + 3 + a] - origin[a]) / cell[a]) + pad);
				if (from[a] > to[a]) inside = false;
			}
			if (!inside) continue;
			for (let y = from[1]; y <= to[1]; y++) {
				for (let z = from[2]; z <= to[2]; z++) {
					const row = (y * nz + z) * nx;
					for (let x = from[0]; x <= to[0]; x++) {
						if (mask[row + x] === 0) {
							mask[row + x] = 1;
							marked++;
						}
					}
				}
				const s = spans[y];
				if (!s) spans[y] = { x0: from[0], z0: from[2], x1: to[0], z1: to[2] };
				else {
					if (from[0] < s.x0) s.x0 = from[0];
					if (from[2] < s.z0) s.z0 = from[2];
					if (to[0] > s.x1) s.x1 = to[0];
					if (to[2] > s.z1) s.z1 = to[2];
				}
			}
		}
	return { mask, spans, marked };
}

/** So many boxes, and each cell a box is in is marked once, and the cells round all of them together. */
const MANY = 2000;
/** Some of `b`'s boxes, by where each begins. */
interface Near {
	b: Float32Array;
	list: readonly number[];
}

/**
 * As cellBlock, for many boxes: 200,000 small ones each marked the 343 cells
 * round them, most of them marked already. A bit a cell here, a row of x in
 * `wide` words: the cells the boxes are in, and then those `pad` cells round
 * them, along x, z and y one after another.
 */
function spreadBlock(
	near: readonly Near[],
	origin: readonly number[],
	dims: readonly [number, number, number],
	cell: readonly number[],
	pad: number,
): CellBlock {
	const [nx, ny, nz] = dims;
	// With `pad` cells more on every side: a box out there reaches in.
	const [mx, my, mz] = dims.map((n) => n + 2 * pad);
	const wide = Math.ceil(mx / 32);
	let bits = new Uint32Array(wide * my * mz);
	const [ox, oy, oz] = origin;
	const [cx, cy, cz] = cell;
	for (const { b, list } of near)
		for (let k = 0; k < list.length; k++) {
			const i = list[k];
			const x0 = Math.max(0, Math.floor((b[i] - ox) / cx) + pad);
			const x1 = Math.min(mx - 1, Math.floor((b[i + 3] - ox) / cx) + pad);
			if (x0 > x1) continue;
			const y0 = Math.max(0, Math.floor((b[i + 1] - oy) / cy) + pad);
			const y1 = Math.min(my - 1, Math.floor((b[i + 4] - oy) / cy) + pad);
			if (y0 > y1) continue;
			const z0 = Math.max(0, Math.floor((b[i + 2] - oz) / cz) + pad);
			const z1 = Math.min(mz - 1, Math.floor((b[i + 5] - oz) / cz) + pad);
			for (let y = y0; y <= y1; y++)
				for (let z = z0; z <= z1; z++) {
					const row = (y * mz + z) * wide;
					for (let w = x0 >> 5; w <= x1 >> 5; w++) {
						const low = w === x0 >> 5 ? -1 << (x0 & 31) : -1;
						const high = w === x1 >> 5 ? -1 >>> (31 - (x1 & 31)) : -1;
						bits[row + w] |= low & high;
					}
				}
		}
	// Along x, within a row's words.
	for (let step = 0; step < pad; step++) {
		const next = bits.slice();
		for (let r = 0; r < bits.length; r += wide)
			for (let w = 0; w < wide; w++) {
				const own = bits[r + w];
				next[r + w] |=
					(own << 1) |
					(own >>> 1) |
					(w > 0 ? bits[r + w - 1] >>> 31 : 0) |
					(w + 1 < wide ? bits[r + w + 1] << 31 : 0);
			}
		bits = next;
	}
	// Along z, and along y.
	for (const [by, n, count] of [
		[wide, mz, my],
		[wide * mz, my, 1],
	]) {
		const next = bits.slice();
		for (let c = 0; c < count; c++)
			for (let r = 0; r < n; r++)
				for (let p = Math.max(0, r - pad); p <= Math.min(n - 1, r + pad); p++) {
					if (p === r) continue;
					const out = c * n * by + r * by;
					const at = c * n * by + p * by;
					for (let w = 0; w < by; w++) next[out + w] |= bits[at + w];
				}
		bits = next;
	}
	const mask = new Uint8Array(nx * ny * nz);
	const spans: (CellSpan | null)[] = Array.from({ length: ny }, () => null);
	let marked = 0;
	for (let y = 0; y < ny; y++)
		for (let z = 0; z < nz; z++) {
			const row = ((y + pad) * mz + z + pad) * wide;
			const out = (y * nz + z) * nx;
			let [x0, x1] = [-1, -1];
			for (let x = 0; x < nx; x++) {
				const at = x + pad;
				if (!((bits[row + (at >> 5)] >>> (at & 31)) & 1)) continue;
				mask[out + x] = 1;
				marked++;
				if (x0 < 0) x0 = x;
				x1 = x;
			}
			if (x0 < 0) continue;
			const s = spans[y];
			if (!s) spans[y] = { x0, z0: z, x1, z1: z };
			else {
				s.x0 = Math.min(s.x0, x0);
				s.x1 = Math.max(s.x1, x1);
				s.z1 = z;
			}
		}
	return { mask, spans, marked };
}

/** Several slices' spans as one: the rectangle holding all of them, or null where none has cells. */
export function unionSpan(spans: readonly (CellSpan | null)[]): CellSpan | null {
	let out: CellSpan | null = null;
	for (const s of spans) {
		if (!s) continue;
		if (!out) out = { ...s };
		else {
			out.x0 = Math.min(out.x0, s.x0);
			out.z0 = Math.min(out.z0, s.z0);
			out.x1 = Math.max(out.x1, s.x1);
			out.z1 = Math.max(out.z1, s.z1);
		}
	}
	return out;
}

/**
 * The spans of a block with a cell's border round it (the first step's), as
 * the block inside it (the second step's): each cell's rectangle holding the
 * three slices round it, a cell in, and clamped.
 */
export function innerSpans(
	spans: readonly (CellSpan | null)[],
	dims: readonly [number, number, number],
): (CellSpan | null)[] {
	return Array.from({ length: dims[1] }, (_, y) => {
		const s = unionSpan(spans.slice(y, y + 3));
		if (!s) return null;
		const x0 = Math.max(0, s.x0 - 1);
		const z0 = Math.max(0, s.z0 - 1);
		const x1 = Math.min(dims[0] - 1, s.x1 - 1);
		const z1 = Math.min(dims[2] - 1, s.z1 - 1);
		return x0 <= x1 && z0 <= z1 ? { x0, z0, x1, z1 } : null;
	});
}

/**
 * How far from a part, in cells, a cell is still worth filling: a pixel
 * reads up to two cells from the surface it is on, and the second step's
 * average reaches one cell more.
 */
export const CELL_PAD = 3;
/** The coarse cells': read two cells out, with no second step. */
export const COARSE_PAD = 2;

/**
 * The light grid's: a pixel reads its cascade half a finest cell out from
 * the surface, the cells round that point blended, so one cell from a part
 * is the furthest read; two, to spare (1.1.0-canary.146).
 */
export const LIGHT_PAD = 2;

/**
 * A light grid region's cells worth filling, `min` its lowest cell and
 * `count` its cells along x, y and z, each `size` studs: a bit a cell, in
 * the order WebGpuView's GRID_FILL counts them (x, then y, then z). Every
 * bit set where there is no scene to go by.
 */
export function lightKeepBits(
	index: BoxIndex | null,
	min: readonly number[],
	count: readonly number[],
	size: number,
): Uint32Array {
	const [nx, ny, nz] = count;
	const bits = new Uint32Array(Math.ceil((nx * ny * nz) / 32));
	if (!index) return bits.fill(0xffffffff);
	const block = cellBlock(
		index,
		min.map((c) => c * size),
		[nx, ny, nz],
		size,
		LIGHT_PAD,
	);
	if (block.marked === 0) return bits;
	for (let y = 0; y < ny; y++)
		for (let z = 0; z < nz; z++) {
			const row = (y * nz + z) * nx;
			for (let x = 0; x < nx; x++) {
				if (block.mask[row + x] === 0) continue;
				const i = x + nx * (y + ny * z);
				bits[i >> 5] |= 1 << (i & 31);
			}
		}
	return bits;
}

/**
 * The same for WebGl2View's fill, which draws a region a layer at a time
 * over the whole wrapped layer: for each of the region's layers, a word per
 * wrapped z and a bit per wrapped x, `cells` a side (a power of two, at most
 * 32). Every bit set where there is no scene to go by.
 */
export function lightKeepLayers(
	index: BoxIndex | null,
	min: readonly number[],
	count: readonly number[],
	size: number,
	cells: number,
): Uint32Array[] {
	const [nx, ny, nz] = count;
	const wrap = cells - 1;
	if (!index) return Array.from({ length: ny }, () => new Uint32Array(cells).fill(0xffffffff));
	const block = cellBlock(
		index,
		min.map((c) => c * size),
		[nx, ny, nz],
		size,
		LIGHT_PAD,
	);
	return Array.from({ length: ny }, (_, y) => {
		const words = new Uint32Array(cells);
		if (!block.spans[y]) return words;
		for (let z = 0; z < nz; z++) {
			const row = (y * nz + z) * nx;
			const sz = (min[2] + z) & wrap;
			for (let x = 0; x < nx; x++)
				if (block.mask[row + x] !== 0) words[sz] |= 1 << ((min[0] + x) & wrap);
		}
		return words;
	});
}
