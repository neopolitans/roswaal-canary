/**
 * SSREffect's arithmetic (ssr.ts): which levels draw it and how finely, the
 * materials' weights by their rows, the shader's block, and when it is
 * drawn at all -- never without one in the lighting, without Roswaal's own
 * objects on, or below the levels that draw it. WebGL2 draws none, and
 * Properties says so.
 */

import { describe, expect, it } from "vitest";
import {
	qualityLevel,
	TOP_LEVEL,
	viewQuality,
} from "../src/extensions/placeEditor/app/viewport/quality.js";
import {
	FEATURE_BIT,
	featureBits,
	litFor,
	QUALITY_PRESETS,
	STUDIO_FEATURES,
} from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import {
	SSR_BLOCK,
	SSR_FROM_LEVEL,
	SSR_LINGER_FRAMES,
	SSR_MIRROR_SPREAD,
	SSR_SMOOTH,
	SSR_SPREADS_AT,
	SSR_STEPS_FLOOR,
	SSR_STEPS_LEAST,
	SSR_TINTS_AT,
	SSR_WEIGHTS_AT,
	seenSize,
	ssrBlock,
	ssrDrawn,
	ssrInRuns,
	ssrNotes,
	ssrQuality,
	ssrReflects,
	ssrRowsBefore,
	ssrSpread,
	ssrSpreadOf,
	ssrSpreads,
	ssrSteps,
	ssrTints,
	ssrWeights,
} from "../src/extensions/placeEditor/app/viewport/ssr.js";
import { FULL_QUALITY } from "../src/extensions/placeEditor/app/viewport/view.js";
import type {
	LightingParams,
	PostEffects,
	SsrSettings,
} from "../src/extensions/placeEditor/core/lighting.js";
import { MATERIALS } from "../src/extensions/placeEditor/core/materials.js";
import { SCENE_STRIDE } from "../src/extensions/placeEditor/core/scene.js";

const SSR: SsrSettings = { intensity: 0.8, maxDistance: 256, thickness: 1.5, materials: {} };
const post = (ssr?: SsrSettings): PostEffects => ({ notDrawn: [], ...(ssr ? { ssr } : {}) });
const lighting = (ssr?: SsrSettings) =>
	({
		sunColour: [1, 1, 1],
		ambient: [0, 0, 0],
		indoor: [0, 0, 0],
		skyIndoor: [0, 0, 0],
		fog: { start: 0, end: 1, colour: [0, 0, 0], on: false },
		post: post(ssr),
		notes: [],
	}) as unknown as LightingParams;

describe("SSREffect: which levels draw it", () => {
	it("is not drawn below Level 19, where Sky reflections starts, and more finely from Level 22", () => {
		for (let level = 1; level < SSR_FROM_LEVEL; level++) expect(ssrQuality(level)).toBeNull();
		expect(ssrQuality(Number.NaN)).toBeNull();
		const tiers = [19, 21, 22].map((l) => ssrQuality(l)!);
		expect(tiers.map((t) => t.steps)).toEqual([48, 48, 192]);
		expect(tiers.map((t) => t.scale)).toEqual([2, 2, 1]);
		expect(tiers.map((t) => t.taps)).toEqual([1, 1, 3]);
		// In groups at every level: the picture is the same, the reads fewer.
		expect(tiers.every((t) => t.group > 1)).toBe(true);
		for (let level = SSR_FROM_LEVEL; level < 25; level++) {
			const [a, b] = [ssrQuality(level)!, ssrQuality(level + 1)!];
			expect(b.steps).toBeGreaterThanOrEqual(a.steps);
			expect(b.scale).toBeLessThanOrEqual(a.scale);
		}
	});

	it("starts at the first level whose reflections are on, and no level below draws it", () => {
		// The effect is left out without Sky reflections (litFor), so a level
		// with a quality for it and no reflections would never draw one.
		for (let level = 1; level <= TOP_LEVEL; level++)
			expect(ssrQuality(level) !== null, `Level ${level}`).toBe(
				qualityLevel(level).features.skyReflections,
			);
	});

	it("reaches the view with its level, and a view told nothing draws none", () => {
		expect(viewQuality(qualityLevel(5)).ssr).toBeNull();
		expect(viewQuality(qualityLevel(TOP_LEVEL)).ssr).toEqual(ssrQuality(TOP_LEVEL));
		expect(FULL_QUALITY.ssr).toBeUndefined();
	});

	it("keeps a frame the level's share of the view's size, with no level past a texel", () => {
		expect(seenSize(1920, 1080, ssrQuality(21)!)).toEqual({ width: 960, height: 540, levels: 5 });
		expect(seenSize(1921, 1081, ssrQuality(19)!)).toEqual({ width: 961, height: 541, levels: 5 });
		expect(seenSize(1920, 1080, ssrQuality(25)!)).toEqual({ width: 1920, height: 1080, levels: 6 });
		expect(seenSize(6, 2, ssrQuality(21)!)).toEqual({ width: 3, height: 1, levels: 2 });
		expect(seenSize(0, 0, ssrQuality(21)!)).toEqual({ width: 1, height: 1, levels: 1 });
	});
});

