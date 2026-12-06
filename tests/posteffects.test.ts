/**
 * A place's post effects: read from Lighting and the Camera, added up when
 * there are several, and handed to the renderers as the numbers fitted to
 * Studio's captures.
 */

import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import {
	BLOOM_DEFAULT,
	blurSigma,
	DOF_GATHERED,
	DOF_HALF,
	DOF_HALF_OWN,
	DOF_PART,
	DOF_QUARTER_MOST,
	DOF_QUARTER_OWN,
	DOF_QUARTERED,
	DOF_SIGMA,
	dofActive,
	dofBlock,
	dofFar,
	dofKeptBlock,
	dofKeptBlur,
	dofNear,
	dofQuarter,
	GLOW_GAIN,
	GLOW_SPREAD,
	glowShape,
	gradeBlock,
	postActive,
} from "../src/extensions/placeEditor/app/viewport/view.js";
import {
	postDofTestsWgsl,
	postShaderTexts,
} from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import { readPostEffects } from "../src/extensions/placeEditor/core/lighting.js";

function inst(
	className: string,
	props: Record<string, unknown> = {},
	children: RbxInstance[] = [],
) {
	return {
		className,
		name: className,
		children,
		props: new Map(Object.entries(props).map(([k, value]) => [k, { type: "x", value }])),
	} as unknown as RbxInstance;
}

describe("a place's post effects", () => {
	it("are read from Lighting and the Camera, those that are on", () => {
		const lighting = inst("Lighting", {}, [
			inst("ColorCorrectionEffect", { Brightness: 0.1, Contrast: 0.2, TintColor: [1, 0.5, 1] }),
			inst("BlurEffect", { Size: 8, Enabled: false }),
			inst("BloomEffect", { Intensity: 1, Size: 24, Threshold: 2 }),
			inst("Atmosphere", { Density: 0.3 }),
		]);
		const camera = inst("Camera", {}, [
			inst("ColorCorrectionEffect", { Brightness: 0.05, Saturation: -1, TintColor: [0.5, 1, 1] }),
			inst("BlurEffect", { Size: 12 }),
		]);
		const post = readPostEffects([lighting, camera]);
		expect(post.colour?.brightness).toBeCloseTo(0.15, 5);
		expect(post.colour?.contrast).toBeCloseTo(0.2, 5);
		expect(post.colour?.saturation).toBe(-1);
		expect(post.colour?.tint).toEqual([0.5, 0.5, 1]);
		expect(post.blur).toBe(12);
		expect(post.bloom).toEqual({ intensity: 1, size: 24, threshold: 2 });
		expect(post.notDrawn).toEqual([]);
	});

	it("are nothing for a place without any", () => {
		expect(readPostEffects([inst("Lighting"), undefined])).toEqual({ notDrawn: [] });
	});

	it("read a DepthOfFieldEffect that is on as drawn, and none that is off", () => {
		const dof = { FarIntensity: 1, NearIntensity: 0.5, FocusDistance: 20, InFocusRadius: 5 };
		const on = readPostEffects([inst("Lighting", {}, [inst("DepthOfFieldEffect", dof)])]);
		expect(on.depthOfField).toEqual({ far: 1, near: 0.5, focus: 20, radius: 5 });
		expect(on.notDrawn).toEqual([]);
		const off = readPostEffects([
			inst("Lighting", {}, [inst("DepthOfFieldEffect", { ...dof, Enabled: false })]),
		]);
		expect(off.depthOfField).toBeUndefined();
	});
});

describe("post effects as the renderers take them", () => {
	it("blur as wide as Studio's captures, growing faster than Size", () => {
		expect(blurSigma(8, 1049)).toBeCloseTo(2, 0);
		expect(blurSigma(24, 1049)).toBeCloseTo(9, 0);
		expect(blurSigma(24, 2098)).toBeCloseTo(2 * blurSigma(24, 1049), 5);
		expect(blurSigma(0, 1049)).toBe(0);
	});

	it("hand ColorCorrection over only while post effects are on", () => {
		const post = {
			colour: { brightness: 0.1, contrast: 0.5, saturation: -1, tint: [1, 0.5, 0.25] },
			notDrawn: [],
		};
		expect([...gradeBlock(post, true)]).toEqual([Math.fround(0.1), 0.5, -1, 1, 1, 0.5, 0.25, 0]);
		expect(gradeBlock(post, false)[3]).toBe(0);
		expect(postActive(post, true)).toBe(true);
		expect(postActive(post, false)).toBe(false);
		expect(postActive({ notDrawn: ["BloomEffect"] }, true)).toBe(false);
	});
});

