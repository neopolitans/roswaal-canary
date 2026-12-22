/**
 * Copy as JSON (studioJson.ts): instances written as Studio's Copy as JSON
 * writes them, checked against what Studio 0.751 wrote for the same
 * instances (`fixtures/studio-json`), and against the payloads Roblox
 * published with it where those show the same values.
 *
 * The fixtures: `probe.rbxm` is instances made in a scratch copy of Cliffside
 * Haven and saved by Studio's SerializationService; `studio-probe.json` is
 * Studio's Copy as JSON of them, as the clipboard held it, and
 * `studio-place.json` is its Copy as JSON of some of the example place's own
 * instances and of the probe's NumberValues.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";
import { attributeValue, encodeAttributes, encodeTags } from "../src/core/rbx/attributes.js";
import type { Prop, RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { gText, newValue, studioJson, valueText } from "../src/core/rbx/studioJson.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(HERE, "fixtures", "studio-json");
const fixture = (name: string) => readFileSync(join(FIXTURES, name), "utf8");

const utf8 = new TextEncoder();

function instance(
	className: string,
	props: Record<string, Prop> = {},
	name = className,
	parent: RbxInstance | null = null,
): RbxInstance {
	const inst: RbxInstance = {
		className,
		name,
		parent,
		children: [],
		props: new Map(Object.entries(props)),
		service: false,
	};
	parent?.children.push(inst);
	return inst;
}

const token = (value: number): Prop => ({ type: "Enum", value });
const vector3 = (...value: number[]): Prop => ({ type: "Vector3", value });
const cframe = (position: number[], rotation = [1, 0, 0, 0, 1, 0, 0, 0, 1]): Prop => ({
	type: "CFrame",
	value: { position, rotation },
});
const parse = (text: string) => JSON.parse(text) as Record<string, unknown>;

describe("Copy as JSON", () => {
	it("writes a part as the Explorer docs' example: its class and what differs from a fresh one", () => {
		// A part as Studio inserts one: 4 by 1 by 2, smooth, moved up.
		const part = instance("Part", {
			size: vector3(4, 1, 2),
			CFrame: cframe([388, 59.150013, 352]),
			TopSurface: token(0),
			BottomSurface: token(0),
			// Each of these is a fresh Part's own, so none is written.
			Anchored: { type: "Bool", value: false },
			Transparency: { type: "Float32", value: 0 },
			Color3uint8: { type: "Color3uint8", value: [163, 162, 165] },
			Material: token(256),
			shape: token(1),
		});
		const { text, leftOut } = studioJson([part]);
		expect(parse(text)).toEqual({
			ClassName: "Part",
			Size: "4, 1, 2",
			Position: "388, 59.150013, 352",
			CFrame: "388, 59.150013, 352, 1, 0, 0, 0, 1, 0, 0, 0, 1",
			BottomSurface: "Smooth",
			TopSurface: "Smooth",
		});
		expect(leftOut).toEqual([]);
		// One object, ClassName first, pretty-printed: plain text a paste reads.
		expect(text.startsWith('{\n    "ClassName": "Part"')).toBe(true);
	});

	it("writes a turned part's CFrame, Orientation and Rotation as the announcement's tree does", () => {
		const leaf = instance("Part", {
			size: vector3(3.8, 2, 1),
			// The z Studio had: a 32-bit float a step above 135.4.
			CFrame: cframe([258.8, 20, 135.400024], [0, 0, 1, 0, 1, -0, -1, 0, 0]),
			Anchored: { type: "Bool", value: true },
			Material: token(1280),
			formFactorRaw: token(3),
			Color3uint8: { type: "Color3uint8", value: [127, 142, 100] },
			TopSurface: token(0),
			BottomSurface: token(0),
		});
		expect(parse(studioJson([leaf]).text)).toEqual({
			ClassName: "Part",
			Size: "3.79999995, 2, 1",
			Position: "258.799988, 20, 135.400024",
			Orientation: "0, 90, 0",
			Rotation: "0, 90, 0",
			Material: "Grass",
			CFrame: "258.799988, 20, 135.400024, 0, 0, 1, 0, 1, -0, -1, 0, 0",
			BottomSurface: "Smooth",
			Anchored: "true",
			formFactor: "Custom",
			FormFactor: "Custom",
			Color: "0.498039, 0.556863, 0.392157",
			TopSurface: "Smooth",
		});
	});

	it("writes a part's Name only where it is not its class", () => {
		expect(parse(studioJson([instance("Part", {}, "Door")]).text)).toEqual({
			ClassName: "Part",
			Name: "Door",
		});
		expect(parse(studioJson([instance("Part")]).text)).toEqual({ ClassName: "Part" });
	});

	it("writes a Color3 to 6 digits and a float to 9, as the Lighting payload has them", () => {
		const lighting = instance("Lighting", {
			Ambient: { type: "Color3", value: [0.298039, 0.4, 0.490196] },
			ShadowSoftness: { type: "Float32", value: 0.2 },
			GlobalShadows: { type: "Bool", value: true },
			LightingStyle: token(1),
		});
		const out = parse(studioJson([lighting]).text);
		expect(out.Ambient).toBe("0.298039, 0.4, 0.490196");
		expect(out.ShadowSoftness).toBe("0.200000003");
		expect(out.GlobalShadows).toBe("true");
		expect(out.LightingStyle).toBe("Soft");
	});

	it("writes an enum by its item's name, not its number", () => {
		const part = instance("Part", { Material: token(512) });
		expect(parse(studioJson([part]).text).Material).toBe("Wood");
	});

	it("never writes a BrickColor, as Studio does not: a part's colour is its Color", () => {
		const spawn = instance("SpawnLocation", { TeamColor: { type: "BrickColor", value: 23 } });
		const made = studioJson([spawn]);
		expect(parse(made.text).TeamColor).toBeUndefined();
		expect(made.leftOut).toEqual(["TeamColor (BrickColor)"]);
		const part = instance("Part", {
			BrickColor: { type: "BrickColor", value: 1004 },
			Color3uint8: { type: "Color3uint8", value: [255, 0, 0] },
		});
		const out = parse(studioJson([part]).text);
		expect(out.Color).toBe("1, 0, 0");
		expect(out.BrickColor).toBeUndefined();
	});

	it("writes sequences and ranges as tostring does, with a trailing space", () => {
		expect(
			valueText({
				type: "NumberSequence",
				value: [
					[0, 1, 0.375],
					[1, 0.1875, 0.1875],
				],
			}),
		).toBe("0 1 0.375 1 0.1875 0.1875 ");
		expect(valueText({ type: "NumberRange", value: [0.2, 0.5] })).toBe("0.2 0.5 ");
		expect(valueText({ type: "Vector2", value: [5, 5] })).toBe("5, 5");
		expect(valueText({ type: "UDim2", value: [0, 100, 0, 100] })).toBe("{0, 100}, {0, 100}");
	});

	it("writes attributes as JSON values and tags as true", () => {
		const entries = [
			{ name: "Label", type: 0x02, value: new Uint8Array() },
			{ name: "Speed", type: 0x06, value: new Uint8Array(8) },
			{ name: "Active", type: 0x03, value: new Uint8Array(1) },
		].map((e, i) => ({ ...e, value: attributeValue(e, ["Important", 1.5, true][i]) }));
		const part = instance("Part", {
			AttributesSerialize: { type: "String", value: encodeAttributes(entries) },
			Tags: { type: "String", value: encodeTags(["Interactable", "Door"]) },
		});
		expect(parse(studioJson([part]).text)).toEqual({
			ClassName: "Part",
			$Label: "Important",
			$Speed: 1.5,
			$Active: true,
			".Interactable": true,
			".Door": true,
		});
	});

	it("writes an attribute of a kind Studio does not carry as null, and says so", () => {
		const vector = { name: "Offset", type: 0x11, value: new Uint8Array(12) };
		const part = instance("Part", {
			AttributesSerialize: { type: "String", value: encodeAttributes([vector]) },
		});
		const made = studioJson([part]);
		expect(parse(made.text)).toEqual({ ClassName: "Part", $Offset: null });
		expect(made.leftOut).toEqual(["attribute Offset"]);
	});

	it("writes an attribute's number right after the colon, as Studio does", () => {
		const entries = [{ name: "Health", type: 0x06, value: new Uint8Array(8) }].map((e) => ({
			...e,
			value: attributeValue(e, 100),
		}));
		const part = instance("Part", {
			AttributesSerialize: { type: "String", value: encodeAttributes(entries) },
		});
		expect(studioJson([part]).text).toBe('{\n    "ClassName": "Part",\n    "$Health":100\n}');
	});

	it("writes several as an array, flat, and says children and references are left out", () => {
		const model = instance("Model", {}, "Car");
		const wheel = instance("Part", { size: vector3(1, 1, 1) }, "Wheel", model);
		const weld = instance("WeldConstraint", { Part0: { type: "Ref", value: wheel } });
		const made = studioJson([model, wheel, weld]);
		const out = JSON.parse(made.text) as Record<string, unknown>[];
		expect(Array.isArray(out)).toBe(true);
		expect(out.map((o) => o.ClassName)).toEqual(["Model", "Part", "WeldConstraint"]);
		expect(out[0]).toEqual({ ClassName: "Model", Name: "Car" });
		expect(out[1]).toEqual({ ClassName: "Part", Name: "Wheel", Size: "1, 1, 1" });
		expect(out[2].Part0).toBeUndefined();
		expect(made.leftOut).toEqual(["Part0 (BasePart)", "children"]);
	});

	it("writes a script's Source as it is", () => {
		const script = instance("Script", {
			Source: { type: "ProtectedString", value: utf8.encode('print("hi")') },
		});
		const made = studioJson([script]);
		expect(parse(made.text)).toEqual({ ClassName: "Script", Source: 'print("hi")' });
		expect(made.leftOut).toEqual([]);
	});
});

/** Instances by name, anywhere in the tree. */
function byName(roots: readonly RbxInstance[]): Map<string, RbxInstance> {
	const out = new Map<string, RbxInstance>();
	const walk = (inst: RbxInstance) => {
		if (!out.has(inst.name)) out.set(inst.name, inst);
		for (const child of inst.children) walk(child);
	};
	for (const root of roots) walk(root);
	return out;
}

