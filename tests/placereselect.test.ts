/**
 * What an undo or a redo of the place picks (placeReselect.ts): the instance
 * a step changed, by what its answer says that instance is now, and nothing
 * where the answer does not say. Then the same against the routes, whose
 * answers are where the numbers come from.
 */

import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import type { PlaceInstanceChange } from "../src/app/api.js";
import type { PlaceStep, PropertyStep } from "../src/app/placeHistory.js";
import { movedItems, selectionAfterStep } from "../src/app/placeReselect.js";
import { blankPlaceBytes } from "../src/core/rbx/blankPlace.js";
import { pathOf } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { changeInstances, type InstanceChange } from "../src/core/rbx/instances.js";
import { ApiSession } from "../src/server/routes.js";

type Node = [number, string, number, number];

/**
 * 0 Workspace
 * 1   Car (Model)
 * 2     Body
 * 3     Wheels (Model)
 * 4       Wheel
 * 5   Part
 * 6   Part
 * 7 Lighting
 */
const NODES: Node[] = [
	[0, "Workspace", -1, 0],
	[1, "Car", 0, 0],
	[2, "Body", 1, 0],
	[1, "Wheels", 1, 0],
	[2, "Wheel", 3, 0],
	[2, "Part", 0, 0],
	[2, "Part", 0, 0],
	[3, "Lighting", -1, 0],
];

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];

const value = (index: number, property = "Transparency"): PropertyStep => ({
	kind: "property",
	index,
	property,
	raw: { type: "Float32", value: 0 },
	label: `${property}`,
});

const tree = (
	change: PlaceInstanceChange,
	copyOf?: number,
): Extract<PlaceStep, { kind: "instance" }> => ({
	kind: "instance",
	change,
	label: change.kind,
	...(copyOf === undefined ? {} : { copyOf }),
});

const frames = (...indices: number[]): PlaceInstanceChange => ({
	kind: "frames",
	index: indices[0] ?? 0,
	sets: indices.map((index) => ({
		index,
		property: NODES[index]?.[0] === 1 ? "WorldPivotData" : "CFrame",
		position: [0, 0, 0],
		rotation: IDENTITY,
	})),
});

const restore = (index: number): PlaceInstanceChange => ({ kind: "restore", index, tree: [] });

