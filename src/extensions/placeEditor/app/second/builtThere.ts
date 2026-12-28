/**
 * The editor's part in what a second window does to the place. It is the only
 * one that writes: an act of the other's hand is carried out by the writers
 * its own hand has (`placeWriters.ts`), in the one queue and the one history,
 * so there is one order of steps for Undo, whoever made them.
 *
 * An act is done once or not at all. One that is of an older place than there
 * is now is done only where nobody else has changed the same parts since; the
 * rest is refused, in words, and never guessed at.
 */

import { treeWork } from "../../../../app/placeElsewhere.js";
import { placeKeyAt } from "../../../../app/placeFile.js";
import { type Direction, placeNext, stepPlace } from "../../../../app/placeHistory.js";
import {
	onPlaceServer,
	placeQueueBusy,
	placeSettled,
	stepWaits,
} from "../../../../app/placeQueue.js";
import type { Did, Viewer } from "../../../../app/secondView/editorSide.js";
import type { PlaceEdit, PlaceMove, PlaceScale } from "../viewport/controller.js";
import { type HandleHow, writesOf } from "../viewport/handleWrites.js";
import { Touched } from "./touched.js";

/** What a hand did to the place, each with the version its numbers are of. */
export type Work =
	| ({ do: "move" } & Pick<PlaceMove, "stamp" | "label" | "items" | "picked" | "by">)
	| ({ do: "scale" } & Pick<
			PlaceScale,
			"stamp" | "label" | "items" | "picked" | "about" | "factor"
	  >)
	| { do: "handle"; stamp: string; label: string; index: number; how: HandleHow }
	/** `agreed`: what was asked first has been, there, and the answer was yes. */
	| { do: "delete"; stamp: string; items: number[]; agreed: boolean }
	/** `step`: what a copy above keeps to; null puts it where the original is. */
	| { do: "duplicate"; stamp: string; items: number[]; step: number | null }
	| ({ do: "insert"; stamp: string; className: string; parent: number | null } & InsertFrom)
	| { do: "step"; which: Direction };
/** Where the other window's camera is, for what is put before it; or with `far`, the ray of a press on what it meets. */
export interface InsertFrom {
	eye: number[];
	dir: number[];
	/** Its Move Snap, or 0. */
	step: number;
	far: boolean;
}
export interface BuildAct {
	kind: "build";
	/** Which of the window's acts it is, from 1; and the last it has had an answer to. */
	seq: number;
	heard: number;
	work: Work;
}
/** What is told to second windows of the work there can be. */
export interface BuildTold {
	/** Why there can be none now; null where there can. */
	off: string | null;
	/** What Undo and Redo would do next, by its label; null for nothing. */
	undo: string | null;
	redo: string | null;
}

/** What of the 3D view this needs. */
export interface BuiltIn {
	/** Why the place cannot be worked on from another window now, or null. */
	buildOff(): string | null;
	/** The version that is out, and which file it is of. */
	stampNow(): string | null;
	/** These instances and all in them; the name of one. */
	rowsIn(items: readonly number[]): ReadonlySet<number>;
	nameOf(index: number): string;
	/** Where a thing of `size` goes, as Insert has it. */
	spotFrom(size: readonly number[], from: InsertFrom): Promise<number[] | null>;
	carryOut(
		work:
			| { do: "move"; asked: PlaceMove }
			| { do: "scale"; asked: PlaceScale }
			| { do: "edit"; asked: PlaceEdit },
	): Promise<string | null>;
}

// -- reading an act: it is another window's word, and may be anything --------------------------

const MOST = 200_000;
const isNumber = (v: unknown, most = 1e9): v is number =>
	typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= most;
const isRow = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const isRows = (v: unknown): v is number[] =>
	Array.isArray(v) && v.length > 0 && v.length <= MOST && v.every(isRow);
const isNumbers = (v: unknown, count: number): v is number[] =>
	Array.isArray(v) && v.length === count && v.every((one) => isNumber(one));
