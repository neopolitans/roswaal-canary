/**
 * SketchbookEffect without a GPU: its class and the enum kind its styles
 * are settings of (roswaalObjects.ts, roswaalEdit.ts), how a place's one is
 * read and when it is left out (lighting.ts, litFor), and sketchbook.ts's
 * arithmetic: which levels draw it, the settings a page is drawn by, what
 * the shaders are told, and the paper made once.
 */

import { describe, expect, it } from "vitest";
import {
	attributeEdit,
	attributeEntries,
	encodeAttributes,
	encodeTags,
} from "../src/core/rbx/attributes.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import {
	enumChoices,
	newRoswaalObject,
	roswaalClassesFor,
	settingWrite,
} from "../src/core/rbx/roswaalEdit.js";
import {
	explorerIconOf,
	ROSWAAL_CLASS_ATTRIBUTE,
	ROSWAAL_CLASSES,
	ROSWAAL_ICON,
	ROSWAAL_TAG,
	type RoswaalSetting,
	roswaalObject,
	roswaalValue,
} from "../src/core/rbx/roswaalObjects.js";
import { qualityLevel, viewQuality } from "../src/extensions/placeEditor/app/viewport/quality.js";
import {
	litFor,
	STUDIO_FEATURES,
} from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import {
	SKETCHBOOK_DEFAULTS,
	SKETCHBOOK_FLOATS,
	SKETCHBOOK_FROM_LEVEL,
	SKETCHBOOK_HATCH_STYLES,
	SKETCHBOOK_LINE_STYLES,
	SKETCHBOOK_PAPER_SIZE,
	SKETCHBOOK_SHADING_STYLES,
	sketchbookAtLevel,
	sketchbookDrawn,
	sketchbookLineDetail,
	sketchbookNotes,
	sketchbookPaper,
	sketchbookSettings,
	sketchbookUniforms,
} from "../src/extensions/placeEditor/app/viewport/sketchbook.js";
import {
	type LightingParams,
	type PostEffects,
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
const bool = (b: boolean) => ({ type: 0x03, value: Uint8Array.of(b ? 1 : 0) });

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

/** A Folder as Roswaal writes one: tagged, its class named, `attrs` beside. */
function folder(
	roswaalClass: string,
	attrs: Record<string, { type: number; value: Uint8Array }> = {},
) {
	return inst("Folder", {
		Tags: encodeTags([ROSWAAL_TAG]),
		AttributesSerialize: encodeAttributes(
			Object.entries({ [ROSWAAL_CLASS_ATTRIBUTE]: text(roswaalClass), ...attrs }).map(
				([name, v]) => ({ name, ...v }),
			),
		),
	});
}

const HATCH = ROSWAAL_CLASSES.SketchbookEffect.settings.find(
	(s) => s.name === "HatchStyle",
) as Extract<RoswaalSetting, { kind: "enum" }>;

const DEFAULT_EFFECT: SketchbookEffectSettings = {
	intensity: 1,
	lineWidth: 1.6,
	lineColor: [46 / 255, 38 / 255, 34 / 255],
	lineStyle: "Ink",
	lineDetail: 0.5,
	wash: 0.6,
	paperTone: [244 / 255, 238 / 255, 226 / 255],
	edgeFade: 0.3,
	distanceFade: 0,
	keepSelection: false,
	hatchStyle: "Crosshatch",
	shadingStyle: "Wash",
};

describe("an enum setting of a Roswaal class", () => {
	it("reads one of its items, and anything else as its default", () => {
		expect(HATCH.kind).toBe("enum");
		for (const item of HATCH.items) expect(roswaalValue(HATCH, item)).toBe(item);
		// A name a newer Roswaal may write, another case, and another type.
		for (const other of ["Etching", "crosshatch", "", 2, true, null, undefined, ["Stipple"]])
			expect(roswaalValue(HATCH, other)).toBe("Crosshatch");
	});

	it("is written as a string attribute of the item's name, the default for what is not one", () => {
		expect(settingWrite(HATCH, "Stipple")).toEqual({
			name: "HatchStyle",
			set: "string",
			value: "Stipple",
		});
		expect(settingWrite(HATCH, "Etching").value).toBe("Crosshatch");
		expect(settingWrite(HATCH, 3).value).toBe("Crosshatch");
	});

	it("lists its items in their own order, each picked by its place", () => {
		expect(enumChoices(HATCH)).toEqual([
			{ name: "Crosshatch", value: 0 },
			{ name: "Parallel", value: 1 },
			{ name: "Stipple", value: 2 },
			{ name: "Scribble", value: 3 },
			{ name: "Contour", value: 4 },
			{ name: "Halftone", value: 5 },
			{ name: "Woodcut", value: 6 },
			{ name: "None", value: 7 },
		]);
	});

	it("is read from a place as Studio keeps a string, and a name not listed is the default", () => {
		const read = (style: { type: number; value: Uint8Array }) =>
			roswaalObject(folder("SketchbookEffect", { HatchStyle: style }))?.values.HatchStyle;
		expect(read(text("Parallel"))).toBe("Parallel");
		expect(read(text("Woodcut"))).toBe("Woodcut");
		expect(read(text("Etching"))).toBe("Crosshatch");
		expect(read(double(2))).toBe("Crosshatch");
		const line = (style: { type: number; value: Uint8Array }) =>
			roswaalObject(folder("SketchbookEffect", { LineStyle: style }))?.values.LineStyle;
		for (const name of SKETCHBOOK_LINE_STYLES) expect(line(text(name))).toBe(name);
		expect(line(text("Crayon"))).toBe("Ink");
		expect(line(double(1))).toBe("Ink");
		expect(roswaalObject(folder("SketchbookEffect"))?.values.LineStyle).toBe("Ink");
		expect(roswaalObject(folder("SketchbookEffect"))?.values.ShadingStyle).toBe("Wash");
	});

	it("has a default that is one of its items, in every class", () => {
		for (const known of Object.values(ROSWAAL_CLASSES))
			for (const setting of known.settings)
				if (setting.kind === "enum") {
					expect(setting.items).toContain(setting.default);
					expect(new Set(setting.items).size).toBe(setting.items.length);
				}
	});
});

describe("SketchbookEffect, the class", () => {
	const known = ROSWAAL_CLASSES.SketchbookEffect;

	it("is offered under Lighting, applies within it, and wears the effect's icon and Roswaal's mark", () => {
		expect(known.name).toBe("SketchbookEffect");
		expect(known.offeredUnder).toEqual(["Lighting"]);
		expect(known.appliesWithin).toBe("Lighting");
		expect(known.icon).toBe("effect");
		expect(explorerIconOf(known)).toBe(ROSWAAL_ICON);
		expect(roswaalClassesFor("Lighting").map((c) => c.name)).toContain("SketchbookEffect");
		expect(roswaalClassesFor("Sky").map((c) => c.name)).not.toContain("SketchbookEffect");
	});

	it("keeps a short list of settings, its two styles among them", () => {
		expect(known.settings.map((s) => `${s.name}:${s.kind}`)).toEqual([
			"Enabled:bool",
			"Intensity:number",
			"LineWidth:number",
			"LineColor:color",
			"LineStyle:enum",
			"LineDetail:number",
			"Wash:number",
			"PaperTone:color",
			"EdgeFade:number",
			"DistanceFade:number",
			"KeepSelection:bool",
			"HatchStyle:enum",
			"ShadingStyle:enum",
		]);
		const styles = known.settings.filter((s) => s.kind === "enum");
		expect(styles.map((s) => s.items)).toEqual([
			[...SKETCHBOOK_LINE_STYLES],
			[...SKETCHBOOK_HATCH_STYLES],
			[...SKETCHBOOK_SHADING_STYLES],
		]);
	});

	it("is made with every setting written, its styles as their names", () => {
		const made = newRoswaalObject("SketchbookEffect", "Lighting");
		if (typeof made === "string") throw new Error(made);
		const entries = attributeEntries(made.values.get("AttributesSerialize")!.value as Uint8Array)!;
		const written = Object.fromEntries(entries.map((e) => [e.name, attributeEdit(e)?.value]));
		expect(Object.keys(written)).toEqual([
			ROSWAAL_CLASS_ATTRIBUTE,
			...known.settings.map((s) => s.name),
		]);
		expect(written.HatchStyle).toBe("Crosshatch");
		expect(written.ShadingStyle).toBe("Wash");
		expect(written.LineStyle).toBe("Ink");
		expect(written.LineDetail).toBe(0.5);
		expect(written.KeepSelection).toBe(false);
		expect(written.LineWidth).toBeCloseTo(1.6, 6);
		expect(newRoswaalObject("SketchbookEffect", "Workspace")).toMatch(/is added in Lighting/);
	});
});

describe("a place's SketchbookEffect, as read", () => {
	const read = (...inside: RbxInstance[]) =>
		readPostEffects([inst("Lighting", {}, inside)]).sketchbook;

	it("reads its defaults from one with nothing set, colours from 0 to 1", () => {
		const effect = read(folder("SketchbookEffect"))!;
		expect(effect.intensity).toBe(1);
		expect(effect.lineWidth).toBe(1.6);
		expect(effect.wash).toBe(0.6);
		expect(effect.edgeFade).toBe(0.3);
		expect(effect.distanceFade).toBe(0);
		expect(effect.keepSelection).toBe(false);
		expect(effect.hatchStyle).toBe("Crosshatch");
		expect(effect.shadingStyle).toBe("Wash");
		expect(effect.lineStyle).toBe("Ink");
		expect(effect.lineDetail).toBe(0.5);
		effect.lineColor.forEach((c, k) => expect(c).toBeCloseTo([46, 38, 34][k] / 255, 6));
		effect.paperTone.forEach((c, k) => expect(c).toBeCloseTo([244, 238, 226][k] / 255, 6));
	});

	it("reads what is set, each number within its range", () => {
		const effect = read(
			folder("SketchbookEffect", {
				Intensity: double(0.4),
				LineWidth: double(40),
				Wash: double(-1),
				KeepSelection: bool(false),
				HatchStyle: text("Stipple"),
				ShadingStyle: text("Pencil"),
				LineStyle: text("Brush"),
				LineDetail: double(7),
			}),
		)!;
		expect(effect).toMatchObject({
			intensity: 0.4,
			lineWidth: 6,
			wash: 0,
			keepSelection: false,
			hatchStyle: "Stipple",
			shadingStyle: "Pencil",
			lineStyle: "Brush",
			lineDetail: 1,
		});
	});

	it("is the first enabled one inside Lighting, at any depth, and none elsewhere", () => {
		const off = folder("SketchbookEffect", { Enabled: bool(false) });
		const second = folder("SketchbookEffect", { Wash: double(1) });
		expect(read(off)).toBeUndefined();
		expect(read(off, second)?.wash).toBe(1);
		expect(read(folder("SketchbookEffect"), second)?.wash).toBe(0.6);
		expect(read(inst("Folder", {}, [second]))?.wash).toBe(1);
		const camera = inst("Camera", {}, [folder("SketchbookEffect")]);
		expect(readPostEffects([camera]).sketchbook).toBeUndefined();
		// One named in no class this Roswaal knows is the Folder it is.
		expect(read(folder("PaintingEffect"))).toBeUndefined();
		// And it is not said to be an effect not drawn yet: it is no Roblox effect.
		expect(readPostEffects([inst("Lighting", {}, [second])]).notDrawn).toEqual([]);
	});

	it("leaves an SSREffect beside it as it was read", () => {
		const post = readPostEffects([
			inst("Lighting", {}, [folder("SSREffect"), folder("SketchbookEffect")]),
		]);
		expect(post.ssr).toBeDefined();
		expect(post.sketchbook).toBeDefined();
	});
});

describe("SketchbookEffect: when it is drawn", () => {
	const post = (sketchbook?: SketchbookEffectSettings): PostEffects => ({
		notDrawn: [],
		...(sketchbook ? { sketchbook } : {}),
	});
	const lighting = (sketchbook?: SketchbookEffectSettings) =>
		({
			sunColour: [1, 1, 1],
			ambient: [0, 0, 0],
			indoor: [0, 0, 0],
			skyIndoor: [0, 0, 0],
			fog: { start: 0, end: 1, colour: [0, 0, 0], on: false },
			post: post(sketchbook),
			notes: [],
		}) as unknown as LightingParams;

	it("is left out of the lighting a view is given unless Roswaal's own objects are on", () => {
		const given = lighting(DEFAULT_EFFECT);
		expect(litFor(given, STUDIO_FEATURES).post.sketchbook).toBeUndefined();
		expect(litFor(given, STUDIO_FEATURES, false).post.sketchbook).toBeUndefined();
		expect(litFor(given, STUDIO_FEATURES, true).post.sketchbook).toEqual(DEFAULT_EFFECT);
		// Left out, not left undefined: the lighting is what it was before there were any.
		expect("sketchbook" in litFor(given, STUDIO_FEATURES).post).toBe(false);
		expect("sketchbook" in litFor(lighting(), STUDIO_FEATURES, true).post).toBe(false);
		// Not one of the reflections: Sky reflections off leaves it.
		const noReflections = { ...STUDIO_FEATURES, skyReflections: false };
		expect(litFor(given, noReflections, true).post.sketchbook).toEqual(DEFAULT_EFFECT);
	});

	it("is drawn from Level 19, as an SSREffect is, and the view's quality says so", () => {
		expect(SKETCHBOOK_FROM_LEVEL).toBe(19);
		for (let level = 1; level <= 25; level++) {
			expect(sketchbookAtLevel(level)).toBe(level >= 19);
			expect(viewQuality(qualityLevel(level), 1).sketchbook).toBe(level >= 19);
		}
		expect(sketchbookAtLevel(Number.NaN)).toBe(false);
	});

	it("needs one in the lighting, post effects on, a level that draws it, and some of it to see", () => {
		expect(sketchbookDrawn(post(DEFAULT_EFFECT), true, true)).toBe(true);
		expect(sketchbookDrawn(post(), true, true)).toBe(false);
		expect(sketchbookDrawn(undefined, true, true)).toBe(false);
		expect(sketchbookDrawn(post(DEFAULT_EFFECT), false, true)).toBe(false);
		expect(sketchbookDrawn(post(DEFAULT_EFFECT), true, false)).toBe(false);
		expect(sketchbookDrawn(post(DEFAULT_EFFECT), true, undefined)).toBe(false);
		expect(sketchbookDrawn(post({ ...DEFAULT_EFFECT, intensity: 0 }), true, true)).toBe(false);
	});

	it("is said among the post effects, as not drawn yet under WebGL2", () => {
		const notes: [string, string][] = [["Post effects", "Bloom"]];
		expect(sketchbookNotes(notes, post(DEFAULT_EFFECT), true, "WebGPU")).toEqual([
			["Post effects", "Bloom, Sketchbook"],
		]);
		expect(sketchbookNotes(notes, post(DEFAULT_EFFECT), true, "WebGL2")).toEqual([
			["Post effects", "Bloom, Sketchbook (not drawn yet)"],
		]);
		expect(sketchbookNotes([], post(DEFAULT_EFFECT), true, "WebGPU")).toEqual([
			["Post effects", "Sketchbook"],
		]);
		expect(sketchbookNotes(notes, post(DEFAULT_EFFECT), false, "WebGPU")).toBe(notes);
		expect(sketchbookNotes(notes, post(), true, "WebGPU")).toBe(notes);
		expect(sketchbookNotes(notes, post(DEFAULT_EFFECT), true, null)).toBe(notes);
	});
});

describe("SketchbookEffect: what a page is drawn by", () => {
	const vp = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0.5, 1, 0, 0, 0.25, 0];
	const frame = { viewProjection: vp, eye: [0, 0, 0], sun: [0, 1, 0], width: 1920, height: 1080 };

	it("is the defaults for an effect at its defaults", () => {
		const s = sketchbookSettings(DEFAULT_EFFECT);
		for (const key of Object.keys(SKETCHBOOK_DEFAULTS) as (keyof typeof SKETCHBOOK_DEFAULTS)[]) {
			const [got, want] = [s[key], SKETCHBOOK_DEFAULTS[key]];
			if (Array.isArray(want))
				want.forEach((v, k) => expect((got as number[])[k]).toBeCloseTo(v, 6));
			else if (typeof want === "number") expect(got).toBeCloseTo(want, 6);
			else expect(got).toBe(want);
		}
	});

	it("moves the wash's thinning, steps and grain with Wash, and never past whole", () => {
		const none = sketchbookSettings({ ...DEFAULT_EFFECT, wash: 0 });
		expect([none.wash, none.lift, none.bands, none.pigment]).toEqual([0, 0, 0, 0]);
		const heavy = sketchbookSettings({ ...DEFAULT_EFFECT, wash: 1 });
		expect(heavy.wash).toBe(1);
		expect(heavy.lift).toBe(1);
		expect(heavy.pigment).toBeCloseTo(0.75, 6);
		expect(heavy.bands).toBeCloseTo(0.5, 6);
	});

	it("tells the shaders each style by its place, the intensity, and whether a selection is kept", () => {
		expect(SKETCHBOOK_FLOATS % 4).toBe(0);
		SKETCHBOOK_HATCH_STYLES.forEach((hatchStyle, place) => {
			const told = sketchbookUniforms({ ...SKETCHBOOK_DEFAULTS, hatchStyle }, frame);
			expect(told.length).toBe(SKETCHBOOK_FLOATS);
			expect(told[52]).toBe(place);
		});
		SKETCHBOOK_SHADING_STYLES.forEach((shadingStyle, place) => {
			expect(sketchbookUniforms({ ...SKETCHBOOK_DEFAULTS, shadingStyle }, frame)[53]).toBe(place);
		});
		const told = sketchbookUniforms({ ...SKETCHBOOK_DEFAULTS, intensity: 0.25 }, frame);
		expect(told[54]).toBe(0.25);
		expect(told[50]).toBe(0);
		expect(sketchbookUniforms(SKETCHBOOK_DEFAULTS, frame, true)[50]).toBe(1);
		// The frame's own view and projection, for the selection's boxes.
		expect(Array.from(told.subarray(56, 72))).toEqual(vp);
	});

	it("tells the shaders the lines' style by its place, and the defaults as they were drawn before there were any", () => {
		SKETCHBOOK_LINE_STYLES.forEach((lineStyle, place) => {
			expect(sketchbookUniforms({ ...SKETCHBOOK_DEFAULTS, lineStyle }, frame)[72]).toBe(place);
		});
		// At the defaults: a pen, the creases and the colour edges as they
		// are set, a fold's threshold its own, and a fold seen edge-on whole.
		const told = sketchbookUniforms(SKETCHBOOK_DEFAULTS, frame);
		expect(SKETCHBOOK_DEFAULTS.lineStyle).toBe("Ink");
		expect(SKETCHBOOK_DEFAULTS.hatchStyle).toBe("Crosshatch");
		expect(Array.from(told.subarray(36, 40))).toEqual(
			Array.from(new Float32Array([1.6, 0.4, 0.7, 0.25])),
		);
		expect(Array.from(told.subarray(72, 76))).toEqual([0, 1, 1, 1]);
		expect(told[52]).toBe(0);
		expect(sketchbookLineDetail(SKETCHBOOK_DEFAULTS)).toEqual({
			creases: SKETCHBOOK_DEFAULTS.creases,
			colorEdges: SKETCHBOOK_DEFAULTS.colorEdges,
			bend: 1,
			folds: 1,
		});
		// Thin parts drawn as any other: the eight taps more are not taken.
		expect(sketchbookUniforms({ ...SKETCHBOOK_DEFAULTS, thinParts: 0 }, frame)[74]).toBe(0);
	});

	it("draws no crease at LineDetail 0, and more of them past a half", () => {
		const none = sketchbookUniforms({ ...SKETCHBOOK_DEFAULTS, lineDetail: 0 }, frame);
		expect([none[38], none[39], none[75]]).toEqual([0, 0, 0]);
		expect(none[73]).toBeGreaterThan(1);
		const all = sketchbookUniforms({ ...SKETCHBOOK_DEFAULTS, lineDetail: 1 }, frame);
		expect(all[38]).toBe(1);
		expect(all[39]).toBe(0.5);
		expect(all[73]).toBeLessThan(1);
		expect(all[75]).toBe(1);
		// Each way from a half it moves steadily, and out of range is the range's end.
		let last = -1;
		for (let detail = 0; detail <= 1.001; detail += 0.125) {
			const { creases } = sketchbookLineDetail({ ...SKETCHBOOK_DEFAULTS, lineDetail: detail });
			expect(creases).toBeGreaterThan(last);
			last = creases;
		}
		expect(sketchbookLineDetail({ ...SKETCHBOOK_DEFAULTS, lineDetail: 9 })).toEqual(
			sketchbookLineDetail({ ...SKETCHBOOK_DEFAULTS, lineDetail: 1 }),
		);
	});

	it("keeps the strokes five and a half pixels apart or more in a small view", () => {
		expect(sketchbookUniforms(SKETCHBOOK_DEFAULTS, frame)[45]).toBe(7);
		const small = sketchbookUniforms(SKETCHBOOK_DEFAULTS, { ...frame, width: 640, height: 360 });
		// Its unit is a third of a pixel, so the spacing told is 16.5 of them.
		expect(small[45] * small[51]).toBeCloseTo(5.5, 5);
	});
});

