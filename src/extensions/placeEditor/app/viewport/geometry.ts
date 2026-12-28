/**
 * Unit shapes, centred, spanning -0.5..0.5: a position and a flat normal per
 * vertex (6 floats), and a triangle list, counter-clockwise from outside.
 */

import { isFarBack, seenFrom } from "../../../../core/sketches/stood.js";
import { MATERIAL_SHADE, MATERIALS } from "../../core/materials.js";
import { type PlaceScene, SCENE_KINDS, SCENE_STRIDE, type SceneKind } from "../../core/scene.js";
import { alongRay, treeOf } from "./rowTree.js";

/**
 * The nearest part a ray from `o` along `d` meets, by its id, or -1: each
 * part's own shape -- a box, a wedge, a cylinder along X, a ball; a corner
 * wedge and a MeshPart as their boxes -- in its own unit space, where the
 * ray's distance along itself is the same as in the world. A part the ray
 * starts inside is passed through, as the view draws it from inside.
 */
export function rayPick(scene: PlaceScene, o: number[], d: number[]): number {
	return rayHit(scene, o, d)?.id ?? -1;
}

/** Where a ray meets a part: its id, how far along the ray, and the face's outward normal there. */
export interface RayHit {
	id: number;
	/** In lengths of the ray's direction. */
	t: number;
	/** At length 1, in the world. */
	normal: number[];
}

/** So far before the middle of the world a ray from very far is begun again, studs. */
const BEFORE = 1e5;

/**
 * As `rayPick`, with where the ray meets the part and which way that face
 * looks: what a drag sets a part down on. Parts `skip` names are passed
 * through, as a dragged part is.
 */
