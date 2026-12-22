/**
 * What Properties shows of a Roswaal object beyond its settings' fields:
 * SketchbookEffect's headings, the settings the others' values leave doing
 * nothing, the preset its values match, Reset to defaults, and the line
 * that says why the 3D view does not draw it.
 *
 * The conditions are the renderer's (viewport/sketchbook.ts): those the
 * uniforms alone show are held to them here; the rest were read from its
 * page shader, as roswaalObjects.ts says beside them.
 */

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import type { PlaceInstanceInfo, PlaceOutline } from "../src/core/rbx/browse.js";
import { readRbx } from "../src/core/rbx/index.js";
import {
	type EffectsView,
	effectNotDrawn,
	materialNotUsed,
	notDrawnText,
	objectNotDrawn,
} from "../src/core/rbx/roswaalDrawn.js";
import {
	atDefault,
	conditionHolds,
	conditionText,
	roswaalSection,
	sameSettingValue,
	settingGroups,
	settingWrite,
	standInsFor,
	unmetConditions,
	usedWhenText,
} from "../src/core/rbx/roswaalEdit.js";
import {
	ROSWAAL_CLASSES,
	type RoswaalSetting,
	type RoswaalValue,
} from "../src/core/rbx/roswaalObjects.js";
import {
	DEFAULTS_PRESET,
	defaultWrites,
	matchesPreset,
	presetShown,
	presetValues,
	presetWrites,
	SKETCHBOOK_PRESETS,
} from "../src/core/rbx/sketchbookPresets.js";
import {
	SKETCHBOOK_DEFAULTS,
	type SketchbookSettings,
	sketchbookBoilWait,
	sketchbookUniforms,
} from "../src/extensions/placeEditor/app/viewport/sketchbook.js";
import { readPostEffects } from "../src/extensions/placeEditor/core/lighting.js";
import { ApiSession } from "../src/server/routes.js";
import { buildPlace, service } from "./rbxfixture.js";

const SKETCH = ROSWAAL_CLASSES.SketchbookEffect;
const defaultsOf = (className: string): Record<string, RoswaalValue> =>
	Object.fromEntries(ROSWAAL_CLASSES[className].settings.map((s) => [s.name, s.default]));

describe("SketchbookEffect's headings", () => {
	it("list every setting once, under a heading of its own, Enabled first", () => {
		const groups = settingGroups(SKETCH);
		expect(groups.every((group) => group.category !== null)).toBe(true);
		const names = groups.flatMap((group) => group.settings.map((s) => s.name));
		expect([...names].sort()).toEqual(SKETCH.settings.map((s) => s.name).sort());
		expect(new Set(names).size).toBe(names.length);
		expect(names[0]).toBe("Enabled");
		// Each heading names settings the class has, and only those.
		const known = new Set(SKETCH.settings.map((s) => s.name));
		for (const category of SKETCH.categories ?? [])
			for (const name of category.settings)
				expect(known, `${category.name}: ${name}`).toContain(name);
		const headings = (SKETCH.categories ?? []).map((c) => c.name);
		expect(new Set(headings).size).toBe(headings.length);
		expect(groups.every((group) => group.settings.length > 0)).toBe(true);
	});

	it("leave the smaller classes flat, in their own order", () => {
		for (const name of ["SSREffect", "SSRMaterialProperties"]) {
			const known = ROSWAAL_CLASSES[name];
			expect(known.categories).toBeUndefined();
			expect(settingGroups(known)).toEqual([{ category: null, settings: [...known.settings] }]);
		}
	});

	it("list a setting no heading names after them, never losing it", () => {
		const extra: RoswaalSetting = {
			name: "Later",
			kind: "bool",
			default: false,
			description: "Added after.",
		};
		const groups = settingGroups({ ...SKETCH, settings: [...SKETCH.settings, extra] });
		expect(groups.at(-1)).toEqual({ category: null, settings: [extra] });
	});
});

