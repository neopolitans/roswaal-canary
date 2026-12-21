import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EFFECT_COST } from "../src/extensions/placeEditor/app/viewport/effects.js";
import {
	FEATURE_BIT,
	featureBits,
	upToStep,
} from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import {
	DENSITY_GLSL,
	effectShare,
	effectsShown,
	HEAT_GLSL,
	HEAT_WGSL,
	OVERDRAW_GLSL,
	OVERDRAW_WGSL,
	VIEWS_GLSL,
	VIEWS_WGSL,
} from "../src/extensions/placeEditor/app/viewport/renderViews.js";
import {
	COST_FULL,
	cssColour,
	DEFAULT_RENDER,
	DENSITY_FULL,
	DENSITY_LEAST,
	densityShare,
	GLOW_AREA_EDGE,
	HAZE_RAMP,
	HEAT_NONE,
	HEAT_STOPS,
	hazeShown,
	heatRamp,
	heatStyled,
	LIGHTS_FULL,
	NEAR_EDGE_TINT,
	OVERDRAW_FULL,
	overdrawShare,
	REFLECT_RAMP,
	RENDER_MODE_CODE,
	RENDER_MODES,
	type RenderMode,
	renderDebug,
	renderLegend,
	SKY_NEAR,
	SKY_PATH_TINTS,
	SUN_CASCADES,
	SUN_MAP_TINTS,
	sharesComposite,
	sharesView,
	surfaceTriangles,
	triangleDensity,
	viewKey,
	WEBGPU_ONLY_VIEWS,
} from "../src/extensions/placeEditor/app/viewport/view.js";
import { placeShaderText } from "../src/extensions/placeEditor/app/viewport/webgpu.js";

const settings = (mode: RenderMode) => ({ ...DEFAULT_RENDER, mode });

