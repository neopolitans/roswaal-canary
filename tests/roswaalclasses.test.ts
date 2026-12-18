/**
 * A Roswaal class named as if Roblox had it: in a game an SSREffect is a
 * Folder with a tag and attributes, so making one, looking for one by class
 * and typing a value as one are each said, in a graph and in Luau.
 */

import { describe, expect, it } from "vitest";

import { compile } from "../src/core/compiler/index.js";
import { argumentProblems } from "../src/core/luau/argumentTypes.js";
import {
	isRoswaalClassName,
	roswaalClassesInType,
	roswaalClassMessage,
} from "../src/core/luau/roswaalClasses.js";
import { createRegistry } from "../src/core/nodes/index.js";
import { ROSWAAL_CLASSES } from "../src/core/rbx/roswaalObjects.js";
import { CLASS_OPTIONS, TYPE_OPTIONS } from "../src/core/roblox.js";
import { Builder } from "./helpers.js";

const registry = createRegistry();
const NAMES = Object.keys(ROSWAAL_CLASSES);
const ROSWAAL = /one of Roswaal's own objects/;

describe("a Roswaal class name", () => {
	it("is each class Roswaal has, and any other read from a place", () => {
		expect(NAMES).toContain("SSREffect");
		expect(NAMES).toContain("SSRMaterialProperties");
		for (const name of NAMES) expect(isRoswaalClassName(name), name).toBe(true);
		expect(isRoswaalClassName("RayTracedShadows")).toBe(false);
		expect(isRoswaalClassName("RayTracedShadows", new Set(["RayTracedShadows"]))).toBe(true);
	});

	it("is never a name Roblox has a class for", () => {
		expect(isRoswaalClassName("Folder")).toBe(false);
		expect(isRoswaalClassName("BloomEffect", new Set(["BloomEffect"]))).toBe(false);
	});

	it("is not offered where a class or a type is picked", () => {
		for (const name of NAMES) {
			expect(CLASS_OPTIONS, name).not.toContain(name);
			expect(TYPE_OPTIONS, name).not.toContain(name);
		}
	});

	it("has one message for each use, naming the tag and the attribute", () => {
		expect(roswaalClassMessage("SSREffect", "make")).toBe(
			"Instance.new cannot make SSREffect: it is one of Roswaal's own objects, not a Roblox " +
				"class. In a game it is a Folder tagged RoswaalInstance: make a Folder, tag it, and set " +
				'its RoswaalClass attribute to "SSREffect".',
		);
		expect(roswaalClassMessage("SSREffect", "lookup")).toBe(
			"SSREffect is one of Roswaal's own objects, not a Roblox class, so this never matches: in " +
				"a game it is a Folder tagged RoswaalInstance. Find it by its tag and check " +
				'GetAttribute("RoswaalClass").',
		);
		expect(roswaalClassMessage("SSREffect", "type")).toBe(
			"SSREffect is one of Roswaal's own objects, not a Roblox type: in a game it is a Folder " +
				"tagged RoswaalInstance. Type it as a Folder, and read its settings with GetAttribute.",
		);
	});
});

