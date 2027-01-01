/** Pencil Settings and the Stabiliser (`core/sketches/steady.ts`, `sketches/steadied.ts`): whoever changes nothing draws just as before. */

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	changeSent,
	lineMark,
	readChange,
	type SketchChange,
	sketchChange,
	withChange,
} from "../src/core/sketches/change.js";
import { grained, POINT } from "../src/core/sketches/line.js";
import type { SketchLine } from "../src/core/sketches/sketch.js";
import {
	STEADY_MOST,
	Steady,
	type SteadyPlace,
	steadyLag,
	steadyLevel,
	steadySaid,
	steadyString,
} from "../src/core/sketches/steady.js";
import type { HandEvent } from "../src/extensions/placeEditor/app/shapes/hands.js";
import {
	choosePen,
	keptPen,
	onPen,
	penOf,
	penSeen,
	readHandChoice,
} from "../src/extensions/placeEditor/app/shapes/pen.js";
import { HAND, PEN } from "../src/extensions/placeEditor/app/shapes/strokes.js";
import { steadyKey, steadyTyped } from "../src/extensions/placeEditor/app/sketches/SteadyMenu.jsx";
import {
	SHOWN_HIGH,
	SHOWN_WIDE,
	STEPS,
	stepShown,
	writtenBy,
} from "../src/extensions/placeEditor/app/sketches/steadyShown.js";
import { startShown } from "../src/extensions/placeEditor/settings/lineStart.js";
import { allTold, CASES, drawnBy, type HandCase, heard, told } from "./handstoday.js";
import { clock, event, round } from "./shapeshand.js";
import { linesOf, open, type Sketching, see } from "./sketching.js";

const TODAY = JSON.parse(readFileSync("tests/fixtures/handstoday.json", "utf8")) as Record<
	string,
	(string | number)[][]
>;

beforeEach(() => {
	const kept = new Map<string, string>();
	vi.stubGlobal("localStorage", {
		getItem: (key: string) => kept.get(key) ?? null,
		setItem: (key: string, value: string) => kept.set(key, value),
	});
	vi.useFakeTimers();
	clock.now = 1000;
	vi.spyOn(performance, "now").mockImplementation(() => clock.now);
	penSeen.yes = false;
});
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

const settled = async () => {
	for (let i = 0; i < 5; i++) await Promise.resolve();
};
/** Frame after frame for `ms` milliseconds, as a view that draws nothing else gives them. */
async function frames({ session }: Sketching, ms: number): Promise<void> {
	for (let t = 0; t < ms; t += 16) {
		clock.now += 16;
		session.frame();
		await settled();
	}
}
/** A paper to draw on, by a hand whose stabiliser is at `steady`. */
function paper(steady: number, tool: "pencil" | "ink" = "pencil"): Sketching {
	for (const kind of ["apple", "pen", "hand"] as const) choosePen(kind, { steady });
	const on = open();
	on.session.addPaper("facing");
	on.session.take(tool);
	return on;
}
type Told = readonly [x: number, y: number, pressure: number];
/** What a pen says, a place every 4 ms. */
const penned = (places: readonly Told[], more: Partial<HandEvent> = {}): HandEvent[] =>
	places.map(([x, y, pressure], i) =>
		event(x, y, {
			type: i === 0 ? "pointerdown" : "pointermove",
			pointerType: "pen",
			pressure,
			altitudeAngle: 1.4,
			timeStamp: clock.now + i * 4,
			...more,
		}),
	);
const pressOf = ({ points }: SketchLine): number[] =>
	Array.from({ length: points.length / POINT }, (_, i) => points[i * POINT + 3]);
/** How hard it is pressed so far along it, 0 to 1, of a straight one. */
const pressAt = (line: SketchLine, share: number): number => {
	const { points } = line;
	const n = points.length / POINT;
	const [a, b] = [spotOf(line, 0), spotOf(line, -1)];
	const far = Math.hypot(b[0] - a[0], b[1] - a[1]) * share;
	for (let i = 1; i < n; i++) {
		const [p, q] = [i - 1, i].map((k) => Math.hypot(...spotOf(line, k).map((v, c) => v - a[c])));
		if (q >= far) {
			const s = (far - p) / (q - p);
			return points[(i - 1) * POINT + 3] * (1 - s) + points[i * POINT + 3] * s;
		}
	}
	return points[(n - 1) * POINT + 3];
};
/** Where it is on the page: a paper that faces the eye. */
const spotOf = (line: SketchLine, i: number): [number, number] => {
	const o = (i < 0 ? line.points.length / POINT + i : i) * POINT;
	return [line.points[o], line.points[o + 1]];
};
const sizeOf = ({ points }: SketchLine): [number, number] => {
	const all = (k: number) =>
		Array.from({ length: points.length / POINT }, (_, i) => points[i * POINT + k]);
	return [0, 1].map((k) => Math.max(...all(k)) - Math.min(...all(k))) as [number, number];
};

