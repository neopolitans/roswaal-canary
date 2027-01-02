/**
 * The tools of a drafting desk: an arm of two rulers on a turning head, a
 * ruler, a right angle, a protractor and a compass. One lies on a sheet, and a
 * line begun near its edge runs true along it; begun anywhere else it is the
 * hand's own. Each has grips to move, to turn and to lengthen it by, and is
 * drawn to the places that are on the sheet already (`Marks`): the ends and
 * corners of lines.
 *
 * All of it is in the sheet's own measure, from its middle, to the right and
 * up. Nothing here knows of a page, a camera or a hand.
 */

export type DraftKind = "arm" | "ruler" | "square" | "protractor" | "compass";
export const DRAFT_KINDS: readonly DraftKind[] = [
	"arm",
	"ruler",
	"square",
	"protractor",
	"compass",
];
/** A place on the sheet. */
export type At = readonly [number, number];

/** Where a tool lies, and how it is set. */
export interface Pose {
	x: number;
	y: number;
	/** How far it is turned, in radians, as all angles here. */
	a: number;
	/** The protractor's hand, from its base. */
	ray: number;
	/** How far the compass is open. */
	r: number;
	/** The right angle with two sides alike, or the one of 30 and 60 degrees. */
	slim: boolean;
	/** The angle from the arm's first ruler to its second, all the way round. */
	swing: number;
	/** The protractor all the way round, and not half of it. */
	full: boolean;
	/** How long the ruler is, or the arm's two are. */
	long: number;
	high: number;
	/** How many times as large as at first it is, its marks and all: its own measure is so many of the sheet's. */
	big: number;
}
const [LONG, HIGH] = [14, 10];
export const POSES: Readonly<Record<DraftKind, Pose>> = {
	arm: pose(-6, -2.5),
	ruler: pose(-7, -1),
	square: pose(-4, -3),
	protractor: { ...pose(0, -2), ray: Math.PI / 3 },
	compass: { ...pose(0, 0), a: Math.PI / 9 },
};
function pose(x: number, y: number): Pose {
	const own = { swing: Math.PI / 2, full: false, slim: false };
	return { x, y, a: 0, ray: 0, r: 4, ...own, long: LONG, high: HIGH, big: 1 };
}

/** How wide the arm's rulers are, and the ruler. */
export const ARM = { wide: 1.4 };
export const RULER = { wide: 1.5 };
/** The arm's second ruler: the way it goes from the corner, and the way out to its outer side. */
export function secondOf({ swing }: Pose): { along: At; out: At } {
	const [c, s] = [Math.cos(swing), Math.sin(swing)];
	// To the last digit where it is square.
	const [x, y] = [Math.abs(c) < 1e-12 ? 0 : c, Math.abs(s) < 1e-12 ? 0 : s];
	return { along: [x, y], out: [-y || 0, x] };
}
/** A place of the second ruler: so far along it, and so far out. */
export function onSecond(t: Pose, s: number, off: number): At {
	const { along, out } = secondOf(t);
	return [along[0] * s + out[0] * off, along[1] * s + out[1] * off];
}
/** The shortest and the longest a ruler is pulled to. */
export const LENGTHS = { least: 4, most: 80 };
export const ROUND = { r: 5, hand: 7.6 };
/** The opening in the protractor: an arc from one angle to its other side, and the straight between its ends. */
export const OPENING = {
	...{ r: ROUND.r * 0.52, from: 0.5 },
	...{ x: Math.cos(0.5) * ROUND.r * 0.52, y: Math.sin(0.5) * ROUND.r * 0.52 },
};
export const squareSides = ({ slim }: Pose): At =>
	slim ? [12, 12 * Math.tan(Math.PI / 6)] : [9, 9];
/** How much larger than at first a tool is pulled at most, and how much smaller. */
const BIG = { least: 0.04, most: 60 };

const TURN = Math.PI * 2;
export const DEGREE = Math.PI / 180;

export function outOf(t: Pose, [x, y]: At): At {
	const [c, s] = [Math.cos(t.a), Math.sin(t.a)];
	return [t.x + (x * c - y * s) * t.big, t.y + (x * s + y * c) * t.big];
}
export function into(t: Pose, [u, v]: At): At {
	const [c, s, x, y] = [Math.cos(t.a), Math.sin(t.a), u - t.x, v - t.y];
	return [(x * c + y * s) / t.big, (-x * s + y * c) / t.big];
}
const far = (a: At, b: At): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** An angle from 0 to a whole turn. */
export const whole = (a: number): number => ((a % TURN) + TURN) % TURN;

/** What a pencil runs along: from `lo` to `hi` along `d` from `o`, in the tool's own measure; or round its middle. */
export type Edge =
	| { o: At; d: At; lo: number; hi: number }
	/** From one angle to another; without them, all round. */
	| { round: number; lo?: number; hi?: number };
