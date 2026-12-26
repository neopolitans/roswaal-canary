/**
 * SketchbookEffect's materials and its paper's age (roswaalObjects.ts,
 * lighting.ts, scene.ts, sketchbook.ts, webgpu.ts):
 * SketchbookMaterialProperties, a material's own way of being drawn or its
 * being left as the place draws it; the SketchbookIgnore tag, which leaves a
 * part so; Age and Fold; and NeonBloom, Neon's glow painted into the paper.
 *
 * Without a GPU: the class, how it is read, the slots a page is told a
 * material by, what the shaders are told, and the tagged parts a scene
 * holds. On Dawn, drawn by the view: a material's settings change its own
 * pixels and no other; what is kept or tagged is the frame's own pixels,
 * byte for byte; and with none of it set, or the effect off, the frame is
 * the one drawn before there was any of it. What changes is said by
 * luminance and by how coloured a region is. Without an adapter those tests
 * are skipped.
 *
 * SKETCHBOOK_MATERIAL_PAPER names a folder: pages of each at 1920×1080 are
 * written into it as PNGs with a README, and each pass's GPU time. Not part
 * of the suite.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { addChoices, roswaalChoice } from "../src/app/addChild.js";
import {
	attributeEdit,
	attributeEntries,
	encodeAttributes,
	encodeTags,
	tagsOf,
} from "../src/core/rbx/attributes.js";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { newRoswaalObject, roswaalClassesFor } from "../src/core/rbx/roswaalEdit.js";
import {
	explorerIconOf,
	ROSWAAL_CLASS_ATTRIBUTE,
	ROSWAAL_CLASSES,
	ROSWAAL_ICON,
	ROSWAAL_TAG,
	type RoswaalSetting,
} from "../src/core/rbx/roswaalObjects.js";
import { STATIONS } from "../src/extensions/placeEditor/app/benchmark/stations.js";
import type { AntialiasMode } from "../src/extensions/placeEditor/app/viewport/antialias.js";
import { lookAt, multiply, perspective } from "../src/extensions/placeEditor/app/viewport/math.js";
import { qualityLevel, viewQuality } from "../src/extensions/placeEditor/app/viewport/quality.js";
import { litFor, onThisDevice } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import {
	SKETCHBOOK_DEFAULTS,
	SKETCHBOOK_FLOATS,
	SKETCHBOOK_HATCH_STYLES,
	SKETCHBOOK_KEPT_SLOT,
	SKETCHBOOK_PAGE_WGSL,
	SKETCHBOOK_SHADING_STYLES,
	SKETCHBOOK_SLOT_FLOATS,
	SKETCHBOOK_SLOT_STEP,
	SKETCHBOOK_SLOTS,
	type SketchbookExtras,
	type SketchbookSettings,
	type SketchbookStamp,
	sketchbookPageWgsl,
	sketchbookSettings,
	sketchbookSlots,
	sketchbookUniforms,
	sketchbookWashes,
} from "../src/extensions/placeEditor/app/viewport/sketchbook.js";
import {
	type Camera,
	DEFAULT_RENDER,
	type MeshGeometry,
	madeGeometry,
	meshGeometry,
} from "../src/extensions/placeEditor/app/viewport/view.js";
import type { WebGpuView } from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import {
	type LightingParams,
	readLighting,
	readPostEffects,
	type SketchbookEffectSettings,
} from "../src/extensions/placeEditor/core/lighting.js";
import { MATERIALS } from "../src/extensions/placeEditor/core/materials.js";
import {
	buildPlaceScene,
	type PlaceScene,
	SCENE_STRIDE,
	SKETCHBOOK_IGNORE_TAG,
	sketchbookIgnored,
} from "../src/extensions/placeEditor/core/scene.js";
import { applyScenePatch } from "../src/extensions/placeEditor/core/sceneDiff.js";
import { KeptScene } from "../src/extensions/placeEditor/core/sceneKeep.js";
import { dawnGpu } from "./dawnGpu.js";

const M103 = path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl");
const FOV_Y = (70 * Math.PI) / 180;
const OUT = process.env.SKETCHBOOK_MATERIAL_PAPER;

const utf8 = new TextEncoder();
const text = (s: string) => {
	const bytes = utf8.encode(s);
	const out = new Uint8Array(4 + bytes.length);
	new DataView(out.buffer).setUint32(0, bytes.length, true);
	out.set(bytes, 4);
	return { type: 0x02, value: out };
};
const bool = (b: boolean) => ({ type: 0x03, value: new Uint8Array([b ? 1 : 0]) });
const double = (n: number) => {
	const out = new Uint8Array(8);
	new DataView(out.buffer).setFloat64(0, n, true);
	return { type: 0x06, value: out };
};
const color3 = (r: number, g: number, b: number) => {
	const out = new Uint8Array(12);
	const view = new DataView(out.buffer);
	[r, g, b].forEach((c, k) => {
		view.setFloat32(k * 4, c / 255, true);
	});
	return { type: 0x0f, value: out };
};
type Attribute = { type: number; value: Uint8Array };

function inst(
	className: string,
	props: Record<string, unknown> = {},
	children: RbxInstance[] = [],
): RbxInstance {
	const made = {
		className,
		name: className,
		ref: className,
		props: new Map(Object.entries(props).map(([k, value]) => [k, { type: "x", value }])),
		children,
		parent: null,
	} as unknown as RbxInstance;
	for (const child of children) (child as { parent: RbxInstance | null }).parent = made;
	return made;
}

function folder(
	roswaalClass: string,
	attrs: Record<string, Attribute> = {},
	children: RbxInstance[] = [],
): RbxInstance {
	return inst(
		"Folder",
		{
			Tags: encodeTags([ROSWAAL_TAG]),
			AttributesSerialize: encodeAttributes(
				Object.entries({ [ROSWAAL_CLASS_ATTRIBUTE]: text(roswaalClass), ...attrs }).map(
					([name, v]) => ({ name, ...v }),
				),
			),
		},
		children,
	);
}

const material = (attrs: Record<string, Attribute> = {}) =>
	folder("SketchbookMaterialProperties", attrs);
const read = (attrs: Record<string, Attribute> = {}, ...inside: RbxInstance[]) =>
	readPostEffects([inst("Lighting", {}, [folder("SketchbookEffect", attrs, inside)])])
		.sketchbook as SketchbookEffectSettings;
const rowOf = (name: string) => MATERIALS.findIndex((m) => m.name === name);

describe("SketchbookMaterialProperties, the class", () => {
	const known = ROSWAAL_CLASSES.SketchbookMaterialProperties;

	it("is a class of its own, offered under a SketchbookEffect, with the material's icon and Roswaal's mark", () => {
		expect(Object.keys(ROSWAAL_CLASSES)).toContain("SketchbookMaterialProperties");
		expect(known.name).toBe("SketchbookMaterialProperties");
		expect(known.offeredUnder).toEqual(["SketchbookEffect"]);
		expect(known.appliesWithin).toBe("Lighting");
		expect(known.appliesUnder).toBe("SketchbookEffect");
		expect(known.icon).toBe("material");
		expect(explorerIconOf(known)).toBe(ROSWAAL_ICON);
	});

	it("keeps a material, whether it is kept, and each of its own settings with a way to leave it the effect's", () => {
		expect(known.settings.map((s) => `${s.name}:${s.kind}`)).toEqual([
			"Enabled:bool",
			"Material:material",
			"Keep:enum",
			"LineStyle:enum",
			"OverrideLineColor:bool",
			"LineColor:color",
			"OverrideLineExtent:bool",
			"LineExtent:number",
			"LineFade:enum",
			"OverrideLineFadeLength:bool",
			"LineFadeLength:number",
			"OverrideLineOvershoot:bool",
			"LineOvershoot:number",
			"LinePressure:enum",
			"BrushTexture:enum",
			"HatchStyle:enum",
			"ShadingStyle:enum",
			"OverrideWash:bool",
			"Wash:number",
			"OverrideIntensity:bool",
			"Intensity:number",
			"LineInk:enum",
			"OverrideLineDetail:bool",
			"LineDetail:number",
			"OverrideOutlinesTransparency:bool",
			"OutlinesTransparency:number",
			"HatchBy:enum",
			"OverrideSpotBlacks:bool",
			"SpotBlacks:number",
			"OverrideSpotColor:bool",
			"SpotColor:color",
			"OverrideShadingTransparency:bool",
			"ShadingTransparency:number",
			"Palette:enum",
			"OverrideDuotoneDark:bool",
			"DuotoneDark:color",
			"OverrideDuotoneLight:bool",
			"DuotoneLight:color",
			"OverrideColorTransparency:bool",
			"ColorTransparency:number",
			"OverrideAerialPerspective:bool",
			"AerialPerspective:number",
			"OverrideBoil:bool",
			"Boil:number",
			"OverrideStrokeSize:bool",
			"StrokeSize:number",
			"OverrideStrokeFlow:bool",
			"StrokeFlow:number",
			"OverrideImpasto:bool",
			"Impasto:number",
		]);
		const of = (name: string) => known.settings.find((s) => s.name === name) as RoswaalSetting;
		// The styles are the effect's own, with Inherit before them and as the default.
		const effect = (name: string) =>
			ROSWAAL_CLASSES.SketchbookEffect.settings.find((s) => s.name === name) as Extract<
				RoswaalSetting,
				{ kind: "enum" }
			>;
		for (const name of [
			"HatchStyle",
			"ShadingStyle",
			"LineStyle",
			"LineFade",
			"LinePressure",
			"BrushTexture",
			"LineInk",
			"HatchBy",
			"Palette",
		]) {
			expect(of(name)).toMatchObject({ kind: "enum", default: "Inherit" });
			expect((of(name) as Extract<RoswaalSetting, { kind: "enum" }>).items).toEqual([
				"Inherit",
				...effect(name).items,
				// None there is the effect's LineWidth of 0.
				...(name === "LineStyle" ? ["None"] : []),
			]);
		}
		// Nothing of its own until it is said: a new one changes no page.
		expect(of("Keep")).toMatchObject({ default: "Inherit", items: ["Inherit", "Keep", "Paint"] });
		expect(of("OverrideLineColor")).toMatchObject({ default: false });
		expect(of("OverrideWash")).toMatchObject({ default: false });
		expect(of("Wash")).toMatchObject({ kind: "number", min: 0, max: 1, default: 0.6 });
	});

	it("is added under a SketchbookEffect alone, every setting written", () => {
		expect(roswaalClassesFor("SketchbookEffect").map((c) => c.name)).toEqual([
			"SketchbookMaterialProperties",
		]);
		expect(roswaalClassesFor("SSREffect").map((c) => c.name)).toEqual(["SSRMaterialProperties"]);
		const made = newRoswaalObject("SketchbookMaterialProperties", "SketchbookEffect");
		if (typeof made === "string") throw new Error(made);
		expect(made.name).toBe("SketchbookMaterialProperties");
		expect(made.values.get("ExplorerIconContent")?.value).toEqual({ source: 1, uri: ROSWAAL_ICON });
		expect(tagsOf(made.values.get("Tags")!.value as Uint8Array)).toEqual([ROSWAAL_TAG]);
		const entries = attributeEntries(made.values.get("AttributesSerialize")!.value as Uint8Array)!;
		const written = Object.fromEntries(entries.map((e) => [e.name, attributeEdit(e)?.value]));
		expect(Object.keys(written)).toEqual([
			ROSWAAL_CLASS_ATTRIBUTE,
			...known.settings.map((s) => s.name),
		]);
		expect(written.HatchStyle).toBe("Inherit");
		expect(written.ShadingStyle).toBe("Inherit");
		for (const holder of ["Lighting", "Folder", "SSREffect", "SketchbookMaterialProperties"])
			expect(newRoswaalObject("SketchbookMaterialProperties", holder)).toMatch(
				/is added in SketchbookEffect, not/,
			);
	});

	it("is listed by Add Instance… under a SketchbookEffect, and nowhere else", () => {
		const name = "SketchbookMaterialProperties";
		expect(addChoices("Folder", true, "SketchbookEffect")).toContain(name);
		for (const [parent, shownAs] of [
			["Lighting", undefined],
			["Folder", undefined],
			["Folder", "SSREffect"],
			["Folder", name],
			["Workspace", undefined],
		] as const)
			expect(addChoices(parent, true, shownAs)).not.toContain(name);
		// Roswaal's objects off: a SketchbookEffect is the Folder it is.
		expect(addChoices("Folder", false, "SketchbookEffect")).not.toContain(name);
		expect(roswaalChoice(name, "Folder", true, "SketchbookEffect")).toBe(known);
		expect(roswaalChoice(name, "Folder", true)).toBeUndefined();
		// And an SSREffect's material is not offered under a SketchbookEffect.
		expect(addChoices("Folder", true, "SketchbookEffect")).not.toContain("SSRMaterialProperties");
	});
});

describe("a SketchbookEffect's materials, as read", () => {
	it("has none with none inside it, and none from one that says nothing of its own", () => {
		expect(read().materials).toBeUndefined();
		// Every setting the effect's: there, and nothing of it to draw.
		const plain = read({}, material({ Material: text("Metal") }));
		expect(plain.materials).toEqual({ Metal: {} });
		expect(sketchbookSettings(plain).materials).toBeUndefined();
	});

	it("reads each setting only where it is said to be the material's own", () => {
		const effect = read(
			{},
			material({
				Material: text("Metal"),
				HatchStyle: text("Woodcut"),
				ShadingStyle: text("Flat"),
				// A colour and a number not switched on are the effect's.
				LineColor: color3(255, 0, 0),
				Wash: double(1),
			}),
			material({
				Material: text("Wood"),
				OverrideLineColor: bool(true),
				LineColor: color3(255, 0, 51),
				OverrideWash: bool(true),
				Wash: double(7),
			}),
			material({ Material: text("Glass"), Keep: bool(true), HatchStyle: text("Scrawl") }),
		);
		expect(effect.materials?.Metal).toEqual({ hatchStyle: "Woodcut", shadingStyle: "Flat" });
		expect(effect.materials?.Wood?.wash).toBe(1);
		effect.materials?.Wood?.lineColor?.forEach((c, k) => {
			expect(c).toBeCloseTo([1, 0, 0.2][k], 6);
		});
		// A style this Roswaal does not know is the default: the effect's.
		expect(effect.materials?.Glass).toEqual({ keep: true });
	});

	it("takes the first enabled one for a material, directly inside the effect", () => {
		const effect = read(
			{},
			material({ Material: text("Metal"), Enabled: bool(false), HatchStyle: text("Stipple") }),
			material({ Material: text("Metal"), HatchStyle: text("Woodcut") }),
			material({ Material: text("Metal"), HatchStyle: text("Scribble") }),
			// Deeper than directly inside: kept, and does nothing.
			inst("Folder", {}, [material({ Material: text("Brick"), Keep: bool(true) })]),
			// An SSREffect's material is no part of a SketchbookEffect.
			folder("SSRMaterialProperties", { Material: text("Ice") }),
		);
		expect(effect.materials).toEqual({ Metal: { hatchStyle: "Woodcut" } });
		// One in Lighting and not in an effect does nothing.
		const loose = readPostEffects([
			inst("Lighting", {}, [
				folder("SketchbookEffect"),
				material({ Material: text("Metal"), Keep: bool(true) }),
			]),
		]).sketchbook;
		expect(loose?.materials).toBeUndefined();
	});

	it("reads the paper's age, its fold and the bloom, each nothing unless set", () => {
		expect(read()).toMatchObject({ age: 0, fold: false, neonBloom: 0 });
		expect(read({ Age: double(0.5), Fold: bool(true), NeonBloom: double(3) })).toMatchObject({
			age: 0.5,
			fold: true,
			neonBloom: 1,
		});
		expect(sketchbookSettings(read({ Age: double(0.25), Fold: bool(true) }))).toMatchObject({
			age: 0.25,
			fold: true,
			neonBloom: 0,
		});
		// One read before there were such settings is a new, flat sheet.
		const { age: _a, fold: _f, neonBloom: _n, ...before } = read();
		expect(sketchbookSettings(before)).toMatchObject({ age: 0, fold: false, neonBloom: 0 });
	});
});

describe("a page's slots", () => {
	const page = (materials: SketchbookSettings["materials"]): SketchbookSettings => ({
		...SKETCHBOOK_DEFAULTS,
		materials,
	});

	it("gives each material with settings a slot by its row, and what is kept the last", () => {
		const effect = read(
			{},
			material({ Material: text("Metal"), HatchStyle: text("Woodcut") }),
			material({ Material: text("Wood"), Keep: bool(true) }),
			material({ Material: text("Unobtainium"), Keep: bool(true) }),
			material({ Material: text("Brick"), OverrideWash: bool(true), Wash: double(0.3) }),
		);
		const settings = sketchbookSettings(effect);
		// A material this Roswaal does not draw is left out.
		expect(settings.materials?.map((m) => m.row)).toEqual(
			["Metal", "Wood", "Brick"].map((name) => rowOf(name)),
		);
		const { byRow, block, any } = sketchbookSlots(settings);
		expect(any).toBe(true);
		expect(byRow[rowOf("Metal")]).toBe(1);
		expect(byRow[rowOf("Brick")]).toBe(2);
		expect(byRow[rowOf("Wood")]).toBe(SKETCHBOOK_KEPT_SLOT);
		expect(byRow.filter((slot) => slot !== 0).length).toBe(3);
		expect(block.length).toBe(SKETCHBOOK_SLOTS * SKETCHBOOK_SLOT_FLOATS);
		// Metal's: no ink of its own, Woodcut, the page's shading, wash and line style.
		const at = (slot: number) => slot * SKETCHBOOK_SLOT_FLOATS;
		expect(Array.from(block.subarray(at(1), at(1) + 16))).toEqual([
			...[0, 0, 0, 0],
			...[SKETCHBOOK_HATCH_STYLES.indexOf("Woodcut"), -1, 0, 0],
			...[0, 0, 0, 0],
			...[-1, 0, 0, 0],
		]);
		// Brick's: its own wash, and the hand's other shares with it, as the effect's Wash makes them.
		const whole = sketchbookSettings({ ...read(), wash: 0.3 });
		const f = Math.fround;
		expect(Array.from(block.subarray(at(2), at(2) + 12))).toEqual([
			...[0, 0, 0, 0],
			...[-1, -1, 1, 0],
			...[f(0.3), f(whole.bands), f(whole.pigment), f(whole.lift)],
		]);
		// The kept slot says only that it is kept.
		expect(block[at(SKETCHBOOK_KEPT_SLOT) + 7]).toBe(1);
	});

	it("tells a slot its ink and its shading by their places", () => {
		const { block } = sketchbookSlots(
			page([{ row: 3, lineColor: [0.5, 0.25, 1], shadingStyle: "Marker" }]),
		);
		expect(Array.from(block.subarray(SKETCHBOOK_SLOT_FLOATS, SKETCHBOOK_SLOT_FLOATS + 8))).toEqual([
			...[0.5, 0.25, 1, 1],
			...[-1, SKETCHBOOK_SHADING_STYLES.indexOf("Marker"), 0, 0],
		]);
	});

	it("has none with no materials, gives thirty looks their own, and keeps any number", () => {
		expect(sketchbookSlots(SKETCHBOOK_DEFAULTS).any).toBe(false);
		expect(sketchbookSlots(page([])).any).toBe(false);
		// Forty looks, each its own wash: materials alike would share one.
		const many = Array.from({ length: 40 }, (_, row) => ({ row, wash: row / 40 }));
		const kept = Array.from({ length: 20 }, (_, k) => ({ row: 100 + k, keep: true }));
		const { byRow } = sketchbookSlots(page([...many, ...kept]));
		expect(Array.from(byRow.subarray(0, 30))).toEqual(Array.from({ length: 30 }, (_, k) => k + 1));
		// Past the thirtieth: drawn as the page.
		expect(Array.from(byRow.subarray(30, 40))).toEqual(new Array(10).fill(0));
		expect(Array.from(byRow.subarray(100, 120))).toEqual(new Array(20).fill(SKETCHBOOK_KEPT_SLOT));
		// The first for a row is the one: a second is left out.
		const twice = sketchbookSlots(
			page([
				{ row: 5, keep: true },
				{ row: 5, hatchStyle: "None" },
			]),
		);
		expect(twice.byRow[5]).toBe(SKETCHBOOK_KEPT_SLOT);
	});

	it("holds a slot so that a quarter of a pixel's share still reads as it", () => {
		// Red is the slot's step over 255, alpha whole; four samples resolve
		// each to its share, rounded to eight bits, and red over alpha is the slot.
		for (let slot = 1; slot < SKETCHBOOK_SLOTS; slot++)
			for (const share of [0.25, 0.5, 0.75, 1]) {
				const red = Math.round(slot * SKETCHBOOK_SLOT_STEP * share);
				const alpha = Math.round(255 * share);
				expect(Math.floor((red / alpha) * (255 / SKETCHBOOK_SLOT_STEP) + 0.5)).toBe(slot);
			}
		expect(SKETCHBOOK_KEPT_SLOT * SKETCHBOOK_SLOT_STEP).toBeLessThanOrEqual(255);
	});

	it("draws the wash's passes for a material washed on a page that is not", () => {
		const dry = { ...SKETCHBOOK_DEFAULTS, wash: 0, pigment: 0 };
		expect(sketchbookWashes(dry)).toBe(false);
		expect(sketchbookWashes({ ...dry, materials: [{ row: 3, wash: 0.5 }] })).toBe(true);
		expect(sketchbookWashes({ ...dry, materials: [{ row: 3, hatchStyle: "None" }] })).toBe(false);
	});
});

describe("the paper's age and the bloom, as the shaders are told them", () => {
	const vp = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0.5, 1, 0, 0, 0.25, 0];
	const frame = { viewProjection: vp, eye: [0, 0, 0], sun: [0, 1, 0], width: 1920, height: 1080 };
	const told = (
		beside: Partial<SketchbookSettings> = {},
		glow?: Parameters<typeof sketchbookUniforms>[4],
	) => sketchbookUniforms({ ...SKETCHBOOK_DEFAULTS, ...beside }, frame, 0, false, glow);
	const glow = { gain: 0.8, rect: [10, 20, 300, 400] as const };

	it("tells nothing of them at the defaults, and nothing before their place", () => {
		expect(SKETCHBOOK_FLOATS).toBeGreaterThanOrEqual(112);
		const page = told();
		expect(Array.from(page.subarray(104, 112))).toEqual(new Array(8).fill(0));
		// Each of them set changes its own floats alone.
		const set = told({ age: 0.5, fold: true, neonBloom: 1 }, glow);
		expect(Array.from(set.subarray(0, 104))).toEqual(Array.from(page.subarray(0, 104)));
	});

	it("tells the age and the fold", () => {
		expect(told({ age: 0.5 })[104]).toBe(0.5);
		expect(told({ age: 9 })[104]).toBe(1);
		expect(told({ fold: true })[105]).toBe(1);
	});

	it("tells a bloom only with a glow to read, with its gain and where it lies", () => {
		// None handed, or one with nothing in it: no bloom, whatever is set.
		expect(Array.from(told({ neonBloom: 1 }).subarray(106, 112))).toEqual([0, 0, 0, 0, 0, 0]);
		expect(told({ neonBloom: 1 }, { ...glow, gain: 0 })[106]).toBe(0);
		expect(told({}, glow)[106]).toBe(0);
		const page = told({ neonBloom: 0.5 }, glow);
		expect(Array.from(page.subarray(106, 112))).toEqual([0.5, Math.fround(0.8), 10, 20, 300, 400]);
	});

	it("keeps the page without slots or a bloom free of both", () => {
		const extended = sketchbookPageWgsl(true);
		for (const name of ["slotIn", "glowIn", "glowWide", "keptHere"]) {
			expect(SKETCHBOOK_PAGE_WGSL).not.toContain(name);
			expect(extended).toContain(name);
		}
		expect(sketchbookPageWgsl()).toBe(SKETCHBOOK_PAGE_WGSL);
		// Both age the paper and fold it.
		for (const page of [SKETCHBOOK_PAGE_WGSL, extended]) {
			expect(page).toContain("agedPaper(paper, q, uv, height)");
			expect(page).toContain("foldShade(q, height)");
		}
	});
});

describe("the parts a SketchbookEffect leaves alone", () => {
	const open = () => {
		const doc = readRbx(new Uint8Array(readFileSync(M103)));
		const { order } = outlinePlace(doc);
		const index = new Map(order.map((i, k) => [i, k]));
		const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
		const idOf = (i: RbxInstance) => index.get(i);
		return { doc, workspace, idOf, order };
	};
	const tag = (to: RbxInstance, tags: string[]) => {
		to.props.set("Tags", { type: "String", value: encodeTags(tags) });
	};
	const partsIn = (from: RbxInstance): RbxInstance[] => [
		...(/Part$|^SpawnLocation$|^Seat$/.test(from.className) ? [from] : []),
		...from.children.flatMap(partsIn),
	];

	it("is no part of a scene with nothing tagged", () => {
		const { workspace, idOf } = open();
		expect(sketchbookIgnored(workspace, idOf)).toEqual({ parts: [], tagged: 0 });
		expect("sketchIgnore" in buildPlaceScene(workspace, idOf)).toBe(false);
		expect(sketchbookIgnored(undefined, idOf)).toEqual({ parts: [], tagged: 0 });
	});

	it("holds a tagged part, and every part in anything tagged", () => {
		const { workspace, idOf } = open();
		const parts = partsIn(workspace);
		const holder = workspace.children.find((c) => partsIn(c).length > 1 && c.children.length > 0);
		const alone = parts.find((p) => !holder || !partsIn(holder).includes(p)) as RbxInstance;
		tag(alone, ["Other", SKETCHBOOK_IGNORE_TAG]);
		const scene = buildPlaceScene(workspace, idOf);
		expect(scene.sketchIgnore).toEqual([idOf(alone)]);
		// Another tag is not it.
		tag(alone, ["Other", "SketchbookIgnored"]);
		expect(buildPlaceScene(workspace, idOf).sketchIgnore).toBeUndefined();
		if (!holder) return;
		tag(holder, [SKETCHBOOK_IGNORE_TAG]);
		const within = partsIn(holder)
			.map((p) => idOf(p) as number)
			.sort((a, b) => a - b);
		expect(buildPlaceScene(workspace, idOf).sketchIgnore).toEqual(within);
		expect(sketchbookIgnored(workspace, idOf).tagged).toBe(1);
	});

	it("is kept as tags are set, a patch carrying it there and gone", () => {
		const { workspace, idOf } = open();
		const kept = KeptScene.of(workspace, idOf);
		const first = kept.scene;
		expect(first.sketchIgnore).toBeUndefined();
		const [one, two] = partsIn(workspace);
		tag(one, [SKETCHBOOK_IGNORE_TAG]);
		const tagged = kept.edited([one]);
		expect(tagged?.fields.sketchIgnore).toEqual([idOf(one)]);
		expect(tagged?.changed).toEqual([]);
		expect(kept.scene.sketchIgnore).toEqual(buildPlaceScene(workspace, idOf).sketchIgnore);
		expect(applyScenePatch(first, tagged!).sketchIgnore).toEqual([idOf(one)]);
		// Something else set: found again, and the same.
		const other = kept.edited([two]);
		expect(other && "sketchIgnore" in other.fields).toBe(false);
		tag(one, []);
		const cleared = kept.edited([one]);
		expect(cleared && "sketchIgnore" in cleared.fields).toBe(true);
		expect(kept.scene.sketchIgnore).toBeUndefined();
		// Gone on the wire is null, and leaves the scene without it.
		const wire = { ...cleared!, fields: { ...cleared!.fields, sketchIgnore: null as never } };
		expect("sketchIgnore" in applyScenePatch(kept.scene, wire)).toBe(false);
	});
});

// -- Drawn, on Dawn ----------------------------------------------------------

/** Dawn's GPU objects, held for the module's life: collected, Dawn's binding can crash the process. */
const held: unknown[] = [];

