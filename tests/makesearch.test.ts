/**
 * "new Part", "make CFrame", "create UDim2", "Enum.Material": a search that
 * asks for a thing to be made, and the rows that make it.
 *
 * The query's reading, the rows offered and their order, and the two nodes
 * behind the rows the library had no node for: Construct and Enum Item.
 */

import { describe, expect, it } from "vitest";

import {
	flattenGroups,
	groupMenu,
	libraryItems,
	type MenuItem,
	type MenuSources,
	makeItems,
	makeMatches,
	makeQuery,
	namedItems,
	searchMenu,
} from "../src/app/menuSearch.js";
import { compile } from "../src/core/compiler/index.js";
import {
	CONSTRUCT,
	CONSTRUCTORS,
	constructorConfig,
	constructorConfigFor,
	constructorText,
	constructPins,
	ENUM_ITEM,
	enumItemPins,
	libraryNodeFor,
	optionalParam,
} from "../src/core/constructors.js";
import { isCreatable } from "../src/core/creatable.js";
import { CURATED, G, GUIDE_SCENES } from "../src/core/docs/examples.js";
import { createRegistry, ZUP_CONVERSIONS } from "../src/core/nodes/index.js";
import { ENGINE } from "../src/core/robloxEngine.js";
import { ENGINE_TYPES, type Literal, type NodeConfig } from "../src/core/schema.js";

const registry = createRegistry();
const made = makeItems(registry, "roblox");
const titles = (rows: readonly MenuItem[] | null) => (rows ?? []).map((row) => row.title);

function sources(): MenuSources {
	return {
		items: libraryItems(registry, "roblox", []),
		services: [],
		lune: [],
		names: namedItems(registry, "roblox"),
		draggedService: [],
		draggedMembers: [],
		made,
	};
}

describe("reading a query that asks for a thing to be made", () => {
	it("takes any of the three verbs, in any case", () => {
		expect(makeQuery("new Part")).toEqual({ name: "part", enumOnly: false });
		expect(makeQuery("Create Part")).toEqual({ name: "part", enumOnly: false });
		expect(makeQuery("  MAKE   CFrame ")).toEqual({ name: "cframe", enumOnly: false });
	});

	it("takes Enum. as asking for an enum, with a verb or without", () => {
		expect(makeQuery("Enum.Material")).toEqual({ name: "material", enumOnly: true });
		expect(makeQuery("make Enum.Material")).toEqual({ name: "material", enumOnly: true });
		expect(makeQuery("new enum.mat")).toEqual({ name: "mat", enumOnly: true });
	});

	it("is no such query without a verb, or with nothing after one", () => {
		for (const query of ["Part", "newton", "new", "new ", "create", "Enum.", "renew part", ""]) {
			expect(makeQuery(query), query).toBeNull();
		}
	});
});

