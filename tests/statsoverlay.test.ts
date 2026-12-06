/**
 * The stats overlay and its recorder (Shift+F2): the overlay's lines from a
 * snapshot, the recorder's samples, events, cap and files, the steady-view
 * hint, and that showing the overlay changes neither what the renderer is
 * asked to draw nor how often its GPU is timed.
 */

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OverlayViews } from "../src/extensions/placeEditor/app/StatsOverlay.jsx";
import { ViewKeyOverlay, ViewTiles } from "../src/extensions/placeEditor/app/ViewParts.jsx";
import { ViewportController } from "../src/extensions/placeEditor/app/viewport/controller.js";
import {
	eventsBetween,
	frameFigures,
	NO_WORK,
	OVERLAY_VIEWS,
	overlayGroups,
	overlayViewButtons,
	RECORD_MAX_SAMPLES,
	RECORDING_KIND,
	recordingFileName,
	STATS_TICK_MS,
	StatsRecorder,
	type StatsSnapshot,
	StillWatch,
	workSince,
} from "../src/extensions/placeEditor/app/viewport/statsOverlay.js";
import type { RenderStats } from "../src/extensions/placeEditor/app/viewport/view.js";

/** A snapshot of a WebGPU view flying at 50 fps, with `patch` over it. */
function snap(patch: Partial<StatsSnapshot> = {}): StatsSnapshot {
	return {
		at: 1000,
		hidden: false,
		renderer: "WebGPU",
		frame: { fps: 50, median: 20, p95: 25.5, cpu: 4.25, gpu: 15 },
		timers: "sampled",
		cap: "VSync",
		dynamic: null,
		level: 12,
		auto: true,
		scale: 0.75,
		resolution: [1668, 1112],
		depth: "lean",
		skyReach: 192,
		antialias: "FXAA",
		stages: { shadows: 2.5, place: 8.25, composite: 1 },
		stagesAge: 100,
		work: { ...NO_WORK },
		building: 0,
		draws: 1234,
		triangles: 2_100_000,
		instances: 45_000,
		glowArea: 0.125,
		assets: { queued: 12, live: 340, failed: 2 },
		memory: 412 * 1024 * 1024,
		camera: { position: [1, 2, 3], rotation: [-10, 45] },
		...patch,
	};
}

const texts = (s: StatsSnapshot, before: StatsSnapshot | null = null) =>
	Object.fromEntries(overlayGroups(s, before).map((g) => [g.title, g.lines.map((l) => l.text)]));

