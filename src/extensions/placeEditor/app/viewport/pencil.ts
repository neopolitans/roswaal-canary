/**
 * Sketches in the view (`core/sketches/`): what both renderers are given of
 * them, in what order it is drawn, and the shaders it is drawn by.
 * `pencilGpu.ts` and `pencilGl.ts` draw it.
 *
 * It is laid over the finished picture, at the screen's own pixels: no light,
 * exposure or antialiasing of the place's reaches it, and a place with no
 * sketch shown builds nothing and draws nothing for one. The place's depth is
 * read for what stands before it, never written.
 *
 * A line is a row for each of its joints, and each two of them are one box in
 * which every pixel works out how far it is from the line itself: on a paper
 * in the paper's own flat, else on the screen. An edge is then as sharp from
 * an inch away as from across the street, at any slant.
 *
 * While a hand draws, the picture as it was is kept with all the rest of the
 * sketch on it (`PencilLook.keeps`), and only the line in hand is drawn anew
 * over it: that costs the same in any place, with three lines or three
 * thousand.
 */

import { JOINT } from "../../../../core/sketches/line.js";
import {
	LINE_KINDS,
	type LineKind,
	lineJoints,
	outOf,
	type Paper,
	type SketchLine,
} from "../../../../core/sketches/sketch.js";
import { type Mat4, multiply } from "./math.js";

/** Words a joint's row takes: the joint, its line's colour and kind, and what is beside it with how strong the line is. */
export const ROW = JOINT + 2;
/** What of a joint's neighbours are of its own line: the one before, the next, the one after that. */
const BEFORE = 1;
const AFTER = 2;
const NEXT = 4;

type Dye = Pick<SketchLine, "kind" | "colour" | "strong">;

/**
 * The joints of lines as a renderer takes them, one blank row before them and
 * two after: a box is drawn from four rows in turn. Only what is another than
 * the last time is written, from `from` on, which is all a renderer that had
 * `version` less one need send.
 */
export class LineRows {
	private data = new Float32Array(ROW * 64);
	private bytes = new Uint8Array(this.data.buffer);
	/** Boxes to draw: joints, the last of each line's drawn as nothing. */
	count = 0;
	version = 0;
	from = 0;
	/** The least and the most of its places, on its page. */
	readonly low = [0, 0, 0];
	readonly high = [0, 0, 0];
	private lines: readonly SketchLine[] = [];
	/** Where each of them starts, in joints, and where the next would. */
	private starts = [0];

	/** All there is to send: a row more at the head, two at the foot. */
	get rows(): Float32Array {
		return this.data.subarray(0, (this.count + 3) * ROW);
	}

	/** Holds `lines`. A line's own things never change, so those that lead both lists are left. */
	set(lines: readonly SketchLine[]): void {
		if (lines === this.lines) return;
		let same = 0;
		while (same < lines.length && same < this.lines.length && lines[same] === this.lines[same])
			same++;
		const start = this.starts[same];
		this.starts.length = same + 1;
		this.count = start;
		for (let i = same; i < lines.length; i++) {
			this.put(lineJoints(lines[i]), lines[i]);
			this.starts.push(this.count);
		}
		this.lines = lines;
		this.end(start);
	}

	/** Holds one line alone, by its joints: the one a hand is drawing. */
	only(runs: readonly Float32Array[], line: Dye): void {
		this.lines = [];
		this.starts = [0];
		this.count = 0;
		for (const joints of runs) this.put(joints, line);
		this.end(0);
	}

	private end(from: number): void {
		this.from = from;
		this.data.fill(0, (this.count + 1) * ROW, (this.count + 3) * ROW);
		this.version++;
		this.measure();
	}

	private put(joints: Float32Array, { kind, colour, strong }: Dye): void {
		const n = joints.length / JOINT;
		// One that ends where it begins goes on into itself there, by a row more at each end.
		const end = joints.length - JOINT;
		const loop = n > 3 && [0, 1, 2].every((a) => Math.abs(joints[a] - joints[end + a]) < 1e-5);
		const [first, last] = loop ? [-1, n] : [0, n - 1];
		const all = last - first + 1;
		const need = (this.count + all + 3) * ROW;
		if (need > this.data.length) {
			const larger = new Float32Array(Math.ceil(need * 1.6));
			larger.set(this.data.subarray(0, (this.count + 1) * ROW));
			this.data = larger;
			this.bytes = new Uint8Array(larger.buffer);
		}
		const { data, bytes } = this;
		const rgb = [1, 3, 5].map((i) => Number.parseInt(colour.slice(i, i + 2), 16));
		const k = LINE_KINDS.indexOf(kind as LineKind);
		for (let i = first; i <= last; i++) {
			const at = (this.count + 1 + i - first) * ROW;
			const from = i < 0 ? n - 2 : i === n ? 1 : i;
			for (let j = 0; j < JOINT; j++) data[at + j] = joints[from * JOINT + j];
			const b = (at + JOINT) * 4;
			bytes[b] = rgb[0];
			bytes[b + 1] = rgb[1];
			bytes[b + 2] = rgb[2];
			bytes[b + 3] = k;
			const own = i >= 0 && i < n - 1;
			bytes[b + 4] = own ? (i > first ? BEFORE : 0) | (i + 2 <= last ? AFTER : 0) | NEXT : 0;
			bytes[b + 5] = Math.round(strong * 255);
			bytes[b + 6] = bytes[b + 7] = 0;
		}
		this.count += all;
	}

