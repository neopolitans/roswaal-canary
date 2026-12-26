/**
 * Several instances picked: what Properties shows for all of them at once,
 * and how one value is set on every one of them, as Studio's Properties does.
 *
 * Each instance's rows are read as `ManyField`s: its properties, its
 * attributes, and a Roswaal object's settings where they are shown. The rows
 * every picked instance has, by name and by the kind of value, are shown
 * once (`sharedRows`), mixed where their values differ. A Roswaal object's
 * setting meets a property of the same name and kind: a SketchbookEffect's
 * Enabled and a BloomEffect's Enabled are one row.
 *
 * Name is left out: one name typed would rename them all the same. Tags are
 * left out. References and a part's MaterialVariant are shown, read-only.
 */

import { groupProperties, type PlaceInstanceInfo, type PlaceProperty } from "../core/rbx/browse.js";
import type { CFrameEdit, PropertyEdit } from "../core/rbx/edit.js";
import { FLOW_ATTRIBUTE } from "../core/rbx/flowMark.js";
import {
	enumChoices,
	materialChoices,
	roswaalSection,
	settingLabel,
	settingWrite,
} from "../core/rbx/roswaalEdit.js";
import {
	ROSWAAL_CLASS_ATTRIBUTE,
	type RoswaalSetting,
	type RoswaalValue,
} from "../core/rbx/roswaalObjects.js";
import { storedAs } from "./colourMath.js";
import { grouped, type PlaceStep, type PropertyStep } from "./placeHistory.js";

/** One change to one instance, as `POST /place/property` or `POST /place/attribute` takes it. */
export type ManyWrite =
	| { kind: "property"; property: string; value: unknown }
	| {
			kind: "attribute";
			name: string;
			value: unknown;
			/** A Roswaal object's setting: left of this type, added where it is not stored yet. */
			set?: "boolean" | "number" | "string" | "Color3";
	  };

/** One row of one picked instance, as the picked are merged by. */
export interface ManyField {
	/** What rows are matched by: a property's or a setting's name, an attribute's after `@`. */
	name: string;
	/** The kind of value, which must be the same on every instance for the row to be shown. */
	key: string;
	/** The row as it is drawn, its editor in `edit` where it can be changed with several picked. */
	property: PlaceProperty;
	/** The name the row is shown by: a setting's with its unit. */
	label: string;
	/** For a Roswaal number setting, the range its slider fills across. */
	range?: { min: number; max: number };
	/** What gives this instance `value`, as the shared row's editor hands it over. */
	write?: (value: unknown) => ManyWrite;
}

/** One row shown with several picked: the same name and kind on every one. */
export interface SharedRow {
	name: string;
	label: string;
	/** The last picked's row, `edit` left only where every one can be changed; "—" where values differ. */
	property: PlaceProperty;
	/** The values differ. */
	mixed: boolean;
	/** For a vector or a part of a CFrame: which components differ. */
	mixedParts?: boolean[];
	/** Each picked instance's field, in the order picked. */
	fields: ManyField[];
	range?: { min: number; max: number };
}

/** Shown where values differ, as Studio shows it. */
export const MIXED = "—";

/** The kind of value an editor edits, which rows are matched by. */
function kindKey(edit: PropertyEdit, p: PlaceProperty): string {
	switch (edit.kind) {
		case "enum":
			return `enum:${edit.enum ?? ""}`;
		case "vector":
		case "flags":
			return `${edit.kind}:${(edit.fields ?? []).join(",")}`;
		case "cframe":
			return `cframe:${p.sub ?? ""}`;
		default:
			return edit.kind;
	}
}

/** A setting's number as its row shows it, to the thousandth. */
const settingText = (value: number) => String(+value.toFixed(3));

