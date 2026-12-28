/**
 * A ring drawn round something and kept still: open or closed it is round to
 * the eye, where the hand had it, whatever it was begun on. A place as a
 * harbour is: a hillside, the water with a statue in it, and a cliff.
 */

import { describe, expect, it } from "vitest";
import type { Vec } from "../src/core/flow/recipe.js";
import { type PlaceView, Planes } from "../src/core/sketches/planes.js";
import type { SketchLine } from "../src/core/sketches/sketch.js";
import { stoodBack } from "../src/core/sketches/stood.js";
import { add, dot, unit } from "../src/core/sketches/ways.js";
import { chances, ends, placeView } from "./airhand.js";
import { byHand, drawnClean, type Spot } from "./cleanhand.js";

const RAD = Math.PI / 180;
/** How high the land is, and which way it faces. */
const height = (x: number): number => (x < -90 ? (-90 - x) * 0.95 : x > 130 ? (x - 130) * 2.4 : 0);
const face = (x: number): Vec =>
	x < -90 ? unit([0.95, 1, 0]) : x > 130 ? unit([-2.4, 1, 0]) : [0, 1, 0];
function harbour(from: Vec, at: Vec, ortho = false): PlaceView {
	const view = placeView(from, at, [], ortho);
	const { eye } = view;
	const begins = stoodBack();
	return {
		...view,
		seen: (x, y) => {
			const d = view.ray(x, y);
			let was = begins;
			for (let t = begins + 4; t < begins + 3000; t += 4) {
				const p = add(eye, d, t);
				if (p[1] > height(p[0])) {
					was = t;
					continue;
				}
				let [a, b] = [was, t];
				for (let k = 0; k < 24; k++) {
					const m = (a + b) / 2;
					const q = add(eye, d, m);
					if (q[1] > height(q[0])) a = m;
					else b = m;
				}
				const q = add(eye, d, b);
				return { p: q, n: face(q[0]), is: q[0] >= -90 && q[0] <= 130 ? "water" : "land" };
			}
			return null;
		},
	};
}
const TOP = harbour([0, 520, 0.9], [0, 0, 0]);
/** Part of a ring on the page about `at`, from `from` degrees on, so many round. */
const part = (deg: number, from: number, high = 1): Spot[] =>
	Array.from({ length: 80 }, (_, i): Spot => {
		const a = (from + (deg * i) / 79) * RAD;
		return [Math.cos(a), Math.sin(a) * high];
	});
/** By an unsteady hand: `byHand` closes what it is given, so the way back is left out. */
function openHand(p: readonly Spot[], at: Spot, size: number, seed: number): Spot[] {
	const some = chances(seed);
	const [u, v] = [some() * 6, some() * 6];
	return p.map(([x, y], i): Spot => {
		const k = 1 + 0.02 * Math.sin(i / 9 + u) + 0.012 * Math.sin(i / 5 + v);
		return [at[0] + x * size * k + some() - 0.5, at[1] + y * size * k + some() - 0.5];
	});
}
const onPage = (view: PlaceView, p: Vec): Spot => {
	const [x, y] = view.page(p);
	return [x, y];
};
const far = (a: Spot, b: Spot) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** The least and the most any of `line` is from `c` on the page, as a share of the mean. */
function roundness(view: PlaceView, { points }: SketchLine): number {
	const at = Array.from({ length: points.length / 5 }, (_, i) =>
		onPage(view, [points[i * 5], points[i * 5 + 1], points[i * 5 + 2]]),
	);
	// The circle through three of its places.
	const [a, b, c] = [at[0], at[Math.floor(at.length / 3)], at[Math.floor((at.length * 2) / 3)]];
	const [ax, ay, bx, by, cx, cy] = [...a, ...b, ...c];
	const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
	const [aa, bb, cc] = [ax * ax + ay * ay, bx * bx + by * by, cx * cx + cy * cy];
	const mid: Spot = [
		(aa * (by - cy) + bb * (cy - ay) + cc * (ay - by)) / d,
		(aa * (cx - bx) + bb * (ax - cx) + cc * (bx - ax)) / d,
	];
	const all = at.map((p) => far(p, mid));
	return Math.max(...all) / Math.min(...all);
}

/** Where on the page it is begun, so that the ring goes round the middle: on the hill, over the water, on the cliff. */
const BEGUN = [
	["the hillside", 170, 250],
	["the water", 100, 160],
	["the cliff", 10, 250],
] as const;

