/**
 * A WeatherEffect (Roswaal's own, roswaalObjects.ts): its class and
 * settings, how the view reads and draws them (weather.ts), and why
 * Properties says one is not drawn. Its frames are drawn on Dawn in
 * tests/weathercapture.test.ts.
 */

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RoswaalIcon } from "../src/app/roswaalObjectsOn.jsx";
import {
	DOCS_WEATHER_COVER_LEVELS,
	DOCS_WEATHER_MORE_LEVELS,
} from "../src/core/docs/pages/roswaalObjects.js";
import { attributeEntries, encodeAttributes, encodeTags } from "../src/core/rbx/attributes.js";
import { blankPlace } from "../src/core/rbx/blankPlace.js";
import type { Prop, RbxInstance } from "../src/core/rbx/dom.js";
import {
	type EffectsView,
	effectNotDrawn,
	notDrawnText,
	weatherDoes,
} from "../src/core/rbx/roswaalDrawn.js";
import { settingGroups } from "../src/core/rbx/roswaalEdit.js";
import {
	explorerIconOf,
	ROSWAAL_CLASS_ATTRIBUTE,
	ROSWAAL_CLASSES,
	ROSWAAL_ICON,
	ROSWAAL_TAG,
	roswaalObject,
} from "../src/core/rbx/roswaalObjects.js";
import { effectsViewOf } from "../src/extensions/placeEditor/app/benchmark/effectGate.js";
import {
	featuresAtLevel,
	litFor,
} from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import {
	DRIP_AT,
	DRIP_RINGS,
	DRIP_STEP,
	RAIN_FALL,
	SNOW_FALL,
	WEATHER_BLOCK,
	WEATHER_COVER_BLOCK,
	WEATHER_COVER_FROM_LEVEL,
	WEATHER_COVER_TOUCH_LEVEL,
	WEATHER_DRIP_FINE_TOUCH_LEVEL,
	WEATHER_FROM_LEVEL,
	WEATHER_FS_GLSL,
	WEATHER_VS_GLSL,
	WEATHER_WGSL,
	weatherAtLevel,
	weatherBlock,
	weatherCount,
	weatherCoverBlock,
	weatherCovers,
	weatherDripping,
	weatherDrips,
	weatherFallLine,
	weatherFalls,
	weatherSplashes,
	weatherUnderDrawn,
	WEATHER_FARTHEST_LEVEL,
	WEATHER_MORE_FROM_LEVEL,
} from "../src/extensions/placeEditor/app/viewport/weather.js";
import {
	ROOF_BLOCK,
	ROOF_MAP,
	ROOF_MAP_WIDE,
	ROOF_PEEL,
	ROOF_SLACK,
	ROOF_UNDER_FS_GLSL,
	ROOF_UNDER_WGSL,
	ROOF_UP,
	ROOF_VS_GLSL,
	ROOF_WGSL,
	type RoofView,
	roofPeel,
	roofView,
} from "../src/extensions/placeEditor/app/viewport/weatherRoof.js";
import { mainSources } from "../src/extensions/placeEditor/app/viewport/webgl2.js";
import {
	cloudShaded,
	LIT_CLOUD_SHADE,
	LIT_GRID_ONCE,
	LIT_WEATHER,
	ownShader,
	placeShaderText,
	weathered,
	withPast,
} from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import { readLighting, type WeatherSettings } from "../src/extensions/placeEditor/core/lighting.js";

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

/** A WeatherEffect as Roswaal writes one, `attrs` beside its class. */
function weatherEffect(
	attrs: Record<string, { type: number; value: Uint8Array }> = {},
): RbxInstance {
	return {
		className: "Folder",
		name: "WeatherEffect",
		parent: null,
		children: [],
		service: false,
		props: new Map<string, Prop>([
			["Tags", { type: "String", value: encodeTags([ROSWAAL_TAG]) }],
			[
				"AttributesSerialize",
				{
					type: "String",
					value: encodeAttributes(
						Object.entries({ [ROSWAAL_CLASS_ATTRIBUTE]: text("WeatherEffect"), ...attrs }).map(
							([n, v]) => ({ name: n, ...v }),
						),
					),
				},
			],
		]),
	};
}

/** A blank place with GlobalWind and `effects` in Lighting. */
function place(wind: number[] | null, effects: RbxInstance[] = []) {
	const doc = blankPlace();
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const lighting = doc.roots.find((r) => r.className === "Lighting") as RbxInstance;
	if (wind) workspace.props.set("GlobalWind", { type: "Vector3", value: wind });
	for (const e of effects) {
		e.parent = lighting;
		lighting.children.push(e);
	}
	return doc;
}

const level21 = featuresAtLevel(21);
/** The weather as the view is given it: Roswaal's objects on, the preview as said. */
const drawn = (doc: ReturnType<typeof place>, preview: boolean, own = true) =>
	litFor(readLighting(doc), level21, own, own, preview).weather;

const ON = { roswaalObjects: true, sketchbookEffect: true };

