/** The brush in hand and those kept, what the studio sets, and a ring drawn from above: `extensions/placeEditor/app/shapes`. */

import { beforeEach, describe, expect, it } from "vitest";
import { styleOf } from "../src/core/flow/brush.js";
import { type AnyBrush, NEW_BRUSH, writeBrushes } from "../src/core/flow/brushFile.js";
import {
	HANG_STYLE,
	PATH_STYLE,
	type PathStyle,
	type RingsShape,
	readRecipe,
	readStyle,
} from "../src/core/flow/recipe.js";
import { BrushHand, isLine, OWN_SETS } from "../src/extensions/placeEditor/app/shapes/brushHand.js";
import {
	endSizes,
	endsAlike,
	endsAt,
	endsDragged,
	endsGrip,
	endsView,
	endsX,
	endsY,
	linkedEnds,
	taperY,
	withEnd,
} from "../src/extensions/placeEditor/app/shapes/ends.js";
import {
	dotsInside,
	outlineDragged,
	outlinePress,
	outlineView,
	type PlacedGrip,
} from "../src/extensions/placeEditor/app/shapes/outlineView.js";
import {
	drawnRing,
	outlineAs,
	withOutline,
} from "../src/extensions/placeEditor/app/shapes/picking.js";
import { besideOf } from "../src/extensions/placeEditor/app/shapes/ShapesCard.jsx";
import { firstRings } from "../src/extensions/placeEditor/app/shapes/sculpture.js";
import {
	BESIDE_ROWS,
	HANG_ROWS,
	HANGS,
	HUNG_ROWS,
	hungBy,
	hungHow,
	LAYERS_MOST,
	layerAdded,
	layerGone,
	layersOf,
	PEN_ROWS,
	STYLE_ROWS,
	withLayer,
} from "../src/extensions/placeEditor/app/shapes/studio.js";

let kept: Map<string, string>;
let hand: BrushHand;
const store = {
	getItem: (key: string) => kept.get(key) ?? null,
	setItem: (key: string, text: string) => void kept.set(key, text),
};
/** As the page would have it, opened again. */
const again = () => {
	hand.writeHand();
	return new BrushHand(store);
};
beforeEach(() => {
	kept = new Map();
	hand = new BrushHand(store);
});
const wider =
	(w1: number) =>
	(b: AnyBrush): AnyBrush =>
		isLine(b) ? { ...b, s: { ...b.s, w1 } } : b;
/** How wide the brush in hand is in the middle, and the line it draws. */
const own = (of = hand) => (isLine(of.brush) ? of.brush.s.w1 : Number.NaN);
const drawn = (of = hand) => of.style?.w1 ?? Number.NaN;

