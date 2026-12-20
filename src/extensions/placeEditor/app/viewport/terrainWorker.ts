/**
 * The place editor's terrain worker: a place's Terrain meshed off the page,
 * a block of chunks at a time, nearest first as the page asks. It holds the
 * grid; the page holds only the blocks it is sent. See `terrain.ts`.
 *
 * Unlike most modules, this one runs when it is loaded: it is the worker's
 * entry point.
 */

/// <reference lib="webworker" />

import { type TerrainBlock, TerrainMesher } from "../../core/terrainBlocks.js";
import { type WaterBlock, WaterMesher } from "../../core/terrainWater.js";

export type TerrainJob =
	| { id: number; type: "grid"; grid: Uint8Array; packed: Uint32Array }
	| { id: number; type: "block"; key: string }
	| { id: number; type: "water"; key: string };

export type TerrainAnswer =
	| {
			id: number;
			type: "grid";
			chunks: number;
			materials: number[];
			blocks: { key: string; at: number[]; chunks: number }[];
			/** The water's blocks, meshed apart (terrainWater.ts). */
			water: { key: string; at: number[]; chunks: number }[];
	  }
	| { id: number; type: "block"; block: TerrainBlock | null }
	| { id: number; type: "water"; water: WaterBlock | null }
	| { id: number; failed: string };

const scope = self as unknown as DedicatedWorkerGlobalScope;
let mesher: TerrainMesher | null = null;
let water: WaterMesher | null = null;

scope.onmessage = (e: MessageEvent<TerrainJob>) => {
	const job = e.data;
	try {
		if (job.type === "grid") {
			mesher = new TerrainMesher(job.grid, job.packed);
			water = new WaterMesher(mesher.source, mesher.cache);
			const answer: TerrainAnswer = {
				id: job.id,
				type: "grid",
				chunks: mesher.chunks,
				materials: mesher.materials(),
				blocks: [...mesher.blocks].map(([key, b]) => ({
					key,
					at: b.at,
					chunks: b.chunks.length / 3,
				})),
				water: water.list(),
			};
			scope.postMessage(answer);
			return;
		}
		if (!mesher) throw new Error("no terrain grid was given");
		if (job.type === "water") {
			const block = water?.mesh(job.key) ?? null;
			const answer: TerrainAnswer = { id: job.id, type: "water", water: block };
			scope.postMessage(answer, block ? [block.vertices.buffer, block.indices.buffer] : []);
			return;
		}
		const block = mesher.mesh(job.key);
		const answer: TerrainAnswer = { id: job.id, type: "block", block };
		scope.postMessage(answer, block ? [block.vertices.buffer, block.indices.buffer] : []);
	} catch (err) {
		const answer: TerrainAnswer = { id: job.id, failed: String(err) };
		scope.postMessage(answer);
	}
};
