/**
 * How often the front page's live view is drawn: about sixty a second, or an even thirty on a battery and where sixty is not held.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const script = readFileSync("scripts/lib/frontPage/choose.script", "utf8").replace(/\r/g, "");
const part = script.slice(
	script.indexOf("const THIRTY="),
	script.indexOf("/**\n * The live view, measured"),
);

type Page = {
	rate: () => number;
	/** A round of 24 pictures, `late` of them late, each `gap` ms after the one before in the mean. */
	uneven: (late: number, now: number, gap?: number) => boolean;
	battery: (b: { charging: boolean } | null) => void;
	watch: (on: boolean) => void;
	fine: (f?: number) => number;
};
/** The page's own lines, with what they share with the rest of its script given here. */
function page(query = ""): Page {
	return new Function(
		"ARG",
		`let rate,uneven,battery=null,watch=null,fine=1,mirrors=true;const RATE=15.5,perf={list:[]};${part}
		return{rate:()=>rate(),uneven:(l,n,gap=l>11?30:l>3?23:17)=>{perf.list=Array(24).fill(gap);return uneven(l,n)},battery:b=>{battery=b},watch:w=>{watch=w?()=>{}:null},fine:f=>fine=f??fine}`,
	)(new URLSearchParams(query)) as Page;
}
const SIXTY = 15.5;
const THIRTY = 29;

describe("how often the front page is drawn", () => {
	it("is sixty while it holds, with a hitch forgiven", () => {
		const p = page();
		expect(p.rate()).toBe(SIXTY);
		expect([p.uneven(0, 400), p.uneven(5, 800), p.uneven(0, 1200), p.uneven(5, 1600)]).toEqual([
			false,
			false,
			false,
			false,
		]);
		expect(p.rate()).toBe(SIXTY);
	});

	it("is thirty on a battery, and sixty again once it charges", () => {
		const p = page();
		p.battery({ charging: false });
		expect(p.rate()).toBe(THIRTY);
		p.battery({ charging: true });
		expect(p.rate()).toBe(SIXTY);
	});

	it("is thirty where sixty is missed in half the pictures, or a little twice running", () => {
		const half = page();
		expect(half.uneven(12, 400)).toBe(true);
		expect(half.rate()).toBe(THIRTY);
		const little = page();
		expect(little.uneven(4, 400)).toBe(false);
		expect(little.uneven(4, 800)).toBe(true);
		expect(little.rate()).toBe(THIRTY);
	});

	it("gives a just miss a coarser picture first, and keeps sixty where that is enough", () => {
		const p = page();
		p.uneven(9, 400, 20);
		expect(p.uneven(9, 800, 20)).toBe(true);
		expect([p.rate(), p.fine()]).toEqual([SIXTY, 0.8]);
		// Held: it is not made finer again, which would only miss again.
		expect(p.uneven(0, 1200)).toBe(true);
		expect(p.fine()).toBe(0.8);
		// Not enough after all: an even thirty, at full detail.
		p.uneven(9, 1600, 20);
		p.uneven(9, 2000, 20);
		expect([p.rate(), p.fine()]).toEqual([THIRTY, 1]);
	});

	it("tries sixty once more after half a minute held well, and only once", () => {
		const p = page();
		p.uneven(12, 1000);
		p.uneven(0, 20_000);
		expect(p.rate()).toBe(THIRTY);
		p.uneven(0, 31_001);
		expect(p.rate()).toBe(SIXTY);
		p.uneven(12, 32_000);
		p.uneven(0, 90_000);
		expect(p.rate()).toBe(THIRTY);
	});

	it("leaves a coarser picture to answer what thirty cannot hold", () => {
		const p = page();
		p.uneven(12, 400);
		expect(p.uneven(12, 1200)).toBe(false);
		p.fine(0.8);
		p.uneven(0, 60_000);
		expect(p.rate()).toBe(THIRTY);
	});

	it("is measured at sixty, and goes to thirty after", () => {
		const p = page();
		p.battery({ charging: false });
		p.watch(true);
		expect(p.rate()).toBe(SIXTY);
		expect(p.uneven(20, 400)).toBe(true);
		p.watch(false);
		p.battery(null);
		expect(p.rate()).toBe(THIRTY);
	});

	it("is held by ?hz", () => {
		const p = page("hz=60");
		p.battery({ charging: false });
		expect(p.uneven(24, 400)).toBe(false);
		expect(p.rate()).toBe(SIXTY);
		expect(page("hz=30").rate()).toBe(THIRTY);
	});
});
