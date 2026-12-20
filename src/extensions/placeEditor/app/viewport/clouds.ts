/**
 * Terrain's Clouds, drawn by Roswaal as one layer of the sky.
 *
 * The layer is a sheet at CLOUD_HEIGHT studs, far above any place, curving
 * down toward the horizon (CLOUD_CURVE): its
 * look and its height were fitted to Studio's captures (20 Dec 2026), in
 * which the clouds barely moved as the camera crossed 300 studs and grew a
 * little as it rose 4,200, which is what a sheet some 20,000 studs up does.
 * Each pixel's ray meets the sheet, and the sheet's cloud there is read from
 * a baked noise texture (CLOUD_NOISE_SIZE a side, made once, as a paper is:
 * Roswaal's own, from arithmetic alone), never worked out per pixel, which
 * a tablet could not afford. Cover sets how much of the sheet the clouds
 * fill, by a level read off the noise's own spread (cloudThreshold), so the
 * share filled is the share asked for; Density how thick and opaque they
 * are; Color tints them. They are lit by the sun (or the moon): one more
 * read along the sheet towards it finds the cloud in its way, so edges the
 * sun reaches are bright and the rest grey beneath, with a silver lining
 * round its disc; near overcast they close into one even grey sheet; and
 * they fade into the horizon's colour with distance.
 *
 * The layer is drawn at half the view's size (a quarter below Level 10,
 * without the sun-side read: cloudDetail) into a texture of its own, and
 * the sky's pass lays it over the sky, so the parts drawn after cover it
 * and nothing reads the depth. Still, as Studio's editor shows them,
 * unless the wind is previewed (Settings' Preview GlobalWind, or a
 * CloudEffect's Wind Always): then they drift with Workspace.GlobalWind.
 * A CloudEffect (cloudsAsDrawn) adds a drift of its own, shapes that
 * change in place (Evolve: the noise read at two places and cross-faded,
 * cloudBlock), another height, and shadows on the place (cloudShadeBlock).
 */

import type { CloudEffectSettings, CloudsParams, LightingParams } from "../../core/lighting.js";

/** The sheet's height, in studs: see the module's note. */
export const CLOUD_HEIGHT = 20000;
/** Studs across the noise texture, once round: its largest shapes are a quarter of it. */
export const CLOUD_TILE = 80000;
/** How many times finer the detail is read than the shapes: its tile, CLOUD_TILE over this. */
export const CLOUD_DETAIL = 4;
/**
 * The sheet is not flat but a shell this many studs round about a point
 * below the camera, so it curves down to meet the horizon some 128,000
 * studs off: seen near the horizon it is foreshortened as a sky is, not
 * smeared into endless streaks as a flat sheet would be.
 */
export const CLOUD_CURVE = 400000;
/** How far along a ray the sheet is read, studs, at most: past it, the horizon's. */
export const CLOUD_REACH = 260000;
/** How far off the shell's clouds are gone into the horizon, studs: its horizon's distance. */
export const CLOUD_FADE = 128000;
/** Studs the sheet drifts a second for each stud a second of GlobalWind: far off, it would seem still at one. */
export const CLOUD_WIND = 40;
/** One of the noise texture's sides, in texels. */
export const CLOUD_NOISE_SIZE = 512;
/** Words in the layer's uniform: see cloudBlock. */
export const CLOUD_BLOCK = 24;
/**
 * How often, at Evolve 1, each of the two places the noise is read at for
 * changing shapes is moved, a second: each is seen fade in and out again
 * over ten seconds. Evolve scales it.
 */
export const CLOUD_EVOLVE_RATE = 0.1;

/**
 * How much of the sheet is cloud, by Cover: fitted to Studio's captures of
 * Cover 0.2, 0.5, 0.7 and 0.9 (a wisp, a few wisps, half the sky, overcast).
 */
const COVER_SHARE: readonly (readonly [number, number])[] = [
	[0, 0],
	[0.25, 0],
	[0.35, 0.006],
	[0.5, 0.07],
	[0.6, 0.22],
	[0.7, 0.5],
	[0.8, 0.82],
	[0.9, 0.995],
	[1, 1],
];