describe("when a setting does anything", () => {
	it("names settings of its own class, in a test of their kind", () => {
		for (const known of Object.values(ROSWAAL_CLASSES)) {
			const byName = new Map(known.settings.map((s) => [s.name, s]));
			for (const setting of known.settings)
				for (const condition of setting.appliesWhen ?? []) {
					const said = `${known.name}.${setting.name}: ${conditionText(condition)}`;
					const other = byName.get(condition.setting);
					expect(other, said).toBeDefined();
					expect(condition.setting, said).not.toBe(setting.name);
					if ("is" in condition || "isNot" in condition) {
						expect(other!.kind, said).toBe("enum");
						const items = "is" in condition ? condition.is : condition.isNot;
						for (const item of items)
							expect((other as { items: readonly string[] }).items, said).toContain(item);
					} else if ("above" in condition || "below" in condition) {
						expect(other!.kind, said).toBe("number");
						const { min, max } = other as { min: number; max: number };
						const at = "above" in condition ? condition.above : condition.below;
						expect(at >= min && at <= max, said).toBe(true);
					} else expect(other!.kind, said).toBe("bool");
					// At the defaults, every setting is used but those the defaults leave out.
				}
		}
	});

	it("is the list decided for each class, said in Properties' words", () => {
		const said = (className: string) =>
			Object.fromEntries(
				ROSWAAL_CLASSES[className].settings
					.filter((s) => s.appliesWhen)
					.map((s) => [s.name, usedWhenText(s.appliesWhen!)]),
			);
		expect(said("SketchbookEffect")).toEqual({
			LineWidth: "Used when OutlinesTransparency is below 1.",
			LineStyle: "Used when LineWidth is above 0 and OutlinesTransparency is below 1.",
			LineDetail: "Used when LineWidth is above 0 and OutlinesTransparency is below 1.",
			LineExtent: "Used when LineWidth is above 0 and OutlinesTransparency is below 1.",
			LineFade: "Used when LineWidth is above 0 and OutlinesTransparency is below 1.",
			LineFadeLength:
				"Used when LineFade is not None and LineWidth is above 0 and OutlinesTransparency is below 1.",
			LineOvershoot: "Used when LineWidth is above 0 and OutlinesTransparency is below 1.",
			LinePressure: "Used when LineWidth is above 0 and OutlinesTransparency is below 1.",
			BrushTexture:
				"Used when LineStyle is Brush and LineWidth is above 0 and OutlinesTransparency is below 1.",
			InFocusRadius: "Used when FocusDistance is above 0.",
			HatchStyle: "Used when ShadingTransparency is below 1.",
			EdgeStyle: "Used when EdgeFade is above 0.",
			EdgeFadeShape: "Used when EdgeFade is above 0.",
			DuotoneDark: "Used when Palette is Duotone.",
			DuotoneLight: "Used when Palette is Duotone.",
			SpotBlacks: "Used when ShadingTransparency is below 1.",
			HatchBy: "Used when HatchStyle is not None and ShadingTransparency is below 1.",
			BoilRate: "Used when Boil is above 0.",
			FocusShape: "Used when FocusDistance is above 0.",
			TransitionWidth: "Used when TransitionStyle is not Automatic or Hard.",
			SpotColor: "Used when SpotBlacks is above 0 and ShadingTransparency is below 1.",
			StrokeSize: "Used when ShadingStyle is Oil.",
			StrokeFlow: "Used when ShadingStyle is Oil.",
			Impasto: "Used when ShadingStyle is Oil.",
			StrokeAlong: "Used when ShadingStyle is Oil.",
			PainterlyLight: "Used when ShadingStyle is Oil.",
			ShadowTint: "Used when ShadingStyle is Oil and PainterlyLight is above 0.",
			LightTint: "Used when ShadingStyle is Oil and PainterlyLight is above 0.",
			BandTint: "Used when ShadingStyle is Oil and PainterlyLight is above 0.",
			StrokeTaper: "Used when ShadingStyle is Oil.",
		});
		const perPart = {
			LineStyle: "Used when Keep is not Keep.",
			OverrideLineColor: "Used when Keep is not Keep.",
			LineColor: "Used when Keep is not Keep and OverrideLineColor is on.",
			OverrideLineExtent: "Used when Keep is not Keep.",
			LineExtent: "Used when Keep is not Keep and OverrideLineExtent is on.",
			LineFade: "Used when Keep is not Keep.",
			OverrideLineFadeLength: "Used when Keep is not Keep and LineFade is not None.",
			LineFadeLength:
				"Used when Keep is not Keep and LineFade is not None and OverrideLineFadeLength is on.",
			OverrideLineOvershoot: "Used when Keep is not Keep.",
			LineOvershoot: "Used when Keep is not Keep and OverrideLineOvershoot is on.",
			LinePressure: "Used when Keep is not Keep.",
			BrushTexture: "Used when Keep is not Keep and LineStyle is Inherit or Brush.",
			HatchStyle: "Used when Keep is not Keep.",
			ShadingStyle: "Used when Keep is not Keep.",
			OverrideWash: "Used when Keep is not Keep.",
			Wash: "Used when Keep is not Keep and OverrideWash is on.",
			OverrideIntensity: "Used when Keep is not Keep.",
			Intensity: "Used when Keep is not Keep and OverrideIntensity is on.",
			LineInk: "Used when Keep is not Keep.",
			OverrideLineDetail: "Used when Keep is not Keep.",
			LineDetail: "Used when Keep is not Keep and OverrideLineDetail is on.",
			OverrideOutlinesTransparency: "Used when Keep is not Keep.",
			OutlinesTransparency: "Used when Keep is not Keep and OverrideOutlinesTransparency is on.",
			HatchBy: "Used when Keep is not Keep and HatchStyle is not None.",
			OverrideSpotBlacks: "Used when Keep is not Keep.",
			SpotBlacks: "Used when Keep is not Keep and OverrideSpotBlacks is on.",
			OverrideSpotColor: "Used when Keep is not Keep.",
			SpotColor: "Used when Keep is not Keep and OverrideSpotColor is on.",
			OverrideShadingTransparency: "Used when Keep is not Keep.",
			ShadingTransparency: "Used when Keep is not Keep and OverrideShadingTransparency is on.",
			Palette: "Used when Keep is not Keep.",
			OverrideDuotoneDark: "Used when Keep is not Keep and Palette is Inherit or Duotone.",
			DuotoneDark:
				"Used when Keep is not Keep and Palette is Inherit or Duotone and OverrideDuotoneDark is on.",
			OverrideDuotoneLight: "Used when Keep is not Keep and Palette is Inherit or Duotone.",
			DuotoneLight:
				"Used when Keep is not Keep and Palette is Inherit or Duotone and OverrideDuotoneLight is on.",
			OverrideColorTransparency: "Used when Keep is not Keep.",
			ColorTransparency: "Used when Keep is not Keep and OverrideColorTransparency is on.",
			OverrideAerialPerspective: "Used when Keep is not Keep.",
			AerialPerspective: "Used when Keep is not Keep and OverrideAerialPerspective is on.",
			OverrideBoil: "Used when Keep is not Keep.",
			Boil: "Used when Keep is not Keep and OverrideBoil is on.",
			OverrideStrokeSize: "Used when Keep is not Keep and ShadingStyle is Inherit or Oil.",
			StrokeSize:
				"Used when Keep is not Keep and ShadingStyle is Inherit or Oil and OverrideStrokeSize is on.",
			OverrideStrokeFlow: "Used when Keep is not Keep and ShadingStyle is Inherit or Oil.",
			StrokeFlow:
				"Used when Keep is not Keep and ShadingStyle is Inherit or Oil and OverrideStrokeFlow is on.",
			OverrideImpasto: "Used when Keep is not Keep and ShadingStyle is Inherit or Oil.",
			Impasto:
				"Used when Keep is not Keep and ShadingStyle is Inherit or Oil and OverrideImpasto is on.",
		};
		expect(said("SketchbookMaterialProperties")).toEqual(perPart);
		// A style's are the same, and the width of the clouds' outlines.
		expect(said("SketchbookStyle")).toEqual({
			...perPart,
			OverrideLineWidth: "Used when Keep is not Keep.",
			LineWidth: "Used when Keep is not Keep and OverrideLineWidth is on.",
		});
		expect(said("SSREffect")).toEqual({});
		expect(said("SSRMaterialProperties")).toEqual({});
	});

	it("tests each kind of condition", () => {
		expect(conditionHolds({ setting: "P", is: ["Duotone"] }, "Duotone")).toBe(true);
		expect(conditionHolds({ setting: "P", is: ["Duotone"] }, "Natural")).toBe(false);
		expect(conditionHolds({ setting: "H", isNot: ["None"] }, "None")).toBe(false);
		expect(conditionHolds({ setting: "H", isNot: ["None"] }, "Parallel")).toBe(true);
		expect(conditionHolds({ setting: "B", above: 0 }, 0)).toBe(false);
		expect(conditionHolds({ setting: "B", above: 0 }, 0.01)).toBe(true);
		expect(conditionHolds({ setting: "T", below: 1 }, 1)).toBe(false);
		expect(conditionHolds({ setting: "K", on: false }, false)).toBe(true);
		expect(conditionHolds({ setting: "K", on: false }, true)).toBe(false);
		expect(conditionHolds({ setting: "K", on: true }, undefined)).toBe(false);
	});

	it("dims nothing at the defaults but what they leave out", () => {
		const values = defaultsOf("SketchbookEffect");
		const idle = SKETCH.settings
			.filter((s) => unmetConditions(s, values).length > 0)
			.map((s) => s.name);
		expect(idle.sort()).toEqual([
			"BandTint",
			"BoilRate",
			"BrushTexture",
			"DuotoneDark",
			"DuotoneLight",
			"FocusShape",
			"Impasto",
			"InFocusRadius",
			"LightTint",
			"LineFadeLength",
			"PainterlyLight",
			"ShadowTint",
			"SpotColor",
			"StrokeAlong",
			"StrokeFlow",
			"StrokeSize",
			"StrokeTaper",
			"TransitionWidth",
		]);
		// Turned on, each is used.
		const on = {
			...values,
			Boil: 0.5,
			Palette: "Duotone",
			FocusDistance: 40,
			LineStyle: "Brush",
			LineFade: "Ends",
			TransitionStyle: "Soft",
			SpotBlacks: 0.5,
			ShadingStyle: "Oil",
			PainterlyLight: 1,
		};
		expect(SKETCH.settings.filter((s) => unmetConditions(s, on).length > 0)).toEqual([]);
	});

	it("says only the conditions not met", () => {
		const hatchBy = SKETCH.settings.find((s) => s.name === "HatchBy")!;
		const values = { ...defaultsOf("SketchbookEffect"), HatchStyle: "None" };
		expect(unmetConditions(hatchBy, values)).toEqual([{ setting: "HatchStyle", isNot: ["None"] }]);
		expect(usedWhenText(unmetConditions(hatchBy, { ...values, ShadingTransparency: 1 }))).toBe(
			"Used when HatchStyle is not None and ShadingTransparency is below 1.",
		);
	});

	it("takes a condition a material's object may hold for itself as met while the effect has one", () => {
		const hatchBy = SKETCH.settings.find((s) => s.name === "HatchBy")!;
		const values = { ...defaultsOf("SketchbookEffect"), HatchStyle: "None" };
		const none = standInsFor(SKETCH, []);
		const some = standInsFor(SKETCH, ["SketchbookMaterialProperties"]);
		expect(none.size).toBe(0);
		expect(some.has("HatchStyle")).toBe(true);
		// An SSR material's object inside a page stands in for nothing of it.
		expect(standInsFor(SKETCH, ["SSRMaterialProperties"]).size).toBe(0);
		expect(unmetConditions(hatchBy, values, none)).toHaveLength(1);
		expect(unmetConditions(hatchBy, values, some)).toEqual([]);
		// One the material cannot hold is still said.
		const radius = SKETCH.settings.find((s) => s.name === "InFocusRadius")!;
		expect(unmetConditions(radius, values, some)).toEqual([{ setting: "FocusDistance", above: 0 }]);
	});
});

