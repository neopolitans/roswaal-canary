/**
 * Clouds drawn their own way: a CloudEffect's and a CloudLayer's
 * Transparency, and a SketchbookStyle in Terrain's Clouds, a CloudEffect or
 * a CloudLayer. What each is read as and which is used, what a style's
 * slots and outline come to (cloudInk.ts), what Properties says of one that
 * does nothing, and LineStyle None on a part. tests/cloudinkcapture.test.ts
 * draws them.
 */

import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { addChoices, addGroup } from "../src/app/addChild.js";
import { type RoswaalPlace, RoswaalSettings } from "../src/app/PlaceBrowser.jsx";
import { encodeAttributes, encodeTags } from "../src/core/rbx/attributes.js";
import { blankPlace } from "../src/core/rbx/blankPlace.js";
import { describeInstance } from "../src/core/rbx/browse.js";
import type { Prop, RbxInstance } from "../src/core/rbx/dom.js";
import {
	drawnCloudLayers,
	drawnInstead,
	type EffectsView,
	notDrawnText,
	objectNotDrawn,
	styleHostDrawn,
} from "../src/core/rbx/roswaalDrawn.js";
import {
	appliesInHolder,
	newRoswaalObject,
	roswaalClassesFor,
	roswaalSection,
	settingWrite,
} from "../src/core/rbx/roswaalEdit.js";
import {
	CLOUD_STYLE_HOSTS,
	ROSWAAL_CLASS_ATTRIBUTE,
	ROSWAAL_CLASSES,
	ROSWAAL_TAG,
	roswaalHolder,
	roswaalObject,
	STYLE_HOSTS,
} from "../src/core/rbx/roswaalObjects.js";
import {
	CLOUD_INK_BLOCK,
	cloudClumps,
	cloudInkBlock,
	cloudInkSet,
	cloudInkSheets,
	cloudInkSlots,
	cloudInkStyles,
	cloudInkWidth,
} from "../src/extensions/placeEditor/app/viewport/cloudInk.js";
import {
	CLOUD_LOOKS,
	cloudBlock,
	cloudLookSpread,
	cloudNoise,
	cloudShadeBlock,
	cloudShadeCaster,
	cloudSheetBlock,
	cloudSpread,
	cloudStack,
	cloudsDrift,
	cloudsShown,
	cloudySky,
} from "../src/extensions/placeEditor/app/viewport/clouds.js";
import {
	featuresAtLevel,
	litFor,
} from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import {
	SKETCHBOOK_DEFAULTS,
	SKETCHBOOK_KEPT_SLOT,
	SKETCHBOOK_NO_LINES,
	SKETCHBOOK_SLOT_FLOATS,
	SketchbookSlotTable,
	sketchbookPageWgsl,
} from "../src/extensions/placeEditor/app/viewport/sketchbook.js";
import {
	readLighting,
	type SketchbookMaterialSettings,
} from "../src/extensions/placeEditor/core/lighting.js";
import { ApiSession } from "../src/server/routes.js";
import { buildPlace, service } from "./rbxfixture.js";

const utf8 = new TextEncoder();
type Setting = string | number | boolean | readonly number[];

/** `value` as the attribute a setting of its kind is. */
function attribute(value: Setting): { type: number; value: Uint8Array } {
	if (typeof value === "string") {
		const bytes = utf8.encode(value);
		const out = new Uint8Array(4 + bytes.length);
		new DataView(out.buffer).setUint32(0, bytes.length, true);
		out.set(bytes, 4);
		return { type: 0x02, value: out };
	}
	if (typeof value === "boolean") return { type: 0x03, value: Uint8Array.of(value ? 1 : 0) };
	const list = typeof value === "number" ? null : value;
	const out = new Uint8Array(list ? 12 : 8);
	const view = new DataView(out.buffer);
	if (list)
		list.forEach((c, k) => {
			view.setFloat32(k * 4, c / 255, true);
		});
	else view.setFloat64(0, value as number, true);
	return { type: list ? 0x0f : 0x06, value: out };
}

/** An instance of `className` holding `children`. */
function inst(
	className: string,
	children: RbxInstance[] = [],
	props: Record<string, Prop> = {},
): RbxInstance {
	const made: RbxInstance = {
		className,
		name: className,
		parent: null,
		children,
		service: false,
		props: new Map(Object.entries(props)),
	};
	for (const child of children) child.parent = made;
	return made;
}