export function edges(kind: DraftKind, t: Pose): Edge[] {
	const line = (o: At, d: At, lo: number, hi: number): Edge => ({ o, d, lo, hi });
	switch (kind) {
		case "arm":
			return [line([0, 0], [1, 0], 0, t.long), line([0, 0], secondOf(t).along, 0, t.high)];
		case "ruler":
			return [
				line([0, 0], [1, 0], 0, t.long),
				line([0, RULER.wide], [1, 0], 0, t.long),
				line([0, 0], [0, 1], 0, RULER.wide),
				line([t.long, 0], [0, 1], 0, RULER.wide),
			];
		case "square": {
			const [a, b] = squareSides(t);
			const l = Math.hypot(a, b);
			return [
				line([0, 0], [1, 0], 0, a),
				line([0, 0], [0, 1], 0, b),
				line([a, 0], [-a / l, b / l], 0, l),
				// And inside it, where there is a triangle to draw in too.
				...sides(insideOf(t)),
			];
		}
		case "protractor":
			if (t.full)
				return [
					line([0, 0], [Math.cos(t.ray), Math.sin(t.ray)], 0, ROUND.hand - 0.6),
					{ round: ROUND.r },
					{ round: OPENING.r },
				];
			return [
				line([0, 0], [1, 0], -ROUND.r, ROUND.r),
				line([0, 0], [Math.cos(t.ray), Math.sin(t.ray)], 0, ROUND.hand - 0.6),
				{ round: ROUND.r, lo: 0, hi: Math.PI },
				// And its opening.
				{ round: OPENING.r, lo: OPENING.from, hi: Math.PI - OPENING.from },
				line([-OPENING.x, OPENING.y], [1, 0], 0, OPENING.x * 2),
			];
		default:
			return [];
	}
}

/** The corners of the opening in the right angle. */
export function insideOf(t: Pose): readonly [At, At, At] {
	const [a, b] = squareSides(t);
	const [w, l] = [FRAME, Math.hypot(a, b)];
	return [
		[w, w],
		[a - (w * a) / b - (w * l) / b, w],
		[w, b - (w * b) / a - (w * l) / a],
	];
}
const FRAME = 1.5;
const sides = (corners: readonly At[]): Edge[] =>
	corners.map((o, i) => {
		const to = corners[(i + 1) % corners.length];
		const l = far(o, to);
		return { o, d: [(to[0] - o[0]) / l, (to[1] - o[1]) / l], lo: 0, hi: l };
	});

/** The top of the compass, and where its pencil stands. */
export function hinge(t: Pose): At {
	const h = Math.max(2.4, 5.5 - t.r * 0.28);
	return outOf(t, [t.r / 2, h]);
}
export const foot = (t: Pose): At => outOf(t, [t.r, 0]);
/** How far its round head is from the arm's corner. */
const HEAD = 1.75 * Math.SQRT2;
/** The round end one turns it by, in its own measure, and how large that is. */
export function knob(kind: DraftKind, t: Pose): { at: At; r: number } | null {
	if (kind === "arm") {
		// Out of the corner, midway between its rulers.
		const a = t.swing / 2 + Math.PI;
		// Where there is little room between their backs it is further out, and lies on neither.
		const half = Math.max(0.05, Math.PI - t.swing / 2);
		const clear = t.swing > Math.PI ? Math.min(7, (ARM.wide + 1.1) / Math.sin(half)) : 0;
		const off = Math.max(HEAD, clear);
		return { at: [Math.cos(a) * off, Math.sin(a) * off], r: 1.6 };
	}
	if (kind === "ruler") return { at: [t.long - 0.9, RULER.wide / 2], r: 0.62 };
	if (kind === "square") return { at: [squareSides(t)[0] * 0.68, 0.75], r: 0.55 };
	if (kind !== "protractor") return null;
	// Clear of its numbers.
	return { at: t.full ? [-3.1, 0.83] : [1.1 - ROUND.r, 0.75], r: 0.55 };
}

/**
 * What one takes hold of it by, in its own measure: a grip to move it by, near
 * its corner and never on it; its round end, to turn it by; one past the end
 * of each ruler, to pull it longer. Where it is in the place, and how large, is
 * for the handles (`draftHandles.ts`).
 */
