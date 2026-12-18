/**
 * SketchbookEffect, a prototype: a finished frame and its depth redrawn as a
 * page from a sketchbook. Warm paper with a tooth, thin uneven washes that
 * pool darker at their borders, wavering ink lines on silhouettes and
 * creases, hatching that sits on the surfaces in shade, and the colour left
 * off toward the screen's edges, with distance, or away from a selection.
 *
 * Roswaal's own style, written from general, published non-photorealistic
 * rendering techniques: image-space edges from depth (Saito and Takahashi
 * 1990), tone-nested hatching (Praun et al. 2001) mapped in world space with
 * its scale stepped by distance (Bénard et al. 2009), and watercolour as
 * abstraction then pigment density (Bousseau et al. 2006). Its paper and its
 * strokes are made in the shaders here; nothing is a file.
 *
 * Nothing in the viewer draws this yet. It reads two textures any frame
 * already has (the finished colour and the place's depth, one sample a
 * pixel, reversed) and draws to a target it is given, so a test can run it
 * over a captured frame (tests/sketchbookmockup.test.ts) and a view could
 * run it after its composite. Three steps:
 *
 * - edges: the line strength and the surface's normal, both from depth alone,
 *   into a small target of its own, so the lines can be read back softened
 *   and offset, which is what makes them waver;
 * - wash: the frame at half size, blurred across then down within a surface,
 *   for the flat washes and for where a wash's border lies;
 * - page: everything else, in one pass over the output.
 */

/** What a SketchbookEffect would carry: each from 0 to 1 unless it says otherwise. */
export interface SketchbookSettings {
	/** A line's width in pixels of a view 1080 high; 0 draws none. */
	lineWidth: number;
	/** The ink, as red, green and blue from 0 to 1. */
	lineColor: number[];
	/** How much a line takes the darkened colour under it, not the ink's. */
	lineTint: number;
	/** How far lines waver from the edge they follow, and how often they lift off the paper. */
	lineWobble: number;
	/** How strongly a crease is drawn beside a silhouette's full line. */
	creases: number;
	/** How strongly a change of colour alone draws a line: between parts that lie in one plane. */
	colorEdges: number;
	/** Past this many studs, creases thin out, so a far crowd of parts is not a black mass. */
	lineReach: number;
	/** How strongly shade is hatched; 0 draws none. */
	hatching: number;
	/** The strokes' spacing in pixels of a view 1080 high, held at any distance. */
	hatchSpacing: number;
	/** How far a face turned from the sun is hatched whatever its paint: 0 hatches by tone alone. */
	hatchByLight: number;
	/** How far colour is flattened into washes; 0 skips the wash step and its two passes. */
	wash: number;
	/** The washes' colour, from -1 (grey) to 1, on top of the frame's own. */
	saturation: number;
	/** How far dark tones are thinned toward the paper, the hatching left to carry them. */
	lift: number;
	/** How far a wash's tones gather into a few steps. */
	bands: number;
	/** Granulation, uneven washes and wet edges together. */
	pigment: number;
	/** How much of the paper's tooth shows. */
	paperTexture: number;
	/** Bare paper, as red, green and blue from 0 to 1. */
	paperColor: number[];
	/** How far in from the screen's edges the page is left unpainted. */
	edgeFade: number;
	/** Past about this many studs the page is left as a sketch; 0 never. */
	distanceFade: number;
	/** The selection kept in colour: its middle, and how far from it the colour is whole. */
	selection: { at: number[]; radius: number } | null;
	/** The edges' target beside the output: 1 its size, 0.5 half, for softer lines at a quarter of the cost. */
	edgeScale: number;
}

export const SKETCHBOOK_DEFAULTS: SketchbookSettings = {
	lineWidth: 1.6,
	lineColor: [46 / 255, 38 / 255, 34 / 255],
	lineTint: 0.5,
	lineWobble: 0.4,
	creases: 0.7,
	colorEdges: 0.25,
	lineReach: 400,
	hatching: 0.6,
	hatchSpacing: 7,
	hatchByLight: 0.5,
	wash: 0.6,
	saturation: -0.15,
	lift: 0.6,
	bands: 0.3,
	pigment: 0.45,
	paperTexture: 0.5,
	paperColor: [244 / 255, 238 / 255, 226 / 255],
	edgeFade: 0.3,
	distanceFade: 0,
	selection: null,
	edgeScale: 1,
};

/**
 * The tablet's share: lines, paper and the edge fade over the frame's own
 * colour, with no wash passes and no hatching.
 */
export const SKETCHBOOK_LINES_ONLY: Partial<SketchbookSettings> = {
	hatching: 0,
	wash: 0,
	pigment: 0,
	bands: 0,
};

