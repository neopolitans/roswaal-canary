/**
 * See-through Glass drawn by the view on Dawn, held to what Studio's screen
 * captures of it show (27 Dec 2026; view.ts's GLASS_TINT and GLASS_GLOW): the
 * sun's highlight whole however see-through it is, and the glow of Neon
 * behind it, whole through Glass at a Transparency of 0.5, none through Glass
 * at 0.2, and none of a see-through Neon part, which Glass hides.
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
const EYE = camera([0, 0, 30], [0, 0, 0]);

describe.skipIf(!found)("See-through Glass on Dawn", () => {
	let restore = () => undefined as void;
	beforeAll(() => {
		restore = asBrowser();
	});
	afterAll(() => restore());

	const drawn = async (name: string, solid: TestPart[], clear: Clear[], eye = EYE) => {
		const v = await viewOf(W, H, sceneWith(solid, clear));
		const frame = await v.frame(lightingWith(null, { cover: 0 }), eye);
		savePng(name, frame, W, H);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		return frame;
	};
	/** The mean of a box of the frame, in shares of it, as red, green and blue. */
	const mean = (frame: Uint8Array, x0: number, x1: number, y0: number, y1: number) => {
		const sum = [0, 0, 0];
		let n = 0;
		for (let y = Math.round(y0 * H); y < y1 * H; y++)
			for (let x = Math.round(x0 * W); x < x1 * W; x++, n++)
				for (let k = 0; k < 3; k++) sum[k] += frame[(y * W + x) * 4 + k];
		return sum.map((v) => v / n);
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

	it("lets the glow behind it through by how little it covers, and none of a see-through Neon part's", async () => {
		const solid: TestPart = {
			size: [6, 60, 1],
			at: [0, 0, -10],
			colour: [255, 120, 40],
			material: "Neon",
		};
		const pane = (transparency: number): Clear => ({
			size: [60, 60, 1],
			at: [0, 0, 0],
			colour: [255, 255, 255],
			material: "Glass",
			transparency,
		});
		/** How much redder it is just beside the Neon than well away from it. */
		const halo = (frame: Uint8Array) => {
			const near = mean(frame, 0.538, 0.548, 0.4, 0.6);
			const far = mean(frame, 0.7, 0.71, 0.4, 0.6);
			return near[0] - far[0];
		};
		const bare = halo(await drawn("neon-bare", [DARK, solid], []));
		const half = halo(await drawn("neon-behind-0.5", [DARK, solid], [pane(0.5)]));
		const most = halo(await drawn("neon-behind-0.2", [DARK, solid], [pane(0.2)]));
		expect(bare).toBeGreaterThan(20);
		expect(half).toBeGreaterThan(bare * 0.75);
		expect(most).toBeLessThan(bare * 0.15);
		// A see-through Neon part behind it: neither it nor its glow, in front both.
		const clear: Clear = { ...solid, transparency: 0.1 };
		const none = await drawn("pane-0.5", [DARK], [pane(0.5)]);
		const behind = await drawn("clear-neon-behind", [DARK], [pane(0.5), clear]);
		let off = 0;
		for (let i = 0; i < none.length; i++) off = Math.max(off, Math.abs(none[i] - behind[i]));
		expect(off).toBeLessThan(3);
		const before = await drawn(
			"clear-neon-before",
			[DARK],
			[pane(0.5), { ...clear, at: [0, 0, 10] }],
		);
		expect(mean(before, 0.49, 0.51, 0.4, 0.6)[0]).toBeGreaterThan(200);
	}, 600_000);
});
