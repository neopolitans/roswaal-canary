/**
 * Quiet Shrine, the example that took Cliffside Haven's place: its chip, and
 * that a project made from the old one is as it was.
 */

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ExampleSheet } from "../src/app/ExampleSheet.jsx";
import { EXAMPLE_PICTURES } from "../src/app/examplePictures.js";
import { ProjectTile } from "../src/app/ProjectTile.jsx";
import { DEMO_PROJECTS, type DemoProject, detailSaid } from "../src/core/demoProjects.js";
import { layoutHtml, WALK_WINDOWS } from "../src/core/docs/layouts.js";

const shrine = DEMO_PROJECTS.find((one) => one.dir === "quiet-shrine") as DemoProject;

describe("what a technical demo is", () => {
	const tile = (detail?: string) =>
		renderToStaticMarkup(
			createElement(ProjectTile, { name: shrine.name, kind: "place", detail, onOpen: vi.fn() }),
		);

	it("is said on its tile in two words, and not on another's", () => {
		expect(tile(shrine.detail)).toContain('<span class="detail-chip">Low detail</span>');
		expect(tile()).not.toContain("detail-chip");
	});

	it("is said whole on its sheet", () => {
		const html = renderToStaticMarkup(
			createElement(ExampleSheet, {
				demo: shrine,
				busy: false,
				trouble: null,
				onOpen: vi.fn(),
				onClose: vi.fn(),
			}),
		);
		expect(html).toContain(detailSaid(shrine.detail ?? ""));
		expect(html).toContain("Low detail technical demo");
	});

	it("is in the docs' drawing of the tile, as in the app", () => {
		const art = { mark: "", paths: {}, viewBox: "0 0 24 24", version: "" };
		const drawn = WALK_WINDOWS.map((one) => layoutHtml(one, art)).join("");
		expect(drawn).toContain('<span class="detail-chip">Low detail</span>');
	});
});

describe("Cliffside Haven, not offered any more", () => {
	it("is not among the examples, and a project started from it keeps its picture", () => {
		expect(DEMO_PROJECTS.map((one) => one.dir)).not.toContain("cliffside-haven");
		expect(EXAMPLE_PICTURES["cliffside-haven"]).toHaveLength(1);
	});
});
