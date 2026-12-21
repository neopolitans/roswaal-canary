/**
 * The effect's other settings on a part (SketchbookStyle,
 * SketchbookMaterialProperties): each worked out over the page's into its
 * slot, and each drawn by the view on Dawn on one part and not on those
 * beside it. Without an adapter the drawn tests are skipped.
 *
 * SKETCH_OUT names a folder for the frames, and SKETCH_ROOT another tree's
 * `src`, whose frames' hashes are written in place of this one's: see
 * sketchView.ts.
 */

import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
	cloudInkSet,
	cloudInkSlots,
	cloudInkWidth,
} from "../src/extensions/placeEditor/app/viewport/cloudInk.js";
import {
	SKETCHBOOK_DEFAULTS,
	SKETCHBOOK_EDGES_BY_SLOT,
	SKETCHBOOK_FLOATS,
	SKETCHBOOK_PAGE_WGSL,
	SKETCHBOOK_SLOT_FLOATS,
	type SketchbookSettings,
	SketchbookSlotTable,
	sketchbookEdgesWgsl,
	sketchbookLineDetail,
	sketchbookPageWgsl,
	sketchbookSlotsTold,
	sketchbookUniforms,
} from "../src/extensions/placeEditor/app/viewport/sketchbook.js";
import {
	type SketchbookMaterialSettings,
	sketchbookStyleOf,
} from "../src/extensions/placeEditor/core/lighting.js";
import {
	asBrowser,
	camera,
	found,
	lightingWith,
	note,
	OUT,
	type Settings,
	savePng,
	sceneOf,
	type TestPart,
	viewOf,
} from "./sketchView.js";

const f = Math.fround;
const page = (beside: Partial<SketchbookSettings> = {}): SketchbookSettings => ({
	...SKETCHBOOK_DEFAULTS,
	...beside,
});
/** A look's slot over a page, and the floats of it from `from`. */
function slotOf(own: SketchbookMaterialSettings, settings = page()) {
	const table = new SketchbookSlotTable(settings, [own]);
	const slot = table.slotFor(0, 0);
	const at = slot * SKETCHBOOK_SLOT_FLOATS;
	return {
		table,
		slot,
		of: (from: number, n: number) => [...table.block.slice(at + from, at + from + n)],
	};
}

