/** Roswaal's own brushes, and the small pictures of them. */

import { describe, expect, it } from "vitest";
import { type Brush, type Stroke, styleOf } from "../src/core/flow/brush.js";
import { ON_THE_GROUND } from "../src/core/flow/brushes/tags.js";
import { OWN_BRUSHES } from "../src/core/flow/brushes.js";
import { readBrushes, writeBrushes } from "../src/core/flow/brushFile.js";
import { brushPicture } from "../src/core/flow/brushPicture.js";
import { drawPieces } from "../src/core/flow/picture.js";
import { PieceWriter } from "../src/core/flow/pieces.js";
import type { PathShape, Vec } from "../src/core/flow/recipe.js";
import { shapePieces, writeShape } from "../src/core/flow/shape.js";
import { tidy } from "./flowshapes.js";

const all = OWN_BRUSHES.flatMap((set) => set.brushes);
const stroke: Stroke = {
	points: Array.from({ length: 120 }, (_, i) => {
		const t = i / 119;
		return {
			p: [t * 22, 0, Math.sin(t * 7) * 2] as Vec,
			press: 0.2 + 0.5 * Math.sin(t * Math.PI),
			tilt: 0.1,
			ms: t * 1500,
		};
	}),
	reach: 30,
	face: [0, 1, 0],
};
const drawn = (i: number) => tidy(styleOf(all[i], stroke) as PathShape);

describe("the brushes there are to start with", () => {
	it("each have a name and an id of their own", () => {
		expect(all.length).toBeGreaterThanOrEqual(120);
		for (const key of ["id", "name"] as const)
			expect(new Set(all.map((b) => b[key])).size).toBe(all.length);
	});
	it.each(all.map((b, i) => [b.name, i] as const))(
		"%s draws, in no more parts than it should",
		(_, i) => {
			const pieces = shapePieces(drawn(i));
			expect(pieces.length).toBeGreaterThan(8);
			expect(pieces.length).toBeLessThan(330);
		},
	);
	it("each have words they are found by, and are in no more sets than can be looked through", () => {
		for (const b of all) expect(b.tags?.length, b.name).toBeGreaterThan(2);
		expect(OWN_BRUSHES.length).toBeLessThanOrEqual(16);
	});
	it("lie on the floor where they are of the ground, and not where they hang or are worn", () => {
		const ids = new Set(all.filter((b) => b.ground).map((b) => b.id));
		expect(ids).toEqual(ON_THE_GROUND);
		for (const id of ["cobbles", "stairs", "petals"]) expect(ids).toContain(id);
		for (const id of ["bunting", "silk", "clouds"]) expect(ids).not.toContain(id);
	});
	it("keep the ids they are saved by where their names were changed", () => {
		const name = (id: string) => all.find((b) => b.id === id)?.name;
		expect(name("waterfall")).toBe("Running Water");
		expect(name("ripples")).toBe("Ripple Lines");
	});
	it("are the same from a file, and nothing in them was put right", () => {
		for (const set of OWN_BRUSHES) {
			const read = readBrushes(writeBrushes(set));
			if (read.problem !== undefined) throw new Error(read.problem);
			expect(read.notes).toEqual([]);
			// As a recipe has them: what is as it would be anyway is left out.
			read.set.brushes.forEach((b, i) => {
				const own = set.brushes[i];
				expect(b).toEqual({ ...own, s: b.s });
				const [x, y] = [b as Brush, own].map((one) => tidy(styleOf(one, stroke) as PathShape));
				expect(x).toEqual(y);
			});
		}
	});
});

describe("a picture of pieces", () => {
	const out = new PieceWriter();
	const picture = (i: number, w = 150, h = 56) => brushPicture(all[i], w, h);
	it("is clear round what it shows, and that is seen whole", () => {
		all.forEach((_, i) => {
			const [w, h] = [150, 56];
			const dots = picture(i);
			let shown = 0;
			let edge = 0;
			for (let y = 0; y < h; y++)
				for (let x = 0; x < w; x++) {
					const a = dots[(y * w + x) * 4 + 3];
					if (a) shown++;
					if (a && (x === 0 || y === 0 || x === w - 1 || y === h - 1)) edge++;
				}
			expect(shown).toBeGreaterThan(100);
			expect(edge).toBe(0);
		});
	});
	it("has each piece's nearest face in front: a block looked at straight on is all its colour", () => {
		out.clear();
		writeShape(
			tidy({
				type: "blocks",
				blocks: [
					{ p: [0, 0, 0], s: [4, 4, 4], c: "#ff0000" },
					{ p: [0, 0, 5], s: [2, 2, 1], c: "#0000ff" },
				],
			}),
			out,
		);
		const dots = drawPieces(out, 40, 40, { to: [0, 0, 1], margin: 0, shadow: false });
		const at = (x: number, y: number) => [...dots.subarray((y * 40 + x) * 4, (y * 40 + x) * 4 + 4)];
		const [r, , b, a] = at(20, 20);
		expect(b).toBeGreaterThan(r + 60);
		expect(a).toBe(255);
		expect(at(2, 2)[0]).toBeGreaterThan(at(2, 2)[2] + 60);
	});
	it("is the same every time, and nothing for nothing", () => {
		expect(picture(3)).toEqual(picture(3));
		expect(drawPieces(new PieceWriter(), 4, 4).every((v) => v === 0)).toBe(true);
	});
});
