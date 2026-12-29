/**
 * Focus on what was made here (`viewport/madeFrom.ts`): a note, a drawing and
 * a sculpture are gone to where they were made from, then brought near; and
 * the camera a sculpture's recipe keeps (`core/flow/seen.ts`), through all a
 * place does to it.
 */

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useTransport } from "../src/app/api.js";
import { applyMotion } from "../src/app/motion.js";
import { isShape, shapesChange } from "../src/app/placeShapes.js";
import { type FlowShape, readRecipe } from "../src/core/flow/recipe.js";
import { backOf, frontOf, seenBy, viewOf } from "../src/core/flow/seen.js";
import { shapePieces } from "../src/core/flow/shape.js";
import { flipShape, moveShape, sizeShape, spinShape } from "../src/core/flow/transform.js";
import type { PlaceOutline } from "../src/core/rbx/browse.js";
import type { CFrameValue, RbxInstance } from "../src/core/rbx/dom.js";
import { recipeOf } from "../src/core/rbx/flowMark.js";
import { composeFrame } from "../src/core/rbx/frames.js";
import { flowModel, readFlow } from "../src/core/rbx/instanceFlow.js";
import { writeBinaryPlace } from "../src/core/rbx/serialize.js";
import {
	type DrawnFrom,
	keptLine,
	newLayer,
	type Paper,
	type Sketch,
	type SketchLine,
} from "../src/core/sketches/sketch.js";
import { thingsOf } from "../src/core/sketches/things.js";
import { SketchBook } from "../src/extensions/placeEditor/app/sketches/book.js";
import { listenSketchKeys } from "../src/extensions/placeEditor/app/sketches/listen.js";
import type {
	SketchPose,
	SketchSession,
} from "../src/extensions/placeEditor/app/sketches/session.js";
import {
	ViewportController,
	type ViewportPlace,
} from "../src/extensions/placeEditor/app/viewport/controller.js";
import {
	isAt,
	madeOfRow,
	madeOfShape,
	madePose,
	nearPose,
} from "../src/extensions/placeEditor/app/viewport/madeFrom.js";
import { ApiSession } from "../src/server/routes.js";
import {
	someFall,
	someLoop,
	somePath,
	someRings,
	someSwell,
	someWave,
	tidy,
} from "./flowshapes.js";
import { richPlace } from "./sceneplaces.js";

const DEG = 180 / Math.PI;
const FROM: DrawnFrom = { eye: [12, 9, 30], yaw: 25, pitch: 14, dist: 22, fov: 70 };
const TAN = Math.tan(35 / DEG);
const lens = { tan: TAN, aspect: 1.6 };
const here = { yaw: 2, pitch: 0.4 };

const near = (a: readonly number[], b: readonly number[], by = 0.03) =>
	a.forEach((v, i) => {
		expect(Math.abs(v - b[i]), `${a} and ${b}`).toBeLessThan(by);
	});
const eyeOf = ({ target, yaw, pitch, dist }: SketchPose) => {
	const back = backOf({ yaw: yaw * DEG, pitch: pitch * DEG });
	return target.map((v, a) => v + dist * back[a]);
};

const SHAPES: [string, FlowShape][] = [
	["a line", tidy(somePath(3))],
	["a loop", tidy(someLoop(4))],
	["rings", tidy(someRings(9))],
	["a swell", tidy(someSwell(2))],
	["a wave", tidy(someWave(2))],
	["a fall", tidy(someFall(2))],
];

