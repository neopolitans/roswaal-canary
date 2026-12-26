/**
 * Tiled duplicates as a change to a place (instanceTile.ts): the Folder made,
 * the original in it and not moved, each copy the original but for where it
 * is, what points inside a copy pointing inside that copy, and undo and redo.
 */

import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { blankPlaceBytes, blankPlaceXml } from "../src/core/rbx/blankPlace.js";
import { type CFrameValue, pathOf, type RbxInstance, walk } from "../src/core/rbx/dom.js";
import { writeProperty } from "../src/core/rbx/edit.js";
import { composeFrame } from "../src/core/rbx/frames.js";
import { readRbx } from "../src/core/rbx/index.js";
import { changeInstances, type InstanceChange } from "../src/core/rbx/instances.js";
import { encodeRaw } from "../src/core/rbx/rawValue.js";
import { firstTile, type TileBlock, tileMoves } from "../src/core/tiling.js";
import { ApiSession } from "../src/server/routes.js";

const utf8 = new TextEncoder();
/** The same instance: said without printing a whole place where it is not. */
const same = (a: unknown, b: unknown) => expect(a === b).toBe(true);

const find = (bytes: Uint8Array, p: string) => {
	const doc = readRbx(bytes);
	const inst = doc.instances.find((i) => pathOf(i).join("/") === p);
	if (!inst) throw new Error(`no ${p}`);
	return { doc, inst };
};

/**
 * A Model Rail (a Post and a Bar, a weld between them, one from the Bar to
 * the Ground outside, an ObjectValue at the Model itself, and a Script), the
 * Ground, and a value outside that points at the Post.
 */
function railing(format: "binary" | "xml"): Uint8Array {
	let bytes = format === "binary" ? blankPlaceBytes() : utf8.encode(blankPlaceXml());
	const add = (parent: string, className: string, name: string) => {
		bytes = changeInstances(bytes, {
			kind: "add",
			parent: find(bytes, parent).inst.ref!,
			className,
			name,
		}).bytes;
	};
	const set = (p: string, prop: string, value: unknown) => {
		const { doc, inst } = find(bytes, p);
		const to =
			typeof value === "string" ? doc.instances.find((i) => pathOf(i).join("/") === value) : value;
		bytes = writeProperty(bytes, doc, inst, prop, to);
	};
	add("Workspace", "Part", "Before");
	add("Workspace", "Model", "Rail");
	add("Workspace", "Part", "Ground");
	add("Workspace/Rail", "Part", "Post");
	add("Workspace/Rail", "Part", "Bar");
	add("Workspace/Rail", "Script", "Run");
	add("Workspace/Rail/Bar", "WeldConstraint", "Inner");
	add("Workspace/Rail/Bar", "WeldConstraint", "Outer");
	add("Workspace/Rail", "ObjectValue", "Whole");
	add("Workspace", "ObjectValue", "Watcher");
	const c = Math.cos(0.4);
	const s = Math.sin(0.4);
	const turn = [c, 0, s, 0, 1, 0, -s, 0, c].map(Math.fround);
	set("Workspace/Rail/Post", "CFrame", { position: [10, 5, -3], rotation: turn });
	set("Workspace/Rail/Bar", "CFrame", { position: [13, 6, -3.5], rotation: turn });
	set("Workspace/Rail/Bar/Inner", "Part0Internal", "Workspace/Rail/Post");
	set("Workspace/Rail/Bar/Inner", "Part1Internal", "Workspace/Rail/Bar");
	set("Workspace/Rail/Bar/Outer", "Part0Internal", "Workspace/Rail/Bar");
	set("Workspace/Rail/Bar/Outer", "Part1Internal", "Workspace/Ground");
	set("Workspace/Rail/Whole", "Value", "Workspace/Rail");
	set("Workspace/Watcher", "Value", "Workspace/Rail/Post");
	return bytes;
}

/** Everything a place holds in its order, references by where they point: the whole of it, to compare. */
function whole(bytes: Uint8Array) {
	const doc = readRbx(bytes);
	const order = [...walk(doc.roots)];
	expect(new Set(order).size).toBe(order.length);
	expect(order).toHaveLength(doc.instances.length);
	if (doc.format === "binary")
		expect(new Set(doc.instances.map((i) => i.ref))).toEqual(new Set(doc.instances.keys()));
	const at = new Map(order.map((inst, i) => [inst, i]));
	return order.map((inst) => ({
		is: `${inst.className} ${inst.name}`,
		in: inst.parent ? at.get(inst.parent) : -1,
		props: values(inst, (to) => at.get(to) ?? "?"),
	}));
}
const values = (inst: RbxInstance, pointer: (to: RbxInstance) => unknown, without: string[] = []) =>
	Object.fromEntries(
		[...inst.props]
			.filter(([name]) => !without.includes(name))
			.map(([name, prop]) => [name, JSON.stringify(encodeRaw(prop.value, pointer as never))]),
	);
