/**
 * The New Layout is a setting of every build, on by default, since 1.1.0-rc.28.
 *
 * Until then only canary builds had it. The daemon serves stable and canary
 * from the same address, and a stable build stored it as off with its other
 * preferences: off is kept only where somebody picked it.
 */

import { describe, expect, it } from "vitest";

import { LAYOUT_NOTICE_KEY, layoutNoticeDue, settleLayoutNotice } from "../src/app/layoutSeen.js";
import { rememberLegalSeen } from "../src/app/legalSeen.js";
import { DEFAULTS, layoutOf, PREFERENCES_KEY } from "../src/app/preferences.js";

const NEW = { nextLayout: true, layoutChosen: false };

describe("which layout a stored value means", () => {
	it("is the New Layout with nothing stored, in every build", () => {
		expect(DEFAULTS.nextLayout).toBe(true);
		for (const canary of [true, false]) {
			expect(layoutOf({}, canary)).toEqual(NEW);
			expect(layoutOf({ nextLayout: "off", layoutChosen: true }, canary)).toEqual(NEW);
			expect(layoutOf({ nextLayout: true }, canary)).toEqual(NEW);
		}
	});

	it("ignores an off that a stable build wrote without anybody picking it", () => {
		expect(layoutOf({ nextLayout: false }, false)).toEqual(NEW);
	});

	it("keeps a canary user's off, and the next stable build keeps it too", () => {
		const kept = layoutOf({ nextLayout: false }, true);
		expect(kept).toEqual({ nextLayout: false, layoutChosen: true });
		expect(layoutOf(kept, false)).toEqual(kept);
	});

	it("keeps a layout picked in Settings, in every build", () => {
		for (const canary of [true, false])
			for (const nextLayout of [true, false])
				expect(layoutOf({ nextLayout, layoutChosen: true }, canary)).toEqual({
					nextLayout,
					layoutChosen: true,
				});
	});
});

describe("the notice that the layout is new", () => {
	const store = (kept: Record<string, string> = {}) => {
		const map = new Map(Object.entries(kept));
		return {
			map,
			getItem: (key: string) => map.get(key) ?? null,
			setItem: (key: string, value: string) => void map.set(key, value),
		};
	};
	const opened = { "roswaal.recentProjects": '["/work/game"]' };

	it("is for somebody who has used the editor: the terms accepted, or a project opened", () => {
		const accepted = store();
		rememberLegalSeen(accepted);
		for (const storage of [accepted, store(opened)]) {
			settleLayoutNotice(storage);
			expect(layoutNoticeDue(storage, NEW)).toBe(true);
		}
	});

	it("is never for a new user, on this visit or after it", () => {
		const storage = store();
		settleLayoutNotice(storage);
		expect(layoutNoticeDue(storage, NEW)).toBe(false);
		rememberLegalSeen(storage);
		storage.setItem("roswaal.recentProjects", '["/work/game"]');
		settleLayoutNotice(storage);
		expect(layoutNoticeDue(storage, NEW)).toBe(false);
	});

	/** The docs site stores a theme under the same key as the editor's preferences. */
	it("is not for a reader of the docs who opens the editor for the first time", () => {
		const storage = store({ [PREFERENCES_KEY]: JSON.stringify({ ...DEFAULTS, theme: "nord" }) });
		settleLayoutNotice(storage);
		expect(layoutNoticeDue(storage, NEW)).toBe(false);
	});

	it("is not shown again, or over a layout already picked", () => {
		expect(layoutNoticeDue(store({ ...opened, [LAYOUT_NOTICE_KEY]: "shown" }), NEW)).toBe(false);
		expect(layoutNoticeDue(store(opened), { nextLayout: false, layoutChosen: true })).toBe(false);
		expect(layoutNoticeDue(store(opened), { nextLayout: true, layoutChosen: true })).toBe(false);
	});

	it("says nothing where storage refuses", () => {
		const refuses = {
			getItem: () => {
				throw new Error("blocked");
			},
			setItem: () => {
				throw new Error("blocked");
			},
		};
		expect(() => settleLayoutNotice(refuses)).not.toThrow();
		expect(layoutNoticeDue(refuses, NEW)).toBe(false);
	});
});
