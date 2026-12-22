/**
 * Oil paint for a SketchbookEffect's page (ShadingStyle Oil): the frame laid
 * again in visible brushstrokes, thick enough to catch the place's light.
 *
 * Written from published painterly rendering. A stroke's colour is picked up
 * once, where its middle lies in the picture (Haeberli 1990); strokes run
 * along what is painted, across the tone's gradient, and otherwise a way of
 * their own (Litwinowicz 1997); broad ones where little happens and smaller
 * ones at edges and detail (Hertzmann 1998); they are stuck to the surfaces
 * they paint, so they go with the place and not the screen (Meier 1996),
 * their size stepped with distance and one set taking over from the next
 * (Bénard et al. 2009); and the paint is a relief, lit (Hertzmann 2002).
 *
 * No stroke is worked out for a pixel. A tile of overlapping strokes is made
 * once, as a paper is: for each texel which stroke is on top there, as the
 * way to its middle and a number of its own, and the paint's height. A pixel
 * reads the tile where it lies on its surface, learns whose stroke it is in,
 * and reads the picture once, at that stroke's middle.
 *
 * The tile's strokes all lie one way. Four turns of it stand for every
 * direction, and what a surface asks for is nearly always between two of
 * them: strokes of the one are laid over the other's, more of them the nearer
 * it is, each whole and by its own number, so a direction that changes along
 * a surface changes a stroke at a time. Sizes are chosen the same way, and so
 * are the two planes a curved surface lies between. So nothing fades into
 * anything, and as the camera moves a stroke is uncovered from its thickest
 * paint out, one here and one there.
 *
 * Four reads of the tile (two where the way asked for is no more than a
 * tenth of the way past one of its turns), or twice that where a surface
 * turns from one plane to the next, four of the wash for the gradient, and for the stroke found one
 * of its relief, one of the depth and one of the colour.
 */

/** One of the tile's sides, in texels. */
export const SKETCHBOOK_STROKES_SIZE = 1024;
/** sketchbook.ts's SKETCHBOOK_KEPT_SLOT, said here so that module may take from this one. */
export const OIL_KEPT_SLOT = 31;
/** How many strokes' breadths the tile is across: what a StrokeSize is told by. */
const BREADTHS = 23;
/** A stroke's usual breadth and length, in texels. */
const BREADTH = SKETCHBOOK_STROKES_SIZE / BREADTHS;
const LENGTH = 152;
/** Rows of strokes in the tile and how many to a row: each lies half over the next either way. */
const ROWS = 40;
const IN_A_ROW = 11;
/** The coat beneath them, broad and even, so no texel is bare: its rows, and how many to a row. */
const UNDER_ROWS = 32;
const UNDER_IN_A_ROW = 8;
/** The relief's sizes: each half the one before. */
const RELIEF_LEVELS = 6;
/** What the relief's slope is multiplied by to fill a byte. */
const SLOPE = 5;

/** The tile: whose stroke each texel is, and its relief with its smaller sizes. */
export interface SketchbookStrokeTile {
	/**
	 * Red and green the way to the stroke's middle along the tile's two axes,
	 * a texel a step about 128; blue the stroke's own number; alpha the
	 * paint's height. Read as it is, never between two texels.
	 */
	whose: Uint8Array;
	/** Red and green the height's slope along the two axes, SLOPE times over about a half; blue the bristles' streaks; alpha the height. */
	relief: Uint8Array[];
}

/** A whole-number point's value from 0 to 1, the same for the same point and seed. */
function value(x: number, y: number, seed: number): number {
	let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1442695041);
	h = Math.imul(h ^ (h >>> 13), 1274126177);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth noise from 0 to 1, one feature a unit. */
function noise(x: number, y: number, seed: number): number {
	const [xi, yi] = [Math.floor(x), Math.floor(y)];
	const [fx, fy] = [x - xi, y - yi];
	const [ux, uy] = [fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)];
	const top = value(xi, yi, seed) * (1 - ux) + value(xi + 1, yi, seed) * ux;
	const low = value(xi, yi + 1, seed) * (1 - ux) + value(xi + 1, yi + 1, seed) * ux;
	return top * (1 - uy) + low * uy;
}

const smooth = (a: number, b: number, v: number) => {
	const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
	return t * t * (3 - 2 * t);
};

const UNDER = UNDER_ROWS * UNDER_IN_A_ROW;

/** What the tile is laid on while it is made. */
interface Laying {
	whose: Uint8Array;
	height: Float32Array;
	streak: Float32Array;
}

