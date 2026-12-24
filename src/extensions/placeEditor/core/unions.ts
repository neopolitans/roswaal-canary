/**
 * Unions in the place editor, drawn as the parts they were made from.
 *
 * A UnionOperation keeps its shape in two forms. `MeshData` is the solved
 * shape, which is obfuscated, and which Roswaal does not read. `ChildData` is
 * a binary model of the parts the union was made from, which our own reader
 * opens. Studio keeps the pair in a SolidModel asset (type 39) that the
 * union's AssetId names: a binary model holding one PartOperationAsset. A
 * file can also hold them on the union itself, as ChildData or ChildData2.
 *
 * Where the parts go, from the files we have read: ChildData's CFrames are in
 * the union's own frame as it was made, whose origin is the middle of the
 * solved shape's box, and InitialSize is that box. A union moved or turned
 * since carries that frame in its CFrame; one resized since is the same shape
 * stretched by Size / InitialSize along each of its own axes. So a part is
 * drawn at CFrame · diag(Size / InitialSize) · its CFrame in ChildData, and a
 * union inside ChildData nests the same way.
 *
 * The parts a union adds are drawn as ordinary parts, all in the union's
 * Material, Transparency and Reflectance; in the union's Color when
 * UsePartColor is on, else each in its own. What it takes away, its
 * NegateOperations, is cut from them (see `csg.ts`), the faces of the cut in
 * the colour the negated part would have been. A cut that cannot be made, as
 * from a mesh, is left out, so the union is drawn without it, and listed in
 * `unionCuts`. An IntersectOperation is not drawn, as the parts it was made
 * from would draw more than it is.
 */

import { assetIdOf } from "../../../core/rbx/browse.js";
import type { Prop, PropType, RbxInstance } from "../../../core/rbx/dom.js";
import { readRbx } from "../../../core/rbx/index.js";
import { addedRows, type CsgNode, type CutFace, cutFaces, takes } from "./csg.js";
import {
	buildPlaceScene,
	contentText,
	instanceData,
	type PlaceScene,
	partOwn,
	SCENE_KINDS,
	SCENE_STRIDE,
	type SceneKind,
	type SceneMesh,
} from "./scene.js";
import { type SealedFace, sealedFaces } from "./seams.js";

/** Roblox's asset type for the asset a union's AssetId names. */
export const SOLID_MODEL_TYPE = 39;

/** The key a union that holds its own ChildData is drawn by, before its row. */
const INLINE = "inline:";

/** How a union paints the parts it is drawn as. */
export interface UnionPaint {
	/** Color3uint8. */
	rgb: number[];
	/** Enum.Material's value. */
	material: number;
	transparency: number;
	reflectance: number;
	/** The union's Color on every part, rather than each part's own. */
	usePartColor: boolean;
}

/** A union the scene draws once the model its AssetId names is here. */
export interface SceneUnion {
	/** Its row: its place in the DataModel browser's order. */
	id: number;
	/** The SolidModel asset its AssetId names. */
	asset: string;
	/** Where its ChildData is drawn: CFrame · diag(Size / InitialSize), a row-major 3x3, then the position. */
	frame: number[];
	/** Its own box as a row's first twelve floats: each axis times its size, then its middle. */
	box: number[];
	paint: UnionPaint;
	/** The size its ChildData was made at: InitialSize, or Size on an axis without one. See madeOf. */
	made?: number[];
}

type Affine = { m: number[]; p: number[] };

const MODIFIERS = new Set(["SpecialMesh", "BlockMesh", "CylinderMesh"]);
/** What `buildPlaceScene` draws, as it names them. */
const DRAWN = new Set([
	"Part",
	"WedgePart",
	"CornerWedgePart",
	"TrussPart",
	"SpawnLocation",
	"Seat",
	"VehicleSeat",
	"MeshPart",
]);

function vec3(inst: RbxInstance, ...names: string[]): number[] | undefined {
	for (const name of names) {
		const v = inst.props.get(name)?.value;
		if (Array.isArray(v) && v.length === 3) return v as number[];
	}
	return undefined;
}

