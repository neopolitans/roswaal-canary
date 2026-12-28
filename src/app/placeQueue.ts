/**
 * The place's undo, redo, drags and Properties' edits, sent in the order
 * they were asked for.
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

import { errorMessage } from "../core/errorMessage.js";
import type { PlaceInstanceChange } from "./api.js";
import { notePlaceShown } from "./editTimings.js";
import {
	applied,
	continued,
	type Direction,
	historyOf,
	type PlaceStep,
	recorded,
	setHistory,
	setRedosWaiting,
	setStepsAhead,
	setWorked,
	stepsChanged,
	taken,
	undoSteps,
	unfolded,
} from "./placeHistory.js";
import { joinVersions, newVersion, type StepVersions } from "./placeVersions.js";
import { lineOf, stepped, stepTime } from "./stepOrder.js";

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
	if (step.kind === "instances") return true;
	// A scale, or its values put back, changes values alone, as a move does.
	if (step.change.kind === "scale" || step.change.kind === "values") return false;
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
	show(kept: unknown, sure: boolean, versions?: StepVersions): unknown | null;
	/**
	 * Puts any other step on screen by what the view kept of the scenes on
	 * either side of it, where what is on screen is the place it is taken at.
	 * Whether it did.
	 */
	step?(versions: StepVersions): boolean;
	/** What shows the way back from a step that was not shown. */
	back(kept: unknown): unknown;
}

let predictor: Predictor | null = null;

/** The 3D view's way to show a move at once, while there is one. */
export function setPlacePredictor(given: Predictor | null): void {
	predictor = given;
}

/**
 * The places on either side of each step. Known of a step made here; the
 * same however often it is undone and made again.
 */
const versionsBy = new WeakMap<PlaceStep, StepVersions>();

/** What the view kept beside each step. Not part of the step: a history's size is its steps'. */
const keptBy = new WeakMap<PlaceStep, unknown>();

/** The most steps sent as one change. */
const TOGETHER = 100;

/** Whether a step can be sent with others: it puts back values alone, whatever they are of. */
export function sentTogether(step: PlaceStep): boolean {
	if (step.kind === "property") return step.property !== "Name";
	return (
		step.kind === "instance" && (step.change.kind === "frames" || step.change.kind === "values")
	);
}

/** What a step's request answers: the place's version, and the step that undoes it. */
export interface StepSent {
	stamp: string;
	inverse: PlaceStep | null;
	/** Run once the history holds the answer: what follows it on screen. */
	after?: () => void;
}

export interface StepHow {
	/** All that was put in the place at once is undone at once, and not the last of it alone: see `InParts`. */
	whole?: boolean;
	/** The place's version as the asker has it, for a history that holds none. */
	stamp: () => string | null;
	/** Sends `step` against `stamp`. */
	send: (stamp: string, step: PlaceStep) => Promise<StepSent>;
	/**
	 * Sends several against `stamp` as one change: undos, or redos, waiting
	 * together, in the order they were asked for. All are made or none.
	 * `inverses` is what undoes each. Null where one of them must be sent
	 * alone, and nothing was changed.
	 */
	sendAll?: (
		stamp: string,
		steps: readonly PlaceStep[],
	) => Promise<{ stamp: string; inverses: (PlaceStep | null)[]; after?: () => void } | null>;
	/**
	 * The step is in the 3D view ahead of its answer, a move shown from what
	 * the view kept: said as it is asked for, so what follows a step on screen
	 * (the parts it moved, picked) need not wait for the place either. Not
	 * said of a step whose own request is not answered yet, which there is no
	 * step to give for.
	 */
	shown?: (step: PlaceStep) => void;
	/** The step was made. */
	done?: (step: PlaceStep) => void;
	/**
	 * It was refused: the history is as it was, and what was asked after it
	 * is let go. `behind` says what that was, for the notice: "1 undo after
	 * it was not made"; null with nothing behind.
	 */
	failed?: (err: unknown, behind: string | null) => void;
	/**
	 * Its turn came with no step to take: the history was emptied or changed
	 * under it. Nothing was sent, and what was asked after it is let go, as
	 * `behind` says. Not a failure of the place's, but said: a press that
	 * does nothing is otherwise one the place seems to have lost.
	 */
	dropped?: (behind: string | null) => void;
}

/**
 * A change that was not made (`queueChange`), in words for its asker's
 * notice.
 *
 * - `refused`: the host would not take it. `behind` says what was let go
 *   after it, if anything was.
 * - `changing`: not sent. A change before it may number the instances anew,
 *   and this one names its instance by the number on screen.
 * - `behind`: let go after another's refusal, whose own notice says so.
 */
