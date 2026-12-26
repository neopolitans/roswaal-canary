/** Where a line drawn in the place's own space lies (`core/sketches/planes.ts`), with a hand that is not steady. */

import { describe, expect, it } from "vitest";
import type { Vec } from "../src/core/flow/recipe.js";
import { planeName, relaid } from "../src/core/sketches/planes.js";
import { apart, dot, sub, unit } from "../src/core/sketches/ways.js";
import { AirHand, block, chances, ends, offBy, outward, placeView } from "./airhand.js";

const FRONT = placeView([1, 7, 30], [0, 5, 0]);
const ring = (x: number, y: number, r: number) =>
	Array.from({ length: 60 }, (_, i) => {
		const a = (i / 59) * Math.PI * 2;
		return [x + Math.cos(a) * r, y + Math.sin(a) * r] as const;
	});

describe("a house drawn from two sides", () => {
	const [W, H, T, D] = [6, 8, 12, 10];
	const corner: Record<string, Vec> = {
		left: [-W, 0, 0],
		right: [W, 0, 0],
		eaveLeft: [-W, H, 0],
		eaveRight: [W, H, 0],
		ridge: [0, T, 0],
		backRight: [W, 0, -D],
		eaveBackLeft: [-W, H, -D],
		eaveBackRight: [W, H, -D],
		ridgeBack: [0, T, -D],
	};
	const front = [
		["left", "right"],
		["left", "eaveLeft"],
		["right", "eaveRight"],
		["eaveLeft", "eaveRight"],
		["eaveLeft", "ridge"],
		["eaveRight", "ridge"],
	];
	const orders = {
		"the lines that go back first": [
			["right", "backRight"],
			["eaveRight", "eaveBackRight"],
			["ridge", "ridgeBack"],
			["backRight", "eaveBackRight"],
			["eaveBackRight", "ridgeBack"],
			["eaveLeft", "eaveBackLeft"],
			["eaveBackLeft", "ridgeBack"],
			["eaveBackLeft", "eaveBackRight"],
		],
		"the side first": [
			["eaveRight", "eaveBackRight"],
			["right", "backRight"],
			["backRight", "eaveBackRight"],
			["ridge", "ridgeBack"],
			["ridgeBack", "eaveBackRight"],
		],
	};
	// The third and the fifth look along the ridge and the eaves, where both ways of the house are level on the page.
	const eyes: Vec[] = [
		[26, 9, 24],
		[30, 7, 12],
		[20, 12, 28],
		[24, 16, 20],
		[18, 8, 26],
		[28, 5, 18],
	];
	/** Houses drawn with ends up to `off` pixels from where they are meant, all of whose corners are where they should be. */
	const right = (order: string[][], off: number) => {
		let good = 0;
		for (const eye of eyes)
			for (let seed = 1; seed <= 4; seed++) {
				const hand = new AirHand(chances(seed * 7 + off), off).from(FRONT);
				// A hand goes on from what it drew, not from where that was meant to be.
				const drawn: Record<string, Vec> = {};
				const draws = ([a, b]: string[]) => {
					const line = hand.line(drawn[a] ?? corner[a], drawn[b] ?? corner[b]);
					const [p, q] = ends(line);
					drawn[a] ??= p;
					drawn[b] ??= q;
					return offBy(line, corner[a], corner[b]) < 2;
				};
				const one = front.map(draws).every(Boolean);
				hand.from(placeView(eye, [0, 5, -4]));
				if (order.map(draws).every(Boolean) && one) good++;
			}
		return good;
	};
	it.each(Object.entries(orders))("is one in space, with %s", (_, order) => {
		expect(right(order, 0)).toBe(24);
		expect(right(order, 4)).toBe(24);
		expect(right(order, 8)).toBeGreaterThanOrEqual(20);
	});
});