/** The share of the sheet that is cloud at a Cover, 0 to 1. */
export function coverShare(cover: number): number {
	const c = Math.min(1, Math.max(0, cover));
	for (let k = 1; k < COVER_SHARE.length; k++) {
		const [x1, y1] = COVER_SHARE[k];
		if (c <= x1) {
			const [x0, y0] = COVER_SHARE[k - 1];
			return y0 + ((y1 - y0) * (c - x0)) / Math.max(1e-9, x1 - x0);
		}
	}
	return 1;
}

/** Whether a place's Clouds draw at all: on, and some cover. */
export function cloudsShown(clouds: CloudsParams | undefined): clouds is CloudsParams {
	return !!clouds && coverShare(clouds.cover) > 0;
}

// -- the noise ----------------------------------------------------------------

/** A whole-number lattice point's hash, 0 to 1, the same for the same point and seed. */
function hash(x: number, y: number, seed: number): number {
	let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1442695041);
	h = Math.imul(h ^ (h >>> 13), 1274126177);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Gradient noise (Perlin's, 1985 and 2002: a random slope at each lattice
 * point, the slopes' heights blended by a quintic), about -0.7 to 0.7, one
 * feature a unit, repeating every `period` units both ways.
 */
function gradient(x: number, y: number, period: number, seed: number): number {
	const xi = Math.floor(x);
	const yi = Math.floor(y);
	const fx = x - xi;
	const fy = y - yi;
	const at = (a: number, b: number, dx: number, dy: number) => {
		const angle =
			hash(((a % period) + period) % period, ((b % period) + period) % period, seed) * Math.PI * 2;
		return Math.cos(angle) * dx + Math.sin(angle) * dy;
	};
	const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
	const ux = fade(fx);
	const uy = fade(fy);
	const a = at(xi, yi, fx, fy);
	const b = at(xi + 1, yi, fx - 1, fy);
	const c = at(xi, yi + 1, fx, fy - 1);
	const d = at(xi + 1, yi + 1, fx - 1, fy - 1);
	const top = a + (b - a) * ux;
	const bottom = c + (d - c) * ux;
	return top + (bottom - top) * uy;
}

/** Octaves of gradient noise over the tile (u, v from 0 to 1), `base` features across the first. */
function fbm(u: number, v: number, base: number, octaves: number, seed: number): number {
	let sum = 0;
	let amp = 1;
	let total = 0;
	for (let o = 0; o < octaves; o++) {
		const p = base * 2 ** o;
		sum += gradient(u * p, v * p, p, seed + o * 17) * amp;
		total += amp;
		amp *= 0.5;
	}
	return sum / total;
}

/** A texel's channels, from 0 to 1: see cloudNoise. */
function texel(x: number, y: number): [number, number, number] {
	const n = CLOUD_NOISE_SIZE;
	const u = (x + 0.5) / n;
	const v = (y + 0.5) / n;
	// The shapes bent a little by a slower noise, so none lies along the lattice.
	const bentU = u + fbm(u, v, 2, 3, 101) * 0.09;
	const bentV = v + fbm(u, v, 2, 3, 131) * 0.09;
	const shape = 0.5 + fbm(bentU, bentV, 3, 5, 11) * 1.3;
	// Fine detail for the edges, read CLOUD_DETAIL times finer.
	const fine = 0.5 + fbm(u, v, 8, 4, 41) * 1.3;
	const slow = 0.5 + gradient(u * 2, v * 2, 2, 71) * 1.2;
	const unit = (t: number) => Math.min(1, Math.max(0, t));
	return [unit(shape), unit(fine), unit(slow)];
}

/**
 * The noise, made once: CLOUD_NOISE_SIZE texels a side of red, green, blue
 * and alpha, repeating at every edge. Red: the clouds' shapes, six octaves
 * of gradient noise bent by a slower one. Green: billowed detail, read
 * CLOUD_DETAIL times finer, for their edges. Blue: one slow swell, so some
 * stretches of sky are cloudier than others. Alpha: 1.
 *
 * `into`, `from`, `to`: rows `from` up to `to` alone, for cloudNoiseLater.
 */
export function cloudNoise(into?: Uint8Array, from = 0, to = CLOUD_NOISE_SIZE): Uint8Array {
	const n = CLOUD_NOISE_SIZE;
	const out = into ?? new Uint8Array(n * n * 4);
	for (let y = from; y < to; y++)
		for (let x = 0; x < n; x++) {
			const [r, g, b] = texel(x, y);
			out.set(
				[Math.round(r * 255), Math.round(g * 255), Math.round(b * 255), 255],
				(y * n + x) * 4,
			);
		}
	return out;
}

/** The noise made a few rows at a time with the page's other work let in between. */
export async function cloudNoiseLater(): Promise<Uint8Array> {
	const n = CLOUD_NOISE_SIZE;
	const out = new Uint8Array(n * n * 4);
	for (let from = 0; from < n; from += 16) {
		cloudNoise(out, from, Math.min(n, from + 16));
		await new Promise((done) => setTimeout(done, 0));
	}
	return out;
}

/** The noise's smaller sizes, each a box-filtered half of the one before, down to a texel: mip levels. */
export function cloudMips(top: Uint8Array): Uint8Array[] {
	const levels = [top];
	let size = CLOUD_NOISE_SIZE;
	let from = top;
	while (size > 1) {
		const half = size >> 1;
		const out = new Uint8Array(half * half * 4);
		for (let y = 0; y < half; y++)
			for (let x = 0; x < half; x++)
				for (let c = 0; c < 4; c++) {
					const at = (dx: number, dy: number) => from[((y * 2 + dy) * size + x * 2 + dx) * 4 + c];
					out[(y * half + x) * 4 + c] = Math.round((at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1)) / 4);
				}
		levels.push(out);
		from = out;
		size = half;
	}
	return levels;
}