/** A Roswaal object's setting as a field; none for a materials setting's weights. */
function settingField(
	setting: RoswaalSetting,
	value: RoswaalValue,
	category: string,
): ManyField | null {
	const row = (edit: PropertyEdit, type: string, text: string, key: string): ManyField => ({
		name: setting.name,
		key,
		label: settingLabel(setting),
		property: { name: setting.name, type, value: text, category, edit },
		...(setting.kind === "number" ? { range: { min: setting.min, max: setting.max } } : {}),
		write: (next) => {
			// A list's pick is its item's number: written as the item's name.
			const items = edit.kind === "enum" ? edit.items : undefined;
			const given = items
				? (items.find((item) => item.value === next)?.name ?? (value as string))
				: (next as RoswaalValue);
			return { kind: "attribute", ...settingWrite(setting, given) };
		},
	});
	const stored = setting.name;
	switch (setting.kind) {
		case "bool":
			return row(
				{ stored, attribute: true, kind: "bool", value: value === true },
				"boolean",
				String(value === true),
				"bool",
			);
		case "number":
			return row(
				{ stored, attribute: true, kind: "number", value: value as number },
				"number",
				settingText(value as number),
				"number",
			);
		case "color": {
			const rgb = [...(value as readonly number[])];
			return row(
				{ stored, attribute: true, kind: "color", value: rgb },
				"Color3",
				rgb.join(", "),
				"color",
			);
		}
		case "enum":
		case "material": {
			const items =
				setting.kind === "enum" ? enumChoices(setting) : materialChoices(value as string);
			const picked = items.find((item) => item.name === value);
			return row(
				{
					stored,
					attribute: true,
					kind: "enum",
					enum: setting.kind === "enum" ? setting.name : "Material",
					value: picked?.value ?? -1,
					items,
				},
				"string",
				String(value),
				setting.kind === "enum" ? `roswaal-enum:${setting.items.join(",")}` : "roswaal-material",
			);
		}
		default:
			return null;
	}
}

/** Fills the components a field left as they were (null) from what the instance holds. */
function filled(given: readonly (number | null)[], own: readonly number[]): number[] {
	return own.map((n, i) => given[i] ?? n);
}

/**
 * The value `edit`'s instance is given for `value`: a vector's or a CFrame's
 * components left as they were (null, where the field showed they differ)
 * are its own. A CFrame's orientation keeps its own position.
 */
export function ownValue(value: unknown, edit: PropertyEdit): unknown {
	// A part's Color and a light's are one row: each keeps what it can of the colour.
	if (edit.kind === "color" && Array.isArray(value))
		return storedAs(value as number[], edit.keeps ?? "bytes");
	if (edit.kind === "vector" && Array.isArray(value))
		return filled(value as (number | null)[], edit.value as number[]);
	if (edit.kind === "cframe" && value && typeof value === "object") {
		const own = edit.value as CFrameEdit;
		const given = value as { position?: (number | null)[]; orientation?: (number | null)[] };
		return given.orientation
			? { position: [...own.position], orientation: filled(given.orientation, own.orientation) }
			: { position: filled(given.position ?? [], own.position) };
	}
	return value;
}

/** A property or an attribute as a field. */
function propertyField(p: PlaceProperty): ManyField {
	const attribute = p.category === "Attributes";
	// Each reference points somewhere of its own; a variant sets Material too.
	const edit = p.edit && p.edit.kind !== "ref" && !p.edit.variants ? p.edit : undefined;
	return {
		name: attribute ? `@${p.name}` : p.name,
		key: edit ? kindKey(edit, p) : `type:${p.type}`,
		label: p.sub ?? p.name,
		property: p,
		...(edit
			? {
					write: (value: unknown): ManyWrite =>
						edit.attribute
							? { kind: "attribute", name: edit.stored, value: ownValue(value, edit) }
							: { kind: "property", property: edit.stored, value: ownValue(value, edit) },
				}
			: {}),
	};
}

/**
 * The rows of one picked instance: a Roswaal object's settings first, where
 * they are shown (`roswaalOn`), then its properties and attributes. Name and
 * tags are left out, a shape's recipe, and a Roswaal object's attributes that
 * are its settings.
 */
