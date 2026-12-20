/**
 * How SketchbookEffect draws a page (docs/technical/sketchbook.ts): the
 * numbers it states are the effect's own, it is in How Roswaal works, and
 * the Roswaal objects page says the same of what stays a plain line.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { buildSite, findPage, GROUPS } from "../src/core/docs/site.js";
import { technicalSections } from "../src/core/docs/technical/index.js";
import { SKETCHBOOK_FIGURES, sketchbookPage } from "../src/core/docs/technical/sketchbook.js";
import { BUILTIN_NODES, createRegistry } from "../src/core/nodes/index.js";
import {
	SKETCHBOOK_BLEED_SIZE,
	SKETCHBOOK_DEFAULTS,
	SKETCHBOOK_FLOATS,
	SKETCHBOOK_PAPER_SIZE,
	SKETCHBOOK_SLOT_FLOATS,
	SKETCHBOOK_SLOTS,
	SKETCHBOOK_SPREAD_ROWS,
	SKETCHBOOK_TRAIL,
} from "../src/extensions/placeEditor/app/viewport/sketchbook.js";
import {
	MESH_SEGMENTS,
	MESH_TRIANGLES,
	STROKES_WGSL,
} from "../src/extensions/placeEditor/app/viewport/sketchStrokes.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const F = SKETCHBOOK_FIGURES;
const text = (blocks: unknown) => JSON.stringify(blocks);

describe("How SketchbookEffect draws a page", () => {
	it("states the effect's own numbers", () => {
		expect(F.slots).toBe(SKETCHBOOK_SLOTS);
		expect(F.slotFloats).toBe(SKETCHBOOK_SLOT_FLOATS);
		expect(F.uniformFloats).toBe(SKETCHBOOK_FLOATS);
		expect(F.textureSize).toBe(SKETCHBOOK_PAPER_SIZE);
		expect(F.textureSize).toBe(SKETCHBOOK_BLEED_SIZE);
		expect(F.lineReach).toBe(SKETCHBOOK_DEFAULTS.lineReach);
		expect(F.trail).toBe(SKETCHBOOK_TRAIL);
		expect(F.spreadRows).toBe(SKETCHBOOK_SPREAD_ROWS);
		expect(F.meshTriangles).toBe(MESH_TRIANGLES);
		expect(F.meshSegments).toBe(MESH_SEGMENTS);
		expect(STROKES_WGSL).toContain(`if (edgePx < ${F.shortestEdgePx}.0) { return culled(); }`);
		const view = readFileSync(
			join(ROOT, "src/extensions/placeEditor/app/viewport/webgpu.ts"),
			"utf8",
		);
		expect(view).toContain(`const STROKE_JOIN_PARTS = ${F.joinParts};`);
	});

	it("is in How Roswaal works, after Roswaal objects in a place file", () => {
		const sections = technicalSections(GROUPS.technical, { registry: createRegistry() });
		const how = sections.find((s) => s.slug === "technical-how")!;
		const slugs = how.pages.map((p) => p.slug);
		expect(slugs.indexOf("technical/sketchbook-effect")).toBe(
			slugs.indexOf("technical/place-file-objects") + 1,
		);
	});

	it("says why it is not drawn as Properties does, in the order the checks are made", () => {
		const table = sketchbookPage().blocks.find(
			(b) => b.t === "table" && b.head?.[0] === "Drawn when",
		) as { rows: string[][] };
		const said = table.rows.map((row) => row[1]);
		expect(said[0]).toBe("Not drawn: Roswaal objects is off in Settings.");
		expect(said).toContain(
			"Not drawn: WebGL2 draws no SketchbookEffect. WebGPU does, from Level 19.",
		);
		expect(said.at(-1)).toBe("Not drawn: Post effects are off in Rendering.");
	});

	it("links every source file it describes", () => {
		const page = text(sketchbookPage().blocks);
		for (const file of [
			"src/extensions/placeEditor/app/viewport/sketchbook.ts",
			"src/extensions/placeEditor/app/viewport/sketchStrokes.ts",
			"src/extensions/placeEditor/app/viewport/webgpu.ts",
			"src/extensions/placeEditor/core/lighting.ts",
			"src/extensions/placeEditor/core/scene.ts",
		])
			expect(page).toContain(file);
	});
});

describe("the Roswaal objects page on plain lines", () => {
	const site = buildSite(createRegistry(), new Set(BUILTIN_NODES.map((d) => d.id)));
	const page = text(findPage(site, "roswaal-objects")!.blocks);

	it("states the same limits as the effect", () => {
		expect(page).toContain(`more than ${F.lineReach} studs`);
		expect(page).toContain(`under ${F.shortestEdgePx} pixels`);
		expect(page).toContain("20,000 triangles or 2,048 edge segments");
		expect(page).toContain("at most a quarter of the edge");
	});
});
