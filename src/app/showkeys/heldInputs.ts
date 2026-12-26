/**
 * What is held: modifiers, keys, the pointer's buttons and the wheel, from
 * whatever sends them. A keyboard, a tablet's express keys and a pen's side
 * button all arrive here as the same events.
 *
 * Never stuck: every event says which modifiers and buttons are down, so one
 * whose release was lost (Alt+Tab, a system menu) is put right by the next
 * move of the pen; and losing the window lets go of everything. Nothing here
 * touches the page; `ShowKeys.tsx` listens and asks.
 */

import { type Hand, type Holding, type Mod, typedAs } from "./gestures.js";

type Flags = { shiftKey: boolean; ctrlKey: boolean; altKey: boolean; metaKey: boolean };

export interface KeyLike extends Flags {
	key: string;
	code: string;
	/** AltGr is Ctrl and Alt to Windows, and neither to the person typing @. */
	getModifierState?: (key: string) => boolean;
}

export interface PointerLike extends Flags {
	pointerType: string;
	buttons: number;
}

const MODIFIER_KEYS = new Set([
	"Shift",
	"Control",
	"Alt",
	"Meta",
	"AltGraph",
	"OS",
	"CapsLock",
	"Fn",
]);

export const isModifierKey = (key: string): boolean => MODIFIER_KEYS.has(key);

export class HeldInputs {
	private mods: readonly Mod[] = [];
	/** Keys down, by code, with what each typed. */
	private readonly codes = new Map<string, string>();
	private buttons = 0;
	/**
	 * The modifiers came with a pointer's event and not their own keys', as over
	 * a window without the focus, where no release will be heard; and when they
	 * were last said to be down.
	 */
	unkeyed = false;
	saidAt = 0;
	/** What the pointer last was. */
	hand: Hand = "mouse";
	/** A key has been pressed here: there is a keyboard, or something that sends one's keys. */
	keyboard = false;

	/** What is down now. */
	get holding(): Holding {
		return {
			mods: this.mods,
			codes: [...this.codes.keys()],
			typed: [...this.codes.values()],
			buttons: this.buttons,
		};
	}

	/** Whether anything besides the pointer's main button is down. */
	get any(): boolean {
		return this.mods.length > 0 || this.codes.size > 0 || (this.buttons & ~1) !== 0;
	}

	/** Each answers whether what is held changed. */
	keyDown(e: KeyLike): boolean {
		this.keyboard = true;
		const changed = this.flags(e, altGr(e));
		this.unkeyed = false;
		// With Cmd down a Mac never sends the other key's release: said as pressed, never held.
		if (isModifierKey(e.key) || e.metaKey || this.codes.has(e.code)) return changed;
		this.codes.set(e.code, typedAs(e.key));
		return true;
	}

	keyUp(e: KeyLike): boolean {
		const had = this.codes.delete(e.code);
		// Released with Cmd, whatever went down before it.
		if (e.key === "Meta" && this.codes.size > 0) {
			this.codes.clear();
			this.flags(e, altGr(e));
			return true;
		}
		return this.flags(e, altGr(e)) || had;
	}

	pointer(e: PointerLike): boolean {
		const hand: Hand =
			e.pointerType === "pen" || e.pointerType === "touch" ? e.pointerType : "mouse";
		const buttons = e.buttons;
		const same = hand === this.hand && buttons === this.buttons;
		this.hand = hand;
		this.buttons = buttons;
		return this.flags(e) || !same;
	}

	/** A pen or a finger gone from the screen holds nothing down. */
	pointerGone(): boolean {
		const had = this.buttons !== 0;
		this.buttons = 0;
		return had;
	}

	/** Any other event that says what is held: a scroll, something dragged in. */
	flags(e: Flags, altGraph = false): boolean {
		const mods: Mod[] = [];
		if (e.ctrlKey && !altGraph) mods.push("ctrl");
		if (e.metaKey) mods.push("meta");
		if (e.altKey && !altGraph) mods.push("alt");
		if (e.shiftKey) mods.push("shift");
		this.saidAt = Date.now();
		if (mods.length === this.mods.length && mods.every((m, i) => m === this.mods[i])) return false;
		this.mods = mods;
		this.unkeyed = mods.length > 0;
		return true;
	}

	/** Nothing has said for a while that they are down, and nothing would say they are not. */
	forget(): void {
		this.mods = [];
		this.unkeyed = false;
	}

	/** The window lost the keys, or something took them: nothing is known to be down. */
	letGo(): boolean {
		const had = this.any || this.buttons !== 0;
		this.mods = [];
		this.codes.clear();
		this.buttons = 0;
		return had;
	}
}

const altGr = (e: KeyLike): boolean =>
	e.key === "AltGraph" || (e.getModifierState?.("AltGraph") ?? false);
