/**
 * Terrain's Clouds as read and drawn (lighting.ts's readClouds, clouds.ts):
 * the place's values and Studio's defaults, Cover as a share of the sheet,
 * the noise repeating at its edges, and both renderers' skies with the layer
 * made from their bare skies' own text.
 */

import { describe, expect, it } from "vitest";
import { blankPlace } from "../src/core/rbx/blankPlace.js";
import type { Prop, RbxInstance } from "../src/core/rbx/dom.js";
import {
	CLOUD_NOISE_SIZE,
	cloudBlock,
	cloudDrift,
	cloudMips,
	cloudNoise,
	cloudSpread,
	cloudsDrift,
	cloudsShown,
	cloudThreshold,
	cloudySky,
	coverShare,
} from "../src/extensions/placeEditor/app/viewport/clouds.js";
import {
	featuresAtLevel,
	litFor,
} from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import { cloudSources } from "../src/extensions/placeEditor/app/viewport/webgl2.js";
import { cloudShader, placeShaderText } from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import { readClouds, readLighting } from "../src/extensions/placeEditor/core/lighting.js";

function placeWith(props: Record<string, Prop> | null, wind?: number[]) {
	const doc = blankPlace();
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	if (wind) workspace.props.set("GlobalWind", { type: "Vector3", value: wind });
	const terrain: RbxInstance = {
		className: "Terrain",
		name: "Terrain",
		parent: workspace,
		children: [],
		props: new Map(),
		service: false,
	};
	workspace.children.push(terrain);
	if (props)
		terrain.children.push({
			className: "Clouds",
			name: "Clouds",
			parent: terrain,
			children: [],
			props: new Map(Object.entries(props)),
			service: false,
		});
	return { doc, workspace };
}
const float = (value: number): Prop => ({ type: "Float32", value });

describe("reading a place's Clouds", () => {
	it("takes Studio's defaults where the file leaves a property out", () => {
		const { workspace } = placeWith({});
		expect(readClouds(workspace)).toEqual({
			cover: 0.5,
			density: 0.7,
			colour: [1, 1, 1],
			wind: [0, 0],
			globalWind: [0, 0],
		});
	});

	it("reads Cover, Density and Color, still whatever GlobalWind is, and none when off or absent", () => {
		const { workspace, doc } = placeWith(
			{
				Cover: float(0.9),
				Density: float(0.3),
				Color: { type: "Color3", value: [1, 0.5, 0] },
			},
			[4, 1, -2],
		);
		const c = readClouds(workspace);
		expect(c?.cover).toBeCloseTo(0.9);
		expect(c?.density).toBeCloseTo(0.3);
		expect(c?.colour[0]).toBeCloseTo(1);
		expect(c?.colour[1]).toBeCloseTo(0.214, 2);
		// Studio's editor shows them still; GlobalWind moves them only in a running experience.
		expect(c?.wind).toEqual([0, 0]);
		expect(readLighting(doc).notes).toContainEqual(["Clouds", "Cover 0.9, Density 0.3"]);
		expect(readClouds(placeWith({ Enabled: { type: "Bool", value: false } }).workspace)).toBe(
			undefined,
		);
		expect(readClouds(placeWith(null).workspace)).toBe(undefined);
		expect(readLighting(placeWith(null).doc).clouds).toBe(undefined);
	});

	it("leaves them out of the view's lighting when the Clouds switch is off", () => {
		const lit = readLighting(placeWith({}).doc);
		const on = featuresAtLevel(1);
		expect(litFor(lit, on).clouds).toEqual(lit.clouds);
		expect(litFor(lit, { ...on, clouds: false }).clouds).toBe(undefined);
		// Every level draws them; detail from Level 10.
		expect(featuresAtLevel(1).clouds).toBe(true);
		expect(featuresAtLevel(9).cloudDetail).toBe(false);
		expect(featuresAtLevel(10).cloudDetail).toBe(true);
	});
});

