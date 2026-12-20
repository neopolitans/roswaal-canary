/**
 * SketchbookEffect's line controls, a concept (1.1.0-rc.2 planning): how a
 * line is drawn along its edge (how much of the edge it runs, how it fades,
 * the hand's pressure, an overshoot past the corner, a brush's texture), set
 * on the effect and per Part or Model by a SketchbookStyle.
 *
 * Nothing in the viewer imports this module: a frame is what it was. It is
 * run by tests/sketchbookstrokes.test.ts, which draws contact sheets on Dawn
 * where SKETCHBOOK_MOCKUP names a folder, to choose between two ways of
 * knowing where a line pixel lies along its edge:
 *
 * - A, real strokes: each part's feature edges (`unitChains`, from the same
 *   unit meshes the view draws) drawn as screen-aligned quads that know u,
 *   0 to 1 along the edge, against the place's depth. The detector's line
 *   is kept where a stroke claims it and scaled by the stroke's shape; a
 *   stroke paints ink of its own only past a corner (overshoot) and where a
 *   brush pools or splays, and only where the detector confirms a line.
 *   Lines no stroke claims (a ball's or a cylinder's side's silhouette, a
 *   shadow's edge) stay the detector's, whole.
 * - B, approximate: the detector's line scaled per pixel by a u found from
 *   the part's own box: the part under the line (an id pass), its local
 *   position, the nearest of its box's twelve edges.
 *
 * Both feed the edges target the page already reads (sketchbook.ts), so
 * every LineStyle draws the shaped lines as it draws today's.
 */

import { SCENE_KINDS, type SceneKind } from "../../core/scene.js";
import { meshFor } from "./geometry.js";

/** How a line fades along its edge. */
export type StrokeFade = "None" | "Ends" | "Centre";
/** How the hand presses along a line. */
export type StrokePressure = "Even" | "Taper" | "Swell";
/** A brush's texture along its line (LineStyle Brush). */
export type StrokeBrush = "Smooth" | "Dry" | "Wet" | "Bristle";

export const STROKE_FADES: readonly StrokeFade[] = ["None", "Ends", "Centre"];
export const STROKE_PRESSURES: readonly StrokePressure[] = ["Even", "Taper", "Swell"];
export const STROKE_BRUSHES: readonly StrokeBrush[] = ["Smooth", "Dry", "Wet", "Bristle"];

/** One line style, as the proposal's settings name them. */
export interface StrokeStyle {
	/** LineExtent: the share of each edge drawn, about its middle; 1 the whole edge. */
	extent: number;
	/** LineFade: None, Ends (a fixed share at each end), Centre (from the middle out). */
	fade: StrokeFade;
	/** LineFadeLength: for Ends, the share at each end; for Centre, how soon it falls off. */
	fadeLength: number;
	/** LineOvershoot: pixels of a view 1080 high a line runs on past each corner. */
	overshoot: number;
	/** LinePressure: Even, Taper (heavy to light, one way along the edge), Swell (heavy mid-stroke). */
	pressure: StrokePressure;
	/** BrushTexture: Smooth (today's), Dry, Wet (pooled ends), Bristle. */
	brush: StrokeBrush;
}

export const STROKE_DEFAULTS: StrokeStyle = {
	extent: 1,
	fade: "None",
	fadeLength: 0.15,
	overshoot: 0,
	pressure: "Even",
	brush: "Smooth",
};

/** Whether a style draws every line as today's: a page with only such needs no pass of this module's. */
export function strokeStyleIsToday(s: StrokeStyle): boolean {
	return (
		s.extent >= 1 &&
		s.fade === "None" &&
		s.overshoot <= 0 &&
		s.pressure === "Even" &&
		s.brush === "Smooth"
	);
}

/** The styles a frame's passes read: style 0 the effect's own. */
export const STROKE_STYLES = 16;
const STYLE_FLOATS = 8;

/** Styles as the shaders read them, eight floats each. */
export function strokeStyleBlock(styles: readonly StrokeStyle[]): Float32Array {
	const out = new Float32Array(STROKE_STYLES * STYLE_FLOATS);
	for (let i = 0; i < STROKE_STYLES; i++) {
		const s = styles[i] ?? styles[0] ?? STROKE_DEFAULTS;
		out.set(
			[
				Math.min(1, Math.max(0.05, s.extent)),
				STROKE_FADES.indexOf(s.fade),
				Math.min(1, Math.max(0, s.fadeLength)),
				Math.max(0, s.overshoot),
				STROKE_PRESSURES.indexOf(s.pressure),
				STROKE_BRUSHES.indexOf(s.brush),
				0,
				0,
			],
			i * STYLE_FLOATS,
		);
	}
	return out;
}

/**
 * The share of a line kept at `u` along its edge (0 to 1), as the shaders'
 * `shapeOf` works it out for a line of no texture: for tests and the docs.
 */
