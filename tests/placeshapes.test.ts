/**
 * Shapes made in a place through its API (`kind: "shapes"`), read back
 * (`POST /place/shapes`), made again in place of themselves and forgotten:
 * what a person did to one is kept, everything else is as it was, and a
 * refusal leaves the place's bytes as they were.
 */

import { afterEach, describe, expect, it } from "vitest";
import type { ShapeRead } from "../src/app/api.js";
import { FORGET, isShape, shapesParent, shapesStep } from "../src/app/placeShapes.js";
import type { FlowShape } from "../src/core/flow/recipe.js";
import { fitted } from "../src/core/flow/recipeFit.js";
import { shapePieces } from "../src/core/flow/shape.js";
import { moveShape, spinShape } from "../src/core/flow/transform.js";
import { blankPlaceBytes, blankPlaceXml } from "../src/core/rbx/blankPlace.js";
import { SHAPE } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { FLOW_ATTRIBUTE } from "../src/core/rbx/instanceFlow.js";
import { changeInstances } from "../src/core/rbx/instances.js";
import { someLoop, somePath, someRings, tidy } from "./flowshapes.js";
import { buildPlace, service } from "./rbxfixture.js";
import { type Answer, find, making, type Opened, opened, rowOf, whole } from "./shapeplaces.js";

const blank = (format: "binary" | "xml") =>
	format === "binary" ? blankPlaceBytes() : new TextEncoder().encode(blankPlaceXml());

const placed = <F extends FlowShape>(f: F, by = 1): F =>
	fitted(tidy(moveShape(spinShape(f, [1, 3, 0.4], 50, [0, 0, 0]), [120.5 * by, 14, -87.25])));
const PATH = placed(somePath(4));
const RINGS = placed(someRings(6));
const ROPE = placed(someLoop(7, { shape: "round", strands: 3 }), 0.5);

const good = (read: ShapeRead | null) => {
	if (!read || read.problem !== undefined) throw new Error(read?.problem ?? "no recipe");
	return read;
};

let place: Opened | undefined;
afterEach(async () => {
	await place?.done();
	place = undefined;
});
const open = async (bytes: Uint8Array): Promise<{ on: Opened; now: Answer }> => {
	place = await opened(bytes, { checkPlaceEdits: true });
	return { on: place, now: await place.tree() };
};
const workspace = (now: Answer) => rowOf(now.outline, "Workspace");

/** The pieces of the Model at `name` against `f`'s: how many, and each where it is. */
function piecesMatch(model: RbxInstance, f: FlowShape, near = 1e-3): void {
	const want = shapePieces(f);
	const parts = model.children.slice(0, want.length);
	expect(parts).toHaveLength(want.length);
	parts.forEach((part, i) => {
		const { position } = part.props.get("CFrame")?.value as { position: number[] };
		for (let k = 0; k < 3; k++)
			if (Math.abs(position[k] - want[i].p[k]) > near) throw new Error(`piece ${i} is elsewhere`);
	});
}

