/**
 * The glow's screen rectangle (1.1.0-canary.262): the glowing parts' boxes
 * as the camera sees them, widened by as far as the blur reaches, which the
 * glow's passes over the screen keep to. The reach is checked against the
 * blur itself, run along one axis as fsDown and fsBlur run it: past the
 * reach the glow is nothing, so the rectangle changes no pixel.
 */

import { describe, expect, it } from "vitest";
import {
	GLOW_SOURCE_PAD,
	glowReach,
	glowSpan,
	rectIn,
	rectShare,
	sameRect,
} from "../src/extensions/placeEditor/app/viewport/glowRect.js";
import { BOX_FLOATS } from "../src/extensions/placeEditor/app/viewport/highlightRect.js";
import { lookAt, multiply, perspective } from "../src/extensions/placeEditor/app/viewport/math.js";
import {
	GLOW_NARROW,
	GLOW_SPREAD,
	GLOW_WIDE,
	glowSpread,
} from "../src/extensions/placeEditor/app/viewport/view.js";

/** A texel row read between texels, as a linear sampler does, its edges held. */
function sample(row: Float64Array, x: number): number {
	const t = x * row.length - 0.5;
	const i = Math.floor(t);
	const f = t - i;
	const at = (k: number) => row[Math.min(row.length - 1, Math.max(0, k))];
	return at(i) * (1 - f) + at(i + 1) * f;
}

/** fsBlur along one axis: `from` read at `into`'s texels' middles, a tap a step of `texel` in uv. */
function blur(from: Float64Array, size: number, texel: number, width: number): Float64Array {
	const out = new Float64Array(size);
	const s = Math.max(width, 0.5);
	for (let j = 0; j < size; j++) {
		const uv = (j + 0.5) / size;
		const i2 = 1 / (2 * s * s);
		const r = Math.exp(-2 * i2);
		let g = Math.exp(-i2);
		let step = Math.exp(-3 * i2);
		let c = sample(from, uv);
		let total = 1;
		for (let k = 1; k <= 3 * s; k += 2) {
			const a = g;
			const b = g * step;
			const next = step * r;
			g = b * next;
			step = next * r;
			const o = texel * ((k * a + (k + 1) * b) / (a + b));
			c += (sample(from, uv + o) + sample(from, uv - o)) * (a + b);
			total += 2 * (a + b);
		}
		out[j] = c / total;
	}
	return out;
}

/** The farthest pixel from a lit one, along one axis, that the glow reaches, as the view's passes make it. */
function farthestGlow(view: number, share: number, spread: number, lit: number): number {
	const source = new Float64Array(view);
	source[lit] = 1;
	const w = Math.max(1, Math.round(view / share));
	const qw = Math.max(1, Math.round(w / 2));
	// fsDown: a texel's middle, or four reads a texel either side of it at a quarter.
	const a0 = new Float64Array(w);
	for (let i = 0; i < w; i++) {
		const uv = (i + 0.5) / w;
		a0[i] =
			share < 3
				? sample(source, uv)
				: 0.5 * (sample(source, uv - 1 / view) + sample(source, uv + 1 / view));
	}
	const narrow = spread * GLOW_NARROW.width;
	const more = spread * Math.sqrt(GLOW_WIDE.width ** 2 - GLOW_NARROW.width ** 2);
	const a = blur(a0, w, 1 / w, narrow);
	const moreQ = (more * qw) / w;
	const c = blur(blur(a, qw, 1 / qw, moreQ), qw, 1 / qw, moreQ);
	let far = 0;
	for (let x = 0; x < view; x++) {
		const uv = (x + 0.5) / view;
		const g = sample(a, uv) * GLOW_NARROW.weight + sample(c, uv) * GLOW_WIDE.weight;
		if (g > 0) far = Math.max(far, Math.abs(x - lit));
	}
	return far;
}

