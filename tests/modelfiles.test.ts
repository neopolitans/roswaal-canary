/**
 * Model files, out of a place and into one: what is in them, what a place
 * holds after one is put in, and that undoing it leaves the place as it was.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { CFrameValue, RbxDocument, RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx, walk } from "../src/core/rbx/index.js";
import { changeInstances } from "../src/core/rbx/instances.js";
import { isModelFile, modelBox, placeModel, readModel, writeModel } from "../src/core/rbx/model.js";
import { convertPlace, writeBinaryPlace } from "../src/core/rbx/serialize.js";

// A whole place is written and read again in each: some seconds on a computer that has other things to do.
vi.setConfig({ testTimeout: 30_000 });

const file = (path: string) => new Uint8Array(readFileSync(path));
const PLACE = file("examples/cliffside-haven/place.rbxl");
const workspaceOf = (doc: RbxDocument) => doc.roots.find((r) => r.className === "Workspace")!;
const named = (inst: RbxInstance, name: string) => inst.children.find((c) => c.name === name)!;
const count = (roots: RbxInstance[]) => [...walk(roots)].length;
const value = (inst: RbxInstance, name: string) => inst.props.get(name)?.value;

/** A model as Rojo or a person writes one: only the properties that matter to it. */
const SPARSE = new TextEncoder().encode(`<roblox version="4">
	<Item class="Part" referent="A">
		<Properties><string name="Name">Slab</string>
			<Vector3 name="size"><X>8</X><Y>1</Y><Z>8</Z></Vector3>
			<BinaryString name="AttributesSerialize"></BinaryString></Properties>
		<Item class="ObjectValue" referent="B">
			<Properties><string name="Name">Points</string><Ref name="Value">A</Ref></Properties>
		</Item>
	</Item>
</roblox>`);

/** A value with its numbers as the 32-bit floats they are, however many digits a text file gives. */
const floats = (v: unknown): unknown =>
	typeof v === "number"
		? Math.fround(v) + 0
		: Array.isArray(v)
			? v.map(floats)
			: v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype
				? Object.fromEntries(Object.entries(v).map(([k, one]) => [k, floats(one)]))
				: v;

/** Cliffside Haven's decks: a folder of tiles. */
const decksOf = (doc: ReturnType<typeof readRbx>) =>
	["CliffsideHaven", "House", "Decks"].reduce(named, workspaceOf(doc));

/** `model` put into Workspace of `place`, and the reading of what that makes. */
function put(place: Uint8Array, model: Uint8Array, fileName = "Model.rbxm") {
	const before = readRbx(place);
	const { tree, leftOut } = readModel(model, fileName, before.format);
	const made = changeInstances(place, {
		kind: "restore",
		fresh: true,
		parent: workspaceOf(before).ref!,
		tree,
	});
	const after = readRbx(made.bytes);
	const inst = after.instances.find((one) => one.ref === made.ref)!;
	return { before, after, inst, made, leftOut };
}

describe("a model file", () => {
	it("is told by its name", () => {
		expect(["a.rbxm", "B.RBXMX"].every(isModelFile)).toBe(true);
		expect(["a.rbxl", "a.rbxm.txt", "rbxm"].some(isModelFile)).toBe(false);
	});

	it("holds what was picked and what is in it, once each", () => {
		const house = decksOf(readRbx(PLACE));
		const tile = house.children.find((c) => c.className === "Model")!;
		const bytes = writeModel([tile, tile.children[0], house.children[1]]);
		const model = readRbx(bytes);
		expect(model.roots.map((r) => r.name)).toEqual([tile.name, house.children[1].name]);
		expect(count(model.roots)).toBe(count([tile, house.children[1]]));
	});

	it("is never a service", () => {
		expect(() => writeModel([workspaceOf(readRbx(PLACE))])).toThrow(/service/);
	});
});

