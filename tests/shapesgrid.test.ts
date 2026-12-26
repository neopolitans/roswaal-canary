/** The grid: that it shows the very sheet a line begun there is drawn on, whichever way it is drawn and from wherever it is seen; and how it is turned and moved. */

import { beforeEach, describe, expect, it } from "vitest";
import type { Vec } from "../src/core/flow/recipe.js";
import type { Standing } from "../src/core/flow/tie.js";
import { BrushHand, isLine } from "../src/extensions/placeEditor/app/shapes/brushHand.js";
import {
	Drawing,
	type Follow,
	type LineHost,
	type Sheet,
} from "../src/extensions/placeEditor/app/shapes/drawing.js";
import {
	countedFrom,
	farOf,
	linesOn,
	nextSheet,
	pushed,
	sheetAt,
	sheetName,
	squareOn,
} from "../src/extensions/placeEditor/app/shapes/grid.js";
import { GridHand } from "../src/extensions/placeEditor/app/shapes/gridHand.js";
import { WheelSteps } from "../src/extensions/placeEditor/app/shapes/listen.js";
import {
	cross,
	dot,
	length,
	PEN,
	sub,
	unit,
} from "../src/extensions/placeEditor/app/shapes/strokes.js";
import { WetStroke } from "../src/extensions/placeEditor/app/shapes/wet.js";
import { type Camera, camera, clock, event } from "./shapeshand.js";
import { block, thingsHost } from "./windhand.js";

const PLACE: Standing[] = [
	block({ p: [0, -1, 0], s: [60, 2, 60] }),
	block({ p: [0, 6, -8], s: [16, 12, 2] }),
	block({ p: [9, 3, 2], s: [3, 6, 3], turn: 0.6 }),
];
const VIEWS: Record<string, Camera> = {
	"in front": camera([0, 7, 28], [0, 5, 0]),
	"from the left": camera([-26, 12, 12], [0, 4, 0]),
	"from high up": camera([4, 34, 9], [0, 0, 0]),
	"straight down": camera([0.01, 40, 0.5], [0, 0, 0]),
	"up at the sky": camera([0, 3, 20], [0, 30, -10]),
	"with nothing there": camera([100, 60, 130], [100, 60, 100]),
};
/** Places of the page: on the wall, the floor, the post, in the air. */
const SPOTS = [
	[500, 400],
	[320, 240],
	[700, 520],
	[540, 120],
	[180, 640],
] as const;

function gridOn(host: LineHost, brushes: BrushHand, follow: Follow, snap = 0) {
	const seen: { flown: unknown } = { flown: null };
	const grid: GridHand = new GridHand(
		{
			line: { ...host, sheet: () => grid.kept },
			brushes,
			follow: () => follow,
			stand: () => [],
			snap: () => snap,
			middle: () => ({ x: 500, y: 400 }),
			fly: (to) => {
				seen.flown = to;
				return { target: [0, 0, 0], yaw: 0, pitch: 0, dist: 1 };
			},
			redraw: () => undefined,
			changed: () => undefined,
		},
		() => clock.now,
	);
	grid.set(true);
	return { grid, seen };
}
/** How far `p` is off `sheet`, studs. */
const off = ({ p, n }: Sheet, q: readonly number[]) => Math.abs(dot(sub(q as Vec, p), n));

beforeEach(() => {
	clock.now = 1000;
});

