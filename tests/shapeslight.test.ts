/**
 * The light on shapes that wait to be put in the place, and on the place
 * round them, drawn on Dawn: a floor and a roof on posts, seen from under it.
 * The rows kept for shapes lie far under the place; counted as part of it,
 * they spread the sun's and the sky's maps over ten million studs, and the
 * shade under every roof went while a shape waited.
 *
 * SKETCH_OUT names a folder for the frames.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PieceWriter } from "../src/core/flow/pieces.js";
import { PATH_STYLE, type PathShape } from "../src/core/flow/recipe.js";
import { writeShape } from "../src/core/flow/shape.js";
import { LiveRows } from "../src/extensions/placeEditor/app/shapes/liveRows.js";
import { boxesOf, sceneBoxes } from "../src/extensions/placeEditor/app/viewport/cellSpans.js";
import { GhostScene, ghostPiece } from "../src/extensions/placeEditor/app/viewport/tileGhosts.js";
import { sceneBox, skyDirections } from "../src/extensions/placeEditor/app/viewport/view.js";
import type { PlaceScene } from "../src/extensions/placeEditor/core/scene.js";
import { SCENE_KINDS, SCENE_STRIDE } from "../src/extensions/placeEditor/core/scene.js";
import { asBrowser, camera, found, lightingWith, savePng, sceneOf, viewOf } from "./sketchView.js";

const WOOD = [150, 118, 86] as const;
/** A floor, and a roof on four posts over a part of it. */
const PLACE = (): PlaceScene =>
	sceneOf([
		{ size: [200, 2, 200], at: [0, -1, 0], colour: WOOD },
		{ size: [40, 1, 40], at: [0, 12.5, 0], colour: WOOD },
		...[-18, 18].flatMap((x) =>
			[-18, 18].map((z) => ({ size: [2, 12, 2], at: [x, 6, z], colour: WOOD })),
		),
	]);
/** A thick line in the sun, beside the roof. */
const LINE: PathShape = {
	type: "path",
	pts: [[-22, 6, 24] as const, [-6, 8, 24] as const, [10, 6, 24] as const].map((p) => ({
		p: [...p],
	})),
	face: [0, 1, 0],
	s: { ...PATH_STYLE, w0: 8, w1: 8, w2: 8, thick: 1 },
};
const pieces = () => {
	const out = new PieceWriter();
	writeShape(LINE, out);
	return out;
};
/** The same shape made: its pieces parts of the place, and no room kept. */
function made(place: PlaceScene): PlaceScene {
	const rows = new LiveRows(place);
	rows.write([pieces()]);
	const kinds = { ...place.kinds };
	for (const kind of SCENE_KINDS) {
		const own = rows.own.kinds[kind];
		if (own.count === 0) continue;
		const had = place.kinds[kind];
		const data = new Float32Array((had.count + own.count) * SCENE_STRIDE);
		const words = new Uint32Array(data.buffer);
		const put = (from: Float32Array, count: number, at: number) =>
			words.set(new Uint32Array(from.buffer, from.byteOffset, count * SCENE_STRIDE), at);
		put(had.data, had.count, 0);
		put(own.data, own.count, had.count * SCENE_STRIDE);
		kinds[kind] = { data, count: had.count + own.count };
	}
	return { ...place, kinds };
}

describe("rows kept for shapes", () => {
	it("are no part of how large the place is, nor of what its light looks for", () => {
		const place = PLACE();
		const rows = new LiveRows(place, 512, 512);
		expect(sceneBox(rows.scene)).toEqual(sceneBox(place));
		expect(sceneBoxes(rows.scene)).toEqual(sceneBoxes(place));
		// Nor under it in any map of the sky or the sun, straight down among them.
		const { data, count } = rows.scene.kinds.ball;
		const spare = data.subarray((count - 1) * SCENE_STRIDE + 9, (count - 1) * SCENE_STRIDE + 12);
		for (const dir of [...skyDirections(), [0.6, 0.8, 0], [-0.3, 0.9, 0.31], [0, 1, 0]]) {
			const along = spare.reduce((sum, v, k) => sum + v * dir[k], 0);
			const aside = Math.hypot(...[...spare].map((v, k) => v - along * dir[k]));
			expect(aside).toBeGreaterThan(1e6);
		}
		// Those in use are.
		rows.write([pieces()]);
		expect(sceneBox(rows.scene)).toEqual(sceneBox(made(place)));
		expect(boxesOf(rows.scene).boxes.length).toBe(sceneBoxes(made(place)).length);
	});
});

