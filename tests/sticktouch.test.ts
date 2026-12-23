import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) =>
	readFileSync(new URL(path, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const view = read("../src/extensions/placeEditor/app/Viewport.tsx");
const css = read("../src/app/theme.css");

describe("a thumb held hard on a touch stick", () => {
	it("keeps Safari's selection, loupe, zoom and callout off it, through the touch's own default", () => {
		const fade = view.slice(view.indexOf("function useFade"), view.indexOf("const STICK_REACH"));
		expect(fade).toContain('addEventListener("touchstart", hold, { passive: false })');
		expect(fade).toContain('addEventListener("touchmove", hold, { passive: false })');
		expect(fade).toContain('addEventListener("contextmenu", hold)');
		expect(fade).toContain('removeEventListener("touchstart", hold)');
	});

	it("is on the sticks and on the up and down pair", () => {
		expect(view.match(/useFade</g)?.length).toBeGreaterThanOrEqual(3);
		const stick = css.slice(css.indexOf("\t.vp-stick {"), css.indexOf("\t.vp-stick-knob {"));
		const rise = css.slice(
			css.indexOf("\t.vp-rise-button {"),
			css.indexOf("\t.vp-rise-button:active {"),
		);
		for (const rule of [stick, rise]) {
			expect(rule).toContain("touch-action: none");
			expect(rule).toContain("-webkit-touch-callout: none");
		}
	});
});
