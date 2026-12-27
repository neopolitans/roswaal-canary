/**
 * See-through Glass drawn by the view on Dawn, held to what Studio's screen
 * captures of it show (27 Dec 2026; view.ts's GLASS_TINT): the sun's highlight
 * whole however see-through it is.
 *
 * SKETCH_OUT names a folder for the frames as PNG.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
	asBrowser,
	camera,
	found,
	lightingWith,
	savePng,
	sceneOf,
	type TestPart,
	viewOf,
} from "./sketchView.js";

const W = 640;
const H = 360;
/** A part, and how see-through it is. */
type Clear = TestPart & { transparency: number };

/** A scene of solid parts and see-through ones. */
function sceneWith(solid: TestPart[], clear: Clear[]) {
	const place = sceneOf(solid);
	const seen = sceneOf(clear).kinds;
	let at = 0;
	for (const { data, count } of Object.values(seen) as { data: Float32Array; count: number }[]) {
		const words = new Uint32Array(data.buffer);
		for (let i = 0; i < count; i++) {
			const id = i * (data.length / count) + 13;
			const { transparency } = clear[words[id] - 9000];
			words[id - 1] =
				((words[id - 1] & 0xffffff) | (Math.round(255 * (1 - transparency)) << 24)) >>> 0;
			words[id] += 100;
			at++;
		}
	}
	expect(at).toBe(clear.length);
	return { ...place, translucent: seen };
}

const DARK: TestPart = { size: [200, 200, 1], at: [0, 0, -30], colour: [40, 40, 40] };

describe.skipIf(!found)("See-through Glass on Dawn", () => {
	let restore = () => undefined as void;
	beforeAll(() => {
		restore = asBrowser();
	});
	afterAll(() => restore());

	const drawn = async (
		name: string,
		solid: TestPart[],
		clear: Clear[],
		eye: ReturnType<typeof camera>,
	) => {
		const v = await viewOf(W, H, sceneWith(solid, clear));
		const frame = await v.frame(lightingWith(null, { cover: 0 }), eye);
		savePng(name, frame, W, H);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		return frame;
	};
	it("shows the sun's highlight whole, however see-through it is", async () => {
		for (const transparency of [0.2, 0.8]) {
			const frame = await drawn(
				`glass-ball-${transparency}`,
				[{ ...DARK, at: [0, 0, 30] }],
				[
					{
						kind: "ball",
						size: [16, 16, 16],
						at: [0, 0, 0],
						colour: [190, 226, 236],
						material: "Glass",
						transparency,
					},
				],
				// The sun over the eye's shoulder.
				camera([-18, 16, -18], [0, 0, 0]),
			);
			let brightest = 0;
			for (let i = 0; i < frame.length; i += 4)
				brightest = Math.max(brightest, Math.min(frame[i], frame[i + 1], frame[i + 2]));
			expect(brightest).toBeGreaterThan(245);
		}
	}, 600_000);
});