describe("the conditions, held to what the renderer is told", () => {
	const vp = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0.5, 1, 0, 0, 0.25, 0];
	const frame = {
		viewProjection: vp,
		eye: [0, 0, 0],
		sun: [0, 1, 0],
		width: 1920,
		height: 1080,
		time: 3.7,
	};
	const told = (s: Partial<SketchbookSettings>) =>
		Array.from(sketchbookUniforms({ ...SKETCHBOOK_DEFAULTS, ...s }, frame));

	it("tells nothing of Duotone's colours under another palette", () => {
		for (const palette of ["Natural", "Sepia", "Cyanotype", "Monochrome"] as const)
			expect(told({ palette, duotoneDark: [1, 0, 0], duotoneLight: [0, 1, 0] })).toEqual(
				told({ palette }),
			);
		expect(told({ palette: "Duotone", duotoneDark: [1, 0, 0] })).not.toEqual(
			told({ palette: "Duotone" }),
		);
	});

	it("tells nothing of InFocusRadius with no FocusDistance", () => {
		expect(told({ inFocusRadius: 300 })).toEqual(told({ inFocusRadius: 2 }));
		expect(told({ focusDistance: 50, inFocusRadius: 300 })).not.toEqual(
			told({ focusDistance: 50, inFocusRadius: 2 }),
		);
	});

	it("tells nothing of BoilRate with no Boil, and waits on nothing", () => {
		expect(told({ boilRate: 30 })).toEqual(told({ boilRate: 2 }));
		const still = { ...SKETCHBOOK_DEFAULTS, boilRate: 30 };
		expect(sketchbookBoilWait(still, 3.7)).toBeNull();
		expect(told({ boil: 0.8, boilRate: 30 })).not.toEqual(told({ boil: 0.8, boilRate: 2 }));
	});
});

