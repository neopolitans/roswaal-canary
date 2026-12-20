/**
 * Terrain's Clouds in Properties: a Clouds added in Roswaal stored only its
 * name, and no default was known for its class, so Properties showed no
 * Cover, Density, Color or Enabled though the 3D view drew it from Studio's
 * defaults (the author, 20 Dec 2026). Each is now shown with its default,
 * edits as other properties do, and the view reads what is written. The same
 * for Workspace's GlobalWind in a place Roswaal wrote, and the sliders for
 * Clouds' and Terrain's numbers.
 */

import { describe, expect, it } from "vitest";

import { sliderRange } from "../src/app/sliderRange.js";
import { blankPlaceBytes } from "../src/core/rbx/blankPlace.js";
import { describeInstance, outlinePlace, propertyEdit } from "../src/core/rbx/browse.js";
import { storedValue, unstoredValue, withProperty, writeProperty } from "../src/core/rbx/edit.js";
import { type RbxInstance, readRbx } from "../src/core/rbx/index.js";
import { changeInstances } from "../src/core/rbx/instances.js";
import { convertPlace } from "../src/core/rbx/serialize.js";
import { readClouds } from "../src/extensions/placeEditor/core/lighting.js";
import { buildPlace, service } from "./rbxfixture.js";

const named = (doc: ReturnType<typeof readRbx>, name: string): RbxInstance =>
	doc.instances.find((i) => i.name === name)!;

/** A place whose Terrain holds a Clouds that stores nothing but its name, as one added in Roswaal did. */
function bareClouds(format: "binary" | "xml"): Uint8Array {
	const bytes = buildPlace(
		[
			service("Workspace", [
				{
					className: "Terrain",
					name: "Terrain",
					children: [{ className: "Clouds", name: "Clouds" }],
				},
			]),
		],
		"lz4",
	);
	return format === "binary" ? bytes : convertPlace(bytes, "rbxlx").bytes;
}

/** Changes `name`'s `stored` to `input` as the property route does, adding the property first. */
function change(bytes: Uint8Array, name: string, stored: string, input: unknown) {
	let doc = readRbx(bytes);
	let inst = named(doc, name);
	const edit = propertyEdit(inst, stored);
	if (!edit) throw new Error(`${stored} offers no edit`);
	const missing = unstoredValue(inst, stored);
	const value = storedValue(edit, inst.props.get(stored) ?? missing!, input);
	let given = bytes;
	if (missing) {
		given = withProperty(bytes, doc, inst.className, stored, missing);
		doc = readRbx(given);
		inst = named(doc, name);
	}
	const out = writeProperty(given, doc, inst, stored, value);
	return { out, doc: readRbx(out) };
}

const rows = (doc: ReturnType<typeof readRbx>, inst: RbxInstance) =>
	describeInstance(inst, outlinePlace(doc).order.indexOf(inst), () => undefined, doc).properties;

describe("Terrain's Clouds in Properties", () => {
	for (const format of ["binary", "xml"] as const) {
		it(`shows Cover, Density, Color and Enabled with Studio's defaults where none are stored, ${format}`, () => {
			const doc = readRbx(bareClouds(format));
			const clouds = named(doc, "Clouds");
			expect(clouds.props.has("Cover")).toBe(false);
			const by = (n: string) => rows(doc, clouds).find((p) => p.name === n);
			expect(by("Cover")).toMatchObject({
				value: "0.5",
				edit: { stored: "Cover", kind: "number" },
			});
			expect(by("Density")).toMatchObject({
				value: "0.7",
				edit: { stored: "Density", kind: "number" },
			});
			expect(by("Color")).toMatchObject({ value: "255, 255, 255", edit: { kind: "color" } });
			expect(by("Enabled")).toMatchObject({ value: "true", edit: { kind: "bool" } });
		});

		it(`writes Cover and Density as other properties are, and the view reads them, ${format}`, () => {
			const covered = change(bareClouds(format), "Clouds", "Cover", 0.9);
			const { doc } = change(covered.out, "Clouds", "Density", 0.3);
			const clouds = named(doc, "Clouds");
			expect(clouds.props.get("Cover")).toEqual({ type: "Float32", value: expect.closeTo(0.9, 5) });
			expect(clouds.props.get("Density")?.value).toBeCloseTo(0.3, 5);
			const workspace = doc.roots.find((r) => r.className === "Workspace");
			const read = readClouds(workspace);
			expect(read?.cover).toBeCloseTo(0.9, 5);
			expect(read?.density).toBeCloseTo(0.3, 5);
		});
	}

	it("draws Cover and Density as sliders held to 0 to 1, as Studio holds them", () => {
		for (const name of ["Cover", "Density"])
			expect(sliderRange("Clouds", name)).toEqual({ min: 0, max: 1, soft: false });
	});

	it("gives a Clouds added in Roswaal every value Studio saves for a fresh one", () => {
		const bytes = buildPlace([service("Workspace", [{ className: "Terrain", name: "Terrain" }])]);
		const doc = readRbx(bytes);
		const terrain = named(doc, "Terrain");
		const out = changeInstances(bytes, {
			kind: "add",
			parent: terrain.ref!,
			className: "Clouds",
			name: "More",
		});
		const made = named(readRbx(out.bytes), "More");
		expect(made.props.get("Color")).toEqual({ type: "Color3", value: [1, 1, 1] });
		expect(made.props.get("Cover")?.value).toBeCloseTo(0.5, 5);
		expect(made.props.get("Density")?.value).toBeCloseTo(0.7, 5);
		expect(made.props.get("Enabled")).toEqual({ type: "Bool", value: true });
	});
});

describe("Workspace's GlobalWind and Terrain's numbers in Properties", () => {
	it("shows GlobalWind in a place Roswaal wrote, which stores none, as a vector to edit", () => {
		const doc = readRbx(blankPlaceBytes());
		const workspace = doc.roots.find((r) => r.className === "Workspace")!;
		expect(workspace.props.has("GlobalWind")).toBe(false);
		expect(rows(doc, workspace).find((p) => p.name === "GlobalWind")).toMatchObject({
			value: "0, 0, 0",
			edit: { stored: "GlobalWind", kind: "vector" },
		});
	});

	it("draws Terrain's water and grass numbers as sliders over the ranges Studio keeps", () => {
		const unit = { min: 0, max: 1, soft: false };
		expect(sliderRange("Terrain", "WaterTransparency")).toEqual(unit);
		expect(sliderRange("Terrain", "WaterReflectance")).toEqual(unit);
		expect(sliderRange("Terrain", "WaterWaveSize")).toEqual(unit);
		expect(sliderRange("Terrain", "WaterWaveSpeed")).toEqual({ min: 0, max: 100, soft: false });
		expect(sliderRange("Terrain", "GrassLength")).toEqual({ min: 0.1, max: 1, soft: false });
	});
});
