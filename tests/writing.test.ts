/**
 * Writing in a sketch: a hand's own, read back from a recording
 * (`handwriting.ts`), over a beam with a cliff far behind it, and how letters
 * in general lie together.
 */

import { describe, expect, it } from "vitest";
import type { Vec } from "../src/core/flow/recipe.js";
import { POINT } from "../src/core/sketches/line.js";
import type { PlaceView } from "../src/core/sketches/planes.js";
import type { SketchLine } from "../src/core/sketches/sketch.js";
import { dot, sub, type V3 } from "../src/core/sketches/ways.js";
import { block, placeView } from "./airhand.js";
import { PageHand } from "./cleanhand.js";
import { SAID } from "./handwriting.js";

/** A place on the recording's page as one of the tests' own, which is 1000 by 800. */
const placed = ([x, y, ms]: readonly [number, number, number]) =>
	[500 + (x - 1713) * 0.75, 400 + (y - 720) * 0.75, ms] as const;

const BEAM = block([2, 13.2, 0], [26, 1.2, 1.6]);
const BLOCKS = [
	BEAM,
	block([-4.6, 8, 0], [2, 16, 2]),
	block([15, 8, 0], [2, 16, 2]),
	// The deck over them, and what is far behind: a cliff, and the ground at its foot.
	block([0, 19, -8], [60, 1.4, 20]),
	block([0, 20, -70], [400, 90, 20]),
];
const SEEN = placeView([1, 11, 24], [1, 11, 0], BLOCKS);
const SKY = placeView([0, 60, 20], [0, 70, -20]);

const places = ({ points }: SketchLine): Vec[] =>
	Array.from({ length: points.length / POINT }, (_, i) => [
		points[i * POINT],
		points[i * POINT + 1],
		points[i * POINT + 2],
	]);
const deep = (view: typeof SEEN, p: V3) => -dot(sub(p, view.eye), view.back);
/** The least and the most any of it is into the view. */
const depths = (view: typeof SEEN, lines: readonly SketchLine[]) => {
	const all = lines.flatMap((line) => places(line).map((p) => deep(view, p)));
	return [Math.min(...all), Math.max(...all)];
};
/** How far from where it was drawn the furthest of it is seen, in pixels. */
function strays(view: typeof SEEN, line: SketchLine, at: readonly (readonly number[])[]) {
	return Math.max(
		...places(line).map((p) => {
			const [x, y] = view.page(p);
			return Math.min(...at.map(([u, v]) => Math.hypot(u - x, v - y)));
		}),
	);
}

describe("what a hand wrote beside a beam", () => {
	const hand = new PageHand(SEEN);
	const by = new Map<string, SketchLine[]>();
	const clean: string[] = [];
	SAID.forEach(({ is, at }, i) => {
		const line = hand.draw(at.map(placed), { rests: is === "circle" || i % 2 === 0 });
		if (line.isClean) clean.push(is);
	});
	hand.lines.forEach((line, i) => {
		const name = SAID[i].is;
		by.set(name, [...(by.get(name) ?? []), line]);
	});
	const words = hand.lines.slice(3);

	it("is all there, and no letter is made clean", () => {
		expect(hand.lines).toHaveLength(SAID.length);
		// The arrow's point is a corner, kept still: that may be made one.
		expect(clean.filter((is) => is !== "barbs")).toEqual(["circle"]);
	});

	it("lies together, the circle round the beam, and the arrow and the words beside it", () => {
		const [near, far] = depths(SEEN, hand.lines);
		const beam = deep(SEEN, [1, 13, 0.8]);
		expect(near).toBeGreaterThan(beam * 0.6);
		expect(far).toBeLessThan(beam * 1.5);
	});

	it("has its words on one flat, whole, and where they were written", () => {
		const { out } = words[0].lies ?? { out: [0, 0, 0] as Vec };
		const [o] = places(words[0]);
		for (const line of words) {
			expect(line.lies?.out).toEqual(out);
			expect(line.lies?.group).toBe(words[0].lies?.group);
			for (const p of places(line)) expect(Math.abs(dot(sub(p, o), out))).toBeLessThan(0.02);
		}
		// To be read from here: it faces the eye, more or less.
		expect(Math.abs(dot(out, SEEN.back))).toBeGreaterThan(0.8);
		hand.lines.slice(1).forEach((line, i) => {
			const at = SAID[i + 1].at.map(placed);
			const sure = at.flatMap((q, k) => {
				const next = at[k + 1] ?? q;
				return Array.from({ length: 12 }, (_, t) => [
					q[0] + ((next[0] - q[0]) * t) / 12,
					q[1] + ((next[1] - q[1]) * t) / 12,
				]);
			});
			expect(strays(SEEN, line, sure), SAID[i + 1].is).toBeLessThan(6);
		});
	});
});

