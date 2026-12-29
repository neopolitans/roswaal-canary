/** Brushes: that a stroke comes out the same each time, as the brush has it, and that a file of them is read and kept whole. */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
	type Brush,
	type PenPoint,
	restyled,
	type Stroke,
	sizedStyle,
	styleOf,
} from "../src/core/flow/brush.js";
import {
	BRUSH_VERSION,
	NEW_BRUSH,
	plainText,
	readBrushes,
	writeBrushes,
} from "../src/core/flow/brushFile.js";
import { brushPicture } from "../src/core/flow/brushPicture.js";
import {
	HANG_STYLE,
	PATH_STYLE,
	type PathShape,
	readRecipe,
	writeRecipe,
} from "../src/core/flow/recipe.js";
import { shapePieces } from "../src/core/flow/shape.js";
import {
	WATER_CURVES,
	WATER_KINDS,
	WATER_STYLES,
	type WaterBrush,
	waterFields,
} from "../src/core/flow/waterBrush.js";
import { random, tidy } from "./flowshapes.js";

/** A line 30 studs long, a sample every `gap`; `own` what the pen said at each, `t` along it. */
const drawn = (own: (t: number) => Partial<PenPoint> = () => ({}), gap = 0.1): Stroke => ({
	points: Array.from({ length: Math.round(30 / gap) + 1 }, (_, i) => {
		const t = (i * gap) / 30;
		return { p: [i * gap, Math.sin(t * 6) * 2, 0], ms: t * 1000, ...own(t) };
	}),
	reach: 30,
});
const brush = (own: Partial<Brush> = {}, s: Partial<Brush["s"]> = {}): Brush => ({
	...NEW_BRUSH,
	...own,
	s: { ...PATH_STYLE, ...s },
});
const line = (b: Brush, stroke: Stroke, live = false) => styleOf(b, stroke, { live }) as PathShape;
const wobble = (f: PathShape) => {
	let sum = 0;
	for (let i = 1; i < f.pts.length - 1; i++)
		sum += Math.abs(f.pts[i - 1].p[1] - 2 * f.pts[i].p[1] + f.pts[i + 1].p[1]);
	return sum;
};

