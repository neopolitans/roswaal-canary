/**
 * The ends of lines, for another stretch to go on from: of those in hand, and
 * of those in the place already. What the latter were made from is read ahead,
 * a few at a time, so that an end is known by the time a pen comes to it.
 */

import { NEW_BRUSH } from "../../../../core/flow/brushFile.js";
import { countPieces, SHAPE_MOST } from "../../../../core/flow/most.js";
import type { PathShape, Vec } from "../../../../core/flow/recipe.js";
import { outOf, shapeAxes } from "../../../../core/flow/transform.js";
import type { ShapeBack, ShapesHost } from "./session.js";
import { add, type V3 } from "./strokes.js";

/** An end of a line: `before`, its start. `at`: which of the shapes in hand that is, or -1 and the Model `made` has it. */
export interface LineEnd {
	f: PathShape;
	at: number;
	before: boolean;
	p: Vec;
	made?: Made;
}
/** A line in the place: its Model's row in the version `stamp`. */
export interface Made {
	row: number;
	stamp: string;
	back: Extract<ShapeBack, { shape: unknown }>;
}

/** A line with this much of what one shape has is not gone on with: the next is a line of its own. */
const FULL = 0.9;
/** So many are read at once, and so many at the most. */
const FEW = 24;
const MOST = 600;

/** Whether `f` was drawn with the brush called `name`. */
export const isOfBrush = (f: PathShape, name: string): boolean =>
	(f.brush ?? NEW_BRUSH.name) === name;

/** The two ends of `f`; none for one that is closed, or that has as much as a shape has. */
export function endsOf(f: PathShape, pieces: number): Pick<LineEnd, "before" | "p">[] {
	if (f.closed || f.dabs || f.pts.length < 2 || pieces > SHAPE_MOST * FULL) return [];
	return [false, true].map((before) => ({
		before,
		p: outOf(f, f.pts[before ? 0 : f.pts.length - 1].p),
	}));
}

/** A way in the own space of `f`, as it is in the world. */
export function wayOut(f: PathShape, n: V3): Vec {
	const [x, y, z] = shapeAxes(f);
	return add(add(add([0, 0, 0], x, n[0]), y, n[1]), z, n[2]);
}

export class PlaceLines {
	private stamp: string | null = null;
	private lines: { f: PathShape; made: Made; ends: ReturnType<typeof endsOf> }[] = [];

	constructor(private readonly host: Pick<ShapesHost, "stamp" | "shapeRows" | "read" | "redraw">) {}

	/** Those of the place as it is now, read where that has not been done. */
	look(): void {
		const stamp = this.host.stamp();
		if (stamp === this.stamp) return;
		this.stamp = stamp;
		this.lines = [];
		void this.read(stamp, this.host.shapeRows().slice(0, MOST)).catch(() => undefined);
	}
	private async read(stamp: string, rows: readonly number[]): Promise<void> {
		for (let i = 0; i < rows.length; i += FEW) {
			const some = rows.slice(i, i + FEW);
			const read = await this.host.read(some);
			if (this.stamp !== stamp || this.host.stamp() !== stamp) return;
			some.forEach((row, k) => {
				const back = read[k];
				// One changed by hand since is asked about first: see `takeUp`.
				if (!back || !("shape" in back) || !back.same || back.shape.type !== "path") return;
				const { shape: f } = back;
				this.lines.push({ f, made: { row, stamp, back }, ends: endsOf(f, countPieces(f)) });
			});
		}
	}

	/** Every line there is, whatever brush it was drawn with, but for those of the Models `without`. */
	*all(without: ReadonlySet<number>): Generator<LineEnd> {
		if (this.stamp !== this.host.stamp()) return;
		for (const { f, made } of this.lines)
			if (!without.has(made.row))
				yield { f, at: -1, before: false, p: outOf(f, f.pts[f.pts.length - 1].p), made };
	}

	/** The ends there are of lines drawn with the brush `name`, but for those of the Models `without`. */
	*ends(name: string, without: ReadonlySet<number>): Generator<LineEnd> {
		if (this.stamp !== this.host.stamp()) return;
		for (const { f, made, ends } of this.lines)
			if (isOfBrush(f, name) && !without.has(made.row))
				for (const end of ends) yield { ...end, f, at: -1, made };
	}
}