describe("the clouds' layer", () => {
	const noise = cloudNoise();
	const spread = cloudSpread(noise);

	it("fills more of the sheet as Cover rises, none at 0 and all at 1", () => {
		let last = -1;
		for (let c = 0; c <= 1.0001; c += 0.05) {
			const s = coverShare(c);
			expect(s).toBeGreaterThanOrEqual(last);
			last = s;
		}
		expect(coverShare(0)).toBe(0);
		expect(coverShare(1)).toBe(1);
		expect(cloudsShown({ cover: 0.2, density: 0.7, colour: [1, 1, 1], wind: [0, 0] })).toBe(false);
		expect(cloudsShown({ cover: 0.5, density: 0.7, colour: [1, 1, 1], wind: [0, 0] })).toBe(true);
	});

	it("puts its level where the asked share of the noise is above it", () => {
		for (const share of [0.07, 0.5, 0.96]) {
			const level = cloudThreshold(spread, share);
			const above = spread.filter((v) => v > level).length / spread.length;
			expect(Math.abs(above - share)).toBeLessThan(0.01);
		}
		for (let i = 1; i < spread.length; i++) expect(spread[i]).toBeGreaterThanOrEqual(spread[i - 1]);
	});

	it("makes a noise that repeats at its edges, with mips down to a texel", () => {
		const n = CLOUD_NOISE_SIZE;
		const at = (x: number, y: number, c: number) => noise[(y * n + x) * 4 + c];
		// Across the seam, neighbours differ no more than neighbours inside.
		let seam = 0;
		let inside = 0;
		for (let k = 0; k < n; k++)
			for (const c of [0, 1, 2]) {
				seam += Math.abs(at(n - 1, k, c) - at(0, k, c)) + Math.abs(at(k, n - 1, c) - at(k, 0, c));
				inside +=
					Math.abs(at(n / 2 - 1, k, c) - at(n / 2, k, c)) +
					Math.abs(at(k, n / 2 - 1, c) - at(k, n / 2, c));
			}
		expect(seam).toBeLessThan(inside * 1.5);
		const mips = cloudMips(noise);
		expect(mips.length).toBe(Math.log2(n) + 1);
		expect(mips.at(-1)?.length).toBe(4);
	});

	it("is still without wind, and drifts with it", () => {
		const still = { cover: 0.7, density: 0.7, colour: [1, 1, 1], wind: [0, 0] as [number, number] };
		expect(cloudsDrift(still)).toBe(false);
		expect(cloudBlock(still, { sun: [0, 1, 0] }, spread, 10)).toEqual(
			cloudBlock(still, { sun: [0, 1, 0] }, spread, 0),
		);
		const windy = { ...still, wind: [5, 0] as [number, number] };
		expect(cloudsDrift(windy)).toBe(true);
		expect(cloudDrift(windy, 2)[0]).not.toBe(0);
	});

	it("tints the sky's tone toward the clouds by how much they cover", () => {
		const light = { sunColour: [1, 1, 1], zenith: [0.1, 0.2, 0.5], horizon: [0.3, 0.4, 0.5] };
		const sky = [0.2, 0.3, 0.5];
		expect(cloudySky(sky, undefined, light)).toEqual(sky);
		const some = cloudySky(
			sky,
			{ cover: 0.6, density: 0.7, colour: [1, 1, 1], wind: [0, 0] },
			light,
		);
		const most = cloudySky(
			sky,
			{ cover: 0.95, density: 0.7, colour: [1, 1, 1], wind: [0, 0] },
			light,
		);
		expect(most[0] - sky[0]).toBeGreaterThan(some[0] - sky[0]);
	});
});

describe("the skies the layer is laid over", () => {
	it("is WebGPU's own fsSky, made a function, in a module of its own", () => {
		for (const half of [false, true]) {
			const text = cloudShader(half);
			const place = placeShaderText(half);
			expect(text.startsWith(place)).toBe(true);
			const own = place.slice(place.indexOf("@fragment fn fsSky("));
			const body = own.slice(own.indexOf("{"), own.indexOf("\n}\n") + 2);
			expect(text).toContain(`fn skyShownOf(i: SOut) -> vec4f ${body}`);
			expect(text).toContain("@fragment fn fsSkyClouds(");
			expect(text).toContain("@fragment fn fsCloudLayer(");
		}
	});

	it("is WebGL2's own FS_SKY with the layer laid over its last line", () => {
		const { bare, sky, side, flat } = cloudSources();
		expect(sky.replace(/\n\s*vec4 c = textureLod\(cloudLayer[^\n]*\n[^\n]*\n/, "\n")).toBe(
			bare.replace("out vec4 o;", "out vec4 o;\nuniform sampler2D cloudLayer;"),
		);
		// The sun-side read in the detailed layer alone: three reads against two,
		// the shapes' through cloudShapes, one read each without Evolve.
		const reads = (glsl: string) =>
			glsl.split("cloudShapes(at").length - 1 + glsl.split("texture(cloudNoise, at *").length - 1;
		expect(reads(side)).toBe(3);
		expect(reads(flat)).toBe(2);
		expect(side.split("texture(cloudNoise").length - 1).toBe(2);
	});
});
