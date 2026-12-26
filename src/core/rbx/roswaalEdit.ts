/**
 * Making and changing Roswaal's own objects (`roswaalObjects.ts`) from the
 * editor: what a new one holds, what Properties shows of one, and what each
 * of its settings is written as.
 *
 * Nothing here writes a place. A new object is the values an `add` gives a
 * Folder (`instances.ts`), and a setting is one attribute written by
 * `POST /place/attribute`, so each is a change like any other: unsaved until
 * the place is saved, and one step to undo.
 *
 * A setting is written as Studio would write an attribute of its kind: a
 * boolean, a number (a double) or a string. One the Folder does not hold yet
 * is added by the write, and one held as another type is written over: both
 * are shown at the default until then, as they are read.
 */

import { ENGINE } from "../robloxEngine.js";
import {
	type AttributeEntry,
	attributeEdit,
	attributeValue,
	defaultAttribute,
	encodeAttributes,
	encodeTags,
	NEW_ATTRIBUTE_TYPES,
} from "./attributes.js";
import type { PlaceInstanceInfo, PlaceOutline } from "./browse.js";
import type { Prop, RbxInstance } from "./dom.js";
import {
	CLOUD_STYLE_HOSTS,
	explorerIconOf,
	isRoswaalObject,
	ROSWAAL_CLASS_ATTRIBUTE,
	ROSWAAL_CLASSES,
	ROSWAAL_TAG,
	type RoswaalClass,
	type RoswaalCondition,
	type RoswaalSetting,
	type RoswaalValue,
	roswaalValue,
	STYLE_HOSTS,
	settingHeld,
	writeMaterialWeights,
} from "./roswaalObjects.js";

/**
 * The Roswaal class the outline's instance at `index` is shown as, in the
 * DataModel tree and wherever its class is named or drawn: undefined for
 * anything shown as the instance it is. That is every instance while `on`,
 * the Roswaal objects preference, is off, and a Roswaal object whose class
 * this Roswaal does not know, which stays the Folder it is.
 */
export function roswaalShownAt(
	outline: Pick<PlaceOutline, "roswaal">,
	index: number,
	on: boolean,
): string | undefined {
	return roswaalShown(outline.roswaal?.[index], on);
}

/** `roswaalShownAt`, for a mark already read from the outline: Properties' own instance. */
export function roswaalShown(mark: string | undefined, on: boolean): string | undefined {
	return on && mark !== undefined && Object.hasOwn(ROSWAAL_CLASSES, mark) ? mark : undefined;
}

/**
 * What Add Instance… offers a Roswaal class under: the classes of instances,
 * and the Roswaal classes of Roswaal objects (`roswaalHolder`). Only
 * where it is offered: once made it is a Folder, moved anywhere as one, and
 * shown by its class wherever it is. Read here alone, so that a class saying
 * so under another name is one line's change.
 */
function offeredUnder(known: RoswaalClass): readonly string[] {
	return known.offeredUnder;
}

/**
 * The Roswaal classes this Roswaal knows that are added under a `parent`:
 * an instance's class, or the Roswaal class of a Roswaal object. Lighting's
 * is SSREffect, and an SSREffect's is SSRMaterialProperties.
 */
export function roswaalClassesFor(parent: string): RoswaalClass[] {
	return Object.values(ROSWAAL_CLASSES).filter((known) => offeredUnder(known).includes(parent));
}

/**
 * A new Roswaal object of `className` under a `holder`, as an `add` makes it:
 * a Folder named for its class, tagged, its class named in an attribute, and
 * its class's Explorer icon. Its settings are left out, and read as their
 * defaults. `holder` is what it is added in, as `roswaalHolder` names it. In
 * words why not, for a class this Roswaal does not know or a holder it is
 * not added under.
 */
export function newRoswaalObject(
	className: string,
	holder: string,
): { className: "Folder"; name: string; values: Map<string, Prop> } | string {
	const known = Object.hasOwn(ROSWAAL_CLASSES, className) ? ROSWAAL_CLASSES[className] : null;
	if (!known) return `This Roswaal has no ${className || "class of that name"} to add.`;
	if (!offeredUnder(known).includes(holder))
		return `${known.name} is added in ${offeredUnder(known).join(" or ")}, not ${holder}.`;
	const named = { name: ROSWAAL_CLASS_ATTRIBUTE, type: 0x02, value: defaultAttribute(0x02) };
	// Every setting written, its default too: a script's GetAttribute and
	// Studio's Attributes see the whole of it from the start, not nil for a
	// setting left as it was (the author, 18 Dec 2026).
	const settings = defaultSettings(known);
	return {
		className: "Folder",
		name: known.name,
		values: new Map<string, Prop>([
			["Tags", { type: "SharedString", value: encodeTags([ROSWAAL_TAG]) }],
			[
				"AttributesSerialize",
				{
					type: "String",
					value: encodeAttributes([
						{ ...named, value: attributeValue(named, known.name) },
						...settings,
					]),
				},
			],
			[
				"ExplorerIconContent",
				{ type: "Content", value: { source: 1, uri: explorerIconOf(known) } },
			],
		]),
	};
}

