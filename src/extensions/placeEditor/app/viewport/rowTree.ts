/**
 * Which parts a ray may meet, without asking each of them. A tree of boxes
 * over the rows of one of a scene's lists: each box is halved by where its
 * parts' middles are, along its longest side, down to a few parts. A ray goes
 * into the boxes it passes through, the nearest first, and into none further
 * off than what it has met.
 *
 * `rayHit` alone asks the tree, so that everything that asks for a part gets
 * the same answer; a list without one is gone through whole, to that same
 * answer. A tree is kept by its list's array: a scene made from another with
 * the same array has its tree too, and an array written where it is (a drag's,
 * the shapes' own) is never to be given one: see RowTrees.
 */

import { type PlaceScene, SCENE_KINDS, SCENE_STRIDE, type SceneKind } from "../../core/scene.js";

/** Parts in one of the last boxes. */
const LEAF = 8;
/** A list this short is as quickly gone through. */
export const TREE_LEAST = 1024;
/** Rows changed since a tree was made, before another is. */
const LOOSE_MOST = 512;
/** In place of a row that is gone, or is among the loose ones. */
const GONE = 0xffffffff;

export interface RowTree {
	/** Rows in the tree's order, a box's next to each other. */
	order: Uint32Array;
	/** The boxes, six numbers each: the whole's first, then each one's two halves after `2 * i`. */
	boxes: Float32Array;
	/** How many times the whole is halved. */
	depth: number;
	/** Rows made or moved since: asked every time. */
	loose: Uint32Array;
}

type Rows = { data: Float32Array; count: number };

const kept = new WeakMap<Float32Array, RowTree>();

/** The tree over a list's rows, where there is one. */
export const treeOf = (data: Float32Array): RowTree | undefined => kept.get(data);

/**
 * The box round all of a row that a ray may be said to meet, into `out` from
 * `at`. False for a row that none ever meets: of no size, or nowhere.
 */
function rowBox(data: Float32Array, o: number, out: Float32Array, at: number): boolean {
	let sum = 0;
	let least = Infinity;
	for (let a = o; a < o + 9; a += 3) {
		const l = Math.sqrt(data[a] ** 2 + data[a + 1] ** 2 + data[a + 2] ** 2);
		sum += l;
		least = Math.min(least, l);
	}
	if (sum === 0 || !Number.isFinite(sum)) return false;
	let skew = 0;
	for (let a = 0; a < 9; a += 3) {
		const b = o + ((a + 3) % 9);
		skew += Math.abs(
			data[o + a] * data[b] + data[o + a + 1] * data[b + 1] + data[o + a + 2] * data[b + 2],
		);
	}
	// Flat along an axis, or its axes not square: only its ball is sure to hold it (rayHit).
	const ball = least < 1e-3 || skew > 1e-4 * sum * sum;
	for (let a = 0; a < 3; a++) {
		const mid = data[o + 9 + a];
		if (!Number.isFinite(mid)) return false;
		const half = ball
			? sum * 0.5005
			: 0.5 * (Math.abs(data[o + a]) + Math.abs(data[o + 3 + a]) + Math.abs(data[o + 6 + a]));
		// More than what the numbers are rounded by, here and in the ray.
		const spare = 0.002 + sum * 5e-4 + Math.abs(mid) * 1e-6;
		out[at + a] = mid - half - spare;
		out[at + 3 + a] = mid + half + spare;
	}
	return true;
}

/** Makes the tree over `count` rows of `data`, stopping now and then for the caller to go on later. */
export function* growTree(data: Float32Array, count: number): Generator<void, RowTree> {
	const all = new Uint32Array(count);
	const own = new Float32Array(count * 6);
	let n = 0;
	for (let row = 0; row < count; row++) {
		if (rowBox(data, row * SCENE_STRIDE, own, row * 6)) all[n++] = row;
		if ((row & 8191) === 8191) yield;
	}
	const order = all.slice(0, n);
	let depth = 0;
	while (n > LEAF * 2 ** depth) depth++;
	const boxes = new Float32Array((2 ** (depth + 1) - 1) * 6);
	const low = [0, 0, 0];
	const high = [0, 0, 0];
	let since = 0;
	// Halved a level at a time: the box `k` of a level holds rows from cut(k) to cut(k + 1).
	const ends: number[] = [0, n];
	for (let level = 0; level < depth; level++) {
		for (let k = 2 ** level - 1; k >= 0; k--) ends[k * 2] = ends[k];
		ends[2 ** (level + 1)] = n;
		for (let k = 0; k < 2 ** level; k++) {
			const from = ends[k * 2];
			const to = ends[k * 2 + 2];
			const mid = (from + to) >> 1;
			ends[k * 2 + 1] = mid;
			low.fill(Infinity);
			high.fill(-Infinity);
			for (let i = from; i < to; i++) {
				const o = order[i] * SCENE_STRIDE + 9;
				for (let a = 0; a < 3; a++) {
					const v = data[o + a];
					if (v < low[a]) low[a] = v;
					if (v > high[a]) high[a] = v;
				}
			}
			let axis = 0;
			for (let a = 1; a < 3; a++) if (high[a] - low[a] > high[axis] - low[axis]) axis = a;
			if (high[axis] > low[axis]) parted(order, data, axis + 9, from, to - 1, mid);
			since += to - from;
			if (since > 8192) {
				since = 0;
				yield;
			}
		}
	}
	const last = 2 ** depth - 1;
	for (let i = last * 2; i >= 0; i--) {
		const at = i * 6;
		for (let a = 0; a < 3; a++) {
			boxes[at + a] = Infinity;
			boxes[at + 3 + a] = -Infinity;
		}
		if (i >= last)
			for (let r = ends[i - last]; r < ends[i - last + 1]; r++)
				widened(boxes, at, own, order[r] * 6);
		else {
			widened(boxes, at, boxes, (i * 2 + 1) * 6);
			widened(boxes, at, boxes, (i * 2 + 2) * 6);
		}
		if ((i & 4095) === 4095) yield;
	}
	return { order, boxes, depth, loose: new Uint32Array(0) };
}

