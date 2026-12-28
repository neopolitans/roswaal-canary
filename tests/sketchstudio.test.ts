/** A sketch in an exported place, for Studio to show: what is made of it, what is read back, and that nothing else of the place changes. */

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sketchLine } from "../src/app/ExportMenu.jsx";
import type { Vec } from "../src/core/flow/recipe.js";
import { blankPlaceBytes, blankPlaceXml } from "../src/core/rbx/blankPlace.js";
import { outlinePlace, SKETCHED } from "../src/core/rbx/browse.js";
import { defaultsOf } from "../src/core/rbx/classDefaults.js";
import { sameAsWritten } from "../src/core/rbx/compare.js";
import type { CFrameValue, RbxInstance } from "../src/core/rbx/dom.js";
import { writeProperties } from "../src/core/rbx/edit.js";
import { readRbx } from "../src/core/rbx/index.js";
import { changeInstances } from "../src/core/rbx/instances.js";
import { trimmable, trimPlace, trimWords } from "../src/core/rbx/publishCopy.js";
import { convertPlace } from "../src/core/rbx/serialize.js";
import { isSketchFolder } from "../src/core/rbx/sketchFolder.js";
import { withSketchFolder } from "../src/core/rbx/sketchPlace.js";
import { alongCubic, curvesThrough, onCubic, piecesOf } from "../src/core/sketches/curves.js";
import { sketchFromStudio } from "../src/core/sketches/fromStudio.js";
import { withLines } from "../src/core/sketches/layers.js";
import { lineCount } from "../src/core/sketches/sketch.js";
import { readSketch, writeSketch } from "../src/core/sketches/sketchFile.js";
import { countsInStudio, sketchInStudio } from "../src/core/sketches/toStudio.js";
import { apart, dot, sub, unit } from "../src/core/sketches/ways.js";
import { SketchBook } from "../src/extensions/placeEditor/app/sketches/book.js";
import { rowsWithin, sceneWithout } from "../src/extensions/placeEditor/core/isolate.js";
import { buildPlaceScene, SCENE_KINDS } from "../src/extensions/placeEditor/core/scene.js";
import { type Opened, opened } from "./shapeplaces.js";
import { put, some } from "./somesketch.js";

const FORMATS = ["binary", "xml"] as const;
const blankOf = (format: (typeof FORMATS)[number]) =>
	format === "binary" ? blankPlaceBytes() : new TextEncoder().encode(blankPlaceXml());

const folderOf = (bytes: Uint8Array) => readRbx(bytes).instances.filter(isSketchFolder);
const inside = (inst: RbxInstance): RbxInstance[] => [inst, ...inst.children.flatMap(inside)];
const tally = (inst: RbxInstance) => {
	const by: Record<string, number> = {};
	for (const { className } of inside(inst)) by[className] = (by[className] ?? 0) + 1;
	return by;
};
/** Each instance but those of a sketch's Folder: where it is, and every value it has, those it points at by their paths. */
function rest(bytes: Uint8Array) {
	const { roots } = readRbx(bytes);
	const out: { at: string; props: Map<string, unknown> }[] = [];
	const names = new Map<RbxInstance, string>();
	const walk = (list: readonly RbxInstance[], under: string) =>
		list
			.filter((one) => !isSketchFolder(one))
			.forEach((inst, i) => {
				const own = `${under}/${inst.className} ${inst.name} ${i}`;
				names.set(inst, own);
				out.push({ at: own, props: new Map([...inst.props].map(([k, { value }]) => [k, value])) });
				walk(inst.children, own);
			});
	walk(roots, "");
	const value = (v: unknown) =>
		typeof v === "object" && v !== null && "className" in v ? names.get(v as RbxInstance) : v;
	for (const one of out) one.props = new Map([...one.props].map(([k, v]) => [k, value(v)]));
	return out;
}
/**
 * What of `was` does not mean in `now` what it did. A binary place has a value
 * for all of a class or for none: one that was left out may be said since, and
 * is then what the class starts with.
 */
function changed(was: ReturnType<typeof rest>, now: ReturnType<typeof rest>): string[] {
	if (was.length !== now.length) return [`${was.length} instances, ${now.length} after`];
	return was.flatMap(({ at: path, props }, i) => {
		if (now[i].at !== path) return [`${path} is ${now[i].at}`];
		const keys = new Set([...props.keys(), ...now[i].props.keys()]);
		const className = path.slice(path.lastIndexOf("/") + 1).split(" ")[0];
		return [...keys].flatMap((key) => {
			const old = props.has(key) ? props.get(key) : defaultsOf(className).get(key)?.value;
			return old !== undefined && sameAsWritten(old, now[i].props.get(key))
				? []
				: [`${path}.${key}`];
		});
	});
}

