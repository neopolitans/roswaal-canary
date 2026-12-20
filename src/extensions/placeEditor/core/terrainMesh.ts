/**
 * Terrain's solid surface as triangles, chunk by chunk, from the voxels
 * `src/core/rbx/terrain.ts` reads.
 *
 * The mesher is Naive Surface Nets, after Sarah F. Frisken Gibson,
 * "Constrained Elastic Surface Nets: Generating Smooth Surfaces from Binary
 * Segmented Data" (MERL TR99-24, MICCAI 1998), in its plain, unconstrained
 * form: each voxel's occupancy is a sample at the voxel's centre; a cell is
 * the cube between eight neighbouring samples, and a cell whose samples lie
 * on both sides of half full holds one vertex, placed once at the mean of
 * the points where its edges cross half full, found by linear interpolation
 * along each edge. Every edge between two samples on either side of half
 * full joins the four cells round it in a quad. That is all: no table of
 * shapes by which neighbours are full, no second pass that moves a vertex,
 * no solving for where a vertex should be, and nothing finer than a cell.
 * Each vertex's normal is the occupancy's gradient there (central
 * differences at the cell's corners, blended by where the vertex sits),
 * and its material the fullest solid corner's.
 *
 * Each chunk is meshed alone, with a border of voxels from its neighbours,
 * so it owns the quads of the edges that start inside it and its vertices
 * on its sides are worked out from the very samples its neighbour's are:
 * the two meet without a crack. Water is not solid here: its voxels are
 * empty to the mesher, and are left for the water surface.
 */

import {
	AIR,
	CHUNK_SIZE,
	type ChunkEntry,
	decodeChunk,
	indexSmoothGrid,
	type SmoothGridIndex,
	type TerrainChunk,
	VOXEL_STUDS,
	WATER,
} from "../../../core/rbx/terrain.js";

/** Studs along a chunk's side. */
export const CHUNK_STUDS = CHUNK_SIZE * VOXEL_STUDS;

/** Where a sample counts as inside: half full. */
const ISO = 0.5;

/** A grid read for meshing: its bytes, and each chunk the index found, by where it is. */
export interface TerrainSource {
	bytes: Uint8Array;
	index: SmoothGridIndex;
	chunks: Map<string, ChunkEntry>;
	/** Each chunk's solid state, by where it is: see `chunkState`. */
	states: Map<string, ChunkState>;
}

/**
 * What a chunk holds of solid, for finding the chunks a surface passes
 * through without unpacking them: nothing solid (air or water only), all of
 * it full and solid, or anything else.
 */
export type ChunkState = "empty" | "full" | "mixed";

export const chunkKey = (x: number, y: number, z: number): string => `${x},${y},${z}`;

/** A grid indexed for meshing. Throws `RbxError` for one that cannot be read. */
export function terrainSource(bytes: Uint8Array): TerrainSource {
	const index = indexSmoothGrid(bytes);
	const chunks = new Map<string, ChunkEntry>();
	const states = new Map<string, ChunkState>();
	for (const entry of index.chunks) {
		const key = chunkKey(entry.x, entry.y, entry.z);
		chunks.set(key, entry);
		states.set(key, stateOf(bytes, entry));
	}
	return { bytes, index, chunks, states };
}

/**
 * A chunk's solid state, from its runs alone: one pass over them, nothing
 * unpacked. Water and Air are empty to the solid surface.
 */
function stateOf(bytes: Uint8Array, entry: ChunkEntry): ChunkState {
	if (entry.kind === "air") return "empty";
	if (entry.kind === "solid") return "full";
	let solid = false;
	let o = entry.start;
	while (o < entry.end) {
		const lead = bytes[o++];
		const m = lead & 0x3f;
		if (m !== AIR && m !== WATER) {
			solid = true;
			break;
		}
		if (lead & 0x40) o++;
		if (lead & 0x80 && bytes[o++] === 0) o++;
	}
	return solid ? "mixed" : "empty";
}

/** A chunk's state where it is; a place with no chunk there is empty. */
export function chunkState(source: TerrainSource, x: number, y: number, z: number): ChunkState {
	return source.states.get(chunkKey(x, y, z)) ?? "empty";
}

/**
 * The chunks a solid surface may pass through, as [x, y, z] triples: those
 * neither empty nor full, and those whose +x, +y or +z neighbour is not as
 * they are, since a chunk owns the quads of the edges from its own voxels
 * to the next. Empty space and the solid inside of a hill are left out.
 */