describe("the effect's other settings, as a part's own", () => {
	it("are read by name, each left out where it is not overridden", () => {
		const set = {
			Intensity: 0.5,
			LineInk: "Contrast",
			LineDetail: 0,
			OutlinesTransparency: 0.25,
			ShadingTransparency: 1,
			ColorTransparency: 0.75,
			HatchBy: "Light",
			SpotBlacks: 0.4,
			SpotColor: [255, 0, 51],
			Palette: "Sepia",
			DuotoneDark: [0, 0, 255],
			DuotoneLight: [255, 255, 0],
			AerialPerspective: 0.6,
			Boil: 1,
		};
		expect(sketchbookStyleOf(set)).toEqual({
			intensity: 0.5,
			lineInk: "Contrast",
			lineDetail: 0,
			outlinesTransparency: 0.25,
			shadingTransparency: 1,
			colorTransparency: 0.75,
			hatchBy: "Light",
			spotBlacks: 0.4,
			spotColor: [1, 0, 0.2],
			palette: "Sepia",
			duotoneDark: [0, 0, 1],
			duotoneLight: [1, 1, 0],
			aerialPerspective: 0.6,
			boil: 1,
		});
		expect(
			sketchbookStyleOf({ Palette: "Inherit", HatchBy: "Inherit", LineInk: "Inherit" }),
		).toEqual({});
	});

	it("are worked out whole into a slot, each it does not say the page's own number", () => {
		const settings = page({
			spotBlacks: 0.3,
			palette: "Sepia",
			aerialPerspective: 0.2,
			intensity: 0.9,
		});
		const plain = slotOf({ hatchStyle: "Woodcut" }, settings);
		const page0 = [...plain.table.block.slice(23, SKETCHBOOK_SLOT_FLOATS)];
		expect(plain.of(23, SKETCHBOOK_SLOT_FLOATS - 23)).toEqual(page0);
		// The page's, as its uniforms have them.
		const u = sketchbookUniforms(settings, {
			viewProjection: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0.5, 1, 0, 0, 0.25, 0],
			eye: [0, 0, 0],
			sun: [0, 1, 0],
			width: 1920,
			height: 1080,
		});
		expect(page0).toEqual([
			...[u[100], u[54], u[81], u[82], u[80]],
			...[u[44], u[96], u[147], u[98]],
			...[u[144], u[145], u[146], u[91]],
			...[u[88], u[89], u[90], u[95]],
			...[u[38], u[39], u[77], u[79]],
			// Oil's, which are told in the slots alone.
			...[settings.strokeSize, settings.strokeFlow, settings.impasto, 0],
		]);
		// One setting its own, the rest the page's.
		const own = slotOf({ outlinesTransparency: 0.25, lineDetail: 0 }, settings);
		expect(own.of(27, 1)).toEqual([0.75]);
		expect(own.of(24, 3)).toEqual(page0.slice(1, 4));
		const detail = sketchbookLineDetail(page({ lineDetail: 0 }));
		expect(own.of(40, 4)).toEqual(
			[detail.creases, detail.colorEdges, detail.bend, detail.folds].map(f),
		);
		// No hatching at all under a ShadingTransparency of 1, and some on a page of none.
		expect(slotOf({ shadingTransparency: 1 }).of(28, 1)).toEqual([0]);
		expect(slotOf({ shadingTransparency: 0 }, page({ shadingTransparency: 1 })).of(28, 1)).toEqual([
			f(SKETCHBOOK_DEFAULTS.hatching),
		]);
	});

	it("share a slot where they come to the same, and none where that is the page's", () => {
		const table = new SketchbookSlotTable(page({ palette: "Sepia" }), [
			{ palette: "Sepia" },
			{ palette: "Natural" },
			{ palette: "Natural", spotBlacks: 0 },
		]);
		expect([0, 1, 2].map((set) => table.slotFor(set, 0))).toEqual([0, 1, 1]);
	});

	it("say what the page must do for them: the edges by the slots, the sun's maps, a boil's steps", () => {
		const settings = page();
		expect(slotOf({ palette: "Sepia" }).table.block.slice(13, 16)).toEqual(new Float32Array(3));
		expect(slotOf({ lineDetail: 1 }).table.block[14]).toBe(1);
		const lit = slotOf({ hatchBy: "Light" });
		expect(lit.table.block[15]).toBe(1);
		const told = () => new Float32Array(SKETCHBOOK_FLOATS);
		expect(sketchbookSlotsTold(told(), lit.table.block, settings, 0, true)[97]).toBe(1);
		expect(sketchbookSlotsTold(told(), lit.table.block, settings, 0, false)[97]).toBe(0);
		expect(lit.table.boil).toBe(0);
		const boiling = slotOf({ boil: 0.5 });
		expect(boiling.table.boil).toBe(0.5);
		expect(boiling.of(23, 1)).toEqual([0.5]);
		// Where a boil of 1 reads its waver at this step: the page's own, were its Boil 1.
		const at = (boil: number) =>
			sketchbookUniforms(page({ boil }), {
				viewProjection: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0.5, 1, 0, 0, 0.25, 0],
				eye: [0, 0, 0],
				sun: [0, 1, 0],
				width: 1920,
				height: 1080,
				time: 3.3,
			});
		const slots = sketchbookSlotsTold(at(0), boiling.table.block, settings, 3.3, false);
		expect([...slots.slice(149, 152)]).toEqual([...at(1).slice(101, 104)]);
		expect([...slots.slice(100, 104)]).toEqual([0, 0, 0, 0]);
	});

	it("are a cloud's where a cloud has something to be drawn by", () => {
		const style: SketchbookMaterialSettings = {
			lineStyle: "Ink",
			palette: "Sepia",
			outlinesTransparency: 0.2,
			boil: 1,
			lineDetail: 1,
			hatchBy: "Light",
			spotBlacks: 1,
			spotColor: [1, 0, 0],
			shadingTransparency: 1,
		};
		expect(cloudInkSet(style)).toEqual({
			lineStyle: "Ink",
			palette: "Sepia",
			outlinesTransparency: 0.2,
			boil: 1,
		});
		// Beside a part, what is said of its lines is let go with its pen.
		const asked: SketchbookMaterialSettings[] = [];
		cloudInkSlots(style, (set) => asked.push(set));
		expect(asked[1]).toEqual({ palette: "Sepia", boil: 1 });
		// Lines on a page that draws none, where the clouds' own say so; and none where they do.
		expect(cloudInkWidth(style, { lineWidth: 1.6, outlinesTransparency: 1 })).toBe(1.6);
		expect(
			cloudInkWidth(
				{ ...style, outlinesTransparency: 1 },
				{ lineWidth: 1.6, outlinesTransparency: 0 },
			),
		).toBe(0);
	});

	it("leave the page with no slots, and its edges, as they were", () => {
		for (const name of ["layersNow", "paletteNow", "boilNow", "linePalette"]) {
			expect(SKETCHBOOK_PAGE_WGSL).not.toContain(name);
			expect(sketchbookPageWgsl(true)).toContain(name);
		}
		expect(sketchbookEdgesWgsl(4)).not.toContain("slotIn");
		const slotted = sketchbookEdgesWgsl(4, true);
		// After the owner's detail is read, nothing asks for the page's.
		const after = slotted.slice(
			slotted.indexOf(SKETCHBOOK_EDGES_BY_SLOT) + SKETCHBOOK_EDGES_BY_SLOT.length,
		);
		for (const name of ["sk.line.z", "sk.line.w", "sk.pen.y", "sk.pen.w"])
			expect(after).not.toContain(name);
	});
});

