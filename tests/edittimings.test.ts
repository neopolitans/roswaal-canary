/**
 * A Stats recording's events name each change to the place and how long it
 * took, so an edit's speed can be measured on a device (editTimings.ts).
 */
import { describe, expect, it } from "vitest";

import {
	notePlaceRequest,
	onPlaceRequest,
	placeRequestLabel,
	placeRequestsHeard,
} from "../src/app/editTimings.js";

describe("the timing of changes to the place", () => {
	it("names each change, and the 3D view's update after it", () => {
		const label = (method: string, url: string, body?: unknown, answer?: unknown) =>
			placeRequestLabel(method, url, body ?? null, answer ?? null);
		expect(label("POST", "/api/place/property", { property: "Transparency" })).toBe(
			"edit Transparency",
		);
		expect(label("POST", "/api/place/instance", { kind: "transform", items: [1, 2, 3] })).toBe(
			"drag 3 item(s)",
		);
		expect(label("POST", "/api/place/instance", { kind: "frames", sets: [1, 2] })).toBe(
			"drag put back (2 frames)",
		);
		expect(label("POST", "/api/place/instance", { kind: "delete" })).toBe("delete");
		expect(label("POST", "/api/place/save", {})).toBe("save");
		expect(label("GET", "/api/place/scene?stamp=a&since=b", null, { patch: true })).toBe(
			"3D update (changed)",
		);
		expect(label("GET", "/api/place/scene?stamp=a", null, { kinds: {} })).toBe("3D update (whole)");
	});

	it("says when a change's answer carried the 3D view's update", () => {
		const label = (url: string, body: unknown, answer: unknown) =>
			placeRequestLabel("POST", url, body, answer);
		const patch = { carried: { scene: { patch: true } } };
		expect(label("/api/place/property?scene=a", { property: "Transparency" }, patch)).toBe(
			"edit Transparency with 3D update (changed)",
		);
		expect(
			label("/api/place/instance?scene=a", { kind: "add" }, { carried: { scene: { kinds: {} } } }),
		).toBe("add with 3D update (whole)");
		// Asked, and nothing carried: the change alone, and the view asks after it.
		expect(label("/api/place/instance?scene=a", { kind: "transform", items: [1] }, {})).toBe(
			"drag 1 item(s)",
		);
	});

	it("leaves reads and other routes alone", () => {
		expect(placeRequestLabel("GET", "/api/place/instance?stamp=a&index=3", null, {})).toBeNull();
		expect(placeRequestLabel("GET", "/api/place", null, {})).toBeNull();
		expect(placeRequestLabel("POST", "/api/script/draft", {}, {})).toBeNull();
	});

	it("is said only while someone listens, with its time and whether it was refused", () => {
		expect(placeRequestsHeard()).toBe(false);
		const heard: string[] = [];
		const stop = onPlaceRequest((event) => heard.push(event));
		expect(placeRequestsHeard()).toBe(true);
		notePlaceRequest("edit Transparency", 12.4, false);
		notePlaceRequest("delete", 130.6, true);
		stop();
		notePlaceRequest("save", 300, false);
		expect(heard).toEqual(["edit Transparency 12 ms", "delete 131 ms (refused)"]);
		expect(placeRequestsHeard()).toBe(false);
	});
});