function num(inst: RbxInstance, name: string, fallback: number): number {
	const v = inst.props.get(name)?.value;
	return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

function bytes(inst: RbxInstance, name: string): Uint8Array | undefined {
	const v = inst.props.get(name)?.value;
	return v instanceof Uint8Array && v.length > 0 ? v : undefined;
}

/** The SolidModel asset a union names, or none: in its Content, else its AssetId (see contentText). */
export function unionAssetOf(union: RbxInstance): string | undefined {
	return assetIdOf(contentText(union, "AssetId", "Content"));
}

/** ChildData read, by its bytes: a NegateOperation inside a union was read again for each copy drawn. */
const inlineRead = new WeakMap<Uint8Array, RbxInstance[] | null>();

/** A union's ChildData, where the union itself holds it, read as a model's roots. */
function inlineChildData(union: RbxInstance): RbxInstance[] | undefined {
	const data = bytes(union, "ChildData") ?? bytes(union, "ChildData2");
	if (!data) return undefined;
	let roots = inlineRead.get(data);
	if (roots === undefined) {
		try {
			roots = readRbx(data).roots;
		} catch {
			roots = null;
		}
		inlineRead.set(data, roots);
	}
	return roots ?? undefined;
}

/**
 * The parts a SolidModel asset's union was made from: its PartOperationAsset's
 * ChildData, read as a model's roots. None for anything else.
 */
export function childDataOf(asset: Uint8Array): RbxInstance[] | undefined {
	try {
		const holder = readRbx(asset).roots.find((r) => r.className === "PartOperationAsset");
		return holder && inlineChildData(holder);
	} catch {
		return undefined;
	}
}

/**
 * The SolidModel assets the unions and NegateOperations inside a ChildData
 * name, which drawing it needs too, as do those inside one held inline.
 */
export function nestedUnionAssets(roots: readonly RbxInstance[]): string[] {
	const out: string[] = [];
	const visit = (inst: RbxInstance) => {
		if (inst.className === "IntersectOperation") return;
		if (inst.className === "UnionOperation" || inst.className === "NegateOperation") {
			const own = inlineChildData(inst);
			if (own) for (const root of own) visit(root);
			else {
				const asset = unionAssetOf(inst);
				if (asset) out.push(asset);
			}
			return;
		}
		for (const child of inst.children) visit(child);
	};
	for (const root of roots) visit(root);
	return out;
}

/** `frame` (a union or part's CFrame) times diag(`scale`), as an affine map. */
function affineOf(cf: { position: number[]; rotation: number[] }, scale: number[]): Affine {
	const r = cf.rotation;
	return {
		m: Array.from({ length: 9 }, (_, n) => r[n] * scale[n % 3]),
		p: [...cf.position],
	};
}

/** `a` then `b`: `b`'s points mapped by `a`. */
function then(a: Affine, b: Affine): Affine {
	const m = Array.from({ length: 9 }, (_, n) => {
		const i = Math.floor(n / 3);
		const j = n % 3;
		return a.m[i * 3] * b.m[j] + a.m[i * 3 + 1] * b.m[3 + j] + a.m[i * 3 + 2] * b.m[6 + j];
	});
	return { m, p: apply(a, b.p) };
}

function turn(m: number[], v: ArrayLike<number>, at = 0): number[] {
	return [0, 1, 2].map(
		(i) => m[i * 3] * v[at] + m[i * 3 + 1] * v[at + 1] + m[i * 3 + 2] * v[at + 2],
	);
}

function apply(a: Affine, v: ArrayLike<number>, at = 0): number[] {
	return turn(a.m, v, at).map((x, i) => x + a.p[i]);
}

/** How much a union has been stretched since it was made: Size / InitialSize, 1 where either is missing. */
function stretchOf(union: RbxInstance): number[] {
	const size = vec3(union, "size", "Size");
	const initial = vec3(union, "InitialSize");
	if (!size || !initial) return [1, 1, 1];
	return size.map((s, a) =>
		initial[a] > 1e-6 && Number.isFinite(s / initial[a]) ? s / initial[a] : 1,
	);
}

/** A union's paint, from its own properties. */
function paintOf(union: RbxInstance): UnionPaint {
	return {
		rgb: vec3(union, "Color3uint8") ?? [163, 162, 165],
		material: num(union, "Material", 256),
		transparency: Math.max(0, Math.min(1, num(union, "Transparency", 0))),
		reflectance: num(union, "Reflectance", 0),
		usePartColor: union.props.get("UsePartColor")?.value === true,
	};
}

/**
 * A union as the scene names it, or none: one not drawn at all, fully
 * transparent, or with no CFrame or size. `asset` is the key its ChildData
 * is found by.
 */
export function sceneUnion(union: RbxInstance, id: number, asset: string): SceneUnion | undefined {
	const cf = union.props.get("CFrame")?.value as
		| { position: number[]; rotation: number[] }
		| undefined;
	const size = vec3(union, "size", "Size");
	if (!cf || !size) return undefined;
	const paint = paintOf(union);
	if (paint.transparency >= 0.999) return undefined;
	const { m, p } = affineOf(cf, stretchOf(union));
	const r = cf.rotation;
	const box = [0, 1, 2].flatMap((j) => [r[j] * size[j], r[3 + j] * size[j], r[6 + j] * size[j]]);
	const made = madeOf(union);
	return {
		id,
		asset,
		frame: [...m, ...p],
		box: [...box, ...cf.position],
		paint,
		...(made ? { made } : {}),
	};
}

/** A union's outline before its parts are here, and after: its own box, as a row. */
export function unionOutline(union: SceneUnion): Float32Array {
	return instanceData([...union.box, 0xffffffff, union.id, 0]);
}

const f64 = new Float64Array(1);
const f64Words = new Uint32Array(f64.buffer);

/** A list of numbers' bits, hashed: FNV-1a over each double's two words. */
function hashOf(list: readonly number[], h: number): number {
	for (let n = 0; n < list.length; n++) {
		f64[0] = list[n];
		h = Math.imul(h ^ f64Words[0], 0x01000193);
		h = Math.imul(h ^ f64Words[1], 0x01000193);
	}
	return h >>> 0;
}

/**
 * The scene's meshes, each with its slot, found again by what it is. A made
 * mesh is found by a hash of its numbers and then compared, not by its text:
 * a union's surface can be thousands of numbers, and its text was kept once
 * a mesh and made again for every union drawing it.
 */
class MeshSlots {
	private found = new Map<string, number[]>();

	constructor(readonly meshes: SceneMesh[]) {
		meshes.forEach((mesh, slot) => this.bucket(mesh).push(slot));
	}

	private bucket(mesh: SceneMesh): number[] {
		const made = mesh.made;
		const key = made
			? `${JSON.stringify({ ...mesh, made: undefined })}#${made.vertices.length}/${made.indices.length}/${hashOf(made.indices, hashOf(made.vertices, 0x811c9dc5))}`
			: JSON.stringify(mesh);
		let slots = this.found.get(key);
		if (!slots) {
			slots = [];
			this.found.set(key, slots);
		}
		return slots;
	}

	/** `mesh`'s slot: the one it has, or a new one at the end. */
	slot(mesh: SceneMesh): number {
		const slots = this.bucket(mesh);
		const same = (a: readonly number[], b: readonly number[]) =>
			a.length === b.length && a.every((x, n) => x === b[n]);
		for (const slot of slots) {
			const had = this.meshes[slot].made;
			if (!mesh.made || !had) return slot;
			if (same(had.vertices, mesh.made.vertices) && same(had.indices, mesh.made.indices))
				return slot;
		}
		const slot = this.meshes.length;
		this.meshes.push(mesh);
		slots.push(slot);
		return slot;
	}
}

/**
 * One union drawn, in its own space: the same for every union of its asset,
 * paint and made size, so worked out once for them all and placed for each.
 */
interface Built {
	/**
	 * What it adds, in order: a part's row in the union's own space, its id
	 * still its number from `leaves`, to be moved by the union's frame, with
	 * the mesh it draws; or a shape made one surface, the mesh of its faces,
	 * drawn on the union's own box. A look's mesh slot is set as it is placed.
	 */
	out: (
		| { set: "solid" | "seeThrough"; kind: SceneKind; row: Float32Array; mesh?: SceneMesh }
		| { set: "solid" | "seeThrough"; colour: number; look: number; mesh: SceneMesh }
	)[];
	/** A cut that could not be made, or something in it not drawn. */
	missed: boolean;
	/** Drawn without the model of a union inside it, not here yet: built again next time. */
	lacking: boolean;
}

/**
 * What drawing unions works out once and keeps: for a session's scenes, as
 * an edit draws every union again, or for one call.
 */
export class UnionCache {
	/** The faces each union's rows keep, by the rows' shapes and their tree. */
	readonly kept = new Map<
		string,
		{ faces?: (SealedFace[] | CutFace[] | null)[]; missed: boolean; id: number }
	>();
	/** Each surface made, by its shape's id in `kept`, the size it was made at and its rows; null for none. */
	readonly surfaces = new Map<string, SceneMesh | null>();
	/** Each union built, by its asset, paint and made size. */
	readonly builds = new Map<string, Built>();
	/** Those not built, by the same, as a scene's budget was spent before them. */
	readonly unbuilt = new Set<string>();
}

/** What a union is built by: its asset, paint and made size, the last none where it has no box to draw a surface in. */
function buildKey(use: SceneUnion): string {
	const made = boxed(use) ? madeSize(use) : undefined;
	return `${use.asset}\n${JSON.stringify(use.paint)}\n${made?.join() ?? ""}`;
}

/**
 * Whether drawing `scene`'s unions now would build none, as `cache` holds
 * every one already, or found the budget spent before it: a quick draw.
 */
export function unionsBuilt(
	scene: PlaceScene,
	models: ReadonlyMap<string, readonly RbxInstance[]>,
	cache: UnionCache,
): boolean {
	const done = new Set(scene.unionsDrawn ?? []);
	for (const use of scene.unions ?? []) {
		if (done.has(use.id) || !models.has(use.asset)) continue;
		const key = buildKey(use);
		if (!cache.builds.has(key) && !cache.unbuilt.has(key)) return false;
	}
	return true;
}

/** What drawing unions adds to a scene. */
interface Added {
	solid: Record<SceneKind, Float32Array[]>;
	seeThrough: Record<SceneKind, Float32Array[]>;
	meshes: SceneMesh[];
	meshSlots: MeshSlots;
	/** Each mesh's slot in `meshes`, by the mesh itself: found once a call. */
	slotOf: Map<SceneMesh, number>;
	cache: UnionCache;
}

/** A ChildData drawn: what it adds less what it takes, its rows named by their numbers from `leaves`. */
interface Drawn {
	add: CsgNode[];
	take: CsgNode[];
	/** Something in it could not be drawn: an IntersectOperation, or a NegateOperation whose shape is not here. */
	missing: boolean;
	/** A union or NegateOperation in it names a model that is not here. */
	lacking: boolean;
}

/**
 * One union's ChildData drawn into `added`: its parts as rows, each mapped by
 * `at`, each named in its id by a number of its own from `leaves`, and the
 * tree of what is added and taken that those numbers make.
 */
function drawChildData(
	roots: readonly RbxInstance[],
	at: Affine,
	paint: UnionPaint,
	ownColours: boolean,
	leaves: { next: number },
	models: ReadonlyMap<string, readonly RbxInstance[]>,
	added: Added,
	depth: number,
): Drawn {
	const drawn: Drawn = { add: [], take: [], missing: false, lacking: false };
	const level: RbxInstance[] = [];
	const leafOf = new Map<RbxInstance, number>();
	const visit = (inst: RbxInstance) => {
		if (inst.className === "IntersectOperation") {
			drawn.missing = true;
			return;
		}
		if (inst.className === "UnionOperation" || inst.className === "NegateOperation") {
			// A union inside, or what is taken away: its own ChildData, in its own
			// frame inside this one.
			const negate = inst.className === "NegateOperation";
			const inner = inlineChildData(inst) ?? models.get(unionAssetOf(inst) ?? "");
			const cf = inst.props.get("CFrame")?.value as
				| { position: number[]; rotation: number[] }
				| undefined;
			if (!inner || !cf || depth > 8) {
				if (negate) drawn.missing = true;
				if (!inner && unionAssetOf(inst)) drawn.lacking = true;
				return;
			}
			// Where this level keeps its own colours, the inner union is one part
			// among them: in its own Color, or each of its parts in theirs.
			const own = ownColours && inst.props.get("UsePartColor")?.value !== true;
			const innerPaint = ownColours
				? { ...paint, rgb: vec3(inst, "Color3uint8") ?? paint.rgb }
				: paint;
			const got = drawChildData(
				inner,
				then(at, affineOf(cf, stretchOf(inst))),
				innerPaint,
				own,
				leaves,
				models,
				added,
				depth + 1,
			);
			if (got.missing) drawn.missing = true;
			if (got.lacking) drawn.lacking = true;
			const node: CsgNode = { add: got.add, take: got.take };
			if (!negate) drawn.add.push(...(got.take.length === 0 ? got.add : [node]));
			// A NegateOperation of NegateOperations adds back what they take.
			else if (got.add.length === 0) drawn.add.push(...got.take);
			else drawn.take.push(node);
			return;
		}
		if (DRAWN.has(inst.className)) {
			const part = painted(inst, paint, ownColours);
			const leaf = leaves.next++;
			leafOf.set(part, leaf);
			drawn.add.push(leaf);
			level.push(part);
		} else for (const child of inst.children) visit(child);
	};
	for (const root of roots) visit(root);
	if (level.length === 0) return drawn;

	const workspace: RbxInstance = {
		className: "Workspace",
		name: "Workspace",
		parent: null,
		children: level,
		props: new Map(),
		service: true,
	};
	const scene = buildPlaceScene(workspace, (inst) => leafOf.get(inst));
	// Each of this level's meshes, by its slot in the scene being added to.
	const slots = (scene.meshes ?? []).map((mesh) => added.meshSlots.slot(mesh));
	for (const [from, to] of [
		[scene.kinds, added.solid],
		[scene.translucent, added.seeThrough],
	] as const)
		for (const kind of SCENE_KINDS) {
			const { data, count } = from[kind];
			if (count === 0) continue;
			const out = mapRows(data.slice(0, count * SCENE_STRIDE), at);
			const words = new Uint32Array(out.buffer);
			for (let i = 0; i < count; i++) {
				const o = i * SCENE_STRIDE;
				const look = words[o + 14];
				// The slot's 15 bits; the top bit is NO_SHADOW, kept as it was.
				const mesh = (look >>> 16) & 0x7fff;
				if (mesh > 0) words[o + 14] = ((look & 0x8000ffff) | ((slots[mesh - 1] + 1) << 16)) >>> 0;
			}
			to[kind].push(out);
		}
	return drawn;
}

/** Rows moved by `at`, in place: their axes turned and their middles mapped. */
function mapRows(rows: Float32Array, at: Affine): Float32Array {
	for (let o = 0; o < rows.length; o += SCENE_STRIDE) {
		const axes = [0, 1, 2].flatMap((j) => turn(at.m, rows, o + j * 3));
		const p = apply(at, rows, o + 9);
		rows.set(axes, o);
		rows.set(p, o + 9);
	}
	return rows;
}

const IDENTITY: Affine = { m: [1, 0, 0, 0, 1, 0, 0, 0, 1], p: [0, 0, 0] };

/** A 3x3's inverse, row-major, or none. */
function inverse(m: number[]): number[] | undefined {
	const [a, b, c, d, e, f, g, h, i] = m;
	const A = e * i - f * h;
	const B = f * g - d * i;
	const C = d * h - e * g;
	const det = a * A + b * B + c * C;
	if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return undefined;
	return [
		A / det,
		(c * h - b * i) / det,
		(b * f - c * e) / det,
		B / det,
		(a * i - c * g) / det,
		(c * d - a * f) / det,
		C / det,
		(b * g - a * h) / det,
		(a * e - b * d) / det,
	];
}

const fine = (v: number) => Math.round(v * 1e7) / 1e7 + 0;

/** `node` with each of its rows' numbers from `leaves` as its place in `rows`; rows not drawn are left out. */
function byRow(node: CsgNode, place: ReadonlyMap<number, number>): CsgNode | undefined {
	if (typeof node === "number") return place.get(node);
	const add = node.add.flatMap((n) => byRow(n, place) ?? []);
	const take = node.take.flatMap((n) => byRow(n, place) ?? []);
	return { add, take };
}

/**
 * The size a union's ChildData was made at, which its own space is measured
 * by: InitialSize, or its Size on an axis where that is missing (see
 * stretchOf). Its CFrame · diag(Size / InitialSize) taken from its own box
 * leaves diag(1 / this), whatever its CFrame: the map from its own space to
 * its box's unit space, where a surface made of its parts is drawn.
 */
function madeOf(union: RbxInstance): number[] | undefined {
	const size = vec3(union, "size", "Size");
	const initial = vec3(union, "InitialSize");
	if (!size || !initial) return size;
	return size.map((s, a) =>
		initial[a] > 1e-6 && Number.isFinite(s / initial[a]) ? initial[a] : s,
	);
}

/** A union's made size: as the scene names it, or, from a scene made before it did, from its box and frame. */
function madeSize(use: SceneUnion): number[] {
	if (use.made) return use.made;
	return [0, 1, 2].map(
		(j) =>
			Math.hypot(use.box[j * 3], use.box[j * 3 + 1], use.box[j * 3 + 2]) /
			Math.hypot(use.frame[j], use.frame[3 + j], use.frame[6 + j]),
	);
}

/** Whether a union's box can be drawn into: its axes span space. */
function boxed(use: SceneUnion): boolean {
	return !!inverse(Array.from({ length: 9 }, (_, n) => use.box[(n % 3) * 3 + Math.floor(n / 3)]));
}

/**
 * One union's rows, in its own space as ChildData has them, made of what
 * `tree` adds less what it takes, as the union is to be drawn wherever it
 * stands. Where its parts meet or are cut (see `seams.ts` and `csg.ts`),
 * they are drawn as one shape a colour, a mesh of the faces they keep in its
 * box's unit space (`made`, the size it was made at, as madeOf gives it, or
 * none where it has no box), whose row is the union's own box; the rest are
 * its parts' rows, to be moved by its frame; and whether a cut could not be
 * made.
 */
function seal(local: Added, made: number[] | undefined, added: Added, tree: CsgNode): Built {
	const built: Built = { out: [], missed: false, lacking: false };
	const { kept: shapes, surfaces } = added.cache;
	const rows: { set: "solid" | "seeThrough"; kind: SceneKind; row: Float32Array }[] = [];
	for (const set of ["solid", "seeThrough"] as const)
		for (const kind of SCENE_KINDS)
			for (const chunk of local[set][kind])
				for (let o = 0; o < chunk.length; o += SCENE_STRIDE)
					rows.push({ set, kind, row: chunk.subarray(o, o + SCENE_STRIDE) });
	// Each row's number from `leaves`, in its id, where the union's id goes once it is placed.
	const place = new Map<number, number>();
	rows.forEach(({ row }, r) => {
		place.set(new Uint32Array(row.buffer, row.byteOffset, SCENE_STRIDE)[13], r);
	});
	const ours = byRow(tree, place) ?? { add: [], take: [] };
	// Drawn as they are when nothing can be cut: what is added, and nothing taken.
	const shown = addedRows(ours);
	const plain = (r: number) => {
		const { set, kind, row } = rows[r];
		if (!shown.has(r)) return;
		const slot = (new Uint32Array(row.buffer, row.byteOffset, SCENE_STRIDE)[14] >>> 16) & 0x7fff;
		const mesh = slot > 0 ? added.meshes[slot - 1] : undefined;
		built.out.push({ set, kind, row, ...(mesh ? { mesh } : {}) });
	};
	// From the union's own space to its box's unit space, where the mesh is made.
	const unit = made?.map((s) => 1 / s);
	const toUnit = unit?.every((k) => Number.isFinite(k) && k !== 0)
		? { m: [unit[0], 0, 0, 0, unit[1], 0, 0, 0, unit[2]], p: [0, 0, 0] }
		: undefined;
	const normals = toUnit && inverse(toUnit.m);
	// A row's look holds a mesh's slot in 15 bits.
	const room = added.meshes.length + rows.length < 0x7fff;
	const cuts = takes(ours);
	let faces: (SealedFace[] | CutFace[] | null)[] | undefined;
	let missed = cuts;
	let shape = -1;
	if (toUnit && normals && room) {
		// The faces are the rows' shapes', whatever their colours.
		const key = `${JSON.stringify(ours)} ${rows.map(({ kind, row }) => `${kind} ${new Uint32Array(row.buffer, row.byteOffset, 12).join()}`).join(" ")}`;
		let got = shapes.get(key);
		if (!got) {
			if (!cuts) got = { faces: sealedFaces(rows), missed: false, id: shapes.size };
			else {
				const cut = cutFaces(rows, ours);
				// A row taken away that is no solid is a cut not made.
				const missing = cut.faces.some((f, r) => f === null && !shown.has(r));
				got = { faces: cut.changed ? cut.faces : undefined, missed: missing, id: shapes.size };
			}
			shapes.set(key, got);
		}
		faces = got.faces;
		missed = got.missed;
		shape = got.id;
	}
	built.missed = missed;
	if (!toUnit || !normals || !faces) {
		for (let r = 0; r < rows.length; r++) plain(r);
		return built;
	}
	// Each colour and look's faces, as one mesh: the rows each holds, in order.
	const groups = new Map<
		string,
		{ set: "solid" | "seeThrough"; colour: number; look: number; rows: number[] }
	>();
	rows.forEach(({ set, row }, r) => {
		if (!faces[r]) {
			plain(r);
			return;
		}
		const words = new Uint32Array(row.buffer, row.byteOffset, SCENE_STRIDE);
		const key = `${set} ${words[12]} ${words[14]}`;
		let group = groups.get(key);
		if (!group) {
			group = { set, colour: words[12], look: words[14], rows: [] };
			groups.set(key, group);
		}
		group.rows.push(r);
	});
	for (const group of groups.values()) {
		// The same rows' faces at the same size are the same mesh, whatever their paint.
		const key = `${shape}|${made?.join()}|${group.rows.join()}`;
		let mesh = surfaces.get(key);
		if (mesh === undefined) {
			mesh = surfaceOf(group.rows, faces, toUnit, normals) ?? null;
			surfaces.set(key, mesh);
		}
		if (mesh) built.out.push({ set: group.set, colour: group.colour, look: group.look, mesh });
	}
	return built;
}

/** `mesh`'s slot in the scene being added to, given it there the first time. */
function slotIn(mesh: SceneMesh, added: Added): number {
	let slot = added.slotOf.get(mesh);
	if (slot === undefined) {
		slot = added.meshSlots.slot(mesh);
		added.slotOf.set(mesh, slot);
	}
	return slot;
}

/** A look naming `mesh`'s slot. */
const lookWith = (look: number, slot: number) => ((look & 0x8000ffff) | ((slot + 1) << 16)) >>> 0;

/** The numbers the surfaces placing `built` would add to the scene: those not in it yet. */
function numbersFor(built: Built, added: Added): number {
	let n = 0;
	for (const { mesh } of built.out)
		if (mesh?.made && !added.slotOf.has(mesh))
			n += mesh.made.vertices.length + mesh.made.indices.length;
	return n;
}

/**
 * The mesh of the faces `rows` keep, in the box's unit space: each face's
 * points mapped by `toUnit`, its normals by `normals`' transpose. None where
 * they keep no face.
 */
function surfaceOf(
	rows: readonly number[],
	faces: readonly (SealedFace[] | CutFace[] | null)[],
	toUnit: Affine,
	normals: number[],
): SceneMesh | undefined {
	const v: number[] = [];
	const i: number[] = [];
	// Normals turn by the inverse's transpose.
	const unit = (n: ArrayLike<number>) => {
		const m = [0, 1, 2].map(
			(k) => normals[k] * n[0] + normals[3 + k] * n[1] + normals[6 + k] * n[2],
		);
		const length = Math.hypot(m[0], m[1], m[2]) || 1;
		return m.map((x) => fine(x / length));
	};
	for (const r of rows)
		for (const face of faces[r] as CutFace[]) {
			const flat = unit(face.n);
			const base = v.length / 6;
			face.points.forEach((p, k) => {
				const round = face.normals?.[k];
				v.push(...apply(toUnit, p).map(fine), ...(round ? unit(round) : flat));
			});
			for (let k = 1; k < face.points.length - 1; k++) i.push(base, base + k, base + k + 1);
		}
	return i.length === 0 ? undefined : { asset: "", made: { vertices: v, indices: i } };
}

/** A union placed: `built` moved by its frame, onto its box, under its id, into `added`. Answers how many rows. */
function placeInto(built: Built, use: SceneUnion, added: Added): number {
	const at: Affine = { m: use.frame.slice(0, 9), p: use.frame.slice(9, 12) };
	for (const out of built.out) {
		if ("row" in out) {
			const row = mapRows(out.row.slice(), at);
			const words = new Uint32Array(row.buffer);
			words[13] = use.id;
			if (out.mesh) words[14] = lookWith(words[14], slotIn(out.mesh, added));
			added[out.set][out.kind].push(row);
		} else {
			const look = lookWith(out.look, slotIn(out.mesh, added));
			added[out.set].mesh.push(instanceData([...use.box, out.colour, use.id, look]));
		}
	}
	return built.out.length;
}

/**
 * A union drawn as its own box, as a block in its paint: for one past what a
 * tab can build (see UNION_BUDGET), as a part is drawn.
 */
function boxRow(use: SceneUnion): { set: "solid" | "seeThrough"; row: Float32Array } | undefined {
	const size = [0, 1, 2].map((j) =>
		Math.hypot(use.box[j * 3], use.box[j * 3 + 1], use.box[j * 3 + 2]),
	);
	if (size.some((s) => !(s > 0))) return undefined;
	const rotation = Array.from(
		{ length: 9 },
		(_, n) => use.box[(n % 3) * 3 + Math.floor(n / 3)] / size[n % 3],
	);
	const prop = (type: PropType, value: unknown): Prop => ({ type, value }) as Prop;
	const block: RbxInstance = {
		className: "Part",
		name: "Part",
		parent: null,
		children: [],
		service: false,
		props: new Map([
			["CFrame", prop("CFrame", { position: use.box.slice(9, 12), rotation })],
			["size", prop("Vector3", size)],
			["shape", prop("Enum", 1)],
			["Color3uint8", prop("Color3uint8", use.paint.rgb)],
			["Material", prop("Enum", use.paint.material)],
			["Transparency", prop("Float32", use.paint.transparency)],
			["Reflectance", prop("Float32", use.paint.reflectance)],
		]),
	};
	const row = partOwn(block, use.id, false).row;
	if (!row || row.set === "ghost") return undefined;
	return { set: row.set, row: instanceData(row.words) };
}

/**
 * A ChildData part as the union paints it: a copy with the union's Material,
 * Transparency and Reflectance, and its Color unless it keeps its own. A part
 * from an older file holds only a BrickColor, which takes the union's Color.
 * Of what is inside it, only its mesh modifier: Decals do not survive a union.
 */
function painted(part: RbxInstance, paint: UnionPaint, ownColours: boolean): RbxInstance {
	const props = new Map(part.props);
	props.set("Transparency", { type: "Float32", value: paint.transparency });
	props.set("Material", { type: "Enum", value: paint.material });
	props.set("Reflectance", { type: "Float32", value: paint.reflectance });
	props.delete("PivotOffset");
	if (!ownColours || !vec3(part, "Color3uint8"))
		props.set("Color3uint8", { type: "Color3uint8", value: paint.rgb });
	return {
		...part,
		parent: null,
		props,
		children: part.children.filter((c) => MODIFIERS.has(c.className)),
	};
}

/** The SolidModel assets a scene's unions still wait for. */
export function unionsWaiting(scene: PlaceScene): string[] {
	const drawn = new Set(scene.unionsDrawn ?? []);
	return [
		...new Set(
			(scene.unions ?? [])
				.filter((use) => !drawn.has(use.id) && !use.asset.startsWith(INLINE))
				.map((use) => use.asset),
		),
	];
}

/**
 * How much the unions drawn into one scene may add before the rest are drawn
 * as their boxes, so that a place of many unions does not take more memory
 * than a tab has.
 */
export interface UnionBudget {
	/** Rows the unions may add, parts and made surfaces. */
	rows: number;
	/** Numbers the surfaces made for them may hold, all told: six a vertex, one an index. */
	numbers: number;
}

/**
 * A computer's: 16M numbers are ~128 MB as the scene holds them and about
 * half that again on the GPU. A made-up place of 13,000 unions over 300
 * assets adds ~53k rows and ~12.5M numbers, inside it.
 */
export const UNION_BUDGET: UnionBudget = { rows: 400_000, numbers: 16_000_000 };

/** A tablet's or a phone's: half a computer's. */
export const TOUCH_UNION_BUDGET: UnionBudget = { rows: 200_000, numbers: 8_000_000 };

/** How many unions are placed between steps, where none has to be built. */
const PLACED_A_STEP = 512;

/**
 * `addUnions` a step at a time: it yields after each union it builds and
 * every PLACED_A_STEP it places, so a caller can let the page breathe.
 */
export function* unionSteps<T extends PlaceScene>(
	scene: T,
	models: ReadonlyMap<string, readonly RbxInstance[]>,
	budget: UnionBudget = UNION_BUDGET,
	cache: UnionCache = new UnionCache(),
): Generator<void, T, void> {
	const done = new Set(scene.unionsDrawn ?? []);
	const ready = (scene.unions ?? []).filter((use) => !done.has(use.id) && models.has(use.asset));
	if (ready.length === 0) return scene;
	const meshes = [...(scene.meshes ?? [])];
	const empty = () =>
		Object.fromEntries(SCENE_KINDS.map((k) => [k, []])) as unknown as Added["solid"];
	const added: Added = {
		solid: empty(),
		seeThrough: empty(),
		meshes,
		meshSlots: new MeshSlots(meshes),
		slotOf: new Map(),
		cache,
	};
	const cuts = [...(scene.unionCuts ?? [])];
	const boxes = [...(scene.unionBoxes ?? [])];
	// Each union drawn once in its own space for every union of its asset,
	// paint and made size: a place's copies of one union are many. One drawn
	// without a model inside it is kept for this scene alone.
	const lacking = new Map<string, Built>();
	let rows = 0;
	let numbers = 0;
	let placed = 0;
	for (const use of ready) {
		const key = buildKey(use);
		let built = cache.builds.get(key) ?? lacking.get(key);
		if (!built && rows < budget.rows && numbers < budget.numbers) {
			const roots = models.get(use.asset) ?? [];
			// Its parts in its own space first, to be made one surface there.
			const local: Added = { ...added, solid: empty(), seeThrough: empty() };
			const made = boxed(use) ? madeSize(use) : undefined;
			const drawn = drawChildData(
				roots,
				IDENTITY,
				use.paint,
				!use.paint.usePartColor,
				{ next: 0 },
				models,
				local,
				0,
			);
			built = seal(local, made, added, { add: drawn.add, take: drawn.take });
			if (drawn.missing) built.missed = true;
			built.lacking = drawn.lacking;
			(built.lacking ? lacking : cache.builds).set(key, built);
			cache.unbuilt.delete(key);
			yield;
		}
		if (
			built &&
			rows + built.out.length <= budget.rows &&
			numbers + numbersFor(built, added) <= budget.numbers
		) {
			const had = meshes.length;
			rows += placeInto(built, use, added);
			for (let slot = had; slot < meshes.length; slot++) {
				const made = meshes[slot].made;
				if (made) numbers += made.vertices.length + made.indices.length;
			}
			if (built.missed) cuts.push(use.id);
		} else {
			// Past what this tab can hold: its box, in its paint.
			if (!built) cache.unbuilt.add(key);
			const box = boxRow(use);
			if (box) {
				added[box.set].block.push(box.row);
				rows++;
			}
			boxes.push(use.id);
		}
		if (++placed % PLACED_A_STEP === 0) yield;
	}
	const join = (
		from: PlaceScene["kinds"],
		more: Record<SceneKind, Float32Array[]>,
	): PlaceScene["kinds"] => {
		const out = {} as PlaceScene["kinds"];
		for (const kind of SCENE_KINDS) {
			const parts = [from[kind].data.subarray(0, from[kind].count * SCENE_STRIDE), ...more[kind]];
			const data = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
			let at = 0;
			for (const p of parts) {
				data.set(p, at);
				at += p.length;
			}
			out[kind] = { data, count: data.length / SCENE_STRIDE };
		}
		return out;
	};
	return {
		...scene,
		kinds: join(scene.kinds, added.solid),
		translucent: join(scene.translucent, added.seeThrough),
		...(meshes.length > 0 ? { meshes } : {}),
		unionsDrawn: [...done, ...ready.map((use) => use.id)],
		unionCuts: cuts,
		...(boxes.length > 0 ? { unionBoxes: boxes } : {}),
	};
}

/**
 * `scene` with each union in `scene.unions` not drawn yet, whose ChildData is
 * in `models` by the key the union names it by, drawn and added to
 * `unionsDrawn`; past `budget`, the rest as their boxes, listed in
 * `unionBoxes` too. The same scene back when there is none.
 */
export function addUnions<T extends PlaceScene>(
	scene: T,
	models: ReadonlyMap<string, readonly RbxInstance[]>,
	budget: UnionBudget = UNION_BUDGET,
	cache?: UnionCache,
): T {
	const steps = unionSteps(scene, models, budget, cache);
	for (;;) {
		const step = steps.next();
		if (step.done) return step.value;
	}
}

/**
 * `addUnions`, a slice at a time: after each `sliceMs` of work it waits on
 * `pause`, so a page stays answering. Undefined once `stale` says the scene
 * is no longer wanted, checked at each pause.
 */
export async function addUnionsInSteps<T extends PlaceScene>(
	scene: T,
	models: ReadonlyMap<string, readonly RbxInstance[]>,
	options: {
		budget?: UnionBudget;
		cache?: UnionCache;
		sliceMs?: number;
		pause?: () => Promise<void>;
		stale?: () => boolean;
	} = {},
): Promise<T | undefined> {
	const slice = options.sliceMs ?? 12;
	const pause = options.pause ?? (() => new Promise<void>((go) => setTimeout(go, 0)));
	const steps = unionSteps(scene, models, options.budget, options.cache);
	let from = performance.now();
	for (;;) {
		const step = steps.next();
		if (step.done) return step.value;
		if (performance.now() - from < slice) continue;
		await pause();
		if (options.stale?.()) return undefined;
		from = performance.now();
	}
}

/**
 * The unions under `workspace` added to its scene, each listed in `unions`:
 * those that hold their own ChildData drawn now, and those whose AssetId
 * names a SolidModel left for the editor to draw once Sign in with Roblox has
 * downloaded it (`unionsWaiting`). Until then those are not drawn, as before.
 */
export function withUnions(
	scene: PlaceScene,
	workspace: RbxInstance | undefined,
	idOf: (inst: RbxInstance) => number | undefined,
): PlaceScene {
	const owns: UnionOwn[] = [];
	const visit = (inst: RbxInstance) => {
		for (const child of inst.children) visit(child);
		const own = unionOwn(inst, idOf(inst));
		if (own) owns.push(own);
	};
	if (workspace) visit(workspace);
	return unionsInto(scene, owns);
}

/**
 * What one union adds to a scene: that it is fully transparent, and so one of
 * `transparent`, or how it is drawn, with its ChildData where it holds its own.
 */
export type UnionOwn = { transparent: true } | { use: SceneUnion; inline?: readonly RbxInstance[] };

/**
 * What the union `inst` adds to a scene, `id` its row in the DataModel
 * browser; none for anything else, and for a union with nothing to draw it
 * from. It reads its own properties alone.
 */
export function unionOwn(inst: RbxInstance, id: number | undefined): UnionOwn | undefined {
	if (inst.className !== "UnionOperation") return undefined;
	if (id === undefined) return undefined;
	if (num(inst, "Transparency", 0) >= 0.999) return { transparent: true };
	const own = inlineChildData(inst);
	const asset = own ? `${INLINE}${id}` : unionAssetOf(inst);
	if (!asset) return undefined;
	const use = sceneUnion(inst, id, asset);
	if (!use) return undefined;
	return own ? { use, inline: own } : { use };
}

/** `use` for a union whose row is now `id`: one that holds its own ChildData names it by its row. */
export function renumberedUnion(use: SceneUnion, id: number): SceneUnion {
	if (use.id === id) return use;
	const own = use.asset === `${INLINE}${use.id}`;
	return { ...use, id, ...(own ? { asset: `${INLINE}${id}` } : {}) };
}

/** `scene` with the place's unions added, each as `unionOwn` gave it, in the place's order. */
export function unionsInto(scene: PlaceScene, owns: readonly UnionOwn[]): PlaceScene {
	const uses: SceneUnion[] = [];
	const inline = new Map<string, readonly RbxInstance[]>();
	let transparent = 0;
	for (const own of owns) {
		if ("transparent" in own) {
			transparent++;
			continue;
		}
		uses.push(own.use);
		if (own.inline) inline.set(own.use.asset, own.inline);
	}
	if (uses.length === 0 && transparent === 0) return scene;
	const named = { ...scene, transparent: scene.transparent + transparent };
	return uses.length > 0 ? addUnions({ ...named, unions: uses }, inline) : named;
}
