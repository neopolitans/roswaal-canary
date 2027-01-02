/**
 * What the node palette lists, and in what order.
 *
 * The data half of `NodeMenu.tsx`: every kind of entry the palette offers --
 * library nodes, the graph's own presets, service methods, Lune calls, names
 * of services and classes, members of a dragged value -- how a query scores
 * them, and how the matches are grouped under headings. No React, so all of it
 * can be tested without a page.
 *
 * Not what the menu draws or how it is driven: the keyboard, the filter chips
 * and the rows are the component's.
 */

import { aliasScore } from "../core/aliases.js";
import { categoryLabel } from "../core/categories.js";
import { collectionQueryFrom } from "../core/collectionLookup.js";
import { callbackPresets, presetHeading } from "../core/collectionPresets.js";
import { analyseQuery } from "../core/collectionQuery.js";
import { COLLECTION_CALLBACK, COLLECTION_TYPE } from "../core/collections.js";
import {
	CONSTRUCT,
	CONSTRUCTORS,
	constructorConfig,
	constructorText,
	constructPins,
	ENUM_ITEM,
	ENUM_OPTIONS,
	enumDeprecated,
	enumItemPins,
	enumSummary,
	libraryNodeFor,
} from "../core/constructors.js";
import { CREATABLE_CLASS_OPTIONS } from "../core/creatable.js";
import { bindsParameters } from "../core/functionBody.js";
import {
	type GraphId,
	hoistedFunctions,
	paramsVisibleFrom,
	visibleFrom,
} from "../core/functionGraph.js";
import { keywordNodes, spelledAsCode, typedName } from "../core/keywords.js";
import { LEGACY_MEMBERS } from "../core/legacyMembers.js";
import { luneMenuItems, lunePins } from "../core/luneCalls.js";
import { LUAU_PRIMITIVES } from "../core/luneTypes.js";
import { type MemberLookup, membersOfType } from "../core/members.js";
import { namedResultRef } from "../core/namedResults.js";
import { FUNCTION_NODES, signatureOf, signatureText } from "../core/nodes/flow.js";
import {
	categories,
	type Registry,
	resolveNodePins,
	subcategories,
	ZUP_CONVERSIONS,
} from "../core/nodes/index.js";
import { classify, classifyFor, runtimeLabelFor } from "../core/nodes/runtimes.js";
import { pinTypeOf } from "../core/nodes/variables.js";
import { TYPE_OPTIONS } from "../core/roblox.js";
import { ENGINE, valueProperties } from "../core/robloxEngine.js";
import { eventsOf } from "../core/robloxEvents.js";
import type {
	GraphNode,
	Literal,
	NodeConfig,
	NodeDef,
	NodeScript,
	PinDef,
	PinRef,
} from "../core/schema.js";
import { ENGINE_TYPES } from "../core/schema.js";
import {
	callSignature,
	type NamedType,
	SCRIPT_CALL,
	SCRIPT_VALUE,
	scriptCallPins,
} from "../core/scriptCalls.js";
import { nameItems, serviceMenuItems, servicePins } from "../core/serviceCalls.js";
import { landingPins, localRefFor } from "./edits.js";
import { configText, functionNameOf, paramsOf } from "./nodeConfig.js";
import { nodeColor, pinColor } from "./palette.js";
import { MENU_FILTERS, type MenuFilter } from "./preferences.js";

/** The pin a menu was dragged off. See `MenuAnchor.from`. */
export interface WireFrom {
	ref: PinRef;
	side: "in" | "out";
	pin: PinDef;
	/**
	 * The service the wire carries, when it carries one.
	 *
	 * Set by the canvas, which can see the node the wire left — a pin typed
	 * as a service class, or a Get Service, whose service is a literal and so
	 * cannot be read off the pin's type. The menu opens on that service's
	 * methods, which is the whole gesture: drag a service out, ask it what it
	 * can do.
	 */
	service?: string;
	/**
	 * The query of the Collection the wire carries, when it carries one whose
	 * query is typed into its Create Collection. Set by the canvas, as
	 * `service` is. The menu opens on the callbacks for what that query
	 * matches: On Touched for a collection of parts.
	 */
	collectionQuery?: string;
	/**
	 * The input this wire was picked up from, when it was: a node picked for it
	 * goes in between, fed by the wire and feeding this. See `insertIntoWire`.
	 */
	reader?: { ref: PinRef; pin: PinDef };
}

/** Where the menu opens, and what it opens for. */
export interface MenuAnchor {
	/**
	 * Viewport position. The menu is `position: fixed`, so it must not be
	 * canvas-relative — that opens it a sidebar's width off.
	 */
	screen: { x: number; y: number };
	/** Where a spawned node should land, in world coordinates. */
	world: { x: number; y: number };
	/**
	 * The pin this menu was dragged off, if it was.
	 *
	 * Set when a wire is released over empty canvas. It does two things: the
	 * list is narrowed to nodes that could actually take the wire, and the node
	 * you pick is wired up on arrival — which is the whole point, and what
	 * anyone who already knows node graphs will expect.
	 */
	from?: WireFrom;
	/** What the search starts as: "Cast to", from a pin's Cast To. */
	query?: string;
}

/** A named instance of a node type: "Get health", "Set health", "Get greet". */
export interface Preset {
	key: string;
	title: string;
	category: string;
	summary?: string;
	defId: string;
	config: NodeConfig;
	/** Swatch colour; presets use their value's type rather than a category. */
	color: string;
	/**
	 * This entry reads a member off the value the preset gives: `input.throttle`.
	 *
	 * Picking it places both nodes, wired — the getter and a Get Member on its
	 * output. Two nodes rather than one, because that is what the graph holds
	 * either way and the entry only saves the placing of them.
	 */
	member?: { name: string; type?: string };
	/**
	 * Offered while searching, not while browsing.
	 *
	 * A `BasePart` local has two hundred properties, and a menu opened to look
	 * around should not be two hundred entries of one local's members deep.
	 * They are what you find when you type, which is when you have something in
	 * mind to find.
	 */
	deep?: boolean;
	/** See `MenuItem.pins`: the pins this entry arrives with, where its config decides them. */
	pins?: { inputs: PinDef[]; outputs: PinDef[] };
	/** The member it reads is one a script can read and not set: drawn with a lock. */
	readOnly?: true;
	/**
	 * What it names is something the engine has deprecated: still offered, as
	 * Studio offers it, struck through and after everything in use.
	 */
	deprecated?: true;
	/** What the documentation says to use instead, where it says. */
	deprecatedNote?: string;
}

/** One row of the palette. */
export interface MenuItem {
	key: string;
	title: string;
	category: string;
	/** Set only for the datatypes, which group one level deeper. */
	subcategory?: string;
	summary?: string;
	color: string;
	pure: boolean;
	/**
	 * What narrowing this item answers to: the runtime it needs, or `graph`
	 * when the item is not a library node at all but something this document
	 * declares — a variable, a local, a function, a parameter.
	 */
	runtime: MenuFilter;
	/**
	 * What the tag reads, when it is not simply the filter's own name.
	 *
	 * `Lune: @lune/roblox` for a Roblox datatype in a Lune graph: it answers to
	 * the Lune filter, and saying only "Lune" would suggest the runtime has it
	 * on its own. The module is the whole reason it is here.
	 */
	runtimeLabel?: string;
	def: NodeDef;
	config?: NodeConfig;
	/** See `Preset.member`: this entry places a getter and a Get Member on it. */
	member?: { name: string; type?: string };
	/** See `Preset.deep`: offered while searching rather than while browsing. */
	deep?: boolean;
	/** See `Preset.readOnly`. */
	readOnly?: true;
	/** See `Preset.deprecated`. */
	deprecated?: true;
	deprecatedNote?: string;
	/**
	 * The pins this item would arrive with, where its config decides them.
	 *
	 * Only the service calls set it. A wire in flight filters the menu by what
	 * a node can receive, and "Service Function" declares no pins of its own —
	 * so without this, dragging a boolean into the menu would hide the very
	 * entry that gives a boolean back.
	 */
	pins?: { inputs: PinDef[]; outputs: PinDef[] };
	/**
	 * Values typed into the node's own pins on arrival.
	 *
	 * A config decides what a node *is*; a literal is what somebody would have
	 * typed into it. Get Service's service and New Instance's class name are
	 * literals — they are pins with a value — so an entry that offers "the
	 * ReplicatedStorage one" has to be able to fill one in.
	 */
	literals?: Record<string, Literal>;
	/**
	 * What this row makes, for a search that asks for one made: `new Part`,
	 * `make CFrame`. The class, the datatype (and the constructor as written,
	 * `CFrame.lookAt`) or the enum. See `makeItems`.
	 */
	made?: { kind: "instance" | "constructor" | "enum"; name: string; call?: string };
	/**
	 * A few faint words after the title, for a row named after what it is
	 * for rather than the node it places: **Part** places a New Instance,
	 * **ReplicatedStorage** a Get Service.
	 */
	detail?: string;
	/**
	 * The datatype member a library node is, which a search titles it by:
	 * Magnitude is `Vector3.Magnitude` beside its old spelling
	 * `Vector3.magnitude` and beside `Vector2.Magnitude`. See `writtenMember`.
	 */
	written?: WrittenMember;
}

