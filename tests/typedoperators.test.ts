/**
 * An operator between datatypes imports as the datatype's own node, not
 * Multiply's: `script.Parent.CFrame * CFrame.fromEulerAnglesXYZ(0, 0.05, 0)`
 * came in as a `*` whose result said number (the author, on an iPad,
 * 15 Dec 2026). The Luau written back is the same either way.
 */

import { describe, expect, it } from "vitest";

import { compile } from "../src/core/compiler/index.js";
import { importLuau } from "../src/core/import/fromLuau.js";
import { createRegistry } from "../src/core/nodes/index.js";

const registry = createRegistry();

function imported(source: string) {
	const result = importLuau(source, {
		name: "Turning",
		scriptClass: "Script",
		target: "roblox",
		idPrefix: "t",
	});
	if (!result.ok) throw new Error(result.error);
	return result;
}

const defs = (source: string) => imported(source).script.nodes.map((n) => n.def);

describe("an operator between datatypes", () => {
	it("is CFrame × when one side is a CFrame's constructor", () => {
		const source =
			"script.Parent.CFrame = script.Parent.CFrame * CFrame.fromEulerAnglesXYZ(0, 0.05, 0)\n";
		const found = defs(source);
		expect(found).toContain("cframe.mul");
		expect(found).not.toContain("math.mul");
	});

	it("is Vector3 × Scalar for a Vector3 and a number", () => {
		const found = defs("local v = Vector3.new(1, 2, 3) * 2\nprint(v)\n");
		expect(found).toContain("vector3.scale");
		expect(found).not.toContain("math.mul");
	});

	it("is still Multiply between numbers, or sides not known", () => {
		expect(defs("local a = 2 * 3\nprint(a)\n")).toContain("math.mul");
		expect(defs("print(x * y)\n")).toContain("math.mul");
	});

	it("writes the same Luau back", () => {
		const source =
			"script.Parent.CFrame = script.Parent.CFrame * CFrame.fromEulerAnglesXYZ(0, 0.05, 0)\n";
		const { code } = compile(imported(source).script, registry);
		expect(code).toContain("script.Parent.CFrame * CFrame.fromEulerAnglesXYZ(0, 0.05, 0)");
	});
});
