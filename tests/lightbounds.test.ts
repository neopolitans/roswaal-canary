/**
 * Where a light can light, to tell the parts no light reaches (1.1.0-canary.216):
 * a SurfaceLight's box in front of its face, not a sphere round its middle.
 */

import { describe, expect, it } from "vitest";
import {
	boundsReach,
	LIGHT_BOUNDS_STRIDE,
	lightBounds,
} from "../src/extensions/placeEditor/app/viewport/view.js";
import {
	LIGHT_POINT,
	LIGHT_STRIDE,
	LIGHT_SURFACE,
} from "../src/extensions/placeEditor/core/scene.js";

/** A light row: where, Range, kind, the way it faces, and a face's two half-sides. */
function row(
	at: number[],
	range: number,
	kind: number,
	dir = [0, -1, 0],
	u = [0, 0, 0],
	v = [0, 0, 0],
): number[] {
	const r = new Array(LIGHT_STRIDE).fill(0);
	r.splice(0, 4, ...at, range);
	r.splice(4, 4, 1, 1, 1, kind);
	r.splice(8, 3, ...dir);
	r.splice(12, 3, ...u);
	r.splice(16, 3, ...v);
	return r;
}

const cube = (c: number[], h: number) => [c.map((x) => x - h), c.map((x) => x + h)] as const;

describe("where a light can light", () => {
	it("is a box in front of a SurfaceLight's face: a baseplate's light leaves what is far above it", () => {
		// A 2048-stud face at y 0, facing up, Range 60.
		const b = lightBounds([
			...row([0, 0, 0], 60, LIGHT_SURFACE, [0, 1, 0], [1024, 0, 0], [0, 0, 1024]),
		])!;
		expect(b.length).toBe(LIGHT_BOUNDS_STRIDE);
		expect(boundsReach(b, 0, ...cube([500, 30, -700], 2), 0)).toBe(true);
		expect(boundsReach(b, 0, ...cube([0, 1500, 0], 50), 0)).toBe(false);
		expect(boundsReach(b, 0, ...cube([0, -40, 0], 2), 0)).toBe(false);
		// The grid's spread grows the reach.
		expect(boundsReach(b, 0, ...cube([0, 100, 0], 2), 0)).toBe(false);
		expect(boundsReach(b, 0, ...cube([0, 100, 0], 2), 40)).toBe(true);
	});

	it("is a sphere of its Range round any other light", () => {
		const b = lightBounds(row([10, 20, 30], 16, LIGHT_POINT))!;
		expect(boundsReach(b, 0, ...cube([10, 20, 50], 1), 0)).toBe(true);
		expect(boundsReach(b, 0, ...cube([10, 20, 60], 1), 0)).toBe(false);
	});

	it("never leaves out a point a tilted face's light reaches", () => {
		const s = Math.SQRT1_2;
		const light = row([5, 8, -3], 20, LIGHT_SURFACE, [s, s, 0], [-s * 6, s * 6, 0], [0, 0, 3]);
		const b = lightBounds(light)!;
		let seed = 7;
		const rnd = () => {
			seed = (seed * 16807) % 2147483647;
			return seed / 2147483647;
		};
		let reached = 0;
		for (let i = 0; i < 4000; i++) {
			const p = [5 + (rnd() - 0.5) * 80, 8 + (rnd() - 0.5) * 80, -3 + (rnd() - 0.5) * 80];
			// As the shaders light it: in front of the face, within Range of its nearest point.
			const off = p.map((x, a) => x - light[a]);
			const out = off[0] * s + off[1] * s;
			if (out < 0.05) continue;
			const along = (w: number[], len: number) =>
				Math.max(-1, Math.min(1, (off[0] * w[0] + off[1] * w[1] + off[2] * w[2]) / (len * len)));
			const uw = [-s * 6, s * 6, 0];
			const vw = [0, 0, 3];
			const near = light.slice(0, 3).map((x, a) => x + uw[a] * along(uw, 6) + vw[a] * along(vw, 3));
			if (Math.hypot(...p.map((x, a) => x - near[a])) >= 20) continue;
			reached++;
			expect(boundsReach(b, 0, p, p, 0)).toBe(true);
		}
		expect(reached).toBeGreaterThan(100);
	});
});
