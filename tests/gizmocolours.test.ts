/**
 * The gizmos' colours: every pair a person must tell apart, measured in
 * CIEDE2000 (about 2 is just seen, 10 plain) as normal sight and each colour
 * blindness see them, simulated; each readable on its dark edge; and Custom,
 * made from whichever preset was shown.
 */

import { describe, expect, it } from "vitest";

import { alikeTo, ciede2000, labAs, SIGHTS, type Sight } from "../src/app/colourSight.js";
import { validValue } from "../src/app/extensionSettings.js";
import { PLACE_EDITOR } from "../src/extensions/index.js";
import {
	EDGE_APART,
	EDGE_APART_MOST,
	EDGE_DARK,
	EDGE_LIGHT,
	GIZMO_APART,
	GIZMO_CUSTOM_DEFAULT,
	GIZMO_EDGES,
	GIZMO_PAIRS,
	GIZMO_PARTS,
	GIZMO_PRESETS,
	type GizmoPreset,
	type GizmoRgb,
	gizmoCustomValid,
	gizmoEdgeOf,
	gizmoInk,
	gizmoMadeFrom,
	gizmoPalette,
	gizmoRecoloured,
	gizmoReset,
	gizmoSwatches,
	STANDARD_GIZMOS,
} from "../src/extensions/placeEditor/gizmoColours.js";
import { applyProfile } from "../src/extensions/placeEditor/settingsProfile.js";

const lab = (c: GizmoRgb, sight: Sight) =>
	labAs(
		c.map((v) => v * 255),
		sight,
	);
const linear = (c: readonly number[]) =>
	c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));

