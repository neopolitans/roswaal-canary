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
import {
	DEFAULTS,
	isMac,
	readPreferences,
	WHEEL_CHOICES,
	wheelAction,
} from "../src/app/preferences.js";
import {
	GesturePinch,
	MIN_DIST,
	TrackpadSense,
	wheelScroll,
	zoomThrough,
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

describe("a trackpad's orbit in the 3D view", () => {
	/** A stroke's deltas, as the browser reports them, whatever the system's scroll direction. */
	const stroke = { deltaX: 4, deltaY: 6 };

	it("turns by the deltas as they come, on every platform", () => {
		// As in 1.1.0-rc.5: the orbit and pan are the deltas' own, with no
		// platform and no natural-scrolling flip.
		expect(wheelScroll(ev(stroke), 600, true)).toEqual({
			kind: "orbit",
			dx: 4 * -0.6,
			dy: 6 * -0.6,
		});
		expect(wheelScroll(ev({ ...stroke, shiftKey: true }), 600, true)).toEqual({
			kind: "pan",
			dx: -4,
			dy: -6,
		});
		expect(wheelScroll(ev({ deltaY: -6, altKey: true }), 600, true)).toEqual({
			kind: "speed",
			d: -6,
		});
		// Safari's flag is not read: nothing in the 3D view's input looks at it.
		for (const file of ["tools.ts", "controller.ts"]) {
			const source = readFileSync(
				new URL(`../src/extensions/placeEditor/app/viewport/${file}`, import.meta.url),
				"utf8",
			);
			expect(source).not.toContain("webkitDirectionInvertedFromDevice");
		}
	});

	it("turns a Mac's sideways orbit round, and leaves up and down", () => {
		// The author on a MacBook (1.1.0-rc.6): up and down were right, sideways was not.
		expect(wheelScroll(ev(stroke), 600, true, { mac: true })).toEqual({
			kind: "orbit",
			dx: 4 * 0.6,
			dy: 6 * -0.6,
		});
		// Invert orbit turns both round from there.
		expect(wheelScroll(ev(stroke), 600, true, { mac: true, flipX: true, flipY: true })).toEqual({
			kind: "orbit",
			dx: 4 * -0.6,
			dy: 6 * 0.6,
		});
		// Pan and speed are the same on a Mac.
		expect(wheelScroll(ev({ ...stroke, shiftKey: true }), 600, true, { mac: true })).toEqual({
			kind: "pan",
			dx: -4,
			dy: -6,
		});
		expect(isMac("MacIntel")).toBe(true);
		expect(isMac("macOS")).toBe(true);
		expect(isMac("iPad")).toBe(false);
		expect(isMac("Win32")).toBe(false);
		expect(isMac("CrOS")).toBe(false);
	});

	it("flips sideways and up and down each on its own, on a Mac and off it", () => {
		for (const mac of [false, true]) {
			const plain = wheelScroll(ev(stroke), 600, true, { mac }) as { dx: number; dy: number };
			expect(wheelScroll(ev(stroke), 600, true, { mac, flipX: true })).toMatchObject({
				dx: -plain.dx,
				dy: plain.dy,
			});
			expect(wheelScroll(ev(stroke), 600, true, { mac, flipY: true })).toMatchObject({
				dx: plain.dx,
				dy: -plain.dy,
			});
		}
	});

	it("turns the orbit round with both flips, and nothing else", () => {
		const way = { flipX: true, flipY: true };
		expect(wheelScroll(ev(stroke), 600, true, way)).toEqual({
			kind: "orbit",
			dx: 4 * 0.6,
			dy: 6 * 0.6,
		});
		expect(wheelScroll(ev({ ...stroke, shiftKey: true }), 600, true, way)).toEqual({
			kind: "pan",
			dx: -4,
			dy: -6,
		});
		expect(wheelScroll(ev({ deltaY: -6, altKey: true }), 600, true, way)).toEqual({
			kind: "speed",
			d: -6,
		});
		// A pinch and a notch are as they were.
		expect(zoomOf(wheelScroll(ev({ deltaY: 3, ctrlKey: true }), 600, true, way))).toBeCloseTo(
			Math.exp(0.03),
		);
		expect(zoomOf(wheelScroll(ev({ deltaY: 100 }), 600, true, way))).toBeCloseTo(
			Math.exp(100 * 0.0012),
		);
	});

	it("keeps the flips off unless turned on, and Invert orbit's choice from before for both", () => {
		const flips = () => [readPreferences().flipOrbitX, readPreferences().flipOrbitY];
		expect(flips()).toEqual([false, false]);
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
			expect(flips()).toEqual([true, true]);
			stored({ invertOrbit: true, flipOrbitX: false, flipOrbitY: true });
			expect(flips()).toEqual([false, true]);
			stored({ invertOrbit: "yes", flipOrbitX: 1 });
			expect(flips()).toEqual([false, false]);
		} finally {
			Object.defineProperty(globalThis, "localStorage", { value: original, configurable: true });
		}
	});

	it("zooms through the point it orbits, never onto it", () => {
		// Far out, as before.
		expect(zoomThrough(40, 0.5)).toEqual({ dist: 20, advance: 0 });
		expect(zoomThrough(MIN_DIST, 2)).toEqual({ dist: MIN_DIST * 2, advance: 0 });
		// Past the least distance: the camera moves forward by all the zoom
		// asked, the rest of it carrying the point ahead.
		const at = zoomThrough(3, 0.5);
		expect(at.dist).toBe(MIN_DIST);
		expect(at.advance).toBeCloseTo(0.5);
		expect(3 - at.dist + at.advance).toBeCloseTo(1.5);
		// Fully in, every step still goes forward, and the distance holds.
		let dist = MIN_DIST;
		let travelled = 0;
		for (let i = 0; i < 10; i++) {
			const z = zoomThrough(dist, Math.exp(-0.12));
			expect(z.dist).toBeGreaterThanOrEqual(MIN_DIST);
			expect(z.advance).toBeGreaterThan(0);
			dist = z.dist;
			travelled += z.advance;
		}
		expect(dist).toBe(MIN_DIST);
		expect(travelled).toBeGreaterThan(2);
		// A Profiler pose nearer than that stays as near; out is out.
		expect(zoomThrough(0.5, 0.5)).toEqual({ dist: 0.5, advance: 0.25 });
		expect(zoomThrough(0.5, 2)).toEqual({ dist: 1, advance: 0 });
		// No factor to speak of moves nothing.
		expect(zoomThrough(10, Number.NaN)).toEqual({ dist: 10, advance: 0 });
	});
});

