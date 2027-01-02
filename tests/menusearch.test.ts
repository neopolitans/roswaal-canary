/**
 * The node palette's search, without the menu around it.
 *
 * What is listed while browsing and while searching, the order the headings
 * come in, and the presets a graph contributes.
 */

import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { showsStartHint } from "../src/app/Canvas.jsx";
import { landingPins } from "../src/app/edits.js";
import {
	buildPresets,
	draggedServiceItems,
	flattenGroups,
	groupMenu,
	libraryItems,
	type MenuItem,
	type MenuSources,
	searchMenu,
	serviceItems,
	titleParts,
} from "../src/app/menuSearch.js";
import { RowName } from "../src/app/NodeMenu.jsx";
import { createRegistry } from "../src/core/nodes/index.js";
import type { NodeScript } from "../src/core/schema.js";

const registry = createRegistry();

function sources(items: MenuItem[]): MenuSources {
	return { items, services: [], lune: [], names: [], draggedService: [], draggedMembers: [] };
}

describe("searching the palette", () => {
	const presets = buildPresets({
		variables: [{ id: "v1", name: "health", type: "number" }],
		nodes: [],
	});
	const items = libraryItems(registry, "roblox", presets);

	it("browses everything but the deep entries", () => {
		const deep = { ...items[0], key: "deep", deep: true };
		const browsed = searchMenu("", sources([deep, ...items]), undefined);
		expect(browsed.some((item) => item.key === "deep")).toBe(false);
		expect(browsed).toHaveLength(items.length);
	});

	it("finds a preset by the name it was given, ahead of the generic node", () => {
		const found = searchMenu("get health", sources(items), undefined);
		expect(found[0].title).toBe("Get health");
	});

	it("answers a Luau keyword with the node that writes it", () => {
		const found = searchMenu("not", sources(items), undefined);
		expect(found[0].def.id).toBe("logic.not");
	});

	it("matches nothing for nonsense", () => {
		expect(searchMenu("zzzqqq", sources(items), undefined)).toEqual([]);
	});

	it("finds a name written as in code, with its dot, colon or brackets", () => {
		const all = {
			...sources(items),
			services: serviceItems(registry, "roblox", undefined),
			draggedMembers: [{ ...items[0], key: "member.Name", title: "Name" }],
		};
		const first = (query: string) => searchMenu(query, all, undefined)[0]?.title;
		expect(first(".Name")).toBe("Name");
		expect(first(".PlayerAdded")).toBe("On Players.PlayerAdded");
		expect(first(":Connect")).toBe("Connect Event");
		expect(first(":Connect(")).toBe("Connect Event");
		expect(first(":GetPlayers()")).toBe("Players:GetPlayers");
		// Half typed already finds it: `.Nam` said that nothing matched.
		expect(first(".Nam")).toBe("Name");
		expect(first("..")).toBe("Concatenate");
	});

	it("never takes a member for a keyword", () => {
		const all = { ...sources(items), draggedMembers: [{ ...items[0], key: "m", title: "Until" }] };
		expect(searchMenu("until", all, undefined)[0].def.id).toBe("flow.repeat");
		expect(searchMenu(".Until", all, undefined)[0].key).toBe("m");
	});

	it("offers a function typed in full before the longer names that begin with it", () => {
		// Half typed as well: of names that match alike, the shortest is first.
		for (const query of ["FindFirstChild", ":FindFirstChild()", ":FindFirstCh", "find first"])
			expect(searchMenu(query, sources(items), undefined)[0].title, query).toBe("Find First Child");
	});

	it("offers a member before the longer ones that begin with its name", () => {
		const member = (title: string) => ({ ...items[0], key: `member.${title}`, title });
		const draggedMembers = ["NameDisplayDistance", "Neutral", "Name"].map(member);
		const found = searchMenu(".Nam", { ...sources([]), draggedMembers }, undefined);
		expect(found.map((item) => item.title)).toEqual(["Name", "NameDisplayDistance"]);
	});

	it("finds a node by a word of its summary, not by a member in code it quotes", () => {
		const services = serviceItems(registry, "roblox", undefined);
		const found = searchMenu("GetPlayers", { ...sources(items), services }, undefined);
		expect(found[0].title).toBe("Players:GetPlayers");
		// Service Function (Value) gives `Players:GetPlayers()` as an example.
		expect(found.map((item) => item.key)).not.toContain("roblox.serviceValue");
		expect(searchMenu("between", sources(items), undefined).length).toBeGreaterThan(0);
	});
});