describe("presets and defaults", () => {
	const values = defaultsOf("SketchbookEffect");

	it("compares values as they are read: to the thousandth, materials in any order", () => {
		const n = SKETCH.settings.find((s) => s.name === "Wash")!;
		expect(sameSettingValue(n, 0.6, 0.6000001)).toBe(true);
		expect(sameSettingValue(n, 0.6, 0.61)).toBe(false);
		const m = ROSWAAL_CLASSES.SSREffect.settings.find((s) => s.name === "Materials")!;
		expect(sameSettingValue(m, { Glass: 1, Metal: 0.4 }, { Metal: 0.4, Glass: 1 })).toBe(true);
		expect(sameSettingValue(m, { Glass: 1 }, { Glass: 1, Metal: 0.4 })).toBe(false);
		expect(atDefault(m, {})).toBe(true);
		const c = SKETCH.settings.find((s) => s.name === "LineColor")!;
		expect(atDefault(c, [46, 38, 34])).toBe(true);
		expect(atDefault(c, [46, 38, 35])).toBe(false);
	});

	it("shows the preset the values are, whatever Enabled is", () => {
		for (const preset of SKETCHBOOK_PRESETS) {
			const applied = presetValues("SketchbookEffect", preset);
			expect(presetShown("SketchbookEffect", applied)).toBe(preset);
			expect(presetShown("SketchbookEffect", { ...applied, Enabled: false })).toBe(preset);
			expect(matchesPreset("SketchbookEffect", preset, values)).toBe(false);
		}
	});

	it("shows Custom for values changed after, and Defaults at the defaults", () => {
		const manga = SKETCHBOOK_PRESETS.find((p) => p.name === "Manga")!;
		const changed = { ...presetValues("SketchbookEffect", manga), Boil: 0.2 };
		expect(presetShown("SketchbookEffect", changed)).toBeNull();
		expect(presetShown("SketchbookEffect", values)).toBe(DEFAULTS_PRESET);
		expect(presetShown("SketchbookEffect", { ...values, Enabled: false })).toBe(DEFAULTS_PRESET);
		expect(presetShown("SketchbookEffect", { ...values, Age: 0.1 })).toBeNull();
	});

	it("resets every setting but Enabled, each at its default", () => {
		for (const known of Object.values(ROSWAAL_CLASSES)) {
			const writes = defaultWrites(known.name);
			expect(writes.map((w) => w.name)).toEqual(
				known.settings.map((s) => s.name).filter((name) => name !== "Enabled"),
			);
			for (const write of writes) {
				const setting = known.settings.find((s) => s.name === write.name)!;
				expect(write).toEqual(settingWrite(setting, setting.default));
			}
		}
		expect(presetWrites("SketchbookEffect", DEFAULTS_PRESET)).toEqual(
			defaultWrites("SketchbookEffect"),
		);
	});
});