// -- Drawn by the view ----------------------------------------------------------

/** One of the new settings each, in the order the parts stand: near row first, left to right. */
const LOOKS: readonly [string, Settings][] = [
	["no style", {}],
	["Intensity 0.35", { Intensity: 0.35 }],
	["LineInk Contrast", { LineInk: "Contrast" }],
	["LineDetail 0", { LineDetail: 0 }],
	["OutlinesTransparency 1", { OutlinesTransparency: 1 }],
	["HatchBy Light", { HatchBy: "Light" }],
	["SpotBlacks 0.8, blue", { SpotBlacks: 0.8, SpotColor: [20, 30, 120] }],
	["ShadingTransparency 1", { ShadingTransparency: 1 }],
	["Palette Sepia", { Palette: "Sepia" }],
	[
		"Palette Duotone, green",
		{ Palette: "Duotone", DuotoneDark: [10, 70, 50], DuotoneLight: [240, 250, 200] },
	],
	["ColorTransparency 1", { ColorTransparency: 1 }],
	["AerialPerspective 1", { AerialPerspective: 1 }],
	["Boil 1", { Boil: 1 }],
	["Palette Cyanotype", { Palette: "Cyanotype" }],
	["ColorTransparency and Palette Sanguine", { ColorTransparency: 1, Palette: "Sanguine" }],
];

/** A step of blocks and a ball a look, all alike but for their style. */
function shelf(styled: boolean): TestPart[] {
	return [
		{ size: [400, 2, 400], at: [0, -1, 0], colour: [150, 160, 140] },
		...LOOKS.flatMap(([, look], k): TestPart[] => {
			const x = ((k % 5) - 2) * 11;
			const z = -Math.floor(k / 5) * 13;
			const y = Math.floor(k / 5) * 3;
			const own = styled && k > 0 ? { style: look } : {};
			return [
				{ size: [7, 3, 7], at: [x, y + 1.5, z], colour: [196, 86, 60], turn: 0.5, ...own },
				{ size: [4, 3, 4], at: [x, y + 4.5, z], colour: [70, 60, 90], turn: 0.5, ...own },
				{
					kind: "ball",
					size: [3.4, 3.4, 3.4],
					at: [x, y + 7.7, z],
					colour: [235, 180, 60],
					...own,
				},
			];
		}),
	];
}
const SHELF = camera([0, 24, 27], [0, 5, -11]);