/** `setting` as the attribute that holds `value`. */
function settingEntry(setting: RoswaalSetting, value: RoswaalValue): AttributeEntry {
	const write = settingWrite(setting, value);
	const type = NEW_ATTRIBUTE_TYPES[write.set];
	const blank = { name: write.name, type, value: defaultAttribute(type) };
	return { ...blank, value: attributeValue(blank, write.value) };
}

/** Each of `known`'s settings as the attribute that holds its default. */
function defaultSettings(known: RoswaalClass): AttributeEntry[] {
	return known.settings.map((setting) => settingEntry(setting, setting.default));
}

/**
 * `entries`, the attributes `inst` is given, with each setting of the
 * Roswaal class they name that none holds added at its default: a Roswaal
 * object made before every setting was written (canary.409) is made whole
 * the first time one of its attributes is written, in that one step. The
 * values read are the same, a missing setting reading as its default, so
 * nothing it does changes. A setting still written as it was before a
 * rename (`RoswaalWas`) is written as it now is, with what it read as, and
 * an attribute under a name it had before is taken out. A Folder that is
 * no Roswaal object, or one of a class unknown here, keeps `entries` as
 * they are.
 */
export function withEverySetting(inst: RbxInstance, entries: AttributeEntry[]): AttributeEntry[] {
	if (!isRoswaalObject(inst)) return entries;
	const named = entries.find((e) => e.name === ROSWAAL_CLASS_ATTRIBUTE);
	const edit = named ? attributeEdit(named) : undefined;
	const className = edit?.kind === "string" ? String(edit.value) : "";
	if (!Object.hasOwn(ROSWAAL_CLASSES, className)) return entries;
	const known = ROSWAAL_CLASSES[className];
	const held = new Map<string, unknown>();
	for (const e of entries) held.set(e.name, attributeEdit(e)?.value);
	// What was written as it was before: the names to take out, and each
	// such setting as it now is.
	const gone = new Set<string>();
	const now = new Map<string, AttributeEntry>();
	for (const setting of known.settings) {
		if (setting.kind !== "enum" || !setting.was) continue;
		const read = settingHeld(setting, held);
		if (read !== held.get(setting.name))
			now.set(setting.name, settingEntry(setting, roswaalValue(setting, read)));
		for (const was of setting.was)
			if (was.name !== setting.name && held.has(was.name)) gone.add(was.name);
	}
	const kept = entries.filter((e) => !gone.has(e.name)).map((e) => now.get(e.name) ?? e);
	const names = new Set(kept.map((e) => e.name));
	const added = [...now.values()].filter((e) => !names.has(e.name));
	for (const e of added) names.add(e.name);
	const missing = defaultSettings(known).filter((e) => !names.has(e.name));
	return missing.length === 0 && gone.size === 0 && now.size === 0
		? entries
		: [...kept, ...added, ...missing];
}

/**
 * What writes `value` as `setting`, as `POST /place/attribute` takes it: the
 * attribute's name, the type it is left as, and the value. A number is held
 * to the setting's range, materials are written as the one string, a
 * material or an enum's item as its name, and a colour as a Color3.
 */
export function settingWrite(
	setting: RoswaalSetting,
	value: RoswaalValue,
): {
	name: string;
	set: "boolean" | "number" | "string" | "Color3";
	value: boolean | number | string | number[];
} {
	const { name } = setting;
	if (setting.kind === "bool") return { name, set: "boolean", value: value === true };
	if (setting.kind === "number") {
		const n = typeof value === "number" && Number.isFinite(value) ? value : setting.default;
		return { name, set: "number", value: Math.min(setting.max, Math.max(setting.min, n)) };
	}
	if (setting.kind === "material" || setting.kind === "enum")
		return { name, set: "string", value: roswaalValue(setting, value) as string };
	if (setting.kind === "color")
		return { name, set: "Color3", value: [...(roswaalValue(setting, value) as number[])] };
	const weights =
		typeof value === "object" && !Array.isArray(value)
			? (value as Readonly<Record<string, number>>)
			: setting.default;
	return { name, set: "string", value: writeMaterialWeights(weights) };
}

