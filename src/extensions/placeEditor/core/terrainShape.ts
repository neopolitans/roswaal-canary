/**
 * Where a cell's one vertex goes, for the mesher (`terrainMesh.ts`) and the
 * ray that meets what it draws (`terrainRay.ts`): the mean of the points
 * where the cell's edges leave the ground, then what its material does with
 * it. Placed once, from the cell's own eight samples.
 *
 * Fitted to heights read by raycasts from Studio, over a pad and a slope of
 * each material (21 Dec 2026). Brick and WoodPlanks are whole cubes: the
 * vertex is at its cell's middle. Concrete, Pavement and Cobblestone keep
 * to steps from the middle. With those the slopes agree to 0.005 studs, as
 * the smooth materials do. Rock, Basalt, Ice, Slate and CrackedLava are
 * roughened: each vertex moved a little each way, never out of its cell. How
 * far is Studio's; which way is a scatter of our own, so their bumps are as
 * rough as Studio's and lie elsewhere.
 */

import { AIR, TERRAIN_MATERIALS, WATER } from "../../../core/rbx/terrain.js";

/**
 * How full a voxel is by its stored byte, as the surface has it: 256ths,
 * where scripts are told 255ths (terrain.ts's occupancyFraction); 255, full.
 */
export const FILL = new Float32Array(256);
// A loop, not Float32Array.from: see terrainMesh.ts's scratch.
for (let q = 0; q < 256; q++) FILL[q] = q === 255 ? 1 : (q + 1) / 256;

const idOf = (name: (typeof TERRAIN_MATERIALS)[number]) => TERRAIN_MATERIALS.indexOf(name);
/** By material id, of the 64 a grid can hold: the step its vertices keep to, in cells; 0 none, CUBE the middle alone. */
const STEP = new Float32Array(64);
const CUBE = 4;
STEP[idOf("Brick")] = CUBE;
STEP[idOf("WoodPlanks")] = CUBE;
STEP[idOf("Concrete")] = 0.5;
STEP[idOf("Pavement")] = 0.25;
STEP[idOf("Cobblestone")] = 0.15;
/** The most its vertices are moved each way, in cells. */
const ROUGH = new Float32Array(64);
ROUGH[idOf("Rock")] = 0.3;
ROUGH[idOf("Basalt")] = 0.2;
ROUGH[idOf("Ice")] = 0.15;
ROUGH[idOf("Slate")] = 0.1;
ROUGH[idOf("CrackedLava")] = 0.1;

/** Whether its faces are each lit flat, their edges hard. */
export const isHard = (m: number): boolean => STEP[m] >= 0.5;
/** Whether its vertices are moved from where the voxels put them, so are lit by its faces. */
export const isShaped = (m: number): boolean => STEP[m] > 0 || ROUGH[m] > 0;
/** Whether it is drawn as whole cubes, at every level of detail. */
export const isCube = (m: number): boolean => STEP[m] === CUBE;

/** The corners of a cell, by bit: x 1, y 2, z 4. */
export const CORNER = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [k & 1, (k >> 1) & 1, (k >> 2) & 1]);

/**
 * A cell's material: the one with the most in its eight corners, the first
 * of equals. It agrees with Studio's raycasts at more borders than the
 * fullest corner's.
 */
export function cellMaterial(d: ArrayLike<number>, m: ArrayLike<number>): number {
	// Most cells are of one.
	let only: number = AIR;
	let mixed = false;
	for (let k = 0; k < 8; k++) {
		if (d[k] <= 0) continue;
		if (only === AIR) only = m[k];
		else if (m[k] !== only) mixed = true;
	}
	if (!mixed) return only;
	let best: number = AIR;
	let most = 0;
	for (let k = 0; k < 8; k++) {
		if (d[k] <= 0 || m[k] === AIR || m[k] === WATER || m[k] === best) continue;
		let sum = 0;
		for (let j = 0; j < 8; j++) if (m[j] === m[k]) sum += d[j];
		if (sum > most) {
			most = sum;
			best = m[k];
		}
	}
	return best;
}

/**
 * The mean of where the edges of a cell of the grid's own voxels leave the
 * ground, into `p`, 0 to 1 across the cell: an edge from a voxel with any
 * solid in it to an empty one, as far along as the voxel is full. Whether
 * any does.
 */
export function crossingMean(d: ArrayLike<number>, p: number[] | Float64Array): boolean {
	let px = 0;
	let py = 0;
	let pz = 0;
	let n = 0;
	for (let a = 0; a < 3; a++) {
		const bit = 1 << a;
		for (let k = 0; k < 8; k++) {
			if (k & bit) continue;
			const d0 = d[k];
			const d1 = d[k | bit];
			if (d0 > 0 === d1 > 0) continue;
			const t = d0 > 0 ? d0 : 1 - d1;
			px += (k & 1) + (a === 0 ? t : 0);
			py += ((k >> 1) & 1) + (a === 1 ? t : 0);
			pz += (k >> 2) + (a === 2 ? t : 0);
			n++;
		}
	}
	if (n === 0) return false;
	p[0] = px / n;
	p[1] = py / n;
	p[2] = pz / n;
	return true;
}

/** `p` as material `m` has it, in the cell whose first sample is the grid's (x, y, z). */
export function shapeVertex(
	p: number[] | Float64Array,
	m: number,
	x: number,
	y: number,
	z: number,
): void {
	const step = STEP[m];
	if (step > 0) {
		for (let a = 0; a < 3; a++) {
			const off = p[a] - 0.5;
			// To the nearest step, halves away from the middle.
			const k = Math.floor(Math.abs(off) / step + 0.5 + 1e-6);
			p[a] = 0.5 + (off < 0 ? -k : k) * step;
		}
		return;
	}
	const rough = ROUGH[m];
	if (rough === 0) return;
	let h = Math.imul(x, 0x2f6e2b1d) ^ Math.imul(y, 0x5a1c9e37) ^ Math.imul(z, 0x71d3a8c5);
	for (let a = 0; a < 3; a++) {
		h = Math.imul(h ^ (h >>> 15), 0x6c8e9d4b) + 0x3d4f5a27;
		h = Math.imul(h ^ (h >>> 13), 0x4b1f7a93);
		h ^= h >>> 16;
		const moved = p[a] + ((h >>> 0) / 0x7fffffff - 1) * rough;
		p[a] = moved < 0 ? 0 : moved > 1 ? 1 : moved;
	}
}
