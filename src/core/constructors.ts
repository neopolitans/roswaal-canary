/**
 * Making a datatype, and naming an enum's item, from the engine catalogue.
 *
 * The library has a node for the constructors somebody wrote one for:
 * `Vector3.new`, `CFrame.lookAt`, `Color3.fromRGB`. The catalogue documents a
 * hundred, `Ray.new`, `RaycastParams.new`, `NumberRange.new` and
 * `CFrame.lookAlong` among them. One node per constructor would be the list
 * `serviceCalls.ts` declines to keep, for the reason it gives; so **Construct**
 * is one node set to a constructor, its pins the catalogue's parameters, and
 * the node menu lists every one by name.
 *
 * Not the hand-written nodes: those stay, and `libraryNodeFor` says which
 * constructor each already writes.
 *
 * **Enum Item** is the same shape for `Enum.Material.Neon`: set to an enum, it
 * offers that enum's items.
 *
 * Both are suggestions, not gates, as every catalogue list is: a constructor or
 * an item newer than this build is typed in and compiles.
 */

import { argPinId, argumentPin } from "./callNodes.js";
import { own } from "./ownTable.js";
import { ENGINE, type EngineEvent, type EngineParam, luauTypeOf } from "./robloxEngine.js";
import type { NodeConfig, NodeDef, PinDef } from "./schema.js";

/** The node ids, named because the emitter, the menu and the Inspector test for them. */
export const CONSTRUCT = "roblox.construct";
export const ENUM_ITEM = "roblox.enumItem";

/** One way of making a datatype: one signature of one constructor. */
export interface Constructor {
	datatype: string;
	/** `new`, `lookAt`, `fromRGB`. */
	name: string;
	/** Which of the constructor's signatures, counted among those of its name. */
	overload: number;
	params: readonly EngineParam[];
	summary: string;
	deprecated?: true;
	deprecatedNote?: string;
}

const IDENTIFIER = /^[A-Za-z_]\w*$/;

/** Every signature of every constructor the catalogue documents, in its order. */
export const CONSTRUCTORS: readonly Constructor[] = Object.entries(ENGINE.datatypes).flatMap(
	([datatype, found]) => {
		const seen = new Map<string, number>();
		return found.constructors
			.filter((entry) => IDENTIFIER.test(entry.name))
			.map((entry: EngineEvent): Constructor => {
				const overload = seen.get(entry.name) ?? 0;
				seen.set(entry.name, overload + 1);
				return {
					datatype,
					name: entry.name,
					overload,
					params: entry.params,
					summary: entry.summary,
					...(entry.deprecated ? { deprecated: true as const } : {}),
					...(entry.deprecated && entry.deprecatedNote
						? { deprecatedNote: entry.deprecatedNote }
						: {}),
				};
			});
	},
);

/** The datatypes that can be made, in the catalogue's order. */
export const CONSTRUCTED_DATATYPES: readonly string[] = [
	...new Set(CONSTRUCTORS.map((one) => one.datatype)),
];

