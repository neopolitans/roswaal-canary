/** What changes along a shape: smooth lines through points, and colours and numbers between stops. */

import type { ColourStop, CurveStop, Vec } from "./recipe.js";

export const RAD = Math.PI / 180;
export const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));

/** A chance from 0 to 1 that is always the same for `i` and `k`. */
export function chance(i: number, k = 0): number {
	const x = Math.sin(i * 12.9898 + k * 78.233 + 4.1) * 43758.5453;
	return x - Math.floor(x);
}

/** `#rrggbb` as three numbers from 0 to 1. */
export const hex = (c: string): Vec => [
	Number.parseInt(c.slice(1, 3), 16) / 255,
	Number.parseInt(c.slice(3, 5), 16) / 255,
	Number.parseInt(c.slice(5, 7), 16) / 255,
];

/** Numbers at even steps, straight between them. */
export function ease(list: readonly number[], t: number): number {
	const x = clamp(t, 0, 1) * (list.length - 1);
	const i = Math.min(Math.floor(x), list.length - 2);
	return list[i] + (list[i + 1] - list[i]) * (x - i);
}

/** The stop at or before `t`, bar the last. */
function before(stops: readonly { t: number }[], t: number): number {
	let i = 0;
	while (i < stops.length - 2 && stops[i + 1].t < t) i++;
	return i;
}
const between = (a: { t: number }, b: { t: number }, t: number) =>
	clamp((t - a.t) / (b.t - a.t || 1), 0, 1);

/** A curve at `t`, straying as far as its stops let it by `luck`, 0 to 1. */
export function valueAt(stops: readonly CurveStop[], t: number, luck: number): number {
	const i = before(stops, t);
	const a = stops[i];
	const b = stops[i + 1];
	const k = between(a, b, t);
	const ea = a.e ?? 0;
	const e = ea + ((b.e ?? 0) - ea) * k;
	return a.v + (b.v - a.v) * k + (e ? (luck * 2 - 1) * e : 0);
}

/** Round a loop `t` 1 is `t` 0: the last stop is as the first. */
export const met = <S extends { t: number }>(stops: readonly S[]): S[] => [
	...stops.slice(0, -1),
	{ ...stops[0], t: 1 },
];

/**
 * A shape's colours, read once, then asked for at the `t` in `at` at `i`, into
 * `out`. Round a loop the last is as the first, and of two, they go there and
 * back.
 */
export function colourAt(
	s: { c1: string; c2: string; colours?: readonly ColourStop[] },
	loop = false,
): (at: Float64Array, i: number, out: Float64Array) => void {
	const given = s.colours ?? [
		{ t: 0, c: s.c1 },
		{ t: 1, c: s.c2 },
	];
	const [first, second] = given;
	const stops = (
		!loop
			? given
			: given.length > 2
				? met(given)
				: [first, { t: 0.5, c: second.c }, { ...first, t: 1 }]
	).map(({ t, c }) => ({ t, c: hex(c) }));
	return (at, i, out) => {
		const t = at[i];
		const j = before(stops, t);
		const a = stops[j];
		const b = stops[j + 1];
		const k = between(a, b, t);
		for (let q = 0; q < 3; q++) out[q] = a.c[q] + (b.c[q] - a.c[q]) * k;
	};
}

/**
 * `count` steps from 0 to 1 into `out`, one more than there are, even but
 * that each of `marks`, in order and between the two, is one of them: a
 * corner then has a piece's end on it. How many steps that took, which is
 * more where there are more marks.
 */
export function stepsOn(marks: readonly number[], count: number, out: Float64Array): number {
	const n = Math.max(count, marks.length + 1);
	let from = 0;
	let was = 0;
	for (let j = 0; j <= marks.length; j++) {
		const last = j === marks.length;
		const mark = last ? 1 : marks[j];
		// The nearest step to it, with one left at least for each before it and after.
		const at = last ? n : clamp(Math.round(mark * n), from + 1, n - (marks.length - j));
		for (let i = from; i <= at; i++) out[i] = was + ((mark - was) * (i - from)) / (at - from);
		from = at;
		was = mark;
	}
	return n;
}

