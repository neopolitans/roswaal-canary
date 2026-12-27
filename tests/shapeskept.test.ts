/**
 * What becomes of shapes whose recipe this Roswaal cannot take as it is, or
 * makes otherwise than the one that wrote it; of one carried to another place
 * in a model file; and of what a person did to one that a remake must keep.
 */

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlaceInstanceChange, ShapeRead } from "../src/app/api.js";
import type { FlowShape } from "../src/core/flow/recipe.js";
import { fitted } from "../src/core/flow/recipeFit.js";
import { unpackRecipe } from "../src/core/flow/recipePack.js";
import { shapePieces } from "../src/core/flow/shape.js";
import { moveShape, spinShape } from "../src/core/flow/transform.js";
import { attributeEntries, encodeAttributes } from "../src/core/rbx/attributes.js";
import { blankPlaceBytes, blankPlaceXml } from "../src/core/rbx/blankPlace.js";
import { SHAPE } from "../src/core/rbx/browse.js";
import { type CFrameValue, pathOf, type RbxInstance } from "../src/core/rbx/dom.js";
import { writeProperty } from "../src/core/rbx/edit.js";
import { recipeOf } from "../src/core/rbx/flowMark.js";
import { readRbx } from "../src/core/rbx/index.js";
import { FLOW_ATTRIBUTE } from "../src/core/rbx/instanceFlow.js";
import { somePath, someRings, tidy } from "./flowshapes.js";
import { type Answer, find, making, type Opened, opened, rowOf, whole } from "./shapeplaces.js";

vi.setConfig({ testTimeout: 60_000 });

const FORMATS = ["binary", "xml"] as const;
const blank = (format: (typeof FORMATS)[number]) =>
	format === "binary" ? blankPlaceBytes() : new TextEncoder().encode(blankPlaceXml());
const placed = <F extends FlowShape>(f: F): F =>
	fitted(tidy(moveShape(spinShape(f, [1, 3, 0.4], 50, [0, 0, 0]), [120.5, 14, -87.25])));
const PATH = placed(somePath(4));
const RINGS = placed(someRings(6));

const open: Opened[] = [];
const place = async (bytes: Uint8Array) => {
	const on = await opened(bytes);
	open.push(on);
	return on;
};
afterEach(async () => {
	for (const on of open.splice(0)) await on.done();
});

const good = (read: ShapeRead | null) => {
	if (!read || read.problem !== undefined) throw new Error(read?.problem ?? "no recipe");
	return read;
};

/** The text of the recipe `model` keeps. */
const textIn = (model: RbxInstance) => new TextDecoder().decode(recipeOf(model));

/** The recipe's text in the attributes of `model`, changed. */
function attributesWith(
	model: RbxInstance,
	change: (text: string) => string | Uint8Array,
): Uint8Array {
	const entries = attributeEntries(model.props.get("AttributesSerialize")?.value as Uint8Array);
	const next = (entries ?? []).map((entry) => {
		if (entry.name !== FLOW_ATTRIBUTE) return entry;
		const now = change(new TextDecoder().decode(entry.value.subarray(4)));
		const text = typeof now === "string" ? new TextEncoder().encode(now) : now;
		const value = new Uint8Array(4 + text.length);
		new DataView(value.buffer).setUint32(0, text.length, true);
		value.set(text, 4);
		return { ...entry, value };
	});
	return encodeAttributes(next);
}

/** A place with `f` made in Workspace, a part of a person's own in it, and `change` made to its recipe's text. */
async function withRecipe(
	format: (typeof FORMATS)[number],
	f: FlowShape,
	change: (text: string) => string | Uint8Array,
): Promise<Uint8Array> {
	const on = await place(blank(format));
	const now = await on.tree();
	const made = await on.send(now.stamp, making(rowOf(now.outline, "Workspace"), [f]));
	await on.send(made.stamp, {
		kind: "add",
		index: made.shapes?.[0] as number,
		className: "Part",
		name: "Mine",
	});
	const bytes = await on.saved();
	const doc = readRbx(bytes);
	const model = doc.instances.find((i) => i.className === "Model");
	if (!model) throw new Error("no Model");
	return writeProperty(bytes, doc, model, "AttributesSerialize", attributesWith(model, change));
}