describe("a stroke drawn with a brush", () => {
	it("is the same each time, and a recipe as it stands", () => {
		const r = random(4);
		const stroke = drawn((t) => ({ press: 0.4 + 0.3 * Math.sin(t * 9), tilt: r() * 0.3 }));
		const b = brush({}, { strays: { size: 0.2, turn: 10 } });
		expect(line(b, stroke)).toEqual(line(b, stroke));
		const f = tidy(line(b, stroke));
		expect(readRecipe(writeRecipe(f)).shape).toEqual(f);
	});
	it("begins and ends where the hand did, however steadied", () => {
		for (const live of [0, 0.5, 1]) {
			const stroke = drawn();
			const { pts } = line(brush({ steady: { live, end: 1 } }), stroke);
			const last = stroke.points[stroke.points.length - 1].p;
			for (let k = 0; k < 3; k++) {
				expect(pts[0].p[k]).toBeCloseTo(stroke.points[0].p[k], 6);
				expect(pts[pts.length - 1].p[k]).toBeCloseTo(last[k], 6);
			}
		}
	});
	it("is steadied as it is drawn, and more once it is", () => {
		const r = random(9);
		const shaky = drawn();
		const stroke = {
			...shaky,
			points: shaky.points.map((q) => ({
				...q,
				p: [q.p[0], (r() - 0.5) * 1.5, 0] as [number, number, number],
			})),
		};
		const by = (live: number, end: number, now: boolean) =>
			wobble(line(brush({ steady: { live, end } }), stroke, now));
		expect(by(0.6, 0, true)).toBeLessThan(by(0, 0, true) / 2);
		expect(by(0.4, 0.8, false)).toBeLessThan(by(0.4, 0.8, true) / 1.5);
	});
	it("stays on a flat surface as it is steadied, whatever way that faces", () => {
		const r = random(2);
		const n: [number, number, number] = [0.6, 0.8, 0];
		const points = Array.from({ length: 200 }, (_, i): PenPoint => {
			const a = i * 0.1 + r() * 0.3;
			const b = r() * 0.6;
			return { p: [-0.8 * b, 0.6 * b, a], n };
		});
		for (const { p } of line(brush({ steady: { live: 1, end: 1 } }), { points, reach: 30 }).pts)
			expect(p[0] * 0.6 + p[1] * 0.8).toBeCloseTo(0, 6);
	});
	it("does not depend on how often the pen was asked where it is", () => {
		const press = (t: number) => ({ press: 0.2 + 0.6 * t });
		const [a, b] = [drawn(press, 0.05), drawn(press, 0.25)].map((q) => line(NEW_BRUSH, q));
		expect(a.pts).toHaveLength(b.pts.length);
		a.pts.forEach((q, i) => {
			for (let k = 0; k < 3; k++) expect(q.p[k]).toBeCloseTo(b.pts[i].p[k], 1);
			expect(q.w ?? 1).toBeCloseTo(b.pts[i].w ?? 1, 1);
		});
	});
	it("takes what the pen said by the brush's own answers", () => {
		const pen = {
			press: { width: { from: 0.5, to: 1.5 }, hue: { from: 1, to: 0 } },
			tilt: { tip: { from: 0, to: 40 } },
			speed: { piece: { from: 1, to: 2 } },
		};
		const { pts } = line(
			brush({ pen }),
			drawn((t) => ({ press: t, tilt: 0.5 })),
		);
		const middle = pts[pts.length >> 1];
		expect(middle.w ?? 1).toBeCloseTo(1, 1);
		expect(middle.hue).toBeCloseTo(0.5, 1);
		expect(middle.lean).toBeCloseTo(20, 0);
		expect(middle.piece).toBeGreaterThan(1.2);
		expect(pts[pts.length - 2].w).toBeGreaterThan(1.3);
	});
	it("bends an answer by its curve", () => {
		const curve = [
			{ t: 0, v: 0 },
			{ t: 0.5, v: 1 },
			{ t: 1, v: 1 },
		];
		const pen = { press: { width: { from: 0, to: 2, curve } } };
		const { pts } = line(
			brush({ pen }),
			drawn(() => ({ press: 0.25 })),
		);
		expect(pts[3].w ?? 1).toBeCloseTo(1, 2);
	});
	it("is its own width where the pen says nothing: a mouse, or one that always says a half", () => {
		for (const own of [() => ({}), () => ({ press: 0.5 }), () => ({ press: 0 })])
			for (const q of line(NEW_BRUSH, drawn(own)).pts) expect(q.w).toBeUndefined();
	});
	it("ends as softly however the pen left it, where the pen does not count in a taper", () => {
		const taper = { start: { long: 0.2, shape: 0.5 } };
		const fast = drawn((t) => ({ press: Math.min(0.5, (1 - t) * 3) }));
		const { pts } = line(brush({ penEnds: false }, { taper }), fast);
		const inner = pts[Math.floor((pts.length - 1) * 0.8)].w;
		expect(pts[pts.length - 1].w).toBeCloseTo(inner ?? 1, 1);
		const counted = line(brush({ penEnds: true }, { taper }), fast).pts;
		expect(counted[counted.length - 1].w).toBeLessThan(0.5);
	});
	it("is closed where it ends on its start, and nothing where it hardly moved", () => {
		const round = Array.from({ length: 90 }, (_, i): PenPoint => {
			const a = (i / 89) * 2 * Math.PI;
			return { p: [Math.sin(a) * 6, Math.cos(a) * 6, 0] };
		});
		const f = line(NEW_BRUSH, { points: round, reach: 30, closed: true });
		expect(f.closed).toBe(true);
		expect(shapePieces(f).length).toBeGreaterThan(20);
		expect(styleOf(NEW_BRUSH, { points: round.slice(0, 1), reach: 30 })).toBeNull();
		expect(styleOf(NEW_BRUSH, { points: [round[0], round[0]], reach: 30 })).toBeNull();
	});
	it("is laid by what is given it, steadied first", () => {
		const f = styleOf(NEW_BRUSH, drawn(), {
			lay: (points) => points.map((q) => ({ ...q, p: [q.p[0], q.p[1], 7] })),
		});
		for (const q of f?.pts ?? []) expect(q.p[2]).toBe(7);
	});
});

