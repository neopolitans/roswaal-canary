/**
 * What clean shape a line drawn by hand was meant as.
 *
 * Every kind there is, is fitted to the line, and weighed by how far off it
 * is, less what a hand's tremble makes of any line, and by how often people
 * mean it: a line, a circle, a rectangle and a triangle often; a smooth curve
 * or an uneven polygon seldom, so those have to show it. The weights were set
 * by trying many simulated hands, and are checked against others in
 * `tests/tidyshape.test.ts`.
 */

import {
	across,
	along,
	corner,
	even,
	far,
	last,
	lengths,
	middle,
	minus,
	mix,
	offRun,
	plus,
	RAD,
	round,
	type Spot,
	sides,
	spun,
	times,
	turned,
	way,
	within,
} from "./plane.js";
import {
	type CleanEllipse,
	type CleanPolygon,
	type CleanShape,
	cleanName,
	evenPolygon,
	isBox,
	isClosed,
	isOpenRing,
	isStar,
	LIKES,
	leaned,
	liked,
	ringClosed,
	ringOpened,
	traceClean,
	windings,
} from "./shapes.js";

/** The hand's line made ready: even steps, how long it is, and how large. */
interface Ready {
	p: Spot[];
	long: number;
	size: number;
}

/** `points` in even steps, without the knot a resting pen leaves at its end. */
function ready(points: readonly Spot[], px: number): Ready {
	let kept: Spot[] = [[points[0][0], points[0][1]]];
	for (const p of points) if (far(p, last(kept)) > px * 0.3) kept.push([p[0], p[1]]);
	const end = last(kept);
	let i = kept.length - 1;
	while (i > 1 && far(kept[i - 1], end) < px * 5) i--;
	if (kept.length - i > 3) kept = [...kept.slice(0, i), end];
	const run = even(kept, 128);
	const p = run.map(
		(q, k): Spot =>
			k && k < 128
				? [
						(run[k - 1][0] + 2 * q[0] + run[k + 1][0]) / 4,
						(run[k - 1][1] + 2 * q[1] + run[k + 1][1]) / 4,
					]
				: q,
	);
	const xs = p.map((q) => q[0]);
	const ys = p.map((q) => q[1]);
	return {
		p,
		long: last(lengths(kept)),
		size: Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)),
	};
}

/** The run of a line meant to be closed: its ends meet, nearly meet, or run past each other. Null for one that is open. */
function closedRun({ p, long, size }: Ready, px: number): Spot[] | null {
	const n = p.length - 1;
	const gap = far(p[0], p[n]);
	if (long < size * 1.9) return null;
	const quarter = n >> 2;
	// Run past: where the first quarter and the last quarter cross.
	const cut = (() => {
		for (let i = 0; i < quarter; i++)
			for (let j = n - 1; j > n - quarter; j--) {
				const r = minus(p[i + 1], p[i]);
				const s = minus(p[j + 1], p[j]);
				const k = across(r, s);
				if (Math.abs(k) < 1e-12) continue;
				const off = minus(p[j], p[i]);
				const t = across(off, s) / k;
				const u = across(off, r) / k;
				if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return { i, j, at: plus(p[i], times(r, t)) };
			}
		return null;
	})();
	if (cut && cut.i + n - cut.j < n * 0.3) return [cut.at, ...p.slice(cut.i + 1, cut.j + 1)];
	if (gap < Math.max(size * 0.27, px * 14) && gap < long * 0.13) return p.slice(0, n);
	// An end lying along the start: drawn round a little more than once.
	let least = 1e9;
	let at = -1;
	for (let j = n - quarter; j <= n; j++) {
		const d = far(p[0], p[j]);
		if (d < least) {
			least = d;
			at = j;
		}
	}
	return least < size * 0.09 && at > n * 0.7 ? p.slice(0, at) : null;
}

/** The best straight line through some places: what is left over beside it, squared and summed, its middle and its way. */
interface Fit {
	e: number;
	c: Spot;
	a: number;
}

/** The fit of any run of `p`, from place `i` to place `j`, without going over them again. */
function fits(p: readonly Spot[]): (i: number, j: number) => Fit {
	const sums = [[0, 0, 0, 0, 0]];
	for (const [x, y] of p) {
		const was = last(sums);
		sums.push([was[0] + x, was[1] + y, was[2] + x * x, was[3] + y * y, was[4] + x * y]);
	}
	return (i, j) => {
		const a = sums[i];
		const b = sums[j + 1];
		const n = j - i + 1;
		const x = (b[0] - a[0]) / n;
		const y = (b[1] - a[1]) / n;
		const xx = (b[2] - a[2]) / n - x * x;
		const yy = (b[3] - a[3]) / n - y * y;
		const xy = (b[4] - a[4]) / n - x * y;
		const half = (xx + yy) / 2;
		const r = Math.sqrt(((xx - yy) / 2) ** 2 + xy * xy);
		return { e: Math.max(0, half - r) * n, c: [x, y], a: 0.5 * Math.atan2(2 * xy, xx - yy) };
	};
}

