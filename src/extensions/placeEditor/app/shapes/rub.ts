/**
 * Rubbing out: the stretches of a line whose pieces the hand touched go from
 * it, and what is left stays as it looked, each part a line of its own with
 * the widths and the colours it had there. Which those are is `rubHand.ts`'s.
 */

import { hungBetween } from "../../../../core/flow/above.js";
import { hex } from "../../../../core/flow/along.js";
import { dabsWithout } from "../../../../core/flow/dabs.js";
import { partedAs } from "../../../../core/flow/partings.js";
import { lineFrames } from "../../../../core/flow/paths.js";
import type {
	ColourStop,
	CurveStop,
	PathPoint,
	PathShape,
	PathStyle,
} from "../../../../core/flow/recipe.js";
import { isClosed, LINE_STEPS, lineThrough, pointAdded } from "./picking.js";
import { stopsOf } from "./sculpture.js";
import { curvesOf, firstCurve } from "./settings.js";
import { length, sub, type V3 } from "./strokes.js";

/** How far along a line, 0 to 1 by its length, each place of `lineThrough` is. */
function shares(line: readonly V3[]): number[] {
	const far = [0];
	for (let i = 1; i < line.length; i++) far.push(far[i - 1] + length(sub(line[i], line[i - 1])));
	const whole = far[far.length - 1] || 1;
	return far.map((d) => d / whole);
}

/** The stops between `a` and `b` of the way, from 0 to 1 again. */
function section<S extends { t: number }>(
	stops: readonly S[],
	a: number,
	b: number,
	mix: (one: S, two: S, k: number) => S,
): S[] {
	const at = (t: number): S => {
		let i = 1;
		while (i < stops.length - 1 && stops[i].t < t) i++;
		const [one, two] = [stops[i - 1], stops[i]];
		const k = Math.min(1, Math.max(0, (t - one.t) / (two.t - one.t || 1)));
		return mix(one, two, k);
	};
	const long = b - a || 1;
	return [
		{ ...at(a), t: 0 },
		...stops
			.filter(({ t }) => t > a + 1e-3 && t < b - 1e-3)
			.map((s) => ({ ...s, t: (s.t - a) / long })),
		{ ...at(b), t: 1 },
	];
}

const byte = (v: number) =>
	Math.round(v * 255)
		.toString(16)
		.padStart(2, "0");
const mixColours = (one: ColourStop, two: ColourStop, k: number): ColourStop => {
	const [a, b] = [hex(one.c), hex(two.c)];
	return { t: 0, c: `#${a.map((v, i) => byte(v + (b[i] - v) * k)).join("")}` };
};
const mixCurves = (one: CurveStop, two: CurveStop, k: number): CurveStop => {
	const e = (one.e ?? 0) + ((two.e ?? 0) - (one.e ?? 0)) * k;
	return { t: 0, v: one.v + (two.v - one.v) * k, ...(e ? { e } : {}) };
};

/** The style of `f` as it is from `a` to `b` of its way. */
function styleBetween(f: PathShape, a: number, b: number): PathStyle {
	const { colours: _, curves: __, taper: ___, ...s } = f.s;
	const curves: Record<string, CurveStop[]> = {};
	for (const key of ["width", "twist", "tip", "thick"]) {
		const has = curvesOf(f)[key];
		// What goes along the line whatever the length is of what is left of it.
		if (!has && (key === "tip" || key === "thick" || (key === "twist" && !s.twist))) continue;
		curves[key] = section(has ?? firstCurve(f, key), a, b, mixCurves);
	}
	const colours = section(stopsOf(f), a, b, mixColours);
	return {
		...s,
		c1: colours[0].c,
		c2: colours[colours.length - 1].c,
		...(colours.length > 2 ? { colours } : {}),
		curves,
	};
}

/** A stretch of a line, as two shares of its length. */
export type Stretch = readonly [from: number, to: number];

/** What a line has pieces on, past whose end a taper leaves it bare, and how much of it each takes; or for one of copies, where each of those is. */
export interface Laid {
	from: number;
	to: number;
	each: number;
	copies?: readonly number[];
}

/** Shorter than this, in how wide the line is, or with fewer pieces than that, what is left is a scrap and goes too. */
const SCRAP = { wide: 1.5, pieces: 3 };

/** `gone` in order, those that meet as one. */
function merged(gone: readonly Stretch[]): [number, number][] {
	const out: [number, number][] = [];
	for (const [a, b] of [...gone].sort((p, q) => p[0] - q[0])) {
		const last = out[out.length - 1];
		if (last && a <= last[1] + 1e-6) last[1] = Math.max(last[1], b);
		else out.push([a, b]);
	}
	return out;
}

/**
 * What is left of `f` without the stretches `gone`: itself where there are
 * none, else each part of it that is more than a scrap.
 */
