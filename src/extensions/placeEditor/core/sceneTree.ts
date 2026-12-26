/**
 * A place's scene after a change to its tree (a duplicate, a group, a tile, a
 * delete, a move, a rename, or any of them undone), as what changed from the
 * scene before it.
 *
 * A scene names each instance by its row in the outline, and such a change
 * numbers every instance after it anew. So the host sends first where each
 * number went (`ids`, a few runs for most changes), and the viewer numbers
 * the scene it has by them. What is not then as it should be is sent: rows as
 * `ScenePatch` has them, and of each list the stretches to take from the old
 * one and what is new between them.
 *
 * Which instance became which is told by its referent, and is a guess: a
 * binary place gives a deleted one's referent to another. Nothing rests on
 * it. The host numbers its own copy of the scene before by the same function
 * the viewer uses, and compares all of it with the scene now, so a wrong
 * guess is a longer patch and never another scene.
 */

import {
	MESH_SLOT,
	NO_SHADOW,
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
	type SceneKind,
	type SceneMesh,
	type SketchStyles,
} from "./scene.js";
import { SCENE_FIELDS, type SceneField, type ScenePatch, sameGhosts } from "./sceneDiff.js";
import { renumberedUnion } from "./unions.js";

type Rows = { data: Float32Array; count: number };
type RowSets = Record<SceneKind, Rows>;
type Ref = number | string;

/** The lists a patch says as stretches of the old one, and how many numbers each item of one is. */
const LISTS = {
	locked: 1,
	images: 1,
	meshes: 1,
	lights: 20,
	lightParts: 1,
	unions: 1,
	unionsDrawn: 1,
	unionCuts: 1,
	unionBoxes: 1,
	sketchIgnore: 1,
	beams: 1,
	emitters: 1,
	attachments: 1,
	joints: 1,
	styleRows: 2,
} as const;
type ListName = keyof typeof LISTS;

/** A list, in order: `[from, count]` items of the old one, or new items. */
export type ListChange = ([from: number, count: number] | { add: unknown[] })[];

/** What a change to the tree says beside its rows and its whole fields. */
export interface TreeChange {
	/** How many ids there were. */
	was: number;
	/** Where each id went: from, how many, to, for each run. An id in none of them is gone. */
	ids: number[];
	lists: Partial<Record<ListName, ListChange>>;
	/** The pivots that are not as they were, and those there no longer. */
	pivots?: { set: Record<number, number[]>; gone: number[] };
	/** The parts of the scene there no longer. */
	gone: SceneField[];
}

/** `changed` are ids as they now are. */
export type TreePatch = ScenePatch & { tree: TreeChange };

/** The most meshes a row's look can name. */
const MOST_MESHES = NO_SHADOW / MESH_SLOT - 1;

const LOOK = 14;
const ID = 13;

function words(rows: Rows): Uint32Array {
	return new Uint32Array(rows.data.buffer, rows.data.byteOffset, rows.count * SCENE_STRIDE);
}

/** Whether two values would be the same to a viewer, part for part. */
function alike(a: unknown, b: unknown): boolean {
	if (a === b || (a !== a && b !== b)) return true;
	if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
	if (Array.isArray(a) !== Array.isArray(b)) return false;
	if (Array.isArray(a) && Array.isArray(b)) {
		if (a.length !== b.length) return false;
		for (let i = 0; i < a.length; i++) if (!alike(a[i], b[i])) return false;
		return true;
	}
	const x = a as Record<string, unknown>;
	const y = b as Record<string, unknown>;
	const keys = Object.keys(x);
	if (keys.length !== Object.keys(y).length) return false;
	for (const key of keys) if (!Object.hasOwn(y, key) || !alike(x[key], y[key])) return false;
	return true;
}

// -- where each id went ------------------------------------------------------