describe("a hand that has changed nothing", () => {
	it.each(CASES.map((one) => [one.name, one] as const))(
		"draws as before: %s",
		async (name, one) => {
			const now = allTold(await drawnBy(one));
			const was = TODAY[name];
			expect(now.map((line) => line.length)).toEqual(was.map((line) => line.length));
			now.forEach((line, i) => {
				line.forEach((v, k) => {
					if (typeof v === "string") expect(v).toBe(was[i][k]);
					else expect(v, `${name}: ${k}`).toBeCloseTo(was[i][k] as number, 5);
				});
			});
		},
	);
});

describe("the stabiliser", () => {
	const through = (level: number, hand: readonly SteadyPlace[], lift = true): SteadyPlace[] => {
		const steady = new Steady(level);
		const out: SteadyPlace[] = [];
		for (const q of hand) steady.hear(q, out);
		if (lift) steady.lift(out);
		return out;
	};
	/** One hand, told `every` so many milliseconds. */
	const curve = (every: number, ms = 1600): SteadyPlace[] =>
		Array.from({ length: ms / every + 1 }, (_, i) => {
			const t = i * every;
			const at = [200 + t * 0.45 + 60 * Math.sin(t / 140), 300 + 90 * Math.cos(t / 190), 0.5];
			return { at, t };
		});
	const off = (p: SteadyPlace, line: readonly SteadyPlace[]): number => {
		let least = Number.POSITIVE_INFINITY;
		for (let i = 1; i < line.length; i++) {
			const [a, b] = [line[i - 1].at, line[i].at];
			const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
			const along = ((p.at[0] - a[0]) * dx + (p.at[1] - a[1]) * dy) / (dx * dx + dy * dy || 1);
			const s = Math.min(1, Math.max(0, along));
			least = Math.min(least, Math.hypot(p.at[0] - a[0] - dx * s, p.at[1] - a[1] - dy * s));
		}
		return least;
	};
	const LEVELS = Array.from({ length: STEADY_MOST }, (_, i) => i + 1);

	it("goes from Off by 1 to 15 to S1 to S5, each further behind than the one before", () => {
		expect([0, 1, 15, 16, 20].map(steadySaid)).toEqual(["Off", "1", "15", "S1", "S5"]);
		for (let level = 2; level <= 15; level++)
			expect(steadyLag(level)).toBeGreaterThan(steadyLag(level - 1));
		for (let level = 17; level <= 20; level++)
			expect(steadyString(level)).toBeGreaterThan(steadyString(level - 1));
		// Those for writing are close together, and the long ones are far apart.
		expect(steadyLag(5) - steadyLag(4)).toBeLessThan(20);
		expect(steadyLag(15) - steadyLag(14)).toBeGreaterThan(40);
		expect([-3, 2.4, 99, Number.NaN].map(steadyLevel)).toEqual([0, 2, 20, 0]);
	});

	it.each(LEVELS)("at level %i feels alike however often the hand is told of", (level) => {
		const [often, seldom] = [through(level, curve(1)), through(level, curve(16))];
		expect(Math.max(...often.map((p) => off(p, seldom)))).toBeLessThan(1);
		expect(Math.max(...seldom.map((p) => off(p, often)))).toBeLessThan(1);
	});

	it.each(LEVELS)("at level %i ends where the hand let go", (level) => {
		const hand = curve(4);
		const [x, y] = hand[hand.length - 1].at;
		const last = through(level, hand).at(-1);
		expect(last?.at[0]).toBeCloseTo(x, 6);
		expect(last?.at[1]).toBeCloseTo(y, 6);
		expect((last?.t ?? 0) - 1600).toBeLessThanOrEqual(262);
	});

	it("evens out a shake, and never goes past a hand that stops", () => {
		const shaky = Array.from({ length: 800 }, (_, i) => ({
			at: [100 + i * 0.8, 200 + 3 * Math.sin((i * 4 * 2 * Math.PI * 8) / 1000), 0.5],
			t: i * 4,
		}));
		const left = (level: number) =>
			Math.max(
				...through(level, shaky)
					.filter(({ at: [x] }) => x > 300 && x < 600)
					.map(({ at: [, y] }) => Math.abs(y - 200)),
			);
		expect(left(3)).toBeLessThan(1.6);
		expect(left(8)).toBeLessThan(0.3);
		expect(left(18)).toBeLessThan(0.4);
		const steady = new Steady(10);
		const out: SteadyPlace[] = [];
		for (let t = 0; t <= 300; t += 4) steady.hear({ at: [t * 2, 0, 0.5], t }, out);
		for (let t = 300; t < 2000; t += 16) steady.rest(t, out);
		expect(Math.max(...out.map(({ at: [x] }) => x))).toBeLessThanOrEqual(600);
		expect(steady.isThere).toBe(true);
	});

	it("keeps the weight of the hand's own way as it runs on, and not what the pen says as it lifts", () => {
		// Pressed hard all along, and lifted within the last 6 pixels.
		const hand = Array.from({ length: 41 }, (_, i) => ({
			at: [i * 3, 0, i > 38 ? 0.1 : 0.8],
			t: i * 4,
		}));
		for (const level of [3, 8, 18]) {
			const on = through(level, hand).filter(({ at: [x] }) => x > 20 && x < 108);
			expect(Math.min(...on.map(({ at: [, , press] }) => press))).toBeGreaterThan(0.6);
		}
	});
});

