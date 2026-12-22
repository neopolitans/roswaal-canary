/**
 * SketchbookEffect's three layers and its edge fade, as they are set, read
 * and told to the shaders (roswaalObjects.ts, lighting.ts, sketchbook.ts):
 * OutlinesTransparency, ShadingTransparency and ColorTransparency, EdgeFade
 * as an amount from none of the page to all of it, and EdgeFadeShape. At
 * their defaults the shaders are told what they were told before there were
 * such settings, which is the page as it was. The page itself, drawn, is in
 * sketchbookcapture.test.ts.
 */

import { describe, expect, it } from "vitest";
import {
	attributeEdit,
	attributeEntries,
	encodeAttributes,
	encodeTags,
} from "../src/core/rbx/attributes.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { newRoswaalObject, settingWrite } from "../src/core/rbx/roswaalEdit.js";
import {
	ROSWAAL_CLASS_ATTRIBUTE,
	ROSWAAL_CLASSES,
	ROSWAAL_TAG,
	type RoswaalSetting,
	roswaalValue,
} from "../src/core/rbx/roswaalObjects.js";
import {
	SKETCHBOOK_DEFAULTS,
	SKETCHBOOK_EDGE_FADE_BORDER,
	SKETCHBOOK_EDGE_FADE_SHAPES,
	SKETCHBOOK_FLOATS,
	SKETCHBOOK_SPREAD_ROWS,
	sketchbookEdgeFade,
	sketchbookSettings,
	sketchbookSpreadSize,
	sketchbookSpreadWgsl,
	sketchbookTrail,
	sketchbookUniforms,
} from "../src/extensions/placeEditor/app/viewport/sketchbook.js";
import {
	readPostEffects,
	type SketchbookEffectSettings,
} from "../src/extensions/placeEditor/core/lighting.js";

const utf8 = new TextEncoder();
const text = (s: string) => {
	const bytes = utf8.encode(s);
	const out = new Uint8Array(4 + bytes.length);
	new DataView(out.buffer).setUint32(0, bytes.length, true);
	out.set(bytes, 4);
	return { type: 0x02, value: out };
};
const double = (n: number) => {
	const out = new Uint8Array(8);
	new DataView(out.buffer).setFloat64(0, n, true);
	return { type: 0x06, value: out };
};
type Attribute = { type: number; value: Uint8Array };

function inst(
	className: string,
	props: Record<string, unknown> = {},
	children: RbxInstance[] = [],
): RbxInstance {
	return {
		className,
		name: className,
		ref: className,
		props: new Map(Object.entries(props).map(([k, value]) => [k, { type: "x", value }])),
		children,
		parent: null,
	} as unknown as RbxInstance;
}

/** A place's SketchbookEffect with some attributes set, as read. */
function read(attrs: Record<string, Attribute> = {}): SketchbookEffectSettings {
	const effect = inst("Folder", {
		Tags: encodeTags([ROSWAAL_TAG]),
		AttributesSerialize: encodeAttributes(
			Object.entries({ [ROSWAAL_CLASS_ATTRIBUTE]: text("SketchbookEffect"), ...attrs }).map(
				([name, v]) => ({ name, ...v }),
			),
		),
	});
	return readPostEffects([inst("Lighting", {}, [effect])]).sketchbook as SketchbookEffectSettings;
}

const setting = (name: string) =>
	ROSWAAL_CLASSES.SketchbookEffect.settings.find((s) => s.name === name) as RoswaalSetting;

const LAYERS = [
	{ name: "OutlinesTransparency", key: "outlinesTransparency", told: 80 },
	{ name: "ShadingTransparency", key: "shadingTransparency", told: 81 },
	{ name: "ColorTransparency", key: "colorTransparency", told: 82 },
] as const;

const vp = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0.5, 1, 0, 0, 0.25, 0];
const frame = { viewProjection: vp, eye: [0, 0, 0], sun: [0, 1, 0], width: 1920, height: 1080 };
const told = (beside: Partial<typeof SKETCHBOOK_DEFAULTS> = {}, spreading = false) =>
	sketchbookUniforms({ ...SKETCHBOOK_DEFAULTS, ...beside }, frame, 0, spreading);