describe.each(Object.entries(VIEWS))("the grid, seen %s", (_, see) => {
	it.each([
		["silk", "auto"],
		["silk", "on"],
		["silk", "off"],
		["paper-streamers", "auto"],
		["ivy", "auto"],
		["silk", "put"],
		["paper-streamers", "put"],
	] as const)("is the sheet %s is drawn on, %s", (id, how) => {
		const follow = how === "put" ? "auto" : how;
		const brushes = new BrushHand(null);
		brushes.take(id);
		const host = thingsHost(PLACE, see);
		const { grid } = gridOn(host, brushes, follow);
		for (const [x, y] of SPOTS) {
			grid.free();
			grid.over(x, y);
			if (how === "put") {
				grid.next();
				grid.push(3);
			}
			const shown = grid.shown();
			const { brush, size } = brushes;
			if ("kind" in brush) throw new Error("no line");
			const line = new Drawing(
				{ ...host, sheet: () => grid.kept },
				{ brush, ...size },
				() => PEN,
				follow,
				false,
				() => clock.now,
			);
			line.hear(event(x, y));
			line.feed();
			const drawn = line.sheetNow;
			// Not on the sheet there: neither shows anything.
			if (!shown || !drawn) {
				expect(shown === null).toBe(drawn === null);
				continue;
			}
			expect(shown.on).toBe(drawn.on);
			expect(Math.abs(dot(shown.sheet.n, drawn.n))).toBeGreaterThan(0.9999);
			expect(off(shown.sheet, drawn.p)).toBeLessThan(0.001);
			if (shown.on) continue;
			// And in the air all of the line is on it.
			for (let i = 1; i < 12; i++) {
				clock.now += 12;
				line.hear(event(x + i * 9, y - i * 5));
				line.feed();
			}
			const at = line.sheetNow;
			if (at && !at.on) expect(off(shown.sheet, at.p)).toBeLessThan(0.001);
		}
	});

	it("is the level water lies on", () => {
		const brushes = new BrushHand(null);
		brushes.take("great-wave");
		const { brush, size } = brushes;
		if (isLine(brush)) throw new Error("no water");
		const host = thingsHost(PLACE, see);
		const { grid } = gridOn(host, brushes, "auto");
		for (const [x, y] of SPOTS) {
			grid.over(x, y);
			const stroke = new WetStroke(
				host,
				{ brush, ...size },
				() => PEN,
				false,
				() => clock.now,
			);
			stroke.hear(event(x, y));
			stroke.feed();
			const [shown, drawn] = [grid.shown(), stroke.sheetNow];
			if (!shown || !drawn) throw new Error("nothing");
			expect(shown.sheet.n).toEqual([0, 1, 0]);
			expect(off(shown.sheet, drawn.p)).toBeLessThan(0.001);
			expect(shown.on).toBe(drawn.on);
		}
	});
});

