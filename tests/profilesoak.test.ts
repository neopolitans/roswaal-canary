/**
 * The Profiler's soak (1.1.0-canary.214): its windows a minute at a time,
 * and when it first ran 10% slower than its first minute.
 */

import { describe, expect, it } from "vitest";
import {
	type SoakResult,
	type SoakWindow,
	soakFileName,
	soakFinding,
	soakJson,
	soakMinutes,
	soakReport,
	soakWords,
} from "../src/extensions/placeEditor/app/viewport/soak.js";

/** A window every 10 s with the GPU times given, one a window, at the level given. */
function windows(gpu: number[], level = 21, every = 10): SoakWindow[] {
	return gpu.map((g, i) => ({
		at: i * every,
		timed: { label: String(i), median: 24, p95: 26, gpuMs: g, means: { wall: 24 } },
		stages: { place: g - 2, shadows: 1 },
		level,
	}));
}

function result(ws: SoakWindow[], minutes = 5, ran = minutes * 60, timers = true): SoakResult {
	return {
		facts: {
			version: "1.1.0-canary.214",
			renderer: "WebGPU",
			gpu: "apple",
			gpuTimers: timers,
			canvas: { width: 2732, height: 1876 },
			camera: "position 0, 0, 0",
			pose: { position: [0, 0, 0], rotation: [0, 0], orbit: 60 },
			takenAt: "2026-12-03T13:00:00.000Z",
			userAgent: "test",
			quality: "Level 21",
			settings: {},
			switches: [],
		},
		minutes,
		ran,
		windows: ws,
	};
}

describe("the Profiler's soak", () => {
	it("takes each minute's windows by their median", () => {
		const r = result(windows([15, 15, 16, 15, 15, 15, 17, 17, 18, 17, 17, 17]));
		const minutes = soakMinutes(r);
		expect(minutes.map((m) => m.minute)).toEqual([0, 1]);
		expect(minutes[0].gpu).toBe(15);
		expect(minutes[1].gpu).toBe(17);
		expect(minutes[1].stages.place).toBe(15);
	});

	it("says when it first ran 10% slower than its first minute, and when Automatic dropped a level", () => {
		const steady = Array(6).fill(15);
		const r = result([
			...windows([...steady, ...steady.map((v) => v + 1), ...steady.map((v) => v + 2)]),
		]);
		const f = soakFinding(r)!;
		expect(f.by).toBe("GPU");
		expect(f.first).toBe(15);
		expect(f.last).toBe(17);
		expect(f.slowerFrom).toBe(2);
		expect(f.levelDropped).toBeNull();
		const words = soakWords(r);
		expect(words[0]).toMatch(/^GPU: 15\.0 ms in the first minute, 17\.0 ms in the last \(\+13%\)/);
		expect(words[1]).toBe("First 10% slower than the first minute in minute 3.");
		// Automatic a level lower from the second minute: said, and the time it saved not called steady.
		const dropped = result([
			...windows(steady, 21),
			...windows(steady, 20).map((w) => ({ ...w, at: w.at + 60 })),
		]);
		expect(soakFinding(dropped)?.levelDropped).toBe(1);
		expect(soakWords(dropped)).toContain("Automatic drew a lower level from minute 2.");
	});

	it("goes by the frame where the browser has no GPU timers, and says where it was stopped", () => {
		const r = result(windows([1, 1, 1]), 10, 30, false);
		expect(soakFinding(r)?.by).toBe("frame");
		expect(soakWords(r)).toContain("Stopped after 0:30 of 10:00.");
	});

	it("is saved as its own file, with a row a minute in its report", () => {
		const r = result(windows(Array(18).fill(15)));
		expect(soakFileName(r)).toBe("roswaal-soak-webgpu-2026-12-03T13-00-00.json");
		expect(JSON.parse(soakJson(r)).kind).toBe("roswaal-soak");
		const text = soakReport(r);
		expect(text.split("\n").filter((l) => /^ {2}[123] /.test(l))).toHaveLength(3);
	});
});
