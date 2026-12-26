/**
 * Waves as in a print: a wave rises out of the water along a line, rears up,
 * throws its lip over a hollow and breaks into claws of foam, and dies away.
 *
 * It is a net: stations along the line, and at each an outline of the wave
 * cut across there, up its back, over its lip and down its front. The pieces
 * are cut to that, so that nothing shows through between them. A wave cut off
 * at an end is closed there.
 */

import { chance, clamp, colourAt, hex, Line, met, RAD, stepsOn, valueAt } from "./along.js";
import { facet, ink, partsAC, roomy, skinThick, THICK, triangle } from "./cut.js";
import { facingAt, oneClaw, oneDrop, at as Q, swing, unitAt } from "./foam.js";
import { BLOCK, type PieceWriter } from "./pieces.js";
import type { CurveStop, WaveShape } from "./recipe.js";

const line = new Line();
let through = new Float64Array(0);
let steps = new Float64Array(0);
/** What the style comes to at each station, one after another: its height, base, lean, curl, hollow and lip. */
let forms = new Float64Array(0);
const FORMS = ["high", "base", "lean", "curl", "hollow", "lip"] as const;
/** Each station: where it is, the way along there, the way it breaks, and how grown it is. */
let at = new Float64Array(0);
let grown = new Float64Array(0);
/** The net: `count` + 1 stations of 2 `rows` + 1 points, from the foot behind over the lip to the foot in front. */
let points = new Float64Array(0);
const AT_WORDS = 9;

export interface WaveNet {
	points: Float64Array;
	/** Stations, one more than there are lengths between; points across each. */
	stations: number;
	across: number;
	closed: boolean;
	/** How far along the line each station is: as a share of it, and in the points it is drawn through. */
	shares: number[];
	places: number[];
}

/** One station's outline: how far ahead and how high each point is. */
let ahead = new Float64Array(0);
let high = new Float64Array(0);
/** Steps a lip's turn is followed in, for each length of it that is drawn. */
const FINE = 4;

/** What a wave is where it is cut across. */
interface Cut {
	high: number;
	base: number;
	lean: number;
	curl: number;
	hollow: number;
	lip: number;
	/** How much further than that the very edge of its lip comes over: no two are alike. */
	uneven: number;
	/** How early its lip thins out. In a clear wave, late: two sides close together would be seen as two. */
	thins: number;
}

/**
 * The turn of a lip: from the shoulder, where the way up the back is `up`,
 * over and down, tighter and tighter. `w` is how much of it is behind.
 */
class Turn {
	private readonly turn: number;
	private readonly wide: number;
	private readonly tight: number;
	up = 72 * RAD;
	/** Where the shoulder is, for the highest of it to be over nought. */
	x = 0;
	y = 0;

	constructor(private readonly cut: Cut) {
		this.turn = Math.max(cut.curl, 1) * RAD;
		this.wide = cut.high * (0.2 + 0.17 * cut.hollow);
		this.tight = 0.55 * Math.min(1, cut.curl / 220);
	}

	/** How far from its middle it goes round at `w`, and which way it goes there. */
	far = (w: number) => this.wide * (1 - this.tight * w);
	way = (w: number) => this.up - this.turn * (w + this.cut.uneven * w ** 4);

	/** Goes round it from the shoulder in `n` steps, telling `each` where it is after every one. */
	follow(n: number, each: (x: number, y: number, step: number) => void): void {
		let { x, y } = this;
		for (let i = 0; i < n; i++) {
			const w = (i + 0.5) / n;
			const l = (this.far(w) * this.turn) / n;
			x += Math.cos(this.way(w)) * l;
			y += Math.sin(this.way(w)) * l;
			each(x, y, i + 1);
		}
	}

	/** Puts the shoulder where the top of it is as high as the wave. The way up there goes by how far it is from the `foot`, and where it is by that. */
	settle(foot: number, n: number): void {
		const { high: H } = this.cut;
		for (let k = 0; k < 4; k++) {
			this.x = 0;
			this.y = 0;
			let top = 0;
			let at = 0;
			this.follow(n, (x, y) => {
				if (y <= top) return;
				top = y;
				at = x;
			});
			this.x = -at;
			this.y = H - top;
			const chord = Math.atan2(Math.max(this.y, H * 0.1), Math.max(this.x - foot, H * 0.05));
			this.up = chord + (Math.PI / 2 - chord) * 0.42;
		}
	}
}

