/**
 * Members the engine has deprecated: kept in every catalogue and marked,
 * listed struck through and after everything in use, offered by completion
 * the same way, and warned about on a node that uses one.
 */

import { readFileSync } from "node:fs";
import { CompletionContext } from "@codemirror/autocomplete";
import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { luauCompletionSource } from "../src/app/luauCompletions.js";
import { TOOLTIP_STYLE } from "../src/app/luauTheme.js";
import { memberPresets } from "../src/app/memberPresets.js";
import {
	buildPresets,
	deprecatedTitle,
	libraryItems,
	type MenuItem,
	type MenuSources,
	memberItems,
	namedItems,
	rowClass,
	searchMenu,
	serviceItems,
} from "../src/app/menuSearch.js";
import { propertyMatches } from "../src/app/PropertyField.jsx";
import { rankMatches } from "../src/app/ValuePicker.jsx";
import { validate } from "../src/core/compiler/validate.js";
import { hoverAt } from "../src/core/luau/hover.js";
import { eventsOf as eventsInCode, methodsOf } from "../src/core/luau/infer.js";
import { membersOfType } from "../src/core/members.js";
import { createRegistry } from "../src/core/nodes/index.js";
import { deprecatedMember, deprecationMessage, ENGINE } from "../src/core/robloxEngine.js";
import { propertiesOf } from "../src/core/robloxProperties.js";
import { DATATYPE_STATICS } from "../src/core/robloxStatics.js";
import { callDeprecated, callDetail, serviceMethod } from "../src/core/serviceCalls.js";
import { Builder, cursorIn } from "./helpers.js";

const registry = createRegistry();
const css = readFileSync(new URL("../src/app/theme.css", import.meta.url), "utf8");

describe("the catalogues", () => {
	it("keep a deprecated property, marked, with what to use instead", () => {
		const velocity = propertiesOf("Part").find((p) => p.name === "Velocity");
		expect(velocity).toMatchObject({
			type: "Vector3",
			deprecated: true,
			deprecatedNote: "Use AssemblyLinearVelocity instead.",
		});
		const current = propertiesOf("Part").find((p) => p.name === "AssemblyLinearVelocity");
		expect(current?.deprecated).toBeUndefined();
	});

	it("keep a deprecated service method, marked", () => {
		expect(serviceMethod("Players", "getPlayers")).toMatchObject({
			deprecated: true,
			deprecatedNote:
				"This function is a deprecated variant of Players:GetPlayers() which should be used instead.",
		});
		expect(serviceMethod("Players", "GetPlayers")?.deprecated).toBeUndefined();
	});

	it("keep deprecated methods, events and statics in what the code editor reads", () => {
		expect(methodsOf("Part").find((m) => m.name === "BreakJoints")?.deprecated).toBe(true);
		expect(methodsOf("Part").find((m) => m.name === "GetMass")?.deprecated).toBeUndefined();
		expect(eventsInCode("Part").find((e) => e.name === "StoppedTouching")?.deprecated).toBe(true);
		expect(DATATYPE_STATICS.Color3.find((s) => s.name === "toHSV")?.deprecated).toBe(true);
		expect(DATATYPE_STATICS.Color3.find((s) => s.name === "fromRGB")?.deprecated).toBeUndefined();
	});

	it("answer for a member by its exact name, up the class's ancestors", () => {
		expect(deprecatedMember("Part", "properties", "Velocity")).toEqual({
			note: "Use AssemblyLinearVelocity instead.",
		});
		expect(deprecatedMember("Part", "properties", "brickColor")).toBeDefined();
		expect(deprecatedMember("Part", "properties", "BrickColor")).toBeUndefined();
		expect(deprecatedMember("Part", "events", "Touched")).toBeUndefined();
		expect(deprecatedMember("Part", "methods", "NotAMethod")).toBeUndefined();
		expect(deprecatedMember("NotAClass", "methods", "Destroy")).toBeUndefined();
		expect(deprecatedMember(undefined, "methods", "Destroy")).toBeUndefined();
	});

	it("carry a note only on what is deprecated", () => {
		for (const found of Object.values(ENGINE.classes)) {
			for (const member of [...found.properties, ...found.methods, ...found.events]) {
				if (member.deprecatedNote !== undefined) expect(member.deprecated).toBe(true);
			}
		}
	});

	it("word the warning with the note when there is one", () => {
		expect(
			deprecationMessage("Part.Velocity", { note: "Use AssemblyLinearVelocity instead." }),
		).toBe('"Part.Velocity" is deprecated. Use AssemblyLinearVelocity instead.');
		expect(deprecationMessage("BasePart.OutfitChanged", {})).toBe(
			'"BasePart.OutfitChanged" is deprecated.',
		);
	});
});