async function dawn() {
	try {
		const { create, globals } = await import("webgpu");
		// For the folder's times: its timestamps as the GPU gives them.
		const made = (flags: string[]) => {
			if (!OUT) return create(flags);
			const off = flags
				.filter((f) => f.startsWith("disable-dawn-features="))
				.map((f) => f.slice("disable-dawn-features=".length));
			return create([`disable-dawn-features=${["timestamp_quantization", ...off].join(",")}`]);
		};
		const gpu = await dawnGpu(made, held);
		const adapter = await gpu.requestAdapter();
		held.push(adapter);
		return adapter ? { gpu, globals, adapter } : null;
	} catch {
		return null;
	}
}
const found = await dawn();

/** The page's canvas as the view uses it: see webgpushaders.test.ts's standInCanvas. */
function standInCanvas(width: number, height: number) {
	let texture: GPUTexture | null = null;
	let device: GPUDevice | null = null;
	let format: GPUTextureFormat = "bgra8unorm";
	let usage: GPUTextureUsageFlags = 0x10;
	const canvas = {
		width,
		height,
		clientWidth: width,
		clientHeight: height,
		getContext: () => context,
	};
	const context = {
		canvas,
		configure(desc: GPUCanvasConfiguration) {
			device = desc.device;
			format = desc.format;
			usage = desc.usage ?? 0x10;
			texture?.destroy();
			texture = null;
		},
		unconfigure: () => undefined,
		getCurrentTexture() {
			if (!device) throw new Error("not configured");
			if (!texture)
				texture = device.createTexture({
					size: [canvas.width, canvas.height],
					format,
					usage: usage | 0x01,
				});
			return texture;
		},
	};
	return {
		canvas,
		current: () => (device && texture ? { device, texture, format } : null),
	};
}