describe("a dot, at every step", () => {
	/** Down, 40 milliseconds, and up: it is pressed 0.5 at the most. */
	const tap = (x: number, y: number) =>
		penned([0.04, 0.16, 0.34, 0.5, 0.46, 0.3, 0.12].map((p, i) => [x + i * 0.1, y, p] as const));

	it.each([3, 8, 18])("a tap has its place and all its weight at level %i", async (steady) => {
		const on = paper(steady);
		await heard(on, tap(500, 400));
		await frames(on, 300);
		const [line] = linesOf(on);
		expect(line).toBeDefined();
		const at0 = paper(0);
		await heard(at0, tap(500, 400));
		const [own] = linesOf(at0);
		expect(spotOf(line, 0)[0]).toBeCloseTo(spotOf(own, 0)[0], 1);
		expect(spotOf(line, 0)[1]).toBeCloseTo(spotOf(own, 0)[1], 1);
		expect(Math.max(...pressOf(line))).toBeCloseTo(0.5, 2);
		// It is a dot, and no line to anywhere.
		expect(Math.max(...sizeOf(line))).toBeLessThan(0.1);
	});

	it.each([0, 3, 8, 18])("an i has its stroke and its dot at level %i", async (steady) => {
		const on = paper(steady);
		await heard(
			on,
			penned(Array.from({ length: 26 }, (_, i) => [500, 380 + i * 2.4, i > 23 ? 0.2 : 0.6])),
		);
		await frames(on, 300);
		clock.now += 120;
		await heard(on, tap(500, 350));
		await frames(on, 300);
		const [stroke, dot] = linesOf(on);
		expect(linesOf(on)).toHaveLength(2);
		// The stroke is as long as it was drawn, and firm nearly to its end.
		const [, tall] = sizeOf(stroke);
		const whole = paper(0);
		await heard(whole, penned(Array.from({ length: 26 }, (_, i) => [500, 380 + i * 2.4, 0.6])));
		expect(tall).toBeCloseTo(sizeOf(linesOf(whole)[0])[1], 1);
		for (const share of [0.2, 0.5, 0.8]) expect(pressAt(stroke, share)).toBeGreaterThan(0.5);
		// The dot is over it.
		expect(spotOf(dot, 0)[1]).toBeGreaterThan(spotOf(stroke, 0)[1]);
		for (const press of pressOf(dot)) expect(press).toBeCloseTo(0.5, 2);
	});

	it.each([0, 3, 8, 18])("a full stop is after its word at level %i", async (steady) => {
		const on = paper(steady);
		const word = Array.from({ length: 120 }, (_, i): Told => {
			const a = (i / 119) * Math.PI * 6;
			return [350 + i * 1.3 + 12 * Math.cos(a), 400 - 18 * Math.sin(a), 0.55];
		});
		await heard(on, penned(word));
		// The next begins before the word's tip has come to its end.
		clock.now += 30;
		await heard(on, tap(540, 412));
		await frames(on, 300);
		const [first, stop] = linesOf(on);
		expect(linesOf(on)).toHaveLength(2);
		expect(spotOf(stop, 0)[0]).toBeGreaterThan(spotOf(first, -1)[0]);
		for (const press of pressOf(stop)) expect(press).toBeCloseTo(0.5, 2);
	});
});

