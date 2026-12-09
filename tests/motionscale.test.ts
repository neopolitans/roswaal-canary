/**
 * Lower resolution while moving (motionScale.ts): the place drawn at
 * MOTION_SCALE while the camera turns or zooms fast, back at the render
 * scale once it slows, with hysteresis and a hold; off unless set, on touch
 * too; and never taken while a measurement runs unless a moving row is
 * measuring it. Controller-level, in the stats overlay test's harness.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { ViewportController } from "../src/extensions/placeEditor/app/viewport/controller.js";
import {
	cameraRates,
	MOTION_ENTER_FRAMES,
	MOTION_HOLD_MS,
	MOTION_SCALE,
	MOTION_SLIDE_ENTER,
	MOTION_TURN_ENTER,
	MOTION_TURN_LEAVE,
	MotionDrop,
} from "../src/extensions/placeEditor/app/viewport/motionScale.js";
import type { MovingRow } from "../src/extensions/placeEditor/app/viewport/profile.js";
import { overlayGroups } from "../src/extensions/placeEditor/app/viewport/statsOverlay.js";
import type { RenderStats } from "../src/extensions/placeEditor/app/viewport/view.js";

/** A camera at `yaw` round the origin, `dist` out: the pose the speeds are read from. */
function pose(yaw: number, dist = 60) {
	return { eye: [Math.sin(yaw) * dist, 0, Math.cos(yaw) * dist], at: [0, 0, 0] };
}

describe("the camera's speeds", () => {
	it("reads an orbit and a look as turning, a pinch as zooming, and a pan or a fly as sliding", () => {
		// A tenth of a radian round the point looked at, in 100 ms: one radian a second.
		const orbit = cameraRates(pose(0), pose(0.1), 100);
		expect(orbit.turn).toBeCloseTo(1, 1);
		expect(orbit.zoom).toBeLessThan(0.1);
		// The eye still, the view turned.
		const look = cameraRates(
			{ eye: [0, 0, 0], at: [0, 0, -10] },
			{ eye: [0, 0, 0], at: [Math.sin(0.1) * 10, 0, -Math.cos(0.1) * 10] },
			100,
		);
		expect(look.turn).toBeCloseTo(1, 1);
		// Both moved across a stud in 100 ms: ten studs a second, no turn.
		const pan = cameraRates(
			{ eye: [0, 0, 10], at: [0, 0, 0] },
			{ eye: [1, 0, 10], at: [1, 0, 0] },
			100,
		);
		expect(pan.slide).toBeCloseTo(10, 5);
		expect(pan.turn).toBeCloseTo(0, 5);
		expect(pan.zoom).toBeCloseTo(0, 5);
		// A fly forward at the sticks' 2x (48 studs a second), the point looked
		// at 20 studs ahead: a slide under the threshold, not a zoom.
		const fly = cameraRates(
			{ eye: [0, 0, 20], at: [0, 0, 0] },
			{ eye: [0, 0, 19.2], at: [0, 0, -0.8] },
			16.67,
		);
		expect(fly.zoom).toBeCloseTo(0, 5);
		expect(fly.turn).toBeCloseTo(0, 5);
		expect(fly.slide).toBeLessThan(MOTION_SLIDE_ENTER);
		// In from 60 to 54 studs in 100 ms: about a share of one a second.
		const pinch = cameraRates(pose(0, 60), pose(0, 54), 100);
		expect(pinch.zoom).toBeCloseTo(6 / 57 / 0.1, 3);
		expect(pinch.turn).toBeCloseTo(0, 5);
	});
});

