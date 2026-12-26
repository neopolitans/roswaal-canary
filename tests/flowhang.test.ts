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
			"bunting",
			"carp-streamers",
			"hanging-cable",
			"lantern-string",
			"lanterns",
			"noren-curtain",
			"paper-chain",
			"paper-streamers",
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
	it("only by its start, where the rest is for the wind", () => {
		const { path } = drawn("paper-streamers", "from post to post");
		expect(path.hung?.start).toBeDefined();
		expect(path.hung?.end).toBeUndefined();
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
