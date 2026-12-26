/** Where a line goes as it is drawn, what rubbing out leaves of one, and what is picked: `extensions/placeEditor/app/shapes`. */

import { describe, expect, it } from "vitest";
import { NEW_BRUSH } from "../src/core/flow/brushFile.js";
import { lineFrames } from "../src/core/flow/paths.js";
import {
	PATH_STYLE,
	type PathShape,
	type PathStyle,
	type RingsShape,
	type Vec,
} from "../src/core/flow/recipe.js";
import {
	Drawing,
	type Hit,
	type LineHost,
	TERRAIN,
} from "../src/extensions/placeEditor/app/shapes/drawing.js";
import type { HandEvent } from "../src/extensions/placeEditor/app/shapes/hands.js";
import {
	drawnRing,
	lineThrough,
	numbersOf,
	partsSaid,
	pointAdded,
	ringAdded,
	tapInside,
	tapRound,
	WHOLE,
	withoutPicked,
} from "../src/extensions/placeEditor/app/shapes/picking.js";
import { without } from "../src/extensions/placeEditor/app/shapes/rub.js";
import { firstRings } from "../src/extensions/placeEditor/app/shapes/sculpture.js";
import { shareOf, sizeAt } from "../src/extensions/placeEditor/app/shapes/sizes.js";
import { PEN } from "../src/extensions/placeEditor/app/shapes/strokes.js";

const LIES: PathStyle = { ...PATH_STYLE, lie: "on" };

/** A view straight along -Z from 100 studs off: how near what is at `x` comes is `wall(x)`, or nothing is there. */
function view(wall: (x: number) => number | null, terrain = false) {
	let now = 0;
	const host: LineHost = {
		look: () => ({ eye: [0, 0, 100], back: [0, 0, 1], target: [0, 0, 0], dist: 100, pitch: 0 }),
		ray: (x, y) => [x / 100, -y / 100, -1],
		ground: (eye, dir) => {
			// Walked along, as the wall is any shape.
			for (let t = 1; t < 400; t += 0.25) {
				const z = wall(eye[0] + dir[0] * t);
				// Its front, and not a side of it come to from behind.
				if (z !== null && eye[2] - t <= z && eye[2] - t > z - 2)
					return { t, normal: [0, 0, 1], id: terrain ? TERRAIN : 1 } as Hit;
			}
			return null;
		},
		terrain: () => null,
		beneath: () => (from, way, far) => {
			// Terrain is not among what is felt for.
			const z = terrain ? null : wall(from[0]);
			const t = z === null || way[2] >= 0 ? -1 : (z - from[2]) / way[2];
			return t >= 0 && t <= far ? { p: [from[0], from[1], z as number], n: [0, 0, 1] } : null;
		},
		grid: () => null,
		through: () => null,
		screen: (p) => [p[0], -p[1]],
		redraw: () => undefined,
		ended: () => undefined,
	};
	const at = (x: number) =>
		({
			type: "pointermove",
			pointerType: "mouse",
			pressure: 0.5,
			clientX: x,
			clientY: 0,
			tiltX: 0,
			tiltY: 0,
		}) as HandEvent;
	/** A line drawn from -40 to 40, and how near each of its points is. */
	return (follow: "auto" | "on" | "off", rests = false, s: PathStyle = LIES) => {
		const d = new Drawing(
			host,
			{ brush: { ...NEW_BRUSH, s }, width: 1, thick: 1 },
			() => PEN,
			follow,
			false,
			() => now,
		);
		for (let x = -40; x <= 40; x += 2) {
			now += 16;
			d.hear(at(x));
			d.feed();
			if (rests && x === 20) {
				now += 500;
				d.hear(at(x + 1));
				d.feed();
			}
		}
		const path = d.path(true) as PathShape;
		return { path, near: path.pts.map((q) => q.p[2]) };
	};
}

