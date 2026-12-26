import { chance, clamp, colourAt, hex, Line, met, RAD, stepsOn, valueAt } from "./along.js";
import { facet, ink, roomy, skinThick, THICK } from "./cut.js";
import { facingAt, oneClaw, oneDrop, at as Q, unitAt } from "./foam.js";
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
const SUB = 4;

/**
 * The outline of a wave cut across: up its back, round its lip to the tip of
 * it, and back under that down the hollow of its front. Its highest point is
 * over nought. `rows` lengths up the back and round the lip, as many down.
 */
function outline(
	rows: number,
	H: number,
	B: number,
	lean: number,
	curl: number,
	hollow: number,
	lip: number,
): void {
	const back = Math.max(2, Math.round(rows * 0.4));
	const over = rows - back;
	const turn = Math.max(curl, 1) * RAD;
	const r0 = H * (0.2 + 0.17 * hollow);
	const tight = 0.55 * Math.min(1, curl / 220);
	const foot = -B * lean;
	const front = B * (1 - lean);
	let up = 72 * RAD;
	let sx = 0;
	let sy = 0;
	// The way up at the shoulder, where the lip begins to turn, goes by how far it is from the foot, and that by it.
	for (let k = 0; k < 4; k++) {
		let x = 0;
		let y = 0;
		let top = 0;
		let topAt = 0;
		const n = over * SUB;
		for (let i = 0; i < n; i++) {
			const w = (i + 0.5) / n;
			const a = up - turn * w;
			const l = (r0 * (1 - tight * w) * turn) / n;
			x += Math.cos(a) * l;
			y += Math.sin(a) * l;
			if (y > top) {
				top = y;
				topAt = x;
			}
		}
		sx = -topAt;
		sy = H - top;
		const chord = Math.atan2(Math.max(sy, H * 0.1), Math.max(sx - foot, H * 0.05));
		up = chord + (Math.PI / 2 - chord) * 0.42;
	}
	const cu = Math.cos(up);
	const su = Math.sin(up);
	// Up the back, level at the foot.
	const far = Math.hypot(sx - foot, sy);
	for (let i = 0; i <= back; i++) {
		const t = i / back;
		const m = 1 - t;
		const w0 = m * m * m;
		const w1 = 3 * m * m * t;
		const w2 = 3 * m * t * t;
		const w3 = t * t * t;
		ahead[i] = foot * w0 + (foot + far * 0.42) * w1 + (sx - cu * far * 0.36) * w2 + sx * w3;
		high[i] = 0 * w0 + H * 0.02 * w1 + (sy - su * far * 0.36) * w2 + sy * w3;
	}
	// Round the lip, and under it the same way, nearer its middle by how thick it is.
	let x = sx;
	let y = sy;
	const n = over * SUB;
	const last = rows * 2;
	const under = (i: number, a: number, w: number) => {
		const r = r0 * (1 - tight * w);
		const t = Math.min(lip, r * 0.7) * (1 - w) ** 0.6;
		ahead[last - i] = x + Math.sin(a) * t;
		high[last - i] = y - Math.cos(a) * t;
	};
	under(back, up, 0);
	for (let i = 0; i < n; i++) {
		const w = (i + 0.5) / n;
		const a = up - turn * w;
		const l = (r0 * (1 - tight * w) * turn) / n;
		x += Math.cos(a) * l;
		y += Math.sin(a) * l;
		if ((i + 1) % SUB) continue;
		const k = back + (i + 1) / SUB;
		ahead[k] = x;
		high[k] = y;
		if (k < rows) under(k, up - turn * ((i + 1) / n), (i + 1) / n);
	}
	// Down the hollow of the front, and out along the water.
	const ix = ahead[last - back];
	const iy = high[last - back];
	const dx = front - ix;
	const drop = Math.max(iy, 0);
	const reach = drop * (0.3 + 0.35 * hollow);
	for (let i = 1; i <= back; i++) {
		const t = i / back;
		const m = 1 - t;
		const w0 = m * m * m;
		const w1 = 3 * m * m * t;
		const w2 = 3 * m * t * t;
		const w3 = t * t * t;
		ahead[last - back + i] =
			ix * w0 +
			(ix - cu * reach) * w1 +
			(front - Math.max(dx, B * 0.1) * (0.2 + 0.7 * hollow)) * w2 +
			front * w3;
		high[last - back + i] = iy * w0 + (iy - su * reach) * w1 + 0 * w2 + 0 * w3;
	}
}

