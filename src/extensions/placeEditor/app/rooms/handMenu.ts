/**
 * What the menu round the pointer has, by where it stands: the tools of the
 * mode over the hand, what is done to the work under it, the view at the left,
 * and all else of the mode's at the right.
 */

import { PLACE_MORE } from "../../../../app/actions/more.js";
import { PLACE, TURNS, VIEW } from "../../../../app/actions/place.js";
import { kept } from "../../../../app/drawRoom.js";
import { lettersOf } from "../../../../app/letters.js";
import type { ViewportController } from "../viewport/controller.js";
import { VIEW_MODES } from "../viewport/viewModes.js";
import type { RingMode } from "./ownRing.js";
import type { ModeParts } from "./parts.js";
import type { Tool } from "./Tool.jsx";

export interface HandMenuParts {
	modes: readonly Tool[];
	over: readonly Tool[];
	under: readonly Tool[];
	view: readonly Tool[];
	own: readonly Tool[];
}

/** Whether a tap of its key opens it. */
export const useHandMenu = kept<"on" | "off">("roswaal.hand.menu", ["on", "off"], () => "on");

export const modeTools = (controller: Pick<ViewportController, "goTo">, now: RingMode): Tool[] =>
	VIEW_MODES.map(({ id, icon, label, title }) => ({
		...{ id: `mode.${id}`, icon, label, title, on: id === now },
		run: () => id !== now && void controller.goTo(id),
	}));

const BUILD = {
	over: [VIEW.select, VIEW.move, VIEW.rotate, VIEW.scale, VIEW.pivot, VIEW.space],
	under: [PLACE.undo, PLACE.redo, PLACE.duplicate, PLACE.group, PLACE.ungroup, PLACE.delete],
	view: [VIEW.focus, VIEW.fit, VIEW.isolate, TURNS.ortho],
	own: [
		PLACE.insert,
		PLACE_MORE.tile,
		PLACE.rename,
		PLACE_MORE.box,
		PLACE_MORE.bothSides,
		PLACE.save,
	],
} as const;

/** Build's, of all that can be done there. */
export function buildMenu(all: readonly Tool[], modes: readonly Tool[]): HandMenuParts {
	const by = (some: readonly { id: string }[]) =>
		some.flatMap(({ id }) => all.find((one) => one.id === id) ?? []);
	return {
		modes,
		over: by(BUILD.over),
		under: by(BUILD.under),
		view: by(BUILD.view),
		own: by(BUILD.own),
	};
}

/** Sculpt's or Sketch's: every tool the mode has, each once. */
export function modeMenu(parts: ModeParts, modes: readonly Tool[]): HandMenuParts {
	const { brushes, colours, layers, steady } = parts;
	const opens = [brushes?.tool, colours?.tool, layers?.tool, steady].filter((one) => !!one);
	return {
		modes,
		over: [...parts.tools, ...parts.now],
		under: [...parts.steps, ...(parts.done ? [parts.done] : [])],
		view: [...parts.view, ...parts.card],
		own: [...opens, ...parts.on, ...parts.lies, ...parts.panels],
	};
}

export const nameOf = (tool: Tool): string => tool.short ?? tool.label;

/**
 * The key each entry has while the menu is open: a letter of its name, `at` a
 * place in that, and the number of a mode. What deletes has the key it always
 * has, so that no letter pressed by mistake does it.
 */
export function handKeys({ modes, over, under, view, own }: HandMenuParts): {
	keys: ReadonlyMap<string, string>;
	at: ReadonlyMap<string, number>;
} {
	const every = [...over, ...own, ...view, ...under];
	const lettered = every.filter(({ id }) => !/\bdelete$/.test(id));
	const names = lettered.map(nameOf);
	// The tools have theirs before all else, unless somebody would go without.
	const tries = [over.length, 4, 0].map((stay) => lettersOf(names, stay));
	const letters = tries.find((some) => !some.includes(-1)) ?? tries[0];
	const keys = new Map<string, string>();
	const at = new Map<string, number>();
	lettered.forEach(({ id }, i) => {
		if (letters[i] < 0) return;
		at.set(id, letters[i]);
		keys.set(id, names[i][letters[i]].toLowerCase());
	});
	for (const { id } of every) if (!lettered.some((one) => one.id === id)) keys.set(id, "del");
	modes.forEach(({ id }, i) => {
		keys.set(id, `${i + 1}`);
	});
	return { keys, at };
}
