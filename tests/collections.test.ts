/**
 * Collections: `CollectionService:CreateCollection`, the Collection it gives
 * back, and Collection Callback.
 *
 * The callbacks are written into `collections.ts` by hand from Roblox's
 * documentation, so each one's exact Luau is asserted here, literally: a test
 * that read the table to check the table would pass after a wrong edit to it.
 */

import { describe, expect, it } from "vitest";

import { addNode, connect, disconnectInput, setLiteral } from "../src/app/edits.js";
import { nodeColor } from "../src/app/palette.js";
import {
	collectionClassInto,
	collectionOrigin,
	expectedCallbackParams,
} from "../src/core/collectionLookup.js";
import { queryClass } from "../src/core/collectionQuery.js";
import {
	COLLECTION_CALLBACKS,
	callbackFromPath,
	callbackName,
	callbackParams,
} from "../src/core/collections.js";
import { compile } from "../src/core/compiler/index.js";
import { compileLogic, defaultLogic } from "../src/core/compiler/logic.js";
import { GUIDE_SCENES } from "../src/core/docs/examples.js";
import { servicesPage } from "../src/core/docs/pages/services.js";
import { bindsParameters } from "../src/core/functionBody.js";
import { importLuau } from "../src/core/import/fromLuau.js";
import { nodeGlyph } from "../src/core/nodeGlyphs.js";
import { continuesEnclosingBlock, HANDLER_NODES } from "../src/core/nodes/flow.js";
import { createRegistry, nodeTitle, resolveNodePins } from "../src/core/nodes/index.js";
import { LOGIC_NODES, type LogicShape } from "../src/core/nodes/logic.js";
import { ENGINE } from "../src/core/robloxEngine.js";
import { ENGINE_TYPES, type NodeConfig } from "../src/core/schema.js";
import { serviceMethod } from "../src/core/serviceCalls.js";
import { Builder, body } from "./helpers.js";

const registry = createRegistry();

type Result = {
	diagnostics: { severity: string; message: string; node?: string; attention?: boolean }[];
};

function errors(result: Result): string[] {
	return result.diagnostics.filter((d) => d.severity === "error").map((d) => d.message);
}

function warnings(result: Result): string[] {
	return result.diagnostics.filter((d) => d.severity === "warning").map((d) => d.message);
}

/** Script Start, then Create Collection on a typed query, its result named. */
function collection(b: Builder, query: string | undefined = "Part.KillBrick", name = "killBricks") {
	const start = b.node("script.begin");
	const create = b.node("roblox.serviceCall", {
		config: { service: "CollectionService", method: "CreateCollection", resultName: name },
	});
	if (query !== undefined) b.lit(create, "a0", { t: "string", v: query });
	b.link(start, "then", create, "in");
	return create;
}

/** A Collection Callback after `after`, on `create`'s collection, its instance printed. */
function callback(b: Builder, create: string, after: string, config: NodeConfig): string {
	const node = b.node("collection.callback", { config });
	b.link(after, "then", node, "in").link(create, "result", node, "collection");
	return node;
}

/** The Luau one callback compiles to, after the two lines that make the collection. */
function emitted(config: NodeConfig): string {
	const b = new Builder();
	const create = collection(b);
	const node = callback(b, create, create, config);
	const print = b.node("debug.print");
	b.link(node, "body", print, "in").link(node, "p0", print, "value");
	const out = compile(b.build(), registry);
	expect(errors(out)).toEqual([]);
	const lines = body(out.code).split("\n");
	expect(lines.slice(0, 4)).toEqual([
		`local CollectionService = game:GetService("CollectionService")`,
		"",
		`local killBricks: Collection = CollectionService:CreateCollection("Part.KillBrick")`,
		"",
	]);
	return lines.slice(4).join("\n");
}

const PART = { name: "instance", type: "Part" };
const STEP = [PART, { name: "deltaTime", type: "number" }];

