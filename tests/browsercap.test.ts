/**
 * The browser's 30 Hz cap (Safari's Low Power Mode): told from a slow scene,
 * a 30 Hz display and a hidden page; Automatic reading the frames' cost
 * rather than the cap's pace; a benchmark run made under it marked; and the
 * hint under the frame graph and in the stats overlay.
 */

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { BrowserCapHint } from "../src/extensions/placeEditor/app/BrowserCapHint.jsx";
import {
	type BenchmarkResult,
	BROWSER_CAP_RUN,
	benchmarkReport,
} from "../src/extensions/placeEditor/app/benchmark/result.js";
import {
	BROWSER_CAP_HINT,
	BrowserCapWatch,
	CAP_MS,
	cappedGaps,
	paceOf,
} from "../src/extensions/placeEditor/app/viewport/browserCap.js";
import { AutoQuality, autoTime } from "../src/extensions/placeEditor/app/viewport/quality.js";
import {
	eventsBetween,
	NO_WORK,
	overlayGroups,
	type StatsSnapshot,
} from "../src/extensions/placeEditor/app/viewport/statsOverlay.js";

const HZ60 = 1000 / 60;
const HZ120 = 1000 / 120;

/**
 * `seconds` of display frames every `gap` ms from `from`, each drawn at a
 * cost of `work` ms (null: drawn, its cost not known, as WebGL2's; "idle":
 * nothing drawn). `round`: Safari's whole-millisecond clock. Returns the end.
 */
function run(
	watch: BrowserCapWatch,
	from: number,
	seconds: number,
	gap: number,
	work: number | null | "idle",
	round = false,
): number {
	let t = from;
	const end = from + seconds * 1000;
	for (let i = 0; t < end; i++) {
		t = from + i * gap;
		const at = round ? Math.round(t) : t;
		watch.offered(at, work === "idle");
		if (typeof work === "number") watch.worked(at, work);
	}
	return t;
}

