/**
 * Settings › Editing places › Outline Mode (1.1.0-rc.27): its declaration
 * and defaults, Hidden edges now off by default, the boxes each box mode
 * draws round a picked thing, and what Outline Silhouette tells a view.
 */

import { describe, expect, it } from "vitest";
import { declaredSettings, readExtension } from "../src/app/extensionSettings.js";
import { PLACE_EDITOR } from "../src/extensions/index.js";
import { boxAround, outlineBox } from "../src/extensions/placeEditor/app/viewport/box.js";
import { BOX_FLOATS } from "../src/extensions/placeEditor/app/viewport/highlightRect.js";
import {
	boundsOf,
	MASK_HOVER,
	MASK_PICKED,
	SILHOUETTE_TAPS,
	silhouetteRows,
	silhouetteTapList,
} from "../src/extensions/placeEditor/app/viewport/silhouette.js";
import { SCENE_STRIDE } from "../src/extensions/placeEditor/core/scene.js";
import { OUTLINE_MODES, PLACE_EDITING } from "../src/extensions/placeEditor/settings.js";

const decl = (key: string) => PLACE_EDITING.flatMap((g) => g.settings).find((d) => d.key === key);
const nothing = { getItem: () => null };

describe("Outline Mode's setting", () => {
	it("offers the three, by name, beside Selection outline", () => {
		const keys = PLACE_EDITING.flatMap((g) => g.settings).map((d) => d.key);
		expect(keys.indexOf("outlineMode")).toBe(keys.indexOf("outlineWidth") + 1);
		const mode = decl("outlineMode");
		expect(mode?.title).toBe("Outline Mode");
		expect(mode?.type).toBe("choice");
		expect(mode?.type === "choice" && mode.choices.map((c) => c.label)).toEqual([
			"Outline Silhouette",
			"Axis-Aligned Bounds Box",
			"World Aligned Bounds Box",
		]);
		expect(OUTLINE_MODES.map((m) => m.value)).toEqual(["silhouette", "axis", "world"]);
	});

	/** What was drawn before rc.27: a box on the picked thing's own axes. */
	it("is the box on the picked thing's own axes by default, as before", () => {
		expect(decl("outlineMode")?.default).toBe("axis");
		expect(readExtension(PLACE_EDITOR, nothing).values.outlineMode).toBe("axis");
	});

	it("is kept, and anything it does not offer is the default", () => {
		const stored = (value: unknown) => ({
			getItem: (key: string) =>
				key === "roswaal.ext.placeEditor"
					? JSON.stringify({ on: true, values: { outlineMode: value } })
					: null,
		});
		expect(readExtension(PLACE_EDITOR, stored("silhouette")).values.outlineMode).toBe("silhouette");
		expect(readExtension(PLACE_EDITOR, stored("world")).values.outlineMode).toBe("world");
		expect(readExtension(PLACE_EDITOR, stored("sphere")).values.outlineMode).toBe("axis");
		expect(declaredSettings(PLACE_EDITOR).map((d) => d.key)).toContain("outlineMode");
	});
});

describe("Hidden edges", () => {
	it("is off by default: parts in front hide the outline", () => {
		const through = decl("outlineThrough");
		expect(through?.default).toBe(false);
		expect(readExtension(PLACE_EDITOR, nothing).values.outlineThrough).toBe(false);
	});

	it("keeps a stored choice either way", () => {
		const stored = (on: boolean) => ({
			getItem: (key: string) =>
				key === "roswaal.ext.placeEditor"
					? JSON.stringify({ on: true, values: { outlineThrough: on } })
					: null,
		});
		expect(readExtension(PLACE_EDITOR, stored(true)).values.outlineThrough).toBe(true);
		expect(readExtension(PLACE_EDITOR, stored(false)).values.outlineThrough).toBe(false);
	});
});

// -- The boxes ------------------------------------------------------------------

/** 30 degrees about Y, row-major: its columns are the turned axes. */
const c = Math.cos(Math.PI / 6);
const s = Math.sin(Math.PI / 6);
const TURNED = [c, 0, s, 0, 1, 0, -s, 0, c];
const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** A scene row: each axis times the size along it, then the centre. */
function row(centre: number[], size: number[], r = IDENTITY): Float32Array {
	const out = new Float32Array(SCENE_STRIDE);
	for (let j = 0; j < 3; j++) for (let a = 0; a < 3; a++) out[j * 3 + a] = r[a * 3 + j] * size[j];
	out.set(centre, 9);
	return out;
}

function close(got: ArrayLike<number>, want: readonly number[]): void {
	expect(got.length).toBeGreaterThanOrEqual(want.length);
	want.forEach((w, i) => {
		expect(got[i], `[${i}]`).toBeCloseTo(w, 4);
	});
}

/** A box's size along each of its axes, and its centre. */
const sizeOf = (b: ArrayLike<number>) =>
	[0, 1, 2].map((j) => Math.hypot(b[j * 3], b[j * 3 + 1], b[j * 3 + 2]));

