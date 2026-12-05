/**
 * A Collection's query: read, checked, and turned into the callbacks the
 * palette offers for what it matches.
 *
 * The grammar is Roblox's, from the documentation of `Collection` and of
 * `Instance:QueryDescendants`; every example those two pages give is here,
 * and has to read clean.
 */

import { describe, expect, it } from "vitest";

import { addNode, connect, landingPins, setConfig } from "../src/app/edits.js";
import {
	collectionItems,
	draggedCollectionHeading,
	groupMenu,
	type MenuItem,
	pickerCollectionItems,
	searchMenu,
	selectedCollectionWire,
	type WireFrom,
} from "../src/app/menuSearch.js";
import { pickerHeadings, score as pickerScore } from "../src/app/NodePicker.jsx";
import { collectionQueryFrom, collectionQueryInto } from "../src/core/collectionLookup.js";
import { callbackPresets, presetHeading } from "../src/core/collectionPresets.js";
import {
	analyseQuery,
	parseQuery,
	type QueryFilter,
	queryClass,
} from "../src/core/collectionQuery.js";
import { compile } from "../src/core/compiler/index.js";
import { createRegistry, resolveNodePins } from "../src/core/nodes/index.js";
import type { NodeConfig, PinDef } from "../src/core/schema.js";
import { Builder } from "./helpers.js";

const registry = createRegistry();

/** What is wrong with a query, as `start-end message`. */
function problems(query: string): string[] {
	return analyseQuery(query).problems.map((p) => `${p.start}-${p.end} ${p.message}`);
}

/** The text a problem points at. */
function marked(query: string): string[] {
	return analyseQuery(query).problems.map((p) => query.slice(p.start, p.end));
}

describe("the grammar", () => {
	it("reads a class, a tag, a name and filters as one compound", () => {
		const query = "BasePart#DodgeBall.Thrown[CanCollide = true][$Speed >= 10]";
		const { selectors, problems: found } = parseQuery(query);
		expect(found).toEqual([]);
		expect(selectors).toHaveLength(1);
		const compound = selectors[0].steps[0].compound;
		expect(compound.className).toBe("BasePart");
		expect(compound.classSpan).toEqual({ start: 0, end: 8 });
		expect(compound.filters.map((f) => [f.kind, f.name, query.slice(f.start, f.end)])).toEqual([
			["name", "DodgeBall", "#DodgeBall"],
			["tag", "Thrown", ".Thrown"],
			["property", "CanCollide", "[CanCollide = true]"],
			["attribute", "Speed", "[$Speed >= 10]"],
		]);
		const filters = compound.filters as Extract<QueryFilter, { op?: string }>[];
		expect(filters.slice(2).map((f) => [f.op, f.value])).toEqual([
			["=", "true"],
			[">=", "10"],
		]);
	});

	it("reads an attribute with no value, and values in either quotes", () => {
		const { selectors, problems: found } = parseQuery(
			`[$OnFire][Name = "Red Door"][$Kind = 'a, b']`,
		);
		expect(found).toEqual([]);
		expect(selectors[0].steps[0].compound.filters).toMatchObject([
			{ kind: "attribute", name: "OnFire" },
			{ kind: "property", name: "Name", op: "=", value: "Red Door" },
			{ kind: "attribute", name: "Kind", op: "=", value: "a, b" },
		]);
	});

	it("reads both combinators, and one that opens a selector", () => {
		const { selectors } = parseQuery("Model#Tree >> Folder > Part.Leaf");
		expect(selectors[0].steps.map((s) => [s.combinator, s.compound.className])).toEqual([
			[undefined, "Model"],
			[">>", "Folder"],
			[">", "Part"],
		]);
		expect(parseQuery("> Part.Apple").selectors[0].steps[0].combinator).toBe(">");
		expect(parseQuery(">> SpotLight.Red").selectors[0].steps[0].combinator).toBe(">>");
		expect(problems("> Part.Apple")).toEqual([]);
	});

	it("reads a union, each selector with its span", () => {
		const query = "MeshPart.SwordPart , MeshPart[$OnFire = true]";
		const { selectors } = parseQuery(query);
		expect(selectors.map((s) => query.slice(s.start, s.end))).toEqual([
			"MeshPart.SwordPart",
			"MeshPart[$OnFire = true]",
		]);
	});

	it("reads the three pseudo-classes, nested", () => {
		const { selectors, problems: found } = parseQuery(
			"Model.FireBall:in-radius(10, Model:has(> Part#HumanoidRootPart)):not(.Spent, .Cold)",
		);
		expect(found).toEqual([]);
		const filters = selectors[0].steps[0].compound.filters;
		expect(filters.map((f) => f.kind)).toEqual(["tag", "pseudo", "pseudo"]);
		const [radius, not] = filters.filter(
			(f): f is Extract<QueryFilter, { kind: "pseudo" }> => f.kind === "pseudo",
		);
		expect([radius.name, radius.studs, radius.selectors.length]).toEqual(["in-radius", 10, 1]);
		const has = radius.selectors[0].steps[0].compound.filters[0];
		expect(has).toMatchObject({ kind: "pseudo", name: "has" });
		expect([not.name, not.selectors.length]).toEqual(["not", 2]);
	});

	it("reads every example the documentation gives without complaint", () => {
		const documented = [
			"Part",
			"#Dog.Scruffy",
			"BasePart#DodgeBall[CanCollide = true][$Thrown = true]",
			"Model#Wall > Part#Brick",
			"Model#Tree >> Part.Leaf",
			":not([$OnFire])",
			"MeshPart:has(> .SwordPart)",
			"BasePart.FireBall:in-radius(10, Model:has(> Part#HumanoidRootPart))",
			"Part.MyTag",
			"Part:has(> Part#Handle)",
			"MeshPart",
			".Fruit",
			"#RedTree",
			"[CanCollide = false]",
			"[$FuelCapacity]",
			"[$FuelCapacity = 75]",
			"Model.Apple[$Variety = Fuji][$Flavor = 4]",
			"Model > .SwordPart",
			"> Part.Apple",
			"Model >> [$OnFire = true]",
			"MeshPart.SwordPart, MeshPart[$OnFire = true]",
			":not(SpotLight)",
			":not(SpotLight, PointLight)",
			":not(Model > .SwordPart)",
			":has(Tool)",
			"MeshPart:has(> :not(SurfaceAppearance, Texture))",
			"Model.FireBall:in-radius(10, Model:has(> Part#HumanoidRootPart))",
			"SpotLight.Red",
			">> SpotLight.Red",
		];
		for (const query of documented) expect(problems(query), query).toEqual([]);
	});
});