describe("a finished line", () => {
	it("given another brush is as if drawn with it, but for how it was steadied", () => {
		const stroke = drawn((t) => ({ press: 0.2 + t * 0.6, tilt: t }));
		const other = brush({ pen: { press: { thick: { from: 0.5, to: 3 } } } }, { shape: "round" });
		const f = tidy(line(NEW_BRUSH, stroke));
		expect(tidy(restyled(f, other))).toEqual(tidy(line(other, stroke)));
	});
	it("keeps what a hand gave a point", () => {
		const f = line(
			NEW_BRUSH,
			drawn((t) => ({ press: t })),
		);
		const { pen: _, ...mine } = { ...f.pts[2], w: 3 };
		f.pts[2] = mine;
		expect(restyled(f, brush({ pen: {} })).pts[2].w).toBe(3);
	});
	it("costs little more to keep what the pen said with", () => {
		const f = tidy(
			line(
				NEW_BRUSH,
				drawn((t) => ({ press: t, tilt: t })),
			),
		);
		const without = { ...f, pts: f.pts.map(({ pen: _, ...q }) => q) };
		const each = (writeRecipe(f).length - writeRecipe(without).length) / f.pts.length;
		expect(each).toBeLessThan(24);
	});
	it("made wider is as it was, only larger", () => {
		const s = brush({}, { w0: 1, w1: 2, w2: 1 }).s;
		const wide = sizedStyle(s, 2, 1);
		expect([wide.w0, wide.w1, wide.piece, wide.thick]).toEqual([2, 4, s.piece * 2, s.thick]);
	});
});

const file = (brushes: unknown, more: object = {}) =>
	JSON.stringify({ roswaal: "brushes", version: 1, brushes, ...more });