/**
 * Where on a smooth line through `count` points `t` from 0 to 1 is: which
 * four points it is drawn from, and how much of each. A sharp point stops the
 * smoothing: the line turns a corner there. The point the line starts from
 * counts as the one before it, and the one it ends at as the one after; a
 * loop runs on from its last point into its first.
 */
export class Bend {
	a = 0;
	b = 0;
	c = 0;
	d = 0;
	wa = 0;
	wb = 0;
	wc = 0;
	wd = 0;

	at(count: number, t: number, sharp: (i: number) => boolean, loop = false): this {
		const n = loop ? count : count - 1;
		const x = (loop ? t - Math.floor(t) : clamp(t, 0, 1)) * n;
		const i = Math.min(Math.floor(x), n - 1);
		const j = loop ? (i + 1) % count : i + 1;
		const k = x - i;
		this.b = i;
		this.c = j;
		this.a = sharp(i) ? i : loop ? (i + count - 1) % count : i > 0 ? i - 1 : 0;
		this.d = sharp(j) ? j : loop ? (i + 2) % count : i < n - 1 ? i + 2 : j;
		const k2 = k * k;
		const k3 = k2 * k;
		this.wa = 0.5 * (-k + 2 * k2 - k3);
		this.wb = 0.5 * (2 - 5 * k2 + 3 * k3);
		this.wc = 0.5 * (k + 4 * k2 - 3 * k3);
		this.wd = 0.5 * (-k2 + k3);
		return this;
	}
}

/**
 * How far a stretch of a line already hangs under the straight way between its
 * ends, of how far apart those are: 0 for one that is straight, or goes over
 * it. `at` is a place of it by its number, from `a` to `b`, and `down` the way
 * things fall.
 */
export function dipOf(
	at: (i: number, q: number) => number,
	a: number,
	b: number,
	down: readonly number[],
): number {
	const way = [0, 1, 2].map((q) => at(b, q) - at(a, q));
	const wide = Math.hypot(...way);
	if (wide < 1e-6) return 0;
	const falls = way.reduce((sum, v, q) => sum + v * down[q], 0) / wide;
	// Straight down from the way between them, as far as that is on its slant; one that goes straight down hangs under nothing.
	const slant = 1 - falls * falls;
	if (slant < 0.03) return 0;
	let most = 0;
	for (let i = a + 1; i < b; i++) {
		let along = 0;
		let low = 0;
		for (let q = 0; q < 3; q++) {
			const v = at(i, q) - at(a, q);
			along += (v * way[q]) / wide;
			low += v * down[q];
		}
		most = Math.max(most, (low - along * falls) / slant);
	}
	return most / wide;
}

/** As steep as this is a wall, and not a slope to go up. */
const SHEER = 2.5;

/** A line by distance along it: straight between many points, close enough together to be smooth. */
export class Line {
	length = 0;
	private n = 0;
	private loop = false;
	private points = new Float64Array(0);
	private far = new Float64Array(0);
	private readonly bend = new Bend();
	/** How far along it each sharp point is, 0 to 1, but for its ends. */
	corners: number[] = [];
	/** How far through the points it is drawn from `at` last was, 0 to 1: those are evenly apart in this, whatever they are in studs. */
	through = 0;

	/**
	 * Lets it hang `much` down in the middle of each stretch between two
	 * corners, of how far apart those are, the way `down`. With `lower`, that is
	 * how far each is to hang with what it already does: one drawn hanging as
	 * far or further stays as it was drawn. All of it is then `lower` more.
	 */
	sag(down: readonly number[], much: number, lower?: number): void {
		const { points, far, n } = this;
		const marks = [0, ...this.corners.map((share) => Math.round(this.indexOf(share))), n];
		for (let k = 1; k < marks.length; k++) {
			const [a, b] = [marks[k - 1], marks[k]];
			const long = far[b] - far[a];
			let wide = 0;
			for (let q = 0; q < 3; q++) wide += (points[b * 3 + q] - points[a * 3 + q]) ** 2;
			const more =
				lower === undefined
					? much
					: Math.max(0, much - dipOf((i, q) => points[i * 3 + q], a, b, down)) + lower;
			// A loop's one stretch ends where it began: by half of how far it is round.
			const deep = Math.max(Math.sqrt(wide), this.loop ? long / 2 : 0) * more;
			for (let i = a; i <= b; i++) {
				const t = (far[i] - far[a]) / (long || 1);
				const by = 4 * t * (1 - t) * deep;
				for (let q = 0; q < 3; q++) points[i * 3 + q] += down[q] * by;
			}
		}
		this.measure();
		this.corners = marks.slice(1, -1).map((i) => far[i] / (this.length || 1));
	}