describe("the registry", () => {
	it("reaches Create Collection as a Service Function giving a Collection", () => {
		const method = serviceMethod("CollectionService", "CreateCollection");
		expect(method?.returns).toBe("Collection");
		const def = registry.get("roblox.serviceCall")!;
		const pins = resolveNodePins(def, { service: "CollectionService", method: "CreateCollection" });
		expect(pins.inputs.map((p) => [p.id, p.type ?? "exec", p.optional === true])).toEqual([
			["in", "exec", false],
			["service", "Instance", false],
			["a0", "string", false],
			["a1", "Instance", true],
		]);
		expect(pins.outputs.find((p) => p.id === "result")?.type).toBe("Collection");
	});

	// The author's ask (4 Dec 2026): the callback as the header, what the node is beneath.
	it("heads a callback with its name, Collection Callback beneath", () => {
		const def = registry.get("collection.callback")!;
		const shown = (config: NodeConfig) => [
			nodeTitle(def, { id: "n", def: def.id, x: 0, y: 0, config }),
			def.subtitle?.(config),
		];
		expect(shown({ callback: "added" })).toEqual(["On Added", "Collection Callback"]);
		expect(shown({ callback: "heartbeat" })).toEqual(["On Heartbeat", "Collection Callback"]);
		expect(shown({ callback: "event", member: "Touched" })).toEqual([
			"On Touched",
			"Collection Callback",
		]);
		expect(shown({ callback: "property", member: "Color" })).toEqual([
			"On Color Changed",
			"Collection Callback",
		]);
		expect(shown({ callback: "attribute", member: "Health" })).toEqual([
			"On Health Attribute Changed",
			"Collection Callback",
		]);
		// Events keep Roblox's names as written; a property's change is spaced,
		// so Humanoid's HealthChanged event and its Health property differ.
		const title = (config: NodeConfig) => shown(config)[0];
		expect(title({ callback: "event", member: "TouchEnded" })).toBe("On TouchEnded");
		expect(title({ callback: "event", member: "AncestryChanged" })).toBe("On AncestryChanged");
		expect(title({ callback: "preRender" })).toBe("On PreRender");
		expect(title({ callback: "event", member: "HealthChanged" })).toBe("On HealthChanged");
		expect(title({ callback: "property", member: "Health" })).toBe("On Health Changed");
		// A callback that takes a name, with none yet: what the node is, and nothing beneath.
		expect(shown({ callback: "event" })).toEqual(["Collection Callback", undefined]);
	});

	it("has Collection Callback among the events, for Roblox", () => {
		const def = registry.get("collection.callback")!;
		expect(def.title).toBe("Collection Callback");
		expect(def.category).toBe("Events");
		expect(def.targets).toEqual(["roblox"]);
		expect(nodeGlyph(def)).toBe("events");
		expect(nodeColor(def)).toBe(nodeColor(registry.get("event.on")!));
	});

	it("starts as Added, handed the instance", () => {
		const def = registry.get("collection.callback")!;
		const pins = resolveNodePins(def, undefined);
		expect(pins.inputs.map((p) => [p.id, p.type ?? "exec"])).toEqual([
			["in", "exec"],
			["collection", "Collection"],
		]);
		expect(pins.outputs.map((p) => [p.id, p.name, p.type ?? "exec"])).toEqual([
			["then", "", "exec"],
			["body", "Body", "exec"],
			["p0", "instance", "Instance"],
		]);
		const placed = addNode(new Builder().build(), def, 0, 0);
		expect(placed.script.nodes[0].config).toEqual({
			callback: "added",
			params: [{ name: "instance", type: "Instance" }],
		});
	});

	it("gives a pin per thing the callback is handed", () => {
		const def = registry.get("collection.callback")!;
		const outputs = (config: NodeConfig) =>
			resolveNodePins(def, config)
				.outputs.filter((p) => p.kind === "data")
				.map((p) => [p.id, p.name, p.type]);
		expect(outputs({ callback: "heartbeat", params: STEP })).toEqual([
			["p0", "instance", "Part"],
			["p1", "deltaTime", "number"],
		]);
		expect(
			outputs({
				callback: "event",
				member: "Touched",
				params: [PART, { name: "otherPart", type: "BasePart" }],
			}),
		).toEqual([
			["p0", "instance", "Part"],
			["p1", "otherPart", "BasePart"],
		]);
	});

	it("binds its parameters as a handler does, and carries on from Then", () => {
		expect(HANDLER_NODES.has("collection.callback")).toBe(true);
		expect(bindsParameters("collection.callback")).toBe(true);
		expect(continuesEnclosingBlock("collection.callback", "then")).toBe(true);
		expect(continuesEnclosingBlock("collection.callback", "body")).toBe(false);
		expect(continuesEnclosingBlock("collection.forEach", "completed")).toBe(true);
		expect(continuesEnclosingBlock("collection.forEach", "body")).toBe(false);
	});

	it("has the datatype's own properties and methods as Engine Types nodes", () => {
		const ids = [...registry.values()]
			.filter((def) => def.category === ENGINE_TYPES && def.subcategory === "Collection")
			.map((def) => def.id);
		expect(ids).toEqual([
			"collection.count",
			"collection.forEach",
			"collection.enabled",
			"collection.setEnabled",
			"collection.query",
			"collection.root",
			"collection.destroy",
		]);
		for (const id of ids) expect(registry.get(id)!.targets, id).toEqual(["roblox"]);
		// Each is one of the catalogue's, so a renamed member fails here.
		const datatype = ENGINE.datatypes.Collection;
		expect(datatype.properties.map((p) => p.name)).toEqual(["Enabled", "Query", "Root"]);
		expect(datatype.methods.map((m) => m.name)).toEqual(["Destroy", "ForEach", "GetCount"]);
	});

	it("names every callback the documentation does, once", () => {
		expect(
			COLLECTION_CALLBACKS.map((rule) => [rule.kind, rule.luau, rule.noYield === true]),
		).toEqual([
			["added", "OnAdded", false],
			["removed", "OnRemoved", false],
			["heartbeat", "OnHeartbeat", true],
			["preRender", "OnPreRender", true],
			["preAnimation", "OnPreAnimation", true],
			["preSimulation", "OnPreSimulation", true],
			["postSimulation", "OnPostSimulation", true],
			["event", "On", false],
			["property", "OnPropertyChanged.", false],
			["attribute", "OnAttributeChanged.", false],
		]);
	});
});

