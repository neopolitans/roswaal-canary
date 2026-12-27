/**
 * What becomes of a sketched line once something was made along it: it stays
 * as it is, it fades back under what was made, or it goes. Only how it is
 * shown: the line is there, and is whole again when what was made is undone.
 */

import type { SketchLine } from "../../../../core/sketches/sketch.js";

export const AFTER_USE = ["fades", "stays", "goes"] as const;
export type AfterUse = (typeof AFTER_USE)[number];

const KEY = "roswaal.sketches.used";
const read = (): AfterUse => {
	try {
		return AFTER_USE.find((one) => one === localStorage.getItem(KEY)) ?? "fades";
	} catch {
		return "fades";
	}
};
let now: AfterUse | null = null;
const heard = new Set<() => void>();
export const afterUse = (): AfterUse => {
	now ??= read();
	return now;
};
export function setAfterUse(to: AfterUse): void {
	if (to === afterUse()) return;
	now = to;
	try {
		localStorage.setItem(KEY, to);
	} catch {
		// Storage that refuses: it lasts as long as the page.
	}
	for (const one of [...heard]) one();
}
export function onAfterUse(hears: () => void): () => void {
	heard.add(hears);
	return () => heard.delete(hears);
}

/** How much of a used line shows as it stands back. */
export const FADED = 0.22;
const faint = new WeakMap<SketchLine, SketchLine>();
const lists = new WeakMap<
	readonly SketchLine[],
	Partial<Record<AfterUse, readonly SketchLine[]>>
>();

/** `lines` as they are shown: the same list where none of them is used, or they stay. */
export function shownUsed(lines: readonly SketchLine[], as = afterUse()): readonly SketchLine[] {
	if (as === "stays") return lines;
	let known = lists.get(lines);
	if (!known) {
		known = {};
		lists.set(lines, known);
	}
	let shown = known[as];
	if (!shown) {
		if (!lines.some(({ used }) => used)) shown = lines;
		else if (as === "goes") shown = lines.filter(({ used }) => !used);
		else
			shown = lines.map((line) => {
				if (!line.used) return line;
				let pale = faint.get(line);
				if (!pale) {
					pale = { ...line, strong: line.strong * FADED };
					faint.set(line, pale);
				}
				return pale;
			});
		known[as] = shown;
	}
	return shown;
}