describe("the curves a line is made of", () => {
	const joints = Array.from({ length: 60 }, (_, i) => ({
		p: [i * 0.1, Math.sin(i / 7), Math.cos(i / 11)] as Vec,
		half: 0.1,
		strong: 1,
	}));
	const curves = curvesThrough(joints, { off: 0.15, even: true });
	it("are few, near it, and go on from each other the same way", () => {
		expect(curves.length).toBeLessThan(12);
		for (const { p, from, to } of curves)
			for (let i = from; i <= to; i++) {
				const near = Math.min(
					...Array.from({ length: 101 }, (_, k) => apart(onCubic(p, k / 100), joints[i].p)),
				);
				expect(near).toBeLessThan(0.15 * 0.2 + 0.01);
			}
		for (let i = 1; i < curves.length; i++) {
			expect(curves[i].p[0]).toEqual(curves[i - 1].p[3]);
			const ways = [alongCubic(curves[i - 1].p, 1), alongCubic(curves[i].p, 0)].map(unit);
			expect(dot(ways[0], ways[1])).toBeGreaterThan(0.99999);
		}
	});
	it("are cut into pieces enough that the first and the last go the curve's own way", () => {
		for (const { p } of curves) {
			const n = piecesOf(p, 60);
			// So sharp that there are no more to be had.
			if (n === 60) continue;
			const first = unit(sub(onCubic(p, 1 / n), p[0]));
			expect(dot(first, unit(sub(p[1], p[0])))).toBeGreaterThan(Math.cos(0.036));
		}
		const straight = [0, 1, 2, 3].map((x) => [x, 0, 0] as Vec) as unknown as [Vec, Vec, Vec, Vec];
		expect(piecesOf(straight, 60)).toBe(2);
	});
});

describe("a sketch as instances", () => {
	it("is Beams for a drawing, and a Part, a gui and a path a stroke for a note", () => {
		const folder = sketchInStudio(some(), { notes: true })!;
		const [place, front] = folder.children;
		expect([folder.name, place.name, front.name]).toEqual(["Sketches", "In the place", "Front"]);
		const [lines, later] = place.children;
		expect(lines.children.map(({ name }) => name)).toEqual([
			"Drawing 1",
			"Note 1",
			"Note 2",
			"Drawing 2",
		]);
		expect(tally(lines.children[1])).toEqual({ Part: 1, SurfaceGui: 1, Path2D: 2 });
		expect(tally(lines.children[2])).toEqual({ Part: 1, SurfaceGui: 1, Path2D: 1 });
		expect(Object.keys(tally(lines.children[0]))).toEqual(["Attachment", "Beam"]);
		expect(later.name).toBe("Later");
		expect(front.children.map(({ name }) => name)).toEqual(["Paper", "Lines"]);
	});
	it("has no more than what is shown, no writing, or a dark path under each stroke, as asked", () => {
		const of = (choices: Parameters<typeof sketchInStudio>[1]) =>
			tally(sketchInStudio(some(), choices)!);
		expect(of({ notes: true, edge: true }).Path2D).toBe(6);
		expect(of({ notes: false }).Path2D).toBeUndefined();
		expect(of({ notes: true, shown: true }).Part).toBe(of({ notes: true }).Part - 1);
		const hidden = { pages: some().pages.map((page) => ({ ...page, hidden: true })) };
		expect(sketchInStudio(hidden, { notes: true, shown: true })).toBeNull();
	});
	it("is counted before it is made", () => {
		const total = (choices: Parameters<typeof sketchInStudio>[1]) =>
			inside(sketchInStudio(some(), choices)!).length;
		const { all, shown } = countsInStudio(some());
		expect(all.noted).toBe(total({ notes: true }));
		expect(all.plain).toBe(total({ notes: false }));
		expect(all.noted + all.strokes).toBe(total({ notes: true, edge: true }));
		expect(shown.noted).toBe(total({ notes: true, shown: true }));
		expect(sketchLine(all, { notes: true, edge: true }, false)).toBe(
			`Adds a Folder to Workspace, ${total({ notes: true, edge: true })} objects in all.`,
		);
		expect(sketchLine(all, { notes: false, edge: true }, "beside")).toMatch(
			/^Adds .* The copy to publish has none of it\.$/,
		);
		expect(sketchLine(all, { notes: true, edge: true }, "alone")).toBe(
			"The copy to publish has none of it.",
		);
	});
	it("only writes on a note what is on it, its points where they were drawn", () => {
		const note = sketchInStudio(some(), { notes: true })!.children[0].children[0].children[1];
		const frame = note.props.get("CFrame")!.value as CFrameValue;
		const [wide, high] = note.props.get("size")!.value as number[];
		const path = note.children[0].children[0].props.get("PropertiesSerialize")!.value as Uint8Array;
		const view = new DataView(path.buffer);
		expect(path.length).toBe(4 + view.getUint32(0, true) * 49);
		expect(path[4]).toBe(0x23);
		// Across the gui is the Part's -X, and down it its -Y: its front is its -Z.
		const [x, y] = [view.getFloat32(5, true), view.getFloat32(13, true)];
		const [a, b] = [(0.5 - x) * wide, (0.5 - y) * high];
		const { rotation: r, position: p } = frame;
		const world = [0, 1, 2].map((k) => p[k] + r[k * 3] * a + r[k * 3 + 1] * b);
		const { points } = some().pages[0].layers[0].lines[2];
		expect(apart(world, [points[0], points[1], points[2]])).toBeLessThan(0.01);
		expect([-r[2], -r[5], -r[8]].map(Math.round)).toEqual([0, 0, 1].map((v) => v || 0));
	});
});

