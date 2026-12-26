/**
 * One rub, from the hand coming down to it going up. All whose pieces the spot
 * touches goes (`rubSpot.ts`): of a line the stretch those are of, at once, for
 * all its strands (`rub.ts`); anything else whole, once the hand has been well
 * over it or tapped it, and until the hand is up it is only lit.
 */

import {
	FORM,
	LINING,
	PIECE_MIDDLE,
	PIECE_SIZE,
	PIECE_STRIDE,
	type PieceWriter,
	WEDGE,
} from "../../../../core/flow/pieces.js";
import type { FlowShape } from "../../../../core/flow/recipe.js";
import { type PlaceScene, SCENE_KINDS, SCENE_STRIDE } from "../../core/scene.js";
import type { ViewShot } from "../viewport/marquee.js";
import { type Laid, type Stretch, without } from "./rub.js";
import { BOX_CORNERS, RubSpot, WEDGE_CORNERS } from "./rubSpot.js";
import { between, type V3 } from "./strokes.js";

/** How the rubber is, kept in this browser: how many pixels across, and whether it takes the whole of what it touches. */
export interface Rubber {
	size: number;
	whole: boolean;
}
export const RUBBERS: readonly [number, number] = [12, 200];
/** The least it is under a finger, which hides it. */
const FINGER_RUBS = 20;
const KEY = "roswaal.shapes.rub";
export function keptRubber(): Rubber {
	try {
		const from = JSON.parse(localStorage.getItem(KEY) ?? "null");
		if (from?.size > 0) return { size: between(from.size, ...RUBBERS), whole: from.whole === true };
	} catch {
		// Storage that refuses, or something else's: as it starts.
	}
	return { size: 28, whole: false };
}
function keepRubber(rubber: Rubber): void {
	try {
		localStorage.setItem(KEY, JSON.stringify(rubber));
	} catch {
		// Storage that refuses: it lasts as long as the page.
	}
}

/** Half of how far across it is, in pixels: no smaller than a finger hides, and a little more for a pen pressed hard, where that is asked for. */
export function rubberRound(
	{ size }: Rubber,
	{ pointerType, pressure }: { pointerType: string; pressure: number },
	press: boolean,
): number {
	if (pointerType === "touch") return Math.max(FINGER_RUBS, size) / 2;
	const more = pointerType === "pen" && press ? Math.max(0, pressure - 0.5) * 0.6 : 0;
	return (size / 2) * (1 + more);
}
/** A step up or down by its keys: at least a pixel, or a small one would stay as it is. */
export const rubberStep = ({ size }: Rubber, by: number): number =>
	size + (by > 1 ? 1 : -1) * Math.max(1, Math.abs(size * (by - 1)));
export const rubberSet = (was: Rubber, patch: Partial<Rubber>): Rubber => {
	const { size, whole } = { ...was, ...patch };
	const next = { size: between(Math.round(size), ...RUBBERS), whole };
	keepRubber(next);
	return next;
};
/** Two taps of the rubber so soon after each other, in milliseconds, and so near, in pixels, are one that takes all of a line. */
export const TWICE = { ms: 400, far: 14 };

/** The parts of one Model in the place that keeps a shape: where the row of each is in its kind's data. */
export interface MadeParts {
	row: number;
	parts: { data: Float32Array; at: number; corners: number }[];
}
/** Those of every Model `madeAt` says a part is in. */
export function madeParts(scene: PlaceScene, madeAt: (id: number) => number): MadeParts[] {
	const all = new Map<number, MadeParts>();
	for (const set of [scene.kinds, scene.translucent])
		for (const kind of SCENE_KINDS) {
			const { data, count } = set[kind];
			const words = new Uint32Array(data.buffer, data.byteOffset, data.length);
			const corners = kind === "wedge" ? WEDGE_CORNERS : BOX_CORNERS;
			for (let i = 0; i < count; i++) {
				const at = i * SCENE_STRIDE;
				const row = madeAt(words[at + 13]);
				if (row < 0) continue;
				let own = all.get(row);
				if (!own) {
					own = { row, parts: [] };
					all.set(row, own);
				}
				own.parts.push({ data, at, corners });
			}
		}
	return [...all.values()];
}

/** What a rub asks of the session. */
export interface RubHost {
	/** The shapes there are now, each with the pieces it is drawn by. */
	drawn(): readonly { shape: FlowShape; pieces: PieceWriter }[];
	/** `left` in place of the shape at `i`, drawn before anything more is asked; answers them as they are there. */
	cut(i: number, left: readonly FlowShape[]): readonly FlowShape[];
	made(): readonly MadeParts[];
	/** Something of the place is before `p`. */
	hidden(p: V3): boolean;
	/** One made before is touched, for the first time. */
	touched(row: number): void;
}

/** The middle of the stretch the piece `k` was made for. */
const middleOf = (ways: Float32Array, k: number) => (ways[k * 2] + ways[k * 2 + 1]) / 2;

/** How much of a shape's larger side on the screen the hand goes over before it goes. */
const WELL_OVER = 1 / 3;

/** One that goes whole or not at all. */
interface Crossed {
	/** How far the hand has gone over it, and how large it is on the screen. */
	way: number;
	large: number;
}

