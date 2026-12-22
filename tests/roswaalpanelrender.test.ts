/**
 * A Roswaal object's settings in Properties, drawn (PlaceBrowser.tsx's
 * RoswaalSettings): SketchbookEffect's headings with the first open, the
 * not-drawn line as the 3D view says, settings dimmed with when they are
 * used, a changed setting marked with its reset, and the preset row showing
 * the preset the values are.
 */

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { setEffectsView } from "../src/app/effectsView.js";
import { type RoswaalPlace, RoswaalSettings } from "../src/app/PlaceBrowser.jsx";
import type { RoswaalSection } from "../src/core/rbx/roswaalEdit.js";
import { ROSWAAL_CLASSES, type RoswaalValue } from "../src/core/rbx/roswaalObjects.js";
import { presetValues, SKETCHBOOK_PRESETS } from "../src/core/rbx/sketchbookPresets.js";

const VIEW = {
	backend: "WebGPU" as const,
	level: 21,
	auto: false,
	skyReflections: true,
	postEffects: true,
	clouds: true,
	fromLevel: {
		SSREffect: 19,
		SketchbookEffect: 19,
		CloudEffect: 1,
		LensEffect: 1,
		WeatherEffect: 1,
		WaterEffect: 1,
	},
};
const TELLER = {};

function section(
	className: string,
	over: Record<string, RoswaalValue> = {},
	flat = false,
): RoswaalSection {
	const own = ROSWAAL_CLASSES[className];
	// Flat: every setting drawn, none under a heading shut.
	const known = flat ? { ...own, categories: undefined } : own;
	return {
		className,
		known,
		fields: known.settings.map((setting) => ({
			setting,
			value: Object.hasOwn(over, setting.name) ? over[setting.name] : setting.default,
			stored: true,
		})),
	};
}

const edits = {
	busy: null,
	refused: null,
	shown: null,
	begin: async () => true,
	commit: async () => {},
	setRoswaal: async () => {},
	applyPreset: async () => {},
	resetRoswaal: async () => {},
};

const place: RoswaalPlace = { within: "Lighting", parent: 0, childClasses: [] };

function draw(className: string, over: Record<string, RoswaalValue> = {}, at = place): string {
	return renderToStaticMarkup(
		createElement(RoswaalSettings, { section: section(className, over), edits, place: at }),
	);
}

/** As `draw`, every setting drawn: none under a heading shut. */
function drawFlat(
	className: string,
	over: Record<string, RoswaalValue> = {},
	at: RoswaalPlace = place,
): string {
	return renderToStaticMarkup(
		createElement(RoswaalSettings, { section: section(className, over, true), edits, place: at }),
	);
}

/** The rows drawn, by their name, with their classes and title. */
function rowOf(html: string, name: string): string {
	const at = html.indexOf(`<span class="place-prop-name">${name}`);
	expect(at, name).toBeGreaterThan(0);
	return html.slice(html.lastIndexOf("<div", at), at);
}

afterEach(() => setEffectsView(TELLER, null));

describe("a SketchbookEffect's settings in Properties", () => {
	it("are under headings, the first open and the rest shut", () => {
		const html = draw("SketchbookEffect");
		for (const category of ROSWAAL_CLASSES.SketchbookEffect.categories!)
			expect(html).toContain(`<span class="roswaal-category-name">${category.name}</span>`);
		expect(html.match(/aria-expanded="true"/g)).toHaveLength(2); // the section and Effect
		expect(html).toContain('<span class="place-prop-name">Intensity');
		expect(html).not.toContain('<span class="place-prop-name">LineWidth');
	});

	it("say nothing of the view with none open, and why it is not drawn with one", () => {
		expect(draw("SketchbookEffect")).not.toContain("roswaal-not-drawn");
		setEffectsView(TELLER, { ...VIEW, level: 12 });
		expect(draw("SketchbookEffect")).toContain(
			"Not drawn at Level 12. Quality draws it from Level 19.",
		);
		setEffectsView(TELLER, VIEW);
		expect(draw("SketchbookEffect")).not.toContain("roswaal-not-drawn");
		expect(draw("SketchbookEffect", {}, { ...place, within: "Workspace" })).toContain(
			"Not drawn outside Lighting. Move it into Lighting.",
		);
	});

	it("show the preset the values are, or Custom, and Reset only when there is something to reset", () => {
		const manga = SKETCHBOOK_PRESETS.find((p) => p.name === "Manga")!;
		const applied = draw("SketchbookEffect", presetValues("SketchbookEffect", manga));
		expect(applied).toMatch(/<option value="Manga"[^>]*selected=""/);
		// Defaults and Custom are listed whatever the values are (presetcustom.test.ts).
		expect(applied).toMatch(/<option value=":custom" disabled=""[^>]*>Custom<\/option>/);
		expect(
			draw("SketchbookEffect", { ...presetValues("SketchbookEffect", manga), Age: 0.3 }),
		).toMatch(/<option value=":custom" disabled=""[^>]*selected="">Custom<\/option>/);
		const fresh = draw("SketchbookEffect");
		expect(fresh).toMatch(/<option value=":defaults"[^>]*selected="">Defaults<\/option>/);
		expect(fresh).toMatch(/title="Reset every setting but Enabled to its default" disabled=""/);
		expect(draw("SketchbookEffect", { Enabled: false })).toMatch(
			/title="Reset every setting but Enabled to its default" disabled=""/,
		);
		expect(draw("SketchbookEffect", { Intensity: 0.5 })).not.toMatch(
			/title="Reset every setting but Enabled to its default" disabled=""/,
		);
	});

	it("mark a setting away from its default, with its reset", () => {
		const html = draw("SketchbookEffect", { Intensity: 0.5 });
		const row = rowOf(html, "Intensity");
		expect(row).toContain("place-prop--changed");
		expect(html).toContain('aria-label="Reset Intensity to its default"');
		expect(rowOf(html, "Enabled")).not.toContain("place-prop--changed");
		expect(html).not.toContain('aria-label="Reset Enabled to its default"');
	});
});

