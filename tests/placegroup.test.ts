/**
 * Group, Group as Folder and Ungroup: several instances put in a new one, or
 * let out of one, as one change to the place and one to undo it. Binary and
 * XML, and through the session's route with the links of the scripts in them.
 */

import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { blankPlaceBytes, blankPlaceXml } from "../src/core/rbx/blankPlace.js";
import { outlinePlace } from "../src/core/rbx/browse.js";
import { pathOf, type RbxInstance } from "../src/core/rbx/dom.js";
import { writeProperty } from "../src/core/rbx/edit.js";
import { readRbx } from "../src/core/rbx/index.js";
import type { Put } from "../src/core/rbx/instanceArrange.js";
import {
	changeInstances,
	type InstanceChange,
	type InstanceRef,
} from "../src/core/rbx/instances.js";
import { LINKS_FILE } from "../src/core/rbx/placeImport.js";
import { encodeRaw } from "../src/core/rbx/rawValue.js";
import { newRoswaalObject } from "../src/core/rbx/roswaalEdit.js";
import { writeBinaryPlace } from "../src/core/rbx/serialize.js";
import { ApiSession } from "../src/server/routes.js";

const utf8 = new TextEncoder();

/**
 * A blank place, each of its instances with an id of its own and Workspace
 * with a CurrentCamera, naming nothing yet, as a place of Studio's has.
 */
function blank(format: "binary" | "xml"): Uint8Array {
	let n = 0;
	const id = () => (++n).toString(16).padStart(32, "0");
	if (format === "xml")
		return utf8.encode(
			blankPlaceXml()
				.replace(/<Properties>/g, () => `<Properties><UniqueId name="UniqueId">${id()}</UniqueId>`)
				.replace(
					/<Item class="Workspace"[^>]*>\s*<Properties>/,
					(open) => `${open}<Ref name="CurrentCamera">null</Ref>`,
				),
		);
	const doc = readRbx(blankPlaceBytes());
	for (const inst of doc.instances) inst.props.set("UniqueId", { type: "UniqueId", value: id() });
	doc.roots
		.find((inst) => inst.className === "Workspace")!
		.props.set("CurrentCamera", { type: "Ref", value: null });
	return writeBinaryPlace(doc);
}

/** Everything a place holds, each parent's children in their order, by where each is. */
function shape(bytes: Uint8Array) {
	const doc = readRbx(bytes);
	const order: RbxInstance[] = [];
	const visit = (inst: RbxInstance) => {
		order.push(inst);
		inst.children.forEach(visit);
	};
	doc.roots.forEach(visit);
	const at = new Map(order.map((inst, i) => [inst, i]));
	expect(order).toHaveLength(doc.instances.length);
	if (doc.format === "binary")
		expect(new Set(doc.instances.map((i) => i.ref))).toEqual(new Set(doc.instances.keys()));
	return order.map((inst) => ({
		is: `${inst.className} ${inst.name}`,
		in: inst.parent ? at.get(inst.parent) : -1,
		props: valuesOf(inst, (other) => at.get(other) ?? null),
	}));
}

const valuesOf = (inst: RbxInstance, pointer: (inst: RbxInstance) => number | null | string) =>
	Object.fromEntries(
		[...inst.props].map(([name, prop]) => [
			name,
			JSON.stringify(encodeRaw(prop.value, pointer as never)),
		]),
	);

/** Each instance's values by its UniqueId, its references by theirs. */
function byId(bytes: Uint8Array) {
	const idOf = (inst: RbxInstance) => String(inst.props.get("UniqueId")?.value);
	const { instances } = readRbx(bytes);
	const all = new Map(instances.map((inst) => [idOf(inst), valuesOf(inst, idOf)]));
	expect(all.size).toBe(instances.length);
	return all;
}

/** An undo as the core gives it, naming its instances by their referents. */
function asRefs(undo: InstanceChange<RbxInstance>): InstanceChange {
	if (undo.kind !== "arrange") throw new Error("not a group's undo");
	const one = (item: Put<RbxInstance>["item"]) => ("made" in item ? item : item.ref!);
	// What a group taken out pointed at, by its referent, as the route gives it back.
	for (const inst of undo.makes)
		for (const [name, prop] of inst.props)
			if (prop.type === "Ref" && prop.value)
				inst.props.set(name, {
					type: "Ref",
					value: { outside: (prop.value as RbxInstance).ref } as never,
				});
	return {
		...undo,
		puts: undo.puts.map(({ item, parent, before }) => ({
			item: one(item),
			parent: one(parent),
			...(before ? { before: "child" in before ? before : before.ref! } : {}),
		})),
		removes: undo.removes.map((inst) => inst.ref!),
		repoint: undo.repoint?.map((r) => ({ ...r, holder: r.holder.ref! })),
		inPlaceOf: undefined,
		sets: undefined,
	};
}

