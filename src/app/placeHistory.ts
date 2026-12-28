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

import { STEP_LETTER } from "../core/heldMemory.js";
import type { RawProp } from "../core/rbx/rawValue.js";
import { heard } from "./actions/keys.js";
import { PLACE } from "./actions/place.js";
import type { PlaceInstanceChange } from "./api.js";
import { holdsMemory } from "./heldMemory.js";
import type { KeyPress } from "./keys.js";
import { lineOf, stepped, steppedAt, stepTime, undoneSince } from "./stepOrder.js";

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
 * `instances` is the same for changes to the tree: several deleted or
 * duplicated at once.
 */
export type PlaceStep =
	| PropertyStep
	| InstanceStep
	| { kind: "group"; steps: PropertyStep[]; label: string }
	| ({ kind: "instances"; steps: InstanceStep[]; label: string } & InParts);

/**
 * Several things put in the place at once that were made one after another:
 * what undoes the last of them alone, and then the one before it, in the order
 * they were made. An undo takes the last (`unfolded`), where what asks for it
 * does not want all of them back.
 */
export interface InParts {
	each?: readonly InstanceStep[];
}

/** One change to the tree, put back or made again. */
export interface InstanceStep extends InParts {
	kind: "instance";
	change: PlaceInstanceChange;
	label: string;
	/**
	 * On a duplicate's step, the instance copied, by its number in the
	 * place without the copy: where it is again each time the copy is
	 * taken away, for the undo to pick (placeReselect.ts).
	 */
	copyOf?: number;
	/**
	 * On a drag's step, the parts and Models that were dragged. Its
	 * frames name every part moved, but a Model only where it has a
	 * pivot stored, so they do not say a Model was what was picked.
	 */
	moved?: readonly number[];
	/**
	 * On a group's or an ungroup's step, what sending it picks (`to`), and
	 * what sending the step that undoes it does (`from`): each by the place's
	 * numbers then, which are the same every time it is undone or made again.
	 */
	picks?: { to: readonly number[]; from: readonly number[] };
	/** What made it, by a name of its own, which the step that undoes it has too: `stepsMadeBy`. */
	by?: string;
	/** It undoes one of so many put there at once, by `by`: see `InParts`. */
	of?: number;
}

/** `step`, sent, as the step that undoes it: `change` is what its answer gave. */
export function inverseOf(step: InstanceStep, change: PlaceInstanceChange): InstanceStep {
	const { picks } = step;
	return { ...step, change, ...(picks ? { picks: { to: picks.from, from: picks.to } } : {}) };
}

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
 * The most steps kept to undo, a thousand where a hundred ran out in a
 * session's work. A step is the change that undoes it: about 70 bytes for a
 * property, but about 250 a part for a drag and about 4 KB an instance for a
 * deletion, so the steps kept are held to a size as well (STEPS_BUDGET).
 */
export const LIMIT = 1000;

/**
 * The most the steps kept may come to, in characters of their JSON (about
 * two thirds of what they hold in memory), oldest let go first; the newest is
 * always kept. Less on a device with little memory, or a touch screen's,
 * which does not say how much it has: a tab closed for want of memory takes
 * the place's unsaved edits with it on the website.
 */
export const STEPS_BUDGET = 48_000_000;
export const STEPS_BUDGET_SMALL = 16_000_000;

const sizes = new WeakMap<PlaceStep, number>();
function sizeOf(step: PlaceStep): number {
	let n = sizes.get(step);
	if (n === undefined) {
		n = JSON.stringify(step).length;
		sizes.set(step, n);
	}
	return n;
}

/** A touch screen, or 4 GB or less, as touchScreen and lowMemory in the place editor ask. */
function smallDevice(): boolean {
	const gb = (globalThis.navigator as { deviceMemory?: unknown } | undefined)?.deviceMemory;
	if (typeof gb === "number" && gb > 0 && gb <= 4) return true;
	return typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
}

let budget = smallDevice() ? STEPS_BUDGET_SMALL : STEPS_BUDGET;
/** The size the steps kept are held to; set once from the device (and by tests). */
export function setStepsBudget(chars: number): void {
	budget = chars;
}

/** `list` with `step` on top, the oldest let go past LIMIT or the budget. */
function pushed(list: readonly PlaceStep[], step: PlaceStep, at?: number): PlaceStep[] {
	const all = [...list, stepped(step, at)].slice(-LIMIT);
	let total = 0;
	let from = all.length;
	while (from > 0) {
		const next = total + sizeOf(all[from - 1]);
		if (next > budget && from < all.length) break;
		total = next;
		from--;
	}
	return from === 0 ? all : all.slice(from);
}

export const EMPTY: PlaceHistory = { undo: [], redo: [], stamp: null, known: new Set() };

