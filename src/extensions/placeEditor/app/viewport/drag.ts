/**
 * Dragging parts in the place editor, as Studio's free drag does: what is
 * dragged keeps its turn and rests on the surface under the pointer, its side
 * nearest that surface against it, the point grabbed staying under the
 * pointer. Dragged by its pivot, the pivot goes on the surface instead,
 * wherever it is in the part, so a part whose pivot is its middle sinks
 * halfway in. R and T turn it a quarter on the spot. How it sits was fitted
 * to Studio's screen captures.
 *
 * Matrices are 3x3, row-major, as a CFrame's rotation is stored.
 */

import { type PlaceScene, SCENE_KINDS, SCENE_STRIDE } from "../../core/scene.js";

export type Mat3 = readonly number[];

export const IDENTITY: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** A rigid move of the world: each point `x` to `r x + t`. */
export interface Rigid {
	r: Mat3;
	t: readonly number[];
}

export const STILL: Rigid = { r: IDENTITY, t: [0, 0, 0] };

const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a: readonly number[], b: readonly number[]) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: readonly number[], b: readonly number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: readonly number[], k: number) => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a: readonly number[], b: readonly number[]) => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0],
];
const unit = (a: readonly number[]) => scale(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));

/** `a b`: turned by `b`, then by `a`. */
export function mul(a: Mat3, b: Mat3): number[] {
	const out: number[] = [];
	for (let i = 0; i < 3; i++)
		for (let j = 0; j < 3; j++)
			out.push(a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]);
	return out;
}

/** `v` turned by `m`. */
export function apply(m: Mat3, v: readonly number[]): number[] {
	return [0, 1, 2].map((i) => m[i * 3] * v[0] + m[i * 3 + 1] * v[1] + m[i * 3 + 2] * v[2]);
}

/** Entries within a hair of 0 or 1 made exactly so: a quarter turn's matrix, clean. */
function clean(m: number[]): number[] {
	return m.map((v) => {
		const r = Math.round(v);
		return Math.abs(v - r) < 1e-9 && Math.abs(r) <= 1 ? r + 0 : v;
	});
}

/** A quarter turn about the unit `axis`, anticlockwise looking down it, as Rodrigues gives it. */
export function quarterTurn(axis: readonly number[]): number[] {
	const [x, y, z] = unit(axis);
	// cos 90° is 0 and sin 90° is 1: R = I + K + K², K the cross-product matrix.
	const k = [0, -z, y, z, 0, -x, -y, x, 0];
	const k2 = mul(k, k);
	return clean(IDENTITY.map((v, i) => v + k[i] + k2[i]));
}

/** The world's horizontal axis, X or Z, nearest `right`: what T tilts about, as the camera looks. */
export function tiltAxis(right: readonly number[]): number[] {
	return Math.abs(right[0]) >= Math.abs(right[2])
		? [Math.sign(right[0]) || 1, 0, 0]
		: [0, 0, Math.sign(right[2]) || 1];
}

/** A turn by `angle` about unit `axis`, right-handed, as Rodrigues gives it. */
export function turnOf(axis: readonly number[], angle: number): number[] {
	const [x, y, z] = unit(axis);
	const c = Math.cos(angle);
	const s = Math.sin(angle);
	const k = 1 - c;
	return clean([
		c + x * x * k,
		x * y * k - z * s,
		x * z * k + y * s,
		y * x * k + z * s,
		c + y * y * k,
		y * z * k - x * s,
		z * x * k - y * s,
		z * y * k + x * s,
		c + z * z * k,
	]);
}

/**
 * The least turn that brings the edge of `cols` nearest unit `n` (either
 * way along it) square onto `n`: what sets a box flush on a sloped face.
 * None where an edge is already square to it, as on a floor or a wall.
 */
export function alignTurn(cols: readonly (readonly number[])[], n: readonly number[]): number[] {
	let best: number[] | null = null;
	let most = 0;
	for (const col of cols) {
		const u = unit(col);
		const d = dot(u, n);
		if (Math.abs(d) > Math.abs(most)) {
			most = d;
			best = most < 0 ? scale(u, -1) : u;
		}
	}
	if (!best) return [...IDENTITY];
	const axis = cross(best, n);
	const s = Math.hypot(axis[0], axis[1], axis[2]);
	if (s < 1e-6) return [...IDENTITY];
	return turnOf(axis, Math.atan2(s, dot(best, n)));
}

/** R about the world's up, T about its horizontal axis across the view: each a quarter turn more. */
export function turnedBy(turn: Mat3, key: "R" | "T", right: readonly number[]): number[] {
	return mul(quarterTurn(key === "R" ? [0, 1, 0] : tiltAxis(right)), turn);
}

/** How far a box reaches from its centre along unit `n`: half each edge's share of `n`. */
export function reach(cols: readonly (readonly number[])[], n: readonly number[]): number {
	return cols.reduce((sum, col) => sum + Math.abs(dot(col, n)), 0) / 2;
}