describe.each(["binary", "xml"] as const)("shapes in a %s place", (format) => {
	it("makes one, reads it back, and marks its row", async () => {
		const { on, now } = await open(blank(format));
		expect(now.outline.nodes.some((node) => node[3] & SHAPE)).toBe(false);
		const made = await on.send(now.stamp, making(workspace(now), [PATH]));
		const [row] = made.shapes ?? [];
		expect(made.outline.nodes[row][1]).toBe("Path 1");
		expect(made.outline.nodes.flatMap((_, i) => (isShape(made.outline, i) ? [i] : []))).toEqual([
			row,
		]);
		const [read, none] = await on.read(made.stamp, [row, workspace(made)]);
		expect(none).toBeNull();
		expect(read).toEqual({ index: row, shape: PATH, same: true, changes: [], collide: true });
		piecesMatch(find(await on.saved(), "Workspace/Shapes/Path 1"), PATH);
	});

	it("calls a line by its brush, and again by another it is given", async () => {
		const { on, now } = await open(blank(format));
		const line = (brush?: string) => ({ ...PATH, ...(brush ? { brush } : {}) });
		let at = await on.send(now.stamp, making(workspace(now), [line("Silk")]));
		const [row] = at.shapes as number[];
		const name = () => at.outline.nodes[row][1];
		expect(name()).toBe("Silk 1");
		expect(good((await on.read(at.stamp, [row]))[0]).shape).toEqual(line("Silk"));
		const again = async (f: FlowShape) => {
			at = await on.send(at.stamp, making(row, [f], { replaces: [row] }));
		};
		await again(line("Lantern String"));
		expect(name()).toBe("Lantern String 1");
		await on.post("/place/property", {
			stamp: at.stamp,
			index: row,
			property: "Name",
			value: "Silk Road 1",
		});
		at = await on.tree();
		await again(line("Rope"));
		expect(name()).toBe("Silk Road 1");
	});

	it("makes several in one Folder, walked through where asked", async () => {
		const { on, now } = await open(blank(format));
		const made = await on.send(
			now.stamp,
			making(workspace(now), [PATH, RINGS, ROPE], { collide: false }),
		);
		expect(made.outline.nodes[made.index as number][1]).toBe("Shapes");
		expect(made.shapes?.map((i) => made.outline.nodes[i][1])).toEqual([
			"Path 1",
			"Rings 1",
			"Path 2",
		]);
		const read = await on.read(made.stamp, made.shapes as number[]);
		read.forEach((one, i) => {
			expect(good(one)).toMatchObject({ same: true, collide: false });
			expect(good(one).shape).toEqual([PATH, RINGS, ROPE][i]);
		});
		const folder = find(await on.saved(), "Workspace/Shapes");
		for (const model of folder.children)
			for (const part of model.children) expect(part.props.get("CanCollide")?.value).toBe(false);
		// Taken out by its undo, the place is as it was.
		const back = await on.send(made.stamp, made.undo);
		expect(back.outline.nodes).toEqual(now.outline.nodes);
	});

	it("makes one again in its place, with what a person did to it", async () => {
		const { on, now } = await open(blank(format));
		let at = now;
		const change = async (body: Parameters<Opened["send"]>[1]) => {
			at = await on.send(at.stamp, body);
			return at;
		};
		const row = (name: string) => rowOf(at.outline, name);
		const set = async (route: string, body: object) => {
			await on.post(route, { stamp: at.stamp, ...body });
			at = await on.tree();
		};
		await change(making(workspace(at), [PATH, RINGS].slice(0, 1)));
		await change({ kind: "add", index: workspace(at), className: "Part", name: "After" });
		await set("/place/property", {
			index: row("Workspace/Shapes/Path 1"),
			property: "Name",
			value: "Garland",
		});
		const own = async (className: string, name: string) =>
			change({ kind: "add", index: row("Workspace/Shapes/Garland"), className, name });
		await own("Script", "Sway");
		await own("Part", "Hook");
		await set("/place/tag", { index: row("Workspace/Shapes/Garland"), tag: "Festive" });
		await set("/place/attribute", {
			index: row("Workspace/Shapes/Garland"),
			name: "Speed",
			set: "number",
			value: 3,
		});
		await set("/place/property", {
			index: row("Workspace/Shapes/Garland"),
			property: "PrimaryPart",
			value: row("Workspace/Shapes/Garland/Hook"),
		});
		await change({ kind: "add", index: workspace(at), className: "ObjectValue", name: "Watcher" });
		await set("/place/property", {
			index: row("Workspace/Watcher"),
			property: "Value",
			value: row("Workspace/Shapes/Garland"),
		});
		const before = await on.saved();
		const old = row("Workspace/Shapes/Garland");
		const [read] = await on.read(at.stamp, [old]);
		// What is in it stays with it, so nothing would be lost.
		expect(good(read)).toMatchObject({ same: true, changes: [], shape: PATH });

		const next = fitted(tidy({ ...PATH, s: { ...PATH.s, w1: PATH.s.w1 * 1.6, c2: "#123456" } }));
		const step = await change(making(workspace(at), [next], { replaces: [old] }));
		expect(step.shapes).toEqual([row("Workspace/Shapes/Garland")]);
		const after = await on.saved();
		const model = find(after, "Workspace/Shapes/Garland");
		const names = (bytes: Uint8Array) =>
			find(bytes, "Workspace").children.map((child) => child.name);
		expect(names(after)).toEqual(names(before));
		piecesMatch(model, next);
		expect(model.children.slice(-2).map((i) => i.name)).toEqual(["Sway", "Hook"]);
		expect(model.children).toHaveLength(shapePieces(next).length + 2);
		expect((model.props.get("PrimaryPart")?.value as RbxInstance).name).toBe("Hook");
		const watcher = find(after, "Workspace/Watcher").props.get("Value")?.value as RbxInstance;
		expect(watcher.name).toBe("Garland");
		expect(watcher.children).toHaveLength(model.children.length);
		const info = await on.post<{ properties: { name: string; value: string }[] }[]>(
			"/place/instances",
			{ stamp: at.stamp, indexes: [row("Workspace/Shapes/Garland")] },
		);
		const said = JSON.stringify(info);
		expect(said).toContain("Festive");
		expect(said).toContain("Speed");
		expect(good((await on.read(at.stamp, step.shapes as number[]))[0])).toMatchObject({
			shape: next,
			same: true,
		});

		// Neither way are its pieces kept as parts.
		expect(JSON.stringify(step.undo).length).toBeLessThan(40_000);
		const back = await change(step.undo);
		expect(JSON.stringify(back.undo).length).toBeLessThan(40_000);
		expect(whole(await on.saved())).toEqual(whole(before));
		await change(back.undo);
		expect(whole(await on.saved())).toEqual(whole(after));
	});

	it("forgets one: its parts stay, and undo remembers it", async () => {
		const { on, now } = await open(blank(format));
		const made = await on.send(now.stamp, making(workspace(now), [PATH]));
		const [row] = made.shapes as number[];
		const parts = find(await on.saved(), "Workspace/Shapes/Path 1").children.length;
		const done = await on.post<{ stamp: string; undo: object }>("/place/attribute", {
			stamp: made.stamp,
			index: row,
			...FORGET,
		});
		const forgot = await on.tree();
		expect(isShape(forgot.outline, row)).toBe(false);
		expect(await on.read(done.stamp, [row])).toEqual([null]);
		expect(find(await on.saved(), "Workspace/Shapes/Path 1").children).toHaveLength(parts);
		const back = await on.post<{ stamp: string }>("/place/property", {
			stamp: done.stamp,
			index: row,
			...done.undo,
		});
		expect(isShape((await on.tree()).outline, row)).toBe(true);
		expect(good((await on.read(back.stamp, [row]))[0]).shape).toEqual(PATH);
	});

	it("refuses what cannot be made, and leaves the bytes as they were", async () => {
		const { on, now } = await open(blank(format));
		const made = await on.send(now.stamp, making(workspace(now), [PATH, RINGS]));
		const before = await on.saved();
		const { stamp } = await on.tree();
		const at = workspace(made);
		const [one, two] = made.shapes as number[];
		const refused = async (body: object, why: RegExp, status?: number) => {
			const err = await on
				.send(stamp, body as never)
				.then(() => null)
				.catch((err: Error & { status?: number }) => err);
			expect(err?.message).toMatch(why);
			if (status) expect(err?.status).toBe(status);
			expect((await on.tree()).stamp).toBe(stamp);
			expect(Buffer.compare(await on.saved(), before)).toBe(0);
		};
		const wrong = making(at, [PATH]);
		await refused({ ...wrong, counts: [wrong.counts[0] + 1] }, /came out differently/, 409);
		await refused({ ...wrong, counts: [] }, /came out differently/, 409);
		await refused({ ...wrong, counts: undefined }, /take/, 400);
		await refused({ ...wrong, stamp: "old" }, /changed/, 409);
		await refused({ ...wrong, index: 1e6 }, /No instance/, 404);
		await refused({ ...wrong, shapes: [], counts: [] }, /nothing to make/, 422);
		await refused({ ...wrong, shapes: [null] }, /recipe is missing/, 422);
		await refused({ ...wrong, shapes: [{ ...PATH, v: 9 }] }, /newer/, 422);
		await refused({ ...wrong, shapes: [{ ...PATH, pts: [] }] }, /Points/, 422);
		const long = tidy({
			...PATH,
			pts: Array.from({ length: 90 }, (_, i) => ({ p: [i * 40, 0, (i % 2) * 20] as never })),
			s: { ...PATH.s, piece: 0.2, locks: 8 },
		});
		await refused(making(at, [long], { counts: [1] }), /one shape has 4,000 at most/, 422);
		await refused({ ...wrong, replaces: [at] }, /not a shape/, 422);
		await refused({ ...wrong, replaces: [one, one] }, /twice/, 422);
		await refused({ ...wrong, replaces: [1e6] }, /No instance/, 404);
		await refused({ ...wrong, counts: [3], replaces: [two] }, /came out differently/, 409);
	});
});

