/**
 * A place's adornments and ForceFields, as the 3D view draws them: read once
 * from the DataModel and sent with the scene, as rows in the scene's 15-word
 * layout (see `scene.ts`), each drawn flat in its Color3 over the place by
 * `../app/viewport/adornments.ts`.
 *
 * - A SelectionBox is twelve bars LineThickness thick round its Adornee's box
 *   (a Model's bounding box, square to its pivot), and the box's faces in
 *   SurfaceColor3 where SurfaceTransparency is under 1.
 * - A SelectionSphere is a ball round its Adornee, in SurfaceColor3, and three
 *   rings round it in Color3.
 * - A SurfaceSelection is its Adornee's TargetSurface face, in Color3.
 * - A Box, Cone, Cylinder, Sphere or LineHandleAdornment is its shape at its
 *   Adornee's CFrame times its own CFrame, moved by SizeRelativeOffset. A
 *   cylinder stands along its CFrame's Z; a cone's base is at its CFrame and
 *   its point Height along LookVector, as is a line's end. A line's Thickness
 *   is in pixels.
 * - Handles are balls (Style Resize) or arrows (Movement) off each of Faces,
 *   and ArcHandles a ring round each of Axes: the same size on the screen
 *   however far off, over everything.
 * - A ForceField with Visible on, in a Model, is a shell round each of the
 *   Model's parts in Roswaal's ForceField look: the ForceField material's.
 *
 * None is drawn without an Adornee in Workspace, nor with Visible off or
 * Transparency 1. Where Adornee is not set, the parent is adorned where it
 * can be (`autoAdornee`): Roswaal's own help, as a game draws nothing. AlwaysOnTop, or Shading XRay, XRayShaded or AlwaysOnTop,
 * draws a handle adornment over everything, in ZIndex order. Shading Shaded
 * shades it as the tools' handles are, not by the place's lights.
 *
 * Fitted to Roblox's Creator Documentation for each property; sizes Studio
 * leaves to itself (Handles, ArcHandles, the sphere's rings) are Roswaal's.
 */

import { autoAdornee } from "../../../core/rbx/adornee.js";
import type { RbxInstance } from "../../../core/rbx/dom.js";
import { modelPivot, PARTS, partOwn } from "./scene.js";

/** The shapes adornment rows are drawn as: the parts' meshes, and the handles' cone. */
export const ADORN_SHAPES = ["block", "wedge", "cornerWedge", "cylinder", "ball", "cone"] as const;
export type AdornShape = (typeof ADORN_SHAPES)[number];

/**
 * The rows to draw, by shape: those tested against the place's depth first,
 * `top` those over everything, in ZIndex order. Rows as numbers, for the wire
 * as the rest of the scene's fields are: `instanceData` makes them a buffer.
 */
export interface SceneAdornments {
	depth: Partial<Record<AdornShape, number[]>>;
	top: Partial<Record<AdornShape, number[]>>;
}

/**
 * A row's look, which no material reads here: how it is shaded in its low
 * two bits (ADORN_FLAT, ADORN_SHADED, ADORN_FORCEFIELD); ADORN_SCREEN, its
 * columns in pixels, the same size on the screen however far off, and moved
 * from its middle by the signed 16-bit number in the top half, over 256,
 * times the column ADORN_COLUMN names; ADORN_LINE, its second and third
 * columns in pixels.
 */
export const ADORN_FLAT = 0;
export const ADORN_SHADED = 1;
export const ADORN_FORCEFIELD = 2;
export const ADORN_SCREEN = 8;
export const ADORN_LINE = 16;
/** The column ADORN_SCREEN's offset runs along, in these two bits. */
export const ADORN_COLUMN_SHIFT = 5;
/** Where the offset starts, and how many of its steps make one column. */
export const ADORN_OFFSET_SHIFT = 16;
export const ADORN_OFFSET_STEPS = 256;

