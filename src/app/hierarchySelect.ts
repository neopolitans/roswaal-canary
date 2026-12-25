/**
 * Hierarchy, in DataModel's row menu and the 3D view's: Select Children, All
 * Descendants, Parent and All Ancestors, for everything picked together.
 *
 * What each picks is worked out here from the place's outline alone, so it is
 * tested without a page. Nothing here changes the place. A place holds tens of
 * thousands of instances and any of them may be picked, so each answer is one
 * pass over the outline however many are.
 */

/** An outline's nodes: a class, a name, the parent's index and flags. A parent comes before what is in it. */
type Nodes = readonly (readonly [number, string, number, number])[];

export type HierarchyAction =
	| "selectChildren"
	| "selectDescendants"
	| "selectParent"
	| "selectAncestors";

const ACTIONS: ReadonlySet<string> = new Set<HierarchyAction>([
	"selectChildren",
	"selectDescendants",
	"selectParent",
	"selectAncestors",
]);

/** Whether a menu's action is one of these four. */
export function isHierarchyAction(action: string): action is HierarchyAction {
	return ACTIONS.has(action);
}

/** Which rows are in `items`, by number: those the outline does not have are passed over. */
function marked(nodes: Nodes, items: readonly number[]): Uint8Array {
	const marks = new Uint8Array(nodes.length);
	for (const i of items) if (nodes[i]) marks[i] = 1;
	return marks;
}

/** The marked rows, in the tree's order. */
function rowsOf(marks: Uint8Array): number[] {
	const out: number[] = [];
	for (let i = 0; i < marks.length; i++) if (marks[i]) out.push(i);
	return out;
}

/**
 * What `action` picks for `items`, each once, in the tree's order; empty for
 * nothing. One of `items` is in it only where it is a child, a parent and so
 * on of another. A service is the top: the place itself is not a row.
 */
export function hierarchyPick(
	nodes: Nodes,
	items: readonly number[],
	action: HierarchyAction,
): number[] {
	const picked = marked(nodes, items);
	const found = new Uint8Array(nodes.length);
	if (action === "selectChildren" || action === "selectDescendants") {
		const deep = action === "selectDescendants";
		for (let i = 0; i < nodes.length; i++) {
			const parent = nodes[i][2];
			if (parent >= 0 && (picked[parent] || (deep && found[parent]))) found[i] = 1;
		}
		return rowsOf(found);
	}
	for (let i = 0; i < nodes.length; i++) {
		if (!picked[i]) continue;
		// Up to one another's way took already, so no way up is walked twice.
		for (let up = nodes[i][2]; up >= 0 && !found[up]; up = nodes[up][2]) {
			found[up] = 1;
			if (action === "selectParent") break;
		}
	}
	return rowsOf(found);
}

/** Why `action` has nothing to pick for `items`, for its entry's tooltip; undefined where it has. */
export function hierarchyProblem(
	nodes: Nodes,
	items: readonly number[],
	action: HierarchyAction,
): string | undefined {
	const one = items.length === 1;
	if (action === "selectParent" || action === "selectAncestors")
		return items.some((i) => (nodes[i]?.[2] ?? -1) >= 0)
			? undefined
			: one
				? "It is at the top of the place"
				: "They are at the top of the place";
	const picked = marked(nodes, items);
	return nodes.some((n) => n[2] >= 0 && picked[n[2]] === 1)
		? undefined
		: `Nothing is inside ${one ? "it" : "them"}`;
}

/**
 * The rows to open for `items` to be drawn in DataModel's tree: all those
 * above them. `whole` are the ones to list every child of, past the first
 * `limit` a big folder opens with: with a limit, only where the way to a row
 * is past them; without one, each.
 */
export function rowsAbove(
	nodes: Nodes,
	items: readonly number[],
	limit?: number,
): { open: Set<number>; whole: Set<number> } {
	const open = new Set<number>();
	const whole = new Set<number>();
	for (const index of items)
		for (let at = index, up = nodes[at][2]; up !== -1; at = up, up = nodes[at][2]) {
			const known = open.has(up);
			open.add(up);
			if (limit === undefined) {
				if (known) break;
				whole.add(up);
				continue;
			}
			let before = 0;
			for (let i = up + 1; i < at && before < limit; i++) if (nodes[i][2] === up) before++;
			if (before >= limit) whole.add(up);
		}
	return { open, whole };
}
