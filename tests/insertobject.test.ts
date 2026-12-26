/**
 * Insert Object, as Studio's Ctrl+I (Cmd+I on a Mac): Add Instance… under the
 * instance picked or Workspace, from DataModel or the 3D view, a part put in
 * front of the camera as one step to undo.
 */

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { addChange, numberedChange } from "../src/app/addChild.js";
import {
	INSERT_SURFACES,
	INSERT_WAIT,
	inInsertSurface,
	insertKey,
	insertParent,
	insertSize,
	placedInFront,
	requestInsert,
	setPlaceInserter,
	spotFor,
	takePendingInsert,
} from "../src/app/insertObject.js";
import { offerModels, setModelTaker, takePendingModels } from "../src/app/placeModels.js";
import { pathOf } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { placedAt } from "../src/core/rbx/instances.js";
import {
	AIMED_REACH,
	INSERT_DISTANCE,
	insertSpot,
} from "../src/extensions/placeEditor/app/viewport/insertSpot.js";
import { ApiSession } from "../src/server/routes.js";
import { buildPlace, service } from "./rbxfixture.js";

const key = (
	k: string,
	mods: Partial<Record<"ctrlKey" | "metaKey" | "altKey" | "shiftKey", boolean>>,
) => ({
	key: k,
	ctrlKey: false,
	metaKey: false,
	altKey: false,
	shiftKey: false,
	...mods,
});
const here = { inSurface: true, typing: false, dialog: false, touch: false };

describe("the Insert Object key", () => {
	it("is Ctrl+I, or Cmd+I on a Mac, with the place's rows or view having the keys", () => {
		expect(insertKey(key("i", { ctrlKey: true }), here)).toBe(true);
		expect(insertKey(key("i", { metaKey: true }), here)).toBe(true);
		// Caps Lock on.
		expect(insertKey(key("I", { ctrlKey: true }), here)).toBe(true);
	});

	it("is not I alone, nor with Shift or Alt as well", () => {
		expect(insertKey(key("i", {}), here)).toBe(false);
		expect(insertKey(key("I", { ctrlKey: true, shiftKey: true }), here)).toBe(false);
		expect(insertKey(key("i", { ctrlKey: true, altKey: true }), here)).toBe(false);
		expect(insertKey(key("u", { ctrlKey: true }), here)).toBe(false);
	});

	it("is left to a field, a dialog, a touch screen and anywhere outside DataModel and the view", () => {
		const press = key("i", { ctrlKey: true });
		expect(insertKey(press, { ...here, typing: true })).toBe(false);
		expect(insertKey(press, { ...here, dialog: true })).toBe(false);
		expect(insertKey(press, { ...here, touch: true })).toBe(false);
		expect(insertKey(press, { ...here, inSurface: false })).toBe(false);
	});

	it("takes the keys from DataModel's rows and the 3D view, not from Properties, a graph or code", () => {
		// No DOM here: an element that answers `closest` from the selectors it sits in.
		const was = (globalThis as { Element?: unknown }).Element;
		class Fake {
			constructor(private within: string[]) {}
			closest(selectors: string) {
				return selectors.split(",").some((s) => this.within.includes(s.trim())) ? this : null;
			}
		}
		(globalThis as { Element?: unknown }).Element = Fake;
		try {
			expect(INSERT_SURFACES.split(", ")).toEqual([".place-browser", ".viewport", ".vp-dock"]);
			expect(inInsertSurface(new Fake([".place-browser"]) as never)).toBe(true);
			expect(inInsertSurface(new Fake([".viewport"]) as never)).toBe(true);
			expect(inInsertSurface(new Fake([".vp-dock"]) as never)).toBe(true);
			expect(inInsertSurface(new Fake([".place-browser", ".place-properties"]) as never)).toBe(
				false,
			);
			expect(inInsertSurface(new Fake([".graph", ".cm-editor"]) as never)).toBe(false);
			expect(inInsertSurface(null)).toBe(false);
		} finally {
			(globalThis as { Element?: unknown }).Element = was;
		}
	});
});

