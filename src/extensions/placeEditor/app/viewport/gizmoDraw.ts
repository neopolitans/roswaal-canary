/**
 * How the marks over a place are drawn: the tools' handles, the outline round
 * what is picked, and the lines of Attachments, constraints and lights.
 * What both renderers share is here; gizmosGpu.ts and gizmosGl.ts draw it.
 *
 * They are drawn last, over the finished picture, in their own colours: no
 * light, fog, exposure, tone mapping or glow reaches them. Each has a thin
 * edge, dark unless Settings say otherwise (GizmoPalette.edge), so it reads
 * on snow and on night alike, and is measured in CSS
 * pixels, so a line is as wide on a phone as on a desktop. What is in front
 * of the place is drawn whole, and what is behind part of it fainter.
 *
 * It is all geometry, kept to the pixels the marks cover: the edge round a
 * handle is the handle's own shape grown and drawn inside out, and a line is
 * a band with its edge in it. Nothing full-screen, and nothing read back from
 * the picture. (Until 1.1.0-rc.33 a handle was 60% opaque, held or not, and
 * a line one device pixel wide with no edge.)
 *
 * The handles are drawn twice: first where they are, against the place's
 * depth, opaque, which leaves their own depth there; then all of them pulled
 * to the front of the depth range, faint, which shows what is hidden and
 * leaves what was drawn as it was. Nearest first (handles.ts), so a faint
 * one never shows through a nearer.
 */

import { SCENE_STRIDE } from "../../core/scene.js";
import type { GizmoEdge } from "../../gizmoColours.js";

/**
 * How much of a line shows where the place is in front of it; of a handle,
 * which is worked by and may be inside a part, as Tiled Duplicates' Gap is in
 * the first copy; and of one under the pointer or held.
 */
export const GIZMO_BEHIND = 0.42;
export const HANDLE_BEHIND = 0.62;
export const HOT_BEHIND = 0.9;
/** The edge, in CSS pixels on each side, and how much of it shows. */
export const GIZMO_EDGE = 0.75;
export const GIZMO_EDGE_ALPHA = 0.8;
/**
 * The relative luminance past which a handle is white, and has its edge where
 * Settings say none: held, over snow, there would be nothing to see of it.
 */
export const GIZMO_WHITE = 0.8;
/** The edge round a handle, at most this share of how thick the handle is on the screen. */
const EDGE_SHARE = 0.35;
/** How wide a line of an Attachment, a constraint or a light is, in CSS pixels, without its edge. */
export const GIZMO_LINE = 1.75;
/** An outline that is not the selection's own (what the pointer is over, a copy not made yet), times its width. */
export const GIZMO_FAINT_WIDTH = 0.6;

/** Floats a line has: each end's x, y, z, r, g, b (gizmos.ts's Lines). */
export const LINE_FLOATS = 12;

/** What a frame gives the marks. */
export interface GizmoFrame {
	viewProj: Float32Array;
	eye: readonly number[];
	/** How much of a line's pull towards the eye there is, where the eye is put further back than it stands: 1 without. */
	pull?: number;
	/** The canvas, in its own pixels, and how many of them a CSS pixel is. */
	width: number;
	height: number;
	ratio: number;
	/** The outline's width, in CSS pixels. */
	outline: number;
	/** The edge: the palette's. */
	edge: GizmoEdge;
}

/** The edge in canvas pixels: 0 for none, and never so little that it comes and goes along a mark. */
export const gizmoEdge = (edge: GizmoEdge, ratio: number): number =>
	edge.wide > 0 ? Math.max(GIZMO_EDGE, GIZMO_EDGE * edge.wide * ratio) : 0;

/**
 * One over the depth the nearest of `rows` stands at, 0 for none: the handles
 * pulled to the front are spread by it over the tenth of the range they have.
 * By their own depth, a thousandth of it and less, a shaft and its edge came
 * out the same once far enough off.
 */
