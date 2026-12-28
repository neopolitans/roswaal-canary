/**
 * What is written on each cap: Mac and Windows names, and the letter the
 * person's own keyboard has where a key is known by its place (W A S D are
 * Z Q S D on a French one).
 */

import type { Act, Hand, Mod } from "./gestures.js";

const ON_MAC: Record<Mod, string> = {
	ctrl: "⌃ Control",
	meta: "⌘",
	alt: "⌥ Option",
	shift: "⇧ Shift",
};

const ELSEWHERE: Record<Mod, string> = { ctrl: "Ctrl", meta: "Win", alt: "Alt", shift: "Shift" };

export const modName = (mod: Mod, mac: boolean): string => (mac ? ON_MAC : ELSEWHERE)[mod];

const NAMED: Readonly<Record<string, string>> = {
	Escape: "Esc",
	" ": "Space",
	ArrowUp: "↑",
	ArrowDown: "↓",
	ArrowLeft: "←",
	ArrowRight: "→",
	Backspace: "⌫",
};

/** A key's cap: what it types, or for a `code` what the layout has there. */
export function keyName(
	cap: { key: string; code?: string },
	layout: ReadonlyMap<string, string>,
): string {
	const typed = (cap.code && layout.get(cap.code)) || cap.key;
	return NAMED[typed] ?? (typed.length === 1 ? typed.toUpperCase() : typed);
}

/** The words on a pointer's cap, whose picture says which button. */
export function actName(act: Act, hand: Hand, on?: string): string {
	const tap = hand === "mouse" ? "Click" : "Tap";
	const mouse = hand === "mouse";
	const word = {
		drag: "Drag",
		rightDrag: mouse ? "Right-drag" : "Side-button drag",
		middleDrag: "Middle-drag",
		click: tap,
		rightClick: mouse ? "Right-click" : "Side button",
		scroll: "Scroll",
		letGo: "Let go",
	}[act];
	return on ? `${word} ${on}` : word;
}

/** A browser that says what each key types. Chromium's, on a secure page. */
interface LayoutKeyboard {
	getLayoutMap?: () => Promise<Iterable<[string, string]>>;
}

/**
 * The letters this keyboard has, filled in as they are known: all at once
 * where the browser says, and otherwise each as it is pressed.
 */
export class KeyLayout {
	readonly letters = new Map<string, string>();

	async ask(nav: { keyboard?: LayoutKeyboard } | undefined): Promise<boolean> {
		try {
			const map = await nav?.keyboard?.getLayoutMap?.();
			if (!map) return false;
			for (const [code, letter] of map) this.letters.set(code, letter);
			return true;
		} catch {
			// Refused, as in a frame without the permission: learnt key by key instead.
			return false;
		}
	}

	/** Only a letter typed plainly says what its key has. */
	learn(e: { key: string; code: string; ctrlKey: boolean; altKey: boolean }): void {
		if (/^Key[A-Z]$/.test(e.code) && /^\p{L}$/u.test(e.key) && !e.ctrlKey && !e.altKey)
			this.letters.set(e.code, e.key.toLowerCase());
	}
}
