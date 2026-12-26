/** What lies on a shape goes along as that is changed: `shapes/along.ts`, and the session's part in it. */

import { beforeEach, describe, expect, it } from "vitest";
import { PATH_STYLE, type PathShape, type Vec } from "../src/core/flow/recipe.js";
import { surfaceOf } from "../src/core/flow/surface.js";
import { moveShape, outOf, tidyShape } from "../src/core/flow/transform.js";
import { lyingOn } from "../src/extensions/placeEditor/app/shapes/along.js";
import { BrushHand } from "../src/extensions/placeEditor/app/shapes/brushHand.js";
import {
	firstRings,
	type Lot,
	readLots,
	Sculpture,
} from "../src/extensions/placeEditor/app/shapes/sculpture.js";
import {
	type ShapesHost,
	type ShapesMade,
	ShapesSession,
} from "../src/extensions/placeEditor/app/shapes/session.js";
import { type PlaceScene, SCENE_KINDS } from "../src/extensions/placeEditor/core/scene.js";

const SKIRT = {
	...firstRings([0, 0, 0], 1),
	s: { ...firstRings([0, 0, 0], 1).s, fold: 0, turn: 0 },
};
/** A ribbon down the front of `SKIRT`, on what it is made of. */
const ribbon = (): PathShape => {
	const on = surfaceOf(SKIRT);
	const pts = [7, 5.5, 4, 2.5, 1].flatMap((y) => {
		const spot = on.find([0, y, 5]);
		const at = spot && on.at(spot.address);
		return at ? [{ p: at.o, n: at.r[1] }] : [];
	});
	return { type: "path", pts, face: [0, 0, 1], s: { ...PATH_STYLE, lie: "on" } };
};
const line = (from: Vec, to: Vec, more: Partial<PathShape> = {}): PathShape => ({
	type: "path",
	pts: [0, 0.25, 0.5, 0.75, 1].map((k) => ({
		p: from.map((v, i) => v + (to[i] - v) * k) as Vec,
	})),
	face: [0, 0, 1],
	s: PATH_STYLE,
	...more,
});
/** The skirt twice as deep at its foot. */
const wide = () => ({
	...SKIRT,
	rings: SKIRT.rings.map((ring, i) =>
		i === 2 ? { ...ring, rx: ring.rx * 2, rz: ring.rz * 2 } : ring,
	),
});

describe("what lies on a shape", () => {
	it("is a line whose points are on it, and not one beside it or across it", () => {
		const all = [SKIRT, ribbon(), line([20, 0, 0], [30, 0, 0]), line([-30, 4, 0], [30, 4, 0])];
		expect([...lyingOn(all, 0).keys()]).toEqual([1]);
	});

	it("keeps its spots as the shape is changed, and is the same where that was not there", () => {
		const own = ribbon();
		const goes = lyingOn([SKIRT, own], 0).get(1);
		if (!goes) throw new Error("it does not lie there");
		const next = goes(wide());
		if (next.type !== "path") throw new Error("no line");
		const on = surfaceOf(wide());
		for (const { p } of next.pts) expect(on.find(p)?.far).toBeLessThan(0.15);
		// The foot went out, and the top hardly.
		expect(next.pts[4].p[2]).toBeGreaterThan(own.pts[4].p[2] + 2);
		expect(Math.abs(next.pts[0].p[2] - own.pts[0].p[2])).toBeLessThan(0.5);
		// Other colours move nothing.
		expect(goes({ ...SKIRT, s: { ...SKIRT.s, c1: "#000000" } })).toBe(own);
		const away = goes(moveShape(SKIRT, [5, 0, 0]));
		expect(away.type === "path" && outOf(away, away.pts[2].p)[0]).toBeCloseTo(
			own.pts[2].p[0] + 5,
			2,
		);
	});

	it("of two lines is the later, and a thing that stands on one goes as a whole", () => {
		const under = line([0, 0, 0], [10, 0, 0], { face: [0, 1, 0] });
		const over = line([2, 0.2, 0], [8, 0.2, 0], { face: [0, 1, 0] });
		expect([...lyingOn([under, over], 0).keys()]).toEqual([1]);
		expect([...lyingOn([under, over], 1).keys()]).toEqual([]);
		const vase = tidyShape(moveShape(firstRings([0, 0, 0], 0.1), [5, 0.17, 0]));
		const goes = lyingOn([under, vase], 0).get(1);
		const next = goes?.(moveShape(under, [0, 3, 0]));
		expect(next?.o?.[1]).toBeCloseTo((vase.o?.[1] ?? 0) + 3, 2);
		expect(next?.type === "rings" && next.rings).toEqual(vase.rings);
	});
});

describe("in a session", () => {
	const none = Object.fromEntries(
		SCENE_KINDS.map((kind) => [kind, { data: new Float32Array(0), count: 0 }]),
	) as PlaceScene["kinds"];
	let sculpture: Sculpture;
	let session: ShapesSession;
	let made: ShapesMade[];
	const host = {
		scene: () => ({ kinds: none, translucent: none }) as PlaceScene,
		view: () => ({ setScene: () => true, moveRows: () => true }),
		canvas: () => null,
		shot: () => null,
		without: () => undefined,
		stamp: () => "a",
		shapeRows: () => [],
		outline: () => undefined,
		look: () => ({ eye: [0, 0, 60], back: [0, 0, 1], target: [0, 0, 0], dist: 60, pitch: 0 }),
		marked: () => true,
		grid: () => null,
		pointing: () => undefined,
		redraw: () => undefined,
		settled: () => undefined,
		over: () => undefined,
		make: async (asked: ShapesMade) => {
			made.push(asked);
			return false;
		},
	} as unknown as ShapesHost;
	beforeEach(() => {
		made = [];
		sculpture = new Sculpture();
		session = new ShapesSession(sculpture, host, new BrushHand(null));
		session.act((s) => s.add(SKIRT));
		session.act((s) => s.add(ribbon()));
		session.act((s) => s.choose(0));
	});
	const foot = () => {
		const [, own] = sculpture.shapes;
		return own.type === "path" ? own.pts[4].p[2] : Number.NaN;
	};

	it("goes along in every frame of a change, is one step with it, and comes back with an undo", () => {
		const was = foot();
		sculpture.put(wide());
		session.act(() => undefined);
		expect(foot()).toBeGreaterThan(was + 2);
		const wider = foot();
		session.step("undo");
		expect(foot()).toBe(was);
		session.step("redo");
		expect(foot()).toBe(wider);
	});

	it("stays where it is, here and in the place, where that is chosen", async () => {
		session.carry(false);
		const was = foot();
		session.replace(wide());
		expect(foot()).toBe(was);
		await session.make();
		expect(made[0].carry).toBe(false);
		const again = new Sculpture();
		again.join([readLots(sculpture.written()).lot as Lot]);
		expect(again.carry).toBe(false);
	});
});
