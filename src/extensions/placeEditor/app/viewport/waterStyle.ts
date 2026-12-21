/**
 * A WaterEffect's looks for Terrain's water (src/core/rbx/roswaalObjects.ts's
 * WaterEffect; waterEffect.ts reads it): Anime, Cartoon, Sketched and
 * Painted, each a pipeline (WebGPU) or program (WebGL2) of its own, built
 * the first time it is drawn, beside the water's own (water.ts), which
 * draws Realistic and the water with no WaterEffect as ever.
 *
 * What each reads, past what the water's own shader does:
 * - how far the point is from where the water ends, at the shore or a part
 *   in it: the field waterFoam.ts bakes round the camera, read once, and
 *   past its edge the vertex's depth times SHORE_SLOPE;
 * - the wave texture's two layers, as the water's own reads them, their
 *   slopes also drawing Cartoon's crests and Sketched's ripples;
 * - the grain: the wave texture's blue, read once more (Anime's sparkles,
 *   Cartoon's foam, Sketched's strokes, Painted's granulation).
 * No noise is worked out per pixel, and no lookup is in a loop.
 *
 * The edges between colours by depth are the water's depth's alone: with
 * how level the eye looks in them too, they slid over the water with it.
 *
 * Anime: two to five flat colours by depth, a lighter band at a glancing
 * look where the sky would show, the sun's highlight broken by the grain
 * into sparkles in two flat steps, laid over the bands, and foam: a band at the edge and a
 * line going out from it as the waves' clock runs.
 * Cartoon: two flat colours, a lighter glancing band, an outline at the
 * edge, bubbly foam past it (its edge the grain), and white crests where the
 * waves' slope crosses a value.
 * Sketched: paper, with ink: hatching heavier and crossed where deeper,
 * ripple lines along the waves, the outline, and rings going out from it.
 * Painted: a wash from the shallow colour to the deep one, a second glaze
 * over the deeper water with its edge pooled darker, paper left at the edge
 * with the pigment pooled along it, pale highlights and granulation.
 *
 * With a SketchbookEffect's page drawn over the frame, Sketched and Painted
 * take its PaperTone and LineColor, so the water is on the same page; the
 * page then draws over it as over any surface.
 */

import { WATER_VIEW_GLSL, type WaterState } from "./water.js";
import { FOAM_REACH, FOAM_SIDE, FOAM_STUDS, SHORE_SLOPE } from "./waterFoam.js";

/** Floats in a style's uniform block: seven vec4s. */
export const WATER_STYLE_UNIFORM = 28;

/** Studs of water under a point at which it looks about two thirds deep. */
const DEEP_STUDS = 14;

/** A page's paper and ink with no SketchbookEffect: a sketchbook's sheet and a sepia ink, sRGB. */
const PAPER = [244 / 255, 238 / 255, 226 / 255];
const INK = [46 / 255, 38 / 255, 34 / 255];

/** A SketchbookEffect's page drawn over the frame: its paper and ink, sRGB 0 to 1. */
export interface WaterPage {
	paper: readonly number[];
	ink: readonly number[];
}

/**
 * A style's uniforms: its shallow and deep colours (linear) and Bands; the
 * outline's width, studs; the foam's colour and width; the ink and whether
 * a page is drawn; the paper and the waves' clock; and where the foam field
 * lies (its first texel's corner, one over its width, and whether there is
 * one).
 */
export function waterStyleUniforms(water: WaterState, page: WaterPage | null): Float32Array {
	const out = new Float32Array(WATER_STYLE_UNIFORM);
	const e = water.effect;
	const look = water.look;
	if (!e || !look) return out;
	const c = look.colour;
	// From Terrain's WaterColor: the shallow its hue at full strength a third
	// of the way to white, the deep as it is.
	const most = Math.max(c[0], c[1], c[2], 1e-3);
	const shallow = e.colors?.shallow ?? c.map((v) => v / most + (1 - v / most) * 0.35);
	const deep = e.colors?.deep ?? c;
	const lin = (rgb: readonly number[]) => rgb.slice(0, 3).map(linear);
	const style = e.style;
	const outline =
		style === "Cartoon" ? e.outline * 1.2 : style === "Sketched" ? e.outline * 0.45 : 0;
	const ink = style === "Sketched" ? (page?.ink ?? INK) : deep.map((v) => v * 0.22);
	const paper = page?.paper ?? PAPER;
	out.set([...lin(shallow), e.bands], 0);
	out.set([...lin(deep), outline], 4);
	out.set([...lin(e.foamColor), e.foamWidth], 8);
	out.set([...lin(ink), page ? 1 : 0], 12);
	// The waves' clock: seconds at a WaterWaveSpeed of 10, times WaveSpeed, still with Still.
	const speed = e.still ? 0 : (look.waveSpeed / 10) * e.waveSpeed;
	out.set([...lin(paper), water.time() * speed], 16);
	const f = water.foam.current;
	if (f) out.set([f.origin[0], f.origin[1], 1 / (FOAM_SIDE * FOAM_STUDS), 1], 20);
	return out;
}

