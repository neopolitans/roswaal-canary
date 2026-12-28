/** The screen for a fatal error: "Oh dear..." in a hand, what stopped, and nothing that is not so. */

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ErrorBoundary } from "../src/app/ErrorBoundary.js";
import { OH_DEAR, OH_DEAR_BOX } from "../src/app/ohDear.js";

const screen = (error: Error, whole = true) => {
	const it = new ErrorBoundary({ what: "The editor", whole, children: null });
	it.state = { error, componentStack: null, behind: null };
	return renderToStaticMarkup(it.render());
};

describe("A fatal error", () => {
	it("says Oh dear, then what stopped, to somebody who listens too", () => {
		const said = screen(new Error("no such part"));
		expect(said.indexOf("crash-hand")).toBeLessThan(said.indexOf("The editor stopped"));
		expect(said).toContain('aria-hidden="true"');
		expect(said).toContain("no such part");
	});
	it("promises no disk and no daemon, which the website has not", () => {
		expect(screen(new Error("x"))).not.toMatch(/daemon|on disk/);
	});
	it("says no Oh dear where the page is only older than the site", () => {
		const old = screen(new TypeError("Failed to fetch dynamically imported module: /a.js"));
		expect(old).toContain("Roswaal was updated");
		expect(old).not.toContain("crash-hand");
	});
	it("covers the page only where all of the page broke, not for one setting", () => {
		expect(screen(new Error("x"))).toContain("crash-over");
		const small = screen(new Error("x"), false);
		expect(small).not.toMatch(/crash-over|crash-hand|alertdialog/);
		expect(small).toContain("The rest goes on");
	});
	it("has every stroke of it within its box", () => {
		const [, , w, h] = OH_DEAR_BOX.split(" ").map(Number);
		expect(OH_DEAR).toHaveLength(9);
		for (const [d, wide] of OH_DEAR) {
			expect(wide).toBeGreaterThan(0);
			const [x, y] = /^M(\d+) (\d+)/.exec(d)?.slice(1).map(Number) ?? [];
			expect(x).toBeLessThanOrEqual(w);
			expect(y).toBeLessThanOrEqual(h);
		}
	});
});