describe("the camera a sculpture keeps", () => {
	it.each(SHAPES)("is where it was, and is not made anew: %s", (_, f) => {
		const seen = seenBy(f, FROM);
		const view = viewOf(seen) as DrawnFrom;
		near(view.eye, FROM.eye);
		near([view.yaw, view.pitch, view.dist, view.fov], [25, 14, 22, 70], 0.1);
		expect(seenBy(seen, { ...FROM, eye: [0, 0, 0] })).toBe(seen);
		expect(viewOf(f)).toBeNull();
		expect(seenBy(f, null)).toBe(f);
		// What it saw is said only where that is not what most see.
		expect(seen.seen).toHaveLength(6);
		expect(viewOf(seenBy(f, { ...FROM, fov: 40.04 }))?.fov).toBe(40);
	});

	it.each(SHAPES)("goes along as it is moved, turned, sized and mirrored: %s", (_, f) => {
		const seen = seenBy(f, FROM);
		const about = [3, 1, -2];
		near(viewOf(moveShape(seen, [5, 0, -7]))?.eye ?? [], [17, 9, 23]);
		const spun = viewOf(spinShape(seen, [0, 1, 0], 90, [0, 0, 0])) as DrawnFrom;
		near(spun.eye, [30, 9, -12]);
		near([spun.yaw, spun.pitch], [115, 14], 0.1);
		const large = viewOf(sizeShape(seen, [2, 2, 2], about)) as DrawnFrom;
		near(
			large.eye,
			FROM.eye.map((v, a) => about[a] + (v - about[a]) * 2),
		);
		near([large.yaw, large.pitch, large.dist], [25, 14, 44], 0.1);
		// Of one that has been turned, too.
		const turned = spinShape(seen, [0, 1, 0], 90, [0, 0, 0]);
		const both = viewOf(sizeShape(turned, [2, 2, 2], about)) as DrawnFrom;
		near(
			both.eye,
			spun.eye.map((v, a) => about[a] + (v - about[a]) * 2),
			0.05,
		);
		const other = viewOf(flipShape(seen, [0, 0, 0])) as DrawnFrom;
		near(other.eye, [-12, 9, 30]);
		near([other.yaw, other.pitch], [-25, 14], 0.1);
	});

	it("is nothing where it is no camera, and no recipe is refused for it", () => {
		const [, f] = SHAPES[0];
		for (const seen of [
			"here",
			[1, 2, 3],
			[1, 2, 3, 1, 2, 3],
			[1, 2, 3, 4, 5, null],
			[1, 2, 3, 4, 5, 6, 700],
			[1, 2, 3, 4, 5, 1e9],
		]) {
			const { shape, problem } = readRecipe({ ...f, seen });
			expect(problem).toBeUndefined();
			expect(shape).toEqual(f);
		}
	});

	const frameOf = (inst: RbxInstance) => inst.props.get("CFrame")?.value as CFrameValue;
	it.each(SHAPES)("is in its Model, and changes no piece of it: %s", (_, f) => {
		const [bare, model] = [flowModel(f, "Shape"), flowModel(seenBy(f, FROM), "Shape")];
		expect(model.children.map(frameOf)).toEqual(bare.children.map(frameOf));
		const text = (one: RbxInstance) => new TextDecoder().decode(recipeOf(one));
		// Short: whoever plays the place is sent it.
		expect(text(model).length - text(bare).length).toBeLessThan(90);
		const made = readFlow(model);
		if (!made || "problem" in made) throw new Error("not read");
		expect(made).toMatchObject({ same: true, remakes: true });
		near(viewOf(made.shape)?.eye ?? [], FROM.eye);
		// Not one that this Roswaal does not know, which it would keep beside the shape.
		expect(made.unknown).toBeUndefined();
		// Read and written again it is the same to the letter; and so is one that never had it.
		expect(text(flowModel(made.shape, "Shape"))).toBe(text(model));
		expect(text(bare)).not.toBe("");
		const back = readFlow(bare);
		if (!back || "problem" in back) throw new Error("not read");
		expect(text(flowModel(back.shape, "Shape"))).toBe(text(bare));
	});

	it("goes along with the Model, moved and turned in Studio", () => {
		const model = flowModel(seenBy(SHAPES[0][1], FROM), "Shape");
		const by: CFrameValue = { position: [40, 0, 5], rotation: [0, 0, 1, 0, 1, 0, -1, 0, 0] };
		for (const one of [model, ...model.children]) {
			const key = one === model ? "WorldPivotData" : "CFrame";
			const own = one.props.get(key) as { type: string; value: CFrameValue };
			one.props.set(key, { ...own, value: composeFrame(by, own.value) } as never);
		}
		const made = readFlow(model);
		if (!made || "problem" in made) throw new Error("not read");
		expect(made.same).toBe(true);
		near(viewOf(made.shape)?.eye ?? [], [70, 9, -7], 0.05);
	});
});

const line = (at: readonly number[], more: Partial<SketchLine> = {}, long = 4): SketchLine =>
	keptLine({
		...{ kind: "pencil", colour: "#23282f", wide: 0.1, strong: 1 },
		points: new Float64Array(
			Array.from({ length: 5 }, (_, i) => [
				...[at[0] + (long * i) / 4, at[1] + (i % 2) * 0.2 * long, at[2]],
				...[0.5, 0],
			]).flat(),
		),
		...more,
	});
