/**
 * SketchbookEffect's line settings and the per-part styles (1.1.0-rc.2):
 * SketchbookStyle, a Part's or a Model's own settings for the page, and
 * SketchbookMaterialProperties, which holds the same set for a material.
 *
 * The classes (one set on both, its headings, its Keep read from the switch
 * it was); each drawn part's overrides as the scene holds them
 * (`sketchStyles`, scene.ts), kept between edits (sceneKeep.ts), patched and
 * sent (sceneDiff.ts, routes.ts); why a style is not used (roswaalDrawn.ts)
 * and what Properties says of it; Add Instance…, its icon, and the analysis.
 */

import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { setEffectsView } from "../src/app/effectsView.js";
import { type RoswaalPlace, RoswaalSettings } from "../src/app/PlaceBrowser.jsx";
import { RoswaalIcon } from "../src/app/roswaalObjectsOn.jsx";
import { argumentProblems } from "../src/core/luau/argumentTypes.js";
import { roswaalClassMessage } from "../src/core/luau/roswaalClasses.js";
import {
	attributeEdit,
	attributeEntries,
	encodeAttributes,
	encodeTags,
	tagsOf,
} from "../src/core/rbx/attributes.js";
import type { PlaceInstanceInfo, PlaceOutline } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import {
	drawnInstead,
	notDrawnText,
	objectNotDrawn,
	styleNotUsed,
	usedStyle,
} from "../src/core/rbx/roswaalDrawn.js";
import {
	newRoswaalObject,
	type RoswaalSection,
	roswaalClassesFor,
	roswaalSection,
	settingGroups,
	settingWrite,
	standInsFor,
	unmetConditions,
	withEverySetting,
} from "../src/core/rbx/roswaalEdit.js";
import {
	CLOUD_STYLE_HOSTS,
	overriddenSettings,
	ROSWAAL_CLASS_ATTRIBUTE,
	ROSWAAL_CLASSES,
	ROSWAAL_TAG,
	type RoswaalSetting,
	type RoswaalValue,
	roswaalObject,
	STYLE_HOSTS,
} from "../src/core/rbx/roswaalObjects.js";
import {
	buildPlaceScene,
	PARTS,
	type PlaceScene,
	SKETCHBOOK_IGNORE_TAG,
	sketchbookStyled,
} from "../src/extensions/placeEditor/core/scene.js";
import { applyScenePatch, diffScene } from "../src/extensions/placeEditor/core/sceneDiff.js";
import { KeptScene, sceneDifference } from "../src/extensions/placeEditor/core/sceneKeep.js";
import { ApiSession } from "../src/server/routes.js";
import { buildPlace, service } from "./rbxfixture.js";

const STYLE = ROSWAAL_CLASSES.SketchbookStyle;
const SMP = ROSWAAL_CLASSES.SketchbookMaterialProperties;
const EFFECT = ROSWAAL_CLASSES.SketchbookEffect;
const setting = (known: typeof STYLE, name: string) =>
	known.settings.find((s) => s.name === name) as RoswaalSetting;

// -- Attributes and instances, in memory --------------------------------------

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

let refs = 0;
function inst(
	className: string,
	name: string,
	children: RbxInstance[] = [],
	props: Record<string, unknown> = {},
): RbxInstance {
	const made = {
		className,
		name,
		ref: refs++,
		props: new Map(Object.entries(props).map(([k, value]) => [k, { type: "x", value }])),
		children,
		parent: null,
	} as unknown as RbxInstance;
	for (const child of children) (child as { parent: RbxInstance | null }).parent = made;
	return made;
}

/** The attributes a Roswaal object of `roswaalClass` holds, `attrs` among them. */
const attributes = (roswaalClass: string, attrs: Record<string, Attribute>) =>
	encodeAttributes(
		Object.entries({ [ROSWAAL_CLASS_ATTRIBUTE]: text(roswaalClass), ...attrs }).map(
			([name, v]) => ({ name, ...v }),
		),
	);

function roswaal(roswaalClass: string, attrs: Record<string, Attribute> = {}, name = roswaalClass) {
	return inst("Folder", name, [], {
		Tags: encodeTags([ROSWAAL_TAG]),
		AttributesSerialize: attributes(roswaalClass, attrs),
	});
}
const style = (attrs: Record<string, Attribute> = {}, name?: string) =>
	roswaal("SketchbookStyle", attrs, name);

/** `to`'s attributes as `attrs` say, as a write sets them. */
function reattribute(to: RbxInstance, roswaalClass: string, attrs: Record<string, Attribute>) {
	to.props.set("AttributesSerialize", { type: "String", value: attributes(roswaalClass, attrs) });
}
const tag = (to: RbxInstance, tags: string[]) => {
	to.props.set("Tags", { type: "String", value: encodeTags(tags) });
};
const adopt = (parent: RbxInstance, child: RbxInstance) => {
	const was = child.parent;
	if (was) was.children.splice(was.children.indexOf(child), 1);
	parent.children.push(child);
	(child as { parent: RbxInstance | null }).parent = parent;
};