export function strokeKept(s: StrokeStyle, u: number, seed = 0): number {
	const extent = Math.min(1, Math.max(0.05, s.extent));
	const v = (u - (0.5 - extent / 2)) / extent;
	if (extent < 1 && (v < 0 || v > 1)) return 0;
	const vc = Math.min(1, Math.max(0, v));
	let keep = 1;
	const smooth = (a: number, b: number, x: number) => {
		const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
		return t * t * (3 - 2 * t);
	};
	const f = Math.max(s.fadeLength, 1e-3);
	if (s.fade === "Ends") keep *= smooth(0, f, vc) * smooth(0, f, 1 - vc);
	else if (s.fade === "Centre")
		keep *= Math.max(0, 1 - Math.abs(2 * vc - 1)) ** (0.35 + 1.65 * s.fadeLength);
	const along = seed > 0.5 ? 1 - vc : vc;
	if (s.pressure === "Taper") keep *= 1 - 0.88 * smooth(0.25, 1, along);
	else if (s.pressure === "Swell") keep *= 0.3 + 0.7 * Math.sin(Math.PI * vc);
	return keep;
}

// ---------------------------------------------------------------------------
// The cascade: what a part is drawn with, resolved on the host.

/** A SketchbookStyle's or a SketchbookMaterialProperties' line settings: only those with Override on. */
export type StrokeOverrides = Partial<StrokeStyle> & {
	lineStyle?: string;
	lineWidth?: number;
};

/** The effect's own line settings: the cascade's floor (beside the defaults). */
export type StrokeResolved = StrokeStyle & { lineStyle: string; lineWidth: number };

/**
 * A part's line settings, each setting by itself from the most specific
 * object that overrides it: the part's own SketchbookStyle, then the
 * nearest Model's and Models further out (`styles`, innermost first), then
 * the SketchbookMaterialProperties for its material, then the effect's.
 */
export function resolveStroke(
	effect: StrokeResolved,
	material: StrokeOverrides | undefined,
	styles: readonly StrokeOverrides[],
): StrokeResolved {
	const out = { ...effect };
	const layers = [material ?? {}, ...[...styles].reverse()];
	for (const layer of layers)
		for (const [k, v] of Object.entries(layer))
			if (v !== undefined) (out as Record<string, unknown>)[k] = v;
	return out;
}

/**
 * Parts' resolved settings as slots: each distinct set once, the effect's
 * own slot 0, and each part's slot by its index. Past `most` distinct sets
 * a part falls back to slot 0 and is counted in `over`.
 */
export function strokeSlots<T extends StrokeResolved>(
	effect: T,
	parts: readonly T[],
	most = STROKE_STYLES,
): { slots: T[]; byPart: Uint8Array; over: number } {
	const key = (s: T) => JSON.stringify(s);
	const slots = [effect];
	const seen = new Map([[key(effect), 0]]);
	const byPart = new Uint8Array(parts.length);
	let over = 0;
	parts.forEach((p, i) => {
		const k = key(p);
		let slot = seen.get(k);
		if (slot === undefined) {
			if (slots.length >= most) {
				over++;
				return;
			}
			slot = slots.length;
			slots.push(p);
			seen.set(k, slot);
		}
		byPart[i] = slot;
	});
	return { slots, byPart, over };
}

// ---------------------------------------------------------------------------
// Method A's strokes: feature edges, chained.

/** A run of a unit mesh's feature edges joined end to end, its points in the part's unit space. */
export interface UnitChain {
	points: number[][];
	closed: boolean;
}

/**
 * A unit mesh's feature edges as chains: an edge with one face, or between
 * two that turn by more than `creaseDeg`; joined through a point where only
 * two meet and turn by less than `joinDeg` (a cylinder's rim is one loop, a
 * box's twelve edges twelve chains). A ball and a cylinder's side keep none:
 * their outline turns with the view, and stays the detector's.
 */
