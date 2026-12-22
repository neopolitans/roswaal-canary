/**
 * The preset row's Defaults and Custom (PlaceBrowser.tsx's PresetRow,
 * presetCustom.ts): both always listed, Custom dimmed with nothing kept, an
 * object's own settings kept when a preset or Defaults replaces them and put
 * back by Custom, each one step to undo, and what is kept read again from
 * this browser for the same project only, past bad data.
 */

import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { api } from "../src/app/api.js";
import { PresetRow, RoswaalSettings } from "../src/app/PlaceBrowser.jsx";
import {
	CUSTOM_CHOICE,
	CUSTOM_KEY,
	customObjectKey,
	DEFAULTS_CHOICE,
	keepCustom,
	keptCustom,
	MOST_OBJECTS,
	presetChoice,
} from "../src/app/presetCustom.js";
import type { RoswaalSection } from "../src/core/rbx/roswaalEdit.js";
import { ROSWAAL_CLASSES, type RoswaalValue } from "../src/core/rbx/roswaalObjects.js";
import {
	DEFAULTS_PRESET,
	defaultWrites,
	presetValues,
	presetWrites,
	type RoswaalPreset,
	SKETCHBOOK_PRESETS,
} from "../src/core/rbx/sketchbookPresets.js";

const CLASS = "SketchbookEffect";
const PATH = ["Lighting", "SketchbookEffect"];
const OBJECT = customObjectKey(CLASS, PATH);
const manga = SKETCHBOOK_PRESETS.find((p) => p.name === "Manga")!;
const watercolour = SKETCHBOOK_PRESETS.find((p) => p.name === "Watercolour")!;

/** Every setting at its default, `over` on top. */
function valuesOf(over: Record<string, RoswaalValue> = {}): Record<string, RoswaalValue> {
	const out: Record<string, RoswaalValue> = {};
	for (const s of ROSWAAL_CLASSES[CLASS].settings) out[s.name] = s.default;
	return { ...out, ...over };
}

/** Settings of an object's own: a preset with two of them changed. */
const OWN = valuesOf({ ...presetValues(CLASS, manga), Age: 0.3, LineWidth: 4, Enabled: false });

/** A browser's storage, in memory. */
function memory(seed?: string) {
	const map = new Map<string, string>();
	if (seed !== undefined) map.set(CUSTOM_KEY, seed);
	return {
		map,
		getItem: (key: string) => map.get(key) ?? null,
		setItem: (key: string, value: string) => void map.set(key, value),
		removeItem: (key: string) => void map.delete(key),
	};
}

function section(values: Record<string, RoswaalValue>): RoswaalSection {
	const known = ROSWAAL_CLASSES[CLASS];
	return {
		className: CLASS,
		known,
		fields: known.settings.map((setting) => ({
			setting,
			value: values[setting.name],
			stored: true,
		})),
	};
}

const quiet = {
	busy: null,
	refused: null,
	shown: null,
	begin: async () => true,
	commit: async () => {},
	setRoswaal: async () => {},
	applyPreset: async () => {},
	resetRoswaal: async () => {},
};

function draw(values: Record<string, RoswaalValue>, path: readonly string[] | null = PATH) {
	return renderToStaticMarkup(
		createElement(RoswaalSettings, {
			section: section(values),
			edits: quiet,
			place: { within: "Lighting", parent: 0, childClasses: [] },
			...(path ? { path } : {}),
		}),
	);
}

/** The row's `<option>`s, as `value`, whether disabled and selected, and text. */
function options(
	html: string,
): { value: string; disabled: boolean; selected: boolean; text: string }[] {
	return [...html.matchAll(/<option value="([^"]*)"([^>]*)>([^<]*)<\/option>/g)].map((m) => ({
		value: m[1],
		disabled: m[2].includes('disabled=""'),
		selected: m[2].includes('selected=""'),
		text: m[3],
	}));
}

/** The select of the element PresetRow returns. */
function selectOf(node: ReactNode): ReactElement<{ onChange: (e: unknown) => Promise<void> }> {
	const found: ReactElement[] = [];
	const walk = (n: ReactNode) => {
		if (Array.isArray(n)) return n.forEach(walk);
		if (!n || typeof n !== "object" || !("props" in n)) return;
		const el = n as ReactElement<{ children?: ReactNode }>;
		if (el.type === "select") found.push(el);
		walk(el.props.children);
	};
	walk(node);
	expect(found).toHaveLength(1);
	return found[0] as ReactElement<{ onChange: (e: unknown) => Promise<void> }>;
}

