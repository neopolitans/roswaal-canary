/**
 * An example that asks for strong hardware: the warning on its tile, in the
 * app and in the docs' drawing of it, what its sheet says, and when it is
 * asked about again. The one here stands in for any.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { asksAgain, DemandingQuestion, ExampleSheet } from "../src/app/ExampleSheet.jsx";
import { ProjectTile } from "../src/app/ProjectTile.jsx";
import { DEMANDING, DEMO_PROJECTS, type DemoProject } from "../src/core/demoProjects.js";
import { layoutHtml, WALK_WINDOWS } from "../src/core/docs/layouts.js";
import { contrast } from "../src/core/theme.js";

const STAND_IN: DemoProject = {
	dir: "stand-in",
	name: "Stand-in",
	what: "Stands in for a place of very many parts.",
	target: "roblox",
	kind: "place",
	tags: ["Sculpture"],
	graphs: 0,
	place: "place.rbxl",
	demanding: "Very many parts. On other devices the page may close.",
};
const PLAIN: DemoProject = { ...STAND_IN, demanding: undefined };

const tile = (demo: DemoProject) =>
	renderToStaticMarkup(
		createElement(ProjectTile, {
			name: demo.name,
			kind: demo.kind,
			tags: demo.tags,
			demanding: demo.demanding !== undefined,
			onOpen: vi.fn(),
		}),
	);
const sheet = (demo: DemoProject) =>
	renderToStaticMarkup(
		createElement(ExampleSheet, {
			demo,
			busy: false,
			trouble: null,
			onOpen: vi.fn(),
			onClose: vi.fn(),
		}),
	);

describe("the warning on a tile", () => {
	it("has a sign, its words, and a sentence read aloud in their place", () => {
		const html = tile(STAND_IN);
		expect(html).toContain('class="demanding-chip"');
		expect(html).toContain(DEMANDING.sign);
		expect(html).toContain(`<span aria-hidden="true">${DEMANDING.label}</span>`);
		expect(html).toContain(`<span class="visually-hidden">${DEMANDING.spoken}</span>`);
	});

	it("is not a tag, and no other example has it", () => {
		expect(tile(STAND_IN).split("project-tags")[1]).not.toContain(DEMANDING.label);
		expect(tile(PLAIN)).not.toContain("demanding");
	});

	it("reads against its own ground, which is the same in every theme", () => {
		const css = readFileSync(
			path.join(import.meta.dirname, "..", "src", "app", "theme.css"),
			"utf8",
		);
		const rule = /\n\.demanding-chip \{([^}]*)\}/.exec(css)?.[1] ?? "";
		const [ground] = /(?<=background: )#\w{6}/.exec(rule) ?? [];
		const [ink] = /(?<=\tcolor: )#\w{6}/.exec(rule) ?? [];
		expect(contrast(ink ?? "", ground ?? "")).toBeGreaterThan(7);
	});
});

describe("before it opens", () => {
	it("says why on its sheet, beside Cancel and Open", () => {
		const html = sheet(STAND_IN);
		expect(html).toContain(STAND_IN.demanding);
		expect(html).toContain("demanding-chip");
		expect(html).toContain("Cancel");
		expect(sheet(PLAIN)).not.toContain("demanding");
	});

	it("is asked again on a screen that takes touch, and nowhere else", () => {
		const phone = (query: string) => query === "(any-pointer: coarse)";
		expect(asksAgain(STAND_IN, phone)).toBe(true);
		expect(asksAgain(STAND_IN, () => false)).toBe(false);
		expect(asksAgain(PLAIN, phone)).toBe(false);
	});

	it("starts that question on Cancel", () => {
		const html = renderToStaticMarkup(
			createElement(DemandingQuestion, { demo: STAND_IN, onOpen: vi.fn(), onClose: vi.fn() }),
		);
		expect(html).toContain('role="alertdialog"');
		expect(html).toMatch(/<button[^>]*autofocus[^>]*>Cancel/i);
		expect(html).toContain("Open anyway");
	});
});

describe("the docs' drawing of the examples", () => {
	afterEach(() => {
		const at = DEMO_PROJECTS.indexOf(STAND_IN);
		if (at >= 0) DEMO_PROJECTS.splice(at, 1);
	});

	it("draws the warning as the app does", () => {
		const art = { mark: "", paths: {}, viewBox: "0 0 24 24", version: "" };
		const drawn = () => WALK_WINDOWS.map((one) => layoutHtml(one, art)).join("");
		expect(drawn()).not.toContain("demanding-chip");
		DEMO_PROJECTS.push(STAND_IN);
		const chip = /<span class="demanding-chip">.*?<\/span><\/span>/;
		const said = (html: string) =>
			(chip.exec(html)?.[0] ?? "").replace(/><\/path>/, "/>").replace("fillRule", "fill-rule");
		expect(said(drawn())).not.toBe("");
		expect(said(drawn())).toBe(said(tile(STAND_IN)));
	});
});
