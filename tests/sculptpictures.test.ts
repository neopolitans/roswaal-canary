/** What a sculpture was made with, as a picture on its row in DataModel: `sketches/sculptPictures.ts`. */

import { readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTransport } from "../src/app/api.js";
import { contrast, type Rgb, rgbOfHexText, rgbToHsv } from "../src/app/colourMath.js";
import { type FlowShape, PATH_STYLE, type PathShape } from "../src/core/flow/recipe.js";
import { moveShape } from "../src/core/flow/transform.js";
import {
	askSculpt,
	drawnOf,
	HIGH,
	madeOut,
	type SculptMade,
	STANDS_OUT,
	sculptPicture,
	WIDE,
} from "../src/extensions/placeEditor/app/sketches/sculptPictures.js";
import { someFall, somePath, someRings, someSwell, someWave, tidy } from "./flowshapes.js";

const THEMES = readdirSync("themes").map((file) => {
	const { name, colors } = JSON.parse(readFileSync(`themes/${file}`, "utf8"));
	return [name as string, rgbOfHexText(colors.panel) as Rgb] as const;
});
const line = (c1: string, c2 = c1, more: Partial<PathShape["s"]> = {}): FlowShape =>
	tidy({
		type: "path",
		pts: [{ p: [0, 0, 0] }, { p: [4, 2, 0] }, { p: [9, 0, 0] }],
		face: [0, 0, 1],
		s: { ...PATH_STYLE, ...more, c1, c2 },
	} as FlowShape);
/** The dots there are, 0 to 255 each. */
const dots = (picture: Uint8ClampedArray): Rgb[] =>
	Array.from({ length: picture.length / 4 }, (_, i) => i * 4).flatMap((i) =>
		picture[i + 3] > 0 ? [[0, 1, 2].map((k) => picture[i + k]) as Rgb] : [],
	);

describe("a picture of what a sculpture was made with", () => {
	it.each([
		["a line", somePath(3)],
		["rings", someRings(9)],
		["a swell", someSwell(2)],
		["a wave", someWave(2)],
		["a fall", someFall(2)],
	] as [string, FlowShape][])("shows something of %s, and not to its edges", (_, f) => {
		const picture = sculptPicture(tidy(f));
		expect(picture).toHaveLength(WIDE * HIGH * 4);
		expect(dots(picture).length).toBeGreaterThan(60);
		for (let x = 0; x < WIDE; x++) expect(picture[x * 4 + 3]).toBe(0);
	});

	it("begins right after the name, however narrow it is", () => {
		const picture = sculptPicture(tidy(someRings(9)));
		const begins = Array.from({ length: HIGH }, (_, y) => picture[(y * WIDE + 1) * 4 + 3]);
		expect(Math.max(...begins)).toBeGreaterThan(0);
	});

	it("is the brush's: the same wherever the line goes, however long, and whatever holds it", () => {
		const own = tidy(somePath(3)) as PathShape;
		const other = { ...own, pts: own.pts.slice(0, 3).map(({ p }) => ({ p })) } as FlowShape;
		expect(sculptPicture(moveShape(other, [400, 8, -90]))).toEqual(sculptPicture(own));
		expect(sculptPicture({ ...own, s: { ...own.s, c1: "#00ff88", c2: "#00ff88" } })).not.toEqual(
			sculptPicture(own),
		);
	});
});