export function grips(kind: DraftKind, t: Pose): { hold: Hold; at: At }[] {
	const turn = knob(kind, t);
	const own: { hold: Hold; at: At }[] = turn ? [{ hold: "turn", at: turn.at }] : [];
	switch (kind) {
		case "arm":
			own.push({ hold: "move", at: [1, -ARM.wide / 2] });
			own.push({ hold: "long", at: [t.long + 0.7, -ARM.wide / 2] });
			own.push({ hold: "high", at: onSecond(t, t.high + 0.7, ARM.wide / 2) });
			own.push({ hold: "swingA", at: [t.long - 0.9, -ARM.wide / 2] });
			own.push({ hold: "swingB", at: onSecond(t, t.high - 0.9, ARM.wide / 2) });
			break;
		case "ruler":
			own.push({ hold: "move", at: [1, RULER.wide / 2] });
			own.push({ hold: "long", at: [t.long + 0.7, RULER.wide / 2] });
			break;
		case "square":
			own.push({ hold: "move", at: [FRAME / 2, FRAME / 2] });
			break;
		case "protractor":
			own.push({ hold: "move", at: [ROUND.r - 1.1, 0.75] });
			own.push({ hold: "ray", at: [Math.cos(t.ray) * ROUND.hand, Math.sin(t.ray) * ROUND.hand] });
			break;
		default:
			own.push({ hold: "move", at: [0, -1.1] });
			own.push({ hold: "open", at: [t.r + 1.1, 0] });
	}
	return own;
}
/** The places of it that are laid on a mark: its corners and ends, or its needle. */
export function keysOf(kind: DraftKind, t: Pose): At[] {
	const [a, b] = squareSides(t);
	if (kind === "ruler")
		return [
			[0, 0],
			[t.long, 0],
			[0, RULER.wide],
			[t.long, RULER.wide],
		];
	if (kind === "square") return [[0, 0], [a, 0], [0, b], ...insideOf(t)];
	return [[0, 0]];
}

function inside(kind: DraftKind, t: Pose, [x, y]: At): boolean {
	switch (kind) {
		case "arm": {
			const { along, out } = secondOf(t);
			const [s, off] = [x * along[0] + y * along[1], x * out[0] + y * out[1]];
			return (
				(x > 0 && x < t.long && y < 0 && y > -ARM.wide) ||
				(s > 0 && s < t.high && off > 0 && off < ARM.wide) ||
				// Round their corner.
				(Math.hypot(x, y) < ARM.wide && y < 0 && s < 0)
			);
		}
		case "ruler":
			return x > 0 && x < t.long && y > 0 && y < RULER.wide;
		case "square": {
			const [a, b] = squareSides(t);
			if (!(x > 0 && y > 0 && x / a + y / b < 1)) return false;
			const [o, u, v] = insideOf(t);
			return !(x > o[0] && y > o[1] && (x - o[0]) / (u[0] - o[0]) + (y - o[1]) / (v[1] - o[1]) < 1);
		}
		default:
			return (
				kind === "protractor" &&
				(t.full || y > 0) &&
				Math.hypot(x, y) < ROUND.r &&
				!((t.full || y > OPENING.y) && Math.hypot(x, y) < OPENING.r)
			);
	}
}

/** A line under way along an edge, or round the compass: from where to where, along it or in radians. */
export interface Run {
	edge: Edge;
	/** The tool as it lay when the line was begun. */
	t: Pose;
	from: number;
	to: number;
	/** The hand's own angle last, for one that goes round and round. */
	last: number;
	sum: number;
	/** Begun where edges meet: which it is, the way the hand goes says. */
	or?: { edge: Edge; s: number }[];
	/** How far the hand goes before that is said. */
	reach?: number;
}
/** The places already on the sheet that a tool, or a line along it, is drawn to. */
export type Marks = readonly At[];
const NONE: Marks = [];

/** What a snap has to say: every half of a measure, and every 15 degrees; without, any place and every whole degree. */
export const stepOf = (v: number, snap: boolean | number): number =>
	snap ? Math.round(v * 2) / 2 : v;
export const turnOf = (a: number, snap: boolean | number): number => {
	const by = (typeof snap === "number" ? snap || 1 : snap ? 15 : 1) * DEGREE;
	return Math.round(a / by) * by;
};

/** The nearest to `a` that is so many degrees on from nothing, be it 7.5 of them; 0, any tenth of one. */
export const curveOf = (a: number, by: number): number => {
	const step = (by > 0 ? by : 0.1) * DEGREE;
	return Math.round(a / step) * step;
};
/** A curve by steps of more than this may still begin at each of these. */
const CURVE_BEGINS = 15;

/** The edge within `reach` of a place, and how far along it that is; null for none. */
export const edgeAt = (
	kind: DraftKind,
	t: Pose,
	at: At,
	reach: number,
): { edge: Edge; s: number } | null => edgesAt(kind, t, at, reach)[0] ?? null;