interface Parts {
	rms: number;
	/** The place each piece begins at, and the last one's end. */
	cuts: number[];
	fits: Fit[];
}

/** The best way to part `p` into some number of straight pieces, up to `most`, each `least` places long: by trying them all. */
function parted(p: readonly Spot[], most: number, least: number): (some: number) => Parts | null {
	const n = p.length;
	const fit = fits(p);
	const cost = [Array.from({ length: n }, (_, j) => (j >= least ? fit(0, j).e : 1e18))];
	const back: number[][] = [[]];
	for (let k = 1; k < most; k++) {
		cost[k] = new Array<number>(n).fill(1e18);
		back[k] = new Array<number>(n).fill(0);
		for (let j = (k + 1) * least; j < n; j++)
			for (let i = k * least; i <= j - least; i++) {
				const e = cost[k - 1][i] + fit(i, j).e;
				if (e < cost[k][j]) {
					cost[k][j] = e;
					back[k][j] = i;
				}
			}
	}
	return (some) => {
		if (cost[some - 1][n - 1] > 1e17) return null;
		const cuts = [n - 1];
		let j = n - 1;
		for (let q = some - 1; q > 0; q--) {
			j = back[q][j];
			cuts.unshift(j);
		}
		cuts.unshift(0);
		return {
			rms: Math.sqrt(cost[some - 1][n - 1] / n),
			cuts,
			fits: cuts.slice(1).map((end, i) => fit(cuts[i], end)),
		};
	};
}

const ahead = (f: Fit): Spot => [Math.cos(f.a), Math.sin(f.a)];
/** Where two lines meet, or `otherwise` where they run nearly the same way. */
function meeting(f: Fit, g: Fit, otherwise: Spot): Spot {
	const a = ahead(f);
	const b = ahead(g);
	const k = across(a, b);
	return Math.abs(k) < 0.17 ? otherwise : plus(f.c, times(a, across(minus(g.c, f.c), b) / k));
}
const onto = (f: Fit, p: Spot): Spot => plus(f.c, times(ahead(f), along(minus(p, f.c), ahead(f))));

function circleOf(p: readonly Spot[]): { c: Spot; r: number } | null {
	const n = p.length;
	let x = 0;
	let y = 0;
	for (const q of p) {
		x += q[0] / n;
		y += q[1] / n;
	}
	let uu = 0;
	let vv = 0;
	let uv = 0;
	let us = 0;
	let vs = 0;
	let all = 0;
	for (const q of p) {
		const u = q[0] - x;
		const v = q[1] - y;
		const s = u * u + v * v;
		uu += u * u;
		vv += v * v;
		uv += u * v;
		us += u * s;
		vs += v * s;
		all += s;
	}
	const d = uu * vv - uv * uv;
	if (Math.abs(d) < 1e-12 * all * all) return null;
	const a = (us * vv - vs * uv) / d / 2;
	const b = (vs * uu - us * uv) / d / 2;
	return { c: [a + x, b + y], r: Math.sqrt(a * a + b * b + all / n) };
}

/** A closed run as an ellipse, by its area's moments: a gap or a bump moves it little. */
function ellipseOf(p: readonly Spot[]): CleanEllipse | null {
	const n = p.length;
	let area = 0;
	let x = 0;
	let y = 0;
	for (let i = 0; i < n; i++) {
		const a = p[i];
		const b = p[(i + 1) % n];
		const k = across(a, b);
		area += k;
		x += (a[0] + b[0]) * k;
		y += (a[1] + b[1]) * k;
	}
	if (Math.abs(area) < 1e-12) return null;
	const c: Spot = [x / (3 * area), y / (3 * area)];
	let xx = 0;
	let yy = 0;
	let xy = 0;
	let own = 0;
	for (let i = 0; i < n; i++) {
		const a = minus(p[i], c);
		const b = minus(p[(i + 1) % n], c);
		const k = across(a, b);
		own += k;
		xx += (a[0] * a[0] + a[0] * b[0] + b[0] * b[0]) * k;
		yy += (a[1] * a[1] + a[1] * b[1] + b[1] * b[1]) * k;
		xy += (a[0] * b[1] + 2 * a[0] * a[1] + 2 * b[0] * b[1] + b[0] * a[1]) * k;
	}
	xx /= 6 * own;
	yy /= 6 * own;
	xy /= 12 * own;
	const half = (xx + yy) / 2;
	const r = Math.sqrt(((xx - yy) / 2) ** 2 + xy * xy);
	const rx = 2 * Math.sqrt(Math.max(half + r, 0));
	const ry = 2 * Math.sqrt(Math.max(half - r, 0));
	const rot = 0.5 * Math.atan2(2 * xy, xx - yy);
	if (!(ry > 1e-9)) return null;
	// Its size again from the line itself, for a run that crosses itself has less area.
	let k = 0;
	for (const q of p) {
		const d = spun(q, c, -rot);
		k += Math.hypot((d[0] - c[0]) / rx, (d[1] - c[1]) / ry) / n;
	}
	return { kind: "ellipse", c, rx: rx * k, ry: ry * k, rot, from: 0, turn: area > 0 ? 1 : -1 };
}

