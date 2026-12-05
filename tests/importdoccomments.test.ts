/**
 * Moonwave comments in an imported file, as Doc comments.
 *
 * A Moonwave comment above a function or a type becomes the Doc comment
 * around its node: the description as its text, the tags as its `doc`
 * record. Only where writing it back says what the file said: the tags in
 * another order and a `@within` Moonwave would have worked out are the same
 * thing, a parameter type the function does not have is not. What cannot be
 * one stays the plain comment it was, and comes back as written.
 */

import { describe, expect, it } from "vitest";

import { compile } from "../src/core/compiler/index.js";
import { docSubject, readDocText, tidyDoc } from "../src/core/docComments.js";
import { importLuau } from "../src/core/import/fromLuau.js";
import type { ImportMode } from "../src/core/import/modes.js";
import { createRegistry } from "../src/core/nodes/index.js";
import type { Comment } from "../src/core/schema.js";

const registry = createRegistry();

function imported(src: string, mode: ImportMode = "tidy", name = "Rig") {
	const result = importLuau(src, {
		name,
		scriptClass: "ModuleScript",
		target: "roblox",
		idPrefix: "t",
		mode,
	});
	if (!result.ok) throw new Error(result.error);
	return result.script;
}

/** The compiled file below its generated banner, and what the compiler said. */
function compiled(src: string, mode: ImportMode = "tidy", comments = true) {
	const { code, diagnostics } = compile(imported(src, mode), registry, { comments });
	return {
		code: code.replace(/^[\s\S]*?-- roswaal-output: \w+\n\n/, ""),
		warnings: diagnostics.map((d) => d.message),
	};
}

/** The comment whose text, or description, starts with these words. */
function commentOf(comments: Comment[], starts: string): Comment {
	const found = comments.find((c) => c.text.startsWith(starts));
	if (!found) throw new Error(`No comment starting "${starts}"`);
	return found;
}

/** What Moonwave reads of a file's comments: each one's description and tags, sorted. */
function moonwaveOf(code: string): string[] {
	const blocks = [...code.matchAll(/--\[=\[\n([\s\S]*?)\n\]=\]|((?:^---.*\n)+)/gm)];
	return blocks.map((m) => {
		const { description, doc } = readDocText(m[0]);
		const graph = m[0]
			.split("\n")
			.map((line) => line.replace(/^---?\s?/, "").trim())
			.filter((line) => /^@(class|type|interface|within)\b/.test(line))
			.sort();
		return JSON.stringify({ description, graph, doc: Object.entries(tidyDoc(doc)).sort() });
	});
}

const NEED = `--[=[
	@class Rig
	Helpers for rigs.
]=]
local Rig = {}

--[=[
	Finds the child of \`parent\` called \`name\`.

	\`\`\`lua
	local hand = Rig.need(model, "Hand")
		:: BasePart
	\`\`\`

	@param parent Instance -- Where to look
	@param name string -- What it is called
	@return Instance? -- The child, if there is one
	@error "Missing" -- When \`parent\` is gone
	@within Rig
	@yields
	@server
	@since v1.2.0
	@deprecated v2 -- Use find
	@tag Lookup
	@private
]=]
function Rig.need(parent: Instance, name: string): Instance?
	return parent:FindFirstChild(name)
end

return Rig
`;

describe("Moonwave above a function", () => {
	it("is a Doc comment with its tags in the record", () => {
		const script = imported(NEED);
		const doc = commentOf(script.comments, "Finds the child");
		expect(doc.style).toBe("docBlock");
		// The description alone, its code block's indentation kept.
		expect(doc.text).toBe(
			[
				"Finds the child of `parent` called `name`.",
				"",
				"```lua",
				'local hand = Rig.need(model, "Hand")',
				"\t:: BasePart",
				"```",
			].join("\n"),
		);
		// `@within Rig` is the module's own name, which is not stored.
		expect(doc.doc).toEqual({
			params: { parent: "Where to look", name: "What it is called" },
			returns: ["The child, if there is one"],
			errors: [{ type: '"Missing"', description: "When `parent` is gone" }],
			yields: true,
			realms: ["server"],
			since: "v1.2.0",
			deprecated: { version: "v2", reason: "Use find" },
			tags: ["Lookup"],
			private: true,
		});
	});

	it("is drawn around that function and nothing else it could document", () => {
		const script = imported(NEED);
		const doc = commentOf(script.comments, "Finds the child");
		const subject = docSubject(script, registry, doc);
		expect(subject.kind).toBe("function");
		if (subject.kind !== "function") return;
		expect(subject.name).toBe("need");
		expect(subject.params.map((p) => p.name)).toEqual(["parent", "name"]);
	});

	it("is written back as the same Moonwave, the tags in the compiler's order", () => {
		const { code, warnings } = compiled(NEED);
		expect(code).toContain(
			[
				"--[=[",
				"\tFinds the child of `parent` called `name`.",
				"",
				"\t```lua",
				'\tlocal hand = Rig.need(model, "Hand")',
				"\t\t:: BasePart",
				"\t```",
				"",
				"\t@within Rig",
				"\t@param parent Instance -- Where to look",
				"\t@param name string -- What it is called",
				"\t@return Instance? -- The child, if there is one",
				'\t@error "Missing" -- When `parent` is gone',
				"\t@yields",
				"\t@since v1.2.0",
				"\t@deprecated v2 -- Use find",
				"\t@server",
				"\t@private",
				"\t@tag Lookup",
				"]=]",
				"function Rig.need(parent: Instance, name: string): Instance?",
			].join("\n"),
		);
		expect(moonwaveOf(code)).toEqual(moonwaveOf(NEED));
		// The plain comment above the table declares the class.
		expect(warnings).toEqual([]);
	});

	it("is written whether or not comment headers are, and then nothing declares its class", () => {
		const { code, warnings } = compiled(NEED, "tidy", false);
		expect(code).toContain("\t@param parent Instance -- Where to look");
		expect(code).not.toContain("@class Rig");
		expect(warnings.some((w) => w.includes("@class Rig, which nothing declares"))).toBe(true);
	});

	it("compiles to the same file when imported again", () => {
		const once = compiled(NEED).code;
		expect(compiled(once).code).toBe(once);
	});
});

