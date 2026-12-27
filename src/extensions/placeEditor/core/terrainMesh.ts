/**
 * Terrain's solid surface as triangles, chunk by chunk, from the voxels
 * `src/core/rbx/terrain.ts` reads.
 *
 * The mesher is Naive Surface Nets, after Sarah F. Frisken Gibson,
 * "Constrained Elastic Surface Nets: Generating Smooth Surfaces from Binary
 * Segmented Data" (MERL TR99-24, MICCAI 1998), in its plain, unconstrained
 * form: each voxel's occupancy is a sample at the voxel's centre; a cell is
 * the cube between eight neighbouring samples, and a cell with samples both
 * solid and empty holds one vertex, placed once at the mean of the points
 * where its edges leave the ground. A voxel with any solid in it is solid,
 * and an edge from it to an empty one leaves the ground as far along as the
 * voxel is full. Every edge between a solid and an empty sample joins the
 * four cells round it in a quad, split the same way each time. The rule and
 * the split were fitted to heights read from Studio by raycasts (21 Dec
 * 2026: 0.004 studs off at the median over 256 studs of hills; counted as
 * ground past half full, as before, it lay 1.3 studs inside). Some
 * materials then square or roughen it (terrainShape.ts). That is all: no table of
 * shapes by which neighbours are full, no second pass that moves a vertex,
 * no solving for where a vertex should be, and nothing finer than a cell.
 * Each vertex's normal is the occupancy's gradient there (central
 * differences at the cell's corners, blended by where the vertex sits),
 * and its material the one with the most in the cell; a vertex its material
 * moved is lit by the faces round it instead, and hard materials' faces
 * each flat.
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
import {
	CORNER,
	cellMaterial,
	crossingMean,
	FILL,
	isCube,
	isHard,
	isShaped,
	shapeVertex,
} from "./terrainShape.js";

/** Studs along a chunk's side. */
export const CHUNK_STUDS = CHUNK_SIZE * VOXEL_STUDS;

/**
 * How full a sample of `level` is where the ground's surface is. The grid's
 * own voxels are ground with anything in them (0; see the module's note),
 * which puts the surface out from where they are half full; a coarser
 * level's samples, means of theirs, are crossed short of half full by as
 * much as brings each level nearest the same heights read from Studio.
 */
export const groundLevel = (level: number): number =>
	level === 0 ? 0 : level === 1 ? 0.35 : level === 2 ? 0.45 : 0.5;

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

	/** Bytes the chunks kept unpacked take. */
	bytes(): number {
		let n = 0;
		for (const { material, occupancy } of this.kept.values())
			n += (material?.byteLength ?? 0) + (occupancy?.byteLength ?? 0);
		return n;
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
	/**
	 * Studs along its side: CHUNK_STUDS for a chunk's own voxels; a coarser
	 * level's chunk (terrainLod.ts) is that times its voxels' scale, and its
	 * x, y and z count chunks of that side.
	 */
	side?: number;
}

/** Samples along the window's side: the chunk, two before it and two after (normals read one past the cells). */
const W = CHUNK_SIZE + 4;
/** A chunk index's place in the window. */
const LEAD = 2;
/** Cells along a side: min corners from -1 to CHUNK_SIZE - 1. */
const CELLS = CHUNK_SIZE + 1;

/** Scratch reused from chunk to chunk (meshing runs one chunk at a time). */
const density = new Float32Array(W * W * W);
const material = new Uint8Array(W * W * W);
/** Under this a sample is empty, for thinSheets. */
const EMPTY = 0.01;
/** Each sample's occupancy as filled, for thinSheets to read its neighbours' before any is changed. */
const sheetFrom = new Float32Array(W * W * W);
/** 1 where a sample is ground, else 0: the samples' sides, read by cells and edges. */
const inside = new Uint8Array(W * W * W);
const cellVertex = new Int32Array(CELLS * CELLS * CELLS);
/** The most vertices a chunk may have: its indices are 16 bits. */
const MOST_VERTICES = 65535;
// Four more than a chunk may have: lightShaped's, of cells past it.
const outPositions = new Float32Array((MOST_VERTICES + 4) * 3);
const outNormals = new Float32Array(MOST_VERTICES * 3);
const outMaterials = new Uint8Array(MOST_VERTICES);
const remap = new Int32Array(MOST_VERTICES);
/** A cell's eight samples, its vertex, and whether it has one. */
const cellFill = new Float64Array(8);
const cellMats = new Uint8Array(8);
const cellPoint = new Float64Array(3);
const outIndices = new Uint16Array(CHUNK_SIZE * CHUNK_SIZE * CHUNK_SIZE * 3 * 6);