const note = (group: number, at: readonly number[], view?: DrawnFrom, out = [0, 0, 1]) => {
	const eye = view?.eye ?? [at[0], at[1], at[2] + 20 * out[2]];
	return line(at, {
		note: true,
		lies: { group, eye: eye as DrawnFrom["eye"], out: out as DrawnFrom["eye"] },
		...(view ? { view } : {}),
	});
};
const seenAt = (x: number, z: number, yaw: number, pitch = 0): DrawnFrom => ({
	...{ eye: [x, 5, z], yaw, pitch, dist: 20, fov: 70 },
});
const PAPER: Paper = { at: [0, 8, 0], right: [1, 0, 0], up: [0, 1, 0], size: [18, 13], solid: 1 };
const sketchOf = (lines: SketchLine[], onPaper: SketchLine[] = []): Sketch => ({
	pages: [
		{ id: 1, name: "In the place", hidden: false, paper: null, layers: [newLayer(lines)] },
		{ id: 2, name: "Front", hidden: false, paper: PAPER, layers: [newLayer(onPaper)] },
	],
});
const thingRow = (sketch: Sketch, i = 0) => {
	const made = madeOfRow(sketch, { kind: "thing", thing: thingsOf(sketch)[i] });
	if (!made) throw new Error("nothing there");
	return made;
};

describe("where Focus goes for what is sketched", () => {
	it("is the very view it was drawn from, begun with, whatever came after", () => {
		const view = seenAt(3, 21, 10, 5);
		const made = thingRow(
			sketchOf([note(1, [0, 5, 0], view), note(1, [4, 5, 0], seenAt(0, 9, 0))]),
		);
		const pose = madePose(made, here, lens);
		near(eyeOf(pose), view.eye);
		near([pose.yaw * DEG, pose.pitch * DEG], [10, 5], 0.01);
		expect(isAt(pose, pose)).toBe(true);
		expect(isAt(nearPose(made.box, pose, lens), pose)).toBe(false);
	});

	it("is as large as it was then, though the view sees more now, or has no perspective", () => {
		const made = thingRow(sketchOf([note(1, [0, 5, 0], seenAt(0, 20, 0))]));
		// Studs that the picture is high, there where the note is.
		const high = (pose: SketchPose, tan: number) => pose.dist * tan;
		const then = 20 * TAN;
		for (const tan of [TAN, TAN / 2, TAN * 1.5])
			for (const flat of [false, true])
				expect(high(madePose(made, here, { tan, aspect: 1.6, flat }), tan)).toBeCloseTo(then, 1);
	});

	it("is further back where a screen held upright would cut off its ends", () => {
		const made = thingRow(sketchOf([note(1, [-10, 5, 0], seenAt(0, 20, 0), undefined)]));
		const long = { ...made, box: { low: [-10, 4, 0], high: [10, 6, 0] } };
		const pose = madePose(long, here, { tan: TAN, aspect: 0.46 });
		expect(pose.dist * TAN * 0.46).toBeGreaterThan(10);
		expect(madePose(long, here, lens).dist).toBeCloseTo(20, 1);
	});

	it("is where the eye was for one drawn before views were kept", () => {
		const made = thingRow(sketchOf([note(1, [0, 5, 0])]));
		near(eyeOf(madePose(made, here, lens)), [0, 5, 20], 0.1);
	});

	it("is square to a paper", () => {
		const sketch = sketchOf([], [line([1, 2, 0])]);
		const pose = madePose(thingRow(sketch), here, lens);
		near([pose.yaw, pose.pitch], [0, 0], 0.01);
		expect(pose.target[1]).toBeGreaterThan(9);
	});

	it("has several on a layer in the picture together, from where the last was drawn", () => {
		const lines = [note(1, [0, 5, 0], seenAt(0, 20, 0)), note(2, [30, 5, 0], seenAt(38, 18, 24))];
		const sketch = sketchOf(lines);
		const [page] = sketch.pages;
		const row = { kind: "layer", page, layer: page.layers[0] } as const;
		const made = madeOfRow(sketch, row);
		if (!made) throw new Error("nothing there");
		const pose = madePose(made, here, lens);
		expect(pose.yaw * DEG).toBeCloseTo(24, 3);
		for (const x of [0, 34]) {
			const off = [x - pose.target[0], 5 - pose.target[1], -pose.target[2]];
			const across = Math.abs(off[0] * Math.cos(pose.yaw) - off[2] * Math.sin(pose.yaw));
			expect(across).toBeLessThan(pose.dist * TAN * 1.6);
		}
		// One that is written on its other side cannot be read from there: from where more are.
		const behind = [...lines, note(3, [10, 5, 0], seenAt(10, -20, 180), [0, 0, 1])];
		const all = sketchOf(behind);
		const [other] = all.pages;
		const most = madeOfRow(all, { kind: "layer", page: other, layer: other.layers[0] });
		expect(Math.abs(most?.way?.yaw ?? 180)).toBeLessThan(90);
		expect(madeOfRow(sketchOf([]), { ...row, layer: newLayer([]) })).toBeNull();
	});
});