describe("what is wrong with a query", () => {
	it("an empty one, and an empty branch of a union", () => {
		expect(problems("")).toEqual(["0-0 The query is empty. Type one, such as Part.KillBrick."]);
		expect(problems("   ")).toHaveLength(1);
		const comma =
			"Nothing is on one side of this comma. Add a selector there, or remove the comma.";
		expect(problems("Part,")).toEqual([`4-5 ${comma}`]);
		expect(problems(",Part")).toEqual([`0-1 ${comma}`]);
		expect(problems("Part,,Model")).toEqual([`5-6 ${comma}`]);
	});

	it("a combinator with nothing after it, and two together", () => {
		expect(problems("Part >")).toEqual([
			"5-6 Nothing follows this >. Add a selector after it, or remove it.",
		]);
		expect(problems("Model >> , Part")).toEqual([
			"6-8 Nothing follows this >>. Add a selector after it, or remove it.",
		]);
		expect(problems("Part > > Model")).toEqual([
			"7-8 Two combinators are together. Remove one, or put a selector between them.",
		]);
	});

	it("two selectors with only a space between them", () => {
		expect(problems("Model Part")).toEqual([
			"5-6 Two selectors are side by side. Put > between them for a child, or >> for a descendant.",
		]);
	});

	it("brackets that are not closed, or close nothing", () => {
		expect(marked("Part[$Health")).toEqual(["["]);
		expect(problems("Part[$Health")).toEqual([
			"4-5 This [ is never closed. Add ] after the filter.",
		]);
		expect(problems("Part:has(> .X")).toEqual([
			"8-9 This ( is never closed. Add ) after the selector.",
		]);
		expect(problems("Part)")).toEqual(["4-5 This ) closes nothing. Remove it."]);
		expect(problems("Part:not(.A))")).toEqual(["12-13 This ) closes nothing. Remove it."]);
		expect(problems("[Name = 'x]").map((p) => p.replace(/^\S+ /, ""))).toEqual([
			"This [ is never closed. Add ] after the filter.",
			"This ' is never closed. Add another after the text.",
		]);
	});

	it("a filter with nothing in it, or the wrong thing", () => {
		expect(problems("Part.")).toEqual(["4-5 A tag follows the dot: .KillBrick."]);
		expect(problems("Part#")).toEqual(["4-5 A name follows the hash: #Door."]);
		expect(problems("Part@")).toEqual([`4-5 "@" does not belong in a query. Remove it.`]);
		expect(problems("Part[]")).toEqual([
			"4-5 A property or an $attribute goes in these brackets: [Anchored = true], [$Health].",
		]);
		expect(problems("Part[Anchored]")).toEqual([
			`4-13 "Anchored" needs a value to match: [Anchored = value]. For an attribute, write [$Anchored].`,
		]);
		expect(problems("Part[Anchored == true]")).toEqual([
			`14-16 "==" is not a comparison a query has. Use =, >, <, >= or <=.`,
		]);
		expect(marked("Part[Anchored != true]")).toEqual(["!="]);
		expect(problems("Part[$Health = ]")).toEqual([
			"13-16 A value follows the =: a number, true or false, or text.",
		]);
		expect(problems("[Name = Red Door]")).toEqual([
			`11-16 Text with spaces or symbols needs quotes: [Name = "some text"].`,
		]);
	});

	it("a pseudo-class the documentation does not list, or one written wrongly", () => {
		expect(problems("Part:hover")).toEqual([
			`4-10 ":hover" is not a pseudo-class a query has. Use :not, :has or :in-radius.`,
		]);
		// What follows an unknown one is still read.
		expect(marked("Part:nth-child(2), Prat")).toEqual([":nth-child", "Prat"]);
		expect(problems("Part:not")).toEqual(["4-8 :not needs a selector in brackets: :not(.Tag)."]);
		expect(problems("Part:not()")).toEqual([
			"8-10 These brackets are empty. Put a selector in them, such as .Tag.",
		]);
		expect(problems("Part:in-radius(Model)")).toEqual([
			"15-16 :in-radius starts with a number of studs, then a comma: :in-radius(10, Part).",
		]);
		expect(problems("Part:")).toEqual([
			"4-5 A pseudo-class follows the colon: :not, :has or :in-radius.",
		]);
	});

	it("a class the catalogue has not got, wherever it is written", () => {
		expect(problems("Prat.KillBrick")).toEqual([
			`0-4 No class is called "Prat". For a tag write .Prat, for a name #Prat.`,
		]);
		expect(marked("Model > Prat")).toEqual(["Prat"]);
		expect(marked("Part:not(Prat, Foldr)")).toEqual(["Prat", "Foldr"]);
		expect(marked("Part:has(> :not(Txture))")).toEqual(["Txture"]);
	});

	it("a property its class cannot have", () => {
		expect(problems("Part[Colour = Red]")).toEqual([
			`4-18 Part has no property "Colour". Check the name, or write [$Colour] for an attribute.`,
		]);
		expect(problems("[Colr = 1]")).toEqual([
			`0-10 No class has a property "Colr". Check the name, or write [$Colr] for an attribute.`,
		]);
		expect(marked("Part:not([Colr = 1])")).toEqual(["[Colr = 1]"]);
		// Inherited, and one a class under it adds: a class matches all that are one.
		expect(problems("Part[Name = Door]")).toEqual([]);
		expect(problems("BasePart[Shape = Ball]")).toEqual([]);
		expect(problems("Folder[Shape = Ball]")).toHaveLength(1);
		// An attribute is the developer's own, and never checked.
		expect(problems("Part[$Colour = Red]")).toEqual([]);
	});

	it("lists them in the order they are written", () => {
		expect(marked("Prat[Colr = 1]:hover, ")).toEqual(["Prat", "[Colr = 1]", ":hover", ","]);
	});
});

