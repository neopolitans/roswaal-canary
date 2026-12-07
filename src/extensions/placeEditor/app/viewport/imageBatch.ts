/**
 * Decals and Textures drawn by texture: the test switch imagesByTextureTest.
 *
 * Farthest first, as the images on opaque parts were laid, nearly every quad
 * was its own draw, for an order that matters only where two images cover one
 * pixel. An image on an opaque block lies on the block's face, which is in the
 * depth before any image is laid, so another image covers the same pixel only
 * if it lies on that face too: stacked on it, or on a face of another part in
 * the same plane, overlapping it. Those keep their order (ZIndex, then
 * farthest first), as do images on parts that are not blocks, whose quad lies
 * on the part's box rather than on what is drawn. The rest are laid a draw a
 * texture, in any order, and give the same picture.
 *
 * The buffer is laid out by texture once the switch is on, each texture's
 * free quads in chunks of nearby quads: a frame draws each texture from its
 * first chunk in view to its last, the chunks between that are out of view
 * clipped by the GPU, and stops only at quads past the render distance.
 */

import type { SceneImage } from "../../core/scene.js";
import { type ImageQuad, sphereInView } from "./view.js";

/** Images further apart than this along their face's normal, in studs, are not on one face. */
export const STACK_PLANE = 0.05;
/** Images that overlap by no more than this, in studs, on every axis are not stacked: they meet. */
export const STACK_MEET = 0.001;
/** The size of a texture's chunks, in studs: see imageBatch. */
export const BATCH_CELL = 64;
/** Numbers a chunk: first slot, count, centre x, y, z, and the radii inner and outer. */
export const CHUNK = 7;

export interface ImageBatch {
	/** Each quad's place in the vertex buffer, and the quad at each place. */
	slotOf: Int32Array;
	quadAt: Int32Array;
	/**
	 * The opaque parts' quads whose order matters (stacked, or on a part that
	 * is not a block), and the see-through parts', ascending: drawn as before.
	 */
	ordered: number[];
	seeThrough: number[];
	/** Both, ascending: the glow's veil keeps their order among themselves. */
	kept: number[];
	/** Each quad's stack (-1, none), each stack's ZIndex order wanted or not, and each quad's ZIndex. */
	stack: Int32Array;
	zStacks: boolean[];
	zIndex: Float64Array;
	/** The free quads by texture: each its asset and chunks, CHUNK numbers each. */
	textures: { asset: string; chunks: Float64Array }[];
	/** How many stacks there are, and the quads in them: for the record. */
	stacks: number;
	stacked: number;
}

/**
 * The batch of `quads` (imageQuads', in the scene's order, `images` theirs):
 * `onBlock` says whether a part, by row, is drawn as its block.
 */
