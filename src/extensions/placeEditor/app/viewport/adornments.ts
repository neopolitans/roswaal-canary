/**
 * A place's adornments and ForceFields in the 3D view (see
 * `../../core/adornments.ts`): their rows as instance buffers, one draw a
 * shape, and the WebGPU shader that draws them. The WebGL2 view's is its
 * VS_ADORN and FS_ADORN, the same.
 *
 * Drawn after the place, where the selection and the handles are, with the
 * place's depth: tested against it, never writing it, so the rows of one
 * shape blend in their order. Those over everything have their depth put in
 * front of the place's, behind the tools' handles. Flat in their colour, as
 * Studio draws them unlit; Shaded ones as the handles are; a ForceField's
 * shell bright at its rim, as the ForceField material. A place with none
 * draws nothing here, and asks for no pipeline.
 */

import {
	ADORN_COLUMN_SHIFT,
	ADORN_FORCEFIELD,
	ADORN_LINE,
	ADORN_OFFSET_SHIFT,
	ADORN_OFFSET_STEPS,
	ADORN_SCREEN,
	ADORN_SHADED,
	ADORN_SHAPES,
	type AdornShape,
	type SceneAdornments,
} from "../../core/adornments.js";
import { instanceData, SCENE_STRIDE } from "../../core/scene.js";
import { type Mesh, meshFor } from "./geometry.js";

/** One draw: a shape's rows, tested against the place's depth or over everything. */
export interface AdornDraw {
	shape: AdornShape;
	data: Float32Array;
	count: number;
	top: boolean;
}

/** The draws for `adornments`: those against the depth first, then those over everything. */
export function adornDraws(adornments: SceneAdornments | undefined): AdornDraw[] {
	if (!adornments) return [];
	const out: AdornDraw[] = [];
	for (const top of [false, true])
		for (const shape of ADORN_SHAPES) {
			const rows = (top ? adornments.top : adornments.depth)[shape];
			if (!rows || rows.length < SCENE_STRIDE) continue;
			const data = instanceData(rows);
			out.push({ shape, data, count: Math.floor(rows.length / SCENE_STRIDE), top });
		}
	return out;
}

const meshes = new Map<AdornShape, Mesh>();

/** A shape's mesh, made once. */
export function adornMesh(shape: AdornShape): Mesh {
	let mesh = meshes.get(shape);
	if (!mesh) {
		mesh = meshFor(shape);
		meshes.set(shape, mesh);
	}
	return mesh;
}

/** Bytes of the WebGPU shader's uniform: viewProj, the eye, the target's size and whether the rows are over everything. */
export const ADORN_UNIFORM_BYTES = 96;

/** The uniform's words: `viewProj`, `eye`, the target's `width` and `height`, and `top`. */
export function adornUniform(
	viewProj: ArrayLike<number>,
	eye: readonly number[],
	width: number,
	height: number,
	top: boolean,
	into = new Float32Array(ADORN_UNIFORM_BYTES / 4),
): Float32Array {
	for (let i = 0; i < 16; i++) into[i] = viewProj[i];
	into.set([eye[0], eye[1], eye[2], 0, width, height, top ? 1 : 0, 0], 16);
	return into;
}

/** What both shaders do with a row's look: see `../../core/adornments.ts`. */
const LOOK = {
	screen: ADORN_SCREEN,
	line: ADORN_LINE,
	shaded: ADORN_SHADED,
	forceField: ADORN_FORCEFIELD,
	column: ADORN_COLUMN_SHIFT,
	offset: ADORN_OFFSET_SHIFT,
	steps: ADORN_OFFSET_STEPS.toFixed(1),
};

/**
 * The WebGPU shader. Depth is reversed, nearer greater; a row over
 * everything has it squeezed into 0.98 to 0.99 of the range, in front of the
 * place and behind the handles' front hundredth.
 */
