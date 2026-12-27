/**
 * Shift, Ctrl and Alt pressed and let go, and then the key: for a hand, a
 * finger or a stick that presses one key at a time. Settings › Controls › Keys turns it
 * on. Pressed again before the key, it is let go of.
 */

import type { KeyPress } from "../keys.js";
import type { Held } from "./action.js";
import { boundNow } from "./bound.js";

const MODS: Readonly<Record<string, Held>> = {
	Shift: "shift",
	Control: "ctrl",
	Meta: "ctrl",
	Alt: "alt",
};

/** Those waiting for their key, from the presses of a keyboard: no page needed. */
export class Waiting {
	private readonly held = new Set<Held>();
	/** The one that is down, with nothing else pressed since. */
	private alone: Held | null = null;

	get now(): readonly Held[] {
		return [...this.held];
	}

	/** Each answers whether what waits has changed. */
	down(key: string): boolean {
		const mod = MODS[key];
		this.alone = mod && this.alone === null ? mod : null;
		return false;
	}

	up(key: string): boolean {
		const mod = MODS[key];
		if (!mod || this.alone !== mod) return false;
		this.alone = null;
		if (!this.held.delete(mod)) this.held.add(mod);
		return true;
	}

	/** It was held for something: a drag, a click. */
	spoil(): void {
		this.alone = null;
	}

	/** The key has come, and had them. */
	clear(): boolean {
		const had = this.held.size > 0;
		this.held.clear();
		this.alone = null;
		return had;
	}
}

const waiting = new Waiting();
let said: readonly Held[] = [];
const heard = new Set<() => void>();
const tell = () => {
	said = waiting.now;
	for (const one of heard) one();
};
/** Which wait for their key now, to be shown. */
export const waitingNow = (): readonly Held[] => said;
export const onWaiting = (on: () => void) => {
	heard.add(on);
	return () => heard.delete(on);
};

/** What is held with a press: with a key down, or let go of and waiting for this one. */
export function heldNow(e: KeyPress): Record<Held, boolean> {
	return {
		ctrl: e.ctrlKey || e.metaKey || said.includes("ctrl"),
		alt: e.altKey || said.includes("alt"),
		shift: e.shiftKey || said.includes("shift"),
	};
}

const TYPED = "input, textarea, select, [contenteditable]";

/** Hears them, where it is on. */
export function watchWaiting(): void {
	const clear = () => waiting.clear() && tell();
	window.addEventListener(
		"keydown",
		(e) => {
			if (!boundNow().oneAtATime) return void clear();
			if (e.target instanceof Element && e.target.closest(TYPED)) return;
			if (!e.repeat) waiting.down(e.key);
			// After everyone has heard this key with them.
			if (!MODS[e.key]) setTimeout(clear);
		},
		true,
	);
	window.addEventListener(
		"keyup",
		(e) => {
			if (boundNow().oneAtATime && waiting.up(e.key)) tell();
		},
		true,
	);
	window.addEventListener("pointerdown", () => waiting.spoil(), true);
	window.addEventListener("blur", clear);
}