describe("where Focus goes for an old sculpture", () => {
	const box = { low: [-4, 0, -4], high: [4, 8, 4] };
	const wall = { ...(tidy(somePath(3)) as Extract<FlowShape, { type: "path" }>), face: [1, 0, 0] };
	const old = {
		...wall,
		pts: wall.pts.map(({ n: _, ...q }) => q),
	} as FlowShape;

	it("is its front, a little above, with all of it in the picture", () => {
		expect(frontOf(old)).toBeCloseTo(90, 3);
		const pose = madePose(madeOfShape(old, box), here, lens);
		near([pose.yaw * DEG, pose.pitch * DEG], [90, 14], 0.01);
		expect(pose.dist * TAN).toBeGreaterThan(4);
		expect(eyeOf(pose)[1]).toBeGreaterThan(4);
	});

	it("is from higher up where the ground is in the way, and never from inside that", () => {
		// A hill as high as 20 studs, 8 studs in front of it.
		const hides = (_: readonly number[], [x, y]: readonly number[]) => x > 8 && y < 20;
		const pose = madePose(madeOfShape(old, box), here, lens, hides);
		expect(hides([], eyeOf(pose))).toBe(false);
		expect(pose.pitch * DEG).toBeGreaterThan(14);
		// With no way out of it, from as high as it goes.
		expect(madePose(madeOfShape(old, box), here, lens, () => true).pitch * DEG).toBeCloseTo(75, 3);
	});

	it("is from where one looks, for one that lies flat, but from above", () => {
		const flat = { ...old, face: [0, 1, 0] } as FlowShape;
		expect(frontOf(flat)).toBeNull();
		const pose = madePose(madeOfShape(flat, box), { yaw: 1, pitch: -0.5 }, lens);
		near([pose.yaw, pose.pitch * DEG], [1, 14], 0.01);
	});

	it("is the last one's view for several, all of them in the picture", () => {
		const pose = madePose(madeOfShape(seenBy(old, FROM), box, true), here, lens);
		near([pose.yaw * DEG, pose.pitch * DEG], [25, 14], 0.2);
		near(pose.target, [0, 4, 0], 0.01);
	});
});

// -- in the view -------------------------------------------------------------------------------

let root = "";
afterEach(async () => {
	if (globalThis.document?.documentElement) applyMotion(null);
	vi.unstubAllGlobals();
	if (root) await rm(root, { recursive: true, force: true });
	root = "";
});