export function imageBatch(
	quads: readonly ImageQuad[],
	images: readonly SceneImage[],
	onBlock: (part: number) => boolean,
): ImageBatch {
	const n = quads.length;
	// Stacks: images on opaque blocks in one plane that overlap, joined.
	const parent = Int32Array.from({ length: n }, (_, i) => i);
	const root = (i: number): number => {
		while (parent[i] !== i) {
			parent[i] = parent[parent[i]];
			i = parent[i];
		}
		return i;
	};
	const planes = new Map<string, number[]>();
	const free = new Uint8Array(n);
	for (let i = 0; i < n; i++) {
		if (quads[i].layer !== "solid" || !onBlock(images[i].part)) continue;
		free[i] = 1;
		const m = images[i].normal;
		const key = m.map((v) => Math.round(v * 1000)).join(",");
		let list = planes.get(key);
		if (!list) planes.set(key, (list = []));
		list.push(i);
	}
	for (const list of planes.values()) {
		const m = images[list[0]].normal;
		const [u, v] = basis(m);
		const box = (i: number) => {
			const c = images[i].corners;
			let u0 = Infinity;
			let u1 = -Infinity;
			let v0 = Infinity;
			let v1 = -Infinity;
			for (let k = 0; k < 12; k += 3) {
				const a = c[k] * u[0] + c[k + 1] * u[1] + c[k + 2] * u[2];
				const b = c[k] * v[0] + c[k + 1] * v[1] + c[k + 2] * v[2];
				u0 = Math.min(u0, a);
				u1 = Math.max(u1, a);
				v0 = Math.min(v0, b);
				v1 = Math.max(v1, b);
			}
			const p = quads[i].centre;
			return { i, u0, u1, v0, v1, d: p[0] * m[0] + p[1] * m[1] + p[2] * m[2] };
		};
		// Swept along u: only boxes that overlap on u are compared.
		const boxes = list.map(box).sort((a, b) => a.u0 - b.u0);
		for (let a = 0; a < boxes.length; a++) {
			const p = boxes[a];
			for (let b = a + 1; b < boxes.length && boxes[b].u0 < p.u1 - STACK_MEET; b++) {
				const q = boxes[b];
				if (Math.abs(p.d - q.d) > STACK_PLANE) continue;
				if (Math.min(p.v1, q.v1) - Math.max(p.v0, q.v0) <= STACK_MEET) continue;
				if (!quadsOverlap(images[p.i].corners, images[q.i].corners, m)) continue;
				parent[root(p.i)] = root(q.i);
			}
		}
	}
	const size = new Int32Array(n);
	for (let i = 0; i < n; i++) if (free[i]) size[root(i)]++;
	const stack = new Int32Array(n).fill(-1);
	const ids = new Map<number, number>();
	const zIndex = Float64Array.from(images, (image) => image.zIndex ?? 1);
	const zSeen: number[] = [];
	const zStacks: boolean[] = [];
	let stacked = 0;
	for (let i = 0; i < n; i++) {
		if (!free[i] || size[root(i)] < 2) continue;
		free[i] = 0;
		stacked++;
		let id = ids.get(root(i));
		if (id === undefined) {
			ids.set(root(i), (id = ids.size));
			zSeen.push(zIndex[i]);
			zStacks.push(false);
		}
		stack[i] = id;
		if (zIndex[i] !== zSeen[id]) zStacks[id] = true;
	}
	const ordered: number[] = [];
	const seeThrough: number[] = [];
	const kept: number[] = [];
	const textureOf = new Map<string, number>();
	const tex = new Int32Array(n);
	for (let i = 0; i < n; i++) {
		let t = textureOf.get(quads[i].asset);
		if (t === undefined) textureOf.set(quads[i].asset, (t = textureOf.size));
		tex[i] = t;
		if (free[i]) continue;
		(quads[i].layer === "solid" ? ordered : seeThrough).push(i);
		kept.push(i);
	}
	// The free quads by texture, then by chunk (in Morton order, so chunks
	// near each other follow on), then as they came; then the ordered quads,
	// then the see-through ones, each by texture, so their depth joins runs.
	const cell = (i: number) => {
		const c = quads[i].centre;
		let code = 0;
		const k = c.map((x) => (Math.floor(x / BATCH_CELL) + 512) & 1023);
		for (let bit = 9; bit >= 0; bit--)
			for (let axis = 0; axis < 3; axis++) code = code * 2 + ((k[axis] >> bit) & 1);
		return code;
	};
	const cells = Float64Array.from({ length: n }, (_, i) => (free[i] ? cell(i) : 0));
	const group = (i: number) => (free[i] ? 0 : quads[i].layer === "solid" ? 1 : 2);
	const quadAt = Int32Array.from({ length: n }, (_, i) => i).sort(
		(a, b) => group(a) - group(b) || tex[a] - tex[b] || cells[a] - cells[b] || a - b,
	);
	const slotOf = new Int32Array(n);
	quadAt.forEach((quad, slot) => {
		slotOf[quad] = slot;
	});
	const textures: { asset: string; chunks: Float64Array }[] = [];
	let slot = 0;
	while (slot < n && free[quadAt[slot]]) {
		const t = tex[quadAt[slot]];
		const chunks: number[] = [];
		while (slot < n && free[quadAt[slot]] && tex[quadAt[slot]] === t) {
			const first = slot;
			const c = cells[quadAt[slot]];
			while (slot < n && free[quadAt[slot]] && tex[quadAt[slot]] === t && cells[quadAt[slot]] === c)
				slot++;
			chunks.push(first, slot - first, ...chunkBounds(quads, quadAt, first, slot));
		}
		textures.push({ asset: quads[quadAt[chunks[0]]].asset, chunks: Float64Array.from(chunks) });
	}
	return {
		slotOf,
		quadAt,
		ordered,
		seeThrough,
		kept,
		stack,
		zStacks,
		zIndex,
		textures,
		stacks: zStacks.length,
		stacked,
	};
}