export function rayHit(
	scene: PlaceScene,
	o: number[],
	d: number[],
	skip?: (id: number, colour: number) => boolean,
): RayHit | null {
	// From very far (an orthographic view's eye) what is left of large numbers
	// is less than a small part: begun again where what is seen begins, or for
	// a line kept from such a view before the middle of the world.
	if (isFarBack(o)) {
		const long = Math.hypot(d[0], d[1], d[2]);
		const middle = -(o[0] * d[0] + o[1] * d[1] + o[2] * d[2]) / (long * long);
		const by = seenFrom() > 0 ? seenFrom() / long : middle - BEFORE / long;
		if (by > 0) {
			const hit = rayHit(
				scene,
				o.map((v, a) => v + d[a] * by),
				d,
				skip,
			);
			return hit && { ...hit, t: hit.t + by };
		}
	}
	let best = Infinity;
	let found = null as { id: number; at: number; data: Float32Array; local: number[] } | null;
	const dd = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
	for (const set of [scene.kinds, scene.translucent])
		for (const kind of SCENE_KINDS) {
			const { data, count } = set[kind];
			if (count === 0) continue;
			const words = new Uint32Array(data.buffer, data.byteOffset, data.length);
			// Asks row `i`, and answers how far off the nearest met so far is.
			const meet = (i: number): number => {
				const at = i * SCENE_STRIDE;
				const ox = o[0] - data[at + 9];
				const oy = o[1] - data[at + 10];
				const oz = o[2] - data[at + 11];
				// Most parts lie nowhere near the ray: one whose ball -- round its
				// middle, out to its box's far corner and a little more -- the ray's
				// line misses is left there, before its shape is asked. This runs on
				// every pointer move over the view, and through a drag.
				let reach = 0;
				for (let a = at; a < at + 9; a += 3)
					reach += Math.sqrt(
						data[a] * data[a] + data[a + 1] * data[a + 1] + data[a + 2] * data[a + 2],
					);
				reach = reach * 0.5005 + 0.001;
				const along = ox * d[0] + oy * d[1] + oz * d[2];
				if (ox * ox + oy * oy + oz * oz - (along * along) / dd > reach * reach) return best;
				if (skip?.(words[at + 13], words[at + 12])) return best;
				// Into the part's unit space: each column's share, over its length squared.
				const lo = [0, 0, 0];
				const ld = [0, 0, 0];
				for (let a = 0; a < 3; a++) {
					const cx = data[at + a * 3];
					const cy = data[at + a * 3 + 1];
					const cz = data[at + a * 3 + 2];
					const ss = cx * cx + cy * cy + cz * cz || 1e-9;
					lo[a] = (cx * ox + cy * oy + cz * oz) / ss;
					ld[a] = (cx * d[0] + cy * d[1] + cz * d[2]) / ss;
				}
				let near = -Infinity;
				let far = Infinity;
				// The face the ray comes in through, in unit space; null for a round one.
				let face: number[] | null = null;
				const enter = (t: number, normal: number[] | null) => {
					if (t <= near) return;
					near = t;
					face = normal;
				};
				// The unit box's slabs, along each axis.
				const slab = (a: number) => {
					if (Math.abs(ld[a]) < 1e-12) {
						if (Math.abs(lo[a]) > 0.5) far = -Infinity;
						return;
					}
					let t0 = (-0.5 - lo[a]) / ld[a];
					let t1 = (0.5 - lo[a]) / ld[a];
					if (t0 > t1) [t0, t1] = [t1, t0];
					const normal = [0, 0, 0];
					normal[a] = ld[a] > 0 ? -1 : 1;
					enter(t0, normal);
					far = Math.min(far, t1);
				};
				// Inside a circle of radius 0.5 across axes `a` and `b`.
				const round = (axes: number[]) => {
					let qa = 0;
					let qb = 0;
					let qc = -0.25;
					for (const a of axes) {
						qa += ld[a] * ld[a];
						qb += 2 * lo[a] * ld[a];
						qc += lo[a] * lo[a];
					}
					const disc = qb * qb - 4 * qa * qc;
					if (disc < 0 || qa < 1e-12) {
						if (qc > 0) far = -Infinity;
						return;
					}
					const r = Math.sqrt(disc);
					enter((-qb - r) / (2 * qa), null);
					far = Math.min(far, (-qb + r) / (2 * qa));
				};
				if (kind === "ball") round([0, 1, 2]);
				else if (kind === "cylinder") {
					slab(0);
					round([1, 2]);
				} else {
					slab(0);
					slab(1);
					slab(2);
					// A wedge is solid where y <= z: its slope runs from the back's top to the front's foot.
					if (kind === "wedge") {
						const f0 = lo[1] - lo[2];
						const f1 = ld[1] - ld[2];
						if (Math.abs(f1) < 1e-12) {
							if (f0 > 0) far = -Infinity;
						} else if (f1 > 0) far = Math.min(far, -f0 / f1);
						else enter(-f0 / f1, [0, 1, -1]);
					}
				}
				if (near > far || far <= 0 || near <= 0) return best;
				// Of two as near, the first in the list, whichever way they are gone through.
				if (near < best || (near === best && found?.data === data && at < found.at)) {
					best = near;
					// A round face looks out from the middle (a cylinder's, from its axis).
					const local =
						(face as number[] | null) ??
						lo.map((v, a) => (kind === "cylinder" && a === 0 ? 0 : v + ld[a] * near));
					found = { id: words[at + 13], at, data, local };
				}
				return best;
			};
			const tree = treeOf(data);
			if (tree) alongRay(tree, o, d, best, meet);
			else for (let i = 0; i < count; i++) meet(i);
		}
	if (!found) return null;
	// Back to the world: a unit-space gradient through each column over its length squared.
	const { at, data, local } = found;
	const n = [0, 0, 0];
	for (let a = 0; a < 3; a++) {
		const cx = data[at + a * 3];
		const cy = data[at + a * 3 + 1];
		const cz = data[at + a * 3 + 2];
		const ss = cx * cx + cy * cy + cz * cz || 1e-9;
		for (const [k, c] of [cx, cy, cz].entries()) n[k] += (local[a] * c) / ss;
	}
	const len = Math.hypot(n[0], n[1], n[2]) || 1;
	return { id: found.id, t: best, normal: n.map((v) => v / len) };
}

/** Less of a part than this, of 255, is hardly seen: a zone, or a beam of light. */
const HARDLY = 32;
const NO_ROWS = Object.fromEntries(
	SCENE_KINDS.map((kind) => [kind, { data: new Float32Array(0), count: 0 }]),
) as PlaceScene["kinds"];
/** How far along `d` the nearest part is that is seen, and seen through; null for none. */
export function glassAlong(scene: PlaceScene, o: number[], d: number[]): number | null {
	const only = { ...scene, kinds: NO_ROWS };
	return rayHit(only, o, d, (_, colour) => colour >>> 24 < HARDLY)?.t ?? null;
}

