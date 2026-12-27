/** The panels step aside in Sculpt and Sketch, and are as they were in Build. */

import { describe, expect, it } from "vitest";
import {
	closePanel,
	DEFAULT_LAYOUT,
	foldCard,
	type Layout,
	type PanelId,
	readLayout,
	reopenPanel,
	toggleDock,
} from "../src/app/panels.js";
import {
	allOrNone,
	anyOut,
	columnBack,
	columnEmpty,
	type DrawingLayouts,
	layoutIn,
	setAside,
	withLayout,
} from "../src/app/panelsAside.js";
import { DEFAULTS, PREFERENCES_KEY, readPreferences } from "../src/app/preferences.js";

const PLACE: PanelId[] = ["datamodel", "tree", "properties", "render"];
/** Somebody's own: DataModel and Rendering out, Project folded. */
const build: Layout = foldCard(
	reopenPanel(reopenPanel(DEFAULT_LAYOUT, "datamodel"), "render"),
	"tree",
	true,
);
const start = { layout: build, drawingLayouts: {} as DrawingLayouts };

describe("the panels, while somebody draws", () => {
	it("are all put away, and Build has its own as they were", () => {
		for (const mode of ["sculpt", "sketch"] as const)
			expect(anyOut(layoutIn(start, mode))).toBe(false);
		expect(layoutIn(start, null)).toBe(build);
	});

	it("leave Script analysis and Code where they are, along the foot", () => {
		expect(setAside(build).panels.analysis).toEqual(build.panels.analysis);
		expect(setAside(build).docks.bottom).toEqual(build.docks.bottom);
	});

	it("stay out in the mode they were opened in, and in no other", () => {
		const kept = withLayout(start, "sculpt", reopenPanel(layoutIn(start, "sculpt"), "properties"));
		expect(anyOut(layoutIn(kept, "sculpt"), ["properties"])).toBe(true);
		expect(anyOut(layoutIn(kept, "sculpt"), ["datamodel", "tree", "render"])).toBe(false);
		expect(anyOut(layoutIn(kept, "sketch"))).toBe(false);
		expect(kept.layout).toBe(build);
	});

	it("are kept for a mode only while one is out in it, so Build's changes reach it", () => {
		const opened = withLayout(start, "sketch", reopenPanel(layoutIn(start, "sketch"), "tree"));
		const shut = closePanel(layoutIn(opened, "sketch"), "tree");
		expect(withLayout(opened, "sketch", shut).drawingLayouts).toEqual({});
		// By its column's button as well.
		const hidden = toggleDock(layoutIn(opened, "sketch"), "left");
		expect(withLayout(opened, "sketch", hidden).drawingLayouts).toEqual({});
	});

	it("come back all at once, as Build has them, and go again", () => {
		const all = withLayout(start, "sculpt", allOrNone(start, "sculpt", PLACE));
		expect(layoutIn(all, "sculpt")).toBe(build);
		const none = withLayout(all, "sculpt", allOrNone(all, "sculpt", PLACE));
		expect(anyOut(layoutIn(none, "sculpt"))).toBe(false);
	});

	it("have DataModel and Properties to bring back where Build has none", () => {
		const bare = { layout: setAside(build), drawingLayouts: {} };
		const back = allOrNone(bare, "sculpt", PLACE);
		expect(PLACE.map((id) => anyOut(back, [id]))).toEqual([true, false, true, false]);
	});

	it("come back by their column", () => {
		const aside = layoutIn(start, "sculpt");
		expect(columnEmpty(aside, "left")).toBe(true);
		const back = columnBack(start, "sculpt", "left");
		expect(anyOut(back, ["datamodel"])).toBe(true);
		expect(back.panels.tree.folded).toBe(true);
		expect(anyOut(back, ["properties"])).toBe(false);
	});

	it("are remembered, and a browser that never had them keeps its layout", () => {
		const store = new Map<string, string>();
		const had = globalThis.localStorage;
		Object.defineProperty(globalThis, "localStorage", {
			configurable: true,
			value: { getItem: (k: string) => store.get(k) ?? null },
		});
		try {
			store.set(PREFERENCES_KEY, JSON.stringify({ ...DEFAULTS, layout: build }));
			expect(readPreferences().layout).toEqual(readLayout(build));
			expect(readPreferences().drawingLayouts).toEqual({});
			const drawingLayouts = { sketch: reopenPanel(setAside(build), "tree") };
			store.set(PREFERENCES_KEY, JSON.stringify({ ...DEFAULTS, layout: build, drawingLayouts }));
			expect(anyOut(readPreferences().drawingLayouts.sketch as Layout, ["tree"])).toBe(true);
		} finally {
			Object.defineProperty(globalThis, "localStorage", { configurable: true, value: had });
		}
	});
});