describe("what each callback compiles to", () => {
	const fn = (header: string) => [header, "\tprint(instance)", "end"].join("\n");

	it("Added and Removed", () => {
		expect(emitted({ callback: "added", params: [PART] })).toBe(
			fn("function killBricks.OnAdded(instance: Part)"),
		);
		expect(emitted({ callback: "removed", params: [PART] })).toBe(
			fn("function killBricks.OnRemoved(instance: Part)"),
		);
	});

	it("the five RunService steps, each with deltaTime", () => {
		const steps = {
			heartbeat: "OnHeartbeat",
			preRender: "OnPreRender",
			preAnimation: "OnPreAnimation",
			preSimulation: "OnPreSimulation",
			postSimulation: "OnPostSimulation",
		};
		for (const [kind, name] of Object.entries(steps)) {
			expect(emitted({ callback: kind, params: STEP }), kind).toBe(
				fn(`function killBricks.${name}(instance: Part, deltaTime: number)`),
			);
		}
	});

	it("an event, with the event's own arguments", () => {
		expect(
			emitted({
				callback: "event",
				member: "Touched",
				params: [PART, { name: "otherPart", type: "BasePart" }],
			}),
		).toBe(fn("function killBricks.OnTouched(instance: Part, otherPart: BasePart)"));
	});

	it("a property and an attribute, after a dot", () => {
		expect(emitted({ callback: "property", member: "Color", params: [PART] })).toBe(
			fn("function killBricks.OnPropertyChanged.Color(instance: Part)"),
		);
		expect(emitted({ callback: "attribute", member: "MyAttribute", params: [PART] })).toBe(
			fn("function killBricks.OnAttributeChanged.MyAttribute(instance: Part)"),
		);
	});

	it("carries on after the callback, in the block it sits in", () => {
		const b = new Builder();
		const create = collection(b);
		const added = callback(b, create, create, { callback: "added", params: [PART] });
		const removed = callback(b, create, added, { callback: "removed", params: [PART] });
		const print = b.node("debug.print");
		b.link(removed, "then", print, "in");
		expect(body(compile(b.build(), registry).code).split("\n").slice(4)).toEqual([
			"function killBricks.OnAdded(instance: Part)",
			"end",
			"",
			"function killBricks.OnRemoved(instance: Part)",
			"end",
			"",
			`print("Hello")`,
		]);
	});

	it("names an unnamed collection `collection`", () => {
		const b = new Builder();
		const start = b.node("script.begin");
		const create = b.node("roblox.serviceCall", {
			config: { service: "CollectionService", method: "CreateCollection" },
		});
		b.lit(create, "a0", { t: "string", v: "Model.Enemy" });
		b.link(start, "then", create, "in");
		callback(b, create, create, {
			callback: "added",
			params: [{ name: "instance", type: "Model" }],
		});
		expect(body(compile(b.build(), registry).code)).toContain(
			[
				`local collection: Collection = CollectionService:CreateCollection("Model.Enemy")`,
				"",
				"function collection.OnAdded(instance: Model)",
			].join("\n"),
		);
	});

	it("gives a collection wired in as a value a local to hang the callback on", () => {
		const b = new Builder();
		const start = b.node("script.begin");
		const create = b.node("roblox.serviceValue", {
			config: { service: "CollectionService", method: "CreateCollection" },
		});
		b.lit(create, "a0", { t: "string", v: "Part" });
		const node = b.node("collection.callback", { config: { callback: "added", params: [PART] } });
		b.link(start, "then", node, "in").link(create, "result", node, "collection");
		const out = compile(b.build(), registry);
		expect(errors(out)).toEqual([]);
		expect(body(out.code)).toContain(
			[
				`local collection = CollectionService:CreateCollection("Part")`,
				"",
				"function collection.OnAdded(instance: Part)",
			].join("\n"),
		);
	});

	it("never fetches a service nobody placed", () => {
		// CollectionService is there because Create Collection is. A callback
		// on a collection that came from somewhere else brings no service.
		const b = new Builder();
		const fn = b.node("function.entry", {
			config: { name: "watch", params: [{ name: "doors", type: "Collection" }], returns: [] },
		});
		const param = b.node("function.getParam", {
			config: { function: fn, param: "doors", type: "Collection" },
		});
		const node = b.node("collection.callback", {
			config: { callback: "heartbeat", params: [{ name: "instance", type: "Instance" }] },
		});
		b.link(fn, "then", node, "in").link(param, "value", node, "collection");
		const out = compile(b.build(), registry);
		expect(errors(out)).toEqual([]);
		expect(out.code).not.toContain("GetService");
		expect(out.code).toContain("function doors.OnHeartbeat(instance: Instance)");
	});

	it("says so when nothing is wired in, or no name is picked", () => {
		const unwired = new Builder();
		const start = unwired.node("script.begin");
		const node = unwired.node("collection.callback", { config: { callback: "added", params: [] } });
		unwired.link(start, "then", node, "in");
		expect(errors(compile(unwired.build(), registry)).join("\n")).toMatch(/needs a Collection/);

		for (const [kind, what] of [
			["event", "an event"],
			["property", "a property"],
			["attribute", "an attribute"],
		]) {
			const b = new Builder();
			const create = collection(b);
			callback(b, create, create, { callback: kind, params: [PART] });
			expect(errors(compile(b.build(), registry)).join("\n"), kind).toContain(`needs ${what}`);
		}
	});

	it("refuses a name Luau cannot write there", () => {
		const b = new Builder();
		const create = collection(b);
		callback(b, create, create, { callback: "property", member: "Back Surface", params: [PART] });
		expect(errors(compile(b.build(), registry)).join("\n")).toMatch(/not a name Luau will take/);
	});
});