describe("a dot with the Stabiliser off", () => {
	const DEVICES = ["pen", "apple", "touch", "mouse"] as const;
	const TOOLS = ["pencil", "ink", "highlight", "wash"] as const;
	const hand = (device: (typeof DEVICES)[number], places: readonly (readonly [number, number])[]) =>
		places.map(([x, press], i) =>
			event(x, 400, {
				type: i === 0 ? "pointerdown" : "pointermove",
				...(device === "pen" || device === "apple"
					? { pointerType: "pen", pressure: device === "apple" ? press ** 2.6 : press }
					: { pointerType: device, pressure: 0.5 }),
				altitudeAngle: 1.4,
				timeStamp: clock.now + i * 6,
			}),
		);
	const drawn = async (
		device: (typeof DEVICES)[number],
		tool: (typeof TOOLS)[number],
		places: readonly (readonly [number, number])[],
	) => {
		const none = { name: "", device, tool, on: "paper" as const, every: 6, places: 2 };
		const on = await drawnBy(none);
		clock.now += 500;
		await heard(on, hand(device, places));
		await frames(on, 100);
		return pressOf(linesOf(on)[1]);
	};
	const TAP = [0.04, 0.16, 0.34, 0.5, 0.46, 0.3, 0.12];

	it.each(DEVICES.flatMap((device) => TOOLS.map((tool) => [device, tool] as const)))(
		"by %s, with %s, is as strong as it was pressed, still or a little drawn",
		async (device, tool) => {
			// A line pressed as hard as the tap was at the most, throughout.
			const whole = await drawn(
				device,
				tool,
				Array.from({ length: 40 }, (_, i) => [500 + i * 5, i === 30 ? 0.501 : 0.5]),
			);
			const pressed = device === "pen" || device === "apple";
			// One that no pressure is known of is firmer as it goes on, by its pace.
			const least = pressed ? whole[whole.length >> 1] - 0.01 : 0.49;
			for (const go of [0, 0.6, 5]) {
				const dot = await drawn(
					device,
					tool,
					TAP.map((press, i) => [500 + (i / 6) * go, press]),
				);
				// A mouse and a finger draw the ends of what is no longer a point out thin, as before.
				expect(Math.max(...dot), `${go}`).toBeGreaterThan(least);
				if (!pressed) continue;
				expect(Math.min(...dot), `${go}`).toBeGreaterThan(least);
				expect(Math.max(...dot), `${go}`).toBeLessThan(least + 0.02);
			}
		},
	);

	it("is one no more once it has gone further, and is a line with its own light start", async () => {
		const places = Array.from({ length: 12 }, (_, i) => [500 + i, Math.min(0.5, 0.04 + i * 0.05)]);
		const line = await drawn("pen", "pencil", places as [number, number][]);
		expect(line[0]).toBeCloseTo(0.04, 2);
		expect(Math.max(...line)).toBeGreaterThan(0.4);
	});
});

describe("how a line starts", () => {
	/** Put down, `rests` places there, pressed 0.5 by the seventh, and then along by `step` pixels a place. */
	const down = (rests: number, step: number, shakes = 0): Told[] =>
		Array.from({ length: 100 }, (_, i) => [
			300 + Math.max(0, i - rests) * step + (i < rests ? shakes * (i % 2) : 0),
			400,
			Math.min(0.5, 0.04 + i * 0.08),
		]);
	const line = async (
		firmStart: boolean,
		steady: number,
		places: readonly Told[],
		more: Parameters<typeof choosePen>[1] = {},
		by: Partial<HandEvent> = {},
		tool: "pencil" | "ink" = "pencil",
	) => {
		const on = paper(steady, tool);
		for (const kind of ["apple", "pen", "hand"] as const) choosePen(kind, { firmStart, ...more });
		await heard(on, penned(places, by));
		await frames(on, 900);
		return linesOf(on)[0];
	};

	it.each([0, 1, 3, 8, 15, 16, 18, 20])(
		"is as light as the pen's first touch, or as it was pressed when it left, at level %i",
		async (steady) => {
			for (const tool of ["pencil", "ink"] as const)
				for (const shakes of [0, 1.2]) {
					const places = down(9, 3, shakes);
					const [soft, firm] = [
						await line(false, steady, places, {}, {}, tool),
						await line(true, steady, places, {}, {}, tool),
					];
					expect(pressOf(soft)[0]).toBeCloseTo(0.04, 2);
					// Nothing of it is thinner than it was, and its start is whole.
					for (const share of [0, 0.01, 0.04, 0.1, 0.3])
						expect(pressAt(firm, share), `${share}`).toBeGreaterThan(0.485);
					expect(Math.max(...pressOf(firm))).toBeLessThan(0.51);
					// It lies where it lay.
					expect(sizeOf(firm)[0]).toBeCloseTo(sizeOf(soft)[0], 1);
				}
		},
	);

	it.each([0, 3, 15, 18])(
		"is fine in both where the pen moves as it touches, at level %i",
		async (steady) => {
			for (const step of [0.9, 3, 9]) {
				const places = down(0, step);
				expect(told(await line(true, steady, places))).toEqual(
					told(await line(false, steady, places)),
				);
			}
		},
	);

	it("starts no harder than it was when it left, and is none of a mouse's or of a pen whose pressure is off", async () => {
		const eased = down(9, 3).map(([x, y, press], i): Told => [x, y, i < 6 ? press * 1.6 : 0.3]);
		expect(pressOf(await line(true, 0, eased))[0]).toBeCloseTo(0.3, 2);
		const places = down(9, 3);
		const mouse = { pointerType: "mouse", pressure: 0.5 };
		for (const [more, by] of [
			[{}, mouse],
			[{ press: false }, {}],
		] as const)
			expect(told(await line(true, 0, places, more, by))).toEqual(
				told(await line(false, 0, places, more, by)),
			);
	});

	it("is so on what is read back later, too", async () => {
		const start = async (firmStart: boolean) => {
			choosePen("pen", { firmStart });
			const on = open(null, "surface");
			on.session.take("pencil");
			await heard(on, penned(down(9, 3)));
			return pressOf(linesOf(on)[0])[0];
		};
		expect(await start(false)).toBeCloseTo(0.04, 2);
		expect(await start(true)).toBeCloseTo(0.5, 2);
	});

	it("is shown beside each choice by a line that starts so", () => {
		expect(startShown(true)).not.toBe(startShown(false));
		for (const firm of [false, true]) expect(startShown(firm)).not.toMatch(/NaN|Infinity/);
	});
});

