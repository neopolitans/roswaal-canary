/**
 * Quiet Shrine, the example that took Cliffside Haven's place: its chip, and
 * that a project made from the old one is as it was.
 */

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ExampleSheet } from "../src/app/ExampleSheet.jsx";
import { EXAMPLE_PICTURES } from "../src/app/examplePictures.js";
import { DEMO_PROJECTS, type DemoProject, detailSaid } from "../src/core/demoProjects.js";

const shrine = DEMO_PROJECTS.find((one) => one.dir === "quiet-shrine") as DemoProject;

describe("what a technical demo is", () => {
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
});

describe("Cliffside Haven, not offered any more", () => {
	it("is not among the examples, and a project started from it keeps its picture", () => {
		expect(DEMO_PROJECTS.map((one) => one.dir)).not.toContain("cliffside-haven");
		expect(EXAMPLE_PICTURES["cliffside-haven"]).toHaveLength(1);
	});
});
