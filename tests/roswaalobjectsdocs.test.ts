/**
 * The documentation's page for Roswaal objects (docs/pages/roswaalObjects.ts):
 * its tables are the editor's own, a row for every setting of every class
 * and for every preset, so the page cannot fall behind them; and what it
 * says of the Place Editor is what the Place Editor holds.
 */

import { isDeepStrictEqual } from "node:util";

import { describe, expect, it } from "vitest";

import { renderPage } from "../src/core/docs/html.js";
import {
	DOCS_EFFECTS_FROM_LEVEL,
	DOCS_SKETCHBOOK_IGNORE_TAG,
	presetsTable,
	settingsTable,
} from "../src/core/docs/pages/roswaalObjects.js";
import { type Block, buildSite, findPage } from "../src/core/docs/site.js";
import { BUILTIN_NODES, createRegistry } from "../src/core/nodes/index.js";
import { settingGroups, usedWhenText } from "../src/core/rbx/roswaalEdit.js";
import { ROSWAAL_CLASSES } from "../src/core/rbx/roswaalObjects.js";
import { SKETCHBOOK_PRESETS } from "../src/core/rbx/sketchbookPresets.js";
import { SKETCHBOOK_FROM_LEVEL } from "../src/extensions/placeEditor/app/viewport/sketchbook.js";
import { SSR_FROM_LEVEL } from "../src/extensions/placeEditor/app/viewport/ssr.js";
import { SKETCHBOOK_IGNORE_TAG } from "../src/extensions/placeEditor/core/scene.js";

const site = buildSite(createRegistry(), new Set(BUILTIN_NODES.map((d) => d.id)));
const page = findPage(site, "roswaal-objects")!;
type Table = Extract<Block, { t: "table" }>;
const tables = page.blocks.filter((block): block is Table => block.t === "table");

describe("the Roswaal objects page", () => {
	it("is a page For Roblox, beside Editing a place, which leads to it", () => {
		const shelf = site.sections.find((section) => section.slug === "guides-roblox")!;
		const slugs = shelf.pages.map((p) => p.slug);
		expect(slugs.indexOf("roswaal-objects")).toBe(slugs.indexOf("editing-a-place") + 1);
		expect(JSON.stringify(findPage(site, "editing-a-place")!.blocks)).toContain(
			"(roswaal-objects)",
		);
		expect(renderPage(site, page, { version: "test" })).toContain("SketchbookEffect");
	});

	it("has a table for each class, or each of its headings, a row for each setting in Properties' order", () => {
		for (const known of Object.values(ROSWAAL_CLASSES)) {
			const shown: string[] = [];
			for (const group of settingGroups(known)) {
				const table = settingsTable(known.name, group.category) as Table;
				expect(tables, `${known.name} ${group.category}`).toContainEqual(table);
				if (group.category !== null)
					expect(
						page.blocks[page.blocks.findIndex((b) => isDeepStrictEqual(b, table)) - 1],
					).toEqual({
						t: "h",
						level: 4,
						text: group.category,
					});
				expect(table.rows.map((row) => row[0])).toEqual(
					group.settings.map((setting) => `**${setting.name}**`),
				);
				for (const [i, setting] of group.settings.entries()) {
					shown.push(setting.name);
					expect(table.rows[i][3].startsWith(setting.description)).toBe(true);
					// When it does anything, said as Properties says it.
					if (setting.appliesWhen)
						expect(table.rows[i][3]).toContain(usedWhenText(setting.appliesWhen));
					if (setting.kind === "enum")
						for (const item of setting.items) expect(table.rows[i][1]).toContain(`\`${item}\``);
					if (setting.kind === "number") {
						expect(table.rows[i][1]).toContain(`${setting.min} to ${setting.max}`);
						expect(table.rows[i][2]).toBe(String(setting.default));
					}
				}
			}
			// Every setting once.
			expect(shown.sort()).toEqual(known.settings.map((setting) => setting.name).sort());
		}
		// Where each is added and drawn: a row a class.
		expect(tables.some((t) => t.rows.length === Object.keys(ROSWAAL_CLASSES).length)).toBe(true);
	});

	it("lists every preset with the settings it names", () => {
		const table = presetsTable("SketchbookEffect", SKETCHBOOK_PRESETS) as Table;
		expect(tables).toContainEqual(table);
		expect(table.rows.map((row) => row[0])).toEqual(
			SKETCHBOOK_PRESETS.map((preset) => `**${preset.name}**`),
		);
		for (const [i, preset] of SKETCHBOOK_PRESETS.entries())
			for (const name of Object.keys(preset.values)) expect(table.rows[i][2]).toContain(name);
	});

	it("says of the Place Editor what the Place Editor holds", () => {
		expect(DOCS_SKETCHBOOK_IGNORE_TAG).toBe(SKETCHBOOK_IGNORE_TAG);
		expect(DOCS_EFFECTS_FROM_LEVEL).toBe(SKETCHBOOK_FROM_LEVEL);
		expect(DOCS_EFFECTS_FROM_LEVEL).toBe(SSR_FROM_LEVEL);
		const text = JSON.stringify(page.blocks);
		expect(text).toContain(`\`${SKETCHBOOK_IGNORE_TAG}\``);
		expect(text).toContain(`Level ${SKETCHBOOK_FROM_LEVEL}`);
	});
});
