/** Terrain and its water as they are drawn, for a pen: where a ray meets them, what was read back of them, and where lines lie on them. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PathShape, Vec } from "../src/core/flow/recipe.js";
import { AIR, WATER } from "../src/core/rbx/terrain.js";
import { POINT } from "../src/core/sketches/line.js";
import { type Land, type PlaceView, planeName } from "../src/core/sketches/planes.js";
import { BrushHand } from "../src/extensions/placeEditor/app/shapes/brushHand.js";
import { Sculpture } from "../src/extensions/placeEditor/app/shapes/sculpture.js";
import {
	type ShapesHost,
	ShapesSession,
} from "../src/extensions/placeEditor/app/shapes/session.js";
import {
	setThroughWater,
	throughWater,
} from "../src/extensions/placeEditor/app/shapes/throughWater.js";
import { DeepShot } from "../src/extensions/placeEditor/app/viewport/deepShot.js";
import { DrawnLand } from "../src/extensions/placeEditor/app/viewport/drawnLand.js";
import { type PlaceScene, SCENE_KINDS } from "../src/extensions/placeEditor/core/scene.js";
import { nodeKey } from "../src/extensions/placeEditor/core/terrainLod.js";
import { terrainChunks, terrainRayHit } from "../src/extensions/placeEditor/core/terrainRay.js";
import { listLevels, TerrainMesher } from "../src/extensions/placeEditor/core/terrainScene.js";
import { WaterMesher } from "../src/extensions/placeEditor/core/terrainWater.js";
import { AirHand, placeView } from "./airhand.js";
import { camera, clock, event } from "./shapeshand.js";
import { gridOf } from "./terrainGrids.js";

const GRASS = 2;
/** How high the ground is at a voxel, in voxels, and the lake beside it, that is full up to 8. */
const high = (x: number, z: number) => 9 + x * 0.3 + Math.sin(z * 0.2) * 1.5;
const LAKE = 8;
const GRID = gridOf([-1, 0, -1], [0, 0, 0], (x, y, z) => {
	const deep = high(x, z) - y;
	if (deep >= 1) return { m: GRASS, q: 255 };
	if (deep > 0) return { m: GRASS, q: Math.max(1, Math.round(deep * 255)) };
	return y < LAKE ? { m: WATER, q: 255 } : { m: AIR, q: 0 };
});
function drawn(level: number): DrawnLand {
	const mesher = new TerrainMesher(GRID, new Uint32Array(64));
	const nodes = (list: Int32Array, l: number) =>
		Array.from({ length: list.length / 4 }, (_, i) =>
			nodeKey(l, list[i * 4], list[i * 4 + 1], list[i * 4 + 2]),
		);
	const water = new WaterMesher(mesher.source, mesher.cache, mesher.pyramid);
	const land = new DrawnLand();
	land.setGround(nodes(listLevels(mesher)[level], level).flatMap((key) => mesher.mesh(key) ?? []));
	land.setWater(nodes(water.list()[level], level).flatMap((key) => water.mesh(key) ?? []));
	return land;
}
const EYE = [20, 150, 40];
const RAYS = Array.from({ length: 400 }, (_, i) => {
	const far = 5 + ((i * 7.7) % 85);
	return [Math.cos(i * 2.4) * far - EYE[0], 20 - EYE[1], Math.sin(i * 2.4) * far - EYE[2]];
});

