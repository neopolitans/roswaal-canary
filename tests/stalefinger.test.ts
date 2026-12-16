/**
 * A finger whose release never reached the canvas, since canary.377.
 *
 * Double-tapping a Declare Function opens its graph between the second tap's
 * press and its release, and the release did not clear that finger from the
 * canvas's list: every touch after it was a second finger, and one finger
 * pinched the graph. A primary pointer has no other finger on the glass, so a
 * press from one clears the list first. Checked in the source, as the canvases
 * need a browser to run.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Line endings as Git checked them out: CRLF on Windows, LF elsewhere.
const source = (file: string) =>
	readFileSync(new URL(`../src/app/${file}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("a primary finger clears fingers that never lifted", () => {
	it("in the graph canvas, before the new finger is listed, ending any gesture left half-done", () => {
		const text = source("Canvas.tsx");
		const guard = text.indexOf("if (e.isPrimary && touches.current.size > 0)");
		expect(guard).toBeGreaterThan(0);
		const block = text.slice(guard, guard + 200);
		expect(block).toContain("touches.current.clear()");
		expect(block).toContain("endGesture()");
		expect(
			text.indexOf(
				"touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });\n\t\t\t\tif (touches.current.size === 1)",
			),
		).toBeGreaterThan(guard);
	});

	it("in the node map, before a second finger is taken for a pinch", () => {
		const text = source("MapCanvas.tsx");
		const guard = text.indexOf("if (finger && e.isPrimary) touches.current.clear();");
		expect(guard).toBeGreaterThan(0);
		expect(text.indexOf("if (touches.current.size === 2)", guard)).toBeGreaterThan(guard);
	});
});