/** The 3D view on a place's own session, with a sketch beside it. */
async function editor(sketch: Sketch, shapes: readonly FlowShape[] = []) {
	let frame: ((now: number) => void) | null = null;
	vi.stubGlobal("requestAnimationFrame", (run: (now: number) => void) => {
		frame = run;
		return 1;
	});
	for (const name of ["addEventListener", "removeEventListener"])
		vi.stubGlobal(name, () => undefined);
	vi.stubGlobal("document", {
		hidden: false,
		documentElement: { dataset: {} },
		addEventListener: () => undefined,
		removeEventListener: () => undefined,
		querySelector: () => null,
	});
	root = await mkdtemp(path.join(os.tmpdir(), "roswaal-focus-"));
	await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
	const file = path.join(root, "place.rbxl");
	await writeFile(file, writeBinaryPlace(richPlace()));
	const session = new ApiSession({ checkPlaceEdits: false });
	await session.openAt(root);
	const asked: string[] = [];
	let out = 0;
	useTransport({
		request: async (url, init) => {
			const at = new URL(url, "http://x");
			asked.push(at.pathname);
			out++;
			const answer = await session.handle(init.method ?? "GET", at.pathname.replace("/api", ""), {
				query: Object.fromEntries(at.searchParams),
				...(typeof init.body === "string" ? { body: JSON.parse(init.body) } : {}),
			});
			out--;
			return { ok: true, status: 200, statusText: "", payload: async () => answer } as never;
		},
		events: () => ({ addEventListener: () => undefined, close: () => undefined }),
	});
	type Tree = { stamp: string; outline: PlaceOutline };
	const tree = async () => (await session.handle("GET", "/place")) as Tree;
	if (shapes.length > 0) {
		const { stamp, outline } = await tree();
		const change = shapesChange(
			{ shapes, counts: shapes.map((f) => shapePieces(f).length) },
			outline,
		);
		await session.handle("POST", "/place/instance", { body: { stamp, ...change } });
	}
	const controller = new ViewportController(() => undefined);
	const inside = controller as unknown as {
		view: unknown;
		canvas: unknown;
		book: SketchBook;
		place: ViewportPlace;
		cam: SketchPose;
		showTerrain(): void;
		loadLooks(): void;
	};
	inside.view = new Proxy(
		{},
		{
			get: (_, name) => (name === "deviceFacts" ? () => ({ gpu: "none" }) : () => undefined),
			has: () => true,
		},
	);
	inside.canvas = { clientWidth: 1600, clientHeight: 1000 };
	inside.showTerrain = inside.loadLooks = () => undefined;
	const { stamp, outline } = await tree();
	const scene = (await session.handle("GET", "/place/scene", {
		query: { stamp },
	})) as ViewportPlace;
	controller.setPlace({ ...scene, stamp, outline });
	const book = new SketchBook({ read: async () => null, write: async () => "" });
	book.sketch = sketch;
	inside.book = book;
	/** As long as it takes to be there, or `ms` of it. */
	const wait = async (ms = 1000) => {
		for (let quiet = 0; quiet < 4; quiet = out > 0 ? 0 : quiet + 1)
			await new Promise((done) => setTimeout(done, 1));
		for (let i = 0; i < 8; i++) {
			const run = frame;
			frame = null;
			run?.(performance.now() + ms);
		}
	};
	const eye = () => {
		const { position, rotation } = controller.cameraPose();
		return { at: position, yaw: rotation[1], pitch: -rotation[0] };
	};
	const at = (name: string) => outline.nodes.findIndex((n) => n[1] === name);
	return { controller, inside, wait, eye, at, outline, asked, session, tree, file };
}

