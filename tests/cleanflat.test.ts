/** What a shape drawn in the air and kept still is made: on the flat it was meant for, and as it was drawn (`core/sketches/meant.ts`). */

import { describe, expect, it } from "vitest";
import type { Vec } from "../src/core/flow/recipe.js";
import { POINT } from "../src/core/sketches/line.js";
import type { SketchLine } from "../src/core/sketches/sketch.js";
import { add, apart, dot, sub } from "../src/core/sketches/ways.js";
import { AirHand, block, chances, placeView } from "./airhand.js";
import { byHand, drawnClean, drawnOpen, MEANT, type Spot } from "./cleanhand.js";

const RAD = Math.PI / 180;
/** Where one stands: round the place by `yaw`, looking down by `pitch`, both degrees. */
const from = (yaw: number, pitch: number): Vec => [
	Math.sin(yaw * RAD) * Math.cos(pitch * RAD) * 34,
	3 + Math.sin(pitch * RAD) * 34,
	Math.cos(yaw * RAD) * Math.cos(pitch * RAD) * 34,
];
const VIEWS = [-60, -30, 0, 20, 45, 100].flatMap((yaw) =>
	[4, 14, 26, 42].map((pitch) => from(yaw, pitch)),
);
const AT: Spot[] = [
	[500, 300],
	[650, 480],
	[330, 560],
	[700, 250],
];
const HOUSE = [block([0, 4, -5], [12, 8, 10])];

/** Each kind of shape by an unsteady hand, from every view: how many came out as another, and how far off on the page they are. */
function tried(where: string, name: string, over: number) {
	const { p, as } = MEANT[name];
	const wrong: string[] = [];
	const off: number[] = [];
	VIEWS.forEach((eye, v) => {
		AT.forEach((at, seed) => {
			const chance = chances(seed * 31 + v * 7 + 31);
			const view = placeView(eye, [0, 3, 0], where === "near a house" ? HOUSE : []);
			const hand = new AirHand(chance, 3).from(view);
			if (where === "among lines") {
				hand.line([-5, 0, 0], [5, 0, 0]);
				hand.line([5, 0, 0], [5, 7, 0]);
				hand.line([-5, 0, 0], [-5, 7, 0]);
			}
			const drawn = byHand(p, at, 100 + seed * 12, chance, 0, over);
			const made = drawnClean(view, hand.planes, hand.lines, drawn);
			if (!made.name || !as.includes(made.name)) wrong.push(`${made.name} from ${eye}`);
			off.push(made.off / (100 + seed * 12));
		});
	});
	off.sort((a, b) => a - b);
	return { wrong, median: off[off.length >> 1], worst: off[off.length - 1] };
}

describe.each(["over ground", "near a house", "among lines"])("a shape kept still %s", (where) => {
	it.each(Object.keys(MEANT))(
		"%s is that, and looks as it was drawn",
		(name) => {
			for (const over of [0, 0.3]) {
				const { wrong, median, worst } = tried(where, name, over);
				// The hand itself is off by three or four hundredths at its corners: four sides may be all it says.
				expect(wrong.length, wrong.join("; ")).toBeLessThanOrEqual(name === "rectangle" ? 8 : 3);
				expect(median).toBeLessThan(0.09);
				expect(worst).toBeLessThan(0.26);
			}
		},
		30_000,
	);
});

/**
 * Both of these at once: what a shape is begun on it stays on, seen from
 * anywhere, and it is the shape it was drawn as. A rail far over the ground,
 * looked down at past it, with a mountain behind.
 */
