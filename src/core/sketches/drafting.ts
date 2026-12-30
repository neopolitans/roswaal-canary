/**
 * The tools of a drafting desk: an arm of two rulers on a turning head, a
 * ruler, a right angle, a protractor and a compass. One lies on a sheet, and a
 * line begun near its edge runs true along it; begun anywhere else it is the
 * hand's own.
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
}
export const POSES: Readonly<Record<DraftKind, Pose>> = {
	arm: pose(-6, -4),
	ruler: pose(-7, -1),
	square: pose(-4, -3),
	protractor: { ...pose(0, -2), ray: Math.PI / 3 },
	compass: { ...pose(0, 0), a: Math.PI / 9 },
};
function pose(x: number, y: number): Pose {
	return { x, y, a: 0, ray: 0, r: 4, slim: false };
}

/** How long the arm's rulers are, and the ruler, and how wide. */
export const ARM = { long: 14, high: 10, wide: 1.4 };
export const RULER = { long: 14, wide: 1.5 };
export const ROUND = { r: 5, hand: 7.6 };
export const squareSides = ({ slim }: Pose): At =>
	slim ? [12, 12 * Math.tan(Math.PI / 6)] : [9, 9];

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
			return [line([0, 0], [1, 0], 0, ARM.long), line([0, 0], [0, 1], 0, ARM.high)];
		case "ruler":
			return [line([0, 0], [1, 0], 0, RULER.long), line([0, RULER.wide], [1, 0], 0, RULER.long)];
		case "square": {
			const [a, b] = squareSides(t);
			const l = Math.hypot(a, b);
			return [
				line([0, 0], [1, 0], 0, a),
				line([0, 0], [0, 1], 0, b),
				line([a, 0], [-a / l, b / l], 0, l),
			];
		}
		case "protractor":
			return [
				line([0, 0], [1, 0], -ROUND.r, ROUND.r),
				line([0, 0], [Math.cos(t.ray), Math.sin(t.ray)], 0, ROUND.hand - 0.6),
				{ round: ROUND.r },
			];
		default:
			return [];
	}
}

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
	if (kind === "ruler") return { at: [RULER.long - 0.9, RULER.wide / 2], r: 0.62 };
	if (kind === "square") return { at: [squareSides(t)[0] * 0.68, 0.75], r: 0.55 };
	return kind === "protractor" ? { at: [-3.9, 0.75], r: 0.55 } : null;
}

function inside(kind: DraftKind, t: Pose, [x, y]: At): boolean {
	switch (kind) {
		case "arm":
			return (
				(x > -ARM.wide && x < ARM.long && y < 0 && y > -ARM.wide) ||
				(y > -ARM.wide && y < ARM.high && x < 0 && x > -ARM.wide)
			);
		case "ruler":
			return x > 0 && x < RULER.long && y > 0 && y < RULER.wide;
		case "square": {
			const [a, b] = squareSides(t);
			return x > 0 && y > 0 && x / a + y / b < 1;
		}
		default:
			return kind === "protractor" && y > 0 && Math.hypot(x, y) < ROUND.r;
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
}

/** What a snap has to say: every half of a measure, and every 15 degrees; without, any place and every whole degree. */
export const stepOf = (v: number, snap: boolean): number => (snap ? Math.round(v * 2) / 2 : v);
export const turnOf = (a: number, snap: boolean): number => {
	const by = (snap ? 15 : 1) * DEGREE;
	return Math.round(a / by) * by;
};

/** The edge within `reach` of a place, and how far along it that is; null for none. */
export function edgeAt(
	kind: DraftKind,
	t: Pose,
	at: At,
	reach: number,
): { edge: Edge; s: number } | null {
	const [x, y] = into(t, at);
	let best: { edge: Edge; s: number; off: number } | null = null;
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
		if (off < reach && (!best || off < best.off - 0.02)) best = { edge, s, off };
	}
	return best;
}