export const ADORN_WGSL = /* wgsl */ `
struct AU { viewProj: mat4x4f, eye: vec4f, screen: vec4f };
@group(0) @binding(0) var<uniform> au: AU;
struct VIn {
	@location(0) pos: vec3f, @location(1) nrm: vec3f,
	@location(2) c0: vec3f, @location(3) c1: vec3f, @location(4) c2: vec3f, @location(5) p: vec3f,
	@location(6) colour: vec4f, @location(7) id: u32, @location(8) look: u32,
};
struct AOut {
	@builtin(position) clip: vec4f,
	@location(0) world: vec3f,
	@location(1) normal: vec3f,
	@location(2) colour: vec4f,
	@location(3) @interpolate(flat) look: u32,
};
// How far one pixel is in the world at p, across the view.
fn pixelWorld(p: vec3f) -> f32 {
	let c = au.viewProj * vec4f(p, 1.0);
	let d = p - au.eye.xyz;
	var side = cross(d, vec3f(0.0, 1.0, 0.0));
	if (dot(side, side) < 1e-6 * max(dot(d, d), 1e-6)) { side = cross(d, vec3f(1.0, 0.0, 0.0)); }
	let q = au.viewProj * vec4f(p + normalize(side), 1.0);
	let px = length((q.xy / max(q.w, 1e-4) - c.xy / max(c.w, 1e-4)) * au.screen.xy * 0.5);
	return 1.0 / max(px, 1e-4);
}
@vertex fn vsAdorn(v: VIn) -> AOut {
	var c0 = v.c0;
	var c1 = v.c1;
	var c2 = v.c2;
	var p = v.p;
	if ((v.look & ${LOOK.screen}u) != 0u) {
		let k = pixelWorld(v.p);
		c0 = c0 * k;
		c1 = c1 * k;
		c2 = c2 * k;
		let along = f32(bitcast<i32>(v.look) >> ${LOOK.offset}u) / ${LOOK.steps};
		let col = (v.look >> ${LOOK.column}u) & 3u;
		p = p + select(select(c2, c1, col == 1u), c0, col == 0u) * along;
	}
	if ((v.look & ${LOOK.line}u) != 0u) {
		let k = pixelWorld(v.p);
		c1 = c1 * k;
		c2 = c2 * k;
	}
	let m = mat3x3f(c0, c1, c2);
	let s = vec3f(length(c0), length(c1), length(c2));
	var o: AOut;
	o.world = m * v.pos + p;
	o.clip = au.viewProj * vec4f(o.world, 1.0);
	o.normal = m * (v.nrm / max(s * s, vec3f(1e-12)));
	o.colour = vec4f(pow(v.colour.rgb, vec3f(2.2)), v.colour.a);
	o.look = v.look;
	if (au.screen.z > 0.5) { o.clip.z = o.clip.w * 0.98 + o.clip.z * 0.01; }
	return o;
}
@fragment fn fsAdorn(i: AOut) -> @location(0) vec4f {
	let mode = i.look & 3u;
	var c = i.colour.rgb;
	var a = i.colour.a;
	let n = normalize(i.normal);
	if (mode == ${LOOK.shaded}u) {
		c = c * (0.72 + 0.38 * max(dot(n, normalize(vec3f(0.4, 1.0, 0.25))), 0.0));
	} else if (mode == ${LOOK.forceField}u) {
		let edge = 1.0 - abs(dot(n, normalize(au.eye.xyz - i.world)));
		let rim = edge * edge;
		c = c * (0.6 + rim * 2.5);
		a = a * clamp(0.15 + rim * 0.85, 0.0, 1.0);
	}
	return vec4f(pow(min(c, vec3f(1.0)), vec3f(1.0 / 2.2)), a);
}
`;

/** The same vertex shader's work in GLSL, for WebGL2's VS_ADORN: see ADORN_WGSL. */
export const ADORN_GLSL_VERTEX = `
float pixelWorld(vec3 p) {
	vec4 c = viewProj * vec4(p, 1.0);
	vec3 d = p - eye;
	vec3 side = cross(d, vec3(0.0, 1.0, 0.0));
	if (dot(side, side) < 1e-6 * max(dot(d, d), 1e-6)) side = cross(d, vec3(1.0, 0.0, 0.0));
	vec4 q = viewProj * vec4(p + normalize(side), 1.0);
	float px = length((q.xy / max(q.w, 1e-4) - c.xy / max(c.w, 1e-4)) * screen.xy * 0.5);
	return 1.0 / max(px, 1e-4);
}
void adorn() {
	vec3 a0 = c0;
	vec3 a1 = c1;
	vec3 a2 = c2;
	vec3 at = p;
	if ((look & ${LOOK.screen}u) != 0u) {
		float k = pixelWorld(p);
		a0 *= k;
		a1 *= k;
		a2 *= k;
		float along = float(int(look) >> ${LOOK.offset}) / ${LOOK.steps};
		uint col = (look >> ${LOOK.column}u) & 3u;
		at += (col == 0u ? a0 : col == 1u ? a1 : a2) * along;
	}
	if ((look & ${LOOK.line}u) != 0u) {
		float k = pixelWorld(p);
		a1 *= k;
		a2 *= k;
	}
	mat3 m = mat3(a0, a1, a2);
	vec3 s = vec3(length(a0), length(a1), length(a2));
	vWorld = m * pos + at;
	vNormal = m * (nrm / max(s * s, vec3(1e-12)));
	vColour = vec4(pow(colour.rgb, vec3(2.2)), colour.a);
	vLook = look;
	gl_Position = viewProj * vec4(vWorld, 1.0);
}
`;

/** The fragment's colour in GLSL, for WebGL2's FS_ADORN: see ADORN_WGSL. */
export const ADORN_GLSL_FRAGMENT = `
vec4 adornColour() {
	uint mode = vLook & 3u;
	vec3 c = vColour.rgb;
	float a = vColour.a;
	vec3 n = normalize(vNormal);
	if (mode == ${LOOK.shaded}u) {
		c *= 0.72 + 0.38 * max(dot(n, normalize(vec3(0.4, 1.0, 0.25))), 0.0);
	} else if (mode == ${LOOK.forceField}u) {
		float edge = 1.0 - abs(dot(n, normalize(eye - vWorld)));
		float rim = edge * edge;
		c *= 0.6 + rim * 2.5;
		a *= clamp(0.15 + rim * 0.85, 0.0, 1.0);
	}
	return vec4(pow(min(c, vec3(1.0)), vec3(1.0 / 2.2)), a);
}
`;