/** A recipe pulled about: whatever it then is. */
// biome-ignore lint/suspicious/noExplicitAny: it is no longer of any type.
const altered = (change: (held: Record<string, any>) => void) => (text: string) => {
	const held = unpackRecipe(text);
	if (!held) throw new Error("not packed");
	change(held);
	return JSON.stringify(held);
};

const LONG = JSON.stringify({ ...PATH, note: "x".repeat(2_100_000), base: [0, 0, 0], print: {} });
const WRONG: [string, (text: string) => string | Uint8Array, RegExp][] = [
	["of a newer Roswaal", altered((h) => Object.assign(h, { v: 2 })), /newer Roswaal/],
	["written by a newer Roswaal", (text) => text.replace(/^r\d+:/, "r9:"), /newer Roswaal/],
	["written by a far newer one", (text) => text.replace(/^r\d+:/, "r1204:"), /newer Roswaal/],
	["of a newer one, and long", () => `r12:${"x".repeat(2_100_000)}`, /newer Roswaal/],
	[
		"made in a way there is not yet",
		altered((h) => Object.assign(h, { made: 99 })),
		/newer Roswaal/,
	],
	["of a kind there is not", altered((h) => Object.assign(h, { type: "knot" })), /knows/],
	["cut short", (text) => text.slice(0, -20), /not whole/],
	[
		"changed on the way",
		(text) => `${text.slice(0, 40)}${text[40] === "A" ? "B" : "A"}${text.slice(41)}`,
		/not whole/,
	],
	["of letters that are none", (text) => `${text}!`, /not whole/],
	["of bytes that are not text", () => new Uint8Array(300).fill(0xff), /not whole/],
	["that is a list", () => "[]", /not whole/],
	["that is nothing", () => "null", /not whole/],
	["with no print", altered((h) => Object.assign(h, { print: undefined })), /not whole/],
	["with a point that is not one", altered((h) => Object.assign(h.pts[1], { p: [1] })), /three/],
	["with a print of other numbers", altered((h) => Object.assign(h.print, { n: [1] })), /whole/],
	["too long to read", () => LONG, /too large/],
	[
		"of more pieces than are made",
		altered((h) => {
			h.pts = Array.from({ length: 256 }, (_, i) => ({ p: [i * 90, 0, (i % 2) * 90] }));
			Object.assign(h.s, { piece: 0.05, locks: 16, strands: 6, wind: 20 });
		}),
		/one shape has 4,000 at most/,
	],
];