describe("a house drawn from one side", () => {
	const corner: Record<string, Vec> = {
		left: [-6, 0, 0],
		right: [6, 0, 0],
		eaveLeft: [-6, 8, 0],
		eaveRight: [6, 8, 0],
		top: [0, 12, 0],
		backRight: [6, 0, -10],
		eaveBackRight: [6, 8, -10],
		eaveBackLeft: [-6, 8, -10],
	};
	const front = ["left right", "left eaveLeft", "right eaveRight", "eaveLeft eaveRight"];
	const kinds = {
		// Some of these gables rise just where a line that goes back would.
		"a front with its gable": {
			order: [...front, "eaveLeft top", "eaveRight top"],
			turns: [-50, -40, -30, -20, -10, 0, 10, 20, 30, 40, 50],
			heights: [5, 10, 16, 24],
		},
		"a box as it is seen": {
			order: [
				...front,
				"right backRight",
				"eaveRight eaveBackRight",
				"backRight eaveBackRight",
				"eaveLeft eaveBackLeft",
				"eaveBackLeft eaveBackRight",
			],
			turns: [20, 30, 40, 50],
			heights: [10, 16, 24],
		},
	};
	/** So many times as far off: from there most of its lines are no longer than a letter. */
	it.each(
		Object.entries(kinds).flatMap(([name, kind]) => [
			[name, kind, 1] as const,
			[`${name}, small on the page,`, kind, 3.2] as const,
		]),
	)("%s is one in space", (_, { order, turns, heights }, by) => {
		for (const turn of turns)
			for (const high of heights)
				for (const off of by > 1 ? [0, 1.2] : [0, 4]) {
					const a = (turn * Math.PI) / 180;
					const eye: Vec = [Math.sin(a) * 32 * by, high * by, Math.cos(a) * 32 * by];
					const hand = new AirHand(chances(7 + off), off).from(placeView(eye, [0, 5, -2]));
					const drawn: Record<string, Vec> = {};
					for (const one of order) {
						const [a, b] = one.split(" ");
						const [p, q] = ends(hand.line(drawn[a] ?? corner[a], drawn[b] ?? corner[b]));
						drawn[a] ??= p;
						if (!drawn[b] || hand.last.laid?.takes) drawn[b] = q;
					}
					order.forEach((one, i) => {
						const [a, b] = one.split(" ");
						expect(offBy(hand.lines[i], corner[a], corner[b]), `${one} ${eye}`).toBeLessThan(2.5);
					});
				}
	});
});

describe("a line in the air", () => {
	it("looks the same from where it was drawn, wherever it lies", () => {
		const hand = new AirHand().from(FRONT);
		const raw = ring(500, 300, 90);
		const { points } = hand.draw(raw);
		for (let i = 0; i < raw.length; i += 7) {
			const at = FRONT.page([points[i * 5], points[i * 5 + 1], points[i * 5 + 2]]);
			expect(at[0]).toBeCloseTo(raw[i][0], 1);
			expect(at[1]).toBeCloseTo(raw[i][1], 1);
		}
	});
	it("is upright though the ground is behind it, and lies there where it is a plan of something", () => {
		const low = placeView([0, 6, 30], [0, 2, 0]);
		expect(outward(new AirHand().from(low).draw(ring(500, 480, 120)))).toEqual([0, 0, 1]);
		const above = placeView([0, 30, 18], [0, 0, 0]);
		expect(outward(new AirHand().from(above).draw(ring(500, 420, 120)))[1]).toBeCloseTo(1);
	});
	it("stands on the ground with a tall line that ends there, and takes those before it along", () => {
		const hand = new AirHand().from(FRONT);
		const circle = hand.draw(ring(500, 250, 60));
		const was = ends(circle)[0];
		// Down to the ground nearer than the circle was.
		const post = hand.line([3, 7, 6], [3, 0, 6]);
		expect(ends(post)[1][1]).toBeCloseTo(0, 1);
		expect(ends(post)[1][2]).toBeCloseTo(6, 0);
		const [moved] = hand.lines;
		expect(moved).not.toBe(circle);
		expect(ends(moved)[0][2]).toBeCloseTo(6, 0);
		const [a, b] = [FRONT.page(was), FRONT.page(ends(moved)[0])];
		expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(0.5);
		expect(relaid(circle, { o: [0, 0, 6], n: [0, 0, 1] }).wide).toBeLessThan(circle.wide);
	});
	it("shares its flat with those before it, and has a number they share", () => {
		const hand = new AirHand().from(FRONT);
		hand.line([-6, 0, 0], [6, 0, 0]);
		const other = hand.draw(ring(520, 260, 40));
		expect(outward(other)).toEqual([0, 0, 1]);
		expect(other.lies?.group).toBe(hand.lines[0].lies?.group);
	});
});

