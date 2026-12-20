/**
 * LensEffect, Roswaal's own (roswaalObjects.ts): a camera's look laid over
 * the finished picture in one full-screen pass, the last before the frame
 * is shown (after the post effects, a SketchbookEffect's page, the
 * selection's lines, antialiasing and upscaling), so a screenshot and a
 * video's frames have it as the view does, and the selection's lines bend
 * with the parts under Distortion. What is worked out without a GPU is
 * here: the uniform block, the shaders' text for both renderers, and the
 * baked texture of grain and dirt. lensGpu.ts and lensGl.ts draw it.
 *
 * The pass reads the picture once, or three times with ChromaticAberration
 * (red and blue apart), once more at the sun's place on the screen for
 * LensDirt, the baked texture twice (grain, dirt) and the glow's wide blur
 * once: no loops, every read in a branch on the uniform alone. Each part
 * is skipped where its amount is none.
 */

import type { LensEffectSettings } from "../../core/lens.js";
import { letterBoxAspect } from "../../core/lens.js";

/** The first Quality level that draws one: any, as it is drawn only where a place has one. */
export const LENS_FROM_LEVEL = 1;

/** Floats in the pass's uniform block: eight vec4s. */
export const LENS_BLOCK = 32;

/** The baked texture's side, texels: grain in red, dirt in green. */
export const LENS_LOOK_SIZE = 512;

/** Distortion 1's bend: a pixel at the picture's corner is read this much further out, before the picture is fitted back. */
export const LENS_BEND = 0.1;
/** ChromaticAberration 1's split, red outwards and blue inwards: a share of the distance from the middle. */
export const LENS_SPLIT = 0.012;
/** Grain 1's strength in the mid-tones: the noise's spread times this, in display values. */
export const LENS_GRAIN = 0.32;

/** What a frame gives the pass beside the settings. */
export interface LensFrame {
	width: number;
	height: number;
	/** The grain's offset into the baked texture this frame, texels: moved only while the view moves. */
	seed: [number, number];
	/** A SketchbookEffect's page drawn under it: no grain, the paper has its own tooth. */
	paged: boolean;
	/** The sun on the screen, as a share across and down, and its light (display values); null where it is not. */
	sun: { at: [number, number]; light: [number, number, number] } | null;
	/** The glow's wide blur laid this frame: its strength, and its rectangle in pixels. */
	glow: { gain: number; rect: readonly [number, number, number, number] } | null;
}

/**
 * The uniform block (LENS_WGSL's `u`, LENS_GLSL's `u[8]`):
 * 0 vignette, shape (1 Wide), split, bend;
 * 1 vignette colour, grain;
 * 2 grain's texels a pixel, its offset (x, y), dirt;
 * 3 width, height, 1 / width, 1 / height;
 * 4 the picture's half width and height inside the bars, pixels; the sun's place;
 * 5 the sun on the screen (0 or 1), the glow's strength, 0, 0;
 * 6 the glow's rectangle, pixels;
 * 7 the sun's light, 0.
 */
export function lensBlock(lens: LensEffectSettings, frame: LensFrame): Float32Array {
	const out = new Float32Array(LENS_BLOCK);
	const { width: w, height: h } = frame;
	const aspect = letterBoxAspect(lens.letterBox);
	// The picture between the bars: as wide as the view and less high, or as high and less wide.
	let [hw, hh] = [w / 2, h / 2];
	if (aspect !== null) {
		if (aspect > w / h) hh = Math.min(hh, Math.round(w / aspect / 2));
		else hw = Math.min(hw, Math.round((h * aspect) / 2));
	}
	const unit = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
	out.set([
		unit(lens.vignette),
		lens.vignetteShape === "Wide" ? 1 : 0,
		unit(lens.chromaticAberration) * LENS_SPLIT,
		Math.min(1, Math.max(-1, lens.distortion || 0)) * LENS_BEND,
	]);
	out.set([...lens.vignetteColor.map(unit), frame.paged ? 0 : unit(lens.grain)], 4);
	out.set(
		[lens.grainSize === "Coarse" ? 0.5 : 1, frame.seed[0], frame.seed[1], unit(lens.lensDirt)],
		8,
	);
	out.set([w, h, 1 / w, 1 / h], 12);
	out.set([hw, hh, frame.sun?.at[0] ?? 0, frame.sun?.at[1] ?? 0], 16);
	out.set([frame.sun ? 1 : 0, frame.glow?.gain ?? 0, 0, 0], 20);
	out.set(frame.glow ? [...frame.glow.rect] : [0, 0, 0, 0], 24);
	out.set([...(frame.sun?.light ?? [0, 0, 0]), 0], 28);
	return out;
}