export function manyFields(info: PlaceInstanceInfo, roswaalOn: boolean): ManyField[] {
	const section = roswaalOn ? roswaalSection(info) : null;
	const known = section?.known ?? null;
	const out: ManyField[] = [];
	const settings = new Set<string>();
	if (section && known)
		for (const { setting, value } of section.fields) {
			settings.add(setting.name);
			const field = settingField(setting, value, known.name);
			if (field) out.push(field);
		}
	for (const p of info.properties) {
		if (p.category === "Tags") continue;
		const attribute = p.category === "Attributes";
		if (attribute ? p.name === FLOW_ATTRIBUTE : p.name === "Name") continue;
		if (attribute && known && (settings.has(p.name) || p.name === ROSWAAL_CLASS_ATTRIBUTE))
			continue;
		out.push(propertyField(p));
	}
	return out;
}

/** A value's components, for which of them differ: a vector's, or a CFrame row's own part. */
function componentsOf(p: PlaceProperty): number[] | null {
	const edit = p.edit;
	if (!edit) return null;
	if (edit.kind === "vector") return edit.value as number[];
	if (edit.kind === "cframe") {
		const cf = edit.value as CFrameEdit;
		return p.sub === "Orientation" ? cf.orientation : cf.position;
	}
	return null;
}

/** The same value: a CFrame's row by its own part alone, the rest by their text and their editor's value. */
function sameValue(a: ManyField, b: ManyField): boolean {
	const parts = componentsOf(a.property);
	if (parts) return JSON.stringify(parts) === JSON.stringify(componentsOf(b.property));
	return (
		a.property.value === b.property.value &&
		JSON.stringify(a.property.edit?.value) === JSON.stringify(b.property.edit?.value)
	);
}

/**
 * The rows every picked instance has, `each` in the order picked: the same
 * name and kind of value on every one, in the last picked's order. Mixed
 * where the values differ. Changed only where every one can be: not a
 * reference, and not Faces or Axes whose values differ.
 */
export function sharedRows(each: readonly (readonly ManyField[])[]): SharedRow[] {
	const primary = each.at(-1);
	if (!primary) return [];
	const byName = each.map((fields) => new Map(fields.map((f) => [f.name, f])));
	const rows: SharedRow[] = [];
	for (const mine of primary) {
		const fields: ManyField[] = [];
		for (const map of byName) {
			const found = map.get(mine.name);
			if (!found || found.key !== mine.key) break;
			fields.push(found);
		}
		if (fields.length !== each.length) continue;
		const mixed = fields.some((f) => !sameValue(f, mine));
		const parts = componentsOf(mine.property);
		const mixedParts =
			mixed && parts
				? parts.map((n, i) => fields.some((f) => componentsOf(f.property)?.[i] !== n))
				: undefined;
		const editable =
			fields.every((f) => f.write && f.property.edit) &&
			!(mixed && mine.property.edit?.kind === "flags");
		const ranges = fields.map((f) => f.range);
		const range =
			ranges[0] && ranges.every((r) => r && r.min === ranges[0]!.min && r.max === ranges[0]!.max)
				? ranges[0]
				: undefined;
		const { edit, color, ref, ...rest } = mine.property;
		rows.push({
			name: mine.name,
			label: mine.label,
			property: {
				...rest,
				value: mixed ? MIXED : rest.value,
				...(editable && edit ? { edit } : {}),
				...(!mixed && color ? { color } : {}),
				...(!mixed && ref !== undefined ? { ref } : {}),
			},
			mixed,
			...(mixedParts ? { mixedParts } : {}),
			fields,
			...(range ? { range } : {}),
		});
	}
	return rows;
}

/** The shared rows under Studio's headings, in its order. */
export function sharedGroups(rows: readonly SharedRow[]): [string, SharedRow[]][] {
	const of = new Map(rows.map((row) => [row.property, row]));
	return groupProperties(rows.map((row) => row.property)).map(([category, list]) => [
		category,
		list.map((p) => of.get(p)!),
	]);
}

