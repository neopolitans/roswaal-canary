/**
 * Naming conventions (GitHub issue #1, syncback phase 3, part A; the author's
 * decisions of 9 Dec 2026): the words of a name and its five styles, the
 * project setting that holds them, names converted as they are entered, a
 * refused conversion, and the services' locals the compiler derives.
 */

import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { addModule, addVariable, updateVariable } from "../src/app/edits.js";
import { convertEnteredNames } from "../src/app/enteredNames.js";
import { store } from "../src/app/store.js";
import { compile } from "../src/core/compiler/index.js";
import {
	convertName,
	isAsTyped,
	isLuauIdentifier,
	isLuauKeyword,
	localCategory,
	looseKey,
	NAME_STYLES,
	type NameRefusal,
	type NameStyle,
	type NamingConfig,
	namingProblem,
	refusal,
	refusalMessage,
	serviceLocal,
	splitWords,
	styleFor,
} from "../src/core/naming.js";
import { createRegistry } from "../src/core/nodes/index.js";
import { defaultConfig, type NodeScript } from "../src/core/schema.js";
import { syncbackDraft } from "../src/core/syncback.js";
import { compileGraph } from "../src/server/compile.js";
import { openProject, parseConfig } from "../src/server/config.js";
import { collectScripts, readScript } from "../src/server/documents.js";
import { outputPathFor } from "../src/server/outputs.js";
import { Builder, body } from "./helpers.js";

const registry = createRegistry();

describe("the words of a name", () => {
	const words = (name: string) => splitWords(name).words;

	it("splits camelCase, PascalCase, snake_case and SCREAMING_SNAKE_CASE", () => {
		expect(words("playerScore")).toEqual(["player", "Score"]);
		expect(words("PlayerScore")).toEqual(["Player", "Score"]);
		expect(words("player_score")).toEqual(["player", "score"]);
		expect(words("PLAYER_SCORE")).toEqual(["PLAYER", "SCORE"]);
		expect(words("score")).toEqual(["score"]);
	});

	it("keeps an acronym together, and starts the next word at its last capital", () => {
		expect(words("HTTPService")).toEqual(["HTTP", "Service"]);
		expect(words("XMLHttpRequest")).toEqual(["XML", "Http", "Request"]);
		expect(words("getHTTP")).toEqual(["get", "HTTP"]);
		expect(words("userID")).toEqual(["user", "ID"]);
		expect(words("iPhone")).toEqual(["i", "Phone"]);
	});

	it("keeps a digit with the word before it", () => {
		expect(words("player2Score")).toEqual(["player2", "Score"]);
		expect(words("Vector3")).toEqual(["Vector3"]);
		expect(words("HTTP2Server")).toEqual(["HTTP2", "Server"]);
		expect(words("utf8string")).toEqual(["utf8string"]);
		expect(words("MAX_HP_2")).toEqual(["MAX", "HP", "2"]);
	});

	it("takes spaces and hyphens as breaks, and keeps the underscores a name starts and ends with", () => {
		expect(words("player score")).toEqual(["player", "score"]);
		expect(words("  max-health ")).toEqual(["max", "health"]);
		expect(splitWords("_unused")).toEqual({ lead: "_", words: ["unused"], trail: "" });
		expect(splitWords("__index")).toEqual({ lead: "__", words: ["index"], trail: "" });
		expect(splitWords("end_")).toEqual({ lead: "", words: ["end"], trail: "_" });
		expect(splitWords("___")).toEqual({ lead: "___", words: [], trail: "" });
	});
});

describe("converting a name", () => {
	const table: [string, Partial<Record<NameStyle, string>>][] = [
		[
			"playerScore",
			{
				PascalCase: "PlayerScore",
				camelCase: "playerScore",
				snake_case: "player_score",
				SCREAMING_SNAKE_CASE: "PLAYER_SCORE",
			},
		],
		[
			"player_score",
			{
				PascalCase: "PlayerScore",
				camelCase: "playerScore",
				snake_case: "player_score",
				SCREAMING_SNAKE_CASE: "PLAYER_SCORE",
			},
		],
		[
			"MAX_HEALTH",
			{
				PascalCase: "MaxHealth",
				camelCase: "maxHealth",
				snake_case: "max_health",
				SCREAMING_SNAKE_CASE: "MAX_HEALTH",
			},
		],
		[
			"HTTPService",
			{
				PascalCase: "HTTPService",
				camelCase: "httpService",
				snake_case: "http_service",
				SCREAMING_SNAKE_CASE: "HTTP_SERVICE",
			},
		],
		[
			"player2Score",
			{
				PascalCase: "Player2Score",
				camelCase: "player2Score",
				snake_case: "player2_score",
				SCREAMING_SNAKE_CASE: "PLAYER2_SCORE",
			},
		],
		[
			"ReplicatedStorage",
			{
				PascalCase: "ReplicatedStorage",
				camelCase: "replicatedStorage",
				snake_case: "replicated_storage",
				SCREAMING_SNAKE_CASE: "REPLICATED_STORAGE",
			},
		],
		["VRService", { PascalCase: "VRService", camelCase: "vrService", snake_case: "vr_service" }],
		["player score", { camelCase: "playerScore", snake_case: "player_score" }],
		["_unused", { PascalCase: "_Unused", camelCase: "_unused", snake_case: "_unused" }],
		["__index", { camelCase: "__index", SCREAMING_SNAKE_CASE: "__INDEX" }],
		["userID", { camelCase: "userID", PascalCase: "UserID", snake_case: "user_id" }],
		["UI", { PascalCase: "UI", camelCase: "ui", snake_case: "ui" }],
		["x", { PascalCase: "X", camelCase: "x", SCREAMING_SNAKE_CASE: "X" }],
	];

	it.each(table)("%s", (name, expected) => {
		for (const [style, out] of Object.entries(expected)) {
			expect(convertName(name, style as NameStyle), style).toBe(out);
		}
	});

	it("leaves a name As typed exactly as it was, spaces and all", () => {
		for (const name of ["player score", " x ", "MAX_hp", "", "2fast"]) {
			expect(convertName(name, "asTyped")).toBe(name);
		}
	});

	it("returns a name with no words as it is", () => {
		expect(convertName("___", "camelCase")).toBe("___");
		expect(convertName("", "snake_case")).toBe("");
	});

	it("gives the same name converted twice as once, in every style", () => {
		const corpus = [
			"playerScore",
			"PlayerScore",
			"player_score",
			"PLAYER_SCORE",
			"HTTPService",
			"XMLHttpRequest",
			"player2Score",
			"MAX_HP_2",
			"iPhone",
			"userID",
			"a1B",
			"aB",
			"_private",
			"end_",
			"max-health value",
			"Vector3",
		];
		for (const style of NAME_STYLES) {
			for (const name of corpus) {
				const once = convertName(name, style);
				expect(convertName(once, style), `${name} in ${style}`).toBe(once);
			}
		}
	});

	it("knows newVariable and new_variable as the same words", () => {
		expect(looseKey("newVariable")).toBe("new_variable");
		expect(looseKey("NEW_VARIABLE")).toBe("new_variable");
		expect(looseKey("newVariable2")).not.toBe(looseKey("newVariable"));
	});
});