describe("F in the 3D view", () => {
	const VIEW = seenAt(3, 21, 10, 5);
	const sketch = sketchOf([note(1, [0, 5, 0], VIEW), note(2, [30, 5, 0], seenAt(38, 18, 24))]);
	const [first] = thingsOf(sketch);

	it("goes to where the note picked was drawn, then near, then back", async () => {
		const { controller, wait, eye } = await editor(sketch);
		expect(controller.focusOff()).toBe("Pick something first.");
		controller.pickBeside(`thing:${first.id}`);
		expect(controller.focusOff()).toBeNull();
		const before = controller.getState();
		controller.act("focus");
		await wait();
		near(eye().at, VIEW.eye, 0.01);
		near([eye().yaw, eye().pitch], [10, 5], 0.01);
		controller.act("focus");
		await wait();
		const close = eye();
		near([close.yaw, close.pitch], [10, 5], 0.01);
		expect(Math.hypot(...close.at.map((v, a) => v - [2, 5.4, 0][a]))).toBeLessThan(12);
		controller.act("focus");
		await wait();
		near(eye().at, VIEW.eye, 0.01);
		// Nothing else is another: no mode, no tool, nothing hidden or picked.
		const { sketching, shaping, tool, beside, ortho } = controller.getState();
		expect({ sketching, shaping, tool, beside, ortho }).toEqual({
			...{ sketching: null, shaping: null, tool: before.tool },
			...{ beside: `thing:${first.id}`, ortho: before.ortho },
		});
	});

	it("takes a second press on the way as one that is there", async () => {
		const { controller, eye, wait } = await editor(sketch);
		controller.pickBeside(`thing:${first.id}`);
		controller.act("focus");
		await wait(30);
		controller.act("focus");
		await wait();
		near([eye().yaw, eye().pitch], [10, 5], 0.01);
		expect(Math.hypot(...eye().at.map((v, a) => v - VIEW.eye[a]))).toBeGreaterThan(3);
	});

	it("goes there again once the view has been turned", async () => {
		const { controller, inside, eye, wait } = await editor(sketch);
		controller.pickBeside(`thing:${first.id}`);
		controller.act("focus");
		await wait();
		await new Promise((done) => setTimeout(done, 360));
		inside.cam.yaw += 0.3;
		controller.act("focus");
		await wait();
		near(eye().at, VIEW.eye, 0.01);
	});

	it("is there at once with motion reduced", async () => {
		const { controller, eye } = await editor(sketch);
		applyMotion(true);
		controller.pickBeside(`thing:${first.id}`);
		controller.act("focus");
		await Promise.resolve();
		await Promise.resolve();
		near(eye().at, VIEW.eye, 0.01);
	});

	it("goes to a sculpture's own view, reading its recipe once, and then brings it near as ever", async () => {
		const shape = seenBy(tidy(moveShape(somePath(3), [0, 10, 0])), FROM);
		const { controller, eye, wait, outline, asked } = await editor(sketchOf([]), [shape]);
		const row = outline.nodes.findIndex((_, i) => isShape(outline, i));
		expect(row).toBeGreaterThan(0);
		controller.select([row]);
		controller.act("focus");
		await wait();
		near(eye().at, FROM.eye, 0.05);
		controller.act("focus");
		await wait();
		const plain = eye();
		controller.frameSelection();
		near(eye().at, plain.at, 1e-6);
		controller.act("focus");
		await wait();
		near(eye().at, FROM.eye, 0.05);
		expect(asked.filter((one) => one.endsWith("/place/shapes"))).toHaveLength(1);
	});

	it("is what it was for parts, Models, and a sculpture picked with one", async () => {
		const shape = seenBy(tidy(moveShape(somePath(3), [0, 10, 0])), FROM);
		const { controller, eye, wait, outline, at, asked } = await editor(sketch, [shape]);
		const made = outline.nodes.findIndex((_, i) => isShape(outline, i));
		for (const rows of [[at("Hull")], [at("Rig")], [made, at("Rig")]]) {
			controller.select(rows);
			controller.frameSelection();
			const then = eye();
			controller.fitAll();
			controller.act("focus");
			near(eye().at, then.at, 1e-6);
			await wait();
			near(eye().at, then.at, 1e-6);
		}
		expect(asked.filter((one) => one.endsWith("/place/shapes"))).toEqual([]);
	});

	it("changes no byte of the place", async () => {
		const shape = seenBy(tidy(somePath(3)), FROM);
		const { controller, wait, outline, file, tree } = await editor(sketch, [shape]);
		const { stamp } = await tree();
		const bytes = await readFile(file);
		controller.select([outline.nodes.findIndex((_, i) => isShape(outline, i))]);
		for (let i = 0; i < 3; i++) {
			controller.act("focus");
			await wait();
		}
		expect((await tree()).stamp).toBe(stamp);
		expect((await readFile(file)).equals(bytes)).toBe(true);
	});

	it("goes in a view that only looks where the editor's own would, by what that tells it", async () => {
		const { controller: there } = await editor(sketch);
		there.pickBeside(`thing:${first.id}`);
		const told = structuredClone(await there.madeHere());
		const { controller, inside, eye, wait } = await editor(sketchOf([]));
		Object.assign(inside, { looksOnly: true });
		expect(controller.focusOff()).toBe("Nothing is picked in the editor.");
		controller.seeMade(told);
		expect(controller.focusOff()).toBeNull();
		controller.act("focus");
		await wait();
		near(eye().at, VIEW.eye, 0.01);
	});
});

describe("F while one sketches", () => {
	it("is Set Size with a pen in hand, and Focus in Edit or with something picked in DataModel", () => {
		const heard: ((e: unknown) => void)[] = [];
		vi.stubGlobal("Element", class {});
		vi.stubGlobal("addEventListener", (type: string, run: (e: unknown) => void) => {
			if (type === "keydown") heard.push(run);
		});
		vi.stubGlobal("removeEventListener", () => undefined);
		vi.stubGlobal("document", {
			querySelector: () => null,
			addEventListener: () => undefined,
			removeEventListener: () => undefined,
		});
		let [tool, picked] = ["pencil", false];
		const session = {
			getState: () => ({ tool }),
			keysOut: () => undefined,
			evened: () => false,
			settle: () => undefined,
			hands: { holdSpace: () => undefined },
			grid: { holds: false, hold: () => undefined, push: () => undefined },
		} as unknown as SketchSession;
		const stop = listenSketchKeys(session, () => picked);
		const mine = () => {
			const taken = vi.fn();
			const e = { key: "f", code: "KeyF", target: null, preventDefault: taken };
			for (const run of heard) run({ ...e, stopImmediatePropagation: () => undefined });
			return taken.mock.calls.length > 0;
		};
		expect(mine()).toBe(true);
		picked = true;
		expect(mine()).toBe(false);
		[tool, picked] = ["edit", false];
		expect(mine()).toBe(false);
		stop();
	});
});
