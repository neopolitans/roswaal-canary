/**
 * Removing from the place the scripts an export reports as left in it: only
 * those, only when asked, with what is inside them, as edits the place's
 * history undoes.
 */

import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import type { PlaceInstanceChange } from "../src/app/api.js";
import { Dialog } from "../src/app/Dialog.jsx";
import { removeLeftChosen, removeLeftRequest, staysInPlace } from "../src/app/exportRemove.js";
import {
	EMPTY,
	historyOf,
	type PlaceStep,
	recordedEach,
	setHistory,
	taken,
	undoSteps,
} from "../src/app/placeHistory.js";
import { fromBase64 } from "../src/core/base64.js";
import { pathOf, stringProp } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import {
	describePlaceReport,
	type LeftRow,
	type PlaceReport,
	planPlaceUpdate,
} from "../src/core/rbx/placeExport.js";
import { LINKS_FILE } from "../src/core/rbx/placeImport.js";
import { ApiSession } from "../src/server/routes.js";
import { buildPlace, folder, script, service } from "./rbxfixture.js";

type Exported = {
	binaries: Record<string, string>;
	place?: { file: string; stamp?: string; report?: PlaceReport };
};
type Removed = {
	stamp: string;
	outline: { nodes: [number, string, number, number][] };
	removed: number;
	undo: (Record<string, unknown> | null)[];
	unsaved?: boolean;
};

const SSS = "ServerScriptService";

/**
 * Old, Parent (holding Assets and Kid) and Holder (holding Live) were written
 * by files the project no longer has; Keep and Live by files it does; Stray by
 * none.
 */
const fixture = () =>
	buildPlace([
		service("Workspace"),
		service(SSS, [
			script("Script", "Old", "print('old')"),
			script("ModuleScript", "Parent", "return {}", {}, [
				folder("Assets", [folder("Sounds")]),
				script("ModuleScript", "Kid", "return 1"),
			]),
			script("Script", "Keep", "print('keep')"),
			script("Script", "Stray", "print('stray')"),
			script("Script", "Holder", "print('holder')", {}, [script("Script", "Live", "print(1)")]),
		]),
	]);

const link = (file: string, className: string, ...at: string[]) => ({
	file,
	className,
	instances: [{ path: [SSS, ...at] }],
});

const LINKS = [
	link("src/Old.server.luau", "Script", "Old"),
	link("src/Parent/init.luau", "ModuleScript", "Parent"),
	link("src/Parent/Kid.luau", "ModuleScript", "Parent", "Kid"),
	link("src/Keep.server.luau", "Script", "Keep"),
	link("src/Holder.server.luau", "Script", "Holder"),
	link("src/Live.server.luau", "Script", "Holder", "Live"),
];

describe("the scripts an export may remove", () => {
	const gone = (file: string, className: string, ...at: string[]) => ({
		...link(file, className, ...at),
		text: "",
		gone: true,
		targets: [{ path: [SSS, ...at] }],
	});

	it("are the ones a missing linked file wrote, and never one a file still writes", () => {
		const doc = readRbx(fixture());
		const update = planPlaceUpdate(doc, [
			gone("src/Old.server.luau", "Script", "Old"),
			gone("src/Parent/init.luau", "ModuleScript", "Parent"),
			gone("src/Parent/Kid.luau", "ModuleScript", "Parent", "Kid"),
			gone("src/Holder.server.luau", "Script", "Holder"),
			gone("src/Never.server.luau", "Script", "Never"),
			{
				file: "src/Keep.server.luau",
				text: "print('keep')",
				className: "Script",
				targets: [{ path: [SSS, "Keep"] }],
			},
			{
				file: "src/Live.server.luau",
				text: "print(1)",
				className: "Script",
				targets: [{ path: [SSS, "Holder", "Live"] }],
			},
		]);
		expect(update.left?.map((one) => pathOf(one.inst).join("."))).toEqual([
			`${SSS}.Old`,
			`${SSS}.Parent`,
			`${SSS}.Parent.Kid`,
		]);
		// Holder holds a script the project still writes: reported, not offered.
		expect(update.leftInPlace).toContain("src/Holder.server.luau");
	});

	it("leave out a script where a file is about to put one", () => {
		const doc = readRbx(fixture());
		const update = planPlaceUpdate(doc, [
			gone("src/Old.server.luau", "Script", "Old"),
			{
				file: "src/Old/New.luau",
				text: "return 2",
				isModule: true,
				targets: [{ path: [SSS, "Old", "New"] }],
			},
		]);
		expect(update.left).toBeUndefined();
	});

	it("leave out a path two scripts have", () => {
		const doc = readRbx(
			buildPlace([service(SSS, [script("Script", "Twin", "a"), script("Script", "Twin", "b")])]),
		);
		const update = planPlaceUpdate(doc, [gone("src/Twin.server.luau", "Script", "Twin")]);
		expect(update.leftInPlace).toEqual(["src/Twin.server.luau"]);
		expect(update.left).toBeUndefined();
	});
});

