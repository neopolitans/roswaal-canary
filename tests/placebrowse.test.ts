/**
 * The DataModel browser's half on the host: the outline of a place, one
 * instance's properties as text, and the two routes both hosts answer.
 */

import { readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
	assetIdOf,
	describeInstance,
	fingerprint,
	groupProperties,
	outlinePlace,
	readAttributes,
	sameOutline,
	TUCKED,
	withCamera,
} from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { planImport, surveyPlace } from "../src/core/rbx/placeImport.js";
import { writeBinaryPlace } from "../src/core/rbx/serialize.js";
import { writePlaceImport } from "../src/server/project.js";
import { ApiSession } from "../src/server/routes.js";
import { buildPlace, folder, script, service } from "./rbxfixture.js";
import { richPlace } from "./sceneplaces.js";

/** Attribute bytes as Studio writes them: a count, then name, type and value. */
function attributes(list: [string, number, (view: DataView, at: number) => number][]): Uint8Array {
	const buf = new ArrayBuffer(512);
	const view = new DataView(buf);
	const bytes = new Uint8Array(buf);
	let p = 0;
	view.setUint32(p, list.length, true);
	p += 4;
	for (const [name, type, write] of list) {
		const encoded = new TextEncoder().encode(name);
		view.setUint32(p, encoded.length, true);
		bytes.set(encoded, p + 4);
		p += 4 + encoded.length;
		view.setUint8(p++, type);
		p = write(view, p);
	}
	return bytes.slice(0, p);
}

const f32s =
	(...values: number[]) =>
	(view: DataView, at: number) => {
		values.forEach((v, i) => view.setFloat32(at + i * 4, v, true));
		return at + values.length * 4;
	};

const place = () =>
	buildPlace([
		service("TestService"),
		service("ReplicatedStorage", [
			folder("item10"),
			folder("Item2"),
			script("ModuleScript", "Util", "return {}"),
		]),
		service("Workspace", [
			{
				className: "Part",
				name: "Signpost",
				props: {
					Material: { type: 18, value: 256 },
					Color3uint8: { type: 12, value: [1, 0.5, 0] },
					Tags: { type: 1, value: new TextEncoder().encode("Night\0Road") },
					AttributesSerialize: {
						type: 1,
						value: attributes([
							["Height", 0x06, (v, at) => (v.setFloat64(at, 12.5, true), at + 8)],
							["Lit", 0x03, (v, at) => (v.setUint8(at, 1), at + 1)],
						]),
					},
				},
			},
		]),
	]);

describe("the outline of a place", () => {
	it("puts Workspace's Camera and Terrain first, as Studio's Explorer does", () => {
		const doc = readRbx(
			buildPlace([
				service("Workspace", [
					folder("Arena", [], "Model"),
					folder("Terrain", [], "Terrain"),
					folder("Baseplate", [], "Part"),
					folder("Camera", [], "Camera"),
				]),
				service("ReplicatedStorage", [folder("Camera"), folder("Assets")]),
			]),
		);
		const names = outlinePlace(doc).outline.nodes.map(([, name]) => name);
		expect(names).toEqual([
			"Workspace",
			"Camera",
			"Terrain",
			"Arena",
			"Baseplate",
			"ReplicatedStorage",
			"Assets",
			"Camera",
		]);
	});

	it("says which Camera is Workspace's own, by CurrentCamera or else the first", () => {
		const doc = readRbx(
			buildPlace([
				service("Workspace", [
					folder("Zoom", [], "Camera"),
					folder("Aerial", [], "Camera"),
					folder("Baseplate", [], "Part"),
				]),
				service("ReplicatedStorage", [folder("Spare", [], "Camera")]),
			]),
		);
		const find = (name: string) => doc.instances.find((inst) => inst.name === name)!;
		const named = () => {
			const { outline } = outlinePlace(doc);
			return outline.nodes[outline.camera!][1];
		};
		const point = (value: RbxInstance | null) =>
			find("Workspace").props.set("CurrentCamera", { type: "Ref", value });
		// The file's first, not the first by name.
		expect(named()).toBe("Zoom");
		const was = outlinePlace(doc).outline;
		point(find("Aerial"));
		expect(named()).toBe("Aerial");
		const now = outlinePlace(doc).outline;
		expect(sameOutline(was, now)).toBe(false);
		expect(withCamera(was, outlinePlace(doc).order)).toEqual(now);
		for (const other of [null, find("Baseplate"), find("Spare")]) {
			point(other);
			expect(named()).toBe("Zoom");
		}
		expect(outlinePlace(readRbx(place())).outline).not.toHaveProperty("camera");
	});

	it("lists services in the Explorer's order, then children by name", () => {
		const { outline, order } = outlinePlace(readRbx(place()));
		const names = outline.nodes.map(([, name]) => name);
		expect(names).toEqual([
			"Workspace",
			"Signpost",
			"ReplicatedStorage",
			"Item2",
			"item10",
			"Util",
			"TestService",
		]);
		// Parents are indices into the same list, and the order matches it.
		const util = names.indexOf("Util");
		expect(names[outline.nodes[util][2]]).toBe("ReplicatedStorage");
		expect(order[util].name).toBe("Util");
		expect(outline.classes[outline.nodes[util][0]]).toBe("ModuleScript");
	});

	it("tucks away empty services the Explorer does not list", () => {
		const { outline } = outlinePlace(readRbx(place()));
		const flags = Object.fromEntries(
			outline.nodes.filter(([, , parent]) => parent === -1).map(([, name, , f]) => [name, f]),
		);
		expect(flags).toEqual({ Workspace: 0, ReplicatedStorage: 0, TestService: TUCKED });
	});
});