export function without(
	f: PathShape,
	gone: readonly Stretch[],
	laid: Laid = { from: 0, to: 1, each: 0 },
): PathShape[] {
	const cuts = merged(gone);
	if (cuts.length === 0) return [f];
	if (f.dabs) {
		const left = dabsWithout(f, gone);
		return left ? [left] : [];
	}
	const line = lineThrough(f);
	const far = shares(line);
	const whole = line.reduce((n, p, i) => n + (i ? length(sub(p, line[i - 1])) : 0), 0);
	const loop = isClosed(f);
	const runs: [number, number][] = [];
	let from = 0;
	for (const [a, b] of [...cuts, [1, 1]]) {
		if (a > from + 1e-6) runs.push([from, a]);
		from = Math.max(from, b);
	}
	// Round a loop the run at the end goes on into the one at the start.
	if (loop && runs.length > 0) {
		const [first, last] = [runs[0], runs[runs.length - 1]];
		if (first[0] === 0 && last[1] === 1) {
			runs.pop();
			if (runs.length > 0) runs[0] = [last[0] - 1, first[1]];
		}
	}
	const { w0, w1, w2 } = f.s;
	const wide = Math.max(w0, w1, w2);
	return runs.flatMap(([a, b]) => {
		const long = Math.min(b, laid.to) - Math.max(a, a < 0 ? a : laid.from);
		const short = long * whole < SCRAP.wide * wide;
		// Of lamps in a row two may be all that is left, and are no scrap.
		const few = laid.copies
			? !laid.copies.some((at) => at > a && at < b)
			: long < SCRAP.pieces * laid.each - 1e-6;
		if (short || few) return [];
		const pts = pointsBetween(f, a, b, far);
		if (pts.length < 2) return [];
		const { closed: _, on: __, id: ___, parted: ____, hung: was, ...rest } = f;
		const hung = loop ? was && { tops: was.tops } : hungBetween(was, a, b);
		const part = asLaid(
			f,
			{ ...rest, ...(hung ? { hung } : {}), pts, s: loopStyle(f, a, b) },
			a,
			b,
		);
		return [f.s.locks > 1 && !loop ? partedAs(f, part, a, b) : part];
	});
}

/** Points of a line that is kept as it was laid are no further apart than this, studs, and no more than so many. */
const LAID = { apart: 1.5, most: 80 };

/**
 * `part`, what is left of `f` from `a` to `b`, through where that lay: one that
 * hangs between its ends or climbs in steps would do so from its new ones.
 */
function asLaid(f: PathShape, part: PathShape, a: number, b: number): PathShape {
	const { sag, ...s } = part.s;
	if (a < 0 || !(sag || s.tips?.rise)) return part;
	const [whole] = lineFrames(f, [0]);
	if (!whole) return part;
	const n = Math.min(LAID.most, Math.max(2, Math.ceil(((b - a) * whole.length) / LAID.apart)));
	const frames = lineFrames(
		f,
		Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n),
	);
	const last = part.pts.length - 1;
	return {
		...part,
		s,
		pts: frames.map(({ o }, i) => {
			// What its points have of their own, by the nearest of them.
			const { sharp: _, ...own } = part.pts[Math.round((i / n) * last)];
			return { ...own, p: o };
		}),
	};
}

/** As `styleBetween`, for a run that may begin before the start of a loop. */
function loopStyle(f: PathShape, a: number, b: number): PathStyle {
	if (a >= 0) return styleBetween(f, a, b);
	// Two runs' styles would have to be joined: near enough, the longer one's.
	return -a > b ? styleBetween(f, 1 + a, 1) : styleBetween(f, 0, b);
}

/** The points of `f` from one share of its line to another, with one put at each end; `far`: the share of each place of `lineThrough`. */
function pointsBetween(f: PathShape, a: number, b: number, far: readonly number[]): PathPoint[] {
	const last = far.length - 1;
	const n = f.pts.length;
	/** Which place of the line a share is, between two of them too: before its start for one under 0. */
	const placeOf = (share: number): number => {
		const s = share < 0 ? share + 1 : share;
		let i = 1;
		while (i < last && far[i] < s) i++;
		const k = Math.min(1, Math.max(0, (s - far[i - 1]) / (far[i] - far[i - 1] || 1)));
		return i - 1 + k - (share < 0 ? last : 0);
	};
	const pointAt = (i: number): PathPoint => {
		const at = i < 0 ? i + last : i;
		if (at % LINE_STEPS === 0) return f.pts[(at / LINE_STEPS) % n];
		const { shape, part } = pointAdded(f, at);
		return (shape as PathShape).pts[part];
	};
	const [from, to] = [placeOf(a), placeOf(b)];
	const out: PathPoint[] = [pointAt(from)];
	// Its own points between, but for one all but at an end.
	for (let i = Math.ceil(from / LINE_STEPS) * LINE_STEPS; i < to - 0.5; i += LINE_STEPS)
		if (i > from + 0.5) out.push(pointAt(i));
	out.push(pointAt(to));
	return out;
}