describe("SSREffect: its materials and its block", () => {
	it("gives each material's row its weight, within 0 and 1, and the rest none", () => {
		const w = ssrWeights({ Glass: 1, SmoothPlastic: 0.4, Concrete: 7, Ice: -2, NoSuch: 1 });
		const at = (name: string) => w[MATERIALS.findIndex((m) => m.name === name)];
		expect(w.length).toBe(MATERIALS.length);
		expect(at("Glass")).toBe(1);
		expect(at("SmoothPlastic")).toBeCloseTo(0.4, 6);
		expect(at("Concrete")).toBe(1);
		expect(at("Ice")).toBe(0);
		expect(at("Plastic")).toBe(0);
		expect([...w].filter((v) => v > 0).length).toBe(3);
		// A name an object has by inheritance is no material.
		expect([...ssrWeights({ toString: 1 } as never)].every((v) => v === 0)).toBe(true);
		expect([...ssrWeights({ Glass: Number.NaN })].every((v) => v === 0)).toBe(true);
	});

	it("lays the block out as SsrU reads it", () => {
		const q = ssrQuality(21)!;
		const vp = Array.from({ length: 16 }, (_, i) => i + 1);
		const block = ssrBlock(
			{ ...SSR, materials: { Plastic: 0.25, Rubber: 0.5 } },
			q,
			{ viewProj: vp, eye: [7, 8, 9], levels: 5 },
			1.43,
		);
		expect(block.length).toBe(SSR_BLOCK);
		expect(SSR_BLOCK % 4).toBe(0);
		expect(SSR_BLOCK - SSR_WEIGHTS_AT).toBeGreaterThanOrEqual(MATERIALS.length);
		expect([...block.subarray(0, 16)]).toEqual(vp);
		expect([...block.subarray(16, 20)]).toEqual([7, 8, 9, 1]);
		expect(block[20]).toBeCloseTo(0.8, 6);
		expect([...block.subarray(21, 24)]).toEqual([256, 1.5, q.steps]);
		expect([...block.subarray(24, 27)]).toEqual([q.refine, 4, q.taps]);
		expect(block[27]).toBeCloseTo(1.43, 6);
		expect([...block.subarray(28, 32)]).toEqual([q.group, 0, 0, 0]);
		expect(SSR_WEIGHTS_AT).toBe(32);
		// Plastic is row 0, Rubber the last.
		expect(block[SSR_WEIGHTS_AT]).toBe(0.25);
		expect(block[SSR_WEIGHTS_AT + MATERIALS.length - 1]).toBe(0.5);
		// No tint said: every material's is white.
		expect(SSR_TINTS_AT).toBeGreaterThanOrEqual(SSR_WEIGHTS_AT + MATERIALS.length);
		expect(SSR_SPREADS_AT - SSR_TINTS_AT).toBe(MATERIALS.length * 4);
		expect([...block.subarray(SSR_TINTS_AT, SSR_SPREADS_AT)].every((v) => v === 1)).toBe(true);
		// Then each material's spread, by its row.
		expect(SSR_BLOCK - SSR_SPREADS_AT).toBeGreaterThanOrEqual(MATERIALS.length);
		expect([...block.subarray(SSR_SPREADS_AT, SSR_SPREADS_AT + MATERIALS.length)]).toEqual([
			...ssrSpreads(),
		]);
	});

	it("gives each material's row its tint, within 0 and 1, and the rest white", () => {
		const t = ssrTints({ Glass: [1, 0.5, 0], Ice: [2, -1, Number.NaN], NoSuch: [0, 0, 0] });
		const at = (name: string) => {
			const row = MATERIALS.findIndex((m) => m.name === name);
			return [...t.subarray(row * 4, row * 4 + 3)];
		};
		expect(t.length).toBe(MATERIALS.length * 4);
		expect(at("Glass")).toEqual([1, 0.5, 0]);
		expect(at("Ice")).toEqual([1, 0, 1]);
		expect(at("Plastic")).toEqual([1, 1, 1]);
		expect([...ssrTints(undefined)].every((v) => v === 1)).toBe(true);
		expect([...ssrTints({ toString: [0, 0, 0] } as never)].every((v) => v === 1)).toBe(true);
		const block = ssrBlock(
			{ ...SSR, tints: { Plastic: [0.25, 0.5, 0.75] } },
			ssrQuality(21)!,
			null,
		);
		expect([...block.subarray(SSR_TINTS_AT, SSR_TINTS_AT + 3)]).toEqual([0.25, 0.5, 0.75]);
	});

	it("says there is no kept frame until one is", () => {
		const block = ssrBlock(SSR, ssrQuality(21)!, null);
		expect([...block.subarray(0, 20)].every((v) => v === 0)).toBe(true);
		expect(block[25]).toBe(0);
	});

	it("spreads a rough material's reflection wider than a glossy one's", () => {
		const gloss = (name: string) => MATERIALS.find((m) => m.name === name)!.gloss;
		expect(ssrSpread(gloss("SmoothPlastic"))).toBeLessThan(ssrSpread(gloss("Plastic")));
		expect(ssrSpread(gloss("Concrete"))).toBeGreaterThan(Math.tan((5 * Math.PI) / 180));
		expect(ssrSpread(gloss("Concrete"))).toBeLessThan(Math.tan((10 * Math.PI) / 180));
		// The rough ones by their gloss, as they were.
		for (const name of ["Plastic", "Metal", "Wood", "Concrete", "Brick", "Fabric"])
			expect(ssrSpreadOf(name), name).toBe(ssrSpread(gloss(name)));
		expect(ssrSpreadOf("NoSuch")).toBe(ssrSpread(0));
	});

	it("keeps the smooth materials' reflections sharp: under a quarter of a degree", () => {
		const quarter = Math.tan((0.25 * Math.PI) / 180);
		for (const name of [
			"Glass",
			"Water",
			"Ice",
			"Marble",
			"SmoothPlastic",
			"Foil",
			"CeramicTiles",
		]) {
			expect(
				MATERIALS.some((m) => m.name === name),
				name,
			).toBe(true);
			expect(ssrSpreadOf(name), name).toBeLessThan(quarter);
			expect(ssrSpreadOf(name), name).toBeGreaterThan(0);
		}
		expect(ssrSpreadOf("Glass")).toBeLessThan(ssrSpreadOf("SmoothPlastic"));
		// Every name a material's, and all sharper than the glossiest rough one's.
		const roughest = Math.min(
			...MATERIALS.filter((m) => !Object.hasOwn(SSR_SMOOTH, m.name)).map((m) => ssrSpread(m.gloss)),
		);
		for (const [name, spread] of Object.entries(SSR_SMOOTH)) {
			expect(
				MATERIALS.some((m) => m.name === name),
				name,
			).toBe(true);
			expect(spread, name).toBeLessThan(roughest / 4);
		}
		const spreads = ssrSpreads();
		expect(spreads.length).toBe(MATERIALS.length);
		MATERIALS.forEach((m, i) => expect(spreads[i], m.name).toBe(Math.fround(ssrSpreadOf(m.name))));
	});
});