	private measure(): void {
		const { data, low, high, count } = this;
		low.fill(Number.POSITIVE_INFINITY);
		high.fill(Number.NEGATIVE_INFINITY);
		for (let i = 1; i <= count; i++)
			for (let a = 0; a < 3; a++) {
				const v = data[i * ROW + a];
				if (v < low[a]) low[a] = v;
				if (v > high[a]) high[a] = v;
			}
	}
}

/** One page of a sketch, as it is drawn. */
export interface PencilPage {
	/** Lines are drawn in the air of it just now. */
	air?: boolean;
	paper: (Paper & { picked: boolean }) | null;
	rows: LineRows;
}

export interface PencilLook {
	/** Those that are shown. */
	pages: readonly PencilPage[];
	/** The line in hand, and the page it is on; with no rows, none. */
	live: { page: PencilPage; rows: LineRows } | null;
	/** The picture is kept under the line in hand: while a hand may draw. */
	keeps: boolean;
}

/** What a frame is drawn by. */
export interface PencilFrame {
	viewProj: ArrayLike<number>;
	eye: readonly number[];
	/** The target's size, and the place's depth's, in pixels. */
	width: number;
	height: number;
	deepWidth: number;
	deepHeight: number;
	/** The target's pixels to one of CSS's. */
	ratio: number;
}

// -- in what order ---------------------------------------------------------------------

/** The most papers a part of the sketch is parted by: more is not drawn right where they all cross. */
const CUTS = 4;
/** How far past a paper it crosses another is drawn, studs, so that two that meet have no gap. */
const MEETS = 0.01;

/** A page, or the part of it on one side of others: what is on the near side of each of `cuts`, x, y, z and how far. */
export interface PencilPart {
	page: PencilPage;
	cuts: readonly (readonly number[])[];
	/** Its paper is there already, and only its lines are drawn. */
	bare?: true;
}

/** The line in hand, over all the rest. */
export const inHand = ({ live }: PencilLook): PencilPart[] =>
	live && live.rows.count > 0
		? [{ page: { ...live.page, rows: live.rows }, cuts: [], bare: true }]
		: [];

const dot3 = (a: readonly number[], b: readonly number[]): number =>
	a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** How far the nearest and the furthest of a paper's corners are along `n`. */
function reachOf({ at, right, up, size }: Paper, n: readonly number[]): [number, number] {
	const middle = dot3(at, n);
	const half = (Math.abs(dot3(right, n)) * size[0] + Math.abs(dot3(up, n)) * size[1]) / 2;
	return [middle - half, middle + half];
}

/** Whether nothing in the box is on the near side of a cut. */
const outside = ({ low, high }: LineRows, cuts: PencilPart["cuts"]): boolean =>
	cuts.some((cut) => {
		let most = 0;
		for (let a = 0; a < 3; a++) most += cut[a] * (cut[a] > 0 ? high[a] : low[a]);
		return most < cut[3];
	});

/**
 * The pages from the furthest to the nearest. Where two papers cross, each is
 * parted along the other, so front and side can stand in each other; and the
 * lines that lie in the place are parted by them all.
 */
export function inOrder(pages: readonly PencilPage[], eye: readonly number[]): PencilPart[] {
	const out: PencilPart[] = [];
	const loose = pages.filter(({ paper, rows }) => !paper && rows.count > 0);
	const go = (papers: readonly PencilPage[], cuts: readonly (readonly number[])[]) => {
		const [first, ...rest] = papers;
		if (!first?.paper) {
			for (const page of loose) if (!outside(page.rows, cuts)) out.push({ page, cuts });
			return;
		}
		const n = outOf(first.paper);
		const d = dot3(first.paper.at, n);
		const front: PencilPage[] = [];
		const back: PencilPage[] = [];
		for (const page of rest) {
			const [low, high] = reachOf(page.paper as Paper, n);
			if (high > d + MEETS) front.push(page);
			if (low < d - MEETS || high <= d + MEETS) back.push(page);
		}
		const before = [...n, d];
		const behind = [...n.map((v) => -v), -d];
		const faces = dot3(eye, n) >= d;
		const part = (side: readonly number[]) => [...cuts, side].slice(-CUTS);
		go(faces ? back : front, part(faces ? behind : before));
		out.push({ page: first, cuts: cuts.map(([x, y, z, w]) => [x, y, z, w - MEETS]) });
		go(faces ? front : back, part(faces ? before : behind));
	};
	go(
		pages.filter(({ paper }) => paper),
		[],
	);
	return out;
}

// -- a part's block --------------------------------------------------------------------

/** Floats of a part's block: two matrices, four vectors, and the cuts. 256 bytes, what a block's place is a whole number of. */
export const PENCIL_BLOCK = 64;
/** How much shows, behind what is in front of it, of a line in the place, and of one on the paper drawn on. */
const FAINT = 0.2;
const FAINT_OWN = 0.35;
/** And of those in the place while more are drawn in the air there, which often lie behind things. */
const FAINT_AIR = 0.55;

