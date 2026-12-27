/**
 * Terrain's coarser levels of detail: the same surface net (terrainMesh.ts)
 * run over a coarser grid, each level's voxels twice the side of the one
 * below, up to 32 times a voxel's own. Far off, a level's triangles are a
 * quarter of the one below's for the same ground.
 *
 * A coarser voxel is the eight below it averaged: its occupancy their mean
 * (a box filter, nothing else), its material the one most of them show at
 * the surface (a voxel with any solid in it, with a neighbour that has none),
 * else the one most of them hold. Each chunk's levels are worked out once,
 * from its own voxels, the first time a coarse level needs it; the finest
 * of them (16 a side) are kept only a while, the rest (8 a side and less,
 * about a kilobyte a chunk) for the grid's life. The meshing itself is the
 * chunk's: one pass of linear interpolation, no table of shapes, nothing
 * moved afterwards.
 *
 * A level's draws are nodes, each one of its chunks (32 of its voxels a
 * side): a node of level 0 is a chunk of the grid's, one of level L covers
 * 2^L of them a side.
 * Which level is drawn where is chosen by the view (terrain.ts's
 * `lodNodes`); where two levels meet, each node's open edges hang a skirt
 * into the ground (packBlock), which hides the crack between them.
 */

import { AIR, CHUNK_SIZE, VOXEL_STUDS, WATER } from "../../../core/rbx/terrain.js";
import {
	type ChunkCache,
	type ChunkMesh,
	chunkKey,
	chunkState,
	meshChunk,
	meshWindow,
	type TerrainSource,
	WINDOW,
} from "./terrainMesh.js";

/** Levels: 0 the voxels' own, then each twice the side of the one below, to 32 times. */
export const LOD_LEVELS = 6;
/**
 * A node's chunks a side, at its own level: one. Nodes of two chunks a side
 * drew 18 where these draw 76 on a tablet's budget, but their finest ring
 * alone, eight of them round the camera, took most of the budget.
 */
export const NODE_CHUNKS = 1;
/** A level-0 node's side in studs: a chunk's. */
export const NODE_STUDS = NODE_CHUNKS * CHUNK_SIZE * VOXEL_STUDS;

/** Studs along a node's side at `level`. */
export const nodeStuds = (level: number): number => NODE_STUDS * 2 ** level;
/** Studs along a voxel's side at `level`. */
export const voxelStuds = (level: number): number => VOXEL_STUDS * 2 ** level;

/** A node's key: a level-0 node's is its block's (x,y,z); a coarser one's has its level before it. */
export const nodeKey = (level: number, x: number, y: number, z: number): string =>
	level === 0 ? `${x},${y},${z}` : `${level}:${x},${y},${z}`;

/** A node's level and place, from its key. */
export function parseNodeKey(key: string): { level: number; at: [number, number, number] } {
	const colon = key.indexOf(":");
	const level = colon < 0 ? 0 : Number(key.slice(0, colon));
	const at = key
		.slice(colon + 1)
		.split(",")
		.map(Number) as [number, number, number];
	return { level, at };
}

/** One level of a chunk: `side` samples a side, each its occupancy (0 to 255), material and surface voxels. */
export interface LevelSamples {
	side: number;
	/** Every sample alike: its occupancy and material. */
	uniform: { occ: number; mat: number } | null;
	occ: Uint8Array | null;
	mat: Uint8Array | null;
	/** How many of the voxels under each sample are at the surface. */
	surf: Uint16Array | null;
}

const uniformSamples = (side: number, occ: number, mat: number): LevelSamples => ({
	side,
	uniform: { occ, mat },
	occ: null,
	mat: null,
	surf: null,
});

/** Occupancy by stored byte, as terrainMesh.ts reads it; filled by a loop, as no typed array's static is called at load. */
const OCCUPANCY = new Float32Array(256);
for (let q = 0; q < 256; q++) OCCUPANCY[q] = Math.min(1, (q + 1) / 255);

/** Weight of a surface voxel against a buried one's, choosing a coarse voxel's material. */
const SURFACE_VOTE = 256;

/** Scratch for one chunk's voxels: whether each has any solid in it. */
const solidAt = new Uint8Array(CHUNK_SIZE ** 3);
/** Votes for one coarse voxel's material: the eight below's materials and weights, and the tally. */
const binMat = new Uint8Array(8);
const binWeight = new Float64Array(8);
const votes = new Float64Array(8);
const voted = new Uint8Array(8);

