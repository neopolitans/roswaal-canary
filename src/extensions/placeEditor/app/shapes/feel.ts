/**
 * What is under a hand that is never quite steady. One ray says what is right
 * under the pen's tip; between thin posts that is a gap as often as not, and
 * what is seen through it may be a mountain. So a few are asked round it, and
 * what is taken is what the line is on already, where any of them is that.
 *
 * The parts are gone through once for all of the rays: those by which none of
 * them passes are not asked again.
 */

import { type PlaceScene, SCENE_KINDS, SCENE_STRIDE } from "../../core/scene.js";
import type { Hit } from "./drawing.js";
import { between, dot, scaled, unit, type V3 } from "./strokes.js";

/** How far round the tip is felt, in pixels, and in how many places. */
export const ROUND = { pen: 6, finger: 11 };
export const SPOTS = 12;
/** The places round a tip at `x`, `y`: most of them as far off as `r`, and some half as far. */
export const spotsRound = (x: number, y: number, r: number): [number, number][] =>
	Array.from({ length: SPOTS }, (_, i) => {
		const a = (i / SPOTS) * Math.PI * 2;
		const far = i % 3 === 0 ? r / 2 : r;
		return [x + Math.cos(a) * far, y + Math.sin(a) * far];
	});

const NONE = { data: new Float32Array(0), count: 0 };

/** The rows of `scene` that a ray from `eye` along one of `dirs`, which are close together, may meet. */
export function rowsAlong(scene: PlaceScene, eye: V3, dirs: readonly V3[]): PlaceScene {
	const mid = unit(dirs.reduce((sum, d) => [sum[0] + d[0], sum[1] + d[1], sum[2] + d[2]]));
	const wide = Math.max(...dirs.map((d) => Math.sqrt(Math.max(0, 1 - dot(unit(d), mid) ** 2))));
	const taken = (from: PlaceScene["kinds"]) => {
		const out = {} as PlaceScene["kinds"];
		for (const kind of SCENE_KINDS) {
			const { data, count } = from[kind];
			const found: number[] = [];
			for (let i = 0; i < count; i++) {
				const at = i * SCENE_STRIDE;
				const [x, y, z] = [data[at + 9] - eye[0], data[at + 10] - eye[1], data[at + 11] - eye[2]];
				let half = 0;
				for (let a = at; a < at + 9; a += 3)
					half += Math.sqrt(data[a] ** 2 + data[a + 1] ** 2 + data[a + 2] ** 2);
				const along = x * mid[0] + y * mid[1] + z * mid[2];
				const reach = half * 0.5005 + 0.001 + (Math.abs(along) + half) * wide * 1.01;
				if (x * x + y * y + z * z - along * along <= reach * reach) found.push(at);
			}
			if (found.length === 0) {
				out[kind] = NONE;
				continue;
			}
			// As words, so that a colour that reads as no number is not changed on the way.
			const words = new Uint32Array(found.length * SCENE_STRIDE);
			const own = new Uint32Array(data.buffer, data.byteOffset, data.length);
			found.forEach((at, i) => words.set(own.subarray(at, at + SCENE_STRIDE), i * SCENE_STRIDE));
			out[kind] = { data: new Float32Array(words.buffer), count: found.length };
		}
		return out;
	};
	return { ...scene, kinds: taken(scene.kinds), translucent: taken(scene.translucent) };
}

/** Faces seen more edge on than this say nothing of how far off they are a little beside where they were met. */
const EDGE_ON = 0.25;

/** One met beside the tip, as far off as its face is under the tip itself: `dir` is the way there. */
export function under(hit: Hit, from: V3, dir: V3): Hit {
	const n = unit(hit.normal);
	const down = dot(n, dir);
	if (Math.abs(dot(n, unit(dir))) < EDGE_ON) return hit;
	const p = scaled(from, hit.t);
	const t = dot(p, n) / down;
	// Not where that is further along the face than what is felt round.
	return { ...hit, t: between(t, hit.t * 0.95, hit.t * 1.05) };
}

/** Something this much further off than another is behind it: in studs, and as a share of how far off that is. */
export const STEP = { studs: 2, share: 0.03 };
export const stepAt = (far: number): number => Math.max(STEP.studs, far * STEP.share);

/** What a line begins on: what is right under the tip, but for where that is behind something the tip is beside. `all`: what is felt round it, as `under` gives it. */
export function beginsOn(met: Hit | null, all: readonly Hit[], deep: (t: number) => number) {
	if (all.length === 0) return met;
	const first = all.reduce((a, b) => (b.t < a.t ? b : a));
	const own = met ? deep(met.t) : Number.POSITIVE_INFINITY;
	return own > deep(first.t) + stepAt(deep(first.t)) ? first : met;
}
