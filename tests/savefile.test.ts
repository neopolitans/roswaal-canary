import { describe, expect, it } from "vitest";
import { sharesFiles } from "../src/extensions/placeEditor/app/saveFile.js";

const WIN =
	"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const MAC =
	"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Safari/605.1.15";
const IPHONE =
	"Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1";
const ANDROID =
	"Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";

describe("where a saved file goes", () => {
	it("goes to the share sheet on an iPad, which calls itself a Mac with touch points, and an iPhone", () => {
		expect(sharesFiles({ userAgent: MAC, maxTouchPoints: 5, platform: "MacIntel" })).toBe(true);
		expect(sharesFiles({ userAgent: IPHONE, maxTouchPoints: 5 })).toBe(true);
	});

	it("downloads on Windows, even with a touch screen or a pen, on Android, and on a Mac", () => {
		expect(sharesFiles({ userAgent: WIN, maxTouchPoints: 10, platform: "Win32" })).toBe(false);
		expect(sharesFiles({ userAgent: WIN, maxTouchPoints: 0, platform: "Win32" })).toBe(false);
		expect(sharesFiles({ userAgent: ANDROID, maxTouchPoints: 5, platform: "Linux armv8l" })).toBe(
			false,
		);
		expect(sharesFiles({ userAgent: MAC, maxTouchPoints: 0, platform: "MacIntel" })).toBe(false);
	});
});
