/**
 * The gizmos' colours: every pair a person must tell apart, measured in
 * CIEDE2000 (about 2 is just seen, 10 plain) as normal sight and each colour
 * blindness see them, simulated; each readable on its dark edge; and Custom,
 * made from whichever preset was shown.
 */

import { describe, expect, it } from "vitest";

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
	GIZMO_PARTS,
	GIZMO_PRESETS,
	type GizmoPart,
	type GizmoPreset,
	type GizmoRgb,
	gizmoCustomValid,
	gizmoEdgeOf,
	gizmoInk,
	gizmoPalette,
	gizmoRecoloured,
	gizmoSwatches,
	STANDARD_GIZMOS,
} from "../src/extensions/placeEditor/gizmoColours.js";
import { applyProfile } from "../src/extensions/placeEditor/settingsProfile.js";

type Sight = "normal" | "deuteranopia" | "protanopia" | "tritanopia";

/** Machado, Oliveira and Fernandes (2009) at full severity, on linear sRGB. */
const SIMULATED: Record<Exclude<Sight, "normal">, number[][]> = {
	deuteranopia: [
		[0.367322, 0.860646, -0.227968],
		[0.280085, 0.672501, 0.047413],
		[-0.01182, 0.04294, 0.968881],
	],
	protanopia: [
		[0.152286, 1.052583, -0.204868],
		[0.114503, 0.786281, 0.099216],
		[-0.003882, -0.048116, 1.051998],
	],
	tritanopia: [
		[1.255528, -0.076749, -0.178779],
		[-0.078411, 0.930809, 0.147602],
		[0.004733, 0.691367, 0.3039],
	],
};

const linear = (c: readonly number[]) =>
	c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));

/** A colour in CIELAB (D65) as `sight` sees it. */
function lab(c: GizmoRgb, sight: Sight): number[] {
	const l = linear(c);
	const [r, g, b] =
		sight === "normal"
			? l
			: SIMULATED[sight].map((row) =>
					Math.min(1, Math.max(0, row[0] * l[0] + row[1] * l[1] + row[2] * l[2])),
				);
	const [x, y, z] = [
		(0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047,
		0.2126729 * r + 0.7151522 * g + 0.072175 * b,
		(0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883,
	].map((t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116));
	return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** CIEDE2000, as Sharma, Wu and Dalal (2005) write it. */
function ciede2000([l1, a1, b1]: number[], [l2, a2, b2]: number[]): number {
	const rad = Math.PI / 180;
	const c = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
	const g = 0.5 * (1 - Math.sqrt(c ** 7 / (c ** 7 + 25 ** 7)));
	const [p1, p2] = [a1 * (1 + g), a2 * (1 + g)];
	const [c1, c2] = [Math.hypot(p1, b1), Math.hypot(p2, b2)];
	const hue = (y: number, x: number) =>
		x === 0 && y === 0 ? 0 : (Math.atan2(y, x) / rad + 360) % 360;
	const [h1, h2] = [hue(b1, p1), hue(b2, p2)];
	const grey = c1 * c2 === 0;
	let turn = grey ? 0 : h2 - h1;
	if (turn > 180) turn -= 360;
	if (turn < -180) turn += 360;
	const dh = 2 * Math.sqrt(c1 * c2) * Math.sin((turn / 2) * rad);
	const l = (l1 + l2) / 2;
	const cm = (c1 + c2) / 2;
	const sum = h1 + h2;
	const h = grey
		? sum
		: Math.abs(h1 - h2) <= 180
			? sum / 2
			: sum < 360
				? (sum + 360) / 2
				: (sum - 360) / 2;
	const t =
		1 -
		0.17 * Math.cos((h - 30) * rad) +
		0.24 * Math.cos(2 * h * rad) +
		0.32 * Math.cos((3 * h + 6) * rad) -
		0.2 * Math.cos((4 * h - 63) * rad);
	const sl = 1 + (0.015 * (l - 50) ** 2) / Math.sqrt(20 + (l - 50) ** 2);
	const sc = 1 + 0.045 * cm;
	const sh = 1 + 0.015 * cm * t;
	const turned =
		-Math.sin(60 * Math.exp(-(((h - 275) / 25) ** 2)) * rad) *
		2 *
		Math.sqrt(cm ** 7 / (cm ** 7 + 25 ** 7));
	return Math.sqrt(
		((l2 - l1) / sl) ** 2 +
			((c2 - c1) / sc) ** 2 +
			(dh / sh) ** 2 +
			turned * ((c2 - c1) / sc) * (dh / sh),
	);
}

/** WCAG's contrast of two colours, 1 to 21. */
function contrast(a: GizmoRgb, b: GizmoRgb): number {
	const light = (c: GizmoRgb) => {
		const [r, g, blue] = linear(c);
		return 0.2126 * r + 0.7152 * g + 0.0722 * blue;
	};
	const [x, y] = [light(a), light(b)];
	return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Handles drawn side by side, and the outline they stand on; and an Attachment's own three with it. */
const TOGETHER: GizmoPart[][] = [
	["x", "y", "z", "held", "selection", "first", "second"],
	["attachment", "first", "second", "selection"],
];
const pairs = TOGETHER.flatMap((parts) =>
	parts.flatMap((a, i) => parts.slice(i + 1).map((b) => [a, b] as const)),
);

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