describe("SSREffect: how many samples a reflection is followed with", () => {
	const spread = ssrSpreadOf;

	it("keeps every sample for a whole reflection in a mirror's material", () => {
		for (const steps of [48, 192])
			for (const name of ["Glass", "Ice", "Marble", "SmoothPlastic", "Plastic"])
				expect(ssrSteps(steps, 1, spread(name)), name).toBe(steps);
		// Past 1, as a weight never is: no more than the level's.
		expect(ssrSteps(192, 3, spread("Glass"))).toBe(192);
	});

	it("follows a fainter reflection with fewer, by the square root of its share", () => {
		const g = spread("SmoothPlastic");
		expect(ssrSteps(192, 0.25, g)).toBe(96);
		expect(ssrSteps(192, 0.5, g)).toBe(Math.ceil(192 * Math.SQRT1_2));
		let last = 0;
		for (let w = 0; w <= 1.0001; w += 0.05) {
			const n = ssrSteps(192, w, g);
			expect(n).toBeGreaterThanOrEqual(last);
			last = n;
		}
	});

	it("follows a rough material's with fewer, by how far its spread is past a mirror's", () => {
		expect(spread("Plastic")).toBeLessThanOrEqual(SSR_MIRROR_SPREAD);
		expect(spread("Concrete")).toBeGreaterThan(SSR_MIRROR_SPREAD * 2);
		const concrete = ssrSteps(192, 1, spread("Concrete"));
		expect(concrete).toBe(Math.ceil((192 * SSR_MIRROR_SPREAD) / spread("Concrete")));
		expect(concrete).toBeLessThan(96);
		expect(ssrSteps(192, 1, spread("Wood"))).toBeGreaterThan(concrete);
	});

	it("never follows with under a quarter of them, or under Levels 19 to 21's own count", () => {
		expect(SSR_STEPS_FLOOR).toBe(ssrQuality(SSR_FROM_LEVEL)?.steps);
		for (const weight of [0, 0.001, 0.05]) {
			expect(ssrSteps(192, weight, spread("Concrete"))).toBe(192 * SSR_STEPS_LEAST);
			// Those levels follow every reflection with all they have.
			expect(ssrSteps(48, weight, spread("Concrete"))).toBe(48);
			expect(ssrSteps(400, weight, ssrSpread(0))).toBe(100);
			expect(ssrSteps(24, weight, ssrSpread(0))).toBe(24);
		}
	});

	it("is the shader's own arithmetic", async () => {
		const { ssrShader } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
		const text = ssrShader(false);
		expect(text).toContain(`let rough = min(${SSR_MIRROR_SPREAD} / spread, 1.0);`);
		expect(text).toContain(
			`let part = max(sqrt(clamp(weight, 0.0, 1.0)) * rough, ${SSR_STEPS_LEAST});`,
		);
		expect(text).toContain(
			`let most = min(max(i32(ceil(ssrU.opt.w * part)), ${SSR_STEPS_FLOOR}), i32(ssrU.opt.w));`,
		);
		// The share of the pixel that is its reflection, as surface() has it.
		expect(text).toContain("ssrSees(i, n, r, ssrSpreadOf(row), wet)");
		// Each material's spread from the block, as ssrSpreads lays it out.
		expect(text).toContain(
			"fn ssrSpreadOf(row: u32) -> f32 { return ssrU.spreads[row >> 2u][row & 3u]; }",
		);
		// The block as ssrBlock lays it out, the samples a group after `how`.
		expect(text).toContain("opt: vec4f, how: vec4f, more: vec4f, mats:");
		expect(text).toContain("i32(ssrU.more.x)");
	});
});

