/**
 * Where things are while they move, worked out before anything does.
 *
 * Every surface goes from one box to another, each of its edges by the same
 * share of its way at the same moment. So neighbours that move together keep
 * their gap the whole way, and whether two of them ever lie over each other is
 * known beforehand. `settled` is that rule (the author, 27 Dec 2026): at no
 * moment does a motion lay one surface over another, and one that would is in
 * its place at once instead.
 *
 * Plain numbers, with no page in them: `motion.ts` reads and moves the page.
 */

export interface Box {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

/** A surface on its way: `from` where it is seen, `to` where it is going. */
export interface Track {
	from: Box;
	to: Box;
	/** What it is to the change: there before and after, new, or on its way out. */
	is: "moved" | "new" | "gone";
	/** A little past its place, where it is before it clicks back into it. */
	peak?: Box;
}

/** The box `share` of the way from one to the other: 0 to 1. */
export const between = (a: Box, b: Box, share: number): Box => ({
	left: a.left + (b.left - a.left) * share,
	top: a.top + (b.top - a.top) * share,
	right: a.right + (b.right - a.right) * share,
	bottom: a.bottom + (b.bottom - a.bottom) * share,
});

/** Boxes on the page are read to a part of a pixel: less than this is touching, and not lying over. */
const TOUCH = 0.75;

/** Whether two boxes have something of the page between them both. One with no size has nothing. */
export const cross = (a: Box, b: Box): boolean =>
	Math.min(a.right, b.right) - Math.max(a.left, b.left) > TOUCH &&
	Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > TOUCH;

/** All of the page that a surface is in as it goes. */
export const swept = ({ from, to }: Pick<Track, "from" | "to">): Box => ({
	left: Math.min(from.left, to.left),
	top: Math.min(from.top, to.top),
	right: Math.max(from.right, to.right),
	bottom: Math.max(from.bottom, to.bottom),
});

const MOMENTS = 24;

/** Whether two on their way, or one and one that stands, lie over each other at some moment, though they do not at rest. */
export function clash(a: Track, b: Track): boolean {
	if (!cross(swept(a), swept(b))) return false;
	// As the page has them when all is over, they are its own business.
	if (a.is !== "gone" && b.is !== "gone" && cross(a.to, b.to)) return false;
	for (let i = 0; i <= MOMENTS; i++) {
		const share = i / MOMENTS;
		if (cross(between(a.from, a.to, share), between(b.from, b.to, share))) return true;
	}
	return false;
}

/** Of two that would lie over each other, the one that is in its place at once: what goes first, then what is new. */
const YIELDS = { gone: 0, new: 1, moved: 2 } as const;

/**
 * Those of `tracks` that may move, with `standing` where they are: none of
 * them ever lies over another, or over what stands. The rest are to be in
 * their places at once, and are counted as standing there.
 */
export function settled<T extends Track>(tracks: readonly T[], standing: readonly Box[]): Set<T> {
	const may = new Set(tracks);
	const rest: Track[] = standing.map((at) => ({ from: at, to: at, is: "moved" }));
	const home = (one: T) => {
		may.delete(one);
		if (one.is !== "gone") rest.push({ from: one.to, to: one.to, is: "moved" });
	};
	for (let again = true; again; ) {
		again = false;
		for (const one of [...may]) {
			if (rest.some((other) => clash(one, other))) {
				home(one);
				again = true;
				continue;
			}
			const other = [...may].find((it) => it !== one && clash(one, it));
			if (!other) continue;
			home(YIELDS[one.is] <= YIELDS[other.is] ? one : other);
			again = true;
		}
	}
	return may;
}

// -- a column, whose surfaces push each other ------------------------------------------

/** One surface of a column, where it was and where it is; either may be missing. */
export interface Stacked {
	was?: Box;
	now?: Box;
}

export type Edge = "left" | "right" | "top" | "bottom";

/** Beyond a screen's edge by this much, so that no shadow is left of it. */
const OUT = 14;

/** `box` moved out past `edge`, by all of its size and `more`. */
export function outside(box: Box, edge: Edge, more = 0): Box {
	const wide = box.right - box.left + OUT + more;
	const tall = box.bottom - box.top + OUT + more;
	const [x, y] = { left: [-wide, 0], right: [wide, 0], top: [0, -tall], bottom: [0, tall] }[edge];
	return { left: box.left + x, top: box.top + y, right: box.right + x, bottom: box.bottom + y };
}

/** `box` shut against its side `edge`: a drawer that opens from there. */
export const shutAt = (box: Box, edge: Edge): Box => ({
	...box,
	...(edge === "left" ? { right: box.left } : {}),
	...(edge === "right" ? { left: box.right } : {}),
	...(edge === "top" ? { bottom: box.top } : {}),
	...(edge === "bottom" ? { top: box.bottom } : {}),
});

/**
 * How a column goes from what it was to what it is, each in the order of the
 * page. One that is new opens between its neighbours, and one that has gone
 * shuts between them, so that the gap is the same at every moment. A column
 * that is all new comes in from `edge`, and one that is all gone goes there.
 */
export function stack(column: readonly Stacked[], edge: Edge): Track[] {
	const stays = column.some(({ was, now }) => was && now);
	/** One that is missing at an end, squeezed between those that are there at both. */
	const squeezed = (i: number, at: "was" | "now", own: Box): Box => {
		const other = at === "was" ? "now" : "was";
		const beside = (all: readonly Stacked[]) => all.find(({ was, now }) => was && now);
		const over = beside(column.slice(0, i).reverse());
		const under = beside(column.slice(i + 1));
		const top = over ? over[at]!.bottom + (own.top - over[other]!.bottom) : own.top;
		return {
			left: own.left,
			right: own.right,
			top,
			bottom: under ? under[at]!.top - (under[other]!.top - own.bottom) : top,
		};
	};
	return column.flatMap(({ was, now }, i): Track[] => {
		if (was && now) return [{ from: was, to: now, is: "moved" }];
		if (now)
			return [{ from: stays ? squeezed(i, "was", now) : outside(now, edge), to: now, is: "new" }];
		if (was)
			return [{ from: was, to: stays ? squeezed(i, "now", was) : outside(was, edge), is: "gone" }];
		return [];
	});
}

// -- a little past its place, and a click into it -----------------------------------------

export type Curve = readonly [x1: number, y1: number, x2: number, y2: number];

/**
 * How a tool clicks in: quick and past its place, then back with a short, firm
 * stop, as a drawer catches. Once only, and in the time it had without.
 */
export const CLICK: { at: number; past: Curve; back: Curve } = {
	at: 0.64,
	past: [0.2, 0.72, 0.36, 1],
	back: [0.55, 0, 0.3, 1],
};
export const curveOf = (curve: Curve): string => `cubic-bezier(${curve.join(", ")})`;

/** How far along a curve is at `time`, both from 0 to 1. */
export function curveAt([x1, y1, x2, y2]: Curve, time: number): number {
	const on = (a: number, b: number, t: number) =>
		3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
	let [low, high] = [0, 1];
	for (let i = 0; i < 30; i++) {
		const mid = (low + high) / 2;
		if (on(x1, x2, mid) < time) low = mid;
		else high = mid;
	}
	return on(y1, y2, (low + high) / 2);
}

/** `from`, then `past`, then `to`, as something that clicks in has them at `time`. */
export const clicked = (from: number, past: number, to: number, time: number): number =>
	time < CLICK.at
		? from + (past - from) * curveAt(CLICK.past, time / CLICK.at)
		: past + (to - past) * curveAt(CLICK.back, (time - CLICK.at) / (1 - CLICK.at));

/** Where a track with a `peak` is seen at `time`, from 0 to 1. */
export const clickedBox = ({ from, to, peak = to }: Track, time: number): Box => ({
	left: clicked(from.left, peak.left, to.left, time),
	top: clicked(from.top, peak.top, to.top, time),
	right: clicked(from.right, peak.right, to.right, time),
	bottom: clicked(from.bottom, peak.bottom, to.bottom, time),
});

export const shifted = (box: Box, x: number, y: number): Box => ({
	left: box.left + x,
	top: box.top + y,
	right: box.right + x,
	bottom: box.bottom + y,
});

const within = (box: Box, view: Box): boolean =>
	box.left >= view.left &&
	box.top >= view.top &&
	box.right <= view.right &&
	box.bottom <= view.bottom;

/** How finely the room for a click is tried: so many steps from all of it to none. */
const TRIES = 16;

/**
 * `tracks` as far past their places as there is room for, and all by the same
 * share of what each asks for, so that a change clicks as one: as far as the
 * one with the least room can go, or not at all. Past their places none comes
 * to lie over another, or over what stands, or out of `view`; and nor does any
 * on its way.
 */
export function roomToClick<T extends Track>(
	tracks: readonly T[],
	standing: readonly Box[],
	view: Box,
): T[] {
	const asks = tracks.some(({ peak, to }) => peak && !same(peak, to));
	for (let left = TRIES; asks && left > 0; left--) {
		const out = tracks.map((one) => ({
			...one,
			peak: one.peak && between(one.to, one.peak, left / TRIES),
		}));
		if (clicksFree(out, standing, view)) return out;
	}
	return tracks.map((one) => ({ ...one, peak: undefined }));
}

const same = (a: Box, b: Box): boolean =>
	a.left === b.left && a.top === b.top && a.right === b.right && a.bottom === b.bottom;

function clicksFree(tracks: readonly Track[], standing: readonly Box[], view: Box): boolean {
	// The whole of each way, as far as its peak: those that go farther must not meet on it either.
	const legs = tracks.map(({ from, to, peak = to, is }): Track => ({ from, to: peak, is }));
	return tracks.every(({ to, peak = to }, i) => {
		if (!within(peak, view) && within(to, view)) return false;
		const a = legs[i];
		if (
			standing.some(
				(at) => !cross(to, at) && (cross(peak, at) || clash(a, { from: at, to: at, is: "moved" })),
			)
		)
			return false;
		return tracks.every(
			(other, k) =>
				k <= i ||
				cross(to, other.to) ||
				!(
					cross(peak, other.to) ||
					cross(to, other.peak ?? other.to) ||
					cross(peak, other.peak ?? other.to) ||
					// Two that pass each other do so without a click as well: tiles of one bar.
					(clash(a, legs[k]) &&
						!clash({ ...tracks[i], peak: undefined }, { ...other, peak: undefined }))
				),
		);
	});
}