/** A place and the changes made to it, finding instances by path. */
function place(start: Uint8Array) {
	let bytes = start;
	const doc = () => readRbx(bytes);
	const all = (p: string) => doc().instances.filter((i) => pathOf(i).join("/") === p);
	const at = (p: string, nth = 0) => {
		const inst = all(p)[nth];
		if (!inst) throw new Error(`no ${p}`);
		return inst;
	};
	const ref = (p: string, nth = 0): InstanceRef => at(p, nth).ref!;
	return {
		get bytes() {
			return bytes;
		},
		at,
		ref,
		add(parent: string, className: string, name: string) {
			bytes = changeInstances(bytes, { kind: "add", parent: ref(parent), className, name }).bytes;
		},
		set(p: string, prop: string, value: unknown, nth = 0) {
			const d = doc();
			const inst = d.instances.filter((i) => pathOf(i).join("/") === p)[nth];
			bytes = writeProperty(bytes, d, inst, prop, value);
		},
		point(from: string, prop: string, to: string, nth = 0) {
			const d = doc();
			const find = (p: string) => d.instances.filter((i) => pathOf(i).join("/") === p);
			bytes = writeProperty(bytes, d, find(from)[0], prop, find(to)[nth]);
		},
		/** What the one Script holds: in an XML place as Studio writes it. */
		source(luau: string) {
			if (doc().format === "binary")
				return this.set("Workspace/Hull/Run", "Source", utf8.encode(luau));
			const was = new TextDecoder().decode(bytes);
			const now = was.replace(
				/<Item class="Script"[^>]*>\s*<Properties>/,
				(open) => `${open}<ProtectedString name="Source"><![CDATA[${luau}]]></ProtectedString>`,
			);
			expect(now).not.toBe(was);
			bytes = utf8.encode(now.replace(/<(string|ProtectedString) name="Source"><\/\1>/, ""));
		},
		/** The change made, answering what undoes it: on the bytes alone, or on a document kept too. */
		change(change: InstanceChange, kept = false) {
			const out = changeInstances(bytes, change, kept ? { doc: doc() } : undefined);
			bytes = out.bytes;
			return asRefs(out.undo);
		},
		children: (p: string) => at(p).children.map((i) => i.name),
	};
}