describe("a converted name that is refused", () => {
	it("knows Luau's keywords, and that type and continue are names", () => {
		for (const word of ["end", "local", "nil", "function", "then", "until"]) {
			expect(isLuauKeyword(word)).toBe(true);
		}
		expect(isLuauKeyword("type")).toBe(false);
		expect(isLuauKeyword("continue")).toBe(false);
		expect(isLuauIdentifier("playerScore")).toBe(true);
		expect(isLuauIdentifier("_")).toBe(true);
		expect(isLuauIdentifier("2fast")).toBe(false);
		expect(isLuauIdentifier("player score")).toBe(false);
		expect(isLuauIdentifier("end")).toBe(false);
	});

	it("is one that becomes a keyword, or a name its scope already has", () => {
		expect(refusal("End", "end", [])).toEqual({
			typed: "End",
			converted: "end",
			reason: "keyword",
		});
		expect(refusal("player_score", "playerScore", ["playerScore", "x"])).toEqual({
			typed: "player_score",
			converted: "playerScore",
			reason: "taken",
		});
		expect(refusal("player_score", "playerScore", ["x"])).toBeNull();
		// Nothing converted, nothing refused: As typed answers for itself.
		expect(refusal("end", "end", ["end"])).toBeNull();
	});

	it("says what it would have been", () => {
		expect(refusalMessage({ typed: "End", converted: "end", reason: "keyword" })).toBe(
			'"End" would be "end", a Luau keyword.',
		);
		expect(refusalMessage({ typed: "a_b", converted: "aB", reason: "taken" })).toBe(
			'"a_b" would be "aB", which is taken.',
		);
	});
});

describe("the naming setting", () => {
	it("is As typed everywhere by default, with Parameters and Loop variables following Variables", () => {
		expect(isAsTyped(undefined)).toBe(true);
		expect(isAsTyped({})).toBe(true);
		for (const category of [
			"constants",
			"services",
			"modules",
			"variables",
			"parameters",
			"loopVariables",
		] as const) {
			expect(styleFor(undefined, category)).toBe("asTyped");
		}
		const naming: NamingConfig = { variables: "camelCase" };
		expect(styleFor(naming, "parameters")).toBe("camelCase");
		expect(styleFor(naming, "loopVariables")).toBe("camelCase");
		expect(styleFor({ ...naming, parameters: "sameAsVariables" }, "parameters")).toBe("camelCase");
		expect(styleFor({ ...naming, loopVariables: "snake_case" }, "loopVariables")).toBe(
			"snake_case",
		);
		expect(styleFor(naming, "constants")).toBe("asTyped");
		expect(isAsTyped(naming)).toBe(false);
		expect(isAsTyped({ parameters: "PascalCase" })).toBe(false);
	});

	it("makes a const local in a flow a constant only when asked", () => {
		expect(localCategory({}, true)).toBe("variables");
		expect(localCategory({ flowConstants: true }, true)).toBe("constants");
		expect(localCategory({ flowConstants: true }, false)).toBe("variables");
	});

	it("is kept in roswaal.json, checked as it is read", () => {
		expect(parseConfig({ ...defaultConfig() }).naming).toBeUndefined();
		const naming = {
			constants: "SCREAMING_SNAKE_CASE",
			services: "PascalCase",
			modules: "camelCase",
			variables: "camelCase",
			parameters: "sameAsVariables",
			loopVariables: "snake_case",
			flowConstants: true,
		};
		expect(parseConfig({ ...defaultConfig(), naming }).naming).toEqual(naming);
		expect(parseConfig({ ...defaultConfig(), naming: null }).naming).toBeUndefined();
		expect(() => parseConfig({ ...defaultConfig(), naming: "camelCase" })).toThrow(/naming/);
		expect(() => parseConfig({ ...defaultConfig(), naming: { variables: "kebab-case" } })).toThrow(
			/naming/,
		);
		expect(() =>
			parseConfig({ ...defaultConfig(), naming: { constants: "sameAsVariables" } }),
		).toThrow(/constants/);
		expect(() => parseConfig({ ...defaultConfig(), naming: { flowConstants: "yes" } })).toThrow(
			/flowConstants/,
		);
		expect(namingProblem({ parameters: "sameAsVariables", future: 1 })).toBeNull();
	});
});