export function unitChains(
	mesh: { vertices: Float32Array; indices: Uint16Array | Uint32Array },
	creaseDeg = 30,
	joinDeg = 25,
): UnitChain[] {
	const v = mesh.vertices;
	const ix = mesh.indices;
	const stride = 6;
	const places = new Map<string, number>();
	const where: number[][] = [];
	const place = new Uint32Array(v.length / stride);
	for (let i = 0; i < place.length; i++) {
		const p = [v[i * stride], v[i * stride + 1], v[i * stride + 2]];
		const key = p.map((x) => Math.round(x * 1e5) + 0).join(",");
		let at = places.get(key);
		if (at === undefined) {
			at = places.size;
			places.set(key, at);
			where.push(p);
		}
		place[i] = at;
	}
	const n = places.size;
	const edges = new Map<number, { a: number; b: number; normals: number[][] }>();
	for (let t = 0; t + 2 < ix.length; t += 3) {
		const tri = [place[ix[t]], place[ix[t + 1]], place[ix[t + 2]]];
		const [p0, p1, p2] = tri.map((k) => where[k]);
		const u = p1.map((x, a) => x - p0[a]);
		const w = p2.map((x, a) => x - p0[a]);
		const nn = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
		const len = Math.hypot(...nn);
		if (len < 1e-9) continue;
		const normal = nn.map((x) => x / len);
		for (let e = 0; e < 3; e++) {
			const a = tri[e];
			const b = tri[(e + 1) % 3];
			if (a === b) continue;
			const key = Math.min(a, b) * n + Math.max(a, b);
			const seen = edges.get(key);
			if (seen) seen.normals.push(normal);
			else edges.set(key, { a: Math.min(a, b), b: Math.max(a, b), normals: [normal] });
		}
	}
	const cos = Math.cos((creaseDeg * Math.PI) / 180);
	const kept: [number, number][] = [];
	for (const e of edges.values()) {
		const [n0, n1] = e.normals;
		if (!n1 || n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2] < cos) kept.push([e.a, e.b]);
	}
	// Each point's kept edges.
	const at = new Map<number, number[]>();
	kept.forEach(([a, b], k) => {
		for (const p of [a, b]) {
			const list = at.get(p) ?? [];
			list.push(k);
			at.set(p, list);
		}
	});
	const joinCos = Math.cos((joinDeg * Math.PI) / 180);
	const dir = (from: number, to: number) => {
		const d = where[to].map((x, a) => x - where[from][a]);
		const l = Math.hypot(...d) || 1;
		return d.map((x) => x / l);
	};
	/** The edge a chain goes on by through `p`, having come along `k`: none where it ends there. */
	const onward = (p: number, k: number): number | null => {
		const list = at.get(p) ?? [];
		if (list.length !== 2) return null;
		const next = list[0] === k ? list[1] : list[0];
		const [a0, b0] = kept[k];
		const [a1, b1] = kept[next];
		const before = dir(a0 === p ? b0 : a0, p);
		const after = dir(p, a1 === p ? b1 : a1);
		return before[0] * after[0] + before[1] * after[1] + before[2] * after[2] > joinCos
			? next
			: null;
	};
	const used = new Uint8Array(kept.length);
	const chains: UnitChain[] = [];
	for (let k0 = 0; k0 < kept.length; k0++) {
		if (used[k0]) continue;
		used[k0] = 1;
		// Back from the first edge's start as far as it joins, then forward.
		let [start, end] = kept[k0];
		let k = k0;
		const back: number[] = [];
		let closed = false;
		for (;;) {
			const next = onward(start, k);
			if (next === null) break;
			if (next === k0) {
				closed = true;
				break;
			}
			if (used[next]) break;
			used[next] = 1;
			const [a, b] = kept[next];
			start = a === start ? b : a;
			back.push(start);
			k = next;
		}
		const points = [...back.reverse(), kept[k0][0], kept[k0][1]];
		if (!closed) {
			k = k0;
			for (;;) {
				const next = onward(end, k);
				if (next === null || used[next]) break;
				used[next] = 1;
				const [a, b] = kept[next];
				end = a === end ? b : a;
				points.push(end);
				k = next;
			}
		} else {
			// A loop walked back round: forward from k0's end to its start is the same loop.
			points.length = 0;
			let p = kept[k0][0];
			let q = kept[k0][1];
			let kk = k0;
			points.push(p, q);
			for (;;) {
				const next = onward(q, kk);
				if (next === null || next === k0) break;
				used[next] = 1;
				const [a, b] = kept[next];
				p = q;
				q = a === q ? b : a;
				if (q === kept[k0][0]) break;
				points.push(q);
				kk = next;
			}
		}
		chains.push({ points: points.map((p) => where[p]), closed });
	}
	return chains;
}

const chainCache = new Map<SceneKind, UnitChain[]>();
/** A kind's chains, worked out once. */
export function kindChains(kind: SceneKind): UnitChain[] {
	let chains = chainCache.get(kind);
	if (!chains) {
		chains = kind === "mesh" ? [] : unitChains(meshFor(kind));
		chainCache.set(kind, chains);
	}
	return chains;
}

/** A part as the concept's passes read it: its kind, its axes with its size in them, its middle, its style slot. */
export interface StrokePart {
	kind: SceneKind;
	axes: readonly number[];
	at: readonly number[];
	style: number;
}

/** Floats a stroke segment takes: both ends and u at each, the chain's length, part, seed, flags. */
export const STROKE_FLOATS = 12;

/**
 * Every part's chains in the place, as segments: each its two ends, u at
 * each along its chain, the chain's length in studs, its part, a seed and
 * whether its chain is a loop. The prototype's own layout: the build would
 * instance each kind's chains over the rows the view already holds.
 */
export function sceneStrokes(parts: readonly StrokePart[]): { data: Float32Array; count: number } {
	const out: number[] = [];
	parts.forEach((part, index) => {
		const ax = part.axes;
		const world = (p: number[]) => [
			part.at[0] + ax[0] * p[0] + ax[3] * p[1] + ax[6] * p[2],
			part.at[1] + ax[1] * p[0] + ax[4] * p[1] + ax[7] * p[2],
			part.at[2] + ax[2] * p[0] + ax[5] * p[1] + ax[8] * p[2],
		];
		kindChains(part.kind).forEach((chain, c) => {
			const pts = chain.points.map(world);
			if (chain.closed) pts.push(pts[0]);
			const lengths = [0];
			for (let i = 1; i < pts.length; i++)
				lengths.push(lengths[i - 1] + Math.hypot(...pts[i].map((x, a) => x - pts[i - 1][a])));
			const whole = lengths[lengths.length - 1];
			if (whole <= 1e-6) return;
			const seed = fract(Math.sin(index * 12.9898 + c * 78.233) * 43758.5453);
			for (let i = 1; i < pts.length; i++)
				out.push(
					...pts[i - 1],
					lengths[i - 1] / whole,
					...pts[i],
					lengths[i] / whole,
					whole,
					index,
					seed,
					chain.closed ? 1 : 0,
				);
		});
	});
	return { data: new Float32Array(out), count: out.length / STROKE_FLOATS };
}

