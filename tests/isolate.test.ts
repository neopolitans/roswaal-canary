/**
 * What Isolate shows (core/isolate.ts, viewport/isolate.ts, alignGrid.ts):
 * the instances picked, as the model file they would make holds them; the
 * same scene for a .rbxm read by itself; the grid and the camera; and which
 * of a place's rows are shown as the place is changed.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type FollowedOn, noteFollowed } from "../src/app/placeFollow.js";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { RbxDocument, RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx, walk } from "../src/core/rbx/index.js";
import { writeModel } from "../src/core/rbx/model.js";
import { writeBinaryPlace } from "../src/core/rbx/serialize.js";
import {
	flatness,
	gridOrigin,
	gridPlanes,
	MARK_FLOATS,
	Marks,
	markCells,
	squareOn,
	strongEvery,
} from "../src/extensions/placeEditor/app/viewport/alignGrid.js";
import {
	framing,
	gridUnder,
	Isolation,
	openModel,
	sizeMarks,
} from "../src/extensions/placeEditor/app/viewport/isolate.js";
import {
	ISOLATE_GREY,
	isolateLight,
	lightShownAs,
	modelRoots,
	modelScene,
	needsModelScene,
	onlyRows,
	pieceOf,
	rowsWithin,
	sceneBox,
	sizeSaid,
} from "../src/extensions/placeEditor/core/isolate.js";
import {
	LIGHT_STRIDE,
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import { richPlace as made, reading, sceneBits, wholeScene } from "./sceneplaces.js";

const TILES = new Uint8Array(readFileSync("examples/cliffside-tiles/CliffsideTiles.rbxm"));

/** As a place is opened: read from its file, its numbers the 32-bit ones a file holds. */
const richPlace = (options?: { highlight?: boolean }) => readRbx(writeBinaryPlace(made(options)));

const named = (doc: RbxDocument, ...path: string[]): RbxInstance => {
	let at: RbxInstance | undefined = doc.roots.find((r) => r.name === path[0]);
	for (const name of path.slice(1)) at = at?.children.find((c) => c.name === name);
	if (!at) throw new Error(`no ${path.join(".")}`);
	return at;
};

/** A scene's rows by the part each is of, in no order: a filter keeps the place's, a model has its own. */
function rowsOf(scene: PlaceScene) {
	const out: string[] = [];
	for (const set of ["kinds", "translucent"] as const)
		for (const kind of SCENE_KINDS) {
			const { data, count } = scene[set][kind];
			const words = new Uint32Array(data.buffer, data.byteOffset, count * SCENE_STRIDE);
			for (let i = 0; i < count; i++) {
				const row = [...words.subarray(i * SCENE_STRIDE, (i + 1) * SCENE_STRIDE)];
				// Its mesh by name: a place's list and a model's have it in other slots.
				const slot = (row[14] >>> 16) & 0x7fff;
				const mesh = slot > 0 ? JSON.stringify(scene.meshes?.[slot - 1]) : "";
				row[14] = (row[14] & 0x8000ffff) >>> 0;
				out.push(`${set} ${kind} ${row.join()} ${mesh}`);
			}
		}
	return out.sort();
}