describe("a ring round her from straight above", () => {
	it.each(BEGUN)(
		"begun on %s is round to the eye and lies level, open or closed",
		(_, start, r) => {
			for (const deg of [230, 290, 356])
				for (const way of [1, -1])
					for (let seed = 1; seed < 5; seed++) {
						const hand = openHand(part(deg * way, start), [500, 400], r, seed * 7 + deg);
						const { name, out, off, line } = drawnClean(TOP, new Planes(), [], hand);
						const said = `${deg * way} degrees, ${seed}: ${name}`;
						expect(name, said).toBe(deg > 330 ? "Circle" : "Arc");
						expect(out?.map(Math.abs), said).toEqual([0, 1, 0]);
						expect(off / r, said).toBeLessThan(0.07);
						expect(roundness(TOP, line), said).toBeLessThan(1.02);
						if (deg > 330) continue;
						const [a, b] = ends(line).map((p) => onPage(TOP, p));
						expect(far(a, hand[0]) / r, said).toBeLessThan(0.08);
						expect(far(b, hand[hand.length - 1]) / r, said).toBeLessThan(0.08);
					}
		},
	);

	it("is so with no perspective, too", () => {
		const view = harbour([0, 520, 0.9], [0, 0, 0], true);
		for (const [name, start, r] of BEGUN)
			for (const deg of [250, 357]) {
				const hand = openHand(part(deg, start), [500, 400], r, deg);
				const made = drawnClean(view, new Planes(), [], hand);
				const said = `${name}, ${deg}: ${made.name} ${made.out}`;
				expect(made.name, said).toBe(deg > 330 ? "Circle" : "Arc");
				expect(Math.abs(made.out?.[1] ?? 0), said).toBeGreaterThan(0.9999);
				expect(roundness(view, made.line), said).toBeLessThan(1.02);
			}
		placeView([0, 1, 1], [0, 0, 0]);
	});

	it("is level before it is kept still, too, and the next line with it", () => {
		const planes = new Planes();
		const hand = openHand(part(250, 170), [500, 400], 250, 3);
		planes.look(TOP, []);
		const line = planes.begin(17, 1000);
		line.raw = hand.map(([x, y]) => ({ x, y }));
		planes.lay(line);
		expect(line.laid?.plane.n.map(Math.abs)).toEqual([0, 1, 0]);
		planes.done(line, 2000);
		expect(planes.plane?.n.map(Math.abs)).toEqual([0, 1, 0]);
	});

	it("that lies whole on the cliff is round there too, as it is seen", () => {
		const [x, y] = onPage(TOP, [185, 0, 0]);
		const { name, line } = drawnClean(
			TOP,
			new Planes(),
			[],
			openHand(part(357, 40), [x + 60, y], 45, 5),
		);
		expect(name).toBe("Circle");
		expect(roundness(TOP, line)).toBeLessThan(1.03);
	});
	it("leaves a short line on the slope it is drawn on", () => {
		const planes = new Planes();
		planes.look(TOP, []);
		const line = planes.begin(17, 1000);
		line.raw = Array.from({ length: 20 }, (_, i) => ({ x: 180 + i * 2, y: 380 + i }));
		planes.lay(line);
		const n = line.laid?.plane.n ?? [0, 0, 0];
		expect(dot(n, face(-200))).toBeGreaterThan(0.99);
	});
});

