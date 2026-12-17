/**
 * Rows moved where they are, for a drag: the lists both renderers upload
 * (partGroups) with a dragged model's rows written into them (listMove,
 * moveList) hold what the same lists made afresh from the moved scene hold,
 * row for row, after any number of moves; so do the Highlights' boxes and the
 * glow's spheres and boxes. And the drag's own shortcuts give what the code
 * they replace gave, to the bit: a row moved without making anything, the
 * scene moved without copying its sets, and the ray that leaves alone the
 * parts it cannot meet.
 */

import { describe, expect, it } from "vitest";
import { boxAround } from "../src/extensions/placeEditor/app/viewport/box.js";
import { boxChunk, type Chunk } from "../src/extensions/placeEditor/app/viewport/culling.js";
import {
	type Mat3,
	movedScene,
	moveRow,
	movingScene,
	type Rigid,
	rowMoved,
	sceneMoved,
} from "../src/extensions/placeEditor/app/viewport/drag.js";
import {
	glowBoxes,
	glowPlaces,
	glowSpheres,
	type RayHit,
	rayHit,
} from "../src/extensions/placeEditor/app/viewport/geometry.js";
import {
	type BoxRows,
	highlightBoxes,
	highlightPlaces,
} from "../src/extensions/placeEditor/app/viewport/highlightRect.js";
import {
	type ListMove,
	listMove,
	MOVE_GAP,
	moveBoxes,
	moveGlow,
	moveList,
	type PartGroup,
	partGroups,
	type RowList,
	sameRows,
} from "../src/extensions/placeEditor/app/viewport/rowMoves.js";
import {
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";
import { modelIds, place, random, someMove, turn } from "./rowplaces.js";

/** A row's fifteen words, as text: rows are the same when these are. */
function rowKey(data: Float32Array, i: number): string {
	return new Uint32Array(data.buffer, data.byteOffset + i * SCENE_STRIDE * 4, SCENE_STRIDE).join(
		",",
	);
}

const keys = (list: { data: Float32Array; count: number }) =>
	Array.from({ length: list.count }, (_, i) => rowKey(list.data, i));

const bits = (data: Float32Array) =>
	Array.from(new Uint32Array(data.buffer, data.byteOffset, data.length));

const LISTS = ["solid", "clear", "glass", "glow"] as const;
const listsOf = (groups: PartGroup[]) =>
	groups.flatMap((g) => LISTS.map((name) => ({ name, list: g[name], group: g })));

/** The Highlights' sets as the renderers gather them: each group's, with a reach of its own. */
function highlightSets(groups: PartGroup[]): BoxRows[] {
	return groups.flatMap((g, n) =>
		g.sets.map((rows) => ({ ...rows, reach: [0.5 + n / 10, 0.5, 0.5 + n / 20] as const })),
	);
}

/**
 * A list's chunks hold every row once, in order, each one's box the box round
 * its rows where they now are; and the rows `ids` names are in chunks of
 * their own.
 */
function chunksFit(list: RowList, ids: ReadonlySet<number>): void {
	const chunks = list.chunks as Chunk[];
	const words = new Uint32Array(list.data.buffer, list.data.byteOffset, list.data.length);
	let next = 0;
	for (const chunk of chunks) {
		expect(chunk.first).toBe(next);
		expect(chunk.count).toBeGreaterThan(0);
		next += chunk.count;
		const tight: Chunk = { first: chunk.first, count: chunk.count, min: [0, 0, 0], max: [0, 0, 0] };
		boxChunk(tight, list.data);
		expect([chunk.min, chunk.max]).toEqual([tight.min, tight.max]);
		const dragged = new Set<boolean>();
		for (let i = chunk.first; i < chunk.first + chunk.count; i++)
			dragged.add(ids.has(words[i * SCENE_STRIDE + 13]));
		expect(dragged.size).toBe(1);
	}
	expect(next).toBe(list.count);
}

describe("a drag's rows, moved where the renderers uploaded them", () => {
	const MODELS = 12;
	const rand = random(20261217);
	const base = place(rand, MODELS, 90);
	const options = { glassHides: true, slots: [0, 2, 3], glow: true };

	it("lays the place out with rows to move in every kind of list", () => {
		const groups = partGroups(base, options);
		const ids = modelIds(base, 3, MODELS);
		const found = new Set(
			listsOf(groups)
				.filter(({ list }) => list && listMove(list, ids))
				.map(({ name }) => name),
		);
		expect([...found].sort()).toEqual([...LISTS].sort());
		// Each mesh here has a group of its own; the one that is not, its parts with the boxes.
		expect(groups.filter((g) => g.kind === "mesh").map((g) => g.slot)).toEqual([null, 0, 2, 3]);
	});

	for (const glassHides of [true, false])
		for (const glow of [true, false])
			it(`holds what the moved scene's own lists hold, after many moves (Glass ${glassHides ? "hides" : "shown through"}, ${glow ? "glow lists" : "no glow lists"})`, () => {
				const opts = { ...options, glassHides, glow };
				const lit = new Set<number>([...modelIds(base, 3, MODELS)].filter((id) => id % 3 === 0));
				for (const id of modelIds(base, 7, MODELS)) if (id % 4 === 0) lit.add(id);
				for (const model of [3, 9]) {
					const ids = modelIds(base, model, MODELS);
					const groups = partGroups(base, opts);
					const lists = listsOf(groups).flatMap(({ list }) => (list ? [list] : []));
					// What the GPU holds: each list as first uploaded, then the runs after each move.
					const uploaded = new Map<RowList, Float32Array>(lists.map((l) => [l, l.data.slice()]));
					const moves = lists.flatMap((l): ListMove[] => {
						const move = listMove(l, ids);
						return move ? [move] : [];
					});
					expect(moves.length).toBeGreaterThan(3);
					const hlSets = highlightSets(groups);
					const boxes = highlightBoxes(hlSets, lit);
					const boxMove = highlightPlaces(hlSets, lit, ids);
					expect(boxMove).not.toBeNull();
					const spheres = glowSpheres(base);
					const glowing = glowBoxes(base);
					const glowMove = glowPlaces(base, ids);
					const moving = movingScene(base, ids);
					for (let step = 0; step < 10; step++) {
						const m = someMove(rand);
						const scene = movedScene(moving, m);
						const fresh = sceneMoved(base, ids, m);
						// The scene itself, to the bit, with no set copied but at the start.
						for (const set of ["kinds", "translucent"] as const)
							for (const kind of SCENE_KINDS)
								expect(bits(scene[set][kind].data)).toEqual(bits(fresh[set][kind].data));
						expect(sameRows(base, scene)).toBe(true);
						for (const move of moves) {
							moveList(move, scene);
							const gpu = uploaded.get(move.list) as Float32Array;
							for (let i = 0; i < move.runs.length; i += 2)
								gpu.set(
									move.list.data.subarray(
										move.runs[i] * SCENE_STRIDE,
										(move.runs[i] + move.runs[i + 1]) * SCENE_STRIDE,
									),
									move.runs[i] * SCENE_STRIDE,
								);
						}
						if (boxMove) moveBoxes(boxMove, boxes, scene);
						moveGlow(glowMove, spheres, glowing, scene);
						// Against the lists a renderer given the moved scene whole would make.
						const again = listsOf(partGroups(fresh, opts));
						const mine = listsOf(groups);
						expect(mine.map(({ list }) => list?.count ?? 0)).toEqual(
							again.map(({ list }) => list?.count ?? 0),
						);
						mine.forEach(({ name, list }, n) => {
							const other = again[n].list;
							if (!list || !other) return;
							// What was uploaded is the list's copy, whole.
							expect(bits(uploaded.get(list) as Float32Array)).toEqual(bits(list.data));
							// Sorted into chunks, a list's order is its own: the same rows, each once.
							if (name === "solid" || name === "glass")
								expect(keys(list).sort()).toEqual(keys(other).sort());
							else expect(bits(list.data)).toEqual(bits(other.data));
							// Its chunks' boxes are round their rows where they now are.
							if (list.chunks) chunksFit(list, ids);
						});
						const freshGroups = partGroups(fresh, opts);
						expect(bits(boxes)).toEqual(bits(highlightBoxes(highlightSets(freshGroups), lit)));
						const freshSpheres = glowSpheres(fresh);
						const freshBoxes = glowBoxes(fresh);
						for (const which of ["neon", "lava"] as const) {
							expect(bits(spheres[which])).toEqual(bits(freshSpheres[which]));
							expect(bits(glowing[which])).toEqual(bits(freshBoxes[which]));
						}
					}
				}
			}, 60_000);

	it("uploads a model's rows in a few runs, and leaves the rest of a list as it was", () => {
		const ids = modelIds(base, 5, MODELS);
		const groups = partGroups(base, options);
		const before = partGroups(base, options);
		const m = someMove(rand);
		const scene = movedScene(movingScene(base, ids), m);
		listsOf(groups).forEach(({ list }, n) => {
			const was = listsOf(before)[n].list;
			if (!list || !was) return;
			const move = listMove(list, ids);
			if (!move) {
				expect(bits(list.data)).toEqual(bits(was.data));
				return;
			}
			moveList(move, scene);
			const words = new Uint32Array(list.data.buffer, list.data.byteOffset, list.data.length);
			const inRun = new Uint8Array(list.count);
			for (let i = 0; i < move.runs.length; i += 2)
				for (let r = move.runs[i]; r < move.runs[i] + move.runs[i + 1]; r++) inRun[r] = 1;
			for (let i = 0; i < list.count; i++) {
				const dragged = ids.has(words[i * SCENE_STRIDE + 13]);
				// Every dragged row is in a run; a row that is not dragged is as it was.
				if (dragged) expect(inRun[i]).toBe(1);
				else expect(rowKey(list.data, i)).toBe(rowKey(was.data, i));
			}
			// Runs lie apart by more than the gap, or they would be one.
			for (let i = 2; i < move.runs.length; i += 2)
				expect(move.runs[i] - (move.runs[i - 2] + move.runs[i - 1])).toBeGreaterThan(MOVE_GAP);
			expect(move.runs.length / 2).toBeLessThanOrEqual(move.at.length);
		});
	});

	it("finds no rows to move for ids the place does not have", () => {
		const groups = partGroups(base, options);
		for (const { list } of listsOf(groups))
			if (list) expect(listMove(list, new Set([999_999]))).toBeNull();
		expect(highlightPlaces(highlightSets(groups), new Set([5]), new Set([999_999]))).toEqual([]);
		expect(glowPlaces(base, new Set([999_999]))).toEqual([]);
	});

	it("leaves a Highlight's fully transparent parts where they are, and gives up on rows it cannot place", () => {
		const groups = partGroups(base, options);
		const ids = modelIds(base, 3, MODELS);
		const lit = new Set(ids);
		const ghost = groups.find((g) => g.sets.length > 0)?.sets[0] as BoxRows;
		// Rows in neither of the scene's sets (`from` null) are not moved; rows from nowhere known cannot be.
		const still = highlightPlaces([{ ...ghost, from: null }], lit, ids);
		expect(still).toEqual([]);
		const words = new Uint32Array(ghost.data.buffer, ghost.data.byteOffset, ghost.data.length);
		const any = Array.from({ length: ghost.count }, (_, i) => words[i * SCENE_STRIDE + 13]);
		expect(
			highlightPlaces([{ data: ghost.data, count: ghost.count }], new Set(any), new Set(any)),
		).toBeNull();
	});

	it("tells a scene with other rows, or anything else changed, from the one it was", () => {
		const moved = movedScene(movingScene(base, modelIds(base, 1, MODELS)), someMove(rand));
		expect(sameRows(base, moved)).toBe(true);
		expect(sameRows(base, { ...moved, lights: [1, 2, 3] })).toBe(false);
		expect(sameRows(base, { ...moved, meshes: [] })).toBe(false);
		const fewer = {
			...moved.kinds,
			block: { ...moved.kinds.block, count: moved.kinds.block.count - 1 },
		};
		expect(sameRows(base, { ...moved, kinds: fewer })).toBe(false);
	});
});

describe("a drag's shortcuts", () => {
	/** moveRow as it was before it stopped making arrays (1.1.0-canary.394). */
	function moveRowPlain(row: { [i: number]: number }, m: Rigid): void {
		const apply = (r: Mat3, v: readonly number[]) =>
			[0, 1, 2].map((i) => r[i * 3] * v[0] + r[i * 3 + 1] * v[1] + r[i * 3 + 2] * v[2]);
		for (let j = 0; j < 3; j++) {
			const col = apply(m.r, [row[j * 3], row[j * 3 + 1], row[j * 3 + 2]]);
			for (let a = 0; a < 3; a++) row[j * 3 + a] = col[a];
		}
		const at = apply(m.r, [row[9], row[10], row[11]]).map((v, a) => v + m.t[a]);
		for (let a = 0; a < 3; a++) row[9 + a] = at[a];
	}

	it("moves a row to the bit as before, in place or into another", () => {
		const rand = random(7);
		const scene = place(rand, 3, 60);
		for (let step = 0; step < 40; step++) {
			const m = someMove(rand);
			for (const kind of SCENE_KINDS) {
				const { data, count } = scene.kinds[kind];
				for (let i = 0; i < count; i++) {
					const row = data.slice(i * SCENE_STRIDE, (i + 1) * SCENE_STRIDE);
					const plain = row.slice();
					moveRowPlain(plain, m);
					const inPlace = row.slice();
					moveRow(inPlace, m);
					const into = row.slice();
					rowMoved(data, i * SCENE_STRIDE, into, 0, m);
					expect(bits(inPlace)).toEqual(bits(plain));
					expect(bits(into)).toEqual(bits(plain));
				}
			}
		}
	});

	it("finds the box round a model's parts as before, making nothing for a corner", () => {
		/** boxAround's corners as they were found before (1.1.0-canary.394). */
		const plain = (rows: readonly ArrayLike<number>[], r: readonly number[]) => {
			const lo = [Infinity, Infinity, Infinity];
			const hi = [-Infinity, -Infinity, -Infinity];
			for (const w of rows)
				for (let c = 0; c < 8; c++) {
					const s = [c & 1 ? 0.5 : -0.5, c & 2 ? 0.5 : -0.5, c & 4 ? 0.5 : -0.5];
					const v = [0, 1, 2].map(
						(a) => w[9 + a] + w[a] * s[0] + w[3 + a] * s[1] + w[6 + a] * s[2],
					);
					for (let j = 0; j < 3; j++) {
						const along = v[0] * r[j] + v[1] * r[3 + j] + v[2] * r[6 + j];
						lo[j] = Math.min(lo[j], along);
						hi[j] = Math.max(hi[j], along);
					}
				}
			const mid = [0, 1, 2].map((j) => (lo[j] + hi[j]) / 2);
			const column = (j: number) => [r[j], r[3 + j], r[6 + j]].map((v) => v * (hi[j] - lo[j]));
			const centre = [0, 1, 2].map(
				(a) => r[a * 3] * mid[0] + r[a * 3 + 1] * mid[1] + r[a * 3 + 2] * mid[2],
			);
			const out = new Float32Array(SCENE_STRIDE);
			out.set([...column(0), ...column(1), ...column(2), ...centre]);
			return out;
		};
		const rand = random(5);
		const scene = place(rand, 4, 50);
		for (const kind of SCENE_KINDS) {
			const { data, count } = scene.kinds[kind];
			const rows = Array.from({ length: count }, (_, i) =>
				data.subarray(i * SCENE_STRIDE, (i + 1) * SCENE_STRIDE),
			);
			if (rows.length === 0) continue;
			const pivot = turn(rand);
			expect(bits(boxAround(rows, pivot))).toEqual(bits(plain(rows, pivot)));
			expect(bits(boxAround(rows))).toEqual(bits(plain(rows, [1, 0, 0, 0, 1, 0, 0, 0, 1])));
		}
	});

	it("moves a row of plain numbers, a pivot's place, as before", () => {
		const rand = random(11);
		for (let step = 0; step < 50; step++) {
			const m = someMove(rand);
			const row = Array.from({ length: 12 }, () => rand() * 100 - 50);
			const plain = [...row];
			moveRowPlain(plain, m);
			moveRow(row, m);
			expect(row).toEqual(plain);
		}
	});

	it("meets the same part at the same place as the ray that asked every part", () => {
		const rand = random(99);
		const scene = place(rand, 10, 80);
		const skipped = modelIds(scene, 2, 10);
		let hits = 0;
		for (let n = 0; n < 400; n++) {
			const o = [rand() * 900 - 450, rand() * 300 - 50, rand() * 900 - 450];
			// Toward the place, mostly: at a part's middle, or anywhere.
			const data = scene.kinds.block.data;
			const row = Math.floor(rand() * scene.kinds.block.count) * SCENE_STRIDE;
			const aim =
				rand() < 0.7
					? [data[row + 9], data[row + 10], data[row + 11]].map((v) => v + rand() * 4 - 2)
					: [rand() * 600 - 300, rand() * 100, rand() * 600 - 300];
			// A ray of any length, as the camera's is not of length 1.
			const k = 0.2 + rand() * 3;
			const d = aim.map((v, a) => (v - o[a]) * k);
			const skip = n % 2 ? (id: number) => skipped.has(id) : undefined;
			const hit = rayHit(scene, o, d, skip);
			expect(hit).toEqual(rayHitPlain(scene, o, d, skip));
			if (hit) hits++;
		}
		expect(hits).toBeGreaterThan(200);
	});
});

/** rayHit as it was before it left alone the parts its line misses (1.1.0-canary.394). */
function rayHitPlain(
	scene: PlaceScene,
	o: number[],
	d: number[],
	skip?: (id: number) => boolean,
): RayHit | null {
	let best = Infinity;
	let found: { id: number; at: number; data: Float32Array; local: number[] } | null = null;
	for (const set of [scene.kinds, scene.translucent])
		for (const kind of SCENE_KINDS) {
			const { data, count } = set[kind];
			const words = new Uint32Array(data.buffer, data.byteOffset, data.length);
			for (let i = 0; i < count; i++) {
				const at = i * SCENE_STRIDE;
				if (skip?.(words[at + 13])) continue;
				// Into the part's unit space: each column's share, over its length squared.
				const ox = o[0] - data[at + 9];
				const oy = o[1] - data[at + 10];
				const oz = o[2] - data[at + 11];
				const lo = [0, 0, 0];
				const ld = [0, 0, 0];
				for (let a = 0; a < 3; a++) {
					const cx = data[at + a * 3];
					const cy = data[at + a * 3 + 1];
					const cz = data[at + a * 3 + 2];
					const ss = cx * cx + cy * cy + cz * cz || 1e-9;
					lo[a] = (cx * ox + cy * oy + cz * oz) / ss;
					ld[a] = (cx * d[0] + cy * d[1] + cz * d[2]) / ss;
				}
				let near = -Infinity;
				let far = Infinity;
				// The face the ray comes in through, in unit space; null for a round one.
				let face: number[] | null = null;
				const enter = (t: number, normal: number[] | null) => {
					if (t <= near) return;
					near = t;
					face = normal;
				};
				// The unit box's slabs, along each axis.
				const slab = (a: number) => {
					if (Math.abs(ld[a]) < 1e-12) {
						if (Math.abs(lo[a]) > 0.5) far = -Infinity;
						return;
					}
					let t0 = (-0.5 - lo[a]) / ld[a];
					let t1 = (0.5 - lo[a]) / ld[a];
					if (t0 > t1) [t0, t1] = [t1, t0];
					const normal = [0, 0, 0];
					normal[a] = ld[a] > 0 ? -1 : 1;
					enter(t0, normal);
					far = Math.min(far, t1);
				};
				// Inside a circle of radius 0.5 across axes `a` and `b`.
				const round = (axes: number[]) => {
					let qa = 0;
					let qb = 0;
					let qc = -0.25;
					for (const a of axes) {
						qa += ld[a] * ld[a];
						qb += 2 * lo[a] * ld[a];
						qc += lo[a] * lo[a];
					}
					const disc = qb * qb - 4 * qa * qc;
					if (disc < 0 || qa < 1e-12) {
						if (qc > 0) far = -Infinity;
						return;
					}
					const r = Math.sqrt(disc);
					enter((-qb - r) / (2 * qa), null);
					far = Math.min(far, (-qb + r) / (2 * qa));
				};
				if (kind === "ball") round([0, 1, 2]);
				else if (kind === "cylinder") {
					slab(0);
					round([1, 2]);
				} else {
					slab(0);
					slab(1);
					slab(2);
					// A wedge is solid where y <= z: its slope runs from the back's top to the front's foot.
					if (kind === "wedge") {
						const f0 = lo[1] - lo[2];
						const f1 = ld[1] - ld[2];
						if (Math.abs(f1) < 1e-12) {
							if (f0 > 0) far = -Infinity;
						} else if (f1 > 0) far = Math.min(far, -f0 / f1);
						else enter(-f0 / f1, [0, 1, -1]);
					}
				}
				if (near > far || far <= 0 || near <= 0) continue;
				if (near < best) {
					best = near;
					// A round face looks out from the middle (a cylinder's, from its axis).
					const local =
						(face as number[] | null) ??
						lo.map((v, a) => (kind === "cylinder" && a === 0 ? 0 : v + ld[a] * near));
					found = { id: words[at + 13], at, data, local };
				}
			}
		}
	if (!found) return null;
	// Back to the world: a unit-space gradient through each column over its length squared.
	const { at, data, local } = found;
	const n = [0, 0, 0];
	for (let a = 0; a < 3; a++) {
		const cx = data[at + a * 3];
		const cy = data[at + a * 3 + 1];
		const cz = data[at + a * 3 + 2];
		const ss = cx * cx + cy * cy + cz * cz || 1e-9;
		for (const [k, c] of [cx, cy, cz].entries()) n[k] += (local[a] * c) / ss;
	}
	const len = Math.hypot(n[0], n[1], n[2]) || 1;
	return { id: found.id, t: best, normal: n.map((v) => v / len) };
}