/** A box as a scene row holds it: three whole edges and the centre. */
export interface Box {
	cols: number[][];
	centre: number[];
}

/** A scene row's box (its first twelve words). */
export function boxOfRow(row: ArrayLike<number>): Box {
	return {
		cols: [0, 1, 2].map((j) => [row[j * 3], row[j * 3 + 1], row[j * 3 + 2]]),
		centre: [row[9], row[10], row[11]],
	};
}

/** What a drag knows from its press. */
export interface DragStart {
	/** What is dragged, all of it in one box, as it was. */
	box: Box;
	/** What it turns about, and in a pivot drag what goes on the surface. */
	pivot: readonly number[];
	/** Where the pointer took hold of it. */
	grab: readonly number[];
	byPivot: boolean;
}

/**
 * Where the pointer's ray meets something to set the drag down on: the point,
 * the face's outward normal, and the frame of the part it is on, whose grid
 * a snap keeps to. `rest` false is a plane the ray met for want of a part:
 * what is dragged follows the pointer across it, not set down on it.
 */
export interface Surface {
	point: readonly number[];
	normal: readonly number[];
	/** The part's unit axes and centre: the grid's. */
	axes: readonly (readonly number[])[];
	origin: readonly number[];
	rest: boolean;
	/**
	 * What is dragged turns to lie flush on it: its edge nearest the normal
	 * brought square onto it (`alignTurn`), as Studio's drag aligns to a
	 * sloped face. A part's face; not Terrain's, whose normal wavers cell to cell.
	 */
	align?: boolean;
}

/** Two unit axes along a surface, square to its normal: the part's two that lie flattest along it. */
export function surfaceAxes(surface: Surface): [number[], number[]] {
	const n = surface.normal;
	const flat = [...surface.axes].sort((a, b) => Math.abs(dot(a, n)) - Math.abs(dot(b, n)));
	const u = unit(sub(flat[0], scale(n, dot(flat[0], n))));
	return [u, cross(n, u)];
}

/** `value` to the nearest whole `step` from `from`; as it is with no step. */
export function snapTo(value: number, from: number, step: number): number {
	if (!(step > 0)) return value;
	return from + Math.round((value - from) / step) * step;
}

/**
 * The move a drag makes with the pointer's ray meeting `surface`: `given`
 * (R and T so far) about the pivot, turned flush with a face that asks it
 * (`Surface.align`), then set down on the surface. Free, the
 * box's side nearest the surface goes against it, the point grabbed under the
 * pointer, and its edges keep to the surface's grid of `step` studs. By the
 * pivot, the pivot goes on the surface, keeping to that grid.
 */
export function dragMove(start: DragStart, given: Mat3, surface: Surface, step: number): Rigid {
	const P = start.pivot;
	const turn =
		surface.align && surface.rest
			? mul(
					alignTurn(
						start.box.cols.map((c) => apply(given, c)),
						surface.normal,
					),
					given,
				)
			: given;
	const about = (x: readonly number[]) => add(apply(turn, sub(x, P)), P);
	const cols = start.box.cols.map((c) => apply(turn, c));
	const centre = about(start.box.centre);
	const [u, v] = surfaceAxes(surface);
	let t: number[];
	if (start.byPivot) {
		let at = [...surface.point];
		for (const axis of [u, v]) {
			const now = dot(at, axis);
			at = add(at, scale(axis, snapTo(now, dot(surface.origin, axis), step) - now));
		}
		t = sub(at, P);
	} else {
		const n = surface.normal;
		const grab = sub(about(start.grab), centre);
		let c: number[];
		if (surface.rest) {
			const along = sub(grab, scale(n, dot(grab, n)));
			c = add(sub(surface.point, along), scale(n, reach(cols, n)));
		} else c = add(centre, sub(surface.point, about(start.grab)));
		// The box's near edge along each axis to the grid, so edges line up.
		for (const axis of [u, v]) {
			const edge = dot(c, axis) - reach(cols, axis);
			c = add(c, scale(axis, snapTo(edge, dot(surface.origin, axis), step) - edge));
		}
		t = sub(c, centre);
	}
	// Turned about P, then moved by t: x to turn x + (P - turn P + t).
	return { r: turn, t: add(sub(P, apply(turn, P)), t) };
}

/** Where `x` goes under `m`. */
export function moved(m: Rigid, x: readonly number[]): number[] {
	return add(apply(m.r, x), m.t);
}

/** The move that undoes `m`, a turn and a shift: each point back where `m` took it from. */
export function undone(m: Rigid): Rigid {
	const r = [m.r[0], m.r[3], m.r[6], m.r[1], m.r[4], m.r[7], m.r[2], m.r[5], m.r[8]];
	return { r, t: apply(r, m.t).map((v) => 0 - v) };
}

