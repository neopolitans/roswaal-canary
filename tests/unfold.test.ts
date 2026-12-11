/**
 * Convert to Nodes (the author, 10 Dec 2026): Code Blocks made into the nodes
 * their code imports as, the graph still writing the same Luau. Syncback with
 * the graph's own Luau as the draft and the blocks' lines taken as changed.
 */

import { describe, expect, it } from "vitest";

import { compile } from "../src/core/compiler/index.js";
import { importLuau } from "../src/core/import/fromLuau.js";
import { createRegistry } from "../src/core/nodes/index.js";
import type { GraphNode, NodeScript } from "../src/core/schema.js";
import { syncbackDraft } from "../src/core/syncback.js";
import { body } from "./helpers.js";

const registry = createRegistry();
const write = (s: NodeScript) => compile(s, registry, { comments: true });

/** A script of Code Blocks chained from its start, as a half-typed Live Sync left the author's. */
function blocks(...code: string[]): NodeScript {
	const imported = importLuau("--!strict\n", {
		name: "Demo",
		scriptClass: "Script",
		target: "roblox",
		idPrefix: "s",
	});
	if (!imported.ok) throw new Error(imported.error);
	const script = imported.script;
	const begin = script.nodes.find((n) => n.def === "script.begin") as GraphNode;
	let from = { node: begin.id, pin: "then" };
	code.forEach((v, i) => {
		const id = `c${i + 1}`;
		script.nodes.push({
			id,
			def: "code.custom",
			x: 300 * (i + 1),
			y: 0,
			literals: { code: { t: "raw", v } },
		});
		script.links.push({ id: `l${i + 1}`, from, to: { node: id, pin: "in" } });
		from = { node: id, pin: "then" };
	});
	return script;
}

function convert(graph: NodeScript, unfold: string[]) {
	const compiled = write(graph);
	const result = syncbackDraft({
		graph,
		compiled,
		draft: compiled.code,
		registry,
		compile: write,
		idPrefix: "u",
		unfold,
	});
	if (!result.ok) throw new Error(result.error);
	// The header's output hash is the graph's; the Luau under it is what must not
	// change, spacing aside: a node writes `part: BasePart` as Roswaal spaces it.
	const tokens = (code: string) => body(code).replace(/\s+/g, "");
	return { ...result, before: tokens(compiled.code), after: tokens(write(result.script).code) };
}

const defs = (s: NodeScript) => s.nodes.map((n) => n.def);
const QUERY = 'local parts = workspace:QueryDescendants("Part") :: { BasePart }';
const LOOP = "for _, part : BasePart in parts do\n\tprint(part:GetFullName())\nend";

describe("Convert to Nodes", () => {
	it("makes nodes of one Code Block, its cast on the call's result, and leaves the next as it is", () => {
		const graph = blocks(QUERY, LOOP);
		const { script, preview, before, after } = convert(graph, ["c1"]);
		expect(after).toBe(before);
		expect(preview.level).toBe("statement");
		expect(preview.removed.map((n) => n.id)).toEqual(["c1"]);
		const query = script.nodes.find((n) => n.def === "instance.queryDescendants");
		expect(query?.config).toMatchObject({ resultCast: "{ BasePart }" });
		expect(query?.literals?.selector).toEqual({ t: "string", v: "Part" });
		expect(script.nodes.filter((n) => n.def === "code.custom").map((n) => n.id)).toEqual(["c2"]);
	});

	it("makes nodes of several at once", () => {
		const { script, before, after } = convert(blocks(QUERY, LOOP), ["c1", "c2"]);
		expect(after).toBe(before);
		expect(defs(script)).not.toContain("code.custom");
		expect(defs(script)).toEqual(
			expect.arrayContaining(["flow.forEach", "debug.print", "instance.getFullName"]),
		);
	});

	it("reads a local another Code Block declares by name, and leaves that block alone", () => {
		// The graph has no variable for `parts`: the first block declares it as code.
		const { script, preview, before, after } = convert(blocks(QUERY, LOOP), ["c2"]);
		expect(after).toBe(before);
		expect(preview.level).toBe("statement");
		expect(preview.removed.map((n) => n.id)).toEqual(["c2"]);
		expect(defs(script)).toContain("flow.forEach");
		expect(script.nodes.filter((n) => n.def === "code.custom").map((n) => n.id)).toEqual(["c1"]);
	});

	it("converts one line of the demo's Main alone, beside the block declaring what it sets", async () => {
		const { readFile } = await import("node:fs/promises");
		const main = JSON.parse(
			await readFile(
				"examples/demo/.roswaal/scripts/ServerScriptService/Source/Main.nodescript",
				"utf8",
			),
		) as NodeScript;
		const block = main.nodes.find(
			(n) =>
				n.def === "code.custom" &&
				String((n.literals?.code as { v?: unknown })?.v ?? "").startsWith("newPart.Material"),
		) as GraphNode;
		const { preview, before, after } = convert(main, [block.id]);
		expect(after).toBe(before);
		expect(preview.level).toBe("statement");
		expect(preview.removed.map((n) => n.id)).toEqual([block.id]);
	});

	it("leaves code Roswaal has no nodes for as it is", () => {
		const { preview, before, after } = convert(blocks("local a, b = 1, 2"), ["c1"]);
		expect(after).toBe(before);
		expect(preview.added.length).toBeLessThanOrEqual(preview.code.count);
	});

	it("makes nodes of a Luau Expression, through the line of what reads it (canary.338)", () => {
		// print(#parts), its `#parts` a Luau Expression, as a graph from before canary.338 has it.
		const imported = importLuau("--!strict\nlocal parts = {}\nprint(#parts)\n", {
			name: "Demo",
			scriptClass: "Script",
			target: "roblox",
			idPrefix: "s",
		});
		if (!imported.ok) throw new Error(imported.error);
		const graph = imported.script;
		const length = graph.nodes.find((n) => n.def === "table.length") as GraphNode;
		const feeding = new Set(
			graph.links.filter((l) => l.to.node === length.id).map((l) => l.from.node),
		);
		graph.links = graph.links.filter((l) => l.to.node !== length.id);
		graph.nodes = graph.nodes.filter((n) => !feeding.has(n.id) || n.def !== "variable.get");
		Object.assign(length, {
			def: "value.expression",
			literals: { code: { t: "raw", v: "#parts" } },
		});

		const { script, before, after } = convert(graph, [length.id]);
		expect(after).toBe(before);
		expect(defs(script)).toContain("table.length");
		expect(defs(script)).not.toContain("value.expression");
	});
});
