/** What the panels leave free of a view, and where a bar or a card stands in it (`src/app/room.ts`). */

import { describe, expect, it, vi } from "vitest";
import {
	across,
	type Box,
	GAP,
	middleOf,
	onRoomChanged,
	roomChanged,
	type Standing,
	type Stood,
	stand,
} from "../src/app/room.js";

/** The author's window, and the panels as they were in it. */
const VIEW = { w: 1914, h: 955 };
const FOLDED: Box[] = [
	{ x: 11, y: 64, w: 272, h: 32 },
	{ x: 11, y: 106, w: 272, h: 32 },
];
const OPEN: Box[] = [
	{ x: 11, y: 64, w: 272, h: 500 },
	{ x: 11, y: 574, w: 272, h: 370 },
];
const SHORT: Box[] = [{ x: 1607, y: 64, w: 303, h: 357 }];

const bar = (over: Partial<Standing> = {}): Standing => {
	const how = { side: "left" as const, w: 48, h: 450, from: 114, to: 879, ...over };
	return { wish: (how.from + how.to - how.h) / 2, ...how };
};
const boxOf = ({ side, w }: Standing, { off, y, h }: Stood): Box => ({
	x: side === "left" ? off : VIEW.w - off - w,
	y,
	w,
	h,
});
const meet = (a: Box, b: Box): boolean =>
	a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("a bar at the side", () => {
	it("stands at the edge itself under panels folded to their titles, in the middle of its height", () => {
		const how = bar();
		expect(stand(VIEW, FOLDED, how)).toEqual({ off: GAP, y: how.wish, h: 450 });
	});

	it("stands beside panels that are open all the way down", () => {
		expect(stand(VIEW, OPEN, bar())).toEqual({ off: 11 + 272 + GAP, y: bar().wish, h: 450 });
	});

	it("goes down as far as it must, under one that ends above it", () => {
		const how = bar({ side: "right", w: 52, h: 187 });
		expect(how.wish).toBeLessThan(64 + 357 + GAP);
		expect(stand(VIEW, SHORT, how)).toEqual({ off: GAP, y: 64 + 357 + GAP, h: 187 });
		// Too tall for what is under it, it stands beside it.
		expect(stand(VIEW, SHORT, bar({ side: "right", h: 460 })).off).toBe(4 + 303 + GAP);
	});

	it("goes round a window laid over its place, and back once that is gone", () => {
		const how = bar({ h: 200 });
		const low = { x: 0, y: 500, w: 300, h: 300 };
		const there = stand(VIEW, [low], how);
		expect(there).toEqual({ off: GAP, y: 500 - GAP - 200, h: 200 });
		expect(stand(VIEW, [], how, there).y).toBe(how.wish);
	});

	it("stays where it was for a few pixels, and never where something is", () => {
		const how = bar();
		const was = stand(VIEW, FOLDED, how);
		// A tile more, or one less.
		for (const h of [410, 490]) expect(stand(VIEW, FOLDED, bar({ h }), was).y).toBe(was.y);
		expect(stand(VIEW, FOLDED, bar({ h: 300 }), was).y).toBe(bar({ h: 300 }).wish);
		const beside = stand(VIEW, OPEN, how);
		const wider = OPEN.map((one) => ({ ...one, w: one.w + 3 }));
		expect(stand(VIEW, wider, how, beside).off).toBe(beside.off + 3);
		expect(stand(VIEW, OPEN, how, { ...beside, off: beside.off + 3 }).off).toBe(beside.off + 3);
		// To the edge itself as soon as that is free, however little it was off it before.
		expect(stand(VIEW, [], how, beside).off).toBe(GAP);
	});

	it("is as long as there is room for where there is not enough anywhere", () => {
		const all = [{ x: 0, y: 0, w: 1914, h: 600 }];
		expect(stand(VIEW, all, bar())).toEqual({ off: GAP, y: 610, h: 269 });
	});

	it("covers nothing, whatever there is and wherever it was", () => {
		let seed = 7;
		const next = (most: number) => {
			seed = (seed * 48271) % 2147483647;
			return seed % most;
		};
		let was: Record<string, Stood> = {};
		for (let i = 0; i < 400; i++) {
			if (i % 40 === 0) was = {};
			const covers = Array.from({ length: next(5) }, () => ({
				x: next(1700),
				y: 64 + next(700),
				w: 60 + next(400),
				h: 32 + next(500),
			}));
			for (const side of ["left", "right"] as const) {
				const how = bar({ side, h: 120 + next(380) });
				const to = stand(VIEW, covers, how, was[side]);
				was[side] = to;
				const box = boxOf(how, to);
				for (const one of covers) expect(meet(box, one)).toBe(false);
				if (to.h > 0) {
					expect(to.y).toBeGreaterThanOrEqual(how.from);
					expect(to.y + to.h).toBeLessThanOrEqual(how.to);
				}
			}
		}
	});
});

describe("the room across the view", () => {
	it("is all of it at the foot, where the panels end above that", () => {
		expect(across(1914, [...FOLDED, ...SHORT], 850, 955)).toEqual([[GAP, 1904]]);
	});

	it("is what is between two that go down to it", () => {
		expect(across(1914, [...OPEN, { ...SHORT[0], h: 880 }], 850, 955)).toEqual([[293, 1597]]);
	});

	it("goes to one side of a window in the middle, the wider one", () => {
		const gaps = across(1914, [{ x: 700, y: 700, w: 500, h: 200 }], 850, 955);
		expect(gaps).toEqual([
			[GAP, 690],
			[1210, 1904],
		]);
		expect(middleOf(gaps, 1914, 360)).toEqual([1210, 1904]);
		// That round the middle, as long as it is wide enough for it.
		const aside: [number, number][] = [
			[10, 1000],
			[1010, 1900],
		];
		expect(middleOf(aside, 1914, 360)).toEqual([10, 1000]);
		expect(middleOf([], 1914, 360)).toBeNull();
	});
});

describe("a change of the room", () => {
	it("is told to each who asked, until they do no more", () => {
		const run = vi.fn();
		const stop = onRoomChanged(run);
		roomChanged();
		stop();
		roomChanged();
		expect(run).toHaveBeenCalledTimes(1);
	});
});

describe("a hand on something", () => {
	it("holds all still until it is let go of, and is asked again then; but not one that drags a panel's edge", async () => {
		vi.useFakeTimers();
		vi.resetModules();
		class Thing {
			constructor(private readonly edge: boolean) {}
			closest = (which: string) => (this.edge && which === ".splitter" ? this : null);
		}
		const heard = new Map<string, (e: unknown) => void>();
		const listen = (type: string, run: (e: unknown) => void) => void heard.set(type, run);
		vi.stubGlobal("Element", Thing);
		vi.stubGlobal("window", { addEventListener: listen });
		vi.stubGlobal("addEventListener", listen);
		const room = await import("../src/app/room.js");
		const run = vi.fn();
		room.onRoomChanged(run);
		expect(room.underHand()).toBe(false);
		heard.get("pointerdown")?.({ pointerId: 1, target: new Thing(false) });
		expect(room.underHand()).toBe(true);
		heard.get("pointerup")?.({ pointerId: 1 });
		expect(room.underHand()).toBe(false);
		// Once what the press does has been done.
		expect(run).not.toHaveBeenCalled();
		vi.runAllTimers();
		expect(run).toHaveBeenCalledTimes(1);
		heard.get("pointerdown")?.({ pointerId: 1, target: new Thing(true) });
		expect(room.underHand()).toBe(false);
		vi.unstubAllGlobals();
		vi.useRealTimers();
	});
});