describe("a line whose tip comes after the hand", () => {
	const across = (n = 40, from = 300): Told[] =>
		Array.from({ length: n }, (_, i) => [from + i * 8, 400, 0.6]);
	const endOf = (on: Sketching, k = -1): number => {
		const lines = linesOf(on);
		return spotOf(lines[lines.length - 1], k)[0];
	};
	/** `places` down and along, and not up. */
	const held = async (on: Sketching, places: readonly Told[], more: Partial<HandEvent> = {}) => {
		const [first, ...rest] = penned(places, more);
		on.session.hands.down(first);
		await settled();
		for (const e of rest) {
			clock.now = e.timeStamp;
			on.session.hands.move(e);
		}
		on.session.frame();
	};
	const live = (on: Sketching) => on.shown.look?.live ?? null;
	const reached = (on: Sketching) => live(on)?.rows.high[0] ?? Number.NaN;
	const up = (on: Sketching, x: number, y = 400, type = "pointerup") =>
		on.session.hands.up(event(x, y, { type, pointerType: "pen", pressure: 0 }));

	it("comes on while the hand rests, and asks for each frame itself", async () => {
		const on = paper(10);
		await held(on, across());
		const from = reached(on);
		const asked = on.shown.frames;
		await frames(on, 32);
		expect(reached(on)).toBeGreaterThan(from);
		expect(on.shown.frames).toBeGreaterThan(asked);
		await frames(on, 2000);
		const still = reached(on);
		await frames(on, 200);
		expect(reached(on)).toBeCloseTo(still, 2);
		on.session.hands.cancel();
	});

	it("runs on once it is let go, and is kept as it is there", async () => {
		const on = paper(12);
		await held(on, across());
		up(on, 612);
		expect(linesOf(on)).toEqual([]);
		expect(live(on)).not.toBeNull();
		await frames(on, 400);
		expect(linesOf(on)).toHaveLength(1);
		expect(live(on)).toBeNull();
		const own = paper(0);
		await held(own, across());
		up(own, 612);
		expect(endOf(on)).toBeCloseTo(endOf(own), 1);
	});

	it("is there in the end though no frame is drawn", async () => {
		const on = paper(12);
		await held(on, across());
		up(on, 612);
		vi.advanceTimersByTime(500);
		expect(linesOf(on)).toHaveLength(1);
	});

	it.each([
		["an undo takes it, and not the one before", (on: Sketching) => on.session.step("undo"), 1],
		["Esc leaves it", (on: Sketching) => on.session.letGo(), 2],
		["another tool leaves it", (on: Sketching) => on.session.take("ink"), 2],
		["the page that goes keeps it", (on: Sketching) => on.session.keepNow(), 2],
		["the end of the session keeps it", (on: Sketching) => on.session.end(), 2],
	])("while it runs on: %s", async (_, does, left) => {
		const on = paper(12);
		await held(on, across());
		up(on, 612);
		await frames(on, 400);
		await held(
			on,
			across().map(([x, y, p]) => [x, y + 60, p] as const),
		);
		up(on, 612, 460);
		expect(linesOf(on)).toHaveLength(1);
		does(on);
		await settled();
		expect(linesOf(on)).toHaveLength(left);
		await frames(on, 400);
		vi.advanceTimersByTime(500);
		expect(linesOf(on)).toHaveLength(left);
	});

	it("is whole before the next one begins", async () => {
		const on = paper(15);
		await held(on, across());
		up(on, 612);
		clock.now += 8;
		await held(on, across(10, 700));
		expect(linesOf(on)).toHaveLength(1);
		up(on, 772);
		await frames(on, 400);
		expect(linesOf(on)).toHaveLength(2);
	});

	it("is taken back by a cancel in the middle, and kept where the device takes a pen away", async () => {
		const on = paper(12);
		await held(on, across());
		expect(on.session.letGo()).toBe(true);
		up(on, 612);
		await frames(on, 400);
		expect(linesOf(on)).toEqual([]);
		await held(on, across());
		up(on, 612, 400, "pointercancel");
		await frames(on, 400);
		expect(linesOf(on)).toHaveLength(1);
	});

	it("is dropped for a second finger soon after the first, as before", async () => {
		const on = paper(12);
		const touch = { pointerType: "touch", pointerId: 4, pressure: 0.5 };
		await held(on, across(3), touch);
		on.session.hands.down(
			event(500, 500, { ...touch, pointerId: 5, type: "pointerdown", timeStamp: clock.now }),
		);
		await frames(on, 400);
		expect(linesOf(on)).toEqual([]);
	});

	it.each([0, 3, 8, 15, 18, 20])(
		"held still at level %i it is the same clean shape, by the hand and not the tip",
		async (steady) => {
			const on = paper(steady);
			await held(
				on,
				round(500, 400, 120).map(([x, y]) => [x, y, 0.6] as const),
			);
			await frames(on, 700);
			const { x, y } = { x: 620, y: 400 };
			up(on, x, y);
			await settled();
			expect(on.session.getState().tidy).toMatchObject({ name: "Circle" });
			const [line] = linesOf(on);
			const own = paper(0);
			await held(
				own,
				round(500, 400, 120).map(([x, y]) => [x, y, 0.6] as const),
			);
			await frames(own, 700);
			up(own, x, y);
			await settled();
			const [wide, high] = sizeOf(line);
			expect(wide).toBeCloseTo(sizeOf(linesOf(own)[0])[0], 4);
			expect(high).toBeCloseTo(sizeOf(linesOf(own)[0])[1], 4);
			// Taken back, it is as it was drawn.
			on.session.step("undo");
			expect(linesOf(on)).toHaveLength(1);
			expect(linesOf(on)[0]).not.toEqual(line);
		},
	);

	it("is sized by the hand while it is held", async () => {
		const sized = async (steady: number) => {
			const on = paper(steady);
			await held(
				on,
				round(500, 400, 120).map(([x, y]) => [x, y, 0.6] as const),
			);
			await frames(on, 700);
			for (let i = 1; i <= 20; i++) {
				clock.now += 300 / 20;
				on.session.hands.move(event(620 + i * 4, 400, { pointerType: "pen", pressure: 0.6 }));
			}
			on.session.frame();
			up(on, 700);
			await settled();
			return sizeOf(linesOf(on)[0])[0];
		};
		expect(await sized(15)).toBeCloseTo(await sized(0), 4);
	});

	it("does not come after a hand that rubs out or picks", async () => {
		const rubbed = async (steady: number) => {
			const on = paper(steady);
			await held(on, across());
			up(on, 612);
			await frames(on, 400);
			on.session.take("rub");
			on.session.setRubber({ whole: false });
			await held(on, [
				[440, 380, 0.6],
				[440, 400, 0.6],
				[440, 420, 0.6],
			]);
			up(on, 440, 420);
			await settled();
			return linesOf(on).map((line) => sizeOf(line)[0]);
		};
		const [own, steadied] = [await rubbed(0), await rubbed(15)];
		expect(own).toHaveLength(2);
		expect(steadied).toHaveLength(2);
		steadied.forEach((wide, i) => {
			expect(wide).toBeCloseTo(own[i], 1);
		});
	});

	it.each(["surface", "air", "note"] as const)(
		"lies as it would with none, on %s",
		async (where) => {
			const lying = async (steady: number) => {
				const one = CASES.find(({ name }) => name === `pen pencil ${where}`) as HandCase;
				for (const kind of ["apple", "pen", "hand"] as const) choosePen(kind, { steady });
				const on = await drawnBy(one);
				await frames(on, 400);
				const [{ points, note, lies }] = linesOf(on);
				const last = points.length - POINT;
				const end = [points[last], points[last + 1], points[last + 2]] as const;
				return { ends: see.page([...end]), note, out: lies?.out };
			};
			const [own, steadied] = [await lying(0), await lying(5)];
			expect(steadied.note).toBe(own.note);
			steadied.ends.forEach((v, k) => {
				expect(Math.abs(v - own.ends[k])).toBeLessThan(1.5);
			});
			steadied.out?.forEach((v, k) => {
				expect(v).toBeCloseTo(own.out?.[k] ?? Number.NaN, 1);
			});
		},
	);
});