/** One setting as Properties shows it. */
export interface RoswaalField {
	setting: RoswaalSetting;
	/** What the attribute holds, read as the setting; the default where it holds nothing of its kind. */
	value: RoswaalValue;
	/** The Folder has an attribute of this name: without one, the value shown is the default. */
	stored: boolean;
}

/** A Roswaal object as Properties shows it: its class, and each setting of a class this Roswaal knows. */
export interface RoswaalSection {
	/** The `RoswaalClass` attribute as written; empty where there is none. */
	className: string;
	/** The class, where this Roswaal knows it; null leaves the Folder shown as it is, with a note. */
	known: RoswaalClass | null;
	fields: RoswaalField[];
	/** Another of its kind drawn or used in its place, as the host found it (`drawnInstead`). */
	drawnInstead?: string[];
	/** The effect it needs drawn, as the host found it, or null for none (`drawnEffect`). */
	drawnEffect?: PlaceInstanceInfo["drawnEffect"];
	/** For a CloudEffect or a CloudLayer, the place's Clouds, as the host found them (`clouds`). */
	clouds?: PlaceInstanceInfo["clouds"];
	/** For a CloudLayer, where it is among those its CloudEffect draws (`cloudLayer`). */
	cloudLayer?: PlaceInstanceInfo["cloudLayer"];
	/** For a style in a CloudEffect or a CloudLayer, whether that is drawn (`hostDrawn`). */
	hostDrawn?: PlaceInstanceInfo["hostDrawn"];
	/** For a WaterEffect, the place's water, as the host found it (`water`). */
	water?: PlaceInstanceInfo["water"];
}

/**
 * What Properties shows of an instance as a Roswaal object, from the rows
 * the host answered for it; null for any other instance. Read as
 * `roswaalObject` reads the place: a tagged Folder, each setting its
 * attribute's value where that is of its kind.
 */
export function roswaalSection(
	info: Pick<
		PlaceInstanceInfo,
		| "className"
		| "properties"
		| "drawnInstead"
		| "drawnEffect"
		| "clouds"
		| "cloudLayer"
		| "hostDrawn"
		| "water"
	>,
): RoswaalSection | null {
	if (info.className !== "Folder") return null;
	if (!info.properties.some((p) => p.category === "Tags" && p.name === ROSWAAL_TAG)) return null;
	const held = new Map<string, unknown>();
	for (const p of info.properties) {
		const edit = p.category === "Attributes" && p.edit?.attribute ? p.edit : undefined;
		if (
			edit &&
			(edit.kind === "bool" ||
				edit.kind === "number" ||
				edit.kind === "int" ||
				edit.kind === "string" ||
				edit.kind === "color")
		)
			held.set(edit.stored, edit.value);
	}
	const named = held.get(ROSWAAL_CLASS_ATTRIBUTE);
	const className = typeof named === "string" ? named : "";
	const known = Object.hasOwn(ROSWAAL_CLASSES, className) ? ROSWAAL_CLASSES[className] : null;
	return {
		className,
		known,
		fields: (known?.settings ?? []).map((setting) => ({
			setting,
			// As it is read, a name or an item it had before with it.
			value: roswaalValue(setting, settingHeld(setting, held)),
			stored: held.has(setting.name),
		})),
		...(info.drawnInstead ? { drawnInstead: info.drawnInstead } : {}),
		...(info.drawnEffect !== undefined ? { drawnEffect: info.drawnEffect } : {}),
		...(info.clouds ? { clouds: info.clouds } : {}),
		...(info.cloudLayer !== undefined ? { cloudLayer: info.cloudLayer } : {}),
		...(info.hostDrawn !== undefined ? { hostDrawn: info.hostDrawn } : {}),
		...(info.water ? { water: info.water } : {}),
	};
}

/** A setting's name as its row shows it, with what a number counts: `MaxDistance (studs)`. */
export function settingLabel(setting: RoswaalSetting): string {
	return setting.kind === "number" && setting.unit
		? `${setting.name} (${setting.unit})`
		: setting.name;
}

// ---------------------------------------------------------------------------
// Headings, settings that do nothing, and values at their defaults
// ---------------------------------------------------------------------------

/** Settings Properties lists under one heading; `category` null for a class listed flat. */
export interface SettingGroup {
	category: string | null;
	settings: RoswaalSetting[];
}