const OWN = ["UniqueId", "HistoryId", "ScriptGuid", "CFrame", "WorldPivotData"];

const near = (a: readonly number[], b: readonly number[]) =>
	a.forEach((v, i) => {
		expect(v).toBeCloseTo(b[i], 4);
	});

const block: TileBlock = {
	axes: [
		[Math.cos(0.4), 0, -Math.sin(0.4)],
		[0, 1, 0],
		[Math.sin(0.4), 0, Math.cos(0.4)],
	],
	size: [8, 3, 0.5],
	centre: [12, 5, -3],
};
const places = (n: number, more = {}): CFrameValue[] =>
	tileMoves({ ...firstTile(block, 500), n, ...more }, block)
		.slice(1)
		.map(({ r, t }) => ({ position: t as CFrameValue["position"], rotation: r }));

describe.each(["binary", "xml"] as const)("a tiling in a %s place", (format) => {
	const start = railing(format);
	const tile = (n: number, more = {}, targets = ["Workspace/Rail"]) => {
		const at = places(n, more);
		const change: InstanceChange = {
			kind: "tile",
			targets: targets.map((p) => find(start, p).inst.ref!),
			name: "Rail tiles",
			places: at,
		};
		return { at, made: changeInstances(start, change) };
	};

	it("puts the original first in a Folder where it was, and moves nothing", () => {
		const { made } = tile(4);
		const { inst: workspace } = find(made.bytes, "Workspace");
		const was = find(start, "Workspace").inst.children.map((i) => i.name);
		expect(workspace.children.map((i) => i.name)).toEqual(
			was.map((name) => (name === "Rail" ? "Rail tiles" : name)),
		);
		const { inst: folder, doc } = find(made.bytes, "Workspace/Rail tiles");
		expect(folder.className).toBe("Folder");
		expect(folder.children.map((i) => i.name)).toEqual(["Rail", "Rail", "Rail", "Rail"]);
		whole(made.bytes);
		// The original, and everything else, to the last value.
		const before = readRbx(start);
		const pointer = (to: RbxInstance) => pathOf(to).join("/").replace("Rail tiles/", "");
		const old = [...walk(before.roots)].map((i) => [pathOf(i).join("/"), values(i, pointer)]);
		const now = new Map(
			[...walk(doc.roots)]
				.filter((i) => {
					for (let up: RbxInstance | null = i; up; up = up.parent)
						if (up.parent === folder && up !== folder.children[0]) return false;
					return i !== folder;
				})
				.map((i) => [pointer(i), values(i, pointer)]),
		);
		expect(now.size).toBe(old.length);
		for (const [p, v] of old) expect(now.get(p as string), p as string).toEqual(v);
	});

	it.each([
		["a line", {}],
		["stairs that bend", { shape: "stairs", rise: 1.5, bend: true, turn: 22.5 }],
	])("makes each copy the original but for where it is: %s", (_, more) => {
		const { at, made } = tile(6, more);
		const { inst: folder } = find(made.bytes, "Workspace/Rail tiles");
		const [original, ...copies] = folder.children;
		const from = [...walk([original])];
		const ids = new Set<unknown>();
		copies.forEach((copy, k) => {
			const to = [...walk([copy])];
			expect(to.map((i) => i.className + i.name)).toEqual(from.map((i) => i.className + i.name));
			// A reference as its place in the block, or what it is outside it.
			const pointer = (all: RbxInstance[]) => (i: RbxInstance) =>
				all.includes(i) ? all.indexOf(i) : `out ${pathOf(i).join("/")}`;
			to.forEach((inst, i) => {
				expect(values(inst, pointer(to), OWN)).toEqual(values(from[i], pointer(from), OWN));
				const id = inst.props.get("UniqueId")?.value;
				if (id !== undefined) {
					expect(ids.has(id)).toBe(false);
					ids.add(id);
				}
				const frame = from[i].props.get("CFrame")?.value as CFrameValue | undefined;
				if (!frame) return;
				const now = inst.props.get("CFrame")!.value as CFrameValue;
				const want = composeFrame(at[k], frame);
				near(now.position, want.position);
				near(now.rotation, want.rotation);
				if (!("bend" in more)) expect(now.rotation).toEqual(frame.rotation);
			});
			const weld = (name: string) => to.find((i) => i.name === name)!.props;
			same(
				weld("Inner").get("Part0Internal")!.value,
				to.find((i) => i.name === "Post"),
			);
			same(
				weld("Outer").get("Part0Internal")!.value,
				to.find((i) => i.name === "Bar"),
			);
			expect(pathOf(weld("Outer").get("Part1Internal")!.value as RbxInstance).join("/")).toBe(
				"Workspace/Ground",
			);
			same(weld("Whole").get("Value")!.value, copy);
		});
		// What points in from outside points at the original still.
		const post = find(made.bytes, "Workspace/Watcher").inst.props.get("Value")!
			.value as RbxInstance;
		same(post.parent, post.parent?.parent?.children[0]);
	});

	it("takes several as one block, each copy's pieces pointing at its own", () => {
		const { made } = tile(3, {}, ["Workspace/Ground", "Workspace/Rail"]);
		const { inst: folder } = find(made.bytes, "Workspace/Rail tiles");
		expect(folder.children.map((i) => i.name)).toEqual([
			"Rail",
			"Ground",
			"Rail",
			"Ground",
			"Rail",
			"Ground",
		]);
		for (const k of [0, 2, 4]) {
			const outer = [...walk([folder.children[k]])].find((i) => i.name === "Outer")!;
			same(outer.props.get("Part1Internal")!.value, folder.children[k + 1]);
		}
	});

	it("refuses what is too many, not in Workspace, or no places at all, and changes nothing", () => {
		expect(() => tile(501)).toThrow(/500 at most/);
		// Rail is eight instances with itself.
		expect(() => tile(300)).toThrow(/2000 at most/);
		expect(() => tile(1)).toThrow(/no copies/);
		expect(() => tile(3, {}, ["Lighting"])).toThrow();
	});

	it("takes a Camera along, but not Workspace's own", () => {
		let bytes = start;
		for (const name of ["Own", "Spare"])
			bytes = changeInstances(bytes, {
				kind: "add",
				parent: find(bytes, "Workspace").inst.ref!,
				className: "Camera",
				name,
			}).bytes;
		const tiled = (...names: string[]) =>
			changeInstances(bytes, {
				kind: "tile",
				targets: names.map((p) => find(bytes, `Workspace/${p}`).inst.ref!),
				name: "Tiles",
				places: places(2),
			}).bytes;
		expect(() => tiled("Rail", "Own")).toThrow("Workspace's own Camera stays where it is");
		const { inst: folder } = find(tiled("Rail", "Spare"), "Workspace/Tiles");
		expect(folder.children.map((i) => i.name)).toEqual(["Rail", "Spare", "Rail", "Spare"]);
	});
});