/** A datatype's member as code writes it: `Vector3.Magnitude`, `CFrame:Lerp`. */
export interface WrittenMember {
	owner: string;
	separator: "." | ":";
	name: string;
}

/**
 * The library's nodes that are a datatype's member but write more than it:
 * Connect Event and Connect Once write the handler as well, so they have no
 * template to read it from.
 */
const BUILTIN_MEMBERS: Readonly<Record<string, WrittenMember>> = {
	"event.connect": { owner: "RBXScriptSignal", separator: ":", name: "Connect" },
	"event.once": { owner: "RBXScriptSignal", separator: ":", name: "Once" },
};

/** `$in.v.Magnitude`, or `$in.a:Lerp(...)` with one level of brackets inside. */
const MEMBER_TEMPLATE =
	/^\$in\.([A-Za-z_]\w*)(?:\.([A-Za-z_]\w*)|:([A-Za-z_]\w*)\((?:[^()]|\([^()]*\))*\))$/;

/**
 * The one datatype member a library node reads or calls, read off its
 * template so the two cannot drift: `$in.v.Magnitude` on a Vector3 pin is
 * `Vector3.Magnitude`. Undefined for a node that does anything more.
 */
export function writtenMember(def: NodeDef): WrittenMember | undefined {
	if (Object.hasOwn(BUILTIN_MEMBERS, def.id)) return BUILTIN_MEMBERS[def.id];
	const spec = def.compilesTo;
	const outputs = spec.kind === "expr" ? Object.values(spec.outputs) : [];
	const template =
		spec.kind === "expr"
			? outputs.length === 1
				? outputs[0]
				: undefined
			: spec.kind === "builtin"
				? undefined
				: spec.template;
	const read = template === undefined ? null : MEMBER_TEMPLATE.exec(template.trim());
	if (!read) return undefined;
	const owner = def.inputs.find((pin) => pin.id === read[1])?.type;
	if (owner === undefined || !Object.hasOwn(ENGINE.datatypes, owner)) return undefined;
	return read[2] !== undefined
		? { owner, separator: ".", name: read[2] }
		: { owner, separator: ":", name: read[3] };
}

/**
 * A row's title as a search shows it: a datatype's member written out, or by
 * its name alone off a wire that carries the datatype, as the deprecated
 * spellings beside it are named.
 */
function searchTitle(item: MenuItem, carried: string | undefined): string {
	const written = item.written;
	if (!written) return item.title;
	return written.owner === carried
		? written.name
		: `${written.owner}${written.separator}${written.name}`;
}

/** The type a wire dragged out of a value carries, if it says. */
function carriedType(from: WireFrom | undefined): string | undefined {
	const carried = from?.side === "out" ? from.pin.type?.replace(/\?$/, "") : undefined;
	return carried && carried !== "any" ? carried : undefined;
}

/**
 * The class a row is drawn with beside its own: a deprecated one is struck
 * through. Prefixed, since a row's element carries other classes a bare
 * `deprecated` could meet.
 */
export function rowClass(item: { deprecated?: true }): string | undefined {
	return item.deprecated ? "menu-row-deprecated" : undefined;
}

/** What a deprecated row says when pointed at, or undefined for one in use. */
export function deprecatedTitle(item: {
	deprecated?: true;
	deprecatedNote?: string;
}): string | undefined {
	if (!item.deprecated) return undefined;
	return `Deprecated.${item.deprecatedNote ? ` ${item.deprecatedNote}` : ""}`;
}

/** An owner this long or shorter is never cut before a parameter list: `Vector3int16`. */
const SHORT_OWNER = 12;

/**
 * A title cut where it should give way: the owner before the last `.` or `:`,
 * the member, and any parameter list.
 *
 * What gives way first is whatever is long. A member's name: the owner, so
 * `Workspace:` shortens before `FindPartOnRayWithIgnoreList` does, since cut
 * from the end two overloads whose names share a long start read the same. A
 * parameter list: the list, from its end, so `make CFrame` reads
 * `CFrame.new(x, y, z, R00, …` and not `C… new(x, …`. A short owner is then
 * kept whole (`whole`); a longer one gives way after the list (`after`).
 *
 * Null for a title with nothing to cut at.
 */
export function titleParts(
	title: string,
): { head: string; tail: string; args: string; owner: "first" | "whole" | "after" } | null {
	const paren = title.indexOf("(");
	const name = paren < 0 ? title : title.slice(0, paren);
	const at = Math.max(name.lastIndexOf("."), name.lastIndexOf(":"));
	if (at <= 0 || at === name.length - 1) return null;
	const args = paren < 0 ? "" : title.slice(paren);
	const owner = args === "" ? "first" : at <= SHORT_OWNER ? "whole" : "after";
	return { head: name.slice(0, at + 1), tail: name.slice(at + 1), args, owner };
}

/** A category's matches: a flat list, or the datatypes' groups. */
export interface MenuGroup {
	category: string;
	loose: MenuItem[];
	groups: { sub: string; items: MenuItem[] }[];
}

/**
 * The library's nodes this target can compile, after the graph's presets.
 *
 * Presets first within a category: a named thing beats the generic node it is
 * an instance of.
 */
export function libraryItems(
	registry: Registry,
	target: "roblox" | "lune",
	presets: Preset[],
): MenuItem[] {
	const fromDefs = [...registry.values()]
		.filter((def) => !def.targets || def.targets.includes(target))
		.map((def): MenuItem => {
			// The datatypes' own nodes only: Connect Event and Wait For Signal
			// are named for what they do, and found that way.
			const written = def.category === ENGINE_TYPES ? writtenMember(def) : undefined;
			return {
				key: def.id,
				title: def.title,
				category: def.category,
				subcategory: def.subcategory,
				summary: def.summary,
				color: nodeColor(def),
				pure: def.pure === true,
				// The runtime the *graph* is in, so a borrowed datatype is tagged
				// as what it is here rather than averaged to Luau.
				runtime: classifyFor(def, target),
				runtimeLabel: runtimeLabelFor(def, target),
				def,
				...(written ? { written } : {}),
			};
		});

	const fromPresets = presets.flatMap((preset): MenuItem[] => {
		const def = registry.get(preset.defId);
		if (!def) return [];
		return [
			{
				key: preset.key,
				title: preset.title,
				category: preset.category,
				summary: preset.summary,
				color: preset.color,
				pure: def.pure === true,
				// A preset is a thing this graph declares -- a variable you named,
				// a local, a function, one of its parameters. Which runtime the
				// node behind it needs is not the interesting question about it:
				// it is as portable as the graph is.
				runtime: "graph",
				def,
				config: preset.config,
				member: preset.member,
				deep: preset.deep,
				pins: preset.pins,
				readOnly: preset.readOnly,
				deprecated: preset.deprecated,
				deprecatedNote: preset.deprecatedNote,
			},
		];
	});

	return [...fromPresets, ...fromDefs];
}

/**
 * The runtimes worth offering as filters, which is the ones actually present.
 *
 * A Lune graph has no Roblox nodes left to filter to, so offering the chip
 * would be offering an empty list — and a filter that can only disappoint is
 * worse than no filter.
 */
export function presentRuntimes(items: readonly MenuItem[]): MenuFilter[] {
	const seen = new Set(items.map((item) => item.runtime));
	return MENU_FILTERS.filter((r) => seen.has(r));
}