// ---------------------------------------------------------------------------
// On entry
// ---------------------------------------------------------------------------

const CAMEL: NamingConfig = {
	constants: "SCREAMING_SNAKE_CASE",
	services: "PascalCase",
	modules: "PascalCase",
	variables: "camelCase",
	loopVariables: "snake_case",
};

/** A graph with a variable read by a Get node, a function with a parameter read by a Get Parameter. */
function graph(): NodeScript {
	const b = new Builder("Main");
	b.node("script.begin");
	b.variable("existing_name", "number", { t: "number", v: 0 });
	b.node("variable.get", {
		id: "get",
		config: { variable: "v_existing_name", name: "existing_name", type: "number" },
	});
	b.node("function.entry", {
		id: "fn",
		config: { name: "heal", params: [{ name: "amount", type: "number" }] },
	});
	b.node("function.getParam", {
		id: "param",
		config: { function: "fn", param: "amount", type: "number" },
	});
	b.node("local.declare", { id: "local", config: { const: true } });
	b.lit("local", "name", { t: "string", v: "first_hit" });
	b.node("local.get", { id: "getLocal", config: { local: "local", name: "first_hit" } });
	b.node("flow.forEach", { id: "loop", config: { keyName: "k" } });
	return b.build({ modules: [{ id: "m1", name: "greeter", specifier: "./greeter" }] });
}

const nodeOf = (s: NodeScript, id: string) => s.nodes.find((n) => n.id === id)!;

describe("names converted as they are entered", () => {
	it("converts a renamed variable and the name its Get node caches", () => {
		const before = graph();
		const after = updateVariable(before, "v_existing_name", { name: "hit points" });
		const { script, refused } = convertEnteredNames(before, after, CAMEL);
		expect(refused).toBeNull();
		expect(script.variables[0].name).toBe("hitPoints");
		expect(nodeOf(script, "get").config?.name).toBe("hitPoints");
	});

	it("leaves every name the edit did not touch as it is", () => {
		const before = graph();
		// The variable is snake_case under a camelCase convention, and stays so.
		const after = { ...before, nodes: before.nodes.map((n) => ({ ...n, x: n.x + 10 })) };
		const { script } = convertEnteredNames(before, after, CAMEL);
		expect(script).toBe(after);
		expect(script.variables[0].name).toBe("existing_name");
	});

	it("converts a variable made a constant to the Constants style", () => {
		const before = graph();
		const after = updateVariable(before, "v_existing_name", { const: true });
		const { script } = convertEnteredNames(before, after, CAMEL);
		expect(script.variables[0].name).toBe("EXISTING_NAME");
		expect(nodeOf(script, "get").config?.name).toBe("EXISTING_NAME");
	});

	it("converts an added variable and module", () => {
		const before = graph();
		let after = addVariable(before, "max_speed").script;
		after = addModule(after, "util_belt", "./util").script;
		const { script } = convertEnteredNames(before, after, CAMEL);
		expect(script.variables.map((v) => v.name)).toEqual(["existing_name", "maxSpeed"]);
		expect(script.modules?.map((m) => m.name)).toEqual(["greeter", "UtilBelt"]);
	});

	it("repoints a Get Parameter when its parameter's name converts", () => {
		const before = graph();
		const typed = {
			...before,
			nodes: before.nodes.map((n) =>
				n.id === "fn"
					? { ...n, config: { ...n.config, params: [{ name: "heal_amount", type: "number" }] } }
					: n.id === "param"
						? { ...n, config: { ...n.config, param: "heal_amount" } }
						: n,
			),
		};
		const { script } = convertEnteredNames(before, typed, CAMEL);
		expect(nodeOf(script, "fn").config?.params).toEqual([{ name: "healAmount", type: "number" }]);
		expect(nodeOf(script, "param").config?.param).toBe("healAmount");
	});

	it("does not take deleting a parameter for renaming the next", () => {
		const b = new Builder();
		b.node("function.entry", {
			id: "fn",
			config: {
				params: [
					{ name: "first", type: "any" },
					{ name: "second_one", type: "any" },
				],
			},
		});
		const before = b.build();
		const after = {
			...before,
			nodes: before.nodes.map((n) => ({
				...n,
				config: { ...n.config, params: [{ name: "second_one", type: "any" }] },
			})),
		};
		expect(convertEnteredNames(before, after, CAMEL).script).toBe(after);
	});

	it("names a loop's variables in the Loop variables style, Same as Variables unless given one", () => {
		const before = graph();
		const typed = {
			...before,
			nodes: before.nodes.map((n) =>
				n.id === "loop"
					? { ...n, config: { ...n.config, keyName: "userId", valueName: "Part" } }
					: n,
			),
		};
		const loop = (naming: NamingConfig) =>
			nodeOf(convertEnteredNames(before, typed, naming).script, "loop").config;
		expect(loop(CAMEL)).toMatchObject({ keyName: "user_id", valueName: "part" });
		expect(loop({ variables: "PascalCase" })).toMatchObject({
			keyName: "UserId",
			valueName: "Part",
		});
	});

	it("names a const Declare Local as a variable, unless flow constants are on", () => {
		const before = graph();
		const typed = {
			...before,
			nodes: before.nodes.map((n) =>
				n.id === "local" ? { ...n, literals: { name: { t: "string" as const, v: "lastHit" } } } : n,
			),
		};
		const off = convertEnteredNames(before, typed, CAMEL).script;
		expect(nodeOf(off, "local").literals?.name).toEqual({ t: "string", v: "lastHit" });
		const on = convertEnteredNames(before, typed, { ...CAMEL, flowConstants: true }).script;
		expect(nodeOf(on, "local").literals?.name).toEqual({ t: "string", v: "LAST_HIT" });
		// Its Get Local shows the name it reads.
		expect(nodeOf(on, "getLocal").config?.name).toBe("LAST_HIT");
	});

	it("refuses a name that converts into one its scope has, and never renumbers", () => {
		const before = addVariable(graph(), "hitPoints").script;
		const id = before.variables[0].id;
		const after = updateVariable(before, id, { name: "hit_points" });
		const { script, refused } = convertEnteredNames(before, after, CAMEL);
		expect(refused).toEqual({ typed: "hit_points", converted: "hitPoints", reason: "taken" });
		expect(script).toBe(before);
	});

	it("refuses a name that converts into a Luau keyword", () => {
		const before = graph();
		const after = updateVariable(before, "v_existing_name", { name: "End" });
		expect(convertEnteredNames(before, after, CAMEL).refused).toEqual({
			typed: "End",
			converted: "end",
			reason: "keyword",
		});
	});

	it("refuses two names entered together that would become one", () => {
		// A paste, say: `addVariable` itself would number the second.
		const before = graph();
		const speed = (id: string, name: string) => ({
			id,
			name,
			type: "number",
			default: { t: "number" as const, v: 0 },
		});
		const after = {
			...before,
			variables: [...before.variables, speed("a", "top_speed"), speed("b", "TopSpeed")],
		};
		expect(convertEnteredNames(before, after, CAMEL).refused?.reason).toBe("taken");
	});

	it("never converts an imported graph's names, nor anything As typed", () => {
		const before = { ...graph(), asWritten: true as const };
		const after = updateVariable(before, "v_existing_name", { name: "hit points" });
		expect(convertEnteredNames(before, after, CAMEL).script).toBe(after);
		const plain = graph();
		const renamed = updateVariable(plain, "v_existing_name", { name: "hit points" });
		expect(convertEnteredNames(plain, renamed, undefined).script).toBe(renamed);
		expect(convertEnteredNames(plain, renamed, { parameters: "sameAsVariables" }).script).toBe(
			renamed,
		);
	});

	it("chooses a fresh default name no style turns into one already taken", () => {
		const s = addVariable(graph(), "new_variable").script;
		const added = addVariable(s);
		expect(added.script.variables.at(-1)?.name).toBe("newVariable2");
		const before = added.script;
		const again = addVariable(before);
		expect(convertEnteredNames(before, again.script, CAMEL).refused).toBeNull();
	});
});

