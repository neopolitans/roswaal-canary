/**
 * The grid that shows where a line will be: the ways a sheet put there by
 * hand may face, and how it is moved. What a line would be drawn on without
 * one is `drawing.ts`'s to say (`begun`); what is drawn of it is `overlay.ts`'s.
 * Shapes and Sketches share it.
 */

import type { Vec } from "../../../../core/flow/recipe.js";
import { aheadOf, offOf, shareOf, stoodBack } from "../../../../core/sketches/stood.js";
import type { Sheet } from "./drawing.js";
import {
	add,
	between,
	cross,
	dot,
	length,
	onPlane,
	scaled,
	sub,
	unit,
	type V3,
} from "./strokes.js";

const UP: Vec = [0, 1, 0];
/** Two that differ less than this are one way to face; and one seen more edge on is none to draw on. */
const ALIKE = 0.985;
const EDGE_ON = 0.04;
/** How far off it may be, studs. */
export const REACHES = { least: 1, most: 2000 };
/** Straight down, as near as the camera goes to it. */
const DOWN = Math.PI / 2 - 0.001;
/** So many steps of the snap at a time: as many as are no more than this share of how far off it is. */
const AT_ONCE = [1, 2, 5, 10, 20, 50, 100, 200];
const SHARE = 0.04;
/** How much further each step of a wheel puts it, with no snap. */
const STEP = 1.06;

const isAlong = (n: V3, axis: 0 | 1 | 2) => Math.abs(n[axis]) > 0.9995;

/** What a sheet that faces `n` is called, for a camera so far `back` from it. */
export const sheetName = (n: V3, back: V3): string =>
	Math.abs(n[1]) > 0.95
		? "Level"
		: Math.abs(n[2]) > 0.97
			? "Front"
			: Math.abs(n[0]) > 0.97
				? "Side"
				: Math.abs(dot(n, back)) > 0.999
					? "Facing you"
					: Math.abs(n[1]) > 0.2
						? "Slope"
						: "Upright";

/** The sheet after `from`, through the same place: level, along the world's ways, facing you, and the face that is there. */
export function nextSheet(
	from: Sheet,
	{ eye, back, face }: { eye: V3; back: V3; face: V3 | null },
): Sheet {
	const { p, n } = from;
	const ways: Vec[] = [];
	for (const way of [UP, [0, 0, 1], [1, 0, 0], back, face] as (V3 | null)[]) {
		if (!way || ways.some((one) => Math.abs(dot(one, way)) > ALIKE)) continue;
		ways.push(unit(way));
	}
	const own = ways.findIndex((way) => Math.abs(dot(way, n)) > ALIKE);
	const out = unit(sub(eye, p));
	for (let i = 1; i <= ways.length; i++) {
		const way = ways[(own + i + ways.length) % ways.length];
		if (Math.abs(dot(way, n)) < ALIKE && Math.abs(dot(way, out)) > EDGE_ON) return { p, n: way };
	}
	return from;
}

/** The hand's place on it: the eye, and the way into the view there. */
export interface Along {
	eye: V3;
	dir: V3;
}

/** How far off `sheet` is there, studs; null where it is not seen. */
export function farOf({ p, n }: Sheet, { eye, dir }: Along): number | null {
	const at = onPlane(eye, dir, p, n);
	return at && aheadOf(length(sub(at, eye)));
}

/** `sheet` moved until it is `far` off there. With a `snap` one square to the world lies on its steps. */
export function sheetAt(sheet: Sheet, { eye, dir }: Along, far: number, snap: number): Sheet {
	const p = add(eye, unit(dir), between(far, REACHES.least, REACHES.most) + stoodBack());
	const axis = ([0, 1, 2] as const).find((q) => isAlong(sheet.n, q));
	if (snap > 0 && axis !== undefined) p[axis] = Math.round(p[axis] / snap) * snap;
	return { p, n: sheet.n };
}

/**
 * `sheet` so many `steps` further off, or nearer for less than none: each a
 * step of the `snap`, several from afar, or with none a share of how far off
 * it is there.
 */
export function pushed(sheet: Sheet, along: Along, steps: number, step: number): Sheet {
	const { p, n } = sheet;
	const near = offOf(farOf(sheet, along) ?? 0) * SHARE;
	const snap = step * (AT_ONCE.filter((many) => many * step <= near).at(-1) ?? 1);
	const { eye } = along;
	if (snap <= 0) {
		const far = farOf(sheet, along);
		return far === null ? sheet : sheetAt(sheet, along, shareOf(far, STEP ** steps), 0);
	}
	const off = dot(sub(eye, p), n);
	const away = off < 0 ? 1 : -1;
	const axis = ([0, 1, 2] as const).find((q) => isAlong(n, q));
	let by = away * steps * snap;
	if (axis !== undefined) {
		// From between two of them, the first step is to the one that is there.
		const at = p[axis] / snap;
		const goes = Math.sign(n[axis]) * Math.sign(by);
		const next = goes > 0 ? Math.floor(at + 1e-6) : Math.ceil(at - 1e-6);
		by = Math.sign(n[axis]) * ((next + goes * Math.abs(steps)) * snap - p[axis]);
	}
	const left = Math.abs(off - by);
	const crosses = Math.sign(off - by) !== Math.sign(off);
	if (crosses || left < 0.5 || left > REACHES.most + stoodBack()) return sheet;
	return { p: add(p, n, by), n };
}

/** The way along a sheet and the way up it, both 1 long: its lines go as the world's do. */
export function linesOn(n: V3, back: V3): { x: Vec; y: Vec } {
	if (Math.abs(n[1]) > 0.95) {
		const x = unit(sub([1, 0, 0], scaled(n, n[0])));
		return { x, y: cross(n, x) as Vec };
	}
	const x = unit(cross(UP, dot(n, back) < 0 ? scaled(n, -1) : n)) as Vec;
	return { x, y: unit(cross(dot(n, back) < 0 ? scaled(n, -1) : n, x)) as Vec };
}
/** Where on it its lines are counted from: below the middle of the world, so that they lie on its steps. */
export const countedFrom = ({ p, n }: Sheet): Vec => scaled(n, dot(p, n)) as Vec;

/** Where the camera looks at it from, square to it and as far off as it is there. */
export function squareOn(sheet: Sheet, along: Along, back: V3) {
	const { eye, dir } = along;
	const at = onPlane(eye, dir, sheet.p, sheet.n);
	if (!at) return null;
	const n = dot(sub(eye, at), sheet.n) < 0 ? scaled(sheet.n, -1) : sheet.n;
	// Looked at from above or below, what is up in the view stays up.
	const level = Math.abs(n[1]) > 0.95;
	const right = level ? unit(cross(UP, back)) : unit(cross(UP, n));
	return {
		target: at,
		yaw: Math.atan2(-right[2], right[0]),
		pitch: between(Math.asin(between(n[1], -1, 1)), -DOWN, DOWN),
		dist: Math.max(2, aheadOf(length(sub(at, eye)))),
	};
}

const KEY = "roswaal.shapes.grid";
export function keptGrid(): boolean {
	try {
		return localStorage.getItem(KEY) === "on";
	} catch {
		return false;
	}
}
export function keepGrid(on: boolean): void {
	try {
		localStorage.setItem(KEY, on ? "on" : "off");
	} catch {
		// Storage that refuses: it lasts as long as the page.
	}
}