describe("the rows a verb offers", () => {
	it("offers New Instance with the class filled in, whichever verb", () => {
		for (const verb of ["new", "create", "make", "NEW"]) {
			const [first] = makeMatches(`${verb} Part`, made) ?? [];
			expect(first.def.id).toBe("roblox.instanceNew");
			expect(first.literals).toEqual({ className: { t: "string", v: "Part" } });
		}
	});

	it("finds a class from part of its name, the best match first", () => {
		const found = titles(makeMatches("new part", made));
		expect(found[0]).toBe("Part");
		expect(found).toContain("ParticleEmitter");
		expect(found).toContain("MeshPart");
		expect(found.indexOf("ParticleEmitter")).toBeLessThan(found.indexOf("MeshPart"));
	});

	it("offers only the classes Instance.new can make", () => {
		expect(makeMatches("new BasePart", made)).toEqual([]);
		expect(titles(makeMatches("new Players", made))).not.toContain("Players");
		for (const row of made) {
			if (row.made?.kind === "instance") expect(isCreatable(row.made.name)).toBe(true);
		}
	});

	it("offers a datatype's constructors, the library's own node where it has one", () => {
		const vector = makeMatches("new Vector3", made) ?? [];
		expect(vector[0]).toMatchObject({ title: "Vector3.new", def: { id: "roblox.vector3" } });
		expect(titles(vector)).toContain("Vector3.FromAxis");

		const cframe = makeMatches("make CFrame", made) ?? [];
		const lookAt = cframe.find((row) => row.title === "CFrame.lookAt");
		expect(lookAt?.def.id).toBe("cframe.lookAt");
		// Its Up is the optional pin the catalogue says it is.
		expect(lookAt?.def.inputs.find((pin) => pin.id === "up")?.optional).toBe(true);
		const along = cframe.find((row) => row.title === "CFrame.lookAlong");
		expect(along?.def.id).toBe(CONSTRUCT);
		expect(along?.config).toEqual({ datatype: "CFrame", ctor: "lookAlong" });

		expect(titles(makeMatches("create UDim2", made))).toEqual(
			expect.arrayContaining(["UDim2.fromScale", "UDim2.fromOffset", "UDim2.new(x, y)"]),
		);
		const colour = makeMatches("new Color3", made) ?? [];
		expect(colour.slice(0, 4).map((row) => row.def.id)).toEqual([
			"color3.new",
			"roblox.color3",
			"color3.fromHSV",
			"color3.fromHex",
		]);
	});

	it("tells a constructor's signatures apart by their parameters", () => {
		const found = titles(makeMatches("new CFrame", made));
		expect(found).toContain("CFrame.new(pos)");
		expect(found).toContain("CFrame.new(x, y, z)");
		expect(new Set(found).size).toBe(found.length);
	});

	it("finds a constructor written out, from the start of a word of it", () => {
		expect(titles(makeMatches("new CFrame.look", made))).toEqual([
			"CFrame.lookAt",
			"CFrame.lookAlong",
		]);
		expect(titles(makeMatches("make lookAlong", made))).toEqual(["CFrame.lookAlong"]);
		// "ray" is in "Gray", and BrickColor.Gray is no way of making a Ray.
		expect(titles(makeMatches("new Ray", made))).not.toContain("BrickColor.Gray");
	});

	it("offers Enum Item set to the enum, so only the item is left to pick", () => {
		for (const query of ["new Material", "Enum.Material", "make Enum.Material"]) {
			const [first] = makeMatches(query, made) ?? [];
			expect(first, query).toMatchObject({
				title: "Enum.Material",
				def: { id: ENUM_ITEM },
				config: { enum: "Material" },
			});
		}
		// Asked for as an enum, nothing else is offered.
		for (const row of makeMatches("Enum.Part", made) ?? []) expect(row.made?.kind).toBe("enum");
	});

	it("lists what the engine has deprecated last", () => {
		const found = makeMatches("new Material", made) ?? [];
		const first = found.findIndex((row) => row.deprecated);
		expect(first).toBeGreaterThan(0);
		expect(found.slice(first).every((row) => row.deprecated)).toBe(true);
		expect(found[first].title).toBe("Enum.CellMaterial");
	});

	it("has one key per row", () => {
		expect(new Set(made.map((row) => row.key)).size).toBe(made.length);
	});

	it("offers nothing in a Lune graph, which has none of the three nodes", () => {
		expect(makeItems(registry, "lune")).toEqual([]);
	});
});