describe("a WeatherEffect", () => {
	it("is offered under Lighting, applies within it, and wears Material Symbols' rainy", () => {
		const known = ROSWAAL_CLASSES.WeatherEffect;
		expect(known.offeredUnder).toEqual(["Lighting"]);
		expect(known.appliesWithin).toBe("Lighting");
		expect(explorerIconOf(known)).toBe(ROSWAAL_ICON);
		expect(known.settings.map((s) => [s.name, s.kind])).toEqual([
			["Enabled", "bool"],
			["Precipitation", "enum"],
			["Intensity", "number"],
			["Color", "color"],
			["Wind", "enum"],
			["Angle", "number"],
			["Direction", "number"],
			["Wetness", "number"],
			["SnowCover", "number"],
			["Splashes", "bool"],
			["EdgeDrips", "bool"],
			["DripAmount", "number"],
		]);
		const groups = settingGroups(known);
		expect(groups.map((g) => g.category)).toEqual(["Effect", "Precipitation", "Wind", "Surfaces"]);
		expect(groups.flatMap((g) => g.settings.map((s) => s.name)).sort()).toEqual(
			known.settings.map((s) => s.name).sort(),
		);
		const html = renderToStaticMarkup(
			createElement(RoswaalIcon, { of: "WeatherEffect", size: 20 }),
		);
		expect(html).toContain("roswaal-class-icon");
		expect(html).toContain('data-purpose="light"');
		expect(html).toContain("M558-83q");
	});

	it("reads its settings: rain at a half by default, surfaces dry", () => {
		const values = roswaalObject(weatherEffect())!.values;
		expect(values).toMatchObject({
			Enabled: true,
			Precipitation: "Rain",
			Intensity: 0.5,
			Color: [255, 255, 255],
			Wind: "Preview",
			Angle: 0,
			Direction: 0,
			Wetness: 0,
			SnowCover: 0,
			Splashes: true,
			EdgeDrips: true,
			DripAmount: 0.5,
		});
		const w = drawn(place(null, [weatherEffect()]), false)!;
		expect(w.precipitation).toBe("Rain");
		expect(w.slant).toEqual([0, 0]);
		expect(weatherFalls(w)).toBe(true);
		expect(weatherCovers(w)).toBe(false);
		// Angle towards Direction: tan 45° along +Z at 90.
		const slanted = drawn(
			place(null, [weatherEffect({ Angle: double(45), Direction: double(90) })]),
			false,
		)!;
		expect(slanted.slant[0]).toBeCloseTo(0, 6);
		expect(slanted.slant[1]).toBeCloseTo(1, 6);
		// Color in linear light.
		const c3 = new Uint8Array(12);
		const dv = new DataView(c3.buffer);
		[1, 0.5, 0].forEach((v, k) => {
			dv.setFloat32(k * 4, v, true);
		});
		const tinted = drawn(
			place(null, [weatherEffect({ Color: { type: 0x0f, value: c3 } })]),
			false,
		)!;
		expect(tinted.colour[0]).toBeCloseTo(1, 5);
		expect(tinted.colour[1]).toBeCloseTo(0.2158, 3);
		expect(tinted.colour[2]).toBe(0);
	});

	it("is left out without Roswaal's objects, and with none in the place", () => {
		expect(drawn(place(null, [weatherEffect()]), false, false)).toBeUndefined();
		expect(drawn(place(null), false)).toBeUndefined();
		// The first enabled one is drawn.
		const off = weatherEffect({ Enabled: bool(false), Precipitation: text("Snow") });
		expect(drawn(place(null, [off, weatherEffect()]), false)?.precipitation).toBe("Rain");
	});

	it("drips at its defaults, EdgeDrips and DripAmount never set: rain and some Wetness are enough", () => {
		const effect = weatherEffect({ Wetness: double(0.5) });
		const stored = attributeEntries(effect.props.get("AttributesSerialize")!.value as Uint8Array)!;
		expect(stored.map((e) => e.name).sort()).toEqual([ROSWAAL_CLASS_ATTRIBUTE, "Wetness"].sort());
		expect(roswaalObject(effect)!.values).toMatchObject({
			Splashes: true,
			EdgeDrips: true,
			DripAmount: 0.5,
		});
		const w = drawn(place(null, [effect]), false)!;
		expect(w).toMatchObject({ splashes: true, edgeDrips: true, dripAmount: 0.5, wetness: 0.5 });
		expect(weatherDripping(w)).toBe(true);
		expect(weatherSplashes(w)).toBe(true);
		// Drawn from the first level that draws the surfaces, on either device.
		for (const [level, touch] of [
			[WEATHER_COVER_TOUCH_LEVEL, true],
			[WEATHER_COVER_FROM_LEVEL, false],
		] as const) {
			const q = weatherAtLevel(level, touch)!;
			const line = weatherFallLine(w, q);
			const roof = roofView(line.fall, line.reach, [0, 5, 0], null, false, line.texels);
			expect(weatherDrips(w, q, roof, 0), `${level} ${touch}`).not.toBeNull();
		}
		// Dry, none.
		expect(weatherDripping(drawn(place(null, [weatherEffect()]), false))).toBe(false);
	});

	it("is blown by GlobalWind as a CloudEffect's clouds are: Preview with the preview, Always without, Off never", () => {
		const wind = [20, 0, 10];
		const blown = (mode: string, preview: boolean) =>
			drawn(place(wind, [weatherEffect({ Wind: text(mode) })]), preview)?.blown;
		expect(blown("Preview", false)).toEqual([0, 0]);
		expect(blown("Preview", true)).toEqual([20, 10]);
		expect(blown("Always", false)).toEqual([20, 10]);
		expect(blown("Off", true)).toEqual([0, 0]);
	});
});