describe("the Rendering panel's views", () => {
	it("list Overdraw, Triangle density and Shadow maps, each with a code of its own", () => {
		const labels = Object.fromEntries(RENDER_MODES);
		expect(labels.overdraw).toBe("Overdraw");
		expect(labels.density).toBe("Triangle density");
		expect(labels.sunMaps).toBe("Shadow maps");
		// Glow source draws the place as the final output does: the composite shows its glow alone.
		// Sky light path, Reflections, Glow area and Atmosphere haze too: the
		// picture as ever, tinted or outlined by views 4 to 7.
		const overPicture = ["glow", "skyPath", "reflections", "glowArea", "haze"];
		const codes = RENDER_MODES.filter(([mode]) => !overPicture.includes(mode)).map(
			([mode]) => RENDER_MODE_CODE[mode],
		);
		expect(new Set(codes).size).toBe(codes.length);
		expect(RENDER_MODE_CODE.glow).toBe(RENDER_MODE_CODE.lit);
		expect(labels.glow).toBe("Glow source");
		expect(RENDER_MODE_CODE.skyPath).toBe(RENDER_MODE_CODE.lit);
		expect(labels.skyPath).toBe("Sky light path");
		for (const mode of overPicture) expect(RENDER_MODE_CODE[mode as RenderMode]).toBe(0);
		expect(labels.reflections).toBe("Reflections");
		expect(labels.glowArea).toBe("Glow area");
		expect(labels.haze).toBe("Atmosphere haze");
	});

	it("reach the shaders as the heatmaps' path or the picture's, the switches' bits in y and the view in w", () => {
		const all = featureBits(DEFAULT_RENDER.features);
		expect(renderDebug(settings("lit"))).toEqual([0, all, 1, 0]);
		expect(renderDebug(settings("lights"))).toEqual([RENDER_MODE_CODE.lights, all, 1, 0]);
		expect(renderDebug(settings("overdraw"))).toEqual([RENDER_MODE_CODE.cost, all, 1, 1]);
		expect(renderDebug(settings("density"))).toEqual([RENDER_MODE_CODE.cost, all, 1, 2]);
		expect(renderDebug(settings("sunMaps"))).toEqual([RENDER_MODE_CODE.lit, all, 1, 3]);
		expect(renderDebug(settings("skyPath"))).toEqual([RENDER_MODE_CODE.lit, all, 1, 4]);
		expect(renderDebug(settings("reflections"))).toEqual([RENDER_MODE_CODE.lit, all, 1, 5]);
		expect(renderDebug(settings("glowArea"))).toEqual([RENDER_MODE_CODE.lit, all, 1, 6]);
		expect(renderDebug(settings("haze"))).toEqual([RENDER_MODE_CODE.lit, all, 1, 7]);
		const plain = { ...DEFAULT_RENDER, heat: "cells" as const, features: upToStep(0) };
		expect(renderDebug({ ...plain, mode: "cost" })).toEqual([
			RENDER_MODE_CODE.cost,
			FEATURE_BIT.unlit | FEATURE_BIT.leak,
			0,
			0,
		]);
	});

	it("draw shares for the composite in the heatmaps, overdraw and density, each coloured its own way", () => {
		expect(RENDER_MODES.filter(([mode]) => sharesView(mode)).map(([mode]) => mode)).toEqual([
			"cost",
			"lights",
			"overdraw",
			"density",
		]);
		expect(RENDER_MODES.map(([mode]) => sharesComposite(mode))).toEqual([
			0, 0, 1, 2, 3, 4, 0, 0, 0, 0, 0, 5,
		]);
	});

	it("offer the Heat style for the two heatmaps only", () => {
		expect(RENDER_MODES.filter(([mode]) => heatStyled(mode)).map(([mode]) => mode)).toEqual([
			"cost",
			"lights",
		]);
	});

	it("leave beams and particles out of the lighting heatmap, the wireframe and triangle density", () => {
		const shown = RENDER_MODES.filter(([mode]) => effectsShown(mode)).map(([mode]) => mode);
		expect(shown).not.toContain("lights");
		expect(shown).not.toContain("wireframe");
		expect(shown).not.toContain("density");
		expect(shown).toContain("overdraw");
		expect(shown).toContain("sunMaps");
	});

	it("count a beam's or particle's pixel as one surface in overdraw, as its work in the render heatmap", () => {
		expect(effectShare("overdraw")).toBe(1 / OVERDRAW_FULL);
		expect(effectShare("cost")).toBe(EFFECT_COST / COST_FULL);
	});
});

describe("overdraw's scale", () => {
	it("lies 1, 2, 4, 8, 16 and 32 surfaces evenly along the ramp, 32 and more white", () => {
		expect([1, 2, 4, 8, 16, 32, 100].map(overdrawShare)).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1, 1]);
		expect(overdrawShare(0)).toBe(0);
	});

	it("keeps a count to a whole step of the frame's 8 bits up to its full", () => {
		// The composite reads n = stored / 255 * OVERDRAW_FULL: one layer stays near one.
		const step = Math.round(255 / OVERDRAW_FULL);
		for (let n = 1; n < OVERDRAW_FULL; n++) {
			expect(Math.abs((n * step * OVERDRAW_FULL) / 255 - n)).toBeLessThan(0.5);
		}
	});
});

