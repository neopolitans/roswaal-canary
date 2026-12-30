/** One line along several edges with no stop (May, 30 Dec 2026: "select the direction they're going in one continuous movement uninterrupted"). */

import { afterEach, describe, expect, it } from "vitest";
import {
	type At,
	type DraftKind,
	edges,
	insideOf,
	OPENING,
	outOf,
	POSES,
} from "../src/core/sketches/drafting.js";
import { meeting, offEdge, placeOf } from "../src/core/sketches/goesOn.js";
import { POINT } from "../src/core/sketches/line.js";
import {
	add,
	dot,
	length,
	sub,
	type V3,
} from "../src/extensions/placeEditor/app/shapes/strokes.js";
import { draw, linesOf, open, type Sketching } from "./sketching.js";

describe("where edges meet", () => {
	const on = (kind: DraftKind, i: number, t = { ...POSES[kind], x: 0, y: 0 }) => ({
		edge: edges(kind, t)[i],
		t,
	});
	it("is the corner of the arm, to the last digit", () => {
		const [along, up] = [on("arm", 0), on("arm", 1)];
		const other = { lo: 0, hi: 10, on: (s: number) => placeOf(up.edge, up.t, s) };
		const met = meeting(along.edge, along.t, other, 1, 0.1);
		expect(met?.s).toBeCloseTo(0, 9);
		expect(met?.other).toBeCloseTo(0, 9);
	});
	it("is where a ruler crosses a circle, on the side the hand is on; and nowhere for two that lie apart", () => {
		const ruler = on("ruler", 0);
		const t = { ...POSES.compass, x: 6, y: 1, a: 0 };
		const circle = { round: 4 };
		const other = (near: number) => ({
			lo: near - Math.PI,
			hi: near + Math.PI,
			on: (s: number) => placeOf(circle, t, s),
		});
		const left = meeting(ruler.edge, ruler.t, other(-3), -3, 0.1);
		const right = meeting(ruler.edge, ruler.t, other(-0.2), -0.2, 0.1);
		expect(left?.s).toBeCloseTo(6 - Math.sqrt(15), 5);
		expect(right?.s).toBeCloseTo(6 + Math.sqrt(15), 5);
		const off = { ...t, y: 9 };
		const apart = { ...other(-1.5), on: (s: number) => placeOf(circle, off, s) };
		expect(meeting(ruler.edge, ruler.t, apart, -1.5, 0.1)).toBeNull();
	});
	it("a place past the end of a ruler is off it, and not to its side", () => {
		const { edge, t } = on("ruler", 0);
		const { off, side, s } = offEdge(edge, { ...t, big: 2 }, [40, 1]);
		expect([off > 11, side, s]).toEqual([true, 1, 14]);
	});
});

let own: Sketching;
const start = (...kinds: DraftKind[]) => {
	own = open(null, "air");
	own.session.draftSet({ handles: "none", lies: "facing", line: false });
	for (const kind of kinds) own.session.draftWith(kind);
};
const lying = (kind: DraftKind) => {
	const seen = own.session.draft.seen();
	const what = [seen?.what, ...(seen?.beside ?? [])].find((one) => one?.kind === kind);
	if (!what) throw new Error("none");
	const { sheet, pose } = what;
	const world = ([u, v]: At): V3 =>
		add(add(sheet.o, sheet.x, u * sheet.size), sheet.y, v * sheet.size);
	return {
		sheet,
		pose,
		/** A place of the tool's own measure, on the page and in the world. */
		page: (at: At) => own.session["pageOf"](world(outOf(pose, at))) as [number, number],
		world: (at: At) => world(outOf(pose, at)),
	};
};
const way = (...stops: (readonly [number, number])[]): [number, number][] =>
	stops.flatMap((to, i) => {
		if (i === 0) return [[to[0], to[1]] as [number, number]];
		const from = stops[i - 1];
		const n = Math.max(2, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 6));
		return Array.from({ length: n }, (_, k): [number, number] => {
			const s = (k + 1) / n;
			return [from[0] + (to[0] - from[0]) * s, from[1] + (to[1] - from[1]) * s];
		});
	});