describe("a sheet put there by hand", () => {
	const see = VIEWS["in front"];
	const eye = see.eye;
	const at = (x: number, y: number) => ({ eye, dir: see.ray(x, y) });

	it("goes on to the next way it may face, never edge on, and comes round again", () => {
		let sheet: Sheet = { p: [0, 5, 0], n: see.back };
		const names: string[] = [];
		for (let i = 0; i < 8; i++) {
			sheet = nextSheet(sheet, { eye, back: see.back, face: null });
			names.push(sheetName(sheet.n, see.back));
			expect(sheet.p).toEqual([0, 5, 0]);
			expect(Math.abs(dot(sheet.n, unit(sub(eye, sheet.p))))).toBeGreaterThan(0.04);
		}
		// Seen right along it, the way the world goes to the side is none to draw on.
		expect(new Set(names)).toEqual(new Set(["Level", "Front"]));
		const aside = nextSheet(
			{ p: [0, 5, 0], n: [0, 1, 0] },
			{ eye: [20, 18, 20], back: unit([20, 13, 20]), face: unit([1, 0.3, 0.2]) },
		);
		expect(sheetName(aside.n, see.back)).toBe("Front");
	});

	it("moves by the steps of the snap, on to them first, and by a share of how far off it is with none", () => {
		const front: Sheet = { p: [0, 0, 3.4], n: [0, 0, 1] };
		const here = at(500, 400);
		expect(pushed(front, here, 1, 1).p[2]).toBeCloseTo(3);
		expect(pushed(front, here, 2, 1).p[2]).toBeCloseTo(2);
		expect(pushed(front, here, -1, 1).p[2]).toBeCloseTo(4);
		expect(pushed({ ...front, n: [0, 0, -1] }, here, 1, 1).p[2]).toBeCloseTo(3);
		// From afar several at once, on to a step all the same.
		expect(pushed({ p: [0, 0, -71.3], n: [0, 0, 1] }, here, 1, 0.5).p[2]).toBeCloseTo(-72.5);
		// One that is aslant goes by whole steps from where it is.
		const lean: Sheet = { p: [0, 5, 0], n: unit([0.2, 0.1, 1]) };
		expect(length(sub(pushed(lean, here, 1, 2).p, lean.p))).toBeCloseTo(2);
		const [was, now] = [front, pushed(front, here, 4, 0)].map((one) => farOf(one, here) ?? 0);
		expect(now / was).toBeCloseTo(1.06 ** 4);
		// Not through the eye, and not behind it.
		expect(pushed({ p: [0, 0, 27.8], n: [0, 0, 1] }, here, -1, 1).p[2]).toBe(27.8);
	});

	it("is as far off as it is slid to, where the hand is", () => {
		for (const n of [[0, 0, 1], see.back, unit([0.4, 0.2, 1])] as Vec[]) {
			const here = at(420, 300);
			expect(farOf(sheetAt({ p: [0, 5, 0], n }, here, 40, 0), here)).toBeCloseTo(40);
		}
		const snapped = sheetAt({ p: [0, 5, 0], n: [0, 0, 1] }, at(420, 300), 40, 2);
		expect(snapped.p[2] / 2).toBeCloseTo(Math.round(snapped.p[2] / 2));
	});

	it("has its lines square to each other, on it, and on the world's steps", () => {
		for (const n of [[0, 1, 0], [0, 0, 1], [1, 0, 0], see.back, unit([0.4, 0.5, 1])] as Vec[]) {
			const { x, y } = linesOn(n, see.back);
			for (const v of [x, y]) {
				expect(length(v)).toBeCloseTo(1);
				expect(dot(v, n)).toBeCloseTo(0);
			}
			expect(dot(x, y)).toBeCloseTo(0);
		}
		expect(countedFrom({ p: [3.2, 7, 9.1], n: [0, 1, 0] })).toEqual([0, 7, 0]);
	});

	it("is looked square at from the side one is on, as far off as it was", () => {
		for (const n of [[0, 0, 1], [0, 0, -1], unit([0.6, 0.2, 1])] as Vec[]) {
			const to = squareOn({ p: [0, 5, 0], n }, at(500, 400), see.back);
			if (!to) throw new Error("not seen");
			const back: Vec = [
				Math.cos(to.pitch) * Math.sin(to.yaw),
				Math.sin(to.pitch),
				Math.cos(to.pitch) * Math.cos(to.yaw),
			];
			expect(Math.abs(dot(back, n))).toBeGreaterThan(0.9999);
			expect(dot(back, see.back)).toBeGreaterThan(0);
			expect(to.dist).toBeCloseTo(length(sub(to.target, eye)));
		}
		expect(cross([0, 1, 0], [0, 0, 1])).toEqual([1, 0, 0]);
	});
});

describe("its key", () => {
	const host = thingsHost(PLACE, VIEWS["in front"]);
	const open = () => gridOn(host, new BrushHand(null), "auto", 1).grid;

	it("is out once pressed and away once pressed again, but for a scroll meanwhile", () => {
		const grid = open();
		grid.set(false);
		grid.hold(true);
		expect(grid.on).toBe(true);
		grid.hold(false);
		expect(grid.on).toBe(true);
		grid.hold(true);
		grid.push(1);
		grid.hold(false);
		expect(grid.on).toBe(true);
		const { kept } = grid;
		expect(kept).not.toBeNull();
		grid.hold(true);
		grid.hold(false);
		expect(grid.on).toBe(false);
		expect(grid.kept).toBeNull();
		// Out again it is where it was put; and by itself once it is let go of.
		grid.set(true);
		expect(grid.kept).toBe(kept);
		grid.free();
		expect(grid.kept).toBeNull();
	});
	it("takes a wheel's notch for a step, and adds up what fingers scroll", () => {
		const steps = new WheelSteps();
		const by = (deltaY: number, deltaMode = 0) => steps.read({ deltaX: 0, deltaY, deltaMode });
		expect([by(-100), by(120), by(3, 1), by(-300)]).toEqual([1, -1, -1, 3]);
		expect(Array.from({ length: 9 }, () => by(-8)).reduce((sum, v) => sum + v, 0)).toBe(2);
	});
});
