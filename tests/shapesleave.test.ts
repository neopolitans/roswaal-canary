/** Out of Sculpt: what is drawn goes into the place first, and Undo afterwards takes it from there. */

import { beforeEach, describe, expect, it } from "vitest";
import { PATH_STYLE, type PathShape, type Vec } from "../src/core/flow/recipe.js";
import { BrushHand } from "../src/extensions/placeEditor/app/shapes/brushHand.js";
import { Sculpture } from "../src/extensions/placeEditor/app/shapes/sculpture.js";
import {
	type ShapesHost,
	ShapesSession,
} from "../src/extensions/placeEditor/app/shapes/session.js";
import { modeOf, VIEW_MODES } from "../src/extensions/placeEditor/app/viewport/viewModes.js";

const line = (x: number): PathShape => ({
	type: "path",
	pts: [0, 5, 10].map((y) => ({ p: [x, y, 0] as Vec })),
	face: [0, 0, 1],
	s: PATH_STYLE,
});

let answers = true;
/** Where what was made is: in the place, the last thing done to it, and other things done since. */
let taken = true;
let made = 0;
let session: ShapesSession;
let sculpture: Sculpture;
const host = {
	scene: () => null,
	without: () => undefined,
	stamp: () => "a",
	shapeRows: () => [],
	outline: () => undefined,
	view: () => null,
	canvas: () => null,
	shot: () => null,
	look: () => ({ eye: [0, 0, 60], back: [0, 0, 1], target: [0, 0, 0], dist: 60, pitch: 0 }),
	marked: () => true,
	pointing: () => undefined,
	redraw: () => undefined,
	settled: () => undefined,
	over: () => session.end(),
	unmake: () => taken,
	make: async () => {
		made++;
		if (answers) session.placeDrawn();
		return answers;
	},
} as unknown as ShapesHost;

beforeEach(() => {
	[answers, taken, made] = [true, true, 0];
	sculpture = new Sculpture();
	session = new ShapesSession(sculpture, host, new BrushHand(null));
});

describe("leaving Sculpt", () => {
	it("puts what is drawn in the place", async () => {
		session.act((s) => s.add(line(0)));
		session.frame();
		await Promise.resolve();
		expect(session.getState().waits).toBe(true);
		expect(await session.leave()).toBe(true);
		expect(made).toBe(1);
		expect(sculpture.shapes).toHaveLength(0);
	});

	it("makes nothing where nothing waits", async () => {
		expect(await session.leave()).toBe(true);
		expect(made).toBe(0);
	});

	it("keeps all of it where the place could not be written, and is left all the same", async () => {
		answers = false;
		session.act((s) => s.add(line(0)));
		expect(await session.leave()).toBe(true);
		expect(sculpture.shapes).toHaveLength(1);
		expect(sculpture.waits).toBe(true);
	});

	const again = () => {
		session = new ShapesSession(sculpture, host, new BrushHand(null));
	};
	it("is undone in Sculpt by taking it from the place, and not made again by Redo", async () => {
		session.act((s) => s.add(line(0)));
		await session.leave();
		again();
		session.step("undo");
		expect(sculpture.shapes).toHaveLength(1);
		session.step("redo");
		expect(sculpture.shapes).toHaveLength(1);
	});

	it("is not brought back beside itself once the place was changed after it", async () => {
		session.act((s) => s.add(line(0)));
		await session.leave();
		again();
		taken = false;
		session.step("undo");
		expect(sculpture.shapes).toHaveLength(0);
		expect(session.getState().said).toContain("in the place");
	});
});

describe("the modes", () => {
	it("are told by what is out", () => {
		expect(VIEW_MODES.map(({ id }) => id)).toEqual(["build", "sculpt", "sketch"]);
		expect(modeOf({ shaping: null, sketching: null })).toBe("build");
		expect(modeOf({ shaping: {}, sketching: null })).toBe("sculpt");
		expect(modeOf({ shaping: null, sketching: {} })).toBe("sketch");
	});
});