export function handlesNearest(rows: Iterable<Float32Array>, viewProj: ArrayLike<number>): number {
	const m = viewProj;
	let near = 0;
	for (const data of rows)
		for (let i = 9; i < data.length; i += SCENE_STRIDE) {
			const [x, y, z] = [data[i], data[i + 1], data[i + 2]];
			const w = m[3] * x + m[7] * y + m[11] * z + m[15];
			if (w > 0) near = Math.max(near, (m[2] * x + m[6] * y + m[10] * z + m[14]) / w);
		}
	return near > 0 ? 1 / near : 0;
}

/** Floats in the marks' uniform block: a matrix and five vec4s. */
export const GIZMO_BLOCK = 36;

/** The scale up of a view 70° high, which a line's pull towards the camera is for: see `gizmoBlock`. */
const USUAL_SCALE = 1 / Math.tan((35 * Math.PI) / 180);

/**
 * The block: viewProj; the eye, and the edge's width; the canvas's width and
 * height, and half the outline's and half a line's width; all in canvas
 * pixels, a line and an edge never under one. Then how much of a line's pull
 * towards the camera is taken: less where the view is narrower, as it stands
 * further off (Isolate's flat view, 16 times), and a share of that distance
 * would bring a line through the piece it is behind. And one over the depth
 * of the nearest handle: see `handlesNearest`; and the edge a white handle
 * has where there is none (GIZMO_WHITE). Last the edge's colour and
 * where it turns, and the other colour and which way (GizmoEdge).
 */
export function gizmoBlock(
	f: GizmoFrame,
	handles: Iterable<Float32Array>,
	out = new Float32Array(GIZMO_BLOCK),
): Float32Array {
	out.set(f.viewProj);
	out.set([f.eye[0], f.eye[1], f.eye[2], gizmoEdge(f.edge, f.ratio)], 16);
	out.set(
		[f.width, f.height, (f.outline * f.ratio) / 2, Math.max(1, GIZMO_LINE * f.ratio) / 2],
		20,
	);
	// The matrix's second row is the view's way up times its scale.
	out[24] =
		Math.min(1, USUAL_SCALE / Math.hypot(f.viewProj[1], f.viewProj[5], f.viewProj[9])) *
		(f.pull ?? 1);
	out[25] = handlesNearest(handles, f.viewProj);
	out[26] = Math.max(GIZMO_EDGE, GIZMO_EDGE * f.ratio);
	out.set([...f.edge.colour, f.edge.turn, ...f.edge.other, f.edge.side], 28);
	return out;
}

/**
 * WebGPU's shaders. What a draw does is in the overrides, a pipeline each:
 * EDGE, the edge rather than the mark; FRONT, a handle pulled to the
 * front of the depth; SHOWN, how much of it shows.
 */
