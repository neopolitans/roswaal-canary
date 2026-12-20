/**
 * Terrain into the view (app/viewport/terrain.ts): the blocks nearest the
 * camera within the triangle budget, chosen again as the camera moves on,
 * and nothing asked for or meshed again while the scene's key stands. Run
 * on the page's mesher, as where there is no worker.
 */

import { readFileSync } from "node:fs";
import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { readRbx, walk } from "../src/core/rbx/index.js";

import { AIR } from "../src/core/rbx/terrain.js";
import {
	type BlockInfo,
	blocksWithin,
	TerrainLoader,
	type TerrainState,
} from "../src/extensions/placeEditor/app/viewport/terrain.js";
import type { TerrainBlock, TerrainData } from "../src/extensions/placeEditor/core/terrainScene.js";
import { ApiSession } from "../src/server/routes.js";
import { gridOf } from "./terrainGrids.js";

const FIXTURE = path.join(import.meta.dirname, "fixtures", "terrain-region.rbxl");

const info = (key: string, centre: number[], chunks = 1): BlockInfo => ({
	key,
	centre: centre as [number, number, number],
	chunks,
});

describe("choosing the blocks", () => {
	const row = [0, 1, 2, 3, 4].map((i) => info(`b${i}`, [i * 256, 0, 0]));

	it("takes the nearest first, while they fit the budget", () => {
		const known = new Map(row.map((b) => [b.key, 1000]));
		expect(blocksWithin(row, [0, 0, 0], 2500, known).map((b) => b.key)).toEqual(["b0", "b1"]);
		expect(blocksWithin(row, [1024, 0, 0], 2500, known).map((b) => b.key)).toEqual(["b4", "b3"]);
		expect(blocksWithin(row, [0, 0, 0], 1e9, known)).toHaveLength(5);
	});

	it("always draws the nearest, even past the budget", () => {
		expect(blocksWithin(row, [0, 0, 0], 10, new Map([["b0", 5000]])).map((b) => b.key)).toEqual([
			"b0",
		]);
	});

	it("guesses a block's triangles from those meshed so far", () => {
		// b0 meshed at 300 a chunk: the rest guessed at that, not the default.
		const known = new Map([["b0", 300]]);
		expect(blocksWithin(row, [0, 0, 0], 1000, known).map((b) => b.key)).toEqual(["b0", "b1", "b2"]);
	});
});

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

	it("draws the nearest blocks within a small budget, says so, and follows the camera", async () => {
		const big = loader(1e9);
		big.l.show(summary, "s", [0, 0, 0]);
		await big.settle();
		const all = big.given.at(-1)!;
		const per = Math.max(...all.map((b) => b.triangles));
		const t = loader(per * 1.5);
		t.l.show(summary, "s", [0, 0, 0]);
		await t.settle();
		const near = t.given.at(-1)!;
		expect(near.length).toBeLessThan(all.length);
		expect(near.map((b) => b.origin[0])).toContain(0);
		expect(t.l.now()).toMatchObject({ overBudget: true, busy: false });
		// The camera at the far end: the blocks there drawn, those left behind let go.
		t.l.look([1000, 0, 0]);
		await t.settle();
		for (let i = 0; i < 50 && !t.given.at(-1)!.some((b) => b.origin[0] === 768); i++)
			await new Promise((r) => setTimeout(r, 10));
		const far = t.given.at(-1)!;
		expect(far.map((b) => b.origin[0])).toContain(768);
		expect(far.map((b) => b.origin[0])).not.toContain(0);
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