/** The first level kept for the grid's life: a chunk's 4 x 4 x 4 and coarser, under 150 bytes. */
const KEPT_FROM = 3;

/** Without its surface counts, which only the level above needed. */
const strip = (l: LevelSamples): LevelSamples => (l.surf ? { ...l, surf: null } : l);

/**
 * Each chunk's coarser levels, worked out the first time one is asked for:
 * levels 3 and up kept for the grid's life (73 samples, about 150 bytes a
 * mixed chunk), levels 1 and 2 (8 kB and 1 kB) a while, the most lately
 * used, and worked out again from the chunk's voxels when asked for after.
 */
export class ChunkPyramid {
	/** Levels KEPT_FROM and up, by chunk; null for a chunk the grid has none of. */
	private readonly kept = new Map<string, LevelSamples[] | null>();
	/** Levels 1 to KEPT_FROM - 1, by level, most lately used last. */
	private readonly recent: Map<string, LevelSamples>[] = [new Map(), new Map(), new Map()];
	constructor(
		private readonly source: TerrainSource,
		private readonly cache: ChunkCache,
		/** How many chunks each of levels 1 and 2 keeps. */
		private readonly most = [0, 256, 2048],
	) {}

	/** Chunk (x, y, z) at `level` (1 or more), or null where the grid has none. */
	level(level: number, x: number, y: number, z: number): LevelSamples | null {
		const key = chunkKey(x, y, z);
		if (level >= KEPT_FROM) {
			let up = this.kept.get(key);
			if (up === undefined) up = this.build(key, x, y, z);
			return up ? up[level - KEPT_FROM] : null;
		}
		const recent = this.recent[level];
		const had = recent.get(key);
		if (had) {
			recent.delete(key);
			recent.set(key, had);
			return had;
		}
		if (this.kept.get(key) === null) return null;
		return this.build(key, x, y, z) ? (recent.get(key) ?? null) : null;
	}

	/** How many bytes the levels kept take, for the numbers. */
	bytes(): number {
		let n = 0;
		const of = (l: LevelSamples) => (l.occ ? l.occ.length * 2 : 8);
		for (const up of this.kept.values()) for (const l of up ?? []) n += of(l);
		for (const recent of this.recent) for (const l of recent.values()) n += of(l);
		return n;
	}

	private keep(level: number, key: string, samples: LevelSamples): void {
		const recent = this.recent[level];
		recent.delete(key);
		recent.set(key, samples);
		if (recent.size > this.most[level]) {
			const oldest = recent.keys().next().value;
			if (oldest !== undefined) recent.delete(oldest);
		}
	}

	/** Every level of chunk (x, y, z) worked out, and those for a while kept as such. */
	private build(key: string, x: number, y: number, z: number): LevelSamples[] | null {
		if (!this.source.chunks.has(key)) {
			this.kept.set(key, null);
			return null;
		}
		const chunk = this.cache.get(x, y, z)!;
		const levels: LevelSamples[] = [];
		if (chunk.uniform) {
			const m = chunk.uniform.material;
			const solid = m !== AIR && m !== WATER;
			const occ = solid ? Math.round(OCCUPANCY[chunk.uniform.occupancy] * 255) : 0;
			const mat = solid ? m : AIR;
			for (let l = 1; l < LOD_LEVELS; l++) levels[l] = uniformSamples(CHUNK_SIZE >> l, occ, mat);
		} else {
			levels[1] = this.firstLevel(x, y, z, chunk.material!, chunk.occupancy!);
			for (let l = 2; l < LOD_LEVELS; l++) levels[l] = halve(levels[l - 1], 2 ** (3 * (l - 1)));
		}
		for (let l = 1; l < KEPT_FROM; l++) this.keep(l, key, strip(levels[l]));
		const up = levels.slice(KEPT_FROM).map(strip);
		this.kept.set(key, up);
		return up;
	}