/** The frame a page is drawn from. */
export interface SketchbookFrame {
	/** The frame's view and projection as one matrix, columns first: depth reversed, 0 the far end. */
	viewProjection: ArrayLike<number>;
	eye: number[];
	/** Towards the sun. */
	sun: number[];
	/** The output's size in pixels, which is the colour's and the depth's too. */
	width: number;
	height: number;
}

/** The uniform block's length in floats: see `Sketch` in SKETCHBOOK_COMMON. */
export const SKETCHBOOK_FLOATS = 64;

/** A 4x4 matrix inverted, in doubles: the frame's own is kept in singles, too coarse to take lines from. */
function inverse(m: ArrayLike<number>): Float64Array | null {
	const a = Float64Array.from(m as ArrayLike<number>);
	const out = new Float64Array(16);
	const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = a;
	const b00 = a00 * a11 - a01 * a10;
	const b01 = a00 * a12 - a02 * a10;
	const b02 = a00 * a13 - a03 * a10;
	const b03 = a01 * a12 - a02 * a11;
	const b04 = a01 * a13 - a03 * a11;
	const b05 = a02 * a13 - a03 * a12;
	const b06 = a20 * a31 - a21 * a30;
	const b07 = a20 * a32 - a22 * a30;
	const b08 = a20 * a33 - a23 * a30;
	const b09 = a21 * a32 - a22 * a31;
	const b10 = a21 * a33 - a23 * a31;
	const b11 = a22 * a33 - a23 * a32;
	const det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
	if (!det) return null;
	const s = 1 / det;
	out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * s;
	out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * s;
	out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * s;
	out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * s;
	out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * s;
	out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * s;
	out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * s;
	out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * s;
	out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * s;
	out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * s;
	out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * s;
	out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * s;
	out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * s;
	out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * s;
	out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * s;
	out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * s;
	return out;
}

/** Where a point of the screen at a depth is in the place: x and y from -1 to 1, y up. */
function unproject(inv: Float64Array, x: number, y: number, depth: number): number[] {
	const at = [0, 1, 2, 3].map(
		(r) => inv[r] * x + inv[4 + r] * y + inv[8 + r] * depth + inv[12 + r],
	);
	return [at[0] / at[3], at[1] / at[3], at[2] / at[3]];
}

/**
 * What the shaders are told of a frame and its settings. Besides the settings
 * it carries what the lines need of the projection, worked out here once in
 * doubles: how a depth becomes one over the distance along the view (which a
 * flat surface holds in a straight line across the screen, however it leans,
 * so its second difference is zero on a floor seen edge-on), and the angle a
 * pixel covers, so a crease is the same crease at any size of view.
 */
export function sketchbookUniforms(
	settings: SketchbookSettings,
	frame: SketchbookFrame,
): Float32Array {
	const out = new Float32Array(SKETCHBOOK_FLOATS);
	const inv = inverse(frame.viewProjection);
	if (!inv) return out;
	out.set(inv, 0);
	const far = unproject(inv, 0, 0, 0.25);
	const near = unproject(inv, 0, 0, 0.75);
	const along = (p: number[]) => Math.hypot(...p.map((v, a) => v - frame.eye[a]));
	// One over the distance is a line in depth: through two depths of the middle ray.
	const slope = (1 / along(near) - 1 / along(far)) / 0.5;
	const base = 1 / along(far) - slope * 0.25;
	const up = unproject(inv, 0, 2 / frame.height, 0.75);
	const pixel = Math.hypot(...up.map((v, a) => v - near[a])) / along(near);
	// A view 1080 high is the one the widths and spacings are given for.
	const scale = frame.height / 1080;
	const s = settings;
	out.set([...frame.eye, pixel], 16);
	out.set([...frame.sun, s.hatchByLight], 20);
	out.set([frame.width, frame.height, slope, base], 24);
	out.set([...s.paperColor, s.paperTexture], 28);
	out.set([...s.lineColor, s.lineTint], 32);
	out.set([s.lineWidth, s.lineWobble, s.creases, s.colorEdges], 36);
	out.set([s.wash, s.saturation, s.pigment, s.lift], 40);
	out.set([s.hatching, s.hatchSpacing, s.bands, s.lineReach], 44);
	out.set([s.edgeFade, s.distanceFade, s.selection?.radius ?? 0, scale], 48);
	out.set([...(s.selection?.at ?? [0, 0, 0]), s.edgeScale], 52);
	return out;
}

/** Whether the wash step is drawn: its two passes are skipped where nothing reads them. */
export function sketchbookWashes(settings: SketchbookSettings): boolean {
	return settings.wash > 0 || settings.pigment > 0;
}

