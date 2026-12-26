/**
 * The rubber on the screen: a round spot that goes from one place to the next,
 * and which pieces it touches on its way. A piece is what is seen of its box,
 * so one that is thin, or seen from its edge, is met as soon as the spot is on
 * it, and nothing between two samples of the hand is passed over.
 *
 * Nothing is made while the hand moves: it is asked of thousands of pieces a frame.
 */

import type { ViewShot } from "../viewport/marquee.js";

/** Nearer to the camera than this a place has none on the screen, studs. */
const NEAR = 0.05;
/** The corners of a box by which way each is along its three ways; a wedge has the first six, its slope from the lower front to the upper back. */
const CORNERS = [
	[-1, -1, -1],
	[1, -1, -1],
	[-1, -1, 1],
	[1, -1, 1],
	[-1, 1, 1],
	[1, 1, 1],
	[-1, 1, -1],
	[1, 1, -1],
] as const;
export const WEDGE_CORNERS = 6;
export const BOX_CORNERS = 8;

/** How far the point `p` is from the line `a` to `b`, squared. */
function offLine(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
	const dx = bx - ax;
	const dy = by - ay;
	const t = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
	return (px - ax - dx * t) ** 2 + (py - ay - dy * t) ** 2;
}

/** Whether the lines `a` to `b` and `c` to `d` cross. */
function cross(
	ax: number,
	ay: number,
	bx: number,
	by: number,
	cx: number,
	cy: number,
	dx: number,
	dy: number,
): boolean {
	const side = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) =>
		(qx - px) * (ry - py) - (qy - py) * (rx - px);
	return (
		side(ax, ay, bx, by, cx, cy) > 0 !== side(ax, ay, bx, by, dx, dy) > 0 &&
		side(cx, cy, dx, dy, ax, ay) > 0 !== side(cx, cy, dx, dy, bx, by) > 0
	);
}

export class RubSpot {
	private readonly eye = new Float64Array(3);
	private readonly right = new Float64Array(3);
	private readonly up = new Float64Array(3);
	private readonly ahead = new Float64Array(3);
	/** Pixels a stud is across one stud into the view, and the middle of it. */
	private k = 1;
	private mx = 0;
	private my = 0;
	/** The way the spot went, two words a place, and the box round that. */
	private readonly way: number[] = [];
	private r = 0;
	private readonly box = new Float64Array(4);
	private readonly on = new Float64Array(BOX_CORNERS * 2);
	/** Where the middle of the last piece asked of is on the screen. */
	readonly at = new Float64Array(2);

	/** The camera, whose places are pixels from the canvas's corner. */
	look({ eye, forward, right, up, tan, width, height, left = 0, top = 0 }: ViewShot): void {
		for (let q = 0; q < 3; q++) {
			this.eye[q] = eye[q];
			this.ahead[q] = forward[q];
			this.right[q] = right[q];
			this.up[q] = up[q];
		}
		this.k = height / 2 / tan;
		this.mx = width / 2 + left;
		this.my = height / 2 + top;
	}

	/** It goes through `places`, x and y of each in turn, and is `r` round. */
	go(places: readonly number[], r: number): void {
		const { way, box } = this;
		way.length = 0;
		this.r = r;
		box[0] = box[1] = Number.POSITIVE_INFINITY;
		box[2] = box[3] = Number.NEGATIVE_INFINITY;
		for (let i = 0; i < places.length; i += 2) {
			const x = places[i];
			const y = places[i + 1];
			way.push(x, y);
			box[0] = Math.min(box[0], x - r);
			box[1] = Math.min(box[1], y - r);
			box[2] = Math.max(box[2], x + r);
			box[3] = Math.max(box[3], y + r);
		}
	}

