/**
 * A wave as one smooth surface, and the net it is cut to: columns up its back,
 * over its lip and down its face, closer together where it bends. The surface
 * never goes by how finely it is cut, so that a wave of few pieces is the same
 * wave as one of many.
 */

import { clamp, type Line } from "../along.js";
import { between, cross, size, sub, unit, type V } from "./vec.js";

type P2 = readonly [ahead: number, high: number];
/**
 * A wave cut across, one stud high, as four curves end to end, each by its two
 * ends and what it sets out for and comes from: up the back to the crest, over
 * to the edge of the lip, back under it to the deepest of the hollow, and down
 * the face and out over the trough.
 */
type Section = readonly P2[];

/** One curve in two at `t`. */
function parted(c: readonly P2[], t: number): [P2[], P2[]] {
	const go = (a: P2, b: P2): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
	const [a, b, d] = [go(c[0], c[1]), go(c[1], c[2]), go(c[2], c[3])];
	const [e, f] = [go(a, b), go(b, d)];
	const m = go(e, f);
	return [
		[c[0], a, e, m],
		[m, f, d, c[3]],
	];
}
/** The front of one that only rolls is a single curve, in three so that it can turn into the others. */
const ROLLS: Section = (() => {
	const front: P2[] = [
		[0, 1],
		[0.62, 1],
		[0.78, 0],
		[1.8, 0],
	];
	const [first, rest] = parted(front, 0.23);
	const [second, third] = parted(rest, 0.35);
	return [[-2.7, 0], [-1.35, 0], [-0.8, 1], ...first, ...second.slice(1), ...third.slice(1)];
})();
// biome-ignore format: a curve a line
const REARS: Section = [
	[-2.6, 0], [-1.35, 0], [-0.72, 1], [0.02, 1],
	[0.18, 1], [0.34, 0.97], [0.44, 0.85],
	[0.32, 0.8], [0.2, 0.68], [0.2, 0.5],
	[0.2, 0.22], [0.62, 0], [1.6, 0],
];
// biome-ignore format: a curve a line
const CURLS: Section = [
	[-2.6, 0], [-1.25, 0], [-0.78, 1], [0, 1],
	[0.44, 1], [0.88, 0.9], [1.06, 0.5],
	[0.92, 0.8], [-0.1, 1.08], [-0.08, 0.45],
	[-0.03, 0.12], [0.4, 0], [1.45, 0],
];
// biome-ignore format: a curve a line
const FALLEN: Section = [
	[-2.6, 0], [-1.25, 0], [-0.78, 1], [0, 1],
	[0.48, 1], [1.12, 0.94], [1.44, 0.02],
	[1.3, 0.62], [-0.05, 1.1], [-0.08, 0.45],
	[-0.05, 0.1], [0.4, 0], [1.45, 0],
];
/** What was thrown has filled what was under it: its lip and its foot are one line on the water. */
// biome-ignore format: a curve a line
const LANDED: Section = [
	[-2.6, 0], [-1.25, 0], [-0.78, 1], [0, 1],
	[0.48, 1], [1, 0.75], [1.44, 0],
	[1.45, 0], [1.46, 0], [1.47, 0],
	[1.5, 0], [1.55, 0], [1.6, 0],
];
const SECTIONS = [ROLLS, REARS, CURLS, FALLEN, LANDED];
/** How far over a wave can go: 0 it rolls, 1 it rears up, 2 it curls over, 3 what it throws has come down, 4 nothing is hollow any more. */
export const FALLS = SECTIONS.length - 1;

/** And from where on its lip is shut on the water. */
const SHUT = 3.2;

/** What a wave is at `u`, 0 to 1 along its line. */
export interface Along {
	/** Of its full height. */
	rise: number;
	/** 0 to `FALLS`. */
	over: number;
	/** How far it is through, of what is usual for its height. */
	wide: number;
	/** How far its crest is ahead of where it usually is, of its height. */
	lean: number;
	/** How much further in its hollow goes than is usual, and how much thicker its lip is, of its height. */
	deep: number;
	lip: number;
}