describe("removing scripts left in the place", () => {
	let root = "";
	afterEach(async () => {
		if (root) await rm(root, { recursive: true, force: true });
	});

	async function open() {
		root = await mkdtemp(path.join(os.tmpdir(), "roswaal-removeleft-"));
		await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
		await writeFile(path.join(root, "place.rbxl"), fixture());
		await mkdir(path.join(root, ".roswaal"), { recursive: true });
		await mkdir(path.join(root, "src"), { recursive: true });
		await writeFile(path.join(root, "src/Keep.server.luau"), "print('kept')");
		await writeFile(path.join(root, "src/Live.server.luau"), "print(1)");
		await writeFile(
			path.join(root, LINKS_FILE),
			JSON.stringify({ schemaVersion: 1, place: "place.rbxl", scripts: LINKS }),
		);
		const session = new ApiSession({});
		await session.openAt(root);
		const exported = () =>
			session.handle("GET", "/export", { query: { place: "modify" } }) as Promise<Exported>;
		const remove = (stamp: string | undefined, scripts: unknown) =>
			session.handle("POST", "/place/remove-left", {
				body: { stamp, scripts },
			}) as Promise<Removed>;
		const links = async () =>
			JSON.parse(await readFile(path.join(root, LINKS_FILE), "utf8")).scripts as typeof LINKS;
		/** The place an export hands over, read back. */
		const placeOf = (out: Exported) => readRbx(fromBase64(out.binaries["place.rbxl"]!));
		return { session, exported, remove, links, placeOf };
	}

	const paths = (doc: ReturnType<typeof readRbx>) =>
		doc.instances.map((i) => pathOf(i).join(".")).sort();
	const named = (rows: readonly LeftRow[] | undefined) => rows?.map((r) => r.path.join("."));

	it("lists them in the export's report, with what is inside each", async () => {
		const { exported } = await open();
		const out = await exported();
		const left = out.place?.report?.left;
		expect(named(left)).toEqual([`${SSS}.Old`, `${SSS}.Parent`, `${SSS}.Parent.Kid`]);
		expect(left?.map((r) => r.inside)).toEqual([0, 3, 0]);
		expect(left?.map((r) => r.under)).toEqual([undefined, undefined, 1]);
		expect(out.place?.stamp).toMatch(/^place\.rbxl:/);
		expect(out.place?.report?.leftInPlace).toHaveLength(4);
	}, 20_000);

	it("removes the ones asked for, and the place still reads back", async () => {
		const { exported, remove, links, placeOf } = await open();
		const before = await exported();
		const left = before.place!.report!.left!;
		const answer = await remove(before.place!.stamp, left);
		expect(answer.removed).toBe(3);
		expect(answer.unsaved).toBe(true);
		// Parent took Kid with it: two deletions, each with its undo.
		expect(answer.undo).toHaveLength(2);
		expect(answer.undo.every((u) => u?.kind === "restore")).toBe(true);

		const after = await exported();
		const doc = placeOf(after);
		expect(doc.format).toBe("binary");
		expect(paths(doc)).toEqual(
			[
				"Workspace",
				SSS,
				`${SSS}.Keep`,
				`${SSS}.Stray`,
				`${SSS}.Holder`,
				`${SSS}.Holder.Live`,
			].sort(),
		);
		// Referents 0..n-1, each once.
		expect(doc.instances.map((i) => i.ref as number).sort((a, b) => a - b)).toEqual(
			doc.instances.map((_, i) => i),
		);
		// What stayed is as it was, bar the script the export writes.
		const source = (name: string) =>
			stringProp(doc.instances.find((i) => i.name === name)!, "Source");
		expect(source("Keep")).toBe("print('kept')");
		expect(source("Stray")).toBe("print('stray')");
		expect(source("Live")).toBe("print(1)");

		expect(after.place?.report?.left).toBeUndefined();
		expect(after.place?.report?.leftInPlace).toEqual(["src/Holder.server.luau"]);
		const now = await links();
		expect(now.find((l) => l.file === "src/Old.server.luau")?.instances).toEqual([]);
		expect(now.find((l) => l.file === "src/Parent/Kid.luau")?.instances).toEqual([]);
		expect(now.find((l) => l.file === "src/Keep.server.luau")?.instances).toHaveLength(1);
		// The file itself is untouched until the place is saved.
		expect(paths(readRbx(await readFile(path.join(root, "place.rbxl"))))).toContain(`${SSS}.Old`);
	}, 20_000);

	it("keeps one that was unticked", async () => {
		const { exported, remove, placeOf } = await open();
		const before = await exported();
		const [old] = before.place!.report!.left!;
		const answer = await remove(before.place!.stamp, [old]);
		expect(answer.removed).toBe(1);
		const after = await exported();
		const now = paths(placeOf(after));
		expect(now).not.toContain(`${SSS}.Old`);
		expect(now).toContain(`${SSS}.Parent`);
		expect(now).toContain(`${SSS}.Parent.Kid`);
		expect(named(after.place?.report?.left)).toEqual([`${SSS}.Parent`, `${SSS}.Parent.Kid`]);
	}, 20_000);

	it("takes what is inside a script with it, and keeps its parent when only the child goes", async () => {
		const { exported, remove, placeOf } = await open();
		const before = await exported();
		const left = before.place!.report!.left!;
		const kid = left.find((r) => r.path.at(-1) === "Kid")!;
		await remove(before.place!.stamp, [kid]);
		const middle = await exported();
		expect(paths(placeOf(middle))).toContain(`${SSS}.Parent.Assets.Sounds`);
		expect(paths(placeOf(middle))).not.toContain(`${SSS}.Parent.Kid`);

		const parent = middle.place!.report!.left!.find((r) => r.path.at(-1) === "Parent")!;
		expect(parent.inside).toBe(2);
		const answer = await remove(middle.place!.stamp, [parent]);
		expect(answer.removed).toBe(1);
		const now = paths(placeOf(await exported()));
		expect(now.filter((p) => p.startsWith(`${SSS}.Parent`))).toEqual([]);
	}, 20_000);

	it("refuses anything that is not one of them, and removes nothing", async () => {
		const { exported, remove, links } = await open();
		const before = await exported();
		const stamp = before.place!.stamp;
		const [old] = before.place!.report!.left!;
		const linksBefore = await links();
		for (const other of [
			// No file ever wrote it.
			{ file: "src/Old.server.luau", path: [SSS, "Stray"] },
			// A file still does.
			{ file: "src/Keep.server.luau", path: [SSS, "Keep"] },
			// It holds a script a file still writes.
			{ file: "src/Holder.server.luau", path: [SSS, "Holder"] },
			{ file: "src/Old.server.luau", path: ["Workspace"] },
		])
			await expect(remove(stamp, [old, other])).rejects.toMatchObject({ status: 422 });
		await expect(remove(stamp, [])).rejects.toMatchObject({ status: 400 });
		await expect(remove(stamp, "all")).rejects.toMatchObject({ status: 400 });
		await expect(remove("place.rbxl:stale", [old])).rejects.toMatchObject({ status: 409 });

		const after = await exported();
		expect(after.place?.stamp).toBe(stamp);
		expect(named(after.place?.report?.left)).toEqual(named(before.place?.report?.left));
		expect(await links()).toEqual(linksBefore);
	}, 20_000);

	it("is undone a deletion at a time, links and all", async () => {
		const { session, exported, remove, links, placeOf } = await open();
		const before = await exported();
		const linksBefore = await links();
		const outline = async () =>
			((await session.handle("GET", "/place")) as Removed).outline.nodes.map(([, name]) => name);
		const outlineBefore = await outline();
		const answer = await remove(before.place!.stamp, before.place!.report!.left!);
		expect(await outline()).not.toEqual(outlineBefore);

		let stamp = answer.stamp;
		for (const undo of [...answer.undo].reverse()) {
			const back = (await session.handle("POST", "/place/instance", {
				body: { stamp, ...undo },
			})) as Removed;
			stamp = back.stamp;
		}
		const after = await exported();
		expect(paths(placeOf(after))).toEqual(paths(placeOf(before)));
		expect(named(after.place?.report?.left)).toEqual(named(before.place?.report?.left));
		expect(await links()).toEqual(linksBefore);
		// Put back where they were.
		expect(await outline()).toEqual(outlineBefore);
	}, 20_000);
});