const at = (x: number, y: number, z: number) => ((z + LEAD) * W + (y + LEAD)) * W + (x + LEAD);

/**
 * The window meshed, for a coarser level to fill as fillWindow fills it from
 * a chunk's own voxels (terrainLod.ts): each sample's occupancy, 0 to 1, and
 * material, `at` a sample's place, `side` samples along a side and `lead`
 * of them before the chunk's first.
 */
export const WINDOW = { density, material, at, side: W, lead: LEAD };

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
					const d = FILL[chunk.uniform.occupancy];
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
							density[to] = FILL[occ[from]];
							material[to] = m;
							any = true;
						}
					}
			}
	return any;
}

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
	return meshWindow(cx, cy, cz, 0);
}

/**
 * A coarser level's sheet one sample thick (an ocean floor a quarter of a
 * voxel full), whose samples above and below are both empty, is less full
 * than `iso` and would have no surface. It is drawn as thick as the voxels'
 * own are, d of a sample either side of its middle for occupancy d, which
 * linear interpolation to the empty samples round it gives for
 * iso / (1 - d). One pass over the samples, each changed from its own and
 * its two neighbours' alone, before any vertex is placed.
 */
function thinSheets(iso: number): void {
	const up = W;
	sheetFrom.set(density);
	for (let z = 0; z < W; z++)
		for (let y = 1; y < W - 1; y++) {
			let i = (z * W + y) * W;
			for (let x = 0; x < W; x++, i++) {
				const d = sheetFrom[i];
				if (d <= 0 || d >= 0.5) continue;
				if (sheetFrom[i - up] <= EMPTY && sheetFrom[i + up] <= EMPTY) density[i] = iso / (1 - d);
			}
		}
}

/**
 * The surface through WINDOW as it was filled, for chunk (cx, cy, cz) of
 * `level`. Null where it has none. Each vertex's material is the one with
 * the most in its cell; a coarser level's, its least full solid corner's: a coarse
 * voxel a little under the surface holds what is under the surface's own
 * (Rock under two voxels of Grass).
 */
