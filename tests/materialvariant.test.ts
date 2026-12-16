/**
 * A part's MaterialVariant: Properties lists the MaterialVariants in the
 * place's MaterialService with their base materials, and picking one sets
 * Material too, one step to undo and to redo.
 */

import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
	applied,
	EMPTY,
	grouped,
	type PlaceStep,
	type PropertyStep,
	recorded,
	seen,
	sendGroup,
	taken,
} from "../src/app/placeHistory.js";
import { blankPlaceBytes } from "../src/core/rbx/blankPlace.js";
import { describeInstance, materialVariants } from "../src/core/rbx/browse.js";
import type { Prop, RbxDocument, RbxInstance } from "../src/core/rbx/dom.js";
import { withProperty } from "../src/core/rbx/edit.js";
import { readRbx } from "../src/core/rbx/index.js";
import { changeInstances } from "../src/core/rbx/instances.js";
import { ENGINE } from "../src/core/robloxEngine.js";
import { ApiSession } from "../src/server/routes.js";

const material = (name: string) => ENGINE.enums.Material.items.find((i) => i.name === name)!.value;

function instance(
	className: string,
	name: string,
	props: Record<string, Prop> = {},
	children: RbxInstance[] = [],
): RbxInstance {
	const inst: RbxInstance = {
		className,
		name,
		parent: null,
		children,
		props: new Map(Object.entries(props)),
		service: className.endsWith("Service"),
	};
	for (const child of children) child.parent = inst;
	return inst;
}

describe("the MaterialVariants a part may use", () => {
	it("are MaterialService's, at any depth, by name, with their base materials", () => {
		const service = instance("MaterialService", "MaterialService", {}, [
			instance("MaterialVariant", "Worn Slate", {
				BaseMaterial: { type: "Enum", value: material("Slate") },
			}),
			instance("Folder", "Woods", {}, [
				instance("MaterialVariant", "Oak", {
					BaseMaterial: { type: "Enum", value: material("Wood") },
				}),
				// A second of one name: a part keeps only the name, so the first is listed.
				instance("MaterialVariant", "Worn Slate", {
					BaseMaterial: { type: "Enum", value: material("Brick") },
				}),
			]),
			// No BaseMaterial stored is Studio's default.
			instance("MaterialVariant", "Bare"),
			instance("Folder", "Not one"),
		]);
		const part = instance("Part", "Wall");
		const doc: RbxDocument = {
			format: "binary",
			roots: [instance("Workspace", "Workspace", {}, [part]), service],
			instances: [],
			undecoded: new Map(),
		};
		expect(materialVariants(doc)).toEqual([
			{ name: "Bare", material: material("Plastic"), materialName: "Plastic" },
			{ name: "Oak", material: material("Wood"), materialName: "Wood" },
			{ name: "Worn Slate", material: material("Slate"), materialName: "Slate" },
		]);
		const row = describeInstance(part, 1, () => undefined, doc).properties.find(
			(p) => p.name === "MaterialVariant",
		);
		expect(row?.edit?.variants?.map((v) => v.name)).toEqual(["Bare", "Oak", "Worn Slate"]);
	});

	it("are none without a MaterialService, and the field still takes text", () => {
		const part = instance("Part", "Wall");
		const doc: RbxDocument = {
			format: "binary",
			roots: [instance("Workspace", "Workspace", {}, [part])],
			instances: [],
			undecoded: new Map(),
		};
		expect(materialVariants(doc)).toEqual([]);
		const row = describeInstance(part, 1, () => undefined, doc).properties.find(
			(p) => p.name === "MaterialVariant",
		);
		expect(row?.edit).toMatchObject({ kind: "string", variants: [] });
	});
});

const prop = (index: number, property: string, value: number, label: string): PropertyStep => ({
	kind: "property",
	index,
	property,
	raw: { type: "Enum", value },
	label,
});

describe("a group of property changes in the history", () => {
	it("is one step, undone last first and redone first first", async () => {
		const group = grouped(
			[prop(4, "Material", 256, "Wall.Material"), prop(4, "MaterialVariantSerialized", 0, "v")],
			"Wall.MaterialVariant",
		);
		expect(group?.kind).toBe("group");
		let h = recorded(seen(EMPTY, "s0"), group, "s1");
		expect(h.undo).toHaveLength(1);

		const sent: string[] = [];
		const send = async (stamp: string, step: PropertyStep) => {
			sent.push(`${stamp}:${step.property}`);
			const next = `${stamp}+`;
			return { stamp: next, inverse: { ...step, label: `undo ${step.property}` } };
		};
		const undo = taken(h, "undo")!;
		const back = await sendGroup(undo.step as Extract<PlaceStep, { kind: "group" }>, "s1", send);
		expect(sent).toEqual(["s1:MaterialVariantSerialized", "s1+:Material"]);
		expect(back.stamps).toEqual(["s1+", "s1++"]);
		h = applied(undo.rest, "undo", back.inverse, back.stamp);
		expect(h.undo).toEqual([]);
		expect(h.redo).toHaveLength(1);
		expect(h.redo[0].label).toBe("Wall.MaterialVariant");

		sent.length = 0;
		const redo = taken(h, "redo")!;
		const again = await sendGroup(redo.step as Extract<PlaceStep, { kind: "group" }>, "s1++", send);
		// Redone in the order first made: Material, then the variant.
		expect(sent).toEqual(["s1++:Material", "s1+++:MaterialVariantSerialized"]);
		h = applied(redo.rest, "redo", again.inverse, again.stamp);
		expect(h.undo).toHaveLength(1);
		expect(h.redo).toEqual([]);
	});

	it("is the one step alone for one change, and nothing to undo when one has no undo", () => {
		const one = prop(1, "Material", 256, "a");
		expect(grouped([one], "x")).toBe(one);
		expect(grouped([one, null], "x")).toBeNull();
		expect(grouped([], "x")).toBeNull();
	});
});

