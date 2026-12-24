/**
 * Render scale Dynamic: down a step while moving frames do not fit their
 * budget, up once the bigger step would fit with room, at most twice a second.
 */

import { describe, expect, it } from "vitest";

import {
	DYNAMIC_STEPS,
	DynamicScale,
	FrameWindow,
} from "../src/extensions/placeEditor/app/viewport/dynamicScale.js";

const BUDGET = 1000 / 60;

/** A GPU whose frame costs `perShare` ms at the screen's own pixels, scaling with pixels drawn. */
function drive(
	scale: DynamicScale,
	perShare: number,
	frames: number,
	start = 0,
	timed = true,
): number {
	let t = start;
	for (let i = 0; i < frames; i++) {
		t += BUDGET;
		scale.frame(t, perShare * scale.share() ** 2, BUDGET, timed);
	}
	return t;
}

describe("Dynamic render scale", () => {
	it("stays at the screen's own pixels while frames fit", () => {
		const scale = new DynamicScale();
		drive(scale, 10, 300);
		expect(scale.step).toBe(0);
	});

	it("steps down until frames fit, no faster than twice a second", () => {
		const scale = new DynamicScale();
		// 26 ms at native: 75% across (56% of the pixels) is 14.6 ms, which fits.
		let t = drive(scale, 26, 25);
		expect(scale.step).toBe(1);
		t = drive(scale, 26, 10, t);
		expect(scale.step).toBe(1);
		drive(scale, 26, 200, t);
		expect(DYNAMIC_STEPS[scale.step]).toBe(0.75);
	});

	it("steps back up once the bigger step would fit with room", () => {
		const scale = new DynamicScale();
		let t = drive(scale, 26, 200);
		expect(scale.step).toBe(2);
		// The scene grows lighter: 12 ms at native.
		t = drive(scale, 12, 200, t);
		expect(scale.step).toBe(0);
	});

	it("does not climb into a step that would not fit", () => {
		const scale = new DynamicScale();
		drive(scale, 20, 400);
		// 20 ms at native misses; at 87.5% (15.3 ms) it fits, and native's 20 is past 80% of 16.7.
		expect(DYNAMIC_STEPS[scale.step]).toBe(0.875);
	});

	it("without the GPU's times, steps down on missed frames and tries up after three quiet seconds", () => {
		const scale = new DynamicScale();
		let t = 0;
		for (let i = 0; i < 25; i++) {
			t += BUDGET;
			scale.frame(t, BUDGET * 2, BUDGET, false);
		}
		expect(scale.step).toBe(1);
		for (let i = 0; i < 100; i++) {
			t += BUDGET;
			scale.frame(t, BUDGET, BUDGET, false);
		}
		expect(scale.step).toBe(1);
		for (let i = 0; i < 120; i++) {
			t += BUDGET;
			scale.frame(t, BUDGET, BUDGET, false);
		}
		expect(scale.step).toBe(0);
	});

	/** Frames as a 60 Hz screen shows them, missed (33 ms) wherever `missed` says for the step drawn. */
	const shown = (
		scale: DynamicScale,
		seconds: number,
		missed: (step: number, i: number) => boolean,
	) => {
		let t = 0;
		let changes = 0;
		for (let i = 0; t < seconds * 1000; i++) {
			const ms = missed(scale.step, i) ? BUDGET * 2 : BUDGET;
			t += ms;
			if (scale.frame(t, ms, BUDGET, false)) changes++;
		}
		return changes;
	};

	it("without the GPU's times, does not settle for one frame missed in five", () => {
		const scale = new DynamicScale();
		shown(scale, 10, (step, i) => step < 2 && i % 5 === 0);
		expect(scale.step).toBe(2);
		// One stray in twenty is let by.
		const steady = new DynamicScale();
		shown(steady, 10, (_, i) => i % 20 === 0);
		expect(steady.step).toBe(0);
	});

	it("waits longer after each step up that had to be taken back", () => {
		const changes = shown(new DynamicScale(), 120, (step) => step < 1);
		// Down once, then up and down again after 3, 6, 12, 24 and 48 seconds.
		expect(changes).toBeGreaterThan(5);
		expect(changes).toBeLessThanOrEqual(11);
	});

	it("says when it is at either end, where the quality level may act", () => {
		const scale = new DynamicScale();
		expect(scale.atEnd()).toBe(true);
		scale.step = 2;
		expect(scale.atEnd()).toBe(false);
		scale.step = DYNAMIC_STEPS.length - 1;
		expect(scale.atEnd()).toBe(true);
		scale.reset();
		expect(scale.share()).toBe(1);
	});
});

