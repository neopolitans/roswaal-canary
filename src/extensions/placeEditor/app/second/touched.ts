/**
 * What each change to the place touched, for an edit that another window made
 * from an older version of it: where the same parts have been changed since,
 * it is not done over that, but said. Numbers of the place are compared only
 * where the numbering has stayed: the queue refuses the rest (`placeQueue.ts`).
 */

import type { PlaceStep } from "../../../../app/placeHistory.js";
import type { PlaceServerEvent } from "../../../../app/placeQueue.js";

/** The values that say where a thing is and how large. Another colour is no other place for it. */
const PLACES = new Set([
	...["CFrame", "size", "Size", "PivotOffset", "WorldPivotData", "ScaleFactor"],
	...["Scale", "InitialSize", "Position", "Orientation"],
]);

/** The instances a step puts elsewhere or makes another size, by number; null where that may be any. */
export function touchedBy(step: PlaceStep | null): readonly number[] | null {
	if (!step) return null;
	const all = (steps: readonly PlaceStep[]) => {
		const each = steps.map(touchedBy);
		return each.some((one) => one === null) ? null : each.flatMap((one) => one ?? []);
	};
	switch (step.kind) {
		case "property":
			if (step.property === "Name") return null;
			return PLACES.has(step.property) ? [step.index] : [];
		case "group":
		case "instances":
			return all(step.steps);
		default: {
			const { change } = step;
			if (change.kind === "frames" || change.kind === "values")
				return change.sets.map(({ index }) => index);
			if (change.kind === "transform") return change.items;
			return null;
		}
	}
}

/** As many as the queue knows of (`SAME_HELD`). */
const HELD = 256;

export class Touched {
	private readonly made: { stamp: string; rows: readonly number[] | null }[] = [];
	/** Which window made a version, for those that a second one did. */
	private readonly by = new Map<string, string>();
	private forgot = false;

	heard({ stamp, undoes = [] }: Pick<PlaceServerEvent, "stamp" | "undoes">): void {
		if (stamp === null || undoes.length === 0) return;
		const each = undoes.map(touchedBy);
		const rows = each.some((one) => one === null) ? null : each.flatMap((one) => one ?? []);
		this.made.push({ stamp, rows });
		if (this.made.length <= HELD) return;
		this.forgot = true;
		const gone = this.made.shift();
		if (gone) this.by.delete(gone.stamp);
	}
	/** The version `stamp` is of `view`'s own hand. */
	own(stamp: string, view: string): void {
		this.by.set(stamp, view);
	}

	/**
	 * What another hand than `view`'s has done to `rows` since the version `at`:
	 * null for nothing. "place": it may be anything, and their numbers may be
	 * of other things by now.
	 */
	since(at: string, view: string, rows: ReadonlySet<number>): "these" | "place" | null {
		// The last there was: a change taken back is the version from before again, each time.
		const from = this.made.map(({ stamp }) => stamp).lastIndexOf(at);
		if (from < 0 && this.forgot) return "place";
		const others = this.made.slice(from + 1).filter(({ stamp }) => this.by.get(stamp) !== view);
		if (others.some((one) => one.rows === null)) return "place";
		return others.some((one) => one.rows?.some((i) => rows.has(i))) ? "these" : null;
	}
}