/**
 * One stroke of the tile laid over what is there: a brush pressed down at
 * its left, drawn right and lifted. Its sides are nearly straight and its
 * ends broken, each bristle beginning and leaving off on its own; toward its
 * end the brush runs dry and the paint beneath shows between the bristles.
 * The paint is thickest where it was set down and along the two sides, where
 * the brush pushed it, and is furrowed by the bristles between.
 */
function layStroke(to: Laying, k: number): void {
	const n = SKETCHBOOK_STROKES_SIZE;
	const [rows, inARow, seed] = k < UNDER ? [UNDER_ROWS, UNDER_IN_A_ROW, 0] : [ROWS, IN_A_ROW, 500];
	const under = k < UNDER ? 0 : 1;
	// Every stroke in turn, the order shuffled: a step prime to their count.
	const place = (k * 177 + 11) % (rows * inARow);
	const which = place + seed;
	const row = Math.floor(place / inARow);
	const v = (s: number) => value(which, s, 71);
	const cx = (((place % inARow) + (row % 2) * 0.5 + (v(0) - 0.5) * 0.8 * under) * n) / inARow;
	const cy = ((row + (v(1) - 0.5) * 1.4 * under) * n) / rows;
	const half = under ? (LENGTH / 2) * (0.74 + 0.6 * v(2)) : 112;
	const wide = under ? (BREADTH / 2) * (0.72 + 0.56 * v(3)) : 26;
	const angle = (v(4) - 0.5) * 0.36 * under;
	const bend = (v(5) - 0.5) * 0.22 * under;
	const load = 0.5 + 0.5 * v(6);
	const id = Math.round(v(7) * 255);
	const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
	const reachX = Math.ceil(half * cos + (wide + half * 0.2) * Math.abs(sin)) + 2;
	const reachY = Math.ceil(wide + half * 0.12 + half * Math.abs(sin)) + 2;
	for (let dy = -reachY; dy <= reachY; dy++)
		for (let dx = -reachX; dx <= reachX; dx++) {
			const u = (dx * cos + dy * sin) / half;
			if (u < -1 || u > 1) continue;
			const across = (dy * cos - dx * sin) / wide - bend * (u * u - 0.35) * 2;
			const side = Math.abs(across);
			if (side > 1) continue;
			const bristle = noise(across * 6.5 + 40, 3.1, which);
			const fine = noise(across * 11 + 40, u * 2.6 + 9, which + 7);
			const begins = -1 + 0.13 * bristle + 0.1 * smooth(0.55, 1, side);
			const ends = 1 - 0.3 * noise(across * 9 + 11, 5.7, which) - 0.12 * smooth(0.5, 1, side);
			if (u < begins || u > ends) continue;
			if (side > 0.94 - 0.1 * noise(u * 5 + 20, Math.sign(across), which + 3)) continue;
			// Dry toward the end, a stroke with little paint sooner.
			if (under && fine * 0.75 + bristle * 0.35 < (u - 0.15 - load * 0.35) * 0.95) continue;
			const x = (((Math.round(cx) + dx) % n) + n) % n;
			const y = (((Math.round(cy) + dy) % n) + n) % n;
			const at = y * n + x;
			const body =
				0.52 +
				(fine - 0.5) * 0.24 +
				(bristle - 0.5) * 0.2 +
				0.3 * smooth(0.55, 0.86, side) +
				0.26 * smooth(-0.55, -0.86, u) -
				0.22 * smooth(0.1, 0.9, u);
			const rim = 1 - 0.55 * Math.max(smooth(0.86, 0.96, side), smooth(0.05, 0, u - begins));
			to.height[at] = Math.min(1, Math.max(0, body * load * rim + to.height[at] * 0.14));
			to.streak[at] = fine * 0.65 + bristle * 0.35;
			to.whose.set([128 - dx, 128 - dy, id], at * 4);
		}
}

/** The relief from the heights: its slopes, its streaks, and each smaller size the mean of four of the one before. */
async function reliefOf(laying: Laying, rest: () => Promise<void>): Promise<Uint8Array[]> {
	const n = SKETCHBOOK_STROKES_SIZE;
	const top = new Uint8Array(n * n * 4);
	const { height, streak } = laying;
	const byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
	for (let y = 0; y < n; y++) {
		if (y % 128 === 127) await rest();
		const above = ((y + n - 1) % n) * n;
		const below = ((y + 1) % n) * n;
		for (let x = 0; x < n; x++) {
			const at = y * n + x;
			const right = y * n + ((x + 1) % n);
			const left = y * n + ((x + n - 1) % n);
			top.set(
				[
					byte(0.5 + (height[right] - height[left]) * 0.5 * SLOPE),
					byte(0.5 + (height[below + x] - height[above + x]) * 0.5 * SLOPE),
					byte(streak[at]),
					byte(height[at]),
				],
				at * 4,
			);
		}
	}
	const levels = [top];
	for (let size = n; levels.length < RELIEF_LEVELS; size >>= 1) {
		const from = levels[levels.length - 1];
		const half = size >> 1;
		const out = new Uint8Array(half * half * 4);
		for (let y = 0; y < half; y++)
			for (let x = 0; x < half; x++)
				for (let c = 0; c < 4; c++) {
					const at = (y * 2 * size + x * 2) * 4 + c;
					out[(y * half + x) * 4 + c] =
						(from[at] + from[at + 4] + from[at + size * 4] + from[at + size * 4 + 4] + 2) >> 2;
				}
		levels.push(out);
		await rest();
	}
	return levels;
}