/**
 * The definitions that could receive a dragged wire, or null with no wire.
 *
 * Filtering rather than merely sorting, because a wire in flight is a question
 * with a much smaller set of answers than "which node" — offering Branch when
 * you dragged off a Vector3 output is offering something that cannot be
 * picked. A node qualifies if it declares *any* pin on the opposite side that
 * the wire would fit, using the same compatibility rule the canvas uses when
 * you drop on a pin directly, so the menu cannot offer a node the connection
 * would then refuse.
 *
 * Pins are read from the definition rather than resolved per instance, since
 * the node does not exist yet. For a node whose pins depend on its config that
 * is the shape it will arrive with, which is the right answer.
 */
export function reachableDefs(registry: Registry, from: WireFrom | undefined): Set<string> | null {
	if (!from) return null;
	const side = from.side === "out" ? "in" : "out";
	const ok = new Set<string>();
	for (const def of registry.values()) {
		const pins = side === "in" ? def.inputs : def.outputs;
		if (landingPins(def, pins, from.pin, side).length > 0) ok.add(def.id);
	}
	return ok;
}

/** The items a wire can reach, narrowed to one runtime when one is chosen. */
export function narrowItems(
	items: readonly MenuItem[],
	reachable: ReadonlySet<string> | null,
	runtime: MenuFilter | null,
): MenuItem[] {
	// An entry with pins or a config of its own -- Call drives, Get health --
	// is not its definition's shape: Call Function has no parameters until it
	// is pointed at one. `searchMenu` judges those by the pins they arrive with.
	const byWire =
		reachable === null
			? [...items]
			: items.filter((item) => item.pins || item.config || reachable.has(item.def.id));
	return runtime === null ? byWire : byWire.filter((item) => item.runtime === runtime);
}

/**
 * Every method of every service, as an entry that configures one of the two
 * Service Function nodes.
 *
 * **Searched, never browsed.** Three hundred calls under a heading is a list
 * nobody scrolls, and it would bury the rest of the Engine category — so they
 * appear once you have typed something, and browsing shows the two nodes
 * themselves, which is where the picker lives.
 *
 * Off the service a wire was dragged from (`dragged`), that service's methods
 * are named by the method alone and grouped under the service.
 */
export function serviceItems(
	registry: Registry,
	target: "roblox" | "lune",
	dragged: string | undefined,
): MenuItem[] {
	// Roblox-only twice over: this guard, and the node each entry configures.
	if (target !== "roblox") return [];
	return [
		...serviceMenuItems().flatMap((entry): MenuItem[] => {
			const def = registry.get(entry.defId);
			if (!def) return [];
			const pure = def.pure === true;
			const own = entry.service === dragged;
			return [
				{
					runtime: classify(def),
					// Off a service's own pin the service is not news — it is what you
					// dragged — so the entries are the method names under a heading of
					// the service, which is how the Creator Hub lists them. Searched
					// from nowhere in particular, the service is half the name.
					key: `service:${entry.service}:${entry.method.name}`,
					title: own ? entry.method.name : `${entry.service}:${entry.method.name}`,
					category: own ? entry.service : "Engine",
					summary: entry.method.summary,
					color: nodeColor(def),
					pure,
					def,
					config: entry.config,
					pins: servicePins(entry.config, pure),
					deprecated: entry.method.deprecated,
					deprecatedNote: entry.method.deprecatedNote,
				},
			];
		}),
		...serviceEventItems(registry, dragged),
	];
}

/**
 * A service's events, beside its methods: **On InputBegan** off a
 * UserInputService places On Event already set to it, its parameters typed,
 * and wired to the service dragged. Without them the menu offered a service's
 * methods and no way to hear what it fires but On Event and the Inspector.
 */
function serviceEventItems(registry: Registry, dragged: string | undefined): MenuItem[] {
	const def = registry.get("event.on");
	if (!def) return [];
	const services = [...new Set(serviceMenuItems().map((entry) => entry.service))];
	return services.flatMap((service) => {
		const own = service === dragged;
		// A service's own events only: the ones every Instance fires are not
		// what dragging a service out is for.
		return eventsOf(service)
			.filter((event) => event.owner === service)
			.map((event): MenuItem => {
				const config = { event: event.name, params: event.params.map((p) => ({ ...p })) };
				const pins = resolveNodePins(def, config);
				return {
					runtime: classify(def),
					key: `service-event:${service}:${event.name}`,
					title: own ? `On ${event.name}` : `On ${service}.${event.name}`,
					category: own ? service : "Engine",
					summary: event.summary,
					color: nodeColor(def),
					pure: false,
					def,
					config,
					pins: { inputs: pins.inputs, outputs: pins.outputs },
					deprecated: event.deprecated,
					deprecatedNote: event.deprecatedNote,
				};
			});
	});
}

/**
 * Collection Callback, one row per callback: **On Added**, **On Touched**.
 *
 * Off a Collection whose query is known (`WireFrom.collectionQuery`), the
 * callbacks for what the query matches, under a heading that says what that
 * is: every event of its classes, their properties, and the ones any
 * collection has. Anywhere else, only those last: Added, Removed and the
 * RunService steps, among the events. See `collectionPresets.ts`.
 *
 * Each places the one node, already set, with the pins it will have.
 */
export function collectionItems(
	registry: Registry,
	target: "roblox" | "lune",
	from?: WireFrom,
): MenuItem[] {
	const def = registry.get(COLLECTION_CALLBACK);
	if (!def || target !== "roblox") return [];
	const query = from?.side === "out" ? from.collectionQuery : undefined;
	const analysis = query === undefined ? undefined : analyseQuery(query);
	const category = analysis ? presetHeading(analysis) : def.category;
	return callbackPresets(analysis).map((preset): MenuItem => {
		const pins = resolveNodePins(def, preset.config);
		return {
			runtime: classify(def),
			key: `collection:${preset.key}`,
			title: preset.title,
			category,
			summary: preset.summary,
			color: nodeColor(def),
			pure: false,
			def,
			config: preset.config,
			pins: { inputs: pins.inputs, outputs: pins.outputs },
			...(preset.deep ? { deep: true } : {}),
			...(preset.deprecated ? { deprecated: true as const } : {}),
			...(preset.deprecatedNote ? { deprecatedNote: preset.deprecatedNote } : {}),
		};
	});
}

/** The heading the callbacks of a dragged Collection are under, to put it first. */
export function draggedCollectionHeading(from: WireFrom | undefined): string | undefined {
	const query = from?.side === "out" ? from.collectionQuery : undefined;
	return query === undefined ? undefined : presetHeading(analyseQuery(query));
}

/**
 * The Collection the visual picker was opened on, as the wire a callback
 * picked there lands: the Collection output of the one node selected. With
 * anything else selected, undefined, and the picker offers no callbacks.
 *
 * `script` is the graph on screen, as the canvas reads it.
 */
export function selectedCollectionWire(
	script: Pick<NodeScript, "nodes" | "links">,
	registry: Registry,
	selection: ReadonlySet<string>,
): WireFrom | undefined {
	if (selection.size !== 1) return undefined;
	const [id] = selection;
	const node = script.nodes.find((n) => n.id === id);
	const def = node && registry.get(node.def);
	if (!node || !def) return undefined;
	const pin = resolveNodePins(def, node.config, node.literals).outputs.find(
		(p) => p.kind === "data" && p.type === COLLECTION_TYPE,
	);
	if (!pin) return undefined;
	const ref = { node: node.id, pin: pin.id };
	return { ref, side: "out", pin, collectionQuery: collectionQueryFrom(script, ref) };
}

/**
 * The ready-made callbacks the visual picker offers: the node menu's own
 * (`collectionItems`), and only where a Collection is known, which is a wire
 * dropped off one or `selectedCollectionWire`. Opened on the bare canvas, or
 * off any other pin, none: the picker is the whole library, and seven rows
 * that fit no collection in sight are not part of it.
 */
export function pickerCollectionItems(
	registry: Registry,
	target: "roblox" | "lune",
	from: WireFrom | undefined,
): MenuItem[] {
	if (from?.side !== "out" || from.pin.kind !== "data" || from.pin.type !== COLLECTION_TYPE) {
		return [];
	}
	return collectionItems(registry, target, from).filter((item) => fitFor(item, from) > 0);
}

