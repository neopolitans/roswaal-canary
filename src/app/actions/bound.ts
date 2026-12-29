/**
 * The keys as they are set: a person's own, else those of the hand they use,
 * else as they come. Kept in this browser as the changes alone, which is also
 * what the file is that they are saved to and opened from.
 */

import type { Action, Key } from "./action.js";
import { SETS } from "./hands.js";
import { isMatch, MATCHES, type MatchId, type ViewWay } from "./matches.js";

/** Which hand is on the keyboard: every key is under that one, or both are. */
export type Hands = "both" | "left" | "right";
export type OwnKeys = Readonly<Record<string, readonly Key[]>>;

export interface Bound {
	hands: Hands;
	/** What the keys match of what one knows; null for Roswaal's own. With one hand, that hand's go before. */
	match: MatchId | null;
	/** By the action's id. None for one that has had its key taken away. */
	own: OwnKeys;
	/** Shift, Ctrl and Alt are pressed and let go, and then the key. */
	oneAtATime: boolean;
	/** The keyboard, by its id in `printed.ts`; null for the one found. */
	layout: string | null;
}

const AS_IT_COMES: Bound = { hands: "both", match: null, own: {}, oneAtATime: false, layout: null };
const KEPT = "roswaal.keys";

const isKey = (one: unknown): one is Key =>
	typeof one === "string" && one.length > 0 && one.length < 24 && one.split("+").length < 6;

/** What is kept, or in a file, as far as it can be read. */
export function readBound(from: unknown): Bound {
	const kept = (from && typeof from === "object" ? from : {}) as Record<string, unknown>;
	const own: Record<string, readonly Key[]> = {};
	if (kept.keys && typeof kept.keys === "object")
		for (const [id, keys] of Object.entries(kept.keys))
			if (Array.isArray(keys) && keys.length < 5 && keys.every(isKey)) own[id] = keys;
	return {
		hands: kept.hands === "left" || kept.hands === "right" ? kept.hands : "both",
		match: isMatch(kept.match) ? kept.match : null,
		own,
		oneAtATime: kept.oneAtATime === true,
		layout: typeof kept.layout === "string" ? kept.layout : null,
	};
}

const written = ({ hands, match, own, oneAtATime, layout }: Bound) => ({
	hands,
	match,
	keys: own,
	oneAtATime,
	layout,
});

let now: Bound = AS_IT_COMES;
const heard = new Set<() => void>();
const put = (next: Bound) => {
	now = next;
	for (const one of heard) one();
};

export const boundNow = (): Bound => now;
/** Hears the keys change, here or in another window, until the returned function. */
export function onBound(on: () => void): () => void {
	heard.add(on);
	return () => {
		heard.delete(on);
	};
}

export function setBound(to: Partial<Bound>): void {
	put({ ...now, ...to });
	try {
		localStorage.setItem(KEPT, JSON.stringify(written(now)));
	} catch {
		// It lasts as long as the page.
	}
}

/** Takes up what is kept, and what another window changes. */
export function keepBound(): void {
	const read = (text: string | null) => {
		try {
			put(readBound(JSON.parse(text ?? "null")));
		} catch {
			put(AS_IT_COMES);
		}
	};
	try {
		read(localStorage.getItem(KEPT));
	} catch {
		// Storage that refuses: as they come.
	}
	window.addEventListener("storage", (e) => {
		if (e.key === KEPT) read(e.newValue);
	});
}

/** The keys set for an action, or undefined where it has those it comes with. */
export const setFor = ({ id }: Pick<Action, "id">): readonly Key[] | undefined =>
	now.own[id] ??
	(now.hands === "both" ? undefined : SETS[now.hands][id]) ??
	(now.match && now.hands === "both" ? MATCHES[now.match].keys[id] : undefined);

/** What moves the view with a mouse, as it is set. */
export const viewWay = (): ViewWay => (now.match ? MATCHES[now.match].view : "own");

// -- as a file ----------------------------------------------------------------------

/** Says what a file is, and which way of writing them it has. */
const FILE = 1;

export const boundFile = (): string =>
	JSON.stringify(
		{ roswaalKeys: FILE, hands: now.hands, match: now.match, keys: now.own },
		null,
		"\t",
	);

/** A file's keys: those for an action there is, and how many were for one there is not. Null for no such file. */
export function openedFile(
	text: string,
	known: (id: string) => boolean,
): { hands: Hands; match: MatchId | null; own: OwnKeys; left: number } | null {
	let from: { roswaalKeys?: unknown } | null = null;
	try {
		from = JSON.parse(text) as { roswaalKeys?: unknown } | null;
	} catch {
		return null;
	}
	if (from?.roswaalKeys !== FILE) return null;
	const { hands, match, own } = readBound(from);
	const all = Object.entries(own);
	const mine = all.filter(([id]) => known(id));
	return { hands, match, own: Object.fromEntries(mine), left: all.length - mine.length };
}
