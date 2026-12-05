/**
 * Tables written out, imported as Make Dictionary (0.176.0; Node-Prioritized
 * only since 0.179.0).
 *
 * In Node-Prioritized, `{ name = value }` becomes Make Dictionary with a row
 * for each entry, a table inside it a node of its own, and compiles back to
 * the table as written: on one line or a key to a line, brackets where the
 * file had them, and the last separator as it was. Tidy, Modern and Verbatim
 * keep the table as code, and so does any table whose keys could not come
 * back as written.
 */

import { describe, expect, it } from "vitest";

import { pinPosition } from "../src/app/geometry.js";
import { compile } from "../src/core/compiler/index.js";
import { graphNameOf, type ImportOptions, importLuau } from "../src/core/import/fromLuau.js";
import { createRegistry } from "../src/core/nodes/index.js";
import type { GraphNode, NodeScript } from "../src/core/schema.js";

const registry = createRegistry();

function imported(src: string, mode: ImportOptions["mode"] = "nodes"): NodeScript {
	const { name, scriptClass } = graphNameOf("Test.server.luau");
	const result = importLuau(src, { name, scriptClass, target: "roblox", idPrefix: "t", mode });
	if (!result.ok) throw new Error(result.error);
	return result.script;
}

function body(script: NodeScript): string {
	return compile(script, registry).code.replace(/^[\s\S]*?-- roswaal-output: \w+\n\n/, "");
}

const dictionaries = (script: NodeScript) =>
	script.nodes.filter((n) => n.def === "table.dictionary");

describe("a table written out", () => {
	it("imports as Make Dictionary, a table inside it as one of its own", () => {
		const src = [
			"local icons = {",
			'\tRecruit = { File = "Crate.png", Glyph = "C" },',
			'\tMap = { File = "Map.png", Glyph = "M" },',
			"}",
			"print(icons)",
			"",
		].join("\n");
		const script = imported(src);
		expect(dictionaries(script)).toHaveLength(3);
		expect(body(script)).toBe(src);
	});

	it("keeps brackets, and the last separator, as the file wrote them", () => {
		for (const src of [
			'local rooms = { ["House"] = true, [2] = false }\nprint(rooms)\n',
			"local t = { a = 1, b = 2, }\nprint(t)\n",
			"local t = {\n\ta = 1,\n\tb = 2\n}\nprint(t)\n",
		]) {
			const script = imported(src);
			expect(dictionaries(script), src).toHaveLength(1);
			expect(body(script)).toBe(src);
		}
	});

	it("wires a value worked out, and types in one written", () => {
		const script = imported(
			'local speed = 4\nlocal t = { speed = speed * 2, name = "Scout" }\nprint(t)\n',
		);
		const dict = dictionaries(script)[0];
		expect(dict.literals?.["p1.value"]).toEqual({ t: "string", v: "Scout" });
		expect(script.links.some((l) => l.to.node === dict.id && l.to.pin === "p0.value")).toBe(true);
	});

	it("stays as code where its keys could not come back as written", () => {
		for (const src of [
			"local list = { 1, 2, 3 }\nprint(list)\n",
			'local mixed = { a = 1, ["b"] = 2 }\nprint(mixed)\n',
			"local noted = {\n\ta = 1, -- the first\n}\nprint(noted)\n",
			"local empty = {}\nprint(empty)\n",
		]) {
			const script = imported(src);
			expect(dictionaries(script), src).toHaveLength(0);
			expect(body(script)).toBe(src);
		}
	});

	it("stays as code in Tidy, Modern and Verbatim", () => {
		const src = "local t = { a = 1 }\nprint(t)\n";
		for (const mode of ["tidy", "modern", "verbatim"] as const) {
			expect(dictionaries(imported(src, mode)), mode).toHaveLength(0);
		}
		expect(dictionaries(imported(src, "nodes"))).toHaveLength(1);
	});
});

describe("an empty table", () => {
	const newTables = (script: NodeScript) => script.nodes.filter((n) => n.def === "table.new");

	it("imports as New Table in every mode, and compiles back to `{}`", () => {
		const src = "local Wheel = {}\nprint(Wheel)\n";
		for (const mode of ["tidy", "modern", "verbatim", "nodes"] as const) {
			for (const locals of ["variable", "local"] as const) {
				const { name, scriptClass } = graphNameOf("Test.server.luau");
				const result = importLuau(src, {
					name,
					scriptClass,
					target: "roblox",
					idPrefix: "t",
					mode,
					locals,
				});
				if (!result.ok) throw new Error(result.error);
				const script = result.script;
				expect(newTables(script), `${mode} ${locals}`).toHaveLength(1);
				expect(
					script.nodes.some((n) => n.def === "value.expression"),
					`${mode} ${locals}`,
				).toBe(false);
				expect(body(script), `${mode} ${locals}`).toBe(src);
			}
		}
	});

	it("is laid out with the flow wire into its declaration straight", () => {
		// New Table's header is shorter than Initialize Variable's, which has a
		// second line: tops in line put their flow pins 8 apart, and a curve
		// between pins one gap apart and out of line doubled back, a kink.
		// Instance.new, the other value made as a step, the same.
		const sources = [
			"local Wheel = {}\nlocal Car = {}\nprint(Wheel, Car)\n",
			'local part = Instance.new("Part")\nprint(part)\n',
		];
		for (const src of sources) {
			for (const locals of ["variable", "local"] as const) {
				const { name, scriptClass } = graphNameOf("Test.server.luau");
				const result = importLuau(src, {
					name,
					scriptClass,
					target: "roblox",
					idPrefix: "t",
					mode: "nodes",
					locals,
				});
				if (!result.ok) throw new Error(result.error);
				const script = result.script;
				const byId = new Map(script.nodes.map((n) => [n.id, n]));
				const flow = script.links.filter((l) => l.from.pin === "then");
				expect(flow.length, `${src} ${locals}`).toBeGreaterThan(1);
				for (const link of flow) {
					const from = byId.get(link.from.node) as GraphNode;
					const to = byId.get(link.to.node) as GraphNode;
					const a = pinPosition(from, registry, link.from.pin, "out", true);
					const b = pinPosition(to, registry, link.to.pin, "in", true);
					const what = `${from.def} -> ${to.def} (${locals})`;
					expect(b?.y, what).toBe(a?.y);
					expect((b?.x ?? 0) - (a?.x ?? 0), what).toBeGreaterThan(0);
				}
			}
		}
	});

	it("stays as code where it is not written `{}`", () => {
		for (const src of ["local t = { }\nprint(t)\n", "local t = { --[[ none ]] }\nprint(t)\n"]) {
			const script = imported(src);
			expect(newTables(script), src).toHaveLength(0);
			expect(body(script)).toBe(src);
		}
	});
});