export class PlaceRefusal extends Error {
	constructor(
		readonly reason: "refused" | "changing" | "behind",
		message: string,
		readonly behind: string | null = null,
	) {
		super(message);
	}
}

/** What a change not sent while the place was still changing says. */
const CHANGING = "The place was still changing.";

/** A refusal's words with what was let go after it: one notice for both. */
export function refusalText(err: unknown): string {
	const message = errorMessage(err);
	const behind = err instanceof PlaceRefusal ? err.behind : null;
	return behind ? `${message} ${behind[0].toUpperCase()}${behind.slice(1)}.` : message;
}

/** What a change's request answers: the place's version after it, and the step that undoes it. */
export interface ChangeSent {
	stamp: string;
	step: PlaceStep | null;
	/**
	 * The change carries on the step on top (a key press in a run on one
	 * property, see `continued`): no step of its own.
	 */
	joins?: boolean;
	/** Run once the history holds the answer: what follows it on screen. */
	after?: () => void;
}

export interface ChangeHow {
	/**
	 * A drag let go: the view as it was before it, which shows its undo at
	 * once. The 3D view shows a drag already; any other change it shows only
	 * once answered.
	 */
	kept?: unknown;
	/** The change may number the instances anew: a Name set. See `renumbers`. */
	renumbers?: boolean;
	/**
	 * A key press in a run on one field, as a slider's arrow keys make them:
	 * the field's `key`, and whether the asker takes this press for carrying
	 * on the one before it (`carries`: the same field, soon enough after).
	 * A run is one step to undo (`continued`), so its presses waiting here
	 * count as one: counted each, three presses offered three undos, the
	 * second found its step gone and was dropped with those behind it (the
	 * review of 18 Dec 2026). The answer's `joins` still decides what the
	 * history holds.
	 */
	run?: { key: string; carries: boolean };
	/**
	 * The version of the place the asker names its instance by: the one its
	 * panel or the 3D view shows. With nothing waiting, the change is sent
	 * against it, and the host refuses it if the place has moved on. Behind
	 * others, it is sent only while every answer since that version left the
	 * instances numbered as they were.
	 */
	at: string;
	/**
	 * Sends the change against `stamp`: `at`, or the version the answer
	 * before it gave. A change made in part (the first of several writes)
	 * answers with what was made; the refusal of the rest is the asker's to
	 * tell.
	 */
	send: (stamp: string) => Promise<ChangeSent>;
}

/** A step on a stack, or the one a request not yet answered will put there. */
interface Slot {
	/** Undefined until the request that makes it is answered; null, answered with nothing to undo it. */
	step: PlaceStep | null | undefined;
	move: boolean;
	/** See `renumbers`: what undoes a step is of its kind, so this holds for the answer to come. */
	renumbers: boolean;
	kept?: unknown;
	/** The place the step is taken at, and the one it leaves. */
	versions?: StepVersions;
}

type Job =
	| {
			kind: "step";
			which: Direction;
			takes: Slot;
			makes: Slot;
			shown: boolean;
			how: StepHow;
			/** When it was asked for: see stepOrder.ts. */
			at: number;
	  }
	| {
			kind: "change";
			makes: Slot;
			/**
			 * Taken for carrying on the step under it, a run's (`ChangeHow.run`):
			 * no step of its own to count. `makes` is then never on a stack.
			 */
			joins: boolean;
			/** On screen in the 3D view already: a drag. */
			shown: boolean;
			how: ChangeHow;
			/** When it was asked for: see stepOrder.ts. */
			at: number;
			settle: (stamp: string) => void;
			fail: (err: PlaceRefusal) => void;
	  };

interface Queue {
	/** In the order asked; the first is the one on its way. */
	jobs: Job[];
	running: boolean;
	/** How many of `jobs`, from the first, are on their way: more than one where steps are sent together. */
	sending: number;
	/**
	 * The versions the place has been at while changes have been on their
	 * way, back to the last answer that may have numbered the instances anew:
	 * an index read at any of them names the same instance now.
	 */
	same: Set<string>;
	/**
	 * The version the last answer gave, kept while the queue is idle: a change
	 * whose index was read at a version in `same` (one begun before a confirm
	 * dialog, say) is sent against this, not refused for a version the place
	 * has only moved on from by changes that kept the numbering. The host
	 * still refuses it if the place is no longer at this version.
	 */
	last: string | null;
	/** How many have been asked for, ever. */
	asked: number;
	idle: (() => void)[];
	/** The run the last answer here was a press of, and the step that undoes it; null after anything else. */
	ran: { key: string; step: PlaceStep } | null;
}

