/**
 * Where things that hang by cords of their own go, one after another. The
 * line a hand draws under a roof dips into every hollow between the rafters
 * and comes back; nobody hangs lanterns so. Here it is drawn on the one
 * surface those are about, as the eye saw it, and run evenly along that: as
 * high as each other or as the hand rose, whatever is above them. The row as
 * a whole is moved and spread a little, so that more of it is under wood and
 * less in the hollows.
 */

import { add, cross, dot, length, sub, unit } from "./hang.js";
import type { Hang, PathStyle, Tips, Vec } from "./recipe.js";
import { holdTip, tipWidth } from "./tips.js";

/** How much wider the gaps may be than a brush has them, to come under wood; and how far a row is moved for it, of a gap. */
const WIDER = 1.45;
const MOVED = 1 / 3;
/** Lower than the rest about it by no more than this is no hollow, studs. */
const FLUSH = 0.12;
/** What hangs is this far under the wood beside it, studs. */
export const CLEAR = 0.05;
/** Under so much of a rise, in studs and as a slope, it is level. */
const LEVEL = { studs: 0.6, slope: 0.03 };
/** The same of what is seen, of how long that is. */
const AS_SEEN = 0.04;
/** Off a straight line by no more, in studs or of how long it is, a hand meant one. */
const STRAIGHT = { studs: 0.5, share: 0.03 };
/** Off a straight rise by more than this, it goes up and down as the hand did, evened out over so many studs. */
const BENT = { studs: 1.2, over: 8 };

/** How long each tip is along the line at the size its style has, and what is left between two of them. */
export function pitchOf({ tips, w1 }: Pick<PathStyle, "tips" | "w1">): {
	long: number[];
	gap: number;
} {
	const { list, gap = 0 } = tips as Tips;
	const by = w1 / tipWidth(tips as Tips);
	const long = list.map((tip) => holdTip(tip, tips as Tips).box[2] * by);
	return { long, gap: (gap * long.reduce((a, b) => a + b, 0)) / long.length };
}

type Flat = readonly [x: number, z: number];
const between = (a: number, b: number, k: number) => a + (b - a) * k;
const lerp = (a: Vec, b: Vec, k: number): Vec => [
	between(a[0], b[0], k),
	between(a[1], b[1], k),
	between(a[2], b[2], k),
];

/** `y` over the plan as the plane nearest to all of `at`, those far off it counting for little; as level as they let it be. */
function planeOf(at: readonly Vec[]): (x: number, z: number) => number {
	const weigh = at.map(() => 1);
	let [cx, cz, cy, gx, gz] = [0, 0, 0, 0, 0];
	for (let pass = 0; pass < 6; pass++) {
		const all = weigh.reduce((a, b) => a + b, 0);
		const mean = (q: 0 | 1 | 2) => at.reduce((sum, p, i) => sum + p[q] * weigh[i], 0) / all;
		[cx, cy, cz] = [mean(0), mean(1), mean(2)];
		let [xx, xz, zz, xy, zy] = [0, 0, 0, 0, 0];
		at.forEach((p, i) => {
			const [x, y, z] = [p[0] - cx, p[1] - cy, p[2] - cz];
			const w = weigh[i];
			xx += w * x * x;
			xz += w * x * z;
			zz += w * z * z;
			xy += w * x * y;
			zy += w * z * y;
		});
		// Along a straight line nothing says how it slopes to the sides: then it does not.
		const stiff = (xx + zz) * 0.02 + 1e-6;
		const [a, d] = [xx + stiff, zz + stiff];
		const det = a * d - xz * xz;
		gx = (xy * d - zy * xz) / det;
		gz = (zy * a - xy * xz) / det;
		at.forEach((p, i) => {
			const off = Math.abs(p[1] - cy - gx * (p[0] - cx) - gz * (p[2] - cz));
			weigh[i] = 1 / Math.max(0.1, off);
		});
	}
	return (x, z) => cy + gx * (x - cx) + gz * (z - cz);
}