describe("names entered through the store", () => {
	const refusals: NameRefusal[] = [];
	beforeEach(() => {
		store.closeAll();
		store.setLocked(false);
		refusals.length = 0;
		store.setNaming(CAMEL, (r) => refusals.push(r));
		store.open("Main.nodescript", graph());
	});
	const current = () => store.getSnapshot().script!;

	it("converts a one-step edit, as one step of undo", () => {
		store.edit((s) => updateVariable(s, "v_existing_name", { name: "hit_points" }));
		expect(current().variables[0].name).toBe("hitPoints");
		store.undo();
		expect(current().variables[0].name).toBe("existing_name");
	});

	it("waits for the end of a typing burst, then converts what was typed", () => {
		store.begin();
		for (const typed of ["h", "hit", "hit_", "hit_p", "hit_points"]) {
			store.edit((s) => updateVariable(s, "v_existing_name", { name: typed }));
			expect(current().variables[0].name).toBe(typed);
		}
		store.end();
		expect(current().variables[0].name).toBe("hitPoints");
		store.undo();
		expect(current().variables[0].name).toBe("existing_name");
	});

	it("refuses a collision with a message, and puts the name back", () => {
		store.edit((s) => addVariable(s, "hitPoints").script);
		store.begin();
		store.edit((s) => updateVariable(s, "v_existing_name", { name: "hit_points" }));
		store.end();
		expect(refusals).toEqual([{ typed: "hit_points", converted: "hitPoints", reason: "taken" }]);
		expect(current().variables.map((v) => v.name)).toEqual(["existing_name", "hitPoints"]);
		// A refused one-step edit is not made either.
		store.edit((s) => updateVariable(s, "v_existing_name", { name: "End" }));
		expect(refusals.at(-1)?.reason).toBe("keyword");
		expect(current().variables[0].name).toBe("existing_name");
	});

	it("leaves a pasted loop's variables as copied, and converts one placed", () => {
		store.setNaming({ loopVariables: "PascalCase" });
		const loop = (id: string) => (s: NodeScript) => ({
			...s,
			nodes: [...s.nodes, { id, def: "flow.forEach", x: 0, y: 0 }],
		});
		store.edit(loop("pasted"), { copied: true });
		store.edit(loop("placed"));
		expect(nodeOf(current(), "pasted").config).toBeUndefined();
		expect(nodeOf(current(), "placed").config).toEqual({ keyName: "Key", valueName: "Value" });
	});

	it("keeps the names of a graph's Luau applied back to it", () => {
		store.edit((s) => updateVariable(s, "v_existing_name", { name: "hit_points" }), {
			keepNames: true,
		});
		expect(current().variables[0].name).toBe("hit_points");
		expect(
			store.editDocument("Main.nodescript", (s) =>
				updateVariable(s, "v_existing_name", { name: "max_hp" }),
			),
		).toBe(true);
		expect(current().variables[0].name).toBe("max_hp");
	});

	it("converts nothing once the project is As typed again", () => {
		store.setNaming(undefined);
		store.edit((s) => updateVariable(s, "v_existing_name", { name: "hit points" }));
		expect(current().variables[0].name).toBe("hit points");
	});

	it("refuses a rename to a name already taken, As typed too, and puts the name back", () => {
		store.setNaming(undefined, (r) => refusals.push(r));
		store.edit((s) => addVariable(s).script);
		store.edit((s) => addVariable(s).script);
		const [, first, second] = current().variables;
		store.begin();
		for (const typed of ["n", "newVariable", first.name])
			store.edit((s) => updateVariable(s, second.id, { name: typed }));
		store.end();
		expect(refusals).toEqual([{ typed: first.name, converted: first.name, reason: "taken" }]);
		expect(refusalMessage(refusals[0])).toBe(`"${first.name}" is taken.`);
		expect(current().variables.map((v) => v.name)).toEqual([
			"existing_name",
			first.name,
			second.name,
		]);
	});
});

