/**
 * Capturing the 3D view (viewport/capture.ts): the pixels a size choice
 * comes to, with Keep shape and under the limits, a capture's file name,
 * the container and bits a browser records, a video's size and rate, the
 * countdown, the choices remembered, what is hidden meanwhile, and the
 * order a screenshot's steps go in. The
 * `capture` setting is on by default in every build since 1.1.0.
 */

import { afterEach, describe, expect, it, vi } from "vitest";

import { readPreferences } from "../src/app/preferences.js";
import {
	avcCodecs,
	CAPTURE_DEFAULTS,
	CAPTURE_HIDES,
	CAPTURE_LONGEST,
	CAPTURE_MOST,
	captureFileName,
	captureSize,
	captureStill,
	containScale,
	countdown,
	customSize,
	evenSize,
	FramePicker,
	fittedRect,
	JPEG_QUALITY,
	MOST_VIDEO_RATE,
	rankVideoTypes,
	readCaptureChoices,
	type StillHost,
	sizeText,
	stillType,
	videoBitrate,
	videoQuality,
	videoRate,
	videoSaid,
	videoSize,
	videoType,
	videoTypes,
	videoTypeText,
	viewNdc,
	viewPixel,
} from "../src/extensions/placeEditor/app/viewport/capture.js";
import { screenPoint } from "../src/extensions/placeEditor/app/viewport/marquee.js";

describe("a screenshot's size", () => {
	const view = { width: 1600, height: 900 };

	it("is the view's, or twice it", () => {
		expect(captureSize("view", view)).toEqual({ width: 1600, height: 900 });
		expect(captureSize("double", view)).toEqual({ width: 3200, height: 1800 });
	});

	it("is 3840 on the long side at 4K, in the view's shape", () => {
		expect(captureSize("4k", view)).toEqual({ width: 3840, height: 2160 });
		// A tall view: 3840 down, not across.
		expect(captureSize("4k", { width: 900, height: 1600 })).toEqual({ width: 2160, height: 3840 });
		// Not 16:9: no bars, the view's own shape.
		expect(captureSize("4k", { width: 1000, height: 1000 })).toEqual({ width: 3840, height: 3840 });
		expect(captureSize("4k", { width: 1280, height: 800 })).toEqual({ width: 3840, height: 2400 });
	});

	it("is a custom size as typed, whatever the view's shape", () => {
		expect(captureSize("custom", view, { width: 1080, height: 1350 })).toEqual({
			width: 1080,
			height: 1350,
		});
		expect(captureSize("custom", view, { width: 640.4, height: 0 })).toEqual({
			width: 640,
			height: 1,
		});
		// None typed yet: the view's.
		expect(captureSize("custom", view)).toEqual(view);
	});

	it("keeps its shape under the limits", () => {
		const wide = captureSize("custom", view, { width: 20000, height: 1000 });
		expect(wide).toEqual({ width: CAPTURE_LONGEST, height: 410 });
		const big = captureSize("double", { width: 3840, height: 2160 });
		expect(big.width * big.height).toBeLessThanOrEqual(CAPTURE_MOST * 1.001);
		expect(big.width / big.height).toBeCloseTo(16 / 9, 2);
		expect(Math.max(big.width, big.height)).toBeLessThanOrEqual(CAPTURE_LONGEST);
	});

	it("follows the view's shape from the side typed last, with Keep shape on", () => {
		const custom = { width: 3200, height: 500, keep: true, lead: "width" as const };
		expect(customSize(custom, view)).toEqual({ width: 3200, height: 1800 });
		expect(customSize({ ...custom, lead: "height" }, view)).toEqual({ width: 889, height: 500 });
		// A tall view: the same width, taller.
		expect(customSize(custom, { width: 900, height: 1600 })).toEqual({
			width: 3200,
			height: 5689,
		});
		// Off: as typed, whatever the view's shape.
		expect(customSize({ ...custom, keep: false }, view)).toEqual({ width: 3200, height: 500 });
	});

	it("keeps the shape Keep shape gave it under the limits", () => {
		const custom = { width: 12000, height: 1, keep: true, lead: "width" as const };
		const size = captureSize("custom", view, customSize(custom, view));
		expect(size.width / size.height).toBeCloseTo(16 / 9, 2);
		expect(Math.max(size.width, size.height)).toBeLessThanOrEqual(CAPTURE_LONGEST);
		expect(size.width * size.height).toBeLessThanOrEqual(CAPTURE_MOST * 1.001);
	});

	it("is saved as a PNG, or a JPEG at the quality browsers use", () => {
		expect(stillType("png")).toEqual({ mime: "image/png", ext: "png" });
		expect(stillType("jpeg")).toEqual({ mime: "image/jpeg", ext: "jpg", quality: JPEG_QUALITY });
		expect(JPEG_QUALITY).toBeGreaterThan(0.85);
		expect(JPEG_QUALITY).toBeLessThanOrEqual(1);
	});

	it("reads as width by height", () => {
		expect(sizeText({ width: 3840, height: 2160 })).toBe("3840 × 2160");
	});
});