/** Its block, into `out` at `at`. */
export function pencilBlock(
	{ page, cuts }: PencilPart,
	frame: PencilFrame,
	out: Float32Array,
	at: number,
): void {
	const { paper, air } = page;
	const { viewProj: vp, eye } = frame;
	let own: Mat4 = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
	const n = paper && outOf(paper);
	if (paper && n) {
		const { at: o, right: r, up: u } = paper;
		own = new Float32Array([...r, 0, ...u, 0, ...n, 0, ...o, 1]);
	}
	const both = paper ? multiply(Float32Array.from(vp), own) : vp;
	for (let i = 0; i < 16; i++) {
		out[at + i] = both[i];
		out[at + 16 + i] = own[i];
	}
	// Pixels a stud is across, one stud off: the view's own angle, whatever way it looks.
	const pixels = (Math.hypot(vp[1], vp[5], vp[9]) * frame.height) / 2;
	const faces = paper && n ? dot3(eye, n) - dot3(paper.at, n) : 0;
	const away = paper ? Math.hypot(...eye.map((v, a) => v - paper.at[a])) : 1;
	out.set([eye[0], eye[1], eye[2], paper ? 0 : 1], at + 32);
	out.set([frame.width, frame.height, frame.deepWidth, frame.deepHeight], at + 36);
	const faint = paper ? (paper.picked ? FAINT_OWN : 0) : air ? FAINT_AIR : FAINT;
	out.set([pixels, faint, paper?.solid ?? 0, faces < 0 ? 0.9 : 1], at + 40);
	const [wide, high] = paper?.size ?? [0, 0];
	// How far past its edge a paper's box goes, for the edge itself to be smooth.
	const spare = ((away / pixels) * 4) / Math.max(0.05, Math.abs(faces) / (away || 1));
	// Less than nothing for the paper that is drawn on, whose edge is wider and lit.
	const edge = paper?.picked ? [2 * frame.ratio, -spare] : [frame.ratio, spare];
	out.set([wide / 2, high / 2, ...edge], at + 44);
	for (let i = 0; i < CUTS; i++) out.set(cuts[i] ?? [0, 0, 0, -1], at + 48 + i * 4);
}

// -- shaders -----------------------------------------------------------------------------

/** What the paper of a sheet looks like, its edge, and the edge of the one drawn on. */
const PAPER = [0.965, 0.955, 0.93];
const EDGE = [0.1, 0.11, 0.13, 0.3];
const PICKED = [0.42, 0.69, 0.93, 0.95];
const list = (v: readonly number[]) => v.map((x) => x.toFixed(4)).join(", ");

/**
 * The WebGPU shader. `samples`: the place's depth's. `deep` is a pixel's
 * depth in three parts, so that both a paper's, which is seen aslant, and a
 * line's box, which lies on the screen, give theirs: z and w of the clip, and
 * what both were divided by.
 */