/** How the shader makes one number of cloud from the noise: the same weights as CLOUD_WGSL's cloudOf. */
const SLOW_WEIGHT = 0.6;
const FINE_WEIGHT = 0.12;
function cloudOf(shape: number, slow: number, fine: number): number {
	return (shape + (slow - 0.5) * SLOW_WEIGHT) * (1 - FINE_WEIGHT) + fine * FINE_WEIGHT;
}

/**
 * The cloud's spread over the sheet: its value at each 256th of the way
 * from the least to the most, as the shader makes it from the noise (shape
 * and swell at a point, detail read CLOUD_DETAIL times finer).
 */
export function cloudSpread(noise: Uint8Array): Float32Array {
	const n = CLOUD_NOISE_SIZE;
	const samples = 256 * 256;
	const values = new Float32Array(samples);
	for (let k = 0; k < samples; k++) {
		const u = ((k % 256) + hash(k, 1, 5)) / 256;
		const v = (Math.floor(k / 256) + hash(k, 2, 5)) / 256;
		const at = (uu: number, vv: number, c: number) => {
			const x = Math.floor((((uu % 1) + 1) % 1) * n);
			const y = Math.floor((((vv % 1) + 1) % 1) * n);
			return noise[(y * n + x) * 4 + c] / 255;
		};
		values[k] = cloudOf(at(u, v, 0), at(u, v, 2), at(u * CLOUD_DETAIL, v * CLOUD_DETAIL, 1));
	}
	values.sort();
	const out = new Float32Array(257);
	for (let i = 0; i <= 256; i++)
		out[i] = values[Math.min(samples - 1, Math.round((i / 256) * (samples - 1)))];
	return out;
}

/** The level the cloud must pass to be drawn, for `share` of the sheet to be cloud. */
export function cloudThreshold(spread: Float32Array, share: number): number {
	const f = (1 - Math.min(1, Math.max(0, share))) * 256;
	const i = Math.min(255, Math.floor(f));
	return spread[i] + (spread[i + 1] - spread[i]) * (f - i);
}

/** How soft a cloud's edge is, in the cloud's own units: the level's ramp is twice this wide. */
const EDGE = 0.085;

/**
 * Where the sheet has drifted to by `seconds`, studs, with the wind:
 * Workspace.GlobalWind's x and z, CLOUD_WIND times over.
 */
export function cloudDrift(clouds: CloudsParams, seconds: number): [number, number] {
	return [-clouds.wind[0] * CLOUD_WIND * seconds, -clouds.wind[1] * CLOUD_WIND * seconds];
}

/** Whether the clouds move with time alone: some wind or drift, or shapes that change (Evolve). */
export function cloudsDrift(clouds: CloudsParams | undefined): boolean {
	return (
		cloudsShown(clouds) &&
		(clouds.wind[0] !== 0 || clouds.wind[1] !== 0 || (clouds.effect?.evolve ?? 0) > 0)
	);
}

