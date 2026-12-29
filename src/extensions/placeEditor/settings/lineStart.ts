/** The sheet that Pencil Settings draws on, as a line knows it, and how a line begins on it as either choice of Line Start has it. */

import { halfOf, POINT } from "../../../core/sketches/line.js";
import type { Paper } from "../../../core/sketches/sketch.js";
import type { HandEvent } from "../app/shapes/hands.js";
import { PEN, type V3 } from "../app/shapes/strokes.js";
import { SketchStroke, type StrokeView } from "../app/sketches/stroke.js";

/** How far before the sheet the eye is, in studs, of which one is a pixel there. */
export const AWAY = 1000;

/** A sheet of so many pixels, seen straight on. Places are from its own corner, wherever that is on the page. */
export function flatSheet(wide: number, high: number): { view: StrokeView; paper: Paper } {
	return {
		view: {
			eye: [0, 0, AWAY],
			back: [0, 0, 1],
			ray: (x, y): V3 => [(x - wide / 2) / AWAY, (high / 2 - y) / AWAY, -1],
			pixel: 1 / AWAY,
			deep: () => null,
			page: ([x, y]) => [wide / 2 + x, high / 2 - y],
			corner: (x, y) => [x, y],
		},
		paper: {
			...{ at: [0, 0, 0], right: [1, 0, 0], up: [0, 1, 0] },
			size: [wide, high],
			solid: 0,
		},
	};
}

/** A pen that says `press` of itself at a place of the sheet, `t` milliseconds in. */
export const penAt = (x: number, y: number, pressure: number, t: number): HandEvent => ({
	...{ type: "pointermove", pointerId: 1, pointerType: "pen", button: 0, buttons: 1 },
	...{ ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, tiltX: 0, tiltY: 0 },
	...{ clientX: x, clientY: y, pressure, altitudeAngle: 1.2, timeStamp: t },
});

/** How large the piece of a page is that a choice's picture shows: it is seen two to three times as large, for its start to be seen. */
export const START_WIDE = 46;
export const START_HIGH = 11;
/** Its line is ink, whose width says best how hard it is pressed, and so many pixels across. */
const INK = { kind: "ink", colour: "#000000", size: 5, strong: 1 } as const;

const made: { path?: string }[] = [{}, {}];
/** A pen put down, pressed, and then drawn along: the outline of its line, by the sketch's own stroke. */
export function startShown(firmStart: boolean): string {
	const kept = made[firmStart ? 1 : 0];
	if (kept.path) return kept.path;
	const { view, paper } = flatSheet(START_WIDE, START_HIGH);
	const stroke = new SketchStroke(view, paper, INK, { ...PEN, hold: false, firmStart }, true);
	const middle = START_HIGH / 2;
	const along = (s: number) =>
		[4 + s * (START_WIDE - 8), middle - 1.8 * Math.sin(s * Math.PI * 2)] as const;
	for (let i = 0; i <= 8; i++) stroke.hear(penAt(...along(0), 0.03 + 0.08 * i, i * 8));
	// Then as quickly as one writes.
	for (let i = 1; i <= 8; i++) stroke.hear(penAt(...along(i / 8), 0.67 + i * 1e-4, 64 + i * 8));
	stroke.hear(penAt(...along(1), 0, 136), true);
	const [{ points }] = stroke.lines();
	const n = points.length / POINT;
	const at = (i: number) => {
		const [x, y] = view.page([points[i * POINT], points[i * POINT + 1], 0]);
		return { x, y, half: halfOf("ink", INK.size, points[i * POINT + 3], 0) };
	};
	const sides: string[][] = [[], []];
	for (let i = 0; i < n; i++) {
		const [a, b] = [at(Math.max(0, i - 1)), at(Math.min(n - 1, i + 1))];
		const { x, y, half } = at(i);
		const far = Math.hypot(b.x - a.x, b.y - a.y) || 1;
		const [ox, oy] = [((a.y - b.y) / far) * half, ((b.x - a.x) / far) * half];
		sides[0].push(`${(x + ox).toFixed(2)} ${(y + oy).toFixed(2)}`);
		sides[1].unshift(`${(x - ox).toFixed(2)} ${(y - oy).toFixed(2)}`);
	}
	// Round at both its ends, as a pen's line is.
	const round = (i: number) => `A${at(i).half.toFixed(2)} ${at(i).half.toFixed(2)} 0 0 0 `;
	kept.path = `M${sides[0].join("L")}${round(n - 1)}${sides[1].join("L")}${round(0)}${sides[0][0]}Z`;
	return kept.path;
}
