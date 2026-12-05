/**
 * Soft sun shadows on trial: how each sun map is summed up for
 * ShadowSoftness's edge (its blocks, the edge's gain and the band of depths
 * kept), the disc sixteen lookups are spread over, and the maps moved by
 * whole blocks while the summaries are read.
 */

import { describe, expect, it } from "vitest";

import {
	type CascadeFit,
	cascadeBlock,
	FULL_QUALITY,
	SOFT_REACH,
	SOFT_WIDTH,
	SUMMARY_BAND,
	SUMMARY_EDGE,
	SUMMARY_GAIN,
	SUMMARY_GAIN_MOST,
	SUMMARY_STEPS,
	SUN_CASCADES,
	SUN_DISC_EDGE,
	SUN_EDGE,
	sunDiscRadius,
	sunSummaryBand,
	sunSummaryPlan,
} from "../src/extensions/placeEditor/app/viewport/view.js";

const n = SUN_CASCADES.length;
const SUN = [-0.4998, 0.8657, -0.0262];
const BOX = { min: [-2000, -10, -2000], max: [2000, 400, 2000] };
const CAMERA = { eye: [4, 12, 34], at: [0, 0, 2] } as never;
/** ShadowSoftness 0.2 as a width: see cascadeBlock. */
const WIDTH = 0.1 + 0.2 * 1.2;

describe("a sun map's summary", () => {
	it("is in blocks that give ShadowSoftness's edge, steepened to its width", () => {
		const edge = SUN_EDGE * WIDTH;
		// Studio's edge at ShadowSoftness 0.2, across the sun's rays.
		expect(edge).toBeCloseTo(0.39, 2);
		// The near map at Level 21: texels about a twentieth of a stud.
		const near = sunSummaryPlan(false, 0.057, 2048, WIDTH);
		expect(near?.block).toBe(4);
		expect(near?.across).toBe(512);
		// The edge comes out as wide as asked: SUMMARY_EDGE blocks at SUMMARY_GAIN, narrower as the gain grows.
		const width = (plan: { block: number; gain: number } | null, texel: number) =>
			plan ? (SUMMARY_EDGE * plan.block * texel * SUMMARY_GAIN) / plan.gain : 0;
		expect(width(near, 0.057)).toBeCloseTo(edge, 2);
		// The second: two texels a block, steepened the more.
		const second = sunSummaryPlan(false, 0.219, 2048, WIDTH);
		expect(second?.block).toBe(2);
		expect(second?.gain).toBeGreaterThan(SUMMARY_GAIN);
		expect(second?.gain).toBeLessThanOrEqual(SUMMARY_GAIN_MOST);
		expect(width(second, 0.219)).toBeCloseTo(edge, 2);
	});

	it("is left out where the map's own texels are as coarse as the edge", () => {
		// The third map at Level 21, and any map with Soft edges off far out.
		expect(sunSummaryPlan(false, 0.87, 2048, WIDTH)).toBeNull();
		expect(sunSummaryPlan(false, 0.3, 2048, 0.1)).toBeNull();
		// No softer than not steepened at all, where the blocks come out small.
		const fine = sunSummaryPlan(false, 0.095, 2048, WIDTH);
		expect(fine?.block).toBe(2);
		expect(fine?.gain).toBe(1);
		expect(sunSummaryPlan(false, 0.057, 16, WIDTH)).toBeNull();
		expect(sunSummaryPlan(false, 0, 2048, WIDTH)).toBeNull();
	});

	it("keeps at least eight blocks across, and the soft cascade's in blocks of two", () => {
		expect(sunSummaryPlan(false, 0.0001, 64, 1.3)?.block).toBe(8);
		expect(sunSummaryPlan(true, 2.8, 512, WIDTH)).toEqual({
			block: 2,
			across: 256,
			gain: SUMMARY_GAIN,
		});
	});

	it("keeps a band of depths round the slice, counted from where the map was drawn", () => {
		const fits: CascadeFit[] = [];
		cascadeBlock(CAMERA, 1.6, SUN, BOX, 0.2, true, true, undefined, undefined, fits);
		const drawn = fits[0];
		const z = drawn.z as number;
		const band = sunSummaryBand(drawn, z);
		if (!band) throw new Error("no band");
		// The map's depth, 0 at its eye to 1, of a point `along` the sun's way from the slice's middle.
		const depth = (along: number) => ((drawn.top as number) - along) / (drawn.depth as number);
		const kept = (along: number) => (depth(along) - band.from) * band.scale;
		// To within half a step of the band's: it begins on a whole one.
		const half = 0.5 / SUMMARY_STEPS.far;
		expect(Math.abs(kept(SUMMARY_BAND.above * drawn.radius))).toBeLessThanOrEqual(half + 1e-9);
		expect(Math.abs(kept(-SUMMARY_BAND.below * drawn.radius) - 1)).toBeLessThanOrEqual(half + 1e-9);
		expect(band.range).toBeCloseTo((SUMMARY_BAND.above + SUMMARY_BAND.below) * drawn.radius);
		// The whole slice is inside it, with room to move a drift either way.
		expect(kept(drawn.radius * (1 + SUMMARY_BAND.drift))).toBeGreaterThan(0);
		expect(kept(-drawn.radius * (1 + SUMMARY_BAND.drift))).toBeLessThan(1 + half + 1e-9);
		// A slice moved along the sun's way: the band moves with it, by whole steps,
		// so a depth is kept in the same step whenever the summary is made.
		const step = band.range / SUMMARY_STEPS.far;
		const moved = sunSummaryBand(drawn, z + 10);
		const by = (band.from - (moved?.from ?? 0)) * (drawn.depth as number);
		expect(Math.abs(by - 10)).toBeLessThanOrEqual(step + 1e-9);
		expect(by / step).toBeCloseTo(Math.round(by / step), 6);
		expect(SUMMARY_STEPS.mean % SUMMARY_STEPS.far).toBe(0);
		expect(sunSummaryBand({ ...drawn, z: undefined }, 0)).toBeNull();
	});
});