/** The tile, some strokes at a time with the page's other work let in between; `atOnce` for a test. */
export async function sketchbookStrokeTile(atOnce = false): Promise<SketchbookStrokeTile> {
	const n = SKETCHBOOK_STROKES_SIZE;
	const laying: Laying = {
		whose: new Uint8Array(n * n * 4),
		height: new Float32Array(n * n),
		streak: new Float32Array(n * n),
	};
	const rest = () =>
		atOnce ? Promise.resolve() : new Promise<void>((done) => setTimeout(done, 0));
	for (let k = 0; k < UNDER + ROWS * IN_A_ROW; k++) {
		layStroke(laying, k);
		if (k % 12 === 11) await rest();
	}
	for (let at = 0; at < n * n; at++) laying.whose[at * 4 + 3] = Math.round(laying.height[at] * 255);
	await rest();
	return { whose: laying.whose, relief: await reliefOf(laying, rest) };
}

/** The tile as the page reads it. */
export const OIL_BINDINGS = /* wgsl */ `
@group(0) @binding(19) var strokeWhose: texture_2d<f32>;
@group(0) @binding(20) var strokeRelief: texture_2d<f32>;

const STROKES_SIZE = ${SKETCHBOOK_STROKES_SIZE}.0;

// A stroke found: its own number, its paint's height here, the way to its
// middle in the plane's measure, and where in the tile, which turn of it and
// how large a tile it was read from; and where the texel is from its
// middle, in texels along and across it.
struct Stroke {
	own: f32,
	height: f32,
	middle: vec2f,
	at: vec2f,
	turned: i32,
	tile: f32,
	inStroke: vec2f,
}

// A plane as a turn of the tile has it. The four turns are an eighth of a
// circle apart; the two between are the square root of two finer, so all four
// repeat with whole numbers of the plane, as the sky's needs to.
fn turnTo(p: vec2f, k: i32) -> vec2f {
	if (k == 0) { return p; }
	if (k == 1) { return vec2f(p.x + p.y, p.y - p.x); }
	if (k == 2) { return vec2f(p.y, -p.x); }
	return vec2f(p.y - p.x, -p.x - p.y);
}

/** Back again: a way along the tile's axes, in the plane. */
fn turnBack(o: vec2f, k: i32) -> vec2f {
	if (k == 0) { return o; }
	if (k == 1) { return vec2f(o.x - o.y, o.x + o.y) * 0.5; }
	if (k == 2) { return vec2f(-o.y, o.x); }
	return vec2f(-o.x - o.y, o.x - o.y) * 0.5;
}

fn strokeOf(p: vec2f, k: i32, tile: f32) -> Stroke {
	let at = fract(turnTo(p, k) / tile + vec2f(0.37, 0.61) * f32(k));
	let d = textureLoad(strokeWhose, vec2i(at * STROKES_SIZE) % vec2i(i32(STROKES_SIZE)), 0);
	let way = (d.xy * 255.0 - 128.0) / STROKES_SIZE * tile;
	return Stroke(d.z, d.w, turnBack(way, k), at, k, tile, 128.0 - d.xy * 255.0);
}

// Whether a bristle brush leaves this texel of a stroke bare, by StrokeTaper
// (\`taper\`, over 0): the brush's footprint laid over the tile's stroke,
// after the reference's flat bristle strokes. Round where it was pressed
// down, at the stroke's left, tapering to a point at its tail, and the tail
// broken dry between the bristles, more toward its end; each stroke a
// little narrower or wider by its own number. Where it is bare the next
// size's stroke, beneath, shows thinly, so this reads nothing more.
fn bareOfBrush(s: Stroke, taper: f32) -> bool {
	let along = s.inStroke.x / 80.0;
	let wide = mix(40.0, 15.0 * (0.75 + 0.55 * fract(s.own * 37.13)), taper);
	let head = sqrt(max(1.0 - along * along * 1.2, 0.0));
	let tail = 1.0 - smoothstep(0.05, 1.1, along);
	let reach = wide * mix(1.0, select(tail, head, along < 0.0), taper);
	let bristle = hash1(vec2f(floor((s.inStroke.y + 40.0) / 7.0), s.own * 255.0 + 3.0));
	let dry = along > 0.25 && bristle < (along - 0.25) * 1.1 * taper;
	return abs(s.inStroke.y) > reach || dry;
}

// Whether a stroke is laid over another set's, that set being less wanted by
// \`share\`: by its own number, and where it is only coming in, its thickest paint first.
fn laidOver(s: Stroke, share: f32, seed: f32) -> bool {
	let order = fract(s.own * 61.7 + seed);
	return order * 0.94 + (1.0 - s.height) * 0.06 < share;
}

// The stroke on top at a point of a plane: of the two turns nearest a
// direction (\`along\`, the cosine and sine of twice its angle), and of the two
// sizes either side of the one wanted (\`tile\`, the tile's in the plane's measure).
fn strokeOn(p: vec2f, along: vec2f, tile: f32, taper: f32) -> Stroke {
	let round = fract(atan2(along.y, along.x) / 6.2831853) * 4.0;
	let k = i32(round) % 4;
	let next = (k + 1) % 4;
	let share = smoothstep(0.1, 0.9, fract(round));
	let octave = log2(max(tile, 1e-6));
	let size = exp2(floor(octave));
	// The next turn's strokes are laid over by none of them at a share of 0
	// (see laidOver), so where the direction is that near this turn they are not read.
	var on = strokeOf(p, k, size);
	var broad = strokeOf(p, k, size * 2.0);
	if (share > 0.0) {
		let other = strokeOf(p, next, size);
		if (laidOver(other, share, 0.0)) {
			on = other;
		}
		let crossing = strokeOf(p, next, size * 2.0);
		if (laidOver(crossing, share, 0.0)) {
			broad = crossing;
		}
	}
	let larger = fract(octave);
	if (laidOver(broad, larger, 0.31)) {
		on = broad;
	}
	if (taper > 0.0 && bareOfBrush(on, taper)) {
		// The stroke beneath, thinly: what the brush missed shows the ground
		// between, as a dry brush leaves it.
		on = broad;
		on.height *= 1.0 - 0.65 * taper;
	}
	return on;
}
`;

