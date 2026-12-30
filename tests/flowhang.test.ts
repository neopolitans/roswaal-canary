/** What hangs does so from something: `flow/above.ts` finds it, and `flow/hang.ts` makes the mounts and cords. */

import { beforeEach, describe, expect, it } from "vitest";
import { hangPath, hungBetween } from "../src/core/flow/above.js";
import { OWN_BRUSHES } from "../src/core/flow/brushes.js";
import { readBrushes, writeBrushes } from "../src/core/flow/brushFile.js";
import { groundOf } from "../src/core/flow/drape.js";
import { tipCopies } from "../src/core/flow/paths.js";
import type { FlowPiece } from "../src/core/flow/pieces.js";
import {
	type Grip,
	type Hang,
	type PathShape,
	type PathStyle,
	readRecipe,
	type Vec,
} from "../src/core/flow/recipe.js";
import { packRecipe, unpackRecipe } from "../src/core/flow/recipePack.js";
import { shapePieces } from "../src/core/flow/shape.js";
import { flipShape, moveShape, sizeShape, spinShape } from "../src/core/flow/transform.js";
import { flowModel, readFlow } from "../src/core/rbx/instanceFlow.js";
import { length, sub, tidy } from "./flowshapes.js";
import { type Box, camera, clock, held, hostOf, piece } from "./shapeshand.js";

const HANGING = OWN_BRUSHES.flatMap(({ brushes }) => brushes).filter(({ s }) => s.hang);
const named = (id: string) => {
	const found = HANGING.find((one) => one.id === id);
	if (!found) throw new Error(`no ${id}`);
	return found;
};
const EACH = HANGING.filter(({ s }) => (s.hang?.by ?? "each") === "each").map(({ id }) => id);
const LINES = HANGING.filter(({ s }) => s.hang?.by).map(({ id }) => id);

const FLOOR: Box = { p: [0, -0.5, 0], s: [80, 1, 60] };
/** Each a place to hang something in: what is there, and from where to where a hand draws. */
const PLACES: Record<string, [boxes: Box[], from: Vec, to: Vec]> = {
	"under a ceiling": [
		[FLOOR, { p: [0, 12.5, -4], s: [26, 1, 14] }],
		[-9, 12, -2],
		[9, 12, -2],
	],
	"under a beam": [
		[FLOOR, { p: [0, 12.4, -4], s: [26, 0.8, 14] }, { p: [0, 11.6, 0], s: [26, 0.8, 0.8] }],
		[-9, 11.2, 0],
		[9, 11.2, 0],
	],
	"on the front of a beam": [
		[FLOOR, { p: [0, 11.5, -0.5], s: [26, 1.4, 1] }],
		[-9, 11.5, 0],
		[9, 11.5, 0],
	],
	"on a wall": [
		[FLOOR, { p: [0, 7, -2.5], s: [26, 14, 1] }],
		[-9, 9, -2],
		[9, 9, -2],
	],
	"from post to post": [
		[FLOOR, { p: [-8, 6, 0], s: [0.8, 12, 0.8] }, { p: [8, 6, 0], s: [0.8, 12, 0.8] }],
		[-7.9, 10, 0.4],
		[8, 10, 0.4],
	],
	"in a doorway": [
		[
			FLOOR,
			{ p: [-6, 6, -1], s: [6, 12, 1] },
			{ p: [6, 6, -1], s: [6, 12, 1] },
			{ p: [0, 10.5, -1], s: [6, 3, 1] },
		],
		[-2.9, 8.8, -0.5],
		[2.9, 8.8, -0.5],
	],
	"in the open": [[FLOOR], [-8, 9, 0], [8, 10, 0]],
	"on a floor under a roof": [
		[FLOOR, { p: [0, 14.5, -2], s: [30, 1, 20] }],
		[-9, 0, -2],
		[9, 0, -2],
	],
	"on open ground": [[FLOOR], [-9, 0, -2], [9, 0, -2]],
};
const SEE = camera([4, 5, 22], [0, 7, 0]);

function drawn(id: string, place: string): { path: PathShape; boxes: readonly Box[] } {
	const [boxes, from, to] = PLACES[place];
	const [a, b] = [SEE.page(from), SEE.page(to)];
	const points = Array.from({ length: 50 }, (_, i): [number, number] => [
		a[0] + ((b[0] - a[0]) * i) / 49,
		a[1] + ((b[1] - a[1]) * i) / 49,
	]);
	const path = held(hostOf(boxes, SEE), points, { id, still: false }).path(true);
	if (!path) throw new Error(`${id} made nothing`);
	return { path: tidy(path) as PathShape, boxes };
}