describe("in Luau", () => {
	const found = (src: string) => argumentProblems(src, "block");

	it("Instance.new of one is an error, on the name", () => {
		const src = 'local fx = Instance.new("SSREffect")\n';
		const [problem, ...rest] = found(src);
		expect(rest).toEqual([]);
		expect(problem.message).toBe(roswaalClassMessage("SSREffect", "make"));
		expect(problem.error).toBe(true);
		expect(problem.line).toBe(1);
		expect(src.slice(problem.from, problem.to)).toBe('"SSREffect"');
	});

	it.each([
		'print(x:IsA("SSREffect"))',
		'print(x:FindFirstChildOfClass("SSREffect"))',
		'print(x:FindFirstChildWhichIsA("SSREffect", true))',
		'print(x:FindFirstAncestorOfClass("SSREffect"))',
		'print(x:FindFirstAncestorWhichIsA("SSREffect"))',
		'print(x.ClassName == "SSREffect")',
		'print("SSREffect" ~= x.ClassName)',
	])("%s warns that it never matches", (src) => {
		const [problem, ...rest] = found(`local x = workspace.Thing\n${src}\n`);
		expect(rest).toEqual([]);
		expect(problem.message).toBe(roswaalClassMessage("SSREffect", "lookup"));
		expect(problem.error).toBeUndefined();
		expect(problem.line).toBe(2);
	});

	it("a type naming one warns, wherever a type is written", () => {
		const src = [
			"local a: SSREffect = workspace.Thing",
			"local function f(b: SSREffect?): { SSREffect }",
			"\treturn { b :: SSREffect }",
			"end",
			"",
		].join("\n");
		const problems = found(src);
		expect(problems.map((p) => p.message)).toEqual(
			Array(4).fill(roswaalClassMessage("SSREffect", "type")),
		);
		expect(problems.map((p) => src.slice(p.from, p.to))).toEqual(Array(4).fill("SSREffect"));
		expect(problems.map((p) => p.line)).toEqual([1, 2, 2, 3]);
	});

	it("is found in one expression too, where it is written", () => {
		const src = 'x:IsA("SSREffect")';
		const [problem] = argumentProblems(src, "expression");
		expect(src.slice(problem.from, problem.to)).toBe('"SSREffect"');
	});

	it("a type the code declares under that name is its own", () => {
		expect(found("type SSREffect = { on: boolean }\nlocal a: SSREffect = { on = true }\n")).toEqual(
			[],
		);
		expect(
			argumentProblems("x :: SSREffect", "expression", new Map(), {
				types: new Set(["SSREffect"]),
			}),
		).toEqual([]);
		// The class is still not Roblox's, whatever the code calls a type.
		expect(found('type SSREffect = Folder\nprint(x:IsA("SSREffect"))\n')).toHaveLength(1);
	});

	it("says nothing of Roblox's classes, or of a name nobody has", () => {
		const src = [
			'local a = Instance.new("BloomEffect")',
			'local b: Folder = Instance.new("Folder")',
			'print(a:IsA("PostEffect"), b:FindFirstChildOfClass("SomeClassFromNextMonth"))',
			'local c = Instance.new("SomeClassFromNextMonth") :: SomeTypeOfMine',
			'print(b.ClassName == "Folder", b:GetAttribute("RoswaalClass") == "SSREffect")',
			"",
		].join("\n");
		expect(found(src)).toEqual([]);
	});

	it("takes a name a place gave as a RoswaalClass the same", () => {
		const src = 'print(x:IsA("RayTracedShadows"))';
		expect(argumentProblems(src, "expression")).toEqual([]);
		const [problem] = argumentProblems(src, "expression", new Map(), {
			classes: new Set(["RayTracedShadows"]),
		});
		expect(problem.message).toBe(roswaalClassMessage("RayTracedShadows", "lookup"));
	});
});

describe("a type as a graph keeps it", () => {
	it("names the Roswaal classes in it", () => {
		expect(roswaalClassesInType("SSREffect")).toEqual(["SSREffect"]);
		expect(roswaalClassesInType("{ SSREffect }?")).toEqual(["SSREffect"]);
		expect(roswaalClassesInType("Folder | BloomEffect")).toEqual([]);
		expect(roswaalClassesInType("SSREffect", { types: new Set(["SSREffect"]) })).toEqual([]);
		expect(roswaalClassesInType("SSREffect &")).toEqual([]);
	});
});