describe("what a query matches", () => {
	it("is the last compound of each selector, once each", () => {
		expect(analyseQuery("Part.KillBrick").classes).toEqual(["Part"]);
		expect(analyseQuery("Folder > Part").classes).toEqual(["Part"]);
		expect(analyseQuery("Model.Enemy, Part").classes).toEqual(["Model", "Part"]);
		expect(analyseQuery("Part.A, Model > Part.B").classes).toEqual(["Part"]);
		// The classes inside a pseudo-class are conditions, not what is matched.
		expect(analyseQuery("Model:has(> Part)").classes).toEqual(["Model"]);
		expect(analyseQuery(":not(SpotLight)").classes).toEqual(["Instance"]);
	});

	it("is Instance where a selector names no class, or none there is", () => {
		expect(analyseQuery(".Glowing")).toMatchObject({
			classes: ["Instance"],
			everyClassKnown: false,
		});
		expect(analyseQuery("Part, .Glowing")).toMatchObject({
			classes: ["Part", "Instance"],
			everyClassKnown: false,
		});
		expect(analyseQuery("Prat")).toMatchObject({ classes: ["Instance"], everyClassKnown: false });
		expect(analyseQuery("Model, Part").everyClassKnown).toBe(true);
	});

	it("types the instance as the nearest class every branch derives from", () => {
		expect(queryClass("Part.KillBrick")).toBe("Part");
		expect(queryClass("Part, MeshPart")).toBe("BasePart");
		expect(queryClass("Model.Enemy, Part")).toBe("PVInstance");
		expect(queryClass("Part, Folder")).toBeUndefined();
		expect(queryClass("Part, .Glowing")).toBeUndefined();
	});

	it("has its class's events and properties, inherited ones included", () => {
		const part = analyseQuery("Part.KillBrick");
		const touched = part.events.find((e) => e.name === "Touched");
		expect(touched).toMatchObject({ shared: true, classes: ["Part"] });
		expect(touched?.member.owner).toBe("BasePart");
		expect(touched?.member.params).toEqual([{ name: "otherPart", type: "BasePart" }]);
		expect(part.events.find((e) => e.name === "ChildAdded")?.member.owner).toBe("Instance");
		expect(part.properties.map((p) => p.name)).toEqual(
			expect.arrayContaining(["Shape", "Color", "Anchored", "Name"]),
		);
		expect(part.events.find((e) => e.name === "LocalSimulationTouched")?.deprecated).toBe(true);
	});

	it("puts what every branch has first, and marks the rest with who has it", () => {
		const both = analyseQuery("Model.Enemy, Part");
		const names = both.events.map((e) => e.name);
		expect(both.events.find((e) => e.name === "ChildAdded")).toMatchObject({
			shared: true,
			classes: ["Model", "Part"],
		});
		expect(both.events.find((e) => e.name === "Touched")).toMatchObject({
			shared: false,
			classes: ["Part"],
		});
		expect(names.indexOf("ChildAdded")).toBeLessThan(names.indexOf("Touched"));
		const shared = both.events.map((e) => e.shared);
		expect(shared.lastIndexOf(true)).toBeLessThan(shared.indexOf(false));
		expect(both.properties.find((p) => p.name === "Name")?.shared).toBe(true);
		expect(both.properties.find((p) => p.name === "PrimaryPart")).toMatchObject({
			shared: false,
			classes: ["Model"],
		});
		expect(both.properties.find((p) => p.name === "Color")?.classes).toEqual(["Part"]);
	});

	it("still says what it can of a query with a mistake in it", () => {
		const broken = analyseQuery("Part.KillBrick[Anchored");
		expect(broken.problems).not.toEqual([]);
		expect(broken.className).toBe("Part");
	});
});

