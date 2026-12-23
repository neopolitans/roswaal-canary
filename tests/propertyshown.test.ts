/**
 * A value set in Properties is shown in its field at once, since canary.386,
 * and put back with a warning if the host refuses it. What can be shown before
 * the host answers is a value of the field's own shape.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { sameShape } from "../src/app/PlaceBrowser.jsx";

describe("a value shown before the host answers", () => {
	it("is one of the field's own shape", () => {
		expect(sameShape(true, false)).toBe(true);
		expect(sameShape(0.5, 0)).toBe(true);
		expect(sameShape("Brick", "")).toBe(true);
		expect(sameShape([255, 0, 0], [1, 2, 3])).toBe(true);
	});

	it("is not one of another shape, which waits for the host", () => {
		expect(sameShape("1", 0)).toBe(false);
		expect(sameShape([1, 2], [1, 2, 3])).toBe(false);
		expect(sameShape(null, "")).toBe(false);
		expect(sameShape({ position: [0, 0, 0] }, { position: [0, 0, 0] })).toBe(false);
	});

	it("is put back, with a warning, when the host refuses the change", () => {
		const text = readFileSync(new URL("../src/app/PlaceBrowser.tsx", import.meta.url), "utf8");
		const refused = text.indexOf("onRefused?.(");
		expect(refused).toBeGreaterThan(0);
		// The shown value goes whatever the answer: the host's value, or the old one back.
		expect(text.indexOf("setShown(null);", refused)).toBeGreaterThan(refused);
		const app = readFileSync(new URL("../src/app/App.tsx", import.meta.url), "utf8");
		// Properties, its pinned windows and docked pins, and Properties with several picked.
		expect(app.split('notify(title, message, "warning")').length - 1).toBe(4);
	});
});
