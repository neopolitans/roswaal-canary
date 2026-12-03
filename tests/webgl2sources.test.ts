/**
 * The WebGL2 main program's GLSL, as mainFor builds it. Each call of a
 * function is inlined whole when it is compiled, and a program that reached
 * the sky maps' lookups through ten calls took an A15's WebGL2 about 17 s to
 * build for each set of switches (2 Dec 2026): the heavy lookups are called
 * from one place each.
 */

import { describe, expect, it } from "vitest";

import { mainSources } from "../src/extensions/placeEditor/app/viewport/webgl2.js";

/** How many times `name(` is called in `src`, its own definition left out. */
function calls(src: string, name: string): number {
	const all = src.split(`${name}(`).length - 1;
	const defined =
		src.split(new RegExp(`\\b(?:float|vec3|vec4|int|bool|void) ${name}\\(`)).length - 1;
	return all - defined;
}

describe("the WebGL2 main program", () => {
	it("calls each heavy lookup from one place", () => {
		const { fs } = mainSources(0x7fffffff);
		// skyVisibility's two (Grid's maps and Realtime's), and the cells' fill.
		expect(calls(fs, "skyVisibilityMapsAt")).toBeLessThanOrEqual(3);
		expect(calls(fs, "skyFarAt")).toBe(1);
		expect(calls(fs, "cascadeSees")).toBe(1);
		expect(calls(fs, "skyVisibility")).toBe(1);
	});
});
