/**
 * The editor's shapes that are not in the place yet, drawn in a second view as
 * the editor draws them (`shapes/session.ts`): rows after the place's own,
 * made here from their recipes.
 */

import { withinMost } from "../../../../core/flow/most.js";
import { PieceWriter } from "../../../../core/flow/pieces.js";
import type { FlowShape } from "../../../../core/flow/recipe.js";
import { writeShape } from "../../../../core/flow/shape.js";
import type { PlaceScene } from "../../core/scene.js";
import { LiveRows } from "../shapes/liveRows.js";
import { clearness, SHADE_REST } from "../shapes/session.js";
import type { ViewRenderer } from "../viewport/view.js";

export interface SeenHost {
	view(): ViewRenderer | null;
	/** The place as it is drawn, without the Models at `taken`. */
	scene(taken: readonly number[]): PlaceScene | null;
	/** The version of it. */
	stamp(): string;
	redraw(): void;
}

const NONE: readonly number[] = [];

export class ShapesSeen {
	private shapes: readonly FlowShape[] = [];
	private taken: readonly number[] = [];
	/** The version `taken` is numbered in. */
	private stamp = "";
	private readonly pieces = new Map<FlowShape, PieceWriter>();
	private rows: LiveRows | null = null;
	/** The view has `rows`' scene. */
	private given = false;
	private timer: ReturnType<typeof setTimeout> | undefined;

	constructor(private readonly host: SeenHost) {}

	show(shapes: readonly FlowShape[], taken: readonly number[], stamp: string): void {
		const same = taken.length === this.taken.length && taken.every((n, i) => n === this.taken[i]);
		// Those that lead both lists stay as they are.
		let from = 0;
		while (from < shapes.length && shapes[from] === this.shapes[from]) from++;
		this.shapes = shapes;
		if (!same) this.taken = taken;
		this.stamp = stamp;
		const there = new Set(shapes);
		for (const shape of this.pieces.keys()) if (!there.has(shape)) this.pieces.delete(shape);
		if (!same) this.given = false;
		this.draw(from, !same);
	}

	/** The view was given the place anew. */
	placeDrawn(): void {
		this.given = false;
		if (this.shapes.length + this.taken.length > 0) this.draw(0);
	}

	private draw(from: number, another = false): void {
		const { host, shapes } = this;
		// In another version its numbers are other Models: the editor says which they are.
		const taken = this.stamp === host.stamp() ? this.taken : NONE;
		const [view, base] = [host.view(), host.scene(taken)];
		if (!view || !base) return;
		if (shapes.length === 0) {
			// Nothing over the place: it is given as it is, unless it is already.
			if (this.rows || another) view.setScene(base);
			this.rows = null;
			this.given = false;
			return host.redraw();
		}
		if (this.rows?.base !== base) {
			this.rows = this.rows ? this.rows.more(base) : new LiveRows(base);
			this.given = false;
		}
		const writers = shapes.map((shape) => this.of(shape));
		const clear = shapes.map(clearness);
		if (this.rows.write(writers, this.given ? from : 0, clear) > 0) {
			this.rows = this.rows.more();
			this.given = false;
			this.rows.write(writers, 0, clear);
		}
		const { rows } = this;
		if (!this.given) {
			// By itself first, as the rows not in use lie far under it.
			if (another) view.setScene(base);
			view.setScene(rows.scene, true);
			this.given = true;
		} else if (!view.moveRows?.(rows.scene, rows.ids, rows.touched))
			view.setScene(rows.scene, true);
		host.redraw();
		clearTimeout(this.timer);
		this.timer = setTimeout(() => {
			host.view()?.castersMoved?.();
			host.redraw();
		}, SHADE_REST);
	}

	private of(shape: FlowShape): PieceWriter {
		let own = this.pieces.get(shape);
		if (own) return own;
		own = new PieceWriter(512, 16384);
		try {
			writeShape(withinMost(shape), own);
		} catch {
			// One that cannot be worked out has none, as in the editor.
			own.clear();
		}
		this.pieces.set(shape, own);
		return own;
	}
}
