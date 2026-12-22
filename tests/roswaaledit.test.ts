/**
 * Roswaal objects in the editor: marked in the outline, shown by their class
 * only while the preference is on, made whole by one change, and each setting
 * written as the attribute Studio would hold for it. In a binary and an XML
 * place, read back from the file written.
 */

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
	attributeEntries,
	encodeAttributes,
	encodeTags,
	tagsOf,
} from "../src/core/rbx/attributes.js";
import { blankPlaceBytes, blankPlaceXml } from "../src/core/rbx/blankPlace.js";
import {
	describeInstance,
	outlinePlace,
	type PlaceInstanceInfo,
	type PlaceOutline,
	sameOutline,
	withRoswaalMark,
} from "../src/core/rbx/browse.js";
import { readRbx } from "../src/core/rbx/index.js";
import { changeInstances } from "../src/core/rbx/instances.js";
import {
	materialChoices,
	materialNames,
	materialRows,
	newRoswaalObject,
	roswaalClassesFor,
	roswaalSection,
	roswaalShownAt,
	settingLabel,
	settingWrite,
	withMaterialAdded,
	withMaterialNamed,
	withMaterialWeight,
	withoutMaterial,
} from "../src/core/rbx/roswaalEdit.js";
import {
	ROSWAAL_CLASS_ATTRIBUTE,
	ROSWAAL_CLASSES,
	ROSWAAL_ICON,
	ROSWAAL_TAG,
	type RoswaalSetting,
	roswaalObject,
} from "../src/core/rbx/roswaalObjects.js";
import { convertPlace } from "../src/core/rbx/serialize.js";
import { readPostEffects } from "../src/extensions/placeEditor/core/lighting.js";
import { ApiSession } from "../src/server/routes.js";
import { buildPlace, type FixtureInstance, service } from "./rbxfixture.js";

const utf8 = new TextEncoder();
const text = (s: string) => {
	const bytes = utf8.encode(s);
	const out = new Uint8Array(4 + bytes.length);
	new DataView(out.buffer).setUint32(0, bytes.length, true);
	out.set(bytes, 4);
	return out;
};

/** A Folder's attributes naming a Roswaal class, as the place file holds them. */
const classed = (name: string) =>
	encodeAttributes([{ name: ROSWAAL_CLASS_ATTRIBUTE, type: 0x02, value: text(name) }]);

/** A Folder in the fixture: tagged or not, with a Roswaal class or none. */
const folder = (name: string, tags: string[], roswaalClass?: string): FixtureInstance => ({
	className: "Folder",
	name,
	props: {
		Tags: { type: 1, value: encodeTags(tags) },
		AttributesSerialize: {
			type: 1,
			value: roswaalClass === undefined ? new Uint8Array(0) : classed(roswaalClass),
		},
	},
});

const SETTINGS = Object.fromEntries(
	ROSWAAL_CLASSES.SSREffect.settings.map((setting) => [setting.name, setting]),
) as Record<string, RoswaalSetting>;