describe("the Collection's own nodes", () => {
	it("count, for each, the three properties and destroy", () => {
		const b = new Builder();
		const create = collection(b, "Model.Door", "doors");
		const each = b.node("collection.forEach");
		const inEach = b.node("debug.print");
		const print = b.node("debug.print", { config: { args: 3 } });
		const off = b.node("collection.setEnabled");
		const destroy = b.node("collection.destroy");
		b.lit(off, "enabled", { t: "boolean", v: false });
		b.link(create, "then", each, "in")
			.link(each, "body", inEach, "in")
			.link(each, "instance", inEach, "value")
			.link(each, "completed", print, "in")
			.link(print, "then", off, "in")
			.link(off, "then", destroy, "in");
		const pins = ["value", "a0", "a1", "a2"];
		["collection.count", "collection.enabled", "collection.query", "collection.root"].forEach(
			(id, i) => {
				const read = b.node(id);
				b.link(create, "result", read, "collection").link(read, "result", print, pins[i]);
			},
		);
		for (const node of [each, off, destroy]) b.link(create, "result", node, "collection");

		const out = compile(b.build(), registry);
		expect(errors(out)).toEqual([]);
		expect(body(out.code).split("\n").slice(3)).toEqual([
			"doors:ForEach(function(instance)",
			"\tprint(instance)",
			"end)",
			"print(doors:GetCount(), doors.Enabled, doors.Query, doors.Root)",
			"doors.Enabled = false",
			"doors:Destroy()",
		]);
	});
});

