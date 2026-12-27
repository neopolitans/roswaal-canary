/** Save as RBXM with its notes: which are a Model's, that the file is the old one without them, and what comes of them when it is put in again. */

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hasNotes, notesAnswer, notesInWords, notesRequest } from "../src/app/modelNotes.js";
import type { Vec } from "../src/core/flow/recipe.js";
import { encodeTags } from "../src/core/rbx/attributes.js";
import { blankPlaceBytes } from "../src/core/rbx/blankPlace.js";
import type { Prop, RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { changeInstances } from "../src/core/rbx/instances.js";
import { modelBox, writeModel } from "../src/core/rbx/model.js";
import { trimPlace } from "../src/core/rbx/publishCopy.js";
import { isSketchFolder } from "../src/core/rbx/sketchFolder.js";
import { withSketchFolder } from "../src/core/rbx/sketchPlace.js";
import { sketchesFromStudio } from "../src/core/sketches/fromStudio.js";
import { sketchBeside, sketchNear } from "../src/core/sketches/near.js";
import {
	keptLine,
	lineCount,
	newLayer,
	type Sketch,
	type SketchLine,
} from "../src/core/sketches/sketch.js";
import { linesIn, readSketch, writeSketch } from "../src/core/sketches/sketchFile.js";
import { sketchInStudio } from "../src/core/sketches/toStudio.js";
import { SketchBook } from "../src/extensions/placeEditor/app/sketches/book.js";
import { type Answer, type Opened, opened, rowOf } from "./shapeplaces.js";

let groups = 0;
/** A note, or a drawing, `long` studs along X about `at`; a dot where it is not long. */
function thing(at: Vec, long = 4, note = true): SketchLine {
	const n = long > 0 ? 12 : 2;
	const points = new Float64Array(n * 5);
	for (let i = 0; i < n; i++) {
		const t = i / (n - 1) - 0.5;
		points.set(
			[at[0] + t * (long || 0.01), at[1] + (long > 0 ? Math.sin(i) * 0.3 : 0), at[2], 0.6, 0],
			i * 5,
		);
	}
	const lies = { out: [0, 0, 1] as Vec, eye: [at[0], at[1], at[2] + 20] as Vec, group: ++groups };
	return keptLine({
		kind: "pencil",
		colour: "#2fd5ff",
		wide: 0.1,
		strong: 1,
		points,
		lies,
		...(note ? { note: true } : {}),
	});
}
const sketchOf = (...lines: SketchLine[]): Sketch => ({
	pages: [{ id: 1, name: "In the place", hidden: false, paper: null, layers: [newLayer(lines)] }],
});
const box = (centre: Vec, size: Vec) => ({ centre, size });

describe("whose a note is", () => {
	const statue = box([0, 50, 0], [220, 100, 180]);
	const of = (sketch: Sketch, ...boxes: ReturnType<typeof box>[]) => sketchNear(sketch, boxes);
	it("is a Model's on it, or by it as far as a tenth of its longest side", () => {
		const [on, by, off, under] = [
			thing([0, 50, 10]),
			thing([0, 50, 110]),
			thing([0, 50, 140]),
			thing([0, -150, 0]),
		];
		const { own, count } = of(sketchOf(on, by, off, under), statue);
		expect(linesIn(own[0]!)).toEqual([on, by]);
		expect(count).toEqual({ notes: 2, drawings: 0, dots: 0 });
	});
	it("is one whole, and goes by its middle, so that a neighbour's is not one's own", () => {
		const [a, b] = [box([0, 8, 0], [16, 16, 16]), box([18, 8, 0], [16, 16, 16])];
		const [onA, onB] = [thing([0, 8, 9], 14), thing([18, 8, 9], 14)];
		const both = sketchOf(onA, onB);
		expect(linesIn(of(both, a).own[0]!)).toEqual([onA]);
		expect(linesIn(of(both, b).own[0]!)).toEqual([onB]);
		// One that sets out from it and goes far is its own as well.
		const streamer = thing([25, 8, 0], 40, false);
		expect(of(sketchOf(streamer), a).count).toEqual({ notes: 0, drawings: 1, dots: 0 });
	});
	it("is the nearest one's of several, and is in no two of them", () => {
		const [a, b] = [box([0, 8, 0], [16, 16, 16]), box([18, 8, 0], [16, 16, 16])];
		const [onA, onB, none] = [thing([0, 8, 9]), thing([18, 8, 9]), thing([0, 80, 0])];
		const { own } = of(sketchOf(onA, onB, none), a, b);
		expect(own.map((one) => linesIn(one!))).toEqual([[onA], [onB]]);
		expect(sketchNear(sketchOf(onA), [null, a]).own[0]).toBeNull();
	});
	it("is not one that is hidden, and a dot is told apart", () => {
		const [shown, hidden] = [
			sketchOf(thing([0, 50, 0]), thing([1, 50, 0], 0)),
			sketchOf(thing([0, 50, 0])),
		];
		const layered: Sketch = {
			pages: [{ ...hidden.pages[0], layers: [{ ...hidden.pages[0].layers[0], hidden: true }] }],
		};
		expect(of(shown, statue).count).toEqual({ notes: 1, drawings: 0, dots: 1 });
		expect(of(layered, statue)).toEqual({ own: [null], count: { notes: 0, drawings: 0, dots: 0 } });
		expect(of({ pages: [{ ...hidden.pages[0], hidden: true }] }, statue).own).toEqual([null]);
	});
});

describe("the question", () => {
	it("says what there is, is off, and is not asked for a dot alone", () => {
		const count = { notes: 2, drawings: 1, dots: 1 };
		expect(notesInWords(count)).toBe("2 notes, 1 drawing and 1 dot");
		expect(notesInWords({ notes: 1, drawings: 0, dots: 0 })).toBe("1 note");
		const asked = notesRequest(count);
		expect(asked.kind === "form" && asked.fields).toMatchObject([
			{ label: "With its notes", value: false },
		]);
		expect([hasNotes(count), hasNotes({ notes: 0, drawings: 0, dots: 3 })]).toEqual([true, false]);
		expect([
			notesAnswer(null),
			notesAnswer('{"notes":false}'),
			notesAnswer('{"notes":true}'),
		]).toEqual([null, false, true]);
	});
});

const text = (value: string): Prop => ({ type: "String", value: new TextEncoder().encode(value) });
function model(name: string, at: Vec, size: Vec): RbxInstance {
	const inst = (className: string, own: string, props: Record<string, Prop> = {}): RbxInstance => ({
		className,
		name: own,
		parent: null,
		children: [],
		props: new Map(Object.entries(props)),
		service: false,
	});
	const top = inst("Model", name);
	const part = inst("Part", "Block", {
		CFrame: { type: "CFrame", value: { position: at, rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1] } },
		size: { type: "Vector3", value: size },
		Anchored: { type: "Bool", value: true },
	});
	part.parent = top;
	top.children.push(part);
	return top;
}

