/**
 * Where the touch controls stand once a user has arranged them: each kept as
 * a distance from its two nearest edges, so it stays under the same thumb on
 * a resized, rotated or different screen, and put in the nearest clear place
 * wherever that spot is off the screen or taken.
 *
 * Pure, so it is tested without a page. TouchLayout.tsx measures the page and
 * draws what this answers.
 */

/** The move stick, the look stick, and Up and Down as one pair. */
export type TouchControl = "move" | "look" | "rise";
export const TOUCH_CONTROLS: readonly TouchControl[] = ["move", "look", "rise"];

/** A box in the view, in pixels from its top left. */
export interface Box {
	x: number;
	y: number;
	w: number;
	h: number;
}

export type Boxes = Record<TouchControl, Box>;

/** A control's place: how far its own edges are from the area's nearest two. */
export interface Anchor {
	h: "left" | "right";
	x: number;
	v: "top" | "bottom";
	y: number;
}

export type Arrangement = Record<TouchControl, Anchor>;

/** One arrangement held upright and one sideways; without one, the default. */
export type ScreenShape = "upright" | "sideways";
export type Arrangements = Partial<Record<ScreenShape, Arrangement>> & {
	/** Up and Down on a phone held sideways, whose sticks are where the thumbs land (sideways.ts). */
	rails?: Anchor;
};

/** Between a control being moved and what it may not cover. */
export const CLEAR = 8;
/** How far one nudge moves a control. */
export const NUDGE = 8;

const within = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v));

/** `box` moved wholly inside `area`; against its head and left where it has not the room. */
function inside(box: Box, area: Box): Box {
	return {
		...box,
		x: within(box.x, area.x, Math.max(area.x, area.x + area.w - box.w)),
		y: within(box.y, area.y, Math.max(area.y, area.y + area.h - box.h)),
	};
}

/** Whether `box` is wholly in `area` and at least `gap` from everything `taken`. */
export function isClear(box: Box, area: Box, taken: readonly Box[], gap = 0): boolean {
	// A hair's grace: a page zoomed in lays out in fractions of a pixel.
	const near = gap - 0.5;
	return (
		box.x >= area.x - 0.5 &&
		box.y >= area.y - 0.5 &&
		box.x + box.w <= area.x + area.w + 0.5 &&
		box.y + box.h <= area.y + area.h + 0.5 &&
		taken.every(
			(t) =>
				box.x >= t.x + t.w + near ||
				box.x + box.w <= t.x - near ||
				box.y >= t.y + t.h + near ||
				box.y + box.h <= t.y - near,
		)
	);
}

/**
 * The clear place nearest to where `box` is, or null where there is none. The
 * nearest is always level with the box, or against an edge of the area or of
 * something taken, so only those are tried.
 */
export function nearestClear(box: Box, area: Box, taken: readonly Box[], gap = CLEAR): Box | null {
	const at = inside(box, area);
	if (isClear(at, area, taken, gap)) return at;
	const xs = [at.x, area.x, area.x + area.w - box.w];
	const ys = [at.y, area.y, area.y + area.h - box.h];
	for (const t of taken) {
		xs.push(t.x - gap - box.w, t.x + t.w + gap);
		ys.push(t.y - gap - box.h, t.y + t.h + gap);
	}
	let best: Box | null = null;
	let least = Number.POSITIVE_INFINITY;
	for (const x of xs)
		for (const y of ys) {
			const d = Math.hypot(x - box.x, y - box.y);
			const tried = { ...box, x, y };
			if (d < least && isClear(tried, area, taken, gap)) {
				best = tried;
				least = d;
			}
		}
	return best;
}

/**
 * `box` one nudge along, `dx` or `dy` of -1 or 1: past anything in the way, to
 * the first clear place that way; where it is, with none.
 */
