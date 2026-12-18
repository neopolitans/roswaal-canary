/**
 * The place's undo, redo and drags, sent in the order they were asked for.
 *
 * An undo used to show nothing until its answer came, and a press while one
 * was on its way was dropped: undoing a drag of 620 parts took 90 to 125 ms
 * to come back on an A12X iPad, and the scene after it 35 to 65 more (the
 * author, 18 Dec 2026). Here each press is taken at once. Its request waits
 * its turn behind those asked before it and goes out against the version the
 * answer before it gave, so the place meets each step as the history expects
 * (placeHistory.ts).
 *
 * A step that moves parts whole -- a drag undone or redone -- is shown in the
 * 3D view as it is asked for, from what the view kept beside it (`Predictor`).
 * The place still decides. The history changes only as answers arrive; the
 * view takes the place's own scene once the last has (`onPlaceServer`); and
 * a step refused lets go of every step behind it, leaves the history as the
 * last answer left it, and has the view read the place again whole.
 *
 * A move is not shown behind a step still waiting that may number the
 * instances anew (an instance added, deleted, moved or renamed back): the
 * view names the parts to move by their numbers as the place will have them,
 * which are not yet the ones on screen. It then waits for its answer, as
 * that step does.
 */

import { notePlaceShown } from "./editTimings.js";
import {
	applied,
	type Direction,
	historyOf,
	type PlaceStep,
	recorded,
	setHistory,
	setStepsAhead,
	stepsChanged,
	taken,
} from "./placeHistory.js";

/** Whether a step moves parts and Models whole: a drag, or one put back. */
export function isMove(step: PlaceStep): boolean {
	return (
		step.kind === "instance" && (step.change.kind === "transform" || step.change.kind === "frames")
	);
}

/** Whether a step may leave the place's instances numbered otherwise: any change to the tree, or to a Name. */
export function renumbers(step: PlaceStep): boolean {
	if (step.kind === "property") return step.property === "Name";
	if (step.kind === "group") return step.steps.some((each) => each.property === "Name");
	return !isMove(step);
}

/**
 * Shows a move in the 3D view before the place answers. `kept` is the view's
 * own, held beside a step: what the step moves, and how.
 */
export interface Predictor {
	/**
	 * Puts the step on screen, and answers what shows the way back; null when
	 * it could not, and the step then waits for its answer as any other.
	 * `sure`: everything asked before it is on screen too, so what the view
	 * holds now is the picture to come back to.
	 */
	show(kept: unknown, sure: boolean): unknown | null;
	/** What shows the way back from a step that was not shown. */
	back(kept: unknown): unknown;
}

let predictor: Predictor | null = null;

/** The 3D view's way to show a move at once, while there is one. */
export function setPlacePredictor(given: Predictor | null): void {
	predictor = given;
}

/** What the view kept beside each step. Not part of the step: a history's size is its steps'. */
const keptBy = new WeakMap<PlaceStep, unknown>();

/** What a step's request answers: the place's version, and the step that undoes it. */
export interface StepSent {
	stamp: string;
	inverse: PlaceStep | null;
	/** Run once the history holds the answer: what follows it on screen. */
	after?: () => void;
}

export interface StepHow {
	/** The place's version as the asker has it, for a history that holds none. */
	stamp: () => string | null;
	/** Sends `step` against `stamp`. */
	send: (stamp: string, step: PlaceStep) => Promise<StepSent>;
	/** The step was made. */
	done?: (step: PlaceStep) => void;
	/** It was refused: the history is as it was, and the steps asked after it are let go. */
	failed?: (err: unknown) => void;
}

export interface ChangeHow {
	/** The view as it was before the change, which shows its undo at once. */
	kept?: unknown;
	/**
	 * Sends the change against `stamp`: the version the answer before it
	 * gave, or null with none before it, where the asker's own is the one.
	 * Answers the place's version after it and the step that undoes it.
	 */
	send: (stamp: string | null) => Promise<{ stamp: string; step: PlaceStep | null }>;
}