describe("the overlay's lines", () => {
	it("groups the numbers as Studio's render stats do", () => {
		expect(overlayGroups(snap(), null).map((g) => g.title)).toEqual([
			"Frame",
			"Config",
			"GPU stages",
			"This second",
			"Scene",
			"Assets",
		]);
	});

	it("says the frame, the config, the scene and the assets in short lines", () => {
		const t = texts(snap());
		expect(t.Frame).toEqual(["50 fps · 20.0 ms · p95 25.5", "CPU 4.3 · GPU 15.0 ms", "VSync"]);
		expect(t.Config).toEqual([
			"WebGPU · Level 12 (Automatic)",
			"Scale 75% · 1668×1112 · FXAA",
			"Depth lean · Sky reach 192",
		]);
		expect(t["GPU stages"]).toEqual(["Shadows 2.5 · Parts 8.3", "Post 1.0"]);
		expect(t.Scene).toEqual(["1.2k draws · 2.1M tris · 45k inst", "Glow 13%"]);
		expect(t.Assets).toEqual(["12 queued · 340 live · 2 failed", "GPU memory 412 MB"]);
	});

	it("says why the GPU is not timed, never a number it does not have", () => {
		const gl = texts(
			snap({
				renderer: "WebGL2",
				timers: "none",
				stages: null,
				frame: { ...snap().frame, gpu: Number.NaN },
			}),
		);
		expect(gl.Frame[1]).toBe("CPU 4.3 · GPU not timed in WebGL2");
		expect(gl["GPU stages"]).toEqual(["not timed in WebGL2"]);
		const off = texts(
			snap({ timers: "off", stages: null, frame: { ...snap().frame, gpu: Number.NaN } }),
		);
		expect(off.Frame[1]).toBe("CPU 4.3 · GPU timers off");
	});

	it("marks stage times from more than a second ago as stale", () => {
		const groups = overlayGroups(snap({ stagesAge: 3200 }), null);
		const stages = groups.find((g) => g.title === "GPU stages")?.lines ?? [];
		expect(stages.every((l) => l.stale)).toBe(true);
		expect(stages.at(-1)?.text).toBe("stale: 3 s old");
		const fresh = overlayGroups(snap(), null).find((g) => g.title === "GPU stages")?.lines ?? [];
		expect(fresh.some((l) => l.stale)).toBe(false);
	});

	it("counts what was drawn again over the last second", () => {
		const before = snap({ at: 0, work: { ...NO_WORK, nearMaps: 3, sunMaps: 10, lightGrid: 100 } });
		const now = snap({
			work: {
				...NO_WORK,
				nearMaps: 4,
				nearBegun: 2,
				sunMaps: 12,
				lightGrid: 4200,
				cells: 1,
				probeFaces: 6,
				behind: 3,
			},
			building: 2,
		});
		const t = texts(now, before);
		expect(t["This second"]).toEqual([
			"Near maps 1 (2 begun) · Far maps 0",
			"Sun maps 2 · Light grid 4.1k",
			"Cells 1 · Reflections 6",
			"Pipelines building 2",
		]);
		expect(t.Frame.slice(2)).toEqual(["VSync", "GPU behind: 3 frames let go"]);
	});

	it("says Dynamic's step and savings, and when nothing is drawn", () => {
		const t = texts(snap({ dynamic: { share: 0.85, savings: 2 }, cap: "Steady ÷2" }));
		expect(t.Frame[2]).toBe("Steady ÷2 · Dynamic 85%, 2 savings");
		const idle = overlayGroups(snap({ frame: { ...snap().frame, fps: 0 } }), null)[0].lines[0];
		expect(idle).toEqual({ text: "Idle: nothing drawn", stale: true });
	});

	it("takes the frame's figures from the last second's frames", () => {
		const f = frameFigures([
			{ interval: 16, page: 2, gpu: 10 },
			{ interval: 20, page: 4, gpu: Number.NaN },
			{ interval: 40, page: 3, gpu: 12 },
		]);
		expect(f).toEqual({ median: 20, p95: 40, cpu: 3, gpu: 11 });
	});
});