const f = Math.fround;

describe("SketchbookEffect's layers, as settings", () => {
	it("has a transparency for the lines, the hatching and the colour, each from 0 to 1 and 0 unless set", () => {
		for (const { name, key } of LAYERS) {
			expect(setting(name)).toMatchObject({ kind: "number", default: 0, min: 0, max: 1 });
			expect(SKETCHBOOK_DEFAULTS[key]).toBe(0);
			expect(read()[key]).toBe(0);
		}
	});

	it("reads each as it is set, within its range", () => {
		for (const { name, key } of LAYERS) {
			expect(read({ [name]: double(0.35) })[key]).toBe(0.35);
			expect(read({ [name]: double(1) })[key]).toBe(1);
			expect(read({ [name]: double(4) })[key]).toBe(1);
			expect(read({ [name]: double(-2) })[key]).toBe(0);
			// Not a number: its default.
			expect(read({ [name]: text("half") })[key]).toBe(0);
			expect(settingWrite(setting(name), 0.5)).toEqual({ name, set: "number", value: 0.5 });
		}
	});

	it("writes all four of the new settings when one is made, each at its default", () => {
		const made = newRoswaalObject("SketchbookEffect", "Lighting");
		if (typeof made === "string") throw new Error(made);
		const entries = attributeEntries(made.values.get("AttributesSerialize")!.value as Uint8Array)!;
		const written = Object.fromEntries(entries.map((e) => [e.name, attributeEdit(e)?.value]));
		expect(written.EdgeFadeShape).toBe("Ellipse");
		expect(written.OutlinesTransparency).toBe(0);
		expect(written.ShadingTransparency).toBe(0);
		expect(written.ColorTransparency).toBe(0);
		expect(written.EdgeFade).toBeCloseTo(0.3, 6);
	});

	it("reaches the page's settings as it is set", () => {
		const s = sketchbookSettings({
			...read(),
			outlinesTransparency: 0.2,
			shadingTransparency: 0.4,
			colorTransparency: 1,
			edgeFadeShape: "Bands",
			edgeFade: 0.8,
		});
		expect(s).toMatchObject({
			outlinesTransparency: 0.2,
			shadingTransparency: 0.4,
			colorTransparency: 1,
			edgeFadeShape: "Bands",
			edgeFade: 0.8,
		});
	});
});

