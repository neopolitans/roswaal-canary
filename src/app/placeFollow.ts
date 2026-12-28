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
 * an add, a duplicate, a model, shapes or a restore made at `made` pushed the
 * rest along. Null for any other change, or where the two do not differ by that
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
		change.kind !== "shapes" &&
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

// -- by name, where no change says ------------------------------------------------

/**
 * Those of `items` that are in `after` as well, each by its path: only where
 * one thing alone has that path in both, as a number that is guessed at is
 * another instance.
 */
export function samePaths(before: Nodes, after: Nodes, items: readonly number[]): number[] {
	const once = (nodes: Nodes) => {
		const at = new Map<string, number>();
		pathKeys(nodes as [number, string, number, number][]).forEach((key, i) => {
			at.set(key, at.has(key) ? -1 : i);
		});
		return at;
	};
	const [was, now] = [once(before), once(after)];
	const keys = new Map([...was].map(([key, i]) => [i, key]));
	return items.flatMap((i) => {
		const to = now.get(keys.get(i) ?? "") ?? -1;
		return to < 0 ? [] : [to];
	});
}

/** Each node's path, names from the service down, as one key. */
function pathKeys(nodes: readonly [number, string, number, number][]): string[] {
	const keys: string[] = [];
	nodes.forEach(([, name, parent], i) => {
		keys[i] = parent < 0 ? name : `${keys[parent]}\0${name}`;
	});
	return keys;
}

/**
 * Indices in an old outline, as the same instances' in a new one: by path,
 * and through a rename, so what was open stays open and the selection stays
 * on what was selected though a new name sorts it elsewhere.
 *
 * Siblings of one name are told apart by their order among themselves: by
 * path alone, an edit to the second "Part" in a folder moved the selection to
 * the first (the author, 16 Dec 2026). An edit that leaves every name and
 * parent where it was, as a property's does, leaves every index as it was.
 */
export function renumber(
	before: readonly [number, string, number, number][],
	after: readonly [number, string, number, number][],
	rename: { from: string[]; to: string[] } | undefined,
): (index: number) => number | undefined {
	if (!rename && sameTree(before, after))
		return (index) => (index >= 0 && index < after.length ? index : undefined);
	const old = pathKeys(before);
	const oldNth = nthKeys(old);
	const first = new Map<string, number>();
	const now = new Map<string, number>();
	const afterKeys = pathKeys(after);
	nthKeys(afterKeys).forEach((key, i) => {
		now.set(key, i);
		if (!first.has(afterKeys[i])) first.set(afterKeys[i], i);
	});
	const from = rename?.from.join("\0");
	const to = rename?.to.join("\0");
	return (index) => {
		const key = old[index];
		if (key === undefined) return undefined;
		if (from !== undefined && to !== undefined && (key === from || key.startsWith(`${from}\0`)))
			return first.get(to + key.slice(from.length));
		return now.get(oldNth[index]) ?? first.get(key);
	};
}

/** Whether two outlines hold the same names under the same parents, in the same order. */
function sameTree(
	a: readonly [number, string, number, number][],
	b: readonly [number, string, number, number][],
): boolean {
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) if (a[i][1] !== b[i][1] || a[i][2] !== b[i][2]) return false;
	return true;
}

/** Each path key with how many came before it: the second "Part" in a folder is `…Part#1`. */
function nthKeys(keys: readonly string[]): string[] {
	const seen = new Map<string, number>();
	return keys.map((key) => {
		const n = seen.get(key) ?? 0;
		seen.set(key, n + 1);
		return `${key}\0#${n}`;
	});
}

// -- told to what else holds rows ------------------------------------------------------

/** How something came to be: added, copied or inserted; put back by an undo; or put round what was there. */
export type MadeHow = "made" | "restored" | "around";

/** The rows `changes` made, by the last one's numbers. */
export function rowsMade(changes: readonly TreeChangeMade[]): { index: number; how: MadeHow }[] {
	return changes.flatMap(({ change, made, arranged, nodes }, k) => {
		const rest = changes.slice(k + 1);
		const on = rest.length ? followTrees(nodes, rest) : (index: number) => index;
		const how: MadeHow = arranged ? "around" : change.kind === "restore" ? "restored" : "made";
		const rows = arranged ? arranged.made : made === undefined ? [] : [made];
		return rows.flatMap((row) => {
			const index = on?.(row);
			return index === undefined ? [] : [{ index, how }];
		});
	});
}

/** One version of the place followed to the next by DataModel's tree, and what the change between made. */
export interface FollowedOn {
	before: Nodes;
	after: Nodes;
	to: Follow;
	made: readonly { index: number; how: MadeHow }[];
}

/** The last few, the latest last: what holds rows may be some versions behind. */
let noted: FollowedOn[] = [];
const NOTED = 32;
const hearers = new Set<() => void>();

/** The tree's word on where the place's instances went, for what is not in it to read. */
export function noteFollowed(one: FollowedOn): void {
	if (sameNumbers(one.before, one.after)) return;
	noted = [...noted.slice(1 - NOTED), one];
	for (const heard of hearers) heard();
}

/** Another file's rows are to be followed from here on: what was noted of the last one's is let go. */
export function forgetFollowed(): void {
	noted = [];
}

/** Tells `heard` of each word noted from now on, until the returned function. */
export function onFollowed(heard: () => void): () => void {
	hearers.add(heard);
	return () => hearers.delete(heard);
}

/**
 * Where each instance of `before` is in `after`, a later version, by what the
 * tree noted, and what was made between them that is still there; null where
 * it has not said, or has no more to say than that.
 */
export function followedTo(before: Nodes, after: Nodes): Pick<FollowedOn, "to" | "made"> | null {
	const way: FollowedOn[] = [];
	let at = before;
	while (!sameNumbers(at, after)) {
		// The latest first: a version come back to goes on by what was done last.
		const next = [...noted]
			.reverse()
			.find((one) => !way.includes(one) && sameNumbers(one.before, at));
		if (!next) return null;
		way.push(next);
		at = next.after;
	}
	const from = (row: number, first: number) =>
		way.slice(first).reduce<number | undefined>((i, one) => (i === undefined ? i : one.to(i)), row);
	return {
		to: (row) => from(row, 0),
		made: way.flatMap(({ made }, k) =>
			made.flatMap(({ index, how }) => {
				const now = from(index, k + 1);
				return now === undefined ? [] : [{ index: now, how }];
			}),
		),
	};
}