type Solid = Pick<FlowPiece, "p" | "x" | "y" | "z" | "s">;
/** How far a place is outside a piece. */
const outside = (at: Vec, q: Solid): number => {
	const d = sub(at, q.p);
	return Math.hypot(
		...[q.x, q.y, q.z].map((axis, i) =>
			Math.max(0, Math.abs(d[0] * axis[0] + d[1] * axis[1] + d[2] * axis[2]) - q.s[i] / 2),
		),
	);
};
const hex = (c: readonly number[]) =>
	`#${c
		.map((v) =>
			Math.round(v * 255)
				.toString(16)
				.padStart(2, "0"),
		)
		.join("")}`;
/** The two ends of a rod. */
const ends = ({ p, x, s }: FlowPiece): Vec[] =>
	[-1, 1].map((side) => p.map((v, i) => v + (x[i] * s[0] * side) / 2) as Vec);

/** The rods of a cord in `path`: as thick and of the colour its style says. */
const cords = (path: PathShape, all: readonly FlowPiece[]) => {
	const { thick, c } = path.s.hang as Hang;
	return all.filter((q) => q.g === 2 && Math.abs(q.s[1] - thick) < 0.002 && hex(q.c) === c);
};
const grips = ({ hung }: PathShape): Grip[] => [
	...(hung?.tops ?? []).flatMap(({ p, n }) => (n ? [{ p, n }] : [])),
	...[hung?.start, hung?.end].flatMap((one) => one ?? []),
	...(hung?.ties ?? []),
];

/** Fails where something of `path` is held by nothing. */
function isHeld(path: PathShape, boxes: readonly Box[], what: string): void {
	const all = shapePieces(path);
	const solid = boxes.map(piece);
	const found = grips(path);
	expect(found.length, `${what} is held`).toBeGreaterThan(0);
	for (const { p } of found)
		expect(
			Math.min(...solid.map((q) => outside(p, q))),
			`${what}: a mount off its surface`,
		).toBeLessThan(0.02);
	for (const cord of cords(path, all))
		for (const end of ends(cord)) {
			const others = [...solid, ...all.filter((q) => q !== cord)];
			expect(Math.min(...others.map((q) => outside(end, q))), `${what}: a cord's end`).toBeLessThan(
				0.06,
			);
		}
}

beforeEach(() => {
	clock.now = 1000;
});

describe("every brush that hangs", () => {
	it("is one of those that should", () => {
		expect(HANGING.map(({ id }) => id).sort()).toEqual([
			"bamboo-blind",
			"bunting",
			"carp-streamers",
			"hanging-cable",
			"lantern-string",
			"lanterns",
			"noren-curtain",
			"paper-chain",
			"paper-streamers",
			"rolled-blind",
			"shop-signs",
			"shrine-rope",
			"wish-slips",
		]);
	});
	it.each(Object.keys(PLACES))("is held, and no cord ends in the air, %s", (place) => {
		for (const { id } of HANGING) {
			const { path, boxes } = drawn(id, place);
			isHeld(path, boxes, `${id} ${place}`);
		}
	});
	it("has a mount of few pieces, its back on the surface", () => {
		for (const id of EACH) {
			const { path } = drawn(id, "under a ceiling");
			const all = shapePieces(path);
			const bare = shapePieces({ ...path, s: { ...path.s, hang: undefined } } as PathShape);
			const each = (all.length - bare.length) / tipCopies(path).length;
			expect(each, id).toBeGreaterThanOrEqual(2);
			expect(each, id).toBeLessThanOrEqual(4);
			// As high as the ceiling, and no higher.
			const top = Math.max(
				...all.map(
					({ p, x, y, z, s }) =>
						p[1] + (Math.abs(x[1]) * s[0] + Math.abs(y[1]) * s[1] + Math.abs(z[1]) * s[2]) / 2,
				),
			);
			expect(Math.abs(top - 12), id).toBeLessThan(0.02);
		}
	});
});

