/**
 * The Profiler's A/B (1.1.0-canary.213): what B changes from A, and a
 * difference called only where every round says the same way, by more than
 * the timers' grain.
 */

import { describe, expect, it } from "vitest";
import {
	AB_FLOOR_MS,
	type AbResult,
	type AbSnapshot,
	type AbTurn,
	abChanges,
	abFileName,
	abHalfFrames,
	abJson,
	abMeasures,
	abReport,
	abWords,
} from "../src/extensions/placeEditor/app/viewport/ab.js";
import { readProfileFile } from "../src/extensions/placeEditor/app/viewport/profile.js";
import { STUDIO_FEATURES } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";

const snap = (over: Partial<AbSnapshot> = {}): AbSnapshot => ({
	render: { mode: "lit", features: { ...STUDIO_FEATURES } },
	options: { quality: 21, lightGrid: 4 },
	quality: "Level 21",
	...over,
});

/** Turns in the order an A/B measures them: A B, B A, A B... with the GPU times given. */
function turns(a: number[], b: number[], place?: [number[], number[]]): AbTurn[] {
	const out: AbTurn[] = [];
	for (let r = 0; r < a.length; r++) {
		const ta: AbTurn = {
			side: "A",
			timed: { label: "A", median: 20, p95: 22, gpuMs: a[r], means: { wall: 20 } },
			stages: place ? { place: place[0][r] } : {},
		};
		const tb: AbTurn = {
			side: "B",
			timed: { label: "B", median: 20, p95: 22, gpuMs: b[r], means: { wall: 20 } },
			stages: place ? { place: place[1][r] } : {},
		};
		out.push(...(r % 2 === 0 ? [ta, tb] : [tb, ta]));
	}
	return out;
}

function result(t: AbTurn[], timers = true): AbResult {
	return {
		facts: {
			version: "1.1.0-canary.213",
			renderer: "WebGPU",
			gpu: "apple",
			gpuTimers: timers,
			canvas: { width: 2732, height: 1876 },
			camera: "position 0, 0, 0",
			pose: { position: [0, 0, 0], rotation: [0, 0], orbit: 60 },
			markedAt: "2026-12-03T12:00:00.000Z",
			takenAt: "2026-12-03T12:01:02.000Z",
			userAgent: "test",
		},
		changes: ["Light object grid: 4 → Off"],
		a: { quality: "Level 21", settings: {}, switches: [] },
		b: { quality: "Level 21", settings: {}, switches: [] },
		rounds: t.length / 2,
		frames: 30,
		turns: t,
	};
}

describe("the Profiler's A/B", () => {
	it("names what B changes: Settings' first, then the switches", () => {
		expect(abChanges(snap(), snap())).toEqual([]);
		const b = snap({
			options: { quality: 21, lightGrid: "off" },
			render: { mode: "lit", features: { ...STUDIO_FEATURES, sunShadows: false } },
		});
		expect(abChanges(snap(), b)).toEqual(["Light object grid: 4 → off", "Sun shadows: on → off"]);
		// The level Automatic chose, where the setting is Automatic on both sides.
		const auto = { quality: "auto" };
		expect(
			abChanges(
				snap({ options: auto, quality: "Automatic, Level 18" }),
				snap({ options: auto, quality: "Automatic, Level 16" }),
			),
		).toEqual(["Level drawn: Automatic, Level 18 → Automatic, Level 16"]);
	});

	it("calls a difference every round agrees on, by its median", () => {
		const r = result(
			turns(
				[15.9, 16.0, 15.8, 16.1],
				[14.9, 15.1, 14.7, 15.0],
				[
					[13, 13.1, 12.9, 13.2],
					[12, 12.2, 11.9, 12.1],
				],
			),
		);
		const measures = abMeasures(r);
		const gpu = measures[0];
		const place = measures.find((m) => m.label === "Parts and images")!;
		expect(gpu.label).toBe("GPU");
		expect(gpu.verdict).toBe("B saves");
		expect(gpu.diff).toBeCloseTo(-1.05, 5);
		expect(gpu.low).toBeCloseTo(-1.1, 5);
		expect(gpu.high).toBeCloseTo(-0.9, 5);
		expect(place.label).toBe("Parts and images");
		expect(place.verdict).toBe("B saves");
		expect(abWords(gpu, r.rounds)).toMatch(
			/^B saves 1\.0[45] ms \(0\.90 ms to 1\.10 ms over 4 rounds\)$/,
		);
	});

	it("calls nothing where the rounds disagree, or the difference is under the timers' grain", () => {
		const mixed = abMeasures(result(turns([15, 15, 15, 15], [14, 16, 14.5, 15.5])))[0];
		expect(mixed.verdict).toBe("no clear difference");
		const tiny = abMeasures(
			result(
				turns(
					[15, 15, 15, 15],
					[15 - AB_FLOOR_MS / 2, 15 - AB_FLOOR_MS / 3, 15 - AB_FLOOR_MS / 2, 15 - AB_FLOOR_MS / 4],
				),
			),
		)[0];
		expect(tiny.verdict).toBe("no clear difference");
		const costs = abMeasures(result(turns([10, 10, 10, 10], [11, 11.2, 10.8, 11])))[0];
		expect(costs.verdict).toBe("B costs");
	});

	it("leaves the GPU out where the browser has no timers", () => {
		const labels = abMeasures(result(turns([1, 1], [2, 2]), false)).map((m) => m.label);
		expect(labels).not.toContain("GPU");
		expect(labels).toContain("Frame");
	});

	it("is saved as its own file, which the profile reader names", () => {
		const r = result(turns([15, 15], [14, 14]));
		expect(abFileName(r)).toBe("roswaal-ab-webgpu-2026-12-03T12-01-02.json");
		const read = readProfileFile(abJson(r));
		expect("error" in read && read.error).toMatch(/A\/B/);
		const text = abReport(r);
		expect(text).toContain("Light object grid: 4 → Off");
		expect(text).toContain("GPU");
		expect(text).not.toContain("half size");
	});

	it("says how many frames each side drew particles at half size, where either did", () => {
		const t = turns([15, 15], [14, 14]).map((turn) => ({
			...turn,
			timed: {
				...turn.timed,
				particlesHalf: { half: turn.side === "B" ? 30 : 0, frames: 30 },
			},
		}));
		const r = result(t);
		expect(abHalfFrames(r)).toBe("Particles at half size: A 0 of 60 frames · B 60 of 60 frames");
		expect(abReport(r)).toContain("Particles at half size: A 0 of 60 frames · B 60 of 60 frames");
		expect(abHalfFrames(result(turns([15, 15], [14, 14])))).toBeNull();
	});
});
