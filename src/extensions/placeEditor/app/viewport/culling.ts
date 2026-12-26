/**
 * Frustum and occlusion culling for the camera's passes: each draw's parts
 * sorted into chunks of nearby parts, a box round each chunk, and per frame
 * the runs of chunks to draw. The shadow and sky maps draw every part, since
 * a part out of view still casts a shadow into it.
 *
 * Occlusion is tested against a small depth image of a recent frame: a chunk
 * whose nearest point lies behind the farthest depth drawn over all of its
 * box on screen is hidden. The image is used only while the eye is where it
 * was drawn from (`depthFits`): turning the camera keeps it, since a view
 * turned about its eye sees the same depths, and a box reaching past the
 * image's edge counts as seen; moving the eye uncovers what was behind
 * things, so occlusion waits for the new place's image.
 */

import { SCENE_STRIDE } from "../../core/scene.js";

/** Cells a chunk's parts are gathered in, studs a side; and the most parts a chunk. */
export const CHUNK_CELL = 32;
export const CHUNK_MOST = 256;
/**
 * Parts larger than a cell go in chunks of their own, on a grid this many
 * cells a side, so a floor or a hull plate does not stretch the box of the
 * small parts beside it, which could then never be hidden.
 */
export const CHUNK_BIG = 4;

/** How far the eye may be from where a depth image was drawn for it still to hide parts, studs. */
export const DEPTH_EYE_SLACK = 0.05;

/**
 * Triangles a shape must have for occlusion to test its parts. A box part is
 * 12 and drawn in one draw with every other: the depth pass already keeps
 * what is hidden from being shaded, so leaving one out saves next to nothing,
 * and testing splits the draw into runs. A mesh of thousands of triangles
 * hidden behind a wall is what occlusion is for.
 */
export const OCCLUSION_MIN_TRIANGLES = 64;

/** Whether occlusion tests a draw's parts: a shape of `indexCount` indices. */
export function occlusionTests(indexCount: number): boolean {
	return indexCount / 3 >= OCCLUSION_MIN_TRIANGLES;
}

/**
 * Whether the eye has moved since the frame before, further than a depth image
 * allows: its image could not be used, so it is not made or read back.
 */
export class EyeTrack {
	private last: number[] | null = null;
	/** This frame's eye, noted: true where it moved since the last one. */
	moved(eye: readonly number[]): boolean {
		const last = this.last;
		this.last = [eye[0], eye[1], eye[2]];
		return (
			last === null ||
			Math.hypot(eye[0] - last[0], eye[1] - last[1], eye[2] - last[2]) > DEPTH_EYE_SLACK
		);
	}
}

/** A run of instances, by their place in the draw's (reordered) buffer, and the box round them. */
export interface Chunk {
	first: number;
	count: number;
	min: [number, number, number];
	max: [number, number, number];
	/** The longest side of its largest part, where it was sorted by size: see smallParts.ts. */
	size?: number;
}

/**
 * The largest parts each size class holds, studs; the last class, the rest. A
 * chunk is of one class where chunkRows is given sizes.
 */
export const SIZE_CLASSES = [0.5, 1, 2, 4];

/**
 * The box round one instance: its axes (the transform's columns, each the
 * size along it) over a unit shape, padded a little for meshes that reach
 * past their part's box.
 */
function instanceBox(data: Float32Array, i: number, min: number[], max: number[]): void {
	const o = i * SCENE_STRIDE;
	for (let a = 0; a < 3; a++) {
		const half =
			0.55 * (Math.abs(data[o + a]) + Math.abs(data[o + 3 + a]) + Math.abs(data[o + 6 + a])) + 0.5;
		const c = data[o + 9 + a];
		min[a] = c - half;
		max[a] = c + half;
	}
}

/**
 * `count` instances sorted into chunks: by the CHUNK_CELL cell their middle
 * lies in, CHUNK_MOST at most a chunk. The rows are reordered to match; the
 * reordering keeps each row whole (its whole numbers as they were). `order`
 * is the row of `data` each row of the result was. Given `sizeOf`, each
 * row's size, a chunk holds parts of one of SIZE_CLASSES, the classes one
 * after another, and says its largest.
 */