describe("searching the menu with a verb", () => {
	const all = sources();

	it("ranks the rows that make it first", () => {
		const found = searchMenu("new part", all, undefined);
		expect(found[0]).toMatchObject({ title: "Part", def: { id: "roblox.instanceNew" } });
		const vector = searchMenu("make vector3", all, undefined);
		expect(vector[0].title).toBe("Vector3.new");
		expect(searchMenu("new material", all, undefined)[0].title).toBe("Enum.Material");
	});

	it("keeps a node the query names outright ahead of them", () => {
		expect(searchMenu("create tween", all, undefined)[0].def.id).toBe("tween.create");
		expect(searchMenu("new instance", all, undefined)[0].def.id).toBe("roblox.instanceNew");
	});

	it("lists nothing twice", () => {
		for (const query of ["new part", "new instance", "make cframe", "Enum.Material"]) {
			const keys = searchMenu(query, all, undefined).map((row) => row.key);
			expect(new Set(keys).size, query).toBe(keys.length);
		}
	});

	it("searches as before without a verb", () => {
		const { made: _made, ...before } = all;
		for (const query of ["part", "print", "branch", "for", "==", "replicatedstorage"]) {
			const was = searchMenu(query, before, undefined).map((row) => row.key);
			const now = searchMenu(query, all, undefined).map((row) => row.key);
			// The same rows in the same order; a constructor or an enum of that
			// name is the only addition.
			expect(
				now.filter((key) => !key.startsWith("make:")),
				query,
			).toEqual(was);
		}
		expect(searchMenu("print", all, undefined)[0].def.id).toBe("debug.print");
	});

	it("finds a constructor and an enum by name with no verb at all", () => {
		expect(titles(searchMenu("lookAlong", all, undefined))).toContain("CFrame.lookAlong");
		expect(titles(searchMenu("raycastparams", all, undefined))).toContain("RaycastParams.new");
		expect(titles(searchMenu("keycode", all, undefined))).toContain("Enum.KeyCode");
	});

	it("offers a wire only what can take it", () => {
		const from = {
			ref: { node: "n", pin: "value" },
			side: "in" as const,
			pin: { id: "value", name: "Value", kind: "data" as const, type: "CFrame" },
		};
		const found = searchMenu("new cframe", all, from);
		expect(found.length).toBeGreaterThan(0);
		expect(titles(found)).toContain("CFrame.lookAlong");
		expect(titles(found)).not.toContain("CFrameValue");
	});
});

describe("drawing the rows a verb offers", () => {
	const all = sources();
	/** The rows in the order the menu draws them, under their headings. */
	const drawn = (query: string) =>
		flattenGroups(groupMenu(searchMenu(query, all, undefined), { registry, searching: true }));

	it("leads with the type named outright, before a longer name that starts with it", () => {
		expect(drawn("make Vector3")[0].title).toBe("Vector3.new");
		const vector = titles(drawn("make Vector3"));
		expect(vector.indexOf("Vector3.FromAxis")).toBeLessThan(vector.indexOf("Vector3int16.new"));
		expect(drawn("make CFrame")[0].title).toBe("CFrame.new()");
		expect(drawn("new Part")[0].title).toBe("Part");
		const part = titles(drawn("new Part"));
		expect(part.indexOf("Part")).toBeLessThan(part.indexOf("PartOperation"));
		expect(drawn("make Color3")[0].title).toBe("Color3.new");
		const colour = titles(drawn("make Color3"));
		expect(colour.indexOf("Color3.fromHex")).toBeLessThan(colour.indexOf("Color3Value"));
	});

	it("puts a datatype the library has no node for under a heading of its own", () => {
		const groups = groupMenu(searchMenu("make Vector3", all, undefined), {
			registry,
			searching: true,
		});
		const types = groups.find((group) => group.category === ENGINE_TYPES);
		expect(types?.loose).toEqual([]);
		expect(types?.groups.map((group) => group.sub)).toEqual(["Vector3", "Vector3int16"]);
	});

	it("tags the library's own constructor nodes Roblox, as the Construct rows beside them", () => {
		for (const title of [
			"Vector3.new",
			"CFrame.new(pos)",
			"CFrame.lookAt",
			"CFrame.Angles",
			"CFrame.fromAxisAngle",
		]) {
			const row = made.find((one) => one.title === title);
			expect(row?.def.id, title).not.toBe(CONSTRUCT);
			expect(row?.runtime, title).toBe("roblox");
			expect(row?.runtimeLabel, title).toBe("Roblox");
		}
		expect(made.find((one) => one.title === "CFrame.lookAlong")?.runtime).toBe("roblox");
	});

	it("says what a row named after a class or a service places", () => {
		expect(drawn("new Part")[0].detail).toBe("New Instance");
		const names = namedItems(registry, "roblox");
		expect(names.find((row) => row.title === "Part")?.detail).toBe("New Instance");
		expect(names.find((row) => row.title === "ReplicatedStorage")?.detail).toBe("Get Service");
	});

	it("says the node every verb row places: enums and constructors as instances do", () => {
		expect(drawn("new Material")[0]).toMatchObject({ title: "Enum.Material", detail: "Enum Item" });
		expect(made.find((row) => row.title === "Vector3int16.new")?.detail).toBe("Construct");
		expect(made.find((row) => row.title === "CFrame.lookAt")?.detail).toBe("Look At");
		expect(made.find((row) => row.title === "Vector3.new")?.detail).toBe("Vector3");
		for (const row of made) expect(row.detail, row.title).toBe(row.def.title);
	});
});

