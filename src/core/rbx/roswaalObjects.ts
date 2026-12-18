/**
 * Roswaal's own objects in a place: what a place holds for an effect Roblox
 * has no class for, kept as an ordinary Folder so Studio opens, saves and
 * publishes it like any other.
 *
 * A Roswaal object is a Folder tagged `RoswaalInstance`, with a `RoswaalClass`
 * attribute naming what it is, and its settings as attributes beside that.
 * Its ExplorerIconContent is Roswaal's mark, uploaded by its author as a public
 * image, so Studio's Explorer shows it as Roswaal's rather than as a folder.
 * Nothing here is a Roblox class, and nothing reads like one: Studio sees a
 * Folder, and Roswaal reads the tag.
 *
 * A setting missing, or of another type, is its default: a place made by an
 * older Roswaal, or edited by hand in Studio, still reads.
 */

import { attributeEdit, attributeEntries, tagsOf } from "./attributes.js";
import type { RbxInstance } from "./dom.js";

/** The tag every Roswaal object carries. */
export const ROSWAAL_TAG = "RoswaalInstance";
/** The attribute naming which Roswaal class an object is. */
export const ROSWAAL_CLASS_ATTRIBUTE = "RoswaalClass";
/** Roswaal's mark, as the Explorer icon of every Roswaal object. */
export const ROSWAAL_ICON = "rbxassetid://85353969439166";

/** One setting of a Roswaal class, kept as an attribute of the same name. */
export type RoswaalSetting =
	| { name: string; kind: "bool"; default: boolean; description: string }
	| {
			name: string;
			kind: "number";
			default: number;
			min: number;
			max: number;
			/** What the number counts, where it is a length or the like: "studs". */
			unit?: string;
			description: string;
	  }
	/**
	 * Materials and a weight from 0 to 1 for each, as one string attribute
	 * Studio shows and lets be edited: `Glass=1, SmoothPlastic=0.4`.
	 * Material names are Enum.Material's; one this Roswaal does not draw is
	 * kept and does nothing.
	 */
	| {
			name: string;
			kind: "materials";
			default: Readonly<Record<string, number>>;
			description: string;
	  };

/** A setting's value as read: a materials setting's is its weights by material name. */
export type RoswaalValue = boolean | number | Readonly<Record<string, number>>;

export interface RoswaalClass {
	name: string;
	/**
	 * Where the editor offers to add one: the classes of the instances it is
	 * listed under. One may be moved anywhere after, as any Folder may.
	 */
	offeredUnder: readonly string[];
	/**
	 * The service it does something within, at any depth: anywhere else it is
	 * kept and shown, and does nothing.
	 */
	appliesWithin: string;
	/**
	 * Its icon: "effect" for a graphical effect, which wears Roswaal's class
	 * icon (a rounded square with the mark), tinted as Roblox's lighting
	 * effects are. Without one, Roswaal's mark alone.
	 */
	icon?: "effect";
	description: string;
	settings: readonly RoswaalSetting[];
}

export const ROSWAAL_CLASSES: Readonly<Record<string, RoswaalClass>> = {
	SSREffect: {
		name: "SSREffect",
		offeredUnder: ["Lighting", "Sky"],
		appliesWithin: "Lighting",
		icon: "effect",
		description:
			"Screen-space reflections: shiny surfaces reflect what is on screen near them, over the sky and the place round the camera.",
		settings: [
			{ name: "Enabled", kind: "bool", default: true, description: "Whether it is drawn." },
			{
				name: "Intensity",
				kind: "number",
				default: 1,
				min: 0,
				max: 1,
				description:
					"How much of a reflection comes from the screen, over the one round the camera.",
			},
			{
				name: "MaxDistance",
				kind: "number",
				default: 256,
				min: 1,
				max: 1024,
				unit: "studs",
				description: "How far a reflected ray is followed.",
			},
			{
				name: "Thickness",
				kind: "number",
				default: 1.5,
				min: 0.05,
				max: 20,
				unit: "studs",
				description: "How deep a surface on screen is taken to be, for a ray passing behind it.",
			},
			{
				name: "Materials",
				kind: "materials",
				default: {},
				description:
					"Materials that reflect at least this much (0 to 1), whatever their parts' Reflectance: Glass=1, SmoothPlastic=0.4.",
			},
		],
	},
};