describe.each(FORMATS)("a recipe in a %s place", (format) => {
	const shapeRow = (now: Answer) => now.outline.nodes.findIndex((node) => node[3] & SHAPE);

	it("of a Roswaal that shaped it otherwise says so, and is made again whole", async () => {
		// The parts and their print are as they were, and the recipe makes others: as after the geometry changed.
		const bytes = await withRecipe(
			format,
			RINGS,
			altered((h) => Object.assign(h.s, { rows: h.s.rows + 3 })),
		);
		const on = await place(bytes);
		const now = await on.tree();
		const row = shapeRow(now);
		const read = good((await on.read(now.stamp, [row]))[0]);
		expect(read.same).toBe(false);
		expect(read.changes).toEqual(["Its pieces would come out differently now"]);
		const pieces = shapePieces(RINGS).length;
		const again = shapePieces(read.shape).length;
		expect(again).not.toBe(pieces);
		expect(find(bytes, "Workspace/Shapes/Rings 1").children).toHaveLength(pieces + 1);

		const made = await on.send(now.stamp, making(row, [read.shape], { replaces: [row] }));
		const after = find(await on.saved(), "Workspace/Shapes/Rings 1").children;
		expect(after).toHaveLength(again + 1);
		expect(after.at(-1)?.name).toBe("Mine");
		expect(good((await on.read(made.stamp, made.shapes as number[]))[0])).toMatchObject({
			same: true,
			shape: read.shape,
		});
		// The old pieces are not what any recipe makes, and undo has every one of them.
		await on.send(made.stamp, made.undo);
		expect(whole(await on.saved())).toEqual(whole(bytes));
	});

	it.each(WRONG)(
		"%s is a problem in words, and its parts are left alone",
		async (_, change, why) => {
			const bytes = await withRecipe(format, PATH, change);
			const on = await place(bytes);
			const now = await on.tree();
			const row = shapeRow(now);
			const from = performance.now();
			const [read] = await on.read(now.stamp, [row]);
			expect(performance.now() - from).toBeLessThan(3000);
			expect(read).toMatchObject({ index: row, problem: expect.stringMatching(why) });
			await expect(
				on.send(now.stamp, making(row, [PATH], { replaces: [row] })),
			).rejects.toMatchObject({ status: 422, message: expect.stringMatching(why) });
			expect((await on.tree()).stamp).toBe(now.stamp);
			expect(Buffer.compare(await on.saved(), bytes)).toBe(0);
			// It is copied and deleted as any Model is, and comes back.
			const copied = await on.send(now.stamp, { kind: "duplicate", index: row });
			const before = whole(await on.saved());
			const gone = await on.send(copied.stamp, { kind: "delete", index: row });
			await on.send(gone.stamp, gone.undo);
			expect(whole(await on.saved())).toEqual(before);
		},
	);

	it("goes to another place in a model file, and is edited there", async () => {
		const from = await place(blank(format));
		const now = await from.tree();
		const made = await from.send(
			now.stamp,
			making(rowOf(now.outline, "Workspace"), [PATH, RINGS], { collide: false }),
		);
		for (const other of FORMATS)
			for (const indexes of [made.shapes as number[], [made.index as number]]) {
				const file = (await from.session.handle("POST", "/place/model", {
					body: { stamp: made.stamp, indexes } as never,
				})) as { data: Uint8Array; leftOut: string[] };
				expect(file.leftOut).toEqual([]);
				const to = await place(blank(other));
				const there = await to.tree();
				const put = (await to.session.handle("POST", "/place/instance", {
					body: {
						stamp: there.stamp,
						kind: "model",
						index: rowOf(there.outline, "Workspace"),
						fileName: "Shapes.rbxm",
						data: file.data,
					} as never,
				})) as Answer;
				const rows = put.outline.nodes.flatMap((node, i) => (node[3] & SHAPE ? [i] : []));
				const read = (await to.read(put.stamp, rows)).map(good);
				expect(read.map((one) => one.shape)).toEqual([PATH, RINGS]);
				expect(read.every((one) => one.same && !one.collide)).toBe(true);
				const next = tidy({ ...PATH, s: { ...PATH.s, c1: "#ff0000" } });
				const again = await to.send(put.stamp, making(rows[0], [next], { replaces: [rows[0]] }));
				expect(good((await to.read(again.stamp, again.shapes as number[]))[0]).shape).toEqual(next);
				await to.saved();
			}
	});

	it("keeps a pivot moved by hand where it was on the shape", async () => {
		const on = await place(blank(format));
		const now = await on.tree();
		const made = await on.send(now.stamp, making(rowOf(now.outline, "Workspace"), [PATH]));
		const row = made.shapes?.[0] as number;
		const pivot = async () =>
			find(await on.saved(), "Workspace/Shapes/Path 1").props.get("WorldPivotData")
				?.value as CFrameValue;
		const was = await pivot();
		const position = was.position.map((v, i) => v + [2, 5, -1][i]);
		const at = await on.send((await on.tree()).stamp, {
			kind: "frames",
			index: row,
			sets: [{ index: row, property: "WorldPivotData", position, rotation: was.rotation }],
		} as PlaceInstanceChange);
		const read = good((await on.read(at.stamp, [row]))[0]);
		expect(read).toMatchObject({ same: true, shape: PATH });
		// The shape where it was: the pivot is where it was put. Moved, the pivot goes with it.
		for (const off of [
			[0, 0, 0],
			[10, 0, 4],
		]) {
			const next = tidy(moveShape(read.shape, off));
			const { stamp } = await on.tree();
			const done = await on.send(stamp, making(row, [next], { replaces: [row] }));
			(await pivot()).position.forEach((v, i) => {
				expect(v).toBeCloseTo(position[i] + off[i], 3);
			});
			await on.send((await on.tree()).stamp, done.undo);
		}
	});
});

