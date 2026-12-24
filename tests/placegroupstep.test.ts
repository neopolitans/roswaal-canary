/**
 * What the editor does with a group, an ungroup and the undo of each: the
 * change it sends, the step it keeps, what is picked, and where everything
 * open or picked in DataModel went. Against the routes, whose answers are
 * where the numbers come from.
 */

import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { numberedChange } from "../src/app/addChild.js";
import type { PlaceArranged, PlaceInstanceChange } from "../src/app/api.js";
import { followArranged, followTrees } from "../src/app/placeFollow.js";
import {
	groupChange,
	groupLabel,
	groupStep,
	pickedAfter,
	pickedKey,
	ungroups,
} from "../src/app/placeGroup.js";
import { type InstanceStep, inverseOf } from "../src/app/placeHistory.js";
import { renumbers } from "../src/app/placeQueue.js";
import { selectionAfterStep } from "../src/app/placeReselect.js";
import { blankPlace } from "../src/core/rbx/blankPlace.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { writeBinaryPlace } from "../src/core/rbx/serialize.js";
import { ApiSession, type LoadedPlace } from "../src/server/routes.js";

let root = "";
afterEach(async () => {
	if (root) await rm(root, { recursive: true, force: true });
	root = "";
});

type Tree = {
	stamp: string;
	outline: {
		classes: string[];
		nodes: [number, string, number, number][];
		roswaal?: Record<number, string>;
	};
	index?: number;
	undo?: PlaceInstanceChange;
} & Partial<PlaceArranged>;

/** A Model Hull of parts and a Model Deck, with parts and a Folder beside it, many of one name. */
async function open() {
	const doc = blankPlace();
	const ws = doc.roots.find((r) => r.className === "Workspace")!;
	let n = 0;
	const make = (className: string, name: string, parent: RbxInstance) => {
		const inst: RbxInstance = {
			className,
			name,
			parent,
			children: [],
			service: false,
			props: new Map([
				["Name", { type: "String", value: new TextEncoder().encode(name) }],
				["UniqueId", { type: "UniqueId", value: (++n).toString(16).padStart(32, "0") }],
			]),
		};
		parent.children.push(inst);
		doc.instances.push(inst);
		return inst;
	};
	const hull = make("Model", "Hull", ws);
	for (const name of ["Plate", "Plate", "Plate", "Bolt"]) make("Part", name, hull);
	const deck = make("Model", "Deck", hull);
	for (const name of ["Plank", "Plank"]) make("Part", name, deck);
	const props = make("Folder", "Props", ws);
	for (const name of ["Crate", "Zone", "Plate"]) make("Part", name, props);
	for (const name of ["Plate", "Zebra", "Apple"]) make("Part", name, ws);
	root = await mkdtemp(path.join(os.tmpdir(), "roswaal-groupstep-"));
	await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
	await writeFile(path.join(root, "place.rbxl"), writeBinaryPlace(doc));
	const session = new ApiSession({});
	await session.openAt(root);
	const tree = (await session.handle("GET", "/place")) as Tree;
	const send = (stamp: string, change: PlaceInstanceChange) =>
		session.handle("POST", "/place/instance", { body: { stamp, ...change } }) as Promise<Tree>;
	/** Each instance by the id it keeps, in the outline's order. */
	const ids = () =>
		(session as unknown as { place: LoadedPlace }).place.order.map(
			(inst) => inst.props.get("UniqueId")?.value ?? inst.className,
		);
	const find = (t: Tree, name: string, nth = 0) =>
		t.outline.nodes.flatMap(([, one], i) => (one === name ? [i] : []))[nth];
	return { tree, send, ids, find };
}

const arrangedOf = ({ made, removed, moved }: Tree): PlaceArranged => ({
	made: made!,
	removed: removed!,
	moved: moved!,
});