export function meshWindow(cx: number, cy: number, cz: number, level: number): ChunkMesh | null {
	const voxel = VOXEL_STUDS * 2 ** level;
	const nearest = level > 0;
	const iso = groundLevel(level);
	if (nearest) thinSheets(iso);
	for (let i = 0; i < inside.length; i++) inside[i] = density[i] > iso ? 1 : 0;
	const step = [1, W, W * W];
	cellVertex.fill(-1);
	let vertices = 0;
	// One vertex a cell the surface passes through.
	const g = new Float64Array(24);
	for (let z = -1; z < CHUNK_SIZE; z++)
		for (let y = -1; y < CHUNK_SIZE; y++)
			for (let x = -1; x < CHUNK_SIZE; x++) {
				const base = at(x, y, z);
				const mask =
					inside[base] |
					(inside[base + 1] << 1) |
					(inside[base + W] << 2) |
					(inside[base + W + 1] << 3) |
					(inside[base + W * W] << 4) |
					(inside[base + W * W + 1] << 5) |
					(inside[base + W * W + W] << 6) |
					(inside[base + W * W + W + 1] << 7);
				if (mask === 0 || mask === 255) continue;
				let px = 0;
				let py = 0;
				let pz = 0;
				let best = -1;
				if (level === 0) {
					best = pointOf(x, y, z, cx, cy, cz);
					px = cellPoint[0];
					py = cellPoint[1];
					pz = cellPoint[2];
				} else {
					// The mean of where its edges cross `iso`, each found once along its edge.
					let crossings = 0;
					for (let a = 0; a < 3; a++) {
						const bit = 1 << a;
						for (let k = 0; k < 8; k++) {
							if (k & bit) continue;
							const j = k | bit;
							if (((mask >> k) & 1) === ((mask >> j) & 1)) continue;
							const ck = CORNER[k];
							const d0 = density[base + ck[0] + ck[1] * W + ck[2] * W * W];
							const d1 = density[base + ck[0] + ck[1] * W + ck[2] * W * W + step[a]];
							const t = (iso - d0) / (d1 - d0);
							px += ck[0] + (a === 0 ? t : 0);
							py += ck[1] + (a === 1 ? t : 0);
							pz += ck[2] + (a === 2 ? t : 0);
							crossings++;
						}
					}
					px /= crossings;
					py /= crossings;
					pz /= crossings;
				}
				// The gradient at each corner by central differences, blended by where the vertex sits.
				let nx = 0;
				let ny = 0;
				let nz = 0;
				let least = Number.POSITIVE_INFINITY;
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
					// A coarser level's material, its least full corner's: its voxels nearest the surface.
					if (nearest && (mask >> k) & 1 && density[i] < least) {
						least = density[i];
						best = material[i];
					}
				}
				if (nearest && isCube(best)) px = py = pz = 0.5;
				// Outward: down the gradient, from full toward empty.
				let len = Math.hypot(nx, ny, nz);
				if (len < 1e-9) {
					// A gradient that cancels out: the corners' own sides instead.
					nx = ny = nz = 0;
					for (let k = 0; k < 8; k++) {
						const s = (mask >> k) & 1 ? 1 : -1;
						nx += s * (CORNER[k][0] - 0.5);
						ny += s * (CORNER[k][1] - 0.5);
						nz += s * (CORNER[k][2] - 0.5);
					}
					len = Math.hypot(nx, ny, nz) || 1;
				}
				const v = vertices++;
				cellVertex[((z + 1) * CELLS + (y + 1)) * CELLS + (x + 1)] = v;
				// A sample sits at its voxel's middle: half a voxel in from the corner.
				outPositions[v * 3] = (x + px + 0.5) * voxel;
				outPositions[v * 3 + 1] = (y + py + 0.5) * voxel;
				outPositions[v * 3 + 2] = (z + pz + 0.5) * voxel;
				outNormals[v * 3] = -nx / len;
				outNormals[v * 3 + 1] = -ny / len;
				outNormals[v * 3 + 2] = -nz / len;
				outMaterials[v] = best;
			}
	if (vertices === 0) return null;
	if (level === 0) lightShaped(cx, cy, cz);
	// A quad round each edge from a voxel of this chunk that leaves the ground.
	let n = 0;
	let split = false;
	// A cell's place in cellVertex, and the steps to the cell before on each axis.
	const cellAt = (x: number, y: number, z: number) => ((z + 1) * CELLS + (y + 1)) * CELLS + (x + 1);
	const cellStep = [1, CELLS, CELLS * CELLS];
	for (let z = 0; z < CHUNK_SIZE; z++)
		for (let y = 0; y < CHUNK_SIZE; y++)
			for (let x = 0; x < CHUNK_SIZE; x++) {
				const i = at(x, y, z);
				const here = inside[i];
				for (let a = 0; a < 3; a++) {
					if (here === inside[i + step[a]]) continue;
					const [b, c] = OTHER[a];
					// The four cells, counter-clockwise seen from +a: v - b - c, v - c, v, v - b.
					const v = cellAt(x, y, z);
					const q0 = cellVertex[v - cellStep[b] - cellStep[c]];
					const q1 = cellVertex[v - cellStep[c]];
					const q2 = cellVertex[v];
					const q3 = cellVertex[v - cellStep[b]];
					// Facing +a where the inside is here, -a where it is past the edge; split from q1 to q3.
					const p1 = here ? q1 : q3;
					const p3 = here ? q3 : q1;
					outIndices[n] = q0;
					outIndices[n + 1] = p1;
					outIndices[n + 2] = p3;
					outIndices[n + 3] = p1;
					outIndices[n + 4] = q2;
					outIndices[n + 5] = p3;
					if (
						(isHard(outMaterials[q0]) ||
							isHard(outMaterials[q1]) ||
							isHard(outMaterials[q2]) ||
							isHard(outMaterials[q3])) &&
						vertices + 6 <= MOST_VERTICES
					) {
						split = true;
						vertices = hardFace(n + 3, hardFace(n, vertices));
					}
					n += 6;
				}
			}
	// Vertices only in the border cells, whose quads a neighbour draws: nothing here.
	if (n === 0) return null;
	if (split) vertices = dropUnused(vertices, n);
	return {
		x: cx,
		y: cy,
		z: cz,
		positions: outPositions.slice(0, vertices * 3),
		normals: outNormals.slice(0, vertices * 3),
		materials: outMaterials.slice(0, vertices),
		indices: outIndices.slice(0, n),
		side: voxel * CHUNK_SIZE,
	};
}

