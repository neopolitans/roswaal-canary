/**
 * The ring as somebody has it: what is at each of its seven places, for each
 * mode by itself, and whether there is one. Kept in this browser. A place is
 * a direction the hand knows, so nothing moves up where a tool is not there
 * just now: another stands in for it.
 */

import { useSyncExternalStore } from "react";
import { kept } from "../../../../app/drawRoom.js";
import type { Tool } from "./Tool.jsx";

export type RingMode = "build" | "sculpt" | "sketch" | "graph" | "map";
/** The places of the first ring: the eighth is More. */
export const PLACES = 7;
export type OwnRings = Readonly<Partial<Record<RingMode, readonly string[]>>>;

/** Whether the ring opens, by its key, the pen's button or a held brush. */
export const useToolRing = kept<"on" | "off">("roswaal.hand.ring", ["on", "off"], () => "on");

const KEPT = "roswaal.hand.ringPlaces";
const MODES: readonly RingMode[] = ["build", "sculpt", "sketch", "graph", "map"];

/** What is kept, as far as it can be read. */
export function readRings(text: string | null): OwnRings {
	let from: unknown;
	try {
		from = JSON.parse(text ?? "null");
	} catch {
		return {};
	}
	if (!from || typeof from !== "object") return {};
	const out: Partial<Record<RingMode, readonly string[]>> = {};
	for (const mode of MODES) {
		const ids = (from as Record<string, unknown>)[mode];
		if (!Array.isArray(ids) || ids.length !== PLACES) continue;
		if (ids.every((id) => typeof id === "string" && id.length < 60) && new Set(ids).size === PLACES)
			out[mode] = ids;
	}
	return out;
}

let now: OwnRings | null = null;
const listeners = new Set<() => void>();
const read = (): OwnRings => {
	if (now) return now;
	try {
		now = readRings(localStorage.getItem(KEPT));
	} catch {
		// Storage that refuses: as it comes.
		now = {};
	}
	return now;
};
const subscribe = (on: () => void) => {
	listeners.add(on);
	return () => listeners.delete(on);
};
/** `ids` for `mode`; undefined, as it comes. */
export function setOwnRing(mode: RingMode, ids: readonly string[] | undefined): void {
	const { [mode]: _, ...others } = read();
	now = ids ? { ...others, [mode]: ids } : others;
	try {
		localStorage.setItem(KEPT, JSON.stringify(now));
	} catch {
		// It lasts as long as the page.
	}
	for (const heard of listeners) heard();
}
export const useOwnRing = (mode: RingMode): readonly string[] | undefined =>
	useSyncExternalStore(subscribe, read, read)[mode];

/** What stands at each place of the first ring: `own`'s, or `given`'s, and for one that is not among `all` the first of `given` that is nowhere yet. */
export function placed(
	all: readonly Tool[],
	given: readonly string[],
	own: readonly string[] = given,
): Tool[] {
	const there = new Map(all.map((one) => [one.id, one]));
	const wanted = own.map((id) => there.get(id));
	const taken = new Set(wanted.flatMap((one) => one?.id ?? []));
	const others = given.filter((id) => there.has(id) && !taken.has(id));
	return wanted.flatMap((one) => one ?? there.get(others.shift() ?? "") ?? []);
}

/** `ring` with `id` at the place `at`: what was there goes where that was, if it was in the ring. */
export function putAt(ring: readonly string[], at: number, id: string): string[] {
	const out = [...ring];
	const was = out.indexOf(id);
	if (was >= 0) out[was] = out[at];
	out[at] = id;
	return out;
}
