/**
 * How the colour picker is set and what it remembers, in this browser: the
 * wheel, how the Pencil drags, how numbers are shown, and the colours picked
 * lately and saved. Every picker open shares them, and Settings shows the
 * first two.
 */

import { useSyncExternalStore } from "react";

import { addRecent, type Rgb, SAVED_COLOURS, sameRgb } from "./colourMath.js";
import type { PaletteOrder } from "./colourNames.js";
import { LUAU_WAYS, type LuauWay, VALUE_WAYS, type ValueWay } from "./colourText.js";

export const WHEELS = [
	["disc", "Disc"],
	["ring", "Ring + triangle"],
	["square", "Square + sliders"],
] as const;
export type WheelKind = (typeof WHEELS)[number][0];

export const PEN_WAYS = [
	["light", "Light is fine"],
	["fine", "Always fine"],
	["direct", "Direct"],
] as const;
export type PenWay = (typeof PEN_WAYS)[number][0];

export const SWATCH_ROWS = [
	["recent", "Recent"],
	["place", "Place"],
	["saved", "Saved"],
] as const;
export type SwatchRow = (typeof SWATCH_ROWS)[number][0];

export interface ColourPrefs {
	wheel: WheelKind;
	pen: PenWay;
	/** How the numbers are shown, and whether RGB's are from 0 to 1. */
	way: ValueWay;
	one: boolean;
	luau: LuauWay;
	order: PaletteOrder;
	row: SwatchRow;
	/** The hue and saturation sliders are out under a wheel that has none. */
	steps: boolean;
}

export const COLOUR_PREFS: ColourPrefs = {
	wheel: "disc",
	pen: "light",
	way: "rgb",
	one: false,
	luau: "rgb",
	order: "hue",
	row: "recent",
	steps: false,
};

const PREFS_KEY = "roswaal.colourPicker";
const RECENT_KEY = "roswaal.recentColours";
const SAVED_KEY = "roswaal.savedColours";

const among = <T extends string>(all: readonly (readonly [T, ...unknown[]])[], value: unknown) =>
	all.find(([one]) => one === value)?.[0];

/** What is stored, with whatever is not one of ours as it starts. */
export function readPrefs(stored: unknown): ColourPrefs {
	const from = (typeof stored === "object" && stored ? stored : {}) as Record<string, unknown>;
	return {
		wheel: among(WHEELS, from.wheel) ?? COLOUR_PREFS.wheel,
		pen: among(PEN_WAYS, from.pen) ?? COLOUR_PREFS.pen,
		way:
			typeof from.way === "string" && Object.hasOwn(VALUE_WAYS, from.way)
				? (from.way as ValueWay)
				: COLOUR_PREFS.way,
		one: from.one === true,
		luau: among(LUAU_WAYS, from.luau) ?? COLOUR_PREFS.luau,
		order: from.order === "index" || from.order === "all" ? from.order : COLOUR_PREFS.order,
		row: among(SWATCH_ROWS, from.row) ?? COLOUR_PREFS.row,
		steps: from.steps === true,
	};
}

/** A stored list of colours: those of it that are ones. */
export function readColours(stored: unknown): Rgb[] {
	if (!Array.isArray(stored)) return [];
	return stored
		.filter(
			(c): c is number[] =>
				Array.isArray(c) && c.length === 3 && c.every((n) => Number.isFinite(n) && n >= 0),
		)
		.map((c) => [c[0], c[1], c[2]] as Rgb);
}

const load = (key: string): unknown => {
	try {
		return JSON.parse(localStorage.getItem(key) ?? "null");
	} catch {
		return null;
	}
};
const keep = (key: string, value: unknown) => {
	try {
		localStorage.setItem(key, JSON.stringify(value));
	} catch {
		// Private browsing or a full store: it holds until the page goes.
	}
};

interface Kept {
	prefs: ColourPrefs;
	recent: readonly Rgb[];
	saved: readonly Rgb[];
}
let now: Kept | null = null;
const listeners = new Set<() => void>();

const read = (): Kept => {
	now ??= {
		prefs: readPrefs(load(PREFS_KEY)),
		recent: readColours(load(RECENT_KEY)),
		saved: readColours(load(SAVED_KEY)),
	};
	return now;
};
const change = (to: Partial<Kept>) => {
	now = { ...read(), ...to };
	for (const listener of listeners) listener();
};

export function setColourPrefs(to: Partial<ColourPrefs>): void {
	const prefs = { ...read().prefs, ...to };
	change({ prefs });
	keep(PREFS_KEY, prefs);
}

/** Picked: the front of the recent colours. */
export function keepRecentColour(rgb: readonly number[]): void {
	const recent = addRecent(readColours(load(RECENT_KEY)), rgb);
	change({ recent });
	keep(RECENT_KEY, recent);
}

/** Saved, or, saved already, taken out. */
export function toggleSavedColour(rgb: readonly number[]): void {
	const was = readColours(load(SAVED_KEY));
	const saved = was.some((c) => sameRgb(c, rgb))
		? was.filter((c) => !sameRgb(c, rgb))
		: addRecent(was, rgb, SAVED_COLOURS);
	change({ saved });
	keep(SAVED_KEY, saved);
}

const subscribe = (listener: () => void) => {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
};

export const useColourPrefs = (): Kept => useSyncExternalStore(subscribe, read, read);