export type Hold = "move" | "turn" | "ray" | "open";
/** What of the tool is at a place: a piece to take hold of, "draw" for the compass's pencil, or null for none of it. */
export function pieceAt(kind: DraftKind, t: Pose, at: At, reach: number): Hold | "draw" | null {
	if (kind === "compass") {
		const [h, f, needle] = [hinge(t), foot(t), [t.x, t.y] as At];
		if (far(at, f) < reach * 1.5) return "draw";
		if (far(at, h) < Math.max(0.8, reach * 1.6)) return "open";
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
	const hand: At = [Math.cos(t.ray) * ROUND.hand, Math.sin(t.ray) * ROUND.hand];
	if (kind === "protractor" && far(own, hand) < Math.max(0.6, reach)) return "ray";
	// Close to an edge it is the pencil's.
	return !edgeAt(kind, t, at, reach * 0.6) && inside(kind, t, own) ? "move" : null;
}

/** `t` once its piece `hold`, taken at `from` as it lay in `was`, is at `at`. */
export function dragged(was: Pose, hold: Hold, from: At, at: At, snap: boolean): Pose {
	const angle = (p: At) => Math.atan2(p[1] - was.y, p[0] - was.x);
	if (hold === "move")
		return {
			...was,
			x: stepOf(was.x + at[0] - from[0], snap),
			y: stepOf(was.y + at[1] - from[1], snap),
		};
	if (hold === "turn") return { ...was, a: whole(turnOf(was.a + angle(at) - angle(from), snap)) };
	const [x, y] = into(was, at);
	if (hold === "ray") {
		const a = y < 0 ? (x < 0 ? Math.PI : 0) : Math.atan2(y, x);
		return { ...was, ray: Math.max(0, Math.min(Math.PI, turnOf(a, snap))) };
	}
	return { ...was, r: Math.max(0.5, Math.min(12, stepOf(x * 2, snap))) };
}

/** A line begun at `at`: along the edge near it, or round the compass; null where neither is. */
export function runFrom(
	kind: DraftKind,
	t: Pose,
	at: At,
	reach: number,
	snap: boolean,
): Run | null {
	if (kind === "compass") {
		if (pieceAt(kind, t, at, reach) !== "draw") return null;
		const last = Math.atan2(at[1] - t.y, at[0] - t.x);
		return { edge: { round: t.r }, t: { ...t }, from: 0, to: 0, last, sum: 0 };
	}
	const near = edgeAt(kind, t, at, reach);
	if (!near) return null;
	const s = "round" in near.edge ? turnOf(near.s, snap) : stepOf(near.s, snap);
	return { edge: near.edge, t: { ...t }, from: s, to: s, last: 0, sum: 0 };
}
/** The same with the hand at `at` now. */
export function runTo(kind: DraftKind, run: Run, at: At, snap: boolean): Run {
	const { edge, t } = run;
	if (kind === "compass") {
		const a = Math.atan2(at[1] - t.y, at[0] - t.x);
		const by = a - run.last;
		const sum = Math.max(-TURN, Math.min(TURN, run.sum + by - Math.round(by / TURN) * TURN));
		return { ...run, last: a, sum, to: turnOf(sum, snap) };
	}
	const [x, y] = into(t, at);
	if ("round" in edge) {
		const a = y < 0 ? (x < 0 ? Math.PI : 0) : Math.atan2(y, x);
		return { ...run, to: turnOf(a, snap) };
	}
	const { o, d, lo, hi } = edge;
	const s = (x - o[0]) * d[0] + (y - o[1]) * d[1];
	return { ...run, to: Math.max(lo, Math.min(hi, stepOf(s, snap))) };
}
/** Its places on the sheet, from where it was begun: close enough together that a curve is one. */
export function runPlaces({ edge, t, from, to }: Run): At[] {
	const round = "round" in edge;
	const many = Math.max(8, round ? Math.ceil(Math.abs(to - from) / (3 * DEGREE)) : 8);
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
	return hold === "ray" ? `${degrees(t.ray)}°` : hold === "turn" ? `${degrees(t.a)}°` : "";
}

/** What a measure may be, in studs, or ten or a tenth of it: each says plain numbers on a ruler. */
const SIZES = [1, 2, 2.5, 4, 5, 10];
/** Studs to a measure, so that a tool is about half as large as `high`, the studs the view is high there. */
export function sizeFor(high: number): number {
	const want = Math.max(1e-3, high / 25);
	const ten = 10 ** Math.floor(Math.log10(want));
	const off = (one: number) => Math.abs(Math.log(one / (want / ten)));
	return ten * SIZES.reduce((best, one) => (off(one) < off(best) ? one : best));
}
