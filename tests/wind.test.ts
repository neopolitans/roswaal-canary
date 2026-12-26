/** A line wound round a post, a beam, a round pillar: that it goes round, lies against it at the back too, and lies where the hand had it. */

import { describe, expect, it } from "vitest";
import { groundOf } from "../src/core/flow/drape.js";

import type { PathPoint, PathShape, PathStyle, Vec } from "../src/core/flow/recipe.js";
import { readRecipe } from "../src/core/flow/recipe.js";
import { shapePieces } from "../src/core/flow/shape.js";
import {
	bandOf,
	courseOf,
	flatIn,
	joinedOn,
	Post,
	strandsOf,
	type Thing,
	tiedOn,
	type Way,
	woundOn,
} from "../src/core/flow/wind.js";
import {
	length,
	lieOff,
	onPlane,
	sub,
	unit,
} from "../src/extensions/placeEditor/app/shapes/strokes.js";
import { partThing } from "../src/extensions/placeEditor/app/shapes/things.js";
import { type Box, brush, camera, piece } from "./shapeshand.js";
import { block, deepIn, drawnBy, pillar, thingsHost, toAndFro } from "./windhand.js";

const square: Box = { p: [0, 8, 0], s: [2, 16, 2] };
const beam: Box = { p: [0, 8, 0], s: [20, 1.6, 1.4] };
const round = {
	...piece({ p: [0, 8, 0], s: [16, 2.4, 2.4] }),
	x: [0, 1, 0] as Vec,
	y: [-1, 0, 0] as Vec,
	z: [0, 0, 1] as Vec,
	g: 2 as const,
};
const THINGS: Record<string, Thing> = {
	"a square post": { pieces: [piece(square)], axis: [0, 1, 0] },
	"a post turned aslant": { pieces: [piece({ ...square, turn: 0.6 })], axis: [0, 1, 0] },
	"a round pillar": { pieces: [round], axis: [0, 1, 0] },
	"a beam": { pieces: [piece(beam)], axis: [1, 0, 0] },
	"a rail aslant": {
		pieces: [piece({ ...beam, turn: 0.5 })],
		axis: [Math.cos(0.5), 0, -Math.sin(0.5)],
	},
};
const VIEWS: Record<string, [Vec, Vec]> = {
	"in front": [
		[0, 8, 20],
		[0, 8, 0],
	],
	"from the left and above": [
		[-13, 15, 15],
		[0, 8, 0],
	],
	"from below": [
		[7, 1, 17],
		[0, 8, 0],
	],
};
const RIBBON: PathStyle = {
	...brush("silk").s,
	w0: 0.5,
	w1: 0.5,
	w2: 0.5,
	thick: 0.06,
	locks: 1,
	lie: "free",
};
const STREAMERS = brush("paper-streamers").s;

/** To and fro across it, `turns` times, going on along it. */
function hand(view: ReturnType<typeof camera>, axis: Vec, turns: number, along = 0.7): PathPoint[] {
	const [mx, my] = view.page([0, 8, 0]);
	const [ax, ay] = view.page([axis[0], 8 + axis[1], axis[2]]);
	const l = Math.hypot(ax - mx, ay - my);
	const [ux, uy] = [(ax - mx) / l, (ay - my) / l];
	const n = 40 * turns;
	return Array.from({ length: n + 1 }, (_, i) => {
		const t = (i / n) * turns;
		const across = -Math.cos(t * Math.PI) * 84;
		const on = (t - turns / 2) * 40 * along;
		const [x, y] = [mx - uy * across + ux * on, my + ux * across + uy * on];
		const d = view.ray(x, y);
		return { p: onPlane(view.eye, d, [0, 8, 0], view.back) as Vec, pen: [0.5, -1, 0.3] as Vec };
	});
}
function wind(
	thing: Thing,
	view: ReturnType<typeof camera>,
	pts: PathPoint[],
	s: PathStyle,
	way?: Way,
) {
	const post = new Post(thing, lieOff(s) + 0.02, bandOf(s));
	const course = courseOf(
		post,
		pts.map((q) => q.p),
		view,
	);
	if (!course) return null;
	const wound = woundOn(post, pts, course, { ...view, way }, s);
	if (!wound) return null;
	const f: PathShape = {
		type: "path",
		pts: wound.pts,
		face: wound.pts[0].n ?? [0, 0, 1],
		seed: 5,
		s,
	};
	const flat = { ...f, pts: flatIn(f, wound.zones) };
	return {
		course,
		post,
		...wound,
		f: { ...flat, parted: strandsOf(flat, wound.zones, post) } as PathShape,
	};
}
/** The whole way round it goes about the axis, in turns. */
function turnsOf(post: Post, pts: readonly PathPoint[], [a, b]: [number, number]) {
	let sum = 0;
	let was: number | null = null;
	for (const { p } of pts.slice(a, b + 1)) {
		const [x, , z] = post.own(p);
		const at = Math.atan2(z, x);
		if (was !== null) sum += Math.atan2(Math.sin(at - was), Math.cos(at - was));
		was = at;
	}
	return Math.abs(sum) / (Math.PI * 2);
}