describe("what is isolated", () => {
	it("is what Save as RBXM writes: the same scene as its file read back", () => {
		const doc = richPlace({ highlight: true });
		const { index } = reading(doc);
		for (const picked of [
			[named(doc, "Workspace", "Rig")],
			[named(doc, "Workspace", "Rig", "Hull"), named(doc, "Workspace", "Shapes")],
			[named(doc, "Workspace", "Rig", "Ray"), named(doc, "Workspace", "Rig", "Fixed")],
			[named(doc, "Workspace", "Unions"), named(doc, "Workspace", "Glow")],
			// One inside another, and out of order: in it once.
			[named(doc, "Workspace", "Shapes", "Loose"), named(doc, "Workspace", "Shapes")],
		]) {
			const nodes = outlinePlace(doc).outline.nodes;
			const roots = modelRoots(
				nodes,
				picked.map((inst) => index.get(inst) as number),
			);
			const { order } = outlinePlace(doc);
			const here = modelScene(
				roots.map((i) => order[i]),
				(inst) => index.get(inst),
			);
			const file = readRbx(writeModel(picked));
			// Each instance in the file by the number of the one it was written from.
			const was = [...walk(roots.map((i) => order[i]))];
			const of = new Map([...walk(file.roots)].map((inst, i) => [inst, index.get(was[i])]));
			const there = modelScene(file.roots, (inst) => of.get(inst));
			expect(sceneBits(there)).toEqual(sceneBits(here));
		}
	});

	it("is told from the place's own scene the same, row for row", () => {
		const doc = richPlace({ highlight: true });
		const read = reading(doc);
		const whole = wholeScene(read);
		const { nodes } = outlinePlace(doc).outline;
		for (const inst of [
			named(doc, "Workspace", "Rig"),
			named(doc, "Workspace", "Shapes"),
			named(doc, "Workspace", "Unions"),
			named(doc, "Workspace", "Shapes", "Statue"),
		]) {
			const ids = rowsWithin(nodes, [read.index.get(inst) as number]);
			const model = modelScene([inst], (one) => read.index.get(one));
			const { adornments, highlights } = model;
			const shown = onlyRows(whole, ids, { adornments, highlights });
			expect(rowsOf(shown)).toEqual(rowsOf(model));
			for (const key of ["pivots", "locked", "effects", "lights", "lightParts"] as const)
				expect({ [key]: shown[key] }).toEqual({ [key]: model[key] });
			expect(shown.images?.length).toBe(model.images?.length);
			expect(shown.unions?.map((use) => use.id)).toEqual(model.unions?.map((use) => use.id));
			expect(sceneBox(shown)).toEqual(sceneBox(model));
		}
		// The lights of its parts and no other's, told at once from the place's scene; what is
		// adorned, only the scene of them alone can say.
		const wheel = read.index.get(named(doc, "Workspace", "Rig", "Wheel")) as number;
		expect(whole.lights?.length).toBeGreaterThan(0);
		expect(onlyRows(whole, new Set([wheel])).lights).toBeUndefined();
		expect(needsModelScene(whole, new Set([wheel]))).toBe(true);
		expect(whole.lightParts?.length).toBe((whole.lights?.length ?? 0) / LIGHT_STRIDE);
		for (const part of whole.lightParts ?? [])
			expect(onlyRows(whole, new Set([part])).lights?.length).toBeGreaterThan(0);
		expect(
			needsModelScene({ ...whole, adornments: undefined, highlights: undefined }, new Set([wheel])),
		).toBe(false);
		// A light picked without the part it is in lights nothing, as in a model file.
		const lamps = [...read.index].filter(([inst]) => inst.className.endsWith("Light"));
		expect(lamps.length).toBeGreaterThan(0);
		expect(onlyRows(whole, new Set(lamps.map(([, row]) => row))).lights).toBeUndefined();
	});

	it("has nothing of the place round it: no camera, Terrain, sky, weather or effects", () => {
		const doc = richPlace();
		const read = reading(doc);
		const shown = onlyRows(wholeScene(read), rowsWithin(outlinePlace(doc).outline.nodes, [1]));
		expect(shown.camera).toBeUndefined();
		expect(shown.terrain).toBeUndefined();
		const light = isolateLight();
		expect(light).toMatchObject({ sunShadows: false, hazeDensity: 0, fog: { on: false } });
		for (const none of ["clouds", "mist", "weather", "water", "skybox", "sunImage"] as const)
			expect(light[none]).toBeUndefined();
		expect(light.post).toEqual({ notDrawn: [] });
	});

	it("drops what reaches outside it, and changes nothing in the place", () => {
		const doc = richPlace({ highlight: true });
		const { index } = reading(doc);
		const before = writeBinaryPlace(doc);
		const idOf = (inst: RbxInstance) => index.get(inst);
		// The Beam without its Attachments, a weld without its parts, a Highlight without its Model.
		const alone = modelScene(
			["Ray", "Fixed", "Joint"].map((name) => named(doc, "Workspace", "Rig", name)),
			idOf,
		);
		expect(alone.effects).toBeUndefined();
		expect(alone.gizmos).toBeUndefined();
		expect(modelScene([named(doc, "Workspace", "Glow")], idOf).highlights).toBeUndefined();
		expect(sceneBox(alone)).toBeNull();
		// Its weld joins it to a part that is not shown.
		const hull = rowsWithin(outlinePlace(doc).outline.nodes, [
			index.get(named(doc, "Workspace", "Rig", "Hull")) as number,
		]);
		expect(onlyRows(wholeScene({ doc, index }), hull).gizmos?.joints).toEqual([]);
		expect(writeBinaryPlace(doc)).toEqual(before);
	});

	it("is found in any service, and never is one", () => {
		const doc = richPlace();
		const store = named(doc, "Workspace", "Rig");
		const workspace = named(doc, "Workspace");
		const stored = named(doc, "ServerStorage");
		workspace.children.splice(workspace.children.indexOf(store), 1);
		stored.children.push(store);
		store.parent = stored;
		const read = reading(doc);
		const { nodes } = outlinePlace(doc).outline;
		const at = read.index.get(store) as number;
		expect(wholeScene(read).lights).toBeUndefined();
		const scene = modelScene([store], (inst) => read.index.get(inst));
		expect(rowsOf(scene).length).toBe(3);
		expect(scene.lights?.length).toBeGreaterThan(0);
		expect(modelRoots(nodes, [at, read.index.get(stored) as number, at + 1])).toEqual([at]);
	});
});