const fract = (x: number) => x - Math.floor(x);

/** Parts as the passes' storage reads them: sixteen floats, axes and kind, style, middle. */
export const PART_FLOATS = 16;
export function partBlock(parts: readonly StrokePart[]): Float32Array {
	const out = new Float32Array(Math.max(1, parts.length) * PART_FLOATS);
	parts.forEach((p, i) => {
		const k = SCENE_KINDS.indexOf(p.kind);
		out.set(
			[
				...p.axes.slice(0, 3),
				k,
				...p.axes.slice(3, 6),
				p.style,
				...p.axes.slice(6, 9),
				0,
				...p.at,
				0,
			],
			i * PART_FLOATS,
		);
	});
	return out;
}

// ---------------------------------------------------------------------------
// The shaders.

/** What every pass of the concept is told of the frame. */
export const LINES_FLOATS = 52;
export function linesUniforms(frame: {
	viewProjection: ArrayLike<number>;
	inverse: ArrayLike<number>;
	eye: readonly number[];
	pixelAngle: number;
	width: number;
	height: number;
	lineWidth: number;
	/** Box-edge u for every kind, not blocks alone: method B's break sheet. */
	boxAll?: boolean;
	/** Whether brush textures draw (LineStyle Brush). */
	brush?: boolean;
	/** One over the distance along the view from a depth: its slope and base (sketchbookUniforms' 26 and 27). */
	nearness: readonly [number, number];
}): Float32Array {
	const out = new Float32Array(LINES_FLOATS);
	out.set(Array.from(frame.viewProjection).slice(0, 16), 0);
	out.set(Array.from(frame.inverse).slice(0, 16), 16);
	out.set([...frame.eye.slice(0, 3), frame.pixelAngle], 32);
	const unit = frame.height / 1080;
	// The edges pass's own reach: its taps this far out, its lines about twice it wide.
	const reach = Math.max(1, Math.round(frame.lineWidth * unit * 0.5));
	out.set([frame.width, frame.height, unit, reach], 36);
	out.set([frame.lineWidth, frame.brush ? 1 : 0, frame.boxAll ? 1 : 0, 0], 40);
	out.set([frame.nearness[0], frame.nearness[1], 0, 0], 44);
	return out;
}

