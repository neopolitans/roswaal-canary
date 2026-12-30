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
	/** How long the ruler is, or the arm's two are. */
	long: number;
	high: number;
	/** How many times as large as at first the right angle is, or the protractor. */
	big: number;
}
const [LONG, HIGH] = [14, 10];
export const POSES: Readonly<Record<DraftKind, Pose>> = {
	arm: pose(-6, -4),
	ruler: pose(-7, -1),
	square: pose(-4, -3),
	protractor: { ...pose(0, -2), ray: Math.PI / 3 },
	compass: { ...pose(0, 0), a: Math.PI / 9 },
};
function pose(x: number, y: number): Pose {
	return { x, y, a: 0, ray: 0, r: 4, slim: false, long: LONG, high: HIGH, big: 1 };
}

/** How wide the arm's rulers are, and the ruler. */
export const ARM = { wide: 1.4 };
export const RULER = { wide: 1.5 };
/** The shortest and the longest a ruler is pulled to. */
export const LENGTHS = { least: 4, most: 80 };
export const ROUND = { r: 5, hand: 7.6 };
export const squareSides = ({ slim, big }: Pose): At =>
	slim ? [12 * big, 12 * big * Math.tan(Math.PI / 6)] : [9 * big, 9 * big];
/** How far the protractor's rim is from its middle, and the end of its hand. */
export const rimOf = ({ big }: Pose): { r: number; hand: number } => ({
	r: ROUND.r * big,
	hand: ROUND.r * big + ROUND.hand - ROUND.r,
});
/** How large the right angle and the protractor are pulled at most, and at least. */
const BIG = { least: 0.34, most: 6 };

const TURN = Math.PI * 2;
export const DEGREE = Math.PI / 180;

export function outOf(t: Pose, [x, y]: At): At {
	const [c, s] = [Math.cos(t.a), Math.sin(t.a)];
	return [t.x + x * c - y * s, t.y + x * s + y * c];
}
export function into(t: Pose, [u, v]: At): At {
	const [c, s, x, y] = [Math.cos(t.a), Math.sin(t.a), u - t.x, v - t.y];
	return [x * c + y * s, -x * s + y * c];
}
const far = (a: At, b: At): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** An angle from 0 to a whole turn. */
export const whole = (a: number): number => ((a % TURN) + TURN) % TURN;

/** What a pencil runs along: from `lo` to `hi` along `d` from `o`, in the tool's own measure; or round its middle. */
export type Edge = { o: At; d: At; lo: number; hi: number } | { round: number };
export function edges(kind: DraftKind, t: Pose): Edge[] {
	const line = (o: At, d: At, lo: number, hi: number): Edge => ({ o, d, lo, hi });
	switch (kind) {
		case "arm":
			return [line([0, 0], [1, 0], 0, t.long), line([0, 0], [0, 1], 0, t.high)];
		case "ruler":
			return [line([0, 0], [1, 0], 0, t.long), line([0, RULER.wide], [1, 0], 0, t.long)];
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
		case "protractor": {
			const { r, hand } = rimOf(t);
			return [
				line([0, 0], [1, 0], -r, r),
				line([0, 0], [Math.cos(t.ray), Math.sin(t.ray)], 0, hand - 0.6),
				{ round: r },
			];
		}
		default:
			return [];
	}
}

/** The corners of the opening in the right angle. */
export function insideOf(t: Pose): readonly [At, At, At] {
	const [a, b] = squareSides(t);
	const [w, l] = [frameOf(t), Math.hypot(a, b)];
	return [
		[w, w],
		[a - (w * a) / b - (w * l) / b, w],
		[w, b - (w * b) / a - (w * l) / a],
	];
}
const frameOf = ({ big }: Pose): number => 1.5 * Math.min(1, big);
const sides = (corners: readonly At[]): Edge[] =>
	corners.map((o, i) => {
		const to = corners[(i + 1) % corners.length];
		const l = far(o, to);
		return { o, d: [(to[0] - o[0]) / l, (to[1] - o[1]) / l], lo: 0, hi: l };
	});