/**
 * The vertex of the cell from the window's sample (x, y, z) at the grid's own
 * voxels, into `cellPoint`, 0 to 1 across the cell, and its material; -1
 * where it has none.
 */
function pointOf(x: number, y: number, z: number, cx: number, cy: number, cz: number): number {
	const base = at(x, y, z);
	for (let k = 0; k < 8; k++) {
		const c = CORNER[k];
		const i = base + c[0] + c[1] * W + c[2] * W * W;
		cellFill[k] = density[i];
		cellMats[k] = material[i];
	}
	if (!crossingMean(cellFill, cellPoint)) return -1;
	const m = cellMaterial(cellFill, cellMats);
	shapeVertex(cellPoint, m, cx * CHUNK_SIZE + x, cy * CHUNK_SIZE + y, cz * CHUNK_SIZE + z);
	return m;
}

/**
 * The normals of the vertices their material moved: the mean of the faces
 * round each, by their area. A face past the chunk's cells has its corners
 * worked out from the window, as the neighbour works out its own, so the
 * two chunks agree along their side.
 */
function lightShaped(cx: number, cy: number, cz: number): void {
	const step = [1, W, W * W];
	const p = outPositions;
	/** Where in `outPositions` cell (x, y, z)'s vertex is: the chunk's own, or worked out into spare place `r`. */
	const corner = (x: number, y: number, z: number, r: number): number => {
		if (x >= -1 && y >= -1 && z >= -1 && x < CHUNK_SIZE && y < CHUNK_SIZE && z < CHUNK_SIZE)
			return cellVertex[((z + 1) * CELLS + (y + 1)) * CELLS + (x + 1)] * 3;
		pointOf(x, y, z, cx, cy, cz);
		const o = (MOST_VERTICES + r) * 3;
		p[o] = (x + cellPoint[0] + 0.5) * VOXEL_STUDS;
		p[o + 1] = (y + cellPoint[1] + 0.5) * VOXEL_STUDS;
		p[o + 2] = (z + cellPoint[2] + 0.5) * VOXEL_STUDS;
		return o;
	};
	const s = [0, 0, 0];
	for (let z = -1; z < CHUNK_SIZE; z++)
		for (let y = -1; y < CHUNK_SIZE; y++)
			for (let x = -1; x < CHUNK_SIZE; x++) {
				const v = cellVertex[((z + 1) * CELLS + (y + 1)) * CELLS + (x + 1)];
				if (v < 0 || !isShaped(outMaterials[v])) continue;
				let nx = 0;
				let ny = 0;
				let nz = 0;
				for (let a = 0; a < 3; a++) {
					const [b, c] = OTHER[a];
					for (let k = 0; k < 4; k++) {
						// The cell's edge along a, from sample s, and the four cells round it.
						s[0] = x;
						s[1] = y;
						s[2] = z;
						s[b] += k & 1;
						s[c] += k >> 1;
						const i = at(s[0], s[1], s[2]);
						const here = inside[i];
						if (here === inside[i + step[a]]) continue;
						// The steps back along b and c, as x, y and z.
						const bx = b === 0 ? 1 : 0;
						const by = b === 1 ? 1 : 0;
						const bz = b === 2 ? 1 : 0;
						const dx = c === 0 ? 1 : 0;
						const dy = c === 1 ? 1 : 0;
						const dz = c === 2 ? 1 : 0;
						const q0 = corner(s[0] - bx - dx, s[1] - by - dy, s[2] - bz - dz, 0);
						const q1 = corner(s[0] - dx, s[1] - dy, s[2] - dz, 1);
						const q2 = corner(s[0], s[1], s[2], 2);
						const q3 = corner(s[0] - bx, s[1] - by, s[2] - bz, 3);
						const ux = p[q2] - p[q0];
						const uy = p[q2 + 1] - p[q0 + 1];
						const uz = p[q2 + 2] - p[q0 + 2];
						const wx = p[q3] - p[q1];
						const wy = p[q3 + 1] - p[q1 + 1];
						const wz = p[q3 + 2] - p[q1 + 2];
						const f = here ? 1 : -1;
						nx += f * (uy * wz - uz * wy);
						ny += f * (uz * wx - ux * wz);
						nz += f * (ux * wy - uy * wx);
					}
				}
				const len = Math.hypot(nx, ny, nz);
				if (len < 1e-9) continue;
				outNormals[v * 3] = nx / len;
				outNormals[v * 3 + 1] = ny / len;
				outNormals[v * 3 + 2] = nz / len;
			}
}

