/**
 * SketchbookEffect's edge fade at small amounts, and EdgeStyle Watercolour
 * (sketchbook.ts, 1.1.0-rc.8). An EdgeFade under its default grows from
 * nothing: every shape a thin border round the screen at a little, and each
 * edge's own widths in pixels with it. As the page is told it, and as its
 * shader reads it; what it looks like is drawn on Dawn outside the suite.
 */

import { describe, expect, it } from "vitest";
import { ROSWAAL_CLASSES, type RoswaalSetting } from "../src/core/rbx/roswaalObjects.js";
import { lookAt, multiply, perspective } from "../src/extensions/placeEditor/app/viewport/math.js";
import {
	SKETCHBOOK_DEFAULTS,
	SKETCHBOOK_DROPLET_HEIGHT,
	SKETCHBOOK_DROPLETS_SIZE,
	SKETCHBOOK_EDGE_FADE_BORDER,
	SKETCHBOOK_EDGE_STYLES,
	SKETCHBOOK_PAGE_WGSL,
	type SketchbookSettings,
	sketchbookDroplets,
	sketchbookDropletsLater,
	sketchbookEdgeFade,
	sketchbookPageWgsl,
	sketchbookUniforms,
} from "../src/extensions/placeEditor/app/viewport/sketchbook.js";

const frame = {
	viewProjection: multiply(
		perspective((70 * Math.PI) / 180, 16 / 9, 0.5, 5000, true, true),
		lookAt([0, 9, 26], [0, 3, -6]),
	),
	eye: [0, 9, 26],
	sun: [0.3, 0.8, 0.4],
	width: 1920,
	height: 1080,
};
const told = (beside: Partial<SketchbookSettings> = {}) =>
	sketchbookUniforms({ ...SKETCHBOOK_DEFAULTS, ...beside }, frame);

describe("An edge fade under its default", () => {
	it("grows from nothing to whole at the default, and stays whole past it", () => {
		expect(sketchbookEdgeFade(0).grow).toBe(0);
		expect(sketchbookEdgeFade(0.01).grow).toBeCloseTo(1 / 30, 9);
		expect(sketchbookEdgeFade(0.15).grow).toBeCloseTo(0.5, 9);
		for (const a of [SKETCHBOOK_EDGE_FADE_BORDER, 0.5, 1]) expect(sketchbookEdgeFade(a).grow).toBe(1);
		// Continuous: no step anywhere under the default.
		for (let a = 0; a < 0.3; a += 0.001)
			expect(sketchbookEdgeFade(a + 0.001).grow - sketchbookEdgeFade(a).grow).toBeLessThan(0.0034);
		// The border and the push as they were.
		expect(sketchbookEdgeFade(0.1)).toMatchObject({ border: 0.1, push: 0 });
		expect(sketchbookEdgeFade(0.3)).toMatchObject({ border: 0.3, push: 0 });
	});

	it("is told to the page in a block of its own, whole at the default", () => {
		expect(told()[148]).toBe(1);
		expect(told({ edgeFade: 0.6 })[148]).toBe(1);
		expect(told({ edgeFade: 0.03 })[148]).toBe(Math.fround(0.1));
	});

	it("draws a shape under 0 inside the screen out toward its edges, and only under the default", () => {
		const wgsl = SKETCHBOOK_PAGE_WGSL;
		expect(wgsl).toContain("edge: vec4f,");
		// Ellipse, Selection, Splash and Horizon; Horizon toward Bands', the rest toward Margins'.
		expect(wgsl).toContain(
			"if (sk.edge.x < 1.0 && (sk.shape.x < 0.5 || (sk.shape.x > 3.5 && sk.shape.x < 5.5) || (sk.shape.x > 6.5 && sk.shape.x < 7.5))) {",
		);
		expect(wgsl).toContain("field = mix(rim, max(field, -sk.edge.x), sk.edge.x);");
	});

	it("narrows each edge's widths in pixels with it", () => {
		const wgsl = SKETCHBOOK_PAGE_WGSL;
		// Torn's core and its shadow, Taped's seeps and darker rim, Bleed's softness and rim.
		expect(wgsl).toContain("+ (height - 0.5) * 2.0) * sk.edge.x;");
		expect(wgsl).toContain("exp(min(past, 0.0) * 0.2 / max(sk.edge.x, 1e-3))");
		expect(wgsl).toContain("let grown = px / unit / max(sk.edge.x, 1e-3);");
		expect(wgsl).toContain("0.5 + out * 7.0 * unit * sk.edge.x");
		expect(wgsl).toContain("smoothstep(1.0, 5.0, px / unit / max(sk.edge.x, 1e-3))");
	});
});

