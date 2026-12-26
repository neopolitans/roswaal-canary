/** Lines drawn among thin posts, with others behind them and a mountain behind those: `shapes/feel.ts`. */

import { beforeEach, describe, expect, it } from "vitest";
import type { Vec } from "../src/core/flow/recipe.js";
import type { LineHost } from "../src/extensions/placeEditor/app/shapes/drawing.js";
import { rowsAlong, spotsRound } from "../src/extensions/placeEditor/app/shapes/feel.js";
import { dot, sub } from "../src/extensions/placeEditor/app/shapes/strokes.js";
import { rayHit } from "../src/extensions/placeEditor/app/viewport/geometry.js";
import {
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import { type Box, camera, clock, held, hostOf } from "./shapeshand.js";

const see = camera([6, 12, 70], [0, 10, 0]);
/** Three rows of posts, 7 studs apart each way, a brace along the first row, and far behind them a mountain. */
const POSTS: Box[] = [
	...[0, -7, -14].flatMap((z) =>
		[-21, -14, -7, 0, 7, 14, 21].map((x): Box => ({ p: [x, 10, z], s: [1, 40, 1] })),
	),
	{ p: [0, 10, 0.2], s: [44, 0.8, 0.8] },
	{ p: [0, 0, -330], s: [2000, 1200, 2] },
];
const host = (): LineHost => {
	const own = hostOf(POSTS, see);
	return { ...own, feel: (eye, dirs) => dirs.map((dir) => own.ground(eye, dir)) };
};
const deep = (p: readonly number[]) => -dot(sub(p, see.eye), see.back);
/** From place to place in the world, as they are seen, by a hand that shakes by so many pixels. */
function drawn(id: string, way: readonly Vec[], shake: number, seed = 1) {
	const on = way.map(see.page);
	const points = on.slice(1).flatMap((b, i) =>
		Array.from({ length: 50 }, (_, k): [number, number] => {
			const t = k / 49;
			const at = i * 50 + k;
			const by = (of: number) => (Math.sin(at * 0.9 + seed * of) + Math.sin(at * 0.37 + of)) / 2;
			return [
				on[i][0] + (b[0] - on[i][0]) * t + by(3) * shake,
				on[i][1] + (b[1] - on[i][1]) * t + by(5) * shake,
			];
		}),
	);
	const path = held(host(), points, { id, still: false }).path(true);
	if (path?.type !== "path") throw new Error("nothing drawn");
	return path.pts.map(({ p }) => deep(p));
}
const FRONT = deep([0, 10, 0.5]);

beforeEach(() => {
	clock.now = 1000;
});

describe("a line among posts", () => {
	it.each(["silk", "hemp-rope", "paper-streamers"])(
		"%s stays on the post it goes along, though the hand is beside it now and then",
		(id) => {
			// A post is 11 pixels wide here.
			for (let seed = 1; seed < 7; seed++)
				for (const far of drawn(
					id,
					[
						[0, 22, 0.5],
						[0, 13, 0.5],
					],
					9,
					seed,
				))
					expect(Math.abs(far - FRONT), `${id} ${seed}`).toBeLessThan(2.5);
		},
	);
	it.each(["silk", "hemp-rope"])("%s stays on a brace", (id) => {
		for (let seed = 1; seed < 7; seed++)
			for (const far of drawn(
				id,
				[
					[-12, 10, 0.6],
					[12, 10, 0.6],
				],
				8,
				seed,
			))
				expect(Math.abs(far - FRONT), `${id} ${seed}`).toBeLessThan(3);
	});
	it.each(["silk", "hemp-rope", "paper-streamers"])(
		"%s goes on in the air off a post, as far off as that was, whatever is behind",
		(id) => {
			for (let seed = 1; seed < 7; seed++)
				for (const far of drawn(
					id,
					[
						[21, 16, 0.5],
						[30, 14, 0.5],
						[44, 18, 0.5],
					],
					3,
					seed,
				))
					expect(Math.abs(far - FRONT), `${id} ${seed}`).toBeLessThan(5);
		},
	);
	it("begins on the post it is begun right beside", () => {
		for (const id of ["silk", "paper-streamers"]) {
			const [x, y] = see.page([7.5, 16, 0.5]);
			const points = Array.from({ length: 40 }, (_, i): [number, number] => [x + 3 + i * 4, y]);
			const path = held(host(), points, { id, still: false }).path(true);
			expect(Math.abs(deep(path?.pts[0].p ?? [0, 0, 0]) - FRONT), id).toBeLessThan(2);
		}
	});
	it("is on the mountain where that is what it is drawn on", () => {
		for (const far of drawn(
			"silk",
			[
				[60, 60, -329],
				[130, 70, -329],
			],
			2,
		))
			expect(far).toBeGreaterThan(300);
	});
});

it("the rows that rays close together may meet are those they do meet", () => {
	const kinds = Object.fromEntries(
		SCENE_KINDS.map((kind) => [kind, { data: new Float32Array(0), count: 0 }]),
	) as PlaceScene["kinds"];
	const data = new Float32Array(POSTS.length * SCENE_STRIDE);
	const words = new Uint32Array(data.buffer);
	POSTS.forEach(({ p, s }, i) => {
		data.set([s[0], 0, 0, 0, s[1], 0, 0, 0, s[2], ...p], i * SCENE_STRIDE);
		words[i * SCENE_STRIDE + 13] = i;
	});
	const scene = {
		kinds: { ...kinds, block: { data, count: POSTS.length } },
		translucent: kinds,
	} as unknown as PlaceScene;
	let fewer = 0;
	for (let x = 60; x < 940; x += 61)
		for (let y = 50; y < 760; y += 83) {
			const dirs = spotsRound(x, y, 6).map(([u, v]) => see.ray(u, v));
			const rows = rowsAlong(scene, see.eye, dirs);
			fewer += rows.kinds.block.count;
			for (const dir of dirs)
				expect(rayHit(rows, see.eye, [...dir])).toEqual(rayHit(scene, see.eye, [...dir]));
		}
	expect(fewer / (15 * 9)).toBeLessThan(POSTS.length / 3);
});
