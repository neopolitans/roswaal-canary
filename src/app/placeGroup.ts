/**
 * Group, Group as Folder and Ungroup, from DataModel's row menu, the 3D
 * view's or the keys: the change each sends, which is one for however many
 * are picked, and what is picked once it is made and once it is undone.
 *
 * What may be grouped is the host's to say (`instanceArrange.ts`): all of it,
 * or none. The menus ask here only whether Ungroup has anything to do.
 */

import type { PlaceArranged, PlaceInstanceChange } from "./api.js";
import type { InstanceStep } from "./placeHistory.js";

export type GroupAction = "group" | "groupFolder" | "ungroup";

type GroupChange = Extract<PlaceInstanceChange, { kind: "group" | "ungroup" }>;

/** The change `action` makes to `items`, what is picked. */
export function groupChange(action: GroupAction, items: readonly number[]): GroupChange {
	const all = { index: items[0], items: [...items] };
	return action === "ungroup"
		? { kind: "ungroup", ...all }
		: { kind: "group", ...all, className: action === "group" ? "Model" : "Folder" };
}

/** What the notice an undo shows calls it. */
export function groupLabel(change: GroupChange, names: readonly string[]): string {
	const what = names.length === 1 ? names[0] : `${names.length} instances`;
	if (change.kind === "ungroup") return `Ungroup ${what}`;
	return change.className === "Folder" ? `Group ${what} as Folder` : `Group ${what}`;
}

/** What is picked once it is made: the new group, or what came out of the old. */
export function pickedAfter(answer: Partial<PlaceArranged>): number[] {
	return answer.made?.length ? answer.made : (answer.moved?.to ?? []);
}

/** The step that undoes it: `items` were picked before it, and are again. */
export function groupStep(
	undo: PlaceInstanceChange | undefined,
	items: readonly number[],
	answer: Partial<PlaceArranged>,
	label: string,
): InstanceStep | null {
	if (!undo) return null;
	return {
		kind: "instance",
		change: undo,
		label,
		picks: { to: [...items], from: pickedAfter(answer) },
	};
}

/** Whether Ungroup is offered for `items`: each is a Model or a Folder, and none a Roswaal object. */
export function ungroups(
	outline: {
		classes: readonly string[];
		nodes: readonly (readonly [number, string, number, number])[];
		roswaal?: Readonly<Record<number, string>>;
	},
	items: readonly number[],
): boolean {
	const { classes, nodes, roswaal } = outline;
	return (
		items.length > 0 &&
		items.every((i) => {
			const className = nodes[i] && classes[nodes[i][0]];
			return (className === "Model" || className === "Folder") && roswaal?.[i] === undefined;
		})
	);
}

/** Where a key was pressed, for whether it groups: as `DeleteWhere`. */
export interface GroupWhere {
	/** The place has the keys (`placeHasKeys`), with its page showing. */
	keys: boolean;
	/** In a field that takes typing: see `isTextEntry`. */
	typing: boolean;
	/** A dialog is open over the page. */
	dialog: boolean;
	/** Something is picked. */
	picked: boolean;
}

/**
 * The action a key press asks for: Studio's own keys, Ctrl+G, Ctrl+Alt+G for
 * a Folder, Ctrl+U and Ctrl+D, or Cmd on a Mac. By the key's place on the
 * keyboard for the Folder's, as Alt has a Mac type another letter. A browser
 * gives Ctrl+G, Ctrl+U and Ctrl+D to a page that takes them.
 */
export function pickedKey(
	e: Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey">,
	where: GroupWhere,
): GroupAction | "duplicate" | null {
	if (!(e.ctrlKey || e.metaKey) || e.shiftKey) return null;
	if (!where.keys || !where.picked || where.typing || where.dialog) return null;
	if (e.altKey) return e.code === "KeyG" ? "groupFolder" : null;
	const key = e.key.toLowerCase();
	return key === "g" ? "group" : key === "u" ? "ungroup" : key === "d" ? "duplicate" : null;
}
