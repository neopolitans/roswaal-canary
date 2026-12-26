/**
 * The gradient and curve editors' sums: whatever is added, dragged, deleted
 * or turned round, what comes out is a sequence Roblox takes, and a keypoint
 * a change does not name keeps every digit it had.
 */

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { CurveEditor } from "../src/app/CurveEditor.jsx";
import { GradientEditor } from "../src/app/GradientEditor.jsx";
import { sameShape } from "../src/app/PlaceBrowser.jsx";
import { manyFields, sharedRows, writesFor } from "../src/app/placeMany.js";
import { placeOver } from "../src/app/SequencePopover.jsx";
import { numberOf } from "../src/app/sequenceEditing.jsx";
import {
	added,
	addedBeside,
	curveLimits,
	fittedRange,
	flat,
	gradientCss,
	keyAt,
	mostEnvelope,
	moved,
	nearest,
	nextAtSamePlace,
	removed,
	reversed,
	shortNumber,
	spread,
	valued,
} from "../src/app/sequenceMath.js";
import type { PlaceInstanceInfo } from "../src/core/rbx/browse.js";
import type { ColorKeypoint, NumberKeypoint } from "../src/core/rbx/dom.js";
import { sequenceProblem } from "../src/core/rbx/sequenceRules.js";

const FINE = 0.12345678901234;
const curve: NumberKeypoint[] = [
	[0, FINE, 0],
	[0.3, 1, 0.25],
	[0.7, 0.5, 0],
	[1, FINE, 0],
];
const seeded = (seed: number) => () => {
	seed = (seed * 16807) % 2147483647;
	return seed / 2147483647;
};

describe("any run of changes", () => {
	it("leaves a sequence Roblox takes", () => {
		const next = seeded(42);
		const pick = (n: number) => Math.floor(next() * n);
		for (let run = 0; run < 200; run++) {
			let keys: NumberKeypoint[] = [
				[0, next(), 0],
				[1, next(), 0],
			];
			for (let step = 0; step < 40; step++) {
				const i = pick(keys.length);
				// Past the ends too, and onto another's time.
				const t = next() < 0.2 ? keys[pick(keys.length)][0] : next() * 1.4 - 0.2;
				const key = valued([t, 0, next()], next() * 3 - 1, { min: 0, max: 1 });
				const made = [
					() => added(keys, [Math.min(1, Math.max(0, t)), key[1], key[2]])?.keys,
					() => moved(keys, i, key).keys,
					() => moved(keys, i, key).keys,
					() => removed(keys, i)?.keys,
					() => addedBeside(keys, i)?.keys,
					() => reversed(keys),
					() => (next() < 0.2 ? spread(keys) : keys),
				][pick(7)]();
				keys = made ?? keys;
				expect(sequenceProblem("NumberSequence", keys)).toBeUndefined();
			}
		}
	});
});

describe("one change", () => {
	it("adds a stop in the colour the gradient has there", () => {
		const keys: ColorKeypoint[] = [
			[0, 1, 0, 0, 0],
			[1, 0, 0, 1, 0],
		];
		expect(added(keys, keyAt(keys, 0.25))).toEqual({
			keys: [keys[0], [0.25, 0.75, 0, 0.25, 0], keys[1]],
			at: 1,
		});
	});

	it("adds none past twenty, and deletes neither an end nor one of two", () => {
		const twenty = Array.from({ length: 20 }, (_, i): NumberKeypoint => [i / 19, 0, 0]);
		expect(added(twenty, [0.5, 0, 0])).toBeNull();
		expect(addedBeside(twenty, 3)).toBeNull();
		expect(removed(curve, 0)).toBeNull();
		expect(removed(curve, 3)).toBeNull();
		expect(removed(curve, 2)).toEqual({ keys: [curve[0], curve[1], curve[3]], at: 1 });
	});

	it("drags one past its neighbours, and holds the ends' times", () => {
		expect(moved(curve, 1, [0.9, 1, 0]).at).toBe(2);
		expect(moved(curve, 1, [0.9, 1, 0]).keys[1]).toBe(curve[2]);
		expect(moved(curve, 0, [0.5, 9, 1]).keys[0]).toEqual([0, 9, 1]);
		expect(moved(curve, 1, [5, 1, 0]).keys[2][0]).toBe(1);
		expect(moved(curve, 1, [-5, 1, 0]).at).toBe(1);
	});

	it("keeps the digits of what it does not name", () => {
		const { keys } = moved(curve, 1, [0.4, 0.5, 0]);
		expect([keys[0], keys[2], keys[3]]).toEqual([curve[0], curve[2], curve[3]]);
		expect(reversed(reversed(curve)).map((k) => k[1])).toEqual(curve.map((k) => k[1]));
	});

	it("does not mend a value past its limits until it is moved", () => {
		const past: NumberKeypoint = [0.5, 1.5, 0.75];
		expect(valued(past, 1.5, { min: 0, max: 1 })).toEqual(past);
		expect(valued(past, 0.9, { min: 0, max: 1 })).toEqual([0.5, 0.9, 1 - 0.9]);
		expect(mostEnvelope(0.25, { min: 0, max: 1 })).toBe(0.25);
		expect(mostEnvelope(5, {})).toBe(Number.POSITIVE_INFINITY);
	});

	it("goes flat at the point picked", () => {
		expect(flat(curve, 1)).toEqual([
			[0, 1, 0.25],
			[1, 1, 0.25],
		]);
	});
});