interface Answer {
	stamp: string;
	outline: PlaceOutline;
	index?: number;
}
type Wrote = { stamp: string; instance: PlaceInstanceInfo; undo: object };

describe("a reset through the routes", () => {
	let root = "";
	afterEach(async () => {
		if (root) await rm(root, { recursive: true, force: true });
	});

	it("puts back every setting but Enabled in one change, and one undo puts back what was held", async () => {
		root = await mkdtemp(path.join(os.tmpdir(), "roswaal-reset-"));
		await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
		await writeFile(
			path.join(root, "place.rbxl"),
			buildPlace([service("Lighting"), service("Workspace")]),
		);
		const session = new ApiSession({});
		await session.openAt(root);
		const place = (await session.handle("GET", "/place")) as Answer;
		const lighting = place.outline.nodes.findIndex(([, n]) => n === "Lighting");
		const added = (await session.handle("POST", "/place/instance", {
			body: { stamp: place.stamp, kind: "add", index: lighting, roswaal: "SketchbookEffect" },
		})) as Answer;
		const post = (stamp: string, route: string, body: object) =>
			session.handle("POST", route, {
				body: { stamp, index: added.index, ...body },
			}) as Promise<Wrote>;
		const held = (info: PlaceInstanceInfo) =>
			Object.fromEntries(
				roswaalSection(info)!.fields.map(({ setting, value }) => [setting.name, value]),
			);
		const sepia = SKETCHBOOK_PRESETS.find((p) => p.name === "Sepia")!;
		let wrote = await post(added.stamp, "/place/attribute", {
			sets: presetWrites("SketchbookEffect", sepia),
		});
		const enabled = SKETCH.settings.find((s) => s.name === "Enabled")!;
		wrote = await post(wrote.stamp, "/place/attribute", settingWrite(enabled, false));
		const before = held(wrote.instance);
		expect(presetShown("SketchbookEffect", before)).toBe(sepia);

		const reset = await post(wrote.stamp, "/place/attribute", {
			sets: defaultWrites("SketchbookEffect"),
		});
		expect(held(reset.instance)).toEqual({ ...defaultsOf("SketchbookEffect"), Enabled: false });
		expect(presetShown("SketchbookEffect", held(reset.instance))).toBe(DEFAULTS_PRESET);
		expect(reset.undo).toMatchObject({ property: "AttributesSerialize" });
		const back = await post(reset.stamp, "/place/property", reset.undo);
		expect(held(back.instance)).toEqual(before);

		// One setting put back alone, as its row's button does.
		const age = SKETCH.settings.find((s) => s.name === "Age")!;
		const one = await post(back.stamp, "/place/attribute", settingWrite(age, age.default));
		expect(held(one.instance)).toEqual({ ...before, Age: 0 });
	});
});

