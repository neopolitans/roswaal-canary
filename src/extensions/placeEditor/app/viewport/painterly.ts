/**
 * A PainterlyEffect, Roswaal's own: the place painted in brush strokes, each
 * one laid on a surface and drawn whole, after "Dragon Valley" by Mattydou
 * and Opus 5.6, whose film scatters strokes over a rasterised picture of
 * its world coarse to fine, each anchored to a surface point, turned along
 * the surface and one colour throughout, under a painter's light. The
 * technique and the look are theirs, used with their permission; the code
 * here is Roswaal's.
 *
 * Not a SketchbookEffect's page, which works the finished picture over a
 * pixel at a time. Here a stroke is a thing: found once a frame, drawn as
 * one quad, free to overlap its neighbours and to run past the edge of what
 * it paints. Five steps, from the finished frame and the place's depth:
 *
 * 1. Geometry, at half size: each texel's depth, the surface's normal
 *    found from the depths beside it, and the frame's colour under the
 *    painter's light (cool shade, cream light, a warm band between).
 * 2. That colour made smaller four times, each texel also saying how much
 *    the picture changes under it: where there is detail.
 * 3. Scatter, a compute pass, a thread a texel. The place is cut into
 *    cells that lie still in it, sized so one covers about a stroke's
 *    spacing on screen; each cell has one anchor, a point on the surface
 *    worked out from the cell's own number. Every texel of a cell finds
 *    that anchor, and the first to claim the texel it falls in lays the
 *    stroke, from what that texel shows and nothing of its own: so a
 *    stroke is laid once, the same whichever thread laid it, only while
 *    its anchor is in view, and it stays on its surface as the camera
 *    moves. Three sizes of stroke, the two broadest everywhere and the
 *    finest only where there is detail. As the camera nears, cells are
 *    halved: one anchor in four is its cell's quarter's too and stays, and
 *    the three new ones come in a stroke at a time, each from its thickest
 *    paint out. The sky has cells of its own, round the horizon and up
 *    from it. A frame never lays more strokes than its level's cap
 *    (painterlyBudget), so none is left out by chance. And a stroke is
 *    kept from one frame to the next by its number: laid again, it moves
 *    a part of the way to what this frame reads; new, it comes in over a
 *    few frames; not laid again, it goes over a few while its anchor is
 *    in view. So what a half-size texel reads of a small bright thing or
 *    a thin one, a little different each frame, does not flicker.
 * 4. Paint: the geometry's colour laid as the ground, then every stroke a
 *    quad with a brush's mark from a texture made here (painterlyBrushes.ts).
 *    Strokes are opaque, and which lies over which is each one's own
 *    number, finer over broader: so the order they were found in, which a
 *    GPU does not keep, changes nothing. Where a stroke runs onto another
 *    surface only its thickest paint is kept, by Overlap.
 * 5. Laid over the frame by Intensity, in the view's own pass.
 */

import type { PainterlyBrush, PainterlyEffectSettings } from "../../core/lighting.js";
import {
	PAINTERLY_BRUSH_CELLS,
	PAINTERLY_BRUSH_KINDS,
	PAINTERLY_BRUSH_LEVELS,
	PAINTERLY_BRUSH_SIZE,
	painterlyBrushes,
	painterlyMarkBoxes,
} from "./painterlyBrushes.js";
import { paintCarry } from "./paintTime.js";
import {
	SKETCHBOOK_FROM_LEVEL,
	SKETCHBOOK_SUN_BLOCK,
	type SketchbookSunMaps,
} from "./sketchbook.js";

/** What the passes are told of a PainterlyEffect: the place's own settings, each within its range. */
export type PainterlySettings = PainterlyEffectSettings;

/** The class's defaults, as the renderer has them (roswaalObjects.ts's are held to these by a test). */
export const PAINTERLY_DEFAULTS: PainterlySettings = {
	intensity: 1,
	strokeSize: 32,
	strokeSpread: 0.5,
	layers: 3,
	strokeLength: 4,
	overlap: 0.5,
	brush: "Bristle",
	shadowTint: [104 / 255, 124 / 255, 214 / 255],
	lightTint: [255 / 255, 244 / 255, 218 / 255],
	bandTint: [255 / 255, 226 / 255, 196 / 255],
	paletteStrength: 1,
	saturation: 1.25,
	skyStrokes: true,
};

export const PAINTERLY_BRUSHES: readonly PainterlyBrush[] = ["Bristle", "Soft", "Dab"];

/** Below this level a PainterlyEffect is not drawn: a SketchbookEffect's own first level. */
export const PAINTERLY_FROM_LEVEL = SKETCHBOOK_FROM_LEVEL;

/** Whether a level draws a PainterlyEffect. */
export function painterlyAtLevel(level: number): boolean {
	return level >= PAINTERLY_FROM_LEVEL;
}

/**
 * Whether a PainterlyEffect is drawn: one in the lighting the view was
 * given (litFor leaves it out where Roswaal's own objects are off, and
 * where a SketchbookEffect is drawn, which is drawn in its place), post
 * effects on, at a level that draws it, with something of it to see.
 */
export function painterlyDrawn(
	post: { painterly?: PainterlyEffectSettings } | undefined,
	on: boolean,
	atLevel: boolean | undefined,
): boolean {
	const s = on ? post?.painterly : undefined;
	return !!s && atLevel === true && s.intensity > 0;
}

/**
 * Properties' notes with the PainterlyEffect said among the post effects,
 * as sketchbookNotes says a SketchbookEffect.
 */
export function painterlyNotes(
	notes: [string, string][],
	post: { painterly?: PainterlyEffectSettings } | undefined,
	own: boolean,
	backend: "WebGPU" | "WebGL2" | null,
): [string, string][] {
	if (!own || !post?.painterly || backend === null) return notes;
	const word = backend === "WebGPU" ? "Painterly" : "Painterly (not drawn yet)";
	const at = notes.findIndex(([name]) => name === "Post effects");
	if (at < 0) return [...notes, ["Post effects", word]];
	return notes.map((n, i) => (i === at ? [n[0], `${n[1]}, ${word}`] : n));
}

/** What a level and a device allow a PainterlyEffect. */
export interface PainterlyCaps {
	/** The most strokes a frame holds: the strokes' buffer's rows. */
	strokes: number;
	/** The most sizes of stroke laid, whatever Layers asks. */
	layers: number;
	/** Samples a pixel of the paint, each stroke's edge its share of them: 1 or 4. */
	samples: 1 | 4;
	/** The paint's size beside the frame's, each way, where the frame is over PAINTERLY_TALL pixels high. */
	scale: number;
}

/** The height over which a frame is a tablet's own pixels, and its paint may be smaller (PainterlyCaps.scale). */
export const PAINTERLY_TALL = 1400;

/** The first level with every size of stroke and the most of them. */
export const PAINTERLY_FULL_LEVEL = 23;

/**
 * A level's caps. On a touch screen fewer strokes, and the paint at half
 * size where the frame is a tablet's own pixels (over 1,400 high): a
 * stroke's fill is what a tablet's GPU pays for, and strokes this broad
 * lose little at half size.
 */
export function painterlyCaps(level: number, touch: boolean): PainterlyCaps {
	const full = level >= PAINTERLY_FULL_LEVEL;
	const middle = level >= 21;
	if (touch)
		return {
			strokes: full ? 32_000 : 16_000,
			layers: full ? 3 : 2,
			samples: 4,
			scale: 0.5,
		};
	return {
		strokes: full ? 72_000 : middle ? 48_000 : 24_000,
		layers: middle ? 3 : 2,
		samples: 4,
		scale: 1,
	};
}

/** The most sizes of stroke there are. */
export const PAINTERLY_LAYERS = 3;
/** How far apart anchors are, in strokes' breadths. */
const SPACING = 0.9;
/** How many more strokes than its cells a size may lay, as cells are halved and at edges. */
const HEADROOM = 1.25;

/**
 * The broadest strokes' breadth, in the frame's pixels, and how many of
 * the finest size's anchors are laid at all, so a frame never has more
 * strokes than the cap: no thread's stroke is then left out, which would
 * be another one each frame.
 *
 * The breadth is StrokeSize, a pixel of a view 1080 high. A size laid
 * everywhere is `HEADROOM` times its cells, each size four times the one
 * before. Where the cap does not hold every size everywhere, the finest
 * is thinned, each anchor by its own number; and where it does not hold
 * the sizes before the finest, the breadth is as much more as they need.
 */
export function painterlyBudget(
	settings: PainterlySettings,
	caps: PainterlyCaps,
	width: number,
	height: number,
): { breadth: number; finest: number } {
	const layers = painterlyLayers(settings, caps);
	const before = (4 ** (layers - 1) - 1) / 3;
	// The cap in cells of the broadest size, which every size before the finest must fit in.
	const fit = (breadth: number) =>
		caps.strokes / ((HEADROOM * width * height) / (breadth * SPACING) ** 2);
	const asked = (settings.strokeSize * height) / 1080;
	// A quarter of the finest at least; all of it where it is the only size.
	const needed = layers === 1 ? 1 : before + 4 ** (layers - 1) * 0.25;
	const least = Math.sqrt((HEADROOM * needed * width * height) / caps.strokes) / SPACING;
	const breadth = Math.max(asked, least);
	const finest = Math.min(1, Math.max(0, (fit(breadth) - before) / 4 ** (layers - 1)));
	return { breadth, finest };
}

/** How many sizes of stroke are laid: Layers, within the cap. */
export function painterlyLayers(settings: PainterlySettings, caps: PainterlyCaps): number {
	return Math.max(1, Math.min(PAINTERLY_LAYERS, caps.layers, Math.round(settings.layers)));
}

/** What the passes are told of a frame. */
export interface PainterlyFrame {
	/** The frame's view and projection as one matrix, columns first: depth reversed, 0 the far end. */
	viewProjection: ArrayLike<number>;
	eye: readonly number[];
	/** Towards the sun. */
	sun: readonly number[];
	/** The frame's size in pixels, which is the colour's and the depth's too. */
	width: number;
	height: number;
	/**
	 * How many 60ths of a second have gone by since these targets were last
	 * painted (paintTime.ts's paintSteps): what a stroke keeps of itself is
	 * weighed by it. Without, one.
	 */
	steps?: number;
}

/** The floats the shaders are told. */
export const PAINTERLY_FLOATS = 84;

/** A 4x4 inverse in doubles, by elimination; the same matrix back where there is none. */
function inverse(m: ArrayLike<number>): Float64Array {
	const a = Array.from({ length: 4 }, (_, r) => [
		...[0, 1, 2, 3].map((c) => m[c * 4 + r]),
		...[0, 1, 2, 3].map((c) => (c === r ? 1 : 0)),
	]);
	for (let k = 0; k < 4; k++) {
		let best = k;
		for (let r = k + 1; r < 4; r++) if (Math.abs(a[r][k]) > Math.abs(a[best][k])) best = r;
		if (!a[best][k]) return Float64Array.from(m);
		[a[k], a[best]] = [a[best], a[k]];
		const by = a[k][k];
		a[k] = a[k].map((v) => v / by);
		for (let r = 0; r < 4; r++)
			if (r !== k) {
				const times = a[r][k];
				a[r] = a[r].map((v, c) => v - a[k][c] * times);
			}
	}
	const out = new Float64Array(16);
	for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) out[c * 4 + r] = a[r][4 + c];
	return out;
}

function unproject(inv: ArrayLike<number>, x: number, y: number, depth: number): number[] {
	const at = [0, 1, 2, 3].map(
		(r) => inv[r] * x + inv[4 + r] * y + inv[8 + r] * depth + inv[12 + r],
	);
	return [at[0] / at[3], at[1] / at[3], at[2] / at[3]];
}