describe("where Insert Object adds", () => {
	// DataModel's rows: class number, name, parent.
	const classes = ["Workspace", "Part", "Lighting"];
	const nodes: [number, string, number, number][] = [
		[2, "Lighting", -1, 0],
		[0, "Workspace", -1, 0],
		[1, "Floor", 1, 0],
		[1, "Wall", 1, 0],
	];
	const classOf = (i: number) => classes[nodes[i][0]];

	it("adds under the row picked, the last of several, which Properties shows", () => {
		expect(insertParent(nodes, classOf, 2)).toBe(2);
		expect(insertParent(nodes, classOf, 0)).toBe(0);
	});

	it("adds under Workspace with nothing picked, and nowhere in a place without one", () => {
		expect(insertParent(nodes, classOf, null)).toBe(1);
		expect(insertParent(nodes.slice(0, 1), classOf, null)).toBe(null);
	});

	it("puts parts and Models in front of the camera, at their own size; nothing else", () => {
		for (const cls of ["Part", "WedgePart", "MeshPart", "TrussPart", "SpawnLocation", "Model"])
			expect(placedInFront(cls)).toBe(true);
		for (const cls of ["Folder", "Script", "PointLight", "Workspace", "Attachment"])
			expect(placedInFront(cls)).toBe(false);
		expect(insertSize("Part")).toEqual([4, 1.2, 2]);
		expect(insertSize("TrussPart")).toEqual([2, 2, 2]);
		expect(insertSize("Model")).toEqual([0, 0, 0]);
	});
});

describe("the spot in front of the camera", () => {
	const eye = [0, 10, 0];
	const ahead = [0, 0, -1];

	it("is out along the centre ray where nothing is near", () => {
		expect(insertSpot(eye, ahead, null, [4, 1, 2], 0)).toEqual([0, 10, -INSERT_DISTANCE]);
		// A part met past it is too far to rest on.
		const far = { t: INSERT_DISTANCE + 5, normal: [0, 0, 1] };
		expect(insertSpot(eye, ahead, far, [4, 1, 2], 0)).toEqual([0, 10, -INSERT_DISTANCE]);
	});

	it("sits on a floor the centre ray meets nearer, its box on the face", () => {
		const down = [0, -Math.SQRT1_2, -Math.SQRT1_2];
		// The floor's top at y 0: met 10 * sqrt 2 along, at 0, 0, -10.
		const hit = { t: 10 * Math.SQRT2, normal: [0, 1, 0] };
		const at = insertSpot(eye, down, hit, [4, 1.2, 2], 0);
		expect(at[0]).toBeCloseTo(0, 9);
		expect(at[1]).toBeCloseTo(0.6, 9);
		expect(at[2]).toBeCloseTo(-10, 9);
	});

	it("stands off a wall by half its depth", () => {
		const hit = { t: 6, normal: [0, 0, 1] };
		expect(insertSpot(eye, ahead, hit, [4, 1, 2], 0)).toEqual([0, 10, -5]);
	});

	it("keeps to the Move snap, but never off the face it rests on", () => {
		const slant = [0.6, 0, -0.8];
		const free = insertSpot([0.3, 10.2, 0], slant, null, [4, 1, 2], 1);
		expect(free).toEqual([9, 10, -12]);
		const hit = { t: 5, normal: [0, 1, 0] };
		const rest = insertSpot([0.3, 10.2, 0], slant, hit, [4, 1.2, 2], 1);
		// X and Z to whole studs; Y on the face, 0.6 above where it was met.
		expect(rest[0]).toBe(3);
		expect(rest[2]).toBe(-4);
		expect(rest[1]).toBeCloseTo(10.8, 9);
	});

	/** The 3D view's menu on empty space: what it adds goes where the press was, however far. */
	it("rests on what a pressed ray meets far off, a large model too", () => {
		const far = { t: 200, normal: [0, 1, 0] };
		// The centre ray's reach leaves it in front of the camera; a press's puts it there.
		expect(insertSpot(eye, ahead, far, [4, 1, 2], 0)).toEqual([0, 10, -INSERT_DISTANCE]);
		expect(insertSpot(eye, ahead, far, [4, 1, 2], 0, AIMED_REACH)).toEqual([0, 10.5, -200]);
		// A model larger than INSERT_DISTANCE sits on it too, rather than out where it is seen whole.
		expect(insertSpot(eye, ahead, far, [40, 10, 40], 0, AIMED_REACH)).toEqual([0, 15, -200]);
		// The sky: out along the pressed ray, as the centre ray's is.
		expect(insertSpot(eye, ahead, null, [4, 1, 2], 0, AIMED_REACH)).toEqual([
			0,
			10,
			-INSERT_DISTANCE,
		]);
		expect(
			insertSpot(eye, ahead, { t: AIMED_REACH + 1, normal: [0, 1, 0] }, [4, 1, 2], 0, AIMED_REACH),
		).toEqual([0, 10, -INSERT_DISTANCE]);
	});
});