const isText = (v: unknown, most: number): v is string =>
	typeof v === "string" && v.length > 0 && v.length <= most;

function readHow(from: unknown): HandleHow | null {
	const how = (from ?? {}) as Record<string, unknown>;
	const pivot = how.property === "PivotOffset" || how.property === "WorldPivotData";
	switch (how.kind) {
		case "resize":
			return [0, 1, 2].includes(how.axis as number) && isNumber(how.grow) && isNumbers(how.shift, 3)
				? { kind: "resize", axis: how.axis as number, grow: how.grow, shift: how.shift }
				: null;
		case "pivotMove":
			return pivot && isNumbers(how.by, 3)
				? { kind: "pivotMove", property: how.property as "PivotOffset", by: how.by }
				: null;
		case "pivotTurn": {
			const { axis, angle, frame } = how;
			const framed =
				frame === undefined ||
				(Array.isArray(frame) && frame.length === 3 && frame.every((one) => isNumbers(one, 3)));
			if (!pivot || !isNumbers(axis, 3) || !isNumber(angle) || !framed) return null;
			const property = how.property as "PivotOffset";
			return {
				...{ kind: "pivotTurn", property, axis, angle },
				...(frame ? { frame: frame as number[][] } : {}),
			};
		}
		default:
			return null;
	}
}

/** The work an act says, with nothing else of it; null for one that is not whole. */
export function readWork(from: unknown): Work | null {
	const said = (from ?? {}) as Record<string, unknown>;
	if (said.do === "step")
		return said.which === "undo" || said.which === "redo"
			? { do: "step", which: said.which }
			: null;
	const { stamp, label, items, picked } = said;
	if (!isText(stamp, 400)) return null;
	const { step } = said;
	if (said.do === "delete")
		return isRows(items)
			? { do: "delete", stamp, items: [...items], agreed: said.agreed === true }
			: null;
	if (said.do === "duplicate")
		return isRows(items) && (step === null || (isNumber(step, 1e6) && step >= 0))
			? { do: "duplicate", stamp, items: [...items], step }
			: null;
	if (said.do === "insert") {
		const { className, parent, eye, dir, far } = said;
		const named = typeof className === "string" && /^[A-Za-z][\w ]{0,99}$/.test(className);
		const whole = named && (parent === null || isRow(parent)) && isNumber(step, 1e6) && step >= 0;
		return whole && isNumbers(eye, 3) && isNumbers(dir, 3)
			? { do: "insert", stamp, className, parent, eye, dir, step, far: far === true }
			: null;
	}
	if (!isText(label, 400)) return null;
	if (said.do === "handle") {
		const how = readHow(said.how);
		return how && isRow(said.index) ? { do: "handle", stamp, label, index: said.index, how } : null;
	}
	if (!isRows(items) || (picked !== undefined && !isRows(picked))) return null;
	const base = { stamp, label, items: [...items], ...(picked ? { picked: [...picked] } : {}) };
	if (said.do === "move") {
		const { position, rotation } = (said.by ?? {}) as Record<string, unknown>;
		return isNumbers(position, 3) && isNumbers(rotation, 9)
			? { do: "move", ...base, by: { position, rotation } }
			: null;
	}
	const { about, factor } = said;
	return said.do === "scale" && isNumbers(about, 3) && isNumber(factor, 1e6) && factor > 0
		? { do: "scale", ...base, about, factor }
		: null;
}

// -- doing it ------------------------------------------------------------------------------------

/** The queue took something else as its turn came: it waits for that, and looks again. */
const BUSY = "busy";
/** How often it looks again before it says so. */
const TRIES = 20;
/** And how long after, in milliseconds, where it waits for what is drawn there. */
const SOON = 60;
export type TreeWork = Extract<Work, { do: "delete" | "duplicate" | "insert" }>;
const MEANWHILE = "The place changed meanwhile. It is as it is now in both windows: do that again.";