function widened(to: Float32Array, at: number, by: Float32Array, o: number): void {
	for (let a = 0; a < 3; a++) {
		if (by[o + a] < to[at + a]) to[at + a] = by[o + a];
		if (by[o + 3 + a] > to[at + 3 + a]) to[at + 3 + a] = by[o + 3 + a];
	}
}

/** `order` from `from` to `to` so that none before `mid` lies further along than any from it on. */
function parted(
	order: Uint32Array,
	data: Float32Array,
	along: number,
	from: number,
	to: number,
	mid: number,
): void {
	let lo = from;
	let hi = to;
	while (hi > lo) {
		const pivot = data[order[(lo + hi) >> 1] * SCENE_STRIDE + along];
		let i = lo;
		let j = hi;
		while (i <= j) {
			while (data[order[i] * SCENE_STRIDE + along] < pivot) i++;
			while (data[order[j] * SCENE_STRIDE + along] > pivot) j--;
			if (i > j) break;
			const row = order[i];
			order[i++] = order[j];
			order[j--] = row;
		}
		if (mid <= j) hi = j;
		else if (mid >= i) lo = i;
		else return;
	}
}

const wordsOf = ({ data, count }: Rows) =>
	new Uint32Array(data.buffer, data.byteOffset, count * SCENE_STRIDE);
/** Whether row `r` of `a` lies as row `q` of `b` does, whatever its colour. */
function sameRow(a: Uint32Array, r: number, b: Uint32Array, q: number): boolean {
	const o = r * SCENE_STRIDE;
	const p = q * SCENE_STRIDE;
	for (let i = 0; i < 12; i++) if (a[o + i] !== b[p + i]) return false;
	return true;
}

/**
 * The tree of a list an edit was made to, from the one of the list it was:
 * the rows between the first that differs and the last are asked every time,
 * and the rest are where they were. Null where those are too many.
 */
export function treeAfter(tree: RowTree, was: Rows, now: Rows): RowTree | null {
	const most = Math.min(was.count, now.count);
	const by = now.count - was.count;
	if (Math.abs(by) > LOOSE_MOST) return null;
	const a = wordsOf(was);
	const b = wordsOf(now);
	const loose: number[] = [];
	// By row: whether it is where the tree has it no more.
	const gone = new Uint8Array(was.count);
	for (const r of tree.loose) gone[r] = 1;
	// Moved where they are, any of them; or some made or taken away together.
	let first = 0;
	let end = most;
	if (by === 0) {
		for (let r = 0; r < most; r++) {
			if (sameRow(a, r, b, r)) continue;
			loose.push(r);
			gone[r] = 1;
			if (loose.length > LOOSE_MOST) return null;
		}
	} else {
		while (first < most && sameRow(a, first, b, first)) first++;
		while (end > first && sameRow(a, end - 1 + was.count - most, b, end - 1 + now.count - most))
			end--;
		const ends = [end + was.count - most, end + now.count - most];
		if (ends[0] - first > LOOSE_MOST || ends[1] - first > LOOSE_MOST) return null;
		for (let r = first; r < ends[1]; r++) loose.push(r);
		for (let r = first; r < ends[0]; r++) gone[r] = 1;
		end = ends[0];
	}
	const shifted = (r: number) => (by !== 0 && r >= end ? r + by : r);
	const taken = new Set(loose);
	for (const r of tree.loose) {
		// One of those between is among them already, or gone.
		if (by !== 0 && r >= first && r < end) continue;
		if (!taken.has(shifted(r))) loose.push(shifted(r));
	}
	if (loose.length > LOOSE_MOST) return null;
	const order = tree.order.slice();
	for (let i = 0; i < order.length; i++) {
		const r = order[i];
		if (r === GONE) continue;
		order[i] = gone[r] ? GONE : by !== 0 && r >= end ? r + by : r;
	}
	return { ...tree, order, loose: Uint32Array.from(loose) };
}