describe("a line and what is built", () => {
	const house = [block([0, 4, -5], [12, 8, 10])];
	const side = placeView([24, 9, 14], [0, 4, -4], house);

	it("lies on a wall it is drawn on", () => {
		const [x, y] = side.page([6, 4, -5]);
		const circle = new AirHand().from(side).draw(ring(x, y, 50));
		expect(outward(circle)).toEqual([1, 0, 0]);
		for (const p of ends(circle)) expect(p[0]).toBeCloseTo(6.02, 1);
	});
	it("runs from a corner to a corner", () => {
		const two = [...house, block([20, 3, -25], [8, 6, 8])];
		const see = placeView([10, 14, 30], [8, 3, -10], two);
		const hand = new AirHand(chances(3), 5).from(see);
		const line = hand.line([6, 8, 0], [16, 6, -21]);
		expect(offBy(line, [6, 8, 0], [16, 6, -21])).toBeLessThan(0.05);
		expect(hand.last.start?.built).toBe("corner");
	});
	it("is not begun on a corner behind something", () => {
		const hand = new AirHand().from(side);
		hand.planes.look(side, []);
		const [x, y] = side.page([-6, 0, -10]);
		expect(hand.planes.touch(x, y, 5, null)).toBeNull();
		const [u, v] = side.page([6, 8, 0]);
		expect(hand.planes.touch(u, v, 17, null)).toMatchObject({ built: "corner", p: [6, 8, 0] });
	});
});

describe("a line begun on what is seen", () => {
	/** A deck's rail far over the ground, looked down at past it; the ground is no more than so far off. */
	const rail = [
		block([0, 60, 0], [40, 0.8, 0.8]),
		block([0, 57, -8], [40, 1, 16]),
		...[-18, -9, 0, 9, 18].map((x) => block([x, 58.5, 0], [0.7, 3, 0.7])),
	];
	const eyes: Vec[] = [
		[4, 70, 16],
		[-10, 74, 12],
		[14, 66, 18],
	];
	const box = ([x, y]: readonly number[], wide: number, high: number) => {
		const at = [
			[x, y],
			[x + wide, y - 4],
			[x + wide + 3, y + high],
			[x + 2, y + high + 3],
			[x + 1, y + 6],
		];
		return at
			.slice(1)
			.flatMap((q, i) =>
				Array.from({ length: 24 }, (_, k): [number, number] => [
					at[i][0] + ((q[0] - at[i][0]) * (k + 1)) / 24,
					at[i][1] + ((q[1] - at[i][1]) * (k + 1)) / 24,
				]),
			);
	};
	it("goes through there, whatever is behind the rest of it, and so does the next", () => {
		for (const eye of eyes) {
			const view = placeView(eye, [eye[0] * 0.6, 50, -14], rail);
			const hand = new AirHand().from(view);
			for (const x of [-12, -3, 5]) {
				const on: Vec = [x, 60, 0.4];
				const start = view.page(on);
				const guess = hand.planes;
				guess.look(view, hand.lines);
				expect(guess.guess(start[0], start[1], 17).air).toBeFalsy();
				const line = hand.draw([[start[0], start[1]], ...box(start, 150, 190)]);
				expect(apart(ends(line)[0], on), `${eye} ${x}`).toBeLessThan(0.75);
				// And its end, which is beside its beginning on the page, is there too.
				expect(apart(ends(line)[1], on)).toBeLessThan(1.5);
			}
		}
	});
	it("keeps to a rail all the way that it goes along it, and not at one corner alone", () => {
		for (const eye of eyes) {
			const view = placeView(eye, [eye[0] * 0.6, 50, -14], rail);
			const [a, b] = [view.page([-9, 60, 0.4]), view.page([1, 60, 0.4])];
			const to = ([x, y]: readonly number[], [u, v]: readonly number[]) =>
				Array.from({ length: 30 }, (_, i): [number, number] => {
					const t = i / 29;
					return [x + (u - x) * t + Math.sin(i) * 1.5, y + (v - y) * t + Math.cos(i * 2) * 1.5];
				});
			// Along the rail, down past it into the air, and back to where it began.
			const [c, d] = [
				[b[0] + 20, b[1] + 170],
				[a[0] + 10, a[1] + 180],
			];
			const line = new AirHand()
				.from(view)
				.draw([...to(a, b), ...to(b, c), ...to(c, d), ...to(d, a)]);
			for (let i = 0; i < 30; i++) {
				const [, y, z] = line.points.subarray(i * 5, i * 5 + 3);
				expect(Math.hypot(y - 60, z - 0.4), `${eye} ${i}`).toBeLessThan(0.7);
			}
		}
	});
	it("is in the air where nothing is, or what is far behind all else, and that is said before", () => {
		const view = placeView([4, 70, 16], [2, 58, -4], rail);
		const { planes } = new AirHand().from(view);
		planes.look(view, []);
		const [x, y] = view.page([-26, 58, 2]);
		expect(planes.guess(x, y, 17)).toMatchObject({ air: true, start: null });
		const [u, v] = view.page([3, 60, 0.4]);
		expect(planes.guess(u, v, 17).start).not.toBeNull();
	});
	it("stays on the flat in hand before what is further off", () => {
		const view = placeView([4, 70, 16], [2, 58, -4], rail);
		const hand = new AirHand().from(view);
		const [x, y] = view.page([-3, 60, 0.4]);
		const one = hand.draw([[x, y], ...box([x, y], 120, 140)]);
		// Beside it, with the ground far under: more of the same thing.
		const two = hand.draw(box([x + 60, y + 60], 40, 40));
		expect(two.lies?.group).toBe(one.lies?.group);
		expect(outward(two)).toEqual(outward(one));
	});
});