describe("why an effect is not drawn", () => {
	const view: EffectsView = {
		backend: "WebGPU",
		level: 21,
		auto: false,
		skyReflections: true,
		postEffects: true,
		clouds: true,
		fromLevel: {
			SSREffect: 19,
			SketchbookEffect: 19,
			CloudEffect: 1,
			LensEffect: 1,
			WeatherEffect: 1,
			WaterEffect: 1,
		},
	};
	const on = { roswaalObjects: true, sketchbookEffect: true };
	const here = (className: string, over: Record<string, RoswaalValue> = {}) => ({
		values: { ...defaultsOf(className), ...over },
		within: "Lighting",
	});

	it("is nothing where it is drawn", () => {
		for (const effect of ["SSREffect", "SketchbookEffect"] as const)
			expect(effectNotDrawn(effect, on, view, here(effect))).toBeNull();
	});

	it("is the first reason found, in the order to act on them", () => {
		const e = "SketchbookEffect" as const;
		const said = (
			switches: typeof on,
			v: EffectsView | null,
			over: Record<string, RoswaalValue> = {},
			within = "Lighting",
		) => {
			const reason = effectNotDrawn(e, switches, v, { ...here(e, over), within });
			return reason && notDrawnText(e, reason);
		};
		const all = { Enabled: false, Intensity: 0 };
		const worst = { ...view, backend: "WebGL2" as const, level: 3, postEffects: false };
		expect(said({ roswaalObjects: false, sketchbookEffect: false }, worst, all, "Workspace")).toBe(
			"Not drawn: Roswaal objects is off in Settings.",
		);
		expect(said({ ...on, sketchbookEffect: false }, worst, all, "Workspace")).toBe(
			"Not drawn: Sketchbook effect is off in Settings.",
		);
		expect(said(on, worst, all, "Workspace")).toBe("Not drawn: Enabled is off.");
		expect(said(on, worst, { Intensity: 0 }, "Workspace")).toBe(
			"Not drawn outside Lighting. Move it into Lighting.",
		);
		expect(said(on, worst, { Intensity: 0 })).toBe("Not drawn: Intensity is 0.");
		expect(said(on, worst)).toBe(
			"Not drawn: WebGL2 draws no SketchbookEffect. WebGPU does, from Level 19.",
		);
		expect(said(on, { ...worst, backend: "WebGPU" })).toBe(
			"Not drawn at Level 3. Quality draws it from Level 19.",
		);
		expect(said(on, { ...worst, backend: "WebGPU", auto: true })).toBe(
			"Not drawn at Level 3 (Automatic). Quality draws it from Level 19.",
		);
		expect(said(on, { ...worst, backend: "WebGPU", level: 19 })).toBe(
			"Not drawn: Post effects are off in Rendering.",
		);
		expect(said(on, { ...view, skyReflections: false })).toBeNull();
	});

	it("says each effect's own switches: Sky reflections for SSR, the Sketchbook switch for a page", () => {
		const ssr = (switches: typeof on, v: EffectsView) => {
			const reason = effectNotDrawn("SSREffect", switches, v, here("SSREffect"));
			return reason && notDrawnText("SSREffect", reason);
		};
		expect(ssr(on, { ...view, skyReflections: false })).toBe(
			"Not drawn: Sky reflections is off in Rendering.",
		);
		expect(ssr({ ...on, sketchbookEffect: false }, { ...view, postEffects: false })).toBeNull();
		expect(ssr(on, { ...view, backend: "WebGL2" })).toBe(
			"Not drawn: WebGL2 draws no SSREffect. WebGPU does, from Level 19.",
		);
	});

	it("says nothing of the view with none, nor of where it is where that is not known", () => {
		expect(effectNotDrawn("SSREffect", on, null, here("SSREffect"))).toBeNull();
		expect(effectNotDrawn("SSREffect", on, null, { values: here("SSREffect").values })).toBeNull();
		expect(effectNotDrawn("SSREffect", on, null, here("SSREffect", { Enabled: false }))).toEqual({
			why: "enabled",
		});
	});

	it("says why a material's object is not used: Settings, its Enabled, where it is, then its effect", () => {
		const m = "SketchbookMaterialProperties";
		const values = defaultsOf(m);
		const said = (reason: ReturnType<typeof materialNotUsed>) => reason && notDrawnText(m, reason);
		expect(
			said(materialNotUsed(m, { ...on, sketchbookEffect: false }, { values, parentClass: "" })),
		).toBe("Not used: Sketchbook effect is off in Settings.");
		expect(
			said(materialNotUsed(m, on, { values: { ...values, Enabled: false }, parentClass: "" })),
		).toBe("Not used: Enabled is off.");
		expect(said(materialNotUsed(m, on, { values, parentClass: "" }))).toBe(
			"Not used outside a SketchbookEffect. Move it directly into one.",
		);
		expect(said(materialNotUsed(m, on, { values, parentClass: "SSREffect" }))).toBe(
			"Not used outside a SketchbookEffect. Move it directly into one.",
		);
		expect(materialNotUsed(m, on, { values, parentClass: "SketchbookEffect" })).toBeNull();
		// Its effect not drawn, for the effect's own reason.
		const reason = objectNotDrawn(
			m,
			values,
			on,
			{ ...view, level: 12 },
			{
				within: "Lighting",
				parentClass: "SketchbookEffect",
				parentValues: defaultsOf("SketchbookEffect"),
			},
		);
		expect(reason).toEqual({
			why: "effectNotDrawn",
			effect: "SketchbookEffect",
			because: { why: "level", level: 12, auto: false, from: 19 },
		});
		expect(notDrawnText(m, reason!)).toBe("Not used: its SketchbookEffect is not drawn.");
		expect(
			objectNotDrawn(m, values, on, view, {
				within: "Lighting",
				parentClass: "SketchbookEffect",
				parentValues: defaultsOf("SketchbookEffect"),
			}),
		).toBeNull();
		// Where it is not known, nothing is said of it.
		expect(objectNotDrawn(m, values, on, view, {})).toBeNull();
		expect(
			objectNotDrawn("SSRMaterialProperties", defaultsOf("SSRMaterialProperties"), on, view, {
				parentClass: "SketchbookEffect",
			}),
		).toEqual({ why: "notUnder", under: "SSREffect" });
	});
});