describe("triangle density", () => {
	it("is terrain's triangles a square stud of its own surface, as its row is no box", () => {
		// A flat square in two triangles, six floats a vertex.
		const square = (side: number) => {
			const vertices = new Float32Array(24);
			const corners = [0, 0, side, 0, side, side, 0, side];
			for (let i = 0; i < 4; i++) {
				vertices[i * 6] = corners[i * 2];
				vertices[i * 6 + 2] = corners[i * 2 + 1];
			}
			return surfaceTriangles({ vertices, indices: new Uint32Array([0, 1, 2, 0, 2, 3]) });
		};
		// The shaders divide by the six square studs of a stud's cube, which its row says it is.
		expect(triangleDensity(square(2), [1, 1, 1])).toBeCloseTo(2 / 4);
		// Under the ramp's start, one: WebGL2 reads none as no density view.
		expect(square(64)).toBe(1);
	});

	it("is triangles a square stud of the box's surface, a one-stud cube's six at the least", () => {
		expect(triangleDensity(12, [1, 1, 1])).toBe(2);
		expect(triangleDensity(12, [4, 1, 2])).toBeCloseTo(12 / 28);
		// A small Part counts as a one-stud cube, so its twelve triangles stay cheap.
		expect(triangleDensity(12, [0.2, 0.2, 0.2])).toBe(2);
		expect(triangleDensity(6000, [2, 1, 1])).toBe(6000 / 10);
	});

	it("lies a quarter, 1, 4, 16 and 64 evenly along the ramp, a drawn part never black", () => {
		expect([1, 4, 16, 64, 1000].map(densityShare)).toEqual([0.25, 0.5, 0.75, 1, 1]);
		expect(densityShare(0.25)).toBe(DENSITY_LEAST);
		expect(densityShare(0)).toBe(DENSITY_LEAST);
		expect(densityShare(DENSITY_FULL)).toBe(1);
	});
});

describe("the views' legends", () => {
	it("follow the heatmaps' ramp, viridis, dark purple to yellow", () => {
		expect(heatRamp(0)).toEqual([0.267, 0.004, 0.329]);
		expect(heatRamp(1)).toEqual([0.992, 0.906, 0.145]);
		expect(heatRamp(0.5).map((v) => +v.toFixed(3))).toEqual([0.129, 0.569, 0.549]);
		expect(heatRamp(-1)).toEqual(heatRamp(0));
		expect(HEAT_STOPS.map(([t]) => t)).toEqual([0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1]);
	});

	it("tick overdraw's counts and density's triangles where the ramp puts them", () => {
		const overdraw = renderLegend("overdraw");
		const density = renderLegend("density");
		expect(overdraw?.kind === "bar" && overdraw.ticks).toEqual(["1", "2", "4", "8", "16", "32+"]);
		expect(density?.kind === "bar" && density.ticks).toEqual(["¼", "1", "4", "16", "64+"]);
		expect(overdraw?.kind === "bar" && overdraw.stops).toMatch(
			/^rgb\(68 1 84\) 0%.*rgb\(253 231 37\) 100%$/,
		);
	});

	it("bar the two heatmaps with their units, the lighting heatmap black for none", () => {
		const cost = renderLegend("cost");
		const lights = renderLegend("lights");
		if (cost?.kind !== "bar" || lights?.kind !== "bar") throw new Error("bars");
		expect(cost.ticks).toEqual(["0", "32", "64", "96", `${COST_FULL}+`]);
		expect(cost.caption).toBe("Texture reads and light tests a pixel");
		expect(lights.ticks).toEqual(["0", "2", "4", "6", `${LIGHTS_FULL}+`]);
		expect(lights.caption).toBe(
			"Lights reaching a pixel; black for none. Terrain's water takes none",
		);
		expect(lights.stops).toMatch(/^rgb\(8 8 10\) 0%, rgb\(8 8 10\) 3%, rgb\(68 1 84\) 3%/);
	});

	it("name each of the sun's maps with its distances, then none and the near maps' edge", () => {
		const legend = renderLegend("sunMaps");
		if (legend?.kind !== "key") throw new Error("a key");
		expect(legend.items.map((item) => item.label)).toEqual([
			"Cascade 1: 0 to 64 studs",
			"Cascade 2: 64 to 256 studs",
			"Cascade 3: 256 to 1,024 studs",
			"Whole place: past 1,024 studs",
			"None: no sun shadow",
			`Near sky maps' edge: ${SKY_NEAR} studs out`,
		]);
		expect(SUN_MAP_TINTS.length).toBe(SUN_CASCADES.length + 2);
		expect(legend.items[0].colour).toBe("rgb(213 94 0)");
	});

	it("ramp Reflections and Atmosphere haze by the share, ticked every quarter", () => {
		const quarters = ["0%", "25%", "50%", "75%", "100%"];
		const reflections = renderLegend("reflections");
		if (reflections?.kind !== "bar") throw new Error("a bar");
		expect(reflections.ticks).toEqual(quarters);
		expect(reflections.stops).toBe("rgb(86 180 233) 0%, rgb(253 231 37) 100%");
		expect(REFLECT_RAMP.length).toBe(2);
		const haze = renderLegend("haze");
		if (haze?.kind !== "bar") throw new Error("a bar");
		expect(haze.ticks).toEqual(quarters);
		// None at 0%, then the ramp's four colours at 25, 50, 75 and 100%.
		expect(haze.stops.split(", ").map((stop) => stop.split(" ").at(-1))).toEqual(quarters);
		expect(HAZE_RAMP.length).toBe(4);
		expect(haze.caption).toBe("Light the Atmosphere's haze took");
		const caption = (shown: "fog" | "none") => {
			const legend = renderLegend("haze", shown);
			return legend?.kind === "bar" ? legend.caption : "";
		};
		expect(caption("fog")).toMatch(/^No Atmosphere/);
		expect(caption("none")).toMatch(/^No Atmosphere.*nothing tinted$/);
	});

	it("key the Glow area view's outline", () => {
		const legend = renderLegend("glowArea");
		if (legend?.kind !== "key") throw new Error("a key");
		expect(legend.items).toEqual([
			{ colour: "rgb(255 0 255)", label: "The glow's rectangle; none where nothing glows" },
		]);
		expect(GLOW_AREA_EDGE).toEqual([1, 0, 1]);
	});

	it("say what the Atmosphere haze view has to show, as the shaders' air() takes it", () => {
		const fog = { start: 0, end: 100_000, colour: [0.5, 0.5, 0.5], on: false };
		expect(hazeShown({ hazeDensity: 0.002, fog })).toBe("atmosphere");
		expect(hazeShown({ hazeDensity: 0, fog })).toBe("none");
		// No Atmosphere: Lighting's fog, as far as a new place's is nothing to show.
		expect(hazeShown({ hazeDensity: 0, fog: { ...fog, on: true } })).toBe("none");
		expect(hazeShown({ hazeDensity: 0, fog: { ...fog, on: true, end: 500 } })).toBe("fog");
	});

	it("are left out of the views drawn in the place's own colours", () => {
		for (const mode of ["lit", "wireframe", "glow"] as const) {
			expect(renderLegend(mode)).toBeNull();
		}
	});
});

