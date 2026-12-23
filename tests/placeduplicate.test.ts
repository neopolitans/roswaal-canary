/**
 * Duplicate and Duplicate in place, for one instance and several, through
 * the place's own routes: the copies are where they are said to be, nothing
 * else in the place is changed, and one undo leaves it exactly as it was.
 */

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";
import type { PlaceInstanceChange } from "../src/app/api.js";
import {
	BESIDE,
	type Beside,
	besideAxis,
	duplicateTops,
	sendCopies,
} from "../src/app/placeDuplicate.js";
import { madeAfterAll, type TreeChangeMade } from "../src/app/placeFollow.js";
import { type InstanceStep, type PlaceStep, sendInstances } from "../src/app/placeHistory.js";
import { selectionAfterStep } from "../src/app/placeReselect.js";
import { blankPlaceXml } from "../src/core/rbx/blankPlace.js";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { CFrameValue, RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { encodeRaw } from "../src/core/rbx/rawValue.js";
import { writeBinaryPlace } from "../src/core/rbx/serialize.js";
import { ApiSession } from "../src/server/routes.js";

type Node = [number, string, number, number];
interface Tree {
	stamp: string;
	outline: { classes: string[]; nodes: Node[] };
	index?: number;
	by?: number[];
	undo?: PlaceInstanceChange;
}

/** Every instance by its referent, with its parent and every value, a reference by the referent it names. */
function byRef(bytes: Uint8Array) {
	return new Map(
		readRbx(bytes).instances.map((inst) => [
			String(inst.ref),
			{
				className: inst.className,
				name: inst.name,
				parent: String(inst.parent?.ref),
				props: Object.fromEntries(
					[...inst.props].map(([name, prop]) => [
						name,
						JSON.stringify(encodeRaw(prop.value, (other) => String(other.ref) as never)),
					]),
				),
			},
		]),
	);
}

/** The tree in its order, with every value: what an undo is to put back. */
function shape(bytes: Uint8Array) {
	const { outline, order } = outlinePlace(readRbx(bytes));
	const at = new Map(order.map((inst, i) => [inst, i]));
	return {
		outline,
		values: order.map((inst) =>
			[...inst.props].map(([name, prop]) => [
				name,
				JSON.stringify(encodeRaw(prop.value, (other) => at.get(other) ?? null)),
			]),
		),
	};
}

const spot = (inst: RbxInstance) => {
	const stored = inst.className === "Model" ? "WorldPivotData" : "CFrame";
	return (inst.props.get(stored)!.value as CFrameValue).position;
};

/** The blank place with a UniqueId on everything, as Studio saves one. */
function withIds(file: "place.rbxl" | "place.rbxlx"): Uint8Array {
	let n = 0;
	const xml = blankPlaceXml().replace(
		/<Properties>/g,
		(tag) => `${tag}<UniqueId name="UniqueId">${(++n).toString(16).padStart(32, "0")}</UniqueId>`,
	);
	const bytes = new TextEncoder().encode(xml);
	return file === "place.rbxl" ? writeBinaryPlace(readRbx(bytes)) : bytes;
}

let root = "";
afterEach(async () => {
	if (root) await rm(root, { recursive: true, force: true });
	root = "";
});

/**
 * Workspace holding Car, a Model with a pivot: Body (6 wide, at 10 5 0) and
 * Wheel (at 10 2 0), Inner naming its Wheel and Outer naming Rock. Rock, a
 * Part 4 wide at 20 5 0. Aim, outside, naming Car's Wheel. In ServerStorage,
 * Kit, a Folder of a Script and a Part.
 */
async function open(file: "place.rbxl" | "place.rbxlx") {
	root = await mkdtemp(path.join(os.tmpdir(), "roswaal-duplicate-"));
	await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
	await writeFile(path.join(root, file), withIds(file));
	const session = new ApiSession({});
	await session.openAt(root);
	const post = (route: string, body: object) => session.handle("POST", route, { body });
	let tree = (await session.handle("GET", "/place")) as Tree;
	const at = (name: string) => tree.outline.nodes.findIndex(([, n]) => n === name);
	const add = async (parent: string, className: string, name: string, spot?: number[]) => {
		tree = (await post("/place/instance", {
			stamp: tree.stamp,
			kind: "add",
			index: at(parent),
			className,
			name,
			...(spot ? { at: spot } : {}),
		})) as Tree;
	};
	const set = async (name: string, property: string, value: unknown) => {
		const answer = (await post("/place/property", {
			stamp: tree.stamp,
			index: at(name),
			property,
			value,
		})) as { stamp: string };
		tree = { ...tree, stamp: answer.stamp };
	};
	await add("Workspace", "Model", "Car", [10, 0, 0]);
	await add("Car", "Part", "Body", [10, 5, 0]);
	await add("Car", "Part", "Wheel", [10, 2, 0]);
	await add("Car", "ObjectValue", "Inner");
	await add("Car", "ObjectValue", "Outer");
	await add("Workspace", "Part", "Rock", [20, 5, 0]);
	await add("Workspace", "ObjectValue", "Aim");
	await add("ServerStorage", "Folder", "Kit");
	await add("Kit", "Script", "Run");
	await add("Kit", "Part", "Stored", [1, 2, 3]);
	await set("Body", "size", [6, 1, 2]);
	await set("Wheel", "size", [2, 2, 2]);
	await set("Rock", "size", [4, 1, 2]);
	await set("Inner", "Value", at("Wheel"));
	await set("Outer", "Value", at("Rock"));
	await set("Aim", "Value", at("Wheel"));
	const bytes = async () => {
		await post("/place/save", {});
		return new Uint8Array(await readFile(path.join(root, file)));
	};
	const send = async (stamp: string, body: PlaceInstanceChange) =>
		(await post("/place/instance", { stamp, ...body })) as Tree;
	/** The instances named copied, as DataModel's tree does it. */
	const duplicate = async (names: string[], beside: Beside | null) => {
		const { nodes, classes } = tree.outline;
		const tops = duplicateTops(nodes, (i) => classes[nodes[i][0]], names.map(at));
		const sent = await sendCopies(nodes, tops, beside, tree.stamp, send);
		tree = { ...tree, stamp: sent.stamp, outline: sent.last.outline };
		return { ...sent, tops, called: tops.map((i) => nodes[i][1]) };
	};
	/** A step sent, and what undoes it, with what it picks. */
	const step = async (s: PlaceStep) => {
		if (s.kind === "instance") {
			const answer = await send(tree.stamp, s.change);
			tree = { ...tree, stamp: answer.stamp, outline: answer.outline };
			return {
				inverse: { ...s, change: answer.undo! } as PlaceStep,
				picked: selectionAfterStep(s, answer, answer.outline.nodes),
			};
		}
		if (s.kind !== "instances") throw new Error("not a change to the tree");
		const made: TreeChangeMade[] = [];
		const done = await sendInstances(s, tree.stamp, async (stamp, part: InstanceStep) => {
			const answer = await send(stamp, part.change);
			made.push({ change: part.change, nodes: answer.outline.nodes, made: answer.index });
			return { answer, inverse: answer.undo ? { ...part, change: answer.undo } : null };
		});
		tree = { ...tree, stamp: done.stamp, outline: done.answers.at(-1)!.outline };
		return {
			inverse: done.inverse!,
			picked: selectionAfterStep(s, { instances: madeAfterAll(made) }, tree.outline.nodes),
		};
	};
	return { at, bytes, duplicate, step, name: (i: number) => tree.outline.nodes[i][1], set };
}

for (const file of ["place.rbxl", "place.rbxlx"] as const) {
	describe(`duplicating in ${file}`, () => {
		const cases: [string, string[], Beside | null, number][] = [
			["one Part, beside it", ["Rock"], BESIDE, 1],
			["one Model, in place", ["Car"], null, 5],
			["one Model, beside it", ["Car"], BESIDE, 5],
			["several", ["Rock", "Car", "Kit"], BESIDE, 9],
			["one inside another that is picked too", ["Wheel", "Car", "Body"], BESIDE, 5],
			["several in place", ["Rock", "Car"], null, 6],
		];
		for (const [what, names, beside, count] of cases)
			it(`changes nothing else, shares no id, and undoes in one: ${what}`, async () => {
				const { bytes, duplicate, step, name } = await open(file);
				const before = await bytes();
				const { step: undo, copies, tops, called } = await duplicate(names, beside);
				const after = await bytes();

				const [was, now] = [byRef(before), byRef(after)];
				expect(now.size).toBe(was.size + count);
				for (const [ref, inst] of was) expect(now.get(ref)).toEqual(inst);
				const ids = readRbx(after).instances.flatMap((i) => i.props.get("UniqueId")?.value ?? []);
				expect(ids.length).toBeGreaterThan(count);
				expect(new Set(ids).size).toBe(ids.length);
				// The copies are what is picked, each numbered as the place now is.
				expect(copies.map(name)).toEqual(called);
				const { order } = outlinePlace(readRbx(after));
				for (const i of copies) expect(was.has(String(order[i].ref))).toBe(false);

				// One undo: the place as it was, what was copied picked again.
				const undone = await step(undo!);
				expect(shape(await bytes())).toEqual(shape(before));
				expect(undone.picked).toEqual(tops);
				// Redone, the same copies, picked; and undone again.
				const redone = await step(undone.inverse);
				expect(shape(await bytes())).toEqual(shape(after));
				expect(redone.picked).toEqual(copies);
				await step(redone.inverse);
				expect(shape(await bytes())).toEqual(shape(before));
			});

		it("points a reference inside the copy into it, and leaves one out of it", async () => {
			const { bytes, duplicate } = await open(file);
			const { copies } = await duplicate(["Car"], BESIDE);
			const { order } = outlinePlace(readRbx(await bytes()));
			const copy = order[copies[0]];
			const held = (name: string) => {
				const holder = copy.children.find((c) => c.name === name)!;
				return holder.props.get("Value")!.value as RbxInstance;
			};
			expect(held("Inner").name).toBe("Wheel");
			expect(held("Inner").parent).toBe(copy);
			const rocks = order.filter((i) => i.name === "Rock");
			expect(rocks).toHaveLength(1);
			expect(held("Outer")).toBe(rocks[0]);
			// What pointed at the original still does.
			const aim = order.find((i) => i.name === "Aim")!.props.get("Value")!.value as RbxInstance;
			expect(aim.parent).not.toBe(copy);
		});

		it("stands the copy beside the original, whole, by the width of it all", async () => {
			const { bytes, duplicate } = await open(file);
			// Car from 7 to 13, and Rock from 18 to 22: 15 wide together.
			const { copies, last } = await duplicate(["Car", "Rock"], BESIDE);
			expect(last.stamp).toBeTruthy();
			const { order } = outlinePlace(readRbx(await bytes()));
			const [car, rock] = copies.map((i) => order[i]);
			expect(spot(car)).toEqual([25, 0, 0]);
			expect(car.children.filter((c) => c.className === "Part").map(spot)).toEqual([
				[25, 5, 0],
				[25, 2, 0],
			]);
			expect(spot(rock)).toEqual([35, 5, 0]);
		});

		it("goes the way asked, to the next whole step of the snap", async () => {
			const { bytes, duplicate } = await open(file);
			// 2 deep, on a snap of 1.5: to 3, towards -Z.
			const { copies } = await duplicate(["Rock"], { along: [0, 0, -1], step: 1.5 });
			const { order } = outlinePlace(readRbx(await bytes()));
			expect(spot(order[copies[0]])).toEqual([20, 5, -3]);
		});

		it("keeps where it goes as the file does, in 32 bits", async () => {
			const { bytes, duplicate, set } = await open(file);
			await set("Rock", "size", [4.1, 1, 2]);
			const { copies } = await duplicate(["Rock"], BESIDE);
			const { order } = outlinePlace(readRbx(await bytes()));
			expect(Math.fround(spot(order[copies[0]])[0])).toBe(Math.fround(20 + Math.fround(4.1)));
		});

		it("leaves the copy where it is in place, and outside Workspace", async () => {
			const { bytes, duplicate } = await open(file);
			const inPlace = await duplicate(["Rock"], null);
			const kit = await duplicate(["Kit"], BESIDE);
			const { order } = outlinePlace(readRbx(await bytes()));
			expect(order.filter((i) => i.name === "Rock").map(spot)).toEqual([
				[20, 5, 0],
				[20, 5, 0],
			]);
			expect(inPlace.copies).toHaveLength(1);
			expect(kit.last.by).toBeUndefined();
			expect(order.filter((i) => i.name === "Stored").map(spot)).toEqual([
				[1, 2, 3],
				[1, 2, 3],
			]);
		});
	});
}

describe("which way beside is", () => {
	it("is the world's axis nearest the camera's right", () => {
		// Looking along -Z, +X is on the right; turned round, -X.
		expect(besideAxis(0)).toEqual([1, 0, 0]);
		expect(besideAxis(Math.PI)).toEqual([-1, 0, 0]);
		expect(besideAxis(Math.PI / 2)).toEqual([0, 0, -1]);
		expect(besideAxis(-Math.PI / 2 + 0.3)).toEqual([0, 0, 1]);
		// From a corner, +X and -Z are as near it: the one that comes towards the camera.
		expect(besideAxis(Math.PI / 4)).toEqual([1, 0, 0]);
	});
});