/** Breadths in the tile, for the shader: how large a tile a StrokeSize asks for. */
const TILE_OF_BREADTH = BREADTHS;

/**
 * What the page makes of it: where the pixel lies on its plane, which way
 * and how broadly it is painted there, the stroke on top, its colour and its
 * light. `oil` is the page's word for this style and `oilNow` its settings:
 * StrokeSize, StrokeFlow, Impasto. After, `picked` is the stroke's colour,
 * `ridge` what the relief multiplies it by, `gloss` what the light leaves on
 * it, and `thick` the paint's height.
 */
export const OIL_PAINT = /* wgsl */ `
struct OilPaint { picked: vec3f, ridge: f32, gloss: f32, thick: f32, middle: vec3f }

// A point's plane by an axis it is seen along: 0 x, 1 y, 2 z.
fn oilPlane(v: vec3f, axis: i32) -> vec2f {
	if (axis == 0) { return v.zy; }
	if (axis == 1) { return v.xz; }
	return v.xy;
}

// A way in such a plane, on the surface: slid along the axis it was seen along.
fn oilOnSurface(d: vec2f, axis: i32, normal: vec3f) -> vec3f {
	if (axis == 0) {
		return vec3f(-(normal.z * d.x + normal.y * d.y) / (select(-1.0, 1.0, normal.x >= 0.0) * max(abs(normal.x), 0.3)), d.y, d.x);
	}
	if (axis == 1) {
		return vec3f(d.x, -(normal.x * d.x + normal.z * d.y) / (select(-1.0, 1.0, normal.y >= 0.0) * max(abs(normal.y), 0.3)), d.y);
	}
	return vec3f(d.x, d.y, -(normal.x * d.x + normal.y * d.y) / (select(-1.0, 1.0, normal.z >= 0.0) * max(abs(normal.z), 0.3)));
}

// The sky's plane: round the horizon and up from it, as a mariner's chart has
// the sea (Mercator), so a stroke is its own shape anywhere, lies level, and
// the plane meets itself behind: 64 of it round.
const SKY_ROUND = 64.0 / 6.2831853;
fn oilSkyPlane(d: vec3f) -> vec2f {
	return vec2f(atan2(d.z, d.x), atanh(clamp(d.y, -0.999, 0.999))) * SKY_ROUND;
}
fn oilSkyWay(p: vec2f) -> vec3f {
	let up = tanh(p.y / SKY_ROUND);
	return vec3f(vec2f(cos(p.x / SKY_ROUND), sin(p.x / SKY_ROUND)) * sqrt(max(1.0 - up * up, 0.0)), up).xzy;
}

fn washLuma(uv: vec2f) -> f32 {
	return luma(textureSampleLevel(washIn, filtered, uv, 0.0).rgb);
}

fn doubled(angle: f32) -> vec2f {
	return vec2f(cos(2.0 * angle), sin(2.0 * angle));
}

// Which way a stroke lies on a surface seen along \`axis\`, as \`doubled\` has
// it: level, wandering, or with StrokeAlong Slope (\`fallen\`) down the
// surface as rain runs, upright on a wall. Only the normal says which way
// that is, so a stroke lies the same way whatever the camera does.
fn oilWall(normal: vec3f, axis: i32, wander: f32, fallen: bool) -> vec2f {
	if (!fallen) {
		return doubled(wander * 0.55);
	}
	let down = oilPlane(vec3f(0.0, 1.0, 0.0) - normal * normal.y, axis);
	return doubled(atan2(down.y, down.x) + wander * 0.3);
}

// The painter's light, after "Dragon Valley" by Mattydou and Opus 5.6, whose
// shading laid cool blue-violet shade, warm cream light, a warmer band where
// one turns to the other, and shade deepened where it is darkest. Here it is
// a grade of the place's own lit colour, \`c\`, and not a light of its own:
// \`sun\` is how much of the sun reaches the stroke's middle (sunReaches),
// and \`turned\` how the surface faces it, so a stroke is wholly in light
// or in shade as a painter's is, and the place's own light, fitted to
// Studio's, says where each lies. A tint's brightness says nothing: shade
// and light turn the colour's own hue toward theirs (\`hueOf\`), and the
// band is a glaze over it, its strongest part whole (\`glazeOf\`), so a grey
// tint changes nothing. The sky only takes the colour's richness.
fn glazeOf(tint: vec3f) -> vec3f {
	return tint / max(max(tint.r, max(tint.g, tint.b)), 0.02);
}
fn paintersLight(c: vec3f, sky: bool, turned: f32, sun: f32) -> vec3f {
	let tone = max(luma(c), 1e-4);
	let bandHue = glazeOf(sk.paintBand.rgb);
	var out = c;
	if (!sky) {
		// The light by how the surface is turned, wrapped a little past the
		// edge, two thirds of it soon and the rest by the time it faces the
		// sun, as the reference's is; then by what stands between.
		let wrapped = clamp((turned + 0.12) / 1.12, 0.0, 1.0);
		var l = (smoothstep(0.0, 0.3, wrapped) * 0.66 + smoothstep(0.35, 0.85, wrapped) * 0.34) * sun;
		if (sk.light.y < 0.5) {
			// No sun maps: the darkest tones taken for shade.
			l *= smoothstep(0.05, 0.3, tone);
		}
		// Shade: the colour's own hue turned toward ShadowTint's at its own
		// value, so cream, grass and rock in shade read as blue-violet, teal
		// and slate. The darkest few percent, where occlusion and cast shadow
		// are deepest, turned nearly all the way and darker: ShadowTint's deep
		// ultramarine is kept for them.
		let own = c / tone;
		let deep = smoothstep(0.22, 0.04, tone);
		let shaded = tone * mix(own, hueOf(sk.painted.rgb), mix(0.62, 0.9, deep)) * (1.0 - 0.3 * deep);
		// Light: its value lifted, and a pale surface turned toward LightTint as
		// it nears white, so it reads a near-white cream; a strong colour, as
		// grass, keeps its own. The place's own light still says how bright.
		let strong = smoothstep(0.15, 0.5, (max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b))) / max(max(c.r, max(c.g, c.b)), 1e-4));
		let lifted = 1.0 - pow(1.0 - min(tone, 1.0), mix(1.3, 1.0, strong));
		let creamed = (0.15 + 0.5 * smoothstep(0.55, 0.95, lifted)) * (1.0 - strong);
		let lit = lifted * mix(own, hueOf(sk.paintLit.rgb), creamed);
		let band = l * (1.0 - l) * 4.0;
		out = mix(shaded, lit, l) * mix(vec3f(1.0), bandHue, band * 0.6);
	}
	// And a little richer, the sky too, its lights spread toward white as the
	// reference's are; the darks left, or they would close into one blue.
	out = clamp(mix(vec3f(luma(out)), out, 1.25), vec3f(0.0), vec3f(1.0));
	out = mix(out, out * out * (3.0 - 2.0 * out), 0.35 * smoothstep(0.3, 0.6, luma(out)));
	return clamp(mix(c, out, sk.painted.w), vec3f(0.0), vec3f(1.0));
}

// A tint as a hue at a luminance of 1: what a colour's own hue is turned toward.
fn hueOf(tint: vec3f) -> vec3f {
	return tint / max(luma(tint), 0.02);
}

// The haze the painter's light lays far off, for AerialPerspective in place
// of the paper: ShadowTint's hue, pale, as the reference's distance is a
// soft blue.
fn paintersHaze() -> vec3f {
	return mix(glazeOf(sk.painted.rgb), vec3f(1.0), 0.55) * 0.92;
}

fn oilPaint(p: vec2f, sky: bool, here: vec3f, normal: vec3f, away: f32, look: vec4f, washed: vec3f) -> OilPaint {
	let unit = sk.fade.w;
	// A stroke's breadth in pixels, never so fine that it is speckle.
	let breadth = max(look.x * unit, 4.0);
	let ray = normalize(placeAt(p, 0.5) - sk.eye.xyz);

	// The tone's gradient, over about a stroke: what strokes run across.
	let span = max(breadth * 0.45, 2.0) / sk.size.xy;
	let uv = p / sk.size.xy;
	let tones = vec4f(
		washLuma(uv + vec2f(span.x, 0.0)),
		washLuma(uv - vec2f(span.x, 0.0)),
		washLuma(uv + vec2f(0.0, span.y)),
		washLuma(uv - vec2f(0.0, span.y)),
	);
	let slope = vec2f(tones.x - tones.y, tones.z - tones.w);
	let steep = length(slope);
	let busy = smoothstep(0.03, 0.22, steep);

	// The plane: the sky's, or the one the surface most nearly faces, up and
	// then x first by a little so a flat face does not lie between two.
	let a = abs(normal);
	var axis = 2;
	if (a.y >= a.x - 0.06 && a.y >= a.z - 0.06) {
		axis = 1;
	} else if (a.x >= a.z - 0.03) {
		axis = 0;
	}
	var plane = oilPlane(here, axis);
	// Pixels to the plane's one, square on.
	var scale = 1.0 / max(away * sk.eye.w, 1e-9);
	let leaning = max(abs(dot(normal, ray)), 0.12);
	if (sky) {
		plane = oilSkyPlane(ray);
		scale = sqrt(max(1.0 - ray.y * ray.y, 1e-4)) / (sk.eye.w * SKY_ROUND);
	}

	// Which way. All one way across the place, or by StrokeFlow the form's:
	// round what stands and along a slope, level in the sky, wandering a
	// little; and along whatever edge or shadow is near.
	let wander = (twoNoises(plane * 0.031 + 5.0).x - 0.5) * 1.5;
	let fallen = sk.paintLit.w > 0.5;
	var form = doubled(0.4 + wander);
	if (sky) {
		form = doubled(wander * 0.35);
	} else if (axis == 1) {
		let level = vec2f(-normal.z, normal.x);
		let sloped = smoothstep(0.04, 0.22, length(level));
		// Down the slope with StrokeAlong Slope: a quarter turn from level.
		let way = select(atan2(level.y, level.x), atan2(level.x, -level.y), fallen);
		form = mix(form, doubled(way + wander * 0.3), sloped);
	} else {
		form = oilWall(normal, axis, wander, fallen);
	}
	var along = mix(doubled(0.7), form, look.y);
	if (steep > 1e-4) {
		// Along the edge on the page, and that way on the plane.
		let to = p + vec2f(-slope.y, slope.x) / steep * 2.0;
		let ray2 = normalize(placeAt(to, 0.5) - sk.eye.xyz);
		var way = vec2f(0.0);
		if (sky) {
			way = oilSkyPlane(ray2) - plane;
		} else {
			let met = dot(here - sk.eye.xyz, normal) / min(dot(ray2, normal), -0.02);
			way = oilPlane(sk.eye.xyz + ray2 * met - here, axis);
		}
		along = mix(along, doubled(atan2(way.y, way.x)), smoothstep(0.02, 0.12, steep) * look.y);
	}

	// How broad: StrokeSize where little happens, under half that at an edge;
	// broader in the sky, and on a surface seen edge-on, or its strokes would be
	// slivers.
	let wanted = breadth * exp2(-1.1 * busy) * select(pow(leaning, -0.55), 1.4, sky) * ${TILE_OF_BREADTH}.0;
	let taper = sk.paintBand.w;
	var on = strokeOn(plane, along, wanted / scale, taper);
	if (!sky) {
		// Between two planes on a curved surface, strokes of the second among the first's.
		var second = 2;
		if (axis == 2) {
			second = select(0, 1, a.y > a.x);
		} else if (axis == 1) {
			second = select(2, 0, a.x > a.z);
		} else {
			second = select(2, 1, a.y > a.z);
		}
		let near = smoothstep(0.55, 1.0, a[second] / max(a[axis], 1e-4)) * 0.5;
		if (near > 0.01) {
			let acrossWay = select(select(form, doubled(wander * 0.55), second != 1), oilWall(normal, second, wander, true), fallen);
			let across = strokeOn(oilPlane(here, second), acrossWay, wanted / scale, taper);
			if (laidOver(across, near, 0.57)) {
				on = across;
				axis = second;
			}
		}
	}

	// The colour, once: the wash where the stroke's middle is on the page, if
	// the same surface is what the page shows there; else the wash here.
	var clip = vec4f(0.0);
	if (sky) {
		clip = sk.viewProj * vec4f(oilSkyWay(plane + on.middle), 0.0);
	} else {
		clip = sk.viewProj * vec4f(here + oilOnSurface(on.middle, axis, normal), 1.0);
	}
	let to = vec2f(clip.x, -clip.y) / max(clip.w, 1e-6) * 0.5 + 0.5;
	let middlePixel = clamp(vec2i(to * sk.size.xy), vec2i(0), vec2i(sk.size.xy) - 1);
	let middleDepth = textureLoad(depthKept, middlePixel, 0).r;
	let there = nearness(middleDepth);
	let seen = clip.w > 1e-6 && all(to >= vec2f(0.0)) && all(to <= vec2f(1.0))
		&& select(abs(there * clip.w - 1.0) < 0.05, there <= 0.0, sky);
	var picked = washed;
	// Where the colour was picked up: the surface the page shows at the
	// stroke's middle, or here; what the painter's light asks the sun of.
	var middle = here;
	if (seen) {
		picked = textureSampleLevel(washIn, filtered, to, 0.0).rgb;
		if (!sky) {
			middle = placeAt(vec2f(middlePixel) + 0.5, middleDepth);
		}
	}
	// No two loads of a brush are mixed alike.
	let mixed = vec3f(fract(on.own * 17.3), fract(on.own * 41.9), fract(on.own * 73.1)) - 0.5;
	picked *= 1.0 + mixed.x * 0.2 + mixed * 0.055;

	// The relief, in the size of it a pixel covers; lost where that is nearly a stroke.
	let texels = STROKES_SIZE / max(on.tile * scale, 1.0);
	let r = textureSampleLevel(strokeRelief, tiled, on.at, max(log2(texels) + 1.0, 0.0));
	let shown = 1.0 - smoothstep(4.0, 14.0, texels);
	picked *= 1.0 + (r.z - 0.5) * 0.24 * shown;
	// Its slope on the surface, against the sun where that falls here and the sky's light where not.
	let tilt = turnBack((r.xy - 128.0 / 255.0) * ${(2 / SLOPE).toFixed(4)} * 8.0, on.turned) * select(1.0, 1.4142, on.turned % 2 == 1);
	var facing = normal;
	var rise = vec3f(0.0);
	if (sky) {
		facing = -ray;
		let east = normalize(vec3f(-ray.z, 0.0, ray.x));
		rise = east * tilt.x + normalize(vec3f(0.0, 1.0, 0.0) - ray * ray.y) * tilt.y;
	} else {
		rise = oilOnSurface(tilt, axis, normal);
	}
	let sun = normalize(sk.sun.xyz);
	let side = normalize(cross(vec3f(0.0, 1.0, 0.0), ray) * -0.6 + vec3f(0.0, 1.0, 0.0) - ray * 0.4);
	let light = normalize(mix(side, sun, select(smoothstep(-0.05, 0.3, dot(normal, sun)), 0.0, sky)));
	let strength = look.z * shown * select(1.0, 0.65, sky);
	let ridge = 1.0 + clamp(-dot(rise, light) * 1.2, -0.6, 0.6) * strength;
	let shining = normalize(light - ray);
	let gloss = pow(max(dot(normalize(facing - rise * 1.4), shining), 0.0), 26.0) * 0.3 * strength * on.height;
	return OilPaint(picked, ridge, gloss, mix(0.5, on.height, shown), middle);
}
`;