describe("the recorder", () => {
	const tick = (i: number, patch: Partial<StatsSnapshot> = {}) =>
		snap({ at: 5000 + i * STATS_TICK_MS, ...patch });

	it("keeps a sample a tick, timed from its start, with the work done since the last", () => {
		const r = new StatsRecorder();
		r.begin(tick(0, { work: { ...NO_WORK, sunMaps: 5 } }), "2026-12-05T10:00:00.000Z");
		r.add(tick(1, { work: { ...NO_WORK, sunMaps: 8 } }));
		r.add(tick(2, { work: { ...NO_WORK, sunMaps: 8 } }));
		expect(r.samples.map((s) => s.t)).toEqual([0, 250, 500]);
		expect(r.samples.map((s) => s.work.sunMaps)).toEqual([0, 3, 0]);
		expect(r.elapsed).toBe(500);
		expect(r.samples[0].events).toEqual(["recording started"]);
		expect(r.samples[1].camera).toEqual({ position: [1, 2, 3], rotation: [-10, 45] });
	});

	it("notes refills, level and Dynamic changes, assets, pipelines and the page hidden", () => {
		const was = snap({ building: 5, work: { ...NO_WORK, nearMaps: 1, nearBegun: 1 } });
		const now = snap({
			level: 10,
			dynamic: { share: 0.85, savings: 1 },
			assets: { queued: 0, live: 352, failed: 2 },
			building: 2,
			hidden: true,
			work: { ...NO_WORK, nearMaps: 2, nearBegun: 3, cells: 2, sunMaps: 9, lightGrid: 500 },
		});
		expect(eventsBetween(was, now)).toEqual([
			"near refill started ×2",
			"near refill finished",
			"cells refill ×2",
			"level 12 → 10 (Automatic)",
			"Dynamic step 100% → 85%",
			"Dynamic savings 0 → 1",
			"assets arrived +12",
			"pipelines built 3",
			"page hidden",
		]);
	});

	it("puts a page event with the next sample, once", () => {
		const r = new StatsRecorder();
		r.begin(tick(0), "2026-12-05T10:00:00.000Z");
		r.note("page hidden");
		r.add(tick(1, { hidden: true }));
		r.note("page shown");
		r.add(tick(2));
		expect(r.samples[1].events).toEqual(["page hidden"]);
		expect(r.samples[2].events).toEqual(["page shown"]);
	});

	it("keeps stage times only while they are fresh", () => {
		const r = new StatsRecorder();
		r.begin(tick(0), "2026-12-05T10:00:00.000Z");
		r.add(tick(1, { stagesAge: 5000 }));
		expect(r.samples[0].stages).toEqual({ shadows: 2.5, place: 8.25, composite: 1 });
		expect(r.samples[1].stages).toEqual({});
	});

	it("stops at its cap: ten minutes of ticks", () => {
		expect(RECORD_MAX_SAMPLES).toBe(2400);
		expect(RECORD_MAX_SAMPLES * STATS_TICK_MS).toBe(10 * 60_000);
		const r = new StatsRecorder(3);
		r.begin(tick(0), "2026-12-05T10:00:00.000Z");
		expect(r.add(tick(1))).toBe(true);
		expect(r.capped).toBe(false);
		expect(r.add(tick(2))).toBe(true);
		expect(r.capped).toBe(true);
		expect(r.add(tick(3))).toBe(false);
		expect(r.samples).toHaveLength(3);
	});

	it("writes JSON that reads back, unmeasured numbers as null", () => {
		const r = new StatsRecorder();
		r.begin(
			tick(0, { frame: { ...snap().frame, gpu: Number.NaN }, stagesAge: Infinity, stages: null }),
			"2026-12-05T10:00:00.000Z",
		);
		r.add(tick(1));
		const file = JSON.parse(r.toJson({ version: "1.1.0-test", userAgent: "test" }));
		expect(file.kind).toBe(RECORDING_KIND);
		expect(file.format).toBe(1);
		expect(file.version).toBe("1.1.0-test");
		expect(file.tickMs).toBe(STATS_TICK_MS);
		expect(file.capped).toBe(false);
		expect(file.samples).toHaveLength(2);
		expect(file.samples[0].gpu).toBeNull();
		expect(file.samples[0].stagesAge).toBeNull();
		expect(file.samples[1].gpu).toBe(15);
		expect(file.samples[1].events).toEqual([]);
	});

	it("writes the numeric columns as CSV, a row a sample", () => {
		const r = new StatsRecorder();
		r.begin(
			tick(0, { frame: { ...snap().frame, gpu: Number.NaN }, assets: null }),
			"2026-12-05T10:00:00.000Z",
		);
		r.add(tick(1, { hidden: true }));
		const [head, first, second, end] = r.toCsv().split("\n");
		const cols = head.split(",");
		expect(cols.slice(0, 8)).toEqual([
			"t_ms",
			"cam_x",
			"cam_y",
			"cam_z",
			"rot_x",
			"rot_y",
			"hidden",
			"fps",
		]);
		expect(cols).toContain("gpu_lightGrid_ms");
		expect(cols).toContain("near_begun");
		expect(cols.at(-1)).toBe("events");
		const row = (line: string) => Object.fromEntries(cols.map((c, i) => [c, line.split(",")[i]]));
		const a = row(first);
		const b = row(second);
		expect(first.split(",")).toHaveLength(cols.length);
		expect(a.t_ms).toBe("0");
		expect(a.gpu_ms).toBe("");
		expect(a.queued).toBe("");
		expect(a.gpu_shadows_ms).toBe("2.5");
		expect(a.gpu_lightGrid_ms).toBe("");
		expect(a.memory_mb).toBe("412");
		expect(a.auto).toBe("1");
		expect(b.t_ms).toBe("250");
		expect(b.hidden).toBe("1");
		expect(b.gpu_ms).toBe("15");
		expect(end).toBe("");
	});

	it("names its files to the second", () => {
		expect(recordingFileName("2026-12-05T13:40:12.345Z", "csv")).toBe(
			"roswaal-stats-2026-12-05T13-40-12.csv",
		);
	});
});