export const GIZMO_WGSL = /* wgsl */ `
struct Marks { viewProj: mat4x4f, eye: vec4f, px: vec4f, pull: vec4f, rim: vec4f, other: vec4f };
@group(0) @binding(0) var<uniform> g: Marks;
override EDGE = false;
override FRONT = false;
override SHOWN = 1.0;
// The edge's colour round a mark of c: gizmoColours.ts's gizmoEdgeOf.
fn lightOf(c: vec3f) -> f32 { return dot(pow(c, vec3f(2.2)), vec3f(0.2126, 0.7152, 0.0722)); }
fn rimOf(c: vec3f) -> vec3f {
	return select(g.rim.rgb, g.other.rgb, (lightOf(c) - g.rim.w) * g.other.w > 0.0);
}
// A handle's edge: less round a thin one, and more round a held one, whose alpha says so.
fn rimWide(across: vec3f, w: f32, c: vec4f) -> f32 {
	var own = g.eye.w;
	if (own <= 0.0) {
		if (lightOf(c.rgb) < ${GIZMO_WHITE}) { return 0.0; }
		own = g.pull.z;
	}
	let up = length(vec3f(g.viewProj[0].y, g.viewProj[1].y, g.viewProj[2].y));
	let thick = length(across) * up / w * g.px.y * 0.5;
	return min(own + 0.25, max(1.0, thick * ${EDGE_SHARE})) * select(1.0, 2.0, c.a < 0.99);
}

struct HIn {
	@location(0) pos: vec3f, @location(1) nrm: vec3f,
	@location(2) c0: vec3f, @location(3) c1: vec3f, @location(4) c2: vec3f, @location(5) p: vec3f,
	@location(6) colour: vec4f,
};
struct HOut { @builtin(position) clip: vec4f, @location(0) colour: vec4f, @location(1) normal: vec3f };
fn safeUnit(v: vec3f) -> vec3f { return v / max(length(v), 1e-20); }
@vertex fn vsHandle(v: HIn) -> HOut {
	let at = mat3x3f(v.c0, v.c1, v.c2) * v.pos + v.p;
	let n = safeUnit(v.c0 * (v.nrm.x / dot(v.c0, v.c0)) + v.c1 * (v.nrm.y / dot(v.c1, v.c1)) + v.c2 * (v.nrm.z / dot(v.c2, v.c2)));
	var o: HOut;
	o.clip = g.viewProj * vec4f(at, 1.0);
	if (EDGE && any(v.nrm != vec3f(0.0))) {
		// Out as the screen has it, the edge's width (handles.ts's handleEdgeMesh).
		let to = g.viewProj * vec4f(n, 0.0);
		let way = (to.xy * o.clip.w - o.clip.xy * to.w) * g.px.xy;
		let far = length(way);
		if (far > 1e-9) {
			let wide = rimWide(v.c1, o.clip.w, v.colour);
			o.clip = vec4f(o.clip.xy + way / far * wide * 2.0 / g.px.xy * o.clip.w, o.clip.zw);
		}
	}
	// The front tenth of the depth, 1 being nearest: in front of the place, and in order among themselves.
	if (FRONT) { o.clip.z = o.clip.w * 0.9 + min(o.clip.z * g.pull.y * 0.09, o.clip.w * 0.1); }
	o.colour = vec4f(v.colour.rgb, 1.0);
	if (EDGE) { o.colour = vec4f(rimOf(v.colour.rgb), 1.0); }
	o.colour.a = select(SHOWN, max(SHOWN, ${HOT_BEHIND}), v.colour.a < 0.99);
	o.normal = n;
	return o;
}
@fragment fn fsHandle(i: HOut) -> @location(0) vec4f {
	if (EDGE) { return i.colour; }
	// Its own colour, a little darker away from above: a shape, not lit by the place.
	let k = 0.84 + 0.16 * max(dot(normalize(i.normal), vec3f(0.348, 0.87, 0.218)), 0.0) / 0.96;
	return vec4f(i.colour.rgb * min(k, 1.0), i.colour.a);
}

// A box's edge as a band, square to it on screen and half its width past each
// corner so the corners meet. It is on the box's own edge, drawn a touch
// towards the camera so the faces it runs along do not hide it; one that
// passes behind the camera is cut where it does, or it would bend across the view.
struct Ends { a: vec4f, b: vec4f, dir: vec2f, behind: bool };
fn ends(at: vec3f, to: vec3f, share: f32) -> Ends {
	let towards = share * g.pull.x;
	var a = g.viewProj * vec4f(at + (g.eye.xyz - at) * towards, 1.0);
	var b = g.viewProj * vec4f(to + (g.eye.xyz - to) * towards, 1.0);
	let e = 0.001;
	var o: Ends;
	o.behind = a.w < e && b.w < e;
	if (a.w < e) { a = mix(a, b, (e - a.w) / (b.w - a.w)); }
	if (b.w < e) { b = mix(b, a, (e - b.w) / (a.w - b.w)); }
	o.a = a;
	o.b = b;
	o.dir = normalize((b.xy / b.w - a.xy / a.w) * g.px.xy + vec2f(1e-6, 0.0));
	return o;
}
struct BOut { @builtin(position) clip: vec4f, @location(0) colour: vec4f, @location(1) across: vec3f };
@vertex fn vsBox(v: HIn, @builtin(vertex_index) vid: u32) -> BOut {
	let m = mat3x3f(v.c0, v.c1, v.c2);
	let s = ends(m * v.pos + v.p, m * v.nrm + v.p, 0.004);
	let end = (vid & 2u) == 2u;
	let side = select(-1.0, 1.0, (vid & 1u) == 1u);
	var wide = g.px.z * select(1.0, ${GIZMO_FAINT_WIDTH}, v.colour.a < 0.99);
	if (EDGE) { wide += g.eye.w; }
	// Half a pixel past it, for its last pixel to fade in.
	let past = wide + 0.5;
	var o: BOut;
	o.clip = select(s.a, s.b, end);
	let off = (vec2f(-s.dir.y, s.dir.x) * side + s.dir * select(-1.0, 1.0, end)) * past * 2.0 / g.px.xy;
	o.clip = vec4f(o.clip.xy + off * o.clip.w, o.clip.zw);
	if (s.behind) { o.clip = vec4f(2.0, 2.0, 2.0, 1.0); }
	o.colour = vec4f(select(v.colour.rgb, rimOf(v.colour.rgb), EDGE), v.colour.a * SHOWN);
	// Times w, and divided by it again a pixel: even across the screen, whatever the line's slant.
	o.across = vec3f(side * past, wide, 1.0) * o.clip.w;
	return o;
}
@fragment fn fsBox(i: BOut) -> @location(0) vec4f {
	let a = i.across.xy / i.across.z;
	return vec4f(i.colour.rgb, i.colour.a * clamp(a.y + 0.5 - abs(a.x), 0.0, 1.0));
}

// A line, its edge in the same band: how far across it a pixel is says which.
struct LIn { @location(0) a: vec3f, @location(1) colour: vec3f, @location(2) b: vec3f };
struct LOut {
	@builtin(position) clip: vec4f, @location(0) colour: vec3f, @location(1) across: vec2f, @location(2) rim: vec3f,
};
@vertex fn vsLine(v: LIn, @builtin(vertex_index) vid: u32) -> LOut {
	let s = ends(v.a, v.b, 0.002);
	let side = select(-1.0, 1.0, (vid & 1u) == 1u);
	// Half a pixel past the edge, for its last pixel to fade in.
	let wide = g.px.w + g.eye.w + 0.5;
	var o: LOut;
	o.clip = select(s.a, s.b, (vid & 2u) == 2u);
	o.clip = vec4f(o.clip.xy + vec2f(-s.dir.y, s.dir.x) * side * wide * 2.0 / g.px.xy * o.clip.w, o.clip.zw);
	if (s.behind) { o.clip = vec4f(2.0, 2.0, 2.0, 1.0); }
	o.colour = v.colour;
	// With no edge the line fades out in its own colour.
	o.rim = select(v.colour, rimOf(v.colour), g.eye.w > 0.0);
	o.across = vec2f(side * wide, 1.0) * o.clip.w;
	return o;
}
@fragment fn fsLine(i: LOut) -> @location(0) vec4f {
	let far = abs(i.across.x / i.across.y);
	let core = clamp(g.px.w + 0.5 - far, 0.0, 1.0);
	let edge = clamp(g.px.w + g.eye.w + 0.5 - far, 0.0, 1.0) * ${GIZMO_EDGE_ALPHA};
	return vec4f(mix(i.rim, i.colour, core), max(core, edge) * SHOWN);
}
`;

