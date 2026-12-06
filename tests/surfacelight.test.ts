/**
 * A SurfaceLight's light against Studio's screen captures of rigs in a
 * sealed box (7 Dec 2026), each capture's luminance through the display
 * curve's inverse, less the light-off capture's, over the full light's.
 *
 * Its cone: boards on a 9.8-stud arc round a face 1 stud across, facing it,
 * every degree from straight down to the side, at Angles 15, 45, 90 and 180.
 * The shaders' ease (partLights, and the light grid's fill), from the face's
 * nearest point, 1 less smoothstep over half the Angle, is Studio's within
 * 0.04 at every Angle: the cone ends at half the Angle, and its edge is the
 * ease's, not a step.
 *
 * Its spread onto faces turned from it (SURFACE_SPREAD): a board on edge
 * under the middle of an 8 by 8 face, at right angles to it, lit whole to 4
 * studs under the face and as 3.75 over the distance below that.
 */

import { describe, expect, it } from "vitest";

import { SURFACE_SPREAD } from "../src/extensions/placeEditor/core/scene.js";

/** Studio's light on the arc's boards, by Angle: [degrees off the face's normal, share]. */
const ARC: Record<number, [number, number][]> = {
	15: [
		[4, 0.937],
		[5, 0.827],
		[6, 0.659],
		[7, 0.464],
		[8, 0.261],
		[9, 0.104],
		[10, 0.009],
		[11, 0],
	],
	45: [
		[9, 0.834],
		[12, 0.665],
		[15, 0.464],
		[18, 0.267],
		[20, 0.147],
		[22, 0.06],
		[24, 0.004],
		[25, 0],
	],
	90: [
		[13, 0.881],
		[20, 0.682],
		[25, 0.518],
		[30, 0.354],
		[35, 0.196],
		[40, 0.07],
		[45, 0.006],
		[47, 0],
	],
	180: [
		[15, 0.939],
		[30, 0.763],
		[45, 0.508],
		[60, 0.251],
		[75, 0.064],
		[85, 0.005],
		[89, 0],
	],
};

/** Studio's light on the board under the 8 by 8 face, by studs under it: the share, over the Range's ease. */
const BOARD: [number, number][] = [
	[2, 0.992],
	[4, 0.977],
	[5, 0.772],
	[6, 0.629],
	[8, 0.473],
	[10, 0.373],
	[12, 0.312],
	[14, 0.262],
	[16, 0.227],
];

const smoothstep = (a: number, b: number, x: number) => {
	const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
	return t * t * (3 - 2 * t);
};

/** The shaders' cone, as partLights eases it: `angle` off the face's normal, `half` half the Angle. */
const cone = (angle: number, half: number) =>
	angle >= half ? 0 : 1 - smoothstep(0, 1, angle / half);

describe("a SurfaceLight against Studio's screen captures", () => {
	it("eases its cone from the face's nearest point to nothing at half its Angle", () => {
		let worst = 0;
		for (const [angle, points] of Object.entries(ARC)) {
			const half = ((Number(angle) / 2) * Math.PI) / 180;
			for (const [degrees, share] of points) {
				// The board's face, 9.8 studs out; the face's nearest point to it,
				// on the light's face 0.1 under its middle, 0.5 each side.
				const t = (degrees * Math.PI) / 180;
				const p = [9.8 * Math.sin(t), -9.8 * Math.cos(t)];
				const at = [Math.max(-0.5, Math.min(0.5, p[0])), -0.1];
				const off = Math.atan2(p[0] - at[0], at[1] - p[1]);
				worst = Math.max(worst, Math.abs(cone(off, half) - share));
			}
		}
		expect(worst).toBeLessThan(0.04);
	});

	it("reaches a face at right angles to it by its spread over the distance", () => {
		// The 8 by 8 face: half-sides 4 and 4.
		const spread = SURFACE_SPREAD * Math.sqrt(4 * 4);
		for (const [under, share] of BOARD) {
			// The cosine is 0 there: the spread alone, up to the whole light.
			const ours = Math.min(1, spread / under);
			expect(Math.abs(ours - share)).toBeLessThan(0.06);
		}
	});
});
