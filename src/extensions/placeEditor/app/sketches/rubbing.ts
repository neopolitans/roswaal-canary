/**
 * One rub over the lines of a layer: the same round rubber as in Shapes
 * (`../shapes/rubHand.ts`), which here cuts a line right where it was. With
 * Whole, all of what it touches is lit, and goes once the hand is up.
 */

import { JOINT } from "../../../../core/sketches/line.js";
import { type OnPage, offWay, rubbedLine } from "../../../../core/sketches/rubLine.js";
import { lineJoints, type SketchLine } from "../../../../core/sketches/sketch.js";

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
	touches(line: SketchLine, places: readonly number[], r: number): boolean {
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
		let changed = false;
		const next = lines.flatMap((line) => {
			if (this.lit.has(line) || !this.touches(line, places, r)) return [line];
			if (this.whole) {
				this.lit.add(line);
				return [line];
			}
			const left = rubbedLine(line, places, r, this.page);
			if (left[0] === line) return [line];
			changed = this.took = true;
			this.torn = [...this.torn.filter((one) => one !== line), ...left];
			return [...left];
		});
		return changed ? next : lines;
	}
}
