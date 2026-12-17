/**
 * The viewport's material table: a row for every Enum.Material, each with a
 * pattern the shaders draw, some with a texture once it has loaded, read by
 * the shaders as three vec4s a row.
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ENGINE } from "../src/core/robloxEngine.js";
import {
	METAL_DIFFUSE_CUT,
	METAL_FILL_CUT,
	METAL_LAMP_CUT,
	METAL_SEEN,
} from "../src/extensions/placeEditor/app/viewport/view.js";
import {
	LIGHT_SHINE,
	MATERIAL_PATTERN,
	MATERIAL_ROW,
	MATERIAL_TEXTURES,
	MATERIAL_TINT,
	MATERIALS,
	METAL_SHARE,
	materialBlock,
	materialIndex,
	packLook,
	reflectanceShown,
	tintOf,
} from "../src/extensions/placeEditor/core/materials.js";

const rowOf = (name: string) => MATERIALS.findIndex((m) => m.name === name) * MATERIAL_ROW;

describe("The material table", () => {
	it("has a row for every Enum.Material, by its value", () => {
		const items = ENGINE.enums.Material.items;
		expect(items.length).toBeGreaterThan(40);
		for (const item of items)
			expect(MATERIALS[materialIndex(item.value)].name, item.name).toBe(item.name);
	});

	it("gives the shaders each row's pattern", () => {
		const block = materialBlock();
		expect(block[rowOf("Brick") + 6]).toBe(MATERIAL_PATTERN.brick);
		expect(block[rowOf("CrackedLava") + 6]).toBe(MATERIAL_PATTERN.lava);
		expect(block[rowOf("SmoothPlastic") + 6]).toBe(MATERIAL_PATTERN.none);
	});

	it("names only materials it has, each textured once", () => {
		const names = MATERIAL_TEXTURES.map((t) => t.material);
		expect(new Set(names).size).toBe(names.length);
		for (const name of names) expect(rowOf(name), name).toBeGreaterThanOrEqual(0);
	});

	it("gives each material its light highlight as fitted to Studio, others as their sun's", () => {
		const block = materialBlock();
		expect(block[rowOf("SmoothPlastic") + 11]).toBe(1);
		expect(block[rowOf("Plastic") + 11]).toBeCloseTo(LIGHT_SHINE.Plastic, 5);
		expect(block[rowOf("Metal") + 11]).toBe(LIGHT_SHINE.Metal);
		expect(LIGHT_SHINE.Plastic).toBeLessThan(1);
		expect(LIGHT_SHINE.Metal).toBeGreaterThan(1);
		expect(block[rowOf("Wood") + 11]).toBe(1);
	});

	it("draws a texture only once its layer has loaded, and its pattern until then", () => {
		const brick = MATERIAL_TEXTURES.findIndex((t) => t.material === "Brick");
		expect(materialBlock()[rowOf("Brick") + 7]).toBe(0);
		const loaded = materialBlock(new Set([brick]));
		expect(loaded[rowOf("Brick") + 7]).toBe(brick + 1);
		expect(loaded[rowOf("Brick") + 8]).toBe(MATERIAL_TEXTURES[brick].studs);
		// A material with no texture is never given one.
		expect(loaded[rowOf("SmoothPlastic") + 7]).toBe(0);
	});

	it("lights only CrackedLava's texture from within", () => {
		const block = materialBlock();
		const glowing = MATERIALS.filter((_, i) => (block[i * MATERIAL_ROW + 10] & 1) === 1).map(
			(m) => m.name,
		);
		expect(glowing).toEqual(["CrackedLava"]);
	});

	it("has a map in the viewport's textures for every textured material", () => {
		const dir = path.join(__dirname, "../src/extensions/placeEditor/app/viewport/textures");
		const files = new Set(fs.readdirSync(dir));
		for (const t of MATERIAL_TEXTURES) {
			const file = t.glows ? `${t.material}.png` : `${t.material}.jpg`;
			expect(files.has(file), file).toBe(true);
		}
		const source = fs.readFileSync(
			path.join(__dirname, "../src/extensions/placeEditor/app/viewport/textures.ts"),
			"utf8",
		);
		for (const t of MATERIAL_TEXTURES)
			expect(source, t.material).toContain(`./textures/${t.material}.`);
	});
});

/**
 * Each material's tint of its part's Color, fitted to Studio's captures of
 * test plates (17 Dec 2026), packed beside its texture's glow in one float.
 */
describe("A material's tint", () => {
	it("survives its packing to within a step, glow or none", () => {
		for (const tint of [
			[1, 1, 1],
			[0.105, 0.126, 0.136],
			[1.67, 1.06, 0.75],
			[0.47, 0.493, 0.55],
		] as const) {
			for (const glows of [false, true]) {
				const packed = packLook(tint, glows);
				expect(packed).toBeLessThan(2 ** 24);
				expect(Math.fround(packed)).toBe(packed);
				expect(packed & 1).toBe(glows ? 1 : 0);
				const back = tintOf(packed);
				for (let c = 0; c < 3; c++)
					expect(Math.abs(Math.log2(back[c] / tint[c]))).toBeLessThan(0.02);
			}
		}
	});

	it("leaves a material it does not name its Color as it is", () => {
		const block = materialBlock();
		for (const name of ["Plastic", "SmoothPlastic", "Neon", "Glass", "ForceField", "Metal"]) {
			expect(MATERIAL_TINT[name], name).toBeUndefined();
			expect(tintOf(block[rowOf(name) + 10])).toEqual([1, 1, 1]);
		}
	});

	it("darkens what Studio's showed darker than Plastic", () => {
		const block = materialBlock();
		const green = (name: string) => tintOf(block[rowOf(name) + 10])[1];
		expect(green("Cardboard")).toBeLessThan(0.45);
		expect(green("Marble")).toBeLessThan(0.6);
		expect(green("CrackedLava")).toBeLessThan(0.2);
		// CorrodedMetal's rust is warmer than its Color.
		const rust = tintOf(block[rowOf("CorrodedMetal") + 10]);
		expect(rust[0]).toBeGreaterThan(rust[1]);
		expect(rust[1]).toBeGreaterThan(rust[2]);
	});
});