export function surfaceChunks(source: TerrainSource): number[] {
	const out: number[] = [];
	const seen = new Set<string>();
	const add = (x: number, y: number, z: number) => {
		const key = chunkKey(x, y, z);
		if (seen.has(key)) return;
		seen.add(key);
		const own = chunkState(source, x, y, z);
		if (
			own === "mixed" ||
			chunkState(source, x + 1, y, z) !== own ||
			chunkState(source, x, y + 1, z) !== own ||
			chunkState(source, x, y, z + 1) !== own
		)
			out.push(x, y, z);
	};
	for (const entry of source.index.chunks) {
		const { x, y, z } = entry;
		add(x, y, z);
		// An empty chunk missing from the grid below or beside a full one owns
		// the edges into it: one step back on each axis.
		if (chunkState(source, x, y, z) !== "empty") {
			add(x - 1, y, z);
			add(x, y - 1, z);
			add(x, y, z - 1);
		}
	}
	return out;
}

/**
 * Unpacked chunks kept for a while: a chunk's border is read by each of its
 * neighbours, so each is unpacked once for all of them, nearest first.
 * Uniform chunks keep no arrays.
 */
export class ChunkCache {
	private readonly kept = new Map<string, TerrainChunk>();
	constructor(
		private readonly source: TerrainSource,
		private readonly most = 96,
	) {}

	/** The chunk at (x, y, z), or null where the grid has none. */
	get(x: number, y: number, z: number): TerrainChunk | null {
		const key = chunkKey(x, y, z);
		const had = this.kept.get(key);
		if (had) {
			// Most lately used last.
			this.kept.delete(key);
			this.kept.set(key, had);
			return had;
		}
		const entry = this.source.chunks.get(key);
		if (!entry) return null;
		const chunk = decodeChunk(this.source.bytes, entry);
		this.kept.set(key, chunk);
		if (this.kept.size > this.most) {
			const oldest = this.kept.keys().next().value;
			if (oldest !== undefined) this.kept.delete(oldest);
		}
		return chunk;
	}
}

/**
 * One chunk's surface. Positions are studs from the chunk's lowest corner
 * (its index times CHUNK_STUDS); normals are unit length; `materials` is each
 * vertex's grid material id. Three indices a triangle, wound counter-clockwise
 * seen from outside.
 */
export interface ChunkMesh {
	x: number;
	y: number;
	z: number;
	positions: Float32Array;
	normals: Float32Array;
	materials: Uint8Array;
	indices: Uint16Array;
}

/** Samples along the window's side: the chunk, two before it and two after (normals read one past the cells). */
const W = CHUNK_SIZE + 4;
/** A chunk index's place in the window. */
const LEAD = 2;
/** Cells along a side: min corners from -1 to CHUNK_SIZE - 1. */
const CELLS = CHUNK_SIZE + 1;

/** Occupancy by stored byte, as a fraction: Studio's `(q + 1) / 255`, 255 meaning full. */
const OCCUPANCY = Float32Array.from({ length: 256 }, (_, q) => Math.min(1, (q + 1) / 255));

/** Scratch reused from chunk to chunk (meshing runs one chunk at a time). */
const density = new Float32Array(W * W * W);
const material = new Uint8Array(W * W * W);
const cellVertex = new Int32Array(CELLS * CELLS * CELLS);
const outPositions = new Float32Array(CELLS * CELLS * CELLS * 3);
const outNormals = new Float32Array(CELLS * CELLS * CELLS * 3);
const outMaterials = new Uint8Array(CELLS * CELLS * CELLS);
const outIndices = new Uint16Array(CHUNK_SIZE * CHUNK_SIZE * CHUNK_SIZE * 3 * 6);

const at = (x: number, y: number, z: number) => ((z + LEAD) * W + (y + LEAD)) * W + (x + LEAD);