/** One that goes all the way round, and round again. */
export const isAround = (edge: Edge): boolean => "round" in edge && edge.lo === undefined;
/** The angle at which a place is nearest to a round edge. */
export function angleOn({ lo, hi }: { lo?: number; hi?: number }, x: number, y: number): number {
	const a = Math.atan2(y, x);
	if (lo === undefined || hi === undefined) return a;
	// Below it, it is nearest to the end on that side.
	return Math.max(lo, Math.min(hi, a < -Math.PI / 2 ? a + TURN : a));
}
/** All the edges within `reach` of it, the nearest first. */
function edgesAt(
	kind: DraftKind,
	t: Pose,
	at: At,
	reach: number,
): { edge: Edge; s: number; off: number }[] {
	const [x, y] = into(t, at);
	const within = reach / t.big;
	const near: { edge: Edge; s: number; off: number }[] = [];
	for (const edge of edges(kind, t)) {
		let [s, off] = [0, 0];
		if ("round" in edge) {
			s = angleOn(edge, x, y);
			off = Math.hypot(x - Math.cos(s) * edge.round, y - Math.sin(s) * edge.round);
		} else {
			const { o, d, lo, hi } = edge;
			s = Math.max(lo, Math.min(hi, (x - o[0]) * d[0] + (y - o[1]) * d[1]));
			off = Math.hypot(x - o[0] - d[0] * s, y - o[1] - d[1] * s);
		}
		if (off < within) near.push({ edge, s, off });
	}
	// Of two as near, the one that is named first.
	return near.sort((a, b) => (Math.abs(a.off - b.off) < 0.02 ? 0 : a.off - b.off));
}
/** The mark nearest to a place, within `reach` of it. */
export function markAt(marks: Marks, at: At, reach: number): At | null {
	let best: At | null = null;
	let least = reach;
	for (const one of marks) {
		const off = far(one, at);
		if (off < least) [best, least] = [one, off];
	}
	return best;
}
/** How far along an edge the mark is that lies on it, near `s`; null for none. */
function markOn(edge: Edge, t: Pose, s: number, marks: Marks, reach: number): number | null {
	let best: number | null = null;
	const within = reach / t.big;
	let least = within;
	for (const one of marks) {
		const [x, y] = into(t, one);
		let [own, off, by] = [0, 0, 0];
		if ("round" in edge) {
			own = Math.atan2(y, x);
			off = Math.abs(Math.hypot(x, y) - edge.round);
			by = Math.abs(own - s) * edge.round;
		} else {
			const { o, d, lo, hi } = edge;
			own = (x - o[0]) * d[0] + (y - o[1]) * d[1];
			off = Math.abs((x - o[0]) * d[1] - (y - o[1]) * d[0]);
			by = own < lo - 0.01 || own > hi + 0.01 ? Number.POSITIVE_INFINITY : Math.abs(own - s);
		}
		if (off < Math.min(within, 0.3) && by < least) [best, least] = [own, by];
	}
	return best;
}

export type Hold = "move" | "turn" | "ray" | "open" | "long" | "high" | "swingA" | "swingB";
/** The grip nearest to a place, near enough to be meant. */
export function gripAt(kind: DraftKind, t: Pose, at: At, reach: number): Hold | null {
	const own = into(t, at);
	// The compass's pencil is the pencil's, whatever is beside it.
	if (kind === "compass" && far(at, foot(t)) < reach) return null;
	let best: Hold | null = null;
	let least = reach / t.big;
	for (const { hold, at: there } of grips(kind, t)) {
		const off = far(own, there);
		if (off < least) [best, least] = [hold, off];
	}
	return best;
}
/** What of the tool is at a place: a piece to take hold of, "draw" for the compass's pencil, or null for none of it. */
export function pieceAt(kind: DraftKind, t: Pose, at: At, reach: number): Hold | "draw" | null {
	const grip = gripAt(kind, t, at, reach);
	if (grip) return grip;
	if (kind === "compass") {
		const [h, f, needle] = [hinge(t), foot(t), [t.x, t.y] as At];
		if (far(at, f) < reach * 1.5) return "draw";
		// By its top, as one holds a compass.
		if (far(at, h) < Math.max(0.8 * t.big, reach * 1.6)) return "move";
		if (far(at, needle) < reach * 1.5) return "move";
		const leg = (a: At, b: At): number => {
			const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
			const s = ((at[0] - a[0]) * dx + (at[1] - a[1]) * dy) / (dx * dx + dy * dy);
			const k = Math.max(0, Math.min(1, s));
			return far(at, [a[0] + dx * k, a[1] + dy * k]);
		};
		return Math.min(leg(needle, h), leg(h, f)) < reach * 0.7 ? "move" : null;
	}
	const own = into(t, at);
	const round = knob(kind, t);
	if (round && far(own, round.at) < Math.max(round.r, (reach / t.big) * 0.9)) return "turn";
	// Close to an edge it is the pencil's.
	return !edgeAt(kind, t, at, reach * 0.6) && inside(kind, t, own) ? "move" : null;
}

/**
 * The arm's rulers are square to each other, or open as far as one straight
 * line, and what is between: closer they lie over each other, and past
 * straight it is the same angle from the other side (May, 31 Dec 2026).
 */