describe("the brush in hand", () => {
	it("keeps what is changed of it, though another is taken, until it is put back", () => {
		const w1 = own();
		hand.change(wider(9));
		hand.resize({ width: 2 });
		expect(drawn()).toBeCloseTo(18);
		hand.take("braid");
		expect(hand.size.width).toBe(1);
		hand.take("silk");
		expect([own(), drawn()]).toEqual([9, 18]);
		expect(drawn(again())).toBeCloseTo(18);
		expect(hand.isEdited("silk")).toBe(true);
		hand.putBack();
		expect([drawn(), hand.canPutBack]).toEqual([w1, false]);
	});

	it("is no longer changed once it is as it was", () => {
		const w1 = own();
		hand.change(wider(9));
		hand.change(wider(w1));
		expect(hand.isEdited("silk")).toBe(false);
	});

	it("remembers those used last and the favourites, by sets, and finds one by its name or its set", () => {
		hand.take("braid");
		hand.used();
		hand.take("silk");
		hand.used();
		hand.like("curls");
		const next = again();
		const [recent, liked] = next.sets;
		expect(recent.brushes.map(({ id }) => id)).toEqual(["silk", "braid"]);
		expect([liked.name, liked.brushes[0].id]).toEqual(["Favourites", "curls"]);
		expect(next.find("brai").map(({ id }) => id)).toContain("braid");
		// Every word counts, in whatever of its words it is.
		const tagged = OWN_SETS.flatMap(({ brushes }) => brushes).find(({ tags }) => tags?.length);
		if (!tagged?.tags) throw new Error("some have words of their own");
		expect(next.find(`${tagged.tags[0]} ${tagged.name}`)[0].id).toBe(tagged.id);
		expect(next.find(OWN_SETS[1].name).length).toBeGreaterThanOrEqual(OWN_SETS[1].brushes.length);
		expect(next.find("no such brush")).toEqual([]);
		next.like("curls");
		expect(next.isLiked("curls")).toBe(false);
	});

	it("is kept as another, at the size it was drawn, with a name and an id of its own", () => {
		hand.resize({ width: 3 });
		const wide = drawn();
		expect(hand.saveNew()).toBe("Silk 2");
		expect(hand.saveNew()).toBe("Silk 3");
		const next = again();
		expect(next.mine.map(({ id }) => id)).toEqual(["silk-2", "silk-3"]);
		expect(next.brush.id).toBe("silk-3");
		expect(own(next)).toBeCloseTo(wide);
		next.rename("  My\nsilk ");
		expect(next.saved("silk-3")?.name).toBe("My silk");
		next.remove();
		expect([next.brush.id, next.mine.length]).toEqual(["silk", 1]);
	});

	it("saved over one of Roswaal's is a person's own, and can be put back", () => {
		const w1 = own();
		hand.change(wider(7));
		hand.saveOver();
		expect([hand.isMine("silk"), hand.isEdited("silk"), own(again())]).toEqual([true, false, 7]);
		hand.putBack();
		expect([own(), hand.isMine("silk")]).toEqual([w1, false]);
	});

	it("a line's look is kept as a brush", () => {
		expect(hand.saveNew({ s: { ...PATH_STYLE, w1: 4 } })).toBe("My Brush");
		expect(own()).toBe(4);
	});

	it("takes brushes from files and text, none in place of another, and says what is wrong with one", () => {
		const text = writeBrushes({ brushes: [{ ...NEW_BRUSH, id: "silk", name: "Silk" }] });
		expect(hand.add([text, text])).toMatchObject({ added: 2 });
		expect(hand.mine.map(({ id }) => id)).toEqual(["silk-2", "silk-3"]);
		expect(hand.saved("silk")).toBe(OWN_SETS[0].brushes[0]);
		expect(hand.add(["{"])).toEqual({ added: 0, said: "The file is not JSON." });
		// Its own text is one it can take.
		expect(hand.add([hand.text]).added).toBe(1);
	});

	it("starts afresh from storage that has something else in it", () => {
		kept.set("roswaal.shapes.hand", "7");
		kept.set("roswaal.shapes.brushes", "[]");
		expect(new BrushHand(store).brush.id).toBe("silk");
		expect(new BrushHand(null).brush.id).toBe("silk");
	});
});

describe("the studio", () => {
	it("reads what it puts, each into a style a recipe takes, and leaves out what is nothing", () => {
		const stairs = OWN_SETS.flatMap(({ brushes }) => brushes.filter(isLine)).find(
			({ id }) => id === "stairs",
		)?.s;
		if (!stairs?.tips) throw new Error("no stairs");
		for (const row of [...Object.values(STYLE_ROWS).flat(), ...HANG_ROWS, ...BESIDE_ROWS])
			for (const v of [row.min, row.max]) {
				// The height of a step is of a brush that has them.
				const s = row.put(row.label === "Step height" ? stairs : PATH_STYLE, v);
				expect(row.read(s), row.label).toBe(v);
				const { problem } = readRecipe({
					type: "path",
					pts: [{ p: [0, 0, 0] }, { p: [9, 0, 0] }],
					s,
				});
				expect(problem, row.label).toBeUndefined();
			}
		for (const row of HUNG_ROWS)
			for (const v of [row.min, row.max]) {
				const s = row.put(hungBy(stairs, "each"), v);
				expect(row.read(s), row.label).toBe(v);
				expect(readStyle(s).problem, row.label).toBeUndefined();
				expect(row.idle?.(stairs), row.label).toBe(true);
			}
		expect(HANGS.map(([by]) => hungHow(hungBy(stairs, by)))).toEqual(HANGS.map(([by]) => by));
		expect(hungHow({ ...PATH_STYLE, hang: HANG_STYLE })).toBe("ends");
		const [, stray] = STYLE_ROWS.Colour;
		expect(stray.put(stray.put(PATH_STYLE, 0.5), 0)).toEqual(PATH_STYLE);
	});

	it("sets each of the lines a brush lays together, and adds and takes them away", () => {
		const two = layerAdded({ ...PATH_STYLE, sag: 0.2 });
		expect(layersOf(two)).toHaveLength(2);
		expect(two.also?.[0]).toMatchObject({ w1: PATH_STYLE.w1 });
		expect(two.also?.[0].sag).toBeUndefined();
		expect(two.also?.[0].shift?.[0]).toBeGreaterThan(1);
		const three = withLayer(layerAdded(two), 2, { ...PATH_STYLE, w1: 3 });
		expect(layersOf(three).map(({ w1 }) => w1)).toEqual([PATH_STYLE.w1, PATH_STYLE.w1, 3]);
		expect(layerGone(three, 1).also).toMatchObject([{ w1: 3 }]);
		expect(layerGone(two, 1)).toEqual({ ...PATH_STYLE, sag: 0.2 });
		let most = two;
		while (layersOf(most).length <= LAYERS_MOST) most = layerAdded(most);
		const { shape } = readRecipe({
			type: "path",
			pts: [{ p: [0, 0, 0] }, { p: [9, 0, 0] }],
			s: most,
		});
		expect(shape?.type === "path" && layersOf(shape.s)).toHaveLength(LAYERS_MOST + 1);
	});

	it("changes what a pen does, and leaves out what changes nothing", () => {
		const plain = { ...NEW_BRUSH, pen: {} };
		for (const row of PEN_ROWS) {
			expect(row.read(row.put(plain, row.min)), row.label).toBe(row.min);
			expect(row.put(row.put(plain, row.max), row.read(plain)), row.label).toEqual(plain);
		}
		const [light] = PEN_ROWS;
		const line = (brush: typeof plain) =>
			styleOf(brush, {
				points: Array.from({ length: 30 }, (_, i) => ({ p: [i, 0, 0], press: 0.01 * (i % 2) })),
				reach: 30,
			})?.pts[5].w ?? 1;
		expect(line(light.put(plain, 0.2))).toBeLessThan(0.3);
		expect(line(plain)).toBe(1);
	});
});

