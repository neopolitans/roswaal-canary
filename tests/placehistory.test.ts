/**
 * The place's undo and redo stacks, and which history Ctrl+Z reaches: the
 * place's while its tab is in front, the graph's otherwise.
 */

import { describe, expect, it } from "vitest";

import {
	applied,
	EMPTY,
	historyOf,
	LIMIT,
	onPlaceSteps,
	type PlaceStep,
	placeHasKeys,
	placeNext,
	placeSteps,
	recorded,
	STEPS_BUDGET,
	seen,
	setHistory,
	setPlaceInFront,
	setPlaceStepper,
	setStepsAhead,
	setStepsBudget,
	stepPlace,
	taken,
	undoKey,
} from "../src/app/placeHistory.js";
import { stepTime } from "../src/app/stepOrder.js";

const step = (label: string): PlaceStep => ({
	kind: "property",
	index: 3,
	property: "Ambient",
	raw: { type: "Color3", value: [0, 0, 0] },
	label,
});

describe("the place's history", () => {
	it("undoes the last change first, and redoes what it undid", () => {
		let h = seen(EMPTY, "s0");
		h = recorded(h, step("a"), "s1");
		h = recorded(h, step("b"), "s2");
		const first = taken(h, "undo")!;
		expect(first.step.label).toBe("b");
		h = applied(first.rest, "undo", step("b again"), "s3");
		expect(h.undo.map((s) => s.label)).toEqual(["a"]);
		expect(h.redo.map((s) => s.label)).toEqual(["b again"]);
		expect(h.stamp).toBe("s3");
		const back = taken(h, "redo")!;
		h = applied(back.rest, "redo", step("b undo"), "s4");
		expect(h.undo.map((s) => s.label)).toEqual(["a", "b undo"]);
		expect(h.redo).toEqual([]);
	});

	it("forgets what to redo once a new change is made", () => {
		let h = recorded(seen(EMPTY, "s0"), step("a"), "s1");
		const t = taken(h, "undo")!;
		h = applied(t.rest, "undo", step("redo a"), "s2");
		h = recorded(h, step("c"), "s3");
		expect(h.redo).toEqual([]);
		expect(h.undo.map((s) => s.label)).toEqual(["c"]);
	});

	it("starts again after a change it cannot undo, or one made elsewhere", () => {
		let h = recorded(seen(EMPTY, "s0"), step("a"), "s1");
		expect(recorded(h, null, "s2").undo).toEqual([]);
		// A version it wrote, read late, keeps it; one it never saw empties it.
		expect(seen(h, "s0").undo).toHaveLength(1);
		expect(seen(h, "s1").undo).toHaveLength(1);
		h = seen(h, "studio-saved");
		expect(h.undo).toEqual([]);
		expect(h.stamp).toBe("studio-saved");
		// An undo that leaves nothing to redo it empties the redo stack.
		h = recorded(h, step("x"), "s5");
		const t = taken(h, "undo")!;
		expect(applied(t.rest, "undo", null, "s6").redo).toEqual([]);
	});

	it("keeps the last thousand", () => {
		expect(LIMIT).toBe(1000);
		let h = seen(EMPTY, "s");
		for (let i = 0; i < LIMIT + 5; i++) h = recorded(h, step(String(i)), `s${i}`);
		expect(h.undo).toHaveLength(LIMIT);
		expect(h.undo[0].label).toBe("5");
		expect(taken(EMPTY, "undo")).toBeNull();
	});

	it("keeps steps to a size, the oldest let go and the newest always kept", () => {
		const big = (label: string, chars: number): PlaceStep => ({
			kind: "property",
			index: 0,
			property: "Name",
			raw: { type: "String", value: "x".repeat(chars) } as never,
			label,
		});
		setStepsBudget(10_000);
		try {
			let h = seen(EMPTY, "s");
			for (let i = 0; i < 10; i++) h = recorded(h, big(String(i), 3_000), `s${i}`);
			// About 3,100 characters each: three fit.
			expect(h.undo.map((s) => s.label)).toEqual(["7", "8", "9"]);
			// One bigger than the whole budget is still kept, alone.
			h = recorded(h, big("huge", 50_000), "s10");
			expect(h.undo.map((s) => s.label)).toEqual(["huge"]);
			// Redo is held to it the same way.
			let r = seen(EMPTY, "r");
			for (let i = 0; i < 5; i++) r = recorded(r, big(String(i), 3_000), `r${i}`);
			expect(r.undo).toHaveLength(3);
			// Each undone step goes to redo, held to the budget as undo is.
			r = { ...r, redo: [big("a", 3_000), big("b", 3_000), big("c", 3_000)] };
			const t = taken(r, "undo")!;
			r = applied(t.rest, "undo", t.step, "u");
			expect(r.redo.map((s) => s.label)).toEqual(["b", "c", "4"]);
		} finally {
			setStepsBudget(STEPS_BUDGET);
		}
	});
});