/** The classes read here: a place with none is not walked for them. */
export const ADORN_CLASSES: ReadonlySet<string> = new Set([
	"SelectionBox",
	"SelectionSphere",
	"SurfaceSelection",
	"BoxHandleAdornment",
	"ConeHandleAdornment",
	"CylinderHandleAdornment",
	"SphereHandleAdornment",
	"LineHandleAdornment",
	"Handles",
	"ArcHandles",
	"ForceField",
]);

/** GuiBase3d's Color3 where a file has none: Studio's blue. */
const BLUE = [13 / 255, 105 / 255, 172 / 255];
/** How far a ForceField's shell stands off its part, in studs. */
export const FORCEFIELD_GAP = 0.1;
/** Its colour: Roswaal's, as the ForceField material is drawn. */
export const FORCEFIELD_COLOUR = [0.45, 0.75, 1];
/** Handles, in pixels: a ball's width and its middle's distance from the face; an arrow's shaft and head. */
const HANDLE_BALL = 16;
const HANDLE_GAP = 26;
const ARROW_SHAFT = 24;
const ARROW_SHAFT_WIDTH = 3;
const ARROW_HEAD = 11;
const ARROW_HEAD_WIDTH = 10;
/** ArcHandles' rings, in pixels: radius, thickness, and pieces round. */
const ARC_RADIUS = 72;
const ARC_THICK = 3;
const ARC_PIECES = 48;
/** Each axis's ring colour, X Y Z, as Studio's Rotate tool colours them. */
const ARC_COLOURS = [
	[0.9, 0.22, 0.2],
	[0.3, 0.8, 0.25],
	[0.2, 0.45, 0.95],
];
/** A SelectionSphere's rings, as a share of its radius. */
const SPHERE_RING = 0.02;
const SPHERE_PIECES = 32;

type V = readonly number[];
type Frame = { position: number[]; rotation: number[] };

const add = (a: V, b: V, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const scale = (a: V, k: number) => [a[0] * k, a[1] * k, a[2] * k];
const len = (a: V) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V) => scale(a, 1 / (len(a) || 1));
const cross = (a: V, b: V) => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0],
];
const column = (f: Frame, j: number) => [f.rotation[j], f.rotation[3 + j], f.rotation[6 + j]];

/** `f` times the point `o`. */
function point(f: Frame, o: V): number[] {
	const r = f.rotation;
	return [0, 1, 2].map(
		(a) => f.position[a] + r[a * 3] * o[0] + r[a * 3 + 1] * o[1] + r[a * 3 + 2] * o[2],
	);
}

/** `a` then `b`: CFrame multiplication. */
function compose(a: Frame, b: Frame): Frame {
	const r = a.rotation;
	const s = b.rotation;
	const rotation = Array.from({ length: 9 }, (_, n) => {
		const i = Math.floor(n / 3);
		const j = n % 3;
		return r[i * 3] * s[j] + r[i * 3 + 1] * s[3 + j] + r[i * 3 + 2] * s[6 + j];
	});
	return { rotation, position: point(a, b.position) };
}

