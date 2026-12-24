/**
 * The painted looks' test switches (paintTests.ts): off as the page opens,
 * the picture the one it was with each off, and close to it with each on;
 * and their guard, which turns off all that have drawn once the GPU refuses
 * a frame, is lost or falls behind. Drawn by the view on Dawn; without an
 * adapter those tests are skipped.
 */

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { painterlyPaintWgsl } from "../src/extensions/placeEditor/app/viewport/painterly.js";
import {
	PAINTERLY_BRUSH_CELL,
	PAINTERLY_BRUSH_CELLS,
	PAINTERLY_BRUSH_SIZE,
	painterlyBrushes,
	painterlyMarkBoxes,
} from "../src/extensions/placeEditor/app/viewport/painterlyBrushes.js";
import {
	dropPaintTests,
	forgetPaintTests,
	PAINT_TESTS,
	type PaintTest,
	paintTestOn,
	paintTestsDrew,
} from "../src/extensions/placeEditor/app/viewport/paintTests.js";
import {
	FEATURES,
	type RenderFeatures,
	STUDIO_FEATURES,
} from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import { DEFAULT_RENDER } from "../src/extensions/placeEditor/app/viewport/view.js";
import { lightingOf } from "./painterlyView.js";
import { asBrowser, camera, found, sceneOf, type TestPart, viewOf } from "./sketchView.js";

const TESTS = Object.keys(PAINT_TESTS) as PaintTest[];
const withOn = (...on: PaintTest[]): RenderFeatures => ({
	...STUDIO_FEATURES,
	...Object.fromEntries(on.map((key) => [key, true])),
});

afterEach(() => forgetPaintTests());

describe("the painted looks' test switches", () => {
	it("are each a switch of the panel's Tests, off at every level", () => {
		for (const key of TESTS) {
			const info = FEATURES.find((f) => f.key === key);
			expect(info?.optIn, key).toBe(true);
			expect(info?.label, key).toBe(`${PAINT_TESTS[key]} (test)`);
			expect(paintTestOn(STUDIO_FEATURES, key), key).toBe(false);
			expect(paintTestOn(withOn(key), key), key).toBe(true);
		}
	});

	it("are off until the page is reloaded once the GPU has trouble, those that have drawn", () => {
		const [first] = TESTS;
		expect(dropPaintTests("trouble")).toBeNull();
		expect(paintTestOn(withOn(first), first)).toBe(true);
		paintTestsDrew([first]);
		expect(dropPaintTests("trouble")).toContain(PAINT_TESTS[first]);
		expect(paintTestOn(withOn(first), first)).toBe(false);
		// Said once.
		expect(dropPaintTests("trouble")).toBeNull();
	});
});

describe("Tight strokes", () => {
	it("holds all of each mark's paint in its box, and no more than the box", async () => {
		const [top] = await painterlyBrushes(true);
		const boxes = painterlyMarkBoxes(top);
		expect(boxes).toHaveLength(PAINTERLY_BRUSH_CELLS ** 2);
		let area = 0;
		boxes.forEach(([x0, y0, x1, y1], k) => {
			const cell = PAINTERLY_BRUSH_CELL;
			const at = [(k % PAINTERLY_BRUSH_CELLS) * cell, Math.floor(k / PAINTERLY_BRUSH_CELLS) * cell];
			for (let y = 0; y < cell; y++)
				for (let x = 0; x < cell; x++) {
					const cover = top[((at[1] + y) * PAINTERLY_BRUSH_SIZE + at[0] + x) * 4] / 255;
					const within = x >= x0 * cell && x < x1 * cell && y >= y0 * cell && y < y1 * cell;
					// The least a stroke is laid by is 0.42 less its soft edge, 0.02.
					if (cover >= 0.4) expect(within, `mark ${k} at ${x}, ${y}`).toBe(true);
				}
			area += (x1 - x0) * (y1 - y0);
		});
		expect(area / boxes.length).toBeLessThan(0.5);
		// Off, the shader has none of it.
		expect(painterlyPaintWgsl(4)).not.toContain("MARKS");
		expect(painterlyPaintWgsl(4, boxes)).toContain("MARKS");
	});
});

