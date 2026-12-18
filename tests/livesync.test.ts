/**
 * Live Sync (syncback phase 2, the author's decisions of 9 Dec 2026): a
 * graph's Luau typed into in the code editor, applied to the graph at each
 * pause. What a pause does with a draft's preview, the project setting that
 * holds it, the graph edited behind the code editor as one step of its undo,
 * and the stepped slider its pause is chosen on.
 */

import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";

import { stopAt } from "../src/app/StepSlider.jsx";
import { store } from "../src/app/store.js";
import { liveSyncSections } from "../src/app/Toolbar.jsx";
import { compile } from "../src/core/compiler/index.js";
import { importLuau } from "../src/core/import/fromLuau.js";
import {
	LIVE_SYNC_PAUSE_DEFAULT,
	LIVE_SYNC_PAUSES,
	liveStep,
	liveSummary,
	liveSyncPause,
	unreadLine,
} from "../src/core/liveSync.js";
import { createRegistry } from "../src/core/nodes/index.js";
import { defaultConfig, type NodeScript } from "../src/core/schema.js";
import { syncbackDraft } from "../src/core/syncback.js";
import { parseConfig } from "../src/server/config.js";
import { Builder } from "./helpers.js";

/** A preview as syncbackDraft makes one, with only what Live Sync reads. */
function preview(
	over: Partial<Parameters<typeof liveStep>[0]> = {},
): Parameters<typeof liveStep>[0] {
	return {
		level: "statement",
		added: [],
		removed: [],
		changed: [],
		code: { count: 0, items: [] },
		comments: { added: [], removed: [], changed: [] },
		declarations: {
			services: { added: [], removed: [] },
			modules: { added: [], removed: [] },
			variables: { added: [], removed: [], changed: [] },
		},
		...over,
	};
}
const node = { id: "n", title: "Print" } as never;

describe("a Live Sync pause", () => {
	it("applies a statement's or a block's change, and finds nothing to do in a draft the graph writes", () => {
		expect(liveStep(preview({ changed: [node] }), false)).toBe("apply");
		expect(liveStep(preview({ level: "block", added: [node] }), false)).toBe("apply");
		expect(liveStep(preview(), false)).toBe("same");
		expect(liveStep(preview({ comments: { added: ["x"], removed: [], changed: [] } }), false)).toBe(
			"apply",
		);
	});

	it("leaves a large edit for Apply's preview, unless the project applies those too", () => {
		for (const level of ["file", "rebuild"] as const) {
			expect(liveStep(preview({ level, changed: [node] }), false)).toBe("wait-large");
			expect(liveStep(preview({ level, changed: [node] }), true)).toBe("apply");
		}
	});

	it("leaves for the preview an edit that takes 10 or more nodes out, within one block too (canary.384)", () => {
		const gone = (n: number) =>
			Array.from({ length: n }, (_, i) => ({ id: `gone${i}`, title: "Print" }) as never);
		expect(liveStep(preview({ level: "block", removed: gone(9) }), false)).toBe("apply");
		expect(liveStep(preview({ level: "block", removed: gone(10) }), false)).toBe("wait-large");
		expect(liveStep(preview({ level: "statement", removed: gone(200) }), false)).toBe("wait-large");
		expect(liveStep(preview({ level: "block", removed: gone(10) }), true)).toBe("apply");
	});

	it("waits on a line that does not parse yet, though the rest does, large edit or not", () => {
		const half = { count: 1, items: [{ line: 8, text: "l", why: "unparsed" as const }] };
		expect(liveStep(preview({ added: [node], code: half }), false)).toBe("wait-unread");
		expect(liveStep(preview({ level: "rebuild", added: [node], code: half }), true)).toBe(
			"wait-unread",
		);
		expect(unreadLine(preview({ code: half }))).toBe(8);
		// Code the graph has no nodes for is still applied, as a Code Block.
		const kept = { count: 1, items: [{ line: 8, text: "goto x", why: "unnodeable" as const }] };
		expect(liveStep(preview({ added: [node], code: kept }), false)).toBe("apply");
	});

	it("says what it did in a few words", () => {
		expect(liveSummary(preview({ changed: [node] }))).toBe("1 node changed");
		expect(liveSummary(preview({ changed: [node, node], added: [node] }))).toBe(
			"2 nodes changed, 1 node added",
		);
		expect(liveSummary(preview({ comments: { added: ["x"], removed: [], changed: [] } }))).toBe(
			"1 comment box",
		);
		expect(liveSummary(preview())).toBe("nothing changed");
	});
});