/** The line nearest to all of `ys` over `xs`, those far off it counting for little. */
function lineOf(xs: readonly number[], ys: readonly number[]): (x: number) => number {
	const weigh = xs.map(() => 1);
	const spread = [...ys].sort((a, b) => a - b);
	const hair = Math.max(1e-9, (spread[spread.length - 1] - spread[0]) * 0.02);
	let [mx, my, slope] = [0, 0, 0];
	for (let pass = 0; pass < 12; pass++) {
		const all = weigh.reduce((a, b) => a + b, 0);
		mx = xs.reduce((sum, x, i) => sum + x * weigh[i], 0) / all;
		my = ys.reduce((sum, y, i) => sum + y * weigh[i], 0) / all;
		const over = xs.reduce((sum, x, i) => sum + weigh[i] * (x - mx) ** 2, 0);
		slope = over ? xs.reduce((sum, x, i) => sum + weigh[i] * (x - mx) * (ys[i] - my), 0) / over : 0;
		ys.forEach((y, i) => {
			weigh[i] = 1 / Math.max(hair, Math.abs(y - my - slope * (xs[i] - mx)));
		});
	}
	return (x) => my + slope * (x - mx);
}

/**
 * `at` as one straight line, where `eye` saw the hand draw one: null where it
 * did not. What is under the hand may be a rafter at one place and a wall far
 * behind it at the next, but how near a straight line is goes evenly across
 * what is seen (as one over how far off it is), and most of it says how.
 */
export function straightAsSeen(at: readonly Vec[], eye: Vec): Vec[] | null {
	const rays = at.map((p) => sub(p, eye));
	const ahead = unit(rays.reduce((sum, ray) => add(sum, unit(ray)), [0, 0, 0]));
	const page = (ray: Vec) => {
		const deep = dot(ray, ahead);
		return {
			deep,
			off: sub(
				ray.map((v) => v / deep),
				ahead,
			),
		};
	};
	const seen = rays.map(page);
	if (seen.some(({ deep }) => !(deep > 0.01))) return null;
	const long = sub(seen[seen.length - 1].off, seen[0].off);
	const wide = length(long);
	if (wide < 1e-4) return null;
	const x = unit(long);
	const y = cross(ahead, x);
	const us = seen.map(({ off }) => dot(off, x));
	const vs = seen.map(({ off }) => dot(off, y));
	const level = lineOf(us, vs);
	if (vs.some((v, i) => Math.abs(v - level(us[i])) > wide * AS_SEEN)) return null;
	const near = lineOf(
		us,
		seen.map(({ deep }) => 1 / deep),
	);
	if (us.some((u) => !(near(u) > 1e-6))) return null;
	return us.map((u) => {
		const ray = add(add(ahead, x, u), y, level(u));
		return add(eye, ray, 1 / near(u));
	});
}

/** `at` on the surface that all of it is about, where `eye` saw each; straight up or down onto it without one. */
function onOne(at: readonly Vec[], eye: Vec | undefined): Vec[] {
	const high = planeOf(at);
	return at.map((p) => {
		const plain: Vec = [p[0], high(p[0], p[2]), p[2]];
		if (!eye) return plain;
		// How far over the surface each end of the way from the eye is: where that is nothing between them.
		const from = eye[1] - high(eye[0], eye[2]);
		const to = p[1] - high(p[0], p[2]);
		const far = Math.hypot(...sub(p, eye));
		const k = from / (from - to);
		// Seen along the surface there is no telling where on it that is.
		if (!Number.isFinite(k) || Math.abs(from) < far * 0.04 || Math.abs(k - 1) * far > 8)
			return plain;
		return lerp(eye, p, k);
	});
}