describe("a line drawn over something", () => {
	const roof = (x: number) => (x < 0 ? 10 : -120);

	it("goes on in the air off an edge, as far off as it was", () => {
		const { path, near } = view(roof)("auto");
		expect(Math.min(...near)).toBeGreaterThan(8);
		expect(path.s.lie).toBe("on");
	});

	it("stays there though the hand rests, and drops to what is far behind where it is told to lie on", () => {
		expect(Math.min(...view(roof)("auto", true).near)).toBeGreaterThan(8);
		expect(Math.min(...view(roof)("on").near)).toBeLessThan(-100);
	});

	it("follows a slope down, and a step", () => {
		expect(view((x) => 10 - (x + 40) * 1.2)("auto").near.at(-1)).toBeLessThan(-70);
		expect(view((x) => (x < 0 ? 10 : 8.8))("auto").near.at(-1)).toBeLessThan(9.2);
	});

	it("lies down again where something comes up to it", () => {
		const { near } = view((x) => (x < -10 || x > 10 ? 10 : -150))("auto");
		expect(near.filter((z) => Math.abs(z - 10.14) < 0.4).length).toBeGreaterThan(near.length * 0.8);
	});

	it("goes evenly over rails and what is between them", () => {
		const { near } = view((x) => (Math.abs(x % 4) < 1 ? 10 : 4))("auto");
		const steps = near.slice(1).map((z, i) => Math.abs(z - near[i]));
		expect(Math.min(...near)).toBeGreaterThan(4);
		expect(Math.max(...steps)).toBeLessThan(2.5);
	});

	it("lies on Terrain as the hand met it, and does not cut through a hill of it", () => {
		const hill = (x: number) => 12 * Math.cos(x / 12);
		const { path } = view(hill, true)("auto");
		for (const { p } of path.pts) expect(p[2]).toBeGreaterThan(hill(p[0]) - 0.1);
		expect(path.pts.at(-1)?.p[2]).toBeLessThan(-5);
	});

	it("hangs from post to post with a brush for the air, on an upright plane through both", () => {
		// A post at either end, the second one further off, and hills behind.
		const posts = (x: number) => (x < -34 ? 10 : x > 36 ? -12 : -140);
		const { path, near } = view(posts)("auto", false, PATH_STYLE);
		expect(path.s.lie).toBeUndefined();
		expect(near[0]).toBeCloseTo(10.05, 1);
		expect(near.at(-1)).toBeCloseTo(-11.95, 1);
		// Straight from the one to the other, and never at the hills.
		const [a, b] = [path.pts[0].p, path.pts[path.pts.length - 1].p];
		for (const { p } of path.pts)
			expect(p[2]).toBeCloseTo(a[2] + ((p[0] - a[0]) / (b[0] - a[0])) * (b[2] - a[2]), 1);
		// Told to lie on what is under it, it does.
		expect(Math.min(...view(posts)("on", false, PATH_STYLE).near)).toBeLessThan(-100);
	});

	it("hangs from where it began where it ends on nothing near", () => {
		const { near } = view((x) => (x < -30 ? 10 : null))("auto", false, PATH_STYLE);
		expect(near.every((z) => Math.abs(z - 10.05) < 0.1)).toBe(true);
	});

	it("does not leap up to something far in front of it", () => {
		expect(Math.max(...view((x) => (Math.abs(x) < 3 ? 70 : -20))("auto").near)).toBeLessThan(0);
	});

	it("lies on nothing where it is kept in the air, or began there", () => {
		const { path, near } = view(roof)("off");
		expect(path.s.lie).toBeUndefined();
		expect(near.every((z) => Math.abs(z) < 1e-6)).toBe(true);
		const late = view((x) => (x < 0 ? null : -30))("auto").near;
		expect(late.every((z) => Math.abs(z) < 1e-6)).toBe(true);
	});
});