	/** Level 1 from a chunk's own voxels: each 2 x 2 x 2 of them, averaged. */
	private firstLevel(
		cx: number,
		cy: number,
		cz: number,
		mats: Uint8Array,
		occ: Uint8Array,
	): LevelSamples {
		const n = CHUNK_SIZE;
		for (let i = 0; i < solidAt.length; i++) {
			const m = mats[i];
			solidAt[i] = m !== AIR && m !== WATER ? 1 : 0;
		}
		// A side of the chunk: its neighbour's state stands for each voxel past it.
		const open = (dx: number, dy: number, dz: number) =>
			chunkState(this.source, cx + dx, cy + dy, cz + dz) === "empty" ? 1 : 0;
		const past = [
			open(-1, 0, 0) === 1,
			open(1, 0, 0) === 1,
			open(0, -1, 0) === 1,
			open(0, 1, 0) === 1,
			open(0, 0, -1) === 1,
			open(0, 0, 1) === 1,
		];
		const s = n >> 1;
		const outOcc = new Uint8Array(s * s * s);
		const outMat = new Uint8Array(s * s * s);
		const outSurf = new Uint16Array(s * s * s);
		const nn = n * n;
		for (let y = 0; y < s; y++)
			for (let z = 0; z < s; z++)
				for (let x = 0; x < s; x++) {
					let sum = 0;
					let surf = 0;
					for (let k = 0; k < 8; k++) {
						const vx = 2 * x + (k & 1);
						const vy = 2 * y + ((k >> 1) & 1);
						const vz = 2 * z + (k >> 2);
						const i = (vy * n + vz) * n + vx;
						const m = mats[i];
						binMat[k] = m;
						const f = m === AIR || m === WATER ? 0 : OCCUPANCY[occ[i]];
						sum += f;
						// At the surface: solid, with a neighbour that is not (past the chunk, its neighbour's state).
						const top =
							solidAt[i] === 1 &&
							((vx === 0 ? past[0] : solidAt[i - 1] === 0) ||
								(vx === n - 1 ? past[1] : solidAt[i + 1] === 0) ||
								(vy === 0 ? past[2] : solidAt[i - nn] === 0) ||
								(vy === n - 1 ? past[3] : solidAt[i + nn] === 0) ||
								(vz === 0 ? past[4] : solidAt[i - n] === 0) ||
								(vz === n - 1 ? past[5] : solidAt[i + n] === 0));
						if (top) surf++;
						binWeight[k] = top ? SURFACE_VOTE : f;
					}
					const o = (y * s + z) * s + x;
					outOcc[o] = Math.round((sum / 8) * 255);
					outSurf[o] = surf;
					outMat[o] = pick8();
				}
		return { side: s, uniform: null, occ: outOcc, mat: outMat, surf: outSurf };
	}
}

/**
 * The material most weight is on among the eight in binMat, binWeight each's
 * weight; the first of equals. Air only where nothing is solid.
 */
function pick8(): number {
	let used = 0;
	for (let k = 0; k < 8; k++) {
		const m = binMat[k];
		if (m === AIR || m === WATER) continue;
		let j = 0;
		while (j < used && voted[j] !== m) j++;
		if (j === used) {
			voted[used++] = m;
			votes[j] = 0;
		}
		votes[j] += binWeight[k];
	}
	let best = AIR;
	let most = -1;
	for (let j = 0; j < used; j++)
		if (votes[j] > most) {
			most = votes[j];
			best = voted[j];
		}
	return best;
}

/** A level from the one below: each 2 x 2 x 2 of its samples, each `under` voxels, averaged. */
function halve(below: LevelSamples, under: number): LevelSamples {
	const s = below.side >> 1;
	if (below.uniform) return uniformSamples(s, below.uniform.occ, below.uniform.mat);
	const bs = below.side;
	const occ = new Uint8Array(s * s * s);
	const mat = new Uint8Array(s * s * s);
	const surf = new Uint16Array(s * s * s);
	const bOcc = below.occ!;
	const bMat = below.mat!;
	const bSurf = below.surf!;
	for (let y = 0; y < s; y++)
		for (let z = 0; z < s; z++)
			for (let x = 0; x < s; x++) {
				let sum = 0;
				let top = 0;
				for (let k = 0; k < 8; k++) {
					const i = ((2 * y + ((k >> 1) & 1)) * bs + 2 * z + (k >> 2)) * bs + 2 * x + (k & 1);
					sum += bOcc[i];
					top += bSurf[i];
					binMat[k] = bMat[i];
					binWeight[k] = bSurf[i] * SURFACE_VOTE + (bOcc[i] / 255) * under;
				}
				const o = (y * s + z) * s + x;
				occ[o] = Math.round(sum / 8);
				surf[o] = Math.min(65535, top);
				mat[o] = pick8();
			}
	return { side: s, uniform: null, occ, mat, surf };
}

