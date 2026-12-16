/**
 * Syncback by patch (1.1.0): a graph's generated Luau edited as a draft in
 * the code editor, applied back into the graph with every node the edit
 * leaves alone kept as it was -- same id, place, colour and wires -- and a
 * preview of what Apply does. Through `ApiSession`, as both hosts serve it.
 */

import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { draftDialog } from "../src/app/draftPreview.js";
import { compile } from "../src/core/compiler/index.js";
import { importLuau } from "../src/core/import/fromLuau.js";
import { createRegistry } from "../src/core/nodes/index.js";
import type { GraphNode, NodeScript } from "../src/core/schema.js";
import { type SyncbackPreview, syncbackDraft } from "../src/core/syncback.js";
import type { CompileOutcome } from "../src/server/compile.js";
import { ApiSession } from "../src/server/routes.js";

const DEMO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "examples", "demo");
const MAIN = ".roswaal/scripts/ServerScriptService/Source/Main.nodescript";
const MAIN_OUT = "src/ServerScriptService/Source/Main.server.luau";
const TOOLS = ".roswaal/scripts/ServerScriptService/Source/Tools.nodescript";
const TOOLS_OUT = "src/ServerScriptService/Source/Tools.server.luau";

/** An imported graph with a function, a handler, a branch and a loop. */
const TOOLS_SOURCE = `--!strict
local Players = game:GetService("Players")

local speed: number = 16
local count = 0

local function greet(name: string): string
	local msg = "Hello, " .. name
	print(msg)
	return msg
end

Players.PlayerAdded:Connect(function(player)
	count += 1
	greet(player.Name)
	if count > 2 then
		print("many")
	else
		warn("few")
	end
end)

for i = 1, 3 do
	print(i * speed)
end
print("done")
`;

let base: string;
let session: ApiSession;

const get = async (rel: string) =>
	((await session.handle("GET", "/script", { query: { path: rel } })) as { script: NodeScript })
		.script;
const put = (rel: string, script: NodeScript) =>
	session.handle("PUT", "/script", { body: { path: rel, script } });
const compileNow = async (rel: string, extra: Record<string, unknown> = {}) =>
	(
		(await session.handle("POST", "/compile", {
			body: { path: rel, write: true, force: true, ...extra },
		})) as { results: CompileOutcome[] }
	).results[0];
const fileText = (rel: string) => readFile(path.join(base, rel), "utf8");
const preview = async (rel: string, draft: string) =>
	(await session.handle("POST", "/script/draft/preview", { body: { path: rel, draft } })) as {
		script: NodeScript;
		preview: SyncbackPreview;
	};
/** The generated file with each `[from, to]` replaced once, as a developer would type it. */
const edited = (text: string, ...edits: [string, string][]) => {
	let out = text;
	for (const [from, to] of edits) {
		expect(out).toContain(from);
		out = out.replace(from, to);
	}
	return out;
};
const place = (n: GraphNode) => ({ id: n.id, x: n.x, y: n.y });

beforeAll(async () => {
	base = await mkdtemp(path.join(tmpdir(), "roswaal-syncbackdraft-"));
	await cp(DEMO, base, { recursive: true });
	session = new ApiSession();
	await session.openAt(base);
	const imported = importLuau(TOOLS_SOURCE, {
		name: "Tools",
		scriptClass: "Script",
		target: "roblox",
		idPrefix: "tools",
	});
	if (!imported.ok) throw new Error(imported.error);
	await put(TOOLS, imported.script);
	await compileNow(MAIN);
	await compileNow(TOOLS);
});

afterAll(async () => {
	await rm(base, { recursive: true, force: true });
});

