/**
 * Undo and redo for changes to the place: Properties' values, attributes and
 * tags, and Explorer's adds, deletes, moves and duplicates.
 *
 * Each change's answer names the change that undoes it (see `undo` on
 * `POST /place/property` and `POST /place/instance`), so a step is that
 * request, not a copy of the file. Applying one answers with its own undo,
 * which goes on the other stack: undo and redo are the same act.
 *
 * Steps name instances by their index in the place's outline. That holds
 * because the stacks are last in, first out: each step meets the place as
 * it was just after the change it undoes. A version of the place this did not
 * write -- Studio saved it, an export wrote scripts into it -- empties both.
 *
 * Which history Ctrl+Z reaches is decided here too. The graph keeps its own;
 * the place's has the keys while its tab is in front, or while the last
 * click was in Explorer's DataModel view, Properties, or the place's view.
 */

import type { RawProp } from "../core/rbx/rawValue.js";
import type { PlaceInstanceChange } from "./api.js";

/** One property put back as the file held it. */
export interface PropertyStep {
	kind: "property";
	index: number;
	property: string;
	raw: RawProp;
	label: string;
}

/**
 * One step: the request that makes it, and what it changes, for the notice.
 * A group is several property changes made as one -- a MaterialVariant picked
 * with the Material it needs -- in the order made, undone together, last first.
 */
export type PlaceStep =
	| PropertyStep
	| { kind: "instance"; change: PlaceInstanceChange; label: string }
	| { kind: "group"; steps: PropertyStep[]; label: string };

export interface PlaceHistory {
	undo: readonly PlaceStep[];
	redo: readonly PlaceStep[];
	/** The version of the place the top of `undo` meets. */
	stamp: string | null;
	/** Every version this history wrote or started from: one it did not is a change made elsewhere. */
	known: ReadonlySet<string>;
}

export type Direction = "undo" | "redo";

/**
 * The most steps kept to undo. A step is the change that undoes it -- one
 * value for a property, the frames for a drag, the instances for a deletion
 * -- so a thousand cost little, where a hundred ran out in a session's work.
 */
export const LIMIT = 1000;

export const EMPTY: PlaceHistory = { undo: [], redo: [], stamp: null, known: new Set() };

/** A change made, at `stamp`: its undo on top, nothing left to redo. A change with no undo empties both. */
export function recorded(h: PlaceHistory, step: PlaceStep | null, stamp: string): PlaceHistory {
	const known = new Set(h.known).add(stamp);
	if (!step) return { undo: [], redo: [], stamp, known };
	return { undo: [...h.undo, step].slice(-LIMIT), redo: [], stamp, known };
}

/**
 * Several changes made in one go, the place left at `stamp`: a step each, in
 * the order made, so each undo takes back the last of them still standing.
 */
export function recordedEach(
	h: PlaceHistory,
	steps: readonly (PlaceStep | null)[],
	stamp: string,
): PlaceHistory {
	return steps.reduce((now, step) => recorded(now, step, stamp), h);
}

/**
 * A change that carries on the step on top, made at `stamp`: the next key
 * press in a run on one property. The step on top already undoes back to
 * before the run began, so it stays, and the run is one step to undo. A
 * change to anything else, or one with no undo, is recorded as any change is.
 */
export function continued(h: PlaceHistory, step: PlaceStep | null, stamp: string): PlaceHistory {
	const top = h.undo[h.undo.length - 1];
	if (
		!step ||
		step.kind !== "property" ||
		top?.kind !== "property" ||
		top.index !== step.index ||
		top.property !== step.property
	)
		return recorded(h, step, stamp);
	return { undo: h.undo, redo: [], stamp, known: new Set(h.known).add(stamp) };
}

/** The step an undo or redo takes, and the history without it; null with nothing to take. */
export function taken(
	h: PlaceHistory,
	which: Direction,
): { step: PlaceStep; rest: PlaceHistory } | null {
	const list = h[which];
	const step = list[list.length - 1];
	if (!step) return null;
	return { step, rest: { ...h, [which]: list.slice(0, -1) } };
}

/**
 * The history after a step taken from `which` was written, at `stamp`: what
 * undoes it on the other stack. Without one, the other stack empties, since
 * what is under it no longer meets the place it expects.
 */
export function applied(
	rest: PlaceHistory,
	which: Direction,
	inverse: PlaceStep | null,
	stamp: string,
): PlaceHistory {
	const other: Direction = which === "undo" ? "redo" : "undo";
	const known = new Set(rest.known).add(stamp);
	return {
		...rest,
		[other]: inverse ? [...rest[other], inverse].slice(-LIMIT) : [],
		stamp,
		known,
	};
}

/**
 * The step that undoes several property changes made as one, given each one's
 * undo in the order made: a group, or the one step alone. Null when any of
 * them has no undo, as a single change with none is.
 */
export function grouped(steps: readonly (PropertyStep | null)[], label: string): PlaceStep | null {
	if (steps.length === 0 || steps.some((s) => s === null)) return null;
	const all = steps as PropertyStep[];
	return all.length === 1 ? all[0] : { kind: "group", steps: [...all], label };
}

/**
 * Sends a group's steps, last first, each against the place the one before
 * left: `send` writes one and answers with the place's stamp and the step
 * that undoes it. Answers the group that undoes the whole, its steps in the
 * order they were sent, so it too is sent last first.
 */