/** A texture's pixels read back as red, green, blue, alpha, rows packed. */
async function pixels(device: GPUDevice, texture: GPUTexture): Promise<Uint8Array> {
	const row = Math.ceil((texture.width * 4) / 256) * 256;
	const buffer = device.createBuffer({ size: row * texture.height, usage: 0x08 | 0x01 });
	const encoder = device.createCommandEncoder();
	encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: row }, [
		texture.width,
		texture.height,
	]);
	device.queue.submit([encoder.finish()]);
	await buffer.mapAsync(0x01);
	const bytes = new Uint8Array(buffer.getMappedRange().slice(0));
	buffer.unmap();
	buffer.destroy();
	const out = new Uint8Array(texture.width * texture.height * 4);
	for (let y = 0; y < texture.height; y++)
		out.set(bytes.subarray(y * row, y * row + texture.width * 4), y * texture.width * 4);
	if (texture.format.startsWith("bgra"))
		for (let i = 0; i < out.length; i += 4) [out[i], out[i + 2]] = [out[i + 2], out[i]];
	return out;
}

function savePng(folder: string, name: string, rgba: Uint8Array, width: number, height: number) {
	const chunk = (type: string, data: Uint8Array) => {
		const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
		const out = Buffer.alloc(body.length + 8);
		out.writeUInt32BE(data.length, 0);
		body.copy(out, 4);
		out.writeUInt32BE(crc32(body), body.length + 4);
		return out;
	};
	const head = Buffer.alloc(13);
	head.writeUInt32BE(width, 0);
	head.writeUInt32BE(height, 4);
	head.set([8, 6, 0, 0, 0], 8);
	const raw = Buffer.alloc((width * 4 + 1) * height);
	for (let y = 0; y < height; y++)
		raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
	mkdirSync(folder, { recursive: true });
	writeFileSync(
		path.join(folder, `${name}.png`),
		Buffer.concat([
			Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
			chunk("IHDR", head),
			chunk("IDAT", deflateSync(raw)),
			chunk("IEND", new Uint8Array(0)),
		]),
	);
}