/** The top of the compass, and where its pencil stands. */
export function hinge(t: Pose): At {
	const h = Math.max(2.4, 5.5 - t.r * 0.28);
	const [c, s] = [Math.cos(t.a), Math.sin(t.a)];
	return [t.x + (c * t.r) / 2 - s * h, t.y + (s * t.r) / 2 + c * h];
}
export const foot = (t: Pose): At => [t.x + Math.cos(t.a) * t.r, t.y + Math.sin(t.a) * t.r];
/** The round end one turns it by, in its own measure, and how large that is. */
export function knob(kind: DraftKind, t: Pose): { at: At; r: number } | null {
	if (kind === "arm") return { at: [-1.75, -1.75], r: 1.6 };
	if (kind === "ruler") return { at: [t.long - 0.9, RULER.wide / 2], r: 0.62 };
	if (kind === "square") return { at: [squareSides(t)[0] * 0.68, 0.75], r: 0.55 };
	return kind === "protractor" ? { at: [1.1 - rimOf(t).r, 0.75], r: 0.55 } : null;
}

/**
 * What one takes hold of it by, in its own measure: a grip to move it by, near
 * its corner and never on it; its round end, to turn it by; and one past the
 * end of each ruler, to pull it longer.
 */
export function grips(kind: DraftKind, t: Pose): { hold: Hold; at: At }[] {
	const turn = knob(kind, t);
	const own: { hold: Hold; at: At }[] = turn ? [{ hold: "turn", at: turn.at }] : [];
	switch (kind) {
		case "arm":
			own.push({ hold: "move", at: [1, -ARM.wide / 2] });
			own.push({ hold: "long", at: [t.long + 0.7, -ARM.wide / 2] });
			own.push({ hold: "high", at: [-ARM.wide / 2, t.high + 0.7] });
			break;
		case "ruler":
			own.push({ hold: "move", at: [1, RULER.wide / 2] });
			own.push({ hold: "long", at: [t.long + 0.7, RULER.wide / 2] });
			break;
		case "square":
			own.push({ hold: "move", at: [frameOf(t) / 2, frameOf(t) / 2] });
			own.push({ hold: "big", at: [squareSides(t)[0] + 0.8, 0] });
			break;
		case "protractor": {
			const { r, hand } = rimOf(t);
			own.push({ hold: "move", at: [r - 1.1, 0.75] });
			own.push({ hold: "ray", at: [Math.cos(t.ray) * hand, Math.sin(t.ray) * hand] });
			own.push({ hold: "big", at: [r + 0.8, 0] });
			break;
		}
		default:
			own.push({ hold: "move", at: [0, -1.1] });
			own.push({ hold: "open", at: [t.r + 1.1, 0] });
	}
	own.push({ hold: "tilt", at: TILTS[kind] });
	return own;
}
/** Where one takes hold of it to lean its sheet, clear of all else. */
const TILTS: Readonly<Record<DraftKind, At>> = {
	arm: [-4.2, -1.75],
	ruler: [-0.9, RULER.wide / 2],
	square: [-0.8, -0.8],
	protractor: [0, -1],
	compass: [-1.5, -1.1],
};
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
		case "arm":
			return (
				(x > -ARM.wide && x < t.long && y < 0 && y > -ARM.wide) ||
				(y > -ARM.wide && y < t.high && x < 0 && x > -ARM.wide)
			);
		case "ruler":
			return x > 0 && x < t.long && y > 0 && y < RULER.wide;
		case "square": {
			const [a, b] = squareSides(t);
			if (!(x > 0 && y > 0 && x / a + y / b < 1)) return false;
			const [o, u, v] = insideOf(t);
			return !(x > o[0] && y > o[1] && (x - o[0]) / (u[0] - o[0]) + (y - o[1]) / (v[1] - o[1]) < 1);
		}
		default:
			return kind === "protractor" && y > 0 && Math.hypot(x, y) < rimOf(t).r;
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
export const stepOf = (v: number, snap: boolean): number => (snap ? Math.round(v * 2) / 2 : v);
export const turnOf = (a: number, snap: boolean): number => {
	const by = (snap ? 15 : 1) * DEGREE;
	return Math.round(a / by) * by;
};

/** The edge within `reach` of a place, and how far along it that is; null for none. */
export const edgeAt = (
	kind: DraftKind,
	t: Pose,
	at: At,
	reach: number,
): { edge: Edge; s: number } | null => edgesAt(kind, t, at, reach)[0] ?? null;

/** All the edges within `reach` of it, the nearest first. */
function edgesAt(
	kind: DraftKind,
	t: Pose,
	at: At,
	reach: number,
): { edge: Edge; s: number; off: number }[] {
	const [x, y] = into(t, at);
	const near: { edge: Edge; s: number; off: number }[] = [];
	for (const edge of edges(kind, t)) {
		let [s, off] = [0, 0];
		if ("round" in edge) {
			s = Math.atan2(y, x);
			if (s < -0.03) continue;
			off = Math.abs(Math.hypot(x, y) - edge.round);
		} else {
			const { o, d, lo, hi } = edge;
			s = Math.max(lo, Math.min(hi, (x - o[0]) * d[0] + (y - o[1]) * d[1]));
			off = Math.hypot(x - o[0] - d[0] * s, y - o[1] - d[1] * s);
		}
		if (off < reach) near.push({ edge, s, off });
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
	let least = reach;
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
		if (off < Math.min(reach, 0.3) && by < least) [best, least] = [own, by];
	}
	return best;
}