export function chunkRows(
	data: Float32Array,
	count: number,
	cell: number = CHUNK_CELL,
	most: number = CHUNK_MOST,
	sizeOf?: (row: number) => number,
): { data: Float32Array; chunks: Chunk[]; order: Uint32Array } {
	const keys = new Array<string>(count);
	const order = new Array<number>(count);
	const lo = [0, 0, 0];
	const hi = [0, 0, 0];
	for (let i = 0; i < count; i++) {
		const o = i * SCENE_STRIDE;
		instanceBox(data, i, lo, hi);
		const big = hi[0] - lo[0] > cell || hi[1] - lo[1] > cell || hi[2] - lo[2] > cell;
		const size = big ? cell * CHUNK_BIG : cell;
		let sized = "";
		if (sizeOf) {
			const row = sizeOf(i);
			const at = SIZE_CLASSES.findIndex((up) => row <= up);
			sized = `${at < 0 ? SIZE_CLASSES.length : at};`;
		}
		keys[i] =
			`${sized}${big ? "B" : ""}${Math.floor(data[o + 9] / size)},${Math.floor(data[o + 10] / size)},${Math.floor(data[o + 11] / size)}`;
		order[i] = i;
	}
	order.sort((a, b) => (keys[a] < keys[b] ? -1 : keys[a] > keys[b] ? 1 : a - b));
	// Copied as words, so a colour that reads as a NaN float is not changed on the way.
	const from = new Uint32Array(data.buffer, data.byteOffset, count * SCENE_STRIDE);
	const out = new Float32Array(count * SCENE_STRIDE);
	const to = new Uint32Array(out.buffer);
	const chunks: Chunk[] = [];
	let chunk: Chunk | null = null;
	let key = "";
	for (let n = 0; n < count; n++) {
		const i = order[n];
		to.set(from.subarray(i * SCENE_STRIDE, (i + 1) * SCENE_STRIDE), n * SCENE_STRIDE);
		instanceBox(data, i, lo, hi);
		if (!chunk || keys[i] !== key || chunk.count >= most) {
			chunk = { first: n, count: 0, min: [lo[0], lo[1], lo[2]], max: [hi[0], hi[1], hi[2]] };
			chunks.push(chunk);
			key = keys[i];
		}
		chunk.count++;
		if (sizeOf) chunk.size = Math.max(chunk.size ?? 0, sizeOf(i));
		for (let a = 0; a < 3; a++) {
			if (lo[a] < chunk.min[a]) chunk.min[a] = lo[a];
			if (hi[a] > chunk.max[a]) chunk.max[a] = hi[a];
		}
	}
	return { data: out, chunks, order: Uint32Array.from(order) };
}

/**
 * `chunk`'s box again from its rows in `data`, where they now are: as
 * chunkRows found it, the box round each of its instances.
 */
export function boxChunk(chunk: Chunk, data: Float32Array): void {
	const { min, max } = chunk;
	min[0] = min[1] = min[2] = Infinity;
	max[0] = max[1] = max[2] = -Infinity;
	for (let i = chunk.first; i < chunk.first + chunk.count; i++) {
		const o = i * SCENE_STRIDE;
		for (let a = 0; a < 3; a++) {
			// instanceBox's own numbers.
			const half =
				0.55 * (Math.abs(data[o + a]) + Math.abs(data[o + 3 + a]) + Math.abs(data[o + 6 + a])) +
				0.5;
			const c = data[o + 9 + a];
			if (c - half < min[a]) min[a] = c - half;
			if (c + half > max[a]) max[a] = c + half;
		}
	}
}

/**
 * `chunks` with each one holding a row `marked` names (1 at its place) cut
 * where marked and unmarked rows meet, each piece with its own box: the
 * marked rows then in chunks of their own, `own`, and every other row in a
 * chunk no marked row is in. A drag moves the marked rows where they are in
 * the list; only their chunks' boxes change with them (boxChunk), and a part
 * dragged away no longer stretches the box of the parts it stood among.
 * Chunks with no marked row are the same objects as before.
 */