describe("the outline's Roswaal objects", () => {
	const place = () =>
		buildPlace([
			service("Lighting", [
				folder("Mirror", ["Other", ROSWAAL_TAG], "SSREffect"),
				folder("Newer", [ROSWAAL_TAG], "Unheard"),
				folder("Plain", ["Other"], "SSREffect"),
				folder("Unnamed", [ROSWAAL_TAG]),
			]),
		]);
	const read = () => outlinePlace(readRbx(place())).outline;
	const at = (outline: PlaceOutline, name: string) =>
		outline.nodes.findIndex(([, n]) => n === name);

	it("marks each tagged Folder with the class it names, and no other instance", () => {
		const outline = read();
		expect(outline.roswaal).toEqual({
			[at(outline, "Mirror")]: "SSREffect",
			[at(outline, "Newer")]: "Unheard",
			[at(outline, "Unnamed")]: "",
		});
		// Its class in the outline is the Folder it is.
		expect(outline.classes[outline.nodes[at(outline, "Mirror")][0]]).toBe("Folder");
	});

	it("says nothing of them in a place with none", () => {
		const outline = outlinePlace(
			readRbx(buildPlace([service("Lighting", [folder("Plain", ["Other"], "SSREffect")])])),
		).outline;
		expect("roswaal" in outline).toBe(false);
	});

	it("shows one as its class only while the preference is on, and only a class known here", () => {
		const outline = read();
		expect(roswaalShownAt(outline, at(outline, "Mirror"), true)).toBe("SSREffect");
		expect(roswaalShownAt(outline, at(outline, "Mirror"), false)).toBeUndefined();
		expect(roswaalShownAt(outline, at(outline, "Plain"), true)).toBeUndefined();
		expect(roswaalShownAt(outline, at(outline, "Newer"), true)).toBeUndefined();
		expect(roswaalShownAt(outline, at(outline, "Unnamed"), true)).toBeUndefined();
		expect(roswaalShownAt(outline, at(outline, "Lighting"), true)).toBeUndefined();
	});

	it("is another outline when a mark changes, and the same one when none does", () => {
		const outline = read();
		const mirror = at(outline, "Mirror");
		expect(withRoswaalMark(outline, mirror, "SSREffect")).toBe(outline);
		const unmarked = withRoswaalMark(outline, mirror, undefined);
		expect(unmarked.roswaal?.[mirror]).toBeUndefined();
		expect(sameOutline(outline, unmarked)).toBe(false);
		expect(sameOutline(outline, read())).toBe(true);
		// The last mark gone leaves the outline of a place with none.
		let none = unmarked;
		for (const name of ["Newer", "Unnamed"])
			none = withRoswaalMark(none, at(none, name), undefined);
		expect("roswaal" in none).toBe(false);
	});
});

describe("a Roswaal object's settings, as written", () => {
	it("writes each kind as the attribute Studio holds for it", () => {
		expect(settingWrite(SETTINGS.Enabled, false)).toEqual({
			name: "Enabled",
			set: "boolean",
			value: false,
		});
		expect(settingWrite(SETTINGS.Intensity, 0.25)).toEqual({
			name: "Intensity",
			set: "number",
			value: 0.25,
		});
		expect(settingWrite(SETTINGS.Materials, { Glass: 1, SmoothPlastic: 0.4 })).toEqual({
			name: "Materials",
			set: "string",
			value: "Glass=1, SmoothPlastic=0.4",
		});
	});

	it("writes a material as its name and a colour as a Color3, each its default where it is neither", () => {
		const own = Object.fromEntries(
			ROSWAAL_CLASSES.SSRMaterialProperties.settings.map((setting) => [setting.name, setting]),
		) as Record<string, RoswaalSetting>;
		expect(settingWrite(own.Material, "Glass")).toEqual({
			name: "Material",
			set: "string",
			value: "Glass",
		});
		expect(settingWrite(own.Material, 7).value).toBe("SmoothPlastic");
		expect(settingWrite(own.Tint, [255, 127.6, -4])).toEqual({
			name: "Tint",
			set: "Color3",
			value: [255, 128, 0],
		});
		expect(settingWrite(own.Tint, "red").value).toEqual([255, 255, 255]);
		expect(settingWrite(own.Reflectance, 2).value).toBe(1);
	});

	it("lists a material's choices by name, with the one held among them", () => {
		const names = materialChoices("SmoothPlastic").map((item) => item.name);
		expect(names).toEqual([...materialNames()].sort());
		expect(names.indexOf("Glass")).toBeLessThan(names.indexOf("Plastic"));
		// A name the enum has none for is shown, and picks nothing else.
		expect(materialChoices("Unheard")).toContainEqual({ name: "Unheard", value: -1 });
	});

	it("holds a number to its range", () => {
		expect(settingWrite(SETTINGS.MaxDistance, 5000).value).toBe(1024);
		expect(settingWrite(SETTINGS.Thickness, 0).value).toBe(0.05);
		expect(settingWrite(SETTINGS.Intensity, Number.NaN).value).toBe(1);
	});

	it("names a number with what it counts", () => {
		expect(settingLabel(SETTINGS.MaxDistance)).toBe("MaxDistance (studs)");
		expect(settingLabel(SETTINGS.Intensity)).toBe("Intensity");
	});
});

