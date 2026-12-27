/** Shapes put in the place together by leaving Sculpt are undone there one by one, the last drawn first. */

import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/app/api.js";
import {
	EMPTY,
	historyOf,
	type InstanceStep,
	inverseOf,
	type PlaceStep,
	placeNext,
	redoMadeBy,
	setHistory,
	setPlaceStepper,
	stepPlace,
	undoMadeBy,
} from "../src/app/placeHistory.js";
import { placeQueueIdle, queueChange, queueStep } from "../src/app/placeQueue.js";
import { sendShapes } from "../src/app/placeShapes.js";
import { lineOf } from "../src/app/stepOrder.js";
import { countPieces } from "../src/core/flow/most.js";
import { PATH_STYLE, type PathShape, type Vec } from "../src/core/flow/recipe.js";
import { blankPlaceBytes } from "../src/core/rbx/blankPlace.js";
import { BrushHand } from "../src/extensions/placeEditor/app/shapes/brushHand.js";
import { Sculpture } from "../src/extensions/placeEditor/app/shapes/sculpture.js";
import {
	type ShapesHost,
	ShapesSession,
} from "../src/extensions/placeEditor/app/shapes/session.js";
import { opened, whole } from "./shapeplaces.js";

afterEach(() => vi.restoreAllMocks());

const NAMES = ["Vine", "Alder", "Vine", "Moss", "Bough"];
/** Named so that DataModel, which goes by names, has them in another order than they were drawn in. */
const line = (i: number): PathShape => ({
	type: "path",
	brush: NAMES[i],
	pts: [0, 5, 10].map((y) => ({ p: [i * 20, y, 0] as Vec })),
	face: [0, 0, 1],
	s: PATH_STYLE,
});

let places = 0;
/** A place, and a session of Sculpt over it that is left and gone into again. */
async function open() {
	const on = await opened(blankPlaceBytes());
	const key = `one-by-one-${places++}`;
	setHistory(key, EMPTY);
	vi.spyOn(api, "placeChange").mockImplementation(
		(stamp, change) => on.send(stamp, change) as never,
	);
	const said: string[] = [];
	const send = async (stamp: string, step: PlaceStep) => {
		if (step.kind !== "instance") throw new Error(step.kind);
		const answer = await on.send(stamp, step.change);
		return { stamp: answer.stamp, inverse: inverseOf(step, answer.undo) };
	};
	setPlaceStepper({
		project: () => key,
		step: (which, all) => {
			const done = (step: PlaceStep) => said.push(`${which} ${step.label}`);
			queueStep(key, which, { whole: all, stamp: () => null, send, done });
		},
	});
	const sculpture = new Sculpture(undefined, lineOf(key));
	const nothing = () => undefined;
	let session: ShapesSession;
	const host = {
		...{ canvas: () => null, shot: () => null, scene: () => null, view: () => null },
		...{
			look: () => ({ eye: [0, 0, 60], back: [0, 0, 1], target: [0, 0, 0], dist: 60, pitch: 0 }),
		},
		...{ marked: () => false, stamp: () => "a", shapeRows: () => [], ray: () => [0, 0, -1] },
		...{ redraw: nothing, without: nothing, outline: nothing, pointing: nothing, settled: nothing },
		over: () => session.end(),
		place: { next: placeNext, step: stepPlace },
		unmake: undoMadeBy,
		remake: redoMadeBy,
		make: async (made: Parameters<typeof sendShapes>[0]) => {
			const { stamp, outline } = await on.tree();
			await queueChange(key, {
				at: stamp,
				renumbers: true,
				send: async (against) => {
					const sent = await sendShapes(made, { stamp: against, outline }, nothing);
					return { stamp: sent.answer.stamp, step: sent.step };
				},
			});
			session.placeDrawn();
			return true;
		},
	} as unknown as ShapesHost;
	const sculpt = () => {
		session = new ShapesSession(sculpture, host, new BrushHand(null));
		return session;
	};
	return {
		on,
		key,
		said,
		sculpture,
		sculpt,
		idle: () => placeQueueIdle(key),
		/** What shapes the place has, in the order it has them. */
		there: async () =>
			whole(await on.saved()).flatMap(({ is }) => (/^Model \w+ \d$/.test(is) ? is.slice(6) : [])),
		press: async (which: "undo" | "redo") => {
			stepPlace(which);
			await placeQueueIdle(key);
		},
	};
}
const ALL = ["Vine 1", "Alder 1", "Vine 2", "Moss 1", "Bough 1"];