export const SWING = { least: Math.PI / 2, most: Math.PI };
/** `a` within that; from outside it, the end that is nearer. */
export function swingOf(a: number): number {
	const middle = (SWING.least + SWING.most) / 2;
	const off = a - middle;
	const near = middle + off - Math.round(off / TURN) * TURN;
	return Math.max(SWING.least, Math.min(SWING.most, near));
}

/** `t` once its piece `hold`, taken at `from` as it lay in `was`, is at `at`. Near a mark it is laid on that, within `reach`; `snap` says whether it goes by halves and by 15 degrees. */
export function dragged(
	was: Pose,
	hold: Hold,
	from: At,
	at: At,
	/** By steps, or any at all; for a turn, by so many degrees. */
	snap: boolean | number,
	to: {
		kind: DraftKind;
		marks: Marks;
		reach: number;
		size?: number;
		/** The compass's arm goes round by so many degrees; without, as the hand does. */
		curve?: number;
	} | null = null,
): Pose {
	const angle = (p: At) => Math.atan2(p[1] - was.y, p[0] - was.x);
	const [x, y] = into(was, at);
	switch (hold) {
		case "move": {
			const own = { ...was, x: was.x + at[0] - from[0], y: was.y + at[1] - from[1] };
			const met = to && laidOn(to.kind, own, to.marks, to.reach);
			return met ?? { ...own, x: stepOf(own.x, snap), y: stepOf(own.y, snap) };
		}
		case "turn": {
			const a = was.a + angle(at) - angle(from);
			// By steps it is steps alone: with a mark between two of them it went to and fro.
			const met = !snap && to && turnedTo(to.kind, { ...was, a }, to.marks, to.reach);
			return { ...was, a: whole(typeof met === "number" ? met : turnOf(a, snap)) };
		}
		case "ray": {
			if (was.full) return { ...was, ray: whole(turnOf(Math.atan2(y, x), snap)) };
			const a = y < 0 ? (x < 0 ? Math.PI : 0) : Math.atan2(y, x);
			return { ...was, ray: Math.max(0, Math.min(Math.PI, turnOf(a, snap))) };
		}
		// One ruler goes round the corner, and the other stays where it is.
		case "swingA":
		case "swingB": {
			const by = angle(at) - angle(from);
			const turn = by - Math.round(by / TURN) * TURN;
			const second = was.a + was.swing;
			const to = hold === "swingB" ? was.swing + turn : was.swing - turn;
			const swing = swingOf(turnOf(swingOf(to), snap));
			return hold === "swingB" ? { ...was, swing } : { ...was, swing, a: whole(second - swing) };
		}
		case "long":
		case "high": {
			const { along } = secondOf(was);
			const far = ([u, v]: At) => (hold === "long" ? u : u * along[0] + v * along[1]);
			const [now, off] = [far([x, y]), far(into(was, from))];
			const long = stepOf(was[hold] + now - off, true);
			return { ...was, [hold]: Math.max(LENGTHS.least, Math.min(LENGTHS.most, long)) };
		}
		default: {
			// The pencil goes where the hand does, or onto a mark there.
			const pencil = foot(was);
			const p: At = [pencil[0] + at[0] - from[0], pencil[1] + at[1] - from[1]];
			const met = to && markAt(to.marks, p, to.reach);
			const [dx, dy] = met ? [met[0] - was.x, met[1] - was.y] : [p[0] - was.x, p[1] - was.y];
			const r = Math.hypot(dx, dy);
			const a = Math.atan2(dy, dx);
			return {
				...was,
				a: whole(met || to?.curve === undefined ? a : curveOf(a, to.curve)),
				r: Math.max(0.5, Math.min(60, met ? r / was.big : stepOf(r / was.big, snap))),
			};
		}
	}
}
/** `t` laid with a corner or an end of it on a mark, else with an edge through one; null where none is near. */
function laidOn(kind: DraftKind, t: Pose, marks: Marks, reach: number): Pose | null {
	let best: Pose | null = null;
	let least = reach;
	const by = (from: At, to: At, off: number) => {
		best = { ...t, x: t.x + to[0] - from[0], y: t.y + to[1] - from[1] };
		least = off;
	};
	for (const key of keysOf(kind, t)) {
		const own = outOf(t, key);
		for (const one of marks) {
			const off = far(own, one);
			if (off < least) by(own, one, off);
		}
	}
	if (best) return best;
	least = reach * 0.6;
	for (const one of marks)
		for (const { edge, s, off } of edgesAt(kind, t, one, least))
			if (off * t.big < least && !("round" in edge) && s > edge.lo && s < edge.hi)
				by(outOf(t, [edge.o[0] + edge.d[0] * s, edge.o[1] + edge.d[1] * s]), one, off * t.big);
	return best;
}
/** No mark turns a tool by more than this: a leap is not what a hand did. */
const NEAR_TURN = 2 * DEGREE;
/** The angle at which an edge that goes out from its corner is through a mark, near the one it has. */
function turnedTo(kind: DraftKind, t: Pose, marks: Marks, reach: number): number | null {
	const ways = kind === "arm" ? [0, t.swing] : kind === "square" ? [0, Math.PI / 2] : [0];
	let best: number | null = null;
	let least = (reach / t.big) * 0.6;
	for (const one of marks) {
		const [x, y] = into(t, one);
		const off = Math.hypot(x, y);
		if (off < 1) continue;
		for (const way of ways) {
			const by = Math.atan2(y, x) - way;
			const turn = by - Math.round(by / TURN) * TURN;
			if (Math.abs(turn) < NEAR_TURN && Math.abs(turn) * off < least)
				[best, least] = [t.a + turn, Math.abs(turn) * off];
		}
	}
	return best;
}