/**
 * What a press takes hold of: the part a ray meets, or, where the view has
 * said which it is that is `seen` there (-1 for none), that one, and where the
 * ray meets it. The two differ where parts meet or lie in each other, and for
 * a mesh, which to a ray is its box.
 */
export function partUnder(
	scene: PlaceScene,
	o: number[],
	d: number[],
	seen?: number,
): Pick<RayHit, "id" | "t"> | null {
	if (seen === undefined) return rayHit(scene, o, d);
	if (seen < 0) return null;
	const own = rayHit(scene, o, d, (id) => id !== seen);
	if (own) return own;
	// By the edge of its pixel: as far off as what is beside it.
	const by = rayHit(scene, o, d);
	return by && { id: seen, t: by.t };
}

/** The ground so little before a part does not hide it, studs: that is bedded in it, or level with it. */
const BEDDED = 0.1;
/** Whether what is `t` lengths of `d` off is hidden by the ground: `land` says whether that is within so many. */
export function isBehind(t: number, d: number[], land: (most: number) => boolean): boolean {
	const most = t - BEDDED / Math.hypot(...d);
	return most > 0 && land(most);
}

/** Whether anything in the place gives light of its own -- Neon, CrackedLava -- for the glow. */
/**
 * Whether any part's material has grain or a pattern: a place of Plastic and
 * SmoothPlastic has neither, and the shader can leave both out.
 */
export function sceneGrainy(scene: PlaceScene): boolean {
	for (const set of [scene.kinds, scene.translucent])
		for (const k of SCENE_KINDS) {
			const { data, count } = set[k];
			const words = new Uint32Array(data.buffer, data.byteOffset, data.length);
			for (let i = 0; i < count; i++) {
				const m = MATERIALS[words[i * SCENE_STRIDE + 14] & 255];
				if (m && (m.grain > 0 || m.pattern !== "none")) return true;
			}
		}
	return false;
}

export function sceneGlows(scene: PlaceScene): boolean {
	for (const set of [scene.kinds, scene.translucent])
		for (const k of SCENE_KINDS) {
			const { data, count } = set[k];
			const words = new Uint32Array(data.buffer, data.byteOffset, data.length);
			for (let i = 0; i < count; i++) if (rowGlows(words, i)) return true;
		}
	return false;
}

/** Whether any of a draw's rows can glow: see sceneGlows. */
export function rowsGlow({ data, count }: { data: Float32Array; count: number }): boolean {
	const words = new Uint32Array(data.buffer, data.byteOffset, data.length);
	for (let i = 0; i < count; i++) if (rowGlows(words, i)) return true;
	return false;
}

/**
 * Where the scene's glowing parts are, as spheres (x, y, z, radius, four
 * floats each): Neon's, and CrackedLava's apart, as its halo is a switch of
 * its own. The radius is half the box's diagonal, a mesh's reach left
 * generous at a whole diagonal.
 */
export function glowSpheres(scene: PlaceScene): { neon: Float32Array; lava: Float32Array } {
	const neon: number[] = [];
	const lava: number[] = [];
	for (const set of [scene.kinds, scene.translucent])
		for (const k of SCENE_KINDS) {
			const { data, count } = set[k];
			const words = new Uint32Array(data.buffer, data.byteOffset, data.length);
			for (let i = 0; i < count; i++) {
				const m = MATERIALS[words[i * SCENE_STRIDE + 14] & 255];
				if (!m) continue;
				const into = m.shade === MATERIAL_SHADE.neon ? neon : m.pattern === "lava" ? lava : null;
				if (!into) continue;
				glowSphere(data, i * SCENE_STRIDE, k === "mesh", into, into.length);
			}
		}
	return { neon: new Float32Array(neon), lava: new Float32Array(lava) };
}

