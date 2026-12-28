/** A hand that draws in Shapes, a camera and a few boxes to draw on: for the tests of its lines. */

import { groundOf } from "../src/core/flow/drape.js";
import type { PathShape, Vec } from "../src/core/flow/recipe.js";
import { FAR_BACK, standBack, stoodBack } from "../src/core/sketches/stood.js";
import { BrushHand } from "../src/extensions/placeEditor/app/shapes/brushHand.js";
import {
	Drawing,
	type Follow,
	type Hit,
	type LineHost,
} from "../src/extensions/placeEditor/app/shapes/drawing.js";
import type { HandEvent } from "../src/extensions/placeEditor/app/shapes/hands.js";
import {
	add,
	cross,
	dot,
	length,
	PEN,
	sub,
	unit,
	type V3,
} from "../src/extensions/placeEditor/app/shapes/strokes.js";

/** `turn`: how far it is turned about Y, in radians. */
export type Box = { p: Vec; s: Vec; turn?: number };
export const piece = ({ p, s, turn = 0 }: Box) => ({
	p,
	s,
	x: [Math.cos(turn), 0, -Math.sin(turn)] as Vec,
	y: [0, 1, 0] as Vec,
	z: [Math.sin(turn), 0, Math.cos(turn)] as Vec,
	g: 0 as const,
});
const brushes = new BrushHand(null);
export const brush = (id: string) => {
	const found = brushes.sets.flatMap((set) => set.brushes).find((one) => one.id === id);
	if (!found || "kind" in found) throw new Error(`no ${id}`);
	return found;
};

/** A camera at `from` that looks at `at`, 1000 by 800; `ortho`: with no perspective, as the view gives its eye then. */
export function camera(from: Vec, at: Vec, ortho = false) {
	const back = unit(sub(from, at));
	const far = ortho ? FAR_BACK : 0;
	const away = length(sub(from, at));
	const eye = ortho ? add(from, back, far) : from;
	const seen = <T>(what: T): T => {
		standBack(far, away);
		return what;
	};
	const x = unit(cross([0, 1, 0], back));
	const y = cross(back, x);
	const f = ortho ? (800 * (away + far)) / away : 800;
	return {
		eye,
		back,
		dist: away,
		target: at,
		pitch: Math.asin(back[1]),
		ray: (u: number, v: number): Vec =>
			seen(add(add(sub([0, 0, 0], back), x, (u - 500) / f), y, -(v - 400) / f)),
		page: (p: V3): [number, number] => {
			const d = sub(p, eye);
			const deep = -dot(d, back);
			return [500 + (f * dot(d, x)) / deep, 400 - (f * dot(d, y)) / deep];
		},
	};
}
export type Camera = ReturnType<typeof camera>;

export function hostOf(boxes: readonly Box[], see: Camera, grid: number | null = null): LineHost {
	const ground = groundOf(boxes.map(piece));
	return {
		look: () => see,
		ray: see.ray,
		ground: (eye, dir): Hit | null => {
			const by = length(eye) > FAR_BACK / 2 ? stoodBack() - 200 : 0;
			const from = by > 0 ? add(eye, unit(dir), by) : ([...eye] as Vec);
			const hit = ground(from, unit(dir), 1000);
			return hit && { t: length(sub(hit.p, eye)) / length(dir), normal: hit.n, id: 1 };
		},
		terrain: () => null,
		beneath: () => ground,
		grid: () => grid,
		through: () => null,
		screen: (p) => see.page(p),
		redraw: () => undefined,
		ended: () => undefined,
	};
}

/** The time, in milliseconds. */
export const clock = { now: 0 };
export const event = (x: number, y: number, more: Partial<HandEvent> = {}): HandEvent =>
	({
		type: "pointermove",
		pointerId: 1,
		pointerType: "mouse",
		clientX: x,
		clientY: y,
		button: 0,
		buttons: 1,
		pressure: 0.5,
		tiltX: 0,
		tiltY: 0,
		shiftKey: false,
		ctrlKey: false,
		metaKey: false,
		altKey: false,
		timeStamp: clock.now,
		...more,
	}) as HandEvent;

/** A line through `points` of the page, and then kept still. */
export function held(
	host: LineHost,
	points: readonly (readonly [number, number])[],
	{
		id = "silk",
		more = {} as Partial<HandEvent>,
		pen = PEN,
		follow = "auto" as Follow,
		still = true,
	} = {},
): Drawing {
	const line = new Drawing(
		host,
		{ brush: brush(id), width: 1, thick: 1 },
		() => pen,
		follow,
		more.pointerType === "pen",
		() => clock.now,
	);
	for (const [x, y] of points) {
		clock.now += 12;
		line.hear(event(x, y, more));
		line.feed();
	}
	for (let i = 0; still && i < 120 && !line.clean; i++) {
		clock.now += 16;
		line.rested();
	}
	return line;
}
/** A hand's circle round `x`, `y`, a little uneven. */
export const round = (x: number, y: number, r: number, high = 1) =>
	Array.from({ length: 70 }, (_, i): [number, number] => {
		const a = (i / 69) * 6.3 - 1;
		const own = r + Math.sin(i * 0.4) * r * 0.03;
		return [x + own * Math.cos(a), y + own * high * Math.sin(a)];
	});
export const made = (line: Drawing, done = true): PathShape => {
	const path = line.clean?.path(done);
	if (path?.type !== "path") throw new Error("nothing clean");
	return path;
};
/** The middle of its box: its points are not evenly far apart. */
export const middle = (path: PathShape): Vec =>
	[0, 1, 2].map((q) => {
		const all = path.pts.map(({ p }) => p[q]);
		return (Math.min(...all) + Math.max(...all)) / 2;
	}) as Vec;
/** The nearest and the furthest point from the middle, against each other. */
export const uneven = (path: PathShape) => {
	const far = path.pts.map(({ p }) => length(sub(p, middle(path))));
	return Math.max(...far) / Math.min(...far);
};
