/**
 * The 3D view's menu for what is picked: opened by a touch held still and
 * let go, or a right-click with no drag. Its entries are DataModel's
 * (`instanceMenu.ts`); what decides what it is for is here, apart from the
 * controller, so it is tested without a page.
 *
 * The press picks what is under it first, as a click would, unless that is
 * picked already, or is in something that is: then what is picked stays
 * picked, as a right-click on a picked row in DataModel keeps the others.
 */

/** The menu open over the view. */
export interface ViewMenu {
	/** Where it opens, in the page's CSS pixels: the finger, or the pointer. */
	x: number;
	y: number;
	/** The place's version its numbers are of. */
	stamp: string;
	/** What it is for: what is picked, the last picked last. */
	items: readonly number[];
	/** What a screen reader calls it: the one picked, or how many are. */
	label: string;
	/**
	 * What Alt and a click would pick at the press instead, where that is not
	 * what is picked: the part, or one Model further in. A long press picked
	 * that before the menu; it is an entry now where the press kept a pick.
	 */
	inner: { index: number; name: string } | null;
	/** Opened by a finger or a pen, rather than the mouse. */
	touch: boolean;
}

/** An outline's nodes: a class, a name, the parent's index and flags. */
type Nodes = readonly (readonly [number, string, number, number])[];

/** Whether `part` is picked, or inside something picked. */
export function coveredBy(nodes: Nodes, selection: readonly number[], part: number): boolean {
	if (selection.length === 0) return false;
	const picked = new Set(selection);
	for (let at = part; at >= 0 && at < nodes.length; at = nodes[at][2])
		if (picked.has(at)) return true;
	return false;
}

/**
 * What a press that opens the menu leaves picked. `part` is the part under
 * it, -1 for none; `target` what a click there picks; `adding` whether it
 * adds to what is picked (Box, for a finger). Null to leave it as it is.
 */
export function menuPick(
	nodes: Nodes,
	selection: readonly number[],
	part: number,
	target: number,
	adding: boolean,
): number[] | null {
	if (part < 0) return adding ? null : [];
	if (coveredBy(nodes, selection, part)) return null;
	if (!adding) return [target];
	return selection.includes(target) ? null : [...selection, target];
}

/**
 * The menu for what is picked, after a press on `part`: null with nothing
 * picked, which has no menu. `inner` is what Alt and a click would pick at
 * the press, offered where it is not already all that is picked.
 */
export function viewMenuFor(
	nodes: Nodes,
	selection: readonly number[],
	at: { x: number; y: number; stamp: string | undefined; touch: boolean },
	inner: number,
): ViewMenu | null {
	if (selection.length === 0 || !at.stamp) return null;
	const alone = selection.length === 1 && selection[0] === inner;
	return {
		x: at.x,
		y: at.y,
		stamp: at.stamp,
		items: [...selection],
		label:
			selection.length === 1
				? (nodes[selection[0]]?.[1] ?? "Picked")
				: `${selection.length} instances`,
		inner: alone || !nodes[inner] ? null : { index: inner, name: nodes[inner][1] },
		touch: at.touch,
	};
}

/**
 * Lets the click a finger's release sends after it go by, for `ms`: the menu
 * opens under the finger, and that click is not a choice from it.
 */
export function swallowNextClick(ms = 500): void {
	if (typeof addEventListener !== "function") return;
	const until = performance.now() + ms;
	const eat = (e: Event) => {
		removeEventListener("click", eat, true);
		if (performance.now() > until) return;
		e.preventDefault();
		e.stopPropagation();
	};
	addEventListener("click", eat, true);
	setTimeout(() => removeEventListener("click", eat, true), ms);
}