describe.each(FORMATS)("a sketch in a %s place", (format) => {
	it("changes nothing else in it, takes the stead of an earlier one, and goes again whole", () => {
		const place = blankOf(format);
		const was = rest(place);
		const once = put(place);
		expect(changed(was, rest(once))).toEqual([]);
		const twice = put(once, some(), { notes: false });
		expect(folderOf(twice)).toHaveLength(1);
		expect(tally(folderOf(twice)[0]).Path2D).toBeUndefined();
		expect(changed(was, rest(twice))).toEqual([]);
		const gone = withSketchFolder(twice, null);
		expect(changed(was, rest(gone))).toEqual([]);
		expect(readRbx(gone).instances).toHaveLength(readRbx(place).instances.length);
		expect(withSketchFolder(place, null)).toBe(place);
	});
	it("leaves a Folder of somebody's own that is called the same, and what they put in ours", () => {
		const workspaceOf = (bytes: Uint8Array) =>
			readRbx(bytes).roots.find(({ className }) => className === "Workspace")!;
		const add = (bytes: Uint8Array, parent: RbxInstance, className: string, name: string) =>
			changeInstances(bytes, { kind: "add", parent: parent.ref!, className, name }).bytes;
		let bytes = blankOf(format);
		bytes = put(add(bytes, workspaceOf(bytes), "Folder", "Sketches"));
		const layer = folderOf(bytes)[0].children[0].children[0];
		bytes = add(bytes, layer, "Part", "Bench");
		for (const after of [put(bytes), trimPlace(bytes).bytes]) {
			const names = workspaceOf(after).children.map(({ name }) => name);
			expect(names.filter((name) => name === "Bench")).toHaveLength(1);
			expect(names).toContain("Sketches");
		}
		expect(workspaceOf(put(bytes)).children.filter(({ name }) => name === "Sketches")).toHaveLength(
			2,
		);
	});
	it("is not in a copy to publish, which says so", () => {
		const place = blankOf(format);
		const { bytes, what } = trimPlace(put(place));
		expect(folderOf(bytes)).toHaveLength(0);
		expect(changed(rest(place), rest(bytes))).toEqual([]);
		expect(what).toEqual(trimmable(put(place)));
		expect(trimWords(what)).toMatch(/^The sketches are left out\. [\d.,]+ (KB|bytes) less/);
		expect(trimmable(place).sketch).toBeUndefined();
	});
	it("is the same in the other format, its paths to the last byte", () => {
		const place = put(blankOf(format));
		const to = format === "binary" ? "rbxlx" : "rbxl";
		const other = convertPlace(place, to);
		expect(other.leftOut).toEqual([]);
		const pathsOf = (bytes: Uint8Array) =>
			inside(folderOf(bytes)[0]).flatMap(
				({ props }) => props.get("PropertiesSerialize")?.value ?? [],
			);
		expect(pathsOf(other.bytes)).toEqual(pathsOf(place));
		expect(sketchFromStudio(readRbx(other.bytes))?.text).toBe(writeSketch(some()));
	});
});