/** The five numbers that `rows` say of, each a row of what they are times and what that comes to: by least squares, `damp` of each kept back. Null for too few to say. */
function solved(rows: readonly (readonly number[])[], damp: number): number[] | null {
	const m = Array.from({ length: 5 }, () => new Array<number>(6).fill(0));
	for (const row of rows)
		for (let i = 0; i < 5; i++) for (let j = 0; j < 6; j++) m[i][j] += row[i] * row[j];
	for (let i = 0; i < 5; i++) m[i][i] *= 1 + damp;
	for (let i = 0; i < 5; i++) {
		let best = i;
		for (let k = i + 1; k < 5; k++) if (Math.abs(m[k][i]) > Math.abs(m[best][i])) best = k;
		if (Math.abs(m[best][i]) < 1e-14) return null;
		[m[i], m[best]] = [m[best], m[i]];
		for (let k = 0; k < 5; k++) {
			if (k === i) continue;
			const by = m[k][i] / m[i][i];
			for (let j = i; j < 6; j++) m[k][j] -= by * m[i][j];
		}
	}
	return m.map((row, i) => row[5] / row[i]);
}
/** Middle, half widths and turn of an ellipse. */
type Oval = [x: number, y: number, rx: number, ry: number, rot: number];
/** How far `q` is outside an ellipse, or inside it for less than none, all but exactly for one that is near it. */
function outside([x, y, rx, ry, rot]: Oval, q: Spot): number {
	const [cos, sin] = [Math.cos(rot), Math.sin(rot)];
	const u = (q[0] - x) * cos + (q[1] - y) * sin;
	const v = (q[1] - y) * cos - (q[0] - x) * sin;
	const steep = 2 * Math.hypot(u / rx ** 2, v / ry ** 2);
	return ((u / rx) ** 2 + (v / ry) ** 2 - 1) / (steep || 1e-9);
}
/** The ellipse whose equation comes nearest to holding for every place, about 1 from their middle; null where that is none. */
function ovalOf(p: readonly Spot[]): Oval | null {
	const found = solved(
		p.map(([x, y]) => [x * x, x * y, y * y, x, y, 1]),
		0,
	);
	if (!found) return null;
	const [a, b, c, d, e] = found;
	const k = 4 * a * c - b * b;
	if (!(k > 1e-9)) return null;
	const [x, y] = [(b * e - 2 * c * d) / k, (b * d - 2 * a * e) / k];
	const own = 1 + a * x * x + b * x * y + c * y * y;
	const half = (a + c) / 2;
	const r = Math.hypot((a - c) / 2, b / 2);
	const [near, far_] = [own / (half + r), own / (half - r)];
	if (!(near > 0 && far_ > 0)) return null;
	return [x, y, Math.sqrt(far_), Math.sqrt(near), 0.5 * Math.atan2(-b, c - a)];
}
/** `oval` brought as near to every place as it comes, by small steps. */
function settledOn(p: readonly Spot[], oval: Oval): { oval: Oval; off: number } {
	const offOf = (one: Oval) => p.reduce((sum, q) => sum + outside(one, q) ** 2, 0);
	let own = oval;
	let off = offOf(own);
	let damp = 1e-3;
	for (let k = 0; k < 24 && damp < 1e6; k++) {
		const rows = p.map((q) => {
			const is = outside(own, q);
			const row = own.map((_, i) => {
				const next = own.slice() as Oval;
				next[i] += 1e-5;
				return (outside(next, q) - is) / 1e-5;
			});
			return [...row, -is];
		});
		const step = solved(rows, damp);
		const next = step && (own.map((v, i) => v + step[i]) as Oval);
		const now = next && Math.min(next[2], next[3]) > 0.02 ? offOf(next) : Number.POSITIVE_INFINITY;
		if (!next || !(now < off)) {
			damp *= 8;
			continue;
		}
		const gain = off - now;
		[own, off] = [next, now];
		damp /= 6;
		if (gain < off * 1e-5) break;
	}
	return { oval: own, off };
}
/** The part of an ellipse an open run goes round, its ends where that has them. */
function openEllipseOf(p: readonly Spot[], size: number): CleanEllipse | null {
	const run = even(p, 60);
	const c = middle(run);
	const k = size / 2 || 1;
	const near = run.map((q) => times(minus(q, c), 1 / k));
	const whole = ellipseOf(near);
	const starts: (Oval | null)[] = [
		ovalOf(near),
		whole && [whole.c[0], whole.c[1], whole.rx, whole.ry, whole.rot],
	];
	const [best] = starts
		.flatMap((one) => (one ? [settledOn(near, one)] : []))
		.sort((a, b) => a.off - b.off);
	if (!best) return null;
	const [x, y, rx, ry, rot] = best.oval;
	// Larger than all that was drawn: hardly any of it is there to say how large.
	if (!(Math.max(rx, ry) < 2.1 && Math.min(rx, ry) > Math.max(rx, ry) * 0.06)) return null;
	return openedAs({ c: plus(c, times([x, y], k)), rx: rx * k, ry: ry * k, rot }, run);
}
/** An ellipse, however near it is to a circle, with as much of it as `run` goes along. */
function openedAs(s: Pick<CleanEllipse, "c" | "rx" | "ry" | "rot">, run: readonly Spot[]) {
	const angle = (q: Spot) => {
		const [u, v] = minus(spun(q, s.c, -s.rot), s.c);
		return Math.atan2(v / s.ry, u / s.rx);
	};
	let sweep = 0;
	for (let i = 1; i < run.length; i++) sweep += turned(angle(run[i - 1]), angle(run[i]));
	const turn = sweep > 0 ? (1 as const) : (-1 as const);
	return { kind: "ellipse" as const, ...s, from: angle(run[0]), turn, sweep };
}

