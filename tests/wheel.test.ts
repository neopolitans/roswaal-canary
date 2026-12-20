/**
 * What scrolling over the graph does.
 *
 * A mouse wheel zoomed and always had; a trackpad's two-finger drag is the same
 * event, so on a Mac the graph could be zoomed and never moved. `auto` is
 * decided per machine rather than stored as its answer, which is the thing
 * worth pinning: a preferences blob synced from a Mac must not make a PC pan.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { COMPACT_QUERY } from "../src/app/panels.js";
import { DEFAULTS, readPreferences, WHEEL_CHOICES, wheelAction } from "../src/app/preferences.js";
import {
	GesturePinch,
	scrollInverted,
	wheelScroll,
} from "../src/extensions/placeEditor/app/viewport/tools.js";

describe("scrolling the graph", () => {
	it("pans on Apple's platforms and zooms elsewhere, when left automatic", () => {
		expect(wheelAction("auto", "MacIntel")).toBe("pan");
		expect(wheelAction("auto", "macOS")).toBe("pan");
		// An iPad asking for the desktop site says it is a Mac; one that does
		// not says so plainly.
		expect(wheelAction("auto", "iPad")).toBe("pan");
		expect(wheelAction("auto", "Chrome OS")).toBe("pan");
		expect(wheelAction("auto", "ChromeOS")).toBe("pan");
		expect(wheelAction("auto", "CrOS")).toBe("pan");
		expect(wheelAction("auto", "Win32")).toBe("zoom");
		expect(wheelAction("auto", "Windows")).toBe("zoom");
		expect(wheelAction("auto", "Linux x86_64")).toBe("zoom");
		expect(wheelAction("auto", "")).toBe("zoom");
	});

	it("does what it was told when told", () => {
		expect(wheelAction("zoom", "MacIntel")).toBe("zoom");
		expect(wheelAction("pan", "Win32")).toBe("pan");
	});

	it("starts automatic, and offers each choice once", () => {
		expect(DEFAULTS.wheel).toBe("auto");
		// No storage in Vitest: the private-window case, which is the defaults.
		expect(readPreferences().wheel).toBe("auto");
		const values = WHEEL_CHOICES.map((c) => c.value);
		expect(new Set(values).size).toBe(values.length);
		expect(values).toContain(DEFAULTS.wheel);
	});
});

describe("the phone layout", () => {
	const limit = (axis: "width" | "height") => {
		const pattern = axis === "width" ? /max-width:\s*(\d+)px/ : /max-height:\s*(\d+)px/;
		return Number(pattern.exec(COMPACT_QUERY)?.[1]);
	};

	/**
	 * By size alone: an iPhone 14 Pro is 393 by 852, too narrow standing up and
	 * too short lying down. A desktop window the size of an iPad Mini (744 by
	 * 1133) keeps its docks; an iPad itself gets drawers for being a touch
	 * screen, below.
	 */
	it("draws docks as drawers at a phone's size either way up, and not at a tablet's", () => {
		expect(limit("width")).toBeLessThan(744);
		expect(limit("width")).toBeGreaterThanOrEqual(393);
		expect(limit("height")).toBeLessThan(744);
		expect(limit("height")).toBeGreaterThanOrEqual(393);
	});
});

describe("a touch screen of any size", () => {
	const TOUCH = "(hover: none) and (pointer: coarse)";

	/**
	 * An iPad is wider than any phone breakpoint, so the drawers reach it by
	 * asking what the screen is rather than how big. The editor asks in
	 * `COMPACT_QUERY` and the docs in the stylesheet; one without the other
	 * is an iPad with drawers in one window and columns in the next.
	 */
	it("gets the drawers in the editor and the contents button in the docs", () => {
		expect(COMPACT_QUERY).toContain(TOUCH);
		const css = readFileSync(new URL("../src/app/theme.css", import.meta.url), "utf8");
		expect(css).toContain(`@media (max-width: 760px), ${TOUCH} {`);
	});
});

const ev = (over: Partial<Parameters<typeof wheelScroll>[0]>) => ({
	deltaX: 0,
	deltaY: 0,
	deltaMode: 0,
	ctrlKey: false,
	metaKey: false,
	shiftKey: false,
	altKey: false,
	...over,
});
const zoomOf = (s: ReturnType<typeof wheelScroll>) => (s.kind === "zoom" ? s.factor : Number.NaN);

