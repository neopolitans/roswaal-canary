/**
 * The tools' handles as solid shapes: shafts, cone tips, sphere ends, and rings
 * made of short cylinders so a ring's thickness does not grow with its size.
 * Each is an instance in the scene's 14-word layout, drawn over the place as
 * gizmoDraw.ts says.
 */

import { instanceData, SCENE_STRIDE } from "../../core/scene.js";
import { type Mesh, meshFor } from "./geometry.js";

export const HANDLE_KINDS = ["cylinder", "cone", "ball"] as const;
export type HandleKind = (typeof HANDLE_KINDS)[number];
export type Handles = Record<HandleKind, Float32Array>;

export function handleMesh(kind: HandleKind): Mesh {
	return meshFor(kind);
}

/**
 * The shape a handle's dark edge is drawn from: the handle's own, with the way
 * each vertex grows in its normal's slot, so that no two faces come apart as
 * they would along their own. A shaft grows round itself and not at its flat
 * ends (none, 0 0 0): a ring is short shafts, and each showed where it met
 * the next.
 */
export function handleEdgeMesh(kind: HandleKind): Mesh {
	const { vertices, indices } = handleMesh(kind);
	const out = vertices.slice();
	for (let i = 0; i < out.length && kind !== "ball"; i += 6) {
		const [, y, z] = out.subarray(i, i + 3);
		const r = Math.hypot(y, z);
		const point = kind === "cone" && r < 1e-6 && out[i] > 0;
		const end = kind === "cylinder" && Math.abs(out[i + 3]) > 0.5;
		out.set(end || r < 1e-6 ? [point ? 1 : 0, 0, 0] : [0, y / r, z / r], i + 3);
	}
	return { vertices: out, indices };
}

const NO_ID = 0xfffffffe;

const sub = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: number[], b: number[], k = 1) => [
	a[0] + b[0] * k,
	a[1] + b[1] * k,
	a[2] + b[2] * k,
];
const scale = (a: number[], k: number) => [a[0] * k, a[1] * k, a[2] * k];
const len = (a: number[]) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: number[]) => scale(a, 1 / (len(a) || 1));
const cross = (a: number[], b: number[]) => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0],
];
/** Two directions square to `d` and to each other. */
function perpendicular(d: number[]): [number[], number[]] {
	const n = norm(d);
	const other = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
	const u = norm(cross(n, other));
	return [u, cross(n, u)];
}

/** How a handle stands out from the others: under the pointer or held, and beside one held. */
export type HandleState = "rest" | "hot" | "aside";
/** Each state's thickness, times a handle's own. Never by colour alone. */
export const HANDLE_THICK: Record<HandleState, number> = { rest: 1, hot: 1.45, aside: 0.6 };
export const BALL_WIDE: Record<HandleState, number> = { rest: 1, hot: 1.3, aside: 0.8 };
/** An instance's alpha: a hot one's says so, and its dark edge is drawn wider (gizmoDraw.ts). */
const HOT = 200;

export class HandleBuilder {
	/** They are before all of the place, and none of it hides them. */
	onTop = false;
	/** The next shapes' state. */
	state: HandleState = "rest";
	private lists: Record<HandleKind, number[]> = { cylinder: [], cone: [], ball: [] };

	private push(
		kind: HandleKind,
		c0: number[],
		c1: number[],
		c2: number[],
		p: number[],
		rgb: number[],
	): void {
		const colour =
			Math.round(rgb[0] * 255) |
			(Math.round(rgb[1] * 255) << 8) |
			(Math.round(rgb[2] * 255) << 16) |
			((this.state === "hot" ? HOT : 255) << 24);
		this.lists[kind].push(...c0, ...c1, ...c2, ...p, colour, NO_ID, 0);
	}

	/** A shape stretched from `from` to `to`, `thick` across. */
	along(kind: HandleKind, from: number[], to: number[], wide: number, rgb: number[]): void {
		const thick = wide * HANDLE_THICK[this.state];
		const d = sub(to, from);
		const [u, v] = perpendicular(d);
		this.push(kind, d, scale(u, thick), scale(v, thick), scale(add(from, to), 0.5), rgb);
	}

	ball(at: number[], wide: number, rgb: number[]): void {
		// A ball's size is what is seen of it: less smaller than a shaft's when another is held.
		const diameter = wide * BALL_WIDE[this.state];
		this.push("ball", [diameter, 0, 0], [0, diameter, 0], [0, 0, diameter], at, rgb);
	}

	/** A ring round `axis` through `centre`, as short cylinders. */
	ring(
		centre: number[],
		axis: number[],
		radius: number,
		wide: number,
		rgb: number[],
		pieces = 72,
	): void {
		const thick = wide * HANDLE_THICK[this.state];
		const [u, v] = perpendicular(axis);
		const at = (i: number) => {
			const t = (i / pieces) * Math.PI * 2;
			return add(centre, add(scale(u, Math.cos(t)), v, Math.sin(t)), radius);
		};
		for (let i = 0; i < pieces; i++) {
			const a = at(i);
			const b = at(i + 1);
			// A touch longer than the chord, so the joins between pieces do not show.
			const mid = scale(add(a, b), 0.5);
			const d = scale(sub(b, a), 1.15);
			const radial = norm(sub(mid, centre));
			// Along, out and back along the axis: the order that keeps the piece right-handed, so it is not drawn inside out.
			this.push("cylinder", d, scale(radial, thick), scale(norm(axis), -thick), mid, rgb);
		}
	}

	/** Nearest `eye` first, so a nearer handle's faint draw hides a further one's: see gizmoDraw.ts. */
	build(eye: readonly number[] = [0, 0, 0]): Handles {
		const sorted = (list: number[]) => {
			const rows: { far: number; row: number[] }[] = [];
			for (let i = 0; i < list.length; i += SCENE_STRIDE) {
				const row = list.slice(i, i + SCENE_STRIDE);
				rows.push({ far: len([row[9] - eye[0], row[10] - eye[1], row[11] - eye[2]]), row });
			}
			return instanceData(rows.sort((a, b) => a.far - b.far).flatMap(({ row }) => row));
		};
		return {
			cylinder: sorted(this.lists.cylinder),
			cone: sorted(this.lists.cone),
			ball: sorted(this.lists.ball),
		};
	}
}

export const EMPTY_HANDLES: Handles = {
	cylinder: new Float32Array(),
	cone: new Float32Array(),
	ball: new Float32Array(),
};