describe("Moonwave in its other forms", () => {
	it("takes a run of --- lines too, and keeps the form", () => {
		const src = [
			"--- Doubles it.",
			"--- @param n number -- What to double",
			"--- @return number -- Twice that",
			"--- @within Maths",
			"local function double(n: number): number",
			"\treturn n * 2",
			"end",
			"",
		].join("\n");
		const doc = commentOf(imported(src).comments, "Doubles it.");
		expect(doc.style).toBe("doc");
		expect(doc.doc).toEqual({
			params: { n: "What to double" },
			returns: ["Twice that"],
			within: "Maths",
		});
		expect(compiled(src).code).toContain(
			[
				"--- Doubles it.",
				"---",
				"--- @within Maths",
				"--- @param n number -- What to double",
				"--- @return number -- Twice that",
				"local function double(n: number): number",
			].join("\n"),
		);
	});

	it("writes out the @within Moonwave reads off the function's name", () => {
		const src = [
			"--[=[",
			"\tSpins it.",
			"",
			"\t@param turns number -- How many times",
			"]=]",
			"function Wheel:spin(turns: number)",
			"\tprint(turns)",
			"end",
			"",
			"--[=[",
			"\t@param size number -- Its radius",
			"]=]",
			"function Rig.wheel(size: number)",
			"\tprint(size)",
			"end",
			"",
		].join("\n");
		const script = imported(src);
		expect(commentOf(script.comments, "Spins it.").doc).toEqual({
			params: { turns: "How many times" },
			within: "Wheel",
		});
		// No description: the tags alone. And Rig is the module's own name.
		expect(script.comments.find((c) => c.text === "")?.doc).toEqual({
			params: { size: "Its radius" },
		});
		const { code } = compiled(src);
		expect(code).toContain("\t@within Wheel\n\t@param turns number -- How many times\n]=]");
		expect(code).toContain("--[=[\n\t@within Rig\n\t@param size number -- Its radius\n]=]");
	});

	it("is one inside a function's own graph, around the function declared there", () => {
		const src = [
			"local function outer()",
			"\t--[=[",
			"\t\tAdds one.",
			"",
			"\t\t@param n number -- To what",
			"\t\t@within Rig",
			"\t]=]",
			"\tlocal function inner(n: number)",
			"\t\tprint(n + 1)",
			"\tend",
			"\tinner(1)",
			"end",
			"",
		].join("\n");
		const script = imported(src);
		const doc = commentOf(script.comments, "Adds one.");
		expect(doc.doc).toEqual({ params: { n: "To what" } });
		expect(doc.graph).toBeDefined();
		expect(docSubject(script, registry, doc).kind).toBe("function");
		expect(compiled(src).code).toContain("\t\t@within Rig\n\t\t@param n number -- To what\n\t]=]");
	});
});

describe("Moonwave above a type", () => {
	it("is a Doc comment when it names the type as the file declares it", () => {
		const src = [
			"--[=[",
			"\tWhat a rig is held by.",
			"",
			"\t@type Handle string | number",
			"\t@within Rig",
			"]=]",
			"export type Handle = string | number",
			"",
		].join("\n");
		const script = imported(src);
		const doc = commentOf(script.comments, "What a rig");
		expect(doc.doc).toEqual({});
		expect(docSubject(script, registry, doc).kind).toBe("type");
		expect(compiled(src).code).toBe(src);
	});

	it("stays plain as an @interface, whose fields the imported type does not list", () => {
		const src = [
			"--[=[",
			"\tHow to build one.",
			"",
			"\t@interface Options",
			"\t@within Rig",
			"\t.depth number -- How deep",
			"]=]",
			"export type Options = { depth: number }",
			"",
		].join("\n");
		expect(commentOf(imported(src).comments, "How to build").doc).toBeUndefined();
		expect(compiled(src).code).toBe(src);
	});
});