const COMMON = /* wgsl */ `
struct Lines {
	vp: mat4x4f,
	inv: mat4x4f,
	// The eye, and the angle a pixel covers.
	eye: vec4f,
	// Width, height, pixels of a view 1080 high, the edges' reach in pixels.
	size: vec4f,
	// Line width, brush textures on, box u for every kind.
	opts: vec4f,
	// A depth to one over the distance along the view: slope, base.
	near: vec4f,
}
struct Style { a: vec4f, b: vec4f }
struct Part { c0: vec4f, c1: vec4f, c2: vec4f, at: vec4f }
@group(0) @binding(0) var<uniform> ln: Lines;
@group(0) @binding(1) var<uniform> styles: array<Style, ${STROKE_STYLES}>;
@group(0) @binding(2) var<storage, read> parts: array<Part>;

fn hashS(p: vec2f) -> f32 {
	var q = fract(vec3f(p.xyx) * 0.1031);
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}
fn vnoise(p: vec2f) -> f32 {
	let i = floor(p);
	let f = fract(p);
	let u = f * f * (3.0 - 2.0 * f);
	return mix(mix(hashS(i), hashS(i + vec2f(1.0, 0.0)), u.x), mix(hashS(i + vec2f(0.0, 1.0)), hashS(i + vec2f(1.0, 1.0)), u.x), u.y);
}
fn placeAt(pixel: vec2f, depth: f32) -> vec3f {
	let ndc = vec2f(pixel.x / ln.size.x * 2.0 - 1.0, 1.0 - pixel.y / ln.size.y * 2.0);
	let h = ln.inv * vec4f(ndc, depth, 1.0);
	return h.xyz / h.w;
}

/**
 * A line's shape at u along its edge. x: the share of the detector's line
 * kept. y: how wide the line's own ink is, in its half widths (0, none: a
 * stroke paints its own only where a brush pools or splays). \`lenPx\` the
 * edge's length on screen; \`t\` pixels across from its middle, past 1e3
 * where that is not known (method B).
 */
/**
 * Noise along an edge, held to the edge in the place so it does not swim as
 * the camera moves, its features about \`size\` pixels: the place's scale
 * stepped by octaves of the screen's, two blended (as the hatching's scale
 * is stepped by distance), so a feature is between one and two of \`size\`.
 */
fn alongNoise(studs: f32, perStud: f32, size: f32, across: f32) -> f32 {
	let level = log2(max(perStud / size, 1e-6));
	let k = floor(level);
	let a = vnoise(vec2f(studs * exp2(k), across));
	let b = vnoise(vec2f(studs * exp2(k + 1.0) + 31.7, across));
	return mix(a, b, level - k);
}

fn shapeOf(u: f32, lenPx: f32, lenStuds: f32, st: Style, seed: f32, t: f32, closed: bool) -> vec2f {
	let extent = st.a.x;
	let fadeKind = i32(st.a.y + 0.5);
	let fl = max(st.a.z, 1e-3);
	let pressure = i32(st.b.x + 0.5);
	let brush = select(0, i32(st.b.y + 0.5), ln.opts.y > 0.5);
	var keep = 1.0;
	var own = 0.0;
	var vc = fract(u);
	var along = vc;
	if (!closed) {
		let v = (u - (0.5 - extent * 0.5)) / extent;
		if (extent < 1.0) {
			// Pixels past the drawn part's ends, ended over a pixel and a bit.
			let past = max(-v, v - 1.0) * extent * lenPx;
			keep *= 1.0 - smoothstep(-0.7, 0.7, past);
		}
		vc = clamp(v, 0.0, 1.0);
		along = select(vc, 1.0 - vc, seed > 0.5);
		if (fadeKind == 1) {
			keep *= smoothstep(0.0, fl, vc) * smoothstep(0.0, fl, 1.0 - vc);
		} else if (fadeKind == 2) {
			keep *= pow(max(1.0 - abs(2.0 * vc - 1.0), 0.0), 0.35 + 1.65 * st.a.z);
		}
		if (pressure == 1) {
			keep *= 1.0 - 0.88 * smoothstep(0.25, 1.0, along);
		} else if (pressure == 2) {
			keep *= 0.3 + 0.7 * sin(3.14159265 * vc);
		}
	}
	let px = vc * lenPx;
	let studs = u * lenStuds;
	let perStud = lenPx / max(lenStuds, 1e-4);
	if (brush == 1) {
		// Dry: the brush runs out along the stroke, leaving streaks along it.
		let across = select(t * 0.8, 0.0, t > 1e3);
		let n = alongNoise(studs + seed * 91.0, perStud, 26.0 * ln.size.z, across + seed * 37.0) * 0.7 + alongNoise(studs, perStud, 7.0 * ln.size.z, across * 2.3 + 11.0) * 0.3;
		let dry = mix(0.18, 0.62, along);
		keep *= smoothstep(dry - 0.08, dry + 0.08, n);
	} else if (brush == 2 && !closed) {
		// Wet: ink pools where the brush lands and lifts, a blot wider than the line.
		let fromEnd = min(px, lenPx - px);
		let pool = exp(-pow(fromEnd / (4.0 * ln.size.z), 2.0));
		own = select(0.0, 1.0 + 1.6 * pool, pool > 0.2);
	} else if (brush == 3) {
		// Bristle: a wide, flat stroke whose hairs part into a few streaks along it.
		if (t < 1e3) {
			let wide = max(ln.size.w, 1.0) * 2.4;
			let hair = alongNoise(studs, perStud, 90.0 * ln.size.z, t / wide * 2.2 + seed * 40.0);
			let parted = smoothstep(0.38, 0.5, hair);
			keep *= 0.35 + 0.65 * parted;
			own = 2.4 * parted;
		}
	}
	return vec2f(keep, own);
}
`;

/**
 * Method A: each segment a quad along its edge on screen, as wide as the
 * detector's line and the page's waver, and past each end by that and the
 * overshoot. Into a target blended by max: red the share kept, green the
 * share of the pixel a stroke claims, blue the stroke's own ink.
 */