describe("an Insert Object add", () => {
	it("sends where the part goes with the add Add Instance… sends, a Roswaal object nowhere", () => {
		const change = numberedChange(
			addChange(4, "Part", "Workspace", false, undefined, [1, 2, 3]),
			true,
		);
		expect(change).toEqual({
			kind: "add",
			index: 4,
			className: "Part",
			name: "Part",
			at: [1, 2, 3],
			numbered: true,
		});
		expect(addChange(4, "Part", "Workspace", false)).not.toHaveProperty("at");
		expect(addChange(4, "SSREffect", "Lighting", true, undefined, [1, 2, 3])).not.toHaveProperty(
			"at",
		);
	});

	it("puts a part's CFrame or a Model's pivot there, square to the world; nothing else", () => {
		const frame = { position: [1, 2, 3], rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
		expect(placedAt("WedgePart", [1, 2, 3])).toEqual(
			new Map([["CFrame", { type: "CFrame", value: frame }]]),
		);
		expect(placedAt("Model", [1, 2, 3])).toEqual(
			new Map([["WorldPivotData", { type: "OptionalCFrame", value: frame }]]),
		);
		expect(placedAt("Folder", [1, 2, 3])).toBeUndefined();
		expect(placedAt("Part", [1, Number.NaN, 3])).toBeUndefined();
		expect(placedAt("Part", "1,2,3")).toBeUndefined();
	});
});

describe("Insert Object through the instance route", () => {
	let root = "";
	afterEach(async () => {
		if (root) await rm(root, { recursive: true, force: true });
	});

	type Outline = {
		stamp: string;
		outline: { nodes: [number, string, number, number][] };
		index?: number;
		undo?: { kind: string; index: number };
	};

	it("makes the part where it was sent, picked, as one step that one undo takes", async () => {
		root = await mkdtemp(path.join(os.tmpdir(), "roswaal-insert-"));
		await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
		await writeFile(
			path.join(root, "place.rbxl"),
			buildPlace([
				service("Workspace", [{ className: "Part", name: "Floor" }]),
				service("Lighting"),
			]),
		);
		const session = new ApiSession({});
		await session.openAt(root);
		const place = (await session.handle("GET", "/place")) as Outline;
		const at = (p: Outline, name: string) => p.outline.nodes.findIndex(([, n]) => n === name);
		const answer = (await session.handle("POST", "/place/instance", {
			body: {
				stamp: place.stamp,
				kind: "add",
				index: at(place, "Workspace"),
				className: "Part",
				name: "Part",
				at: [3, 0.6, -10],
			},
		})) as Outline;
		// What the tree picks after an add.
		expect(answer.index).toBe(at(answer, "Part"));
		expect(answer.undo).toEqual({ kind: "delete", index: answer.index });
		await session.handle("POST", "/place/save", { body: {} });
		const saved = readRbx(await readFile(path.join(root, "place.rbxl")));
		const part = saved.instances.find((i) => i.name === "Part")!;
		expect(pathOf(part)).toEqual(["Workspace", "Part"]);
		expect(part.props.get("CFrame")?.value).toEqual({
			position: [3, expect.closeTo(0.6, 5), -10],
			rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1],
		});
		// The one undo the add answered takes it all back.
		const now = (await session.handle("GET", "/place")) as Outline;
		const undone = (await session.handle("POST", "/place/instance", {
			body: { stamp: now.stamp, ...answer.undo },
		})) as Outline;
		expect(at(undone, "Part")).toBe(-1);
		expect(at(undone, "Floor")).not.toBe(-1);
	});
});

