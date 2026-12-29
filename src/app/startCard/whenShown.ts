/**
 * When Getting Started is shown, and what it asks the editor for. It comes
 * once to somebody new, after the notice of the terms, and again from the
 * mark's menu whenever that is asked for.
 */

import { usedBefore } from "../layoutSeen.js";

const KEY = "roswaal.notice.startCard";
type Store = Pick<Storage, "getItem" | "setItem">;

/** Before this visit keeps anything: whoever has used Roswaal already is not greeted as new. */
export function settleStartCard(storage: Store | undefined): void {
	try {
		if (!storage || storage.getItem(KEY) !== null) return;
		storage.setItem(KEY, usedBefore(storage) ? "known" : "due");
	} catch {
		// Storage that refuses: nothing is known of them, and the menu has it.
	}
}
export function startCardDue(storage: Store | undefined): boolean {
	try {
		return storage?.getItem(KEY) === "due";
	} catch {
		return false;
	}
}
export function rememberStartCard(storage: Store | undefined): void {
	try {
		storage?.setItem(KEY, "shown");
	} catch {
		// As above.
	}
}

let open = false;
const heard = new Set<() => void>();
export function setStartCard(to: boolean): void {
	if (to === open) return;
	open = to;
	for (const one of heard) one();
}
export const startCardOpen = (): boolean => open;
export const onStartCard = (on: () => void): (() => void) => {
	heard.add(on);
	return () => heard.delete(on);
};

/** What the card can have done, by whoever holds the project. */
export interface StartWays {
	newProject: () => void;
	/** The projects, to open one. */
	projects: () => void;
	settings: () => void;
}
let ways: StartWays | null = null;
export function offerStart(to: StartWays): () => void {
	ways = to;
	return () => {
		if (ways === to) ways = null;
	};
}
export const startWays = (): StartWays | null => ways;
