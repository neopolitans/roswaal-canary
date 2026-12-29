/**
 * Terrain into the view (app/viewport/terrain.ts): the whole ground, the
 * voxels' own near the camera and coarser levels farther off, within the
 * triangle budget, chosen again as the camera moves on without a hole
 * opening, and nothing asked for or meshed again while the scene's key
 * stands. Run on the page's mesher, as where there is no worker.
 */

import { readFileSync } from "node:fs";
import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { readRbx, walk } from "../src/core/rbx/index.js";

import { AIR, WATER } from "../src/core/rbx/terrain.js";
import {
	TerrainLoader,
	type TerrainState,
	terrainAtLevel,
} from "../src/extensions/placeEditor/app/viewport/terrain.js";
import { WaterState } from "../src/extensions/placeEditor/app/viewport/water.js";
import { ancestorKeys } from "../src/extensions/placeEditor/core/terrainLod.js";
import type { TerrainBlock, TerrainData } from "../src/extensions/placeEditor/core/terrainScene.js";
import { WATER_DEFAULT, type WaterBlock } from "../src/extensions/placeEditor/core/terrainWater.js";
import { ApiSession } from "../src/server/routes.js";
import { gridOf } from "./terrainGrids.js";

const FIXTURE = path.join(import.meta.dirname, "fixtures", "terrain-region.rbxl");

/** Hills along x, eight chunks long: each block holds triangles. */
function hills(): TerrainData {
	const grid = gridOf([0, 0, 0], [7, 0, 0], (x, y, z) => {
		const top = 12 + 6 * Math.sin(x / 9) + 4 * Math.cos(z / 7);
		return y < top ? { m: 2 + ((x >> 5) % 3), q: 255 } : { m: AIR, q: 0 };
	});
	return { key: "k", grid, colors: null, materials: null };
}

function loader(budget: number) {
	const given: TerrainBlock[][] = [];
	const states: (TerrainState | null)[] = [];
	let fetched = 0;
	const data = hills();
	const l = new TerrainLoader(
		() => ({ setTerrain: (blocks) => given.push([...blocks]) }),
		async () => {
			fetched++;
			return { ...data, grid: data.grid.slice() };
		},
		(s) => states.push(s),
		budget,
	);
	const settle = async () => {
		for (let i = 0; i < 400 && (l.now()?.busy ?? true); i++)
			await new Promise((r) => setTimeout(r, 5));
	};
	return { l, given, states, settle, fetched: () => fetched };
}

const summary = { key: "k", kind: "voxels" as const, bytes: 1 };