describe("the graph", () => {
	it("shows what the limits are, else round numbers with room above", () => {
		expect(fittedRange(curve, curveLimits("Transparency"))).toEqual([0, 1]);
		expect(
			fittedRange(
				[
					[0, 1, 0],
					[1, 7, 1],
				],
				curveLimits("Size"),
			),
		).toEqual([0, 10]);
		expect(
			fittedRange(
				[
					[0, 0, 0],
					[1, 0, 0],
				],
				curveLimits("Size"),
			),
		).toEqual([0, 1]);
		expect(
			fittedRange(
				[
					[0, 0, 0],
					[1, 0, 0],
				],
				curveLimits("Squash"),
			),
		).toEqual([-1, 1]);
		expect(
			fittedRange(
				[
					[0, -2, 0],
					[1, 2, 0],
				],
				curveLimits("Squash"),
			),
		).toEqual([-2.5, 2.5]);
		// Past the limits, and still in sight.
		expect(
			fittedRange(
				[
					[0, 2, 0],
					[1, 0, 0],
				],
				curveLimits("Transparency"),
			),
		).toEqual([0, 2]);
		for (const v of [3.4e38, 1e-40]) {
			const [lo, hi] = fittedRange(
				[
					[0, v, 0],
					[1, 0, 0],
				],
				{ min: 0 },
			);
			expect(lo).toBe(0);
			expect(hi).toBeGreaterThan(v);
			expect(Number.isFinite(hi)).toBe(true);
		}
	});

	it("presses what is picked where several share a place, and steps to the next", () => {
		const places = [
			{ x: 0, y: 0 },
			{ x: 50, y: 0 },
			{ x: 50, y: 0 },
			{ x: 100, y: 0 },
		];
		expect(nearest(places, { x: 52, y: 0 }, 10, 1)).toBe(1);
		expect(nearest(places, { x: 52, y: 0 }, 10, 0)).toBe(2);
		expect(nearest(places, { x: 70, y: 0 }, 10, 0)).toBeUndefined();
		expect(nextAtSamePlace(places, 1)).toBe(2);
		expect(nextAtSamePlace(places, 2)).toBe(1);
		expect(nextAtSamePlace(places, 0)).toBe(0);
	});

	it("shows short numbers, and small ones as they are", () => {
		expect([FINE, 0.00001234567, 0, -0.5].map(shortNumber)).toEqual([
			"0.1235",
			"0.00001235",
			"0",
			"-0.5",
		]);
		expect(numberOf("0,5")).toBe(0.5);
		expect(numberOf("")).toBeNull();
		expect(numberOf("one")).toBeNull();
	});

	it("opens over the panel under its row, and inside the window", () => {
		const view = { width: 1280, height: 800 };
		const card = { width: 336, height: 320 };
		const row = { left: 980, right: 1270, top: 300, bottom: 324 };
		expect(placeOver(row, card, view)).toEqual({ left: 934, top: 330 });
		expect(placeOver({ ...row, top: 700, bottom: 724 }, card, view).top).toBe(472);
		// A panel on the left: it reaches out from that side.
		expect(placeOver({ ...row, left: 10, right: 270 }, card, view).left).toBe(10);
		expect(placeOver(row, card, { width: 300, height: 200 })).toEqual({ left: 8, top: 8 });
	});
});

describe("the editors", () => {
	it("draw a hard edge for two stops at one time, blended in RGB", () => {
		expect(
			gradientCss([
				[0, 1, 0, 0, 0],
				[0.5, 1, 1, 0, 0],
				[0.5, 0, 0, 2, 0],
				[1, 0, 0, 0, 0],
			]),
		).toBe(
			"linear-gradient(to right, rgb(255 0 0) 0%, rgb(255 255 0) 50%, rgb(0 0 255) 50%, rgb(0 0 0) 100%)",
		);
	});

	it("hand nothing on by being opened", () => {
		const [onChange, onCommit] = [vi.fn(), vi.fn()];
		const html = renderToStaticMarkup(
			createElement(CurveEditor, { value: curve, label: "Size", onChange, onCommit }),
		);
		expect(html).toContain("Point 1 of 4");
		renderToStaticMarkup(
			createElement(GradientEditor, {
				value: [
					[0, FINE, 0, 0, 0],
					[1, 0, 0, 0, 0],
				],
				label: "Color",
				onChange,
				onCommit,
			}),
		);
		expect(onChange).not.toHaveBeenCalled();
		expect(onCommit).not.toHaveBeenCalled();
	});
});

describe("several picked", () => {
	const info = (index: number, value: NumberKeypoint[]): PlaceInstanceInfo =>
		({
			index,
			className: "ParticleEmitter",
			name: "E",
			path: ["E"],
			properties: [
				{
					name: "Size",
					type: "NumberSequence",
					value: "2 keypoints, 1 → 1",
					category: "Appearance",
					edit: { stored: "Size", kind: "curve", value },
				},
			],
		}) as PlaceInstanceInfo;
	it("are one row, mixed where they differ by a digit not shown, set on every one", () => {
		const other = curve.map((k): NumberKeypoint => [k[0], k[1] + 1e-9, k[2]]);
		const rows = (values: NumberKeypoint[][]) =>
			sharedRows(values.map((v, i) => manyFields(info(i, v), false)));
		expect(rows([curve, curve])[0].mixed).toBe(false);
		const [row] = rows([curve, other]);
		expect(row.mixed).toBe(true);
		expect(writesFor(row, curve)).toEqual([
			{ kind: "property", property: "Size", value: curve },
			{ kind: "property", property: "Size", value: curve },
		]);
	});

	it("show a change at once whatever number of keypoints it has", () => {
		expect(sameShape(curve, curve.slice(0, 2))).toBe(true);
		expect(sameShape([1, 2, 3], curve)).toBe(false);
		expect(sameShape([], curve)).toBe(false);
	});
});
