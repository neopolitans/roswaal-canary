/**
 * Places for the tests of rows moved where they are (a drag): models of parts
 * of every kind the 3D view draws rows for, as plain scene data, and the
 * moves a drag might make of them.
 */

import {
	type Mat3,
	mul,
	quarterTurn,
	type Rigid,
} from "../src/extensions/placeEditor/app/viewport/drag.js";
import { MATERIALS } from "../src/extensions/placeEditor/core/materials.js";
import {
	MESH_SLOT,
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
} from "../src/extensions/placeEditor/core/scene.js";

/** The same numbers every run. */
export function random(seed: number): () => number {
	let s = seed >>> 0;
	return () => {
		s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
		return s / 2 ** 32;
	};
}

const material = (name: string) => MATERIALS.findIndex((m) => m.name === name);
const SOLID = ["Plastic", "Metal", "Neon", "CrackedLava", "SmoothPlastic"].map(material);
const SEEN = ["Plastic", "Glass", "Neon", "Glass", "ForceField"].map(material);

/** A turn about a random axis by a random angle. */
export function turn(rand: () => number): number[] {
	const axis = [rand() - 0.5, rand() - 0.5, rand() - 0.5];
	const len = Math.hypot(axis[0], axis[1], axis[2]) || 1;
	const [x, y, z] = axis.map((v) => v / len);
	const a = rand() * Math.PI * 2;
	const c = Math.cos(a);
	const s = Math.sin(a);
	const t = 1 - c;
	return [
		t * x * x + c,
		t * x * y - s * z,
		t * x * z + s * y,
		t * x * y + s * z,
		t * y * y + c,
		t * y * z - s * x,
		t * x * z - s * y,
		t * y * z + s * x,
		t * z * z + c,
	];
}

/**
 * A place of `models` models, each of `each` parts near one another: of
 * every kind, solid and see-through, some Neon, CrackedLava and Glass, some
 * larger than a chunk's cell, the MeshParts of four meshes. A model's parts'
 * ids run on from the last's; every fifth part of a model shares its id with
 * the one before it, as the parts drawn for a union share the union's.
 */
export function place(rand: () => number, models: number, each: number): PlaceScene {
	const rows: Record<"kinds" | "translucent", Record<string, number[]>> = {
		kinds: {},
		translucent: {},
	};
	for (const set of ["kinds", "translucent"] as const)
		for (const kind of SCENE_KINDS) rows[set][kind] = [];
	let id = 1;
	for (let model = 0; model < models; model++) {
		const middle = [rand() * 600 - 300, rand() * 100, rand() * 600 - 300];
		for (let p = 0; p < each; p++) {
			const kind = SCENE_KINDS[Math.floor(rand() * SCENE_KINDS.length)];
			const seen = rand() < 0.25;
			const r = turn(rand);
			const big = rand() < 0.05 ? 60 : 6;
			const size = [1 + rand() * big, 1 + rand() * big, 1 + rand() * big];
			const at = middle.map((v) => v + rand() * 80 - 40);
			const list = seen ? SEEN : SOLID;
			let look = list[Math.floor(rand() * list.length)] | (Math.floor(rand() * 200) << 8);
			if (kind === "mesh") look += (1 + Math.floor(rand() * 4)) * MESH_SLOT;
			// A row: each axis of the turn times its size, the middle, then colour, id and look.
			const row: number[] = [];
			for (let j = 0; j < 3; j++) for (let a = 0; a < 3; a++) row.push(r[a * 3 + j] * size[j]);
			if (p % 5 !== 4) id++;
			row.push(...at, Math.floor(rand() * 2 ** 32), id, look >>> 0);
			rows[seen ? "translucent" : "kinds"][kind].push(...row);
		}
	}
	const sets = (set: "kinds" | "translucent") =>
		Object.fromEntries(
			SCENE_KINDS.map((kind) => {
				const list = rows[set][kind];
				const data = new Float32Array(list.length);
				const words = new Uint32Array(data.buffer);
				list.forEach((v, i) => {
					if (i % SCENE_STRIDE < 12) data[i] = v;
					else words[i] = v;
				});
				return [kind, { data, count: list.length / SCENE_STRIDE }];
			}),
		) as PlaceScene["kinds"];
	return {
		kinds: sets("kinds"),
		translucent: sets("translucent"),
		centre: [0, 0, 0],
		radius: 400,
		transparent: 0,
	};
}

/** The ids of a model's parts, `each` a model: its place among the models. */
export function modelIds(scene: PlaceScene, model: number, models: number): Set<number> {
	let top = 0;
	for (const set of [scene.kinds, scene.translucent])
		for (const kind of SCENE_KINDS) {
			const words = new Uint32Array(set[kind].data.buffer);
			for (let i = 0; i < set[kind].count; i++) top = Math.max(top, words[i * SCENE_STRIDE + 13]);
		}
	const per = Math.ceil(top / models);
	const out = new Set<number>();
	for (let i = model * per + 1; i <= (model + 1) * per; i++) out.add(i);
	return out;
}

/** A move a drag might make: a quarter turn or none, or any turn, and a slide. */
export function someMove(rand: () => number): Rigid {
	const kind = rand();
	const r: Mat3 =
		kind < 0.3
			? [1, 0, 0, 0, 1, 0, 0, 0, 1]
			: kind < 0.6
				? mul(quarterTurn([0, 1, 0]), quarterTurn([1, 0, 0]))
				: turn(rand);
	return { r, t: [rand() * 300 - 150, rand() * 60 - 30, rand() * 300 - 150] };
}