/**
 * The row over a place of one object: a choice is made as its select makes
 * it, and each preset applied is written as `api.placeAttributes` writes
 * one, as one step: its sets all at once.
 */
function row(start: Record<string, RoswaalValue>, storage = memory()) {
	let values = { ...start };
	const steps: ReturnType<typeof presetWrites>[] = [];
	let begun = 0;
	const edits = {
		...quiet,
		begin: async () => {
			begun++;
			return true;
		},
		applyPreset: async (className: string, preset: RoswaalPreset) => {
			const sets = presetWrites(className, preset);
			steps.push(sets);
			values = { ...values };
			for (const set of sets)
				values[set.name] = Array.isArray(set.value) ? [...set.value] : (set.value as RoswaalValue);
		},
	};
	const choose = async (choice: string) => {
		const kept = keptCustom("A", OBJECT, CLASS, storage);
		const element = PresetRow({
			className: CLASS,
			presets: SKETCHBOOK_PRESETS,
			values,
			edits,
			refusal: null,
			kept,
			keepOwn: () => keepCustom("A", OBJECT, CLASS, values, storage),
		});
		await selectOf(element).props.onChange({ target: { value: choice } });
	};
	return { choose, steps, storage, values: () => values, begun: () => begun };
}

describe("the preset row", () => {
	beforeEach(() => {
		vi.stubGlobal("localStorage", memory());
		api.setProjectRoot("A");
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		api.setProjectRoot(null);
	});

	it("lists Defaults and Custom always, and shows the choice the values are", () => {
		const listed = (values: Record<string, RoswaalValue>) => options(draw(values));
		for (const values of [valuesOf(), valuesOf(presetValues(CLASS, manga)), OWN]) {
			const all = listed(values);
			expect(all.slice(0, 2).map((o) => o.text)).toEqual(["Defaults", "Custom"]);
			expect(all.slice(2).map((o) => o.value)).toEqual(SKETCHBOOK_PRESETS.map((p) => p.name));
		}
		expect(listed(valuesOf()).find((o) => o.selected)?.value).toBe(DEFAULTS_CHOICE);
		expect(listed(valuesOf(presetValues(CLASS, manga))).find((o) => o.selected)?.value).toBe(
			"Manga",
		);
		expect(listed(OWN).find((o) => o.selected)?.value).toBe(CUSTOM_CHOICE);
		// Defaults is never dimmed.
		expect(listed(valuesOf(presetValues(CLASS, manga)))[0].disabled).toBe(false);
	});

	it("dims Custom with nothing kept, and says why", () => {
		const html = draw(valuesOf(presetValues(CLASS, manga)));
		const custom = options(html).find((o) => o.value === CUSTOM_CHOICE)!;
		expect(custom.disabled).toBe(true);
		expect(html).toContain('title="None kept yet: this object&#x27;s own settings are kept');
		// Without a path there is nowhere to keep them.
		keepCustom("A", OBJECT, CLASS, OWN);
		expect(options(draw(valuesOf(), null))[1].disabled).toBe(true);
		expect(options(draw(valuesOf()))[1].disabled).toBe(false);
	});

	it("keeps an object's own settings when a preset replaces them, and puts them back with Custom, a step each", async () => {
		const place = row(OWN);
		await place.choose("Watercolour");
		expect(place.steps).toHaveLength(1);
		expect(place.values().ShadingStyle).toBe(watercolour.values.ShadingStyle);
		// Kept: its own settings, Enabled not among them.
		const kept = keptCustom("A", OBJECT, CLASS, place.storage)!;
		expect(kept).toMatchObject({ Age: 0.3, LineWidth: 4 });
		expect(Object.hasOwn(kept, "Enabled")).toBe(false);
		// A second preset over a preset keeps nothing new.
		await place.choose("Manga");
		expect(place.steps).toHaveLength(2);
		expect(keptCustom("A", OBJECT, CLASS, place.storage)).toEqual(kept);
		await place.choose(CUSTOM_CHOICE);
		expect(place.steps).toHaveLength(3);
		expect(place.steps[2]).toEqual(
			presetWrites(CLASS, { name: "", description: "", values: kept }),
		);
		const back = place.values();
		for (const setting of ROSWAAL_CLASSES[CLASS].settings)
			if (setting.name !== "Enabled")
				expect(back[setting.name], setting.name).toEqual(OWN[setting.name]);
		// Enabled is left as the presets left it: as the object had it.
		expect(back.Enabled).toBe(false);
		expect(place.begun()).toBe(3);
	});

	it("applies Defaults as Reset does, keeping the object's own settings first", async () => {
		const place = row(OWN);
		await place.choose(DEFAULTS_CHOICE);
		expect(place.steps).toEqual([defaultWrites(CLASS)]);
		expect(keptCustom("A", OBJECT, CLASS, place.storage)).toMatchObject({ Age: 0.3 });
		expect(presetChoice(DEFAULTS_CHOICE, CLASS, SKETCHBOOK_PRESETS, OWN, null)?.apply).toBe(
			DEFAULTS_PRESET,
		);
	});

	it("does nothing for Custom with nothing kept, or while the values are already its own", async () => {
		const place = row(valuesOf(presetValues(CLASS, manga)));
		await place.choose(CUSTOM_CHOICE);
		expect(place.steps).toHaveLength(0);
		expect(place.begun()).toBe(0);
		expect(presetChoice(CUSTOM_CHOICE, CLASS, SKETCHBOOK_PRESETS, OWN, { Age: 0.5 })).toBeNull();
	});
});