/** A smooth line from `a` to `d` that sets out for `b` and comes from `c`: `n` lengths of it into the outline from point `from` on. */
function bow(from: number, n: number, a: V2, b: V2, c: V2, d: V2): void {
	for (let i = 0; i <= n; i++) {
		const t = i / n;
		const m = 1 - t;
		const [w0, w1, w2, w3] = [m * m * m, 3 * m * m * t, 3 * m * t * t, t * t * t];
		ahead[from + i] = a[0] * w0 + b[0] * w1 + c[0] * w2 + d[0] * w3;
		high[from + i] = a[1] * w0 + b[1] * w1 + c[1] * w2 + d[1] * w3;
	}
}
type V2 = readonly [ahead: number, high: number];

/**
 * The outline of a wave cut across: up its back, round its lip to the edge of
 * that, and back under it down the hollow of its front. Its highest point is
 * over nought. `rows` lengths up the back and round the lip, as many down.
 */
function outline(rows: number, cut: Cut): void {
	const { high: H, base, lean, hollow, lip, thins } = cut;
	const back = Math.max(2, Math.round(rows * 0.4));
	const over = rows - back;
	const last = rows * 2;
	const foot = -base * lean;
	const front = base * (1 - lean);
	const turn = new Turn(cut);
	turn.settle(foot, over * FINE);
	const { x, y } = turn;
	const [cu, su] = [Math.cos(turn.up), Math.sin(turn.up)];
	// Up the back, level at the foot.
	const far = Math.hypot(x - foot, y);
	bow(
		0,
		back,
		[foot, 0],
		[foot + far * 0.42, H * 0.02],
		[x - cu * far * 0.36, y - su * far * 0.36],
		[x, y],
	);
	// Round the lip, and under it the same way, nearer its middle by how thick it is there.
	const under = (k: number, px: number, py: number) => {
		const w = (k - back) / over;
		const thick = Math.min(lip, turn.far(w) * 0.7) * (1 - w) ** thins;
		ahead[last - k] = px + Math.sin(turn.way(w)) * thick;
		high[last - k] = py - Math.cos(turn.way(w)) * thick;
	};
	under(back, x, y);
	turn.follow(over * FINE, (px, py, step) => {
		if (step % FINE) return;
		const k = back + step / FINE;
		ahead[k] = px;
		high[k] = py;
		if (k < rows) under(k, px, py);
	});
	// Down the hollow of the front, and out along the water.
	const inner: V2 = [ahead[last - back], high[last - back]];
	const reach = Math.max(inner[1], 0) * (0.3 + 0.35 * hollow);
	const scoop = Math.max(front - inner[0], base * 0.1) * (0.2 + 0.7 * hollow);
	bow(
		last - back,
		back,
		inner,
		[inner[0] - cu * reach, inner[1] - su * reach],
		[front - scoop, 0],
		[front, 0],
	);
}

const W = new Float64Array(12);

function reading(stops: readonly CurveStop[] | undefined, closed: boolean) {
	return stops && closed ? met(stops) : stops;
}

/** Of its full height, where a wave is low. */
const LOW = 0.36;
/** Whether station `i` is low enough to be drawn in half the pieces. Not with an odd number of rows: its lip's edge would be passed over. */
const isLow = (i: number, rows: number): boolean => rows % 2 === 0 && grown[i] < LOW;