describe("a materials setting's rows", () => {
	it("lists Enum.Material's names", () => {
		expect(materialNames()).toEqual(expect.arrayContaining(["Plastic", "Glass", "SmoothPlastic"]));
	});

	it("adds the first material without a row, fully reflective", () => {
		const names = ["Plastic", "Glass", "Metal"];
		expect(withMaterialAdded({}, names)).toEqual({ Plastic: 1 });
		expect(withMaterialAdded({ Plastic: 0.5 }, names)).toEqual({ Plastic: 0.5, Glass: 1 });
		expect(withMaterialAdded({ Plastic: 1, Glass: 1, Metal: 1 }, names)).toEqual({
			Plastic: 1,
			Glass: 1,
			Metal: 1,
		});
	});

	it("changes a row's weight or material where it stands, and removes one", () => {
		const weights = { Glass: 1, SmoothPlastic: 0.4, Metal: 0.8 };
		expect(materialRows(withMaterialWeight(weights, "SmoothPlastic", 2))).toEqual([
			{ material: "Glass", weight: 1 },
			{ material: "SmoothPlastic", weight: 1 },
			{ material: "Metal", weight: 0.8 },
		]);
		expect(materialRows(withMaterialNamed(weights, "SmoothPlastic", "Ice"))).toEqual([
			{ material: "Glass", weight: 1 },
			{ material: "Ice", weight: 0.4 },
			{ material: "Metal", weight: 0.8 },
		]);
		// A material with a row already keeps it: two rows would be written as one.
		expect(withMaterialNamed(weights, "SmoothPlastic", "Glass")).toEqual(weights);
		expect(withoutMaterial(weights, "Glass")).toEqual({ SmoothPlastic: 0.4, Metal: 0.8 });
	});
});

describe("what Properties shows of a Roswaal object", () => {
	const info = (
		tags: string[],
		attributes: Record<string, boolean | number | string>,
		className = "Folder",
	): Pick<PlaceInstanceInfo, "className" | "properties"> => ({
		className,
		properties: [
			...tags.map((name) => ({ name, type: "Tag", value: "", category: "Tags" })),
			...Object.entries(attributes).map(([name, value]) => ({
				name,
				type: typeof value,
				value: String(value),
				category: "Attributes",
				edit: {
					stored: name,
					attribute: true as const,
					kind:
						typeof value === "boolean"
							? ("bool" as const)
							: typeof value === "number"
								? ("number" as const)
								: ("string" as const),
					value,
				},
			})),
		],
	});

	it("is nothing for an untagged Folder, or a tagged instance of another class", () => {
		expect(roswaalSection(info(["Other"], { RoswaalClass: "SSREffect" }))).toBeNull();
		expect(roswaalSection(info([ROSWAAL_TAG], { RoswaalClass: "SSREffect" }, "Model"))).toBeNull();
	});

	it("has each setting of a known class: the attribute's value, or the default where it has none of its kind", () => {
		const section = roswaalSection(
			info([ROSWAAL_TAG], {
				RoswaalClass: "SSREffect",
				Enabled: false,
				MaxDistance: 5000,
				Thickness: "deep",
				Materials: "Glass=1, SmoothPlastic=0.4",
			}),
		);
		expect(section?.known).toBe(ROSWAAL_CLASSES.SSREffect);
		expect(
			section?.fields.map(({ setting, value, stored }) => [setting.name, value, stored]),
		).toEqual([
			["Enabled", false, true],
			["Intensity", 1, false],
			["MaxDistance", 1024, true],
			["Thickness", 1.5, true],
			["Materials", { Glass: 1, SmoothPlastic: 0.4 }, true],
		]);
	});

	it("has no settings for a class this Roswaal does not know, and says which", () => {
		expect(roswaalSection(info([ROSWAAL_TAG], { RoswaalClass: "Unheard" }))).toEqual({
			className: "Unheard",
			known: null,
			fields: [],
		});
		expect(roswaalSection(info([ROSWAAL_TAG], {}))?.className).toBe("");
	});
});