/**
 * Lune's standard library, one row per function.
 *
 * The point of there being two nodes rather than sixty-one: the palette still
 * knows every name, so `readFile` finds `fs.readFile` and what the menu hands
 * over is a node already set to that call. Lune-only twice over, the way the
 * service entries are Roblox-only.
 */
export function luneItems(registry: Registry, target: "roblox" | "lune"): MenuItem[] {
	if (target !== "lune") return [];
	return luneMenuItems().flatMap((entry): MenuItem[] => {
		const def = registry.get(entry.def);
		if (!def) return [];
		const pure = def.pure === true;
		const config = { module: entry.module, call: entry.call };
		return [
			{
				runtime: classify(def),
				key: `lune:${entry.label}`,
				title: entry.label,
				category: "Lune",
				summary: entry.summary,
				color: nodeColor(def),
				pure,
				def,
				config,
				pins: lunePins(config, pure),
			},
		];
	});
}

/**
 * A service or a class by its own name.
 *
 * `ReplicatedStorage` is a thing somebody has in mind, and the node for it is
 * Get Service with that name filled in — so the name is what the entry is
 * called, and the node it makes is in the summary beside it. Searched rather
 * than browsed, like the service methods: six hundred classes under a heading
 * is not a list anybody reads.
 */
export function namedItems(registry: Registry, target: "roblox" | "lune"): MenuItem[] {
	const casts = castItems(registry, target);
	if (target !== "roblox") return casts;
	return [
		...casts,
		...nameItems().flatMap((entry): MenuItem[] => {
			const def = registry.get(entry.defId);
			if (!def) return [];
			return [
				{
					runtime: classify(def),
					key: `name:${entry.defId}:${entry.name}`,
					title: entry.name,
					category: entry.category,
					summary: entry.summary,
					detail: def.title,
					color: nodeColor(def),
					pure: def.pure === true,
					def,
					literals: entry.literals,
					...deprecatedClass(entry.name),
				},
			];
		}),
	];
}

/**
 * A type by its own name, as a Cast to it: `Motor6D` offers **Cast to
 * Motor6D**.
 *
 * Off a value, what you type when you know what it is, is the name of what it
 * is, and the node that says so is a Cast with that name in its Type pin. With
 * nothing to cast, a type name found nothing at all. Searched, never browsed,
 * as the rest of this list is: there are as many as there are types. A Lune
 * graph is offered Luau's own types, since Roblox's are not names it has.
 */
export function castItems(registry: Registry, target: "roblox" | "lune"): MenuItem[] {
	const def = registry.get("cast.as");
	if (!def) return [];
	const names = target === "roblox" ? TYPE_OPTIONS : LUAU_PRIMITIVES;
	return names.map((name) => {
		const literals = { type: { t: "string" as const, v: name } };
		return {
			runtime: classify(def),
			key: `cast:${name}`,
			title: `Cast to ${name}`,
			category: def.category,
			summary: `Asserts the value is a ${name}.`,
			color: nodeColor(def),
			pure: true,
			def,
			literals,
			pins: resolveNodePins(def, undefined, literals),
			...deprecatedClass(name),
		};
	});
}

/** The mark an entry named after a class carries, when the engine has deprecated the class. */
function deprecatedClass(name: string): { deprecated?: true; deprecatedNote?: string } {
	const found = Object.hasOwn(ENGINE.classes, name) ? ENGINE.classes[name] : undefined;
	if (!found?.deprecated) return {};
	return found.deprecatedNote
		? { deprecated: true, deprecatedNote: found.deprecatedNote }
		: { deprecated: true };
}

/**
 * The methods of the service a wire was dragged off, listed before anything
 * else and without a search.
 *
 * This is the one place a list of methods is browsable rather than searched:
 * narrowed to one service it is a dozen or two, it is what the gesture asked
 * for, and the alternative — dragging RunService out and being shown every
 * node in the library that takes an Instance — answers a question nobody put.
 */
export function draggedServiceItems(
	services: readonly MenuItem[],
	from: WireFrom | undefined,
): MenuItem[] {
	const service = from?.service;
	if (!service || from?.side !== "out") return [];
	return services.filter((item) => item.category === service);
}

/**
 * The members of what is being dragged, when the wire knows its type.
 *
 * Drag out of a `Part` and its properties are in the menu; drag out of a value
 * typed `Input` and its fields are. Each places a **Get Member** already wired
 * to the pin you dragged, which is the whole gesture — the alternative is
 * picking Get Member, then opening the Inspector, then picking the member
 * there, for something you had in mind before you started dragging.
 *
 * Listed while browsing as well as while searching, unlike the member entries
 * in the rest of the menu: a drag has already narrowed the question to one
 * value, so these are what that value holds.
 */
export function memberItems(lookup: MemberLookup | null, from: WireFrom | undefined): MenuItem[] {
	const def = lookup?.registry.get("value.member");
	if (!lookup || !from || from.side !== "out" || !def) return [];
	const type = from.pin.type;
	return membersOfType(lookup, type).map((field) => ({
		key: `member:${type}.${field.name}`,
		title: field.name,
		category: `${type} members`,
		summary: `Reads ${type}.${field.name}, which is a ${field.type}.`,
		color: pinColor(field.type, "data"),
		pure: true,
		runtime: "graph" as const,
		def,
		config: { member: field.name, type: field.type },
		readOnly: field.readOnly,
		deprecated: field.deprecated,
		deprecatedNote: field.deprecatedNote,
	}));
}

/**
 * The datatypes' deprecated members: `Vector3.magnitude`, `CFrame.lookVector`,
 * `RBXScriptSignal:connect`, the old spellings `legacyMembers.ts` adds and any
 * the catalogue marks.
 *
 * A datatype's members in use are library nodes of their own (Magnitude, Look
 * Vector, Connect Event), so a search for an old spelling found only the new
 * one, while the code editor offered both. Each row places what a script that
 * uses it imports as, Get Member for a property and Call Method for a method,
 * and Script analysis warns on it once a value of the datatype is wired in.
 *
 * Each is listed where the member in use is, under its heading and in its
 * colour: `connect` beside Connect Event in Events. Under a heading of their
 * own, at the foot of the list, the signal's old spellings were thirty rows
 * below the node they are the old spelling of.
 *
 * Searched, never browsed. Off a dragged wire, only the members of the type it
 * carries, named by the member alone, as a dragged value's members are.
 */
export function deprecatedDatatypeItems(
	registry: Registry,
	target: "roblox" | "lune",
	from: WireFrom | undefined,
): MenuItem[] {
	const getter = registry.get("value.member");
	const caller = registry.get("call.method");
	if (target !== "roblox" || !getter || !caller) return [];
	const wanted = carriedType(from);
	const current = new Map<string, NodeDef>();
	for (const def of registry.values()) {
		const written = writtenMember(def);
		const key = written && `${written.owner}${written.separator}${written.name}`;
		if (key && !current.has(key)) current.set(key, def);
	}
	const out: MenuItem[] = [];
	for (const [owner, datatype] of Object.entries(ENGINE.datatypes)) {
		if (wanted !== undefined && wanted !== owner) continue;
		const base = {
			// Roblox's API, tagged as the datatype's own nodes are, though the
			// nodes it places are base Luau.
			runtime: "roblox" as const,
			deprecated: true as const,
			deep: true,
		};
		/** Where the row goes: beside the node in use, or under its datatype. */
		const place = (now: NodeDef | undefined, color: string) =>
			now
				? {
						...base,
						category: now.category,
						...(now.subcategory ? { subcategory: now.subcategory } : {}),
						color: nodeColor(now),
					}
				: { ...base, category: ENGINE_TYPES, subcategory: owner, color };
		for (const property of valueProperties(owner).filter((p) => p.deprecated)) {
			const config = { member: property.name, type: property.type };
			const now = current.get(`${owner}.${replacementOf(owner, "property", property.name)}`);
			out.push({
				...place(now, pinColor(property.type, "data")),
				key: `deprecated:${owner}.${property.name}`,
				title: wanted ? property.name : `${owner}.${property.name}`,
				summary: property.summary,
				pure: true,
				def: getter,
				config,
				pins: resolveNodePins(getter, config),
				...(property.deprecatedNote ? { deprecatedNote: property.deprecatedNote } : {}),
			});
		}
		for (const method of datatype.methods.filter((m) => m.deprecated)) {
			const config = { args: method.params.length };
			const literals = { method: { t: "string" as const, v: method.name } };
			const now = current.get(`${owner}:${replacementOf(owner, "method", method.name)}`);
			out.push({
				...place(now, nodeColor(caller)),
				key: `deprecated:${owner}:${method.name}`,
				title: wanted ? method.name : `${owner}:${method.name}`,
				summary: method.summary,
				pure: false,
				def: caller,
				config,
				literals,
				pins: resolveNodePins(caller, config, literals),
				...(method.deprecatedNote ? { deprecatedNote: method.deprecatedNote } : {}),
			});
		}
	}
	return out;
}