export const STROKES_WGSL = /* wgsl */ `${COMMON}
struct Seg { a: vec4f, b: vec4f, c: vec4f }
@group(0) @binding(3) var<storage, read> segs: array<Seg>;
@group(0) @binding(4) var sceneDepth: texture_depth_2d;
@group(0) @binding(5) var edgesIn: texture_2d<f32>;

struct VOut {
	@builtin(position) pos: vec4f,
	@location(0) @interpolate(flat) seg: u32,
	// Each end on screen in pixels.
	@location(1) @interpolate(flat) ends: vec4f,
	// One over w at each end, u at each end.
	@location(2) @interpolate(flat) w: vec4f,
	// The claim's half width, the extension past an end, the overshoot, the line's half width.
	@location(3) @interpolate(flat) wide: vec4f,
}

fn claimHalf() -> f32 { return ln.size.w * 2.0 + 2.0 + ln.size.z; }

@vertex fn vsStroke(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
	let s = segs[ii];
	var ca = ln.vp * vec4f(s.a.xyz, 1.0);
	var cb = ln.vp * vec4f(s.b.xyz, 1.0);
	var ua = s.a.w;
	var ub = s.b.w;
	var out: VOut;
	out.seg = ii;
	let near = 0.05;
	if (ca.w < near && cb.w < near) {
		out.pos = vec4f(2.0, 2.0, 0.5, 1.0);
		return out;
	}
	// The end behind the eye brought to just in front, u with it.
	if (ca.w < near) {
		let k = (near - ca.w) / (cb.w - ca.w);
		ca = mix(ca, cb, k);
		ua = mix(ua, ub, k);
	} else if (cb.w < near) {
		let k = (near - cb.w) / (ca.w - cb.w);
		cb = mix(cb, ca, k);
		ub = mix(ub, ua, k);
	}
	let pa = vec2f((ca.x / ca.w * 0.5 + 0.5) * ln.size.x, (0.5 - ca.y / ca.w * 0.5) * ln.size.y);
	let pb = vec2f((cb.x / cb.w * 0.5 + 0.5) * ln.size.x, (0.5 - cb.y / cb.w * 0.5) * ln.size.y);
	let d = pb - pa;
	let len = length(d);
	let dir = select(vec2f(1.0, 0.0), d / max(len, 1e-6), len > 1e-4);
	let n = vec2f(-dir.y, dir.x);
	let st = styles[u32(parts[u32(s.c.y)].c1.w)];
	let halfW = claimHalf();
	// An overshoot in pixels of a view 1080 high, never past a quarter of the edge on screen.
	let edgePx = len / max(abs(ub - ua), 1e-4);
	let over = select(min(st.a.w * ln.size.z, edgePx * 0.25), 0.0, s.c.w > 0.5);
	// An edge a few pixels long on screen has no length to shape: the detector's line is left whole.
	if (edgePx < 6.0) {
		out.pos = vec4f(2.0, 2.0, 0.5, 1.0);
		return out;
	}
	let ext = halfW + over;
	let corner = vi % 6u;
	let end = f32(corner == 1u || corner == 2u || corner == 4u);
	let side = select(-1.0, 1.0, corner == 2u || corner == 4u || corner == 5u);
	let p = mix(pa - dir * ext, pb + dir * ext, end) + n * side * halfW;
	out.pos = vec4f(p.x / ln.size.x * 2.0 - 1.0, 1.0 - p.y / ln.size.y * 2.0, 0.5, 1.0);
	out.ends = vec4f(pa, pb);
	out.w = vec4f(1.0 / ca.w, 1.0 / cb.w, ua, ub);
	out.wide = vec4f(halfW, ext, over, max(ln.size.w, 1.0) * 0.95);
	return out;
}

/** One over the place's distance along the view at a pixel; 0 for the sky. */
fn sceneNear(px: vec2f) -> f32 {
	let most = vec2i(textureDimensions(sceneDepth)) - 1;
	let d = textureLoad(sceneDepth, clamp(vec2i(px), vec2i(0), most), 0);
	return select(d * ln.near.x + ln.near.y, 0.0, d <= 0.0);
}

/**
 * Whether the stroke is seen at a share of its length on screen: the
 * farthest of the place at that point and a pixel either side across is at
 * or behind it. A silhouette has what is behind it on one side, a grazing
 * floor's edge the sky; an edge behind a face has the face on all three.
 */
fn seenAt(sc: f32, ends: vec4f, w: vec4f, n: vec2f) -> bool {
	let at = mix(ends.xy, ends.zw, sc);
	let strokeNear = mix(w.x, w.y, sc);
	let placeNear = min(sceneNear(at), min(sceneNear(at + n), sceneNear(at - n)));
	return strokeNear * 1.02 >= placeNear;
}

fn foundAt(px: vec2f) -> f32 {
	let most = vec2i(textureDimensions(edgesIn)) - 1;
	return textureLoad(edgesIn, clamp(vec2i(px), vec2i(0), most), 0).r;
}

@fragment fn fsStroke(v: VOut) -> @location(0) vec4f {
	let s = segs[v.seg];
	// Where the detector drew nothing, a stroke changes nothing, but for ink of its own.
	let style = styles[u32(parts[u32(s.c.y)].c1.w)];
	let brushOwn = ln.opts.y > 0.5 && style.b.y > 1.5;
	if (style.a.w <= 0.0 && !brushOwn && foundAt(v.pos.xy) < 0.002) {
		discard;
	}
	let pa = v.ends.xy;
	let pb = v.ends.zw;
	let d = pb - pa;
	let len = max(length(d), 1e-4);
	let dir = d / len;
	let n = vec2f(-dir.y, dir.x);
	let q = v.pos.xy - pa;
	let sAlong = dot(q, dir) / len;
	let t = dot(q, n);
	let sc = clamp(sAlong, 0.0, 1.0);
	let centre = pa + d * sc;
	if (!seenAt(sc, v.ends, v.w, n)) {
		discard;
	}
	// A line is the nearer surface's of the two it parts, as the detector
	// has it: a stroke claims a pixel only where it is that surface, or one
	// half hidden behind another's outline would take that outline's line.
	let fp = v.pos.xy;
	let r = ln.size.w;
	let ownerNear = max(max(sceneNear(fp), max(sceneNear(fp + vec2f(r, 0.0)), sceneNear(fp - vec2f(r, 0.0)))), max(sceneNear(fp + vec2f(0.0, r)), sceneNear(fp - vec2f(0.0, r))));
	let owns = mix(v.w.x, v.w.y, sc) * 1.03 >= ownerNear;
	// u along the whole chain, the screen's share made the edge's.
	let tau = sc * v.w.y / max((1.0 - sc) * v.w.x + sc * v.w.y, 1e-12);
	let u = mix(v.w.z, v.w.w, tau);
	let du = abs(v.w.w - v.w.z);
	let lenPx = len / max(du, 1e-4);
	let part = parts[u32(s.c.y)];
	let st = styles[u32(part.c1.w)];
	let closed = s.c.w > 0.5;
	let shaped = shapeOf(u, lenPx, s.c.x, st, s.c.z, t, closed);
	let halfW = v.wide.x;
	let past = max(-sAlong, sAlong - 1.0) * len;
	// A claim reaches past an end by the claim's own half width: a corner's blot of line is the edge's.
	let claimed = (1.0 - smoothstep(halfW - 1.0, halfW, abs(t))) * (1.0 - smoothstep(halfW - 1.0, halfW, past));
	// Whether the detector drew a line here at all: a stroke adds ink only to a line it found.
	let found = max(max(foundAt(centre), foundAt(centre + n * ln.size.w)), foundAt(centre - n * ln.size.w));
	let confirm = smoothstep(0.08, 0.4, found);
	var own = 0.0;
	let lineHalf = v.wide.w;
	if (shaped.y > 0.0 && past <= 0.0) {
		let w = lineHalf * shaped.y;
		own = (1.0 - smoothstep(w - 0.7, w + 0.7, abs(t))) * confirm;
	}
	let overshoot = v.wide.z;
	// Only an edge seen up to its corner runs on past it: one behind a face, whose end alone is seen, does not.
	let inside = select(1.0 - min(6.0 / len, 0.5), min(6.0 / len, 0.5), sAlong < 0.0);
	if (overshoot > 0.0 && !closed && past > 0.0 && past < overshoot && seenAt(inside, v.ends, v.w, n)) {
		// Past a corner the line runs on and lifts, thinning out.
		let w = lineHalf * sqrt(1.0 - past / overshoot);
		let endFound = select(foundAt(pb), foundAt(pa), sAlong < 0.0);
		let endKeep = shapeOf(select(v.w.w, v.w.z, sAlong < 0.0), lenPx, s.c.x, st, s.c.z, t, closed).x;
		own = max(own, (1.0 - smoothstep(w - 0.7, w + 0.7, abs(t))) * smoothstep(0.08, 0.4, max(endFound, confirm)) * endKeep);
	}
	let mine = select(0.0, claimed, owns);
	return vec4f(select(0.0, shaped.x, mine > 0.0), mine, select(0.0, own, owns), 0.0);
}
`;

