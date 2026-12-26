/**
 * What can be held or pressed, as Show Keys says it, and which of it is worth
 * saying now.
 *
 * Each surface (the graph, the 3D view, a node map, DataModel, code) answers
 * with its own gestures, made by asking the functions its handlers ask: see
 * `graphGestures.ts` and the place editor's `viewGestures.ts`. This file knows
 * no surface; it picks from what it is given.
 */

import type { Key } from "../actions/action.js";
import { readKey } from "../actions/keys.js";
import { type HeldMove, heldMove } from "../heldView.js";
import { type WhichKey, whichKey } from "../whichKey.js";

export type Mod = "ctrl" | "meta" | "alt" | "shift";

/** The order modifiers are written in. */
export const MODS: readonly Mod[] = ["ctrl", "meta", "alt", "shift"];

export type Hand = "mouse" | "pen" | "touch";

/** What the pointer does in a gesture. The right button is a pen's side button. */
export type Act = "drag" | "rightDrag" | "middleDrag" | "click" | "rightClick" | "scroll" | "letGo";

/**
 * One cap: a key by what it types, or with `code` by its place on the
 * keyboard, whose letter depends on the layout; or something the pointer
 * does, `on` what where it matters.
 */
export type Cap = { key: string; code?: string } | { act: Act; on?: string };

export interface Gesture {
	/** What has to be held for it, besides `caps`. */
	mods: readonly Mod[];
	/** What is then pressed or done. Several keys are each one of a set, as W A S D. */
	caps: readonly Cap[];
	/** What it does, in a few words. */
	say: string;
	/** Said only while something is held, or as it is pressed: not at rest. */
	quiet?: boolean;
	/** Known, or seldom wanted: named as it is pressed, and not otherwise. */
	rare?: boolean;
	/** Its handler cancels the key's default as it acts, so a press it did nothing with is not said. */
	taken?: boolean;
}

/** What is held, as the pickers read it. */
export interface Holding {
	mods: readonly Mod[];
	/** Keys down that are not modifiers, by `KeyboardEvent.code`. */
	codes: readonly string[];
	/** The same keys by what each typed, letters in capitals. */
	typed: readonly string[];
	/** The pointer's pressed buttons, as `PointerEvent.buttons`. */
	buttons: number;
}

/** What a surface is asked with. */
export interface Ask {
	hand: Hand;
	mac: boolean;
	holding: Holding;
	/** The kinds of what is being dragged in from a panel, or null. */
	dropping: readonly string[] | null;
	/** Text is being typed, or was last: keys go to it. */
	typing: boolean;
}

export const isKey = (cap: Cap): cap is { key: string; code?: string } => "key" in cap;

/** The modifier the shortcuts are written with: Ctrl, or Cmd on a Mac. */
export const commandMod = (mac: boolean): Mod => (mac ? "meta" : "ctrl");

/** The event flags a set of modifiers gives. */
export function flagsOf(mods: readonly Mod[]): {
	shiftKey: boolean;
	ctrlKey: boolean;
	altKey: boolean;
	metaKey: boolean;
} {
	return {
		shiftKey: mods.includes("shift"),
		ctrlKey: mods.includes("ctrl"),
		altKey: mods.includes("alt"),
		metaKey: mods.includes("meta"),
	};
}

/** A key of the list (`actions/`), as it is held and pressed. */
export function pressOf(
	written: Key,
	mac: boolean,
): { mods: readonly Mod[]; cap: { key: string; code?: string } } {
	const { held, key, code } = readKey(written);
	const mods = held.map((one): Mod => (one === "ctrl" ? commandMod(mac) : one));
	return { mods, cap: { key: key.length === 1 ? key.toUpperCase() : key, ...(code && { code }) } };
}

const BUTTON: Partial<Record<Act, number>> = { drag: 1, rightDrag: 2, middleDrag: 4 };

/** A key pressed, as a cap's `key` is written. */
export const typedAs = (e: WhichKey): string => {
	const key = whichKey(e);
	return key.length === 1 ? key.toUpperCase() : key;
};

/** Whether a cap is down now. */
export function capDown(cap: Cap, holding: Holding): boolean {
	if (!isKey(cap)) return ((BUTTON[cap.act] ?? 0) & holding.buttons) !== 0;
	return cap.code ? holding.codes.includes(cap.code) : holding.typed.includes(cap.key);
}

/**
 * Whether a gesture's own cap is down, with exactly its modifiers: a plain
 * drag is not the drag that Shift would have made it.
 */
