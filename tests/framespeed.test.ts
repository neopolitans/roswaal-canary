/**
 * The Tests switches of 1.1.0-rc.32 that make a frame of a place with
 * terrain, water and little Neon cheaper, drawn on Dawn in Cliffside Haven:
 * terrain lit from the grid alone, the shaders without the debugging views,
 * the place held under moving water, and the water built for its switches.
 * Each draws the picture it draws without, a debugging view asked for shows
 * no wrong frame while its shaders build, and what the place is held through
 * lets go at every kind of change. And the depth paths taking turns at rest
 * hold the glow's source. Without an adapter the drawing tests are skipped.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx, walk } from "../src/core/rbx/index.js";
import type { FeatureKey } from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import { drawnBare } from "../src/extensions/placeEditor/app/viewport/renderViews.js";
import {
	DEFAULT_RENDER,
	type RenderMode,
} from "../src/extensions/placeEditor/app/viewport/view.js";
import {
	asBare,
	cloudShaded,
	isBare,
	LIT_CLOUD_SHADE,
	LIT_GRID_ONCE,
	LIT_WEATHER,
	weathered,
	withPast,
} from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import { readLighting } from "../src/extensions/placeEditor/core/lighting.js";
import { buildPlaceScene } from "../src/extensions/placeEditor/core/scene.js";
import {
	packTerrainLook,
	TerrainMesher,
	terrainLooks,
} from "../src/extensions/placeEditor/core/terrainScene.js";
import { WaterMesher, waterLook } from "../src/extensions/placeEditor/core/terrainWater.js";
import { asBrowser, type Camera, found, viewOf } from "./sketchView.js";

const HAVEN = path.join(import.meta.dirname, "..", "examples", "cliffside-haven", "place.rbxl");
const SIZE: [number, number] = [640, 400];

/** Cliffside Haven: its parts, its terrain and water meshed whole, and its lighting without a Sky's images. */
function haven() {
	const doc = readRbx(new Uint8Array(readFileSync(HAVEN)));
	const { order } = outlinePlace(doc);
	const index = new Map(order.map((inst, i) => [inst, i]));
	const workspace = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;
	const scene = buildPlaceScene(workspace, (i) => index.get(i));
	const terrain = [...walk(doc.roots)].find((i) => i.className === "Terrain") as RbxInstance;
	const bytes = (name: string) => terrain.props.get(name)?.value as Uint8Array;
	const looks = terrainLooks(bytes("MaterialColors"), bytes("Materials"));
	const solid = new TerrainMesher(bytes("SmoothGrid"), Uint32Array.from(looks, packTerrainLook));
	const blocks = [...solid.blocks.keys()].flatMap((k) => solid.mesh(k) ?? []);
	const mesher = new WaterMesher(solid.source, solid.cache);
	const water = [...mesher.blocks.keys()].flatMap((k) => mesher.mesh(k) ?? []);
	const lighting = doc.roots.find((r) => r.className === "Lighting") as RbxInstance;
	lighting.children = lighting.children.filter(
		(c) => c.className !== "Sky" && c.className !== "DepthOfFieldEffect",
	);
	return { scene, blocks, water, look: waterLook(terrain), lighting: readLighting(doc) };
}

const FOV_Y = (70 * Math.PI) / 180;
const looking = (eye: number[], at: number[]): Camera => ({
	eye,
	at,
	near: 0.1,
	far: 20000,
	fovY: FOV_Y,
});
/** The house from over the valley, ground round it lit and unlit; and the garden's pond. */
const HOUSE = looking([-14, 110, 235], [-14, 80, 142]);
const POND = looking([49.4, 92.6, 176.8], [55, 78, 200]);
/** The lantern, its Neon in view. */
const LANTERN = looking([40, 95, 170], [46.6, 93.2, 179.4]);

/** How many bytes of two frames differ by more than `past`. */
function differ(a: Uint8Array, b: Uint8Array, past = 0): number {
	let n = 0;
	for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > past) n++;
	return n;
}

describe("a lit key without the debugging views", () => {
	it("keeps its switches, its shadows and its weather, and goes back to what it was", () => {
		for (const bits of [0b1011, LIT_GRID_ONCE | 0b1011])
			for (const past of [0, LIT_CLOUD_SHADE, LIT_WEATHER, LIT_CLOUD_SHADE + LIT_WEATHER]) {
				const key = withPast(bits, past);
				const bare = asBare(key, true);
				expect([isBare(key), isBare(bare)]).toEqual([false, true]);
				expect(bare >>> 0).toBe(bits >>> 0);
				expect([cloudShaded(bare), weathered(bare)]).toEqual([cloudShaded(key), weathered(key)]);
				expect(asBare(bare, false)).toBe(key);
				expect(asBare(bare, true)).toBe(bare);
			}
	});

	it("is for the views no lit shader draws alone", () => {
		const bare: RenderMode[] = ["lit", "wireframe", "glowArea", "glow"];
		for (const mode of bare) expect(drawnBare(mode)).toBe(true);
		for (const mode of ["cost", "lights", "overdraw", "sunMaps", "skyPath", "reflections", "haze"])
			expect(drawnBare(mode as RenderMode)).toBe(false);
	});
});

