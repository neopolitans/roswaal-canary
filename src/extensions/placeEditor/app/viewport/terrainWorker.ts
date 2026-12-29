/**
 * The place editor's terrain worker: a place's Terrain meshed off the page,
 * a node at a time at the level of detail the page asks for, nearest first
 * as it asks, and its water the same way. It holds the grid and its coarser
 * levels' samples (terrainLod.ts); the page holds only the nodes it is sent.
 * See `terrain.ts`.
 *
 * Unlike most modules, this one runs when it is loaded: it is the worker's
 * entry point.
 */

/// <reference lib="webworker" />

import { listLevels, type TerrainBlock, TerrainMesher } from "../../core/terrainBlocks.js";
import { type WaterBlock, WaterMesher } from "../../core/terrainWater.js";
import { type WaterMap, waterMap } from "../../core/waterMap.js";

export type TerrainJob =
	| { id: number; type: "grid"; grid: Uint8Array; packed: Uint32Array }
	| { id: number; type: "block"; key: string }
	| { id: number; type: "fill"; chunks: number[] }
	| { id: number; type: "water"; key: string }
	| { id: number; type: "held" };

/** Each level's nodes: x, y, z and chunks, four numbers a node. */
export type LevelLists = Int32Array[];

export type TerrainAnswer =
	| {
			id: number;
			type: "grid";
			chunks: number;
			materials: number[];
			levels: LevelLists;
			/** The water's nodes by level, meshed apart (terrainWater.ts): as `levels`. */
			water: LevelLists;
			/** Where the water is, for the page to know when the eye is in it (waterMap.ts); null with none. */
			waterMap: WaterMap | null;
	  }
	| { id: number; type: "block"; block: TerrainBlock | null }
	| { id: number; type: "fill"; chunks: number[]; fills: (Uint8Array | number)[] }
	| { id: number; type: "water"; water: WaterBlock | null }
	/** How many bytes it holds to mesh from. */
	| { id: number; type: "held"; bytes: number }
	| { id: number; failed: string };

const scope = self as unknown as DedicatedWorkerGlobalScope;
let mesher: TerrainMesher | null = null;
let water: WaterMesher | null = null;

scope.onmessage = (e: MessageEvent<TerrainJob>) => {
	const job = e.data;
	try {
		if (job.type === "grid") {
			mesher = new TerrainMesher(job.grid, job.packed);
			water = new WaterMesher(mesher.source, mesher.cache, mesher.pyramid);
			const map = waterMap(mesher.source, water.states);
			const answer: TerrainAnswer = {
				id: job.id,
				type: "grid",
				chunks: mesher.chunks,
				materials: mesher.materials(),
				levels: listLevels(mesher),
				water: water.list(),
				waterMap: map,
			};
			scope.postMessage(answer, [
				...answer.levels.map((l) => l.buffer),
				...answer.water.map((l) => l.buffer),
				...(map ? [map.chunks, map.first, map.starts, map.kinds].map((a) => a.buffer) : []),
			]);
			return;
		}
		if (job.type === "held") {
			const bytes = (mesher?.bytes ?? 0) + (water?.pyramidBytes ?? 0);
			scope.postMessage({ id: job.id, type: "held", bytes } satisfies TerrainAnswer);
			return;
		}
		if (!mesher) throw new Error("no terrain grid was given");
		if (job.type === "water") {
			const block = water?.mesh(job.key) ?? null;
			const answer: TerrainAnswer = { id: job.id, type: "water", water: block };
			scope.postMessage(
				answer,
				block ? [block.vertices.buffer, block.indices.buffer, block.border.buffer] : [],
			);
			return;
		}
		if (job.type === "fill") {
			const fills: (Uint8Array | number)[] = [];
			for (let i = 0; i < job.chunks.length; i += 3)
				fills.push(mesher.fill(job.chunks[i], job.chunks[i + 1], job.chunks[i + 2]));
			const answer: TerrainAnswer = { id: job.id, type: "fill", chunks: job.chunks, fills };
			scope.postMessage(
				answer,
				fills.flatMap((f) => (typeof f === "number" ? [] : [f.buffer])),
			);
			return;
		}
		const block = mesher.mesh(job.key);
		const answer: TerrainAnswer = { id: job.id, type: "block", block };
		scope.postMessage(
			answer,
			block ? [block.vertices.buffer, block.blend.buffer, block.indices.buffer] : [],
		);
	} catch (err) {
		const answer: TerrainAnswer = { id: job.id, failed: String(err) };
		scope.postMessage(answer);
	}
};