describe("every constructor in the catalogue", () => {
	it("is a row", () => {
		const documented = Object.values(ENGINE.datatypes).reduce(
			(count, datatype) => count + datatype.constructors.length,
			0,
		);
		expect(CONSTRUCTORS).toHaveLength(documented);
		const defs = [...registry.values()];
		for (const one of CONSTRUCTORS) {
			const own = libraryNodeFor(one, defs, [ZUP_CONVERSIONS]);
			const key = own ? own.id : `make:${one.datatype}.${one.name}:${one.overload}`;
			expect(
				made.some((row) => row.key === key),
				constructorText(one),
			).toBe(true);
		}
	});

	it("has its parameters as pins, the ones with a default optional", () => {
		for (const one of CONSTRUCTORS) {
			const config = constructorConfig(one);
			const { inputs, outputs } = constructPins(config);
			expect(outputs[0].type).toBe(one.datatype);
			if (one.params.some((p) => p.type === "Tuple" || p.name.endsWith("..."))) continue;
			expect(inputs.map((pin) => pin.optional === true)).toEqual(one.params.map(optionalParam));
			expect(inputs.map((pin) => pin.id)).toEqual(one.params.map((_p, i) => `a${i}`));
		}
		const along = constructPins({ datatype: "CFrame", ctor: "lookAlong" }).inputs;
		expect(along.map((pin) => [pin.name, pin.type, pin.optional === true])).toEqual([
			["at", "Vector3", false],
			["direction", "Vector3", false],
			["up", "Vector3", true],
		]);
	});

	it("covers a signature with a library node only when the pins are the signature's", () => {
		const defs = [...registry.values()];
		const byText = (text: string) => CONSTRUCTORS.find((one) => constructorText(one) === text);
		const node = (text: string) => {
			const one = byText(text);
			return one && libraryNodeFor(one, defs, [ZUP_CONVERSIONS])?.id;
		};
		expect(node("BrickColor.new(name)")).toBe("brickcolor.new");
		// A number is not the name the BrickColor node takes.
		expect(node("BrickColor.new(val)")).toBeUndefined();
		expect(node("CFrame.new(pos)")).toBe("cframe.new");
		expect(node("CFrame.new(x, y, z)")).toBeUndefined();
		// The Z-up conversions write Vector3.new and are not it.
		expect(node("Vector3.new(x?, y?, z?)")).toBe("roblox.vector3");
		expect(
			node(
				"TweenInfo.new(time?, easingStyle?, easingDirection?, repeatCount?, reverses?, delayTime?)",
			),
		).toBe("tweeninfo.new");
	});

	it("reads back what the picker lists, and what is typed past it", () => {
		expect(constructorConfigFor("CFrame.new(x, y, z)")).toEqual({
			datatype: "CFrame",
			ctor: "new",
			overload: 3,
		});
		expect(constructorConfigFor("Thing.make")).toEqual({ datatype: "Thing", ctor: "make" });
		expect(constructorConfigFor("not a call")).toBeUndefined();
	});
});

/** A graph that prints one pure node's result, and the builder to add to it. */
function printing(def: string, given: { config?: NodeConfig; literals?: Record<string, Literal> }) {
	const g = new G();
	const begin = g.node("script.begin");
	const value = g.node(def, given);
	const print = g.node("debug.print");
	g.link(begin, "then", print, "in").link(value, "result", print, "value");
	return { g, value, print };
}

function compiled(node: { def: string; config?: NodeConfig; literals?: Record<string, Literal> }) {
	const result = compile(printing(node.def, node).g.out(), registry);
	return {
		code: result.code,
		errors: result.diagnostics.filter((d) => d.severity === "error").map((d) => d.message),
		warnings: result.diagnostics.filter((d) => d.severity === "warning").map((d) => d.message),
	};
}