/** `CFrame.Position` or `Vector3:FuzzyEq()` in a deprecation note: the owner and the member. */
const NOTED_MEMBER = /\b([A-Z]\w*)[.:]([A-Za-z_]\w*)/;

/**
 * The member of a datatype in use in place of a deprecated one: the one
 * `legacyMembers.ts` names, the one of the same datatype its deprecation note
 * names (`CFrame.p`'s says `CFrame.Position`), or the one spelt the same in
 * another case.
 */
export function replacementOf(owner: string, kind: "property" | "method", name: string): string {
	const legacy = LEGACY_MEMBERS.find(
		(member) => member.owner === owner && member.kind === kind && member.name === name,
	);
	if (legacy) return legacy.replacement;
	const members =
		kind === "property"
			? valueProperties(owner)
			: Object.hasOwn(ENGINE.datatypes, owner)
				? ENGINE.datatypes[owner].methods
				: [];
	const inUse = (wanted: string) =>
		members.find((member) => !member.deprecated && member.name === wanted)?.name;
	const note = members.find((member) => member.deprecated && member.name === name)?.deprecatedNote;
	const named = note ? NOTED_MEMBER.exec(note) : null;
	const noted = named && named[1] === owner ? inUse(named[2]) : undefined;
	if (noted) return noted;
	const lower = name.toLowerCase();
	return (
		members.find((member) => !member.deprecated && member.name.toLowerCase() === lower)?.name ??
		name
	);
}

/** Everything a query is matched against. */
export interface MenuSources {
	/** Library nodes and presets, already narrowed by wire and runtime. */
	items: readonly MenuItem[];
	services: readonly MenuItem[];
	lune: readonly MenuItem[];
	names: readonly MenuItem[];
	draggedService: readonly MenuItem[];
	draggedMembers: readonly MenuItem[];
	/** The ready-made Collection Callbacks. See `collectionItems`. */
	callbacks?: readonly MenuItem[];
	/** What "new Part" and "make CFrame" find. See `makeItems`. */
	made?: readonly MenuItem[];
	/** `Vector3.magnitude` and the rest. See `deprecatedDatatypeItems`. */
	deprecated?: readonly MenuItem[];
}

/**
 * The entries a query matches, best first; or, with no query, what browsing
 * shows: everything but the members, which are found by name rather than
 * scrolled past (see `Preset.deep`).
 *
 * A query that asks for a thing to be made (`makeQuery`) is answered by the
 * rows that make it, ahead of what the words themselves match.
 */
export function searchMenu(
	query: string,
	sources: MenuSources,
	from: WireFrom | undefined,
): MenuItem[] {
	const { services, lune, names, draggedService, draggedMembers } = sources;
	// The graph's own entries are judged by the pins they would arrive with:
	// a Get Local declares an `any` output, so the library's own narrowing let
	// a boolean member through to an Instance pin.
	const items = from ? sources.items.filter((item) => fitFor(item, from) > 0) : sources.items;
	const fitting = sources.callbacks ?? [];
	const callbacks = from ? fitting.filter((item) => fitFor(item, from) > 0) : fitting;
	const typed = typedName(query);
	const q = typed.name.toLowerCase();
	if (!q) {
		// A dragged Collection's own callbacks are the answer to the drag, so
		// they lead. The ones any collection has follow the nodes they are
		// instances of.
		const browsed = callbacks.filter((item) => !item.deep);
		const library = items.filter((item) => !item.deep);
		const lead = draggedCollectionHeading(from) !== undefined;
		return [
			...draggedMembers,
			...draggedService,
			...(lead ? [...browsed, ...library] : [...library, ...browsed]),
		];
	}

	const side = from ? (from.side === "out" ? "in" : "out") : null;
	const reach = (item: MenuItem) => {
		if (!from || !side) return true;
		// A configured entry knows the pins it would arrive with; one that only
		// fills a literal in arrives with its definition's own.
		const pins = item.pins ?? { inputs: item.def.inputs, outputs: item.def.outputs };
		const list = side === "in" ? pins.inputs : pins.outputs;
		return landingPins(item.def, list, from.pin, side).length > 0;
	};
	// A method of the dragged service is listed once, under its own heading,
	// so the same call does not appear twice with two different names.
	const dragged = new Set(draggedService.map((item) => item.key));
	const searchable = [
		...draggedMembers,
		...draggedService,
		...callbacks,
		...items,
		...services.filter((item) => !dragged.has(item.key) && reach(item)),
		...lune.filter(reach),
		...names.filter(reach),
		// A constructor or an enum by its own name: `lookAlong`, `Material`.
		// The instances are among the names, and a constructor the library has
		// a node for is that node.
		...(sources.made ?? []).filter((item) => catalogueSet(item) && reach(item)),
		...(sources.deprecated ?? []).filter(reach),
	];
	const made = makeMatches(query, sources.made ?? []);
	const lead = made && from ? made.filter((item) => fitFor(item, from) > 0) : made;

	// A datatype's own node is titled as the member it is, so one search
	// names Magnitude as it names the old spelling and Vector2's: owner and
	// member. Found by either title, so `vector3.magnitude` typed in full is
	// the node in use and not only the deprecated one.
	const carried = carriedType(from);
	const shown = (item: MenuItem): MenuItem => {
		const title = searchTitle(item, carried);
		return title === item.title ? item : { ...item, title };
	};

	// What the engine has deprecated comes after everything in use, however
	// well it matches: `Velocity` typed in full offers AssemblyLinearVelocity
	// before the property it replaced.
	//
	// Within one score, what the wire wants first: a result of exactly the
	// pin's type before one that merely connects, and the thing itself before
	// a member of it, so `wea` into an Instance pin offers Get weapon first.
	const ranked = searchable
		.map((item) => {
			const as = shown(item);
			return {
				item: as,
				score: Math.max(score(item, q, typed.member), as === item ? 0 : score(as, q, typed.member)),
				fit: from ? fitFor(item, from) : 1,
			};
		})
		.filter((x) => x.score > 0)
		.sort(
			(a, b) =>
				Number(a.item.deprecated === true) - Number(b.item.deprecated === true) ||
				b.score - a.score ||
				b.fit - a.fit ||
				Number(a.item.deep === true) - Number(b.item.deep === true),
		);
	shorterFirst(ranked);
	if (!lead) return ranked.map((x) => x.item);
	return leadWith(
		lead,
		ranked.map((x) => x.item),
		new Set(ranked.filter((x) => x.score >= EXACT).map((x) => x.item.key)),
	);
}

/**
 * Of rows that match alike, a name goes before the longer names that begin with
 * it, whichever was declared first: `FindFirstCh` is oftener Find First Child
 * than Find First Child Of Class. Names that only differ in length stay as
 * they were, so Connect Event keeps its place before Connect Once.
 */
function shorterFirst(rows: { item: MenuItem; score: number; fit: number }[]): void {
	const tie = (x: (typeof rows)[number], title: string) =>
		`${x.score} ${x.fit} ${x.item.deprecated === true} ${title}`;
	const place = new Map<string, number>();
	for (const [i, x] of rows.entries())
		if (!place.has(tie(x, x.item.title))) place.set(tie(x, x.item.title), i);
	for (const [i, x] of rows.entries()) {
		// At a space or a capital: Name is the beginning of NameDisplayDistance too.
		const words = x.item.title.split(/(?= )|(?<=[a-z0-9])(?=[A-Z])/);
		for (let n = 1; n < words.length; n++) {
			const shorter = tie(x, words.slice(0, n).join(""));
			const now = place.get(shorter);
			if (now !== undefined && now > i) place.set(shorter, i - 0.5);
		}
	}
	const at = new Map(rows.map((x) => [x, place.get(tie(x, x.item.title)) ?? 0]));
	rows.sort(
		(a, b) => (at.get(a) ?? 0) - (at.get(b) ?? 0) || a.item.title.length - b.item.title.length,
	);
}