export class BuiltThere {
	private readonly touched = new Map<string, Touched>();
	/** Each view's acts by their numbers, so that one that comes twice is done once. */
	private readonly known = new Map<string, Map<number, Promise<Did>>>();
	/** The last of each view's that was not done: what it did after that, not knowing, is not either. */
	private readonly refused = new Map<string, number>();
	/** One after another, as they came. */
	private line: Promise<unknown> = Promise.resolve();

	constructor(private readonly at: BuiltIn) {}

	/** Hears the place's changes, whoever makes them, until the returned function. */
	start(): () => void {
		return onPlaceServer((event) => this.touchedIn(event.project).heard(event));
	}
	private touchedIn(project: string): Touched {
		let one = this.touched.get(project);
		if (!one) {
			one = new Touched();
			this.touched.set(project, one);
		}
		return one;
	}

	act = ({ id }: Pick<Viewer, "id">, from: unknown): Did | Promise<Did> => {
		const { seq, heard, work: said } = (from ?? {}) as Partial<BuildAct>;
		if (!isRow(seq) || !isRow(heard)) return { ok: false, why: "It is not counted." };
		const known = this.known.get(id) ?? new Map<number, Promise<Did>>();
		this.known.set(id, known);
		const had = known.get(seq);
		if (had) return had;
		if (seq <= Math.max(0, ...known.keys())) return { ok: false, why: "It came too late." };
		const work = readWork(said);
		const done = this.line.then(async (): Promise<Did> => {
			if (!work) return { ok: false, why: "It is of a kind not known here." };
			if ((this.refused.get(id) ?? 0) > heard)
				return { ok: false, why: "What was done before it was not taken, so it was not either." };
			const off = this.at.buildOff();
			if (off !== null) return { ok: false, why: off };
			if (work.do === "step") return this.step(work.which);
			return work.do === "delete" || work.do === "duplicate" || work.do === "insert"
				? this.tree(id, work)
				: this.write(id, work);
		});
		const said_ = done.then(
			(did) => {
				// One that is asked about first is no refusal: nothing was shown for it.
				if (!did.ok && !did.asks) this.refused.set(id, seq);
				return did;
			},
			() => {
				this.refused.set(id, seq);
				return { ok: false, why: "The editor could not do that." };
			},
		);
		this.line = said_;
		known.set(seq, said_);
		for (const old of known.keys()) if (old <= seq - 64) known.delete(old);
		return said_;
	};

	/** Why something of `items`, as they were at `stamp`, is not to be changed after all; `named`, what it is called by. */
	private checkOf(
		view: string,
		stamp: string,
		items: readonly number[],
		named: readonly number[] = items,
	): () => string | null {
		const project = placeKeyAt(stamp);
		return () => {
			if (placeQueueBusy(project)) return BUSY;
			const other = this.touchedIn(project).since(stamp, view, this.at.rowsIn(items));
			if (other === null) return null;
			if (other === "place") return MEANWHILE;
			return named.length === 1
				? `${this.at.nameOf(named[0]) || "It"} was changed in the other window meanwhile, and is as left there.`
				: `Some of these ${named.length} were changed in the other window meanwhile. All are as left there.`;
		};
	}
	/** Why nothing of the place at `stamp` can be done here: another is out. */
	private elsewhere(stamp: string): Did | null {
		const now = this.at.stampNow();
		return now !== null && placeKeyAt(now) === placeKeyAt(stamp)
			? null
			: { ok: false, why: "Another place is open in the editor's window now." };
	}