describe("one by one", () => {
	const heads = (path: PathShape) => tipCopies(path).map(({ hangs }) => hangs?.head as Vec);

	it("hangs as far under a ceiling as its cord is long, a little further by chance", () => {
		const { path } = drawn("lanterns", "under a ceiling");
		const { long, vary = 0 } = path.s.hang as Hang;
		const down = heads(path).map(([, y]) => 12 - y);
		expect(Math.min(...down)).toBeGreaterThan(long - 0.01);
		expect(Math.max(...down)).toBeLessThan(long * (1 + vary) + 0.01);
		expect(Math.max(...down) - Math.min(...down)).toBeGreaterThan(0.05);
	});
	it("reaches from over a floor up to the roof", () => {
		const { path } = drawn("lanterns", "on a floor under a roof");
		for (const { hangs } of tipCopies(path)) {
			expect(hangs?.top?.p[1]).toBeCloseTo(14, 1);
			// Over a head.
			expect(hangs?.head[1]).toBeGreaterThan(7);
			expect(hangs?.head[1]).toBeLessThan(8);
		}
	});
	it("comes down under a ceiling lower than it was drawn", () => {
		const low = groundOf([FLOOR, { p: [0, 6.5, 0], s: [40, 1, 20] } as Box].map(piece));
		const { hung: _, ...path } = drawn("lanterns", "on open ground").path;
		const on = { ...path, pts: path.pts.map((q) => ({ ...q, p: [q.p[0], 0, q.p[2]] as Vec })) };
		for (const [, y] of heads(hangPath(on, low))) expect(y).toBeLessThan(6 - 1.19);
	});
	it("hangs from an arm before a wall, clear of it", () => {
		const { path, boxes } = drawn("lanterns", "on a wall");
		for (const { hangs } of tipCopies(path)) expect(hangs?.arm).toBeDefined();
		for (const q of shapePieces(path).filter(({ g }) => g === 3))
			expect(outside(q.p, piece(boxes[1]))).toBeGreaterThan(q.s[0] / 2);
	});
	it("is on a string between posts where there is nothing above", () => {
		const { path } = drawn("lanterns", "on open ground");
		expect(path.hung?.start?.by).toBe("post");
		expect(path.hung?.end?.by).toBe("post");
		const none = { ...path.s, hang: { ...path.s.hang, posts: undefined } } as PathStyle;
		const bare = hangPath({ ...path, s: none }, groundOf([FLOOR].map(piece)));
		expect(bare.hung?.start).toBeUndefined();
	});
	it("is strung to those beside it where only it has nothing above", () => {
		const { path } = drawn("lanterns", "on open ground");
		// A roof with a gap in the middle.
		const boxes: Box[] = [
			FLOOR,
			{ p: [-9, 12, -2], s: [12, 1, 10] },
			{ p: [9, 12, -2], s: [12, 1, 10] },
		];
		const over = tidy(hangPath(path, groundOf(boxes.map(piece)))) as PathShape;
		const tops = tipCopies(over).map(({ hangs }) => !!hangs?.top);
		expect(new Set(tops).size).toBe(2);
		expect(over.hung?.start).toBeUndefined();
		isHeld(over, boxes, "lanterns under a gap");
	});
});