/** The score of a title typed in full, and of Luau that names a node. */
export const EXACT = 500;
/** The score of a query that starts a word of the title. */
const WORD_START = 70;

/**
 * A list with the rows that make something ahead of it.
 *
 * Ahead of everything but a row the query names outright: "Create Tween" typed
 * in full is that node, before the ways of making a TweenInfo. Nothing is
 * listed twice.
 */
export function leadWith<T extends { key: string }>(
	lead: readonly T[],
	ranked: readonly T[],
	exact: ReadonlySet<string>,
): T[] {
	const first = ranked.filter((row) => exact.has(row.key));
	const taken = new Set([...first, ...lead].map((row) => row.key));
	return [
		...first,
		...lead.filter((row) => !exact.has(row.key)),
		...ranked.filter((row) => !taken.has(row.key)),
	];
}

/** A row that sets Construct or Enum Item from the catalogue, not a library node of its own. */
function catalogueSet(item: MenuItem): boolean {
	return item.def.id === CONSTRUCT || item.def.id === ENUM_ITEM;
}

/** What a query asks to have made: the name after the verb, and whether only an enum will do. */
export interface MakeQuery {
	name: string;
	enumOnly: boolean;
}

/**
 * A query that asks for a thing to be made: `new Part`, `create UDim2`,
 * `make Enum.Material`, or `Enum.Material` with no verb, which can only be an
 * enum. Null for any other, and for a verb with nothing after it: `new` alone
 * is the word.
 */
export function makeQuery(query: string): MakeQuery | null {
	const found = /^\s*(?:(new|create|make)\s+)?(enum\.)?\s*(\S.*?)\s*$/i.exec(query);
	if (!found) return null;
	const [, verb, enumPrefix, name] = found;
	if (!verb && !enumPrefix) return null;
	return { name: name.toLowerCase(), enumOnly: enumPrefix !== undefined };
}

/**
 * Everything a "new ..." search can offer, each already set to what it makes.
 *
 * **An instance**: New Instance with the class filled in, for the classes
 * `Instance.new` can make. **A constructor**: one row per signature the
 * catalogue documents, as the library's own node where it has one (Vector3,
 * Look At) and as a Construct set to it where it has not. **An enum**: Enum
 * Item set to it, so only the item is left to pick.
 *
 * Roblox only, as the three nodes are.
 */
export function makeItems(registry: Registry, target: "roblox" | "lune"): MenuItem[] {
	if (target !== "roblox") return [];
	const out: MenuItem[] = [];

	const instance = registry.get("roblox.instanceNew");
	if (instance) {
		for (const name of CREATABLE_CLASS_OPTIONS) {
			out.push({
				runtime: classify(instance),
				// The key the class has among the names, so it is listed once.
				key: `name:${instance.id}:${name}`,
				title: name,
				category: "Instances",
				summary: `New Instance — Instance.new("${name}").`,
				detail: instance.title,
				color: nodeColor(instance),
				pure: instance.pure === true,
				def: instance,
				literals: { className: { t: "string", v: name } },
				made: { kind: "instance", name },
				...deprecatedClass(name),
			});
		}
	}

	const construct = registry.get(CONSTRUCT);
	const defs = [...registry.values()];
	const shared = new Map<string, number>();
	for (const one of CONSTRUCTORS) {
		const call = `${one.datatype}.${one.name}`;
		shared.set(call, (shared.get(call) ?? 0) + 1);
	}
	const placed = new Set<string>();
	for (const one of CONSTRUCTORS) {
		const own = libraryNodeFor(one, defs, [ZUP_CONVERSIONS]);
		const def = own ?? construct;
		// A library node is one row, whichever signature found it first.
		if (!def || (own && placed.has(own.id))) continue;
		if (own) placed.add(own.id);
		const call = `${one.datatype}.${one.name}`;
		const config = own ? undefined : constructorConfig(one);
		out.push({
			// Tagged as the library lists the node: Vector3 is portable through
			// @lune/roblox and so untagged by `classify`, but in a Roblox graph
			// it is Roblox's, as the Construct rows around it are.
			runtime: classifyFor(def, target),
			runtimeLabel: runtimeLabelFor(def, target),
			// A library node under its own key, so a search that also finds it by
			// its title lists it once.
			key: own ? own.id : `make:${call}:${one.overload}`,
			// Its parameters only where they are what tells two signatures apart.
			title: (shared.get(call) ?? 1) > 1 ? constructorText(one) : call,
			category: own ? own.category : ENGINE_TYPES,
			// Under its datatype's heading, one the library has or not: loose,
			// Vector3int16.new was drawn above the Vector3 heading that
			// "make Vector3" named outright.
			...(own
				? own.subcategory
					? { subcategory: own.subcategory }
					: {}
				: { subcategory: one.datatype }),
			summary: own ? `${own.title} — ${one.summary}` : one.summary,
			// Named for the call, as an instance row is for its class: the node
			// it places is said beside it, Construct or the library's own.
			detail: def.title,
			color: pinColor(one.datatype, "data"),
			pure: def.pure === true,
			def,
			...(config ? { config, pins: constructPins(config) } : {}),
			made: { kind: "constructor", name: one.datatype, call },
			...(one.deprecated ? { deprecated: true as const } : {}),
			...(one.deprecatedNote ? { deprecatedNote: one.deprecatedNote } : {}),
		});
	}

	const item = registry.get(ENUM_ITEM);
	if (item) {
		for (const name of ENUM_OPTIONS) {
			const config = { enum: name };
			const deprecated = enumDeprecated(name);
			out.push({
				runtime: classify(item),
				key: `make:Enum.${name}`,
				title: `Enum.${name}`,
				category: "Enums",
				summary: enumSummary(name) || `Enum Item — an item of Enum.${name}.`,
				detail: item.title,
				color: nodeColor(item),
				pure: true,
				def: item,
				config,
				pins: enumItemPins(config),
				made: { kind: "enum", name },
				...(deprecated ? { deprecated: true as const } : {}),
			});
		}
	}
	return out;
}

/** A definition that answers to nothing, so a name is scored as text alone. */
const NAMELESS = { id: "", title: "" } as NodeDef;

/** `score`, of a bare name: no alias, keyword, category or summary to match instead. */
function nameScore(item: MenuItem, name: string, query: string): number {
	return score({ ...item, title: name, category: "", summary: undefined, def: NAMELESS }, query);
}

/**
 * The rows a "new ..." query offers, best first, or null for any other query.
 *
 * Scored as every row is, on the name of what is made: the class, the
 * datatype or its constructor written out (`CFrame.lookAt`), the enum. So
 * `new part` is Part, then ParticleEmitter, as `part` alone finds them.
 * Deprecated ones last, as everywhere.
 */
export function makeMatches(query: string, made: readonly MenuItem[]): MenuItem[] | null {
	const asked = makeQuery(query);
	if (!asked) return null;
	return made
		.flatMap((item) => {
			const what = item.made;
			if (!what || (asked.enumOnly && what.kind !== "enum")) return [];
			// The constructor from the start of a word of it, `lookAt`: a few
			// letters from the middle of one are no name for it.
			const call = what.call ? nameScore(item, what.call, asked.name) : 0;
			const found = Math.max(nameScore(item, what.name, asked.name), call >= WORD_START ? call : 0);
			return found > 0 ? [{ item, found }] : [];
		})
		.sort(
			(a, b) =>
				Number(a.item.deprecated === true) - Number(b.item.deprecated === true) ||
				b.found - a.found,
		)
		.map((x) => x.item);
}

/**
 * How well an entry takes the wire in flight: 2 for a pin of exactly the
 * wire's type, 1 for one that connects, 0 for none.
 *
 * A member entry lands as the member, whatever its getter gives. Everything
 * else lands as the pins it arrives with: its own when it carries them, else
 * its definition's resolved with its config, which is where a Get Local's
 * type is.
 */