describe.each([
	["a binary place", PLACE],
	["an XML place", convertPlace(writeSmall(), "rbxlx").bytes],
])("a model put into %s", (_kind, place) => {
	const house = decksOf(readRbx(PLACE));
	const tile = house.children.find((c) => c.className === "Model")!;

	it("keeps every value it had, with ids of its own", () => {
		const { before, after, inst } = put(place, writeModel([tile]));
		expect(count(after.roots)).toBe(count(before.roots) + count([tile]));
		expect(inst.parent?.className).toBe("Workspace");
		const [was, is] = [[...walk([tile])], [...walk([inst])]];
		was.forEach((one, i) => {
			expect(is[i].name).toBe(one.name);
			for (const key of ["CFrame", "size", "Color3uint8", "Material", "AttributesSerialize"])
				if (one.props.has(key))
					expect(floats(value(is[i], key)), `${one.name}.${key}`).toEqual(floats(value(one, key)));
		});
		const ids = is.map((one) => value(one, "UniqueId")).filter((id) => id !== undefined);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it("goes where it is put by whole studs, everything in it together", () => {
		const { tree } = readModel(writeModel([tile]), "Tile.rbxm", "binary");
		const before = [...walk([tree])].map((one) => value(one, "CFrame") as CFrameValue | undefined);
		const box = modelBox(tree)!;
		expect(box.size.every((v) => v > 0 && v <= 8.1)).toBe(true);
		placeModel(tree, [100.4, 20, -7]);
		const moved = modelBox(tree)!;
		[100.4, 20, -7].forEach((v, a) =>
			expect(Math.abs(moved.centre[a] - v)).toBeLessThanOrEqual(0.5001),
		);
		const by = new Set<string>();
		[...walk([tree])].forEach((one, i) => {
			const [was, is] = [before[i], value(one, "CFrame") as CFrameValue | undefined];
			if (was && is) by.add(is.position.map((v, a) => (v - was.position[a]).toFixed(4)).join());
		});
		expect(by.size).toBe(1);
		for (const v of [...by][0].split(",")) expect(Number(v) % 1).toBeCloseTo(0, 4);
	});

	it("takes what a fresh one starts with where the file says nothing", () => {
		const { inst } = put(place, SPARSE, "Slab.rbxmx");
		expect(inst.name).toBe("Slab");
		expect(value(inst, "CanCollide")).toBe(true);
		expect(value(inst, "size")).toEqual([8, 1, 8]);
		// A reference inside the model points inside it still.
		expect(value(inst.children[0], "Value")).toBe(inst);
	});

	it("comes in a Folder named for the file where several are at its top", () => {
		const two = writeModel(house.children.slice(0, 2));
		const { inst } = put(place, two, "Two tiles.rbxm");
		expect([inst.className, inst.name]).toEqual(["Folder", "Two tiles"]);
		expect(inst.children.map((c) => c.name)).toEqual(house.children.slice(0, 2).map((c) => c.name));
	});

	it("is taken out whole by an undo, the rest as it was", { timeout: 30_000 }, () => {
		const { before, made } = put(place, writeModel([tile]));
		expect(made.undo.kind).toBe("delete");
		if (made.undo.kind !== "delete") return;
		const back = readRbx(
			changeInstances(made.bytes, { ...made.undo, target: made.undo.target.ref! }).bytes,
		);
		const [was, is] = [[...walk(before.roots)], [...walk(back.roots)]];
		expect(is.length).toBe(was.length);
		was.forEach((one, i) => {
			expect(is[i].name).toBe(one.name);
			expect(floats(value(is[i], "CFrame"))).toEqual(floats(value(one, "CFrame")));
		});
	});
});

/** A place of a few parts, for the XML half: the whole one is large as text. */
function writeSmall(): Uint8Array {
	const doc = readRbx(PLACE);
	const decks = decksOf(doc);
	decks.children.splice(2);
	// Its folders hold nothing else.
	for (let one = decks; one.parent && one.parent.className === "Folder"; one = one.parent)
		one.parent.children = [one];
	const terrain = named(workspaceOf(doc), "Terrain");
	workspaceOf(doc).children.splice(workspaceOf(doc).children.indexOf(terrain), 1);
	doc.instances = [...walk(doc.roots)];
	return writeBinaryPlace(doc);
}
