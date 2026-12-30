/**
 * What opens the search for an action: its keys, or an entry of a menu.
 *
 * Shift and Space are also held to move a view (`heldView.ts`). Let go of with
 * the view not moved and nothing else pressed, they open the search instead.
 */

import { useSyncExternalStore } from "react";
import { isKeyed, isSpace, TYPED, viewMoves } from "../heldView.js";
import type { KeyPress } from "../keys.js";
import { asks, keysOf } from "./keys.js";
import { APP } from "./more.js";

let open = false;
/** What the search was opened from, which it leads back to. */
export interface CameFrom {
	name: string;
	go: () => void;
}
let from: CameFrom | null = null;
export const cameFrom = (): CameFrom | null => from;
const heard = new Set<() => void>();
export function setFinding(to: boolean, by: CameFrom | null = null): void {
	if (to === open) return;
	open = to;
	from = to ? by : null;
	for (const one of heard) one();
}
const subscribe = (on: () => void) => {
	heard.add(on);
	return () => heard.delete(on);
};
const isOpen = () => open;
export const useFinding = (): boolean => useSyncExternalStore(subscribe, isOpen, () => false);

type Press = KeyPress & Pick<KeyboardEvent, "code" | "repeat">;

/** Keys with Space in them, from their press to their letting go: no page needed. */
export class SpaceTap {
	private since: number | null = null;

	/** `moves`: how often a view has been moved so far. */
	constructor(private readonly moves: () => number) {}

	/** Space goes down, with what the search is on. */
	begin(): void {
		this.since = this.moves();
	}

	/** Something else is pressed, or the page is left: it was for that. */
	spoil(): void {
		this.since = null;
	}

	/** Space is let go; answers whether that opens the search. */
	end(): boolean {
		const was = this.since;
		this.since = null;
		return was !== null && was === this.moves();
	}
}

const ASKING = '[role$="dialog"], [role="menu"], dialog[open]';
const isMod = (key: string) => ["Shift", "Control", "Alt", "Meta"].includes(key);

/** Hears the search's keys, until the returned function. */
export function listenFind(): () => void {
	const tap = new SpaceTap(viewMoves);
	const down = (e: KeyboardEvent) => {
		const press = e as Press;
		if (!asks(press, APP.find)) {
			if (!isMod(e.key) && !e.repeat) tap.spoil();
			return;
		}
		if (open) {
			// Typed in the search itself, Shift and Space are a space.
			if (isSpace(e)) return;
			e.preventDefault();
			return setFinding(false);
		}
		const target = e.target instanceof Element ? e.target : null;
		if (document.querySelector(ASKING)) return;
		if (!isSpace(e)) {
			// A letter by itself is only that in a field; F1 is no letter.
			if (target?.closest(TYPED) && !/^F\d+$/.test(e.key) && !e.ctrlKey && !e.metaKey) return;
			e.preventDefault();
			e.stopImmediatePropagation();
			return setFinding(true);
		}
		if (target?.closest(TYPED) || isKeyed(target)) return;
		// Not the page's to scroll by. The view hears it too, and may be moved with it.
		e.preventDefault();
		if (!e.repeat) tap.begin();
	};
	const up = (e: KeyboardEvent) => {
		if (!isSpace(e) || !tap.end()) return;
		e.preventDefault();
		if (!document.querySelector(ASKING)) setFinding(true);
	};
	const spoil = () => tap.spoil();
	window.addEventListener("keydown", down, true);
	window.addEventListener("keyup", up, true);
	for (const type of ["pointerdown", "wheel", "blur"]) window.addEventListener(type, spoil, true);
	return () => {
		window.removeEventListener("keydown", down, true);
		window.removeEventListener("keyup", up, true);
		for (const type of ["pointerdown", "wheel", "blur"])
			window.removeEventListener(type, spoil, true);
	};
}

/** The key that opens it, for a hint. */
export const findKey = (): string | undefined => keysOf(APP.find)[0];