/** What the shaders are told of a frame, its settings and its caps: see `Paint` in PAINTERLY_COMMON. */
export function painterlyUniforms(
	settings: PainterlySettings,
	frame: PainterlyFrame,
	caps: PainterlyCaps,
	targets: { geomWidth: number; geomHeight: number; paintWidth: number; paintHeight: number },
	shadowed = false,
): Float32Array {
	const out = new Float32Array(PAINTERLY_FLOATS);
	const vp = Float32Array.from(frame.viewProjection);
	// In doubles: the far end of a reversed depth is lost to floats.
	const inv = inverse(vp);
	out.set(inv, 0);
	out.set(vp, 16);
	const far = unproject(inv, 0, 0, 0.25);
	const near = unproject(inv, 0, 0, 0.75);
	const along = (p: number[]) => Math.hypot(...p.map((v, a) => v - frame.eye[a]));
	// One over the distance is a line in depth: through two depths of the middle ray.
	const slope = (1 / along(near) - 1 / along(far)) / 0.5;
	const base = 1 / along(far) - slope * 0.25;
	const up = unproject(inv, 0, 2 / frame.height, 0.75);
	const pixel = Math.hypot(...up.map((v, a) => v - near[a])) / along(near);
	const s = settings;
	const budget = painterlyBudget(s, caps, frame.width, frame.height);
	out.set([...frame.eye, pixel], 32);
	out.set([...frame.sun, shadowed ? 1 : 0], 36);
	out.set([frame.width, frame.height, slope, base], 40);
	out.set([targets.geomWidth, targets.geomHeight, targets.paintWidth, targets.paintHeight], 44);
	out.set(
		[
			budget.breadth,
			Math.min(1, Math.max(0, s.strokeSpread)),
			Math.min(8, Math.max(1, s.strokeLength)),
			Math.min(1, Math.max(0, s.overlap)),
		],
		48,
	);
	out.set(
		[
			painterlyLayers(s, caps),
			Math.max(0, PAINTERLY_BRUSHES.indexOf(s.brush)),
			s.skyStrokes ? 1 : 0,
			Math.min(1, Math.max(0, s.intensity)),
		],
		52,
	);
	out.set([...s.shadowTint, Math.min(1, Math.max(0, s.paletteStrength))], 56);
	out.set([...s.lightTint, Math.min(2, Math.max(0, s.saturation))], 60);
	out.set([...s.bandTint, caps.strokes], 64);
	out.set([SPACING, caps.samples, frame.height / 1080, budget.finest], 68);
	// Along the view: what the middle of the screen looks down.
	out.set([...near.map((v, a) => (v - frame.eye[a]) / along(near)), 0], 72);
	const carry = paintCarry(frame.steps);
	out[78] = carry.first;
	out.set([carry.recolour, carry.settle, carry.rises, carry.falls], 80);
	return out;
}

/** A stroke as the scatter lays it and the paint draws it: sixteen floats. */
export const PAINTERLY_STROKE_FLOATS = 16;

/** How much of its cell of the brushes' texture a mark fills, along and across: what a stroke's size is told by. */
const MARK_LONG = 0.86;
const MARK_BROAD = 0.68;
/** The same, for what reads a stroke's quad back: a stroke's own length and breadth are this much of its quad's. */
export const PAINTERLY_MARK_FILLS = [MARK_LONG, MARK_BROAD] as const;

const { bristle: BRISTLE, soft: SOFT, dab: DAB, cloud: CLOUD } = PAINTERLY_BRUSH_KINDS;

const PAINTERLY_COMMON = /* wgsl */ `
struct Paint {
	inv: mat4x4f,
	viewProj: mat4x4f,
	// The eye, and the angle one of the frame's pixels covers at the middle of the view.
	eye: vec4f,
	// Towards the sun, and whether its shadow maps are given.
	sun: vec4f,
	// The frame's size, then a depth's slope and base to one over a distance.
	size: vec4f,
	// The geometry's size, and the paint's.
	geom: vec4f,
	// The broadest strokes' breadth in the frame's pixels; how far strokes
	// differ in size; a stroke's length in breadths; how far one runs onto
	// another surface.
	stroke: vec4f,
	// How many sizes of stroke; the brush, its place in its list; whether
	// the sky is painted in strokes; how much of the picture is the paint.
	look: vec4f,
	// The painter's light: the hue shade is turned to, and how far; the
	// light's hue, and how rich the colours are; the band's hue, and the
	// most strokes a frame holds.
	shadow: vec4f,
	lit: vec4f,
	band: vec4f,
	// How far apart anchors are, in breadths; the paint's samples a pixel;
	// the frame's pixels to one of a view 1080 high; and how many of the
	// finest size's anchors are laid at all.
	more: vec4f,
	// Along the view, from the eye.
	ahead: vec4f,
	// This frame's half of the strokes and how many places a half's table
	// has; and how far a new stroke has come in its first frame.
	spare: vec4f,
	// What a stroke laid again takes of this frame's reading: of its colour,
	// and of its place, lie and size; and how far one comes in, and goes.
	// Each for the time since the frame before (paintTime.ts).
	keeps: vec4f,
}

// A stroke. at: its anchor in the place (the sky's, a direction), and its
// brush's mark with its own number as the fraction. plane: the surface's
// normal there (none for the sky), and its place in the order strokes lie
// over one another, 0 on top. colour: its one colour, and how much of it
// has come in. lie: which way it runs on screen, and half its length and
// its breadth in the frame's pixels.
struct Stroke {
	at: vec4f,
	plane: vec4f,
	colour: vec4f,
	lie: vec4f,
}

fn luma(c: vec3f) -> f32 {
	return dot(c, vec3f(0.299, 0.587, 0.114));
}
`;

/**
 * The painter's light, as SketchbookEffect's Painterly preset has it
 * (sketchOil.ts's paintersLight, which measured well against the film): a
 * grade of the place's own lit colour and not a light of its own. Shade
 * turns the colour's hue toward ShadowTint at its own value, the darkest
 * most; light lifts a pale surface toward LightTint; and BandTint glazes
 * where one turns to the other. A tint's brightness says nothing, so a
 * grey tint changes nothing. Then the colours made richer by Saturation.
 */
const PAINTERS_LIGHT = /* wgsl */ `
fn hueOf(tint: vec3f) -> vec3f {
	return tint / max(luma(tint), 0.02);
}
fn glazeOf(tint: vec3f) -> vec3f {
	return tint / max(max(tint.r, max(tint.g, tint.b)), 0.02);
}
fn paintersLight(c: vec3f, sky: bool, turned: f32, sun: f32) -> vec3f {
	let tone = max(luma(c), 1e-4);
	var out = c;
	if (!sky) {
		let wrapped = clamp((turned + 0.12) / 1.12, 0.0, 1.0);
		var l = (smoothstep(0.0, 0.3, wrapped) * 0.66 + smoothstep(0.35, 0.85, wrapped) * 0.34) * sun;
		if (pt.sun.w < 0.5) {
			// No sun maps: the darkest tones taken for shade.
			l *= smoothstep(0.05, 0.3, tone);
		}
		let own = c / tone;
		let deep = smoothstep(0.22, 0.04, tone);
		let shaded = tone * mix(own, hueOf(pt.shadow.rgb), mix(0.62, 0.9, deep)) * (1.0 - 0.3 * deep);
		let most = max(c.r, max(c.g, c.b));
		let strong = smoothstep(0.15, 0.5, (most - min(c.r, min(c.g, c.b))) / max(most, 1e-4));
		let lifted = 1.0 - pow(1.0 - min(tone, 1.0), mix(1.3, 1.0, strong));
		let creamed = (0.15 + 0.5 * smoothstep(0.55, 0.95, lifted)) * (1.0 - strong);
		let lit = lifted * mix(own, hueOf(pt.lit.rgb), creamed);
		let band = l * (1.0 - l) * 4.0;
		out = mix(shaded, lit, l) * mix(vec3f(1.0), glazeOf(pt.band.rgb), band * 0.6);
		out = mix(c, out, pt.shadow.w);
	}
	// Richer, the sky too, its lights spread toward white; the darks left,
	// or they would close into one blue.
	out = clamp(mix(vec3f(luma(out)), out, pt.lit.w), vec3f(0.0), vec3f(1.0));
	let spread = mix(out, out * out * (3.0 - 2.0 * out), 0.35 * smoothstep(0.3, 0.6, luma(out)));
	return clamp(mix(out, spread, pt.shadow.w), vec3f(0.0), vec3f(1.0));
}
`;

/**
 * Step 1, the geometry: each half-size texel's depth, its surface's normal
 * and its colour in the painter's light. `samples`: the depth read's.
 */
export function painterlyGeometryWgsl(samples = 1): string {
	return /* wgsl */ `${PAINTERLY_COMMON}
@group(0) @binding(0) var<uniform> pt: Paint;
@group(0) @binding(1) var depthIn: ${samples > 1 ? "texture_depth_multisampled_2d" : "texture_depth_2d"};
@group(0) @binding(2) var frameIn: texture_2d<f32>;
@group(0) @binding(3) var smoothed: sampler;

// The sun's shadow maps as the view reads them: sketchbook.ts's SunMaps.
struct SunMaps {
	views: array<mat4x4f, 3>,
	far: vec4f,
	texel: vec4f,
	softView: mat4x4f,
	soft: vec4f,
	soft2: vec4f,
	fade: vec4f,
}
@group(0) @binding(4) var sunMaps: texture_depth_2d_array;
@group(0) @binding(5) var sunCompare: sampler_comparison;
@group(0) @binding(6) var<uniform> sunU: SunMaps;

@vertex fn vsWhole(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
	return vec4f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1), 0.0, 1.0);
}

fn placeAt(pixel: vec2f, depth: f32) -> vec3f {
	let ndc = vec2f(pixel.x / pt.size.x * 2.0 - 1.0, 1.0 - pixel.y / pt.size.y * 2.0);
	let h = pt.inv * vec4f(ndc, depth, 1.0);
	return h.xyz / h.w;
}

fn depthAt(p: vec2i) -> f32 {
	return textureLoad(depthIn, clamp(p, vec2i(0), vec2i(pt.size.xy) - 1), 0);
}

// How much of the sun reaches a surface, from the place's own maps: one
// lookup, as a SketchbookEffect's page asks (sketchbook.ts's sunReaches).
fn sunReaches(p: vec3f, n: vec3f, turned: f32, away: f32) -> f32 {
	let on = pt.sun.w > 0.5 && sunU.texel.w > 0.5 && sunU.texel.w < 1.5;
	let ends = select(sunU.far.z, min(sunU.far.z, sunU.fade.y), sunU.fade.y > 0.0);
	if (!on || away >= ends) {
		return 1.0;
	}
	let k = select(select(2, 1, away < sunU.far.y), 0, away < sunU.far.x);
	let texel = sunU.texel[k];
	let slope = sqrt(max(1.0 - turned * turned, 0.0));
	let c = sunU.views[k] * vec4f(p + n * texel * (0.5 + slope), 1.0);
	let uv = vec2f(c.x * 0.5 + 0.5, 0.5 - c.y * 0.5);
	let seen = textureSampleCompareLevel(sunMaps, sunCompare, uv, k, c.z - 0.00005);
	let eases = select(ends * 0.85, min(sunU.fade.x, ends * 0.85), sunU.fade.y > 0.0);
	return mix(seen, 1.0, smoothstep(eases, ends, away));
}
${PAINTERS_LIGHT}
struct Geometry {
	@location(0) colour: vec4f,
	@location(1) normal: vec4f,
	@location(2) depth: vec4f,
}

@fragment fn fsGeometry(@builtin(position) at: vec4f) -> Geometry {
	let uv = at.xy / pt.geom.xy;
	let pixel = uv * pt.size.xy;
	let p = vec2i(pixel);
	let depth = depthAt(p);
	let frame = textureSampleLevel(frameIn, smoothed, uv, 0.0).rgb;
	let sky = depth <= 0.0;
	var normal = vec3f(0.0, 1.0, 0.0);
	var sun = 1.0;
	var turned = 1.0;
	if (!sky) {
		// The surface's slope from the depths beside it, each way from the
		// side nearer this one's depth: across an edge it is the wrong surface's.
		let left = depthAt(p - vec2i(1, 0));
		let right = depthAt(p + vec2i(1, 0));
		let above = depthAt(p - vec2i(0, 1));
		let below = depthAt(p + vec2i(0, 1));
		let middle = vec2f(p) + 0.5;
		let here = placeAt(middle, depth);
		var across = placeAt(middle + vec2f(1.0, 0.0), right) - here;
		if (abs(left - depth) < abs(right - depth)) {
			across = here - placeAt(middle - vec2f(1.0, 0.0), left);
		}
		var down = placeAt(middle + vec2f(0.0, 1.0), below) - here;
		if (abs(above - depth) < abs(below - depth)) {
			down = here - placeAt(middle - vec2f(0.0, 1.0), above);
		}
		let found = cross(down, across);
		let toEye = pt.eye.xyz - here;
		if (dot(found, found) > 0.0) {
			normal = normalize(found);
			normal = select(-normal, normal, dot(normal, toEye) >= 0.0);
		} else {
			normal = normalize(toEye);
		}
		turned = dot(normal, normalize(pt.sun.xyz));
		if (pt.shadow.w > 0.0) {
			sun = sunReaches(here, normal, turned, length(toEye));
		}
	}
	let graded = paintersLight(frame, sky, turned, sun);
	return Geometry(vec4f(graded, 0.0), vec4f(normal * 0.5 + 0.5, select(1.0, 0.0, sky)), vec4f(depth, 0.0, 0.0, 0.0));
}
`;
}

