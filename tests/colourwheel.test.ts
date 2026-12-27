/**
 * The colour picker's wheels: a thumb is where its colour is on each of them,
 * a press outside one is taken at its edge, and a pen pressed lightly is fine.
 */

import { describe, expect, it } from "vitest";
import {
	dragRate,
	hsvAt,
	partAt,
	pointOf,
	ringMark,
	type WheelPart,
} from "../src/app/ColourWheel.jsx";
import { hsvToFloat } from "../src/app/colourMath.js";
import {
	colourOfRow,
	coloursUsed,
	Recoloured,
} from "../src/extensions/placeEditor/app/viewport/colourRows.js";
import {
	instanceData,
	type PlaceScene,
	SCENE_KINDS,
} from "../src/extensions/placeEditor/core/scene.js";

const near = (a: readonly number[], b: readonly number[], by = 1e-6) =>
	a.every((n, i) => Math.abs(n - b[i]) < by);

describe("every wheel", () => {
	it("has each colour's thumb where that colour is picked", () => {
		for (const h of [0, 37, 120, 251, 359])
			for (const s of [0.05, 0.5, 1])
				for (const v of [0.1, 0.6, 1]) {
					const hsv = { h, s, v };
					for (const part of ["disc", "triangle", "square"] as WheelPart[]) {
						const back = hsvAt(part, pointOf(part, hsv), hsv);
						expect(near(hsvToFloat(back), hsvToFloat(hsv), 0.001), `${part} ${h} ${s} ${v}`).toBe(
							true,
						);
					}
					expect(hsvAt("hue", pointOf("hue", hsv), { ...hsv, h: 0 }).h).toBeCloseTo(h, 6);
				}
	});

	it("takes a press outside it at its edge", () => {
		const was = { h: 200, s: 0.4, v: 0.7 };
		expect(hsvAt("disc", [2, 0.5], was)).toEqual({ h: 90, s: 1, v: 0.7 });
		expect(hsvAt("square", [-3, 9], was)).toEqual({ h: 200, s: 0, v: 0 });
		for (const p of [
			[0.5, -1],
			[2, 2],
			[-1, 2],
			[0.5, 3],
		] as const) {
			const { h, s, v } = hsvAt("triangle", p, was);
			expect(h).toBe(200);
			expect(s >= 0 && s <= 1 && v >= 0 && v <= 1).toBe(true);
		}
	});

	it("keeps the hue in the middle, and black's hue and saturation", () => {
		const was = { h: 200, s: 0.4, v: 0.7 };
		expect(hsvAt("disc", [0.5, 0.5], was).h).toBe(200);
		expect(hsvAt("triangle", pointOf("triangle", { h: 200, s: 0, v: 0 }), was)).toMatchObject({
			h: 200,
			s: 0.4,
		});
	});

	it("has its triangle's corner of full colour at the ring's mark, whatever the hue", () => {
		const from = ([x, y]: readonly [number, number]) => [x - 0.5, y - 0.5] as const;
		for (let h = 0; h < 360; h += 15) {
			const [mx, my] = from(pointOf("hue", { h, s: 1, v: 1 }));
			const [cx, cy] = from(pointOf("triangle", { h, s: 1, v: 1 }));
			expect(mx * cy - my * cx, `${h}`).toBeCloseTo(0, 9);
			expect(mx * cx + my * cy, `${h}`).toBeGreaterThan(0);
			// White and black are at the other two, white first by the clock.
			for (const [v, by] of [
				[1, 120],
				[0, 240],
			]) {
				const [x, y] = from(pointOf("triangle", { h, s: 0, v }));
				const [tx, ty] = from(pointOf("triangle", { h: h + by, s: 1, v: 1 }));
				expect(x).toBeCloseTo(tx, 9);
				expect(y).toBeCloseTo(ty, 9);
			}
		}
	});

	it("turns the triangle with the ring, and the colour picked keeps its place in it", () => {
		let hsv = { h: 10, s: 0.35, v: 0.8 };
		const corners = (h: number) =>
			[
				[1, 1],
				[0, 1],
				[0, 0],
			].map(([s, v]) => pointOf("triangle", { h, s, v }));
		const away = (h: number) => {
			const [x, y] = pointOf("triangle", { ...hsv, h });
			return corners(h).map(([a, b]) => Math.hypot(x - a, y - b));
		};
		const first = away(hsv.h);
		for (const h of [75, 190, 300, 359]) {
			hsv = hsvAt("hue", pointOf("hue", { h, s: 1, v: 1 }), hsv);
			expect(hsv.h).toBeCloseTo(h, 6);
			expect([hsv.s, hsv.v]).toEqual([0.35, 0.8]);
			away(hsv.h).forEach((d, i) => {
				expect(d).toBeCloseTo(first[i], 9);
			});
		}
	});

	it("has the ring's mark round the triangle's where they meet, and as large as it elsewhere", () => {
		expect(ringMark({ h: 80, s: 1, v: 1 })).toBeCloseTo(1.45, 2);
		expect(ringMark({ h: 80, s: 0.5, v: 0.6 })).toBe(1);
	});

	it("tells the ring from the triangle in it", () => {
		expect(partAt("ring", pointOf("hue", { h: 80, s: 1, v: 1 }))).toBe("hue");
		expect(partAt("ring", [0.5, 0.5])).toBe("triangle");
		expect(partAt("disc", [0.5, 0.01])).toBe("disc");
	});
});