/** The uniform block, a triangle over the target, and the noise every step draws on. */
const SKETCHBOOK_COMMON = /* wgsl */ `
struct Sketch {
	inv: mat4x4f,
	// The eye, and the angle one pixel covers at the middle of the view.
	eye: vec4f,
	// Towards the sun, and how far a face turned from it is hatched.
	sun: vec4f,
	// The output's size, then a depth's slope and base to one over a distance.
	size: vec4f,
	// The paper's colour, and how much of its tooth shows.
	paper: vec4f,
	// The ink's colour, and how much a line takes the colour under it.
	ink: vec4f,
	// Line width, wobble, creases, colour edges.
	line: vec4f,
	// Wash, saturation, pigment, lift.
	wash: vec4f,
	// Hatching, its spacing, bands, the creases' reach.
	hatch: vec4f,
	// Edge fade, distance fade, the selection's radius, pixels to one of a view 1080 high.
	fade: vec4f,
	// The selection's middle, and the edges' target beside the output.
	chosen: vec4f,
}
@group(0) @binding(0) var<uniform> sk: Sketch;

@vertex fn vsSketch(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
	return vec4f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1), 0.0, 1.0);
}

fn hash1(p: vec2f) -> f32 {
	var q = fract(vec3f(p.xyx) * 0.1031);
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}

/** Smooth noise from 0 to 1, one feature a unit. */
fn valueNoise(p: vec2f) -> f32 {
	let i = floor(p);
	let f = fract(p);
	let u = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(hash1(i), hash1(i + vec2f(1.0, 0.0)), u.x),
		mix(hash1(i + vec2f(0.0, 1.0)), hash1(i + vec2f(1.0, 1.0)), u.x),
		u.y,
	);
}

fn cloud(p: vec2f) -> f32 {
	return valueNoise(p) * 0.5 + valueNoise(p * 2.03 + 17.1) * 0.3 + valueNoise(p * 4.01 + 5.3) * 0.2;
}

/** One over the distance along the view at a depth: 0 for the sky. */
fn nearness(depth: f32) -> f32 {
	return select(depth * sk.size.z + sk.size.w, 0.0, depth <= 0.0);
}

/** Where a pixel's middle at a depth is in the place. */
fn placeAt(pixel: vec2f, depth: f32) -> vec3f {
	let ndc = vec2f(pixel.x / sk.size.x * 2.0 - 1.0, 1.0 - pixel.y / sk.size.y * 2.0);
	let h = sk.inv * vec4f(ndc, depth, 1.0);
	return h.xyz / h.w;
}

fn luma(c: vec3f) -> f32 {
	return dot(c, vec3f(0.299, 0.587, 0.114));
}
`;

/**
 * The edges' target: red the line's strength, green and blue the surface's
 * normal folded onto a square, alpha 0 for the sky.
 *
 * A line is drawn where the second difference of nearness (one over the
 * distance along the view) is not zero. On a flat face it is zero however
 * the face leans, so a floor seen edge-on draws none. Taken beside the
 * nearness itself and the angle its taps span, what is left is how far the
 * surface's slope changes between them: about the same number for the same
 * crease at any distance and any size of view, small for a crease and large
 * for a silhouette, so one measure finds both and tells them apart.
 */
