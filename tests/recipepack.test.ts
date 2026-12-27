/**
 * A recipe as a Model keeps it: packed (`core/flow/recipePack.ts`), and with
 * no more in it than its pieces show (`recipeFit.ts`).
 */

import { describe, expect, it } from "vitest";
import { PieceWriter } from "../src/core/flow/pieces.js";
import {
	FALL_STYLE,
	type FlowShape,
	FOAM_STYLE,
	PATH_STYLE,
	type PathShape,
	RINGS_STYLE,
	RIPPLES_STYLE,
	readRecipe,
	SEA_STYLE,
	SWELL_STYLE,
	WAVE_STYLE,
} from "../src/core/flow/recipe.js";
import { fitted, samePieces } from "../src/core/flow/recipeFit.js";
import { isPacked, packRecipe, unpackRecipe } from "../src/core/flow/recipePack.js";
import { writeShape } from "../src/core/flow/shape.js";
import { recipeOf } from "../src/core/rbx/flowMark.js";
import { flowModel, RECIPE_MOST, readFlow } from "../src/core/rbx/instanceFlow.js";
import {
	posed,
	random,
	someBreaker,
	someFall,
	someFoam,
	someLoop,
	somePath,
	someRings,
	someSea,
	someSwell,
	someWake,
	someWave,
	tapered,
	tidy,
	varied,
} from "./flowshapes.js";

const packed = (held: object): string => {
	const text = packRecipe(held);
	if (text === null) throw new Error("not packed");
	return text;
};
const textOf = (f: FlowShape): string =>
	new TextDecoder().decode(recipeOf(flowModel(f, "Shape 1")));
const piecesOf = (f: FlowShape) => {
	const out = new PieceWriter();
	writeShape(f, out);
	return out;
};

/** Of every kind, with all there may be in one. */
const SHAPES: FlowShape[] = [
	...Array.from({ length: 12 }, (_, i) => [
		posed(varied(somePath(i), i), i),
		posed(varied(someRings(i), i), i),
		tapered(someLoop(i), i),
		someWave(i),
		someFall(i),
		someSwell(i),
		someBreaker(i, { detail: i / 12, sets: i % 3 || undefined }),
		someFoam(i),
		someSea(i),
	]).flat(),
	someWake(),
	{
		type: "blocks",
		o: [100.5, -3, 7],
		blocks: [
			{ p: [0, 3, 0], s: [1, 2, 3], c: "#336699", a: 20 },
			{ p: [0, 5, 0], s: [2, 1, 1], c: "#ffffff" },
		],
	} as FlowShape,
	{
		...somePath(3),
		brush: "Lantern — やぐら",
		id: "a-1",
		piv: [1, 2, 3],
		seed: 77,
		parted: { of: 6, long: 12.5, strands: [[0, 1.25, 0, 3, 90, 1, -1.5, 0.25, 0, 0]] },
		on: {
			shape: "b-2",
			at: somePath(3).pts.map((_, i) => ({
				address: {
					on: "rings" as const,
					v: i + 0.123456,
					of: 4,
					h: 0.5,
					u: 0.654321,
					side: 1 as const,
				},
				off: {
					o: [0, 0.0123, 1],
					r: [
						[0, 0, -1],
						[0, 1, 0],
						[1, 0, 0],
					],
				},
			})),
		},
		s: {
			...PATH_STYLE,
			also: [{ ...PATH_STYLE, shape: "bead", shift: [0, -1] }],
			tips: {
				list: [
					{
						name: "Post",
						size: [1, 4, 1],
						parts: [
							{
								g: 2,
								p: [0, 1, 0],
								r: [
									[0, 1, 0],
									[-1, 0, 0],
									[0, 0, 1],
								],
								s: [4, 1, 1],
								c: "#804020",
								down: true,
							},
						],
						often: 3,
					},
				],
				order: "chance",
				gap: -0.25,
				up: "-x",
				real: "parts-0123456789abcdef",
			},
		},
	} as unknown as PathShape,
].map((f) => tidy(f));