type Rect = { x0: number; y0: number; x1: number; y1: number };
type Box = { size: number[]; at: number[] };

/** A part of the scene made here: a block, its colour (red, green, blue and alpha from the least), its material and its id. */
interface Block extends Box {
	colour: number;
	material: string;
	id: number;
}

const FLOOR: Block = {
	size: [200, 2, 200],
	at: [0, -1, 0],
	colour: 0xff40a040,
	material: "SmoothPlastic",
	id: 7001,
};
/** The red block, of Metal, standing on the floor's top at y 0. */
const RED: Block = {
	size: [6, 6, 6],
	at: [-4, 3, -14],
	colour: 0xff2020d0,
	material: "Metal",
	id: 7002,
};
/** The dark block beside it, of Concrete: what is hatched. */
const DARK: Block = {
	size: [5, 10, 5],
	at: [7, 5, -16],
	colour: 0xff0c0808,
	material: "Concrete",
	id: 7003,
};
const WALL: Block = {
	size: [80, 30, 2],
	at: [0, 15, -40],
	colour: 0xffa0a0a0,
	material: "SmoothPlastic",
	id: 7004,
};
/** A Neon sign before the wall, for the bloom. */
const SIGN: Block = {
	size: [5, 2, 0.6],
	at: [1.5, 6, -22],
	colour: 0xffff40ff,
	material: "Neon",
	id: 7005,
};
const CAMERA: Camera = { eye: [0, 9, 10], at: [0, 2, -14], near: 0.5, far: 5000, fovY: FOV_Y };

/** The rectangle a box's corners project into, at a size of view. */
function onScreen(box: Box, width: number, height: number, camera = CAMERA): Rect {
	const vp = multiply(
		perspective(camera.fovY ?? FOV_Y, width / height, camera.near, camera.far, true, true),
		lookAt(camera.eye, camera.at),
	);
	const xs: number[] = [];
	const ys: number[] = [];
	for (const sx of [-1, 1])
		for (const sy of [-1, 1])
			for (const sz of [-1, 1]) {
				const p = [sx, sy, sz].map((s, a) => box.at[a] + (s * box.size[a]) / 2);
				const clip = [0, 1, 3].map(
					(r) => vp[r] * p[0] + vp[4 + r] * p[1] + vp[8 + r] * p[2] + vp[12 + r],
				);
				xs.push((clip[0] / clip[2] / 2 + 0.5) * width);
				ys.push((0.5 - clip[1] / clip[2] / 2) * height);
			}
	return {
		x0: Math.ceil(Math.min(...xs)),
		x1: Math.floor(Math.max(...xs)),
		y0: Math.ceil(Math.min(...ys)),
		y1: Math.floor(Math.max(...ys)),
	};
}

/** A rectangle grown by some pixels on every side. */
const grown = (r: Rect, by: number): Rect => ({
	x0: r.x0 - by,
	x1: r.x1 + by,
	y0: r.y0 - by,
	y1: r.y1 + by,
});

/** The middle of a block's face toward the camera, two thirds of it each way: its own pixels, whatever stands round it. */
const faceOf = (b: Box, width: number, height: number): Rect =>
	onScreen(
		{
			size: [(b.size[0] * 2) / 3, (b.size[1] * 2) / 3, 0],
			at: [b.at[0], b.at[1], b.at[2] + b.size[2] / 2],
		},
		width,
		height,
	);

/** Bytes that differ between two frames inside a rectangle, or outside every one of some. */
function differing(
	a: Uint8Array,
	b: Uint8Array,
	width: number,
	where?: { inside?: Rect; outside?: Rect[] },
): number {
	const height = a.length / 4 / width;
	const within = (r: Rect, x: number, y: number) => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1;
	let n = 0;
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++) {
			if (where?.inside && !within(where.inside, x, y)) continue;
			if (where?.outside?.some((r) => within(r, x, y))) continue;
			const i = (y * width + x) * 4;
			for (let k = 0; k < 4; k++) if (a[i + k] !== b[i + k]) n++;
		}
	return n;
}