describe("drawing a row's title", () => {
	it("cuts before the member, so the owner gives way first", () => {
		expect(titleParts("Workspace:FindPartOnRayWithIgnoreList")).toEqual({
			head: "Workspace:",
			tail: "FindPartOnRayWithIgnoreList",
			args: "",
			owner: "first",
		});
		expect(titleParts("Get mantlet.Velocity")?.tail).toBe("Velocity");
		expect(titleParts("Print")).toBeNull();
		expect(titleParts("Cast to Vector3")).toBeNull();
		expect(titleParts("Get target (handler)")).toBeNull();
	});

	it("cuts a parameter list first, keeping a short owner whole", () => {
		expect(titleParts("CFrame.new(x, y, z, R00, R01, R02, R10, R11, R12, R20, R21, R22)")).toEqual({
			head: "CFrame.",
			tail: "new",
			args: "(x, y, z, R00, R01, R02, R10, R11, R12, R20, R21, R22)",
			owner: "whole",
		});
		expect(titleParts("Vector3int16.new(x, y, z)")?.owner).toBe("whole");
		// A long owner may give way too, after the list.
		expect(titleParts("NumberSequenceKeypoint.new(time, value, envelope)")?.owner).toBe("after");
	});

	it("tells FindPartOnRay's overloads apart by what is left when the owner is cut", () => {
		const services = serviceItems(registry, "roblox", undefined);
		const found = searchMenu("FindPartOnRay", { ...sources([]), services }, undefined);
		const tails = found.map((item) => titleParts(item.title)?.tail);
		expect(tails).toContain("FindPartOnRayWithIgnoreList");
		expect(tails).toContain("FindPartOnRayWithWhitelist");
		expect(new Set(tails).size).toBe(tails.length);
	});

	it("renders the two parts, the owner first to shrink", () => {
		const html = renderToStaticMarkup(createElement(RowName, { title: "Workspace:Raycast" }));
		expect(html).toBe(
			'<span class="name menu-name-split"><span class="menu-name-head">Workspace:</span><span class="menu-name-tail">Raycast</span></span>',
		);
		expect(renderToStaticMarkup(createElement(RowName, { title: "Print" }))).toBe(
			'<span class="name">Print</span>',
		);
		const css = readFileSync(new URL("../src/app/theme.css", import.meta.url), "utf8");
		expect(css).toMatch(/\.menu \.item \.menu-name-head \{[^}]*flex: 0 1000 auto/);
	});

	it("renders a parameter list as its own part, the first to shrink", () => {
		const html = renderToStaticMarkup(
			createElement(RowName, { title: "CFrame.new(x, y, z, R00, R01, R02)" }),
		);
		expect(html).toBe(
			'<span class="name menu-name-split"><span class="menu-name-head menu-name-head-whole">CFrame.</span><span class="menu-name-tail">new</span><span class="menu-name-args">(x, y, z, R00, R01, R02)</span></span>',
		);
		const css = readFileSync(new URL("../src/app/theme.css", import.meta.url), "utf8");
		expect(css).toMatch(/\.menu \.item \.menu-name-args \{[^}]*flex: 0 100000 auto/);
		expect(css).toMatch(/\.menu-name-head\.menu-name-head-whole \{[^}]*flex-shrink: 0/);
		expect(css).toMatch(/\.menu-row-deprecated \.menu-name-args/);
	});
});

describe("the empty graph's hint", () => {
	const empty = { nodes: [{ id: "s", def: "script.begin" }], comments: [] } as unknown as Pick<
		NodeScript,
		"nodes" | "comments"
	>;

	it("hides while the node menu is open, which opens over it", () => {
		expect(showsStartHint(empty, false)).toBe(true);
		expect(showsStartHint(empty, true)).toBe(false);
	});
});

describe("grouping the matches", () => {
	const items = libraryItems(registry, "roblox", []);

	it("keeps the library's category order while browsing", () => {
		const groups = groupMenu(items, { registry, searching: false });
		const order = groups.map((g) => g.category);
		expect(order).toEqual([...order].filter((c, i) => order.indexOf(c) === i));
		expect(flattenGroups(groups)).toHaveLength(items.length);
	});

	it("puts the category of the best match first while searching", () => {
		const matches = searchMenu("not", sources(items), undefined);
		const groups = groupMenu(matches, { registry, searching: true });
		expect(groups[0].category).toBe(matches[0].category);
	});

	it("leads with the service a wire was dragged off", () => {
		const def = items[0].def;
		const service = { ...items[0], key: "svc", category: "RunService", def };
		const groups = groupMenu([...items.slice(1, 5), service], {
			registry,
			searching: true,
			service: "RunService",
		});
		expect(groups[0].category).toBe("RunService");
	});
});