describe("Construct", () => {
	it("writes the call, leaving off an optional argument nobody set", () => {
		const vectors = {
			a0: { t: "raw" as const, v: "Vector3.zero" },
			a1: { t: "raw" as const, v: "Vector3.xAxis" },
		};
		const config = { datatype: "CFrame", ctor: "lookAlong" };
		expect(compiled({ def: CONSTRUCT, config, literals: vectors }).code).toContain(
			"print(CFrame.lookAlong(Vector3.zero, Vector3.xAxis))",
		);
		const up = { ...vectors, a2: { t: "raw" as const, v: "Vector3.zAxis" } };
		expect(compiled({ def: CONSTRUCT, config, literals: up }).code).toContain(
			"CFrame.lookAlong(Vector3.zero, Vector3.xAxis, Vector3.zAxis)",
		);
	});

	it("writes an enum argument typed by name as the enum's item", () => {
		const config = { datatype: "CFrame", ctor: "fromEulerAngles" };
		const pins = constructPins(config).inputs;
		expect(pins[3]).toMatchObject({ name: "order", type: "string", optional: true });
		expect(pins[3].options).toContain("YXZ");
		const literals = { a3: { t: "string" as const, v: "YXZ" } };
		expect(compiled({ def: CONSTRUCT, config, literals }).code).toContain(
			"CFrame.fromEulerAngles(0, 0, 0, Enum.RotationOrder.YXZ)",
		);
		expect(compiled({ def: CONSTRUCT, config }).code).toContain("CFrame.fromEulerAngles(0, 0, 0)");
	});

	it("takes a constructor this build has not heard of, with its argument count", () => {
		const made = compiled({
			def: CONSTRUCT,
			config: { datatype: "Thing", ctor: "make", args: 1 },
			literals: { a0: { t: "number", v: 4 } },
		});
		expect(made.errors).toEqual([]);
		expect(made.code).toContain("print(Thing.make(4))");
	});

	it("is an error until a constructor is chosen", () => {
		expect(compiled({ def: CONSTRUCT }).errors[0]).toContain("no constructor chosen");
	});

	it("is made once when it is read twice", () => {
		const { g, value, print } = printing(CONSTRUCT, {
			config: { datatype: "RaycastParams", ctor: "new" },
		});
		const again = g.node("debug.print");
		g.link(print, "then", again, "in").link(value, "result", again, "value");
		const code = compile(g.out(), registry).code;
		expect(code.match(/RaycastParams\.new\(\)/g)).toHaveLength(1);
	});
});

describe("Enum Item", () => {
	it("offers the enum's items, the first as its starting value", () => {
		const { inputs, outputs } = enumItemPins({ enum: "Material" });
		expect(inputs[0].options).toContain("Neon");
		expect(inputs[0].default).toEqual({ t: "string", v: inputs[0].options?.[0] });
		expect(outputs[0].type).toBe("Enum.Material");
	});

	it("writes the item", () => {
		const neon = compiled({
			def: ENUM_ITEM,
			config: { enum: "Material" },
			literals: { item: { t: "string", v: "Neon" } },
		});
		expect(neon.errors).toEqual([]);
		expect(neon.code).toContain("print(Enum.Material.Neon)");
	});

	it("is an error with no enum, and warns of an item the enum has not got", () => {
		expect(compiled({ def: ENUM_ITEM }).errors[0]).toContain("no enum chosen");
		const wrong = compiled({
			def: ENUM_ITEM,
			config: { enum: "Material" },
			literals: { item: { t: "string", v: "Custard" } },
		});
		expect(wrong.errors).toEqual([]);
		expect(wrong.warnings[0]).toContain("no item called Custard");
	});
});

describe("the documentation's scenes", () => {
	it("compile, and say what the page says they do", () => {
		const guide = compile(GUIDE_SCENES.construct(), registry);
		expect(guide.diagnostics).toEqual([]);
		expect(guide.code).toContain("emitter.Lifetime = NumberRange.new(1, 5)");
		expect(guide.code).toContain("emitter.Shape = Enum.ParticleEmitterShape.Sphere");
		expect(compile(CURATED[CONSTRUCT](), registry).code).toContain("print(NumberRange.new(1, 5))");
		expect(compile(CURATED[ENUM_ITEM](), registry).code).toContain("print(Enum.Material.Neon)");
	});
});