export function nudged(box: Box, dx: number, dy: number, area: Box, taken: readonly Box[]): Box {
	const reach = dx !== 0 ? area.w : area.h;
	for (let d = NUDGE; d < reach + NUDGE; d += NUDGE) {
		const next = inside({ ...box, x: box.x + dx * d, y: box.y + dy * d }, area);
		if ((next.x !== box.x || next.y !== box.y) && isClear(next, area, taken, CLEAR)) return next;
	}
	return box;
}

/** A box as its distances from the area's nearest edges, in whole pixels. */
export function anchorOf(box: Box, area: Box): Anchor {
	const left = box.x - area.x;
	const right = area.x + area.w - box.x - box.w;
	const top = box.y - area.y;
	const bottom = area.y + area.h - box.y - box.h;
	return {
		h: left <= right ? "left" : "right",
		x: Math.max(0, Math.round(Math.min(left, right))),
		v: top < bottom ? "top" : "bottom",
		y: Math.max(0, Math.round(Math.min(top, bottom))),
	};
}

/** Where an anchor puts a control of this size, on or off the screen. */
export function boxAt(anchor: Anchor, size: { w: number; h: number }, area: Box): Box {
	return {
		x: anchor.h === "left" ? area.x + anchor.x : area.x + area.w - anchor.x - size.w,
		y: anchor.v === "top" ? area.y + anchor.y : area.y + area.h - anchor.y - size.h,
		w: size.w,
		h: size.h,
	};
}

/** Every control's box as the anchors keep it. */
export function anchorsOf(boxes: Boxes, area: Box): Arrangement {
	return {
		move: anchorOf(boxes.move, area),
		look: anchorOf(boxes.look, area),
		rise: anchorOf(boxes.rise, area),
	};
}

/**
 * Where an arrangement's controls stand on this screen: each where it was put,
 * or in the nearest clear place where that is off the screen or taken, the
 * sticks first. Null where the three do not fit, which is the default's to draw.
 */
export function arranged(
	arrangement: Arrangement,
	sizes: Boxes,
	area: Box,
	taken: readonly Box[],
): Boxes | null {
	const placed: Partial<Boxes> = {};
	const all = [...taken];
	for (const id of TOUCH_CONTROLS) {
		const wanted = boxAt(arrangement[id], sizes[id], area);
		const box = isClear(wanted, area, all)
			? wanted
			: (nearestClear(wanted, area, all) ?? nearestClear(wanted, area, all, 0));
		if (!box) return null;
		placed[id] = box;
		all.push(box);
	}
	return placed as Boxes;
}

// -- kept in the browser ---------------------------------------------------------------

/** Farther from an edge than any screen: such a number was never saved here. */
const FARTHEST = 10_000;

function anchorIn(value: unknown): Anchor | null {
	if (typeof value !== "object" || value === null) return null;
	const { h, x, v, y } = value as Record<string, unknown>;
	if ((h !== "left" && h !== "right") || (v !== "top" && v !== "bottom")) return null;
	const distance = (n: unknown): n is number =>
		typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= FARTHEST;
	return distance(x) && distance(y) ? { h, x, v, y } : null;
}

/** The arrangements a stored text holds: a shape with anything wrong in it is left out, for the default. */
export function readArrangements(text: string | null): Arrangements {
	let stored: unknown;
	try {
		stored = JSON.parse(text ?? "null");
	} catch {
		return {};
	}
	if (typeof stored !== "object" || stored === null) return {};
	const out: Arrangements = {};
	for (const shape of ["upright", "sideways"] as const) {
		const kept = (stored as Record<string, unknown>)[shape];
		if (typeof kept !== "object" || kept === null) continue;
		const { move, look, rise } = kept as Record<string, unknown>;
		const read = { move: anchorIn(move), look: anchorIn(look), rise: anchorIn(rise) };
		if (read.move && read.look && read.rise) out[shape] = read as Arrangement;
	}
	const rails = anchorIn((stored as Record<string, unknown>).rails);
	if (rails) out.rails = rails;
	return out;
}
