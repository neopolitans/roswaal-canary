/**
 * A line lying on what is under it (src/core/flow/drape.ts): how much of its
 * pieces' undersides the ground comes through, before and after, and that it
 * lies on it rather than over it.
 */

import { describe, expect, it } from "vitest";
import {
	cutsInto,
	type DrawnPoint,
	drape,
	drapePath,
	draper,
	type Ground,
	groundOf,
	grounds,
} from "../src/core/flow/drape.js";
import { pathStrands } from "../src/core/flow/paths.js";
import {
	type FlowShape,
	PATH_STYLE,
	type PathPoint,
	type PathShape,
	type PathStyle,
	type RingsShape,
	readRecipe,
	type Vec,
} from "../src/core/flow/recipe.js";
import { shapePieces } from "../src/core/flow/shape.js";
import { flipShape, moveShape, sizeShape, spinShape } from "../src/core/flow/transform.js";
import { add, dot, length, mix, someRings, sub, tidy, unit, type V } from "./flowshapes.js";

const UP: Vec = [0, 1, 0];
const block = (p: Vec, s: Vec): FlowShape => ({ type: "blocks", blocks: [{ p, s, c: "#808080" }] });
const floor = block([0, -0.5, 0], [80, 1, 80]);
const style: PathStyle = { ...PATH_STYLE, w0: 1.4, w1: 1.4, w2: 1.4, lie: "on" };
const lineOf = (points: V[], s: Partial<PathStyle> = {}): PathShape =>
	tidy({
		type: "path",
		pts: points.map(([x, y, z]) => ({ p: [x, y, z] as Vec })),
		face: UP,
		s: { ...PATH_STYLE, ...s },
	});
const ground = (...shapes: FlowShape[]): Ground => groundOf(shapes.flatMap((f) => shapePieces(f)));

/** What a pen gives: rays from `eye` through places between `through`, to where they meet the ground or there in the air. */
function pen(on: Ground, eye: Vec, through: V[], each = 60): DrawnPoint[] {
	const out: DrawnPoint[] = [];
	for (let i = 0; i + 1 < through.length; i++)
		for (let k = 0; k <= (i + 2 === through.length ? each : each - 1); k++) {
			const at = mix(through[i], through[i + 1], k / each) as Vec;
			const hit = on(eye, unit(sub(at, eye)) as Vec, 300);
			out.push(hit ? { p: hit.p, n: hit.n } : { p: at });
		}
	return out;
}

/** A pen drawn over surfaces from one place to the next, each with the way it faces. */
const along = (places: [V, Vec][]): DrawnPoint[] =>
	places.slice(0, -1).flatMap(([a, n], i) => {
		const b = places[i + 1][0];
		const m = Math.ceil(length(sub(b, a)) / 0.25);
		return Array.from({ length: m }, (_, k) => ({ p: mix(a, b, k / m) as Vec, n }));
	});