describe("the 30 Hz cap", () => {
	it("is the browser's where frames sit at 30 Hz, cheap, on a display seen faster", () => {
		const watch = new BrowserCapWatch();
		// Low Power Mode off: the MacBook's 120 Hz.
		let t = run(watch, 0, 3, HZ120, 4);
		expect(watch.held).toBe(false);
		expect(watch.fastest).toBeCloseTo(HZ120, 1);
		// Turned on: every 33.3 ms, 6 ms of work a frame, Safari's whole milliseconds.
		t = run(watch, t + 500, 3, CAP_MS, 6, true);
		expect(watch.held).toBe(true);
		expect(watch.capped).toBe(true);
		// Off again: back to the display's rate, and the cap gone.
		run(watch, t + 16, 3, HZ120, 4);
		expect(watch.held).toBe(false);
		expect(watch.capped).toBe(false);
	});

	it("takes the display's pace from an earlier visit", () => {
		const watch = new BrowserCapWatch(HZ60);
		run(watch, 0, 3, CAP_MS, 5);
		expect(watch.capped).toBe(true);
	});

	it("waits for two seconds of frames before it says anything", () => {
		const watch = new BrowserCapWatch(HZ60);
		run(watch, 0, 1, CAP_MS, 5);
		expect(watch.held).toBe(false);
	});

	it("is not a slow scene's 30 Hz: frames costing near 33 ms", () => {
		const watch = new BrowserCapWatch(HZ60);
		// WebGPU frames whose GPU takes 30 ms: the display shows every second refresh.
		run(watch, 0, 4, CAP_MS, 30);
		expect(watch.held).toBe(false);
		expect(watch.capped).toBe(false);
	});

	it("goes when frames held at 30 Hz grow slow", () => {
		const watch = new BrowserCapWatch(HZ60);
		const t = run(watch, 0, 3, CAP_MS, 5);
		expect(watch.capped).toBe(true);
		run(watch, t + CAP_MS, 3, CAP_MS, 31);
		expect(watch.held).toBe(false);
	});

	it("holds a 30 Hz display's frames, but never calls them the browser's", () => {
		const watch = new BrowserCapWatch();
		run(watch, 0, 4, CAP_MS, 5);
		// Automatic reads the frames' cost: the gaps are the display's.
		expect(watch.held).toBe(true);
		// No hint: nothing has shown this display faster than 30 Hz.
		expect(watch.capped).toBe(false);
		expect(watch.fastest).toBeNull();
	});

	it("is nothing at 60 or 120 Hz", () => {
		for (const gap of [HZ60, HZ120]) {
			const watch = new BrowserCapWatch(HZ60);
			run(watch, 0, 4, gap, 6);
			expect(watch.held).toBe(false);
			expect(watch.fastest).toBeCloseTo(Math.min(gap, HZ60), 1);
		}
	});

	it("is nothing at 60 Hz with frames drawn at 30 (Steady ÷2, a 30 cap): the calls are every refresh", () => {
		const watch = new BrowserCapWatch(HZ60);
		// Every call offered is seen; every second one draws.
		for (let i = 0; i < 240; i++) {
			const t = i * HZ60;
			watch.offered(t);
			if (i % 2 === 0) watch.worked(t, 20);
		}
		expect(watch.held).toBe(false);
	});

	it("is nothing for a hidden page, and starts again once it is shown", () => {
		const watch = new BrowserCapWatch(HZ60);
		let t = run(watch, 0, 3, CAP_MS, 5);
		expect(watch.capped).toBe(true);
		watch.reset();
		expect(watch.capped).toBe(false);
		// A background page's calls once a second say nothing.
		t = run(watch, t + 1000, 5, 1000, 0);
		expect(watch.held).toBe(false);
		// Shown again at the display's rate.
		run(watch, t + 1000, 3, HZ60, 5);
		expect(watch.held).toBe(false);
	});

	it("needs the GPU's part in the cost: WebGL2's frames alone never hold", () => {
		const watch = new BrowserCapWatch(HZ60);
		// Drawn at 30 Hz, nothing saying what the GPU took: a slow GPU or the cap.
		const t = run(watch, 0, 4, CAP_MS, null);
		expect(watch.held).toBe(false);
		// A look with nothing drawn, at 30 Hz still: the browser's.
		const u = run(watch, t + 500, 2.2, CAP_MS, "idle");
		expect(watch.capped).toBe(true);
		// Drawing again at 30 Hz keeps it, the pace unchanged.
		run(watch, u + CAP_MS, 4, CAP_MS, null);
		expect(watch.capped).toBe(true);
	});

	it("tells a slow WebGL2 GPU from the cap by a look with nothing drawn", () => {
		const watch = new BrowserCapWatch(HZ60);
		const t = run(watch, 0, 4, CAP_MS, null);
		// Nothing drawn, the display's own 60 Hz: the 30 was the GPU's.
		run(watch, t + 500, 2.2, HZ60, "idle");
		expect(watch.held).toBe(false);
	});

	it("reads a window's pace", () => {
		const pace = paceOf([33, 34, 33, 16, 34]);
		expect(pace.atCap).toBeCloseTo(0.8, 6);
		expect(pace.fast).toBeCloseTo(0.2, 6);
		expect(pace.median).toBe(33);
	});
});

describe("Automatic while frames are held at 30 Hz", () => {
	it("reads the frame's cost, not the 33.3 ms between frames", () => {
		expect(autoTime(CAP_MS, false, 6)).toBe(CAP_MS);
		expect(autoTime(CAP_MS, true, 6)).toBe(6);
		// No cost known (WebGL2): a pause, neither up nor down.
		expect(autoTime(CAP_MS, true, Number.NaN)).toBe(0);
	});

	it("does not step down for the cap's pace", () => {
		const held = new AutoQuality(15);
		const misread = new AutoQuality(15);
		for (let i = 0; i < 300; i++) {
			held.frame(autoTime(CAP_MS, true, 8));
			misread.frame(autoTime(CAP_MS, false, 8));
		}
		expect(held.level).toBe(15);
		// As it was: every two seconds of 33.3 ms frames, a level down.
		expect(misread.level).toBeLessThan(15);
	});

	it("still steps down where frames held at 30 Hz cost more than it allows", () => {
		const auto = new AutoQuality(15);
		let level = 15;
		for (let i = 0; i < 100; i++) level = auto.frame(autoTime(CAP_MS, true, 25)) ?? level;
		expect(level).toBe(14);
	});

	it("climbs without a cost known no more than it falls", () => {
		const auto = new AutoQuality(10);
		for (let i = 0; i < 600; i++) auto.frame(autoTime(CAP_MS, true, Number.NaN));
		expect(auto.level).toBe(10);
	});
});