describe.skipIf(!found)("a shape that waits, on Dawn", () => {
	let back: () => void = () => undefined;
	beforeAll(() => {
		back = asBrowser();
	});
	afterAll(() => back());

	it("leaves the place's light as it is, and is lit and shades as it does once it is made", async () => {
		const [w, h] = [640, 360];
		const pose = camera([-15, 5, -15], [6, 3, 24]);
		const lighting = lightingWith(null, { cover: 0 });
		const place = PLACE();
		const v = await viewOf(w, h, place);
		const maps = v.view as unknown as {
			skyDirty: boolean;
			nearFill: unknown;
			nearAgain: boolean;
			easing(): boolean;
		};
		const shot = async (name: string) => {
			await v.frame(lighting, pose);
			// The sky's near maps are drawn a share a frame, and their light eases over.
			for (let still = 0, i = 0; still < 4 && i < 2000; i++) {
				v.view.draw(pose, false);
				await v.view.settled();
				still = maps.skyDirty || maps.nearFill || maps.nearAgain || maps.easing() ? 0 : still + 1;
				await new Promise((done) => setTimeout(done, 5));
			}
			const frame = await v.frame(lighting, pose);
			savePng(`shapes-light-${name}`, frame, w, h);
			return frame;
		};
		/** The mean difference of the brightest channel, 0 to 255, and the most any pixel differs. */
		const apart = (a: Uint8Array, b: Uint8Array) => {
			let sum = 0;
			let most = 0;
			for (let i = 0; i < a.length; i += 4) {
				const d = Math.max(...[0, 1, 2].map((k) => Math.abs(a[i + k] - b[i + k])));
				sum += d;
				most = Math.max(most, d);
			}
			return { mean: (sum * 4) / a.length, most };
		};

		const bare = await shot("place");
		const rows = new LiveRows(place);
		v.view.setScene(rows.scene, true);
		// What has every map drawn again meanwhile, as terrain that refines does.
		v.view.setTerrain([]);
		expect(apart(await shot("sculpt"), bare).most).toBeLessThanOrEqual(1);

		rows.write([pieces()]);
		if (!v.view.moveRows(rows.scene, rows.ids, rows.touched)) v.view.setScene(rows.scene, true);
		const unshaded = await shot("drawn");
		v.view.castersMoved();
		const waiting = await shot("waiting");
		// Its shadow has come: the picture is not as it was while it was drawn.
		expect(apart(waiting, unshaded).mean).toBeGreaterThan(0.2);
		v.view.setScene(made(place));
		const there = await shot("made");
		expect(apart(there, bare).mean).toBeGreaterThan(1);
		expect(apart(waiting, there).mean).toBeLessThan(0.05);
		expect(apart(waiting, there).most).toBeLessThanOrEqual(8);

		// Given up again, nothing of it is left in the light.
		v.view.setScene(place);
		expect(apart(await shot("gone"), bare).most).toBeLessThanOrEqual(1);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
	}, 300_000);

	it("is drawn, as the copies of a tiling are, under a SketchbookEffect that has a look for its material, or lines of their own", async () => {
		const [w, h] = [320, 180];
		const pose = camera([-15, 5, -15], [6, 3, 24]);
		const place = PLACE();
		const rows = new LiveRows(place);
		rows.write([pieces()]);
		const ids = new Set([new Uint32Array(place.kinds.block.data.buffer)[13]]);
		const copies = new GhostScene(place, ghostPiece(place, ids), 4).scene;
		const pencil = { SmoothPlastic: { lineStyle: "Pencil" } };
		for (const [name, scene, page, materials] of [
			["lines", rows.scene, { LineOvershoot: 1 }, undefined],
			["material", rows.scene, {}, pencil],
			["copies, lines", copies, { LineOvershoot: 1 }, undefined],
			["copies, material", copies, {}, pencil],
		] as const) {
			const v = await viewOf(w, h, place);
			v.view.setScene(scene);
			const lighting = lightingWith(page, { cover: 0 });
			if (materials) lighting.post.sketchbook.materials = materials;
			await v.frame(lighting, pose);
			const { slotsGpu: slots } = v.view as unknown as {
				slotsGpu: { strokedParts: number; rows: GPUBuffer } | null;
			};
			// The parts there are and the pieces or copies, and none of the rows kept for more.
			expect(slots?.strokedParts, name).toBeLessThan(6 + 4 * ids.size + rows.count + 60);
			// A table by the parts' own ids, and not one as long as a shape's id is high.
			expect(slots?.rows.size ?? 0, name).toBeLessThan(100_000);
			expect(v.view.gpuErrors(), name).toEqual([]);
			v.view.destroy();
		}
	}, 300_000);
});