/**
 * Where the sun is on the screen, as a share across and down, from the
 * view-projection (columns first) and the direction towards it; null
 * behind the camera or well off the screen (past half a screen, where the
 * dirt it lights could not reach).
 */
export function sunOnScreen(
	vp: ArrayLike<number>,
	sun: readonly number[],
): [number, number] | null {
	const [x, y, z] = sun;
	const w = vp[3] * x + vp[7] * y + vp[11] * z;
	if (w <= 1e-6) return null;
	const cx = (vp[0] * x + vp[4] * y + vp[8] * z) / w;
	const cy = (vp[1] * x + vp[5] * y + vp[9] * z) / w;
	if (Math.abs(cx) > 2 || Math.abs(cy) > 2) return null;
	return [cx * 0.5 + 0.5, 0.5 - cy * 0.5];
}

/** The sun's light for the dirt, display values: its colour, at most 1 a channel. */
export function sunLight(colour: readonly number[]): [number, number, number] {
	const c = (v: number) => Math.min(1, Math.max(0, v || 0)) ** (1 / 2.2);
	return [c(colour[0]), c(colour[1]), c(colour[2])];
}

/** The grain's offset for a frame: a step of a small hash of the frame's count, whole texels. */
export function grainSeed(step: number): [number, number] {
	let h = Math.imul(step + 1, 2654435761) >>> 0;
	const x = h % LENS_LOOK_SIZE;
	h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
	return [x, h % LENS_LOOK_SIZE];
}

/** A small seeded generator, 0 to 1: the same texture every time. */
function seeded(seed: number): () => number {
	let s = seed >>> 0;
	return () => {
		s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
		return s / 4294967296;
	};
}

/**
 * The baked texture, LENS_LOOK_SIZE square, RGBA8: red the grain (noise
 * about mid-grey, near Gaussian, a texel each), green the dirt on the lens
 * (soft smudges, a few streaks and fine specks, as a dusty lens shows round
 * a bright light). Both repeat across the edges.
 */
export function lensLookPixels(size = LENS_LOOK_SIZE): Uint8Array {
	const out = new Uint8Array(size * size * 4);
	const random = seeded(0x1e45);
	// Grain: the mean of four, spread to fill the bytes.
	for (let i = 0; i < size * size; i++) {
		const sum = random() + random() + random() + random();
		const z = (sum - 2) / 0.5774;
		out[i * 4] = Math.max(0, Math.min(255, Math.round(128 + z * 42)));
		out[i * 4 + 3] = 255;
	}
	// Dirt, in floats first, then bytes.
	const dirt = new Float32Array(size * size);
	const blob = (cx: number, cy: number, rx: number, ry: number, turn: number, strength: number) => {
		const reach = Math.ceil(3 * Math.max(rx, ry));
		const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
		for (let dy = -reach; dy <= reach; dy++)
			for (let dx = -reach; dx <= reach; dx++) {
				const u = (dx * cos + dy * sin) / rx;
				const v = (-dx * sin + dy * cos) / ry;
				const d = u * u + v * v;
				if (d > 9) continue;
				const x = (((Math.round(cx) + dx) % size) + size) % size;
				const y = (((Math.round(cy) + dy) % size) + size) % size;
				dirt[y * size + x] += strength * Math.exp(-d);
			}
	};
	const k = size / 512;
	// Smudges: wide and faint.
	for (let n = 0; n < 34; n++) {
		const r = (10 + random() * 40) * k;
		blob(
			random() * size,
			random() * size,
			r,
			r * (0.6 + random() * 0.4),
			random() * Math.PI,
			0.12 + random() * 0.22,
		);
	}
	// Streaks: a wipe across the glass.
	for (let n = 0; n < 7; n++) {
		const r = (30 + random() * 60) * k;
		blob(
			random() * size,
			random() * size,
			r,
			r * (0.06 + random() * 0.08),
			random() * Math.PI,
			0.18 + random() * 0.2,
		);
	}
	// Specks: dust, small and bright, some with a soft ring of their own.
	for (let n = 0; n < 220; n++) {
		const r = (0.8 + random() * random() * 4) * k;
		const x = random() * size;
		const y = random() * size;
		blob(x, y, r, r, 0, 0.35 + random() * 0.65);
		if (random() < 0.15) blob(x, y, r * 3, r * 3, 0, 0.12);
	}
	for (let i = 0; i < size * size; i++)
		out[i * 4 + 1] = Math.round(255 * Math.min(1, dirt[i] / (1 + dirt[i] * 0.35)));
	return out;
}