describe("a capture's file name", () => {
	const at = new Date(2026, 11, 19, 9, 5, 7);

	it("is the place's name, then the day and time", () => {
		expect(captureFileName("place.rbxl", at, "png")).toBe("place 2026-12-19 09.05.07.png");
		expect(captureFileName("places/My Obby.rbxlx", at, "webm")).toBe(
			"My Obby 2026-12-19 09.05.07.webm",
		);
		expect(captureFileName("C:\\games\\Tower.rbxl", at, "mp4")).toBe(
			"Tower 2026-12-19 09.05.07.mp4",
		);
		expect(captureFileName("place.rbxl", at, stillType("jpeg").ext)).toBe(
			"place 2026-12-19 09.05.07.jpg",
		);
	});

	it("has nothing a file system refuses, and a name where the place has none", () => {
		expect(captureFileName('a<b>c:"d"|e?*.rbxl', at, "png")).toBe(
			"a b c d e 2026-12-19 09.05.07.png",
		);
		expect(captureFileName("", at, "png")).toBe("Roswaal 2026-12-19 09.05.07.png");
	});
});

describe("what a video is recorded as", () => {
	const only =
		(...types: string[]) =>
		(mime: string) =>
			types.includes(mime);

	/** What each browser's MediaRecorder.isTypeSupported says yes to. */
	const safari = only(
		"video/mp4;codecs=avc1.42E01E",
		"video/mp4;codecs=avc1",
		"video/mp4",
		// Safari 18.4 and later.
		"video/webm;codecs=vp9",
		"video/webm;codecs=vp8",
		"video/webm",
	);
	const chrome103 = only("video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm");

	it("is MP4 with H.264 first, which an iPad encodes in hardware, not VP9 in software", () => {
		expect(videoType(safari)).toEqual({ mime: "video/mp4;codecs=avc1.42E01E", ext: "mp4" });
		expect(videoType(only("video/mp4;codecs=avc1", "video/webm;codecs=vp9"))).toEqual({
			mime: "video/mp4;codecs=avc1",
			ext: "mp4",
		});
	});

	it("is WebM with VP9 where there is no MP4 (Chrome 103, Firefox), then VP8", () => {
		expect(videoType(chrome103)).toEqual({ mime: "video/webm;codecs=vp9", ext: "webm" });
		expect(videoType(only("video/webm;codecs=vp8", "video/webm"))).toEqual({
			mime: "video/webm;codecs=vp8",
			ext: "webm",
		});
		expect(videoType(only("video/mp4"))).toEqual({ mime: "video/mp4", ext: "mp4" });
	});

	it("is only the format chosen, where one is", () => {
		expect(videoType(safari, "webm")).toEqual({ mime: "video/webm;codecs=vp9", ext: "webm" });
		expect(videoType(safari, "mp4")?.ext).toBe("mp4");
		expect(videoType(chrome103, "mp4")).toBeNull();
		expect(videoTypes(safari, "webm").map((t) => t.mime)).toEqual([
			"video/webm;codecs=vp9",
			"video/webm;codecs=vp8",
			"video/webm",
		]);
	});

	it("is ranked by how the device says it encodes: hardware, then smooth, then as listed", () => {
		const types = ["vp9", "vp8", "avc"];
		expect(rankVideoTypes(types, [null, null, null])).toEqual(["vp9", "vp8", "avc"]);
		expect(
			rankVideoTypes(types, [
				{ smooth: true, powerEfficient: false },
				{ smooth: true, powerEfficient: false },
				{ smooth: true, powerEfficient: true },
			]),
		).toEqual(["avc", "vp9", "vp8"]);
		expect(
			rankVideoTypes(types, [{ smooth: false, powerEfficient: false }, { smooth: true }, null]),
		).toEqual(["vp8", "avc", "vp9"]);
	});

	it("names the least H.264 level that holds the size and rate, best profile first", () => {
		expect(avcCodecs({ width: 1280, height: 720 }, 30)).toEqual([
			"avc1.64001F",
			"avc1.4D001F",
			"avc1.42E01F",
		]);
		expect(avcCodecs({ width: 1920, height: 1080 }, 30)[0]).toBe("avc1.640028");
		expect(avcCodecs({ width: 1920, height: 1080 }, 60)[0]).toBe("avc1.64002A");
		// An 11-inch iPad's view, and a 12.9-inch one's, at 60.
		expect(avcCodecs({ width: 2388, height: 1668 }, 60)[0]).toBe("avc1.640033");
		expect(avcCodecs({ width: 2732, height: 2048 }, 30)[0]).toBe("avc1.640033");
		expect(avcCodecs({ width: 2732, height: 2048 }, 60)[0]).toBe("avc1.640034");
		expect(avcCodecs({ width: 3840, height: 2160 }, 60)[0]).toBe("avc1.640034");
		expect(avcCodecs({ width: 8192, height: 4320 }, 60)[0]).toBe("avc1.64003D");
		// Past every level: none.
		expect(avcCodecs({ width: 16384, height: 16384 }, 60)).toEqual([]);
	});

	it("is encoded at even sides, one pixel off an odd one", () => {
		expect(evenSize({ width: 2387, height: 1669 })).toEqual({ width: 2386, height: 1668 });
		expect(evenSize({ width: 1920, height: 1080 })).toEqual({ width: 1920, height: 1080 });
		expect(evenSize({ width: 1, height: 0 })).toEqual({ width: 2, height: 2 });
	});

	it("is nothing where the browser records none, or throws when asked", () => {
		expect(videoType(() => false)).toBeNull();
		expect(
			videoType(() => {
				throw new Error("no");
			}),
		).toBeNull();
	});

	it("is High at Automatic, or Standard where the device encodes in software", () => {
		expect(videoQuality("auto", true)).toBe("high");
		expect(videoQuality("auto", null)).toBe("high");
		expect(videoQuality("auto", false)).toBe("standard");
		expect(videoQuality("max", false)).toBe("max");
		expect(videoBitrate({ width: 1920, height: 1080 }, 60, "auto")).toBe(12_441_600);
	});

	it("has bits for its pixels, within bounds", () => {
		expect(videoBitrate({ width: 1920, height: 1080 }, 60)).toBe(12_441_600);
		expect(videoBitrate({ width: 640, height: 360 }, 30)).toBe(4_000_000);
		expect(videoBitrate({ width: 5120, height: 2880 }, 60)).toBe(40_000_000);
	});

	it("has half the bits at Standard and twice at Max, bounds and all", () => {
		const hd = { width: 1920, height: 1080 };
		expect(videoBitrate(hd, 60, "high")).toBe(12_441_600);
		expect(videoBitrate(hd, 60, "standard")).toBe(6_220_800);
		expect(videoBitrate(hd, 60, "max")).toBe(24_883_200);
		expect(videoBitrate({ width: 640, height: 360 }, 30, "standard")).toBe(2_000_000);
		expect(videoBitrate({ width: 3840, height: 2160 }, 60, "max")).toBe(80_000_000);
		// Fewer frames, fewer bits.
		expect(videoBitrate(hd, 24, "high")).toBe(4_976_640);
	});

	it("is named by its container and the codec asked for", () => {
		expect(videoTypeText({ mime: "video/webm;codecs=vp9", ext: "webm" })).toBe("WebM, VP9");
		expect(videoTypeText({ mime: "video/webm;codecs=vp8", ext: "webm" })).toBe("WebM, VP8");
		expect(videoTypeText({ mime: "video/mp4;codecs=avc1.42E01E", ext: "mp4" })).toBe("MP4, H.264");
		// The browser's own pick: the container alone.
		expect(videoTypeText({ mime: "video/webm", ext: "webm" })).toBe("WebM");
		expect(videoTypeText({ mime: "video/mp4", ext: "mp4" })).toBe("MP4");
	});
});