export function cutChunks(
	chunks: readonly Chunk[],
	data: Float32Array,
	marked: Uint8Array,
): { chunks: Chunk[]; own: Chunk[] } {
	const out: Chunk[] = [];
	const own: Chunk[] = [];
	for (const chunk of chunks) {
		const end = chunk.first + chunk.count;
		let any = false;
		for (let i = chunk.first; i < end && !any; i++) any = marked[i] === 1;
		if (!any) {
			out.push(chunk);
			continue;
		}
		let first = chunk.first;
		for (let i = chunk.first + 1; i <= end; i++) {
			if (i < end && marked[i] === marked[first]) continue;
			const piece: Chunk = { first, count: i - first, min: [0, 0, 0], max: [0, 0, 0] };
			if (chunk.size !== undefined) piece.size = chunk.size;
			boxChunk(piece, data);
			out.push(piece);
			if (marked[first] === 1) own.push(piece);
			first = i;
		}
	}
	return { chunks: out, own };
}

/**
 * The view's four side planes from its view-projection matrix (column-major),
 * each as a, b, c, d with a point inside when a x + b y + c z + d >= 0. The
 * side planes alone also reject what is behind the camera; the near and far
 * planes are left out, as the far one is past the place.
 */
export function sidePlanes(m: ArrayLike<number>): Float32Array {
	const row = (r: number) => [m[r], m[4 + r], m[8 + r], m[12 + r]];
	const x = row(0);
	const y = row(1);
	const w = row(3);
	const planes = new Float32Array(16);
	[
		w.map((v, k) => v + x[k]),
		w.map((v, k) => v - x[k]),
		w.map((v, k) => v + y[k]),
		w.map((v, k) => v - y[k]),
	].forEach((p, k) => planes.set(p, k * 4));
	return planes;
}

/** Whether any of the box lies inside every plane. */
export function boxInView(
	planes: Float32Array,
	min: readonly number[],
	max: readonly number[],
): boolean {
	for (let k = 0; k < 16; k += 4) {
		const a = planes[k];
		const b = planes[k + 1];
		const c = planes[k + 2];
		// The box's corner furthest along the plane's normal.
		const d =
			a * (a >= 0 ? max[0] : min[0]) +
			b * (b >= 0 ? max[1] : min[1]) +
			c * (c >= 0 ? max[2] : min[2]) +
			planes[k + 3];
		if (d < 0) return false;
	}
	return true;
}

/**
 * A small depth image of the last frame, for occlusion: `cols` by `rows`
 * cells, each the farthest depth drawn in it as a distance from the eye,
 * the view it was drawn from, and where the eye was.
 */
export interface DepthImage {
	cols: number;
	rows: number;
	/** Distance from the eye, studs; Infinity where nothing was drawn. */
	far: Float32Array;
	viewProj: Float32Array;
	eye: number[];
}

/**
 * Whether `depth` hides the box: every cell its corners cover on screen holds
 * something drawn nearer than the box's nearest point. A box the eye is in,
 * or with a corner behind the eye, is never hidden.
 */