describe("read again from the place", () => {
	const bytes = put(blankPlaceBytes());
	/** The place with `name`'s CFrame as `change` makes it. */
	const moved = (name: string, change: (was: CFrameValue) => CFrameValue) => {
		const doc = readRbx(bytes);
		const inst = inside(folderOf(bytes)[0]).find((one) => one.name === name)!;
		const own = doc.instances.find(({ ref }) => ref === inst.ref)!;
		const value = change(own.props.get("CFrame")!.value as CFrameValue);
		return sketchFromStudio(
			readRbx(writeProperties(bytes, doc, [{ inst: own, stored: "CFrame", value }])),
		)!;
	};
	const linesOf = (text: string) => {
		const read = readSketch(text);
		if ("problem" in read) throw new Error(read.problem);
		return read.sketch.pages.map(({ layers }) => layers.map(({ lines }) => lines));
	};
	it("is the sketch it was made of, hidden layers, names, paper and all", () => {
		expect(sketchFromStudio(readRbx(bytes))).toEqual({ text: writeSketch(some()), lost: 0 });
		expect(sketchFromStudio(readRbx(blankPlaceBytes()))).toBeNull();
	});
	it("is where it was moved to: a note, a whole layer's drawings, or a paper", () => {
		const by = ({ position: [x, y, z], ...one }: CFrameValue): CFrameValue => ({
			...one,
			position: [x + 10, y, z],
		});
		const [[[first, , note]]] = linesOf(writeSketch(some()));
		const [[[same, , there]]] = linesOf(moved("Note 1", by).text);
		expect(same.points).toEqual(first.points);
		expect(there.points[0]).toBeCloseTo(note.points[0] + 10, 2);
		expect(there.lies!.eye[0]).toBeCloseTo(10, 2);
		const [[[drawn, , still]]] = linesOf(moved("Lines", by).text);
		expect(drawn.points[0]).toBeCloseTo(first.points[0] + 10, 2);
		// A note's Part is a place of its own.
		expect(still.points).toEqual(note.points);
		const read = readSketch(moved("Paper", by).text);
		expect("sketch" in read && read.sketch.pages[1].paper!.at[0]).toBeCloseTo(10, 3);
	});
	it("takes the camera it was drawn from along, turned as it was, and has none where that would lean", () => {
		const view = { eye: [0, 5, 20] as Vec, yaw: 30, pitch: 10, dist: 20, fov: 70 };
		const own = sketchInStudio(
			withLines(some(), (lines) => lines.map((line) => ({ ...line, view }))),
			{ notes: true },
		)!;
		const placed = withSketchFolder(blankPlaceBytes(), own);
		const turned = (rotation: number[]) => {
			const doc = readRbx(placed);
			const inst = doc.instances.find(({ name }) => name === "Note 1")!;
			const was = inst.props.get("CFrame")!.value as CFrameValue;
			const by = (row: number, col: number) =>
				[0, 1, 2].reduce((n, k) => n + rotation[row * 3 + k] * was.rotation[k * 3 + col], 0);
			const value = {
				position: [0, 1, 2].map((r) =>
					[0, 1, 2].reduce((n, k) => n + rotation[r * 3 + k] * was.position[k], 0),
				),
				rotation: [0, 1, 2].flatMap((r) => [0, 1, 2].map((col) => by(r, col))),
			} as CFrameValue;
			const bytes = writeProperties(placed, doc, [{ inst, stored: "CFrame", value }]);
			return linesOf(sketchFromStudio(readRbx(bytes))!.text)[0][0];
		};
		const [first, , note] = turned([0, 0, 1, 0, 1, 0, -1, 0, 0]);
		expect(first.view).toEqual(view);
		expect(note.view).toMatchObject({ pitch: 10, dist: 20, fov: 70 });
		expect(note.view!.yaw).toBeCloseTo(120, 2);
		note.view!.eye.forEach((v, k) => expect(v).toBeCloseTo([20, 5, 0][k], 2));
		expect(turned([1, 0, 0, 0, 0, -1, 0, 1, 0])[2].view).toBeUndefined();
	});
	it("lacks what was deleted, and what is damaged is counted", () => {
		const note = inside(folderOf(bytes)[0]).find(({ name }) => name === "Note 1")!;
		const less = changeInstances(bytes, { kind: "delete", target: note.ref! }).bytes;
		expect(linesOf(sketchFromStudio(readRbx(less))!.text)[0][0]).toHaveLength(4);
		const doc = readRbx(bytes);
		const own = doc.instances.find(({ ref }) => ref === note.ref)!;
		const blob = new Uint8Array(own.props.get("AttributesSerialize")!.value as Uint8Array);
		blob[blob.length - 1] = 0x20;
		own.props.set("AttributesSerialize", { type: "String", value: blob });
		expect(sketchFromStudio(doc)).toMatchObject({ lost: 1 });
	});
});