/** The runs of ids from an outline whose instances have the referents `was` to one of `now`. */
function idRuns(was: readonly (Ref | undefined)[], now: readonly (Ref | undefined)[]): number[] {
	const at = new Map<Ref, number>();
	now.forEach((ref, id) => {
		if (ref !== undefined) at.set(ref, id);
	});
	const runs: number[] = [];
	was.forEach((ref, id) => {
		const to = ref === undefined ? undefined : at.get(ref);
		if (to === undefined || ref === undefined) return;
		// One each: two ids may not become one.
		at.delete(ref);
		const last = runs.length - 3;
		if (last >= 0 && runs[last] + runs[last + 1] === id && runs[last + 2] + runs[last + 1] === to)
			runs[last + 1]++;
		else runs.push(id, 1, to);
	});
	return runs;
}

/** What an id has become, or -1 for one that is gone. */
type IdTo = (id: number) => number;

/** `ids` as a function, and whether every id is as it was. */
function idTable({ was, ids: runs }: TreeChange): { to: IdTo; same: boolean } {
	const table = new Int32Array(was).fill(-1);
	for (let r = 0; r < runs.length; r += 3)
		for (let i = 0; i < runs[r + 1]; i++) table[runs[r] + i] = runs[r + 2] + i;
	return { to: (id) => table[id] ?? -1, same: table.every((to, id) => to === id) };
}

const idsBy = (ids: readonly number[], to: IdTo) => ids.map(to).filter((id) => id >= 0);

/** Items that each hold the id they are of as `key`, numbered by `to`; those gone left out. */
function itemsBy<K extends string, T extends Record<K, number>>(
	items: readonly T[],
	key: K,
	to: IdTo,
): T[] {
	const out: T[] = [];
	for (const item of items) {
		const id = to(item[key]);
		if (id >= 0) out.push(id === item[key] ? item : { ...item, [key]: id });
	}
	return out;
}

/**
 * Each part of a scene numbered by `to`. Every field a scene has is here, so
 * one added has to say how it names instances; `same` for those that do not.
 */
const same = <T>(value: T): T => value;
const NUMBERED: {
	[K in SceneField]: (value: NonNullable<PlaceScene[K]>, to: IdTo) => PlaceScene[K] | undefined;
} = {
	centre: same,
	radius: same,
	transparent: same,
	pivots: (pivots, to) => {
		const out: Record<number, number[]> = {};
		for (const key in pivots) {
			const id = to(Number(key));
			if (id >= 0) out[id] = pivots[key];
		}
		return out;
	},
	locked: idsBy,
	camera: (camera, to) => ({ ...camera, id: to(camera.id) }),
	images: (images, to) => itemsBy(images, "part", to),
	meshes: same,
	lights: same,
	// Beside `lights`, one for one: a part gone is -1, as its light is still listed.
	lightParts: (parts, to) => parts.map(to),
	unions: (unions, to) =>
		unions.filter((use) => to(use.id) >= 0).map((use) => renumberedUnion(use, to(use.id))),
	unionsDrawn: idsBy,
	unionCuts: idsBy,
	unionBoxes: idsBy,
	effects: (effects, to) => ({
		beams: itemsBy(effects.beams, "id", to),
		emitters: itemsBy(effects.emitters, "id", to),
	}),
	gizmos: (gizmos, to) => ({
		attachments: itemsBy(gizmos.attachments, "id", to).map((one) =>
			one.part === undefined ? one : { ...one, part: to(one.part) },
		),
		joints: itemsBy(gizmos.joints, "id", to).map((one) => ({ ...one, ties: one.ties.map(to) })),
	}),
	highlights: (highlights, to) =>
		highlights.map((one) => ({
			...one,
			parts: idsBy(one.parts, to),
			seeThrough: idsBy(one.seeThrough, to),
		})),
	// Rows of their own, which name no instance.
	adornments: same,
	sketchIgnore: (ids, to) => idsBy(ids, to).sort((a, b) => a - b),
	sketchStyles: ({ sets, rows }, to) => {
		const pairs: [number, number][] = [];
		for (let i = 0; i < rows.length; i += 2) {
			const id = to(rows[i]);
			if (id >= 0) pairs.push([id, rows[i + 1]]);
		}
		return { sets, rows: pairs.sort((a, b) => a[0] - b[0]).flat() };
	},
	terrain: same,
};

