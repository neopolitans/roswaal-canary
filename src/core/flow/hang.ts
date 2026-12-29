/**
 * What holds up what hangs: a mount seated on what is above, and a cord from
 * that. Each copy of a brush's tips may hang by a cord of its own, or the line
 * by its ends. Every cord goes from one thing to another: a copy with nothing
 * above it is strung to those beside it, and an end with nothing near it
 * hangs from what is above, or on a post.
 *
 * What was found is the recipe's (`Hung`), so that a shape made again
 * elsewhere is the same one; `above.ts` finds it, and this makes the pieces.
 */

import { hex } from "./along.js";
import { BALL, BLOCK, CYLINDER, type PieceWriter } from "./pieces.js";
import type { Grip, Hang, PathShape, Round, Vec } from "./recipe.js";
import type { TipCopy } from "./tips.js";

/** The shortest cord in a row, of how long they are to be: what is lower than the rest shortens it, down to this. */
export const LEAST_CORD = 0.25;

type V = readonly number[];
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const add = (a: V, b: V, by = 1): Vec => [
	a[0] + b[0] * by,
	a[1] + b[1] * by,
	a[2] + b[2] * by,
];
export const sub = (a: V, b: V): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: V, b: V): Vec => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0],
];
export const length = (a: V) => Math.sqrt(dot(a, a));
export const unit = (a: V): Vec => {
	const l = length(a) || 1;
	return [a[0] / l, a[1] / l, a[2] / l];
};
/** Any way square to `a`. */
const beside = (a: V): Vec => unit(cross(a, Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));

/** Whether each copy hangs by itself; else the line does, by its ends. */
export const hangsEach = ({ s }: Pick<PathShape, "s">): boolean =>
	!!s.hang && !!s.tips && (s.hang.by ?? "each") === "each";

/**
 * Whether what is upright in `s` may follow its line instead. Not steps, which
 * are level, nor what hangs on cords of its own: those go straight down.
 */
export const mayFollow = (s: PathShape["s"]): boolean =>
	!hangsEach({ s }) && !s.tips?.rise && [s, ...(s.also ?? [])].some(({ tips }) => tips?.upright);

/** What was found by `head`, by the nearest place that was looked from; null where nothing was. */
function near(
	head: Vec,
	tops: NonNullable<PathShape["hung"]>["tops"],
	up: Vec,
): (Grip & { under?: number }) | null {
	let least = Number.POSITIVE_INFINITY;
	let best: { p: Vec; n?: Vec; under?: number } | null = null;
	for (const one of tops ?? []) {
		const off = sub(one.p, head);
		const far = dot(off, off) - dot(off, up) ** 2;
		if (far >= least) continue;
		[least, best] = [far, one];
	}
	return best?.n ? { ...best, n: best.n } : null;
}

/** As upright as this what is beside a copy is a wall, which it hangs before. */
const WALL = 0.5;

/**
 * Finds what `copy`, whose top is at `head`, hangs from, and lowers it by as
 * much as its cord has to be longer; before a wall it hangs from an arm, where
 * the line is. `chance`: 0 to 1, how much of the difference there may be
 * between cords this one has.
 */
export function hangCopy(f: PathShape, copy: TipCopy, head: Vec, up: Vec, chance: number): void {
	const { long, vary = 0 } = f.s.hang as Hang;
	const grip = near(head, f.hung?.tops, up);
	const more = long * vary * chance;
	copy.hangs = { head };
	if (!grip) return;
	const { p, n, under = 0 } = grip;
	const steep = dot(up, n);
	const out = dot(sub(head, p), n);
	const wall = Math.abs(steep) < WALL;
	const top = wall ? add(head, n, -out) : add(head, up, -out / steep);
	// In a row their tops are on the line: only what is very low has one come down.
	const least = f.hung?.even === undefined ? long + more : Math.max(under, long * LEAST_CORD);
	const by = wall ? long + more : Math.max(more, least - dot(sub(top, head), up));
	copy.o = add(copy.o, up, -by);
	copy.hangs = {
		head: add(head, up, -by),
		top: { p: top, n },
		...(wall ? { arm: head } : {}),
	};
}

/** A copy with the stretch of the line it stands for. */
export type Hanging = Pick<TipCopy, "hangs"> & { way: readonly [number, number] };

const row = new Float64Array(15);
const ink = new Float64Array(3);
let to: PieceWriter;
function piece(p: V, x: V, y: V, size: V, c: string, kind: number): void {
	row.set(p);
	row.set(x, 3);
	row.set(y, 6);
	row.set(cross(x, y), 9);
	size.forEach((v, i) => {
		row[12 + i] = Math.max(0.05, v);
	});
	ink.set(hex(c));
	to.add(row, 0, ink, kind);
}
/** A round rod from `a` to `b`. */
function rod(a: V, b: V, thick: number, c: string): void {
	const way = sub(b, a);
	const long = length(way);
	if (long < 0.02) return;
	const x = unit(way);
	piece(add(a, way, 0.5), x, beside(x), [long, thick, thick], c, CYLINDER);
}
const ball = (p: V, across: number, c: string) =>
	piece(p, [1, 0, 0], [0, 1, 0], [across, across, across], c, BALL);
/** A round plate, its back `off` out from the face at `p`. */
const disc = ({ p, n }: Grip, off: number, thick: number, across: number, c: string) =>
	piece(add(p, n, off + thick / 2), n, beside(n), [thick, across, across], c, CYLINDER);