/**
 * WebGL2's, the same. Where the place was drawn off screen, its depth is a
 * texture (`place`), and `byHand` says to test against it here: 1, only
 * what is in front of the place; 2, all of it, what is behind at `faint`; 0,
 * the depth test's own work. LOG_DEPTH as in webgl2.ts: depth by the logarithm of distance,
 * nearest 0, where the browser cannot reverse it.
 */
const GLSL_MARKS = `
uniform mat4 viewProj; uniform vec4 eye; uniform vec4 px; uniform float pull; uniform float nearest; uniform float plain; uniform float shown;
uniform bool edge; uniform bool front; uniform vec4 rim; uniform vec4 other;
float lightOf(vec3 c) { return dot(pow(c, vec3(2.2)), vec3(0.2126, 0.7152, 0.0722)); }
vec3 rimOf(vec3 c) {
	return (lightOf(c) - rim.w) * other.w > 0.0 ? other.rgb : rim.rgb;
}
`;
const GLSL_ENDS = `
vec4 endA; vec4 endB; vec2 dir; bool behind;
void ends(vec3 at, vec3 to, float share) {
	float towards = share * pull;
	endA = viewProj * vec4(at + (eye.xyz - at) * towards, 1.0);
	endB = viewProj * vec4(to + (eye.xyz - to) * towards, 1.0);
	float e = 0.001;
	behind = endA.w < e && endB.w < e;
	if (endA.w < e) endA = mix(endA, endB, (e - endA.w) / (endB.w - endA.w));
	if (endB.w < e) endB = mix(endB, endA, (e - endB.w) / (endA.w - endB.w));
	dir = normalize((endB.xy / endB.w - endA.xy / endA.w) * px.xy + vec2(1e-6, 0.0));
}
`;
const GLSL_TEST = `
uniform highp sampler2D place; uniform int byHand; uniform float faint; uniform bool front;
#ifdef LOG_DEPTH
in float vDepthW; uniform float logFar;
#endif
float tested() {
	bool hidden = false;
#ifdef LOG_DEPTH
	float own = logFar < 0.0 ? gl_FragCoord.z : log2(max(vDepthW, 1e-6)) * logFar;
	gl_FragDepth = front ? own * 0.1 : own;
	if (byHand != 0) hidden = own > texelFetch(place, ivec2(gl_FragCoord.xy), 0).r;
#else
	if (byHand != 0) hidden = gl_FragCoord.z < texelFetch(place, ivec2(gl_FragCoord.xy), 0).r;
#endif
	if (hidden && byHand == 1) discard;
	return hidden ? faint : 1.0;
}
`;
const GLSL_HEAD = "#version 300 es\nprecision highp float;\nprecision highp int;\n";
const GLSL_BOX_IN = `
layout(location=0) in vec3 pos; layout(location=1) in vec3 nrm;
layout(location=2) in vec3 c0; layout(location=3) in vec3 c1; layout(location=4) in vec3 c2; layout(location=5) in vec3 p;
layout(location=6) in vec4 colour;
`;

