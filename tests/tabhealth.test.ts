/**
 * The 1.2.0 tab dot: the worst of a graph's diagnostics, and a graph behind
 * the one in front compiled once per script.
 */

import { describe, expect, it } from "vitest";
import { healthOf, healthOfScript } from "../src/app/tabHealth.js";
import { createRegistry } from "../src/core/nodes/index.js";
import { emptyScript } from "../src/core/schema.js";

describe("healthOf", () => {
	it("says nothing for a clean graph", () => {
		expect(healthOf([])).toBeNull();
	});

	it("is amber with warnings only", () => {
		expect(healthOf([{ severity: "warning", message: "a" }])).toBe("warning");
	});

	it("is red with any error, wherever it falls", () => {
		expect(
			healthOf([
				{ severity: "warning", message: "a" },
				{ severity: "error", message: "b" },
				{ severity: "warning", message: "c" },
			]),
		).toBe("error");
	});
});

describe("healthOfScript", () => {
	const registry = createRegistry();

	it("has nothing to say without a script", () => {
		expect(healthOfScript(undefined, registry)).toBeNull();
	});

	it("reads an empty graph as clean", () => {
		expect(healthOfScript(emptyScript("Empty", "empty"), registry)).toBeNull();
	});

	it("answers the same script from what it kept", () => {
		const script = emptyScript("Kept", "kept");
		const first = healthOfScript(script, registry);
		expect(healthOfScript(script, registry)).toBe(first);
	});
});

// The Luau tab in front takes what its editor marks (the author, on an iPad, 15 Dec 2026).
describe("a Luau file's marks", () => {
	it("is red with an error among warnings", () => {
		expect(
			healthOf([
				{ severity: "warning", message: "a", line: 2 },
				{ severity: "error", message: "b", line: 5 },
			] as const),
		).toBe("error");
	});

	it("is amber with warnings only, and nothing when clean", () => {
		expect(healthOf([{ severity: "warning", message: "a", line: 2 }] as const)).toBe("warning");
		expect(healthOf([])).toBeNull();
	});
});
