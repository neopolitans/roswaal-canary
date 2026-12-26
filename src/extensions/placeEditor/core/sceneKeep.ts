/**
 * A place's scene kept between edits, and changed where an edit changed the
 * place, in place of `buildPlaceScene` and `withUnions` walking every instance
 * again: on a place of 22,000 instances that walk was most of an edit's cost
 * (55 ms of 65, 17 Dec 2026).
 *
 * What each instance adds to the scene is kept by its place in the walk, which
 * goes into what is inside an instance before the instance itself: its row,
 * and whatever else it has (`Extra`). The scene is those put together in that
 * order, so it is the scene a walk of the whole place builds, and the tests
 * hold it to that one bit for bit.
 *
 * An instance's share is worked out by the functions a whole build uses
 * (`partOwn`, `pivotOf`, `lightOf`, `beamOf`, `emitterOf`, `gizmoOf`,
 * `unionOwn`). What each of them reads besides the instance itself decides
 * which shares an edit works out again (`dependents`):
 *
 * - a part reads the mesh modifier, Decals and Textures directly inside it;
 * - a light, a ParticleEmitter and an Attachment read what they are in, and
 *   the first two, in an Attachment, what that is in;
 * - a Model reads its PrimaryPart; a Beam and a constraint their two
 *   Attachments and what each is in; a weld its two parts.
 *
 * A function here that comes to read anything else needs `dependents` told.
 *
 * A Highlight reaches further: every part under what it adorns, each kept
 * for its mask alone where it is fully transparent. So in a place with a
 * Highlight in it, what the highlights cover is found again at every change,
 * by `workspaceHighlights` itself, and a part that comes under one or out
 * from under one has its share worked out again.
 *
 * These changes are taken:
 *
 * - `edited`: properties set, the tree and the outline as they were. Rows are
 *   written over, taken out or put in where they stand, and the answer is the
 *   patch `diffScene` would find.
 * - `renumbered`: the same, where the outline changed (a rename), so every
 *   row's id may have.
 * - `rebound`, before either: the place was read again after the write, so
 *   its instances are other objects. Each is the one at the same place in
 *   the walk, held to its class and its referent; the shares are as they were.
 * - `KeptScene.after`: another reading of the place, after an instance was
 *   added, deleted or duplicated, or instances were moved in the tree. A part
 *   found again keeps its share; everything else is worked out.
 */

import type { RbxInstance } from "../../../core/rbx/dom.js";
import { ADORN_CLASSES, type SceneAdornments, sceneAdornments } from "./adornments.js";
import { beamOf, emitterOf, type SceneBeam, type SceneEmitter } from "./effects.js";
import { gizmoOf, type SceneAttachment, type SceneJoint } from "./gizmos.js";
import { LEGACY_EFFECTS, legacyEmitters } from "./legacyEffects.js";
import {
	fillRows,
	highlightGhosts,
	isSketchbookStyle,
	lightOf,
	lightPart,
	MESH_SLOT,
	PARTS,
	type PartRow,
	type PlaceScene,
	partOwn,
	pivotOf,
	SCENE_KINDS,
	SCENE_STRIDE,
	type SceneHighlight,
	type SceneImage,
	type SceneMesh,
	type SketchStyles,
	sceneBounds,
	sceneCamera,
	sceneHighlights,
	sketchbookIgnored,
	sketchbookIgnores,
	sketchbookStyled,
	workspaceHighlights,
} from "./scene.js";
import { SCENE_FIELDS, type SceneField, type ScenePatch, sameGhosts } from "./sceneDiff.js";
import { sceneTerrain } from "./terrainScene.js";
import { type UnionOwn, unionOwn, unionsInto } from "./unions.js";

type IdOf = (inst: RbxInstance) => number | undefined;
type Ref = number | string;
type Rows = { data: Float32Array; count: number };
type RowSets = PlaceScene["kinds"];

const KINDS = SCENE_KINDS.length;
/**
 * The lists of rows: each kind's solid parts, then each kind's see-through
 * ones, then each kind's ghosts, which are drawn into the highlights' mask
 * alone and are in neither `kinds` nor `translucent`.
 */
const GHOSTS = KINDS * 2;
const LISTS = KINDS * 3;
/** Whether a row in list `code` is one of `kinds` or `translucent`'s: -1 is no row. */
const seen = (code: number) => code >= 0 && code < GHOSTS;
/** Where a row's id is, and its look. */
const ID = 13;
const LOOK = 14;

/**
 * The classes whose share of the scene reads what they are in: `lightOf`,
 * `emitterOf` and `gizmoOf`'s Attachment.
 */
const READS_HOLDER: ReadonlySet<string> = new Set([
	"PointLight",
	"SpotLight",
	"SurfaceLight",
	"ParticleEmitter",
	"Attachment",
	// legacyEmitters, as a ParticleEmitter.
	"Fire",
	"Smoke",
	"Sparkles",
]);

/** The references a share of the scene follows: `pivotOf`, `beamOf` and `gizmoOf` read these. */
const REFERENCES = [
	"PrimaryPart",
	"Attachment0",
	"Attachment1",
	"Part0",
	"Part1",
	"Part0Internal",
	"Part1Internal",
] as const;

/** One row being made: its numbers as a renderer reads them, and the same bytes as words. */
const ROW = new Float32Array(SCENE_STRIDE);
const ROW_WORDS = new Uint32Array(ROW.buffer);

/** What an instance adds to the scene besides a row. Never changed once made. */
interface Extra {
	/** A Model's pivot. */
	pivot?: number[];
	locked?: true;
	/** A fully transparent part. */
	transparent?: true;
	images?: SceneImage[];
	/** The mesh its row draws. */
	mesh?: { key: string; mesh: SceneMesh };
	/** A part's pivot, which is over a Model's for the same instance. */
	partPivot?: number[];
	light?: number[];
	beam?: SceneBeam;
	emitter?: SceneEmitter;
	/** A Fire's, Smoke's or Sparkles' emitters: see legacyEffects.ts. */
	presets?: SceneEmitter[];
	attachment?: SceneAttachment;
	joint?: SceneJoint;
	union?: UnionOwn;
}

/** One instance's share of the scene. */
interface Own {
	row?: PartRow;
	extra?: Extra;
	/** The instances its references name. */
	named?: RbxInstance[];
	/** A part that holds none of `REFERENCES`: its share reads nothing outside it. */
	plain: boolean;
}