function num(inst: RbxInstance, name: string, fallback: number): number {
	const v = inst.props.get(name)?.value;
	return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

function vec(inst: RbxInstance, name: string, fallback: number[]): number[] {
	const v = inst.props.get(name)?.value;
	return Array.isArray(v) && v.length >= 3 && v.every((x) => typeof x === "number")
		? (v as number[]).slice(0, 3)
		: fallback;
}

function frameProp(inst: RbxInstance, name: string): Frame | undefined {
	const cf = inst.props.get(name)?.value as Frame | undefined;
	return cf && Array.isArray(cf.rotation) && Array.isArray(cf.position)
		? { rotation: [...cf.rotation], position: [...cf.position] }
		: undefined;
}

/** Whether `inst` is a part: anything with a CFrame and a Size. */
function isPart(inst: RbxInstance): boolean {
	return (
		PARTS.has(inst.className) ||
		(inst.props.has("CFrame") && (inst.props.has("Size") || inst.props.has("size")))
	);
}

const isModel = (inst: RbxInstance) =>
	inst.className === "Model" || inst.className === "Actor" || inst.props.has("WorldPivotData");

function partSize(inst: RbxInstance): number[] | undefined {
	const v = inst.props.get("size")?.value ?? inst.props.get("Size")?.value;
	return Array.isArray(v) ? (v as number[]) : undefined;
}

/** The parts in `inst`, it among them. */
function partsIn(inst: RbxInstance, out: RbxInstance[] = []): RbxInstance[] {
	if (isPart(inst)) out.push(inst);
	for (const child of inst.children) partsIn(child, out);
	return out;
}

/** A Model's bounding box: square to its pivot, else the world, round every part in it. */
export function modelBox(model: RbxInstance): { frame: Frame; size: number[] } | undefined {
	const pivot = modelPivot(model);
	const r = pivot?.rotation ?? [1, 0, 0, 0, 1, 0, 0, 0, 1];
	const lo = [Infinity, Infinity, Infinity];
	const hi = [-Infinity, -Infinity, -Infinity];
	for (const part of partsIn(model)) {
		const cf = frameProp(part, "CFrame");
		const size = partSize(part);
		if (!cf || !size) continue;
		for (let c = 0; c < 8; c++) {
			const corner = point(cf, [
				(c & 1 ? 0.5 : -0.5) * size[0],
				(c & 2 ? 0.5 : -0.5) * size[1],
				(c & 4 ? 0.5 : -0.5) * size[2],
			]);
			for (let j = 0; j < 3; j++) {
				const along = corner[0] * r[j] + corner[1] * r[3 + j] + corner[2] * r[6 + j];
				lo[j] = Math.min(lo[j], along);
				hi[j] = Math.max(hi[j], along);
			}
		}
	}
	if (lo[0] === Infinity) return undefined;
	const mid = [0, 1, 2].map((j) => (lo[j] + hi[j]) / 2);
	return {
		frame: { rotation: [...r], position: point({ rotation: r, position: [0, 0, 0] }, mid) },
		size: [0, 1, 2].map((j) => hi[j] - lo[j]),
	};
}

/**
 * What an adornment is round: its frame and size, a part's own or a Model's
 * box. Its Adornee, or with none set its parent (`autoAdornee`).
 */
function adorned(
	inst: RbxInstance,
	partsOnly: boolean,
	inWorkspace: (at: RbxInstance) => boolean,
): { frame: Frame; size: number[] } | undefined {
	const to =
		(inst.props.get("Adornee")?.value as RbxInstance | null | undefined) ?? autoAdornee(inst);
	if (!to || typeof to !== "object" || !("className" in to) || !inWorkspace(to)) return undefined;
	if (isPart(to)) {
		const frame = frameProp(to, "CFrame");
		const size = partSize(to);
		return frame && size ? { frame, size } : undefined;
	}
	if (partsOnly || !isModel(to)) return undefined;
	return modelBox(to);
}

/** Rows being made, by shape and by whether they are over everything. */
class Rows {
	readonly depth: Record<AdornShape, number[]> = empty();
	readonly top: { z: number; shape: AdornShape; row: number[] }[] = [];

	push(
		shape: AdornShape,
		c0: V,
		c1: V,
		c2: V,
		p: V,
		rgb: V,
		alpha: number,
		look: number,
		top?: number,
	): void {
		const a = Math.round(Math.max(0, Math.min(1, alpha)) * 255);
		if (a === 0) return;
		const c = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255);
		const colour = (c(rgb[0]) | (c(rgb[1]) << 8) | (c(rgb[2]) << 16) | (a << 24)) >>> 0;
		const row = [...c0, ...c1, ...c2, ...p, colour, NO_ID, look >>> 0];
		if (top === undefined) for (const w of row) this.depth[shape].push(w);
		else this.top.push({ z: top, shape, row });
	}

	done(): SceneAdornments | undefined {
		const top = empty();
		// Over everything in ZIndex order, the higher drawn later; the same in the order found.
		const order = this.top
			.map((t, i) => [t.z, i] as const)
			.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
		for (const [, i] of order) for (const w of this.top[i].row) top[this.top[i].shape].push(w);
		const pack = (from: Record<AdornShape, number[]>) => {
			const out: Partial<Record<AdornShape, number[]>> = {};
			for (const s of ADORN_SHAPES) if (from[s].length > 0) out[s] = from[s];
			return out;
		};
		const depth = pack(this.depth);
		const over = pack(top);
		if (Object.keys(depth).length === 0 && Object.keys(over).length === 0) return undefined;
		return { depth, top: over };
	}
}