export type Hold = "move" | "turn" | "ray" | "open" | "long" | "high" | "big" | "tilt";
/** The grip nearest to a place, near enough to be meant. */
export function gripAt(kind: DraftKind, t: Pose, at: At, reach: number): Hold | null {
	const own = into(t, at);
	// The compass's pencil is the pencil's, whatever is beside it.
	if (kind === "compass" && far(at, foot(t)) < reach) return null;
	let best: Hold | null = null;
	let least = reach;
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
		if (far(at, h) < Math.max(0.8, reach * 1.6)) return "move";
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
	if (round && far(own, round.at) < Math.max(round.r, reach * 0.9)) return "turn";
	// Close to an edge it is the pencil's.
	return !edgeAt(kind, t, at, reach * 0.6) && inside(kind, t, own) ? "move" : null;
}

/** `t` once its piece `hold`, taken at `from` as it lay in `was`, is at `at`. Near a mark it is laid on that, within `reach`; `snap` says whether it goes by halves and by 15 degrees. */
export function dragged(
	was: Pose,
	hold: Hold,
	from: At,
	at: At,
	snap: boolean,
	to: { kind: DraftKind; marks: Marks; reach: number } | null = null,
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
			const met = to && turnedTo(to.kind, { ...was, a }, to.marks, to.reach);
			return { ...was, a: whole(met ?? turnOf(a, snap)) };
		}
		case "ray": {
			const a = y < 0 ? (x < 0 ? Math.PI : 0) : Math.atan2(y, x);
			return { ...was, ray: Math.max(0, Math.min(Math.PI, turnOf(a, snap))) };
		}
		case "long":
		case "high": {
			const [now, off] = hold === "long" ? [x, into(was, from)[0]] : [y, into(was, from)[1]];
			const long = stepOf(was[hold] + now - off, true);
			return { ...was, [hold]: Math.max(LENGTHS.least, Math.min(LENGTHS.most, long)) };
		}
		case "big": {
			const by = far(at, [was.x, was.y]) / Math.max(0.1, far(from, [was.x, was.y]));
			// So many halves of a measure along its foot.
			const side = to?.kind === "protractor" ? ROUND.r : squareSides({ ...was, big: 1 })[0];
			const big = stepOf(was.big * by * side, snap) / side;
			return { ...was, big: Math.max(BIG.least, Math.min(BIG.most, big)) };
		}
		case "tilt":
			return was;
		default: {
			// The pencil goes where the hand does, or onto a mark there.
			const pencil = foot(was);
			const p: At = [pencil[0] + at[0] - from[0], pencil[1] + at[1] - from[1]];
			const met = to && markAt(to.marks, p, to.reach);
			const [dx, dy] = met ? [met[0] - was.x, met[1] - was.y] : [p[0] - was.x, p[1] - was.y];
			const r = Math.hypot(dx, dy);
			return {
				...was,
				a: whole(Math.atan2(dy, dx)),
				r: Math.max(0.5, Math.min(60, met ? r : stepOf(r, snap))),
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
			if (off < least && !("round" in edge) && s > edge.lo && s < edge.hi)
				by(outOf(t, [edge.o[0] + edge.d[0] * s, edge.o[1] + edge.d[1] * s]), one, off);
	return best;
}
/** The angle at which an edge that goes out from its corner is through a mark, near the one it has. */
function turnedTo(kind: DraftKind, t: Pose, marks: Marks, reach: number): number | null {
	const ways = kind === "arm" || kind === "square" ? [0, Math.PI / 2] : [0];
	let best: number | null = null;
	let least = reach * 0.6;
	for (const one of marks) {
		const [x, y] = into(t, one);
		const off = Math.hypot(x, y);
		if (off < 1) continue;
		for (const way of ways) {
			const by = Math.atan2(y, x) - way;
			const turn = by - Math.round(by / TURN) * TURN;
			if (Math.abs(turn) * off < least) [best, least] = [t.a + turn, Math.abs(turn) * off];
		}
	}
	return best;
}

/** A line begun at `at`: along the edge near it, or round the compass; null where neither is. On a mark that is there it begins on that. */
export function runFrom(
	kind: DraftKind,
	t: Pose,
	at: At,
	reach: number,
	snap: boolean,
	marks: Marks = NONE,
): Run | null {
	if (kind === "compass") {
		if (pieceAt(kind, t, at, reach) !== "draw") return null;
		const last = Math.atan2(at[1] - t.y, at[0] - t.x);
		return { edge: { round: t.r }, t: { ...t }, from: 0, to: 0, last, sum: 0 };
	}
	const near = edgesAt(kind, t, at, reach).map(({ edge, s }) => ({
		edge,
		s: markOn(edge, t, s, marks, reach) ?? ("round" in edge ? turnOf(s, snap) : stepOf(s, snap)),
	}));
	if (near.length === 0) return null;
	const [{ edge, s }] = near;
	const run: Run = { edge, t: { ...t }, from: s, to: s, last: 0, sum: 0 };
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
): Run {
	const { edge, t } = run;
	if (kind === "compass") {
		const a = Math.atan2(at[1] - t.y, at[0] - t.x);
		const by = a - run.last;
		const sum = Math.max(-TURN, Math.min(TURN, run.sum + by - Math.round(by / TURN) * TURN));
		return { ...run, last: a, sum, to: turnOf(sum, snap) };
	}
	const [x, y] = into(t, at);
	if (run.or) {
		const own = into(t, startOf(run));
		const [dx, dy] = [x - own[0], y - own[1]];
		if (Math.hypot(dx, dy) < (run.reach ?? 0)) return run;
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
			{ ...one, edge: best.edge, from: best.s, to: best.s },
			at,
			snap,
			marks,
			reach,
		);
	}
	if ("round" in edge) {
		const a = y < 0 ? (x < 0 ? Math.PI : 0) : Math.atan2(y, x);
		return { ...run, to: markOn(edge, t, a, marks, reach) ?? turnOf(a, snap) };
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
	const { edge, from, to } = run;
	if ("round" in edge) {
		const swept = `${Math.round(Math.abs(to - from) / DEGREE)}°`;
		return kind === "compass" ? `${number(edge.round * size)} studs round · ${swept}` : swept;
	}
	const long = Math.abs(to - from);
	const at = degrees(run.t.a + Math.atan2(edge.d[1], edge.d[0])) % 180;
	return `${number(long * size)} studs${long > 0 ? ` · ${at}°` : ""}`;
}
/** And of a tool as it is moved: how it is turned, or open. */
export function holdSaid(hold: Hold, t: Pose, size: number): string {
	if (hold === "open") return `${number(t.r * size)} studs`;
	if (hold === "long" || hold === "high") return `${number(t[hold] * size)} studs`;
	return hold === "ray" ? `${degrees(t.ray)}°` : hold === "turn" ? `${degrees(t.a)}°` : "";
}

/** What a measure may be, in studs, or ten or a tenth of it: each says plain numbers on a ruler. */
const SIZES = [1, 2, 2.5, 4, 5, 10];
/** The next smaller measure, or larger. */
export function sizeBy(size: number, by: 1 | -1): number {
	const ten = 10 ** Math.floor(Math.log10(size) + 1e-9);
	const all = [...SIZES.map((one) => (one * ten) / 10), ...SIZES.map((one) => one * ten)];
	const own =
		by > 0 ? all.find((one) => one > size * 1.01) : all.filter((one) => one < size * 0.99).at(-1);
	return Math.max(0.01, Math.min(1000, own ?? size));
}
/** A tool where it is, on a sheet of another measure: its rulers as long as they were in studs, as far as they may be. */
export function rescaled(t: Pose, was: number, now: number): Pose {
	const by = was / now;
	const long = (v: number) =>
		Math.max(LENGTHS.least, Math.min(LENGTHS.most, Math.round(v * by * 2) / 2));
	return {
		...t,
		...{ x: t.x * by, y: t.y * by, long: long(t.long), high: long(t.high) },
		...{ r: Math.max(0.5, Math.min(60, t.r * by)) },
		big: Math.max(BIG.least, Math.min(BIG.most, t.big * by)),
	};
}
/** Studs to a measure, so that a tool is about half as large as `high`, the studs the view is high there. */
export function sizeFor(high: number): number {
	const want = Math.max(1e-3, high / 25);
	const ten = 10 ** Math.floor(Math.log10(want));
	const off = (one: number) => Math.abs(Math.log(one / (want / ten)));
	return ten * SIZES.reduce((best, one) => (off(one) < off(best) ? one : best));
}