describe("the terrain loader", () => {
	it("knows how far it reaches once read, and nothing of a place with none", async () => {
		const t = loader(1e9);
		expect(t.l.bounds()).toBeNull();
		t.l.show(summary, "s1", [0, 0, 0]);
		await t.settle();
		const { low, high } = t.l.bounds()!;
		for (let a = 0; a < 3; a++) expect(high[a] - low[a]).toBeGreaterThan(0);
		t.l.show(undefined, "s2", [0, 0, 0]);
		expect(t.l.bounds()).toBeNull();
	});

	it("draws everything within a large budget, and asks once while the key stands", async () => {
		const t = loader(1e9);
		t.l.show(summary, "s1", [0, 0, 0]);
		await t.settle();
		const last = t.given.at(-1)!;
		const state = t.l.now()!;
		expect(state).toMatchObject({ overBudget: false, busy: false });
		expect(state.blocks).toBeGreaterThanOrEqual(4);
		expect(last).toHaveLength(state.drawn);
		expect(last.length).toBeGreaterThanOrEqual(4);
		// An edit elsewhere: the same key, nothing asked or meshed.
		const shown = t.given.length;
		t.l.show(summary, "s2", [0, 0, 0]);
		await t.settle();
		expect(t.fetched()).toBe(1);
		expect(t.given.length).toBe(shown);
	});

	it("draws the ground near the camera finest, farther coarser, and follows it whole", async () => {
		const t = loader(1e9);
		t.l.show(summary, "s", [0, 40, 0]);
		await t.settle();
		const level = (blocks: TerrainBlock[], x: number) =>
			blocks.find((b) => b.min[0] <= x && b.max[0] >= x)?.level;
		const first = t.given.at(-1)!;
		expect(level(first, 10)).toBe(0);
		expect(level(first, 1000)).toBeGreaterThan(0);
		// Each chunk of the hills is drawn, as itself or under a coarser node.
		const hillChunks = [0, 1, 2, 3, 4, 5, 6, 7].map((x) => `${x},0,0`);
		const covered = (keys: string[]) => {
			const set = new Set(keys);
			return hillChunks.every((k) => [k, ...ancestorKeys(k)].some((a) => set.has(a)));
		};
		expect(covered(first.map((b) => b.key))).toBe(true);
		// The camera at the far end: the ground there finest, never a hole meanwhile.
		const from = t.given.length;
		t.l.look([1000, 40, 0]);
		await t.settle();
		for (let i = 0; i < 100 && level(t.given.at(-1)!, 1000) !== 0; i++)
			await new Promise((r) => setTimeout(r, 10));
		const far = t.given.at(-1)!;
		expect(level(far, 1000)).toBe(0);
		expect(level(far, 10)).toBeGreaterThan(0);
		for (const given of t.given.slice(from)) expect(covered(given.map((b) => b.key))).toBe(true);
		expect(t.l.now()).toMatchObject({ overBudget: false, busy: false });
	});

	it("gives the view nothing where only nodes with no surface come and go", async () => {
		// Solid through the lower chunks: their nodes are chosen, and hold no surface.
		const grid = gridOf([0, -3, 0], [7, 0, 0], (x, y, z) =>
			y < 12 + 6 * Math.sin(x / 9) + 4 * Math.cos(z / 7) ? { m: 2, q: 255 } : { m: AIR, q: 0 },
		);
		const given: { keys: string; swap: boolean | undefined }[] = [];
		const l = new TerrainLoader(
			() => ({
				setTerrain: (blocks, swap) => given.push({ keys: blocks.map((b) => b.key).join(), swap }),
			}),
			async () => ({ key: "k", grid: grid.slice(), colors: null, materials: null }),
			() => undefined,
			1e9,
		);
		const settle = async () => {
			for (let i = 0; i < 400 && (l.now()?.busy ?? true); i++)
				await new Promise((r) => setTimeout(r, 5));
			await new Promise((r) => setTimeout(r, 40));
		};
		l.show(summary, "s", [0, 40, 0]);
		await settle();
		const from = given.length;
		for (const x of [120, 260, 400, 640, 900, 500, 0]) {
			l.look([x, 40, 0]);
			await settle();
		}
		const later = given.slice(from);
		expect(later.length).toBeGreaterThan(2);
		for (const [i, g] of later.entries()) {
			expect(g.swap).toBe(true);
			expect(g.keys).not.toBe(given[from + i - 1].keys);
		}
	});

	it("draws finer ground farther out at Levels 22 to 25, and as it was to Level 21", async () => {
		expect(terrainAtLevel(1)).toEqual(terrainAtLevel(21));
		expect(terrainAtLevel(21)).toEqual({ reach: 1.5, scale: 1 });
		expect(terrainAtLevel(25)).toEqual({ reach: 2.5, scale: 2.5 });
		const t = loader(1e9);
		t.l.show(summary, "s", [0, 40, 0]);
		await t.settle();
		// How far from the camera the voxels' own level is drawn, and how many nodes in all.
		const finest = (blocks: TerrainBlock[]) =>
			Math.max(...blocks.filter((b) => b.level === 0).map((b) => b.max[0]));
		const at21 = t.given.at(-1)!;
		t.l.setDetail(terrainAtLevel(25));
		await t.settle();
		const at25 = t.given.at(-1)!;
		const said = `finest to x ${finest(at21)} at 21, ${finest(at25)} at 25`;
		expect(finest(at25), said).toBeGreaterThan(finest(at21));
		t.l.setDetail(terrainAtLevel(21));
		await t.settle();
		expect(finest(t.given.at(-1)!), said).toBe(finest(at21));
	});

	it("draws the nearest within a budget too small for the whole, and says so", async () => {
		const t = loader(10);
		t.l.show(summary, "s", [0, 40, 0]);
		await t.settle();
		expect(t.given.at(-1)!.length).toBeGreaterThan(0);
		expect(t.l.now()).toMatchObject({ overBudget: true, busy: false });
	});

	it("draws water in levels of detail too, each node once, within its budget", async () => {
		// A sea 8 chunks a side, 64 studs deep over rock.
		const grid = gridOf([0, 0, 0], [7, 0, 7], (_x, y) =>
			y < 4 ? { m: 2, q: 255 } : y < 20 ? { m: WATER, q: 255 } : { m: AIR, q: 0 },
		);
		const water: WaterBlock[][] = [];
		const l = new TerrainLoader(
			() => ({ setTerrain: () => undefined, setWater: (b) => water.push([...b]) }),
			async () => ({ key: "w", grid: grid.slice(), colors: null, materials: null }),
			() => undefined,
			1e9,
			320,
			192e6,
			6000,
		);
		l.show(summary, "s", [64, 120, 64]);
		for (let i = 0; i < 400 && (l.now()?.busy ?? true); i++)
			await new Promise((r) => setTimeout(r, 5));
		// Till the water stands still: given the same for a while.
		for (let i = 0, still = 0; i < 300 && still < 20; i++) {
			const n = water.length;
			await new Promise((r) => setTimeout(r, 10));
			still = water.length === n && n > 0 ? still + 1 : 0;
		}
		const last = water.at(-1)!;
		const keys = last.map((b) => b.key);
		// Finest by the camera, coarser off: more than one level.
		expect(new Set(last.map((b) => b.level)).size).toBeGreaterThan(1);
		expect(
			last.find((b) => b.min[0] <= 64 && b.max[0] >= 64 && b.min[2] <= 64 && b.max[2] >= 64)?.level,
		).toBe(0);
		// No node drawn with one over it.
		const set = new Set(keys);
		for (const k of keys) for (const up of ancestorKeys(k)) expect(set.has(up)).toBe(false);
		const w = l.now()!.water!;
		expect(w.triangles).toBeLessThanOrEqual(6000);
		expect(w.drawn).toBe(last.length);
	});

	it("has a view tell the sea from what lies under its bed, in each grid it is given", async () => {
		// A sea over a bed of rock four voxels thick, with nothing below; then the sea drained, and a lake under it.
		const sea = gridOf([0, 0, 0], [1, 0, 1], (_x, y) =>
			y < 8 ? { m: AIR, q: 0 } : { m: y < 12 ? 2 : y < 28 ? WATER : AIR, q: y < 28 ? 255 : 0 },
		);
		const drained = gridOf([0, 0, 0], [1, 0, 1], (_x, y) =>
			y < 8 ? { m: WATER, q: 255 } : y < 12 ? { m: 2, q: 255 } : { m: AIR, q: 0 },
		);
		const water = new WaterState();
		const view = {
			setTerrain: () => undefined,
			setWater: (b: readonly WaterBlock[]) => water.setBlocks(b),
			setWaterMap: (m: Parameters<WaterState["setMap"]>[0]) => water.setMap(m),
			setWaterLook: () => {
				water.look = WATER_DEFAULT;
			},
		};
		let grid = sea;
		const l = new TerrainLoader(
			() => view,
			async () => ({ key: "", grid: grid.slice(), colors: null, materials: null }),
			() => undefined,
			1e9,
		);
		const shown = async (key: string) => {
			l.show({ key, kind: "voxels", bytes: 1, water: WATER_DEFAULT }, "s", [64, 60, 64]);
			for (let i = 0; i < 400 && ((l.now()?.busy ?? true) || !water.on); i++)
				await new Promise((r) => setTimeout(r, 5));
		};
		const [below, bed, within] = [
			[64, 20, 64],
			[64, 40, 64],
			[64, 80, 64],
		];
		await shown("sea");
		expect([below, bed, within].map((e) => water.isUnder(e))).toEqual([false, false, true]);
		// A view with something else in it, and the place shown again.
		l.hideFrom(view);
		expect(water.isUnder(within)).toBe(false);
		l.reshow();
		expect([below, bed, within].map((e) => water.isUnder(e))).toEqual([false, false, true]);
		grid = drained;
		await shown("drained");
		expect([below, bed, within].map((e) => water.isUnder(e))).toEqual([true, false, false]);
		l.stop();
		expect(water.isUnder(below)).toBe(false);
	});

	it("draws nothing for Expanded Terrain, and says why", () => {
		const t = loader(1e9);
		t.l.show({ key: "x", kind: "expanded", bytes: 3 }, "s", [0, 0, 0]);
		expect(t.l.now()?.kind).toBe("expanded");
		expect(t.fetched()).toBe(0);
	});
});