for (const format of ["binary", "xml"] as const) {
	/** Parts beside one another and in two models, references in, out and across. */
	const busy = () => {
		const p = place(blank(format));
		p.add("Workspace", "Model", "Hull");
		for (const name of ["A", "B", "B", "C"]) p.add("Workspace/Hull", "Part", name);
		p.add("Workspace/Hull/A", "Attachment", "Pin");
		p.add("Workspace/Hull", "WeldConstraint", "Weld");
		p.add("Workspace/Hull", "Model", "Deck");
		p.add("Workspace/Hull/Deck", "Part", "Plank");
		p.add("Workspace/Hull", "Script", "Run");
		p.add("Workspace", "ObjectValue", "Aim");
		p.add("Workspace", "ObjectValue", "ToHull");
		p.point("Workspace/Hull", "PrimaryPart", "Workspace/Hull/A");
		p.point("Workspace/Hull/Weld", "Part0Internal", "Workspace/Hull/A");
		p.point("Workspace/Hull/Weld", "Part1Internal", "Workspace/Hull/B", 1);
		p.point("Workspace/Aim", "Value", "Workspace/Hull/Deck/Plank");
		p.point("Workspace/ToHull", "Value", "Workspace/Hull");
		p.set("Workspace/Hull/B", "Anchored", true, 1);
		// Lines that start as the file's own do: the layout's change must not reach them.
		p.source("do\n\t\t\t\tprint(1)\n\t\t\tend\n\t\t\t<Item>\n");
		return p;
	};

	for (const kept of format === "binary" ? [false, true] : [false])
		describe(`grouping in a ${format} place${kept ? ", its document kept" : ""}`, () => {
			for (const className of ["Model", "Folder"] as const)
				it(`puts what is picked in one new ${className}, and nothing else changes`, () => {
					const p = busy();
					const was = shape(p.bytes);
					const values = byId(p.bytes);
					const undo = p.change(
						{
							kind: "group",
							className,
							targets: [
								p.ref("Workspace/Hull/C"),
								p.ref("Workspace/Hull/B", 1),
								p.ref("Workspace/Hull/A"),
								p.ref("Workspace/Hull/A/Pin"),
							],
						},
						kept,
					);
					// The order the place has them in, last in what they were in, and Pin still in A.
					expect(p.children(`Workspace/Hull/${className}`)).toEqual(["A", "B", "C"]);
					expect(p.children(`Workspace/Hull/${className}/A`)).toEqual(["Pin"]);
					expect(p.children("Workspace/Hull")).toEqual(["B", "Weld", "Deck", "Run", className]);
					const now = byId(p.bytes);
					expect(now.size).toBe(values.size + 1);
					for (const [id, props] of values) expect(now.get(id)).toEqual(props);
					if (className === "Model") {
						const props = p.at("Workspace/Hull/Model").props;
						expect(props.get("PrimaryPart")?.value ?? null).toBeNull();
						expect(props.get("WorldPivotData")?.value ?? null).toBeNull();
					}

					const grouped = shape(p.bytes);
					const redo = p.change(undo, kept);
					expect(shape(p.bytes)).toEqual(was);
					const again = p.change(redo, kept);
					expect(shape(p.bytes)).toEqual(grouped);
					p.change(again, kept);
					expect(shape(p.bytes)).toEqual(was);
				});

			it("goes in the nearest instance they are all in", () => {
				const p = busy();
				const was = shape(p.bytes);
				const undo = p.change(
					{
						kind: "group",
						className: "Model",
						targets: [p.ref("Workspace/Hull/Deck/Plank"), p.ref("Workspace/Hull/A")],
					},
					kept,
				);
				expect(p.children("Workspace/Hull/Model")).toEqual(["A", "Plank"]);
				const undone = p.change(undo, kept);
				expect(shape(p.bytes)).toEqual(was);
				p.change(undone, kept);
				const up = p.change(
					{
						kind: "group",
						className: "Folder",
						targets: [p.ref("Workspace/Hull/B"), p.ref("Workspace/Aim")],
					},
					kept,
				);
				expect(p.children("Workspace/Folder")).toEqual(["B", "Aim"]);
				p.change(up, kept);
				expect(p.children("Workspace/Hull")).toContain("B");
			});

			it("takes a number at the end of its name where asked to", () => {
				const p = busy();
				for (const name of ["Model", "Model2"]) {
					p.change(
						{
							kind: "group",
							className: "Model",
							numbered: true,
							targets: [p.ref("Workspace/Hull/B")],
						},
						kept,
					);
					expect(p.children("Workspace/Hull").at(-1)).toBe(name);
				}
			});

			it("lets what is in a group out, and puts the group back as it was", () => {
				const p = busy();
				p.set("Workspace/Hull", "Tags", utf8.encode("Boat"));
				const was = shape(p.bytes);
				const values = byId(p.bytes);
				const hull = String(p.at("Workspace/Hull").props.get("UniqueId")?.value);
				const undo = p.change({ kind: "ungroup", targets: [p.ref("Workspace/Hull")] }, kept);
				expect(p.children("Workspace").slice(-7)).toEqual([
					"A",
					"B",
					"B",
					"C",
					"Weld",
					"Deck",
					"Run",
				]);
				expect(p.at("Workspace/ToHull").props.get("Value")?.value).toBeNull();
				const now = byId(p.bytes);
				expect(now.size).toBe(values.size - 1);
				for (const [id, props] of values) {
					if (id === hull) continue;
					const pointed = Object.values(props).some((v) => v.includes(hull));
					if (!pointed) expect(now.get(id)).toEqual(props);
				}
				const ungrouped = shape(p.bytes);
				const redo = p.change(undo, kept);
				expect(shape(p.bytes)).toEqual(was);
				p.change(redo, kept);
				expect(shape(p.bytes)).toEqual(ungrouped);
			});

			it("lets several groups out at once, and an empty one", () => {
				const p = busy();
				p.add("Workspace", "Folder", "Empty");
				p.add("Workspace", "Part", "Last");
				const was = shape(p.bytes);
				const undo = p.change(
					{
						kind: "ungroup",
						targets: [
							p.ref("Workspace/Empty"),
							p.ref("Workspace/Hull"),
							// In Hull, so it comes out whole.
							p.ref("Workspace/Hull/Deck"),
						],
					},
					kept,
				);
				expect(p.children("Workspace/Deck")).toEqual(["Plank"]);
				expect(p.children("Workspace")).not.toContain("Empty");
				p.change(undo, kept);
				expect(shape(p.bytes)).toEqual(was);
			});

			it("refuses the whole of it for one it cannot take, and leaves the place as it was", () => {
				const p = busy();
				p.add("Workspace", "Camera", "View");
				p.add("Workspace/Hull/A", "Bone", "Joint");
				const made = newRoswaalObject("SSREffect", "Lighting");
				if (typeof made === "string") throw new Error(made);
				const roswaal = place(
					changeInstances(p.bytes, { kind: "add", parent: p.ref("Lighting"), ...made }).bytes,
				);
				const { bytes } = roswaal;
				const group = (...paths: string[]) => {
					const targets = paths.map((one) => roswaal.ref(one));
					return () => roswaal.change({ kind: "group", className: "Model", targets }, kept);
				};
				const ungroup = (one: string) => () =>
					roswaal.change({ kind: "ungroup", targets: [roswaal.ref(one)] }, kept);
				const part = "Workspace/Hull/B";
				expect(group(part, "Workspace")).toThrow("A service stays where it is");
				expect(group(part, "Workspace/View")).toThrow("Workspace's own Camera stays where it is");
				expect(group("Workspace/Hull/A/Pin")).toThrow("An Attachment stays in its part");
				expect(group("Workspace/Hull/A/Joint")).toThrow("A Bone stays in its part");
				expect(group(part, "Lighting/SSREffect")).toThrow("in different services");
				expect(() => roswaal.change({ kind: "group", className: "Model", targets: [] })).toThrow(
					"Nothing is picked",
				);
				expect(ungroup(part)).toThrow("B is not a Model or a Folder");
				expect(ungroup("Workspace")).toThrow("A service stays where it is");
				expect(ungroup("Lighting/SSREffect")).toThrow("is a Roswaal object, not a group");
				expect(roswaal.bytes).toBe(bytes);
			});

			describe("and Cameras", () => {
				const OWN = "Workspace's own Camera stays where it is";
				/** Three Cameras beside a part, one in a Model and one in a ViewportFrame. */
				const cameras = () => {
					const p = busy();
					for (const name of ["First", "Second", "Third"]) p.add("Workspace", "Camera", name);
					p.add("Workspace/Hull", "Camera", "Seat");
					p.add("StarterGui", "ScreenGui", "Gui");
					p.add("StarterGui/Gui", "ViewportFrame", "Frame");
					p.add("StarterGui/Gui/Frame", "Camera", "Lens");
					return p;
				};
				const grouping = (p: ReturnType<typeof busy>, className: "Model" | "Folder") => {
					return (...paths: string[]) => {
						const targets = paths.map((one) => p.ref(one));
						return p.change({ kind: "group", className, targets }, kept);
					};
				};

				for (const className of ["Model", "Folder"] as const)
					it(`keeps the one CurrentCamera names out of a ${className}, and groups every other`, () => {
						const p = cameras();
						p.point("Workspace", "CurrentCamera", "Workspace/Second");
						const { bytes } = p;
						const was = shape(bytes);
						const group = grouping(p, className);
						expect(() => group("Workspace/Second")).toThrow(OWN);
						expect(() => group("Workspace/Aim", "Workspace/Second")).toThrow(OWN);
						expect(() => group("Workspace/First", "Workspace/Second")).toThrow(OWN);
						expect(p.bytes).toBe(bytes);
						for (const [paths, at] of [
							[["Workspace/First"], "Workspace"],
							[["Workspace/First", "Workspace/Third", "Workspace/Aim"], "Workspace"],
							[["Workspace/Hull/Seat"], "Workspace/Hull"],
							[["StarterGui/Gui/Frame/Lens"], "StarterGui/Gui/Frame"],
						] as const) {
							const undo = group(...paths);
							const names = p.children(`${at}/${className}`);
							expect(names.sort()).toEqual(paths.map((one) => one.split("/").at(-1)).sort());
							const camera = p.at("Workspace").props.get("CurrentCamera")?.value;
							expect((camera as RbxInstance).name).toBe("Second");
							const grouped = shape(p.bytes);
							const redo = p.change(undo, kept);
							expect(shape(p.bytes)).toEqual(was);
							const again = p.change(redo, kept);
							expect(shape(p.bytes)).toEqual(grouped);
							p.change(again, kept);
						}
					});

				it("takes the first in Workspace where CurrentCamera names none in it", () => {
					const p = cameras();
					const group = grouping(p, "Model");
					expect(p.at("Workspace").props.get("CurrentCamera")?.value ?? null).toBeNull();
					expect(() => group("Workspace/First")).toThrow(OWN);
					p.change(group("Workspace/Second", "Workspace/Third"), kept);
					// A Camera, but not one of Workspace's.
					p.point("Workspace", "CurrentCamera", "StarterGui/Gui/Frame/Lens");
					expect(() => group("Workspace/First")).toThrow(OWN);
					group("StarterGui/Gui/Frame/Lens");
				});

				it("knows it inside a Model, which is grouped with it in", () => {
					const p = cameras();
					p.point("Workspace", "CurrentCamera", "Workspace/Hull/Seat");
					const group = grouping(p, "Folder");
					expect(() => group("Workspace/Hull/Seat")).toThrow(OWN);
					group("Workspace/First");
					group("Workspace/Hull");
					expect(p.children("Workspace/Folder")).toContain("First");
					expect(p.at("Workspace").props.get("CurrentCamera")?.value).toMatchObject({
						name: "Seat",
					});
				});

				it("groups the only one there is where it is not directly in Workspace", () => {
					const p = busy();
					p.add("Workspace/Hull", "Camera", "Seat");
					grouping(p, "Model")("Workspace/Hull/Seat");
					expect(p.children("Workspace/Hull/Model")).toEqual(["Seat"]);
				});
			});

			it("refuses an arrange that would leave one nowhere, twice or inside itself", () => {
				const p = busy();
				const [hull, deck, a] = ["", "/Deck", "/A"].map((at) => p.ref(`Workspace/Hull${at}`));
				const put = (puts: Put<InstanceRef>[], removes: InstanceRef[] = []) => {
					return () => p.change({ kind: "arrange", makes: [], puts, removes }, kept);
				};
				const { bytes } = p;
				expect(put([{ item: hull, parent: deck }])).toThrow("inside itself");
				expect(
					put([
						{ item: a, parent: deck },
						{ item: a, parent: p.ref("Workspace") },
					]),
				).toThrow("not a change");
				expect(put([{ item: a, parent: deck }], [deck])).toThrow("not a change");
				expect(put([{ item: a, parent: { made: 0 } }])).toThrow("not a change");
				expect(put([{ item: a, parent: deck, before: hull }])).toThrow("is not in Deck");
				expect(p.bytes).toBe(bytes);
			});

			it("makes whole trees beside what it moves, as one change", () => {
				const p = busy();
				const was = shape(p.bytes);
				const copies = p.at("Workspace/Hull/Deck");
				const copy = (name: string): RbxInstance => {
					const from = copies;
					const props = new Map(from.props);
					props.set("Name", { type: "String", value: utf8.encode(name) });
					const made: RbxInstance = {
						...from,
						name,
						parent: null,
						props,
						children: [],
					};
					made.children = from.children.map((child) => ({
						...child,
						parent: made,
						children: [],
						props: new Map(child.props),
					}));
					return made;
				};
				const folder: RbxInstance = {
					className: "Folder",
					name: "Tiles",
					parent: null,
					children: [],
					service: false,
					props: new Map([["Name", { type: "String", value: utf8.encode("Tiles") }]]),
				};
				const undo = p.change(
					{
						kind: "arrange",
						makes: [folder, copy("Copy1"), copy("Copy2")],
						puts: [
							{ item: { made: 0 }, parent: p.ref("Workspace/Hull") },
							{ item: p.ref("Workspace/Hull/Deck"), parent: { made: 0 } },
							{ item: { made: 1 }, parent: { made: 0 } },
							{ item: { made: 2 }, parent: { made: 0 } },
						],
						removes: [],
					},
					kept,
				);
				expect(p.children("Workspace/Hull/Tiles")).toEqual(["Deck", "Copy1", "Copy2"]);
				expect(p.children("Workspace/Hull/Tiles/Copy2")).toEqual(["Plank"]);
				const tiled = shape(p.bytes);
				const redo = p.change(undo, kept);
				expect(shape(p.bytes)).toEqual(was);
				p.change(redo, kept);
				expect(shape(p.bytes)).toEqual(tiled);
			});
		});
}