describe("what falls", () => {
	const rain: WeatherSettings = {
		precipitation: "Rain",
		intensity: 1,
		colour: [1, 1, 1],
		wind: "Off",
		slant: [0, 0],
		wetness: 0,
		snowCover: 0,
		splashes: true,
		edgeDrips: true,
		dripAmount: 0.5,
		globalWind: [0, 0],
		blown: [0, 0],
	};
	const lit = readLighting(place(null));
	const view = {
		viewProj: new Float32Array(16),
		eye: [0, 5, 0],
		right: [1, 0, 0],
		up: [0, 1, 0],
		height: 1080,
		fovY: (70 * Math.PI) / 180,
	};

	it("is drawn from Level 1, fewer and nearer on a touch screen; the surfaces from Level 10, 13 on one", () => {
		expect(WEATHER_FROM_LEVEL).toBe(1);
		expect(weatherAtLevel(0, false)).toBeNull();
		const at = (level: number, touch = false) => weatherAtLevel(level, touch)!;
		expect(at(1).cover).toBe(false);
		expect(at(WEATHER_COVER_FROM_LEVEL - 1).cover).toBe(false);
		expect(at(WEATHER_COVER_FROM_LEVEL).cover).toBe(true);
		expect(at(WEATHER_COVER_FROM_LEVEL, true).cover).toBe(false);
		expect(at(WEATHER_COVER_TOUCH_LEVEL, true).cover).toBe(true);
		expect(at(21, true).most).toBe(at(21).most / 2);
		expect(at(21, true).reach).toBeLessThan(at(21).reach);
		for (let level = 2; level <= 25; level++)
			expect(at(level).most).toBeGreaterThanOrEqual(at(level - 1).most);
		// The documentation's levels are the view's.
		expect(DOCS_WEATHER_COVER_LEVELS).toEqual([
			WEATHER_COVER_FROM_LEVEL,
			WEATHER_COVER_TOUCH_LEVEL,
		]);
		expect(DOCS_WEATHER_MORE_LEVELS).toEqual([WEATHER_MORE_FROM_LEVEL, WEATHER_FARTHEST_LEVEL]);
		// Properties' level is the view's.
		expect(
			effectsViewOf("WebGL2", { level: 1, auto: false }, level21).fromLevel.WeatherEffect,
		).toBe(WEATHER_FROM_LEVEL);
	});

	it("is as many as Intensity says, snow and sleet fewer, none with nothing falling", () => {
		const q = weatherAtLevel(21, false)!;
		expect(weatherCount(rain, q)).toBe(q.most);
		expect(weatherCount({ ...rain, intensity: 0.25 }, q)).toBe(Math.round(q.most / 4));
		expect(weatherCount({ ...rain, precipitation: "Snow" }, q)).toBe(Math.round(q.most * 0.6));
		expect(weatherCount({ ...rain, precipitation: "Sleet" }, q)).toBe(Math.round(q.most * 0.8));
		expect(weatherCount({ ...rain, precipitation: "None" }, q)).toBe(0);
		expect(weatherCount({ ...rain, intensity: 0 }, q)).toBe(0);
	});

	it("falls straight down still, at its slant without wind, with the wind blowing, never past 70°", () => {
		const q = weatherAtLevel(21, false)!;
		const words = (w: WeatherSettings) => weatherBlock(w, q, lit, view, 12.5, null);
		const still = words(rain);
		expect(still.length).toBe(WEATHER_BLOCK);
		expect([...still.subarray(20, 23)]).toEqual([0, -RAIN_FALL, 0]);
		expect(still[19]).toBeCloseTo(12.5, 5);
		// Wrapped within a float's room.
		expect(words(rain).subarray(19, 20)[0]).toBeLessThan(600);
		expect(weatherBlock(rain, q, lit, view, 612.5, null)[19]).toBeCloseTo(12.5, 3);
		const slanted = words({ ...rain, slant: [1, 0] });
		expect(slanted[20]).toBeCloseTo(RAIN_FALL, 4);
		const blown = words({ ...rain, blown: [10, 0], slant: [1, 0] });
		expect(blown[20]).toBeCloseTo(6, 4);
		const gale = words({ ...rain, blown: [1000, 0] });
		expect(Math.atan2(gale[20], -gale[21]) * (180 / Math.PI)).toBeCloseTo(70, 3);
		// Snow: its own, slower fall, as the second kind.
		const snow = words({ ...rain, precipitation: "Snow" });
		expect(snow[27]).toBe(1);
		expect(snow[25]).toBeCloseTo(-SNOW_FALL, 5);
		// Its cube is nearer than rain's.
		expect(snow[28]).toBeLessThan(still[28]);
		// No ink but on a page.
		expect(still[51]).toBe(0);
		expect(weatherBlock(rain, q, lit, view, 0, [0.1, 0.1, 0.1])[51]).toBe(1);
	});

	it("looks for a roof along its fall: a wind's slant, sleet's between its two, as far as its level draws", () => {
		const q = weatherAtLevel(21, false)!;
		expect(weatherFallLine(rain, q).fall).toEqual([0, -RAIN_FALL, 0]);
		expect(weatherFallLine(rain, q).reach).toBeCloseTo(q.reach * 0.6, 6);
		const lean = (kind: WeatherSettings["precipitation"]) => {
			const { fall } = weatherFallLine({ ...rain, precipitation: kind, blown: [20, 0] }, q);
			return fall[0] / -fall[1];
		};
		expect(lean("Rain")).toBeCloseTo(12 / RAIN_FALL, 6);
		expect(lean("Sleet")).toBeGreaterThan(lean("Rain"));
		expect(lean("Sleet")).toBeLessThan(lean("Snow"));
	});

	describe("the map of what lies over it", () => {
		/** Where a point is across, along and down the map, 0 to 1, from its words. */
		const place = (v: RoofView, p: number[]) =>
			[0, 4, 8].map(
				(o) => v.words[o] * p[0] + v.words[o + 1] * p[1] + v.words[o + 2] * p[2] + v.words[o + 3],
			);

		it("holds one line of the fall in one texel, its depth studs along it, in both clip spaces", () => {
			const fall = [12, -34, 5];
			const eye = [120, 40, -310];
			const l = Math.hypot(...fall);
			for (const gl of [false, true]) {
				const v = roofView(fall, 33, eye, null, gl);
				expect(v.words.length).toBe(ROOF_BLOCK);
				const p = [130, 45, -300];
				const down = p.map((x, k) => x + (fall[k] / l) * 20);
				const [a, b] = [place(v, p), place(v, down)];
				expect(b[0]).toBeCloseTo(a[0], 5);
				expect(b[1]).toBeCloseTo(a[1], 5);
				expect((b[2] - a[2]) * v.words[12]).toBeCloseTo(20, 2);
				// The eye near its middle, a roof looked for ROOF_UP studs up the way.
				const at = place(v, eye);
				expect(at[0]).toBeCloseTo(0.5, 1);
				expect(at[2] * v.words[12]).toBeCloseTo(ROOF_UP, 2);
				// The view it is drawn with puts a point at the texel it is read from.
				const clip = [0, 1, 2].map(
					(r) =>
						v.viewProj[r] * p[0] +
						v.viewProj[4 + r] * p[1] +
						v.viewProj[8 + r] * p[2] +
						v.viewProj[12 + r],
				);
				expect(clip[0]).toBeCloseTo(a[0] * 2 - 1, 5);
				expect(clip[1]).toBeCloseTo(gl ? a[1] * 2 - 1 : 1 - a[1] * 2, 5);
				expect(clip[2]).toBeCloseTo(gl ? a[2] * 2 - 1 : a[2], 5);
			}
		});

		it("is kept until the eye has gone on, the wind turned or the reach changed, and moves by whole texels", () => {
			const fall = [0, -34, 0];
			const was = roofView(fall, 33, [3, 10, 4], null);
			expect(roofView(fall, 33, [3 + ROOF_SLACK - 1, 10, 4], was)).toBe(was);
			expect(roofView(fall, 33, [3, 10 + ROOF_SLACK + 1, 4], was)).not.toBe(was);
			expect(roofView([5, -34, 0], 33, [3, 10, 4], was)).not.toBe(was);
			expect(roofView(fall, 20, [3, 10, 4], was)).not.toBe(was);
			const on = roofView(fall, 33, [31.7, 10, -9.3], was);
			expect(on).not.toBe(was);
			for (const k of [0, 1]) {
				const steps = ((on.at[k] - was.at[k]) / on.size) * ROOF_MAP;
				expect(Math.abs(steps - Math.round(steps))).toBeLessThan(1e-6);
			}
		});

		it("is drawn of every part but one all but clear, and read once by each corner in both renderers", () => {
			for (const t of [ROOF_WGSL, ROOF_VS_GLSL]) {
				expect(t).toContain("colour.a < 0.098");
				// CastShadow off (NO_SHADOW, in a row's look) is not asked: it stops rain all the same.
				expect(t).not.toContain("look");
			}
			// Once by the falling. By a drip: its cell and the next across and along; and from
			// Level 22, in a coarse cell, two more each way to tell a step from a slope; under an
			// edge, the map under at its higher side; where those show no
			// edge, the same three in the map under it and two places in from that edge in
			// both maps: each read once, in no loop.
			const drip = (t: string, from: string) =>
				t.slice(t.indexOf(from), t.indexOf("\n}\n", t.indexOf(from)));
			const reads = (t: string, call: string) => t.split(call).length - 1;
			const wgslDrip = drip(WEATHER_WGSL, "fn weatherDrip(");
			const glslDrip = drip(WEATHER_VS_GLSL, "void weatherDrip(");
			expect(reads(WEATHER_WGSL, "textureLoad(") - reads(wgslDrip, "textureLoad(")).toBe(1);
			expect(reads(WEATHER_VS_GLSL, "texelFetch(") - reads(glslDrip, "texelFetch(")).toBe(1);
			expect(reads(wgslDrip, "textureLoad(roofMap")).toBe(9);
			expect(reads(wgslDrip, "textureLoad(roofUnder")).toBe(6);
			expect(reads(glslDrip, "texelFetch(roofMap")).toBe(9);
			expect(reads(glslDrip, "texelFetch(roofUnder")).toBe(6);
			for (const t of [wgslDrip, glslDrip, drip(WEATHER_WGSL, "fn weatherRing(")])
				expect(t).not.toMatch(/\b(for|while|loop)\b/);
			// The map under the first: one read of the first a pixel, what is less than ROOF_PEEL under it left out.
			expect(reads(ROOF_UNDER_WGSL, "textureLoad(")).toBe(1);
			expect(reads(ROOF_UNDER_FS_GLSL, "texelFetch(")).toBe(1);
			for (const t of [ROOF_UNDER_WGSL, ROOF_UNDER_FS_GLSL]) expect(t).toContain("discard");
			const wide = roofView([0, -34, 0], 33, [0, 5, 0], null, false, ROOF_MAP_WIDE);
			expect(roofPeel(wide) * wide.words[12]).toBeCloseTo(ROOF_PEEL, 6);
			expect(wide.words[14]).toBe(ROOF_MAP_WIDE);
			const q = weatherAtLevel(21, false)!;
			const none = weatherBlock(rain, q, lit, view, 0, null);
			const { fall, reach } = weatherFallLine(rain, q);
			const roofed = weatherBlock(
				rain,
				q,
				lit,
				view,
				0,
				null,
				roofView(fall, reach, view.eye, null),
			);
			// The word that says there is a map to read.
			expect(none[DRIP_AT - 3]).toBe(0);
			expect(roofed[DRIP_AT - 3]).toBe(1);
			// And its texels a side, which the shaders read it by.
			expect(roofed[DRIP_AT - 2]).toBe(ROOF_MAP);
		});

		it("is twice the texels over twice the span from Level 22, each texel as wide, only while rain drips", () => {
			const wet: WeatherSettings = { ...rain, wetness: 1 };
			for (const touch of [false, true]) {
				const old = weatherAtLevel(21, touch)!;
				const more = weatherAtLevel(WEATHER_MORE_FROM_LEVEL, touch)!;
				expect(weatherFallLine(wet, old).texels).toBe(ROOF_MAP);
				const line = weatherFallLine(wet, more);
				expect(line.texels).toBe(ROOF_MAP_WIDE);
				const near = roofView(line.fall, weatherFallLine(rain, more).reach, view.eye, null);
				const far = roofView(line.fall, line.reach, view.eye, null, false, line.texels);
				expect(far.size / far.texels).toBeCloseTo(near.size / near.texels, 9);
				// Not for snow, nor without Wetness or with EdgeDrips off: the map as it was.
				for (const w of [
					{ ...wet, precipitation: "Snow" as const },
					rain,
					{ ...wet, edgeDrips: false },
				]) {
					expect(weatherFallLine(w, more).texels).toBe(ROOF_MAP);
					expect(weatherUnderDrawn(w, more)).toBe(false);
				}
				expect(weatherUnderDrawn(wet, more)).toBe(true);
				expect(weatherUnderDrawn(wet, old)).toBe(false);
			}
		});
	});

	describe("rain off edges", () => {
		const wet: WeatherSettings = { ...rain, wetness: 1 };
		const q = weatherAtLevel(21, false)!;
		const { fall, reach } = weatherFallLine(wet, q);
		const roof = roofView(fall, reach, view.eye, null);

		it("drips with rain or sleet falling, EdgeDrips on, some DripAmount and some Wetness", () => {
			expect(weatherDripping(wet)).toBe(true);
			expect(weatherDripping({ ...wet, precipitation: "Sleet" })).toBe(true);
			expect(weatherDripping(rain)).toBe(false);
			expect(weatherDripping({ ...wet, edgeDrips: false })).toBe(false);
			expect(weatherDripping({ ...wet, dripAmount: 0 })).toBe(false);
			expect(weatherDripping({ ...wet, precipitation: "Snow" })).toBe(false);
			expect(weatherDripping({ ...wet, precipitation: "None" })).toBe(false);
			expect(weatherDripping({ ...wet, intensity: 0 })).toBe(false);
			expect(DRIP_STEP).toBeGreaterThan(1);
		});

		it("is drawn where the surfaces are, two from a cell of a texel, of four on a touch screen (nine below Level 19), half its streaks at most", () => {
			const at = (level: number, touch = false) => weatherAtLevel(level, touch)!;
			for (let level = 1; level <= 25; level++)
				for (const touch of [false, true]) {
					const one = at(level, touch);
					expect(one.drips > 0, `${level} ${touch}`).toBe(one.cover);
					expect(one.dripStride).toBe(!touch ? 1 : level >= WEATHER_DRIP_FINE_TOUCH_LEVEL ? 2 : 3);
					// Two drips a cell.
					if (touch) expect(one.drips * 2).toBeLessThanOrEqual(one.most / 2);
					else expect(one.drips).toBeLessThanOrEqual(one.most);
				}
			expect(weatherDrips(wet, at(9), roof, 100)).toBeNull();
			expect(weatherDrips(wet, at(13, true), roof, 100)).not.toBeNull();
			for (const level of [10, 19, 22, 25])
				for (const touch of [false, true]) {
					const one = at(level, touch);
					if (!one.cover) continue;
					const line = weatherFallLine(wet, one);
					const d = weatherDrips(wet, one, roofView(line.fall, line.reach, view.eye, null), 7)!;
					expect(d.first).toBe(7);
					expect(d.count).toBe(d.side * d.side * 2);
					expect(d.count).toBeLessThanOrEqual(one.drips * 2);
					expect(d.radius).toBeGreaterThan(6);
					expect(d.radius).toBeLessThanOrEqual(line.reach);
				}
		});

		it("draws none without the map, with snow or EdgeDrips off, and writes no words then", () => {
			expect(weatherDrips(wet, q, null, 0)).toBeNull();
			expect(weatherDrips({ ...wet, precipitation: "Snow" }, q, roof, 0)).toBeNull();
			expect(weatherDrips({ ...wet, edgeDrips: false }, q, roof, 0)).toBeNull();
			const none = weatherBlock(wet, q, lit, view, 0, null, roof);
			expect([...none.subarray(DRIP_AT)].every((v) => v === 0)).toBe(true);
			const d = weatherDrips(wet, q, roof, 123)!;
			const words = weatherBlock(wet, q, lit, view, 0, null, roof, d).subarray(DRIP_AT);
			expect(words.length).toBe(WEATHER_BLOCK - DRIP_AT);
			expect([...words.subarray(0, 3)]).toEqual([123, d.side, d.stride]);
			expect(words[3]).toBeGreaterThan(0);
			expect(words[3]).toBeLessThanOrEqual(1);
			// More of the edges drip with more DripAmount, Intensity and Wetness.
			const share = (w: WeatherSettings) =>
				weatherBlock(w, q, lit, view, 0, null, roof, d)[DRIP_AT + 3];
			expect(share({ ...wet, dripAmount: 0.2 })).toBeLessThan(share(wet));
			expect(share({ ...wet, intensity: 0.2 })).toBeLessThan(share(wet));
			expect(share({ ...wet, wetness: 0.2 })).toBeLessThan(share(wet));
		});

		it("drips from Level 13 on a touch screen and Level 10 on a computer, most of the way to its reach, in no more of them", () => {
			for (const touch of [false, true])
				for (let level = 1; level <= 25; level++) {
					const q = weatherAtLevel(level, touch)!;
					const from = touch ? WEATHER_COVER_TOUCH_LEVEL : WEATHER_COVER_FROM_LEVEL;
					for (const w of [wet, { ...wet, precipitation: "Sleet" as const }]) {
						const line = weatherFallLine(w, q);
						const r = roofView(line.fall, line.reach, view.eye, null, false, line.texels);
						const d = weatherDrips(w, q, r, 0);
						const at = `${w.precipitation} Level ${level}${touch ? " touch" : ""}`;
						expect(!!d, at).toBe(level >= from);
						if (!d || level >= WEATHER_MORE_FROM_LEVEL) continue;
						// Most of the way to their share of the falling's reach (DRIP_SHARE, three
						// quarters), which the map holds: a touch screen's cells of two texels
						// reached little more than half of it below Level 19.
						expect(d.radius, at).toBeGreaterThanOrEqual(line.reach * 0.75 * 0.8);
						expect(d.radius, at).toBeLessThanOrEqual(line.reach);
						// No more of them than the level's cells of its finest size would be.
						expect(d.count, at).toBeLessThanOrEqual(Math.floor(Math.sqrt(q.drips)) ** 2 * 2);
					}
				}
			expect(WEATHER_DRIP_FINE_TOUCH_LEVEL).toBeGreaterThan(WEATHER_COVER_TOUCH_LEVEL);
			expect(WEATHER_DRIP_FINE_TOUCH_LEVEL).toBeLessThan(WEATHER_MORE_FROM_LEVEL);
		});

		it("reaches farther from Level 22 in coarser rings, and off a lower roof's edge; at Level 21 as it was", () => {
			const at = (level: number, touch = false) => weatherAtLevel(level, touch)!;
			for (const touch of [false, true])
				for (let level = 1; level <= 25; level++) {
					const one = at(level, touch);
					const more = level >= WEATHER_MORE_FROM_LEVEL;
					expect(one.under, `${level}`).toBe(more);
					expect(one.pools, `${level}`).toBe(more);
					expect(one.mapTexels).toBe(more ? ROOF_MAP_WIDE : ROOF_MAP);
					expect(one.dripRings.length).toBe(
						!more ? 0 : level >= WEATHER_FARTHEST_LEVEL ? DRIP_RINGS : 1,
					);
				}
			expect(at(22).dripRings).toEqual([50]);
			expect(at(25).dripRings).toEqual([50, 75]);
			expect(at(25, true).dripRings).toEqual([40, 60]);
			// Level 21's drips and words are as they were: no rings, no map under.
			const old = at(21);
			const line = weatherFallLine(wet, old);
			const r21 = roofView(line.fall, line.reach, view.eye, null);
			const d21 = weatherDrips(wet, old, r21, 9)!;
			expect(d21.rings).toEqual([]);
			expect(d21.under).toBe(false);
			expect(d21.count).toBe(d21.side * d21.side * 2);
			const words = weatherBlock(wet, old, lit, view, 0, null, r21, d21);
			expect([...words.subarray(DRIP_AT + 11)].every((v) => v === 0)).toBe(true);
			for (const [level, touch] of [
				[22, false],
				[25, false],
				[22, true],
				[25, true],
			] as const) {
				const q = at(level, touch);
				const l = weatherFallLine(wet, q);
				const r = roofView(l.fall, l.reach, view.eye, null, false, l.texels);
				const d = weatherDrips(wet, q, r, 100)!;
				const texel = r.size / r.texels;
				expect(d.under).toBe(true);
				expect(d.rings.length).toBe(q.dripRings.length);
				expect(d.side % 4).toBe(0);
				// Each ring's hole is the window or ring inside it, its cells twice as wide.
				let inside = { side: d.side, stride: d.stride };
				let instances = d.side * d.side * 2;
				for (const ring of d.rings) {
					expect(ring.stride).toBe(inside.stride * 2);
					expect(ring.hole * ring.stride).toBe(inside.side * inside.stride);
					expect((ring.side - ring.hole) % 2).toBe(0);
					expect(ring.first).toBe(instances);
					instances +=
						(ring.side * ring.side - ring.hole * ring.hole) * 2 * (ring.stride / d.stride);
					inside = ring;
				}
				expect(d.count).toBe(instances);
				// As far as the level says, within the map wherever the eye is in its slack.
				expect(d.radius).toBe(Math.min(q.dripRings.at(-1)!, r.size / 2 - ROOF_SLACK - 1));
				const last = d.rings.at(-1)!;
				expect((last.side * last.stride * texel) / 2).toBeGreaterThanOrEqual(d.radius);
				// The words: a lower roof's, and each ring's, round one texel of the coarsest's cells.
				const w = weatherBlock(wet, q, lit, view, 0, null, r, d).subarray(DRIP_AT);
				expect(w[11]).toBe(1);
				expect(w[12]).toBe(Math.round(3 / texel));
				expect(w[13]).toBe(Math.round(7 / texel));
				expect([...w.subarray(16, 20)]).toEqual([
					d.rings[0].first,
					d.rings[0].side,
					d.rings[0].hole,
					d.rings[0].stride,
				]);
				const middle = (k: number, side: number, stride: number) =>
					w[k] + w[6 + (k % 2)] + (side / 2) * stride;
				const inner = middle(4, d.side, d.stride);
				const coarsest = last.stride;
				expect(inner % coarsest).toBe(0);
				expect(middle(24, d.rings[0].side, d.rings[0].stride)).toBe(inner);
				if (d.rings[1]) expect(middle(26, d.rings[1].side, d.rings[1].stride)).toBe(inner);
			}
		});

		it("lays a ring's cells, as weatherRing does, each once and none in its hole", () => {
			// weatherRing's arithmetic, as its WGSL has it.
			const ringCell = (m: number, side: number, hole: number) => {
				const o = (side - hole) / 2;
				const band = o * side;
				if (m < band) return [m % side, Math.floor(m / side)];
				if (m < 2 * band) {
					const q = m - band;
					return [q % side, o + hole + Math.floor(q / side)];
				}
				const q = m - 2 * band;
				const w = Math.max(2 * o, 1);
				const c = q % w;
				return [c >= o ? c + hole : c, o + Math.floor(q / w)];
			};
			expect(WEATHER_WGSL).toContain("fn weatherRing(m: u32, side: u32, hole: u32) -> vec2i {");
			for (const [side, hole] of [
				[8, 4],
				[144, 74],
				[108, 72],
				[12, 0],
			]) {
				const seen = new Set<string>();
				const o = (side - hole) / 2;
				for (let m = 0; m < side * side - hole * hole; m++) {
					const [x, y] = ringCell(m, side, hole);
					expect(x >= 0 && x < side && y >= 0 && y < side).toBe(true);
					expect(x >= o && x < o + hole && y >= o && y < o + hole).toBe(false);
					seen.add(`${x},${y}`);
				}
				expect(seen.size).toBe(side * side - hole * hole);
			}
		});

		it("keeps each cell's place in the world however the map is drawn again round the eye", () => {
			// The window's first texel in the world: the map's first and the window's in it.
			const first = (eye: number[], was: RoofView | null) => {
				const r = roofView(fall, reach, eye, was);
				const d = weatherDrips(wet, q, r, 0)!;
				const w = weatherBlock(wet, q, lit, { ...view, eye }, 0, null, r, d);
				return { r, world: [w[DRIP_AT + 4] + w[DRIP_AT + 6], w[DRIP_AT + 5] + w[DRIP_AT + 7]] };
			};
			const a = first([0, 5, 0], null);
			// Moved within the map's slack, and past it: the map drawn round another eye.
			const near = first([0.4, 5, 0.3], a.r);
			expect(near.r).toBe(a.r);
			const far = first([0.4 + ROOF_SLACK * 3, 5, 0.3], a.r);
			expect(far.r).not.toBe(a.r);
			const again = first([0.4, 5, 0.3], far.r);
			expect(again.r).not.toBe(a.r);
			expect(again.world).toEqual(near.world);
			for (const v of [...again.world, ...near.world]) expect(Number.isInteger(v)).toBe(true);
		});
	});

	it("rings wet surfaces only with rain or sleet falling, Splashes on and some Wetness", () => {
		const wet = { ...rain, wetness: 1 };
		expect(weatherSplashes(wet)).toBe(true);
		expect(weatherSplashes(rain)).toBe(false);
		expect(weatherSplashes({ ...wet, splashes: false })).toBe(false);
		expect(weatherSplashes({ ...wet, precipitation: "Snow" })).toBe(false);
		expect(weatherSplashes({ ...wet, precipitation: "None" })).toBe(false);
		const block = weatherCoverBlock(wet, 3);
		expect(block.length).toBe(WEATHER_COVER_BLOCK);
		// Deep puddles from Level 22 alone.
		expect(block[10]).toBe(0);
		expect(weatherCoverBlock(wet, 3, null, weatherAtLevel(21, false))[10]).toBe(0);
		expect(weatherCoverBlock(wet, 3, null, weatherAtLevel(22, false))[10]).toBe(1);
		expect(weatherCoverBlock(wet, 3, null, weatherAtLevel(22, true))[10]).toBe(1);
		expect(block[0]).toBe(1);
		expect(block[2]).toBeGreaterThan(0);
		expect(weatherCoverBlock({ ...wet, precipitation: "None" }, 3)[2]).toBe(0);
	});
});