describe("the class a query names", () => {
	it("is the class its selector starts with", () => {
		expect(queryClass("Part.KillBrick")).toBe("Part");
		expect(queryClass("BasePart#DodgeBall[CanCollide = true][$Thrown = true]")).toBe("BasePart");
		expect(queryClass("Model.Enemy[$Health = 1]")).toBe("Model");
		expect(queryClass("  MeshPart:has(> .SwordPart)")).toBe("MeshPart");
	});

	it("is nothing where the query names none", () => {
		expect(queryClass(":not([$OnFire])")).toBeUndefined();
		expect(queryClass("#Dog.Scruffy")).toBeUndefined();
		expect(queryClass(".KillBrick")).toBeUndefined();
		expect(queryClass("")).toBeUndefined();
		// Not a class the catalogue has: a tag name is not taken for one.
		expect(queryClass("KillBrick")).toBeUndefined();
	});

	it("is the matched instance's, the last of a chain", () => {
		expect(queryClass("Model#Wall > Part#Brick")).toBe("Part");
		expect(queryClass("Model#Tree >> Part.Leaf")).toBe("Part");
		expect(queryClass("Folder > .Tagged")).toBeUndefined();
		// A `>` inside a pseudo-class or a filter is not the chain's.
		expect(queryClass("BasePart.FireBall:in-radius(10, Model:has(> Part#HumanoidRootPart))")).toBe(
			"BasePart",
		);
		expect(queryClass("Part[Transparency > 0.5]")).toBe("Part");
		expect(queryClass('Part[Name = "a > b, c"]')).toBe("Part");
	});

	it("is one class only when every selector of a union agrees", () => {
		expect(queryClass("Part.A, Part.B")).toBe("Part");
		expect(queryClass("Part, Folder")).toBeUndefined();
		expect(queryClass("Part, .Tagged")).toBeUndefined();
	});

	it("types the instance from a query typed into Create Collection", () => {
		const b = new Builder();
		const create = collection(b, "Part.KillBrick");
		const node = callback(b, create, create, { callback: "event", member: "Touched" });
		const script = b.build();
		expect(collectionClassInto(script, node)).toBe("Part");
		expect(expectedCallbackParams({ script }, script.nodes.find((n) => n.id === node)!)).toEqual([
			{ name: "instance", type: "Part" },
			{ name: "otherPart", type: "BasePart" },
		]);
	});

	it("is Instance for a query wired in, or one that names no class", () => {
		const wired = new Builder();
		const create = collection(wired, "Part.KillBrick");
		const query = wired.node("value.string");
		wired.link(query, "result", create, "a0");
		const node = callback(wired, create, create, { callback: "heartbeat" });
		const script = wired.build();
		expect(collectionClassInto(script, node)).toBeUndefined();
		expect(expectedCallbackParams({ script }, script.nodes.find((n) => n.id === node)!)).toEqual([
			{ name: "instance", type: "Instance" },
			{ name: "deltaTime", type: "number" },
		]);

		const classless = new Builder();
		const made = collection(classless, ":not([$OnFire])");
		const added = callback(classless, made, made, { callback: "added" });
		expect(collectionClassInto(classless.build(), added)).toBeUndefined();
	});

	it("follows the collection through a knot, a local and a variable given once", () => {
		const b = new Builder();
		const create = collection(b, "Model.Enemy");
		const variable = b.variable("enemies", "any", { t: "nil" });
		const init = b.node("variable.init", { config: { variable, name: "enemies" } });
		const get = b.node("variable.get", { config: { variable, name: "enemies" } });
		const knot = b.node("flow.reroute");
		const node = b.node("collection.callback", { config: { callback: "added" } });
		b.link(create, "then", init, "in")
			.link(create, "result", init, "value")
			.link(init, "then", node, "in")
			.link(get, "value", knot, "in")
			.link(knot, "out", node, "collection");
		expect(collectionClassInto(b.build(), node)).toBe("Model");
		expect(collectionOrigin(b.build(), node).key).toBe(`node:${create}`);

		// Set again, the variable may hold another collection by then.
		const set = b.node("variable.set", { config: { variable, name: "enemies" } });
		b.link(node, "then", set, "in");
		expect(collectionClassInto(b.build(), node)).toBeUndefined();
		expect(collectionOrigin(b.build(), node).key).toBeUndefined();
	});

	it("retypes a callback's instance when its collection is wired, or the query typed", () => {
		const b = new Builder();
		const create = collection(b, "Part.KillBrick");
		const node = b.node("collection.callback", {
			config: { callback: "added", params: callbackParams("added", undefined) },
		});
		const typeOf = (script: { nodes: { id: string; config?: NodeConfig }[] }) =>
			(script.nodes.find((n) => n.id === node)!.config!.params as { type?: string }[])[0].type;
		expect(typeOf(b.build())).toBe("Instance");

		const wired = connect(
			b.build(),
			registry,
			{ node: create, pin: "result" },
			{ node, pin: "collection" },
		);
		expect(typeOf(wired)).toBe("Part");
		expect(
			resolveNodePins(
				registry.get("collection.callback")!,
				wired.nodes.find((n) => n.id === node)!.config,
			).outputs.find((p) => p.id === "p0")?.type,
		).toBe("Part");

		const retyped = setLiteral(wired, create, "a0", { t: "string", v: "Model.Enemy" });
		expect(typeOf(retyped)).toBe("Model");
		const classless = setLiteral(retyped, create, "a0", { t: "string", v: ".Enemy" });
		expect(typeOf(classless)).toBe("Instance");

		// Cut loose, it is on no collection the graph can name.
		const cut = disconnectInput(retyped, { node, pin: "collection" });
		expect(typeOf(cut)).toBe("Instance");
	});

	it("leaves a type the author gave the instance", () => {
		const b = new Builder();
		const create = collection(b, "Part.KillBrick");
		const node = b.node("collection.callback", {
			config: { callback: "added", params: [{ name: "brick", type: "Part & { Owner: Player }" }] },
		});
		const wired = connect(
			b.build(),
			registry,
			{ node: create, pin: "result" },
			{ node, pin: "collection" },
		);
		expect(wired.nodes.find((n) => n.id === node)!.config!.params).toEqual([
			{ name: "brick", type: "Part & { Owner: Player }" },
		]);
	});
});

