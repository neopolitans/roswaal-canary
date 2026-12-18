import { describe, expect, it } from "vitest";
import { installPageZoomGuard } from "../src/app/pageZoom.js";

const pinch = (target: EventTarget, type: string) => {
	const event = new Event(type, { cancelable: true });
	target.dispatchEvent(event);
	return event.defaultPrevented;
};

describe("page zoom guard", () => {
	it("refuses Safari's pinch outside the docs", () => {
		const page = new EventTarget();
		installPageZoomGuard(page, () => false);
		expect(pinch(page, "gesturestart")).toBe(true);
		expect(pinch(page, "gesturechange")).toBe(true);
	});

	it("leaves the docs window zoomable", () => {
		const page = new EventTarget();
		installPageZoomGuard(page, () => true);
		expect(pinch(page, "gesturestart")).toBe(false);
		expect(pinch(page, "gesturechange")).toBe(false);
	});

	it("leaves touches alone", () => {
		const page = new EventTarget();
		installPageZoomGuard(page, () => false);
		expect(pinch(page, "touchmove")).toBe(false);
	});
});