/** A row's id where it has none: never picked. */
const NO_ID = 0xfffffffe;

function empty(): Record<AdornShape, number[]> {
	return { block: [], wedge: [], cornerWedge: [], cylinder: [], ball: [], cone: [] };
}

/** A look for a screen-sized row moved `offset` times its column `column`. */
export function screenLook(shade: number, column: number, offset: number): number {
	const steps = Math.max(-32768, Math.min(32767, Math.round(offset * ADORN_OFFSET_STEPS)));
	return (
		(shade |
			ADORN_SCREEN |
			(column << ADORN_COLUMN_SHIFT) |
			((steps & 0xffff) << ADORN_OFFSET_SHIFT)) >>>
		0
	);
}

/** A box `size` big at `f`, its axes `f`'s. */
function box(rows: Rows, f: Frame, size: V, rgb: V, alpha: number, look: number, top?: number) {
	rows.push(
		"block",
		scale(column(f, 0), size[0]),
		scale(column(f, 1), size[1]),
		scale(column(f, 2), size[2]),
		f.position,
		rgb,
		alpha,
		look,
		top,
	);
}

/** A bar from `a` to `b`, `thick` square. */
function bar(rows: Rows, a: V, b: V, thick: number, rgb: V, alpha: number) {
	const d = add(b, a, -1);
	const n = norm(d);
	const u = norm(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
	rows.push(
		"block",
		d,
		scale(u, thick),
		scale(cross(n, u), thick),
		scale(add(a, b), 0.5),
		rgb,
		alpha,
		ADORN_FLAT,
	);
}

/** A ring of short cylinders round unit `axis` at `centre`, radius `r`, `thick` across. */
function ring(
	rows: Rows,
	centre: V,
	axis: V,
	r: number,
	thick: number,
	rgb: V,
	alpha: number,
	pieces: number,
	look = ADORN_FLAT,
	top?: number,
) {
	const n = norm(axis);
	const u = norm(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
	const v = cross(n, u);
	for (let i = 0; i < pieces; i++) {
		const t0 = (i / pieces) * Math.PI * 2;
		const t1 = ((i + 1) / pieces) * Math.PI * 2;
		const tm = (t0 + t1) / 2;
		const radial = add(scale(u, Math.cos(tm)), v, Math.sin(tm));
		const tangent = add(scale(u, -Math.sin(tm)), v, Math.cos(tm));
		// A touch longer than the chord, so the joins do not show.
		const chord = 2 * r * Math.sin(Math.PI / pieces) * 1.15;
		// Along, out and down the axis: right-handed, so not drawn inside out.
		const c0 = scale(tangent, chord);
		const c1 = scale(radial, thick);
		const c2 = scale(n, -thick);
		if (look & ADORN_SCREEN)
			rows.push(
				"cylinder",
				c0,
				c1,
				c2,
				centre,
				rgb,
				alpha,
				screenLook(look & 3, 1, r / thick),
				top,
			);
		else rows.push("cylinder", c0, c1, c2, add(centre, radial, r), rgb, alpha, look, top);
	}
}

/** The faces of a NormalId, as Enum.NormalId numbers them: Right, Top, Back, Left, Bottom, Front. */
const NORMALS = [
	[1, 0, 0],
	[0, 1, 0],
	[0, 0, 1],
	[-1, 0, 0],
	[0, -1, 0],
	[0, 0, -1],
];

function selectionBox(rows: Rows, inst: RbxInstance, on: { frame: Frame; size: number[] }) {
	const { frame, size } = on;
	const surfaceAlpha = 1 - num(inst, "SurfaceTransparency", 1);
	if (surfaceAlpha > 0)
		box(
			rows,
			frame,
			size.map((s) => s + 0.02),
			vec(inst, "SurfaceColor3", BLUE),
			surfaceAlpha,
			ADORN_FLAT,
		);
	const t = num(inst, "LineThickness", 0.15);
	const alpha = 1 - num(inst, "Transparency", 0);
	if (t <= 0 || alpha <= 0) return;
	const rgb = vec(inst, "Color3", BLUE);
	// Each bar just outside the box, so the box is inside the lines: those along
	// X reach over the corners, the others stop at them.
	const h = size.map((s) => s / 2 + t / 2);
	for (let a = 0; a < 3; a++) {
		const b = (a + 1) % 3;
		const c = (a + 2) % 3;
		const reach = a === 0 ? h[0] + t / 2 : size[a] / 2;
		for (const sb of [-1, 1])
			for (const sc of [-1, 1]) {
				const from = [0, 0, 0];
				const to = [0, 0, 0];
				from[a] = -reach;
				to[a] = reach;
				from[b] = to[b] = sb * h[b];
				from[c] = to[c] = sc * h[c];
				bar(rows, point(frame, from), point(frame, to), t, rgb, alpha);
			}
	}
}

function selectionSphere(rows: Rows, inst: RbxInstance, on: { frame: Frame; size: number[] }) {
	const r = len(on.size) / 2;
	const centre = on.frame.position;
	const surfaceAlpha = 1 - num(inst, "SurfaceTransparency", 1);
	if (surfaceAlpha > 0) {
		const d = 2 * r;
		rows.push(
			"ball",
			[d, 0, 0],
			[0, d, 0],
			[0, 0, d],
			centre,
			vec(inst, "SurfaceColor3", BLUE),
			surfaceAlpha,
			ADORN_FLAT,
		);
	}
	const alpha = 1 - num(inst, "Transparency", 0);
	if (alpha <= 0) return;
	const rgb = vec(inst, "Color3", BLUE);
	for (let j = 0; j < 3; j++)
		ring(
			rows,
			centre,
			column(on.frame, j),
			r,
			Math.max(0.03, r * SPHERE_RING),
			rgb,
			alpha,
			SPHERE_PIECES,
		);
}

function surfaceSelection(rows: Rows, inst: RbxInstance, on: { frame: Frame; size: number[] }) {
	const alpha = 1 - num(inst, "Transparency", 0);
	if (alpha <= 0) return;
	const face = Math.max(0, Math.min(5, Math.round(num(inst, "TargetSurface", 0))));
	const n = NORMALS[face];
	const axis = face % 3;
	const size = on.size.map((s, j) => (j === axis ? 0.02 : s + 0.02));
	const at = on.size.map((s, j) => (j === axis ? (n[j] * s) / 2 + n[j] * 0.01 : 0));
	box(
		rows,
		{ rotation: on.frame.rotation, position: point(on.frame, at) },
		size,
		vec(inst, "Color3", BLUE),
		alpha,
		ADORN_FLAT,
	);
}

/** A handle adornment's shading, and its ZIndex where it is drawn over everything. */
function handleDrawing(inst: RbxInstance): { shade: number; top?: number } {
	// AdornShading: Default 0, Shaded 1, XRay 2, XRayShaded 3, AlwaysOnTop 4.
	const shading = num(inst, "Shading", 0);
	const shade = shading === 1 || shading === 3 ? ADORN_SHADED : ADORN_FLAT;
	const over = inst.props.get("AlwaysOnTop")?.value === true || shading >= 2;
	return over ? { shade, top: num(inst, "ZIndex", -1) } : { shade };
}

function handleAdornment(rows: Rows, inst: RbxInstance, on: { frame: Frame; size: number[] }) {
	const alpha = 1 - num(inst, "Transparency", 0);
	if (alpha <= 0) return;
	const rgb = vec(inst, "Color3", BLUE);
	const { shade, top } = handleDrawing(inst);
	const offset = vec(inst, "SizeRelativeOffset", [0, 0, 0]).map((o, j) => (o * on.size[j]) / 2);
	const base = { rotation: on.frame.rotation, position: point(on.frame, offset) };
	const f = compose(
		base,
		frameProp(inst, "CFrame") ?? { rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], position: [0, 0, 0] },
	);
	const x = column(f, 0);
	const y = column(f, 1);
	const z = column(f, 2);
	switch (inst.className) {
		case "BoxHandleAdornment":
			box(
				rows,
				f,
				vec(inst, "Size", [1, 1, 1]).map((s) => Math.abs(s)),
				rgb,
				alpha,
				shade,
				top,
			);
			return;
		case "SphereHandleAdornment": {
			const d = 2 * Math.abs(num(inst, "Radius", 1));
			rows.push("ball", scale(x, d), scale(y, d), scale(z, d), f.position, rgb, alpha, shade, top);
			return;
		}
		case "CylinderHandleAdornment": {
			const h = num(inst, "Height", 1);
			const d = 2 * Math.abs(num(inst, "Radius", 1));
			// The unit cylinder's X along Z: Z, X, Y is right-handed.
			rows.push(
				"cylinder",
				scale(z, h),
				scale(x, d),
				scale(y, d),
				f.position,
				rgb,
				alpha,
				shade,
				top,
			);
			return;
		}
		case "ConeHandleAdornment": {
			const h = num(inst, "Height", 2);
			const d = 2 * Math.abs(num(inst, "Radius", 0.5));
			// Base at the CFrame, point along LookVector (-Z): -Z, X, -Y is right-handed.
			rows.push(
				"cone",
				scale(z, -h),
				scale(x, d),
				scale(y, -d),
				add(f.position, z, -h / 2),
				rgb,
				alpha,
				shade,
				top,
			);
			return;
		}
		case "LineHandleAdornment": {
			const l = num(inst, "Length", 5);
			const thick = Math.max(1, num(inst, "Thickness", 1));
			rows.push(
				"cylinder",
				scale(z, -l),
				scale(x, thick),
				scale(y, -thick),
				add(f.position, z, -l / 2),
				rgb,
				alpha,
				ADORN_LINE | shade,
				top,
			);
			return;
		}
	}
}

/** Handles: a ball or an arrow off each face Faces names, the same size on the screen. */
function handles(rows: Rows, inst: RbxInstance, on: { frame: Frame; size: number[] }) {
	const alpha = 1 - num(inst, "Transparency", 0);
	if (alpha <= 0) return;
	const rgb = vec(inst, "Color3", BLUE);
	const faces = num(inst, "Faces", 63);
	const movement = num(inst, "Style", 0) === 1;
	for (let face = 0; face < 6; face++) {
		if (!(faces & (1 << face))) continue;
		const axis = face % 3;
		const n = scale(column(on.frame, axis), NORMALS[face][axis]);
		const at = add(on.frame.position, n, on.size[axis] / 2);
		const u = norm(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
		const v = cross(n, u);
		if (!movement) {
			const d = HANDLE_BALL;
			rows.push(
				"ball",
				scale(n, d),
				scale(u, d),
				scale(v, d),
				at,
				rgb,
				alpha,
				screenLook(ADORN_SHADED, 0, HANDLE_GAP / d),
				0,
			);
			continue;
		}
		const gap = HANDLE_GAP - HANDLE_BALL / 2;
		rows.push(
			"cylinder",
			scale(n, ARROW_SHAFT),
			scale(u, ARROW_SHAFT_WIDTH),
			scale(v, ARROW_SHAFT_WIDTH),
			at,
			rgb,
			alpha,
			screenLook(ADORN_SHADED, 0, (gap + ARROW_SHAFT / 2) / ARROW_SHAFT),
			0,
		);
		rows.push(
			"cone",
			scale(n, ARROW_HEAD),
			scale(u, ARROW_HEAD_WIDTH),
			scale(v, ARROW_HEAD_WIDTH),
			at,
			rgb,
			alpha,
			screenLook(ADORN_SHADED, 0, (gap + ARROW_SHAFT + ARROW_HEAD / 2) / ARROW_HEAD),
			0,
		);
	}
}

/** ArcHandles: a ring round each axis Axes names, through the Adornee's middle. */
function arcHandles(rows: Rows, inst: RbxInstance, on: { frame: Frame; size: number[] }) {
	const alpha = 1 - num(inst, "Transparency", 0);
	if (alpha <= 0) return;
	const axes = num(inst, "Axes", 7);
	for (let a = 0; a < 3; a++) {
		if (!(axes & (1 << a))) continue;
		ring(
			rows,
			on.frame.position,
			column(on.frame, a),
			ARC_RADIUS,
			ARC_THICK,
			ARC_COLOURS[a],
			alpha,
			ARC_PIECES,
			ADORN_SCREEN | ADORN_SHADED,
			0,
		);
	}
}

/** A ForceField's shell: each drawn part in its Model, a touch larger, in the ForceField look. */
function forceField(rows: Rows, model: RbxInstance) {
	for (const part of partsIn(model)) {
		const row = partOwn(part, 0, false).row;
		if (!row || row.set === "ghost") continue;
		const w = row.words;
		const grow = (c: number[]) => {
			const l = len(c);
			return l > 0 ? scale(c, (l + 2 * FORCEFIELD_GAP) / l) : c;
		};
		const shape: AdornShape = row.kind === "mesh" ? "block" : row.kind;
		rows.push(
			shape,
			grow(w.slice(0, 3)),
			grow(w.slice(3, 6)),
			grow(w.slice(6, 9)),
			w.slice(9, 12),
			FORCEFIELD_COLOUR,
			1,
			ADORN_FORCEFIELD,
		);
	}
}

/** Every adornment and ForceField under `workspace` that draws, as rows: none where none does. */
export function sceneAdornments(workspace: RbxInstance | undefined): SceneAdornments | undefined {
	if (!workspace) return undefined;
	const inWorkspace = (inst: RbxInstance): boolean => {
		for (let at: RbxInstance | null | undefined = inst; at; at = at.parent)
			if (at === workspace) return true;
		return false;
	};
	const rows = new Rows();
	const visit = (inst: RbxInstance) => {
		if (ADORN_CLASSES.has(inst.className)) adornment(rows, inst, inWorkspace);
		for (const child of inst.children) visit(child);
	};
	visit(workspace);
	return rows.done();
}

function adornment(rows: Rows, inst: RbxInstance, inWorkspace: (at: RbxInstance) => boolean) {
	if (inst.props.get("Visible")?.value === false) return;
	if (inst.className === "ForceField") {
		const parent = inst.parent;
		if (parent && isModel(parent)) forceField(rows, parent);
		return;
	}
	const partsOnly =
		inst.className === "SurfaceSelection" ||
		inst.className === "Handles" ||
		inst.className === "ArcHandles";
	const on = adorned(inst, partsOnly, inWorkspace);
	if (!on) return;
	switch (inst.className) {
		case "SelectionBox":
			selectionBox(rows, inst, on);
			return;
		case "SelectionSphere":
			selectionSphere(rows, inst, on);
			return;
		case "SurfaceSelection":
			surfaceSelection(rows, inst, on);
			return;
		case "Handles":
			handles(rows, inst, on);
			return;
		case "ArcHandles":
			arcHandles(rows, inst, on);
			return;
		default:
			handleAdornment(rows, inst, on);
	}
}