/** A local `mantlet` holding a BasePart, with `node` wired to it by `pin`. */
function onPart(def: string, pin: string, set: (b: Builder, id: string) => void) {
	const b = new Builder();
	const start = b.node("script.begin");
	const local = b.node("local.declare", { config: { type: "BasePart" } });
	b.lit(local, "name", { t: "string", v: "mantlet" });
	const node = b.node(def);
	set(b, node);
	b.link(start, "then", local, "in");
	if (pin !== "") b.link(local, "ref", node, pin);
	return { script: b.build(), node, local, b };
}

const from = (type: string) => ({
	ref: { node: "x", pin: "ref" },
	side: "out" as const,
	pin: { id: "ref", name: "", kind: "data" as const, type },
});

function sources(parts: Partial<MenuSources>): MenuSources {
	return {
		items: [],
		services: [],
		lune: [],
		names: [],
		draggedService: [],
		draggedMembers: [],
		...parts,
	};
}

describe("the menus", () => {
	const { script } = onPart("roblox.getProperty", "instance", () => {});

	it("mark a deprecated member, and only that", () => {
		const fields = membersOfType({ script, registry }, "BasePart");
		expect(fields.find((f) => f.name === "Velocity")).toMatchObject({
			deprecated: true,
			deprecatedNote: "Use AssemblyLinearVelocity instead.",
		});
		expect(fields.find((f) => f.name === "Position")?.deprecated).toBeUndefined();
	});

	it("carry the mark onto a local's member entries", () => {
		const base = buildPresets(script, null, registry);
		const items = libraryItems(registry, "roblox", memberPresets(base, script, registry, []));
		expect(items.find((i) => i.title === "mantlet.Velocity")?.deprecated).toBe(true);
		expect(items.find((i) => i.title === "mantlet.Anchored")?.deprecated).toBeUndefined();
	});

	it("carry it onto the members of a dragged value", () => {
		const items = memberItems({ script, registry }, from("BasePart"));
		expect(items.find((i) => i.title === "Velocity")?.deprecated).toBe(true);
		expect(items.find((i) => i.title === "AssemblyLinearVelocity")?.deprecated).toBeUndefined();
	});

	it("carry it onto a service's methods and events, and a class's own name", () => {
		const services = serviceItems(registry, "roblox", undefined);
		expect(services.find((i) => i.title === "Players:getPlayers")?.deprecated).toBe(true);
		expect(services.find((i) => i.title === "Players:GetPlayers")?.deprecated).toBeUndefined();
		const event = services.find((i) => i.key.startsWith("service-event:") && i.deprecated);
		expect(event).toBeDefined();
		const names = namedItems(registry, "roblox");
		expect(names.find((i) => i.title === "BodyVelocity")?.deprecated).toBe(true);
		expect(names.find((i) => i.title === "Part")?.deprecated).toBeUndefined();
	});

	it("draw a deprecated row struck through, under a prefixed class", () => {
		const items = memberItems({ script, registry }, from("BasePart"));
		const old = items.find((i) => i.title === "Velocity")!;
		const current = items.find((i) => i.title === "AssemblyLinearVelocity")!;
		expect(rowClass(old)).toBe("menu-row-deprecated");
		expect(rowClass(current)).toBeUndefined();
		expect(deprecatedTitle(old)).toBe("Deprecated. Use AssemblyLinearVelocity instead.");
		expect(deprecatedTitle(current)).toBeUndefined();

		const rule =
			/\.menu \.item\.menu-row-deprecated \.name,\s*\.node-picker-hit\.menu-row-deprecated \.title \{([^}]*)\}/.exec(
				css,
			);
		expect(rule?.[1]).toContain("text-decoration: line-through");
		expect(rule?.[1]).toContain("color: var(--fg-muted)");
		// Never a bare modifier: `deprecated` alone would meet any other rule of that name.
		expect(css).not.toMatch(/[\s,]\.deprecated[\s,{.:]/);
	});

	it("list them while browsing, since a drag asks what the value holds", () => {
		const draggedMembers = memberItems({ script, registry }, from("BasePart"));
		const browsed = searchMenu("", sources({ draggedMembers }), from("BasePart"));
		expect(browsed.map((i) => i.title)).toContain("Velocity");
	});

	it("rank a deprecated match after every one in use, however well it matches", () => {
		const draggedMembers = memberItems({ script, registry }, from("BasePart"));
		const found = searchMenu("velocity", sources({ draggedMembers }), from("BasePart"));
		const titles = found.map((i) => i.title);
		expect(titles).toContain("Velocity");
		expect(titles.indexOf("AssemblyLinearVelocity")).toBeLessThan(titles.indexOf("Velocity"));
		const firstOld = found.findIndex((i) => i.deprecated);
		expect(found.slice(firstOld).every((i: MenuItem) => i.deprecated)).toBe(true);
	});
});