/** `scene` but its rows, each part numbered by `to`; the very parts it has where no id changed. */
function numbered(scene: PlaceScene, ids: { to: IdTo; same: boolean }): PlaceScene {
	const out = { ...scene };
	if (ids.same) return out;
	for (const key of SCENE_FIELDS) {
		const value = scene[key];
		if (value === undefined) continue;
		const by = NUMBERED[key] as (value: unknown, to: IdTo) => unknown;
		(out as unknown as Record<string, unknown>)[key] = by(value, ids.to);
	}
	return out;
}

// -- lists -------------------------------------------------------------------

/** What an item is likely to be found again by, where it is not next. */
function keyIn(list: readonly unknown[], at: number, stride: number): string | number {
	const item = list[at];
	if (typeof item === "number") return stride === 20 ? list.slice(at, at + 3).join() : item;
	const held = item as { id?: number; part?: number } & Partial<SceneMesh>;
	if (held.id !== undefined) return held.id;
	if (held.part !== undefined) return held.part;
	return `${held.asset}|${held.scale}|${held.made?.vertices.length}`;
}

/** The most items of one key looked through for the one that is the same. */
const MOST_TRIED = 8;

/** What turns the list `was` into `now`, by stretches; undefined where they are the same. */
export function listChange(
	was: readonly unknown[],
	now: readonly unknown[],
	stride: number,
): ListChange | undefined {
	const is = (a: number, b: number) => {
		if (a + stride > was.length) return false;
		for (let i = 0; i < stride; i++) if (!alike(was[a + i], now[b + i])) return false;
		return true;
	};
	const out: ListChange = [];
	let found: Map<string | number, number[]> | undefined;
	// The item after the last one taken: most often the next.
	let next = 0;
	for (let at = 0; at < now.length; at += stride) {
		let from = is(next, at) ? next : -1;
		if (from < 0) {
			if (!found) {
				found = new Map();
				for (let i = 0; i < was.length; i += stride) {
					const key = keyIn(was, i, stride);
					const held = found.get(key);
					if (!held) found.set(key, [i]);
					else if (held.length < MOST_TRIED) held.push(i);
				}
			}
			from = found.get(keyIn(now, at, stride))?.find((i) => is(i, at)) ?? -1;
		}
		const last = out[out.length - 1];
		if (from < 0) {
			const item = now.slice(at, at + stride);
			if (last && "add" in last) last.add.push(...item);
			else out.push({ add: item });
			continue;
		}
		if (Array.isArray(last) && from === next) last[1]++;
		else out.push([from / stride, 1]);
		next = from + stride;
	}
	const [only] = out;
	const whole = out.length === 1 && Array.isArray(only) && only[0] === 0;
	if (now.length === was.length && (now.length === 0 || (whole && only[1] * stride === now.length)))
		return undefined;
	return out;
}

/** The list `change` makes of `was`. */
export function listAfter(was: readonly unknown[], change: ListChange, stride: number): unknown[] {
	const out: unknown[] = [];
	for (const part of change) {
		if (!Array.isArray(part)) for (const item of part.add) out.push(item);
		else for (let i = part[0] * stride; i < (part[0] + part[1]) * stride; i++) out.push(was[i]);
	}
	return out;
}

/** A field's lists, by the names a patch has them under; none for one sent whole. */
function listsOf(key: SceneField, scene: PlaceScene): [ListName, readonly unknown[]][] {
	const { effects, gizmos, sketchStyles } = scene;
	if (key === "effects" && effects)
		return [
			["beams", effects.beams],
			["emitters", effects.emitters],
		];
	if (key === "gizmos" && gizmos)
		return [
			["attachments", gizmos.attachments],
			["joints", gizmos.joints],
		];
	if (key === "sketchStyles" && sketchStyles) return [["styleRows", sketchStyles.rows]];
	const value = scene[key];
	return value !== undefined && key in LISTS ? [[key as ListName, value as unknown[]]] : [];
}