/** What the page's own text is given for it, each beside the line it follows: see `oilPageWgsl`. */
const OIL_IN_PAGE: readonly [string, string][] = [
	// The far laid into the painter's haze, and not the paper; the sky not at all.
	[
		"page = mix(page, paper, air * 0.75);",
		"page = mix(page, select(paper, paintersHaze(), byPainter), air * select(0.75, 0.0, byPainter && sky));",
	],
	// The sun's share, looked up once beside the colour (see paintersLight).
	[
		"smoothstep(-0.05, 0.3, turned) * sunReaches(here, normal, turned, away)",
		"smoothstep(-0.05, 0.3, turned) * sunHere",
	],
	[
		"	let screentone = sk.style.y > 6.5;",
		"	let screentone = sk.style.y > 6.5 && sk.style.y < 7.5;\n	let oil = sk.style.y > 7.5;",
	],
	["let covers = coat || gouache || pastel;", "let covers = coat || gouache || pastel || oil;"],
	[
		"	var colour = mix(frame, washed, flatten);",
		`	var colour = mix(frame, washed, flatten);
	var laidOil = OilPaint(washed, 1.0, 0.0, 1.0, here);
	if (oil) {
		laidOil = oilPaint(p, sky, here, normal, away, oilNow, washed);
		// The lighter the hand, the more of the picture is left between the strokes' own colours.
		colour = mix(frame, laidOil.picked, min(sk.wash.x * 1.7, 1.0));
	}
	// How much of the sun reaches here, for the painter's light and for
	// hatching by light: one lookup, at the stroke's middle for the light.
	let turnedHere = dot(normal, normalize(sk.sun.xyz));
	let byPainter = oil && sk.painted.w > 0.0;
	var sunHere = 1.0;
	if ((byPainter && !sky) || (sk.light.x > 0.5 && sk.hatch.x > 0.0 && i32(sk.style.x + 0.5) != HATCH_NONE && !sky)) {
		let sunAt = select(here, laidOil.middle, byPainter);
		sunHere = sunReaches(sunAt, normal, turnedHere, select(away, distance(sunAt, sk.eye.xyz), byPainter));
	}
	if (byPainter) {
		colour = paintersLight(colour, sky, turnedHere, sunHere);
	}`,
	],
	[
		"	// Thinned: dark tones most,",
		`	// Oil is not let down, nor its tones gathered: they are what the brush picked up.
	if (oil) {
		gathered = 0.0;
	}
	// Thinned: dark tones most,`,
	],
	[
		"	let thinned = mix(tone, 0.42 + 0.58 * tone, thin);",
		"	if (oil) {\n		thin = 0.0;\n	}\n	let thinned = mix(tone, 0.42 + 0.58 * tone, thin);",
	],
	[
		"	// A paper that drinks colour leaves it greyer.",
		"	if (oil) {\n		chroma = sk.wash.y + 0.32;\n	}\n	// A paper that drinks colour leaves it greyer.",
	],
	[
		"coat || pencil || gouache || marker || pastel)",
		"coat || pencil || gouache || marker || pastel || oil)",
	],
	[
		"	if (pastel) {\n		// Chalk catches",
		`	if (oil) {
		// Paint that hides the ground where it is thick, and lies on the tops of
		// the weave where the brush ran dry; the light on its ridges over it.
		let ground = paper * mix(vec3f(1.0), colour, 0.8);
		let held = smoothstep(-0.1, 0.24, laidOil.thick + (height - 0.5) * 0.3 * sk.paper.w);
		// A ridge in the light goes toward white and one in shade darker, so a
		// bright sky's ridges are not all one white.
		let up = max(laidOil.ridge - 1.0, 0.0);
		let lit = mix(colour * (1.0 + up * 0.45), vec3f(1.0), up * 0.28) * min(laidOil.ridge, 1.0) * (1.0 + tooth * 0.12 * (1.0 - laidOil.thick));
		page = mix(paper, mix(ground, lit, held) + laidOil.gloss, paint);
	}
	if (pastel) {
		// Chalk catches`,
	],
];

/** The page that lays oil: the extended page's text (sketchbook.ts), with this style's lines in it. */
export function oilPageWgsl(page: string, afterSlot: string): string {
	const said = OIL_IN_PAGE.reduce((done, [was, now]) => {
		if (!done.includes(was)) throw new Error(`the page has no "${was}"`);
		return done.replace(was, () => now);
	}, page);
	return said
		.replace(afterSlot, () => `${afterSlot}${OIL_NOW}`)
		.replace(
			"/** The hatching's style at this pixel",
			() => `${OIL_BINDINGS}${OIL_PAINT}/** The hatching's style at this pixel`,
		);
}

/** This pixel's StrokeSize, StrokeFlow and Impasto: its look's, or slot 0's, which are the page's. */
const OIL_NOW = /* wgsl */ `	let oilNow = slots[select(0, slot, slot > 0 && slot < ${OIL_KEPT_SLOT} && tagged.a >= 0.5)].oil;
`;