describe("Ctrl+Z", () => {
	const key = (
		k: string,
		mods: Partial<Record<"ctrlKey" | "metaKey" | "shiftKey" | "altKey", boolean>>,
	) => undoKey({ key: k, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods });

	it("is undo, with Shift or as Y redo, with Ctrl or Cmd", () => {
		expect(key("z", { ctrlKey: true })).toBe("undo");
		expect(key("z", { metaKey: true })).toBe("undo");
		expect(key("Z", { ctrlKey: true, shiftKey: true })).toBe("redo");
		expect(key("y", { ctrlKey: true })).toBe("redo");
		expect(key("z", {})).toBeNull();
		expect(key("z", { ctrlKey: true, altKey: true })).toBeNull();
		expect(key("x", { ctrlKey: true })).toBeNull();
	});

	it("reaches the place's history while its tab is in front, and the graph's otherwise", () => {
		setPlaceInFront(false);
		expect(placeHasKeys(null)).toBe(false);
		setPlaceInFront(true);
		expect(placeHasKeys(null)).toBe(true);
		setPlaceInFront(false);
		expect(placeHasKeys(null)).toBe(false);
	});
});

// The viewport bar's Undo and Redo, where a touch screen has no Ctrl+Z
// (the author, on an iPad, 15 Dec 2026).
describe("the bar's Undo and Redo", () => {
	it("have nothing to do until a history's holder gives its step", () => {
		setPlaceStepper(null);
		expect(placeSteps()).toBe("0|0");
		stepPlace("undo");
	});

	it("counts the steps of the project that is open now, not of the one when the view came up", () => {
		let open = "";
		setPlaceStepper({ project: () => open, step: () => undefined });
		open = "opened-after";
		const step = { kind: "property", index: 1, property: "Name", raw: null, label: "x" } as never;
		setHistory("opened-after", recorded(historyOf("opened-after"), step, "s1"));
		expect(placeSteps()).toBe("1|0");
		setPlaceStepper(null);
	});

	it("say what is next each way, when it was done, and what is asked for and not answered yet", () => {
		setPlaceStepper({ project: () => "next-test", step: () => undefined });
		expect(placeNext("undo")).toBeNull();
		setHistory("next-test", recorded(EMPTY, step("a"), "v1"));
		const between = stepTime();
		setHistory("next-test", recorded(historyOf("next-test"), step("b"), "v2"));
		expect(placeNext("undo")?.label).toBe("b");
		expect(placeNext("undo")?.at).toBeGreaterThan(between);
		// Asked for: the queue counts it as undone before the place has answered.
		stepPlace("undo");
		const asked = stepTime();
		setStepsAhead(() => [1, 1]);
		expect(placeNext("undo")?.label).toBe("a");
		expect(placeNext("undo")?.at).toBeLessThan(between);
		expect(placeNext("redo")).toMatchObject({ label: "b", at: asked - 1 });
		setStepsAhead(null);
		setPlaceStepper(null);
	});

	it("follow the history, and step it through its holder", () => {
		const heard: string[] = [];
		const stop = onPlaceSteps(() => heard.push(placeSteps()));
		const asked: string[] = [];
		setPlaceStepper({ project: () => "bar-test", step: (which) => asked.push(which) });
		setHistory("bar-test", recorded(EMPTY, step("Colour"), "v2"));
		expect(placeSteps()).toBe("1|0");
		stepPlace("undo");
		stepPlace("redo");
		expect(asked).toEqual(["undo", "redo"]);
		expect(heard).toEqual(["0|0", "1|0"]);
		stop();
		setPlaceStepper(null);
	});
});