describe("a video's size and rate", () => {
	const view = { width: 1600, height: 1000 };

	it("is the view's, or the named size exactly", () => {
		expect(videoSize("view", view)).toEqual(view);
		expect(videoSize("720p", view)).toEqual({ width: 1280, height: 720 });
		expect(videoSize("1080p", view)).toEqual({ width: 1920, height: 1080 });
		expect(videoSize("1440p", view)).toEqual({ width: 2560, height: 1440 });
		expect(videoSize("4k", view)).toEqual({ width: 3840, height: 2160 });
	});

	it("stands on end for a view taller than it is wide", () => {
		expect(videoSize("1080p", { width: 820, height: 1180 })).toEqual({
			width: 1080,
			height: 1920,
		});
		expect(videoSize("1080p", { width: 1000, height: 1000 })).toEqual({
			width: 1920,
			height: 1080,
		});
	});

	it("is the display's with Match view, up to 60", () => {
		expect(videoRate("view", 60)).toBe(60);
		expect(videoRate("view", 120)).toBe(MOST_VIDEO_RATE);
		expect(videoRate("view", 59.94)).toBe(60);
		expect(videoRate("view", 30)).toBe(30);
		expect(videoRate("view", 50)).toBe(50);
		expect(videoRate("view", Number.NaN)).toBe(60);
	});

	it("is the rate chosen, or the display's where that is lower", () => {
		expect(videoRate(60, 60)).toBe(60);
		expect(videoRate(60, 120)).toBe(60);
		expect(videoRate(24, 60)).toBe(24);
		expect(videoRate(60, 50)).toBe(50);
		expect(videoRate(60, 30)).toBe(30);
		// Measured a little short of the rate: the rate.
		expect(videoRate(60, 59.94)).toBe(60);
		expect(videoRate(30, 29.6)).toBe(30);
		// Nothing measured: the rate.
		expect(videoRate(60, Number.NaN)).toBe(60);
		expect(videoRate(60, 0)).toBe(60);
	});

	it("is said with its rate, quality and what the browser records", () => {
		const type = { mime: "video/webm;codecs=vp9", ext: "webm" as const };
		const size = { width: 1920, height: 1080 };
		expect(videoSaid({ size, rate: 60, display: 60, quality: "high", type })).toBe(
			"1920 × 1080 · 60 fps · High · WebM, VP9",
		);
		expect(videoSaid({ size, rate: 60, display: 50, quality: "max", type })).toBe(
			"1920 × 1080 · 50 fps, this display's rate · Max · WebM, VP9",
		);
		expect(
			videoSaid({
				size,
				rate: "view",
				display: 60,
				quality: "standard",
				type: { mime: "video/mp4;codecs=avc1.64002A", ext: "mp4" },
			}),
		).toBe("1920 × 1080 · Up to 60 fps · Standard · MP4, H.264");
	});

	it("takes every frame up to its rate, and one each 1 / rate beyond", () => {
		const taken = (rate: number, hz: number, ms: number, jitter = 0) => {
			const p = new FramePicker(rate);
			let n = 0;
			for (let i = 0; i * (1000 / hz) < ms; i++)
				if (p.takes(i * (1000 / hz) + (i % 2 ? jitter : -jitter))) n++;
			return n;
		};
		// A second at 60 Hz: all 60 at 60, half at 30, two in five at 24.
		expect(taken(60, 60, 1000)).toBe(60);
		expect(taken(60, 60, 1000, 2)).toBe(60);
		expect(taken(30, 60, 1000)).toBe(30);
		expect(taken(24, 60, 1000)).toBeGreaterThanOrEqual(23);
		expect(taken(24, 60, 1000)).toBeLessThanOrEqual(25);
		// A 120 Hz display: 60.
		expect(taken(60, 120, 1000)).toBe(60);
		// A view drawing 30 a second: all 30, whatever the rate.
		expect(taken(60, 30, 1000)).toBe(30);
	});

	it("after a stall, counts on from the next frame rather than catching up", () => {
		const p = new FramePicker(30);
		expect(p.takes(0)).toBe(true);
		expect(p.takes(500)).toBe(true);
		expect(p.takes(516)).toBe(false);
		expect(p.takes(533)).toBe(true);
	});

	it("is fitted whole inside a view of another shape", () => {
		// The same shape: the frame fills the canvas.
		expect(containScale({ width: 800, height: 450 }, { width: 1920, height: 1080 })).toEqual([
			1, 1,
		]);
		// A squarer view: the frame fills it across, with bars above and below.
		const [sx, sy] = containScale({ width: 1600, height: 1200 }, { width: 1920, height: 1080 });
		expect(sx).toBe(1);
		expect(sy).toBeCloseTo(16 / 9 / (4 / 3), 6);
		// A wider view: bars at the sides.
		const [wx, wy] = containScale({ width: 2400, height: 1000 }, { width: 1920, height: 1080 });
		expect(wx).toBeCloseTo(2.4 / (16 / 9), 6);
		expect(wy).toBe(1);
		expect(containScale({ width: 0, height: 0 }, { width: 1920, height: 1080 })).toEqual([1, 1]);
	});
});