/**
 * A class's settings as Properties lists them: under its headings, in their
 * order (`categories`), or flat in the class's own order. A setting no
 * heading names is listed after them, under none, so it is never lost.
 */
export function settingGroups(known: RoswaalClass): SettingGroup[] {
	if (!known.categories?.length) return [{ category: null, settings: [...known.settings] }];
	const byName = new Map(known.settings.map((setting) => [setting.name, setting]));
	const listed = new Set<string>();
	const groups: SettingGroup[] = known.categories.map((category) => ({
		category: category.name,
		settings: category.settings.flatMap((name) => {
			const setting = byName.get(name);
			if (!setting || listed.has(name)) return [];
			listed.add(name);
			return [setting];
		}),
	}));
	const rest = known.settings.filter((setting) => !listed.has(setting.name));
	return rest.length > 0 ? [...groups, { category: null, settings: rest }] : groups;
}

/** Whether `value`, the other setting's, meets `condition`. */
export function conditionHolds(
	condition: RoswaalCondition,
	value: RoswaalValue | undefined,
): boolean {
	if ("is" in condition) return typeof value === "string" && condition.is.includes(value);
	if ("isNot" in condition) return typeof value === "string" && !condition.isNot.includes(value);
	if ("above" in condition) return typeof value === "number" && value > condition.above;
	if ("below" in condition) return typeof value === "number" && value < condition.below;
	return value === condition.on;
}

/** A condition in words, as Properties and the docs page say it: `Palette is Duotone`. */
export function conditionText(condition: RoswaalCondition): string {
	const { setting } = condition;
	if ("is" in condition) return `${setting} is ${condition.is.join(" or ")}`;
	if ("isNot" in condition) return `${setting} is not ${condition.isNot.join(" or ")}`;
	if ("above" in condition) return `${setting} is above ${condition.above}`;
	if ("below" in condition) return `${setting} is below ${condition.below}`;
	return `${setting} is ${condition.on ? "on" : "off"}`;
}

/** Conditions said as one sentence: `Used when Palette is Duotone.` */
export function usedWhenText(conditions: readonly RoswaalCondition[]): string {
	return `Used when ${conditions.map(conditionText).join(" and ")}.`;
}

/**
 * Whether `setting` does something in what holds its object (`holder`, as
 * `roswaalHolder` names it): one that is a part's alone, or the clouds'
 * (`appliesTo`), does nothing in the other. True where the holder is
 * neither, or is not known: nothing is known against it.
 */
export function appliesInHolder(setting: RoswaalSetting, holder: string | undefined): boolean {
	if (!setting.appliesTo || holder === undefined) return true;
	const kind = CLOUD_STYLE_HOSTS.includes(holder)
		? "clouds"
		: STYLE_HOSTS.includes(holder)
			? "parts"
			: null;
	return kind === null || kind === setting.appliesTo;
}

/** `appliesTo` in words, as Properties and the docs page say it. */
export function usedOnText(on: "parts" | "clouds"): string {
	return on === "parts" ? "Used on parts, not clouds." : "Used on clouds, not parts.";
}

/**
 * The settings of an object of `known` that the materials' objects inside
 * it, or the styles of the parts it draws, may hold for themselves, by
 * name: a SketchbookMaterialProperties' HatchStyle stands for the effect's
 * on its material, and a SketchbookStyle's on its parts. `childClasses` are
 * the Roswaal classes of the object's children, and of the styles in the
 * place.
 */
export function standInsFor(known: RoswaalClass, childClasses: readonly string[]): Set<string> {
	const names = new Set<string>();
	for (const name of new Set(childClasses)) {
		const child = Object.hasOwn(ROSWAAL_CLASSES, name) ? ROSWAAL_CLASSES[name] : null;
		if (child?.appliesUnder !== known.name && child?.needsEffect !== known.name) continue;
		// A layer is drawn beside its parent's own, never in place of its settings.
		if (child.layer) continue;
		for (const setting of child.settings) names.add(setting.name);
	}
	return names;
}

/**
 * The conditions of `setting` (`appliesWhen`) that `values`, the object's
 * settings as read, do not meet: empty where it does something. A condition
 * on a setting a material's object inside may hold for itself (`standIns`)
 * is taken as met, as that material may be drawn by its own.
 */
export function unmetConditions(
	setting: RoswaalSetting,
	values: Readonly<Record<string, RoswaalValue>>,
	standIns: ReadonlySet<string> = new Set(),
): RoswaalCondition[] {
	return (setting.appliesWhen ?? []).filter(
		(condition) =>
			!standIns.has(condition.setting) && !conditionHolds(condition, values[condition.setting]),
	);
}