	/** Deleted, duplicated or inserted, by DataModel's tree here (`placeElsewhere.ts`). */
	private async tree(view: string, work: TreeWork): Promise<Did> {
		const other = this.elsewhere(work.stamp);
		if (other) return other;
		const project = placeKeyAt(work.stamp);
		const { stamp } = work;
		const check = this.checkOf(view, stamp, work.do === "insert" ? [] : work.items);
		let did: Did & { behind?: boolean } = { ok: false };
		for (let tries = 0; tries < TRIES; tries++) {
			await placeSettled(project);
			did = await treeWork(
				work.do === "insert"
					? {
							...{ kind: "insert", stamp, check, className: work.className },
							parent: work.parent,
							spot: (size) => this.at.spotFrom(size, work),
						}
					: work.do === "delete"
						? { kind: "delete", stamp, check, items: work.items, agreed: work.agreed }
						: { kind: "duplicate", stamp, check, items: work.items, step: work.step },
			);
			if (did.stamp) this.touchedIn(project).own(did.stamp, view);
			if (did.behind) {
				// Numbered anew since for good, or its rows are only not drawn yet.
				if (check() === MEANWHILE) break;
				await new Promise((again) => setTimeout(again, SOON));
			} else if (did.why !== BUSY) break;
		}
		const { behind, ...answer } = did;
		if (behind) return { ok: false, why: MEANWHILE };
		return answer.ok || answer.asks ? answer : { ok: false, why: said(answer.why ?? null) };
	}

	private async write(view: string, work: Exclude<Work, { do: "step" } | TreeWork>): Promise<Did> {
		const project = placeKeyAt(work.stamp);
		const other = this.elsewhere(work.stamp);
		if (other) return other;
		const touched = this.touchedIn(project);
		const items = work.do === "handle" ? [work.index] : work.items;
		let why: string | null = null;
		// Asked with nothing between it and the queue: what is there then is all there is.
		const check = this.checkOf(view, work.stamp, items, work.do === "handle" ? items : work.picked);
		const asked = {
			...{ stamp: work.stamp, label: work.label, check },
			refused: (words: string) => {
				why = words;
			},
		};
		for (let tries = 0; tries < TRIES; tries++) {
			await placeSettled(project);
			why = null;
			const made = await this.at.carryOut(
				work.do === "handle"
					? {
							do: "edit",
							asked: {
								...{ ...asked, index: work.index, how: work.how },
								writes: writesOf(work.how, this.at.nameOf(work.index)),
							},
						}
					: work.do === "move"
						? {
								do: "move",
								asked: { ...asked, items: work.items, picked: work.picked, by: work.by },
							}
						: {
								do: "scale",
								asked: {
									...{ ...asked, items: work.items, picked: work.picked },
									...{ about: work.about, factor: work.factor },
								},
							},
			);
			if (made !== null) {
				touched.own(made, view);
				return { ok: true, stamp: made };
			}
			if (why !== BUSY) break;
		}
		return { ok: false, why: said(why) };
	}

	/** The last step of all there are, whoever made it. */
	private async step(which: Direction): Promise<Did> {
		const now = this.at.stampNow();
		if (now === null) return { ok: false, why: "No place is open." };
		const project = placeKeyAt(now);
		await placeSettled(project);
		if (!stepWaits(project, which)) return { ok: false, why: `There is nothing to ${which}.` };
		let refused = false;
		const stop = onPlaceServer((event) => {
			if (event.project === project && event.kind === "refused") refused = true;
		});
		try {
			stepPlace(which, false, true);
			await placeSettled(project);
		} finally {
			stop();
		}
		return refused
			? { ok: false, why: `The ${which} was not made. The editor's window says why.` }
			: { ok: true, stamp: this.at.stampNow() ?? undefined };
	}

	/** Those that look are these now: nothing is kept of one that left. */
	watched(views: readonly Pick<Viewer, "id">[]): void {
		for (const id of this.known.keys())
			if (!views.some((one) => one.id === id)) {
				this.known.delete(id);
				this.refused.delete(id);
			}
	}

	told(): BuildTold {
		return {
			off: this.at.buildOff(),
			undo: placeNext("undo")?.label ?? null,
			redo: placeNext("redo")?.label ?? null,
		};
	}
}

/** Why something was not done, as the other window says it. */
function said(why: string | null): string {
	if (why === null) return "It was not done.";
	if (why === BUSY) return "The editor's window is busy. Try again in a moment.";
	return /has changed\. Reload|still changing/.test(why) ? MEANWHILE : why;
}