describe("an instance's properties", () => {
	const signpost = () => {
		const doc = readRbx(place());
		return describeInstance(doc.instances.find((i) => i.name === "Signpost")!, 1, () => undefined);
	};

	it("names enums, shows colours and uses Studio's names", () => {
		const props = Object.fromEntries(signpost().properties.map((p) => [p.name, p]));
		expect(props.Material.value).toBe("Plastic (256)");
		expect(props.Material.category).toBe("Appearance");
		expect(props.Color).toMatchObject({ value: "255, 128, 0", color: "#ff8000" });
		expect(props.Color3uint8).toBeUndefined();
	});

	it("reads tags and attributes, not the bytes that hold them", () => {
		const props = signpost().properties;
		expect(props.filter((p) => p.category === "Tags").map((p) => p.name)).toEqual([
			"Night",
			"Road",
		]);
		expect(
			props.filter((p) => p.category === "Attributes").map((p) => `${p.name}=${p.value}`),
		).toEqual(["Height=12.5", "Lit=true"]);
		expect(props.some((p) => p.name === "AttributesSerialize" || p.name === "Tags")).toBe(false);
	});

	it("gives the class's summary and the path from the service", () => {
		const info = signpost();
		expect(info.path).toEqual(["Workspace", "Signpost"]);
		expect(info.summary).toBeTruthy();
	});
});

describe("attributes", () => {
	it("reads the common types", () => {
		const read = readAttributes(
			attributes([
				[
					"Name",
					0x02,
					(v, at) => {
						v.setUint32(at, 2, true);
						v.setUint8(at + 4, 104);
						v.setUint8(at + 5, 105);
						return at + 6;
					},
				],
				["Count", 0x04, (v, at) => (v.setInt32(at, -3, true), at + 4)],
				["Tint", 0x0f, f32s(0, 1, 0)],
				["Offset", 0x11, f32s(1, 2.5, -3)],
			]),
		);
		expect(read.map((p) => `${p.name}:${p.type}=${p.value}`)).toEqual([
			"Name:string=hi",
			"Count:number=-3",
			"Tint:Color3=0, 255, 0",
			"Offset:Vector3=1, 2.5, -3",
		]);
		expect(read[2].color).toBe("#00ff00");
	});

	it("stops at a type it does not know rather than misreading the rest", () => {
		const read = readAttributes(
			attributes([
				["Known", 0x03, (v, at) => (v.setUint8(at, 0), at + 1)],
				["Odd", 0x7f, (_v, at) => at + 3],
				["After", 0x03, (v, at) => (v.setUint8(at, 1), at + 1)],
			]),
		);
		expect(read.map((p) => `${p.name}=${p.value}`)).toEqual([
			"Known=false",
			"Odd=not read",
			"…=1 more not read",
		]);
	});
});

