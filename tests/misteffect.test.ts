/**
 * A MistEffect (Roswaal's own, roswaalObjects.ts; viewport/mist.ts): the
 * class as Properties and the docs list it, why one is not drawn, what the
 * view is given (mistAsDrawn: the wisps' wind), and the mist's arithmetic,
 * which the shaders share: the smooth step's closed-form integral against a
 * march along the ray, Density's share at Distance, the sky taken through
 * all of it, the light toward the sun, the uniform's layout, and the noise.
 * tests/mistcapture.test.ts draws it on Dawn.
 */

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RoswaalIcon } from "../src/app/roswaalObjectsOn.jsx";
import { encodeAttributes, encodeTags } from "../src/core/rbx/attributes.js";
import { blankPlace } from "../src/core/rbx/blankPlace.js";
import type { Prop, RbxInstance } from "../src/core/rbx/dom.js";
import { type EffectsView, effectNotDrawn, notDrawnText } from "../src/core/rbx/roswaalDrawn.js";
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
import { lookAt, multiply, perspective } from "../src/extensions/placeEditor/app/viewport/math.js";
import {
	MIST_BLOCK,
	MIST_DEPTH_GL,
	MIST_DEPTH_REVERSED,
	MIST_MOST,
	MIST_NOISE_SIZE,
	MIST_SKY,
	mistAsDrawn,
	mistBlock,
	mistHides,
	mistLight,
	mistMean,
	mistMoves,
	mistNoiseLevels,
	mistOffsets,
	mistPerStud,
	mistShaderGlsl,
	mistShaderWgsl,
	mistShown,
} from "../src/extensions/placeEditor/app/viewport/mist.js";
import {
	FEATURES,
	featuresAtLevel,
	litFor,
} from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import {
	type MistSettings,
	readLighting,
	readMistEffect,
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

/** A MistEffect as Roswaal writes one, `attrs` beside its class. */
function mistEffect(
	attrs: Record<string, { type: number; value: Uint8Array }> = {},
	name = "MistEffect",
): RbxInstance {
	return {
		className: "Folder",
		name,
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
						Object.entries({ [ROSWAAL_CLASS_ATTRIBUTE]: text("MistEffect"), ...attrs }).map(
							([n, v]) => ({ name: n, ...v }),
						),
					),
				},
			],
		]),
	};
}

/** A blank place with GlobalWind and effects in Lighting. */
function place(wind: number[] | null, effects: RbxInstance[] = []) {
	const doc = blankPlace();
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const lighting = doc.roots.find((r) => r.className === "Lighting") as RbxInstance;
	if (wind) workspace.props.set("GlobalWind", { type: "Vector3", value: wind });
	for (const effect of effects) {
		effect.parent = lighting;
		lighting.children.push(effect);
	}
	return { doc, workspace, lighting };
}

const level1 = featuresAtLevel(1);
const level21 = featuresAtLevel(21);
const ON = { roswaalObjects: true, sketchbookEffect: true };

/** A mist as the view is given one, its settings over the defaults. */
function mist(over: Partial<MistSettings> = {}): MistSettings {
	const read = readMistEffect(place(null, [mistEffect()]).lighting, undefined);
	if (!read) throw new Error("no mist read");
	return { ...read, ...over };
}