/** How far off `shape` the hand's places are and it is from them, as one number. */
function offBy(shape: CleanShape, p: readonly Spot[]): number {
	const clean = traceClean(shape, 0, 56).map((q) => q.p);
	const hand = isClosed(shape) ? [...p, p[0]] : p;
	let off = 0;
	for (const q of p) off += offRun(q, clean) ** 2;
	let back = 0;
	let some = 0;
	for (let i = 0; i < clean.length; i += 2) {
		back += offRun(clean[i], hand) ** 2;
		some++;
	}
	return Math.sqrt((off / p.length + back / some) / 2);
}

/** What a run says of corners it is thought to have. */
interface Corners {
	/** Of the turn at each corner how much is made close by it, 1 for all of it: the mean, and the worst. */
	crisp: number;
	worst: number;
	/** The least turn at a corner, in degrees. */
	least: number;
	/** How much it turns along its sides instead: a circle about a half, a true polygon next to nothing. */
	bow: number;
}

/**
 * Corners are meant when the line turns close by them and runs straight
 * between them: `close` and `side` are how much of the line that is looked for
 * in.
 */
function cornersSay(
	run: readonly Spot[],
	at: readonly Spot[],
	loop: boolean,
	close = 0.028,
	side = 0.055,
): Corners {
	const n = run.length - (loop ? 0 : 1);
	const some = at.length;
	const place = (j: number): Spot => {
		const on = loop ? ((j % n) + n) % n : j;
		const a = Math.floor(within(on, 0, n - (loop ? 0 : 1e-6)));
		return mix(run[a % run.length], run[(a + 1) % run.length] ?? run[a], within(on, 0, n) - a);
	};
	const nearest = at.map((c) => {
		let least = 1e18;
		let k = 0;
		run.forEach((q, j) => {
			const d = far(c, q);
			if (d < least) {
				least = d;
				k = j;
			}
		});
		return k;
	});
	const w = n * close;
	const h = n * side;
	let sum = 0;
	let worst = 1;
	let least = 180;
	let count = 0;
	let all = 0;
	for (let i = loop ? 0 : 1; i < (loop ? some : some - 1); i++) {
		const k = nearest[i];
		const turn = turned(way(at[(i + some - 1) % some], at[i]), way(at[i], at[(i + 1) % some]));
		const own = turned(way(place(k - w - h), place(k - w)), way(place(k + w), place(k + w + h)));
		const share = within(own / (turn || 1e-6), 0, 1);
		sum += share;
		worst = Math.min(worst, share);
		least = Math.min(least, Math.abs(turn) / RAD);
		all += Math.abs(turn);
		count++;
	}
	let bow = 0;
	for (let i = 0; i < (loop ? some : some - 1); i++) {
		const a = nearest[i];
		let b = nearest[(i + 1) % some];
		if (b <= a && loop) b += n;
		const l = b - a;
		if (l < 3) continue;
		bow += Math.abs(
			turned(
				way(place(a + l * 0.14), place(a + l * 0.44)),
				way(place(a + l * 0.56), place(a + l * 0.86)),
			),
		);
	}
	return { crisp: sum / (count || 1), worst, least, bow: bow / (all || 1) };
}

