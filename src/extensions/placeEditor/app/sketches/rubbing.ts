/**
 * One rub over the lines of a layer: the same round rubber as in Shapes
 * (`../shapes/rubHand.ts`), which here cuts a line right where it was. With
 * Whole, all of what it touches is lit, and goes once the hand is up.
 */

import { JOINT } from "../../../../core/sketches/line.js";
import { NEAREST, type OnPage, offWay, rubbedLine } from "../../../../core/sketches/rubLine.js";
import { lineBox, lineJoints, type SketchLine } from "../../../../core/sketches/sketch.js";

/** Where a line is on the page, and how many pixels it is wide each side; null at the camera, or behind it. */
type Spot = readonly [x: number, y: number, half: number] | null;

/**
 * Whether a straight piece of a line comes within `r` of the way through
 * `places`. From each place it goes on by as much as it is still off there:
 * close by the camera a piece may be millions of pixels long, and in steps as
 * long as the spot that took for ever.
 */
export function meets(
	places: readonly number[],
	from: NonNullable<Spot>,
	to: NonNullable<Spot>,
	r: number,
): boolean {
	const [dx, dy, wider] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
	const long = Math.hypot(dx, dy) + Math.abs(wider);
	for (let t = 0; ; ) {
		const off = offWay(places, from[0] + dx * t, from[1] + dy * t) - r - (from[2] + wider * t);
		if (off <= 0) return true;
		if (t >= 1) return false;
		t = Math.min(1, t + Math.max(off, r / 2, long * 1e-6) / long);
	}
}

/** The box round the places of a way, x and y of each in turn. */
function boxRound(places: readonly number[]): number[] {
	const box = [1e9, 1e9, -1e9, -1e9];
	for (let i = 0; i < places.length; i += 2) {
		if (places[i] < box[0]) box[0] = places[i];
		if (places[i + 1] < box[1]) box[1] = places[i + 1];
		if (places[i] > box[2]) box[2] = places[i];
		if (places[i + 1] > box[3]) box[3] = places[i + 1];
	}
	return box;
}

export class LineRub {
	/** The box on the page round each line, its width and all: the camera is still while a hand rubs. */
	private readonly boxes = new Map<SketchLine, readonly number[]>();
	readonly lit = new Set<SketchLine>();
	/** What is left of the lines something was taken from. */
	torn: SketchLine[] = [];
	/** Something was. */
	took = false;
	/** All the hand went through, for what is on another layer. */
	readonly way: number[] = [];

	constructor(
		private readonly page: OnPage,
		private readonly whole: boolean,
	) {}

	/** The boxes on the page that hold at the least all of each line, by the corners of the box it is in. */
	private readonly rough = new Map<SketchLine, readonly number[] | null>();

	/**
	 * Whether the way comes near where `line` is at all, by the eight corners
	 * of its box alone: of thousands of lines nearly all are far off, and each
	 * has a hundred joints. Never false for one it is on.
	 */
	protected isNear(line: SketchLine, [x0, y0, x1, y1]: readonly number[], r: number): boolean {
		let own = this.rough.get(line);
		if (own === undefined) {
			const box = lineBox(line);
			const on: number[] = [];
			let half = 0;
			for (let k = 0; k < 8; k++) {
				const [x, y, studs] = this.page(box[k & 1 ? 3 : 0], box[k & 2 ? 4 : 1], box[k & 4 ? 5 : 2]);
				// A corner is behind the camera, or right at it: that says nothing of where the rest is.
				if (studs < NEAREST) break;
				half = Math.max(half, box[6] / studs + 1);
				on.push(x, y);
			}
			const [a, b, c, d] = boxRound(on);
			own = on.length < 16 ? null : [a - half, b - half, c + half, d + half];
			this.rough.set(line, own);
		}
		return !own || (x1 + r >= own[0] && x0 - r <= own[2] && y1 + r >= own[1] && y0 - r <= own[3]);
	}