describe("a model file by itself", () => {
	it("is the same scene, with its own grid, light and framing", () => {
		const model = openModel(TILES);
		if (!model) throw new Error("nothing in it");
		expect(model.outline.nodes[0][1]).toBe("CliffsideTiles");
		const parts = SCENE_KINDS.reduce(
			(n, k) => n + model.kinds[k].count + model.translucent[k].count,
			0,
		);
		expect(parts).toBeGreaterThan(1500);
		expect(model.lighting).toEqual(isolateLight());
		// One tile of it, as picked: 8 studs wide, on its foot.
		const at = model.outline.nodes.findIndex((n) => n[1] === "Wall_8x8x8_Shoji");
		const tile = onlyRows(model, rowsWithin(model.outline.nodes, [at]));
		const box = sceneBox(tile);
		if (!box) throw new Error("no box");
		const grid = gridUnder(box, 0.5, true);
		expect(grid).toMatchObject({ step: 0.5, every: 4, on: true });
		expect(grid.origin[1]).toBe(box.low[1]);
		// Its edges are on lines.
		for (const a of [0, 2])
			for (const v of [box.low[a]])
				expect(Math.abs((v - grid.origin[a]) / 0.5) % 1).toBeCloseTo(0, 5);
		const seen = framing(box, { yaw: 0.7, pitch: 0 }, Math.tan(0.6), 1.6);
		expect(seen.pitch).toBeGreaterThan(0.3);
		const reach = Math.hypot(...box.low.map((v, a) => box.high[a] - v));
		expect(seen.dist).toBeGreaterThan(reach / 2);
		expect(seen.dist).toBeLessThan(reach * 2);
	});

	it("is none where there is nothing in it to see", () => {
		const doc = richPlace();
		const beam = named(doc, "Workspace", "Rig", "Ray");
		expect(openModel(writeModel([beam]))).toBeNull();
	});

	it("is read off the very bytes Save as RBXM writes of a place", () => {
		const doc = richPlace();
		const rig = named(doc, "Workspace", "Rig");
		const model = openModel(writeModel([rig]));
		const { index } = reading(doc);
		const here = modelScene([rig], (inst) => index.get(inst));
		expect(model && sceneBox(model)).toEqual(sceneBox(here));
		expect(model?.lights).toEqual(here.lights);
	});
});