/**
 * The triangle at index `n` given vertices of its own where its material is
 * hard, with the face's normal. How many vertices there are then.
 */
function hardFace(n: number, vertices: number): number {
	const [a, b, c] = [outIndices[n], outIndices[n + 1], outIndices[n + 2]];
	const p = outPositions;
	const ux = p[b * 3] - p[a * 3];
	const uy = p[b * 3 + 1] - p[a * 3 + 1];
	const uz = p[b * 3 + 2] - p[a * 3 + 2];
	const wx = p[c * 3] - p[a * 3];
	const wy = p[c * 3 + 1] - p[a * 3 + 1];
	const wz = p[c * 3 + 2] - p[a * 3 + 2];
	const nx = uy * wz - uz * wy;
	const ny = uz * wx - ux * wz;
	const nz = ux * wy - uy * wx;
	const len = Math.hypot(nx, ny, nz);
	if (len < 1e-9) return vertices;
	for (let k = 0; k < 3; k++) {
		const from = outIndices[n + k];
		if (!isHard(outMaterials[from])) continue;
		const to = vertices++;
		for (let i = 0; i < 3; i++) p[to * 3 + i] = p[from * 3 + i];
		outNormals[to * 3] = nx / len;
		outNormals[to * 3 + 1] = ny / len;
		outNormals[to * 3 + 2] = nz / len;
		outMaterials[to] = outMaterials[from];
		outIndices[n + k] = to;
	}
	return vertices;
}

/** The vertices no triangle uses any more left out, the rest in their order. How many are left. */
function dropUnused(vertices: number, n: number): number {
	remap.fill(-1, 0, vertices);
	for (let i = 0; i < n; i++) remap[outIndices[i]] = 0;
	let count = 0;
	for (let v = 0; v < vertices; v++) {
		if (remap[v] < 0) continue;
		for (let a = 0; a < 3; a++) {
			outPositions[count * 3 + a] = outPositions[v * 3 + a];
			outNormals[count * 3 + a] = outNormals[v * 3 + a];
		}
		outMaterials[count] = outMaterials[v];
		remap[v] = count++;
	}
	for (let i = 0; i < n; i++) outIndices[i] = remap[outIndices[i]];
	return count;
}