describe("in a session", () => {
	let place: Opened | undefined;
	afterEach(async () => {
		await place?.done();
		place = undefined;
	});
	const sketch = sketchOf(thing([0, 8, 9]), thing([0, 8, 8.5], 6, false), thing([200, 8, 0]));
	async function made() {
		let bytes = blankPlaceBytes();
		for (const one of [
			model("House", [0, 8, 0], [16, 16, 16]),
			model("Other", [60, 8, 0], [16, 16, 16]),
		]) {
			const parent = readRbx(bytes).roots.find(({ className }) => className === "Workspace")!.ref!;
			bytes = changeInstances(bytes, { kind: "restore", fresh: true, parent, tree: one }).bytes;
		}
		place = await opened(bytes);
		await mkdir(path.join(place.root, ".roswaal/sketches"), { recursive: true });
		await writeFile(
			path.join(place.root, ".roswaal/sketches/place.rbxl.sketches"),
			writeSketch(sketch),
		);
		const { stamp, outline } = await place.tree();
		const post = async <T>(route: string, body: object) =>
			(await place!.session.handle("POST", route, { body: body as never })) as T;
		const save = async (names: string[], notes?: boolean) =>
			(
				await post<{ data: Uint8Array }>("/place/model", {
					stamp,
					indexes: names.map((name) => rowOf(outline, `Workspace/${name}`)),
					...(notes === undefined ? {} : { notes }),
				})
			).data;
		return { bytes, stamp, outline, post, save };
	}

	it("the file is the one it always was, but where the notes are asked for: then they are in the Model", async () => {
		const { bytes, stamp, outline, post, save } = await made();
		const own = readRbx(bytes).instances.find(({ name }) => name === "House")!;
		expect(await save(["House"])).toEqual(writeModel([own]));
		expect(await save(["House"], false)).toEqual(writeModel([own]));
		expect(await save(["Other"], true)).toEqual(await save(["Other"]));
		const indexes = [rowOf(outline, "Workspace/House")];
		expect(await post("/place/model/notes", { stamp, indexes })).toEqual({
			notes: 1,
			drawings: 1,
			dots: 0,
		});
		const doc = readRbx(await save(["House"], true));
		expect(doc.roots.map(({ name }) => name)).toEqual(["House"]);
		const [folder, ...more] = doc.instances.filter(isSketchFolder);
		expect([folder.parent!.name, more.length]).toEqual(["House", 0]);
		expect(linesIn(sketchesFromStudio([folder])[0].sketch)).toHaveLength(2);
		// Its size is its parts', whatever is written by it.
		expect(modelBox(doc.roots[0])!.size).toEqual([16, 16, 16]);
		expect(await place!.saved()).toEqual(bytes);
	});
	it("of several saved in one file each has its own", async () => {
		const { save } = await made();
		const doc = readRbx(await save(["Other", "House"], true));
		expect(doc.roots.map(({ name, children }) => [name, children.some(isSketchFolder)])).toEqual([
			["Other", false],
			["House", true],
		]);
	});
	it("put in again, they are the project's sketch where the Model stands now, and not in the place", async () => {
		const { stamp, outline, post, save } = await made();
		const data = await save(["House"], true);
		const put = (more: object) =>
			post<Answer & { sketch?: string }>("/place/instance", {
				stamp,
				kind: "model",
				index: rowOf(outline, "Workspace"),
				fileName: "House.rbxm",
				data: data.slice(),
				at: [100, 8, 0],
				...more,
			});
		const answer = await put({ notes: true });
		expect(readRbx(await place!.saved()).instances.some(isSketchFolder)).toBe(false);
		const read = readSketch(answer.sketch!);
		if ("problem" in read) throw new Error(read.problem);
		const [first] = linesIn(read.sketch);
		expect(first.points[0]).toBeCloseTo(linesIn(sketch)[0].points[0] + 100, 2);
		expect(first.lies!.eye[0]).toBeCloseTo(100, 2);
	});
	it("with nobody to take them they stay in the Model, and the view is told of them apart from the place's own", async () => {
		const { stamp, outline, post, save } = await made();
		const answer = await post<Answer & { sketch?: string }>("/place/instance", {
			stamp,
			kind: "model",
			index: rowOf(outline, "Workspace"),
			fileName: "House.rbxm",
			data: await save(["House"], true),
		});
		expect(answer.sketch).toBeUndefined();
		const found = (await place!.session.handle("GET", "/place/sketches/found", {
			query: { stamp: answer.stamp },
		})) as { found: unknown; within: string | null };
		expect(found.found).toBeNull();
		expect(found.within).not.toBeNull();
		const bytes = await place!.saved();
		expect(trimPlace(bytes).what.sketch).toBe(true);
		expect(readRbx(trimPlace(bytes).bytes).instances.some(isSketchFolder)).toBe(false);
	});
	it("an export takes the place of its own Folder, and leaves a Model's that is not in the sketch", () => {
		const own = model("House", [0, 8, 0], [16, 16, 16]);
		const folder = sketchInStudio(sketch, { notes: true })!;
		folder.parent = own;
		own.children.push(folder);
		const parent = readRbx(blankPlaceBytes()).roots.find(
			({ className }) => className === "Workspace",
		)!.ref!;
		const { bytes } = changeInstances(blankPlaceBytes(), {
			kind: "restore",
			fresh: true,
			parent,
			tree: own,
		});
		const count = (all: Uint8Array) => readRbx(all).instances.filter(isSketchFolder).length;
		const next = () => sketchInStudio(sketch, { notes: true });
		expect(count(withSketchFolder(bytes, next(), () => false))).toBe(2);
		expect(count(withSketchFolder(bytes, next()))).toBe(1);
	});
});