/**
 * A place's Clouds as the view draws them: `own`, Roswaal's own objects
 * drawn (the `roswaalObjects` preference), else a CloudEffect is left out;
 * `preview`, Settings' Preview GlobalWind. They follow GlobalWind where the
 * preview is on, unless the CloudEffect's Wind says otherwise (Always even
 * with it off, Off never), and drift by the effect's own Drift beside it.
 * With neither, they are as read: still.
 */
export function cloudsAsDrawn(clouds: CloudsParams, own: boolean, preview: boolean): CloudsParams {
	const { effect: read, ...rest } = clouds;
	const effect = own ? read : undefined;
	const mode = effect?.wind ?? "Preview";
	const follows = mode === "Always" || (mode === "Preview" && preview);
	const global = follows ? (clouds.globalWind ?? [0, 0]) : [0, 0];
	const drift = effect?.drift ?? [0, 0];
	const wind: [number, number] = [global[0] + drift[0], global[1] + drift[1]];
	if (!effect && wind[0] === 0 && wind[1] === 0) return { ...rest, wind: clouds.wind };
	return { ...rest, wind, ...(effect ? { effect } : {}) };
}

/** The sheet's height, studs, with a CloudEffect's Height. */
export function cloudHeight(effect: CloudEffectSettings | undefined): number {
	return CLOUD_HEIGHT + (effect?.height ?? 0);
}

/** A whole number's two shares of the tile, 0 to 1, for Evolve's places: the same for the same number. */
function evolvePlace(k: number, seed: number): [number, number] {
	return [hash(k, 7, seed), hash(k, 13, seed)];
}

/**
 * Where Evolve reads the noise, by `seconds`: two places on it, each faded
 * in and out again in turn (a triangle), and moved to another only while
 * it is faded out, so the shapes change where they are and never jump.
 * The two are weighed so that their sum spreads as either alone does, and
 * the sheet stays as cloudy as Cover asks as they cross. The second place
 * is none at first, so a sky with Evolve starts as one without. Without
 * Evolve, nothing: the noise read where it is.
 */
export function cloudEvolve(evolve: number, seconds: number): Float32Array {
	const out = new Float32Array(8);
	if (!(evolve > 0)) return out;
	const phase = seconds * evolve * CLOUD_EVOLVE_RATE;
	const a = 1 - Math.abs(2 * (phase - Math.floor(phase)) - 1);
	const b = 1 - a;
	const kb = Math.floor(phase + 0.5);
	const [ax, ay] = evolvePlace(Math.floor(phase), 3);
	const [bx, by] = kb === 0 ? [0, 0] : evolvePlace(kb, 5);
	const spread = 1 / Math.hypot(a, b);
	out.set([ax, ay, bx, by, a * spread, b * spread, 0, 0]);
	return out;
}

/**
 * The layer's uniform, CLOUD_BLOCK words: the level and edge, the cloud's
 * thickness scale and Density; Color (linear); the drift, the sheet's
 * height and one over the tile; the step towards the sun for the
 * sun-side read, the detail's scale and the fade's distance; and Evolve's
 * two places and their weights (cloudEvolve), none without it.
 */
export function cloudBlock(
	clouds: CloudsParams,
	lighting: Pick<LightingParams, "sun">,
	spread: Float32Array,
	seconds: number,
): Float32Array {
	const share = coverShare(clouds.cover);
	const level = cloudThreshold(spread, share);
	const top = spread[256];
	const drift = cloudDrift(clouds, seconds);
	const evolve = cloudEvolve(clouds.effect?.evolve ?? 0, seconds);
	// A step along the sheet towards the sun, as a share of the tile: the
	// further, the lower the sun, as its light crosses more of the sheet.
	const [sx, sy, sz] = lighting.sun;
	const flat = Math.hypot(sx, sz) || 1;
	const step = Math.min(5000, 1500 / Math.max(0.3, Math.abs(sy))) / CLOUD_TILE;
	return new Float32Array([
		level,
		EDGE,
		1 / Math.max(0.03, (top - level) * 0.55),
		Math.min(1, Math.max(0, clouds.density)),
		...clouds.colour,
		// How overcast: a sheet that covers nearly all is grey, as Studio's at Cover 0.9.
		Math.min(1, Math.max(0, (share - 0.55) / 0.4)),
		drift[0],
		drift[1],
		cloudHeight(clouds.effect),
		1 / CLOUD_TILE,
		(sx / flat) * step,
		(sz / flat) * step,
		CLOUD_DETAIL,
		CLOUD_FADE,
		...evolve,
	]);
}