describe("by its ends", () => {
	it("is knotted round what is thin enough, and not round a wall", () => {
		const { path } = drawn("shrine-rope", "from post to post");
		for (const grip of [path.hung?.start, path.hung?.end])
			expect(grip?.round?.s.map((v) => Math.round(v * 10) / 10)).toEqual([0.8, 0.8]);
		expect(drawn("shrine-rope", "on a wall").path.hung?.start?.round).toBeUndefined();
	});
	it("is tied where it lies on something on its way, and hangs from there anew", () => {
		const { path } = drawn("bunting", "under a ceiling");
		const ties = path.hung?.ties ?? [];
		expect(ties.length).toBeGreaterThan(1);
		for (const { e, at } of ties) {
			expect(path.pts.some(({ p, sharp }) => sharp && length(sub(p, e)) < 0.01)).toBe(true);
			expect(at).toBeGreaterThan(0.1);
			expect(at).toBeLessThan(0.9);
		}
		// Taken away from there the corners go with the ties.
		const free = hangPath(path, groundOf([FLOOR].map(piece)));
		expect(free.hung?.ties).toBeUndefined();
		expect(free.pts.some(({ sharp }) => sharp)).toBe(false);
	});
	it("is tied evenly along rafters, on a cord where it does not touch one", () => {
		const boxes: Box[] = [
			FLOOR,
			{ p: [0, 12.9, -4], s: [40, 1, 16] },
			...Array.from(
				{ length: 8 },
				(_, i): Box => ({ p: [-14 + i * 4, 12.2, -4], s: [0.5, 0.4, 16] }),
			),
		];
		const pts = Array.from({ length: 13 }, (_, i) => ({ p: [-12 + i * 2, 11.95, -2] as Vec }));
		for (const id of ["bunting", "wish-slips"]) {
			const f = { type: "path", pts, face: [0, 0, 1], s: named(id).s } as PathShape;
			const ground = groundOf(boxes.map(piece));
			const path = tidy(hangPath(tidy(f) as PathShape, ground)) as PathShape;
			const xs = [-12, ...(path.hung?.ties ?? []).map(({ e }) => e[0]), 12];
			expect(xs.length, id).toBeGreaterThan(4);
			const apart = xs.slice(1).map((x, i) => x - xs[i]);
			expect(Math.max(...apart) - Math.min(...apart), id).toBeLessThan(0.7);
			isHeld(path, boxes, id);
			const again = tidy(hangPath(path, ground)) as PathShape;
			expect(again.hung?.ties, id).toHaveLength(xs.length - 2);
			expect(again.pts, id).toHaveLength(path.pts.length);
		}
	});
	it("keeps the corners that somebody put in it, though it is hung again and again", () => {
		const boxes = [FLOOR, { p: [0, 12.9, -4], s: [60, 1, 16] } as Box];
		const ground = groundOf(boxes.map(piece));
		const xs = [-20, -4, 12, 24];
		const f = {
			type: "path",
			pts: xs.map((x, i) => ({
				p: [x, 12.3, -2] as Vec,
				...(i > 0 && i < 3 ? { sharp: true } : {}),
			})),
			face: [0, 0, 1],
			s: named("lantern-string").s,
		} as PathShape;
		let path = tidy(f) as PathShape;
		for (let i = 0; i < 3; i++) {
			path = tidy(hangPath(path, ground)) as PathShape;
			expect(path.pts.map(({ p }) => p[0])).toEqual(xs);
			expect(path.pts.map(({ sharp }) => !!sharp)).toEqual([false, true, true, false]);
			expect(path.hung?.ties?.map(({ own }) => own)).toEqual([true, true]);
			const kept = unpackRecipe(packRecipe(path) ?? "");
			expect(kept).toEqual(path);
		}
		const free = hangPath(path, groundOf([FLOOR].map(piece)));
		expect(free.pts.filter(({ sharp }) => sharp)).toHaveLength(2);
	});
	it("only by its start, where the rest is for the wind", () => {
		const { path } = drawn("paper-streamers", "from post to post");
		expect(path.hung?.start).toBeDefined();
		expect(path.hung?.end).toBeUndefined();
	});
});