it("gives a part put back what it held for a property its class was given since", async () => {
	const { on, now } = await open(blankPlaceBytes());
	const at = workspace(now);
	const added = await on.send(now.stamp, {
		kind: "add",
		index: at,
		className: "Part",
		name: "Wall",
	});
	const wall = async () => find(await on.saved(), "Workspace/Wall").props.get("CanCollide")?.value;
	// The file says nothing of it, which is that it collides.
	expect(await wall()).toBeUndefined();
	const gone = await on.send((await on.tree()).stamp, {
		kind: "delete",
		index: added.index as number,
	});
	// Pieces that do not collide bring the property to every part there is.
	const made = await on.send(gone.stamp, making(at, [PATH], { collide: false }));
	const back = await on.send(made.stamp, made.undo);
	await on.send(back.stamp, gone.undo);
	expect(await wall()).toBe(true);
});

it("is checked where the place changed, not by reading it all, with as many new pieces as old", async () => {
	const { on, now } = await open(blankPlaceBytes());
	const kept = () => on.session["place"]?.doc;
	const made = await on.send(now.stamp, making(workspace(now), [PATH]));
	const doc = kept();
	const [row] = made.shapes as number[];
	const next = tidy({ ...PATH, s: { ...PATH.s, c1: "#ff0000" } });
	const again = await on.send(made.stamp, making(row, [next], { replaces: [row] }));
	// The document kept is the one there was, changed: a place read again would be another.
	expect(kept() === doc).toBe(true);
	await on.send(again.stamp, again.undo);
	expect(kept() === doc).toBe(true);
	await on.saved();
});