describe("a pen", () => {
	/** A line of 40 studs a pen drew, pressed as `press` says from 0 to 1 along it. */
	const line = (press: (t: number) => number, { pen = PEN, isPen = true, width = 1 } = {}) => {
		let now = 0;
		const host = {
			look: () => ({ eye: [0, 0, 40], back: [0, 0, 1], target: [0, 0, 0], dist: 40, pitch: 0 }),
			ray: (x: number) => [x / 40, 0, -1],
			grid: () => null,
			through: () => null,
		} as unknown as LineHost;
		const drawn = { brush: { ...NEW_BRUSH, s: PATH_STYLE }, width, thick: 1 };
		const d = new Drawing(
			host,
			drawn,
			() => pen,
			"off",
			isPen,
			() => now,
		);
		const at = (x: number, pressure: number) =>
			({
				pointerType: isPen ? "pen" : "mouse",
				pressure,
				clientX: x,
				clientY: 0,
				tiltX: 0,
				tiltY: 0,
				timeStamp: now,
			}) as HandEvent;
		for (let x = 0; x <= 40; x++) {
			now += 16;
			d.hear(at(x, press(x / 40)));
			d.feed();
		}
		d.hear(at(42, 0), true);
		d.feed();
		const path = d.path(true) as PathShape;
		return { d, path, wide: path.pts.map((q) => q.w ?? 1) };
	};

	it("draws as its brush answers it: harder is wider, unless that is off", () => {
		const { wide } = line((t) => 0.1 + 0.9 * t);
		expect(wide[1]).toBeLessThan(0.8);
		expect(wide.at(-2)).toBeGreaterThan(1.4);
		const off = line((t) => t, { pen: { ...PEN, press: false } });
		expect(new Set(off.wide).size).toBe(1);
	});

	it("is not thin where it lifts, which says nothing of how hard it was pressed", () => {
		const { wide } = line(() => 0.8 + Math.random() * 0.01);
		expect(wide.at(-1)).toBeCloseTo(wide[4], 1);
	});

	it.each([0, 0.5])("that says %s all the time tells nothing, and nor does a mouse", (press) => {
		const pen = line(() => press);
		expect(pen.d.deaf).toBe(true);
		expect(pen.wide.every((w) => w === 1)).toBe(true);
		const mouse = line(() => press, { isPen: false });
		expect(mouse.d.deaf).toBe(false);
		expect(mouse.wide.every((w) => w === 1)).toBe(true);
	});

	it("draws at the size the brush is set to", () => {
		expect(line(() => 0.7, { width: 3 }).path.s.w1).toBeCloseTo(PATH_STYLE.w1 * 3);
	});
});

const LINE: PathShape = {
	type: "path",
	pts: [0, 10, 20, 30, 40].map((x) => ({ p: [x, 0, 0] as Vec })),
	face: [0, 0, 1],
	s: PATH_STYLE,
};

describe("rubbing out", () => {
	it("leaves what is either side, as wide and as coloured as it was", () => {
		const [a, b, ...none] = without(LINE, [[0.425, 0.575]]);
		expect(none).toEqual([]);
		expect(a.pts[0].p[0]).toBe(0);
		expect(a.pts.at(-1)?.p[0]).toBeCloseTo(17, 1);
		expect(b.pts[0].p[0]).toBeCloseTo(23, 1);
		expect(b.pts.at(-1)?.p[0]).toBe(40);
		expect(a.s.c1).toBe(PATH_STYLE.c1);
		expect(b.s.c2).toBe(PATH_STYLE.c2);
		expect(a.s.c2).not.toBe(PATH_STYLE.c2);
		expect(a.s.curves?.width?.[0].v).toBeCloseTo(PATH_STYLE.w0);
	});

	it("shortens a line at its end, and leaves alone what it does not touch", () => {
		expect(without(LINE, [[0.9, 1]])).toHaveLength(1);
		expect(without(LINE, [])).toEqual([LINE]);
		expect(without(LINE, [[0, 1]])).toEqual([]);
	});

	it("takes what would be a scrap: no longer than it is wide and a half, or of two pieces", () => {
		// 40 long and a stud or two wide: a twentieth of it is 2.
		expect(without(LINE, [[0.05, 1]])).toEqual([]);
		expect(without(LINE, [[0.3, 1]])).toHaveLength(1);
		expect(without(LINE, [[0.3, 1]], { from: 0, to: 1, each: 0.12 })).toEqual([]);
		// Past where a taper has ended there is nothing of it.
		expect(without(LINE, [[0, 0.7]], { from: 0, to: 0.72, each: 0.01 })).toEqual([]);
	});

	it("opens a loop, and leaves one line of it", () => {
		const loop: PathShape = {
			...LINE,
			closed: true,
			pts: Array.from({ length: 8 }, (_, i) => {
				const a = (i / 8) * 2 * Math.PI;
				return { p: [Math.cos(a) * 10, Math.sin(a) * 10, 0] as Vec };
			}),
		};
		const left = without(loop, [[0.45, 0.55]]);
		expect(left).toHaveLength(1);
		expect(left[0].closed).toBeUndefined();
		expect(left[0].pts.length).toBeGreaterThan(7);
	});
});