/** The window round chunk (cx, cy, cz) filled from it and its 26 neighbours. */
function fillWindow(cache: ChunkCache, cx: number, cy: number, cz: number): boolean {
	density.fill(0);
	material.fill(AIR);
	let any = false;
	for (let dz = -1; dz <= 1; dz++)
		for (let dy = -1; dy <= 1; dy++)
			for (let dx = -1; dx <= 1; dx++) {
				const chunk = cache.get(cx + dx, cy + dy, cz + dz);
				if (!chunk) continue;
				// This neighbour's voxels within the window, in the chunk's own coordinates.
				const range = (d: number) => {
					const from = Math.max(-LEAD, d * CHUNK_SIZE);
					const to = Math.min(CHUNK_SIZE + LEAD, d * CHUNK_SIZE + CHUNK_SIZE);
					return [from, to] as const;
				};
				const [x0, x1] = range(dx);
				const [y0, y1] = range(dy);
				const [z0, z1] = range(dz);
				const ox = dx * CHUNK_SIZE;
				const oy = dy * CHUNK_SIZE;
				const oz = dz * CHUNK_SIZE;
				if (chunk.uniform) {
					const m = chunk.uniform.material;
					if (m === AIR || m === WATER) continue;
					const d = OCCUPANCY[chunk.uniform.occupancy];
					any = true;
					for (let z = z0; z < z1; z++)
						for (let y = y0; y < y1; y++) {
							const row = at(x0, y, z);
							density.fill(d, row, row + (x1 - x0));
							material.fill(m, row, row + (x1 - x0));
						}
					continue;
				}
				const mats = chunk.material!;
				const occ = chunk.occupancy!;
				for (let z = z0; z < z1; z++)
					for (let y = y0; y < y1; y++) {
						let to = at(x0, y, z);
						let from = ((y - oy) * CHUNK_SIZE + (z - oz)) * CHUNK_SIZE + (x0 - ox);
						for (let x = x0; x < x1; x++, to++, from++) {
							const m = mats[from];
							if (m === AIR || m === WATER) continue;
							density[to] = OCCUPANCY[occ[from]];
							material[to] = m;
							any = true;
						}
					}
			}
	return any;
}

/** The corners of a cell, by bit: x 1, y 2, z 4. */
const CORNER = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [k & 1, (k >> 1) & 1, (k >> 2) & 1]);

/** The quad's four cells round an edge along `axis` from voxel v: v less the other two axes' steps. */
const OTHER = [
	[1, 2],
	[2, 0],
	[0, 1],
];

/**
 * Chunk (cx, cy, cz)'s solid surface, or null where it has none. Reads the
 * chunk and its neighbours through `cache`.
 */