/** A chunk's centre and its radii: the most a quad's sphere reaches in from it, and out. */
function chunkBounds(
	quads: readonly ImageQuad[],
	quadAt: Int32Array,
	first: number,
	end: number,
): number[] {
	const lo = [Infinity, Infinity, Infinity];
	const hi = [-Infinity, -Infinity, -Infinity];
	for (let s = first; s < end; s++) {
		const c = quads[quadAt[s]].centre;
		for (let k = 0; k < 3; k++) {
			lo[k] = Math.min(lo[k], c[k]);
			hi[k] = Math.max(hi[k], c[k]);
		}
	}
	const mid = [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2);
	let inner = -Infinity;
	let outer = 0;
	for (let s = first; s < end; s++) {
		const q = quads[quadAt[s]];
		const c = q.centre;
		const d = Math.hypot(c[0] - mid[0], c[1] - mid[1], c[2] - mid[2]);
		inner = Math.max(inner, d - (q.radius ?? 0));
		outer = Math.max(outer, d + (q.radius ?? 0));
	}
	return [...mid, inner, outer];
}

/** Two unit vectors across a face whose normal is `m`. */
function basis(m: readonly number[]): [number[], number[]] {
	const a = Math.abs(m[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
	const u = [m[1] * a[2] - m[2] * a[1], m[2] * a[0] - m[0] * a[2], m[0] * a[1] - m[1] * a[0]];
	const l = Math.hypot(u[0], u[1], u[2]);
	const uu = u.map((x) => x / l);
	const v = [m[1] * uu[2] - m[2] * uu[1], m[2] * uu[0] - m[0] * uu[2], m[0] * uu[1] - m[1] * uu[0]];
	return [uu, v];
}

/**
 * Whether two quads in one plane (normal `m`), corners in order round them,
 * overlap by more than STACK_MEET: no edge of either separates them.
 */
export function quadsOverlap(
	a: readonly number[],
	b: readonly number[],
	m: readonly number[],
): boolean {
	for (const quad of [a, b])
		for (let k = 0; k < 4; k++) {
			const p = k * 3;
			const q = ((k + 1) % 4) * 3;
			const e = [quad[q] - quad[p], quad[q + 1] - quad[p + 1], quad[q + 2] - quad[p + 2]];
			// The edge's normal in the plane.
			const axis = [
				m[1] * e[2] - m[2] * e[1],
				m[2] * e[0] - m[0] * e[2],
				m[0] * e[1] - m[1] * e[0],
			];
			const l = Math.hypot(axis[0], axis[1], axis[2]);
			if (l === 0) continue;
			const span = (c: readonly number[]) => {
				let lo = Infinity;
				let hi = -Infinity;
				for (let j = 0; j < 12; j += 3) {
					const x = (c[j] * axis[0] + c[j + 1] * axis[1] + c[j + 2] * axis[2]) / l;
					lo = Math.min(lo, x);
					hi = Math.max(hi, x);
				}
				return [lo, hi];
			};
			const [a0, a1] = span(a);
			const [b0, b1] = span(b);
			if (Math.min(a1, b1) - Math.max(a0, b0) <= STACK_MEET) return false;
		}
	return true;
}

/**
 * Texture `t`'s draws this frame, into `out` as first slot and count in
 * turn: from its first chunk in view to its last, cut only where quads are
 * past `reach`'s distance. Out of view, a chunk between is clipped by the GPU
 * and adds nothing to the picture. Without `planes`, every chunk is in view.
 */
export function textureRuns(
	batch: ImageBatch,
	t: number,
	quads: readonly ImageQuad[],
	planes: Float32Array | null,
	reach: { from: readonly number[]; distance: number | null } | null,
	out: number[],
): void {
	out.length = 0;
	const chunks = batch.textures[t].chunks;
	const distance = reach?.distance ?? null;
	const f = reach?.from;
	let start = -1;
	let end = -1;
	const cut = () => {
		if (start >= 0) out.push(start, end - start);
		start = -1;
	};
	const take = (first: number, last: number, seen: boolean) => {
		if (seen) {
			if (start < 0) start = first;
			end = last;
		}
	};
	for (let k = 0; k < chunks.length; k += CHUNK) {
		const first = chunks[k];
		const count = chunks[k + 1];
		const centre = CENTRE;
		centre[0] = chunks[k + 2];
		centre[1] = chunks[k + 3];
		centre[2] = chunks[k + 4];
		const seen = !planes || sphereInView(planes, centre, chunks[k + 6]);
		if (distance === null || !f) {
			take(first, first + count, seen);
			continue;
		}
		const away = Math.hypot(centre[0] - f[0], centre[1] - f[1], centre[2] - f[2]);
		if (away + chunks[k + 5] <= distance) {
			take(first, first + count, seen);
			continue;
		}
		if (away - chunks[k + 6] > distance) {
			cut();
			continue;
		}
		// Some of it past the render distance: each quad as imageOrderInto tests it.
		for (let s = first; s < first + count; s++) {
			const q = quads[batch.quadAt[s]];
			const c = q.centre;
			if (Math.hypot(c[0] - f[0], c[1] - f[1], c[2] - f[2]) - (q.radius ?? 0) > distance) cut();
			else take(s, s + 1, seen);
		}
	}
	cut();
}

/**
 * imageOrderInto for the batch's lists: `among`'s quads (ascending) whose
 * image is here, not wholly out of view, nor past `reach`; farthest from
 * `eye` first, or with `eye` null in `among`'s order. Its planes are made
 * unit length once a frame (unitPlanes), as Math.hypot a plane a quad cost
 * most of the walk; leaving a quad out of view is a choice of draws, not of
 * the picture, which the GPU clips.
 */
export function cullInto(
	out: number[],
	far: Float64Array,
	quads: readonly ImageQuad[],
	among: readonly number[],
	eye: readonly number[] | null,
	ready: (asset: string) => boolean,
	unit: Float64Array | null,
	reach: { from: readonly number[]; distance: number | null } | null,
): void {
	out.length = 0;
	const distance = reach?.distance ?? null;
	const f = reach?.from;
	for (let k = 0; k < among.length; k++) {
		const i = among[k];
		const quad = quads[i];
		const c = quad.centre;
		const r = quad.radius ?? 0;
		if (unit) {
			let seen = true;
			for (let p = 0; p < 16; p += 4)
				if (unit[p] * c[0] + unit[p + 1] * c[1] + unit[p + 2] * c[2] + unit[p + 3] < -r) {
					seen = false;
					break;
				}
			if (!seen) continue;
		}
		// As imageOrderInto tests it, to the bit: past it, a quad is not drawn.
		if (distance !== null && f && Math.hypot(c[0] - f[0], c[1] - f[1], c[2] - f[2]) - r > distance)
			continue;
		if (!ready(quad.asset)) continue;
		if (eye) far[i] = (c[0] - eye[0]) ** 2 + (c[1] - eye[1]) ** 2 + (c[2] - eye[2]) ** 2;
		out.push(i);
	}
	if (eye) out.sort((a, b) => far[b] - far[a]);
}

/** sidePlanes' four planes at unit length, into `out`. */
export function unitPlanes(planes: Float32Array, out: Float64Array): Float64Array {
	for (let p = 0; p < 16; p += 4) {
		const l = Math.hypot(planes[p], planes[p + 1], planes[p + 2]) || 1;
		for (let k = 0; k < 4; k++) out[p + k] = planes[p + k] / l;
	}
	return out;
}

/** textureRuns' chunk centre, kept from call to call. */
const CENTRE = [0, 0, 0];

/**
 * Where on the screen each quad in `order` may draw, as a rectangle in clip
 * space (x0, x1, y0, y1) padded by `pad` (x, y), into `rects`: its corners
 * `lift` back along its normal, as vsImage draws them, through `vp`. A
 * corner at or behind the eye makes it the whole screen.
 */
export function screenRects(
	order: readonly number[],
	images: readonly SceneImage[],
	vp: Float32Array,
	lift: number,
	pad: readonly [number, number],
	rects: Float64Array,
): void {
	for (let a = 0; a < order.length; a++) {
		const image = images[order[a]];
		const c = image.corners;
		const m = image.normal;
		let x0 = Infinity;
		let x1 = -Infinity;
		let y0 = Infinity;
		let y1 = -Infinity;
		for (let j = 0; j < 12; j += 3) {
			const x = c[j] - m[0] * lift;
			const y = c[j + 1] - m[1] * lift;
			const z = c[j + 2] - m[2] * lift;
			const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
			if (!(w > 1e-6)) {
				x0 = y0 = -Infinity;
				x1 = y1 = Infinity;
				break;
			}
			const sx = (vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w;
			const sy = (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w;
			x0 = Math.min(x0, sx);
			x1 = Math.max(x1, sx);
			y0 = Math.min(y0, sy);
			y1 = Math.max(y1, sy);
		}
		rects[a * 4] = x0 - pad[0];
		rects[a * 4 + 1] = x1 + pad[0];
		rects[a * 4 + 2] = y0 - pad[1];
		rects[a * 4 + 3] = y1 + pad[1];
	}
}

/**
 * `order`'s quads, which must be laid in that order where they cover one
 * pixel, in layers: each quad one above every quad before it whose
 * rectangle (`rects`, screenRects') meets its own, so no two in a layer can
 * meet. Into `out` by layer, then texture (`tex`), then as they came; and
 * `groups`, each a draw: its first place in `out`, its count and texture.
 * Where two quads meet, the one before is in a lower layer and drawn first,
 * so every pixel is laid in the order it was.
 */
export function screenLayers(
	order: readonly number[],
	rects: Float64Array,
	tex: Int32Array,
	layer: Int32Array,
	out: number[],
	groups: number[],
): void {
	const n = order.length;
	// Compared only with quads in the same cells of a coarse grid over the
	// screen: on the screen, as nothing is drawn off it.
	for (const cell of GRID) cell.length = 0;
	const at = (x: number) =>
		Math.min(LAYER_GRID - 1, Math.max(0, Math.floor((x + 1) * (LAYER_GRID / 2))));
	for (let a = 0; a < n; a++) {
		const ax0 = Math.max(-1, rects[a * 4]);
		const ax1 = Math.min(1, rects[a * 4 + 1]);
		const ay0 = Math.max(-1, rects[a * 4 + 2]);
		const ay1 = Math.min(1, rects[a * 4 + 3]);
		rects[a * 4] = ax0;
		rects[a * 4 + 1] = ax1;
		rects[a * 4 + 2] = ay0;
		rects[a * 4 + 3] = ay1;
		let l = 0;
		const i0 = at(ax0);
		const i1 = at(ax1);
		const j0 = at(ay0);
		const j1 = at(ay1);
		for (let j = j0; j <= j1; j++)
			for (let i = i0; i <= i1; i++) {
				const cell = GRID[j * LAYER_GRID + i];
				for (let k = 0; k < cell.length; k++) {
					const p = cell[k];
					if (layer[p] < l) continue;
					if (
						ax0 < rects[p * 4 + 1] &&
						rects[p * 4] < ax1 &&
						ay0 < rects[p * 4 + 3] &&
						rects[p * 4 + 2] < ay1
					)
						l = layer[p] + 1;
				}
			}
		layer[a] = l;
		for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) GRID[j * LAYER_GRID + i].push(a);
	}
	byKey(order, (a) => layer[a] * TEXTURES_MAX + tex[order[a]], out, groups, tex);
}

/** screenLayers' grid, cells a side, and its cells' quads, kept from call to call. */
const LAYER_GRID = 8;
const GRID: number[][] = Array.from({ length: LAYER_GRID * LAYER_GRID }, () => []);

/** Textures a layer can hold apart in screenLayers' key. */
const TEXTURES_MAX = 1 << 20;

/** `order`'s quads by texture alone, into `out` and `groups` as screenLayers': for a pass any order draws the same. */
export function textureGroups(
	order: readonly number[],
	tex: Int32Array,
	out: number[],
	groups: number[],
): void {
	byKey(order, (a) => tex[order[a]], out, groups, tex);
}

/** `order` stably by `key` of each place, into `out`, with a group for each run of one key. */
function byKey(
	order: readonly number[],
	key: (a: number) => number,
	out: number[],
	groups: number[],
	tex: Int32Array,
): void {
	const n = order.length;
	const keys = new Float64Array(n);
	const at: number[] = [];
	for (let a = 0; a < n; a++) {
		keys[a] = key(a);
		at.push(a);
	}
	at.sort((a, b) => keys[a] - keys[b] || a - b);
	out.length = 0;
	groups.length = 0;
	for (let k = 0; k < n; k++) {
		const a = at[k];
		out.push(order[a]);
		if (k === 0 || keys[a] !== keys[at[k - 1]]) groups.push(k, 0, tex[order[a]]);
		groups[groups.length - 2]++;
	}
}

/**
 * Stacks whose ZIndex differs, in `order` (farthest first): each stack's
 * quads laid in its own places in ZIndex order, lowest first, ties as they were.
 */
export function zIndexOrder(batch: ImageBatch, order: number[]): void {
	if (!batch.zStacks.some(Boolean)) return;
	const places = new Map<number, number[]>();
	for (let p = 0; p < order.length; p++) {
		const s = batch.stack[order[p]];
		if (s < 0 || !batch.zStacks[s]) continue;
		let list = places.get(s);
		if (!list) places.set(s, (list = []));
		list.push(p);
	}
	const z = batch.zIndex;
	for (const list of places.values()) {
		if (list.length < 2) continue;
		const members = list.map((p) => order[p]);
		const rank = new Map(members.map((q, k) => [q, k]));
		members.sort((a, b) => z[a] - z[b] || (rank.get(a) ?? 0) - (rank.get(b) ?? 0));
		list.forEach((p, k) => {
			order[p] = members[k];
		});
	}
}