describe("the place routes", () => {
	let root = "";
	afterEach(async () => {
		if (root) await rm(root, { recursive: true, force: true });
	});

	async function openImported() {
		root = await mkdtemp(path.join(os.tmpdir(), "roswaal-browse-"));
		const bytes = buildPlace(
			[
				service("ServerScriptService", [script("Script", "Main", "print('main')")]),
				service("Workspace", [folder("Door", [script("Script", "Open", "open()")], "Model")]),
			],
			"lz4",
		);
		await writeFile(path.join(root, "Game.rbxl"), bytes);
		const plan = planImport(surveyPlace(readRbx(bytes)), {
			scope: "all",
			dedupe: true,
			outDir: "src",
			placeFile: "Game.rbxl",
			name: "Game",
		});
		await writePlaceImport(root, plan.files, "Game.rbxl");
		const session = new ApiSession({});
		await session.openAt(root);
		return session;
	}

	type Tree = {
		file: string;
		stamp: string;
		outline: { nodes: [number, string, number, number][] };
		scripts: Record<number, string>;
	};

	it("answer with the outline and which file writes each script", async () => {
		const session = await openImported();
		expect(((await session.handle("GET", "/tree")) as { place: string }).place).toBe("Game.rbxl");
		const tree = (await session.handle("GET", "/place")) as Tree;
		expect(tree.file).toBe("Game.rbxl");
		const at = (name: string) => tree.outline.nodes.findIndex(([, n]) => n === name);
		expect(tree.scripts[at("Main")]).toBe("src/ServerScriptService/Main.server.luau");
		expect(tree.scripts[at("Open")]).toMatch(/^place\/.*Open\.server\.luau$/);

		const info = (await session.handle("GET", "/place/instance", {
			query: { stamp: tree.stamp, index: String(at("Door")) },
		})) as { className: string; path: string[] };
		expect(info).toMatchObject({ className: "Model", path: ["Workspace", "Door"] });
	});

	it("refuse an instance by the stamp of a place that has since changed", async () => {
		const session = await openImported();
		const tree = (await session.handle("GET", "/place")) as Tree;
		await writeFile(path.join(root, "Game.rbxl"), buildPlace([service("Workspace")], "none"));
		await expect(
			session.handle("GET", "/place/instance", { query: { stamp: tree.stamp, index: "0" } }),
		).rejects.toMatchObject({ status: 409 });
		const again = (await session.handle("GET", "/place")) as Tree;
		expect(again.stamp).not.toBe(tree.stamp);
		expect(again.outline.nodes.map(([, n]) => n)).toEqual(["Workspace"]);
	});

	it("leave the outline out for an asker that holds this version, and send it once the file changes", async () => {
		const session = await openImported();
		const tree = (await session.handle("GET", "/place")) as Tree;
		const same = (await session.handle("GET", "/place", {
			query: { known: tree.stamp },
		})) as Partial<Tree> & { unchanged?: boolean };
		expect(same.unchanged).toBe(true);
		expect(same.outline).toBeUndefined();
		expect(same.stamp).toBe(tree.stamp);
		expect(same.scripts).toEqual(tree.scripts);
		// Another version than the one held: the whole place again.
		const other = (await session.handle("GET", "/place", {
			query: { known: "not this one" },
		})) as Tree & { unchanged?: boolean };
		expect(other.unchanged).toBeUndefined();
		expect(other.outline.nodes.length).toBe(tree.outline.nodes.length);
		await writeFile(path.join(root, "Game.rbxl"), buildPlace([service("Workspace")], "none"));
		const changed = (await session.handle("GET", "/place", {
			query: { known: tree.stamp },
		})) as Tree & { unchanged?: boolean };
		expect(changed.unchanged).toBeUndefined();
		expect(changed.outline.nodes.map(([, n]) => n)).toEqual(["Workspace"]);
	});

	it("leave the outline out for an asker that holds it, after a change that left it as it was", async () => {
		root = await mkdtemp(path.join(os.tmpdir(), "roswaal-browse-"));
		await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
		await writeFile(path.join(root, "place.rbxl"), writeBinaryPlace(richPlace()));
		const session = new ApiSession({ checkPlaceEdits: false });
		await session.openAt(root);
		type Held = Tree & { sameOutline?: boolean; unchanged?: boolean };
		const ask = (known: string, held = true) =>
			session.handle("GET", "/place", {
				query: { known, ...(held ? { outline: "held" } : {}) },
			}) as Promise<Partial<Held> & { stamp: string }>;
		const first = (await session.handle("GET", "/place")) as Tree;
		const at = (tree: Tree, name: string) => tree.outline.nodes.findIndex(([, n]) => n === name);
		const post = (route: string, stamp: string, body: object) =>
			session.handle("POST", route, { body: { stamp, ...body } }) as Promise<{ stamp: string }>;

		// A value set: another version, the same instances under the same names.
		const set = await post("/place/property", first.stamp, {
			index: at(first, "Hull"),
			property: "Transparency",
			value: 0.5,
		});
		const same = await ask(first.stamp);
		expect(same.stamp).toBe(set.stamp);
		expect(same.sameOutline).toBe(true);
		expect(same.outline).toBeUndefined();
		expect(same.unchanged).toBeUndefined();
		expect(same.scripts).toEqual(first.scripts);
		expect((same as { unsaved?: boolean }).unsaved).toBe(true);
		// One that does not say it holds the outline is sent it, as before.
		const whole = await ask(first.stamp, false);
		expect(whole.sameOutline).toBeUndefined();
		expect(whole.outline).toEqual(first.outline);
		// Parts moved together, and a tag: the same again, from either version held.
		const moved = await post("/place/instance", set.stamp, {
			kind: "transform",
			index: at(first, "Hull"),
			items: [at(first, "Hull"), at(first, "Wheel")],
			by: { position: [1, 2, 3], rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
		});
		const tagged = await post("/place/tag", moved.stamp, { index: at(first, "Hull"), tag: "Lit" });
		for (const known of [first.stamp, set.stamp, moved.stamp]) {
			const got = await ask(known);
			expect(got.stamp).toBe(tagged.stamp);
			expect(got.sameOutline, known).toBe(true);
			expect(got.outline).toBeUndefined();
		}
		// The version itself is still said to be unchanged.
		expect((await ask(tagged.stamp)).unchanged).toBe(true);

		// A rename, and an instance added: the outline is another, and is sent.
		const renamed = await post("/place/property", tagged.stamp, {
			index: at(first, "Hull"),
			property: "Name",
			value: "Keel",
		});
		const afterRename = await ask(tagged.stamp);
		expect(afterRename.stamp).toBe(renamed.stamp);
		expect(afterRename.sameOutline).toBeUndefined();
		expect(afterRename.outline?.nodes.some(([, n]) => n === "Keel")).toBe(true);
		const now = afterRename as Tree;
		const added = await post("/place/instance", renamed.stamp, {
			kind: "add",
			index: at(now, "Shapes"),
			className: "Part",
			name: "Spar",
		});
		const afterAdd = await ask(renamed.stamp);
		expect(afterAdd.stamp).toBe(added.stamp);
		expect(afterAdd.sameOutline).toBeUndefined();
		expect(afterAdd.outline?.nodes.length).toBe(now.outline.nodes.length + 1);
		// Undone: the outline is the renamed version's again, by what it holds.
		const undone = await post("/place/instance", added.stamp, {
			kind: "delete",
			index: at(afterAdd as Tree, "Spar"),
		});
		const back = await ask(renamed.stamp);
		expect(back.stamp).toBe(undone.stamp);
		expect(back.sameOutline).toBe(true);
		// A version never held is sent the outline.
		expect((await ask("place.rbxl:never")).outline).toBeDefined();
		const set5 = async (stamp: string, property: string, value: (i: number) => unknown) => {
			let last = stamp;
			for (let i = 0; i < 5; i++)
				last = (
					await post("/place/property", last, {
						index: at(now, "Keel"),
						property,
						value: value(i),
					})
				).stamp;
			return last;
		};
		// Many versions with one outline hold it once, so an old one still knows it:
		// another window that looks along is not sent it anew after a few edits.
		const valued = await set5(undone.stamp, "Transparency", (i) => i / 10);
		expect((await ask(undone.stamp)).sameOutline).toBe(true);
		// Of outlines that differ few are held: one from too long ago is sent it.
		await set5(valued, "Name", (i) => `Keel ${i}`);
		expect((await ask(undone.stamp)).outline).toBeDefined();
	});

	it("find the services the Luau reaches again when a file or the place changes, not otherwise", async () => {
		const session = await openImported();
		const services = async () =>
			((await session.handle("GET", "/place/services")) as { used: string[] }).used;
		const file = path.join(root, "src", "Uses.server.luau");
		await writeFile(file, 'local L = game:GetService("Lighting")\n');
		expect(await services()).toContain("Lighting");
		// Asked again with nothing changed: the same answer.
		expect(await services()).toContain("Lighting");
		await writeFile(file, 'local T = game:GetService("TweenService")\n');
		const now = await services();
		expect(now).toContain("TweenService");
		expect(now).not.toContain("Lighting");
		// A script in the place reaching a service, once the place is that version.
		await writeFile(
			path.join(root, "Game.rbxl"),
			buildPlace(
				[
					service("ServerScriptService", [
						script("Script", "Main", 'local H = game:GetService("HttpService")'),
					]),
				],
				"none",
			),
		);
		expect(await services()).toContain("HttpService");
	});

	it("say when there is no place", async () => {
		root = await mkdtemp(path.join(os.tmpdir(), "roswaal-browse-"));
		await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
		const session = new ApiSession({});
		await session.openAt(root);
		expect(await session.handle("GET", "/place")).toEqual({ file: null });
	});
});

describe("A mesh in Properties", () => {
	it("keeps the mesh's own properties under Mesh, after Appearance", () => {
		const doc = readRbx(
			new Uint8Array(
				readFileSync(path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl")),
			),
		);
		const { order } = outlinePlace(doc);
		const at = order.findIndex((inst) => inst.className === "MeshPart");
		const info = describeInstance(order[at], at, () => undefined);
		const groups = groupProperties(info.properties);
		const names = groups.map(([category]) => category);
		expect(names.indexOf("Mesh")).toBe(names.indexOf("Appearance") + 1);
		const mesh = groups.find(([category]) => category === "Mesh")?.[1].map((p) => p.name) ?? [];
		expect(mesh).toEqual(
			expect.arrayContaining(["MeshId", "TextureID", "RenderFidelity", "DoubleSided"]),
		);
		expect(mesh).not.toContain("Color");
	});

	it("keeps a recent Studio's MeshContent and TextureContent under Mesh too", () => {
		const doc = readRbx(
			new Uint8Array(
				readFileSync(path.join(import.meta.dirname, "..", "examples", "m103", "place.rbxl")),
			),
		);
		const { order } = outlinePlace(doc);
		const at = order.findIndex((inst) => inst.className === "MeshPart");
		const part = order[at];
		// As a recent Studio saves one: a Content each, and no MeshId or TextureID beside.
		part.props.delete("MeshId");
		part.props.delete("TextureID");
		part.props.set("MeshContent", {
			type: "Content",
			value: { source: 1, uri: "rbxassetid://3206642042" },
		} as never);
		part.props.set("TextureContent", { type: "Content", value: { source: 0 } } as never);
		const groups = groupProperties(describeInstance(part, at, () => undefined).properties);
		const mesh = groups.find(([category]) => category === "Mesh")?.[1].map((p) => p.name) ?? [];
		expect(mesh).toEqual(expect.arrayContaining(["MeshContent", "TextureContent"]));
	});

	it("knows an asset id when it sees one", () => {
		expect(assetIdOf("rbxassetid://83335352151146")).toBe("83335352151146");
		expect(assetIdOf("http://www.roblox.com/asset/?id=1234")).toBe("1234");
		expect(assetIdOf("rbxasset://textures/face.png")).toBeUndefined();
		expect(assetIdOf("")).toBeUndefined();
	});
});

describe("a place's fingerprint", () => {
	it("is of its bytes alone, wherever they lie in memory", () => {
		const bytes = Uint8Array.from({ length: 4099 }, (_, i) => (i * 131) % 256);
		// As every version before gave it: stamps are kept across them.
		expect(fingerprint(bytes)).toBe("35v-nm8amu-ib2e04");
		for (const at of [1, 2, 3, 4]) {
			const held = new Uint8Array(bytes.length + at);
			held.set(bytes, at);
			expect(fingerprint(held.subarray(at))).toBe(fingerprint(bytes));
		}
		const other = bytes.slice();
		other[4098] ^= 1;
		expect(fingerprint(other)).not.toBe(fingerprint(bytes));
		expect(fingerprint(new Uint8Array())).toBe("0-ztntfp-9zloz");
	});
});