/**
 * Step 2: the geometry's colour made half the size, and in alpha how much
 * the picture changes under each texel at any size finer than its own: the
 * spread of tone over four tents of the larger size, or most of what they held.
 */
export const PAINTERLY_SMALLER_WGSL = /* wgsl */ `
@group(0) @binding(0) var larger: texture_2d<f32>;
@group(0) @binding(1) var smoothed: sampler;

@vertex fn vsWhole(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
	return vec4f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1), 0.0, 1.0);
}

fn tone(c: vec4f) -> f32 {
	return dot(c.rgb, vec3f(0.299, 0.587, 0.114));
}

// Each of the four a tent over the larger size's four texels each way (1,
// 3, 3, 1), not the two under it: so a small bright thing reads the same
// here however the picture has moved across the larger texels, and the
// strokes' colours and edges read from these sizes hold still as the
// camera moves.
@fragment fn fsSmaller(@builtin(position) at: vec4f) -> @location(0) vec4f {
	let middle = floor(at.xy) * 2.0 + 1.0;
	let texel = 1.0 / vec2f(textureDimensions(larger));
	let a = textureSampleLevel(larger, smoothed, (middle + vec2f(-0.75, -0.75)) * texel, 0.0);
	let b = textureSampleLevel(larger, smoothed, (middle + vec2f(0.75, -0.75)) * texel, 0.0);
	let c = textureSampleLevel(larger, smoothed, (middle + vec2f(-0.75, 0.75)) * texel, 0.0);
	let d = textureSampleLevel(larger, smoothed, (middle + vec2f(0.75, 0.75)) * texel, 0.0);
	let mean = (a + b + c + d) * 0.25;
	let tones = vec4f(tone(a), tone(b), tone(c), tone(d));
	let most = max(max(tones.x, tones.y), max(tones.z, tones.w));
	let least = min(min(tones.x, tones.y), min(tones.z, tones.w));
	return vec4f(mean.rgb, max(mean.a * 0.9, min((most - least) * 3.0, 1.0)));
}
`;

/**
 * Step 3, the scatter: a thread a texel of the geometry, laying the stroke
 * of each anchor that falls in its texel. And `settle`, one thread after:
 * the count of strokes held to the buffer's rows.
 */
