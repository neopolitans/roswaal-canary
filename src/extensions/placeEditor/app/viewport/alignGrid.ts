/**
 * The alignment grid under an isolated piece, and the lines marked on it:
 * what both renderers are given, and the shaders they draw it by.
 *
 * The ground is a plane at the piece's foot, its lines worked out for each
 * pixel, so there is no line to draw more of as the camera goes out. A fine
 * line stands every step of the Move snap and a strong one every few of
 * those. Lines too close together on the screen to be told apart fade, each
 * way across on its own, and the next spacing out takes their place: there is
 * never a pixel with two in it, which is what shimmers. All of it fades with
 * distance and towards the horizon.
 *
 * Where the view is square on to a wall of the piece, the ground is edge on
 * and says nothing: a plane behind the piece has the lines instead, and going
 * back to the ground is as smooth as turning the camera.
 *
 * Tested against the place's depth and never written to it, and set a hair
 * further off than it stands (`AWAY`), along the way it is seen, so it lands
 * on the same pixel: under a floor laid at the same height it never flickers
 * through it.
 *
 * With no grid given a renderer builds nothing and draws nothing.
 */

import { axisColours } from "./axisColours.js";
import type { Box } from "./fitBox.js";

/** A grid to draw: see the head of this file. */
export interface GridLook {
	/** The world point the axis lines cross at, on the ground: see `gridOrigin`. */
	origin: readonly number[];
	/** Studs between fine lines, and how many of those between strong ones. */
	step: number;
	every: number;
	/** The box round what is shown, for where the ground fades and a square-on plane stands. */
	box: Box;
	/** The planes are drawn; off, the marks alone. */
	on: boolean;
	/** Lines and patches over it, `MARK_FLOATS` each: see `Marks`. */
	marks: Float32Array;
}

/** The grid's line colours over the scene's grey, and how much of each shows. */
const FINE = 0.075;
const STRONG = 0.17;
const AXIS = 0.62;
/** CSS pixels between lines at which the finest spacing begins to give way to the next. */
const NEAREST = 7;

/**
 * How many steps apart the strong lines stand: ten for a decimal step (0.1,
 * 0.2, 5), four for one that halves (0.5, 1, 4) and any other, so a strong
 * line is a length somebody counts in.
 */
export function strongEvery(step: number): number {
	const halves = Math.log2(step);
	if (Math.abs(halves - Math.round(halves)) < 1e-6) return 4;
	const leading = step / 10 ** Math.floor(Math.log10(step) + 1e-9);
	return [1, 2, 5].some((v) => Math.abs(leading - v) < 1e-6) ? 10 : 4;
}

/**
 * Where the axis lines cross: on the ground at the piece's foot, the point
 * nearest its middle a whole number of steps from its low corner. Its edges
 * are then on lines, wherever in the world it stands.
 */
export function gridOrigin({ low, high }: Box, step: number): number[] {
	return low.map((v, a) => (a === 1 ? v : v + Math.round((high[a] - v) / 2 / step) * step));
}

/** The cosines of how far off square the plane behind the piece starts to show, and is all there. */
const SQUARE_FROM = Math.cos((5 * Math.PI) / 180);
const SQUARE_AT = Math.cos((1 * Math.PI) / 180);

/** The wall a view along `forward` is square on to: which axis (0 or 2) and how much of its plane shows. */
export function squareOn(forward: readonly number[]): { axis: 0 | 2; share: number } | null {
	const axis = Math.abs(forward[0]) > Math.abs(forward[2]) ? 0 : 2;
	const n = Math.hypot(forward[0], forward[1], forward[2]) || 1;
	const t = (Math.abs(forward[axis]) / n - SQUARE_FROM) / (SQUARE_AT - SQUARE_FROM);
	if (t <= 0) return null;
	const k = Math.min(1, t);
	return { axis, share: k * k * (3 - 2 * k) };
}

/** How near an axis a view is before it flattens, and is flat. */
const FLAT_FROM = Math.cos((1.5 * Math.PI) / 180);
const FLAT_AT = Math.cos((0.3 * Math.PI) / 180);
/** How many times further off a flat view stands, its angle narrowed to match. */
const FLAT = 16;

/**
 * What a view along `forward` multiplies its angle's tangent by, and divides
 * its distance by: 1, until it looks straight along an axis, up and down too.
 * There it stands far off and sees narrowly, so near and far are one size and
 * an edge of the piece lies on the grid's line behind it.
 */