describe("scrolling the 3D view", () => {
	it("zooms with a wheel, and Shift sets the speed, where scrolling zooms", () => {
		expect(wheelScroll(ev({ deltaY: 8 }), 600, false).kind).toBe("zoom");
		expect(wheelScroll(ev({ deltaY: 100, shiftKey: true }), 600, false)).toEqual({
			kind: "speed",
			d: 100,
		});
	});

	it("orbits with two fingers, pans with Shift, where scrolling pans", () => {
		expect(wheelScroll(ev({ deltaX: 4, deltaY: 6 }), 600, true).kind).toBe("orbit");
		expect(wheelScroll(ev({ deltaX: 4, deltaY: 6, shiftKey: true }), 600, true)).toEqual({
			kind: "pan",
			dx: -4,
			dy: -6,
		});
		expect(wheelScroll(ev({ deltaY: 6, altKey: true }), 600, true).kind).toBe("speed");
	});

	it("zooms with a pinch or a mouse wheel's notch on any machine", () => {
		expect(wheelScroll(ev({ deltaY: 3, ctrlKey: true }), 600, true).kind).toBe("zoom");
		expect(wheelScroll(ev({ deltaY: 100 }), 600, true).kind).toBe("zoom");
		expect(wheelScroll(ev({ deltaY: -120 }), 600, true).kind).toBe("zoom");
		expect(wheelScroll(ev({ deltaY: 3, deltaMode: 1 }), 600, true).kind).toBe("zoom");
	});
	/**
	 * What each browser sends. Chrome, Edge and Firefox: a pinch is Ctrl+wheel
	 * with small fractional pixel deltas. Safari on a Mac: gesturestart,
	 * gesturechange and gestureend, each followed by a Ctrl+wheel of deltaY
	 * -100 times that event's magnification unless the gesture event was
	 * cancelled (WebKit's fast/events/gesture/wheel-from-gesture.html). A mouse
	 * wheel: 100 or 120 pixels a notch, or 3 lines in Firefox.
	 */
	it("follows a Chrome or Safari pinch's small deltas, and steps a mouse's notch", () => {
		// Chrome's pinch, and Safari's wheel after a gesture event left alone.
		for (const deltaY of [2.3, -0.7, -1.5, 4]) {
			expect(zoomOf(wheelScroll(ev({ deltaY, ctrlKey: true }), 600, true))).toBeCloseTo(
				Math.exp(deltaY * 0.01),
			);
		}
		// A notch with Ctrl: one step, whatever its size.
		const step = Math.exp(0.12);
		expect(zoomOf(wheelScroll(ev({ deltaY: 100, ctrlKey: true }), 600, true))).toBeCloseTo(step);
		expect(zoomOf(wheelScroll(ev({ deltaY: -120, ctrlKey: true }), 600, false))).toBeCloseTo(
			1 / step,
		);
		expect(
			zoomOf(wheelScroll(ev({ deltaY: 3, deltaMode: 1, ctrlKey: true }), 600, true)),
		).toBeCloseTo(step);
	});

	it("follows Safari's pinch frame by frame from its gesture events", () => {
		const pinch = new GesturePinch();
		expect(pinch.active).toBe(false);
		// Outside a pinch a gesturechange moves nothing.
		expect(pinch.change(1.5)).toBe(1);
		pinch.start(1);
		expect(pinch.active).toBe(true);
		let dist = 40;
		const scales = [1.02, 1.05, 1.09, 1.14, 1.2, 1.25];
		for (const scale of scales) {
			const factor = pinch.change(scale);
			// Every frame moves, and none by a step's worth.
			expect(factor).toBeLessThan(1);
			expect(factor).toBeGreaterThan(Math.exp(-0.12));
			dist *= factor;
		}
		// Spread to 1.25 times: the camera is 1.25 times nearer.
		expect(dist).toBeCloseTo(40 / 1.25);
		// Pinched back in, it goes back out.
		expect(pinch.change(1)).toBeCloseTo(1.25);
		pinch.end();
		expect(pinch.active).toBe(false);
		expect(pinch.change(2)).toBe(1);
	});

	it("ignores a gesture scale that is no scale", () => {
		const pinch = new GesturePinch();
		pinch.start(Number.NaN);
		expect(pinch.change(0)).toBe(1);
		expect(pinch.change(Number.POSITIVE_INFINITY)).toBe(1);
		expect(pinch.change(2)).toBeCloseTo(0.5);
	});
});