describe("a trackpad told from a mouse, where the browser does not say", () => {
	/** Scrolls 16 ms apart, `at` apart from the last run, as `wheelDelta` pairs. */
	const run = (sense: TrackpadSense, at: number, list: [number, number][], ctrlKey = false) =>
		list.map(([x, y], i) =>
			sense.read({
				deltaX: -x / 1.2,
				deltaY: -y / 1.2,
				deltaMode: 0,
				ctrlKey,
				timeStamp: at + i * 16,
				wheelDeltaX: x,
				wheelDeltaY: y,
			}),
		);

	it("takes a wheel's notches for a mouse, fast or slow, and a finer wheel's parts", () => {
		const sense = new TrackpadSense();
		expect(
			run(sense, 0, [
				[0, 120],
				[0, 240],
				[0, -120],
			]),
		).toEqual([false, false, false]);
		expect(
			run(sense, 1000, [
				[0, 15],
				[0, 30],
				[0, 60],
			]),
		).toEqual([false, false, false]);
	});

	it("knows fingers from one event both ways, or a third amount no wheel sends, and through the run", () => {
		const sense = new TrackpadSense();
		expect(
			run(sense, 0, [
				[0, 4],
				[0, 9],
				[0, 17],
				[0, 60],
				[0, 120],
			]),
		).toEqual([false, false, true, true, true]);
		// The next swipe's first event could be a fine wheel's: it is as the last was.
		expect(run(sense, 1000, [[0, 15]])).toEqual([true]);
		expect(run(new TrackpadSense(), 0, [[2, 31]])).toEqual([true]);
	});

	it("takes a wheel with a notch of its own for a mouse, and goes back to it", () => {
		const own: [number, number][] = [
			[0, 80],
			[0, 80],
			[0, -161],
			[0, 240],
			[0, 80],
		];
		expect(run(new TrackpadSense(), 0, own)).toEqual([false, false, false, false, false]);
		const sense = new TrackpadSense();
		run(sense, 0, [[3, 4]]);
		expect(run(sense, 1000, own).at(-1)).toBe(false);
	});

	it("goes back to a mouse at a run that begins on a notch, and at lines", () => {
		const sense = new TrackpadSense();
		run(sense, 0, [[1, 4]]);
		expect(run(sense, 1000, [[0, -120]])).toEqual([false]);
		run(sense, 2000, [[3, 4]]);
		expect(
			sense.read({ deltaX: 0, deltaY: 3, deltaMode: 1, ctrlKey: false, timeStamp: 3000 }),
		).toBe(false);
	});

	it("learns nothing from a pinch", () => {
		expect(run(new TrackpadSense(), 0, [[0, 7]], true)).toEqual([false]);
	});

	it("orbits, and with Shift pans, even where a swipe's step is a round hundred", () => {
		const way = { fingers: true };
		expect(wheelScroll(ev({ deltaY: 100 }), 600, true, way).kind).toBe("orbit");
		expect(wheelScroll(ev({ deltaY: 7, shiftKey: true }), 600, true, way).kind).toBe("pan");
		expect(wheelScroll(ev({ deltaY: 7, ctrlKey: true }), 600, true, way).kind).toBe("zoom");
	});
});