describe("EdgeStyle Watercolour", () => {
	const n = SKETCHBOOK_DROPLETS_SIZE;
	const whole = sketchbookDroplets();

	it("is the last EdgeStyle, told by its place", () => {
		const style = ROSWAAL_CLASSES.SketchbookEffect.settings.find((s) => s.name === "EdgeStyle") as RoswaalSetting & {
			items: string[];
			description: string;
		};
		expect(style.items.at(-1)).toBe("Watercolour");
		expect(SKETCHBOOK_EDGE_STYLES.at(-1)).toBe("Watercolour");
		expect(style.description).toContain("drops of water");
		expect(told({ edgeStyle: "Watercolour" })[75]).toBe(SKETCHBOOK_EDGE_STYLES.indexOf("Watercolour"));
	});

	it("bakes its drops once, the same made whole or a few rows at a time", async () => {
		expect(whole.length).toBe(n * n * 4);
		const parts = new Uint8Array(n * n * 4);
		for (let from = 0; from < n; from += 100) sketchbookDroplets(parts, from, Math.min(n, from + 100));
		expect(parts).toEqual(whole);
		expect(await sketchbookDropletsLater()).toEqual(whole);
	});

	it("holds drops of many sizes over most of it, overlapping, a rim inside each", () => {
		let covered = 0;
		let ringed = 0;
		let tallest = 0;
		for (let k = 0; k < n * n; k++) {
			const high = whole[k * 4];
			if (high > 0) covered++;
			if (whole[k * 4 + 1] > 128) ringed++;
			tallest = Math.max(tallest, high);
			// A rim and a middle only where a drop is.
			if (high === 0) expect(whole[k * 4 + 3]).toBe(0);
		}
		expect(covered / (n * n)).toBeGreaterThan(0.5);
		expect(covered / (n * n)).toBeLessThan(0.9);
		expect(ringed / (n * n)).toBeGreaterThan(0.05);
		// The largest drops stand most of the measure high, and none past it.
		expect(tallest).toBeGreaterThan(200);
		expect(SKETCHBOOK_DROPLET_HEIGHT).toBe(34);
	});

	it("repeats at every edge: no seam where it meets itself", () => {
		const step = (a: number, b: number) => Math.abs(whole[a * 4] - whole[b * 4]);
		let across = 0;
		let within = 0;
		for (let y = 0; y < n; y++) {
			across += step(y * n + n - 1, y * n);
			within += step(y * n + n / 2 - 1, y * n + n / 2);
		}
		expect(across / n).toBeLessThan(within / n + 4);
	});

	it("is a branch of the page before Stipple's, its widths with the border's", () => {
		for (const wgsl of [SKETCHBOOK_PAGE_WGSL, sketchbookPageWgsl(true)]) {
			const water = wgsl.indexOf("if (edging > 8.5) {");
			expect(water).toBeGreaterThan(0);
			expect(wgsl.indexOf("} else if (edging > 7.5) {")).toBeGreaterThan(water);
			const branch = wgsl.slice(water, wgsl.indexOf("} else if (edging > 7.5) {"));
			// One read of its texture, at the bleed's binding; no loop.
			expect(branch.match(/textureSample/g)).toHaveLength(1);
			expect(branch).toContain("textureSampleLevel(bleedIn, tiled, q / DROPLETS_ACROSS, 0.0)");
			const code = branch.replace(/\/\/.*$/gm, "");
			expect(code).not.toMatch(/\bfor\b|\bloop\b|\bwhile\b/);
			expect(branch).toContain("let lobe = drop.r * DROPLET_HEIGHT * unit * sk.edge.x * smoothstep(-1.5, -1.0, e);");
		}
	});
});