/**
 * The pass's fragment, in WGSL. `src` is the picture, `edge` a linear
 * sampler clamped at the edges, `look` the baked texture with `wrap`
 * repeating, `glow` the glow's wide blur (black where there is none).
 */
export const LENS_WGSL = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var edge: sampler;
@group(0) @binding(2) var<uniform> u: array<vec4f, 8>;
@group(0) @binding(3) var look: texture_2d<f32>;
@group(0) @binding(4) var wrap: sampler;
@group(0) @binding(5) var glow: texture_2d<f32>;
struct LensOut { @builtin(position) clip: vec4f, @location(0) uv: vec2f };
@vertex fn vsLens(@builtin(vertex_index) i: u32) -> LensOut {
	let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
	var o: LensOut;
	o.clip = vec4f(xy, 0.0, 1.0);
	o.uv = vec2f(xy.x * 0.5 + 0.5, 0.5 - xy.y * 0.5);
	return o;
}
@fragment fn fsLens(i: LensOut) -> @location(0) vec4f {
	let px = i.clip.xy;
	let pic = u[4].xy;
	let mid = 0.5 * u[3].xy;
	// LetterBox: past the picture, the bars.
	if (any(abs(px - mid) > pic)) { return vec4f(0.0, 0.0, 0.0, 1.0); }
	let aspect = u[3].x * u[3].w;
	let d = i.uv - 0.5;
	// Distortion: read further out (barrel) or nearer in (pincushion) by the
	// square of the distance from the middle, the corner 1, and fitted back so
	// the corners read the corners: nothing is read from past the picture.
	let sq = d * vec2f(aspect, 1.0);
	let r2 = dot(sq, sq) / (0.25 * (aspect * aspect + 1.0));
	let at = 0.5 + d * (1.0 + u[0].w * r2) / (1.0 + max(u[0].w, 0.0));
	var c = textureSampleLevel(src, edge, at, 0.0).rgb;
	// ChromaticAberration: red read further out, blue nearer in, none in the middle.
	if (u[0].z > 0.0) {
		let off = (at - 0.5) * u[0].z;
		c.r = textureSampleLevel(src, edge, at + off, 0.0).r;
		c.b = textureSampleLevel(src, edge, at - off, 0.0).b;
	}
	// LensDirt: lit by bright pixels, the glow's wide blur and the sun where it is seen.
	if (u[2].w > 0.0) {
		let dirt = textureSampleLevel(look, wrap, px * u[3].w * 0.8, 0.0).g;
		let bright = max(c.r, max(c.g, c.b));
		var light = c * smoothstep(0.7, 1.0, bright) * 0.6;
		if (all(px >= u[6].xy) && all(px < u[6].zw)) {
			light += min(textureSampleLevel(glow, edge, i.uv, 0.0).rgb * u[5].y, vec3f(2.0));
		}
		if (u[5].x > 0.5) {
			let s = textureSampleLevel(src, edge, u[4].zw, 0.0).rgb;
			let seen = smoothstep(0.4, 0.75, max(s.r, max(s.g, s.b)));
			let fromSun = (i.uv - u[4].zw) * vec2f(aspect, 1.0);
			light += u[7].rgb * seen * exp(-dot(fromSun, fromSun) * 9.0) * 1.5;
		}
		c += dirt * u[2].w * light;
	}
	// Vignette: within the picture, its corner 1; Round a circle, Wide an oval.
	if (u[0].x > 0.0) {
		let q = (px - mid) / pic;
		let pa = pic.x / pic.y;
		let circle = length(q * vec2f(pa, 1.0)) / sqrt(pa * pa + 1.0);
		let rho = select(circle, length(q) * 0.70710678, u[0].y > 0.5);
		let fall = smoothstep(0.2, 1.0, rho);
		c = mix(c, u[1].rgb, min(1.0, u[0].x * 1.25 * fall * fall));
	}
	// Grain: the film's, over the vignette, strongest in the mid-tones.
	if (u[1].w > 0.0) {
		let n = textureSampleLevel(look, wrap, (px * u[2].x + u[2].yz) / ${LENS_LOOK_SIZE}.0, 0.0).r - 0.5;
		let l = clamp(dot(c, vec3f(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
		c += n * u[1].w * ${LENS_GRAIN} * (0.35 + 2.6 * l * (1.0 - l));
	}
	return vec4f(clamp(c, vec3f(0.0), vec3f(1.0)), 1.0);
}
`;

/** The same pass for WebGL2: the full-screen triangle's vertex shader, then the fragment. */
export const LENS_GLSL_VS = `#version 300 es
out vec2 uv;
void main() {
	vec2 xy = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0;
	uv = vec2(xy.x * 0.5 + 0.5, xy.y * 0.5 + 0.5);
	gl_Position = vec4(xy, 0.0, 1.0);
}`;

/**
 * As LENS_WGSL's fsLens, with WebGL2's rows counted from the bottom: `uv`
 * and the pixel turned to count from the top, as the block's places do.
 */
export const LENS_GLSL_FS = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src;
uniform sampler2D look;
uniform sampler2D glow;
uniform vec4 u[8];
out vec4 o;
// The picture's own rows count from the bottom: a place from the top read there.
vec3 picture(vec2 at) { return textureLod(src, vec2(at.x, 1.0 - at.y), 0.0).rgb; }
void main() {
	vec2 px = vec2(gl_FragCoord.x, u[3].y - gl_FragCoord.y);
	vec2 top = vec2(uv.x, 1.0 - uv.y);
	vec2 half_ = u[4].xy;
	vec2 mid = 0.5 * u[3].xy;
	if (any(greaterThan(abs(px - mid), half_))) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
	float aspect = u[3].x * u[3].w;
	vec2 d = top - 0.5;
	vec2 sq = d * vec2(aspect, 1.0);
	float r2 = dot(sq, sq) / (0.25 * (aspect * aspect + 1.0));
	vec2 at = 0.5 + d * (1.0 + u[0].w * r2) / (1.0 + max(u[0].w, 0.0));
	vec3 c = picture(at);
	if (u[0].z > 0.0) {
		vec2 off = (at - 0.5) * u[0].z;
		c.r = picture(at + off).r;
		c.b = picture(at - off).b;
	}
	if (u[2].w > 0.0) {
		float dirt = textureLod(look, px * u[3].w * 0.8, 0.0).g;
		float bright = max(c.r, max(c.g, c.b));
		vec3 light = c * smoothstep(0.7, 1.0, bright) * 0.6;
		if (all(greaterThanEqual(px, u[6].xy)) && all(lessThan(px, u[6].zw))) {
			light += min(textureLod(glow, vec2(uv.x, uv.y), 0.0).rgb * u[5].y, vec3(2.0));
		}
		if (u[5].x > 0.5) {
			vec3 s = picture(u[4].zw);
			float seen = smoothstep(0.4, 0.75, max(s.r, max(s.g, s.b)));
			vec2 fromSun = (top - u[4].zw) * vec2(aspect, 1.0);
			light += u[7].rgb * seen * exp(-dot(fromSun, fromSun) * 9.0) * 1.5;
		}
		c += dirt * u[2].w * light;
	}
	if (u[0].x > 0.0) {
		vec2 q = (px - mid) / half_;
		float pa = half_.x / half_.y;
		float round_ = length(q * vec2(pa, 1.0)) / sqrt(pa * pa + 1.0);
		float rho = u[0].y > 0.5 ? length(q) * 0.70710678 : round_;
		float fall = smoothstep(0.2, 1.0, rho);
		c = mix(c, u[1].rgb, min(1.0, u[0].x * 1.25 * fall * fall));
	}
	if (u[1].w > 0.0) {
		float n = textureLod(look, (px * u[2].x + u[2].yz) / ${LENS_LOOK_SIZE}.0, 0.0).r - 0.5;
		float l = clamp(dot(c, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
		c += n * u[1].w * ${LENS_GRAIN} * (0.35 + 2.6 * l * (1.0 - l));
	}
	o = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;