/** A wall square to the camera, and a pale block before it, on grass. */
const STUDIO: TestPart[] = [
	{ size: [400, 2, 400], at: [0, -1, 0], colour: [124, 156, 84] },
	{ size: [80, 40, 2], at: [0, 20, -30], colour: [200, 186, 160] },
	{ size: [14, 14, 14], at: [-14, 7, 6], colour: [226, 222, 214], turn: 0.75 },
];
const FRONT = camera([0, 16, 44], [0, 14, -30]);

/** The mean difference a channel between two pictures, and the share of pixels more than `by` apart in any. */
function apart(a: Uint8Array, b: Uint8Array, by = 8) {
	let [sum, far] = [0, 0];
	for (let i = 0; i < a.length; i += 4) {
		const d = [0, 1, 2].map((c) => Math.abs(a[i + c] - b[i + c]));
		sum += d[0] + d[1] + d[2];
		if (Math.max(...d) > by) far++;
	}
	return { mean: sum / ((a.length / 4) * 3), far: far / (a.length / 4) };
}

describe.skipIf(!found)("the painted looks' test switches on Dawn", () => {
	let back = () => {};
	beforeAll(() => {
		back = asBrowser();
	});
	afterAll(() => back());
	const start = async (w = 1280, h = 720) => {
		const v = await viewOf(w, h, sceneOf(STUDIO), 21);
		// Each frame a 60th of a second after the last, whatever Dawn takes.
		v.inner.paintClock = () => 1000;
		const turn = (...on: PaintTest[]) =>
			v.view.setRender({ ...DEFAULT_RENDER, features: { ...v.features, ...withOnly(on) } });
		return { ...v, turn };
	};
	const withOnly = (on: PaintTest[]) =>
		Object.fromEntries(TESTS.map((key) => [key, on.includes(key)]));

	it("Tight strokes paints the same picture, off once a frame is refused", {
		timeout: 600_000,
	}, async () => {
		const v = await start();
		const painted = lightingOf([["PainterlyEffect", {}]]);
		const whole = await v.frame(painted, FRONT);
		expect(v.inner.paintTestNow).toEqual([]);
		v.turn("strokesTightTest");
		const tight = await v.frame(painted, FRONT);
		expect(v.inner.paintTestNow).toEqual(["strokesTightTest"]);
		const by = apart(whole, tight);
		expect(by.mean).toBeLessThan(0.1);
		expect(by.far).toBeLessThan(0.003);
		expect(v.view.gpuErrors()).toEqual([]);
		// A frame refused: drawn as with it off from the next.
		v.inner.onGpuError({ error: { message: "refused" } });
		expect(v.view.gpuErrors().at(-1)).toContain("Tight strokes");
		await v.frame(painted, FRONT);
		expect(v.inner.paintTestNow).toEqual([]);
		v.view.destroy();
		await v.view.gone();
	});

	it("are off once the GPU is late with two frames running", { timeout: 600_000 }, async () => {
		const v = await start(640, 360);
		v.turn("strokesTightTest");
		await v.frame(lightingOf([["PainterlyEffect", {}]]), FRONT);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.paintTestLate = 5;
		const { queue } = v.inner.pageDevice as GPUDevice;
		const done = queue.onSubmittedWorkDone;
		try {
			queue.onSubmittedWorkDone = () => new Promise<undefined>(() => undefined);
			for (let late = 0; late < 2; late++) {
				expect(v.view.gpuErrors()).toEqual([]);
				v.view.draw(FRONT);
				await new Promise((r) => setTimeout(r, 50));
			}
		} finally {
			queue.onSubmittedWorkDone = done;
		}
		expect(v.view.gpuErrors()).toHaveLength(1);
		expect(v.view.gpuErrors()[0]).toContain("more than 5 ms over two frames");
		v.view.draw(FRONT);
		expect(v.inner.paintTestNow).toEqual([]);
		await v.view.settled();
		v.view.destroy();
		await v.view.gone();
	});
});