export const PAINTERLY_SCATTER_WGSL = /* wgsl */ `${PAINTERLY_COMMON}
@group(0) @binding(0) var<uniform> pt: Paint;
@group(0) @binding(1) var depthIn: texture_2d<f32>;
@group(0) @binding(2) var normalIn: texture_2d<f32>;
@group(0) @binding(3) var colourIn: texture_2d<f32>;
@group(0) @binding(4) var smoothed: sampler;
@group(0) @binding(5) var<storage, read_write> strokes: array<Stroke>;

// A draw's four words, the second counted up by the threads: one a frame,
// this frame's and the last's taking turns (see laidNow).
struct Drawn {
	vertices: u32,
	count: atomic<u32>,
	first: u32,
	base: u32,
}
@group(0) @binding(6) var<storage, read_write> drawn: array<Drawn, 2>;

fn placeAt(pixel: vec2f, depth: f32) -> vec3f {
	let ndc = vec2f(pixel.x / pt.size.x * 2.0 - 1.0, 1.0 - pixel.y / pt.size.y * 2.0);
	let h = pt.inv * vec4f(ndc, depth, 1.0);
	return h.xyz / h.w;
}

// Two numbers from 0 to 1 of a cell, its size's place among the sizes, and
// a family: whole numbers throughout, so a cell far from the place's middle
// is told from its neighbour as surely as one at it.
fn cellNumbers(c: vec2i, k: i32, family: u32) -> vec2f {
	var h = bitcast<u32>(c.x) * 0x9E3779B1u;
	h = (h ^ (h >> 15u)) * 0x85EBCA77u + bitcast<u32>(c.y) * 0xC2B2AE3Du;
	h = (h ^ (h >> 13u)) * 0x27D4EB2Fu + bitcast<u32>(k + 4096) * 0x165667B1u + family * 0x9E3779B9u;
	h = (h ^ (h >> 16u)) * 0x2C1B3C6Du;
	h = (h ^ (h >> 15u)) * 0x297A2D39u;
	h = h ^ (h >> 15u);
	return vec2f(f32(h & 0xFFFFu), f32(h >> 16u)) / 65536.0;
}

// Smooth noise from 0 to 1, one feature a unit.
fn wanderAt(p: vec2f) -> f32 {
	let i = vec2i(floor(p));
	let f = fract(p);
	let u = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(cellNumbers(i, 0, 77u).x, cellNumbers(i + vec2i(1, 0), 0, 77u).x, u.x),
		mix(cellNumbers(i + vec2i(0, 1), 0, 77u).x, cellNumbers(i + vec2i(1, 1), 0, 77u).x, u.x),
		u.y,
	);
}

// Where a cell's anchor lies in it: off its sides, so the texel that
// sees it sees the cell.
fn within(c: vec2i, k: i32, family: u32) -> vec2f {
	return vec2f(c) + 0.15 + 0.7 * cellNumbers(c, k, family);
}

// The anchor of the cell a point of a plane lies in, the cells sized to
// \`octave\` (the binary logarithm of the size wanted): where it is in the
// plane, how much of its stroke has come in, and its own two numbers.
//
// Cells are sized by powers of two, the largest not over the size wanted.
// A cell's anchor is that of the cell twice, four or eight times its size
// that holds it, where that one's own anchor lies in this cell: so one
// cell in four keeps its anchor as cells are halved or doubled, and it is
// laid whole. The other three are laid by their own number, fewer as the
// size wanted nears the next size up, so the strokes on a surface are as
// many as cells of the size wanted would have, at any size.
struct Anchor {
	at: vec2f,
	come: f32,
	own: vec2f,
	// Which of eight its cell is: its size an odd power of two or an even
	// (4), and whether it is an odd cell along each of the plane's two ways
	// (2 and 1), so no two cells that touch are the same.
	which: i32,
	// The size of the cell its numbers are from.
	home: f32,
}
fn anchorOf(q: vec2f, octave: f32, family: u32) -> Anchor {
	let k = i32(floor(octave));
	let part = octave - floor(octave);
	let size = exp2(f32(k));
	let c = vec2i(floor(q / size));
	var at = within(c, k, family);
	var own = cellNumbers(c, k, family + 1000u);
	var kept = false;
	var home = size;
	for (var up = 1u; up <= 3u; up++) {
		let wider = c >> vec2u(up);
		let theirs = within(wider, k + i32(up), family) * f32(1u << up);
		if (all(vec2i(floor(theirs)) == c)) {
			at = theirs;
			own = cellNumbers(wider, k + i32(up), family + 1000u);
			kept = true;
			home = size * f32(1u << up);
		}
	}
	var come = 1.0;
	if (!kept) {
		let share = (4.0 * exp2(-2.0 * part) - 1.0) / 3.0;
		come = smoothstep(0.0, 0.1, share * 1.1 - own.y);
	}
	return Anchor(at * size, come, own, (k & 1) * 4 + (c.x & 1) * 2 + (c.y & 1), home);
}

// A point's plane by the axis its surface most nearly faces: 0 x, 1 y, 2 z.
fn planeOf(v: vec3f, axis: i32) -> vec2f {
	if (axis == 0) { return v.zy; }
	if (axis == 1) { return v.xz; }
	return v.xy;
}

// The point of the surface through \`here\` that lies at \`a\` of that plane.
fn onSurface(a: vec2f, axis: i32, here: vec3f, n: vec3f) -> vec3f {
	if (axis == 0) {
		return vec3f(here.x - (n.z * (a.x - here.z) + n.y * (a.y - here.y)) / n.x, a.y, a.x);
	}
	if (axis == 1) {
		return vec3f(a.x, here.y - (n.x * (a.x - here.x) + n.z * (a.y - here.z)) / n.y, a.y);
	}
	return vec3f(a.x, a.y, here.z - (n.x * (a.x - here.x) + n.y * (a.y - here.y)) / n.z);
}

// The sky's plane: round the horizon and up from it, as a mariner's chart
// has the sea, so a cell is its own shape anywhere and the plane meets
// itself behind: 64 of it round.
const SKY_ROUND = 64.0 / 6.2831853;
fn skyPlane(d: vec3f) -> vec2f {
	return vec2f(atan2(d.z, d.x), atanh(clamp(d.y, -0.999, 0.999))) * SKY_ROUND;
}
fn skyWay(p: vec2f) -> vec3f {
	let up = tanh(p.y / SKY_ROUND);
	return vec3f(vec2f(cos(p.x / SKY_ROUND), sin(p.x / SKY_ROUND)) * sqrt(max(1.0 - up * up, 0.0)), up).xzy;
}

fn doubled(d: vec2f) -> vec2f {
	return vec2f(d.x * d.x - d.y * d.y, 2.0 * d.x * d.y);
}

fn toneAt(uv: vec2f, level: f32) -> f32 {
	return luma(textureSampleLevel(colourIn, smoothed, uv, level).rgb);
}

// A texel of a surface as its cells are found from it: the axis it is seen
// along, its place in that axis's plane, the binary logarithm of how far
// apart the broadest strokes' anchors are wanted there, and the surface.
struct Seen {
	axis: i32,
	plane: vec2f,
	octave: f32,
	here: vec3f,
	away: f32,
	facing: f32,
	spread: f32,
}

// The middle of the frame's pixel a texel of the geometry was read at.
fn pixelOf(id: vec2i) -> vec2f {
	return floor((vec2f(id) + 0.5) / pt.geom.xy * pt.size.xy) + 0.5;
}

fn seenOf(pixel: vec2f, depth: f32, normal: vec3f) -> Seen {
	let here = placeAt(pixel, depth);
	let toEye = pt.eye.xyz - here;
	let away = length(toEye);
	let facing = clamp(abs(dot(normal, toEye)) / away, 0.05, 1.0);
	// A pixel's length on a plane square to the view is by how deep it is,
	// and less of the surface is under it where the ray leans from the view.
	let deep = 1.0 / max(depth * pt.size.z + pt.size.w, 1e-9);
	let spread = deep * pt.eye.w * sqrt(clamp(deep / away, 0.05, 1.0));
	// Up, then x, first by a little: a flat face does not lie between two.
	let a = abs(normal);
	var axis = 2;
	if (a.y >= a.x - 0.06 && a.y >= a.z - 0.06) {
		axis = 1;
	} else if (a.x >= a.z - 0.03) {
		axis = 0;
	}
	return Seen(axis, planeOf(here, axis), log2(pt.stroke.x * pt.more.x * spread), here, away, facing, spread);
}

// How square on a surface is taken to be seen for a size's cells. A
// surface seen edge-on has as many strokes a pixel as one seen square, so
// its cells are larger; but no cell is under two texels across on screen,
// or the anchors of two would fall in one texel and its texels be too few
// to lay each size's. Past that the cells are no larger and fewer of
// their anchors are laid (laidShare).
fn facingFor(facing: f32, layer: i32) -> f32 {
	let texels = pt.stroke.x * pt.more.x * exp2(-f32(layer)) * pt.geom.x / pt.size.x;
	let least = 2.0 / max(texels, 1e-3);
	return max(facing, clamp(least * least, 0.2, 1.0));
}

// The binary logarithm of how far apart a size's anchors are wanted on a surface.
fn octaveFor(s: Seen, layer: i32) -> f32 {
	return s.octave - f32(layer) - 0.5 * log2(facingFor(s.facing, layer));
}

// How many of a size's anchors are laid on a surface seen more edge-on than its cells allow for.
fn laidShare(facing: f32, layer: i32) -> f32 {
	return facing / facingFor(facing, layer);
}

// The sky the same way: its plane's measure of how far apart the broadest
// strokes' anchors are wanted, along a ray.
fn skyOctave(ray: vec3f) -> f32 {
	// The plane is stretched toward the top, and a pixel off the middle of the screen covers less of the sky.
	let stretch = SKY_ROUND / sqrt(max(1.0 - ray.y * ray.y, 1e-4));
	let square = max(dot(ray, pt.ahead.xyz), 0.05);
	return log2(pt.stroke.x * 1.5 * pt.more.x * pt.eye.w * square * sqrt(square) * stretch);
}

// One bit for each texel, size of stroke and which of four the anchor's
// cell is: the anchors laid this frame. Cells that touch are not the same
// of the four, so two anchors that fall in one texel are each laid.
@group(0) @binding(7) var<storage, read_write> claims: array<atomic<u32>>;

// Whether this thread is the first to lay the anchor that falls in a texel, of a size.
fn claim(t: vec2i, kind: i32) -> bool {
	let index = u32((kind * i32(pt.geom.y) + t.y) * i32(pt.geom.x) + t.x);
	let bit = 1u << (index & 31u);
	return (atomicOr(&claims[index >> 5u], bit) & bit) == 0u;
}

fn texelOf(clip: vec4f) -> vec2f {
	return (vec2f(clip.x, -clip.y) / clip.w * 0.5 + 0.5) * pt.geom.xy;
}

// What a stroke keeps from one frame to the next. The strokes' buffer and
// the draw's words are in two halves, this frame's and the last's, taking
// turns; each stroke's number is beside its row, and a table in two halves
// finds a number's row. A stroke laid again is the one it was, moved on a
// little: its colour, its lie, its size and its anchor a part of the way
// to what this frame reads, how far it has come in a step toward what
// this frame says. A new one comes in from a little; one not laid again
// stays while its anchor is in view, going a step a frame by the time it took (\`carry\`). So a
// stroke on a small bright thing or a thin one, read a texel this way or
// that, comes and goes softly and holds its colour and its lie.
@group(0) @binding(8) var<storage, read_write> ids: array<u32>;
@group(0) @binding(9) var<storage, read_write> table: array<atomic<u32>>;

const NONE = 0xFFFFFFFFu;

// This frame's half, and the most strokes a half holds.
fn laidNow() -> u32 {
	return u32(pt.spare.x + 0.5);
}
fn rows() -> u32 {
	return u32(pt.band.w);
}

// A stroke's number: its anchor's own two numbers whole again.
fn numberOf(own: vec2f) -> u32 {
	return (u32(own.x * 65536.0) | (u32(own.y * 65536.0) << 16u)) | 1u;
}

// A number's place in a half of the table, four words: the number, the
// best rank of the texels that laid it this frame, its row, and a spare.
// Put there, and whether it was there before; or found.
fn remember(half: u32, number: u32) -> vec2u {
	let slots = u32(pt.spare.y);
	var slot = number & (slots - 1u);
	for (var tries = 0u; tries < 32u; tries++) {
		let at = (half * slots + slot) * 4u;
		let was = atomicCompareExchangeWeak(&table[at], 0u, number);
		if (was.exchanged) {
			atomicStore(&table[at + 2u], NONE);
			return vec2u(at, 1u);
		}
		if (was.old_value == number) {
			return vec2u(at, 0u);
		}
		if (was.old_value != 0u) {
			slot = (slot + 1u) & (slots - 1u);
		}
	}
	return vec2u(NONE, 0u);
}
fn placeOf(half: u32, number: u32) -> u32 {
	let slots = u32(pt.spare.y);
	var slot = number & (slots - 1u);
	for (var tries = 0u; tries < 32u; tries++) {
		let at = (half * slots + slot) * 4u;
		let held = atomicLoad(&table[at]);
		if (held == number) {
			return at;
		}
		if (held == 0u) {
			return NONE;
		}
		slot = (slot + 1u) & (slots - 1u);
	}
	return NONE;
}
// A number's row in a half, once \`choose\` has run: NONE where it has none.
fn recall(half: u32, number: u32) -> u32 {
	let at = placeOf(half, number);
	if (at == NONE) {
		return NONE;
	}
	return atomicLoad(&table[at + 2u]);
}

// A stroke written to this frame's half, with its number and its rank.
// Two texels may each lay one anchor, where it falls in one on a surface
// and in the other on another seen the same way, as on a lattice before
// paper: \`choose\` keeps the best ranked, the nearer surface, so the same
// one each frame and not whichever thread was first.
fn keep(stroke: Stroke, number: u32, rank: u32) {
	let now = laidNow();
	let at = remember(now, number).x;
	if (at == NONE) {
		return;
	}
	atomicMax(&table[at + 1u], rank);
	let row = atomicAdd(&drawn[now].count, 1u);
	if (row < rows()) {
		strokes[now * rows() + row] = stroke;
		ids[(now * rows() + row) * 2u] = number;
		ids[(now * rows() + row) * 2u + 1u] = rank;
	}
}

// A rank, over 0: the nearer surface first, then the texel's own place.
fn rankOf(away: f32, texel: vec2i) -> u32 {
	let near = 4095u - u32(clamp((log2(max(away, 1e-6)) + 4.0) * 256.0, 0.0, 4095.0));
	return (near << 20u) | ((u32(texel.y) * u32(pt.geom.x) + u32(texel.x)) & 0xFFFFFu) | 1u;
}

// The size of stroke a run of the threads lays: 0 the broadest.
override SIZE: i32 = 0;

@compute @workgroup_size(8, 8)
fn scatter(@builtin(global_invocation_id) thread: vec3u) {
	let id = vec2i(thread.xy);
	let size = vec2i(pt.geom.xy);
	if (any(id >= size)) {
		return;
	}
	let depth = textureLoad(depthIn, id, 0).r;
	let sky = depth <= 0.0;
	let layers = i32(pt.look.x);
	// Texels to one of the frame's pixels.
	let small = pt.geom.x / pt.size.x;

	// Every texel of a cell finds the cell's anchor and the texel it falls
	// in; that texel says whether the anchor is its own, and everything of
	// the stroke; and of the threads that found it so, the first to claim
	// it lays the stroke. So a stroke is laid once, whichever texels of its
	// cell are in view, and which strokes are laid is no matter of which
	// thread was first. One size of stroke a run of the threads (SIZE).
	let found = SIZE;
	if (found >= select(layers, min(layers, 2), sky)) {
		return;
	}
	var got = vec2f(0.0);
	var which = 0;
	var into = vec2i(0);
	var axis = 1;
	var clip = vec4f(0.0);
	if (sky) {
		if (pt.look.z < 0.5) {
			return;
		}
		let ray = normalize(placeAt(pixelOf(id), 0.5) - pt.eye.xyz);
		let a = anchorOf(skyPlane(ray), skyOctave(ray) - f32(found), 40u + u32(found));
		if (a.come <= 0.0) {
			return;
		}
		clip = pt.viewProj * vec4f(skyWay(a.at), 0.0);
		got = a.at;
		which = a.which;
	} else {
		let n = normalize(textureLoad(normalIn, id, 0).xyz * 2.0 - 1.0);
		let s = seenOf(pixelOf(id), depth, n);
		axis = s.axis;
		let a = anchorOf(s.plane, octaveFor(s, found), u32(found * 3 + axis));
		if (a.come <= 0.0) {
			return;
		}
		clip = pt.viewProj * vec4f(onSurface(a.at, axis, s.here, n), 1.0);
		got = a.at;
		which = a.which;
	}
	if (clip.w <= 1e-6) {
		return;
	}
	into = vec2i(floor(texelOf(clip)));
	if (any(into < vec2i(0)) || any(into >= size)) {
		return;
	}

	// The texel the anchor falls in says everything of the stroke, so it is
	// the same stroke whichever thread lays it: whether the anchor is in
	// view there at all, on a surface seen along the same axis, and of a
	// size wanted there.
	let depthThere = textureLoad(depthIn, into, 0).r;
	if ((depthThere <= 0.0) != sky) {
		return;
	}
	var anchor = Anchor(vec2f(0.0), 0.0, vec2f(0.0), 0, 0.0);
	var spot = vec3f(0.0);
	var normal = vec3f(0.0);
	var facing = 1.0;
	var spread = pt.eye.w;
	var wide = pt.stroke.x * exp2(-f32(found));
	if (sky) {
		spot = skyWay(got);
		anchor = anchorOf(got, skyOctave(spot) - f32(found), 40u + u32(found));
		let square = max(dot(spot, pt.ahead.xyz), 0.05);
		spread = pt.eye.w * square * sqrt(square);
		wide *= 1.5;
	} else {
		normal = normalize(textureLoad(normalIn, into, 0).xyz * 2.0 - 1.0);
		let s = seenOf(pixelOf(into), depthThere, normal);
		if (s.axis != axis) {
			return;
		}
		anchor = anchorOf(got, octaveFor(s, found), u32(found * 3 + axis));
		spot = onSurface(got, axis, s.here, normal);
		facing = max(s.facing, 0.2);
		spread = s.spread;
		// Fewer where the surface is seen more edge-on than its cells allow for, each by its own number.
		anchor.come *= smoothstep(0.0, 0.1, laidShare(s.facing, found) * 1.1 - fract(anchor.own.x * 5.19 + anchor.own.y * 9.37));
	}
	// The same anchor of the same cell, as that texel has its cells: one
	// found from a texel with cells of another size is the other's to lay.
	if (anchor.come <= 0.0 || anchor.which != which || any(abs(anchor.at - got) > abs(got) * 1e-5 + 1e-6)) {
		return;
	}
	let clip0 = pt.viewProj * vec4f(spot, select(1.0, 0.0, sky));
	if (clip0.w <= 1e-6) {
		return;
	}
	let at = texelOf(clip0);
	// In that texel by its own surface too: one texel alone lays an anchor,
	// though texels of another facet of a curved surface took it for theirs.
	if (any(vec2i(floor(at)) != into)) {
		return;
	}

	let uv = at / pt.geom.xy;
	var come = anchor.come;
	// The finest size thinned to the cap, each anchor by a number of its own.
	if (found == layers - 1 && fract(anchor.own.x * 7.13 + anchor.own.y * 3.71) >= pt.more.w) {
		return;
	}
	// The texel's own anchor: laid by the first thread to say so.
	if (!claim(into, found * 4 + (which & 3))) {
		return;
	}
	// A stroke at the frame's edge comes in as its anchor does.
	let inFrom = min(min(at.x, at.y), min(pt.geom.x - at.x, pt.geom.y - at.y));
	come *= smoothstep(0.0, 3.0, inFrom);
	// The breadth in texels of the geometry, and the size of the picture one covers.
	let texels = wide * small;
	let level = clamp(log2(max(texels, 1.0)) - 1.0, 0.0, 4.0);
	if (found > 1 || (sky && found > 0)) {
		// The finest strokes only where the picture changes under the broader
		// ones before them: half a size finer than a box's sizes would be read,
		// as the smaller sizes' tents reach further.
		let detail = textureSampleLevel(colourIn, smoothed, uv, min(level + 1.5, 4.0)).a;
		come *= smoothstep(0.12, 0.32, detail);
	}
	if (come <= 0.0) {
		return;
	}
	// The colour, once: the picture under the stroke's middle, about half its breadth across.
	var colour = textureSampleLevel(colourIn, smoothed, uv, max(level - 1.0, 0.0)).rgb;

	// Which way it lies. In the place: down the surface as rain runs,
	// upright on a wall; on level ground a way of its own that wanders. In
	// the sky: level, tilted a little.
	let wander = wanderAt(planeOf(spot, axis) * 0.031 + 5.0) - 0.5;
	var along = vec3f(1.0, 0.0, 0.0);
	var stepped = 0.01;
	if (sky) {
		let east = normalize(vec3f(-spot.z, 0.0, spot.x) + vec3f(1e-5, 0.0, 0.0));
		let north = cross(spot, east);
		along = normalize(east + north * (0.22 * sign(anchor.own.x - 0.5) + wander * 0.5));
	} else {
		let fall = vec3f(0.0, -1.0, 0.0) + normal * normal.y;
		let turn = 0.4 + wander * 1.5;
		let level2 = vec3f(cos(turn), 0.0, sin(turn));
		let level3 = level2 - normal * dot(level2, normal);
		along = normalize(mix(level3, fall, smoothstep(0.04, 0.22, length(fall))));
		stepped = 0.01 * spread / pt.eye.w;
	}
	let clip1 = pt.viewProj * vec4f(spot + along * stepped, select(1.0, 0.0, sky));
	let half = pt.size.xy * vec2f(0.5, -0.5);
	let moved = (clip1.xy / clip1.w - clip0.xy / clip0.w) * half;
	let run = length(moved);
	var lie = select(vec2f(1.0, 0.0), moved / max(run, 1e-6), run > 1e-4);
	// How much of its length is seen: none of a stroke that runs at the eye.
	let seen = clamp(run * pt.eye.w / 0.01, 0.0, 1.0);

	// And along whatever edge of the picture is near: across the tone's slope,
	// read a part of a size finer, as the smaller sizes' tents reach further.
	let span = max(texels * 0.5, 1.0) / pt.geom.xy;
	let slope = vec2f(
		toneAt(uv + vec2f(span.x, 0.0), level + 0.75) - toneAt(uv - vec2f(span.x, 0.0), level + 0.75),
		toneAt(uv + vec2f(0.0, span.y), level + 0.75) - toneAt(uv - vec2f(0.0, span.y), level + 0.75),
	);
	let steep = length(slope);
	var edged = 0.0;
	if (steep > 1e-4) {
		edged = smoothstep(0.03, 0.14, steep) * 0.75;
		let edge = vec2f(-slope.y, slope.x) / steep;
		let both = mix(doubled(lie), doubled(edge), edged);
		let angle = atan2(both.y, both.x) * 0.5;
		let turned = vec2f(cos(angle), sin(angle));
		lie = select(-turned, turned, dot(turned, lie) >= 0.0);
	}
	// No two strokes quite alike: turned a little, each its own size.
	let own = anchor.own;
	let third = fract(own.x * 61.7 + own.y * 17.3);
	let askew = (third - 0.5) * mix(0.4, 0.15, edged);
	lie = vec2f(lie.x * cos(askew) - lie.y * sin(askew), lie.x * sin(askew) + lie.y * cos(askew));
	let sized = 1.0 + (own.x - 0.5) * 1.1 * pt.stroke.y;
	let brush = i32(pt.look.y + 0.5);
	var broad = wide * sized * mix(0.8, 1.0, facing);
	// Shorter where the picture changes under it, so a small shape keeps its own.
	var long = wide * sized * pt.stroke.z * mix(0.7, 1.0, seen) * (1.0 - 0.45 * smoothstep(0.04, 0.2, steep));
	// Its mark: the brush's, a dab's rounder; a cloud's for the sky's lights.
	var mark = ${BRISTLE[0]}.0 + floor(third * ${BRISTLE[1]}.0);
	if (brush == 1 || sky) {
		mark = ${SOFT[0]}.0 + floor(third * ${SOFT[1]}.0);
	} else if (brush == 2 && !sky) {
		mark = ${DAB[0]}.0 + floor(third * ${DAB[1]}.0);
		long = min(long, broad * 1.5);
		broad *= 1.25;
	}
	if (sky) {
		let most = max(colour.r, max(colour.g, colour.b));
		let pale = 1.0 - (most - min(colour.r, min(colour.g, colour.b))) / max(most, 1e-4);
		if (pale * luma(colour) > 0.62) {
			mark = ${CLOUD[0]}.0 + floor(third * ${CLOUD[1]}.0);
			long = min(long, broad * 1.7);
			broad *= 1.2;
		}
	}
	// No two loads of a brush are mixed alike.
	let mixed = vec3f(fract(own.y * 17.3), fract(own.y * 41.9), fract(own.y * 73.1)) - 0.5;
	colour = clamp(colour * (1.0 + mixed.x * select(0.15, 0.04, sky)) + mixed.y * vec3f(0.03, 0.006, -0.03) * select(1.0, 0.3, sky), vec3f(0.0), vec3f(1.0));

	// A stroke's number: its anchor's, and how deep along its axis the
	// surface it is on lies, by half its cell's size. One anchor of a plane's
	// cells may be on two surfaces seen the same way, one before the other
	// (a lantern's face and the wall behind, a lattice and its paper): two
	// strokes, each its own. (Off by a part of a step, so a face at a whole
	// stud, as most are, is not read on a step one frame and over it the next.)
	var number = numberOf(own);
	var depthOn = 0u;
	if (!sky) {
		depthOn = bitcast<u32>(i32(floor(spot[axis] / (anchor.home * 0.5) + 0.382)));
		number = (number ^ (depthOn * 0x9E3779B1u)) | 1u;
	}
	// Finer strokes over broader, the sky's under the place's; among one size, by its own number.
	let order = (f32(${PAINTERLY_LAYERS} - 1 - found) + select(0.0, f32(${PAINTERLY_LAYERS}), sky) + fract(own.x * 97.3 + own.y * 31.1 + f32(depthOn & 255u) * 0.618)) / ${PAINTERLY_LAYERS * 2}.0;
	// The quad: a mark fills this much of its cell of the brushes' texture.
	var quad = vec2f(long * ${(0.5 / MARK_LONG).toFixed(4)}, broad * ${(0.5 / MARK_BROAD).toFixed(4)});
	var shown = min(come, pt.spare.z);
	let before = recall(1u - laidNow(), number);
	if (before != NONE) {
		let was = strokes[(1u - laidNow()) * rows() + before];
		// Where it was, a part of the way to where it is read now, unless it has
		// gone further than a few texels: a part moved, not a surface read again.
		if (!sky && length(was.at.xyz - spot) < spread * 4.0 / small) {
			spot = mix(was.at.xyz, spot, pt.keeps.y);
		}
		colour = mix(was.colour.rgb, colour, pt.keeps.x);
		let lay = select(-was.lie.xy, was.lie.xy, dot(was.lie.xy, lie) >= 0.0);
		let turned = mix(lay, lie, pt.keeps.y);
		lie = select(lie, normalize(turned), dot(turned, turned) > 1e-6);
		quad = mix(was.lie.zw, quad, pt.keeps.y);
		shown = clamp(come, was.colour.a - pt.keeps.w, was.colour.a + pt.keeps.z);
	}
	keep(Stroke(vec4f(spot, mark + min(third, 0.999)), vec4f(normal, order), vec4f(colour, shown), vec4f(lie, quad)), number, rankOf(length(pt.eye.xyz - select(spot, pt.eye.xyz + spot * 1e6, sky)), into));
}

// Of the strokes laid with one number, the best ranked kept, its row put
// in the table; the rest drawn as nothing.
@compute @workgroup_size(64)
fn choose(@builtin(global_invocation_id) thread: vec3u) {
	let now = laidNow();
	if (thread.x >= min(atomicLoad(&drawn[now].count), rows())) {
		return;
	}
	let row = now * rows() + thread.x;
	let at = placeOf(now, ids[row * 2u]);
	if (at == NONE) {
		return;
	}
	if (atomicLoad(&table[at + 1u]) != ids[row * 2u + 1u]) {
		strokes[row].lie = vec4f(0.0);
		ids[row * 2u] = 0u;
		return;
	}
	atomicStore(&table[at + 2u], thread.x);
}

// Last frame's strokes not laid again: kept a while where their anchors are still in view, going.
@compute @workgroup_size(64)
fn carry(@builtin(global_invocation_id) thread: vec3u) {
	let last = 1u - laidNow();
	if (thread.x >= min(atomicLoad(&drawn[last].count), rows())) {
		return;
	}
	let row = last * rows() + thread.x;
	let number = ids[row * 2u];
	if (number == 0u) {
		return;
	}
	let was = strokes[row];
	let shown = was.colour.a - pt.keeps.w;
	if (shown <= 0.0) {
		return;
	}
	let sky = dot(was.plane.xyz, was.plane.xyz) < 0.25;
	let clip = pt.viewProj * vec4f(was.at.xyz, select(1.0, 0.0, sky));
	if (clip.w <= 1e-6) {
		return;
	}
	let t = texelOf(clip);
	if (any(t < vec2f(0.0)) || any(t >= pt.geom.xy)) {
		return;
	}
	// Its own surface there, and not something before it: as near as its anchor, or the sky.
	let depth = textureLoad(depthIn, vec2i(t), 0).r;
	if (select(depth <= 0.0 || abs((depth * pt.size.z + pt.size.w) * clip.w - 1.0) > 0.05, depth > 0.0, sky)) {
		return;
	}
	// Not where it is laid this frame already.
	let now = laidNow();
	let place = remember(now, number);
	if (place.y == 0u || place.x == NONE) {
		return;
	}
	let kept = atomicAdd(&drawn[now].count, 1u);
	if (kept < rows()) {
		strokes[now * rows() + kept] = Stroke(was.at, was.plane, vec4f(was.colour.rgb, shown), was.lie);
		ids[(now * rows() + kept) * 2u] = number;
		atomicStore(&table[place.x + 2u], kept);
	}
}

@compute @workgroup_size(1)
fn settle() {
	let now = laidNow();
	atomicStore(&drawn[now].count, min(atomicLoad(&drawn[now].count), rows()));
}
`;

