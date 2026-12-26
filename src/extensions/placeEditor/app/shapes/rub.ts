/**
 * Rubbing out: what is under the hand goes from a line, and what is left of
 * it stays as it looked, each part a line of its own with the widths and the
 * colours it had there.
 */

import { hex } from "../../../../core/flow/along.js";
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

/**
 * What is left of `f` once everything within `reach` studs of `at` has gone,
 * both of the world: itself where nothing is, one line, two, or none.
 */
export function rubbed(f: PathShape, at: V3, reach: number): PathShape[] {
	const line = lineThrough(f);
	const gone = line.map((p) => length(sub(p, at)) < reach);
	if (!gone.includes(true)) return [f];
	const far = shares(line);
	const loop = isClosed(f);
	const last = line.length - 1;
	const runs: [from: number, to: number][] = [];
	for (let i = 0; i <= last; i++) {
		if (gone[i]) continue;
		const from = i;
		while (i < last && !gone[i + 1]) i++;
		runs.push([from, i]);
	}
	// Round a loop the run at the end goes on into the one at the start.
	const first = runs[0];
	const end = runs[runs.length - 1];
	if (loop && runs.length > 1 && first[0] === 0 && end[1] === last) {
		runs.pop();
		runs[0] = [end[0] - last, first[1]];
	}
	return runs.flatMap(([from, to]) => {
		const wide = (far[Math.max(0, to)] ?? 0) - (from < 0 ? far[from + last] - 1 : far[from]);
		if (to - from < 2 || wide <= 0) return [];
		const pts = pointsBetween(f, from, to, last);
		if (pts.length < 2) return [];
		const { closed: _, on: __, id: ___, parted: ____, ...rest } = f;
		const start = from < 0 ? far[from + last] - 1 : far[from];
		return [{ ...rest, pts, s: loopStyle(f, start, far[to]) }];
	});
}

/** As `styleBetween`, for a run that may begin before the start of a loop. */
function loopStyle(f: PathShape, a: number, b: number): PathStyle {
	if (a >= 0) return styleBetween(f, a, b);
	// Two runs' styles would have to be joined: near enough, the longer one's.
	return -a > b ? styleBetween(f, 1 + a, 1) : styleBetween(f, 0, b);
}

/** The points of `f` from one place of its line to another, with one put at each end. */
function pointsBetween(f: PathShape, from: number, to: number, last: number): PathPoint[] {
	const wrap = (i: number) => ((i % last) + last) % last;
	const pointAt = (i: number): PathPoint => {
		const at = i >= 0 && i <= last ? i : wrap(i);
		const n = f.pts.length;
		if (at % LINE_STEPS === 0) return f.pts[(at / LINE_STEPS) % n];
		const { shape, part } = pointAdded(f, at);
		return (shape as PathShape).pts[part];
	};
	const out: PathPoint[] = [pointAt(from)];
	for (let i = Math.floor(from / LINE_STEPS) * LINE_STEPS + LINE_STEPS; i < to; i += LINE_STEPS)
		if (i > from) out.push(pointAt(i));
	out.push(pointAt(to));
	return out;
}