export interface WaveLook {
	line: Line;
	closed: boolean;
	high: number;
	/** 1 breaks to the right of the way its line goes, seen from above. */
	side: 1 | -1;
	along: (u: number) => Along;
	/** How far its middle runs ahead of its ends, of its height. */
	bow: number;
	/** How far foam reaches in from the edge of its lip at `u`, above it and under it: of the way from there to the crest, and to the deepest of the hollow. */
	foam?: (u: number) => readonly [over: number, under: number];
	/** Where along it something begins or ends that has to stay there however few columns there are. */
	marks?: readonly number[];
}

/** How a net is cut: degrees between one piece and the next at most, and the longest a piece is, along the wave and with its flow, of its height. */
export interface Fine {
	turn: number;
	wide: number;
	long: number;
	/** The most columns. */
	most: number;
}

/** How far under the water all of it is, of its height: where it meets that is then a curve of its own. */
const SUNK = 0.0385;
/** And how far down it is cut. */
const LOW = 0.0092;

interface Cut {
	o: V;
	ahead: V;
	c: Float64Array;
	/** How high and how wide it is there, and how far ahead of its line. */
	high: number;
	wide: number;
	on: number;
}

export class WaveForm {
	private readonly cuts = new Map<number, Cut>();
	private readonly room = new Float64Array(9);

	constructor(readonly look: WaveLook) {}

	/** What it is cut across at `u`. */
	private cut(u: number): Cut {
		const had = this.cuts.get(u);
		if (had) return had;
		const { room } = this;
		const { line, high: H, side, bow, closed } = this.look;
		// Seen as wide as it is high: a corner of its line is a bend of the wave.
		const e = clamp((0.3 * H) / (line.length || 1), 0.004, 0.03);
		const on = (v: number) => (closed ? v : clamp(v, 0, 1));
		line.at(on(u), room, 0);
		line.at(on(u - e), room, 3);
		line.at(on(u + e), room, 6);
		const way = unit([room[6] - room[3], 0, room[8] - room[5]]);
		const { rise, over, wide, lean, deep, lip } = this.look.along(u);
		const v = clamp(over, 0, FALLS);
		const i = Math.min(FALLS - 1, Math.floor(v));
		const c = new Float64Array(26);
		for (let k = 0; k < 13; k++) {
			const [a, b] = [SECTIONS[i][k], SECTIONS[i + 1][k]];
			c[k * 2] = a[0] + (b[0] - a[0]) * (v - i);
			c[k * 2 + 1] = a[1] + (b[1] - a[1]) * (v - i);
		}
		// What only a wave that goes over has: a hollow, and a lip over it.
		const has = Math.min(1, v);
		for (const k of [8, 9, 10]) c[k * 2] -= deep * has;
		for (const k of [7, 8]) c[k * 2 + 1] -= lip * has;
		// It leans by what is high in it: its feet stay.
		for (let k = 0; k < 13; k++) c[k * 2] += lean * c[k * 2 + 1];
		const one: Cut = {
			o: [room[0], room[1], room[2]],
			ahead: [-way[2] * side, 0, way[0] * side],
			c,
			high: H * rise,
			// Its foot stays wide where it is low: it sinks into the water, and does not narrow to a point.
			wide: H * wide * (0.22 + 0.78 * rise),
			on: bow * H * (rise - 1),
		};
		this.cuts.set(u, one);
		return one;
	}

	/** The surface at `u`, and at `s` through it: 0 the foot of its back, 1 its crest, 2 the edge of its lip, 3 the deepest of its hollow, 4 its foot in front. */
	at(u: number, s: number): V {
		const { o, ahead, c, high, wide, on } = this.cut(u);
		const i = clamp(Math.floor(s), 0, 3);
		const t = clamp(s - i, 0, 1);
		const m = 1 - t;
		const [w0, w1, w2, w3] = [m * m * m, 3 * m * m * t, 3 * m * t * t, t * t * t];
		const k = i * 6;
		const x = (c[k] * w0 + c[k + 2] * w1 + c[k + 4] * w2 + c[k + 6] * w3) * wide + on;
		const y = c[k + 1] * w0 + c[k + 3] * w1 + c[k + 5] * w2 + c[k + 7] * w3;
		const H = this.look.high;
		return [o[0] + ahead[0] * x, o[1] + y * high * (1 + SUNK) - SUNK * H, o[2] + ahead[2] * x];
	}