describe("a trackpad's scroll direction in the 3D view", () => {
	/**
	 * The fingers moving right and down. Traditional scrolling (Windows,
	 * ChromeOS by default) reports deltas of the fingers' sign; natural
	 * scrolling (macOS and iPadOS by default) the opposite sign.
	 */
	const traditional = { deltaX: 4, deltaY: 6 };
	const natural = { deltaX: -4, deltaY: -6 };
	const safari = (inverted: boolean) => ({ webkitDirectionInvertedFromDevice: inverted });

	it("reads Safari's flag on a Mac, and takes natural scrolling on Apple's platforms otherwise", () => {
		// Safari on a Mac says which, either way.
		expect(scrollInverted(safari(true), "MacIntel", 0)).toBe(true);
		expect(scrollInverted(safari(false), "MacIntel", 0)).toBe(false);
		// Chrome on a Mac has no flag: macOS's default, natural.
		expect(scrollInverted({}, "macOS", 0)).toBe(true);
		expect(scrollInverted({}, "MacIntel", 0)).toBe(true);
		// Safari on an iPad always says false, and the desktop site says Mac.
		expect(scrollInverted(safari(false), "MacIntel", 5)).toBe(true);
		expect(scrollInverted(safari(false), "iPad", 5)).toBe(true);
		// Windows, ChromeOS and Linux as they report.
		for (const platform of ["Win32", "Windows", "CrOS", "Chrome OS", "Linux x86_64", ""]) {
			expect(scrollInverted({}, platform, 0)).toBe(false);
			expect(scrollInverted(safari(true), platform, 0)).toBe(false);
		}
	});

	it("orbits and pans the fingers' way, whatever the scroll direction", () => {
		// The same stroke, as a Chromebook and a Mac report it.
		const chromebook = wheelScroll(ev(traditional), 600, true, { inverted: false });
		const mac = wheelScroll(ev(natural), 600, true, { inverted: true });
		expect(chromebook).toEqual({ kind: "orbit", dx: 4 * -0.6, dy: 6 * -0.6 });
		expect(mac).toEqual(chromebook);
		// Without a way given, as before: the deltas as traditional scrolling's.
		expect(wheelScroll(ev(traditional), 600, true)).toEqual(chromebook);
		const pan = { kind: "pan", dx: -4, dy: -6 };
		expect(wheelScroll(ev({ ...traditional, shiftKey: true }), 600, true)).toEqual(pan);
		expect(wheelScroll(ev({ ...natural, shiftKey: true }), 600, true, { inverted: true })).toEqual(
			pan,
		);
		// Alt's speed: fingers up is the same step on either.
		const up = (s: ReturnType<typeof wheelScroll>) => (s.kind === "speed" ? Math.sign(s.d) : 0);
		expect(up(wheelScroll(ev({ deltaY: -6, altKey: true }), 600, true))).toBe(-1);
		expect(up(wheelScroll(ev({ deltaY: 6, altKey: true }), 600, true, { inverted: true }))).toBe(
			-1,
		);
	});

	it("turns the orbit round with Invert orbit, and nothing else", () => {
		for (const inverted of [false, true]) {
			const stroke = inverted ? natural : traditional;
			expect(wheelScroll(ev(stroke), 600, true, { inverted, invertOrbit: true })).toEqual({
				kind: "orbit",
				dx: 4 * 0.6,
				dy: 6 * 0.6,
			});
			expect(
				wheelScroll(ev({ ...stroke, shiftKey: true }), 600, true, { inverted, invertOrbit: true }),
			).toEqual({ kind: "pan", dx: -4, dy: -6 });
		}
		// A pinch and a notch are as they were.
		const way = { inverted: true, invertOrbit: true };
		expect(zoomOf(wheelScroll(ev({ deltaY: 3, ctrlKey: true }), 600, true, way))).toBeCloseTo(
			Math.exp(0.03),
		);
		expect(zoomOf(wheelScroll(ev({ deltaY: 100 }), 600, true, way))).toBeCloseTo(
			Math.exp(100 * 0.0012),
		);
	});

	it("keeps Invert orbit off unless turned on, and ignores anything else stored", () => {
		expect(DEFAULTS.invertOrbit).toBe(false);
		expect(readPreferences().invertOrbit).toBe(false);
		const original = globalThis.localStorage;
		const stored = (value: unknown) =>
			Object.defineProperty(globalThis, "localStorage", {
				value: {
					getItem: () => JSON.stringify(value),
					setItem: () => undefined,
					removeItem: () => undefined,
				},
				configurable: true,
			});
		try {
			stored({ invertOrbit: true });
			expect(readPreferences().invertOrbit).toBe(true);
			stored({ invertOrbit: "yes" });
			expect(readPreferences().invertOrbit).toBe(false);
		} finally {
			Object.defineProperty(globalThis, "localStorage", { value: original, configurable: true });
		}
	});
});