describe("the Inspector's pickers", () => {
	it("put a deprecated property after the ones in use", () => {
		const names = propertyMatches("BasePart", "velocity").settable;
		expect(names.map((p) => p.name)).toContain("Velocity");
		const firstOld = names.findIndex((p) => p.deprecated);
		expect(firstOld).toBeGreaterThan(0);
		expect(names.slice(firstOld).every((p) => p.deprecated)).toBe(true);
	});

	it("put a deprecated value after the ones in use when searching", () => {
		const old = (name: string) => name === "Touch";
		expect(rankMatches(["Touch", "Touched", "TouchEnded"], "touch", undefined, old)).toEqual([
			"Touched",
			"TouchEnded",
			"Touch",
		]);
		expect(rankMatches(["Touch", "Touched"], "touch")?.[0]).toBe("Touch");
	});

	it("say a call is deprecated, and what to use", () => {
		expect(callDeprecated("Players:getPlayers")).toBe(true);
		expect(callDeprecated("Players:GetPlayers")).toBe(false);
		expect(callDeprecated("Players:NotAMethod")).toBe(false);
		expect(callDetail("Players:getPlayers")).toMatch(/^Deprecated\. /);
	});
});

describe("Script analysis", () => {
	const warnings = (script: Parameters<typeof validate>[0]) =>
		validate(script, registry).filter((d) => d.message.includes("is deprecated"));

	it("warns on Set Property and Get Property of a deprecated property", () => {
		for (const def of ["roblox.setProperty", "roblox.getProperty"]) {
			const { script, node } = onPart(def, "instance", (b, id) =>
				b.lit(id, "property", { t: "string", v: "Velocity" }),
			);
			const found = warnings(script);
			expect(found).toHaveLength(1);
			expect(found[0]).toEqual({
				severity: "warning",
				message: '"BasePart.Velocity" is deprecated. Use AssemblyLinearVelocity instead.',
				node,
				pin: "property",
				attention: true,
			});
		}
	});

	it("warns on Get Member of one", () => {
		const { script, node } = onPart("value.member", "object", () => {});
		script.nodes.find((n) => n.id === node)!.config = { member: "Velocity", type: "Vector3" };
		expect(warnings(script)).toMatchObject([{ severity: "warning", node, attention: true }]);
	});

	it("warns on Get Event and On Event of a deprecated event", () => {
		const get = onPart("roblox.getEvent", "instance", (b, id) =>
			b.lit(id, "event", { t: "string", v: "StoppedTouching" }),
		);
		expect(warnings(get.script)).toMatchObject([
			{
				node: get.node,
				pin: "event",
				message:
					'"BasePart.StoppedTouching" is deprecated. This event is deprecated in favor of BasePart.TouchEnded, which should be used instead.',
			},
		]);

		const on = onPart("event.on", "instance", () => {});
		on.script.nodes.find((n) => n.id === on.node)!.config = {
			event: "StoppedTouching",
			params: [],
		};
		expect(warnings(on.script)).toMatchObject([{ node: on.node, attention: true }]);
	});

	it("warns on Call Method of a deprecated method, with a colon", () => {
		const { script, node } = onPart("call.method", "object", (b, id) =>
			b.lit(id, "method", { t: "string", v: "BreakJoints" }),
		);
		const found = warnings(script);
		expect(found).toHaveLength(1);
		expect(found[0]).toMatchObject({ node, pin: "method", attention: true });
		expect(found[0].message).toMatch(/^"BasePart:BreakJoints" is deprecated\. /);
	});

	it("warns on a Service Function set to a deprecated method", () => {
		for (const def of ["roblox.serviceCall", "roblox.serviceValue"]) {
			const b = new Builder();
			const node = b.node(def, { config: { service: "Players", method: "getPlayers" } });
			const found = warnings(b.build());
			expect(found).toHaveLength(1);
			expect(found[0]).toMatchObject({ severity: "warning", node, attention: true });
			expect(found[0].message).toMatch(/^"Players:getPlayers" is deprecated\. /);
		}
	});

	it("is a warning, never an error: the graph still compiles", () => {
		const { script } = onPart("roblox.setProperty", "instance", (b, id) =>
			b.lit(id, "property", { t: "string", v: "Velocity" }),
		);
		const about = validate(script, registry).filter((d) => d.message.includes("Velocity"));
		expect(about.every((d) => d.severity === "warning")).toBe(true);
	});

	it("says nothing of a member in use", () => {
		const { script } = onPart("roblox.setProperty", "instance", (b, id) =>
			b.lit(id, "property", { t: "string", v: "AssemblyLinearVelocity" }),
		);
		expect(warnings(script)).toEqual([]);
		const b = new Builder();
		b.node("roblox.serviceValue", { config: { service: "Players", method: "GetPlayers" } });
		expect(warnings(b.build())).toEqual([]);
	});

	it("says nothing when the wire does not say which class it is", () => {
		const { script } = onPart("roblox.setProperty", "", (b, id) =>
			b.lit(id, "property", { t: "string", v: "Velocity" }),
		);
		expect(warnings(script)).toEqual([]);
	});

	it("says nothing in a Lune graph", () => {
		const { script } = onPart("roblox.getProperty", "instance", (b, id) =>
			b.lit(id, "property", { t: "string", v: "Velocity" }),
		);
		expect(warnings({ ...script, target: "lune" })).toEqual([]);
	});
});