describe("SSREffect: which parts reflect", () => {
	const row = (name: string) => MATERIALS.findIndex((m) => m.name === name);
	const look = (name: string, reflectance = 0) => row(name) | (Math.round(reflectance * 255) << 8);
	const none = ssrWeights({});

	it("says a part reflects by its Reflectance or its material's weight, with Intensity", () => {
		expect(ssrReflects(look("SmoothPlastic"), 1, none)).toBe(false);
		expect(ssrReflects(look("SmoothPlastic", 0.2), 1, none)).toBe(true);
		expect(ssrReflects(look("SmoothPlastic", 0.2), 0, none)).toBe(false);
		expect(ssrReflects(look("Concrete"), 1, ssrWeights({ Concrete: 0.3 }))).toBe(true);
		expect(ssrReflects(look("Concrete"), 1, ssrWeights({ Brick: 1 }))).toBe(false);
		// Too little to be mixed in at all: the shader's own least.
		expect(ssrReflects(look("Concrete"), 0.001, ssrWeights({ Concrete: 0.5 }))).toBe(false);
		// The texture's layer and the rest of the look, above its two low bytes, say nothing.
		expect(ssrReflects(look("SmoothPlastic") | (0x7fff << 16), 1, none)).toBe(false);
	});

	it("takes Glass as always reflecting, a ForceField as never, and an unknown row as reflecting", () => {
		expect(ssrReflects(look("Glass"), 0.5, none)).toBe(true);
		expect(ssrReflects(look("Glass"), 0, none)).toBe(false);
		expect(ssrReflects(look("ForceField", 1), 1, ssrWeights({ ForceField: 1 }))).toBe(false);
		expect(ssrReflects(250, 1, none)).toBe(true);
	});

	it("counts the rows that reflect before each, and finds one in a run", () => {
		const looks = [
			look("Concrete"),
			look("SmoothPlastic", 1),
			look("Brick"),
			look("Brick"),
			look("Glass"),
			look("Concrete"),
		];
		// Rows with something before them in their buffer, as a list's may have.
		const buffer = new Float32Array((looks.length + 1) * SCENE_STRIDE);
		const data = buffer.subarray(SCENE_STRIDE);
		const words = new Uint32Array(data.buffer, data.byteOffset, data.length);
		looks.forEach((l, i) => {
			words[i * SCENE_STRIDE + 14] = l;
		});
		const before = ssrRowsBefore(data, looks.length, 1, none);
		expect([...before]).toEqual([0, 0, 1, 1, 1, 2, 2]);
		expect(ssrInRuns(before, [])).toBe(false);
		expect(ssrInRuns(before, [0, 1])).toBe(false);
		expect(ssrInRuns(before, [0, 2])).toBe(true);
		expect(ssrInRuns(before, [2, 2])).toBe(false);
		expect(ssrInRuns(before, [0, 1, 2, 2, 5, 1])).toBe(false);
		expect(ssrInRuns(before, [0, 1, 2, 2, 4, 1])).toBe(true);
		// Another Intensity or weight is another count.
		expect([...ssrRowsBefore(data, looks.length, 0, none)]).toEqual([0, 0, 0, 0, 0, 0, 0]);
		expect(ssrRowsBefore(data, looks.length, 1, ssrWeights({ Brick: 1 }))[6]).toBe(4);
		expect(SSR_LINGER_FRAMES).toBeGreaterThan(2);
	});
});

