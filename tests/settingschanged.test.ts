/**
 * The settings changed lately, which Settings' search offers first: noted by
 * what was changed, the latest first, and never by opening Settings.
 */

import { describe, expect, it } from "vitest";
import { DEFAULTS } from "../src/app/preferences.js";
import {
	changedConfig,
	changedLately,
	changedPrefs,
	noteChanged,
} from "../src/app/settingsChanged.js";
import { settingIds } from "../src/app/settingsList.js";
import { defaultConfig } from "../src/core/schema.js";

const memory = (kept = new Map<string, string>()) => ({
	getItem: (key: string) => kept.get(key) ?? null,
	setItem: (key: string, value: string) => void kept.set(key, value),
	kept,
});

describe("the settings changed lately", () => {
	it("are the latest first, each once, and a few", () => {
		const storage = memory();
		for (const id of ["a", "b", "a", "c", "d", "e", "f", "g"]) noteChanged(id, storage);
		expect(changedLately(storage)).toEqual(["g", "f", "e", "d", "c", "a"]);
	});

	it("are none where nothing is kept, or what is kept is not ours", () => {
		expect(changedLately(memory())).toEqual([]);
		for (const kept of ["{", "7", '{"a":1}', '[1,null,"quality"]'])
			expect(changedLately(memory(new Map([["roswaal.settings.changed", kept]])))).toEqual(
				kept.includes("quality") ? ["quality"] : [],
			);
		expect(changedLately(undefined)).toEqual([]);
	});

	it("hold nobody up where the browser refuses to keep them", () => {
		const refuses = {
			getItem: () => null,
			setItem: () => {
				throw new Error("full");
			},
		};
		expect(() => noteChanged("quality", refuses)).not.toThrow();
	});
});

describe("what a change is of", () => {
	const ids = settingIds();

	it("is the setting itself, and none for the value it had", () => {
		expect(changedPrefs(DEFAULTS, { wireStyle: "rigid" })).toEqual(["wireStyle"]);
		expect(changedPrefs(DEFAULTS, { wireStyle: DEFAULTS.wireStyle })).toEqual([]);
		expect(changedPrefs(DEFAULTS, { nextLayout: false, layoutChosen: true })).toEqual([
			"nextLayout",
		]);
		expect(changedPrefs(DEFAULTS, { foundThemes: ["Workbench"] })).toEqual([]);
		const layout = structuredClone(DEFAULTS.layout);
		layout.panels.variables.floating = true;
		expect(changedPrefs(DEFAULTS, { layout })).toEqual(["variablesFloat"]);
	});

	it("is the one of several kept together that is another", () => {
		const config = defaultConfig();
		expect(changedConfig(config, { target: "lune" })).toEqual(["target"]);
		const named = { ...config, naming: { services: "camelCase" as const } };
		expect(
			changedConfig(named, { naming: { services: "camelCase", constants: "PascalCase" } }),
		).toEqual(["constants"]);
		expect(changedConfig(named, { naming: {} })).toEqual(["services"]);
		expect(changedConfig(config, { export: { compileFirst: false, trim: true } })).toEqual([
			"exportCompile",
			"exportTrim",
		]);
		expect(changedConfig(config, { packageSync: { dev: "ServerStorage.DevPackages" } })).toEqual([
			"packagesDev",
		]);
	});

	it("is always a setting there is", () => {
		const all = {
			shape: "place",
			modify: false,
			format: "rbxl",
			compileFirst: false,
			trim: true,
			sketches: "all",
			sketchNotes: false,
			sketchEdge: true,
		} as const;
		const changed = changedConfig(defaultConfig(), { export: all });
		expect(changed).toHaveLength(Object.keys(all).length);
		for (const id of changed) expect(ids).toContain(id);
	});
});