/**
 * The window round chunk (cx, cy, cz) of `level` filled from the chunks'
 * own samples at that level: a chunk of level L covers 2^L of the grid's a
 * side, and each grid chunk gives (32 >> L) samples a side of it.
 */
export function fillCoarseWindow(
	pyramid: ChunkPyramid,
	level: number,
	cx: number,
	cy: number,
	cz: number,
): boolean {
	const { density, material, at, side: W, lead } = WINDOW;
	density.fill(0);
	material.fill(AIR);
	const s = CHUNK_SIZE >> level;
	// The window's first sample and the one past its last, in the level's samples.
	const lo = [cx, cy, cz].map((c) => c * CHUNK_SIZE - lead);
	const hi = lo.map((v) => v + W);
	const first = lo.map((v) => Math.floor(v / s));
	const last = hi.map((v) => Math.floor((v - 1) / s));
	const base = [cx, cy, cz].map((c) => c * CHUNK_SIZE);
	let any = false;
	for (let fz = first[2]; fz <= last[2]; fz++)
		for (let fy = first[1]; fy <= last[1]; fy++)
			for (let fx = first[0]; fx <= last[0]; fx++) {
				const samples = pyramid.level(level, fx, fy, fz);
				if (!samples) continue;
				const f = [fx * s, fy * s, fz * s];
				const g0 = f.map((v, a) => Math.max(v, lo[a]));
				const g1 = f.map((v, a) => Math.min(v + s, hi[a]));
				if (samples.uniform) {
					const { occ, mat } = samples.uniform;
					if (occ === 0) continue;
					any = true;
					const d = occ / 255;
					const len = g1[0] - g0[0];
					for (let z = g0[2]; z < g1[2]; z++)
						for (let y = g0[1]; y < g1[1]; y++) {
							const row = at(g0[0] - base[0], y - base[1], z - base[2]);
							density.fill(d, row, row + len);
							material.fill(mat, row, row + len);
						}
					continue;
				}
				const occ = samples.occ!;
				const mats = samples.mat!;
				for (let z = g0[2]; z < g1[2]; z++)
					for (let y = g0[1]; y < g1[1]; y++) {
						let to = at(g0[0] - base[0], y - base[1], z - base[2]);
						let from = ((y - f[1]) * s + (z - f[2])) * s + (g0[0] - f[0]);
						for (let x = g0[0]; x < g1[0]; x++, to++, from++) {
							const q = occ[from];
							if (q === 0) continue;
							density[to] = q / 255;
							material[to] = mats[from];
							any = true;
						}
					}
			}
	return any;
}

/** Chunk (cx, cy, cz) of `level`'s surface: the grid's own chunk at level 0. */
export function meshLevelChunk(
	cache: ChunkCache,
	pyramid: ChunkPyramid,
	level: number,
	cx: number,
	cy: number,
	cz: number,
): ChunkMesh | null {
	if (level === 0) return meshChunk(cache, cx, cy, cz);
	if (!fillCoarseWindow(pyramid, level, cx, cy, cz)) return null;
	return meshWindow(cx, cy, cz, level);
}

/** A level's nodes: each node's chunks of that level, [x, y, z] triples, by the node's key. */
export type LevelNodes = Map<
	string,
	{ level: number; at: [number, number, number]; chunks: number[] }
>;

/**
 * Every level's nodes, from the grid's surface chunks (`surface`, [x, y, z]
 * triples). A chunk of level L holds 2^L of the grid's a side; it may hold
 * surface where one of them does, or the one just past its lower side, whose
 * edges into it the coarser grid may draw in it.
 */
export function levelNodes(surface: readonly number[]): LevelNodes[] {
	const out: LevelNodes[] = [];
	for (let level = 0; level < LOD_LEVELS; level++) {
		const f = 2 ** level;
		const nodes: LevelNodes = new Map();
		const seen = new Set<string>();
		const add = (x: number, y: number, z: number) => {
			const key = chunkKey(x, y, z);
			if (seen.has(key)) return;
			seen.add(key);
			const at: [number, number, number] = [
				Math.floor(x / NODE_CHUNKS),
				Math.floor(y / NODE_CHUNKS),
				Math.floor(z / NODE_CHUNKS),
			];
			const nk = nodeKey(level, ...at);
			let node = nodes.get(nk);
			if (!node) nodes.set(nk, (node = { level, at, chunks: [] }));
			node.chunks.push(x, y, z);
		};
		for (let i = 0; i < surface.length; i += 3) {
			const c = [surface[i], surface[i + 1], surface[i + 2]];
			if (level === 0) {
				add(c[0], c[1], c[2]);
				continue;
			}
			const span = c.map((v) => {
				const a = Math.floor((v - 1) / f);
				const b = Math.floor(v / f);
				return a === b ? [b] : [a, b];
			});
			for (const x of span[0]) for (const y of span[1]) for (const z of span[2]) add(x, y, z);
		}
		out.push(nodes);
	}
	return out;
}