/** A cord laid round something, `high` along it. */
function band({ o, a, n, s, round }: Round, high: number, thick: number, c: string): void {
	const more = thick;
	if (round) piece(o, a, n, [high, s[0] + more, s[0] + more], c, CYLINDER);
	else piece(o, a, n, [high, s[0] + more, s[1] + more], c, BLOCK);
}

/** What is seated where something is held; `up`, for the hook that points down from a slope. */
function mount(hang: Hang, grip: Grip, up: V): void {
	const { size, thick, c, m } = hang;
	if (hang.mount === "knot" && grip.round) {
		band(grip.round, Math.max(thick * 1.8, size * 0.6), Math.max(0.05, thick), c);
		return;
	}
	if (hang.mount === "rose") {
		disc(grip, 0, size * 0.22, size, m);
		disc(grip, size * 0.22, size * 0.2, size * 0.6, m);
		return;
	}
	if (hang.mount === "bracket") {
		const { p, n } = grip;
		// Upright on a wall, and square to it above.
		const flat = sub(
			up,
			n.map((v) => v * dot(up, n)),
		);
		const y = length(flat) > 0.2 ? unit(flat) : beside(n);
		piece(add(p, n, size * 0.1), n, y, [size * 0.2, size * 1.3, size * 0.8], m, BLOCK);
		return;
	}
	disc(grip, 0, size * 0.16, size, m);
}

/** A thing at `e` held by `grip`. */
function hold(hang: Hang, grip: Grip, e: Vec, up: Vec): void {
	const { size, thick, c, m } = hang;
	const { p, by } = grip;
	const knot = Math.max(thick * 2.2, size * 0.4);
	if (by === "post") {
		const wide = Math.max(0.3, size * 0.8);
		rod(p, add(e, up, wide), wide, WOOD);
		disc(grip, 0, wide * 0.6, wide * 1.8, STONE);
		piece(e, up, beside(up), [knot, wide + thick, wide + thick], c, CYLINDER);
		return;
	}
	mount(hang, grip, up);
	if (by === "cord") {
		rod(p, e, thick, c);
		ball(e, knot, c);
		return;
	}
	const far = length(sub(e, p));
	/** On the face, and not in it. */
	const seated = (across: number) =>
		add(e, grip.n, Math.max(0, across / 2 - dot(sub(e, p), grip.n)));
	if (hang.mount === "knot") {
		if (far > knot / 2) rod(p, e, thick, c);
		ball(seated(knot), knot, c);
		return;
	}
	if (far > size * 0.16) rod(p, e, Math.max(thick, size * 0.25), m);
	const across = Math.max(knot, size * 0.45);
	ball(seated(across), across, m);
}
const WOOD = "#6b4a30";
const STONE = "#8d877c";

/** How much of a line belongs to what holds its end, for a rubber that touches that. */
const END = 0.02;

/** Where the ends of a line of copies are, as high as the first and the last hang. */
export function stringEnds(f: PathShape, copies: readonly Hanging[], up: Vec): [Vec, Vec] {
	const [a, b] = [f.pts[0].p, f.pts[f.pts.length - 1].p];
	const level = (p: Vec, one: Hanging | undefined) =>
		one?.hangs ? add(p, up, dot(sub(one.hangs.head, p), up)) : p;
	return [level(a, copies[0]), level(b, copies[copies.length - 1])];
}

/** The pieces that hold up `f`, whose copies as they hang are `copies`: after all its own. */
export function writeHung(
	f: PathShape,
	copies: readonly Hanging[],
	up: Vec,
	out: PieceWriter,
): void {
	const { hang } = f.s;
	if (!hang) return;
	to = out;
	out.cell = -1;
	const { way } = out;
	const at = ([a, b]: readonly [number, number]) => {
		way[0] = a;
		way[1] = b;
	};
	const { start, end, ties } = f.hung ?? {};
	if (hangsEach(f)) {
		const n = copies.length;
		for (const { hangs, way } of copies) {
			if (!hangs?.top) continue;
			at(way);
			const { top, arm, head } = hangs;
			const { size, m, c, thick } = hang;
			mount(hang, top, up);
			// An arm out from the wall, a little past the cord; or a hook that comes down out of its plate.
			if (arm) rod(top.p, add(arm, top.n, size * 0.2), Math.max(thick, size * 0.25), m);
			else if (hang.mount === "hook") rod(top.p, add(top.p, up, -size * 0.7), size * 0.25, m);
			rod(arm ?? top.p, add(head, up, -0.05), thick, c);
		}
		const string = (a: Vec, b: Vec) => rod(a, b, hang.thick, hang.c);
		const loop = !!f.closed && f.pts.length > 2;
		for (let i = 0; i < (loop ? n : n - 1); i++) {
			const [a, b] = [copies[i].hangs, copies[(i + 1) % n].hangs];
			if (!a || !b || (a.top && b.top)) continue;
			at(a.top ? copies[(i + 1) % n].way : copies[i].way);
			string(a.head, b.head);
		}
		const ends = stringEnds(f, copies, up);
		for (const [grip, e, one] of [
			[start, ends[0], copies[0]],
			[end, ends[1], copies[n - 1]],
		] as const) {
			if (!grip || !one?.hangs || one.hangs.top) continue;
			at(one.way);
			string(e, one.hangs.head);
			hold(hang, grip, e, up);
		}
		return;
	}
	at([0, END]);
	if (start) hold(hang, start, f.pts[0].p, up);
	at([1 - END, 1]);
	if (end) hold(hang, end, f.pts[f.pts.length - 1].p, up);
	for (const { e, at: share, ...grip } of ties ?? []) {
		at([Math.max(0, share - END / 2), Math.min(1, share + END / 2)]);
		hold(hang, grip, e, up);
	}
}