describe("MotionDrop", () => {
	/** Frames 16 ms apart turning `rate` radians a second, from `yaw` at `t`. */
	function turning(
		drop: MotionDrop,
		rate: number,
		frames: number,
		from: { t: number; yaw: number },
	) {
		const changes: boolean[] = [];
		for (let i = 0; i < frames; i++) {
			from.t += 16;
			from.yaw += (rate * 16) / 1000;
			drop.frame(from.t, pose(from.yaw));
			changes.push(drop.low);
		}
		return changes;
	}

	it("goes down after frames in a row past the enter speed, not for one leap", () => {
		const drop = new MotionDrop();
		const at = { t: 0, yaw: 0 };
		drop.frame(at.t, pose(at.yaw));
		// A pose set in one frame: a leap, then still.
		at.t += 16;
		at.yaw += 1;
		drop.frame(at.t, pose(at.yaw));
		expect(drop.low).toBe(false);
		turning(drop, 0, 3, at);
		expect(drop.low).toBe(false);
		const fast = turning(drop, MOTION_TURN_ENTER * 2, MOTION_ENTER_FRAMES, at);
		expect(fast.at(-2)).toBe(false);
		expect(fast.at(-1)).toBe(true);
	});

	it("stays down between the two speeds, and comes up only after the hold below both", () => {
		const drop = new MotionDrop();
		const at = { t: 0, yaw: 0 };
		drop.frame(at.t, pose(at.yaw));
		turning(drop, MOTION_TURN_ENTER * 2, 4, at);
		expect(drop.low).toBe(true);
		// Between leave and enter for a second: still down.
		const between = (MOTION_TURN_ENTER + MOTION_TURN_LEAVE) / 2;
		expect(turning(drop, between, 60, at).every(Boolean)).toBe(true);
		// Below leave: down until the hold has run out, then up.
		const slow = turning(drop, MOTION_TURN_LEAVE / 2, 30, at);
		const up = slow.indexOf(false);
		expect(up).toBeGreaterThan(0);
		expect((up + 1) * 16).toBeGreaterThanOrEqual(MOTION_HOLD_MS);
		expect((up + 1) * 16).toBeLessThan(MOTION_HOLD_MS + 32);
		// Between the speeds again, from up: stays up (it must pass enter to go down).
		expect(turning(drop, between, 30, at).some(Boolean)).toBe(false);
	});

	it("comes up at rest once the hold runs out, though no frame is drawn", () => {
		const drop = new MotionDrop();
		const at = { t: 0, yaw: 0 };
		drop.frame(at.t, pose(at.yaw));
		turning(drop, MOTION_TURN_ENTER * 2, 4, at);
		expect(drop.due(at.t + MOTION_HOLD_MS - 1)).toBe(false);
		expect(drop.low).toBe(true);
		expect(drop.due(at.t + MOTION_HOLD_MS)).toBe(true);
		expect(drop.low).toBe(false);
	});
});

/** The renderer, recording what it is asked: as statsoverlay.test.ts's, with upscaling built. */
function fakeView(calls: [string, unknown[]][]) {
	const stats: RenderStats = {
		draws: 10,
		instances: 20,
		triangles: 300,
		beams: 0,
		particles: 0,
		cpu: 1.5,
		gpu: { shadows: 1, scene: 2, post: 3 },
	};
	const own: Record<string, unknown> = {
		backend: "WebGPU",
		antialias: "fxaa",
		stats: () => stats,
		deviceFacts: () => ({ gpu: "test", timers: true, samples: 1 }),
		redraws: () => ({ probeFaces: 0, nearMaps: 0, sunMaps: 0 }),
		stageTimes: () => null,
		pipelinesBuilding: () => 0,
		nearRefillsBegun: () => 0,
		upscaleReady: () => true,
		setAntialias: () => true,
		finished: () => Promise.resolve(),
	};
	return new Proxy(own, {
		get(target, key) {
			if (typeof key !== "string") return undefined;
			const value = target[key];
			if (typeof value !== "function") {
				if (value !== undefined) return value;
				return (...args: unknown[]) => {
					calls.push([key, args]);
				};
			}
			return (...args: unknown[]) => {
				calls.push([key, args]);
				return (value as (...a: unknown[]) => unknown)(...args);
			};
		},
	});
}