/**
 * Method A's lines into the edges target: the detector's where no stroke
 * claims the pixel, scaled by the stroke's shape where one does, and the
 * stroke's own ink over both.
 */
export const COMBINE_WGSL = /* wgsl */ `
@group(0) @binding(0) var edgesIn: texture_2d<f32>;
@group(0) @binding(1) var strokesIn: texture_2d<f32>;
@vertex fn vsFull(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
	return vec4f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1), 0.0, 1.0);
}
@fragment fn fsCombine(@builtin(position) at: vec4f) -> @location(0) vec4f {
	let p = vec2i(at.xy);
	let e = textureLoad(edgesIn, p, 0);
	let s = textureLoad(strokesIn, p, 0);
	let r = max(e.r * mix(1.0, s.r, s.g), s.b);
	return vec4f(r, e.gba);
}
`;

/**
 * Each part's own pixels, as the view's slots are drawn (WebGpuView.drawSlots):
 * the part's index and where the pixel lies in its unit box. For method B
 * and the per-instance pages.
 */
export const ID_WGSL = /* wgsl */ `${COMMON}
struct IOut {
	@builtin(position) pos: vec4f,
	@location(0) local: vec3f,
	@location(1) @interpolate(flat) id: u32,
}
@vertex fn vsId(@location(0) p: vec3f, @location(1) nrm: vec3f, @builtin(instance_index) ii: u32) -> IOut {
	let part = parts[ii];
	let world = part.at.xyz + part.c0.xyz * p.x + part.c1.xyz * p.y + part.c2.xyz * p.z;
	var out: IOut;
	out.pos = ln.vp * vec4f(world, 1.0);
	out.local = p;
	out.id = ii;
	return out;
}
@fragment fn fsId(v: IOut) -> @location(0) vec4f {
	return vec4f(f32(v.id) + 1.0, v.local);
}
`;

/**
 * Method B: the detector's line scaled by a shape whose u is found from the
 * part's own box: the part under the nearest of the line's taps, where it
 * lies in its box, the nearest of the box's twelve edges. Blocks only,
 * unless told every kind (the break sheet); a line far from any edge of the
 * part (a contact, a shadow, a colour) is left whole.
 */
