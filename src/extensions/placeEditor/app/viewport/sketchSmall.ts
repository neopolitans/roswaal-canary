/**
 * Oil's page in a smaller shader: the page's own (sketchbook.ts, with
 * sketchOil.ts's lines in it) made for one page's settings, so a compiler
 * leaves out all they rule out.
 *
 * One shader draws every page of oil: every edge, palette and paper's age,
 * the lines, the hatching and each part's own look. A GPU compiles all of it
 * to some 10,300 instructions, of which the Oil painting and Painterly
 * presets can reach about 2,300, and a tablet's pays for the rest though no
 * pixel runs it. Here the settings that only choose between branches are
 * written into the comparisons that ask them, as they are told to the page
 * (`oilCut`). Only into the comparisons: a number written everywhere is worked
 * out as the shader is compiled, and WGSL refuses some sums that no pixel
 * would run (a smoothstep between equal ends).
 *
 * And with no lines laid, the edges are not found: only each pixel's normal
 * and depth, five reads of the depth where finding them is 17 and five more.
 */

/** The page's settings as told (sketchbookUniforms), by their places in the block. */
const AT = {
	hatching: 44,
	fade: 48,
	hatch: 52,
	shading: 53,
	intensity: 54,
	edgeStyle: 75,
	heighten: 73,
	lines: 80,
	colour: 82,
	shape: 84,
	palette: 88,
	aerial: 98,
	sunMaps: 97,
	painter: 155,
	slope: 159,
	taper: 163,
	grown: 148,
} as const;

/**
 * What must be told as 0, or the page is not one to cut: DistanceFade, the
 * selection left out or alone, FocusDistance, the sky's style, each pixel's
 * slot, hatching by light, a boil and its hatching, a transition's style and
 * its spread, the paper's age and fold, a bloom, the palette and the spot
 * blacks, the focus lines and LineInk.
 */
const NOUGHT = [49, 50, 85, 115, 134, 96, 100, 103, 140, 142, 104, 105, 106, 88, 91, 92, 147];

/** The names those are asked by in the page's comparisons, a pixel's own and the page's. */
const NEVER = [
	"sk.fade.y",
	"sk.fade.z",
	"sk.shape.y",
	"sk.sky.w",
	"sk.trail.z",
	"sk.light.x",
	"shadeNow.y",
	"sk.boil.x",
	"sk.boil.w",
	"boilNow.x",
	"boilNow.w",
	"sk.blend.x",
	"sk.blend.z",
	"sk.aged.x",
	"sk.aged.y",
	"sk.aged.z",
	"sk.palette.x",
	"paletteNow.x",
	"sk.palette.w",
	"spotNow.w",
	"sk.focus.x",
	"sk.spot.w",
	"shadeNow.z",
	"lineContrast",
	"sk.layers.x",
	"linesLaid",
	"sk.hatch.x",
	"shadeNow.x",
];

/** One page's settings as they are written into its shader. */
export interface OilCut {
	/** Which shader it is: pages whose cuts are alike share one. */
	key: string;
	/** What each name is compared as. */
	said: readonly (readonly [string, string])[];
	/** The edge's style, its place in its list, or -1 with no edge. */
	edge: number;
	/** How oil's strokes taper: false, none do. */
	tapers: boolean;
	/** The whole picture is the page (Intensity 1). */
	whole: boolean;
}

const literal = (v: number) => (Number.isInteger(v) ? `${v}.0` : `${v}`);

/**
 * How a page's shader is cut, from what the page is told; null for a page
 * that lays anything but oil, whose shader is the one it was. `hatchNone` and
 * `oil`: HatchStyle None's and ShadingStyle Oil's places in their lists, and
 * `spread` the edge fade's shape that reads the selection's spread.
 */