describe("through the session", () => {
	let root: string | undefined;
	afterEach(async () => {
		if (root) await rm(root, { recursive: true, force: true });
	});

	it.each(["rbxl", "rbxlx"] as const)(
		"is one change, and undo and redo are whole: %s",
		async (ext) => {
			const start = railing(ext === "rbxl" ? "binary" : "xml");
			root = await mkdtemp(path.join(os.tmpdir(), "roswaal-tile-"));
			const file = path.join(root, `place.${ext}`);
			await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
			await mkdir(path.join(root, ".roswaal"), { recursive: true });
			await writeFile(file, start);
			const s = new ApiSession({});
			await s.openAt(root);
			type Answer = {
				stamp: string;
				index: number;
				made: number[];
				outline: { nodes: [number, string, number, number][] };
				undo: object;
			};
			const send = (body: object) =>
				s.handle("POST", "/place/instance", { body: body as never }) as Promise<Answer>;
			const saved = async (stamp: string) => {
				await s.handle("POST", "/place/save", { body: { stamp } as never });
				return whole(new Uint8Array(await readFile(file)));
			};
			const tree = (await s.handle("GET", "/place")) as Answer;
			const { nodes } = tree.outline;
			const rail = nodes.findIndex((n) => n[1] === "Rail");
			const body = {
				kind: "tile",
				index: rail,
				items: [rail],
				name: "Rail tiles",
				places: places(5),
			};
			const made = await send({ stamp: tree.stamp, ...body });
			expect(made.outline.nodes[made.index][1]).toBe("Rail tiles");
			expect(made.made).toEqual([made.index]);
			const after = await saved(made.stamp);
			const undone = await send({ stamp: made.stamp, ...made.undo });
			expect(undone.outline.nodes).toEqual(nodes);
			expect(await saved(undone.stamp)).toEqual(whole(start));
			const again = await send({ stamp: undone.stamp, ...undone.undo });
			expect(await saved(again.stamp)).toEqual(after);
			const back = await send({ stamp: again.stamp, ...again.undo });
			expect(await saved(back.stamp)).toEqual(whole(start));
			await expect(
				send({ stamp: back.stamp, ...body, places: [{ position: [1, 2] }] }),
			).rejects.toThrow(/CFrame/);
			await expect(send({ stamp: back.stamp, ...body, places: places(400) })).rejects.toThrow(
				/at most/,
			);
			expect(await saved(back.stamp)).toEqual(whole(start));
		},
	);
});