describe("two of one kind: which is drawn", () => {
	let root = "";
	afterEach(async () => {
		if (root) await rm(root, { recursive: true, force: true });
	});

	it("is the one the renderer reads, and the other says which", async () => {
		root = await mkdtemp(path.join(os.tmpdir(), "roswaal-second-"));
		await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
		await writeFile(
			path.join(root, "place.rbxl"),
			buildPlace([service("Lighting"), service("Workspace")]),
		);
		const session = new ApiSession({});
		await session.openAt(root);
		let place = (await session.handle("GET", "/place")) as Answer;
		const named = (name: string, parent: number) =>
			place.outline.nodes.flatMap(([, n, p], i) => (n === name && p === parent ? [i] : []));
		const lighting = () => place.outline.nodes.findIndex(([, n]) => n === "Lighting");
		const add = async (index: number, roswaal: string) => {
			place = (await session.handle("POST", "/place/instance", {
				body: { stamp: place.stamp, kind: "add", index, roswaal },
			})) as Answer;
		};
		const info = async (index: number) =>
			(await session.handle("GET", "/place/instance", {
				query: { stamp: place.stamp, index: String(index) },
			})) as PlaceInstanceInfo;
		const write = async (index: number, className: string, name: string, value: RoswaalValue) => {
			const setting = ROSWAAL_CLASSES[className].settings.find((s) => s.name === name)!;
			const wrote = (await session.handle("POST", "/place/attribute", {
				body: { stamp: place.stamp, index, ...settingWrite(setting, value) },
			})) as Wrote;
			place = (await session.handle("GET", "/place")) as Answer;
			expect(place.stamp).toBe(wrote.stamp);
		};
		const rendered = async () => {
			await session.handle("POST", "/place/save", { body: {} });
			const doc = readRbx(await readFile(path.join(root, "place.rbxl")));
			return readPostEffects([doc.roots.find((r) => r.className === "Lighting")]);
		};

		await add(lighting(), "SketchbookEffect");
		await add(lighting(), "SketchbookEffect");
		let [a, b] = named("SketchbookEffect", lighting());
		await write(a, "SketchbookEffect", "LineWidth", 3);
		await write(b, "SketchbookEffect", "LineWidth", 5);
		[a, b] = named("SketchbookEffect", lighting());
		const said = await Promise.all([info(a), info(b)]);
		const drawn = said.findIndex((i) => i.drawnInstead === undefined);
		const other = said[1 - drawn];
		expect(drawn).toBeGreaterThanOrEqual(0);
		expect(other.drawnInstead).toEqual(["Lighting", "SketchbookEffect"]);
		const width = (i: PlaceInstanceInfo) =>
			roswaalSection(i)!.fields.find((f) => f.setting.name === "LineWidth")!.value;
		expect((await rendered()).sketchbook?.lineWidth).toBe(width(said[drawn]));
		const reason = effectNotDrawn(
			"SketchbookEffect",
			{ roswaalObjects: true, sketchbookEffect: true },
			null,
			{
				values: { Enabled: true, Intensity: 1 },
				within: "Lighting",
				drawnInstead: other.drawnInstead,
			},
		);
		expect(notDrawnText("SketchbookEffect", reason!)).toBe(
			"Not drawn: only one SketchbookEffect is drawn, the first in Lighting (Lighting.SketchbookEffect).",
		);

		// The drawn one switched off: the other is drawn, and says nothing.
		const first = [a, b][drawn];
		await write(first, "SketchbookEffect", "Enabled", false);
		[a, b] = named("SketchbookEffect", lighting());
		const after = await Promise.all([info(a), info(b)]);
		expect(after.every((i) => i.drawnInstead === undefined)).toBe(true);
		expect((await rendered()).sketchbook?.lineWidth).toBe(width(other));

		// Two materials' objects for one material in the drawn effect.
		const effect = [a, b][1 - drawn];
		await add(effect, "SketchbookMaterialProperties");
		const parentOf = () =>
			named("SketchbookEffect", lighting()).find(
				(i) => named("SketchbookMaterialProperties", i).length > 0,
			)!;
		await add(parentOf(), "SketchbookMaterialProperties");
		let [m, n] = named("SketchbookMaterialProperties", parentOf());
		await write(m, "SketchbookMaterialProperties", "OverrideWash", true);
		[m, n] = named("SketchbookMaterialProperties", parentOf());
		await write(n, "SketchbookMaterialProperties", "OverrideWash", true);
		[m, n] = named("SketchbookMaterialProperties", parentOf());
		await write(m, "SketchbookMaterialProperties", "Wash", 0.2);
		[m, n] = named("SketchbookMaterialProperties", parentOf());
		await write(n, "SketchbookMaterialProperties", "Wash", 0.9);
		[m, n] = named("SketchbookMaterialProperties", parentOf());
		const mats = await Promise.all([info(m), info(n)]);
		const used = mats.findIndex((i) => i.drawnInstead === undefined);
		expect(used).toBeGreaterThanOrEqual(0);
		expect(mats[1 - used].drawnInstead).toEqual([
			"Lighting",
			"SketchbookEffect",
			"SketchbookMaterialProperties",
		]);
		const wash = (i: PlaceInstanceInfo) =>
			roswaalSection(i)!.fields.find((f) => f.setting.name === "Wash")!.value;
		expect((await rendered()).sketchbook?.materials?.SmoothPlastic?.wash).toBe(wash(mats[used]));
		const unused = materialNotUsed(
			"SketchbookMaterialProperties",
			{ roswaalObjects: true, sketchbookEffect: true },
			{
				values: { Enabled: true, Material: "SmoothPlastic" },
				parentClass: "SketchbookEffect",
				drawnInstead: mats[1 - used].drawnInstead,
			},
		);
		expect(notDrawnText("SketchbookMaterialProperties", unused!)).toBe(
			"Not used: only the first for SmoothPlastic is used (Lighting.SketchbookEffect.SketchbookMaterialProperties).",
		);
	});
});