describe("its shaders", () => {
	it("leave the place's shader as it is, and wet and whiten surface() in pipelines built for them", () => {
		expect(placeShaderText(false)).not.toContain("weather");
		const own = ownShader(false, false, false, false, true);
		expect(own).toContain("weather: array<vec4f, 4>");
		// The clouds' shadows' room (the Clouds' words and a CloudLayer's) kept before the weather's words, read or not.
		expect(own).toContain("cloudShade: array<vec4f, 6>,\n\tweather: array<vec4f, 4>,\n};");
		expect(own.split("weatherCover(i.world, n, v, vis, d)").length - 1).toBe(1);
		expect(own).toContain("reflect(-v, normalize(n + weatherBend))");
		expect(own).toContain("* (1.0 - weatherSnow)");
		// A puddle's mirror reads the cube nearer, by how much of a deep puddle it is.
		expect(own.split("weatherSeen(i.world, r, vis)").length - 1).toBe(1);
		expect(own).toContain(
			"let radius = mix(max(300.0, length(o) + 50.0), length(o) + 24.0, weatherNearNow);",
		);
		expect(placeShaderText(false)).not.toContain("weatherNearNow");
		// With the clouds' shadows and an SSREffect's too.
		const all = ownShader(true, true, true, true, true);
		expect(all).toContain("cloudShadeAt(i.world)");
		expect(all).toContain("ssrSeen");
		expect(all.split("weather: array<vec4f, 4>").length - 1).toBe(1);
		// One more texture read, of the see-through roofs over it: its patches are worked out.
		const reads = (t: string) => t.split("textureSample").length - 1;
		expect(reads(own)).toBe(reads(ownShader(false, false, false, false)) + 1);
		// WebGL2's main program the same way.
		expect(mainSources(0x7fffffff).fs).not.toContain("weatherCover");
		const gl = mainSources(0x7fffffff, true, true, true).fs;
		expect(gl.split("weatherCover(world, n, v, vis, d)").length - 1).toBe(1);
		expect(gl.split("weatherSeen(world, r, vis)").length - 1).toBe(1);
		expect(gl.indexOf("float weatherNearNow = 0.0;")).toBeLessThan(gl.indexOf("vec4 sceneSees("));
		expect(gl).toContain(
			"float radius = mix(max(300.0, length(o) + 50.0), length(o) + 24.0, weatherNearNow);",
		);
		expect(gl).toContain("#define TERRAIN");
		expect(gl).toContain("cloudShadeAt(");
		// Its function after the noise it reads.
		expect(gl.indexOf("vec4 weatherCover(")).toBeGreaterThan(gl.indexOf("float noise2(vec2 p)"));
	});

	it("are asked for with a light in the grid too, whose switch is the top bit of the others", () => {
		for (const bits of [5, LIT_GRID_ONCE | 5]) {
			const both = withPast(bits, LIT_CLOUD_SHADE + LIT_WEATHER);
			const [shade, weather] = [withPast(bits, LIT_CLOUD_SHADE), withPast(bits, LIT_WEATHER)];
			expect([both, shade, weather, bits].map(cloudShaded)).toEqual([true, true, false, false]);
			expect([both, shade, weather, bits].map(weathered)).toEqual([true, false, true, false]);
			// The switches themselves read as they were.
			for (const key of [both, shade, weather]) expect(key | 0).toBe(bits | 0);
			expect(withPast(bits, 0)).toBe(bits);
		}
	});

	it("draw what falls in both renderers, and as ink on a page", () => {
		expect(WEATHER_WGSL).toContain("@vertex fn vsWeather");
		expect(WEATHER_WGSL).toContain("@fragment fn fsWeather(");
		expect(WEATHER_WGSL).toContain("@fragment fn fsWeatherInk(");
		expect(WEATHER_VS_GLSL).toContain("gl_InstanceID");
		expect(WEATHER_FS_GLSL).toContain("gl_FragDepth");
	});
});