	/** What is `x` ahead and `y` over its line at `u`, and how far that is of `p`. */
	from(u: number, x: number, y: number): V {
		const { o, ahead } = this.cut(u);
		return [o[0] + ahead[0] * x, o[1] + y, o[2] + ahead[2] * x];
	}
	flat(u: number, p: V): P2 {
		const { o, ahead } = this.cut(u);
		return [(p[0] - o[0]) * ahead[0] + (p[2] - o[2]) * ahead[2], p[1] - o[1]];
	}

	/** Its water at `u`: how high that is. */
	level(u: number): number {
		return this.cut(u).o[1];
	}
}

/** One column of a net: where along the wave it is, and of each of its rows which stretch it is in, how far through the wave, and where. */
export interface Column {
	u: number;
	s: number[];
	p: V[];
}
export interface WaveCut {
	columns: Column[];
	/** Which stretch what is after each row is in: with foam, 2 and 3 are that. */
	of: number[];
}

/** One column followed closely, in stretches that each begin and end on a row. */
interface Stretch {
	s: number[];
	/** How far it has bent by each, degrees and a little for its length; all of its bend, and how long it is. */
	far: number[];
	bent: number;
	long: number;
}
const STEPS = 24;

/** From where it comes out of the water at `u` to where it goes in. */
function stretches(f: WaveForm, u: number): Stretch[] {
	const { high: H, foam } = f.look;
	const low = f.level(u) - LOW * H;
	/** In from one end to where it is out of the water: a lip that dips into it on the way is none of that. */
	const edge = (end: number) => {
		let [a, b] = [1, end];
		for (let k = 0; k <= 40; k++) {
			const s = end + ((1 - end) * k) / 40;
			if (f.at(u, s)[1] > low) {
				a = s;
				break;
			}
			b = s;
		}
		for (let k = 0; k < 16; k++) {
			const m = (a + b) / 2;
			if (f.at(u, m)[1] > low) a = m;
			else b = m;
		}
		return a;
	};
	const s0 = edge(0);
	// Where its lip is on the water, that is what it ends with: what is behind it goes on to its foot all the same.
	const s4 = f.look.along(u).over > 2.2 ? Math.max(edge(4), 3.3) : edge(4);
	const lip = Math.min(2, 1 + (s4 - 1) / 2.3);
	const deep = Math.min(3, 1 + ((s4 - 1) * 2) / 2.3);
	// Foam ends on a row of its own, above the edge of its lip and under it: a curve like the others.
	const [over, under] = foam?.(u) ?? [0, 0];
	const ends = foam
		? [s0, 1, lip - (lip - 1) * over, lip, lip + (deep - lip) * under, deep, s4]
		: [s0, 1, lip, deep, s4];
	return ends.slice(1).map((to, i) => {
		const s = Array.from({ length: STEPS + 1 }, (_, k) => ends[i] + ((to - ends[i]) * k) / STEPS);
		const far = [0];
		let bent = 0;
		let long = 0;
		let was: V | null = null;
		let p = f.at(u, s[0]);
		for (let k = 1; k <= STEPS; k++) {
			const next = f.at(u, s[k]);
			const step = sub(next, p);
			const turns = was ? between(was, step) : 0;
			bent += turns;
			long += size(step);
			far.push(far[k - 1] + turns + (size(step) * 39) / H + 1e-6);
			was = step;
			p = next;
		}
		return { s, far, bent, long };
	});
}

