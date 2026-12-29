/**
 * The projects somebody pinned, in the order they did: those stand first in
 * every list of one's own. Kept on this device beside the lists, and never in
 * a project, for it is one's own order and nothing to whoever is given it.
 */

import { useSyncExternalStore } from "react";

export const PINS_KEY = "roswaal.pinnedProjects";
/** What a pin is kept as: a project the browser keeps, a folder it remembers, or a path. */
export const keptPin = (id: string): string => `kept:${id}`;
export const folderPin = (id: string): string => `folder:${id}`;

const NONE: readonly string[] = [];
let held: { text: string | null; pins: readonly string[] } = { text: null, pins: NONE };

export function pinnedProjects(): readonly string[] {
	let text: string | null = null;
	try {
		text = localStorage.getItem(PINS_KEY);
	} catch {
		// Storage that refuses: nothing is pinned.
	}
	if (held.text === text) return held.pins;
	let pins: readonly string[] = NONE;
	try {
		const parsed: unknown = JSON.parse(text ?? "[]");
		if (Array.isArray(parsed))
			pins = [...new Set(parsed.filter((one): one is string => typeof one === "string"))];
	} catch {
		// Not a list of ours: nothing is pinned, until something is.
	}
	held = { text, pins };
	return pins;
}

const listeners = new Set<() => void>();

function keepPins(pins: readonly string[]): void {
	try {
		localStorage.setItem(PINS_KEY, JSON.stringify(pins));
	} catch {
		return;
	}
	for (const listener of listeners) listener();
}

/** Pins a project after those pinned already, or lets go of it. */
export function pinProject(key: string, on: boolean): void {
	const others = pinnedProjects().filter((one) => one !== key);
	if (!on && others.length === pinnedProjects().length) return;
	keepPins(on ? [...others, key] : others);
}

/** A pinned project found again in another folder keeps its place among the pinned. */
export function movePin(from: string, to: string): void {
	const pins = pinnedProjects();
	if (pins.includes(from)) keepPins([...new Set(pins.map((one) => (one === from ? to : one)))]);
}

function heard(listener: () => void): () => void {
	const elsewhere = (e: StorageEvent) => {
		if (e.key === null || e.key === PINS_KEY) listener();
	};
	listeners.add(listener);
	addEventListener("storage", elsewhere);
	return () => {
		listeners.delete(listener);
		removeEventListener("storage", elsewhere);
	};
}
export const usePinned = (): readonly string[] =>
	useSyncExternalStore(heard, pinnedProjects, pinnedProjects);

/** `items` with those pinned first, in the order they were pinned, and the others as they stood. */
export function pinnedFirst<T>(
	items: readonly T[],
	pins: readonly string[],
	keyOf: (item: T) => string | null,
): T[] {
	const at = (item: T) => {
		const key = keyOf(item);
		const place = key === null ? -1 : pins.indexOf(key);
		return place < 0 ? pins.length : place;
	};
	return items
		.map((item, i) => ({ item, i, place: at(item) }))
		.sort((a, b) => a.place - b.place || a.i - b.i)
		.map(({ item }) => item);
}