describe("Dynamic optimization", () => {
	/**
	 * The ladder, least visible first: light objects at half, bloom at half,
	 * bloom at a quarter, light objects at a quarter. One step for each window
	 * of frames that does not fit; one back for each with room, three seconds
	 * apart, and none while the render scale is still lowered.
	 */
	it("takes its savings in order while frames do not fit, and gives them back with room", async () => {
		const { DynamicSavings, DYNAMIC_SAVINGS } = await import(
			"../src/extensions/placeEditor/app/viewport/dynamicScale.js"
		);
		const savings = new DynamicSavings();
		let t = 0;
		const run = (ms: number, frames: number, mayGiveBack = true) => {
			for (let i = 0; i < frames; i++) {
				t += BUDGET;
				savings.frame(t, ms, BUDGET, true, mayGiveBack);
			}
		};
		run(10, 100);
		expect(savings.off()).toEqual([]);
		run(20, 25);
		expect(savings.off()).toEqual(["fullResLamps"]);
		expect(savings.full()).toBe(false);
		run(20, 200);
		expect(savings.off()).toEqual([...DYNAMIC_SAVINGS]);
		expect(savings.full()).toBe(true);
		// Room, but the render scale is still lowered: kept.
		run(8, 300, false);
		expect(savings.taken).toBe(DYNAMIC_SAVINGS.length);
		// Room: given back the last first, three seconds apart.
		for (let i = 0; i < 600 && savings.taken === DYNAMIC_SAVINGS.length; i++) run(8, 1);
		expect(savings.off()).toEqual(DYNAMIC_SAVINGS.slice(0, DYNAMIC_SAVINGS.length - 1));
		run(8, 2000);
		expect(savings.taken).toBe(0);
	});

	it("steps over a saving that cannot help, so the render scale is not held for it", async () => {
		const { DynamicSavings } = await import(
			"../src/extensions/placeEditor/app/viewport/dynamicScale.js"
		);
		// A place with no light objects and nothing glowing: only the sky's helps.
		const savings = new DynamicSavings();
		savings.setApplies((saving) => saving === "skyHalf");
		let t = 0;
		const run = (ms: number, frames: number, mayGiveBack = true) => {
			for (let i = 0; i < frames; i++) {
				t += BUDGET;
				savings.frame(t, ms, BUDGET, true, mayGiveBack);
			}
		};
		run(10, 100);
		expect(savings.full()).toBe(false);
		// One window over budget takes the sky's, past the light objects' before it.
		run(20, 25);
		expect(savings.off()).toEqual(["fullResLamps", "skyHalf"]);
		// Nothing left that helps: the render scale may go down at once.
		expect(savings.full()).toBe(true);
		// Given back in one step, the one stepped over with it.
		for (let i = 0; i < 600 && savings.taken > 0; i++) run(8, 1);
		expect(savings.taken).toBe(0);
	});

	it("holds nothing back where no saving can help", async () => {
		const { DynamicSavings } = await import(
			"../src/extensions/placeEditor/app/viewport/dynamicScale.js"
		);
		const savings = new DynamicSavings();
		savings.setApplies(() => false);
		expect(savings.full()).toBe(true);
		let t = 0;
		for (let i = 0; i < 100; i++) {
			t += BUDGET;
			expect(savings.frame(t, 30, BUDGET, true)).toBe(false);
		}
		expect(savings.taken).toBe(0);
	});

	it("comes to light objects' and bloom's least resolutions", async () => {
		const { savingsCome } = await import(
			"../src/extensions/placeEditor/app/viewport/dynamicScale.js"
		);
		expect(savingsCome([])).toEqual({ lamps: null, bloom: null, sky: null });
		expect(savingsCome(["fullResLamps"])).toEqual({ lamps: "half", bloom: null, sky: null });
		expect(savingsCome(["fullResLamps", "skyHalf", "bloomHalf"])).toEqual({
			lamps: "half",
			bloom: "half",
			sky: "half",
		});
		expect(
			savingsCome(["fullResLamps", "skyHalf", "bloomHalf", "bloomQuarter", "lampsQuarter"]),
		).toEqual({
			lamps: "quarter",
			bloom: "quarter",
			sky: "half",
		});
	});
});

/** What Dynamic's render scale and Dynamic optimization both read of moving frames. */
describe("the frame window", () => {
	it("says nothing until twenty frames are in, then the one three quarters up", () => {
		const frames = new FrameWindow();
		for (let i = 1; i < 20; i++) expect(frames.note(i * 16, i, BUDGET, true)).toBeNull();
		// Frames of 1 to 20 ms: the sixteenth slowest, three quarters up, is 16.
		expect(frames.note(20 * 16, 20, BUDGET, true)).toBe(16);
		// And the window starts again.
		expect(frames.note(21 * 16, 5, BUDGET, true)).toBeNull();
	});

	it("waits for a change to settle before saying again", () => {
		const frames = new FrameWindow();
		frames.moved(0);
		for (let i = 0; i < 25; i++) expect(frames.note(i * 16, 10, BUDGET, true)).toBeNull();
		expect(frames.note(600, 10, BUDGET, true)).toBe(10);
	});

	it("is over budget past 92% by the GPU's times, or 150% between frames", () => {
		const frames = new FrameWindow();
		expect(frames.over(BUDGET * 0.93, BUDGET, true)).toBe(true);
		expect(frames.over(BUDGET * 0.9, BUDGET, true)).toBe(false);
		expect(frames.over(BUDGET * 1.4, BUDGET, false)).toBe(false);
		expect(frames.over(BUDGET * 1.6, BUDGET, false)).toBe(true);
	});

	/** A reset starts the window and the settling again; when a frame was last missed stands. */
	it("keeps the last missed frame through a reset", () => {
		const frames = new FrameWindow();
		frames.note(100, BUDGET * 2, BUDGET, false);
		frames.moved(100);
		frames.reset();
		expect(frames.lastMiss).toBe(100);
		expect(frames.changed).toBe(Number.NEGATIVE_INFINITY);
	});
});

describe("Dynamic's steps where the GPU shares little memory", () => {
	it("go one step further, to 0.4 of Native across", async () => {
		const {
			DynamicScale: Scale,
			LOW_MEMORY_STEPS: low,
			DYNAMIC_STEPS: usual,
		} = await import("../src/extensions/placeEditor/app/viewport/dynamicScale.js");
		const was = Scale.steps;
		try {
			Scale.steps = low;
			const scale = new Scale();
			scale.step = low.length - 1;
			expect(scale.share()).toBe(0.4);
			expect(scale.atEnd()).toBe(true);
			Scale.steps = usual;
			// Back on the usual steps, a step past their end reads as their last.
			expect(scale.share()).toBe(0.5);
		} finally {
			Scale.steps = was;
		}
	});
});