/** A stroke's corner from its middle, in halves of its quad: the whole cell of its mark. */
const WHOLE_QUAD = `	let k = vec2f(f32(corner & 1u), f32(corner >> 1u)) * 2.0 - 1.0;
	// It comes in a little smaller than it will be.
	let grown = mix(0.7, 1.0, colour.a);
`;
/**
 * The same, of the box its mark's paint lies in (MARKS): turned over where
 * the mark is, and a pixel and a half of the paint more each way, as far as
 * a smaller size of the brushes' texture spreads a mark's edge.
 */
const TIGHT_QUAD = `	// It comes in a little smaller than it will be.
	let grown = mix(0.7, 1.0, colour.a);
	var box = MARKS[min(u32(at.w), ${PAINTERLY_BRUSH_CELLS ** 2 - 1}u)];
	if (fract(fract(at.w) * 31.0) > 0.5) {
		box = vec4f(box.x, 1.0 - box.w, box.z, 1.0 - box.y);
	}
	let edge = vec2f(1.5) / max(lie.zw * 2.0 * grown * (pt.geom.z / pt.size.x), vec2f(1e-3));
	let k = mix(max(box.xy - edge, vec2f(0.0)), min(box.zw + edge, vec2f(1.0)), vec2f(f32(corner & 1u), f32(corner >> 1u))) * 2.0 - 1.0;
`;

