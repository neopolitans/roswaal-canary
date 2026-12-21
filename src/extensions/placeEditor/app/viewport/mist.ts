/**
 * A MistEffect: fog that lies low, which the Atmosphere's haze (the same at
 * every height) cannot draw. Thick below its Height, thinning above it over
 * its Falloff, it fills valleys and lies on water.
 *
 * Its thickness at a height is a smooth step, 1 / (1 + e^(b (y - Height))),
 * b = MIST_STEEP / Falloff, whose integral along a straight ray has a closed
 * form (a difference of two softplus terms), so each pixel finds how much
 * mist lies between the camera and what the depth says it sees in a few
 * operations: no march along the ray, no texture read for it. Its density
 * is set so that Density is the share of something Distance away, inside
 * the mist, that is hidden. The sky, at no depth, is seen through all of
 * it (MIST_SKY studs), so the horizon whitens below its top, the sky above
 * is clear, and a valley far off fills as one near does.
 *
 * The mist is lit by the sky (the horizon's brightness, so it darkens at
 * night) in its Color, and glows toward the sun in its SunColor, as a mist
 * lit from behind does. It is laid over the place once the place and its
 * see-through parts are drawn and before beams, particles and the post
 * effects, as the Atmosphere's haze is part of the place: the depth of
 * field blurs it, the colour correction grades it, and a SketchbookEffect's
 * page is drawn from the place with it, so it reads as a soft wash there.
 *
 * Patchiness breaks it into wisps: a baked noise (MIST_NOISE_SIZE a side,
 * made once from arithmetic alone) read twice at the middle of the ray's
 * stretch inside the mist, at two scales and moving at two speeds, the
 * second shifted with height so the wisps change as they rise. Only two
 * reads, at a level of detail from the distance, never in a loop. A long
 * stretch of mist evens out, as many wisps behind one another do. The
 * wisps drift with the effect's Speed and Direction, and with
 * Workspace.GlobalWind as its Wind says (mistAsDrawn).
 *
 * Nothing here touches the GPU: the block both renderers' shaders read, the
 * noise's bytes, and the mist's arithmetic on the CPU for the tests.
 */

import type { LightingParams, MistSettings } from "../../core/lighting.js";
import { invert } from "./math.js";

/** One of the wisps' noise texture's sides, in texels: it repeats. */
export const MIST_NOISE_SIZE = 128;
/** Words in the mist's uniform block: see mistBlock. */
export const MIST_BLOCK = 48;
/**
 * The smooth step's steepness over a Falloff: from 0.88 thick to 0.12 over
 * Falloff studs, centred on Height.
 */
export const MIST_STEEP = 4;
/** The share of what lies Distance away that Density 1 hides: not quite all. */
export const MIST_MOST = 0.98;
/** How far a ray that meets nothing is taken through the mist, studs: as good as all of it. */
export const MIST_SKY = 100000;
/**
 * How far off a mist seen from above it fades into the air before it, studs:
 * at this far to its top, about a third of it shows. Without it, everything
 * under the horizon was whole mist and everything over it none, in a line.
 */
export const MIST_FAR = 3000;
/** How much brighter than its Color the mist is, under a sky as bright as the horizon. */
const SKY_LIGHT = 1.0;
/** How much of the sun's light, high in the sky, lights it from every side. */
const SUN_LIGHT = 0.2;
/** How much of the sun's light it glows toward the sun with, at Glow 1. */
const SUN_GLOW = 1.6;
/** The noise's features across one tile, in its first octave. */
const NOISE_FEATURES = 4;
/** Each wisp layer's tile in WispSize: a wisp is a quarter of the first octave's feature. */
const TILE_WISPS = NOISE_FEATURES;
/** How much slower, and at what angle, the second wisp layer drifts: so the shapes change as they go. */
const SECOND_RATE = 0.62;
const SECOND_TURN = (25 * Math.PI) / 180;
/** The second layer's tile against the first's: larger wisps. */
const SECOND_SCALE = 1.9;

/**
 * A MistEffect as the view draws it: its wisps' motion, the drift and
 * GlobalWind where its Wind says (Preview while Settings' Preview GlobalWind
 * is on, Always even with it off, Off never). None without wisps.
 */
