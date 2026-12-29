import { describe, expect, it } from "vitest";
import { sealed } from "../src/core/shareWire.js";
import { HandHearer, HandTeller, MOST } from "../src/extensions/placeEditor/app/second/handTold.js";
import type { LineUnderWay } from "../src/extensions/placeEditor/app/second/sketchTold.js";

const drawn = (joints: number, more: Partial<LineUnderWay> = {}): LineUnderWay => ({
	runs: [Float32Array.from({ length: joints * 4 }, (_, i) => Math.sin(i))],
	line: { kind: "ink", colour: "#ff0000", strong: 1 },
	...{ paper: null, air: true, strong: 1 },
	...more,
});
const bytes = (value: unknown) => sealed(value).reduce((n, { length }) => n + length, 0);

describe("a line under way, told as it grows", () => {
	it("is the same there, and costs what came at its end", () => {
		let now = 0;
		const tells = new HandTeller(() => now);
		const hears = new HandHearer();
		let cost = 0;
		let whole = 0;
		for (let i = 1; i <= 300; i++) {
			now += 33;
			const hand = drawn(i * 20);
			const told = structuredClone(tells.next(hand));
			cost += bytes(told);
			whole += bytes({ hand });
			expect(hears.next(told)).toEqual(hand);
		}
		expect(cost).toBeLessThan(whole / 10);
		expect(hears.next(tells.next(null))).toBeNull();
	});

	it("is the same where it is smoothed behind the hand, in a new run, or another line", () => {
		const tells = new HandTeller(() => 0);
		const hears = new HandHearer();
		const one = drawn(100);
		const bent = { ...one, runs: [one.runs[0].map((v, i) => (i > 300 ? v + 1 : v))] };
		const two = { ...one, runs: [...bent.runs, new Float32Array([1, 2, 3, 4])] };
		const less = { ...one, runs: [one.runs[0].slice(0, 200)] };
		for (const hand of [one, bent, two, less, { ...less, strong: 0.5 }, one])
			expect(hears.next(structuredClone(tells.next(hand)))).toEqual(hand);
	});

	it("is told anew within a second to one who missed a part, and to one who comes now", () => {
		let now = 0;
		const tells = new HandTeller(() => now);
		const hears = new HandHearer();
		hears.next(tells.next(drawn(100)));
		tells.next(drawn(110));
		expect(hears.next(tells.next(drawn(120)))).toBeUndefined();
		const late = new HandHearer();
		expect(late.next(tells.again(drawn(120)))).toEqual(drawn(120));
		expect(late.next(tells.next(drawn(130)))).toEqual(drawn(130));
		now += 1000;
		expect(hears.next(tells.next(drawn(140)))).toEqual(drawn(140));
	});

	it("is not written on by the hand that draws on", () => {
		const tells = new HandTeller(() => 0);
		const hears = new HandHearer();
		const run = drawn(100).runs[0];
		hears.next(structuredClone(tells.next({ ...drawn(1), runs: [run] })));
		run[5] = 7;
		expect(hears.next(structuredClone(tells.next({ ...drawn(1), runs: [run] })))?.runs[0][5]).toBe(
			7,
		);
	});

	it("takes no more numbers than one long line has, over all its runs together", () => {
		const hears = new HandHearer();
		const some = Math.ceil(MOST.numbers / 4);
		const runs = (n: number) => Array.from({ length: n }, () => new Float32Array(some));
		expect(hears.next({ n: 1, hand: { ...drawn(1), runs: runs(5) } })).toBeUndefined();
		expect(hears.next({ n: 1, hand: { ...drawn(1), runs: runs(4) } })).not.toBeUndefined();
		const more = { on: 1, kept: [some, some, some, some, 0], runs: [0, 0, 0, 0, 9] };
		const grown = { ...more, runs: more.runs.map((n) => new Float32Array(n)) };
		expect(hears.next({ n: 2, grown })).toBeUndefined();
	});

	it("takes nothing that is not one, and none that grows without end", () => {
		const hears = new HandHearer();
		const start = { n: 1, hand: drawn(50) };
		for (const bad of [
			...[null, 7, {}, { n: "1", hand: null }, { n: 2, grown: {} }],
			{ n: 2, grown: { on: 1, kept: [1], runs: [[1]] } },
			{ n: 2, grown: { on: 1, kept: [1, 2], runs: [new Float32Array(1)] } },
		]) {
			hears.next(start);
			expect(hears.next(bad)).toBeUndefined();
		}
		expect(hears.next({ n: 1, hand: { runs: "x" } })).toBeUndefined();
		const none = new HandHearer();
		const more = (n: number, size: number) => ({
			n: n + 1,
			grown: { on: n, kept: [1e9], runs: [new Float32Array(size)] },
		});
		expect(none.next(more(0, 1))).toBeUndefined();
		hears.next(start);
		expect(hears.next(more(1, 100))?.runs[0]).toHaveLength(300);
		expect(hears.next(more(2, MOST.numbers))).toBeUndefined();
	});
});
