/**
 * Where things are while they move (`motionPlan.ts`): at no moment does one
 * surface lie over another because of a motion.
 */

import { describe, expect, it } from "vitest";
import {
	type Box,
	between,
	clash,
	cross,
	outside,
	type Stacked,
	settled,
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