describe("a ring round her seen at a slant", () => {
	/** What a level ring round her is on the page from there, by an unsteady hand; and how large that is. */
	const seen = (view: PlaceView, [r, deg, from, y]: readonly number[], seed: number) => {
		const all = part(deg, from).map(([x, z]) => onPage(view, [x * r, y, z * r]));
		const [xs, ys] = [all.map(([x]) => x), all.map(([, y]) => y)];
		const mid: Spot = [
			(Math.max(...xs) + Math.min(...xs)) / 2,
			(Math.max(...ys) + Math.min(...ys)) / 2,
		];
		const size = Math.max(...xs) - Math.min(...xs);
		const about = all.map(([x, y]): Spot => [x - mid[0], y - mid[1]]);
		return { hand: openHand(about, mid, 1, seed), size };
	};

	it("is a true circle lying level, open or closed, begun over the water", () => {
		let level = 0;
		let all = 0;
		for (const [eye, r] of [
			[[0, 300, 330], 70],
			[[150, 260, 300], 70],
			[[-120, 330, 250], 80],
		] as const) {
			const view = harbour([...eye], [0, 0, 0]);
			for (const deg of [230, 290, 357])
				for (let seed = 1; seed < 5; seed++) {
					const { hand, size } = seen(view, [r, deg, 60, 0], seed + deg);
					const { name, out, off } = drawnClean(view, new Planes(), [], hand);
					const said = `${eye}: ${deg} degrees, ${seed}: ${name} ${out}`;
					expect(off / size, said).toBeLessThan(0.05);
					all++;
					if (Math.abs(out?.[1] ?? 0) > 0.99 && name === (deg > 330 ? "Circle" : "Arc")) level++;
				}
		}
		expect(level).toBeGreaterThanOrEqual(all - 1);
	});

	it("lies level where it is begun over the water and goes on before the hill and the cliff", () => {
		const view = harbour([20, 260, 420], [20, 0, 0]);
		for (const deg of [230, 290])
			for (let seed = 1; seed < 7; seed++) {
				const { hand, size } = seen(view, [165, deg, 75, 20], seed + deg);
				const { name, out, off } = drawnClean(view, new Planes(), [], hand);
				const said = `${deg}, ${seed}: ${name} ${out}`;
				expect(Math.abs(out?.[1] ?? 0), said).toBeGreaterThan(0.99);
				expect(name, said).toBe("Arc");
				expect(off / size, said).toBeLessThan(0.05);
			}
	});

	it("lies level round her in the air as well, though its height is only about right", () => {
		const names = new Map<string, number>();
		for (const [y, tall] of [
			[150, 1],
			[210, 1.12],
			[210, 0.9],
			[300, 1.1],
		]) {
			// Over the water, with only the sky behind most of it.
			const sea = harbour([10, y, 360], [0, 40, 0]);
			const view = { ...sea, seen: () => null };
			for (const deg of [250, 290])
				for (let seed = 1; seed < 5; seed++) {
					const { hand, size } = seen(view, [75, deg, 70, 40], seed + deg);
					const [, mid] = onPage(view, [0, 40, 0]);
					const drawn = hand.map(([u, v]): Spot => [u, mid + (v - mid) * tall]);
					const { name, out, off } = drawnClean(view, new Planes(), [], drawn);
					const said = `${y}, ${tall}, ${deg}, ${seed}: ${name} ${out}`;
					expect(Math.abs(out?.[1] ?? 0), said).toBeGreaterThan(0.99);
					expect(off / size, said).toBeLessThan(0.06);
					names.set(`${name}`, (names.get(`${name}`) ?? 0) + 1);
				}
		}
		expect([...names.keys()].every((name) => ["Arc", "Open Ellipse"].includes(name))).toBe(true);
		expect(names.get("Arc")).toBeGreaterThan(16);
	});

	it("keeps to what the eye saw where it is begun on the hillside", () => {
		const view = harbour([0, 400, 330], [-20, 0, 0]);
		const leaning: string[] = [];
		for (const deg of [230, 290, 357])
			for (let seed = 1; seed < 7; seed++) {
				const { hand, size } = seen(view, [150, deg, 175, 57], seed * 3 + deg);
				const { name, out, off } = drawnClean(view, new Planes(), [], hand);
				expect(off / size, `${deg}, ${seed}: ${name}`).toBeLessThan(0.05);
				if (!out || Math.abs(out[1]) < 0.99) leaning.push(`${deg}, ${seed}: ${name} ${out}`);
			}
		// Little more than half of one may be an arch as well: it stands, and looks as it was drawn.
		expect(leaning.every((one) => one.startsWith("230"))).toBe(true);
		expect(leaning.length, leaning.join("; ")).toBeLessThanOrEqual(3);
	});
});

describe("an arch", () => {
	it("stands, seen from in front, low and a little over it", () => {
		for (const y of [12, 30]) {
			const view = harbour([10, y, 200], [0, 30, 0]);
			const feet = part(180, 180).map(([x, z]) => onPage(view, [x * 40, -z * 40, 0]));
			for (let seed = 1; seed < 5; seed++) {
				const some = chances(seed);
				const hand = feet.map(([x, y]): Spot => [x + some() * 3, y + some() * 3]);
				const { name, out, off } = drawnClean(view, new Planes(), [], hand);
				expect(name, `${y}, ${seed}`).toBe("Arc");
				expect(Math.abs(out?.[1] ?? 1), `${y}, ${seed}`).toBeLessThan(0.1);
				expect(off, `${y}, ${seed}`).toBeLessThan(16);
			}
		}
	});
});

describe("other shapes begun on a slope, from straight above", () => {
	it("look as they were drawn", () => {
		const square: Spot[] = [
			[-1, -1],
			[1, -1],
			[1, 1],
			[-1, 1],
		];
		const hand = byHand(square, [470, 400], 210, chances(9));
		const { name, out, off } = drawnClean(TOP, new Planes(), [], hand);
		expect(name).toMatch(/Square|Rectangle/);
		expect(Math.abs(out?.[1] ?? 0)).toBeGreaterThan(0.999);
		expect(off / 210).toBeLessThan(0.09);
	});
});
