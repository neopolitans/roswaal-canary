/**
 * What an undo or a redo of the place picks: the instances the step changed,
 * so the next edit is to what just came back, as in Studio.
 *
 * - A value, an attribute or a tag put back: its instance.
 * - A drag put back or made again: the parts and Models that moved.
 * - An instance put back, moved or made again: that instance. Several
 *   deleted at once and put back: each of them.
 * - An instance taken away again: the one it was in, or the one it was a
 *   copy of where the step undoes a duplicate. Several copies made at once
 *   and taken away: each one they were copies of.
 * - A group or an ungroup taken back or made again: what was picked just
 *   before it, or just after.
 *
 * Only what the place's answer names is picked. Where an answer does not say
 * which instance the step left, or says one the step did not name, nothing
 * is answered here, and what is picked stays as it was: the wrong instance
 * picked is the next edit made to the wrong instance.
 */

import type { PlaceInstanceChange } from "./api.js";
import type { PlaceStep } from "./placeHistory.js";

/** An outline's nodes: a class, a name, the parent's index and flags. */
type Nodes = readonly (readonly [number, string, number, number])[];

/** What a step's request answered, of what says where its instance now is. */
export interface StepAnswer {
	/**
	 * `instance.index` of each `POST /place/property` answer, in the order
	 * sent: one for a property, and a group's last step first. For several
	 * changes to the tree, where each is once all are made (`madeAfterAll`).
	 */
	instances?: readonly number[];
	/** `index` of a `POST /place/instance` answer: what was made, put back or moved. */
	index?: number;
	/** That answer's `undo`. A deletion's is a `restore` naming the instance it was in. */
	undo?: PlaceInstanceChange;
}

const within = (nodes: Nodes, index: unknown): index is number =>
	typeof index === "number" && Number.isInteger(index) && index >= 0 && index < nodes.length;

/**
 * The parts and Models a drag moved, by the place's numbers as `nodes` has
 * them; null where any of them is not in `nodes`. A drag leaves every number
 * as it was, so they are the same before it, after it and after its undo.
 *
 * `dragged` is what the drag's step says was dragged (`moved`). Without it,
 * they are read from the frames a drag put back sets: a Model's pivot and
 * the CFrame of each part in it. A Model with no pivot stored is not among
 * those, and its parts are then what is answered.
 *
 * One inside another moved with it and is left out, so a Model dragged is
 * picked as the Model.
 */
export function movedItems(
	change: PlaceInstanceChange,
	nodes: Nodes,
	dragged?: readonly number[],
): number[] | null {
	let named: readonly number[];
	if (
		change.kind !== "transform" &&
		change.kind !== "frames" &&
		change.kind !== "scale" &&
		change.kind !== "values"
	)
		return null;
	if (dragged) named = dragged;
	else if (change.kind === "transform" || change.kind === "scale") named = change.items;
	else named = change.sets.map((set) => set.index);
	if (named.length === 0 || !named.every((index) => within(nodes, index))) return null;
	const all = new Set(named);
	const inside = (index: number) => {
		for (let up = nodes[index][2]; up !== -1; up = nodes[up][2]) if (all.has(up)) return true;
		return false;
	};
	return [...all].filter((index) => !inside(index));
}

/**
 * What to pick once `step` was sent and answered with `answer`, by the
 * place's numbers after it, which `nodes` has; null to leave what is picked.
 * The last is the one Properties shows.
 */
export function selectionAfterStep(
	step: PlaceStep,
	answer: StepAnswer,
	nodes: Nodes,
): number[] | null {
	if (step.kind === "property") {
		const now = answer.instances;
		if (now?.length !== 1 || !within(nodes, now[0])) return null;
		// Only a Name sorts its instance elsewhere: any other value answered
		// from another index is not the one the step set.
		if (step.property !== "Name" && now[0] !== step.index) return null;
		return [now[0]];
	}
	if (step.kind === "group") {
		const now = answer.instances;
		if (!now || now.length !== step.steps.length || step.steps.length === 0) return null;
		if (!now.every((index) => within(nodes, index))) return null;
		if (step.steps.some((each) => each.property === "Name")) {
			// Numbered anew part-way: only the last answer's index is the place's
			// now, and it is every step's instance only where they share one.
			const one = step.steps[0].index;
			return step.steps.every((each) => each.index === one) ? [now[now.length - 1]] : null;
		}
		// Sent last first, each answered from the index it named.
		const sent = [...step.steps].reverse();
		if (!sent.every((each, i) => each.index === now[i])) return null;
		return [...new Set(step.steps.map((each) => each.index))];
	}
	if (step.kind === "instances") {
		// Several put back at once: each by where it is with all of them back.
		// Several taken away again pick what they were copies of, or nothing.
		const now = answer.instances;
		if (step.steps.every((each) => each.change.kind === "delete")) {
			const from = step.steps.map((each) => each.copyOf);
			return from.every((index) => within(nodes, index)) ? (from as number[]) : null;
		}
		if (!step.steps.every((each) => each.change.kind === "restore")) return null;
		if (!now || now.length !== step.steps.length || !now.every((i) => within(nodes, i)))
			return null;
		return [...now];
	}
	const change = step.change;
	if (step.picks) {
		const { to } = step.picks;
		return to.length && to.every((index) => within(nodes, index)) ? [...to] : null;
	}
	if (
		change.kind === "transform" ||
		change.kind === "frames" ||
		change.kind === "scale" ||
		change.kind === "values"
	)
		return movedItems(change, nodes, step.moved);
	if (change.kind === "delete") {
		// The instance is gone, and the answer's undo puts it back in the one
		// it was in: that one, by its number now.
		const back = answer.undo;
		if (back?.kind !== "restore" || !within(nodes, back.index)) return null;
		// A copy taken away leaves the place numbered as before it was made,
		// where its original was `copyOf`. A sibling of the copy, or it is not that.
		const original = step.copyOf;
		if (within(nodes, original) && nodes[original][2] === back.index) return [original];
		return [back.index];
	}
	return within(nodes, answer.index) ? [answer.index] : null;
}