/** Words of a CloudEffect's shadows in the place's uniform, after its material table: see cloudShadeBlock. */
export const CLOUD_SHADE_BLOCK = 8;
/** The noise's mip level the shadows read: soft, a texel some 310 studs across. */
const SHADE_LOD = 1;
/** How many times softer the shadows' edges are than the clouds' own. */
const SHADE_SOFT = 1.5;

/** Whether the clouds cast shadows on the place: some drawn, and a CloudEffect's Shadows above none. */
export function cloudsShade(clouds: CloudsParams | undefined): clouds is CloudsParams {
	return cloudsShown(clouds) && (clouds.effect?.shadows ?? 0) > 0;
}

/**
 * A CloudEffect's shadows' uniform, CLOUD_SHADE_BLOCK words: the drift,
 * the sheet's height and one over the tile, as the layer has them; the
 * level and a softer edge; how dark (Shadows, the thinner for less
 * Density); and the mip level read. The shadow is the sheet's cloud where
 * the sun's light through a point crosses it, its shapes and slow swell
 * alone (the detail is too fine to be seen in a shadow), and Evolve's
 * cross-fade left out: one read in the lit shaders (CLOUD_SHADE_WGSL).
 */
export function cloudShadeBlock(
	clouds: CloudsParams,
	spread: Float32Array,
	seconds: number,
): Float32Array {
	const level = cloudThreshold(spread, coverShare(clouds.cover));
	const drift = cloudDrift(clouds, seconds);
	const shadows = Math.min(1, Math.max(0, clouds.effect?.shadows ?? 0));
	const density = Math.min(1, Math.max(0, clouds.density));
	return new Float32Array([
		drift[0],
		drift[1],
		cloudHeight(clouds.effect),
		1 / CLOUD_TILE,
		level,
		EDGE * SHADE_SOFT,
		shadows * (0.5 + 0.5 * density),
		SHADE_LOD,
	]);
}

/**
 * The shadows' WGSL, for a lit pipeline's module where a CloudEffect casts
 * them (webgpu.ts's cloudShadeShader): `u.cloudShade` the uniform above,
 * the clouds' noise bound in the Sky's sun image's place (`sunImage`, which
 * no lit pipeline reads), read with the materials' repeating sampler.
 */
export const CLOUD_SHADE_WGSL = /* wgsl */ `
// Terrain's Clouds' shadow on a point, 1 for none: a CloudEffect's
// Shadows. See clouds.ts's cloudShadeBlock.
fn cloudShadeAt(p: vec3f) -> f32 {
	let s = u.cloudShade[0];
	let k = u.cloudShade[1];
	let at = (p.xz + u.sun.xz * ((s.z - p.y) / max(u.sun.y, 0.05)) + s.xy) * s.w;
	let t = textureSampleLevel(sunImage, lookSampler, at, k.w);
	let d = (t.r + (t.b - 0.5) * ${SLOW_WEIGHT}) * ${1 - FINE_WEIGHT} + ${0.5 * FINE_WEIGHT};
	return 1.0 - k.z * smoothstep(k.x - k.y, k.x + k.y, d);
}
`;

/**
 * The shadows' GLSL, for WebGL2's main program where a CloudEffect casts
 * them: the same arithmetic, the uniform `cloudShade`, the noise `cloudShadeNoise`.
 */
export const CLOUD_SHADE_GLSL = `
uniform vec4 cloudShade[2]; uniform sampler2D cloudShadeNoise;
float cloudShadeAt(vec3 p) {
	vec4 s = cloudShade[0];
	vec4 k = cloudShade[1];
	vec2 at = (p.xz + L[0].xz * ((s.z - p.y) / max(L[0].y, 0.05)) + s.xy) * s.w;
	vec4 t = textureLod(cloudShadeNoise, at, k.w);
	float d = (t.r + (t.b - 0.5) * ${SLOW_WEIGHT}) * ${1 - FINE_WEIGHT} + ${0.5 * FINE_WEIGHT};
	return 1.0 - k.z * smoothstep(k.x - k.y, k.x + k.y, d);
}
`;

