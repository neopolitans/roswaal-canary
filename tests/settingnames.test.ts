/**
 * Settings are named in more places than Settings: the Profiler's Device
 * rows, the docs' settings page, and every "Settings › Page › Name" in the
 * docs. Each name must be one Settings has, so a renamed setting is caught
 * where the old name is left behind.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { buildSite } from "../src/core/docs/site.js";
import { createRegistry } from "../src/core/nodes/index.js";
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
	const site = buildSite(createRegistry(), new Set());
	// Release notes keep the names their version had.
	const text = JSON.stringify(
		site.sections.flatMap((s) => s.pages).filter((page) => !page.slug.startsWith("release-notes")),
	);

	it("describe every Graphics and Place Editor setting by its title", () => {
		const page = readFileSync(
			new URL("../src/core/docs/pages/settings.ts", import.meta.url),
			"utf8",
		);
		for (const decl of declared) expect(page, decl.key).toContain(`"${decl.title}"`);
	});

	it("name only settings that Settings has", () => {
		const panel = ["SettingsPanel.tsx", "settingsList.ts", "MenuRowSetting.tsx"]
			.map((file) => readFileSync(new URL(`../src/app/${file}`, import.meta.url), "utf8"))
			.join("\n");
		const names = [
			...declared.map((decl) => decl.title),
			...[...panel.matchAll(/(?:label|title)[=:] ?"([^"]+)"/g)].map((m) => m[1]),
			"Touch controls",
		];
		const pages =
			"Compiling|Node packs|Canvas|Nodes|Workspace|Editing places|Experimental|Graphics|Docs";
		const said = [
			...text.matchAll(new RegExp(`Settings [›→] (?:${pages}) [›→] ([^"]{1,60})`, "g")),
		];
		expect(said.length).toBeGreaterThan(10);
		for (const [whole, rest] of said)
			expect(
				names.some((name) => rest.startsWith(name)),
				whole,
			).toBe(true);
	});
});
