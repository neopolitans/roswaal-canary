import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * The material textures are two-channel (rg8unorm, RG8) in both renderers:
 * a shader reading blue or alpha from them would read nothing.
 */
const VIEWPORT = new URL("../src/extensions/placeEditor/app/viewport/", import.meta.url);

/** The swizzles read from a material texture's samples, by the names the shaders give them. */
function swizzles(file: string, names: string[]): string[] {
	const source = readFileSync(new URL(file, VIEWPORT), "utf8");
	const found: string[] = [];
	for (const name of names)
		for (const m of source.matchAll(new RegExp(`\\b${name}\\.([rgba]+)\\b`, "g"))) found.push(m[1]);
	// The lava glow, read straight from the sample.
	for (const m of source.matchAll(/texture\(looks,[^;]*?\)\.([rgba]+)\b/g)) found.push(m[1]);
	return found;
}

describe("material texture channels", () => {
	it("WebGPU reads only r and g", () => {
		const read = swizzles("webgpu.ts", ["look"]);
		expect(read.length).toBeGreaterThan(0);
		for (const s of read) expect(s).toMatch(/^[rg]+$/);
	});

	it("WebGL2 reads only r and g", () => {
		const read = swizzles("webgl2.ts", ["lk"]);
		expect(read.length).toBeGreaterThan(0);
		for (const s of read) expect(s).toMatch(/^[rg]+$/);
	});

	it("both make the array two-channel", () => {
		expect(readFileSync(new URL("webgpu.ts", VIEWPORT), "utf8")).toMatch(
			/makeLooks[\s\S]{0,600}format: "rg8unorm"/,
		);
		expect(readFileSync(new URL("webgl2.ts", VIEWPORT), "utf8")).toMatch(
			/makeLooks[\s\S]{0,700}gl\.RG8,/,
		);
	});
});