it("leaves the parts there are as they were, where one added brings a property", () => {
	const place = buildPlace([
		service("Workspace", [
			{ className: "Part", name: "Floor", props: { Anchored: { type: 2, value: true } } },
		]),
	]);
	const doc = readRbx(place);
	const { bytes } = changeInstances(place, {
		kind: "add",
		parent: doc.instances.find((i) => i.className === "Workspace")!.ref!,
		className: "Part",
		name: "New",
		values: new Map([["CanCollide", { type: "Bool", value: true }]]),
	});
	const floor = readRbx(bytes).instances.find((i) => i.name === "Floor")!;
	expect(floor.props.get("CanCollide")?.value).toBe(true);
});

describe("where shapes go", () => {
	const names = ({ outline }: Answer, folder: string) => {
		const at = rowOf(outline, folder);
		return outline.nodes.filter(([, , parent]) => parent === at).map(([, name]) => name);
	};

	it("is one Folder in Workspace, however often some are made, and it goes with the first of them", async () => {
		const { on, now } = await open(blankPlaceBytes());
		const at = workspace(now);
		const steps = [now];
		for (const shapes of [[PATH], [PATH, RINGS], [RINGS]])
			steps.push(await on.send(steps[steps.length - 1].stamp, making(at, shapes)));
		const all = ["Path 1", "Path 2", "Rings 1", "Rings 2"];
		expect(names(steps[3], "Workspace/Shapes")).toEqual(all);
		const { nodes } = steps[3].outline;
		expect(nodes.filter(([, name]) => name.startsWith("Shapes"))).toHaveLength(1);
		expect(steps.map(({ shapes }) => shapes?.map((i) => nodes[i][1]))).toEqual([
			undefined,
			["Path 1"],
			["Path 2", "Rings 1"],
			["Rings 2"],
		]);
		// Back a press at a time, and on again.
		const redo: Answer[] = [];
		let last = steps[3];
		for (const step of steps.slice(1).reverse()) {
			last = await on.send(last.stamp, step.undo);
			redo.push(last);
		}
		expect(last.outline.nodes).toEqual(now.outline.nodes);
		for (const step of redo.reverse()) last = await on.send(last.stamp, step.undo);
		expect(last.outline.nodes).toEqual(nodes);
		await on.saved();
	});

	it("is another once that has another name or place, and never one that is in something", async () => {
		const { on, now } = await open(blankPlaceBytes());
		const at = workspace(now);
		let last = await on.send(now.stamp, making(at, [PATH]));
		const rename = { index: rowOf(last.outline, "Workspace/Shapes"), property: "Name" };
		await on.post("/place/property", { stamp: last.stamp, ...rename, value: "Temple" });
		last = await on.tree();
		last = await on.send(last.stamp, {
			kind: "add",
			index: rowOf(last.outline, "Workspace/Temple"),
			className: "Folder",
			name: "Shapes",
		});
		last = await on.send(last.stamp, making(at, [RINGS]));
		expect(names(last, "Workspace/Shapes")).toEqual(["Rings 1"]);
		expect(names(last, "Workspace/Temple")).toEqual(["Path 1", "Shapes"]);
	});

	it("leaves those of before as they are, and what is no Folder", async () => {
		const { on, now } = await open(blankPlaceBytes());
		const at = workspace(now);
		let last = now;
		for (const [className, name] of [
			["Folder", "Shapes 1"],
			["Model", "Shapes"],
		])
			last = await on.send(last.stamp, { kind: "add", index: at, className, name });
		last = await on.send(last.stamp, making(at, [PATH]));
		const { nodes } = last.outline;
		expect(nodes[nodes[last.shapes?.[0] ?? -1][2]][1]).toBe("Shapes");
		expect(names(last, "Workspace/Shapes 1")).toEqual([]);
		expect(names(last, "Workspace").filter((name) => name.startsWith("Shapes"))).toEqual([
			"Shapes",
			"Shapes",
			"Shapes 1",
		]);
	});

	it("is what was picked for them, just as it is, new ones beside an edited one too", async () => {
		const { on, now } = await open(blankPlaceBytes());
		const at = workspace(now);
		let last = await on.send(now.stamp, {
			kind: "add",
			index: at,
			className: "Folder",
			name: "Garden",
		});
		const garden = last.index as number;
		last = await on.send(last.stamp, making(garden, [PATH, RINGS]));
		expect(names(last, "Workspace/Garden")).toEqual(["Path 1", "Rings 1"]);
		// One taken up again and one drawn beside it: it stays where it is, and that is new.
		const before = last.outline.nodes;
		const [old] = last.shapes as number[];
		last = await on.send(last.stamp, making(at, [PATH, ROPE], { replaces: [old] }));
		expect(names(last, "Workspace/Garden")).toEqual(["Path 1", "Rings 1"]);
		expect(names(last, "Workspace/Shapes")).toEqual(["Path 1"]);
		last = await on.send(last.stamp, last.undo);
		expect(last.outline.nodes).toEqual(before);
		await on.saved();
	});

	it("is a Folder in Workspace, picked by itself, and not whatever is picked", () => {
		const outline = {
			classes: ["Workspace", "Folder", "Model", "Part", "ReplicatedStorage"],
			nodes: [
				[0, "Workspace", -1, 0],
				[1, "Garden", 0, 0],
				[2, "Lantern", 1, 0],
				[3, "Post", 2, 0],
				[4, "ReplicatedStorage", -1, 0],
				[1, "Kept", 4, 0],
			],
		} as unknown as Answer["outline"];
		expect(shapesParent(outline, [1])).toBe(1);
		for (const picked of [[], [0], [2], [3], [5], [1, 2], [99]])
			expect(shapesParent(outline, picked)).toBeUndefined();
	});
});

it("steps back to what it took the place of, and on to what it made", () => {
	const undo = { kind: "delete", index: 4 } as const;
	const body = { kind: "shapes", index: 2, shapes: [], counts: [] } as const;
	const step = (more: object) =>
		shapesStep({ undo, shapes: [4, 9] }, { ...body, shapes: [], counts: [], ...more }, "Make")
			?.picks;
	expect(step({})).toEqual({ to: [2], from: [4, 9] });
	expect(step({ replaces: [7] })).toEqual({ to: [7], from: [4, 9] });
	expect(FORGET.name).toBe(FLOW_ATTRIBUTE);
});