describe("in a graph", () => {
	const about = (b: Builder) =>
		compile(b.build(), registry).diagnostics.filter((d) => ROSWAAL.test(d.message));

	function making(className: string) {
		const b = new Builder();
		const start = b.node("script.begin");
		const make = b.node("roblox.instanceNew");
		b.lit(make, "className", { t: "string", v: className });
		b.link(start, "then", make, "in");
		return { make, diagnostics: compile(b.build(), registry).diagnostics };
	}

	it("New Instance of one is an error with its own message", () => {
		const { make, diagnostics } = making("SSREffect");
		const errors = diagnostics.filter((d) => d.severity === "error");
		expect(errors).toEqual([
			{
				severity: "error",
				message: roswaalClassMessage("SSREffect", "make"),
				node: make,
				pin: "className",
			},
		]);
	});

	it("New Instance keeps what it said of other classes", () => {
		const errors = (name: string) => making(name).diagnostics.filter((d) => d.severity === "error");
		expect(errors("BasePart")[0]?.message).toMatch(
			/^Instance.new cannot make a BasePart: it is a class others derive from/,
		);
		expect(errors("BasePart")[0]?.message).not.toMatch(ROSWAAL);
		expect(errors("Folder")).toEqual([]);
		expect(errors("SomeClassFromNextMonth")).toEqual([]);
	});

	it.each([
		"instance.isA",
		"instance.findFirstChildOfClass",
		"instance.findFirstChildWhichIsA",
		"instance.findFirstAncestorOfClass",
		"instance.findFirstAncestorWhichIsA",
		"value.className",
	])("%s warns on its Class Name pin", (def) => {
		const named = (className: string) => {
			const b = new Builder();
			const node = b.node(def);
			b.lit(node, "className", { t: "string", v: className });
			return { node, found: about(b) };
		};
		const { node, found } = named("SSREffect");
		expect(found).toEqual([
			{
				severity: "warning",
				message: roswaalClassMessage("SSREffect", "lookup"),
				node,
				pin: "className",
				attention: true,
			},
		]);
		expect(named("BloomEffect").found).toEqual([]);
		expect(named("SomeClassFromNextMonth").found).toEqual([]);
	});

	it("a variable, a local, a parameter and a cast typed as one each warn", () => {
		const b = new Builder();
		b.variable("effect", "SSREffect?", { t: "raw", v: "nil" });
		b.variable("bloom", "BloomEffect?", { t: "raw", v: "nil" });
		const local = b.node("local.declare", { config: { type: "SSREffect" } });
		b.lit(local, "name", { t: "string", v: "fx" });
		const func = b.node("function.define", {
			config: { name: "apply", params: [{ name: "fx", type: "{ SSREffect }" }] },
		});
		const cast = b.node("cast.as");
		b.lit(cast, "type", { t: "string", v: "SSREffect" });
		const fine = b.node("cast.as");
		b.lit(fine, "type", { t: "string", v: "Folder" });
		const found = about(b);
		expect(found.every((d) => d.severity === "warning")).toBe(true);
		expect(found.every((d) => d.message === roswaalClassMessage("SSREffect", "type"))).toBe(true);
		expect(found.map((d) => d.node)).toEqual([undefined, local, func, cast]);
		expect(found[3].pin).toBe("type");
	});

	it("a type the graph declares under that name is its own", () => {
		const b = new Builder();
		b.node("type.declareTop", { config: { name: "SSREffect", definition: "{ on: boolean }" } });
		b.variable("effect", "SSREffect", { t: "raw", v: "{ on = true }" });
		const cast = b.node("cast.as");
		b.lit(cast, "type", { t: "string", v: "SSREffect" });
		expect(about(b)).toEqual([]);
	});

	it("code on a node is read the same: an error to make one, a warning to look for one", () => {
		const b = new Builder();
		const start = b.node("script.begin");
		const block = b.node("code.custom");
		b.lit(block, "code", {
			t: "raw",
			v: 'local fx = Instance.new("SSREffect")\nprint(fx:IsA("SSREffect"))',
		});
		b.link(start, "then", block, "in");
		const found = about(b);
		expect(found.map((d) => [d.severity, d.node, d.pin])).toEqual([
			["error", block, "code"],
			["warning", block, "code"],
		]);
		expect(found[0].message).toBe(
			`${roswaalClassMessage("SSREffect", "make")} (line 1 of this node's code)`,
		);
		expect(found[1].message).toContain("(line 2 of this node's code)");
	});
});