describe("on its row", () => {
	const COLOURS = ["#ffffff", "#f3e9c8", "#0b1526", "#1d2f55", "#4a4d52", "#e0b050", "#c23a2a"];

	it.each(THEMES)("can be made out in %s, whatever its colour", (_, ground) => {
		// A dot is one of 256 steps each way.
		for (const colour of COLOURS)
			for (const dot of dots(madeOut(sculptPicture(line(colour)), ground)))
				expect(contrast(dot, ground), colour).toBeGreaterThan(STANDS_OUT - 0.08);
	});

	it.each(THEMES)("keeps in %s what stands out by itself, and each colour its hue", (_, ground) => {
		for (const colour of COLOURS) {
			const picture = sculptPicture(line(colour));
			const [was, now] = [dots(picture), dots(madeOut(picture, ground))];
			was.forEach((dot, i) => {
				const by = Math.max(...dot.map((v, k) => Math.abs(v - now[i][k])));
				if (contrast(dot, ground) > STANDS_OUT * 2.2) expect(by, colour).toBeLessThan(8);
				const [a, b] = [dot, now[i]].map((one) => rgbToHsv(one));
				if (Math.min(a.s, b.s) < 0.15 || Math.min(a.v, b.v) < 0.1) return;
				const turn = Math.abs(((a.h - b.h + 540) % 360) - 180);
				expect(turn, colour).toBeLessThan(12);
			});
		}
	});

	it("has its lights and its shades in their order still", () => {
		for (const [, ground] of THEMES) {
			const ramp = new Uint8ClampedArray(
				Array.from({ length: 64 }, (_, i) => [i * 2, i * 3, i * 4, 255]).flat(),
			);
			const light = dots(madeOut(ramp, ground)).map((dot) => contrast(dot, [0, 0, 0]));
			for (let i = 1; i < light.length; i++)
				expect(light[i]).toBeGreaterThanOrEqual(light[i - 1] - 0.05);
		}
	});

	it("leaves what is clear as it is", () => {
		expect([...madeOut(new Uint8ClampedArray([9, 9, 9, 0]), [0, 0, 0])]).toEqual([9, 9, 9, 0]);
	});
});

describe("asked for by the rows in sight", () => {
	const asked: number[][] = [];
	let shapes: (row: number) => FlowShape | null = () => null;
	beforeEach(() => {
		vi.useFakeTimers();
		asked.length = 0;
		useTransport({
			request: async (_, init) => {
				const { indexes } = JSON.parse(init.body as string) as { indexes: number[] };
				asked.push(indexes);
				const answer = {
					shapes: indexes.map((index) => {
						const shape = shapes(index);
						return shape ? { index, shape } : { index, problem: "A newer Roswaal's" };
					}),
				};
				return { ok: true, status: 200, statusText: "", payload: async () => answer } as never;
			},
			events: () => ({ addEventListener: () => undefined, close: () => undefined }),
		});
	});
	afterEach(() => vi.useRealTimers());
	const never = () => false;

	it("reads those a few at a time, draws one for all of a brush, and keeps it", async () => {
		shapes = (row) => ({ ...line(row % 2 ? "#aa3322" : "#2255aa"), brush: `Brush ${row % 2}` });
		const heard = new Map<number, SculptMade | null>();
		for (let row = 0; row < 30; row++) askSculpt("a", row, (made) => heard.set(row, made), never);
		expect(asked).toEqual([]);
		await vi.runAllTimersAsync();
		expect(heard.size).toBe(30);
		expect(Math.max(...asked.map((one) => one.length))).toBeLessThanOrEqual(12);
		expect(asked.flat()).toHaveLength(30);
		expect(new Set([...heard.values()].map((made) => made?.key)).size).toBe(2);
		expect(heard.get(1)?.brush).toBe("Brush 1");
		expect(drawnOf(heard.get(0)?.key ?? "")).toHaveLength(WIDE * HIGH * 4);
		// There at once, and read no more, for a row that comes into sight again.
		const again = vi.fn();
		askSculpt("a", 7, again, never);
		expect(again).toHaveBeenCalledWith(heard.get(7));
		expect(asked.flat()).toHaveLength(30);
	});

	it("waits for as long as a hand is at work, and does without those that went out of sight", async () => {
		shapes = () => line("#33aa44");
		let busy = true;
		const [stays, goes] = [vi.fn(), vi.fn()];
		askSculpt("b", 1, stays, () => busy);
		const stop = askSculpt("b", 2, goes, () => busy);
		await vi.advanceTimersByTimeAsync(5000);
		expect(asked).toEqual([]);
		stop();
		busy = false;
		await vi.runAllTimersAsync();
		expect(asked).toEqual([[1]]);
		expect(stays).toHaveBeenCalledOnce();
		expect(goes).not.toHaveBeenCalled();
	});

	it("says that there is none for one that cannot be read, and reads the place's next version anew", async () => {
		shapes = () => null;
		const heard = vi.fn();
		askSculpt("c", 4, heard, never);
		await vi.runAllTimersAsync();
		expect(heard).toHaveBeenLastCalledWith(null);
		shapes = () => ({ ...line("#33aa44"), brush: "Rope" });
		askSculpt("d", 4, heard, never);
		await vi.runAllTimersAsync();
		expect(heard).toHaveBeenLastCalledWith(expect.objectContaining({ brush: "Rope" }));
		expect(asked).toEqual([[4], [4]]);
	});
});