describe("Moonwave a Doc comment cannot say", () => {
	/** A function with this comment above it, which must come back as written. */
	const plain = (lines: string[], fn = "function Rig.need(parent: Instance, name)") => {
		const src = [...lines, fn, "\tprint(parent, name)", "end", ""].join("\n");
		const script = imported(src);
		expect(script.comments).toHaveLength(1);
		expect(script.comments[0].doc).toBeUndefined();
		expect(compiled(src).code).toBe(src);
	};

	it("a tag the record has no field for", () => {
		plain([
			"--[=[",
			"\tFinds it.",
			"",
			"\t@param parent Instance -- Where",
			"\t@external Sig https://example.com",
			"]=]",
		]);
		plain(["--[=[", "\t@function need", "\t@within Rig", "]=]"]);
		plain(["--[=[", "\t@prop size number", "\t@within Rig", "]=]"]);
	});

	it("a parameter type the function does not give", () => {
		plain(["--[=[", "\t@param parent Instance -- Where", "\t@param name string -- Called", "]=]"]);
	});

	it("a parameter the function does not have, or one left out", () => {
		plain([
			"--[=[",
			"\t@param parent Instance -- Where",
			"\t@param depth number -- How far",
			"]=]",
		]);
		plain(["--[=[", "\t@param parent Instance -- Where", "]=]"]);
	});

	it("a return the function does not declare", () => {
		plain([
			"--[=[",
			"\t@param parent Instance -- Where",
			"\t@param name -- Called",
			"\t@return Instance -- It",
			"]=]",
		]);
	});

	it("words under a tag, which would move above it", () => {
		plain([
			"--[=[",
			"\t@param parent Instance -- Where",
			"\t@param name -- Called",
			"\tSee also find.",
			"]=]",
		]);
	});

	it("no tags at all: a plain comment says the same", () => {
		plain(["--[=[", "\tFinds it.", "]=]"]);
		plain(["--- Finds it."]);
	});

	it("no @within, where the function's name gives Moonwave none", () => {
		plain(
			["--[=[", "\t@param n number -- Count", "]=]"],
			"local function need(n: number)\n\tlocal parent, name = n, n",
		);
	});

	it("an ordinary comment with it, or one not written as Moonwave", () => {
		// A `--` line among `---` lines: one comment, as it was before, and no Doc comment.
		const mixed = imported(
			[
				"-- TODO: cache",
				"--- @param n number -- Count",
				"--- @within Rig",
				"function Rig.need(n: number)",
				"end",
				"",
			].join("\n"),
		);
		expect(mixed.comments.map((c) => c.doc)).toEqual([undefined]);
		plain(["--[[", "\t@param parent Instance -- Where", "\t@param name -- Called", "]]"]);
		plain(["-- @param parent Instance -- Where", "-- @param name -- Called"]);
	});

	it("a comment above something that is not a declaration", () => {
		const src = [
			"--[=[",
			"\t@class Rig",
			"\tHelpers for rigs.",
			"]=]",
			"local Rig = {}",
			"",
			"return Rig",
			"",
		].join("\n");
		expect(imported(src).comments.every((c) => c.doc === undefined)).toBe(true);
		expect(compiled(src).code).toBe(src);
	});
});

describe("Verbatim", () => {
	it("keeps a Moonwave comment plain unless it comes back exactly as written", () => {
		const script = imported(NEED, "verbatim");
		expect(script.comments.every((c) => c.doc === undefined)).toBe(true);
		expect(compiled(NEED, "verbatim").code).toBe(NEED);
	});

	it("makes a Doc comment of one already in the compiler's order", () => {
		const src = [
			"--[=[",
			"\tDoubles it.",
			"",
			"\t@within Rig",
			"\t@param n number -- What to double",
			"\t@yields",
			"]=]",
			"function Rig.double(n: number)",
			"\tprint(n * 2)",
			"end",
			"",
		].join("\n");
		const script = imported(src, "verbatim");
		expect(script.comments[0].doc).toEqual({ params: { n: "What to double" }, yields: true });
		expect(compiled(src, "verbatim").code).toBe(src);
	});
});

describe("the import report", () => {
	it("counts Doc comments apart from the comments boxed", () => {
		const src = [
			"-- The rig's helpers.",
			"local Rig = {}",
			"",
			"--- Doubles it.",
			"--- @param n number -- What to double",
			"--- @within Maths",
			"local function double(n: number)",
			"\tprint(n * 2)",
			"end",
			"",
			"--[=[",
			"\tSpins it.",
			"",
			"\t@param speed number -- How fast",
			"]=]",
			"function Rig.spin(speed: number)",
			"\tprint(speed)",
			"end",
			"",
			"return Rig",
			"",
		].join("\n");
		const result = importLuau(src, {
			name: "Rig",
			scriptClass: "ModuleScript",
			target: "roblox",
			idPrefix: "t",
			mode: "tidy",
		});
		if (!result.ok) throw new Error(result.error);
		expect(result.script.comments.filter((c) => c.doc)).toHaveLength(2);
		// The three `---` lines are one Doc comment, and not among those boxed.
		expect(result.report.comments).toEqual({ kept: 1, moved: 0, dropped: 0, docs: 2 });
	});
});