describe("the key over the view", () => {
	it("is gone for Final output, and names every other view with its legend", () => {
		expect(viewKey(settings("lit"), "atmosphere", "WebGPU")).toBeNull();
		for (const [mode, label] of RENDER_MODES.filter(([m]) => m !== "lit")) {
			const key = viewKey(settings(mode), "atmosphere", "WebGPU");
			expect(key?.title.startsWith(label)).toBe(true);
			// Every view says something: its colours, or a line where it has none.
			expect(!!key?.legend || !!key?.note).toBe(true);
			expect(key?.legend).toEqual(renderLegend(mode));
		}
	});

	it("names a heatmap's style, and says where WebGL2 does not draw a view", () => {
		expect(viewKey(settings("lights"), "atmosphere", "WebGPU")?.title).toBe(
			"Lighting heatmap · Linear heat",
		);
		expect(viewKey({ ...settings("cost"), heat: "cells" }, "atmosphere", "WebGPU")?.title).toBe(
			"Render heatmap · Cubespots",
		);
		for (const mode of WEBGPU_ONLY_VIEWS) {
			expect(viewKey(settings(mode), "atmosphere", "WebGL2")).toEqual({
				title: RENDER_MODES.find(([m]) => m === mode)?.[1],
				legend: null,
				note: "WebGPU only: not drawn here",
			});
		}
		// WebGL2 draws the Shadow maps view.
		expect(viewKey(settings("sunMaps"), "atmosphere", "WebGL2")?.legend?.kind).toBe("key");
		expect(viewKey(settings("haze"), "fog", "WebGPU")?.legend).toEqual(renderLegend("haze", "fog"));
	});
});

