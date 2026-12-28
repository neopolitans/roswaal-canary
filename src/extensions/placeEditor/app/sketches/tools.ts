/** What Sketch draws with: each kind of line with a size, a strength and a colour of its own, kept in this browser. */

import { luminance, rgbOfHexText } from "../../../../app/colourMath.js";
import { LINE_KINDS, type LineKind } from "../../../../core/sketches/sketch.js";
import { between } from "../shapes/strokes.js";
import type { Pencil } from "./stroke.js";

/** The least and the most a line is across, in pixels, and strong. */
export const SIZES: readonly [number, number] = [1, 160];
export const STRENGTHS: readonly [number, number] = [0.05, 1];

export type SketchTool = LineKind | "rub" | "edit";
/** Those that draw. */
export const draws = (tool: SketchTool): tool is LineKind => tool !== "rub" && tool !== "edit";
export type Pencils = Readonly<Record<LineKind, Pencil>>;

/** As each starts. A pencil and ink are dark, a highlighter is not, and a wash is a shade. */
const FIRST: Pencils = {
	pencil: { kind: "pencil", colour: "#23282f", size: 4, strong: 1 },
	ink: { kind: "ink", colour: "#23282f", size: 9, strong: 1 },
	highlight: { kind: "highlight", colour: "#ffcf6e", size: 24, strong: 0.7 },
	wash: { kind: "wash", colour: "#5b6470", size: 80, strong: 1 },
};

/** The two a pencil and ink start in: over a bright scene, and over a dark one. */
const DARK = FIRST.pencil.colour;
const LIGHT = "#fbfaf6";
/**
 * The first colour, which nobody has picked: the one of the two that shows on
 * what is behind it. `behind`: how bright that is, 0 to 1 (`luminance`).
 */
export const firstColour = (behind: number): string => {
	const over = (colour: string) => contrastOf(luminance(rgbOfHexText(colour) ?? [0, 0, 0]), behind);
	return over(LIGHT) > over(DARK) ? LIGHT : DARK;
};
const contrastOf = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
/** `pencils` with that for the two that are dark or light, and the others as they are. */
export const inFirstColour = (pencils: Pencils, behind: number): Pencils => {
	const colour = firstColour(behind);
	return {
		...pencils,
		pencil: { ...pencils.pencil, colour },
		ink: { ...pencils.ink, colour },
	};
};

const KEY = "roswaal.sketches.tools";
/** Where the pencil alone was kept before there were others. */
const ONCE = "roswaal.sketches.pencil";

function read(from: unknown, first: Pencil): Pencil {
	const { colour, size, strong } = (from ?? {}) as Partial<Record<keyof Pencil, unknown>>;
	return {
		kind: first.kind,
		colour: typeof colour === "string" && /^#[0-9a-f]{6}$/.test(colour) ? colour : first.colour,
		size: typeof size === "number" && size > 0 ? between(size, ...SIZES) : first.size,
		strong: typeof strong === "number" && strong > 0 ? between(strong, ...STRENGTHS) : first.strong,
	};
}

export interface ToolsKept {
	pencils: Pencils;
	/** What lines are drawn on, and how far the place steps back behind them: the session's to know. */
	on?: unknown;
	fade: number;
	/** A colour has been picked, or a line drawn in the first one: it is not chosen for anyone again. */
	chosen: boolean;
}

export function keptTools(): ToolsKept {
	try {
		const from = JSON.parse(localStorage.getItem(KEY) ?? "null");
		const once = from ?? { pencil: JSON.parse(localStorage.getItem(ONCE) ?? "null") };
		const pencils = Object.fromEntries(
			LINE_KINDS.map((kind) => [kind, read(once?.[kind], FIRST[kind])]),
		) as Record<LineKind, Pencil>;
		const fade = typeof once?.fade === "number" ? between(once.fade, 0, FADES) : 0;
		// Kept before this was: chosen, where one is not as it started.
		const chosen =
			once?.chosen === true ||
			(once?.chosen === undefined &&
				(["pencil", "ink"] as const).some((kind) => pencils[kind].colour !== DARK));
		return { pencils, on: once?.on ?? once?.pencil?.on, fade, chosen };
	} catch {
		// Storage that refuses, or something else's: as they start.
		return { pencils: FIRST, fade: 0, chosen: false };
	}
}
export function keepTools({ pencils, on, fade, chosen }: ToolsKept): void {
	try {
		localStorage.setItem(KEY, JSON.stringify({ ...pencils, on, fade, chosen }));
	} catch {
		// Storage that refuses: it lasts as long as the page.
	}
}
/** The most the place steps back: some of it is always there to draw from. */
export const FADES = 0.9;