describe.skipIf(!found)("the frame speed switches in Cliffside Haven", () => {
	let back = () => undefined as void;
	const place = found ? haven() : null;
	beforeAll(() => {
		back = asBrowser();
	});
	afterAll(() => back());

	/** A view of the place, its waves at one moment: `frame` once all is built, `on` the switches on. */
	async function open() {
		if (!place) throw new Error("no adapter");
		const v = await viewOf(...SIZE, place.scene, 21);
		v.view.setTerrain(place.blocks);
		v.view.setWaterLook(place.look);
		v.inner.water.clock = 7;
		v.view.setWater(place.water);
		v.view.setLightGrid(4);
		const setRender = (keys: FeatureKey[], mode: RenderMode = "lit") =>
			v.view.setRender({
				...DEFAULT_RENDER,
				mode,
				features: { ...v.features, ...Object.fromEntries(keys.map((k) => [k, true])) },
			});
		/** The view drawn until its maps, its light grid and its pipelines are done, its settings left as they are. */
		const frameAs = async (camera: Camera) => {
			for (let still = 0, i = 0; still < 14 && i < 3000; i++) {
				await v.draw(camera);
				await v.view.pipelinesReady();
				still = v.inner.building.size > 0 || v.view.lightGridFilling() ? 0 : still + 1;
				await new Promise((r) => setTimeout(r, 5));
			}
		};
		const frame = async (camera: Camera) => {
			await v.frame(place.lighting, camera);
			await frameAs(camera);
			return v.read();
		};
		/** `n` more frames from `camera`, still or not, the last read back. */
		const more = async (camera: Camera, n: number, still: boolean) => {
			for (let i = 0; i < n; i++) {
				v.view.draw(camera, still);
				await v.view.settled();
			}
			return v.read();
		};
		return { ...v, place, setRender, frame, frameAs, more };
	}

	it("draw the pictures they draw without, alone and together", async () => {
		const v = await open();
		const sets: FeatureKey[][] = [
			["terrainGridTest"],
			["bareShadersTest"],
			["restWaterTest"],
			["waterSwitchesTest"],
			["terrainGridTest", "bareShadersTest", "restWaterTest", "waterSwitchesTest"],
		];
		for (const camera of [HOUSE, POND]) {
			v.setRender([]);
			const plain = await v.frame(camera);
			expect(
				differ(
					plain,
					plain.map(() => 0),
				),
			).toBeGreaterThan(SIZE[0] * SIZE[1]);
			for (const keys of sets) {
				v.setRender(keys);
				await v.frame(camera);
				// At rest, as the place is held.
				const shown = await v.more(camera, 4, true);
				// The composite a held place is laid by rounds a value by one; the
				// water's shadow edges are the parts' own (simpleSunShadows).
				const water = keys.includes("waterSwitchesTest");
				expect(differ(plain, shown, water ? 8 : 1)).toBeLessThan(water ? 200 : 1);
			}
		}
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
	}, 900_000);

	it("draw terrain no light reaches with no light code, and the rest from the grid", async () => {
		const v = await open();
		v.setRender(["terrainGridTest"]);
		await v.frame(HOUSE);
		const drawn = new Map<string, number>();
		const { solids, setLit } = v.inner;
		let pipe: unknown = null;
		v.inner.setLit = (pass: unknown, p: unknown) => {
			pipe = p;
			return setLit.call(v.inner, pass, p);
		};
		v.inner.solids = (pass: unknown, draws: unknown[], ...rest: unknown[]) => {
			if (draws?.some((d) => v.inner.terrainOwn.has(d)))
				for (const [key, pair] of v.inner.terrainPairs)
					if (pair && (pair.solid === pipe || pair.solidWrite === pipe)) {
						const lights = (key & 0xe00) !== 0;
						const which = !lights ? "dark" : key & (1 << 27) ? "grid" : "whole";
						drawn.set(which, (drawn.get(which) ?? 0) + draws.length);
					}
			return solids.call(v.inner, pass, draws, ...rest);
		};
		await v.draw(HOUSE);
		expect(drawn.get("dark")).toBeGreaterThan(0);
		expect(drawn.get("grid")).toBeGreaterThan(0);
		expect(drawn.get("whole")).toBeUndefined();
		v.view.destroy();
	}, 600_000);

	it("show no wrong frame while a debugging view's shaders build", async () => {
		const v = await open();
		const on: FeatureKey[] = ["bareShadersTest", "terrainGridTest", "waterSwitchesTest"];
		const modes: RenderMode[] = ["haze", "skyPath"];
		const want = new Map<RenderMode, Uint8Array>();
		for (const mode of modes) {
			v.setRender([], mode);
			want.set(mode, await v.frame(HOUSE));
		}
		for (const mode of modes) {
			// A view of its own, so nothing with the views is built in it yet.
			const own = await open();
			own.setRender(on);
			const lit = await own.frame(HOUSE);
			own.setRender(on, mode);
			let seen = 0;
			const asked = want.get(mode) as Uint8Array;
			for (let i = 0; i < 4000 && seen < 3; i++) {
				const shown = await own.more(HOUSE, 1, i % 2 === 0);
				if (differ(shown, asked, 8) < 200) seen++;
				// Else the picture before, whole.
				else expect(differ(shown, lit, 8)).toBeLessThan(200);
				await new Promise((r) => setTimeout(r, 2));
			}
			expect(seen).toBe(3);
			// And back, at once, by shaders that draw both.
			own.setRender(on);
			expect(differ(await own.more(HOUSE, 1, false), lit, 8)).toBeLessThan(200);
			expect(own.view.gpuErrors()).toEqual([]);
			own.view.destroy();
		}
		v.view.destroy();
	}, 900_000);

	it("hold the place under moving water, and let it go at every kind of change", async () => {
		const v = await open();
		v.setRender(["restWaterTest"]);
		const shown = await v.frame(POND);
		const heldIn = async (n: number) => {
			const was = v.view.redraws().placesHeld ?? 0;
			await v.more(POND, n, true);
			return (v.view.redraws().placesHeld ?? 0) - was;
		};
		// The first still frame keeps it, the rest take it.
		expect(await heldIn(4)).toBe(3);
		// The waves go on over it: the held frame as one drawn whole then.
		v.inner.water.clock = 9.5;
		const waves = await v.more(POND, 1, true);
		expect(differ(waves, shown)).toBeGreaterThan(0);
		expect(differ(waves, await v.more(POND, 1, false), 1)).toBe(0);
		const { view, inner, place: p } = v;
		const lit = inner.lighting;
		const [a, b, c] = lit.sun;
		const changes: [string, () => void][] = [
			["the sun", () => view.setLighting({ ...lit, sun: [-a, b, -c] })],
			["the lights", () => view.setScene({ ...p.scene, lights: undefined })],
			["the parts", () => view.setScene({ ...p.scene, kinds: p.scene.translucent })],
			["the parts back", () => view.setScene(p.scene)],
			["the ground", () => view.setTerrain(p.blocks.slice(1))],
			["the ground back", () => view.setTerrain(p.blocks)],
			["the water", () => view.setWater([])],
			["the water back", () => view.setWater(p.water)],
			["its look", () => view.setWaterLook({ ...p.look, transparency: 0 })],
			["a switch", () => v.setRender(["restWaterTest", "matTextures"])],
		];
		for (const [name, change] of changes) {
			await heldIn(2);
			change();
			// Even a still frame straight after, which the editor never asks for, is drawn whole.
			const was = view.redraws().placesHeld ?? 0;
			await v.more(POND, 1, true);
			expect(`${name}: ${(view.redraws().placesHeld ?? 0) - was} held`).toBe(`${name}: 0 held`);
			await v.frameAs(POND);
			// Settled, held again where water still moves, and as drawn whole.
			expect(`${name}: ${(await heldIn(3)) > 0}`).toBe(`${name}: ${inner.water.on}`);
			const held = await v.read();
			const whole = await v.more(POND, 1, false);
			expect(`${name}: ${differ(held, whole, 1)}`).toBe(`${name}: 0`);
		}
		// Off: the pictures kept for it are given back.
		v.setRender([]);
		expect(inner.placeKept).toBeNull();
		expect(await heldIn(4)).toBe(0);
		expect(view.gpuErrors()).toEqual([]);
		view.destroy();
	}, 900_000);

	it("hold the glow's source while the depth paths take turns to be timed", async () => {
		const v = await open();
		v.setRender([]);
		await v.frame(LANTERN);
		await v.more(LANTERN, 2, true);
		const drawnIn = async (measuring: boolean) => {
			const was = v.view.redraws().glowSources ?? 0;
			for (let i = 0; i < 10; i++) {
				const p = i % 2 ? "lean" : "full";
				v.view.setDepthPath(p, p, { measuring });
				await v.more(LANTERN, 1, true);
			}
			return (v.view.redraws().glowSources ?? 0) - was;
		};
		expect(await drawnIn(false)).toBe(10);
		expect(await drawnIn(true)).toBe(0);
		v.view.destroy();
	}, 600_000);

	it("draw the ground by pipelines of its own under rain turned on once it is drawn", async () => {
		const v = await open();
		v.setRender([]);
		await v.frame(HOUSE);
		const keys = () => {
			const built = [...(v.inner.terrainPairs as Map<number, unknown>)].filter(([, pair]) => pair);
			return built.map(([key]) => weathered(key));
		};
		expect(keys()).toEqual([false]);
		const lit = v.inner.lighting;
		const rain = {
			precipitation: "Rain",
			intensity: 1,
			colour: [1, 1, 1],
			wind: "Preview",
			slant: [0, 0],
			wetness: 1,
			snowCover: 0,
			splashes: false,
			edgeDrips: false,
			dripAmount: 0,
			globalWind: [0, 0],
		};
		v.view.setLighting({ ...lit, weather: rain } as unknown as Parameters<
			typeof v.view.setLighting
		>[0]);
		await v.frameAs(HOUSE);
		expect(keys()).toEqual([false, true]);
		expect(v.view.gpuErrors()).toEqual([]);
		v.view.destroy();
	}, 600_000);
});