const f = (v: number) => v.toFixed(4);
const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/**
 * The styles' fragment shader in WGSL, after the place's shader and the
 * water's own (water.ts's WATER_WGSL): fsWaterStyled. WATER_STYLE, an
 * override, says which, so each pipeline holds its own alone.
 */
export const WATER_STYLE_WGSL = /* wgsl */ `
struct WaterStyleU { shallow: vec4f, deep: vec4f, foam: vec4f, ink: vec4f, paper: vec4f, field: vec4f, more: vec4f };
@group(1) @binding(3) var<uniform> ws: WaterStyleU;
@group(1) @binding(4) var foamField: texture_2d<f32>;
@group(1) @binding(5) var fieldSampler: sampler;
// 1 Anime, 2 Cartoon, 3 Sketched, 4 Painted: waterEffect.ts's WATER_STYLES.
override WATER_STYLE: u32 = 1u;
// How far the water at p is from where it ends, studs, smoothed for the foam
// (x) and as it is for the outline (y): the field round the camera, and past
// it the depth under the vertex as a beach's run.
fn waterEdge(p: vec3f, depth: f32) -> vec2f {
	let byDepth = min(max(depth, 0.0) * ${f(SHORE_SLOPE)}, ${f(FOAM_REACH)});
	let uv = (p.xz - ws.field.xy) * ws.field.z;
	let baked = textureSampleLevel(foamField, fieldSampler, clamp(uv, vec2f(0.0), vec2f(1.0)), 0.0).rg * ${f(FOAM_REACH)};
	let off = max(abs(uv.x - 0.5), abs(uv.y - 0.5));
	let past = select(1.0, smoothstep(0.44, 0.5, off), ws.field.w > 0.5);
	return mix(baked, vec2f(byDepth), past);
}
// The waves' two layers as waveSlope reads them, before WaterWaveSize.
fn styleWaves(p: vec2f) -> vec2f {
	let pa = vec2f(p.x * 0.96 - p.y * 0.28, p.x * 0.28 + p.y * 0.96);
	let pb = vec2f(p.x * 0.6 - p.y * 0.8, p.x * 0.8 + p.y * 0.6);
	let a = textureSample(waveMap, waveSampler, pa * wu.scale.x + wu.scroll.xy).xy * 2.0 - 1.0;
	let b = textureSample(waveMap, waveSampler, pb * wu.scale.y + wu.scroll.zw).xy * 2.0 - 1.0;
	let wa = vec2f(a.x * 0.96 + a.y * 0.28, -a.x * 0.28 + a.y * 0.96);
	let wb = vec2f(b.x * 0.6 + b.y * 0.8, -b.x * 0.8 + b.y * 0.6);
	return wa + wb * 0.6;
}
// A line of half-width hw at s (0 on it), smoothed over fw.
fn inkLine(s: f32, hw: f32, fw: f32) -> f32 {
	return 1.0 - smoothstep(hw - fw, hw + fw, s);
}
// Hatching along k (in spacings): a line th of each spacing wide; its mean
// tone where the lines are finer than the pixels.
fn hatch(k: f32, fk: f32, th: f32) -> f32 {
	let s = abs(fract(k + 0.5) - 0.5);
	return mix(inkLine(s, th * 0.5, fk), th, smoothstep(0.2, 0.45, fk));
}
@fragment fn fsWaterStyled(i: WOut) -> @location(0) vec4f {
	let raw = styleWaves(i.world.xz);
	// The waves tilt a style's surface less than the water's own: its shapes stay flat.
	let slope = raw * wu.look.x * 0.6;
	let toEye = u.camPos.xyz - i.world;
	let d = length(toEye);
	let v = toEye / max(d, 1e-4);
	var n = normalize(i.normal);
	let below = wu.look.z > 0.5;
	if (below) { n = -n; }
	n = normalize(n - vec3f(slope.x, 0.0, slope.y) * n.y);
	if (dot(n, v) < 0.0) { n = normalize(n + v * (0.01 - dot(n, v))); }
	let lit = u.ambient.rgb + vec3f(u.fog.w, u.fogColour.w, u.hazeColour.w) + u.sunColour.rgb * max(u.sun.y, 0.0) * 0.5;
	let cosv = clamp(dot(n, v), 0.0, 1.0);
	let fres = 0.02 + 0.98 * pow(1.0 - cosv, 5.0);
	let ends = waterEdge(i.world, i.depth);
	let e = ends.x;
	// Every derivative here, before any branch. fe also keeps each line along
	// the edge a few pixels wide where the water is seen edge on: there a
	// stud of foam is less than a pixel tall.
	let fe = max(fwidth(e), 1e-3);
	let fo = max(fwidth(ends.y), 1e-3);
	// How deep it looks, 0 to 1: by the water under it, lighter as the eye looks across it.
	let glance = 1.0 - clamp(abs(v.y), 0.0, 1.0);
	let deep = 1.0 - exp(-max(i.depth, 0.0) / ${f(DEEP_STUDS)});
	let t = deep * mix(1.0, 0.3, smoothstep(0.3, 0.95, glance));
	let ft = max(fwidth(deep), 1e-4);
	let fr = fwidth(raw);
	// Studs from the camera across the water: Sketched's strokes run round it, across the view.
	let across = length(u.camPos.xz - i.world.xz);
	let facross = fwidth(across);
	if (below) {
		// Looking up through it, as the water's own: the deep colour past the circle of sky.
		let through = smoothstep(0.62, 0.72, cosv);
		let outDir = refract(-v, n, 1.33);
		var c = mix(ws.deep.rgb * lit, skyLight(normalize(outDir + vec3f(0.0, 1e-4, 0.0))), through * (1.0 - fres));
		c = air(c, d, i.world.y);
		return vec4f(waterView(display(c), -1.0), clamp(mix(1.0, 1.0 - wu.colour.w * 0.6, through), 0.0, 1.0));
	}
	let a = 1.0 - exp(-(max(i.depth, 0.0) / max(abs(v.y), 0.2)) / max(wu.look.w, 1e-3));
	let h = normalize(u.sun.xyz + v);
	let spec = pow(max(dot(n, h), 0.0), 200.0) * step(0.0, u.sun.y);
	let sheenAt = fres * wu.look.y;
	let S = ws.shallow.rgb;
	let D = ws.deep.rgb;
	let w = ws.foam.w;
	let hasFoam = step(0.01, w);
	let ow = ws.deep.w;
	let time = ws.paper.w;
	var col = S;
	var ink = 0.0;
	var cover = 1.0;
	var glow = vec3f(0.0);
	if (WATER_STYLE == 1u) {
		let bands = ws.shallow.w;
		// The step nearest, smoothed over a pixel.
		let at = max(round(deep * bands), 1.0);
		let stepAt = at - 1.0 + smoothstep(-ft, ft, deep - at / bands);
		col = mix(S, D, min(stepAt, bands - 1.0) / max(bands - 1.0, 1.0));
		col = mix(col, mix(S, vec3f(1.0), 0.5), smoothstep(0.28, 0.32, sheenAt) * 0.7);
		// The sun's highlight broken by the grain into sparkles a fraction of a
		// stud across, in two flat steps; fewer close by, where the waves'
		// tilt would spread it over much of the view.
		let glint = spec * (0.3 + 1.4 * textureSample(waveMap, waveSampler, i.world.xz * 0.9).b) * mix(0.7, 1.0, smoothstep(15.0, 80.0, d));
		let ew = e + raw.x * w * 0.18;
		let band = inkLine(ew, max(w * 0.7, fe * 2.5), fe);
		let ph = fract(time * 0.2);
		let ring = inkLine(abs(ew - w * (1.0 + 1.4 * ph)), w * 0.1 * (1.0 - ph) + fe * 0.5, fe) * (1.0 - ph * ph);
		let foam = max(band, ring) * hasFoam;
		col = mix(col, ws.foam.rgb, foam);
		// Laid over the bands, not mixed into them: near white, and lit by the sun past the shading.
		let outer = smoothstep(0.75, 0.8, glint) * (1.0 - foam);
		let inner = smoothstep(1.1, 1.15, glint) * (1.0 - foam);
		col = mix(mix(col, vec3f(0.9, 0.97, 1.0), outer), vec3f(1.0), inner);
		glow = u.sunColour.rgb * (outer * 0.4 + inner * 0.8);
		cover = max(mix(0.8, 1.0, a), foam);
	} else if (WATER_STYLE == 2u) {
		col = mix(S, D, smoothstep(0.5 - ft, 0.5 + ft, deep));
		col = mix(col, mix(S, vec3f(1.0), 0.35), smoothstep(0.33, 0.37, sheenAt) * 0.8);
		let blob = textureSample(waveMap, waveSampler, i.world.xz * 0.19).b;
		// Crests: where the waves' slope crosses a value, as the waves are big enough to show.
		let cr = raw.x * 0.8 + raw.y * 0.6;
		let fcr = fr.x * 0.8 + fr.y * 0.6;
		// Each crossing's one side alone: arcs, not rings.
		let crest = inkLine(abs(cr - 0.9), 0.05, fcr) * smoothstep(0.0, 0.25, raw.y - raw.x * 0.3) * (1.0 - smoothstep(0.15, 0.4, fcr)) * smoothstep(0.0, 0.12, wu.look.x);
		let edge = max(ow, fe * 1.5) + max(w * (0.45 + 0.9 * blob), fe * 2.5);
		let bubbles = smoothstep(0.8, 0.84, blob) * inkLine(e, edge + w * 0.8, fe);
		let foam = max(inkLine(e, edge, fe), bubbles) * hasFoam;
		col = mix(col, ws.foam.rgb, max(foam, crest * 0.9));
		ink = inkLine(ends.y, max(ow, fo * 1.5), fo) * step(0.001, ow);
		cover = max(mix(0.85, 1.0, a), max(foam, ink));
	} else if (WATER_STYLE == 3u) {
		col = mix(ws.paper.rgb, S, 0.12);
		// Strokes across the view, broken where the grain is light, the hand's
		// wobble the waves': heavier where deeper, doubled where deepest.
		let dash = smoothstep(0.38, 0.5, textureSample(waveMap, waveSampler, i.world.xz * 0.09).b);
		let k = across / 1.1 + raw.x * 0.5;
		let fk = facross / 1.1;
		let shade = clamp(t * 1.1, 0.0, 1.0);
		let h1 = hatch(k, fk, 0.4 * smoothstep(0.1, 1.0, shade)) * dash;
		let h2 = hatch(k + 0.5, fk, 0.3 * smoothstep(0.75, 1.0, shade)) * (1.0 - dash);
		// Ripples: lines along the waves' slope.
		let r = raw.x * 0.8 + raw.y * 0.6;
		let fr2 = fr.x * 0.8 + fr.y * 0.6;
		let rip = inkLine(abs(abs(r) - 0.8), 0.03, fr2) * (1.0 - smoothstep(0.1, 0.35, fr2));
		// The outline, and rings going out from it.
		let ph = fract(time * 0.2);
		let r1 = inkLine(abs(e - ow - w * (0.7 + ph)), 0.06 + fe * 0.5, fe);
		let r2 = inkLine(abs(e - ow - w * (1.7 + ph)), 0.05 + fe * 0.5, fe) * (1.0 - ph);
		let edge = inkLine(ends.y, max(ow, fo * 1.2), fo) * step(0.001, ow);
		ink = max(max(max(h1, h2) * 0.85, rip * 0.9), max(max(r1, r2 * 0.7) * hasFoam, edge));
		cover = max(mix(0.88, 1.0, a), ink);
	} else {
		let g = textureSample(waveMap, waveSampler, i.world.xz * 0.21).b;
		let tt = t + (g - 0.5) * 0.12;
		col = mix(mix(S, D, smoothstep(0.05, 0.95, tt)), ws.paper.rgb, 0.15);
		// A second glaze over the deeper water, its edge pooled darker.
		let gt = deep + (g - 0.5) * 0.12;
		let glaze = smoothstep(0.55 - ft, 0.55 + ft, gt);
		col = col * (1.0 - 0.2 * glaze - 0.18 * inkLine(abs(gt - 0.55), 0.03, ft * 2.0));
		// Paper left at the edge, the pigment pooled darker along it.
		let stop = max(w * (0.5 + 0.5 * g), fe * 2.0);
		let paper = inkLine(e, stop, fe) * hasFoam;
		col = col * (1.0 - 0.35 * exp(-max(e - stop, 0.0) / (0.35 + w * 0.25)) * (1.0 - paper) * hasFoam);
		// Lifted to the paper where the sky or the sun shows, the sun's broken by the grain.
		col = mix(col, ws.paper.rgb, smoothstep(0.4, 0.55, sheenAt * 0.8 + spec * 0.5 * (0.3 + 1.4 * g)) * 0.6);
		col = col * (1.0 - 0.1 * (g - 0.5));
		col = mix(col, mix(ws.paper.rgb, ws.foam.rgb, 0.5), paper);
		cover = max(mix(0.55, 0.95, a), paper);
	}
	col = mix(col, ws.ink.rgb, ink);
	var c = col * lit + glow;
	c = air(c, d, i.world.y);
	return vec4f(waterView(display(c), -1.0), clamp(cover, 0.0, 1.0));
}`;

