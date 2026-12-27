/**
 * Automatic's choices as Inspect shows them: what was measured and chosen in
 * this place, with the times behind each.
 */

import { describe, expect, it } from "vitest";

import {
	type AutomaticChoices,
	automaticLines,
} from "../src/extensions/placeEditor/app/viewport/automaticLines.js";

const base: AutomaticChoices = {
	backend: "WebGPU",
	fellBackWhy: null,
	quality: { auto: true, level: 10 },
	depth: { chosen: null, averages: null, kept: false },
	lamps: { lights: 0, mode: "full" },
	dynamic: null,
};
const lines = (over: Partial<AutomaticChoices>) =>
	Object.fromEntries(
		automaticLines({ ...base, ...over }, (key) => `[${key}]`).map((l) => [l.label, l]),
	);

describe("Automatic's choices", () => {
	it("says the level Automatic is at", () => {
		expect(lines({}).Quality.value).toBe("Automatic · Level 10");
		expect(lines({ quality: { auto: false, level: 15 } }).Quality.value).toBe("Level 15");
	});

	it("says a choice is still to be measured, then what it came to", () => {
		expect(lines({})["Depth path"].value).toBe("Measured as the view moves");
		expect(
			lines({ depth: { chosen: null, averages: { full: 9, lean: 8.5 }, kept: false } })[
				"Depth path"
			].value,
		).toBe("Measuring");
		const chosen = lines({
			depth: { chosen: "lean", averages: { full: 10.2, lean: 7.5 }, kept: true },
		})["Depth path"];
		expect(chosen.value).toBe("Lean · 2.7 ms faster");
		expect(chosen.detail).toBe("A frame's average: full 10.2 ms, lean 7.5 ms.");
	});

	it("says a depth path was kept from before on this device, with nothing measured now", () => {
		const kept = lines({ depth: { chosen: "lean", averages: null, kept: true } })["Depth path"];
		expect(kept.value).toBe("Lean");
		expect(kept.detail).toBe("Measured on this device before, and kept.");
	});

	/** Still frames measured apart: lean can win at rest where full won moving (A12X, 2 Dec 2026). */
	it("gives still frames' depth path a row of its own", () => {
		const both = lines({
			depth: {
				chosen: "full",
				averages: { full: 9, lean: 9.6 },
				kept: true,
				still: { chosen: "lean", averages: { full: 19.8, lean: 18.8 }, kept: true },
			},
		});
		expect(both["Depth path"].value).toBe("Full");
		expect(both["Depth path, still"].value).toBe("Lean · 1.0 ms faster");
		const waiting = lines({
			depth: {
				chosen: "full",
				averages: null,
				kept: true,
				still: { chosen: null, averages: null, kept: false },
			},
		});
		expect(waiting["Depth path, still"].value).toBe("Measured while the view is still");
		expect(lines({})["Depth path, still"]).toBeUndefined();
	});

	/** WebGL2 draws one way: no depth path to choose. */
	it("leaves out the depth path where there is one way", () => {
		expect(lines({ depth: null })["Depth path"]).toBeUndefined();
	});

	it("says light objects were set, or that there are none", () => {
		expect(lines({ lamps: { lights: 100, mode: "half" } })["Light objects"]).toMatchObject({
			value: "Half",
			detail: "Set in Settings › Place Editor › Graphics, not measured.",
		});
		expect(lines({})["Light objects"].value).toBe("None in this place");
	});

	it("names Dynamic's share and the savings it took", () => {
		expect(lines({}).Dynamic.value).toBe("Off");
		const on = lines({ dynamic: { share: 0.75, savings: ["fullResLamps"] } }).Dynamic;
		expect(on.value).toBe("75% of Native");
		expect(on.detail).toBe("Savings taken: [fullResLamps].");
	});

	it("says why WebGL2 draws where WebGPU did not start", () => {
		expect(
			lines({ backend: "WebGL2", fellBackWhy: "OperationError: no adapter" }).Renderer,
		).toMatchObject({
			value: "WebGL2",
			detail: "WebGPU did not start: OperationError: no adapter",
		});
		expect(lines({ backend: null }).Renderer.value).toBe("Not started");
	});
});

describe("a computer with 4 GB of memory or less", () => {
	it("is said to take Automatic's lighter choices, and only then", () => {
		expect(lines({})["This device"]).toBeUndefined();
		const line = lines({ lighter: true })["This device"];
		expect(line.value).toBe("Lighter choices");
		expect(line.detail).toContain("set by hand stays as set");
	});
});