/** A Roswaal object of `className`, its settings `settings`, holding `children`. */
function own(
	className: string,
	settings: Record<string, Setting> = {},
	children: RbxInstance[] = [],
): RbxInstance {
	const attrs = Object.entries({ [ROSWAAL_CLASS_ATTRIBUTE]: className, ...settings });
	const made = inst("Folder", children, {
		Tags: { type: "String", value: encodeTags([ROSWAAL_TAG]) },
		AttributesSerialize: {
			type: "String",
			value: encodeAttributes(attrs.map(([name, v]) => ({ name, ...attribute(v) }))),
		},
	});
	made.name = className;
	return made;
}
const style = (settings: Record<string, Setting> = {}) => own("SketchbookStyle", settings);

/** A blank place whose Terrain's Clouds hold `inClouds`, with `inLighting` in Lighting. */
function place(inClouds: RbxInstance[], inLighting: RbxInstance[], cover = 0.7) {
	const doc = blankPlace();
	const root = (name: string) => doc.roots.find((r) => r.className === name) as RbxInstance;
	const clouds = inst("Clouds", inClouds, { Cover: { type: "Float32", value: cover } });
	for (const [parent, children] of [
		[root("Workspace"), [inst("Terrain", [clouds])]],
		[root("Lighting"), inLighting],
	] as const)
		for (const child of children) {
			child.parent = parent;
			parent.children.push(child);
		}
	return { doc, clouds };
}

const LEVEL = featuresAtLevel(21);
/** The clouds as the view is given them. */
const drawn = (doc: ReturnType<typeof place>["doc"], roswaal = true) =>
	litFor(readLighting(doc), LEVEL, roswaal, roswaal, false).clouds;

const noise = cloudNoise();
const spread = cloudSpread(noise);
const SUN = { sun: [0.4, 0.8, 0.2] };