/** What a rectangle shows: its mean luminance from 0 to 1, how coloured it is (0 to 255), and its mean colour. */
function seenIn(rgba: Uint8Array, width: number, r: Rect) {
	const sum = [0, 0, 0];
	let chroma = 0;
	let n = 0;
	for (let y = r.y0; y < r.y1; y++)
		for (let x = r.x0; x < r.x1; x++) {
			const i = (y * width + x) * 4;
			for (let k = 0; k < 3; k++) sum[k] += rgba[i + k];
			chroma +=
				Math.max(rgba[i], rgba[i + 1], rgba[i + 2]) - Math.min(rgba[i], rgba[i + 1], rgba[i + 2]);
			n++;
		}
	const colour = sum.map((v) => v / Math.max(1, n));
	return {
		luminance: (0.2126 * colour[0] + 0.7152 * colour[1] + 0.0722 * colour[2]) / 255,
		chroma: chroma / Math.max(1, n),
		colour: colour.map((v) => Math.round(v)),
	};
}

/** The mean move of red, green and blue between two frames over a rectangle, from 0 to 1. */
function moved(a: Uint8Array, b: Uint8Array, width: number, r: Rect): number {
	let sum = 0;
	let n = 0;
	for (let y = r.y0; y < r.y1; y++)
		for (let x = r.x0; x < r.x1; x++) {
			const i = (y * width + x) * 4;
			sum += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
			n++;
		}
	return sum / Math.max(1, n) / (3 * 255);
}

/** The place's own scene and lighting, as M103 is lit. */
function example() {
	const doc = readRbx(new Uint8Array(readFileSync(M103)));
	const { order } = outlinePlace(doc);
	const index = new Map(order.map((i, k) => [i, k]));
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	return { scene: buildPlaceScene(workspace, (i) => index.get(i)), lighting: readLighting(doc) };
}

/** A place of blocks made here, lit as M103 is. */
function place(
	blocks: Block[],
	ignored?: number[],
): { place: PlaceScene; lighting: LightingParams } {
	const { scene, lighting } = example();
	const template = scene.kinds.block.data.slice(0, SCENE_STRIDE);
	const data = new Float32Array(blocks.length * SCENE_STRIDE);
	blocks.forEach((block, k) => {
		const part = template.slice();
		const words = new Uint32Array(part.buffer);
		words[12] = block.colour >>> 0;
		words[13] = block.id;
		words[14] = rowOf(block.material);
		part.set([block.size[0], 0, 0, 0, block.size[1], 0, 0, 0, block.size[2]], 0);
		part.set(block.at, 9);
		data.set(part, k * SCENE_STRIDE);
	});
	const empty = Object.fromEntries(
		Object.keys(scene.kinds).map((k) => [k, { data: new Float32Array(0), count: 0 }]),
	) as typeof scene.kinds;
	return {
		place: {
			...scene,
			kinds: { ...empty, block: { data, count: blocks.length } },
			translucent: empty,
			lights: [],
			effects: { beams: [], emitters: [] },
			images: [],
			meshes: [],
			highlights: undefined,
			...(ignored ? { sketchIgnore: ignored } : {}),
		},
		lighting,
	};
}

/** A SketchbookEffect as a place's own reads: its defaults, painted to the screen's edges. */
const EFFECT: SketchbookEffectSettings = {
	intensity: 1,
	lineWidth: 1.6,
	lineColor: [46 / 255, 38 / 255, 34 / 255],
	lineStyle: "Ink",
	lineDetail: 0.5,
	wash: 0.6,
	paperTone: [244 / 255, 238 / 255, 226 / 255],
	edgeFade: 0,
	distanceFade: 0,
	selection: "None",
	hatchStyle: "Crosshatch",
	shadingStyle: "Wash",
	paperType: "Sketchbook",
	edgeStyle: "Ragged",
	edgeFadeShape: "Ellipse",
	outlinesTransparency: 0,
	shadingTransparency: 0,
	colorTransparency: 0,
	palette: "Natural",
	duotoneDark: [38 / 255, 34 / 255, 84 / 255],
	duotoneLight: [250 / 255, 226 / 255, 196 / 255],
	spotBlacks: 0,
	focusLines: 0,
	hatchBy: "Tone",
	aerialPerspective: 0,
	boil: 0,
	boilRate: 8,
};

const withEffect = (lighting: LightingParams, effect: Partial<SketchbookEffectSettings> = {}) => ({
	...lighting,
	post: { ...lighting.post, sketchbook: { ...EFFECT, ...effect } },
});

/** What of the view a test reads that the view keeps to itself. */
type Inner = {
	building: Set<string>;
	device: GPUDevice;
	frameVp: Float32Array | null;
	depth?: GPUTexture;
	sketch: unknown;
	sketchSized: { frame: GPUTexture; slotsFlat?: GPUTexture | null } | null;
	glow?: { a: GPUTexture; c: GPUTexture };
	shape: { gain: number };
	cellClock: () => number;
};

function withDawn() {
	const kept: Record<string, PropertyDescriptor | undefined> = {};
	let createTexture: GPUDevice["createTexture"] | null = null;
	beforeAll(() => {
		if (!found) return;
		Object.assign(globalThis, found.globals);
		for (const key of ["navigator", "matchMedia", "devicePixelRatio"])
			kept[key] = Object.getOwnPropertyDescriptor(globalThis, key);
		Object.defineProperty(globalThis, "navigator", {
			configurable: true,
			value: { gpu: found.gpu, userAgent: "node" },
		});
		Object.defineProperty(globalThis, "matchMedia", {
			configurable: true,
			value: () => ({
				matches: false,
				addEventListener: () => undefined,
				removeEventListener: () => undefined,
			}),
		});
		Object.defineProperty(globalThis, "devicePixelRatio", { configurable: true, value: 1 });
		// The frame a page is drawn from, made so that it can be read back
		// (viewOf's `under`): by every device, before a view has one.
		const made = GPUDevice.prototype;
		createTexture = made.createTexture;
		const create = createTexture;
		made.createTexture = function (this: GPUDevice, desc: GPUTextureDescriptor) {
			return create.call(
				this,
				desc.label?.includes("the frame a SketchbookEffect reads")
					? { ...desc, usage: desc.usage | 0x01 }
					: desc,
			);
		};
	});
	afterAll(() => {
		if (createTexture) GPUDevice.prototype.createTexture = createTexture;
		for (const [key, was] of Object.entries(kept)) {
			if (was) Object.defineProperty(globalThis, key, was);
			else delete (globalThis as Record<string, unknown>)[key];
		}
	});
}

/** A view of a scene at a size and a level, and a way to draw it with a lighting and read the frame back. */
async function viewOf(
	scene: PlaceScene,
	width: number,
	height: number,
	options: {
		level?: number;
		antialias?: AntialiasMode;
		camera?: Camera;
		meshes?: Map<number, MeshGeometry>;
	} = {},
) {
	const { WebGpuView } = await import("../src/extensions/placeEditor/app/viewport/webgpu.js");
	const q = qualityLevel(options.level ?? 21);
	const features = onThisDevice(q.features);
	const view: WebGpuView = new WebGpuView(options.antialias ?? "off");
	const stand = standInCanvas(width, height);
	await view.init(stand.canvas as unknown as HTMLCanvasElement, scene);
	view.resize(width, height);
	view.setQuality(viewQuality(q, 1));
	view.setRender({ ...DEFAULT_RENDER, features });
	if (options.meshes?.size) view.setMeshes(options.meshes);
	view.setScene(scene);
	const inner = view as unknown as Inner;
	// The light cells' eases on a clock a second a frame, so each is through
	// by the frame after its swap. By the wall's, a refill begun late in a
	// busy run was still easing in when the frame was read.
	let cells = 0;
	inner.cellClock = () => {
		cells += 1000;
		return cells;
	};
	const camera = options.camera ?? CAMERA;
	const frame = async () => {
		view.draw(camera);
		await view.settled();
	};
	const shown = async () => {
		const now = stand.current();
		if (!now) throw new Error("nothing drawn");
		return pixels(now.device, now.texture);
	};
	return {
		view,
		inner,
		features,
		frame,
		/** The frame once nothing is left building and its maps have settled. */
		async drawn(lighting: LightingParams): Promise<Uint8Array> {
			view.setLighting(lighting);
			for (let i = 0; i < 300 && (i < 2 || inner.building.size > 0); i++) await frame();
			await view.pipelinesReady();
			for (let i = 0; i < 60; i++) await frame();
			// The extended page is asked for by a frame, and built away from it.
			await view.pipelinesReady();
			for (let i = 0; i < 4; i++) await frame();
			const refused = view.gpuErrors();
			if (refused.length > 0) throw new Error(refused.join("\n"));
			return shown();
		},
		/** The same lighting with another scene: a few frames more. */
		async with(next: PlaceScene): Promise<Uint8Array> {
			view.setScene(next);
			for (let i = 0; i < 300 && (i < 2 || inner.building.size > 0); i++) await frame();
			await view.pipelinesReady();
			for (let i = 0; i < 60; i++) await frame();
			return shown();
		},
		/**
		 * The frame the page last drawn was drawn from: the place as it is
		 * drawn under a page, with the page's reflections (webgpu.ts's U.page),
		 * which is what a part left alone is left as.
		 */
		async under(): Promise<Uint8Array> {
			const now = stand.current();
			if (!now || !inner.sketchSized) throw new Error("no page drawn");
			return pixels(now.device, inner.sketchSized.frame);
		},
		async close() {
			view.destroy();
			await view.gone();
		},
	};
}