describe("in a row", () => {
	const deck: Box = { p: [0, 12.5, -4], s: [40, 1, 16] };
	const beams = (wide: number, deep: number, apart: number): Box[] =>
		Array.from({ length: Math.floor(36 / apart) }, (_, i) => ({
			p: [-18 + i * apart, 12 - deep / 2, -4],
			s: [wide, deep, 16],
		}));
	const ROOFS: Record<string, Box[]> = {
		"a flat ceiling": [FLOOR, deck],
		rafters: [FLOOR, deck, ...beams(0.4, 0.4, 1.9)],
		"close rafters": [FLOOR, deck, ...beams(0.4, 0.6, 1.3)],
		joists: [FLOOR, deck, ...beams(0.6, 1, 4)],
		"joists and a girder": [
			FLOOR,
			deck,
			...beams(0.5, 0.5, 2.5),
			{ p: [3, 11, -4], s: [1.2, 2, 16] },
		],
		"a stepped ceiling": [
			FLOOR,
			...[0, 1, 2, 3].map((i): Box => ({ p: [-15 + i * 10, 12.5 + i * 1.2, -4], s: [10, 1, 16] })),
		],
	};
	const EYES = [
		[4, 5, 22],
		[-9, 3, 16],
		[0, 6, 30],
	] as const;
	/** Drawn along a roof by a hand that shakes a little. */
	function row(id: string, boxes: Box[], eye: Vec, wobble = 1.5): PathShape {
		const see = camera(eye, [0, 9, -3]);
		const [a, b] = [see.page([-13, 12, -2]), see.page([13, 12, -2])];
		const points = Array.from({ length: 60 }, (_, i): [number, number] => [
			a[0] + ((b[0] - a[0]) * i) / 59,
			a[1] + ((b[1] - a[1]) * i) / 59 + Math.sin(i * 0.15) * wobble,
		]);
		const path = held(hostOf(boxes, see), points, { id, still: false }).path(true);
		return tidy(path as PathShape) as PathShape;
	}
	/** How long each is along the row, and what is left between each two, as seen from above. */
	function gaps(path: PathShape): number[] {
		const all = tipCopies(path);
		const list = path.s.tips?.list ?? [];
		const long = all.map(({ tip }) => list[tip].size[0]);
		return all
			.slice(1)
			.map(
				({ o }, i) =>
					Math.hypot(o[0] - all[i].o[0], o[2] - all[i].o[2]) - (long[i] + long[i + 1]) / 2,
			);
	}
	/** Whether two boxes are partly in each other, by more than a hair. */
	const meet = (a: Solid, b: Solid): boolean => {
		const d = sub(b.p, a.p);
		const [A, B] = [
			[a.x, a.y, a.z],
			[b.x, b.y, b.z],
		];
		const across = A.flatMap((u) =>
			B.map(
				(v): Vec => [
					u[1] * v[2] - u[2] * v[1],
					u[2] * v[0] - u[0] * v[2],
					u[0] * v[1] - u[1] * v[0],
				],
			),
		).filter((w) => length(w) > 1e-3);
		return [...A, ...B, ...across].every((w) => {
			const on = (v: readonly number[]) =>
				Math.abs(v[0] * w[0] + v[1] * w[1] + v[2] * w[2]) / length(w);
			const half = (ways: readonly Vec[], s: Vec) =>
				ways.reduce((sum, v, i) => sum + (on(v) * s[i]) / 2, 0);
			return on(d) < half(A, a.s) + half(B, b.s) - 0.03;
		});
	};

	it.each(Object.keys(ROOFS))(
		"is evenly apart under %s, and nothing is in anything else",
		(name) => {
			const boxes = ROOFS[name];
			for (const id of EACH)
				for (const eye of EYES) {
					const path = row(id, boxes, [eye[0], eye[1], eye[2]]);
					const what = `${id} from ${eye}`;
					const all = gaps(path);
					expect(all.length, what).toBeGreaterThan(5);
					const mean = all.reduce((sum, v) => sum + v, 0) / all.length;
					expect(Math.max(...all) - Math.min(...all), what).toBeLessThan(mean * 0.1);
					// No less than the brush says.
					const { list, gap = 0 } = path.s.tips as NonNullable<PathStyle["tips"]>;
					const own = (gap * list.reduce((sum, { size }) => sum + size[0], 0)) / list.length;
					expect(Math.min(...all), what).toBeGreaterThan(own * 0.95);

					// Those by themselves, without their cords and mounts, against each other and the wood.
					const { hangs: _, ...first } = tipCopies(path)[0];
					expect(first).toBeDefined();
					const pieces = shapePieces(path);
					const wood = boxes.map(piece);
					let at = 0;
					const things = tipCopies(path).map(({ tip }) => {
						const many = list[tip].parts.length;
						at += many;
						return pieces.slice(at - many, at);
					});
					things.forEach((thing, i) => {
						for (const q of thing) {
							expect(
								wood.some((w) => meet(q, w)),
								`${what}: ${i} is in the roof`,
							).toBe(false);
							for (const other of things.slice(i + 1))
								expect(
									other.some((w) => meet(q, w)),
									`${what}: ${i} is in another`,
								).toBe(false);
						}
					});
					isHeld(path, boxes, what);
				}
		},
	);
	it("is one row before an eave seen from as high as it is: rafters' ends, and a wall far behind", () => {
		const boxes: Box[] = [
			FLOOR,
			{ p: [0, 13.5, -6], s: [44, 1, 14] },
			{ p: [0, 8, -11], s: [44, 12, 1] },
			...beams(0.5, 1.6, 1.7).map(
				({ p, s }): Box => ({ p: [p[0], 12.2, -6], s: [s[0], s[1], 13] }),
			),
		];
		for (const eye of [
			[0, 12, 50],
			[8, 10, 45],
			[-20, 14, 40],
		] as const) {
			const see = camera([eye[0], eye[1], eye[2]], [0, 10, 0]);
			const [a, b] = [see.page([-14, 12, 0.6]), see.page([14, 12, 0.6])];
			const points = Array.from({ length: 60 }, (_, i): [number, number] => [
				a[0] + ((b[0] - a[0]) * i) / 59,
				a[1] + ((b[1] - a[1]) * i) / 59 + Math.sin(i * 0.4) * 1.5,
			]);
			for (const id of EACH) {
				const drawn = held(hostOf(boxes, see), points, { id, still: false }).path(true);
				const path = tidy(drawn as PathShape) as PathShape;
				const all = gaps(path);
				expect(all.length, id).toBeGreaterThan(5);
				expect(Math.max(...all) - Math.min(...all), id).toBeLessThan(0.1);
				isHeld(path, boxes, id);
			}
		}
	});
	it("is level, but for what its cords vary by, or rises with the hand", () => {
		for (const name of ["rafters", "joists", "close rafters"]) {
			const path = row("lanterns", ROOFS[name], [4, 5, 22]);
			const { long, vary = 0 } = path.s.hang as Hang;
			const high = tipCopies(path).map(({ hangs }) => hangs?.head[1] ?? 0);
			expect(Math.max(...high) - Math.min(...high), name).toBeLessThan(long * vary + 0.02);
		}
		const steps = tipCopies(row("lanterns", ROOFS["a stepped ceiling"], [4, 5, 22]));
		const rise = (steps[steps.length - 1].hangs?.head[1] ?? 0) - (steps[0].hangs?.head[1] ?? 0);
		expect(rise).toBeGreaterThan(1.5);
	});
	it("is more under wood than in the hollows, where its gap lets it be", () => {
		// Rafters as far apart as lanterns are with a gap a tenth wider.
		const boxes = [FLOOR, deck, ...beams(0.4, 0.4, 2.35)];
		for (const eye of EYES) {
			const tops = tipCopies(row("lanterns", boxes, [eye[0], eye[1], eye[2]])).map(
				({ hangs }) => hangs?.top?.p[1],
			);
			const on = tops.filter((y) => Math.abs((y ?? 0) - 11.6) < 0.01).length;
			expect(on / tops.length).toBeGreaterThan(0.8);
		}
	});
	it("leaves out what there is no room for where it turns back on itself", () => {
		const see = camera([0, 3, 14], [0, 9, -3]);
		const points = Array.from({ length: 120 }, (_, i): [number, number] => {
			const k = i / 119;
			const [x, y] = see.page([Math.sin(k * 9) * 7, 12, -6 + k * 5]);
			return [x, y];
		});
		const drawn = held(hostOf(ROOFS["a flat ceiling"], see), points, {
			id: "lanterns",
			still: false,
		});
		const path = tidy(drawn.path(true) as PathShape) as PathShape;
		const all = tipCopies(path);
		expect(path.hung?.gone?.at.length).toBeGreaterThan(0);
		expect(all.length).toBeGreaterThan(5);
		all.forEach(({ o }, i) => {
			for (const other of all.slice(i + 1))
				expect(Math.hypot(o[0] - other.o[0], o[2] - other.o[2])).toBeGreaterThan(1.2);
		});
		expect(readFlow(flowModel(path, "One"))).toMatchObject({ same: true, changes: [] });
	});
});