/** A way through places, seen from above, by how far along it is; on past its ends as it was going. */
class Run {
	readonly far: number[] = [0];
	constructor(readonly at: readonly Vec[]) {
		for (let i = 1; i < at.length; i++)
			this.far.push(this.far[i - 1] + Math.hypot(at[i][0] - at[i - 1][0], at[i][2] - at[i - 1][2]));
	}
	get long(): number {
		return this.far[this.far.length - 1];
	}
	private span(t: number): number {
		const { far } = this;
		let i = 1;
		while (i < far.length - 1 && far[i] < t) i++;
		return i;
	}
	place(t: number): Vec {
		const { at, far } = this;
		const i = this.span(t);
		return lerp(at[i - 1], at[i], (t - far[i - 1]) / (far[i] - far[i - 1] || 1));
	}
	/** The way to its right there, one long. */
	side(t: number): Flat {
		const [a, b] = [this.place(t - 0.5), this.place(t + 0.5)];
		const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
		return [-(b[2] - a[2]) / l, (b[0] - a[0]) / l];
	}
}

/** `at` with what is shorter than about `wide` studs evened out, its ends where they were. */
function smoothed(at: readonly Vec[], wide: number): Vec[] {
	const run = new Run(at);
	const n = Math.min(400, Math.max(2, Math.round(run.long / 0.25)));
	let all = Array.from({ length: n + 1 }, (_, i) => run.place((run.long * i) / n));
	const reach = Math.round((wide * n) / (run.long || 1));
	for (let pass = 0; pass < 2; pass++)
		all = all.map((_, i) => {
			const r = Math.min(reach, i, n - i);
			let sum: Vec = [0, 0, 0];
			for (let j = i - r; j <= i + r; j++) sum = add(sum, all[j]);
			return [sum[0] / (2 * r + 1), sum[1] / (2 * r + 1), sum[2] / (2 * r + 1)];
		});
	return all;
}

/** `at` along one straight line, as seen from above, where a hand that shakes was drawing one. */
function straightened(at: readonly Vec[]): readonly Vec[] {
	const [a, b] = [at[0], at[at.length - 1]];
	const long = Math.hypot(b[0] - a[0], b[2] - a[2]);
	if (long < 1) return at;
	const way: Flat = [(b[0] - a[0]) / long, (b[2] - a[2]) / long];
	const off = at.map((p) => (p[2] - a[2]) * way[0] - (p[0] - a[0]) * way[1]);
	const mean = off.reduce((sum, v) => sum + v, 0) / off.length;
	if (off.some((v) => Math.abs(v - mean) > Math.max(STRAIGHT.studs, long * STRAIGHT.share)))
		return at;
	return at.map((p, i) => [p[0] + way[1] * (off[i] - mean), p[1], p[2] - way[0] * (off[i] - mean)]);
}

/** `ys` at places `ts`, as one level or one rise; or evened out, where they go up and down. */
function risen(ts: readonly number[], ys: readonly number[]): number[] {
	const n = ts.length;
	const [mt, my] = [ts, ys].map((list) => list.reduce((a, b) => a + b, 0) / n);
	const over = ts.reduce((sum, t) => sum + (t - mt) ** 2, 0);
	let slope = over ? ts.reduce((sum, t, i) => sum + (t - mt) * (ys[i] - my), 0) / over : 0;
	const whole = Math.abs(ts[n - 1] - ts[0]);
	if (Math.abs(slope) < LEVEL.slope || Math.abs(slope) * whole < LEVEL.studs) slope = 0;
	const line = ts.map((t) => my + slope * (t - mt));
	const off = ys.map((y, i) => Math.abs(y - line[i])).sort((a, b) => a - b);
	// Rafters and a beam or two do not make it uneven: most of it has to be.
	if (off[Math.floor(n * 0.6)] < BENT.studs) return line;
	return ts.map((t) => {
		let [sum, all] = [0, 0];
		ts.forEach((other, j) => {
			const w = Math.max(0, 1 - Math.abs(other - t) / BENT.over);
			sum += ys[j] * w;
			all += w;
		});
		return sum / all;
	});
}

/** `at` as high as each other or in one rise, `down` under that: for a line whose corners are to stay. */
export function levelled(at: readonly Vec[], down: number): Vec[] {
	const { far } = new Run(at);
	const high = risen(
		far,
		at.map((p) => p[1]),
	);
	return at.map((p, i) => [p[0], high[i] - down, p[2]]);
}

