/**
 * Where things are while they move (`motionPlan.ts`): at no moment does one
 * surface lie over another because of a motion.
 */

import { describe, expect, it } from "vitest";
import {
	type Box,
	between,
	CLICK,
	clash,
	clicked,
	clickedBox,
	cross,
	outside,
	roomToClick,
	type Stacked,
	settled,
	shifted,
	shutAt,
	stack,
	type Track,
} from "../src/app/motionPlan.js";

const box = (left: number, top: number, width: number, height: number): Box => ({
	left,
	top,
	right: left + width,
	bottom: top + height,
});
const TEN = Array.from({ length: 11 }, (_, i) => i / 10);
const column = (...heights: (number | null)[]): (Box | undefined)[] => {
	let top = 58;
	return heights.map((height) => {
		if (height === null) return undefined;
		const one = box(10, top, 260, height);
		top += height + 8;
		return one;
	});
};
const both = (was: (Box | undefined)[], now: (Box | undefined)[]): Stacked[] =>
	was.map((one, i) => ({ was: one, now: now[i] }));

/** The gap between each and the next, at every tenth of the way: of those that have a height then. */
const gaps = (tracks: Track[]) =>
	TEN.map((share) => {
		const at = tracks.map(({ from, to }) => between(from, to, share));
		return at.slice(1).map((one, i) => Math.round((one.top - at[i].bottom) * 1000) / 1000);
	});

describe("a column of panels", () => {
	it("keeps its gap at every moment as one is folded, and as it is opened", () => {
		const open = column(254, 290, 100);
		const folded = column(30, 290, 100);
		for (const tracks of [stack(both(open, folded), "left"), stack(both(folded, open), "left")])
			for (const at of gaps(tracks)) expect(at).toEqual([8, 8]);
	});

	it("opens a new one between the others, and shuts one that goes, with the same gap", () => {
		for (const at of [0, 1, 2]) {
			const all = column(254, 290, 100);
			const heights = [254, 290, 100].map((height, i) => (i === at ? null : height));
			const without = column(...heights);
			for (const tracks of [stack(both(without, all), "left"), stack(both(all, without), "left")]) {
				// The last has nothing below it to push: it opens from its top, and keeps under the one above.
				for (const each of gaps(tracks)) expect(each).toEqual([8, 8]);
				expect(settled(tracks, []).size).toBe(tracks.length);
			}
		}
	});

	it("comes in from its side when it is all new, and goes there when it is all gone", () => {
		const all = column(254, 290);
		const [first] = stack(both([undefined, undefined], all), "left");
		expect(first.from.right).toBeLessThan(0);
		const [gone] = stack(both(all, [undefined, undefined]), "right");
		expect(gone).toMatchObject({ is: "gone" });
		expect(gone.to.left).toBeGreaterThan(all[0]!.right);
	});
});

describe("two that move", () => {
	const track = (from: Box, to: Box, is: Track["is"] = "moved"): Track => ({ from, to, is });

	it("are known to meet on the way, though they do not where they start and end", () => {
		const right = track(box(0, 0, 40, 40), box(200, 0, 40, 40));
		const left = track(box(200, 0, 40, 40), box(0, 0, 40, 40));
		expect(clash(right, left)).toBe(true);
		// Together, they never do.
		expect(clash(right, track(box(50, 0, 40, 40), box(250, 0, 40, 40)))).toBe(false);
	});

	it("are left alone where they lie over each other at rest", () => {
		const under = track(box(0, 0, 100, 100), box(0, 0, 100, 100));
		expect(clash(track(box(0, 200, 50, 50), box(20, 20, 50, 50)), under)).toBe(false);
	});

	it("do not both move if they would meet: what goes gives way first, then what is new", () => {
		const stays = track(box(0, 0, 40, 40), box(100, 0, 40, 40));
		const goes = track(box(100, 0, 40, 40), box(100, 60, 40, 40), "gone");
		expect([...settled([stays, goes], [])]).toEqual([stays]);
		const comes = track(box(60, 0, 40, 40), box(60, 60, 40, 40), "new");
		expect([...settled([comes, stays], [])]).toEqual([stays]);
	});

	it("never go under or over what stands", () => {
		const panel = box(10, 58, 260, 500);
		const bar = box(280, 200, 52, 300);
		expect(settled([track(outside(bar, "left"), bar, "new")], [panel]).size).toBe(0);
		expect(settled([track(shutAt(bar, "left"), bar, "new")], [panel]).size).toBe(1);
		expect(settled([track(outside(bar, "left"), bar, "new")], []).size).toBe(1);
	});

	it("never lie over each other whatever is asked: a thousand changes made up", () => {
		let seed = 7;
		const any = (n: number) => {
			seed = (seed * 16807) % 2147483647;
			return seed % n;
		};
		for (let i = 0; i < 1000; i++) {
			// Six places that do not meet, and things that go from any to any other.
			const places = Array.from({ length: 6 }, (_, k) =>
				box((k % 3) * 300, Math.floor(k / 3) * 300, 60 + any(220), 60 + any(220)),
			);
			const order = places.map((_, k) => k).sort(() => any(3) - 1);
			const tracks = places.slice(0, 4).map((from, k): Track => {
				const is = (["moved", "new", "gone"] as const)[any(3)];
				const to = is === "gone" ? outside(from, "bottom") : places[order[k]];
				return { from: is === "new" ? outside(to, "top") : from, to, is };
			});
			const standing = [box(any(800), 640, 200, 40)];
			const may = [...settled(tracks, standing)];
			const rest = [
				...standing,
				...tracks.filter((one) => !may.includes(one) && one.is !== "gone").map(({ to }) => to),
			];
			for (const share of TEN) {
				const at = may.map((one) => ({ one, at: between(one.from, one.to, share) }));
				for (const [k, a] of at.entries()) {
					for (const b of at.slice(k + 1))
						if (!cross(a.one.to, b.one.to) || a.one.is === "gone" || b.one.is === "gone")
							expect(cross(a.at, b.at), `${i} at ${share}`).toBe(false);
					for (const b of rest)
						if (a.one.is === "gone" || !cross(a.one.to, b))
							expect(cross(a.at, b), `${i} at ${share}`).toBe(false);
				}
			}
		}
	});
});