describe("a MistEffect", () => {
	it("is offered under Lighting, applies within it, every setting under one heading, and wears Atmosphere's icon", () => {
		const known = ROSWAAL_CLASSES.MistEffect;
		expect(known.offeredUnder).toEqual(["Lighting"]);
		expect(known.appliesWithin).toBe("Lighting");
		expect(explorerIconOf(known)).toBe(ROSWAAL_ICON);
		const groups = settingGroups(known);
		expect(groups.map((g) => g.category)).toEqual(["Effect", "Layer", "Colour", "Wisps"]);
		expect(groups.flatMap((g) => g.settings.map((s) => s.name)).sort()).toEqual(
			known.settings.map((s) => s.name).sort(),
		);
		const html = renderToStaticMarkup(createElement(RoswaalIcon, { of: "MistEffect", size: 20 }));
		expect(html).toContain("roswaal-class-icon");
		expect(html).toContain('data-purpose="light"');
		const cloud = renderToStaticMarkup(createElement(RoswaalIcon, { of: "CloudEffect", size: 20 }));
		// Atmosphere's glyph, not the Clouds': another drawing.
		expect(html.replace(/rci[^"]*/g, "")).not.toBe(cloud.replace(/rci[^"]*/g, ""));
	});

	it("reads its settings: defaults where none are stored, colours made linear, the first enabled one", () => {
		const read = roswaalObject(mistEffect());
		expect(read?.values).toEqual({
			Enabled: true,
			Height: 20,
			Falloff: 16,
			Density: 0.7,
			Distance: 250,
			Color: [214, 222, 230],
			Glow: 0.5,
			SunColor: [255, 214, 170],
			Patchiness: 0.35,
			WispSize: 60,
			Wind: "Preview",
			Speed: 0,
			Direction: 0,
		});
		const m = mist();
		expect(m.colour[0]).toBeCloseTo((214 / 255 + 0.055) ** 2.4 / 1.055 ** 2.4, 6);
		expect(m.sunColour[0]).toBe(1);
		expect(m.drift).toEqual([0, 0]);
		expect(m.motion).toEqual([0, 0]);
		const turned = readMistEffect(
			place(null, [mistEffect({ Speed: double(4), Direction: double(90) })]).lighting,
			undefined,
		);
		expect(turned?.drift[0]).toBeCloseTo(0, 9);
		expect(turned?.drift[1]).toBeCloseTo(4, 9);
		const two = place(null, [
			mistEffect({ Enabled: bool(false), Height: double(-50) }, "Off"),
			mistEffect({ Height: double(30) }, "First"),
			mistEffect({ Height: double(90) }, "Second"),
		]);
		expect(readMistEffect(two.lighting, two.workspace)?.height).toBe(30);
		expect(readLighting(place(null).doc).mist).toBeUndefined();
		expect(readLighting(two.doc).mist?.height).toBe(30);
	});

	it("is given to the view with Roswaal's objects and Rendering's Mist, at every level", () => {
		const { doc } = place(null, [mistEffect()]);
		const lighting = readLighting(doc);
		expect(litFor(lighting, level21, true).mist?.height).toBe(20);
		expect(litFor(lighting, level1, true).mist?.height).toBe(20);
		expect(litFor(lighting, level21, false).mist).toBeUndefined();
		expect(litFor(lighting, { ...level21, mist: false }, true).mist).toBeUndefined();
		expect(FEATURES.find((f) => f.key === "mist")?.step).toBe(9);
		expect(effectsViewOf("WebGL2", { level: 1, auto: false }, level1).mist).toBe(true);
	});

	it("drifts its wisps by its Wind and Speed, none without Patchiness", () => {
		const read = mist({ globalWind: [6, -2], patchiness: 0.5 });
		expect(mistAsDrawn(read, false).motion).toEqual([0, 0]);
		expect(mistAsDrawn(read, true).motion).toEqual([6, -2]);
		expect(mistAsDrawn({ ...read, wind: "Always" }, false).motion).toEqual([6, -2]);
		expect(mistAsDrawn({ ...read, wind: "Off" }, true).motion).toEqual([0, 0]);
		const drifting = mistAsDrawn({ ...read, wind: "Off", drift: [1, 2] }, true);
		expect(drifting.motion).toEqual([1, 2]);
		expect(mistMoves(drifting)).toBe(true);
		expect(mistAsDrawn({ ...read, patchiness: 0 }, true).motion).toEqual([0, 0]);
		expect(mistMoves(mistAsDrawn(read, false))).toBe(false);
		// The layers' places by the clock: within the tile, moving the other way to the wind.
		const at = mistOffsets(drifting, 3);
		for (const v of at) expect(v >= 0 && v < 1).toBe(true);
		expect(mistOffsets(drifting, 0)).toEqual([0, 0, 0, 0]);
		expect(mistShown(mist({ density: 0 }))).toBe(false);
	});

	it("says why it is not drawn: Settings, Enabled, a second one, and Rendering's Mist", () => {
		const view: EffectsView = {
			backend: "WebGL2",
			level: 1,
			auto: false,
			skyReflections: false,
			postEffects: false,
			clouds: false,
			mist: true,
			fromLevel: {
				SSREffect: 19,
				SketchbookEffect: 19,
				CloudEffect: 1,
				LensEffect: 1,
				WeatherEffect: 1,
				WaterEffect: 1,
			},
		};
		const here = { values: { Enabled: true } };
		expect(effectNotDrawn("MistEffect", ON, view, here)).toBeNull();
		expect(effectNotDrawn("MistEffect", ON, { ...view, mist: undefined }, here)).toBeNull();
		expect(effectNotDrawn("MistEffect", { ...ON, roswaalObjects: false }, view, here)?.why).toBe(
			"roswaalObjects",
		);
		expect(effectNotDrawn("MistEffect", ON, view, { values: { Enabled: false } })?.why).toBe(
			"enabled",
		);
		const off = effectNotDrawn("MistEffect", ON, { ...view, mist: false }, here);
		expect(off?.why).toBe("mistSwitch");
		expect(notDrawnText("MistEffect", off!)).toBe("Not drawn: Mist is off in Rendering.");
	});
});