describe("what Roblox refuses, as warnings", () => {
	const flagged = (result: Result, node: string) =>
		result.diagnostics.filter((d) => d.node === node && d.severity === "warning" && d.attention);

	it("the same callback assigned twice on one collection", () => {
		const b = new Builder();
		const create = collection(b);
		const touched = { callback: "event", member: "Touched", params: [PART] };
		const first = callback(b, create, create, touched);
		const second = callback(b, create, first, touched);
		const other = callback(b, create, second, { callback: "added", params: [PART] });
		const out = compile(b.build(), registry);
		expect(errors(out)).toEqual([]);
		expect(flagged(out, first)).toEqual([]);
		expect(flagged(out, other)).toEqual([]);
		expect(flagged(out, second).map((d) => d.message)).toEqual([
			"OnTouched is already assigned on this collection, and Roblox allows it once. " +
				"Move this Body into the other node.",
		]);
	});

	it("sees the same collection through a variable", () => {
		const b = new Builder();
		const create = collection(b);
		const variable = b.variable("bricks", "any", { t: "nil" });
		const init = b.node("variable.init", { config: { variable, name: "bricks" } });
		const get = b.node("variable.get", { config: { variable, name: "bricks" } });
		b.link(create, "then", init, "in").link(create, "result", init, "value");
		const first = b.node("collection.callback", { config: { callback: "added", params: [PART] } });
		const second = b.node("collection.callback", { config: { callback: "added", params: [PART] } });
		b.link(init, "then", first, "in")
			.link(first, "then", second, "in")
			.link(get, "value", first, "collection")
			.link(create, "result", second, "collection");
		expect(flagged(compile(b.build(), registry), second)).toHaveLength(1);
	});

	it("not the same callback on two collections, nor two callbacks on one", () => {
		const b = new Builder();
		const bricks = collection(b, "Part.KillBrick", "killBricks");
		const doors = b.node("roblox.serviceCall", {
			config: { service: "CollectionService", method: "CreateCollection", resultName: "doors" },
		});
		b.lit(doors, "a0", { t: "string", v: "Model.Door" });
		b.link(bricks, "then", doors, "in");
		const first = callback(b, bricks, doors, { callback: "added", params: [PART] });
		const second = callback(b, doors, first, { callback: "added", params: [PART] });
		callback(b, doors, second, { callback: "property", member: "Name", params: [PART] });
		const third = b.node("collection.callback", {
			config: { callback: "attribute", member: "Name", params: [PART] },
		});
		b.link(doors, "result", third, "collection");
		expect(warnings(compile(b.build(), registry)).filter((m) => m.includes("already"))).toEqual([]);
	});

	it("a wait inside a RunService callback", () => {
		const b = new Builder();
		const create = collection(b);
		const beat = callback(b, create, create, { callback: "heartbeat", params: STEP });
		const wait = b.node("task.wait");
		b.link(beat, "body", wait, "in");
		const out = compile(b.build(), registry);
		expect(flagged(out, wait).map((d) => d.message)).toEqual([
			'"Wait" yields, and OnHeartbeat cannot. Take it out of this Body, or run it in a New Thread.',
		]);
	});

	it("a yielding service call, a yielding value and code that waits, in every step", () => {
		for (const kind of [
			"heartbeat",
			"preRender",
			"preAnimation",
			"preSimulation",
			"postSimulation",
		]) {
			const b = new Builder();
			const create = collection(b);
			const step = callback(b, create, create, { callback: kind, params: STEP });
			const call = b.node("roblox.serviceCall", {
				config: { service: "Players", method: "GetNameFromUserIdAsync" },
			});
			const print = b.node("debug.print");
			const child = b.node("event.wait");
			const code = b.node("code.custom");
			b.lit(code, "code", { t: "raw", v: "task.wait(1)" });
			b.link(step, "body", call, "in")
				.link(call, "then", print, "in")
				.link(print, "then", child, "in")
				.link(child, "then", code, "in");
			const out = compile(b.build(), registry);
			for (const node of [call, child, code])
				expect(flagged(out, node), `${kind} ${node}`).toHaveLength(1);
			expect(flagged(out, print), kind).toEqual([]);
		}
	});

	it("not a wait in Added, after the callback, or in a thread of its own", () => {
		const b = new Builder();
		const create = collection(b);
		const added = callback(b, create, create, { callback: "added", params: [PART] });
		const inAdded = b.node("task.wait");
		const beat = callback(b, create, added, { callback: "heartbeat", params: STEP });
		const thread = b.node("task.thread");
		const inThread = b.node("task.wait");
		const after = b.node("task.wait");
		b.link(added, "body", inAdded, "in")
			.link(beat, "body", thread, "in")
			.link(thread, "body", inThread, "in")
			.link(beat, "then", after, "in");
		expect(warnings(compile(b.build(), registry)).filter((m) => m.includes("yields"))).toEqual([]);
	});

	it("a wait inside For Each in Collection", () => {
		const b = new Builder();
		const create = collection(b);
		const each = b.node("collection.forEach");
		const wait = b.node("task.wait");
		b.link(create, "then", each, "in")
			.link(create, "result", each, "collection")
			.link(each, "body", wait, "in");
		expect(flagged(compile(b.build(), registry), wait).map((d) => d.message)).toEqual([
			'"Wait" yields, and For Each in Collection cannot. Take it out of this Body, or run it in a New Thread.',
		]);
	});

	it("an event or a property the query's class does not have", () => {
		const b = new Builder();
		const create = collection(b, "Folder.Bin");
		const touched = callback(b, create, create, {
			callback: "event",
			member: "Touched",
			params: [PART],
		});
		const misspelt = callback(b, create, touched, {
			callback: "event",
			member: "Tuched",
			params: [PART],
		});
		const color = callback(b, create, misspelt, {
			callback: "property",
			member: "Color",
			params: [PART],
		});
		const name = callback(b, create, color, {
			callback: "property",
			member: "Name",
			params: [PART],
		});
		const child = callback(b, create, name, {
			callback: "event",
			member: "ChildAdded",
			params: [PART],
		});
		const out = compile(b.build(), registry);
		expect(errors(out)).toEqual([]);
		expect(flagged(out, touched).map((d) => d.message)).toEqual([
			`Folder has no event "Touched", so this never runs. Pick one of Folder's in the Inspector.`,
		]);
		expect(flagged(out, misspelt).map((d) => d.message)).toEqual([
			`No class has an event "Tuched", so Roblox refuses the callback. Pick one of Folder's in the Inspector.`,
		]);
		expect(flagged(out, color).map((d) => d.message)).toEqual([
			`Folder has no property "Color", so this never runs. Pick one of Folder's in the Inspector.`,
		]);
		// Inherited members are the class's too.
		expect(flagged(out, name)).toEqual([]);
		expect(flagged(out, child)).toEqual([]);
	});

	it("nothing about a member where the class is not known", () => {
		const b = new Builder();
		const create = collection(b, ".KillBrick");
		callback(b, create, create, { callback: "event", member: "Tuched", params: [PART] });
		expect(warnings(compile(b.build(), registry)).filter((m) => m.includes("Tuched"))).toEqual([]);
	});

	it("a deprecated event, as every node on one is", () => {
		const b = new Builder();
		const create = collection(b, "Part");
		const node = callback(b, create, create, {
			callback: "event",
			member: "LocalSimulationTouched",
			params: [PART],
		});
		expect(flagged(compile(b.build(), registry), node).map((d) => d.message)).toEqual([
			'"Part.LocalSimulationTouched" is deprecated. This event is deprecated in favor of BasePart.Touched.',
		]);
	});
});