/** A node as the view knows it before it is meshed: its key, level, place and chunks. */
export interface NodeInfo {
	key: string;
	level: number;
	at: [number, number, number];
	chunks: number;
}

/**
 * How near, in its own sides, a node must come before its level is too
 * coarse and its children are drawn instead: at most, and at least, where
 * the budget allows no more.
 */
export const REACH_MOST = 1.5;
export const REACH_LEAST = 0.25;

/** Triangles a chunk of any level is guessed to hold before one is meshed: about the author's terrain place's. */
export const GUESS_PER_CHUNK = 2200;

/** Studs from `eye` to node `n`'s box; 0 inside it. */
export function nodeDistance(n: NodeInfo, eye: readonly number[]): number {
	const side = nodeStuds(n.level);
	let d2 = 0;
	for (let a = 0; a < 3; a++) {
		const lo = n.at[a] * side;
		const d = eye[a] < lo ? lo - eye[a] : eye[a] > lo + side ? eye[a] - lo - side : 0;
		d2 += d * d;
	}
	return Math.sqrt(d2);
}

/**
 * The nodes to draw from `eye`: from the coarsest level down, a node is
 * drawn where it is farther than `reach` of its sides; nearer, its children
 * are looked at in turn. So each level's ring reaches about twice the one
 * below's, and the voxels' own are drawn only near the eye.
 *
 * `reach` is the most allowed: it is brought down while the nodes'
 * triangles, known (`known`, by key; 0 for a node with no surface) or
 * guessed from those known at their level, pass `budget`, or the nodes
 * pass `most` (each is a draw). Past the budget even at the least, the
 * nearest are kept within it.
 */
export function chooseNodes(
	levels: readonly ReadonlyMap<string, NodeInfo>[],
	eye: readonly number[],
	budget: number,
	known: ReadonlyMap<string, number>,
	reach = REACH_MOST,
	most = Number.POSITIVE_INFINITY,
): { nodes: NodeInfo[]; reach: number; triangles: number; over: boolean } {
	// Each level's triangles a chunk, from the nodes meshed so far.
	const perChunk: number[] = [];
	let allT = 0;
	let allC = 0;
	for (const nodes of levels) {
		let t = 0;
		let c = 0;
		for (const n of nodes.values()) {
			const k = known.get(n.key);
			if (k === undefined) continue;
			t += k;
			c += n.chunks;
		}
		allT += t;
		allC += c;
		perChunk.push(c > 0 ? t / c : -1);
	}
	const fallback = allC > 0 ? allT / allC : GUESS_PER_CHUNK;
	const guess = (n: NodeInfo) =>
		known.get(n.key) ?? (perChunk[n.level] >= 0 ? perChunk[n.level] : fallback) * n.chunks;
	const top = levels.length - 1;
	const pick = (r: number) => {
		const out: NodeInfo[] = [];
		let triangles = 0;
		const visit = (n: NodeInfo) => {
			if (n.level > 0 && nodeDistance(n, eye) < r * nodeStuds(n.level)) {
				const below = levels[n.level - 1];
				for (let k = 0; k < 8; k++) {
					const child = below.get(
						nodeKey(
							n.level - 1,
							2 * n.at[0] + (k & 1),
							2 * n.at[1] + ((k >> 1) & 1),
							2 * n.at[2] + (k >> 2),
						),
					);
					if (child) visit(child);
				}
				return;
			}
			out.push(n);
			triangles += guess(n);
		};
		for (const n of levels[top]?.values() ?? []) visit(n);
		return { out, triangles };
	};
	let r = reach;
	let got = pick(r);
	while ((got.triangles > budget || got.out.length > most) && r > REACH_LEAST) {
		r = Math.max(REACH_LEAST, r * 0.8);
		got = pick(r);
	}
	if (got.triangles <= budget)
		return { nodes: got.out, reach: r, triangles: got.triangles, over: false };
	// Past the budget even so: the nearest, while they fit.
	const by = got.out
		.map((n) => ({ n, d: nodeDistance(n, eye) }))
		.sort((a, b) => a.d - b.d || (a.n.key < b.n.key ? -1 : 1));
	const nodes: NodeInfo[] = [];
	let triangles = 0;
	for (const { n } of by) {
		const t = guess(n);
		if (triangles + t > budget && nodes.length > 0) break;
		triangles += t;
		nodes.push(n);
	}
	return { nodes, reach: r, triangles, over: true };
}

