/** Share View (`src/app/secondView/open.ts`) is there where whoever serves the page says so, and only on the same site. */

import { describe, expect, it } from "vitest";
import { shareAddress } from "../src/app/secondView/open.js";

const page = (content: string | null) =>
	({
		querySelector: () => (content === null ? null : { getAttribute: () => content }),
	}) as unknown as Document;

describe("Where Share View leads", () => {
	it("is what the page says, and nothing where it says nothing", () => {
		expect(shareAddress(page("/cameras"))).toBe("/cameras");
		expect(shareAddress(page(null))).toBeNull();
		expect(shareAddress(page(""))).toBeNull();
	});
	it("is never another site", () => {
		for (const other of ["https://example.com/", "//example.com", "/\\example.com", "javascript:x"])
			expect(shareAddress(page(other)), other).toBeNull();
	});
});