describe("the steady-view hint", () => {
	const at = (ms: number, gpu: number, position: [number, number, number] = [0, 0, 0]) =>
		snap({ at: ms, frame: { ...snap().frame, gpu }, camera: { position, rotation: [0, 0] } });

	it("says nothing until the camera has been still ten seconds, then the GPU's change", () => {
		const w = new StillWatch();
		expect(w.feed(at(0, 10))).toBeNull();
		expect(w.feed(at(1000, 10))).toBeNull();
		expect(w.feed(at(9000, 11))).toBeNull();
		expect(w.feed(at(12_000, 12.5))).toEqual({ stillMs: 12_000, drift: 2.5 });
	});

	it("starts again when the camera moves, and says nothing without GPU times", () => {
		const w = new StillWatch();
		w.feed(at(0, 10));
		w.feed(at(1000, 10));
		expect(w.feed(at(11_000, 12, [5, 0, 0]))).toBeNull();
		expect(w.feed(at(20_000, 12, [5, 0, 0]))).toBeNull();
		expect(w.feed(at(30_000, Number.NaN, [5, 0, 0]))).toBeNull();
	});
});

describe("workSince", () => {
	it("never goes below nothing, as a new view starts its counts again", () => {
		expect(workSince({ ...NO_WORK, nearMaps: 9 }, { ...NO_WORK, nearMaps: 2 }).nearMaps).toBe(0);
	});
});

/**
 * A renderer that notes each call made of it. Reads (its stats and counts)
 * are told apart from what asks it to draw or changes it.
 */
const READS = new Set([
	"stats",
	"deviceFacts",
	"redraws",
	"stageTimes",
	"pipelinesBuilding",
	"nearRefillsBegun",
	"leanDepth",
	"depthKind",
	"animates",
	"lightGridFilling",
]);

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
		redraws: () => ({ probeFaces: 0, nearMaps: 2, sunMaps: 4 }),
		stageTimes: () => ({ stages: { shadows: 1 }, at: performance.now() }),
		pipelinesBuilding: () => 0,
		nearRefillsBegun: () => 2,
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

describe("the overlay shown", () => {
	afterEach(() => vi.unstubAllGlobals());

	/** A controller drawing into a fake renderer, Automatic on so the GPU is timed one frame in a few. */
	function drawing() {
		vi.stubGlobal("devicePixelRatio", 2);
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
			drawOnce(now: number): void;
			keys(): { down(e: unknown): void };
		};
		inside.view = fakeView(calls);
		// Automatic's steps stand aside (its level matches no preset), but its timers are sampled.
		inside.auto = { level: -1 };
		const changes = () =>
			calls
				.filter(([name]) => !READS.has(name))
				.map(([name, args]) => `${name}(${JSON.stringify(args)})`);
		return { c, inside, calls, changes };
	}

	it("asks the renderer for the same frames, timed as often, as with it hidden", () => {
		const hidden = drawing();
		hidden.c.setStatsOverlay(false);
		for (let i = 0; i < 12; i++) hidden.inside.drawOnce(i * 16);
		const shown = drawing();
		shown.c.setStatsOverlay(true);
		expect(shown.c.getState().statsOverlay).toBe(true);
		for (let i = 0; i < 12; i++) {
			shown.inside.drawOnce(i * 16);
			// The overlay's reading, as often as a frame: more than it ever reads.
			expect(shown.c.statsSnapshot()).not.toBeNull();
		}
		expect(shown.changes()).toEqual(hidden.changes());
		const timers = shown.calls.filter(([name]) => name === "setTimers").map(([, a]) => a[0]);
		expect(timers).toHaveLength(12);
		expect(new Set(timers)).toEqual(new Set(["sampled"]));
	});

	it("times one frame in a few while a frame graph shows, never every frame", () => {
		const { c, inside, calls } = drawing();
		vi.stubGlobal("requestAnimationFrame", () => 0);
		inside.auto = null;
		inside.drawOnce(0);
		const unwatch = c.watchFrames();
		inside.drawOnce(16);
		unwatch();
		inside.drawOnce(32);
		const timers = calls.filter(([name]) => name === "setTimers").map(([, a]) => a[0]);
		expect(timers).toEqual(["off", "sampled", "off"]);
	});

	it("reads without asking the renderer to do anything", () => {
		const { c, changes } = drawing();
		c.setStatsOverlay(true);
		const s = c.statsSnapshot();
		expect(changes()).toEqual([]);
		expect(s?.timers).toBe("sampled");
		expect(s?.work.nearMaps).toBe(2);
		expect(s?.work.nearBegun).toBe(2);
		expect(s?.stages).toEqual({ shadows: 1 });
		expect(s?.renderer).toBe("WebGPU");
		expect(s?.antialias).toBe("FXAA");
	});

	it("is shown and hidden by Shift+F2", () => {
		const { c, inside } = drawing();
		c.setStatsOverlay(false);
		const key = {
			key: "F2",
			code: "F2",
			shiftKey: true,
			altKey: false,
			ctrlKey: false,
			metaKey: false,
			repeat: false,
			target: null,
			preventDefault: () => undefined,
		};
		inside.keys().down(key);
		expect(c.getState().statsOverlay).toBe(true);
		inside.keys().down(key);
		expect(c.getState().statsOverlay).toBe(false);
		inside.keys().down({ ...key, shiftKey: false });
		expect(c.getState().statsOverlay).toBe(false);
	});
});