/** A step on a stack, or the one a request not yet answered will put there. */
interface Slot {
	/** Undefined until the request that makes it is answered; null, answered with nothing to undo it. */
	step: PlaceStep | null | undefined;
	move: boolean;
	/** See `renumbers`: what undoes a step is of its kind, so this holds for the answer to come. */
	renumbers: boolean;
	kept?: unknown;
}

type Job =
	| { kind: "step"; which: Direction; takes: Slot; makes: Slot; shown: boolean; how: StepHow }
	| {
			kind: "change";
			makes: Slot;
			how: ChangeHow;
			settle: (stamp: string | null) => void;
			fail: (err: unknown) => void;
	  };

interface Queue {
	/** In the order asked; the first is the one on its way. */
	jobs: Job[];
	running: boolean;
	/** How many have been asked for, ever. */
	asked: number;
	idle: (() => void)[];
}

const queues = new Map<string, Queue>();

function queueOf(project: string): Queue {
	let q = queues.get(project);
	if (!q) {
		q = { jobs: [], running: false, asked: 0, idle: [] };
		queues.set(project, q);
	}
	return q;
}

const other = (which: Direction): Direction => (which === "undo" ? "redo" : "undo");

/** The stacks as they will be once every request waiting is answered as asked. */
function ahead(project: string): Record<Direction, Slot[]> {
	const h = historyOf(project);
	const slot = (step: PlaceStep): Slot => ({
		step,
		move: isMove(step),
		renumbers: renumbers(step),
		kept: keptBy.get(step),
	});
	const now = { undo: h.undo.map(slot), redo: h.redo.map(slot) };
	for (const job of queues.get(project)?.jobs ?? []) {
		if (job.kind === "change") {
			now.undo.push(job.makes);
			now.redo = [];
		} else {
			now[job.which].pop();
			now[other(job.which)].push(job.makes);
		}
	}
	return now;
}

setStepsAhead((project) => {
	const h = historyOf(project);
	let undo = h.undo.length;
	let redo = h.redo.length;
	for (const job of queues.get(project)?.jobs ?? []) {
		if (job.kind === "change") {
			undo++;
			redo = 0;
		} else if (job.which === "undo") {
			undo--;
			redo++;
		} else {
			redo--;
			undo++;
		}
	}
	return [Math.max(0, undo), Math.max(0, redo)];
});

/** Whether a request to `project`'s place is waiting or on its way. */
export function placeQueueBusy(project: string): boolean {
	return (queues.get(project)?.jobs.length ?? 0) > 0;
}

/**
 * How many changes have been queued for `project`'s place so far: a reading
 * of the place begun at one count and finished at another is of a place that
 * a change shown since has moved on from.
 */
export function placeQueueAsked(project: string): number {
	return queues.get(project)?.asked ?? 0;
}

/** Resolves once nothing waits for `project`'s place: at once with nothing waiting. */
export function placeQueueIdle(project: string): Promise<void> {
	const q = queues.get(project);
	if (!q || q.jobs.length === 0) return Promise.resolve();
	return new Promise((resolve) => q.idle.push(resolve));
}

/** Whether there is a step to take `which` way, those asked for already counted as taken. */
export function stepWaits(project: string, which: Direction): boolean {
	return ahead(project)[which].length > 0;
}

/**
 * What the place's answers mean for whoever draws it.
 *
 * - `answered`: a change was made, and others wait behind it. The view shows
 *   them already, so the place between two of them is not drawn.
 * - `settled`: made, and nothing waits. The place at `stamp` is what to draw.
 * - `refused`: one was not made, and those behind it were let go. What the
 *   view showed ahead of the place is to be let go too: read it again whole.
 */
export interface PlaceServerEvent {
	project: string;
	kind: "answered" | "settled" | "refused";
	stamp: string | null;
}

const heard = new Set<(event: PlaceServerEvent) => void>();

/** Hears each answer to a queued change; returns the way to stop. */
export function onPlaceServer(listener: (event: PlaceServerEvent) => void): () => void {
	heard.add(listener);
	return () => heard.delete(listener);
}

function say(event: PlaceServerEvent): void {
	for (const listener of heard) listener(event);
}

/** The history under a step waiting was emptied or changed by something else: there is nothing to send. */
class Outdated extends Error {}