describe("a pointer on the view while a video of another shape is recorded", () => {
	// A 3:2 view, in CSS pixels, its canvas twice that; a 16:9 video.
	const box = { width: 900, height: 600 };
	const canvas = { width: 1800, height: 1200 };
	const frame = { width: 1920, height: 1080 };

	it("is on the picture where the frame is fitted, with bars above and below", () => {
		expect(fittedRect(box, frame)).toEqual({ left: 0, top: 46.875, width: 900, height: 506.25 });
		// A wider view: bars at the sides.
		const wide = fittedRect({ width: 1600, height: 450 }, frame);
		expect(wide).toEqual({ left: 400, top: 0, width: 800, height: 450 });
		// The same shape, or no video: all of the canvas.
		expect(fittedRect({ width: 960, height: 540 }, frame)).toEqual({
			left: 0,
			top: 0,
			width: 960,
			height: 540,
		});
		expect(fittedRect(box, null)).toEqual({ left: 0, top: 0, width: 900, height: 600 });
	});

	it("maps the picture's corners to the frame's, and its centre to the centre", () => {
		const r = fittedRect(box, frame);
		const at = (x: number, y: number) => viewNdc(x, y, box, frame);
		expect(at(r.left, r.top)).toEqual({ x: -1, y: 1, inside: true });
		expect(at(r.left + r.width, r.top)).toEqual({ x: 1, y: 1, inside: true });
		expect(at(r.left, r.top + r.height)).toEqual({ x: -1, y: -1, inside: true });
		expect(at(r.left + r.width, r.top + r.height)).toEqual({ x: 1, y: -1, inside: true });
		expect(at(450, 300)).toEqual({ x: 0, y: 0, inside: true });
	});

	it("is off the picture in the bars", () => {
		expect(viewNdc(450, 20, box, frame).inside).toBe(false);
		expect(viewNdc(450, 590, box, frame).inside).toBe(false);
		expect(viewNdc(450, 60, box, frame).inside).toBe(true);
		// The way on past the edge, for a drag that leaves the frame.
		expect(viewNdc(450, 0, box, frame).y).toBeCloseTo(600 / 506.25, 9);
		expect(viewPixel(450, 20, box, canvas, frame)).toBeNull();
	});

	it("picks the frame's pixel under the pointer, not the canvas's", () => {
		const r = fittedRect(box, frame);
		expect(viewPixel(450, 300, box, canvas, frame)).toEqual([960, 540]);
		expect(viewPixel(r.left, r.top, box, canvas, frame)).toEqual([0, 0]);
		// The far corner is the frame's last pixel, not one past it.
		expect(viewPixel(r.left + r.width, r.top + r.height, box, canvas, frame)).toEqual([1919, 1079]);
	});

	it("is as it always was with no video", () => {
		for (const [x, y] of [
			[0, 0],
			[450, 300],
			[123.4, 567.8],
			[900, 600],
			[-30, 640],
		]) {
			const p = viewNdc(x, y, box, null);
			// The sums rayAt and the id pick made before there was a frame to fit.
			expect(p.x).toBe((x / box.width) * 2 - 1);
			expect(p.y).toBe(1 - (y / box.height) * 2);
			const dpr = canvas.width / box.width;
			expect(viewPixel(x, y, box, canvas, null)).toEqual([
				Math.floor(x * dpr),
				Math.floor(y * dpr),
			]);
		}
		expect(viewNdc(-30, 640, box, null).inside).toBe(false);
	});

	it("puts a point in the world where the frame shows it, and back", () => {
		const shot = {
			eye: [0, 0, 0],
			forward: [0, 0, -1],
			right: [1, 0, 0],
			up: [0, 1, 0],
			tan: Math.tan((35 * Math.PI) / 180),
		};
		const r = fittedRect(box, frame);
		// Straight ahead: the picture's centre, which is the canvas's.
		expect(screenPoint({ ...shot, ...r }, [0, 0, -10])).toEqual([450, 300]);
		// The frame's top right corner: the picture's, below the canvas's own.
		const corner = [shot.tan * (16 / 9) * 10, shot.tan * 10, -10];
		const on = screenPoint({ ...shot, ...r }, corner) as [number, number];
		expect(on[0]).toBeCloseTo(900, 9);
		expect(on[1]).toBeCloseTo(46.875, 9);
		const back = viewNdc(on[0], on[1], box, frame);
		expect(back.x).toBeCloseTo(1, 9);
		expect(back.y).toBeCloseTo(1, 9);
		// With no video, the canvas's own size and corner, as before.
		expect(screenPoint({ ...shot, ...box }, [0, 0, -10])).toEqual([450, 300]);
	});
});