/**
 * The sky's mean colour with the clouds in it, linear: `sky` toward the
 * clouds' own lit colour by the share they cover and how opaque Density
 * makes them. What a SketchbookEffect's Wash and its reflections take for
 * the sky's tone.
 */
export function cloudySky(
	sky: readonly number[],
	clouds: CloudsParams | undefined,
	lighting: Pick<LightingParams, "sunColour" | "zenith" | "horizon">,
): number[] {
	if (!cloudsShown(clouds)) return [...sky];
	const share = coverShare(clouds.cover) * (0.55 + 0.45 * clouds.density);
	const lit = [0, 1, 2].map(
		(k) =>
			(lighting.sunColour[k] * 0.55 +
				(lighting.zenith[k] * 0.6 + lighting.horizon[k] * 0.4) * 0.9) *
			clouds.colour[k],
	);
	return sky.map((c, k) => c + (lit[k] - c) * share);
}

/**
 * The layer's WGSL, part of the place's shader module (webgpu.ts's SHADER):
 * fsCloudLayer draws the layer into its own texture, fsSkyClouds lays it
 * over the sky. Group 1 is the layer's: the noise, its sampler and the
 * uniform for the one; the layer and its sampler for the other.
 * CLOUD_SIDE: the sun-side read (cloudDetail); off, the clouds are lit by
 * their thickness alone, a read fewer. CLOUD_EVOLVE: a CloudEffect's
 * Evolve, each read of the shapes made at two places and cross-faded
 * (cloudEvolve), a read more for each.
 */