const skirt = tidy({
	...someRings(1),
	rings: [
		{ y: 9, rx: 1.6, rz: 1.6, x: 0, z: 0 },
		{ y: 5, rx: 3, rz: 3, x: 0, z: 0 },
		{ y: 0, rx: 6, rz: 6, x: 0, z: 0 },
	],
	s: {
		...someRings(1).s,
		sides: 9,
		rows: 8,
		fold: 0.16,
		turn: 20,
		tip: 3,
		thick: 0.3,
		overlap: 0.1,
	},
} satisfies RingsShape);
const RIBBON: V[] = [
	[-1, 0.15, -10],
	[1, 0.15, -3],
	[-1, 0.15, 4],
	[2, 0.15, 10],
];
const ribbon = lineOf(RIBBON, { w0: 2, w1: 2, w2: 2 });
const LOG: V[] = [
	[0, 1.5, -8],
	[0, 1.5, 8],
];
const log = lineOf(LOG, { shape: "round", w0: 3, w1: 3, w2: 3, piece: 3 });
const box = block([0, 1.5, 0], [5, 3, 6]);
const above: Vec = [0, 40, 1];
const across: V[] = [
	[-8, 0, -1],
	[8, 0, 1.5],
];
const straight: V[] = [
	[-8, 0, 0],
	[8, 0, 0],
];
const UP_AND_OVER: [V, Vec][] = [
	[[-9, 0, 1], UP],
	[
		[-2.5, 0, 1],
		[-1, 0, 0],
	],
	[[-2.5, 3, 1], UP],
	[
		[2.5, 3, -1],
		[1, 0, 0],
	],
	[[2.5, 0, -1], UP],
	[[9, 0, -1], UP],
];
const TO_THE_WALL: V[] = [
	[-6, 0, 6],
	[-1, 0, -1],
	[1, 5, -2.5],
	[3, 7, -2.5],
];
const ROUND_THE_SKIRT: V[] = [
	[-8, 2, 5],
	[0, 3.5, 5],
	[8, 2, 4],
];
const OVER_ITSELF: V[] = [
	[-7, 0, -3],
	[5, 0, -2],
	[6, 0, 3],
	[0, 0, 4],
	[-1, 0, -7],
	[-2, 0, -8],
];
const drawnOver = (on: Ground, eye: Vec, through: V[]): [Ground, DrawnPoint[]] => [
	on,
	pen(on, eye, through),
];
const overRibbon = () => drawnOver(ground(floor, ribbon), above, across);
/** Each a ground, and a line drawn over it. */
const SCENES: Record<string, () => [Ground, DrawnPoint[]]> = {
	"a narrow ribbon": overRibbon,
	"a box, from above it": () => drawnOver(ground(floor, box), above, across),
	"a box, up it and down": () => [ground(floor, box), along(UP_AND_OVER)],
	"the floor and up a wall": () =>
		drawnOver(ground(floor, block([0, 4, -3], [12, 8, 1])), [3, 14, 24], TO_THE_WALL),
	"a cylinder": () => drawnOver(ground(floor, log), [-3, 22, 14], across),
	"the folds of a skirt": () => drawnOver(ground(floor, skirt), [2, 9, 26], ROUND_THE_SKIRT),
	"an edge, the air, and on again": () =>
		drawnOver(
			ground(block([-6, -0.5, 0], [10, 1, 30]), block([9, -0.5, 0], [8, 1, 30])),
			above,
			across,
		),
	itself: () => drawnOver(ground(floor), above, OVER_ITSELF),
};

const drawn = (pts: PathPoint[], s: PathStyle = style): PathShape => ({
	type: "path",
	pts,
	face: UP,
	s,
});
const lying = (f: PathShape) => shapePieces(f).filter((q) => q.g !== 1 && !q.lining);
/** The share of its pieces' undersides that ground comes through by more than a hair, and the deepest that is. */
function cut(pts: PathPoint[], on: Ground, s = style): { share: number; deepest: number } {
	const all = lying(drawn(pts, s)).flatMap((q) => cutsInto(q, on));
	return { share: all.filter((v) => v > 0.03).length / all.length, deepest: Math.max(...all) };
}
/** How far over the ground the middles of its undersides are, in order of that; those over nothing left out. */
const gaps = (pts: PathPoint[], on: Ground, s = style): number[] =>
	lying(drawn(pts, s))
		.flatMap((q) => {
			const thick = q.g === 2 || q.g === 3 ? q.s[1] : q.s[2];
			const out = q.g === 2 || q.g === 3 ? q.y : q.z;
			const at = add(q.p, out, 0.01 - thick / 2) as Vec;
			const hit = on(at, out.map((v) => -v) as Vec, 6);
			return hit ? [length(sub(hit.p, at))] : [];
		})
		.sort((a, b) => a - b);
/** As it would be with no thought of the ground: some of the pen's points, and no more. */
const plain = (points: DrawnPoint[]) =>
	points.filter((_, i) => i % 8 === 0 || i === points.length - 1).map(({ p }) => ({ p }));
/** How far the furthest of `these` is from the nearest piece of a line. */
const strays = (these: V[], line: PathShape) => {
	const all = shapePieces(line);
	return Math.max(...these.map((p) => Math.min(...all.map((q) => length(sub(q.p, p))))));
};