describe("Transparency", () => {
	const effect = (settings: Record<string, Setting>, layers: RbxInstance[] = []) =>
		drawn(place([], [own("CloudEffect", settings, layers)]).doc)!;
	const layer = (settings: Record<string, Setting> = {}) => own("CloudLayer", settings);

	it("is 0 to 1 on both, 0 leaving everything as it was", () => {
		for (const name of ["CloudEffect", "CloudLayer"])
			expect(ROSWAAL_CLASSES[name].settings.find((s) => s.name === "Transparency")).toMatchObject({
				kind: "number",
				default: 0,
				min: 0,
				max: 1,
			});
		// Nothing of it is in what the view is given, nor in the words the shaders read.
		const none = effect({}, [layer()]);
		expect(none.effect).not.toHaveProperty("transparency");
		expect(none.layers?.[0]).not.toHaveProperty("transparency");
		expect(cloudBlock(none, SUN, spread, 0)[22]).toBe(0);
	});

	it("scales a sheet's opacity alone, and its shadow", () => {
		const words = (t: number) =>
			cloudBlock(effect({ Transparency: t, Shadows: 1 }), SUN, spread, 0);
		const [whole, half] = [words(0), words(0.5)];
		expect(half[22]).toBeCloseTo(0.5, 6);
		half[22] = 0;
		expect([...half]).toEqual([...whole]);
		const look = cloudLookSpread(noise, CLOUD_LOOKS.Stratus);
		const sheet = (t: number) => {
			const clouds = effect({ Shadows: 1 }, [layer({ CloudType: "Stratus", Transparency: t })]);
			return cloudSheetBlock(clouds.layers![0], clouds, SUN, look, 0);
		};
		const [solid, thin] = [sheet(0), sheet(0.75)];
		expect(thin[34]).toBeCloseTo(solid[34] * 0.25, 6);
		thin[34] = solid[34];
		expect([...thin]).toEqual([...solid]);
		const shade = (t: number, u: number) => {
			const clouds = effect({ Shadows: 1, Transparency: t }, [layer({ Transparency: u })]);
			const caster = clouds.layers![0];
			return cloudShadeBlock(clouds, spread, 0, {
				layer: caster,
				sheet: cloudSheetBlock(caster, clouds, SUN, look, 0),
			});
		};
		expect(shade(0.5, 0)[6]).toBeCloseTo(shade(0, 0)[6] * 0.5, 6);
		expect(shade(0, 0.9)[22]).toBeCloseTo(shade(0, 0)[22] * 0.1, 6);
	});

	it("lets the denser of two low layers cast by what each leaves of itself", () => {
		const two = (t: number) =>
			effect({ Shadows: 1 }, [layer({ Cover: 0.8, Transparency: t }), layer({ Cover: 0.7 })]);
		expect(cloudShadeCaster(two(0), 5)).toBe(0);
		expect(cloudShadeCaster(two(0.9), 5)).toBe(1);
	});

	it("draws nothing at 1: a layer left out, the Clouds' sheet skipped, and with neither the sky bare", () => {
		const gone = own("CloudEffect", {}, [layer({ Transparency: 1 }), layer({ Cover: 0.65 })]);
		expect(drawnCloudLayers(roswaalObject(gone)!)).toHaveLength(1);
		const clouds = effect({ Transparency: 1 }, [layer()]);
		expect(cloudsShown(clouds)).toBe(true);
		expect(cloudStack(clouds, 0, 5)).toEqual([{ base: false, layer: 0 }]);
		const bare = effect({ Transparency: 1, Evolve: 1 });
		expect(cloudsShown(bare)).toBe(false);
		expect(cloudsDrift(bare)).toBe(false);
		// Still, a layer over Clouds that evolve where none of them is seen.
		expect(cloudsDrift(effect({ Transparency: 1, Evolve: 1 }, [layer()]))).toBe(false);
	});

	it("leaves the sky's own tone showing in what reflects and in a page's wash", () => {
		const light = { sunColour: [3, 3, 3], zenith: [0.1, 0.2, 0.4], horizon: [0.3, 0.4, 0.5] };
		const sky = [0.1, 0.2, 0.4];
		const by = (t: number) => cloudySky(sky, effect({ Transparency: t }), light)[0] - sky[0];
		expect(by(0.5)).toBeCloseTo(by(0) / 2, 6);
	});

	it("is said by Properties of a layer that draws nothing for it", () => {
		const known = ROSWAAL_CLASSES.CloudLayer;
		const values = Object.fromEntries(known.settings.map((s) => [s.name, s.default]));
		const reason = objectNotDrawn("CloudLayer", { ...values, Transparency: 1 }, ON, null, {
			parentClass: "CloudEffect",
		});
		expect(reason && notDrawnText("CloudLayer", reason)).toBe("Not drawn: Transparency is 1.");
	});
});

const ON = { roswaalObjects: true, sketchbookEffect: true };
const VIEW: EffectsView = {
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
	cloudLayers: 5,
};

describe("which style some clouds are drawn by", () => {
	const layers = (...styles: RbxInstance[][]) =>
		styles.map((held) => own("CloudLayer", { Cover: 0.6 }, held));

	it("is the Clouds' own, then the CloudEffect's, setting by setting; a layer's own, then the CloudEffect's", () => {
		const effect = own("CloudEffect", {}, [
			style({ LineStyle: "Pencil", ShadingStyle: "Flat", OverrideWash: true, Wash: 0.2 }),
			...layers([style({ LineStyle: "None", OverrideLineWidth: true, LineWidth: 3 })], []),
		]);
		const clouds = drawn(place([style({ LineStyle: "Ink", Keep: "Paint" })], [effect]).doc)!;
		expect(clouds.sketch).toEqual({
			keep: false,
			lineStyle: "Ink",
			shadingStyle: "Flat",
			wash: 0.2,
		});
		expect(clouds.layers?.map((l) => l.sketch)).toEqual([
			{ lineStyle: "None", lineWidth: 3, shadingStyle: "Flat", wash: 0.2 },
			// The Clouds' own says nothing of a layer.
			{ lineStyle: "Pencil", shadingStyle: "Flat", wash: 0.2 },
		]);
	});

	it("is the Clouds' own with no CloudEffect, and none where none says anything", () => {
		expect(drawn(place([style({ LineStyle: "Brush" })], []).doc)?.sketch).toEqual({
			lineStyle: "Brush",
		});
		const plain = drawn(place([style()], [own("CloudEffect", {}, [style(), ...layers([])])]).doc)!;
		expect(plain).not.toHaveProperty("sketch");
		expect(plain.layers?.[0]).not.toHaveProperty("sketch");
		// Of two, the first enabled; and none with Roswaal objects off.
		const two = [style({ Enabled: false, LineStyle: "Brush" }), style({ LineStyle: "GPen" })];
		const { doc } = place([...two, style({ LineStyle: "Ink" })], []);
		expect(drawn(doc)?.sketch).toEqual({ lineStyle: "GPen" });
		expect(drawn(doc, false)).not.toHaveProperty("sketch");
	});

	it("is not a passed-over CloudEffect's", () => {
		const { doc } = place(
			[],
			[own("CloudEffect", {}), own("CloudEffect", {}, [style({ LineStyle: "Ink" })])],
		);
		expect(drawn(doc)).not.toHaveProperty("sketch");
	});
});