describe("the ends", () => {
	const S: PathStyle = { ...PATH_STYLE, w0: 1, w1: 4, w2: 2 };
	const view = endsView(S, "width", 300, 150);

	it("are drawn as wide as they are, and as far in as they taper", () => {
		expect([endsAt(view, 0), endsAt(view, 0.5), endsAt(view, 1)]).toEqual([1, 4, 2]);
		expect(endSizes(S, "width")).toEqual([1, 4, 2]);
	});

	it("go where the hand drags them, from the edge above or below", () => {
		const at = (t: number, v: number): [number, number] => [endsX(view, t), endsY(view, v)];
		const grip = endsGrip(view, ...at(1, 2), 22);
		expect(grip).toEqual({ at: 2, what: "size" });
		if (!grip) return;
		expect(endsDragged(S, "width", view, grip, at(1, 2), at(1, 3)).w2).toBeCloseTo(3);
		const low = (v: number): [number, number] => [endsX(view, 1), 150 - endsY(view, v)];
		expect(endsDragged(S, "width", view, grip, low(2), low(3)).w2).toBeCloseTo(3);
	});

	it("taper as far in as a square is dragged", () => {
		const from: [number, number] = [endsX(view, view.longs[0]), taperY(view)];
		const grip = endsGrip(view, ...from, 22);
		expect(grip).toEqual({ at: 0, what: "long" });
		if (!grip) return;
		const to: [number, number] = [endsX(view, 0.1), from[1]];
		expect(endsDragged(S, "width", view, grip, from, to).taper?.start.long).toBeCloseTo(0.1);
	});

	it("are both changed by either, where they are alike", () => {
		const alike = linkedEnds(S, true);
		expect([endsAlike(alike), endSizes(alike, "width")]).toEqual([true, [1, 4, 1]]);
		expect(endSizes(withEnd(alike, "width", 2, 3), "width")).toEqual([3, 4, 3]);
		const apart = linkedEnds(alike, false);
		expect(endSizes(withEnd(apart, "width", 2, 3), "width")).toEqual([1, 4, 3]);
	});
});