describe("the view drawing smaller while moving", () => {
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	/** A controller drawing a 1000 x 600 point view at 2x into a fake renderer; `touch`, a coarse pointer. */
	function drawing(touch = false, motionResolution?: boolean, fake = true) {
		if (fake) vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
		vi.stubGlobal("devicePixelRatio", 2);
		vi.stubGlobal("requestAnimationFrame", () => 0);
		vi.stubGlobal("matchMedia", (q: string) => ({ matches: touch && q.includes("coarse") }));
		vi.stubGlobal("document", {
			hidden: false,
			addEventListener: () => undefined,
			removeEventListener: () => undefined,
			querySelector: () => null,
		});
		const calls: [string, unknown[]][] = [];
		const c = new ViewportController(() => undefined);
		const inside = c as unknown as {
			view: unknown;
			auto: unknown;
			options: Record<string, unknown>;
			qualitySetting: unknown;
			canvas: { width: number; height: number; clientWidth: number; clientHeight: number };
			els: { holder: { clientWidth: number; clientHeight: number } };
			cam: { yaw: number; dist: number };
			drawn: { width: number; height: number };
			fit(): void;
			drawOnce(now: number): void;
			set(patch: Record<string, unknown>): void;
			timeMoving(phase: (name: string) => void, only?: readonly string[]): Promise<MovingRow[]>;
		};
		inside.view = fakeView(calls);
		inside.auto = null;
		if (motionResolution !== undefined) inside.options = { ...inside.options, motionResolution };
		inside.canvas = { width: 0, height: 0, clientWidth: 1000, clientHeight: 600 };
		inside.els = { holder: { clientWidth: 1000, clientHeight: 600 } };
		inside.fit();
		/** Frames 16 ms apart, the camera turning `rate` radians a second. */
		const frames = (rate: number, n: number) => {
			for (let i = 0; i < n; i++) {
				vi.advanceTimersByTime(16);
				inside.cam.yaw += (rate * 16) / 1000;
				inside.drawOnce(performance.now());
			}
		};
		const resizes = () => calls.filter(([name]) => name === "resize").map(([, a]) => a);
		return { c, inside, calls, frames, resizes };
	}

	it("is off by default, on a desktop and on touch alike", () => {
		for (const touch of [false, true]) {
			const { c, inside, frames, resizes } = drawing(touch);
			const before = resizes().length;
			frames(MOTION_TURN_ENTER * 3, 20);
			expect(resizes().length).toBe(before);
			expect(inside.drawn).toEqual({ width: 2000, height: 1200 });
			expect(c.statsSnapshot()?.moving).toBe(false);
			vi.useRealTimers();
			vi.unstubAllGlobals();
		}
	});

	it("switched on, draws smaller into the same canvas while turning fast, and back up after", () => {
		const { c, inside, calls, frames, resizes } = drawing(true, true);
		// On: the canvas the upscaler's output from the start, nothing gathered.
		const up = calls.filter(([name]) => name === "setUpscale").at(-1)?.[1];
		expect(up).toEqual([{ width: 2000, height: 1200 }, "still", false]);
		const before = resizes().length;
		frames(0, 3);
		frames(MOTION_TURN_ENTER * 2, 6);
		const low = {
			width: Math.round(1000 * 2 * MOTION_SCALE),
			height: Math.round(600 * 2 * MOTION_SCALE),
		};
		expect(inside.drawn).toEqual(low);
		// Only the size drawn changed, its targets kept: the canvas as it was.
		expect(resizes().slice(before)).toEqual([[low.width, low.height, true]]);
		expect(inside.canvas.width).toBe(2000);
		expect(inside.canvas.height).toBe(1200);
		const snap = c.statsSnapshot();
		expect(snap?.moving).toBe(true);
		expect(snap?.scale).toBeCloseTo(MOTION_SCALE, 5);
		expect(snap?.resolution).toEqual([low.width, low.height]);
		// The overlay says the scale drawn, and that it is the move's.
		const lines = snap ? overlayGroups(snap, null).flatMap((g) => g.lines.map((l) => l.text)) : [];
		expect(lines.some((t) => t.startsWith("Scale 70% (moving)"))).toBe(true);
		// Slower, but past the leave speed: still smaller.
		frames((MOTION_TURN_ENTER + MOTION_TURN_LEAVE) / 2, 30);
		expect(inside.drawn).toEqual(low);
		// Stopped, no frame drawn: up again once the hold runs out.
		vi.advanceTimersByTime(MOTION_HOLD_MS * 2 + 32);
		expect(inside.drawn).toEqual({ width: 2000, height: 1200 });
		expect(resizes().slice(before)).toEqual([
			[low.width, low.height, true],
			[2000, 1200, true],
		]);
		expect(c.statsSnapshot()?.moving).toBe(false);
		expect(c.statsSnapshot()?.scale).toBeCloseTo(1, 5);
	});

	it("is switched on and off from the options, off giving the kept size back", () => {
		const { c, inside, calls, frames } = drawing(false, true);
		frames(0, 2);
		frames(MOTION_TURN_ENTER * 2, 4);
		expect(c.statsSnapshot()?.moving).toBe(true);
		const options = {
			...inside.options,
			quality: inside.qualitySetting,
			motionResolution: false,
		} as Parameters<ViewportController["setOptions"]>[0];
		c.setOptions(options);
		expect(c.statsSnapshot()?.moving).toBe(false);
		expect(inside.drawn).toEqual({ width: 2000, height: 1200 });
		expect(calls.some(([name]) => name === "dropKept")).toBe(true);
		frames(MOTION_TURN_ENTER * 3, 10);
		expect(inside.drawn).toEqual({ width: 2000, height: 1200 });
	});

	it("leaves its smaller frames out of what Dynamic measures", async () => {
		const counts: number[] = [];
		for (const on of [false, true]) {
			const { inside } = drawing(false, on, false);
			inside.options = { ...inside.options, renderScale: "dynamic" };
			let measured = 0;
			const own = inside as unknown as {
				dynamicFrame(): void;
				busyFrames(
					n: number,
					before: () => void,
					after: undefined,
					budget: number,
					adapt: boolean,
				): Promise<number[]>;
			};
			own.dynamicFrame = () => {
				measured++;
			};
			// Turning fast, a frame after another as a benchmark's moving rows draw them.
			await own.busyFrames(
				20,
				() => {
					inside.cam.yaw += 0.05;
				},
				undefined,
				Number.POSITIVE_INFINITY,
				true,
			);
			counts.push(measured);
			vi.unstubAllGlobals();
		}
		// Off, every frame after the first; on, only those before it went down.
		expect(counts[0]).toBe(19);
		expect(counts[1]).toBeLessThanOrEqual(MOTION_ENTER_FRAMES);
	});

	it("is not taken while a measurement runs", () => {
		const { c, inside, frames, resizes } = drawing(true, true);
		inside.set({ profiling: { phase: "As set", done: 0, of: 1 } });
		const before = resizes().length;
		frames(0, 2);
		frames(MOTION_TURN_ENTER * 3, 20);
		expect(resizes().length).toBe(before);
		expect(c.statsSnapshot()?.moving).toBe(false);
		// Begun moving before it started: back up at its first frame.
		inside.set({ profiling: null });
		frames(MOTION_TURN_ENTER * 3, 6);
		expect(c.statsSnapshot()?.moving).toBe(true);
		inside.set({ profiling: { phase: "As set", done: 0, of: 1 } });
		frames(MOTION_TURN_ENTER * 3, 1);
		expect(c.statsSnapshot()?.moving).toBe(false);
		expect(inside.drawn).toEqual({ width: 2000, height: 1200 });
	});

	it("is taken by a profile's moving rows while on, which say how much", async () => {
		for (const on of [true, false]) {
			const { inside } = drawing(true, on, false);
			inside.set({ profiling: { phase: "Orbit drag", done: 0, of: 1 } });
			const [row] = await inside.timeMoving(() => undefined, ["Orbit drag"]);
			if (on) {
				// The profile's orbit, 720 points a second, is past the enter speed from its third frame.
				expect(row.lowered?.scale).toBe(MOTION_SCALE);
				expect(row.lowered?.share).toBeGreaterThan(0.5);
			} else expect(row.lowered).toBeUndefined();
			// Each row ends at the render scale.
			expect(inside.drawn).toEqual({ width: 2000, height: 1200 });
			vi.unstubAllGlobals();
		}
	}, 10_000);

	// canary.314's profiles set the scale back after the resolution rows but
	// not the size: without view rebuilds, the moving rows drew a quarter of
	// the pixels with the setting off, and the render scale's with it on.
	it("times a profile's moving rows at the render scale after its resolution rows, on or off", async () => {
		const full = { width: 2000, height: 1200 };
		const low = { width: Math.round(2000 * MOTION_SCALE), height: Math.round(1200 * MOTION_SCALE) };
		for (const on of [false, true]) {
			const { inside, calls } = drawing(true, on, false);
			const own = inside as unknown as {
				timeWaited(label: string): Promise<{ label: string; median: number; p95: number }>;
				timeResolutions(phase: (name: string) => void): Promise<{ label: string }[]>;
			};
			own.timeWaited = async (label) => ({ label, median: 1, p95: 1 });
			inside.set({ profiling: { phase: "Resolution", done: 0, of: 1 } });
			const rows = await own.timeResolutions(() => undefined);
			expect(rows.map((r) => r.label)).toEqual([
				"100% (2000×1200)",
				"50% (1414×849)",
				"25% (1000×600)",
			]);
			// Back at the render scale's size, canvas and all.
			expect(inside.drawn).toEqual(full);
			expect([inside.canvas.width, inside.canvas.height]).toEqual([2000, 1200]);
			// Every moving row's frames at that size, or a fast move's drop from it.
			const from = calls.length;
			await inside.timeMoving(() => undefined, ["Orbit drag", "Pan drag", "Move stick"]);
			let size = { ...full };
			const drawnAt: string[] = [];
			for (const [name, args] of calls.slice(from)) {
				if (name === "resize") size = { width: args[0] as number, height: args[1] as number };
				if (name === "draw") drawnAt.push(`${size.width}x${size.height}`);
			}
			expect(drawnAt.length).toBeGreaterThan(0);
			const sizes = new Set(drawnAt);
			if (on) {
				expect(sizes).toEqual(
					new Set([`${full.width}x${full.height}`, `${low.width}x${low.height}`]),
				);
			} else expect(sizes).toEqual(new Set([`${full.width}x${full.height}`]));
			vi.unstubAllGlobals();
		}
	}, 20_000);
});