describe("why a WeatherEffect is not drawn", () => {
	const VIEW: EffectsView = {
		backend: "WebGL2",
		level: 1,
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
	it("says when nothing falls and no surface is wet or white; drawn by WebGL2 from Level 1", () => {
		const values = roswaalObject(weatherEffect())!.values;
		expect(weatherDoes(values)).toBe(true);
		expect(effectNotDrawn("WeatherEffect", ON, VIEW, { values, within: "Lighting" })).toBeNull();
		const none = { ...values, Precipitation: "None" };
		const why = effectNotDrawn("WeatherEffect", ON, VIEW, { values: none });
		expect(notDrawnText("WeatherEffect", why!)).toBe(
			"Not drawn: nothing falls, and no surface is wet or under snow.",
		);
		// Intensity 0 with Wetness: drawn, its surfaces.
		expect(
			effectNotDrawn("WeatherEffect", ON, VIEW, {
				values: { ...values, Intensity: 0, Wetness: 0.5 },
			}),
		).toBeNull();
		expect(effectNotDrawn("WeatherEffect", ON, { ...VIEW, level: 0 }, { values })?.why).toBe(
			"level",
		);
		expect(effectNotDrawn("WeatherEffect", { ...ON, roswaalObjects: false }, VIEW)?.why).toBe(
			"roswaalObjects",
		);
		expect(
			notDrawnText(
				"WeatherEffect",
				effectNotDrawn("WeatherEffect", ON, VIEW, { values, within: "Workspace" })!,
			),
		).toBe("Not drawn outside Lighting. Move it into Lighting.");
	});
});
