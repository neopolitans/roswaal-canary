/**
 * The sun's shadow on a WaterEffect's water (waterStyle.ts's waterSunSoft):
 * its disc of taps, a pixel's four of the quad's sixteen, spread over the
 * disc and balanced about its middle; and each style's shader looking it
 * up from one place, WebGPU's taking the quad's mean of it and WebGL2's
 * none, since WebGL2's derivatives may be the quad's coarse ones. How it
 * draws is waterpondcapture.test.ts's.
 */

import { describe, expect, it } from "vitest";
import {
	WATER_SHADE_DISC,
	WATER_SHADE_STUDS,
	WATER_STYLE_FS_GLSL,
	WATER_STYLE_WGSL,
} from "../src/extensions/placeEditor/app/viewport/waterStyle.js";
import { waterSources } from "../src/extensions/placeEditor/app/viewport/webgl2.js";

/** How many times `name(` is called in `src`, its definitions left out. */
function calls(src: string, name: string): number {
	const all = src.split(`${name}(`).length - 1;
	const defined = src.split(new RegExp(`\\b(?:fn|float|vec3|vec4) ${name}\\(`)).length - 1;
	return all - defined;
}

describe("the shadow on a WaterEffect's water", () => {
	it("reads a disc of sixteen taps, each pixel of a quad four spread over it", () => {
		expect(WATER_SHADE_DISC).toHaveLength(16);
		for (const [x, y] of WATER_SHADE_DISC) expect(Math.hypot(x, y)).toBeLessThanOrEqual(1);
		// Each pixel's four, every fourth: from near the middle to near the rim,
		// and about the middle, so no pixel's shadow leans one way.
		for (let q = 0; q < 4; q++) {
			const own = [0, 1, 2, 3].map((j) => WATER_SHADE_DISC[j * 4 + q]);
			const radii = own.map(([x, y]) => Math.hypot(x, y));
			expect(Math.min(...radii)).toBeLessThan(0.5);
			expect(Math.max(...radii)).toBeGreaterThan(0.85);
			const mid = [0, 1].map((a) => own.reduce((s, p) => s + p[a], 0) / 4);
			expect(Math.hypot(mid[0], mid[1])).toBeLessThan(0.35);
		}
		// The sixteen fill the disc: as many within half its radius as a quarter of its area holds.
		const inner = WATER_SHADE_DISC.filter(([x, y]) => Math.hypot(x, y) < 0.5).length;
		expect(inner).toBe(4);
		// Studio's lantern shadow on the pond fades over about 1.2 studs.
		expect(WATER_SHADE_STUDS * 2).toBeGreaterThan(1.2);
	});

	it("is looked up once in each style's shader, WebGPU's the quad's mean and WebGL2's not", () => {
		const wgsl = WATER_STYLE_WGSL.slice(WATER_STYLE_WGSL.indexOf("@fragment fn fsWaterStyled"));
		expect(calls(wgsl, "waterSunSoft")).toBe(1);
		expect(calls(wgsl, "quadMean")).toBe(1);
		expect(WATER_STYLE_WGSL).toContain("dpdxFine(");
		// The level's own lookup past the sharp cascades, from one place.
		expect(calls(WATER_STYLE_WGSL, "sunSees")).toBe(1);
		expect(calls(WATER_STYLE_FS_GLSL, "sunSees")).toBe(1);
		for (const fs of waterSources().styled) {
			const main = fs.slice(fs.indexOf("void main()"));
			expect(calls(main, "waterSunSoft")).toBe(1);
			expect(fs).not.toContain("quadMean");
		}
	});
});
