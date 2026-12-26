/** A part or a Model picked in the place, as what a brush lays along a line: `shapes/tipFrom.ts`. */

import { describe, expect, it } from "vitest";
import { readBrushes } from "../src/core/flow/brushFile.js";
import type { Vec } from "../src/core/flow/recipe.js";
import { shapePieces } from "../src/core/flow/shape.js";
import { BrushHand } from "../src/extensions/placeEditor/app/shapes/brushHand.js";
import { Sculpture } from "../src/extensions/placeEditor/app/shapes/sculpture.js";
import {
	type ShapesHost,
	ShapesSession,
	tipPieces,
} from "../src/extensions/placeEditor/app/shapes/session.js";
import {
	nameOfReal,
	styleOfTips,
	type TipThing,
	tipFrom,
} from "../src/extensions/placeEditor/app/shapes/tipFrom.js";
import {
	instanceData,
	type PlaceScene,
	SCENE_KINDS,
} from "../src/extensions/placeEditor/core/scene.js";

const X: Vec = [1, 0, 0];
const Y: Vec = [0, 1, 0];
const Z: Vec = [0, 0, 1];
const block = (p: Vec, s: Vec, c = "#804020") => ({
	p,
	s,
	c,
	x: X,
	y: Y,
	z: Z,
	g: 0 as const,
	row: 0,
});
const POST: TipThing = {
	name: "Post",
	pieces: [block([100, 5, 0], [1, 10, 1]), block([100, 11, 0], [2, 2, 3], "#ffffff")],
	axes: [X, Y, Z],
};

describe("a tip", () => {
	it("is its parts from the middle of their box, wherever it stood", () => {
		const tip = tipFrom(POST);
		if (typeof tip === "string") throw new Error(tip);
		expect(tip.size).toEqual([2, 12, 3]);
		expect(tip.parts.map(({ p }) => p)).toEqual([
			[0, -1, 0],
			[0, 5, 0],
		]);
		expect(tip.parts[1].c).toBe("#ffffff");
	});

	it("is the same however it was turned, by its pivot's axes", () => {
		const turned: TipThing = {
			...POST,
			axes: [Z, X, Y],
			pieces: [{ ...block([0, 0, 0], [2, 4, 6]), x: Z, y: X, z: Y }],
		};
		const tip = tipFrom(turned);
		expect(tip).toMatchObject({ size: [2, 4, 6], parts: [{ p: [0, 0, 0], r: [X, Y, Z] }] });
	});

	it("says why it cannot be one", () => {
		expect(tipFrom({ ...POST, pieces: [] })).toBe("Post has no parts that are seen");
		const many = Array.from({ length: 65 }, () => POST.pieces[0]);
		expect(tipFrom({ ...POST, pieces: many })).toBe("Post has 65 parts. 64 is the most");
		expect(styleOfTips(Array.from({ length: 9 }, () => POST))).toBe(
			"8 is the most a brush can lay in turn",
		);
	});

	it("is laid whole along a line, its foot on it", () => {
		const s = styleOfTips([POST]);
		if (typeof s === "string") throw new Error(s);
		const pieces = shapePieces({
			type: "path",
			pts: [{ p: [0, 0, 0] }, { p: [30, 0, 0] }],
			face: Y,
			s,
		});
		expect(pieces.length % 2).toBe(0);
		expect(pieces.length).toBeGreaterThanOrEqual(16);
		for (const { p, s: size } of pieces) expect(p[1] - size[1] / 2).toBeGreaterThan(-0.2);
	});
});

const empty = () =>
	Object.fromEntries(
		SCENE_KINDS.map((kind) => [kind, { data: new Float32Array(0), count: 0 }]),
	) as PlaceScene["kinds"];
const row = (id: number, x: number, colour: number) => [
	...[2, 0, 0, 0, 4, 0, 0, 0, 1],
	...[x, 0, 0, colour, id, 0],
];
const SCENE = {
	kinds: {
		...empty(),
		block: { data: instanceData([...row(3, 0, 0xff332211), ...row(4, 9, 0xff000000)]), count: 2 },
		mesh: { data: instanceData(row(5, 5, 0xff0000ff)), count: 1 },
	},
	translucent: empty(),
} as PlaceScene;

describe("what the place has", () => {
	it("is read with its colours, and what is no plain form as its box", () => {
		expect(tipPieces(SCENE, new Set([3, 5]))).toMatchObject([
			{ p: [0, 0, 0], s: [2, 4, 1], c: "#112233", g: 0 },
			{ p: [5, 0, 0], c: "#ff0000", box: true },
		]);
	});

	it("becomes a brush of a person's own, by its name, in hand to draw with", () => {
		const host = {
			scene: () => SCENE,
			redraw: () => undefined,
			stamp: () => "a",
			outline: () => undefined,
		} as unknown as ShapesHost;
		const hand = new BrushHand(null);
		const session = new ShapesSession(new Sculpture(), host, hand);
		const pieces = tipPieces(SCENE, new Set([3, 5]));
		session.useAsTip([{ name: "Lantern", pieces, axes: [X, Y, Z] }]);
		expect(hand.brush.name).toBe("Lantern");
		expect(hand.isMine(hand.brush.id)).toBe(true);
		expect(hand.style?.tips?.list[0].parts).toHaveLength(2);
		expect(session.getState()).toMatchObject({
			tool: "draw",
			said: "Lantern is in hand, and kept under Mine. Its parts are made plain.",
		});
		// With the parts themselves, those go with what is drawn, and to the host as it is made.
		session.useAsTip([{ name: "Lamp", pieces, axes: [X, Y, Z] }], "QUJD");
		expect(session.getState().said).toMatch(/drawn as its box until you press Done/);
		const real = hand.style?.tips?.real as string;
		expect(real).toBe(nameOfReal("QUJD"));
		expect(nameOfReal("QUJE")).not.toBe(real);
		expect(readBrushes(hand.text).set?.brushes[0]).toMatchObject({
			model: "QUJD",
			s: { tips: { real } },
		});
		session.useAsTip([{ name: "Script", pieces: [], axes: [X, Y, Z] }]);
		expect(session.getState().said).toBe("Script has no parts that are seen.");
		expect(hand.brush.name).toBe("Lamp");
		session.end();
	});
});
