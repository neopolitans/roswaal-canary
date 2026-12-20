/**
 * SketchbookEffect's line controls (1.1.0-rc.2): how a line is drawn along
 * its edge, set on the effect and per part (SketchbookStyle, or a
 * SketchbookMaterialProperties): how much of the edge it runs, how it
 * fades, the hand's pressure, an overshoot past the corner, a brush's
 * texture. See SketchbookSettings.lineExtent for the settings and
 * SketchbookSlotTable for how a part's are worked out.
 *
 * Real strokes: each part's feature edges (`unitChains`, from the same unit
 * meshes the view draws, once a mesh) drawn as screen-aligned quads that
 * know u, 0 to 1 along the edge, against the place's depth. The edges' own
 * line (sketchbookEdgesWgsl) is kept where a stroke claims it and scaled by
 * the stroke's shape; a stroke lays ink of its own only past a corner (an
 * overshoot) and where a wet brush pools, and only where the edges found a
 * line. A line no stroke claims (a ball's or a cylinder's side's outline, a
 * shadow's edge, an edge a few pixels long) stays the edges' own, whole.
 *
 * The strokes are instanced over the rows the view already holds, a draw's
 * instances with the chains of its shape: nothing is copied a part. Only the
 * parts whose slot draws strokes (SketchbookSlotTable.strokes) and only the
 * runs of them on screen are drawn, and none at all where every line is
 * whole: the page is then the one drawn before there were these.
 *
 * Collinear edges of touching parts with one look are one stroke (a stair,
 * a brick wall): `strokeJoins` finds them on the host, and each edge is told
 * where it lies along the whole.
 */

import { SCENE_STRIDE } from "../../core/scene.js";
import {
	SKETCHBOOK_SLOT_FLOATS,
	SKETCHBOOK_SLOTS,
	type SketchbookLineControls,
} from "./sketchbook.js";

/**
 * The share of a line kept at `u` along its edge (0 to 1), as the shaders'
 * `shapeOf` works it out for a line of no texture: for tests and the docs.
 * `seed` over a half tapers it the other way.
 */
export function strokeKept(c: SketchbookLineControls, u: number, seed = 0): number {
	const extent = Math.min(1, Math.max(0.05, c.extent));
	const v = (u - (0.5 - extent / 2)) / extent;
	if (extent < 1 && (v < 0 || v > 1)) return 0;
	const vc = Math.min(1, Math.max(0, v));
	let keep = 1;
	const smooth = (a: number, b: number, x: number) => {
		const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
		return t * t * (3 - 2 * t);
	};
	const f = Math.max(c.fadeLength, 1e-3);
	if (c.fade === "Ends") keep *= smooth(0, f, vc) * smooth(0, f, 1 - vc);
	// Centre mirrors Ends: whole at both ends, clear at the middle, fading
	// over its share of each half either side of it.
	else if (c.fade === "Centre") keep *= smooth(0, f, Math.abs(2 * vc - 1));
	const along = seed > 0.5 ? 1 - vc : vc;
	if (c.pressure === "Taper") keep *= 1 - 0.88 * smooth(0.25, 1, along);
	else if (c.pressure === "Swell") keep *= 0.3 + 0.7 * Math.sin(Math.PI * vc);
	return keep;
}

// ---------------------------------------------------------------------------
// Chains: a shape's feature edges, joined end to end.

/** A run of a unit mesh's feature edges joined end to end, its points in the part's unit space. */
export interface UnitChain {
	points: number[][];
	closed: boolean;
}

type MeshArrays = { vertices: Float32Array; indices: Uint16Array | Uint32Array };

/**
 * A unit mesh's feature edges as chains: an edge with one face, or between
 * two that turn by more than `creaseDeg`; joined through a point where only
 * two meet and turn by less than `joinDeg` (a cylinder's rim is one loop, a
 * box's twelve edges twelve chains). A ball and a cylinder's side keep none:
 * their outline turns with the view, and stays the edges' own.
 */