describe("the material table's texture slots", () => {
	it("names each loaded texture by its slot in the view's array, and none for one not loaded", () => {
		const brick = MATERIAL_TEXTURES.findIndex((t) => t.material === "Brick");
		const wood = MATERIAL_TEXTURES.findIndex((t) => t.material === "Wood");
		expect(brick).toBeGreaterThanOrEqual(0);
		expect(wood).toBeGreaterThanOrEqual(0);
		// The array holds Wood then Brick, Brick alone loaded so far.
		const slots = new Map([
			[wood, 0],
			[brick, 1],
		]);
		const block = materialBlock(new Set([brick]), (l) => slots.get(l) ?? 0);
		expect(block[rowOf("Brick") + 7]).toBe(2);
		expect(block[rowOf("Wood") + 7]).toBe(0);
		// Without slots, the layer itself, as before.
		expect(materialBlock(new Set([brick]))[rowOf("Brick") + 7]).toBe(brick + 1);
	});
});

/**
 * Metal's light, fitted to Studio's captures of test parts (9 Dec 2026):
 * Metal against SmoothPlastic of one Color, under the same light, each
 * face's median through the display curve's inverse. Studio's sunlit tops,
 * which reflect the dark sky, were 0.26 to 0.31 of SmoothPlastic's; blocks
 * lit by a hangar's SurfaceLights alone, 0.06 to 0.10; shaded sides, which
 * reflect a lit floor, 0.74 to 0.81 (ours 0.64 after, 2.1 before). Refitted
 * with test plates (17 Dec 2026): against Plastic, 0.29 on a sunlit top,
 * where the sun gave 0.68 of Plastic's light and the ambient 0.32, and 0.69
 * on a side the sun did not reach.
 */
describe("Metal's light", () => {
	const metal = MATERIALS.find((m) => m.name === "Metal");

	it("keeps of the sun's and the ambient's light what Studio's sunlit tops and shaded sides show", () => {
		const top = 0.68 * (1 - METAL_DIFFUSE_CUT) + 0.32 * (1 - METAL_FILL_CUT);
		expect(top).toBeGreaterThanOrEqual(0.26);
		expect(top).toBeLessThanOrEqual(0.31);
		expect(1 - METAL_FILL_CUT).toBeGreaterThanOrEqual(0.66);
		expect(1 - METAL_FILL_CUT).toBeLessThanOrEqual(0.72);
	});

	it("is a metal's whole for Metal, and over half a metal in the table for every metal", () => {
		const block = materialBlock();
		expect(block[rowOf("Metal") + 2]).toBe(1);
		for (const m of MATERIALS.filter((m) => m.metal)) {
			expect(block[rowOf(m.name) + 2], m.name).toBeGreaterThan(0.5);
			expect(METAL_SHARE[m.name] ?? 1).toBeGreaterThan(0);
		}
		for (const m of MATERIALS.filter((m) => !m.metal))
			expect(block[rowOf(m.name) + 2], m.name).toBe(0);
	});

	it("carries none of a metal's Reflectance, which Studio's shows nowhere", () => {
		expect(reflectanceShown(materialIndex(1088), 1)).toBe(0);
		expect(reflectanceShown(materialIndex(1056), 0.5)).toBe(0);
	});

	it("keeps little of light objects' light, as in Studio's hangar", () => {
		expect(METAL_LAMP_CUT).toBe(0.9);
		expect(1 - METAL_LAMP_CUT).toBeLessThanOrEqual(0.12);
		expect(1 - METAL_LAMP_CUT).toBeGreaterThanOrEqual(0.06);
	});

	it("reflects what is round it a fifth as strongly as before the fit", () => {
		expect(METAL_SEEN).toBe(0.75);
		// What its reflection adds, in its own colour: 0.26 of what it sees, from 1.4.
		expect((metal?.spec ?? 0) * METAL_SEEN).toBeCloseTo(0.2625, 4);
	});

	it("is drawn the same way by both renderers", () => {
		const dir = path.join(__dirname, "../src/extensions/placeEditor/app/viewport");
		const sum = (lamps: string) =>
			`(1.0 - metalShare * \${METAL_DIFFUSE_CUT.toFixed(2)}) * lit + (1.0 - metalShare * \${METAL_LAMP_CUT.toFixed(2)}) * ${lamps}) + mix(albedo, plain, metalShare) * (1.0 - metalShare * \${METAL_FILL_CUT.toFixed(2)}) * fill`;
		expect(fs.readFileSync(path.join(dir, "webgpu.ts"), "utf8")).toContain(sum("lamps.diffuse"));
		expect(fs.readFileSync(path.join(dir, "webgl2.ts"), "utf8")).toContain(sum("lamps"));
	});
});