export function mistAsDrawn(mist: MistSettings, preview: boolean): MistSettings {
	const follows = mist.wind === "Always" || (mist.wind === "Preview" && preview);
	const global = follows ? mist.globalWind : [0, 0];
	const motion: [number, number] =
		mist.patchiness > 0 ? [global[0] + mist.drift[0], global[1] + mist.drift[1]] : [0, 0];
	return { ...mist, motion };
}

/** Whether a mist is drawn at all: some Density. */
export function mistShown(mist: MistSettings | undefined): mist is MistSettings {
	return !!mist && mist.density > 0;
}

/** Whether the mist changes with time alone: wisps that move. */
export function mistMoves(mist: MistSettings | undefined): boolean {
	return mistShown(mist) && mist.patchiness > 0 && (mist.motion[0] !== 0 || mist.motion[1] !== 0);
}

/** Its density, per stud, at full thickness: Density's share hidden over Distance. */
export function mistPerStud(mist: Pick<MistSettings, "density" | "distance">): number {
	const hidden = Math.min(MIST_MOST, Math.max(0, mist.density) * MIST_MOST);
	return -Math.log(1 - hidden) / Math.max(1, mist.distance);
}

const softplus = (x: number) => Math.max(x, 0) + Math.log1p(Math.exp(-Math.abs(x)));

/**
 * The mist's mean thickness, 0 to 1, along a ray from height `y0` climbing
 * `dy` studs over its length: what the shaders work out (mistMean).
 */
export function mistMean(mist: Pick<MistSettings, "height" | "falloff">, y0: number, dy: number) {
	const b = MIST_STEEP / Math.max(1e-3, mist.falloff);
	const u0 = b * (y0 - mist.height);
	const u1 = b * (y0 + dy - mist.height);
	const du = u1 - u0;
	if (Math.abs(du) < 1e-3) return 1 / (1 + Math.exp((u0 + u1) / 2));
	return (softplus(-u0) - softplus(-u1)) / du;
}

/** The share left of a mist seen from height `y0` along a ray climbing `dirY`: see MIST_FAR. */
function mistNear(mist: Pick<MistSettings, "height">, y0: number, dirY: number, d: number) {
	const entry = Math.min(Math.max(y0 - mist.height, 0) / Math.max(-dirY, 1e-6), d) / MIST_FAR;
	return Math.exp(-entry * entry);
}

/**
 * The share of what lies `distance` studs along `dir` (a unit vector) from
 * `eye` that the mist hides, without wisps, as the shaders take it.
 */
export function mistHides(
	mist: MistSettings,
	eye: readonly number[],
	dir: readonly number[],
	distance: number,
): number {
	const d = Math.min(distance, MIST_SKY);
	const tau = mistPerStud(mist) * d * mistMean(mist, eye[1], dir[1] * d);
	return (1 - Math.exp(-tau)) * mistNear(mist, eye[1], dir[1], d);
}