const W = 960;
const H = 640;

describe.skipIf(!found)("SketchbookEffect's materials on Dawn", () => {
	withDawn();
	const blocks = [FLOOR, RED, DARK, WALL];

	it("draws a material its own way on its own pixels, and every other pixel as before", async () => {
		const { place: scene, lighting } = place(blocks);
		const v = await viewOf(scene, W, H);
		const base = await v.drawn(litFor(withEffect(lighting), v.features, true));
		// No material has settings: no slots are drawn, and the page is the one that reads none.
		expect(v.inner.sketchSized?.slotsFlat ?? null).toBeNull();
		const over = await v.drawn(
			litFor(
				withEffect(lighting, {
					materials: {
						Concrete: { hatchStyle: "Woodcut", lineColor: [0.7, 0.1, 0.1] },
						Metal: { shadingStyle: "Flat", wash: 1 },
						// A material no part here is of.
						Ice: { hatchStyle: "Stipple" },
					},
				}),
				v.features,
				true,
			),
		);
		expect(v.inner.sketchSized?.slotsFlat).toBeTruthy();
		if (OUT) {
			savePng(OUT, "test-override-base", base, W, H);
			savePng(OUT, "test-override", over, W, H);
		}
		const red = onScreen(RED, W, H);
		const dark = onScreen(DARK, W, H);
		// A line is its owner's, the nearer surface's: the dark block's ink lies
		// on the floor beside it too, as far as a line and its waver reach.
		const outside = differing(base, over, W, { outside: [grown(red, 1), grown(dark, 6)] });
		const [inRed, inDark] = [faceOf(RED, W, H), faceOf(DARK, W, H)];
		const said = [
			`bytes differing outside the two blocks: ${outside}`,
			`the red block's face (Metal, Flat): moved ${moved(base, over, W, inRed).toFixed(4)}; luminance ${seenIn(base, W, inRed).luminance.toFixed(3)} to ${seenIn(over, W, inRed).luminance.toFixed(3)}`,
			`the dark block's face (Concrete, Woodcut): moved ${moved(base, over, W, inDark).toFixed(4)}; luminance ${seenIn(base, W, inDark).luminance.toFixed(3)} to ${seenIn(over, W, inDark).luminance.toFixed(3)}`,
		].join("\n");
		if (OUT) writeFileSync(path.join(OUT, "test-override.txt"), said);
		expect(outside, said).toBe(0);
		expect(moved(base, over, W, inRed), said).toBeGreaterThan(0.01);
		expect(moved(base, over, W, inDark), said).toBeGreaterThan(0.01);
		// One material's settings leave the other's pixels as they were.
		const one = await v.drawn(
			litFor(
				withEffect(lighting, { materials: { Concrete: { hatchStyle: "Woodcut" } } }),
				v.features,
				true,
			),
		);
		expect(differing(base, one, W, { outside: [grown(dark, 1)] }), said).toBe(0);
		expect(moved(base, one, W, inDark), said).toBeGreaterThan(0.01);
		await v.close();
	}, 240_000);

	it("leaves a kept material, and a tagged part, the frame's own pixels", async () => {
		const { place: scene, lighting } = place(blocks);
		const v = await viewOf(scene, W, H);
		const plain = await v.drawn(litFor(lighting, v.features, true));
		const page = await v.drawn(litFor(withEffect(lighting), v.features, true));
		const kept = await v.drawn(
			litFor(withEffect(lighting, { materials: { Metal: { keep: true } } }), v.features, true),
		);
		const keptFrom = await v.under();
		// The same part by its tag, with no material kept.
		await v.drawn(litFor(withEffect(lighting), v.features, true));
		const tagged = await v.with(place(blocks, [RED.id]).place);
		const taggedFrom = await v.under();
		if (OUT) {
			savePng(OUT, "test-keep-plain", plain, W, H);
			savePng(OUT, "test-keep", kept, W, H);
			savePng(OUT, "test-ignore", tagged, W, H);
		}
		const red = onScreen(RED, W, H);
		const face = faceOf(RED, W, H);
		const said = [
			`the red block's face, x ${face.x0}-${face.x1}, y ${face.y0}-${face.y1}`,
			`bytes differing from the frame there: the page ${differing(plain, page, W, { inside: face })}, Metal kept ${differing(keptFrom, kept, W, { inside: face })}, the part tagged ${differing(taggedFrom, tagged, W, { inside: face })}`,
			`bytes differing from the page outside the block: kept ${differing(page, kept, W, { outside: [grown(red, 1)] })}, tagged ${differing(page, tagged, W, { outside: [grown(red, 1)] })}`,
			`chroma there: the frame ${seenIn(plain, W, face).chroma.toFixed(1)}, the page ${seenIn(page, W, face).chroma.toFixed(1)}, kept ${seenIn(kept, W, face).chroma.toFixed(1)}`,
		].join("\n");
		if (OUT) writeFileSync(path.join(OUT, "test-keep.txt"), said);
		expect(face.x1 - face.x0, said).toBeGreaterThan(20);
		expect(differing(plain, page, W, { inside: face }), said).toBeGreaterThan(1000);
		// The frame the page was drawn from: the place with the page's reflections.
		expect(differing(keptFrom, kept, W, { inside: face }), said).toBe(0);
		expect(differing(taggedFrom, tagged, W, { inside: face }), said).toBe(0);
		// Everything else is the page as it was.
		expect(differing(page, kept, W, { outside: [grown(red, 1)] }), said).toBe(0);
		expect(differing(page, tagged, W, { outside: [grown(red, 1)] }), said).toBe(0);
		// And tagged or kept, the same picture.
		expect(differing(kept, tagged, W), said).toBe(0);
		await v.close();
	}, 240_000);

	it("keeps them so with several samples a pixel", async () => {
		const { place: scene, lighting } = place(blocks, [RED.id]);
		const v = await viewOf(scene, W, H, { antialias: "msaa4" });
		const plain = await v.drawn(litFor(lighting, v.features, true));
		const tagged = await v.drawn(
			litFor(
				withEffect(lighting, { materials: { Concrete: { hatchStyle: "Stipple" } } }),
				v.features,
				true,
			),
		);
		const taggedFrom = await v.under();
		const page = await v.with(place(blocks).place);
		if (OUT) savePng(OUT, "test-ignore-msaa4", tagged, W, H);
		const face = faceOf(RED, W, H);
		expect(differing(taggedFrom, tagged, W, { inside: face })).toBe(0);
		expect(differing(plain, page, W, { inside: face })).toBeGreaterThan(1000);
		// The other material's settings are its own still, the tag set or not.
		expect(differing(page, tagged, W, { inside: faceOf(DARK, W, H) })).toBe(0);
		await v.close();
	}, 240_000);

	it("is the frame as it was with the effect off, and the page as it was with nothing of them set", async () => {
		const { place: scene, lighting } = place(blocks);
		const tagged = place(blocks, [RED.id, DARK.id]).place;
		const full: Partial<SketchbookEffectSettings> = {
			age: 1,
			fold: true,
			neonBloom: 1,
			materials: { Metal: { keep: true }, Concrete: { hatchStyle: "Woodcut" } },
		};
		const v = await viewOf(scene, W, H);
		const none = await v.drawn(litFor(lighting, v.features, true));
		const page = await v.drawn(litFor(withEffect(lighting), v.features, true));
		// Each of them said to be nothing, and materials that say nothing of their own.
		const unset = await v.drawn(
			litFor(
				withEffect(lighting, {
					age: 0,
					fold: false,
					neonBloom: 0,
					materials: { Metal: {}, Concrete: {} },
				}),
				v.features,
				true,
			),
		);
		expect(v.inner.sketchSized?.slotsFlat ?? null).toBeNull();
		// Everything set, in a place with tagged parts, and Roswaal's own objects off.
		await v.with(tagged);
		const off = await v.drawn(litFor(withEffect(lighting, full), v.features));
		expect(v.inner.sketch).toBeNull();
		expect(differing(none, off, W)).toBe(0);
		expect(differing(page, unset, W)).toBe(0);
		expect(differing(none, page, W)).toBeGreaterThan(W * H);
		await v.close();
		// And at a level that draws no SketchbookEffect.
		const low = await viewOf(tagged, W, H, { level: 18 });
		const lowNone = await low.drawn(litFor(lighting, low.features, true));
		const lowAsked = await low.drawn(litFor(withEffect(lighting, full), low.features, true));
		expect(low.inner.sketch).toBeNull();
		expect(differing(lowNone, lowAsked, W)).toBe(0);
		await low.close();
	}, 240_000);

	it("ages the paper and folds it", async () => {
		const { place: scene, lighting } = place(blocks);
		const v = await viewOf(scene, W, H);
		const of = (effect: Partial<SketchbookEffectSettings>) =>
			v.drawn(litFor(withEffect(lighting, { edgeFade: 0.3, ...effect }), v.features, true));
		const fresh = await of({});
		const half = await of({ age: 0.5 });
		const old = await of({ age: 1 });
		const folded = await of({ fold: true });
		if (OUT) {
			savePng(OUT, "test-age-0", fresh, W, H);
			savePng(OUT, "test-age-1", old, W, H);
			savePng(OUT, "test-fold", folded, W, H);
		}
		// The screen's corner is past the edge fade: bare paper.
		const corner = { x0: 4, x1: 44, y0: 4, y1: 44 };
		const [a, b, c] = [seenIn(fresh, W, corner), seenIn(half, W, corner), seenIn(old, W, corner)];
		// Beside the crease at the middle's height, where it crosses the middle of the page.
		const left = { x0: W / 2 - 14, x1: W / 2 - 5, y0: H / 2 - 12, y1: H / 2 + 12 };
		const right = { x0: W / 2 + 5, x1: W / 2 + 14, y0: H / 2 - 12, y1: H / 2 + 12 };
		const far = { x0: W / 2 + 150, x1: W / 2 + 200, y0: H / 2 - 12, y1: H / 2 + 12 };
		const by = (r: Rect) => seenIn(folded, W, r).luminance - seenIn(fresh, W, r).luminance;
		const said = [
			`the corner's paper: colour ${a.colour} new, ${b.colour} at Age 0.5, ${c.colour} at Age 1; luminance ${a.luminance.toFixed(3)}, ${b.luminance.toFixed(3)}, ${c.luminance.toFixed(3)}`,
			`the fold: luminance ${by(left).toFixed(4)} left of the crease, ${by(right).toFixed(4)} right of it, ${by(far).toFixed(4)} away from it`,
		].join("\n");
		if (OUT) writeFileSync(path.join(OUT, "test-age.txt"), said);
		// Older is darker and yellower: blue falls furthest.
		expect(b.luminance, said).toBeLessThan(a.luminance - 0.01);
		expect(c.luminance, said).toBeLessThan(b.luminance - 0.01);
		expect(a.colour[2] - c.colour[2], said).toBeGreaterThan(a.colour[0] - c.colour[0] + 10);
		expect(c.chroma, said).toBeGreaterThan(a.chroma + 10);
		// The crease: in shade on one side, lit on the other, and nothing far from it.
		expect(by(left), said).toBeLessThan(-0.015);
		expect(by(right), said).toBeGreaterThan(0.008);
		expect(Math.abs(by(far)), said).toBeLessThan(0.002);
		// Far from it the crease's shade is a ten-thousandth or so, not
		// nothing: now and then a byte's rounding tips, by one and no more.
		expect(differing(fresh, folded, W, { inside: far }), said).toBeLessThan(4);
		let most = 0;
		for (let y = far.y0; y < far.y1; y++)
			for (let x = far.x0; x < far.x1; x++)
				for (let k = 0; k < 3; k++) {
					const i = (y * W + x) * 4 + k;
					most = Math.max(most, Math.abs(fresh[i] - folded[i]));
				}
		expect(most, said).toBeLessThanOrEqual(1);
		await v.close();
	}, 240_000);

	it("paints Neon's glow as a bloom in the paper", async () => {
		const { place: scene, lighting } = place([...blocks, SIGN]);
		const v = await viewOf(scene, W, H);
		const of = (effect: Partial<SketchbookEffectSettings>) =>
			v.drawn(litFor(withEffect(lighting, effect), v.features, true));
		const glowing = await of({});
		const bloomed = await of({ neonBloom: 1 });
		const half = await of({ neonBloom: 0.5 });
		if (OUT) {
			savePng(OUT, "test-bloom-0", glowing, W, H);
			savePng(OUT, "test-bloom-1", bloomed, W, H);
		}
		const sign = onScreen(SIGN, W, H);
		// The wall just over the sign, and the wall well away from it.
		const above = { x0: sign.x0, x1: sign.x1, y0: sign.y0 - 26, y1: sign.y0 - 6 };
		const away = { x0: 40, x1: 120, y0: 40, y1: 100 };
		const [g, h, b] = [glowing, half, bloomed].map((f) => seenIn(f, W, above));
		const said = [
			`the wall over the sign, x ${above.x0}-${above.x1}, y ${above.y0}-${above.y1}: luminance ${g.luminance.toFixed(3)} with the glow, ${h.luminance.toFixed(3)} at NeonBloom 0.5, ${b.luminance.toFixed(3)} at 1; chroma ${g.chroma.toFixed(1)}, ${h.chroma.toFixed(1)}, ${b.chroma.toFixed(1)}; colour ${g.colour}, ${h.colour}, ${b.colour}`,
			`the wall away from it: moved ${moved(glowing, bloomed, W, away).toFixed(5)}`,
		].join("\n");
		if (OUT) writeFileSync(path.join(OUT, "test-bloom.txt"), said);
		// Pigment, not light: the paper round the sign is darker, and more
		// coloured the more of the glow is painted.
		expect(b.luminance, said).toBeLessThan(g.luminance - 0.02);
		expect(h.luminance, said).toBeLessThan(g.luminance - 0.02);
		expect(h.chroma, said).toBeGreaterThan(g.chroma + 8);
		expect(b.chroma, said).toBeGreaterThan(h.chroma + 8);
		// Far from any glow nothing is painted.
		expect(differing(glowing, bloomed, W, { inside: away }), said).toBe(0);
		await v.close();
	}, 240_000);
});