export const pencilWgsl = (samples: number) => /* wgsl */ `
struct Part {
	vp: mat4x4f, world: mat4x4f, eye: vec4f, px: vec4f, look: vec4f, half: vec4f, cuts: array<vec4f, ${CUTS}>,
};
@group(0) @binding(0) var<uniform> P: Part;
@group(0) @binding(1) var place: ${samples > 1 ? "texture_depth_multisampled_2d" : "texture_depth_2d"};

fn cut(world: vec3f) -> bool {
	var out = false;
	for (var i = 0; i < ${CUTS}; i++) { out = out || dot(world, P.cuts[i].xyz) < P.cuts[i].w; }
	return out;
}
// How much of what is \`deep\` off shows past the place there: 1 before it. \`change\` is how much that differs a pixel.
fn shows(at: vec4f, deep: f32, change: f32) -> f32 {
	let there = textureLoad(place, vec2i(at.xy * P.px.zw / P.px.xy), 0);
	return clamp((deep - there) / max(change, 1e-7) + 0.5, 0.0, 1.0);
}
// A place drawn a little nearer the eye than it is: what lies on a wall is not lost in it.
fn nearer(world: vec3f) -> vec3f {
	let to = P.eye.xyz - world;
	let off = length(to);
	return world + to / max(off, 1e-6) * min(0.03 + 0.0009 * off, off * 0.5);
}

struct Row {
	@location(0) before: vec3f,
	@location(1) a: vec4f, @location(2) a2: vec3f, @location(6) dye: vec4u, @location(7) flags: vec4u,
	@location(3) b: vec4f, @location(4) b2: vec3f,
	@location(5) after: vec3f,
};
struct Line {
	@builtin(position) clip: vec4f,
	@location(0) q: vec2f, @location(1) deep: vec3f, @location(2) world: vec3f,
	@location(3) @interpolate(flat) A: vec4f, @location(4) @interpolate(flat) B: vec4f,
	@location(5) @interpolate(flat) J: vec4f, @location(6) @interpolate(flat) I: vec3f,
	@location(7) @interpolate(flat) L: vec4f, @location(8) @interpolate(flat) C: vec4f,
};
fn way(v: vec2f) -> vec2f { let l = length(v); return select(vec2f(0.0), v / max(l, 1e-20), l > 1e-9); }
// Where two pieces of a line meet: the line that parts them, and whether it also parts the inside of the bend.
fn joint(e: vec2f, d: vec2f, le: f32, l: f32, r: f32) -> vec3f {
	let c = dot(e, d);
	if (c < -0.7) { return vec3f(0.0); }
	let t = sqrt(max(0.0, (1.0 - c) / (1.0 + c)));
	return vec3f(way(e + d), select(0.0, 1.0, 2.0 * r * t < min(le, l)));
}
@vertex fn vsLine(r: Row, @builtin(vertex_index) i: u32) -> Line {
	var o: Line;
	o.clip = vec4f(2.0, 2.0, 2.0, 1.0);
	let u = vec2f(f32(i & 1u), f32((i >> 1u) & 1u) * 2.0 - 1.0);
	let f = r.flags.x;
	if ((f & ${NEXT}u) == 0u) { return o; }
	let loose = P.eye.w > 0.5;
	let ca = P.vp * vec4f(r.a.xyz, 1.0);
	let cb = P.vp * vec4f(r.b.xyz, 1.0);
	var a = r.a.xy; var b = r.b.xy; var z = r.before.xy; var c = r.after.xy;
	var ra = r.a.w; var rb = r.b.w; var fa = 1.0; var fb = 1.0; var scale = 1.0;
	if (loose) {
		if (ca.w < 0.05 || cb.w < 0.05) { return o; }
		let h = P.px.xy * 0.5;
		let cz = P.vp * vec4f(r.before, 1.0);
		let cc = P.vp * vec4f(r.after, 1.0);
		a = ca.xy / ca.w * h; b = cb.xy / cb.w * h;
		z = select(a, cz.xy / max(cz.w, 0.05) * h, cz.w > 0.05);
		c = select(b, cc.xy / max(cc.w, 0.05) * h, cc.w > 0.05);
		scale = P.look.x / ca.w; ra *= scale; rb *= P.look.x / cb.w;
	} else {
		// A pixel there, in studs, with something over for a paper seen aslant.
		fa = max(ca.w, 0.05) / P.look.x * 3.0; fb = max(cb.w, 0.05) / P.look.x * 3.0;
	}
	var d = b - a;
	let l = length(d);
	d = select(vec2f(1.0, 0.0), d / max(l, 1e-20), l > 1e-9);
	var ja = vec3f(0.0); var jb = vec3f(0.0);
	if ((f & ${BEFORE}u) != 0u) { ja = joint(way(a - z), d, length(a - z), l, ra); }
	if ((f & ${AFTER}u) != 0u) { jb = joint(d, way(c - b), l, length(c - b), rb); }
	o.J = vec4f(ja.xy, jb.xy);
	o.I = vec3f(ja.z, jb.z, scale);
	let wide = max(ra, rb) + 2.0 * max(fa, fb);
	let q = mix(a - d * (ra + 2.0 * fa), b + d * (rb + 2.0 * fb), u.x) + vec2f(-d.y, d.x) * wide * u.y;
	o.q = q;
	o.A = vec4f(a, ra, r.a2.x);
	o.B = vec4f(b, rb, r.b2.x);
	o.L = vec4f(r.a2.y, r.b2.y, r.a2.z, r.b2.z);
	o.C = vec4f(vec3f(r.dye.rgb) / 255.0, f32(r.flags.y) / 255.0);
	if (loose) {
		let e = clamp(select(0.0, dot(q - a, d) / max(l, 1e-6), l > 1e-6), -1.0, 2.0);
		let da = P.vp * vec4f(nearer(r.a.xyz), 1.0);
		let db = P.vp * vec4f(nearer(r.b.xyz), 1.0);
		o.deep = vec3f(mix(da.z / da.w, db.z / db.w, e), 1.0, 1.0);
		o.world = mix(r.a.xyz, r.b.xyz, u.x);
		o.clip = vec4f(q / (P.px.xy * 0.5), 0.0, 1.0);
	} else {
		o.world = (P.world * vec4f(q, 0.0, 1.0)).xyz;
		o.clip = P.vp * vec4f(q, 0.0, 1.0);
		// Beside its paper, which is as far off: not a hair behind it.
		let near = way3(P.world, nearer(o.world));
		let at = P.vp * vec4f(near, 1.0);
		o.deep = vec3f(at.z, at.w, 1.0);
	}
	return o;
}
// A place of the world as one of the page's: a paper's ways are square to each other and 1 long.
fn way3(m: mat4x4f, world: vec3f) -> vec3f {
	let v = world - m[3].xyz;
	return vec3f(dot(v, m[0].xyz), dot(v, m[1].xyz), dot(v, m[2].xyz));
}
fn hash(p: vec2u) -> u32 {
	var v = p * 1664525u + 1013904223u;
	v.x += v.y * 1664525u; v.y += v.x * 1664525u;
	v ^= v >> vec2u(16u);
	v.x += v.y * 1664525u; v.y += v.x * 1664525u;
	v ^= v >> vec2u(16u);
	return v.x;
}
fn cell(i: vec2f) -> f32 { return f32(hash(vec2u(vec2i(i) + vec2i(1048576))) & 65535u) / 65535.0; }
fn noise(p: vec2f) -> f32 {
	let i = floor(p);
	var f = p - i;
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(cell(i), cell(i + vec2f(1.0, 0.0)), f.x),
		mix(cell(i + vec2f(0.0, 1.0)), cell(i + vec2f(1.0, 1.0)), f.x), f.y);
}
fn tooth(p: vec2f) -> f32 {
	let q = mat2x2f(0.8, 0.6, -0.6, 0.8) * p;
	return 0.62 * noise(q) + 0.38 * noise(q * 2.17 + 31.7);
}
// The paper's tooth, as fine on the screen from near and from far: one size fades into the next.
fn grain(p: vec2f, ft: f32) -> f32 {
	let l = log2(max(ft, 1e-6) * 2.7);
	let f = floor(l);
	let s = exp2(-f);
	return mix(tooth(p * s), tooth(p * s * 0.5), l - f);
}
@fragment fn fsLine(v: Line) -> @location(0) vec4f {
	let gx = dpdx(v.q);
	let gy = dpdy(v.q);
	let deep = v.deep.x / v.deep.y;
	let change = fwidth(deep);
	let ab = v.B.xy - v.A.xy;
	let l2 = dot(ab, ab);
	let along = select(0.0, dot(v.q - v.A.xy, ab) / max(l2, 1e-20), l2 > 1e-14);
	let t = clamp(along, 0.0, 1.0);
	let eps = 0.04 * min(length(gx), length(gy));
	if (dot(v.J.xy, v.J.xy) > 0.0 && dot(v.q - v.A.xy, v.J.xy) < -eps && (v.I.x > 0.5 || along < 0.0)) { discard; }
	if (dot(v.J.zw, v.J.zw) > 0.0 && dot(v.q - v.B.xy, v.J.zw) > eps && (v.I.y > 0.5 || along > 1.0)) { discard; }
	if (cut(v.world)) { discard; }
	let g = v.q - (v.A.xy + ab * t);
	let d = length(g);
	let r = mix(v.A.z, v.B.z, t);
	let n = select(vec2f(0.0, 1.0), g / max(d, 1e-20), d > 1e-9);
	let ft = max(length(vec2f(dot(n, gx), dot(n, gy))), 1e-9);
	// No thinner than a pixel: fainter instead.
	let rr = max(r, 0.55 * ft);
	let fine = clamp(r / rr, 0.12, 1.0);
	let cover = clamp(0.5 + (rr - d) / ft, 0.0, 1.0);
	let strong = mix(v.A.w, v.B.w, t);
	let loose = P.eye.w > 0.5;
	let side = select(-d, d, dot(g, vec2f(-ab.y, ab.x)) > 0.0);
	let at = select(v.q, vec2f(mix(v.L.z, v.L.w, t), side / v.I.z), loose);
	let foot = select(max(length(gx), length(gy)), 1.0 / v.I.z, loose);
	// A pencil: the paper's tooth in it once it is wide enough to be seen, more of it the lighter it is pressed.
	let lean = mix(v.L.x, v.L.y, t);
	let u = d / rr;
	let k = smoothstep(1.0, 3.4, rr / ft);
	let bare = mix(0.5, smoothstep(0.2, 0.8, grain(at, foot)), k * (0.92 - 0.34 * lean));
	let p = strong * (1.0 - 0.4 * u * u * k);
	let soft = clamp(0.5 + (rr * 0.86 - d) / max(ft * 1.6, rr * 0.3), 0.0, 1.0);
	var a = mix(cover, soft, k) * clamp((p * 1.36 + 0.1 - bare) / mix(0.62, 0.46, p), 0.0, 1.0)
		* (0.42 + 0.6 * p) * mix(1.0, 0.6, lean);
	a *= v.C.w * fine;
	if (!loose) {
		let e = (P.half.xy - abs(v.q)) / max(vec2f(length(vec2f(gx.x, gy.x)), length(vec2f(gx.y, gy.y))), vec2f(1e-9));
		a *= clamp(0.5 + min(e.x, e.y), 0.0, 1.0);
	}
	a *= mix(P.look.y, 1.0, shows(v.clip, deep, change));
	if (a <= 0.0025) { discard; }
	return vec4f(v.C.rgb * a, a);
}

struct Sheet {
	@builtin(position) clip: vec4f, @location(0) q: vec2f, @location(1) deep: vec2f, @location(2) world: vec3f,
};
@vertex fn vsSheet(@builtin(vertex_index) i: u32) -> Sheet {
	let corner = vec2f(f32(i & 1u), f32((i >> 1u) & 1u)) * 2.0 - 1.0;
	var o: Sheet;
	o.q = corner * (P.half.xy + vec2f(abs(P.half.w)));
	o.world = (P.world * vec4f(o.q, 0.0, 1.0)).xyz;
	o.clip = P.vp * vec4f(o.q, 0.0, 1.0);
	let at = P.vp * vec4f(way3(P.world, nearer(o.world)), 1.0);
	o.deep = at.zw;
	return o;
}
@fragment fn fsSheet(v: Sheet) -> @location(0) vec4f {
	let gx = dpdx(v.q);
	let gy = dpdy(v.q);
	let deep = v.deep.x / v.deep.y;
	let change = fwidth(deep);
	if (cut(v.world)) { discard; }
	let e = (P.half.xy - abs(v.q)) / max(vec2f(length(vec2f(gx.x, gy.x)), length(vec2f(gx.y, gy.y))), vec2f(1e-9));
	let inside = min(e.x, e.y);
	let edge = select(vec4f(${list(EDGE)}), vec4f(${list(PICKED)}), P.half.w < 0.0);
	let on = (1.0 - clamp(inside - P.half.z + 0.5, 0.0, 1.0)) * edge.a;
	let a = mix(P.look.z, 1.0, on);
	let c = mix(vec3f(${list(PAPER)}) * P.look.w * P.look.z, edge.rgb, on);
	return vec4f(c, a) * clamp(inside + 0.5, 0.0, 1.0) * shows(v.clip, deep, change);
}
`;

