/**
 * How a line goes towards its ends, laid out flat to be drawn on: its three
 * sizes, start, middle and end, and how far in each taper goes. What of the
 * drawing a press is on, and what dragging that does to the style.
 */

import type { PathStyle, Taper } from "../../../../core/flow/recipe.js";
import { taperAt } from "../../../../core/flow/taper.js";
import { between } from "./strokes.js";

/** Which size is set, with what each is called in a style. */
export type EndsOf = "width" | "thick";
const KEYS = { width: ["w0", "w1", "w2"], thick: ["thick0", "thick", "thick2"] } as const;
export const ENDS_RANGE: Record<EndsOf, readonly [least: number, most: number]> = {
	width: [0.05, 12],
	thick: [0.05, 3],
};
/** Start, middle and end. */
export type EndAt = 0 | 1 | 2;

/** A line with no taper goes to its ends in thirds: near enough, this. */
const THIRDS = { long: 0.33, shape: 0.5 };
export const taperOf = ({ taper }: PathStyle): Taper => taper ?? { start: THIRDS, end: THIRDS };
export const endsAlike = ({ taper }: PathStyle): boolean => !!taper && !taper.end;

/** The three sizes. */
export function endSizes(s: PathStyle, of: EndsOf): [number, number, number] {
	const [a, b, c] = KEYS[of];
	const middle = s[b];
	const first = s[a] ?? middle;
	return [first, middle, endsAlike(s) ? first : (s[c] ?? middle)];
}

const tidy = (v: number) => Math.round(v * 1000) / 1000;

/** `s` with one of the three sizes `v`: both ends, where they are alike. */
export function withEnd(s: PathStyle, of: EndsOf, at: EndAt, v: number): PathStyle {
	const size = tidy(between(v, ...ENDS_RANGE[of]));
	const next = { ...s, [KEYS[of][at]]: size };
	return endsAlike(s) && at !== 1 ? { ...next, [KEYS[of][at ? 0 : 2]]: size } : next;
}

/** `s` with the taper at one end so long, as a share of the line, or as fine or blunt as `shape`. */
export function withTaper(
	s: PathStyle,
	at: EndAt,
	patch: { long?: number; shape?: number },
): PathStyle {
	const taper = taperOf(s);
	const which = at === 2 && taper.end ? "end" : "start";
	const was = taper[which] ?? taper.start;
	const next = {
		...was,
		...(patch.shape === undefined ? {} : { shape: tidy(between(patch.shape, 0, 1)) }),
	};
	if (patch.long !== undefined) {
		// A share of the line from now on, where it was in studs.
		delete next.studs;
		next.long = tidy(between(patch.long, 0, 1));
	}
	return { ...s, taper: { ...taper, [which]: next } };
}

/** Both ends as the start is, or each by itself. */
export function linkedEnds(s: PathStyle, on: boolean): PathStyle {
	const { start, end = start } = taperOf(s);
	if (!on) return { ...s, w2: s.w0, thick2: s.thick0, taper: { start, end } };
	return { ...s, w2: s.w0, thick2: s.thick0, taper: { start } };
}

/** The drawing, for a box so many pixels wide and tall. */
export interface EndsView {
	width: number;
	height: number;
	sizes: readonly [number, number, number];
	/** How wide the most of the box is, in studs: kept while a hand is on it. */
	top: number;
	/** How much of the line each taper takes. */
	longs: readonly [number, number];
	shapes: readonly [number, number];
}
const SIDE = 16;
const EDGE = 12;
/** A taper in studs is drawn as this much of the line, whose length is not known. */
const IN_STUDS = 0.3;

export function endsView(
	s: PathStyle,
	of: EndsOf,
	width: number,
	height: number,
	top?: number,
): EndsView {
	const sizes = endSizes(s, of);
	const { start, end = start } = taperOf(s);
	const long = ({ long, studs }: Taper["start"]) => (studs ? IN_STUDS : long);
	const both = Math.max(1, long(start) + long(end));
	return {
		width,
		height,
		sizes,
		top: top ?? Math.max(...sizes) * 1.25,
		longs: [long(start) / both, long(end) / both],
		shapes: [start.shape, end.shape],
	};
}

/** Where a place along the line and a size are in the box: the upper edge of it. */
export const endsX = ({ width }: EndsView, t: number): number => SIDE + t * (width - SIDE * 2);
export const endsY = ({ height, top }: EndsView, v: number): number =>
	height / 2 - (v / top) * (height / 2 - EDGE);
/** How low the marks of the tapers are. */
export const taperY = ({ height }: EndsView): number => height - 14;

/** The size at `t` of the way along. */
export function endsAt({ sizes, longs, shapes }: EndsView, t: number): number {
	const [from, middle, to] = sizes;
	if (t < longs[0]) return from + (middle - from) * taperAt(t / longs[0], shapes[0]);
	if (t > 1 - longs[1]) return to + (middle - to) * taperAt((1 - t) / longs[1], shapes[1]);
	return middle;
}

/** What is dragged: one of the sizes, or how far a taper goes. */
export interface EndsGrip {
	at: EndAt;
	what: "size" | "long";
}

/** What a press at `x`, `y` is on, within `reach` pixels or so; null for nothing. */
export function endsGrip(view: EndsView, x: number, y: number, reach: number): EndsGrip | null {
	let best: EndsGrip | null = null;
	let least = reach * 1.6;
	([0, 1, 2] as const).forEach((at) => {
		const across = endsX(view, at / 2) - x;
		const up = endsY(view, view.sizes[at]);
		// The lower edge of the line as well, a little less gladly.
		const far = Math.min(
			Math.hypot(across, up - y),
			Math.hypot(across, (view.height - up - y) * 1.5),
		);
		if (far < least) {
			least = far;
			best = { at, what: "size" };
		}
	});
	([0, 2] as const).forEach((at) => {
		const t = at === 0 ? view.longs[0] : 1 - view.longs[1];
		const far = Math.hypot(endsX(view, t) - x, taperY(view) - y);
		if (far < Math.min(least, reach)) {
			least = far;
			best = { at, what: "long" };
		}
	});
	return best;
}

/** `s`, as it was when `grip` was pressed at `from`, with that dragged to `to`. `view` is of then. */
export function endsDragged(
	s: PathStyle,
	of: EndsOf,
	view: EndsView,
	{ at, what }: EndsGrip,
	from: readonly [number, number],
	to: readonly [number, number],
): PathStyle {
	if (what === "long") {
		const by = (to[0] - from[0]) / (view.width - SIDE * 2);
		return withTaper(s, at, { long: view.longs[at / 2] + (at === 0 ? by : -by) });
	}
	const out = from[1] > view.height / 2 ? to[1] - from[1] : from[1] - to[1];
	return withEnd(s, of, at, view.sizes[at] + (out * view.top) / (view.height / 2 - EDGE));
}
