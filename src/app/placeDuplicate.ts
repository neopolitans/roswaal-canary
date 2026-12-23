/**
 * Duplicating picked instances, from DataModel's row menu, the 3D view's or
 * its bar: what is copied, and the changes sent as one step to undo.
 *
 * Studio's Duplicate leaves the copy exactly where the original is, which
 * looks as if nothing happened (the author, on an M2 iPad, 23 Dec 2026). So
 * there are two. Duplicate in place does that. Duplicate stands the copy
 * beside the original: to the right as the 3D view's camera sees it, along
 * whichever of the world's X and Z is nearest that, by as much as what is
 * picked measures that way, so it touches the original and is not in it.
 * With the Move snap on, to the next whole step. Several go as one, keeping
 * their places among themselves. The copies end up picked, so a second
 * press carries on from them, in a row. Whether something is in the way is
 * not looked at. What is outside Workspace, or holds no part, has no beside,
 * and is duplicated as it is.
 */

import { targetProblem } from "../core/rbx/instanceRules.js";
import type { PlaceInstanceChange } from "./api.js";
import { followTrees, madeAfterAll, type TreeChangeMade } from "./placeFollow.js";
import { groupedInstances, type InstanceStep, type PlaceStep } from "./placeHistory.js";

/** An outline's nodes: a class, a name, the parent's index and flags. */
type Nodes = readonly (readonly [number, string, number, number])[];

/** Which way beside is, one of the world's axes, and the Move snap's step: 0, none. */
export interface Beside {
	along: number[];
	step: number;
}

/** Beside with no 3D view to say: along X. */
export const BESIDE: Beside = { along: [1, 0, 0], step: 0 };

/**
 * The world's X or Z, either way, nearest the camera's right: `yaw` is the
 * camera's, in radians. A little towards the camera, so that of two as near,
 * as in the view a place opens with, the copy is in front of the original
 * rather than behind it.
 */
export function besideAxis(yaw: number): number[] {
	const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
	const [x, z] = [cos + sin / 4, cos / 4 - sin];
	return Math.abs(x) >= Math.abs(z) ? [Math.sign(x), 0, 0] : [0, 0, Math.sign(z)];
}

/**
 * What duplicating `indexes` copies: each that is not inside another of
 * them, which goes with it, and is not a service. Lowest first: a copy is
 * numbered after its original, so what undoes them, last first, names each as it is.
 */
export function duplicateTops(
	nodes: Nodes,
	classOf: (index: number) => string,
	indexes: readonly number[],
): number[] {
	const asked = new Set(indexes.filter((i) => nodes[i] !== undefined));
	const within = (i: number) => {
		for (let p = nodes[i][2]; p !== -1; p = nodes[p][2]) if (asked.has(p)) return true;
		return false;
	};
	return [...asked]
		.filter((i) => !within(i) && !targetProblem(classOf(i), nodes[i][2] === -1))
		.sort((a, b) => a - b);
}

/** What the notice an undo shows calls it. */
export function duplicateLabel(names: readonly string[]): string {
	return names.length === 1 ? `Duplicate ${names[0]}` : `Duplicate ${names.length} instances`;
}

/** What an answer to a duplicate says, of what this reads. */
interface CopyAnswer {
	stamp: string;
	outline: { nodes: Nodes };
	index?: number;
	by?: number[];
	undo?: PlaceInstanceChange;
}

/** What `sendCopies` made. */
export interface CopiesSent<A> {
	stamp: string;
	step: PlaceStep | null;
	last: A;
	/** The copies, by the last answer's numbers. */
	copies: number[];
	changes: TreeChangeMade[];
	/** Why the rest were not made; null where all were. */
	failed: unknown;
}

/**
 * The instances at `tops` copied one after another, each against the version
 * the one before left and by the number it has there, and the one step that
 * undoes them all. The first answer says how far beside is, and the others
 * go as far. One refused part-way stops them: what was made stays, with its
 * step, and `failed` says why; refused at the first, it throws.
 */
export async function sendCopies<A extends CopyAnswer>(
	nodes: Nodes,
	tops: readonly number[],
	beside: Beside | null,
	against: string,
	send: (stamp: string, body: PlaceInstanceChange) => Promise<A>,
): Promise<CopiesSent<A>> {
	const changes: TreeChangeMade[] = [];
	const steps: (InstanceStep | null)[] = [];
	let last: A | null = null;
	let by: number[] | undefined;
	let failed: unknown = null;
	for (const top of tops) {
		const index = changes.length ? followTrees(nodes, changes)?.(top) : top;
		try {
			// Never a guess at which: the wrong instance would be copied.
			if (index === undefined) throw new Error("The place did not change as expected.");
			const body: PlaceInstanceChange = {
				kind: "duplicate",
				index,
				...(beside && !last ? { beside: { of: [...tops], ...beside } } : {}),
				...(by ? { by } : {}),
			};
			const answer: A = await send(last?.stamp ?? against, body);
			if (!last) by = answer.by;
			changes.push({ change: body, nodes: answer.outline.nodes, made: answer.index });
			steps.push(
				answer.undo
					? {
							kind: "instance",
							change: answer.undo,
							label: duplicateLabel([nodes[top][1]]),
							copyOf: top,
						}
					: null,
			);
			last = answer;
		} catch (err) {
			if (!last) throw err;
			failed = err;
			break;
		}
	}
	if (!last) throw new Error("Nothing there can be duplicated.");
	return {
		stamp: last.stamp,
		step: groupedInstances(
			steps,
			duplicateLabel(tops.slice(0, steps.length).map((i) => nodes[i][1])),
		),
		last,
		copies: madeAfterAll(changes).filter((i) => i >= 0),
		changes,
		failed,
	};
}