describe("what a style comes to on the page", () => {
	const page = SKETCHBOOK_DEFAULTS;

	it("is an outline where a line setting asks for one, in what of it is the page's", () => {
		const width = (s?: SketchbookMaterialSettings, p = page) => cloudInkWidth(s, p);
		expect(width()).toBe(0);
		expect(width({ shadingStyle: "Flat", wash: 1 })).toBe(0);
		expect(width({ lineStyle: "Ink" })).toBe(page.lineWidth);
		expect(width({ lineColor: [1, 0, 0] })).toBe(page.lineWidth);
		expect(width({ lineWidth: 4 })).toBe(4);
		expect(width({ lineWidth: 0, lineStyle: "Ink" })).toBe(0);
		expect(width({ lineStyle: "None", lineWidth: 4 })).toBe(0);
		expect(width({ lineStyle: "Ink", keep: true })).toBe(0);
		expect(width({ lineStyle: "Ink" }, { ...page, outlinesTransparency: 1 })).toBe(0);
	});

	it("leaves out what a cloud has nothing to draw with, so clouds alike share a slot", () => {
		expect(
			cloudInkSet({
				hatchStyle: "Stipple",
				lineExtent: 0.5,
				lineFade: "Ends",
				linePressure: "Taper",
				brushTexture: "Dry",
				lineWidth: 3,
				lineStyle: "None",
			}),
		).toEqual({});
		const sets: SketchbookMaterialSettings[] = [];
		const table = new SketchbookSlotTable(page, sets);
		const slots = (s?: SketchbookMaterialSettings) =>
			cloudInkSlots(s, (set) => table.slotFor(sets.push(set) - 1, 255));
		expect(slots()).toEqual({ own: 0, beside: 0 });
		expect(slots({ lineWidth: 2 })).toEqual({ own: 0, beside: 0 });
		expect(slots({ keep: true })).toEqual({
			own: SKETCHBOOK_KEPT_SLOT,
			beside: SKETCHBOOK_KEPT_SLOT,
		});
		// A pen's slot, and beside a part the page's: no second outline of the part's.
		const inked = slots({ lineStyle: "Charcoal" });
		expect(inked.own).toBeGreaterThan(0);
		expect(inked.beside).toBe(0);
		expect(slots({ lineStyle: "Charcoal", hatchStyle: "None" })).toEqual(inked);
		const flat = slots({ lineStyle: "Charcoal", shadingStyle: "Flat" });
		expect(flat.beside).toBeGreaterThan(0);
		expect(flat.beside).not.toBe(flat.own);
	});

	it("inks from the farthest styled sheet on, and nothing where none is", () => {
		const own2 = (t: number) => ({ type: "Cumulus", transparency: t });
		const clouds = {
			cover: 0.7,
			density: 0.7,
			colour: [1, 1, 1],
			wind: [0, 0] as [number, number],
			layers: [own2(0), own2(0.75)],
		} as unknown as Parameters<typeof cloudInkSheets>[0];
		const order = [
			{ base: false as const, layer: 1 },
			{ base: true as const },
			{ base: false as const, layer: 0 },
		];
		const none = { own: 0, beside: 0 };
		expect(cloudInkSheets(clouds, order, [none, none, none], page)).toBeNull();
		clouds.sketch = { lineStyle: "Ink" };
		const slotted = { own: 2, beside: 0 };
		const sheets = cloudInkSheets(clouds, order, [slotted, none, none], page)!;
		expect(sheets.map((s) => s.entry)).toEqual(order.slice(1));
		expect(sheets.map((s) => s.width)).toEqual([page.lineWidth, 0]);
		// A see-through cloud's outline is drawn more lightly.
		clouds.layers![1].sketch = { lineStyle: "Ink" };
		const far = cloudInkSheets(clouds, order, [none, none, slotted], page)!;
		expect(far[0]).toMatchObject({ width: page.lineWidth, press: 0.5 });
		expect(cloudInkStyles(clouds, 1)).toEqual([{ lineStyle: "Ink" }, undefined]);
		expect(cloudInkStyles(undefined, 5)).toEqual([]);
	});

	it("is as wide on any view, and never under a pixel", () => {
		const sheet = {
			entry: { base: true as const },
			slots: { own: 3, beside: 1 },
			width: 2,
			press: 1,
		};
		const at = (height: number, slot = 3) =>
			cloudInkBlock(
				{ ...sheet, slots: { own: slot, beside: 1 } },
				{ inverse: new Float32Array(16), eye: [1, 2, 3], height },
				page,
				1,
			);
		expect(at(1080)).toHaveLength(CLOUD_INK_BLOCK);
		expect(at(1080)[21]).toBe(1);
		expect(at(2160)[21]).toBe(2);
		expect(at(360)[21]).toBe(0.5);
		expect(at(1080)[23]).toBe(0);
		// Left as they were: read as they were laid, not simpler.
		expect(at(1080, SKETCHBOOK_KEPT_SLOT)[23]).toBe(1);
		expect(at(1080, SKETCHBOOK_KEPT_SLOT)[19]).toBe(1);
		expect(at(1080)[19]).toBeGreaterThan(1);
	});

	it("goes round patches of an Altocumulus's cells, and round each of the larger clouds", () => {
		const types = Object.keys(CLOUD_LOOKS) as (keyof typeof CLOUD_LOOKS)[];
		expect(types.filter((type) => cloudClumps(type))).toEqual(["Altocumulus"]);
		const sheet = {
			entry: { base: false as const, layer: 0 },
			slots: { own: 3, beside: 1 },
			width: 2,
			press: 1,
			clumps: cloudClumps("Altocumulus"),
		};
		const view = { inverse: new Float32Array(16), eye: [0, 0, 0], height: 1080 };
		expect(cloudInkBlock(sheet, view, page, 1)[31]).toBe(1);
		// Shaded its own way with no line, or left as it was: by its own cells.
		expect(cloudInkBlock({ ...sheet, width: 0 }, view, page, 1)[31]).toBe(0);
		const kept = { ...sheet, slots: { own: SKETCHBOOK_KEPT_SLOT, beside: 0 } };
		expect(cloudInkBlock(kept, view, page, 1)[31]).toBe(0);
	});
});