const drawn = (i = 0): V3[] => {
	const { points } = linesOf(own)[i];
	return Array.from(
		{ length: points.length / POINT },
		(_, k): V3 => [points[k * POINT], points[k * POINT + 1], points[k * POINT + 2]],
	);
};
/** How far a place is from the line: a straight stretch of it has places at its ends alone. */
const nearest = (at: V3): number => {
	const line = drawn();
	return Math.min(
		...line.slice(1).map((b, i) => {
			const [a, d] = [line[i], sub(b, line[i])];
			const s = Math.max(0, Math.min(1, dot(sub(at, a), d) / Math.max(1e-12, dot(d, d))));
			return length(sub(at, add(a, d, s)));
		}),
	);
};

describe("a line that goes on", () => {
	afterEach(() => {
		own.session.draftSet({ handles: "move", line: true, follows: true });
		own.session.draftAway();
	});
	it("goes along the arm, turns its corner and goes up it: one line, true all the way", async () => {
		start("arm");
		const arm = lying("arm");
		await draw(own, way(arm.page([8, 0]), arm.page([0.1, 0.1]), arm.page([0.15, 6])));
		expect(linesOf(own)).toHaveLength(1);
		const { size } = arm.sheet;
		expect(nearest(arm.world([8, 0]))).toBeLessThan(size * 0.3);
		expect(nearest(arm.world([0, 0]))).toBeLessThan(size * 0.05);
		expect(nearest(arm.world([0, 6]))).toBeLessThan(size * 0.3);
		for (const p of drawn()) {
			const d = sub(p, arm.world([0, 0]));
			const [u, v] = [dot(d, arm.sheet.x) / size, dot(d, arm.sheet.y) / size];
			expect(Math.min(Math.abs(u), Math.abs(v))).toBeLessThan(0.05);
		}
		// The corner is a corner: straight up to right beside it, on both sides.
		const by = (at: At) => Math.min(...drawn().map((p) => length(sub(p, arm.world(at)))));
		expect(by([0.1, 0])).toBeLessThan(size * 0.01);
		expect(by([0, 0.1])).toBeLessThan(size * 0.01);
		own.session.step("undo");
		expect(linesOf(own)).toHaveLength(0);
	});
	it("round all three sides of the right angle, and shut", async () => {
		start("square");
		const it = lying("square");
		await draw(
			own,
			way(
				it.page([4, 0]),
				it.page([8.9, 0.05]),
				it.page([0.1, 8.9]),
				it.page([0, 0.1]),
				it.page([4, -0.05]),
			),
		);
		expect(linesOf(own)).toHaveLength(1);
		for (const corner of [
			[9, 0],
			[0, 9],
			[0, 0],
		] as const)
			expect(nearest(it.world(corner)), `${corner}`).toBeLessThan(it.sheet.size * 0.2);
	});
	it("leaves one tool for the next: between them it is the hand's own", async () => {
		start("ruler");
		const ruler = lying("ruler");
		const away = ruler.page([7, 9]);
		await draw(own, way(ruler.page([1, 1.5]), ruler.page([7, 1.5]), away));
		expect(linesOf(own)).toHaveLength(1);
		const { size } = ruler.sheet;
		expect(nearest(ruler.world([1, 1.5]))).toBeLessThan(size * 0.3);
		expect(nearest(ruler.world([7, 9]))).toBeLessThan(size * 0.6);
		expect(nearest(ruler.world([7, 5]))).toBeLessThan(size * 0.6);
		// All of it on the ruler's sheet.
		for (const p of drawn())
			expect(Math.abs(dot(sub(p, ruler.sheet.o), ruler.sheet.n))).toBeLessThan(size * 0.02);
	});
	it("goes from one tool onto another that is out", async () => {
		start("ruler", "square");
		const [ruler, square] = [lying("ruler"), lying("square")];
		await draw(
			own,
			way(ruler.page([1, 1.5]), ruler.page([5, 1.5]), square.page([3, 0]), square.page([7, 0])),
		);
		expect(linesOf(own)).toHaveLength(1);
		expect(nearest(square.world([6, 0]))).toBeLessThan(square.sheet.size * 0.3);
		expect(own.session.getState().draft?.kind).toBe("square");
	});
	it("stays at the end of a ruler that the hand has gone past, and on it where the hand shakes", async () => {
		start("ruler");
		const ruler = lying("ruler");
		const [a, b] = [ruler.page([2, 1.5]), ruler.page([20, 1.5])];
		const shaky = way(a, b).map(([x, y], i): [number, number] => [x, y + Math.sin(i * 1.7) * 5]);
		await draw(own, shaky);
		const line = drawn();
		expect(length(sub(line[line.length - 1], ruler.world([14, 1.5])))).toBeLessThan(
			ruler.sheet.size * 0.05,
		);
		for (const p of line)
			expect(Math.abs(dot(sub(p, ruler.world([0, 1.5])), ruler.sheet.y))).toBeLessThan(
				ruler.sheet.size * 0.02,
			);
	});
	it("keeps to the first edge where it is not to go on", async () => {
		start("arm");
		own.session.draftSet({ follows: false });
		const arm = lying("arm");
		await draw(own, way(arm.page([8, 0]), arm.page([0.1, 0.1]), arm.page([0.15, 6])));
		expect(nearest(arm.world([0, 6]))).toBeGreaterThan(arm.sheet.size * 5);
	});
});

