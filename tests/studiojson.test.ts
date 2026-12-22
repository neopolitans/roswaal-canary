/**
 * Copy as JSON (studioJson.ts): instances written as Studio's Copy as JSON
 * writes them, checked against the payloads Roblox published with it (the
 * Explorer docs page and the announcement) where those show the same values.
 */

import { describe, expect, it } from "vitest";
import { attributeValue, encodeAttributes, encodeTags } from "../src/core/rbx/attributes.js";
import type { Prop, RbxInstance } from "../src/core/rbx/dom.js";
import { gText, studioJson, valueText } from "../src/core/rbx/studioJson.js";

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

	it("writes a BrickColor by its name, but a part's as its Color alone", () => {
		const spawn = instance("SpawnLocation", { TeamColor: { type: "BrickColor", value: 23 } });
		expect(parse(studioJson([spawn]).text).TeamColor).toBe("Bright blue");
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

	it("leaves out an attribute of a kind Studio's JSON is not known to carry, and says so", () => {
		const vector = { name: "Offset", type: 0x11, value: new Uint8Array(12) };
		const part = instance("Part", {
			AttributesSerialize: { type: "String", value: encodeAttributes([vector]) },
		});
		const made = studioJson([part]);
		expect(parse(made.text)).toEqual({ ClassName: "Part" });
		expect(made.leftOut).toEqual(["attribute Offset"]);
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

	it("leaves out a script's Source and binary data rather than guess at their text", () => {
		const script = instance("Script", {
			Source: { type: "ProtectedString", value: utf8.encode('print("hi")') },
		});
		const made = studioJson([script]);
		expect(parse(made.text)).toEqual({ ClassName: "Script" });
		expect(made.leftOut).toEqual(["Source (ProtectedString)"]);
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
