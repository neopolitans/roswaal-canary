/**
 * What a button of the view is called, and what it does: said beside it by the
 * pointer that rests there, or by a finger that holds it. The one label there
 * is: the browser's own, which it would draw from `title` as well, is kept
 * back meanwhile (the author saw two on Done, 27 Dec 2026).
 */

import { useEffect } from "react";
import { hushAtHand, sayAtHand } from "./AtHand.jsx";

/** How long a hand rests on a glyph before its name is said, then before what it does is, and a finger holds one, in milliseconds. */
const RESTS = 380;
const STAYS = 1100;
const HOLDS = 450;

/** Where the labels are ours: all that stands in the view. */
const OURS =
	".vp-dock--next, .vp-col, .shapes-mode, .vp-view, .vp-flat, .vp-isolate, .vp-rail, .tiled";
const SAYS = "[data-name], [title], [data-title]";
/** What has a glyph and no word, for a finger that holds it: the bars at the sides, and a tablet's along the foot. */
const NAMED =
	":is(.vp-col, .vp-view--ball, .vp-shelf, .vp-rail) [data-name], .vp-dock--finger :is([data-name], .vp-tile)";

export interface Label {
	/** What it is called, where that is not written on it; with its key. */
	name: string;
	/** What it does. */
	does: string;
}

/**
 * The label of a button, by what it says of itself: `title` as it is written,
 * often with its key in brackets at the end, which `keys` has too.
 */
export function labelOf({
	name,
	title,
	keys,
}: {
	name: string | null;
	title: string | null;
	keys: string | null;
}): Label {
	const does = keys && title?.endsWith(` (${keys})`) ? title.slice(0, -keys.length - 3) : title;
	const same = does?.toLowerCase() === name?.toLowerCase();
	if (!name) return { name: "", does: title ?? "" };
	return { name: keys ? `${name} · ${keys}` : name, does: same ? "" : (does ?? "") };
}

/** Its panel is open, which says it all: a name over that would only be in the way. */
const isOpen = (el: Element): boolean =>
	el.getAttribute("aria-expanded") === "true" ||
	(el.hasAttribute("aria-haspopup") && el.classList.contains("on"));

const read = (el: Element): Label =>
	labelOf({
		name: el.getAttribute("data-name"),
		title: el.getAttribute("title") ?? el.getAttribute("data-title"),
		keys: el.getAttribute("aria-keyshortcuts"),
	});

/** The browser draws no label of `el`, nor of what it is in; until the returned function. */
function keepBack(el: Element): () => void {
	const all: Element[] = [];
	for (let at = el.closest("[title]"); at; at = at.parentElement?.closest("[title]") ?? null) {
		at.setAttribute("data-title", at.getAttribute("title") ?? "");
		at.removeAttribute("title");
		all.push(at);
	}
	return () => {
		for (const one of all) {
			const title = one.getAttribute("data-title");
			one.removeAttribute("data-title");
			// Written anew meanwhile, that is the one.
			if (title && !one.hasAttribute("title")) one.setAttribute("title", title);
		}
	};
}

export function useNames(): void {
	useEffect(() => {
		let on: Element | null = null;
		let back: () => void = () => undefined;
		const timers = new Set<ReturnType<typeof setTimeout>>();
		const later = (run: () => void, ms: number) => timers.add(setTimeout(run, ms));
		const stop = () => {
			for (const one of timers) clearTimeout(one);
			timers.clear();
		};
		let held = false;
		let said = "";
		const say = (el: Element, whole: boolean, ms: number) => {
			if (!el.isConnected || isOpen(el)) return;
			const { name, does } = read(el);
			const words = name || does;
			if (!words) return;
			said = words;
			sayAtHand({ words, more: whole && name ? does : undefined, by: el, ms });
		};
		const hush = () => {
			if (said) hushAtHand(said);
			said = "";
		};
		const ours = (e: PointerEvent, which: string) => {
			const el = e.target instanceof Element ? e.target.closest(which) : null;
			return el?.closest(OURS) ? el : null;
		};
		const leave = () => {
			stop();
			hush();
			back();
			back = () => undefined;
			on = null;
		};
		const over = (e: PointerEvent) => {
			if (e.pointerType === "touch") return;
			const el = ours(e, SAYS);
			if (el === on) return;
			leave();
			if (!el || e.buttons !== 0) return;
			on = el;
			back = keepBack(el);
			const { name } = read(el);
			// What does nothing now says why at once.
			const off = el.getAttribute("aria-disabled") === "true";
			if (name) later(() => say(el, off, 30_000), RESTS);
			later(() => say(el, true, 30_000), STAYS);
		};
		const down = (e: PointerEvent) => {
			stop();
			held = false;
			// Pressed, what it does is said, and not what it is called.
			hush();
			const el = ours(e, NAMED);
			// A slider held is a slider moved.
			if (e.pointerType !== "touch" || !el || el.matches("[role=slider], [data-holds]")) return;
			later(() => {
				held = true;
				const name = el.getAttribute("data-name") ?? el.getAttribute("aria-label");
				if (!name) return;
				said = name;
				sayAtHand({ words: name, ms: 1600 });
			}, HOLDS);
		};
		const click = (e: Event) => {
			if (!held) return;
			held = false;
			e.preventDefault();
			e.stopPropagation();
		};
		const heard = [
			["pointerover", over],
			["pointerdown", down],
			["pointerup", stop],
			["pointercancel", stop],
			["click", click],
		] as const;
		for (const [type, run] of heard) addEventListener(type, run as EventListener, true);
		document.documentElement.addEventListener("pointerleave", leave);
		return () => {
			leave();
			for (const [type, run] of heard) removeEventListener(type, run as EventListener, true);
			document.documentElement.removeEventListener("pointerleave", leave);
		};
	}, []);
}