/** A four-sided shape with corners near enough to right ones as a rectangle, which stands straight if it nearly does. */
function rectangle(p: readonly Spot[], ways: readonly number[]): Spot[] {
	const long = sides(p);
	let sin = 0;
	let cos = 0;
	p.forEach((q, i) => {
		const a = (way(q, p[(i + 1) % 4]) - (i * Math.PI) / 2) * 4;
		sin += Math.sin(a) * long[i];
		cos += Math.cos(a) * long[i];
	});
	let a = Math.atan2(sin, cos) / 4;
	const first = way(p[0], p[1]);
	const turn = turned(first, way(p[1], p[2])) > 0 ? 1 : -1;
	a += (Math.round((first - a) / (Math.PI / 2)) * Math.PI) / 2;
	a = liked(a, [...ways, ...ways.map((d) => d + Math.PI / 2)], 7 * RAD) ?? a;
	const mid = middle(p);
	const u: Spot = [Math.cos(a), Math.sin(a)];
	const v = times([-u[1], u[0]], turn);
	const wide = (long[0] + long[2]) / 4;
	const high = (long[1] + long[3]) / 4;
	return [
		[-1, -1],
		[1, -1],
		[1, 1],
		[-1, 1],
	].map(([i, j]) => plus(mid, plus(times(u, i * wide), times(v, j * high))));
}
/** A rectangle with every side as long as the next. */
function squared(p: readonly Spot[]): Spot[] {
	const mid = middle(p);
	const r = sides(p).reduce((a, b) => a + b) / 4 / Math.SQRT2;
	const a = way(p[0], p[1]);
	const turn = turned(a, way(p[1], p[2])) > 0 ? 1 : -1;
	return [0, 1, 2, 3].map((i) =>
		round(mid, r, a + turn * ((-3 * Math.PI) / 4 + (i * Math.PI) / 2)),
	);
}

/** The corners a run parted into straight pieces has: where two of the pieces meet. */
function cornersOf({ fits: f, cuts }: Parts, p: readonly Spot[], loop: boolean, size: number) {
	const n = f.length;
	const out: Spot[] = [];
	for (let i = loop ? 0 : 1; i < n; i++) {
		const by = p[cuts[i]];
		const at = meeting(f[(i + n - 1) % n], f[i], by);
		out.push(far(at, by) > size * 0.22 ? by : at);
	}
	return loop ? out : [onto(f[0], p[0]), ...out, onto(f[n - 1], last(p))];
}
/** Without corners that turn too little or lie too near each other, which are none. */
function cleaned(corners: readonly Spot[], loop: boolean, size: number): Spot[] {
	const out = corners.slice();
	for (let k = 0; k < corners.length; k++) {
		const n = out.length;
		if (n <= (loop ? 3 : 2)) break;
		let worst = -1;
		let least = 1e9;
		for (let i = loop ? 0 : 1; i < (loop ? n : n - 1); i++) {
			const a = out[(i + n - 1) % n];
			const b = out[i];
			const c = out[(i + 1) % n];
			const turn = 180 - corner(a, b, c);
			const near = Math.min(far(a, b), far(b, c)) / size;
			const say = Math.min(turn / 18, near / 0.055);
			if (say < 1 && say < least) {
				least = say;
				worst = i;
			}
		}
		if (worst < 0) break;
		out.splice(worst, 1);
	}
	return out;
}

/** A smooth line through as few of the places as it takes to be `most` off them. */
function smoothThrough(p: readonly Spot[], loop: boolean, most: number): CleanShape {
	const n = p.length;
	const at = loop ? [0, n >> 2, n >> 1, (3 * n) >> 2] : [0, n >> 1, n - 1];
	const curve = (): CleanShape => ({
		kind: "curve",
		p: at.map((i) => p[i]),
		...(loop ? { shut: true } : {}),
	});
	for (let k = 0; k < 10; k++) {
		const run = traceClean(curve(), 0, 90).map((q) => q.p);
		let off = most;
		let worst = -1;
		p.forEach((q, i) => {
			const d = offRun(q, run);
			if (d > off && !at.some((j) => Math.abs(j - i) < n * 0.035)) {
				off = d;
				worst = i;
			}
		});
		if (worst < 0) break;
		at.push(worst);
		at.sort((a, b) => a - b);
	}
	return curve();
}

/** What a line may be, and what speaks for it and against it. */
export interface Meant {
	name: string;
	shape: CleanShape;
	/** The less, the likelier. */
	score: number;
}

/** What an uneven or an even polygon, or a run of corners, has to say for itself. */
interface Sided extends Corners {
	/** How many corners. */
	n: number;
	/** Its shortest side against the mean one. */
	thin: number;
	/** `crisp`, looked for closer by each corner, for five or more; and how far off an even one it is. */
	keen: number;
	rough: number;
}