/** `far[k]` first past `want`, and how far between that and the one before. */
function where(far: readonly number[], want: number): [number, number] {
	let k = 0;
	while (k < far.length - 2 && far[k + 1] < want) k++;
	return [k, clamp((want - far[k]) / (far[k + 1] - far[k] || 1), 0, 1)];
}

/** Along a wave, how closely its bends are looked for, and where through it. */
const LOOKS = [0.35, 0.65, 0.9, 1.15, 1.6, 2.15, 2.4, 2.75, 3.3];

/** Where its columns stand: closer where the surface turns from one to the next. */
function places(f: WaveForm, { turn, wide, most }: Fine): number[] {
	const { line, closed, high: H, along } = f.look;
	const n = 72;
	/** It begins and ends where its crest goes under. */
	const out = (from: number, way: number) => {
		if (closed) return from;
		const isOut = (u: number) => f.at(u, 1)[1] > f.level(u) - LOW * 0.85 * H;
		if (isOut(from)) return from;
		let a = from;
		let b = from;
		while (!isOut(b) && Math.abs(b - from) < 1) {
			a = b;
			b += way / 64;
		}
		for (let k = 0; k < 12; k++) {
			const m = (a + b) / 2;
			if (isOut(m)) b = m;
			else a = m;
		}
		return clamp(b, 0, 1);
	};
	const [u0, u1] = [out(0, 1), out(1, -1)];
	if (u1 - u0 < 1e-3) return [];
	const at = (k: number) => u0 + ((u1 - u0) * k) / n;
	const e = 0.4 / n;
	const ways = (u: number) => {
		const [a, b] = closed ? [u - e, u + e] : [Math.max(0, u - e), Math.min(1, u + e)];
		const all = LOOKS.map((s) =>
			unit(cross(sub(f.at(b, s), f.at(a, s)), sub(f.at(u, s + 0.02), f.at(u, s - 0.02)))),
		);
		const line = (s: number) => sub(f.at(b, s), f.at(a, s));
		// The edge of its lip is a line of its own, and seen as one; its crest is what stands out against the sky, and its feet on the water.
		return { all, lip: line(2), crest: line(1), back: line(0.3), front: line(3.7) };
	};
	const far = [0];
	let was = ways(at(0));
	let crest = f.at(at(0), 1);
	for (let k = 1; k <= n; k++) {
		const now = ways(at(k));
		// What is under a lip that has come down to the water is hardly seen.
		const seen = along(at(k)).over > 2.9 ? 5 : LOOKS.length;
		const turns = Math.max(...now.all.slice(0, seen).map((v, i) => between(was.all[i], v)));
		const next = f.at(at(k), 1);
		far.push(
			far[k - 1] +
				Math.max(
					(turns / turn) * 0.8,
					(along(at(k)).over > 0.5 ? between(was.lip, now.lip) : 0) / turn,
					(between(was.crest, now.crest) * 2) / turn,
					(Math.max(between(was.back, now.back), between(was.front, now.front)) * 1.2) / turn,
					size(sub(next, crest)) / (wide * H),
				),
		);
		was = now;
		crest = next;
	}
	// Corners of its line have columns of their own, and so have the highest of it and the ends of its foam: they are then the same however few there are.
	let top = 0;
	if (!closed)
		for (let k = 1; k < n; k++) if (along(at(k)).rise > along(at(top)).rise + 1e-4) top = k;
	const stepOf = (u: number) => ((u - u0) / (u1 - u0)) * n;
	const own = line.corners.map(stepOf).filter((k) => k > 0 && k < n);
	const corners = own.length > 0;
	for (const k of [top, ...(f.look.marks ?? []).map(stepOf)])
		if ([0, n, ...own].every((one) => Math.abs(k - one) > 2)) own.push(k);
	const stops = [0, ...own.sort((a, b) => a - b), n];
	const reach = (k: number) => {
		const i = Math.min(n - 1, Math.floor(k));
		return far[i] + (far[i + 1] - far[i]) * (k - i);
	};
	const by = Math.min(1, most / far[n]);
	const us = [at(0)];
	for (let i = 0; i + 1 < stops.length; i++) {
		const [from, to] = [reach(stops[i]), reach(stops[i + 1])];
		const m = Math.max(corners ? 2 : closed ? 8 : 1, Math.round((to - from) * by));
		for (let j = 1; j <= m; j++) {
			if (j === m) us.push(at(stops[i + 1]));
			else {
				const [k, t] = where(far, from + ((to - from) * j) / m);
				us.push(at(k + t));
			}
		}
	}
	return us;
}