	private boxOf(line: SketchLine): readonly number[] {
		let box = this.boxes.get(line);
		if (!box) {
			const joints = lineJoints(line);
			const own = [1e9, 1e9, -1e9, -1e9];
			for (let i = 0; i < joints.length; i += JOINT) {
				const [x, y, studs] = this.page(joints[i], joints[i + 1], joints[i + 2]);
				// Part of it is behind the camera: where it leaves the page nothing here says.
				if (studs < NEAREST) {
					own.splice(0, 4, -Infinity, -Infinity, Infinity, Infinity);
					break;
				}
				const half = joints[i + 3] / studs;
				own[0] = Math.min(own[0], x - half);
				own[1] = Math.min(own[1], y - half);
				own[2] = Math.max(own[2], x + half);
				own[3] = Math.max(own[3], y + half);
			}
			box = own;
			this.boxes.set(line, box);
		}
		return box;
	}

	/** Whether the way through `places`, `r` round, comes on `line` at all. */
	touches(
		line: SketchLine,
		places: readonly number[],
		r: number,
		round = boxRound(places),
	): boolean {
		if (!this.isNear(line, round, r)) return false;
		const box = this.boxOf(line);
		let near = false;
		for (let i = 0; i < places.length && !near; i += 2) {
			const j = Math.max(0, i - 2);
			near =
				Math.max(places[i], places[j]) + r >= box[0] &&
				Math.min(places[i], places[j]) - r <= box[2] &&
				Math.max(places[i + 1], places[j + 1]) + r >= box[1] &&
				Math.min(places[i + 1], places[j + 1]) - r <= box[3];
		}
		if (!near) return false;
		const joints = lineJoints(line);
		/** Where the line is at joint `i`, or `t` of the way to the next, and how many pixels it is wide each side. */
		const seen = (i: number, t = 0): Spot => {
			const o = i * JOINT;
			const at = (q: number) =>
				t ? joints[o + q] + (joints[o + JOINT + q] - joints[o + q]) * t : joints[o + q];
			const [x, y, studs] = this.page(at(0), at(1), at(2));
			return studs < NEAREST ? null : [x, y, at(3) / studs];
		};
		let was: Spot = null;
		for (let i = 0; i * JOINT < joints.length; i++) {
			const now = seen(i);
			if (i > 0 && (was || now)) {
				// It goes past the camera: as far as it is in front.
				const from = was ?? this.lastSeen((t) => seen(i - 1, 1 - t));
				const to = now ?? this.lastSeen((t) => seen(i - 1, t));
				if (from && to && meets(places, from, to, r)) return true;
			}
			was = now;
		}
		return false;
	}
	/** The last there is of what is seen at 0 and no more at 1. */
	private lastSeen(at: (t: number) => Spot): Spot {
		let [here, gone] = [0, 1];
		for (let k = 0; k < 24; k++) {
			const mid = (here + gone) / 2;
			if (at(mid)) here = mid;
			else gone = mid;
		}
		return at(here);
	}

	/** The spot went through `places`, x and y of each in turn: what is left of `lines`, themselves where nothing is another. */
	go(lines: readonly SketchLine[], places: readonly number[], r: number): readonly SketchLine[] {
		this.way.push(...(this.way.length > 0 ? places.slice(2) : places));
		const round = boxRound(places);
		/** Copied from the first line that is another. */
		let next: SketchLine[] | null = null;
		for (let i = 0; i < lines.length; i++) {
			const line = lines[i];
			if (line.hidden || this.lit.has(line) || !this.touches(line, places, r, round)) {
				next?.push(line);
				continue;
			}
			const left = this.whole ? null : rubbedLine(line, places, r, this.page);
			if (!left || left[0] === line) {
				if (!left) this.lit.add(line);
				next?.push(line);
				continue;
			}
			this.took = true;
			this.torn = [...this.torn.filter((one) => one !== line), ...left];
			next ??= lines.slice(0, i);
			next.push(...left);
		}
		return next ?? lines;
	}
}