describe("presets", () => {
	it("names a parameter by its owner when two owners share it", () => {
		const handler = (id: string, name?: string) => ({
			id,
			def: "event.connect",
			config: { ...(name ? { name } : {}), params: [{ name: "character" }] },
		});
		const presets = buildPresets({ variables: [], nodes: [handler("a", "added"), handler("b")] });
		const params = presets.filter((p) => p.defId === "function.getParam").map((p) => p.title);
		expect(params).toEqual(["Get character (added)", "Get character (handler)"]);
	});

	it("offers a function's parameters only inside that function", () => {
		const fn = {
			id: "f",
			def: "function.entry",
			config: { name: "show", params: [{ name: "who" }] },
		};
		const params = (graph: string | null) =>
			buildPresets({ variables: [], nodes: [fn] }, graph)
				.filter((p) => p.defId === "function.getParam")
				.map((p) => p.title);
		expect(params(null)).toEqual([]);
		expect(params("f")).toEqual(["Get who"]);
	});

	it("offers a Get and a Set per variable", () => {
		const presets = buildPresets({
			variables: [{ id: "v", name: "hp", type: "number" }],
			nodes: [],
		});
		expect(presets.map((p) => p.title)).toEqual(["Get hp", "Set hp"]);
	});
});

/**
 * Off a pin, the thing itself before its members.
 *
 * Typing `wea` with a wire from an Instance input listed `weapon.Archivable`
 * and five more members above `Get weapon`: a member's title starts with the
 * query and the getter's only contains it, and the members' own types were
 * never checked against the wire.
 */
describe("a wire asking for a value", async () => {
	const { buildPresets, libraryItems, searchMenu } = await import("../src/app/menuSearch.js");
	const { memberPresets } = await import("../src/app/memberPresets.js");
	const { createRegistry: makeRegistry } = await import("../src/core/nodes/index.js");
	const { Builder } = await import("./helpers.js");

	const registry = makeRegistry();
	const b = new Builder();
	const local = b.node("local.declare", { config: { type: "Instance" } });
	b.lit(local, "name", { t: "string", v: "weapon" });
	const script = b.build();
	const base = buildPresets(script, null, registry);
	const presets = [...base, ...memberPresets(base, script, registry, [])];
	const items = libraryItems(registry, "roblox", presets);
	const from = {
		ref: { node: "need", pin: "a0" },
		side: "in" as const,
		pin: { id: "a0", name: "parent", kind: "data" as const, type: "Instance" },
	};
	const results = searchMenu(
		"wea",
		{ items, services: [], lune: [], names: [], draggedService: [], draggedMembers: [] },
		from,
	).map((item) => item.title);

	it("offers the getter first", () => {
		expect(results[0]).toBe("Get weapon");
	});

	it("leaves out members the pin cannot take", () => {
		expect(results).not.toContain("weapon.Archivable");
		expect(results).not.toContain("weapon.Name");
		expect(results).toContain("weapon.Parent");
	});
});

/** A type's name, typed off a value, offers a Cast to it. */
describe("a type name typed off a value", async () => {
	const { namedItems: named, searchMenu: search } = await import("../src/app/menuSearch.js");
	const { createRegistry: makeRegistry } = await import("../src/core/nodes/index.js");
	const registry = makeRegistry();
	const from = {
		ref: { node: "traverse", pin: "value" },
		side: "out" as const,
		pin: { id: "value", name: "", kind: "data" as const, type: "Instance" },
	};
	const sources = {
		items: [],
		services: [],
		lune: [],
		names: named(registry, "roblox"),
		draggedService: [],
		draggedMembers: [],
	};

	it("offers Cast to it first", () => {
		const results = search("Motor6D", sources, from);
		expect(results[0]?.title).toBe("Cast to Motor6D");
		expect(results[0]?.literals?.type).toEqual({ t: "string", v: "Motor6D" });
	});

	it("is found by the name alone, in any case", () => {
		expect(search("motor6d", sources, from)[0]?.title).toBe("Cast to Motor6D");
	});
});

/**
 * A function by its name, off a value its parameter takes.
 *
 * Dragged off a Motor6D, `drives` -- a local function taking one -- matched
 * nothing: the wire's narrowing judged Call Function by its definition, which
 * has no parameter pins until it is pointed at a function.
 */