/**
 * Takes the step on top of `which` stack: shown at once where it is a move
 * the view kept, and sent in its turn. False with no step to take.
 */
export function queueStep(project: string, which: Direction, how: StepHow): boolean {
	const q = queueOf(project);
	const takes = ahead(project)[which].at(-1);
	if (!takes) return false;
	const makes: Slot = { step: undefined, move: takes.move, renumbers: takes.renumbers };
	let shown = false;
	if (takes.move && takes.kept !== undefined && predictor) {
		const waiting = q.jobs.filter((job) => job.kind === "step" && !job.shown);
		const from = performance.now();
		const back = waiting.some((job) => job.makes.renumbers)
			? null
			: predictor.show(takes.kept, waiting.length === 0);
		if (back !== null) {
			shown = true;
			makes.kept = back;
			notePlaceShown(which, performance.now() - from);
		} else makes.kept = predictor.back(takes.kept);
	}
	q.jobs.push({ kind: "step", which, takes, makes, shown, how });
	q.asked++;
	stepsChanged();
	void pump(project);
	return true;
}

/**
 * A change the view has already shown -- a drag let go -- sent in its turn.
 * Resolves to the place's version once made; to null when it was not sent:
 * a step before it was refused, or one waiting may number the instances
 * anew under the change. Rejects when it was refused.
 */
export function queueChange(project: string, how: ChangeHow): Promise<string | null> {
	const q = queueOf(project);
	if (q.jobs.some((job) => job.makes.renumbers)) return Promise.resolve(null);
	return new Promise((settle, fail) => {
		q.jobs.push({
			kind: "change",
			makes: { step: undefined, move: true, renumbers: false, kept: how.kept },
			how,
			settle,
			fail,
		});
		q.asked++;
		stepsChanged();
		void pump(project);
	});
}

async function pump(project: string): Promise<void> {
	const q = queueOf(project);
	if (q.running) return;
	q.running = true;
	/** The version the last answer gave, for the request behind it. */
	let chained: string | null = null;
	while (q.jobs.length > 0) {
		const job = q.jobs[0];
		let after: () => void;
		try {
			if (job.kind === "change") {
				const sent = await job.how.send(chained);
				chained = sent.stamp;
				job.makes.step = sent.step;
				if (sent.step && job.makes.kept !== undefined) keptBy.set(sent.step, job.makes.kept);
				q.jobs.shift();
				setHistory(project, recorded(historyOf(project), sent.step, sent.stamp));
				after = () => job.settle(sent.stamp);
			} else {
				const history = historyOf(project);
				const next = taken(history, job.which);
				if (!next || (job.takes.step !== undefined && next.step !== job.takes.step))
					throw new Outdated();
				const stamp = chained ?? history.stamp ?? job.how.stamp();
				if (!stamp) throw new Error("The place is not open.");
				const sent = await job.how.send(stamp, next.step);
				chained = sent.stamp;
				job.makes.step = sent.inverse;
				if (sent.inverse && job.makes.kept !== undefined) keptBy.set(sent.inverse, job.makes.kept);
				q.jobs.shift();
				setHistory(project, applied(next.rest, job.which, sent.inverse, sent.stamp));
				after = () => {
					sent.after?.();
					job.how.done?.(next.step);
				};
			}
		} catch (err) {
			// Refused: the history is as the last answer left it, and what was
			// asked behind this would meet a place that is not the one it expects.
			const behind = q.jobs.splice(0).filter((each) => each !== job);
			stepsChanged();
			for (const each of behind) if (each.kind === "change") each.settle(null);
			after = () => {
				if (job.kind === "change") job.fail(err);
				else if (!(err instanceof Outdated)) job.how.failed?.(err);
			};
			chained = null;
		}
		const made = chained;
		// What follows an answer on screen is the asker's: a fault in it is its
		// own, said as one, and the requests behind still go out.
		try {
			after();
		} catch (err) {
			queueMicrotask(() => {
				throw err;
			});
		}
		say({
			project,
			kind: made === null ? "refused" : q.jobs.length > 0 ? "answered" : "settled",
			stamp: made,
		});
	}
	q.running = false;
	for (const resolve of q.idle.splice(0)) resolve();
}