export const GIZMO_VS_HANDLE = `${GLSL_HEAD}${GLSL_BOX_IN}${GLSL_MARKS}
out vec4 vColour; out vec3 vNormal; out float vDepthW;
void main() {
	vec3 at = mat3(c0, c1, c2) * pos + p;
	vNormal = c0 * (nrm.x / dot(c0, c0)) + c1 * (nrm.y / dot(c1, c1)) + c2 * (nrm.z / dot(c2, c2));
	vNormal /= max(length(vNormal), 1e-20);
	gl_Position = viewProj * vec4(at, 1.0);
	vDepthW = 1.0 + gl_Position.w;
	if (edge && nrm != vec3(0.0)) {
		vec4 to = viewProj * vec4(vNormal, 0.0);
		vec2 way = (to.xy * gl_Position.w - gl_Position.xy * to.w) * px.xy;
		float far = length(way);
		float up = length(vec3(viewProj[0].y, viewProj[1].y, viewProj[2].y));
		float thick = length(c1) * up / gl_Position.w * px.y * 0.5;
		float wide = min((eye.w > 0.0 ? eye.w : plain) + 0.25, max(1.0, thick * ${EDGE_SHARE})) * (colour.a < 0.99 ? 2.0 : 1.0);
		if (eye.w <= 0.0 && lightOf(colour.rgb) < ${GIZMO_WHITE}) wide = 0.0;
		if (far > 1e-9) gl_Position.xy += way / far * wide * 2.0 / px.xy * gl_Position.w;
	}
#ifndef LOG_DEPTH
	if (front) gl_Position.z = gl_Position.w * 0.9 + min(gl_Position.z * nearest * 0.09, gl_Position.w * 0.1);
#endif
	vColour = vec4(edge ? rimOf(colour.rgb) : colour.rgb, colour.a < 0.99 ? max(shown, ${HOT_BEHIND}) : shown);
}`;
export const GIZMO_FS_HANDLE = `${GLSL_HEAD}
in vec4 vColour; in vec3 vNormal; uniform bool edge;
${GLSL_TEST}
out vec4 o;
void main() {
	tested();
	float k = 0.84 + 0.16 * max(dot(normalize(vNormal), vec3(0.348, 0.87, 0.218)), 0.0) / 0.96;
	o = vec4(edge ? vColour.rgb : vColour.rgb * min(k, 1.0), vColour.a);
}`;