/** A Roswaal object found in a place: its class, where known, and its settings read. */
export interface RoswaalObject {
	inst: RbxInstance;
	/** The `RoswaalClass` attribute as written: a class this Roswaal may not know. */
	className: string;
	/** The class, where this Roswaal knows it. */
	known: RoswaalClass | null;
	/** Each of the known class's settings: the attribute's value, or the default. */
	values: Readonly<Record<string, RoswaalValue>>;
}

/** `Glass=1, SmoothPlastic=0.4` read: each weight within 0 and 1, an entry not of that shape left out. */
export function readMaterialWeights(text: string): Record<string, number> {
	const out: Record<string, number> = {};
	for (const part of text.split(",")) {
		const match = /^\s*([A-Za-z]+)\s*=\s*(-?[0-9]*\.?[0-9]+)\s*$/.exec(part);
		if (!match) continue;
		const weight = Number(match[2]);
		if (Number.isFinite(weight)) out[match[1]] = Math.min(1, Math.max(0, weight));
	}
	return out;
}

/** Weights written as `readMaterialWeights` reads them, in the order given. */
export function writeMaterialWeights(weights: Readonly<Record<string, number>>): string {
	return Object.entries(weights)
		.map(([name, weight]) => `${name}=${+Math.min(1, Math.max(0, weight)).toFixed(3)}`)
		.join(", ");
}

/**
 * A setting's value from what its attribute holds: `value` where it is of the
 * setting's kind, a number within its range; otherwise the default.
 */
export function roswaalValue(setting: RoswaalSetting, value: unknown): RoswaalValue {
	if (setting.kind === "materials")
		return typeof value === "string" ? readMaterialWeights(value) : setting.default;
	if (setting.kind === "bool") return typeof value === "boolean" ? value : setting.default;
	return typeof value === "number" && Number.isFinite(value)
		? Math.min(setting.max, Math.max(setting.min, value))
		: setting.default;
}

/** Whether `inst` is tagged as a Roswaal object, whatever its class says. */
export function isRoswaalObject(inst: RbxInstance): boolean {
	if (inst.className !== "Folder") return false;
	const tags = inst.props.get("Tags")?.value;
	return tags instanceof Uint8Array && tagsOf(tags).includes(ROSWAAL_TAG);
}

/** `inst` read as a Roswaal object, or null where it is not one. */
export function roswaalObject(inst: RbxInstance): RoswaalObject | null {
	if (!isRoswaalObject(inst)) return null;
	const blob = inst.props.get("AttributesSerialize")?.value;
	const entries = (blob instanceof Uint8Array ? attributeEntries(blob) : []) ?? [];
	const read = new Map<string, boolean | number | string>();
	for (const entry of entries) {
		const edit = attributeEdit(entry);
		if (
			edit &&
			(edit.kind === "bool" ||
				edit.kind === "number" ||
				edit.kind === "int" ||
				edit.kind === "string")
		)
			read.set(entry.name, edit.value as boolean | number | string);
	}
	const named = read.get(ROSWAAL_CLASS_ATTRIBUTE);
	const className = typeof named === "string" ? named : "";
	const known = Object.hasOwn(ROSWAAL_CLASSES, className) ? ROSWAAL_CLASSES[className] : null;
	const values: Record<string, RoswaalValue> = {};
	for (const setting of known?.settings ?? [])
		values[setting.name] = roswaalValue(setting, read.get(setting.name));
	return { inst, className, known, values };
}