describe("a tool that clicks in", () => {
	const VIEW = box(0, 0, 1280, 760);

	it("goes past its place once, at about two thirds of its time, and is home at the end", () => {
		const way = Array.from({ length: 201 }, (_, i) => clicked(0, 1.06, 1, i / 200));
		expect(way[0]).toBeCloseTo(0, 6);
		expect(way.at(-1)).toBeCloseTo(1, 6);
		const top = way.indexOf(Math.max(...way)) / 200;
		expect(top).toBeGreaterThanOrEqual(0.6);
		expect(top).toBeLessThanOrEqual(0.7);
		expect(CLICK.at).toBeCloseTo(top, 1);
		// Up all the way to there, and down all the way from there: no wobble.
		const peak = way.indexOf(Math.max(...way));
		way.slice(1, peak + 1).forEach((at, i) => {
			expect(at).toBeGreaterThanOrEqual(way[i] - 1e-9);
		});
		way.slice(peak + 1).forEach((at, i) => {
			expect(at).toBeLessThanOrEqual(way[peak + i] + 1e-9);
			expect(at).toBeGreaterThanOrEqual(1 - 1e-6);
		});
	});

	it("goes no farther than the room there is, and not at all where there is none", () => {
		const to = box(100, 100, 50, 40);
		const track = (peak: Box): Track => ({ from: box(20, 100, 50, 40), to, is: "moved", peak });
		const past = (standing: Box[], view = VIEW) =>
			(roomToClick([track(shifted(to, 8, 0))], standing, view)[0].peak?.left ?? 100) - 100;
		expect(past([])).toBe(8);
		for (const gap of [1, 3, 6]) {
			for (const by of [past([box(150 + gap, 100, 60, 40)]), past([], box(0, 0, 150 + gap, 760))]) {
				expect(by).toBeGreaterThan(gap - 1);
				expect(by).toBeLessThanOrEqual(gap + 0.75);
			}
		}
		expect(past([], box(0, 0, 150, 760))).toBe(0);
	});

	it("takes a change as one: all as far as the one with the least room", () => {
		const tos = [box(100, 100, 50, 40), box(400, 100, 50, 40), box(700, 100, 50, 40)];
		const all = roomToClick(
			tos.map(
				(to): Track => ({ from: shifted(to, -80, 0), to, is: "moved", peak: shifted(to, 10, 0) }),
			),
			[box(455, 100, 60, 40)],
			VIEW,
		);
		const past = all.map(({ peak, to }) => peak!.left - to.left);
		expect(new Set(past).size).toBe(1);
		expect(past[0]).toBeGreaterThan(4);
		expect(past[0]).toBeLessThanOrEqual(5.75);
	});

	it("clicks though two pass each other on their way, as tiles of one bar do", () => {
		const to = box(100, 100, 40, 40);
		const stays = box(160, 100, 40, 40);
		const all = roomToClick(
			[
				{ from: box(220, 100, 40, 40), to, is: "moved", peak: shifted(to, -5, 0) },
				{ from: stays, to: stays, is: "new", peak: box(158, 98, 44, 44) },
			],
			[],
			VIEW,
		);
		expect(all.map(({ peak }) => peak?.left)).toEqual([95, 158]);
	});

	it("keeps chips of a row off each other as they all grow past their size", () => {
		const row = [0, 1, 2].map((i) => box(100 + i * 146, 650, 140, 36));
		const swollen = (one: Box, by: number) => ({
			...one,
			left: one.left - by,
			right: one.right + by,
		});
		for (const by of [2, 3.5, 9, 14]) {
			const all = roomToClick(
				row.map((to): Track => ({ from: swollen(to, -5), to, is: "new", peak: swollen(to, by) })),
				[],
				VIEW,
			);
			for (let i = 0; i <= 20; i++) {
				const at = all.map((one) => clickedBox(one, i / 20));
				expect(cross(at[0], at[1]) || cross(at[1], at[2]), `${by} at ${i}`).toBe(false);
			}
		}
	});
});