/** The net of a wave, good until the next is asked for. */
export function waveNet(f: WaveShape): WaveNet {
	const { s, pts } = f;
	const closed = !!f.closed && pts.length > 2;
	through = roomy(through, pts.length * 3);
	pts.forEach((q, i) => {
		through.set(q.p, i * 3);
	});
	const rows = Math.max(3, Math.round(s.rows));
	const across = rows * 2 + 1;
	const none = { points, stations: 0, across, closed, shares: [], places: [] };
	if (pts.length < 2) return none;
	line.smooth(through, pts.length, (i) => !!pts[i].sharp, closed);
	if (line.length < 0.2) return none;
	const count = Math.max(
		clamp(Math.round(line.length / Math.max(0.2, s.piece)), closed ? 4 : 3, 400),
		line.corners.length + 1,
	);
	steps = roomy(steps, count + 1);
	stepsOn(line.corners, count, steps);
	points = roomy(points, (count + 1) * across * 3);
	at = roomy(at, (count + 1) * AT_WORDS);
	grown = roomy(grown, count + 1);
	ahead = roomy(ahead, across);
	high = roomy(high, across);
	const curves = s.curves ?? {};
	const n = count + 1;
	forms = roomy(forms, n * FORMS.length);
	const read = FORMS.map((key) => reading(curves[key], closed));
	for (let i = 0; i <= count; i++) {
		const t = steps[i];
		const rise =
			closed || read[0] || s.ends <= 0
				? 1
				: Math.sin((Math.PI / 2) * Math.min(1, Math.min(t, 1 - t) / s.ends)) ** 1.5;
		// What has no curve of its own goes by how high the wave is there.
		let k = rise;
		FORMS.forEach((key, form) => {
			const stops = read[form];
			const by = [rise, k ** 0.8, 1, k, 1, k][form];
			forms[form * n + i] = stops
				? valueAt(stops, t, chance(closed && i === count ? 0 : i, 41 + form))
				: s[key] * by;
			if (form === 0) k = clamp(s.high > 0 ? forms[i] / s.high : 0, 0, 1);
		});
	}
	// Water has no corners along it: each is drawn a little towards those beside it, but for where it begins and ends.
	for (let form = 0; form < FORMS.length; form++)
		for (let pass = 0; pass < 2; pass++) {
			const o = form * n;
			let before = forms[o + (closed ? count - 1 : 0)];
			const first = forms[o];
			for (let i = closed ? 0 : 1; i < count; i++) {
				const here = forms[o + i];
				forms[o + i] =
					(before + here * 2 + (closed && i === count - 1 ? first : forms[o + i + 1])) / 4;
				before = here;
			}
			if (closed) forms[o + count] = forms[o];
		}
	for (let i = 0; i <= count; i++) {
		forms[i] = Math.max(0, forms[i]);
		forms[n + i] = Math.max(0, forms[n + i]);
		forms[n * 3 + i] = clamp(forms[n * 3 + i], 0, 300);
		forms[n * 4 + i] = clamp(forms[n * 4 + i], 0, 1);
		forms[n * 5 + i] = Math.max(0, forms[n * 5 + i]);
		grown[i] = clamp(s.high > 0 ? forms[i] / s.high : 0, 0, 1);
	}
	const side = s.breaks === "left" ? -1 : 1;
	const eps = Math.min(0.02, 0.2 / count);
	for (let i = 0; i <= count; i++) {
		const j = closed && i === count ? 0 : i;
		const t = steps[j];
		const o = i * AT_WORDS;
		line.at(t, at, o);
		// The way in and the way out: across half way between the two, so that both sides of a corner meet.
		line.at(closed ? t - eps : Math.max(0, t - eps), W, 0);
		line.at(closed ? t + eps : Math.min(1, t + eps), W, 3);
		let ax = at[o] - W[0];
		let az = at[o + 2] - W[2];
		let bx = W[3] - at[o];
		let bz = W[5] - at[o + 2];
		const la = Math.hypot(ax, az);
		const lb = Math.hypot(bx, bz);
		if (la < 1e-9) {
			ax = bx / (lb || 1);
			az = bz / (lb || 1);
		} else {
			ax /= la;
			az /= la;
		}
		if (lb < 1e-9) {
			bx = ax;
			bz = az;
		} else {
			bx /= lb;
			bz /= lb;
		}
		let tx = ax + bx;
		let tz = az + bz;
		const l = Math.hypot(tx, tz);
		if (l < 1e-3) {
			tx = bx || (bz ? 0 : 1);
			tz = bz;
		} else {
			tx /= l;
			tz /= l;
		}
		const wide = Math.min(1.6, 1 / Math.max(0.1, tx * bx + tz * bz));
		at[o + 3] = tx;
		at[o + 4] = 0;
		at[o + 5] = tz;
		// The right of the way it goes, from above.
		at[o + 6] = -tz * side * wide;
		at[o + 7] = 0;
		at[o + 8] = tx * side * wide;
		outline(rows, {
			high: forms[j],
			base: forms[n + j],
			lean: forms[n * 2 + j],
			curl: forms[n * 3 + j],
			hollow: forms[n * 4 + j],
			lip: forms[n * 5 + j],
			thins: s.transparency ? 0.6 : 1.1,
			uneven: (chance(j, 48) - 0.5) * 0.4 * s.vary,
		});
		// Where it is low every second point is on the way from the one before it to the one after: half as many pieces do there.
		if (isLow(i, rows))
			for (let q = 1; q < across; q += 2) {
				ahead[q] = (ahead[q - 1] + ahead[q + 1]) / 2;
				high[q] = (high[q - 1] + high[q + 1]) / 2;
			}
		for (let q = 0; q < across; q++) {
			const p = (i * across + q) * 3;
			points[p] = at[o] + at[o + 6] * ahead[q];
			points[p + 1] = at[o + 1] + high[q];
			points[p + 2] = at[o + 2] + at[o + 8] * ahead[q];
		}
	}
	const spans = closed ? pts.length : pts.length - 1;
	const shares = Array.from(steps.subarray(0, count + 1));
	const places = shares.map((t, i) => {
		line.at(t, W, 0);
		return i === count ? spans : line.through * spans;
	});
	return { points, stations: count + 1, across, closed, shares, places };
}