export function meshChunk(cache: ChunkCache, cx: number, cy: number, cz: number): ChunkMesh | null {
	if (!fillWindow(cache, cx, cy, cz)) return null;
	const step = [1, W, W * W];
	cellVertex.fill(-1);
	let vertices = 0;
	// One vertex a cell the surface passes through.
	const g = new Float64Array(24);
	for (let z = -1; z < CHUNK_SIZE; z++)
		for (let y = -1; y < CHUNK_SIZE; y++)
			for (let x = -1; x < CHUNK_SIZE; x++) {
				const base = at(x, y, z);
				let inside = 0;
				for (let k = 0; k < 8; k++) {
					const c = CORNER[k];
					if (density[base + c[0] * step[0] + c[1] * step[1] + c[2] * step[2]] > ISO)
						inside |= 1 << k;
				}
				if (inside === 0 || inside === 255) continue;
				// The mean of the edges' crossings, each found once along its edge.
				let px = 0;
				let py = 0;
				let pz = 0;
				let crossings = 0;
				for (let a = 0; a < 3; a++) {
					const bit = 1 << a;
					for (let k = 0; k < 8; k++) {
						if (k & bit) continue;
						const j = k | bit;
						if (((inside >> k) & 1) === ((inside >> j) & 1)) continue;
						const ck = CORNER[k];
						const d0 = density[base + ck[0] + ck[1] * W + ck[2] * W * W];
						const d1 = density[base + ck[0] + ck[1] * W + ck[2] * W * W + step[a]];
						const t = (ISO - d0) / (d1 - d0);
						px += ck[0] + (a === 0 ? t : 0);
						py += ck[1] + (a === 1 ? t : 0);
						pz += ck[2] + (a === 2 ? t : 0);
						crossings++;
					}
				}
				px /= crossings;
				py /= crossings;
				pz /= crossings;
				// The gradient at each corner by central differences, blended by where the vertex sits.
				let nx = 0;
				let ny = 0;
				let nz = 0;
				let best = -1;
				let fullest = -1;
				for (let k = 0; k < 8; k++) {
					const c = CORNER[k];
					const i = base + c[0] + c[1] * W + c[2] * W * W;
					const w = (c[0] ? px : 1 - px) * (c[1] ? py : 1 - py) * (c[2] ? pz : 1 - pz);
					g[k * 3] = density[i + 1] - density[i - 1];
					g[k * 3 + 1] = density[i + W] - density[i - W];
					g[k * 3 + 2] = density[i + W * W] - density[i - W * W];
					nx += w * g[k * 3];
					ny += w * g[k * 3 + 1];
					nz += w * g[k * 3 + 2];
					// The fullest solid corner gives the material; the first of equals.
					if ((inside >> k) & 1 && density[i] > fullest) {
						fullest = density[i];
						best = material[i];
					}
				}
				// Outward: down the gradient, from full toward empty.
				let len = Math.hypot(nx, ny, nz);
				if (len < 1e-9) {
					// A gradient that cancels out: the corners' own sides instead.
					nx = ny = nz = 0;
					for (let k = 0; k < 8; k++) {
						const s = (inside >> k) & 1 ? 1 : -1;
						nx += s * (CORNER[k][0] - 0.5);
						ny += s * (CORNER[k][1] - 0.5);
						nz += s * (CORNER[k][2] - 0.5);
					}
					len = Math.hypot(nx, ny, nz) || 1;
				}
				const v = vertices++;
				cellVertex[((z + 1) * CELLS + (y + 1)) * CELLS + (x + 1)] = v;
				// A sample sits at its voxel's middle: half a voxel in from the corner.
				outPositions[v * 3] = (x + px + 0.5) * VOXEL_STUDS;
				outPositions[v * 3 + 1] = (y + py + 0.5) * VOXEL_STUDS;
				outPositions[v * 3 + 2] = (z + pz + 0.5) * VOXEL_STUDS;
				outNormals[v * 3] = -nx / len;
				outNormals[v * 3 + 1] = -ny / len;
				outNormals[v * 3 + 2] = -nz / len;
				outMaterials[v] = best;
			}
	if (vertices === 0) return null;
	// A quad round each edge from a voxel of this chunk that crosses half full.
	let n = 0;
	const cell = (x: number, y: number, z: number) =>
		cellVertex[((z + 1) * CELLS + (y + 1)) * CELLS + (x + 1)];
	const v = [0, 0, 0];
	for (let z = 0; z < CHUNK_SIZE; z++)
		for (let y = 0; y < CHUNK_SIZE; y++)
			for (let x = 0; x < CHUNK_SIZE; x++) {
				const i = at(x, y, z);
				const here = density[i] > ISO;
				for (let a = 0; a < 3; a++) {
					if (here === density[i + step[a]] > ISO) continue;
					const [b, c] = OTHER[a];
					v[0] = x;
					v[1] = y;
					v[2] = z;
					// The four cells, counter-clockwise seen from +a: v - b - c, v - c, v, v - b.
					const corner = (db: number, dc: number) => {
						const p = [v[0], v[1], v[2]];
						p[b] -= db;
						p[c] -= dc;
						return cell(p[0], p[1], p[2]);
					};
					const q0 = corner(1, 1);
					const q1 = corner(0, 1);
					const q2 = corner(0, 0);
					const q3 = corner(1, 0);
					// Facing +a where the inside is here, -a where it is past the edge.
					const [p0, p1, p2, p3] = here ? [q0, q1, q2, q3] : [q0, q3, q2, q1];
					// Split along the shorter diagonal.
					if (dist2(p0, p2) <= dist2(p1, p3)) {
						outIndices.set([p0, p1, p2, p0, p2, p3], n);
					} else {
						outIndices.set([p0, p1, p3, p1, p2, p3], n);
					}
					n += 6;
				}
			}
	return {
		x: cx,
		y: cy,
		z: cz,
		positions: outPositions.slice(0, vertices * 3),
		normals: outNormals.slice(0, vertices * 3),
		materials: outMaterials.slice(0, vertices),
		indices: outIndices.slice(0, n),
	};
}

function dist2(a: number, b: number): number {
	const dx = outPositions[a * 3] - outPositions[b * 3];
	const dy = outPositions[a * 3 + 1] - outPositions[b * 3 + 1];
	const dz = outPositions[a * 3 + 2] - outPositions[b * 3 + 2];
	return dx * dx + dy * dy + dz * dz;
}