describe("what an undo or a redo picks", () => {
	it("picks the instance a value, an attribute or a tag was put back on", () => {
		expect(selectionAfterStep(value(5), { instances: [5] }, NODES)).toEqual([5]);
		expect(selectionAfterStep(value(6, "Attributes"), { instances: [6] }, NODES)).toEqual([6]);
		expect(selectionAfterStep(value(6, "Tags"), { instances: [6] }, NODES)).toEqual([6]);
	});

	it("follows a Name put back to where the answer says it sorts its instance", () => {
		// "Zed" back to "Body": it was last in the Car, and is first again.
		expect(selectionAfterStep(value(4, "Name"), { instances: [2] }, NODES)).toEqual([2]);
	});

	it("leaves what is picked where a value's answer is not of the instance the step named", () => {
		// Only a Name moves an instance among the numbers.
		expect(selectionAfterStep(value(5), { instances: [6] }, NODES)).toBeNull();
		expect(selectionAfterStep(value(5), {}, NODES)).toBeNull();
		expect(selectionAfterStep(value(5), { instances: [] }, NODES)).toBeNull();
		expect(selectionAfterStep(value(5), { instances: [5, 5] }, NODES)).toBeNull();
		// Nor one the outline does not hold: it is not the outline the answer is of.
		expect(selectionAfterStep(value(9), { instances: [9] }, NODES)).toBeNull();
		expect(selectionAfterStep(value(5, "Name"), { instances: [-1] }, NODES)).toBeNull();
		expect(selectionAfterStep(value(5, "Name"), { instances: [1.5] }, NODES)).toBeNull();
	});

	it("picks the instance of several values put back as one", () => {
		const group: PlaceStep = {
			kind: "group",
			label: "Material",
			steps: [value(5, "Material"), value(5, "MaterialVariantSerialized")],
		};
		expect(selectionAfterStep(group, { instances: [5, 5] }, NODES)).toEqual([5]);
		// On two instances: each, in the order the group was made.
		const two: PlaceStep = { kind: "group", label: "g", steps: [value(5), value(6)] };
		expect(selectionAfterStep(two, { instances: [6, 5] }, NODES)).toEqual([5, 6]);
		// Answered in part, or from another instance: not known.
		expect(selectionAfterStep(group, { instances: [5] }, NODES)).toBeNull();
		expect(selectionAfterStep(two, { instances: [5, 6] }, NODES)).toBeNull();
		expect(selectionAfterStep({ ...group, steps: [] }, { instances: [] }, NODES)).toBeNull();
	});

	it("follows a group with a Name in it only where it is all one instance's", () => {
		const one: PlaceStep = {
			kind: "group",
			label: "g",
			steps: [value(4), value(4, "Name")],
		};
		// Sent last first: the Name's answer, then the value's, by the number the Name left it.
		expect(selectionAfterStep(one, { instances: [2, 2] }, NODES)).toEqual([2]);
		const two: PlaceStep = { kind: "group", label: "g", steps: [value(5), value(4, "Name")] };
		expect(selectionAfterStep(two, { instances: [2, 5] }, NODES)).toBeNull();
	});

	it("picks the parts a drag moved, and a Model for the parts in it", () => {
		expect(movedItems(frames(5, 6), NODES)).toEqual([5, 6]);
		// A Model dragged: its pivot, and every part's CFrame under it, a Model's inside it too.
		expect(movedItems(frames(2, 4, 3, 1), NODES)).toEqual([1]);
		expect(movedItems(frames(1, 2, 3, 4, 6), NODES)).toEqual([1, 6]);
		// The parts alone, their Model not moved as one: the parts.
		expect(movedItems(frames(2, 4), NODES)).toEqual([2, 4]);
		expect(
			movedItems(
				{ kind: "transform", index: 5, items: [6, 5], by: { position: [], rotation: [] } },
				NODES,
			),
		).toEqual([6, 5]);
		expect(selectionAfterStep(tree(frames(5, 6)), {}, NODES)).toEqual([5, 6]);
	});

	it("picks what the drag's step says was dragged, where its frames do not say a Model was", () => {
		// The Car has no pivot stored: its frames are its parts' alone.
		expect(movedItems(frames(2, 4), NODES, [1])).toEqual([1]);
		expect(selectionAfterStep({ ...tree(frames(2, 4)), moved: [1, 6] }, {}, NODES)).toEqual([1, 6]);
		// A part dragged with the Model it is in moved once, with it.
		expect(movedItems(frames(2, 4), NODES, [2, 1])).toEqual([1]);
		expect(movedItems(frames(2, 4), NODES, [1, 9])).toBeNull();
		expect(movedItems(frames(2, 4), NODES, [])).toBeNull();
	});

	it("picks none of a drag's parts where one is not in the outline", () => {
		expect(movedItems(frames(5, 8), NODES)).toBeNull();
		expect(movedItems(frames(), NODES)).toBeNull();
		expect(movedItems({ kind: "delete", index: 5 }, NODES)).toBeNull();
		expect(selectionAfterStep(tree(frames(5, 8)), {}, NODES)).toBeNull();
	});

	it("picks what was put back, made again or moved, by the answer's index", () => {
		// The step's own numbers are the place's before it: the answer's are the ones to pick by.
		expect(selectionAfterStep(tree(restore(0)), { index: 5 }, NODES)).toEqual([5]);
		expect(
			selectionAfterStep(tree({ kind: "move", index: 2, parent: 0 }), { index: 6 }, NODES),
		).toEqual([6]);
		expect(selectionAfterStep(tree({ kind: "duplicate", index: 5 }), { index: 6 }, NODES)).toEqual([
			6,
		]);
		expect(
			selectionAfterStep(
				tree({ kind: "add", index: 0, className: "Part", name: "Part" }),
				{ index: 5 },
				NODES,
			),
		).toEqual([5]);
		// No index answered, or one out of the outline: not known.
		expect(selectionAfterStep(tree(restore(0)), {}, NODES)).toBeNull();
		expect(selectionAfterStep(tree(restore(0)), { index: 8 }, NODES)).toBeNull();
	});

	it("picks the instance one taken away was in, by the answer's undo", () => {
		// An add undone: the step named what to delete by the old numbers; its
		// undo names the parent by the new.
		expect(
			selectionAfterStep(tree({ kind: "delete", index: 7 }), { undo: restore(1) }, NODES),
		).toEqual([1]);
		// Without an undo, or with one that is not a restore, nothing says where it was.
		expect(selectionAfterStep(tree({ kind: "delete", index: 7 }), {}, NODES)).toBeNull();
		expect(
			selectionAfterStep(
				tree({ kind: "delete", index: 7 }),
				{ undo: { kind: "delete", index: 1 } },
				NODES,
			),
		).toBeNull();
		expect(
			selectionAfterStep(tree({ kind: "delete", index: 7 }), { undo: restore(8) }, NODES),
		).toBeNull();
	});

	it("picks the original where a copy is taken away, and its parent where that is not sure", () => {
		// Part 5 was copied; the copy gone, the place is numbered as before it.
		expect(
			selectionAfterStep(tree({ kind: "delete", index: 6 }, 5), { undo: restore(0) }, NODES),
		).toEqual([5]);
		// What is at the original's number is not a sibling of the copy: the parent.
		expect(
			selectionAfterStep(tree({ kind: "delete", index: 6 }, 2), { undo: restore(0) }, NODES),
		).toEqual([0]);
		expect(
			selectionAfterStep(tree({ kind: "delete", index: 6 }, 40), { undo: restore(0) }, NODES),
		).toEqual([0]);
		// The copy put back is picked as anything put back is.
		expect(selectionAfterStep(tree(restore(0), 5), { index: 6 }, NODES)).toEqual([6]);
	});
});

