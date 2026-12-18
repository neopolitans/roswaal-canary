import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RoswaalIcon } from "../src/app/roswaalObjectsOn.jsx";

describe("a Roswaal object's icon", () => {
	it("is Roswaal's class icon for a graphical effect, tinted as Lighting's classes are", () => {
		const html = renderToStaticMarkup(createElement(RoswaalIcon, { of: "SSREffect", size: 20 }));
		expect(html).toContain('class="icon class-icon roswaal-class-icon"');
		expect(html).toContain('data-purpose="light"');
		expect(html).toContain('width="20"');
		// The clip is its own, so two in one list do not share one.
		const two = renderToStaticMarkup(
			createElement("div", null, [
				createElement(RoswaalIcon, { of: "SSREffect", key: 1 }),
				createElement(RoswaalIcon, { of: "SSREffect", key: 2 }),
			]),
		);
		const ids = [...two.matchAll(/clipPath id="([^"]+)"/g)].map((m) => m[1]);
		expect(new Set(ids).size).toBe(2);
	});

	it("is the mark alone for a class this Roswaal does not know, or none named", () => {
		for (const of of ["PathTracingEffect", undefined]) {
			const html = renderToStaticMarkup(createElement(RoswaalIcon, { of }));
			expect(html).toContain("roswaal-object-icon");
			expect(html).not.toContain("roswaal-class-icon");
		}
	});
});