describe("a removal on the place's history", () => {
	it("is a step for each deletion, undone last first", () => {
		const step = (index: number) => ({
			kind: "instance" as const,
			change: { kind: "restore" as const, index, tree: [] },
			label: `Remove ${index}`,
		});
		const h = recordedEach(EMPTY, [step(1), step(2)], "after");
		expect(h.undo.map((s) => s.label)).toEqual(["Remove 1", "Remove 2"]);
		expect(h.stamp).toBe("after");
		expect(taken(h, "undo")?.step.label).toBe("Remove 2");
		// One that cannot be undone leaves nothing under it to undo either.
		expect(recordedEach(h, [step(3), null], "later").undo).toEqual([]);
	});

	it("is taken back by the Export menu's Undo, and no further than its own steps", async () => {
		const step = (index: number): PlaceStep => ({
			kind: "instance",
			change: { kind: "restore", index, tree: [] },
			label: `Remove ${index}`,
		});
		const before = step(0);
		const ours = [step(1), step(2)];
		const project = "undo-steps-test";
		setHistory(project, recordedEach(recordedEach(EMPTY, [before], "s0"), ours, "s1"));
		const sent: [string, PlaceInstanceChange][] = [];
		let n = 1;
		const send = async (stamp: string, change: PlaceInstanceChange) => {
			sent.push([stamp, change]);
			return { stamp: `s1.${n++}`, undo: { kind: "delete" as const, index: 9 } };
		};
		expect(await undoSteps(project, ours, send)).toEqual({ undone: 2, stamp: "s1.2" });
		// Last first, each at the version the one before it left.
		expect(sent.map(([stamp, c]) => [stamp, "index" in c ? c.index : -1])).toEqual([
			["s1", 2],
			["s1.1", 1],
		]);
		const after = historyOf(project);
		expect(after.undo).toEqual([before]);
		expect(after.redo).toHaveLength(2);
		expect(after.stamp).toBe("s1.2");
		// What is on top now is not the removal's: nothing more is taken.
		expect(await undoSteps(project, ours, send)).toEqual({ undone: 0, stamp: null });
		expect(historyOf(project).undo).toEqual([before]);
	});
});