/** Script Start and a Create Collection, its query typed in unless `query` is undefined. */
function creating(b: Builder, query: string | undefined): string {
	const start = b.node("script.begin");
	const create = b.node("roblox.serviceCall", {
		config: { service: "CollectionService", method: "CreateCollection" },
	});
	if (query !== undefined) b.lit(create, "a0", { t: "string", v: query });
	b.link(start, "then", create, "in");
	return create;
}

describe("a query's problems on Create Collection", () => {
	const lint = (b: Builder, create: string) =>
		compile(b.build(), registry).diagnostics.filter((d) => d.node === create);

	it("are warnings on the query pin, marked on the node", () => {
		const b = new Builder();
		const create = creating(b, "Prat.KillBrick[Anchored");
		expect(lint(b, create)).toEqual([
			{
				severity: "warning",
				message: `No class is called "Prat". For a tag write .Prat, for a name #Prat.`,
				node: create,
				pin: "a0",
				attention: true,
			},
			{
				severity: "warning",
				message: "This [ is never closed. Add ] after the filter.",
				node: create,
				pin: "a0",
				attention: true,
			},
			{
				severity: "warning",
				message: `"Anchored" needs a value to match: [Anchored = value]. For an attribute, write [$Anchored].`,
				node: create,
				pin: "a0",
				attention: true,
			},
		]);
	});

	it("say nothing of a query that reads clean, one wired in, or one not typed yet", () => {
		const clean = new Builder();
		expect(lint(clean, creating(clean, "Model#Wall > Part.Brick[Anchored = true]"))).toEqual([]);

		const wired = new Builder();
		const create = creating(wired, "Prat");
		const text = wired.node("value.string");
		wired.link(text, "result", create, "a0");
		expect(lint(wired, create)).toEqual([]);

		const fresh = new Builder();
		expect(lint(fresh, creating(fresh, undefined))).toEqual([]);
	});

	it("are said of the value form of the node as well", () => {
		const b = new Builder();
		const start = b.node("script.begin");
		const create = b.node("roblox.serviceValue", {
			config: { service: "CollectionService", method: "CreateCollection" },
		});
		b.lit(create, "a0", { t: "string", v: "Part:hover" });
		const print = b.node("debug.print");
		b.link(start, "then", print, "in").link(create, "result", print, "value");
		expect(lint(b, create).map((d) => d.message)).toEqual([
			`":hover" is not a pseudo-class a query has. Use :not, :has or :in-radius.`,
		]);
	});

	it("leave a callback's own check to every class the query names", () => {
		const b = new Builder();
		const create = creating(b, "Model.Enemy, Part");
		const callback = (after: string, config: NodeConfig) => {
			const node = b.node("collection.callback", { config });
			b.link(after, "then", node, "in").link(create, "result", node, "collection");
			return node;
		};
		// Only a Part fires Touched, and that is enough.
		const touched = callback(create, { callback: "event", member: "Touched", params: [] });
		const primary = callback(touched, { callback: "property", member: "PrimaryPart", params: [] });
		const clicked = callback(primary, { callback: "event", member: "MouseClick", params: [] });
		const out = compile(b.build(), registry);
		const about = (node: string) =>
			out.diagnostics.filter((d) => d.node === node).map((d) => d.message);
		expect(about(touched)).toEqual([]);
		expect(about(primary)).toEqual([]);
		expect(about(clicked)).toEqual([
			`Model or Part has no event "MouseClick", so this never runs. Pick one of Model's or Part's in the Inspector.`,
		]);
	});
});