describe("Live Sync's settings", () => {
	it("pauses 0.8 s by default, on a slider stepped at 0.5, 0.8, 1, 1.5, 2, 3, 4 and 5 s", () => {
		expect(LIVE_SYNC_PAUSES).toEqual([500, 800, 1000, 1500, 2000, 3000, 4000, 5000]);
		expect(LIVE_SYNC_PAUSE_DEFAULT).toBe(800);
		expect(liveSyncPause({})).toBe(800);
		expect(liveSyncPause({ liveSyncPauseMs: 5000 })).toBe(5000);
		// A value not on the slider, written by hand: the default.
		expect(liveSyncPause({ liveSyncPauseMs: 1234 })).toBe(800);
	});

	it("are off by default, and roswaal.json holds them for the project", () => {
		const parsed = parseConfig({ ...defaultConfig() });
		expect(parsed.liveSync).toBeUndefined();
		const on = parseConfig({
			...defaultConfig(),
			liveSync: true,
			liveSyncPauseMs: 500,
			liveSyncLarge: true,
		});
		expect(on).toMatchObject({ liveSync: true, liveSyncPauseMs: 500, liveSyncLarge: true });
		expect(parseConfig({ ...defaultConfig(), liveSyncPauseMs: 1500 }).liveSyncPauseMs).toBe(1500);
		expect(() => parseConfig({ ...defaultConfig(), liveSyncPauseMs: 1200 })).toThrow(
			/liveSyncPauseMs/,
		);
		expect(() => parseConfig({ ...defaultConfig(), liveSync: "yes" })).toThrow(/liveSync/);
	});

	it("are chosen on a slider whose click lands on the nearest stop", () => {
		expect(stopAt(0, 200, 3)).toBe(0);
		expect(stopAt(90, 200, 3)).toBe(1);
		// Eight stops, as Live Sync's: a click a quarter of the way along lands on the third.
		expect(stopAt(50, 200, 8)).toBe(2);
		expect(stopAt(160, 200, 3)).toBe(2);
		expect(stopAt(500, 200, 3)).toBe(2);
		expect(stopAt(-20, 200, 3)).toBe(0);
	});
});

describe("a graph edited behind the code editor", () => {
	beforeEach(() => {
		store.closeAll();
		store.setLocked(false);
	});

	it("opens in a tab of its own without being gone to, and takes the edit as one step of its undo", () => {
		const b = new Builder("Code");
		b.node("script.begin");
		store.open("Code.nodescript", b.build());
		const g = new Builder("Main");
		g.node("script.begin");
		store.openBehind("Main.nodescript", g.build());
		// Still on the first tab.
		expect(store.getTabs().find((t) => t.active)?.path).toBe("Code.nodescript");
		expect(store.getTabs().map((t) => t.path)).toContain("Main.nodescript");

		expect(store.editDocument("Main.nodescript", (s) => ({ ...s, name: "Edited" }))).toBe(true);
		expect(store.document("Main.nodescript")?.script.name).toBe("Edited");
		expect(store.document("Main.nodescript")?.dirty).toBe(true);
		// The tab on screen is untouched.
		expect(store.getSnapshot().script?.name).toBe("Code");
		// Undone from its own tab.
		store.activate("Main.nodescript");
		store.undo();
		expect(store.document("Main.nodescript")?.script.name).toBe("Main");
	});

	it("refuses an edit to a graph that is not open, or while a compile holds the graphs", () => {
		expect(store.editDocument("Nowhere.nodescript", (s) => s)).toBe(false);
		const g = new Builder("Main");
		g.node("script.begin");
		store.openBehind("Main.nodescript", g.build());
		store.setLocked(true);
		expect(store.editDocument("Main.nodescript", (s) => ({ ...s, name: "x" }))).toBe(false);
		store.setLocked(false);
	});
});