describe.skipIf(!found)("the effect's other settings on parts, on Dawn", () => {
	let back = () => {};
	beforeAll(() => {
		back = asBrowser();
	});
	afterAll(() => back());

	it("draws each on its own parts and leaves the rest", { timeout: 600_000 }, async () => {
		const [w, h] = [1920, 1080];
		const lighting = lightingWith({ EdgeFade: 0 }, { cover: 0 });
		const plain = await viewOf(w, h, sceneOf(shelf(false)));
		const before = await plain.frame(lighting, SHELF);
		savePng("perpart-none", before, w, h);
		expect(plain.inner.sketch.passes.reusable().detailed).toBeUndefined();
		plain.view.destroy();
		await plain.view.gone();
		const styled = await viewOf(w, h, sceneOf(shelf(true)));
		const after = await styled.frame(lighting, SHELF);
		savePng("perpart-each", after, w, h);
		note(
			"perpart.md",
			LOOKS.map(([name], k) => `${Math.floor(k / 5) + 1}.${(k % 5) + 1} ${name}`),
		);
		expect(styled.view.gpuErrors()).toEqual([]);
		expect(styled.inner.sketch.passes.reusable().detailed).toBeDefined();
		// A boil on one part steps the view, on a page that has none.
		expect(styled.inner.sketchTimer).toBeDefined();
		// Each look changed its own stack: the pixels about its middle.
		const vp = styled.inner.frameVp as Float32Array;
		const changed = LOOKS.map((_, k) => {
			const at = [((k % 5) - 2) * 11, Math.floor(k / 5) * 3 + 4, -Math.floor(k / 5) * 13, 1];
			const clip = [0, 1, 3].map((r) => at.reduce((sum, v, c) => sum + vp[c * 4 + r] * v, 0));
			const cx = Math.round((clip[0] / clip[2] / 2 + 0.5) * w);
			const cy = Math.round((0.5 - clip[1] / clip[2] / 2) * h);
			let n = 0;
			for (let y = cy - 60; y < cy + 60; y++)
				for (let x = cx - 60; x < cx + 60; x++) {
					const i = (y * w + x) * 4;
					if (
						Math.abs(after[i] - before[i]) +
							Math.abs(after[i + 1] - before[i + 1]) +
							Math.abs(after[i + 2] - before[i + 2]) >
						12
					)
						n++;
				}
			return n;
		});
		expect(changed[0]).toBe(0);
		changed.slice(1).forEach((n, k) => {
			expect(n, LOOKS[k + 1][0]).toBeGreaterThan(40);
		});
		styled.view.destroy();
		await styled.view.gone();
	});

	it("draws lines on one part of a page that has none", { timeout: 600_000 }, async () => {
		const [w, h] = [1280, 720];
		const parts = shelf(false);
		parts[1] = { ...parts[1], style: { OutlinesTransparency: 0, LineOvershoot: 12 } };
		const v = await viewOf(w, h, sceneOf(parts));
		const shot = await v.frame(
			lightingWith({ EdgeFade: 0, OutlinesTransparency: 1 }, { cover: 0 }),
			SHELF,
		);
		savePng("perpart-lines-on-one", shot, w, h);
		expect(v.inner.slotsGpu.strokedParts).toBe(1);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
	});

	it("draws a place that sets none of them as it was", { timeout: 900_000 }, async () => {
		if (!OUT) return;
		const lines: string[] = [];
		const costs: string[] = [];
		const old = shelf(false).map(
			(part, k): TestPart =>
				k === 0
					? part
					: {
							...part,
							style: [
								{ HatchStyle: "Woodcut" },
								{ LineStyle: "Brush", LineColor: [30, 60, 160] },
								{ ShadingStyle: "Gouache", Wash: 0.9 },
								{ Keep: "Keep" },
								{ LineExtent: 0.7, LineFade: "Ends" },
							][k % 5],
						},
		);
		for (const [w, h] of [
			[1920, 1080],
			[2732, 2048],
		])
			for (const [name, parts] of [
				["no styles", shelf(false)],
				["the styles there were", old],
			] as const) {
				const v = await viewOf(w, h, sceneOf(parts));
				for (const [of, settings] of [
					["no page", null],
					["a page", {}],
					[
						"Duotone, boiling, by light",
						{ Palette: "Duotone", Boil: 0.5, HatchBy: "Light", SpotBlacks: 0.4 },
					],
				] as const) {
					if (settings && "Boil" in settings) v.inner.sketchClock = () => 1234;
					const shot = await v.frame(lightingWith(settings), SHELF);
					lines.push(
						`${w}x${h} ${name}, ${of}: ${createHash("sha256").update(shot).digest("hex").slice(0, 16)}`,
					);
				}
				const took = await v.cost(SHELF);
				costs.push(
					`${w}x${h} ${name}: ${Object.entries(took)
						.map(([step, ms]) => `${step} ${ms.toFixed(3)}`)
						.join(", ")} ms`,
				);
				v.view.destroy();
				await v.view.gone();
			}
		note(process.env.SKETCH_ROOT ? "costs-other.txt" : "costs-this.txt", costs);
		note(process.env.SKETCH_ROOT ? "hashes-other.txt" : "hashes-this.txt", lines);
	});
});