/** A scene row (or a pivot: a row-major 3x3, then a position) moved by `m`, in place. */
export function moveRow(row: { [i: number]: number }, m: Rigid, pivot = false): void {
	if (pivot) {
		const turned = mul(
			m.r,
			[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => row[i]),
		);
		turned.forEach((v, i) => {
			row[i] = v;
		});
		const at = moved(m, [row[9], row[10], row[11]]);
		for (let a = 0; a < 3; a++) row[9 + a] = at[a];
	} else rowMoved(row, 0, row, 0, m);
}

/**
 * The scene row at `f` of `from` moved by `m`, its twelve floats written at
 * `t` of `to`: each axis turned, the middle turned and moved, by `apply`'s and
 * `moved`'s own sums in their order. It makes nothing, as a drag moves
 * hundreds of rows on every frame.
 */
export function rowMoved(
	from: { [i: number]: number },
	f: number,
	to: { [i: number]: number },
	t: number,
	m: Rigid,
): void {
	const r = m.r;
	for (let j = 0; j < 12; j += 3) {
		const x = from[f + j];
		const y = from[f + j + 1];
		const z = from[f + j + 2];
		const ax = r[0] * x + r[1] * y + r[2] * z;
		const ay = r[3] * x + r[4] * y + r[5] * z;
		const az = r[6] * x + r[7] * y + r[8] * z;
		if (j < 9) {
			to[t + j] = ax;
			to[t + j + 1] = ay;
			to[t + j + 2] = az;
		} else {
			to[t + 9] = ax + m.t[0];
			to[t + 10] = ay + m.t[1];
			to[t + 11] = az + m.t[2];
		}
	}
}

/** The scene with the rows whose id `ids` holds moved by `m`; the rest as they were. */
export function sceneMoved(scene: PlaceScene, ids: ReadonlySet<number>, m: Rigid): PlaceScene {
	const each = (sets: PlaceScene["kinds"]) => {
		const out = { ...sets };
		for (const kind of SCENE_KINDS) {
			const { data, count } = sets[kind];
			const words = new Uint32Array(data.buffer, data.byteOffset, data.length);
			let copy: Float32Array | null = null;
			for (let i = 0; i < count; i++) {
				if (!ids.has(words[i * SCENE_STRIDE + 13])) continue;
				copy ??= data.slice();
				moveRow(copy.subarray(i * SCENE_STRIDE, (i + 1) * SCENE_STRIDE), m);
			}
			if (copy) out[kind] = { data: copy, count };
		}
		return out;
	};
	return { ...scene, kinds: each(scene.kinds), translucent: each(scene.translucent) };
}

/**
 * A scene whose dragged rows are moved again and again: the sets holding one
 * copied once, when the drag begins, and each dragged row's place in them.
 * `sceneMoved` copied every such set whole on each pointer move.
 */
export interface MovingScene {
	base: PlaceScene;
	kinds: PlaceScene["kinds"];
	translucent: PlaceScene["translucent"];
	/** For each set copied: the base's rows, the copy, and the dragged rows' first floats in both. */
	rows: { from: Float32Array; to: Float32Array; at: Uint32Array }[];
}

/** `scene` ready for its rows whose id `ids` holds to be moved: see `movedScene`. */
export function movingScene(scene: PlaceScene, ids: ReadonlySet<number>): MovingScene {
	const rows: MovingScene["rows"] = [];
	const each = (sets: PlaceScene["kinds"]) => {
		const out = { ...sets };
		for (const kind of SCENE_KINDS) {
			const { data, count } = sets[kind];
			const words = new Uint32Array(data.buffer, data.byteOffset, data.length);
			const at: number[] = [];
			for (let i = 0; i < count; i++)
				if (ids.has(words[i * SCENE_STRIDE + 13])) at.push(i * SCENE_STRIDE);
			if (at.length === 0) continue;
			const copy = data.slice();
			out[kind] = { data: copy, count };
			rows.push({ from: data, to: copy, at: Uint32Array.from(at) });
		}
		return out;
	};
	return { base: scene, kinds: each(scene.kinds), translucent: each(scene.translucent), rows };
}

/**
 * The scene with its dragged rows moved by `m` from where they were, as
 * `sceneMoved` gives it. Its sets are the same arrays each time, written
 * again: the scene it gave before is this one too.
 */
export function movedScene(moving: MovingScene, m: Rigid): PlaceScene {
	for (const { from, to, at } of moving.rows)
		for (let k = 0; k < at.length; k++) rowMoved(from, at[k], to, at[k], m);
	return { ...moving.base, kinds: moving.kinds, translucent: moving.translucent };
}

/** Whether a move moves nothing. */
export function still(m: Rigid): boolean {
	return (
		m.r.every((v, i) => Math.abs(v - IDENTITY[i]) < 1e-9) && m.t.every((v) => Math.abs(v) < 1e-6)
	);
}
