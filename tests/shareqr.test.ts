import { describe, expect, it } from "vitest";
import { hashString } from "../src/core/compiler/hash.js";
import { LONGEST, qr, qrPath } from "../src/app/share/qr.js";

describe("Share View's code", () => {
	const text = "https://192.168.100.100:4481/view#abcdefghijklmnopqrstuv";
	it("has room for the longest address at home", () => {
		expect(text.length).toBeLessThan(LONGEST);
		expect(() => qr("x".repeat(LONGEST + 1))).toThrow(/too long/);
	});
	it("is as it was when a reader of such codes last read it", () => {
		const drawn = qr(text)
			.map((row) => row.map((dark) => (dark ? "#" : ".")).join(""))
			.join("\n");
		// Its three corners, each with a ring of its own.
		expect(drawn.split("\n")[0]).toMatch(/^#######\..*\.#######$/);
		expect(hashString(drawn)).toBe("aeca35d75135f153");
		expect(qrPath(text)).toMatch(/^M4 4h1v1h-1z/);
	});
});