export async function sendGroup(
	group: Extract<PlaceStep, { kind: "group" }>,
	stamp: string,
	send: (
		stamp: string,
		step: PropertyStep,
	) => Promise<{ stamp: string; inverse: PropertyStep | null }>,
): Promise<{ stamp: string; inverse: PlaceStep | null; stamps: string[] }> {
	const inverses: (PropertyStep | null)[] = [];
	const stamps: string[] = [];
	let now = stamp;
	for (const step of [...group.steps].reverse()) {
		const answer = await send(now, step);
		now = answer.stamp;
		stamps.push(now);
		inverses.push(answer.inverse);
	}
	const inverse = grouped(inverses, group.label);
	return { stamp: now, inverse: inverse && { ...inverse, label: group.label }, stamps };
}

/** The history once the place is seen at `stamp`: emptied if something else wrote that version. */
export function seen(h: PlaceHistory, stamp: string): PlaceHistory {
	if (h.known.has(stamp)) return h;
	return { undo: [], redo: [], stamp, known: new Set([stamp]) };
}

// -- one history per project ---------------------------------------------------

const histories = new Map<string, PlaceHistory>();

export function historyOf(project: string): PlaceHistory {
	return histories.get(project) ?? EMPTY;
}

export function setHistory(project: string, h: PlaceHistory): void {
	histories.set(project, h);
	for (const heard of listeners) heard();
}

// -- the buttons: the viewport bar's Undo and Redo ------------------------------

/**
 * The place's undo and redo for a button, where a touch screen has no Ctrl+Z
 * (the author, on an iPad, 15 Dec 2026): Explorer's DataModel view, which
 * holds the history's requests, gives its step here while it is open.
 */
let stepper: { project: string; step: (which: Direction) => void } | null = null;
const listeners = new Set<() => void>();

export function setPlaceStepper(given: typeof stepper): void {
	stepper = given;
	for (const heard of listeners) heard();
}

/** Undoes or redoes the place's last change, as Ctrl+Z would. */
export function stepPlace(which: Direction): void {
	stepper?.step(which);
}

/** How many steps each way there are: "undo|redo", for a button to follow. */
export function placeSteps(): string {
	if (!stepper) return "0|0";
	const h = historyOf(stepper.project);
	return `${h.undo.length}|${h.redo.length}`;
}

/** Hears every change to a history or to who holds the step. */
export function onPlaceSteps(heard: () => void): () => void {
	listeners.add(heard);
	return () => listeners.delete(heard);
}

/**
 * Undoes those of `steps` on top of `project`'s undo stack, last first, and
 * stops at the first that is not one of them: how the Export menu takes back
 * a removal it made without reaching a change made anywhere else. Each goes
 * through `send` as any instance change does, and what undoes it goes on the
 * redo stack. Answers how many were undone, and the place's stamp after them.
 */
export async function undoSteps(
	project: string,
	steps: readonly (PlaceStep | null)[],
	send: (
		stamp: string,
		change: PlaceInstanceChange,
	) => Promise<{ stamp: string; undo?: PlaceInstanceChange }>,
): Promise<{ undone: number; stamp: string | null }> {
	const ours = new Set(steps);
	let undone = 0;
	let stamp: string | null = null;
	for (;;) {
		const history = historyOf(project);
		const next = taken(history, "undo");
		if (!next || !history.stamp || !ours.has(next.step) || next.step.kind !== "instance") break;
		const answer = await send(history.stamp, next.step.change);
		const inverse: PlaceStep | null = answer.undo ? { ...next.step, change: answer.undo } : null;
		setHistory(project, applied(next.rest, "undo", inverse, answer.stamp));
		stamp = answer.stamp;
		undone++;
	}
	return { undone, stamp };
}

// -- which history has the keys --------------------------------------------------

/** Where a click gives the place's history the keys. */
const PLACE_SURFACES = ".place-browser, .place-properties, .viewport, .vp-dock";

let placeInFront = false;
let lastInPlace = false;

/** The place's tab is the document in front: its history has the keys. */
export function setPlaceInFront(front: boolean): void {
	placeInFront = front;
	if (!front) lastInPlace = false;
}

/** Follows where the last click or focus went, until the returned function stops it. */
export function watchPlaceFocus(): () => void {
	const note = (e: Event) => {
		lastInPlace = e.target instanceof Element && e.target.closest(PLACE_SURFACES) !== null;
	};
	addEventListener("pointerdown", note, true);
	addEventListener("focusin", note, true);
	return () => {
		removeEventListener("pointerdown", note, true);
		removeEventListener("focusin", note, true);
	};
}

/** Whether Ctrl+Z, with `target` where it was pressed, is the place's rather than the graph's. */
export function placeHasKeys(target: EventTarget | null): boolean {
	const element = typeof Element !== "undefined" && target instanceof Element ? target : null;
	if (element?.closest(PLACE_SURFACES)) return true;
	return lastInPlace || placeInFront;
}

/** Undo or redo, from a key: Ctrl or Cmd with Z, Shift for redo, or Y. */
export function undoKey(e: {
	key: string;
	ctrlKey: boolean;
	metaKey: boolean;
	shiftKey: boolean;
	altKey: boolean;
}): Direction | null {
	if (!(e.ctrlKey || e.metaKey) || e.altKey) return null;
	const key = e.key.toLowerCase();
	if (key === "z") return e.shiftKey ? "redo" : "undo";
	if (key === "y" && !e.shiftKey) return "redo";
	return null;
}