describe.each(FORMATS)("recipes in a %s place", (format) => {
	it("stays as it was written, to the letter, where another shape is what is changed", async () => {
		const start = await place(blank(format));
		const first = await start.tree();
		const kinds = Array.from({ length: 6 }, () => PATH);
		await start.send(first.stamp, making(rowOf(first.outline, "Workspace"), kinds));
		let bytes: Uint8Array<ArrayBufferLike> = await start.saved();
		// As the first ones were written, by a newer one, with its mark lost, damaged, and with a field of a newer one's.
		const ways: ((text: string) => string)[] = [
			(text) => text,
			altered(() => undefined),
			(text) => text.replace(/^r\d+:/, "r7:"),
			(text) => text.slice(3),
			(text) => text.slice(0, -9),
			altered((h) => Object.assign(h, { glow: 0.123456789 })),
		];
		ways.forEach((change, i) => {
			const doc = readRbx(bytes);
			const model = doc.instances.filter((inst) => inst.className === "Model")[i];
			const now = attributesWith(model, change);
			bytes = writeProperty(bytes, doc, model, "AttributesSerialize", now);
		});
		const texts = (from: Uint8Array) =>
			readRbx(from)
				.instances.flatMap((inst) =>
					inst.className === "Model" ? [`${inst.name} ${textIn(inst)}`] : [],
				)
				.sort();
		const was = texts(bytes);
		const on = await place(bytes);
		const now = await on.tree();
		const rows = now.outline.nodes.flatMap((node, i) => (node[3] & SHAPE ? [i] : []));
		const read = await on.read(now.stamp, rows);
		expect(read.map((one) => one?.problem ?? "")).toEqual([
			"",
			"",
			expect.stringMatching(/newer Roswaal/),
			"",
			expect.stringMatching(/not whole/),
			"",
		]);
		expect(Buffer.compare(await on.saved(), bytes)).toBe(0);
		// The first is edited, and only that is written anew.
		const next = tidy({ ...PATH, s: { ...PATH.s, c1: "#ff0000" } });
		const made = await on.send(now.stamp, making(rows[0], [next], { replaces: [rows[0]] }));
		await on.send(made.stamp, {
			kind: "add",
			index: rowOf(made.outline, "Workspace"),
			className: "Part",
			name: "Other",
		});
		const after = texts(await on.saved());
		expect(after.slice(1)).toEqual(was.slice(1));
		expect(after[0]).not.toBe(was[0]);
		expect(after[0]).toMatch(/ r2:/);
	});
});

it("keeps a script the project writes with its file, and does not take one out unasked", async () => {
	const on = await place(blankPlaceBytes());
	const now = await on.tree();
	const made = await on.send(now.stamp, making(rowOf(now.outline, "Workspace"), [PATH, RINGS]));
	const [row, other] = made.shapes as number[];
	await on.send(made.stamp, { kind: "add", index: row + 3, className: "Script", name: "Fire" });
	const inst = readRbx(await on.saved()).instances.find((i) => i.name === "Fire");
	if (!inst) throw new Error("no script");
	await writeFile(path.join(on.root, "Fire.server.luau"), "print(1)\n");
	const links = path.join(on.root, ".roswaal/place.json");
	const link = { path: pathOf(inst), id: inst.props.get("UniqueId")?.value };
	await writeFile(
		links,
		JSON.stringify({
			scripts: [{ file: "Fire.server.luau", className: "Script", instances: [link] }],
		}),
	);
	const linked = async () =>
		JSON.parse(await readFile(links, "utf8")).scripts[0].instances[0].path as string[];
	// The rings made in place of both: the path's pieces would go, and the script in one of them.
	const before = await readFile(on.file);
	const { stamp } = await on.tree();
	// The added script put every row after its own one further on.
	const both = making(row, [RINGS], { replaces: [other + 1, row] });
	await expect(on.send(stamp, both)).rejects.toMatchObject({
		status: 422,
		message:
			"Fire is in one of its pieces, and Fire.server.luau writes it. Move the script out first.",
	});
	expect((await on.tree()).stamp).toBe(stamp);
	expect(Buffer.compare(await on.saved(), before)).toBe(0);
	// Made again, the script is in one of the new pieces, and still its file's.
	const shorter = tidy({ ...PATH, pts: PATH.pts.slice(0, 3) });
	const done = await on.send(stamp, making(row, [shorter], { replaces: [row] }));
	const fire = done.outline.nodes.find((node) => node[1] === "Fire");
	expect(done.outline.nodes[fire?.[2] ?? -1][2]).toBe(done.shapes?.[0]);
	const names = await linked();
	expect(names).toHaveLength(5);
	expect([...names.slice(0, 3), names[4]]).toEqual(["Workspace", "Shapes", "Path 1", "Fire"]);
	await on.send(done.stamp, done.undo);
	expect(await linked()).toEqual(link.path);
	expect(whole(await on.saved())).toEqual(whole(new Uint8Array(before)));
});