it("hangs down whichever way it was drawn", () => {
	const at = (x: number) => ({ p: [x, 9, 0] as Vec });
	for (const xs of [
		[-8, 0, 8],
		[8, 0, -8],
	]) {
		const f = { type: "path", pts: xs.map(at), face: [0, 0, 1], s: named("carp-streamers").s };
		const path = hangPath(tidy(f as PathShape) as PathShape, groundOf([FLOOR].map(piece)));
		for (const { o } of tipCopies(path)) expect(o[1]).toBeLessThan(8);
	}
});

describe("what was found", () => {
	const PATHS = [...EACH, ...LINES].flatMap((id) =>
		["under a ceiling", "on a wall", "from post to post", "in the open"].map(
			(place): [string, PathShape] => [`${id} ${place}`, drawn(id, place).path],
		),
	);

	it("is kept in the recipe: read back, packed or not, it is the same shape", () => {
		for (const [name, path] of PATHS) {
			expect(readRecipe(JSON.parse(JSON.stringify(path))).shape, name).toEqual(path);
			expect(readRecipe(unpackRecipe(packRecipe(path) ?? "")).shape, name).toEqual(path);
			const made = readFlow(flowModel(path, "One"));
			expect(made, name).toMatchObject({ same: true, changes: [] });
		}
	});
	it("is found again as it was, where nothing has moved", () => {
		for (const id of ["lanterns", "bunting", "shrine-rope"])
			for (const place of Object.keys(PLACES)) {
				const { path, boxes } = drawn(id, place);
				const again = tidy(hangPath(path, groundOf(boxes.map(piece)))) as PathShape;
				const [a, b] = [shapePieces(path), shapePieces(again)];
				expect(b, `${id} ${place}`).toHaveLength(a.length);
				a.forEach(({ p }, i) => {
					expect(length(sub(p, b[i].p)), `${id} ${place}`).toBeLessThan(0.05);
				});
			}
	});
	it("goes with the shape as that is moved, turned, sized and mirrored", () => {
		for (const [name, path] of PATHS) {
			const all = shapePieces(path);
			const moved = shapePieces(
				spinShape(moveShape(path, [3, 1, -2]), [0, 1, 0], 70, [0, 0, 0]) as PathShape,
			);
			expect(moved, name).toHaveLength(all.length);
			const large = sizeShape(path, [2, 2, 2], [0, 0, 0]) as PathShape;
			const sized = shapePieces(tidy({ ...large, grain: 2 }));
			expect(sized, name).toHaveLength(all.length);
			all.forEach(({ p, s }, i) => {
				expect(length(sub(sized[i].p, p.map((v) => v * 2) as Vec)), name).toBeLessThan(0.05);
				expect(sized[i].s[0], name).toBeCloseTo(s[0] * 2, 1);
			});
			// Strands that part may be a few pieces more in a mirror.
			const mirrored = shapePieces(flipShape(path, [0, 0, 0])).length;
			expect(Math.abs(mirrored - all.length), name).toBeLessThan(path.s.locks > 1 ? 6 : 1);
		}
	});
	it("is of the stretch that is left of a line", () => {
		const { hung } = drawn("bunting", "under a ceiling").path;
		const left = hungBetween(hung, 0, 0.5);
		expect(left?.start).toEqual(hung?.start);
		expect(left?.end).toBeUndefined();
		for (const { at } of left?.ties ?? []) expect(at).toBeLessThan(1);
	});
	it("goes with the setting", () => {
		const { path } = drawn("lanterns", "under a ceiling");
		const { hang: _, ...s } = path.s;
		expect(hangPath({ ...path, s }, () => null).hung).toBeUndefined();
	});
});

