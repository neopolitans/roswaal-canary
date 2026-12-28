/** Share View (`src/app/secondView/open.ts`) is there where whoever serves the page says so, and only on the same site. */

import { afterEach, describe, expect, it, vi } from "vitest";
import { openShareView, shareAddress } from "../src/app/secondView/open.js";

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
	it("is a window of its own process, told its project after the #", () => {
		const open = vi.fn();
		vi.stubGlobal("window", { open });
		vi.stubGlobal("document", page("/cameras"));
		openShareView("/A city & more");
		expect(open).toHaveBeenCalledTimes(1);
		const [url, name, features] = open.mock.calls[0] as string[];
		expect(url).toBe("/cameras#project=%2FA%20city%20%26%20more");
		expect(name).toBe("_blank");
		expect(features.split(",")).toContain("noopener");
	});
	afterEach(() => vi.unstubAllGlobals());
});