describe("brushes that make water", () => {
	const wave: WaterBrush = {
		id: "breaker",
		name: "Breaker",
		kind: "wave",
		s: {
			...WATER_STYLES.wave,
			high: 14,
			claws: 22,
			breaks: "left",
			transparency: 0.2,
			curves: {
				lean: [
					{ t: 0, v: 0.2 },
					{ t: 1, v: 0.9, e: 0.1 },
				],
			},
			foam: "#ffffff",
		},
		pen: {},
		penEnds: false,
		steady: { live: 0.2, end: 0.6 },
	};
	const each = WATER_KINDS.map(
		(kind) =>
			({
				id: kind,
				name: kind,
				kind,
				s: { ...WATER_STYLES[kind], thick: 0.7, c1: "#102030" },
				pen: {},
				penEnds: false,
				steady: { live: 0.3, end: 0.4 },
			}) as WaterBrush,
	);
	const read = (text: string) => {
		const got = readBrushes(text);
		if (got.problem !== undefined) throw new Error(got.problem);
		return got;
	};

	it("are the same read and written again, beside those that draw lines", () => {
		const brushes = [NEW_BRUSH, wave, ...each];
		const text = writeBrushes({ brushes });
		const { set, notes } = read(text);
		expect(notes).toEqual([]);
		expect(set.brushes).toEqual(brushes);
		expect(writeBrushes(set)).toBe(text);
	});
	it.each(WATER_KINDS)("have a place in the file for all a style of %s can have", (kind) => {
		const styles = readFileSync(new URL("../src/core/flow/recipe.ts", import.meta.url), "utf8");
		const fieldsOf = (name: string) =>
			[
				...(
					new RegExp(`interface ${name}[^{]*\\{([\\s\\S]*?)\\n\\}`).exec(styles)?.[1] ?? ""
				).matchAll(/^\t(\w+)\??:/gm),
			].map((m) => m[1]);
		const style = `${kind[0].toUpperCase()}${kind.slice(1)}Style`;
		const there = new Set([
			...waterFields(kind).map(([, key]) => key),
			...["c1", "c2", "colours", "foam", "curves"],
		]);
		const all = [...fieldsOf(style), ...fieldsOf("WaterLook")];
		expect(all.length).toBeGreaterThan(12);
		expect(all.filter((key) => !there.has(key))).toEqual([]);
		const curves = fieldsOf(`${style.slice(0, -5)}Curves`);
		expect(WATER_CURVES[kind].map(([, key]) => key).sort()).toEqual(curves.sort());
	});
	it("need no more than a name and what they make", () => {
		const { set } = read(file([{ name: "Rings", makes: "ripples" }]));
		expect(set.brushes[0]).toMatchObject({ id: "rings", kind: "ripples", s: WATER_STYLES.ripples });
	});
	it("are put right field by field, saying so, and keep what is not known", () => {
		const one = {
			name: "Odd",
			makes: "fall",
			fall: { width: "wide", drop: 1e9, glitter: 3 },
			colours: { foam: "white", along: ["#112233", "#445566"] },
			sound: "roar",
		};
		const { set, notes } = read(file([one]));
		const brush = set.brushes[0] as WaterBrush & { kind: "fall" };
		expect(brush.s.width).toBe(WATER_STYLES.fall.width);
		expect(brush.s.drop).toBe(5000);
		expect(brush.s.c2).toBe("#445566");
		expect(notes).toHaveLength(2);
		const again = JSON.parse(writeBrushes(set)).brushes[0];
		expect(again.sound).toBe("roar");
		expect(again.fall.glitter).toBe(3);
	});
	it("of a kind not known are kept in the file and said, and nothing alone", () => {
		const later = { name: "Fire", makes: "fire", fire: { heat: 9 } };
		const { set, notes } = read(file([{ name: "Plain" }, later]));
		expect(set.brushes).toHaveLength(1);
		expect(notes[0]).toMatch(/^Fire: .*kept/);
		expect(JSON.parse(writeBrushes(set)).brushes[1]).toEqual(later);
		expect(readBrushes(file([later])).problem).toMatch(/does not know/);
	});
	it("have a picture", () => {
		for (const brush of [wave, ...each]) {
			const dots = brushPicture(brush, 90, 50);
			expect(dots.some((v) => v > 0)).toBe(true);
		}
	});
});

describe("a brush of several lines in a file", () => {
	it("keeps whether it is of the ground, and how its steps rise and reach down", () => {
		const part = { form: "block", place: [0, 0, 0], size: [3, 1, 1], colour: "#808080" };
		const list = [{ name: "Step", size: [3, 1, 1], parts: [{ ...part, reachesDown: true }] }];
		const text = file([
			{ name: "Steps", ground: true, tips: { list, rise: 0.5 } },
			{ name: "Told Not To", ground: false },
			{ name: "Wrong", ground: "yes" },
		]);
		const read = readBrushes(text);
		const [steps, not, wrong] = read.set?.brushes as Brush[];
		expect([steps.ground, not.ground, wrong.ground]).toEqual([true, false, undefined]);
		expect(steps.s.tips).toMatchObject({ rise: 0.5, list: [{ parts: [{ down: true }] }] });
		expect(sizedStyle(steps.s, 2).tips?.rise).toBe(1);
		const again = readBrushes(writeBrushes(read.set as never)).set?.brushes;
		expect(again).toEqual(read.set?.brushes);
	});
	it("keeps what is not known of a line laid along with it, and the words it is found by", () => {
		const one = {
			name: "Fence",
			tags: ["garden", "wood", 7, "x".repeat(99)],
			also: [{ pieces: { kind: "bead", polish: 1 } }, { shine: true }],
		};
		const read = readBrushes(file([one], { tags: ["mine"] }));
		expect(read.set?.tags).toEqual(["mine"]);
		const b = read.set?.brushes[0] as Brush;
		expect(b.tags).toEqual(["garden", "wood", "x".repeat(24)]);
		expect(b.s.also?.map((s) => s.shape)).toEqual(["bead", "plate"]);
		expect(b.ground).toBeUndefined();
		const again = JSON.parse(writeBrushes(read.set as never)).brushes[0].also;
		expect(again[0].pieces).toMatchObject({ kind: "bead", polish: 1 });
		expect(again[1].shine).toBe(true);
	});
});