export const APPROX_WGSL = /* wgsl */ `${COMMON}
@group(0) @binding(3) var edgesIn: texture_2d<f32>;
@group(0) @binding(4) var idIn: texture_2d<f32>;
@group(0) @binding(5) var sceneDepth: texture_depth_2d;
@vertex fn vsFull(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
	return vec4f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1), 0.0, 1.0);
}
fn depthAt(p: vec2i) -> f32 {
	let most = vec2i(textureDimensions(sceneDepth)) - 1;
	return textureLoad(sceneDepth, clamp(p, vec2i(0), most), 0);
}
@fragment fn fsApprox(@builtin(position) at: vec4f) -> @location(0) vec4f {
	let p = vec2i(at.xy);
	let e = textureLoad(edgesIn, p, 0);
	if (e.r <= 0.002) {
		return e;
	}
	let reach = i32(ln.size.w);
	// The line is the nearer surface's: the tap nearest the eye.
	var best = p;
	var bestD = depthAt(p);
	for (var k = 0; k < 4; k++) {
		let o = select(vec2i(0, select(-reach, reach, k == 3)), vec2i(select(-reach, reach, k == 1), 0), k < 2);
		let d = depthAt(p + o);
		if (d > bestD) {
			bestD = d;
			best = p + o;
		}
	}
	let most = vec2i(textureDimensions(idIn)) - 1;
	let idv = textureLoad(idIn, clamp(best, vec2i(0), most), 0);
	let id = i32(idv.x + 0.5) - 1;
	if (id < 0) {
		return e;
	}
	let part = parts[u32(id)];
	let kind = i32(part.c0.w + 0.5);
	if (kind != 0 && ln.opts.z < 0.5) {
		return e;
	}
	let size = vec3f(length(part.c0.xyz), length(part.c1.xyz), length(part.c2.xyz));
	let l = idv.yzw * size;
	let face = size * 0.5 - abs(l);
	// The edge runs along the axis the point is furthest from a face across.
	var k = 0;
	if (face.y > face.x && face.y >= face.z) { k = 1; }
	if (face.z > face.x && face.z > face.y) { k = 2; }
	let i = (k + 1) % 3;
	let j = (k + 2) % 3;
	let dist = length(vec2f(face[i], face[j]));
	let world = part.at.xyz + part.c0.xyz * idv.y + part.c1.xyz * idv.z + part.c2.xyz * idv.w;
	let perStud = 1.0 / max(distance(world, ln.eye.xyz) * ln.eye.w, 1e-6);
	if (dist * perStud > ln.size.w * 3.0 + 2.0) {
		return e;
	}
	let u = l[k] / size[k] + 0.5;
	let lenPx = size[k] * perStud;
	let which = f32(k * 4) + select(0.0, 1.0, l[i] > 0.0) + select(0.0, 2.0, l[j] > 0.0);
	let seed = hashS(vec2f(f32(id) * 1.37, which * 3.1));
	let st = styles[u32(part.c1.w)];
	let shaped = shapeOf(u, lenPx, size[k], st, seed, 1e4, false);
	return vec4f(e.r * shaped.x, e.gba);
}
`;

/** The concept's pipelines on a device. */
export class StrokePasses {
	readonly strokes: GPURenderPipeline;
	readonly combine: GPURenderPipeline;
	readonly approx: GPURenderPipeline;
	readonly id: GPURenderPipeline;
	readonly meshes = new Map<
		SceneKind,
		{ vertices: GPUBuffer; indices: GPUBuffer; count: number }
	>();

	constructor(device: GPUDevice) {
		const d = device;
		const strokes = d.createShaderModule({ code: STROKES_WGSL });
		const combine = d.createShaderModule({ code: COMBINE_WGSL });
		const approx = d.createShaderModule({ code: APPROX_WGSL });
		const id = d.createShaderModule({ code: ID_WGSL });
		const max: GPUBlendComponent = { operation: "max", srcFactor: "one", dstFactor: "one" };
		this.strokes = d.createRenderPipeline({
			layout: "auto",
			vertex: { module: strokes, entryPoint: "vsStroke" },
			fragment: {
				module: strokes,
				entryPoint: "fsStroke",
				targets: [{ format: "rgba16float", blend: { color: max, alpha: max } }],
			},
			primitive: { topology: "triangle-list" },
		});
		this.combine = d.createRenderPipeline({
			layout: "auto",
			vertex: { module: combine, entryPoint: "vsFull" },
			fragment: { module: combine, entryPoint: "fsCombine", targets: [{ format: "rgba8unorm" }] },
		});
		this.approx = d.createRenderPipeline({
			layout: "auto",
			vertex: { module: approx, entryPoint: "vsFull" },
			fragment: { module: approx, entryPoint: "fsApprox", targets: [{ format: "rgba8unorm" }] },
		});
		this.id = d.createRenderPipeline({
			layout: "auto",
			vertex: {
				module: id,
				entryPoint: "vsId",
				buffers: [
					{
						arrayStride: 24,
						attributes: [
							{ shaderLocation: 0, offset: 0, format: "float32x3" },
							{ shaderLocation: 1, offset: 12, format: "float32x3" },
						],
					},
				],
			},
			fragment: { module: id, entryPoint: "fsId", targets: [{ format: "rgba32float" }] },
			primitive: { topology: "triangle-list", cullMode: "back" },
			depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "greater" },
		});
		for (const kind of SCENE_KINDS) {
			if (kind === "mesh") continue;
			const m = meshFor(kind);
			const vertices = d.createBuffer({ size: m.vertices.byteLength, usage: 0x20 | 0x08 });
			d.queue.writeBuffer(vertices, 0, m.vertices as Float32Array<ArrayBuffer>);
			const indices32 = new Uint32Array(m.indices);
			const indices = d.createBuffer({ size: indices32.byteLength, usage: 0x10 | 0x08 });
			d.queue.writeBuffer(indices, 0, indices32);
			this.meshes.set(kind, { vertices, indices, count: m.indices.length });
		}
	}
}