describe("LineStyle None", () => {
	it("is a slot of its own with no lines and nothing to stroke", () => {
		const table = new SketchbookSlotTable(SKETCHBOOK_DEFAULTS, [
			{ lineStyle: "None", lineExtent: 0.5, linePressure: "Taper" },
			{ lineStyle: "Ink", lineExtent: 0.5 },
		]);
		const slot = table.slotFor(0, 0);
		expect(slot).toBeGreaterThan(0);
		expect(table.block[slot * SKETCHBOOK_SLOT_FLOATS + 12]).toBe(SKETCHBOOK_NO_LINES);
		expect(table.strokes(slot)).toBe(false);
		expect(table.strokes(table.slotFor(1, 0))).toBe(true);
		// The page that reads slots leaves the line out; the page's own has nothing of it.
		expect(sketchbookPageWgsl(true)).toContain("lineAir * 0.22, 0.0) * lineOn;");
		expect(sketchbookPageWgsl(false)).not.toContain("lineOn");
	});
});

describe("a SketchbookStyle in clouds, in Properties", () => {
	const STYLE = ROSWAAL_CLASSES.SketchbookStyle;

	it("is added under each kind of clouds", () => {
		for (const host of CLOUD_STYLE_HOSTS) {
			expect(roswaalClassesFor(host)).toContain(STYLE);
			expect(typeof newRoswaalObject("SketchbookStyle", host)).toBe("object");
		}
		expect(roswaalClassesFor("Terrain")).not.toContain(STYLE);
		expect(addChoices("Clouds", true)).toContain("SketchbookStyle");
		expect(addChoices("Folder", true, "CloudLayer")).toContain("SketchbookStyle");
		// Under the heading of the service those clouds are in.
		const lit = addGroup("CloudEffect", "Lighting", true);
		expect(addGroup("SketchbookStyle", "Folder", true, "CloudLayer")).toBe(lit);
		expect(addGroup("SketchbookStyle", "Clouds", true)).toBe(
			addGroup("SketchbookStyle", "Part", true),
		);
	});

	it("says which of its settings are a part's alone, and which the clouds'", () => {
		const on = (kind: "parts" | "clouds" | undefined) =>
			STYLE.settings.filter((s) => s.appliesTo === kind).map((s) => s.name);
		expect(on("clouds")).toEqual(["OverrideLineWidth", "LineWidth"]);
		expect(on(undefined)).toEqual([
			"Enabled",
			"Keep",
			"LineStyle",
			"OverrideLineColor",
			"LineColor",
			"ShadingStyle",
			"OverrideWash",
			"Wash",
			"OverrideIntensity",
			"Intensity",
			"LineInk",
			"OverrideOutlinesTransparency",
			"OutlinesTransparency",
			"Palette",
			"OverrideDuotoneDark",
			"DuotoneDark",
			"OverrideDuotoneLight",
			"DuotoneLight",
			"OverrideColorTransparency",
			"ColorTransparency",
			"OverrideAerialPerspective",
			"AerialPerspective",
			"OverrideBoil",
			"Boil",
			"OverrideStrokeSize",
			"StrokeSize",
			"OverrideStrokeFlow",
			"StrokeFlow",
			"OverrideImpasto",
			"Impasto",
		]);
		const hatch = STYLE.settings.find((s) => s.name === "HatchStyle")!;
		const width = STYLE.settings.find((s) => s.name === "LineWidth")!;
		for (const host of CLOUD_STYLE_HOSTS)
			expect([appliesInHolder(hatch, host), appliesInHolder(width, host)]).toEqual([false, true]);
		for (const host of STYLE_HOSTS)
			expect([appliesInHolder(hatch, host), appliesInHolder(width, host)]).toEqual([true, false]);
		expect(appliesInHolder(hatch, undefined)).toBe(true);
	});

	/** What Properties says of `at`, as the place's own info has it. */
	function said(doc: ReturnType<typeof place>["doc"], at: RbxInstance, view: EffectsView = VIEW) {
		const section = roswaalSection(describeInstance(at, 0, () => undefined, doc))!;
		const values = Object.fromEntries(section.fields.map((f) => [f.setting.name, f.value]));
		let root = at;
		while (root.parent) root = root.parent;
		const reason = objectNotDrawn("SketchbookStyle", values, ON, view, {
			within: root.className,
			parentClass: roswaalObject(at.parent!)?.className ?? "",
			parentInstanceClass: at.parent!.className,
			...(section.drawnInstead ? { drawnInstead: section.drawnInstead } : {}),
			...(section.clouds ? { clouds: section.clouds } : {}),
			...(section.hostDrawn !== undefined ? { hostDrawn: section.hostDrawn } : {}),
			effect: section.drawnEffect ? { values: section.drawnEffect.values } : null,
		});
		return reason && notDrawnText("SketchbookStyle", reason);
	}

	it("is used in the Clouds, the drawn CloudEffect and its drawn layers, each in its own service", () => {
		const [a, b, c, d, e, f, g] = Array.from({ length: 7 }, () => style({ LineStyle: "Ink" }));
		const page = own("SketchbookEffect");
		const { doc } = place(
			[a, g],
			[
				page,
				own("CloudEffect", {}, [
					b,
					own("CloudLayer", {}, [c]),
					own("CloudLayer", { Enabled: false }, [d]),
				]),
				own("CloudEffect", {}, [e]),
				f,
			],
		);
		expect([a, b, c].map((s) => said(doc, s))).toEqual([null, null, null]);
		expect(said(doc, d)).toBe("Not used: its CloudLayer is not drawn.");
		expect(said(doc, e)).toBe("Not used: its CloudEffect is not drawn.");
		expect(said(doc, f)).toBe("Not used outside a Part, Model or clouds.");
		expect(said(doc, g)).toBe(
			"Not used: only the first in Clouds is used (Workspace.Terrain.Clouds.SketchbookStyle).",
		);
		expect(drawnInstead(g)).toEqual(["Workspace", "Terrain", "Clouds", "SketchbookStyle"]);
		expect([styleHostDrawn(a), styleHostDrawn(b), styleHostDrawn(d)]).toEqual([
			undefined,
			true,
			false,
		]);
		expect(roswaalHolder(c.parent!)).toBe("CloudLayer");
		expect(said(doc, c, { ...VIEW, clouds: false })).toBe("Not used: Clouds is off in Rendering.");
		expect(said(doc, c, { ...VIEW, backend: "WebGL2" })).toBe(
			"Not used: its SketchbookEffect is not drawn.",
		);
	});

	it("says what the clouds or the page lack", () => {
		const s = style({ LineStyle: "Ink" });
		expect(said(place([s], []).doc, s)).toBe(
			"Not used: no SketchbookEffect is drawn. Add one to Lighting.",
		);
		const low = style({ LineStyle: "Ink" });
		expect(said(place([low], [own("SketchbookEffect")], 0.2).doc, low)).toBe(
			"Not used: the Clouds' Cover is too low to draw any.",
		);
	});

	it("shows a part's settings as doing nothing on clouds, and LineWidth on a part", () => {
		const draw = (at: Partial<RoswaalPlace>) =>
			renderToStaticMarkup(
				createElement(RoswaalSettings, {
					section: {
						className: "SketchbookStyle",
						known: STYLE,
						fields: STYLE.settings.map((s) => ({ setting: s, value: s.default, stored: true })),
					},
					place: { within: "Lighting", parent: 1, childClasses: [], ...at } as RoswaalPlace,
				}),
			);
		const cloud = draw({ parentClass: "CloudLayer", parentInstanceClass: "Folder" });
		const part = draw({ within: "Workspace", parentInstanceClass: "Part" });
		const count = (html: string, text: string) =>
			html.split(`<span class="place-prop-why">${text}`).length - 1;
		// LineExtent, LineFade and the rest, under Lines; and of a part the two of LineWidth.
		expect(count(cloud, "Used on parts, not clouds.")).toBe(11);
		expect(count(cloud, "Used on clouds, not parts.")).toBe(0);
		expect(count(part, "Used on clouds, not parts.")).toBe(2);
		expect(count(part, "Used on parts, not clouds.")).toBe(0);
	});
});