/** WCAG's contrast of two colours, 1 to 21. */
function contrast(a: GizmoRgb, b: GizmoRgb): number {
	const light = (c: GizmoRgb) => {
		const [r, g, blue] = linear(c);
		return 0.2126 * r + 0.7152 * g + 0.0722 * blue;
	};
	const [x, y] = [light(a), light(b)];
	return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const pairs = GIZMO_PAIRS.map(([a, b]) => [GIZMO_PARTS[a][0], GIZMO_PARTS[b][0]] as const);

/** The two closest of a preset's pairs, as `sight` sees them. */
function closest(preset: GizmoPreset, sight: Sight): { apart: number; pair: string } {
	const p = gizmoPalette({ gizmoColours: preset });
	return pairs
		.map(([a, b]) => ({
			apart: ciede2000(lab(p[a], sight), lab(p[b], sight)),
			pair: `${a} and ${b}`,
		}))
		.reduce((m, x) => (x.apart < m.apart ? x : m));
}

describe("two hard to tell apart", () => {
	const alike = (gizmoColours: string, sight: Sight) =>
		alikeTo(
			gizmoSwatches({ gizmoColours }).map(({ rgb }) => rgb),
			GIZMO_PAIRS,
			sight,
		).map(([a, b]) => `${GIZMO_PARTS[a][0]} ${GIZMO_PARTS[b][0]}`);

	it("are none in a preset, to the sight it is for", () => {
		expect(alike("redGreen", "deuteranopia")).toEqual([]);
		expect(alike("redGreen", "protanopia")).toEqual([]);
		expect(alike("blueYellow", "tritanopia")).toEqual([]);
		expect(alike("contrast", "normal")).toEqual([]);
	});

	it("are found in Standard for each colour blindness, the nearest first", () => {
		expect(alike("standard", "deuteranopia")).toContain("x y");
		for (const [sight] of SIGHTS) expect(alike("standard", sight)[0]).toBe("z selection");
	});

	it("are asked of every two once", () => {
		const said = GIZMO_PAIRS.map((pair) => pair.join());
		expect(new Set(said).size).toBe(said.length);
		expect(GIZMO_PAIRS.every(([a, b]) => a < b)).toBe(true);
	});
});

describe("a set changed", () => {
	const one = gizmoRecoloured({ gizmoColours: "redGreen" }, 2, [1, 2, 3]);

	it("says what it was made from, and which of it is changed", () => {
		expect(gizmoMadeFrom({ gizmoColours: "standard" })).toEqual({
			preset: "standard",
			changed: GIZMO_PARTS.map(() => false),
		});
		const from = gizmoMadeFrom(one);
		expect(from.preset).toBe("redGreen");
		expect(from.changed.map(Number).join("")).toBe("0010000000");
	});

	it("is that set again once its last changed colour is put back", () => {
		const two = gizmoRecoloured(one, 0, [9, 9, 9]);
		const back = gizmoReset(two, 2);
		expect(back.gizmoColours).toBe("custom");
		expect(gizmoMadeFrom(back).changed.map(Number).join("")).toBe("1000000000");
		expect(gizmoReset(back, 0).gizmoColours).toBe("redGreen");
	});
});

describe("the gizmos' colours", () => {
	it("are measured as the published examples of CIEDE2000 are", () => {
		expect(ciede2000([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(2.0425, 4);
		expect(ciede2000([50, 2.5, 0], [73, 25, -18])).toBeCloseTo(27.1492, 4);
		expect(ciede2000([22.7233, 20.0904, -46.694], [23.0331, 14.973, -42.5619])).toBeCloseTo(
			2.0373,
			4,
		);
	});

	const made: [GizmoPreset, Sight[]][] = [
		["redGreen", ["normal", "deuteranopia", "protanopia"]],
		["blueYellow", ["normal", "tritanopia"]],
		["contrast", ["normal"]],
	];
	for (const [preset, sights] of made)
		it.each(sights)(`${preset} keeps every two apart, seen with %s`, (sight) => {
			const { apart, pair } = closest(preset, sight);
			expect(apart, pair).toBeGreaterThan(GIZMO_APART);
		});

	it("need the presets: Standard's closest two are nearly one with each colour blindness", () => {
		for (const sight of ["deuteranopia", "protanopia", "tritanopia"] as const)
			expect(closest("standard", sight).apart).toBeLessThan(5);
	});

	it("read on a dark edge: 3 to 1 at least, and 7 to 1 in High contrast", () => {
		for (const { value } of GIZMO_PRESETS) {
			const p = gizmoPalette({ gizmoColours: value });
			for (const [part] of GIZMO_PARTS)
				expect(contrast(p[part], gizmoEdgeOf(p.edge, p[part])), `${value} ${part}`).toBeGreaterThan(
					value === "contrast" ? 7 : 3,
				);
		}
		expect(gizmoPalette({ gizmoColours: "contrast" }).edge.wide).toBeGreaterThan(1);
	});

	it("read on light edges, those too pale for one keeping a dark edge", () => {
		for (const { value } of GIZMO_PRESETS) {
			const p = gizmoPalette({ gizmoColours: value, gizmoEdges: "light" });
			for (const [part] of GIZMO_PARTS) {
				const edge = gizmoEdgeOf(p.edge, p[part]);
				const said = `${value} ${part}`;
				expect(contrast(p[part], edge), said).toBeGreaterThan(
					value === "contrast" ? EDGE_APART_MOST : EDGE_APART,
				);
				// Low in contrast, it is told from its edge by its hue.
				if (edge === EDGE_LIGHT)
					expect(ciede2000(lab(p[part], "normal"), lab(edge, "normal")), said).toBeGreaterThan(20);
				// The shaders' luminance is by a plain 2.2: on the same side of the turn.
				const [r, g, b] = p[part].map((v) => v ** 2.2);
				const own = 0.2126 * r + 0.7152 * g + 0.0722 * b;
				expect(own > p.edge.turn, said).toBe(edge === EDGE_DARK);
				expect(Math.abs(own - p.edge.turn), said).toBeGreaterThan(0.01);
				// A held handle, and every white mark with it.
				if (part === "held") expect(edge, said).toBe(EDGE_DARK);
				// High contrast is that on dark alone.
				if (value === "contrast") expect(edge, said).toBe(EDGE_DARK);
			}
			// What is worked along looks alike: no axis with an edge of its own.
			expect(new Set([p.x, p.y, p.z].map((c) => gizmoEdgeOf(p.edge, c))).size, value).toBe(1);
		}
	});

	it("give a mark near black a light edge, and None no edge at all", () => {
		const { edge } = gizmoPalette({});
		expect(gizmoEdgeOf(edge, [0, 0, 0])).toBe(EDGE_LIGHT);
		expect(gizmoEdgeOf(edge, STANDARD_GIZMOS.z)).toBe(EDGE_DARK);
		expect(GIZMO_EDGES.map(({ value }) => gizmoPalette({ gizmoEdges: value }).edge.wide)).toEqual([
			1, 1, 0,
		]);
	});

	it("write an axis's letter on its own colour in whichever of black and white reads", () => {
		for (const { value } of GIZMO_PRESETS) {
			const p = gizmoPalette({ gizmoColours: value });
			for (const part of ["x", "y", "z", "selection"] as const) {
				const ink: GizmoRgb = gizmoInk(p[part]) === "#fff" ? [1, 1, 1] : [0.067, 0.067, 0.067];
				expect(contrast(p[part], ink), `${value} ${part}`).toBeGreaterThan(4.4);
			}
		}
	});
});

describe("Custom gizmo colours", () => {
	it("start from what was shown, one changed", () => {
		const next = gizmoRecoloured({ gizmoColours: "redGreen" }, 2, [1, 2, 255]);
		expect(next.gizmoColours).toBe("custom");
		expect(gizmoCustomValid(next.gizmoCustom)).toBe(true);
		const p = gizmoPalette(next);
		expect(p.z.map((c) => Math.round(c * 255))).toEqual([1, 2, 255]);
		expect(p.x).toEqual(gizmoPalette({ gizmoColours: "redGreen" }).x);
		expect(gizmoSwatches(next)[2]).toEqual({ label: "Z axis", rgb: [1, 2, 255] });
	});

	it("are Standard's where what is stored is none", () => {
		expect(gizmoPalette({ gizmoColours: "custom", gizmoCustom: "red" })).toEqual(STANDARD_GIZMOS);
		expect(gizmoPalette({ gizmoColours: "none such" })).toEqual(STANDARD_GIZMOS);
		expect(gizmoCustomValid(`${GIZMO_CUSTOM_DEFAULT},ffffff`)).toBe(false);
	});

	it("are kept, checked and carried in a settings profile as the settings beside them", () => {
		const decl = PLACE_EDITOR.placeEditing
			?.flatMap((g) => g.settings)
			.find((d) => d.key === "gizmoCustom");
		if (!decl) throw new Error("no gizmoCustom");
		const { gizmoCustom } = gizmoRecoloured({}, 0, [9, 9, 9]);
		expect(validValue(decl, gizmoCustom)).toBe(gizmoCustom);
		expect(validValue(decl, "javascript:")).toBe(GIZMO_CUSTOM_DEFAULT);
		const file = (value: string) =>
			JSON.stringify({
				kind: "roswaal-settings-profile",
				extension: "placeEditor",
				values: { gizmoColours: "custom", gizmoCustom: value },
			});
		const read = applyProfile(PLACE_EDITOR, { on: true, values: {} }, file(gizmoCustom));
		expect(read).toMatchObject({ ok: true, left: [], state: { values: { gizmoCustom } } });
		expect(applyProfile(PLACE_EDITOR, { on: true, values: {} }, file("x"))).toMatchObject({
			left: ["gizmoCustom"],
		});
	});
});