/** As a hand draws that lies over the drawing: `off` pixels beside where it should be, and never steady. */
const loose = (
	stops: readonly (readonly [number, number])[],
	off: readonly [number, number][],
	wobble = 6,
) =>
	way(...stops.map(([x, y], i) => [x + off[i][0], y + off[i][1]] as [number, number])).map(
		([x, y], i): [number, number] => [
			x + Math.sin(i * 1.3) * wobble,
			y + Math.cos(i * 0.9) * wobble,
		],
	);

describe("a hand that cannot see where it is", () => {
	afterEach(() => {
		own.session.draftSet({ handles: "move", line: true, follows: true });
		own.session.draftAway();
	});
	/** How far each place of the line is from the nearest of the sides through `corners`, in the tool's measure. */
	const strays = (kind: DraftKind, corners: readonly At[]): number => {
		const tool = lying(kind);
		const at = corners.map((one) => tool.world(one));
		return (
			Math.max(
				...drawn().map((p) =>
					Math.min(
						...at.map((a, i) => {
							const d = sub(at[(i + 1) % at.length], a);
							const s = Math.max(0, Math.min(1, dot(sub(p, a), d) / dot(d, d)));
							return length(sub(p, add(a, d, s)));
						}),
					),
				),
			) / tool.sheet.size
		);
	};
	it("goes round the right angle sixty pixels outside of it, and the line is on it", async () => {
		start("square");
		const it = lying("square");
		const [o, a, b] = [it.page([0, 0]), it.page([9, 0]), it.page([0, 9])];
		const from = it.page([1, 0]);
		await draw(own, [
			from,
			...loose(
				[[from[0] + 30, from[1]], a, b, o, from],
				[
					[0, 40],
					[70, 55],
					[-40, -75],
					[-65, 45],
					[20, 60],
				],
			),
		]);
		expect(linesOf(own)).toHaveLength(1);
		expect(
			strays("square", [
				[0, 0],
				[9, 0],
				[0, 9],
			]),
		).toBeLessThan(0.06);
		for (const corner of [
			[9, 0],
			[0, 9],
			[0, 0],
		] as const)
			expect(nearest(it.world(corner)), `${corner}`).toBeLessThan(it.sheet.size * 0.1);
	});
	it("goes round its opening too, cutting the corners", async () => {
		start("square");
		const it = lying("square");
		const [o, u, v] = insideOf(it.pose);
		const page = [o, u, v].map((one) => it.page(one));
		const from = it.page([o[0] + 0.8, o[1]]);
		const inner: [number, number][] = [
			[0, -8],
			[-14, -6],
			[8, 16],
			[10, -6],
			[14, -10],
		];
		await draw(own, [from, ...loose([from, page[1], page[2], page[0], from], inner, 2)]);
		expect(strays("square", [o, u, v])).toBeLessThan(0.06);
		for (const corner of [u, v])
			expect(nearest(it.world(corner))).toBeLessThan(it.sheet.size * 0.1);
	});
	it("goes round all of a ruler", async () => {
		start("ruler");
		const it = lying("ruler");
		const corners: At[] = [
			[0, 0],
			[14, 0],
			[14, 1.5],
			[0, 1.5],
		];
		const [a, b, c, d] = corners.map((one) => it.page(one));
		const from = it.page([3, 0]);
		await draw(own, [
			from,
			...loose(
				[from, b, c, d, a, from],
				[
					[0, 20],
					[50, 35],
					[50, -40],
					[-45, -45],
					[-45, 40],
					[0, 30],
				],
			),
		]);
		expect(linesOf(own)).toHaveLength(1);
		expect(strays("ruler", corners)).toBeLessThan(0.06);
		for (const corner of corners)
			expect(nearest(it.world(corner)), `${corner}`).toBeLessThan(it.sheet.size * 0.1);
	});
	it("goes round a ruler it hurries round the end of", async () => {
		start("ruler");
		const it = lying("ruler");
		const [a, b] = [it.page([3, 0]), it.page([14, 1.5])];
		await draw(own, way(a, [b[0] - 6, a[1] + 12], [b[0] + 8, b[1]], [a[0], b[1] - 14]));
		expect(nearest(it.world([14, 1.5]))).toBeLessThan(it.sheet.size * 0.1);
		expect(nearest(it.world([5, 1.5]))).toBeLessThan(it.sheet.size * 0.1);
	});
	it("goes along the protractor's opening, its arc and its straight", async () => {
		start("protractor");
		const it = lying("protractor");
		const { r, x, y } = OPENING;
		const over = [0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4, 2.6].map((a) =>
			it.page([Math.cos(a) * r, Math.sin(a) * r]),
		);
		const [left, right] = [it.page([-x, y]), it.page([x, y])];
		await draw(own, way(...over, left, [left[0] + 20, left[1] - 6], [right[0] - 10, right[1] - 5]));
		expect(linesOf(own)).toHaveLength(1);
		for (const p of drawn()) {
			const d = sub(p, it.world([0, 0]));
			const [u, v] = [dot(d, it.sheet.x) / it.sheet.size, dot(d, it.sheet.y) / it.sheet.size];
			expect(Math.min(Math.abs(Math.hypot(u, v) - r), Math.abs(v - y))).toBeLessThan(0.06);
		}
		expect(nearest(it.world([-x, y]))).toBeLessThan(it.sheet.size * 0.1);
		expect(nearest(it.world([0, y]))).toBeLessThan(it.sheet.size * 0.05);
	});
	it("stays on its edge a hundred pixels off, as long as it goes that way", async () => {
		start("ruler");
		const it = lying("ruler");
		const [a, b] = [it.page([1, 1.5]), it.page([13, 1.5])];
		const [m, n] = [a[0] + (b[0] - a[0]) * 0.3, a[0] + (b[0] - a[0]) * 0.6];
		await draw(own, way(a, [m, a[1] - 45], [n, a[1] - 100], [b[0], b[1] - 60]));
		for (const p of drawn())
			expect(Math.abs(dot(sub(p, it.world([0, 1.5])), it.sheet.y))).toBeLessThan(
				it.sheet.size * 0.02,
			);
		expect(nearest(it.world([12, 1.5]))).toBeLessThan(it.sheet.size * 0.1);
	});
});