describe.each(Object.keys(SCENES))("a line drawn over %s", (name) => {
	const [on, points] = SCENES[name]();
	const line = drape(points, on, style);

	it("lies on it, and does not cut into it", () => {
		expect(cut(plain(points), on).share).toBeGreaterThan(0.4);
		const now = cut(line, on);
		// Under a fiftieth of all their undersides, and that by less than half a piece's thickness.
		expect(now.share).toBeLessThan(0.02);
		expect(now.deepest).toBeLessThan(0.1);
	});
	it("is down on it, but where it goes up to something and comes down again", () => {
		const all = gaps(line, on);
		// Tipped pieces stand on one end, so that their middles are a little over it.
		expect(all[all.length >> 1]).toBeLessThan(0.25);
	});
	it("is nearly as it will be while it is drawn, and has no more points than it needs", () => {
		const live = draper(on, style);
		for (let n = 1; n <= points.length; n += 3) live.lay(points.slice(0, n));
		const last = live.lay(points);
		expect(cut(last, on).share).toBeLessThan(0.06);
		const done = live.done();
		expect(cut(done, on).share).toBeLessThan(0.02);
		expect(
			strays(
				last.map((q) => q.p),
				drawn(done),
			),
		).toBeLessThan(1.2);
		expect(line.length).toBeLessThan(52);
	});
	it("faces out of it, and can be read back", () => {
		for (const { n } of line) expect(length(n as Vec)).toBeCloseTo(1, 6);
		expect(readRecipe(drawn(line)).problem).toBeUndefined();
	});
});

describe("a line that fits what it lies on", () => {
	const flat = ground(floor);
	it("bends no further than its style does already, where that is enough", () => {
		const s: PathStyle = { ...style, w0: 2.6, w1: 2.6, w2: 2.6, tip: 0, thick: 0.16 };
		const post = ground(
			lineOf(
				[
					[0, 0, -20],
					[0, 0, 20],
				],
				{ shape: "round", piece: 42, w0: 3, w1: 3, w2: 3 },
			),
		);
		const points = along([
			[[0, 1.5, -8], UP],
			[[0, 1.5, 8], UP],
		]);
		const at = (bow?: number) => {
			const line = drape(points, post, { ...s, ...(bow ? { bow } : {}) });
			return line[line.length >> 1];
		};
		const none = at();
		// Bent a little by its style, it is as it was: the two together come to what was felt.
		const some = at(0.1);
		expect(0.1 + (some.bow ?? 0)).toBeCloseTo(none.bow ?? 0, 2);
		expect(some.p[1]).toBeCloseTo(none.p[1], 1);
		// Bent more than the post is round, its edges are down and its middle over it, and by no more than that takes.
		const much = at(0.35);
		expect(much.bow).toBeUndefined();
		expect(much.p[1] - none.p[1]).toBeLessThan((0.35 - (none.bow ?? 0)) * 2.6 + 0.1);
		// One whose edges go up keeps them up.
		expect(at(-0.2).bow).toBeUndefined();
	});
	it("bends a wide ribbon across to lie round a post, in as few pieces as do it, and a flat floor's not at all", () => {
		const post = ground(
			lineOf(
				[
					[0, 0, -20],
					[0, 0, 20],
				],
				{ shape: "round", piece: 42, w0: 3, w1: 3, w2: 3 },
			),
		);
		// Along the post, so that its width goes round it.
		const s: PathStyle = { ...style, w0: 2.6, w1: 2.6, w2: 2.6, tip: 0, thick: 0.16 };
		const points = along([
			[[0, 1.5, -8], UP],
			[[0, 1.5, 8], UP],
		]);
		const line = drape(points, post, s);
		const middle = line[line.length >> 1];
		expect(middle.bow).toBeGreaterThan(0.1);
		expect(cut(line, post, s).deepest).toBeLessThan(0.08);
		// Its edges come down to the post, which a flat one's would be over by half a stud.
		const over = shapePieces(drawn(line, s)).map((q) => {
			const from = add(q.p, q.z, -q.s[2] / 2) as Vec;
			const hit = post(from, q.z.map((v) => -v) as Vec, 5);
			return hit ? length(sub(hit.p, from)) : 5;
		});
		expect(Math.max(...over)).toBeLessThan(0.2);
		expect(over.length).toBeLessThan((16 / (s.piece * (1 - s.overlap))) * 3 + 4);
		for (const q of drape(
			points.map((one) => ({ ...one, p: [one.p[0], 0, one.p[2]] as Vec })),
			flat,
			s,
		))
			expect(q.bow).toBeUndefined();
	});
	it("does not take what is right behind it for something to climb, coming down off a ledge", () => {
		const on = ground(floor, block([0, 0.35, 0], [4, 0.7, 18]));
		const points = pen(
			on,
			[0, 60, 0.1],
			[
				[-9, 0, 0],
				[9, 0, 1],
			],
			200,
		);
		for (const shape of ["round", "plate"] as const) {
			const s: PathStyle = { ...style, shape, piece: 0.9, w0: 0.45, w1: 0.45, w2: 0.45 };
			const after = drape(points, on, s).filter((q) => q.p[0] > 2);
			for (let i = 1; i < after.length; i++)
				expect(after[i].p[1]).toBeLessThan(after[i - 1].p[1] + 0.03);
		}
	});
});

