/** A brush as a small picture: one line drawn with it, thin to thick to thin, on nothing. */

import { hangPath } from "./above.js";
import { type Stroke, styleOf } from "./brush.js";
import type { AnyBrush } from "./brushFile.js";
import type { Ground } from "./drape.js";
import { drawPieces, type PictureView } from "./picture.js";
import { PieceWriter } from "./pieces.js";
import { type FlowShape, readRecipe, type Vec } from "./recipe.js";
import { writeShape } from "./shape.js";
import { waterShape } from "./waterBrush.js";

const PLACES = 90;
const bent = (x: number, by: number, hangs: boolean): Vec =>
	hangs ? [x, -by * 0.4, 0] : [x, 0, by];
/** The line every brush is shown with, `long` studs from end to end: on the ground, or in the air for one that hangs there. */
const sampleStroke = (long: number, hangs: boolean): Stroke => ({
	points: Array.from({ length: PLACES + 1 }, (_, i) => {
		const t = i / PLACES;
		return {
			p: bent(t * long, Math.sin(t * Math.PI * 2.1 + 0.3) * long * 0.11 * (1 - t * 0.2), hangs),
			press: 0.2 + 0.55 * Math.sin(Math.PI * Math.min(1, t * 1.1)),
			tilt: 0,
			ms: t * 1500,
		};
	}),
	reach: 30,
	face: hangs ? [0, 0, 1] : [0, 1, 0],
	seed: 0,
});
/** As long as shows its pieces: a wide brush needs more line than a thin one. */
const LONG: readonly [number, number] = [10, 60];

/** What a brush that hangs does so from in its picture, and is not drawn: a ceiling over its line, and a wall at each end. */
const roomFor =
	(long: number, cord: number): Ground =>
	(from, way, far) => {
		let best: ReturnType<Ground> = null;
		let least = far;
		const faces: [Vec, number][] = [
			[[0, -1, 0], -(long * 0.05 + cord)],
			[[1, 0, 0], -0.1],
			[[-1, 0, 0], -long - 0.1],
		];
		for (const [n, off] of faces) {
			const down = n[0] * way[0] + n[1] * way[1];
			const t = (off - n[0] * from[0] - n[1] * from[1]) / down;
			if (!(down < -1e-6 && t >= 0 && t <= least)) continue;
			least = t;
			best = { p: from.map((v, i) => v + way[i] * t) as Vec, n };
		}
		return best;
	};

const out = new PieceWriter();

/** `shapes` as `width` by `height` dots of red, green, blue and how solid, clear where there are none. */
export function pictureOf(
	shapes: readonly FlowShape[],
	width: number,
	height: number,
	view?: PictureView,
): Uint8ClampedArray<ArrayBuffer> {
	out.clear();
	for (const shape of shapes) writeShape(shape, out);
	return drawPieces(out, width, height, view);
}

/** What a brush is shown by: one shape drawn with it, always the same. */
export function brushSample(brush: AnyBrush): { shape?: FlowShape; hangs: boolean } {
	if (brush.kind) return { shape: waterShape(brush), hangs: false };
	const { s } = brush;
	const wide = Math.max(s.w0, s.w1, s.w2, ...(s.curves?.width ?? []).map((q) => q.v));
	// Copies are as long as they are: some of each are to be seen.
	const each = s.tips ? Math.max(...s.tips.list.map(({ size }) => Math.max(...size))) * 5 : 0;
	const long = Math.min(LONG[1], Math.max(LONG[0], wide * 10, each));
	const hangs = (s.lie ?? "free") === "free" || !!s.hang;
	const line = styleOf(brush, sampleStroke(long, hangs));
	return { ...readRecipe(line && hangPath(line, roomFor(long, s.hang?.long ?? 0))), hangs };
}

/** `brush` as a picture. The same one gives the same dots. */
export function brushPicture(
	brush: AnyBrush,
	width: number,
	height: number,
	view: PictureView = {},
): Uint8ClampedArray<ArrayBuffer> {
	const { shape, hangs } = brushSample(brush);
	return pictureOf(shape ? [shape] : [], width, height, {
		...(brush.kind ? {} : { to: hangs ? [0.1, 0.25, 1] : [0.12, 1, 0.9] }),
		...view,
	});
}