describe("the sketchbook's paper", () => {
	const paper = sketchbookPaper();
	const n = SKETCHBOOK_PAPER_SIZE;
	const channel = (k: number) => {
		let sum = 0;
		let least = 255;
		let most = 0;
		for (let i = k; i < paper.length; i += 4) {
			sum += paper[i];
			least = Math.min(least, paper[i]);
			most = Math.max(most, paper[i]);
		}
		return { mean: sum / (n * n) / 255, least, most };
	};

	it("is four channels a texel, the same each time it is made", () => {
		expect(paper.length).toBe(n * n * 4);
		expect(sketchbookPaper()).toEqual(paper);
	});

	it("holds a tooth, a cloud and two noises, each about the middle and spread", () => {
		for (let k = 0; k < 4; k++) {
			const c = channel(k);
			expect(c.mean).toBeGreaterThan(0.35);
			expect(c.mean).toBeLessThan(0.65);
			expect(c.most - c.least).toBeGreaterThan(120);
		}
	});

	it("repeats with no seam: a texel's step across an edge is no more than within", () => {
		// The slow channels (cloud and the two noises): the step from the last
		// column round to the first, beside the largest step between neighbours inside.
		for (const k of [1, 2, 3]) {
			let across = 0;
			let within = 0;
			for (let y = 0; y < n; y++) {
				const row = y * n * 4 + k;
				across = Math.max(across, Math.abs(paper[row + (n - 1) * 4] - paper[row]));
				for (let x = 0; x + 1 < n; x++)
					within = Math.max(within, Math.abs(paper[row + (x + 1) * 4] - paper[row + x * 4]));
			}
			let down = 0;
			for (let x = 0; x < n; x++)
				down = Math.max(down, Math.abs(paper[(n - 1) * n * 4 + x * 4 + k] - paper[x * 4 + k]));
			expect(across).toBeLessThanOrEqual(within);
			expect(down).toBeLessThanOrEqual(within + 1);
		}
	});
});
