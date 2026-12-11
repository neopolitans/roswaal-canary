/**
 * Convert to Code Block and Convert to Expression (canary.339), the reverse
 * of Convert to Nodes: nodes folded into one, the graph writing the same
 * Luau after, or a reason and nothing changed. The three together, as the
 * author asked (11 Dec 2026), so a piece of code goes either way and back.
 */

import { describe, expect, it } from "vitest";

import { compile } from "../src/core/compiler/index.js";
import { foldToBlock, foldToExpression } from "../src/core/fold.js";
import { importLuau } from "../src/core/import/fromLuau.js";
import { createRegistry } from "../src/core/nodes/index.js";
import type { NodeScript } from "../src/core/schema.js";
import { syncbackDraft } from "../src/core/syncback.js";
import { body } from "./helpers.js";

const registry = createRegistry();
const write = (s: NodeScript) => compile(s, registry, { comments: true });
const luau = (s: NodeScript) => body(write(s).code).replace(/\s+/g, "");

const SRC = [
	"--!strict",
	"local parts = workspace:GetChildren()",
	"local total = 0",
	"for _, part in parts do",
	"\ttotal += 1",
	"end",
	"print(#parts + total * 2)",
	'local label = "n" .. tostring(total)',
	"print(label)",
	"",
].join("\n");

function graph(): NodeScript {
	const r = importLuau(SRC, { name: "T", scriptClass: "Script", target: "roblox", idPrefix: "t" });
	if (!r.ok) throw new Error(r.error);
	return r.script;
}
const ids = (s: NodeScript, def: string) => s.nodes.filter((n) => n.def === def).map((n) => n.id);
const fold = (fn: typeof foldToBlock, script: NodeScript, nodes: string[]) =>
	fn({ script, registry, nodes, compile: write, idPrefix: "f" });
const codeOf = (s: NodeScript, id: string) => {
	const code = s.nodes.find((n) => n.id === id)?.literals?.code;
	return code && "v" in code ? code.v : undefined;
};

describe("Convert to Expression", () => {
	it("makes one Luau Expression of a value and what feeds only it, the Luau the same", () => {
		const s = graph();
		const result = fold(foldToExpression, s, ids(s, "math.add"));
		if (!result.ok) throw new Error(result.reason);
		expect(codeOf(result.script, result.made)).toBe("#parts + total * 2");
		expect(luau(result.script)).toBe(luau(s));
		expect(ids(result.script, "math.mul")).toEqual([]);
		// Only part of a tree: the rest stays nodes.
		const part = fold(foldToExpression, s, ids(s, "math.mul"));
		if (!part.ok) throw new Error(part.reason);
		expect(codeOf(part.script, part.made)).toBe("total * 2");
		expect(ids(part.script, "math.add")).toHaveLength(1);
		expect(luau(part.script)).toBe(luau(s));
	});

	it("refuses a step, and a value read in two places", () => {
		const s = graph();
		expect(fold(foldToExpression, s, ids(s, "debug.print"))).toMatchObject({ ok: false });
		// The two prints' values become one Join that both read: read twice.
		const twice = graph();
		const join = ids(twice, "string.concat")[0];
		const print = ids(twice, "debug.print")[0];
		twice.links.push({
			id: "extra",
			from: { node: join, pin: "result" },
			to: { node: print, pin: "a1" },
		});
		expect(fold(foldToExpression, twice, [join])).toMatchObject({ ok: false });
	});
});

