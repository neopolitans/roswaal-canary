/**
 * The instances of one version of the place found in the next, after a
 * change that added or took out one tree of them, or put several elsewhere.
 *
 * DataModel followed what was picked by name and order among its siblings
 * (`renumber`). That holds through a rename, but with three of five parts
 * called Part deleted, the other two answered to their names: they were
 * picked, outlined in the 3D view and shown in Properties, and the next
 * Delete was of them (the author, on an M2 iPad, 23 Dec 2026). The change
 * itself says which instances went, so those are followed by it instead.
 */

import type { PlaceArranged, PlaceInstanceChange } from "./api.js";

/** An outline's nodes: a class, a name, the parent's index and flags. */
type Nodes = readonly (readonly [number, string, number, number])[];

/** An index in one version as the same instance's in another; undefined where it is gone. */
export type Follow = (index: number) => number | undefined;

/** How many instances the one at `top` is, with everything in it: they are numbered one after another. */
function treeSize(nodes: Nodes, top: number): number {
	let end = top + 1;
	while (end < nodes.length && nodes[end][2] >= top) end++;
	return end - top;
}

/**
 * Where each instance of `before` is in `after`, the place with `change`
 * made in it: a deletion's are gone and those after them closed up, and what
 * an add, a duplicate, a model or a restore made at `made` pushed the rest
 * along. Null for any other change, or where the two do not differ by that
 * one tree.
 */
export function followTree(
	before: Nodes,
	change: Pick<PlaceInstanceChange, "kind" | "index">,
	after: Nodes,
	made: number | undefined,
): Follow | null {
	const inside = (i: number) => i >= 0 && i < before.length;
	if (change.kind === "delete") {
		const top = change.index;
		if (!before[top]) return null;
		const size = treeSize(before, top);
		if (before.length - size !== after.length) return null;
		return (i) => (!inside(i) ? undefined : i < top ? i : i < top + size ? undefined : i - size);
	}
	if (
		change.kind !== "add" &&
		change.kind !== "duplicate" &&
		change.kind !== "model" &&
		change.kind !== "restore"
	)
		return null;
	if (made === undefined || !after[made]) return null;
	const size = treeSize(after, made);
	if (after.length - size !== before.length) return null;
	return (i) => (!inside(i) ? undefined : i < made ? i : i + size);
}

/**
 * Where each instance of `before` is in `after`, a group or an ungroup made
 * between them, or the undo of one: what was put elsewhere is where the
 * answer says, with everything in it, and the rest are in the order they
 * were. Null where the two do not differ by that.
 */
export function followArranged(before: Nodes, after: Nodes, how: PlaceArranged): Follow | null {
	const { made, removed, moved } = how;
	const GONE = -2;
	const now = new Int32Array(before.length).fill(-1);
	const taken = new Uint8Array(after.length);
	for (let k = 0; k < moved.from.length; k++) {
		const [from, to] = [moved.from[k], moved.to[k]];
		if (!before[from] || !after[to]) return null;
		const size = treeSize(before, from);
		if (treeSize(after, to) !== size) return null;
		for (let i = 0; i < size; i++) {
			now[from + i] = to + i;
			taken[to + i] = 1;
		}
	}
	for (const top of removed) {
		if (!before[top]) return null;
		for (let i = top + treeSize(before, top) - 1; i >= top; i--) if (now[i] === -1) now[i] = GONE;
	}
	for (const top of made) {
		if (!after[top]) return null;
		taken.fill(1, top, top + treeSize(after, top));
	}
	let to = 0;
	for (let i = 0; i < before.length; i++) {
		if (now[i] === GONE) continue;
		if (now[i] === -1) {
			while (to < after.length && taken[to]) to++;
			now[i] = to++;
		}
		if (after[now[i]]?.[1] !== before[i][1]) return null;
	}
	while (to < after.length && taken[to]) to++;
	if (to < after.length) return null;
	return (i) => (now[i] === undefined || now[i] === GONE ? undefined : now[i]);
}

/** Changes made one after another, each with the place's nodes after it and where what it made is. */
export interface TreeChangeMade {
	change: Pick<PlaceInstanceChange, "kind" | "index">;
	nodes: Nodes;
	made: number | undefined;
	/** What a group, an ungroup or the undo of one answered. */
	arranged?: PlaceArranged;
}

/** `followTree` through every one of `changes`, from `before` to the last's nodes; null where any cannot say. */
export function followTrees(before: Nodes, changes: readonly TreeChangeMade[]): Follow | null {
	const each: Follow[] = [];
	let from = before;
	for (const { change, nodes, made, arranged } of changes) {
		const next = arranged
			? followArranged(from, nodes, arranged)
			: followTree(from, change, nodes, made);
		if (!next) return null;
		each.push(next);
		from = nodes;
	}
	if (each.length === 0) return null;
	return (index) => each.reduce<number | undefined>((i, f) => (i === undefined ? i : f(i)), index);
}

/**
 * Where what each of `changes` made is once all of them are: an answer's
 * index is of the place just after it, and a later one may move it. As the
 * answer had it where the changes between cannot be followed.
 */
export function madeAfterAll(changes: readonly TreeChangeMade[]): number[] {
	return changes.map(({ made, nodes }, k) => {
		if (made === undefined) return -1;
		const rest = changes.slice(k + 1);
		if (rest.length === 0) return made;
		const follow = followTrees(nodes, rest);
		return follow ? (follow(made) ?? -1) : made;
	});
}

/**
 * Whether an index is the same instance's in both outlines: the same names
 * under the same parents, or all but one name, which is that one renamed
 * where it stands. Renamed and sorted elsewhere, more than one differs.
 */
export function sameNumbers(a: Nodes, b: Nodes): boolean {
	if (a === b) return true;
	if (a.length !== b.length) return false;
	let renamed = 0;
	for (let i = 0; i < a.length; i++) {
		if (a[i][2] !== b[i][2]) return false;
		if (a[i][1] !== b[i][1] && ++renamed > 1) return false;
	}
	return true;
}