/**
 * Each instance under `root` its id, as an outline numbers them: Workspace
 * first, then depth first. Reversed with `backwards`, so that rows are found
 * in another order than they are numbered.
 */
function numbered(root: RbxInstance, backwards = false): (i: RbxInstance) => number | undefined {
	const order: RbxInstance[] = [];
	const visit = (at: RbxInstance) => {
		order.push(at);
		for (const child of at.children) visit(child);
	};
	visit(root);
	const ids = new Map(order.map((at, k) => [at, backwards ? order.length - 1 - k : k]));
	return (i) => ids.get(i);
}

/** What `sketchStyles` says of each part, by its name: its set, or nothing. */
function setsByName(
	scene: PlaceScene,
	idOf: (i: RbxInstance) => number | undefined,
	all: RbxInstance[],
) {
	const styles = scene.sketchStyles;
	const out: Record<string, Record<string, RoswaalValue>> = {};
	if (!styles) return out;
	for (const at of all) {
		const id = idOf(at);
		for (let k = 0; k < styles.rows.length; k += 2)
			if (styles.rows[k] === id) out[at.name] = styles.sets[styles.rows[k + 1]];
	}
	return out;
}

function everything(root: RbxInstance): RbxInstance[] {
	return [root, ...root.children.flatMap(everything)];
}

// -- The classes ---------------------------------------------------------------

