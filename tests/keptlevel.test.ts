/** The level Automatic settled on, kept for each project's place (`viewport/keptLevel.ts`). */

import { describe, expect, it } from "vitest";
import {
	keepLevel,
	keptLevel,
	LEVELS_KEY,
	type LevelOf,
	MOST_LEVELS,
	SLOW_FOR_MS,
} from "../src/extensions/placeEditor/app/viewport/keptLevel.js";
import { AutoQuality, HOLD } from "../src/extensions/placeEditor/app/viewport/quality.js";

const storage = (text: string | null = null) => {
	const kept = { text };
	return {
		kept,
		getItem: () => kept.text,
		setItem: (_: string, value: string) => {
			kept.text = value;
		},
	};
};
const of = (file: string, root = "/a", renderer: LevelOf["renderer"] = "webgpu"): LevelOf => ({
	root,
	file,
	renderer,
});

describe("the level a device settled on", () => {
	it("is each project's own, and a new one's is the device's last", () => {
		const on = storage();
		expect(keptLevel(of("place.rbxl"), 0, on)).toBeNull();
		keepLevel(of("place.rbxl"), { level: 21, slow: null }, 1, on);
		keepLevel(of("place.rbxl", "/b"), { level: 10, slow: 15 }, 2, on);
		expect(keptLevel(of("place.rbxl"), 3, on)).toEqual({ level: 21, slow: null });
		expect(keptLevel(of("place.rbxl", "/b"), 3, on)).toEqual({ level: 10, slow: 15 });
		// That the other could not hold 15 says nothing of this one.
		expect(keptLevel(of("place.rbxl", "/c"), 3, on)).toEqual({ level: 10, slow: null });
		// WebGL2 is another matter than WebGPU.
		expect(keptLevel(of("place.rbxl", "/a", "webgl2"), 3, on)).toBeNull();
	});

	it("tries a level that was too slow again after a week", () => {
		const on = storage();
		keepLevel(of("p"), { level: 10, slow: 15 }, 0, on);
		expect(keptLevel(of("p"), SLOW_FOR_MS - 1, on)?.slow).toBe(15);
		expect(keptLevel(of("p"), SLOW_FOR_MS, on)).toEqual({ level: 10, slow: null });
	});

	it("is kept for the latest places alone", () => {
		const on = storage();
		for (let i = 0; i < MOST_LEVELS + 5; i++)
			keepLevel(of(`p${i}`), { level: 5, slow: null }, i, on);
		keepLevel(of("last"), { level: 15, slow: null }, 99, on);
		expect(Object.keys(JSON.parse(on.kept.text ?? "{}"))).toHaveLength(MOST_LEVELS + 1);
		expect(keptLevel(of("last"), 99, on)?.level).toBe(15);
		// The first was given up: it has the device's last.
		expect(keptLevel(of("p0"), 99, on)?.level).toBe(15);
	});

	it("is nothing where what is kept is nonsense, or storage refuses", () => {
		for (const text of ["{", "[]", "3", '{"[\\"webgpu\\",\\"/a\\",\\"p\\"]":{"level":"x"}}'])
			expect(keptLevel(of("p"), 0, storage(text)), text).toBeNull();
		const refuses = {
			getItem: () => null,
			setItem: () => {
				throw new Error("full");
			},
		};
		expect(() => keepLevel(of("p"), { level: 5, slow: null }, 0, refuses)).not.toThrow();
		expect(LEVELS_KEY).toBe("roswaal.autoLevels");
	});
});

describe("Automatic, where it was before", () => {
	const draw = (auto: AutoQuality, ms: number, forMs: number, from = 0) => {
		let now = from;
		for (; now < from + forMs; now += ms) auto.frame(ms, now);
		return now;
	};
	it("says when it has settled, and does not climb to what was too slow", () => {
		const auto = new AutoQuality(10, 15);
		expect([auto.level, auto.slow]).toEqual([10, 15]);
		const now = draw(auto, 8, HOLD - 500);
		expect(auto.settled(now)).toBe(false);
		const later = draw(auto, 8, 3 * HOLD, now);
		expect(auto.settled(later)).toBe(true);
		expect(auto.level).toBe(10);
		expect(new AutoQuality(21).slow).toBeNull();
	});
});