/** A row chosen: from how far along the run, how many, how wide its gaps, and how far to the side. */
interface Row {
	from: number;
	n: number;
	gap: number;
	aside: number;
}

/** The middles of `n` things from `from` on, `gap` between them. */
function middles(long: readonly number[], { from, n, gap }: Row): number[] {
	const out: number[] = [];
	for (let i = 0, t = from; i < n; i++) {
		const span = long[i % long.length] + gap;
		out.push(t + span / 2);
		t += span;
	}
	return out;
}
const rowLong = (long: readonly number[], n: number, gap: number) =>
	Array.from({ length: n }, (_, i) => long[i % long.length] + gap).reduce((a, b) => a + b, 0);

/** The row of all that could be that is the most under wood, the least moved for it. `quick`: as it is while it is drawn. */
function rowUnder(
	run: Run,
	style: PathStyle,
	look: ((p: Vec) => number | null) | null,
	quick: boolean,
): Row {
	const { long, gap } = pitchOf(style);
	const whole = run.long;
	let most = 1;
	while (most < 2000 && rowLong(long, most + 1, gap) <= whole + 1e-6) most++;
	/** The gap that has `n` of them reach from end to end. */
	const filling = (n: number) => gap + (whole - rowLong(long, n, gap)) / n;
	const plain: Row = { from: 0, n: most, gap: Math.max(gap, filling(most)), aside: 0 };
	plain.from = (whole - rowLong(long, most, plain.gap)) / 2;
	if (!look || gap <= 0 || quick) return plain;

	const move = gap * MOVED;
	const step = Math.max(0.1, whole / 500);
	const asides = [0, -0.5, 0.5, -1, 1].map((k) => k * move);
	const count = Math.ceil((whole + move * 2) / step);
	const wood = asides.map((aside) => {
		const high = Array.from({ length: count + 1 }, (_, i) => {
			const t = i * step - move;
			const [p, side] = [run.place(t), run.side(t)];
			const y = look([p[0] + side[0] * aside, p[1], p[2] + side[1] * aside]);
			return y === null ? Number.POSITIVE_INFINITY : y - p[1];
		});
		const about = Math.ceil((long[0] + gap) / 2 / step);
		return high.map((y, i) => {
			let low = y;
			for (let j = Math.max(0, i - about); j <= Math.min(count, i + about); j++)
				low = Math.min(low, high[j]);
			return Number.isFinite(y) && y - low < FLUSH;
		});
	});
	let best = plain;
	let score = Number.NEGATIVE_INFINITY;
	const pitch = whole / most;
	const weigh = (row: Row, a: number, spare: number) => {
		const on = middles(long, row).filter((t) => wood[a][Math.round((t + move) / step)]).length;
		const now =
			on / row.n -
			(0.04 * Math.abs(row.from - spare / 2)) / pitch -
			(0.08 * Math.max(0, spare)) / pitch -
			(0.06 * Math.abs(row.aside)) / move -
			0.1 * (row.gap / gap - 1);
		if (now > score + 1e-9) [best, score] = [row, now];
	};
	// A row may be a little shorter than what was drawn, to have the wood's own measure.
	for (let n = most; n >= Math.max(1, most - 12); n--) {
		const fill = Math.max(gap, filling(n));
		if (n < most && fill > gap * WIDER) break;
		const tight = Math.max(gap, fill - (pitch * 0.9) / n);
		for (let g = 0; g <= 24; g++) {
			const wide = between(fill, tight, g / 24);
			const spare = whole - rowLong(long, n, wide);
			for (let from = -move; from <= spare + move + 1e-9; from += Math.max(0.08, step))
				asides.forEach((aside, a) => {
					weigh({ from, n, gap: wide, aside }, a, spare);
				});
			if (fill - tight < 1e-9) break;
		}
	}
	return best;
}