/** The row at `o` of `data` as glowSpheres lists it, four floats into `out` from `at`. */
export function glowSphere(
	data: Float32Array,
	o: number,
	mesh: boolean,
	out: { [i: number]: number },
	at: number,
): void {
	let sq = 0;
	for (let a = 0; a < 9; a++) sq += data[o + a] * data[o + a];
	out[at] = data[o + 9];
	out[at + 1] = data[o + 10];
	out[at + 2] = data[o + 11];
	out[at + 3] = mesh ? Math.sqrt(sq) : Math.sqrt(sq) / 2;
}

/** The row at `o` of `data` as glowBoxes lists it, twelve floats into `out` from `at`. */
export function glowBox(
	data: Float32Array,
	o: number,
	mesh: boolean,
	out: { [i: number]: number },
	at: number,
): void {
	const grow = mesh ? 2 : 1;
	for (let a = 0; a < 9; a++) out[at + a] = data[o + a] * grow;
	out[at + 9] = data[o + 9];
	out[at + 10] = data[o + 10];
	out[at + 11] = data[o + 11];
}

/**
 * Where the rows whose id is in `ids` are in glowSpheres' and glowBoxes'
 * lists: for each that glows, whether it is CrackedLava's, its place in its
 * list, and its set, kind and row in the scene. Those lists follow the
 * scene's rows in order, so a row moved where it is keeps its place in them.
 */
export function glowPlaces(
	scene: PlaceScene,
	ids: ReadonlySet<number>,
): { lava: boolean; place: number; set: "kinds" | "translucent"; kind: SceneKind; row: number }[] {
	const out: ReturnType<typeof glowPlaces> = [];
	let neon = 0;
	let lava = 0;
	for (const set of ["kinds", "translucent"] as const)
		for (const kind of SCENE_KINDS) {
			const { data, count } = scene[set][kind];
			const words = new Uint32Array(data.buffer, data.byteOffset, data.length);
			for (let row = 0; row < count; row++) {
				const m = MATERIALS[words[row * SCENE_STRIDE + 14] & 255];
				if (!m) continue;
				const isLava = m.shade !== MATERIAL_SHADE.neon;
				if (isLava && m.pattern !== "lava") continue;
				const place = isLava ? lava++ : neon++;
				if (ids.has(words[row * SCENE_STRIDE + 13]))
					out.push({ lava: isLava, place, set, kind, row });
			}
		}
	return out;
}

/**
 * The scene's glowing parts' boxes, as glowSpheres sorts them: twelve floats
 * a part (its three axes, each a whole side, then its middle; see
 * highlightRect.ts), for the screen rectangle the glow's passes keep to. A
 * mesh's box twice its size each way, as generous as glowSpheres' diagonal.
 */
export function glowBoxes(scene: PlaceScene): { neon: Float32Array; lava: Float32Array } {
	const neon: number[] = [];
	const lava: number[] = [];
	for (const set of [scene.kinds, scene.translucent])
		for (const k of SCENE_KINDS) {
			const { data, count } = set[k];
			const words = new Uint32Array(data.buffer, data.byteOffset, data.length);
			for (let i = 0; i < count; i++) {
				const m = MATERIALS[words[i * SCENE_STRIDE + 14] & 255];
				if (!m) continue;
				const into = m.shade === MATERIAL_SHADE.neon ? neon : m.pattern === "lava" ? lava : null;
				if (!into) continue;
				glowBox(data, i * SCENE_STRIDE, k === "mesh", into, into.length);
			}
		}
	return { neon: new Float32Array(neon), lava: new Float32Array(lava) };
}

/** Whether row `i` of `words` is a part whose material gives off light: Neon, or CrackedLava. */
export function rowGlows(words: Uint32Array, i: number): boolean {
	const m = MATERIALS[words[i * SCENE_STRIDE + 14] & 255];
	return !!m && (m.shade === MATERIAL_SHADE.neon || m.pattern === "lava");
}

/**
 * The rows of `count` in `data` whose parts can glow, in a set of their own:
 * all the glow's source draws of the solid parts (see WebGpuView.drawGlow).
 * `rows` is the row of `data` each was.
 */