// ---------------------------------------------------------------------------
// Renames to a taken name, Functions, loops
// ---------------------------------------------------------------------------

describe("a rename to a name its scope has", () => {
	const renameParam = (s: NodeScript, id: string, names: string[]) => ({
		...s,
		nodes: s.nodes.map((n) =>
			n.id === id
				? { ...n, config: { ...n.config, params: names.map((name) => ({ name, type: "any" })) } }
				: n,
		),
	});

	it("is refused for a variable, a module, a function and a parameter, whatever the styles", () => {
		const before = addVariable(graph(), "speed").script;
		for (const naming of [undefined, CAMEL]) {
			const variable = updateVariable(before, "v_existing_name", { name: "speed" });
			expect(convertEnteredNames(before, variable, naming)).toEqual({
				script: before,
				refused: { typed: "speed", converted: "speed", reason: "taken" },
			});
			const module = {
				...before,
				modules: [{ id: "m1", name: "speed", specifier: "./greeter" }],
			};
			// Modules are PascalCase under CAMEL: Speed, a name of its own.
			expect(convertEnteredNames(before, module, naming).refused?.typed).toBe(
				naming ? undefined : "speed",
			);
			const fn = {
				...before,
				nodes: before.nodes.map((n) =>
					n.id === "fn" ? { ...n, config: { ...n.config, name: "speed" } } : n,
				),
			};
			expect(convertEnteredNames(before, fn, naming).refused?.typed).toBe("speed");
		}
		const two = renameParam(graph(), "fn", ["amount", "target"]);
		expect(
			convertEnteredNames(two, renameParam(two, "fn", ["amount", "amount"]), undefined),
		).toMatchObject({ refused: { typed: "amount", reason: "taken" } });
	});

	it("takes a declared service's local for the name the file gives it: the style's, or its own as written", () => {
		const made = addVariable({ ...graph(), services: ["Players"] }, "speed").script;
		const naming: NamingConfig = { services: "camelCase" };
		const rename = (s: NodeScript, name: string) =>
			convertEnteredNames(s, updateVariable(s, "v_existing_name", { name }), naming).refused;
		// Made in Roswaal, the service's local is `players`.
		expect(rename(made, "players")).toMatchObject({ reason: "taken" });
		expect(rename(made, "Players")).toBeNull();
		// Written as written it is `Players`, whatever the style: `players`
		// was refused as taken, and `Players` let through beside the service.
		const imported: NodeScript = { ...made, asWritten: true };
		expect(body(compile(imported, registry, { serviceStyle: "camelCase" }).code)).toContain(
			'local Players = game:GetService("Players")',
		);
		expect(rename(imported, "players")).toBeNull();
		expect(rename(imported, "Players")).toMatchObject({ reason: "taken" });
		// A local the graph gives the service is neither's to derive.
		const named = { ...imported, serviceNames: { Players: "PlayerList" } };
		expect(rename(named, "Players")).toBeNull();
	});

	it("is refused in an imported graph too", () => {
		const before = { ...addVariable(graph(), "speed").script, asWritten: true as const };
		const after = updateVariable(before, "v_existing_name", { name: "speed" });
		expect(convertEnteredNames(before, after, undefined).refused?.reason).toBe("taken");
	});

	it("leaves a graph that has two of a name already, and a parameter added beside one", () => {
		const before = graph();
		const twins = {
			...before,
			variables: [...before.variables, { ...before.variables[0], id: "v_twin" }],
		};
		const moved = { ...twins, nodes: twins.nodes.map((n) => ({ ...n, x: n.x + 1 })) };
		expect(convertEnteredNames(twins, moved, undefined).refused).toBeNull();
		// The compiler numbers the second, as it always has.
		expect(body(compile(twins, registry).code)).toMatch(/local existing_name2\b/);
		const one = renameParam(graph(), "fn", ["arg2"]);
		const added = renameParam(one, "fn", ["arg2", "arg2"]);
		expect(convertEnteredNames(one, added, undefined).refused).toBeNull();
	});
});