/** The node over `key` one level up; null at the top. */
export function parentKey(key: string): string | null {
	const { level, at } = parseNodeKey(key);
	if (level + 1 >= LOD_LEVELS) return null;
	return nodeKey(level + 1, Math.floor(at[0] / 2), Math.floor(at[1] / 2), Math.floor(at[2] / 2));
}

/** ancestorKeys' answers: asked for every node chosen, each time the camera has moved on a little. */
const above = new Map<string, readonly string[]>();
const ABOVE_MOST = 20_000;

/** Every node over `key`, nearest first. */
export function ancestorKeys(key: string): readonly string[] {
	const had = above.get(key);
	if (had) return had;
	const out: string[] = [];
	for (let k = parentKey(key); k; k = parentKey(k)) out.push(k);
	if (above.size >= ABOVE_MOST) above.clear();
	above.set(key, out);
	return out;
}

/**
 * What to draw while the chosen nodes (`chosen`) are meshed, from what is
 * drawn now (`shown`): a node is drawn once it is ready (`ready`: meshed,
 * even to nothing); a node drawn now stays drawn till every chosen node in
 * its place is ready, coarser or finer, and those are held back till then.
 * So a node gives way to its children, or they to it, all at once: never a
 * hole where one was drawn, nor two levels drawn over each other.
 */
export function heldNodes(
	chosen: readonly string[],
	shown: ReadonlySet<string>,
	ready: (key: string) => boolean,
): Set<string> {
	const chosenSet = new Set(chosen);
	// The chosen nodes under each node over them.
	const under = new Map<string, string[]>();
	for (const key of chosen)
		for (const up of ancestorKeys(key)) {
			const list = under.get(up);
			if (list) list.push(key);
			else under.set(up, [key]);
		}
	const out = new Set<string>();
	const kept: string[] = [];
	for (const key of shown) {
		if (chosenSet.has(key)) {
			if (ready(key)) out.add(key);
			continue;
		}
		const below = under.get(key);
		if (below) {
			// Coarser than the chosen: kept till all of them are ready.
			if (below.some((k) => !ready(k))) {
				out.add(key);
				kept.push(key);
			}
			continue;
		}
		// Finer than a chosen node: kept till it is ready.
		const over = ancestorKeys(key).find((k) => chosenSet.has(k));
		if (over && !ready(over)) {
			out.add(key);
			kept.push(key);
		}
	}
	// The chosen, ready, unless a node kept over them stands for them still.
	const keptSet = new Set(kept);
	for (const key of chosen) {
		if (!ready(key) || out.has(key)) continue;
		if (ancestorKeys(key).some((k) => keptSet.has(k))) continue;
		// A finer node kept under it: it waits too (none, as it is ready).
		out.add(key);
	}
	return out;
}

/**
 * Whether `next` draws the same ground as `was`, at other levels only: each
 * node of either has itself, a node over it or one under it in the other. One
 * that is `bare`, with no surface in it, is no ground come or gone.
 */
export function sameGround(
	was: ReadonlySet<string>,
	next: ReadonlySet<string>,
	bare: (key: string) => boolean = () => false,
): boolean {
	if (was.size === 0 || next.size === 0) return was.size === next.size;
	const covers = (a: ReadonlySet<string>, b: ReadonlySet<string>) => {
		const over = new Set<string>();
		for (const k of a) for (const up of ancestorKeys(k)) over.add(up);
		for (const k of b) {
			if (a.has(k) || over.has(k) || bare(k)) continue;
			if (!ancestorKeys(k).some((up) => a.has(up))) return false;
		}
		return true;
	};
	return covers(was, next) && covers(next, was);
}