/** The kept picture under the line in hand: a pixel for a pixel. */
export const KEPT_WGSL = /* wgsl */ `
@group(0) @binding(0) var kept: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
	return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f {
	return textureLoad(kept, vec2i(at.xy), 0);
}
`;

/** The place's depth, a pixel for every so many: read back for what is drawn on a surface (deepShot.ts). */
export const deepWgsl = (samples: number) => /* wgsl */ `
@group(0) @binding(0) var place: ${samples > 1 ? "texture_depth_multisampled_2d" : "texture_depth_2d"};
@group(0) @binding(1) var<uniform> scale: vec4f;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
	return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f {
	return vec4f(textureLoad(place, vec2i(at.xy * scale.xy), 0), 0.0, 0.0, 1.0);
}
`;

/** The block in GLSL: `pencilBlock`'s, a vector after a vector. */
const GLSL_BLOCK = `
uniform vec4 part[${PENCIL_BLOCK / 4}];
#define VP mat4(part[0], part[1], part[2], part[3])
#define WORLD mat4(part[4], part[5], part[6], part[7])
#define pEye part[8]
#define pPx part[9]
#define pLook part[10]
#define pHalf part[11]
`;
const GLSL_VERTEX = `
vec3 nearer(vec3 world) {
	vec3 to = pEye.xyz - world;
	float off = length(to);
	return world + to / max(off, 1e-6) * min(0.03 + 0.0009 * off, off * 0.5);
}
vec3 way3(vec3 world) {
	vec3 v = world - part[7].xyz;
	return vec3(dot(v, part[4].xyz), dot(v, part[5].xyz), dot(v, part[6].xyz));
}
`;
/** LOG_DEPTH: where depth is by the logarithm of distance, as webgl2.ts's shaders write it, and nearer is less. */
const GLSL_FRAGMENT = `
uniform highp sampler2D place;
uniform float logFar;
bool cut(vec3 world) {
	bool gone = false;
	for (int i = 0; i < ${CUTS}; i++) gone = gone || dot(world, part[12 + i].xyz) < part[12 + i].w;
	return gone;
}
float depthAt(vec3 deep) {
#ifdef LOG_DEPTH
	return -log2(1.0 + deep.y / deep.z) * logFar;
#else
	return deep.x / deep.y;
#endif
}
float shows(float deep, float change) {
	float there = texelFetch(place, ivec2(gl_FragCoord.xy * pPx.zw / pPx.xy), 0).r;
#ifdef LOG_DEPTH
	there = -there;
#endif
	return clamp((deep - there) / max(change, 1e-7) + 0.5, 0.0, 1.0);
}
`;