describe("a file of brushes", () => {
	const full = brush(
		{
			id: "full",
			name: "Full",
			note: "All of it",
			by: "Somebody",
			pen: {
				press: {
					width: {
						from: 0.4,
						to: 2,
						curve: [
							{ t: 0, v: 0 },
							{ t: 1, v: 1 },
						],
					},
				},
				speed: { hue: { from: 0, to: 1 } },
			},
			penEnds: false,
			steady: { live: 0.2, end: 0.9 },
		},
		{
			shape: "round",
			strands: 3,
			wind: 1.5,
			taper: { start: { long: 3, studs: true, shape: 0.2 }, end: { long: 0.4, shape: 1 } },
			thick0: 0.1,
			across: true,
			transparency: 0.25,
			bow: 0.1,
			lie: "over",
			off: 2,
			coil: 1.5,
			level: true,
			abreast: true,
			sag: 0.2,
			shift: [0.5, 1],
			upright: true,
			follow: true,
			also: [{ ...PATH_STYLE, shape: "bead", shift: [0, 2] }],
			hang: { ...HANG_STYLE, by: "ends", vary: 0.2 },
			strays: { size: 0.1, colour: 0.3 },
			colours: [
				{ t: 0, c: "#112233" },
				{ t: 0.3, c: "#445566" },
				{ t: 1, c: "#778899" },
			],
			curves: {
				tip: [
					{ t: 0, v: 3, e: 2 },
					{ t: 1, v: 9 },
				],
			},
		},
	);
	const only = (one: unknown) => {
		const { set, notes, ...rest } = readBrushes(file([one])) as Extract<
			ReturnType<typeof readBrushes>,
			{ notes: string[] }
		>;
		expect(rest).toEqual({});
		return { brush: set.brushes[0] as Brush, notes };
	};

	it("carries tips, plain and as a model inside, and has them the size they are made", () => {
		const tips = {
			heldBy: "head",
			upright: true,
			gap: 0.5,
			list: [
				{
					name: "Bell",
					size: [2, 3, 2],
					parts: [
						{ form: "cylinder", place: [0, 0, 0], size: [2, 2, 2], colour: "#aabbcc" },
						{ place: [0, 1, 0], size: [1, 1, 1], colour: "#ddeeff", onlyItsBox: true },
					],
				},
			],
		};
		const { brush: b, notes } = only({ name: "Bells", tips, model: "cm9ibG94IQ==" });
		expect(notes).toEqual([]);
		expect(b.s.w1).toBe(2);
		expect(b.s.tips?.at).toBe("head");
		expect(b.s.tips?.list[0].parts[0].g).toBe(2);
		expect(b.model).toBe("cm9ibG94IQ==");
		const again = readBrushes(writeBrushes({ brushes: [b] }));
		expect(again.set?.brushes[0]).toEqual(b);
		const bad = only({ name: "Bad", tips: { list: [{ size: 1 }] }, model: "<script>" });
		expect(bad.brush.s.tips).toBeUndefined();
		expect(bad.brush.model).toBeUndefined();
		expect(bad.notes).toHaveLength(2);
	});
	it("is the same read and written again", () => {
		const text = writeBrushes({ name: "Mine", brushes: [NEW_BRUSH, full] });
		const read = readBrushes(text);
		expect(read.set).toEqual({ name: "Mine", brushes: [NEW_BRUSH, full] });
		expect(read.problem).toBeUndefined();
		expect(writeBrushes(read.set as never)).toBe(text);
	});
	it("has a place for all a style can have", () => {
		// `full`, a style as one starts, and tips are every field there is, `linked` ends aside.
		const every = readFileSync(new URL("../src/core/flow/recipe.ts", import.meta.url), "utf8");
		const fields = /export interface PathStyle \{([\s\S]*?)\n\}/.exec(every)?.[1] ?? "";
		const names = [...fields.matchAll(/^\t(\w+)\??:/gm)].map((m) => m[1]);
		expect(names.length).toBeGreaterThan(25);
		expect(
			names.filter((name) => !(name in full.s) && name !== "tips" && name !== "thick2"),
		).toEqual([]);
	});
	it("needs no more than a name", () => {
		const { brush: b, notes } = only({ name: "Plain" });
		expect(b).toEqual({ ...NEW_BRUSH, id: "plain", name: "Plain" });
		expect(notes).toEqual([]);
	});
	it("keeps what it does not know, and writes it back", () => {
		const one = { name: "Odd", glow: { much: 2 }, pieces: { kind: "bead", polish: "high" } };
		const read = readBrushes(file([one], { shop: [1, 2] }));
		const again = JSON.parse(writeBrushes(read.set as never));
		expect(again.shop).toEqual([1, 2]);
		expect(again.brushes[0].glow).toEqual({ much: 2 });
		expect(again.brushes[0].pieces).toMatchObject({ kind: "bead", polish: "high" });
	});
	it("puts right what is past its limits, and leaves out what is wrong, saying so", () => {
		const { brush: b, notes } = only({
			name: "Wrong",
			width: { middle: 1e9, start: "wide" },
			colours: { along: ["red", "#ffffff"] },
			steadiness: { drawing: 7 },
			pen: { pressure: { width: { from: -4, to: "x" } } },
		});
		expect(b.s.w1).toBe(200);
		expect(b.s.w0).toBe(PATH_STYLE.w0);
		expect(b.s.c2).toBe("#ffffff");
		expect(b.steady.live).toBe(1);
		expect(b.pen.press?.width).toEqual({ from: 0.01, to: 1 });
		expect(notes).toHaveLength(3);
		expect(notes.every((note) => note.startsWith("Wrong: "))).toBe(true);
	});
	it("says in words what is not one", () => {
		expect(readBrushes("{").problem).toMatch(/not JSON/);
		expect(readBrushes("{}").problem).toMatch(/no Roswaal brushes/);
		expect(readBrushes(file([])).problem).toMatch(/no brushes/);
		expect(readBrushes(file([1])).problem).toMatch(/no brushes/);
		expect(readBrushes(file([{}], { version: BRUSH_VERSION + 1 })).problem).toMatch(/newer/);
		expect(readBrushes(file(Array(501).fill({}))).problem).toMatch(/up to 500/);
	});
	it("takes names as text: nothing hidden, nothing turned round, no longer than they may be", () => {
		expect(plainText(" a\u202eb\u0000\nc ", 80)).toBe("ab c");
		expect(plainText("x".repeat(200), 80)).toHaveLength(80);
		const { brush: b } = only({ name: "<b onclick=alert(1)>Hi</b>" });
		expect(b.name).toBe("<b onclick=alert(1)>Hi</b>");
		expect(b.id).toBe("b-onclick-alert-1-hi-b");
	});
	it("gives each an id of its own, and no way to what every object has", () => {
		const { set } = readBrushes(file([{ name: "A" }, { name: "A" }, { name: "A" }]));
		expect(set?.brushes.map((b) => b.id)).toEqual(["a", "a-2", "a-3"]);
		const text = `{"roswaal":"brushes","brushes":[{"name":"P","__proto__":{"polluted":1}}]}`;
		const again = writeBrushes(readBrushes(text).set as never);
		expect(again).not.toContain("polluted");
		expect(({} as Record<string, unknown>).polluted).toBeUndefined();
	});
	it("never makes a brush that cannot be drawn with, whatever is in it", () => {
		const odd = [Number.NaN, 1e300, -5, "1", null, [], {}, true, [[]], [{ at: 0 }]];
		const good = JSON.parse(writeBrushes({ brushes: [full] })).brushes[0];
		for (const key of Object.keys(good))
			for (const v of odd) {
				const { brush: b } = only({ ...good, [key]: v });
				const f = tidy(
					line(
						b,
						drawn((t) => ({ press: t })),
					),
				);
				expect(shapePieces(f).length).toBeGreaterThan(0);
			}
	});
});