describe("SSREffect: when it is drawn", () => {
	const q = ssrQuality(21);

	it("is drawn only with one in the lighting, post effects on, at a level that draws it", () => {
		expect(ssrDrawn(post(SSR), true, q)).toBe(true);
		expect(ssrDrawn(post(), true, q)).toBe(false);
		expect(ssrDrawn(undefined, true, q)).toBe(false);
		expect(ssrDrawn(post(SSR), false, q)).toBe(false);
		expect(ssrDrawn(post(SSR), true, null)).toBe(false);
		expect(ssrDrawn(post(SSR), true, undefined)).toBe(false);
		expect(ssrDrawn(post({ ...SSR, intensity: 0 }), true, q)).toBe(false);
	});

	it("reaches the view only where Roswaal's own objects are on", () => {
		const given = lighting(SSR);
		expect(litFor(given, STUDIO_FEATURES).post.ssr).toBeUndefined();
		expect(litFor(given, STUDIO_FEATURES, false).post.ssr).toBeUndefined();
		expect(litFor(given, STUDIO_FEATURES, true).post.ssr).toEqual(SSR);
		// Reflections switched off: it is one of them.
		const noReflections = { ...STUDIO_FEATURES, skyReflections: false };
		expect(litFor(given, noReflections, true).post.ssr).toBeUndefined();
		// The place's own lighting is left as read, and one without an SSREffect gains no key.
		expect(given.post.ssr).toEqual(SSR);
		expect("ssr" in litFor(lighting(), STUDIO_FEATURES, true).post).toBe(false);
		expect("ssr" in litFor(given, STUDIO_FEATURES).post).toBe(false);
	});

	it("has a bit of its own that no switch or level sets", () => {
		const others = Object.entries(FEATURE_BIT).filter(([name]) => name !== "ssr");
		for (const [, bit] of others) expect(bit & FEATURE_BIT.ssr).toBe(0);
		// A float carries the bits exactly: see FEATURE_BIT.
		expect(FEATURE_BIT.ssr).toBeLessThan(2 ** 24);
		for (const preset of QUALITY_PRESETS)
			expect(featureBits(preset.features) & FEATURE_BIT.ssr).toBe(0);
	});
});

describe("SSREffect: what Properties says", () => {
	const notes: [string, string][] = [
		["Sky", "Its images, once downloaded"],
		["Post effects", "Bloom, DepthOfField"],
	];

	it("names it where WebGPU draws it, and as not drawn yet under WebGL2", () => {
		expect(ssrNotes(notes, post(SSR), true, "WebGPU")[1]).toEqual([
			"Post effects",
			"Bloom, DepthOfField, SSR",
		]);
		expect(ssrNotes(notes, post(SSR), true, "WebGL2")[1]).toEqual([
			"Post effects",
			"Bloom, DepthOfField, SSR (not drawn yet)",
		]);
		expect(ssrNotes([], post(SSR), true, "WebGL2")).toEqual([
			["Post effects", "SSR (not drawn yet)"],
		]);
	});

	it("leaves the notes as they are with none, with Roswaal's own off, or before a renderer", () => {
		expect(ssrNotes(notes, post(), true, "WebGL2")).toBe(notes);
		expect(ssrNotes(notes, post(SSR), false, "WebGL2")).toBe(notes);
		expect(ssrNotes(notes, post(SSR), false, "WebGPU")).toBe(notes);
		expect(ssrNotes(notes, post(SSR), true, null)).toBe(notes);
		// Never written into: the lighting's own notes are the place's.
		ssrNotes(notes, post(SSR), true, "WebGPU");
		expect(notes[1][1]).toBe("Bloom, DepthOfField");
	});
});