const queues = new Map<string, Queue>();

function queueOf(project: string): Queue {
	let q = queues.get(project);
	if (!q) {
		q = {
			jobs: [],
			running: false,
			sending: 1,
			same: new Set(),
			last: null,
			asked: 0,
			idle: [],
			ran: null,
		};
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
		versions: versionsBy.get(step),
	});
	const now = { undo: h.undo.map(slot), redo: h.redo.map(slot) };
	for (const job of queues.get(project)?.jobs ?? []) {
		if (job.kind === "change") {
			if (!job.joins) now.undo.push(job.makes);
			now.redo = [];
		} else {
			now[job.which].pop();
			now[other(job.which)].push(job.makes);
		}
	}
	return now;
}

/** The place once every request waiting is answered as asked; undefined where that is not known. */
function versionAhead(project: string): string | undefined {
	const last = queues.get(project)?.jobs.at(-1);
	if (!last) return historyOf(project).stamp ?? undefined;
	return last.makes.versions?.at;
}

/** Puts a slot's step on screen: a move by what the view kept beside it, any other by its versions. */
function shownNow(slot: Slot, sure: boolean): { back?: unknown } | null {
	if (!predictor) return null;
	if (slot.move && slot.kept !== undefined) {
		const back = predictor.show(slot.kept, sure, slot.versions);
		return back === null ? null : { back };
	}
	return slot.versions && predictor.step?.(slot.versions) ? {} : null;
}