describe("the countdown before a recording", () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it("says 3 at once, then 2 and 1 a second apart, and is done a second after 1", () => {
		vi.useFakeTimers();
		const heard: (number | string)[] = [];
		countdown(3, { tick: (n) => heard.push(n), done: () => heard.push("done") });
		expect(heard).toEqual([3]);
		vi.advanceTimersByTime(999);
		expect(heard).toEqual([3]);
		vi.advanceTimersByTime(1);
		expect(heard).toEqual([3, 2]);
		vi.advanceTimersByTime(1000);
		expect(heard).toEqual([3, 2, 1]);
		vi.advanceTimersByTime(999);
		expect(heard).toEqual([3, 2, 1]);
		vi.advanceTimersByTime(1);
		expect(heard).toEqual([3, 2, 1, "done"]);
		vi.advanceTimersByTime(10_000);
		expect(heard).toEqual([3, 2, 1, "done"]);
		expect(vi.getTimerCount()).toBe(0);
	});

	it("says nothing more once cancelled, and never begins", () => {
		vi.useFakeTimers();
		const heard: (number | string)[] = [];
		const cancel = countdown(3, { tick: (n) => heard.push(n), done: () => heard.push("done") });
		vi.advanceTimersByTime(1500);
		expect(heard).toEqual([3, 2]);
		cancel();
		expect(vi.getTimerCount()).toBe(0);
		vi.advanceTimersByTime(10_000);
		expect(heard).toEqual([3, 2]);
		// Again: nothing.
		cancel();
	});

	it("is done at once with nothing to count", () => {
		vi.useFakeTimers();
		const heard: (number | string)[] = [];
		countdown(0, { tick: (n) => heard.push(n), done: () => heard.push("done") });
		expect(heard).toEqual(["done"]);
		expect(vi.getTimerCount()).toBe(0);
	});
});