describe("the mist's arithmetic", () => {
	/** The mean thickness by a march of many steps: what the closed form stands for. */
	const marched = (m: MistSettings, y0: number, dy: number) => {
		const b = 4 / m.falloff;
		let sum = 0;
		const n = 20000;
		for (let i = 0; i < n; i++) {
			const y = y0 + (dy * (i + 0.5)) / n;
			sum += 1 / (1 + Math.exp(b * (y - m.height)));
		}
		return sum / n;
	};

	it("has a closed form for the thickness along a ray, level, climbing or falling", () => {
		const m = mist({ height: 30, falloff: 12 });
		for (const [y0, dy] of [
			[5, 0],
			[5, 60],
			[80, -75],
			[30, 1e-5],
			[200, 400],
			[-50, -10],
		])
			expect(mistMean(m, y0, dy)).toBeCloseTo(marched(m, y0, dy), 4);
		// Thick below Height, half at it, thin above.
		expect(mistMean(m, 0, 0)).toBeGreaterThan(0.99);
		expect(mistMean(m, 30, 0)).toBeCloseTo(0.5, 9);
		expect(mistMean(m, 60, 0)).toBeLessThan(0.01);
	});

	it("hides Density's share of what lies Distance away inside it, and the sky below its top wholly", () => {
		const m = mist({ height: 1000, falloff: 10, density: 0.5, distance: 200 });
		const level = [1, 0, 0];
		expect(mistHides(m, [0, 0, 0], level, 200)).toBeCloseTo(0.5 * MIST_MOST, 6);
		expect(mistHides(mist({ ...m, density: 1 }), [0, 0, 0], level, 200)).toBeCloseTo(MIST_MOST, 6);
		expect(mistHides(m, [0, 0, 0], level, 0)).toBeCloseTo(0, 12);
		expect(mistPerStud(mist({ density: 0 }))).toBeCloseTo(0, 12);
		// A level ray inside it that meets nothing: all hidden.
		expect(mistHides(m, [0, 0, 0], level, Number.POSITIVE_INFINITY)).toBeCloseTo(1, 9);
		// Above its top, looking up: nothing.
		const low = mist({ height: 20, falloff: 10 });
		expect(mistHides(low, [0, 100, 0], [0, 1, 0], MIST_SKY)).toBeLessThan(1e-6);
		// Looking down from above into it: something, more the deeper.
		const down = [0, -1, 0];
		expect(mistHides(low, [0, 100, 0], down, 80)).toBeGreaterThan(0);
		expect(mistHides(low, [0, 100, 0], down, 100)).toBeGreaterThan(
			mistHides(low, [0, 100, 0], down, 80),
		);
	});

	it("fades in under the horizon, seen from above, instead of starting in a line", () => {
		const m = mist({ height: 60, falloff: 30, density: 0.7, distance: 300 });
		const at = (degrees: number) => {
			const a = (degrees * Math.PI) / 180;
			return mistHides(m, [0, 170, 0], [Math.cos(a), -Math.sin(a), 0], MIST_SKY);
		};
		expect(at(-0.1)).toBeLessThan(0.01);
		expect(at(0.2)).toBeLessThan(0.05);
		for (let d = 0; d < 20; d += 0.1) expect(at(d + 0.1) - at(d)).toBeLessThan(0.08);
		// Near by, all of it, as before.
		expect(at(15)).toBeGreaterThan(0.95);
	});

	it("is lit by the sky, darker at night, and toward the sun in its SunColor by Glow", () => {
		const m = mist({ glow: 1, sunColour: [1, 0.5, 0.2] });
		const day = mistLight(m, { horizon: [1, 1, 1], sunColour: [2, 2, 2], sun: [0, 1, 0] });
		const night = mistLight(m, {
			horizon: [0.05, 0.05, 0.05],
			sunColour: [0.03, 0.03, 0.03],
			sun: [0, -1, 0],
		});
		expect(day.base[1]).toBeGreaterThan(night.base[1] * 10);
		expect(day.sun[0]).toBeGreaterThan(day.sun[2]);
		expect(
			mistLight({ ...m, glow: 0 }, { horizon: [1, 1, 1], sunColour: [2, 2, 2], sun: [0, 1, 0] })
				.sun,
		).toEqual([0, 0, 0]);
	});

	it("lays its block out as both shaders read it", () => {
		const m = mistAsDrawn(mist({ patchiness: 0.4, drift: [3, 0] }), false);
		const vp = multiply(
			perspective(1.2, 16 / 9, 0.5, 20000, true, true),
			lookAt([0, 10, 0], [0, 10, -50]),
		);
		const block = mistBlock(
			m,
			{ horizon: [0.6, 0.8, 1], sunColour: [1.5, 1.4, 1.3], sun: [0, 0.8, 0.6], exposure: 1 },
			vp,
			[0, 10, 0],
			0.002,
			5,
			MIST_DEPTH_REVERSED,
		);
		expect(block.length).toBe(MIST_BLOCK);
		// The inverse undoes the view-projection.
		let identity = 0;
		for (let r = 0; r < 4; r++)
			for (let c = 0; c < 4; c++) {
				let v = 0;
				for (let k = 0; k < 4; k++) v += block[k * 4 + r] * vp[c * 4 + k];
				identity = Math.max(identity, Math.abs(v - (r === c ? 1 : 0)));
			}
		expect(identity).toBeLessThan(1e-3);
		expect([...block.slice(16, 20)]).toEqual([0, 10, 0, 1]);
		expect(block[20]).toBe(20);
		expect(block[21]).toBeCloseTo(4 / 16, 6);
		expect(block[23]).toBe(MIST_SKY);
		expect(block[27]).toBe(16);
		expect(block[37]).toBeCloseTo(0.4, 6);
		expect([...block.slice(44)]).toEqual([1, 0, 0, 1]);
		expect([
			...mistBlock(
				m,
				{ horizon: [1, 1, 1], sunColour: [1, 1, 1], sun: [0, 1, 0], exposure: 1 },
				vp,
				[0, 0, 0],
				0.002,
				0,
				MIST_DEPTH_GL,
			).slice(44),
		]).toEqual([2, -1, 1, -1]);
	});

	it("bakes the same noise every time, each level a quarter of the one above, spread over the bytes", () => {
		const a = mistNoiseLevels();
		const b = mistNoiseLevels();
		expect(a.length).toBe(Math.log2(MIST_NOISE_SIZE) + 1);
		a.forEach((level, k) => {
			expect(level.length).toBe((MIST_NOISE_SIZE >> k) ** 2);
			expect(Buffer.from(level).equals(Buffer.from(b[k]))).toBe(true);
		});
		let lo = 255;
		let hi = 0;
		let sum = 0;
		for (const v of a[0]) {
			lo = Math.min(lo, v);
			hi = Math.max(hi, v);
			sum += v;
		}
		expect(lo).toBe(0);
		expect(hi).toBe(255);
		expect(sum / a[0].length).toBeGreaterThan(90);
		expect(sum / a[0].length).toBeLessThan(165);
	});

	it("writes shaders with one read of the depth and two of the noise, none in a loop", () => {
		for (const wgsl of [mistShaderWgsl(1), mistShaderWgsl(4)]) {
			expect(wgsl.match(/textureSampleLevel\(/g)?.length).toBe(2);
			expect(wgsl.match(/textureLoad\(/g)?.length).toBe(1);
			expect(wgsl).not.toMatch(/\bfor\b|\bloop\b|\bwhile\b/);
		}
		expect(mistShaderWgsl(4)).toContain("texture_depth_multisampled_2d");
		const glsl = mistShaderGlsl();
		expect(glsl.match(/textureLod\(/g)?.length).toBe(2);
		expect(glsl.match(/texelFetch\(/g)?.length).toBe(1);
		expect(glsl).not.toMatch(/\$|\blet\b|\bvar\b|vec[234]f/);
		expect(glsl).not.toMatch(/\bfor\b|\bwhile\b/);
	});
});
