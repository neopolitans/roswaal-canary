/** Lines sketched over a railing, with stairs far behind it: on the railing, and on what is seen through it where that is what the hand draws on. */

import { describe, expect, it } from "vitest";
import type { Vec } from "../src/core/flow/recipe.js";
import { POINT } from "../src/core/sketches/line.js";
import type { PlaceView } from "../src/core/sketches/planes.js";
import type { SketchLine } from "../src/core/sketches/sketch.js";
import { add, dot, sub } from "../src/core/sketches/ways.js";
import { seenThrough } from "../src/extensions/placeEditor/app/shapes/feel.js";
import { PEN } from "../src/extensions/placeEditor/app/shapes/strokes.js";
import { SketchStroke } from "../src/extensions/placeEditor/app/sketches/stroke.js";
import type { DeepShot } from "../src/extensions/placeEditor/app/viewport/deepShot.js";
import { AirHand, block, placeView } from "./airhand.js";
import { event } from "./shapeshand.js";

const steps = (from: number, to: number, by: number) =>
	Array.from({ length: Math.round((to - from) / by) + 1 }, (_, i) => from + i * by);
const RAILING = [
	block([0, 12, 0], [40, 0.4, 0.4]),
	block([0, 8, 0], [40, 0.4, 0.4]),
	...steps(-20, 20, 2.5).map((x) => block([x, 10, 0], [0.3, 4, 0.3])),
];
const STAIRS = steps(0, 30, 2).map((y) => block([0, y, -40 - y], [200, 2, 6]));

/** The view of it, which knows what the gaps are in: 24 pixels a stud at the railing. */
function look(eye: Vec = [4, 13, 34]): { view: PlaceView; far: (x: number, y: number) => number } {
	const view = placeView(eye, [0, 10, 0], [...RAILING, ...STAIRS]);
	const far = (x: number, y: number) => {
		const spot = view.seen(x, y);
		return spot ? -dot(sub(spot.p, view.eye), view.back) : Number.POSITIVE_INFINITY;
	};
	const before = (x: number, y: number) => {
		const at = seenThrough(far, x, y, false);
		const spot = at && view.seen(at.x, at.y);
		return at && spot && { p: add(view.eye, view.ray(x, y), at.far), n: spot.n, far: at.far };
	};
	return { view: Object.assign(view, { before }), far };
}
const { view: VIEW, far: FAR } = look();
const way = (a: Vec, b: Vec, n = 40, view = VIEW) => {
	const [from, to] = [view.page(a), view.page(b)];
	return Array.from({ length: n }, (_, i): [number, number] => [
		from[0] + ((to[0] - from[0]) * i) / (n - 1),
		from[1] + ((to[1] - from[1]) * i) / (n - 1),
	]);
};
/** How far behind the railing each of its points is. */
const behind = ({ points }: SketchLine) =>
	Array.from({ length: points.length / POINT }, (_, i) => -points[i * POINT + 2]);

const inPlace = (points: readonly [number, number][]) =>
	behind(new AirHand().from(VIEW).draw(points));
function onSurface(points: readonly [number, number][]) {
	const deep = { spot: VIEW.seen, far: FAR } as unknown as DeepShot;
	const line = new SketchStroke(
		{
			...{ eye: VIEW.eye, back: VIEW.back, ray: VIEW.ray, pixel: VIEW.pixel },
			deep: () => deep,
			before: VIEW.before as never,
			page: (p) => VIEW.page(p).slice(0, 2) as [number, number],
			corner: (x, y) => [x, y],
		},
		null,
		{ kind: "pencil", colour: "#000000", size: 3, strong: 1 },
		{ ...PEN, hold: false },
		false,
	);
	points.forEach(([x, y], i) => line.hear(event(x, y, { timeStamp: i * 12 })));
	return line.lines().flatMap(behind);
}

it("is on the railing seen aslant too, whichever side of a bar it is begun on", () => {
	for (const eye of [
		[26, 14, 24],
		[-30, 13, 16],
		[18, 20, 26],
	] as const) {
		const { view } = look([...eye]);
		for (let x = -8; x < 0; x += 0.45) {
			const line = new AirHand().from(view).draw(way([x, 11, 0], [x + 9, 9.5, 0], 40, view));
			for (const far of behind(line)) expect(Math.abs(far), `${eye} from ${x}`).toBeLessThan(1);
		}
		const [u, v] = view.page([0, 10, 0]);
		const ring = Array.from({ length: 60 }, (_, i): [number, number] => {
			const a = (i / 59) * Math.PI * 2;
			return [u + 70 * Math.cos(a), v + 60 * Math.sin(a)];
		});
		for (const far of behind(new AirHand().from(view).draw(ring)))
			expect(Math.abs(far), `a ring from ${eye}`).toBeLessThan(1);
	}
});

describe.each([
	["in the place", inPlace],
	["on what is seen", onSurface],
])("a line sketched %s over a railing", (_, draw) => {
	it("is on it, wherever it is begun and ended", () => {
		for (let x = -6; x < 4; x += 0.7)
			for (const [from, to] of [
				[11, 8.6],
				[9.4, 10.6],
			])
				for (const far of draw(way([x, from, 0], [x + 6.2, to, 0])))
					expect(Math.abs(far), `from ${x}, ${from}`).toBeLessThan(3);
	});
	it("is on the stairs where all of it is in one gap", () => {
		const all = draw(way([0.7, 10.6, 0], [1.8, 9.2, 0], 12));
		expect(all.length).toBeGreaterThan(1);
		for (const far of all) expect(far).toBeGreaterThan(30);
	});
	it("is on the stairs well clear of it", () => {
		for (const far of draw(way([-3, 18, 0], [3, 18.5, 0]))) expect(far).toBeGreaterThan(30);
	});
});