describe("the Functions convention", () => {
	it("is As typed unless set, and kept in roswaal.json", () => {
		expect(styleFor(undefined, "functions")).toBe("asTyped");
		expect(styleFor({ variables: "snake_case" }, "functions")).toBe("asTyped");
		expect(isAsTyped({ functions: "camelCase" })).toBe(false);
		expect(parseConfig({ ...defaultConfig(), naming: { functions: "PascalCase" } }).naming).toEqual(
			{ functions: "PascalCase" },
		);
		expect(() =>
			parseConfig({ ...defaultConfig(), naming: { functions: "sameAsVariables" } }),
		).toThrow(/functions/);
	});

	it("names a function as it is entered, and the Get Function that reads it, not one already there", () => {
		const b = new Builder();
		b.node("function.entry", { id: "fn", config: { name: "heal_player", params: [] } });
		b.node("function.get", { id: "get", config: { function: "fn", name: "heal_player" } });
		b.node("function.declareHere", { id: "here", config: { name: "on_hit", params: [] } });
		const before = b.build();
		const naming: NamingConfig = { functions: "PascalCase" };
		const typed = {
			...before,
			nodes: before.nodes.map((n) =>
				n.id === "fn" ? { ...n, config: { ...n.config, name: "heal_all" } } : n,
			),
		};
		const { script } = convertEnteredNames(before, typed, naming);
		expect(nodeOf(script, "fn").config?.name).toBe("HealAll");
		expect(nodeOf(script, "get").config?.name).toBe("HealAll");
		expect(nodeOf(script, "here").config?.name).toBe("on_hit");
		const moved = { ...before, nodes: before.nodes.map((n) => ({ ...n, x: n.x + 1 })) };
		expect(convertEnteredNames(before, moved, naming).script).toBe(moved);
	});
});

describe("a loop's variables", () => {
	const placed = (def: string, naming: NamingConfig) => {
		const before = graph();
		const b = new Builder();
		b.node(def, { id: "new" });
		const after = { ...before, nodes: [...before.nodes, ...b.build().nodes] };
		return nodeOf(convertEnteredNames(before, after, naming).script, "new").config ?? {};
	};

	it("are named in the Loop variables style when a loop is placed, or Variables' when unset", () => {
		expect(placed("flow.forEach", { loopVariables: "PascalCase" })).toEqual({
			keyName: "Key",
			valueName: "Value",
		});
		expect(placed("flow.forEach", { variables: "SCREAMING_SNAKE_CASE" })).toEqual({
			keyName: "KEY",
			valueName: "VALUE",
		});
		expect(placed("flow.forIndex", { loopVariables: "PascalCase" })).toEqual({
			keyName: "I",
			valueName: "Value",
		});
		expect(placed("flow.forRange", { loopVariables: "PascalCase" })).toEqual({ keyName: "I" });
		// Their own words already: nothing is written.
		expect(placed("flow.forEach", { loopVariables: "camelCase" })).toEqual({});
		// A loop already in the graph keeps its blank names.
		expect(nodeOf(graph(), "loop").config).toEqual({ keyName: "k" });
	});

	it("are left as copied in a loop pasted or duplicated, blank or named", () => {
		const before = graph();
		const copies = [
			{ id: "blank", def: "flow.forEach", x: 0, y: 0 },
			{ id: "named", def: "flow.forEach", x: 0, y: 0, config: { keyName: "part_id" } },
			{ id: "counted", def: "flow.forRange", x: 0, y: 0, label: "lap_no" },
		];
		const after = { ...before, nodes: [...before.nodes, ...copies] };
		const naming: NamingConfig = { loopVariables: "PascalCase" };
		// Placed from the palette, each is entered: `Key, Value`, `PartId`, `LapNo`.
		const placed = convertEnteredNames(before, after, naming).script;
		expect(nodeOf(placed, "blank").config).toEqual({ keyName: "Key", valueName: "Value" });
		expect(nodeOf(placed, "named").config).toEqual({ keyName: "PartId", valueName: "Value" });
		expect(nodeOf(placed, "counted").label).toBe("LapNo");
		// Copied, each is written as the loop it copies.
		const copied = convertEnteredNames(before, after, naming, { copied: true });
		expect(copied.refused).toBeNull();
		expect(copied.script.nodes).toEqual(after.nodes);
		// A name typed into the copy afterwards is entered, as any is.
		const typed = {
			...copied.script,
			nodes: copied.script.nodes.map((n) =>
				n.id === "blank" ? { ...n, config: { keyName: "each_part" } } : n,
			),
		};
		const entered = convertEnteredNames(copied.script, typed, naming).script;
		expect(nodeOf(entered, "blank").config).toEqual({ keyName: "EachPart" });
		// Anything else a paste brings is entered still.
		const withLocal = {
			...before,
			nodes: [
				...after.nodes,
				{
					id: "pasted",
					def: "local.declare",
					x: 0,
					y: 0,
					literals: { name: { t: "string" as const, v: "hit_count" } },
				},
			],
		};
		const both = convertEnteredNames(
			before,
			withLocal,
			{ variables: "camelCase" },
			{ copied: true },
		);
		expect(nodeOf(both.script, "pasted").literals?.name).toEqual({ t: "string", v: "hitCount" });
		expect(nodeOf(both.script, "blank").config).toBeUndefined();
	});

	it("are left alone in a loop already there, whatever is edited afterwards", () => {
		const before = graph();
		const naming: NamingConfig = { loopVariables: "PascalCase", variables: "camelCase" };
		// The loop has `k`, typed before the convention, and a blank value.
		const b = new Builder();
		b.node("debug.print", { id: "added" });
		const edits = [
			updateVariable(before, "v_existing_name", { name: "hit_points" }),
			{ ...before, nodes: [...before.nodes, ...b.build().nodes] },
			{ ...before, nodes: before.nodes.map((n) => (n.id === "loop" ? { ...n, x: 400 } : n)) },
		];
		for (const after of edits) {
			const { script, refused } = convertEnteredNames(before, after, naming);
			expect(refused).toBeNull();
			expect(nodeOf(script, "loop").config).toEqual({ keyName: "k" });
		}
	});

	it("give a For Loop's counter a name of its own, converted as it is entered", () => {
		const b = new Builder();
		const start = b.node("script.begin");
		const loop = b.node("flow.forRange", { id: "count" });
		const print = b.node("debug.print");
		b.link(start, "then", loop, "in");
		b.link(loop, "body", print, "in");
		b.link(loop, "index", print, "value");
		const before = b.build();
		expect(body(compile(before, registry).code)).toContain("for i = 1, 10 do");
		const typed = {
			...before,
			nodes: before.nodes.map((n) =>
				n.id === "count" ? { ...n, config: { keyName: "lap_no" } } : n,
			),
		};
		const { script } = convertEnteredNames(before, typed, { loopVariables: "camelCase" });
		expect(nodeOf(script, "count").config).toEqual({ keyName: "lapNo" });
		const out = body(compile(script, registry).code);
		expect(out).toContain("for lapNo = 1, 10 do");
		expect(out).toContain("print(lapNo)");
	});
});