// -- rows --------------------------------------------------------------------

/**
 * Where each mesh's slot went, -1 for one that is not found again; undefined
 * where every slot is as it was.
 */
function meshSlots(was: PlaceScene, change: TreeChange, fields: ScenePatch["fields"]) {
	const meshes = was.meshes?.length ?? 0;
	const list = change.lists.meshes;
	if (!list && !fields.meshes && !change.gone.includes("meshes")) return undefined;
	const to = new Int32Array(meshes).fill(-1);
	let at = 0;
	for (const part of list ?? []) {
		if (!Array.isArray(part)) {
			at += part.add.length;
			continue;
		}
		for (let i = 0; i < part[1]; i++, at++) if (to[part[0] + i] < 0) to[part[0] + i] = at;
	}
	return to;
}

/**
 * `rows` with the ids and mesh slots they now have, those left out whose
 * instance is gone or is one of `without`, and `added` after them.
 */
function rowsBy(
	rows: Rows,
	ids: { to: IdTo; same: boolean },
	slots: Int32Array | undefined,
	without?: ReadonlySet<number>,
	added?: Rows,
): Rows {
	const more = added?.count ?? 0;
	if (ids.same && !slots && !without?.size && more === 0) return rows;
	const from = words(rows);
	const data = new Float32Array((rows.count + more) * SCENE_STRIDE);
	const out = new Uint32Array(data.buffer);
	let at = 0;
	for (let row = 0; row < rows.count * SCENE_STRIDE; row += SCENE_STRIDE) {
		const id = ids.to(from[row + ID]);
		if (id < 0 || without?.has(id)) continue;
		for (let w = 0; w < SCENE_STRIDE; w++) out[at + w] = from[row + w];
		out[at + ID] = id;
		if (slots) out[at + LOOK] = lookBy(from[row + LOOK], slots);
		at += SCENE_STRIDE;
	}
	if (added && more > 0) {
		out.set(words(added), at);
		at += more * SCENE_STRIDE;
	}
	const count = at / SCENE_STRIDE;
	// Its own buffer, as long as its rows are, as one the host sends is.
	return { data: count === rows.count + more ? data : data.slice(0, at), count };
}

/** A row's look with its mesh's slot as it now is. A mesh gone reads as no slot any mesh has. */
function lookBy(look: number, slots: Int32Array): number {
	const slot = (look >>> 16) & 0x7fff;
	if (slot === 0) return look;
	const now = slots[slot - 1] ?? -1;
	return ((look & (NO_SHADOW | 0xffff)) | ((now < 0 ? 0x7fff : now + 1) << 16)) >>> 0;
}

function setsBy(sets: RowSets, by: (rows: Rows, kind: SceneKind) => Rows): RowSets {
	const out = {} as RowSets;
	for (const kind of SCENE_KINDS) out[kind] = by(sets[kind], kind);
	return out;
}

/**
 * Marks in `changed` each instance whose rows in `now` are not those of `was`
 * numbered by `ids` and `slots`, in the same order. `first` is one place for
 * each id now, all -1, and is left so.
 */
