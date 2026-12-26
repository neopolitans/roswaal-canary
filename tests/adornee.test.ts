/**
 * Adornments in Properties and the 3D view: each class added in Roswaal shows
 * its whole list of properties with Studio's defaults, Adornee among them; an
 * Adornee not set adorns the parent where the parent can be adorned, which
 * Properties shows as "Auto: Parent" and the file never holds; and a
 * reference is picked in the place only among what it may point at, each
 * change one step to undo.
 */

import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
	aClass,
	cancelRefPick,
	offerRefPick,
	refAccepts,
	refPicking,
	startRefPick,
} from "../src/app/refPick.js";
import { AUTO_ADORNEE_CLASSES, autoAdornee } from "../src/core/rbx/adornee.js";
import { blankPlace } from "../src/core/rbx/blankPlace.js";
import {
	describeInstance,
	outlinePlace,
	type PlaceInstanceInfo,
	propertyEdit,
} from "../src/core/rbx/browse.js";
import type { Prop, RbxDocument, RbxInstance } from "../src/core/rbx/dom.js";
import { storedValue } from "../src/core/rbx/edit.js";
import { RbxError, readRbx } from "../src/core/rbx/index.js";
import { changeInstances } from "../src/core/rbx/instances.js";
import { writeBinaryPlace } from "../src/core/rbx/serialize.js";
import { classChain } from "../src/core/roblox.js";
import { ENGINE } from "../src/core/robloxEngine.js";
import { sceneAdornments } from "../src/extensions/placeEditor/core/adornments.js";
import { SCENE_STRIDE } from "../src/extensions/placeEditor/core/scene.js";
import { ApiSession } from "../src/server/routes.js";

const utf8 = new TextEncoder();
const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** The classes rc.26 draws, ForceField with them. */
const CLASSES = [...AUTO_ADORNEE_CLASSES, "ForceField"];

function made(
	className: string,
	name: string,
	parent: RbxInstance,
	doc: RbxDocument,
	props: [string, Prop][] = [],
): RbxInstance {
	const inst: RbxInstance = {
		className,
		name,
		parent,
		children: [],
		service: false,
		props: new Map<string, Prop>([
			["Name", { type: "String", value: utf8.encode(name) }],
			...props,
		]),
	};
	parent.children.push(inst);
	doc.instances.push(inst);
	return inst;
}

const partProps = (at: number[], size: number[]): [string, Prop][] => [
	["CFrame", { type: "CFrame", value: { position: at, rotation: IDENTITY } }],
	["size", { type: "Vector3", value: size }],
	["Transparency", { type: "Float32", value: 0 }],
];

/**
 * A place as Roswaal writes one: in Workspace a part Target at x 10, a part
 * Other, a Model Ship holding a part Hull, a Folder Bin; in ReplicatedStorage
 * a part Stored.
 */
function place(): { doc: RbxDocument; bytes: Uint8Array } {
	const doc = blankPlace();
	const ws = doc.roots.find((r) => r.className === "Workspace")!;
	made("Part", "Target", ws, doc, partProps([10, 2, 0], [4, 2, 6]));
	made("Part", "Other", ws, doc, partProps([-10, 2, 0], [2, 2, 2]));
	const ship = made("Model", "Ship", ws, doc);
	made("Part", "Hull", ship, doc, partProps([0, 20, 0], [8, 2, 4]));
	made("Folder", "Bin", ws, doc);
	let storage = doc.roots.find((r) => r.className === "ReplicatedStorage");
	if (!storage) {
		storage = {
			className: "ReplicatedStorage",
			name: "ReplicatedStorage",
			parent: null,
			children: [],
			service: true,
			props: new Map(),
		};
		doc.roots.push(storage);
		doc.instances.push(storage);
	}
	made("Part", "Stored", storage, doc, partProps([0, 0, 0], [2, 2, 2]));
	const bytes = writeBinaryPlace(doc);
	return { doc: readRbx(bytes), bytes };
}

const named = (doc: RbxDocument, name: string) => doc.instances.find((i) => i.name === name)!;

/** `className` added under `parent` as DataModel's Add Instance… adds it. */
function added(className: string, parent = "Target", base = place().bytes) {
	const out = changeInstances(base, {
		kind: "add",
		parent: named(readRbx(base), parent).ref!,
		className,
		name: `New${className}`,
	});
	const doc = readRbx(out.bytes);
	const { order } = outlinePlace(doc);
	const inst = named(doc, `New${className}`);
	const info = describeInstance(inst, order.indexOf(inst), (i) => order.indexOf(i), doc);
	return { bytes: out.bytes, doc, inst, info, order };
}