const luminance = (c: readonly number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/**
 * The mist's light, linear: its Color lit by the sky, and what it adds
 * looking straight at the sun, its SunColor by the sun's light and Glow.
 */
export function mistLight(
	mist: MistSettings,
	lighting: Pick<LightingParams, "horizon" | "sunColour" | "sun">,
): { base: number[]; sun: number[] } {
	// The sky's light, and a share of the sun's as it climbs.
	const sky =
		luminance(lighting.horizon) * SKY_LIGHT +
		luminance(lighting.sunColour) * SUN_LIGHT * Math.min(1, Math.max(0, lighting.sun[1] * 2));
	const sun = luminance(lighting.sunColour) * mist.glow * SUN_GLOW;
	return {
		base: mist.colour.map((c) => c * sky),
		sun: mist.sunColour.map((c) => c * sun),
	};
}

/** How a renderer's depth is read back into the view's clip space. */
export interface MistDepth {
	/** Clip-space z from a depth read: depth * scale + bias. */
	scale: number;
	bias: number;
	/** The depth nothing was drawn at: the sky's. */
	sky: number;
	/** A clip-space z of a point at the near plane, for each pixel's ray. */
	near: number;
}

/** WebGPU's reversed depth, and WebGL2's with EXT_clip_control: clip z is the depth, the sky at 0. */
export const MIST_DEPTH_REVERSED: MistDepth = { scale: 1, bias: 0, sky: 0, near: 1 };
/** WebGL2's own: clip z from -1 to 1, the sky at 1. */
export const MIST_DEPTH_GL: MistDepth = { scale: 2, bias: -1, sky: 1, near: -1 };

/** Where the wisps' two layers have drifted to by `seconds`, in tiles, each from 0 to 1. */
export function mistOffsets(mist: MistSettings, seconds: number): number[] {
	const tile = Math.max(1, mist.wispSize * TILE_WISPS);
	const [mx, mz] = mist.motion;
	const c = Math.cos(SECOND_TURN);
	const s = Math.sin(SECOND_TURN);
	const frac = (v: number) => v - Math.floor(v);
	// The noise moves with the wind: read where it was, so less.
	const a = [(-mx * seconds) / tile, (-mz * seconds) / tile];
	const k = (SECOND_RATE * seconds) / (tile * SECOND_SCALE);
	const b = [-(mx * c - mz * s) * k, -(mx * s + mz * c) * k];
	return [frac(a[0]), frac(a[1]), frac(b[0]), frac(b[1])];
}

/**
 * The mist's uniform block (MIST_BLOCK words), as both renderers' shaders
 * read it: the view-projection's inverse, the eye, the mist's layer and
 * light, the sun, the wisps and the depth's reading.
 *
 * `vp` is the view-projection the frame was drawn with; `pixel`, the view's
 * height over a pixel at one stud (for the wisps' level of detail);
 * `seconds`, the wisps' clock.
 */
export function mistBlock(
	mist: MistSettings,
	lighting: Pick<LightingParams, "horizon" | "sunColour" | "sun" | "exposure">,
	vp: ArrayLike<number>,
	eye: readonly number[],
	pixel: number,
	seconds: number,
	depth: MistDepth,
): Float32Array {
	const out = new Float32Array(MIST_BLOCK);
	const m = new Float32Array(16);
	for (let i = 0; i < 16; i++) m[i] = vp[i];
	const inv = invert(m);
	for (let i = 0; i < 16; i++) out[i] = inv[i];
	const light = mistLight(mist, lighting);
	const tile = Math.max(1, mist.wispSize * TILE_WISPS);
	out.set([eye[0], eye[1], eye[2], lighting.exposure], 16);
	out.set(
		[mist.height, MIST_STEEP / Math.max(1e-3, mist.falloff), mistPerStud(mist), MIST_SKY],
		20,
	);
	out.set([light.base[0], light.base[1], light.base[2], mist.falloff], 24);
	out.set([light.sun[0], light.sun[1], light.sun[2], 0], 28);
	out.set([lighting.sun[0], lighting.sun[1], lighting.sun[2], 0], 32);
	out.set([1 / tile, mist.patchiness, pixel * MIST_NOISE_SIZE, 1 / SECOND_SCALE], 36);
	out.set(mistOffsets(mist, seconds), 40);
	out.set([depth.scale, depth.bias, depth.sky, depth.near], 44);
	return out;
}

// -- the noise ----------------------------------------------------------------

/** A whole-number lattice point's hash, 0 to 1, the same for the same point and seed. */
function hash(x: number, y: number, seed: number): number {
	let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1442695041);
	h = Math.imul(h ^ (h >>> 13), 1274126177);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Value noise, 0 to 1, one feature a unit, repeating every `period` units both ways. */
function value(x: number, y: number, period: number, seed: number): number {
	const xi = Math.floor(x);
	const yi = Math.floor(y);
	const fx = x - xi;
	const fy = y - yi;
	const at = (a: number, b: number) =>
		hash(((a % period) + period) % period, ((b % period) + period) % period, seed);
	const ease = (t: number) => t * t * (3 - 2 * t);
	const ux = ease(fx);
	const uy = ease(fy);
	const top = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * ux;
	const bottom = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * ux;
	return top + (bottom - top) * uy;
}

/**
 * The wisps' noise, MIST_NOISE_SIZE a side, one byte a texel, and each
 * smaller level down to one texel, each the mean of four of the one above:
 * three octaves of value noise, stretched so its middle half spans most of
 * the bytes. The same every time.
 */
export function mistNoiseLevels(): Uint8Array[] {
	const n = MIST_NOISE_SIZE;
	const raw = new Float32Array(n * n);
	let lo = Number.POSITIVE_INFINITY;
	let hi = Number.NEGATIVE_INFINITY;
	for (let y = 0; y < n; y++)
		for (let x = 0; x < n; x++) {
			let sum = 0;
			let amp = 1;
			let total = 0;
			for (let o = 0; o < 3; o++) {
				const p = NOISE_FEATURES * 2 ** o;
				sum += value((x / n) * p, (y / n) * p, p, 17 + o) * amp;
				total += amp;
				amp *= 0.5;
			}
			const v = sum / total;
			raw[y * n + x] = v;
			lo = Math.min(lo, v);
			hi = Math.max(hi, v);
		}
	const first = new Uint8Array(n * n);
	for (let i = 0; i < raw.length; i++)
		first[i] = Math.round((255 * (raw[i] - lo)) / Math.max(1e-6, hi - lo));
	const levels = [first];
	for (let size = n / 2; size >= 1; size /= 2) {
		const above = levels[levels.length - 1];
		const next = new Uint8Array(size * size);
		const w = size * 2;
		for (let y = 0; y < size; y++)
			for (let x = 0; x < size; x++) {
				const i = 2 * y * w + 2 * x;
				next[y * size + x] = Math.round(
					(above[i] + above[i + 1] + above[i + w] + above[i + w + 1]) / 4,
				);
			}
		levels.push(next);
	}
	return levels;
}

// -- the shaders ---------------------------------------------------------------

/**
 * The mist's arithmetic, shared by both shaders' text (WGSL and GLSL differ
 * in their declarations alone): `$v3`, `$v4` and `$f` are the vector and
 * float types, `$let` and `$var` how a value is declared.
 */
const MIST_BODY = /* both */ `
	// The ray: from the eye through this pixel's near point.
	$let nearP = m.inv * $v4(ndc, m.depth.w, 1.0);
	$let dir = normalize(nearP.xyz / nearP.w - m.eye.xyz);
	$var dist = m.layer.w;
	if (abs(z - m.depth.z) > 1e-7) {
		$let p = m.inv * $v4(ndc, z * m.depth.x + m.depth.y, 1.0);
		dist = min(length(p.xyz / p.w - m.eye.xyz), m.layer.w);
	}
	// The mean thickness along it: the smooth step's integral, two softplus terms.
	$let u0 = m.layer.y * (m.eye.y - m.layer.x);
	$let u1 = m.layer.y * (m.eye.y + dir.y * dist - m.layer.x);
	$let du = u1 - u0;
	$var mean = 1.0 / (1.0 + exp(0.5 * (u0 + u1)));
	if (abs(du) > 1e-3) {
		$let a = max(-u0, 0.0) + log(1.0 + exp(-abs(u0)));
		$let b = max(-u1, 0.0) + log(1.0 + exp(-abs(u1)));
		mean = (a - b) / du;
	}
	$var tau = m.layer.z * dist * max(mean, 0.0);
	// The wisps: the noise at the middle of the ray's stretch below the mist's top.
	if (m.wisps.y > 0.0) {
		$let top = m.layer.x + m.base.w;
		$var t0 = 0.0;
		$var t1 = dist;
		if (dir.y > 1e-4) { t1 = clamp((top - m.eye.y) / dir.y, 0.0, dist); }
		if (dir.y < -1e-4) { t0 = clamp((top - m.eye.y) / dir.y, 0.0, dist); }
		$let tm = 0.5 * (t0 + t1);
		$let q = m.eye.xyz + dir * tm;
		$let wuv = q.xz * m.wisps.x;
		// Finer with distance: a texel no smaller than a pixel.
		$let lod = log2(max(1.0, tm * m.wisps.z * m.wisps.x));
		$let na = SAMPLE(wuv + m.drift.xy, lod);
		$let nb = SAMPLE(wuv * m.wisps.w + $v2(q.y * m.wisps.x * 0.7, 0.0) + m.drift.zw, lod);
		$let n = na * 0.6 + nb * 0.4;
		// A long stretch evens out, as many wisps behind one another do: by the
		// square root of how many tiles it crosses.
		$let seg = (t1 - t0) * m.wisps.x;
		$let patchy = m.wisps.y / sqrt(1.0 + seg);
		tau = tau * mix(1.0, 2.0 * smoothstep(0.35, 0.65, n), patchy);
	}
	// Seen from above it, less of it the farther off its top is (MIST_FAR).
	$let entry = min(max(m.eye.y - m.layer.x, 0.0) / max(-dir.y, 1e-6), dist) / ${MIST_FAR}.0;
	$let hidden = (1.0 - exp(-tau)) * exp(-entry * entry);
	// Lit by the sky, and toward the sun brighter in its colour.
	$let c = max(dot(dir, m.sun.xyz), 0.0);
	$let c2 = c * c;
	$let c4 = c2 * c2;
	$let toward = 0.6 * c4 * c4 + 0.4 * c2;
	$let lit = m.base.xyz + m.glow.xyz * toward;
`;

/** The mist's shader for WebGPU, for a frame drawn at `samples` a pixel. */
export function mistShaderWgsl(samples: number): string {
	const body = MIST_BODY.replaceAll("$let", "let")
		.replaceAll("$var", "var")
		.replaceAll("$v4", "vec4f")
		.replaceAll("$v3", "vec3f")
		.replaceAll("$v2", "vec2f")
		.replace(/SAMPLE\(([^;]*), lod\);/g, "textureSampleLevel(noise, noiseSampler, $1, lod).r;");
	return /* wgsl */ `
struct Mist {
	inv: mat4x4f, eye: vec4f, layer: vec4f, base: vec4f, glow: vec4f,
	sun: vec4f, wisps: vec4f, drift: vec4f, depth: vec4f,
};
@group(0) @binding(0) var<uniform> m: Mist;
@group(0) @binding(1) var depthIn: ${samples > 1 ? "texture_depth_multisampled_2d" : "texture_depth_2d"};
@group(0) @binding(2) var noise: texture_2d<f32>;
@group(0) @binding(3) var noiseSampler: sampler;
struct VO { @builtin(position) clip: vec4f, @location(0) ndc: vec2f };
@vertex fn vsMist(@builtin(vertex_index) k: u32) -> VO {
	let p = vec2f(f32((k << 1u) & 2u), f32(k & 2u)) * 2.0 - 1.0;
	var o: VO;
	o.clip = vec4f(p, 0.0, 1.0);
	o.ndc = p;
	return o;
}
// Stephen Hill's fit of the ACES curve, as BakingLab (MIT) has it: the place's own display.
fn aces(colour: vec3f) -> vec3f {
	let v = min(colour, vec3f(60000.0));
	let a = v * (v + 0.0245786) - 0.000090537;
	let b = v * (0.983729 * v + 0.4329510) + 0.238081;
	return clamp(a / b, vec3f(0.0), vec3f(1.0));
}
@fragment fn fsMist(i: VO) -> @location(0) vec4f {
	let z = textureLoad(depthIn, vec2i(i.clip.xy), 0);
	let ndc = i.ndc;
${body}
	let shown = pow(aces(lit * m.eye.w), vec3f(1.0 / 2.2));
	return vec4f(shown, hidden);
}
`;
}

/** The mist's fragment shader for WebGL2, with VS_FULL's full-screen triangle (its `uv`). */
export function mistShaderGlsl(): string {
	const body = MIST_BODY.replace(
		/\$(let|var) (\w+) = /g,
		(_, _kind: string, name: string) => `${GL_TYPES[name] ?? "float"} ${name} = `,
	)
		.replaceAll("$v4", "vec4")
		.replaceAll("$v3", "vec3")
		.replaceAll("$v2", "vec2")
		.replace(/SAMPLE\(([^;]*), lod\);/g, "textureLod(noise, $1, lod).r;");
	return /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 colour;
struct Mist {
	mat4 inv; vec4 eye; vec4 layer; vec4 base; vec4 glow;
	vec4 sun; vec4 wisps; vec4 drift; vec4 depth;
};
uniform Mist m;
uniform sampler2D depthIn;
uniform sampler2D noise;
vec3 aces(vec3 light) {
	vec3 v = min(light, vec3(60000.0));
	vec3 a = v * (v + 0.0245786) - 0.000090537;
	vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
	return clamp(a / b, 0.0, 1.0);
}
void main() {
	float z = texelFetch(depthIn, ivec2(gl_FragCoord.xy), 0).r;
	vec2 ndc = uv * 2.0 - 1.0;
${body}
	colour = vec4(pow(aces(lit * m.eye.w), vec3(1.0 / 2.2)), hidden);
}
`;
}

/** The GLSL types of the body's values that are not floats. */
const GL_TYPES: Record<string, string> = {
	nearP: "vec4",
	dir: "vec3",
	p: "vec4",
	q: "vec3",
	wuv: "vec2",
	lit: "vec3",
};