describe.each(Object.entries(THINGS))("round %s", (_, thing) => {
	describe.each(Object.entries(VIEWS))("seen %s", (_, [eye, at]) => {
		const view = camera(eye, at);
		it.each([
			["a ribbon", RIBBON],
			["streamers", STREAMERS],
		])("%s goes half a turn for each pass, tight against it all round", (_, s) => {
			for (const passes of [3, 5]) {
				const made = wind(thing, view, hand(view, thing.axis, passes), s);
				if (!made) throw new Error("not wound");
				expect(made.course.turns).toHaveLength(passes - 1);
				const turns = turnsOf(made.post, made.pts, made.zones[0]);
				expect(turns).toBeGreaterThan(passes / 2 - 0.35);
				expect(turns).toBeLessThan(passes / 2 + 0.35);
				// As it is kept, and as it is made of pieces: none of them cuts in, and none is far off.
				const { shape } = readRecipe(made.f);
				if (shape?.type !== "path") throw new Error("no recipe");
				const ground = groundOf(thing.pieces);
				const deepest = Math.max(...shapePieces(shape).map((one) => deepIn(one, thing.pieces)));
				expect(deepest).toBeLessThan(0.16);
				const [a, b] = made.zones[0];
				for (const { p } of made.pts.slice(a, b + 1)) {
					const own = made.post.own(p);
					const axis = made.post.world([0, own[1], 0]);
					const hit = ground(p, unit(sub(axis, p)), 1);
					expect(hit && length(sub(hit.p, p))).toBeLessThan(0.35);
				}
			}
		});
	});
});

