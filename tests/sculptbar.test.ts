/** Sculpt and Sketch in the place editor's own chrome: what it keeps, says and where its card stands. */

import { describe, expect, it } from "vitest";
import { shapeGestures } from "../src/extensions/placeEditor/app/shapes/gestures.js";
import { dyeAdded, readDyes } from "../src/extensions/placeEditor/app/shapes/lastDyes.js";
import { besideOf } from "../src/extensions/placeEditor/app/shapes/ShapesCard.jsx";
import { sketchGestures } from "../src/extensions/placeEditor/app/sketches/gestures.js";
import { barGroups, moreActions } from "../src/extensions/placeEditor/app/viewport/viewActions.js";

const red = [
	{ t: 0, c: "#ff0000" },
	{ t: 1, c: "#800000" },
];
const blue = [
	{ t: 0, c: "#0000ff" },
	{ t: 1, c: "#000080" },
];

describe("the last colours", () => {
	it("have the newest first, and each once", () => {
		const both = dyeAdded(dyeAdded([], red), blue);
		expect(both).toEqual([blue, red]);
		expect(dyeAdded(both, [...red])).toEqual([red, blue]);
	});

	it("are read back without what is no colour", () => {
		expect(readDyes([red, [{ t: 0, c: "red" }], "x", [{ t: 2, c: "#ffffff" }, red[0]]])).toEqual([
			red,
		]);
		expect(readDyes({ red })).toEqual([]);
	});
});

describe("the keys said at rest", () => {
	const ask = {
		hand: "mouse" as const,
		mac: false,
		holding: { mods: [], keys: [], codes: [], buttons: 0 },
		dropping: null,
		typing: false,
	} as unknown as Parameters<typeof shapeGestures>[1];
	const loud = (all: ReturnType<typeof shapeGestures>) =>
		all.filter(({ quiet }) => !quiet).map(({ say }) => say);

	it("are those with no button of their own, where the buttons say theirs", () => {
		const view = ["Turn the view", "Make it clean", "Move the view", "Zoom"];
		// And before them the ring and the menu, which nobody finds by looking (May, 29 Dec 2026).
		const every = ["Tool Ring", "Every Tool", "Tool Plaza"];
		const [sculpt, sketch] = [shapeGestures("draw", ask, true), sketchGestures(ask, true)];
		for (const all of [sculpt, sketch]) expect(loud(all).slice(0, 3)).toEqual(every);
		expect(loud(sculpt).sort()).toEqual([...every, ...view, "Set points"].sort());
		expect(loud(sketch).sort()).toEqual([...every, ...view].sort());
		expect(loud(shapeGestures("edit", ask, true))).toContain("Add to what is picked");
		// The others are there to be shown once pressed.
		expect(shapeGestures("draw", ask, true).map(({ say }) => say)).toContain("Rub Out");
	});
});

describe("the card beside what is picked", () => {
	const panel = (left: number, right: number) => ({
		left,
		right,
		top: 58,
		bottom: 900,
		height: 842,
	});
	it("keeps under the top row, above the bar's, and off the panels", () => {
		const room = { top: 60, foot: 760, panels: [panel(10, 270), panel(1300, 1590)] };
		const size = { width: 300, height: 200 };
		const page = [1600, 900] as const;
		expect(besideOf([600, 300, 800, 500], size, room, page)).toEqual([808, 300]);
		// No room at its right for the panel there: its left.
		expect(besideOf([900, 300, 1100, 500], size, room, page)[0]).toBe(592);
		expect(besideOf([600, 700, 800, 800], size, room, page)[1]).toBe(560);
		expect(besideOf([600, 0, 800, 40], size, room, page)[1]).toBe(60);
		// None at either side: at the edge further off.
		expect(besideOf([320, 300, 1200, 600], size, room, page)[0]).toBe(992);
	});
});

describe("the bar", () => {
	it("has its Undo, Focus and panels at the same tiles in every mode", () => {
		const [tools, steps, put, frame, panels] = barGroups(false, true);
		expect([tools.length, put.length]).toEqual([4, 1]);
		expect(steps).toEqual(["undo", "redo"]);
		expect(frame).toEqual(["focus", "fit"]);
		expect(panels).toEqual(["datamodel", "properties"]);
	});

	it("leaves Focus and Fit All to the view's ball where that has them, and loses nothing else", () => {
		const under = ["focus", "fit"];
		const [with_, without] = [barGroups(false, true), barGroups(false, true, true)];
		expect(without.flat()).toEqual(with_.flat().filter((id) => !under.includes(id)));
		expect(moreActions(true, true)).toEqual(moreActions(true).filter((id) => !under.includes(id)));
	});
});