/** The completions offered at `|`. */
function offered(source: string) {
	const { doc, pos } = cursorIn(source);
	const context = new CompletionContext(EditorState.create({ doc }), pos, false);
	const result = luauCompletionSource(
		() => [],
		() => "roblox",
	)(context);
	return (result?.options ?? []) as {
		label: string;
		deprecated?: true;
		boost?: number;
		info?: unknown;
	}[];
}

describe("completion in the code editor", () => {
	it("offers a deprecated property, marked and ranked last", () => {
		const options = offered("local part: BasePart = nil\npart.|");
		const velocity = options.find((o) => o.label === "Velocity");
		expect(velocity).toMatchObject({ deprecated: true, boost: -99 });
		expect(velocity?.info).toBe("Deprecated. Use AssemblyLinearVelocity instead.");
		const current = options.find((o) => o.label === "AssemblyLinearVelocity");
		expect(current?.deprecated).toBeUndefined();
		expect(current?.boost).toBeUndefined();
	});

	it("offers a deprecated event and method the same way", () => {
		const dot = offered("local part: BasePart = nil\npart.|");
		expect(dot.find((o) => o.label === "StoppedTouching")?.deprecated).toBe(true);
		expect(dot.find((o) => o.label === "Touched")?.deprecated).toBeUndefined();
		const colon = offered("local part: BasePart = nil\npart:|");
		expect(colon.find((o) => o.label === "BreakJoints")?.deprecated).toBe(true);
		expect(colon.find((o) => o.label === "GetMass")?.deprecated).toBeUndefined();
	});

	it("offers deprecated statics, library functions and enums", () => {
		expect(offered("Color3.|").find((o) => o.label === "toHSV")?.deprecated).toBe(true);
		expect(offered("table.|").find((o) => o.label === "foreach")?.deprecated).toBe(true);
		expect(offered("table.|").find((o) => o.label === "insert")?.deprecated).toBeUndefined();
		expect(offered("local e = Enum.|").find((o) => o.label === "CellBlock")?.deprecated).toBe(true);
		expect(
			offered("local e = Enum.|").find((o) => o.label === "Material")?.deprecated,
		).toBeUndefined();
	});

	it("strikes a deprecated row through", () => {
		expect(TOOLTIP_STYLE[".luau-completion-deprecated .cm-completionLabel"]).toMatchObject({
			textDecoration: "line-through",
		});
	});
});

describe("hover in the code editor", () => {
	const at = (src: string, word: string) => hoverAt(src, src.lastIndexOf(word) + 1, true);

	it("says an engine member is deprecated, and what to use", () => {
		const src = "local part: BasePart = nil\nprint(part.Velocity)";
		expect(at(src, "Velocity")).toMatchObject({
			role: "property",
			deprecated: "Use AssemblyLinearVelocity instead.",
		});
	});

	it("says so of a method and an event", () => {
		const method = "local part: BasePart = nil\npart:BreakJoints()";
		expect(at(method, "BreakJoints")?.deprecated).toBeDefined();
		const event = "local part: BasePart = nil\npart.StoppedTouching:Connect(print)";
		expect(at(event, "StoppedTouching")?.deprecated).toBeDefined();
	});

	it("says nothing of one in use", () => {
		const src = "local part: BasePart = nil\nprint(part.Position)";
		expect(at(src, "Position")).not.toHaveProperty("deprecated");
	});
});