/** An instance by path, each step a name and which of the siblings so named, from 1. */
function byPath(roots: readonly RbxInstance[], path: string): RbxInstance {
	let list = roots;
	let found: RbxInstance | undefined;
	for (const step of path.split("/")) {
		const [name, nth = "1"] = step.split("#");
		found = list.filter((i) => i.name === name)[Number(nth) - 1];
		if (!found) throw new Error(`No ${step} in ${path}`);
		list = found.children;
	}
	return found as RbxInstance;
}

/** Studio's keys put in Roswaal's order, written as Studio writes: equal text when equal. */
function inOrder(studio: Record<string, unknown>[], ours: Record<string, unknown>[]): string {
	const ordered = studio.map((s, i) =>
		Object.fromEntries(Object.keys(ours[i]).map((k) => [k, s[k]])),
	);
	return JSON.stringify(ordered, null, 4).replace(
		/^(\s*"\$(?:[^"\\]|\\.)*"): (-?\d[^,\n]*)(,?)$/gm,
		"$1:$2$3",
	);
}

describe("Copy as JSON against Studio's own", () => {
	const probe = readRbx(new Uint8Array(readFileSync(join(FIXTURES, "probe.rbxm")))).instances;
	const named = byName(probe);

	it("writes what Studio wrote for parts, lights, effects, values, scripts and UI made in it", () => {
		const studio = JSON.parse(fixture("studio-probe.json")) as Record<string, unknown>[];
		const picked = studio.map((o) => named.get(o.Name as string) as RbxInstance);
		const made = studioJson(picked);
		const ours = JSON.parse(made.text) as Record<string, unknown>[];
		// Each key and value, every one; and the same text once Studio's keys are in this order.
		ours.forEach((o, i) => expect(o, o.Name as string).toEqual(studio[i]));
		expect(made.text).toBe(inOrder(studio, ours));
		// Never written, by Studio either: references, a Font, BrickColors, the attributes Studio writes as null.
		expect(made.leftOut).toEqual(
			expect.arrayContaining([
				"Attachment0 (Attachment)",
				"FontFace (Datatype.Font)",
				"PrimaryPart (BasePart)",
				"TeamColor (BrickColor)",
				"Value (Instance)",
				"attribute Vec3",
				"children",
			]),
		);
	});

	it("writes what Studio wrote for the example place's own instances, and doubles to 20 digits", () => {
		const place = readRbx(
			new Uint8Array(readFileSync(join(HERE, "..", "examples", "cliffside-haven", "place.rbxl"))),
		).instances;
		const paths = [
			"Lighting/Atmosphere",
			"Lighting/Bloom",
			"Lighting/DepthOfField",
			"Lighting/SunRays",
			"Lighting/Sky",
			"Workspace/Terrain/Clouds",
			"Workspace/CliffsideHaven/SpawnLocation",
			"Workspace/CliffsideHaven/SpawnLocation/Decal",
			"Workspace/CliffsideHaven/Garden/Lantern_4x8x4_Stone/Paper/PointLight",
			"Workspace/CliffsideHaven/House/Interior/WindowLight/SurfaceLight",
			"Workspace/CliffsideHaven/House/UpperRoof/Roof_4x4x4_EaveCorner/Pan",
			"Workspace/CliffsideHaven/Garden/Lantern_4x8x4_Stone/Roof",
			"Workspace/CliffsideHaven/Garden/Fence_8x4x1_BambooEnd1",
			"Workspace/CliffsideHaven",
			"Workspace/CliffsideHaven/Garden/Fence_8x4x1_BambooEnd1/Post",
		];
		const values = [
			"F01_Tenth",
			"F02_Small",
			"F03_Big",
			"F04_Pow",
			"F05_Neg",
			"F06_Third",
			"F07_Double",
		];
		const picked = [
			...paths.map((p) => byPath(place, p)),
			...values.map((n) => named.get(n) as RbxInstance),
		];
		const studio = JSON.parse(fixture("studio-place.json")) as Record<string, unknown>[];
		const ours = JSON.parse(studioJson(picked).text) as Record<string, unknown>[];
		ours.forEach((o, i) => expect(o, `${o.ClassName} ${o.Name ?? ""}`).toEqual(studio[i]));
	});

	it("measures against a new instance: a Part's own size is 4 by 1.2 by 2, a Bloom is named Bloom", () => {
		expect(newValue("Part", "Size")).toBe("4, 1.20000005, 2");
		expect(newValue("BloomEffect", "Name")).toBe("Bloom");
		expect(newValue("Part", "CustomPhysicalProperties")).toBeNull();
		// Read-only, or not a property: never written.
		expect(newValue("Attachment", "WorldRotation")).toBeUndefined();
		expect(newValue("Part", "Mass")).toBeUndefined();
		// A class Studio cannot make has no table: Roswaal's own defaults stand in.
		expect(newValue("Lighting", "Ambient")).toBeUndefined();
	});
});

describe("%g", () => {
	it("keeps the sign of zero and drops trailing zeros", () => {
		expect(gText(-0, 9)).toBe("-0");
		expect(gText(Math.fround(3.8), 9)).toBe("3.79999995");
		expect(gText(1e10, 9)).toBe("1e+10");
		expect(gText(0.0001, 9)).toBe("0.0001");
		expect(gText(0.00001, 9)).toBe("1e-05");
		expect(gText(127 / 255, 6)).toBe("0.498039");
	});
});