describe("what an undo picks, by the routes' answers", () => {
	let root = "";
	afterEach(async () => {
		if (root) await rm(root, { recursive: true, force: true });
	});

	type Tree = {
		stamp: string;
		outline: { nodes: Node[] };
		index?: number;
		undo?: PlaceInstanceChange;
	};
	type Written = {
		stamp: string;
		instance: { index: number; path: string[] };
		undo?: { property: string; raw: PropertyStep["raw"] };
	};

	/** A place with a Model of two parts, Hull, and a part beside it, Mast. */
	async function open() {
		root = await mkdtemp(path.join(os.tmpdir(), "roswaal-reselect-"));
		await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
		let bytes = blankPlaceBytes();
		const add = (under: string, className: string, name: string) => {
			const parent = readRbx(bytes).instances.find((i) => pathOf(i).join("/") === under);
			const change: InstanceChange = { kind: "add", parent: parent!.ref!, className, name };
			bytes = changeInstances(bytes, change).bytes;
		};
		add("Workspace", "Model", "Hull");
		add("Workspace/Hull", "Part", "Bow");
		add("Workspace/Hull", "Part", "Stern");
		add("Workspace", "Part", "Mast");
		await writeFile(path.join(root, "place.rbxl"), bytes);
		const session = new ApiSession({});
		await session.openAt(root);
		const first = (await session.handle("GET", "/place")) as Tree;
		const post = <T>(route: string, body: object) =>
			session.handle("POST", route, { body }) as Promise<T>;
		const at = (t: Tree, name: string, nth = 0) =>
			t.outline.nodes.flatMap(([, n], i) => (n === name ? [i] : []))[nth] ?? -1;
		/** Sends a tree step as the page does, and answers what it picks with the place after it. */
		const stepped = async (stamp: string, step: Extract<PlaceStep, { kind: "instance" }>) => {
			const answer = await post<Tree>("/place/instance", { stamp, ...step.change });
			return {
				answer,
				picked: selectionAfterStep(step, answer, answer.outline.nodes),
				inverse: { ...step, change: answer.undo! },
			};
		};
		return { first, post, at, stepped };
	}

	it("picks the parent when an add is undone, and what was added when it is made again", async () => {
		const { first, post, at, stepped } = await open();
		const added = await post<Tree>("/place/instance", {
			stamp: first.stamp,
			kind: "add",
			index: at(first, "Hull"),
			className: "Part",
			name: "Anchor",
		});
		// "Anchor" sorts first in Hull: Bow and Stern are numbered anew.
		expect(added.index).toBe(at(added, "Anchor"));
		expect(at(added, "Bow")).not.toBe(at(first, "Bow"));
		const undo: PlaceStep = { kind: "instance", change: added.undo!, label: "Add Part" };
		const undone = await stepped(added.stamp, undo);
		expect(undone.picked).toEqual([at(undone.answer, "Hull")]);
		const redone = await stepped(undone.answer.stamp, undone.inverse);
		expect(redone.picked).toEqual([at(redone.answer, "Anchor")]);
		// And undone again, as the first time.
		const again = await stepped(redone.answer.stamp, redone.inverse);
		expect(again.picked).toEqual([at(again.answer, "Hull")]);
	});

	it("picks what a deletion's undo puts back, though it numbers the place anew", async () => {
		const { first, post, at, stepped } = await open();
		const deleted = await post<Tree>("/place/instance", {
			stamp: first.stamp,
			kind: "delete",
			index: at(first, "Hull"),
		});
		expect(at(deleted, "Mast")).not.toBe(at(first, "Mast"));
		const undone = await stepped(deleted.stamp, {
			kind: "instance",
			change: deleted.undo!,
			label: "Delete Hull",
		});
		expect(undone.picked).toEqual([at(undone.answer, "Hull")]);
		// Deleted again: Workspace, where it was.
		const redone = await stepped(undone.answer.stamp, undone.inverse);
		expect(redone.picked).toEqual([at(redone.answer, "Workspace")]);
	});

	it("picks the original when a duplicate is undone, and the copy when it is made again", async () => {
		const { first, post, at, stepped } = await open();
		const original = at(first, "Mast");
		const copied = await post<Tree>("/place/instance", {
			stamp: first.stamp,
			kind: "duplicate",
			index: original,
		});
		const copy = copied.index!;
		expect(copied.outline.nodes[copy][1]).toBe("Mast");
		const undone = await stepped(copied.stamp, {
			kind: "instance",
			change: copied.undo!,
			label: "Duplicate Mast",
			copyOf: original,
		});
		expect(undone.answer.outline.nodes).toEqual(first.outline.nodes);
		expect(undone.picked).toEqual([original]);
		const redone = await stepped(undone.answer.stamp, undone.inverse);
		expect(redone.picked).toEqual([redone.answer.index]);
		expect(redone.answer.index).toBe(copy);
		const again = await stepped(redone.answer.stamp, redone.inverse);
		expect(again.picked).toEqual([original]);
	});

	it("picks what a move back moved, where it is now", async () => {
		const { first, post, at, stepped } = await open();
		const moved = await post<Tree>("/place/instance", {
			stamp: first.stamp,
			kind: "move",
			index: at(first, "Mast"),
			parent: at(first, "Hull"),
		});
		const undone = await stepped(moved.stamp, {
			kind: "instance",
			change: moved.undo!,
			label: "Move Mast",
		});
		expect(undone.picked).toEqual([at(undone.answer, "Mast")]);
		expect(undone.answer.outline.nodes[undone.picked![0]][2]).toBe(at(undone.answer, "Workspace"));
		const redone = await stepped(undone.answer.stamp, undone.inverse);
		expect(redone.picked).toEqual([at(redone.answer, "Mast")]);
		expect(redone.answer.outline.nodes[redone.picked![0]][2]).toBe(at(redone.answer, "Hull"));
	});

	it("picks a Model dragged as the Model, and a part as the part", async () => {
		const { first, post, at, stepped } = await open();
		const items = [at(first, "Hull"), at(first, "Mast")];
		const dragged = await post<Tree>("/place/instance", {
			stamp: first.stamp,
			kind: "transform",
			index: items[0],
			items,
			by: { position: [0, 4, 0], rotation: IDENTITY },
		});
		expect(dragged.undo?.kind).toBe("frames");
		// A drag numbers nothing anew: what was dragged is where it was.
		expect(dragged.outline.nodes).toEqual(first.outline.nodes);
		const undone = await stepped(dragged.stamp, {
			kind: "instance",
			change: dragged.undo!,
			label: "Drag Hull",
			moved: items,
		});
		expect(undone.picked).toEqual(items);
		const redone = await stepped(undone.answer.stamp, undone.inverse);
		expect(redone.picked).toEqual(items);
		// Hull has no pivot stored, so the frames alone name its parts, not it.
		const { moved: _moved, ...bare } = redone.inverse;
		const plain = await stepped(redone.answer.stamp, bare);
		expect(plain.picked).toEqual([at(first, "Bow"), at(first, "Stern"), at(first, "Mast")]);
	});

	it("picks the instance of a value put back, and follows a Name put back", async () => {
		const { first, post, at } = await open();
		const nodes = first.outline.nodes;
		const set = await post<Written>("/place/property", {
			stamp: first.stamp,
			index: at(first, "Mast"),
			property: "Transparency",
			value: 0.5,
		});
		const back: PropertyStep = {
			kind: "property",
			index: set.instance.index,
			...set.undo!,
			label: "Mast.Transparency",
		};
		const undone = await post<Written>("/place/property", {
			stamp: set.stamp,
			index: back.index,
			property: back.property,
			raw: back.raw,
		});
		expect(selectionAfterStep(back, { instances: [undone.instance.index] }, nodes)).toEqual([
			at(first, "Mast"),
		]);

		// Stern named "Aft" sorts before Bow; its undo sorts it after again.
		const renamed = await post<Written>("/place/property", {
			stamp: undone.stamp,
			index: at(first, "Stern"),
			property: "Name",
			value: "Aft",
		});
		expect(renamed.instance.index).toBe(at(first, "Bow"));
		const name: PropertyStep = {
			kind: "property",
			index: renamed.instance.index,
			...renamed.undo!,
			label: "Stern.Name",
		};
		const named = await post<Written>("/place/property", {
			stamp: renamed.stamp,
			index: name.index,
			property: name.property,
			raw: name.raw,
		});
		expect(named.instance.path).toEqual(["Workspace", "Hull", "Stern"]);
		expect(selectionAfterStep(name, { instances: [named.instance.index] }, nodes)).toEqual([
			at(first, "Stern"),
		]);
	});
});
