/** Numbers in narrow fields (`numberFit.ts`): whatever the room, what is shown is the number, or says that it is not all of it. */

import { describe, expect, it } from "vitest";
import { fitNumbers, rounded } from "../src/app/numberFit.js";

/** How wide text is in the panels' letters: a digit 0.56 of their size, a point and a minus less. */
const width = (text: string, size: number) =>
	[...text].reduce(
		(w, c) => w + size * (c === "." ? 0.24 : c === "-" ? 0.42 : c === "…" ? 0.8 : 0.56),
		0,
	);
const fit = (texts: string[], beside: number, own: number | null = null, size = 13, least = 11) =>
	fitNumbers({ texts, beside, own, width, size, least });

describe("what is shown of a number", () => {
	it("is all of it where there is room, in smaller letters where there is a little less", () => {
		expect(fit(["1", "2.5", "0"], 40, 86)).toEqual({
			own: false,
			size: 13,
			pad: 5,
			shown: ["1", "2.5", "0"],
		});
		const small = fit(["-83.12", "0", "0"], 40, 86);
		expect(small).toMatchObject({ own: false, pad: 2, shown: ["-83.12", "0", "0"] });
		expect(small.size).toBeLessThan(13);
		expect(small.size).toBeGreaterThanOrEqual(11);
	});
	it("has fewer decimals before it has a row of its own, and never fewer than two there", () => {
		expect(fit(["20.12345", "1", "1"], 40, 86)).toMatchObject({
			own: false,
			shown: ["20.123", "1", "1"],
		});
		expect(fit(["6088.254", "-20", "-83.125"], 40, 86)).toMatchObject({
			own: true,
			shown: ["6088.254", "-20", "-83.125"],
		});
	});
	it("ends in an ellipsis where nothing else does, and says no other number", () => {
		expect(fit(["-1234567890", "0"], 40).shown[0]).toMatch(/^-\d+…$/);
		expect(rounded("0.004", 2)).toBeNull();
		expect(rounded("0.0041234", 5)).toBe("0.00412");
		expect(rounded("1.996", 2)).toBe("2");
		expect(rounded("608", 0)).toBeNull();
		expect(rounded("1e-7", 2)).toBeNull();
	});
	it("fits its field, and reads as its number, at every width from the least a panel is", () => {
		const some = [
			"0",
			"6088.254",
			"-20.5",
			"-179.9999",
			"-83.1234567",
			"16777216",
			"0.0001234",
			"-0.004",
			"1e+21",
			"359.999",
			"-6088.123",
		];
		for (let field = 24; field <= 140; field += 1)
			for (const own of [null, field * 2.1])
				for (const [size, least] of [
					[13, 11],
					[16, 16],
					[20, 18],
				] as const)
					for (let i = 0; i < some.length; i++) {
						const texts = [some[i], some[(i + 3) % some.length], some[(i + 7) % some.length]];
						const made = fit(texts, field, own, size, least);
						const room = (made.own ? own! : field) - made.pad * 2;
						made.shown.forEach((shown, k) => {
							const where = `${texts[k]} as ${shown} in ${field}`;
							expect(shown === "…" || width(shown, made.size) <= room, where).toBe(true);
							if (shown.endsWith("…"))
								return expect(texts[k].startsWith(shown.slice(0, -1))).toBe(true);
							const [a, b] = [Number(texts[k]), Number(shown)];
							expect(Math.abs(a - b), where).toBeLessThanOrEqual(Math.abs(a) * 0.005);
						});
					}
	});
});