describe("syncback by patch", () => {
	it("keeps every node an edit leaves alone: same id, same place", async () => {
		const before = await get(MAIN);
		const draft = edited(await fileText(MAIN_OUT), ["print(result)", 'print(result, "!")']);
		const { script, preview: p } = await preview(MAIN, draft);

		expect(p.level).toBe("statement");
		expect(p.changed.map((c) => c.id)).toEqual(["say"]);
		expect(p.added).toEqual([]);
		expect(p.removed).toEqual([]);
		// Every node that was there is there, where it was.
		const after = new Map(script.nodes.map((n) => [n.id, n]));
		for (const node of before.nodes) {
			expect(after.get(node.id) && place(after.get(node.id) as GraphNode)).toEqual(place(node));
		}
		// Its comment boxes, with their colours, and its variable, with its description.
		expect(script.comments).toEqual(before.comments);
		expect(script.variables).toEqual(before.variables);
		// The changed node still reads the call's result by its wire.
		expect(script.links.some((l) => l.from.node === "greet" && l.to.node === "say")).toBe(true);

		// Answered, not written: the graph and its file are as they were.
		expect((await get(MAIN)).nodes).toEqual(before.nodes);
		expect(await fileText(MAIN_OUT)).not.toContain('"!"');

		// Applied, it compiles to what the draft said.
		await put(MAIN, script);
		await compileNow(MAIN);
		expect(await fileText(MAIN_OUT)).toContain('print(result, "!")');
		await put(MAIN, before);
		await compileNow(MAIN);
	});

	it("places a new statement by its neighbours and wires it in", async () => {
		const before = await get(MAIN);
		const draft = edited(await fileText(MAIN_OUT), [
			"\tprint(result)\n",
			'\tprint(result)\n\twarn("joined")\n',
		]);
		const { script, preview: p } = await preview(MAIN, draft);

		expect(p.level).toBe("statement");
		expect(p.added.map((a) => a.title)).toEqual(["Warn"]);
		expect(p.changed).toEqual([]);
		expect(p.kept).toBe(before.nodes.length);
		const warn = script.nodes.find((n) => n.id === p.added[0].id) as GraphNode;
		const say = before.nodes.find((n) => n.id === "say") as GraphNode;
		// In the handler's flow, after the print, and drawn near it.
		expect(script.links.some((l) => l.from.node === "say" && l.to.node === warn.id)).toBe(true);
		expect(script.links.some((l) => l.from.node === warn.id && l.to.node === "countUp")).toBe(true);
		expect(Math.abs(warn.x - say.x)).toBeLessThan(800);
		expect(Math.abs(warn.y - say.y)).toBeLessThan(800);
	});

	it("re-imports only what changed inside a function", async () => {
		const before = await get(TOOLS);
		const fn = before.nodes.find((n) => n.def === "function.declareHere") as GraphNode;
		const draft = edited(await fileText(TOOLS_OUT), [
			"\tprint(msg)\n",
			"\tprint(msg, name)\n\tprint(#msg)\n",
		]);
		const { script, preview: p } = await preview(TOOLS, draft);

		expect(p.level).toBe("statement");
		// Everything it touched is in the function's own graph.
		for (const n of [...p.added, ...p.changed, ...p.removed]) expect(n.graph).toBe(fn.id);
		expect(p.changed.map((c) => c.title)).toEqual(["Print"]);
		expect(p.added.filter((a) => a.title === "Print")).toHaveLength(1);
		// Every node outside the function is as it was.
		const after = new Map(script.nodes.map((n) => [n.id, n]));
		for (const node of before.nodes.filter((n) => n.graph !== fn.id)) {
			expect(after.get(node.id)).toEqual(node);
		}
		await put(TOOLS, script);
		await compileNow(TOOLS);
		const out = await fileText(TOOLS_OUT);
		expect(out).toContain("print(msg, name)");
		expect(out).toContain("print(#msg)");
		await put(TOOLS, before);
		await compileNow(TOOLS);
	});

	it("re-imports the statement holding a change it cannot patch, not the file", async () => {
		const graph = await get(TOOLS);
		const registry = createRegistry();
		const compiled = compile(graph, registry, { comments: true });
		// An `elseif` is a Branch on the last one's False: not a statement on its own.
		const draft = edited(compiled.code, [
			'\telse\n\t\twarn("few")\n',
			'\telseif count == 1 then\n\t\twarn("one")\n\telse\n\t\twarn("few")\n',
		]);
		const traces: string[] = [];
		const result = syncbackDraft({
			graph,
			compiled,
			draft,
			registry,
			compile: (s) => compile(s, registry, { comments: true }),
			idPrefix: "t",
			trace: (m) => traces.push(m),
		});
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(traces.filter((t) => t.startsWith("try "))).toEqual([
			"try statement",
			"try block (if count > 2 then)",
		]);
		expect(result.preview).toMatchObject({ level: "block", blocks: ["if count > 2 then"] });
		// Everything outside the `if` is untouched, and the `if` itself keeps its place.
		const branch = graph.nodes.find((n) => n.def === "flow.branch") as GraphNode;
		const arms = new Set(
			graph.links
				.filter((l) => l.from.node === branch.id && l.from.pin !== "condition")
				.map((l) => l.to.node),
		);
		const after = new Map(result.script.nodes.map((n) => [n.id, n]));
		for (const node of graph.nodes) {
			if (arms.has(node.id) || node.id === branch.id) continue;
			expect(after.get(node.id)).toEqual(node);
		}
		expect(place(after.get(branch.id) as GraphNode)).toEqual(place(branch));
		const out = compile(result.script, registry, { comments: true }).code;
		expect(out).toContain('elseif count == 1 then\n\t\twarn("one")');
	});

	it("makes a statement the importer has no node for a Code node", async () => {
		const draft = edited(await fileText(TOOLS_OUT), [
			'print("done")',
			'print("done")\ndo\n\tlocal scoped = 1\n\tprint(scoped)\nend',
		]);
		const { script, preview: p } = await preview(TOOLS, draft);
		expect(p.level).toBe("statement");
		expect(p.code.count).toBe(1);
		expect(p.code.items[0]).toMatchObject({ text: "do", why: "unnodeable" });
		const code = script.nodes.find((n) => n.id === p.added[0].id);
		expect(code?.def).toBe("code.custom");
	});

	it("keeps a comment typed at a line's end as a box, patching only its statement", async () => {
		const before = await get(MAIN);
		const draft = edited(await fileText(MAIN_OUT), [
			"print(result)",
			"print(result) -- shown to all",
		]);
		const { script, preview: p } = await preview(MAIN, draft);
		// It re-imported the whole file before (canary.316), and lost the layout.
		expect(p.level).toBe("statement");
		expect(p.added).toEqual([]);
		expect(p.removed).toEqual([]);
		expect(p.comments.added).toEqual(["shown to all"]);
		expect(script.nodes.map(place)).toEqual(before.nodes.map(place));
	});

	it("makes a statement that does not parse a Code node rather than refusing", async () => {
		const draft = edited(await fileText(TOOLS_OUT), ['print("done")', 'print("done" ..)']);
		const { script, preview: p } = await preview(TOOLS, draft);
		expect(p.code).toMatchObject({
			count: 1,
			items: [{ text: 'print("done" ..)', why: "unparsed" }],
		});
		const code = script.nodes.find((n) => n.def === "code.custom");
		expect(code?.literals?.code).toEqual({ t: "raw", v: 'print("done" ..)' });
		// The Code node says it does not parse; the rest of the graph is as it was.
		expect(p.diagnostics.some((d) => d.severity === "error" && d.node === code?.id)).toBe(true);
		expect(p.removed.map((r) => r.title)).toEqual(["Print"]);
	});

	it("refuses a draft whose blocks no longer close, saying where", async () => {
		const draft = edited(await fileText(TOOLS_OUT), [
			'\t\twarn("few")\n\tend\n',
			'\t\twarn("few")\n',
		]);
		await expect(preview(TOOLS, draft)).rejects.toThrow(/could not be read as Luau/);
	});

	it("counts what Apply adds, removes and changes, and shows the lines", async () => {
		const draft = edited(
			await fileText(TOOLS_OUT),
			['\t\tprint("many")', '\t\tprint("lots")'],
			['\t\twarn("few")\n', ""],
			['print("done")', 'print("done")\nprint("really")'],
		);
		const { preview: p } = await preview(TOOLS, draft);
		expect(p.level).toBe("statement");
		expect(p.changed.map((c) => c.title)).toEqual(["Print"]);
		expect(p.removed.map((r) => r.title)).toEqual(["Warn"]);
		expect(p.added.map((a) => a.title)).toEqual(["Print"]);
		expect(p.lines).toEqual({ added: 2, removed: 2 });
		expect(p.diff.filter((d) => d.kind === "add").map((d) => "text" in d && d.text.trim())).toEqual(
			['print("lots")', 'print("really")'],
		);
		expect(p.code.count).toBe(0);
		expect(p.lost).toEqual([]);
		expect(p.renames).toEqual([]);

		// As Apply to graph puts it.
		const dialog = draftDialog("Tools", p);
		expect(dialog.title).toBe("Apply to Tools?");
		expect(dialog.message).toMatch(
			/^1 node changed, 1 added, 1 removed; \d+ kept as they are\. Undo/,
		);
		expect(dialog.items).toEqual([
			expect.stringMatching(/^Changed: Print \(line \d+\)$/),
			expect.stringMatching(/^Added: Print \(line \d+\)$/),
			"Removed: Warn",
		]);
		expect(dialog.points).toEqual([]);
	});

	it("keeps variable descriptions and groups, and reads edits to them back", async () => {
		const before = await get(MAIN);
		const grouped: NodeScript = {
			...before,
			variables: [
				{ ...before.variables[0], group: "Stats" },
				{
					id: "v-best",
					name: "bestScore",
					type: "number",
					default: { t: "number", v: 0 },
					description: "Highest score so far.",
					group: "Stats",
				},
				{
					id: "v-speed",
					name: "walkSpeed",
					type: "number",
					default: { t: "number", v: 16 },
					group: "Tuning",
				},
			],
		};
		await put(MAIN, grouped);
		await compileNow(MAIN);
		const text = await fileText(MAIN_OUT);
		expect(text).toContain("-- Stats");
		expect(text).toContain("-- Tuning");

		// An edit elsewhere leaves them as they are.
		const untouched = await preview(MAIN, edited(text, ["print(result)", "print(result, 1)"]));
		expect(untouched.script.variables).toEqual(grouped.variables);

		// Edited in the draft, they come back edited.
		const { script, preview: p } = await preview(
			MAIN,
			edited(
				text,
				["-- Highest score so far.", "-- The best score anyone has had."],
				["-- Tuning", "-- Movement"],
				["local walkSpeed: number = 16", "local walkSpeed: number = 20"],
			),
		);
		expect(p.level).toBe("statement");
		expect(script.variables).toEqual([
			grouped.variables[0],
			{ ...grouped.variables[1], description: "The best score anyone has had." },
			{ ...grouped.variables[2], group: "Movement", default: { t: "number", v: 20 } },
		]);
		expect(p.declarations.variables.changed).toEqual(["bestScore", "walkSpeed"]);
		expect(script.nodes).toEqual(grouped.nodes);
		await put(MAIN, before);
		await compileNow(MAIN);
	});

	it("never declares a module or service the draft did not type", async () => {
		const draft = edited(await fileText(MAIN_OUT), [
			"print(result)",
			"print(result, workspace.Name)",
		]);
		const { script, preview: p } = await preview(MAIN, draft);
		expect(p.declarations.services).toEqual({ added: [], removed: [] });
		expect(p.declarations.modules).toEqual({ added: [], removed: [] });
		expect(script.services).toEqual((await get(MAIN)).services);
	});

	it("declares a service the draft typed, and says so", async () => {
		const draft = edited(await fileText(TOOLS_OUT), [
			'local Players = game:GetService("Players")\n',
			'local Players = game:GetService("Players")\nlocal Lighting = game:GetService("Lighting")\n',
		]);
		const { script, preview: p } = await preview(TOOLS, draft);
		expect(p.declarations.services.added).toEqual(["Lighting"]);
		expect(script.services).toContain("Lighting");
	});
});