/** The properties the engine lists between the class and Instance, as Studio's Properties shows them. */
function engineProperties(className: string): string[] {
	const out: string[] = [];
	for (const name of classChain(className)) {
		if (name === "Instance") break;
		for (const p of ENGINE.classes[name]?.properties ?? [])
			if (!p.deprecated && !out.includes(p.name)) out.push(p.name);
	}
	return out;
}

const shownNames = (info: PlaceInstanceInfo) =>
	new Set(info.properties.map((p) => p.member ?? p.name));

describe("an adornment added in Roswaal", () => {
	it.each(CLASSES)("%s shows every property its class has, with Studio's defaults", (className) => {
		const { info, inst } = added(className);
		const shown = shownNames(info);
		for (const name of engineProperties(className)) expect(shown, name).toContain(name);
		// Nothing of a 2D GUI's: GuiBase3d is no GuiBase2d.
		for (const name of ["AutoLocalize", "RootLocalizationTable", "SelectionBehaviorUp"])
			expect(inst.props.has(name), name).toBe(false);
		// Each of the class's own is edited here, as in Studio's Properties.
		const own = new Set(engineProperties(className));
		for (const p of info.properties)
			if (own.has(p.member ?? p.name)) expect(p.edit, `${className}.${p.name}`).toBeDefined();
	});

	it("starts with Studio's values for a fresh one", () => {
		const value = (className: string, name: string) => added(className).inst.props.get(name);
		expect(value("SelectionBox", "LineThickness")?.value).toBeCloseTo(0.15, 6);
		expect(value("SelectionBox", "SurfaceTransparency")?.value).toBe(1);
		expect(
			(value("SelectionBox", "Color3")?.value as number[]).map((c) => Math.round(c * 255)),
		).toEqual([13, 105, 172]);
		expect(value("SelectionBox", "Adornee")).toEqual({ type: "Ref", value: null });
		expect(value("BoxHandleAdornment", "ZIndex")?.value).toBe(-1);
		expect(value("ConeHandleAdornment", "Height")?.value).toBe(2);
		expect(value("CylinderHandleAdornment", "Angle")?.value).toBe(360);
		expect(value("LineHandleAdornment", "Length")?.value).toBe(5);
		expect(value("Handles", "Faces")).toEqual({ type: "Faces", value: 63 });
		expect(value("ArcHandles", "Axes")).toEqual({ type: "Axes", value: 7 });
		expect(value("ForceField", "Visible")).toEqual({ type: "Bool", value: true });
	});

	it("is shown whole where the file holds only its name, as a place Roswaal wrote", () => {
		const { doc, bytes } = place();
		for (const className of CLASSES) made(className, `Bare${className}`, named(doc, "Target"), doc);
		const read = readRbx(writeBinaryPlace(doc));
		expect(bytes.length).toBeGreaterThan(0);
		const { order } = outlinePlace(read);
		for (const className of CLASSES) {
			const inst = named(read, `Bare${className}`);
			const info = describeInstance(inst, order.indexOf(inst), (i) => order.indexOf(i), read);
			const shown = shownNames(info);
			for (const name of engineProperties(className))
				expect(shown, `${className}.${name}`).toContain(name);
		}
	});

	it("offers Adornee as a reference of its class, and Faces and Axes as toggles", () => {
		expect(
			added("SelectionSphere").info.properties.find((p) => p.name === "Adornee")?.edit,
		).toMatchObject({
			kind: "ref",
			refClass: "PVInstance",
		});
		expect(added("Handles").info.properties.find((p) => p.name === "Adornee")?.edit).toMatchObject({
			kind: "ref",
			refClass: "BasePart",
		});
		expect(
			added("SelectionBox").info.properties.find((p) => p.name === "Adornee")?.edit,
		).toMatchObject({
			kind: "ref",
			refClass: "Instance",
		});
		const faces = added("Handles").info.properties.find((p) => p.name === "Faces")?.edit;
		expect(faces).toMatchObject({
			kind: "flags",
			value: 63,
			fields: ["Right", "Top", "Back", "Left", "Bottom", "Front"],
		});
		expect(added("ArcHandles").info.properties.find((p) => p.name === "Axes")?.edit).toMatchObject({
			kind: "flags",
			value: 7,
			fields: ["X", "Y", "Z"],
		});
		const { inst } = added("Handles");
		expect(storedValue(faces!, inst.props.get("Faces")!, 5)).toBe(5);
		expect(() => storedValue(faces!, inst.props.get("Faces")!, 64)).toThrow(RbxError);
	});
});

