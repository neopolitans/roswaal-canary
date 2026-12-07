/**
 * A light kind switched off is left out of the lights the shaders walk
 * (1.1.0-canary.215), not skipped one by one in them.
 */

import { describe, expect, it } from "vitest";
import {
	lightsOfKinds,
	lightsWithoutSpread,
} from "../src/extensions/placeEditor/app/viewport/view.js";
import {
	LIGHT_POINT,
	LIGHT_SPOT,
	LIGHT_STRIDE,
	LIGHT_SURFACE,
} from "../src/extensions/placeEditor/core/scene.js";

/** A light row: its position's x, then its kind in the second vec4's w. */
function row(x: number, kind: number): number[] {
	const r = new Array(LIGHT_STRIDE).fill(0);
	r[0] = x;
	r[7] = kind;
	return r;
}

describe("lights of the kinds switched on", () => {
	const lights = [
		...row(1, LIGHT_POINT),
		...row(2, LIGHT_SPOT),
		...row(3, LIGHT_SURFACE),
		...row(4, LIGHT_POINT),
	];
	const xs = (l: readonly number[] | undefined) =>
		l ? Array.from({ length: l.length / LIGHT_STRIDE }, (_, i) => l[i * LIGHT_STRIDE]) : null;

	it("is the list itself with every kind on", () => {
		expect(lightsOfKinds(lights, { point: true, spot: true, surface: true })).toBe(lights);
		expect(lightsOfKinds(undefined, { point: false, spot: true, surface: true })).toBeUndefined();
	});

	it("leaves out each kind switched off, whole rows, in order", () => {
		expect(xs(lightsOfKinds(lights, { point: false, spot: true, surface: true }))).toEqual([2, 3]);
		expect(xs(lightsOfKinds(lights, { point: true, spot: false, surface: true }))).toEqual([
			1, 3, 4,
		]);
		expect(xs(lightsOfKinds(lights, { point: true, spot: true, surface: false }))).toEqual([
			1, 2, 4,
		]);
		expect(lightsOfKinds(lights, { point: false, spot: false, surface: false })).toEqual([]);
	});
});

/**
 * The test switch spreadOffTest: every SurfaceLight's side spread (its first
 * half-side's w) written as 0, all else as it was, so the shaders' terms add
 * nothing and their text is unchanged.
 */
describe("lights without the SurfaceLights' side spread", () => {
	it("writes each spread as 0 and leaves the rest, and the list itself with none", () => {
		const surface = row(3, LIGHT_SURFACE);
		surface[12] = 4;
		surface[15] = 3.76;
		surface[16] = 2;
		const lights = [...row(1, LIGHT_POINT), ...surface, ...row(4, LIGHT_SPOT)];
		const out = lightsWithoutSpread(lights);
		expect(out).not.toBe(lights);
		const kept = [...lights];
		kept[LIGHT_STRIDE + 15] = 0;
		expect(out).toEqual(kept);
		// The list given is not changed.
		expect(lights[LIGHT_STRIDE + 15]).toBe(3.76);
		expect(lightsWithoutSpread(kept)).toBe(kept);
		expect(lightsWithoutSpread(undefined)).toBeUndefined();
	});
});