describe("Live Sync typing a script, pause by pause (the author's iPad, 10 Dec 2026)", () => {
	it("makes nodes, not a Code Block of the first letter typed", async () => {
		const { cp, mkdtemp, readFile, rm } = await import("node:fs/promises");
		const os = await import("node:os");
		const path = await import("node:path");
		const { ApiSession } = await import("../src/server/routes.js");
		const root = await mkdtemp(path.join(os.tmpdir(), "roswaal-livetype-"));
		try {
			await cp("examples/demo", root, { recursive: true });
			const session = new ApiSession();
			await session.openAt(root);
			const { path: graphPath } = (await session.handle("POST", "/script/create", {
				body: { dir: ".roswaal/scripts/ReplicatedStorage", name: "Typed", scriptClass: "Script" },
			})) as { path: string };
			await session.handle("POST", "/compile", {
				body: { path: graphPath, write: true, force: true },
			});
			const head = await readFile(
				path.join(root, "src/ReplicatedStorage/Typed.server.luau"),
				"utf8",
			);
			let script = (
				(await session.handle("GET", "/script", { query: { path: graphPath } })) as {
					script: { nodes: { def: string }[] };
				}
			).script;
			const first = 'local parts = workspace:QueryDescendants("Part") :: { BasePart }';
			const typed = [
				"l",
				"lo",
				"local",
				"local p",
				"local parts",
				"local parts = workspace",
				'local parts = workspace:QueryDescendants("Part")',
				first,
				`${first}

for _, part : BasePart in parts do
end`,
				`${first}

for _, part : BasePart in parts do
	print(part:GetFullName())
end`,
			];
			const steps: string[] = [];
			for (const body of typed) {
				const answer = (await session
					.handle("POST", "/script/draft/preview", {
						body: {
							path: graphPath,
							draft: `${head}${body}
`,
							script,
						},
					})
					.catch(() => null)) as null | {
					script: typeof script;
					preview: Parameters<typeof liveStep>[0];
				};
				if (!answer) {
					steps.push("error");
					continue;
				}
				const step = liveStep(answer.preview, true);
				steps.push(step);
				if (step === "apply") script = answer.script;
			}
			expect(steps.slice(0, 2)).toEqual(["wait-unread", "wait-unread"]);
			expect(script.nodes.map((n) => n.def)).not.toContain("code.custom");
			expect(script.nodes.map((n) => n.def)).toEqual(
				expect.arrayContaining([
					"variable.init",
					"flow.forEach",
					"debug.print",
					"instance.getFullName",
				]),
			);
			// The cast on the query's own result, not a Luau Expression of the line.
			const query = (script.nodes as { def: string; config?: Record<string, unknown> }[]).find(
				(n) => n.def === "instance.queryDescendants",
			);
			expect(query?.config).toMatchObject({ resultCast: "{ BasePart }" });
			expect(script.nodes.map((n) => n.def)).not.toContain("value.expression");
		} finally {
			await rm(root, { recursive: true, force: true });
		}
	});
});