describe("a DepthOfFieldEffect as the renderer takes it", () => {
	const dof = (far: number, near: number, focus: number, radius: number) => ({
		depthOfField: { far, near, focus, radius },
		notDrawn: [],
	});

	it("blurs as far as Studio's captures do, more with distance past its far edge", () => {
		// FarIntensity 1: sigma 1.6, 3.3, 5.1 and 6.0 pixels of a 1042-pixel view.
		const far = (u: number) => DOF_SIGMA * dofFar(1, u);
		for (const [u, sigma] of [
			[0.4, 1.6],
			[0.62, 3.3],
			[0.81, 5.1],
			[0.91, 6.0],
		])
			expect(Math.abs(far(u) - sigma)).toBeLessThan(0.4);
		// FarIntensity 0.5: 2.3 and 3.3.
		expect(Math.abs(DOF_SIGMA * dofFar(0.5, 0.62) - 2.3)).toBeLessThan(0.4);
		expect(Math.abs(DOF_SIGMA * dofFar(0.5, 0.91) - 3.3)).toBeLessThan(0.4);
		expect(dofFar(1, 0)).toBe(0);
		expect(dofFar(0, 1)).toBe(0);
	});

	it("blurs in front of its near edge from about n 0.7, as much at NearIntensity 0.5 as at 1", () => {
		expect(dofNear(1, 1)).toBe(1);
		expect(dofNear(0.5, 4)).toBe(1);
		expect(dofNear(1, 0.15)).toBe(0);
		expect(Math.abs(DOF_SIGMA * dofNear(0.25, 1) - 2.7)).toBeLessThan(0.4);
		expect(dofNear(0, 1)).toBe(0);
	});

	it("is drawn only where it blurs something, and while post effects are on", () => {
		expect(dofActive(dof(0.1, 0.75, 0.05, 30), true)).toBe(true);
		expect(dofActive(dof(0.1, 0.75, 0.05, 30), false)).toBe(false);
		expect(dofActive({ notDrawn: [] }, true)).toBe(false);
		expect(dofActive(dof(0, 0, 0.05, 30), true)).toBe(false);
		// A near blur with nothing in front of its near edge blurs nothing.
		expect(dofActive(dof(0, 1, 0.05, 30), true)).toBe(false);
		expect(dofActive(dof(0, 1, 100, 30), true)).toBe(true);
	});

	it("hands its edges, its most and the camera to the shaders, in the view's own pixels", () => {
		const block = [...dofBlock(dof(1, 1, 100, 20), 0.5, 5000, 800, 2084)];
		expect(block.slice(0, 2)).toEqual([120, 80]);
		expect(block[2]).toBeCloseTo(DOF_SIGMA * 2, 5);
		expect(block[3]).toBeCloseTo(DOF_SIGMA * 2, 5);
		expect(block.slice(4, 8)).toEqual([0.5, 5000, 800, 2084]);
		expect(block[9]).toBeCloseTo(DOF_SIGMA, 5);
		// No near edge in front of the camera: no near blur.
		expect(dofBlock(dof(1, 1, 0.05, 30), 0.5, 5000, 800, 1042)[3]).toBe(0);
		// Blurs this wide are gathered, each pixel taking it in from DOF_PART.
		expect(block[8]).toBe(DOF_PART);
		expect(block.slice(10)).toEqual([DOF_GATHERED, 0]);
	});

	/**
	 * The blur kept in the frame's alpha (dofAlphaTest): the place's shader
	 * works out the far and near edges over a pixel's distance from its depth
	 * as d A + B and d C + D, which are blurAt's edge / z for reverse depth over
	 * the camera's planes; and the 255ths it keeps read back as the blur, 128
	 * in focus, all of the far blur at 255 (the sky's 1, its blur at its
	 * most), all of the near's at 0, to a 254th of the far most.
	 */
	it("keeps each pixel's blur in 255ths, its edges over its distance from its depth", () => {
		const [near, far] = [0.5, 5000];
		const hall = dof(0.1, 0.75, 100, 30);
		const [a, b, c, d] = dofKeptBlock(hall, near, far);
		for (const z of [1, 12, 70, 130, 320, 4000]) {
			const depth = (near * (far - z)) / (z * (far - near));
			expect(depth * a + b).toBeCloseTo(130 / z, 5);
			expect(depth * c + d).toBeCloseTo(70 / z, 5);
		}
		expect([...dofKeptBlock(undefined, near, far)]).toEqual([0, 0, 0, 0]);
		// No near edge in front of the camera: none.
		expect([...dofKeptBlock(dof(1, 1, 0.05, 30), near, far)].slice(2)).toEqual([0, 0]);
		expect(dofKeptBlur(1, 2.5, 9)).toBe(2.5);
		expect(dofKeptBlur(128 / 255, 2.5, 9)).toBe(0);
		expect(dofKeptBlur(0, 2.5, 9)).toBe(-9);
		for (let k = 0; k <= 1; k += 0.01) {
			const q = Math.round(128 + 127 * k);
			expect(Math.abs(dofKeptBlur(q / 255, 2.5, 9) - 2.5 * k)).toBeLessThanOrEqual(
				2.5 / 254 + 1e-9,
			);
		}
	});

	/**
	 * A slight blur is not gathered: the A12X's profile of the hallway at
	 * FarIntensity 0.1 spent 2.1 ms on the depth of field, most of it the
	 * gather, for a blur of about 2 pixels (6 Dec 2026).
	 */
	it("takes a slight blur from the half or quarter-size frame, with no gather", () => {
		// The quarter-size frame's own blur, all taps alike at its widest.
		expect(DOF_QUARTER_OWN).toBeCloseTo(1.98, 2);
		expect(DOF_HALF_OWN).toBeCloseTo(0.96, 2);
		expect(dofQuarter(DOF_QUARTER_OWN)?.outer).toBeCloseTo(0, 9);
		expect(dofQuarter(1)?.sigma).toBe(DOF_QUARTER_OWN);
		// Weighed 1 and e at 0.5 and 1.5 half-size texels a side, each 2 pixels
		// averaged and read back by a 4-pixel tent: the blur asked for.
		for (const widest of [2.1, 2.24, 2.45, DOF_QUARTER_MOST]) {
			const q = dofQuarter(widest);
			if (!q) throw new Error("not quartered");
			const e = q.outer;
			const taps = (0.25 + 2.25 * e) / (1 + e);
			expect(Math.sqrt(4 * taps + 3 / 12 + 16 / 6)).toBeCloseTo(widest, 6);
			expect(e).toBeGreaterThan(0);
			expect(e).toBeLessThanOrEqual(1);
		}
		expect(dofQuarter(2.9)).toBeNull();
		expect(dofQuarter(0)).toBeNull();
		// The hallway's own (FarIntensity 0.1, focus 0.05, radius 30): half-size
		// in a view 1042 tall, about 1.2 pixels at most; quarter-size on the
		// iPad Pro at Native, 1876 and 2048 tall, about 2.2 and 2.4.
		const hall = dof(0.1, 0.75, 0.05, 30);
		const at1042 = dofBlock(hall, 0.5, 5000, 1543, 1042, true);
		expect(at1042[10]).toBe(DOF_HALF);
		expect(at1042[8]).toBeCloseTo(DOF_HALF_OWN, 6);
		for (const high of [1876, 2048]) {
			const native = dofBlock(hall, 0.5, 5000, 2732, high, true);
			expect(native[10]).toBe(DOF_QUARTERED);
			expect(native[8]).toBeCloseTo(native[2], 6);
			expect(native[11]).toBeCloseTo(dofQuarter(native[2])?.outer ?? -1, 6);
		}
		// Its test switch off (dofSlightTest), as it is unless turned on:
		// gathered, the block as it was before there was a half or quarter-size picture.
		for (const [wide, high] of [
			[1543, 1042],
			[2732, 1876],
		]) {
			const off = dofBlock(hall, 0.5, 5000, wide, high);
			expect(off[8]).toBe(DOF_PART);
			expect([...off.slice(10)]).toEqual([DOF_GATHERED, 0]);
		}
		// Its pipeline still building: gathered.
		expect(dofBlock(hall, 0.5, 5000, 2732, 2048, true, false)[10]).toBe(DOF_GATHERED);
		// Wider: gathered, as is a near blur wider than DOF_PART, which only the
		// gather spreads over what is behind its part's edge.
		expect(dofBlock(dof(0.5, 0, 0.05, 30), 0.5, 5000, 2732, 2048, true)[10]).toBe(DOF_GATHERED);
		const near = dofBlock(dof(0, 0.25, 100, 0), 0.5, 5000, 1543, 1042, true);
		expect(near[3]).toBeGreaterThan(DOF_PART);
		expect(near[3]).toBeLessThan(DOF_QUARTER_MOST);
		expect(near[10]).toBe(DOF_GATHERED);
	});
});