describe("a SketchbookStyle in Clouds, through the routes", () => {
	it("is added and set as any other, and reaches the view with the place's lighting", async () => {
		const root = await mkdtemp(path.join(os.tmpdir(), "roswaal-cloud-styles-"));
		try {
			await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
			await writeFile(
				path.join(root, "place.rbxl"),
				buildPlace([
					service("Lighting"),
					service("Workspace", [
						{
							className: "Terrain",
							name: "Terrain",
							children: [{ className: "Clouds", name: "Clouds" }],
						},
					]),
				]),
			);
			const session = new ApiSession({});
			await session.openAt(root);
			type Tree = { stamp: string; outline: { nodes: [number, string, number, number?][] } };
			let tree = (await session.handle("GET", "/place")) as Tree;
			const at = (name: string) => tree.outline.nodes.findIndex(([, n]) => n === name);
			tree = (await session.handle("POST", "/place/instance", {
				body: { stamp: tree.stamp, kind: "add", index: at("Clouds"), roswaal: "SketchbookStyle" },
			})) as Tree;
			const lineStyle = ROSWAAL_CLASSES.SketchbookStyle.settings.find(
				(s) => s.name === "LineStyle",
			)!;
			await session.handle("POST", "/place/attribute", {
				body: {
					stamp: tree.stamp,
					index: at("SketchbookStyle"),
					...settingWrite(lineStyle, "Brush"),
				},
			});
			tree = (await session.handle("GET", "/place")) as Tree;
			const scene = (await session.handle("GET", "/place/scene", {
				query: { stamp: tree.stamp },
			})) as { lighting: ReturnType<typeof readLighting> };
			expect(scene.lighting.clouds?.sketch).toEqual({ lineStyle: "Brush" });
		} finally {
			await rm(root, { recursive: true, force: true });
		}
	});
});