const hue = new Float64Array(3);
const row = new Float64Array(1);

/** How far the last of four corners is out of the plane of the others. */
function warpOf(a: number, b: number, c: number, d: number): number {
	const [ux, uy, uz] = [0, 1, 2].map((q) => points[b + q] - points[a + q]);
	const [vx, vy, vz] = [0, 1, 2].map((q) => points[c + q] - points[a + q]);
	const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
	const l = Math.hypot(n[0], n[1], n[2]);
	if (l < 1e-9) return 0;
	return (
		Math.abs([0, 1, 2].reduce((sum, q) => sum + (points[d + q] - points[a + q]) * n[q], 0)) / l
	);
}

/** Four corners, the first two up the back, in two halves: that at the foot in the one colour, that at the lip in the other. */
function torn(
	out: PieceWriter,
	[a, b, c, d]: readonly number[],
	foot: () => void,
	lip: () => void,
): void {
	const first = partsAC(points, a, b, c, d);
	foot();
	if (first) triangle(out, points, a, c, d, BLOCK);
	else triangle(out, points, a, b, d, BLOCK);
	lip();
	if (first) triangle(out, points, a, b, c, BLOCK);
	else triangle(out, points, b, c, d, BLOCK);
}

/** The pieces of a wave, added to `out` in its own space. */
export function wavePieces(f: WaveShape, out: PieceWriter): void {
	const { s } = f;
	const net = waveNet(f);
	const { stations, across } = net;
	if (!stations) return;
	const rows = (across - 1) / 2;
	const colour = colourAt(s);
	const foam = hex(s.foam);
	const dye = (level: number, foamy: boolean, shade: number) => {
		row[0] = clamp(level, 0, 1);
		colour(row, 0, hue);
		for (let q = 0; q < 3; q++) ink[q] = (foamy ? foam[q] : hue[q]) * shade;
	};
	const thick = skinThick(s, s.thick);
	ink[THICK] = thick;
	for (let i = 0; i + 1 < stations; i++) {
		// Foam reaches further back in some places than in others, and less far under the lip.
		const back = s.foamAt - 0.24 * s.vary * chance(i, 47) ** 1.5;
		const under = s.foamAt + 0.05;
		const low = isLow(i, rows) && isLow(i + 1, rows);
		for (let q = 0; q + 1 < across; q++) {
			const a = (i * across + q) * 3;
			const d = a + across * 3;
			const wide = low && q % 2 === 0 && warpOf(a, a + 6, d + 6, d) < thick * 0.6 ? 2 : 1;
			const front = q >= rows;
			const middle = q + wide / 2;
			const level = (front ? across - 1 - middle : middle) / rows;
			const begins = s.foamAt < 1 ? (front ? under : back) : 2;
			const shade = front ? 0.94 : i % 2 ? 1 : 0.97;
			out.cell = i * (across - 1) + q;
			dye(level, level > begins, shade);
			const [b, c] = [a + wide * 3, d + wide * 3];
			// Its edge is ragged: where it begins, half of a piece is foam and half the water's colour.
			if (!front && level > begins && level - wide / rows <= begins)
				torn(
					out,
					[a, b, c, d],
					() => dye(level, false, shade),
					() => dye(level, true, shade),
				);
			else facet(out, points, a, b, c, d, BLOCK);
			q += wide - 1;
		}
	}
	out.cell = -1;
	if (!net.closed)
		for (const i of [0, stations - 1])
			for (let q = 0; q < rows; q++) {
				const p = i * across * 3;
				dye((q + 0.5) / rows, (q + 0.5) / rows > s.foamAt, 0.9);
				facet(
					out,
					points,
					p + q * 3,
					p + (q + 1) * 3,
					p + (across - 2 - q) * 3,
					p + (across - 1 - q) * 3,
					BLOCK,
				);
			}
	claws(f, net, out);
	lines(f, net, out);
}

