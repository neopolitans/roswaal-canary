/**
 * Several instances picked: Properties shows what they share, by name and
 * kind of value, mixed where the values differ, and a value set there is set
 * on every one as one step to undo. Picking several in DataModel and the
 * 3D view with Studio's keys, and in DataModel, for a finger, Add to selection.
 */

import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";
import { type PlaceStep, sendGroup } from "../src/app/placeHistory.js";
import {
	type ManyAnswer,
	type ManyWrite,
	MIXED,
	manyFields,
	manyHeading,
	nothingShared,
	ownValue,
	readInTurn,
	setOnEvery,
	sharedGroups,
	sharedRows,
	writeMany,
	writesFor,
} from "../src/app/placeMany.js";
import { clickMode, clickRow, type RowSelection } from "../src/app/placeSelection.js";
import type { PlaceInstanceInfo, PlaceProperty } from "../src/core/rbx/browse.js";
import { FLOW_ATTRIBUTE } from "../src/core/rbx/flowMark.js";
import { ROSWAAL_CLASS_ATTRIBUTE, ROSWAAL_TAG } from "../src/core/rbx/roswaalObjects.js";
import { clickAdds, clickReach } from "../src/extensions/placeEditor/app/viewport/tools.js";
import { ApiSession } from "../src/server/routes.js";
import { buildPlace, service } from "./rbxfixture.js";

const source = (file: string) =>
	readFileSync(new URL(file, import.meta.url), "utf8").replace(/\r\n/g, "\n");

const bool = (name: string, value: boolean, category = "State"): PlaceProperty => ({
	name,
	type: "Bool",
	value: String(value),
	category,
	edit: { stored: name, kind: "bool", value },
});
const num = (name: string, value: number, category = "Effect"): PlaceProperty => ({
	name,
	type: "Float32",
	value: String(value),
	category,
	edit: { stored: name, kind: "number", value },
});
const nameRow = (name: string): PlaceProperty => ({
	name: "Name",
	type: "String",
	value: name,
	category: "Data",
	edit: { stored: "Name", kind: "string", value: name },
});
const info = (
	index: number,
	className: string,
	properties: PlaceProperty[],
): PlaceInstanceInfo => ({
	index,
	className,
	name: `${className}${index}`,
	path: ["Lighting", `${className}${index}`],
	properties: [nameRow(`${className}${index}`), ...properties],
});
/** A Roswaal object as the host describes it: a tagged Folder with its class and settings as attributes. */
const roswaal = (
	index: number,
	className: string,
	attributes: PlaceProperty[],
): PlaceInstanceInfo =>
	info(index, "Folder", [
		{ name: ROSWAAL_TAG, type: "Tag", value: "", category: "Tags" },
		{
			name: ROSWAAL_CLASS_ATTRIBUTE,
			type: "string",
			value: className,
			category: "Attributes",
			edit: { stored: ROSWAAL_CLASS_ATTRIBUTE, kind: "string", value: className, attribute: true },
		},
		...attributes.map((a) => ({
			...a,
			category: "Attributes",
			edit: a.edit && { ...a.edit, attribute: true as const },
		})),
	]);