describe("the list Remove from the place asks about", () => {
	const left: LeftRow[] = [
		{ file: "src/Old.server.luau", path: [SSS, "Old"], className: "Script", inside: 0 },
		{ file: "src/Parent/init.luau", path: [SSS, "Parent"], className: "ModuleScript", inside: 3 },
		{
			file: "src/Parent/Kid.luau",
			path: [SSS, "Parent", "Kid"],
			className: "ModuleScript",
			inside: 0,
			under: 1,
		},
	];

	it("names each by where it is in the place, all to be removed, and says what goes with one", () => {
		const request = removeLeftRequest("place.rbxl", left);
		if (request.kind !== "form") throw new Error("not a form");
		expect(request.fields.map((f) => f.label)).toEqual([
			`${SSS}.Old`,
			`${SSS}.Parent`,
			`${SSS}.Parent.Kid`,
		]);
		expect(request.fields.every((f) => f.kind === "check" && f.value === true)).toBe(true);
		expect(request.fields.map((f) => f.help)).toEqual([
			"From src/Old.server.luau.",
			"From src/Parent/init.luau. The 3 instances inside it go too.",
			"From src/Parent/Kid.luau. Inside Parent: it goes if that does.",
		]);
	});

	it("is a danger, says once that each removal can be undone, and counts what the switches leave on", () => {
		const request = removeLeftRequest("place.rbxl", left);
		if (request.kind !== "form") throw new Error("not a form");
		expect(request.danger).toBe(true);
		expect(request.points).toEqual([
			"They go at once and reach place.rbxl when you save the place. Each removal can be undone.",
		]);
		expect(request.live?.({ 0: true, 1: true, 2: true })).toEqual({
			subtitle: "3 scripts with no file now",
			confirmLabel: "Remove 3 scripts",
			ready: true,
		});
		expect(request.live?.({ 0: false, 1: false, 2: true })).toEqual({
			subtitle: "3 scripts with no file now · 2 kept",
			confirmLabel: "Remove 1 script",
			ready: true,
		});
		expect(request.live?.({ 0: false, 1: false, 2: false })?.ready).toBe(false);

		const render = (r: typeof request) =>
			renderToStaticMarkup(createElement(Dialog, { request: r, resolve: () => {} }));
		const html = render(request);
		expect(html).toContain("dialog-danger");
		expect(html).toContain('class="tb primary danger"');
		expect(html).toContain(">Remove 3 scripts</button>");
		// One sentence is a line, not a list of one.
		expect(html).toContain('<p class="dialog-point">');
		expect(html).not.toContain("dialog-points");
		const none = render({
			...request,
			fields: request.fields.map((f) => (f.kind === "check" ? { ...f, value: false } : f)),
		});
		expect(none).toMatch(/<button class="tb primary danger"[^>]* disabled="">Remove<\/button>/);
	});

	it("comes to the rows left on, and a deletion for each not inside another", () => {
		const names = (rows: LeftRow[]) => rows.map((r) => r.path.at(-1));
		const all = removeLeftChosen(left, { 0: true, 1: true, 2: true });
		expect(names(all.chosen)).toEqual(["Old", "Parent", "Kid"]);
		expect(names(all.tops)).toEqual(["Old", "Parent"]);
		const some = removeLeftChosen(left, { 0: false, 1: false, 2: true });
		expect(names(some.chosen)).toEqual(["Kid"]);
		expect(names(some.tops)).toEqual(["Kid"]);
		expect(removeLeftChosen(left, { 0: false, 1: false, 2: false }).chosen).toEqual([]);
	});
});