/** A line's shaders for WebGL2: `pencilWgsl`'s vsLine and fsLine. */
export const LINE_VS_GLSL = `#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec3 before; layout(location=1) in vec4 a_; layout(location=2) in vec3 a2;
layout(location=3) in vec4 b_; layout(location=4) in vec3 b2; layout(location=5) in vec3 after;
layout(location=6) in vec4 dye; layout(location=7) in vec4 flags;
${GLSL_BLOCK}
${GLSL_VERTEX}
out vec2 q; out vec3 deep; out vec3 world;
flat out vec4 A, B, J, L, C; flat out vec3 I;
vec2 way(vec2 v) { float l = length(v); return l > 1e-9 ? v / l : vec2(0.0); }
vec3 joint(vec2 e, vec2 d, float le, float l, float r) {
	float c = dot(e, d);
	if (c < -0.7) return vec3(0.0);
	float t = sqrt(max(0.0, (1.0 - c) / (1.0 + c)));
	return vec3(way(e + d), 2.0 * r * t < min(le, l) ? 1.0 : 0.0);
}
void main() {
	gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
	q = vec2(0.0); deep = vec3(1.0); world = vec3(0.0);
	A = B = J = L = C = vec4(0.0); I = vec3(0.0);
	vec2 u = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1) * 2.0 - 1.0);
	int f = int(flags.x + 0.5);
	if ((f & ${NEXT}) == 0) return;
	mat4 vp = VP;
	bool loose = pEye.w > 0.5;
	vec4 ca = vp * vec4(a_.xyz, 1.0), cb = vp * vec4(b_.xyz, 1.0);
	vec2 a = a_.xy, b = b_.xy, z = before.xy, c = after.xy;
	float ra = a_.w, rb = b_.w, fa = 1.0, fb = 1.0, scale = 1.0;
	if (loose) {
		if (ca.w < 0.05 || cb.w < 0.05) return;
		vec2 h = pPx.xy * 0.5;
		vec4 cz = vp * vec4(before, 1.0), cc = vp * vec4(after, 1.0);
		a = ca.xy / ca.w * h; b = cb.xy / cb.w * h;
		z = cz.w > 0.05 ? cz.xy / cz.w * h : a;
		c = cc.w > 0.05 ? cc.xy / cc.w * h : b;
		scale = pLook.x / ca.w; ra *= scale; rb *= pLook.x / cb.w;
	} else {
		fa = max(ca.w, 0.05) / pLook.x * 3.0; fb = max(cb.w, 0.05) / pLook.x * 3.0;
	}
	vec2 d = b - a;
	float l = length(d);
	d = l > 1e-9 ? d / l : vec2(1.0, 0.0);
	vec3 ja = (f & ${BEFORE}) != 0 ? joint(way(a - z), d, length(a - z), l, ra) : vec3(0.0);
	vec3 jb = (f & ${AFTER}) != 0 ? joint(d, way(c - b), l, length(c - b), rb) : vec3(0.0);
	J = vec4(ja.xy, jb.xy);
	I = vec3(ja.z, jb.z, scale);
	float wide = max(ra, rb) + 2.0 * max(fa, fb);
	q = mix(a - d * (ra + 2.0 * fa), b + d * (rb + 2.0 * fb), u.x) + vec2(-d.y, d.x) * wide * u.y;
	A = vec4(a, ra, a2.x);
	B = vec4(b, rb, b2.x);
	L = vec4(a2.y, b2.y, a2.z, b2.z);
	C = vec4(dye.rgb / 255.0, flags.y / 255.0);
	if (loose) {
		float e = clamp(l > 1e-6 ? dot(q - a, d) / l : 0.0, -1.0, 2.0);
		vec4 da = vp * vec4(nearer(a_.xyz), 1.0), db = vp * vec4(nearer(b_.xyz), 1.0);
		deep = vec3(mix(da.z / da.w, db.z / db.w, e), 1.0, mix(1.0 / da.w, 1.0 / db.w, e));
		world = mix(a_.xyz, b_.xyz, u.x);
		gl_Position = vec4(q / (pPx.xy * 0.5), 0.0, 1.0);
	} else {
		world = (WORLD * vec4(q, 0.0, 1.0)).xyz;
		gl_Position = vp * vec4(q, 0.0, 1.0);
		vec4 at = vp * vec4(way3(nearer(world)), 1.0);
		deep = vec3(at.zw, 1.0);
	}
}`;

