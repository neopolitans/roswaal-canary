/**
 * A WaterEffect's looks for Terrain's water (src/core/rbx/roswaalObjects.ts's
 * WaterEffect; waterEffect.ts reads it): Anime, Cartoon, Sketched and
 * Painted, each a pipeline (WebGPU) or program (WebGL2) of its own, built
 * the first time it is drawn, beside the water's own (water.ts), which
 * draws Realistic and the water with no WaterEffect as ever.
 *
 * What each reads, past what the water's own shader does:
 * - the field waterFoam.ts bakes round the camera, read once: how far the
 *   point is from where the water ends, at the shore or a part in it, and
 *   how deep the water looks there, averaged over a few voxels; past its
 *   edge the vertex's depth (times SHORE_SLOPE for the shore);
 * - the wave texture's two layers, as the water's own reads them, their
 *   slopes also drawing Cartoon's crests, Sketched's ripples and the
 *   foam's scallops;
 * - the grain, the wave texture's blue: once broad, for the colours' edges'
 *   wobble and the foam's breakup, and once more fine in each style that
 *   reads it (Anime's highlights, Cartoon's foam, Sketched's strokes,
 *   Painted's granulation).
 * Bubbles and Anime's stars are worked out from the cell they are in, with
 * no lookup; no lookup is in a loop.
 *
 * The colours by depth are the field's averaged depth alone: by the depth
 * each vertex carries (a sample a voxel) their edges ran along the
 * triangles, a pit a voxel wide was a hexagon of the deepest colour; with
 * how level the eye looks in them too, they slid over the water with it.
 * Where the water's top lies in the ground or level with it (its depth
 * none or less), it is not drawn, as the water's own fades it there:
 * drawn, it showed as sheets of foam over a flat lawn. Where it looks
 * shallow, under three studs, each style's own cover is less, so its bed
 * shows through. Foam takes no more than its share of the room the water
 * has, and the lines going out from it end short of the middle of narrow
 * water: a pond a few voxels across was foam from bank to bank.
 *
 * Anime: two to six colours by depth (BandDepth studs the deepest), mixed
 * evenly to the eye, their edges as soft as BandSoftness and wobbled by the
 * grain (BandWobble); a lighter band at a glancing look where the sky would
 * show; a line along the water's edge (Outline); foam from the edge out to
 * FoamWidth, scalloped by the waves and broken by the grain (FoamBreakup),
 * and FoamLines lines going out from it, dashed; bubbles and specks near
 * the shore and parts; the sun's highlights as sparkles, stars or streaks.
 * Cartoon: two flat colours, a lighter glancing band, an outline at the
 * edge, bubbly foam past it (its edge the grain), bubbles, and white crests
 * where the waves' slope crosses a value.
 * Sketched: paper, with ink: hatching heavier and crossed where deeper,
 * ripple lines along the waves, the outline, and lines going out from it.
 * Painted: a wash from the shallow colour to the deep one, a second glaze
 * over the deeper water with its edge pooled darker, paper left at the edge
 * with the pigment pooled along it, pale highlights and granulation.
 *
 * With a SketchbookEffect's page drawn over the frame, Sketched and Painted
 * take its PaperTone and LineColor, so the water is on the same page; the
 * page then draws over it as over any surface.
 */

import { HIGHLIGHT_STYLES } from "../../core/waterEffect.js";
import { WATER_VIEW_GLSL, type WaterState } from "./water.js";
import {
	DEEP_STUDS,
	FOAM_IN,
	FOAM_REACH,
	FOAM_SIDE,
	FOAM_STUDS,
	SHORE_SLOPE,
} from "./waterFoam.js";

/** Floats in a style's uniform block: nine vec4s. */
export const WATER_STYLE_UNIFORM = 36;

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
 * a page is drawn; the paper and the waves' clock; where the foam field
 * lies (its first texel's corner, one over its width, and whether there is
 * one); BandSoftness, BandWobble and the power BandDepth puts on the
 * field's depth; FoamSoftness, FoamBreakup, FoamLines and the foam's clock;
 * Bubbles, the bubbles' cell, Highlights and HighlightStyle's number.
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
		style === "Cartoon"
			? e.outline * 1.2
			: style === "Sketched"
				? e.outline * 0.45
				: style === "Anime"
					? e.outline * 0.5
					: 0;
	const ink = style === "Sketched" ? (page?.ink ?? INK) : deep.map((v) => v * 0.22);
	const paper = page?.paper ?? PAPER;
	out.set([...lin(shallow), e.bands], 0);
	out.set([...lin(deep), outline], 4);
	out.set([...lin(e.foamColor), e.foamWidth], 8);
	out.set([...lin(ink), page ? 1 : 0], 12);
	// The waves' clock: seconds at a WaterWaveSpeed of 10, times WaveSpeed, still with Still.
	const speed = e.still ? 0 : (look.waveSpeed / 10) * e.waveSpeed;
	const clock = water.time() * speed;
	out.set([...lin(paper), clock], 16);
	const f = water.foam.current;
	if (f) out.set([f.origin[0], f.origin[1], 1 / (FOAM_SIDE * FOAM_STUDS), 1], 20);
	// The field holds 1 - exp(-depth / DEEP_STUDS); BandDepth's is 1 - exp(-3 depth / BandDepth).
	out.set([e.bandSoftness, e.bandWobble, (3 * DEEP_STUDS) / e.bandDepth, 0], 24);
	out.set([e.foamSoftness, e.foamBreakup, e.foamLines, clock * e.foamSpeed], 28);
	out.set(
		[e.bubbles, e.bubbleSize * 2.6, e.highlights, HIGHLIGHT_STYLES.indexOf(e.highlightStyle)],
		32,
	);
	return out;
}

/** How much of a style's own cover shallow water keeps over its bed; and how deep it looks (the field's, 0 to 1) where it keeps all of it, 3 studs. */
const SHALLOW_CLEAR = 0.55;
const SHALLOW_LOOK = 1 - Math.exp(-3 / DEEP_STUDS);