describe("a ray over the land", () => {
	it("meets the triangles that are drawn, just where walking the voxels does", () => {
		const land = drawn(0);
		const chunks = terrainChunks(GRID);
		let met = 0;
		for (const ray of RAYS) {
			const was = terrainRayHit(chunks, EYE, ray, 10);
			const now = land.hit(EYE, ray, 10, true);
			expect(!!now).toBe(!!was);
			if (!now || !was) continue;
			met++;
			expect(now.t).toBeCloseTo(was.t, 4);
			// The slope there, and not one face of it.
			expect(
				now.normal[0] * was.normal[0] +
					now.normal[1] * was.normal[1] +
					now.normal[2] * was.normal[2],
			).toBeGreaterThan(0.85);
		}
		expect(met).toBeGreaterThan(200);
	});
	it("meets water first, level as it rests, but where it goes through it", () => {
		const land = drawn(0);
		let wet = 0;
		for (const ray of RAYS) {
			const [top, bed] = [land.hit(EYE, ray, 10), land.hit(EYE, ray, 10, true)];
			expect(bed?.water ?? false).toBe(false);
			if (!top?.water || top.normal[1] < 0.99) continue;
			wet++;
			expect(EYE[1] + ray[1] * top.t).toBeCloseTo(LAKE * 4, 0);
			if (bed) expect(bed.t).toBeGreaterThan(top.t);
		}
		expect(wet).toBeGreaterThan(40);
		expect(land.hasWater).toBe(true);
	});
	it("meets none of it from under the ground, further than it was asked, or once it is gone", () => {
		const land = drawn(0);
		expect(land.hit([-60, 4, -60], [0, 1, 0], 500, true)).toBeNull();
		expect(land.hit(EYE, [0, -1, 0], 20)).toBeNull();
		land.setGround([]);
		land.setWater([]);
		expect(land.some).toBe(false);
		expect(land.hit(EYE, [0, -1, 0], 500)).toBeNull();
	});
	it("meets what is drawn coarser from afar, a little off where that is near by", () => {
		const [near, far] = [drawn(0), drawn(1)];
		let none = 0;
		for (const ray of RAYS) {
			const [a, b] = [near.hit(EYE, ray, 10, true), far.hit(EYE, ray, 10, true)];
			if (!a) none++;
			else expect(Math.abs(a.t - (b?.t ?? 9)) * Math.hypot(...ray)).toBeLessThan(6);
		}
		expect(none).toBeLessThan(40);
	});
});

describe("what was read back of a view", () => {
	const size = { width: 100, height: 100 };
	const flat = (far: number) => ({
		...size,
		depth: new Float32Array(10_000).fill(far),
		studs: (d: number) => d,
	});
	const ray = (x: number, y: number) => [(x - 50) / 100, (50 - y) / 100, -1];
	const up: Vec = [0, 1, 0];
	const spot = (far: number, land: ConstructorParameters<typeof DeepShot>[4], bare = true) =>
		new DeepShot(flat(far), [0, 0, 0], ray, size, land, () => bare).spot(50, 50);

	it("is the water where that is nearer, or is what was read", () => {
		const water = () => ({ t: 40, normal: up, water: true });
		expect(spot(90, water)).toMatchObject({ is: "water", p: [0, 0, -40], n: up });
		expect(spot(40.2, water)).toMatchObject({ is: "water", p: [0, 0, -40] });
		expect(spot(20, water)?.is).toBeUndefined();
		expect(spot(Number.POSITIVE_INFINITY, water)?.is).toBe("water");
	});
	it("is the ground under the water it is seen through, and under the grass on it", () => {
		const bed = () => ({ t: 60, normal: up, water: false, over: 40 });
		expect(spot(40, bed)).toMatchObject({ is: "land", p: [0, 0, -60] });
		const ground = () => ({ t: 60, normal: up, water: false });
		expect(spot(57, ground)).toMatchObject({ is: "land", p: [0, 0, -60] });
		// Something stands before it.
		expect(spot(57, ground, false)?.is).toBeUndefined();
		expect(spot(30, ground)?.is).toBeUndefined();
	});
});

/** A view of land or water that `t` says how far along a ray is. */
function landView(
	eye: Vec,
	at: Vec,
	is: Land,
	to: (d: readonly number[]) => { t: number; n: Vec } | null,
) {
	const view = placeView(eye, at);
	return {
		...view,
		seen: (x, y) => {
			const d = view.ray(x, y);
			const hit = to(d);
			return hit && { p: [0, 1, 2].map((q) => eye[q] + d[q] * hit.t) as Vec, n: hit.n, is };
		},
	} satisfies PlaceView;
}
const places = (points: ArrayLike<number>) =>
	Array.from({ length: points.length / POINT }, (_, i) =>
		[0, 1, 2].map((q) => points[i * POINT + q]),
	);
const wave = (y: number, tall: number) =>
	Array.from({ length: 80 }, (_, i) => [200 + i * 7, y + Math.sin(i / 11) * tall] as const);