describe("a group in the editor", () => {
	it("follows every instance to where it went, there and back", async () => {
		const { tree, send, ids, find } = await open();
		const picks: [string, (t: Tree) => number[]][] = [
			["group", (t) => [find(t, "Plate", 1), find(t, "Plank"), find(t, "Zebra")]],
			["groupFolder", (t) => [find(t, "Deck"), find(t, "Plank"), find(t, "Bolt")]],
			["group", (t) => [find(t, "Hull"), find(t, "Props"), find(t, "Apple")]],
			["ungroup", (t) => [find(t, "Hull")]],
			["ungroup", (t) => [find(t, "Props"), find(t, "Folder")]],
		];
		let now = tree;
		const undos: { step: InstanceStep; before: Tree }[] = [];
		/** Every instance of `before` found in `after`, by the ids each has. */
		const held = (before: Tree, was: unknown[], after: Tree) => {
			const is = ids();
			const how = arrangedOf(after);
			const follow = followArranged(before.outline.nodes, after.outline.nodes, how)!;
			expect(follow).not.toBeNull();
			was.forEach((id, i) => {
				const at = follow(i);
				if (how.removed.includes(i)) expect(at).toBeUndefined();
				else expect(is[at!]).toBe(id);
			});
			const change = { kind: "arrange" as const, index: 0 };
			const nodes = after.outline.nodes;
			const same = followTrees(before.outline.nodes, [
				{ change, nodes, made: after.index, arranged: how },
			]);
			expect(was.map((_, i) => same!(i))).toEqual(was.map((_, i) => follow(i)));
		};
		for (const [action, picked] of picks) {
			const items = picked(now);
			const was = ids();
			const before = now;
			now = await send(now.stamp, groupChange(action as never, items));
			held(before, was, now);
			undos.push({ step: groupStep(now.undo, items, now, "x")!, before });
		}
		const redos: { step: InstanceStep; before: Tree }[] = [];
		for (const { step, before } of undos.reverse()) {
			expect(renumbers(step)).toBe(true);
			const [was, from] = [ids(), now];
			now = await send(now.stamp, step.change);
			held(from, was, now);
			expect(now.outline).toEqual(before.outline);
			// What was picked before it is picked again.
			expect(selectionAfterStep(step, now, now.outline.nodes)).toEqual(step.picks!.to);
			redos.push({ step: inverseOf(step, now.undo!), before: from });
		}
		for (const { step, before } of redos.reverse()) {
			now = await send(now.stamp, step.change);
			expect(now.outline).toEqual(before.outline);
			expect(selectionAfterStep(step, now, now.outline.nodes)).toEqual(pickedAfter(now));
		}
	});

	it("says nothing of two versions that do not differ by it", async () => {
		const { tree, send, find } = await open();
		const answer = await send(tree.stamp, groupChange("group", [find(tree, "Zebra")]));
		const [a, b, how] = [tree.outline.nodes, answer.outline.nodes, arrangedOf(answer)];
		expect(followArranged(a, b, { ...how, made: [] })).toBeNull();
		expect(followArranged(a, a, how)).toBeNull();
		expect(followArranged(a, b, { ...how, moved: { from: [0], to: [1] } })).toBeNull();
	});

	it("sends one change for all that is picked, and says what it was", () => {
		expect(groupChange("group", [4, 2])).toEqual({
			kind: "group",
			index: 4,
			items: [4, 2],
			className: "Model",
		});
		const folder = groupChange("groupFolder", [4]);
		expect(folder).toMatchObject({ kind: "group", className: "Folder" });
		expect(groupChange("ungroup", [4])).toEqual({ kind: "ungroup", index: 4, items: [4] });
		expect(groupLabel(folder, ["Hull"])).toBe("Group Hull as Folder");
		expect(groupLabel(groupChange("group", [4, 2]), ["A", "B"])).toBe("Group 2 instances");
		expect(groupLabel(groupChange("ungroup", [4]), ["Hull"])).toBe("Ungroup Hull");
		expect(numberedChange(folder, true)).toMatchObject({ numbered: true });
	});

	it("offers Ungroup for Models and Folders alone", () => {
		const outline = {
			classes: ["Workspace", "Model", "Folder", "Part"],
			nodes: [
				[0, "Workspace", -1, 0],
				[1, "Hull", 0, 0],
				[2, "Props", 0, 0],
				[3, "Plate", 0, 0],
				[2, "SSREffect", 0, 0],
			] as [number, string, number, number][],
			roswaal: { 4: "SSREffect" },
		};
		expect(ungroups(outline, [1, 2])).toBe(true);
		for (const items of [[], [0], [1, 3], [4], [9]]) expect(ungroups(outline, items)).toBe(false);
	});

	it("hears Studio's keys, and only where the place has them", () => {
		const where = { keys: true, typing: false, dialog: false, picked: true };
		const press = (key: string, more: object = {}) => ({
			key,
			code: `Key${key.toUpperCase()}`,
			ctrlKey: true,
			metaKey: false,
			shiftKey: false,
			altKey: false,
			...more,
		});
		expect(pickedKey(press("g"), where)).toBe("group");
		expect(pickedKey(press("G"), where)).toBe("group");
		expect(pickedKey(press("u"), where)).toBe("ungroup");
		expect(pickedKey(press("d"), where)).toBe("duplicate");
		// D alone flies the camera, with Shift held or not.
		expect(pickedKey(press("d", { ctrlKey: false, shiftKey: true }), where)).toBeNull();
		expect(pickedKey(press("g", { altKey: true }), where)).toBe("groupFolder");
		const mac = { ctrlKey: false, metaKey: true };
		expect(pickedKey(press("g", mac), where)).toBe("group");
		expect(pickedKey({ ...press("g", { ...mac, altKey: true }), key: "©" }, where)).toBe(
			"groupFolder",
		);
		expect(pickedKey(press("g", { ctrlKey: false }), where)).toBeNull();
		expect(pickedKey(press("g", { shiftKey: true }), where)).toBeNull();
		expect(pickedKey(press("u", { altKey: true }), where)).toBeNull();
		for (const off of [{ keys: false }, { typing: true }, { dialog: true }, { picked: false }])
			expect(pickedKey(press("g"), { ...where, ...off })).toBeNull();
	});
});