describe("SketchbookEffect's layers, as the shaders are told them", () => {
	it("tells the page as it was at the defaults: every layer whole, no push, the first shape", () => {
		const page = told();
		expect(page.length).toBe(SKETCHBOOK_FLOATS);
		expect(SKETCHBOOK_FLOATS).toBe(164);
		// Nothing of the painter's light, which is oil's alone (sketchOil.ts).
		expect(Array.from(page.subarray(152, 164)).every((v) => v === 0)).toBe(true);
		// Nothing of the frame before (read only while the camera moves), a focus or a transition.
		expect(Array.from(page.subarray(116, 144)).every((v) => v === 0)).toBe(true);
		// Moving: the view it was drawn with, and how much of a line is its.
		const before = Array.from({ length: 16 }, (_, k) => k + 1);
		const moving = sketchbookTrail(told(), { viewProjection: before, weight: 0.8 });
		expect(Array.from(moving.subarray(116, 132))).toEqual(before);
		expect(moving[132]).toBe(f(0.8));
		const none = sketchbookTrail(told(), { viewProjection: before, weight: 0 });
		expect(Array.from(none)).toEqual(Array.from(page));
		expect(Array.from(page.subarray(80, 88))).toEqual([1, 1, 1, 0, 0, 0, 0, 0]);
		// What the layers and the fade are worked into, each as it was told before them:
		// the line's tint, the hatching's strength, the edge fade's border.
		expect(page[35]).toBe(f(0.5));
		expect(page[44]).toBe(f(0.6));
		expect(page[48]).toBe(f(0.3));
		// And a place's own effect with nothing set is told the same.
		expect(Array.from(sketchbookUniforms(sketchbookSettings(read()), frame))).toEqual(
			Array.from(page),
		);
	});

	it("tells each layer as how much of it is laid, from 1 to 0", () => {
		for (const { key, told: at } of LAYERS) {
			expect(told({ [key]: 0.25 })[at]).toBe(0.75);
			expect(told({ [key]: 1 })[at]).toBe(0);
			// A page's own settings may be past the range: held to it.
			expect(told({ [key]: 3 })[at]).toBe(0);
			expect(told({ [key]: -1 })[at]).toBe(1);
			// One layer left out leaves the other two whole.
			const others = LAYERS.filter((l) => l.key !== key).map((l) => told({ [key]: 1 })[l.told]);
			expect(others).toEqual([1, 1]);
		}
	});

	it("works no hatching out where none is laid, and tints a line less as the colour goes", () => {
		expect(told({ shadingTransparency: 1 })[44]).toBe(0);
		// Any of it laid: the strokes as strong as they are set, the layer let down after.
		expect(told({ shadingTransparency: 0.99 })[44]).toBe(f(0.6));
		expect(told({ colorTransparency: 1 })[35]).toBe(0);
		expect(told({ colorTransparency: 0.5 })[35]).toBeCloseTo(0.25, 6);
		// The lines' own transparency changes neither.
		const none = told({ outlinesTransparency: 1 });
		expect([none[35], none[44]]).toEqual([f(0.5), f(0.6)]);
	});
});

describe("SketchbookEffect's edge fade, as an amount", () => {
	it("is none of the page at 0, all of it at 1, and the border the page was first drawn with at its default", () => {
		expect(setting("EdgeFade")).toMatchObject({ kind: "number", default: 0.3, min: 0, max: 1 });
		expect(SKETCHBOOK_DEFAULTS.edgeFade).toBe(0.3);
		expect(SKETCHBOOK_EDGE_FADE_BORDER).toBe(0.3);
		expect(sketchbookEdgeFade(0)).toEqual({ border: 0, push: 0, grow: 0 });
		// The default: the border as wide as it was, moved in by nothing.
		expect(sketchbookEdgeFade(0.3)).toEqual({ border: 0.3, push: 0, grow: 1 });
		const all = sketchbookEdgeFade(1);
		expect(all.border).toBe(0.3);
		// Past the furthest any shape's measure reaches (1) by more than the
		// border's breaks do (its width, 0.6 of the border, each way).
		expect(all.push).toBeGreaterThan(1 + 0.6 * all.border);
	});

	it("widens the border up to the default and moves it in after, never back", () => {
		let last = sketchbookEdgeFade(0);
		for (let step = 1; step <= 100; step++) {
			const amount = step / 100;
			const now = sketchbookEdgeFade(amount);
			expect(now.border).toBeGreaterThanOrEqual(last.border);
			expect(now.push).toBeGreaterThanOrEqual(last.push);
			if (amount <= 0.3) {
				expect(now.border).toBeCloseTo(amount, 9);
				expect(now.push).toBe(0);
			} else {
				expect(now.border).toBe(0.3);
				expect(now.push).toBeGreaterThan(0);
			}
			last = now;
		}
		// Slowly at first: no jump where the widening ends.
		expect(sketchbookEdgeFade(0.31).push).toBeLessThan(0.005);
		// Held to its range.
		expect(sketchbookEdgeFade(-1)).toEqual(sketchbookEdgeFade(0));
		expect(sketchbookEdgeFade(7)).toEqual(sketchbookEdgeFade(1));
	});

	it("tells the shaders the border and the push", () => {
		for (const edgeFade of [0, 0.1, 0.3, 0.55, 1]) {
			const page = told({ edgeFade });
			const fade = sketchbookEdgeFade(edgeFade);
			expect(page[48]).toBe(f(fade.border));
			expect(page[83]).toBe(f(fade.push));
		}
		// None: the page reads 0 as no fade at all, whatever its shape.
		expect(told({ edgeFade: 0, edgeFadeShape: "Corners" })[48]).toBe(0);
	});
});