describe("in a brush file", () => {
	it("is kept with every setting, and one that is wrong is left out by itself", () => {
		const brush = {
			...named("lanterns"),
			s: {
				...named("lanterns").s,
				hang: { ...(named("lanterns").s.hang as Hang), mount: "bracket", vary: 0.4, reach: 30 },
			},
		};
		const text = writeBrushes({ brushes: [brush as never] });
		expect(JSON.parse(text).brushes[0].hung).toMatchObject({
			mount: "bracket",
			cord: 1.2,
			vary: 0.4,
			overFloor: 7.5,
			reach: 30,
			posts: true,
		});
		const [back] = readBrushes(text).set?.brushes ?? [];
		expect(back.s).toEqual(brush.s);
		const wrong = JSON.parse(text);
		wrong.brushes[0].hung = { mount: "nail", cord: 2, spin: 3 };
		const read = readBrushes(JSON.stringify(wrong));
		expect(read.set && read.notes.join()).toMatch(/hung\.mount/);
		const one = read.set?.brushes[0] as (typeof HANGING)[number];
		expect(one.s.hang).toMatchObject({ mount: "rose", long: 2 });
		expect(JSON.parse(writeBrushes(read.set as never)).brushes[0].hung.spin).toBe(3);
	});
	it("hangs nothing where it does not say so, as before", () => {
		const text = JSON.stringify({
			roswaal: "brushes",
			version: 1,
			brushes: [{ name: "Old", surface: { lies: "over", off: 4 } }],
		});
		expect((readBrushes(text).set?.brushes[0] as (typeof HANGING)[number]).s.hang).toBeUndefined();
	});
});