/**
 * The styles' fragment shader's own part in GLSL, as fsWaterStyled: after
 * the place's COMMON and SURFACE, in place of the water's own (water.ts's
 * WATER_FS_GLSL), with WATER_STYLE defined as the style's number.
 */
export const WATER_STYLE_FS_GLSL = `
in vec3 vNormal; in float vDepth;
uniform vec4 W[4];
uniform sampler2D waveMap;
out vec4 o;
${WATER_VIEW_GLSL}
uniform vec4 WS[7];
uniform sampler2D foamField;
vec2 waterEdge(vec3 p, float depth) {
	float byDepth = min(max(depth, 0.0) * ${f(SHORE_SLOPE)}, ${f(FOAM_REACH)});
	vec2 uv = (p.xz - WS[5].xy) * WS[5].z;
	vec2 baked = textureLod(foamField, clamp(uv, 0.0, 1.0), 0.0).rg * ${f(FOAM_REACH)};
	float off = max(abs(uv.x - 0.5), abs(uv.y - 0.5));
	float past = WS[5].w > 0.5 ? smoothstep(0.44, 0.5, off) : 1.0;
	return mix(baked, vec2(byDepth), past);
}
vec2 styleWaves(vec2 p) {
	vec2 pa = vec2(p.x * 0.96 - p.y * 0.28, p.x * 0.28 + p.y * 0.96);
	vec2 pb = vec2(p.x * 0.6 - p.y * 0.8, p.x * 0.8 + p.y * 0.6);
	vec2 a = texture(waveMap, pa * W[3].x + W[2].xy).xy * 2.0 - 1.0;
	vec2 b = texture(waveMap, pb * W[3].y + W[2].zw).xy * 2.0 - 1.0;
	vec2 wa = vec2(a.x * 0.96 + a.y * 0.28, -a.x * 0.28 + a.y * 0.96);
	vec2 wb = vec2(b.x * 0.6 + b.y * 0.8, -b.x * 0.8 + b.y * 0.6);
	return wa + wb * 0.6;
}
float inkLine(float s, float hw, float fw) { return 1.0 - smoothstep(hw - fw, hw + fw, s); }
float hatch(float k, float fk, float th) {
	float s = abs(fract(k + 0.5) - 0.5);
	return mix(inkLine(s, th * 0.5, fk), th, smoothstep(0.2, 0.45, fk));
}
void main() {
#ifdef LOG_DEPTH
	gl_FragDepth = logDepth();
#endif
	vec2 raw = styleWaves(vWorld.xz);
	vec2 slope = raw * W[1].x * 0.6;
	vec3 toEye = L[6].xyz - vWorld;
	float d = length(toEye);
	vec3 v = toEye / max(d, 1e-4);
	vec3 n = normalize(vNormal);
	bool below = W[1].z > 0.5;
	if (below) n = -n;
	n = normalize(n - vec3(slope.x, 0.0, slope.y) * n.y);
	if (dot(n, v) < 0.0) n = normalize(n + v * (0.01 - dot(n, v)));
	vec3 lit = L[2].rgb + vec3(L[8].w, L[9].w, L[10].w) + L[1].rgb * max(L[0].y, 0.0) * 0.5;
	float cosv = clamp(dot(n, v), 0.0, 1.0);
	float fres = 0.02 + 0.98 * pow(1.0 - cosv, 5.0);
	vec2 ends = waterEdge(vWorld, vDepth);
	float e = ends.x;
	float fe = max(fwidth(e), 1e-3);
	float fo = max(fwidth(ends.y), 1e-3);
	float glance = 1.0 - clamp(abs(v.y), 0.0, 1.0);
	float deep = 1.0 - exp(-max(vDepth, 0.0) / ${f(DEEP_STUDS)});
	float t = deep * mix(1.0, 0.3, smoothstep(0.3, 0.95, glance));
	float ft = max(fwidth(deep), 1e-4);
	vec2 fr = fwidth(raw);
	float round_ = length(L[6].xz - vWorld.xz);
	float fround = fwidth(round_);
	if (below) {
		float through = smoothstep(0.62, 0.72, cosv);
		vec3 outDir = refract(-v, n, 1.33);
		vec3 c = mix(WS[1].rgb * lit, skyLight(normalize(outDir + vec3(0.0, 1e-4, 0.0))), through * (1.0 - fres));
		c = air(c, d, vWorld.y);
		o = vec4(waterView(display(c)), clamp(mix(1.0, 1.0 - W[0].w * 0.6, through), 0.0, 1.0));
		return;
	}
	float a = 1.0 - exp(-(max(vDepth, 0.0) / max(abs(v.y), 0.2)) / max(W[1].w, 1e-3));
	vec3 h = normalize(L[0].xyz + v);
	float spec = pow(max(dot(n, h), 0.0), 200.0) * step(0.0, L[0].y);
	float sheenAt = fres * W[1].y;
	vec3 S = WS[0].rgb;
	vec3 D = WS[1].rgb;
	float w = WS[2].w;
	float hasFoam = step(0.01, w);
	float ow = WS[1].w;
	float time = WS[4].w;
	vec3 col = S;
	float ink = 0.0;
	float cover = 1.0;
	vec3 glow = vec3(0.0);
#if WATER_STYLE == 1
	float bands = WS[0].w;
	float at = max(round(deep * bands), 1.0);
	float stepAt = at - 1.0 + smoothstep(-ft, ft, deep - at / bands);
	col = mix(S, D, min(stepAt, bands - 1.0) / max(bands - 1.0, 1.0));
	col = mix(col, mix(S, vec3(1.0), 0.5), smoothstep(0.28, 0.32, sheenAt) * 0.7);
	float glint = spec * (0.3 + 1.4 * texture(waveMap, vWorld.xz * 0.9).b) * mix(0.7, 1.0, smoothstep(15.0, 80.0, d));
	float ew = e + raw.x * w * 0.18;
	float band = inkLine(ew, max(w * 0.7, fe * 2.5), fe);
	float ph = fract(time * 0.2);
	float outLine = inkLine(abs(ew - w * (1.0 + 1.4 * ph)), w * 0.1 * (1.0 - ph) + fe * 0.5, fe) * (1.0 - ph * ph);
	float foam = max(band, outLine) * hasFoam;
	col = mix(col, WS[2].rgb, foam);
	float outer = smoothstep(0.75, 0.8, glint) * (1.0 - foam);
	float inner = smoothstep(1.1, 1.15, glint) * (1.0 - foam);
	col = mix(mix(col, vec3(0.9, 0.97, 1.0), outer), vec3(1.0), inner);
	glow = L[1].rgb * (outer * 0.4 + inner * 0.8);
	cover = max(mix(0.8, 1.0, a), foam);
#elif WATER_STYLE == 2
	col = mix(S, D, smoothstep(0.5 - ft, 0.5 + ft, deep));
	col = mix(col, mix(S, vec3(1.0), 0.35), smoothstep(0.33, 0.37, sheenAt) * 0.8);
	float blob = texture(waveMap, vWorld.xz * 0.19).b;
	float cr = raw.x * 0.8 + raw.y * 0.6;
	float fcr = fr.x * 0.8 + fr.y * 0.6;
	float crest = inkLine(abs(cr - 0.9), 0.05, fcr) * smoothstep(0.0, 0.25, raw.y - raw.x * 0.3) * (1.0 - smoothstep(0.15, 0.4, fcr)) * smoothstep(0.0, 0.12, W[1].x);
	float edge = max(ow, fe * 1.5) + max(w * (0.45 + 0.9 * blob), fe * 2.5);
	float bubbles = smoothstep(0.8, 0.84, blob) * inkLine(e, edge + w * 0.8, fe);
	float foam = max(inkLine(e, edge, fe), bubbles) * hasFoam;
	col = mix(col, WS[2].rgb, max(foam, crest * 0.9));
	ink = inkLine(ends.y, max(ow, fo * 1.5), fo) * step(0.001, ow);
	cover = max(mix(0.85, 1.0, a), max(foam, ink));
#elif WATER_STYLE == 3
	col = mix(WS[4].rgb, S, 0.12);
	float dash = smoothstep(0.38, 0.5, texture(waveMap, vWorld.xz * 0.09).b);
	float k = round_ / 1.1 + raw.x * 0.5;
	float fk = fround / 1.1;
	float shade = clamp(t * 1.1, 0.0, 1.0);
	float h1 = hatch(k, fk, 0.4 * smoothstep(0.1, 1.0, shade)) * dash;
	float h2 = hatch(k + 0.5, fk, 0.3 * smoothstep(0.75, 1.0, shade)) * (1.0 - dash);
	float r = raw.x * 0.8 + raw.y * 0.6;
	float fr2 = fr.x * 0.8 + fr.y * 0.6;
	float rip = inkLine(abs(abs(r) - 0.8), 0.03, fr2) * (1.0 - smoothstep(0.1, 0.35, fr2));
	float ph = fract(time * 0.2);
	float r1 = inkLine(abs(e - ow - w * (0.7 + ph)), 0.06 + fe * 0.5, fe);
	float r2 = inkLine(abs(e - ow - w * (1.7 + ph)), 0.05 + fe * 0.5, fe) * (1.0 - ph);
	float edge = inkLine(ends.y, max(ow, fo * 1.2), fo) * step(0.001, ow);
	ink = max(max(max(h1, h2) * 0.85, rip * 0.9), max(max(r1, r2 * 0.7) * hasFoam, edge));
	cover = max(mix(0.88, 1.0, a), ink);
#else
	float g = texture(waveMap, vWorld.xz * 0.21).b;
	float tt = t + (g - 0.5) * 0.12;
	col = mix(mix(S, D, smoothstep(0.05, 0.95, tt)), WS[4].rgb, 0.15);
	float gt = deep + (g - 0.5) * 0.12;
	float glaze = smoothstep(0.55 - ft, 0.55 + ft, gt);
	col = col * (1.0 - 0.2 * glaze - 0.18 * inkLine(abs(gt - 0.55), 0.03, ft * 2.0));
	float stop = max(w * (0.5 + 0.5 * g), fe * 2.0);
	float paper = inkLine(e, stop, fe) * hasFoam;
	col = col * (1.0 - 0.35 * exp(-max(e - stop, 0.0) / (0.35 + w * 0.25)) * (1.0 - paper) * hasFoam);
	col = mix(col, WS[4].rgb, smoothstep(0.4, 0.55, sheenAt * 0.8 + spec * 0.5 * (0.3 + 1.4 * g)) * 0.6);
	col = col * (1.0 - 0.1 * (g - 0.5));
	col = mix(col, mix(WS[4].rgb, WS[2].rgb, 0.5), paper);
	cover = max(mix(0.55, 0.95, a), paper);
#endif
	col = mix(col, WS[3].rgb, ink);
	vec3 c = col * lit + glow;
	c = air(c, d, vWorld.y);
	o = vec4(waterView(display(c)), clamp(cover, 0.0, 1.0));
}`;