/**
 * The net of `f`: columns, each with as many rows, which is what the most of
 * any but its ends needs. Each spreads them over its own bends, so a row is a
 * smooth line from end to end of the wave, and so is the colour beside it.
 */
export function cutOf(f: WaveForm, fine: Fine): WaveCut {
	const us = places(f, fine);
	if (us.length < 2) return { columns: [], of: [] };
	const all = us.map((u) => stretches(f, u));
	const high = all.filter((_, i) => f.look.along(us[i]).rise > 0.3);
	const long = fine.long * f.look.high;
	const counts = all[0].map((_, i) =>
		Math.max(
			1,
			...high.map((one) => Math.ceil(Math.max(one[i].bent / fine.turn, one[i].long / long) - 0.15)),
		),
	);
	const columns = all.map((one, c) => {
		const s = [one[0].s[0]];
		one.forEach(({ s: at, far }, i) => {
			for (let k = 1; k <= counts[i]; k++) {
				const [j, t] = where(far, (far[STEPS] * k) / counts[i]);
				s.push(at[j] + (at[j + 1] - at[j]) * t);
			}
		});
		return { u: us[c], s, p: s.map((v) => f.at(us[c], v)) };
	});
	const of = counts.flatMap((n, i) => Array.from({ length: n }, () => i));
	const foamy = counts.length > 4;
	const crest = counts[0];
	const lip = of.indexOf(foamy ? 3 : 2);
	const deep = of.indexOf(foamy ? 5 : 3);
	for (const one of columns) {
		// Where its lip has closed into the water, there is nothing under it to see: all of that is at its edge.
		if (f.look.along(one.u).over > SHUT) one.p = one.p.map((p, k) => (k > lip ? one.p[lip] : p));
		else tuck(f, one, crest, lip, deep);
	}
	return { columns, of };
}

/**
 * Puts what is under a lip back under it, where that is cut so coarsely that
 * the straight lengths over it go through what they should cover. Rows `crest`
 * to `lip` are over it, and those from there to `deep` under it.
 */
function tuck(f: WaveForm, { u, p }: Column, crest: number, lip: number, deep: number): void {
	const least = 0.013 * f.look.high;
	const over = p.slice(crest, lip + 1).map((q) => f.flat(u, q));
	for (let r = lip + 1; r <= deep; r++) {
		let [x, y] = f.flat(u, p[r]);
		let moved = false;
		for (let i = 0; i + 1 < over.length; i++) {
			const [a, b] = [over[i], over[i + 1]];
			const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
			const l = Math.hypot(dx, dy);
			if (l < 1e-6) continue;
			const t = ((x - a[0]) * dx + (y - a[1]) * dy) / l;
			const out = ((y - a[1]) * dx - (x - a[0]) * dy) / l + least;
			if (t <= 0 || t >= l || out <= 0) continue;
			x += (dy / l) * out;
			y -= (dx / l) * out;
			moved = true;
		}
		if (moved) p[r] = f.from(u, x, y);
	}
}

/** How far it is from what is over `p` or under it on the other side of its lip: thin at the edge of that. */
export function thinness(f: WaveForm, u: number, s: number, p: V): number {
	if (s < 1 || s > 3) return Number.POSITIVE_INFINITY;
	let near = Number.POSITIVE_INFINITY;
	for (const t of [0.6, 0.85, 1.1, 1.4]) {
		const other = clamp(2 - (s - 2) * t, 0.6, 3.4);
		near = Math.min(near, size(sub(f.at(u, other), p)));
	}
	return near;
}