describe("picking a MaterialVariant through the routes", () => {
	let root = "";
	afterEach(async () => {
		if (root) await rm(root, { recursive: true, force: true });
	});

	type Info = { index: number; properties: { name: string; value: string; edit?: unknown }[] };
	type Written = { stamp: string; instance: Info; undo?: { property: string; raw: unknown } };
	type Tree = { stamp: string; outline: { nodes: [number, string, number, number][] } };

	it("lists the variant, and a Material and MaterialVariant change undo and redo as one", async () => {
		root = await mkdtemp(path.join(os.tmpdir(), "roswaal-variant-"));
		await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
		// A MaterialVariant for Slate in MaterialService, as Studio would save one.
		const blank = blankPlaceBytes();
		const service = readRbx(blank).roots.find((r) => r.className === "MaterialService")!;
		const { bytes: withVariant } = changeInstances(blank, {
			kind: "add",
			parent: service.ref!,
			className: "MaterialVariant",
			name: "Worn Slate",
		});
		const bytes = withProperty(
			withVariant,
			readRbx(withVariant),
			"MaterialVariant",
			"BaseMaterial",
			{
				type: "Enum",
				value: material("Slate"),
			},
		);
		await writeFile(path.join(root, "place.rbxl"), bytes);
		await mkdir(path.join(root, ".roswaal"), { recursive: true });
		const session = new ApiSession({});
		await session.openAt(root);
		const post = (route: string, body: object) => session.handle("POST", route, { body });
		const at = (t: Tree, name: string) => t.outline.nodes.findIndex(([, n]) => n === name);

		const tree = (await session.handle("GET", "/place")) as Tree;
		const part = at(tree, "Baseplate");
		const shown = (await session.handle("GET", "/place/instance", {
			query: { stamp: tree.stamp, index: String(part) },
		})) as Info;
		const row = shown.properties.find((p) => p.name === "MaterialVariant");
		expect(row?.edit).toMatchObject({
			stored: "MaterialVariantSerialized",
			variants: [{ name: "Worn Slate", material: material("Slate"), materialName: "Slate" }],
		});
		const valueOf = (info: Info, name: string) =>
			info.properties.find((p) => p.name === name)?.value;
		const materialBefore = valueOf(shown, "Material");
		expect(materialBefore).not.toBe("Slate (800)");

		// What Properties writes: Material, then the variant, each with its undo.
		const first = (await post("/place/property", {
			stamp: tree.stamp,
			index: part,
			property: "Material",
			value: material("Slate"),
		})) as Written;
		const second = (await post("/place/property", {
			stamp: first.stamp,
			index: part,
			property: "MaterialVariantSerialized",
			value: "Worn Slate",
		})) as Written;
		expect(valueOf(second.instance, "Material")).toBe("Slate (800)");
		expect(valueOf(second.instance, "MaterialVariant")).toBe("Worn Slate");
		const step = (w: Written, label: string): PropertyStep => ({
			kind: "property",
			index: w.instance.index,
			...(w.undo as { property: string; raw: PropertyStep["raw"] }),
			label,
		});
		let h = recorded(
			seen(EMPTY, tree.stamp),
			grouped([step(first, "Material"), step(second, "MaterialVariant")], "MaterialVariant"),
			second.stamp,
		);

		let last: Written | null = null;
		const send = async (stamp: string, s: PropertyStep) => {
			last = (await post("/place/property", {
				stamp,
				index: s.index,
				property: s.property,
				raw: s.raw,
			})) as Written;
			return { stamp: last.stamp, inverse: step(last, s.label) };
		};
		const undo = taken(h, "undo")!;
		const back = await sendGroup(
			undo.step as Extract<PlaceStep, { kind: "group" }>,
			h.stamp!,
			send,
		);
		h = applied(undo.rest, "undo", back.inverse, back.stamp);
		expect(valueOf(last!.instance, "Material")).toBe(materialBefore);
		expect(valueOf(last!.instance, "MaterialVariant")).toBe("");

		const redo = taken(h, "redo")!;
		const again = await sendGroup(
			redo.step as Extract<PlaceStep, { kind: "group" }>,
			h.stamp!,
			send,
		);
		h = applied(redo.rest, "redo", again.inverse, again.stamp);
		expect(valueOf(last!.instance, "Material")).toBe("Slate (800)");
		expect(valueOf(last!.instance, "MaterialVariant")).toBe("Worn Slate");
		expect(h.undo).toHaveLength(1);
		expect(h.undo[0].kind).toBe("group");
	});
});