/** What each thing said of a shape counts, set by trying many hands: see above. */
const WEIGHTS = {
	arc: 0.028,
	oval: 0.045,
	ovalFrom: 200,
	flat: 0.071,
	flatTo: 50,
	ring: 0.0033,
	long: 0.02,
	path: 0.0073,
	pathEach: 0.0088,
	pathSoft: 0.33,
	pathBow: 0.015,
	pathTurn: 0.75,
	curve: 0.076,
	loop: 0.15,
	tri: 0.000074,
	quad: 0.018,
	box: 0.004,
	soft: 0.031,
	bow: 0.012,
	thin: 0.65,
	many: 0.0036,
	manySoft: 0.053,
	manyBow: 0.028,
	uneven: 0.34,
	proof: 0.019,
	star: 0.01,
};

const more = (v: number) => Math.max(0, v);
/** How surely five or six corners are meant, 0 to 1. */
const proven = (q: Sided) =>
	within((q.keen - 0.74) / 0.1, 0, 1) * within((0.26 - q.bow) / 0.12, 0, 1);
/** Whether many corners are there beyond doubt: fewer always are. */
const isSure = (q: Sided, isEven: boolean) =>
	q.n < 5 ||
	(q.n < 7 && q.worst > (isEven ? 0.62 : 0.8) && q.keen > 0.77 && q.crisp > 0.84 && q.bow < 0.24);

/** What a polygon's corners count against it. */
function sidedScore(q: Sided, isEven: boolean): number {
	const w = WEIGHTS;
	const thin = w.thin * more(1 - q.thin / 0.5);
	if (q.n < 5)
		return (
			(q.n === 3 ? w.tri : w.quad) +
			w.soft * more(0.85 - q.crisp) +
			w.bow * more(q.bow - 0.12) +
			thin
		);
	return (
		w.many +
		w.manySoft * more(0.95 - q.crisp) +
		w.manyBow * more(q.bow - 0.08) +
		thin +
		(isEven ? 0 : 0.012 + w.uneven * q.rough) +
		(q.n > 6 ? 0.02 : -w.proof * proven(q))
	);
}
/** What a run of corners' own count against it. */
const pathScore = (q: Corners, n: number) =>
	WEIGHTS.path +
	WEIGHTS.pathEach * n +
	WEIGHTS.pathSoft * more(0.92 - q.crisp) +
	WEIGHTS.pathBow * more(q.bow - 0.08) +
	WEIGHTS.pathTurn * more(1 - q.least / 60);

/** One of those a line may be, before the best is chosen. */
interface Guess extends Meant {
	/** It has many corners that nothing speaks for: offered, not taken for what was meant. */
	doubtful?: boolean;
	/** An ellipse's length against its width, and that this is one as a circle. */
	long?: number;
	circle?: true;
}

/** Puts a shape among those a line may be: `said` is what it counts beside how far off it is, `rough` how much that counts. */
type Put = (
	shape: CleanShape,
	run: readonly Spot[],
	said: number,
	more?: Partial<Guess> & { rough?: number },
) => void;

function asOpen({ p, long, size }: Ready, put: Put): void {
	const w = WEIGHTS;
	const n = p.length - 1;
	const line = fits(p)(0, n);
	put({ kind: "line", p: [onto(line, p[0]), onto(line, p[n])] }, p, 0, {
		rough: far(p[0], p[n]) / long > 0.9 ? 1 : 1.6,
	});
	const circle = circleOf(p);
	if (circle && circle.r < size * 9) {
		let sweep = 0;
		for (let i = 1; i <= n; i++) sweep += turned(way(circle.c, p[i - 1]), way(circle.c, p[i]));
		const deg = Math.abs(sweep) / RAD;
		if (deg > 16 && deg < 340)
			put(
				{ kind: "arc", ...circle, from: way(circle.c, p[0]), sweep },
				p,
				w.arc + w.flat * more(1 - deg / w.flatTo),
			);
	}
	const oval = openEllipseOf(p, size);
	const round = Math.abs(oval?.sweep ?? 0) / RAD;
	// Of less than about half of one nothing says that it is one, and any bend is some part of some ellipse.
	if (oval && round > 150 && round < 355) {
		const long = Math.max(oval.rx, oval.ry) / Math.min(oval.rx, oval.ry);
		// It bends round its middle all the way: two straight legs and a bow, as a U has, are none.
		put(oval, p, w.oval + w.flat * more(1 - round / w.ovalFrom), { long, rough: 3.6 });
	}
	const run = even(p, 72);
	const best = parted(run, 6, 4);
	let most = 0;
	for (let m = 2; m <= 6; m++) {
		const found = best(m);
		if (!found) continue;
		const at = cleaned(cornersOf(found, run, false, size), false, size);
		if (at.length < 3 || at.length <= most) continue;
		const say = cornersSay(run, at, false);
		if (say.least < 24) continue;
		most = at.length;
		put({ kind: "path", p: at }, p, pathScore(say, at.length), { doubtful: at.length > 4 });
	}
	put(smoothThrough(p, false, size * 0.02), p, w.curve);
}

