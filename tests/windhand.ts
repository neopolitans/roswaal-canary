/** A hand that draws by posts and beams, each found under it by itself: for the tests of what a line is wound round. */

import { groundOf } from "../src/core/flow/drape.js";
import type { FlowPiece } from "../src/core/flow/pieces.js";
import type { PathShape, Vec } from "../src/core/flow/recipe.js";
import type { Standing } from "../src/core/flow/tie.js";
import {
	Drawing,
	type Hit,
	type LineHost,
} from "../src/extensions/placeEditor/app/shapes/drawing.js";
import {
	add,
	dot,
	length,
	PEN,
	sub,
	unit,
} from "../src/extensions/placeEditor/app/shapes/strokes.js";
import { partThing } from "../src/extensions/placeEditor/app/shapes/things.js";
import { type Box, brush, type Camera, clock, event, piece } from "./shapeshand.js";

/** A pillar that stands at `p`, `wide` across. */
export const pillar = (p: Vec, high: number, wide: number): Standing => ({
	...piece({ p, s: [high, wide, wide] }),
	x: [0, 1, 0],
	y: [-1, 0, 0],
	z: [0, 0, 1],
	g: 2,
});
export const block = (box: Box): Standing => piece(box);

export function thingsHost(pieces: readonly Standing[], see: Camera, end?: Vec): LineHost {
	const own = pieces.map((q) => groundOf([q as FlowPiece]));
	const all = groundOf(pieces as FlowPiece[]);
	return {
		look: () => see,
		ray: see.ray,
		grid: () => null,
		terrain: () => null,
		through: () => null,
		from: () => end ?? null,
		screen: (p) => see.page(p),
		redraw: () => undefined,
		ended: () => undefined,
		beneath: () => all,
		ground: (eye, dir) => {
			let best: Hit | null = null;
			own.forEach((ground, id) => {
				const hit = ground([...eye] as Vec, unit(dir), 1000);
				const t = hit && length(sub(hit.p, eye)) / length(dir);
				if (hit && t !== null && (!best || t < best.t)) best = { t, normal: hit.n, id };
			});
			return best;
		},
		thing: (id) => partThing(pieces[id], pieces),
	};
}

/** A line of the brush `id` through `points` of the page. */
export function drawnBy(
	host: LineHost,
	id: string,
	points: readonly (readonly [number, number])[],
): Drawing {
	const line = new Drawing(
		host,
		{ brush: brush(id), width: 1, thick: 1 },
		() => PEN,
		"auto",
		false,
		() => clock.now,
	);
	for (const [x, y] of points) {
		clock.now += 12;
		line.hear(event(x, y));
		line.feed();
	}
	return line;
}

/** To and fro across a place of the page, `way` it goes on, `wide` to either side. */
export const toAndFro = (
	[x, y]: readonly [number, number],
	[dx, dy]: readonly [number, number],
	wide: number,
	passes: number,
	each = 24,
): [number, number][] => {
	const l = Math.hypot(dx, dy) || 1;
	const n = passes * 18;
	return Array.from({ length: n + 1 }, (_, i) => {
		const t = (i / n) * passes;
		const across = -Math.cos(t * Math.PI) * wide;
		const on = (t - passes / 2) * each;
		return [x + (dx * on - dy * across) / l, y + (dy * on + dx * across) / l];
	});
};

/** How deep any of a piece is in what stands there, studs: its middle layer, asked at places all over it. */
export function deepIn({ p, x, y, z, s, g }: FlowPiece, things: readonly Standing[]): number {
	let deepest = 0;
	const flat = g === 1 ? 0 : s[2] <= s[0] ? 2 : 0;
	const ways = [x, y, z];
	const [u, v] = [0, 1, 2].filter((q) => q !== flat);
	for (let i = -1; i <= 1; i += 0.25)
		for (let j = -1; j <= 1; j += 0.25) {
			if (g === 1 && i > j) continue;
			const at = add(add(p, ways[u], (i * s[u]) / 2), ways[v], (j * s[v]) / 2);
			for (const one of things) {
				const d = sub(at, one.p);
				const [a, b, c] = [dot(d, one.x), dot(d, one.y), dot(d, one.z)];
				const deep =
					one.g === 2
						? Math.min(one.s[0] / 2 - Math.abs(a), one.s[1] / 2 - Math.hypot(b, c))
						: Math.min(...[a, b, c].map((q, k) => one.s[k] / 2 - Math.abs(q)));
				deepest = Math.max(deepest, deep);
			}
		}
	return deepest;
}

export const isPath = (f: unknown): f is PathShape =>
	typeof f === "object" && f !== null && (f as PathShape).type === "path";
