/**
 * Shapes being worked on, drawn before they are made: rows of the scene after
 * the place's own, as Tiled Duplicates' ghosts are (`viewport/tileGhosts.ts`),
 * but each piece a row of its own, in its own colour and as clear as its shape
 * is, SmoothPlastic as the parts made of them are. Either renderer lights them, shadows them
 * and culls them as it does parts.
 *
 * There is room from the start for a good many, so a hand that moves writes
 * rows where they are and the scene is not given again for it. Where there are
 * more, it is given once with twice the room, and so on: `short` says so.
 * The rows not in use have no size and lie far under the place, in chunks of
 * their own that no camera and no light sees. Those of clear shapes are among
 * the see-through parts, which a renderer sorts one by one: there is room for
 * them only once there is such a shape, and no more than it takes.
 */

import {
	FORM,
	PIECE_COLOUR,
	PIECE_MIDDLE,
	PIECE_SIZE,
	PIECE_STRIDE,
	type PieceWriter,
} from "../../../../core/flow/pieces.js";
import { type PlaceScene, SCENE_KINDS, SCENE_STRIDE } from "../../core/scene.js";
import { CHUNK_MOST } from "../viewport/culling.js";
import type { Touched } from "../viewport/rowMoves.js";

/**
 * The rows' ids, which are no instance's: the first shape's, and down from it
 * one for each after. The handles have the one above.
 */
const FIRST_ID = 0xfffffffd;
/** Shapes told from each other by id; those past them share the last's. */
const SHAPES = 4096;
const IDS: ReadonlySet<number> = new Set(Array.from({ length: SHAPES }, (_, i) => FIRST_ID - i));
/** Which shape a row of `id` is of. */
export const shapeOfRow = (id: number): number => FIRST_ID - id;
export const rowOfShape = (shape: number): number => FIRST_ID - Math.min(shape, SHAPES - 1);
/** SmoothPlastic's row in `MATERIALS`, with no reflectance and no mesh. */
const LOOK = 1;
/** By a piece's form: block, wedge, cylinder, ball. */
export const LIVE_KINDS = ["block", "wedge", "cylinder", "ball"] as const;
/** Rows there is room for at first, of each kind; and of clear ones as the first of them come. */
export const LIVE_ROOM = 4096;
const CLEAR_ROOM = 512;
/** Lists of rows: one to a kind, and one more for its clear ones. */
const LISTS = LIVE_KINDS.length * 2;
const CLEAR = LIVE_KINDS.length;
/**
 * Where a row not in use lies: far under the place, and as far to the side,
 * so that not even a map of the sky from straight above has it under it.
 */
const AWAY = [-1.3e7, -1e7, 0.7e7] as const;
const NONE = new Float32Array(0);
const SOLID: readonly number[] = [];

const dye = (v: number) => Math.min(255, Math.max(0, Math.round(v * 255)));

export class LiveRows {
	readonly scene: PlaceScene;
	/** What a view follows the rows by, from one change to the next (`moveRows`). */
	readonly ids = IDS;
	/** The rows the last `write` changed, by kind: what the view uploads. */
	private readonly touchedClear: NonNullable<Touched["translucent"]> = {};
	readonly touched: Touched = { translucent: this.touchedClear };
	/** The rows in use alone, as a scene a ray can be asked of (`rayHit`). */
	readonly own: PlaceScene;
	private readonly rows: { data: Float32Array; words: Uint32Array; first: number; room: number }[];
	/** Rows in use, of each list; and where each shape's begin, one of each to a shape. */
	private readonly used = new Int32Array(LISTS);
	private starts = new Int32Array(LISTS * 16);
	private readonly at = new Int32Array(LISTS);
	/** Rows that had no room in the last `write`: these are to be made again with `more`. */
	short = 0;
	private readonly shorts = new Int32Array(LISTS);

	constructor(
		readonly base: PlaceScene,
		/** Rows there is room for, of each kind, or of every one alike; and of each kind's clear ones. */
		room: number | readonly number[] = LIVE_ROOM,
		clearRoom: number | readonly number[] = 0,
	) {
		const rooms = (of: number | readonly number[]) =>
			LIVE_KINDS.map((_, k) => (typeof of === "number" ? of : of[k]));
		const kinds = { ...base.kinds };
		const translucent = { ...base.translucent };
		const added = (from: PlaceScene["kinds"], to: PlaceScene["kinds"], rooms: number[]) =>
			LIVE_KINDS.map((kind, k) => {
				const room = rooms[k];
				const own = from[kind];
				const start = own.count * SCENE_STRIDE;
				const data = new Float32Array(start + room * SCENE_STRIDE);
				// As words, so a colour that reads as a NaN float is not changed on the way.
				const words = new Uint32Array(data.buffer);
				words.set(new Uint32Array(own.data.buffer, own.data.byteOffset, start));
				for (let i = 0; i < room; i++) {
					const o = start + i * SCENE_STRIDE;
					data.set(AWAY, o + 9);
					words[o + 12] = 0xffffffff;
					words[o + 13] = FIRST_ID;
					words[o + 14] = LOOK;
				}
				to[kind] = { data, count: own.count + room };
				return { data, words, first: own.count, room };
			});
		this.rows = [
			...added(base.kinds, kinds, rooms(room)),
			...added(base.translucent, translucent, rooms(clearRoom)),
		];
		this.scene = { ...base, kinds, translucent };
		const own = (lists: LiveRows["rows"]) => {
			const out = {} as PlaceScene["kinds"];
			for (const kind of SCENE_KINDS) out[kind] = { data: NONE, count: 0 };
			LIVE_KINDS.forEach((kind, k) => {
				const { data, first } = lists[k];
				out[kind] = { data: data.subarray(first * SCENE_STRIDE), count: 0 };
			});
			return out;
		};
		this.own = {
			...base,
			kinds: own(this.rows.slice(0, CLEAR)),
			translucent: own(this.rows.slice(CLEAR)),
		};
	}