/** What Properties is headed with: `3 BloomEffects` where they are of one class, else `3 instances`. */
export function manyHeading(classes: readonly string[]): string {
	const n = classes.length;
	const one = classes[0];
	if (one === undefined || classes.some((c) => c !== one)) return `${n} instances`;
	return `${n} ${one}${/(s|x|ch|sh)$/.test(one) ? "es" : "s"}`;
}

/** What sets `value` on every picked instance, in the order picked; nothing where the row cannot be changed. */
export function writesFor(row: SharedRow, value: unknown): ManyWrite[] {
	if (!row.property.edit || row.fields.some((f) => !f.write)) return [];
	return row.fields.map((f) => f.write!(value));
}

/** A change's answer, as much of it as setting several needs. */
export interface ManyAnswer {
	stamp: string;
	instance: { index: number };
	undo?: { property: string; raw: PropertyStep["raw"] };
}

/**
 * Writes `writes[i]` to the instance at `indices[i]`, each against the
 * version the one before it left, starting at `against`. One step undoes
 * them all, last first (`grouped`): a refusal part of the way leaves a step
 * for those written, and the refusal in `failed`.
 */
export async function writeMany(
	indices: readonly number[],
	writes: readonly ManyWrite[],
	against: string,
	send: (stamp: string, index: number, write: ManyWrite) => Promise<ManyAnswer>,
	label: string,
): Promise<{ answers: ManyAnswer[]; step: PlaceStep | null; failed: unknown }> {
	const answers: ManyAnswer[] = [];
	let failed: unknown = null;
	for (const [i, write] of writes.entries()) {
		try {
			answers.push(await send(answers.at(-1)?.stamp ?? against, indices[i], write));
		} catch (err) {
			failed = err;
			break;
		}
	}
	const step = grouped(
		answers.map((a) =>
			a.undo ? { kind: "property" as const, index: a.instance.index, ...a.undo, label } : null,
		),
		label,
	);
	return { answers, step: step && { ...step, label }, failed };
}

/**
 * A value set on several from Properties: asked first (`begin`, which asks
 * to turn on Enable Place Editing where it is off), then written to every
 * one by `write`. False where it was not asked for, or the row cannot be changed.
 */
export async function setOnEvery(
	row: SharedRow,
	value: unknown,
	how: { begin: () => Promise<boolean>; write: (writes: ManyWrite[]) => Promise<void> },
): Promise<boolean> {
	const writes = writesFor(row, value);
	if (writes.length === 0 || !(await how.begin())) return false;
	await how.write(writes);
	return true;
}

/** How many instances are asked for at once. */
const AT_ONCE = 100;

/**
 * `items` read, some at a time, in their order; null once `wanted` says
 * nobody waits for them. A thousand asked for together kept the host from a
 * change asked for next -- the group of what was just picked -- until it had
 * read them all. `enough`, asked with each lot read, stops there where what
 * is read already answers: what is answered is then short of `items`.
 */
export async function readInTurn<T>(
	items: readonly number[],
	read: (items: readonly number[]) => Promise<readonly T[]>,
	wanted: () => boolean,
	enough: (lot: readonly T[]) => boolean = () => false,
): Promise<T[] | null> {
	const out: T[] = [];
	for (let i = 0; i < items.length; i += AT_ONCE) {
		if (!wanted()) return null;
		const lot = await read(items.slice(i, i + AT_ONCE));
		for (const one of lot) out.push(one);
		if (enough(lot)) break;
	}
	return wanted() ? out : null;
}

/**
 * Asked with each lot of picked instances read, whether all read so far have
 * no row in common: then the rest have none in common with them either, and
 * need no reading. Of everything in a place, that is so within the first lot.
 */
export function nothingShared(roswaalOn: boolean): (lot: readonly PlaceInstanceInfo[]) => boolean {
	let shared: Map<string, string> | null = null;
	return (lot) => {
		for (const info of lot) {
			const own = new Map(manyFields(info, roswaalOn).map((f) => [f.name, f.key]));
			if (!shared) shared = own;
			else for (const [name, key] of shared) if (own.get(name) !== key) shared.delete(name);
			if (shared.size === 0) return true;
		}
		return false;
	};
}