describe("Convert to Code Block", () => {
	it("makes one Code Block of a loop and its body, and back to nodes again, the Luau the same", () => {
		const s = graph();
		const result = fold(foldToBlock, s, ids(s, "flow.forEach"));
		if (!result.ok) throw new Error(result.reason);
		expect(codeOf(result.script, result.made)).toBe("for _, part in parts do\n\ttotal += 1\nend");
		expect(ids(result.script, "variable.set")).toEqual([]);
		expect(luau(result.script)).toBe(luau(s));
		// Convert to Nodes on it: nodes again.
		const compiled = write(result.script);
		const back = syncbackDraft({
			graph: result.script,
			compiled,
			draft: compiled.code,
			registry,
			compile: write,
			idPrefix: "u",
			unfold: [result.made],
		});
		if (!back.ok) throw new Error(back.error);
		expect(ids(back.script, "flow.forEach")).toHaveLength(1);
		expect(ids(back.script, "code.custom")).toEqual([]);
		expect(luau(back.script)).toBe(luau(s));
	});

	it("keeps what the file declares at the top: the demo's handler, its service and its require", async () => {
		const { readFile } = await import("node:fs/promises");
		const main = JSON.parse(
			await readFile(
				"examples/demo/.roswaal/scripts/ServerScriptService/Source/Main.nodescript",
				"utf8",
			),
		) as NodeScript;
		const connect = ids(main, "event.connect");
		const result = fold(foldToBlock, main, connect);
		if (!result.ok) throw new Error(result.reason);
		// Nothing asks for them now but the Code Block, which reads them by name.
		expect(result.script.services).toEqual(
			expect.arrayContaining(["Players", "ReplicatedStorage"]),
		);
		expect(result.script.modules?.map((m) => m.name)).toContain("Greeter");
		expect(ids(result.script, "roblox.getService")).toEqual([]);
		expect(ids(result.script, "module.requirePath")).toEqual([]);
		// Its comment box is in the code now.
		expect(String(codeOf(result.script, result.made))).toMatch(/^-- Greet every player who joins/);
		expect(luau(result.script)).toBe(luau(main));
		// And back to nodes.
		const compiled = write(result.script);
		const back = syncbackDraft({
			graph: result.script,
			compiled,
			draft: compiled.code,
			registry,
			compile: write,
			idPrefix: "u",
			unfold: [result.made],
		});
		if (!back.ok) throw new Error(back.error);
		expect(ids(back.script, "event.connect")).toHaveLength(1);
		expect(luau(back.script)).toBe(luau(main));
	});

	it("takes a script variable its Initialize Variable declared with it (the author's Spawn)", () => {
		const r = importLuau(
			[
				"--!strict",
				"print(1)",
				'local Spawn = workspace:FindFirstChildOfClass("SpawnLocation")',
				"Spawn.Neutral = true",
				"Spawn.TeamColor = BrickColor.random()",
				"",
			].join("\n"),
			{ name: "T", scriptClass: "Script", target: "roblox", idPrefix: "t" },
		);
		if (!r.ok) throw new Error(r.error);
		const s = r.script;
		expect(s.variables.map((v) => v.name)).toContain("Spawn");
		const steps = s.nodes
			.filter(
				(n) =>
					(n.def === "variable.init" && n.config?.name === "Spawn") ||
					n.def === "roblox.setProperty",
			)
			.map((n) => n.id);
		const result = fold(foldToBlock, s, steps);
		if (!result.ok) throw new Error(result.reason);
		// Kept, it was declared again at the top as nil.
		expect(result.script.variables.map((v) => v.name)).not.toContain("Spawn");
		expect(write(result.script).code).not.toMatch(/local Spawn = nil/);
		expect(luau(result.script)).toBe(luau(s));
		const compiled = write(result.script);
		const back = syncbackDraft({
			graph: result.script,
			compiled,
			draft: compiled.code,
			registry,
			compile: write,
			idPrefix: "u",
			unfold: [result.made],
		});
		if (!back.ok) throw new Error(back.error);
		expect(ids(back.script, "roblox.setProperty")).toHaveLength(2);
		expect(luau(back.script)).toBe(luau(s));
		// And folded again, as the author tried.
		const again = fold(
			foldToBlock,
			back.script,
			back.script.nodes
				.filter((n) => n.def === "variable.init" || n.def === "roblox.setProperty")
				.map((n) => n.id),
		);
		if (!again.ok) throw new Error(again.reason);
		expect(luau(again.script)).toBe(luau(s));
	});

	it("refuses steps whose names are read outside, and a value", () => {
		const s = graph();
		// Initialize Variable total: the loop and the print read it after.
		const total = s.nodes.find((n) => n.def === "variable.init" && n.config?.name === "total");
		const named = fold(foldToBlock, s, [total?.id ?? ""]);
		expect(named).toMatchObject({ ok: false });
		expect(named.ok ? "" : named.reason).toMatch(/names something declared inside/);
		expect(fold(foldToBlock, s, ids(s, "math.add"))).toMatchObject({ ok: false });
	});
});