describe("the sun's maps while their summaries are read", () => {
	const fitsOf = (camera: never, summaries: boolean, quality = FULL_QUALITY) => {
		const fits: CascadeFit[] = [];
		const block = cascadeBlock(
			camera,
			1.6,
			SUN,
			BOX,
			0.2,
			true,
			true,
			quality,
			2048,
			fits,
			summaries,
		);
		return { block, fits };
	};
	const whole = (v: number, step: number) => Math.abs(v / step - Math.round(v / step)) < 1e-6;

	it("are moved by whole blocks, so the blocks stay where they are in the place", () => {
		const { block, fits } = fitsOf(CAMERA, true);
		let summed = 0;
		for (let k = 0; k < n; k++) {
			// The texel as cascadeBlock has it: the block's is rounded to a float.
			const texel = (2 * fits[k].radius) / 2048;
			expect(block[n * 16 + 4 + k]).toBeCloseTo(texel, 5);
			const plan = sunSummaryPlan(false, texel, 2048, WIDTH);
			const step = texel * (plan?.block ?? 1);
			if (plan) summed++;
			expect([k, whole(fits[k].sx, step), whole(fits[k].sy, step)]).toEqual([k, true, true]);
		}
		expect(summed).toBeGreaterThan(0);
		// Without them, by whole texels, as before.
		const plain = fitsOf(CAMERA, false);
		for (let k = 0; k < n; k++)
			expect(whole(plain.fits[k].sx, (2 * plain.fits[k].radius) / 2048)).toBe(true);
		// The same maps otherwise: their reach, their texels and the softness.
		expect([...block.subarray(n * 16, n * 16 + 8)]).toEqual([
			...plain.block.subarray(n * 16, n * 16 + 8),
		]);
	});

	it("say where each stands along the sun's way, the soft cascade's too", () => {
		const quality = { ...FULL_QUALITY, reach: 209, softReach: SOFT_REACH };
		const { fits } = fitsOf(CAMERA, true, quality);
		expect(fits).toHaveLength(n + 1);
		for (const fit of fits) {
			expect(fit.depth).toBeGreaterThan(0);
			// The map's eye is past the whole of its slice, towards the sun.
			expect(fit.top).toBeGreaterThan(fit.radius);
			expect(Number.isFinite(fit.z)).toBe(true);
		}
	});
});

describe("the disc sixteen lookups are spread over", () => {
	it("is ShadowSoftness's edge wide in a sharp cascade, the soft cascade's own blur in its own", () => {
		expect(sunDiscRadius(false, 0.057, WIDTH) * SUN_DISC_EDGE).toBeCloseTo(SUN_EDGE * WIDTH);
		// No less than a texel.
		expect(sunDiscRadius(false, 0.87, WIDTH)).toBe(0.87);
		expect(sunDiscRadius(true, 1, WIDTH)).toBe(SOFT_WIDTH);
		expect(sunDiscRadius(true, 2.8, WIDTH)).toBeCloseTo(4.2);
	});
});
