/**
 * Words about keys in the docs, `{{, or `Ctrl` + `S`}}`: a reader with no
 * keyboard is not shown them, and what is left still reads as a sentence.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderPage } from "../src/core/docs/html.js";
import {
	allKeyed,
	blockStrings,
	blockText,
	parseInline,
	rowKeyed,
	stripMarkup,
} from "../src/core/docs/markup.js";
import { allPages, type Block, buildSite, type DocPage } from "../src/core/docs/site.js";
import { createRegistry } from "../src/core/nodes/index.js";

const site = buildSite(createRegistry(), new Set());
/** The guides a phone reads: not a node's page, the notes of a release, or the specification. */
const guides = allPages(site).filter(
	(page) => !page.nodeId && !page.spec && !/release|whats-new|technical/.test(page.slug),
);

const KEY =
	/^(Ctrl|Cmd|Shift|Alt|Option|Esc|Escape|Enter|Tab|Delete|Backspace|Home|End|Space|F\d+|[A-Z0-9/])$/;

/** One sign alone, where it is what is written and no key: a member's name, a path's slash, a number. */
const VALUES = [
	"Vertical is `Y` here",
	"its member name — `E`",
	"Start one with `/`",
	"At `0` the light",
	"**cannot contain** `/`",
	"`4`",
];

/** What a phone shows of a line. */
const onPhone = (text: string) => parseInline(text).filter((run) => !run.keyed);

/** Every line of `blocks` that a phone shows: a computer's tab is not one's. */
function shown(blocks: readonly Block[]): string[] {
	return blocks.flatMap((block) => {
		if (block.t === "tabs")
			return block.tabs
				.filter(
					(tab) => !tab.device || tab.device.includes("phone") || tab.device.includes("tablet"),
				)
				.flatMap((tab) => shown(tab.blocks));
		if (block.t === "table")
			return block.rows.filter((row) => !rowKeyed(row)).flatMap((row) => row);
		return blockStrings(block)
			.filter((one) => one.slot === "inline")
			.map((one) => one.text);
	});
}

describe("the words about keys", () => {
	it("are runs like any other, marked", () => {
		expect(parseInline("**Save**{{, or `Ctrl` + `S`}}.")).toEqual([
			{ t: "strong", text: "Save" },
			{ t: "text", text: ", or ", keyed: true },
			{ t: "code", text: "Ctrl", keyed: true },
			{ t: "text", text: " + ", keyed: true },
			{ t: "code", text: "S", keyed: true },
			{ t: "text", text: "." },
		]);
		expect(stripMarkup("Pinch{{, or `Ctrl` + scroll}}")).toBe("Pinch, or Ctrl + scroll");
	});

	it("make a whole row or line go where there is nothing else of it", () => {
		expect(allKeyed("{{`Ctrl` + `S`}}")).toBe(true);
		expect(allKeyed("{{`Ctrl` + `S`, or }}**Save**")).toBe(false);
		expect(allKeyed("")).toBe(false);
		expect(rowKeyed(["Take a drag back", "{{`Ctrl` + `Z`}}"])).toBe(true);
	});

	it("are found by the search, and written with no mark of it", () => {
		for (const page of guides)
			expect(page.blocks.map(blockText).join(" ")).not.toMatch(/\{\{|\}\}/);
	});

	it("are all there is of keys on a phone", () => {
		const left = guides.flatMap((page: DocPage) =>
			shown(page.blocks)
				.filter((line) => onPhone(line).some((run) => run.t === "code" && KEY.test(run.text)))
				.filter((line) => !VALUES.some((value) => line.includes(value)))
				.map((line) => `${page.slug}: ${line}`),
		);
		expect(left).toEqual([]);
	});

	it("leave a line that still reads as one", () => {
		const odd: string[] = [];
		for (const page of guides)
			for (const line of shown(page.blocks)) {
				if (!line.includes("{{") || allKeyed(line)) continue;
				const left = onPhone(line)
					.map((run) => (run.t === "code" ? "code" : run.text))
					.join("");
				if (/ {2}|^[\s,.;]|\s[,.;]|,\.|\bor$|\($/.test(left)) odd.push(left);
			}
		expect(odd).toEqual([]);
	});

	it("have a class in the page, which the stylesheet hides on a phone", () => {
		const page = guides.find((one) => one.slug === "controls")!;
		const html = renderPage(site, page, { version: "test" });
		expect(html).toContain('<tr class="docs-keyed">');
		expect(html).toContain('<span class="docs-keyed">');
		expect(html).not.toMatch(/\{\{|\}\}/);
		const css = readFileSync(new URL("../src/app/theme.css", import.meta.url), "utf8");
		expect(css).toMatch(
			/:root\[data-keyboard="none"\]:is\(\[data-docs-device="phone"\], \[data-docs-device="tablet"\]\) \.docs-keyed \{\s*display: none/,
		);
	});
});