describe("what several picked share", () => {
	const bloom = info(1, "BloomEffect", [
		bool("Enabled", true),
		num("Intensity", 1),
		num("Size", 24),
	]);
	const colour = info(2, "ColorCorrectionEffect", [
		bool("Enabled", false),
		num("Brightness", 0),
		// The same name, another kind of value: not shared.
		{
			name: "Size",
			type: "Vector3",
			value: "1, 1, 1",
			category: "Effect",
			edit: { stored: "Size", kind: "vector", value: [1, 1, 1], fields: ["X", "Y", "Z"] },
		},
	]);

	it("leaves out the recipe of a shape, which is no text to set", () => {
		const text = (name: string): PlaceProperty => ({
			...nameRow("{}"),
			name,
			category: "Attributes",
		});
		const rows = manyFields(info(4, "Model", [text(FLOW_ATTRIBUTE), text("Note")]), true);
		expect(rows.map((row) => row.name)).toEqual(["@Note"]);
	});

	it("is the rows every one has by name and kind, mixed where they differ, Name left out", () => {
		const rows = sharedRows([bloom, colour].map((i) => manyFields(i, true)));
		expect(rows.map((r) => r.name)).toEqual(["Enabled"]);
		expect(rows[0]).toMatchObject({ mixed: true, property: { value: MIXED } });
		expect(rows[0].property.edit?.kind).toBe("bool");
		// Two of one class: every row they both have, Name still out.
		const two = sharedRows(
			[
				bloom,
				info(3, "BloomEffect", [bool("Enabled", true), num("Intensity", 2), num("Size", 24)]),
			].map((i) => manyFields(i, true)),
		);
		expect(two.map((r) => [r.name, r.mixed])).toEqual([
			["Enabled", false],
			["Intensity", true],
			["Size", false],
		]);
		expect(two.find((r) => r.name === "Size")?.property.value).toBe("24");
	});

	it("meets a Roswaal object's setting with a property of the same name and kind", () => {
		const sketch = roswaal(4, "SketchbookEffect", [bool("Enabled", false)]);
		const each = [bloom, colour, sketch].map((i) => manyFields(i, true));
		const rows = sharedRows(each);
		expect(rows.map((r) => r.name)).toEqual(["Enabled"]);
		// The setting's attribute is not a row of its own beside it, nor RoswaalClass, nor the tag.
		expect(each[2].filter((f) => f.name === "Enabled")).toHaveLength(1);
		expect(each[2].some((f) => f.name.includes(ROSWAAL_CLASS_ATTRIBUTE))).toBe(false);
		// Written as each has it: a property, and a setting left of its type.
		expect(writesFor(rows[0], false)).toEqual([
			{ kind: "property", property: "Enabled", value: false },
			{ kind: "property", property: "Enabled", value: false },
			{ kind: "attribute", name: "Enabled", set: "boolean", value: false },
		]);
		// With Roswaal objects shown as Folders, its settings are attributes, and meet only attributes.
		expect(sharedRows([bloom, sketch].map((i) => manyFields(i, false)))).toEqual([]);
	});

	it("merges different Roswaal classes by name where the kinds match", () => {
		const sketch = roswaal(4, "SketchbookEffect", [bool("Enabled", true)]);
		const mist = roswaal(5, "MistEffect", [bool("Enabled", true)]);
		const rows = sharedRows([sketch, mist].map((i) => manyFields(i, true)));
		expect(rows.find((r) => r.name === "Enabled")).toMatchObject({ mixed: false });
		expect(rows.some((r) => r.name === "Name")).toBe(false);
	});

	it("leaves a reference read-only, and Faces that differ", () => {
		const ref = (to: string, at: number): PlaceProperty => ({
			name: "Adornee",
			type: "Ref",
			value: to,
			category: "Data",
			ref: at,
			edit: { stored: "Adornee", kind: "ref", value: to, refClass: "PVInstance" },
		});
		const faces = (bits: number): PlaceProperty => ({
			name: "Faces",
			type: "Faces",
			value: String(bits),
			category: "Data",
			edit: { stored: "Faces", kind: "flags", value: bits, fields: ["Right", "Top"] },
		});
		const a = info(1, "SelectionBox", [ref("Hull", 7), faces(1)]);
		const b = info(2, "SelectionBox", [ref("Mast", 8), faces(3)]);
		const rows = sharedRows([a, b].map((i) => manyFields(i, true)));
		expect(rows.find((r) => r.name === "Adornee")).toMatchObject({ mixed: true });
		expect(rows.find((r) => r.name === "Adornee")?.property.edit).toBeUndefined();
		expect(rows.find((r) => r.name === "Adornee")?.property.ref).toBeUndefined();
		expect(rows.find((r) => r.name === "Faces")?.property.edit).toBeUndefined();
		// The same Faces on both: set on both.
		const same = sharedRows(
			[a, info(2, "SelectionBox", [faces(1)])].map((i) => manyFields(i, true)),
		);
		expect(same.find((r) => r.name === "Faces")?.property.edit?.kind).toBe("flags");
	});

	it("keeps each one's own components where the field showed they differ", () => {
		const v = (x: number, y: number): PlaceProperty => ({
			name: "Offset",
			type: "Vector3",
			value: `${x}, ${y}, 0`,
			category: "Data",
			edit: { stored: "Offset", kind: "vector", value: [x, y, 0], fields: ["X", "Y", "Z"] },
		});
		const rows = sharedRows(
			[info(1, "Attachment", [v(1, 5)]), info(2, "Attachment", [v(2, 5)])].map((i) =>
				manyFields(i, true),
			),
		);
		const row = rows.find((r) => r.name === "Offset")!;
		expect(row.mixedParts).toEqual([true, false, false]);
		// Y typed, X left as each has it.
		expect(writesFor(row, [null, 9, 0])).toEqual([
			{ kind: "property", property: "Offset", value: [1, 9, 0] },
			{ kind: "property", property: "Offset", value: [2, 9, 0] },
		]);
		// A CFrame's orientation keeps each one's own position.
		const cf = { position: [4, 5, 6], orientation: [0, 0, 0] };
		expect(
			ownValue(
				{ position: [0, 0, 0], orientation: [null, 90, null] },
				{ stored: "CFrame", kind: "cframe", value: cf },
			),
		).toEqual({ position: [4, 5, 6], orientation: [0, 90, 0] });
	});

	it("reads a CFrame's Position and Orientation rows apart", () => {
		const frame = (orientation: number[]): PlaceProperty[] =>
			(["Position", "Orientation"] as const).map((part) => ({
				name: `CFrame ${part}`,
				member: "CFrame",
				group: "CFrame",
				sub: part,
				type: "CFrame",
				category: "Transform",
				value: part === "Position" ? "0, 5, 0" : orientation.join(", "),
				edit: { stored: "CFrame", kind: "cframe", value: { position: [0, 5, 0], orientation } },
			}));
		const rows = sharedRows(
			[info(1, "Part", frame([0, 0, 0])), info(2, "Part", frame([0, 90, 0]))].map((i) =>
				manyFields(i, true),
			),
		);
		expect(rows.map((r) => [r.name, r.mixed, r.mixedParts])).toEqual([
			["CFrame Position", false, undefined],
			["CFrame Orientation", true, [false, true, false]],
		]);
	});

	it("is headed by how many, and their class where they are of one", () => {
		expect(manyHeading(["BloomEffect", "BloomEffect", "BloomEffect"])).toBe("3 BloomEffects");
		expect(manyHeading(["BloomEffect", "SketchbookEffect"])).toBe("2 instances");
		expect(manyHeading(["Glass", "Glass"])).toBe("2 Glasses");
	});

	it("groups under Studio's headings", () => {
		const rows = sharedRows(
			[
				bloom,
				info(3, "BloomEffect", [bool("Enabled", true), num("Intensity", 2), num("Size", 24)]),
			].map((i) => manyFields(i, true)),
		);
		expect(sharedGroups(rows).map(([c, list]) => [c, list.length])).toEqual([
			["Effect", 2],
			["State", 1],
		]);
	});
});