/** Every three-channel colour written in shader text, in order. */
const colours = (text: string) =>
	[...text.matchAll(/vec3f?\((-?[\d.]+), (-?[\d.]+), (-?[\d.]+)\)/g)].map((m) =>
		[m[1], m[2], m[3]].map(Number),
	);

/** A function's text, from its name to the brace that closes it at the line's start. */
function body(text: string, start: string): string {
	const at = text.indexOf(start);
	if (at < 0) throw new Error(`no ${start}`);
	return text.slice(at, text.indexOf("\n}", at));
}

/** The CSS colours in a bar's gradient stops, in order. */
const stopColours = (stops: string) => stops.match(/rgb\([^)]*\)/g) ?? [];

describe("the keys and the shaders", () => {
	/**
	 * A swatch and the tint it names come from one constant: each colour the
	 * shaders are written with is the colour its legend paints, in order.
	 */
	it("paint the heatmaps' bars with the composites' ramp", () => {
		for (const text of [HEAT_WGSL, HEAT_GLSL]) {
			const [none, ...steps] = colours(text);
			expect(none).toEqual([...HEAT_NONE]);
			// Each step mixes one stop into the next.
			const ramp = [steps[0], ...steps.filter((_, k) => k % 2 === 1)];
			expect(ramp).toEqual(HEAT_STOPS.map(([, c]) => [...c]));
		}
		const legend = renderLegend("cost");
		if (legend?.kind !== "bar") throw new Error("a bar");
		expect(stopColours(legend.stops)).toEqual(HEAT_STOPS.map(([, c]) => cssColour(c)));
		// Both composites take that text, rather than a ramp of their own.
		for (const [file, name] of [
			["webgpu.ts", "HEAT_WGSL"],
			["webgl2.ts", "HEAT_GLSL"],
		]) {
			const source = readFileSync(
				new URL(`../src/extensions/placeEditor/app/viewport/${file}`, import.meta.url),
				"utf8",
			);
			expect(source).toContain(`\${${name}}`);
			expect(source).not.toMatch(/(fn|vec3) heatColour\(/);
		}
	});

	it("key the sun's maps and the near maps' edge with the tints both renderers mix in", () => {
		const legend = renderLegend("sunMaps");
		if (legend?.kind !== "key") throw new Error("a key");
		const keyed = legend.items.map((item) => item.colour);
		expect(colours(body(VIEWS_WGSL, "fn sunMapTint(")).map(cssColour)).toEqual(keyed);
		expect(colours(body(VIEWS_GLSL, "vec3 sunMapTint(")).map(cssColour)).toEqual(keyed);
	});

	it("key the sky light path with the place shader's tints", () => {
		const legend = renderLegend("skyPath");
		if (legend?.kind !== "key") throw new Error("a key");
		// skyPathTint tests the last way first.
		const tints = colours(body(placeShaderText(false), "fn skyPathTint(")).reverse();
		expect(tints.map(cssColour)).toEqual(legend.items.map((item) => item.colour));
		expect(tints).toEqual(SKY_PATH_TINTS.map(([c]) => c));
	});

	it("ramp Reflections and Atmosphere haze as the place shader tints them", () => {
		const reflections = renderLegend("reflections");
		const haze = renderLegend("haze");
		if (reflections?.kind !== "bar" || haze?.kind !== "bar") throw new Error("bars");
		expect(colours(body(VIEWS_WGSL, "fn reflTint(")).map(cssColour)).toEqual(
			stopColours(reflections.stops),
		);
		// After the untinted grey at 0%.
		expect(colours(body(VIEWS_WGSL, "fn hazeTint(")).map(cssColour)).toEqual(
			stopColours(haze.stops).slice(1),
		);
	});
});

/**
 * Colour blindness, simulated: Machado, Oliveira and Fernandes (2009) at full
 * severity on linear sRGB, then measured in Oklab, where a distance of about
 * 0.02 is just seen and 0.1 is plain.
 */
const SIMULATED: Record<string, number[][]> = {
	deuteranopia: [
		[0.367322, 0.860646, -0.227968],
		[0.280085, 0.672501, 0.047413],
		[-0.01182, 0.04294, 0.968881],
	],
	protanopia: [
		[0.152286, 1.052583, -0.204868],
		[0.114503, 0.786281, 0.099216],
		[-0.003882, -0.048116, 1.051998],
	],
};

function seen(c: readonly number[], as: string | null): number[] {
	const linear = c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
	const [r, g, b] = as
		? SIMULATED[as].map((row) =>
				Math.min(1, Math.max(0, row[0] * linear[0] + row[1] * linear[1] + row[2] * linear[2])),
			)
		: linear;
	const lms = [
		0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b,
		0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b,
		0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b,
	].map(Math.cbrt);
	return [
		0.2104542553 * lms[0] + 0.793617785 * lms[1] - 0.0040720468 * lms[2],
		1.9779984951 * lms[0] - 2.428592205 * lms[1] + 0.4505937099 * lms[2],
		0.0259040371 * lms[0] + 0.7827717662 * lms[1] - 0.808675766 * lms[2],
	];
}

const apart = (a: readonly number[], b: readonly number[], as: string) => {
	const [p, q] = [seen(a, as), seen(b, as)];
	return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};

/** The least a key's two colours may be apart, seen with either colour blindness. */
const KEY_APART = 0.08;

describe("the views' colours with colour blindness", () => {
	it("ramp the heatmaps lighter at every stop, with and without it", () => {
		for (const as of [null, "deuteranopia", "protanopia"]) {
			const lightness = HEAT_STOPS.map(([, c]) => seen(c, as)[0]);
			for (let k = 1; k < lightness.length; k++)
				expect(lightness[k] - lightness[k - 1]).toBeGreaterThan(0.03);
		}
		// No light reaching is darker than the ramp's start.
		expect(seen(HEAT_NONE, null)[0]).toBeLessThan(seen(HEAT_STOPS[0][1], null)[0] - 0.1);
	});

	/**
	 * The keys' categories: none two told apart by red and green alone. The
	 * Shadow maps' and Sky light path's tints are written into the place's
	 * shader, whose text cellease.test.ts holds to canary.276's; they change
	 * with it, on diagnostics-a11y-tints.
	 */
	const categorical: [string, readonly (readonly number[])[]][] = [
		["Shadow maps", [...SUN_MAP_TINTS, NEAR_EDGE_TINT]],
		["Sky light path", SKY_PATH_TINTS.map(([c]) => c)],
	];
	it.each(categorical)(
		"tells %s's categories apart with deuteranopia and protanopia",
		(_, palette) => {
			for (const as of Object.keys(SIMULATED))
				for (let i = 0; i < palette.length; i++)
					for (let j = i + 1; j < palette.length; j++)
						expect(apart(palette[i], palette[j], as)).toBeGreaterThan(KEY_APART);
		},
	);
});

describe("the views' shader text", () => {
	const all = [
		HEAT_WGSL,
		HEAT_GLSL,
		OVERDRAW_WGSL,
		VIEWS_WGSL,
		OVERDRAW_GLSL,
		VIEWS_GLSL,
		DENSITY_GLSL,
	].join("\n");

	it("writes every constant as a float", () => {
		expect(all).not.toMatch(/\$\{/);
		expect(VIEWS_WGSL).toContain(`vec4f(${1 / OVERDRAW_FULL}, 0.0, 0.0, 0.0)`);
		expect(OVERDRAW_WGSL).toContain("log2(n) / 5.0");
		expect(VIEWS_WGSL).toContain("array<vec3f, 5>(vec3f(0.835, 0.369, 0.0),");
	});

	it("names no local after a reserved word", () => {
		expect(all).not.toMatch(
			/\b(let|var|float|vec3|vec4|int)\s+(ref|self|type|meta|linear|smooth|sample|out|in|half|filter|input|output)\b/,
		);
	});
});