describe("the terrain route", () => {
	let root: string | undefined;
	afterEach(async () => {
		if (root) await rm(root, { recursive: true, force: true });
		root = undefined;
	});

	it("names the grid in the scene by key, and sends it once asked", async () => {
		root = await mkdtemp(path.join(os.tmpdir(), "roswaal-terrain-"));
		await writeFile(path.join(root, "roswaal.json"), JSON.stringify({ schemaVersion: 1 }));
		await copyFile(FIXTURE, path.join(root, "place.rbxl"));
		const session = new ApiSession({});
		await session.openAt(root);
		const tree = (await session.handle("GET", "/place")) as { stamp: string };
		const scene = (await session.handle("GET", "/place/scene", {
			query: { stamp: tree.stamp },
		})) as { terrain?: { key: string; kind: string } };
		expect(scene.terrain?.kind).toBe("voxels");
		const answer = (await session.handle("GET", "/place/terrain", {
			query: { stamp: tree.stamp },
		})) as { terrain: TerrainData };
		expect(answer.terrain.key).toBe(scene.terrain?.key);
		const doc = readRbx(new Uint8Array(readFileSync(FIXTURE)));
		const grid = [...walk(doc.roots)]
			.find((i) => i.className === "Terrain")
			?.props.get("SmoothGrid")?.value as Uint8Array;
		expect(Buffer.from(answer.terrain.grid).equals(Buffer.from(grid))).toBe(true);
		expect(answer.terrain.colors?.length).toBe(69);
		await expect(
			session.handle("GET", "/place/terrain", { query: { stamp: "old" } }),
		).rejects.toThrow(/changed/);
	});
});
