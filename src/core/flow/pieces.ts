/**
 * Pieces as numbers: a row for each in one array that is kept from one build
 * to the next, as a preview is built again each time the pointer moves.
 *
 * A piece is a block, a wedge, a cylinder or a ball, as Roblox has them. A
 * wedge is full height at +Z, falling to nothing at -Z, its right angle at -Y
 * +Z; a cylinder lies along its X.
 */

import type { FlowShape, Vec } from "./recipe.js";

/** Words a piece: its axes X, Y and Z, its middle, its size and its colour, three each. */
export const PIECE_STRIDE = 18;
/** Where in a row each starts. */
export const PIECE_MIDDLE = 9;
export const PIECE_SIZE = 12;
export const PIECE_COLOUR = 15;

/** What a piece is. */
export const BLOCK = 0;
export const WEDGE = 1;
export const CYLINDER = 2;
export const BALL = 3;
/** Added to it: one behind the plates, that fills between them. */
export const LINING = 4;
/** The part of a kind that says which of the four it is. */
export const FORM = 3;

/** A piece as an object: what `core.js` of the concept makes, for tests and for writing a place. */
export interface FlowPiece {
	p: Vec;
	x: Vec;
	y: Vec;
	z: Vec;
	s: Vec;
	c: Vec;
	/** 0 a block, 1 a wedge, 2 a cylinder, 3 a ball. */
	g: 0 | 1 | 2 | 3;
	lining: boolean;
}

export class PieceWriter {
	/** `PIECE_STRIDE` words for each of `count` pieces. Another array once there is no room in this one. */
	data: Float32Array;
	/** What each is: `BLOCK` to `BALL`, and `LINING`. */
	kinds: Uint8Array;
	/** Which part of its shape's surface each was made for, and that part now: -1 for what belongs to none. */
	cells: Int32Array;
	cell = -1;
	/** The stretch of its line each was made for, two shares of it; and that of the piece that follows. All of it for what has no line. */
	ways: Float32Array;
	readonly way = new Float64Array([0, 1]);
	/** Pieces written, and pieces there were: more, where there were over `most`. */
	count = 0;
	wanted = 0;
	/** What a shape's own space is in the world: its origin, then its axes. */
	private readonly frame = new Float64Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]);
	private still = true;
	private by = 1;

	constructor(
		room = 512,
		readonly most = Number.POSITIVE_INFINITY,
	) {
		this.data = new Float32Array(room * PIECE_STRIDE);
		this.kinds = new Uint8Array(room);
		this.cells = new Int32Array(room);
		this.ways = new Float32Array(room * 2);
	}

	/** Nothing written, the room kept. */
	clear(): void {
		this.count = 0;
		this.wanted = 0;
		this.cell = -1;
		this.way[0] = 0;
		this.way[1] = 1;
	}

	/** Where the pieces that follow are: in `shape`'s own space, `by` times as large there as they are given. */
	within({ o, r }: Pick<FlowShape, "o" | "r">, by = 1): void {
		const f = this.frame;
		this.by = by;
		this.still = !o && !r && by === 1;
		for (let i = 0; i < 3; i++) {
			f[i] = o ? o[i] : 0;
			const axis = r?.[i];
			// To its full length: a recipe's axes are rounded.
			const l = axis ? Math.sqrt(axis[0] ** 2 + axis[1] ** 2 + axis[2] ** 2) : 1;
			for (let j = 0; j < 3; j++) f[3 + i * 3 + j] = axis ? axis[j] / l : i === j ? 1 : 0;
		}
	}

	/**
	 * One piece, from arrays rather than as numbers: a number handed to a
	 * function is an object made and thrown away, and there are eighteen. `from`
	 * holds its middle, its three axes and its size, `at` where; `ink` its
	 * colour, from 0 to 1.
	 */
	add(from: Float64Array, at: number, ink: Float64Array, kind: number): void {
		this.wanted++;
		if (this.count >= this.most) return;
		if (this.count === this.kinds.length) this.grow();
		const to = this.count * PIECE_STRIDE;
		const d = this.data;
		if (this.still)
			for (let i = 0; i < 3; i++) {
				d[to + i] = from[at + 3 + i];
				d[to + 3 + i] = from[at + 6 + i];
				d[to + 6 + i] = from[at + 9 + i];
				d[to + 9 + i] = from[at + i];
			}
		else {
			const { frame: f, by } = this;
			for (let i = 0; i < 3; i++) {
				const x = f[3 + i];
				const y = f[6 + i];
				const z = f[9 + i];
				d[to + i] = x * from[at + 3] + y * from[at + 4] + z * from[at + 5];
				d[to + 3 + i] = x * from[at + 6] + y * from[at + 7] + z * from[at + 8];
				d[to + 6 + i] = x * from[at + 9] + y * from[at + 10] + z * from[at + 11];
				d[to + 9 + i] = f[i] + (x * from[at] + y * from[at + 1] + z * from[at + 2]) * by;
			}
		}
		for (let i = 0; i < 3; i++) {
			d[to + PIECE_SIZE + i] = from[at + 12 + i] * this.by;
			d[to + PIECE_COLOUR + i] = ink[i];
		}
		this.cells[this.count] = this.cell;
		this.ways[this.count * 2] = this.way[0];
		this.ways[this.count * 2 + 1] = this.way[1];
		this.kinds[this.count++] = kind;
	}

	/** The pieces as objects. */
	list(): FlowPiece[] {
		const at = (i: number, k: number): Vec => {
			const o = i * PIECE_STRIDE + k;
			return [this.data[o], this.data[o + 1], this.data[o + 2]];
		};
		return Array.from({ length: this.count }, (_, i) => ({
			p: at(i, PIECE_MIDDLE),
			x: at(i, 0),
			y: at(i, 3),
			z: at(i, 6),
			s: at(i, PIECE_SIZE),
			c: at(i, PIECE_COLOUR),
			g: (this.kinds[i] & FORM) as FlowPiece["g"],
			lining: (this.kinds[i] & LINING) !== 0,
		}));
	}

	private grow(): void {
		const room = Math.max(64, this.kinds.length * 2);
		const data = new Float32Array(room * PIECE_STRIDE);
		data.set(this.data);
		this.data = data;
		const kinds = new Uint8Array(room);
		kinds.set(this.kinds);
		this.kinds = kinds;
		const cells = new Int32Array(room);
		cells.set(this.cells);
		this.cells = cells;
		const ways = new Float32Array(room * 2);
		ways.set(this.ways);
		this.ways = ways;
	}
}
