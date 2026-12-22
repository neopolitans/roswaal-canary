/**
 * Terrain's textures without rows of copies: what both renderers share.
 *
 * Each of terrain's sides (terrainLook) is split into patches by a slow
 * noise, and in each patch a natural material's texture is mirrored and moved
 * its own way, and on the ground turned too, so a field of Grass shows no
 * grid of one copy repeated; a cliff's copies are never turned, so what runs
 * level in its texture stays level, without a seam where it would bend. Where
 * two patches meet, over a narrow band, the two are blended: a second lookup
 * there and only there, one everywhere else. Patches are numbered by the
 * noise's level, so neighbours are always consecutive and a pixel needs two
 * at most (Inigo Quilez's "texture repetition", technique 3), never the three
 * or four of a hexagonal or square grid's corners.
 *
 * Blended so that the light and dark keep their spread about middle grey,
 * which every detail map averages (materials.ts): the mean colour fitted to
 * Studio stays where it is, and the band is not washed out. Measured on
 * Cliffside Haven's terrain (22 Dec 2026, Dawn): mean luminance and chroma
 * within 0.2% of the plain copies' in four views, the spread of light and
 * dark within 1%. Laid-out
 * materials (Brick, Cobblestone, Pavement, WoodPlanks) and CrackedLava, whose
 * cracks the glow's own pass finds again, keep their copies as they are.
 */

import { MATERIAL_PATTERN } from "../../core/materials.js";
import { REALTIME_REFLECTIONS } from "./levels.js";

/**
 * From this Quality level terrain's textures are varied; below it the
 * shaders carry none of it. On a touch screen from Roswaal's own levels
 * (UNTILE_TOUCH_LEVEL): with the ground filling an iPad Pro's 2732 x 2048
 * it took the place's pass about a sixth longer on an RTX 5080 (0.28 to
 * 0.33 ms), which an A12X at Automatic cannot spare.
 */
export const UNTILE_LEVEL = 10;
export const UNTILE_TOUCH_LEVEL = REALTIME_REFLECTIONS;

/** Whether a Quality level varies terrain's textures, on a touch screen or not: see UNTILE_LEVEL. */
export function untileAtLevel(level: number, touch: boolean): boolean {
	return level >= (touch ? UNTILE_TOUCH_LEVEL : UNTILE_LEVEL);
}

/** The noise's frequency, a texture's copy: a noise cell is four copies across. */
export const UNTILE_SCALE = 0.25;
/** Patches over the noise's range: about one patch boundary every copy and a half. */
export const UNTILE_STEPS = 8;
/** Half the band two patches are blended over, as a share of a patch's step. */
export const UNTILE_BAND = 0.15;

/** The patterns whose materials are varied: every terrain material but the laid-out ones and CrackedLava. */
export const UNTILE_PATTERNS: readonly number[] = [
	MATERIAL_PATTERN.none,
	MATERIAL_PATTERN.speckle,
	MATERIAL_PATTERN.stone,
	MATERIAL_PATTERN.grass,
	MATERIAL_PATTERN.blotch,
	MATERIAL_PATTERN.marble,
];

/** A material's pattern number varied, as the shaders test it. */
export function untiledPattern(kind: number): boolean {
	return UNTILE_PATTERNS.includes(kind);
}

const f = (x: number) => x.toFixed(4);

/**
 * WGSL: `sideLook`, one side of terrainLook, and `untiled`. Needs the place
 * shader's `looks`, `lookSampler`, `noise2`, `cellBits` and its
 * override UNTILE: false, sideLook is the one lookup it always was.
 */