export const SKETCHBOOK_EDGES_WGSL = /* wgsl */ `${SKETCHBOOK_COMMON}
@group(0) @binding(1) var depthIn: texture_depth_2d;
@group(0) @binding(2) var colourIn: texture_2d<f32>;

fn depthAt(p: vec2i) -> f32 {
	let most = vec2i(textureDimensions(depthIn)) - 1;
	return textureLoad(depthIn, clamp(p, vec2i(0), most), 0);
}

fn tone(p: vec2i) -> f32 {
	let most = vec2i(textureDimensions(colourIn)) - 1;
	return luma(textureLoad(colourIn, clamp(p, vec2i(0), most), 0).rgb);
}

/** A direction folded onto a square (octahedral), each of its two numbers from 0 to 1. */
fn fold(n: vec3f) -> vec2f {
	let m = n / (abs(n.x) + abs(n.y) + abs(n.z));
	let low = (1.0 - abs(m.yx)) * select(vec2f(-1.0), vec2f(1.0), m.xy >= vec2f(0.0));
	return select(low, m.xy, m.z >= 0.0) * 0.5 + 0.5;
}

@fragment fn fsEdges(@builtin(position) at: vec4f) -> @location(0) vec4f {
	// The pixel of the frame under this one of the target, which may be half its size.
	let p = vec2i(at.xy / sk.chosen.w);
	let reach = max(1, i32(round(sk.line.x * sk.fade.w * 0.5)));
	let dc = depthAt(p);
	let dl = depthAt(p - vec2i(reach, 0));
	let dr = depthAt(p + vec2i(reach, 0));
	let du = depthAt(p - vec2i(0, reach));
	let dd = depthAt(p + vec2i(0, reach));
	let c = nearness(dc);
	let l = nearness(dl);
	let r = nearness(dr);
	let u = nearness(du);
	let d = nearness(dd);
	let most = max(max(max(l, r), max(u, d)), c);
	if (most <= 0.0) {
		return vec4f(0.0, 0.5, 0.5, 0.0);
	}
	let bend = (abs(l + r - 2.0 * c) + abs(u + d - 2.0 * c)) / most / (sk.eye.w * f32(reach));
	// A crease from where the slope changes by a third or so; a silhouette's
	// line whole. Far creases thin out, or a far street is a black mass.
	let far = clamp(sk.hatch.w * most, 0.0, 1.0);
	let crease = smoothstep(0.35, 1.1, bend) * sk.line.z * mix(0.25, 1.0, far);
	let outline = smoothstep(4.0, 14.0, bend) * mix(0.55, 1.0, far);
	// A change of colour with no change of shape: two parts in one plane, a
	// shadow's edge. Light, since a texture's pattern draws it too.
	let shade = abs(tone(p - vec2i(reach, 0)) - tone(p + vec2i(reach, 0)))
		+ abs(tone(p - vec2i(0, reach)) - tone(p + vec2i(0, reach)));
	let painted = smoothstep(0.1, 0.3, shade) * sk.line.w;
	// The normal: across the nearer neighbour each way, so a silhouette's
	// pixel takes its own surface's and not the gap's.
	let here = placeAt(vec2f(p) + 0.5, dc);
	let px = vec2f(p) + 0.5;
	let f = f32(reach);
	var across = placeAt(px + vec2f(f, 0.0), dr) - here;
	if (abs(l - c) < abs(r - c)) {
		across = here - placeAt(px - vec2f(f, 0.0), dl);
	}
	var down = placeAt(px + vec2f(0.0, f), dd) - here;
	if (abs(u - c) < abs(d - c)) {
		down = here - placeAt(px - vec2f(0.0, f), du);
	}
	var n = cross(across, down);
	n = n / max(length(n), 1e-20);
	if (dot(n, sk.eye.xyz - here) < 0.0) {
		n = -n;
	}
	let line = select(max(max(crease, outline), painted), 0.0, sk.line.x <= 0.0);
	return vec4f(line, fold(n), select(1.0, 0.0, dc <= 0.0));
}
`;

/**
 * The wash, one way: seven taps of a blur along `STEP`, each weighed by how
 * near its nearness is to the middle's, so a wash stays within its surface
 * and a tower's colour is not laid over the sky behind it. Across reads the
 * frame, two of its pixels to one; down reads what across drew.
 */
function washWgsl(across: boolean): string {
	return /* wgsl */ `${SKETCHBOOK_COMMON}
@group(0) @binding(1) var depthIn: texture_depth_2d;
@group(0) @binding(2) var colourIn: texture_2d<f32>;
@group(0) @binding(3) var filtered: sampler;

const STEP = vec2f(${across ? "1.0, 0.0" : "0.0, 1.0"});

fn nearAt(uv: vec2f) -> f32 {
	let size = vec2f(textureDimensions(depthIn));
	let p = clamp(vec2i(uv * size), vec2i(0), vec2i(size) - 1);
	return nearness(textureLoad(depthIn, p, 0));
}

/** A tap: its colour, weighed, and its weight. */
fn tap(uv: vec2f, offset: f32, weight: f32, middle: f32) -> vec4f {
	// A pixel and a half of the target apart, the sampler's blend between
	// them; wider on a bigger view, so a wash is as wide a share of the page.
	let to = uv + STEP * offset * 3.0 * max(sk.fade.w, 0.5) / sk.size.xy;
	let near = nearAt(to);
	let apart = abs(near - middle) / max(max(near, middle), 1e-9);
	let w = weight * (1.0 - smoothstep(0.02, 0.08, apart));
	return vec4f(textureSampleLevel(colourIn, filtered, to, 0.0).rgb * w, w);
}

@fragment fn fsWash(@builtin(position) at: vec4f) -> @location(0) vec4f {
	let uv = at.xy * 2.0 / sk.size.xy;
	let middle = nearAt(uv);
	var sum = tap(uv, 0.0, 0.2, middle);
	sum += tap(uv, -1.0, 0.18, middle);
	sum += tap(uv, 1.0, 0.18, middle);
	sum += tap(uv, -2.0, 0.13, middle);
	sum += tap(uv, 2.0, 0.13, middle);
	sum += tap(uv, -3.0, 0.09, middle);
	sum += tap(uv, 3.0, 0.09, middle);
	return vec4f(sum.rgb / max(sum.a, 1e-5), 1.0);
}
`;
}

