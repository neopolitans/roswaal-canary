/**
 * Settings are named in more places than Settings: the Profiler's Device
 * rows, and the docs' settings page. Each name must be one Settings has, so a
 * renamed setting is caught where the old name is left behind. The paths to
 * them are settingssorting.test.ts's.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { CATEGORIES } from "../src/app/settingsSorting.js";
import {
	benchmarkSettings,
	PROFILE_SETTINGS,
	RECORDED,
	recordedSetting,
} from "../src/extensions/placeEditor/app/benchmark/result.js";
import { PLACE_EDITING, SCENE_VIEW } from "../src/extensions/placeEditor/settings.js";

const declared = [...SCENE_VIEW, ...PLACE_EDITING].flatMap((group) => group.settings);
const keys = new Set(declared.map((decl) => decl.key));

describe("the Profiler's settings", () => {
	it("are all settings Settings has, and ones a run records", () => {
		const recorded = benchmarkSettings({});
		for (const key of PROFILE_SETTINGS) {
			expect(keys.has(key), key).toBe(true);
			expect(recordedSetting(recorded, key), key).toBeDefined();
		}
	});

	it("are read from files saved before a setting was renamed", () => {
		const saved = { "Light object grid": "4", "Sky light reach": "128 studs" };
		expect(recordedSetting(saved, "lightGrid")).toBe("4");
		expect(recordedSetting(saved, "skyReach")).toBe("128 studs");
	});

	it("are recorded by the keys Settings keeps them under", () => {
		for (const [key] of RECORDED)
			expect(keys.has(key === "antialias" ? "antialiasing" : key), key).toBe(true);
	});
});

describe("the docs", () => {
	const page = readFileSync(new URL("../src/core/docs/pages/settings.ts", import.meta.url), "utf8");

	it("describe every one of the 3D view's settings by its title", () => {
		for (const decl of declared) expect(page, decl.key).toContain(`"${decl.title}"`);
	});

	it("have a heading or a row for every category and page", () => {
		for (const { title, pages } of CATEGORIES)
			for (const one of [title, ...pages.map((page) => page.title)]) expect(page).toContain(one);
	});
});