function text(config: NodeConfig | undefined, key: string): string | undefined {
	const value = config?.[key];
	return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

/** The config a Construct carries for a constructor. The first signature is the unmarked one. */
export function constructorConfig(one: Constructor): NodeConfig {
	return {
		datatype: one.datatype,
		ctor: one.name,
		...(one.overload > 0 ? { overload: one.overload } : {}),
	};
}

/** The datatype and constructor a Construct is set to, as typed; undefined before either. */
export function constructorNames(
	config: NodeConfig | undefined,
): { datatype: string; name: string } | undefined {
	const datatype = text(config, "datatype");
	const name = text(config, "ctor");
	return datatype && name ? { datatype, name } : undefined;
}

/** The catalogue's constructor for a Construct's config, when it knows one. */
export function constructorOf(config: NodeConfig | undefined): Constructor | undefined {
	const names = constructorNames(config);
	if (!names) return undefined;
	const raw = config?.overload;
	const overload = typeof raw === "number" && raw > 0 ? Math.floor(raw) : 0;
	const all = CONSTRUCTORS.filter(
		(one) => one.datatype === names.datatype && one.name === names.name,
	);
	// A signature the catalogue has since dropped falls back to the first.
	return all.find((one) => one.overload === overload) ?? all[0];
}

/** Whether a parameter takes any number of values: `Faces.new(normalIds...)`. */
function variadic(param: EngineParam): boolean {
	return param.type === "Tuple" || param.name.endsWith("...");
}

/** Whether the call may leave a parameter out: documented with a default, or as nilable. */
export function optionalParam(param: EngineParam): boolean {
	return param.default !== undefined || param.type.trim().endsWith("?");
}

/** The enum a parameter takes an item of, or undefined for any other. */
export function enumOfParam(param: EngineParam): string | undefined {
	const name = param.type.trim().replace(/\?$/, "");
	return own(ENGINE.enums, name) ? name : undefined;
}

/** The names of an enum's items, those in use before the deprecated. */
export function enumItemNames(name: string): string[] {
	const items = own(ENGINE.enums, name)?.items ?? [];
	return [...items.filter((i) => !i.deprecated), ...items.filter((i) => i.deprecated)].map(
		(i) => i.name,
	);
}

/** How many values a variadic constructor is given: what the node says, or one. */
function variadicCount(config: NodeConfig | undefined): number {
	const raw = config?.args;
	return typeof raw === "number" && raw >= 0 ? Math.min(Math.floor(raw), 12) : 1;
}

const anyPin = (index: number): PinDef => ({
	id: argPinId(index),
	name: `Argument ${index + 1}`,
	kind: "data",
	type: "any",
	default: { t: "nil" },
});

/**
 * A constructor's parameters as pins, in order.
 *
 * An enum parameter is typed in by item name, as a Service Function's is, and
 * offers the enum's items. One documented with a default is optional: left
 * alone it is not passed, and the engine supplies what it documents.
 */
export function constructorArgumentPins(
	one: Constructor,
	config: NodeConfig | undefined,
): PinDef[] {
	const pins: PinDef[] = [];
	for (const param of one.params) {
		if (variadic(param)) {
			const count = variadicCount(config);
			for (let i = 0; i < count; i++) pins.push(anyPin(pins.length));
			break;
		}
		const optional = optionalParam(param);
		const enumName = enumOfParam(param);
		const said = param.default !== undefined ? ` Left alone, ${param.default}.` : "";
		const pin = argumentPin({
			index: pins.length,
			name: param.name.replace(/\.\.\.$/, "") || `Argument ${pins.length + 1}`,
			type: enumName ? "string" : luauTypeOf(param.type).replace(/\?$/, ""),
			optional,
			description: enumName
				? `An Enum.${enumName} item, by name.${said}`
				: said.trim() || undefined,
		});
		if (enumName) {
			const names = enumItemNames(enumName);
			pin.options = names;
			if (!optional && names.length > 0) pin.default = { t: "string", v: names[0] };
		}
		pins.push(pin);
	}
	return pins;
}

/** Argument pins for a constructor nothing is known about: as many as asked for. */
function unknownPins(config: NodeConfig | undefined): PinDef[] {
	const raw = config?.args;
	const count = typeof raw === "number" && raw >= 0 ? Math.min(Math.floor(raw), 12) : 0;
	return Array.from({ length: count }, (_unused, i) => anyPin(i));
}

/** Whether a Construct's argument count is the node's own to set: a variadic or unknown constructor. */
export function countsArguments(config: NodeConfig | undefined): boolean {
	if (!constructorNames(config)) return false;
	const one = constructorOf(config);
	return !one || one.params.some(variadic);
}

/** The pins of a Construct, for the constructor it is set to. */
export function constructPins(config: NodeConfig | undefined): {
	inputs: PinDef[];
	outputs: PinDef[];
} {
	const names = constructorNames(config);
	const one = constructorOf(config);
	return {
		inputs: one ? constructorArgumentPins(one, config) : unknownPins(config),
		outputs: [{ id: "result", name: "", kind: "data", type: names?.datatype ?? "any" }],
	};
}

/** The call as it is written: `CFrame.lookAt`. Undefined before one is chosen. */
export function constructorLabel(config: NodeConfig | undefined): string | undefined {
	const names = constructorNames(config);
	return names ? `${names.datatype}.${names.name}` : undefined;
}

/** A constructor with its parameters, which is what tells its signatures apart: `CFrame.new(pos, lookAt)`. */
export function constructorText(one: Constructor): string {
	const params = one.params.map((p) => (optionalParam(p) ? `${p.name}?` : p.name));
	return `${one.datatype}.${one.name}(${params.join(", ")})`;
}

/**
 * The parameter list of a picker row, `(density, friction, elasticity)`: the
 * part the picker draws on a second line, since it is what tells signatures of
 * one name apart.
 */
export function constructorParams(value: string): string | undefined {
	const at = value.indexOf("(");
	return at > 0 && value.endsWith(")") ? value.slice(at) : undefined;
}

/** Every constructor as the picker lists it. */
export const CONSTRUCTOR_OPTIONS: string[] = CONSTRUCTORS.map(constructorText);

const BY_TEXT = new Map(CONSTRUCTORS.map((one) => [constructorText(one), one] as const));

/**
 * The config for what the picker gave back: a listed constructor, or
 * `Datatype.name` typed by hand for one the list has not caught up with.
 */
export function constructorConfigFor(value: string): NodeConfig | undefined {
	const listed = BY_TEXT.get(value);
	if (listed) return constructorConfig(listed);
	const typed = /^\s*([A-Za-z_]\w*)\.([A-Za-z_]\w*)\s*(?:\(.*\))?\s*$/.exec(value);
	if (!typed) return undefined;
	const [, datatype, name] = typed;
	const known = CONSTRUCTORS.find((one) => one.datatype === datatype && one.name === name);
	return known ? constructorConfig(known) : { datatype, ctor: name };
}

/** What the picker shows under the highlighted row. */
export function constructorDetail(value: string): string {
	const one = BY_TEXT.get(value);
	if (!one) return "";
	if (one.deprecated) return `Deprecated.${one.deprecatedNote ? ` ${one.deprecatedNote}` : ""}`;
	return one.summary;
}

export function constructorDeprecated(value: string): boolean {
	return BY_TEXT.get(value)?.deprecated === true;
}

/** The datatype a picker row is grouped under. */
export function constructorGroup(value: string): string {
	return BY_TEXT.get(value)?.datatype ?? "Other";
}

/**
 * The library node that already writes this constructor, where one does.
 *
 * `Vector3.new(x, y, z)` is the Vector3 node and `CFrame.lookAt` is Look At:
 * hand-written, with defaults and names chosen for them, and what a graph
 * already holds. A node qualifies when what it compiles to is the call and
 * nothing else, and its pins are the signature's: every required parameter,
 * no more than there are, each of the parameter's type. An enum parameter is
 * a text pin on both.
 */
export function libraryNodeFor(
	one: Constructor,
	defs: Iterable<NodeDef>,
	skipCategories: readonly string[] = [],
): NodeDef | undefined {
	const call = `${one.datatype}.${one.name}(`;
	const fixed = one.params.filter((p) => !variadic(p));
	if (fixed.length !== one.params.length) return undefined;
	const required = fixed.filter((p) => !optionalParam(p)).length;
	for (const def of defs) {
		if (def.id === CONSTRUCT || skipCategories.includes(def.category)) continue;
		const spec = def.compilesTo;
		const template =
			spec.kind === "expr"
				? Object.values(spec.outputs)[0]
				: spec.kind === "call"
					? spec.template
					: undefined;
		if (!template?.startsWith(call) || !template.endsWith(")")) continue;
		const pins = def.inputs.filter((pin) => pin.kind === "data");
		if (pins.length < required || pins.length > fixed.length) continue;
		const fits = pins.every((pin, i) => {
			const wanted = enumOfParam(fixed[i])
				? "string"
				: luauTypeOf(fixed[i].type).replace(/\?$/, "");
			return wanted === "any" || pin.type === wanted;
		});
		if (fits) return def;
	}
	return undefined;
}

// -- Enum Item ---------------------------------------------------------------

/** Every enum, by name, in the catalogue's order. */
export const ENUM_OPTIONS: string[] = Object.keys(ENGINE.enums);

/** The enum an Enum Item is set to, as typed; undefined before one is. */
export function enumOf(config: NodeConfig | undefined): string | undefined {
	return text(config, "enum")?.replace(/^Enum\./, "");
}

export function enumDeprecated(name: string): boolean {
	return own(ENGINE.enums, name)?.deprecated === true;
}

export function enumSummary(name: string): string {
	const found = own(ENGINE.enums, name);
	if (!found) return "";
	if (found.deprecated) {
		return `Deprecated.${found.deprecatedNote ? ` ${found.deprecatedNote}` : ""}`;
	}
	return found.summary;
}

/** Whether an item is one the engine has deprecated. */
export function enumItemDeprecated(enumName: string, item: string): boolean {
	return own(ENGINE.enums, enumName)?.items.find((i) => i.name === item)?.deprecated === true;
}

/** Whether the catalogue knows the enum and it has no item of this name. */
export function enumItemUnknown(enumName: string, item: string): boolean {
	const found = own(ENGINE.enums, enumName);
	return found !== undefined && !found.items.some((i) => i.name === item);
}

/**
 * The pins of an Enum Item: the item, picked from the enum's own, and the
 * value typed as the enum. Before an enum is chosen, a name with nothing to
 * pick from.
 *
 * The item pin is typed as the enum too, though what it holds is the item's
 * name: it is the item that pin chooses, and drawn as a `string` it read as
 * text the node passes along. Its value is still a name, typed or picked, and
 * the emitter writes it as `Enum.Material.Neon` as before.
 */
export function enumItemPins(config: NodeConfig | undefined): {
	inputs: PinDef[];
	outputs: PinDef[];
} {
	const name = enumOf(config);
	const names = name ? enumItemNames(name) : [];
	const type = name ? `Enum.${name}` : "EnumItem";
	return {
		inputs: [
			{
				id: "item",
				name: "Item",
				kind: "data",
				type,
				default: { t: "string", v: names[0] ?? "" },
				...(names.length > 0 ? { options: names } : {}),
			},
		],
		outputs: [{ id: "result", name: "", kind: "data", type }],
	};
}

/** What an Enum Item is called once it is set: `Enum.Material`. */
export function enumLabel(config: NodeConfig | undefined): string | undefined {
	const name = enumOf(config);
	return name ? `Enum.${name}` : undefined;
}