/** Where on a round edge a line begins near `s`. */
const begunAt = (s: number, snap: boolean, curve?: number): number =>
	curve === undefined ? turnOf(s, snap) : curveOf(s, Math.min(curve, CURVE_BEGINS));

/** A line begun at `at`: along the edge near it, or round the compass; null where neither is. On a mark that is there it begins on that. */
export function runFrom(
	kind: DraftKind,
	t: Pose,
	at: At,
	reach: number,
	snap: boolean,
	marks: Marks = NONE,
	/** A curve goes by so many degrees: see `curveOf`. Without, as `snap` has it for a turn. */
	curve?: number,
): Run | null {
	if (kind === "compass") {
		if (pieceAt(kind, t, at, reach) !== "draw") return null;
		const last = Math.atan2(at[1] - t.y, at[0] - t.x);
		return { edge: { round: t.r }, t: { ...t }, from: 0, to: 0, last, sum: 0 };
	}
	const near = edgesAt(kind, t, at, reach).map(({ edge, s }) => ({
		edge,
		s:
			markOn(edge, t, s, marks, reach) ??
			("round" in edge ? begunAt(s, snap, curve) : stepOf(s, snap)),
	}));
	if (near.length === 0) return null;
	const [{ edge, s }] = near;
	// Round and round is counted by the hand's own angle.
	const run: Run = { edge, t: { ...t }, from: s, to: s, last: t.a + s, sum: s };
	return near.length > 1 ? { ...run, or: near, reach } : run;
}
/** Where on the sheet it begins. */
export const startOf = (run: Run): At => runPlaces({ ...run, to: run.from })[0];
/** The same with the hand at `at` now. */
export function runTo(
	kind: DraftKind,
	run: Run,
	at: At,
	snap: boolean,
	marks: Marks = NONE,
	reach = 0,
	curve?: number,
): Run {
	const { edge, t } = run;
	// From where it was begun: it is what it sweeps that is so many degrees.
	const swept = (a: number): number =>
		curve === undefined ? turnOf(a, snap) : run.from + curveOf(a - run.from, curve);
	if (!run.or && isAround(edge)) {
		const a = Math.atan2(at[1] - t.y, at[0] - t.x);
		const by = a - run.last;
		const all = run.sum + by - Math.round(by / TURN) * TURN;
		const sum = Math.max(run.from - TURN, Math.min(run.from + TURN, all));
		return { ...run, last: a, sum, to: swept(sum) };
	}
	const [x, y] = into(t, at);
	if (run.or) {
		const own = into(t, startOf(run));
		const [dx, dy] = [x - own[0], y - own[1]];
		if (Math.hypot(dx, dy) < (run.reach ?? 0) / t.big) return run;
		// The one that goes the way the hand went.
		const along = ({ edge: one, s }: { edge: Edge; s: number }): number => {
			const d: At = "round" in one ? [-Math.sin(s), Math.cos(s)] : one.d;
			const go = dx * d[0] + dy * d[1];
			const shut = !("round" in one) && (go > 0 ? s >= one.hi - 0.01 : s <= one.lo + 0.01);
			return shut ? 0 : Math.abs(go);
		};
		const [best] = [...run.or].sort((a, b) => along(b) - along(a));
		const { or: _, ...one } = run;
		return runTo(
			kind,
			{ ...one, edge: best.edge, from: best.s, to: best.s, last: t.a + best.s, sum: best.s },
			at,
			snap,
			marks,
			reach,
			curve,
		);
	}
	if ("round" in edge) {
		const a = angleOn(edge, x, y);
		const to = markOn(edge, t, a, marks, reach) ?? swept(a);
		return { ...run, to: Math.max(edge.lo ?? to, Math.min(edge.hi ?? to, to)) };
	}
	const { o, d, lo, hi } = edge;
	const s = (x - o[0]) * d[0] + (y - o[1]) * d[1];
	// By halves from where it was begun: it is its length that is whole.
	const to = markOn(edge, t, s, marks, reach) ?? run.from + stepOf(s - run.from, snap);
	return { ...run, to: Math.max(lo, Math.min(hi, to)) };
}
/** Its places on the sheet, from where it was begun: close enough together that a curve is one. */
export function runPlaces({ edge, t, from, to }: Run, least = 8): At[] {
	const round = "round" in edge;
	const many = Math.max(least, round ? Math.ceil(Math.abs(to - from) / (3 * DEGREE)) : 8);
	return Array.from({ length: many + 1 }, (_, i): At => {
		const s = from + ((to - from) * i) / many;
		return round
			? outOf(t, [Math.cos(s) * edge.round, Math.sin(s) * edge.round])
			: outOf(t, [edge.o[0] + edge.d[0] * s, edge.o[1] + edge.d[1] * s]);
	});
}