export function glowRows(
	data: Float32Array,
	count: number,
	box = false,
): { data: Float32Array; count: number; rows: Uint32Array } {
	const words = new Uint32Array(data.buffer, data.byteOffset, count * SCENE_STRIDE);
	const out = new Float32Array(count * SCENE_STRIDE);
	const marks = new Uint32Array(out.buffer);
	const rows = new Uint32Array(count);
	let n = 0;
	for (let i = 0; i < count; i++) {
		if (!rowGlows(words, i)) continue;
		out.set(data.subarray(i * SCENE_STRIDE, (i + 1) * SCENE_STRIDE), n * SCENE_STRIDE);
		// Drawn with the box: its mesh slot, unread there, gives way to GLOW_BOX.
		const look = n * SCENE_STRIDE + 14;
		if (box) marks[look] = ((marks[look] & ~0x7fff0000) | GLOW_BOX) >>> 0;
		rows[n] = i;
		n++;
	}
	return { data: out.slice(0, n * SCENE_STRIDE), count: n, rows: rows.slice(0, n) };
}

/**
 * Set in a glow row's look when its part is drawn as a box, whose faces are
 * squares in its unit coordinates: the glow then lights each pixel by how much
 * of it the face covers (glowCover in webgpu.ts). In the mesh slot's bits,
 * which a glow row drawn as a box has no use for.
 */
export const GLOW_BOX = 0x40000000;

/** A kind drawn as meshFor's box: block, and a MeshPart whose mesh is not here. */
export function boxShaped(kind: SceneKind): boolean {
	return kind === "block" || kind === "mesh";
}

export interface Mesh {
	vertices: Float32Array;
	indices: Uint16Array;
}

type V3 = [number, number, number];

function build(faces: V3[][]): Mesh {
	const v: number[] = [];
	const idx: number[] = [];
	for (const face of faces) {
		const [a, b, c] = face;
		const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
		const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
		const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
		const l = Math.hypot(n[0], n[1], n[2]) || 1;
		const base = v.length / 6;
		for (const p of face) v.push(p[0], p[1], p[2], n[0] / l, n[1] / l, n[2] / l);
		for (let i = 1; i < face.length - 1; i++) idx.push(base, base + i, base + i + 1);
	}
	return { vertices: new Float32Array(v), indices: new Uint16Array(idx) };
}

/**
 * Faces of a curved surface, each corner lit by the surface's own normal there
 * rather than its face's, so the curve reads smooth instead of faceted.
 */
function buildSmooth(faces: V3[][], normalAt: (p: V3) => V3): Mesh {
	const v: number[] = [];
	const idx: number[] = [];
	for (const face of faces) {
		const base = v.length / 6;
		for (const p of face) {
			const n = normalAt(p);
			const l = Math.hypot(n[0], n[1], n[2]) || 1;
			v.push(p[0], p[1], p[2], n[0] / l, n[1] / l, n[2] / l);
		}
		for (let i = 1; i < face.length - 1; i++) idx.push(base, base + i, base + i + 1);
	}
	return { vertices: new Float32Array(v), indices: new Uint16Array(idx) };
}

/** Two meshes as one. */
function merge(a: Mesh, b: Mesh): Mesh {
	const offset = a.vertices.length / 6;
	const indices = new Uint16Array(a.indices.length + b.indices.length);
	indices.set(a.indices);
	indices.set(
		b.indices.map((i) => i + offset),
		a.indices.length,
	);
	const vertices = new Float32Array(a.vertices.length + b.vertices.length);
	vertices.set(a.vertices);
	vertices.set(b.vertices, a.vertices.length);
	return { vertices, indices };
}

const h = 0.5;
function block(): Mesh {
	return build([
		[
			[h, -h, -h],
			[h, h, -h],
			[h, h, h],
			[h, -h, h],
		],
		[
			[-h, -h, h],
			[-h, h, h],
			[-h, h, -h],
			[-h, -h, -h],
		],
		[
			[-h, h, -h],
			[-h, h, h],
			[h, h, h],
			[h, h, -h],
		],
		[
			[-h, -h, h],
			[-h, -h, -h],
			[h, -h, -h],
			[h, -h, h],
		],
		[
			[-h, -h, h],
			[h, -h, h],
			[h, h, h],
			[-h, h, h],
		],
		[
			[h, -h, -h],
			[-h, -h, -h],
			[-h, h, -h],
			[h, h, -h],
		],
	]);
}

