/**
 * The code editor's keys, said only while Ctrl or Alt is held: typing is what
 * it is for, and Shift there is a capital letter. CodeMirror's own names for
 * them are kept beside each, so a test can find every one in the key maps the
 * editor is built from (`luauExtensions.ts`).
 */

import { type Ask, commandMod, type Gesture, type Mod } from "./gestures.js";

/** As CodeMirror writes a key, and what it does. */
export const CODE_KEYS: readonly { key: string; say: string }[] = [
	{ key: "Mod-/", say: "Comment the line" },
	{ key: "Ctrl-Space", say: "Suggest" },
	{ key: "Mod-z", say: "Undo" },
	{ key: "Mod-]", say: "Indent" },
	{ key: "Mod-[", say: "Outdent" },
	{ key: "Alt-ArrowUp", say: "Move the line up" },
	{ key: "Alt-ArrowDown", say: "Move the line down" },
	{ key: "Shift-Alt-ArrowDown", say: "Copy the line down" },
	{ key: "Shift-Mod-k", say: "Delete the line" },
];

export function codeGestures(ask: Ask): Gesture[] {
	const { mods } = ask.holding;
	if (!mods.some((m) => m !== "shift")) return [];
	const out: Gesture[] = [];
	for (const k of CODE_KEYS) {
		const parts = k.key.split("-");
		const key = parts.pop() ?? "";
		const named: Mod[] = parts.map((p) =>
			p === "Mod" ? commandMod(ask.mac) : (p.toLowerCase() as "ctrl" | "alt" | "shift"),
		);
		const typed = key.length === 1 ? key.toUpperCase() : key === "Space" ? " " : key;
		out.push({ mods: named, caps: [{ key: typed }], say: k.say, taken: true, quiet: true });
	}
	return out;
}