export function flatness(forward: readonly number[]): number {
	const n = Math.hypot(forward[0], forward[1], forward[2]) || 1;
	const near = Math.max(...forward.map(Math.abs)) / n;
	const t = Math.min(1, Math.max(0, (near - FLAT_FROM) / (FLAT_AT - FLAT_FROM)));
	return FLAT ** -(t * t * (3 - 2 * t));
}

// -- marks -----------------------------------------------------------------------------

/** Floats a mark: from, width, to, kind, colour and alpha. */
export const MARK_FLOATS = 12;

/** Lines and patches over the grid, from the origin they are drawn with. */
export class Marks {
	private readonly out: number[] = [];
	constructor(private readonly origin: readonly number[]) {}

	private push(a: readonly number[], b: readonly number[], w: number, kind: number, c: number[]) {
		const o = this.origin;
		this.out.push(a[0] - o[0], a[1] - o[1], a[2] - o[2], w);
		this.out.push(b[0] - o[0], b[1] - o[1], b[2] - o[2], kind, ...c);
	}

	/** A line `wide` CSS pixels across, a touch nearer than it stands, so it lies on the faces it runs along. */
	line(a: readonly number[], b: readonly number[], wide: number, rgba: number[]): this {
		this.push(a, b, wide, 0, rgba);
		return this;
	}

	/** A flat patch on the ground from `a` to `b`, `wide` studs across. */
	patch(a: readonly number[], b: readonly number[], wide: number, rgba: number[]): this {
		this.push(a, b, wide, 1, rgba);
		return this;
	}

	build(): Float32Array {
		return new Float32Array(this.out);
	}
}

/** A copy's box: its middle, and its three half-sides as vectors. */
export interface Cell {
	centre: readonly number[];
	halves: readonly (readonly number[])[];
}

const CELL_LINE = [0.725, 0.863, 0.988];
const SHADE = [0, 0, 0, 0.2];
const at = (c: Cell, s: readonly number[]) =>
	[0, 1, 2].map(
		(i) => c.centre[i] + c.halves[0][i] * s[0] + c.halves[1][i] * s[1] + c.halves[2][i] * s[2],
	);

/** The box round `cells`, square to the world. */
export function cellsBox(cells: readonly Cell[]): Box {
	const low = [Infinity, Infinity, Infinity];
	const high = [-Infinity, -Infinity, -Infinity];
	for (const { centre, halves } of cells)
		for (let a = 0; a < 3; a++) {
			const reach = halves.reduce((sum, half) => sum + Math.abs(half[a]), 0);
			low[a] = Math.min(low[a], centre[a] - reach);
			high[a] = Math.max(high[a], centre[a] + reach);
		}
	return { low, high };
}

/**
 * The cells a tiling fills: each copy's box in light lines, and the ground
 * under it shaded, so how far up a copy is shows. `ground` is the grid's
 * height.
 */
export function markCells(marks: Marks, cells: readonly Cell[], ground: number): void {
	for (const cell of cells) {
		// The shade: what the box covers seen from above, for one standing upright.
		const flat = cell.halves.filter((h) => Math.abs(h[1]) < 1e-4 * Math.hypot(...h) + 1e-9);
		if (flat.length !== 2) continue;
		const [u, v] = flat;
		const down = (k: number) => [cell.centre[0] + u[0] * k, ground, cell.centre[2] + u[2] * k];
		marks.patch(down(-1), down(1), 2 * Math.hypot(v[0], v[2]), SHADE);
	}
	for (const [i, cell] of cells.entries())
		for (let a = 0; a < 3; a++)
			for (const p of [-1, 1])
				for (const q of [-1, 1]) {
					const end = (k: number) => {
						const s = [0, 0, 0];
						s[a] = k;
						s[(a + 1) % 3] = p;
						s[(a + 2) % 3] = q;
						return at(cell, s);
					};
					// The original's own lines are the selection's.
					if (i > 0) marks.line(end(-1), end(1), 1, [...CELL_LINE, 0.5]);
				}
}

// -- what a frame draws ------------------------------------------------------------------

/** Floats of the uniform block: five vec4s after the matrix, and a plane's three. */
export const GRID_UNIFORM_BYTES = 16 * 4 + 4 * 16 + 3 * 16;

/** A plane to draw: its uniform block. The first also has what the marks read. */
export type GridPlane = Float32Array;

/**
 * The planes of `look` as the camera sees them, each its uniform block: the
 * ground, the one behind the piece, or both between. One, of no weight, where
 * only marks are drawn. `pixel` is a CSS pixel in the target's.
 */