// Roblox's wedge: a full bottom and back (+Z), sloping from the top of the
// back down to the bottom of the front.
function wedge(): Mesh {
	return build([
		[
			[-h, -h, h],
			[h, -h, h],
			[h, h, h],
			[-h, h, h],
		],
		[
			[-h, -h, h],
			[-h, -h, -h],
			[h, -h, -h],
			[h, -h, h],
		],
		[
			[-h, h, h],
			[h, h, h],
			[h, -h, -h],
			[-h, -h, -h],
		],
		[
			[h, -h, -h],
			[h, h, h],
			[h, -h, h],
		],
		[
			[-h, -h, h],
			[-h, h, h],
			[-h, -h, -h],
		],
	]);
}

// The top corner over +X -Z, as raycasts onto Studio's have it (21 Dec 2026).
function cornerWedge(): Mesh {
	const top: V3 = [h, h, -h];
	return build([
		[
			[-h, -h, h],
			[-h, -h, -h],
			[h, -h, -h],
			[h, -h, h],
		],
		[[-h, -h, h], [h, -h, h], top],
		[[h, -h, h], [h, -h, -h], top],
		[[h, -h, -h], [-h, -h, -h], top],
		[[-h, -h, -h], [-h, -h, h], top],
	]);
}

// Along X, as a Roblox cylinder is: a smooth side, and a flat cap at each end
// wound to face out, as every face is, or the back-face cull drops it.
function cylinder(segments = 32): Mesh {
	const sides: V3[][] = [];
	const ring = (i: number): [number, number] => {
		const a = (i / segments) * Math.PI * 2;
		return [Math.cos(a) * h, Math.sin(a) * h];
	};
	const capL: V3[] = [];
	const capR: V3[] = [];
	for (let i = 0; i < segments; i++) {
		const [y0, z0] = ring(i);
		const [y1, z1] = ring(i + 1);
		sides.push([
			[-h, y0, z0],
			[-h, y1, z1],
			[h, y1, z1],
			[h, y0, z0],
		]);
		capR.push([h, y0, z0]);
		capL.unshift([-h, y0, z0]);
	}
	return merge(
		buildSmooth(sides, (p) => [0, p[1], p[2]]),
		build([capR, capL]),
	);
}

function ball(rings = 10, segments = 16): Mesh {
	const faces: V3[][] = [];
	const at = (r: number, s: number): V3 => {
		const t = (r / rings) * Math.PI;
		const p = (s / segments) * Math.PI * 2;
		return [Math.sin(t) * Math.cos(p) * h, Math.cos(t) * h, Math.sin(t) * Math.sin(p) * h];
	};
	for (let r = 0; r < rings; r++) {
		for (let s = 0; s < segments; s++) {
			const a = at(r, s);
			const b = at(r, s + 1);
			const c = at(r + 1, s + 1);
			const d = at(r + 1, s);
			if (r === 0) faces.push([a, c, d]);
			else if (r === rings - 1) faces.push([a, b, d]);
			else faces.push([a, b, c, d]);
		}
	}
	return buildSmooth(faces, (p) => p);
}

/** A cone along +X, its base at x = -0.5 and its point at +0.5, as the cylinder lies along X. */
function cone(segments = 24): Mesh {
	const v: number[] = [];
	const idx: number[] = [];
	const h = 0.5;
	const slope = Math.atan2(h * 2, h);
	for (let i = 0; i < segments; i++) {
		const a0 = (i / segments) * Math.PI * 2;
		const a1 = ((i + 1) / segments) * Math.PI * 2;
		const am = (a0 + a1) / 2;
		// The side, with a normal leaning towards the point.
		const nx = Math.cos(slope);
		const nr = Math.sin(slope);
		const base = v.length / 6;
		v.push(-h, Math.cos(a0) * h, Math.sin(a0) * h, nx, Math.cos(am) * nr, Math.sin(am) * nr);
		v.push(h, 0, 0, nx, Math.cos(am) * nr, Math.sin(am) * nr);
		v.push(-h, Math.cos(a1) * h, Math.sin(a1) * h, nx, Math.cos(am) * nr, Math.sin(am) * nr);
		idx.push(base, base + 2, base + 1);
		// The base.
		const cap = v.length / 6;
		v.push(
			-h,
			0,
			0,
			-1,
			0,
			0,
			-h,
			Math.cos(a0) * h,
			Math.sin(a0) * h,
			-1,
			0,
			0,
			-h,
			Math.cos(a1) * h,
			Math.sin(a1) * h,
			-1,
			0,
			0,
		);
		// Wound to face -X, away from the point.
		idx.push(cap, cap + 2, cap + 1);
	}
	return { vertices: new Float32Array(v), indices: new Uint16Array(idx) };
}

