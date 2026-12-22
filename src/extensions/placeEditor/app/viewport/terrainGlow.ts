/**
 * The halo round CrackedLava terrain's cracks (lavaHalo, from Level 22), as
 * CrackedLava parts have: what of the ground gives light to the glow's
 * source, and the shader that draws it there.
 *
 * Of the ground only the triangles with CrackedLava on them are drawn, from
 * the blocks' own vertices with an index list of their own, against the
 * place's depth. Made only where the terrain has CrackedLava and the level
 * draws the halo; the pipeline is a module of its own, so no place's shaders
 * carry it.
 */

import { MATERIALS } from "../../core/materials.js";
import { BLEND_ONE, BLEND_SHIFT, type TerrainBlock } from "../../core/terrainScene.js";

/** The CrackedLava material's row in MATERIALS. */
export const LAVA_ROW = MATERIALS.findIndex((m) => m.name === "CrackedLava");

/** One block's CrackedLava: its triangles, and the box round them (world, studs). */
export interface TerrainLava {
	indices: Uint32Array;
	min: [number, number, number];
	max: [number, number, number];
}

/** A block's CrackedLava, a triangle that only blends some in with it; null with none. */
export function terrainLava(block: TerrainBlock): TerrainLava | null {
	if (!block.rows.includes(LAVA_ROW)) return null;
	const { vertices: v, blend, indices, origin } = block;
	const found: number[] = [];
	const min: [number, number, number] = [Infinity, Infinity, Infinity];
	const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
	for (let t = 0; t < indices.length; t += 3) {
		const i = indices[t];
		// A triangle's materials are on each of its vertices: see packBlock.
		let lava = (Math.round(-v[i * 6 + 5] - 2) & 63) === LAVA_ROW;
		if (!lava && blend[i * 2] >>> BLEND_SHIFT !== BLEND_ONE)
			lava = (blend[i * 2] & 63) === LAVA_ROW || (blend[i * 2 + 1] & 63) === LAVA_ROW;
		if (!lava) continue;
		for (let k = 0; k < 3; k++) {
			const j = indices[t + k];
			found.push(j);
			for (let a = 0; a < 3; a++) {
				const w = v[j * 6 + a] + origin[a];
				if (w < min[a]) min[a] = w;
				if (w > max[a]) max[a] = w;
			}
		}
	}
	if (found.length === 0) return null;
	const out = new Uint32Array(found.length);
	for (let i = 0; i < found.length; i++) out[i] = found[i];
	return { indices: out, min, max };
}

/** The boxes as glowSpheres lists a part: its middle, then half its diagonal. */
export function lavaSpheres(found: readonly TerrainLava[]): Float32Array {
	const out = new Float32Array(found.length * 4);
	found.forEach(({ min, max }, i) => {
		const half = min.map((v, a) => (max[a] - v) / 2);
		out.set([...half.map((h, a) => min[a] + h), Math.hypot(...half)], i * 4);
	});
	return out;
}

/** The boxes as glowBoxes lists a part, after `parts`: twelve floats each. */
export function lavaBoxes(parts: Float32Array, found: readonly TerrainLava[]): Float32Array {
	const out = new Float32Array(parts.length + found.length * 12);
	out.set(parts);
	found.forEach(({ min, max }, i) => {
		const side = min.map((v, a) => max[a] - v);
		out.set(
			[side[0], 0, 0, 0, side[1], 0, 0, 0, side[2], ...side.map((s, a) => min[a] + s / 2)],
			parts.length + i * 12,
		);
	});
	return out;
}

/**
 * The fragment shader, after the place's own shader and drawn from its
 * vsTerrain: glowNear's CrackedLava, by the ground's textures from three
 * sides and its two materials' shares as surface() has them. `near`, `far`:
 * where the glow fades out (glowSource).
 */
export const terrainGlowWgsl = (near: number, far: number) => /* wgsl */ `
@fragment fn fsTerrainGlow(i: VOut) -> @location(0) vec4f {
	let dx = dpdx(i.world);
	let dy = dpdy(i.world);
	let m = terrainMix(i);
	var row = m.row;
	var share = 1.0 - m.w2;
	if (row != ${LAVA_ROW}u) {
		row = m.row2;
		share = m.w2;
	}
	let away = distance(i.world, u.camPos.xyz);
	if (row != ${LAVA_ROW}u || away >= ${far}.0) { return vec4f(0.0); }
	let b = u.mats[row * 3u + 1u];
	let tex = u.mats[row * 3u + 2u];
	let layer = i32(b.w) - 1;
	var crack: f32;
	if ((u32(tex.z + 0.5) & 1u) == 1u && layer >= 0) {
		crack = terrainLook(i.local, i.normal, tex.x, layer, dx, dy, false).g;
	} else {
		crack = pattern(14u, faceUv(i.local, i.normal), b.x).z;
	}
	let light = min(lavaLight(crack * share), vec3f(1.0)) * 0.2;
	return vec4f(light * (1.0 - smoothstep(${near}.0, ${far}.0, away)), 0.0);
}
`;