/** The words alone, begun at so many milliseconds, moved on the page and made larger. */
const words = (since: number, [dx, dy]: readonly [number, number] = [0, 0], by = 1) => {
	const from = SAID.slice(3);
	const began = from[0].at[0][2];
	return from.map(({ at }) =>
		at.map(placed).map(([x, y, ms]) => {
			return [500 + (x - 500) * by + dx, 560 + (y - 640) * by + dy, since + ms - began] as const;
		}),
	);
};
const isOne = (view: typeof SEEN, lines: readonly SketchLine[]) => {
	const { out, group } = lines[0].lies ?? { out: [0, 0, 0] as Vec, group: 0 };
	const [o] = places(lines[0]);
	return lines.every(
		(line) =>
			line.lies?.group === group &&
			places(line).every(
				(p) => Math.abs(dot(sub(p, o), out)) < Math.max(0.02, deep(view, p) * 1e-4),
			) &&
			Math.abs(dot(out, view.back)) > 0.5,
	);
};

describe("writing", () => {
	const CLIFF = placeView([0, 30, 30], [0, 28, 0], [block([0, 20, -70], [400, 90, 20])]);
	const WALL = placeView([6, 7, 22], [0, 7, 0], [block([0, 10, -1], [60, 20, 2])]);
	const POSTS = placeView(
		[0, 8, 20],
		[0, 8, 0],
		[-12, -8, -4, 0, 4, 8, 12].map((x, i) => block([x, 10, i % 2 ? 2 : -4], [1.4, 20, 1.4])),
	);
	it.each([
		["the sky", SKY, 1],
		["a cliff far off", CLIFF, 1],
		["a wall", WALL, 1],
		["posts near and far", POSTS, 1],
		["the sky, small", SKY, 0.5],
		["posts, small", POSTS, 0.6],
	])("over %s lies on one flat, to be read from there, and none of it is lost", (_, view, by) => {
		const hand = new PageHand(view);
		const all = words(5000, [0, -120], by);
		const rested = all.map((at, i) => hand.draw(at, { rests: i > 1 }).isClean);
		expect(rested).not.toContain(true);
		expect(hand.lines).toHaveLength(all.length);
		expect(isOne(view, hand.lines)).toBe(true);
		const [near, far] = depths(view, hand.lines);
		expect(near).toBeGreaterThan(view.dist * 0.3);
		expect(far).toBeLessThan(view.dist * 1.6);
	});

	it("lets a large circle be a clean one among it, once it is kept still", () => {
		const hand = new PageHand(SKY);
		for (const at of words(5000, [0, -120])) hand.draw(at);
		const drawn = SAID[0].at.map(placed);
		const later = drawn.map(([x, y, ms]) => [x, y, ms + 9000] as const);
		expect(hand.draw(later, { rests: true }).isClean).toBe(true);
	});

	it("is whole where posts stand before it, and like any line where nothing does", () => {
		const [through, free] = [POSTS, SKY].map((view) => {
			const hand = new PageHand(view);
			for (const at of words(5000, [0, -120])) hand.draw(at);
			return hand.lines.map(({ note }) => !!note);
		});
		expect(new Set(through)).toEqual(new Set([true]));
		expect(new Set(free)).toEqual(new Set([false]));
	});

	it("lies on another flat once it goes on elsewhere, or as something else is looked at", () => {
		const hand = new PageHand(SKY);
		const first = words(5000, [-150, -250], 0.6);
		for (const at of first) hand.draw(at, { note: true });
		const end = (first.at(-1)?.at(-1)?.[2] ?? 0) + 900;
		for (const at of words(end, [150, 150], 0.6)) hand.draw(at, { note: true });
		const [a, b] = [hand.lines.slice(0, first.length), hand.lines.slice(first.length)];
		expect(isOne(SKY, a)).toBe(true);
		expect(isOne(SKY, b)).toBe(true);
		expect(a[0].lies?.group).not.toBe(b[0].lies?.group);
		const turned = placeView([20, 60, 0], [-20, 70, 0]);
		hand.from(turned);
		for (const at of words(end + 30_000)) hand.draw(at, { note: true });
		expect(isOne(turned, hand.lines.slice(first.length * 2))).toBe(true);
	});

	it("put down as a note faces the eye from the first stroke on, is always whole, and is touched by nothing", () => {
		const hand = new PageHand(WALL);
		for (const at of words(5000, [0, -120])) hand.draw(at, { note: true, rests: true });
		for (const line of hand.lines) {
			expect(line.note).toBe(true);
			expect(Math.abs(dot(line.lies?.out ?? [0, 0, 0], WALL.back))).toBeGreaterThan(0.999);
		}
		const [near, far] = depths(WALL, hand.lines);
		expect(far - near).toBeLessThan(0.05);
		const { planes } = hand;
		planes.look(WALL, hand.lines);
		const [x, y] = WALL.page(places(hand.lines[0])[0]);
		expect(planes.touch(x, y, 17, null)?.line ?? null).toBeNull();
	});

	describe("as a note", () => {
		/** Low over the sea: that is what is nearest in the view, by far; she stands in it, with a cliff behind. */
		const [EYE, HER, CLIFFS] = [
			[0, 12, 380] as Vec,
			block([0, 60, 0], [70, 130, 40]),
			block([0, 100, -500], [3000, 400, 40]),
		];
		const sea = (view: PlaceView, land: "land" | "water" = "water"): PlaceView => ({
			...view,
			dist: 48,
			seen: (x, y) => {
				const spot = view.seen(x, y);
				return spot && spot.n[1] > 0.9 ? { ...spot, is: land } : spot;
			},
		});
		const note = (view: PlaceView, at: readonly [number, number] = [20, -120], by = 0.3) => {
			const hand = new PageHand(view);
			for (const one of words(5000, at, by)) hand.draw(one, { note: true });
			expect(isOne(view, hand.lines)).toBe(true);
			return { hand, deep: depths(view, hand.lines)[0] };
		};
		const statue = sea(placeView(EYE, [0, 60, 0], [HER]));

		it("hangs just before what it is written over, however near something else in the view is", () => {
			const { hand, deep: far } = note(statue);
			const face = deep(statue, [0, 60, 20]);
			expect(far).toBeGreaterThan(face * 0.95);
			expect(far).toBeLessThan(face);
			// It looks the same as it was written.
			for (const [i, at] of words(5000, [20, -120], 0.3).entries())
				expect(strays(statue, hand.lines[i], at)).toBeLessThan(6);
		});
		it("is hers where she is seen through, and not the cliff's behind her", () => {
			const through = sea({
				...placeView(EYE, [0, 60, 0], [CLIFFS]),
				glass: () => 360,
			});
			expect(note(through).deep).toBeCloseTo(360 * 0.985, 0);
		});
		it("is not taken off by a post that a little of it goes over", () => {
			const post = block([0, 12, 340], [0.3, 60, 0.3]);
			const view = sea(placeView(EYE, [0, 60, 0], [HER, post]));
			expect(note(view).deep).toBeGreaterThan(300);
		});
		it("goes by the part it stands close beside, and not by land far behind that", () => {
			const land = (spots: PlaceView): PlaceView => ({
				...spots,
				dist: 48,
				seen: (x, y) => {
					const spot = spots.seen(x, y);
					return spot && (deep(spots, spot.p) > 600 || spot.n[1] > 0.9)
						? { ...spot, is: "land" }
						: spot;
				},
			});
			const view = land(placeView(EYE, [0, 60, 0], [HER, CLIFFS]));
			const [edge] = view.page([35, 60, 20]);
			// The first of the words begins left of the middle of them.
			const from = words(5000, [0, -120], 0.3)[0][0][0];
			const beside = note(view, [edge + 50 - from, -120], 0.3).deep;
			expect(beside).toBeGreaterThan(300);
			expect(beside).toBeLessThan(400);
			const away = note(view, [edge + 260 - from, -120], 0.3).deep;
			expect(away).toBeGreaterThan(600);
		});
		/** The cliffs and the ground are land; what stands is not. */
		const cliffs = (spots: PlaceView): PlaceView => ({
			...spots,
			dist: 48,
			seen: (x, y) => {
				const spot = spots.seen(x, y);
				return spot && (deep(spots, spot.p) > 600 || spot.n[1] > 0.9)
					? { ...spot, is: "land" }
					: spot;
			},
		});
		const ring = (x: number, y: number, r: number) =>
			Array.from({ length: 90 }, (_, i): [number, number, number] => [
				x + Math.cos((i / 89) * Math.PI * 2) * r,
				y + Math.sin((i / 89) * Math.PI * 2) * r,
				i * 12,
			]);
		it("is a ring round her, and not at the cliffs its line goes over", () => {
			const view = cliffs(placeView(EYE, [0, 60, 0], [HER, CLIFFS]));
			const [x, y] = view.page([0, 60, 20]);
			// Round the middle of her, and with her low and to one side of it.
			for (const rests of [false, true])
				for (const [aside, up] of [
					[0, 0],
					[90, 70],
				]) {
					const hand = new PageHand(view);
					hand.draw(ring(x - aside, y - up, 260), { note: true, rests });
					const [near, far] = depths(view, hand.lines);
					expect(near).toBeGreaterThan(300);
					expect(far).toBeLessThan(deep(view, [0, 60, 20]));
				}
		});
		it("is a ring round the cliffs where there is nothing else in it", () => {
			const view = cliffs(placeView(EYE, [0, 60, 0], [CLIFFS]));
			const hand = new PageHand(view);
			hand.draw(ring(500, 250, 150), { note: true });
			expect(depths(view, hand.lines)[0]).toBeGreaterThan(600);
		});
		it("is as far off as it is said to be before it is begun, and stays where it is put", () => {
			const { planes } = new PageHand(statue);
			planes.look(statue, []);
			const [x, y] = statue.page([10, 60, 20]);
			const said = planes.noteAt(x, y);
			if (!said) throw new Error("no flat");
			expect(deep(statue, said.o)).toBeCloseTo(deep(statue, [0, 60, 20]) * 0.985, 0);
			// Put twenty studs nearer: what is written there and elsewhere is on that.
			planes.moved(said, [said.o[0], said.o[1], said.o[2] + 20]);
			expect(planes.noteAt(x + 300, y - 200)?.o[2]).toBeCloseTo(said.o[2] + 20, 3);
			// A new note finds its own again.
			planes.newNote();
			expect(planes.noteAt(x, y)?.o[2]).toBeCloseTo(said.o[2], 3);
		});
		it("is where it always was over nothing, or what is further off than all one would write of", () => {
			const sky = sea(placeView([0, 60, 20], [0, 70, -20]));
			expect(note(sky, [0, -250]).deep).toBeCloseTo(48, 0);
			const dome = sea(
				placeView([0, 60, 20], [0, 70, -20], [block([0, 0, -5000], [9e4, 9e4, 10])]),
			);
			expect(note(dome, [0, -250]).deep).toBeCloseTo(48, 0);
		});
	});

	it("gone back to goes on, long after and far off on the page, and what was written is not touched", () => {
		const seen = (eye: Vec, at: Vec) => placeView(eye, at, [block([0, 10, -1], [60, 20, 2])]);
		const from = () => seen([6, 7, 22], [0, 7, 0]);
		const hand = new PageHand(from());
		for (const at of words(5000, [0, -120], 0.5).slice(0, 4)) hand.draw(at, { note: true });
		const own = [...hand.lines];
		hand.from(seen([-20, 9, 15], [0, 9, 0]));
		for (const at of words(60_000, [0, -120], 0.5).slice(0, 3)) hand.draw(at, { note: true });
		const other = hand.lines.slice(own.length);
		expect(other[0].lies?.group).not.toBe(own[0].lies?.group);
		const again = from();
		hand.from(again).planes.look(again, hand.lines);
		hand.planes.resume(own);
		const [first, , next] = words(900_000, [-380, 260], 0.5);
		for (const at of [first, next]) hand.draw(at, { note: true });
		const more = hand.lines.slice(own.length + other.length);
		expect(hand.lines.slice(0, own.length)).toEqual(own);
		hand.lines.slice(0, own.length).forEach((line, i) => expect(line).toBe(own[i]));
		expect(more).toHaveLength(2);
		expect(isOne(again, [...own, ...more])).toBe(true);
		// A new one, asked for, is that.
		hand.planes.resume(own);
		hand.planes.newNote();
		const { line } = hand.draw(words(990_000, [300, 100], 0.5)[0], { note: true });
		expect(line.lies?.group).not.toBe(own[0].lies?.group);
	});
	it("has a number that none has, those hidden or laid over things too", () => {
		const hand = new PageHand(SKY);
		hand.planes.look(SKY, []);
		const { planes } = hand;
		const look = planes.look.bind(planes);
		planes.look = (view, lines, last) => look(view, lines, last, 41);
		expect(hand.draw(words(5000)[0], { note: true }).line.lies?.group).toBe(42);
	});
});