describe("a shape kept still that is begun on a rail", () => {
	const RAIL = [
		block([0, 60, 0], [40, 0.8, 0.8]),
		block([0, 57, -8], [40, 1, 16]),
		...[-18, -9, 0, 9, 18].map((x) => block([x, 58.5, 0], [0.7, 3, 0.7])),
	];
	const EYES: Vec[] = [
		[4, 70, 16],
		[-10, 74, 12],
		[14, 66, 18],
		[0, 78, 20],
	];
	const views = EYES.map((eye) => placeView(eye, [eye[0] * 0.6, 50, -14], RAIL));
	/** How far it is at the least from `p`, in studs: its straight sides have no more points than their ends. */
	const farFrom = ({ points }: SketchLine, p: Vec) => {
		const at = (i: number): Vec => [points[i], points[i + 1], points[i + 2]];
		let least = Number.POSITIVE_INFINITY;
		for (let i = POINT; i < points.length; i += POINT) {
			const [a, way] = [at(i - POINT), sub(at(i), at(i - POINT))];
			const t = Math.min(1, Math.max(0, dot(sub(p, a), way) / (dot(way, way) || 1)));
			least = Math.min(least, apart(p, add(a, way, t)));
		}
		return least;
	};

	it.each(Object.keys(MEANT))("%s is that square on to the eye, and goes through there", (name) => {
		const { p, as } = MEANT[name];
		const wrong: string[] = [];
		for (const view of views)
			for (const x of [-12, -4, 3, 11])
				for (const size of [70, 110]) {
					const chance = chances(size + x * 7 + 100);
					const on: Vec = [x, 60, 0.4];
					const [u, v] = view.page(on);
					const at: Spot = [u - p[0][0] * size, v - p[0][1] * size];
					const { planes } = new AirHand(chance, 3).from(view);
					const { name: is, off, line } = drawnClean(view, planes, [], byHand(p, at, size, chance));
					if (!is || !as.includes(is)) wrong.push(`${is} from ${view.eye} at ${x}`);
					expect(off / size).toBeLessThan(0.26);
					// As far as the clean shape may be off where the hand began, and no further.
					expect(farFrom(line, on), `${view.eye} at ${x}`).toBeLessThan(1.2);
				}
		expect(wrong.length, wrong.join("; ")).toBeLessThanOrEqual(name === "rectangle" ? 3 : 1);
	});
	it("is on it with all of the side that is drawn along it, where it is one that lies there", () => {
		for (const view of views) {
			const corners: Vec[] = [
				[-7, 60, 0.4],
				[3, 60, 0.4],
				[3, 60, 7],
				[-7, 60, 7],
			];
			const chance = chances(5);
			const on = corners.map((p): Spot => {
				const [x, y] = view.page(p);
				return [x, y];
			});
			const { planes } = new AirHand(chance, 3).from(view);
			const made = drawnClean(view, planes, [], byHand(on, [0, 0], 1, chance, 1));
			expect(made.name, `${view.eye}`).toMatch(/Rectangle|Square/);
			for (const x of [-7, -2, 3]) expect(farFrom(made.line, [x, 60, 0.4])).toBeLessThan(1);
		}
	});
});

describe("the flat of a clean shape", () => {
	const drawn = (eye: Vec, p: readonly Spot[], at: Spot, size: number) => {
		const view = placeView(eye, [0, 3, 0]);
		const hand = new AirHand().from(view);
		return drawnClean(
			view,
			hand.planes,
			[],
			byHand(p, at, size, () => 0.5, 1),
		);
	};
	it("is upright where one looks along the ground, and faces who looks down", () => {
		expect(drawn(from(0, 4), MEANT.square.p, [500, 350], 110).out).toEqual([0, 0, 1]);
		const { out, off } = drawn(from(20, 30), MEANT.square.p, [500, 350], 110);
		expect(out?.[1]).toBeGreaterThan(0.4);
		expect(off).toBeLessThan(5);
	});
	it("is the ground for a circle that would be one there", () => {
		const eye = from(0, 42);
		const view = placeView(eye, [0, 3, 0]);
		const round = Array.from({ length: 60 }, (_, i): Spot => {
			const a = (i / 60) * Math.PI * 2;
			const [x, y] = view.page([Math.cos(a) * 5, 0, 4 + Math.sin(a) * 5]);
			return [x, y];
		});
		const made = drawnClean(view, new AirHand().from(view).planes, [], [...round, round[0]]);
		expect(made.name).toBe("Circle");
		expect(made.out?.[1]).toBeCloseTo(1, 3);
	});
	it("is a wall where it is drawn on one, and it looks as drawn there too", () => {
		const view = placeView(from(55, 12), [6, 4, -5], HOUSE);
		const [x, y] = view.page([6, 4, -5]);
		const made = drawnClean(
			view,
			new AirHand().from(view).planes,
			[],
			byHand(MEANT.circle.p, [x, y], 40, () => 0.5, 1),
		);
		expect(made.out).toEqual([1, 0, 0]);
		expect(made.off).toBeLessThan(4);
	});
	it("does not take the next line with it, where it leans", () => {
		const view = placeView(from(0, 30), [0, 3, 0]);
		const { planes } = new AirHand().from(view);
		drawnClean(
			view,
			planes,
			[],
			byHand(MEANT.square.p, [600, 300], 100, () => 0.5, 1),
		);
		expect(planes.plane).toBeNull();
	});
});

it("leaves a line as it was drawn where it only passes others", () => {
	for (const yaw of [-30, 0, 25])
		for (let seed = 1; seed <= 6; seed++) {
			const chance = chances(seed * 17 + yaw + 90);
			const view = placeView(from(yaw, 14), [0, 4, 0]);
			const { planes } = new AirHand().from(view);
			let lines = [
				drawnClean(view, planes, [], byHand(MEANT.square.p, [480, 380], 90, chance)).line,
			];
			for (const [name, at] of [
				["circle", [560, 420]],
				["rectangle", [450, 440]],
			] as const)
				lines = [
					...lines,
					drawnClean(view, planes, lines, byHand(MEANT[name].p, at, 100, chance)).line,
				];
			const wave = Array.from(
				{ length: 60 },
				(_, i): Spot => [330 + i * 6, 400 + seed * 9 + Math.sin(i / 7) * 40],
			);
			expect(drawnOpen(view, planes, lines, wave).off).toBeLessThan(1.5);
		}
});
