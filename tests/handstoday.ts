/**
 * Hands that draw, each place with its time as a device tells it: a mouse, a
 * pen, an Apple Pencil and a finger, on what each may draw on. And what their
 * lines come to, in a few numbers: `tests/fixtures/handstoday.json` was made by
 * the code before there were Pencil Settings (28 Dec 2026).
 */

import { vi } from "vitest";
import { POINT } from "../src/core/sketches/line.js";
import type { SketchLine } from "../src/core/sketches/sketch.js";
import type { HandEvent } from "../src/extensions/placeEditor/app/shapes/hands.js";
import type { DrawnOn } from "../src/extensions/placeEditor/app/sketches/session.js";
import type { SketchTool } from "../src/extensions/placeEditor/app/sketches/tools.js";
import { clock, event } from "./shapeshand.js";
import { linesOf, open, type Sketching } from "./sketching.js";

export interface HandCase {
	name: string;
	device: "mouse" | "pen" | "apple" | "touch";
	tool: SketchTool;
	on: DrawnOn;
	/** Milliseconds from a place to the next, and how many places. */
	every: number;
	places: number;
	/** What the pen is set to before it draws. */
	pen?: Record<string, unknown>;
}

const DEVICES = ["mouse", "pen", "apple", "touch"] as const;
const TOOLS = ["pencil", "ink", "highlight", "wash"] as const;
const ON = ["paper", "surface", "air", "note"] as const;
/** What of the pen could be set before: as it is kept in a browser. */
const PENS = [{ press: false }, { tilt: false }, { soft: -0.6 }, { soft: 0.7 }];

export const CASES: readonly HandCase[] = [
	...DEVICES.flatMap((device) =>
		TOOLS.flatMap((tool) =>
			ON.map((on) => ({
				name: `${device} ${tool} ${on}`,
				...{ device, tool, on, every: device === "mouse" ? 8 : 4.17, places: 90 },
			})),
		),
	),
	...(["pen", "apple"] as const).flatMap((device) =>
		PENS.map((pen) => ({
			name: `${device} ${JSON.stringify(pen)}`,
			...{ device, tool: "pencil" as const, on: "paper" as const, every: 4.17, places: 90, pen },
		})),
	),
];

/** The same shake for the same seed. */
const shaky = (seed: number) => () => {
	seed = (seed * 16807) % 2147483647;
	return (seed / 2147483647 - 0.5) * 2;
};

/** Where that hand is, and what it says of itself, one place after another. */
export function handOf({ device, every, places }: HandCase, seed = 11): HandEvent[] {
	const chance = shaky(seed);
	let [wx, wy] = [0, 0];
	const pen = device === "pen" || device === "apple";
	const from = clock.now;
	return Array.from({ length: places }, (_, i) => {
		const t = i / (places - 1);
		wx = wx * 0.7 + chance() * 0.9;
		wy = wy * 0.7 + chance() * 0.9;
		const press = 0.45 + 0.35 * Math.sin(t * 7) + chance() * 0.02;
		return event(300 + 380 * t + wx, 470 - 90 * Math.sin(t * 5) + wy, {
			type: i === 0 ? "pointerdown" : "pointermove",
			pointerType: pen ? "pen" : device,
			pressure: pen ? (device === "apple" ? press ** 2.6 : press) : 0.5,
			...(pen ? { altitudeAngle: 0.95 - 0.45 * t, tiltX: 0, tiltY: 0 } : {}),
			timeStamp: from + i * every,
		});
	});
}

/** That hand's line in a sketch of its own. */
export async function drawnBy(one: HandCase, own?: (on: Sketching) => void): Promise<Sketching> {
	const apple = one.device === "apple";
	vi.stubGlobal("navigator", { maxTouchPoints: apple ? 5 : 0 });
	vi.stubGlobal("CSS", { supports: (_: string, value: string) => apple && /apple/.test(value) });
	if (one.pen) localStorage.setItem("roswaal.shapes.pen", JSON.stringify(one.pen));
	const on = open(null, one.on);
	if (one.on === "paper") on.session.addPaper("facing");
	on.session.take(one.tool);
	own?.(on);
	await heard(on, handOf(one));
	return on;
}
/** `hand` down, along and up again in `on`, a frame every other place. */
export async function heard({ session }: Sketching, hand: readonly HandEvent[]): Promise<void> {
	const [first, ...rest] = hand;
	clock.now = first.timeStamp;
	session.hands.down(first);
	await Promise.resolve();
	await Promise.resolve();
	rest.forEach((e, i) => {
		clock.now = e.timeStamp;
		session.hands.move(e);
		if (i % 2) session.frame();
	});
	const last = hand[hand.length - 1];
	session.hands.up({ ...last, type: "pointerup", pressure: 0 });
	await Promise.resolve();
	await Promise.resolve();
}

/** A line in a few numbers: how many points it has, their sums, and those weighted by where each stands. */
export function told({ kind, wide, strong, points }: SketchLine): (number | string)[] {
	const n = points.length / POINT;
	const sums = Array.from({ length: POINT * 2 }, () => 0);
	for (let i = 0; i < n; i++)
		for (let k = 0; k < POINT; k++) {
			sums[k] += points[i * POINT + k];
			sums[POINT + k] += points[i * POINT + k] * (i + 1);
		}
	return [kind, n, wide, strong, ...sums];
}
export const allTold = (on: Sketching) => linesOf(on).map(told);