	/**
	 * Whether it touched the box whose half ways are three words each at `ways`
	 * of `d`, each times the size at `size` where there is one, and whose middle
	 * is at `middle`; of `corners` corners.
	 */
	touches(d: Float32Array, ways: number, middle: number, size: number, corners: number): boolean {
		const { eye, ahead, right, up, k, on, box, at } = this;
		const x = d[middle] - eye[0];
		const y = d[middle + 1] - eye[1];
		const z = d[middle + 2] - eye[2];
		const deep = x * ahead[0] + y * ahead[1] + z * ahead[2];
		let round = 0;
		for (let a = 0; a < 3; a++) {
			const o = ways + a * 3;
			const s = size < 0 ? 1 : d[size + a];
			round += (d[o] ** 2 + d[o + 1] ** 2 + d[o + 2] ** 2) * s * s;
		}
		round = Math.sqrt(round) / 2;
		if (deep + round < NEAR) return false;
		const by = k / Math.max(NEAR, deep);
		at[0] = this.mx + (x * right[0] + y * right[1] + z * right[2]) * by;
		at[1] = this.my - (x * up[0] + y * up[1] + z * up[2]) * by;
		// Most are nowhere near. One whose near side is close up is larger there than at its middle.
		const about = (round * k) / Math.max(NEAR, deep - round);
		if (at[0] + about < box[0] || at[0] - about > box[2]) return false;
		if (at[1] + about < box[1] || at[1] - about > box[3]) return false;
		for (let c = 0; c < corners; c++) {
			let px = x;
			let py = y;
			let pz = z;
			for (let a = 0; a < 3; a++) {
				const o = ways + a * 3;
				const h = (CORNERS[c][a] * (size < 0 ? 1 : d[size + a])) / 2;
				px += d[o] * h;
				py += d[o + 1] * h;
				pz += d[o + 2] * h;
			}
			const far = Math.max(NEAR, px * ahead[0] + py * ahead[1] + pz * ahead[2]);
			on[c * 2] = this.mx + ((px * right[0] + py * right[1] + pz * right[2]) * k) / far;
			on[c * 2 + 1] = this.my - ((px * up[0] + py * up[1] + pz * up[2]) * k) / far;
		}
		return this.meets(corners);
	}

	/** Whether the way comes within the spot of what the corners in `on` go round: of any line from one to another, which are all there is of its edge. */
	private meets(corners: number): boolean {
		const { way, on, r } = this;
		const near = r * r;
		const last = way.length - 2;
		for (let i = 0; i <= last; i += 2) {
			const ax = way[i];
			const ay = way[i + 1];
			// One place alone is a way from itself to itself.
			const j = i < last ? i + 2 : i;
			if (i === last && last > 0) break;
			const bx = way[j];
			const by = way[j + 1];
			// Within it, where the first place is on the same side of every edge: on some triangle of its corners.
			for (let p = 0; p < corners; p++) {
				const px = on[p * 2];
				const py = on[p * 2 + 1];
				if (offLine(px, py, ax, ay, bx, by) <= near) return true;
				for (let q = p + 1; q < corners; q++) {
					const qx = on[q * 2];
					const qy = on[q * 2 + 1];
					if (offLine(ax, ay, px, py, qx, qy) <= near) return true;
					if (offLine(bx, by, px, py, qx, qy) <= near) return true;
					if (cross(ax, ay, bx, by, px, py, qx, qy)) return true;
				}
			}
			if (this.inside(ax, ay, corners)) return true;
		}
		return false;
	}

	/** Whether a place is within what the corners go round: seen from there they are on every side of it. */
	private inside(x: number, y: number, corners: number): boolean {
		const { on } = this;
		// Some corner has others both to its left and its right all the way to straight behind it.
		for (let p = 0; p < corners; p++) {
			const ux = on[p * 2] - x;
			const uy = on[p * 2 + 1] - y;
			let left = false;
			let right = false;
			for (let q = 0; q < corners && !(left && right); q++) {
				const turn = ux * (on[q * 2 + 1] - y) - uy * (on[q * 2] - x);
				if (turn > 0) left = true;
				else if (turn < 0) right = true;
			}
			if (!(left && right)) return false;
		}
		return true;
	}
}
