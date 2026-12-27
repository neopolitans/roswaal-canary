/**
 * The settings changed lately in this browser, for Settings' search to offer
 * before anything is typed. Settings alone notes them, and only as one is
 * changed: opening it writes nothing.
 */

import type { RoswaalConfig } from "../core/schema.js";
import type { Preferences } from "./preferences.js";

const KEY = "roswaal.settings.changed";
/** How many are kept: those shown, and one or two more for where one of them is not there. */
const KEPT = 6;

const storage = (): Storage | undefined =>
	typeof localStorage === "undefined" ? undefined : localStorage;

/** The latest first. */
export function changedLately(from: Pick<Storage, "getItem"> | undefined = storage()): string[] {
	try {
		const kept: unknown = JSON.parse(from?.getItem(KEY) ?? "[]");
		return Array.isArray(kept)
			? kept.filter((id): id is string => typeof id === "string").slice(0, KEPT)
			: [];
	} catch {
		// Refused, or not ours: none are known.
		return [];
	}
}

export function noteChanged(
	id: string,
	to: Pick<Storage, "getItem" | "setItem"> | undefined = storage(),
): void {
	try {
		to?.setItem(
			KEY,
			JSON.stringify([id, ...changedLately(to).filter((one) => one !== id)].slice(0, KEPT)),
		);
	} catch {
		// A convenience, and no more: the setting itself is kept elsewhere.
	}
}

const EXPORTS: Readonly<Record<string, string>> = {
	shape: "exportShape",
	compileFirst: "exportCompile",
	modify: "exportScripts",
	trim: "exportTrim",
	sketches: "exportSketches",
	sketchNotes: "exportSketchNotes",
	sketchEdge: "exportSketchEdge",
	format: "exportFormat",
};
const PACKAGES: Readonly<Record<string, string>> = {
	shared: "packagesShared",
	server: "packagesServer",
	dev: "packagesDev",
};

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
/** The fields of `after` that are not as `before` has them, those gone from it too. */
function others(before: object = {}, after: object = {}): string[] {
	const [was, is] = [before as Record<string, unknown>, after as Record<string, unknown>];
	return [...new Set([...Object.keys(was), ...Object.keys(is)])].filter(
		(key) => !same(was[key], is[key]),
	);
}
const patched = (before: object, patch: object): string[] =>
	Object.entries(patch)
		.filter(([key, value]) => !same((before as Record<string, unknown>)[key], value))
		.map(([key]) => key);

/** The settings, by id, that `patch` changes of this browser's. */
export const changedPrefs = (before: Preferences, patch: Partial<Preferences>): string[] =>
	patched(before, patch).flatMap((key) =>
		// The layout is changed here by one setting alone; the other is that one was chosen.
		key === "layout"
			? ["variablesFloat"]
			: key === "layoutChosen" || key === "foundThemes"
				? []
				: key,
	);

/** The settings, by id, that `patch` changes of the project's. */
export const changedConfig = (before: RoswaalConfig, patch: Partial<RoswaalConfig>): string[] =>
	patched(before, patch).flatMap((key) => {
		if (key === "naming") return others(before.naming, patch.naming);
		if (key === "export")
			return others(before.export, patch.export).flatMap((one) => EXPORTS[one] ?? []);
		if (key === "packageSync")
			return others(before.packageSync, patch.packageSync).flatMap((one) => PACKAGES[one] ?? []);
		return key;
	});