export const LINE_FS_GLSL = `#version 300 es
precision highp float;
precision highp int;
in vec2 q; in vec3 deep; in vec3 world;
flat in vec4 A, B, J, L, C; flat in vec3 I;
out vec4 o;
${GLSL_BLOCK}
${GLSL_FRAGMENT}
uint hash(uvec2 v) {
	v = v * 1664525u + 1013904223u;
	v.x += v.y * 1664525u; v.y += v.x * 1664525u;
	v ^= v >> 16u;
	v.x += v.y * 1664525u; v.y += v.x * 1664525u;
	v ^= v >> 16u;
	return v.x;
}
float cell(vec2 i) { return float(hash(uvec2(ivec2(i) + ivec2(1048576))) & 65535u) / 65535.0; }
float noise(vec2 p) {
	vec2 i = floor(p), f = p - i;
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(cell(i), cell(i + vec2(1.0, 0.0)), f.x),
		mix(cell(i + vec2(0.0, 1.0)), cell(i + vec2(1.0, 1.0)), f.x), f.y);
}
float tooth(vec2 p) {
	p = mat2(0.8, 0.6, -0.6, 0.8) * p;
	return 0.62 * noise(p) + 0.38 * noise(p * 2.17 + 31.7);
}
float grain(vec2 p, float ft) {
	float l = log2(max(ft, 1e-6) * 2.7), f = floor(l), s = exp2(-f);
	return mix(tooth(p * s), tooth(p * s * 0.5), l - f);
}
void main() {
	vec2 gx = dFdx(q), gy = dFdy(q);
	float far = depthAt(deep), change = fwidth(far);
	vec2 ab = B.xy - A.xy;
	float l2 = dot(ab, ab), along = l2 > 1e-14 ? dot(q - A.xy, ab) / l2 : 0.0, t = clamp(along, 0.0, 1.0);
	float eps = 0.04 * min(length(gx), length(gy));
	if (dot(J.xy, J.xy) > 0.0 && dot(q - A.xy, J.xy) < -eps && (I.x > 0.5 || along < 0.0)) discard;
	if (dot(J.zw, J.zw) > 0.0 && dot(q - B.xy, J.zw) > eps && (I.y > 0.5 || along > 1.0)) discard;
	if (cut(world)) discard;
	vec2 g = q - (A.xy + ab * t);
	float d = length(g), r = mix(A.z, B.z, t);
	vec2 n = d > 1e-9 ? g / d : vec2(0.0, 1.0);
	float ft = max(length(vec2(dot(n, gx), dot(n, gy))), 1e-9);
	float rr = max(r, 0.55 * ft), fine = clamp(r / rr, 0.12, 1.0);
	float cover = clamp(0.5 + (rr - d) / ft, 0.0, 1.0), strong = mix(A.w, B.w, t);
	bool loose = pEye.w > 0.5;
	float side = dot(g, vec2(-ab.y, ab.x)) > 0.0 ? d : -d;
	vec2 at = loose ? vec2(mix(L.z, L.w, t), side / I.z) : q;
	float foot = loose ? 1.0 / I.z : max(length(gx), length(gy));
	float lean = mix(L.x, L.y, t), u = d / rr, k = smoothstep(1.0, 3.4, rr / ft);
	float bare = mix(0.5, smoothstep(0.2, 0.8, grain(at, foot)), k * (0.92 - 0.34 * lean));
	float p = strong * (1.0 - 0.4 * u * u * k);
	float soft = clamp(0.5 + (rr * 0.86 - d) / max(ft * 1.6, rr * 0.3), 0.0, 1.0);
	float a = mix(cover, soft, k) * clamp((p * 1.36 + 0.1 - bare) / mix(0.62, 0.46, p), 0.0, 1.0)
		* (0.42 + 0.6 * p) * mix(1.0, 0.6, lean);
	a *= C.w * fine;
	if (!loose) {
		vec2 e = (pHalf.xy - abs(q)) / max(vec2(length(vec2(gx.x, gy.x)), length(vec2(gx.y, gy.y))), vec2(1e-9));
		a *= clamp(0.5 + min(e.x, e.y), 0.0, 1.0);
	}
	a *= mix(pLook.y, 1.0, shows(far, change));
	if (a <= 0.0025) discard;
	o = vec4(C.rgb * a, a);
}`;

