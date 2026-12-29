/**
 * The examples that ask for credit: CC BY 4.0, by MayLizbeth and Claude, said
 * the same on the sheet, in the example's own folder and wherever Roswaal says
 * that the rest of it is 0BSD.
 */

import { existsSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// @ts-expect-error -- build tooling, plain JS, no declarations to import.
import { exampleZip } from "../scripts/lib/exampleZips.mjs";
// @ts-expect-error -- build tooling, plain JS, no declarations to import.
import { frontPage } from "../scripts/lib/frontPage.mjs";
import { ExampleSheet } from "../src/app/ExampleSheet.jsx";
import { unzip } from "../src/app/unzip.js";
import { DEMO_PROJECTS, type DemoProject } from "../src/core/demoProjects.js";
import { EXAMPLES_CREDITED } from "../src/core/docs/attributions.js";
import { attributionsPage } from "../src/core/docs/pages/attributions.js";
import { termsPage } from "../src/core/docs/pages/legal.js";
import { blockText } from "../src/core/docs/site.js";
import { keepEntry, projectFromZip } from "../src/web/importZip.js";

const lines = (text: string) => text.replace(/\r\n/g, "\n");
const read = (file: string) => lines(readFileSync(file, "utf8"));
const flat = (text: string) => text.replace(/\s+/g, " ");
const credited = DEMO_PROJECTS.filter((one) => one.credit !== undefined);
const URL_BY = "https://creativecommons.org/licenses/by/4.0/";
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

it("is these four, and no other example has a licence of its own", () => {
	expect(credited.map((one) => one.name).sort()).toEqual([
		"Aemoria",
		"Aemoria (Low Detail)",
		"Cliffside Haven Sketches",
		"Quiet Shrine",
	]);
	for (const { dir, credit } of DEMO_PROJECTS)
		expect(existsSync(`examples/${dir}/LICENSE.txt`), dir).toBe(credit !== undefined);
});

describe.each(credited)("$name", (demo) => {
	const line = `"${demo.name}" by MayLizbeth and Claude, made with Roswaal`;

	it("has its credit on its sheet, the licence a link", () => {
		const html = sheet(demo);
		expect(html).toContain("By MayLizbeth and Claude ·");
		expect(html).toMatch(new RegExp(`<a href="${URL_BY}"[^>]*>CC BY 4.0</a>`));
	});

	it("has the line to copy in its README, which claims no other licence for it", () => {
		const readme = read(`examples/${demo.dir}/README.md`);
		expect(readme).toContain(`> ${line}, [CC BY 4.0](${URL_BY})`);
		expect(readme).not.toMatch(/free to use under/);
	});

	it("carries the licence whole, as Creative Commons publishes it, into a copy", async () => {
		const licence = read(`examples/${demo.dir}/LICENSE.txt`);
		expect(licence.startsWith(line)).toBe(true);
		expect(licence).toContain(URL_BY);
		expect(licence.endsWith(read("notices/upstream/creator-docs.txt"))).toBe(true);
		const zip: Uint8Array = await exampleZip(demo.dir);
		const project = projectFromZip(
			`${demo.dir}.zip`,
			await unzip(zip.slice().buffer as ArrayBuffer, keepEntry),
		);
		expect(lines(project.files["LICENSE.txt"] ?? "")).toBe(licence);
	});
});

it("says nothing of the kind on another example's sheet", () => {
	for (const demo of DEMO_PROJECTS.filter((one) => one.credit === undefined))
		expect(sheet(demo)).not.toContain("example-credit");
});

it("is said wherever the rest is said to be 0BSD", () => {
	const page = (blocks: Parameters<typeof blockText>[0][]) => blocks.map(blockText).join("\n");
	for (const { name } of credited) {
		expect(EXAMPLES_CREDITED).toContain(name);
		for (const file of ["README.md", "ATTRIBUTIONS.md"])
			expect(flat(read(file)), file).toContain(flat(EXAMPLES_CREDITED));
	}
	for (const said of [
		"Four of its examples ask for credit",
		"Aemoria herself wherever she stands",
	]) {
		expect(page(attributionsPage().blocks)).toContain(said);
		expect(page(termsPage().blocks)).toContain(said);
	}
});

describe("Aemoria on the front page", () => {
	it("has the licence beside her shape", () => {
		const licence = read("site/front/LICENSE.txt");
		expect(licence.startsWith('"Aemoria" by MayLizbeth and Claude')).toBe(true);
		expect(licence).toContain("data-goddess.js");
		expect(licence.endsWith(read("notices/upstream/creator-docs.txt"))).toBe(true);
	});

	it("has her credit in the small print, the licence a link", () => {
		expect(frontPage("1.1.0")).toContain(
			`Aemoria is by MayLizbeth and Claude, under <a href="${URL_BY}" rel="noreferrer noopener">CC BY 4.0</a>.`,
		);
	});
});
