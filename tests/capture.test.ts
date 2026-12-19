/**
 * Capturing the 3D view (viewport/capture.ts): the pixels a size choice
 * comes to, a capture's file name, the container a browser records, what
 * is hidden meanwhile, and the order a screenshot's steps go in. The
 * `capture` setting is canary's alone, as the 1.2.0 layout is.
 */

import { afterEach, describe, expect, it } from "vitest";

import { IS_CANARY } from "../src/app/channel.js";
import { readPreferences } from "../src/app/preferences.js";
import {
	CAPTURE_HIDES,
	CAPTURE_LONGEST,
	CAPTURE_MOST,
	captureFileName,
	captureSize,
	captureStill,
	type StillHost,
	sizeText,
	videoBitrate,
	videoType,
} from "../src/extensions/placeEditor/app/viewport/capture.js";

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

	it("is WebM with VP9 where the browser records it, then VP8", () => {
		expect(
			videoType(only("video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4")),
		).toEqual({ mime: "video/webm;codecs=vp9", ext: "webm" });
		expect(videoType(only("video/webm;codecs=vp8", "video/webm"))).toEqual({
			mime: "video/webm;codecs=vp8",
			ext: "webm",
		});
	});

	it("is MP4 where that is all the browser records", () => {
		expect(videoType(only("video/mp4;codecs=avc1.42E01E", "video/mp4"))).toEqual({
			mime: "video/mp4;codecs=avc1.42E01E",
			ext: "mp4",
		});
		expect(videoType(only("video/mp4"))).toEqual({ mime: "video/mp4", ext: "mp4" });
	});

	it("is nothing where the browser records none, or throws when asked", () => {
		expect(videoType(() => false)).toBeNull();
		expect(
			videoType(() => {
				throw new Error("no");
			}),
		).toBeNull();
	});

	it("has bits for its pixels, within bounds", () => {
		expect(videoBitrate({ width: 1920, height: 1080 }, 60)).toBe(12_441_600);
		expect(videoBitrate({ width: 640, height: 360 }, 30)).toBe(4_000_000);
		expect(videoBitrate({ width: 5120, height: 2880 }, 60)).toBe(40_000_000);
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

describe("the Capture setting by channel", () => {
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

	it.runIf(!IS_CANARY)("stays off in a stable build, even stored on by a canary one", () => {
		stored({ capture: true });
		expect(readPreferences().capture).toBe(false);
		stored({});
		expect(readPreferences().capture).toBe(false);
	});

	it.runIf(IS_CANARY)("follows the stored choice in a canary build, on by default", () => {
		stored({ capture: false });
		expect(readPreferences().capture).toBe(false);
		stored({});
		expect(readPreferences().capture).toBe(true);
	});
});
