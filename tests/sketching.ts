/** A visit to Sketch with no page under it: a view of a floor and a wall, a book, and a hand that draws. For the tests of what is sketched. */

import { expect } from "vitest";
import type { SketchLine } from "../src/core/sketches/sketch.js";
import { sketchMark } from "../src/core/sketches/sketchFile.js";
import type { HandEvent } from "../src/extensions/placeEditor/app/shapes/hands.js";
import { type BookKeeping, SketchBook } from "../src/extensions/placeEditor/app/sketches/book.js";
import {
	type DrawnOn,
	type SketchHost,
	type SketchPose,
	SketchSession,
} from "../src/extensions/placeEditor/app/sketches/session.js";
import { DeepShot } from "../src/extensions/placeEditor/app/viewport/deepShot.js";
import type { PencilLook } from "../src/extensions/placeEditor/app/viewport/pencil.js";
import { camera, clock, event } from "./shapeshand.js";

export const see = camera([0, 5, 20], [0, 5, 0]);

/** A file that is kept, and what was written to it. */
export function file(text: string | null = null) {
	const kept = { text, writes: 0, refuses: null as { message: string; code?: string } | null };
	const keeping: BookKeeping = {
		read: () => Promise.resolve(kept.text),
		write: (next, was) => {
			if (kept.refuses) return Promise.reject(kept.refuses);
			expect(was).toBe(sketchMark(kept.text));
			kept.text = next;
			kept.writes++;
			return Promise.resolve(sketchMark(next));
		},
	};
	return { kept, book: new SketchBook(keeping) };
}

/** A floor at 0 and a wall at z = -10, 8 studs high, with nothing over it. */
export function seen(): DeepShot {
	const [width, height] = [500, 400];
	const depth = new Float32Array(width * height);
	for (let j = 0; j < height; j++)
		for (let i = 0; i < width; i++) {
			const d = see.ray(i * 2 + 1, j * 2 + 1);
			const at = Math.min(30, d[1] < 0 ? -5 / d[1] : Number.POSITIVE_INFINITY);
			depth[j * width + i] = 5 + d[1] * at > 8 ? 0 : 1 / at;
		}
	const studs = (d: number) => (d > 0 ? 1 / d : Number.POSITIVE_INFINITY);
	return new DeepShot({ width, height, depth, studs }, see.eye, see.ray, {
		width: 1000,
		height: 800,
	});
}


export function open(
	text: string | null = null,
	on: DrawnOn = "paper",
	behind?: SketchHost["behind"],
	place?: SketchHost["place"],
	more?: Partial<SketchHost>,
) {
	const { kept, book } = file(text);
	return { kept, ...opened(book, place, on, behind, more) };
}
/** A visit to Sketch with `book`. */
export function opened(
	book: SketchBook,
	place?: SketchHost["place"],
	on: DrawnOn = "air",
	behind?: SketchHost["behind"],
	more: Partial<SketchHost> = {},
) {
	const shown: { look: PencilLook | null; frames: number; flown: SketchPose[]; over: boolean } = {
		look: null,
		frames: 0,
		flown: [],
		over: false,
	};
	const host: SketchHost = {
		canvas: () =>
			({ getBoundingClientRect: () => ({ left: 0, top: 0 }) }) as unknown as HTMLElement,
		look: () => see,
		ray: see.ray,
		shot: () => ({
			eye: see.eye,
			forward: see.back.map((v) => -v),
			right: [1, 0, 0],
			up: [0, 1, 0],
			tan: 0.5,
			width: 1000,
			height: 800,
		}),
		// No marks: there is no page to draw them on.
		marked: () => false,
		show: (look) => {
			shown.look = look;
		},
		redrawLine: () => {
			shown.frames++;
		},
		redraw: () => undefined,
		behind,
		deep: () => Promise.resolve(seen()),
		blocks: () => [],
		fly: (to) => {
			shown.flown.push(to);
			return { target: [0, 5, 0], yaw: 0, pitch: 0, dist: 20 };
		},
		over: () => {
			shown.over = true;
		},
		capture: () => undefined,
		turn: () => undefined,
		pan: () => undefined,
		zoom: () => undefined,
		pose: () => () => undefined,
		letGo: () => undefined,
		give: () => undefined,
		onStick: () => false,
		snap: () => 0,
		...(place ? { place } : {}),
		...more,
	};
	const session = new SketchSession(book, host);
	// Its overlay is a canvas of the page's.
	(session as unknown as { marks: { draw(): void; remove(): void } }).marks = {
		draw: () => undefined,
		remove: () => undefined,
	};
	const first = session.getState().on;
	session.drawOn(on);
	return { session, book, shown, first };
}
export type Sketching = ReturnType<typeof opened>;

/** A line through `points` of the page; kept still at its end for `still` milliseconds. */
export async function draw(
	{ session }: Sketching,
	points: readonly (readonly [number, number])[],
	{ still = 0, more = {} as Partial<HandEvent>, lift = true } = {},
) {
	const { hands } = session;
	const [first, ...rest] = points;
	const taken = hands.down(event(...first, { type: "pointerdown", ...more }));
	for (const [x, y] of rest) {
		clock.now += 12;
		hands.move(event(x, y, more));
		session.frame();
	}
	await Promise.resolve();
	await Promise.resolve();
	for (let t = 0; t < still; t += 16) {
		clock.now += 16;
		session.frame();
	}
	const last = points[points.length - 1];
	if (lift) hands.up(event(...last, { type: "pointerup", ...more, pressure: 0 }));
	await Promise.resolve();
	await Promise.resolve();
	return taken;
}
export const across = (y: number, from = 300, to = 700): [number, number][] =>
	Array.from({ length: 30 }, (_, i) => [from + ((to - from) * i) / 29, y]);
export const linesOf = ({ book }: Sketching): SketchLine[] =>
	book.sketch.pages.flatMap((page) => page.layers.flatMap(({ lines }) => lines));