/**
 * Step 4, the paint: the ground (fsGround, the geometry's colour), and
 * the strokes over it. `samples`: the paint's own, a stroke's edge its
 * share of them. `boxes`: each mark's own (painterlyMarkBoxes), for quads no
 * larger than the marks on them; without, each quad is its mark's whole cell.
 */
export function painterlyPaintWgsl(samples: number, boxes?: readonly number[][]): string {
	return /* wgsl */ `${PAINTERLY_COMMON}
@group(0) @binding(0) var<uniform> pt: Paint;
@group(0) @binding(1) var depthIn: texture_2d<f32>;
@group(0) @binding(2) var colourIn: texture_2d<f32>;
@group(0) @binding(3) var smoothed: sampler;
@group(0) @binding(4) var brushIn: texture_2d<f32>;

@vertex fn vsWhole(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
	return vec4f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1), 1.0, 1.0);
}

/** One over the distance along the view at a depth: 0 for the sky. */
fn nearnessOf(depth: f32) -> f32 {
	return select(depth * pt.size.z + pt.size.w, 0.0, depth <= 0.0);
}

@fragment fn fsGround(@builtin(position) at: vec4f) -> @location(0) vec4f {
	return vec4f(textureSampleLevel(colourIn, smoothed, at.xy / pt.geom.zw, 0.0).rgb, 1.0);
}

struct Laid {
	@builtin(position) position: vec4f,
	@location(0) uv: vec2f,
	@location(1) @interpolate(flat) colour: vec4f,
	// The mark's corner in the texture, and whether it is turned over.
	@location(2) @interpolate(flat) mark: vec3f,
	// One over the distance of the stroke's surface along the view, here.
	@location(3) near: f32,
}
${
	boxes
		? `
// Where each mark's paint lies in its cell: left, top, right and bottom.
const MARKS = array<vec4f, ${boxes.length}>(${boxes.map((box) => `vec4f(${box.map((v) => v.toFixed(5)).join(", ")})`).join(", ")});
`
		: ""
}
@vertex fn vsStroke(
	@builtin(vertex_index) corner: u32,
	@location(0) at: vec4f,
	@location(1) plane: vec4f,
	@location(2) colour: vec4f,
	@location(3) lie: vec4f,
) -> Laid {
	let sky = dot(plane.xyz, plane.xyz) < 0.25;
	let clip = pt.viewProj * vec4f(at.xyz, select(1.0, 0.0, sky));
${boxes ? TIGHT_QUAD : WHOLE_QUAD}	let across = vec2f(-lie.y, lie.x);
	let off = (lie.xy * k.x * lie.z + across * k.y * lie.w) * grown;
	let middle = clip.xy / clip.w;
	let ndc = middle + off / pt.size.xy * vec2f(2.0, -2.0);
	var near = 0.0;
	if (!sky) {
		near = 1.0 / clip.w;
		// The surface's plane where this corner's ray meets it.
		let h = pt.inv * vec4f(ndc, 0.5, 1.0);
		let ray = h.xyz / h.w - pt.eye.xyz;
		let slant = dot(plane.xyz, ray);
		let met = dot(plane.xyz, at.xyz - pt.eye.xyz) / select(slant, 1.0, abs(slant) < 1e-6);
		if (abs(slant) >= 1e-6 && met > 0.0) {
			let deep = (pt.viewProj * vec4f(pt.eye.xyz + ray * met, 1.0)).w;
			near = 1.0 / max(deep, 1e-6);
		}
	}
	let number = fract(at.w);
	let cell = floor(at.w);
	var out: Laid;
	out.position = vec4f(ndc, plane.w, 1.0);
	out.uv = k * 0.5 + 0.5;
	out.colour = colour;
	out.mark = vec3f(cell % ${PAINTERLY_BRUSH_CELLS}.0, floor(cell / ${PAINTERLY_BRUSH_CELLS}.0), select(0.0, 1.0, fract(number * 31.0) > 0.5));
	out.near = near;
	if (clip.w <= 1e-6) {
		out.position = vec4f(2.0, 2.0, 2.0, 1.0);
	}
	return out;
}

@fragment fn fsStroke(i: Laid) -> @location(0) vec4f {
	var uv = clamp(i.uv, vec2f(0.02), vec2f(0.98));
	uv.y = select(uv.y, 1.0 - uv.y, i.mark.z > 0.5);
	let brush = textureSample(brushIn, smoothed, (i.mark.xy + uv) / ${PAINTERLY_BRUSH_CELLS}.0).rg;
	let seen = nearnessOf(textureLoad(depthIn, min(vec2i(i.position.xy * (pt.geom.xy / pt.geom.zw)), vec2i(pt.geom.xy) - 1), 0).r);
	// On another surface than its own: nearer or farther than its plane here, or the sky.
	let other = select(seen <= 0.0 || abs(seen / max(i.near, 1e-9) - 1.0) > 0.05, seen > 0.0, i.near <= 0.0);
	// Laid where the mark covers at least this: more of it as the stroke comes in.
	var least = mix(0.97, 0.42, i.colour.a);
	if (other) {
		// It runs on only so far from its middle, by Overlap: raggedly, a
		// tuft with more paint further than one with less.
		let out = max(abs(i.uv.x - 0.5), abs(i.uv.y - 0.5)) * 2.0;
		if (out > pt.stroke.w * (1.0 + (brush.g - 0.5) * 0.8)) {
			least = 1.01;
		}
	}
	${
		samples > 1
			? /* wgsl */ `let soft = max(fwidth(brush.r) * 0.75, 0.02);
	let cover = smoothstep(least - soft, least + soft, brush.r);
	if (cover <= 0.01) {
		discard;
	}`
			: /* wgsl */ `let cover = 1.0;
	if (brush.r < least) {
		discard;
	}`
	}
	return vec4f(i.colour.rgb * (1.0 + (brush.g - 0.5) * 0.2), cover);
}
`;
}

/** Step 5: the paint laid over the frame, by Intensity. */
export const PAINTERLY_LAY_WGSL = /* wgsl */ `${PAINTERLY_COMMON}
@group(0) @binding(0) var<uniform> pt: Paint;
@group(0) @binding(1) var paintIn: texture_2d<f32>;
@group(0) @binding(2) var frameIn: texture_2d<f32>;
@group(0) @binding(3) var smoothed: sampler;

@vertex fn vsWhole(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
	return vec4f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1), 0.0, 1.0);
}

@fragment fn fsLay(@builtin(position) at: vec4f) -> @location(0) vec4f {
	let uv = at.xy / pt.size.xy;
	let paint = textureSampleLevel(paintIn, smoothed, uv, 0.0).rgb;
	let frame = textureSampleLevel(frameIn, smoothed, uv, 0.0).rgb;
	return vec4f(mix(frame, paint, pt.look.w), 1.0);
}
`;

const TARGET = "rgba8unorm" as const;
const ORDER = "depth16unorm" as const;
/** The geometry's colour's sizes: itself and four smaller. */
const COLOUR_LEVELS = 5;
/** GPUTextureUsage's RENDER_ATTACHMENT, TEXTURE_BINDING and COPY_SRC, the last for a test to read them back. */
const DRAWN_AND_READ = 0x10 | 0x04 | 0x01;
/** GPUShaderStage's VERTEX, FRAGMENT and COMPUTE. */
const VERTEX = 0x1;
const FRAGMENT = 0x2;
const COMPUTE = 0x4;

/**
 * The steps' targets for one size of frame and one set of caps: the
 * geometry (its colour with its smaller sizes, normal and depth), the
 * paint with its samples and the order strokes lie in, and the strokes
 * themselves.
 */
export interface PainterlyTargets {
	width: number;
	height: number;
	caps: PainterlyCaps;
	geomWidth: number;
	geomHeight: number;
	paintWidth: number;
	paintHeight: number;
	colour: GPUTexture;
	normal: GPUTexture;
	depth: GPUTexture;
	paint: GPUTexture;
	/** The paint's samples, where it has several a pixel. */
	paintMany: GPUTexture | null;
	order: GPUTexture;
	/** Two halves, this frame's and the last's, taking turns: see `laid`. */
	strokes: GPUBuffer;
	/** The strokes' draws, one a half: four vertices, and as many of them as the scatter laid. */
	drawn: GPUBuffer;
	/** A bit for each texel of the geometry, size of stroke and which of four the anchor's cell is: the anchors laid this frame. */
	claims: GPUBuffer;
	/** Each stroke's number and rank beside its row, in two halves as the strokes are. */
	ids: GPUBuffer;
	/** A number's row, in two halves, each `slots` places of four words. */
	table: GPUBuffer;
	slots: number;
	/** The half last laid, 0 or 1: the next frame lays the other, and reads this one. */
	laid: number;
}

export function painterlyTargets(
	device: GPUDevice,
	width: number,
	height: number,
	caps: PainterlyCaps,
): PainterlyTargets {
	const [geomWidth, geomHeight] = [Math.ceil(width / 2), Math.ceil(height / 2)];
	const scale = height > PAINTERLY_TALL ? caps.scale : 1;
	const paintWidth = Math.max(1, Math.round(width * scale));
	const paintHeight = Math.max(1, Math.round(height * scale));
	const make = (
		w: number,
		h: number,
		format: GPUTextureFormat,
		more: Partial<GPUTextureDescriptor> = {},
	) => device.createTexture({ size: [w, h], format, usage: DRAWN_AND_READ, ...more });
	// A table at most two thirds full, in a power of two.
	const slots = 2 ** Math.ceil(Math.log2(caps.strokes * 1.5));
	const drawn = device.createBuffer({
		size: 32,
		// INDIRECT, STORAGE, COPY_DST and COPY_SRC.
		usage: 0x100 | 0x80 | 0x08 | 0x04,
		mappedAtCreation: true,
	});
	new Uint32Array(drawn.getMappedRange()).set([4, 0, 0, 0, 4, 0, 0, 0]);
	drawn.unmap();
	return {
		width,
		height,
		caps,
		geomWidth,
		geomHeight,
		paintWidth,
		paintHeight,
		colour: make(geomWidth, geomHeight, TARGET, {
			mipLevelCount: Math.min(
				COLOUR_LEVELS,
				1 + Math.floor(Math.log2(Math.max(1, Math.min(geomWidth, geomHeight)))),
			),
		}),
		normal: make(geomWidth, geomHeight, TARGET),
		depth: make(geomWidth, geomHeight, "r32float"),
		paint: make(paintWidth, paintHeight, TARGET),
		paintMany:
			caps.samples > 1
				? device.createTexture({
						size: [paintWidth, paintHeight],
						format: TARGET,
						sampleCount: caps.samples,
						usage: 0x10,
					})
				: null,
		order: device.createTexture({
			size: [paintWidth, paintHeight],
			format: ORDER,
			sampleCount: caps.samples,
			usage: 0x10,
		}),
		strokes: device.createBuffer({
			size: 2 * caps.strokes * PAINTERLY_STROKE_FLOATS * 4,
			// VERTEX, STORAGE and COPY_SRC.
			usage: 0x20 | 0x80 | 0x04,
		}),
		drawn,
		claims: device.createBuffer({
			size: Math.ceil((geomWidth * geomHeight * PAINTERLY_LAYERS * 4) / 32) * 4,
			// STORAGE and COPY_DST.
			usage: 0x80 | 0x08,
		}),
		// STORAGE and COPY_DST.
		ids: device.createBuffer({ size: 2 * caps.strokes * 8, usage: 0x80 | 0x08 }),
		table: device.createBuffer({ size: 2 * slots * 16, usage: 0x80 | 0x08 }),
		slots,
		laid: 1,
	};
}

