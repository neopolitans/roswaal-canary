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
	METAL_LAMP_CUT,
	METAL_SEEN,
} from "../src/extensions/placeEditor/app/viewport/view.js";
import {
	LIGHT_SHINE,
	MATERIAL_PATTERN,
	MATERIAL_ROW,
	MATERIAL_TEXTURES,
	MATERIALS,
	materialBlock,
	materialIndex,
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
		const glowing = MATERIALS.filter((_, i) => block[i * MATERIAL_ROW + 10] === 1).map(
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
 * reflect a lit floor, 0.74 to 0.81 (ours 0.64 after, 2.1 before).
 */
describe("Metal's light", () => {
	const metal = MATERIALS.find((m) => m.name === "Metal");

	it("keeps of the sun's light what Studio's sunlit tops show", () => {
		const share = 1 - METAL_DIFFUSE_CUT;
		expect(share).toBeGreaterThanOrEqual(0.26);
		expect(share).toBeLessThanOrEqual(0.31);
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
			`(1.0 - a.z * \${METAL_DIFFUSE_CUT.toFixed(2)}) * (fill + lit) + (1.0 - a.z * \${METAL_LAMP_CUT.toFixed(2)}) * ${lamps})`;
		expect(fs.readFileSync(path.join(dir, "webgpu.ts"), "utf8")).toContain(sum("lamps.diffuse"));
		expect(fs.readFileSync(path.join(dir, "webgl2.ts"), "utf8")).toContain(sum("lamps"));
	});
});