describe("the ready-made callbacks", () => {
	const titles = (query?: string, deep = false) =>
		callbackPresets(query === undefined ? undefined : analyseQuery(query))
			.filter((p) => deep || !p.deep)
			.map((p) => p.title);

	it("with no query known, are the ones every collection has", () => {
		expect(titles()).toEqual([
			"On Added",
			"On Removed",
			"On Heartbeat",
			"On PreRender",
			"On PreAnimation",
			"On PreSimulation",
			"On PostSimulation",
		]);
		expect(callbackPresets()[0].config).toEqual({
			callback: "added",
			params: [{ name: "instance", type: "Instance" }],
		});
		expect(callbackPresets()[2].config).toEqual({
			callback: "heartbeat",
			params: [
				{ name: "instance", type: "Instance" },
				{ name: "deltaTime", type: "number" },
			],
		});
	});

	it("for Part.KillBrick: a Part's events, its common properties, then the rest", () => {
		const analysis = analyseQuery("Part.KillBrick");
		expect(presetHeading(analysis)).toBe("Part callbacks");
		const browsed = titles("Part.KillBrick");
		expect(browsed.slice(0, 4)).toEqual(["On Added", "On Removed", "On Touched", "On TouchEnded"]);
		expect(browsed).toEqual(
			expect.arrayContaining([
				"On ChildAdded",
				"On Destroying",
				"On Color Changed",
				"On Anchored Changed",
				"On Name Changed",
				"On Attribute Changed",
				"On Heartbeat",
			]),
		);
		// In the order they are read: events, properties, the attribute, the steps.
		const at = (title: string) => browsed.indexOf(title);
		expect(at("On Destroying")).toBeLessThan(at("On Color Changed"));
		expect(at("On Color Changed")).toBeLessThan(at("On Attribute Changed"));
		expect(at("On Attribute Changed")).toBeLessThan(at("On Heartbeat"));
		// One of a Part's many properties is found by name, not browsed.
		expect(browsed).not.toContain("On Shape Changed");
		expect(titles("Part.KillBrick", true)).toContain("On Shape Changed");
	});

	it("types what each is handed from the query", () => {
		const presets = callbackPresets(analyseQuery("Part.KillBrick"));
		const config = (title: string) => presets.find((p) => p.title === title)?.config;
		expect(config("On Touched")).toEqual({
			callback: "event",
			member: "Touched",
			params: [
				{ name: "instance", type: "Part" },
				{ name: "otherPart", type: "BasePart" },
			],
		});
		expect(config("On Color Changed")).toEqual({
			callback: "property",
			member: "Color",
			params: [{ name: "instance", type: "Part" }],
		});
		expect(config("On PostSimulation")).toEqual({
			callback: "postSimulation",
			params: [
				{ name: "instance", type: "Part" },
				{ name: "deltaTime", type: "number" },
			],
		});
		expect(config("On Attribute Changed")).toEqual({
			callback: "attribute",
			params: [{ name: "instance", type: "Part" }],
		});
	});

	it("lists what is deprecated last, struck through", () => {
		const presets = callbackPresets(analyseQuery("Part.KillBrick"));
		const old = presets.find((p) => p.title === "On LocalSimulationTouched");
		expect(old).toMatchObject({
			deprecated: true,
			deprecatedNote: "This event is deprecated in favor of BasePart.Touched.",
		});
		const flags = presets.map((p) => p.deprecated === true);
		expect(flags.lastIndexOf(false)).toBeLessThan(flags.indexOf(true));
		// A deprecated property is one of the ones found by name.
		expect(presets.filter((p) => p.deprecated && p.key.startsWith("property:"))).not.toEqual([]);
		expect(
			presets.filter((p) => p.deprecated && p.key.startsWith("property:")).every((p) => p.deep),
		).toBe(true);
	});

	it("for a union: what both have first, then each one's own, marked", () => {
		const analysis = analyseQuery("Model.Enemy, Part");
		expect(presetHeading(analysis)).toBe("Model, Part callbacks");
		const browsed = titles("Model.Enemy, Part");
		expect(browsed).toEqual(
			expect.arrayContaining([
				"On ChildAdded",
				"On Touched (Part)",
				"On Name Changed",
				"On Color Changed (Part)",
			]),
		);
		expect(browsed).not.toContain("On Touched");
		expect(browsed.indexOf("On ChildAdded")).toBeLessThan(browsed.indexOf("On Touched (Part)"));
		expect(browsed.indexOf("On Name Changed")).toBeLessThan(
			browsed.indexOf("On Color Changed (Part)"),
		);
		const touched = callbackPresets(analysis).find((p) => p.title === "On Touched (Part)");
		expect(touched?.only).toEqual(["Part"]);
		expect(touched?.summary).toMatch(/Only Part has it; other members are skipped\.$/);
		// The instance is what both are.
		expect(touched?.config.params).toEqual([
			{ name: "instance", type: "PVInstance" },
			{ name: "otherPart", type: "BasePart" },
		]);
		expect(titles("Model.Enemy, Part", true)).toContain("On PrimaryPart Changed (Model)");
	});

	it("for a tag alone: what every instance has", () => {
		const analysis = analyseQuery(".Glowing");
		expect(presetHeading(analysis)).toBe("Instance callbacks");
		const browsed = titles(".Glowing");
		expect(browsed).toEqual(
			expect.arrayContaining([
				"On Added",
				"On ChildAdded",
				"On AncestryChanged",
				"On Name Changed",
				"On Parent Changed",
				"On Attribute Changed",
				"On PreRender",
			]),
		);
		expect(browsed).not.toContain("On Touched");
		expect(titles(".Glowing", true)).not.toContain("On Color Changed");
		expect(callbackPresets(analysis)[0].config.params).toEqual([
			{ name: "instance", type: "Instance" },
		]);
	});

	it("never offers the same callback twice", () => {
		for (const query of ["Part.KillBrick", "Model.Enemy, Part", ".Glowing", "RunService"]) {
			const keys = callbackPresets(analyseQuery(query)).map((p) => p.key);
			expect(new Set(keys).size, query).toBe(keys.length);
		}
		// Nor two rows under one title: Humanoid's HealthChanged event and its
		// Health property each read as their own callback.
		const humanoid = titles("Humanoid", true);
		expect(new Set(humanoid).size).toBe(humanoid.length);
		expect(humanoid).toEqual(expect.arrayContaining(["On HealthChanged", "On Health Changed"]));
		// A class's own Heartbeat event would be written `OnHeartbeat`, which is the step.
		expect(titles("RunService", true).filter((t) => t === "On Heartbeat")).toHaveLength(1);
	});
});

