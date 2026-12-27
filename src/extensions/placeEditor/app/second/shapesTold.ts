/**
 * Shapes that are not in the place yet, as an editor tells a second view of
 * them: each by its recipe, sent once, and after that by its number. A shape
 * is never written into (`shapes/sculpture.ts`), so another object is another
 * shape, the one a hand is drawing too.
 */

import type { FlowShape } from "../../../../core/flow/recipe.js";

/** What Sculpt has out: its shapes in order, the one being drawn last; and the Models they were taken up from, which the place is shown without. */
export interface ShapesOut {
	shapes: readonly FlowShape[];
	taken: readonly number[];
	/** The version of the place `taken` is numbered in. */
	stamp: string;
}

export interface ShapesTold {
	/** Every shape there is, in order, by number. */
	order: readonly number[];
	/** Those not told before. */
	fresh: readonly (readonly [number, FlowShape])[];
	taken: readonly number[];
	stamp: string;
}

/** The editor's: numbers shapes as they are first told. */
export class ShapesTeller {
	private readonly numbers = new WeakMap<FlowShape, number>();
	private last = 0;
	/** Those the views have. */
	private had: ReadonlySet<number> = new Set();
	private out: ShapesOut = { shapes: [], taken: [], stamp: "" };

	private put({ shapes, taken, stamp }: ShapesOut, had: ReadonlySet<number>): ShapesTold {
		const fresh: [number, FlowShape][] = [];
		const order = shapes.map((shape) => {
			let n = this.numbers.get(shape);
			if (n === undefined) {
				n = ++this.last;
				this.numbers.set(shape, n);
			}
			if (!had.has(n)) fresh.push([n, shape]);
			return n;
		});
		return { order, fresh, taken, stamp };
	}
	/** What is new since the last time; null for nothing. */
	next(out: ShapesOut): ShapesTold | null {
		const was = this.out;
		const same =
			out.stamp === was.stamp &&
			out.shapes.length === was.shapes.length &&
			out.taken.length === was.taken.length &&
			out.shapes.every((shape, i) => shape === was.shapes[i]) &&
			out.taken.every((row, i) => row === was.taken[i]);
		// Nothing out, and nothing before: the place's version is no matter.
		if (same || out.shapes.length + was.shapes.length + out.taken.length + was.taken.length === 0)
			return null;
		const told = this.put(out, this.had);
		this.out = out;
		this.had = new Set(told.order);
		return told;
	}
	/** All that was told last, for a view that has just come. */
	whole(): ShapesTold {
		return this.put(this.out, new Set());
	}
}

/** The view's: the shapes by number, null where one is named that it never had. */
export class ShapesHearer {
	private known: ReadonlyMap<number, FlowShape> = new Map();

	hear({ order, fresh }: ShapesTold, whole: boolean): FlowShape[] | null {
		const all = new Map([...(whole ? [] : this.known), ...fresh]);
		const shapes = order.map((n) => all.get(n));
		if (shapes.includes(undefined)) return null;
		this.known = new Map(order.map((n, i) => [n, shapes[i] as FlowShape]));
		return shapes as FlowShape[];
	}
}