export function destroyPainterlyTargets(t: PainterlyTargets | null | undefined): void {
	if (!t) return;
	for (const texture of [t.colour, t.normal, t.depth, t.paint, t.paintMany, t.order])
		texture?.destroy();
	t.strokes.destroy();
	t.drawn.destroy();
	t.claims.destroy();
	t.ids.destroy();
	t.table.destroy();
}

/** Whether targets are a size's and a set of caps'. */
export function painterlyTargetsFit(
	t: PainterlyTargets | null | undefined,
	width: number,
	height: number,
	caps: PainterlyCaps,
): t is PainterlyTargets {
	return (
		!!t &&
		t.width === width &&
		t.height === height &&
		t.caps.strokes === caps.strokes &&
		t.caps.samples === caps.samples &&
		t.caps.scale === caps.scale
	);
}

/** A pass's GPU time asked for: what `PainterlyPasses` is given to have each pass timed. */
export type PainterlyStamp = (
	pass: "geometry" | "smaller" | "scatter" | "paint",
) => GPURenderPassTimestampWrites | undefined;

type Within = { samples: number; depth: GPUTextureFormat };

/** What `PainterlyPasses.build` makes away from the frame: see `reusable`. */
export interface PainterlyBuilt {
	geometry: GPURenderPipeline;
	smaller: GPURenderPipeline;
	/** One for each size of stroke. */
	scatter: GPUComputePipeline[];
	choose: GPUComputePipeline;
	carry: GPUComputePipeline;
	settle: GPUComputePipeline;
	ground: Map<number, GPURenderPipeline>;
	strokes: Map<number, GPURenderPipeline>;
	/** The strokes' on fitted quads, once asked for: see `tight`. */
	tight?: Map<number, GPURenderPipeline>;
	lay: GPURenderPipeline;
	layouts: PainterlyLayouts;
	brushes: Uint8Array[];
}

interface PainterlyLayouts {
	geometry: GPUBindGroupLayout;
	smaller: GPUBindGroupLayout;
	scatter: GPUBindGroupLayout;
	paint: GPUBindGroupLayout;
	lay: GPUBindGroupLayout;
}

function painterlyLayouts(device: GPUDevice, samples: number): PainterlyLayouts {
	const texture = (
		binding: number,
		visibility: number,
		sampleType: GPUTextureSampleType = "float",
	) => ({ binding, visibility, texture: { sampleType } });
	return {
		geometry: device.createBindGroupLayout({
			entries: [
				{ binding: 0, visibility: FRAGMENT, buffer: {} },
				{
					binding: 1,
					visibility: FRAGMENT,
					texture: { sampleType: "depth", multisampled: samples > 1 },
				},
				texture(2, FRAGMENT),
				{ binding: 3, visibility: FRAGMENT, sampler: {} },
				{
					binding: 4,
					visibility: FRAGMENT,
					texture: { sampleType: "depth", viewDimension: "2d-array" },
				},
				{ binding: 5, visibility: FRAGMENT, sampler: { type: "comparison" } },
				{ binding: 6, visibility: FRAGMENT, buffer: {} },
			],
		}),
		smaller: device.createBindGroupLayout({
			entries: [texture(0, FRAGMENT), { binding: 1, visibility: FRAGMENT, sampler: {} }],
		}),
		scatter: device.createBindGroupLayout({
			entries: [
				{ binding: 0, visibility: COMPUTE, buffer: {} },
				texture(1, COMPUTE, "unfilterable-float"),
				texture(2, COMPUTE),
				texture(3, COMPUTE),
				{ binding: 4, visibility: COMPUTE, sampler: {} },
				{ binding: 5, visibility: COMPUTE, buffer: { type: "storage" } },
				{ binding: 6, visibility: COMPUTE, buffer: { type: "storage" } },
				{ binding: 7, visibility: COMPUTE, buffer: { type: "storage" } },
				{ binding: 8, visibility: COMPUTE, buffer: { type: "storage" } },
				{ binding: 9, visibility: COMPUTE, buffer: { type: "storage" } },
			],
		}),
		paint: device.createBindGroupLayout({
			entries: [
				{ binding: 0, visibility: VERTEX | FRAGMENT, buffer: {} },
				texture(1, FRAGMENT, "unfilterable-float"),
				texture(2, FRAGMENT),
				{ binding: 3, visibility: FRAGMENT, sampler: {} },
				texture(4, FRAGMENT),
			],
		}),
		lay: device.createBindGroupLayout({
			entries: [
				{ binding: 0, visibility: FRAGMENT, buffer: {} },
				texture(1, FRAGMENT),
				texture(2, FRAGMENT),
				{ binding: 3, visibility: FRAGMENT, sampler: {} },
			],
		}),
	};
}

const STROKE_BUFFERS: GPUVertexBufferLayout[] = [
	{
		arrayStride: PAINTERLY_STROKE_FLOATS * 4,
		stepMode: "instance",
		attributes: [0, 1, 2, 3].map((k) => ({
			shaderLocation: k,
			offset: k * 16,
			format: "float32x4" as const,
		})),
	},
];

/** The paint's two pipelines as described, for a count of its samples. */
function paintDescribed(
	device: GPUDevice,
	layouts: PainterlyLayouts,
	samples: number,
	boxes?: readonly number[][],
) {
	const module = device.createShaderModule({ code: painterlyPaintWgsl(samples, boxes) });
	const layout = device.createPipelineLayout({ bindGroupLayouts: [layouts.paint] });
	const ground: GPURenderPipelineDescriptor = {
		layout,
		vertex: { module, entryPoint: "vsWhole" },
		fragment: { module, entryPoint: "fsGround", targets: [{ format: TARGET }] },
		depthStencil: { format: ORDER, depthWriteEnabled: false, depthCompare: "always" },
		multisample: { count: samples },
	};
	const strokes: GPURenderPipelineDescriptor = {
		layout,
		vertex: { module, entryPoint: "vsStroke", buffers: STROKE_BUFFERS },
		fragment: { module, entryPoint: "fsStroke", targets: [{ format: TARGET }] },
		primitive: { topology: "triangle-strip" },
		depthStencil: { format: ORDER, depthWriteEnabled: true, depthCompare: "less" },
		multisample: { count: samples, alphaToCoverageEnabled: samples > 1 },
	};
	return { ground, strokes };
}

function painterlyDescribed(
	device: GPUDevice,
	format: GPUTextureFormat,
	samples: number,
	within: Within | undefined,
) {
	const layouts = painterlyLayouts(device, samples);
	const of = (layout: GPUBindGroupLayout) =>
		device.createPipelineLayout({ bindGroupLayouts: [layout] });
	const geometryModule = device.createShaderModule({ code: painterlyGeometryWgsl(samples) });
	const smallerModule = device.createShaderModule({ code: PAINTERLY_SMALLER_WGSL });
	const scatterModule = device.createShaderModule({ code: PAINTERLY_SCATTER_WGSL });
	const layModule = device.createShaderModule({ code: PAINTERLY_LAY_WGSL });
	const geometry: GPURenderPipelineDescriptor = {
		layout: of(layouts.geometry),
		vertex: { module: geometryModule, entryPoint: "vsWhole" },
		fragment: {
			module: geometryModule,
			entryPoint: "fsGeometry",
			targets: [{ format: TARGET }, { format: TARGET }, { format: "r32float" }],
		},
	};
	const smaller: GPURenderPipelineDescriptor = {
		layout: of(layouts.smaller),
		vertex: { module: smallerModule, entryPoint: "vsWhole" },
		fragment: { module: smallerModule, entryPoint: "fsSmaller", targets: [{ format: TARGET }] },
	};
	const scatterLayout = of(layouts.scatter);
	const scatter = Array.from(
		{ length: PAINTERLY_LAYERS },
		(_, size): GPUComputePipelineDescriptor => ({
			layout: scatterLayout,
			compute: { module: scatterModule, entryPoint: "scatter", constants: { SIZE: size } },
		}),
	);
	const settle: GPUComputePipelineDescriptor = {
		layout: scatterLayout,
		compute: { module: scatterModule, entryPoint: "settle" },
	};
	const choose: GPUComputePipelineDescriptor = {
		layout: scatterLayout,
		compute: { module: scatterModule, entryPoint: "choose" },
	};
	const carry: GPUComputePipelineDescriptor = {
		layout: scatterLayout,
		compute: { module: scatterModule, entryPoint: "carry" },
	};
	const lay: GPURenderPipelineDescriptor = {
		layout: of(layouts.lay),
		vertex: { module: layModule, entryPoint: "vsWhole" },
		fragment: { module: layModule, entryPoint: "fsLay", targets: [{ format }] },
		...(within
			? {
					// Under the selection and the handles, in their pass.
					depthStencil: {
						format: within.depth,
						depthWriteEnabled: false,
						depthCompare: "always" as const,
					},
					multisample: { count: within.samples },
				}
			: {}),
	};
	return { layouts, geometry, smaller, scatter, choose, carry, settle, lay };
}

/** What the passes read of a frame: its colour, its depth, and the sun's maps where there are any. */
export interface PainterlyGiven {
	colour: GPUTextureView;
	depth: GPUTextureView;
	sun?: SketchbookSunMaps | null;
}

/**
 * The steps' pipelines, for one device, one output format and one count of
 * samples a pixel of the depth read. `within`: the paint is laid in a pass
 * of the caller's, begun with that many samples a pixel and that depth
 * attached. `PainterlyPasses.build` compiles everything and makes the
 * brushes away from the frame.
 */
export class PainterlyPasses {
	private readonly uniforms: GPUBuffer;
	private readonly smoothed: GPUSampler;
	private readonly brushes: GPUTexture;
	private readonly noSun: { maps: GPUTexture; block: GPUBuffer; compare: GPUSampler };
	private gone = false;
	/** The groups made for the targets and the frame last drawn: made again when either is another. */
	private groups: {
		targets: PainterlyTargets;
		given: PainterlyGiven;
		geometry: GPUBindGroup;
		smaller: GPUBindGroup[];
		scatter: GPUBindGroup;
		paint: GPUBindGroup;
		lay: GPUBindGroup;
	} | null = null;
	/** The paint's pipelines for a count of samples asked for and not yet built. */
	private readonly painting = new Map<number, Promise<void>>();
	/** Told when the paint's pipelines for another count of samples are built. */
	onMade?: () => void;

	static async build(
		device: GPUDevice,
		format: GPUTextureFormat,
		samples = 1,
		within?: Within,
		paintSamples = 4,
	): Promise<PainterlyPasses> {
		const d = painterlyDescribed(device, format, samples, within);
		const paint = paintDescribed(device, d.layouts, paintSamples);
		const [geometry, smaller, scatter, choose, carry, settle, lay, ground, strokes, brushes] =
			await Promise.all([
				device.createRenderPipelineAsync(d.geometry),
				device.createRenderPipelineAsync(d.smaller),
				Promise.all(d.scatter.map((one) => device.createComputePipelineAsync(one))),
				device.createComputePipelineAsync(d.choose),
				device.createComputePipelineAsync(d.carry),
				device.createComputePipelineAsync(d.settle),
				device.createRenderPipelineAsync(d.lay),
				device.createRenderPipelineAsync(paint.ground),
				device.createRenderPipelineAsync(paint.strokes),
				painterlyBrushes(),
			]);
		return new PainterlyPasses(device, {
			geometry,
			smaller,
			scatter,
			choose,
			carry,
			settle,
			lay,
			ground: new Map([[paintSamples, ground]]),
			strokes: new Map([[paintSamples, strokes]]),
			layouts: d.layouts,
			brushes,
		});
	}