describe("shapes put in the place together", () => {
	it("go one by one in Build, as they were drawn, and come back so", {
		timeout: 60_000,
	}, async () => {
		const place = await open();
		try {
			const before = whole(await place.on.saved()).map(({ is }) => is);
			const session = place.sculpt();
			for (let i = 0; i < 5; i++) session.act((s) => s.add(line(i)));
			await session.leave();
			expect(await place.there()).toEqual(ALL);
			for (let left = 4; left >= 0; left--) {
				await place.press("undo");
				expect(await place.there()).toEqual(ALL.slice(0, left));
				expect(place.said.at(-1)).toBe(`undo Make ${ALL[left]}`);
			}
			expect(whole(await place.on.saved()).map(({ is }) => is)).toEqual(before);
			expect(placeNext("undo")).toBe(null);
			for (let n = 1; n <= 5; n++) {
				await place.press("redo");
				expect(await place.there()).toEqual(ALL.slice(0, n));
			}
			// And into a Folder that is there.
			const again = place.sculpt();
			for (let i = 0; i < 2; i++) again.act((s) => s.add(line(i)));
			await again.leave();
			expect(await place.there()).toEqual([...ALL, "Vine 3", "Alder 2"]);
			await place.press("undo");
			await place.press("undo");
			expect(await place.there()).toEqual(ALL);
		} finally {
			await place.on.done();
		}
	});

	it("go one a press though they are not there yet, and what was before them stays", async () => {
		const place = await open();
		try {
			const older: InstanceStep = {
				...{ kind: "instance", label: "Older" },
				change: { kind: "delete", index: 0 },
			};
			setHistory(place.key, { ...EMPTY, undo: [older], stamp: (await place.on.tree()).stamp });
			const shapes = [0, 1, 2].map(line);
			const { stamp, outline } = await place.on.tree();
			const made = queueChange(place.key, {
				at: stamp,
				renumbers: true,
				send: async (against) => {
					const counts = shapes.map(countPieces);
					const sent = await sendShapes(
						{ shapes, counts },
						{ stamp: against, outline },
						() => null,
					);
					return { stamp: sent.answer.stamp, step: sent.step };
				},
			});
			stepPlace("undo");
			stepPlace("undo");
			await made;
			await place.idle();
			expect(await place.there()).toEqual(["Vine 1"]);
			expect(historyOf(place.key).undo.map(({ label }) => label)).toEqual(["Older", "Make Vine 1"]);
		} finally {
			await place.on.done();
		}
	});

	it("are all taken up again by Undo in Sculpt, and put there by Redo", async () => {
		const place = await open();
		try {
			const first = place.sculpt();
			for (let i = 0; i < 3; i++) first.act((s) => s.add(line(i)));
			await first.leave();
			const session = place.sculpt();
			session.step("undo");
			await place.idle();
			expect(place.sculpture.shapes).toHaveLength(3);
			expect(await place.there()).toEqual([]);
			session.step("redo");
			await place.idle();
			expect(place.sculpture.shapes).toHaveLength(0);
			expect(await place.there()).toEqual(ALL.slice(0, 3));
			// Undone in Build now, they go one by one still.
			await place.press("undo");
			expect(await place.there()).toEqual(ALL.slice(0, 2));
		} finally {
			await place.on.done();
		}
	});

	it("are never both in the place and in the hand where some were undone in Build", async () => {
		for (const gone of [1, 2, 3]) {
			const place = await open();
			try {
				const first = place.sculpt();
				for (let i = 0; i < 3; i++) first.act((s) => s.add(line(i)));
				await first.leave();
				for (let i = 0; i < gone; i++) await place.press("undo");
				const session = place.sculpt();
				const press = async (which: "undo" | "redo") => {
					session.step(which);
					await place.idle();
					return [place.sculpture.shapes.length, (await place.there()).length];
				};
				const left = 3 - gone;
				if (left > 0) expect(await press("undo")).toEqual([left, 0]);
				for (let n = left - 1; n >= 0; n--) expect(await press("undo")).toEqual([n, 0]);
				expect(await press("undo")).toEqual([0, 0]);
				for (let n = 1; n <= left; n++) expect(await press("redo")).toEqual([n, 0]);
				if (left > 0) expect(await press("redo")).toEqual([0, left]);
				// And on, to those that were undone in Build.
				for (let n = left + 1; n <= 3; n++) expect(await press("redo")).toEqual([0, n]);
				expect(await press("redo")).toEqual([0, 3]);
			} finally {
				await place.on.done();
			}
		}
	});
});