const number = (v: number): string => (Math.round(v * 100) / 100).toLocaleString("en-GB");
const degrees = (a: number): number => Math.round(whole(a) / DEGREE) % 360;
/** What is said of a line as it is drawn. `size`: studs to a measure of the sheet. */
export function runSaid(kind: DraftKind, run: Run, size: number): string {
	const { edge, from, to, t } = run;
	const own = size * t.big;
	if ("round" in edge) {
		const swept = `${(Math.round((Math.abs(to - from) / DEGREE) * 10) / 10).toLocaleString("en-GB")}°`;
		return kind === "compass" ? `${number(edge.round * own)} studs round · ${swept}` : swept;
	}
	const long = Math.abs(to - from);
	const at = degrees(run.t.a + Math.atan2(edge.d[1], edge.d[0])) % 180;
	return `${number(long * own)} studs${long > 0 ? ` · ${at}°` : ""}`;
}
/** And of a tool as it is moved: how it is turned, or open. */
export function holdSaid(hold: Hold | "big", t: Pose, size: number): string {
	const own = size * t.big;
	if (hold === "open") return `${number(t.r * own)} studs`;
	if (hold === "long" || hold === "high") return `${number(t[hold] * own)} studs`;
	if (hold === "big") return `${number(own)} studs a mark`;
	if (hold === "swingA" || hold === "swingB") return `${Math.round(t.swing / DEGREE)}° between`;
	return hold === "ray" ? `${degrees(t.ray)}°` : hold === "turn" ? `${degrees(t.a)}°` : "";
}

/** What a measure may be, in studs, or ten or a tenth of it: each says plain numbers on a ruler. */
const SIZES = [1, 2, 2.5, 4, 5, 10];
/** All there are to choose from, studs, from a tenth to a thousand. */
export const PLAIN_SIZES: readonly number[] = [0.1, 1, 10, 100].flatMap((ten) =>
	SIZES.slice(0, -1).map((one) => Math.round(one * ten * 1000) / 1000),
);
/** The next smaller measure, or larger. */
export function sizeBy(size: number, by: 1 | -1): number {
	const ten = 10 ** Math.floor(Math.log10(size) + 1e-9);
	const all = [...SIZES.map((one) => (one * ten) / 10), ...SIZES.map((one) => one * ten)];
	const own =
		by > 0 ? all.find((one) => one > size * 1.01) : all.filter((one) => one < size * 0.99).at(-1);
	return Math.max(0.01, Math.min(1000, own ?? size));
}
/** The finer steps a tool grows by: its marks say plain numbers at each. */
const GROWS = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
/** How large a tool may be that is pulled to `big`, on a sheet of `size` studs a measure. */
export function bigOf(big: number, size: number, snap: boolean): number {
	const own = Math.max(BIG.least, Math.min(BIG.most, big));
	if (!snap) return own;
	const studs = own * size;
	const ten = 10 ** Math.floor(Math.log10(studs));
	const off = (one: number) => Math.abs(Math.log((one * ten) / studs));
	return (ten * GROWS.reduce((best, one) => (off(one) < off(best) ? one : best))) / size;
}
/** A tool with finer marks, or coarser: its rulers and its circle as long as they were, as far as they may be. */
export const remarked = (t: Pose, size: number, by: 1 | -1): Pose =>
	markedAs(t, size, sizeBy(size * t.big, by));
/** The same with a mark of `to` studs. */
export function markedAs(t: Pose, size: number, to: number): Pose {
	const big = Math.max(BIG.least, Math.min(BIG.most, to / size));
	const times = t.big / big;
	const long = (v: number) =>
		Math.max(LENGTHS.least, Math.min(LENGTHS.most, Math.round(v * times * 2) / 2));
	return {
		...t,
		...{ big, long: long(t.long), high: long(t.high) },
		r: Math.max(0.5, Math.min(60, t.r * times)),
	};
}