export function fitFor(item: MenuItem, from: WireFrom): number {
	const side = from.side === "out" ? "in" : "out";
	let list: PinDef[];
	if (item.member) {
		if (side === "in") return 0;
		// Written as Luau (`Instance?`); a pin carries the name it wires as.
		list = [
			{ id: "value", name: item.member.name, kind: "data", type: pinTypeOf(item.member.type) },
		];
	} else {
		const pins = item.pins ?? resolveNodePins(item.def, item.config);
		list = side === "in" ? pins.inputs : pins.outputs;
	}
	const landing = landingPins(item.def, list, from.pin, side);
	if (landing.length === 0) return 0;
	const wanted = from.pin.type ?? "any";
	const fit =
		from.pin.kind !== "data" || wanted === "any"
			? 1
			: landing.some((pin) => pin.type === wanted)
				? 2
				: 1;
	// A wire picked up off an input is going in between, so a node that can
	// also feed that input is the answer before one that only takes the wire.
	if (from.reader && !item.member && side === "in") {
		const pins = item.pins ?? resolveNodePins(item.def, item.config);
		if (landingPins(item.def, pins.outputs, from.reader.pin, "out").length > 0) return fit + 2;
	}
	return fit;
}

/**
 * Matches under their categories, each a flat list or a list of datatype
 * groups.
 *
 * Nested rather than flattened into "Engine Types · Vector3" headings, because
 * the point of the grouping is that Vector3 and Color3 are *inside* one thing
 * rather than beside eleven others.
 *
 * Browsing keeps the library's own order; searching puts the best match first.
 * `matches` is sorted by score, so a category's first appearance in it is that
 * category's best hit — which makes this a stable sort by best hit and keeps
 * each category's own items in score order underneath. Without it, a Flow node
 * matched on a word in its summary was drawn above the Logic pill the query
 * named outright.
 *
 * The service a wire was dragged off goes first: it is the answer to the
 * gesture, and everything under it is what else the graph could do with that
 * wire.
 */
export function groupMenu(
	matches: readonly MenuItem[],
	{ registry, searching, service }: { registry: Registry; searching: boolean; service?: string },
): MenuGroup[] {
	const byCategory = new Map<string, MenuItem[]>();
	for (const item of matches) {
		const list = byCategory.get(item.category);
		if (list) list.push(item);
		else byCategory.set(item.category, [item]);
	}
	const seen = [...new Set(matches.map((item) => item.category))];
	const order = searching ? seen : categories(registry).filter((c) => byCategory.has(c));
	const extra = [...byCategory.keys()].filter((c) => !order.includes(c)).sort();
	const lead = service && byCategory.has(service) ? [service] : [];
	const rest = [...order, ...extra].filter((c) => !lead.includes(c));

	return [...lead, ...rest].map((category) => {
		// Every category in the order came from `byCategory`, so it has a list.
		const all = byCategory.get(category) ?? [];
		const subs = subcategories(registry, category);
		if (subs.length === 0) return { category, loose: all, groups: [] };

		// An item in a subcategorised category that names no subcategory is not
		// an error — nothing built-in does it, but a pack might — so it is drawn
		// straight under the category heading rather than dropped.
		const loose = all.filter((item) => !item.subcategory);
		// A datatype the library has no nodes for (Vector3int16, made by
		// Construct) is a heading of its own after the library's. Searching,
		// the headings follow their best match as the categories do, so
		// "make Vector3" leads with Vector3 rather than with Vector3int16.
		const named = [...new Set(all.flatMap((item) => (item.subcategory ? [item.subcategory] : [])))];
		const order = searching
			? named
			: [
					...subs.filter((sub) => named.includes(sub)),
					...named.filter((sub) => !subs.includes(sub)),
				];
		const groups = order.map((sub) => ({
			sub,
			items: all.filter((item) => item.subcategory === sub),
		}));
		return { category, loose, groups };
	});
}

/** The rows in the order the eye reads them, for the arrow keys. */
export function flattenGroups(groups: readonly MenuGroup[]): MenuItem[] {
	return groups.flatMap((g) => [...g.loose, ...g.groups.flatMap((sub) => sub.items)]);
}

/**
 * How well an entry answers a query: prefix matches on the title beat
 * substring matches, which beat the id — with two things ahead of all of it.
 *
 * **A query that is Luau** is answered by the node that writes it: `not` is Not
 * rather than Not Equal, `==` is Equal rather than nothing at all. The keyword
 * table is the whole of that rule and is in core, since the documentation has
 * the same question to answer.
 *
 * **An exact title** comes next, because "Print" typed in full and matched
 * against Print and Print Table is not an ambiguous question.
 *
 * `query` is a `typedName`, lower-cased. One written as a `member` is never a
 * keyword: `.Type` is a property.
 */
export function score(item: MenuItem, query: string, member = false): number {
	const keywords = member ? [] : keywordNodes(query);
	const at = keywords.indexOf(item.def.id);
	// Ordered within the keyword's own answer: `for` offers For Range, then For
	// Each, then For Each (Array), which is the order somebody means them in.
	if (at >= 0) return 1000 - at;

	const full = item.title.toLowerCase();
	// "Get weapon" is found by "weapon" as well as a "weapon.Name" is: the verb
	// is the menu's, the name is what somebody types.
	const title = callbackSearchTitle(full).replace(/^(get|set|call) /, "");
	if (full === query || title === query) return 500;
	// The library node only: a preset's title is a name somebody chose.
	const alias = item.title === item.def.title ? aliasScore(item.def.id, query) : 0;
	if (alias === 450) return alias;
	// The symbol a pill wears is a name for it: typing `~=` finds Not Equal.
	if (item.def.operator?.toLowerCase() === query) return 400;
	if (full.startsWith(query)) return wholeWordAt(full, query, true) ? 120 : 100;
	// A cast is found by its type, under the nodes that do something with
	// one: "tween" is Create Tween before Cast to Tween.
	const cast = /^cast to (.*)$/.exec(full)?.[1];
	if (cast !== undefined) {
		if (cast === query) return 85;
		return cast.startsWith(query) || full.includes(query) ? 40 : 0;
	}
	if (title.startsWith(query)) return wholeWordAt(title, query, true) ? 120 : 100;
	// The query as a word of the title, as Create Tween has "tween".
	if (wholeWordAt(full, query, false)) return 110;
	// `FindFirstChild` in full is that node, before Find First Child Of Class.
	// After the word itself: `GetPlayers` is Players:GetPlayers first.
	if (spelledAsCode(full, query)) return 105;
	if (alias > 0) return alias;
	if (wordStartAt(full, query)) return 70;
	if (full.includes(query)) return 60;
	// The label as well as the key: the heading says "Roblox" and typing what
	// you can see should find what is under it.
	if (categoryLabel(item.category).toLowerCase().includes(query)) return 30;
	if (item.category.toLowerCase().includes(query)) return 30;
	if (item.def.id.toLowerCase().includes(query)) return 20;
	// A summary only from the start of a word: "tween" is not in "between".
	// Nor a member in code it quotes: Service Function (Value) gives
	// `Players:GetPlayers()` as an example, and is no answer to "GetPlayers".
	if (item.summary && proseWordAt(item.summary.toLowerCase(), query)) return 10;
	return 0;
}

/** `wordStartAt`, where a word after `.` or `:` is a member, not a word. */
function proseWordAt(text: string, query: string): boolean {
	return new RegExp(`(?<![a-z0-9_.:])${escapeRegExp(query)}`).test(text);
}

/**
 * A lower-cased Collection Callback title as the name it is assigned under:
 * `propertychanged.color` for `on color changed`, `attributechanged.health`
 * for `on health attribute changed`. The title is read as a sentence, and
 * "on color" and "color changed" find it as it is; this is so the Luau
 * somebody has written, `PropertyChanged`, finds it too. Any other title is
 * returned as it is.
 */