describe("a new Roswaal object", () => {
	it("is offered under the classes its class names", () => {
		expect(roswaalClassesFor("Lighting").map((c) => c.name)).toEqual([
			"SSREffect",
			"SketchbookEffect",
			"CloudEffect",
			"PainterlyEffect",
			"LensEffect",
			"MistEffect",
			"WeatherEffect",
			"WaterEffect",
		]);
		expect(roswaalClassesFor("Sky").map((c) => c.name)).toEqual(["SSREffect"]);
		expect(roswaalClassesFor("Workspace")).toEqual([]);
		// A Roswaal object is a parent by its Roswaal class, not the Folder it is.
		expect(roswaalClassesFor("SSREffect").map((c) => c.name)).toEqual(["SSRMaterialProperties"]);
		expect(roswaalClassesFor("Folder")).toEqual([]);
	});

	it("wears its class's Explorer icon, and is refused outside an SSREffect", () => {
		const made = newRoswaalObject("SSRMaterialProperties", "SSREffect");
		if (typeof made === "string") throw new Error(made);
		expect(made.name).toBe("SSRMaterialProperties");
		expect(made.values.get("ExplorerIconContent")?.value).toEqual({
			source: 1,
			uri: "rbxassetid://131271910473802",
		});
		expect(tagsOf(made.values.get("Tags")!.value as Uint8Array)).toEqual([ROSWAAL_TAG]);
		for (const holder of ["Lighting", "Folder", "SSRMaterialProperties"])
			expect(newRoswaalObject("SSRMaterialProperties", holder)).toMatch(
				/is added in SSREffect, not/,
			);
	});

	it("is refused for a class unknown here, or a parent it is not offered under", () => {
		expect(newRoswaalObject("Unheard", "Lighting")).toMatch(/no Unheard/);
		expect(newRoswaalObject("SSREffect", "Workspace")).toMatch(/is added in Lighting/);
	});

	/** Lighting with Folders as places keep them: with every column, with none of Roswaal's, or no Folder at all. */
	const peers: Record<string, FixtureInstance[]> = {
		"no Folder": [],
		"a Folder holding nothing": [{ className: "Folder", name: "Old" }],
		"a Folder as Studio saves one": [
			{
				className: "Folder",
				name: "Old",
				props: {
					Tags: { type: 1, value: encodeTags(["Kept"]) },
					AttributesSerialize: { type: 1, value: new Uint8Array(0) },
					ExplorerIconContent: { type: 34, value: { source: 1, uri: "rbxassetid://1" } },
				},
			},
		],
	};

	for (const format of ["rbxl", "rbxlx"] as const)
		for (const [what, children] of Object.entries(peers))
			it(`is made whole by one change, in a .${format} with ${what}`, () => {
				const binary = buildPlace([service("Lighting", children), service("Workspace")]);
				const before = format === "rbxl" ? binary : convertPlace(binary, "rbxlx").bytes;
				const lighting = readRbx(before).instances.find((i) => i.className === "Lighting")!;
				const made = newRoswaalObject("SSREffect", "Lighting");
				if (typeof made === "string") throw new Error(made);
				const out = changeInstances(before, { kind: "add", parent: lighting.ref!, ...made });

				const after = readRbx(out.bytes);
				const added = after.instances.find((i) => i.ref === out.ref)!;
				expect(added.className).toBe("Folder");
				expect(added.name).toBe("SSREffect");
				expect(added.parent?.className).toBe("Lighting");
				expect(tagsOf(added.props.get("Tags")!.value as Uint8Array)).toEqual([ROSWAAL_TAG]);
				expect(added.props.get("ExplorerIconContent")?.value).toEqual({
					source: 1,
					uri: ROSWAAL_ICON,
				});
				const read = roswaalObject(added);
				expect(read?.known).toBe(ROSWAAL_CLASSES.SSREffect);
				expect(read?.values.Enabled).toBe(true);

				// What was there holds what it held.
				const old = after.instances.find((i) => i.name === "Old");
				if (what === "a Folder as Studio saves one") {
					expect(tagsOf(old!.props.get("Tags")!.value as Uint8Array)).toEqual(["Kept"]);
					expect(old!.props.get("ExplorerIconContent")?.value).toEqual({
						source: 1,
						uri: "rbxassetid://1",
					});
				} else if (old) expect(roswaalObject(old)).toBeNull();

				// One change undoes it: the place has as many instances as before.
				const back = changeInstances(out.bytes, { kind: "delete", target: out.ref! });
				expect(readRbx(back.bytes).instances.map((i) => i.name)).toEqual(
					readRbx(before).instances.map((i) => i.name),
				);
			});

	it("goes under a Sky as it does under Lighting", () => {
		const before = buildPlace([service("Lighting", [{ className: "Sky", name: "Sky" }])]);
		const sky = readRbx(before).instances.find((i) => i.className === "Sky")!;
		// The values are the same whichever holder was picked.
		const made = newRoswaalObject("SSREffect", ROSWAAL_CLASSES.SSREffect.offeredUnder[0]);
		if (typeof made === "string") throw new Error(made);
		const out = changeInstances(before, { kind: "add", parent: sky.ref!, ...made });
		const added = readRbx(out.bytes).instances.find((i) => i.ref === out.ref)!;
		expect(added.parent?.className).toBe("Sky");
		expect(roswaalObject(added)?.className).toBe("SSREffect");
	});

	it("is made in a blank place of either format", () => {
		for (const before of [blankPlaceBytes(), utf8.encode(blankPlaceXml())]) {
			const lighting = readRbx(before).instances.find((i) => i.className === "Lighting")!;
			const made = newRoswaalObject("SSREffect", "Lighting");
			if (typeof made === "string") throw new Error(made);
			const out = changeInstances(before, { kind: "add", parent: lighting.ref!, ...made });
			const added = readRbx(out.bytes).instances.find((i) => i.ref === out.ref)!;
			expect(roswaalObject(added)?.className).toBe("SSREffect");
			expect(added.props.get("ExplorerIconContent")?.value).toEqual({
				source: 1,
				uri: ROSWAAL_ICON,
			});
		}
	});
});