export const CLOUD_WGSL = /* wgsl */ `
struct CloudU { shape: vec4f, tint: vec4f, place: vec4f, light: vec4f, evolve: vec4f, blend: vec4f };
@group(1) @binding(0) var cloudNoise: texture_2d<f32>;
@group(1) @binding(1) var cloudRepeat: sampler;
@group(1) @binding(2) var<uniform> cloudU: CloudU;
@group(1) @binding(3) var cloudLayer: texture_2d<f32>;
@group(1) @binding(4) var cloudEdge: sampler;
override CLOUD_SIDE: bool = true;
override CLOUD_EVOLVE: bool = false;
// The noise's shapes at a point: with Evolve, read at its two places and
// cross-faded as they change (see clouds.ts's cloudEvolve).
fn cloudShapes(p: vec2f) -> vec4f {
	let a = textureSample(cloudNoise, cloudRepeat, p + cloudU.evolve.xy);
	if (!CLOUD_EVOLVE) { return a; }
	let b = textureSample(cloudNoise, cloudRepeat, p + cloudU.evolve.zw);
	return 0.5 + (a - 0.5) * cloudU.blend.x + (b - 0.5) * cloudU.blend.y;
}
// The cloud at a point: its shape and the slow swell from one read, the detail from another.
fn cloudOf(t: vec4f, fine: f32) -> f32 {
	return (t.r + (t.b - 0.5) * ${SLOW_WEIGHT}) * ${1 - FINE_WEIGHT} + fine * ${FINE_WEIGHT};
}
// The cloud layer in a pixel's direction: its colour on the display's scale,
// times its alpha, and its alpha. Every read is made whatever the ray, so
// each is in uniform control flow and its mip level is the pixel's own: far
// off, the sheet is read small, and does not shimmer as the camera turns.
@fragment fn fsCloudLayer(i: SOut) -> @location(0) vec4f {
	let far = u.invViewProj * vec4f(i.ndc, 1.0, 1.0);
	let dir = normalize(far.xyz / far.w - u.camPos.xyz);
	// Where the ray meets the shell (CLOUD_CURVE): its two roots' product is
	// c, so each is found without taking one large number from another.
	let b = (u.camPos.y + ${CLOUD_CURVE}.0) * dir.y;
	let c = (u.camPos.y - cloudU.place.z) * (u.camPos.y + ${2 * CLOUD_CURVE}.0 + cloudU.place.z);
	let disc = b * b - c;
	let s = sqrt(max(disc, 0.0));
	let inside = c < 0.0;
	let t = select(c / max(s - b, 1e-3), c / min(-b - s, -1e-3), inside);
	let hit = inside || (b < 0.0 && disc > 0.0);
	let reach = select(${CLOUD_REACH}.0, clamp(t, 0.0, ${CLOUD_REACH}.0), hit);
	let at = (u.camPos.xz + dir.xz * reach + cloudU.place.xy) * cloudU.place.w;
	let here = cloudShapes(at);
	let fine = textureSample(cloudNoise, cloudRepeat, at * cloudU.light.z + vec2f(0.31, 0.17)).g;
	let d = cloudOf(here, fine);
	let level = cloudU.shape.x;
	let density = cloudU.shape.w;
	let overcast = cloudU.tint.w;
	let cover = smoothstep(level - cloudU.shape.y, level + cloudU.shape.y, d);
	// Thicker inside, and near overcast one even sheet.
	let thick = mix(clamp((d - level) * cloudU.shape.z, 0.0, 1.0), 0.7, overcast * 0.65);
	// The cloud between here and the sun: one read along the sheet towards
	// it. Where there is more, this is a shaded underside; where less, the
	// edge the sun lights.
	var toward = thick;
	var side = 0.5;
	if (CLOUD_SIDE) {
		let there = cloudOf(cloudShapes(at + cloudU.light.xy), fine);
		toward = mix(clamp((there - level) * cloudU.shape.z, 0.0, 1.0), 0.7, overcast * 0.65);
		side = mix(clamp(0.5 + (d - there) * 6.0, 0.0, 1.0), 0.5, overcast);
	}
	let alpha = cover * max(1.0 - exp(-(1.5 + 2.4 * density) * (0.3 + thick)), overcast);
	let shadow = exp(-(thick * 1.0 + toward * 1.5) * (1.0 + 1.2 * density));
	// A silver lining round the sun where the cloud is thin.
	let rim = pow(max(dot(dir, u.sun.xyz), 0.0), 6.0) * (1.0 - thick) * (1.0 - overcast);
	// The sky's light, greyer under an overcast sheet, which hides the blue.
	let blue = (u.zenith.rgb * 0.6 + u.horizon.rgb * 0.4) * 0.9;
	let skyLit = mix(blue, vec3f(dot(blue, vec3f(0.2126, 0.7152, 0.0722))), overcast * 0.65);
	// The sun on the horizon lights them less, as Studio's dusk does.
	let low = clamp(0.35 + u.sun.y * 7.0, 0.0, 1.0);
	// Color tints the sunlight they scatter, and the sky's light on them a little less.
	let sunLit = (0.1 + 0.72 * shadow) * mix(0.7, 1.3, side) * mix(1.0, 0.32, overcast);
	let lit = u.sunColour.rgb * cloudU.tint.rgb * low * (sunLit + rim * 1.6)
		+ skyLit * mix(vec3f(1.0), cloudU.tint.rgb, 0.7) * mix(1.0, 0.75, thick) * mix(1.0, 0.72, overcast);
	// Far off, into the horizon's colour, then gone at the shell's horizon.
	let off = clamp(reach / cloudU.light.w, 0.0, 1.0);
	let horizon = mix(u.zenith.rgb, u.horizon.rgb, clamp(1.0 - abs(dir.y) / 0.14, 0.0, 1.0));
	let seen = mix(lit, horizon, off * 0.5);
	let a = select(0.0, alpha * (1.0 - smoothstep(0.72, 0.97, off)), hit);
	return vec4f(display(seen) * a, a);
}
// The sky with the cloud layer over it: fsSky's own (skyShownOf, see
// webgpu.ts's cloudShader), the layer laid over it on the display's scale.
@fragment fn fsSkyClouds(i: SOut) -> @location(0) vec4f {
	let c = textureSampleLevel(cloudLayer, cloudEdge, vec2f(i.ndc.x * 0.5 + 0.5, 0.5 - i.ndc.y * 0.5), 0.0);
	let s = skyShownOf(i);
	return vec4f(s.rgb * (1.0 - c.a) + c.rgb, 1.0);
}
`;

/**
 * The layer's fragment shader for WebGL2, after its version line, precision,
 * `ndc` and `invViewProj`, and webgl2.ts's COMMON (L, display): the same
 * arithmetic as fsCloudLayer, line for line. `side`: with the sun-side read;
 * `evolve`: with Evolve's second reads (CLOUD_EVOLVE). The noise is
 * `cloudNoise`, the uniform's six vec4s `cloudU`.
 */
