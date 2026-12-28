/**
 * One rub over the lines of a layer: the same round rubber as in Shapes
 * (`../shapes/rubHand.ts`), which here cuts a line right where it was. With
 * Whole, all of what it touches is lit, and goes once the hand is up.
 */

import { JOINT } from "../../../../core/sketches/line.js";
import { type OnPage, offWay, rubbedLine } from "../../../../core/sketches/rubLine.js";
import { lineBox, lineJoints, type SketchLine } from "../../../../core/sketches/sketch.js";

/** Studs a pixel there, less than which a place is at the camera. */
const NEAREST = 1e-5;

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
		let was: readonly [number, number, number] | null = null;
		for (let i = 0; i < joints.length; i += JOINT) {
			const now = this.page(joints[i], joints[i + 1], joints[i + 2]);
			const from = was ?? now;
			// Between two joints, in steps no longer than the spot.
			const cuts = Math.max(1, Math.ceil(Math.hypot(now[0] - from[0], now[1] - from[1]) / r));
			for (let k = 1; k <= cuts; k++) {
				const [x, y] = [0, 1].map((q) => from[q] + ((now[q] - from[q]) * k) / cuts);
				if (offWay(places, x, y) <= r + joints[i + 3] / now[2]) return true;
			}
			was = now;
		}
		return false;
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