describe("what a Delete in the project says of the place", () => {
	it("names the script it leaves there, or how many", () => {
		expect(staysInPlace("place.rbxl", [])).toBeUndefined();
		expect(staysInPlace("place.rbxl", [[SSS, "Old"]])).toBe(
			`Its script ${SSS}.Old stays in place.rbxl until removed with Remove from the place… in Export.`,
		);
		expect(
			staysInPlace("place.rbxl", [
				[SSS, "Old"],
				[SSS, "Keep"],
			]),
		).toBe(
			"Their 2 scripts stay in place.rbxl until removed with Remove from the place… in Export.",
		);
	});

	it("is told which scripts the files at or under a path are linked to", async () => {
		const root = await mkdtemp(path.join(os.tmpdir(), "roswaal-linkedunder-"));
		try {
			await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
			await writeFile(path.join(root, "place.rbxl"), fixture());
			await mkdir(path.join(root, ".roswaal"), { recursive: true });
			await mkdir(path.join(root, "src"), { recursive: true });
			await writeFile(path.join(root, "src/Keep.server.luau"), "print('kept')");
			await writeFile(path.join(root, "src/Live.server.luau"), "print(1)");
			await writeFile(
				path.join(root, LINKS_FILE),
				JSON.stringify({ schemaVersion: 1, place: "place.rbxl", scripts: LINKS }),
			);
			const session = new ApiSession({});
			await session.openAt(root);
			const under = async (at: string) => {
				const answer = (await session.handle("GET", "/place/linked-under", {
					query: { path: at },
				})) as { file?: string; scripts: string[][] };
				return { file: answer.file, scripts: answer.scripts.map((p) => p.join(".")).sort() };
			};
			expect(await under("src/Keep.server.luau")).toEqual({
				file: "place.rbxl",
				scripts: [`${SSS}.Keep`],
			});
			// A folder: every linked file in it that still writes a script.
			expect(await under("src")).toEqual({
				file: "place.rbxl",
				scripts: [`${SSS}.Holder.Live`, `${SSS}.Keep`].sort(),
			});
			expect((await under("src/Other.luau")).scripts).toEqual([]);
			// A name is not a folder: src/Keep holds nothing of src/Keep.server.luau.
			expect((await under("src/Keep")).scripts).toEqual([]);
		} finally {
			await rm(root, { recursive: true, force: true });
		}
	}, 20_000);
});

describe("the export's warning about scripts left in the place", () => {
	it("names them where they are in the place, as Remove from the place does, and by file where it cannot", () => {
		const report: PlaceReport = {
			scripts: 0,
			updated: [],
			unchanged: [],
			notInPlace: [],
			ambiguous: [],
			wrongClass: [],
			addedFiles: [],
			leftInPlace: ["src/Old.server.luau", "src/Holder.server.luau"],
			left: [{ file: "src/Old.server.luau", path: [SSS, "Old"], className: "Script", inside: 0 }],
		};
		expect(describePlaceReport("place.rbxl", report).detail).toBe(
			`Still in the place, with no file now: ${SSS}.Old, Holder.server.luau.`,
		);
	});
});