/** Long hair, as the brush of that name has it. */
const hair: PathStyle = {
	...style,
	piece: 1.5,
	overlap: 0.35,
	w0: 0.5,
	w1: 0.95,
	w2: 0.15,
	thick: 0.26,
	thick2: 0.08,
	taper: { start: { long: 0.12, shape: 0.5 }, end: { long: 0.6, shape: 0.15 } },
	tip: 3,
	locks: 7,
	spread: 2.6,
	curl: 0.2,
};
describe("strands that part", () => {
	const square = block([0, 6, 0], [5, 12, 5]);
	const rope = lineOf(
		[
			[-3.4, 7, 3.2],
			[0, 6.6, 3.5],
			[3.4, 7, 3.2],
			[3.5, 7.4, -3],
			[-3.5, 7.4, -3],
		],
		{ shape: "round", piece: 0.8, w0: 1.6, w1: 1.6, w2: 1.6, strands: 2, wind: 1.5 },
	);
	const things: Record<string, [FlowShape[], [V, V]]> = {
		"a post with a rope round it": [
			[square, { ...rope, closed: true }],
			[
				[-2, 8.2, 0],
				[2, 8.2, 0],
			],
		],
		"the corner of a box": [
			[spinShape(square, [0, 1, 0], 45, [0, 0, 0])],
			[
				[-3, 7, 0],
				[2.6, 6.6, 0],
			],
		],
		"a step of half as far as they spread": [
			[block([0, 6, 0], [12, 12, 4]), block([0, 3, 2.65], [12, 6, 1.3])],
			[
				[-5, 6.6, 0],
				[4.5, 6.9, 0],
			],
		],
		"a round post": [
			[
				lineOf(
					[
						[0, 0, 0],
						[0, 14, 0],
					],
					{ shape: "round", piece: 20, w0: 5, w1: 5, w2: 5 },
				),
			],
			[
				[-2.2, 8, 0],
				[2.2, 6, 0],
			],
		],
		"a skirt": [
			[skirt],
			[
				[-3, 4.4, 0],
				[3, 3, 0],
			],
		],
	};
	/** A pen seen from the front: on what it is over, and level with the last of that beside it. */
	const across = (on: Ground, [a, b]: [V, V], before: number, past: number): DrawnPoint[] => {
		const out: DrawnPoint[] = [];
		const long = b[0] - a[0];
		const hits: (DrawnPoint | null)[] = [];
		for (let i = 0; i <= 160; i++) {
			const x = -before + (i / 160) * (long + before + past);
			const at = mix(a, b, x / long);
			const hit = on([at[0], at[1], 30], [0, 0, -1], 40);
			hits.push(hit && { p: hit.p, n: hit.n });
			out.push(hit ? { p: hit.p, n: hit.n } : { p: [at[0], at[1], Number.NaN] });
		}
		const first = hits.find((q) => q)?.p[2] ?? 0;
		let z = first;
		for (const q of out) {
			if (Number.isNaN(q.p[2])) q.p = [q.p[0], q.p[1], z];
			z = q.p[2];
		}
		return out;
	};
	/** How far the nearest thing is from a place, looked for all round. */
	const near = (on: Ground, p: V) => {
		let least = 9;
		for (let x = -2; x <= 2; x++)
			for (let y = -2; y <= 2; y++)
				for (let z = -2; z <= 2; z++) {
					if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) < 2) continue;
					const way = unit([x, y, z]) as Vec;
					const from = add(p, way, -0.4) as Vec;
					const hit = on(from, way, least + 0.4);
					if (hit) least = Math.min(least, Math.max(0, length(sub(hit.p, p))));
				}
		return least;
	};

	describe.each(Object.keys(things))("on %s", (name) => {
		const [shapes, places] = things[name];
		const on = ground(...shapes);
		it.each([
			["on it to on it", 0, 0],
			["beside it to on it", 1.2, 0],
			["on it to past it", 0, 1.2],
		])("lie on it, drawn from %s", (_, before, past) => {
			for (const seed of [0, 5, 4321]) {
				const points = Object.assign(across(on, places, before, past), { seed });
				for (const live of [false, true]) {
					const draping = draper(on, hair);
					const line = live ? draping.lay(points) : draping.done(points);
					expect(line.parted?.strands).toHaveLength(7);
					const f = tidy({ ...drawn([...line], hair), seed, parted: line.parted });
					const over = pathStrands(f)
						.flatMap(({ joints }) => joints)
						.filter(([x]) => x > places[0][0] && x < places[1][0]);
					const off = over.map((p) => near(on, p));
					// From the front none is behind what it lies on.
					const sunk = over.filter(([x, y, z]) => {
						const hit = on([x, y, 30], [0, 0, -1], 40);
						return hit && hit.p[2] > z + 0.1;
					});
					expect(sunk.length / over.length).toBeLessThan(live ? 0.1 : 0.01);
					off.sort((a, b) => a - b);
					// Half of them within their own height, and none far off.
					expect(off[off.length >> 1]).toBeLessThan(0.55);
					expect(off[Math.floor(off.length * 0.97)]).toBeLessThan(1.1);
				}
			}
		});
	});
});