/** Rows of a list, each its 15 numbers. */
function rows(list: number[] | undefined): number[][] {
	const out: number[][] = [];
	for (let i = 0; list && i + SCENE_STRIDE <= list.length; i += SCENE_STRIDE)
		out.push(list.slice(i, i + SCENE_STRIDE));
	return out;
}

const workspaceOf = (doc: RbxDocument) => doc.roots.find((r) => r.className === "Workspace");

describe("an Adornee not set", () => {
	it("adorns the parent part: a SelectionBox's bars round it", () => {
		const { doc } = added("SelectionBox");
		const bars = rows(sceneAdornments(workspaceOf(doc))?.depth.block);
		expect(bars).toHaveLength(12);
		// Round Target, at x 10, 4 by 2 by 6.
		for (const r of bars) expect(Math.abs(r[9] - 10)).toBeLessThanOrEqual(2 + 0.15 + 1e-6);
	});

	it("adorns a parent Model for a class that takes one, and never for one that takes a part", () => {
		expect(
			rows(sceneAdornments(workspaceOf(added("SelectionBox", "Ship").doc))?.depth.block),
		).toHaveLength(12);
		expect(sceneAdornments(workspaceOf(added("SurfaceSelection", "Ship").doc))).toBeUndefined();
		expect(
			sceneAdornments(workspaceOf(added("SurfaceSelection", "Target").doc))?.depth.block,
		).toHaveLength(SCENE_STRIDE);
	});

	it("adorns nothing under what cannot be adorned, or out of Workspace", () => {
		for (const parent of ["Bin", "Workspace"]) {
			const { doc, inst } = added("SelectionBox", parent);
			expect(autoAdornee(inst), parent).toBeUndefined();
			expect(sceneAdornments(workspaceOf(doc)), parent).toBeUndefined();
		}
		// Stored's parent is a part, so it is adorned: just not drawn, out of Workspace.
		expect(autoAdornee(added("SelectionBox", "Stored").inst)?.name).toBe("Stored");
	});

	it("is shown in Properties as the parent, and written nowhere", () => {
		const { info, inst } = added("BoxHandleAdornment");
		const adornee = info.properties.find((p) => p.name === "Adornee");
		expect(adornee).toMatchObject({ auto: "Target" });
		expect(adornee?.ref).toBeUndefined();
		expect(inst.props.get("Adornee")?.value).toBeNull();
		// Not for a parent it cannot adorn, nor a class with no auto.
		expect(
			added("SelectionBox", "Bin").info.properties.find((p) => p.name === "Adornee")?.auto,
		).toBeUndefined();
		expect(
			added("Highlight").info.properties.find((p) => p.name === "Adornee")?.auto,
		).toBeUndefined();
	});

	it("is replaced by one set, whatever it points at", () => {
		const { inst, doc } = added("SelectionBox");
		inst.props.set("Adornee", { type: "Ref", value: named(doc, "Other") });
		expect(autoAdornee(inst)).toBeUndefined();
		const bars = rows(sceneAdornments(workspaceOf(doc))?.depth.block);
		expect(bars).toHaveLength(12);
		for (const r of bars) expect(r[9]).toBeLessThan(-8);
		// Set to what draws nothing, nothing is drawn: not the parent.
		inst.props.set("Adornee", { type: "Ref", value: named(doc, "Bin") });
		expect(sceneAdornments(workspaceOf(doc))).toBeUndefined();
	});
});