describe("a hand by a beam and a post", () => {
	const POST = pillar([0, 8, 0], 16, 2);
	const BEAM = block({ p: [0, 8, 0], s: [18, 1.4, 1] });
	const SLATS = Array.from({ length: 9 }, (_, i) =>
		block({ p: [-8 + i * 2, 8.8, 0], s: [0.8, 0.3, 1.3] }),
	);
	const PLACE = [POST, BEAM, ...SLATS];
	const see = camera([5, 11, 18], [0, 8, 0]);
	const host = thingsHost(PLACE, see);
	const at = (p: Vec) => see.page(p);
	const way = (a: Vec, b: Vec) => {
		const [p, q] = [at(a), at(b)];
		return [q[0] - p[0], q[1] - p[1]] as const;
	};
	const pieces = (f: PathShape | null) => {
		const { shape } = readRecipe(f);
		if (shape?.type !== "path") throw new Error("no line");
		return shapePieces(shape);
	};
	const deepest = (f: PathShape | null) => Math.max(...pieces(f).map((one) => deepIn(one, PLACE)));
	/** Whether some of it is behind what stands there, seen from the eye. */
	const goesBehind = (f: PathShape | null, z: number) => pieces(f).some(({ p }) => p[2] < z);

	it.each([
		["the post above the beam", "paper-streamers", [0, 12.5, 0], [0, 12, 0], [0, 11, 0], 80, -1],
		["the post where the beam goes through", "silk", [0, 8.6, 0], [0, 12, 0], [0, 11, 0], 80, -1],
		["the beam", "paper-streamers", [4, 8, 0], [2, 8, 0], [3, 8, 0], 60, -0.5],
		["the beam where it meets the post", "silk", [1.2, 8, 0], [2, 8, 0], [3, 8, 0], 60, -0.5],
	] as const)("winds round %s, and through neither", (_, id, mid, a, b, wide, back) => {
		const hand = toAndFro(at([...mid]), way([...a], [...b]), wide, 5);
		const f = drawnBy(host, id, hand).path(true);
		expect(goesBehind(f, back)).toBe(true);
		expect(deepest(f)).toBeLessThan(0.08);
	});

	it("does not go round a beam it is drawn along, with a bow over its edge", () => {
		const [[x, y], [u, v]] = [at([2, 8, 0.5]), at([8, 8, 0.5])];
		const bow = Array.from({ length: 50 }, (_, i): [number, number] => [
			x + ((u - x) * i) / 49,
			y + ((v - y) * i) / 49 - 45 * Math.sin((i / 49) * Math.PI),
		]);
		const line = drawnBy(host, "paper-streamers", bow);
		// Round something its pieces are short: here they are as the brush has them.
		expect(line.path(true)?.pts.some((q) => q.piece !== undefined)).toBe(false);
	});

	it("goes over one thing as it is drawn, and behind or round it once it is asked to", () => {
		const [x, y] = at([5, 8, 0]);
		const hand = Array.from({ length: 40 }, (_, i): [number, number] => [
			x - 150 + i * 7.5,
			y - 90 + i * 4.6,
		]);
		const line = drawnBy(host, "paper-streamers", hand);
		line.path(true);
		const make = line.crossing();
		if (!make) throw new Error("nothing was crossed");
		const [behind, once, twice] = (["behind", "once", "twice"] as const).map(make);
		for (const f of [behind, once, twice]) {
			expect(goesBehind(f, -0.5)).toBe(true);
			expect(deepest(f)).toBeLessThan(0.25);
		}
		expect(pieces(once).length).toBeGreaterThan(pieces(behind).length);
		// One over several posts of a row is meant for none of them.
		const row = thingsHost(
			[-6, -3, 0, 3, 6].map((u) => pillar([u, 8, 0], 6, 0.8)),
			see,
		);
		const [a, b] = [at([-9, 9, 0]), at([9, 9, 0])];
		const along = Array.from({ length: 60 }, (_, i): [number, number] => [
			a[0] + ((b[0] - a[0]) * i) / 59,
			a[1] + ((b[1] - a[1]) * i) / 59,
		]);
		const over = drawnBy(row, "paper-streamers", along);
		over.path(true);
		expect(over.crossing()).toBeNull();
	});

	it("goes on from the end of a line as one, also from the other side", () => {
		const [x, y] = at([-6, 13, 4]);
		const first = drawnBy(
			host,
			"paper-streamers",
			Array.from({ length: 30 }, (_, i): [number, number] => [x + i * 9, y - 20 + i]),
		).path(true);
		if (!first) throw new Error("no line");
		const end = first.pts[first.pts.length - 1].p;
		const behind = camera([-6, 13, -16], [0, 10, 0]);
		const [from, mid] = [behind.page(end), behind.page([0, 12, 0])];
		const over = Array.from({ length: 10 }, (_, i): [number, number] => [
			from[0] + ((mid[0] - 90 - from[0]) * i) / 10,
			from[1] + ((mid[1] - from[1]) * i) / 10,
		]);
		const next = drawnBy(thingsHost(PLACE, behind, end), "paper-streamers", [
			...over,
			...toAndFro(mid, [0, 1], 90, 3),
		]).path(true);
		if (!next) throw new Error("it goes no further");
		// It begins where the first one ended, as far off as that.
		expect(length(sub(next.pts[0].p, end))).toBeLessThan(0.6);
		for (const before of [false, true]) {
			const f = joinedOn(first, next, before);
			expect(f.pts).toHaveLength(first.pts.length + next.pts.length - 1);
			expect({ ...f.s, strays: undefined }).toEqual({ ...first.s, strays: undefined });
			const whole = pieces(f);
			// Each strand goes all along it: none of its pieces is far from the line.
			for (const { p } of whole)
				expect(Math.min(...f.pts.map((q) => length(sub(q.p, p))))).toBeLessThan(4);
			if (!before) expect(deepest(f)).toBeLessThan(0.2);
		}
	});

	it("is tied tight round a post and a beam, its strands side by side and its ends hanging", () => {
		const s = { ...brush("paper-streamers").s, lie: undefined };
		for (const [own, p] of [
			[0, [0.3, 12, 1]],
			[1, [5, 8, 0.5]],
		] as const) {
			const thing = partThing(PLACE[own], PLACE);
			if (!thing) throw new Error("no thing");
			const post = new Post(thing, lieOff(s) + 0.02, bandOf(s));
			const turn = post.turnAt([...p]);
			const wound = turn && tiedOn(post, turn, 3, s);
			if (!wound) throw new Error("not tied");
			const f: PathShape = { type: "path", pts: wound.pts, face: [0, 0, 1], s };
			const parted = strandsOf(f, wound.zones, post);
			expect(deepest({ ...f, parted })).toBeLessThan(0.15);
			const [a, b] = wound.zones[0];
			const around = wound.pts.slice(a, b + 1);
			expect(length(sub(around[0].p, around[around.length - 1].p))).toBeLessThan(0.2);
			// Both ends hang lower than the knot.
			for (const end of [wound.pts[0], wound.pts[wound.pts.length - 1]])
				expect(end.p[1]).toBeLessThan(around[0].p[1] - 2);
		}
	});
});