describe("a function called with the dragged value", async () => {
	const { callPresets, libraryItems, narrowItems, reachableDefs, searchMenu } = await import(
		"../src/app/menuSearch.js"
	);
	const { createRegistry: makeRegistry } = await import("../src/core/nodes/index.js");
	const registry = makeRegistry();
	const drives = {
		id: "drives",
		def: "function.declareHere",
		config: {
			name: "drives",
			params: [{ name: "joint", type: "Motor6D" }],
			returns: [{ name: "result", type: "string" }],
		},
	};
	const from = {
		ref: { node: "traverse", pin: "value" },
		side: "out" as const,
		pin: { id: "value", name: "", kind: "data" as const, type: "Motor6D" },
	};
	const all = libraryItems(registry, "roblox", callPresets({ nodes: [drives] }));
	const items = narrowItems(all, reachableDefs(registry, from), null);
	const found = (query: string) =>
		searchMenu(
			query,
			{ items, services: [], lune: [], names: [], draggedService: [], draggedMembers: [] },
			from,
		).map((item) => item.title);

	it("is offered as a call, and as a call for its value", () => {
		expect(found("drives")).toEqual(
			expect.arrayContaining(["Call drives", "Call drives for value"]),
		);
	});

	it("is not offered off a value it cannot take", () => {
		const text = { ...from, pin: { ...from.pin, type: "boolean" } };
		const narrowed = narrowItems(all, reachableDefs(registry, text), null);
		const titles = searchMenu(
			"drives",
			{
				items: narrowed,
				services: [],
				lune: [],
				names: [],
				draggedService: [],
				draggedMembers: [],
			},
			text,
		).map((item) => item.title);
		expect(titles).not.toContain("Call drives");
	});
});

describe("a service's events in the menu", () => {
	const items = serviceItems(registry, "roblox", "UserInputService");
	const dragged = draggedServiceItems(items, {
		side: "out",
		service: "UserInputService",
	} as Parameters<typeof draggedServiceItems>[1]);

	it("offers On InputBegan off a UserInputService, beside its methods", () => {
		const titles = dragged.map((item) => item.title);
		expect(titles).toContain("On InputBegan");
		expect(titles).toContain("On InputEnded");
		expect(titles).toContain("GetMouseLocation");
	});

	it("places On Event set to the event, its parameters typed, landing on the service", () => {
		const began = dragged.find((item) => item.title === "On InputBegan");
		expect(began?.def.id).toBe("event.on");
		expect(began?.config).toEqual({
			event: "InputBegan",
			params: [
				{ name: "input", type: "InputObject" },
				{ name: "gameProcessedEvent", type: "boolean" },
			],
		});
		const pin = { id: "service", name: "Service", type: "Instance", kind: "data" as const };
		expect(landingPins(began!.def, began!.pins!.inputs, pin, "in").map((p) => p.id)).toEqual([
			"instance",
		]);
	});

	it("names the service when searched from nowhere in particular", () => {
		const anywhere = serviceItems(registry, "roblox", undefined);
		expect(anywhere.map((item) => item.title)).toContain("On UserInputService.InputBegan");
		expect(anywhere.map((item) => item.title)).toContain("On RunService.Heartbeat");
	});
});

describe("ranking a type's name (1.0.1)", () => {
	it("puts the nodes that use a type before the cast to it, and leaves out words it is only part of", async () => {
		const { castItems, namedItems, luneItems } = await import("../src/app/menuSearch.js");
		const items = [...libraryItems(registry, "roblox", []), ...castItems(registry, "roblox")];
		const found = searchMenu(
			"tween",
			{
				items,
				services: serviceItems(registry, "roblox", undefined),
				lune: luneItems(registry, "roblox"),
				names: namedItems(registry, "roblox"),
				draggedService: [],
				draggedMembers: [],
			},
			undefined,
		).map((item) => item.title);
		const at = (title: string) => found.indexOf(title);
		expect(at("Create Tween")).toBeGreaterThanOrEqual(0);
		expect(at("Create Tween")).toBeLessThan(at("Cast to Tween"));
		expect(at("Play Tween")).toBeLessThan(at("Cast to Tween"));
		expect(at("TweenInfo")).toBeLessThan(at("Cast to Tween"));
		// "between" in its summary is not "tween".
		expect(found).not.toContain("Vector3 Angle");
	});

	it("still finds a cast by its own name", async () => {
		const { castItems } = await import("../src/app/menuSearch.js");
		const items = [...libraryItems(registry, "roblox", []), ...castItems(registry, "roblox")];
		const found = searchMenu("cast to tween", sources(items), undefined).map((i) => i.title);
		expect(found[0]).toBe("Cast to Tween");
	});
});