// ---------------------------------------------------------------------------
// Derived names
// ---------------------------------------------------------------------------

describe("a service's local, as the compiler derives it", () => {
	/** A script fetching Players through a Get Service, and declaring ReplicatedStorage. */
	function services(patch: Partial<NodeScript> = {}): NodeScript {
		const b = new Builder();
		const start = b.node("script.begin");
		const get = b.node("roblox.getService");
		b.lit(get, "service", { t: "string", v: "Players" });
		const print = b.node("debug.print");
		b.link(start, "then", print, "in");
		b.link(get, "service", print, "value");
		return b.build({ services: ["ReplicatedStorage"], ...patch });
	}

	it("is the service's own name As typed", () => {
		const out = body(compile(services(), registry, { serviceStyle: "asTyped" }).code);
		expect(out).toContain('local Players = game:GetService("Players")');
		expect(out).toContain('local ReplicatedStorage = game:GetService("ReplicatedStorage")');
		expect(serviceLocal("Players", undefined)).toBe("Players");
	});

	it("follows the Services style, declared or fetched", () => {
		const out = body(compile(services(), registry, { serviceStyle: "camelCase" }).code);
		expect(out).toContain('local players = game:GetService("Players")');
		expect(out).toContain('local replicatedStorage = game:GetService("ReplicatedStorage")');
		expect(out).toContain("print(players)");
		const snake = body(compile(services(), registry, { serviceStyle: "snake_case" }).code);
		expect(snake).toContain('local replicated_storage = game:GetService("ReplicatedStorage")');
	});

	it("leaves a name the graph gives, and an imported graph's, as they are", () => {
		const named = body(
			compile(services({ serviceNames: { ReplicatedStorage: "RS" } }), registry, {
				serviceStyle: "snake_case",
			}).code,
		);
		expect(named).toContain('local RS = game:GetService("ReplicatedStorage")');
		const imported = body(
			compile(services({ asWritten: true }), registry, { serviceStyle: "snake_case" }).code,
		);
		expect(imported).toContain('local Players = game:GetService("Players")');
	});

	it("is not kept by a graph its Luau is applied back to, so As typed again is the service's own name", () => {
		const graph = { ...services(), target: "roblox" as const };
		const scream = (s: NodeScript) =>
			compile(s, registry, { serviceStyle: "SCREAMING_SNAKE_CASE" });
		const compiled = scream(graph);
		expect(compiled.code).toContain(
			'local REPLICATED_STORAGE = game:GetService("ReplicatedStorage")',
		);
		const draft = compiled.code.replace("print(PLAYERS)", 'print(PLAYERS, "!")');
		const applied = syncbackDraft({
			graph,
			compiled,
			draft,
			registry,
			compile: scream,
			idPrefix: "sync",
		});
		if (!applied.ok) throw new Error(applied.error);
		expect(applied.script.serviceNames).toBeUndefined();
		expect(applied.script.asWritten).toBeUndefined();
		const asTyped = body(compile(applied.script, registry, { serviceStyle: "asTyped" }).code);
		expect(asTyped).toContain('local ReplicatedStorage = game:GetService("ReplicatedStorage")');
		expect(asTyped).toContain('print(Players, "!")');
	});

	it("is kept where the Luau gives it a name of its own", () => {
		const graph = { ...services(), target: "roblox" as const };
		const scream = (s: NodeScript) =>
			compile(s, registry, { serviceStyle: "SCREAMING_SNAKE_CASE" });
		const compiled = scream(graph);
		const draft = compiled.code.replace(
			'local REPLICATED_STORAGE = game:GetService("ReplicatedStorage")',
			'local RS = game:GetService("ReplicatedStorage")',
		);
		const applied = syncbackDraft({
			graph,
			compiled,
			draft,
			registry,
			compile: scream,
			idPrefix: "sync",
		});
		if (!applied.ok) throw new Error(applied.error);
		expect(applied.script.serviceNames).toEqual({ ReplicatedStorage: "RS" });
	});

	/** A made graph with both services declared, a variable printed, and a comment box. */
	function declared(): NodeScript {
		const b = new Builder("Main");
		const start = b.node("script.begin");
		const v = b.variable("count", "number", { t: "number", v: 0 });
		const get = b.node("variable.get", { id: "get", config: { variable: v, name: "count" } });
		const print = b.node("debug.print", { id: "print" });
		b.link(start, "then", print, "in");
		b.link(get, "value", print, "value");
		const graph = b.build({ services: ["ReplicatedStorage", "Players"], target: "roblox" });
		graph.comments = [{ id: "box", x: 0, y: 0, w: 200, h: 100, text: "Counting", color: "ff0000" }];
		return graph;
	}
	const camel = (s: NodeScript) => compile(s, registry, { serviceStyle: "camelCase" });
	const applyCamel = (graph: NodeScript, edit: (code: string) => string) => {
		const compiled = camel(graph);
		const draft = edit(compiled.code);
		expect(draft).not.toBe(compiled.code);
		const applied = syncbackDraft({
			graph,
			compiled,
			draft,
			registry,
			compile: camel,
			idPrefix: "sync",
		});
		if (!applied.ok) throw new Error(applied.error);
		return { ...applied, draft };
	};

	it("is the draft's where an edit has the graph written as written, so the edit is a statement's patch", () => {
		// A local typed in: not a name the Variables style gives, so the graph
		// is written as written from here on. Its services were written
		// `ReplicatedStorage` then, never read as the draft, and the graph was
		// rebuilt, comment boxes and all (the review of 18 Dec 2026).
		const { script, preview, draft } = applyCamel(declared(), (code) =>
			code.replace("print(count)", "local z = 1\nprint(count, z)"),
		);
		expect(preview.level).toBe("statement");
		expect(preview.removed).toEqual([]);
		expect(script.asWritten).toBe(true);
		expect(script.serviceNames).toEqual({
			ReplicatedStorage: "replicatedStorage",
			Players: "players",
		});
		expect(script.comments.map((c) => c.id)).toEqual(["box"]);
		expect(preview.loses.comments).toBe(0);
		// Whatever the style from here on, the file is the one typed.
		const after = compile(script, registry, { serviceStyle: "SCREAMING_SNAKE_CASE" });
		expect(body(after.code)).toBe(body(draft));
	});

	it("is still not kept by a graph an edit leaves as made, though the draft's would write it too", () => {
		const { script, preview } = applyCamel(declared(), (code) =>
			code.replace("print(count)", "print(count, 1)"),
		);
		expect(preview.level).toBe("statement");
		expect(script.asWritten).toBeUndefined();
		expect(script.serviceNames).toBeUndefined();
	});

	it("is the draft's for a service a Get Service fetches too, at the file's level and not a rebuild", () => {
		const graph = { ...services(), target: "roblox" as const };
		const { script, preview } = applyCamel(graph, (code) =>
			code.replace("print(players)", "local z = 1\nprint(players, z)"),
		);
		expect(preview.level).toBe("file");
		expect(script.serviceNames).toEqual({
			ReplicatedStorage: "replicatedStorage",
			Players: "players",
		});
	});

	it("keeps the service's own name where the style's is the file's already, rather than a number", () => {
		const b = new Builder();
		const start = b.node("script.begin");
		const get = b.node("roblox.getService");
		b.lit(get, "service", { t: "string", v: "Workspace" });
		const print = b.node("debug.print");
		b.link(start, "then", print, "in");
		b.link(get, "service", print, "value");
		const out = body(compile(b.build(), registry, { serviceStyle: "camelCase" }).code);
		// `workspace` is Roblox's global.
		expect(out).toContain('local Workspace = game:GetService("Workspace")');
	});
});