	/** Rows over `base` with room for as many more as the last `write` had none for. */
	more(base = this.base): LiveRows {
		const rooms = this.rows.map(({ room: had }, k) => {
			const short = this.shorts[k];
			let room = short > 0 ? Math.max(had, k < CLEAR ? LIVE_ROOM : CLEAR_ROOM) : had;
			while (room < had + short) room *= 2;
			return room;
		});
		return new LiveRows(base, rooms.slice(0, CLEAR), rooms.slice(CLEAR));
	}

	/**
	 * The pieces of `shapes`, one after another, from the shape at `from` on:
	 * those before it are as they were. `clear` is how clear each is, 0 where
	 * it is left out. Answers how many had no room.
	 */
	write(shapes: readonly PieceWriter[], from = 0, clear: readonly number[] = SOLID): number {
		const { at, used, rows } = this;
		if (this.starts.length < (shapes.length + 1) * LISTS) {
			const more = new Int32Array((shapes.length + 1) * LISTS * 2);
			more.set(this.starts);
			this.starts = more;
		}
		const { starts } = this;
		for (let k = 0; k < LISTS; k++) at[k] = from > 0 ? starts[from * LISTS + k] : 0;
		this.short = 0;
		this.shorts.fill(0);
		for (let s = from; s < shapes.length; s++) {
			for (let k = 0; k < LISTS; k++) starts[s * LISTS + k] = at[k];
			const through = clear[s] ?? 0;
			const alpha = (dye(1 - through) << 24) >>> 0;
			const { data, kinds, count } = shapes[s];
			const id = rowOfShape(s);
			for (let i = 0; i < count; i++) {
				const k = (kinds[i] & FORM) + (through > 0 ? CLEAR : 0);
				if (at[k] >= rows[k].room) {
					this.short++;
					this.shorts[k]++;
					continue;
				}
				const to = rows[k];
				const o = (to.first + at[k]++) * SCENE_STRIDE;
				const p = i * PIECE_STRIDE;
				for (let a = 0; a < 3; a++) {
					const size = data[p + PIECE_SIZE + a];
					to.data[o + a * 3] = data[p + a * 3] * size;
					to.data[o + a * 3 + 1] = data[p + a * 3 + 1] * size;
					to.data[o + a * 3 + 2] = data[p + a * 3 + 2] * size;
					to.data[o + 9 + a] = data[p + PIECE_MIDDLE + a];
				}
				to.words[o + 12] =
					(dye(data[p + PIECE_COLOUR]) |
						(dye(data[p + PIECE_COLOUR + 1]) << 8) |
						(dye(data[p + PIECE_COLOUR + 2]) << 16) |
						alpha) >>>
					0;
				to.words[o + 13] = id;
			}
		}
		for (let k = 0; k < LISTS; k++) {
			starts[shapes.length * LISTS + k] = at[k];
			const kind = LIVE_KINDS[k % CLEAR];
			const own = k < CLEAR ? this.own.kinds : this.own.translucent;
			const touched = k < CLEAR ? this.touched : this.touchedClear;
			const first = from > 0 ? starts[from * LISTS + k] : 0;
			const last = Math.max(used[k], at[k]);
			this.clear(rows[k], at[k], last);
			used[k] = at[k];
			own[kind].count = at[k];
			const was = touched[kind];
			const end = Math.min(rows[k].room, Math.ceil(last / CHUNK_MOST) * CHUNK_MOST);
			if (was) {
				was[0] = rows[k].first + first;
				was[1] = rows[k].first + (last > first ? end : first);
			} else touched[kind] = [rows[k].first + first, rows[k].first + (last > first ? end : first)];
		}
		return this.short;
	}

	/**
	 * Rows from `from` to `last` given up: of no size. Those that share a chunk
	 * with a row in use lie where it does, or its box would reach down to them.
	 */
	private clear(rows: LiveRows["rows"][number], from: number, last: number): void {
		const { data, first, room } = rows;
		const shared = from > 0 ? Math.min(room, Math.ceil(from / CHUNK_MOST) * CHUNK_MOST) : 0;
		const beside = (first + from - 1) * SCENE_STRIDE;
		const end = Math.min(room, Math.max(shared, Math.ceil(last / CHUNK_MOST) * CHUNK_MOST));
		for (let i = from; i < end; i++) {
			const o = (first + i) * SCENE_STRIDE;
			data.fill(0, o, o + 9);
			const near = i < shared;
			for (let a = 0; a < 3; a++) data[o + 9 + a] = near ? data[beside + 9 + a] : AWAY[a];
		}
	}

	/** Rows in use, of every kind. */
	get count(): number {
		let all = 0;
		for (const n of this.used) all += n;
		return all;
	}
}