describe("importing callbacks", () => {
	const SOURCE = [
		`local CollectionService = game:GetService("CollectionService")`,
		"",
		`local killBricks = CollectionService:CreateCollection("Part.KillBrick")`,
		"",
		"function killBricks.OnTouched(brick: Part, otherPart: BasePart)",
		"\tprint(brick, otherPart)",
		"end",
		"",
		"function killBricks.OnAdded(part)",
		"\tprint(part.Name)",
		"end",
		"",
		"function killBricks.OnHeartbeat(part, deltaTime)",
		"\tprint(deltaTime)",
		"end",
		"",
		"function killBricks.OnPropertyChanged.Color(part)",
		"\tprint(part)",
		"end",
		"",
		"function killBricks.OnAttributeChanged.MyAttribute(part)",
		"\tprint(part)",
		"end",
		"",
		"killBricks:ForEach(function(part)",
		"\tprint(part)",
		"end)",
		"print(killBricks:GetCount())",
		"killBricks:Destroy()",
		"",
	].join("\n");

	function imported(source: string, locals: "variable" | "local" = "variable") {
		const result = importLuau(source, {
			name: "KillBricks",
			scriptClass: "Script",
			target: "roblox",
			idPrefix: "t",
			locals,
		});
		if (!result.ok) throw new Error(result.error);
		return result;
	}

	it("makes a Collection Callback of each form", () => {
		const { script, report } = imported(SOURCE);
		expect(report.asCode).toEqual([]);
		expect(
			script.nodes
				.filter((n) => n.def === "collection.callback")
				.map(({ config }) => ({
					callback: config?.callback,
					...(config?.member !== undefined ? { member: config.member } : {}),
					params: config?.params,
				})),
		).toEqual([
			{
				callback: "event",
				member: "Touched",
				params: [
					{ name: "brick", type: "Part" },
					{ name: "otherPart", type: "BasePart" },
				],
			},
			{ callback: "added", params: [{ name: "part" }] },
			{ callback: "heartbeat", params: [{ name: "part" }, { name: "deltaTime" }] },
			{ callback: "property", member: "Color", params: [{ name: "part" }] },
			{ callback: "attribute", member: "MyAttribute", params: [{ name: "part" }] },
		]);
		const defs = script.nodes.map((n) => n.def);
		expect(defs).toContain("collection.forEach");
		expect(defs).toContain("collection.count");
		expect(defs).toContain("collection.destroy");
	});

	it("compiles back to the Luau it came from", () => {
		for (const locals of ["variable", "local"] as const) {
			const out = compile(imported(SOURCE, locals).script, registry);
			expect(out.diagnostics, locals).toEqual([]);
			expect(`${body(out.code)}\n`, locals).toBe(SOURCE);
		}
	});

	it("knows the instance's class from the query, for what its body reads", () => {
		// `part.Name` is a Get Property on a Part only if the importer knew.
		const { script } = imported(SOURCE);
		const added = script.nodes.find(
			(n) => n.def === "collection.callback" && n.config?.callback === "added",
		)!;
		expect(collectionClassInto(script, added.id)).toBe("Part");
	});

	it("leaves a function on a table that is not a Collection as it was", () => {
		const { script } = imported(
			[
				"local Handlers = {}",
				"",
				"function Handlers.OnAdded(part)",
				"\tprint(part)",
				"end",
				"",
			].join("\n"),
		);
		expect(script.nodes.map((n) => n.def)).not.toContain("collection.callback");
		expect(script.nodes.map((n) => n.def)).toContain("function.declareHere");
	});

	it("leaves what is not a callback's name, and a method, to Declare Function", () => {
		const { script } = imported(
			[
				`local CollectionService = game:GetService("CollectionService")`,
				`local doors = CollectionService:CreateCollection("Model.Door")`,
				"",
				"function doors.helper(part)",
				"\tprint(part)",
				"end",
				"",
				"function doors:OnAdded(part)",
				"\tprint(part)",
				"end",
				"",
			].join("\n"),
		);
		expect(script.nodes.map((n) => n.def)).not.toContain("collection.callback");
	});

	it("reads a callback's name from the names after the collection", () => {
		expect(callbackFromPath(["OnAdded"])).toEqual({ callback: "added" });
		expect(callbackFromPath(["OnPostSimulation"])).toEqual({ callback: "postSimulation" });
		expect(callbackFromPath(["OnTouched"])).toEqual({ callback: "event", member: "Touched" });
		expect(callbackFromPath(["OnPropertyChanged", "Color"])).toEqual({
			callback: "property",
			member: "Color",
		});
		expect(callbackFromPath(["OnAttributeChanged", "Health"])).toEqual({
			callback: "attribute",
			member: "Health",
		});
		expect(callbackFromPath(["helper"])).toBeUndefined();
		expect(callbackFromPath(["OnPropertyChanged"])).toBeUndefined();
		expect(callbackFromPath(["OnTouched", "Extra"])).toBeUndefined();
		// And back again: what the importer reads is what the node writes.
		expect(callbackName({ callback: "event", member: "Touched" })).toBe("OnTouched");
		expect(callbackName({ callback: "property", member: "Color" })).toBe("OnPropertyChanged.Color");
		expect(callbackName({ callback: "attribute" })).toBeUndefined();
	});
});