describe("what Custom keeps", () => {
	it("is read again for the same project, and never another's", () => {
		const storage = memory();
		keepCustom("A", OBJECT, CLASS, OWN, storage);
		// As a reload reads it: the storage's text alone.
		const reloaded = memory(storage.map.get(CUSTOM_KEY));
		expect(keptCustom("A", OBJECT, CLASS, reloaded)).toMatchObject({ Age: 0.3, LineWidth: 4 });
		expect(keptCustom("B", OBJECT, CLASS, reloaded)).toBeNull();
		expect(
			keptCustom("A", customObjectKey(CLASS, ["Lighting", "Other"]), CLASS, reloaded),
		).toBeNull();
	});

	it("follows the open project in the row", () => {
		vi.stubGlobal("localStorage", memory());
		try {
			api.setProjectRoot("A");
			keepCustom("A", OBJECT, CLASS, OWN);
			expect(options(draw(valuesOf()))[1].disabled).toBe(false);
			api.setProjectRoot("B");
			expect(options(draw(valuesOf()))[1].disabled).toBe(true);
		} finally {
			vi.unstubAllGlobals();
			api.setProjectRoot(null);
		}
	});

	it("keeps the latest objects of a project only", () => {
		const storage = memory();
		for (let i = 0; i <= MOST_OBJECTS; i++)
			keepCustom("A", customObjectKey(CLASS, ["Lighting", `E${i}`]), CLASS, OWN, storage);
		const all = JSON.parse(storage.map.get(CUSTOM_KEY)!) as Record<string, Record<string, unknown>>;
		expect(Object.keys(all.A)).toHaveLength(MOST_OBJECTS);
		expect(keptCustom("A", customObjectKey(CLASS, ["Lighting", "E0"]), CLASS, storage)).toBeNull();
		expect(
			keptCustom("A", customObjectKey(CLASS, ["Lighting", `E${MOST_OBJECTS}`]), CLASS, storage),
		).not.toBeNull();
	});

	it("ignores bad data", () => {
		for (const bad of ["not json", "[]", "null", '{"A":"x"}', '{"A":[1]}', '{"A":{}}'])
			expect(keptCustom("A", OBJECT, CLASS, memory(bad)), bad).toBeNull();
		// A setting of the wrong kind, or one the class has not, is left out.
		const mixed = memory(
			JSON.stringify({
				A: {
					[OBJECT]: { LineWidth: "wide", Wash: 0.5, Nonsense: 1, LineColor: [1, 2], Fold: true },
				},
			}),
		);
		expect(keptCustom("A", OBJECT, CLASS, mixed)).toEqual({ Wash: 0.5, Fold: true });
		// Kept over bad data, which is given up.
		const broken = memory("not json");
		keepCustom("A", OBJECT, CLASS, OWN, broken);
		expect(keptCustom("A", OBJECT, CLASS, broken)).toMatchObject({ Age: 0.3 });
		// Storage that refuses: nothing kept, nothing thrown.
		const full = {
			getItem: () => null,
			setItem: () => {
				throw new Error("full");
			},
		};
		expect(() => keepCustom("A", OBJECT, CLASS, OWN, full)).not.toThrow();
	});
});