export const SKETCHBOOK_WASH_ACROSS_WGSL = washWgsl(true);
export const SKETCHBOOK_WASH_DOWN_WGSL = washWgsl(false);

/**
 * The page. In order: the paper; the colour, flattened toward the wash and
 * thinned; pigment gathered by the paper's valleys, by slow unevenness and
 * at a wash's borders; hatching in shade; the lines over it; and how much of
 * all that is painted here at all.
 */
export const SKETCHBOOK_PAGE_WGSL = /* wgsl */ `${SKETCHBOOK_COMMON}
@group(0) @binding(1) var depthIn: texture_depth_2d;
@group(0) @binding(2) var colourIn: texture_2d<f32>;
@group(0) @binding(3) var filtered: sampler;
@group(0) @binding(4) var edgesIn: texture_2d<f32>;
@group(0) @binding(5) var washIn: texture_2d<f32>;

/** The paper's height from 0 to 1: a tooth of a few pixels, long fibres, and fine grain. */
fn paperHeight(p: vec2f) -> f32 {
	let q = p / sk.fade.w;
	let tooth = valueNoise(q * 0.42) * 0.55 + valueNoise(q * 0.9 + 31.7) * 0.3;
	let fibre = valueNoise(vec2f(q.x * 0.06 + valueNoise(q * 0.02) * 2.0, q.y * 0.55)) * 0.15;
	return clamp(tooth + fibre + (hash1(floor(q)) - 0.5) * 0.12, 0.0, 1.0);
}

fn unfold(e: vec2f) -> vec3f {
	let f = e * 2.0 - 1.0;
	var n = vec3f(f, 1.0 - abs(f.x) - abs(f.y));
	let t = max(-n.z, 0.0);
	n.x += select(t, -t, n.x >= 0.0);
	n.y += select(t, -t, n.y >= 0.0);
	return normalize(n);
}

fn turn(p: vec2f, angle: f32) -> vec2f {
	let c = cos(angle);
	let s = sin(angle);
	return vec2f(c * p.x - s * p.y, s * p.x + c * p.y);
}

/**
 * Pencil strokes along x, one to a unit of y, for a darkness from 0 to 1.
 * Each row has a place in the order they are drawn in, so a darker tone has
 * every stroke of a lighter one and more: tones nest, and a stroke comes in
 * or goes out alone as the tone changes. \`grain\` is how many rows a pixel
 * covers: past about a third the strokes are too fine to draw, and their
 * mean tone is drawn instead.
 */
fn strokes(q: vec2f, dark: f32, grain: f32) -> f32 {
	let y = q.y + (valueNoise(q * vec2f(0.11, 0.6)) - 0.5) * 0.9;
	let row = floor(y);
	let order = hash1(vec2f(row, 7.0));
	let drawn = smoothstep(order * 0.8, order * 0.8 + 0.15, dark);
	// Where the pencil lifts: more of the stroke left in a darker tone.
	let lifts = valueNoise(vec2f(q.x * 0.09 + order * 41.0, row * 3.7));
	let kept = smoothstep(0.3, 0.5, lifts + dark * 0.45);
	let width = mix(0.13, 0.3, dark);
	let soft = clamp(grain * 0.6, 0.02, 0.5);
	let stroke = 1.0 - smoothstep(width - soft, width + soft, abs(fract(y) - 0.5));
	let mean = dark * 0.5;
	return mix(drawn * kept * stroke, mean, smoothstep(0.2, 0.4, grain));
}

@fragment fn fsPage(@builtin(position) at: vec4f) -> @location(0) vec4f {
	let p = at.xy;
	let uv = p / sk.size.xy;
	let unit = sk.fade.w;
	let height = paperHeight(p);
	let tooth = (height - 0.5) * sk.paper.w;
	let slow = cloud(p / unit * 0.006);
	let slower = cloud(p / unit * 0.0023 + 9.1);

	// The surface here.
	let pixel = vec2i(p);
	let depth = textureLoad(depthIn, pixel, 0);
	let sky = depth <= 0.0;
	let here = placeAt(p, depth);
	let away = select(distance(here, sk.eye.xyz), 1e9, sky);
	let edge = textureLoad(edgesIn, vec2i(p * sk.chosen.w), 0);
	let normal = unfold(edge.yz);

	// How much is painted here: less toward the screen's edges (the border
	// broken as a loaded brush leaves it, and dry over the paper's peaks),
	// less with distance, less away from the selection.
	let outward = abs(uv * 2.0 - 1.0);
	let inward = 1.0 - pow(pow(outward.x, 4.0) + pow(outward.y, 4.0), 0.25);
	let band = max(sk.fade.x * 0.6, 1e-4);
	let ragged = inward + (cloud(turn(p / unit, 0.5) * vec2f(0.004, 0.011)) - 0.5) * band * 1.3
		+ (slow - 0.5) * band * 0.5;
	// A wash ends at a hard edge, not a gradient: narrow, and dry at its rim.
	let brushed = ragged + tooth * band * 0.35;
	var paint = select(1.0, smoothstep(band * 0.6, band * 0.72, brushed), sk.fade.x > 0.0);
	var drawnTo = select(1.0, smoothstep(band * 0.05, band * 0.5, ragged), sk.fade.x > 0.0);
	if (sk.fade.y > 0.0) {
		let reach = away * (1.0 + (slow - 0.5) * 0.5);
		paint *= 1.0 - smoothstep(sk.fade.y * 0.85, sk.fade.y * 1.1, reach + tooth * sk.fade.y * 0.1);
	}
	if (sk.fade.z > 0.0) {
		let off = distance(here, sk.chosen.xyz) * (1.0 + (slow - 0.5) * 0.6);
		// Let down with water away from it, not cut off: the selection has no edge of its own.
		let around = off + tooth * sk.fade.z * 0.3;
		paint *= select(1.0 - smoothstep(sk.fade.z, sk.fade.z * 1.7, around), 0.0, sky);
	}

	// The colour: the frame's, flattened toward the wash. The wash is read a
	// little off its place, the other way from the lines, so colour stops
	// short of a line here and runs over it there.
	let warp = vec2f(valueNoise(p / unit * 0.035), valueNoise(p / unit * 0.035 + 71.3)) - 0.5;
	let stray = warp * sk.line.y * 5.0 * unit;
	let frame = textureLoad(colourIn, pixel, 0).rgb;
	let washUv = uv - stray * 0.6 / sk.size.xy;
	let washed = textureSampleLevel(washIn, filtered, washUv, 0.0).rgb;
	var colour = mix(frame, washed, sk.wash.x);
	let lit = luma(washed);
	// A wash's border: where the blurred frame changes across a few pixels.
	let span = 3.0 * unit / sk.size.xy;
	let border = abs(luma(textureSampleLevel(washIn, filtered, washUv + vec2f(span.x, 0.0), 0.0).rgb)
			- luma(textureSampleLevel(washIn, filtered, washUv - vec2f(span.x, 0.0), 0.0).rgb))
		+ abs(luma(textureSampleLevel(washIn, filtered, washUv + vec2f(0.0, span.y), 0.0).rgb)
			- luma(textureSampleLevel(washIn, filtered, washUv - vec2f(0.0, span.y), 0.0).rgb));

	// Tones gathered into a few steps, softly.
	let tone = max(luma(colour), 1e-4);
	let steps = 5.0;
	let stepped = (floor(tone * steps) + smoothstep(0.35, 0.65, fract(tone * steps))) / steps;
	colour *= mix(1.0, stepped / tone, sk.hatch.z);
	// Thinned: dark tones most, as paint let down with water (its hue kept,
	// the hatching left to say how dark it was), then every tone a little
	// toward white, which is the paper showing through.
	let thinned = mix(tone, 0.42 + 0.58 * tone, sk.wash.w);
	colour = min(colour * (thinned / tone), vec3f(1.0));
	colour = mix(colour, vec3f(1.0), 0.1 * sk.wash.w);
	colour = clamp(mix(vec3f(luma(colour)), colour, 1.0 + sk.wash.y), vec3f(0.0), vec3f(1.0));

	// Pigment: a density about 1, more in the paper's valleys (most in dark
	// tones), uneven across the page, and gathered at a wash's border and at
	// the edge of what is painted.
	let rim = smoothstep(0.0, 0.5, paint) * (1.0 - smoothstep(0.5, 1.0, paint));
	let density = 1.0 + sk.wash.z * (
		(0.5 - height) * (0.5 + (1.0 - tone)) * 0.9
		+ (slower - 0.5) * 1.5 + (slow - 0.5) * 0.7
		+ smoothstep(0.015, 0.12, border) * 0.9
		+ rim * 0.5
	);
	colour = clamp(colour * (1.0 - (1.0 - colour) * (density - 1.0)), vec3f(0.0), vec3f(1.0));

	let paper = sk.paper.rgb * (1.0 + tooth * 0.14) * (0.985 + (slower - 0.5) * 0.03);
	var page = mix(paper, paper * colour, paint);

	// Hatching: by how dark the frame is here, and by a face turned from the
	// sun whatever its paint. Mapped on the place, on the plane the surface
	// faces, each way of facing with its own direction of stroke; the strokes
	// twice as far apart with each doubling of distance, one set fading into
	// the next, so they are about as far apart on the page anywhere.
	if (sk.hatch.x > 0.0 && !sky) {
		let facing = dot(normal, sk.sun.xyz);
		let shade = max(
			1.0 - smoothstep(0.08, 0.36, lit),
			sk.sun.w * (1.0 - smoothstep(-0.25, 0.2, facing)) * 0.75,
		);
		let dark = clamp(shade * (0.4 + sk.hatch.x), 0.0, 1.0);
		let axes = abs(normal);
		var plane = turn(here.xz, 0.35);
		if (axes.x > axes.y && axes.x > axes.z) {
			plane = turn(here.zy, 0.9);
		} else if (axes.z > axes.y) {
			plane = turn(here.xy, -0.8);
		}
		let wanted = sk.hatch.y * unit * away * sk.eye.w;
		let octave = log2(max(wanted, 1e-6));
		let spacing = exp2(floor(octave));
		let blend = fract(octave);
		let q = plane / spacing;
		// How many rows a pixel covers: more on a surface seen edge-on. Worked
		// out, not asked of the GPU, whose answer breaks at every silhouette.
		let leaning = max(dot(normal, normalize(sk.eye.xyz - here)), 0.25);
		let grain = exp2(blend) / (sk.hatch.y * unit) / leaning;
		let crossed = turn(q, 1.25) + 13.0;
		let over = clamp(dark * 2.0 - 1.0, 0.0, 1.0);
		let fine = max(strokes(q, dark, grain), strokes(crossed, over, grain));
		let coarse = max(
			strokes(q * 0.5, dark, grain * 0.5),
			strokes(crossed * 0.5 + 5.0, over, grain * 0.5),
		);
		let hatch = mix(fine, coarse, blend) * sk.hatch.x;
		// A pencil skips the paper's valleys.
		let held = hatch * (1.0 - smoothstep(0.35, 0.75, (1.0 - height) * sk.paper.w * 1.6));
		let lead = mix(sk.ink.rgb, page * 0.45, 0.4);
		page = mix(page, lead, clamp(held * 0.7 * mix(0.3, 1.0, paint) * drawnTo, 0.0, 1.0));
	}

	// The lines: read softened, and off their place by a slow noise so they
	// waver as a hand does. Lighter where a second noise lifts the pen, and
	// where the paper is rough.
	let lineAt = (p + stray) / sk.size.xy;
	let spread = 0.5 / sk.size.xy;
	let strength = (
		textureSampleLevel(edgesIn, filtered, lineAt + vec2f(spread.x, spread.y), 0.0).r
		+ textureSampleLevel(edgesIn, filtered, lineAt + vec2f(-spread.x, spread.y), 0.0).r
		+ textureSampleLevel(edgesIn, filtered, lineAt + vec2f(spread.x, -spread.y), 0.0).r
		+ textureSampleLevel(edgesIn, filtered, lineAt + vec2f(-spread.x, -spread.y), 0.0).r
	) * 0.25;
	let lifted = valueNoise(p / unit * 0.05 + 3.3) * 0.6 + valueNoise(p / unit * 0.21) * 0.4;
	let pressure = strength * (1.0 - sk.line.y * 0.9 * smoothstep(0.45, 0.8, lifted));
	let ink = smoothstep(0.08, 0.55, pressure - (1.0 - height) * sk.paper.w * 0.22);
	// The ink takes the colour it lies on, darkened, so a thin post keeps its
	// brown between its two lines.
	let lineColour = mix(sk.ink.rgb, colour * colour * 0.45, sk.ink.a);
	page = mix(page, lineColour, ink * 0.92 * mix(0.6, 1.0, paint) * mix(0.0, 1.0, drawnTo));
	return vec4f(page, 1.0);
}
`;

