/** Notices: which presses are theirs, and where they stand while somebody draws. */

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { isForNotice } from "../src/app/Toast.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const css = readFileSync(path.join(ROOT, "src/app/theme.css"), "utf8")
	.replaceAll("\r\n", "\n")
	.replace(/\/\*[\s\S]*?\*\//g, "");

/** What `selector` is given, by itself or, with `width`, in a window so wide. */
function given(selector: string, width?: number): Record<string, string> {
	const out: Record<string, string> = {};
	const take = (text: string) => {
		for (const [, of, body] of text.matchAll(/([^{}]+)\{([^{}]*)\}/g))
			if (of.trim() === selector)
				for (const [, name, value] of body.matchAll(/([\w-]+):\s*([^;]+);/g)) out[name] = value;
	};
	if (width === undefined) take(css.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, ""));
	else
		for (const [, side, px, body] of css.matchAll(
			/@media \((min|max)-width: (\d+)px\) \{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}/g,
		))
			if (side === "min" ? width >= Number(px) : width <= Number(px)) take(body);
	return out;
}

const at = { x: 500, y: 90 };

describe("a press on a notice", () => {
	it("is its own where it is let go of about where it began", () => {
		expect(isForNotice(true, at, at, false)).toBe(true);
		expect(isForNotice(true, at, { x: 504, y: 87 }, false)).toBe(true);
	});

	it("is none that goes on: a stroke of somebody's who writes over it", () => {
		expect(isForNotice(true, at, { x: 512, y: 90 }, false)).toBe(false);
		expect(isForNotice(true, at, { x: 500, y: 60 }, false)).toBe(false);
	});

	it("is none from the moment it begins to go, however it comes", () => {
		expect(isForNotice(false, at, at, false)).toBe(false);
		expect(isForNotice(false, at, at, true)).toBe(false);
	});

	it("is a key's wherever that says it was", () => {
		expect(isForNotice(true, at, { x: 0, y: 0 }, true)).toBe(true);
	});

	it("goes through the layer it is in, and through one that nothing opens", () => {
		expect(given(".toast-layer")["pointer-events"]).toBe("none");
		expect(given(".toast")["pointer-events"]).toBeUndefined();
		expect(given(".toast.toast-clickable")["pointer-events"]).toBe("auto");
	});

	it("goes through the card of what the place loads as that fades", () => {
		expect(given(".vp-assets.vp-assets-fading")["pointer-events"]).toBe("none");
	});
});

describe("where a notice stands", () => {
	const DRAWS = ":root[data-view-mode] .toast-layer";
	const PRESSED = ":root[data-view-mode] .toast.toast-clickable:not(.warn)";

	it("is under the top row in Build and in a graph", () => {
		expect(given(".toast-layer").top).toContain("--chrome-top");
	});

	it("is in the top row beside the modes in Sculpt and Sketch, where nobody draws", () => {
		for (const width of [1180, 1280, 1914]) {
			const { top, left, right } = given(DRAWS, width);
			expect(top).not.toContain("--chrome-top");
			expect(top).toContain("--edge");
			expect(left).toMatch(/^calc\(50% \+ \d+px\)$/);
			expect(right).toBeDefined();
			expect(given(PRESSED, width)).toEqual({});
		}
	});

	it("stays under it in a narrower window, and lines go through all but what went wrong", () => {
		for (const width of [1179, 1024, 390]) {
			expect(given(DRAWS, width)).toEqual({});
			expect(given(PRESSED, width)["pointer-events"]).toBe("none");
		}
	});
});