describe("a sketched line in 3D", () => {
	it("lies on the water, level and as far as it goes, seen from hardly over it", () => {
		const eye: Vec = [0, 8, 60];
		const view = landView(eye, [0, 4, 0], "water", (d) =>
			d[1] < -1e-4 ? { t: -eye[1] / d[1], n: [0, 1, 0] } : null,
		);
		const hand = new AirHand().from(view);
		for (const line of [hand.draw(wave(520, 40)), hand.draw(wave(470, 10))]) {
			const all = places(line.points);
			expect(all.length).toBeGreaterThan(60);
			for (const [, y] of all) expect(y).toBeCloseTo(0.02, 2);
		}
		expect(planeName(hand.planes.plane as never)).toBe("Water");
		// Straight across it is no less on it.
		const straight = hand.draw(wave(600, 0));
		for (const [, y] of places(straight.points)) expect(y).toBeCloseTo(0.02, 2);
	});

	const slope = (bump: number) => {
		const eye: Vec = [0, 30, 80];
		const tall = (x: number, z: number) => 20 - z * 0.8 + Math.sin(x * 0.12) * bump;
		const to = (d: readonly number[]) => {
			for (let t = 1; t < 400; t += 0.1) {
				const [x, y, z] = [0, 1, 2].map((q) => eye[q] + d[q] * t);
				if (y > tall(x, z)) continue;
				const l = Math.hypot(1, 0.8, Math.cos(x * 0.12) * 0.12 * bump);
				return { t, n: [(-Math.cos(x * 0.12) * 0.12 * bump) / l, 1 / l, 0.8 / l] as Vec };
			}
			return null;
		};
		return { view: landView(eye, [0, 20, 0], "land", to), tall };
	};
	it.each([0, 4])("lies on a steep slope, over its ups and downs of %s studs", (bump) => {
		const { view, tall } = slope(bump);
		const hand = new AirHand().from(view);
		const all = places(hand.draw(wave(420, 60)).points);
		expect(all.length).toBeGreaterThan(60);
		for (const [x, y, z] of all) expect(Math.abs(y - tall(x, z))).toBeLessThan(0.6);
	});
	it("stands on level land where it is drawn straight up from it", () => {
		const eye: Vec = [0, 20, 60];
		const view = landView(eye, [0, 6, 0], "land", (d) =>
			d[1] < -1e-4 ? { t: -eye[1] / d[1], n: [0, 1, 0] } : null,
		);
		const hand = new AirHand().from(view);
		const post = places(hand.line([0, 0, 0], [0, 14, 0]).points);
		expect(post.at(-1)?.[1]).toBeCloseTo(14, 0);
		expect(Math.abs(post.at(-1)?.[2] ?? 9)).toBeLessThan(0.6);
	});
	it("has the grid put anywhere on the slope, and there it stays as the view turns", () => {
		const { view } = slope(0);
		const hand = new AirHand().from(view);
		const { planes } = hand;
		planes.look(view, []);
		const { plane, start } = planes.guess(380, 430, 17);
		expect(start?.is).toBe("land");
		expect(plane?.n[1]).toBeCloseTo(1 / Math.hypot(1, 0.8), 2);
		planes.puts(plane as never, start?.p as Vec);
		planes.look(placeView([60, 40, 60], [0, 20, 0]), []);
		planes.begin(17);
		expect(planes.plane).toMatchObject({ chosen: true, o: start?.p });
		expect(planeName(planes.plane as never)).toBe("Slope");
		const ways = [1, 2, 3].map(() => planes.next(null).n);
		// Across it, level, and the slope again, all through the same place.
		expect(ways.some((n) => n[1] > 0.99)).toBe(true);
		expect(ways.some((n) => Math.abs(n[1]) < 0.01)).toBe(true);
		expect(planes.plane?.o).toEqual(start?.p);
	});
});

