/**
 * The place editor's terrain worker: a place's Terrain meshed off the page,
 * a node at a time at the level of detail the page asks for, nearest first
 * as it asks. It holds the grid and its coarser levels' samples
 * (terrainLod.ts); the page holds only the nodes it is sent. See `terrain.ts`.
 *
 * Unlike most modules, this one runs when it is loaded: it is the worker's
 * entry point.
 */

/// <reference lib="webworker" />

import { listLevels, type TerrainBlock, TerrainMesher } from "../../core/terrainBlocks.js";

export type TerrainJob =
	| { id: number; type: "grid"; grid: Uint8Array; packed: Uint32Array }
	| { id: number; type: "block"; key: string }
	| { id: number; type: "fill"; chunks: number[] };

/** Each level's nodes: x, y, z and chunks, four numbers a node. */
export type LevelLists = Int32Array[];

export type TerrainAnswer =
	| {
			id: number;
			type: "grid";
			chunks: number;
			materials: number[];
			levels: LevelLists;
	  }
	| { id: number; type: "block"; block: TerrainBlock | null }
	| { id: number; type: "fill"; chunks: number[]; fills: (Uint8Array | number)[] }
	| { id: number; failed: string };

const scope = self as unknown as DedicatedWorkerGlobalScope;
let mesher: TerrainMesher | null = null;

scope.onmessage = (e: MessageEvent<TerrainJob>) => {
	const job = e.data;
	try {
		if (job.type === "grid") {
			mesher = new TerrainMesher(job.grid, job.packed);
			const answer: TerrainAnswer = {
				id: job.id,
				type: "grid",
				chunks: mesher.chunks,
				materials: mesher.materials(),
				levels: listLevels(mesher),
			};
			scope.postMessage(
				answer,
				answer.levels.map((l) => l.buffer),
			);
			return;
		}
		if (!mesher) throw new Error("no terrain grid was given");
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