	/**
	 * Lifts it the way `up` so that it climbs as steps `rise` high and `pitch`
	 * long do, from its lower end; how much, at even steps through its points.
	 *
	 * Where it climbs as fast by itself it stays. Before something as steep as a
	 * wall it climbs early enough to come out at the top, twice as steeply if it
	 * must, and there it ends: those are stairs to a ledge.
	 */
	climb(up: readonly number[], rise: number, pitch: number): number[] {
		this.finer(Math.min(20, Math.ceil(this.length / 0.25 / this.n)));
		const { points, n } = this;
		const slope = rise / Math.sqrt(Math.max(pitch, rise * 1.05) ** 2 - rise ** 2);
		const high = Array.from({ length: n + 1 }, (_, i) =>
			up.reduce((sum, v, q) => sum + v * points[i * 3 + q], 0),
		);
		const from = high[n] < high[0] - rise ? n : 0;
		const nth = (k: number) => Math.abs(from - k);
		// How far it is to each from the lower end, seen from above.
		const far = [0];
		let sheer = 0;
		for (let k = 1; k <= n; k++) {
			const [a, b] = [nth(k - 1), nth(k)];
			const more = high[b] - high[a];
			let long = -more * more;
			for (let q = 0; q < 3; q++) long += (points[b * 3 + q] - points[a * 3 + q]) ** 2;
			const on = Math.sqrt(Math.max(0, long));
			far.push(far[k - 1] + on);
			if (more > on * SHEER) sheer += more;
		}
		const top = Math.max(...high);
		const most = sheer > rise && top - high[nth(n)] < rise ? top : Infinity;
		let steep = slope * 2;
		if (sheer > rise)
			for (let k = 1; k <= n; k++)
				steep = Math.max(steep, (high[nth(k)] - high[nth(0)]) / (far[k] || Infinity));
		steep = Math.min(steep, SHEER);
		const least = high.map((_, k) => high[nth(k)]);
		if (sheer > rise)
			for (let k = n - 1; k >= 0; k--)
				least[k] = Math.max(least[k], least[k + 1] - (far[k + 1] - far[k]) * steep);
		// The first step is on the ground: it climbs from the middle of that on.
		const flat = pitch / 2;
		const lifts = new Array<number>(n + 1);
		for (let k = 0, last = -Infinity; k <= n; k++) {
			const on = k ? Math.max(0, far[k] - Math.max(flat, far[k - 1])) : 0;
			last = Math.max(least[k], Math.min(most, last + on * slope));
			lifts[nth(k)] = last - high[nth(k)];
		}
		lifts.forEach((by, i) => {
			for (let q = 0; q < 3; q++) points[i * 3 + q] += up[q] * by;
		});
		const marks = this.corners.map((share) => this.indexOf(share));
		this.measure();
		this.corners = marks.map((i) => this.far[i] / (this.length || 1));
		return lifts;
	}

	/** Has `times` as many points, on the line it was. */
	private finer(times: number): void {
		if (!(times > 1)) return;
		const { n, loop, corners } = this;
		const was = this.points.slice(0, (n + 1) * 3);
		const points = this.room(n * times, loop);
		for (let i = 0; i <= n * times; i++) {
			const a = Math.min(n - 1, Math.floor(i / times));
			const k = i / times - a;
			for (let q = 0; q < 3; q++)
				points[i * 3 + q] = was[a * 3 + q] + (was[a * 3 + 3 + q] - was[a * 3 + q]) * k;
		}
		this.measure();
		this.corners = corners;
	}

	/** Which of its points is `share` of the way along it. */
	private indexOf(share: number): number {
		const d = share * this.length;
		let i = 0;
		while (i < this.n && this.far[i] < d - 1e-9) i++;
		return i;
	}