describe("the classes", () => {
	it("gives SketchbookEffect six line settings, under Lines, the page as it was at their defaults", () => {
		const lines = EFFECT.categories?.find((c) => c.name === "Lines")?.settings;
		expect(lines?.slice(-6)).toEqual([
			"LineExtent",
			"LineFade",
			"LineFadeLength",
			"LineOvershoot",
			"LinePressure",
			"BrushTexture",
		]);
		expect(setting(EFFECT, "LineExtent")).toMatchObject({
			kind: "number",
			min: 0.05,
			max: 1,
			default: 1,
		});
		expect(setting(EFFECT, "LineFade")).toMatchObject({
			kind: "enum",
			items: ["None", "Ends", "Centre"],
			default: "None",
		});
		expect(setting(EFFECT, "LineFadeLength")).toMatchObject({ min: 0, max: 1, default: 0.15 });
		expect(setting(EFFECT, "LineOvershoot")).toMatchObject({
			min: 0,
			max: 24,
			unit: "px",
			default: 0,
		});
		expect(setting(EFFECT, "LinePressure")).toMatchObject({
			items: ["Even", "Taper", "Swell"],
			default: "Even",
		});
		expect(setting(EFFECT, "BrushTexture")).toMatchObject({
			items: ["Smooth", "Dry", "Wet"],
			default: "Smooth",
		});
		expect(setting(EFFECT, "BrushTexture").appliesWhen).toContainEqual({
			setting: "LineStyle",
			is: ["Brush"],
		});
		expect(setting(EFFECT, "LineFadeLength").appliesWhen).toContainEqual({
			setting: "LineFade",
			isNot: ["None"],
		});
	});

	it("makes SketchbookStyle the settings of a part or a Model in Workspace, with its own icons", () => {
		expect(STYLE.offeredUnder).toEqual([...STYLE_HOSTS, ...CLOUD_STYLE_HOSTS]);
		expect(STYLE.appliesInside).toEqual([...STYLE_HOSTS, ...CLOUD_STYLE_HOSTS]);
		for (const drawn of [...PARTS, "UnionOperation", "IntersectOperation", "Model"])
			expect(STYLE_HOSTS).toContain(drawn);
		expect(STYLE.appliesWithin).toBe("Workspace");
		expect(STYLE.appliesUnder).toBeUndefined();
		expect(STYLE.needsEffect).toBe("SketchbookEffect");
		expect(STYLE.icon).toBe("style");
		expect(STYLE.explorerIcon).toBe("rbxassetid://118337787755587");
		expect(STYLE.settings[0].name).toBe("Enabled");
	});

	it("lists every setting of both per-part classes once, under the effect's headings", () => {
		for (const known of [STYLE, SMP]) {
			const groups = settingGroups(known);
			expect(groups.map((g) => g.category)).toEqual([
				...["Effect", "Lines", "Hatching", "Colour", "Depth", "Motion"],
			]);
			const names = groups.flatMap((g) => g.settings.map((s) => s.name));
			expect([...names].sort()).toEqual(known.settings.map((s) => s.name).sort());
			expect(new Set(names).size).toBe(names.length);
			for (const group of groups)
				expect(EFFECT.categories?.map((c) => c.name)).toContain(group.category);
		}
	});

	it("holds one set on both, the same names, kinds, items, ranges and conditions", () => {
		// A style is clouds' too: what it is a part's alone in, and the width of a
		// cloud's outline, are its own (tests/cloudstyles.test.ts).
		const width = ["OverrideLineWidth", "LineWidth"];
		const shape = ({ description: _d, appliesTo: _o, ...rest }: RoswaalSetting) => {
			const { was: _w, ...kept } = rest as RoswaalSetting & { was?: unknown };
			return kept;
		};
		const own = SMP.settings.filter((s) => s.name !== "Material").map(shape);
		expect(STYLE.settings.filter((s) => !width.includes(s.name)).map(shape)).toEqual(own);
		expect(SMP.settings.some((s) => s.appliesTo || width.includes(s.name))).toBe(false);
		expect(STYLE.settings.map((s) => s.name)).toEqual([
			"Enabled",
			"Keep",
			"LineStyle",
			"OverrideLineWidth",
			"LineWidth",
			"OverrideLineColor",
			"LineColor",
			"OverrideLineExtent",
			"LineExtent",
			"LineFade",
			"OverrideLineFadeLength",
			"LineFadeLength",
			"OverrideLineOvershoot",
			"LineOvershoot",
			"LinePressure",
			"BrushTexture",
			"HatchStyle",
			"ShadingStyle",
			"OverrideWash",
			"Wash",
			"OverrideIntensity",
			"Intensity",
			"LineInk",
			"OverrideLineDetail",
			"LineDetail",
			"OverrideOutlinesTransparency",
			"OutlinesTransparency",
			"HatchBy",
			"OverrideSpotBlacks",
			"SpotBlacks",
			"OverrideSpotColor",
			"SpotColor",
			"OverrideShadingTransparency",
			"ShadingTransparency",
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
		for (const s of STYLE.settings) {
			const effect = EFFECT.settings.find((e) => e.name === s.name);
			// An enum is Inherit and the effect's own; a number the effect's range.
			if (s.kind === "enum" && s.name !== "Keep") {
				expect(s.default).toBe("Inherit");
				expect(s.items).toEqual([
					"Inherit",
					...(effect as { items: readonly string[] }).items,
					...(s.name === "LineStyle" ? ["None"] : []),
				]);
			}
			if (s.kind === "number" || s.kind === "color") {
				expect(effect, s.name).toBeDefined();
				const { name: _n, description: _d, appliesWhen: _a, ...range } = effect as RoswaalSetting;
				const { name: _m, description: _e, appliesWhen: _b, appliesTo: _o, ...mine } = s;
				expect(mine).toEqual(range);
				expect(STYLE.settings.find((o) => o.name === `Override${s.name}`)).toMatchObject({
					kind: "bool",
					default: false,
				});
				expect(s.appliesWhen).toContainEqual({ setting: `Override${s.name}`, on: true });
			}
			// Keep leaves every other setting doing nothing.
			if (s.name !== "Enabled" && s.name !== "Keep")
				expect(s.appliesWhen).toContainEqual({ setting: "Keep", isNot: ["Keep"] });
		}
		// Nothing of its own until it is said: a new one changes no page.
		const values = Object.fromEntries(STYLE.settings.map((s) => [s.name, s.default]));
		expect(overriddenSettings(STYLE, values)).toEqual({});
	});

	it("says only what is overridden, a number and a colour under its own name", () => {
		const values = {
			...Object.fromEntries(STYLE.settings.map((s) => [s.name, s.default])),
			Keep: "Paint",
			LineFade: "Centre",
			OverrideLineExtent: true,
			LineExtent: 0.4,
			LineColor: [255, 0, 0],
			Wash: 0.1,
			OverrideLineColor: false,
		};
		expect(overriddenSettings(STYLE, values)).toEqual({
			Keep: "Paint",
			LineExtent: 0.4,
			LineFade: "Centre",
		});
	});
});

describe("SketchbookMaterialProperties' Keep, a switch before", () => {
	const read = (attrs: Record<string, Attribute>) =>
		roswaalObject(roswaal("SketchbookMaterialProperties", attrs))?.values.Keep;

	it("reads as it was: on is Keep, off is Inherit, and an item as itself", () => {
		expect(read({})).toBe("Inherit");
		expect(read({ Keep: bool(true) })).toBe("Keep");
		expect(read({ Keep: bool(false) })).toBe("Inherit");
		expect(read({ Keep: text("Paint") })).toBe("Paint");
		expect(read({ Keep: text("Keep") })).toBe("Keep");
		expect(read({ Keep: text("Sometimes") })).toBe("Inherit");
	});

	it("is written as the item it read as, in its place, the next time the object is written", () => {
		const made = roswaal("SketchbookMaterialProperties", {
			Material: text("Glass"),
			Keep: bool(true),
		});
		const blob = made.props.get("AttributesSerialize")?.value as Uint8Array;
		const entries = attributeEntries(blob) ?? [];
		const whole = withEverySetting(made, entries);
		const keep = whole.find((e) => e.name === "Keep");
		expect(attributeEdit(keep!)).toMatchObject({ kind: "string", value: "Keep" });
		// Where it was: after the class and the material.
		expect(whole.map((e) => e.name).slice(0, 3)).toEqual([
			ROSWAAL_CLASS_ATTRIBUTE,
			"Material",
			"Keep",
		]);
		// Off, as it was, is Inherit, written so.
		const off = roswaal("SketchbookMaterialProperties", { Keep: bool(false) });
		const offEntries = attributeEntries(off.props.get("AttributesSerialize")?.value as Uint8Array)!;
		expect(
			attributeEdit(withEverySetting(off, offEntries).find((e) => e.name === "Keep")!),
		).toMatchObject({ value: "Inherit" });
		// What Properties shows of one still a switch.
		const section = roswaalSection({
			className: "Folder",
			properties: [
				{ name: ROSWAAL_TAG, type: "Tag", value: "", category: "Tags" },
				...entries.flatMap((e) => {
					const edit = attributeEdit(e);
					return edit ? [{ name: e.name, type: "x", value: "", category: "Attributes", edit }] : [];
				}),
			],
		} as unknown as PlaceInstanceInfo);
		expect(section?.fields.find((f) => f.setting.name === "Keep")?.value).toBe("Keep");
	});

	it("leaves an old material's settings used while not kept, as off did", () => {
		const values = roswaalObject(
			roswaal("SketchbookMaterialProperties", { Keep: bool(false) }),
		)!.values;
		expect(unmetConditions(setting(SMP, "HatchStyle"), values)).toEqual([]);
		const kept = roswaalObject(
			roswaal("SketchbookMaterialProperties", { Keep: bool(true) }),
		)!.values;
		expect(unmetConditions(setting(SMP, "HatchStyle"), kept)).toEqual([
			{ setting: "Keep", isNot: ["Keep"] },
		]);
	});
});

// -- The scene -----------------------------------------------------------------

/**
 * Workspace
 *   HouseA (Model, its style: LineExtent 0.7, LineFade Ends)
 *     Wall (Part, its style: LineStyle Brush, LineFade Centre)
 *     Door (Part)
 *     Shed (Model, tagged SketchbookIgnore)
 *       Roof (WedgePart, its style: Keep Paint)
 *       Floor (Part)
 *     Window (Part, LineColor overridden: 255, 0, 0)
 *   Sign (Folder, tagged)
 *     Board (Part)
 *   Loose (Part)
 *   Twice (Part, two styles: the first off, then LineFade Ends, then LineFade Centre)
 *   Union (UnionOperation, its style: HatchStyle Stipple)
 *   Stray (Folder, a style in it that is in no part)
 */
function town() {
	const houseStyle = style({
		OverrideLineExtent: bool(true),
		LineExtent: double(0.7),
		LineFade: text("Ends"),
	});
	const wallStyle = style({ LineStyle: text("Brush"), LineFade: text("Centre") });
	const roofStyle = style({ Keep: text("Paint") });
	const shed = inst("Model", "Shed", [
		inst("WedgePart", "Roof", [roofStyle]),
		inst("Part", "Floor"),
	]);
	tag(shed, [SKETCHBOOK_IGNORE_TAG]);
	const sign = inst("Folder", "Sign", [inst("Part", "Board")]);
	tag(sign, ["Other", SKETCHBOOK_IGNORE_TAG]);
	const house = inst("Model", "HouseA", [
		houseStyle,
		inst("Part", "Wall", [wallStyle]),
		inst("Part", "Door"),
		shed,
		inst("Part", "Window", [
			style({ OverrideLineColor: bool(true), LineColor: color3(255, 0, 0) }),
		]),
	]);
	const twice = inst("Part", "Twice", [
		style({ Enabled: bool(false), LineFade: text("None") }, "Off"),
		style({ LineFade: text("Ends") }, "First"),
		style({ LineFade: text("Centre") }, "Second"),
	]);
	const workspace = inst("Workspace", "Workspace", [
		house,
		sign,
		inst("Part", "Loose"),
		twice,
		inst("UnionOperation", "Union", [style({ HatchStyle: text("Stipple") })]),
		inst("Folder", "Stray", [style({ LineFade: text("Ends") })]),
	]);
	return { workspace, house, houseStyle, wallStyle, roofStyle, shed, sign, twice };
}

describe("each part's style, as the scene has it", () => {
	it("is each setting from the nearest level that says it, the tag Keep at its own", () => {
		const { workspace } = town();
		const idOf = numbered(workspace);
		const scene = buildPlaceScene(workspace, idOf);
		expect(setsByName(scene, idOf, everything(workspace))).toEqual({
			Wall: { LineStyle: "Brush", LineExtent: 0.7, LineFade: "Centre" },
			Door: { LineExtent: 0.7, LineFade: "Ends" },
			Roof: { Keep: "Paint", LineExtent: 0.7, LineFade: "Ends" },
			Floor: { Keep: "Keep", LineExtent: 0.7, LineFade: "Ends" },
			Window: { LineColor: [255, 0, 0], LineExtent: 0.7, LineFade: "Ends" },
			Board: { Keep: "Keep" },
			Twice: { LineFade: "Ends" },
			Union: { HatchStyle: "Stipple" },
		});
		// The tag is still the scene's, as before.
		expect(scene.sketchIgnore?.length).toBe(3);
	});

	it("holds each set once, the rows rising whatever order they are met in", () => {
		const { workspace } = town();
		// Two parts alike: one set.
		adopt(workspace, inst("Part", "Alike", [style({ HatchStyle: text("Stipple") })]));
		for (const backwards of [false, true]) {
			const idOf = numbered(workspace, backwards);
			const { styles } = sketchbookStyled(workspace, idOf);
			const rows = styles!.rows.filter((_, k) => k % 2 === 0);
			expect(rows).toEqual([...rows].sort((a, b) => a - b));
			const keys = styles!.sets.map((set) => JSON.stringify(set));
			expect(new Set(keys).size).toBe(keys.length);
			const named = setsByName({ sketchStyles: styles } as PlaceScene, idOf, everything(workspace));
			expect(named.Alike).toBe(named.Union);
			// Every set is used, and written in the class's order.
			expect(new Set(styles!.rows.filter((_, k) => k % 2 === 1)).size).toBe(styles!.sets.length);
			for (const set of styles!.sets) {
				const order = STYLE.settings.map((s) => s.name).filter((n) => Object.hasOwn(set, n));
				expect(Object.keys(set)).toEqual(order);
			}
		}
	});

	it("is left out where no part has any, and counts what it would read", () => {
		const bare = inst("Workspace", "Workspace", [
			inst("Part", "A"),
			inst("Model", "M", [inst("Part", "B")]),
		]);
		expect(sketchbookStyled(bare, numbered(bare))).toEqual({ held: 0 });
		expect("sketchStyles" in buildPlaceScene(bare, numbered(bare))).toBe(false);
		// A style that says nothing of its own: held, and nothing in the scene.
		adopt(bare.children[1], style());
		expect(sketchbookStyled(bare, numbered(bare))).toEqual({ held: 1 });
		expect(sketchbookStyled(undefined, numbered(bare))).toEqual({ held: 0 });
	});

	it("reads the same style Properties says is used", () => {
		const { twice, workspace } = town();
		expect(usedStyle(twice)?.inst.name).toBe("First");
		expect(drawnInstead(twice.children[2])).toEqual(["Workspace", "Twice", "First"]);
		expect(drawnInstead(twice.children[1])).toBeUndefined();
		// Off, and in no part: nothing instead.
		expect(drawnInstead(twice.children[0])).toBeUndefined();
		const stray = workspace.children.find((c) => c.name === "Stray")!;
		expect(drawnInstead(stray.children[0])).toBeUndefined();
	});
});

describe("each part's style, kept between edits", () => {
	const same = (
		kept: KeptScene,
		workspace: RbxInstance,
		idOf: (i: RbxInstance) => number | undefined,
	) => {
		const whole = buildPlaceScene(workspace, idOf);
		expect(sceneDifference(kept.scene, whole)).toBeUndefined();
		expect(kept.scene.sketchStyles).toEqual(whole.sketchStyles);
	};

	it("follows a style's settings, Enabled and the tag, a patch carrying it there and gone", () => {
		const { workspace, houseStyle, shed } = town();
		const idOf = numbered(workspace);
		const kept = KeptScene.of(workspace, idOf);
		same(kept, workspace, idOf);
		const parts = everything(workspace);
		const door = () => setsByName(kept.scene, idOf, parts).Door;

		const first = kept.scene;
		reattribute(houseStyle, "SketchbookStyle", {
			OverrideLineExtent: bool(true),
			LineExtent: double(0.5),
		});
		const changed = kept.edited([houseStyle]);
		same(kept, workspace, idOf);
		expect(door()).toEqual({ LineExtent: 0.5 });
		expect(changed?.changed).toEqual([]);
		expect(changed?.fields.sketchStyles).toEqual(kept.scene.sketchStyles);
		expect(applyScenePatch(first, changed!).sketchStyles).toEqual(kept.scene.sketchStyles);
		expect(changed).toEqual(diffScene(first, kept.scene));

		// Another part set: found again, and the same.
		const other = kept.edited([parts.find((p) => p.name === "Loose")!]);
		expect(other && "sketchStyles" in other.fields).toBe(false);

		// The Model's style off: what was its is gone, the Part's own kept.
		reattribute(houseStyle, "SketchbookStyle", { Enabled: bool(false), LineFade: text("Ends") });
		kept.edited([houseStyle]);
		same(kept, workspace, idOf);
		expect(door()).toBeUndefined();
		expect(setsByName(kept.scene, idOf, parts).Wall).toEqual({
			LineStyle: "Brush",
			LineFade: "Centre",
		});

		// The tag taken off the shed: its floor is no one's.
		tag(shed, []);
		kept.edited([shed]);
		same(kept, workspace, idOf);
		expect(setsByName(kept.scene, idOf, parts).Floor).toBeUndefined();
		expect(setsByName(kept.scene, idOf, parts).Roof).toEqual({ Keep: "Paint" });
	});

	it("is gone from a patch as null on the wire, and from the scene with it", () => {
		const bare = inst("Workspace", "Workspace", [
			inst("Part", "A", [style({ LineFade: text("Ends") })]),
		]);
		const idOf = numbered(bare);
		const kept = KeptScene.of(bare, idOf);
		expect(kept.scene.sketchStyles?.sets).toEqual([{ LineFade: "Ends" }]);
		const one = bare.children[0].children[0];
		reattribute(one, "SketchbookStyle", { LineFade: text("Inherit") });
		const cleared = kept.edited([one]);
		expect(cleared && "sketchStyles" in cleared.fields).toBe(true);
		expect(kept.scene.sketchStyles).toBeUndefined();
		const wire = { ...cleared!, fields: { ...cleared!.fields, sketchStyles: null as never } };
		expect("sketchStyles" in applyScenePatch(kept.scene, wire)).toBe(false);
		// And in a place with none, a part's change looks for nothing.
		const plain = inst("Workspace", "Workspace", [inst("Part", "B")]);
		const nothing = KeptScene.of(plain, numbered(plain));
		const patch = nothing.edited([plain.children[0]]);
		expect(patch === undefined || !("sketchStyles" in patch.fields)).toBe(true);
	});

	it("is found again when a style is added or deleted, and a part moves out of a styled Model", () => {
		const { workspace, house, houseStyle } = town();
		let idOf = numbered(workspace);
		let kept = KeptScene.of(workspace, idOf);
		// Deleted: the Model's style.
		house.children.splice(house.children.indexOf(houseStyle), 1);
		idOf = numbered(workspace);
		kept = KeptScene.after(kept, workspace, idOf, houseStyle.ref);
		same(kept, workspace, idOf);
		expect(setsByName(kept.scene, idOf, everything(workspace)).Door).toBeUndefined();
		// Added back.
		adopt(house, houseStyle);
		idOf = numbered(workspace);
		kept = KeptScene.after(kept, workspace, idOf);
		same(kept, workspace, idOf);
		expect(setsByName(kept.scene, idOf, everything(workspace)).Door).toEqual({
			LineExtent: 0.7,
			LineFade: "Ends",
		});
		// A part moved out: built whole, as a move is.
		const door = house.children.find((c) => c.name === "Door")!;
		adopt(workspace, door);
		idOf = numbered(workspace);
		kept = KeptScene.of(workspace, idOf);
		same(kept, workspace, idOf);
		expect(setsByName(kept.scene, idOf, everything(workspace)).Door).toBeUndefined();
	});
});

// -- Why a style is not used ----------------------------------------------------

describe("why a style is not used", () => {
	const on = { roswaalObjects: true, sketchbookEffect: true };
	const values = Object.fromEntries(STYLE.settings.map((s) => [s.name, s.default]));
	const here = { values, parentClass: "Model", within: "Workspace", effectNotDrawn: null };
	const said = (reason: ReturnType<typeof styleNotUsed>) =>
		reason ? notDrawnText("SketchbookStyle", reason) : null;

	it("is nothing in a part or a Model in Workspace, with the effect drawn", () => {
		for (const parentClass of STYLE_HOSTS)
			expect(styleNotUsed("SketchbookStyle", on, { ...here, parentClass })).toBeNull();
		// Nothing known of the effect says nothing.
		expect(styleNotUsed("SketchbookStyle", on, { values, parentClass: "Part" })).toBeNull();
		expect(styleNotUsed("SketchbookMaterialProperties", on, here)).toBeNull();
	});

	it("is the first reason found, in the order to act on them", () => {
		const worst = {
			values: { ...values, Enabled: false },
			parentClass: "Folder",
			within: "ReplicatedStorage",
			drawnInstead: ["Workspace", "Model", "SketchbookStyle"],
			effectNotDrawn: "none" as const,
		};
		expect(said(styleNotUsed("SketchbookStyle", { ...on, roswaalObjects: false }, worst))).toBe(
			"Not used: Roswaal objects is off in Settings.",
		);
		expect(said(styleNotUsed("SketchbookStyle", { ...on, sketchbookEffect: false }, worst))).toBe(
			"Not used: Sketchbook effect is off in Settings.",
		);
		expect(said(styleNotUsed("SketchbookStyle", on, worst))).toBe("Not used: Enabled is off.");
		const enabled = { ...worst, values };
		expect(said(styleNotUsed("SketchbookStyle", on, enabled))).toBe(
			"Not used outside a Part, Model or clouds.",
		);
		expect(
			said(
				styleNotUsed("SketchbookStyle", on, {
					...enabled,
					parentClass: "Folder",
					parentRoswaal: "SketchbookEffect",
				}),
			),
		).toBe("Not used: the effect's own settings are the default. Move it into a Part or Model.");
		const inside = { ...enabled, parentClass: "Part" };
		expect(said(styleNotUsed("SketchbookStyle", on, inside))).toBe(
			"Not used outside Workspace. Move it into Workspace.",
		);
		const within = { ...inside, within: "Workspace" };
		expect(said(styleNotUsed("SketchbookStyle", on, within))).toBe(
			"Not used: only the first in Model is used (Workspace.Model.SketchbookStyle).",
		);
		const first = { ...within, drawnInstead: undefined };
		expect(said(styleNotUsed("SketchbookStyle", on, first))).toBe(
			"Not used: no SketchbookEffect is drawn. Add one to Lighting.",
		);
		const level = { why: "level" as const, level: 12, auto: true, from: 19 };
		const reason = styleNotUsed("SketchbookStyle", on, { ...first, effectNotDrawn: level });
		expect(reason).toEqual({ why: "effectNotDrawn", effect: "SketchbookEffect", because: level });
		expect(said(reason)).toBe("Not used: its SketchbookEffect is not drawn.");
	});

	it("is asked of the place as Properties knows it, the effect's own reason with it", () => {
		const view = {
			backend: "WebGPU" as const,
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
		const effect = Object.fromEntries(EFFECT.settings.map((s) => [s.name, s.default]));
		const where = { within: "Workspace", parentClass: "", parentInstanceClass: "Model" };
		expect(
			objectNotDrawn("SketchbookStyle", values, on, view, { ...where, effect: { values: effect } }),
		).toBeNull();
		expect(objectNotDrawn("SketchbookStyle", values, on, view, { ...where, effect: null })).toEqual(
			{
				why: "noEffect",
				effect: "SketchbookEffect",
				within: "Lighting",
			},
		);
		expect(
			objectNotDrawn(
				"SketchbookStyle",
				values,
				on,
				{ ...view, level: 10 },
				{
					...where,
					effect: { values: effect },
				},
			),
		).toMatchObject({ why: "effectNotDrawn", because: { why: "level", level: 10 } });
		expect(
			objectNotDrawn("SketchbookStyle", values, on, view, {
				...where,
				effect: { values: { ...effect, Intensity: 0 } },
			}),
		).toMatchObject({ because: { why: "intensity" } });
		// Not known where it is: nothing said of that.
		expect(objectNotDrawn("SketchbookStyle", values, on, null, {})).toBeNull();
	});

	it("lets a style anywhere stand in for the effect's line settings", () => {
		const effect = Object.fromEntries(EFFECT.settings.map((s) => [s.name, s.default]));
		const brush = setting(EFFECT, "BrushTexture");
		expect(unmetConditions(brush, effect, standInsFor(EFFECT, []))).toHaveLength(1);
		expect(unmetConditions(brush, effect, standInsFor(EFFECT, ["SketchbookStyle"]))).toEqual([]);
	});
});

// -- Properties, Add Instance…, the icon and the analysis --------------------------

describe("a SketchbookStyle in Properties", () => {
	const TELLER = {};
	afterEach(() => setEffectsView(TELLER, null));
	const edits = {
		busy: null,
		refused: null,
		shown: null,
		begin: async () => true,
		commit: async () => {},
		setRoswaal: async () => {},
		applyPreset: async () => {},
		resetRoswaal: async () => {},
	};
	const section = (over: Partial<RoswaalSection> = {}): RoswaalSection => ({
		className: "SketchbookStyle",
		known: STYLE,
		fields: STYLE.settings.map((s) => ({ setting: s, value: s.default, stored: true })),
		...over,
	});
	const place: RoswaalPlace = {
		within: "Workspace",
		parent: 1,
		parentInstanceClass: "Model",
		childClasses: [],
	};
	const draw = (at: RoswaalPlace, over: Partial<RoswaalSection> = {}) =>
		renderToStaticMarkup(
			createElement(RoswaalSettings, { section: section(over), edits, place: at }),
		);

	it("says why it is not used, as for the other Roswaal objects", () => {
		const drawn = {
			values: Object.fromEntries(EFFECT.settings.map((s) => [s.name, s.default])),
			path: ["Lighting", "SketchbookEffect"],
		};
		expect(draw(place, { drawnEffect: drawn })).not.toContain("roswaal-not-drawn");
		expect(draw({ ...place, parentInstanceClass: "Folder" }, { drawnEffect: drawn })).toContain(
			"Not used outside a Part, Model or clouds.",
		);
		expect(
			draw(
				{
					...place,
					within: "Lighting",
					parentInstanceClass: "Folder",
					parentClass: "SketchbookEffect",
				},
				{ drawnEffect: drawn },
			),
		).toContain(
			"Not used: the effect&#x27;s own settings are the default. Move it into a Part or Model.",
		);
		expect(draw(place, { drawnEffect: null })).toContain(
			"Not used: no SketchbookEffect is drawn. Add one to Lighting.",
		);
		expect(
			draw(place, { drawnEffect: drawn, drawnInstead: ["Workspace", "House", "SketchbookStyle"] }),
		).toContain("Not used: only the first in House is used (Workspace.House.SketchbookStyle).");
		// Under headings, Effect and Lines open, the rest shut.
		const html = draw(place, { drawnEffect: drawn });
		for (const name of ["Effect", "Lines", "Hatching", "Colour"])
			expect(html).toContain(`<span class="roswaal-category-name">${name}</span>`);
		expect(html.match(/aria-expanded="true"/g)).toHaveLength(3); // the section, Effect and Lines
		expect(html).toContain('<span class="place-prop-name">Keep');
		expect(html).toContain('<span class="place-prop-name">LineExtent');
		expect(html).not.toContain('<span class="place-prop-name">HatchStyle');
	});

	it("wears its own icon, tinted as Workspace's classes are", () => {
		const icon = renderToStaticMarkup(
			createElement(RoswaalIcon, { of: "SketchbookStyle", size: 16 }),
		);
		expect(icon).toContain("roswaal-class-icon");
		expect(icon).toContain('data-purpose="world"');
		expect(icon).toContain("M256,109.504L256,259.107");
	});

	it("is made in one step under a part or a Model, every setting written", () => {
		expect(roswaalClassesFor("Model").map((c) => c.name)).toEqual(["SketchbookStyle"]);
		const made = newRoswaalObject("SketchbookStyle", "MeshPart");
		if (typeof made === "string") throw new Error(made);
		expect(made.name).toBe("SketchbookStyle");
		expect(made.values.get("ExplorerIconContent")?.value).toEqual({
			source: 1,
			uri: "rbxassetid://118337787755587",
		});
		expect(tagsOf(made.values.get("Tags")!.value as Uint8Array)).toEqual([ROSWAAL_TAG]);
		const entries = attributeEntries(made.values.get("AttributesSerialize")!.value as Uint8Array)!;
		expect(entries.map((e) => e.name)).toEqual([
			ROSWAAL_CLASS_ATTRIBUTE,
			...STYLE.settings.map((s) => s.name),
		]);
		expect(newRoswaalObject("SketchbookStyle", "Folder")).toMatch(
			/is added in Part or .* or Model or Clouds or .*, not Folder./,
		);
		expect(newRoswaalObject("SketchbookStyle", "SketchbookEffect")).toMatch(/not SketchbookEffect/);
	});

	it("is said where a script makes or looks for one by class", () => {
		const src = 'local s = Instance.new("SketchbookStyle")\nprint(s:IsA("SketchbookStyle"))\n';
		const found = argumentProblems(src, "block");
		expect(found.map((p) => p.message)).toEqual([
			roswaalClassMessage("SketchbookStyle", "make"),
			roswaalClassMessage("SketchbookStyle", "lookup"),
		]);
	});
});

// -- Through the routes -----------------------------------------------------------

interface Answer {
	stamp: string;
	outline: PlaceOutline;
	index?: number;
}

describe("a SketchbookStyle through the routes", () => {
	let root = "";
	afterEach(async () => {
		if (root) await rm(root, { recursive: true, force: true });
	});

	it("is added, said of and sent to the view, a style gone sent as null", async () => {
		root = await mkdtemp(path.join(os.tmpdir(), "roswaal-styles-"));
		await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
		await writeFile(
			path.join(root, "place.rbxl"),
			buildPlace([
				service("Lighting"),
				service("Workspace", [
					{
						className: "Model",
						name: "House",
						children: [
							{ className: "Part", name: "Wall" },
							{ className: "Part", name: "Door" },
						],
					},
				]),
			]),
		);
		const session = new ApiSession({});
		await session.openAt(root);
		let place = (await session.handle("GET", "/place")) as Answer;
		const at = (name: string) => place.outline.nodes.findIndex(([, n]) => n === name);
		const scene = async (since?: string) =>
			(await session.handle("GET", "/place/scene", {
				query: { stamp: place.stamp, ...(since ? { since } : {}) },
			})) as Record<string, unknown> & { patch?: true; fields?: Record<string, unknown> };
		const info = async (index: number) =>
			(await session.handle("GET", "/place/instance", {
				query: { stamp: place.stamp, index: String(index) },
			})) as PlaceInstanceInfo;
		const write = async (name: string, value: RoswaalValue) => {
			await session.handle("POST", "/place/attribute", {
				body: {
					stamp: place.stamp,
					index: at("SketchbookStyle"),
					...settingWrite(setting(STYLE, name), value),
				},
			});
			place = (await session.handle("GET", "/place")) as Answer;
		};

		place = (await session.handle("POST", "/place/instance", {
			body: { stamp: place.stamp, kind: "add", index: at("House"), roswaal: "SketchbookStyle" },
		})) as Answer;
		// No effect drawn yet: Properties is told none is.
		expect((await info(at("SketchbookStyle"))).drawnEffect).toBeNull();
		expect((await scene()).sketchStyles).toBeUndefined();
		place = (await session.handle("POST", "/place/instance", {
			body: { stamp: place.stamp, kind: "add", index: at("Lighting"), roswaal: "SketchbookEffect" },
		})) as Answer;
		const told = await info(at("SketchbookStyle"));
		expect(told.drawnEffect?.path).toEqual(["Lighting", "SketchbookEffect"]);
		expect(told.drawnEffect?.values.LineExtent).toBe(1);
		expect(roswaalSection(told)?.drawnEffect).toEqual(told.drawnEffect);
		// Other instances are told nothing of it.
		expect("drawnEffect" in (await info(at("Wall")))).toBe(false);

		let seen = place.stamp;
		await scene();
		await write("LineFade", "Ends");
		const set = await scene(seen);
		expect(set.patch).toBe(true);
		expect(set.fields?.sketchStyles).toEqual({
			sets: [{ LineFade: "Ends" }],
			rows: [at("Wall"), at("Door")].sort((a, b) => a - b).flatMap((row) => [row, 0]),
		});
		seen = place.stamp;
		await write("LineFade", "Inherit");
		const gone = await scene(seen);
		expect(gone.patch).toBe(true);
		expect(gone.fields).toHaveProperty("sketchStyles", null);
	});
});
