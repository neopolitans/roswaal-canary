/** The cameras' colours (`src/app/secondView/cameraColours.ts`): told apart by every eye, from the axes too, with figures that read on them. */

import { describe, expect, it } from "vitest";
import { ciede2000, labAs, SIGHTS, type Sight } from "../src/app/colourSight.js";
import { CAMERA_COLOURS, CAMERA_INK, cameraColour } from "../src/app/secondView/cameraColours.js";
import { STANDARD_GIZMOS } from "../src/extensions/placeEditor/gizmoColours.js";

const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
const apart = (a: readonly number[], b: readonly number[], sight: Sight) =>
	ciede2000(labAs(a, sight), labAs(b, sight));
const light = (c: readonly number[]) => {
	const [r, g, b] = c.map((v) =>
		v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4,
	);
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

describe("the cameras' colours", () => {
	it.each(["normal", ...SIGHTS.map(([sight]) => sight)] as Sight[])(
		"are apart from each other, seen with %s",
		(sight) => {
			for (const [i, a] of CAMERA_COLOURS.entries())
				for (const b of CAMERA_COLOURS.slice(0, i))
					expect(apart(rgb(a), rgb(b), sight), `${a} ${b}`).toBeGreaterThan(20);
		},
	);

	it("are none of the axes' or the selection's, and dark figures read on them", () => {
		const { x, y, z, selection } = STANDARD_GIZMOS;
		for (const colour of CAMERA_COLOURS) {
			for (const own of [x, y, z, selection]) {
				const there = own.map((v) => v * 255);
				expect(apart(rgb(colour), there, "normal"), colour).toBeGreaterThan(18);
			}
			expect((light(rgb(colour)) + 0.05) / (light(rgb(CAMERA_INK)) + 0.05)).toBeGreaterThan(4.5);
		}
	});

	it("begin again after the last, whose number is still its own", () => {
		expect([1, 6, 7].map(cameraColour)).toEqual(["#b388ff", "#e8f6cb", "#b388ff"]);
	});
});
