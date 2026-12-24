/**
 * The painted looks' test switches (the Rendering panel's Tests: Tight
 * strokes and the rest) as the page has them, and their guard: once the GPU
 * refuses a frame, is lost, or falls seconds behind while one has been
 * drawing, every one that has drawn is off until the page is opened again.
 *
 * Kept for the page and not the view: a view made again on a new device
 * would else begin again with what lost the last one. A depth of field path
 * that was refused every frame, with nothing to stop it, ran an iPad hot
 * (6 Dec 2026).
 */

import { featureOn, type RenderFeatures } from "./renderFeatures.js";

/** The switches, each by the name the panel gives it. */
export const PAINT_TESTS = {
	strokesTightTest: "Tight strokes",
	oilSmallTest: "Oil: small shader",
	oilHalfTest: "Oil: half-size paint",
	paintRestTest: "Rest painted views",
} as const satisfies Partial<Record<keyof RenderFeatures, string>>;

export type PaintTest = keyof typeof PAINT_TESTS;

/** How long the GPU may take over a frame drawn with one, in ms, before the frame counts as late. */
export const PAINT_TEST_LATE = 1000;

const off = new Set<PaintTest>();
const drew = new Set<PaintTest>();

/** Whether a switch is on in the panel and not turned off by the guard. */
export function paintTestOn(features: RenderFeatures, test: PaintTest): boolean {
	return featureOn(features, test) && !off.has(test);
}

/** A frame is being drawn with these. */
export function paintTestsDrew(tests: Iterable<PaintTest>): void {
	for (const test of tests) drew.add(test);
}

/**
 * Every switch that has drawn turned off until the page is opened again:
 * what to say of it, or null where none had.
 */
export function dropPaintTests(why: string): string | null {
	const names = [...drew].filter((test) => !off.has(test)).map((test) => PAINT_TESTS[test]);
	for (const test of drew) off.add(test);
	return names.length > 0
		? `Painted look tests turned off until the page is reloaded (${names.join(", ")}): ${why}`
		: null;
}

/** As a page just opened has them: a test's. */
export function forgetPaintTests(): void {
	off.clear();
	drew.clear();
}