export const UNTILE_WGSL = /* wgsl */ `
// A material's pattern (materials.ts) whose texture is varied: see terrainUntile.ts.
fn untiled(kind: u32) -> bool {
	return ${UNTILE_PATTERNS.map((k) => `kind == ${k}u`).join(" || ")};
}
// A patch's copy, by its number, all from one hash's bits: mirrored across
// and down or not, moved, and on the ground (\`turn\`) turned any way; on a
// side never turned, so what runs level in a cliff's texture stays level.
struct Patch { m: mat2x2f, at: vec2f };
fn patchOf(n: f32, turn: bool) -> Patch {
	let h = cellBits(vec2f(n, 3.0));
	let flip = vec2f(f32(h & 1u), f32((h >> 1u) & 1u)) * 2.0 - 1.0;
	let a = select(0.0, f32((h >> 2u) & 63u) * ${f((2 * Math.PI) / 64)}, turn);
	let c = cos(a);
	let s = sin(a);
	return Patch(mat2x2f(vec2f(c, s) * flip.x, vec2f(-s, c) * flip.y), vec2f(f32((h >> 8u) & 4095u), f32(h >> 20u)) / 4096.0);
}
// One side of terrainLook, \`uv\` in copies of the texture. With UNTILE and
// \`vary\`, the patch shown most here, then the next only in the band between
// them, blended about middle grey: see terrainUntile.ts.
fn sideLook(uv: vec2f, dx: vec2f, dy: vec2f, layer: i32, vary: bool, turn: bool) -> vec4f {
	var at = uv;
	var gx = dx;
	var gy = dy;
	var w2 = 0.0;
	var next = Patch(mat2x2f(1.0, 0.0, 0.0, 1.0), vec2f(0.0));
	if (UNTILE && vary) {
		let l = noise2(uv * ${f(UNTILE_SCALE)}) * ${f(UNTILE_STEPS)};
		let n = floor(l);
		let t = smoothstep(${f(0.5 - UNTILE_BAND)}, ${f(0.5 + UNTILE_BAND)}, l - n);
		let most = step(0.5, t);
		w2 = min(t, 1.0 - t);
		let p = patchOf(n + most, turn);
		next = patchOf(n + 1.0 - most, turn);
		at = p.m * uv + p.at;
		gx = p.m * dx;
		gy = p.m * dy;
	}
	var c = textureSampleGrad(looks, lookSampler, at, layer, gx, gy);
	if (UNTILE && w2 > 0.002) {
		let b = textureSampleGrad(looks, lookSampler, next.m * uv + next.at, layer, next.m * dx, next.m * dy);
		let k = inverseSqrt(w2 * w2 + (1.0 - w2) * (1.0 - w2));
		c = vec4f(0.5 + ((c.r - 0.5) * (1.0 - w2) + (b.r - 0.5) * w2) * k, mix(c.gba, b.gba, w2));
	}
	return c;
}
`;

/** GLSL: the same as UNTILE_WGSL, under the main program's UNTILE define; inside its TERRAIN. */
export const UNTILE_GLSL = `
bool untiled(int kind) {
	return ${UNTILE_PATTERNS.map((k) => `kind == ${k}`).join(" || ")};
}
#ifdef UNTILE
struct Patch { mat2 m; vec2 at; };
Patch patchOf(float n, bool turn) {
	uint h = cellBits(vec2(n, 3.0));
	vec2 flip = vec2(float(h & 1u), float((h >> 1u) & 1u)) * 2.0 - 1.0;
	float a = turn ? float((h >> 2u) & 63u) * ${f((2 * Math.PI) / 64)} : 0.0;
	float c = cos(a);
	float s = sin(a);
	return Patch(mat2(vec2(c, s) * flip.x, vec2(-s, c) * flip.y), vec2(float((h >> 8u) & 4095u), float(h >> 20u)) / 4096.0);
}
#endif
vec4 sideLook(vec2 uv, vec2 dx, vec2 dy, float layer, bool vary, bool turn) {
	vec2 at = uv;
	vec2 gx = dx;
	vec2 gy = dy;
#ifdef UNTILE
	float w2 = 0.0;
	Patch next = Patch(mat2(1.0), vec2(0.0));
	if (vary) {
		float l = noise2(uv * ${f(UNTILE_SCALE)}) * ${f(UNTILE_STEPS)};
		float n = floor(l);
		float t = smoothstep(${f(0.5 - UNTILE_BAND)}, ${f(0.5 + UNTILE_BAND)}, l - n);
		float most = step(0.5, t);
		w2 = min(t, 1.0 - t);
		Patch p = patchOf(n + most, turn);
		next = patchOf(n + 1.0 - most, turn);
		at = p.m * uv + p.at;
		gx = p.m * dx;
		gy = p.m * dy;
	}
#endif
	vec4 c = textureGrad(looks, vec3(at, layer), gx, gy);
#ifdef UNTILE
	if (w2 > 0.002) {
		vec4 b = textureGrad(looks, vec3(next.m * uv + next.at, layer), next.m * dx, next.m * dy);
		float k = inversesqrt(w2 * w2 + (1.0 - w2) * (1.0 - w2));
		c = vec4(0.5 + ((c.r - 0.5) * (1.0 - w2) + (b.r - 0.5) * w2) * k, mix(c.gba, b.gba, w2));
	}
#endif
	return c;
}
`;