/** A piece of the sheet: its left, its foot, its right and its top. */
export type Room = readonly [number, number, number, number];
/** The room a tool takes on its sheet with all its grips. The arm's is two strips: there is a desk between its rulers. */
export function roomOf(kind: DraftKind, t: Pose): Room[] {
	const [a, b] = squareSides(t);
	const own: Record<DraftKind, readonly Room[]> = {
		arm: [
			[-5, -4, t.long + 1.4, 0.2],
			boundsOf([-2.5, t.high + 1.4].flatMap((s) => [-0.2, 1.7].map((off) => onSecond(t, s, off)))),
		],
		ruler: [[-1.6, -1.4, t.long + 1.4, 2.8]],
		square: [[-1.6, -1.5, a + 0.4, b + 0.4]],
		protractor: [
			t.full
				? [-ROUND.r - 0.4, -ROUND.r - 0.4, ROUND.r + 0.4, ROUND.hand + 0.7]
				: [-ROUND.r - 0.4, -1.7, ROUND.r + 0.4, ROUND.hand + 0.7],
		],
		compass: [[-2.1, -3.2, t.r + 1.8, 6.4]],
	};
	return own[kind].map(([x0, y0, x1, y1]): Room => {
		const at = [
			[x0, y0],
			[x1, y0],
			[x1, y1],
			[x0, y1],
		].map(([x, y]) => outOf(t, [x, y]));
		return boundsOf(at);
	});
}
function boundsOf(at: readonly At[]): Room {
	const [us, vs] = [at.map(([u]) => u), at.map(([, v]) => v)];
	return [Math.min(...us), Math.min(...vs), Math.max(...us), Math.max(...vs)];
}
/** As large as at first where there is room, and else so many times as large. */
const LESS = [1, 0.75, 0.6, 0.45, 0.33];
/** And so many where it has to lie over another. */
const LEAST_LESS = 0.45;
/**
 * One put so that it lies on none that are there, and is all in `view`: where
 * it would be, or as near to that as there is room, and smaller where there is
 * not enough. With no such place it lies over them where that covers least.
 */
export function freePlace(
	kind: DraftKind,
	t: Pose,
	there: readonly Room[],
	view: Room | null,
	size = 1,
): Pose {
	const tried: At[] = [];
	for (let i = -20; i <= 20; i++) for (let j = -16; j <= 16; j++) tried.push([i, j]);
	// Beside sooner than over or under: a view is wider than it is high.
	const off = ([dx, dy]: At) => Math.hypot(dx, dy * 1.7);
	tried.sort((a, b) => off(a) - off(b));
	const find = (own: Pose, within: Room | null): Pose | null => {
		const rooms = roomOf(kind, own);
		const at = tried.find(([dx, dy]) =>
			rooms.every(
				([x0, y0, x1, y1]) =>
					there.every(
						([a0, b0, a1, b1]) => x0 + dx >= a1 || x1 + dx <= a0 || y0 + dy >= b1 || y1 + dy <= b0,
					) &&
					(!within ||
						(x0 + dx >= within[0] &&
							y0 + dy >= within[1] &&
							x1 + dx <= within[2] &&
							y1 + dy <= within[3])),
			),
		);
		return at ? { ...own, x: own.x + at[0], y: own.y + at[1] } : null;
	};
	// The first of them is as it always is.
	if (there.length === 0) return t;
	if (view)
		for (const less of LESS) {
			const own = find({ ...t, big: bigOf(t.big * less, size, true) }, view);
			if (own) return own;
		}
	if (!view) return find(t, null) ?? t;
	// Full as the desk is, it is in sight: where it covers least of what is there.
	const own = { ...t, big: bigOf(t.big * LEAST_LESS, size, true) };
	const rooms = roomOf(kind, own);
	const over = ([dx, dy]: At): number => {
		let sum = 0;
		for (const [x0, y0, x1, y1] of rooms) {
			const out = [view[0] - x0 - dx, view[1] - y0 - dy, x1 + dx - view[2], y1 + dy - view[3]];
			// Out of view is worse than over any other.
			for (const by of out) sum += Math.max(0, by) * 1000;
			for (const [a0, b0, a1, b1] of there) {
				const wide = Math.min(x1 + dx, a1) - Math.max(x0 + dx, a0);
				const high = Math.min(y1 + dy, b1) - Math.max(y0 + dy, b0);
				if (wide > 0 && high > 0) sum += wide * high;
			}
		}
		return sum;
	};
	let best = tried[0];
	let least = Number.POSITIVE_INFINITY;
	for (const at of tried) {
		const sum = over(at);
		if (sum < least - 1e-9) [best, least] = [at, sum];
	}
	return { ...own, x: own.x + best[0], y: own.y + best[1] };
}
/** Studs to a measure, so that a tool is about half as large as `high`, the studs the view is high there. */
export function sizeFor(high: number): number {
	const want = Math.max(1e-3, high / 25);
	const ten = 10 ** Math.floor(Math.log10(want));
	const off = (one: number) => Math.abs(Math.log(one / (want / ten)));
	return ten * SIZES.reduce((best, one) => (off(one) < off(best) ? one : best));
}