describe("a benchmark run under the cap", () => {
	const gaps = (gap: number, n = 40) => Array.from({ length: n }, () => gap);

	it("is marked where its look found 30 Hz on a display seen faster", () => {
		expect(cappedGaps(gaps(CAP_MS), HZ60)).toBe(true);
		expect(cappedGaps(gaps(CAP_MS), null)).toBe(false);
		expect(cappedGaps(gaps(HZ60), HZ60)).toBe(false);
		// Too few calls, as a hidden page's: nothing said.
		expect(cappedGaps(gaps(CAP_MS, 5), HZ60)).toBe(false);
	});

	const result: BenchmarkResult = {
		benchmark: 2,
		seed: 1,
		kind: "current",
		release: "1.1.0",
		date: "2026-12-20T10:00:00.000Z",
		renderer: "WebGPU",
		gpu: "apple",
		gpuTimers: false,
		pixelRatio: 2,
		userAgent: "Test",
		levels: [],
	};

	it("says so in its report, and nothing where it was not", () => {
		expect(benchmarkReport({ ...result, browserCap: 30 })).toContain(
			"Capped at 30 Hz by the browser",
		);
		expect(benchmarkReport({ ...result, browserCap: 30 })).toContain(BROWSER_CAP_RUN);
		expect(benchmarkReport(result)).not.toContain("Capped at 30 Hz");
	});
});

describe("the hint", () => {
	it("is one line under the frame graph while capped, and nothing otherwise", () => {
		const html = renderToStaticMarkup(createElement(BrowserCapHint, { capped: true }));
		expect(html).toBe(`<p class="place-summary browser-cap" role="status">${BROWSER_CAP_HINT}</p>`);
		expect(BROWSER_CAP_HINT).toBe("Capped at 30 Hz by the browser: Low Power Mode may be on.");
		expect(renderToStaticMarkup(createElement(BrowserCapHint, { capped: false }))).toBe("");
	});

	const snap = (patch: Partial<StatsSnapshot> = {}): StatsSnapshot => ({
		at: 1000,
		hidden: false,
		renderer: "WebGPU",
		frame: { fps: 30, median: CAP_MS, p95: 34, cpu: 3, gpu: Number.NaN },
		timers: "none",
		cap: "VSync",
		dynamic: null,
		level: 15,
		auto: true,
		scale: 1,
		resolution: [2940, 1912],
		depth: "lean",
		skyReach: 192,
		antialias: "SMAA",
		stages: null,
		stagesAge: Number.POSITIVE_INFINITY,
		work: { ...NO_WORK },
		building: 0,
		draws: 100,
		triangles: 1000,
		instances: 100,
		glowArea: null,
		assets: null,
		memory: null,
		camera: { position: [0, 0, 0], rotation: [0, 0] },
		...patch,
	});
	const frameLines = (s: StatsSnapshot) =>
		overlayGroups(s, null)
			.find((g) => g.title === "Frame")
			?.lines.map((l) => l.text) ?? [];

	it("is in the stats overlay's Frame lines while capped and drawing", () => {
		expect(frameLines(snap({ browserCap: true }))).toContain(BROWSER_CAP_HINT);
		expect(frameLines(snap())).not.toContain(BROWSER_CAP_HINT);
		// Idle: nothing drawn, nothing to say of a rate.
		expect(
			frameLines(snap({ browserCap: true, frame: { ...snap().frame, fps: 0 } })),
		).not.toContain(BROWSER_CAP_HINT);
	});

	it("comes and goes as an event in a recording", () => {
		expect(eventsBetween(snap(), snap({ browserCap: true }))).toContain(
			"capped at 30 Hz by the browser",
		);
		expect(eventsBetween(snap({ browserCap: true }), snap())).toContain("browser cap gone");
		expect(eventsBetween(snap(), snap())).toEqual([]);
	});
});