const nodes = new Int32Array(128);
const enters = new Float64Array(64);
/** How far along the ray it comes into the box at `at`; Infinity where it never does. */
function entered(boxes: Float32Array, at: number, o: number[], d: number[]): number {
	let near = 0;
	let far = Infinity;
	for (let a = 0; a < 3; a++) {
		if (d[a] === 0) {
			if (o[a] < boxes[at + a] || o[a] > boxes[at + 3 + a]) return Infinity;
			continue;
		}
		const t0 = (boxes[at + a] - o[a]) / d[a];
		const t1 = (boxes[at + 3 + a] - o[a]) / d[a];
		near = Math.max(near, Math.min(t0, t1));
		far = Math.min(far, Math.max(t0, t1));
	}
	return near <= far ? near : Infinity;
}

/**
 * Asks `meet` of each row a ray may meet, by where it is in the list, the
 * nearest boxes first. It answers how far off what has been met is by then:
 * what is further is left.
 */
export function alongRay(
	tree: RowTree,
	o: number[],
	d: number[],
	best: number,
	meet: (row: number) => number,
): void {
	for (const row of tree.loose) best = meet(row);
	const { order, boxes, depth } = tree;
	const last = 2 ** depth - 1;
	let left = 0;
	nodes[0] = 0;
	enters[0] = entered(boxes, 0, o, d);
	left = 1;
	while (left > 0) {
		const node = nodes[--left];
		// Infinity is a box never come into, even with nothing met.
		if (enters[left] === Infinity || enters[left] > best) continue;
		if (node >= last) {
			const [from, to] = [
				cut(order.length, depth, node - last),
				cut(order.length, depth, node - last + 1),
			];
			for (let i = from; i < to; i++) if (order[i] !== GONE) best = meet(order[i]);
			continue;
		}
		const one = node * 2 + 1;
		const t0 = entered(boxes, one * 6, o, d);
		const t1 = entered(boxes, (one + 1) * 6, o, d);
		const first = t0 <= t1 ? 1 : 0;
		nodes[left] = one + first;
		enters[left++] = first ? t1 : t0;
		nodes[left] = one + 1 - first;
		enters[left++] = first ? t0 : t1;
	}
}

/** Where the `k`th of the last boxes begins, `n` rows halved `depth` times. */
function cut(n: number, depth: number, k: number): number {
	if (k >= 2 ** depth) return n;
	let from = 0;
	let to = n;
	for (let bit = depth - 1; bit >= 0; bit--) {
		const mid = (from + to) >> 1;
		if ((k >> bit) & 1) from = mid;
		else to = mid;
	}
	return from;
}

/**
 * The trees of the scenes a ray is asked of, made as they are followed: from
 * the scene's before it where an edit changed little, else over several
 * frames, a few milliseconds of each, with the lists gone through whole until
 * they are there. Only a scene whose rows are not written any more is
 * followed: a tree knows nothing of a row moved where it is.
 */
export class RowTrees {
	/** The last list followed of each set and kind. */
	private readonly last = new Map<string, Rows>();
	private readonly wanted = new Map<Float32Array, number>();
	private work: { of: Float32Array; steps: Generator<void, RowTree> } | null = null;
	private due = false;

	constructor(
		private readonly later: (run: () => void) => void = (run) => requestAnimationFrame(run),
		/** Milliseconds of a frame it may take. */
		private readonly budget = 2,
	) {}

	follow(scene: PlaceScene): void {
		this.each("solid", scene.kinds);
		this.each("clear", scene.translucent);
	}

	private each(set: string, lists: PlaceScene["kinds"]): void {
		for (const kind of SCENE_KINDS as readonly SceneKind[]) {
			const now = lists[kind];
			const key = `${set} ${kind}`;
			const was = this.last.get(key);
			if (was?.data === now.data || now.count < TREE_LEAST) continue;
			this.last.set(key, now);
			// Of the one before it, another is wanted no more.
			if (was) this.wanted.delete(was.data);
			if (kept.has(now.data)) continue;
			const tree = was && kept.get(was.data);
			const after = tree && treeAfter(tree, was, now);
			if (after) {
				kept.set(now.data, after);
				continue;
			}
			this.wanted.set(now.data, now.count);
			this.soon();
		}
	}

	private soon(): void {
		if (this.due) return;
		this.due = true;
		this.later(() => {
			this.due = false;
			this.go();
		});
	}

	/** Goes on with what is wanted, for this frame's share of it. */
	private go(): void {
		const until = performance.now() + this.budget;
		do {
			if (!this.work || !this.wanted.has(this.work.of)) {
				this.work = null;
				for (const [of, count] of this.wanted) {
					this.work = { of, steps: growTree(of, count) };
					break;
				}
			}
			if (!this.work) return;
			const step = this.work.steps.next();
			if (!step.done) continue;
			kept.set(this.work.of, step.value);
			this.wanted.delete(this.work.of);
		} while (performance.now() < until);
		if (this.wanted.size > 0) this.soon();
	}
}