describe("a packed recipe", () => {
	it("is read as it was, whatever kind it is of, and is a third of its JSON", () => {
		let [was, now] = [0, 0];
		for (const f of SHAPES) {
			const text = packed({ v: 1, ...f });
			expect(text).toMatch(/^r2:[\w-]+$/);
			expect(unpackRecipe(text)).toEqual(JSON.parse(JSON.stringify({ v: 1, ...f })));
			expect(readRecipe(text).shape).toEqual(f);
			expect(packed(unpackRecipe(text) as object)).toBe(text);
			was += JSON.stringify({ v: 1, ...f }).length;
			now += text.length;
		}
		expect(now / was).toBeLessThan(0.4);
	});

	it("knows every setting: none is left to be written out", () => {
		for (const f of SHAPES) {
			// What it does not know is JSON at the end, whose quotes and braces are then in the bits.
			const more = packed({ v: 1, ...f, later: 1 });
			expect(more.length).toBeGreaterThan(packed({ v: 1, ...f }).length + 12);
		}
		const styles = {
			path: PATH_STYLE,
			rings: RINGS_STYLE,
			wave: WAVE_STYLE,
			fall: FALL_STYLE,
			ripples: RIPPLES_STYLE,
			swell: SWELL_STYLE,
			foam: FOAM_STYLE,
			sea: SEA_STYLE,
		};
		// As one starts: its settings are a bit each, and r2 has a few more of them than r1. Another start would have those before it read otherwise.
		const ways = { path: { face: [0, 0, 1] }, fall: { way: [0, 0, 1] } } as Record<string, object>;
		for (const [type, s] of Object.entries(styles))
			expect(packed({ v: 1, type, s, ...ways[type] }).length, type).toBeLessThan(18);
	});

	it("keeps what it does not know where it was", () => {
		const f = SHAPES[0] as PathShape;
		const later = {
			v: 1,
			...f,
			glow: { of: ["a", 2], deep: null },
			face: "up",
			pts: f.pts.map((q, i) => (i === 1 ? { ...q, wet: 0.5, w: "wide" } : q)),
			s: { ...f.s, piece: 1.23456789, shape: "lace", knots: [1, 2, 3] },
		};
		expect(unpackRecipe(packed(later))).toEqual(JSON.parse(JSON.stringify(later)));
		expect(packRecipe({ s: {} })).toBeNull();
	});

	it("has room for a kind there is no table for: its points are as short as any", () => {
		const paint = {
			v: 1,
			type: "paint",
			pts: Array.from({ length: 30 }, (_, i) => ({
				p: [i / 4, 0.5, Math.round(Math.sin(i / 4) * 1000) / 1000],
				n: [0, 1, 0],
				press: 0.5,
				tries: 4,
			})),
			seed: 12,
			with: { brush: "Foam", size: 2.2 },
		};
		const text = packed(paint);
		expect(unpackRecipe(text)).toEqual(paint);
		expect(text.length).toBeLessThan(JSON.stringify(paint).length / 5);
		expect(readRecipe(text).problem).toMatch(/not one Roswaal knows/);
	});

	it("is no recipe where it is damaged, and never throws or takes long", () => {
		const r = random(5);
		const texts = SHAPES.map((f) => packed({ v: 1, ...f }));
		const from = performance.now();
		let read = 0;
		for (let n = 0; n < 3000; n++) {
			const text = texts[n % texts.length];
			const at = 3 + Math.floor(r() * (text.length - 3));
			const letter = "ABCxyz019-_+/= é"[Math.floor(r() * 16)];
			const now =
				n % 3 === 0
					? text.slice(0, at)
					: n % 3 === 1
						? text.slice(0, at) + letter + text.slice(at + 1)
						: `r${1 + (n % 2)}:${Array.from({ length: 60 }, () => "ABCDEFgh01_-"[Math.floor(r() * 12)]).join("")}`;
			const got = unpackRecipe(now);
			if (got && now !== text) read++;
			readRecipe(now);
		}
		// Two bytes of sum: one in some tens of thousands is not seen by them, and is some shape or other.
		expect(read).toBeLessThan(40);
		for (const text of ["", "r1:", "r1:A", "r2:AAAA", "r3:AAAA", "r1:////"])
			expect(unpackRecipe(text)).toBeNull();
		expect(performance.now() - from).toBeLessThan(5000);
	});

	it("is not misled by names that mean something to JavaScript", () => {
		const text = packed({
			v: 1,
			...SHAPES[0],
			...JSON.parse('{"__proto__":{"bad":1},"constructor":1}'),
		});
		const got = unpackRecipe(text) as Record<string, unknown>;
		expect(got.bad).toBeUndefined();
		expect(Object.getPrototypeOf(got)).toBe(Object.prototype);
	});
});

