/**
 * Members the engine has deprecated: kept in every catalogue and marked,
 * listed struck through and after everything in use, offered by completion
 * the same way, and warned about on a node that uses one. And the old
 * spellings the documentation has dropped, which a hand-written list adds.
 */

import { readFileSync } from "node:fs";
import { CompletionContext } from "@codemirror/autocomplete";
import { EditorState } from "@codemirror/state";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEPRECATED_TAG, DEPRECATED_TAG_CLASS, DeprecatedTag } from "../src/app/DeprecatedTag.jsx";
import { luauCompletionSource } from "../src/app/luauCompletions.js";
import { TOOLTIP_STYLE } from "../src/app/luauTheme.js";
import { memberPresets } from "../src/app/memberPresets.js";
import {
	buildPresets,
	deprecatedDatatypeItems,
	deprecatedTitle,
	flattenGroups,
	groupMenu,
	libraryItems,
	type MenuItem,
	type MenuSources,
	memberItems,
	namedItems,
	replacementOf,
	rowClass,
	searchMenu,
	serviceItems,
	writtenMember,
} from "../src/app/menuSearch.js";
import { rowTitle } from "../src/app/NodeMenu.jsx";
import { propertyMatches } from "../src/app/PropertyField.jsx";
import { rankMatches } from "../src/app/ValuePicker.jsx";
import { validate } from "../src/core/compiler/validate.js";
import { importLuau } from "../src/core/import/fromLuau.js";
import { LEGACY_MEMBERS } from "../src/core/legacyMembers.js";
import { hoverAt } from "../src/core/luau/hover.js";
import { eventsOf as eventsInCode, methodsOf } from "../src/core/luau/infer.js";
import { membersOfType } from "../src/core/members.js";
import { createRegistry } from "../src/core/nodes/index.js";
import {
	currentNote,
	deprecatedMember,
	deprecationMessage,
	ENGINE,
	type EngineCatalogue,
	valueProperties,
	withCurrentReplacements,
	withLegacyMembers,
} from "../src/core/robloxEngine.js";
import generated from "../src/core/robloxEngine.json" with { type: "json" };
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

	it("follow a note that names a deprecated member to a current one", () => {
		// Roblox's own note says to use WorldRoot:FindPartOnRay(), itself deprecated.
		const raw = generated.classes.WorldRoot.methods.find((m) => m.name === "findPartOnRay");
		expect(raw?.deprecatedNote).toContain("WorldRoot:FindPartOnRay()");
		expect(deprecatedMember("Workspace", "methods", "findPartOnRay")?.note).toBe(
			deprecatedMember("Workspace", "methods", "FindPartOnRay")?.note,
		);
		expect(deprecatedMember("Workspace", "methods", "findPartOnRay")?.note).toContain(
			"WorldRoot:Raycast()",
		);
		expect(ENGINE.classes.WorldRoot.methods.find((m) => m.name === "Raycast")?.deprecated).not.toBe(
			true,
		);
	});

	it("leave a note naming something current as Roblox wrote it", () => {
		const note = "Use WorldRoot:Raycast() along with RaycastParams for new work.";
		expect(currentNote(ENGINE, note)).toBe(note);
		expect(currentNote(ENGINE, "No member named here.")).toBe("No member named here.");
	});

	it("stop on a loop of notes rather than going round it", () => {
		const member = (name: string, note: string) => ({
			name,
			summary: "",
			params: [],
			returns: "",
			deprecated: true,
			deprecatedNote: note,
		});
		const looped: EngineCatalogue = {
			...ENGINE,
			classes: {
				Thing: {
					summary: "",
					properties: [],
					events: [],
					callbacks: [],
					methods: [member("A", "Use Thing:B() instead."), member("B", "Use Thing:A() instead.")],
				},
			},
		};
		expect(currentNote(looped, "Use Thing:A() instead.")).toBe("Use Thing:A() instead.");
		const fixed = withCurrentReplacements(looped);
		expect(fixed.classes.Thing.methods.map((m) => m.deprecatedNote)).toEqual([
			"Use Thing:B() instead.",
			"Use Thing:A() instead.",
		]);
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

	it("offer a datatype's old spellings by name, struck through and after the one in use", () => {
		const items = libraryItems(registry, "roblox", []);
		const deprecated = deprecatedDatatypeItems(registry, "roblox", undefined);
		for (const [query, old, current] of [
			["magnitude", "Vector3.magnitude", "vector3.magnitude"],
			["lookVector", "CFrame.lookVector", "cframe.lookVector"],
			["connect", "RBXScriptSignal:connect", "event.connect"],
		]) {
			const found = searchMenu(query, sources({ items, deprecated }), undefined);
			const at = found.findIndex((i) => i.title === old);
			expect(at, query).toBeGreaterThan(found.findIndex((i) => i.def.id === current));
			expect(found[at]).toMatchObject({ deprecated: true, runtime: "roblox" });
			expect(found.slice(found.findIndex((i) => i.deprecated)).every((i) => i.deprecated)).toBe(
				true,
			);
		}
		// Not browsed: a menu opened to look around is not the place for them.
		expect(searchMenu("", sources({ items, deprecated }), undefined)).toHaveLength(items.length);
	});

	it("place what an import of the old spelling makes, which warns once wired", () => {
		const deprecated = deprecatedDatatypeItems(registry, "roblox", undefined);
		expect(deprecated.find((i) => i.title === "CFrame.lookVector")).toMatchObject({
			def: { id: "value.member" },
			config: { member: "lookVector", type: "Vector3" },
			// The documentation's own note, since Studio 0.751's catalogue lists the member.
			deprecatedNote: "This property is functionally equivalent to CFrame.LookVector.",
		});
		const lerp = deprecated.find((i) => i.title === "Color3:lerp");
		expect(lerp).toMatchObject({
			def: { id: "call.method" },
			config: { args: 2 },
			literals: { method: { t: "string", v: "lerp" } },
		});
		expect(deprecatedDatatypeItems(registry, "lune", undefined)).toEqual([]);

		// Placed as the row says and wired to a CFrame, Script analysis says so.
		const row = deprecated.find((i) => i.title === "CFrame.lookVector")!;
		const b = new Builder();
		const start = b.node("script.begin");
		const local = b.node("local.declare", { config: { type: "CFrame" } });
		b.lit(local, "name", { t: "string", v: "aim" });
		const node = b.node(row.def.id, { config: row.config });
		b.link(start, "then", local, "in");
		b.link(local, "ref", node, "object");
		const warnings = validate(b.build(), registry).filter((d) => d.node === node);
		expect(warnings.map((d) => d.message)).toEqual([
			'"CFrame.lookVector" is deprecated. This property is functionally equivalent to CFrame.LookVector.',
		]);
	});
});