export function oilCut(
	told: ArrayLike<number>,
	{ hatchNone, oil, spread }: { hatchNone: number; oil: number; spread: number },
): OilCut | null {
	if (told[AT.shading] !== oil || told[AT.lines] !== 0 || told[AT.colour] !== 1) return null;
	if (told[AT.hatch] !== hatchNone && told[AT.hatching] !== 0) return null;
	if (NOUGHT.some((at) => told[at] !== 0) || told[AT.shape] === spread) return null;
	const edge = told[AT.fade] > 0 ? told[AT.edgeStyle] : -1;
	const whether = (at: number) => (told[at] > 0 ? "1.0" : "0.0");
	const said: [string, string][] = [
		["sk.style.y", literal(oil)],
		["styleNow.y", literal(oil)],
		["sk.layers.z", "1.0"],
		["layersNow.z", "1.0"],
		["sk.layers.y", "1.0"],
		["layersNow.y", "1.0"],
		["sk.fade.x", whether(AT.fade)],
		["sk.shape.x", literal(told[AT.shape])],
		["sk.sheet.y", whether(AT.heighten)],
		["sk.light.y", whether(AT.sunMaps)],
		["sk.light.z", whether(AT.aerial)],
		["shadeNow.w", whether(AT.aerial)],
		["sk.painted.w", whether(AT.painter)],
		["sk.paintLit.w", whether(AT.slope)],
	];
	// A border at its full width, which a shape is not drawn out for.
	if (told[AT.grown] >= 1) said.push(["sk.edge.x", "1.0"]);
	const tapers = told[AT.taper] > 0;
	return {
		key: `${said.map(([, v]) => v).join(" ")} ${edge} ${tapers}`,
		said,
		edge,
		tapers,
		whole: told[AT.intensity] >= 1,
	};
}

/** The text with `was` replaced, or an error where the page no longer has it. */
function swap(text: string, was: string, now: string): string {
	if (!text.includes(was)) throw new Error(`the page has no "${was}"`);
	return text.replaceAll(was, now);
}