it("the view leaves the place's own out where the project's is drawn, and nothing more", () => {
	const doc = readRbx(put(blankPlaceBytes()));
	const { outline, order } = outlinePlace(doc);
	const folder = outline.nodes.findIndex(([, , , flags]) => flags & SKETCHED);
	expect(outline.nodes[folder][1]).toBe("Sketches");
	const index = new Map(order.map((inst, i) => [inst, i]));
	const workspace = doc.roots.find(({ className }) => className === "Workspace");
	const scene = buildPlaceScene(workspace, (inst) => index.get(inst));
	const count = ({ kinds, translucent }: typeof scene) =>
		SCENE_KINDS.reduce((n, kind) => n + kinds[kind].count + translucent[kind].count, 0);
	// Each begins where its line was drawn, though its Attachment is in another.
	const { points } = some().pages[0].layers[0].lines[0];
	expect(
		Math.min(...scene.effects!.beams.map(({ from }) => apart(from.position, [...points]))),
	).toBeLessThan(0.001);
	const without = sceneWithout(scene, rowsWithin(outline.nodes, [folder]));
	expect(scene.effects!.beams.length).toBeGreaterThan(3);
	expect(without.effects!.beams).toEqual([]);
	expect(without.gizmos!.attachments).toEqual([]);
	// The paper.
	expect(count(scene) - count(without)).toBe(1);
});

it("one found in the place is gone on with as a step, shown, and never over what is drawn already", async () => {
	const book = new SketchBook({ read: async () => null, write: async () => "" });
	await vi.waitFor(() => expect(book.ready).toBe(true));
	book.hide(true);
	book.takeUp(some());
	expect([lineCount(book.sketch), book.hidden, book.canUndo]).toEqual([
		lineCount(some()),
		false,
		true,
	]);
	const { sketch } = book;
	book.takeUp(some());
	expect(book.sketch).toBe(sketch);
	book.step("undo");
	expect(lineCount(book.sketch)).toBe(0);
});

describe("the export", () => {
	let place: Opened | undefined;
	afterEach(async () => {
		await place?.done();
		place = undefined;
	});
	type Out = {
		place: { file: string; publish?: string; sketch?: ReturnType<typeof countsInStudio> };
		binaries: Record<string, Uint8Array>;
	};
	it("has it only where it is asked for, never in the copy to publish nor in the project's own place", async () => {
		const bytes = blankPlaceBytes();
		place = await opened(bytes);
		const { session, root } = place;
		const get = (query: Record<string, string> = {}) =>
			session.handle("GET", "/export", { query }) as Promise<Out>;
		expect((await get()).place.sketch).toBeUndefined();
		await mkdir(path.join(root, ".roswaal/sketches"), { recursive: true });
		await writeFile(path.join(root, ".roswaal/sketches/place.rbxl.sketches"), writeSketch(some()));
		const plain = await get();
		expect(plain.place.sketch).toEqual(countsInStudio(some()));
		expect(new Uint8Array(plain.binaries["place.rbxl"])).toEqual(bytes);
		const out = await get({ sketches: "all", trim: "1", edge: "1" });
		expect(tally(folderOf(out.binaries["place.rbxl"])[0]).Path2D).toBe(6);
		expect(folderOf(out.binaries[out.place.publish!])).toHaveLength(0);
		const xml = await get({ sketches: "shown", notes: "0", format: "rbxlx" });
		expect(tally(folderOf(xml.binaries["place.rbxlx"])[0]).Path2D).toBeUndefined();
		expect(await place.saved()).toEqual(bytes);
	});
	it("is offered back from a place that has one", async () => {
		place = await opened(put(blankPlaceBytes()));
		const { stamp } = await place.tree();
		const { found } = (await place.session.handle("GET", "/place/sketches/found", {
			query: { stamp },
		})) as { found: { text: string } | null };
		expect(found?.text).toBe(writeSketch(some()));
	});
});