describe("a datatype's old spellings in a search", () => {
	it("list an old spelling under the heading and in the colour of the member in use", () => {
		const items = libraryItems(registry, "roblox", []);
		const deprecated = deprecatedDatatypeItems(registry, "roblox", undefined);
		for (const [old, current] of [
			["RBXScriptSignal:connect", "event.connect"],
			["RBXScriptSignal:wait", "event.wait"],
			["RBXScriptConnection:disconnect", "connection.disconnect"],
			["Vector3.magnitude", "vector3.magnitude"],
			["Vector2.magnitude", "vector2.magnitude"],
			["CFrame.p", "cframe.position"],
			["CFrame:lerp", "cframe.lerp"],
		]) {
			const row = deprecated.find((i) => i.title === old);
			const now = items.find((i) => i.def.id === current);
			expect(now, current).toBeDefined();
			expect(
				row && { category: row.category, sub: row.subcategory, color: row.color },
				old,
			).toEqual({
				category: now?.category,
				sub: now?.subcategory,
				color: now?.color,
			});
		}
		// Still what an import of `:connect(` places, struck through.
		expect(deprecated.find((i) => i.title === "RBXScriptSignal:connect")).toMatchObject({
			def: { id: "call.method" },
			literals: { method: { t: "string", v: "connect" } },
			deprecated: true,
			deprecatedNote: "Use Connect instead.",
		});
	});

	it("draw `connect` beside Connect Event, not at the foot of the list", () => {
		const items = libraryItems(registry, "roblox", []);
		const deprecated = deprecatedDatatypeItems(registry, "roblox", undefined);
		const drawn = flattenGroups(
			groupMenu(searchMenu("connect", sources({ items, deprecated }), undefined), {
				registry,
				searching: true,
			}),
		);
		const events = drawn.filter((i) => i.category === "Events").map((i) => i.title);
		expect(events[0]).toBe("Connect Event");
		expect(events).toContain("RBXScriptSignal:connect");
		expect(drawn.findIndex((i) => i.title === "RBXScriptSignal:connect")).toBeLessThan(10);
	});

	it("name a datatype's members one way in a search: owner and member", () => {
		const items = libraryItems(registry, "roblox", []);
		const deprecated = deprecatedDatatypeItems(registry, "roblox", undefined);
		const drawn = flattenGroups(
			groupMenu(searchMenu("magnitude", sources({ items, deprecated }), undefined), {
				registry,
				searching: true,
			}),
		);
		expect(drawn.map((i) => i.title)).toEqual([
			"Vector3.Magnitude",
			"Vector3.magnitude",
			// Found by what the documentation says of them: each summary speaks of magnitude.
			"Vector3.unit",
			"Vector3:isClose",
			"Vector2.Magnitude",
			"Vector2.magnitude",
			"Ray.unit",
		]);
		// Typed as code writes it, the member in use is found, and first.
		const typed = searchMenu("Vector2.Magnitude", sources({ items, deprecated }), undefined);
		expect(typed[0]).toMatchObject({
			title: "Vector2.Magnitude",
			def: { id: "vector2.magnitude" },
		});
		// Browsing keeps the library's titles.
		const browsed = searchMenu("", sources({ items }), undefined);
		expect(browsed.find((i) => i.def.id === "vector2.magnitude")?.title).toBe("Vector2 Magnitude");
		// Off a wire carrying the datatype, by the member alone, as its old spelling is.
		const off = deprecatedDatatypeItems(registry, "roblox", from("Vector3"));
		const dragged = searchMenu("magnitude", sources({ items, deprecated: off }), from("Vector3"));
		expect(dragged.map((i) => i.title).slice(0, 1)).toEqual(["Magnitude"]);
		expect(dragged.map((i) => i.title)).toContain("magnitude");
	});

	it("read the member a datatype's node is off its template", () => {
		const member = (id: string) => {
			const def = registry.get(id);
			expect(def, id).toBeDefined();
			return def && writtenMember(def);
		};
		expect(member("vector3.magnitude")).toEqual({
			owner: "Vector3",
			separator: ".",
			name: "Magnitude",
		});
		expect(member("vector3.fuzzyEq")).toMatchObject({ separator: ":", name: "FuzzyEq" });
		expect(member("event.connect")).toMatchObject({ name: "Connect" });
		expect(member("vector3.distance")).toBeUndefined();
		expect(member("roblox.vector3")).toBeUndefined();
	});

	it("offer off a dragged value only its own type's, by the member's name", () => {
		const off = deprecatedDatatypeItems(registry, "roblox", from("CFrame"));
		expect(off.map((i) => i.title)).toContain("lookVector");
		expect(off.every((i) => i.subcategory === "CFrame")).toBe(true);
		const signal = deprecatedDatatypeItems(registry, "roblox", from("RBXScriptSignal"));
		const found = searchMenu("connect", sources({ deprecated: signal }), from("RBXScriptSignal"));
		expect(found.map((i) => i.title)).toEqual(["connect"]);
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
		expect(rankMatches(["Touch", "Touched"], ".Touched")).toEqual(["Touched"]);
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
				// The member, so the canvas can strike it through where the node names it.
				deprecated: "Velocity",
			});
		}
	});

	it("names the member for a Service Function, whose subtitle the canvas strikes through", () => {
		const b = new Builder();
		const start = b.node("script.begin");
		const call = b.node("roblox.serviceCall", {
			config: { service: "Workspace", method: "findPartOnRay" },
		});
		b.link(start, "then", call, "in");
		const [found] = warnings(b.build());
		expect(found).toMatchObject({ node: call, attention: true, deprecated: "findPartOnRay" });
		// Followed past FindPartOnRay, itself deprecated, to what is current.
		expect(found.message).toContain("WorldRoot:Raycast()");
		expect(found.message).not.toContain("FindPartOnRay()");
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
		tag?: string;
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

/** The catalogue as the build wrote it, before anything is added to it. */
const built = generated as unknown as EngineCatalogue;

/** A member list of a class or a datatype, in a catalogue. */
function listed(catalogue: EngineCatalogue, owner: string, kind: "method" | "property" | "event") {
	const list = ({ method: "methods", property: "properties", event: "events" } as const)[kind];
	const found = catalogue.classes[owner] ?? catalogue.datatypes[owner];
	return ((found as unknown as Record<string, { name: string }[]> | undefined)?.[list] ?? []) as {
		name: string;
		summary: string;
		deprecated?: boolean;
		deprecatedNote?: string;
		params?: unknown;
		returns?: string;
	}[];
}

describe("the legacy members", () => {
	it("cover the old spellings of a signal's and a connection's methods", () => {
		const names = LEGACY_MEMBERS.map((m) => `${m.owner}:${m.name}`);
		expect(names).toEqual(
			expect.arrayContaining([
				"RBXScriptSignal:connect",
				"RBXScriptSignal:wait",
				"RBXScriptConnection:disconnect",
			]),
		);
		expect(new Set(names).size).toBe(names.length);
	});

	it("leave the datatypes' lowercase spellings to the catalogue, which lists them again (Studio 0.751)", () => {
		const names = LEGACY_MEMBERS.map((m) => `${m.owner}.${m.name}`);
		for (const [owner, kind, name] of [
			["Vector3", "property", "magnitude"],
			["Vector3", "property", "unit"],
			["CFrame", "property", "p"],
			["CFrame", "property", "lookVector"],
			["CFrame", "method", "inverse"],
			["Color3", "method", "lerp"],
		] as const) {
			expect(names).not.toContain(`${owner}.${name}`);
			expect(listed(built, owner, kind).find((m) => m.name === name)?.deprecated).toBe(true);
		}
		// Beside the member in use: the one of another case, or the one the note names.
		expect(replacementOf("Vector3", "property", "magnitude")).toBe("Magnitude");
		expect(replacementOf("CFrame", "property", "p")).toBe("Position");
		expect(replacementOf("CFrame", "method", "inverse")).toBe("Inverse");
		expect(replacementOf("Vector3", "method", "isClose")).toBe("FuzzyEq");
		expect(replacementOf("Vector3", "method", "notAMethod")).toBe("notAMethod");
		const props = (owner: string) =>
			listed(ENGINE, owner, "property") as unknown as {
				name: string;
				type: string;
				deprecated?: boolean;
			}[];
		const old = props("CFrame").find((m) => m.name === "p");
		expect(old).toMatchObject({
			deprecated: true,
			type: props("CFrame").find((m) => m.name === "Position")?.type,
		});
		expect(props("Vector3").find((m) => m.name === "magnitude")?.type).toBe("number");
		// Read off a value, as `cf.p` is.
		expect(valueProperties("CFrame").find((m) => m.name === "p")?.deprecated).toBe(true);
	});

	it("are none of them in the built catalogue, and each replaces one that is", () => {
		// One the documentation lists again is the catalogue's: take it out of the list.
		for (const member of LEGACY_MEMBERS) {
			const members = listed(built, member.owner, member.kind);
			expect(members.map((m) => m.name)).not.toContain(member.name);
			expect(members.map((m) => m.name)).toContain(member.replacement);
		}
	});

	it("are added once, deprecated, shaped like what replaced them and in our own words", () => {
		for (const member of LEGACY_MEMBERS) {
			const members = listed(ENGINE, member.owner, member.kind);
			const old = members.filter((m) => m.name === member.name);
			const current = members.find((m) => m.name === member.replacement);
			expect(old).toHaveLength(1);
			expect(old[0]).toMatchObject({
				deprecated: true,
				deprecatedNote: `Use ${member.replacement} instead.`,
				summary: `The old spelling of ${member.replacement}.`,
			});
			expect(old[0].params).toEqual(current?.params);
			expect(old[0].returns).toEqual(current?.returns);
			expect(current?.deprecated).toBeUndefined();
		}
		// The built catalogue itself is left as it was read.
		expect(listed(built, "RBXScriptSignal", "method").map((m) => m.name)).not.toContain("connect");
	});

	it("leave out one the catalogue has, or whose replacement it has not", () => {
		const count = (catalogue: EngineCatalogue, name: string) =>
			listed(catalogue, "Instance", "method").filter((m) => m.name === name).length;
		expect(count(built, "findFirstChild")).toBe(1);
		const merged = withLegacyMembers(built, [
			{ owner: "Instance", kind: "method", name: "findFirstChild", replacement: "FindFirstChild" },
			{ owner: "Instance", kind: "method", name: "notAMethod", replacement: "NotAMethod" },
			{ owner: "NotAClass", kind: "method", name: "old", replacement: "Old" },
		]);
		expect(count(merged, "findFirstChild")).toBe(1);
		expect(count(merged, "notAMethod")).toBe(0);
		// The catalogue's own stays as the documentation words it.
		expect(listed(merged, "Instance", "method").find((m) => m.name === "findFirstChild")).toEqual(
			listed(built, "Instance", "method").find((m) => m.name === "findFirstChild"),
		);
	});

	it("take a class's method or event as they take a datatype's method", () => {
		// Not members the engine has: the list's own shape, on names nothing uses.
		const merged = withLegacyMembers(built, [
			{ owner: "Instance", kind: "method", name: "zzOldClone", replacement: "Clone" },
			{ owner: "BasePart", kind: "event", name: "zzOldTouched", replacement: "Touched" },
		]);
		expect(listed(merged, "Instance", "method").find((m) => m.name === "zzOldClone")).toMatchObject(
			{ deprecated: true, deprecatedNote: "Use Clone instead.", returns: "Instance" },
		);
		expect(
			listed(merged, "BasePart", "event").find((m) => m.name === "zzOldTouched")?.deprecated,
		).toBe(true);
		expect(listed(built, "Instance", "method").map((m) => m.name)).not.toContain("zzOldClone");
	});

	it("answer as deprecated by their exact name, and leave a class of the same name alone", () => {
		expect(deprecatedMember("RBXScriptSignal", "methods", "connect")).toEqual({
			note: "Use Connect instead.",
		});
		expect(deprecatedMember("RBXScriptSignal", "methods", "Connect")).toBeUndefined();
		expect(deprecatedMember("RBXScriptSignal", "events", "connect")).toBeUndefined();
		expect(deprecatedMember("RBXScriptConnection", "methods", "disconnect")).toBeDefined();
		// `Instance` is a class and a datatype both: the class answers.
		expect(deprecatedMember("Instance", "methods", "findFirstChild")).toBeDefined();
		expect(deprecatedMember("Instance", "methods", "FindFirstChild")).toBeUndefined();
	});

	it("are offered by completion struck through, tagged and last", () => {
		const options = offered("local part: BasePart = nil\npart.Touched:|");
		const old = options.find((o) => o.label === "connect");
		expect(old).toMatchObject({ deprecated: true, tag: DEPRECATED_TAG, boost: -99 });
		expect(old?.info).toBe("Deprecated. Use Connect instead. The old spelling of Connect.");
		expect(options.filter((o) => o.label === "connect")).toHaveLength(1);
		expect(options.find((o) => o.label === "wait")?.deprecated).toBe(true);
		const current = options.find((o) => o.label === "Connect");
		expect(current).toBeDefined();
		expect(current?.deprecated).toBeUndefined();
		expect(current?.tag).toBeUndefined();
	});

	it("say so on hover, with what to use", () => {
		const src = "local changed: RBXScriptSignal = nil\nchanged:connect(print)";
		expect(hoverAt(src, src.lastIndexOf("connect") + 1, true)).toMatchObject({
			role: "method",
			deprecated: "Use Connect instead.",
		});
	});

	it("warn on a Call Method that uses one", () => {
		const call = (method: string) => {
			const b = new Builder();
			const start = b.node("script.begin");
			const local = b.node("local.declare", { config: { type: "RBXScriptConnection" } });
			b.lit(local, "name", { t: "string", v: "touched" });
			const node = b.node("call.method");
			b.lit(node, "method", { t: "string", v: method });
			b.link(start, "then", local, "in");
			b.link(local, "ref", node, "object");
			return validate(b.build(), registry).filter((d) => d.message.includes("is deprecated"));
		};
		expect(call("disconnect")).toMatchObject([
			{
				severity: "warning",
				message: '"RBXScriptConnection:disconnect" is deprecated. Use Disconnect instead.',
				pin: "method",
				attention: true,
			},
		]);
		expect(call("Disconnect")).toEqual([]);
	});
});

/** A file read in as a graph, its nodes by what they are. */
function imported(source: string, rewrites?: { connect?: boolean }) {
	const result = importLuau(source, {
		name: "Legacy",
		scriptClass: "Script",
		target: "roblox",
		idPrefix: "old",
		locals: "local",
		...(rewrites ? { rewrites } : {}),
	});
	if (!result.ok) throw new Error(result.error);
	return result.script;
}

describe("importing Luau that uses a legacy member", () => {
	const HANDLER = "local function onTouch(hit)\n\tprint(hit)\nend\n";

	it("knows what `connect` gives back: a connection, as Connect does", () => {
		// Disconnect has a node of its own, taken only for a value known to be a connection.
		const script = imported(
			`local part: BasePart = script.Parent\n${HANDLER}local held = part.Touched:connect(onTouch)\nheld:Disconnect()\n`,
		);
		expect(script.nodes.map((n) => n.def)).toContain("connection.disconnect");
	});

	it("keeps the old spelling on a Call Method, which carries the warning", () => {
		const script = imported(
			`local part: BasePart = script.Parent\n${HANDLER}local held: RBXScriptConnection = part.Touched:connect(onTouch)\nheld:disconnect()\n`,
		);
		const call = script.nodes.find((n) => n.def === "call.method");
		expect(call?.literals?.method).toEqual({ t: "string", v: "disconnect" });
		expect(script.nodes.map((n) => n.def)).not.toContain("connection.disconnect");
		const warnings = validate(script, registry).filter((d) => d.message.includes("is deprecated"));
		expect(warnings).toMatchObject([
			{
				node: call?.id,
				message: '"RBXScriptConnection:disconnect" is deprecated. Use Disconnect instead.',
			},
		]);
	});

	it("makes Connect Event of `connect` where the import was asked to rewrite it", () => {
		const source =
			"local part: BasePart = script.Parent\npart.Touched:connect(function(hit)\n\tprint(hit)\nend)\n";
		expect(imported(source, { connect: true }).nodes.map((n) => n.def)).toContain("event.connect");
		// Not asked: the file's own spelling stays, as code.
		const kept = imported(source);
		expect(kept.nodes.map((n) => n.def)).not.toContain("event.connect");
		const code = kept.nodes.find((n) => n.def === "code.custom")?.literals?.code;
		expect(code).toMatchObject({ v: expect.stringContaining(":connect(function(hit)") });
	});
});

describe("the Deprecated tag", () => {
	const { script } = onPart("roblox.getProperty", "instance", () => {});
	const old = memberItems({ script, registry }, from("BasePart")).find(
		(i) => i.title === "Velocity",
	)!;

	it("leads what a menu row says when pointed at, before what the member does", () => {
		const title = rowTitle({ ...old, summary: "Reads Part.Velocity, which is a Vector3." });
		expect(title).toBe(
			"Deprecated. Use AssemblyLinearVelocity instead.\nReads Part.Velocity, which is a Vector3.",
		);
		expect(rowTitle({ title: "Position", summary: "Reads it." })).toBe("Reads it.");
		expect(rowTitle({ title: "ClassName", summary: "Reads it.", readOnly: true })).toBe(
			"Reads it.\nRead-only: a script can read it, not set it.",
		);
	});

	it("is one piece of markup, a hint where a row's trailing marks are hints", () => {
		expect(renderToStaticMarkup(createElement(DeprecatedTag, { hint: true }))).toBe(
			`<span class="hint ${DEPRECATED_TAG_CLASS}">${DEPRECATED_TAG}</span>`,
		);
		expect(renderToStaticMarkup(createElement(DeprecatedTag))).toBe(
			`<span class="${DEPRECATED_TAG_CLASS}">${DEPRECATED_TAG}</span>`,
		);
	});

	it("is on a deprecated row of every list a member is offered in", () => {
		const drawn = {
			"NodeMenu.tsx": "{item.deprecated && <DeprecatedTag hint />}",
			"NodePicker.tsx": "{hit.deprecated && <DeprecatedTag hint />}",
			"ValuePicker.tsx": "{deprecatedOf?.(name) && <DeprecatedTag />}",
			"PropertyField.tsx": "{p.deprecated && <DeprecatedTag />}",
		};
		for (const [file, markup] of Object.entries(drawn)) {
			const source = readFileSync(new URL(`../src/app/${file}`, import.meta.url), "utf8");
			expect(source, file).toContain(markup);
		}
	});

	it("is in the warning colour, under a prefixed class", () => {
		expect(DEPRECATED_TAG_CLASS).toBe("member-tag--deprecated");
		const rule = /\n\.member-tag--deprecated \{([^}]*)\}/.exec(css);
		expect(rule?.[1]).toContain("color: var(--warning)");
		expect(rule?.[1]).toContain("var(--warning) 55%");
		// `.hint` is faint, and would take the colour back on a menu row.
		expect(css).toMatch(
			/\.menu \.item \.hint\.member-tag--deprecated,\s*\.node-picker-hit \.hint\.member-tag--deprecated \{\s*color: var\(--warning\);/,
		);
	});

	it("is on a deprecated completion, drawn the same and readable on the selected row", () => {
		const options = offered("local part: BasePart = nil\npart.|");
		expect(options.find((o) => o.label === "Velocity")?.tag).toBe(DEPRECATED_TAG);
		expect(options.find((o) => o.label === "AssemblyLinearVelocity")?.tag).toBeUndefined();
		expect(TOOLTIP_STYLE[".cm-tooltip-autocomplete .member-tag--deprecated"]).toMatchObject({
			color: "var(--warning)",
		});
		expect(
			TOOLTIP_STYLE[".cm-tooltip-autocomplete li[aria-selected] .member-tag--deprecated"],
		).toMatchObject({ color: "inherit" });
	});
});