describe("Axis-Aligned Bounds Box", () => {
	it("is a part's own box, turned with its CFrame", () => {
		const part = row([3, 1, 2], [4, 1, 2], TURNED);
		const box = outlineBox("axis", [part], part);
		expect(box).toBe(part);
		close(sizeOf(box), [4, 1, 2]);
	});

	it("is square to a Model's pivot, holding every part", () => {
		// Two parts along the model's own X, 4 studs apart, the model turned 30 degrees.
		const a = row([0, 0, 0], [2, 2, 2], TURNED);
		const b = row([4 * c, 0, -4 * s], [2, 2, 2], TURNED);
		const box = outlineBox("axis", [a, b], undefined, [...TURNED, 0, 0, 0]);
		// 6 x 2 x 2 in the model's frame, its X the turned one, centred between them.
		close(sizeOf(box), [6, 2, 2]);
		close(box.slice(0, 3), [6 * c, 0, -6 * s]);
		close(box.slice(9, 12), [2 * c, 0, -2 * s]);
	});

	it("is square to the world for a Folder, which has no pivot", () => {
		const a = row([0, 0, 0], [2, 2, 2]);
		const b = row([4, 0, 0], [2, 2, 2]);
		close(outlineBox("axis", [a, b]), [6, 0, 0, 0, 2, 0, 0, 0, 2, 2, 0, 0]);
	});
});

describe("World Aligned Bounds Box", () => {
	it("is square to the world round a turned part, holding all of it", () => {
		const part = row([0, 0, 0], [4, 1, 2], TURNED);
		const box = outlineBox("world", [part], part);
		// The turned 4 x 2 footprint, square to the world: 4c + 2s across X, 4s + 2c along Z.
		close(box.slice(0, 12), [4 * c + 2 * s, 0, 0, 0, 1, 0, 0, 0, 4 * s + 2 * c, 0, 0, 0]);
	});

	it("ignores a Model's pivot", () => {
		const a = row([0, 0, 0], [2, 2, 2], TURNED);
		const b = row([4 * c, 0, -4 * s], [2, 2, 2], TURNED);
		const world = outlineBox("world", [a, b], undefined, [...TURNED, 0, 0, 0]);
		close(world, Array.from(boxAround([a, b])));
		// Square to the world, so each axis is along one of the world's.
		expect(world[1]).toBe(0);
		expect(world[2]).toBe(0);
		expect(world[3]).toBe(0);
		expect(world[5]).toBe(0);
	});

	it("is the same as the axis box for a part square to the world", () => {
		const part = row([1, 2, 3], [4, 5, 6]);
		close(outlineBox("world", [part], part), Array.from(outlineBox("axis", [part], part)));
	});

	it("is nothing round nothing", () => {
		expect(outlineBox("world", []).length).toBe(0);
		expect(outlineBox("axis", []).length).toBe(0);
	});
});

// -- Outline Silhouette -----------------------------------------------------------

describe("Outline Silhouette's rows", () => {
	it("mark each part picked or under the pointer, picked winning", () => {
		const rows = silhouetteRows({ picked: new Set([2, 5]), hover: new Set([5, 7]) });
		expect(Array.from(rows)).toEqual([0, 0, MASK_PICKED, 0, 0, MASK_PICKED, 0, MASK_HOVER]);
		expect(MASK_PICKED).not.toBe(MASK_HOVER);
	});

	it("are one row long for nothing", () => {
		expect(Array.from(silhouetteRows({ picked: new Set(), hover: new Set() }))).toEqual([0]);
	});
});

describe("Outline Silhouette's taps", () => {
	it("are three rings, 16, 8 and 4 ways, at the whole width, half and a quarter", () => {
		expect(SILHOUETTE_TAPS.length).toBe(28);
		const radii = SILHOUETTE_TAPS.map(([x, y]) => Math.hypot(x, y));
		close(radii.slice(0, 16), Array(16).fill(1));
		close(radii.slice(16, 24), Array(8).fill(0.5));
		close(radii.slice(24), Array(4).fill(0.25));
	});

	/** A solid shape's edge is found within 4% of the width, whichever way it lies. */
	it("find a straight edge at any angle within 4% of the width", () => {
		for (let deg = 0; deg < 360; deg += 1) {
			const a = (deg * Math.PI) / 180;
			const reach = Math.max(...SILHOUETTE_TAPS.map(([x, y]) => x * Math.cos(a) + y * Math.sin(a)));
			expect(reach, `${deg} degrees`).toBeGreaterThan(0.96);
		}
	});

	it("are written out for either shader language", () => {
		expect(silhouetteTapList("vec2f").split("vec2f(").length - 1).toBe(28);
		expect(silhouetteTapList("vec2").startsWith("vec2(1.00000, 0.00000)")).toBe(true);
	});
});

describe("Outline Silhouette's bounds", () => {
	it("are each row's axes and middle, for the screen rectangle", () => {
		const rows = new Float32Array(2 * SCENE_STRIDE);
		rows.set(row([1, 2, 3], [4, 5, 6]), 0);
		rows.set(row([7, 8, 9], [1, 1, 1]), SCENE_STRIDE);
		const bounds = boundsOf(rows);
		expect(bounds.length).toBe(2 * BOX_FLOATS);
		close(bounds.slice(0, BOX_FLOATS), [4, 0, 0, 0, 5, 0, 0, 0, 6, 1, 2, 3]);
		close(bounds.slice(BOX_FLOATS), [1, 0, 0, 0, 1, 0, 0, 0, 1, 7, 8, 9]);
	});
});
