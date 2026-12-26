/**
 * The Controls page, against the code that actually binds the controls.
 *
 * A page listing keystrokes is the kind of document that is true on the day it
 * is written and quietly wrong a month later — a shortcut gets added in
 * `App.tsx` and nobody thinks of the docs, and now the one place a reader can
 * look is the one place that does not know. The canvas has no menu bar, so an
 * undocumented gesture is an unreachable one.
 *
 * So this presses every key at the map the handler asks, and asserts the page
 * covers what it binds. The touch bar is a source scan, which is not how the
 * rest of the suite works, and earns that by testing the only thing that can
 * go wrong there: drift.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";
import { asFor } from "../src/app/actions/ask.js";
import { graphKey } from "../src/app/graphPresses.js";
import {
	type Block,
	blockStrings,
	blockText,
	buildSite,
	findPage,
	parseInline,
} from "../src/core/docs/site.js";
import { BUILTIN_NODES, createRegistry } from "../src/core/nodes/index.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const site = buildSite(createRegistry(), new Set(BUILTIN_NODES.map((d) => d.id)));
const page = findPage(site, "controls");

/** Every key the graph's key map answers, as it would be written on the page: `graphPresses.ts`, which the handler asks. */
function boundKeys(): string[] {
	const letters = [..."abcdefghijklmnopqrstuvwxyz", "Delete", "Backspace", "Enter", "Home"];
	const held = [false, true].flatMap((ctrlKey) =>
		[false, true].map((shiftKey) => ({ ctrlKey, shiftKey, altKey: false, metaKey: false })),
	);
	return letters
		.filter((key) => held.some((mods) => graphKey({ key, ...mods }) !== null))
		.map((key) => (key.length === 1 ? key.toUpperCase() : key));
}

/**
 * Every block on the page, with the ones inside a tab brought up beside the
 * rest. The keyboard table sits in the Desktop tab, and a test reading only
 * the top level would find no keys at all.
 */
function allBlocks(): Block[] {
	const out: Block[] = [];
	const walk = (blocks: Block[]) => {
		for (const b of blocks) {
			out.push(b);
			if (b.t === "tabs") for (const tab of b.tabs) walk(tab.blocks);
		}
	};
	walk(page?.blocks ?? []);
	return out;
}

/** Every `code span` on the page — which is how a key is written there. */
function codeSpans(): Set<string> {
	return new Set(
		(page?.blocks ?? [])
			.flatMap((block) => blockStrings(block))
			.filter((one) => one.slot === "inline")
			.flatMap((one) => parseInline(one.text))
			.filter((run) => run.t === "code")
			.map((run) => run.text),
	);
}

describe("the Controls page", () => {
	it("is in the site", () => {
		expect(page).toBeDefined();
		expect(page!.title).toBe("Controls");
	});

	it("sits under Getting started, where somebody looks first", () => {
		const section = site.sections.find((s) => s.pages.some((p) => p.slug === "controls"));
		expect(section?.title).toBe("Getting started");
	});

	/** The guard the page exists for. Add a shortcut, document it. */
	it("lists every key the editor binds", () => {
		const spans = codeSpans();
		const missing = boundKeys().filter((key) => !spans.has(key));
		expect(missing, "bound in the editor but not on the Controls page").toEqual([]);
	});

	/**
	 * The touch bar's buttons ask as the keys do rather than calling the edits.
	 * Each asks for an action of the graph's, and the handler hears it.
	 */
	it("asks only for what the editor does, from the touch bar", () => {
		const source = readFileSync(path.join(ROOT, "src/app/TouchBar.tsx"), "utf8");
		const bar = source.slice(source.indexOf("function TouchBar("));
		const sent = [...bar.matchAll(/action\("\w+", "\w+", "(\w+)"/g)].map((m) => m[1]);
		expect(sent.length).toBeGreaterThanOrEqual(5);
		const press = { key: "", ctrlKey: false, shiftKey: false, altKey: false, metaKey: false };
		for (const key of sent) expect(graphKey(asFor({ ...press }, { id: `graph.${key}` }))).toBe(key);
	});

	/** And the handler does ask it, rather than reading keys of its own. */
	it("is checked against the map the handler asks", () => {
		const handler = readFileSync(path.join(ROOT, "src/app/useGraphCommands.ts"), "utf8");
		expect(handler).toContain("graphKey(e)");
		expect(handler).not.toMatch(/e\.key\b/);
		const keys = boundKeys();
		expect(keys.length).toBeGreaterThan(8);
		expect(keys).toContain("Delete");
		expect(keys).toContain("Z");
	});

	it("says what the align key does and what it lines up on", () => {
		const text = page!.blocks.map(blockText).join("\n").toLowerCase();
		expect(text).toContain("anchor");
		expect(text).toContain("reroute knot");
	});

	/**
	 * `A` is the align key, and `Ctrl` + `A` is select-all. They are two rows
	 * that differ by a modifier, which is exactly the pair a reader misreads,
	 * so both have to be there.
	 */
	it("distinguishes align from select all", () => {
		const rows = allBlocks()
			.filter((b): b is { t: "table"; head?: string[]; rows: string[][] } => b.t === "table")
			.flatMap((b) => b.rows);
		expect(rows.some((r) => r[0] === "`A`")).toBe(true);
		expect(rows.some((r) => r[0] === "`Ctrl` + `A`")).toBe(true);
	});

	it("covers the mouse as well as the keyboard", () => {
		const headings = page!.blocks
			.filter((b) => b.t === "h")
			.map((b) => (b as { text: string }).text);
		expect(headings).toContain("Keys and gestures");
		expect(headings).toContain("The canvas");
		expect(headings).toContain("Pins and wires");
	});

	/**
	 * A tab for each way in, so a reader on an iPad finds the gestures without
	 * reading past a keyboard table they cannot use -- and the gesture the
	 * canvas only gives a finger, press and hold for a marquee, is written down.
	 */
	it("has a Desktop tab and a Mobile tab, and the mobile one covers the marquee", () => {
		const tabs = page!.blocks.find((b): b is Extract<Block, { t: "tabs" }> => b.t === "tabs");
		expect(tabs?.tabs.map((t) => t.title)).toEqual(["Desktop", "Mobile (Webapp)"]);
		const mobile = tabs!.tabs[1].blocks.map(blockText).join(" ").toLowerCase();
		expect(mobile).toContain("press and hold");
		expect(mobile).toContain("marquee");
	});
});