describe("a value set on several", () => {
	const row = sharedRows(
		[
			info(1, "BloomEffect", [bool("Enabled", true)]),
			info(2, "BlurEffect", [bool("Enabled", true)]),
		].map((i) => manyFields(i, true)),
	)[0];

	it("asks first, as Enable Place Editing does, and writes nothing when that is declined", async () => {
		const written: ManyWrite[][] = [];
		const asked: string[] = [];
		const no = await setOnEvery(row, false, {
			begin: async () => {
				asked.push("begin");
				return false;
			},
			write: async (writes) => {
				written.push(writes);
			},
		});
		expect(no).toBe(false);
		expect(asked).toEqual(["begin"]);
		expect(written).toEqual([]);
		const yes = await setOnEvery(row, false, {
			begin: async () => true,
			write: async (writes) => {
				written.push(writes);
			},
		});
		expect(yes).toBe(true);
		expect(written).toEqual([
			[
				{ kind: "property", property: "Enabled", value: false },
				{ kind: "property", property: "Enabled", value: false },
			],
		]);
	});

	it("is read-only in Properties with editing off, and asks through the place's own confirm", () => {
		const app = source("../src/app/App.tsx");
		const tag = app.slice(
			app.indexOf("<PlaceManyProperties"),
			app.indexOf("/>", app.indexOf("<PlaceManyProperties")),
		);
		expect(tag).toMatch(/editable=\{prefs\.modifyDataModel\}/);
		expect(tag).toMatch(/confirmEdit=\{confirmPlaceEdit\}/);
		const tree = source("../src/app/PlaceBrowser.tsx");
		const panel = tree.slice(tree.indexOf("export const PlaceManyProperties"));
		// A field only while editing is on; with it off, the note that says how to turn it on.
		expect(panel).toMatch(/\{editable && p\.edit \? \(\n\t*<PropEditor/);
		expect(panel).toMatch(
			/\{!editable && \(\n\t*<p className="place-note place-readonly">\n\t*\{READ_ONLY\}/,
		);
	});
});

describe("several set through the place's own routes", () => {
	let root = "";
	afterEach(async () => {
		if (root) await rm(root, { recursive: true, force: true });
		root = "";
	});

	it("turns off post effects and a Roswaal effect at once, as one step that undoes them all", async () => {
		root = await mkdtemp(path.join(os.tmpdir(), "roswaal-many-"));
		await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
		await writeFile(
			path.join(root, "place.rbxl"),
			buildPlace([
				service("Workspace"),
				service("Lighting", [
					{ className: "BloomEffect", name: "Bloom", props: { Enabled: { type: 2, value: true } } },
					{
						className: "ColorCorrectionEffect",
						name: "Grade",
						props: { Enabled: { type: 2, value: false } },
					},
				]),
			]),
		);
		await mkdir(path.join(root, ".roswaal"), { recursive: true });
		const session = new ApiSession({});
		await session.openAt(root);
		type Tree = { stamp: string; outline: { nodes: [number, string, number, number?][] } };
		let tree = (await session.handle("GET", "/place")) as Tree;
		const at = (name: string) => tree.outline.nodes.findIndex(([, n]) => n === name);
		tree = (await session.handle("POST", "/place/instance", {
			body: { stamp: tree.stamp, kind: "add", index: at("Lighting"), roswaal: "SketchbookEffect" },
		})) as Tree;
		const items = [at("Bloom"), at("Grade"), at("SketchbookEffect")];
		expect(items.every((i) => i >= 0)).toBe(true);
		const read = async (stamp: string) =>
			Promise.all(
				items.map(
					(index) =>
						session.handle("GET", "/place/instance", {
							query: { stamp, index: String(index) },
						}) as Promise<PlaceInstanceInfo>,
				),
			);
		const enabled = (infos: PlaceInstanceInfo[]) =>
			sharedRows(infos.map((i) => manyFields(i, true))).find((r) => r.name === "Enabled")!;

		const before = enabled(await read(tree.stamp));
		expect(before.mixed).toBe(true);
		expect(before.fields.map((f) => f.property.edit?.value)).toEqual([true, false, true]);

		const send = (stamp: string, index: number, w: ManyWrite) =>
			session.handle("POST", `/place/${w.kind}`, {
				body:
					w.kind === "property"
						? { stamp, index, property: w.property, value: w.value }
						: { stamp, index, name: w.name, set: w.set, value: w.value },
			}) as Promise<ManyAnswer>;
		const done = await writeMany(
			items,
			writesFor(before, false),
			tree.stamp,
			send,
			"Enabled of 3 instances",
		);
		expect(done.failed).toBeNull();
		expect(done.answers).toHaveLength(3);
		const stamp = done.answers.at(-1)!.stamp;
		const after = enabled(await read(stamp));
		expect(after.mixed).toBe(false);
		expect(after.fields.map((f) => f.property.edit?.value)).toEqual([false, false, false]);

		// One step, and undone it puts each back as it was.
		const step = done.step as Extract<PlaceStep, { kind: "group" }>;
		expect(step.kind).toBe("group");
		expect(step.label).toBe("Enabled of 3 instances");
		expect(step.steps.map((s) => s.index)).toEqual(items);
		const undone = await sendGroup(step, stamp, async (now, part) => {
			const answer = (await session.handle("POST", "/place/property", {
				body: { stamp: now, index: part.index, property: part.property, raw: part.raw },
			})) as ManyAnswer;
			return {
				stamp: answer.stamp,
				inverse: answer.undo ? { ...part, index: answer.instance.index, ...answer.undo } : null,
			};
		});
		const back = enabled(await read(undone.stamp));
		expect(back.fields.map((f) => f.property.edit?.value)).toEqual([true, false, true]);
		// And redone, as one step again.
		expect(undone.inverse?.kind).toBe("group");
	});
});

describe("picking several in DataModel", () => {
	const keys = (held: { shift?: boolean; ctrl?: boolean; meta?: boolean } = {}) => ({
		shiftKey: held.shift ?? false,
		ctrlKey: held.ctrl ?? false,
		metaKey: held.meta ?? false,
	});
	/** Effects under Lighting as listed, none of them drawn in the 3D view. */
	const order = [5, 6, 7, 8];

	it("adds and takes out with Ctrl or Cmd, runs with Shift, as Studio's Explorer does", () => {
		let s: RowSelection = clickRow({ items: [], anchor: null }, 5, clickMode(keys()), order);
		s = clickRow(s, 7, clickMode(keys({ ctrl: true })), order);
		expect(s.items).toEqual([5, 7]);
		s = clickRow(s, 7, clickMode(keys({ meta: true })), order);
		expect(s.items).toEqual([5]);
		// A run of the visible rows from the anchor, the last row added or taken out.
		s = clickRow(s, 8, clickMode(keys({ shift: true })), order);
		expect(s.items).toEqual([7, 8]);
		s = clickRow({ items: [5], anchor: 5 }, 6, clickMode(keys({ shift: true })), order);
		expect(s.items).toEqual([5, 6]);
		// Ctrl and Shift: the run added to what is picked.
		s = clickRow({ items: [8], anchor: 5 }, 6, clickMode(keys({ ctrl: true, shift: true })), order);
		expect(s.items).toEqual([8, 5, 6]);
	});

	it("adds with a tap while Add to selection is on, for a finger", () => {
		expect(clickMode(keys(), true)).toBe("toggle");
		expect(clickMode(keys(), false)).toBe("only");
		let s: RowSelection = clickRow({ items: [], anchor: null }, 5, clickMode(keys()), order);
		s = clickRow(s, 6, clickMode(keys(), true), order);
		s = clickRow(s, 8, clickMode(keys(), true), order);
		expect(s.items).toEqual([5, 6, 8]);
		s = clickRow(s, 6, clickMode(keys(), true), order);
		expect(s.items).toEqual([5, 8]);
	});

	it("reads the graph's Add to selection, with its toggle in DataModel's head", () => {
		const tree = source("../src/app/PlaceBrowser.tsx");
		expect(tree).toMatch(/const mode = clickMode\(e, selectAdding\.get\(\)\);/);
		expect(tree).toMatch(/className=\{cx\("tb icon-only place-add-select", addingRows && "on"\)\}/);
		expect(tree).toMatch(/onClick=\{\(\) => selectAdding\.set\(!addingRows\)\}/);
		// Shown on a touch screen only.
		const css = source("../src/app/theme.css");
		expect(css).toMatch(
			/@media \(hover: none\) and \(pointer: coarse\) \{\n\t\.place-browser-head \.place-add-select \{\n\t\tdisplay: inline-flex;/,
		);
	});

	it("shows several in Properties together while the last picked is the one shown", () => {
		const app = source("../src/app/App.tsx");
		expect(app).toMatch(/setPlacePicked\(indices\);\n\t+viewport\?\.select\(indices, outline\);/);
		expect(app).toMatch(/placePicked\.length > 1 &&/);
		expect(app).toMatch(
			/placePicked\.at\(-1\) === placeInspect\.index \? \(\n\t*<PlaceManyProperties/,
		);
	});
});

describe("picking several in the 3D view", () => {
	const view = source("../src/extensions/placeEditor/app/viewport/controller.ts");

	it("adds or takes out with Ctrl, Cmd or Shift, as Studio's viewport does", () => {
		expect(view).toMatch(
			/this\.reachFor\(e\.altKey, e\.ctrlKey \|\| e\.metaKey\),\n(\t+\/\/.*\n)*\t+clickAdds\(e, this\.state\.boxSelect\),/,
		);
		const held = { shiftKey: false, ctrlKey: false, metaKey: false };
		const mouse = { pointerType: "mouse", ...held };
		expect(clickAdds(mouse)).toBe(false);
		for (const key of ["shiftKey", "ctrlKey", "metaKey"] as const)
			expect(clickAdds({ ...mouse, [key]: true })).toBe(true);
		// Box is a finger's Ctrl, and no mouse's.
		expect(clickAdds(mouse, true)).toBe(false);
		expect(clickAdds({ pointerType: "touch", ...held }, true)).toBe(true);
		// Shift no longer reaches the part: Alt does, and Ctrl with Alt even where Alt steps in.
		expect(view).toContain("return clickReach(alt, ctrl, this.options.altClickSteps);");
		expect([clickReach(false, true, true), clickReach(true, false, false)]).toEqual([
			"top",
			"part",
		]);
		expect([clickReach(true, false, true), clickReach(true, true, true)]).toEqual(["down", "part"]);
		expect(view).not.toMatch(/reachFor\([^)]*shift/i);
		// The click, the right-click's menu and the hover outline all read Ctrl or Cmd with Alt.
		expect(view.split("this.reachFor(e.altKey, e.ctrlKey || e.metaKey)").length - 1).toBe(2);
		expect(view).toContain("this.reachFor(aim.alt, aim.ctrl)");
		// A press with Shift, as with Ctrl, adds or draws a box that adds, rather than dragging the part.
		expect(view).toMatch(
			/const plain = !e\.altKey && !e\.ctrlKey && !e\.metaKey && !e\.shiftKey;\n\t+if \(!grip && button === 0 && plain && holds\) \{\n[^}]*?grip = this\.gripAt/,
		);
		expect(view).toMatch(
			/adding: e\.shiftKey \|\| e\.ctrlKey \|\| e\.metaKey \|\| e\.pointerType !== "mouse",/,
		);
	});
});

describe("many instances read for Properties", () => {
	it("are read some at a time in their order, and no further once nobody waits", async () => {
		const items = Array.from({ length: 1000 }, (_, i) => i);
		let [now, most, asked] = [0, 0, 0];
		const read = async (some: readonly number[]) => {
			asked += some.length;
			most = Math.max(most, (now += some.length));
			await Promise.resolve();
			now -= some.length;
			return some.map((i) => i * 2);
		};
		expect(await readInTurn(items, read, () => true)).toEqual(items.map((i) => i * 2));
		expect(most).toBeLessThan(items.length / 2);
		asked = 0;
		expect(await readInTurn(items, read, () => asked === 0)).toBeNull();
		expect(asked).toBe(most);
	});

	it("are read no further once those read share nothing, as then all of them share nothing", async () => {
		const place = [
			...Array.from({ length: 150 }, (_, i) => info(i, "Part", [bool("Locked", false)])),
			info(150, "Folder", []),
			...Array.from({ length: 5000 }, (_, i) => info(151 + i, "Part", [bool("Locked", false)])),
		];
		const all = place.map((_, i) => i);
		const shared = (infos: PlaceInstanceInfo[]) =>
			sharedRows(infos.map((one) => manyFields(one, true)));
		const read = async (some: readonly number[]) => some.map((i) => place[i]);
		const got = await readInTurn(all, read, () => true, nothingShared(true));
		expect(got!.length).toBeLessThan(400);
		expect(shared(got!)).toEqual([]);
		expect(shared(place)).toEqual([]);
		// With a row in common, every one is read: a value set is set on them all.
		const parts = all.filter((i) => i !== 150);
		const whole = await readInTurn(parts, read, () => true, nothingShared(true));
		expect(whole).toHaveLength(parts.length);
		expect(shared(whole!).map((row) => row.name)).toEqual(["Locked"]);
	});
});