/** A paper's shaders: vsSheet and fsSheet. */
export const SHEET_VS_GLSL = `#version 300 es
precision highp float;
precision highp int;
${GLSL_BLOCK}
${GLSL_VERTEX}
out vec2 q; out vec3 deep; out vec3 world;
void main() {
	vec2 corner = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)) * 2.0 - 1.0;
	q = corner * (pHalf.xy + vec2(abs(pHalf.w)));
	world = (WORLD * vec4(q, 0.0, 1.0)).xyz;
	gl_Position = VP * vec4(q, 0.0, 1.0);
	vec4 at = VP * vec4(way3(nearer(world)), 1.0);
	deep = vec3(at.zw, 1.0);
}`;
export const SHEET_FS_GLSL = `#version 300 es
precision highp float;
precision highp int;
in vec2 q; in vec3 deep; in vec3 world;
out vec4 o;
${GLSL_BLOCK}
${GLSL_FRAGMENT}
void main() {
	vec2 gx = dFdx(q), gy = dFdy(q);
	float far = depthAt(deep), change = fwidth(far);
	if (cut(world)) discard;
	vec2 e = (pHalf.xy - abs(q)) / max(vec2(length(vec2(gx.x, gy.x)), length(vec2(gx.y, gy.y))), vec2(1e-9));
	float from = min(e.x, e.y);
	vec4 edge = pHalf.w < 0.0 ? vec4(${list(PICKED)}) : vec4(${list(EDGE)});
	float on = (1.0 - clamp(from - pHalf.z + 0.5, 0.0, 1.0)) * edge.a;
	vec3 c = mix(vec3(${list(PAPER)}) * pLook.w * pLook.z, edge.rgb, on);
	o = vec4(c, mix(pLook.z, 1.0, on)) * clamp(from + 0.5, 0.0, 1.0) * shows(far, change);
}`;
/** The kept picture's: KEPT_WGSL's. */
export const KEPT_VS_GLSL = `#version 300 es
void main() {
	gl_Position = vec4(float((gl_VertexID << 1) & 2) * 2.0 - 1.0, float(gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0);
}`;
export const KEPT_FS_GLSL = `#version 300 es
precision highp float;
uniform sampler2D kept;
out vec4 o;
void main() { o = vec4(texelFetch(kept, ivec2(gl_FragCoord.xy), 0).rgb, 1.0); }`;
/** And the place's depth's, deepWgsl's: its number's own bytes as a colour, which every device reads back. */
export const DEEP_FS_GLSL = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D place;
uniform vec2 scale;
out vec4 o;
void main() {
	uint bits = floatBitsToUint(texelFetch(place, ivec2(gl_FragCoord.xy * scale), 0).r);
	o = vec4(uvec4(bits, bits >> 8u, bits >> 16u, bits >> 24u) & 255u) / 255.0;
}`;