/** The corners a closed run may have, by how many: it is begun at its sharpest places, for a hand may start in the middle of a side. */
function cornersOfLoop(run: readonly Spot[], size: number): Spot[][] {
	const turns = run
		.map((q, i) => ({ i, turn: 180 - corner(run[(i + 66) % 72], q, run[(i + 6) % 72]) }))
		.sort((a, b) => b.turn - a.turn);
	const starts: number[] = [];
	for (const { i } of turns)
		if (
			starts.length < 3 &&
			!starts.some((j) => Math.min((i - j + 72) % 72, (j - i + 72) % 72) < 7)
		)
			starts.push(i);
	const by: { rms: number; at: Spot[] }[] = [];
	for (const start of starts) {
		const from = [...run.slice(start), ...run.slice(0, start + 1)];
		const best = parted(from, 8, 4);
		for (let m = 3; m <= 8; m++) {
			const found = best(m);
			if (!found) continue;
			const at = cleaned(cornersOf(found, from, true, size), true, size);
			const was = by[at.length];
			if (at.length > 2 && (!was || found.rms < was.rms)) by[at.length] = { rms: found.rms, at };
		}
	}
	return by.flatMap((one) => (one ? [one.at] : []));
}

/** The corners of a star, where the run goes out and in by turns four times or more: where the straight sides between them meet. */
function starOf(loop: readonly Spot[], size: number): Spot[] | null {
	const n = 180;
	const run = even(loop, n, true).slice(0, n);
	const m = middle(run);
	const r = run.map((q) => far(q, m));
	const soft = r.map((_, i) => (r[(i + n - 1) % n] + 2 * r[i] + r[(i + 1) % n]) / 4);
	// Each corner is the furthest out, or in, since the last: by a tenth of its size, so that no tremble is one.
	const least = size * 0.07;
	const at: number[] = [];
	const from = soft.indexOf(Math.max(...soft));
	let out = true;
	let best = from;
	for (let k = 1; k <= n; k++) {
		const i = (from + k) % n;
		const better = out ? soft[i] > soft[best] : soft[i] < soft[best];
		if (better) best = i;
		else if (Math.abs(soft[i] - soft[best]) > least) {
			at.push(best);
			out = !out;
			best = i;
		}
	}
	if (at.length % 2) at.push(best);
	const some = at.length;
	if (some < 8 || some > 16) return null;
	const sides = at.map((a, i) => {
		const long = (at[(i + 1) % some] - a + n) % n;
		const piece = Array.from({ length: long + 1 }, (_, k) => run[(a + k) % n]);
		const cut = Math.max(1, Math.round(long * 0.15));
		return long < 5 ? null : fits(piece)(cut, long - cut);
	});
	if (sides.some((side) => !side)) return null;
	return at.map((a, i) => {
		const corner = meeting(sides[(i + some - 1) % some] as Fit, sides[i] as Fit, run[a]);
		return far(corner, run[a]) > size * 0.12 ? run[a] : corner;
	});
}

function asClosed({ p, size }: Ready, loop: readonly Spot[], ways: readonly number[], put: Put) {
	const w = WEIGHTS;
	const run = even(loop, 72, true);
	const e = ellipseOf(run);
	if (e && Math.min(e.rx, e.ry) > Math.max(e.rx, e.ry) * 0.06) {
		const d = spun(p[0], e.c, -e.rot);
		e.from = Math.atan2((d[1] - e.c[1]) / e.ry, (d[0] - e.c[0]) / e.rx);
		const long = Math.max(e.rx, e.ry) / Math.min(e.rx, e.ry);
		const r = (e.rx + e.ry) / 2;
		put(e, run, w.long, { long });
		if (long < 1.45)
			put({ ...e, rx: r, ry: r, rot: 0, from: way(e.c, p[0]) }, run, w.ring, { circle: true });
	}
	for (const found of cornersOfLoop(run, size)) {
		const first = found.reduce((m, q, i) => (far(q, p[0]) < far(found[m], p[0]) ? i : m), 0);
		const at = [...found.slice(first), ...found.slice(0, first)];
		const shape: CleanPolygon = { kind: "polygon", p: at };
		const long = sides(at);
		const say: Sided = {
			n: at.length,
			thin: Math.min(...long) / (long.reduce((a, b) => a + b) / long.length),
			...cornersSay(run, at, true),
			keen: 0,
			rough: 0,
		};
		if (at.length > 4 && windings(at) > 1) {
			// Drawn in one go, from each point to the next but one: nobody comes to that by chance.
			put(shape, run, w.star + w.soft * more(0.85 - say.crisp));
			continue;
		}
		if (at.length > 4) {
			say.keen = cornersSay(even(loop, 144, true), at, true, 0.01, 0.028).crisp;
			const same = evenPolygon(shape, ways);
			const apart = at.reduce((sum, q, i) => sum + far(q, same.p[i]) ** 2, 0);
			say.rough = Math.sqrt(apart / at.length) / size;
			put(same, run, sidedScore(say, true), { doubtful: !isSure(say, true) });
		}
		put(shape, run, sidedScore(say, false), { doubtful: !isSure(say, false) });
		if (at.length !== 4 || !isBox(at, 20)) continue;
		const box = rectangle(at, ways);
		const [wide, high] = sides(box);
		const said = w.box + w.soft * more(0.85 - say.crisp) + w.bow * more(say.bow - 0.12);
		put({ kind: "polygon", p: box }, run, said);
		if (Math.abs(wide - high) < Math.max(wide, high) * 0.09)
			put({ kind: "polygon", p: squared(box) }, run, said - 0.002);
	}
	const star = starOf(loop, size);
	if (star && isStar(star)) {
		const first = star.reduce((m, q, i) => (far(q, p[0]) < far(star[m], p[0]) ? i : m), 0);
		const at = [...star.slice(first), ...star.slice(0, first)];
		put({ kind: "polygon", p: at }, run, w.star);
	}
	put(smoothThrough(run, true, size * 0.02), run, w.loop);
}