// -- Pages to look at, and their cost ------------------------------------------

/** A place's meshes for the view, from what a station carries. */
async function station(id: string) {
	const found = STATIONS.find((s) => s.id === id);
	if (!found) throw new Error(`no station ${id}`);
	const made = await found.variants[0].place();
	const carried = made.provided?.meshes;
	const meshes = new Map<number, MeshGeometry>();
	(made.meshes ?? []).forEach((use, slot) => {
		const mesh = use.made ? null : (carried?.get(use.asset) ?? null);
		if (use.made) meshes.set(slot, madeGeometry(use.made));
		else if (mesh) meshes.set(slot, meshGeometry(mesh, use));
	});
	return { scene: made as PlaceScene, lighting: made.lighting, meshes, pose: found.pose };
}

describe.skipIf(!OUT || !found)("SketchbookEffect's materials and paper, to look at", () => {
	withDawn();
	const PW = 1920;
	const PH = 1080;
	const written: { file: string; shows: string; settings: string }[] = [];
	const times: string[] = [];
	let adapterName = "";

	beforeAll(() => {
		vi.stubGlobal("fetch", async (url: string) => new Response(readFileSync(fileURLToPath(url))));
		const info = (found?.adapter as unknown as { info?: Record<string, string> })?.info;
		adapterName = [info?.vendor, info?.device, info?.architecture, info?.description]
			.filter(Boolean)
			.join(", ");
	});
	afterAll(() => {
		vi.unstubAllGlobals();
		if (!OUT || written.length === 0) return;
		writeFileSync(
			path.join(OUT, "README.md"),
			[
				"# SketchbookEffect: materials, what is left alone, the paper's age, and Neon's bloom",
				"",
				`Drawn by the view itself on Dawn (${adapterName}) at ${PW}×${PH}, Level 21, by`,
				"`tests/sketchbookmaterials.test.ts`. Without a Roblox sign-in the frames carry no material textures.",
				"The `test-*` images and `.txt` files are the suite's own frames at 960×640, with what it measured of them.",
				"",
				"| Image | What it shows | Settings beside the defaults |",
				"|---|---|---|",
				...written.map((w) => `| \`${w.file}\` | ${w.shows} | ${w.settings} |`),
				...(times.length > 0
					? [
							"",
							"## GPU time a pass",
							"",
							`Desktop only: ${adapterName}, on Dawn, by timestamp queries, the median of 60 frames at ${PW}×${PH},`,
							"the page's own passes over a frame the view drew. The slots' pass is the view's and is not in these.",
							"",
							"| Page | Edges | Wash across | Wash down | Page | All |",
							"|---|---|---|---|---|---|",
							...times,
						]
					: []),
				"",
			].join("\n"),
		);
	});

	const save = (name: string, rgba: Uint8Array, shows: string, settings: unknown = {}) => {
		savePng(OUT as string, name, rgba, PW, PH);
		written.push({ file: `${name}.png`, shows, settings: JSON.stringify(settings) });
	};

	it("draws the materials station with a material its own way, and one kept", {
		timeout: 1_200_000,
	}, async () => {
		const { scene, lighting, meshes, pose } = await station("materials");
		// Nearer than the station's own pose: a block is some sixty pixels across.
		const camera: Camera = {
			eye: [15, 24, 52],
			at: [15, 22, 0],
			near: 0.5,
			far: 20000,
			fovY: FOV_Y,
		};
		expect(pose).toBeDefined();
		const v = await viewOf(scene, PW, PH, { camera, meshes });
		const of = (effect: Partial<SketchbookEffectSettings>) =>
			v.drawn(litFor(withEffect(lighting, { edgeFade: 0.3, ...effect }), v.features, true));
		save("materials-plain", await v.drawn(litFor(lighting, v.features, true)), "The frame");
		save("materials-page", await of({}), "The page, at the defaults");
		const woodcut = { Metal: { hatchStyle: "Woodcut" as const } };
		save(
			"materials-metal-woodcut",
			await of({ materials: woodcut }),
			"Metal hatched Woodcut, the rest Crosshatch",
			{ materials: woodcut },
		);
		const several = {
			Metal: { hatchStyle: "Woodcut" as const, lineColor: [0.1, 0.15, 0.4] as const },
			DiamondPlate: { hatchStyle: "Halftone" as const },
			Foil: { hatchStyle: "Stipple" as const },
			CorrodedMetal: { hatchStyle: "Scribble" as const, shadingStyle: "InkWash" as const },
			Grass: { shadingStyle: "Pastel" as const },
			Sand: { shadingStyle: "Pencil" as const },
			Fabric: { shadingStyle: "Marker" as const },
			Brick: { shadingStyle: "Gouache" as const, hatchStyle: "None" as const },
			Ice: { wash: 1 },
		};
		save(
			"materials-several",
			await of({ materials: several }),
			"Several materials each its own way: Metal in blue ink and Woodcut, DiamondPlate in Halftone, Foil in Stipple, CorrodedMetal in InkWash and Scribble, Grass in Pastel, Sand in Pencil, Fabric in Marker, Brick in Gouache with no hatching, Ice washed heavily",
			{ materials: several },
		);
		const kept = { Metal: { keep: true }, Brick: { keep: true }, Ice: { keep: true } };
		save(
			"materials-keep",
			await of({ materials: kept }),
			"Metal, Brick and Ice kept as the place draws them",
			{ materials: kept },
		);
		await v.close();
	});

	it("draws a tagged part, the paper's ages and its fold, and the bloom", {
		timeout: 1_200_000,
	}, async () => {
		const blocks = [FLOOR, RED, DARK, WALL];
		const tagged = place(blocks, [RED.id]);
		const t = await viewOf(tagged.place, PW, PH);
		save(
			"ignore-tagged",
			await t.drawn(litFor(withEffect(tagged.lighting, { edgeFade: 0.3 }), t.features, true)),
			"The red block tagged SketchbookIgnore: drawn as the place draws it, on the page",
		);
		await t.close();

		const { scene, lighting } = example();
		const camera: Camera = { eye: [26, 14, 30], at: [0, 4, 0], near: 0.5, far: 20000, fovY: FOV_Y };
		const e = await viewOf(scene, PW, PH, { camera });
		const aged = (effect: Partial<SketchbookEffectSettings>) =>
			e.drawn(litFor(withEffect(lighting, { edgeFade: 0.3, ...effect }), e.features, true));
		for (const age of [0, 0.5, 1])
			save(`example-age-${age * 100}`, await aged({ age }), `The example on paper of Age ${age}`, {
				age,
			});
		save("example-fold", await aged({ fold: true }), "A new sheet, folded", { fold: true });
		save("example-age-100-fold", await aged({ age: 1, fold: true }), "Age 1, folded", {
			age: 1,
			fold: true,
		});
		save(
			"example-age-100-fold-toned",
			await aged({ age: 1, fold: true, paperType: "Toned", shadingStyle: "Pastel" }),
			"Age 1, folded, pastel on Toned paper",
			{ age: 1, fold: true, paperType: "Toned", shadingStyle: "Pastel" },
		);
		await e.close();

		// Neon: three signs and a lamp before a wall, on a dark floor.
		const neon: Block[] = [
			{ ...FLOOR, colour: 0xff4a4038 },
			{ ...WALL, colour: 0xff8a8078, at: [0, 15, -30] },
			{ ...SIGN, id: 7010, size: [8, 2, 0.6], at: [-9, 9, -28.6], colour: 0xff4040ff },
			{ ...SIGN, id: 7011, size: [8, 2, 0.6], at: [2, 6, -28.6], colour: 0xffffe040 },
			{ ...SIGN, id: 7012, size: [2, 8, 0.6], at: [12, 8, -28.6], colour: 0xff40ff60 },
			{ ...SIGN, id: 7013, size: [1.5, 1.5, 1.5], at: [-3, 7, -12], colour: 0xff30c8ff },
			{ ...DARK, id: 7014, size: [0.5, 6.5, 0.5], at: [-3, 3.25, -12], material: "Metal" },
			{ ...RED, id: 7015, at: [6, 3, -14], colour: 0xff8090a0, material: "Concrete" },
		];
		const lit = place(neon);
		const n = await viewOf(lit.place, PW, PH);
		save("neon-plain", await n.drawn(litFor(lit.lighting, n.features, true)), "The frame");
		for (const neonBloom of [0, 0.5, 1])
			save(
				`neon-bloom-${neonBloom * 100}`,
				await n.drawn(
					litFor(withEffect(lit.lighting, { edgeFade: 0.3, neonBloom }), n.features, true),
				),
				neonBloom === 0
					? "Neon on the page with its glow as the frame has it"
					: `NeonBloom ${neonBloom}: the glow painted into the paper`,
				{ neonBloom },
			);
		save(
			"neon-bloom-100-coldpress",
			await n.drawn(
				litFor(
					withEffect(lit.lighting, {
						edgeFade: 0.3,
						neonBloom: 1,
						paperType: "ColdPress",
						age: 0.4,
					}),
					n.features,
					true,
				),
			),
			"NeonBloom 1 on ColdPress paper of Age 0.4",
			{ neonBloom: 1, paperType: "ColdPress", age: 0.4 },
		);

		// The cost: the page's own passes over this frame, with the view's slots and glow.
		const everything = withEffect(lit.lighting, {
			neonBloom: 1,
			materials: { Concrete: { hatchStyle: "Woodcut" }, Metal: { keep: true } },
		});
		await n.drawn(litFor(everything, n.features, true));
		const { device } = n.inner;
		const sized = n.inner.sketchSized;
		if (!device.features.has("timestamp-query") || !sized || !n.inner.depth || !n.inner.frameVp) {
			await n.close();
			return;
		}
		const { SketchbookPasses } = await import(
			"../src/extensions/placeEditor/app/viewport/sketchbook.js"
		);
		const passes = new SketchbookPasses(device, "rgba8unorm");
		const target = device.createTexture({ size: [PW, PH], format: "rgba8unorm", usage: 0x10 });
		const names = ["edges", "washAcross", "washDown", "page"] as const;
		const queries = device.createQuerySet({ type: "timestamp", count: names.length * 2 });
		const resolved = device.createBuffer({ size: names.length * 16, usage: 0x200 | 0x04 });
		const back = device.createBuffer({ size: names.length * 16, usage: 0x08 | 0x01 });
		const stamp: SketchbookStamp = (pass) => {
			const at = (names as readonly string[]).indexOf(pass);
			return at < 0
				? undefined
				: { querySet: queries, beginningOfPassWriteIndex: at * 2, endOfPassWriteIndex: at * 2 + 1 };
		};
		const from = {
			colour: sized.frame.createView(),
			depth: n.inner.depth.createView({ aspect: "depth-only" }),
		};
		const about = {
			viewProjection: n.inner.frameVp.slice(),
			eye: CAMERA.eye,
			sun: lit.lighting.sun,
			width: PW,
			height: PH,
		};
		const slots = sized.slotsFlat?.createView() ?? null;
		const glow = n.inner.glow
			? {
					narrow: n.inner.glow.a.createView(),
					wide: n.inner.glow.c.createView(),
					gain: n.inner.shape.gain,
					rect: [0, 0, PW, PH] as const,
				}
			: null;
		const full = sketchbookSettings(everything.post.sketchbook);
		const configs: [string, SketchbookSettings, SketchbookExtras | null][] = [
			["the defaults", SKETCHBOOK_DEFAULTS, null],
			["Age 1", { ...SKETCHBOOK_DEFAULTS, age: 1 }, null],
			["Age 1, folded", { ...SKETCHBOOK_DEFAULTS, age: 1, fold: true }, null],
			["a material its own way and one kept (slots read)", { ...full, neonBloom: 0 }, { slots }],
			["NeonBloom 1 (the glow read)", { ...SKETCHBOOK_DEFAULTS, neonBloom: 1 }, { glow }],
			[
				"all of them: slots, NeonBloom 1, Age 1, folded",
				{ ...full, age: 1, fold: true },
				{ slots, glow },
			],
		];
		for (const [label, settings, extras] of configs) {
			const samples: number[][] = names.map(() => []);
			for (let i = 0; i < 80; i++) {
				const encoder = device.createCommandEncoder();
				passes.draw(encoder, from, target.createView(), settings, about, null, stamp, extras);
				encoder.resolveQuerySet(queries, 0, names.length * 2, resolved, 0);
				encoder.copyBufferToBuffer(resolved, 0, back, 0, names.length * 16);
				device.queue.submit([encoder.finish()]);
				await back.mapAsync(0x01);
				const stamps = new BigInt64Array(back.getMappedRange().slice(0));
				back.unmap();
				// The first frames compile and warm: left out.
				if (i < 20) continue;
				names.forEach((_, k) => samples[k].push(Number(stamps[k * 2 + 1] - stamps[k * 2]) / 1e6));
			}
			const ms = samples.map((xs) => [...xs].sort((a, b) => a - b)[xs.length >> 1]);
			times.push(
				`| ${label} | ${ms.map((v) => v.toFixed(3)).join(" | ")} | ${ms.reduce((a, b) => a + b, 0).toFixed(3)} ms |`,
			);
		}
		passes.destroy();
		await n.close();
	});
});
