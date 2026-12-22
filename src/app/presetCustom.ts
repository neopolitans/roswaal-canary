/**
 * The preset row's Custom: a Roswaal object's own settings, kept in this
 * browser when a preset or Defaults replaces them, so Custom can put them
 * back.
 *
 * Kept per project (`api.projectRoot()`, as Explorer's added services and the
 * place's undo history are) and per object: its Roswaal class and its path
 * of names in the place. A rename or a move is another object to this store:
 * Custom has nothing kept for it until a preset replaces its settings again,
 * and what was kept under the old path ages out. Siblings of one name and
 * class share what is kept.
 *
 * Only the settings away from their defaults are kept, and none a preset
 * leaves alone (`PRESET_KEEPS`): Custom is applied as a preset is, every
 * other setting at its default.
 */

import { atDefault } from "../core/rbx/roswaalEdit.js";
import {
	ROSWAAL_CLASSES,
	type RoswaalSetting,
	type RoswaalValue,
} from "../core/rbx/roswaalObjects.js";
import {
	DEFAULTS_PRESET,
	PRESET_KEEPS,
	presetShown,
	type RoswaalPreset,
} from "../core/rbx/sketchbookPresets.js";

export const CUSTOM_KEY = "roswaal.presetCustom";
/** The most objects kept for one project: the latest, the oldest given up. */
export const MOST_OBJECTS = 200;
/** The most projects kept for: the latest, the oldest given up. */
export const MOST_PROJECTS = 12;

/** The select's values for Defaults and Custom: no preset's name starts with a colon. */
export const DEFAULTS_CHOICE = ":defaults";
export const CUSTOM_CHOICE = ":custom";

type Values = Record<string, RoswaalValue>;
type Store = Record<string, Record<string, Values>>;
type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;

function local(): Storage | undefined {
	return typeof localStorage === "undefined" ? undefined : localStorage;
}

/** An object as this store knows it: its Roswaal class and its path of names. */
export function customObjectKey(className: string, path: readonly string[]): string {
	return JSON.stringify([className, ...path]);
}

/** Whether `value` has the shape a setting of `setting`'s kind holds. */
function fits(setting: RoswaalSetting, value: unknown): value is RoswaalValue {
	switch (setting.kind) {
		case "bool":
			return typeof value === "boolean";
		case "number":
			return typeof value === "number" && Number.isFinite(value);
		case "material":
		case "enum":
			return typeof value === "string";
		case "color":
			return (
				Array.isArray(value) &&
				value.length === 3 &&
				value.every((n) => typeof n === "number" && Number.isFinite(n))
			);
		case "materials":
			return (
				typeof value === "object" &&
				value !== null &&
				!Array.isArray(value) &&
				Object.values(value).every((n) => typeof n === "number" && Number.isFinite(n))
			);
	}
}

/** `values` as kept: the settings of `className` a preset writes, where away from their defaults and of their kind. */
function keptOf(className: string, values: unknown): Values | null {
	if (!values || typeof values !== "object" || Array.isArray(values)) return null;
	const raw = values as Record<string, unknown>;
	const out: Values = {};
	for (const setting of ROSWAAL_CLASSES[className]?.settings ?? []) {
		if (PRESET_KEEPS.includes(setting.name) || !Object.hasOwn(raw, setting.name)) continue;
		const value = raw[setting.name];
		if (fits(setting, value) && !atDefault(setting, value)) out[setting.name] = value;
	}
	return Object.keys(out).length > 0 ? out : null;
}

function readStore(storage: Storage | undefined): Store {
	try {
		const raw = JSON.parse(storage?.getItem(CUSTOM_KEY) ?? "{}") as unknown;
		if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
		const out: Store = {};
		for (const [project, objects] of Object.entries(raw))
			if (objects && typeof objects === "object" && !Array.isArray(objects))
				out[project] = objects as Record<string, Values>;
		return out;
	} catch {
		return {};
	}
}

/** The settings kept for an object of `className` in `project`, or null for none. */
export function keptCustom(
	project: string,
	object: string,
	className: string,
	storage: Storage | undefined = local(),
): Values | null {
	const objects = readStore(storage)[project];
	return objects && Object.hasOwn(objects, object) ? keptOf(className, objects[object]) : null;
}

let version = 0;
const listeners = new Set<() => void>();

/** Called whenever something is kept: for `useSyncExternalStore`, with `keptVersion`. */
export function onKeptCustom(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

export function keptVersion(): number {
	return version;
}

/**
 * Keeps `values`, an object's settings as read, as its Custom in `project`:
 * the latest object of the project's, and the project the latest. Nothing is
 * kept where they are all at their defaults.
 */
export function keepCustom(
	project: string,
	object: string,
	className: string,
	values: Readonly<Record<string, RoswaalValue>>,
	storage: Storage | undefined = local(),
): void {
	const kept = keptOf(className, values);
	if (!kept || !storage) return;
	const { [project]: was = {}, ...others } = readStore(storage);
	const { [object]: _, ...rest } = was;
	const objects = Object.fromEntries([
		...Object.entries(rest).slice(-(MOST_OBJECTS - 1)),
		[object, kept],
	]);
	const projects = Object.entries(others).slice(-(MOST_PROJECTS - 1));
	try {
		storage.setItem(
			CUSTOM_KEY,
			JSON.stringify({ ...Object.fromEntries(projects), [project]: objects }),
		);
	} catch {
		// No room, or no storage: Custom has nothing kept, and says so.
		return;
	}
	version++;
	for (const listener of listeners) listener();
}

/** Custom as a preset: the kept settings, every other at its default. */
export function customPreset(kept: Readonly<Record<string, RoswaalValue>>): RoswaalPreset {
	return { name: "Custom", description: "This object's own settings.", values: kept };
}

/**
 * What choosing `choice` in the preset row does, for an object of
 * `className` whose settings are `values`: the preset applied, and the
 * settings to keep first, where they are the object's own (match no
 * preset) and something replaces them. Null where there is nothing to do:
 * Custom with nothing kept, or a name no preset has.
 */
export function presetChoice(
	choice: string,
	className: string,
	presets: readonly RoswaalPreset[],
	values: Readonly<Record<string, RoswaalValue>>,
	kept: Readonly<Record<string, RoswaalValue>> | null,
): { apply: RoswaalPreset; keep: Readonly<Record<string, RoswaalValue>> | null } | null {
	const own = presetShown(className, values) === null;
	if (choice === CUSTOM_CHOICE)
		return own || !kept ? null : { apply: customPreset(kept), keep: null };
	const apply =
		choice === DEFAULTS_CHOICE ? DEFAULTS_PRESET : presets.find((p) => p.name === choice);
	return apply ? { apply, keep: own ? values : null } : null;
}