/**
 * Where the row `up` from the back foot is, `t` along the wave, into `Q` at 0;
 * the way it goes on over at 3, along the wave at 6, and square to both at 9.
 * How grown the wave is there.
 */
function crestAt(net: WaveNet, t: number, up: number): number {
	const { stations, across, points } = net;
	const x = clamp(t, 0, 1) * (stations - 1);
	const i = Math.min(stations - 2, Math.floor(x));
	const k = x - i;
	const a = (i * across + up) * 3;
	const b = ((i + 1) * across + up) * 3;
	for (let q = 0; q < 3; q++) {
		Q[q] = points[a + q] + (points[b + q] - points[a + q]) * k;
		const before = points[a - 3 + q] + (points[b - 3 + q] - points[a - 3 + q]) * k;
		Q[3 + q] = Q[q] - before;
		Q[6 + q] = points[b + q] - points[a + q];
	}
	unitAt(3);
	unitAt(6);
	const d = Q[3] * Q[6] + Q[4] * Q[7] + Q[5] * Q[8];
	for (let q = 0; q < 3; q++) Q[3 + q] -= Q[6 + q] * d;
	unitAt(3);
	facingAt();
	return grown[i] + (grown[i + 1] - grown[i]) * k;
}

/** `n` places along the lip, crowding where the wave is highest and none where it is low: `t` of each, in order. */
function alongLip(stations: number, n: number, vary: number): number[] {
	const far = [0];
	for (let i = 0; i + 1 < stations; i++)
		far.push(far[i] + Math.max(0, (grown[i] + grown[i + 1]) / 2 - 0.12) ** 2);
	const all = far[stations - 1];
	if (all < 1e-9) return [];
	return Array.from({ length: n }, (_, k) => {
		const want = ((k + 0.5 + (chance(k, 52) - 0.5) * 0.9 * vary) / n) * all;
		let i = 0;
		while (i < stations - 2 && far[i + 1] < want) i++;
		return (i + clamp((want - far[i]) / (far[i + 1] - far[i] || 1), 0, 1)) / (stations - 1);
	});
}

