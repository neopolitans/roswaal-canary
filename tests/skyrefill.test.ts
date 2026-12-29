/**
 * The sky's light found again over frames (WebGpuView's nearFillStep) in a
 * place where nothing moves: the view asks for each of its frames itself,
 * as the page draws none it was not asked for. It asked for none, and a
 * place opened with its shade near black until the camera was moved
 * (1.1.0-rc.33, 29 Dec 2026). Without an adapter the tests are skipped.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { qualityLevel } from "../src/extensions/placeEditor/app/viewport/quality.js";
import { litFor, onThisDevice } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import {
	asBrowser,
	camera,
	found,
	lightingWith,
	sceneOf,
	type TestPart,
	viewOf,
} from "./sketchView.js";

const PLACE: TestPart[] = [
	{ size: [400, 2, 400], at: [0, -1, 0], colour: [124, 156, 84] },
	{ size: [80, 40, 2], at: [0, 20, -30], colour: [200, 186, 160] },
	{ size: [14, 14, 14], at: [-14, 7, 6], colour: [226, 222, 214], turn: 0.75 },
];
/** A roof over the ground in view: its shade is the sky's light alone. */
const ROOF: TestPart = { size: [40, 2, 30], at: [14, 14, 0], colour: [200, 186, 160] };
const FRONT = camera([0, 16, 44], [0, 14, -30]);
const [W, H] = [320, 180];
const FEATURES = onThisDevice(qualityLevel(21).features);
const LIGHTING = litFor(lightingWith(null, { cover: 0 }), FEATURES, true, true, false);

type View = Awaited<ReturnType<typeof viewOf>>;

/** Draws as the page does: a frame where one was asked for or something moves, until none is for a while. */
async function drawnAsAsked(v: View): Promise<number> {
	let asked = true;
	v.inner.onRedraw = () => {
		asked = true;
	};
	const due = () => asked || v.view.animates();
	// A pipeline still being built asks for its frame when it is.
	const building = () => v.inner.building.size > 0 || v.inner.pipelinesBuilding() > 0;
	const from = performance.now();
	for (let frames = 0; performance.now() - from < 20_000; frames++) {
		for (let waited = 0; !due() && (building() || waited < 40); waited++)
			await new Promise((done) => setTimeout(done, 10));
		if (!due()) return frames;
		asked = false;
		await v.draw(FRONT);
		// At a display's pace: what eases over does so by the clock.
		await new Promise((done) => setTimeout(done, 16));
	}
	throw new Error("the view never came to rest");
}

/** How far two frames are apart, the mean of their bytes. */
const apart = (a: Uint8Array, b: Uint8Array) =>
	a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length;

describe.skipIf(!found)("a still place's light from the sky, on Dawn", () => {
	let back = () => {};
	beforeAll(() => {
		back = asBrowser();
	});
	afterAll(() => back());

	it("is all there once the view comes to rest, as it opens and after an edit", {
		timeout: 120_000,
	}, async () => {
		const v = await viewOf(W, H, sceneOf(PLACE));
		v.view.setLighting(LIGHTING);
		const rested = async () => {
			// Some two hundred frames at the most, not one after another for good.
			expect(await drawnAsAsked(v)).toBeLessThan(200);
			expect([v.inner.nearFill, v.inner.nearAgain]).toEqual([null, false]);
			const shown = await v.read();
			for (let i = 0; i < 40; i++) await v.draw(FRONT);
			expect(apart(shown, await v.read())).toBeLessThan(0.05);
			return shown;
		};
		const opened = await rested();
		v.view.setScene(sceneOf([...PLACE, ROOF]));
		expect(apart(opened, await rested())).toBeGreaterThan(1);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
		await v.view.gone();
	});

	it("is not missing from the first frame, before anything is found", {
		timeout: 60_000,
	}, async () => {
		const v = await viewOf(W, H, sceneOf(PLACE.slice(0, 1)));
		v.view.setLighting(LIGHTING);
		await v.draw(FRONT);
		const first = await v.read();
		await drawnAsAsked(v);
		expect(apart(first, await v.read())).toBeLessThan(2);
		v.view.destroy();
		await v.view.gone();
	});
});