describe("strands laid by themselves", () => {
	it("spread round a post they are drawn up, and stay there sized and mirrored", () => {
		const up = Array.from({ length: 200 }, (_, i) => ({
			p: [0, 1 + i / 20, 1.5] as Vec,
			n: [0, 0, 1] as Vec,
		}));
		const pillar = ground(
			lineOf(
				[
					[0, -2, 0],
					[0, 14, 0],
				],
				{ shape: "round", piece: 20, w0: 3, w1: 3, w2: 3 },
			),
		);
		const line = drape(up, pillar, hair);
		const f = tidy({ ...drawn([...line], hair), parted: line.parted });
		const far = (g: PathShape) =>
			pathStrands(g).map(({ joints }) => Math.max(...joints.map(([x, , z]) => Math.hypot(x, z))));
		for (const v of far(f)) expect(v - 1.5).toBeLessThan(1);
		// As they were before that was found out, straight out to either side.
		expect(Math.max(...far({ ...f, parted: undefined })) - 1.5).toBeGreaterThan(1);
		const big = far(tidy(sizeShape(f, [2, 2, 2], [0, 0, 0])));
		far(f).forEach((v, i) => {
			expect(Math.abs(big[i] - v * 2)).toBeLessThan(0.25);
		});
		const flipped = pathStrands(tidy(flipShape(f, [0, 0, 0])));
		pathStrands(f).forEach(({ joints }, i) => {
			const [x, y, z] = joints[joints.length - 1];
			const end = flipped[i].joints[flipped[i].joints.length - 1];
			expect(length(sub(end, [-x, y, z]))).toBeLessThan(0.15);
		});
	});
	it("go with the line when it is moved, and part as they first did once it is another line", () => {
		const on = ground(floor);
		const points = pen(on, above, straight);
		const line = drape(points, on, hair);
		const f = tidy({ ...drawn([...line], hair), parted: line.parted });
		const moved = tidy({
			...f,
			pts: f.pts.map((q) => ({ ...q, p: [q.p[0], q.p[1] + 3, q.p[2]] as Vec })),
		});
		const [a, b] = [f, moved].map((g) => pathStrands(g).flatMap(({ joints }) => joints));
		a.forEach((p, i) => {
			expect(length(sub(add(p, [0, 3, 0]), b[i]))).toBeLessThan(0.05);
		});
		const cut = tidy({ ...f, pts: f.pts.slice(0, -2) });
		expect(pathStrands(cut)).toEqual(pathStrands({ ...cut, parted: undefined }));
	});
	it("say nothing of themselves where there is one, or none lies on anything", () => {
		const on = ground(floor);
		const points = pen(on, above, straight);
		expect(drape(points, on, style).parted).toBeUndefined();
		expect(drape(points, on, { ...hair, lie: "free" }).parted).toBeUndefined();
	});
	it.each([
		["ribbon", { w0: 0.4, w1: 1.5, w2: 0.4 }],
		["row of fins", { shape: "fin", w0: 0.5, w1: 1.7, w2: 0.5, thick: 0.45, piece: 0.5 }],
	] as const)(
		"has a %s begun and ended on a sliver of ledge face as the rest of it does",
		(_, own) => {
			const on = ground(block([0, 6, 0], [12, 12, 4]), block([0, 3, 2.65], [12, 6, 1.3]));
			const points: DrawnPoint[] = [
				{ p: [-4.1, 6, 2.4], n: UP },
				{ p: [-4, 6, 2.1], n: UP },
				...Array.from({ length: 80 }, (_, i) => ({
					p: [-3.9 + i / 10, 6.1 + 0.8 * Math.sin((i / 79) * Math.PI), 2] as Vec,
					n: [0, 0, 1] as Vec,
				})),
				{ p: [4.1, 6, 2.1], n: UP },
				{ p: [4.2, 6, 2.4], n: UP },
			];
			const line = drape(points, on, { ...style, tip: 0, ...own });
			// It leans on the ledge a little there, and is not laid on that.
			for (const { n } of line) expect((n as Vec)[2]).toBeGreaterThan(0.25);
		},
	);
	it("has fins stand on a wall above what juts out of it, and not lean on that", () => {
		const on = ground(block([0, 6, 0], [12, 12, 4]), block([0, 3, 3], [12, 6, 2]));
		const s: PathStyle = { ...style, shape: "fin", w0: 1.7, w1: 1.7, w2: 1.7, thick: 0.4, tip: 0 };
		const points = Array.from({ length: 80 }, (_, i) => ({
			p: [-4 + i / 10, 6.4, 2] as Vec,
			n: [0, 0, 1] as Vec,
		}));
		for (const { n } of drape(points, on, s)) expect((n as Vec)[2]).toBeGreaterThan(0.97);
	});
});