describe("what is picked", () => {
	const RINGS: RingsShape = firstRings([0, 0, 0], 1);
	const screen = (p: readonly number[]): [number, number] => [p[0] * 10, -p[1] * 10];

	it("goes a step in with each tap on it: a ring, then its point", () => {
		const near = drawnRing(RINGS, 1).spots[0];
		const [x, y] = screen(near);
		const tap = { x, y, more: false };
		const ring = tapInside(RINGS, WHOLE, near, screen, tap);
		expect(ring).toEqual({ parts: [1], dots: [] });
		const dot = tapInside(RINGS, ring, near, screen, tap);
		expect(dot.parts).toEqual([1]);
		expect(dot.dots).toHaveLength(1);
		expect(partsSaid(RINGS, dot, "Rings")).toMatch(/^Point \d of ring 2$/);
	});

	it("adds with more, and takes in what a line is drawn round", () => {
		const one = tapInside(LINE, WHOLE, [10, 0, 0], screen, { x: 100, y: 0, more: false });
		expect(one.parts).toEqual([1]);
		const two = tapInside(LINE, one, [30, 0, 0], screen, { x: 300, y: 0, more: true });
		expect(two.parts).toEqual([1, 3]);
		const round = [
			[50, -20],
			[250, -20],
			[250, 20],
			[50, 20],
		] as const;
		expect(tapRound(LINE, WHOLE, round, screen, false).parts).toEqual([1, 2]);
	});

	it("can go, but not so many that there is no shape", () => {
		const less = withoutPicked(LINE, { parts: [1, 2], dots: [] });
		expect(typeof less === "object" && less?.type === "path" && less.pts).toHaveLength(3);
		expect(withoutPicked(LINE, { parts: [0, 1, 2, 3], dots: [] })).toBe("A line needs two points.");
		expect(withoutPicked(RINGS, { parts: [0, 1], dots: [] })).toBe("Rings need two at least.");
		expect(withoutPicked(LINE, WHOLE)).toBeNull();
	});

	it("gains a point on its line where it is pressed, and a ring where there is most room", () => {
		const { shape, part } = pointAdded(LINE, 24);
		expect(part).toBe(2);
		expect(shape.type === "path" && shape.pts[2].p[0]).toBeCloseTo(lineThrough(LINE)[24][0], 2);
		const more = ringAdded(RINGS);
		expect(more.part).toBe(2);
		expect(more.shape.rings[2].y).toBeCloseTo(2.5);
	});

	it("has numbers to type, each for all of it", () => {
		const at = { parts: [1, 2], dots: [] };
		const next = numbersOf(LINE, at)
			.find(({ label }) => label === "Width")
			?.set(150);
		expect(next?.type === "path" && next.pts.map((q) => q.w ?? 1)).toEqual([1, 1.5, 1.5, 1, 1]);
		const [x] = numbersOf(LINE, WHOLE);
		expect(x.set(x.value + 5)).toMatchObject({ o: [5, 0, 0] });
	});
});

it("the line of one that hangs is marked where its pieces are", () => {
	const f: PathShape = { ...LINE, s: { ...PATH_STYLE, sag: 0.2, shape: "round", tip: 0 } };
	const line = lineThrough(f);
	expect(line[line.length >> 1][1]).toBeCloseTo(-8, 1);
	expect(lineFrames(f, [0.5])[0].o[1]).toBeCloseTo(-8, 1);
	expect(lineThrough(LINE)[10][1]).toBeCloseTo(0);
	// A point put on it is one of the line's own, before it hangs.
	const { shape } = pointAdded(f, 24);
	expect(shape.type === "path" && shape.pts[2].p[1]).toBeCloseTo(0);
});

it("a slider goes by how many times larger, to figures a person would type", () => {
	const range = [0.05, 20] as const;
	expect(sizeAt(0, range)).toBe(0.05);
	expect(sizeAt(1, range)).toBe(20);
	expect(sizeAt(shareOf(1.7, range), range)).toBeCloseTo(1.7);
	expect(shareOf(1, range)).toBeCloseTo(0.5, 1);
});