	constructor(
		private readonly device: GPUDevice,
		private readonly built: PainterlyBuilt,
	) {
		this.uniforms = device.createBuffer({
			size: PAINTERLY_FLOATS * 4,
			// UNIFORM and COPY_DST.
			usage: 0x40 | 0x08,
		});
		this.smoothed = device.createSampler({
			magFilter: "linear",
			minFilter: "linear",
			mipmapFilter: "linear",
		});
		this.brushes = device.createTexture({
			size: [PAINTERLY_BRUSH_SIZE, PAINTERLY_BRUSH_SIZE],
			format: TARGET,
			mipLevelCount: PAINTERLY_BRUSH_LEVELS,
			// TEXTURE_BINDING and COPY_DST.
			usage: 0x04 | 0x02,
		});
		built.brushes.forEach((level, k) => {
			const side = PAINTERLY_BRUSH_SIZE >> k;
			device.queue.writeTexture(
				{ texture: this.brushes, mipLevel: k },
				level as Uint8Array<ArrayBuffer>,
				{ bytesPerRow: side * 4 },
				[side, side],
			);
		});
		this.noSun = {
			maps: device.createTexture({ size: [1, 1, 1], format: "depth16unorm", usage: 0x04 }),
			// UNIFORM: zeroes, which is the maps off.
			block: device.createBuffer({ size: SKETCHBOOK_SUN_BLOCK * 4, usage: 0x40 }),
			compare: device.createSampler({
				compare: "less-equal",
				magFilter: "linear",
				minFilter: "linear",
			}),
		};
	}

	/** What these passes were built with, for passes made again from it once these are destroyed. */
	reusable(): PainterlyBuilt {
		return this.built;
	}

	/** Whether the paint's pipelines for a count of samples are built; asked for, where not. */
	private paintReady(samples: number): boolean {
		if (this.built.strokes.has(samples)) return true;
		if (!this.painting.has(samples)) {
			const d = paintDescribed(this.device, this.built.layouts, samples);
			this.painting.set(
				samples,
				Promise.all([
					this.device.createRenderPipelineAsync(d.ground),
					this.device.createRenderPipelineAsync(d.strokes),
				]).then(
					([ground, strokes]) => {
						this.built.ground.set(samples, ground);
						this.built.strokes.set(samples, strokes);
						if (!this.gone) this.onMade?.();
					},
					() => undefined,
				),
			);
		}
		return false;
	}

	/** Everything asked for and still being built. */
	settled(): Promise<void> {
		return Promise.all([...this.painting.values(), ...this.tightening.values()]).then(
			() => undefined,
		);
	}

	/** Strokes drawn on quads fitted to their marks, once their pipeline is built: a test switch's. */
	tight = false;
	/** Whether the last frame's were. */
	drewTight = false;
	/** Their pipelines being built, by their count of samples. */
	private readonly tightening = new Map<number, Promise<void>>();

	/** The strokes' pipeline for a count of samples: on fitted quads where asked and built, else on whole ones. */
	private strokesFor(samples: number): GPURenderPipeline {
		const whole = this.built.strokes.get(samples) as GPURenderPipeline;
		if (!this.tight) return whole;
		this.built.tight ??= new Map();
		const { tight } = this.built;
		const fitted = tight.get(samples);
		if (fitted) {
			this.drewTight = true;
			return fitted;
		}
		if (!this.tightening.has(samples)) {
			const boxes = painterlyMarkBoxes(this.built.brushes[0]);
			const d = paintDescribed(this.device, this.built.layouts, samples, boxes);
			this.tightening.set(
				samples,
				this.device.createRenderPipelineAsync(d.strokes).then(
					(made) => {
						tight.set(samples, made);
						if (!this.gone) this.onMade?.();
					},
					() => undefined,
				),
			);
		}
		return whole;
	}

	private groupsFor(targets: PainterlyTargets, given: PainterlyGiven) {
		const was = this.groups;
		if (
			was &&
			was.targets === targets &&
			was.given.colour === given.colour &&
			was.given.depth === given.depth &&
			was.given.sun?.maps === given.sun?.maps
		)
			return was;
		const d = this.device;
		const l = this.built.layouts;
		const sun = given.sun ?? {
			maps: this.noSun.maps.createView({ dimension: "2d-array" }),
			block: this.noSun.block,
			compare: this.noSun.compare,
		};
		const levels = targets.colour.mipLevelCount;
		const level = (k: number) => targets.colour.createView({ baseMipLevel: k, mipLevelCount: 1 });
		const uniforms = { binding: 0, resource: { buffer: this.uniforms } };
		const smoothed = { binding: 3, resource: this.smoothed };
		this.groups = {
			targets,
			given,
			geometry: d.createBindGroup({
				layout: l.geometry,
				entries: [
					uniforms,
					{ binding: 1, resource: given.depth },
					{ binding: 2, resource: given.colour },
					smoothed,
					{ binding: 4, resource: sun.maps },
					{ binding: 5, resource: sun.compare },
					{ binding: 6, resource: { buffer: sun.block } },
				],
			}),
			smaller: Array.from({ length: levels - 1 }, (_, k) =>
				d.createBindGroup({
					layout: l.smaller,
					entries: [
						{ binding: 0, resource: level(k) },
						{ binding: 1, resource: this.smoothed },
					],
				}),
			),
			scatter: d.createBindGroup({
				layout: l.scatter,
				entries: [
					uniforms,
					{ binding: 1, resource: targets.depth.createView() },
					{ binding: 2, resource: targets.normal.createView() },
					{ binding: 3, resource: targets.colour.createView() },
					{ binding: 4, resource: this.smoothed },
					{ binding: 5, resource: { buffer: targets.strokes } },
					{ binding: 6, resource: { buffer: targets.drawn } },
					{ binding: 7, resource: { buffer: targets.claims } },
					{ binding: 8, resource: { buffer: targets.ids } },
					{ binding: 9, resource: { buffer: targets.table } },
				],
			}),
			paint: d.createBindGroup({
				layout: l.paint,
				entries: [
					uniforms,
					{ binding: 1, resource: targets.depth.createView() },
					{ binding: 2, resource: level(0) },
					smoothed,
					{ binding: 4, resource: this.brushes.createView() },
				],
			}),
			lay: d.createBindGroup({
				layout: l.lay,
				entries: [
					uniforms,
					{ binding: 1, resource: targets.paint.createView() },
					{ binding: 2, resource: given.colour },
					smoothed,
				],
			}),
		};
		return this.groups;
	}

	/**
	 * The steps before the paint is laid: the geometry, its smaller sizes,
	 * the scatter and the paint, into `targets`. Whether the paint was
	 * drawn: not while its pipelines for the targets' samples are built,
	 * when `lay` lays the frame as it was given.
	 */
	prepare(
		encoder: GPUCommandEncoder,
		given: PainterlyGiven,
		settings: PainterlySettings,
		frame: PainterlyFrame,
		targets: PainterlyTargets,
		stamp?: PainterlyStamp,
	): boolean {
		this.drewTight = false;
		const ready = this.paintReady(targets.caps.samples);
		const told = painterlyUniforms(settings, frame, targets.caps, targets, !!given.sun);
		// This frame's half, the other's strokes read: see `carry` in the scatter.
		const now = 1 - targets.laid;
		told[76] = now;
		told[77] = targets.slots;
		// Until the paint can be drawn the frame is laid as it is.
		if (!ready) told[55] = 0;
		this.device.queue.writeBuffer(this.uniforms, 0, told as Float32Array<ArrayBuffer>);
		const g = this.groupsFor(targets, given);
		this.laying = g.lay;
		if (!ready) return false;
		const b = this.built;
		const whole = (
			name: "geometry" | "smaller" | "paint",
			views: GPUTextureView[],
			pipeline: GPURenderPipeline,
			group: GPUBindGroup,
		) => {
			const pass = encoder.beginRenderPass({
				timestampWrites: stamp?.(name),
				colorAttachments: views.map((view) => ({ view, loadOp: "clear", storeOp: "store" })),
			});
			pass.setPipeline(pipeline);
			pass.setBindGroup(0, group);
			pass.draw(3);
			pass.end();
		};
		const level = (k: number) => targets.colour.createView({ baseMipLevel: k, mipLevelCount: 1 });
		whole(
			"geometry",
			[level(0), targets.normal.createView(), targets.depth.createView()],
			b.geometry,
			g.geometry,
		);
		for (const [k, group] of g.smaller.entries())
			whole("smaller", [level(k + 1)], b.smaller, group);

		// The strokes: counted from none, laid, and their count held to the rows there are.
		encoder.clearBuffer(targets.drawn, now * 16 + 4, 4);
		encoder.clearBuffer(targets.claims);
		encoder.clearBuffer(targets.table, now * targets.slots * 16, targets.slots * 16);
		const scatter = encoder.beginComputePass({ timestampWrites: stamp?.("scatter") });
		scatter.setBindGroup(0, g.scatter);
		// A run for each size laid: see SIZE.
		const sizes = painterlyLayers(settings, targets.caps);
		for (const pipeline of b.scatter.slice(0, sizes)) {
			scatter.setPipeline(pipeline);
			scatter.dispatchWorkgroups(
				Math.ceil(targets.geomWidth / 8),
				Math.ceil(targets.geomHeight / 8),
			);
		}
		for (const pipeline of [b.choose, b.carry]) {
			scatter.setPipeline(pipeline);
			scatter.dispatchWorkgroups(Math.ceil(targets.caps.strokes / 64));
		}
		scatter.setPipeline(b.settle);
		scatter.dispatchWorkgroups(1);
		scatter.end();

		const strokes = this.strokesFor(targets.caps.samples);
		const many = targets.paintMany;
		const paint = encoder.beginRenderPass({
			timestampWrites: stamp?.("paint"),
			colorAttachments: [
				many
					? {
							view: many.createView(),
							resolveTarget: targets.paint.createView(),
							loadOp: "clear",
							storeOp: "discard",
						}
					: { view: targets.paint.createView(), loadOp: "clear", storeOp: "store" },
			],
			depthStencilAttachment: {
				view: targets.order.createView(),
				depthClearValue: 1,
				depthLoadOp: "clear",
				depthStoreOp: "discard",
			},
		});
		paint.setBindGroup(0, g.paint);
		paint.setPipeline(b.ground.get(targets.caps.samples) as GPURenderPipeline);
		paint.draw(3);
		paint.setPipeline(strokes);
		paint.setVertexBuffer(
			0,
			targets.strokes,
			now * targets.caps.strokes * PAINTERLY_STROKE_FLOATS * 4,
		);
		paint.drawIndirect(targets.drawn, now * 16);
		paint.end();
		targets.laid = now;
		return true;
	}

	private laying: GPUBindGroup | null = null;

	/** The paint laid over the frame, in the caller's pass: after `prepare`. */
	lay(pass: GPURenderPassEncoder): void {
		if (!this.laying) return;
		pass.setPipeline(this.built.lay);
		pass.setBindGroup(0, this.laying);
		pass.draw(3);
	}

	destroy(): void {
		this.gone = true;
		this.uniforms.destroy();
		this.brushes.destroy();
		this.noSun.maps.destroy();
		this.noSun.block.destroy();
		this.groups = null;
		this.laying = null;
	}
}

/** How many strokes a frame laid, read back: a test's. */
export async function painterlyStrokes(
	device: GPUDevice,
	targets: PainterlyTargets,
): Promise<{ count: number; rows: Float32Array }> {
	const bytes = targets.caps.strokes * PAINTERLY_STROKE_FLOATS * 4;
	// MAP_READ and COPY_DST.
	const back = device.createBuffer({ size: bytes + 16, usage: 0x01 | 0x08 });
	const encoder = device.createCommandEncoder();
	encoder.copyBufferToBuffer(targets.drawn, targets.laid * 16, back, 0, 16);
	encoder.copyBufferToBuffer(targets.strokes, targets.laid * bytes, back, 16, bytes);
	device.queue.submit([encoder.finish()]);
	await back.mapAsync(0x01);
	const all = back.getMappedRange().slice(0);
	back.unmap();
	back.destroy();
	const count = new Uint32Array(all, 0, 4)[1];
	return { count, rows: new Float32Array(all, 16, count * PAINTERLY_STROKE_FLOATS) };
}