describe("how fast a thumb goes", () => {
	const by = (pointerType: string, pressure = 0.5, shiftKey = false) => ({
		pointerType,
		pressure,
		shiftKey,
	});

	it("is slower the lighter a pen is pressed, and with it when it is pressed", () => {
		const light = dragRate(by("pen", 0.05), "light");
		expect(light).toBeCloseTo(0.15, 6);
		expect(dragRate(by("pen", 0.2), "light")).toBeGreaterThan(light);
		expect(dragRate(by("pen", 0.6), "light")).toBe(1);
		// No pressure to tell: as one pressed as usual.
		expect(dragRate(by("pen", 0), "light")).toBe(1);
		expect(dragRate(by("pen", 0.9), "fine")).toBe(0.35);
		expect(dragRate(by("pen", 0.05), "direct")).toBe(1);
	});

	it("is with a finger, whatever it presses, and slower for Shift with a mouse", () => {
		expect(dragRate(by("touch", 0.05), "light")).toBe(1);
		expect(dragRate(by("mouse"), "light")).toBe(1);
		expect(dragRate(by("mouse", 0.5, true), "light")).toBe(0.25);
	});
});

describe("a colour shown on the scene's rows", () => {
	const row = (id: number, rgb: number[], alpha = 255) => [
		...[1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
		(rgb[0] | (rgb[1] << 8) | (rgb[2] << 16) | (alpha << 24)) >>> 0,
		id,
		0,
	];
	const list = (...rows: number[][]) => ({ data: instanceData(rows.flat()), count: rows.length });
	const none = () =>
		Object.fromEntries(SCENE_KINDS.map((kind) => [kind, list()])) as PlaceScene["kinds"];
	const scene = {
		kinds: { ...none(), block: list(row(1, [9, 9, 9]), row(2, [1, 2, 255]), row(2, [1, 2, 255])) },
		translucent: { ...none(), ball: list(row(3, [5, 5, 5], 128), row(4, [1, 1, 1], 99)) },
	} as unknown as PlaceScene;

	it("paints the rows asked for and no others, and leaves the scene given as it was", () => {
		const now = new Recoloured(scene, [2, 3]);
		expect(now.count).toBe(3);
		expect(now.touched).toEqual({ block: [1, 3], translucent: { ball: [0, 1] } });
		now.paint([200, 100, 250.9]);
		expect(colourOfRow(now.scene, 2)).toEqual([200, 100, 250]);
		expect(colourOfRow(now.scene, 3)).toEqual([200, 100, 250]);
		expect(colourOfRow(now.scene, 1)).toEqual([9, 9, 9]);
		expect(colourOfRow(now.scene, 4)).toEqual([1, 1, 1]);
		expect(colourOfRow(scene, 2)).toEqual([1, 2, 255]);
		expect(now.scene.kinds.wedge).toBe(scene.kinds.wedge);
	});

	it("keeps each row's own clearness, unless one is picked with the colour", () => {
		const now = new Recoloured(scene, [3]);
		const alpha = () => new Uint32Array(now.scene.translucent.ball.data.buffer)[12] >>> 24;
		now.paint([1, 1, 1]);
		expect(alpha()).toBe(128);
		now.paint([1, 1, 1], 0.75);
		expect(alpha()).toBe(64);
	});

	it("leaves an instance of several colours alone, and knows one not drawn", () => {
		const union = {
			...scene,
			kinds: { ...none(), block: list(row(7, [1, 1, 1]), row(7, [2, 2, 2])) },
		} as PlaceScene;
		expect(new Recoloured(union, [7]).count).toBe(0);
		expect(colourOfRow(scene, 99)).toBeUndefined();
	});

	it("counts the place's colours, the most used first", () => {
		expect(coloursUsed(scene, 2)[0]).toEqual([1, 2, 255]);
		expect(coloursUsed(scene, 2)).toHaveLength(2);
	});
});