/** The parts of the scene made from `Extra`s, and those found from the rows. */
const PIVOTS = 1;
const LOCKED = 2;
const IMAGES = 4;
const LIGHTS = 8;
const EFFECTS = 16;
const GIZMOS = 32;
const UNIONS = 64;
const COUNT = 128;
const BOUNDS = 256;
const CAMERA = 512;
/** `highlights` and the `ghosts` they cover: a patch carries both when they change. */
const HIGHLIGHTS = 1024;
/** `sketchIgnore`: the parts a SketchbookEffect leaves as they are. */
const IGNORED = 2048;
/** `sketchStyles`: each part's own SketchbookStyle overrides. */
const STYLED = 4096;
/** `terrain`: what the scene says of Workspace's Terrain. */
const TERRAIN = 8192;
/** `adornments`: the SelectionBoxes, handle adornments and ForceFields that draw. */
const ADORNMENTS = 16384;
const ALL = 32767;

/** Which of those each of a patch's fields is made from; none for what only a whole build changes. */
const FIELD_FROM: Record<SceneField, number> = {
	centre: BOUNDS,
	radius: BOUNDS,
	transparent: COUNT,
	pivots: PIVOTS,
	locked: LOCKED,
	camera: CAMERA,
	images: IMAGES,
	meshes: 0,
	lights: LIGHTS,
	lightParts: LIGHTS,
	unions: 0,
	unionsDrawn: 0,
	unionCuts: 0,
	unionBoxes: 0,
	effects: EFFECTS,
	gizmos: GIZMOS,
	highlights: HIGHLIGHTS,
	adornments: ADORNMENTS,
	sketchIgnore: IGNORED,
	sketchStyles: STYLED,
	terrain: TERRAIN,
};

/** One list of rows, and the place in the walk of the instance each row is. */
interface List {
	data: Float32Array;
	words: Uint32Array;
	/** Rising: a row is found, and its place among the rest, by its instance's place in the walk. */
	slots: Int32Array;
	count: number;
	/** The edit that last copied `data`: a scene handed out is never written to. */
	round: number;
	/** As the scene has it, while `data` is the same. */
	rows?: Rows;
}

/** What the place's unions add over the rest of the scene: see `layerOf`. */
interface Layer {
	transparent: number;
	over: Partial<PlaceScene>;
	rows?: { kinds: RowSets; translucent: RowSets };
}