describe("a draft and Dynamic mode", () => {
	it("holds Dynamic compiles while a draft is open, and Discard puts things back", async () => {
		const before = await get(MAIN);
		const file = await fileText(MAIN_OUT);
		await session.handle("POST", "/script/draft", { body: { path: MAIN, open: true } });

		// The graph changes meanwhile, and Dynamic mode's compile after the save waits.
		const moved = {
			...before,
			nodes: before.nodes.map((n) => (n.id === "say" ? { ...n, label: "Shout" } : n)),
		};
		const changed = {
			...moved,
			nodes: moved.nodes.map((n) =>
				n.id === "say" ? { ...n, literals: { value: { t: "string" as const, v: "hi" } } } : n,
			),
			links: moved.links.filter((l) => l.to.node !== "say" || l.to.pin !== "value"),
		};
		await put(MAIN, changed);
		const held = await compileNow(MAIN, { force: false, dynamic: true });
		expect(held).toMatchObject({ paused: true, written: false });
		expect(await fileText(MAIN_OUT)).toBe(file);
		// A compile somebody asks for is not held.
		expect(
			(await session.handle("POST", "/compile", { body: { path: MAIN, write: false } })) as object,
		).toBeTruthy();

		// Discard: the draft goes, and the compile it held back runs (the demo is in Dynamic mode).
		const closed = (await session.handle("POST", "/script/draft", {
			body: { path: MAIN, open: false },
		})) as { open: boolean; compiled?: CompileOutcome };
		expect(closed.open).toBe(false);
		expect(closed.compiled?.written).toBe(true);
		expect(await fileText(MAIN_OUT)).toContain('print("hi")');

		// And Dynamic compiles are no longer held.
		await put(MAIN, before);
		const resumed = await compileNow(MAIN, { force: false, dynamic: true });
		expect(resumed.paused).toBeUndefined();
		expect(resumed.written).toBe(true);
		expect(await fileText(MAIN_OUT)).toBe(file);
	});

	it("lets every draft go for a page that has just loaded, compiling what waited (canary.378)", async () => {
		const before = await get(MAIN);
		const file = await fileText(MAIN_OUT);
		await session.handle("POST", "/script/draft", { body: { path: MAIN, open: true } });
		const changed = {
			...before,
			nodes: before.nodes.map((n) =>
				n.id === "say" ? { ...n, literals: { value: { t: "string" as const, v: "after" } } } : n,
			),
			links: before.links.filter((l) => l.to.node !== "say" || l.to.pin !== "value"),
		};
		await put(MAIN, changed);
		expect(await compileNow(MAIN, { force: false, dynamic: true })).toMatchObject({ paused: true });

		// The page reloads: it holds no drafts, and says so.
		const released = (await session.handle("POST", "/script/draft", {
			body: { all: true, open: false },
		})) as { released: number; compiledAll: CompileOutcome[] };
		expect(released.released).toBe(1);
		expect(released.compiledAll.map((c) => c.written)).toEqual([true]);
		expect(await fileText(MAIN_OUT)).toContain('print("after")');
		const resumed = await compileNow(MAIN, { force: false, dynamic: true });
		expect(resumed.paused).toBeUndefined();

		await put(MAIN, before);
		await compileNow(MAIN, { force: true, dynamic: false });
		expect(await fileText(MAIN_OUT)).toBe(file);
	});

	it("lets a draft go with nothing to compile when nothing waited", async () => {
		await session.handle("POST", "/script/draft", { body: { path: MAIN, open: true } });
		const closed = (await session.handle("POST", "/script/draft", {
			body: { path: MAIN, open: false },
		})) as { open: boolean; compiled?: CompileOutcome };
		expect(closed).toEqual({ open: false });
	});

	it("leaves the file alone while a draft is only previewed", async () => {
		const file = await fileText(MAIN_OUT);
		await preview(MAIN, edited(file, ["print(result)", "print(result, 2)"]));
		expect(await fileText(MAIN_OUT)).toBe(file);
		await writeFile(path.join(base, MAIN_OUT), file);
	});
});