/** A pass's GPU time asked for: what `SketchbookPasses.draw` is given to have each pass timed. */
export type SketchbookStamp = (
	pass: "edges" | "washAcross" | "washDown" | "page",
) => GPURenderPassTimestampWrites | undefined;

const TARGET = "rgba8unorm" as const;
/** GPUTextureUsage's RENDER_ATTACHMENT and TEXTURE_BINDING: the constants are not there before a GPU is. */
const DRAWN_AND_READ = 0x10 | 0x04;

/** The three steps' pipelines and their targets, for one device and one output format. */
export class SketchbookPasses {
	private readonly uniforms: GPUBuffer;
	private readonly sampler: GPUSampler;
	private readonly edges: GPURenderPipeline;
	private readonly washAcross: GPURenderPipeline;
	private readonly washDown: GPURenderPipeline;
	private readonly page: GPURenderPipeline;
	private targets: {
		key: string;
		edges: GPUTexture;
		across: GPUTexture;
		down: GPUTexture;
	} | null = null;

	constructor(
		private readonly device: GPUDevice,
		format: GPUTextureFormat,
	) {
		this.uniforms = device.createBuffer({
			size: SKETCHBOOK_FLOATS * 4,
			// UNIFORM and COPY_DST.
			usage: 0x40 | 0x08,
		});
		this.sampler = device.createSampler({ magFilter: "linear", minFilter: "linear" });
		const pipeline = (code: string, entry: string, to: GPUTextureFormat) => {
			const module = device.createShaderModule({ code });
			return device.createRenderPipeline({
				layout: "auto",
				vertex: { module, entryPoint: "vsSketch" },
				fragment: { module, entryPoint: entry, targets: [{ format: to }] },
			});
		};
		this.edges = pipeline(SKETCHBOOK_EDGES_WGSL, "fsEdges", TARGET);
		this.washAcross = pipeline(SKETCHBOOK_WASH_ACROSS_WGSL, "fsWash", TARGET);
		this.washDown = pipeline(SKETCHBOOK_WASH_DOWN_WGSL, "fsWash", TARGET);
		this.page = pipeline(SKETCHBOOK_PAGE_WGSL, "fsPage", format);
	}

