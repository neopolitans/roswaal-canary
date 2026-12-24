/**
 * Frame pacing: a cap that keeps its average on a display whose refreshes
 * do not divide it, and Steady, which halves while frames miss refreshes and
 * comes back once they fit.
 */

import { describe, expect, it } from "vitest";

import {
	FrameCap,
	GpuQueue,
	MOST_QUEUED,
	PAINT_REST_RATE,
	paintRests,
	SteadyVsync,
} from "../src/extensions/placeEditor/app/viewport/pacing.js";

const HZ60 = 1000 / 60;

/** The refreshes a cap draws at, over `seconds`, on a display of `hz`. */
function drawnAt(rate: number, hz: number, seconds = 1): number[] {
	const cap = new FrameCap();
	const out: number[] = [];
	for (let i = 0; i < seconds * hz; i++) {
		const t = (i * 1000) / hz;
		if (cap.allows(t, rate)) out.push(t);
	}
	return out;
}

describe("a frame-rate cap", () => {
	/** A display a hair fast: an uneven frame every few seconds before (pacing review item 7). */
	it("keeps every gap even on a display a hair faster than its rate's steps", () => {
		const gaps = (rate: number, hz: number) => {
			const drawn = drawnAt(rate, hz, 20).map((t) => Math.round((t * hz) / 1000));
			return new Set(drawn.slice(1).map((n, i) => n - drawn[i]));
		};
		expect([...gaps(30, 60.05)]).toEqual([2]);
		expect([...gaps(60, 120.05)]).toEqual([2]);
		expect([...gaps(60, 60.2)]).toEqual([1]);
	});

	it("draws 24 a second on a 60 Hz display, two refreshes and three in turn", () => {
		const drawn = drawnAt(24, 60, 5);
		expect(drawn.length).toBeGreaterThanOrEqual(119);
		expect(drawn.length).toBeLessThanOrEqual(121);
		const gaps = new Set(drawn.slice(1).map((t, i) => Math.round((t - drawn[i]) / HZ60)));
		expect([...gaps].sort()).toEqual([2, 3]);
	});

	it("draws 30 and 60 at every second and every refresh, evenly", () => {
		expect(drawnAt(30, 60).length).toBe(30);
		expect(drawnAt(60, 60).length).toBe(60);
		expect(drawnAt(24, 120).length).toBe(24);
		expect(drawnAt(60, 144, 2).length).toBeGreaterThanOrEqual(119);
	});

	it("starts again from now after the view was still", () => {
		const cap = new FrameCap();
		expect(cap.allows(0, 30)).toBe(true);
		expect(cap.allows(16, 30)).toBe(false);
		expect(cap.allows(5000, 30)).toBe(true);
		expect(cap.allows(5016, 30)).toBe(false);
		expect(cap.allows(5033, 30)).toBe(true);
	});
});

describe("Steady", () => {
	/** Frames drawn with these gaps, from a running clock. */
	function run(steady: SteadyVsync, gaps: number[], start: number, workTimed = true): number {
		let t = start;
		for (const g of gaps) {
			t += g;
			if (steady.allows(t)) steady.drawn(t, workTimed);
		}
		return t;
	}

	it("keeps full rate while frames fit the refresh", () => {
		const steady = new SteadyVsync();
		run(steady, Array(200).fill(HZ60), 0);
		expect(steady.halved).toBe(false);
		expect(steady.refresh()).toBeCloseTo(HZ60, 3);
	});

	it("halves when a quarter of frames miss a refresh, and then draws every other one", () => {
		const steady = new SteadyVsync();
		let t = run(steady, Array(60).fill(HZ60), 0);
		// 40-ish Hz: one refresh, then two, in turn.
		t = run(
			steady,
			Array.from({ length: 30 }, (_, i) => (i % 2 ? HZ60 * 2 : HZ60)),
			t,
		);
		expect(steady.halved).toBe(true);
		let drawn = 0;
		for (let k = 0; k < 60; k++) {
			t += HZ60;
			if (steady.allows(t)) drawn++;
		}
		expect(drawn).toBe(30);
	});

	it("comes back to full rate once the GPU's frames fit with room", () => {
		const steady = new SteadyVsync();
		let t = run(steady, Array(60).fill(HZ60), 0);
		t = run(steady, Array(30).fill(HZ60 * 2), t);
		expect(steady.halved).toBe(true);
		for (let i = 0; i < 60; i++) steady.worked(15);
		expect(steady.halved).toBe(true);
		for (let i = 0; i < 60; i++) steady.worked(9);
		expect(steady.halved).toBe(false);
	});

	it("without the GPU's times, tries full rate again after a wait that doubles when it fails", () => {
		const steady = new SteadyVsync();
		let t = run(steady, Array(60).fill(HZ60), 0, false);
		// Eight frames that miss halve it.
		t = run(steady, Array(8).fill(HZ60 * 2), t, false);
		expect(steady.halved).toBe(true);
		const halvedAt = t;
		/** When it went back to full rate, frame by frame, if it did. */
		const fullAt = (frames: number): number | null => {
			for (let i = 0; i < frames; i++) {
				t += HZ60 * 2;
				if (steady.allows(t)) steady.drawn(t, false);
				if (!steady.halved) return t;
			}
			return null;
		};
		// Back to full rate once five seconds have passed, not before.
		const first = fullAt(300);
		expect(first).not.toBeNull();
		expect((first ?? 0) - halvedAt).toBeGreaterThan(4500);
		expect((first ?? 0) - halvedAt).toBeLessThan(6000);
		// Frames still miss: halved again at once, and the next try waits about ten seconds.
		t = run(steady, Array(8).fill(HZ60 * 2), t, false);
		expect(steady.halved).toBe(true);
		const again = t;
		const second = fullAt(600);
		expect((second ?? 0) - again).toBeGreaterThan(9000);
	});
});

