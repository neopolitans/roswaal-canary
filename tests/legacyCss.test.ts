/**
 * Chrome 103's fallbacks: colour mixes as channel arithmetic, and :has(),
 * container queries and dvh rewritten for the shims. See src/build/legacyCss.ts.
 */

import postcss from "postcss";
import { describe, expect, it } from "vitest";

import { legacyColourMix, legacySelectors, specificity } from "../src/build/legacyCss.js";
import {
	colourChannelTokens,
	lowerColorMix,
	parseColourLiteral,
} from "../src/core/legacyColour.js";

const run = async (css: string) => {
	const warnings: string[] = [];
	const warn = (m: string) => warnings.push(m);
	const out = await postcss([legacyColourMix({ warn }), legacySelectors({ warn })]).process(css, {
		from: undefined,
	});
	return { css: out.css, warnings };
};

describe("colour literals", () => {
	it("reads hex, rgb() and names", () => {
		expect(parseColourLiteral("#fff")).toEqual([255, 255, 255, 1]);
		expect(parseColourLiteral("#3b6ea5")).toEqual([59, 110, 165, 1]);
		expect(parseColourLiteral("#00000080")).toEqual([0, 0, 0, 0.502]);
		expect(parseColourLiteral("rgba(10, 20, 30, 0.5)")).toEqual([10, 20, 30, 0.5]);
		expect(parseColourLiteral("rgb(10 20 30 / 50%)")).toEqual([10, 20, 30, 0.5]);
		expect(parseColourLiteral("transparent")).toEqual([0, 0, 0, 0]);
		expect(parseColourLiteral("currentColor")).toBeNull();
	});
});

describe("lowerColorMix", () => {
	it("folds two literals to numbers", () => {
		expect(lowerColorMix("color-mix(in srgb, #ff0000 25%, #0000ff)")).toBe(
			"rgb(63.75 0 191.25 / 1)",
		);
	});

	it("fades a property towards transparent by its alpha alone", () => {
		expect(lowerColorMix("color-mix(in srgb, var(--a) 10%, transparent)")).toBe(
			"rgb(var(--a-r) var(--a-g) var(--a-b) / calc(var(--a-a) * 0.1))",
		);
	});

	it("keeps what is around the mix", () => {
		expect(lowerColorMix("0 0 0 1px color-mix(in srgb, #000 50%, #fff) inset")).toBe(
			"0 0 0 1px rgb(127.5 127.5 127.5 / 1) inset",
		);
	});

	it("reads a literal fallback inside var()", () => {
		expect(lowerColorMix("color-mix(in srgb, var(--fg, #000) 50%, transparent)")).toBe(
			"rgb(var(--fg-r, 0) var(--fg-g, 0) var(--fg-b, 0) / calc(var(--fg-a, 1) * 0.5))",
		);
	});

	it("takes a fraction times a percentage", () => {
		const out = lowerColorMix("color-mix(in srgb, var(--a) calc(var(--t) * 100%), transparent)");
		expect(out).toContain("min(1, var(--t))");
	});

	it("gives up on what it cannot read", () => {
		expect(lowerColorMix("color-mix(in srgb, currentColor 50%, transparent)")).toBeNull();
	});
});

describe("colourChannelTokens", () => {
	it("adds channels for colours and aliases, nothing for the rest", () => {
		expect(
			colourChannelTokens({ "--pin": "#102030", "--x": "var(--y)", "--n": "0.4", left: 3 }),
		).toEqual({
			"--pin-r": "16",
			"--pin-g": "32",
			"--pin-b": "48",
			"--pin-a": "1",
			"--x-r": "var(--y-r)",
			"--x-g": "var(--y-g)",
			"--x-b": "var(--y-b)",
			"--x-a": "var(--y-a)",
		});
	});
});

describe("specificity", () => {
	it("counts as browsers do", () => {
		expect(specificity(".a .b")).toEqual([0, 2, 0]);
		expect(specificity("#a > span.b")).toEqual([1, 1, 1]);
		expect(specificity(":where(.a) .b")).toEqual([0, 1, 0]);
		expect(specificity(".a:not(.b, #c)")).toEqual([1, 1, 0]);
		expect(specificity("a::after")).toEqual([0, 0, 2]);
	});
});

describe("the plugins", () => {
	it("writes channels and the mix behind @supports", async () => {
		const { css, warnings } = await run(
			":root { --a: #ffffff; } .x { color: color-mix(in srgb, var(--a) 50%, transparent); }",
		);
		expect(warnings).toEqual([]);
		expect(css).toContain("@supports not (color: color-mix(in srgb, red, red))");
		expect(css).toContain("--a-r: 255");
		expect(css).toContain("color: rgb(var(--a-r) var(--a-g) var(--a-b) / calc(var(--a-a) * 0.5))");
		// The original stays for browsers that have color-mix().
		expect(css).toContain("color: color-mix(in srgb, var(--a) 50%, transparent)");
	});

	it("turns :has() into a class with the same specificity", async () => {
		const { css } = await run(".row:has(> .side .face) > .left { color: red; }");
		expect(css).toContain("@supports not selector(:has(a))");
		expect(css).toContain(".row.has-0:not(.__h) > .left");
		const list = css.match(/--roswaal-has: "([^"]+)"/);
		expect(JSON.parse(Buffer.from(list?.[1] ?? "", "base64").toString())).toEqual([
			{ c: ".row", r: "> .side .face" },
		]);
	});

	it("drops a :has() inside :not() from the elements it tests", async () => {
		const { css } = await run(".a:not(.b):where(:not(:has(.c))) > .d { color: red; }");
		expect(css).toContain(".a:not(.b):where(:not(.has-0)) > .d");
		const list = css.match(/--roswaal-has: "([^"]+)"/);
		expect(JSON.parse(Buffer.from(list?.[1] ?? "", "base64").toString())).toEqual([
			{ c: ".a:not(.b)", r: ".c" },
		]);
	});

	it("turns a container query into a class on the container", async () => {
		const { css } = await run(
			".c { container: side / inline-size; } @container side (max-width: 400px) { .a, .b { color: red; } }",
		);
		expect(css).toContain("@supports not (container-type: inline-size)");
		expect(css).toContain(":where(.cq-0) .a");
		expect(css).toContain(":where(.cq-0) .b");
		const list = css.match(/--roswaal-cq: "([^"]+)"/);
		expect(JSON.parse(Buffer.from(list?.[1] ?? "", "base64").toString())).toEqual({
			containers: [{ n: "side", s: ".c" }],
			queries: [{ n: "side", q: "max", w: 400 }],
		});
	});

	it("gives dvh a vh fallback", async () => {
		const { css } = await run(".d { max-height: calc(100dvh - var(--e)); }");
		expect(css).toContain("@supports not (height: 1dvh)");
		expect(css).toContain("max-height: calc(100vh - var(--e))");
	});
});