describe("the menu's choices, remembered", () => {
	it("are the defaults with nothing stored, the countdown on", () => {
		expect(readCaptureChoices(null)).toEqual(CAPTURE_DEFAULTS);
		expect(CAPTURE_DEFAULTS.countdown).toBe(true);
		expect(readCaptureChoices("not json")).toEqual(CAPTURE_DEFAULTS);
		expect(readCaptureChoices("[1,2]")).toEqual(CAPTURE_DEFAULTS);
	});

	it("come back as they were stored", () => {
		const chosen = {
			tab: "video" as const,
			size: "custom" as const,
			custom: { width: 1080, height: 1350, keep: false, lead: "height" as const },
			format: "jpeg" as const,
			video: "1440p" as const,
			videoFormat: "webm" as const,
			rate: 24 as const,
			quality: "max" as const,
			countdown: false,
		};
		expect(readCaptureChoices(JSON.stringify(chosen))).toEqual(chosen);
	});

	it("take the default for anything that is no longer a choice", () => {
		const got = readCaptureChoices(
			JSON.stringify({
				tab: "gif",
				size: "8k",
				custom: { width: -4, height: 99999, keep: "yes", lead: "depth" },
				format: "webp",
				video: "1080p",
				videoFormat: "avi",
				rate: 120,
				quality: 3,
				countdown: "on",
			}),
		);
		expect(got).toEqual({
			...CAPTURE_DEFAULTS,
			custom: { ...CAPTURE_DEFAULTS.custom, height: CAPTURE_LONGEST },
			video: "1080p",
		});
	});
});