setRedosWaiting(
	(project) =>
		queues.get(project)?.jobs.filter((job) => job.kind === "step" && job.which === "redo").length ??
		0,
);
setStepsAhead((project) => {
	const h = historyOf(project);
	let undo = h.undo.length;
	let redo = h.redo.length;
	for (const job of queues.get(project)?.jobs ?? []) {
		if (job.kind === "change") {
			if (!job.joins) undo++;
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

/**
 * Resolves once nothing waits for `project`'s place, those asked for while
 * this waited included: when the place is what the screen shows. Save,
 * Export and Revert read or replace the place whole, and each waits here
 * first. Asked for with changes still on their way, Save wrote the place
 * with only those answered so far in it -- or nothing, with none answered
 * yet -- and said it had saved (the review of 18 Dec 2026).
 *
 * `waiting` is told when there is something to wait for, to say so.
 */
export async function placeSettled(project: string, waiting?: () => void): Promise<void> {
	if (placeQueueBusy(project)) waiting?.();
	while (placeQueueBusy(project)) await placeQueueIdle(project);
}

/**
 * `placeSettled`, then the version to make a change of the place's whole at:
 * the last answer's where there were changes to wait for, else `shown`, the
 * version on screen. A menu opened before those changes were answered (the
 * Export menu's "Remove from the place…") is not then refused for its own.
 */
export async function settledStamp(project: string, shown: string): Promise<string> {
	const waited = placeQueueBusy(project);
	await placeSettled(project);
	return (waited ? historyOf(project).stamp : null) ?? shown;
}

/**
 * Whether an index read at `stamp` names the same instance at the version
 * the last answer gave: `stamp` is that version, or every answer since it
 * left the instances numbered as they were (`Queue.same`). The DataModel tree
 * stays at the version it last drew while values change under it, and asks
 * this before it picks a row by a number an answer gave.
 */
export function numberedAsAnswered(project: string, stamp: string): boolean {
	const at = historyOf(project).stamp;
	if (at === null) return false;
	if (stamp === at) return true;
	const q = queues.get(project);
	return q !== undefined && q.last === at && q.same.has(stamp);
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
 * - `refused`: one was not made, and those behind it were let go. `stamp` is
 *   the last version an answer gave before it, if any. With `ahead`, some of
 *   what was let go was on screen before its answer: what the view showed
 *   ahead of the place is to be let go too, and the place read again whole.
 */
export interface PlaceServerEvent {
	project: string;
	kind: "answered" | "settled" | "refused";
	stamp: string | null;
	ahead?: boolean;
	/**
	 * What undoes what was made, which names all it changed; null for a change
	 * made that nothing undoes. None of a change that changed nothing.
	 */
	undoes?: readonly (PlaceStep | null)[];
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

/** A change's turn came with the instances numbered anew since the version it names its own by: not sent. */
class Unsent extends Error {}

/** What was let go behind a refusal, in words: "2 undos and 1 change after it were not made". Null for nothing. */
function lostBehind(behind: readonly Job[]): string | null {
	const count = { undo: 0, redo: 0, change: 0 };
	for (const job of behind) count[job.kind === "step" ? job.which : "change"]++;
	const said = (["undo", "redo", "change"] as const)
		.filter((what) => count[what] > 0)
		.map((what) => `${count[what]} ${what}${count[what] > 1 ? "s" : ""}`);
	if (said.length === 0) return null;
	const list = said.length === 1 ? said[0] : `${said.slice(0, -1).join(", ")} and ${said.at(-1)}`;
	return `${list} after it ${behind.length === 1 ? "was" : "were"} not made`;
}

/**
 * A press that takes back the one before it, still waiting its turn: an undo
 * and a redo of one step leave the place as it was, so neither is sent (the
 * author, 24 Dec 2026). Pressed back and forth, only the first, on its way
 * already, and whatever is left at the end reach the place. A move shown
 * ahead is shown back; where it cannot be, both are sent as asked.
 */
function cancelled(q: Queue, which: Direction): boolean {
	const last = q.jobs.at(-1);
	// What is on its way has its answer to come, whatever is asked now.
	if (q.jobs.length <= q.sending || last?.kind !== "step" || last.which === which) return false;
	if (last.shown) {
		const from = performance.now();
		const sure = q.jobs.slice(0, -1).every((job) => job.shown);
		if (!shownNow(last.makes, sure)) return false;
		notePlaceShown(which, performance.now() - from);
	}
	q.jobs.pop();
	q.asked++;
	stepsChanged();
	return true;
}

/** What is on top of `project`'s undo stack as the steps it is of. Answers whether it was several. */
function unfold(project: string): boolean {
	const history = unfolded(historyOf(project));
	if (history) setHistory(project, history);
	return history !== null;
}

/**
 * Takes the step on top of `which` stack: shown at once where it is a move
 * the view kept, and sent in its turn. False with no step to take.
 */
export function queueStep(project: string, which: Direction, how: StepHow): boolean {
	const q = queueOf(project);
	if (cancelled(q, which)) return true;
	if (which === "undo" && !how.whole && q.jobs.length === 0) unfold(project);
	const takes = ahead(project)[which].at(-1);
	if (!takes) return false;
	const makes: Slot = {
		step: undefined,
		move: takes.move,
		renumbers: takes.renumbers,
		...(takes.versions ? { versions: { at: takes.versions.to, to: takes.versions.at } } : {}),
	};
	const waiting = q.jobs.filter((job) => !job.shown);
	const from = performance.now();
	const now = waiting.some((job) => job.makes.renumbers)
		? null
		: shownNow(takes, waiting.length === 0);
	const shown = now !== null;
	if (shown) {
		if (now.back !== undefined) makes.kept = now.back;
		notePlaceShown(which, performance.now() - from);
	} else if (takes.move && takes.kept !== undefined && predictor)
		makes.kept = predictor.back(takes.kept);
	q.jobs.push({ kind: "step", which, takes, makes, shown, how, at: stepTime() });
	q.asked++;
	stepsChanged();
	if (shown && takes.step) how.shown?.(takes.step);
	void pump(project);
	return true;
}

/**
 * A change made here -- a drag let go, a value set in Properties -- sent in
 * its turn. Resolves to the place's version once made. Rejects with a
 * `PlaceRefusal` when it was not: refused by the host; let go behind
 * another's refusal; or not sent, because a change before it may number the
 * instances anew and this one names its instance by the number on screen
 * (`ChangeHow.at`).
 */
export function queueChange(project: string, how: ChangeHow): Promise<string> {
	const q = queueOf(project);
	if (q.jobs.some((job) => job.makes.renumbers))
		return Promise.reject(new PlaceRefusal("changing", CHANGING));
	const drag = how.kept !== undefined;
	// A press that carries on a run: behind another of it still waiting, or
	// on the step the last answer left on top, while that is still on top.
	const last = q.jobs.at(-1);
	const key = how.run?.carries ? how.run.key : undefined;
	const joins =
		key !== undefined &&
		(last
			? last.kind === "change" && last.how.run?.key === key
			: q.ran?.key === key && q.ran.step === historyOf(project).undo.at(-1));
	const to = versionAhead(project) ?? how.at;
	return new Promise((settle, fail) => {
		q.jobs.push({
			kind: "change",
			joins,
			makes: {
				versions: { at: newVersion(), to },
				step: undefined,
				move: drag,
				renumbers: how.renumbers === true,
				kept: how.kept,
			},
			shown: drag,
			how,
			at: stepTime(),
			settle,
			fail,
		});
		q.asked++;
		stepsChanged();
		void pump(project);
	});
}

/** The most versions `same` holds: past it, only the last answer's is held. */
const SAME_HELD = 256;

/** `stamp` answered: in `same` with those before it, or alone where the change may have numbered the instances anew. */
function answeredAt(q: Queue, stamp: string, renumbered: boolean): void {
	if (renumbered || q.same.size >= SAME_HELD) q.same.clear();
	q.same.add(stamp);
	q.last = stamp;
}

/**
 * The steps at the front of the queue to send as one: those one way, each
 * the next the history holds, that put back values alone. One is none.
 */
function runOf(project: string, q: Queue): PlaceStep[] {
	const first = q.jobs[0];
	if (first.kind !== "step" || !first.how.sendAll) return [];
	const run: PlaceStep[] = [];
	let history = historyOf(project);
	for (const job of q.jobs) {
		if (job.kind !== "step" || job.which !== first.which || run.length >= TOGETHER) break;
		const next = taken(history, job.which);
		if (!next || (job.takes.step !== undefined && next.step !== job.takes.step)) break;
		if (!sentTogether(next.step)) break;
		run.push(next.step);
		history = next.rest;
	}
	return run.length > 1 ? run : [];
}

/** One step answered: on the other stack, with what the view kept of it and the places either side. */
function stepMade(project: string, q: Queue, inverse: PlaceStep | null, stamp: string): void {
	const job = q.jobs.shift();
	const next = job?.kind === "step" ? taken(historyOf(project), job.which) : null;
	if (job?.kind !== "step" || !next) return;
	job.makes.step = inverse;
	if (inverse && job.makes.kept !== undefined) keptBy.set(inverse, job.makes.kept);
	if (inverse && job.makes.versions) versionsBy.set(inverse, job.makes.versions);
	// Something new was done since it was asked for: that leaves nothing to redo.
	const late = job.which === "undo" && lineOf(project).worked > job.at;
	setHistory(project, applied(next.rest, job.which, late ? null : inverse, stamp, job.at));
}

async function pump(project: string): Promise<void> {
	const q = queueOf(project);
	if (q.running) return;
	q.running = true;
	/** The version the last answer gave, for the request behind it. */
	let chained: string | null = null;
	/** How many at the front are to be sent alone, one of them refused to go with others. */
	let alone = 0;
	while (q.jobs.length > 0) {
		const job = q.jobs[0];
		q.sending = 1;
		let after: () => void;
		let refused: { ahead: boolean } | null = null;
		let undoes: readonly (PlaceStep | null)[] = [];
		try {
			if (job.kind === "change") {
				if (chained === null) {
					if (q.last !== null && q.same.has(job.how.at)) chained = q.last;
					else q.same = new Set([job.how.at]);
				} else if (!q.same.has(job.how.at)) throw new Unsent();
				const against = chained ?? job.how.at;
				const sent = await job.how.send(against);
				if (sent.step || sent.stamp !== against) undoes = [sent.step];
				answeredAt(q, sent.stamp, job.makes.renumbers);
				chained = sent.stamp;
				if (sent.step && job.makes.kept !== undefined) keptBy.set(sent.step, job.makes.kept);
				q.jobs.shift();
				const made = job.makes.versions;
				if (made) joinVersions(made.at, sent.stamp);
				// A run's step still goes back to before its first press.
				const under = sent.joins ? historyOf(project).undo.at(-1) : undefined;
				const first = under && versionsBy.get(under);
				const record = sent.joins ? continued : recorded;
				// Asked for what the place holds already: nothing changed, and nothing to undo.
				if (!sent.step && sent.stamp === against) stepsChanged();
				else setWorked(project, record(historyOf(project), sent.step, sent.stamp), job.at);
				if (sent.step && historyOf(project).undo.at(-1) === sent.step) stepped(sent.step, job.at);
				const top = sent.step && historyOf(project).undo.at(-1);
				if (top && made) {
					if (top !== under) versionsBy.set(top, made);
					else if (first) versionsBy.set(top, { at: made.at, to: first.to });
					else versionsBy.delete(top);
				}
				// The step that undoes it now: its own, or the one it carried on.
				job.makes.step = sent.step && (historyOf(project).undo.at(-1) ?? null);
				q.ran =
					job.how.run && job.makes.step ? { key: job.how.run.key, step: job.makes.step } : null;
				after = () => {
					sent.after?.();
					job.settle(sent.stamp);
				};
			} else {
				const met = taken(historyOf(project), job.which);
				if (!met || (job.takes.step !== undefined && met.step !== job.takes.step))
					throw new Outdated();
				// Asked for before what it takes was answered: only now is that seen to be several.
				if (job.which === "undo" && !job.how.whole && unfold(project))
					for (const each of q.jobs)
						if (each.kind === "step" && each.which === "undo") each.takes.step = undefined;
				const history = historyOf(project);
				const next = taken(history, job.which) ?? met;
				const stamp: string | null = chained ?? history.stamp ?? job.how.stamp();
				if (!stamp) throw new Error("The place is not open.");
				if (chained === null && stamp !== q.last) q.same = new Set([stamp]);
				q.ran = null;
				const run = alone > 0 ? [] : runOf(project, q);
				q.sending = Math.max(1, run.length);
				const all: Awaited<ReturnType<NonNullable<StepHow["sendAll"]>>> | undefined =
					run.length > 0 ? await job.how.sendAll?.(stamp, run) : null;
				if (run.length > 0 && !all) {
					alone = run.length;
					q.sending = 1;
				}
				if (alone > 0) alone--;
				const one: StepSent | null = all ? null : await job.how.send(stamp, next.step);
				const steps = all ? run : [next.step];
				const inverses = all?.inverses ?? [one?.inverse ?? null];
				undoes = inverses;
				const sent = (all ?? one) as { stamp: string; after?: () => void };
				answeredAt(q, sent.stamp, job.makes.renumbers);
				chained = sent.stamp;
				// The place as the last of them leaves it: those between were never written.
				const left = q.jobs[steps.length - 1].makes.versions;
				if (left) joinVersions(left.at, sent.stamp);
				steps.forEach((_, i) => {
					stepMade(project, q, inverses[i] ?? null, sent.stamp);
				});
				after = () => {
					sent.after?.();
					// Said once, of the last: the place is as that one leaves it.
					job.how.done?.(steps[steps.length - 1]);
				};
			}
		} catch (err) {
			// Refused: the history is as the last answer left it, and what was
			// asked behind this would meet a place that is not the one it expects.
			const letGo = q.jobs.splice(0);
			q.same.clear();
			q.last = null;
			const behind = letGo.filter((each) => each !== job);
			const lost = lostBehind(behind);
			q.ran = null;
			stepsChanged();
			after = () => {
				if (job.kind === "step") {
					if (err instanceof Outdated) job.how.dropped?.(lost);
					else job.how.failed?.(err, lost);
				} else if (err instanceof Unsent) job.fail(new PlaceRefusal("changing", CHANGING, lost));
				else job.fail(new PlaceRefusal("refused", errorMessage(err), lost));
				// Those behind it, each told: the notice above has said what they were.
				for (const each of behind)
					if (each.kind === "change")
						each.fail(new PlaceRefusal("behind", "A change before it was not made."));
			};
			refused = { ahead: job.shown || behind.some((each) => each.shown) };
		}
		// What follows an answer on screen is the asker's: a fault in it is its
		// own, said as one, and the requests behind still go out.
		try {
			after();
		} catch (err) {
			queueMicrotask(() => {
				throw err;
			});
		}
		if (refused) say({ project, kind: "refused", stamp: chained, ahead: refused.ahead });
		else say({ project, kind: q.jobs.length > 0 ? "answered" : "settled", stamp: chained, undoes });
		if (refused) chained = null;
	}
	q.running = false;
	for (const resolve of q.idle.splice(0)) resolve();
}

/**
 * `undoSteps` once nothing waits for `project`'s place: how the Export menu
 * takes back a removal it made. Its requests then follow those asked before
 * it, against the version the last of them left.
 */
export async function undoStepsInTurn(
	project: string,
	steps: readonly (PlaceStep | null)[],
	send: (
		stamp: string,
		change: PlaceInstanceChange,
	) => Promise<{ stamp: string; undo?: PlaceInstanceChange }>,
): Promise<{ undone: number; stamp: string | null }> {
	await placeQueueIdle(project);
	return undoSteps(project, steps, send);
}