/** A change made, at `stamp`: its undo on top, nothing left to redo. A change with no undo empties both. */
export function recorded(h: PlaceHistory, step: PlaceStep | null, stamp: string): PlaceHistory {
	const known = new Set(h.known).add(stamp);
	if (!step) return { undo: [], redo: [], stamp, known };
	return { undo: pushed(h.undo, step), redo: [], stamp, known };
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

/** Whether two steps put back the same values: of one property, or all that a scale of one Model changed. */
function sameValues(a: PlaceStep, b: PlaceStep): boolean {
	if (a.kind === "property" && b.kind === "property")
		return a.index === b.index && a.property === b.property;
	if (a.kind !== "instance" || b.kind !== "instance") return false;
	const [one, other] = [a.change, b.change];
	return (
		one.kind === "values" &&
		other.kind === "values" &&
		one.sets.length === other.sets.length &&
		one.sets.every(
			({ index, property }, i) =>
				index === other.sets[i].index && property === other.sets[i].property,
		)
	);
}

/**
 * A change that carries on the step on top, made at `stamp`: the next key
 * press in a run on one property. The step on top already undoes back to
 * before the run began, so it stays, and the run is one step to undo. A
 * change to anything else, or one with no undo, is recorded as any change is.
 */
export function continued(h: PlaceHistory, step: PlaceStep | null, stamp: string): PlaceHistory {
	const top = h.undo[h.undo.length - 1];
	if (!step || !top || !sameValues(top, step)) return recorded(h, step, stamp);
	stepped(top);
	return { undo: h.undo, redo: [], stamp, known: new Set(h.known).add(stamp) };
}

/** `h` with what is on top as the steps it is of, to be undone one by one; null where it is one. */
export function unfolded(h: PlaceHistory): PlaceHistory | null {
	const top = h.undo[h.undo.length - 1];
	if (!top || !("each" in top) || !top.each) return null;
	const at = steppedAt(top);
	return { ...h, undo: [...h.undo.slice(0, -1), ...top.each.map((one) => stepped(one, at))] };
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
 * what is under it no longer meets the place it expects. `at`: when it was
 * asked for, which may be a while before the place answered.
 */
export function applied(
	rest: PlaceHistory,
	which: Direction,
	inverse: PlaceStep | null,
	stamp: string,
	at?: number,
): PlaceHistory {
	const other: Direction = which === "undo" ? "redo" : "undo";
	const known = new Set(rest.known).add(stamp);
	return {
		...rest,
		[other]: inverse ? pushed(rest[other], inverse, at) : [],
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

/**
 * Several changes to the tree as one step, `label` for the notice: one
 * change on its own, and null where any of them has nothing to undo it.
 */
export function groupedInstances(
	steps: readonly (InstanceStep | null)[],
	label: string,
): PlaceStep | null {
	if (steps.length === 0 || steps.some((s) => s === null)) return null;
	const all = steps as InstanceStep[];
	return all.length === 1 ? all[0] : { kind: "instances", steps: [...all], label };
}

/**
 * Sends several changes to the tree, last first, each against the place the
 * one before left, as `sendGroup` sends properties: each names instances by
 * the numbers the place had just after the change it undoes. Answers the
 * step that undoes the whole, and every change's answer, in the order sent.
 */
export async function sendInstances<A extends { stamp: string }>(
	group: Extract<PlaceStep, { kind: "instances" }>,
	stamp: string,
	send: (stamp: string, step: InstanceStep) => Promise<{ answer: A; inverse: InstanceStep | null }>,
): Promise<{ stamp: string; inverse: PlaceStep | null; answers: A[] }> {
	const inverses: (InstanceStep | null)[] = [];
	const answers: A[] = [];
	let now = stamp;
	for (const step of [...group.steps].reverse()) {
		const { answer, inverse } = await send(now, step);
		now = answer.stamp;
		answers.push(answer);
		inverses.push(inverse);
	}
	const inverse = groupedInstances(inverses, group.label);
	const { label, each } = group;
	const all = each ? { label, each } : { label };
	return { stamp: now, inverse: inverse && { ...inverse, ...all }, answers };
}

/** The history once the place is seen at `stamp`: emptied if something else wrote that version. */
export function seen(h: PlaceHistory, stamp: string): PlaceHistory {
	if (h.known.has(stamp)) return h;
	return { undo: [], redo: [], stamp, known: new Set([stamp]) };
}

// -- one history per project ---------------------------------------------------

const histories = new Map<string, PlaceHistory>();
/** Every step kept, for the memory bar: each measured once, as it is pushed. */
holdsMemory("the place's steps", () => {
	let letters = 0;
	for (const { undo, redo } of histories.values())
		for (const list of [undo, redo]) for (const step of list) letters += sizeOf(step);
	return { steps: letters * STEP_LETTER };
});

export function historyOf(project: string): PlaceHistory {
	return histories.get(project) ?? EMPTY;
}

export function setHistory(project: string, h: PlaceHistory): void {
	if (!histories.has(project)) lineOf(project).hold((work) => leaveRedo(project, work));
	histories.set(project, h);
	for (const heard of listeners) heard();
}

/** `h` for `project` after something new was done to the place, as it was asked for `at`, which leaves nothing to redo in its other histories. */
export function setWorked(project: string, h: PlaceHistory, at?: number): void {
	lineOf(project).work(at);
	setHistory(project, h);
}

/** How many redos of a project are asked for and not yet answered: they were pressed before what is new now. */
let redosWaiting: ((project: string) => number) | null = null;
export function setRedosWaiting(count: typeof redosWaiting): void {
	redosWaiting = count;
}
/** Something new was done, here or in another history of the place. */
function leaveRedo(project: string, work: number): void {
	const h = historyOf(project);
	const waiting = redosWaiting?.(project) ?? 0;
	const from = h.redo.length - Math.max(waiting, undoneSince(h.redo, work).length);
	if (from > 0) setHistory(project, { ...h, redo: h.redo.slice(from) });
}

// -- the buttons: the viewport bar's Undo and Redo ------------------------------

/**
 * The place's undo and redo for a button, where a touch screen has no Ctrl+Z
 * (the author, on an iPad, 15 Dec 2026): Explorer's DataModel view, which
 * holds the history's requests, gives its step here while it is open. The
 * project is asked for each time: the view may be up before its project is.
 */
let stepper: {
	project: () => string;
	/** `elsewhere`: asked for in another window, and what is picked in this one stays. */
	step: (which: Direction, whole?: boolean, elsewhere?: boolean) => void;
} | null = null;
const listeners = new Set<() => void>();

/** Set until the returned function, which leaves another's set since. */
export function setPlaceStepper(given: typeof stepper): () => void {
	stepper = given;
	for (const heard of listeners) heard();
	return () => {
		if (stepper !== given) return;
		stepper = null;
		for (const heard of listeners) heard();
	};
}

/** Undoes or redoes the place's last change, as Ctrl+Z would; `whole`: all that was put there at once. */
export function stepPlace(which: Direction, whole = false, elsewhere = false): void {
	asked[which === "undo" ? "redo" : "undo"] = stepTime();
	stepper?.step(which, whole, elsewhere);
}
/** When what is not answered yet was asked for, by the stack it goes on. */
const asked: Record<Direction, number> = { undo: 0, redo: 0 };

/**
 * How many steps each way a project has once those asked for and not yet
 * answered are counted as taken (placeQueue.ts): a second press of Undo then
 * takes the step under the first's, and Redo is there to press at once.
 */
let stepsAhead: ((project: string) => readonly [undo: number, redo: number]) | null = null;

export function setStepsAhead(count: typeof stepsAhead): void {
	stepsAhead = count;
}

/** What the buttons count changed without a history changing: heard as a history's change is. */
export function stepsChanged(): void {
	for (const heard of listeners) heard();
}

/** How many steps each way there are: "undo|redo", for a button to follow. */
export function placeSteps(): string {
	if (!stepper) return "0|0";
	const project = stepper.project();
	const h = historyOf(project);
	const [undo, redo] = stepsAhead?.(project) ?? [h.undo.length, h.redo.length];
	return `${undo}|${redo}`;
}

// -- what is beside the place, and has steps of its own --------------------------------

/**
 * Steps made from DataModel's rows to what is no instance of the place: a
 * sketch's note given a name, or deleted. Undo in Build takes them with the
 * place's own, whichever was done last (`stepOrder.ts`).
 */
export interface StepsBeside {
	next(which: Direction): { at: number; label: string } | null;
	step(which: Direction): void;
}
let beside: StepsBeside | null = null;
/** Set until the returned function, which leaves another's set since. */
export function setStepsBeside(given: StepsBeside): () => void {
	beside = given;
	stepsChanged();
	return () => {
		if (beside !== given) return;
		beside = null;
		stepsChanged();
	};
}
/** How many steps each way there are in Build, "undo|redo": the place's and those beside it. */
export function stepsHere(): string {
	const [undo, redo] = placeSteps().split("|").map(Number);
	return `${undo + (beside?.next("undo") ? 1 : 0)}|${redo + (beside?.next("redo") ? 1 : 0)}`;
}
/** Undoes or redoes what was done last in Build, in the place or beside it. */
export function stepHere(which: Direction): void {
	const next = beside?.next(which);
	if (beside && next && next.at > (placeNext(which)?.at ?? -1)) beside.step(which);
	else stepPlace(which);
}

/** What the place would undo or redo next, and when it was done, or undone: see stepOrder.ts. */
export interface PlaceNext {
	at: number;
	label: string;
	by?: string;
	/** One of so many: see `InstanceStep`. */
	of?: number;
}
/** The place's steps, for a mode over it that has steps of its own. */
export interface PlaceSteps {
	next(which: Direction): PlaceNext | null;
	step(which: Direction): void;
}
/** What is said at the hand as the mode takes one. */
export const placeStepSaid = (which: Direction, { label }: PlaceNext): string =>
	`${which === "undo" ? "Undone" : "Redone"}: ${label}`;

/** And before it takes one from before the mode was gone into: see StepAsk. */
export const beforeSaid = (what: string): string => `That's all here. Undo again for ${what}`;

/** What made `step`, or a part of it. */
const madeBy = (step: PlaceStep): string | undefined =>
	step.kind === "instances"
		? step.steps.find(({ by }) => by !== undefined)?.by
		: step.kind === "instance"
			? step.by
			: undefined;

/** Null for nothing. One asked for and not answered yet counts as done, as for `placeSteps`. */
export function placeNext(which: Direction): PlaceNext | null {
	const [undo, redo] = placeSteps().split("|").map(Number);
	const count = which === "undo" ? undo : redo;
	if (!stepper || count === 0) return null;
	const h = historyOf(stepper.project());
	const [list, other] = which === "undo" ? [h.undo, h.redo] : [h.redo, h.undo];
	const under = count - list.length;
	const step = under > 0 ? other[other.length - under] : list[count - 1];
	if (!step) return null;
	const by = madeBy(step);
	const at = under > 0 ? asked[which] : steppedAt(step);
	const of = step.kind === "instance" ? step.of : undefined;
	return {
		...{ at, label: step.label },
		...(by === undefined ? {} : { by }),
		...(of === undefined ? {} : { of }),
	};
}

/** The last step there is to undo; null for none. */
export const lastPlaceStep = (): PlaceStep | null =>
	(stepper && historyOf(stepper.project()).undo.at(-1)) ?? null;

/** Whether `step` is still to be undone: it is the last, there are others after it, or it is gone. */
export function placeStepStands(step: PlaceStep): "last" | "under" | "gone" {
	const { undo } = stepper ? historyOf(stepper.project()) : EMPTY;
	return undo.at(-1) === step ? "last" : undo.includes(step) ? "under" : "gone";
}

/** On which stack, of any project's, the steps are that `by` made; null where they are on neither. */
export function stepsMadeBy(by: string): Direction | null {
	const has = (step: PlaceStep) =>
		step.kind === "instances" ? step.steps.some(has) : step.kind === "instance" && step.by === by;
	for (const { undo, redo } of histories.values()) {
		if (undo.some(has)) return "undo";
		if (redo.some(has)) return "redo";
	}
	return null;
}

/** Of what `by` put there at once and is undone one by one, how many there were and how many still are; null for none such. */
export function partsMadeBy(by: string): { of: number; there: number } | null {
	const own = (steps: readonly PlaceStep[]) =>
		steps.flatMap((step) =>
			step.kind === "instance" && step.by === by && step.of !== undefined ? step.of : [],
		);
	for (const { undo, redo } of histories.values()) {
		const [there, gone] = [own(undo), own(redo)];
		if (there.length + gone.length > 0)
			return { of: (there[0] ?? gone[0]) as number, there: there.length };
	}
	return null;
}

/**
 * All that `by` put there taken out again. False where it is there still, with
 * other changes after it; a number where some of it had been undone before,
 * one by one: how many were there still.
 */
export function undoMadeBy(by: string): boolean | number {
	const parts = partsMadeBy(by);
	const isNext = () => placeNext("undo")?.by === by;
	if (!isNext() && stepsMadeBy(by) === "undo") return false;
	while (isNext()) {
		stepPlace("undo", true);
		if (!parts) break;
	}
	return !parts || parts.there === parts.of || parts.there;
}
/** And put there again, `count` of it where that goes one by one; false where it cannot be. */
export function redoMadeBy(by: string, count: number): boolean {
	const next = placeNext("redo");
	if (next?.by !== by) return false;
	stepPlace("redo");
	for (let i = 1; next.of !== undefined && i < count && placeNext("redo")?.by === by; i++)
		stepPlace("redo");
	return true;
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
		const inverse: PlaceStep | null = answer.undo ? inverseOf(next.step, answer.undo) : null;
		setHistory(project, applied(next.rest, "undo", inverse, answer.stamp));
		stamp = answer.stamp;
		undone++;
	}
	return { undone, stamp };
}

// -- which history has the keys --------------------------------------------------

/** Where a click gives the place's history the keys. */
const PLACE_SURFACES = ".place-browser, .place-properties, .viewport, .vp-dock, .seq-card";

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
export function undoKey(e: KeyPress): Direction | null {
	return heard(e, { undo: PLACE.undo, redo: PLACE.redo });
}