interface Answer {
	stamp: string;
	outline: PlaceOutline;
	index?: number;
	undo?: object;
}

describe.each(["rbxl", "rbxlx"] as const)(
	"Roswaal objects through the routes, on a .%s",
	(format) => {
		let root = "";
		afterEach(async () => {
			if (root) await rm(root, { recursive: true, force: true });
		});

		async function open() {
			root = await mkdtemp(path.join(os.tmpdir(), "roswaal-objects-"));
			const bytes = buildPlace([
				service("Lighting", [{ className: "Folder", name: "Old" }]),
				service("Workspace"),
			]);
			await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
			await writeFile(
				path.join(root, `place.${format}`),
				format === "rbxl" ? bytes : convertPlace(bytes, "rbxlx").bytes,
			);
			const session = new ApiSession({});
			await session.openAt(root);
			const place = (await session.handle("GET", "/place")) as Answer;
			const at = (p: Answer, name: string) => p.outline.nodes.findIndex(([, n]) => n === name);
			const onDisk = async () => readRbx(await readFile(path.join(root, `place.${format}`)));
			const save = () => session.handle("POST", "/place/save", { body: {} });
			return { session, place, at, onDisk, save };
		}

		it("adds one in a single change, marked in the outline, and one undo takes it", async () => {
			const { session, place, at, onDisk, save } = await open();
			const added = (await session.handle("POST", "/place/instance", {
				body: {
					stamp: place.stamp,
					kind: "add",
					index: at(place, "Lighting"),
					roswaal: "SSREffect",
				},
			})) as Answer;
			expect(added.index).toBe(at(added, "SSREffect"));
			expect(added.outline.roswaal).toEqual({ [added.index!]: "SSREffect" });
			expect(added.undo).toMatchObject({ kind: "delete", index: added.index });

			await save();
			const folder = (await onDisk()).instances.find((i) => i.name === "SSREffect")!;
			expect(folder.className).toBe("Folder");
			expect(folder.parent?.className).toBe("Lighting");
			expect(tagsOf(folder.props.get("Tags")!.value as Uint8Array)).toEqual([ROSWAAL_TAG]);
			expect(folder.props.get("ExplorerIconContent")?.value).toEqual({
				source: 1,
				uri: ROSWAAL_ICON,
			});
			expect(roswaalObject(folder)?.known).toBe(ROSWAAL_CLASSES.SSREffect);

			const undone = (await session.handle("POST", "/place/instance", {
				body: { stamp: added.stamp, ...added.undo },
			})) as Answer;
			expect(at(undone, "SSREffect")).toBe(-1);
			expect("roswaal" in undone.outline).toBe(false);
			await save();
			expect((await onDisk()).instances.some((i) => i.name === "SSREffect")).toBe(false);
		});

		it("adds an SSRMaterialProperties in an SSREffect alone, and writes its material and tint", async () => {
			const { session, place, at, onDisk, save } = await open();
			const add = (stamp: string, index: number, roswaal: string) =>
				session.handle("POST", "/place/instance", {
					body: { stamp, kind: "add", index, roswaal },
				}) as Promise<Answer>;
			// Not in Lighting, nor in a Folder that is no SSREffect.
			for (const name of ["Lighting", "Old"])
				await expect(
					add(place.stamp, at(place, name), "SSRMaterialProperties"),
				).rejects.toMatchObject({ status: 422 });
			const effect = await add(place.stamp, at(place, "Lighting"), "SSREffect");
			const added = await add(effect.stamp, effect.index!, "SSRMaterialProperties");
			expect(added.outline.roswaal).toEqual({
				[at(added, "SSREffect")]: "SSREffect",
				[added.index!]: "SSRMaterialProperties",
			});
			const own = Object.fromEntries(
				ROSWAAL_CLASSES.SSRMaterialProperties.settings.map((setting) => [setting.name, setting]),
			) as Record<string, RoswaalSetting>;
			let stamp = added.stamp;
			let shown: PlaceInstanceInfo | undefined;
			for (const [setting, value] of [
				[own.Material, "Glass"],
				[own.Reflectance, 0.3],
				[own.Tint, [255, 0, 51]],
			] as const) {
				const answer = (await session.handle("POST", "/place/attribute", {
					body: { stamp, index: added.index, ...settingWrite(setting, value) },
				})) as { stamp: string; instance: PlaceInstanceInfo };
				stamp = answer.stamp;
				shown = answer.instance;
			}
			// Properties' section, of the instance as answered.
			expect(
				roswaalSection(shown!)?.fields.map(({ setting, value }) => [setting.name, value]),
			).toEqual([
				["Enabled", true],
				["Material", "Glass"],
				["Reflectance", 0.3],
				["Tint", [255, 0, 51]],
			]);

			await save();
			const doc = await onDisk();
			const folder = doc.instances.find((i) => i.name === "SSRMaterialProperties")!;
			expect(folder.className).toBe("Folder");
			expect(roswaalObject(folder.parent!)?.className).toBe("SSREffect");
			expect(tagsOf(folder.props.get("Tags")!.value as Uint8Array)).toEqual([ROSWAAL_TAG]);
			expect(folder.props.get("ExplorerIconContent")?.value).toEqual({
				source: 1,
				uri: "rbxassetid://131271910473802",
			});
			// Every setting, as Studio stores each: strings, a bool, a double, a Color3.
			expect(
				attributeEntries(folder.props.get("AttributesSerialize")!.value as Uint8Array)!.map((e) => [
					e.name,
					e.type,
				]),
			).toEqual([
				[ROSWAAL_CLASS_ATTRIBUTE, 0x02],
				["Enabled", 0x03],
				["Material", 0x02],
				["Reflectance", 0x06],
				["Tint", 0x0f],
			]);
			// And the place read back draws it: Glass by these, tinted.
			const lighting = doc.instances.find((i) => i.className === "Lighting")!;
			expect(readPostEffects([lighting]).ssr).toMatchObject({
				materials: { Glass: 0.3 },
				tints: { Glass: [1, 0, 0.2] },
			});
		});

		it("is made with every setting written, at its default, for Studio and scripts to see", async () => {
			const { session, place, at, onDisk, save } = await open();
			await session.handle("POST", "/place/instance", {
				body: {
					stamp: place.stamp,
					kind: "add",
					index: at(place, "Lighting"),
					roswaal: "SSREffect",
				},
			});
			await save();
			const folder = (await onDisk()).instances.find((i) => i.name === "SSREffect")!;
			const names = attributeEntries(
				folder.props.get("AttributesSerialize")!.value as Uint8Array,
			)!.map((e) => e.name);
			expect(names).toEqual([
				ROSWAAL_CLASS_ATTRIBUTE,
				...ROSWAAL_CLASSES.SSREffect.settings.map((setting) => setting.name),
			]);
			expect(
				roswaalSection(describeInstance(folder, 0, () => undefined))?.fields.every((f) => f.stored),
			).toBe(true);
		});

		it("refuses one where its class is not offered, or of a class unknown here", async () => {
			const { session, place, at } = await open();
			for (const [index, roswaal] of [
				[at(place, "Workspace"), "SSREffect"],
				[at(place, "Lighting"), "Unheard"],
			] as const)
				await expect(
					session.handle("POST", "/place/instance", {
						body: { stamp: place.stamp, kind: "add", index, roswaal },
					}),
				).rejects.toMatchObject({ status: 422 });
		});

		it("writes each setting as its attribute, and reads the place back whole", async () => {
			const { session, place, at, onDisk, save } = await open();
			const added = (await session.handle("POST", "/place/instance", {
				body: {
					stamp: place.stamp,
					kind: "add",
					index: at(place, "Lighting"),
					roswaal: "SSREffect",
				},
			})) as Answer;
			let stamp = added.stamp;
			const index = added.index!;
			const undos: object[] = [];
			for (const [setting, value] of [
				[SETTINGS.Enabled, false],
				[SETTINGS.Intensity, 0.25],
				[SETTINGS.MaxDistance, 5000],
				[SETTINGS.Materials, { Glass: 1, SmoothPlastic: 0.4 }],
				// Written again: the attribute is there now, and is changed.
				[SETTINGS.Intensity, 0.5],
			] as const) {
				const answer = (await session.handle("POST", "/place/attribute", {
					body: { stamp, index, ...settingWrite(setting, value) },
				})) as { stamp: string; instance: PlaceInstanceInfo; undo: object };
				stamp = answer.stamp;
				undos.push(answer.undo);
				// Properties' section is of the instance as answered.
				expect(roswaalSection(answer.instance)?.known).toBe(ROSWAAL_CLASSES.SSREffect);
			}

			await save();
			const folder = (await onDisk()).instances.find((i) => i.name === "SSREffect")!;
			const entries = attributeEntries(
				folder.props.get("AttributesSerialize")!.value as Uint8Array,
			)!;
			// As Studio stores each: a string, a bool, doubles.
			expect(entries.map((e) => [e.name, e.type])).toEqual([
				[ROSWAAL_CLASS_ATTRIBUTE, 0x02],
				["Enabled", 0x03],
				["Intensity", 0x06],
				["MaxDistance", 0x06],
				["Thickness", 0x06],
				["Materials", 0x02],
			]);
			expect(roswaalObject(folder)?.values).toEqual({
				Enabled: false,
				Intensity: 0.5,
				MaxDistance: 1024,
				Thickness: 1.5,
				Materials: { Glass: 1, SmoothPlastic: 0.4 },
			});
			// Still the Roswaal object it was made as.
			expect(tagsOf(folder.props.get("Tags")!.value as Uint8Array)).toEqual([ROSWAAL_TAG]);
			expect(folder.props.get("ExplorerIconContent")?.value).toEqual({
				source: 1,
				uri: ROSWAAL_ICON,
			});

			// Each write is one step: the last undone leaves Intensity as the one before left it.
			const back = (await session.handle("POST", "/place/property", {
				body: { stamp, index, ...(undos.at(-1) as object) },
			})) as { instance: PlaceInstanceInfo };
			expect(
				roswaalSection(back.instance)?.fields.find((f) => f.setting.name === "Intensity")?.value,
			).toBe(0.25);
		});

		it("writes a setting held as another type over, as its own", async () => {
			const { session, place, at, onDisk, save } = await open();
			const added = (await session.handle("POST", "/place/instance", {
				body: {
					stamp: place.stamp,
					kind: "add",
					index: at(place, "Lighting"),
					roswaal: "SSREffect",
				},
			})) as Answer;
			const index = added.index!;
			// Made text by hand, as Studio's Attributes lets it be.
			const text = (await session.handle("POST", "/place/attribute", {
				body: { stamp: added.stamp, index, name: "Thickness", set: "string", value: "deep" },
			})) as { stamp: string };
			await session.handle("POST", "/place/attribute", {
				body: { stamp: text.stamp, index, ...settingWrite(SETTINGS.Thickness, 3) },
			});
			await save();
			const folder = (await onDisk()).instances.find((i) => i.name === "SSREffect")!;
			expect(roswaalObject(folder)?.values.Thickness).toBe(3);
			await expect(
				session.handle("POST", "/place/attribute", {
					body: { stamp: "old", index, name: "Thickness", set: "number", value: "deep" },
				}),
			).rejects.toMatchObject({ status: 409 });
		});

		it("makes a Roswaal object made before every setting was written whole, the first time one is written", async () => {
			const { session, place, at } = await open();
			const index = at(place, "Old");
			type Wrote = { stamp: string; instance: PlaceInstanceInfo; undo: object };
			const write = (stamp: string, body: object) =>
				session.handle("POST", "/place/attribute", {
					body: { stamp, index, ...body },
				}) as Promise<Wrote>;
			// As Properties lists them: by name.
			const names = (answer: { instance: PlaceInstanceInfo }) =>
				answer.instance.properties
					.filter((p) => p.category === "Attributes")
					.map((p) => p.name)
					.sort();
			// A plain Folder's attribute: nothing added.
			const plain = await write(place.stamp, { name: "Note", set: "string", value: "kept" });
			expect(names(plain)).toEqual(["Note"]);
			// Tagged and classed by hand, as an older Roswaal left one: the class and nothing else.
			const tagged = (await session.handle("POST", "/place/tag", {
				body: { stamp: plain.stamp, index, tag: ROSWAAL_TAG },
			})) as { stamp: string };
			const classed = await write(tagged.stamp, {
				name: ROSWAAL_CLASS_ATTRIBUTE,
				set: "string",
				value: "SSRMaterialProperties",
			});
			// The class written is itself a write: every setting comes with it.
			const own = ROSWAAL_CLASSES.SSRMaterialProperties.settings.map((setting) => setting.name);
			expect(names(classed)).toEqual(["Note", ROSWAAL_CLASS_ATTRIBUTE, ...own].sort());
			// Taken away by hand: it stays away, not put back at once.
			const removed = await write(classed.stamp, { name: "Tint", remove: true });
			expect(names(removed)).not.toContain("Tint");
			// The next setting written brings it back, at its default, in the one step.
			const set = await write(
				removed.stamp,
				settingWrite(
					ROSWAAL_CLASSES.SSRMaterialProperties.settings.find((x) => x.name === "Reflectance")!,
					0.7,
				),
			);
			expect(names(set)).toContain("Tint");
			const fields = roswaalSection(set.instance)?.fields ?? [];
			expect(fields.every((f) => f.stored)).toBe(true);
			expect(fields.find((f) => f.setting.name === "Reflectance")?.value).toBe(0.7);
			expect(fields.find((f) => f.setting.name === "Tint")?.value).toEqual([255, 255, 255]);
			// One undo takes back the setting and the ones it brought.
			const back = (await session.handle("POST", "/place/property", {
				body: { stamp: set.stamp, index, ...set.undo },
			})) as { instance: PlaceInstanceInfo };
			expect(names(back)).toEqual(names(removed));
		});

		it("marks a Folder in the outline as it is tagged and classed by hand, and unmarks it", async () => {
			const { session, place, at } = await open();
			const index = at(place, "Old");
			const post = async (stamp: string, route: string, body: object) => {
				const answer = (await session.handle("POST", route, {
					body: { stamp, index, ...body },
				})) as { stamp: string };
				return {
					stamp: answer.stamp,
					outline: ((await session.handle("GET", "/place")) as Answer).outline,
				};
			};
			const tagged = await post(place.stamp, "/place/tag", { tag: ROSWAAL_TAG });
			expect(tagged.outline.roswaal).toEqual({ [index]: "" });
			const classed = await post(tagged.stamp, "/place/attribute", {
				name: ROSWAAL_CLASS_ATTRIBUTE,
				set: "string",
				value: "SSREffect",
			});
			expect(classed.outline.roswaal).toEqual({ [index]: "SSREffect" });
			const renamed = await post(classed.stamp, "/place/attribute", {
				name: ROSWAAL_CLASS_ATTRIBUTE,
				value: "Unheard",
			});
			expect(renamed.outline.roswaal).toEqual({ [index]: "Unheard" });
			const untagged = await post(renamed.stamp, "/place/tag", { tag: ROSWAAL_TAG, remove: true });
			expect("roswaal" in untagged.outline).toBe(false);
		});
	},
);