/** Whether two values are the same, part for part: numbers as `Object.is` has them. */
function alike(a: unknown, b: unknown): boolean {
	if (Object.is(a, b)) return true;
	if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
	if (Array.isArray(a) || Array.isArray(b)) {
		if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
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

/** Which parts of the scene two `Extra`s of one instance leave different. */
function extraDirt(a: Extra | undefined, b: Extra | undefined): number {
	if (a === b) return 0;
	let dirt = 0;
	if (!alike(a?.pivot, b?.pivot) || !alike(a?.partPivot, b?.partPivot)) dirt |= PIVOTS;
	if (a?.locked !== b?.locked) dirt |= LOCKED;
	if (a?.transparent !== b?.transparent) dirt |= COUNT;
	if (!alike(a?.images, b?.images)) dirt |= IMAGES;
	if (!alike(a?.light, b?.light)) dirt |= LIGHTS;
	if (!alike(a?.beam, b?.beam) || !alike(a?.emitter, b?.emitter) || !alike(a?.presets, b?.presets))
		dirt |= EFFECTS;
	if (!alike(a?.attachment, b?.attachment) || !alike(a?.joint, b?.joint)) dirt |= GIZMOS;
	// A union's ChildData is read again each time, and is not compared.
	if (a?.union || b?.union) dirt |= UNIONS;
	return dirt;
}

/** The instances `inst` names in `REFERENCES`, and whether it holds any of them at all. */
function namedBy(inst: RbxInstance): { named?: RbxInstance[]; references: boolean } {
	let named: RbxInstance[] | undefined;
	let references = inst.props.has("WorldPivotData");
	for (const name of REFERENCES) {
		const prop = inst.props.get(name);
		if (!prop) continue;
		references = true;
		const to = prop.value as RbxInstance | null | undefined;
		if (to && typeof to === "object" && "className" in to) (named ??= []).push(to);
	}
	return { ...(named ? { named } : {}), references };
}

/**
 * What `inst` adds to the scene, `id` its row in the DataModel browser.
 * `ghost`: a fully transparent part a Highlight covers.
 */
function ownOf(inst: RbxInstance, id: number, idOf: IdOf, ghost: boolean): Own {
	const extra: Extra = {};
	let row: PartRow | undefined;
	let any = false;
	const pivot = pivotOf(inst);
	if (pivot) {
		extra.pivot = pivot;
		any = true;
	}
	const part = PARTS.has(inst.className);
	if (part) {
		const own = partOwn(inst, id, ghost);
		row = own.row;
		if (own.locked) extra.locked = true;
		if (own.transparent) extra.transparent = true;
		if (own.images.length > 0) extra.images = own.images;
		if (row?.mesh) extra.mesh = row.mesh;
		if (own.pivot) extra.partPivot = own.pivot;
		any ||=
			own.locked || own.transparent || own.images.length > 0 || Boolean(row?.mesh || own.pivot);
	}
	const light = lightOf(inst);
	if (light) {
		extra.light = light;
		any = true;
	}
	if (inst.className === "Beam") {
		const beam = beamOf(inst, id);
		if (beam) {
			extra.beam = beam;
			any = true;
		}
	} else if (inst.className === "ParticleEmitter") {
		const emitter = emitterOf(inst, id);
		if (emitter) {
			extra.emitter = emitter;
			any = true;
		}
	} else if (LEGACY_EFFECTS.has(inst.className)) {
		const presets = legacyEmitters(inst, id);
		if (presets.length > 0) {
			extra.presets = presets;
			any = true;
		}
	}
	const gizmo = gizmoOf(inst, idOf);
	if (gizmo?.attachment) extra.attachment = gizmo.attachment;
	if (gizmo?.joint) extra.joint = gizmo.joint;
	const union = unionOwn(inst, id);
	if (union) extra.union = union;
	any ||= Boolean(gizmo?.attachment || gizmo?.joint || union);

	const { named, references } = namedBy(inst);
	return {
		...(row ? { row } : {}),
		...(any ? { extra } : {}),
		...(named ? { named } : {}),
		plain: part && !references,
	};
}

/** The `k`th smallest of `v`, which is left in another order. None of them NaN. */
function nth(v: Float64Array, k: number): number {
	let lo = 0;
	let hi = v.length - 1;
	while (lo < hi) {
		const pivot = v[(lo + hi) >> 1];
		let i = lo;
		let j = hi;
		while (i <= j) {
			while (v[i] < pivot) i++;
			while (v[j] > pivot) j--;
			if (i <= j) {
				const t = v[i];
				v[i] = v[j];
				v[j] = t;
				i++;
				j--;
			}
		}
		if (k <= j) hi = j;
		else if (k >= i) lo = i;
		else break;
	}
	return v[k];
}

/**
 * `sceneBounds` of `positions`, found without sorting them: the same numbers.
 * Where the sort's own order would show -- a NaN among them, or a median of
 * nought, which is the first of +0 and -0 it met -- `sceneBounds` answers.
 */
export function keptBounds(positions: Float64Array): {
	centre: [number, number, number];
	radius: number;
} {
	const n = positions.length / 3;
	if (n === 0) return sceneBounds(positions);
	const axes = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
	for (let i = 0; i < n; i++)
		for (let a = 0; a < 3; a++) {
			const v = positions[i * 3 + a];
			if (Number.isNaN(v)) return sceneBounds(positions);
			axes[a][i] = v;
		}
	const half = Math.floor(n / 2);
	const centre: [number, number, number] = [
		nth(axes[0], half),
		nth(axes[1], half),
		nth(axes[2], half),
	];
	if (centre[0] === 0 || centre[1] === 0 || centre[2] === 0) return sceneBounds(positions);
	const dist = axes[0];
	for (let i = 0; i < n; i++) {
		const d = Math.hypot(
			positions[i * 3] - centre[0],
			positions[i * 3 + 1] - centre[1],
			positions[i * 3 + 2] - centre[2],
		);
		if (Number.isNaN(d)) return sceneBounds(positions);
		dist[i] = d;
	}
	return { centre, radius: Math.max(50, nth(dist, Math.floor(n * 0.95))) };
}

function noRows(): RowSets {
	const out = {} as RowSets;
	for (const kind of SCENE_KINDS) out[kind] = { data: new Float32Array(0), count: 0 };
	return out;
}

/**
 * What the place's unions add to a scene, apart from the scene they are added
 * to: `unionsInto` a copy of `base` with no rows, so that it need not draw
 * them again for a base that differs only elsewhere. It reads `base.meshes`,
 * and so holds for that list alone.
 */
function layerOf(base: PlaceScene, owns: readonly UnionOwn[]): Layer {
	const bare: PlaceScene = { ...base, kinds: noRows(), translucent: noRows() };
	const made = unionsInto(bare, owns);
	const over: Partial<PlaceScene> = {};
	if (made.unions !== bare.unions) over.unions = made.unions;
	if (made.meshes !== bare.meshes) over.meshes = made.meshes;
	if (made.unionsDrawn !== bare.unionsDrawn) over.unionsDrawn = made.unionsDrawn;
	if (made.unionCuts !== bare.unionCuts) over.unionCuts = made.unionCuts;
	if (made.unionBoxes !== bare.unionBoxes) over.unionBoxes = made.unionBoxes;
	return {
		transparent: made.transparent - bare.transparent,
		over,
		...(made.kinds !== bare.kinds
			? { rows: { kinds: made.kinds, translucent: made.translucent } }
			: {}),
	};
}

/** `base` with the unions' `layer` over it: what `unionsInto` makes of `base`. */
function overlaid(base: PlaceScene, layer: Layer): PlaceScene {
	const join = (under: RowSets, over: RowSets): RowSets => {
		const out = {} as RowSets;
		for (const kind of SCENE_KINDS) {
			const a = under[kind];
			const b = over[kind];
			if (b.count === 0) {
				out[kind] = a;
				continue;
			}
			const data = new Float32Array((a.count + b.count) * SCENE_STRIDE);
			data.set(a.data.subarray(0, a.count * SCENE_STRIDE), 0);
			data.set(b.data.subarray(0, b.count * SCENE_STRIDE), a.count * SCENE_STRIDE);
			out[kind] = { data, count: a.count + b.count };
		}
		return out;
	};
	const scene: PlaceScene = {
		...base,
		...layer.over,
		transparent: base.transparent + layer.transparent,
	};
	if (layer.rows) {
		scene.kinds = join(base.kinds, layer.rows.kinds);
		scene.translucent = join(base.translucent, layer.rows.translucent);
	}
	return scene;
}

/**
 * Each referent's place in `refs`, as a function of the referent. A binary
 * place's are whole numbers from nought, and are found in an array. Throws
 * for a referent two instances share: nothing is found by one.
 */
function slotsByRef(
	refs: readonly (Ref | undefined)[],
): (ref: Ref | undefined) => number | undefined {
	let top = -1;
	let numbered = true;
	for (const ref of refs) {
		if (ref === undefined) continue;
		if (typeof ref === "number" && Number.isInteger(ref) && ref >= 0) top = Math.max(top, ref);
		else numbered = false;
	}
	const twice = () => new Error("two instances share a referent");
	if (numbered && top < refs.length * 4 + 1024) {
		const at = new Int32Array(top + 1).fill(-1);
		refs.forEach((ref, slot) => {
			if (ref === undefined) return;
			if (at[ref as number] !== -1) throw twice();
			at[ref as number] = slot;
		});
		return (ref) => {
			const slot = typeof ref === "number" ? at[ref] : undefined;
			return slot === undefined || slot < 0 ? undefined : slot;
		};
	}
	const map = new Map<Ref, number>();
	refs.forEach((ref, slot) => {
		if (ref === undefined) return;
		if (map.has(ref)) throw twice();
		map.set(ref, slot);
	});
	return (ref) => (ref === undefined ? undefined : map.get(ref));
}

/** Where `slot` is in `list`, or where it would go: the first row not before it. */
function rowFor(list: List, slot: number): number {
	let lo = 0;
	let hi = list.count;
	while (lo < hi) {
		const mid = (lo + hi) >> 1;
		if (list.slots[mid] < slot) lo = mid + 1;
		else hi = mid;
	}
	return lo;
}

export class KeptScene {
	/** The place's scene as it now is: what `buildPlaceScene` and `withUnions` build. */
	scene: PlaceScene = undefined as unknown as PlaceScene;

	/** The instances under Workspace, what is inside each before it, Workspace last. */
	private nodes: RbxInstance[] = [];
	/** Each instance's place in `nodes`, made when an edit first asks. */
	private slotOf: Map<RbxInstance, number> | undefined;
	/** Where each instance's own tree starts: every slot from there to its own is inside it. */
	private first = new Int32Array(0);
	/** Each instance's referent when this was made, for `after`. */
	private readonly refs: (Ref | undefined)[] = [];
	private ids = new Int32Array(0);
	/** Each instance's list, or -1 for one with no row. */
	private code = new Int8Array(0);
	/** Each instance's row, its look without a mesh. */
	private words = new Uint32Array(0);
	/** Each row's middle, as the numbers it was worked out as. */
	private pos = new Float64Array(0);
	private plain = new Uint8Array(0);
	private readonly extra: (Extra | undefined)[] = [];
	private readonly named: (RbxInstance[] | undefined)[] = [];
	/** The slots whose share reads each instance through a reference. */
	private readonly readers = new Map<RbxInstance, Set<number>>();

	private lists: List[] = [];
	private meshes: SceneMesh[] = [];
	private readonly meshSlots = new Map<string, number>();
	private round = 0;

	private pivots: Record<number, number[]> = {};
	private locked: number[] = [];
	private images: SceneImage[] = [];
	private lights: number[] = [];
	/** The part each is in, by its id. */
	private lightParts: number[] = [];
	private beams: SceneBeam[] = [];
	private emitters: SceneEmitter[] = [];
	private attachments: SceneAttachment[] = [];
	private joints: SceneJoint[] = [];
	private unions: UnionOwn[] = [];
	private transparent = 0;
	private bounds: { centre: [number, number, number]; radius: number } = {
		centre: [0, 0, 0],
		radius: 100,
	};
	private camera: PlaceScene["camera"];
	private terrain: PlaceScene["terrain"];
	private layer: Layer | undefined;

	/** How many Highlights are under Workspace, on or off: with none, nothing is looked for. */
	private highlightCount = 0;
	/** The highlights that are on, as the scene has them; none for none. */
	private highlights: SceneHighlight[] | undefined;
	/** Each part a highlight covers that is fully transparent, and how many. */
	private ghost = new Uint8Array(0);
	private ghosts = 0;

	/**
	 * How many adornments and ForceFields are under Workspace, drawn or not:
	 * with none, nothing is looked for. Each reaches as far as a Highlight
	 * (an Adornee anywhere, a Model's parts), so with any they are all found
	 * again at every change, as the highlights are.
	 */
	private adornCount = 0;
	/** The adornments that draw, as the scene has them; none for none. */
	private adornments: SceneAdornments | undefined;

	/** How many instances carry SketchbookIgnore: with none, and none tagged by a change, nothing is looked for. */
	private ignoreTagged = 0;
	/** The parts a SketchbookEffect leaves as they are, as the scene has them; none for none. */
	private ignored: number[] | undefined;
	/**
	 * How many SketchbookStyles and tagged instances there are: with none,
	 * and none among a change, nothing is looked for.
	 */
	private styleHeld = 0;
	/** Each part's own styles, as the scene has them; none for none. */
	private styled: SketchStyles | undefined;

	private constructor(
		private workspace: RbxInstance | undefined,
		private idOf: IdOf,
	) {}

	/** The scene of `workspace`, kept. */
	static of(workspace: RbxInstance | undefined, idOf: IdOf): KeptScene {
		const kept = new KeptScene(workspace, idOf);
		kept.walk();
		kept.rehighlight();
		kept.readorn();
		kept.reignore();
		kept.restyle();
		for (let slot = 0; slot < kept.nodes.length; slot++) kept.work(slot);
		kept.assemble();
		return kept;
	}

	/**
	 * The scene of `workspace`, another reading of the place `old` is of after
	 * an instance was added to it, deleted from it or duplicated in it, and
	 * nothing else was changed but references to what was deleted or put back.
	 * `removed` is the referent, in the reading `old` is of, of the instance
	 * deleted.
	 *
	 * A part is the part `old` has by the same referent, and keeps its share,
	 * unless that referent was in what was deleted: a binary place moves its
	 * last instances into the referents a deletion frees. A part with anything
	 * else inside it than it had is worked out again, as is one a highlight
	 * covers now and did not, or did and does not, and everything that is not
	 * a part, or names another instance, or holds an image, whose row is in it.
	 *
	 * `moved`: instances were moved in the tree too, or several taken out of
	 * it. A referent is then not enough to know a part by, as any of those
	 * taken out may have given theirs to another, so a part is the part `old`
	 * has only where it is the very same instance. `edited` are those that
	 * have another value than they had, and are worked out again.
	 */
	static after(
		old: KeptScene,
		workspace: RbxInstance | undefined,
		idOf: IdOf,
		removed?: Ref,
		moved = false,
		edited: ReadonlySet<RbxInstance> = new Set(),
	): KeptScene {
		const kept = new KeptScene(workspace, idOf);
		kept.walk();
		kept.rehighlight();
		kept.readorn();
		kept.reignore();
		kept.restyle();
		const slotOf = slotsByRef(old.refs);
		const same = moved ? old.slots() : undefined;
		const gone = slotOf(removed);
		const goneFrom = gone === undefined ? -1 : old.first[gone];
		const goneTo = gone === undefined ? -1 : gone;
		// Each instance's slot in `old`, or -1: they are met inside first.
		const was = new Int32Array(kept.nodes.length);
		const taken = new Uint8Array(old.nodes.length);
		for (let slot = 0; slot < kept.nodes.length; slot++) {
			const inst = kept.nodes[slot];
			let from = same ? same.get(inst) : slotOf(inst.ref);
			if (from !== undefined && from >= goneFrom && from <= goneTo) from = undefined;
			if (from !== undefined) {
				if (old.nodes[from].className !== inst.className || taken[from])
					throw new Error(`${inst.name} is not the ${old.nodes[from].className} it was`);
				taken[from] = 1;
			}
			was[slot] = from ?? -1;
			if (
				from === undefined ||
				edited.has(inst) ||
				!old.plain[from] ||
				old.extra[from]?.images ||
				old.ghost[from] !== kept.ghost[slot]
			) {
				kept.work(slot);
				continue;
			}
			// What is directly inside it, last first, is what was, in the same order.
			let within = true;
			let a = slot - 1;
			let b = from - 1;
			const aEnd = kept.first[slot];
			const bEnd = old.first[from];
			while (within && a >= aEnd && b >= bEnd) {
				if (was[a] !== b) within = false;
				a = kept.first[a] - 1;
				b = old.first[b] - 1;
			}
			if (!within || a >= aEnd || b >= bEnd) {
				kept.work(slot);
				continue;
			}
			kept.code[slot] = old.code[from];
			kept.words.set(
				old.words.subarray(from * SCENE_STRIDE, (from + 1) * SCENE_STRIDE),
				slot * SCENE_STRIDE,
			);
			kept.pos.set(old.pos.subarray(from * 3, from * 3 + 3), slot * 3);
			kept.plain[slot] = 1;
			kept.extra[slot] = old.extra[from];
		}
		kept.assemble();
		return kept;
	}

	/**
	 * The place was read again, after a write that set properties and left
	 * every instance where it was: `workspace` is that reading's, and `idOf`
	 * its outline's. Each instance is taken for the one at its place in the
	 * walk, and every share stays as it was: `edited` or `renumbered` is then
	 * told what the write changed, by that reading's instances.
	 *
	 * False, and nothing changed, unless the reading is the same tree: as
	 * many instances, each of the class and with the referent of the one at
	 * its place, with as many inside it; and, unless the write `renamed` one,
	 * each with the id it had.
	 */
	rebound(workspace: RbxInstance | undefined, idOf: IdOf, renamed: boolean): boolean {
		const n = this.nodes.length;
		const nodes: RbxInstance[] = [];
		let same = true;
		const visit = (inst: RbxInstance) => {
			const start = nodes.length;
			for (const child of inst.children) {
				visit(child);
				if (!same) return;
			}
			const slot = nodes.length;
			same =
				slot < n &&
				this.first[slot] === start &&
				this.nodes[slot].className === inst.className &&
				this.refs[slot] === inst.ref &&
				(renamed || this.ids[slot] === idOf(inst));
			nodes.push(inst);
		};
		if (workspace) visit(workspace);
		if (!same || nodes.length !== n) return false;
		this.nodes = nodes;
		this.workspace = workspace;
		this.idOf = idOf;
		this.slotOf = undefined;
		// What each share reads through a reference, by that reading's instances.
		this.readers.clear();
		for (let slot = 0; slot < n; slot++) {
			if (!this.named[slot]) continue;
			this.named[slot] = namedBy(nodes[slot]).named;
			for (const to of this.named[slot] ?? []) this.reads(slot, to);
		}
		return true;
	}

	/**
	 * The properties of `changed` were set, and nothing else: the tree and the
	 * outline are as they were. Answers what turns the scene before into the
	 * scene now, as `diffScene` finds it; none where that was not worked out,
	 * and `diffScene` has to be asked.
	 */
	edited(changed: Iterable<RbxInstance>): ScenePatch | undefined {
		const before = this.scene;
		let dirt = 0;
		let remesh = false;
		const moved: { slot: number; was: number }[] = [];
		const old = new Uint32Array(SCENE_STRIDE);
		const set = [...changed];
		const again = this.dependents(set);
		const lit = this.highlights;
		const ghosts = this.ghosts;
		for (const slot of this.rehighlight()) again.add(slot);
		if (!alike(lit, this.highlights) || ghosts > 0 !== this.ghosts > 0) dirt |= HIGHLIGHTS;
		if (this.readorn()) dirt |= ADORNMENTS;
		if (this.reignore(set)) dirt |= IGNORED;
		if (this.restyle(set)) dirt |= STYLED;
		for (const slot of again) {
			const code = this.code[slot];
			const extra = this.extra[slot];
			const at = slot * SCENE_STRIDE;
			old.set(this.words.subarray(at, at + SCENE_STRIDE));
			const [x, y, z] = this.pos.subarray(slot * 3, slot * 3 + 3);
			this.work(slot);
			let row = code !== this.code[slot];
			for (let w = 0; !row && w < SCENE_STRIDE; w++)
				row = w !== ID && old[w] !== this.words[at + w];
			if (row) moved.push({ slot, was: code });
			if (
				seen(code) !== seen(this.code[slot]) ||
				!Object.is(x, this.pos[slot * 3]) ||
				!Object.is(y, this.pos[slot * 3 + 1]) ||
				!Object.is(z, this.pos[slot * 3 + 2])
			)
				dirt |= BOUNDS;
			dirt |= extraDirt(extra, this.extra[slot]);
			if (extra?.mesh?.key !== this.extra[slot]?.mesh?.key) remesh = true;
		}
		const camera = sceneCamera(this.workspace, this.idOf);
		if (!alike(camera, this.camera)) dirt |= CAMERA;
		if (!alike(sceneTerrain(this.workspace), this.terrain)) dirt |= TERRAIN;
		// A mesh come or gone moves the slots of the meshes after it.
		if (remesh) {
			this.assemble();
			return undefined;
		}
		if (dirt !== 0 || moved.length > 0) {
			this.round++;
			for (const { slot, was } of moved) this.place(slot, was);
			if (dirt & UNIONS) this.layer = undefined;
			this.gather(dirt);
			this.publish();
		}
		return dirt & UNIONS ? undefined : this.patch(before, moved, dirt);
	}

	/**
	 * The properties of `changed` were set, and the outline is another: a
	 * rename puts an instance elsewhere among its siblings, and `idOf` is the
	 * new outline's. The tree is as it was.
	 */
	renumbered(changed: Iterable<RbxInstance>, idOf: IdOf): void {
		this.idOf = idOf;
		const again = this.dependents(changed);
		this.number();
		for (const slot of this.rehighlight()) again.add(slot);
		this.readorn();
		this.reignore();
		this.restyle();
		// Whatever holds an id besides a row's own.
		this.extra.forEach((extra, slot) => {
			if (
				extra &&
				(extra.images ||
					extra.beam ||
					extra.emitter ||
					extra.presets ||
					extra.attachment ||
					extra.joint ||
					extra.union)
			)
				again.add(slot);
		});
		for (const slot of again) this.work(slot);
		this.assemble();
	}

	/** Each instance's place in the walk. */
	private walk(): void {
		const first: number[] = [];
		const visit = (inst: RbxInstance) => {
			const start = this.nodes.length;
			for (const child of inst.children) visit(child);
			if (inst.className === "Highlight") this.highlightCount++;
			if (ADORN_CLASSES.has(inst.className)) this.adornCount++;
			first.push(start);
			this.refs.push(inst.ref);
			this.nodes.push(inst);
		};
		if (this.workspace) visit(this.workspace);
		const n = this.nodes.length;
		this.first = Int32Array.from(first);
		this.ids = new Int32Array(n);
		this.code = new Int8Array(n).fill(-1);
		this.words = new Uint32Array(n * SCENE_STRIDE);
		this.pos = new Float64Array(n * 3);
		this.plain = new Uint8Array(n);
		this.ghost = new Uint8Array(n);
		this.extra.length = n;
		this.named.length = n;
		this.number();
	}

	/**
	 * What the place's highlights cover, found again: `highlights`, and the
	 * fully transparent parts under them. Answers the slots of the parts that
	 * are one of those now and were not, or were and are not: each has
	 * another share. Nothing is looked for in a place with no Highlight.
	 */
	private rehighlight(): number[] {
		if (this.highlightCount === 0) return [];
		const found = workspaceHighlights(this.workspace);
		const ghost = new Uint8Array(this.nodes.length);
		for (const part of highlightGhosts(found)) {
			const slot = this.slots().get(part);
			if (slot === undefined) throw new Error(`${part.name} is highlighted outside Workspace`);
			ghost[slot] = 1;
		}
		const turned: number[] = [];
		let ghosts = 0;
		for (let slot = 0; slot < ghost.length; slot++) {
			ghosts += ghost[slot];
			if (ghost[slot] !== this.ghost[slot]) turned.push(slot);
		}
		this.ghost = ghost;
		this.ghosts = ghosts;
		this.highlights = found.length > 0 ? sceneHighlights(found, this.idOf) : undefined;
		return turned;
	}

	/**
	 * The adornments that draw, found again, and whether they are others than
	 * they were. Nothing is looked for in a place with none.
	 */
	private readorn(): boolean {
		if (this.adornCount === 0 && !this.adornments) return false;
		const was = this.adornments;
		this.adornments = this.adornCount > 0 ? sceneAdornments(this.workspace) : undefined;
		return !alike(was, this.adornments);
	}

	/**
	 * The parts a SketchbookEffect leaves as they are, found again, and
	 * whether they are others than they were. After `changed` alone were
	 * set, nothing is looked for unless the place had a tagged instance or
	 * one of them is tagged now.
	 */
	private reignore(changed?: readonly RbxInstance[]): boolean {
		if (changed && this.ignoreTagged === 0 && !changed.some(sketchbookIgnores)) return false;
		const was = this.ignored;
		const found = sketchbookIgnored(this.workspace, this.idOf);
		this.ignoreTagged = found.tagged;
		this.ignored = found.parts.length > 0 ? found.parts : undefined;
		return !alike(was, this.ignored);
	}

	/**
	 * Each part's own styles, found again, and whether they are others than
	 * they were. After `changed` alone were set, nothing is looked for unless
	 * the place had a style or a tagged instance, or one of them is one now:
	 * a style's settings, where it is and what it is in are all read whole.
	 */
	private restyle(changed?: readonly RbxInstance[]): boolean {
		if (
			changed &&
			this.styleHeld === 0 &&
			!changed.some((inst) => sketchbookIgnores(inst) || isSketchbookStyle(inst))
		)
			return false;
		const was = this.styled;
		const found = sketchbookStyled(this.workspace, this.idOf);
		this.styleHeld = found.held;
		this.styled = found.styles;
		return !alike(was, this.styled);
	}

	/** Each instance's place in `nodes`. */
	private slots(): Map<RbxInstance, number> {
		if (this.slotOf) return this.slotOf;
		const slotOf = new Map<RbxInstance, number>();
		for (let slot = 0; slot < this.nodes.length; slot++) slotOf.set(this.nodes[slot], slot);
		this.slotOf = slotOf;
		return slotOf;
	}

	/** Each instance's id, from the outline. */
	private number(): void {
		for (let slot = 0; slot < this.nodes.length; slot++) {
			const id = this.idOf(this.nodes[slot]);
			if (id === undefined) throw new Error(`${this.nodes[slot].name} is not in the outline`);
			this.ids[slot] = id;
		}
	}

	/** Works out the share of the instance at `slot`, and keeps it. */
	private work(slot: number): void {
		const own = ownOf(this.nodes[slot], this.ids[slot], this.idOf, this.ghost[slot] === 1);
		const at = slot * SCENE_STRIDE;
		if (own.row) {
			const set = own.row.set === "ghost" ? 2 : own.row.set === "seeThrough" ? 1 : 0;
			this.code[slot] = set * KINDS + SCENE_KINDS.indexOf(own.row.kind);
			fillRows(own.row.words, ROW, ROW_WORDS);
			this.words.set(ROW_WORDS, at);
			this.pos[slot * 3] = own.row.words[9];
			this.pos[slot * 3 + 1] = own.row.words[10];
			this.pos[slot * 3 + 2] = own.row.words[11];
		} else {
			this.code[slot] = -1;
			this.words.fill(0, at, at + SCENE_STRIDE);
			this.pos.fill(0, slot * 3, slot * 3 + 3);
		}
		this.plain[slot] = own.plain ? 1 : 0;
		this.extra[slot] = own.extra;
		for (const to of this.named[slot] ?? []) this.readers.get(to)?.delete(slot);
		this.named[slot] = own.named;
		for (const to of own.named ?? []) this.reads(slot, to);
	}

	/** The share at `slot` reads `to` through a reference. */
	private reads(slot: number, to: RbxInstance): void {
		const set = this.readers.get(to);
		if (set) set.add(slot);
		else this.readers.set(to, new Set([slot]));
	}

	/**
	 * The slots whose share of the scene an edit to `changed` may change: each
	 * of them; what it is in, which reads a modifier, a Decal or a Texture;
	 * what is in it that reads it, and in an Attachment in it; and whatever
	 * names it, or names something in it, in a reference.
	 */
	private dependents(changed: Iterable<RbxInstance>): Set<number> {
		const out = new Set<number>();
		const slotOf = this.slots();
		const add = (inst: RbxInstance | null) => {
			const slot = inst ? slotOf.get(inst) : undefined;
			if (slot !== undefined) out.add(slot);
		};
		const readers = (inst: RbxInstance) => {
			for (const slot of this.readers.get(inst) ?? []) out.add(slot);
		};
		for (const inst of changed) {
			add(inst);
			add(inst.parent);
			readers(inst);
			for (const child of inst.children) {
				readers(child);
				if (READS_HOLDER.has(child.className)) add(child);
				if (child.className !== "Attachment") continue;
				for (const inner of child.children) if (READS_HOLDER.has(inner.className)) add(inner);
			}
		}
		return out;
	}

	/** One row written into a list: its words, its id, and its mesh's slot in its look. */
	private write(to: Uint32Array, at: number, slot: number): void {
		const from = slot * SCENE_STRIDE;
		for (let w = 0; w < SCENE_STRIDE; w++) to[at + w] = this.words[from + w];
		to[at + ID] = this.ids[slot];
		const mesh = this.extra[slot]?.mesh;
		if (!mesh) return;
		const held = this.meshSlots.get(mesh.key);
		if (held === undefined) throw new Error("a row's mesh has no slot");
		to[at + LOOK] = this.words[from + LOOK] + (held + 1) * MESH_SLOT;
	}

	/** The whole scene put together from each instance's share. */
	private assemble(): void {
		const n = this.nodes.length;
		const counts = new Int32Array(LISTS);
		for (let slot = 0; slot < n; slot++) if (this.code[slot] >= 0) counts[this.code[slot]]++;
		this.lists = Array.from(counts, (count) => {
			const data = new Float32Array(count * SCENE_STRIDE);
			return {
				data,
				words: new Uint32Array(data.buffer),
				slots: new Int32Array(count),
				count: 0,
				round: this.round,
			};
		});
		this.meshes = [];
		this.meshSlots.clear();
		for (let slot = 0; slot < n; slot++) {
			const code = this.code[slot];
			if (code < 0) continue;
			const mesh = this.extra[slot]?.mesh;
			if (mesh && !this.meshSlots.has(mesh.key)) {
				this.meshSlots.set(mesh.key, this.meshes.length);
				this.meshes.push(mesh.mesh);
			}
			const list = this.lists[code];
			list.slots[list.count] = slot;
			this.write(list.words, list.count * SCENE_STRIDE, slot);
			list.count++;
		}
		this.layer = undefined;
		this.gather(ALL);
		this.publish();
	}

	/** The row of `slot` put where its share now has it, from the list `was`. */
	private place(slot: number, was: number): void {
		const now = this.code[slot];
		if (was >= 0 && was === now) {
			const list = this.lists[now];
			const row = rowFor(list, slot);
			if (list.slots[row] !== slot || row >= list.count)
				throw new Error("a row is not in its list");
			if (list.round !== this.round) this.resize(list, list.count, list.count);
			this.write(list.words, row * SCENE_STRIDE, slot);
			return;
		}
		if (was >= 0) {
			const list = this.lists[was];
			const row = rowFor(list, slot);
			if (list.slots[row] !== slot || row >= list.count)
				throw new Error("a row is not in its list");
			this.resize(list, row, row + 1);
		}
		if (now >= 0) {
			const list = this.lists[now];
			const row = rowFor(list, slot);
			this.resize(list, row, row, slot);
			this.write(list.words, row * SCENE_STRIDE, slot);
		}
	}

	/**
	 * `list` in arrays of its own, the rows from `cut` up to `keep` left out
	 * and, with `slot`, room for its row at `cut`.
	 */
	private resize(list: List, cut: number, keep: number, slot?: number): void {
		const room = slot === undefined ? 0 : 1;
		const count = list.count - (keep - cut) + room;
		const data = new Float32Array(count * SCENE_STRIDE);
		const slots = new Int32Array(count);
		data.set(list.data.subarray(0, cut * SCENE_STRIDE), 0);
		data.set(
			list.data.subarray(keep * SCENE_STRIDE, list.count * SCENE_STRIDE),
			(cut + room) * SCENE_STRIDE,
		);
		slots.set(list.slots.subarray(0, cut), 0);
		slots.set(list.slots.subarray(keep, list.count), cut + room);
		if (slot !== undefined) slots[cut] = slot;
		list.data = data;
		list.words = new Uint32Array(data.buffer);
		list.slots = slots;
		list.count = count;
		list.round = this.round;
		list.rows = undefined;
	}

	/** The parts of the scene `dirt` names, made again from every instance's share. */
	private gather(dirt: number): void {
		const n = this.nodes.length;
		if (dirt & CAMERA) this.camera = sceneCamera(this.workspace, this.idOf);
		if (dirt & TERRAIN) this.terrain = sceneTerrain(this.workspace);
		if (dirt & BOUNDS) {
			let rows = 0;
			for (let slot = 0; slot < n; slot++) if (seen(this.code[slot])) rows++;
			const positions = new Float64Array(rows * 3);
			let at = 0;
			for (let slot = 0; slot < n; slot++) {
				if (!seen(this.code[slot])) continue;
				positions[at++] = this.pos[slot * 3];
				positions[at++] = this.pos[slot * 3 + 1];
				positions[at++] = this.pos[slot * 3 + 2];
			}
			this.bounds = keptBounds(positions);
		}
		const from = dirt & (PIVOTS | LOCKED | IMAGES | LIGHTS | EFFECTS | GIZMOS | UNIONS | COUNT);
		if (from === 0) return;
		if (dirt & PIVOTS) this.pivots = {};
		if (dirt & LOCKED) this.locked = [];
		if (dirt & IMAGES) this.images = [];
		if (dirt & LIGHTS) {
			this.lights = [];
			this.lightParts = [];
		}
		if (dirt & EFFECTS) {
			this.beams = [];
			this.emitters = [];
		}
		if (dirt & GIZMOS) {
			this.attachments = [];
			this.joints = [];
		}
		if (dirt & UNIONS) this.unions = [];
		if (dirt & COUNT) this.transparent = 0;
		for (let slot = 0; slot < n; slot++) {
			const extra = this.extra[slot];
			if (!extra) continue;
			const id = this.ids[slot];
			if (dirt & PIVOTS) {
				if (extra.pivot) this.pivots[id] = extra.pivot;
				if (extra.partPivot) this.pivots[id] = extra.partPivot;
			}
			if (dirt & LOCKED && extra.locked) this.locked.push(id);
			if (dirt & COUNT && extra.transparent) this.transparent++;
			if (dirt & IMAGES && extra.images) for (const image of extra.images) this.images.push(image);
			if (dirt & LIGHTS && extra.light) {
				for (const value of extra.light) this.lights.push(value);
				const part = lightPart(this.nodes[slot]);
				this.lightParts.push((part && this.idOf(part)) ?? -1);
			}
			if (dirt & EFFECTS) {
				if (extra.beam) this.beams.push(extra.beam);
				if (extra.emitter) this.emitters.push(extra.emitter);
				if (extra.presets) for (const e of extra.presets) this.emitters.push(e);
			}
			if (dirt & GIZMOS) {
				if (extra.attachment) this.attachments.push(extra.attachment);
				if (extra.joint) this.joints.push(extra.joint);
			}
			if (dirt & UNIONS && extra.union) this.unions.push(extra.union);
		}
	}

	/** `scene` from what is kept, each part there or not as `buildPlaceScene` has it. */
	private publish(): void {
		const pack = (set: number): RowSets => {
			const out = {} as RowSets;
			SCENE_KINDS.forEach((kind, k) => {
				const list = this.lists[set * KINDS + k];
				list.rows ??= { data: list.data, count: list.count };
				out[kind] = list.rows;
			});
			return out;
		};
		const base: PlaceScene = {
			kinds: pack(0),
			translucent: pack(1),
			centre: this.bounds.centre,
			radius: this.bounds.radius,
			transparent: this.transparent,
			pivots: this.pivots,
			...(this.images.length > 0 ? { images: this.images } : {}),
			...(this.meshes.length > 0 ? { meshes: this.meshes } : {}),
			...(this.locked.length > 0 ? { locked: this.locked } : {}),
		};
		if (this.lights.length > 0) {
			base.lights = this.lights;
			base.lightParts = this.lightParts;
		}
		if (this.beams.length > 0 || this.emitters.length > 0)
			base.effects = { beams: this.beams, emitters: this.emitters };
		if (this.attachments.length > 0 || this.joints.length > 0)
			base.gizmos = { attachments: this.attachments, joints: this.joints };
		if (this.camera) base.camera = this.camera;
		if (this.terrain) base.terrain = this.terrain;
		if (this.adornments) base.adornments = this.adornments;
		if (this.highlights) {
			base.highlights = this.highlights;
			if (this.ghosts > 0) base.ghosts = pack(2);
		}
		if (this.ignored) base.sketchIgnore = this.ignored;
		if (this.styled) base.sketchStyles = this.styled;
		if (this.unions.length === 0) {
			this.scene = base;
			return;
		}
		this.layer ??= layerOf(base, this.unions);
		this.scene = overlaid(base, this.layer);
	}

	/**
	 * What turns `before` into the scene now, as `diffScene` finds it: `moved`
	 * are the instances whose rows are not as they were, and `dirt` the other
	 * parts of the scene that may not be.
	 */
	private patch(
		before: PlaceScene,
		moved: readonly { slot: number; was: number }[],
		dirt: number,
	): ScenePatch {
		const sets = [noRows(), noRows()];
		// A row that was a ghost's and is one still is in neither scene's rows.
		const slots = moved
			.filter((m) => seen(m.was) || seen(this.code[m.slot]))
			.map((m) => m.slot)
			.sort((a, b) => a - b);
		const counts = new Int32Array(LISTS);
		for (const slot of slots) if (seen(this.code[slot])) counts[this.code[slot]]++;
		const words: Uint32Array[] = [];
		SCENE_KINDS.forEach((kind, k) => {
			for (let set = 0; set < 2; set++) {
				const count = counts[set * KINDS + k];
				const data = new Float32Array(count * SCENE_STRIDE);
				sets[set][kind] = { data, count };
				words[set * KINDS + k] = new Uint32Array(data.buffer);
			}
		});
		counts.fill(0);
		for (const slot of slots) {
			const code = this.code[slot];
			if (!seen(code)) continue;
			this.write(words[code], counts[code] * SCENE_STRIDE, slot);
			counts[code]++;
		}
		const fields: ScenePatch["fields"] = {};
		for (const key of SCENE_FIELDS) {
			if (!(FIELD_FROM[key] & dirt)) continue;
			if (JSON.stringify(before[key]) !== JSON.stringify(this.scene[key]))
				(fields as Record<string, unknown>)[key] = this.scene[key];
		}
		return {
			changed: slots.map((slot) => this.ids[slot]).sort((a, b) => a - b),
			kinds: sets[0],
			translucent: sets[1],
			fields,
			...(sameGhosts(before.ghosts, this.scene.ghosts)
				? {}
				: { ghosts: this.scene.ghosts ?? null }),
		};
	}
}

/**
 * Where two scenes differ, as a viewer could tell: the first of their parts
 * that is not the same in both, or undefined. Rows are held bit for bit, in
 * their order; the rest as the JSON a viewer is sent.
 */
export function sceneDifference(a: PlaceScene, b: PlaceScene): string | undefined {
	for (const set of ["kinds", "translucent", "ghosts"] as const) {
		const x = a[set];
		const y = b[set];
		if (!x || !y) {
			if (x || y) return set;
			continue;
		}
		for (const kind of SCENE_KINDS) {
			if (x[kind].count !== y[kind].count) return `${set}.${kind}`;
			const n = x[kind].count * SCENE_STRIDE;
			const u = new Uint32Array(x[kind].data.buffer, x[kind].data.byteOffset, n);
			const v = new Uint32Array(y[kind].data.buffer, y[kind].data.byteOffset, n);
			for (let i = 0; i < n; i++) if (u[i] !== v[i]) return `${set}.${kind}`;
		}
	}
	const rest = (scene: PlaceScene): Record<string, unknown> => {
		const { kinds: _kinds, translucent: _translucent, ghosts: _ghosts, ...other } = scene;
		return other;
	};
	const x = rest(a);
	const y = rest(b);
	for (const key of new Set([...Object.keys(x), ...Object.keys(y)]))
		if (JSON.stringify(x[key]) !== JSON.stringify(y[key])) return key;
	return undefined;
}