export class Rub {
	private readonly spot = new RubSpot();
	private readonly crossed = new Map<FlowShape | number, Crossed>();
	private readonly seen = new Set<FlowShape | number>();
	private readonly made: readonly MadeParts[];
	/** What goes once the hand is up: shapes, and Models by their rows. */
	readonly lit = new Set<FlowShape | number>();
	/** What is left of the lines something was taken from. */
	torn: FlowShape[] = [];

	constructor(
		private readonly host: RubHost,
		private readonly whole: boolean,
	) {
		this.made = host.made();
	}

	/** The spot, `r` pixels round, went through `places`: x and y of each in turn, from the canvas's corner. */
	go(shot: ViewShot, places: readonly number[], r: number): void {
		const { spot, host, whole } = this;
		spot.look(shot);
		spot.go(places, r);
		let way = 0;
		for (let i = 2; i < places.length; i += 2)
			way += Math.hypot(places[i] - places[i - 2], places[i + 1] - places[i - 1]);
		const drawn = host.drawn();
		for (let i = drawn.length - 1; i >= 0; i--) {
			const { shape, pieces } = drawn[i];
			if (this.lit.has(shape)) continue;
			if (shape.type === "path" && !whole) this.cut(i, shape, pieces);
			else
				this.cross(shape, way, (each) => {
					for (
						let k = 0;
						k < pieces.count &&
						each(this.meets(pieces, k), pieces.data, k * PIECE_STRIDE + PIECE_MIDDLE);
						k++
					);
				});
		}
		for (const { row, parts } of this.made) {
			if (this.lit.has(row)) continue;
			this.cross(row, way, (each) => {
				for (const { data, at, corners } of parts)
					if (!each(spot.touches(data, at, at + 9, -1, corners), data, at + 9)) return;
			});
		}
	}

	private meets({ data, kinds }: PieceWriter, k: number): boolean {
		const at = k * PIECE_STRIDE;
		const corners = (kinds[k] & FORM) === WEDGE ? WEDGE_CORNERS : BOX_CORNERS;
		return this.spot.touches(data, at, at + PIECE_MIDDLE, at + PIECE_SIZE, corners);
	}

	/** What is behind something of the place is not under the hand. Once some of it is, all of it may be. */
	private isSeen(own: FlowShape | number, data: Float32Array, at: number): boolean {
		if (this.seen.has(own)) return true;
		if (this.host.hidden([data[at], data[at + 1], data[at + 2]])) return false;
		this.seen.add(own);
		return true;
	}

	private cut(i: number, shape: Extract<FlowShape, { type: "path" }>, pieces: PieceWriter): void {
		const { ways, count, kinds, data } = pieces;
		const gone: Stretch[] = [];
		for (let k = 0; k < count; k++) {
			if (!this.meets(pieces, k)) continue;
			if (gone.length === 0 && !this.isSeen(shape, data, k * PIECE_STRIDE + PIECE_MIDDLE)) return;
			gone.push([ways[k * 2], ways[k * 2 + 1]]);
		}
		if (gone.length === 0) return;
		const laid: Laid = { from: 1, to: 0, each: 0 };
		let many = 0;
		for (let k = 0; k < count; k++) {
			laid.from = Math.min(laid.from, ways[k * 2]);
			laid.to = Math.max(laid.to, ways[k * 2 + 1]);
			if (kinds[k] & LINING) continue;
			laid.each += ways[k * 2 + 1] - ways[k * 2];
			many++;
		}
		laid.each /= many || 1;
		if (shape.s.tips) laid.copies = Array.from({ length: count }, (_, k) => middleOf(ways, k));
		const left = this.host.cut(i, without(shape, gone, laid));
		this.torn = [...this.torn.filter((one) => one !== shape), ...left];
		for (const one of left) this.seen.add(one);
	}

	/** `ask` gives each piece's say, with where its middle is, until it is told that is enough. */
	private cross(
		own: FlowShape | number,
		way: number,
		ask: (each: (touched: boolean, data: Float32Array, at: number) => boolean) => void,
	): void {
		const { spot } = this;
		let crossed = this.crossed.get(own);
		const first = !crossed;
		const box = [1e9, 1e9, -1e9, -1e9];
		let touched = false;
		ask((is, data, at) => {
			if (is && !touched && this.isSeen(own, data, at)) touched = true;
			if (!first) return !touched;
			const [x, y] = spot.at;
			box[0] = Math.min(box[0], x);
			box[1] = Math.min(box[1], y);
			box[2] = Math.max(box[2], x);
			box[3] = Math.max(box[3], y);
			return true;
		});
		if (!touched) return;
		if (!crossed) {
			crossed = { way: 0, large: Math.max(box[2] - box[0], box[3] - box[1]) };
			this.crossed.set(own, crossed);
			if (typeof own === "number") this.host.touched(own);
		}
		crossed.way += way;
		if (this.whole || crossed.way >= crossed.large * WELL_OVER) this.lit.add(own);
	}

	/** The hand is up; `tapped`: where it came down, and what it touched is what it meant. */
	end(tapped: boolean): { shapes: FlowShape[]; rows: number[] } {
		if (tapped) for (const own of this.crossed.keys()) this.lit.add(own);
		const all = [...this.lit];
		return {
			shapes: all.filter((one): one is FlowShape => typeof one !== "number"),
			rows: all.filter((one) => typeof one === "number"),
		};
	}
}