describe("SketchbookEffect's edge fade, its shape", () => {
	const shape = setting("EdgeFadeShape") as Extract<RoswaalSetting, { kind: "enum" }>;

	it("lists the shapes, the first the page as it was", () => {
		expect(SKETCHBOOK_EDGE_FADE_SHAPES).toEqual([
			"Ellipse",
			"Margins",
			"Corners",
			"Bands",
			"Selection",
			"Splash",
			"Diagonal",
			"Horizon",
			"Grounded",
		]);
		expect(shape.kind).toBe("enum");
		expect(shape.items).toEqual([...SKETCHBOOK_EDGE_FADE_SHAPES]);
		expect(shape.default).toBe("Ellipse");
		expect(SKETCHBOOK_DEFAULTS.edgeFadeShape).toBe("Ellipse");
	});

	it("reads each item from a place, and anything else as the first", () => {
		for (const item of SKETCHBOOK_EDGE_FADE_SHAPES) {
			expect(roswaalValue(shape, item)).toBe(item);
			expect(read({ EdgeFadeShape: text(item) }).edgeFadeShape).toBe(item);
			expect(settingWrite(shape, item)).toEqual({
				name: "EdgeFadeShape",
				set: "string",
				value: item,
			});
		}
		for (const other of ["Circle", "ellipse", "Ragged", "", 2, true, null, undefined])
			expect(roswaalValue(shape, other)).toBe("Ellipse");
		expect(read({ EdgeFadeShape: text("Circle") }).edgeFadeShape).toBe("Ellipse");
		expect(read({ EdgeFadeShape: double(3) }).edgeFadeShape).toBe("Ellipse");
		// One made before there was such a setting.
		expect(read().edgeFadeShape).toBe("Ellipse");
	});

	it("tells the shaders a shape by its place, and from the selection only with one to fade from", () => {
		SKETCHBOOK_EDGE_FADE_SHAPES.forEach((edgeFadeShape, place) => {
			expect(told({ edgeFadeShape }, true)[84]).toBe(place);
		});
		// Nothing picked: as the first shape.
		expect(told({ edgeFadeShape: "Selection" })[84]).toBe(0);
		expect(told({ edgeFadeShape: "Selection" }, true)[84]).toBe(4);
		// The others are theirs with something picked or not.
		expect(told({ edgeFadeShape: "Bands" })[84]).toBe(3);
		// A shape that is none of them, as a test's may be: the first.
		expect(told({ edgeFadeShape: "Star" as never }, true)[84]).toBe(0);
	});

	it("spreads the selection through a few rows of square texels, whatever the view's size", () => {
		expect(sketchbookSpreadSize(1920, 1080)).toEqual([114, SKETCHBOOK_SPREAD_ROWS]);
		expect(sketchbookSpreadSize(2732, 1876)).toEqual([93, SKETCHBOOK_SPREAD_ROWS]);
		expect(sketchbookSpreadSize(1080, 1920)).toEqual([36, SKETCHBOOK_SPREAD_ROWS]);
		expect(sketchbookSpreadSize(1, 4000)).toEqual([1, SKETCHBOOK_SPREAD_ROWS]);
		expect(sketchbookSpreadSize(0, 0)[0]).toBe(1);
		// One way, then the other: the same step but for its direction.
		const across = sketchbookSpreadWgsl("across");
		const down = sketchbookSpreadWgsl("down");
		expect(across).toContain("vec2i(1, 0)");
		expect(down).toContain("vec2i(0, 1)");
		expect(across.replace("vec2i(1, 0)", "vec2i(0, 1)")).toBe(down);
		expect(sketchbookSpreadWgsl("seed")).toContain("fsSeed");
	});
});