describe("a SketchbookMaterialProperties' settings in Properties", () => {
	it("dim what Keep leaves doing nothing, saying when each is used", () => {
		const kept = drawFlat("SketchbookMaterialProperties", { Keep: "Keep", OverrideWash: true });
		const wash = rowOf(kept, "Wash");
		expect(wash).toContain("place-prop--idle");
		expect(wash).toContain('title="Used when Keep is not Keep. How heavy');
		expect(rowOf(kept, "Material")).not.toContain("place-prop--idle");
		// Paint draws it as the page, as Inherit does here.
		const painted = drawFlat("SketchbookMaterialProperties", { Keep: "Paint", OverrideWash: true });
		expect(rowOf(painted, "Wash")).not.toContain("place-prop--idle");
		const drawn = drawFlat("SketchbookMaterialProperties");
		expect(rowOf(drawn, "Wash")).toContain('title="Used when OverrideWash is on.');
		expect(rowOf(drawn, "HatchStyle")).not.toContain("place-prop--idle");
	});

	it("say when it is not used: outside a SketchbookEffect", () => {
		expect(draw("SketchbookMaterialProperties")).toContain(
			"Not used outside a SketchbookEffect. Move it directly into one.",
		);
		expect(
			draw("SketchbookMaterialProperties", {}, { ...place, parentClass: "SketchbookEffect" }),
		).not.toContain("roswaal-not-drawn");
	});
});

describe("an SSREffect's settings in Properties", () => {
	it("are flat, and say WebGL2 draws none", () => {
		setEffectsView(TELLER, { ...VIEW, backend: "WebGL2" });
		const html = draw("SSREffect");
		expect(html).not.toContain("roswaal-category");
		expect(html).toContain("Not drawn: WebGL2 draws no SSREffect. WebGPU does, from Level 19.");
		expect(html).toContain('<span class="place-prop-name">Materials');
	});
});

describe("what Properties says in the rows themselves, for touch as for a mouse", () => {
	it("says when a dimmed setting is used under it, not only in its title", () => {
		const kept = drawFlat("SketchbookMaterialProperties", { Keep: "Keep" });
		expect(rowOf(kept, "Wash")).toBeDefined();
		expect(kept).toContain(
			'<span class="place-prop-why">Used when Keep is not Keep and OverrideWash is on.</span>',
		);
		expect(draw("SketchbookEffect", {}, place)).not.toContain('class="place-prop-why"');
	});

	it("says which of two is drawn", () => {
		const html = renderToStaticMarkup(
			createElement(RoswaalSettings, {
				section: { ...section("SketchbookEffect"), drawnInstead: ["Lighting", "Page"] },
				edits,
				place,
			}),
		);
		expect(html).toContain(
			"Not drawn: only one SketchbookEffect is drawn, the first in Lighting (Lighting.Page).",
		);
	});

	it("says a material object's effect's own reason in the line, not in a title", () => {
		setEffectsView(TELLER, { ...VIEW, level: 12 });
		const html = renderToStaticMarkup(
			createElement(RoswaalSettings, {
				section: section("SketchbookMaterialProperties"),
				edits,
				place: { ...place, parentClass: "SketchbookEffect" },
				parentSection: section("SketchbookEffect"),
			}),
		);
		expect(html).toContain("Not used: its SketchbookEffect is not drawn.");
		expect(html).toContain(
			'<span class="roswaal-not-drawn-why">Not drawn at Level 12. Quality draws it from Level 19.</span>',
		);
		expect(html).not.toMatch(/roswaal-not-drawn" role="status" title=/);
	});
});