describe("the hand and the tip, shown to be two", () => {
	const trail = (on: Sketching) => {
		let seen: unknown = null;
		(on.session as unknown as { marks: { draw(...all: unknown[]): void } }).marks.draw = (
			_view,
			_shot,
			what,
		) => {
			seen = (what as { trail: unknown }).trail;
		};
		on.session.frame();
		return seen as {
			hand: { x: number; y: number; half: number };
			tip: { x: number; y: number; half: number; round: number[][] | null };
		} | null;
	};
	const marked = (steady: number) => {
		for (const kind of ["apple", "pen", "hand"] as const) choosePen(kind, { steady });
		const on = open(null, "paper", undefined, undefined, { marked: () => true });
		on.session.addPaper("facing");
		return on;
	};
	const drawn = async (on: Sketching, press: (i: number) => number) => {
		const [first, ...rest] = penned(
			Array.from({ length: 40 }, (_, i) => [300 + i * 8, 400, press(i)] as const),
		);
		on.session.hands.down(first);
		await settled();
		for (const e of rest) {
			clock.now = e.timeStamp;
			on.session.hands.move(e);
		}
	};

	it("as wide as the line is at each: the hand's by its pressure now, the tip's by what has come to it", async () => {
		const on = marked(12);
		on.session.setPencil({ size: 30 });
		await drawn(on, (i) => 0.1 + i / 50);
		const seen = trail(on);
		expect(seen?.hand.x).toBe(612);
		expect(seen?.tip.x).toBeLessThan(580);
		expect(seen?.hand.half).toBeGreaterThan(seen?.tip.half ?? 0);
		expect(seen?.hand.half).toBeLessThan(18);
		// It lies on its paper as the line does.
		expect(seen?.tip.round?.length).toBeGreaterThan(20);
		on.session.hands.cancel();
		expect(trail(on)).toBeNull();
	});

	it("until the line is there, and not with a stabiliser too short to see", async () => {
		for (const [steady, seen] of [
			[0, false],
			[1, false],
			[2, true],
			[16, true],
		] as const) {
			const on = marked(steady);
			await drawn(on, () => 0.6);
			expect(trail(on) !== null).toBe(seen);
			on.session.hands.up(event(612, 400, { type: "pointerup", pointerType: "pen", pressure: 0 }));
			await frames(on, 400);
			expect(trail(on)).toBeNull();
		}
	});

	it("nowhere while no marks are drawn, as in a capture", async () => {
		const on = paper(12);
		await drawn(on, () => 0.6);
		expect(trail(on)).toBeNull();
	});
});