export function boxHidden(
	depth: DepthImage,
	min: readonly number[],
	max: readonly number[],
): boolean {
	const { eye, viewProj: m } = depth;
	if (
		eye[0] >= min[0] &&
		eye[0] <= max[0] &&
		eye[1] >= min[1] &&
		eye[1] <= max[1] &&
		eye[2] >= min[2] &&
		eye[2] <= max[2]
	)
		return false;
	let x0 = Infinity;
	let y0 = Infinity;
	let x1 = -Infinity;
	let y1 = -Infinity;
	for (let c = 0; c < 8; c++) {
		const p = [c & 1 ? max[0] : min[0], c & 2 ? max[1] : min[1], c & 4 ? max[2] : min[2]];
		const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
		if (w <= 1e-3) return false;
		const x = (m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w;
		const y = (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w;
		// Past the image's edge nothing is known: what the camera has turned to.
		if (x < -1 || x > 1 || y < -1 || y > 1) return false;
		if (x < x0) x0 = x;
		if (x > x1) x1 = x;
		if (y < y0) y0 = y;
		if (y > y1) y1 = y;
	}
	// The box's nearest point to the eye.
	const near = Math.hypot(
		Math.max(min[0] - eye[0], 0, eye[0] - max[0]),
		Math.max(min[1] - eye[1], 0, eye[1] - max[1]),
		Math.max(min[2] - eye[2], 0, eye[2] - max[2]),
	);
	const c0 = Math.max(0, Math.floor(((x0 + 1) / 2) * depth.cols));
	const c1 = Math.min(depth.cols - 1, Math.floor(((x1 + 1) / 2) * depth.cols));
	const r0 = Math.max(0, Math.floor(((1 - y1) / 2) * depth.rows));
	const r1 = Math.min(depth.rows - 1, Math.floor(((1 - y0) / 2) * depth.rows));
	if (c0 > c1 || r0 > r1) return false;
	for (let r = r0; r <= r1; r++) {
		for (let c = c0; c <= c1; c++) if (!(depth.far[r * depth.cols + c] < near)) return false;
	}
	return true;
}

/** Whether `depth` may hide parts from an eye at `eye`: see DEPTH_EYE_SLACK. */
export function depthFits(
	depth: DepthImage | null | undefined,
	eye: readonly number[],
): depth is DepthImage {
	if (!depth) return false;
	return (
		Math.hypot(eye[0] - depth.eye[0], eye[1] - depth.eye[1], eye[2] - depth.eye[2]) <=
		DEPTH_EYE_SLACK
	);
}

/** The depth image's width in cells; its height keeps the view's shape. */
export const DEPTH_COLS = 160;

/** The depth image's cells for a view `width` by `height`. */
export function depthCells(width: number, height: number): { cols: number; rows: number } {
	const cols = DEPTH_COLS;
	return { cols, rows: Math.max(1, Math.round((cols * height) / Math.max(width, 1))) };
}

/** Whether two matrices are the same, so a depth image is the current view's. */
export function sameView(a: ArrayLike<number> | null | undefined, b: ArrayLike<number>): boolean {
	if (!a || a.length !== b.length) return false;
	for (let i = 0; i < b.length; i++) if (a[i] !== b[i]) return false;
	return true;
}

/**
 * The runs of single instances to draw, as first instance and count, for rows
 * whose order must be kept (see-through parts, drawn back to front): each
 * instance tested on its own box; gaps of `bridge` or fewer hidden instances
 * are drawn anyway, so the draw is not cut into many.
 */
export function rowRuns(
	data: Float32Array,
	count: number,
	shown: (min: readonly number[], max: readonly number[]) => boolean,
	bridge = 2,
): number[] {
	const runs: number[] = [];
	const min = [0, 0, 0];
	const max = [0, 0, 0];
	for (let i = 0; i < count; i++) {
		instanceBox(data, i, min, max);
		if (!shown(min, max)) continue;
		const n = runs.length;
		const end = n > 0 ? runs[n - 2] + runs[n - 1] : -Infinity;
		if (i - end <= bridge) runs[n - 1] = i + 1 - runs[n - 2];
		else runs.push(i, 1);
	}
	return runs;
}

/**
 * WebGL2's runs are joined across this many parts left out between them:
 * the parts in the gap are drawn too, rather than another draw. In Safari a
 * WebGL2 draw, with the seven instance attributes pointed again for each run,
 * cost an iPad about as much as the parts culling saved: at the author's two
 * poses in a large place, 693 draws a frame with culling and 35 without came
 * to the same time (28 Nov 2026). Joined across 32, the camera's runs there
 * were 202 to 34 draws for a sixth more parts. WebGPU starts a draw at any
 * part for nothing, and keeps its runs as they are.
 */
export const WEBGL2_RUN_GAP = 32;

/**
 * The runs of chunks to draw, as first instance and count, neighbours joined,
 * and runs `gap` parts or fewer apart joined too.
 */
export function visibleRuns(
	chunks: readonly Chunk[],
	shown: (chunk: Chunk) => boolean,
	gap = 0,
): number[] {
	const runs: number[] = [];
	for (const chunk of chunks) {
		if (!shown(chunk)) continue;
		const n = runs.length;
		const end = n > 0 ? runs[n - 2] + runs[n - 1] : -Infinity;
		if (n > 0 && chunk.first - end <= gap) runs[n - 1] = chunk.first + chunk.count - runs[n - 2];
		else runs.push(chunk.first, chunk.count);
	}
	return runs;
}