export function meshFor(kind: SceneKind | "cone"): Mesh {
	switch (kind) {
		case "wedge":
			return wedge();
		case "cornerWedge":
			return cornerWedge();
		case "cylinder":
			return cylinder();
		case "ball":
			return ball();
		case "cone":
			return cone();
		default:
			return block();
	}
}

/**
 * A unit box's twelve edges, each as a band to be drawn a few pixels wide: four
 * vertices an edge, each holding both of its ends (position and normal, in the
 * layout the solids use), told apart by their index -- bit 0 the side of the
 * band, bit 1 the end. The vertex shader widens them on screen.
 */
export function boxEdges(): { vertices: Float32Array; indices: Uint16Array } {
	const h = 0.5;
	const corner = (c: number) => [c & 4 ? h : -h, c & 2 ? h : -h, c & 1 ? h : -h];
	const v: number[] = [];
	const idx: number[] = [];
	for (let a = 0; a < 8; a++)
		for (const bit of [4, 2, 1]) {
			if (a & bit) continue;
			const base = v.length / 6;
			for (let k = 0; k < 4; k++) v.push(...corner(a), ...corner(a | bit));
			idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
		}
	return { vertices: new Float32Array(v), indices: new Uint16Array(idx) };
}

/**
 * A mesh's edges for a wireframe, as pairs of vertex indices: each edge of
 * its triangles once, leaving out those between two triangles that lie in one
 * plane, so a box shows its six faces rather than their diagonals. Vertices
 * are split per face, so an edge is known by where its ends are.
 */
export function featureEdges(mesh: {
	vertices: Float32Array;
	indices: Uint16Array | Uint32Array;
}): Uint32Array {
	const v = mesh.vertices;
	const ix = mesh.indices;
	const stride = 6;
	// Each vertex's position, as one number per place.
	const places = new Map<string, number>();
	const place = new Uint32Array(v.length / stride);
	for (let i = 0; i < place.length; i++) {
		const key = `${v[i * stride]},${v[i * stride + 1]},${v[i * stride + 2]}`;
		let p = places.get(key);
		if (p === undefined) {
			p = places.size;
			places.set(key, p);
		}
		place[i] = p;
	}
	const n = places.size;
	const edges = new Map<
		number,
		{ a: number; b: number; nx: number; ny: number; nz: number; keep: boolean }
	>();
	for (let t = 0; t + 2 < ix.length; t += 3) {
		const tri = [ix[t], ix[t + 1], ix[t + 2]];
		const p = tri.map((i) => [v[i * stride], v[i * stride + 1], v[i * stride + 2]]);
		const ux = p[1][0] - p[0][0];
		const uy = p[1][1] - p[0][1];
		const uz = p[1][2] - p[0][2];
		const wx = p[2][0] - p[0][0];
		const wy = p[2][1] - p[0][1];
		const wz = p[2][2] - p[0][2];
		let nx = uy * wz - uz * wy;
		let ny = uz * wx - ux * wz;
		let nz = ux * wy - uy * wx;
		const len = Math.hypot(nx, ny, nz);
		if (len === 0) continue;
		nx /= len;
		ny /= len;
		nz /= len;
		for (let e = 0; e < 3; e++) {
			const a = tri[e];
			const b = tri[(e + 1) % 3];
			const pa = place[a];
			const pb = place[b];
			if (pa === pb) continue;
			const key = Math.min(pa, pb) * n + Math.max(pa, pb);
			const seen = edges.get(key);
			if (!seen) edges.set(key, { a, b, nx, ny, nz, keep: true });
			// A second face along it: kept only if it turns away from the first.
			else seen.keep = seen.nx * nx + seen.ny * ny + seen.nz * nz < 0.999;
		}
	}
	const out: number[] = [];
	for (const e of edges.values()) if (e.keep) out.push(e.a, e.b);
	return new Uint32Array(out);
}