/** A closed ring whose ends did not meet, by more than so much of its size, or so many points of the screen, may be meant open: and all but closed it is not. */
const APART = { share: 0.05, px: 6, most: 355 * RAD };
/** What speaks against a ring as open as another is closed, or the other way about. */
const OTHER = 0.05;
/** The ring that `top` is, closed where that is open, and open where it is closed and its ends did not meet: what is changed for the other in one tap. */
function otherRing({ shape, score }: Guess, points: readonly Spot[], px: number): Guess | null {
	const as = (one: CleanShape) => ({ name: cleanName(one), shape: one, score: score + OTHER });
	const whole = ringClosed(shape);
	if (whole) return as(whole);
	if (shape.kind !== "ellipse" || !isClosed(shape)) return null;
	const { p, size } = ready(points, px);
	if (far(p[0], last(p)) < Math.max(size * APART.share, px * APART.px)) return null;
	const open = ringOpened(shape, p);
	return isOpenRing(open) && Math.abs(open.sweep ?? 0) < APART.most ? as(open) : null;
}

/** Every kind `points` may be, the likelier first, each once by name; `sure` is how many of the first are to be taken as meant. */
function guesses(points: readonly Spot[], px: number, ways: readonly number[]): Guess[] {
	const hand = ready(points, px);
	const { p, size } = hand;
	if (size < px * 14) return [];
	const out: Guess[] = [];
	const put: Put = (shape, run, said, { rough = 1, ...rest } = {}) => {
		// What a hand's tremble makes of any line counts for nothing.
		const off = more(offBy(shape, run) - px * 1.1) / size;
		out.push({ name: cleanName(shape), shape, score: off * rough + said, ...rest });
	};
	const loop = closedRun(hand, px);
	if (!loop || far(p[0], p[p.length - 1]) > size * 0.5) asOpen(hand, put);
	if (loop) asClosed(hand, loop, ways, put);
	out.sort((a, b) => a.score - b.score);
	const seen = new Set<string>();
	return out.filter((one) => !seen.has(one.name) && seen.add(one.name));
}

export interface Tidied {
	/** The shape most likely meant, or null: the line stays as it is. */
	best: Meant | null;
	/** What else it may be, the likelier first. */
	also: Meant[];
}

/**
 * The clean shape `points`, places in a plane, were meant as. `px` is how
 * large a point of the screen is there, `ways` the angles a line likes to run
 * at, in radians.
 */
export function tidyShape(
	points: readonly Spot[],
	{ px = 1, ways = LIKES }: { px?: number; ways?: readonly number[] } = {},
): Tidied {
	if (points.length < 3) return { best: null, also: [] };
	const all = guesses(points, px, ways);
	const plain = ({ name, shape, score }: Guess): Meant => ({ name, shape, score });
	let top = all.find((one) => !one.doubtful);
	// Nearly round is round.
	if (top?.long !== undefined && top.long < 1.15) {
		const { shape } = top;
		top = all.find((one) => (isClosed(shape) ? one.circle : one.shape.kind === "arc")) ?? top;
	}
	if (!top || top.score > 0.12) return { best: null, also: all.slice(0, 5).map(plain) };
	const other = otherRing(top, points, px);
	const rest = all.filter((one) => one !== top && one.score < 0.2 && one.name !== other?.name);
	return {
		best: { ...plain(top), shape: leaned(top.shape, ways) },
		also: [...(other ? [other] : []), ...rest].slice(0, 4).map(plain),
	};
}