describe("the light", () => {
	it("shows the grey it is asked for, whichever way is looked", () => {
		const curve = (v: number) =>
			(v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
		for (const level of [0, 53, 128, 220])
			expect(curve(lightShownAs(level)) ** (1 / 2.2) * 255).toBeCloseTo(level, 1);
		const { zenith, horizon, ground, sunDisc } = isolateLight();
		expect(horizon).toEqual(zenith);
		expect(ground).toEqual(zenith);
		expect(zenith).toEqual(ISOLATE_GREY.map(lightShownAs));
		expect(sunDisc).toBeGreaterThan(1);
	});
});

describe("the grid", () => {
	const box = { low: [10.25, 3, -4], high: [18.25, 7, 5] };

	it("has a strong line every four halving steps, or ten decimal ones", () => {
		expect([0.25, 0.5, 1, 4, 16].map(strongEvery)).toEqual([4, 4, 4, 4, 4]);
		expect([0.1, 0.2, 0.05, 5, 10].map(strongEvery)).toEqual([10, 10, 10, 10, 10]);
		expect(strongEvery(3)).toBe(4);
	});

	it("stands at the piece's foot, its lines on the piece's edge", () => {
		const at = gridOrigin(box, 1);
		expect(at).toEqual([14.25, 3, 1]);
		expect(gridOrigin(box, 16)[0]).toBe(10.25);
	});

	it("is on the wall a view is square on to, and the ground otherwise", () => {
		const eye = [14.25, 5, 40];
		const target = { width: 800, height: 600, pixel: 1 };
		const vp = new Float32Array(16);
		const look = gridUnder(box, 1, true);
		expect(squareOn([0, 0, -1])).toEqual({ axis: 2, share: 1 });
		expect(squareOn([1, -1, 0])).toBeNull();
		const square = gridPlanes(look, vp, { eye, at: [14.25, 5, 0] }, target);
		expect(square.length).toBe(1);
		// Behind the piece, seen from in front.
		expect([square[0][40], square[0][30]]).toEqual([2, box.low[2] - look.origin[2]]);
		const above = gridPlanes(look, vp, { eye: [30, 30, 40], at: [14, 5, 0] }, target);
		expect(above.map((plane) => plane[40])).toEqual([1]);
		const [, wall] = gridPlanes(look, vp, { eye: [16, 5, 40], at: [14.25, 5, 0] }, target);
		expect(wall[31]).toBeGreaterThan(0);
		expect(wall[31]).toBeLessThan(1);
		expect(gridPlanes({ ...look, on: false }, vp, { eye, at: [0, 0, 0] }, target)[0][31]).toBe(0);
	});

	it("flattens a view only straight along an axis", () => {
		expect(flatness([0, 0, -1])).toBeCloseTo(1 / 16);
		expect(flatness([0, -5, 0.001])).toBeCloseTo(1 / 16);
		expect(flatness([0.05, 0, -1])).toBe(1);
		expect(flatness([1, -1, 1])).toBe(1);
	});

	it("shades the ground under each copy, the original's too", () => {
		const cell = (x: number) => ({
			centre: [x, 2, 0],
			halves: [
				[1, 0, 0],
				[0, 1, 0],
				[0, 0, 1],
			],
		});
		const marks = new Marks([0, 0, 0]);
		markCells(marks, [cell(0), cell(2), cell(4)], 0);
		expect(marks.build().length).toBe(3 * MARK_FLOATS);
	});
});

describe("its sizes", () => {
	const piece = pieceOf([8, 0, 0, 0, 4, 0, 0, 0, 2, 0, 2, 0]);

	it("are said in studs, a small one to a thousandth", () => {
		expect(sizeSaid([8, 4, 2])).toBe("8 × 4 × 2 studs");
		expect(sizeSaid([0.05, 1.256, 2048])).toBe("0.05 × 1.26 × 2,048 studs");
	});

	it("stand beside three edges, and not one seen end on", () => {
		if (!piece) throw new Error("no piece");
		// Straight on: nothing in or out of the screen is measured.
		const flat = (p: number[]): [number, number] => [400 + p[0] * 20, 300 - p[1] * 20];
		const marks = sizeMarks(piece, [0, 2, 1000], flat);
		expect(marks.map((mark) => mark.axis)).toEqual([0, 1]);
		// The width under it, the height to its left.
		expect(marks[0].label[1]).toBeGreaterThan(300);
		expect(marks[1].label[0]).toBeLessThan(400 - 80);
		const turned = (p: number[]): [number, number] => [
			400 + (p[0] - p[2]) * 17,
			300 + (p[0] + p[2]) * 10 - p[1] * 20,
		];
		expect(sizeMarks(piece, [50, 40, 50], turned).map((mark) => mark.axis)).toEqual([0, 1, 2]);
	});
});

describe("which rows are shown, as the place changes", () => {
	type Node = [number, string, number, number];
	const nodes = (...of: [string, number][]): Node[] => of.map(([name, up]) => [0, name, up, 0]);
	const before = nodes(["Workspace", -1], ["A", 0], ["In", 1], ["B", 0], ["C", 0]);
	const note = (after: Node[], to: FollowedOn["to"], made: FollowedOn["made"] = []) =>
		noteFollowed({ before, after, to, made });

	it("are the roots picked and what is in them", () => {
		const alone = new Isolation(before, [1, 2, 4]);
		expect(alone.roots).toEqual([1, 4]);
		expect([...alone.ids]).toEqual([1, 2, 4]);
		expect(alone.name()).toBe("2 instances");
		expect(alone.inWorkspace(0)).toBe(true);
		expect(new Isolation(before, [0]).roots).toEqual([]);
	});

	it("follow the tree where it says, and names until it has", () => {
		const alone = new Isolation(before, [3]);
		// B2 made before it: by name while nobody has said, then for certain.
		const after = nodes(["Workspace", -1], ["A", 0], ["In", 1], ["B", 0], ["B", 0], ["C", 0]);
		alone.follow(after);
		expect(alone.roots).toEqual([3]);
		expect(alone.waiting).toBe(true);
		note(after, (i) => (i < 3 ? i : i + 1), [{ index: 3, how: "made" }]);
		expect(alone.follow(after)).toBe("other");
		// The copy made is shown with what it is a copy of.
		expect(alone.roots).toEqual([4, 3]);
		expect(alone.waiting).toBe(false);
	});

	it("take in a Folder put round them, and leave out one put round others", () => {
		const after = nodes(["Workspace", -1], ["A", 0], ["In", 1], ["Set", 0], ["B", 3], ["C", 3]);
		const to = (i: number) => (i < 3 ? i : i + 1);
		note(after, to, [{ index: 3, how: "around" }]);
		const inside = new Isolation(before, [3]);
		inside.follow(after);
		expect([...inside.ids].sort()).toEqual([3, 4, 5]);
		expect(inside.name()).toBe("Set");
		const outside = new Isolation(before, [1]);
		expect(outside.follow(after)).toBe("same");
		// Taken away by an undo, what was picked is still shown.
		noteFollowed({
			before: after,
			after: before,
			to: (i) => (i < 3 ? i : i === 3 ? undefined : i - 1),
			made: [],
		});
		inside.follow(before);
		expect(inside.roots).toEqual([3]);
	});

	it("are gone with what was deleted, and come back with it while others stay", () => {
		const less = nodes(["Workspace", -1], ["A", 0], ["In", 1], ["C", 0]);
		note(less, (i) => (i < 3 ? i : i === 3 ? undefined : i - 1));
		expect(new Isolation(before, [3]).follow(less)).toBe("gone");
		const two = new Isolation(before, [3, 4]);
		expect(two.follow(less)).toBe("other");
		expect(two.roots).toEqual([3]);
		const back = nodes(["Workspace", -1], ["A", 0], ["In", 1], ["B", 0], ["C", 0], ["D", 0]);
		noteFollowed({
			before: less,
			after: back,
			to: (i) => (i < 3 ? i : 4),
			made: [
				{ index: 3, how: "restored" },
				{ index: 5, how: "restored" },
			],
		});
		two.follow(back);
		// B is back; D, never shown, is not.
		expect(two.roots.sort()).toEqual([3, 4]);
	});
});
