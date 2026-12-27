/**
 * The page's queue of changes to the place (placeQueue.ts): undo, redo and
 * drags taken as they are asked for and sent one at a time, each against the
 * version the answer before it gave; a move shown in the 3D view at once from
 * what the view kept; a refusal part-way; and moves mixed with steps that
 * wait for their answers.
 */

import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { notePlaceShown, onPlaceRequest } from "../src/app/editTimings.js";
import {
	EMPTY,
	historyOf,
	type PlaceStep,
	placeSteps,
	recorded,
	seen,
	setHistory,
	setPlaceStepper,
} from "../src/app/placeHistory.js";
import {
	isMove,
	numberedAsAnswered,
	onPlaceServer,
	PlaceRefusal,
	type PlaceServerEvent,
	placeQueueAsked,
	placeQueueBusy,
	placeQueueIdle,
	placeSettled,
	queueChange,
	queueStep,
	refusalText,
	renumbers,
	type StepHow,
	setPlacePredictor,
	settledStamp,
	stepWaits,
	undoStepsInTurn,
} from "../src/app/placeQueue.js";

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** A drag's undo: frames put back. `label` tells one from another. */
const move = (label: string): PlaceStep => ({
	kind: "instance",
	change: {
		kind: "frames",
		index: 4,
		sets: [{ index: 4, property: "CFrame", position: [0, 0, 0], rotation: IDENTITY }],
	},
	label,
});

/** A property put back: a step that is not a move. */
const edit = (label: string): PlaceStep => ({
	kind: "property",
	index: 3,
	property: "Transparency",
	raw: { type: "Float32", value: 0 },
	label,
});

/** A name put back, which sorts its instance elsewhere: every index after it may be another's. */
const rename = (label: string): PlaceStep => ({ ...edit(label), property: "Name" }) as PlaceStep;

let seq = 0;
/** A project of its own for each test: the queue and the history are kept by project. */
const project = () => `queue-test-${++seq}`;

/**
 * The place as a host keeps it: one version at a time, a change against any
 * other refused, one request at a time. Each answer names a new version and
 * the step that undoes the one sent, labelled `~` and the label it undoes.
 * `hold` keeps every answer back until `release` lets the next one go.
 */
function host(
	first: string,
	options: { hold?: boolean; refuse?: (label: string) => boolean } = {},
) {
	let stamp = first;
	let n = 0;
	let inFlight = 0;
	const sent: { against: string; label: string }[] = [];
	const gates: (() => void)[] = [];
	const wait = () =>
		options.hold ? new Promise<void>((resolve) => gates.push(resolve)) : Promise.resolve();
	const take = async (against: string, label: string) => {
		expect(inFlight, "one request at a time").toBe(0);
		inFlight++;
		sent.push({ against, label });
		await wait();
		inFlight--;
		if (against !== stamp) throw new Error("The place file has changed. Reload it.");
		if (options.refuse?.(label)) throw new Error(`${label} is not as it was.`);
		stamp = `${first}.${++n}`;
		return stamp;
	};
	const done: string[] = [];
	const failed: string[] = [];
	const how: StepHow = {
		stamp: () => stamp,
		send: async (against, step) => {
			const now = await take(against, step.label);
			return { stamp: now, inverse: { ...step, label: `~${step.label}` } };
		},
		done: (step) => done.push(step.label),
		failed: (err, behind) =>
			failed.push(behind ? `${(err as Error).message} [${behind}]` : (err as Error).message),
	};
	return {
		how,
		sent,
		done,
		failed,
		take,
		stamp: () => stamp,
		/** Lets the request on its way be answered, and waits for what follows it. */
		release: async () => {
			gates.shift()?.();
			await settle();
		},
	};
}

/**
 * How a change ended, where it was not made: why, in what words, and what
 * was let go after it. Null where it was made.
 */
const refusal = (change: Promise<unknown>) =>
	change.then(
		() => null,
		(err: unknown) =>
			err instanceof PlaceRefusal
				? { reason: err.reason, message: err.message, behind: err.behind }
				: { reason: "thrown", message: String(err), behind: null },
	);

/** How many steps each way `key` offers, those asked for counted as taken. */
const placeStepsOf = (key: string) => {
	setPlaceStepper({ project: () => key, step: () => undefined });
	return placeSteps();
};

/** The page's turn: what an answer set going has run. */
const settle = async () => {
	for (let i = 0; i < 20; i++) await Promise.resolve();
};

/** A history of `steps` made in order, from version `stamp`. */
function made(key: string, stamp: string, steps: PlaceStep[]): void {
	let h = seen(EMPTY, stamp);
	for (const step of steps) h = recorded(h, step, stamp);
	setHistory(key, h);
}

/**
 * The 3D view, as the queue sees it: it shows what it is given, and answers
 * what it showed before. `sure` has whether each was shown with everything
 * before it on screen.
 */
function view() {
	let showing = "now";
	const shown: string[] = [];
	const sure: boolean[] = [];
	setPlacePredictor({
		show: (kept, certain) => {
			const back = showing;
			showing = String(kept);
			shown.push(showing);
			sure.push(certain);
			return back;
		},
		back: (kept) => `back from ${String(kept)}`,
	});
	return { shown, sure, showing: () => showing };
}

function events(key: string) {
	const heard: PlaceServerEvent[] = [];
	const stop = onPlaceServer((event) => {
		if (event.project === key) heard.push(event);
	});
	return { heard, kinds: () => heard.map((e) => e.kind), stop };
}

afterEach(() => {
	setPlacePredictor(null);
	setPlaceStepper(null);
});