describe("Bloom, which is Neon's glow", () => {
	const bloom = (threshold: number, intensity = 1, size = 24) => ({
		bloom: { intensity, size, threshold },
		notDrawn: [],
	});

	it("is the glow measured before it when a place has none on, or post effects are off", () => {
		const today = { spread: GLOW_SPREAD, gain: GLOW_GAIN, gate: [0.7, 0.3, 0.3, 0] };
		expect(glowShape(undefined, true)).toEqual(today);
		expect(glowShape(bloom(0.5), false)).toEqual(today);
		const same = glowShape({ bloom: BLOOM_DEFAULT, notDrawn: [] }, true);
		expect(same.spread).toBeCloseTo(GLOW_SPREAD, 9);
		expect(same.gain).toBeCloseTo(GLOW_GAIN, 9);
		expect(same.gate.map((v) => Math.round(v * 1e9) / 1e9)).toEqual(today.gate);
	});

	it("widens with Size as Studio's captures of 8, 24 and 56 do, not in step with it", () => {
		const w = (size: number) => glowShape(bloom(2, 1, size), true).spread / GLOW_SPREAD;
		expect(w(8)).toBeCloseTo(0.28, 5);
		expect(w(56)).toBeCloseTo(1.95, 5);
		expect(w(16)).toBeCloseTo(0.64, 5);
		expect(w(0)).toBe(0);
		const g = (size: number) => glowShape(bloom(2, 1, size), true).gain / GLOW_GAIN;
		expect(g(56)).toBeCloseTo(1.92, 5);
		expect(g(24)).toBe(1);
	});

	it("strengthens more slowly than Intensity, and is gone at 0", () => {
		const g = (intensity: number) => glowShape(bloom(2, intensity), true).gain / GLOW_GAIN;
		expect(g(2)).toBeCloseTo(2 ** 0.6, 5);
		expect(g(0)).toBe(0);
	});

	it("lets dimmer, more see-through Neon glow at a lower Threshold, and less above 2", () => {
		const at = (t: number) => glowShape(bloom(t), true);
		expect(at(1).gate[0]).toBeCloseTo(0.65, 5);
		expect(at(0.75).gate[0]).toBeCloseTo(0.6, 5);
		expect(at(0).gate[2]).toBeCloseTo(1.6, 5);
		expect(at(0).gain).toBeCloseTo(GLOW_GAIN * 1.5, 5);
		// Nothing glows at 10 in Studio: past the brightest Neon's light, about 5.6.
		expect(at(10).gate[0]).toBeGreaterThan(5.6);
	});
});