describe("a plane chosen by hand", () => {
	it("is each of the ways there are in turn, through the same place", () => {
		const hand = new AirHand().from(placeView([20, 14, 24], [0, 4, 0]));
		hand.line([-6, 0, 0], [6, 0, 0]);
		const at = ends(hand.lines[0])[1];
		const names = Array.from({ length: 5 }, () => {
			const plane = hand.planes.next(at);
			expect(Math.abs(dot(sub(at, plane.o), plane.n))).toBeLessThan(1e-6);
			return planeName(plane);
		});
		expect(new Set(names)).toEqual(new Set(["Front", "Side", "Level", "Facing you"]));
		expect(names[4]).toBe(names[0]);
	});
	it("is kept until the view is turned after a line on it", () => {
		const hand = new AirHand().from(FRONT);
		hand.line([-6, 0, 0], [6, 0, 0]);
		while (planeName(hand.planes.next([6, 0, 0])) !== "Level");
		expect(Math.abs(outward(hand.draw(ring(500, 500, 50)))[1])).toBe(1);
		expect(hand.planes.plane?.chosen).toBe(true);
		hand.from(placeView([20, 9, 22], [0, 4, 0]));
		hand.draw(ring(500, 300, 50));
		expect(hand.planes.plane?.chosen).toBe(false);
	});
	it("is a sheet to look square at, as large as the lines on it", () => {
		const hand = new AirHand().from(FRONT);
		hand.line([-6, 0, 0], [6, 0, 0]);
		hand.line([-6, 0, 0], [-6, 8, 0]);
		hand.planes.look(FRONT, hand.lines);
		const sheet = hand.planes.sheet();
		expect(sheet?.size[0]).toBeCloseTo(12 * 1.15, 0);
		expect(sheet?.size[1]).toBeCloseTo(8 * 1.15, 0);
		expect(apart(sheet?.at ?? [], [0, 4, 0])).toBeLessThan(0.5);
		expect(unit(sheet?.right ?? [])).toEqual([1, 0, 0]);
	});
});
