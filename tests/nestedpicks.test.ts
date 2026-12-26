/**
 * What is done to a pick that holds instances and what is in them, as
 * Hierarchy's Select All Descendants and All Ancestors make one
 * (hierarchySelect.ts): each thing is acted on once. The changes to a place
 * go through the session on a copy made here, in both formats, and are held
 * to the file it saves; and each undo puts the file's values back.
 */

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import type { PlaceInstanceChange } from "../src/app/api.js";
import { hierarchyPick } from "../src/app/hierarchySelect.js";
import { deletePlan } from "../src/app/placeDelete.js";
import { duplicateTops, sendCopies } from "../src/app/placeDuplicate.js";
import { groupChange } from "../src/app/placeGroup.js";
import { manyFields, sharedRows, writesFor } from "../src/app/placeMany.js";
import { tileChange } from "../src/app/placeTile.js";
import { blankPlace } from "../src/core/rbx/blankPlace.js";
import type { PlaceInstanceInfo } from "../src/core/rbx/browse.js";
import type { CFrameValue, Prop, RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { writeBinaryPlace, writeXmlPlace } from "../src/core/rbx/serialize.js";
import { ViewportController } from "../src/extensions/placeEditor/app/viewport/controller.js";
import { tilePiece } from "../src/extensions/placeEditor/app/viewport/tiling.js";
import { SCENE_STRIDE } from "../src/extensions/placeEditor/core/scene.js";
import { ApiSession } from "../src/server/routes.js";

const utf8 = new TextEncoder();
const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const frame = (position: number[]): CFrameValue => ({
	position: position as [number, number, number],
	rotation: [...IDENTITY],
});

/**
 * Workspace > Town (Folder) > House (Model) > Wall (Part) > Shelf (Part) >
 * Mug (Part), and Door (Part) and Porch (Model) > Step (Part) in House.
 */
function townPlace() {
	const doc = blankPlace();
	const made = (className: string, name: string, parent: RbxInstance, props: [string, Prop][]) => {
		const inst: RbxInstance = {
			className,
			name,
			parent,
			children: [],
			service: false,
			props: new Map<string, Prop>([
				["Name", { type: "String", value: utf8.encode(name) }],
				...props,
			]),
		};
		parent.children.push(inst);
		doc.instances.push(inst);
		return inst;
	};
	const part = (name: string, parent: RbxInstance, at: number[]) =>
		made("Part", name, parent, [
			["CFrame", { type: "CFrame", value: frame(at) }],
			["size", { type: "Vector3", value: [2, 2, 2] }],
			["Locked", { type: "Bool", value: false }],
		]);
	const model = (name: string, parent: RbxInstance, at: number[]) =>
		made("Model", name, parent, [
			["PrimaryPart", { type: "Ref", value: null }],
			["WorldPivotData", { type: "OptionalCFrame", value: frame(at) }],
		]);
	const town = made(
		"Folder",
		"Town",
		doc.roots.find((r) => r.className === "Workspace") as RbxInstance,
		[],
	);
	const house = model("House", town, [0, 0, 0]);
	part("Mug", part("Shelf", part("Wall", house, [0, 1, 0]), [2, 1, 0]), [4, 1, 0]);
	part("Door", house, [6, 1, 0]);
	part("Step", model("Porch", house, [8, 0, 0]), [8, 1, 0]);
	return doc;
}

const FRAMED = ["Wall", "Shelf", "Mug", "Door", "Step", "House", "Porch"];
const TOWN = ["Town", "House", "Door", "Porch", "Step", "Wall", "Shelf", "Mug"];

type Tree = {
	stamp: string;
	outline: { classes: string[]; nodes: [number, string, number, number][] };
	index?: number;
	made?: number[];
	undo?: PlaceInstanceChange;
};

let root = "";
afterEach(async () => {
	if (root) await rm(root, { recursive: true, force: true });
	root = "";
});

async function opened(file: "place.rbxl" | "place.rbxlx") {
	root = await mkdtemp(path.join(os.tmpdir(), "roswaal-nested-"));
	await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
	const binary = writeBinaryPlace(townPlace());
	await writeFile(
		path.join(root, file),
		file === "place.rbxl" ? binary : utf8.encode(writeXmlPlace(readRbx(binary))),
	);
	const session = new ApiSession({});
	await session.openAt(root);
	const tree = (await session.handle("GET", "/place")) as Tree;
	const { nodes, classes } = tree.outline;
	const at = (name: string) => nodes.findIndex(([, n]) => n === name);
	const classOf = (i: number) => classes[nodes[i][0]];
	const change = async (stamp: string, body: PlaceInstanceChange) =>
		(await session.handle("POST", "/place/instance", { body: { stamp, ...body } })) as Tree;
	/** The file once saved, as it reads. */
	const saved = async () => {
		await session.handle("POST", "/place/save", { body: {} });
		return readRbx(new Uint8Array(await readFile(path.join(root, file))));
	};
	/** How many instances of the town the file has, by name. */
	const names = async () => {
		const out: Record<string, number> = {};
		for (const { name } of (await saved()).instances)
			if (TOWN.includes(name)) out[name] = (out[name] ?? 0) + 1;
		return out;
	};
	const values = async (stored: "frame" | "size") => {
		const doc = await saved();
		return Object.fromEntries(
			FRAMED.flatMap((name) => {
				const props = doc.instances.find((i) => i.name === name)?.props;
				const value =
					stored === "size"
						? props?.get("size")?.value
						: (props?.get("CFrame") ?? props?.get("WorldPivotData"))?.value;
				const list = stored === "frame" ? (value as CFrameValue | undefined)?.position : value;
				return list ? [[name, [...(list as number[])]]] : [];
			}),
		) as Record<string, number[]>;
	};
	return { session, tree, nodes, at, classOf, change, names, values, saved };
}

const once = Object.fromEntries(TOWN.map((name) => [name, 1]));

for (const file of ["place.rbxl", "place.rbxlx"] as const)
	describe(`a pick with what is in it, in ${file}`, () => {
		it("moves each part and Model once, one inside a part picked too, and puts them back", async () => {
			const { tree, nodes, at, change, values } = await opened(file);
			const was = await values("frame");
			const by = frame([0, 10, 0]);
			const up = (names: string[]) =>
				Object.fromEntries(
					Object.entries(was).map(([name, p]) => [
						name,
						names.includes(name) ? [p[0], p[1] + 10, p[2]] : p,
					]),
				);
			const move = async (stamp: string, items: number[]) =>
				change(stamp, { kind: "transform", index: items[0], items, by });
			// House and everything in it: each once, with House.
			const all = [at("House"), ...hierarchyPick(nodes, [at("House")], "selectDescendants")];
			const moved = await move(tree.stamp, all);
			expect(await values("frame")).toEqual(up(FRAMED));
			const back = await change(moved.stamp, moved.undo!);
			expect(await values("frame")).toEqual(was);
			// Everything in House and not House: House's pivot stays, and a part in a part moves.
			const inside = await move(back.stamp, all.slice(1));
			expect(await values("frame")).toEqual(up(FRAMED.filter((n) => n !== "House")));
			const again = await change(inside.stamp, inside.undo!);
			expect(await values("frame")).toEqual(was);
			// Wall and Mug, with Shelf between them left where it is.
			await move(again.stamp, [at("Wall"), at("Mug"), at("Wall")]);
			expect(await values("frame")).toEqual(up(["Wall", "Mug"]));
		});

		it("scales each once, and puts them back", async () => {
			const { tree, nodes, at, change, values } = await opened(file);
			const sizes = await values("size");
			const frames = await values("frame");
			const items = hierarchyPick(nodes, [at("House")], "selectDescendants");
			const grown = await change(tree.stamp, {
				kind: "scale",
				index: items[0],
				items,
				about: [0, 0, 0],
				factor: 2,
			});
			expect(await values("size")).toEqual(
				Object.fromEntries(Object.keys(sizes).map((name) => [name, [4, 4, 4]])),
			);
			expect((await values("frame")).Mug).toEqual([8, 2, 0]);
			await change(grown.stamp, grown.undo!);
			expect(await values("size")).toEqual(sizes);
			expect(await values("frame")).toEqual(frames);
		});

		it("deletes each once, with a service picked with what is in it left", async () => {
			const { tree, nodes, at, classOf, change, names } = await opened(file);
			const inside = hierarchyPick(nodes, [at("Town")], "selectDescendants");
			expect(deletePlan(nodes, classOf, {}, inside)?.tops).toEqual([at("House")]);
			// All Ancestors of the Mug: Workspace stays, and Town goes whole.
			const above = hierarchyPick(nodes, [at("Mug")], "selectAncestors");
			expect(above).toContain(at("Workspace"));
			const plan = deletePlan(nodes, classOf, {}, above)!;
			expect(plan.tops).toEqual([at("Town")]);
			expect(plan.inside).toBe(7);
			const gone = await change(tree.stamp, plan.bodies[0]);
			expect(await names()).toEqual({});
			await change(gone.stamp, gone.undo!);
			expect(await names()).toEqual(once);
			expect(deletePlan(nodes, classOf, {}, [at("Workspace")])).toBeNull();
		});

		it("duplicates each once, above or in place", async () => {
			for (const above of [{ step: 0 }, null]) {
				const { tree, nodes, at, classOf, change, names } = await opened(file);
				const items = hierarchyPick(nodes, [at("Workspace")], "selectDescendants");
				const tops = duplicateTops(nodes, classOf, [at("Workspace"), ...items]);
				// The blank place's own parts beside it, and nothing in it.
				expect(tops.filter((i) => TOWN.includes(nodes[i][1]))).toEqual([at("Town")]);
				await sendCopies(nodes, tops, above, tree.stamp, change);
				expect(await names()).toEqual(Object.fromEntries(TOWN.map((name) => [name, 2])));
				await rm(root, { recursive: true, force: true });
			}
		});

		it("tiles each once", async () => {
			const { tree, nodes, at, change, names } = await opened(file);
			const items = [at("House"), ...hierarchyPick(nodes, [at("House")], "selectDescendants")];
			const under = (rows: readonly number[]) =>
				new Set([...rows, ...hierarchyPick(nodes, rows, "selectDescendants")]);
			const piece = tilePiece(tree, items, under);
			if (typeof piece === "string") throw new Error(piece);
			expect(piece.items).toEqual([at("House")]);
			const move = { r: IDENTITY, t: [40, 0, 0] };
			await change(tree.stamp, tileChange({ ...piece, moves: [move] }));
			expect(await names()).toEqual({
				...Object.fromEntries(TOWN.map((name) => [name, 2])),
				Town: 1,
			});
		});

		it("groups and ungroups each once, what is in it staying in it", async () => {
			for (const action of ["group", "groupFolder"] as const) {
				const { tree, nodes, at, change, names, saved } = await opened(file);
				const items = [at("House"), ...hierarchyPick(nodes, [at("House")], "selectDescendants")];
				const grouped = await change(tree.stamp, groupChange(action, items));
				expect(await names()).toEqual(once);
				const house = (await saved()).instances.find((i) => i.name === "House")!;
				expect(house.children.map((c) => c.name).sort()).toEqual(["Door", "Porch", "Wall"]);
				expect(house.parent?.parent?.name).toBe("Town");
				await change(grouped.stamp, grouped.undo!);
				const back = (await saved()).instances.find((i) => i.name === "House")!;
				expect(back.parent?.name).toBe("Town");
				await rm(root, { recursive: true, force: true });
			}
			// House and Porch in it: House is let out, and Porch comes out of it whole.
			const { tree, at, change, saved } = await opened(file);
			await change(tree.stamp, groupChange("ungroup", [at("House"), at("Porch")]));
			const doc = await saved();
			expect(doc.instances.some((i) => i.name === "House")).toBe(false);
			const porch = doc.instances.find((i) => i.name === "Porch")!;
			expect(porch.parent?.name).toBe("Town");
			expect(porch.children.map((c) => c.name)).toEqual(["Step"]);
		});

		it("saves each once in a model, and copies each once as JSON", async () => {
			const { session, tree, nodes, at } = await opened(file);
			const indexes = [at("House"), ...hierarchyPick(nodes, [at("House")], "selectDescendants")];
			const body = { stamp: tree.stamp, indexes };
			const model = (await session.handle("POST", "/place/model", { body })) as {
				data: Uint8Array;
			};
			const doc = readRbx(model.data);
			expect(doc.roots.map((r) => r.name)).toEqual(["House"]);
			expect(doc.instances.map((i) => i.name).sort()).toEqual(
				TOWN.filter((n) => n !== "Town").sort(),
			);
			// JSON is flat: an object for each, none with its children.
			const json = (await session.handle("POST", "/place/json", { body })) as { text: string };
			const names = (JSON.parse(json.text) as { Name: string }[]).map((o) => o.Name);
			expect(names).toEqual(indexes.map((i) => nodes[i][1]));
			expect(json.text).not.toContain('"Children"');
		});

		it("sets a value once on each, read many at once as one is read", async () => {
			const { session, tree, nodes, at } = await opened(file);
			const items = [at("Wall"), ...hierarchyPick(nodes, [at("Wall")], "selectDescendants")];
			const { stamp } = tree;
			const infos = (await session.handle("POST", "/place/instances", {
				body: { stamp, indexes: items },
			})) as PlaceInstanceInfo[];
			for (const [i, index] of items.entries())
				expect(infos[i]).toEqual(
					await session.handle("GET", "/place/instance", {
						query: { stamp, index: String(index) },
					}),
				);
			const row = sharedRows(infos.map((one) => manyFields(one, true))).find(
				(r) => r.name === "Locked",
			)!;
			expect(writesFor(row, true)).toHaveLength(items.length);
			await expect(
				session.handle("POST", "/place/instances", { body: { stamp: "old", indexes: items } }),
			).rejects.toThrow(/changed/);
			await expect(
				session.handle("POST", "/place/instances", { body: { stamp, indexes: [99_999] } }),
			).rejects.toThrow(/No instance/);
		});
	});

describe("the 3D view's handles on a pick with what is in it", () => {
	afterEach(() => vi.unstubAllGlobals());

	it("take each part and Model once, and none twice for a Folder picked with them", () => {
		// Workspace (0) > Town (1) > House (2) > Wall (3) > Shelf (4); Rock (5) in Town.
		const nodes = [
			[0, "Workspace", -1, 0],
			[1, "Town", 0, 0],
			[2, "House", 1, 0],
			[3, "Wall", 2, 0],
			[3, "Shelf", 3, 0],
			[3, "Rock", 1, 0],
		];
		vi.stubGlobal("requestAnimationFrame", () => 0);
		vi.stubGlobal("document", { hidden: false, addEventListener: () => undefined });
		const c = new ViewportController(() => undefined);
		const inside = c as unknown as {
			place: unknown;
			kids: number[][];
			words: Map<number, Float32Array>;
			workspace: number;
			transformItems(from?: readonly number[]): number[];
			rowsUnder(items: readonly number[]): Set<number>;
		};
		const outline = { nodes, classes: ["Workspace", "Folder", "Model", "Part"] };
		inside.place = { stamp: "v", outline };
		inside.kids = [[1], [2, 5], [3], [4], [], []];
		inside.workspace = 0;
		for (const id of [3, 4, 5]) inside.words.set(id, new Float32Array(16));
		c.select([1, 2, 3, 4, 5]);
		expect(inside.transformItems()).toEqual([2, 5, 3, 4]);
		expect([...inside.rowsUnder(inside.transformItems())].sort()).toEqual([2, 3, 4, 5]);
		// The service with the rest: its own contents are not taken for it.
		c.select([0, 3]);
		expect(inside.transformItems()).toEqual([3]);
		// Asked again on every frame: the same list, until something else is picked.
		expect(inside.transformItems()).toBe(inside.transformItems());
		c.select([4]);
		expect(inside.transformItems()).toEqual([4]);
	});

	it("draws a box round each once, and round where each is once the parts have moved", () => {
		vi.stubGlobal("requestAnimationFrame", () => 0);
		vi.stubGlobal("document", { hidden: false, addEventListener: () => undefined });
		const c = new ViewportController(() => undefined);
		const inside = c as unknown as {
			place: unknown;
			kids: number[][];
			words: Map<number, Float32Array>;
			outlines(): Float32Array;
			boxesMoved(): void;
		};
		const row = (x: number) => {
			const out = new Float32Array(SCENE_STRIDE);
			out.set([2, 0, 0, 0, 2, 0, 0, 0, 2, x, 0, 0]);
			return out;
		};
		const nodes = [
			[0, "Workspace", -1, 0],
			[1, "Wall", 0, 0],
			[1, "Shelf", 1, 0],
		];
		inside.place = { stamp: "v", outline: { nodes, classes: ["Workspace", "Part"] } };
		inside.kids = [[1], [2], []];
		inside.words.set(1, row(0)).set(2, row(5));
		const middles = () => {
			const rows = inside.outlines();
			return Array.from(
				{ length: rows.length / SCENE_STRIDE },
				(_, i) => rows[i * SCENE_STRIDE + 9],
			);
		};
		c.select([1, 2]);
		expect(middles()).toEqual([0, 5]);
		expect(middles()).toEqual([0, 5]);
		inside.words.set(2, row(9));
		inside.boxesMoved();
		expect(middles()).toEqual([0, 9]);
		c.select([2]);
		expect(middles()).toEqual([9]);
	});
});