describe("the examples, every style As typed", () => {
	const roots: string[] = [];
	afterAll(async () => {
		for (const root of roots) await rm(root, { recursive: true, force: true });
	});

	/** Copied first: the examples are read, never written. */
	async function copied(example: string): Promise<string> {
		const root = await mkdtemp(path.join(os.tmpdir(), "roswaal-naming-"));
		roots.push(root);
		await cp(path.join(import.meta.dirname, "..", "examples", example), root, { recursive: true });
		return root;
	}

	/**
	 * Against the Luau committed beside the demos, which is what they compiled
	 * to before naming conventions; past the header, whose source hash moves
	 * with layout. m103 is compared with itself only: its graphs are edited
	 * locally without always being recompiled.
	 */
	it.each([
		["demo", true],
		["lune-demo", true],
		["m103/graph", false],
	])("%s compiles byte for byte as it did", async (example, againstDisk) => {
		const root = await copied(example);
		const project = await openProject(root);
		const asTyped = {
			...project,
			config: {
				...project.config,
				naming: {
					constants: "asTyped",
					services: "asTyped",
					modules: "asTyped",
					variables: "asTyped",
					parameters: "sameAsVariables",
					loopVariables: "asTyped",
					flowConstants: true,
				} satisfies NamingConfig,
			},
		};
		const graphs = await collectScripts(project);
		expect(graphs.length).toBeGreaterThan(0);
		for (const rel of graphs) {
			const script = await readScript(project, rel);
			const was = compileGraph(project, rel, script, []);
			const now = compileGraph(asTyped, rel, script, []);
			expect(now.code, rel).toBe(was.code);
			if (againstDisk) {
				const written = await readFile(
					path.join(root, outputPathFor(project, rel, now.fileName)),
					"utf8",
				);
				expect(body(now.code), rel).toBe(body(written.replace(/\r\n/g, "\n")));
				expect(now.outputHash, rel).toBe(/roswaal-output: (\w+)/.exec(written)?.[1]);
			}
			// And with no style given at all, as before naming existed.
			expect(compile(script, project.registry, { serviceStyle: undefined }).code).toBe(
				compile(script, project.registry, { serviceStyle: "asTyped" }).code,
			);
		}
	});
});