export function cloudLayerGlsl(side: boolean, evolve = false): string {
	return `
uniform sampler2D cloudNoise; uniform vec4 cloudU[${CLOUD_BLOCK / 4}];
out vec4 o;
vec4 cloudShapes(vec2 p) {
	vec4 a = texture(cloudNoise, p + cloudU[4].xy);
${
	evolve
		? `	vec4 b = texture(cloudNoise, p + cloudU[4].zw);
	return 0.5 + (a - 0.5) * cloudU[5].x + (b - 0.5) * cloudU[5].y;
`
		: `	return a;
`
}}
float cloudOf(vec4 t, float fine) {
	return (t.r + (t.b - 0.5) * ${SLOW_WEIGHT}) * ${1 - FINE_WEIGHT} + fine * ${FINE_WEIGHT};
}
void main() {
	vec4 far = invViewProj * vec4(ndc, 1.0, 1.0);
	vec3 dir = normalize(far.xyz / far.w - L[6].xyz);
	float b = (L[6].y + ${CLOUD_CURVE}.0) * dir.y;
	float c = (L[6].y - cloudU[2].z) * (L[6].y + ${2 * CLOUD_CURVE}.0 + cloudU[2].z);
	float disc = b * b - c;
	float s = sqrt(max(disc, 0.0));
	bool inside = c < 0.0;
	float t = inside ? c / min(-b - s, -1e-3) : c / max(s - b, 1e-3);
	bool hit = inside || (b < 0.0 && disc > 0.0);
	float reach = hit ? clamp(t, 0.0, ${CLOUD_REACH}.0) : ${CLOUD_REACH}.0;
	vec2 at = (L[6].xz + dir.xz * reach + cloudU[2].xy) * cloudU[2].w;
	vec4 here = cloudShapes(at);
	float fine = texture(cloudNoise, at * cloudU[3].z + vec2(0.31, 0.17)).g;
	float d = cloudOf(here, fine);
	float level = cloudU[0].x;
	float density = cloudU[0].w;
	float overcast = cloudU[1].w;
	float cover = smoothstep(level - cloudU[0].y, level + cloudU[0].y, d);
	float thick = mix(clamp((d - level) * cloudU[0].z, 0.0, 1.0), 0.7, overcast * 0.65);
	float toward = thick;
	float side = 0.5;
${
	side
		? `	float there = cloudOf(cloudShapes(at + cloudU[3].xy), fine);
	toward = mix(clamp((there - level) * cloudU[0].z, 0.0, 1.0), 0.7, overcast * 0.65);
	side = mix(clamp(0.5 + (d - there) * 6.0, 0.0, 1.0), 0.5, overcast);
`
		: ""
}	float alpha = cover * max(1.0 - exp(-(1.5 + 2.4 * density) * (0.3 + thick)), overcast);
	float shadow = exp(-(thick * 1.0 + toward * 1.5) * (1.0 + 1.2 * density));
	float rim = pow(max(dot(dir, L[0].xyz), 0.0), 6.0) * (1.0 - thick) * (1.0 - overcast);
	vec3 blue = (L[3].rgb * 0.6 + L[4].rgb * 0.4) * 0.9;
	vec3 skyLit = mix(blue, vec3(dot(blue, vec3(0.2126, 0.7152, 0.0722))), overcast * 0.65);
	float low = clamp(0.35 + L[0].y * 7.0, 0.0, 1.0);
	float sunLit = (0.1 + 0.72 * shadow) * mix(0.7, 1.3, side) * mix(1.0, 0.32, overcast);
	vec3 lit = L[1].rgb * cloudU[1].rgb * low * (sunLit + rim * 1.6)
		+ skyLit * mix(vec3(1.0), cloudU[1].rgb, 0.7) * mix(1.0, 0.75, thick) * mix(1.0, 0.72, overcast);
	float off = clamp(reach / cloudU[3].w, 0.0, 1.0);
	vec3 horizon = mix(L[3].rgb, L[4].rgb, clamp(1.0 - abs(dir.y) / 0.14, 0.0, 1.0));
	vec3 seen = mix(lit, horizon, off * 0.5);
	float a = hit ? alpha * (1.0 - smoothstep(0.72, 0.97, off)) : 0.0;
	o = vec4(display(seen) * a, a);
}`;
}