describe("in Sculpt", () => {
	const see = camera([0, 26, 60], [0, 6, 0]);
	/** A slope that comes down into water at 0. */
	const tall = (z: number) => -z * 0.5 - 4;
	const N: Vec = [0, 1 / Math.hypot(1, 0.5), 0.5 / Math.hypot(1, 0.5)];
	const land = (eye: readonly number[], d: readonly number[], most: number) => {
		const down = d[1] + d[2] * 0.5;
		const t = down < 0 ? (tall(eye[2]) - eye[1]) / down : Number.POSITIVE_INFINITY;
		const w = d[1] < 0 && !throughWater() ? -eye[1] / d[1] : Number.POSITIVE_INFINITY;
		const least = Math.min(t, w);
		if (!(least > 0 && least < most)) return null;
		return w < t ? { t: w, normal: [0, 1, 0], water: true } : { t, normal: N, water: false };
	};
	const none = Object.fromEntries(
		SCENE_KINDS.map((kind) => [kind, { data: new Float32Array(0), count: 0 }]),
	) as PlaceScene["kinds"];
	let session: ShapesSession;
	let sculpture: Sculpture;
	beforeEach(() => {
		setThroughWater(false);
		clock.now = 1000;
		vi.spyOn(performance, "now").mockImplementation(() => clock.now);
		const host = {
			look: () => see,
			ray: see.ray,
			grid: () => null,
			scene: () => ({ kinds: none, translucent: none }),
			view: () => null,
			canvas: () => ({
				getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 800 }),
			}),
			shot: () => null,
			shapeRows: () => [],
			madeAt: () => -1,
			ground: () => null,
			land,
			water: () => true,
			without: () => undefined,
			stamp: () => "a",
			marked: () => false,
			pointing: () => undefined,
			outline: () => undefined,
			settled: () => undefined,
			capture: () => undefined,
			letGo: () => undefined,
			onStick: () => false,
			redraw: () => undefined,
			snap: () => ({ move: 0, rotate: 0 }),
		} as unknown as ShapesHost;
		sculpture = new Sculpture();
		session = new ShapesSession(sculpture, host, new BrushHand(null));
		session.brushes.take("silk");
	});
	const PEN = { pointerType: "pen" } as const;
	const tap = async (p: Vec) => {
		const [x, y] = see.page(p);
		session.hands.down(event(x, y, { type: "pointerdown", ...PEN }));
		clock.now += 40;
		session.hands.up(event(x, y, { type: "pointerup", buttons: 0, ...PEN }));
		await Promise.resolve();
		session.frame();
		clock.now += 600;
	};
	const strokes = (from: Vec, to: Vec) => {
		const [a, b] = [see.page(from), see.page(to)];
		session.hands.down(event(a[0], a[1], { type: "pointerdown", ...PEN }));
		for (let i = 1; i <= 40; i++) {
			clock.now += 12;
			const at = [0, 1].map((q) => a[q] + ((b[q] - a[q]) * i) / 40);
			session.hands.move(event(at[0], at[1], PEN));
			session.frame();
		}
		session.hands.up(event(b[0], b[1], { type: "pointerup", buttons: 0, ...PEN }));
		session.frame();
	};
	const pts = () => (sculpture.shapes.at(-1) as PathShape).pts.map(({ p }) => p);

	it("lays points that are tapped on the slope, and between them", async () => {
		await tap([-14, tall(-30), -30]);
		await tap([14, tall(-24), -24]);
		await tap([4, tall(-14), -14]);
		expect(sculpture.shapes).toHaveLength(1);
		for (const [, y, z] of pts()) expect(Math.abs(y - tall(z))).toBeLessThan(0.5);
	});
	it("lays a ribbon on the water as it rests, and through it where that is chosen", () => {
		strokes([-16, 0, 8], [16, 0, 14]);
		for (const [, y] of pts()) expect(Math.abs(y)).toBeLessThan(0.3);
		session.throughWater(true);
		strokes([-16, tall(6), 6], [16, tall(12), 12]);
		for (const [, y, z] of pts()) expect(Math.abs(y - tall(z))).toBeLessThan(0.5);
		expect(session.getState().through).toBe(true);
	});
	it("has its grid on the land or the water, and puts it there before it turns it", () => {
		session.grid.set(true);
		const over = (p: Vec) => {
			const [x, y] = see.page(p);
			session.hands.move(event(x, y, { ...PEN, buttons: 0 }));
			session.frame();
		};
		over([0, 0, 10]);
		expect(session.grid.state()?.name).toBe("Water");
		over([0, tall(-30), -30]);
		expect(session.grid.state()).toMatchObject({ name: "Land", put: false });
		session.turnGrid();
		expect(session.grid.state()).toMatchObject({ name: "Slope", put: true });
		// It stays there, whatever the pen is over next.
		over([0, 0, 10]);
		expect(session.grid.state()).toMatchObject({ name: "Slope", put: true });
		session.turnGrid();
		expect(session.grid.state()?.name).not.toBe("Slope");
	});
});