describe("a reference picked in the place", () => {
	const outline = () => {
		const { doc } = added("SelectionSphere");
		return { doc, ...outlinePlace(doc) };
	};

	it("is offered only what its class takes", () => {
		const { outline: o, order } = outline();
		const at = (name: string) => order.findIndex((i) => i.name === name);
		const pv = refAccepts(o, { refClass: "PVInstance" });
		expect(pv(at("Target"))).toBe(true);
		expect(pv(at("Ship"))).toBe(true);
		expect(pv(at("Bin"))).toBe(false);
		const part = refAccepts(o, { refClass: "BasePart" });
		expect(part(at("Ship"))).toBe(false);
		expect(part(at("Hull"))).toBe(true);
		expect(refAccepts(o, { refClass: "Instance" })(at("Bin"))).toBe(true);
		expect(aClass("PVInstance")).toBe("a PVInstance");
		expect(aClass("Instance")).toBe("an Instance");
	});

	it("offers a Model's PrimaryPart only the parts inside it", () => {
		const { doc, outline: o, order } = outline();
		const ship = named(doc, "Ship");
		const edit = propertyEdit(ship, "PrimaryPart")!;
		expect(edit).toMatchObject({ kind: "ref", refClass: "BasePart", refWithin: true });
		const at = (name: string) => order.findIndex((i) => i.name === name);
		const takes = refAccepts(o, edit, at("Ship"));
		expect(takes(at("Hull"))).toBe(true);
		expect(takes(at("Target"))).toBe(false);
		const prop = ship.props.get("PrimaryPart") ?? { type: "Ref" as const, value: null };
		expect(storedValue(edit, prop, at("Hull"), (i) => order[i], ship)).toBe(named(doc, "Hull"));
		expect(() => storedValue(edit, prop, at("Target"), (i) => order[i], ship)).toThrow(
			/Ship's own/,
		);
	});

	it("takes the first tap that fits, refusing the rest until then, and ends", () => {
		const { outline: o, order } = outline();
		const at = (name: string) => order.findIndex((i) => i.name === name);
		const chosen: number[] = [];
		expect(offerRefPick([at("Target")])).toBe(false);
		const choose = (i: number) => chosen.push(i);
		startRefPick({
			what: "Adornee",
			owner: "NewSelectionSphere",
			wants: "a PVInstance",
			accepts: refAccepts(o, { refClass: "PVInstance" }),
			choose,
		});
		// A tap on a Folder: refused, and still picking.
		expect(offerRefPick([at("Bin")])).toBe(true);
		expect(refPicking()?.refused).toMatch(/Not a PVInstance/);
		expect(offerRefPick([])).toBe(true);
		expect(refPicking()?.refused).toMatch(/Nothing there/);
		expect(chosen).toEqual([]);
		// A part in the view: what the click would pick (a Model it is in) comes first.
		expect(offerRefPick([at("Bin"), at("Ship"), at("Hull")])).toBe(true);
		expect(chosen).toEqual([at("Ship")]);
		expect(refPicking()).toBeNull();
		// Cancelled by another's choose, it goes on; by its own, it ends.
		startRefPick({ what: "Adornee", owner: "X", wants: "a part", accepts: () => true, choose });
		cancelRefPick(() => undefined);
		expect(refPicking()).not.toBeNull();
		cancelRefPick(choose);
		expect(refPicking()).toBeNull();
	});
});

describe("Adornee set in Properties", () => {
	let root = "";
	afterEach(async () => {
		if (root) await rm(root, { recursive: true, force: true });
		root = "";
	});

	it("is one step to undo, which brings the auto parent back; clearing it does too", async () => {
		const { bytes } = added("SelectionBox");
		root = await mkdtemp(path.join(os.tmpdir(), "roswaal-adornee-"));
		await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
		await writeFile(path.join(root, "place.rbxl"), bytes);
		await mkdir(path.join(root, ".roswaal"), { recursive: true });
		const session = new ApiSession({});
		await session.openAt(root);
		type Tree = { stamp: string; outline: { nodes: [number, string, number, number][] } };
		type Written = { stamp: string; instance: PlaceInstanceInfo; undo?: Record<string, unknown> };
		const tree = (await session.handle("GET", "/place")) as Tree;
		const at = (name: string) => tree.outline.nodes.findIndex(([, n]) => n === name);
		const post = (body: object) =>
			session.handle("POST", "/place/property", { body }) as Promise<Written>;
		const adornee = (w: Written) => w.instance.properties.find((p) => p.name === "Adornee");
		const index = at("NewSelectionBox");

		const set = await post({ stamp: tree.stamp, index, property: "Adornee", value: at("Other") });
		expect(adornee(set)).toMatchObject({ value: "Other", ref: at("Other") });
		expect(adornee(set)?.auto).toBeUndefined();
		expect(set.undo).toBeDefined();

		const undone = await post({ stamp: set.stamp, index, ...set.undo });
		expect(adornee(undone)?.auto).toBe("Target");
		expect(adornee(undone)?.ref).toBeUndefined();

		const again = await post({
			stamp: undone.stamp,
			index,
			property: "Adornee",
			value: at("Ship"),
		});
		const cleared = await post({ stamp: again.stamp, index, property: "Adornee", value: null });
		expect(adornee(cleared)?.auto).toBe("Target");
	});
});