/**
 * Whether two values of `setting` are the same once read as it reads them:
 * a number to the thousandth Properties shows, a colour's three parts,
 * materials' weights whatever their order.
 */
export function sameSettingValue(setting: RoswaalSetting, a: unknown, b: unknown): boolean {
	// Materials as read are weights by name; as held, the one string.
	const read = (v: unknown) =>
		setting.kind === "materials" && typeof v === "object" && v !== null && !Array.isArray(v)
			? v
			: roswaalValue(setting, v);
	const x = read(a);
	const y = read(b);
	if (typeof x === "number" && typeof y === "number") return Math.abs(x - y) < 5e-4;
	if (Array.isArray(x) && Array.isArray(y))
		return x.length === y.length && x.every((v, i) => v === y[i]);
	if (typeof x === "object" && typeof y === "object") {
		const xs = Object.entries(x as Record<string, number>);
		const ys = y as Record<string, number>;
		return (
			xs.length === Object.keys(ys).length &&
			xs.every(([name, w]) => Object.hasOwn(ys, name) && Math.abs(w - ys[name]) < 5e-4)
		);
	}
	return x === y;
}

/** Whether `value` is `setting`'s default, as `sameSettingValue` compares. */
export function atDefault(setting: RoswaalSetting, value: unknown): boolean {
	return sameSettingValue(setting, value, setting.default);
}

// ---------------------------------------------------------------------------
// Materials: a row for each material and its weight
// ---------------------------------------------------------------------------

/** One row of a materials setting. */
export interface MaterialRow {
	material: string;
	weight: number;
}

/**
 * Enum.Material's items by name, as a material setting's list offers them:
 * none deprecated, and `current` among them whatever it is, so the list shows
 * what the place holds. Each has a number, which a list of names picks by:
 * the item's own, or -1 for a name the enum has none for.
 */
export function materialChoices(current: string): { name: string; value: number }[] {
	const items = (ENGINE.enums.Material?.items ?? [])
		.filter((item) => !item.deprecated || item.name === current)
		.map((item) => ({ name: item.name, value: item.value }));
	if (!items.some((item) => item.name === current)) items.push({ name: current, value: -1 });
	return items.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

/**
 * An enum setting's items as its list offers them, in the setting's own
 * order: each picked by its place in it, and written as its name.
 */
export function enumChoices(
	setting: Extract<RoswaalSetting, { kind: "enum" }>,
): { name: string; value: number }[] {
	return setting.items.map((name, value) => ({ name, value }));
}

/** Enum.Material's names, as a materials setting's rows offer them: none deprecated. */
export function materialNames(): string[] {
	return (ENGINE.enums.Material?.items ?? [])
		.filter((item) => !item.deprecated)
		.map((item) => item.name);
}

/** The weights as rows, in the order they are written. */
export function materialRows(weights: Readonly<Record<string, number>>): MaterialRow[] {
	return Object.entries(weights).map(([material, weight]) => ({ material, weight }));
}

/**
 * The weights with a row added: the first of `names` that has none, fully
 * reflective, as a material is added to make it shine. The same weights
 * where every name has a row.
 */
export function withMaterialAdded(
	weights: Readonly<Record<string, number>>,
	names: readonly string[] = materialNames(),
): Record<string, number> {
	const free = names.find((name) => !Object.hasOwn(weights, name));
	return free === undefined ? { ...weights } : { ...weights, [free]: 1 };
}

/** The weights with `material`'s row holding `weight`, within 0 and 1; its place among the rows kept. */
export function withMaterialWeight(
	weights: Readonly<Record<string, number>>,
	material: string,
	weight: number,
): Record<string, number> {
	return { ...weights, [material]: Math.min(1, Math.max(0, weight)) };
}

/**
 * The weights with `from`'s row naming `to` instead, where it stood and with
 * its weight. The same weights where `to` has a row already: two rows for one
 * material would be written as one.
 */
export function withMaterialNamed(
	weights: Readonly<Record<string, number>>,
	from: string,
	to: string,
): Record<string, number> {
	if (from === to || Object.hasOwn(weights, to)) return { ...weights };
	return Object.fromEntries(
		Object.entries(weights).map(([name, weight]) => [name === from ? to : name, weight]),
	);
}

/** The weights without `material`'s row. */
export function withoutMaterial(
	weights: Readonly<Record<string, number>>,
	material: string,
): Record<string, number> {
	return Object.fromEntries(Object.entries(weights).filter(([name]) => name !== material));
}