describe("a screenshot's steps", () => {
	function host(fail?: "settle" | "read") {
		const did: string[] = [];
		const h: StillHost<string> = {
			hide: (on) => void did.push(on ? "hide" : "show"),
			resize: (size) => void did.push(size ? `resize ${sizeText(size)}` : "resize back"),
			settle: async () => {
				did.push("settle");
				if (fail === "settle") throw new Error("lost");
			},
			read: async () => {
				did.push("read");
				if (fail === "read") throw new Error("no image");
				return "picture";
			},
		};
		return { did, h };
	}

	it("hide the editor's marks, draw at the size, settle, read, and put the view back", async () => {
		const { did, h } = host();
		await expect(captureStill(h, { width: 960, height: 640 })).resolves.toBe("picture");
		expect(did).toEqual(["hide", "resize 960 × 640", "settle", "read", "resize back", "show"]);
	});

	it("put the view back when a step fails", async () => {
		for (const fail of ["settle", "read"] as const) {
			const { did, h } = host(fail);
			await expect(captureStill(h, { width: 8, height: 8 })).rejects.toThrow();
			expect(did.slice(-2)).toEqual(["resize back", "show"]);
		}
	});

	it("hide the selection, the hover, the handles, the overlay, the pivot and the drag's box", () => {
		expect([...CAPTURE_HIDES].sort()).toEqual(
			["handles", "hover", "marquee", "overlay", "pivot", "selection"].sort(),
		);
	});
});

describe("the Capture setting", () => {
	const original = globalThis.localStorage;
	afterEach(() => {
		Object.defineProperty(globalThis, "localStorage", { value: original, configurable: true });
	});
	const stored = (value: unknown) =>
		Object.defineProperty(globalThis, "localStorage", {
			value: {
				getItem: () => JSON.stringify(value),
				setItem: () => undefined,
				removeItem: () => undefined,
			},
			configurable: true,
		});

	it("follows the stored choice, on by default, in either channel", () => {
		stored({ capture: false });
		expect(readPreferences().capture).toBe(false);
		stored({});
		expect(readPreferences().capture).toBe(true);
	});
});