describe("a measurement taken with a view up", () => {
	afterEach(() => vi.unstubAllGlobals());

	/**
	 * A profile, benchmark, A/B, soak or Costly here measures the finished
	 * picture: a profile taken with the Lighting heatmap left up measured the
	 * heatmap (7 Dec 2026). The chosen view comes back when it ends.
	 */
	it("draws Final output while profiling, and the chosen view again after", () => {
		vi.stubGlobal("devicePixelRatio", 2);
		vi.stubGlobal("requestAnimationFrame", () => 0);
		vi.stubGlobal("document", {
			hidden: false,
			addEventListener: () => undefined,
			removeEventListener: () => undefined,
			querySelector: () => null,
		});
		const calls: [string, unknown[]][] = [];
		const c = new ViewportController(() => undefined);
		const inside = c as unknown as { view: unknown; set(patch: Record<string, unknown>): void };
		inside.view = fakeView(calls);
		const drawnMode = () => {
			const last = calls.filter(([name]) => name === "setRender").at(-1);
			return (last?.[1][0] as { mode: string } | undefined)?.mode;
		};
		c.setRender({ ...c.getState().render, mode: "lights" });
		expect(drawnMode()).toBe("lights");
		inside.set({ profiling: { phase: "As set", done: 0, of: 1 } });
		expect(drawnMode()).toBe("lit");
		// A setting changed during the measurement still draws the finished picture.
		c.setRender({ ...c.getState().render, mode: "lights" });
		expect(drawnMode()).toBe("lit");
		expect(c.getState().render.mode).toBe("lights");
		inside.set({ profiling: null });
		expect(drawnMode()).toBe("lights");
	});
});