describe("the place's queue of changes", () => {
	it("tells a move from any other step", () => {
		expect(isMove(move("a"))).toBe(true);
		expect(isMove({ ...move("a"), change: { kind: "delete", index: 2 } } as PlaceStep)).toBe(false);
		expect(isMove(edit("a"))).toBe(false);
		// And a step that may number the instances anew from one that cannot.
		expect(renumbers(move("a"))).toBe(false);
		expect(renumbers(edit("a"))).toBe(false);
		expect(renumbers(rename("a"))).toBe(true);
		expect(renumbers({ ...move("a"), change: { kind: "delete", index: 2 } } as PlaceStep)).toBe(
			true,
		);
		expect(
			renumbers({
				kind: "group",
				label: "g",
				steps: [edit("a"), rename("b")] as Extract<PlaceStep, { kind: "property" }>[],
			}),
		).toBe(true);
	});

	it("takes five presses at once and sends them one at a time, in order, each against the version before it", async () => {
		const key = project();
		const place = host("v", { hold: true });
		made(key, "v", [edit("a"), edit("b"), edit("c"), edit("d"), edit("e")]);
		setPlaceStepper({ project: () => key, step: () => undefined });
		const { heard, kinds, stop } = events(key);
		for (let i = 0; i < 5; i++) expect(queueStep(key, "undo", place.how)).toBe(true);
		// Counted as taken before any is answered: Redo is there to press, and there is no sixth.
		expect(placeSteps()).toBe("0|5");
		expect(queueStep(key, "undo", place.how)).toBe(false);
		expect(stepWaits(key, "undo")).toBe(false);
		expect(placeQueueBusy(key)).toBe(true);
		expect(placeQueueAsked(key)).toBe(5);
		// Only the first has gone out, and the history is as the place still is.
		expect(place.sent).toEqual([{ against: "v", label: "e" }]);
		expect(historyOf(key).undo).toHaveLength(5);
		for (let i = 0; i < 5; i++) await place.release();
		expect(place.sent).toEqual([
			{ against: "v", label: "e" },
			{ against: "v.1", label: "d" },
			{ against: "v.2", label: "c" },
			{ against: "v.3", label: "b" },
			{ against: "v.4", label: "a" },
		]);
		expect(place.done).toEqual(["e", "d", "c", "b", "a"]);
		const h = historyOf(key);
		expect(h.undo).toEqual([]);
		expect(h.redo.map((s) => s.label)).toEqual(["~e", "~d", "~c", "~b", "~a"]);
		expect(h.stamp).toBe("v.5");
		expect([...h.known]).toEqual(["v", "v.1", "v.2", "v.3", "v.4", "v.5"]);
		expect(placeSteps()).toBe("0|5");
		// The view is told the place between two steps is not one to draw, and the last is.
		expect(kinds()).toEqual(["answered", "answered", "answered", "answered", "settled"]);
		expect(heard.at(-1)?.stamp).toBe("v.5");
		expect(placeQueueBusy(key)).toBe(false);
		await placeQueueIdle(key);
		stop();
	});

	it("sends a step asked for while idle against the history's version, or the asker's with none", async () => {
		const key = project();
		const place = host("v");
		// No version in the history: the asker's.
		setHistory(key, { ...EMPTY, undo: [edit("a")] });
		queueStep(key, "undo", place.how);
		await settle();
		expect(place.sent).toEqual([{ against: "v", label: "a" }]);
		// Then the one the answer gave, from the history.
		queueStep(key, "redo", { ...place.how, stamp: () => "not-this" });
		await settle();
		expect(place.sent[1]).toEqual({ against: "v.1", label: "~a" });
	});

	it("shows each move at once from what the view kept, and its way back from what it replaced", async () => {
		const key = project();
		const place = host("v", { hold: true });
		const { shown, showing } = view();
		// Three drags of a part, each one's undo with the view as it was before the drag.
		const drags = [move("drag 1"), move("drag 2"), move("drag 3")];
		for (const [i, kept] of ["at 0", "at 1", "at 2"].entries()) {
			const made = queueChange(key, {
				kept,
				at: place.stamp(),
				send: async (against) => ({
					stamp: await place.take(against, `drag ${i + 1}`),
					step: drags[i],
				}),
			});
			await place.release();
			expect(await made).toBe(`v.${i + 1}`);
		}
		expect(historyOf(key).undo).toEqual(drags);
		// Undo three times before any answer: each shown as it is pressed.
		for (let i = 0; i < 3; i++) queueStep(key, "undo", place.how);
		expect(shown).toEqual(["at 2", "at 1", "at 0"]);
		expect(place.sent.slice(3)).toEqual([{ against: "v.3", label: "drag 3" }]);
		// Redo before the undo it redoes is answered: shown from what that undo replaced.
		queueStep(key, "redo", place.how);
		expect(shown).toEqual(["at 2", "at 1", "at 0", "at 1"]);
		for (let i = 0; i < 2; i++) await place.release();
		// Sent in order, but for the last undo, which the redo took back before its turn.
		expect(place.sent.slice(3).map((s) => s.label)).toEqual(["drag 3", "drag 2"]);
		expect(place.sent.at(-1)?.against).toBe("v.4");
		const h = historyOf(key);
		expect(h.undo.map((s) => s.label)).toEqual(["drag 1"]);
		expect(h.redo.map((s) => s.label)).toEqual(["~drag 3", "~drag 2"]);
		// And what each step left is kept beside the step that goes back to it.
		queueStep(key, "redo", place.how);
		expect(showing()).toBe("at 2");
		queueStep(key, "redo", place.how);
		expect(showing()).toBe("now");
		queueStep(key, "undo", place.how);
		expect(showing()).toBe("at 2");
		for (let i = 0; i < 3; i++) await place.release();
		expect(placeQueueBusy(key)).toBe(false);
		expect(place.failed).toEqual([]);
	});

	it("sends neither an undo nor the redo that takes it back before its turn, whatever kind of step", async () => {
		const key = project();
		const place = host("v", { hold: true });
		made(key, "v", [rename("first"), edit("a"), edit("b")]);
		queueStep(key, "undo", place.how);
		// Back and forth on the same step, twenty presses, and one undo over at the end.
		for (let i = 0; i < 10; i++) {
			queueStep(key, "undo", place.how);
			expect(placeStepsOf(key)).toBe("1|2");
			queueStep(key, "redo", place.how);
			expect(placeStepsOf(key)).toBe("2|1");
		}
		queueStep(key, "undo", place.how);
		for (let i = 0; i < 3; i++) await place.release();
		expect(place.sent.map((sent) => sent.label)).toEqual(["b", "a"]);
		expect(placeQueueBusy(key)).toBe(false);
		expect(historyOf(key).undo.map((step) => step.label)).toEqual(["first"]);
		expect(historyOf(key).redo.map((step) => step.label)).toEqual(["~b", "~a"]);
		expect([place.failed, place.done]).toEqual([[], ["b", "a"]]);
	});

	it("lets the one on its way be answered, and sends what takes it back", async () => {
		const key = project();
		const place = host("v", { hold: true });
		made(key, "v", [edit("a")]);
		queueStep(key, "undo", place.how);
		queueStep(key, "redo", place.how);
		for (let i = 0; i < 2; i++) await place.release();
		expect(place.sent.map((sent) => sent.label)).toEqual(["a", "~a"]);
		expect(historyOf(key).undo.map((step) => step.label)).toEqual(["~~a"]);
	});

	it("never skips a change made between the two, nor a move the view cannot show back", async () => {
		const key = project();
		const place = host("v", { hold: true });
		view();
		made(key, "v", [edit("a"), edit("b")]);
		queueStep(key, "undo", place.how);
		const set = queueChange(key, {
			at: "v",
			send: async (stamp) => ({ stamp: await place.take(stamp, "set"), step: edit("set") }),
		});
		// The change behind the undo leaves nothing to redo.
		expect(queueStep(key, "redo", place.how)).toBe(false);
		for (let i = 0; i < 2; i++) await place.release();
		await set;
		expect(place.sent.map((sent) => sent.label)).toEqual(["b", "set"]);

		const other = project();
		const slow = host("w", { hold: true });
		const drags = [move("drag 1"), move("drag 2")];
		for (const [i, kept] of ["at 0", "at 1"].entries()) {
			const sent = queueChange(other, {
				kept,
				at: slow.stamp(),
				send: async (against) => ({
					stamp: await slow.take(against, `drag ${i + 1}`),
					step: drags[i],
				}),
			});
			await slow.release();
			await sent;
		}
		queueStep(other, "undo", slow.how);
		queueStep(other, "undo", slow.how);
		setPlacePredictor({ show: () => null, back: () => "kept" });
		queueStep(other, "redo", slow.how);
		for (let i = 0; i < 3; i++) await slow.release();
		expect(slow.sent.slice(2).map((sent) => sent.label)).toEqual(["drag 2", "drag 1", "~drag 1"]);
	});

	it("says a step was shown at once, with how long it took, to whoever times the place's changes", async () => {
		const key = project();
		const place = host("v");
		view();
		const heard: string[] = [];
		const stop = onPlaceRequest((event) => heard.push(event));
		await queueChange(key, {
			kept: "before",
			at: "v",
			send: async () => ({ stamp: await place.take("v", "drag"), step: move("drag") }),
		});
		queueStep(key, "undo", place.how);
		await settle();
		expect(heard).toHaveLength(1);
		expect(heard[0]).toMatch(/^undo shown at once \d+(\.\d)? ms$/);
		notePlaceShown("redo", 12.6);
		expect(heard[1]).toBe("redo shown at once 13 ms");
		stop();
	});

	it("lets go of every step behind one refused, and leaves the history as the last answer left it", async () => {
		const key = project();
		const place = host("v", { hold: true, refuse: (label) => label === "c" });
		const { shown } = view();
		const kept = ["a", "b", "c", "d", "e"].map((label) => move(label));
		made(key, "v", kept);
		setPlaceStepper({ project: () => key, step: () => undefined });
		const { kinds, heard, stop } = events(key);
		for (let i = 0; i < 5; i++) queueStep(key, "undo", place.how);
		expect(placeSteps()).toBe("0|5");
		for (let i = 0; i < 5; i++) await place.release();
		// e and d were made; c was refused; b and a were never sent.
		expect(place.sent.map((s) => s.label)).toEqual(["e", "d", "c"]);
		expect(place.done).toEqual(["e", "d"]);
		expect(place.failed).toEqual(["c is not as it was. [2 undos after it were not made]"]);
		const h = historyOf(key);
		expect(h.undo.map((s) => s.label)).toEqual(["a", "b", "c"]);
		expect(h.redo.map((s) => s.label)).toEqual(["~e", "~d"]);
		expect(h.stamp).toBe("v.2");
		expect(placeSteps()).toBe("3|2");
		// The view is told, with the last version an answer gave; nothing of
		// what was let go was on screen, so nothing there is to be taken back.
		expect(kinds()).toEqual(["answered", "answered", "refused"]);
		expect(heard.at(-1)).toMatchObject({ stamp: "v.2", ahead: false });
		expect(placeQueueBusy(key)).toBe(false);
		expect(shown).toEqual([]);
		// And the step is there to try again, against the version the place is at.
		queueStep(key, "undo", { ...place.how, send: place.how.send });
		await place.release();
		expect(place.sent.at(-1)).toEqual({ against: "v.2", label: "c" });
		stop();
	});

	it("refuses with a version the place has moved on from, as the host does, and sends nothing after", async () => {
		const key = project();
		const place = host("v");
		made(key, "v", [edit("a"), edit("b")]);
		// Something else wrote the place: the history's version is not the place's.
		await place.take("v", "elsewhere");
		const { kinds, stop } = events(key);
		queueStep(key, "undo", place.how);
		queueStep(key, "undo", place.how);
		await settle();
		expect(place.sent.map((s) => s.label)).toEqual(["elsewhere", "b"]);
		expect(place.failed).toEqual([
			"The place file has changed. Reload it. [1 undo after it was not made]",
		]);
		expect(historyOf(key).undo).toHaveLength(2);
		expect(kinds()).toEqual(["refused"]);
		stop();
	});

	it("shows moves at once and keeps their order among steps that wait for their answers", async () => {
		const key = project();
		const place = host("v", { hold: true });
		const { shown, sure } = view();
		// A property edit, then two drags: undone, the drags show at once and the edit waits.
		made(key, "v", [edit("colour")]);
		for (const [i, kept] of ["at 0", "at 1"].entries()) {
			const drag = queueChange(key, {
				kept,
				at: place.stamp(),
				send: async (against) => ({
					stamp: await place.take(against, `drag ${i + 1}`),
					step: move(`drag ${i + 1}`),
				}),
			});
			await place.release();
			await drag;
		}
		const { kinds, stop } = events(key);
		for (let i = 0; i < 3; i++) queueStep(key, "undo", place.how);
		expect(shown).toEqual(["at 1", "at 0"]);
		expect(sure).toEqual([true, true]);
		for (let i = 0; i < 3; i++) await place.release();
		expect(place.sent.slice(2)).toEqual([
			{ against: "v.2", label: "drag 2" },
			{ against: "v.3", label: "drag 1" },
			{ against: "v.4", label: "colour" },
		]);
		expect(kinds()).toEqual(["answered", "answered", "settled"]);
		// Redone: the edit waits for its answer, and the moves behind it are
		// shown all the same, the view told that it does not hold the edit yet.
		for (let i = 0; i < 3; i++) queueStep(key, "redo", place.how);
		expect(shown).toEqual(["at 1", "at 0", "at 1", "now"]);
		expect(sure).toEqual([true, true, false, false]);
		for (let i = 0; i < 3; i++) await place.release();
		expect(place.sent.slice(5)).toEqual([
			{ against: "v.5", label: "~colour" },
			{ against: "v.6", label: "~drag 1" },
			{ against: "v.7", label: "~drag 2" },
		]);
		expect(historyOf(key).undo.map((s) => s.label)).toEqual(["~~colour", "~~drag 1", "~~drag 2"]);
		expect(kinds()).toEqual(["answered", "answered", "settled", "answered", "answered", "settled"]);
		stop();
	});

	it("does not show a move behind a step that may number the instances anew, and keeps its way back", async () => {
		const key = project();
		const place = host("v", { hold: true });
		const { shown, sure } = view();
		const drag = queueChange(key, {
			kept: "before the drag",
			at: "v",
			send: async () => ({ stamp: await place.take("v", "drag"), step: move("drag") }),
		});
		await place.release();
		await drag;
		made(key, "v.1", [...historyOf(key).undo, rename("Name")]);
		// The rename's undo waits; the drag's, behind it, names parts by numbers not yet on screen.
		queueStep(key, "undo", place.how);
		queueStep(key, "undo", place.how);
		expect(shown).toEqual([]);
		await place.release();
		await place.release();
		expect(place.sent.slice(1).map((s) => s.label)).toEqual(["Name", "drag"]);
		// Its redo is shown at once all the same, by the way back from what was kept.
		queueStep(key, "redo", place.how);
		expect(shown).toEqual(["back from before the drag"]);
		expect(sure).toEqual([true]);
		await place.release();
		expect(placeQueueBusy(key)).toBe(false);
	});

	it("waits for the answer where the view cannot show a move, or kept nothing for it", async () => {
		const key = project();
		const place = host("v");
		made(key, "v", [move("no view kept"), move("refused by the view")]);
		const asked: unknown[] = [];
		setPlacePredictor({
			show: (kept) => {
				asked.push(kept);
				return null;
			},
			back: (kept) => `back from ${String(kept)}`,
		});
		// With nothing kept beside it, the view is not asked.
		queueStep(key, "undo", place.how);
		queueStep(key, "undo", place.how);
		await settle();
		expect(asked).toEqual([]);
		expect(place.done).toEqual(["refused by the view", "no view kept"]);
		// With something kept and a view that cannot show it, the step goes on as any other.
		const drag = queueChange(key, {
			kept: "before",
			at: place.stamp(),
			send: async (against) => ({
				stamp: await place.take(against, "drag"),
				step: move("drag"),
			}),
		});
		await settle();
		expect(await drag).toBe("v.3");
		queueStep(key, "undo", place.how);
		await settle();
		expect(asked).toEqual(["before"]);
		expect(place.done.at(-1)).toBe("drag");
		// Its way back is kept for when the view can.
		queueStep(key, "redo", place.how);
		await settle();
		expect(asked).toEqual(["before", "back from before"]);
		// No view at all: as before there was one.
		setPlacePredictor(null);
		queueStep(key, "undo", place.how);
		await settle();
		expect(place.done.at(-1)).toBe("~~drag");
		expect(place.failed).toEqual([]);
	});

	it("sends a drag in its turn behind moves, its undo there to ask for before its answer", async () => {
		const key = project();
		const place = host("v", { hold: true });
		const { shown } = view();
		made(key, "v", [move("earlier")]);
		setPlaceStepper({ project: () => key, step: () => undefined });
		queueStep(key, "undo", place.how);
		// A drag let go while that undo is on its way: against the version its answer gives.
		const against: string[] = [];
		const drag = queueChange(key, {
			kept: "before the drag",
			at: "v",
			send: async (stamp) => {
				against.push(stamp);
				return { stamp: await place.take(stamp, "drag"), step: move("drag") };
			},
		});
		// It empties what there was to redo, and is there to undo at once.
		expect(placeSteps()).toBe("1|0");
		queueStep(key, "undo", place.how);
		expect(shown).toEqual(["before the drag"]);
		expect(placeSteps()).toBe("0|1");
		for (let i = 0; i < 3; i++) await place.release();
		expect(against).toEqual(["v.1"]);
		expect(await drag).toBe("v.2");
		expect(place.sent).toEqual([
			{ against: "v", label: "earlier" },
			{ against: "v.1", label: "drag" },
			{ against: "v.2", label: "drag" },
		]);
		const h = historyOf(key);
		expect(h.undo).toEqual([]);
		expect(h.redo.map((s) => s.label)).toEqual(["~drag"]);
		// Idle, a change is sent against the version its asker names.
		const alone = queueChange(key, {
			at: place.stamp(),
			send: async (stamp) => {
				against.push(stamp);
				return { stamp: await place.take(stamp, "alone"), step: null };
			},
		});
		await place.release();
		expect(await alone).toBe("v.4");
		expect(against).toEqual(["v.1", "v.3"]);
		// With no step to undo it, it leaves nothing to undo, as any such change does.
		expect(historyOf(key).undo).toEqual([]);
	});

	it("does not send a drag behind a step that may number the instances anew", async () => {
		const key = project();
		const place = host("v", { hold: true });
		made(key, "v", [rename("Name")]);
		queueStep(key, "undo", place.how);
		let sent = false;
		const drag = queueChange(key, {
			kept: "before",
			at: "v",
			send: async () => {
				sent = true;
				return { stamp: "never", step: null };
			},
		});
		// Not made, and its asker is told why at once, in words for its notice.
		const why = await drag.catch((err: unknown) => err);
		expect(why).toBeInstanceOf(PlaceRefusal);
		expect(await refusal(drag)).toEqual({
			reason: "changing",
			message: "The place was still changing.",
			behind: null,
		});
		expect(refusalText(why)).toBe("The place was still changing.");
		expect(sent).toBe(false);
		await place.release();
		expect(place.done).toEqual(["Name"]);
		// Nor one let go once that step is answered, by a view still showing the
		// place as it was before it: told the same, at its turn.
		made(key, "v.1", [move("earlier")]);
		queueStep(key, "undo", place.how);
		const late = refusal(
			queueChange(key, {
				kept: "before",
				at: "v.1",
				send: async (stamp) => ({ stamp: await place.take(stamp, "late"), step: null }),
			}),
		);
		const stale = refusal(
			queueChange(key, {
				kept: "before",
				at: "v",
				send: async () => {
					sent = true;
					return { stamp: "never", step: null };
				},
			}),
		);
		await place.release();
		await place.release();
		expect(await late).toBeNull();
		expect(await stale).toMatchObject({
			reason: "changing",
			message: "The place was still changing.",
		});
		expect(sent).toBe(false);
	});

	it("lets a drag go with the steps behind a refusal, and says so when it is the one refused", async () => {
		const key = project();
		const place = host("v", { hold: true, refuse: (label) => label === "a" || label === "bad" });
		made(key, "v", [move("a")]);
		const { kinds, stop } = events(key);
		queueStep(key, "undo", place.how);
		let sent = false;
		const behind = refusal(
			queueChange(key, {
				at: "v",
				send: async () => {
					sent = true;
					return { stamp: "never", step: null };
				},
			}),
		);
		await place.release();
		expect(await behind).toMatchObject({ reason: "behind" });
		expect(sent).toBe(false);
		expect(kinds()).toEqual(["refused"]);
		// The refused step's own notice says what went with it.
		expect(place.failed).toEqual(["a is not as it was. [1 change after it was not made]"]);
		const bad = queueChange(key, {
			at: place.stamp(),
			send: async (stamp) => ({ stamp: await place.take(stamp, "bad"), step: null }),
		});
		const caught = refusal(bad);
		await place.release();
		expect(await caught).toEqual({
			reason: "refused",
			message: "bad is not as it was.",
			behind: null,
		});
		expect(kinds()).toEqual(["refused", "refused"]);
		expect(historyOf(key).undo.map((s) => s.label)).toEqual(["a"]);
		stop();
	});

	it("drops a step whose history was emptied under it, and has the view read the place again", async () => {
		const key = project();
		const place = host("v", { hold: true });
		const { shown } = view();
		const drag = queueChange(key, {
			kept: "before",
			at: "v",
			send: async () => ({ stamp: await place.take("v", "drag"), step: move("drag") }),
		});
		await place.release();
		await drag;
		made(key, "v.1", [...historyOf(key).undo, move("b")]);
		const { kinds, stop } = events(key);
		// The place is found written elsewhere as the first's answer is shown:
		// a version this history never made, which empties it.
		queueStep(key, "undo", {
			...place.how,
			done: () => setHistory(key, seen(historyOf(key), "studio-saved")),
		});
		queueStep(key, "undo", place.how);
		// The drag's undo is on screen, behind a step that is not.
		expect(shown).toEqual(["before"]);
		await place.release();
		await place.release();
		expect(place.sent.map((s) => s.label)).toEqual(["drag", "b"]);
		// The first's answer is the place's; the second had no step left, and is
		// not a failure to tell of. What it showed is let go: the place is read again.
		expect(place.failed).toEqual([]);
		expect(kinds()).toEqual(["answered", "refused"]);
		stop();
	});

	it("drops a redo behind an undo that left nothing to redo", async () => {
		const key = project();
		const place = host("v", { hold: true });
		made(key, "v", [edit("a")]);
		const how: StepHow = {
			...place.how,
			send: async (against, step) => ({
				stamp: await place.take(against, step.label),
				inverse: null,
			}),
		};
		const { kinds, stop } = events(key);
		queueStep(key, "undo", how);
		expect(queueStep(key, "redo", how)).toBe(true);
		await place.release();
		await place.release();
		expect(place.sent.map((s) => s.label)).toEqual(["a"]);
		expect(historyOf(key).redo).toEqual([]);
		expect(kinds()).toEqual(["answered", "refused"]);
		expect(place.failed).toEqual([]);
		stop();
	});

	it("says a refusal took back what was on screen: a step shown at once, or one behind it", async () => {
		const key = project();
		const place = host("v", { hold: true, refuse: (label) => label === "colour" });
		view();
		const drag = queueChange(key, {
			kept: "before",
			at: "v",
			send: async (stamp) => ({ stamp: await place.take(stamp, "drag"), step: move("drag") }),
		});
		await place.release();
		await drag;
		made(key, "v.1", [...historyOf(key).undo, edit("colour")]);
		const { heard, stop } = events(key);
		// The edit's undo is refused; the drag's, shown at once behind it, is let go with it.
		queueStep(key, "undo", place.how);
		queueStep(key, "undo", place.how);
		await place.release();
		expect(heard).toEqual([{ project: key, kind: "refused", stamp: null, ahead: true }]);
		// A drag refused was on screen too.
		const bad = queueChange(key, {
			kept: "before",
			at: place.stamp(),
			send: async () => {
				throw new Error("no");
			},
		});
		expect(await refusal(bad)).toMatchObject({ reason: "refused", message: "no" });
		expect(heard.at(-1)).toMatchObject({ kind: "refused", ahead: true });
		stop();
	});

	it("sends a change begun before another was answered against the last answer's version, though the queue went idle between", async () => {
		const key = project();
		const place = host("v");
		const change = (at: string, label: string, renumbers = false) =>
			queueChange(key, {
				at,
				...(renumbers ? { renumbers } : {}),
				send: async (stamp) => ({ stamp: await place.take(stamp, label), step: edit(label) }),
			});
		// A value set, answered, and the queue idle: then one whose index was
		// read before it, as a change confirmed in a dialog opened before it.
		expect(await change("v", "Transparency")).toBe("v.1");
		await placeQueueIdle(key);
		expect(await change("v", "confirmed")).toBe("v.2");
		expect(place.sent.at(-1)).toEqual({ against: "v.1", label: "confirmed" });
		// Behind one that may number the instances anew, its index may name
		// another instance: sent at its own version, which the host refuses.
		expect(await change("v.2", "Parent", true)).toBe("v.3");
		await placeQueueIdle(key);
		expect(await refusal(change("v.2", "late"))).toMatchObject({ reason: "refused" });
		expect(place.sent.at(-1)).toEqual({ against: "v.2", label: "late" });
		// And after a refusal nothing is assumed: the next is sent at its own.
		expect(await change("v.3", "after")).toBe("v.4");
		expect(place.sent.at(-1)).toEqual({ against: "v.3", label: "after" });
	});

	it("gives a change of the whole place the version on screen, or the last answer's after waiting for changes on their way", async () => {
		const key = project();
		const place = host("v", { hold: true });
		made(key, "old", []);
		// Nothing on its way: the version on screen, whatever the history last noted.
		expect(await settledStamp(key, "v")).toBe("v");
		const change = queueChange(key, {
			at: "v",
			send: async (stamp) => ({
				stamp: await place.take(stamp, "Transparency"),
				step: edit("Transparency"),
			}),
		});
		const stamp = settledStamp(key, "v");
		await place.release();
		await change;
		expect(await stamp).toBe("v.1");
	});

	it("sends a value set in Properties in its turn, against the version the answer before it gave", async () => {
		const key = project();
		const place = host("v", { hold: true });
		const { shown, sure } = view();
		const drag = queueChange(key, {
			kept: "before the drag",
			at: "v",
			send: async (stamp) => ({ stamp: await place.take(stamp, "drag"), step: move("drag") }),
		});
		await place.release();
		await drag;
		setPlaceStepper({ project: () => key, step: () => undefined });
		const { kinds, stop } = events(key);
		// The drag undone, and a value set before that undo is answered: the
		// panel names the version on screen, v.1, which the place has left.
		queueStep(key, "undo", place.how);
		const order: string[] = [];
		const set = queueChange(key, {
			at: "v.1",
			send: async (stamp) => ({
				stamp: await place.take(stamp, "set Transparency"),
				step: edit("Transparency"),
				after: () => order.push(`after, with ${historyOf(key).undo.at(-1)?.label} to undo`),
			}),
		});
		void set.then((stamp) => order.push(`made ${stamp}`));
		// It leaves nothing to redo, and is there to undo.
		expect(placeSteps()).toBe("1|0");
		// A move asked for behind it is shown, the view told it does not hold the value yet.
		await place.release();
		await place.release();
		await settle();
		expect(place.sent.slice(1)).toEqual([
			{ against: "v.1", label: "drag" },
			{ against: "v.2", label: "set Transparency" },
		]);
		expect(await set).toBe("v.3");
		expect(order).toEqual(["after, with Transparency to undo", "made v.3"]);
		expect(historyOf(key).undo.map((s) => s.label)).toEqual(["Transparency"]);
		expect(historyOf(key).redo).toEqual([]);
		expect(kinds()).toEqual(["answered", "settled"]);
		expect(place.failed).toEqual([]);
		expect(shown).toEqual(["before the drag"]);
		expect(sure).toEqual([true]);
		stop();
	});

	it("shows a move behind a value not yet set, and does not take the view then for the place", async () => {
		const key = project();
		const place = host("v", { hold: true });
		const { shown, sure } = view();
		const drag = queueChange(key, {
			kept: "before the drag",
			at: "v",
			send: async (stamp) => ({ stamp: await place.take(stamp, "drag"), step: move("drag") }),
		});
		await place.release();
		await drag;
		// A value set, on its way; then Undo twice: the value's, which waits, and the drag's.
		const set = queueChange(key, {
			at: "v.1",
			send: async (stamp) => ({ stamp: await place.take(stamp, "set"), step: edit("set") }),
		});
		queueStep(key, "undo", place.how);
		queueStep(key, "undo", place.how);
		expect(shown).toEqual(["before the drag"]);
		expect(sure).toEqual([false]);
		for (let i = 0; i < 3; i++) await place.release();
		await set;
		expect(place.sent.slice(1).map((s) => `${s.label} at ${s.against}`)).toEqual([
			"set at v.1",
			"set at v.2",
			"drag at v.3",
		]);
		expect(historyOf(key).redo.map((s) => s.label)).toEqual(["~set", "~drag"]);
	});

	it("keeps a run of key presses on one property as one step, each sent in its turn", async () => {
		const key = project();
		const place = host("v", { hold: true });
		setPlaceStepper({ project: () => key, step: () => undefined });
		const first = edit("Size, as it was before the run");
		const press = (n: number, joins: boolean) =>
			queueChange(key, {
				at: "v",
				send: async (stamp) => ({
					stamp: await place.take(stamp, `press ${n}`),
					step: n === 1 ? first : edit(`press ${n}`),
					joins,
				}),
			});
		const all = [press(1, false), press(2, true), press(3, true)];
		// Undo, before any is answered: the run is one step, and this takes it.
		queueStep(key, "undo", place.how);
		for (let i = 0; i < 4; i++) await place.release();
		expect(await Promise.all(all)).toEqual(["v.1", "v.2", "v.3"]);
		expect(place.sent).toEqual([
			{ against: "v", label: "press 1" },
			{ against: "v.1", label: "press 2" },
			{ against: "v.2", label: "press 3" },
			{ against: "v.3", label: "Size, as it was before the run" },
		]);
		const h = historyOf(key);
		expect(h.undo).toEqual([]);
		expect(h.redo.map((s) => s.label)).toEqual(["~Size, as it was before the run"]);
		expect(place.failed).toEqual([]);
	});

	it("counts a run of key presses as the one step it is, waiting or answered, so no undo is taken for nothing", async () => {
		const key = project();
		const place = host("v", { hold: true });
		setPlaceStepper({ project: () => key, step: () => undefined });
		made(key, "v", [edit("colour")]);
		const first = edit("Size, as it was before the run");
		let n = 0;
		const press = (carries: boolean, field = "3:Size") => {
			const k = ++n;
			return queueChange(key, {
				at: "v",
				run: { key: field, carries },
				send: async (stamp) => ({
					stamp: await place.take(stamp, `press ${k}`),
					step: carries ? edit(`press ${k}`) : first,
					joins: carries,
				}),
			});
		};
		const run = [press(false), press(true), press(true)];
		// Three presses, one step: counted each, the buttons said 4 to undo,
		// and the second Undo of four found the run's step gone.
		expect(placeSteps()).toBe("2|0");
		const dropped: (string | null)[] = [];
		const how: StepHow = { ...place.how, dropped: (behind) => dropped.push(behind) };
		expect([1, 2, 3].map(() => queueStep(key, "undo", how))).toEqual([true, true, false]);
		expect(placeSteps()).toBe("0|2");
		for (let i = 0; i < 5; i++) await place.release();
		await Promise.all(run);
		expect(place.sent.map((s) => s.label)).toEqual([
			"press 1",
			"press 2",
			"press 3",
			"Size, as it was before the run",
			"colour",
		]);
		expect(dropped).toEqual([]);
		expect(place.failed).toEqual([]);
		expect(historyOf(key).undo).toEqual([]);
		expect(placeSteps()).toBe("0|2");
	});

	it("counts a press that carries on a run already answered, and one that starts another", async () => {
		const key = project();
		const place = host("v");
		setPlaceStepper({ project: () => key, step: () => undefined });
		// As Properties asks: a press joins the one before it on its own field.
		let lastField = "";
		const press = (label: string, carries: boolean, field = "3:Size") => {
			const joins = carries && field === lastField;
			lastField = field;
			return queueChange(key, {
				at: place.stamp(),
				run: { key: field, carries },
				send: async (stamp) => ({
					stamp: await place.take(stamp, label),
					step: edit(label),
					joins,
				}),
			});
		};
		await press("first", false);
		expect(placeSteps()).toBe("1|0");
		// The next of the run, the first answered: still the one step, before its answer too.
		const second = press("second", true);
		expect(placeSteps()).toBe("1|0");
		await second;
		expect(historyOf(key).undo.map((s) => s.label)).toEqual(["first"]);
		// Another field's press, and one too late to carry on: steps of their own.
		const other = press("other", true, "3:Transparency");
		expect(placeSteps()).toBe("2|0");
		await other;
		const late = press("late", false, "3:Transparency");
		expect(placeSteps()).toBe("3|0");
		await late;
		expect(historyOf(key).undo.map((s) => s.label)).toEqual(["first", "other", "late"]);
		// An undo between two presses ends the run: the press after it is a step again.
		queueStep(key, "undo", place.how);
		lastField = "";
		const after = press("after", true, "3:Transparency");
		expect(placeSteps()).toBe("3|0");
		await after;
		await settle();
		expect(historyOf(key).undo.map((s) => s.label)).toEqual(["first", "other", "after"]);
	});

	it("says a step was dropped where its turn found nothing to take, with what went behind it", async () => {
		const key = project();
		const place = host("v", { hold: true });
		setPlaceStepper({ project: () => key, step: () => undefined });
		made(key, "v", [edit("colour")]);
		const first = edit("run");
		// Presses the asker did not name as a run: counted each, as before.
		const press = (k: number) =>
			queueChange(key, {
				at: "v",
				send: async (stamp) => ({
					stamp: await place.take(stamp, `press ${k}`),
					step: k === 1 ? first : edit(`press ${k}`),
					joins: k > 1,
				}),
			});
		const run = [press(1), press(2), press(3)];
		expect(placeSteps()).toBe("4|0");
		const dropped: (string | null)[] = [];
		const how: StepHow = { ...place.how, dropped: (behind) => dropped.push(behind) };
		for (let i = 0; i < 4; i++) queueStep(key, "undo", how);
		for (let i = 0; i < 6; i++) await place.release();
		await Promise.all(run);
		expect(place.sent.map((s) => s.label)).toEqual(["press 1", "press 2", "press 3", "run"]);
		// The second Undo's step was the run's, taken already. Not a failure of
		// the place's, but said, with the two let go behind it.
		expect(dropped).toEqual(["2 undos after it were not made"]);
		expect(place.failed).toEqual([]);
		expect(historyOf(key).undo.map((s) => s.label)).toEqual(["colour"]);
	});

	it("does not send a change that names its instance by a number the place has since given another", async () => {
		const key = project();
		const place = host("v", { hold: true });
		made(key, "v", [move("drag"), rename("Name")]);
		const { heard, stop } = events(key);
		// The rename's undo, then the drag's behind it: the first may number the instances anew.
		queueStep(key, "undo", place.how);
		queueStep(key, "undo", place.how);
		await place.release();
		// Answered. A value is now set in a panel still showing the place as it
		// was before either, while the drag's undo is on its way.
		let sent = false;
		const stale = refusal(
			queueChange(key, {
				at: "v",
				send: async () => {
					sent = true;
					return { stamp: "never", step: null };
				},
			}),
		);
		// And one behind that, which would have met a place its asker did not expect.
		const behind = refusal(
			queueChange(key, {
				at: "v.1",
				send: async () => {
					sent = true;
					return { stamp: "never", step: null };
				},
			}),
		);
		await place.release();
		expect(await stale).toEqual({
			reason: "changing",
			message: "The place was still changing.",
			behind: "1 change after it was not made",
		});
		expect(await behind).toMatchObject({ reason: "behind" });
		expect(sent).toBe(false);
		expect(place.sent.map((s) => s.label)).toEqual(["Name", "drag"]);
		expect(heard.map((e) => e.kind)).toEqual(["answered", "answered", "refused"]);
		expect(heard.at(-1)).toMatchObject({ stamp: "v.2", ahead: false });
		// One that names the version the rename's undo left is sent, behind a move.
		queueStep(key, "redo", place.how);
		const fresh = queueChange(key, {
			at: "v.2",
			send: async (stamp) => ({ stamp: await place.take(stamp, "fresh"), step: null }),
		});
		await place.release();
		await place.release();
		expect(await fresh).toBe("v.4");
		expect(place.sent.at(-1)).toEqual({ against: "v.3", label: "fresh" });
		stop();
	});

	it("lets nothing be set behind a Name being set, and takes a change made in part as made", async () => {
		const key = project();
		const place = host("v", { hold: true });
		const named = queueChange(key, {
			at: "v",
			renumbers: true,
			send: async (stamp) => ({ stamp: await place.take(stamp, "Name"), step: rename("Name") }),
		});
		const behind = await refusal(
			queueChange(key, {
				at: "v",
				send: async () => ({ stamp: "never", step: null }),
			}),
		);
		expect(behind).toMatchObject({ reason: "changing" });
		await place.release();
		expect(await named).toBe("v.1");
		// Two writes as one change, the second refused: what was written is the
		// place's, with its step, and the steps behind go on.
		const part = queueChange(key, {
			at: "v.1",
			send: async (stamp) => ({
				stamp: await place.take(stamp, "Material"),
				step: edit("Material"),
			}),
		});
		queueStep(key, "undo", place.how);
		await place.release();
		await place.release();
		expect(await part).toBe("v.2");
		expect(place.sent.at(-1)).toEqual({ against: "v.2", label: "Material" });
		expect(historyOf(key).undo.map((s) => s.label)).toEqual(["Name"]);
	});

	it("sends a change to the tree in its turn behind a value on its way, and says what it would not send behind it", async () => {
		const key = project();
		const place = host("v", { hold: true });
		setPlaceStepper({ project: () => key, step: () => undefined });
		// A value set in Properties, on its way; then a part deleted in Explorer,
		// which names its row by the tree on screen, v. Dropped before; sent now.
		const set = queueChange(key, {
			at: "v",
			send: async (stamp) => ({ stamp: await place.take(stamp, "set"), step: edit("set") }),
		});
		const deleted: PlaceStep = {
			kind: "instance",
			change: { kind: "delete", index: 4 },
			label: "Delete Crate",
		};
		const order: string[] = [];
		const remove = queueChange(key, {
			at: "v",
			renumbers: true,
			send: async (stamp) => ({
				stamp: await place.take(stamp, "delete"),
				step: deleted,
				after: () => order.push(`tree follows, ${historyOf(key).undo.length} to undo`),
			}),
		});
		// Undo, behind it: the deletion's, there to take before it is answered.
		expect(placeSteps()).toBe("2|0");
		queueStep(key, "undo", place.how);
		// A value set behind the deletion names an instance by a number it may
		// give another: not sent, and its panel is told so, as a drag is.
		const behind = queueChange(key, {
			at: "v",
			send: async () => ({ stamp: "never", step: null }),
		});
		expect(await refusal(behind)).toEqual({
			reason: "changing",
			message: "The place was still changing.",
			behind: null,
		});
		for (let i = 0; i < 3; i++) await place.release();
		expect(await set).toBe("v.1");
		expect(await remove).toBe("v.2");
		expect(place.sent).toEqual([
			{ against: "v", label: "set" },
			{ against: "v.1", label: "delete" },
			{ against: "v.2", label: "Delete Crate" },
		]);
		expect(order).toEqual(["tree follows, 2 to undo"]);
		expect(historyOf(key).undo.map((s) => s.label)).toEqual(["set"]);
		expect(historyOf(key).redo.map((s) => s.label)).toEqual(["~Delete Crate"]);
		expect(place.failed).toEqual([]);
	});

	it("says what was let go behind a refusal: a value's, with an undo after it", async () => {
		const key = project();
		const place = host("v", { hold: true, refuse: (label) => label === "Transparency" });
		made(key, "v", [edit("colour")]);
		setPlaceStepper({ project: () => key, step: () => undefined });
		const set = queueChange(key, {
			at: "v",
			send: async (stamp) => ({
				stamp: await place.take(stamp, "Transparency"),
				step: edit("Transparency"),
			}),
		});
		const told = set.catch((err: unknown) => err);
		// Undo, pressed before the host has refused the value: it would have
		// taken the value back, and is let go with it.
		queueStep(key, "undo", place.how);
		expect(placeSteps()).toBe("1|1");
		await place.release();
		expect(await refusal(set)).toEqual({
			reason: "refused",
			message: "Transparency is not as it was.",
			behind: "1 undo after it was not made",
		});
		expect(refusalText(await told)).toBe(
			"Transparency is not as it was. 1 undo after it was not made.",
		);
		// Nothing was sent after it, and the history is as it was before either.
		expect(place.sent.map((s) => s.label)).toEqual(["Transparency"]);
		expect(historyOf(key).undo.map((s) => s.label)).toEqual(["colour"]);
		expect(historyOf(key).redo).toEqual([]);
		expect(placeSteps()).toBe("1|0");
		// With nothing behind it, a refusal's words are its own.
		const alone = queueChange(key, {
			at: "v",
			send: async (stamp) => ({
				stamp: await place.take(stamp, "Transparency"),
				step: null,
			}),
		});
		const again = alone.catch((err: unknown) => err);
		await place.release();
		expect(refusalText(await again)).toBe("Transparency is not as it was.");
	});

	it("says what was let go behind an undo refused: the steps and changes after it, counted", async () => {
		const key = project();
		const place = host("v", { hold: true, refuse: (label) => label === "c" });
		made(key, "v", [edit("a"), edit("b"), edit("c")]);
		queueStep(key, "undo", place.how);
		queueStep(key, "undo", place.how);
		// Takes back the one before it, still waiting: neither is there to let go.
		queueStep(key, "undo", place.how);
		queueStep(key, "redo", place.how);
		const value = refusal(
			queueChange(key, {
				at: "v",
				send: async () => ({ stamp: "never", step: null }),
			}),
		);
		await place.release();
		expect(place.failed).toEqual([
			"c is not as it was. [1 undo and 1 change after it were not made]",
		]);
		// The change let go is told it was, without the words of a refusal of its own.
		expect(await value).toEqual({
			reason: "behind",
			message: "A change before it was not made.",
			behind: null,
		});
		expect(place.sent.map((s) => s.label)).toEqual(["c"]);
		expect(historyOf(key).undo.map((s) => s.label)).toEqual(["a", "b", "c"]);
	});

	it("takes back the Export menu's removals after what is still on its way, each against the version before it", async () => {
		const key = project();
		const place = host("v", { hold: true });
		const removal = (label: string): PlaceStep => ({
			kind: "instance",
			change: { kind: "restore", index: 2, tree: [] },
			label,
		});
		const first = removal("Remove Main");
		const second = removal("Remove Helper");
		made(key, "v", [first]);
		// The second removal is still on its way when Undo is pressed in the menu.
		const removing = queueChange(key, {
			at: "v",
			renumbers: true,
			send: async (stamp) => ({ stamp: await place.take(stamp, "remove"), step: second }),
		});
		const asked: string[] = [];
		const undone = undoStepsInTurn(key, [first, second], async (stamp, change) => {
			asked.push(`${change.kind} at ${stamp}`);
			return { stamp: await place.take(stamp, "put back") };
		});
		await settle();
		// Not sent beside it: two requests at once, the second against a version the first leaves behind.
		expect(asked).toEqual([]);
		await place.release();
		expect(await removing).toBe("v.1");
		await settle();
		expect(asked).toEqual(["restore at v.1"]);
		await place.release();
		await place.release();
		expect(await undone).toEqual({ undone: 2, stamp: "v.3" });
		expect(asked).toEqual(["restore at v.1", "restore at v.2"]);
		expect(historyOf(key).undo).toEqual([]);
	});

	it("has Save, Export and Revert wait for every change on its way, those asked for meanwhile too", async () => {
		const key = project();
		const place = host("v", { hold: true });
		const set = (label: string) =>
			queueChange(key, {
				at: "v",
				send: async (stamp) => ({ stamp: await place.take(stamp, label), step: edit(label) }),
			});
		const changes = [set("one"), set("two")];
		// Ctrl+S with both still on their way: it saved the place as it was,
		// or with only the first in it, and said it had saved.
		const said: string[] = [];
		let saved: string | null = null;
		const save = placeSettled(key, () => said.push("waiting")).then(() => {
			saved = place.stamp();
		});
		await settle();
		expect(said).toEqual(["waiting"]);
		expect(saved).toBeNull();
		await place.release();
		expect(saved).toBeNull();
		// Another, asked for while Save waits: on screen too, so saved too.
		changes.push(set("three"));
		await place.release();
		expect(saved).toBeNull();
		await place.release();
		await save;
		expect(saved).toBe("v.3");
		expect(await Promise.all(changes)).toEqual(["v.1", "v.2", "v.3"]);
		// With nothing on its way there is nothing to wait for, or to say.
		await placeSettled(key, () => said.push("waiting again"));
		expect(said).toEqual(["waiting"]);
	});

	it("is waited for by the place's Save, its Revert, its closing and the Export menu", () => {
		const read = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");
		const app = read("../src/app/App.tsx");
		const before = (text: string, call: string, from: string) => {
			const start = text.indexOf(from);
			expect(start, from).toBeGreaterThan(-1);
			const waits = text.indexOf("placeSettled(", start);
			const calls = text.indexOf(call, start);
			expect(waits, `${from} waits`).toBeGreaterThan(start);
			expect(calls, `${from} calls ${call}`).toBeGreaterThan(waits);
		};
		before(app, "api.placeRevert(model)", "const revertPlace = useCallback(");
		before(app, "placeSaveState(model).unsaved", "const savePlace = useCallback(");
		before(app, "await write()", "const savePlace = useCallback(");
		before(app, "placeSaveState(model).unsaved", "const settleFile = useCallback(");
		const menu = read("../src/app/ExportMenu.tsx");
		before(menu, "!!place && modify,", "async function run()");
		before(menu, "await api.exportProject(", "async function run()");
		before(menu, "api.exportProject(true)", "let live = true;");
	});

	it("goes on to the next request when what follows an answer on screen throws", async () => {
		const key = project();
		const place = host("v");
		made(key, "v", [edit("a"), edit("b")]);
		const thrown: unknown[] = [];
		const onError = (err: unknown) => thrown.push(err);
		process.on("uncaughtException", onError);
		queueStep(key, "undo", {
			...place.how,
			done: () => {
				throw new Error("a fault in the asker");
			},
		});
		queueStep(key, "undo", place.how);
		await settle();
		await new Promise((resolve) => setTimeout(resolve, 0));
		process.off("uncaughtException", onError);
		expect(place.sent.map((s) => s.label)).toEqual(["b", "a"]);
		expect(historyOf(key).redo).toHaveLength(2);
		expect(thrown.map((err) => (err as Error).message)).toEqual(["a fault in the asker"]);
	});

	it("says a move was shown ahead of its answer, with its step, and not one that waits for its answer", async () => {
		const key = project();
		const place = host("v", { hold: true });
		view();
		const drag = move("drag");
		const dragged = queueChange(key, {
			kept: "before the drag",
			at: "v",
			send: async () => ({ stamp: await place.take("v", "drag"), step: drag }),
		});
		await place.release();
		await dragged;
		made(key, "v.1", [edit("a"), ...historyOf(key).undo]);
		const said: string[] = [];
		const how: StepHow = { ...place.how, shown: (step) => said.push(step.label) };
		// The drag's undo is on screen as it is pressed: said then, before its answer.
		queueStep(key, "undo", how);
		expect(said).toEqual(["drag"]);
		// A value's undo is not shown ahead, and neither is said.
		queueStep(key, "undo", how);
		expect(said).toEqual(["drag"]);
		await place.release();
		await place.release();
		expect(place.done).toEqual(["drag", "a"]);
	});

	it("knows which versions number the instances as the last answer's does", async () => {
		const key = project();
		const place = host("v");
		made(key, "v", [rename("Name"), edit("a"), edit("b")]);
		// Nothing answered yet: only the history's own version.
		expect(numberedAsAnswered(key, "v")).toBe(true);
		expect(numberedAsAnswered(key, "u")).toBe(false);
		// Values put back leave every number as it was, whatever version the rows were read at.
		queueStep(key, "undo", place.how);
		await settle();
		queueStep(key, "undo", place.how);
		await settle();
		expect(historyOf(key).stamp).toBe("v.2");
		for (const stamp of ["v", "v.1", "v.2"]) expect(numberedAsAnswered(key, stamp)).toBe(true);
		// A Name put back sorts its instance elsewhere: only the answer's own version holds.
		queueStep(key, "undo", place.how);
		await settle();
		expect(numberedAsAnswered(key, "v.3")).toBe(true);
		for (const stamp of ["v", "v.1", "v.2"]) expect(numberedAsAnswered(key, stamp)).toBe(false);
		// A history something else wrote on is at a version no answer here gave.
		setHistory(key, recorded(historyOf(key), edit("c"), "elsewhere"));
		expect(numberedAsAnswered(key, "v.3")).toBe(false);
		expect(numberedAsAnswered(key, "elsewhere")).toBe(true);
		// And a project with no history has no version to be numbered as.
		expect(numberedAsAnswered(project(), "v")).toBe(false);
	});
});