/** Claws of foam along the lip: long slim ones that hook down and in, no two alike, most of them with a smaller one leaving them; and teeth between. */
function claws(f: WaveShape, net: WaveNet, out: PieceWriter): void {
	const { s } = f;
	const foam = hex(s.foam);
	const rows = (net.across - 1) / 2;
	const down = s.breaks === "left" ? 1 : -1;
	const n = Math.round(s.claws);
	alongLip(net.stations, n * 2, s.vary).forEach((t, k) => {
		const g = crestAt(net, t, rows);
		const tooth = k % 2 === 1;
		const v = chance(k, 51);
		const len = s.claw * g * (tooth ? 0.34 : 1) * (1 + s.vary * (v * 1.1 - 0.6));
		const wide = len * (tooth ? 0.4 : 0.13) + 0.03 * s.claw * g;
		ink[THICK] = Math.max(0.06, wide * (tooth ? 0.4 : 0.6));
		const light = 1 - 0.05 * (k % 4);
		for (let q = 0; q < 3; q++) ink[q] = foam[q] * light;
		// To one side a little, as fingers are.
		swing((chance(k, 59) - 0.5) * 1.1 * s.vary);
		const hook = s.hook * RAD * (0.65 + 0.75 * chance(k, 54)) * down;
		const side = chance(k, 53) < 0.5 ? 1 : -1;
		const branch = tooth || chance(k, 60) > 0.75 ? 0 : side * -(0.5 + 0.5 * chance(k, 50));
		// Out from the lip first, so that it is seen, and then over.
		oneClaw(out, len, wide, -down * (0.25 + 0.5 * chance(k, 61)), hook, side, tooth, branch);
	});
	for (let k = 0; k < Math.round(s.drops); k++) {
		const g = crestAt(net, (k + chance(k, 55)) / s.drops, rows);
		if (g < 0.3) continue;
		for (let q = 0; q < 3; q++) ink[q] = foam[q];
		const size = Math.max(0.12, s.claw * 0.16 * g * (0.5 + chance(k, 56)));
		oneDrop(
			out,
			size,
			s.claw * g * (0.7 + 1.3 * chance(k, 57)),
			down * (chance(k, 58) * 1.8 - 0.9),
		);
	}
}

const bar = new Float64Array(15);

/** Light lines along both its sides, from where it leaves the water to where it goes in, laid half into it. */
function lines(f: WaveShape, net: WaveNet, out: PieceWriter): void {
	const { s } = f;
	const n = Math.round(s.lines);
	const { stations, across, points } = net;
	const rows = (across - 1) / 2;
	const foam = hex(s.foam);
	const colour = colourAt(s);
	for (let l = 0; l < n; l++)
		for (const front of [0, 1]) {
			const level = ((l + 0.6) / n) * Math.min(s.foamAt, 0.95);
			const x = level * rows;
			const q0 = Math.min(rows - 1, Math.floor(x));
			const k = x - q0;
			const a0 = front ? across - 1 - q0 : q0;
			const b0 = front ? a0 - 1 : a0 + 1;
			row[0] = level;
			colour(row, 0, hue);
			for (let q = 0; q < 3; q++) ink[q] = hue[q] + (foam[q] - hue[q]) * 0.6;
			for (let i = 0; i + 1 < stations; i++) {
				const g = (grown[i] + grown[i + 1]) / 2;
				const wide = s.high * 0.022 * g;
				if (wide < 0.05) continue;
				const here = i * across * 3;
				const next = here + across * 3;
				for (let q = 0; q < 3; q++) {
					const p0 = points[here + a0 * 3 + q] * (1 - k) + points[here + b0 * 3 + q] * k;
					const p1 = points[next + a0 * 3 + q] * (1 - k) + points[next + b0 * 3 + q] * k;
					Q[q] = (p0 + p1) / 2;
					Q[3 + q] = p1 - p0;
					Q[6 + q] =
						points[here + b0 * 3 + q] -
						points[here + a0 * 3 + q] +
						(points[next + b0 * 3 + q] - points[next + a0 * 3 + q]);
				}
				const long = Math.sqrt(Q[3] ** 2 + Q[4] ** 2 + Q[5] ** 2);
				unitAt(3);
				const d = Q[3] * Q[6] + Q[4] * Q[7] + Q[5] * Q[8];
				for (let q = 0; q < 3; q++) Q[6 + q] -= Q[3 + q] * d;
				unitAt(6);
				for (let q = 0; q < 9; q++) bar[q] = Q[q];
				bar[9] = Q[4] * Q[8] - Q[5] * Q[7];
				bar[10] = Q[5] * Q[6] - Q[3] * Q[8];
				bar[11] = Q[3] * Q[7] - Q[4] * Q[6];
				bar[12] = long + wide * 0.3;
				bar[13] = wide;
				bar[14] = s.thick + 0.12;
				out.add(bar, 0, ink, BLOCK);
			}
		}
}