describe("the overlay's view switcher", () => {
	afterEach(() => vi.unstubAllGlobals());

	it("offers seven views, each short name a word of its full one, the chosen one pressed", () => {
		expect(OVERLAY_VIEWS.map(([mode]) => mode)).toEqual([
			"lit",
			"lights",
			"skyPath",
			"reflections",
			"glowArea",
			"haze",
			"sunMaps",
		]);
		const buttons = overlayViewButtons("skyPath");
		// A spoken short name finds its button: the accessible name holds it.
		for (const b of buttons) expect(b.label.toLowerCase()).toContain(b.short.toLowerCase());
		expect(buttons.filter((b) => b.pressed).map((b) => b.label)).toEqual(["Sky light path"]);
		// A view the switcher does not hold (Overdraw, chosen in Inspect) presses none.
		expect(overlayViewButtons("overdraw").some((b) => b.pressed)).toBe(false);
	});

	/** A controller drawing into a fake renderer, as "a measurement taken with a view up". */
	function controlled() {
		vi.stubGlobal("devicePixelRatio", 2);
		vi.stubGlobal("requestAnimationFrame", () => 0);
		vi.stubGlobal("document", {
			hidden: false,
			addEventListener: () => undefined,
			removeEventListener: () => undefined,
			querySelector: () => null,
		});
		const calls: [string, unknown[]][] = [];
		const c = new ViewportController(() => undefined);
		const inside = c as unknown as { view: unknown; set(patch: Record<string, unknown>): void };
		inside.view = fakeView(calls);
		const drawnMode = () => {
			const last = calls.filter(([name]) => name === "setRender").at(-1);
			return (last?.[1][0] as { mode: string } | undefined)?.mode;
		};
		return { c, inside, drawnMode };
	}

	/** The text of each pressed button in some markup. */
	const pressed = (html: string) =>
		[...html.matchAll(/<button[^>]*aria-pressed="true"[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]);

	it("sets the view Inspect's tiles show, and shows the one they set", () => {
		const { c, drawnMode } = controlled();
		const overlay = () => renderToStaticMarkup(createElement(OverlayViews, { controller: c }));
		// Inspect's Renderer tab, as RenderPanel draws it: its tiles apply through setRender.
		const tiles = () =>
			renderToStaticMarkup(
				createElement(ViewTiles, {
					render: c.getState().render,
					apply: (next) => c.setRender(next),
					modes: ["lit", "sunMaps", "skyPath", "reflections", "glowArea", "haze"],
					haze: "none",
				}),
			);
		expect(pressed(overlay())).toEqual(["Final"]);
		expect(pressed(tiles())).toEqual(["Final output"]);
		// The switcher's button.
		c.setView("skyPath");
		expect(c.getState().render.mode).toBe("skyPath");
		expect(drawnMode()).toBe("skyPath");
		expect(pressed(tiles())).toEqual(["Sky light path"]);
		expect(pressed(overlay())).toEqual(["Sky"]);
		// A tile, as its onClick applies it.
		const before = c.getState().render;
		c.setRender({ ...before, mode: "haze" });
		expect(drawnMode()).toBe("haze");
		expect(pressed(overlay())).toEqual(["Haze"]);
		// The switcher changes the view alone: the switches and heat style are as they were.
		c.setView("lit");
		expect(c.getState().render).toEqual({ ...before, mode: "lit" });
		expect(pressed(overlay())).toEqual(["Final"]);
	});

	it("is reached by the keyboard: buttons, each named and marked pressed or not", () => {
		const { c } = controlled();
		const html = renderToStaticMarkup(createElement(OverlayViews, { controller: c }));
		expect(html).toContain('role="group" aria-label="View"');
		const buttons = html.match(/<button[^>]*>/g) ?? [];
		expect(buttons).toHaveLength(OVERLAY_VIEWS.length);
		for (const b of buttons) {
			expect(b).toMatch(/type="button"/);
			expect(b).toMatch(/aria-pressed="(true|false)"/);
			expect(b).toMatch(/aria-label="[^"]+"/);
			expect(b).not.toMatch(/tabindex="-1"/);
		}
	});

	it("puts the view's key over it, gone for Final output and while a measurement draws it", () => {
		const { c, inside } = controlled();
		const key = () => renderToStaticMarkup(createElement(ViewKeyOverlay, { controller: c }));
		expect(key()).toBe("");
		c.setView("sunMaps");
		expect(key()).toContain('aria-label="Key: Shadow maps"');
		expect(key()).toContain("Cascade 1: 0 to 64 studs");
		c.setView("lights");
		expect(key()).toContain("Lighting heatmap · Linear heat");
		expect(key()).toContain("Lights reaching a pixel; black for none");
		inside.set({ profiling: { phase: "As set", done: 0, of: 1 } });
		expect(c.shownView()).toBe("lit");
		expect(key()).toBe("");
		inside.set({ profiling: null });
		expect(key()).toContain("Lighting heatmap");
	});
});