export function under(g: Gesture, cap: Cap, holding: Holding): boolean {
	if (!capDown(cap, holding)) return false;
	return (
		isKey(cap) ||
		(g.mods.length === holding.mods.length && g.mods.every((m) => holding.mods.includes(m)))
	);
}

/** What to say: the keys held, and what they do now. */
export interface Said {
	/** Held modifiers, said once before the rest. */
	lead: readonly Mod[];
	/** Their caps are what is left to press: held modifiers are not repeated. */
	hints: readonly Gesture[];
}

/**
 * The gestures worth saying: at rest, the surface's own order. With modifiers
 * held, what they do, then what adding one more does. With only keys or a
 * second button held, what those do first. Each thing it does is said once, by
 * the shortest way there.
 */
export function pick(gestures: readonly Gesture[], holding: Holding, most: number): Said {
	const { mods } = holding;
	const fits = gestures.filter((g) => mods.every((m) => g.mods.includes(m)));
	const extra = (g: Gesture) => g.mods.length - mods.length;
	// The main button is down in every drag, and says nothing of which gesture is wanted.
	const second = { ...holding, buttons: holding.buttons & ~1 };
	const down = (g: Gesture) => g.caps.some((cap) => under(g, cap, second));
	const resting = mods.length === 0;
	const some = fits.filter((g) => {
		if (g.rare) return false;
		return down(g) || !g.quiet || (!resting && extra(g) === 0);
	});
	const ranked = some
		.map((g, at) => ({ g, at }))
		.sort(
			(a, b) =>
				(resting ? Number(down(b.g)) - Number(down(a.g)) : extra(a.g) - extra(b.g)) || a.at - b.at,
		);
	const hints: Gesture[] = [];
	const said = new Set<string>();
	for (const { g } of ranked) {
		if (hints.length === most) break;
		if (said.has(g.say)) continue;
		said.add(g.say);
		hints.push({ ...g, mods: g.mods.filter((m) => !mods.includes(m)) });
	}
	return { lead: MODS.filter((m) => mods.includes(m)), hints };
}

/** The gesture a key press is, with exactly these modifiers; undefined for one the surface has no name for. */
export function gestureOfKey(
	gestures: readonly Gesture[],
	press: { key: string; code: string },
	mods: readonly Mod[],
): Gesture | undefined {
	const key = typedAs(press);
	return gestures.find(
		(g) =>
			g.mods.length === mods.length &&
			g.mods.every((m) => mods.includes(m)) &&
			g.caps.some((cap) => isKey(cap) && (cap.code ? cap.code === press.code : cap.key === key)),
	);
}

/** Every set of modifiers worth asking a surface about, the fewest first. */
export function modSets(mac: boolean): readonly (readonly Mod[])[] {
	const cmd = commandMod(mac);
	return [[], ["shift"], [cmd], ["alt"], ["alt", "shift"], [cmd, "alt"], [cmd, "shift"]];
}

/**
 * What a drag does with Space held (`heldView.ts`), by `does`' names for it: a
 * way to every move of a view for a pen or a mouse with no wheel. Not for a
 * finger. A pen has them said first.
 */
export function heldGestures(
	{ mac, hand }: Pick<Ask, "mac" | "hand">,
	does: Readonly<Record<HeldMove, string>>,
): Gesture[] {
	if (hand === "touch") return [];
	const caps = [{ key: " ", code: "Space" }, { act: "drag" as const }];
	return byMods(mac, caps, (flags) => does[heldMove(flags)]).map((g) =>
		hand === "pen" && g.mods[0] !== "alt" ? g : { ...g, quiet: true },
	);
}

/**
 * What a pointer gesture does with each set of modifiers, kept only where the
 * set does something fewer of them do not: Shift and a right-drag pans, but
 * Alt and one looks round as it does alone.
 */
export function byMods(
	mac: boolean,
	caps: readonly Cap[],
	does: (flags: ReturnType<typeof flagsOf>, mods: readonly Mod[]) => string | null,
): Gesture[] {
	const known: { mods: readonly Mod[]; say: string | null }[] = [];
	const out: Gesture[] = [];
	for (const mods of modSets(mac)) {
		const say = does(flagsOf(mods), mods);
		const same = known.some((k) => k.say === say && k.mods.every((m) => mods.includes(m)));
		known.push({ mods, say });
		if (say !== null && !same) out.push({ mods, caps, say });
	}
	return out;
}