describe("in a custom node's logic", () => {
	it("compiles to a template that assigns the callback on the node's input", () => {
		const logicRegistry = createRegistry(LOGIC_NODES);
		const shape: LogicShape = {
			pure: false,
			inputs: [{ id: "collection", name: "collection", type: "Collection" }],
			outputs: [],
		};
		const b = new Builder();
		for (const node of defaultLogic(shape).nodes) {
			b.node(node.def, { id: node.id, config: node.config });
		}
		const node = b.node("collection.callback", {
			config: { callback: "added", params: [{ name: "instance", type: "Instance" }] },
		});
		const print = b.node("debug.print");
		b.link("logic-inputs", "then", node, "in")
			.link(node, "then", "logic-outputs", "in")
			.link("logic-inputs", "collection", node, "collection")
			.link(node, "body", print, "in")
			.link(node, "p0", print, "value");
		const graph = b.build();
		const result = compileLogic({ nodes: graph.nodes, links: graph.links }, shape, logicRegistry);
		expect(result.errors).toEqual([]);
		expect(result.targets).toEqual(["roblox"]);
		expect(result.compilesTo).toEqual({
			kind: "statement",
			template: "function $in.collection.OnAdded(instance: Instance)\n\tprint(instance)\nend",
		});
	});
});

describe("the guide's example", () => {
	it("compiles to the Luau printed under it", () => {
		const out = compile(GUIDE_SCENES.collection(), registry);
		expect(out.diagnostics).toEqual([]);
		const page = servicesPage({ registry } as Parameters<typeof servicesPage>[0]);
		const at = page.blocks.findIndex((b) => b.t === "h" && b.text === "Collections");
		expect(at).toBeGreaterThan(-1);
		const sample = page.blocks.slice(at).find((b) => b.t === "code");
		expect(sample?.t === "code" && sample.text).toBe(body(out.code));
	});
});