it("a tag stays where a place keeps its tags another way", () => {
	const place = readRbx(blankPlaceBytes());
	const parent = place.roots.find(({ className }) => className === "Workspace")!.ref!;
	const tagged = (type: "String" | "SharedString", tag: string) => {
		const one = model("Tagged", [0, 0, 0], [1, 1, 1]);
		one.props.set("Tags", { type, value: encodeTags([tag]) });
		one.props.set("Name", text("Tagged"));
		return one;
	};
	const once = changeInstances(blankPlaceBytes(), {
		kind: "restore",
		fresh: true,
		parent,
		tree: tagged("SharedString", "Old"),
	}).bytes;
	const twice = changeInstances(once, {
		kind: "restore",
		fresh: true,
		parent,
		tree: tagged("String", "New"),
	}).bytes;
	const tags = readRbx(twice).instances.flatMap(({ className, props }) =>
		className === "Model" ? new TextDecoder().decode(props.get("Tags")!.value as Uint8Array) : [],
	);
	expect(tags.sort()).toEqual(["New", "Old"]);
});

describe("in the sketch", () => {
	let book: SketchBook;
	beforeEach(async () => {
		book = new SketchBook({ read: async () => null, write: async () => "" });
		await vi.waitFor(() => expect(book.ready).toBe(true));
	});
	it("they join what is there, on its layer, once, as no step; and go and come with the Model", () => {
		const drawn = sketchOf(thing([0, 0, 0]));
		book.takeUp(drawn);
		const found = sketchOf(thing([50, 0, 0]), thing([60, 0, 0]));
		const own = book.join(found)!;
		expect(lineCount(book.sketch)).toBe(3);
		expect(book.sketch.pages).toHaveLength(1);
		expect(book.sketch.pages[0].layers).toHaveLength(1);
		const numbers = linesIn(book.sketch).map(({ lies }) => lies!.group);
		expect(new Set(numbers).size).toBe(3);
		expect(book.join(found)).toBeNull();
		book.put(own, false);
		expect(linesIn(book.sketch).map(({ points }) => points)).toEqual(
			linesIn(drawn).map(({ points }) => points),
		);
		book.put(own, true);
		// The step before is of the drawing alone: what came with a Model is there still.
		book.step("undo");
		expect(lineCount(book.sketch)).toBe(2);
	});
	it("those there already are told, all or some", () => {
		const [a, b] = [thing([0, 0, 0]), thing([9, 0, 0])];
		expect(sketchBeside(sketchOf(a), sketchOf(a, b))).toBeNull();
		expect(linesIn(sketchBeside(sketchOf(a, b), sketchOf(a))!)).toEqual([b]);
		const read = readSketch(writeSketch(sketchOf(a)));
		expect("sketch" in read && sketchBeside(sketchOf(a), read.sketch)).toBeNull();
	});
});