export function gridPlanes(
	look: GridLook,
	viewProj: ArrayLike<number>,
	camera: { eye: readonly number[]; at: readonly number[] },
	target: { width: number; height: number; pixel: number },
): GridPlane[] {
	const { eye } = camera;
	const forward = eye.map((v, a) => camera.at[a] - v);
	const { low, high } = look.box;
	const middle = low.map((v, a) => (v + high[a]) / 2);
	const across = Math.hypot(...low.map((v, a) => high[a] - v));
	const away = Math.hypot(...eye.map((v, a) => v - middle[a]));
	const reach = Math.max(across * 4, away * 3, look.step * look.every * 4);
	const plane = (normal: 0 | 1 | 2, height: number, share: number): GridPlane => {
		// Across and up it: X and Z on the ground; and Y up a wall.
		const [u, v] = normal === 1 ? [0, 2] : normal === 0 ? [2, 1] : [0, 1];
		const out = new Float32Array(GRID_UNIFORM_BYTES / 4);
		for (let i = 0; i < 16; i++) out[i] = viewProj[i];
		out.set([...eye, target.pixel], 16);
		out.set([...look.origin, look.step], 20);
		out.set([target.width, target.height, look.every, reach], 24);
		// Where it fades from, on it; its height over the origin; and how much of it shows.
		out.set([middle[u] - look.origin[u], middle[v] - look.origin[v], height, share], 28);
		out.set([...axisColours()[u], u], 32);
		out.set([...axisColours()[v], v], 36);
		out.set([normal, FINE, STRONG, AXIS], 40);
		return out;
	};
	if (!look.on) return [plane(1, 0, 0)];
	const square = squareOn(forward);
	if (!square) return [plane(1, 0, 1)];
	const { axis, share } = square;
	const behind = forward[axis] > 0 ? high[axis] : low[axis];
	const wall = plane(axis, behind - look.origin[axis], share);
	return share >= 1 ? [wall] : [plane(1, 0, 1 - share), wall];
}

/** How much further off a plane is drawn than it stands, and a line nearer, along the way it is seen. */
const AWAY = "1.0006";
const NEARER = "0.9985";

/**
 * The WebGPU shader. `gridAt` finds which spacing the lines are at this far
 * off, as a power of `every`, whole and part, each way across by its own
 * change a pixel. The part fades its finest lines out as the next takes their
 * place, so at each whole number the three weights are the last one's.
 */