describe("a shape with no more than its pieces show", () => {
	it("makes the same pieces to a hundredth of a stud, and is not worn down by being made again", () => {
		for (const f of SHAPES) {
			const now = fitted(f);
			expect(
				samePieces(
					piecesOf({ ...f, o: undefined, r: undefined }),
					piecesOf({ ...now, o: undefined, r: undefined }),
				),
			).toBe(true);
			expect(readRecipe(now).shape).toEqual(now);
			// What one more making leaves out, the next leaves as it is.
			const again = fitted(now);
			expect(fitted(again)).toEqual(again);
		}
	});

	it("has the points of a straight line a pen drew left out, and none set by hand", () => {
		const line = (pen: boolean): PathShape =>
			tidy({
				type: "path",
				pts: Array.from({ length: 40 }, (_, i) => ({
					p: [i, 1, 0],
					...(pen ? { pen: [0.5, 0, 0] } : {}),
				})),
				face: [0, 1, 0],
				s: PATH_STYLE,
			} as PathShape);
		expect(fitted(line(true)).pts.length).toBeLessThan(20);
		expect(fitted(line(false)).pts).toHaveLength(40);
	});
});

describe("what a Model keeps", () => {
	it("is packed, and is read from the JSON of the first ones as well", () => {
		for (const f of SHAPES.filter((one) => !("s" in one && "tips" in one.s && one.s.tips))) {
			const model = flowModel(f, "Shape 1");
			expect(isPacked(new TextDecoder().decode(recipeOf(model)))).toBe(true);
			const made = readFlow(model);
			expect(made).toMatchObject({ same: true, remakes: true, changes: [] });
		}
	});

	it("is short: some hundred letters, and some thousand for the longest a hand draws", () => {
		expect(textOf(tidy(somePath(4))).length).toBeLessThan(260);
		const pts = Array.from({ length: 256 }, (_, i) => {
			const a = i / 9;
			const p = [i * 0.8, 2 * Math.sin(a), 3 * Math.cos(a / 2)];
			return {
				p,
				n: [0, Math.cos(a), Math.sin(a)],
				w: 1 + 0.4 * Math.sin(i / 5),
				pen: [0.5 + 0.4 * Math.sin(i / 5), 0.2, 0.3],
			};
		});
		const long = tidy({
			type: "path",
			pts,
			face: [0, 1, 0],
			s: PATH_STYLE,
		} as unknown as PathShape);
		const now = textOf(long).length;
		expect(now).toBeLessThan(4500);
		expect(now).toBeLessThan(JSON.stringify(long).length / 5);
	});

	it("is refused where it is too much for everybody to be sent, never cut", () => {
		const r = random(1);
		const n = (by: number) => Math.round(r() * by * 1000) / 1000;
		const turned = (a: number) => {
			const [c, d] = [Math.cos(a), Math.sin(a)].map((v) => Math.round(v * 1e7) / 1e7);
			return [
				[c, 0, -d],
				[0, 1, 0],
				[d, 0, c],
			];
		};
		const layer = () => ({
			...PATH_STYLE,
			piece: 50,
			tips: {
				list: Array.from({ length: 8 }, (_, k) => ({
					name: `Tip ${k}`,
					size: [40, 40, 40],
					parts: Array.from({ length: 64 }, () => ({
						p: [n(30), n(30), n(30)],
						r: turned(r() * 6),
						s: [0.5 + n(5), 0.5 + n(5), 0.5 + n(5)],
						c: `#${Math.floor(r() * 0xffffff)
							.toString(16)
							.padStart(6, "0")}`,
					})),
				})),
				gap: 50,
			},
		});
		const f = {
			type: "path",
			pts: [{ p: [0, 0, 0] }, { p: [60, 0, 0] }],
			s: { ...layer(), also: [layer(), layer(), layer(), layer()] },
		} as unknown as FlowShape;
		expect(packed(tidy(f)).length).toBeGreaterThan(RECIPE_MOST);
		expect(() => flowModel(f, "Shape 1")).toThrow(/too much in Path to keep/);
	});

	it("is the newer Roswaal's still, once it has been made again here", () => {
		const f = tidy(somePath(4));
		const model = flowModel(f, "Path 1", true, undefined, { glow: 2, s: { knots: [1, 2] } });
		const made = readFlow(model);
		if (!made || "problem" in made) throw new Error("not read");
		expect(made.unknown).toEqual({ glow: 2, s: { knots: [1, 2] } });
		const again = flowModel(made.shape, "Path 1", true, undefined, made.unknown);
		const held = unpackRecipe(new TextDecoder().decode(recipeOf(again)));
		expect(held).toMatchObject({ glow: 2, s: { knots: [1, 2] } });
	});
});
