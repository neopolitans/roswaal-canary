/**
 * The page's queue of changes to the place (placeQueue.ts): undo, redo and
 * drags taken as they are asked for and sent one at a time, each against the
 * version the answer before it gave; a move shown in the 3D view at once from
 * what the view kept; a refusal part-way; and moves mixed with steps that
 * wait for their answers.
 */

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
	onPlaceServer,
	type PlaceServerEvent,
	placeQueueAsked,
	placeQueueBusy,
	placeQueueIdle,
	queueChange,
	queueStep,
	renumbers,
	type StepHow,
	setPlacePredictor,
	stepWaits,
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
		failed: (err) => failed.push((err as Error).message),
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
		setPlaceStepper({ project: key, step: () => undefined });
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
		for (let i = 0; i < 4; i++) await place.release();
		// Sent in order, the redo with the step its undo's answer gave.
		expect(place.sent.slice(3).map((s) => s.label)).toEqual([
			"drag 3",
			"drag 2",
			"drag 1",
			"~drag 1",
		]);
		expect(place.sent.at(-1)?.against).toBe("v.6");
		const h = historyOf(key);
		expect(h.undo.map((s) => s.label)).toEqual(["~~drag 1"]);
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
		setPlaceStepper({ project: key, step: () => undefined });
		const { kinds, heard, stop } = events(key);
		for (let i = 0; i < 5; i++) queueStep(key, "undo", place.how);
		expect(placeSteps()).toBe("0|5");
		for (let i = 0; i < 5; i++) await place.release();
		// e and d were made; c was refused; b and a were never sent.
		expect(place.sent.map((s) => s.label)).toEqual(["e", "d", "c"]);
		expect(place.done).toEqual(["e", "d"]);
		expect(place.failed).toEqual(["c is not as it was."]);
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
		expect(place.failed).toEqual(["The place file has changed. Reload it."]);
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
		setPlaceStepper({ project: key, step: () => undefined });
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
		const drag = await queueChange(key, {
			at: "v",
			send: async () => {
				sent = true;
				return { stamp: "never", step: null };
			},
		});
		expect(drag).toBeNull();
		expect(sent).toBe(false);
		await place.release();
		expect(place.done).toEqual(["Name"]);
	});

	it("lets a drag go with the steps behind a refusal, and says so when it is the one refused", async () => {
		const key = project();
		const place = host("v", { hold: true, refuse: (label) => label === "a" || label === "bad" });
		made(key, "v", [move("a")]);
		const { kinds, stop } = events(key);
		queueStep(key, "undo", place.how);
		let sent = false;
		const behind = queueChange(key, {
			at: "v",
			send: async () => {
				sent = true;
				return { stamp: "never", step: null };
			},
		});
		await place.release();
		expect(await behind).toBeNull();
		expect(sent).toBe(false);
		expect(kinds()).toEqual(["refused"]);
		const bad = queueChange(key, {
			at: place.stamp(),
			send: async (stamp) => ({ stamp: await place.take(stamp, "bad"), step: null }),
		});
		const caught = bad.catch((err: Error) => err.message);
		await place.release();
		expect(await caught).toBe("bad is not as it was.");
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
		await bad.catch(() => undefined);
		expect(heard.at(-1)).toMatchObject({ kind: "refused", ahead: true });
		stop();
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
		setPlaceStepper({ project: key, step: () => undefined });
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
		setPlaceStepper({ project: key, step: () => undefined });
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
		const stale = queueChange(key, {
			at: "v",
			send: async () => {
				sent = true;
				return { stamp: "never", step: null };
			},
		});
		// And one behind that, which would have met a place its asker did not expect.
		const behind = queueChange(key, {
			at: "v.1",
			send: async () => {
				sent = true;
				return { stamp: "never", step: null };
			},
		});
		await place.release();
		expect(await stale).toBeNull();
		expect(await behind).toBeNull();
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
		const behind = await queueChange(key, {
			at: "v",
			send: async () => ({ stamp: "never", step: null }),
		});
		expect(behind).toBeNull();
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
});