export const GRID_WGSL = /* wgsl */ `
struct GU {
	viewProj: mat4x4f, eye: vec4f, origin: vec4f, screen: vec4f, middle: vec4f,
	across: vec4f, up: vec4f, look: vec4f,
};
@group(0) @binding(0) var<uniform> gu: GU;
struct POut { @builtin(position) clip: vec4f, @location(0) on: vec2f, @location(1) world: vec3f };
fn seenAt(p: vec3f, off: f32) -> vec4f {
	return gu.viewProj * vec4f(gu.eye.xyz + (p - gu.eye.xyz) * off, 1.0);
}
@vertex fn vsPlane(@builtin(vertex_index) i: u32) -> POut {
	let corner = vec2f(f32(i & 1u), f32((i >> 1u) & 1u)) * 2.0 - 1.0;
	var o: POut;
	o.on = gu.middle.xy + corner * gu.screen.w;
	var p = vec3f(0.0);
	p[u32(gu.across.w)] = o.on.x;
	p[u32(gu.up.w)] = o.on.y;
	p[u32(gu.look.x)] = gu.middle.z;
	o.world = p + gu.origin.xyz;
	o.clip = seenAt(o.world, ${AWAY});
	return o;
}
// How much of a line is on this pixel, lines a unit apart: one pixel wide.
fn lineOn(c: vec2f, per: vec2f) -> vec2f {
	let d = abs(fract(c - 0.5) - 0.5) / per;
	return clamp(vec2f(0.5 + 0.5 * gu.eye.w) - d + 0.5, vec2f(0.0), vec2f(1.0));
}
fn gridAt(c: vec2f, per: vec2f) -> vec2f {
	let step = gu.origin.w;
	let every = gu.screen.z;
	let spaced = max(log(per * ${NEAREST.toFixed(1)} * gu.eye.w / step) / log(every), vec2f(0.0));
	let whole = floor(spaced);
	let part = spaced - whole;
	let cell = step * pow(vec2f(every), whole);
	let fine = lineOn(c / cell, per / cell) * gu.look.y * (1.0 - part);
	let next = cell * every;
	let strong = lineOn(c / next, per / next) * mix(vec2f(gu.look.z), vec2f(gu.look.y), part);
	let last = next * every;
	return max(max(fine, strong), lineOn(c / last, per / last) * gu.look.z);
}
@fragment fn fsPlane(i: POut) -> @location(0) vec4f {
	let gx = vec2f(dpdx(i.on.x), dpdy(i.on.x));
	let gy = vec2f(dpdx(i.on.y), dpdy(i.on.y));
	let per = max(vec2f(length(gx), length(gy)), vec2f(1e-7));
	let lines = gridAt(i.on, per);
	let to = i.world - gu.eye.xyz;
	let tilt = abs(to[u32(gu.look.x)]) / max(length(to), 1e-6);
	let off = length(i.on - gu.middle.xy) / gu.screen.w;
	let shown = gu.middle.w * (1.0 - smoothstep(0.35, 1.0, off)) * smoothstep(0.0, 0.1, tilt);
	// The axis lines: the one along \`across\` where up is nought, and the other.
	let axis = clamp(vec2f(0.5 + 0.75 * gu.eye.w) - abs(i.on.yx) / per.yx + 0.5, vec2f(0.0), vec2f(1.0));
	var a = max(lines.x, lines.y);
	var c = vec3f(1.0);
	c = mix(c, gu.across.rgb, axis.x);
	c = mix(c, gu.up.rgb, axis.y);
	a = max(a, max(axis.x, axis.y) * gu.look.w);
	return vec4f(c, a * shown);
}
struct MIn {
	@location(0) a: vec4f, @location(1) b: vec4f, @location(2) colour: vec4f,
};
struct MOut { @builtin(position) clip: vec4f, @location(0) colour: vec4f };
@vertex fn vsMark(m: MIn, @builtin(vertex_index) i: u32) -> MOut {
	let end = f32(i & 1u);
	let side = f32((i >> 1u) & 1u) * 2.0 - 1.0;
	let a = m.a.xyz + gu.origin.xyz;
	let b = m.b.xyz + gu.origin.xyz;
	var o: MOut;
	o.colour = m.colour;
	if (m.b.w > 0.5) {
		let along = b - a;
		let across = normalize(vec3f(-along.z, 0.0, along.x) + vec3f(1e-9, 0.0, 0.0));
		o.clip = seenAt(mix(a, b, end) + across * side * m.a.w * 0.5, ${AWAY});
		return o;
	}
	var ca = seenAt(a, ${NEARER});
	var cb = seenAt(b, ${NEARER});
	let e = 0.001;
	if (ca.w < e && cb.w < e) { o.clip = vec4f(2.0, 2.0, 2.0, 1.0); return o; }
	if (ca.w < e) { ca = mix(ca, cb, (e - ca.w) / (cb.w - ca.w)); }
	if (cb.w < e) { cb = mix(cb, ca, (e - cb.w) / (ca.w - cb.w)); }
	let dir = normalize((cb.xy / cb.w - ca.xy / ca.w) * gu.screen.xy + vec2f(1e-6, 0.0));
	var clip = select(ca, cb, end > 0.5);
	let wide = vec2f(-dir.y, dir.x) * side * m.a.w * gu.eye.w / gu.screen.xy;
	clip = vec4f(clip.xy + wide * clip.w, clip.zw);
	o.clip = clip;
	return o;
}
@fragment fn fsMark(i: MOut) -> @location(0) vec4f { return i.colour; }
`;

/** The uniform block in GLSL: the matrix, then the vec4s `gridPlanes` writes after it. */
const GLSL_BLOCK = `
uniform mat4 gridVp; uniform vec4 G[7];
#define gEye G[0]
#define gOrigin G[1]
#define gScreen G[2]
#define gMiddle G[3]
#define gAcross G[4]
#define gUp G[5]
#define gLook G[6]
vec4 seenAt(vec3 p, float off) { return gridVp * vec4(gEye.xyz + (p - gEye.xyz) * off, 1.0); }
`;

/** The plane's vertex shader for WebGL2: GRID_WGSL's vsPlane. */
export const GRID_VS_GLSL = `#version 300 es
precision highp float;
precision highp int;
${GLSL_BLOCK}
out vec2 on; out vec3 world; out float vDepthW;
void main() {
	vec2 corner = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)) * 2.0 - 1.0;
	on = gMiddle.xy + corner * gScreen.w;
	vec3 p = vec3(0.0);
	p[int(gAcross.w)] = on.x;
	p[int(gUp.w)] = on.y;
	p[int(gLook.x)] = gMiddle.z;
	world = p + gOrigin.xyz;
	gl_Position = seenAt(world, ${AWAY});
	vDepthW = 1.0 + gl_Position.w;
}`;