/** Oil's page (sketchbookPageWgsl(true, true)) for one page's settings. */
export function oilCutWgsl(page: string, cut: OilCut): string {
	// No part has a look of its own: no slot is read.
	let text = page.replace(/let tagged = textureLoad\(slotIn[^;]*;/, "let tagged = vec4f(0.0);");
	if (text === page) throw new Error("the page reads no slot");
	text = swap(text, "boilNow = sk.boil;", "boilNow = vec4f(0.0);");
	text = swap(text, "var lineBoil = sk.boil;", "var lineBoil = vec4f(0.0);");
	text = swap(
		text,
		"let edging = select(0.0, sk.sheet.w, sk.fade.x > 0.0);",
		`let edging = ${literal(Math.max(0, cut.edge))};`,
	);
	if (!cut.tapers) text = swap(text, "let taper = sk.paintBand.w;", "let taper = 0.0;");
	const said = [...cut.said, ...NEVER.map((name) => [name, "0.0"] as const)];
	for (const [name, value] of said)
		text = text.replace(new RegExp(`\\b${name.replaceAll(".", "\\.")}(?= (?:<|>)=? )`, "g"), value);
	return text;
}

/**
 * The normal and the depth alone, into the edges' targets, for a page that
 * lays no line: as fsEdges finds them (sketchbook.ts), so the page reads the
 * same ones. `common` and `depth`: sketchbook.ts's own block and its depth.
 * `step`: the frame's pixels to one of the target's each way.
 */
export function oilSurfaceWgsl(common: string, depth: string, step: 1 | 2): string {
	return /* wgsl */ `${common}
${depth}

struct Edges {
	@location(0) edge: vec4f,
	@location(1) depth: vec4f,
}

fn depthAt(p: vec2i) -> f32 {
	let most = vec2i(textureDimensions(depthIn)) - 1;
	return textureLoad(depthIn, clamp(p, vec2i(0), most), 0);
}

fn fold(n: vec3f) -> vec2f {
	let m = n / (abs(n.x) + abs(n.y) + abs(n.z));
	let low = (1.0 - abs(m.yx)) * select(vec2f(-1.0), vec2f(1.0), m.xy >= vec2f(0.0));
	return select(low, m.xy, m.z >= 0.0) * 0.5 + 0.5;
}

@fragment fn fsSurface(@builtin(position) at: vec4f) -> Edges {
	let p = vec2i(at.xy)${step > 1 ? ` * ${step}` : ""};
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
		return Edges(vec4f(0.0, 0.5, 0.5, 0.0), vec4f(0.0));
	}
	let px = vec2f(p) + 0.5;
	let here = placeAt(px, dc);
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
	return Edges(vec4f(0.0, fold(n), clamp(sqrt(most * 12.0), 0.0, 1.0)), vec4f(dc, 0.0, 0.0, 1.0));
}
`;
}

/**
 * The edge styles a page at half its size keeps the look of (EdgeStyle's
 * places: none, Ragged, Brushed, Soft and Dry): each is as wide at any size.
 * The rest have marks a pixel or two across.
 */
const HALF_EDGES = [-1, 0, 2, 3, 6];

/** Whether a page may be painted at half the frame's size: none of the frame shows through it, and its edge keeps its look. */
export function oilHalves(cut: OilCut): boolean {
	return cut.whole && HALF_EDGES.includes(cut.edge);
}

/**
 * Oil's page at half the frame's size each way, for one page's settings. The
 * relief is read as fine as at the whole size, near enough, and fades with
 * distance as it does there: told by its own pixels it lost its ridges. The
 * frame is read between its pixels, a page's pixel being four of them.
 */
export function oilHalfWgsl(page: string, cut: OilCut): string {
	let text = oilCutWgsl(page, cut);
	text = swap(text, "max(log2(texels) + 1.0, 0.0)", "max(log2(texels) + 0.25, 0.0)");
	text = swap(
		text,
		"1.0 - smoothstep(4.0, 14.0, texels)",
		"1.0 - smoothstep(4.0, 14.0, texels * 0.5)",
	);
	return swap(
		text,
		"let frame = textureLoad(colourIn, pixel, 0).rgb;",
		"let frame = textureSampleLevel(colourIn, filtered, uv, 0.0).rgb;",
	);
}

/**
 * The half-size paint's stair steps smoothed along the edges they climb, at
 * its own size: one pass after Timothy Lottes' FXAA, five reads where nothing
 * is near and nine at an edge.
 */
export function oilSoftWgsl(common: string): string {
	return /* wgsl */ `${common}
@group(0) @binding(1) var paintIn: texture_2d<f32>;
@group(0) @binding(2) var filtered: sampler;

fn paintAt(uv: vec2f) -> vec3f {
	return textureSampleLevel(paintIn, filtered, uv, 0.0).rgb;
}

@fragment fn fsSoft(@builtin(position) at: vec4f) -> @location(0) vec4f {
	let px = 1.0 / vec2f(textureDimensions(paintIn));
	let uv = at.xy * px;
	let own = paintAt(uv);
	let m = luma(own);
	let nw = luma(paintAt(uv + vec2f(-0.5, -0.5) * px));
	// A touch more, so an even patch has a way to be smoothed along.
	let ne = luma(paintAt(uv + vec2f(0.5, -0.5) * px)) + 1.0 / 384.0;
	let sw = luma(paintAt(uv + vec2f(-0.5, 0.5) * px));
	let se = luma(paintAt(uv + vec2f(0.5, 0.5) * px));
	let hi = max(max(nw, ne), max(sw, se));
	let lo = min(min(nw, ne), min(sw, se));
	if (max(hi, m) - min(lo, m) < max(0.03, hi * 0.08)) {
		return vec4f(own, 1.0);
	}
	let along = normalize(vec2f((sw + se) - (nw + ne), (nw + sw) - (ne + se)) + vec2f(1e-6, 0.0));
	let least = min(abs(along.x), abs(along.y)) * 4.0;
	let far = clamp(along / max(least, 1e-4), vec2f(-2.0), vec2f(2.0)) * px;
	let near = (paintAt(uv + along * 0.5 * px) + paintAt(uv - along * 0.5 * px)) * 0.5;
	let wide = near * 0.5 + (paintAt(uv + far) + paintAt(uv - far)) * 0.25;
	let tone = luma(wide);
	return vec4f(select(wide, near, tone < min(lo, m) || tone > max(hi, m)), 1.0);
}
`;
}

/** The half-size paint brought up to the frame's, in the view's own pass: one read a pixel, and nothing blended. */
export function oilLayWgsl(common: string): string {
	return /* wgsl */ `${common}
@group(0) @binding(1) var paintIn: texture_2d<f32>;
@group(0) @binding(2) var filtered: sampler;

@fragment fn fsLay(@builtin(position) at: vec4f) -> @location(0) vec4f {
	return vec4f(textureSampleLevel(paintIn, filtered, at.xy / sk.size.xy, 0.0).rgb, 1.0);
}
`;
}