function markChanged(
	was: Rows,
	ids: { to: IdTo; same: boolean },
	slots: Int32Array | undefined,
	now: Rows,
	changed: Uint8Array,
	first: Int32Array,
): void {
	const a = words(was);
	const b = words(now);
	// Each instance's rows of `was`, first to last: a union has several.
	const next = new Int32Array(was.count);
	for (let row = was.count - 1; row >= 0; row--) {
		const id = ids.to(a[row * SCENE_STRIDE + ID]);
		if (id < 0) continue;
		next[row] = first[id];
		first[id] = row;
	}
	for (let row = 0; row < now.count; row++) {
		const at = row * SCENE_STRIDE;
		const id = b[at + ID];
		const old = first[id];
		if (old < 0) {
			changed[id] = 1;
			continue;
		}
		first[id] = next[old];
		if (changed[id]) continue;
		const from = old * SCENE_STRIDE;
		const look = a[from + LOOK];
		let same = (slots ? lookBy(look, slots) : look) === b[at + LOOK];
		for (let w = 0; same && w < ID; w++) same = a[from + w] === b[at + w];
		if (!same) changed[id] = 1;
	}
	// Any left had more rows than it has.
	for (let row = 0; row < was.count; row++) {
		const id = ids.to(a[row * SCENE_STRIDE + ID]);
		if (id < 0 || first[id] < 0) continue;
		changed[id] = 1;
		first[id] = -1;
	}
}

/** The rows of `rows` whose instance is marked in `changed`. */
function rowsMarked(rows: Rows, changed: Uint8Array): Rows {
	const from = words(rows);
	let count = 0;
	for (let row = 0; row < rows.count; row++) count += changed[from[row * SCENE_STRIDE + ID]];
	const data = new Float32Array(count * SCENE_STRIDE);
	const out = new Uint32Array(data.buffer);
	let at = 0;
	for (let row = 0; row < rows.count * SCENE_STRIDE; row += SCENE_STRIDE) {
		if (!changed[from[row + ID]]) continue;
		out.set(from.subarray(row, row + SCENE_STRIDE), at);
		at += SCENE_STRIDE;
	}
	return { data, count };
}

// -- a patch made, and applied -----------------------------------------------

/**
 * What turns `was` into `now`, scenes of a place before and after a change to
 * its tree: `wasRefs` and `nowRefs` are the referents of the instances of
 * each one's outline, in its order. Undefined where that would not be much
 * smaller than `now` itself, which is then sent whole.
 */
export function treePatch(
	was: PlaceScene,
	wasRefs: readonly (Ref | undefined)[],
	now: PlaceScene,
	nowRefs: readonly (Ref | undefined)[],
): TreePatch | undefined {
	if (Math.max(was.meshes?.length ?? 0, now.meshes?.length ?? 0) >= MOST_MESHES) return undefined;
	const change: TreeChange = {
		was: wasRefs.length,
		ids: idRuns(wasRefs, nowRefs),
		lists: {},
		gone: [],
	};
	const ids = idTable(change);
	const before = numbered(was, ids);
	const fields: ScenePatch["fields"] = {};
	for (const key of SCENE_FIELDS) {
		const a = before[key];
		const b = now[key];
		if (a === b) continue;
		if (b === undefined) {
			change.gone.push(key);
			continue;
		}
		if (key === "pivots" && a !== undefined) {
			const [old, set] = [a as Record<number, number[]>, {} as Record<number, number[]>];
			const held = b as Record<number, number[]>;
			for (const id in held) if (!alike(old[id], held[id])) set[id] = held[id];
			const gone = Object.keys(old).filter((id) => !Object.hasOwn(held, id));
			if (gone.length > 0 || Object.keys(set).length > 0)
				change.pivots = { set, gone: gone.map(Number) };
			continue;
		}
		const lists = a === undefined ? [] : listsOf(key, now);
		// A part's style names its set by its place among them.
		const listed =
			lists.length > 0 &&
			(key !== "sketchStyles" || alike((a as SketchStyles).sets, (b as SketchStyles).sets));
		if (!listed) {
			if (!alike(a, b)) (fields as Record<string, unknown>)[key] = b;
			continue;
		}
		const old = listsOf(key, before);
		lists.forEach(([name, list], i) => {
			const made = listChange(old[i][1], list, LISTS[name]);
			if (made) change.lists[name] = made;
		});
	}

	const slots = meshSlots(was, change, fields);
	const changed = new Uint8Array(nowRefs.length);
	const first = new Int32Array(nowRefs.length).fill(-1);
	for (const set of ["kinds", "translucent"] as const)
		for (const kind of SCENE_KINDS)
			markChanged(was[set][kind], ids, slots, now[set][kind], changed, first);
	const ghosts = was.ghosts && setsBy(was.ghosts, (rows) => rowsBy(rows, ids, slots));
	const list: number[] = [];
	changed.forEach((mark, id) => {
		if (mark) list.push(id);
	});
	const patch: TreePatch = {
		tree: change,
		changed: list,
		kinds: setsBy(now.kinds, (rows) => rowsMarked(rows, changed)),
		translucent: setsBy(now.translucent, (rows) => rowsMarked(rows, changed)),
		fields,
		...(sameGhosts(ghosts, now.ghosts) ? {} : { ghosts: now.ghosts ?? null }),
	};
	return patchSize(patch) * 2 < sceneSize(now) ? patch : undefined;
}