describe("the glow's reach", () => {
	for (const [view, share] of [
		[200, 2],
		[1876, 2],
		[1876, 4],
		[537, 2],
	] as const)
		for (const wide of [1, 3])
			it(`covers every pixel the blur lights, ${view} pixels at 1/${share}, ${wide}x the spread`, () => {
				const w = Math.max(1, Math.round(view / share));
				const qh = Math.max(1, Math.round(w / 2));
				const spread = glowSpread(w, { spread: GLOW_SPREAD * wide } as never, view);
				const reach = glowReach({ width: view, height: view }, { w, h: w, qh }, spread);
				const far = Math.max(
					farthestGlow(view, share, spread, Math.floor(view / 2)),
					farthestGlow(view, share, spread, Math.floor(view / 2) + 1),
				);
				expect(far).toBeGreaterThan(0);
				expect(far).toBeLessThanOrEqual(reach);
				// And not far more: the rectangle is worth having. Past the
				// blur's own, a few texels of the targets' for the reads
				// between them, so more of the view's pixels at a quarter.
				expect(reach).toBeLessThan(far * 1.2 + 16 * share);
			});
});

describe("the glow's rectangle", () => {
	// Looking down -z from 40 studs out, 320x200.
	const vp = multiply(
		perspective((70 * Math.PI) / 180, 1.6, 0.5, 5000, false, false),
		lookAt([0, 0, 40], [0, 0, 0]),
	);
	const eye = [0, 0, 40];
	const box = (at: number[], size = 1) => [size, 0, 0, 0, size, 0, 0, 0, size, ...at];
	const set = (...boxes: number[][]) => new Float32Array(boxes.flat());
	const none = new Float32Array(0);
	const span = (neon: Float32Array, lava = none, lavaOn = false, reach = 20) =>
		glowSpan({ neon, lava }, lavaOn, vp, 320, 200, eye, 400, reach);

	it("is round a small part, widened by the reach", () => {
		const s = span(set(box([0, 0, 0])));
		expect(s).not.toBeNull();
		if (!s) return;
		expect(s.source.x0).toBeGreaterThan(150);
		expect(s.source.x1).toBeLessThan(170);
		expect(s.reach.x0).toBe(s.source.x0 - 20);
		expect(s.reach.y1).toBe(s.source.y1 + 20);
		expect(rectShare(s.reach, 320, 200)).toBeLessThan(0.1);
		expect(BOX_FLOATS).toBe(12);
	});

	it("keeps to the screen, and leaves out what is off it", () => {
		const edge = span(set(box([44, 0, 0], 2)));
		expect(edge?.source.x1).toBe(320);
		expect(edge?.reach.x1).toBe(320);
		// Past the screen's side by more than the source's pad: its halo never reached on.
		expect(span(set(box([60, 0, 0], 1)))).toBeNull();
		// Behind the eye: none; across it, the whole screen.
		expect(span(set(box([0, 0, 60])))).toBeNull();
		expect(span(set(box([0, 0, 40], 4)))?.reach).toEqual({ x0: 0, y0: 0, x1: 320, y1: 200 });
	});

	it("leaves out parts past the glow's fade, and CrackedLava with its halo off", () => {
		const far = span(set(box([0, 0, -600], 2)));
		expect(far).toBeNull();
		const lava = set(box([10, 0, 0]));
		expect(span(none, lava, false)).toBeNull();
		expect(span(none, lava, true)).not.toBeNull();
		// Both: one rectangle round the two.
		const both = span(set(box([-10, 0, 0])), lava, true);
		const alone = span(set(box([-10, 0, 0])));
		expect(both && alone && both.reach.x1 > alone.reach.x1).toBe(true);
		expect(GLOW_SOURCE_PAD).toBeGreaterThan(1);
	});

	it("goes into a target's texels a texel wider, kept to it", () => {
		expect(rectIn({ x0: 10, y0: 20, x1: 30, y1: 40 }, 320, 200, 160, 100)).toEqual({
			x0: 4,
			y0: 9,
			x1: 16,
			y1: 21,
		});
		expect(rectIn({ x0: 0, y0: 0, x1: 320, y1: 200 }, 320, 200, 80, 50)).toEqual({
			x0: 0,
			y0: 0,
			x1: 80,
			y1: 50,
		});
		expect(sameRect(null, null)).toBe(true);
		expect(sameRect({ x0: 0, y0: 0, x1: 1, y1: 1 }, null)).toBe(false);
	});
});