/** The plane's fragment shader: GRID_WGSL's fsPlane. `logDepth` is the view's own LOG_DEPTH. */
export const gridFsGlsl = (logDepth: string) => `#version 300 es
precision highp float;
precision highp int;
${GLSL_BLOCK}
in vec2 on; in vec3 world;
${logDepth}
out vec4 o;
vec2 lineOn(vec2 c, vec2 per) {
	vec2 d = abs(fract(c - 0.5) - 0.5) / per;
	return clamp(vec2(0.5 + 0.5 * gEye.w) - d + 0.5, 0.0, 1.0);
}
vec2 gridAt(vec2 c, vec2 per) {
	float every = gScreen.z;
	vec2 spaced = max(log(per * ${NEAREST.toFixed(1)} * gEye.w / gOrigin.w) / log(every), vec2(0.0));
	vec2 whole = floor(spaced);
	vec2 part = spaced - whole;
	vec2 cell = gOrigin.w * pow(vec2(every), whole);
	vec2 fine = lineOn(c / cell, per / cell) * gLook.y * (1.0 - part);
	vec2 next = cell * every;
	vec2 strong = lineOn(c / next, per / next) * mix(vec2(gLook.z), vec2(gLook.y), part);
	vec2 last = next * every;
	return max(max(fine, strong), lineOn(c / last, per / last) * gLook.z);
}
void main() {
#ifdef LOG_DEPTH
	gl_FragDepth = logDepth();
#endif
	vec2 per = max(vec2(length(vec2(dFdx(on.x), dFdy(on.x))), length(vec2(dFdx(on.y), dFdy(on.y)))), vec2(1e-7));
	vec2 lines = gridAt(on, per);
	vec3 to = world - gEye.xyz;
	float tilt = abs(to[int(gLook.x)]) / max(length(to), 1e-6);
	float off = length(on - gMiddle.xy) / gScreen.w;
	float shown = gMiddle.w * (1.0 - smoothstep(0.35, 1.0, off)) * smoothstep(0.0, 0.1, tilt);
	vec2 axis = clamp(vec2(0.5 + 0.75 * gEye.w) - abs(on.yx) / per.yx + 0.5, 0.0, 1.0);
	vec3 c = mix(mix(vec3(1.0), gAcross.rgb, axis.x), gUp.rgb, axis.y);
	o = vec4(c, max(max(lines.x, lines.y), max(axis.x, axis.y) * gLook.w) * shown);
}`;

/** The marks' vertex shader for WebGL2: GRID_WGSL's vsMark. */
export const MARK_VS_GLSL = `#version 300 es
precision highp float;
precision highp int;
${GLSL_BLOCK}
layout(location=0) in vec4 a; layout(location=1) in vec4 b; layout(location=2) in vec4 colour;
out vec4 vColour; out float vDepthW;
vec4 placed() {
	float end = float(gl_VertexID & 1);
	float side = float((gl_VertexID >> 1) & 1) * 2.0 - 1.0;
	vec3 wa = a.xyz + gOrigin.xyz;
	vec3 wb = b.xyz + gOrigin.xyz;
	if (b.w > 0.5) {
		vec3 along = wb - wa;
		vec3 across = normalize(vec3(-along.z, 0.0, along.x) + vec3(1e-9, 0.0, 0.0));
		return seenAt(mix(wa, wb, end) + across * side * a.w * 0.5, ${AWAY});
	}
	vec4 ca = seenAt(wa, ${NEARER});
	vec4 cb = seenAt(wb, ${NEARER});
	float e = 0.001;
	if (ca.w < e && cb.w < e) return vec4(2.0, 2.0, 2.0, 1.0);
	if (ca.w < e) ca = mix(ca, cb, (e - ca.w) / (cb.w - ca.w));
	if (cb.w < e) cb = mix(cb, ca, (e - cb.w) / (ca.w - cb.w));
	vec2 dir = normalize((cb.xy / cb.w - ca.xy / ca.w) * gScreen.xy + vec2(1e-6, 0.0));
	vec4 clip = end > 0.5 ? cb : ca;
	clip.xy += vec2(-dir.y, dir.x) * side * a.w * gEye.w / gScreen.xy * clip.w;
	return clip;
}
void main() {
	vColour = colour;
	gl_Position = placed();
	vDepthW = 1.0 + gl_Position.w;
}`;

/** The marks' fragment shader. */
export const markFsGlsl = (logDepth: string) => `#version 300 es
precision highp float;
in vec4 vColour;
${logDepth}
out vec4 o;
void main() {
#ifdef LOG_DEPTH
	gl_FragDepth = logDepth();
#endif
	o = vColour;
}`;