const rowBytes = (sets: RowSets | null | undefined) =>
	sets ? SCENE_KINDS.reduce((n, kind) => n + sets[kind].count, 0) * SCENE_STRIDE * 4 : 0;

/** About how many characters `value` is as JSON: none of them written out. */
function textSize(value: unknown): number {
	if (typeof value === "string") return value.length + 3;
	if (typeof value !== "object" || value === null) return 8;
	let size = 2;
	if (Array.isArray(value)) for (const item of value) size += textSize(item);
	else for (const key in value) size += key.length + 3 + textSize((value as never)[key]);
	return size;
}

function patchSize(patch: TreePatch): number {
	return (
		rowBytes(patch.kinds) +
		rowBytes(patch.translucent) +
		rowBytes(patch.ghosts) +
		textSize(patch.fields) +
		textSize(patch.tree) +
		patch.changed.length * 8
	);
}

function sceneSize({ kinds, translucent, ghosts, ...rest }: PlaceScene): number {
	return rowBytes(kinds) + rowBytes(translucent) + rowBytes(ghosts) + textSize(rest);
}

/** `scene` with `patch` applied: the scene `treePatch` was given as `now`, its changed rows last. */
export function applyTreePatch(scene: PlaceScene, patch: TreePatch): PlaceScene {
	const { tree, fields } = patch;
	const ids = idTable(tree);
	const out = numbered(scene, ids);
	for (const key of SCENE_FIELDS) {
		const lists = listsOf(key, out).map(([name, list]): [ListName, unknown[]] => {
			const made = tree.lists[name];
			return [name, made ? listAfter(list, made, LISTS[name]) : (list as unknown[])];
		});
		if (!lists.some(([name]) => tree.lists[name])) continue;
		let value: unknown = lists[0][1];
		if (key === "effects" || key === "gizmos") value = Object.fromEntries(lists);
		if (key === "sketchStyles") value = { ...out.sketchStyles, rows: value };
		(out as unknown as Record<string, unknown>)[key] = value;
	}
	if (tree.pivots) {
		const pivots = { ...out.pivots, ...tree.pivots.set };
		for (const id of tree.pivots.gone) delete pivots[id];
		out.pivots = pivots;
	}
	Object.assign(out, fields);
	for (const key of tree.gone) delete (out as Partial<PlaceScene>)[key];

	const slots = meshSlots(scene, tree, fields);
	const without = new Set(patch.changed);
	for (const set of ["kinds", "translucent"] as const)
		out[set] = setsBy(scene[set], (rows, kind) =>
			rowsBy(rows, ids, slots, without, patch[set][kind]),
		);
	if (patch.ghosts) out.ghosts = patch.ghosts;
	else if (patch.ghosts === null) delete out.ghosts;
	else if (scene.ghosts) out.ghosts = setsBy(scene.ghosts, (rows) => rowsBy(rows, ids, slots));
	return out;
}
