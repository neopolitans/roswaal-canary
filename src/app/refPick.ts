/**
 * Picking a reference's instance in the place: Properties' "Pick in the
 * place" starts it, and the next tap or click on an instance in the 3D view
 * or in DataModel is offered to it (`offerRefPick`) rather than picking that
 * instance. One that fits is set and the pick ends; one that does not is
 * refused with a note, and the pick goes on until it is cancelled.
 */

import { useSyncExternalStore } from "react";

import type { PlaceOutline } from "../core/rbx/browse.js";
import type { PropertyEdit } from "../core/rbx/edit.js";
import { isSubclassOf } from "../core/roblox.js";

export interface RefPick {
	/** The property being set, for the banner: "Adornee". */
	what: string;
	/** The instance that holds it, by name. */
	owner: string;
	/** What it takes, for the banner and a refusal: "a PVInstance". */
	wants: string;
	/** Whether the instance at an outline index may be picked. */
	accepts: (index: number) => boolean;
	/** Sets it to the instance at an outline index. */
	choose: (index: number) => void;
	/** Why the last instance offered was not taken, until the next. */
	refused?: string;
}

let current: RefPick | null = null;
const listeners = new Set<() => void>();
const tell = () => {
	for (const listener of listeners) listener();
};

/** Starts a pick, in place of any other. */
export function startRefPick(pick: RefPick): void {
	current = { ...pick };
	tell();
}

/** Ends the pick: the one going on, or only one that sets through `choose`. */
export function cancelRefPick(choose?: RefPick["choose"]): void {
	if (current === null || (choose && choose !== current.choose)) return;
	current = null;
	tell();
}

/** The pick going on, or null. */
export function refPicking(): RefPick | null {
	return current;
}

/**
 * Instances tapped or clicked, as outline indices, best first: a click in the
 * 3D view offers what it would pick, then the part under it, then that part's
 * ancestors. The first the pick accepts is set and the pick ends. Answers
 * whether a pick was going on, so the click picks nothing else.
 */
export function offerRefPick(candidates: readonly number[]): boolean {
	const pick = current;
	if (!pick) return false;
	const found = candidates.find((index) => index >= 0 && pick.accepts(index));
	if (found === undefined) {
		current = {
			...pick,
			refused:
				candidates.length === 0
					? "Nothing there: pick an instance"
					: `Not ${pick.wants}: pick another`,
		};
		tell();
		return true;
	}
	current = null;
	tell();
	pick.choose(found);
	return true;
}

const subscribe = (listener: () => void) => {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
};

/** The pick going on, for a component: drawn again as it starts, is refused or ends. */
export function useRefPick(): RefPick | null {
	return useSyncExternalStore(subscribe, refPicking, refPicking);
}

/**
 * Which instances a reference may point at, by outline index: those of the
 * class it takes, and for one that must point inside what holds it
 * (`refWithin`, a Model's PrimaryPart), only those inside `owner`.
 */
export function refAccepts(
	outline: Pick<PlaceOutline, "classes" | "nodes" | "model">,
	edit: Pick<PropertyEdit, "refClass" | "refWithin">,
	owner?: number,
): (index: number) => boolean {
	return (index) => {
		const node = outline.nodes[index];
		// A model file's own row is not an instance in it: see `placeFile.ts`.
		if (outline.model && index === 0) return false;
		if (!node || !isSubclassOf(outline.classes[node[0]], edit.refClass)) return false;
		if (!edit.refWithin || owner === undefined) return true;
		for (let at = index; at >= 0; at = outline.nodes[at]?.[2] ?? -1) if (at === owner) return true;
		return false;
	};
}

/** "a PVInstance", "an Instance": what a reference takes, for a sentence. */
export function aClass(name: string | undefined): string {
	if (!name) return "an instance";
	return `${/^[AEIOU]/.test(name) ? "an" : "a"} ${name}`;
}