export function unitChains(mesh: MeshArrays, creaseDeg = 30, joinDeg = 25): UnitChain[] {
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
			let q = kept[k0][1];
			let kk = k0;
			points.push(kept[k0][0], q);
			for (;;) {
				const next = onward(q, kk);
				if (next === null || next === k0) break;
				used[next] = 1;
				const [a, b] = kept[next];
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

/**
 * A mesh's chains are worked out only up to this many triangles, and kept
 * only up to MESH_SEGMENTS segments: past either the mesh keeps the edges'
 * own whole lines (a sculpted mesh's creases are its every triangle, and
 * would be a stroke a pixel). The made shapes are far under both.
 */
export const MESH_TRIANGLES = 20000;
export const MESH_SEGMENTS = 2048;

/** Floats a segment of a shape's chains takes: see `Seg` in STROKES_WGSL. */
export const SEGMENT_FLOATS = 12;

/**
 * A shape's chains as the strokes read them: each segment its two ends
 * (unit space) with u along its chain at each, the chain's length in unit
 * space, whether it is a loop, its chain's place, and whether its chain is
 * one straight segment (which may join another part's: `strokeJoins`).
 */
export function segmentTable(chains: readonly UnitChain[]): Float32Array {
	const out: number[] = [];
	chains.forEach((chain, c) => {
		const pts = chain.points.slice();
		if (chain.closed) pts.push(pts[0]);
		const lengths = [0];
		for (let i = 1; i < pts.length; i++)
			lengths.push(lengths[i - 1] + Math.hypot(...pts[i].map((x, a) => x - pts[i - 1][a])));
		const whole = lengths[lengths.length - 1];
		if (whole <= 1e-9) return;
		const straight = !chain.closed && pts.length === 2 ? 1 : 0;
		for (let i = 1; i < pts.length; i++)
			out.push(
				...pts[i - 1],
				lengths[i - 1] / whole,
				...pts[i],
				lengths[i] / whole,
				whole,
				chain.closed ? 1 : 0,
				c,
				straight,
			);
	});
	return new Float32Array(out);
}

const chainsKept = new WeakMap<MeshArrays, UnitChain[]>();

/** A shape's chains, once a shape; none past MESH_TRIANGLES or MESH_SEGMENTS. */
export function chainsOf(mesh: MeshArrays): UnitChain[] {
	let chains = chainsKept.get(mesh);
	if (!chains) {
		chains = mesh.indices.length / 3 > MESH_TRIANGLES ? [] : unitChains(mesh);
		let segments = 0;
		for (const c of chains) segments += c.points.length - (c.closed ? 0 : 1);
		if (segments > MESH_SEGMENTS) chains = [];
		chainsKept.set(mesh, chains);
	}
	return chains;
}

// ---------------------------------------------------------------------------
// Joins: collinear edges of touching parts, one stroke.

/** A stroked part as the joins read it: its row's id, its axes with its size in them, its middle, its slot. */
export interface JoinPart {
	id: number;
	axes: ArrayLike<number>;
	at: ArrayLike<number>;
	slot: number;
	chains: readonly UnitChain[];
}

/** Floats a joined edge takes: u at its chain's start and end along the whole, the whole's length in studs, its seed. */
export const JOIN_FLOATS = 4;

/**
 * Edges that are one stroke: each part's straight chains in the place, by
 * the line they lie on and their look (slot), joined where they touch or
 * overlap (within a hundredth of a stud). An edge alone on its line is
 * left out. `at` gives a part's first entry in `table` by its id, one
 * entry (JOIN_FLOATS) for each of its chains, u under 0 for a chain not
 * joined.
 */
export function strokeJoins(parts: readonly JoinPart[]): {
	at: Map<number, number>;
	table: Float32Array;
	joined: number;
} {
	type Piece = { part: number; chain: number; t0: number; t1: number; flip: boolean };
	const lines = new Map<string, Piece[]>();
	const q = (v: number, step: number) => Math.round(v / step);
	parts.forEach((part, p) => {
		const ax = part.axes;
		const world = (u: number[]) => [
			part.at[0] + ax[0] * u[0] + ax[3] * u[1] + ax[6] * u[2],
			part.at[1] + ax[1] * u[0] + ax[4] * u[1] + ax[7] * u[2],
			part.at[2] + ax[2] * u[0] + ax[5] * u[1] + ax[8] * u[2],
		];
		part.chains.forEach((chain, c) => {
			if (chain.closed || chain.points.length !== 2) return;
			const a = world(chain.points[0]);
			const b = world(chain.points[1]);
			let d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
			const len = Math.hypot(d[0], d[1], d[2]);
			if (len < 1e-4) return;
			d = d.map((x) => x / len);
			// One way along each line: the first part of the direction that is not nought, rising.
			const k = Math.abs(d[0]) > 1e-4 ? 0 : Math.abs(d[1]) > 1e-4 ? 1 : 2;
			const flip = d[k] < 0;
			if (flip) d = d.map((x) => -x);
			const ta = a[0] * d[0] + a[1] * d[1] + a[2] * d[2];
			const tb = b[0] * d[0] + b[1] * d[1] + b[2] * d[2];
			// The line's nearest point to the origin, and its direction, rounded.
			const foot = [a[0] - d[0] * ta, a[1] - d[1] * ta, a[2] - d[2] * ta];
			const key = `${part.slot}|${q(d[0], 1e-3)},${q(d[1], 1e-3)},${q(d[2], 1e-3)}|${q(foot[0], 0.01)},${q(foot[1], 0.01)},${q(foot[2], 0.01)}`;
			let list = lines.get(key);
			if (!list) {
				list = [];
				lines.set(key, list);
			}
			list.push({ part: p, chain: c, t0: Math.min(ta, tb), t1: Math.max(ta, tb), flip });
		});
	});
	const at = new Map<number, number>();
	const entries: number[] = [];
	const entryOf = (p: number): number => {
		const id = parts[p].id;
		let base = at.get(id);
		if (base === undefined) {
			base = entries.length / JOIN_FLOATS;
			at.set(id, base);
			for (let c = 0; c < parts[p].chains.length; c++) entries.push(-1, -1, 0, 0);
		}
		return base;
	};
	let joined = 0;
	for (const [key, list] of lines) {
		if (list.length < 2) continue;
		list.sort((x, y) => x.t0 - y.t0);
		let from = 0;
		while (from < list.length) {
			let to = from + 1;
			let end = list[from].t1;
			while (to < list.length && list[to].t0 <= end + 0.01) {
				end = Math.max(end, list[to].t1);
				to++;
			}
			if (to - from > 1) {
				const start = list[from].t0;
				const whole = Math.max(end - start, 1e-4);
				// One seed for the whole: it tapers one way, as one stroke.
				const seed = fract(Math.sin(hashText(key) * 12.9898 + start * 78.233) * 43758.5453);
				for (let i = from; i < to; i++) {
					const piece = list[i];
					const u0 = (piece.t0 - start) / whole;
					const u1 = (piece.t1 - start) / whole;
					const base = (entryOf(piece.part) + piece.chain) * JOIN_FLOATS;
					// u along the chain's own way: from its first point to its second.
					entries[base] = piece.flip ? u1 : u0;
					entries[base + 1] = piece.flip ? u0 : u1;
					entries[base + 2] = whole;
					entries[base + 3] = seed;
					joined++;
				}
			}
			from = to;
		}
	}
	return { at, table: new Float32Array(entries), joined };
}

const fract = (x: number) => x - Math.floor(x);
function hashText(text: string): number {
	let h = 0;
	for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
	return (h >>> 0) / 4294967296;
}

/** Runs of instances, `[first, count, ...]`, both `a` and `b` hold; null for either is all of them. */
export function runsWithin(
	a: readonly number[] | null,
	b: readonly number[] | null,
): number[] | null {
	if (!a) return b ? [...b] : null;
	if (!b) return [...a];
	const out: number[] = [];
	let i = 0;
	let j = 0;
	while (i < a.length && j < b.length) {
		const from = Math.max(a[i], b[j]);
		const to = Math.min(a[i] + a[i + 1], b[j] + b[j + 1]);
		if (to > from) {
			const last = out.length - 2;
			if (last >= 0 && out[last] + out[last + 1] === from) out[last + 1] += to - from;
			else out.push(from, to - from);
		}
		if (a[i] + a[i + 1] < b[j] + b[j + 1]) i += 2;
		else j += 2;
	}
	return out;
}

// ---------------------------------------------------------------------------
// The shaders.

/**
 * What of sketchbook.ts's `Sketch` block the strokes read: its first
 * fields, in its order, so the page's own uniforms are bound as they are.
 */
const SKETCH_PREFIX = /* wgsl */ `
struct Sketch {
	inv: mat4x4f,
	eye: vec4f,
	sun: vec4f,
	// The output's size, then a depth's slope and base to one over a distance.
	size: vec4f,
	paper: vec4f,
	ink: vec4f,
	// Line width, wobble, creases, colour edges.
	line: vec4f,
	wash: vec4f,
	// Hatching, its spacing, bands, the creases' reach in studs.
	hatch: vec4f,
	// ..., pixels to one of a view 1080 high.
	fade: vec4f,
	style: vec4f,
	viewProj: mat4x4f,
}
struct Slot { ink: vec4f, style: vec4f, wash: vec4f, pen: vec4f, lines: vec4f, press: vec4f }
@group(0) @binding(0) var<uniform> sk: Sketch;
@group(0) @binding(1) var<uniform> slots: array<Slot, ${SKETCHBOOK_SLOTS}>;
`;

/**
 * The strokes: each segment of a part's chains a quad along its edge on
 * screen, as wide as the edges' line and the page's waver, past each end by
 * that and an overshoot where the end is the stroke's. Into a target
 * blended by max: red the share of the edges' line kept, green the share of
 * the pixel a stroke claims, blue the stroke's own ink.
 */
export const STROKES_WGSL = /* wgsl */ `${SKETCH_PREFIX}
struct Seg { a: vec4f, b: vec4f, c: vec4f }
// Each part's slot by its row's id (WebGpuView.drawSlots): 0 the page's.
@group(0) @binding(2) var<storage, read> slotOf: array<u32>;
// Each joined part's first entry in \`joins\`, plus one, by its row's id: 0 none.
@group(0) @binding(3) var<storage, read> joinAt: array<u32>;
// Per chain: u at its start and end along the whole, the whole's length in studs, its seed.
@group(0) @binding(4) var<storage, read> joins: array<vec4f>;
// The depth the edges kept, sample 0's, one a pixel; and the edges.
@group(0) @binding(5) var depthKept: texture_2d<f32>;
@group(0) @binding(6) var edgesIn: texture_2d<f32>;
@group(1) @binding(0) var<storage, read> segs: array<Seg>;

struct VIn {
	@location(2) c0: vec3f, @location(3) c1: vec3f, @location(4) c2: vec3f, @location(5) p: vec3f,
	@location(7) id: u32,
}
struct VOut {
	@builtin(position) pos: vec4f,
	// Each end on screen in pixels.
	@location(0) @interpolate(flat) ends: vec4f,
	// One over w at each end, u at each end.
	@location(1) @interpolate(flat) w: vec4f,
	// The claim's half width, the overshoot past the first end and past the second, the line's half width.
	@location(2) @interpolate(flat) wide: vec4f,
	// The whole's length in studs, its seed, whether a loop, how far past the creases' reach (1 the edges' own line).
	@location(3) @interpolate(flat) more: vec4f,
	@location(4) @interpolate(flat) slot: u32,
}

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
/** The edges' own reach in pixels: their taps this far out, their lines about twice it wide. */
fn reach() -> f32 { return max(1.0, round(sk.line.x * sk.fade.w * 0.5)); }
fn claimHalf() -> f32 { return reach() * 2.0 + 2.0 + sk.fade.w; }

fn culled() -> VOut {
	var out: VOut;
	out.pos = vec4f(2.0, 2.0, 0.5, 1.0);
	return out;
}

@vertex fn vsStroke(v: VIn, @builtin(vertex_index) vi: u32) -> VOut {
	var slot = 0u;
	if (v.id < arrayLength(&slotOf)) { slot = slotOf[v.id] & 255u; }
	if (slot >= ${SKETCHBOOK_SLOTS}u) { return culled(); }
	let st = slots[slot];
	if (st.press.z < 0.5) { return culled(); }
	let s = segs[vi / 6u];
	let m = mat3x3f(v.c0, v.c1, v.c2);
	let wa = m * s.a.xyz + v.p;
	let wb = m * s.b.xyz + v.p;
	var ua = s.a.w;
	var ub = s.b.w;
	let unitLen = max(length(s.b.xyz - s.a.xyz), 1e-6);
	var studs = s.c.x * length(wb - wa) / unitLen;
	let chain = u32(s.c.z + 0.5);
	var seed = hashS(vec2f(f32(v.id) * 1.37, f32(chain) * 3.1 + 0.7));
	if (s.c.w > 0.5 && v.id < arrayLength(&joinAt)) {
		let base = joinAt[v.id];
		if (base > 0u) {
			let j = joins[base - 1u + chain];
			if (j.x >= 0.0) {
				ua = j.x;
				ub = j.y;
				studs = j.z;
				seed = j.w;
			}
		}
	}
	var ca = sk.viewProj * vec4f(wa, 1.0);
	var cb = sk.viewProj * vec4f(wb, 1.0);
	let near = 0.05;
	if (ca.w < near && cb.w < near) { return culled(); }
	// Past the creases' reach a line is the edges' own: the strokes let go of it over the last quarter.
	let far = smoothstep(0.75, 1.0, min(ca.w, cb.w) / max(sk.hatch.w, 1.0));
	if (far >= 1.0) { return culled(); }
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
	let pa = vec2f((ca.x / ca.w * 0.5 + 0.5) * sk.size.x, (0.5 - ca.y / ca.w * 0.5) * sk.size.y);
	let pb = vec2f((cb.x / cb.w * 0.5 + 0.5) * sk.size.x, (0.5 - cb.y / cb.w * 0.5) * sk.size.y);
	let d = pb - pa;
	let len = length(d);
	// The whole edge's length on screen: an edge a few pixels long has no length to shape.
	let edgePx = len / max(abs(ub - ua), 1e-4);
	if (edgePx < 6.0) { return culled(); }
	let dir = select(vec2f(1.0, 0.0), d / max(len, 1e-6), len > 1e-4);
	let n = vec2f(-dir.y, dir.x);
	let halfW = claimHalf();
	// An overshoot in pixels of a view 1080 high, never past a quarter of the
	// edge on screen, and only at an end that is the stroke's own.
	let closed = s.c.y > 0.5;
	let over = select(min(st.lines.w * sk.fade.w, edgePx * 0.25), 0.0, closed);
	let overA = select(0.0, over, min(ua, 1.0 - ua) < 1e-4);
	let overB = select(0.0, over, min(ub, 1.0 - ub) < 1e-4);
	let corner = vi % 6u;
	let end = corner == 1u || corner == 2u || corner == 4u;
	let side = select(-1.0, 1.0, corner == 2u || corner == 4u || corner == 5u);
	let q = select(pa - dir * (halfW + overA), pb + dir * (halfW + overB), end) + n * side * halfW;
	var out: VOut;
	out.pos = vec4f(q.x / sk.size.x * 2.0 - 1.0, 1.0 - q.y / sk.size.y * 2.0, 0.5, 1.0);
	out.ends = vec4f(pa, pb);
	out.w = vec4f(1.0 / ca.w, 1.0 / cb.w, ua, ub);
	out.wide = vec4f(halfW, overA, overB, reach() * 0.95);
	out.more = vec4f(studs, seed, select(0.0, 1.0, closed), far);
	out.slot = slot;
	return out;
}

/** One over the place's distance along the view at a pixel; 0 for the sky. */
fn sceneNear(px: vec2f) -> f32 {
	let most = vec2i(textureDimensions(depthKept)) - 1;
	let d = textureLoad(depthKept, clamp(vec2i(px), vec2i(0), most), 0).r;
	return select(d * sk.size.z + sk.size.w, 0.0, d <= 0.0);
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

/**
 * A line's shape at u along its edge. x: the share of the edges' line kept.
 * y: how wide the line's own ink is, in its half widths (0, none: a stroke
 * lays its own only where a wet brush pools). \`lenPx\` the edge's length
 * on screen; \`t\` pixels across from its middle.
 */
fn shapeOf(u: f32, lenPx: f32, lenStuds: f32, st: Slot, seed: f32, t: f32, closed: bool) -> vec2f {
	let extent = st.lines.x;
	let fadeKind = i32(st.lines.y + 0.5);
	let fl = max(st.lines.z, 1e-3);
	let pressure = i32(st.press.x + 0.5);
	let brush = i32(st.press.y + 0.5);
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
			keep *= smoothstep(0.0, fl, abs(2.0 * vc - 1.0));
		}
		if (pressure == 1) {
			keep *= 1.0 - 0.88 * smoothstep(0.25, 1.0, along);
		} else if (pressure == 2) {
			keep *= 0.3 + 0.7 * sin(3.14159265 * vc);
		}
	}
	if (brush == 1) {
		// Dry: the brush runs out along the stroke, leaving streaks along it.
		let studs = u * lenStuds;
		let perStud = lenPx / max(lenStuds, 1e-4);
		let n = alongNoise(studs + seed * 91.0, perStud, 26.0 * sk.fade.w, t * 0.8 + seed * 37.0) * 0.7
			+ alongNoise(studs, perStud, 7.0 * sk.fade.w, t * 1.84 + 11.0) * 0.3;
		let dry = mix(0.18, 0.62, along);
		keep *= smoothstep(dry - 0.08, dry + 0.08, n);
	} else if (brush == 2 && !closed) {
		// Wet: ink pools where the brush lands and lifts, a blot wider than the line.
		let px = vc * lenPx;
		let fromEnd = min(px, lenPx - px);
		let pool = exp(-pow(fromEnd / (4.0 * sk.fade.w), 2.0));
		own = select(0.0, 1.0 + 1.6 * pool, pool > 0.2);
	}
	return vec2f(keep, own);
}

@fragment fn fsStroke(v: VOut) -> @location(0) vec4f {
	let st = slots[v.slot];
	// Where the edges drew nothing, a stroke changes nothing, but for ink of its own.
	let wet = st.press.y > 1.5;
	if (st.lines.w <= 0.0 && !wet && foundAt(v.pos.xy) < 0.002) {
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
	// A line is the nearer surface's of the two it parts, as the edges have
	// it: a stroke claims a pixel only where it is that surface, or one half
	// hidden behind another's outline would take that outline's line.
	let fp = v.pos.xy;
	let r = reach();
	let ownerNear = max(max(sceneNear(fp), max(sceneNear(fp + vec2f(r, 0.0)), sceneNear(fp - vec2f(r, 0.0)))), max(sceneNear(fp + vec2f(0.0, r)), sceneNear(fp - vec2f(0.0, r))));
	let owns = mix(v.w.x, v.w.y, sc) * 1.03 >= ownerNear;
	// u along the whole, the screen's share made the edge's.
	let tau = sc * v.w.y / max((1.0 - sc) * v.w.x + sc * v.w.y, 1e-12);
	let u = mix(v.w.z, v.w.w, tau);
	let lenPx = len / max(abs(v.w.w - v.w.z), 1e-4);
	let closed = v.more.z > 0.5;
	var shaped = shapeOf(u, lenPx, v.more.x, st, v.more.y, t, closed);
	// Toward the creases' reach, the edges' own line again.
	shaped = vec2f(mix(shaped.x, 1.0, v.more.w), shaped.y * (1.0 - v.more.w));
	let halfW = v.wide.x;
	let past = max(-sAlong, sAlong - 1.0) * len;
	// A claim reaches past an end by the claim's own half width: a corner's blot of line is the edge's.
	let claimed = (1.0 - smoothstep(halfW - 1.0, halfW, abs(t))) * (1.0 - smoothstep(halfW - 1.0, halfW, past));
	// Whether the edges drew a line here at all: a stroke adds ink only to a line they found.
	let found = max(max(foundAt(centre), foundAt(centre + n * r)), foundAt(centre - n * r));
	let confirm = smoothstep(0.08, 0.4, found);
	var own = 0.0;
	let lineHalf = v.wide.w;
	if (shaped.y > 0.0 && past <= 0.0) {
		let w = lineHalf * shaped.y;
		own = (1.0 - smoothstep(w - 0.7, w + 0.7, abs(t))) * confirm;
	}
	let overshoot = select(v.wide.z, v.wide.y, sAlong < 0.0) * (1.0 - v.more.w);
	if (overshoot > 0.0 && past > 0.0 && past < overshoot) {
		// Only an edge seen up to its corner runs on past it: one behind a face, whose end alone is seen, does not.
		let inside = select(1.0 - min(6.0 / len, 0.5), min(6.0 / len, 0.5), sAlong < 0.0);
		if (seenAt(inside, v.ends, v.w, n)) {
			// Past a corner the line runs on and lifts, thinning out.
			let w = lineHalf * sqrt(1.0 - past / overshoot);
			let endFound = select(foundAt(pb), foundAt(pa), sAlong < 0.0);
			let endKeep = shapeOf(select(v.w.w, v.w.z, sAlong < 0.0), lenPx, v.more.x, st, v.more.y, t, closed).x;
			own = max(own, (1.0 - smoothstep(w - 0.7, w + 0.7, abs(t))) * smoothstep(0.08, 0.4, max(endFound, confirm)) * endKeep);
		}
	}
	let mine = select(0.0, claimed, owns);
	return vec4f(select(0.0, shaped.x, mine > 0.0), mine, select(0.0, own, owns), 0.0);
}
`;

/**
 * The lines as the page reads them: the edges' own where no stroke claims
 * the pixel, scaled by the stroke's shape where one does, and the stroke's
 * own ink over both. The rest of the edges as they are.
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
	return vec4f(max(e.r * mix(1.0, s.r, s.g), s.b), e.gba);
}
`;

// ---------------------------------------------------------------------------
// On a device.

/** A draw's parts to stroke: its shape, its instances (rows as the scene has them), and the runs of them to draw. */
export interface StrokeDraw {
	mesh: MeshArrays;
	instances: GPUBuffer;
	/** `[first, count, ...]`; null for every instance (`count` of them). */
	runs: readonly number[] | null;
	count: number;
}

/** The strokes' targets for one size: the strokes, and the edges they shape. */
export interface StrokeTargets {
	strokes: GPUTexture;
	shaped: GPUTexture;
}

const TARGET = "rgba8unorm" as const;
/** GPUShaderStage's VERTEX and FRAGMENT; GPUBufferUsage's STORAGE and COPY_DST; GPUTextureUsage's RENDER_ATTACHMENT and TEXTURE_BINDING. */
const VERTEX = 0x1;
const FRAGMENT = 0x2;
const STORAGE = 0x80 | 0x08;
const UNIFORM = 0x40 | 0x08;
const DRAWN_AND_READ = 0x10 | 0x04;

export function strokeTargets(device: GPUDevice, width: number, height: number): StrokeTargets {
	const make = () =>
		device.createTexture({
			size: [Math.max(1, width), Math.max(1, height)],
			format: TARGET,
			usage: DRAWN_AND_READ,
		});
	return { strokes: make(), shaped: make() };
}

/** A shape's segments on the GPU: kept by what the shape is, so a scene drawn again makes none. */
interface ShapeSegments {
	buffer: GPUBuffer;
	group: GPUBindGroup;
	count: number;
}

/**
 * The strokes' pipelines, each shape's segments and the frame's parts'
 * joins, for one device. Built away from the frame (`build`).
 */
export class SketchStrokes {
	private readonly shapes = new Map<string, ShapeSegments | null>();
	private readonly shapeKeys = new WeakMap<MeshArrays, string>();
	private readonly slots: GPUBuffer;
	private joinAt: GPUBuffer;
	private joins: GPUBuffer;
	/** Segments drawn the last frame, for the view's stats. */
	segments = 0;

	static async build(device: GPUDevice): Promise<SketchStrokes> {
		const d = sketchStrokesDescribed(device);
		const [strokes, combine] = await Promise.all([
			device.createRenderPipelineAsync(d.strokes),
			device.createRenderPipelineAsync(d.combine),
		]);
		return new SketchStrokes(device, d, strokes, combine);
	}

	private constructor(
		private readonly device: GPUDevice,
		private readonly layouts: ReturnType<typeof sketchStrokesDescribed>,
		private readonly strokes: GPURenderPipeline,
		private readonly combine: GPURenderPipeline,
	) {
		this.slots = device.createBuffer({
			size: SKETCHBOOK_SLOTS * SKETCHBOOK_SLOT_FLOATS * 4,
			usage: UNIFORM,
		});
		this.joinAt = device.createBuffer({ size: 4, usage: STORAGE });
		this.joins = device.createBuffer({ size: 16, usage: STORAGE });
	}

	/** A shape's segments, made the first time it is stroked; null for one with none (a ball). */
	private shape(mesh: MeshArrays): ShapeSegments | null {
		let key = this.shapeKeys.get(mesh);
		if (key === undefined) {
			let sum = 0;
			const v = mesh.vertices;
			for (let i = 0; i < v.length; i += 7) sum += v[i] * (1 + (i % 13));
			key = `${v.length}:${mesh.indices.length}:${sum.toFixed(4)}`;
			this.shapeKeys.set(mesh, key);
		}
		if (this.shapes.has(key)) return this.shapes.get(key) ?? null;
		const table = segmentTable(chainsOf(mesh));
		const count = table.length / SEGMENT_FLOATS;
		let made: ShapeSegments | null = null;
		if (count > 0) {
			const buffer = this.device.createBuffer({ size: table.byteLength, usage: STORAGE });
			this.device.queue.writeBuffer(buffer, 0, table as Float32Array<ArrayBuffer>);
			made = {
				buffer,
				count,
				group: this.device.createBindGroup({
					layout: this.layouts.shapeLayout,
					entries: [{ binding: 0, resource: { buffer } }],
				}),
			};
		}
		this.shapes.set(key, made);
		return made;
	}

	/** The parts' joins (`strokeJoins`) as the strokes read them, given again whenever they change. */
	setJoins(joins: { at: Map<number, number>; table: Float32Array }): void {
		this.joinAt.destroy();
		this.joins.destroy();
		let top = 0;
		for (const id of joins.at.keys()) top = Math.max(top, id);
		const at = new Uint32Array(joins.at.size > 0 ? top + 1 : 1);
		for (const [id, base] of joins.at) at[id] = base + 1;
		const table = joins.table.length > 0 ? joins.table : new Float32Array(4);
		this.joinAt = this.device.createBuffer({ size: at.byteLength, usage: STORAGE });
		this.device.queue.writeBuffer(this.joinAt, 0, at);
		this.joins = this.device.createBuffer({ size: table.byteLength, usage: STORAGE });
		this.device.queue.writeBuffer(this.joins, 0, table as Float32Array<ArrayBuffer>);
	}

	/**
	 * The strokes of `draws` into `into.strokes`, then the edges they shape
	 * into `into.shaped`, which the page reads for its lines. `slotOf`: each
	 * part's slot by its row's id; `block`: the slots' settings.
	 */
	draw(
		encoder: GPUCommandEncoder,
		from: { edges: GPUTexture; depth: GPUTexture; uniforms: GPUBuffer },
		into: StrokeTargets,
		draws: readonly StrokeDraw[],
		slotOf: GPUBuffer,
		block: Float32Array,
		stamp?: GPURenderPassTimestampWrites,
		stampCombine?: GPURenderPassTimestampWrites,
	): GPUTextureView {
		const d = this.device;
		d.queue.writeBuffer(this.slots, 0, block as Float32Array<ArrayBuffer>);
		const group = d.createBindGroup({
			layout: this.layouts.frameLayout,
			entries: [
				{ binding: 0, resource: { buffer: from.uniforms } },
				{ binding: 1, resource: { buffer: this.slots } },
				{ binding: 2, resource: { buffer: slotOf } },
				{ binding: 3, resource: { buffer: this.joinAt } },
				{ binding: 4, resource: { buffer: this.joins } },
				{ binding: 5, resource: from.depth.createView() },
				{ binding: 6, resource: from.edges.createView() },
			],
		});
		const clear = { r: 0, g: 0, b: 0, a: 0 };
		const pass = encoder.beginRenderPass({
			colorAttachments: [
				{ view: into.strokes.createView(), clearValue: clear, loadOp: "clear", storeOp: "store" },
			],
			timestampWrites: stamp,
		});
		pass.setPipeline(this.strokes);
		pass.setBindGroup(0, group);
		let segments = 0;
		for (const draw of draws) {
			const shape = this.shape(draw.mesh);
			if (!shape) continue;
			pass.setBindGroup(1, shape.group);
			pass.setVertexBuffer(0, draw.instances);
			const vertices = shape.count * 6;
			if (!draw.runs) {
				pass.draw(vertices, draw.count);
				segments += shape.count * draw.count;
				continue;
			}
			for (let i = 0; i < draw.runs.length; i += 2) {
				pass.draw(vertices, draw.runs[i + 1], 0, draw.runs[i]);
				segments += shape.count * draw.runs[i + 1];
			}
		}
		pass.end();
		this.segments = segments;
		const shaped = into.shaped.createView();
		const combined = encoder.beginRenderPass({
			colorAttachments: [{ view: shaped, clearValue: clear, loadOp: "clear", storeOp: "store" }],
			timestampWrites: stampCombine,
		});
		combined.setPipeline(this.combine);
		combined.setBindGroup(
			0,
			d.createBindGroup({
				layout: this.layouts.combineLayout,
				entries: [
					{ binding: 0, resource: from.edges.createView() },
					{ binding: 1, resource: into.strokes.createView() },
				],
			}),
		);
		combined.draw(3);
		combined.end();
		return shaped;
	}

	destroy(): void {
		for (const shape of this.shapes.values()) shape?.buffer.destroy();
		this.shapes.clear();
		this.slots.destroy();
		this.joinAt.destroy();
		this.joins.destroy();
	}
}

/** The strokes' pipelines as described, with their groups' layouts said: the depth is 32-bit floats, which no sampler filters. */
function sketchStrokesDescribed(device: GPUDevice) {
	const d = device;
	const unfiltered = { sampleType: "unfilterable-float" as const };
	const frameLayout = d.createBindGroupLayout({
		entries: [
			{ binding: 0, visibility: VERTEX | FRAGMENT, buffer: {} },
			{ binding: 1, visibility: VERTEX | FRAGMENT, buffer: {} },
			{ binding: 2, visibility: VERTEX, buffer: { type: "read-only-storage" } },
			{ binding: 3, visibility: VERTEX, buffer: { type: "read-only-storage" } },
			{ binding: 4, visibility: VERTEX, buffer: { type: "read-only-storage" } },
			{ binding: 5, visibility: FRAGMENT, texture: unfiltered },
			{ binding: 6, visibility: FRAGMENT, texture: unfiltered },
		],
	});
	const shapeLayout = d.createBindGroupLayout({
		entries: [{ binding: 0, visibility: VERTEX, buffer: { type: "read-only-storage" } }],
	});
	const combineLayout = d.createBindGroupLayout({
		entries: [
			{ binding: 0, visibility: FRAGMENT, texture: unfiltered },
			{ binding: 1, visibility: FRAGMENT, texture: unfiltered },
		],
	});
	const strokes = d.createShaderModule({ code: STROKES_WGSL });
	const combine = d.createShaderModule({ code: COMBINE_WGSL });
	const max: GPUBlendComponent = { operation: "max", srcFactor: "one", dstFactor: "one" };
	return {
		frameLayout,
		shapeLayout,
		combineLayout,
		strokes: {
			layout: d.createPipelineLayout({ bindGroupLayouts: [frameLayout, shapeLayout] }),
			vertex: {
				module: strokes,
				entryPoint: "vsStroke",
				buffers: [
					{
						arrayStride: SCENE_STRIDE * 4,
						stepMode: "instance",
						attributes: [
							{ shaderLocation: 2, offset: 0, format: "float32x3" },
							{ shaderLocation: 3, offset: 12, format: "float32x3" },
							{ shaderLocation: 4, offset: 24, format: "float32x3" },
							{ shaderLocation: 5, offset: 36, format: "float32x3" },
							{ shaderLocation: 7, offset: 52, format: "uint32" },
						],
					},
				],
			},
			fragment: {
				module: strokes,
				entryPoint: "fsStroke",
				targets: [{ format: TARGET, blend: { color: max, alpha: max } }],
			},
			primitive: { topology: "triangle-list" },
		} satisfies GPURenderPipelineDescriptor,
		combine: {
			layout: d.createPipelineLayout({ bindGroupLayouts: [combineLayout] }),
			vertex: { module: combine, entryPoint: "vsFull" },
			fragment: { module: combine, entryPoint: "fsCombine", targets: [{ format: TARGET }] },
		} satisfies GPURenderPipelineDescriptor,
	};
}
