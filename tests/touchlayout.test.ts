/** Where the touch controls' arrangement is kept, between Settings and the view. */

import { beforeEach, describe, expect, it, vi } from "vitest";

const KEY = "roswaal.view.touch";
const SPOT = { h: "left", x: 30, v: "bottom", y: 118 } as const;
const ARRANGEMENT = { move: SPOT, look: { ...SPOT, h: "right" as const }, rise: SPOT };

/** The module afresh, over a browser that holds `stored`; or one whose storage refuses. */
async function opened(stored: string | null, refuses = false) {
	const kept = new Map<string, string>(stored === null ? [] : [[KEY, stored]]);
	const guard = () => {
		if (refuses) throw new Error("refused");
	};
	vi.resetModules();
	vi.stubGlobal("localStorage", {
		getItem: (key: string) => {
			guard();
			return kept.get(key) ?? null;
		},
		setItem: (key: string, value: string) => {
			guard();
			kept.set(key, value);
		},
		removeItem: (key: string) => {
			guard();
			kept.delete(key);
		},
	});
	return { kept, layout: await import("../src/extensions/placeEditor/touchLayout.js") };
}

describe("the arrangement kept", () => {
	beforeEach(() => vi.unstubAllGlobals());

	it("is saved, leaves the mode, and is there the next time", async () => {
		const { kept, layout } = await opened(null);
		const heard = vi.fn();
		layout.onTouchLayout(heard);
		layout.setArranging(true);
		layout.draftArrangement({ upright: ARRANGEMENT });
		layout.draftArrangement({ rails: SPOT });
		expect(layout.touchLayout().saved).toEqual({});
		layout.saveArrangements();
		expect(layout.touchLayout().draft).toBeNull();
		expect(heard).toHaveBeenCalledTimes(4);
		const again = await opened(kept.get(KEY) ?? null);
		expect(again.layout.touchLayout().saved).toEqual({ upright: ARRANGEMENT, rails: SPOT });
	});

	it("is what was saved before, on Cancel", async () => {
		const { kept, layout } = await opened(JSON.stringify({ upright: ARRANGEMENT }));
		layout.setArranging(true);
		layout.draftArrangement({ upright: undefined });
		layout.setArranging(false);
		expect(layout.touchLayout()).toMatchObject({ saved: { upright: ARRANGEMENT }, draft: null });
		layout.draftArrangement({ upright: undefined });
		layout.saveArrangements();
		expect(JSON.parse(kept.get(KEY) ?? "null")).toEqual({ upright: ARRANGEMENT });
	});

	it("stores nothing once both ways up are the default again", async () => {
		const { kept, layout } = await opened(JSON.stringify({ upright: ARRANGEMENT }));
		layout.setArranging(true);
		layout.draftArrangement({ upright: undefined });
		layout.saveArrangements();
		expect(kept.has(KEY)).toBe(false);
	});

	it("is the default over a damaged value, or a storage that refuses", async () => {
		expect((await opened("{oops")).layout.touchLayout().saved).toEqual({});
		const { layout } = await opened(null, true);
		expect(layout.touchLayout().saved).toEqual({});
		layout.setArranging(true);
		layout.draftArrangement({ sideways: ARRANGEMENT });
		layout.saveArrangements();
		expect(layout.touchLayout().saved).toEqual({ sideways: ARRANGEMENT });
	});
});