	private sized(width: number, height: number, edgeScale: number) {
		const key = `${width}x${height}@${edgeScale}`;
		if (this.targets?.key === key) return this.targets;
		this.destroyTargets();
		const make = (w: number, h: number) =>
			this.device.createTexture({
				size: [Math.max(1, w), Math.max(1, h)],
				format: TARGET,
				usage: DRAWN_AND_READ,
			});
		const half = [Math.ceil(width / 2), Math.ceil(height / 2)];
		this.targets = {
			key,
			edges: make(Math.ceil(width * edgeScale), Math.ceil(height * edgeScale)),
			across: make(half[0], half[1]),
			down: make(half[0], half[1]),
		};
		return this.targets;
	}

	/**
	 * A page drawn into `target` from a frame's colour and depth, both the
	 * output's size and one sample a pixel. `uniforms` is `sketchbookUniforms`'
	 * answer for the same settings and frame.
	 */
	draw(
		encoder: GPUCommandEncoder,
		from: { colour: GPUTextureView; depth: GPUTextureView },
		target: GPUTextureView,
		settings: SketchbookSettings,
		frame: SketchbookFrame,
		stamp?: SketchbookStamp,
	): void {
		const d = this.device;
		const t = this.sized(frame.width, frame.height, settings.edgeScale);
		d.queue.writeBuffer(
			this.uniforms,
			0,
			sketchbookUniforms(settings, frame) as Float32Array<ArrayBuffer>,
		);
		const pass = (
			name: Parameters<SketchbookStamp>[0],
			pipeline: GPURenderPipeline,
			to: GPUTextureView,
			entries: GPUBindGroupEntry[],
		) => {
			const drawn = encoder.beginRenderPass({
				colorAttachments: [{ view: to, loadOp: "clear", storeOp: "store" }],
				timestampWrites: stamp?.(name),
			});
			drawn.setPipeline(pipeline);
			drawn.setBindGroup(
				0,
				d.createBindGroup({
					layout: pipeline.getBindGroupLayout(0),
					entries: [{ binding: 0, resource: { buffer: this.uniforms } }, ...entries],
				}),
			);
			drawn.draw(3);
			drawn.end();
		};
		const depth = { binding: 1, resource: from.depth };
		const filtered = { binding: 3, resource: this.sampler };
		pass("edges", this.edges, t.edges.createView(), [depth, { binding: 2, resource: from.colour }]);
		const washes = sketchbookWashes(settings);
		if (washes) {
			pass("washAcross", this.washAcross, t.across.createView(), [
				depth,
				{ binding: 2, resource: from.colour },
				filtered,
			]);
			pass("washDown", this.washDown, t.down.createView(), [
				depth,
				{ binding: 2, resource: t.across.createView() },
				filtered,
			]);
		}
		pass("page", this.page, target, [
			depth,
			{ binding: 2, resource: from.colour },
			filtered,
			{ binding: 4, resource: t.edges.createView() },
			// With no wash drawn the frame stands in: every wash it reads is the frame's own colour.
			{ binding: 5, resource: washes ? t.down.createView() : from.colour },
		]);
	}

	private destroyTargets(): void {
		this.targets?.edges.destroy();
		this.targets?.across.destroy();
		this.targets?.down.destroy();
		this.targets = null;
	}

	destroy(): void {
		this.destroyTargets();
		this.uniforms.destroy();
	}
}