describe("grouping through the route", () => {
	let root = "";
	afterEach(async () => {
		if (root) await rm(root, { recursive: true, force: true });
	});

	type Tree = {
		stamp: string;
		outline: { nodes: [number, string, number, number][]; camera?: number };
		index?: number;
		made?: number[];
		removed?: number[];
		moved?: { from: number[]; to: number[] };
		undo?: Record<string, unknown>;
	};

	/** Two Guns of the same name in two places, each with a Fire a file writes. */
	async function open(file: "place.rbxl" | "place.rbxlx", ids = true) {
		root = await mkdtemp(path.join(os.tmpdir(), "roswaal-group-"));
		await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
		const p = place(blank(file === "place.rbxl" ? "binary" : "xml"));
		p.add("Workspace", "Folder", "Left");
		p.add("Workspace", "Folder", "Right");
		for (const side of ["Left", "Right"]) {
			p.add(`Workspace/${side}`, "Folder", "Gun");
			p.add(`Workspace/${side}/Gun`, "Script", "Fire");
		}
		await writeFile(path.join(root, file), p.bytes);
		await mkdir(path.join(root, ".roswaal"), { recursive: true });
		await mkdir(path.join(root, "src"), { recursive: true });
		const link = async (side: string) => {
			const script = `src/${side}.server.luau`;
			await writeFile(path.join(root, script), `print("${side}")`);
			const at = `Workspace/${side}/Gun/Fire`;
			const id = p.at(at).props.get("UniqueId")?.value as string;
			return {
				file: script,
				className: "Script",
				instances: [{ path: at.split("/"), ...(ids ? { id } : {}) }],
			};
		};
		const scripts = [await link("Left"), await link("Right")];
		await writeFile(
			path.join(root, LINKS_FILE),
			`${JSON.stringify({ schemaVersion: 1, place: file, scripts }, null, "\t")}\n`,
		);
		const session = new ApiSession({ checkPlaceEdits: true, checkPlaceEditsAfter: 600_000 });
		await session.openAt(root);
		const tree = (await session.handle("GET", "/place")) as Tree;
		const links = () => readFile(path.join(root, LINKS_FILE), "utf8");
		const paths = async () =>
			JSON.parse(await links()).scripts.map((s: { instances: { path: string[] }[] }) =>
				s.instances.map((t) => t.path.join("/")).join(),
			);
		const send = (stamp: string, body: object) =>
			session.handle("POST", "/place/instance", { body: { stamp, ...body } }) as Promise<Tree>;
		const at = (t: Tree, p: string) =>
			t.outline.nodes.findIndex((_, i) => {
				const names = [];
				for (let up = i; up !== -1; up = t.outline.nodes[up][2])
					names.unshift(t.outline.nodes[up][1]);
				return names.join("/") === p;
			});
		const saved = async () => {
			await session.handle("POST", "/place/save", { body: {} });
			return new Uint8Array(await readFile(path.join(root, file)));
		};
		return { session, tree, at, send, links, paths, saved, start: p.bytes };
	}

	for (const file of ["place.rbxl", "place.rbxlx"] as const)
		for (const ids of [true, false])
			it(`takes the links along, and back, in ${file}${ids ? "" : ", links by path alone"}`, async () => {
				const { tree, at, send, links, paths, saved, start } = await open(file, ids);
				const before = await links();
				const items = [at(tree, "Workspace/Right/Gun"), at(tree, "Workspace/Left/Gun")];
				const grouped = await send(tree.stamp, {
					kind: "group",
					className: "Folder",
					index: items[0],
					items,
				});
				expect(grouped.outline.nodes[grouped.index!][1]).toBe("Folder");
				expect(grouped.made).toEqual([grouped.index]);
				expect(grouped.removed).toEqual([]);
				expect(grouped.moved!.from).toEqual([items[1], items[0]]);
				for (const i of grouped.moved!.to) expect(grouped.outline.nodes[i][2]).toBe(grouped.index);
				expect(await paths()).toEqual(["Workspace/Folder/Gun/Fire", "Workspace/Folder/Gun/Fire"]);

				const undone = await send(grouped.stamp, grouped.undo!);
				expect(undone.outline).toEqual(tree.outline);
				expect(await links()).toBe(before);
				expect(shape(await saved())).toEqual(shape(start));

				const redone = await send(undone.stamp, undone.undo!);
				expect(redone.outline).toEqual(grouped.outline);
				expect(redone.index).toBe(grouped.index);

				const out = await send(redone.stamp, {
					kind: "ungroup",
					index: redone.index!,
					items: [redone.index],
				});
				expect(out.removed).toEqual([redone.index]);
				expect(out.index).toBeUndefined();
				expect(await paths()).toEqual(["Workspace/Gun/Fire", "Workspace/Gun/Fire"]);
				const back = await send(out.stamp, out.undo!);
				expect(back.outline).toEqual(redone.outline);
			});

	it("leaves the link of a sibling that shares the name of one that moved", async () => {
		const { tree, at, send, paths } = await open("place.rbxl");
		const out = await send(tree.stamp, {
			kind: "ungroup",
			index: 0,
			items: [at(tree, "Workspace/Left"), at(tree, "Workspace/Right")],
		});
		// Two Guns side by side: the first of them goes, and its own link with it.
		const gun = at(out, "Workspace/Gun");
		await send(out.stamp, { kind: "group", className: "Model", index: gun, items: [gun] });
		expect((await paths()).sort()).toEqual(["Workspace/Gun/Fire", "Workspace/Model/Gun/Fire"]);
	});

	it("says which Camera is Workspace's own as CurrentCamera changes, and groups the other", async () => {
		const { session, tree, at, send, saved } = await open("place.rbxl");
		let now = tree;
		const camera = () => (now.outline.camera === undefined ? undefined : names(now.outline.camera));
		const names = (i: number) => now.outline.nodes[i][1];
		expect(camera()).toBeUndefined();
		for (const name of ["Old", "New"])
			now = await send(now.stamp, {
				kind: "add",
				index: at(now, "Workspace"),
				className: "Camera",
				name,
			});
		expect(camera()).toBe("Old");
		await session.handle("POST", "/place/property", {
			body: {
				stamp: now.stamp,
				index: at(now, "Workspace"),
				property: "CurrentCamera",
				value: at(now, "Workspace/New"),
			},
		});
		// As the editor asks, holding the outline there was.
		now = (await session.handle("GET", "/place", {
			query: { known: now.stamp, outline: "held" },
		})) as Tree;
		expect(camera()).toBe("New");
		const group = (name: string) => {
			const index = at(now, `Workspace/${name}`);
			return send(now.stamp, { kind: "group", className: "Model", index, items: [index] });
		};
		await expect(group("New")).rejects.toMatchObject({
			status: 422,
			message: "Workspace's own Camera stays where it is",
		});
		now = await group("Old");
		expect(at(now, "Workspace/Model/Old")).toBeGreaterThan(0);
		expect(camera()).toBe("New");
		expect(outlinePlace(readRbx(await saved())).outline).toEqual(now.outline);
	});

	it("refuses in words, and leaves the place and its links as they were", async () => {
		const { tree, at, send, links, saved, start } = await open("place.rbxl");
		const before = await links();
		const items = [at(tree, "Workspace/Left/Gun"), at(tree, "Lighting")];
		const refused = (body: object, status: number, message: string) =>
			expect(send(tree.stamp, { index: 0, ...body })).rejects.toMatchObject({ status, message });
		await refused({ kind: "group", className: "Model", items }, 422, "A service stays where it is");
		await refused(
			{ kind: "ungroup", items: [items[0] + 1] },
			422,
			"Fire is not a Model or a Folder",
		);
		await refused(
			{ kind: "group", className: "Part", items: [items[0]] },
			400,
			"A group's `className` is Model or Folder.",
		);
		await refused({ kind: "group", className: "Model" }, 400, "A group takes `items`.");
		await refused(
			{ kind: "arrange", makes: [], puts: [[1]], removes: [] },
			400,
			"That is not a change to put back: where one goes.",
		);
		await expect(
			send("place.rbxl:old", { kind: "group", className: "Model", index: 0, items }),
		).rejects.toMatchObject({ status: 409 });
		expect(await links()).toBe(before);
		expect(await saved()).toEqual(start);
		expect(outlinePlace(readRbx(await saved())).outline).toEqual(tree.outline);
	});
});
