/** The colours lines were sculpted in last, each as its stops, kept in this browser: the newest first. */

import { useSyncExternalStore } from "react";
import type { ColourStop } from "../../../../core/flow/recipe.js";

const KEY = "roswaal.shapes.colours";
const MOST = 8;

/** A stored list of them: those that are colours. */
export function readDyes(from: unknown): readonly (readonly ColourStop[])[] {
	if (!Array.isArray(from)) return [];
	const isStop = (one: unknown): one is ColourStop => {
		const { t, c } = (one ?? {}) as Partial<Record<keyof ColourStop, unknown>>;
		return typeof t === "number" && t >= 0 && t <= 1 && /^#[0-9a-f]{6}$/i.test(String(c));
	};
	return from
		.filter((one) => Array.isArray(one) && one.length >= 2 && one.every(isStop))
		.slice(0, MOST);
}

/** `stops` at the front of `all`, and nowhere else in it. */
export function dyeAdded(
	all: readonly (readonly ColourStop[])[],
	stops: readonly ColourStop[],
): readonly (readonly ColourStop[])[] {
	const same = JSON.stringify(stops);
	return [stops, ...all.filter((one) => JSON.stringify(one) !== same)].slice(0, MOST);
}

let now: readonly (readonly ColourStop[])[] | null = null;
const listeners = new Set<() => void>();
const read = () => {
	if (now) return now;
	try {
		now = readDyes(JSON.parse(localStorage.getItem(KEY) ?? "null"));
	} catch {
		now = [];
	}
	return now;
};

export function keepDye(stops: readonly ColourStop[]): void {
	const was = read();
	if (JSON.stringify(was[0]) === JSON.stringify(stops)) return;
	now = dyeAdded(was, stops);
	try {
		localStorage.setItem(KEY, JSON.stringify(now));
	} catch {
		// Storage that refuses: it lasts as long as the page.
	}
	for (const heard of listeners) heard();
}

const subscribe = (heard: () => void) => {
	listeners.add(heard);
	return () => listeners.delete(heard);
};
export const useLastDyes = () => useSyncExternalStore(subscribe, read, read);
