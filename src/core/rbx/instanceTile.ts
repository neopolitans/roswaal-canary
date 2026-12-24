/**
 * Tiled duplicates in a place: what was picked put in a new Folder with a
 * copy of it at each of a list of places, as one change.
 *
 * It is an `Arrange` (`instanceArrange.ts`): the Folder made with the copies
 * in it, and the originals moved in, first and not moved in the world. So it
 * is written, checked, undone and made again as a group is. The places are
 * worked out by the view (`core/tiling.ts`); each is a rigid move of the
 * world, given to a copy's parts and its Models' pivots.
 */

import { TILE_INSTANCES, TILE_MOST } from "../tiling.js";
import type { CFrameValue, RbxInstance } from "./dom.js";
import { walk } from "./dom.js";
import { composeFrame, worldFrames } from "./frames.js";
import { type Arrange, groupProblem, type Put, sharedParent, topsOf } from "./instanceArrange.js";
import { inWorkspace } from "./model.js";

/** Why `targets` cannot be tiled at `places`, or undefined if they can: all of it, or none. */
export function tileProblem(
	targets: readonly RbxInstance[],
	places: readonly CFrameValue[],
): string | undefined {
	const problem = groupProblem(targets, "Folder");
	if (problem) return problem;
	if (!targets.every(inWorkspace)) return "Only what is in Workspace tiles";
	if (places.length === 0) return "There are no copies to make";
	if (places.length + 1 > TILE_MOST)
		return `A tiling is ${TILE_MOST} at most, the original included`;
	let each = 0;
	for (const _ of walk(topsOf(targets))) each++;
	if (each * places.length > TILE_INSTANCES)
		return `That is ${each * places.length} instances: a tiling makes ${TILE_INSTANCES} at most`;
	return undefined;
}

const STILL = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** `frame` moved by `by`, as the file keeps it: 32 bits a number. A turn of nothing leaves its own as it is. */
function placed(by: CFrameValue, frame: CFrameValue): CFrameValue {
	const to = composeFrame(by, frame);
	const still = by.rotation.every((v, i) => v === STILL[i]);
	return {
		position: to.position.map(Math.fround) as CFrameValue["position"],
		// `|| 0`: never -0, which a turn makes of nothing.
		rotation: still ? [...frame.rotation] : to.rotation.map((v) => Math.fround(v) || 0),
	};
}

/**
 * `targets` and their copies in `folder`, a new instance that goes where the
 * first of them is, or last in what they are all in. `copy` makes one
 * instance's own, its ids new and nothing in it. Answers the arrange, and
 * every copy made, parents first.
 */
export function tileArrange(
	targets: readonly RbxInstance[],
	folder: RbxInstance,
	places: readonly CFrameValue[],
	copy: (from: RbxInstance, parent: RbxInstance) => RbxInstance,
): { change: Arrange<RbxInstance>; copies: RbxInstance[] } {
	const tops = topsOf(targets);
	const parent = sharedParent(tops)!;
	const copies: RbxInstance[] = [];
	for (const by of places) {
		/** This block's own copy of each instance, for what in it points at another. */
		const own = new Map<RbxInstance, RbxInstance>();
		const make = (from: RbxInstance, into: RbxInstance) => {
			const inst = copy(from, into);
			own.set(from, inst);
			copies.push(inst);
			into.children.push(inst);
			for (const child of from.children) make(child, inst);
			return inst;
		};
		const block = tops.map((top) => make(top, folder));
		for (const { inst, stored, value } of worldFrames(block))
			inst.props.set(stored, {
				type: inst.props.get(stored)!.type,
				value: placed(by, value as CFrameValue),
			});
		// What points into the block points into this copy of it; the rest as it was.
		for (const inst of own.values())
			for (const [name, prop] of inst.props) {
				if (prop.type === "Ref") {
					const to = own.get(prop.value as RbxInstance);
					if (to) inst.props.set(name, { type: "Ref", value: to });
				} else if (prop.type === "Content") {
					const content = prop.value as { object?: RbxInstance } | null;
					const to = content?.object && own.get(content.object);
					if (to) inst.props.set(name, { type: "Content", value: { ...content, object: to } });
				}
			}
	}
	// Where the first is: in front of the next beside it that stays.
	const leaving = new Set(tops);
	const beside = tops[0].parent === parent ? parent.children : [];
	const before = beside.slice(beside.indexOf(tops[0])).find((inst) => !leaving.has(inst));
	return {
		change: {
			kind: "arrange",
			makes: [folder],
			puts: [
				{ item: { made: 0 }, parent, ...(before ? { before } : {}) },
				...tops.map(
					(item): Put<RbxInstance> => ({ item, parent: { made: 0 }, before: { child: 0 } }),
				),
			],
			removes: [],
		},
		copies,
	};
}