describe("the post effects' shaders with every test switch off", () => {
	/**
	 * canary.281 changed the composite's shader and the depth of field's for
	 * every frame to add paths only some took, and no test said so. With the
	 * depth of field's test switches off (dofDepthTest, dofSlightTest,
	 * dofOverTest), the view compiles POST and dofWgsl as canary.284 did, to
	 * the character: their lengths and SHA-256, taken from canary.284. What
	 * the switches draw with is in modules of their own, made at first use.
	 * A change meant for these shaders updates these.
	 */
	it("are canary.284's, to the character, the test switches' in modules of their own", () => {
		const { post, dof, dofMulti } = postShaderTexts();
		const hash = (text: string) => [text.length, createHash("sha256").update(text).digest("hex")];
		expect(hash(post)).toEqual([
			10139,
			"5911d4d1b6c1809d543e61b22b6226f97383becd36dc3a2c0d57f35cb1534d6b",
		]);
		expect(hash(dof)).toEqual([
			6342,
			"ea7ec633221dbf8ac7855b75ea15f7589657f9640e7d55319e17afd754c16872",
		]);
		expect(hash(dofMulti)).toEqual([
			6355,
			"11e629d9758a75a2eb53f5493ff0bd74aff9cdacfc96b1b7e0865e74ade9a3f4",
		]);
		// Nothing of the test switches' in either.
		for (const name of ["fsDofOver", "dofLaid", "dofMine", "fsDofQuarter"]) {
			expect(post).not.toContain(name);
			expect(dof).not.toContain(name);
		}
		// Theirs: POST with the composite's depth of field replaced, and three functions added.
		const tests = postDofTestsWgsl();
		expect(tests).not.toBe(post);
		for (const name of ["@fragment fn fsDofOver", "fn dofLaid", "fn dofMine"])
			expect(tests).toContain(name);
		expect(tests).toContain("@fragment fn fsComposite");
		expect(tests.length).toBeGreaterThan(post.length);
	});
});