export const GIZMO_VS_BOX = `${GLSL_HEAD}${GLSL_BOX_IN}${GLSL_MARKS}${GLSL_ENDS}
out vec4 vColour; out vec3 vAcross; out float vDepthW;
void main() {
	mat3 m = mat3(c0, c1, c2);
	ends(m * pos + p, m * nrm + p, 0.004);
	bool end = (gl_VertexID & 2) == 2;
	float side = (gl_VertexID & 1) == 1 ? 1.0 : -1.0;
	float wide = px.z * (colour.a < 0.99 ? ${GIZMO_FAINT_WIDTH} : 1.0) + (edge ? eye.w : 0.0);
	vec2 off = (vec2(-dir.y, dir.x) * side + dir * (end ? 1.0 : -1.0)) * (wide + 0.5) * 2.0 / px.xy;
	gl_Position = end ? endB : endA;
	gl_Position.xy += off * gl_Position.w;
	if (behind) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
	vDepthW = 1.0 + gl_Position.w;
	vColour = vec4(edge ? rimOf(colour.rgb) : colour.rgb, colour.a * shown);
	vAcross = vec3(side * (wide + 0.5), wide, 1.0) * gl_Position.w;
}`;
export const GIZMO_FS_BOX = `${GLSL_HEAD}
in vec4 vColour; in vec3 vAcross;
${GLSL_TEST}
out vec4 o;
void main() {
	float share = tested();
	vec2 a = vAcross.xy / vAcross.z;
	o = vec4(vColour.rgb, vColour.a * share * clamp(a.y + 0.5 - abs(a.x), 0.0, 1.0));
}`;

export const GIZMO_VS_LINE = `${GLSL_HEAD}
layout(location=0) in vec3 a; layout(location=1) in vec3 colour; layout(location=2) in vec3 b;
${GLSL_MARKS}${GLSL_ENDS}
out vec3 vColour; out vec3 vRim; out vec2 vAcross; out float vDepthW;
void main() {
	ends(a, b, 0.002);
	float side = (gl_VertexID & 1) == 1 ? 1.0 : -1.0;
	float wide = px.w + eye.w + 0.5;
	gl_Position = (gl_VertexID & 2) == 2 ? endB : endA;
	gl_Position.xy += vec2(-dir.y, dir.x) * side * wide * 2.0 / px.xy * gl_Position.w;
	if (behind) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
	vDepthW = 1.0 + gl_Position.w;
	vColour = colour;
	vRim = eye.w > 0.0 ? rimOf(colour) : colour;
	vAcross = vec2(side * wide, 1.0) * gl_Position.w;
}`;
export const GIZMO_FS_LINE = `${GLSL_HEAD}
in vec3 vColour; in vec3 vRim; in vec2 vAcross; uniform vec4 eye; uniform vec4 px; uniform float shown;
${GLSL_TEST}
out vec4 o;
void main() {
	float share = tested();
	float far = abs(vAcross.x / vAcross.y);
	float core = clamp(px.w + 0.5 - far, 0.0, 1.0);
	float past = clamp(px.w + eye.w + 0.5 - far, 0.0, 1.0) * ${GIZMO_EDGE_ALPHA};
	o = vec4(mix(vRim, vColour, core), max(core, past) * shown * share);
}`;

/** The programs, for the view to have linked before they are wanted. */
export const GIZMO_PROGRAMS: readonly (readonly [string, string])[] = [
	[GIZMO_VS_HANDLE, GIZMO_FS_HANDLE],
	[GIZMO_VS_BOX, GIZMO_FS_BOX],
	[GIZMO_VS_LINE, GIZMO_FS_LINE],
];
