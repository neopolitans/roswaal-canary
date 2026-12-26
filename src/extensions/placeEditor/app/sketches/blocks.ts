/** The blocks of a place that are large enough on the page to begin and end a line on (`core/sketches/built.ts`). */

import type { BuiltBlock } from "../../../../core/sketches/built.js";
import { type PlaceScene, SCENE_STRIDE } from "../../core/scene.js";
import type { ViewShot } from "../viewport/marquee.js";

/** Shorter than this in studs, or in pixels as it is seen, its corners are not asked for. */
const LEAST = { studs: 1.2, pixels: 16 };
/** The most of them: the largest on the page. */
const MOST = 700;

export function seenBlocks(scene: PlaceScene, shot: ViewShot): BuiltBlock[] {
	const { eye, forward: f, right: r, up: u, tan, width, height } = shot;
	const { data, count } = scene.kinds.block;
	const found: { at: number; large: number }[] = [];
	const wide = (tan * width) / height;
	for (let i = 0; i < count; i++) {
		const at = i * SCENE_STRIDE;
		let half = 0;
		for (let a = 0; a < 9; a++) half += data[at + a] * data[at + a];
		half = Math.sqrt(half) / 2;
		if (half * 2 < LEAST.studs) continue;
		const x = data[at + 9] - eye[0];
		const y = data[at + 10] - eye[1];
		const z = data[at + 11] - eye[2];
		const deep = x * f[0] + y * f[1] + z * f[2];
		if (deep < -half) continue;
		const near = Math.max(0.5, deep);
		const large = (half * height) / tan / near;
		if (large < LEAST.pixels) continue;
		// Beside the view, all of it. A cone is a little more than that, which costs nothing.
		if (Math.abs(x * r[0] + y * r[1] + z * r[2]) > (near + half) * wide + half * 1.5) continue;
		if (Math.abs(x * u[0] + y * u[1] + z * u[2]) > (near + half) * tan + half * 1.5) continue;
		found.push({ at, large });
	}
	if (found.length > MOST) {
		found.sort((a, b) => b.large - a.large);
		found.length = MOST;
	}
	return found.flatMap(({ at }): BuiltBlock[] => {
		const size = [0, 3, 6].map((o) => Math.hypot(data[at + o], data[at + o + 1], data[at + o + 2]));
		if (Math.max(...size) < LEAST.studs || Math.min(...size) <= 0) return [];
		const way = (a: number) => [0, 1, 2].map((k) => data[at + a * 3 + k] / size[a]);
		return [
			{ p: [data[at + 9], data[at + 10], data[at + 11]], ways: [way(0), way(1), way(2)], size },
		];
	});
}