describe("Insert Object before DataModel has read the place", () => {
	it("opens the picker at once where a tree has read it", () => {
		const opened: (number | null)[] = [];
		const stop = setPlaceInserter((picked) => {
			opened.push(picked);
			return true;
		});
		expect(requestInsert(7)).toBe("opened");
		expect(opened).toEqual([7]);
		expect(takePendingInsert()).toBeNull();
		stop();
	});

	it("waits, with the 3D view's pick, for a tree to mount and read the place", () => {
		// None mounted: the editor brings the panel out and the press waits.
		expect(requestInsert(3, 1000)).toBe("waiting");
		expect(takePendingInsert(1500)).toEqual({ picked: 3 });
		expect(takePendingInsert(1500)).toBeNull();
		// Mounted, its place not read yet.
		const stop = setPlaceInserter(() => false);
		expect(requestInsert(null, 2000)).toBe("waiting");
		stop();
		expect(takePendingInsert(2000 + INSERT_WAIT + 1)).toBeNull();
	});

	it("carries the 3D view's menu's ask: Workspace, the press's ray, and a class at once", () => {
		const aim = { eye: [0, 10, 0], dir: [0, -1, 0] };
		const asked: unknown[] = [];
		const stop = setPlaceInserter((picked, ask) => {
			asked.push({ picked, ask });
			return true;
		});
		expect(requestInsert(null, 0, { workspace: true, aim, className: "Part" })).toBe("opened");
		expect(asked).toEqual([{ picked: null, ask: { workspace: true, aim, className: "Part" } }]);
		stop();
		// Waiting for a tree, it keeps the ask.
		expect(requestInsert(null, 1000, { workspace: true, aim })).toBe("waiting");
		expect(takePendingInsert(1500)).toEqual({ picked: null, ask: { workspace: true, aim } });
	});

	it("puts the menu's Insert model… files where the press was, waiting for a tree if need be", () => {
		const aim = { eye: [0, 10, 0], dir: [0, 0, -1] };
		const file = { name: "Crate.rbxm" } as File;
		expect(offerModels([file], 1000, aim)).toBe("waiting");
		expect(takePendingModels(1500)).toEqual({ files: [file], aim });
		const taken: unknown[] = [];
		const stop = setModelTaker((files, at) => {
			taken.push({ files, at });
			return true;
		});
		expect(offerModels([file], 2000, aim)).toBe("taken");
		expect(taken).toEqual([{ files: [file], at: aim }]);
		stop();
		expect(takePendingModels(2000)).toBeNull();
	});

	it("forgets a tree once it unmounts, and not one mounted after it", () => {
		const first = setPlaceInserter(() => true);
		const second = setPlaceInserter(() => true);
		first();
		expect(requestInsert(null)).toBe("opened");
		second();
		expect(requestInsert(null)).toBe("waiting");
		takePendingInsert();
	});
});

describe("Add Instance… from a row's menu", () => {
	it("asks the open 3D view where a part or a Model goes, at its size", async () => {
		const asked: number[][] = [];
		const view = async (size: readonly number[]) => {
			asked.push([...size]);
			return [1, 2, 3];
		};
		expect(await spotFor("Part", view)).toEqual([1, 2, 3]);
		expect(await spotFor("Model", view)).toEqual([1, 2, 3]);
		expect(asked).toEqual([
			[4, 1.2, 2],
			[0, 0, 0],
		]);
	});

	it("leaves it where a fresh one is made with no view open, for other classes, or if asking fails", async () => {
		const view = async () => [1, 2, 3];
		expect(await spotFor("Part", undefined)).toBeNull();
		expect(await spotFor("Part", async () => null)).toBeNull();
		expect(await spotFor("Folder", view)).toBeNull();
		expect(
			await spotFor("Part", async () => {
				throw new Error("409");
			}),
		).toBeNull();
	});
});