export interface Rowed {
	/** The points of the line the row is on, in the world, as high as the tops of what hangs there. */
	at: Vec[];
	/** How many times as wide its gaps are as its style has them. */
	even: number;
}

/**
 * `at`, the places of a line, as a row. `on`: what it was drawn on. `over`:
 * how high the row is at a place of a floor's; `look`: how high what is above
 * a place is; `wall`: it stays as near to that as it is.
 */
export function rowOf(
	at: readonly Vec[],
	style: PathStyle,
	how: {
		on: "ceiling" | "floor" | "wall" | "air";
		look: ((p: Vec) => number | null) | null;
		eye?: Vec;
		quick?: boolean;
	},
): Rowed {
	const { long } = style.hang as Hang;
	const { on, look, eye, quick = false } = how;
	const { long: each, gap } = pitchOf(style);
	const flat = on === "ceiling" || on === "floor";
	const seen = flat ? ((eye && straightAsSeen(at, eye)) ?? onOne(at, eye)) : at;
	const run = new Run(straightened(smoothed(seen, on === "ceiling" ? 2.5 : 1)));
	const row = rowUnder(run, style, on === "wall" ? null : look, quick);
	const whole = rowLong(each, row.n, row.gap);
	const n = Math.max(1, Math.min(120, Math.round(whole / 2)));
	const ts = Array.from({ length: n + 1 }, (_, i) => row.from + (whole * i) / n);
	const places = ts.map((t) => {
		const p = run.place(t);
		const [x, z] = run.side(t);
		return [p[0] + x * row.aside, p[1], p[2] + z * row.aside] as Vec;
	});
	const line = risen(
		ts,
		places.map((p) => p[1]),
	);
	if (look && on !== "air") {
		// As far under what most of them are under as a cord is long: those lower have shorter ones.
		const mids = middles(each, row);
		/** How much higher than the row what is above `t` is. */
		const over = (t: number): number | null => {
			const p = run.place(t);
			const [x, z] = run.side(t);
			const y = look([p[0] + x * row.aside, p[1], p[2] + z * row.aside]);
			const k = Math.max(0, Math.min(n, ((t - row.from) / whole) * n));
			const i = Math.min(n - 1, Math.floor(k));
			return y === null ? null : y - between(line[i], line[i + 1], k - i);
		};
		const heights = mids.flatMap((t) => over(t) ?? []);
		// Before a wall most of it may have nothing above: that hangs from arms, where the hand was.
		if (heights.length > (on === "wall" ? row.n / 2 : 0)) {
			const at = (list: number[], share: number) =>
				list.sort((a, b) => a - b)[Math.floor(list.length * share)];
			// And under what they would else be partly in, but for a beam here and there.
			const clear = mids.map((t, i) => {
				const half = each[i % each.length] / 2;
				return Math.min(
					...[-half, 0, half].map((off) => over(t + off) ?? Number.POSITIVE_INFINITY),
				);
			});
			const under = Math.min(at(heights, 0.25) - long, at(clear, 0.2) - CLEAR);
			const by = on === "ceiling" ? under : Math.min(0, under);
			line.forEach((y, i) => {
				line[i] = y + by;
			});
		}
	}
	return {
		at: places.map((p, i) => [p[0], line[i], p[2]]),
		even: gap > 0 ? row.gap / gap : 1,
	};
}

/** Which of what hangs at `heads` there is no room for beside those before it, as seen from above, where the line comes back to where it was. */
export function crowded(
	heads: readonly Vec[],
	tips: readonly number[],
	style: PathStyle,
	up: Vec,
	even: number,
): number[] {
	const { long, gap } = pitchOf(style);
	const kept: number[] = [];
	return heads.flatMap((head, i) => {
		const near = kept.some((j) => {
			const off = sub(head, heads[j]);
			const flat = Math.sqrt(Math.max(0, dot(off, off) - dot(off, up) ** 2));
			return flat < (long[tips[i]] + long[tips[j]]) / 2 + Math.max(0, gap * even * 0.6);
		});
		if (near) return [i];
		kept.push(i);
		return [];
	});
}
