/**
 * What of the pen is used, kept in this browser: one choice for Shapes and
 * Sketches, and in it what each hand has of its own, which Settings' Pencil
 * Settings and the Desk's Stabiliser change. Whoever has it out hears of that.
 */

import { restTime } from "../../../../core/flow/tidy/rest.js";
import { steadyLevel } from "../../../../core/sketches/steady.js";
import { hasApplePencil } from "../sketches/applePencil.js";
import { BEFORE, between, HAND, type HandChoice, JOIN, PEN, type PenChoice } from "./strokes.js";

/** Whose hand it is: an Apple Pencil's, another pen's, or a finger's or a mouse's, which tell of no pressure and no lean. */
export type HandKind = "apple" | "pen" | "hand";
/** What pens are here. */
export const penKind = (): HandKind => (hasApplePencil() ? "apple" : "pen");
export const handOf = (pointerType: string): HandKind =>
	pointerType === "pen" ? penKind() : "hand";

/** What all hands have alike. */
type Shared = Omit<PenChoice, keyof HandChoice>;
export interface PenKept {
	shared: Shared;
	hands: Readonly<Record<HandKind, HandChoice>>;
	/** Fingers draw beside it. */
	fingers: boolean;
	/** A line has been kept still and made clean: how is not said any more. */
	held: boolean;
}

const NEW: PenKept = {
	shared: { hold: PEN.hold, wait: PEN.wait, before: PEN.before },
	hands: { apple: HAND, pen: HAND, hand: HAND },
	fingers: false,
	held: false,
};

const numberIn = (v: unknown, least: number, most: number, usual: number): number =>
	typeof v === "number" && Number.isFinite(v) ? between(v, least, most) : usual;
/** Off for what is nearer to that than to the least there is. */
export const joinReach = (v: number): number =>
	v < JOIN.least / 2 ? 0 : Math.round(between(v, JOIN.least, JOIN.most));
/** One hand's, whatever `from` is: a setting that is none is as it comes. */
export function readHandChoice(from: unknown): HandChoice {
	const { press, soft, firmStart, lean, grain, steady, join } = (
		typeof from === "object" && from ? from : {}
	) as Partial<Record<keyof HandChoice, unknown>>;
	return {
		press: press !== false,
		soft: numberIn(soft, -1, 1, HAND.soft),
		firmStart: firmStart === true,
		lean: numberIn(lean, 0, 2, HAND.lean),
		grain: numberIn(grain, 0, 1, HAND.grain),
		steady: typeof steady === "number" ? steadyLevel(steady) : HAND.steady,
		join: joinReach(numberIn(join, 0, JOIN.most, HAND.join)),
	};
}

const KEY = "roswaal.shapes.pen";
function readPen(text: string | null): PenKept {
	const from = JSON.parse(text ?? "null");
	if (!from || typeof from !== "object") return NEW;
	// Until 1.1.0 all pens had one choice, with a lean that was on or off.
	const before = readHandChoice({
		press: from.press,
		soft: Number(from.soft) || 0,
		lean: from.tilt === false ? 0 : HAND.lean,
	});
	const { hands } = from;
	return {
		shared: {
			hold: from.hold !== false,
			wait: restTime(Number(from.wait) || PEN.wait),
			before: BEFORE.find((one) => one === from.before) ?? PEN.before,
		},
		hands: hands
			? {
					apple: readHandChoice(hands.apple),
					pen: readHandChoice(hands.pen),
					hand: readHandChoice(hands.hand),
				}
			: { apple: before, pen: before, hand: HAND },
		fingers: from.fingers === true,
		held: from.held === true,
	};
}

/** What was last read, and of what: the same object for as long as nothing has changed. */
let last: { text: string | null; kept: PenKept } | null = null;
/** Where storage refuses: it lasts as long as the page. */
let unstored: PenKept | null = null;
export function keptPen(): PenKept {
	if (unstored) return unstored;
	try {
		const text = localStorage.getItem(KEY);
		if (last?.text !== text || !last) last = { text, kept: readPen(text) };
		return last.kept;
	} catch {
		// Storage that refuses, or something else's: as a pen starts.
		return NEW;
	}
}

const listeners = new Set<() => void>();
export function keepPen(patch: Partial<PenKept>): void {
	const kept = { ...keptPen(), ...patch };
	const { shared, ...own } = kept;
	unstored = null;
	try {
		localStorage.setItem(KEY, JSON.stringify({ ...shared, ...own }));
	} catch {
		unstored = kept;
	}
	// That a line was held once is nothing to show: it is kept within a frame, too.
	if (Object.keys(patch).every((key) => key === "held")) return;
	for (const heard of [...listeners]) heard();
}
/** Heard whenever it is another: changed here, or in another window of this browser. */
export function onPen(heard: () => void): () => void {
	const elsewhere = ({ key }: StorageEvent) => {
		if (key === KEY || key === null) heard();
	};
	listeners.add(heard);
	const there = typeof window !== "undefined" && typeof window.addEventListener === "function";
	if (there) window.addEventListener("storage", elsewhere);
	return () => {
		listeners.delete(heard);
		if (there) window.removeEventListener("storage", elsewhere);
	};
}

/** All that a hand of that kind draws with. */
export const penOf = (kind: HandKind, { shared, hands }: PenKept = keptPen()): PenChoice => ({
	...shared,
	...hands[kind],
});
/** Some of it changed: what is a hand's own for `kind` alone. */
export function choosePen(kind: HandKind, patch: Partial<PenChoice>, more: Partial<PenKept> = {}) {
	const { shared, hands } = keptPen();
	const { hold, wait, before, ...own } = { ...penOf(kind), ...patch };
	keepPen({
		...more,
		shared: { ...shared, hold, wait, before },
		hands: { ...hands, [kind]: readHandChoice(own) },
	});
}

/** Whether a pen has been seen since the page was opened: a session begun after it knows. */
export const penSeen = { yes: false };

/** Kept once it has been said: it is not said again in this browser, and Pencil Settings has it. */
const DEAF = "roswaal.shapes.pen.deaf";
/** Whether the last pen's pressure did not arrive, since the page was opened. */
export const penDeaf = { yes: false };

export const deafNote = (): string => {
	const windows = typeof navigator !== "undefined" && /Windows/.test(navigator.userAgent);
	return `This pen's pressure is not reaching the browser.${windows ? " Turn on Windows Ink in the pen's own software." : ""}`;
};
/** What is said of a pen whose pressure does not arrive, once; null where it has been said. */
export function deafWords(): string | null {
	const said = penDeaf.yes;
	penDeaf.yes = true;
	if (said) return null;
	try {
		if (localStorage.getItem(DEAF)) return null;
		localStorage.setItem(DEAF, "said");
	} catch {
		// Storage that refuses: once a page.
	}
	return deafNote();
}