/**
 * How far a style's water blurs the sun's shadow on it, studs: the radius
 * of the disc its taps are spread over (waterSunSoft). Studio's lantern
 * shadow on Cliffside Haven's pond fades over about 1.2 studs.
 */
export const WATER_SHADE_STUDS = 0.75;

/**
 * The shadow's disc on the water: 16 points of a Vogel spiral, a pixel's
 * four every fourth, from the one its place in its 2 x 2 quad gives
 * (waterSunSoft), so the quad together reads all sixteen.
 */
export const WATER_SHADE_DISC: readonly (readonly [number, number])[] = Array.from(
	{ length: 16 },
	(_, i) => {
		const r = Math.sqrt((i + 0.5) / 16);
		const a = i * 2.399963;
		return [r * Math.cos(a), r * Math.sin(a)] as const;
	},
);

const f = (v: number) => v.toFixed(4);
const disc = (vec: string) =>
	WATER_SHADE_DISC.map(([x, y]) => `${vec}(${f(x)}, ${f(y)})`).join(", ");
const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/**
 * The styles' fragment shader in WGSL, after the place's shader and the
 * water's own (water.ts's WATER_WGSL): fsWaterStyled. WATER_STYLE, an
 * override, says which, so each pipeline holds its own alone.
 */
export const WATER_STYLE_WGSL = /* wgsl */ `
struct WaterStyleU { shallow: vec4f, deep: vec4f, foam: vec4f, ink: vec4f, paper: vec4f, field: vec4f, look: vec4f, froth: vec4f, sparkle: vec4f };
@group(1) @binding(3) var<uniform> ws: WaterStyleU;
@group(1) @binding(4) var foamField: texture_2d<f32>;
@group(1) @binding(5) var fieldSampler: sampler;
// 1 Anime, 2 Cartoon, 3 Sketched, 4 Painted: waterEffect.ts's WATER_STYLES.
override WATER_STYLE: u32 = 1u;
// How far past the field round the camera p is, 0 to 1.
fn fieldPast(p: vec3f) -> f32 {
	let uv = (p.xz - ws.field.xy) * ws.field.z;
	return select(1.0, smoothstep(0.44, 0.5, max(abs(uv.x - 0.5), abs(uv.y - 0.5))), ws.field.w > 0.5);
}
// The field at p: how far the water is from where it ends, studs, smoothed
// for the foam and less than none in the ground (x), and as it is for the
// outline (y); how deep it looks, 0 to 1, averaged (z); and the room it has
// (w). Past the field the depth under the vertex stands in, as a beach's
// run for the shore.
fn waterField(p: vec3f, depth: f32, past: f32) -> vec4f {
	let byDepth = min(max(depth, 0.0) * ${f(SHORE_SLOPE)}, ${f(FOAM_REACH)});
	let uv = (p.xz - ws.field.xy) * ws.field.z;
	let s = textureSampleLevel(foamField, fieldSampler, clamp(uv, vec2f(0.0), vec2f(1.0)), 0.0);
	let foam = s.r * ${f(FOAM_REACH + FOAM_IN)} - ${f(FOAM_IN)};
	let look = 1.0 - exp(-max(depth, 0.0) / ${f(DEEP_STUDS)});
	return mix(vec4f(foam, s.g * ${f(FOAM_REACH)}, s.b, s.a * ${f(FOAM_REACH)}), vec4f(byDepth, byDepth, look, ${f(FOAM_REACH)}), past);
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
// Three numbers, 0 to 1, for a cell: a hash without sines, which lose their
// digits on some phones' GPUs.
fn wsHash(c: vec2f) -> vec3f {
	var p = fract(vec3f(c.x, c.y, c.x) * vec3f(0.1031, 0.103, 0.0973));
	p += dot(p, p.yzx + 33.33);
	return fract((p.xxy + p.yzz) * p.zyx);
}
// Which of n colours x (in bands) is in, 0 to n - 1: a step at each whole
// number, smoothed over h either side (half a band at most: a gradient).
fn wsBand(x: f32, n: f32, h: f32) -> f32 {
	let y = x - 0.5;
	return clamp(floor(y) + smoothstep(0.5 - h, 0.5 + h, fract(y)), 0.0, n - 1.0);
}
// The colour k of the way from s to d, mixed evenly to the eye rather than in linear light.
fn wsMix(s: vec3f, d: vec3f, k: f32) -> vec3f {
	let c = mix(sqrt(s), sqrt(d), k);
	return c * c;
}
// Lines going out from the foam's edge, \`past\` studs beyond it: \`count\`, a
// gap apart, each born at the edge as \`clock\` runs, thinning and fading as
// it goes; dashed where the grain g is low, more so at a greater breakup.
fn wsFoamLines(past: f32, w: f32, count: f32, clock: f32, fe: f32, g: f32, brk: f32) -> f32 {
	let gap = w * 0.9 + 0.7;
	let ph = fract(clock * 0.2);
	let s = past / gap - ph;
	let k = round(s);
	let age = clamp((k + ph) / max(count, 1e-3), 0.0, 1.0);
	let hw = (w * 0.08 + 0.06) * (1.0 - 0.6 * age) + fe * 0.5;
	let on = step(0.0, past) * step(0.0, k) * step(k, count - 1.0) * (1.0 - age * age);
	let dash = smoothstep(brk * 0.55 - 0.06, brk * 0.55 + 0.06, abs(fract(g * 2.3 + k * 0.37) - 0.5) * 2.0);
	return inkLine(abs(s - k) * gap, hw, fe) * on * dash;
}
// A bubble in the cell of p (cells a side 1) where its hash is under
// \`dense\`, growing and then popping as \`clock\` runs, its middle kept in
// the cell; fp the cells a pixel. Its ring, its glint and its whole disc.
fn wsBubble(p: vec2f, fp: f32, clock: f32, dense: f32) -> vec3f {
	let id = floor(p);
	let h = wsHash(id);
	let life = fract(clock * (0.12 + 0.1 * h.y) + h.x);
	let r = mix(0.14, 0.3, h.z) * smoothstep(0.0, 0.15, life);
	let at = p - id - 0.5 - (fract(h.yx * 7.13) - 0.5) * 0.3;
	let dd = length(at);
	let disc = 1.0 - smoothstep(r - fp, r + fp, dd);
	let inner = 1.0 - smoothstep(r * 0.62 - fp, r * 0.62 + fp, dd);
	let glint = 1.0 - smoothstep(r * 0.2 - fp, r * 0.2 + fp, length(at + vec2f(r * 0.38, r * 0.38)));
	let k = step(fract(h.z * 13.7), dense) * (1.0 - smoothstep(0.85, 1.0, life)) * (1.0 - smoothstep(0.1, 0.25, fp));
	return vec3f(max(disc - inner, 0.0), glint * disc, disc) * k;
}
// A four-pointed star in the cell of p where its hash is under \`dense\`, twinkling as \`clock\` runs.
fn wsStar(p: vec2f, fp: f32, clock: f32, dense: f32) -> f32 {
	let id = floor(p);
	let h = wsHash(id + 17.0);
	let at = abs(p - id - 0.5 - (h.xy - 0.5) * 0.4);
	let len = mix(0.22, 0.42, h.z) * (0.75 + 0.25 * sin(clock * 5.0 + h.x * 6.28));
	let arms = max(1.0 - (at.x + at.y * 7.0) / len, 1.0 - (at.y + at.x * 7.0) / len);
	let star = smoothstep(0.0, max(fp * 3.0 / len, 0.05), arms);
	return star * step(h.y, dense) * (1.0 - smoothstep(0.15, 0.35, fp));
}
var<private> WATER_DISC: array<vec2f, 16> = array<vec2f, 16>(${disc("vec2f")});
// The sun's share at the water's top, p, its surface's normal n, from pixel
// \`px\`: the sharp cascades' map read four times over a disc
// WATER_SHADE_STUDS across, whatever the level's own lookup, the quad's four
// pixels each their own four of WATER_DISC; past them the level's own, soft
// already. The quad's mean is taken after (quadMean).
fn waterSunSoft(p: vec3f, n: vec3f, px: vec2f) -> f32 {
	if (skyU.info.w < 0.5 || cascU.texel.w > 1.5 || dot(n, u.sun.xyz) <= 0.0) { return 1.0; }
	let d = length(p - u.camPos.xyz);
	if (cascU.texel.w < 0.5 || d >= cascU.far.z) { return sunSees(p, n); }
	if (cascU.fade.y > 0.0 && d >= cascU.fade.y) { return 1.0; }
	let k = select(select(2, 1, d < cascU.far.y), 0, d < cascU.far.x);
	let texel = cascU.texel[k];
	let l = normalize(u.sun.xyz);
	let slope = sqrt(max(1.0 - dot(n, l) * dot(n, l), 0.0));
	let c = cascU.views[k] * vec4f(p + n * texel * (0.5 + slope), 1.0);
	let uv = vec2f(c.x * 0.5 + 0.5, 0.5 - c.y * 0.5);
	let r = max(${f(WATER_SHADE_STUDS)} / texel, 1.5) / f32(textureDimensions(sunMaps).x);
	let q = u32(px.x) % 2u + (u32(px.y) % 2u) * 2u;
	// Each written out, as everything in a style's shader (watereffect.test.ts).
	let z = c.z - 0.00005;
	let seen =
		(textureSampleCompareLevel(sunMaps, skyCompare, uv + WATER_DISC[q] * r, k, z) +
			textureSampleCompareLevel(sunMaps, skyCompare, uv + WATER_DISC[q + 4u] * r, k, z) +
			textureSampleCompareLevel(sunMaps, skyCompare, uv + WATER_DISC[q + 8u] * r, k, z) +
			textureSampleCompareLevel(sunMaps, skyCompare, uv + WATER_DISC[q + 12u] * r, k, z)) *
		0.25;
	if (cascU.fade.y > 0.0) {
		return mix(seen, 1.0, clamp((d - cascU.fade.x) / max(cascU.fade.y - cascU.fade.x, 0.001), 0.0, 1.0));
	}
	return seen;
}
// The mean of \`v\` over the pixel's 2 x 2 quad, from its fine derivatives:
// the water's shadow, each pixel's four taps the quad's sixteen.
fn quadMean(v: f32, px: vec2f) -> f32 {
	let sx = select(-1.0, 1.0, u32(px.x) % 2u == 0u);
	let sy = select(-1.0, 1.0, u32(px.y) % 2u == 0u);
	let dx = dpdxFine(v);
	let dy = dpdyFine(v);
	let dxy = dpdxFine(dy);
	return v + 0.5 * (sx * dx + sy * dy) + 0.25 * sx * sy * dxy;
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
	let past = fieldPast(i.world);
	let fld = waterField(i.world, i.depth, past);
	let e = max(fld.x, 0.0);
	let time = ws.paper.w;
	let froth = ws.froth.w;
	// The grain, broad, drifting with the waves' clock: the colours' edges' wobble, the foam's breakup.
	let g2 = textureSample(waveMap, waveSampler, i.world.xz * 0.03 + vec2f(time, time * 0.7) * 0.002).b;
	// How deep it looks, 0 to 1: the field's average; Anime's and Cartoon's by BandDepth, in bands.
	let deep = fld.z;
	let nB = select(ws.shallow.w, 2.0, WATER_STYLE == 2u);
	let baseX = (1.0 - pow(max(1.0 - deep, 0.0), ws.look.z)) * nB;
	// BandWobble moves the edges up to three studs across the water, by the
	// broad grain: where the depth is level it moves nothing, so a floor
	// near an edge's depth is not broken into islands.
	let fp = max(fwidth(i.world.x), fwidth(i.world.z));
	let across1 = fwidth(baseX) / max(fp, 1e-4);
	let bandX = baseX + clamp((g2 - 0.5) * 2.0 * ws.look.y * 3.0 * across1, -0.45, 0.45);
	let sheenAt = fres * wu.look.y;
	// Every derivative here, before any branch. fe also keeps each line along
	// the edge a few pixels wide where the water is seen edge on: there a
	// stud of foam is less than a pixel tall.
	let fe = max(fwidth(e), 1e-3);
	let fo = max(fwidth(fld.y), 1e-3);
	let fb = fwidth(bandX);
	let fsh = fwidth(sheenAt);
	// How deep it looks with how level the eye looks across it: Sketched's and Painted's.
	let glance = 1.0 - clamp(abs(v.y), 0.0, 1.0);
	let t = deep * mix(1.0, 0.3, smoothstep(0.3, 0.95, glance));
	let ft = max(fwidth(deep), 1e-4);
	let fr = fwidth(raw);
	// Studs from the camera across the water: Sketched's strokes run round it, across the view.
	let across = length(u.camPos.xz - i.world.xz);
	let facross = fwidth(across);
	// The sun's share at the water's top, soft (waterSunSoft), the quad's mean;
	// and the share of its light that leaves it in it, as a matt surface's.
	// Its colour and highlights are darkened by it, and what is seen through
	// it too (below).
	let flat = normalize(i.normal);
	let sh = clamp(quadMean(waterSunSoft(i.world, flat, i.clip.xy), i.clip.xy), 0.0, 1.0);
	let fill = u.ambient.rgb + vec3f(u.fog.w, u.fogColour.w, u.hazeColour.w);
	let sunOn = u.sunColour.rgb * max(dot(flat, u.sun.xyz), 0.0);
	let lumW = vec3f(0.2126, 0.7152, 0.0722);
	let sunShade = (dot(fill, lumW) + dot(sunOn, lumW) * sh) / max(dot(fill + sunOn, lumW), 1e-4);
	if (below) {
		// Looking up through it, as the water's own: the deep colour past the circle of sky.
		let through = smoothstep(0.62, 0.72, cosv);
		let outDir = refract(-v, n, 1.33);
		var c = mix(ws.deep.rgb * lit, skyLight(normalize(outDir + vec3f(0.0, 1e-4, 0.0))), through * (1.0 - fres));
		c = air(c, d, i.world.y);
		return vec4f(waterView(display(c), -1.0), clamp(mix(1.0, 1.0 - wu.colour.w * 0.6, through), 0.0, 1.0));
	}
	let a = 1.0 - exp(-(max(i.depth, 0.0) / max(abs(v.y), 0.2)) / max(wu.look.w, 1e-3));
	// None where its top is in the ground or level with it: in the field, past
	// its shore's zero; past it, as the water's own, by the depth under it. A
	// side, standing, is at the field's shore.
	let shown = mix(mix(1.0, smoothstep(-0.35, -0.05, fld.x), step(0.5, abs(i.normal.y))), smoothstep(0.0, 0.25, i.depth), past);
	let h = normalize(u.sun.xyz + v);
	let ndh = max(dot(n, h), 0.0);
	let spec = pow(ndh, 200.0) * step(0.0, u.sun.y);
	let S = ws.shallow.rgb;
	let D = ws.deep.rgb;
	// The foam's width: FoamWidth, or less where the water is narrow, its share of the room it has.
	let w = min(ws.foam.w, max(fld.w * 0.45, 0.1));
	// A film of water too narrow for foam, bubbles or a line, or a side
	// standing: none; and the water's colour itself faint where it is
	// shallow, as the water's own, and clearer where it looks shallow (the
	// field's depth, averaged), its bed showing through: a pond a stud or two
	// deep was a sheet of its colour.
	let roomy = smoothstep(1.8, 2.8, fld.w) * step(0.5, abs(i.normal.y));
	let body = smoothstep(0.0, 0.6, i.depth) * mix(${f(SHALLOW_CLEAR)}, 1.0, smoothstep(0.0, ${f(SHALLOW_LOOK)}, deep));
	let hasFoam = step(0.01, ws.foam.w) * roomy;
	let ow = ws.deep.w;
	let brk = ws.froth.y;
	let fsoft = max(ws.froth.x * w * 0.5, fe);
	// Bubbles and specks lie within a few studs of the shore and of parts.
	let near = (1.0 - smoothstep(w, w * 2.0 + 3.0, e)) * ws.sparkle.x * roomy;
	// Lines going out from the shore end short of the middle of narrow water,
	// where they met the far shore's and filled a pond from bank to bank.
	let lineRoom = 1.0 - smoothstep(0.4, 0.7, e / max(fld.w, 0.1));
	var col = S;
	var ink = 0.0;
	var cover = 1.0;
	var glow = vec3f(0.0);
	if (WATER_STYLE == 1u) {
		let idx = wsBand(bandX, nB, clamp(max(ws.look.x * 0.5, fb * 0.75), 0.0, 0.5));
		col = wsMix(S, D, idx / max(nB - 1.0, 1.0));
		col = mix(col, mix(S, vec3f(1.0), 0.5), smoothstep(0.3 - fsh, 0.3 + fsh, sheenAt) * 0.6);
		// Bubbles and specks, under the foam.
		// Worked out only near the shore and parts: most of the water has none.
		var b = vec3f(0.0);
		var sp = 0.0;
		if (near > 0.0) {
			let cell = max(ws.sparkle.y, 0.1);
			let bp = i.world.xz / cell + vec2f(froth * 0.05, froth * 0.03);
			b = wsBubble(bp, fp / cell, froth, near);
			sp = wsBubble(bp * 2.7 + 0.5, fp * 2.7 / cell, froth * 1.3, near * 1.4).z;
		}
		col = mix(col, mix(col, ws.foam.rgb, 0.85), max(b.x, sp * 0.7));
		col = mix(col, vec3f(1.0), b.y);
		// The foam: from the edge out to FoamWidth, scalloped by the waves and broken by the grain, and lines going out.
		let ew = e + w * ((raw.x * 0.8 + raw.y * 0.6) * 0.12 + (g2 - 0.5) * brk * 1.1);
		let edge = max(w, fe * 2.5);
		let band = 1.0 - smoothstep(edge - fsoft, edge + fsoft, ew);
		let lines = wsFoamLines(ew - edge, w, ws.froth.z, froth, fe, g2, brk) * lineRoom;
		let foam = max(band, lines) * hasFoam;
		col = mix(col, ws.foam.rgb, foam);
		// The sun's highlights, laid over the colours and not the foam: sparkles
		// of the grain, fewer close by where the waves' tilt would spread them;
		// stars; or streaks drawn out across the view.
		let style = ws.sparkle.w;
		let vxz = normalize(toEye.xz + vec2f(1e-4, 0.0));
		let drawn = vec2f(dot(i.world.xz, vec2f(-vxz.y, vxz.x)) * 0.25, dot(i.world.xz, vxz) * 2.4);
		let gr = textureSample(waveMap, waveSampler, select(i.world.xz * 0.9, drawn, style > 1.5)).b;
		var glint = spec * (0.3 + 1.4 * gr) * mix(0.7, 1.0, smoothstep(15.0, 80.0, d));
		if (style > 1.5) { glint = pow(ndh, 90.0) * step(0.0, u.sun.y) * (0.15 + 1.5 * gr * gr); }
		if (style > 0.5 && style < 1.5) {
			let broad = pow(ndh, 40.0) * step(0.0, u.sun.y);
			glint = wsStar(i.world.xz / 1.6, fp / 1.6, time, broad * ws.sparkle.z * 1.2) * 1.2;
		} else {
			glint = glint * ws.sparkle.z;
		}
		glint = glint * sh;
		let outer = smoothstep(0.75, 0.8, glint) * (1.0 - foam);
		let inner = smoothstep(1.1, 1.15, glint) * (1.0 - foam);
		col = mix(mix(col, vec3f(0.9, 0.97, 1.0), outer), vec3f(1.0), inner);
		glow = u.sunColour.rgb * (outer * 0.4 + inner * 0.8);
		ink = inkLine(fld.y, max(ow, fo * 1.2), fo) * step(0.001, ow) * roomy;
		cover = max(mix(0.8, 1.0, a) * body, max(max(foam, b.z), max(sp * 0.7, ink)));
	} else if (WATER_STYLE == 2u) {
		col = mix(S, D, wsBand(bandX, 2.0, clamp(max(ws.look.x * 0.5, fb * 0.75), 0.0, 0.5)));
		col = mix(col, mix(S, vec3f(1.0), 0.35), smoothstep(0.35 - fsh, 0.35 + fsh, sheenAt) * 0.8);
		let blob = textureSample(waveMap, waveSampler, i.world.xz * 0.19).b;
		// Crests: where the waves' slope crosses a value, as the waves are big enough to show.
		let cr = raw.x * 0.8 + raw.y * 0.6;
		let fcr = fr.x * 0.8 + fr.y * 0.6;
		// Each crossing's one side alone: arcs, not rings.
		let crest = inkLine(abs(cr - 0.9), 0.05, fcr) * smoothstep(0.0, 0.25, raw.y - raw.x * 0.3) * (1.0 - smoothstep(0.15, 0.4, fcr)) * smoothstep(0.0, 0.12, wu.look.x);
		var b = vec3f(0.0);
		if (near > 0.0) {
			let cell = max(ws.sparkle.y, 0.1);
			b = wsBubble(i.world.xz / cell + vec2f(froth * 0.05, froth * 0.03), fp / cell, froth, near);
		}
		let edge = max(ow, fe * 1.5) + max(w * (0.45 + 0.9 * mix(0.5, blob, brk * 2.5)), fe * 2.5);
		let bubbles = smoothstep(0.8, 0.84, blob) * inkLine(e, edge + w * 0.8, fe);
		let foam = max(max(inkLine(e, edge, fsoft), bubbles) * hasFoam, b.x);
		col = mix(col, ws.foam.rgb, max(foam, crest * 0.9));
		col = mix(col, vec3f(1.0), b.y);
		ink = inkLine(fld.y, max(ow, fo * 1.5), fo) * step(0.001, ow) * roomy;
		cover = max(mix(0.85, 1.0, a) * body, max(max(foam, b.z), ink));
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
		// The outline, and lines going out from it.
		let rings = wsFoamLines(e - ow - w * 0.7, w, ws.froth.z, froth, fe, g2, brk) * lineRoom;
		let edge = inkLine(fld.y, max(ow, fo * 1.2), fo) * step(0.001, ow) * roomy;
		ink = max(max(max(h1, h2) * 0.85, rip * 0.9), max(rings * hasFoam, edge));
		cover = max(mix(0.88, 1.0, a) * body, ink);
	} else {
		let g = textureSample(waveMap, waveSampler, i.world.xz * 0.21).b;
		let tt = t + (g - 0.5) * 0.12;
		col = mix(mix(S, D, smoothstep(0.05, 0.95, tt)), ws.paper.rgb, 0.15);
		// A second glaze over the deeper water, its edge pooled darker.
		let gt = deep + (g - 0.5) * 0.12;
		let glaze = smoothstep(0.55 - ft, 0.55 + ft, gt);
		col = col * (1.0 - 0.2 * glaze - 0.18 * inkLine(abs(gt - 0.55), 0.03, ft * 2.0));
		// Paper left at the edge, the pigment pooled darker along it.
		let stop = max(w * (0.75 + (g - 0.5) * brk * 1.25), fe * 2.0);
		let paper = inkLine(e, stop, fsoft) * hasFoam;
		col = col * (1.0 - 0.35 * exp(-max(e - stop, 0.0) / (0.35 + w * 0.25)) * (1.0 - paper) * hasFoam);
		// Lifted to the paper where the sky or the sun shows, the sun's broken by the grain.
		col = mix(col, ws.paper.rgb, smoothstep(0.4, 0.55, sheenAt * 0.8 + spec * sh * 0.5 * (0.3 + 1.4 * g)) * 0.6);
		col = col * (1.0 - 0.1 * (g - 0.5));
		col = mix(col, mix(ws.paper.rgb, ws.foam.rgb, 0.5), paper);
		cover = max(mix(0.55, 0.95, a) * body, paper);
	}
	col = mix(col, ws.ink.rgb, ink);
	var c = col * lit * sunShade + glow;
	c = air(c, d, i.world.y);
	// What is seen through it darkened where it is shaded, by its share of
	// the light on the display's scale (Studio's shaded water is about a third
	// as bright as its lit), drawn over by black so much: the shadow one soft
	// shape, and the bed's own, sharp, little seen through it.
	let a0 = clamp(cover * shown, 0.0, 1.0);
	let a1 = 1.0 - (1.0 - a0) * (1.0 - (1.0 - sunShade) * shown);
	return vec4f(waterView(display(c), -1.0) * (a0 / max(a1, 1e-4)), a1);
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
uniform vec4 WS[9];
uniform sampler2D foamField;
float fieldPast(vec3 p) {
	vec2 uv = (p.xz - WS[5].xy) * WS[5].z;
	return WS[5].w > 0.5 ? smoothstep(0.44, 0.5, max(abs(uv.x - 0.5), abs(uv.y - 0.5))) : 1.0;
}
vec4 waterField(vec3 p, float depth, float past) {
	float byDepth = min(max(depth, 0.0) * ${f(SHORE_SLOPE)}, ${f(FOAM_REACH)});
	vec2 uv = (p.xz - WS[5].xy) * WS[5].z;
	vec4 s = textureLod(foamField, clamp(uv, 0.0, 1.0), 0.0);
	float foam = s.r * ${f(FOAM_REACH + FOAM_IN)} - ${f(FOAM_IN)};
	float look = 1.0 - exp(-max(depth, 0.0) / ${f(DEEP_STUDS)});
	return mix(vec4(foam, s.g * ${f(FOAM_REACH)}, s.b, s.a * ${f(FOAM_REACH)}), vec4(byDepth, byDepth, look, ${f(FOAM_REACH)}), past);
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
vec3 wsHash(vec2 c) {
	vec3 p = fract(vec3(c.x, c.y, c.x) * vec3(0.1031, 0.103, 0.0973));
	p += dot(p, p.yzx + 33.33);
	return fract((p.xxy + p.yzz) * p.zyx);
}
float wsBand(float x, float n, float h) {
	float y = x - 0.5;
	return clamp(floor(y) + smoothstep(0.5 - h, 0.5 + h, fract(y)), 0.0, n - 1.0);
}
vec3 wsMix(vec3 s, vec3 d, float k) {
	vec3 c = mix(sqrt(s), sqrt(d), k);
	return c * c;
}
float wsFoamLines(float past, float w, float count, float clock, float fe, float g, float brk) {
	float gap = w * 0.9 + 0.7;
	float ph = fract(clock * 0.2);
	float s = past / gap - ph;
	float k = floor(s + 0.5);
	float age = clamp((k + ph) / max(count, 1e-3), 0.0, 1.0);
	float hw = (w * 0.08 + 0.06) * (1.0 - 0.6 * age) + fe * 0.5;
	float on = step(0.0, past) * step(0.0, k) * step(k, count - 1.0) * (1.0 - age * age);
	float dash = smoothstep(brk * 0.55 - 0.06, brk * 0.55 + 0.06, abs(fract(g * 2.3 + k * 0.37) - 0.5) * 2.0);
	return inkLine(abs(s - k) * gap, hw, fe) * on * dash;
}
vec3 wsBubble(vec2 p, float fp, float clock, float dense) {
	vec2 id = floor(p);
	vec3 h = wsHash(id);
	float life = fract(clock * (0.12 + 0.1 * h.y) + h.x);
	float r = mix(0.14, 0.3, h.z) * smoothstep(0.0, 0.15, life);
	vec2 at = p - id - 0.5 - (fract(h.yx * 7.13) - 0.5) * 0.3;
	float dd = length(at);
	float disc = 1.0 - smoothstep(r - fp, r + fp, dd);
	float inner = 1.0 - smoothstep(r * 0.62 - fp, r * 0.62 + fp, dd);
	float glint = 1.0 - smoothstep(r * 0.2 - fp, r * 0.2 + fp, length(at + vec2(r * 0.38)));
	float k = step(fract(h.z * 13.7), dense) * (1.0 - smoothstep(0.85, 1.0, life)) * (1.0 - smoothstep(0.1, 0.25, fp));
	return vec3(max(disc - inner, 0.0), glint * disc, disc) * k;
}
float wsStar(vec2 p, float fp, float clock, float dense) {
	vec2 id = floor(p);
	vec3 h = wsHash(id + 17.0);
	vec2 at = abs(p - id - 0.5 - (h.xy - 0.5) * 0.4);
	float len = mix(0.22, 0.42, h.z) * (0.75 + 0.25 * sin(clock * 5.0 + h.x * 6.28));
	float arms = max(1.0 - (at.x + at.y * 7.0) / len, 1.0 - (at.y + at.x * 7.0) / len);
	float star = smoothstep(0.0, max(fp * 3.0 / len, 0.05), arms);
	return star * step(h.y, dense) * (1.0 - smoothstep(0.15, 0.35, fp));
}
// As WebGpuView's, but the same eight taps in every pixel, four where the
// first four agree (POISSON, as cascadeSees): no quad's mean, since WebGL2's
// derivatives may be the quad's coarse ones.
float waterSunSoft(vec3 p, vec3 n) {
	if (skyInfo.w < 0.5 || cascTexel.w > 1.5 || dot(n, L[0].xyz) <= 0.0) return 1.0;
	float d = length(p - L[6].xyz);
	if (cascTexel.w < 0.5 || d >= cascFar.z) return sunSees(p, n);
	if (cascFade.y > 0.0 && d >= cascFade.y) return 1.0;
	int k = d < cascFar.x ? 0 : d < cascFar.y ? 1 : 2;
	float texel = cascTexel[k];
	vec3 l = normalize(L[0].xyz);
	float slope = sqrt(max(1.0 - dot(n, l) * dot(n, l), 0.0));
	vec3 c = (cascViews[k] * vec4(p + n * texel * (0.5 + slope), 1.0)).xyz * 0.5 + 0.5;
	float r = max(${f(WATER_SHADE_STUDS)} / texel, 1.5) / float(textureSize(sunMaps, 0).x);
	vec4 at = vec4(c.xy, float(k), c.z - 0.00005);
	vec4 o4 = vec4(r, r, 0.0, 0.0);
	float seen = texture(sunMaps, at + POISSON[0].xyxx * o4) + texture(sunMaps, at + POISSON[1].xyxx * o4) +
		texture(sunMaps, at + POISSON[2].xyxx * o4) + texture(sunMaps, at + POISSON[3].xyxx * o4);
	if (seen < 0.001 || seen > 3.999) seen *= 0.25;
	else {
		seen += texture(sunMaps, at + POISSON[4].xyxx * o4) + texture(sunMaps, at + POISSON[5].xyxx * o4) +
			texture(sunMaps, at + POISSON[6].xyxx * o4) + texture(sunMaps, at + POISSON[7].xyxx * o4);
		seen *= 0.125;
	}
	if (cascFade.y > 0.0) return mix(seen, 1.0, clamp((d - cascFade.x) / max(cascFade.y - cascFade.x, 0.001), 0.0, 1.0));
	return seen;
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
	float past = fieldPast(vWorld);
	vec4 fld = waterField(vWorld, vDepth, past);
	float e = max(fld.x, 0.0);
	float time = WS[4].w;
	float froth = WS[7].w;
	float g2 = texture(waveMap, vWorld.xz * 0.03 + vec2(time, time * 0.7) * 0.002).b;
	float deep = fld.z;
#if WATER_STYLE == 2
	float nB = 2.0;
#else
	float nB = WS[0].w;
#endif
	float baseX = (1.0 - pow(max(1.0 - deep, 0.0), WS[6].z)) * nB;
	float fp = max(fwidth(vWorld.x), fwidth(vWorld.z));
	float across1 = fwidth(baseX) / max(fp, 1e-4);
	float bandX = baseX + clamp((g2 - 0.5) * 2.0 * WS[6].y * 3.0 * across1, -0.45, 0.45);
	float sheenAt = fres * W[1].y;
	float fe = max(fwidth(e), 1e-3);
	float fo = max(fwidth(fld.y), 1e-3);
	float fb = fwidth(bandX);
	float fsh = fwidth(sheenAt);
	float glance = 1.0 - clamp(abs(v.y), 0.0, 1.0);
	float t = deep * mix(1.0, 0.3, smoothstep(0.3, 0.95, glance));
	float ft = max(fwidth(deep), 1e-4);
	vec2 fr = fwidth(raw);
	float round_ = length(L[6].xz - vWorld.xz);
	float fround = fwidth(round_);
	vec3 flatN = normalize(vNormal);
	float sh = waterSunSoft(vWorld, flatN);
	vec3 fill = L[2].rgb + vec3(L[8].w, L[9].w, L[10].w);
	vec3 sunOn = L[1].rgb * max(dot(flatN, L[0].xyz), 0.0);
	vec3 lumW = vec3(0.2126, 0.7152, 0.0722);
	float sunShade = (dot(fill, lumW) + dot(sunOn, lumW) * sh) / max(dot(fill + sunOn, lumW), 1e-4);
	if (below) {
		float through = smoothstep(0.62, 0.72, cosv);
		vec3 outDir = refract(-v, n, 1.33);
		vec3 c = mix(WS[1].rgb * lit, skyLight(normalize(outDir + vec3(0.0, 1e-4, 0.0))), through * (1.0 - fres));
		c = air(c, d, vWorld.y);
		o = vec4(waterView(display(c)), clamp(mix(1.0, 1.0 - W[0].w * 0.6, through), 0.0, 1.0));
		return;
	}
	float a = 1.0 - exp(-(max(vDepth, 0.0) / max(abs(v.y), 0.2)) / max(W[1].w, 1e-3));
	float shown = mix(mix(1.0, smoothstep(-0.35, -0.05, fld.x), step(0.5, abs(vNormal.y))), smoothstep(0.0, 0.25, vDepth), past);
	vec3 h = normalize(L[0].xyz + v);
	float ndh = max(dot(n, h), 0.0);
	float spec = pow(ndh, 200.0) * step(0.0, L[0].y);
	vec3 S = WS[0].rgb;
	vec3 D = WS[1].rgb;
	float w = min(WS[2].w, max(fld.w * 0.45, 0.1));
	float roomy = smoothstep(1.8, 2.8, fld.w) * step(0.5, abs(vNormal.y));
	float body = smoothstep(0.0, 0.6, vDepth) * mix(${f(SHALLOW_CLEAR)}, 1.0, smoothstep(0.0, ${f(SHALLOW_LOOK)}, deep));
	float hasFoam = step(0.01, WS[2].w) * roomy;
	float ow = WS[1].w;
	float brk = WS[7].y;
	float fsoft = max(WS[7].x * w * 0.5, fe);
	float near = (1.0 - smoothstep(w, w * 2.0 + 3.0, e)) * WS[8].x * roomy;
	float lineRoom = 1.0 - smoothstep(0.4, 0.7, e / max(fld.w, 0.1));
	vec3 col = S;
	float ink = 0.0;
	float cover = 1.0;
	vec3 glow = vec3(0.0);
#if WATER_STYLE == 1
	float idx = wsBand(bandX, nB, clamp(max(WS[6].x * 0.5, fb * 0.75), 0.0, 0.5));
	col = wsMix(S, D, idx / max(nB - 1.0, 1.0));
	col = mix(col, mix(S, vec3(1.0), 0.5), smoothstep(0.3 - fsh, 0.3 + fsh, sheenAt) * 0.6);
	vec3 b = vec3(0.0);
	float sp = 0.0;
	if (near > 0.0) {
		float cell = max(WS[8].y, 0.1);
		vec2 bp = vWorld.xz / cell + vec2(froth * 0.05, froth * 0.03);
		b = wsBubble(bp, fp / cell, froth, near);
		sp = wsBubble(bp * 2.7 + 0.5, fp * 2.7 / cell, froth * 1.3, near * 1.4).z;
	}
	col = mix(col, mix(col, WS[2].rgb, 0.85), max(b.x, sp * 0.7));
	col = mix(col, vec3(1.0), b.y);
	float ew = e + w * ((raw.x * 0.8 + raw.y * 0.6) * 0.12 + (g2 - 0.5) * brk * 1.1);
	float edge = max(w, fe * 2.5);
	float band = 1.0 - smoothstep(edge - fsoft, edge + fsoft, ew);
	float lines = wsFoamLines(ew - edge, w, WS[7].z, froth, fe, g2, brk) * lineRoom;
	float foam = max(band, lines) * hasFoam;
	col = mix(col, WS[2].rgb, foam);
	float style = WS[8].w;
	vec2 vxz = normalize(toEye.xz + vec2(1e-4, 0.0));
	vec2 drawn = vec2(dot(vWorld.xz, vec2(-vxz.y, vxz.x)) * 0.25, dot(vWorld.xz, vxz) * 2.4);
	float gr = texture(waveMap, style > 1.5 ? drawn : vWorld.xz * 0.9).b;
	float glint = spec * (0.3 + 1.4 * gr) * mix(0.7, 1.0, smoothstep(15.0, 80.0, d));
	if (style > 1.5) glint = pow(ndh, 90.0) * step(0.0, L[0].y) * (0.15 + 1.5 * gr * gr);
	if (style > 0.5 && style < 1.5) {
		float broad = pow(ndh, 40.0) * step(0.0, L[0].y);
		glint = wsStar(vWorld.xz / 1.6, fp / 1.6, time, broad * WS[8].z * 1.2) * 1.2;
	} else {
		glint = glint * WS[8].z;
	}
	glint *= sh;
	float outer = smoothstep(0.75, 0.8, glint) * (1.0 - foam);
	float inner = smoothstep(1.1, 1.15, glint) * (1.0 - foam);
	col = mix(mix(col, vec3(0.9, 0.97, 1.0), outer), vec3(1.0), inner);
	glow = L[1].rgb * (outer * 0.4 + inner * 0.8);
	ink = inkLine(fld.y, max(ow, fo * 1.2), fo) * step(0.001, ow) * roomy;
	cover = max(mix(0.8, 1.0, a) * body, max(max(foam, b.z), max(sp * 0.7, ink)));
#elif WATER_STYLE == 2
	col = mix(S, D, wsBand(bandX, 2.0, clamp(max(WS[6].x * 0.5, fb * 0.75), 0.0, 0.5)));
	col = mix(col, mix(S, vec3(1.0), 0.35), smoothstep(0.35 - fsh, 0.35 + fsh, sheenAt) * 0.8);
	float blob = texture(waveMap, vWorld.xz * 0.19).b;
	float cr = raw.x * 0.8 + raw.y * 0.6;
	float fcr = fr.x * 0.8 + fr.y * 0.6;
	float crest = inkLine(abs(cr - 0.9), 0.05, fcr) * smoothstep(0.0, 0.25, raw.y - raw.x * 0.3) * (1.0 - smoothstep(0.15, 0.4, fcr)) * smoothstep(0.0, 0.12, W[1].x);
	vec3 b = vec3(0.0);
	if (near > 0.0) {
		float cell = max(WS[8].y, 0.1);
		b = wsBubble(vWorld.xz / cell + vec2(froth * 0.05, froth * 0.03), fp / cell, froth, near);
	}
	float edge = max(ow, fe * 1.5) + max(w * (0.45 + 0.9 * mix(0.5, blob, brk * 2.5)), fe * 2.5);
	float bubbles = smoothstep(0.8, 0.84, blob) * inkLine(e, edge + w * 0.8, fe);
	float foam = max(max(inkLine(e, edge, fsoft), bubbles) * hasFoam, b.x);
	col = mix(col, WS[2].rgb, max(foam, crest * 0.9));
	col = mix(col, vec3(1.0), b.y);
	ink = inkLine(fld.y, max(ow, fo * 1.5), fo) * step(0.001, ow) * roomy;
	cover = max(mix(0.85, 1.0, a) * body, max(max(foam, b.z), ink));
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
	float rings = wsFoamLines(e - ow - w * 0.7, w, WS[7].z, froth, fe, g2, brk) * lineRoom;
	float edge = inkLine(fld.y, max(ow, fo * 1.2), fo) * step(0.001, ow) * roomy;
	ink = max(max(max(h1, h2) * 0.85, rip * 0.9), max(rings * hasFoam, edge));
	cover = max(mix(0.88, 1.0, a) * body, ink);
#else
	float g = texture(waveMap, vWorld.xz * 0.21).b;
	float tt = t + (g - 0.5) * 0.12;
	col = mix(mix(S, D, smoothstep(0.05, 0.95, tt)), WS[4].rgb, 0.15);
	float gt = deep + (g - 0.5) * 0.12;
	float glaze = smoothstep(0.55 - ft, 0.55 + ft, gt);
	col = col * (1.0 - 0.2 * glaze - 0.18 * inkLine(abs(gt - 0.55), 0.03, ft * 2.0));
	float stop = max(w * (0.75 + (g - 0.5) * brk * 1.25), fe * 2.0);
	float paper = inkLine(e, stop, fsoft) * hasFoam;
	col = col * (1.0 - 0.35 * exp(-max(e - stop, 0.0) / (0.35 + w * 0.25)) * (1.0 - paper) * hasFoam);
	col = mix(col, WS[4].rgb, smoothstep(0.4, 0.55, sheenAt * 0.8 + spec * sh * 0.5 * (0.3 + 1.4 * g)) * 0.6);
	col = col * (1.0 - 0.1 * (g - 0.5));
	col = mix(col, mix(WS[4].rgb, WS[2].rgb, 0.5), paper);
	cover = max(mix(0.55, 0.95, a) * body, paper);
#endif
	col = mix(col, WS[3].rgb, ink);
	vec3 c = col * lit * sunShade + glow;
	c = air(c, d, vWorld.y);
	float a0 = clamp(cover * shown, 0.0, 1.0);
	float a1 = 1.0 - (1.0 - a0) * (1.0 - (1.0 - sunShade) * shown);
	o = vec4(waterView(display(c)) * (a0 / max(a1, 1e-4)), a1);
}`;