	/** The smooth line through the first `count` points of `from`, three words each. */
	smooth(from: Float64Array, count: number, sharp: (i: number) => boolean, loop: boolean): void {
		// A sharp point has one of them on it, so that its corner is not cut.
		const spans = loop ? count : count - 1;
		const sharps: number[] = [];
		for (let i = 1; i < (loop ? count : count - 1); i++) if (sharp(i)) sharps.push(i);
		const even = Math.max(24, count * 12);
		const n = sharps.length ? spans * Math.ceil(even / spans) : even;
		const points = this.room(n, loop);
		const { bend } = this;
		for (let i = 0; i <= n; i++) {
			bend.at(count, i / n, sharp, loop);
			for (let q = 0; q < 3; q++)
				points[i * 3 + q] =
					from[bend.a * 3 + q] * bend.wa +
					from[bend.b * 3 + q] * bend.wb +
					from[bend.c * 3 + q] * bend.wc +
					from[bend.d * 3 + q] * bend.wd;
		}
		this.measure();
		this.corners = sharps.map((i) => this.far[(i * n) / spans] / (this.length || 1));
	}

	/** Room for `n` + 1 points, three words each, for a caller to write and then `measure`. */
	room(n: number, loop: boolean): Float64Array {
		if (this.far.length < n + 1) {
			this.points = new Float64Array((n + 1) * 3);
			this.far = new Float64Array(n + 1);
		}
		this.n = n;
		this.loop = loop;
		this.corners = [];
		return this.points;
	}

	measure(): void {
		const { points, far, n } = this;
		far[0] = 0;
		for (let i = 1; i <= n; i++) {
			const x = points[i * 3] - points[i * 3 - 3];
			const y = points[i * 3 + 1] - points[i * 3 - 2];
			const z = points[i * 3 + 2] - points[i * 3 - 1];
			far[i] = far[i - 1] + Math.sqrt(x * x + y * y + z * z);
		}
		this.length = far[n];
	}

	/** The points at `count` + 1 `steps` along it, in order, into `out`, three words each: as `at` one by one, in one walk. */
	walk(steps: Float64Array, count: number, out: Float64Array): void {
		const { far, points, n } = this;
		let a = 1;
		for (let i = 0; i <= count; i++) {
			// Round a loop the last is the first.
			const d = this.loop && i === count ? 0 : steps[i] * this.length;
			if (d === 0) a = 1;
			while (a < n && far[a] < d) a++;
			const k = (d - far[a - 1]) / (far[a] - far[a - 1] || 1);
			for (let q = 0; q < 3; q++) {
				const from = points[a * 3 - 3 + q];
				out[i * 3 + q] = from + (points[a * 3 + q] - from) * k;
			}
		}
	}

	/** How far along it is what is `t` of the way through the points it is drawn from: `through` the other way round. */
	shareOf(t: number): number {
		const x = clamp(t, 0, 1) * this.n;
		const i = Math.min(this.n - 1, Math.floor(x));
		const from = this.far[i];
		return (from + (this.far[i + 1] - from) * (x - i)) / (this.length || 1);
	}

	/** The point `s` of the way along, 0 to 1, into `out` at `o`. */
	at(s: number, out: Float64Array, o: number): void {
		const { far, points } = this;
		const d = (this.loop ? s - Math.floor(s) : clamp(s, 0, 1)) * this.length;
		let a = 1;
		let b = this.n;
		while (a < b) {
			const m = (a + b) >> 1;
			if (far[m] < d) a = m + 1;
			else b = m;
		}
		const k = (d - far[a - 1]) / (far[a] - far[a - 1] || 1);
		for (let q = 0; q < 3; q++) {
			const from = points[a * 3 - 3 + q];
			out[o + q] = from + (points[a * 3 + q] - from) * k;
		}
		this.through = (a - 1 + k) / this.n;
	}
}

/** The way a line goes at `s`, a unit long, into `out` at `o`: from a little before to a little after. */
export function wayAt(line: Line, s: number, step: number, out: Float64Array, o: number): void {
	line.at(s + step, ends, 0);
	line.at(s - step, ends, 3);
	const x = ends[0] - ends[3];
	const y = ends[1] - ends[4];
	const z = ends[2] - ends[5];
	const l = Math.sqrt(x * x + y * y + z * z) || 1;
	out[o] = x / l;
	out[o + 1] = y / l;
	out[o + 2] = z / l;
}
const ends = new Float64Array(6);