describe("Steady's steps", () => {
	/** The display offering every refresh for `n` of them, a frame drawn at each it allows. */
	function refreshes(steady: SteadyVsync, n: number, start: number, workTimed = true): number {
		let t = start;
		for (let i = 0; i < n; i++) {
			t += HZ60;
			steady.offered(t);
			if (steady.allows(t)) steady.drawn(t, workTimed);
		}
		return t;
	}

	it("draws every second refresh once the GPU's frames do not fit one, though few miss a turn", () => {
		const steady = new SteadyVsync();
		const t = refreshes(steady, 60, 0);
		// 19.6 ms of work against 16.7 ms refreshes: one frame in six misses, too few to count.
		for (let i = 0; i < 60; i++) steady.worked(19.6, t);
		expect(steady.divisor).toBe(2);
		expect(steady.halved).toBe(true);
	});

	it("goes to every third refresh where a frame does not fit two, and back a step at a time", () => {
		const steady = new SteadyVsync();
		let t = refreshes(steady, 60, 0);
		for (let i = 0; i < 60; i++) steady.worked(20, t);
		expect(steady.divisor).toBe(2);
		for (let i = 0; i < 60; i++) steady.worked(36, t);
		expect(steady.divisor).toBe(3);
		// Every third refresh drawn.
		let drawn = 0;
		for (let k = 0; k < 90; k++) {
			t += HZ60;
			steady.offered(t);
			if (steady.allows(t)) drawn++;
		}
		expect(drawn).toBe(30);
		// Never slower than every third.
		for (let i = 0; i < 60; i++) steady.worked(80, t);
		expect(steady.divisor).toBe(3);
		// Fits two refreshes with room: one step faster, not straight to full.
		for (let i = 0; i < 60; i++) steady.worked(20, t);
		expect(steady.divisor).toBe(2);
		for (let i = 0; i < 60; i++) steady.worked(9, t);
		expect(steady.divisor).toBe(1);
	});

	it("measures the refresh from the frames the display offers, not those drawn", () => {
		const steady = new SteadyVsync();
		let t = 0;
		// Every refresh offered, a frame drawn at every second one.
		for (let i = 0; i < 120; i++) {
			t += HZ60;
			steady.offered(t);
			if (i % 2) steady.drawn(t, true);
		}
		expect(steady.refresh()).toBeCloseTo(HZ60, 3);
	});
});

describe("the GPU's queue", () => {
	const view = {};
	const later = () => {
		let done!: () => void;
		const p = new Promise<void>((r) => {
			done = r;
		});
		return { p, done };
	};

	it("lets a refresh go only while two frames are still with the GPU", async () => {
		expect(MOST_QUEUED).toBe(2);
		const q = new GpuQueue();
		const a = later();
		const b = later();
		expect(q.behind(view, 0)).toBe(false);
		q.sent(view, 0, a.p);
		expect(q.behind(view, 16)).toBe(false);
		q.sent(view, 16, b.p);
		expect(q.behind(view, 33)).toBe(true);
		a.done();
		await a.p;
		await Promise.resolve();
		expect(q.waiting(view)).toBe(1);
		expect(q.behind(view, 50)).toBe(false);
	});

	it("is not held up for long by a frame that never finishes, nor by another view's", () => {
		const q = new GpuQueue();
		const never = new Promise<void>(() => {});
		q.sent(view, 0, never);
		q.sent(view, 16, never);
		expect(q.behind(view, 100)).toBe(true);
		expect(q.behind(view, 16 + 300)).toBe(false);
		expect(q.behind({}, 20)).toBe(false);
		q.sent({}, 20, never);
		expect(q.waiting(view)).toBe(0);
	});

	it("counts a frame the GPU failed as done", async () => {
		const q = new GpuQueue();
		const failed = Promise.reject(new Error("lost"));
		q.sent(view, 0, failed);
		await failed.catch(() => {});
		await Promise.resolve();
		expect(q.waiting(view)).toBe(0);
	});
});

describe("a painted view at rest", () => {
	it("is drawn about twelve times a second, on any display", () => {
		for (const hz of [60, 90, 120]) {
			let [last, frames] = [0, 0];
			for (let i = 1; i <= hz; i++) {
				const now = (i * 1000) / hz;
				if (paintRests(now, last)) continue;
				last = now;
				frames++;
			}
			expect(frames, `${hz} Hz`).toBeGreaterThanOrEqual(PAINT_REST_RATE - 1);
			expect(frames, `${hz} Hz`).toBeLessThanOrEqual(PAINT_REST_RATE + 1);
		}
	});

	it("does not wait after a pause, nor for a clock that went back", () => {
		expect(paintRests(5000, 0)).toBe(false);
		expect(paintRests(0, Number.NEGATIVE_INFINITY)).toBe(false);
		expect(paintRests(1000, 2000)).toBe(false);
	});
});