describe("the callbacks in the palette", () => {
	const COLLECTION: PinDef = { id: "result", name: "Result", kind: "data", type: "Collection" };

	/** A wire dragged off a Create Collection's result. */
	function dragged(query: string | undefined, typed = true) {
		const b = new Builder();
		const create = creating(b, typed ? query : undefined);
		if (!typed) {
			const text = b.node("value.string");
			b.link(text, "result", create, "a0");
		}
		const script = b.build();
		const ref = { node: create, pin: "result" };
		const from: WireFrom = {
			ref,
			side: "out",
			pin: COLLECTION,
			collectionQuery: collectionQueryFrom(script, ref),
		};
		return { script, create, from };
	}

	const sources = (callbacks: MenuItem[]) => ({
		items: [],
		services: [],
		lune: [],
		names: [],
		draggedService: [],
		draggedMembers: [],
		callbacks,
	});

	it("reads the query off the wire, through a variable", () => {
		expect(dragged("Part.KillBrick").from.collectionQuery).toBe("Part.KillBrick");
		expect(dragged("Part", false).from.collectionQuery).toBeUndefined();

		const b = new Builder();
		const create = creating(b, "Model.Door");
		const variable = b.variable("doors", "any", { t: "nil" });
		const init = b.node("variable.init", { config: { variable, name: "doors" } });
		const get = b.node("variable.get", { config: { variable, name: "doors" } });
		b.link(create, "then", init, "in").link(create, "result", init, "value");
		expect(collectionQueryFrom(b.build(), { node: get, pin: "value" })).toBe("Model.Door");
	});

	it("leads with a dragged collection's callbacks, under what it holds", () => {
		const { from } = dragged("Part.KillBrick");
		const callbacks = collectionItems(registry, "roblox", from);
		expect(draggedCollectionHeading(from)).toBe("Part callbacks");
		expect(new Set(callbacks.map((item) => item.category))).toEqual(new Set(["Part callbacks"]));
		const library: MenuItem[] = [
			{
				key: "collection.count",
				title: "Collection Count",
				category: "Engine Types",
				subcategory: "Collection",
				color: "",
				pure: true,
				runtime: "roblox",
				def: registry.get("collection.count")!,
			},
		];
		const browsed = searchMenu("", { ...sources(callbacks), items: library }, from);
		expect(browsed.slice(0, 3).map((item) => item.title)).toEqual([
			"On Added",
			"On Removed",
			"On Touched",
		]);
		expect(browsed.map((item) => item.title)).not.toContain("On Shape Changed");
		expect(browsed.at(-1)?.title).toBe("Collection Count");
		const groups = groupMenu(browsed, {
			registry,
			searching: false,
			service: draggedCollectionHeading(from),
		});
		expect(groups[0].category).toBe("Part callbacks");
	});

	it("finds a callback by its event, with or without the On", () => {
		const { from } = dragged("Part.KillBrick");
		const callbacks = collectionItems(registry, "roblox", from);
		for (const query of ["touched", "on touched", "On Touched"]) {
			expect(searchMenu(query, sources(callbacks), from)[0]?.title, query).toBe("On Touched");
		}
		expect(searchMenu("shape", sources(callbacks), from)[0]?.title).toBe("On Shape Changed");
		expect(searchMenu("color", sources(callbacks), from)[0]?.title).toBe("On Color Changed");
		// The property after the On, as it is read aloud.
		expect(searchMenu("on color", sources(callbacks), from)[0]?.title).toBe("On Color Changed");
		// Read as a sentence, or as the Luau it is assigned under.
		for (const query of ["on anchored", "anchored changed", "on anchored changed"]) {
			expect(searchMenu(query, sources(callbacks), from)[0]?.title, query).toBe(
				"On Anchored Changed",
			);
		}
		expect(searchMenu("propertychanged.anchored", sources(callbacks), from)[0]?.title).toBe(
			"On Anchored Changed",
		);
		const luau = searchMenu("propertychanged", sources(callbacks), from).map((item) => item.title);
		expect(luau).toEqual(expect.arrayContaining(["On Anchored Changed", "On Color Changed"]));
		expect(luau).not.toContain("On Attribute Changed");
		expect(searchMenu("attributechanged", sources(callbacks), from)[0]?.title).toBe(
			"On Attribute Changed",
		);
		// What is deprecated comes after everything in use, and is marked.
		const found = searchMenu("touch", sources(callbacks), from);
		expect(found[0].deprecated).toBeUndefined();
		expect(found.map((item) => item.title)).toContain("On LocalSimulationTouched");
		const old = found.map((item) => item.deprecated === true);
		expect(old.lastIndexOf(false)).toBeLessThan(old.indexOf(true));
	});

	it("marks what only some of a union's classes have", () => {
		const { from } = dragged("Model.Enemy, Part");
		const callbacks = collectionItems(registry, "roblox", from);
		expect(callbacks[0].category).toBe("Model, Part callbacks");
		expect(searchMenu("touched", sources(callbacks), from)[0]?.title).toBe("On Touched (Part)");
		expect(callbacks.map((item) => item.title)).toContain("On ChildAdded");
	});

	it("offers a tag-only query what every instance has", () => {
		const { from } = dragged(".Glowing");
		const callbacks = collectionItems(registry, "roblox", from);
		expect(callbacks[0].category).toBe("Instance callbacks");
		expect(searchMenu("touched", sources(callbacks), from)).toEqual([]);
		expect(searchMenu("child", sources(callbacks), from).map((item) => item.title)).toContain(
			"On ChildAdded",
		);
	});

	it("keeps to Added, Removed and the steps where no query is known", () => {
		const expected = [
			"On Added",
			"On Removed",
			"On Heartbeat",
			"On PreRender",
			"On PreAnimation",
			"On PreSimulation",
			"On PostSimulation",
		];
		// With no wire at all, among the events.
		const open = collectionItems(registry, "roblox");
		expect(open.map((item) => [item.title, item.category])).toEqual(
			expected.map((title) => [title, "Events"]),
		);
		expect(searchMenu("", sources(open), undefined).map((item) => item.title)).toEqual(expected);
		// And off a collection whose query is wired in.
		const { from } = dragged("Part", false);
		expect(draggedCollectionHeading(from)).toBeUndefined();
		expect(collectionItems(registry, "roblox", from).map((item) => item.title)).toEqual(expected);
		// Not off a wire they cannot take, and not in a Lune graph.
		const number: WireFrom = {
			ref: { node: "n", pin: "result" },
			side: "out",
			pin: { id: "result", name: "", kind: "data", type: "number" },
		};
		expect(searchMenu("", sources(open), number)).toEqual([]);
		expect(collectionItems(registry, "lune")).toEqual([]);
	});

	it("offers the visual picker the same callbacks, off a collection only", () => {
		const { from } = dragged("Part.KillBrick");
		const picked = pickerCollectionItems(registry, "roblox", from);
		expect(picked).toEqual(collectionItems(registry, "roblox", from));
		expect(picked[0].category).toBe("Part callbacks");
		expect(picked.find((item) => item.title === "On Shape Changed")?.deep).toBe(true);
		// A query that is wired in: what any collection has, as in the menu.
		const wired = dragged("Part", false).from;
		expect(pickerCollectionItems(registry, "roblox", wired).map((item) => item.title)).toEqual([
			"On Added",
			"On Removed",
			"On Heartbeat",
			"On PreRender",
			"On PreAnimation",
			"On PreSimulation",
			"On PostSimulation",
		]);
		// No collection in sight, nothing new: the bare canvas, another pin,
		// a wire picked up off an input, a Lune graph.
		expect(pickerCollectionItems(registry, "roblox", undefined)).toEqual([]);
		const number: WireFrom = {
			ref: { node: "n", pin: "result" },
			side: "out",
			pin: { id: "result", name: "", kind: "data", type: "number" },
		};
		expect(pickerCollectionItems(registry, "roblox", number)).toEqual([]);
		expect(pickerCollectionItems(registry, "roblox", { ...from, side: "in" })).toEqual([]);
		expect(pickerCollectionItems(registry, "lune", from)).toEqual([]);
	});

	it("reads the picker's collection off the one node selected", () => {
		const { script, create, from } = dragged("Part.KillBrick");
		const wire = selectedCollectionWire(script, registry, new Set([create]));
		expect(wire?.ref).toEqual({ node: create, pin: "result" });
		expect(wire?.side).toBe("out");
		expect(wire?.pin.type).toBe("Collection");
		expect(wire?.collectionQuery).toBe("Part.KillBrick");
		expect(pickerCollectionItems(registry, "roblox", wire)).toEqual(
			collectionItems(registry, "roblox", from),
		);
		// Its query wired in: still a collection, with no query known.
		const loose = dragged("Part", false);
		const unknown = selectedCollectionWire(loose.script, registry, new Set([loose.create]));
		expect(unknown?.pin.type).toBe("Collection");
		expect(unknown?.collectionQuery).toBeUndefined();
		// Nothing selected, a node that gives no Collection, or more than one.
		const begin = script.nodes.find((n) => n.def === "script.begin")!.id;
		expect(selectedCollectionWire(script, registry, new Set())).toBeUndefined();
		expect(selectedCollectionWire(script, registry, new Set([begin]))).toBeUndefined();
		expect(selectedCollectionWire(script, registry, new Set([create, begin]))).toBeUndefined();
		expect(selectedCollectionWire(script, registry, new Set(["gone"]))).toBeUndefined();
	});

	it("leads the picker with the collection's heading, and scores a callback by its title", () => {
		const order = ["Events", "Flow", "Logic"];
		expect(pickerHeadings(order, ["Logic", "Part callbacks", "Events"], "Part callbacks")).toEqual([
			"Part callbacks",
			"Events",
			"Logic",
		]);
		expect(pickerHeadings(order, ["Logic", "My pack", "Events"])).toEqual([
			"Events",
			"Logic",
			"My pack",
		]);
		// A heading nothing is under leads nothing.
		expect(pickerHeadings(order, ["Flow"], "Part callbacks")).toEqual(["Flow"]);

		const { from } = dragged("Part.KillBrick");
		const hits = pickerCollectionItems(registry, "roblox", from).map((item) => ({
			...item,
			filter: item.runtime,
			wire: from,
		}));
		const best = (query: string) =>
			hits
				.map((hit) => ({ hit, score: pickerScore(hit, query) }))
				.filter((x) => x.score > 0)
				.sort((a, b) => b.score - a.score || a.hit.title.localeCompare(b.hit.title))[0]?.hit.title;
		expect(best("on touched")).toBe("On Touched");
		expect(best("on shape")).toBe("On Shape Changed");
		expect(best("zzz")).toBeUndefined();
	});

	it("places a preset wired to the collection, its parameters typed", () => {
		const { script, create, from } = dragged("Part.KillBrick");
		const item = collectionItems(registry, "roblox", from).find((i) => i.title === "On Touched");
		expect(item?.def.id).toBe("collection.callback");
		if (!item?.config || !item.pins) throw new Error("On Touched carries no config");
		expect(item.pins.outputs.map((p) => [p.id, p.name, p.type ?? "exec"])).toEqual([
			["then", "", "exec"],
			["body", "Body", "exec"],
			["p0", "instance", "Part"],
			["p1", "otherPart", "BasePart"],
		]);

		// As the canvas places a picked entry: the node, its config, then the
		// wire onto the first pin that takes it.
		const added = addNode(script, item.def, 0, 0);
		const configured = setConfig(added.script, added.id, item.config);
		const landing = landingPins(item.def, item.pins.inputs, from.pin, "in");
		expect(landing.map((p) => p.id)).toEqual(["collection"]);
		const wired = connect(configured, registry, from.ref, { node: added.id, pin: landing[0].id });

		const placed = wired.nodes.find((n) => n.id === added.id);
		expect(placed?.config).toEqual({
			callback: "event",
			member: "Touched",
			params: [
				{ name: "instance", type: "Part" },
				{ name: "otherPart", type: "BasePart" },
			],
		});
		expect(wired.links.at(-1)).toMatchObject({
			from: { node: create, pin: "result" },
			to: { node: added.id, pin: "collection" },
		});
		expect(collectionQueryInto(wired, added.id)?.classes).toEqual(["Part"]);
		expect(resolveNodePins(item.def, placed?.config).outputs.find((p) => p.id === "p0")?.type).toBe(
			"Part",
		);
		expect(compile(wired, registry).diagnostics.filter((d) => d.node === added.id)).toEqual([]);
	});
});