export function callbackSearchTitle(title: string): string {
	// The attribute row before it has one: `On Attribute Changed`, no property.
	if (title === "on attribute changed") return "attributechanged.";
	const named = /^on ([a-z0-9_]+) (attribute )?changed( \(.*\))?$/.exec(title);
	if (!named) return title;
	return `${named[2] ? "attribute" : "property"}changed.${named[1]}${named[3] ?? ""}`;
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Whether `query` is a whole word of `text`: at its start only, when `start` is set. */
function wholeWordAt(text: string, query: string, start: boolean): boolean {
	const word = `${escapeRegExp(query)}(?![a-z0-9_])`;
	return new RegExp(start ? `^${word}` : `(?<![a-z0-9_])${word}`).test(text);
}

/** Whether a word of `text` starts with `query`. */
function wordStartAt(text: string, query: string): boolean {
	return new RegExp(`(?<![a-z0-9_])${escapeRegExp(query)}`).test(text);
}

/**
 * One entry per variable, local, function and parameter the graph on screen can
 * reach. Built here rather than in the menu so the caller keeps control of what
 * a preset means.
 *
 * ## Why it takes the graph
 *
 * Listing every local in the **file** would offer, in `show`'s graph, `Get
 * restore` for a local that `hide` declares — a Get Local the compiler then
 * refuses, offered by the search that said it was available.
 *
 * Scoped with the same rule the Variables panel uses, from `functionGraph.ts`,
 * because two lists answering the same question in two places is two chances to
 * answer it differently.
 *
 * **Variables and functions stay unscoped**, and that is not an oversight. A
 * script variable is readable from anywhere by construction, and the list of a
 * file's functions is how you move between them — a function you cannot call
 * from here is still one you may want a reference to.
 */
export function buildPresets(
	script: {
		variables: { id: string; name: string; type: string }[];
		nodes: Pick<GraphNode, "id" | "def" | "config" | "literals" | "label" | "graph">[];
	},
	graph: GraphId = null,
	registry?: Registry,
): Preset[] {
	const out: Preset[] = [];
	const hoisted = hoistedFunctions(script);

	for (const variable of script.variables) {
		const config = { variable: variable.id, name: variable.name, type: variable.type };
		const color = pinColor(variable.type, "data");
		out.push({
			key: `get:${variable.id}`,
			title: `Get ${variable.name}`,
			category: "Variables",
			summary: `Reads the ${variable.type} variable "${variable.name}".`,
			defId: "variable.get",
			config,
			color,
		});
		out.push({
			key: `set:${variable.id}`,
			title: `Set ${variable.name}`,
			category: "Variables",
			summary: `Assigns the ${variable.type} variable "${variable.name}".`,
			defId: "variable.set",
			config,
			color,
		});
	}

	// A local by its name, the same way a variable is — but only the ones this
	// graph can see, because a Get Local for any of the others is an error.
	for (const node of script.nodes) {
		if (node.def !== "local.declare") continue;
		if (!visibleFrom(node, graph, hoisted)) continue;
		const ref = localRefFor(node);
		out.push({
			key: `local:${node.id}`,
			title: `Get ${ref.name}`,
			category: "Variables",
			summary: `Reads the local "${ref.name}" wherever it is in scope.`,
			defId: "local.get",
			config: { ...ref },
			color: pinColor(ref.type, "data"),
		});
	}

	// A step's named result is a local as well, scoped the same way.
	if (registry) {
		for (const node of script.nodes) {
			if (node.def === "local.declare" || !visibleFrom(node, graph, hoisted)) continue;
			const ref = namedResultRef(node, registry);
			if (!ref) continue;
			out.push({
				key: `local:${node.id}`,
				title: `Get ${ref.name}`,
				category: "Variables",
				summary: `Reads the named result "${ref.name}" wherever it is in scope.`,
				defId: "local.get",
				config: { ...ref },
				color: pinColor(ref.type, "data"),
			});
		}
	}

	for (const node of script.nodes) {
		if (!FUNCTION_NODES.has(node.def)) continue;
		const name = configText(node, "name") ?? "function";
		out.push({
			key: `fn:${node.id}`,
			title: `Get ${name}`,
			category: "Flow",
			summary: `A reference to the function "${name}".`,
			defId: "function.get",
			config: { function: node.id, name },
			color: pinColor("function", "data"),
		});
	}

	out.push(...parameterPresets(script.nodes, graph));
	return out;
}

/** A module this graph requires and the functions it exports. See `requiredModules`. */
export interface CallableModule {
	node: string;
	local: string;
	functions: { name: string; params: NamedType[]; returns: NamedType[]; method?: true }[];
}

/**
 * A function by its name, placed as a call already pointed at it: `Call need`.
 *
 * Two entries per function, the step and the value, because which one you
 * want is the thing the name cannot say — and a function that returns nothing
 * has only the step, since there would be no value to give. A required
 * module's functions are named as they are written, `Call Config.read`.
 */
export function callPresets(
	script: { nodes: Pick<GraphNode, "id" | "def" | "config">[] },
	modules: readonly CallableModule[] = [],
): Preset[] {
	const out: Preset[] = [];
	const add = (
		key: string,
		label: string,
		config: NodeConfig,
		signature: { params: NamedType[]; returns: NamedType[] },
	) => {
		const text = signatureText(signature);
		const color = pinColor("function", "data");
		out.push({
			key: `call:${key}`,
			title: `Call ${label}`,
			category: "Modules",
			summary: `Calls ${label}${text}, with a pin for each parameter.`,
			defId: SCRIPT_CALL,
			config,
			color,
			pins: scriptCallPins(config, false),
		});
		if (signature.returns.length === 0) return;
		out.push({
			key: `callValue:${key}`,
			title: `Call ${label} for value`,
			category: "Modules",
			summary: `Calls ${label} where its value is wanted. No execution wire.`,
			defId: SCRIPT_VALUE,
			config,
			color,
			pins: scriptCallPins(config, true),
		});
	};

	for (const node of script.nodes) {
		if (!FUNCTION_NODES.has(node.def)) continue;
		const signature = callSignature(signatureOf(node.config));
		add(node.id, signature.name ?? "function", { function: node.id, ...signature }, signature);
	}
	for (const module of modules) {
		for (const fn of module.functions) {
			const signature = { name: fn.name, params: fn.params, returns: fn.returns };
			add(
				`${module.node}:${fn.name}`,
				`${module.local}${fn.method ? ":" : "."}${fn.name}`,
				{
					module: module.node,
					moduleName: module.local,
					...signature,
					...(fn.method ? { method: true } : {}),
				},
				signature,
			);
		}
	}
	return out;
}

/**
 * A parameter by its name, the same way a variable and a local are.
 *
 * Get Parameter on its own is a blank node you then point at a function and a
 * parameter in the Inspector -- two steps and a panel, for something whose
 * whole content is a name you already have in mind.
 *
 * Handlers are here as well as functions, because Connect binds its listener's
 * parameters exactly as a declaration does and Get Parameter reads either.
 *
 * Named for the owner as well when two of them share a parameter name, which
 * they usually do: `character` belongs to three functions in a module of any
 * size, and three identical entries is a list you cannot pick from.
 */
function parameterPresets(
	nodes: Pick<GraphNode, "id" | "def" | "config" | "graph">[],
	graph: GraphId,
): Preset[] {
	const owners = nodes.filter(
		(node) =>
			bindsParameters(node.def) &&
			// A parameter exists only where its body runs, so a function's are
			// offered in its own graph and a handler's where its Connect is drawn.
			paramsVisibleFrom(node, graph),
	);
	const counts = new Map<string, number>();
	for (const owner of owners) {
		for (const param of paramsOf(owner)) {
			counts.set(param.name, (counts.get(param.name) ?? 0) + 1);
		}
	}
	const out: Preset[] = [];
	for (const owner of owners) {
		const ownerName = FUNCTION_NODES.has(owner.def)
			? functionNameOf(owner)
			: configText(owner, "name")?.trim() || "handler";
		for (const param of paramsOf(owner)) {
			if (param.name.trim() === "") continue;
			const shared = (counts.get(param.name) ?? 0) > 1;
			out.push({
				key: `param:${owner.id}:${param.name}`,
				title: shared ? `Get ${param.name} (${ownerName})` : `Get ${param.name}`,
				category: "Flow",
				summary: `Reads the ${param.type ?? "any"} parameter "${param.name}" of ${ownerName}.`,
				defId: "function.getParam",
				config: { function: owner.id, param: param.name, type: param.type },
				color: pinColor(param.type ?? "any", "data"),
			});
		}
	}
	return out;
}
