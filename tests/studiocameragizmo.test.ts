/**
 * The Gizmos group's Studio's camera switch: the frustum that marks where
 * Studio's camera was when the place was saved, drawn while it is on (as it
 * starts) and left out of the overlay while it is off.
 */

import { describe, expect, it } from "vitest";
import { ViewportController } from "../src/extensions/placeEditor/app/viewport/controller.js";
import {
	DEFAULT_GIZMOS,
	GIZMO_SWITCHES,
} from "../src/extensions/placeEditor/app/viewport/visualGizmos.js";

interface Inside {
	place: unknown;
	frustumLines(): Float32Array;
}

function withCamera(): [ViewportController, Inside] {
	const c = new ViewportController(() => undefined);
	const inside = c as unknown as Inside;
	inside.place = {
		camera: { position: [0, 5, 10], rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], fieldOfView: 70 },
	};
	return [c, inside];
}

describe("the Studio's camera gizmo", () => {
	it("is a switch of its own, on to start with", () => {
		expect(DEFAULT_GIZMOS.studioCamera).toBe(true);
		expect(GIZMO_SWITCHES.map(([key]) => key)).toContain("studioCamera");
	});

	it("draws the frustum while on and nothing while off", () => {
		const [c, inside] = withCamera();
		expect(inside.frustumLines().length).toBeGreaterThan(0);
		c.setGizmos({ ...c.gizmoSettings(), studioCamera: false });
		expect(inside.frustumLines().length).toBe(0);
		c.setGizmos({ ...c.gizmoSettings(), studioCamera: true });
		expect(inside.frustumLines().length).toBeGreaterThan(0);
	});
});