describe("what a pen is set to", () => {
	it("is each hand's own, and what was kept before there was more than one is every pen's", () => {
		localStorage.setItem(
			"roswaal.shapes.pen",
			JSON.stringify({ press: true, tilt: false, soft: 0.4, wait: 2, fingers: true }),
		);
		expect(penOf("pen")).toMatchObject({ press: true, lean: 0, soft: 0.4, wait: 2, steady: 0 });
		expect(penOf("apple")).toEqual(penOf("pen"));
		expect(penOf("hand")).toMatchObject({ ...HAND, wait: 2 });
		choosePen("hand", { steady: 6 });
		expect([penOf("pen").steady, penOf("hand").steady]).toEqual([0, 6]);
		expect(penOf("pen")).toMatchObject({ lean: 0, soft: 0.4 });
		expect(keptPen().fingers).toBe(true);
	});

	it("is as it comes where what is kept is nonsense", () => {
		expect(readHandChoice(null)).toEqual(HAND);
		expect(
			readHandChoice({ press: "no", soft: 9, lean: -1, grain: Number.NaN, steady: 3.6 }),
		).toEqual({ press: true, soft: 1, firmStart: false, lean: 0, grain: 0.5, steady: 4, join: 16 });
		// How near a note joins: off, or 4 to 64 pixels.
		expect([0, 1, 2, 7.4, 64, 900].map((join) => readHandChoice({ join }).join)).toEqual([
			0, 0, 4, 7, 64, 64,
		]);
		localStorage.setItem("roswaal.shapes.pen", "{");
		expect(penOf("pen")).toEqual(PEN);
	});

	it("is heard at once where it is out, of the hand that drew last", async () => {
		const heardOf = vi.fn();
		const stop = onPen(heardOf);
		const on = paper(0);
		heardOf.mockClear();
		expect(on.session.getState()).toMatchObject({ hand: "hand", pen: { steady: 0 } });
		await heard(on, penned([[300, 400, 0.6] as const, [340, 400, 0.6] as const]));
		expect(on.session.getState().hand).toBe("pen");
		choosePen("pen", { steady: 7 });
		expect(on.session.getState().pen.steady).toBe(7);
		on.session.setPen({ steady: 9 });
		expect([penOf("pen").steady, penOf("hand").steady]).toEqual([9, 0]);
		expect(heardOf).toHaveBeenCalledTimes(2);
		stop();
	});

	it("covers the paper at no grain, and leaves some of it at all of it", () => {
		for (const press of [0, 0.3, 1]) expect(grained(press, 0.5)).toBe(press);
		expect(grained(0.05, 0)).toBeGreaterThan(0.6);
		expect(grained(1, 1)).toBeLessThan(0.5);
	});
});