describe("a line laid on the ground", () => {
	const flat = ground(floor);

	it("leans along a slope, to the side as well as along", () => {
		const on = ground(spinShape(floor, [1, 0, 0.4], 25, [0, 0, 0]));
		const out = on([0, 20, 0], [0, -1, 0], 40)?.n as Vec;
		const line = drape(pen(on, above, across), on, style);
		for (const { n } of line) expect(dot(n as Vec, out)).toBeGreaterThan(0.999);
		expect(cut(line, on).deepest).toBeLessThan(0.02);
	});
	it("keeps a wide piece's corners clear where one side of it is higher", () => {
		const on = ground(floor, block([0, 0.4, 2], [40, 0.8, 2]));
		const wide: PathStyle = { ...style, w0: 4, w1: 4, w2: 4 };
		const line = drape(pen(on, above, straight), on, wide);
		expect(cut(line, on, wide).deepest).toBeLessThan(0.05);
		// On the step to one side and the floor to the other.
		const middle = line[line.length >> 1];
		expect(Math.abs((middle.n as Vec)[2])).toBeGreaterThan(0.1);
	});
	it("bridges a gap narrower than its pieces, and goes down into a wide one", () => {
		const lowest = (w: number) => {
			const [a, b] = [-10 - w / 2, 10 + w / 2];
			const on = ground(block([a, 0.5, 0], [20, 1, 20]), block([b, 0.5, 0], [20, 1, 20]), floor);
			return Math.min(...drape(pen(on, above, straight), on, style).map((q) => q.p[1]));
		};
		expect(lowest(0.5)).toBeGreaterThan(0.9);
		expect(lowest(9)).toBeLessThan(0.4);
	});
	it("goes on in the air as it was drawn, without a corner where it leaves the ground", () => {
		const on = ground(block([-6, -0.5, 0], [10, 1, 30]));
		const line = drape(pen(on, above, straight), on, style);
		expect(line[line.length - 1].p[0]).toBeCloseTo(8, 1);
		const plates = lying(drawn(line));
		for (let i = 1; i < plates.length; i++)
			expect(dot(plates[i].y, plates[i - 1].y)).toBeGreaterThan(0.93);
	});
	it("keeps its distance where it is told to go over", () => {
		const [on, points] = overRibbon();
		const all = gaps(drape(points, on, { ...style, lie: "over", off: 1.5 }), on);
		expect(all[0]).toBeGreaterThan(1.4);
		expect(all[all.length >> 1]).toBeLessThan(1.7);
	});
	it.each(["round", "bead", "scale", "rope"] as const)("lies as well in %s pieces", (shape) => {
		const [on, points] = overRibbon();
		const s: PathStyle = { ...style, shape, tip: 0 };
		const line = drape(points, on, s);
		expect(cut(line, on, s).deepest).toBeLessThan(0.12);
		expect(gaps(line, on, s)[0]).toBeLessThan(0.15);
	});
	it("lies down to its thin ends, and is lifted clear where it is wide", () => {
		const [on, points] = overRibbon();
		const end = { long: 0.4, shape: 0 };
		const s: PathStyle = {
			...style,
			w0: 0.1,
			w1: 2.4,
			w2: 0.1,
			thick: 0.5,
			thick0: 0.1,
			taper: { start: end },
		};
		const line = drape(points, on, s);
		expect(cut(line, on, s).deepest).toBeLessThan(0.05);
		const plates = lying(drawn(line, s));
		for (const q of [plates[0], plates[plates.length - 1]]) {
			const under = add(q.p, q.z, -q.s[2] / 2);
			expect(under[1]).toBeLessThan(0.12);
		}
	});
	it("carries every number its points had, straight from one to the next", () => {
		const points: DrawnPoint[] = [
			{ p: [-6, 0, 0], n: UP, w: 0.5, t: 0.1, thick: 2, roll: 10, hue: 0 },
			{ p: [0, 0, 0], n: UP, w: 1.5, t: 0.3, thick: 1, roll: 30, hue: 0.4, piece: 2 },
			{ p: [6, 0, 0], n: UP, w: 0.5, thick: 1, hue: 1 },
		];
		for (const q of drape(points, flat, style)) {
			const x = q.p[0];
			const at = (a: number, b: number, c: number) =>
				x < 0 ? a + ((b - a) * (x + 6)) / 6 : b + ((c - b) * x) / 6;
			expect(q.w).toBeCloseTo(at(0.5, 1.5, 0.5), 1);
			expect(Math.abs((q.roll ?? 0) - at(10, 30, 0))).toBeLessThan(1);
			expect(q.hue).toBeCloseTo(at(0, 0.4, 1), 1);
			expect(q.piece ?? 1).toBeCloseTo(at(1, 2, 1), 1);
		}
	});
	it("keeps its corners", () => {
		const points: DrawnPoint[] = [
			{ p: [-6, 0, 0], n: UP },
			{ p: [0, 0, 0], n: UP, sharp: true },
			{ p: [0, 0, 6], n: UP },
		];
		const corner = drape(points, flat, style).filter((q) => q.sharp);
		expect(corner).toHaveLength(1);
		expect(Math.hypot(corner[0].p[0], corner[0].p[2])).toBeLessThan(1e-6);
	});
	it("starts anew where the pen's points are others than they were", () => {
		const live = draper(flat, style);
		const points = pen(flat, above, across);
		live.lay(points);
		const other = points.map((q) => ({ ...q, p: add(q.p, [0, 0, 3]) as Vec }));
		expect(live.lay(other)).toEqual(draper(flat, style).lay(other));
	});
	it("is the same where the last few points moved at every step, as a steadied line's do", () => {
		let asked = 0;
		const [on, points] = overRibbon();
		const counted: Ground = (from, way, far) => {
			asked++;
			return on(from, way, far);
		};
		const live = draper(counted, style);
		const steadied = (n: number) =>
			points
				.slice(0, n)
				.map((q, i) =>
					n - i < 6 ? { ...q, p: add(q.p, [0, 0, (6 - (n - i)) * 0.02]) as Vec } : q,
				);
		for (let n = 1; n <= points.length; n++) live.lay(steadied(n));
		const each = asked / points.length;
		expect(live.lay(points)).toEqual(draper(on, style).lay(points));
		// A few hundred rays a move, however long it is.
		expect(each).toBeLessThan(300);
	});
	it("has no more points than a recipe holds, however long it is", () => {
		const on = ground(
			floor,
			...Array.from({ length: 30 }, (_, i) => block([i * 2.6 - 38, 0.4, 0], [0.5, 0.8, 70])),
		);
		const rows: V[] = Array.from({ length: 13 }, (_, i) => [i % 2 ? 38 : -38, 0, i * 5 - 30]);
		const line = drape(pen(on, [0, 90, 1], rows, 300), on, style);
		expect(line.length).toBeLessThanOrEqual(256);
		expect(readRecipe(drawn(line)).problem).toBeUndefined();
	});
	it("is as it was laid once more on the same ground, and lies on another", () => {
		const go = <F extends FlowShape>(f: F): F =>
			moveShape(spinShape(f, UP, 40, [0, 0, 0]), [3, 0, 2]);
		const [under, points] = overRibbon();
		const path = tidy(go(drawn(drape(points, under, style))));
		const on = ground(go(floor), go(ribbon));
		const again = drapePath(path, on);
		expect(
			strays(
				shapePieces(again).map((q) => q.p),
				path,
			),
		).toBeLessThan(0.75);
		const both = grounds(on, ground(go(block([0, 0.6, 0], [3, 1.2, 30]))));
		const higher = drapePath(path, both);
		const all = lying(higher).flatMap((q) => cutsInto(q, both));
		expect(all.filter((v) => v > 0.03).length / all.length).toBeLessThan(0.02);
		expect(drapePath({ ...path, s: { ...path.s, lie: "free" } }, on).pts).toEqual(path.pts);
	});
	it("comes round to where it began, closed", () => {
		const [on] = overRibbon();
		const round = Array.from({ length: 40 }, (_, i): DrawnPoint => {
			const a = (i / 40) * 2 * Math.PI;
			const hit = on([Math.sin(a) * 4, 20, Math.cos(a) * 4], [0, -1, 0], 40);
			return { p: hit?.p as Vec, n: hit?.n as Vec };
		});
		const plates = lying({ ...drawn(drape(round, on, style, true)), closed: true });
		const all = plates.flatMap((q) => cutsInto(q, on));
		expect(all.filter((v) => v > 0.03).length / all.length).toBeLessThan(0.02);
		plates.forEach((q, i) => {
			expect(length(sub(q.p, plates[(i + 1) % plates.length].p))).toBeLessThan(1.9);
			expect(Math.abs(Math.hypot(q.p[0], q.p[2]) - 4)).toBeLessThan(0.5);
		});
	});
});