const W = new Float64Array(12);

function reading(stops: readonly CurveStop[] | undefined, closed: boolean) {
	return stops && closed ? met(stops) : stops;
}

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
		// No two lengths of its lip come as far over, so that its edge is uneven.
		const own = closed && i === count ? 0 : i;
		const over = 1 + (chance(own, 48) - 0.5) * 0.3 * s.vary;
		forms[n * 3 + i] = clamp(forms[n * 3 + i] * over, 0, 300);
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
		outline(
			rows,
			forms[j],
			forms[n + j],
			forms[n * 2 + j],
			forms[n * 3 + j],
			forms[n * 4 + j],
			forms[n * 5 + j],
		);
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

export function wavePieces(f: WaveShape, out: PieceWriter): void {
	const { s } = f;
	const net = waveNet(f);
	const { stations, across } = net;
	if (!stations) return;
	const rows = (across - 1) / 2;
	const colour = colourAt(s);
	const foam = hex(s.foam);
	const dye = (level: number, i: number, shade: number) => {
		row[0] = clamp(level, 0, 1);
		colour(row, 0, hue);
		const foamy = level > s.foamAt + (chance(i, 47) - 0.5) * 0.16 * s.vary;
		for (let q = 0; q < 3; q++) ink[q] = (foamy ? foam[q] : hue[q]) * shade;
	};
	ink[THICK] = skinThick(s, s.thick);
	for (let i = 0; i + 1 < stations; i++)
		for (let q = 0; q + 1 < across; q++) {
			const front = q >= rows;
			const level = (front ? across - 1.5 - q : q + 0.5) / rows;
			dye(level, i * across + q, front ? 0.94 : i % 2 ? 1 : 0.97);
			const a = (i * across + q) * 3;
			const d = ((i + 1) * across + q) * 3;
			out.cell = i * (across - 1) + q;
			facet(out, points, a, a + 3, d + 3, d, BLOCK);
		}
	out.cell = -1;
	if (!net.closed)
		for (const i of [0, stations - 1])
			for (let q = 0; q < rows; q++) {
				const p = i * across * 3;
				dye((q + 0.5) / rows, i + q, 0.9);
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

/** Claws of foam: along the lip each goes on from it, narrower, and hooks over to a point, a small one between each two; and more stand up off the foam behind. */
function claws(f: WaveShape, net: WaveNet, out: PieceWriter): void {
	const { s } = f;
	const n = Math.round(s.claws);
	const foam = hex(s.foam);
	const rows = (net.across - 1) / 2;
	const pitch = line.length / Math.max(1, n);
	const down = s.breaks === "left" ? 1 : -1;
	const begins = clamp(Math.round(s.foamAt * rows), 1, rows - 1);
	for (let k = 0; k < n * 3; k++) {
		const kind = k % 3;
		const v = chance(k, 51);
		const t = (Math.floor(k / 3) + 0.3 + kind * 0.33 + (chance(k, 52) - 0.5) * 0.6 * s.vary) / n;
		const g = crestAt(net, t, kind === 2 ? begins + (k % 2 && begins + 1 < rows ? 1 : 0) : rows);
		if (g < 0.2) continue;
		const small = kind > 0;
		const len = s.claw * g * [1, 0.5, 0.55][kind] * (1 - 0.6 * s.vary * v);
		const wide = Math.min(pitch * (small ? 0.5 : 0.7), len * (small ? 0.5 : 0.42));
		ink[THICK] = Math.max(0.08, Math.min(s.lip * 0.5 * g, wide * 0.55));
		const light = 1 - 0.05 * (k % 4);
		for (let q = 0; q < 3; q++) ink[q] = foam[q] * light;
		const hook = s.hook * RAD * (0.7 + 0.6 * chance(k, 54)) * down;
		oneClaw(
			out,
			len,
			wide,
			kind === 2 ? -down * 0.5 : 0,
			hook,
			chance(k, 53) < 0.5 ? 1 : -1,
			small,
		);
	}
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