describe("a device that draws from a second view", () => {
	it("draws by its own settings, and its line stays as it drew it", async () => {
		const shaky = penned(
			Array.from({ length: 41 }, (_, i) => [300 + i * 6, 400 + (i % 2) * 6, 0.6] as const),
		);
		const draws = async (steady: number) => {
			const on = paper(steady);
			const was = on.book.sketch;
			await heard(on, shaky);
			await frames(on, 800);
			return { on, was, line: linesOf(on)[0] };
		};
		const there = await draws(15);
		const [, tall] = sizeOf(there.line);
		// The computer, whose own browser keeps none of that.
		const own = await draws(0);
		expect(sizeOf(own.line)[1]).toBeGreaterThan(tall * 3);
		const { was, on } = there;
		const change = sketchChange(was, on.book.sketch) as SketchChange;
		const read = readChange(structuredClone(changeSent(change)));
		if ("problem" in read) throw new Error(read.problem);
		const now = withChange(own.on.book.sketch, read.change);
		const marks = now.pages.flatMap(({ layers }) =>
			layers.flatMap(({ lines }) => lines.map(lineMark)),
		);
		expect(marks).toContain(lineMark(there.line));
		expect(marks).toContain(lineMark(own.line));
	});
});

describe("the Stabiliser's list", () => {
	const named = (level: number | null | undefined) =>
		typeof level === "number" ? steadySaid(level) : null;
	const levelOf = (name: string) => STEPS.find((level) => steadySaid(level) === name) ?? Number.NaN;

	it.each([
		["Off", "ArrowDown", "1"],
		["Off", "ArrowUp", "S5"],
		["15", "ArrowDown", "S1"],
		["S5", "ArrowDown", "Off"],
		["8", "PageDown", "13"],
		["3", "PageUp", "Off"],
		["7", "Home", "Off"],
		["7", "End", "S5"],
		["7", "Enter", null],
	] as const)("goes from %s by %s to %s", (from, key, to) => {
		expect(named(steadyKey(key, levelOf(from)))).toBe(to);
	});

	it.each([
		["1", "1"],
		["12", "12"],
		["129", "9"],
		["s", "S1"],
		["s3", "S3"],
		["S5", "S5"],
		["o", "Off"],
		["x", null],
		["x4", "4"],
	] as const)("goes by what is typed, %s, to %s", (typed, to) => {
		expect(named(steadyTyped(typed)?.level)).toBe(to);
	});

	/** How much of the shake, and how much of the hand's own waves, is in a line. */
	const turned = (level: number) => {
		const { places } = stepShown(level).line;
		// By even steps along it: how far it goes up and down, and how sharply it turns.
		let turns = 0;
		for (let k = 12; k < places.length - 12; k += 4) {
			const [a, b, c] = [places[k - 4], places[k], places[k + 4]];
			const one = Math.atan2(b.y - a.y, b.x - a.x);
			const two = Math.atan2(c.y - b.y, c.x - b.x);
			turns += Math.abs(Math.atan2(Math.sin(two - one), Math.cos(two - one)));
		}
		return turns;
	};
	it("shows the hand itself at Off, and an evener line the further down it is, from one end to the other", () => {
		expect(stepShown(0).line).toBe(stepShown(0).hand);
		for (const of of [STEPS.slice(0, 16), STEPS.slice(16)]) {
			const all = of.map(turned);
			for (let i = 1; i < all.length; i++)
				expect(all[i], steadySaid(of[i])).toBeLessThan(all[i - 1]);
		}
		for (const level of STEPS) {
			const { hand, line, dot, ends } = stepShown(level);
			const [end, own] = [hand, line].map(({ places }) => places[places.length - 1]);
			expect(Math.hypot(end.x - own.x, end.y - own.y)).toBeLessThan(0.5);
			expect(line.places[0]).toMatchObject({ x: hand.places[0].x, y: hand.places[0].y });
			expect(own.t).toBeLessThan(dot.t);
			expect(ends).toBeLessThan(3500);
			for (const { x, y } of line.places) {
				expect(x > 0 && x < SHOWN_WIDE && y > 0 && y < SHOWN_HIGH).toBe(true);
			}
		}
	});

	it("is worked out once", () => {
		expect(stepShown(7)).toBe(stepShown(7));
	});

	it("knows how much of a line is there at any time", () => {
		const { line } = stepShown(9);
		expect(writtenBy(line, -5).far).toBe(0);
		expect(writtenBy(line, 1e6).far).toBeCloseTo(line.long, 6);
		const middle = writtenBy(line, 1200);
		expect(middle.far).toBeGreaterThan(line.long * 0.2);
		expect(middle.far).toBeLessThan(line.long * 0.7);
	});
});