describe("a ring from above", () => {
	const RINGS: RingsShape = firstRings([0, 0, 0], 1);
	const at = { parts: [1], dots: [] as number[] };
	const view = outlineView(RINGS, 1, 270);
	const grip = (k: PlacedGrip["k"], i = 0) =>
		view.grips.filter((one) => one.k === k)[i] as PlacedGrip;
	const drag = (one: PlacedGrip, dx: number, dy: number, more = {}, of = RINGS, picked = at) =>
		outlineDragged(
			of,
			picked,
			outlineView(of, 1, 270),
			one,
			one.at,
			[one.at[0] + dx, one.at[1] + dy],
			more,
		) as RingsShape;

	it("fits its square, with its points on its line", () => {
		for (const {
			at: [x, y],
		} of view.grips) {
			expect(Math.min(x, y)).toBeGreaterThan(0);
			expect(Math.max(x, y)).toBeLessThan(270);
		}
		const [x, y] = grip("dot").at;
		expect(Math.min(...view.line.map(([u, v]) => Math.hypot(u - x, v - y)))).toBeLessThan(2);
	});

	it("is pressed on a point before the box, on its line, or on nothing", () => {
		const dot = grip("dot", 2);
		expect(outlinePress(view, dot.at[0] + 4, dot.at[1], false)).toEqual({ grip: dot });
		const [u, v] = view.line[10];
		const line = outlinePress(view, u, v, false);
		expect(line && "round" in line && line.round).toBeCloseTo(10 / 160);
		expect(outlinePress(view, ...view.middle, false)).toBeNull();
		expect(dotsInside(view, [0, 0], [270, 270])).toHaveLength(8);
	});

	it("has a point go where it is dragged, as many studs in the world", () => {
		const dot = grip("dot", 2) as PlacedGrip & { i: number };
		const moved = drag(dot, view.zoom, 0, {}, RINGS, { parts: [1], dots: [dot.i] });
		const [was, now] = [RINGS, moved].map((f) => drawnRing(f, 1).spots[dot.i]);
		expect(Math.hypot(...now.map((v, q) => v - was[q]))).toBeCloseTo(1, 1);
	});

	it("is stretched by a side, sized by a corner and turned by its stem", () => {
		const { rx, rz } = RINGS.rings[1];
		const side = grip("wide", 1);
		const far = side.at[0] - view.middle[0];
		expect(drag(side, far, 0).rings[1].rx).toBeCloseTo(rx * 2);
		expect(drag(side, far, 0).rings[1].rz).toBe(rz);
		const corner = grip("both", 3);
		const [dx, dy] = [corner.at[0] - view.middle[0], corner.at[1] - view.middle[1]];
		expect(drag(corner, dx, dy).rings[1]).toMatchObject({ rx: rx * 2 });
		const stem = grip("turn");
		const long = view.middle[1] - stem.at[1];
		expect(drag(stem, long, long).rings[1].o?.rot).toBeCloseTo(-90);
		expect(drag(stem, long, long - 6, { snap: true }).rings[1].o?.rot).toBe(-90);
	});

	it("has how far in a star goes, and how round a square's corners are", () => {
		const as = (kind: "star" | "square") =>
			withOutline(RINGS, [1], (o) => outlineAs(o, kind)) as RingsShape;
		const inner = outlineView(as("star"), 1, 270).grips.find(({ k }) => k === "inner");
		if (!inner) throw new Error("a star has one");
		const { middle } = outlineView(as("star"), 1, 270);
		const half = [(middle[0] - inner.at[0]) / 2, (middle[1] - inner.at[1]) / 2] as const;
		expect(drag(inner, ...half, {}, as("star")).rings[1].o?.inner).toBeCloseTo(0.225);
		const corner = outlineView(as("square"), 1, 270).grips.find(({ k }) => k === "corner");
		if (!corner) throw new Error("a square has one");
		expect(drag(corner, -20, -20, {}, as("square")).rings[1].o?.corner).toBeGreaterThan(0.2);
	});
});

describe("the card", () => {
	const size = { width: 300, height: 200 };
	const rect = (left: number, top: number, right: number, bottom: number) => ({
		left,
		top,
		right,
		bottom,
		height: bottom - top,
	});
	const side = rect(10, 200, 70, 800);
	const page = [1900, 1000] as const;

	it("is to the right of what is picked, else to its left, clear of what is at the edges", () => {
		const hand = rect(1500, 10, 1890, 180);
		expect(besideOf([800, 400, 1000, 600], size, { hand, side }, page)).toEqual([1008, 400]);
		expect(besideOf([1500, 400, 1700, 600], size, { hand, side }, page)[0]).toBe(1192);
		// Something is open under the tools.
		const tall = rect(1500, 10, 1890, 900);
		expect(besideOf([1100, 400, 1300, 600], size, { hand: tall, side }, page)[0]).toBe(792);
	});

	it("is under the tools and not on them, and at the edge further off where there is no room", () => {
		const hand = rect(1500, 10, 1890, 180);
		expect(besideOf([1300, 60, 1500, 160], size, { hand, side }, page)).toEqual([1508, 188]);
		expect(besideOf([200, 300, 1700, 600], size, { hand, side }, page)[0]).toBe(1588);
	});
});