describe("Live Sync on a near-empty script (canary.399)", () => {
	const registry = createRegistry();
	/** A script with one variable, `local test = true`, and a Get Variable of it left unwired. */
	function oneVariable(): NodeScript {
		const b = new Builder("Main");
		b.node("script.begin");
		const v = b.variable("test", "any", { t: "boolean", v: true });
		b.node("variable.get", { id: "get", config: { variable: v, name: "test" } });
		return b.build();
	}
	const sync = (graph: NodeScript, edit: (code: string) => string) => {
		const compiled = compile(graph, registry);
		const draft = edit(compiled.code);
		const result = syncbackDraft({
			graph,
			compiled,
			draft,
			registry,
			compile: (s) => compile(s, registry),
			idPrefix: "live",
		});
		if (!result.ok) throw new Error(result.error);
		return { ...result, draft };
	};

	it("says the line a half-typed word is on, under a line just changed, as the editor numbers it", () => {
		const { preview: p, draft } = sync(oneVariable(), (code) =>
			code.replace("local test = true", "local test = false\nlo"),
		);
		const editorLine = draft.split("\n").indexOf("lo") + 1;
		expect(liveStep(p, false)).toBe("wait-unread");
		expect(unreadLine(p)).toBe(editorLine);
		expect(p.code.items).toEqual([{ line: editorLine, text: "lo", why: "unparsed" }]);
	});

	/** A script that prints three times: lines to type between. */
	function prints(): NodeScript {
		const b = new Builder("Main");
		let last = b.node("script.begin");
		for (const word of ["a", "b", "c"]) {
			const print = b.node("debug.print", { id: `print_${word}` });
			b.lit(print, "value", { t: "string", v: word });
			b.link(last, "then", print, "in");
			last = print;
		}
		return b.build();
	}
	const typedUnder = (lines: string[]) => (code: string) =>
		code.replace('print("a")', ['print("a")', ...lines].join("\n"));

	it("waits on a table or a call half typed over several lines, at its first line, and refuses nothing", () => {
		// The error is found on the line that closes what the one above left
		// open. Taken alone, that line became the missing value, and the next
		// statement was said not to parse: 'Line 13: Expected "}"…' of a line
		// that was fine (the review of 18 Dec 2026).
		for (const lines of [
			["local t = {", "\ta = 1,", "\tb =", "}"],
			["foo(1,", ")"],
			["local t = {", "\ta = 1,", "\tb = {", "\t\tc =", "\t},", "}"],
		]) {
			const { preview: p, draft, script } = sync(prints(), typedUnder(lines));
			const editorLine = draft.split("\n").indexOf(lines[0]) + 1;
			expect(liveStep(p, false)).toBe("wait-unread");
			expect(unreadLine(p)).toBe(editorLine);
			expect(p.code.items).toEqual([{ line: editorLine, text: lines[0], why: "unparsed" }]);
			// The lines are one Code Block as typed, and the prints are the nodes they were.
			const code = script.nodes.filter((n) => n.def === "code.custom");
			expect(code.map((n) => n.literals?.code)).toEqual([{ t: "raw", v: lines.join("\n") }]);
			expect(p.removed).toEqual([]);
		}
	});

	it("takes a line alone only where it stood as a statement, not as a value in a table", () => {
		// `b c` in a table does not parse; a call in its place does, as the
		// table's next value. It is not a statement, so the table is taken whole.
		const lines = ["local t = {", "\ta = 1,", "\tb c", "}"];
		const { preview: p, draft, script } = sync(prints(), typedUnder(lines));
		expect(unreadLine(p)).toBe(draft.split("\n").indexOf(lines[0]) + 1);
		expect(JSON.stringify(script)).not.toContain("__roswaal_unparsed");
		expect(compile(script, registry).code).toContain("\tb c\n}");
	});

	it("still takes a half-typed word alone with a table half typed further down", () => {
		const { preview: p, draft } = sync(prints(), (code) =>
			code
				.replace('print("a")', 'print("a")\nlo')
				.replace('print("c")', 'local t = {\n\tb =\n}\nprint("c")'),
		);
		const at = (line: string) => draft.split("\n").indexOf(line) + 1;
		expect(liveStep(p, false)).toBe("wait-unread");
		expect(p.code.items.map((item) => [item.line, item.text])).toEqual([
			[at("lo"), "lo"],
			[at("local t = {"), "local t = {"],
		]);
	});

	it("renames a declared variable as a statement's patch, and applies it", () => {
		const { preview: p, script } = sync(oneVariable(), (code) =>
			code.replace("local test = true", "local testTankSpawned = false"),
		);
		expect(p.level).toBe("statement");
		expect(p.declarations.variables).toEqual({
			added: [],
			removed: [],
			changed: ["testTankSpawned"],
		});
		expect(script.variables.map((v) => [v.id, v.name])).toEqual([["v_test", "testTankSpawned"]]);
		// The Get Variable reads it still, by its new name.
		expect(script.nodes.find((n) => n.id === "get")?.config).toEqual({
			variable: "v_test",
			name: "testTankSpawned",
		});
		expect(liveStep(p, false)).toBe("apply");
	});

	it("applies a whole-file patch that loses nothing worth asking about", () => {
		const nothing = { comments: 0, groups: [], variables: [], functions: [] };
		expect(liveStep(preview({ level: "file", changed: [node], loses: nothing }), false)).toBe(
			"apply",
		);
		for (const loses of [
			{ ...nothing, comments: 1 },
			{ ...nothing, groups: ["Tuning"] },
			{ ...nothing, variables: ["speed"] },
			{ ...nothing, functions: ["greet"] },
		])
			expect(liveStep(preview({ level: "file", changed: [node], loses }), false)).toBe(
				"wait-large",
			);
		const gone = Array.from({ length: 10 }, (_, i) => ({ id: `g${i}`, title: "Print" }) as never);
		expect(liveStep(preview({ level: "file", removed: gone, loses: nothing }), false)).toBe(
			"wait-large",
		);
	});

	it("never rebuilds a graph unasked, whatever the rebuild says it loses", () => {
		// Rebuilt, every node is placed afresh and every box is gone, though
		// the names all come back (the author, 18 Dec 2026).
		const nothing = { comments: 0, groups: [], variables: [], functions: [] };
		const rebuild = preview({ level: "rebuild", changed: [node], loses: nothing });
		expect(liveStep(rebuild, false)).toBe("wait-large");
		expect(liveStep(preview({ level: "rebuild", added: [node] }), false)).toBe("wait-large");
		// Asked: Large edits set to Applied too.
		expect(liveStep(rebuild, true)).toBe("apply");
	});

	it("counts a variable renamed as kept, and one taken away as lost", () => {
		const b = new Builder("Main");
		b.node("script.begin");
		b.variable("speed", "any", { t: "number", v: 1 });
		b.variable("size", "any", { t: "number", v: 2 });
		const graph = b.build();
		const dropped = sync(graph, (code) => code.replace(/local size = 2\n/, ""));
		expect(dropped.preview.loses.variables).toEqual(["size"]);
		const renamed = sync(graph, (code) => code.replace("local size = 2", "local scale = 2"));
		expect(renamed.preview.loses.variables).toEqual([]);
	});

	it("counts what is lost by name: one taken away is lost though an unrelated one is added", () => {
		const b = new Builder("Main");
		b.node("script.begin");
		b.variable("speed", "any", { t: "number", v: 1 });
		b.variable("size", "any", { t: "number", v: 2 });
		// As many added as removed, which was taken for a rename.
		const swapped = sync(b.build(), (code) =>
			code
				.replace(/local size = 2\n/, "")
				.replace("local speed = 1", "local colour = 3\nlocal speed = 1"),
		);
		expect(swapped.preview.declarations.variables).toMatchObject({
			added: ["colour"],
			removed: ["size"],
		});
		expect(swapped.preview.loses.variables).toEqual(["size"]);
	});

	/** Two functions, each under a comment box, both called. */
	function twoFunctions(): NodeScript {
		const imported = importLuau(
			[
				"-- Greets",
				"local function greet()",
				'\tprint("hi")',
				"end",
				"",
				"-- Parts",
				"local function part()",
				'\tprint("bye")',
				"end",
				"",
				"greet()",
				"part()",
				"",
			].join("\n"),
			{ name: "Main", scriptClass: "Script", target: "roblox", idPrefix: "imp" },
		);
		if (!imported.ok) throw new Error(imported.error);
		return imported.script;
	}
	const syncBoxes = (graph: NodeScript, edit: (code: string) => string) => {
		const boxes = (s: NodeScript) => compile(s, registry, { comments: true });
		const compiled = boxes(graph);
		const result = syncbackDraft({
			graph,
			compiled,
			draft: edit(compiled.code),
			registry,
			compile: boxes,
			idPrefix: "live",
		});
		if (!result.ok) throw new Error(result.error);
		return result;
	};

	it("counts a function taken away as lost though another is added, and one renamed as kept", () => {
		const swapped = syncBoxes(twoFunctions(), (code) =>
			code
				.replace('local function part()\n\tprint("bye")\nend\n', "")
				.replace("part()\n", "")
				.replace(
					"local function greet",
					'local function other()\n\tprint("x")\nend\n\nlocal function greet',
				),
		);
		expect(swapped.preview.loses.functions).toEqual(["part"]);
		expect(liveStep(swapped.preview, false)).toBe("wait-large");
		const renamed = syncBoxes(twoFunctions(), (code) =>
			code
				.replace("local function part()", "local function piece()")
				.replace("part()\n", "piece()\n"),
		);
		expect(renamed.preview.loses.functions).toEqual([]);
	});

	it("counts a comment box the draft no longer has", () => {
		const graph = twoFunctions();
		expect(graph.comments.map((c) => c.text)).toEqual(["Greets", "Parts"]);
		const dropped = syncBoxes(graph, (code) => code.replace("-- Parts\n", ""));
		expect(dropped.preview.comments.removed).toEqual(["Parts"]);
		expect(dropped.preview.loses.comments).toBe(1);
		const kept = syncBoxes(graph, (code) => code.replace('print("hi")', 'print("hello")'));
		expect(kept.preview.loses.comments).toBe(0);
	});
});

describe("Live Sync in the code editor's compile-mode menu", () => {
	it("is offered only where the editor gives it, and changes the project's setting", () => {
		expect(liveSyncSections(undefined)).toEqual([]);
		const changes: boolean[] = [];
		const [section] = liveSyncSections({ on: true, onChange: (on) => changes.push(on) });
		const entry = section.entries[0];
		expect(entry).toMatchObject({ label: "Live Sync", checked: true });
		if (!entry) throw new Error("no entry");
		entry.run?.({} as never);
		const [off] = liveSyncSections({ on: false, onChange: (on) => changes.push(on) });
		off.entries[0] && off.entries[0].run?.({} as never);
		expect(changes).toEqual([false, true]);
	});

	it("is in both compile-mode menus, and the editor gives it only with a graph's Luau in front", () => {
		const toolbar = readFileSync("src/app/Toolbar.tsx", "utf8");
		expect(toolbar.match(/\.\.\.liveSyncSections\(/g)).toHaveLength(2);
		const app = readFileSync("src/app/App.tsx", "utf8");
		expect(app).toMatch(/source\?\.generatedFrom\s*\?\s*\{\s*liveSync:/);
	});
});
