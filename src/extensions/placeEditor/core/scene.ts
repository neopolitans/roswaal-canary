/**
 * A place's Workspace as the viewport draws it: one instance buffer per shape.
 *
 * Built by the host, from the place it has already parsed, and sent to the
 * editor whole -- the editor never holds the place, only names and classes
 * (see `browse.ts`), and a buffer is the one other thing a renderer needs.
 *
 * Each instance is 15 words (60 bytes):
 *
 * - c0, c1, c2: the CFrame's rotation columns, each times the size on its axis;
 * - p: the position;
 * - colour: RGBA8, packed into one word, the alpha 1 - Transparency;
 * - id: the instance's place in the DataModel browser's order, so a click in
 *   the view and a row in the tree name the same instance;
 * - look: its row in `MATERIALS` in the low byte, Reflectance × 255 in the next
 *   (as much as its material shows: `reflectanceShown`),
 *   and in the top sixteen bits its mesh's place in `meshes` plus one, or 0.
 *
 * Parts that are seen through -- Transparency above 0, or ForceField -- are
 * kept apart, in `translucent`, to be drawn after the rest and blended.
 *
 * A MeshPart, or a part with a FileMesh, is its box until its mesh has been
 * downloaded and read, and then its mesh. Fully transparent parts are left
 * out, and a mesh modifier's Scale and Offset are applied to the shape it
 * stands for.
 */

import { assetIdOf, readAttributes } from "../../../core/rbx/browse.js";
import { START_ORBIT } from "../../../core/rbx/publishCopy.js";

/**
 * A mesh or image Roswaal carries for its benchmark, rather than one from
 * Roblox: `roswaal://benchmark/<name>` in the place, `benchmark/<name>` as an
 * asset. Never a number, so never asked of Roblox: the loaders ask only for
 * Roblox's numeric ids, and the benchmark hands these to the viewer itself.
 */
export function benchmarkContent(name: string): string {
	return `roswaal://benchmark/${name}`;
}

export function benchmarkAsset(name: string): string {
	return `benchmark/${name}`;
}

/**
 * What an instance names as an asset, as text: its Content property's link
 * (source 1, a uri), as Studio has saved it since the Content type, else the
 * string it had before. A place saved by today's Studio has only the first
 * -- a MeshPart's MeshContent with no MeshId, a union's Content with no
 * AssetId -- and read by the string alone, every MeshPart of one drew as
 * its box and no union as its parts (18 Dec 2026).
 */
export function contentText(inst: RbxInstance, legacy: string, content: string): string {
	const held = inst.props.get(content)?.value as { source?: number; uri?: unknown } | undefined;
	if (held?.source === 1 && typeof held.uri === "string" && held.uri.trim()) return held.uri.trim();
	return (stringProp(inst, legacy) ?? "").trim();
}

/** An asset id from a ContentId: Roblox's, or one of the benchmark's own. */
function sceneAssetOf(raw: string): string | undefined {
	const own = /^roswaal:\/\/benchmark\/([A-Za-z0-9_.-]+)$/.exec(raw);
	return own ? benchmarkAsset(own[1]) : assetIdOf(raw);
}

import { tagsOf } from "../../../core/rbx/attributes.js";
import { type RbxInstance, stringProp } from "../../../core/rbx/dom.js";
import { usedStyle } from "../../../core/rbx/roswaalDrawn.js";
import {
	overriddenSettings,
	ROSWAAL_CLASSES,
	type RoswaalValue,
	roswaalObject,
	STYLE_HOSTS,
} from "../../../core/rbx/roswaalObjects.js";
import { type SceneAdornments, sceneAdornments } from "./adornments.js";
import { type SceneEffects, sceneEffects } from "./effects.js";
import { type SceneGizmos, sceneGizmos } from "./gizmos.js";
import { MATERIAL_SHADE, MATERIALS, materialIndex, reflectanceShown } from "./materials.js";
import { type SceneTerrain, sceneTerrain } from "./terrainScene.js";
import type { SceneUnion } from "./unions.js";

export const SCENE_KINDS = ["block", "wedge", "cornerWedge", "cylinder", "ball", "mesh"] as const;
export type SceneKind = (typeof SCENE_KINDS)[number];
/** Words an instance. */
export const SCENE_STRIDE = 15;
/** Where an instance's whole numbers start: its colour, its id and its look. */
const FIRST_WORD = 12;

/** From here up a row's id is no instance's: a handle's, terrain's, a copy's or a shape's not made yet. */
const NO_INSTANCE = 0xffff0000;
/**
 * Whether a row's id is an instance's place in the outline. A table with a
 * place for each id is made of these alone: one for the others is 17 GB.
 */
export const isInstanceId = (id: number): boolean => id < NO_INSTANCE;

/**
 * Whether the row at `o` of `data` is of no size: room kept for one that may
 * come (shapes being drawn, a tiling's copies), wherever it lies meanwhile.
 * Nothing that measures the place counts it.
 */
export function sizeless(data: ArrayLike<number>, o: number): boolean {
	for (let i = o; i < o + 9; i++) if (data[i] !== 0) return false;
	return true;
}

/**
 * Rows of numbers as the renderers read them: the transform as floats, and the
 * whole numbers as the bits they are. Those must not pass through a float on
 * the way, as JS numbers: an opaque colour with a lot of blue is a NaN as a
 * float, and Safari and Firefox read every NaN as the same one.
 */
export function instanceData(rows: readonly number[]): Float32Array {
	const data = new Float32Array(rows.length);
	fillRows(rows, data, new Uint32Array(data.buffer));
	return data;
}

/** `instanceData` into `data`, `words` the same bytes as whole numbers. */
export function fillRows(rows: readonly number[], data: Float32Array, words: Uint32Array): void {
	for (let i = 0; i < rows.length; i++) {
		if (i % SCENE_STRIDE < FIRST_WORD) data[i] = rows[i];
		else words[i] = rows[i];
	}
}

export interface PlaceScene {
	kinds: Record<SceneKind, { data: Float32Array; count: number }>;
	/** Parts seen through, drawn after `kinds` and blended. */
	translucent: Record<SceneKind, { data: Float32Array; count: number }>;
	/** Where most of the place is: the median of each axis, and a radius holding 95% of it. */
	centre: [number, number, number];
	radius: number;
	/** Fully transparent parts, left out. */
	transparent: number;
	/**
	 * Pivots, by row in the DataModel browser: a row-major 3x3 rotation, then the
	 * position. Each Model's is its PrimaryPart's pivot, else its WorldPivot; a
	 * model with neither is left out, and is square to the world. A part is here
	 * only when its pivot is not its drawn box's centre and axes: a PivotOffset,
	 * or a mesh modifier that moves or turns what is drawn. A model's selection
	 * box and handles are square to its pivot, as Studio's are and as
	 * `Model:GetBoundingBox` describes.
	 */
	pivots?: Record<number, number[]>;
	/** Parts with Locked on, by row: a drag in the viewer leaves them where they are, as Studio's does. */
	locked?: number[];
	/**
	 * Workspace's Camera, which Studio's view is: where it stands, and its
	 * field of view, FieldOfView and which angle FieldOfViewMode holds as the
	 * view is resized (0 Vertical, 1 Diagonal, 2 MaxAxis), with the latter two's.
	 */
	camera?: {
		id: number;
		position: number[];
		rotation: number[];
		fieldOfView: number;
		fieldOfViewMode?: number;
		diagonalFieldOfView?: number;
		maxAxisFieldOfView?: number;
		/**
		 * The Camera's `RoswaalStartOrbit`: the place opens on this camera's view
		 * rather than fitted to the window, turning about a point this many studs
		 * ahead. The examples have it, so each device draws the same picture.
		 */
		startOrbit?: number;
	};
	/**
	 * Decals and Textures, each a quad on its part's face, drawn once its image
	 * has been downloaded through Sign in with Roblox. See `faceImages`.
	 */
	images?: SceneImage[];
	/** The meshes MeshParts and FileMeshes draw, which a row's look names. */
	meshes?: SceneMesh[];
	/** The place's PointLights, SpotLights and SurfaceLights that are on: see `sceneLights`. */
	lights?: number[];
	/** The part each of `lights` is in, by row, in their order: Isolate shows a part's own. See `lightPart`. */
	lightParts?: number[];
	/** The place's unions, drawn as the parts they were made from: see `unions.ts`. */
	unions?: SceneUnion[];
	/** The unions in `unions` drawn so far, by row; the rest wait for their SolidModel asset. */
	unionsDrawn?: number[];
	/** The unions drawn without a cut that could not be made (from a mesh, or an IntersectOperation's), by row. */
	unionCuts?: number[];
	/** The unions in `unionsDrawn` drawn as their boxes, past what a tab can build: see UNION_BUDGET. */
	unionBoxes?: number[];
	/** The place's Beams and ParticleEmitters, animated by the viewer: see `effects.ts`. */
	effects?: SceneEffects;
	/** The place's Attachments, welds and constraints, for the viewer's gizmos: see `gizmos.ts`. */
	gizmos?: SceneGizmos;
	/** The Highlights in Workspace that are on: see `sceneHighlights`. */
	highlights?: SceneHighlight[];
	/** The place's SelectionBoxes, handle adornments and ForceFields that draw, as rows: see `adornments.ts`. */
	adornments?: SceneAdornments;
	/**
	 * Fully transparent parts a Highlight covers, otherwise left out: drawn
	 * only into the highlights' mask, with Roswaal's "Transparent parts show
	 * Highlight" on.
	 */
	ghosts?: Record<SceneKind, { data: Float32Array; count: number }>;
	/**
	 * The parts a SketchbookEffect leaves as the place draws them, by row,
	 * rising: see `sketchbookIgnored`. Left out where there are none.
	 */
	sketchIgnore?: number[];
	/**
	 * Each drawn part's own SketchbookStyle overrides, worked out through the
	 * Part and the Models round it (the nearest wins, setting by setting; the
	 * SketchbookIgnore tag counts as `Keep: "Keep"` at its own level): see
	 * `SketchStyles`. Left out where no part has any.
	 */
	sketchStyles?: SketchStyles;
	/** Workspace's Terrain, where it has one: see `terrainScene.ts`. Its grid is asked for apart. */
	terrain?: SceneTerrain;
}

/**
 * The per-part SketchbookStyle overrides of a scene: the contract between the
 * scene's builder (which walks each part's Part and Models) and the view
 * (which merges a set with the part's SketchbookMaterialProperties and the
 * effect's own settings into a drawn slot).
 *
 * `sets` holds each distinct chain once, as setting name to value, with only
 * the settings some level overrides: an Override switch on, or an enum not
 * `Inherit` (`{ LineExtent: 0.7, LineFade: "Ends", Keep: "Keep" }`). The
 * switches themselves are not in it. `rows` is flat pairs, `[row, set, row,
 * set, ...]`, rising by row, for every drawn row whose chain overrides
 * anything.
 */
export interface SketchStyles {
	sets: Record<string, RoswaalValue>[];
	rows: number[];
}

/** The tag that leaves an instance, and everything in it, out of a SketchbookEffect's page. */
export const SKETCHBOOK_IGNORE_TAG = "SketchbookIgnore";

/** Whether `inst` itself carries SKETCHBOOK_IGNORE_TAG. */
export function sketchbookIgnores(inst: RbxInstance): boolean {
	const tags = inst.props.get("Tags")?.value;
	return (
		tags instanceof Uint8Array && tags.length > 0 && tagsOf(tags).includes(SKETCHBOOK_IGNORE_TAG)
	);
}

/**
 * The parts under `workspace` tagged SKETCHBOOK_IGNORE_TAG, or inside
 * anything that is (a character's Model, a sign's Folder), by row and
 * rising; and how many instances carry the tag, so a place with none is
 * not walked again at every change.
 */
export function sketchbookIgnored(
	workspace: RbxInstance | undefined,
	idOf: (inst: RbxInstance) => number | undefined,
): { parts: number[]; tagged: number } {
	const parts: number[] = [];
	let tagged = 0;
	const visit = (inst: RbxInstance, within: boolean) => {
		const own = sketchbookIgnores(inst);
		if (own) tagged++;
		if ((own || within) && PARTS.has(inst.className)) {
			const id = idOf(inst);
			if (id !== undefined) parts.push(id);
		}
		for (const child of inst.children) visit(child, own || within);
	};
	if (workspace) visit(workspace, false);
	return { parts: parts.sort((a, b) => a - b), tagged };
}

/** The instances a style is the settings of: see STYLE_HOSTS. */
const STYLE_HOST_SET: ReadonlySet<string> = new Set(STYLE_HOSTS);

/** The order a set's settings are written in: the style's own, so two alike are written alike. */
const STYLE_ORDER: readonly string[] = ROSWAAL_CLASSES.SketchbookStyle.settings.map((s) => s.name);

/** Whether `inst` is a SketchbookStyle, used or not. */
export function isSketchbookStyle(inst: RbxInstance): boolean {
	return inst.className === "Folder" && roswaalObject(inst)?.known?.name === "SketchbookStyle";
}

/**
 * Each drawn part's SketchbookStyle overrides under `workspace`, as
 * `PlaceScene.sketchStyles` has them (see `SketchStyles`): worked out from
 * Workspace down, each instance's own over what holds round it, setting by
 * setting. A Part or a Model's level is the style it uses (`usedStyle`);
 * any instance tagged SketchbookIgnore adds `Keep: "Keep"` to its level,
 * over its own style's Keep. Undefined where no part has any. `held` is how
 * many styles and tagged instances there are, used or not, so a place with
 * none is not walked again at every change.
 */
export function sketchbookStyled(
	workspace: RbxInstance | undefined,
	idOf: (inst: RbxInstance) => number | undefined,
): { styles?: SketchStyles; held: number } {
	const found: { row: number; set: Record<string, RoswaalValue> }[] = [];
	let held = 0;
	const visit = (inst: RbxInstance, outer: Record<string, RoswaalValue> | undefined) => {
		if (isSketchbookStyle(inst)) held++;
		let level: Record<string, RoswaalValue> | undefined;
		if (STYLE_HOST_SET.has(inst.className)) {
			const style = usedStyle(inst);
			const own = style?.known ? overriddenSettings(style.known, style.values) : {};
			if (Object.keys(own).length > 0) level = own;
		}
		if (sketchbookIgnores(inst)) {
			held++;
			level = { ...level, Keep: "Keep" };
		}
		const set = level ? { ...outer, ...level } : outer;
		if (set && STYLED_ROWS.has(inst.className)) {
			const row = idOf(inst);
			if (row !== undefined) found.push({ row, set });
		}
		for (const child of inst.children) visit(child, set);
	};
	if (workspace) visit(workspace, undefined);
	if (found.length === 0) return { held };
	found.sort((a, b) => a.row - b.row);
	const sets: Record<string, RoswaalValue>[] = [];
	const setOf = new Map<string, number>();
	const rows: number[] = [];
	for (const { row, set } of found) {
		const ordered: Record<string, RoswaalValue> = {};
		for (const name of STYLE_ORDER) if (Object.hasOwn(set, name)) ordered[name] = set[name];
		const key = JSON.stringify(ordered);
		let at = setOf.get(key);
		if (at === undefined) {
			at = sets.length;
			setOf.set(key, at);
			sets.push(ordered);
		}
		rows.push(row, at);
	}
	return { styles: { sets, rows }, held };
}

/**
 * A Highlight as Studio draws it, measured 22 Nov 2026: FillColor blended over
 * the finished picture at 1 - FillTransparency, and a 2 pixel OutlineColor
 * line just outside what it covers; over everything in front with DepthMode
 * AlwaysOnTop, where it is seen with Occluded. A part with any Transparency
 * is left out.
 */
export interface SceneHighlight {
	/** Its parts by row: the Adornee, else the Highlight's parent, and every part in it. */
	parts: number[];
	/** Those with a Transparency above 0, which Studio leaves out. */
	seeThrough: number[];
	/** Colour3s, 0 to 1. */
	fill: number[];
	fillTransparency: number;
	outline: number[];
	outlineTransparency: number;
	/** DepthMode AlwaysOnTop: drawn over what is in front of it. */
	onTop: boolean;
}

/** The most Highlights Roblox draws at once. */
export const HIGHLIGHT_LIMIT = 31;

/** Each Highlight in `workspace` that is on, the first HIGHLIGHT_LIMIT, with the parts it covers. */
export function workspaceHighlights(
	workspace: RbxInstance | undefined,
): { highlight: RbxInstance; parts: RbxInstance[] }[] {
	const out: { highlight: RbxInstance; parts: RbxInstance[] }[] = [];
	if (!workspace) return out;
	const inWorkspace = (inst: RbxInstance | null | undefined): boolean => {
		for (let at = inst; at; at = at.parent) if (at === workspace) return true;
		return false;
	};
	const visit = (inst: RbxInstance) => {
		if (out.length >= HIGHLIGHT_LIMIT) return;
		if (inst.className === "Highlight" && inst.props.get("Enabled")?.value !== false) {
			const adornee =
				(inst.props.get("Adornee")?.value as RbxInstance | null | undefined) ?? inst.parent;
			if (adornee && inWorkspace(adornee)) {
				const parts: RbxInstance[] = [];
				const take = (at: RbxInstance) => {
					if (PARTS.has(at.className)) parts.push(at);
					for (const child of at.children) take(child);
				};
				take(adornee);
				if (parts.length > 0) out.push({ highlight: inst, parts });
			}
		}
		for (const child of inst.children) visit(child);
	};
	visit(workspace);
	return out;
}

/** The fully transparent parts the highlights `found` cover: kept, for the highlights' mask alone. */
export function highlightGhosts(found: readonly { parts: RbxInstance[] }[]): Set<RbxInstance> {
	const ghosts = new Set<RbxInstance>();
	for (const { parts } of found)
		for (const part of parts) {
			const t = part.props.get("Transparency")?.value;
			if (typeof t === "number" && t >= 0.999) ghosts.add(part);
		}
	return ghosts;
}

/** The highlights as the renderers read them: see SceneHighlight. */
export function sceneHighlights(
	found: readonly { highlight: RbxInstance; parts: RbxInstance[] }[],
	idOf: (inst: RbxInstance) => number | undefined,
): SceneHighlight[] {
	const colour = (inst: RbxInstance, name: string, fallback: number[]) => {
		const v = inst.props.get(name)?.value;
		return Array.isArray(v) && v.length >= 3 ? (v as number[]).slice(0, 3) : fallback;
	};
	return found.map(({ highlight: h, parts }) => {
		const opaque: number[] = [];
		const seeThrough: number[] = [];
		for (const part of parts) {
			const id = idOf(part);
			if (id === undefined) continue;
			const t = part.props.get("Transparency")?.value;
			(typeof t === "number" && t > 0 ? seeThrough : opaque).push(id);
		}
		return {
			parts: opaque,
			seeThrough,
			fill: colour(h, "FillColor", [1, 0, 0]),
			fillTransparency: numberProp(h, "FillTransparency", 0.5),
			outline: colour(h, "OutlineColor", [1, 1, 1]),
			outlineTransparency: numberProp(h, "OutlineTransparency", 0),
			// HighlightDepthMode: AlwaysOnTop 0, Occluded 1.
			onTop: h.props.get("DepthMode")?.value !== 1,
		};
	});
}

/**
 * Set in a row's look for a part with CastShadow off: the shadow and sky maps
 * leave it out. Above the mesh slot's 15 bits; readers of the slot mask it off.
 */
export const NO_SHADOW = 0x80000000;

/** Floats a light: see `sceneLights`. */
export const LIGHT_STRIDE = 20;
/** A light's kind, in its second vec4's w. */
export const LIGHT_POINT = 0;
export const LIGHT_SPOT = 1;
export const LIGHT_SURFACE = 2;

/**
 * How far a SurfaceLight's light reaches round onto faces turned from it, by
 * the size of its face: Studio's screen captures of boards on edge under
 * faces 0.4 to 24 studs across (7 Dec 2026) show a board at right angles to
 * the face lit as this times the face's half-size (the square root of its
 * half-sides' product) over the board's distance from it, up to the whole of
 * the light, and a board turned from a small face as by the cosine alone. The
 * cosine plus that share, then: a wall beside a ceiling panel is lit as the
 * floor under it, as Studio's is, where the cosine alone left it dark.
 */
export const SURFACE_SPREAD = 0.94;

/**
 * The lights in `workspace` that are on, each as five vec4s: where it is (a
 * SurfaceLight's face's middle) and its Range; its colour, linear, times its
 * Brightness, and its kind; the way it faces and half its Angle in radians; and
 * for a SurfaceLight its face's two half-sides, as vectors, the first's w its
 * spread (SURFACE_SPREAD times its half-size). A light lights from its part,
 * or from an Attachment's place in its part. `each` hears of each light's
 * instance, in the order listed.
 */
export function sceneLights(
	workspace: RbxInstance | undefined,
	each?: (light: RbxInstance) => void,
): number[] {
	const out: number[] = [];
	const visit = (inst: RbxInstance) => {
		for (const child of inst.children) visit(child);
		const light = lightOf(inst);
		if (!light) return;
		for (const value of light) out.push(value);
		each?.(inst);
	};
	if (workspace) visit(workspace);
	return out;
}

/** The part a light that `lightOf` has is in, round the Attachment it may be in. */
export const lightPart = (light: RbxInstance): RbxInstance | null =>
	light.parent?.className === "Attachment" ? light.parent.parent : light.parent;

/**
 * One light's five vec4s, as `sceneLights` lists them; none for a light that
 * is off, and for anything else. It reads the part it is in, and where it is
 * in an Attachment, the Attachment and the part that is in.
 */
export function lightOf(inst: RbxInstance): number[] | undefined {
	const kind =
		inst.className === "PointLight"
			? LIGHT_POINT
			: inst.className === "SpotLight"
				? LIGHT_SPOT
				: inst.className === "SurfaceLight"
					? LIGHT_SURFACE
					: -1;
	if (kind < 0 || inst.props.get("Enabled")?.value === false) return undefined;
	const holder = inst.parent;
	if (!holder) return undefined;
	const brightness = numberProp(inst, "Brightness", 1);
	const range = Math.min(numberProp(inst, "Range", 8), 60);
	if (brightness <= 0 || range <= 0) return undefined;
	// The part it is in, and an Attachment's offset in that part.
	let part = holder;
	let offset = [0, 0, 0];
	if (holder.className === "Attachment" && holder.parent) {
		part = holder.parent;
		const at = holder.props.get("CFrame")?.value as { position: number[] } | undefined;
		offset = at?.position ?? [0, 0, 0];
	}
	const cf = part.props.get("CFrame")?.value as
		| { position: number[]; rotation: number[] }
		| undefined;
	if (!cf) return undefined;
	const r = cf.rotation;
	const axis = (a: number) => [r[a], r[3 + a], r[6 + a]];
	const size = vec3(part, "size") ?? vec3(part, "Size") ?? [4, 1, 2];
	const centre = [0, 1, 2].map(
		(i) =>
			cf.position[i] + r[i * 3] * offset[0] + r[i * 3 + 1] * offset[1] + r[i * 3 + 2] * offset[2],
	);
	// Brightness to the 1.25, as Studio's captures of 0.25, 1 and 2 show.
	const colour = (vec3(inst, "Color") ?? [1, 1, 1]).map((c) => c ** 2.2 * brightness ** 1.25);
	const half = (Math.min(Math.max(numberProp(inst, "Angle", 90), 0), 180) * Math.PI) / 360;
	let at = centre;
	let dir = [0, -1, 0];
	let u = [0, 0, 0];
	let v = [0, 0, 0];
	let spread = 0;
	if (kind !== LIGHT_POINT) {
		const face = FACES[numberProp(inst, "Face", 5)] ?? FACES[5];
		const n = axis(face.n[0]).map((x) => x * face.n[1]);
		dir = n;
		if (kind === LIGHT_SURFACE) {
			at = centre.map((x, i) => x + n[i] * (size[face.n[0]] / 2));
			u = axis(face.right[0]).map((x) => (x * size[face.right[0]]) / 2);
			v = axis(face.up[0]).map((x) => (x * size[face.up[0]]) / 2);
			spread = SURFACE_SPREAD * Math.sqrt((size[face.right[0]] / 2) * (size[face.up[0]] / 2));
		}
	}
	return [...at, range, ...colour, kind, ...dir, half, ...u, spread, ...v, 0];
}

/**
 * A mesh as rows draw it. A MeshPart's fills its part's box, whatever size
 * the mesh was made at. A SpecialMesh's is the size it was made at times its
 * Scale, whatever the part's size: `scale` is that Scale over the part's size,
 * as the row is already the part's size.
 */
export interface SceneMesh {
	/** The mesh's asset id; empty for one made here (`made`). */
	asset: string;
	scale?: number[];
	/** A MeshPart's DoubleSided: its faces drawn from behind too, as their own back faces. */
	doubleSided?: boolean;
	/**
	 * A mesh made here rather than downloaded, as a union's parts drawn as one
	 * surface are (see `seams.ts`): position and normal a vertex, in the unit
	 * space a row is scaled from, then its triangles.
	 */
	made?: { vertices: number[]; indices: number[] };
}

/**
 * A Decal or a Texture on one face of a part: the quad in world space, a
 * hair off the face, and where on the image each corner is. A Decal stretches
 * its image over the face; a Texture tiles it, StudsPerTile and OffsetStuds
 * from the face's top left.
 */
export interface SceneImage {
	/** The image's asset id, as the file names it. */
	asset: string;
	/** The part's row, which is its DataModel browser index. */
	part: number;
	/** Top left, top right, bottom right, bottom left: x, y, z each. */
	corners: number[];
	/** u, v for each corner in the same order. */
	uv: number[];
	/** Which way the face looks. */
	normal: number[];
	/** Color3, 0 to 1. */
	tint: number[];
	/** 1 - Transparency. */
	alpha: number;
	/**
	 * When it is drawn: with the solid parts, or after the see-through parts,
	 * as its part is one. Either way before Neon's glow is added, which an
	 * image over Neon dims as it covers it.
	 */
	layer?: "solid" | "seeThrough";
	/** ZIndex, where not 1: on one face, a higher one is drawn over a lower one, as Studio does. */
	zIndex?: number;
}

/** The classes drawn as parts. */
export const PARTS: ReadonlySet<string> = new Set([
	"Part",
	"WedgePart",
	"CornerWedgePart",
	"TrussPart",
	"SpawnLocation",
	"Seat",
	"VehicleSeat",
	"MeshPart",
]);

/** What draws rows of its own id, to be styled: the parts, and a union's parts, drawn by its id. */
const STYLED_ROWS: ReadonlySet<string> = new Set([...PARTS, "UnionOperation"]);

type Frame = { position: number[]; rotation: number[] };

/** `a` then `b`, each a row-major 3x3. */
function rotate(a: number[], b: number[]): number[] {
	return Array.from({ length: 9 }, (_, n) => {
		const i = Math.floor(n / 3);
		const j = n % 3;
		return a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
	});
}

/** `frame` then `by`: CFrame multiplication. */
function compose(frame: Frame, by: Frame): Frame {
	const r = frame.rotation;
	const o = by.position;
	return {
		rotation: rotate(r, by.rotation),
		position: [0, 1, 2].map(
			(a) => frame.position[a] + r[a * 3] * o[0] + r[a * 3 + 1] * o[1] + r[a * 3 + 2] * o[2],
		),
	};
}

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** Whether an offset moves or turns anything. */
function moves(offset: Frame): boolean {
	return offset.position.some((v) => v !== 0) || offset.rotation.some((v, i) => v !== IDENTITY[i]);
}

/** A part's pivot: its CFrame turned and moved by its PivotOffset. */
export function partPivot(part: RbxInstance): Frame | undefined {
	const cf = part.props.get("CFrame")?.value as Frame | undefined;
	if (!cf) return undefined;
	const offset = part.props.get("PivotOffset")?.value as Frame | undefined;
	return offset && moves(offset) ? compose(cf, offset) : cf;
}

/** A Model's pivot: its PrimaryPart's, else its WorldPivot, else nothing. */
export function modelPivot(model: RbxInstance): Frame | undefined {
	const primary = model.props.get("PrimaryPart")?.value as RbxInstance | null | undefined;
	const pivot = primary && partPivot(primary);
	if (pivot) return pivot;
	const world = model.props.get("WorldPivotData")?.value as Frame | null | undefined;
	return world ?? undefined;
}

const flat = (f: Frame) => [...f.rotation, ...f.position];

function vec3(inst: RbxInstance, name: string): number[] | undefined {
	const v = inst.props.get(name)?.value;
	return Array.isArray(v) ? (v as number[]) : undefined;
}

/**
 * Part and the classes made from it, which all have its Shape: a
 * SpawnLocation or a Seat set to Ball is drawn as one (the author, 15 Dec 2026).
 */
const SHAPED: ReadonlySet<string> = new Set([
	"Part",
	"FlagStand",
	"Platform",
	"Seat",
	"SkateboardPlatform",
	"SpawnLocation",
]);

/** The shape a part is drawn as, from its class, its Shape, and a mesh modifier inside it. */
function kindOf(inst: RbxInstance, modifier: RbxInstance | undefined): SceneKind {
	if (modifier) {
		if (modifier.className === "BlockMesh") return "block";
		if (modifier.className === "CylinderMesh") return "cylinder";
		// SpecialMesh.MeshType: Head 0, Wedge 2, Sphere 3, Cylinder 4, FileMesh 5, CornerWedge 11.
		const type = modifier.props.get("MeshType")?.value;
		return type === 2
			? "wedge"
			: type === 3 || type === 0
				? "ball"
				: type === 4
					? "cylinder"
					: type === 5
						? "mesh"
						: type === 11
							? "cornerWedge"
							: "block";
	}
	if (inst.className === "WedgePart") return "wedge";
	if (inst.className === "CornerWedgePart") return "cornerWedge";
	if (inst.className === "MeshPart") return "mesh";
	if (SHAPED.has(inst.className)) {
		// PartType: Ball 0, Block 1, Cylinder 2, Wedge 3, CornerWedge 4.
		const shape = inst.props.get("shape")?.value ?? inst.props.get("Shape")?.value;
		return shape === 0
			? "ball"
			: shape === 2
				? "cylinder"
				: shape === 3
					? "wedge"
					: shape === 4
						? "cornerWedge"
						: "block";
	}
	return "block";
}

/**
 * The parts under `workspace`, drawn (none when the place has no Workspace). `idOf` is the browser's index for an
 * instance, which the renderer hands back for whatever is clicked.
 */
export function buildPlaceScene(
	workspace: RbxInstance | undefined,
	idOf: (inst: RbxInstance) => number | undefined,
): PlaceScene {
	const empty = (): Record<SceneKind, number[]> => ({
		block: [],
		wedge: [],
		cornerWedge: [],
		cylinder: [],
		ball: [],
		mesh: [],
	});
	const lists = empty();
	const seeThrough = empty();
	const positions: number[] = [];
	const pivots: Record<number, number[]> = {};
	const images: SceneImage[] = [];
	const meshes: SceneMesh[] = [];
	const meshSlots = new Map<string, number>();
	const locked: number[] = [];
	let transparent = 0;
	// Fully transparent parts a Highlight covers: kept, for the highlights' mask alone.
	const highlighted = workspaceHighlights(workspace);
	const ghostParts = highlightGhosts(highlighted);
	const ghostLists = empty();

	const visit = (inst: RbxInstance) => {
		for (const child of inst.children) visit(child);
		const pivot = pivotOf(inst);
		if (pivot) {
			const id = idOf(inst);
			if (id !== undefined) pivots[id] = pivot;
		}
		if (!PARTS.has(inst.className)) return;
		const id = idOf(inst);
		const own = partOwn(inst, id, ghostParts.has(inst));
		if (own.locked && id !== undefined) locked.push(id);
		if (own.transparent) transparent++;
		for (const image of own.images) images.push(image);
		const row = own.row;
		if (!row) return;
		// The mesh this row draws, once it is here: its place in `meshes`, plus one.
		let mesh = 0;
		if (row.mesh) {
			let slot = meshSlots.get(row.mesh.key);
			if (slot === undefined) {
				slot = meshes.length;
				meshSlots.set(row.mesh.key, slot);
				meshes.push(row.mesh.mesh);
			}
			mesh = slot + 1;
		}
		const to = (row.set === "ghost" ? ghostLists : row.set === "seeThrough" ? seeThrough : lists)[
			row.kind
		];
		for (let w = 0; w < SCENE_STRIDE - 1; w++) to.push(row.words[w]);
		to.push(row.words[SCENE_STRIDE - 1] + mesh * MESH_SLOT);
		if (row.set === "ghost") return;
		positions.push(row.words[9], row.words[10], row.words[11]);
		if (own.pivot && id !== undefined) pivots[id] = own.pivot;
	};
	if (workspace) visit(workspace);

	const { centre, radius } = sceneBounds(positions);

	const pack = (from: Record<SceneKind, number[]>) => {
		const out = {} as PlaceScene["kinds"];
		for (const k of SCENE_KINDS)
			out[k] = { data: instanceData(from[k]), count: from[k].length / SCENE_STRIDE };
		return out;
	};
	const scene: PlaceScene = {
		kinds: pack(lists),
		translucent: pack(seeThrough),
		centre,
		radius,
		transparent,
		pivots,
		...(images.length > 0 ? { images } : {}),
		...(meshes.length > 0 ? { meshes } : {}),
		...(locked.length > 0 ? { locked } : {}),
	};
	const lightParts: number[] = [];
	const lights = sceneLights(workspace, (light) => {
		const part = lightPart(light);
		lightParts.push((part && idOf(part)) ?? -1);
	});
	if (lights.length > 0) Object.assign(scene, { lights, lightParts });
	if (highlighted.length > 0) {
		scene.highlights = sceneHighlights(highlighted, idOf);
		if (ghostParts.size > 0) scene.ghosts = pack(ghostLists);
	}
	const effects = sceneEffects(workspace, idOf);
	if (effects.beams.length > 0 || effects.emitters.length > 0) scene.effects = effects;
	const gizmos = sceneGizmos(workspace, idOf);
	if (gizmos.attachments.length > 0 || gizmos.joints.length > 0) scene.gizmos = gizmos;
	const adornments = sceneAdornments(workspace);
	if (adornments) scene.adornments = adornments;
	const camera = sceneCamera(workspace, idOf);
	if (camera) scene.camera = camera;
	const ignored = sketchbookIgnored(workspace, idOf).parts;
	if (ignored.length > 0) scene.sketchIgnore = ignored;
	const styled = sketchbookStyled(workspace, idOf).styles;
	if (styled) scene.sketchStyles = styled;
	const terrain = sceneTerrain(workspace);
	if (terrain) scene.terrain = terrain;
	return scene;
}

/** Workspace's Camera as a scene has it, or none: the first Camera directly in `workspace`. */
export function sceneCamera(
	workspace: RbxInstance | undefined,
	idOf: (inst: RbxInstance) => number | undefined,
): PlaceScene["camera"] {
	const studio = workspace?.children.find((c) => c.className === "Camera");
	const cf = studio?.props.get("CFrame")?.value as
		| { position: number[]; rotation: number[] }
		| undefined;
	const camId = studio && idOf(studio);
	if (!cf || camId === undefined) return undefined;
	const fov = studio?.props.get("FieldOfView")?.value;
	const num = (name: string) => {
		const v = studio?.props.get(name)?.value;
		return typeof v === "number" ? v : undefined;
	};
	const attributes = studio?.props.get("AttributesSerialize")?.value;
	const orbit =
		attributes instanceof Uint8Array
			? Number(readAttributes(attributes).find((one) => one.name === START_ORBIT)?.value)
			: 0;
	const mode = num("FieldOfViewMode");
	const diagonal = num("DiagonalFieldOfView");
	const maxAxis = num("MaxAxisFieldOfView");
	return {
		id: camId,
		position: [...cf.position],
		rotation: [...cf.rotation],
		fieldOfView: typeof fov === "number" ? fov : 70,
		...(mode !== undefined ? { fieldOfViewMode: mode } : {}),
		...(diagonal !== undefined ? { diagonalFieldOfView: diagonal } : {}),
		...(maxAxis !== undefined ? { maxAxisFieldOfView: maxAxis } : {}),
		...(orbit > 0 ? { startOrbit: orbit } : {}),
	};
}

/**
 * Where most of a place is, from its drawn parts' middles, x, y and z each:
 * the median of each axis, and a radius holding 95% of parts, so a skybox
 * shell or a part left far out does not set the camera.
 */
export function sceneBounds(positions: ArrayLike<number>): {
	centre: [number, number, number];
	radius: number;
} {
	const n = positions.length / 3;
	const axis = (a: number) => {
		const v = Array.from({ length: n }, (_, i) => positions[i * 3 + a]).sort((p, q) => p - q);
		return v[Math.floor(n / 2)] ?? 0;
	};
	const centre: [number, number, number] = [axis(0), axis(1), axis(2)];
	const dist = Array.from({ length: n }, (_, i) =>
		Math.hypot(
			positions[i * 3] - centre[0],
			positions[i * 3 + 1] - centre[1],
			positions[i * 3 + 2] - centre[2],
		),
	).sort((p, q) => p - q);
	return { centre, radius: Math.max(50, dist[Math.floor(n * 0.95)] ?? 100) };
}

/** A Model's pivot as `pivots` holds it: for anything with a WorldPivot or a PrimaryPart, which it reads. */
export function pivotOf(inst: RbxInstance): number[] | undefined {
	if (!inst.props.has("WorldPivotData") && !inst.props.has("PrimaryPart")) return undefined;
	const pivot = modelPivot(inst);
	return pivot && flat(pivot);
}

/** One mesh slot in a row's look: a row's mesh is its slot plus one, times this. */
export const MESH_SLOT = 65536;

/** A part's row, before its mesh has a slot in `meshes`. */
export interface PartRow {
	/** Drawn with the solid parts, with the see-through ones, or only into the highlights' mask. */
	set: "solid" | "seeThrough" | "ghost";
	kind: SceneKind;
	/** Its fifteen words as numbers, for `instanceData`; the look without a mesh. */
	words: number[];
	/** The mesh it draws, and what tells that mesh from every other. */
	mesh?: { key: string; mesh: SceneMesh };
}

/**
 * What one part adds to a scene. It reads its own properties and, of what is
 * directly inside it, the first mesh modifier and each Decal and Texture;
 * nothing else in the place.
 */
export interface PartOwn {
	/** Locked on. */
	locked: boolean;
	/** Fully transparent, and so one of `transparent`. */
	transparent: boolean;
	/** Its Decals and Textures, each with its layer. */
	images: SceneImage[];
	/** Its row; none for a part not drawn. */
	row?: PartRow;
	/** Its pivot, where that is not its drawn box's centre and axes. */
	pivot?: number[];
}

/**
 * What the part `inst` adds to a scene, `id` its row in the DataModel browser.
 * `ghost`: a fully transparent part a Highlight covers, kept for its mask.
 */
export function partOwn(inst: RbxInstance, id: number | undefined, ghost: boolean): PartOwn {
	const own: PartOwn = {
		locked: inst.props.get("Locked")?.value === true,
		transparent: false,
		images: [],
	};
	const transparency = inst.props.get("Transparency")?.value;
	if (typeof transparency === "number" && transparency >= 0.999) {
		own.transparent = true;
		// The part is not drawn, but its Decals and Textures still are, as
		// in Studio: places hang an image in front of a light on one. With
		// the solid parts' images, so see-through parts in front blend over them.
		const cf = inst.props.get("CFrame")?.value as
			| { position: number[]; rotation: number[] }
			| undefined;
		const size = vec3(inst, "size") ?? vec3(inst, "Size");
		const modified = inst.children.some(
			(c) =>
				c.className === "SpecialMesh" ||
				c.className === "BlockMesh" ||
				c.className === "CylinderMesh",
		);
		const kind = kindOf(inst, undefined);
		if (id !== undefined && cf && size && !modified && (kind === "block" || kind === "mesh"))
			for (const image of faceImages(inst, id, cf.rotation, cf.position, size))
				own.images.push({ ...image, layer: "solid" });
		// Drawn only into the highlights' mask, when Roswaal's switch asks for it.
		if (!ghost) return own;
	}
	const cf = inst.props.get("CFrame")?.value as
		| { position: number[]; rotation: number[] }
		| undefined;
	let size = vec3(inst, "size") ?? vec3(inst, "Size");
	if (id === undefined || !cf || !size) return own;
	const rgb = vec3(inst, "Color3uint8") ?? [163, 162, 165];

	const modifier = inst.children.find(
		(c) =>
			c.className === "SpecialMesh" ||
			c.className === "BlockMesh" ||
			c.className === "CylinderMesh",
	);
	const kind = kindOf(inst, modifier);
	const offset = (modifier && vec3(modifier, "Offset")) ?? [0, 0, 0];
	if (modifier && kind !== "mesh") {
		const scale = vec3(modifier, "Scale") ?? [1, 1, 1];
		size = [size[0] * scale[0], size[1] * scale[1], size[2] * scale[2]];
	}
	if (kind === "ball") {
		const d = Math.min(size[0], size[1], size[2]);
		size = [d, d, d];
	}
	// A cylinder part runs the length of X and is round across, as wide as
	// the narrower of Y and Z: Studio never draws it oval. A CylinderMesh
	// stands along Y and is round across X and Z the same way, as wide as
	// the narrower (Studio, 25 Nov 2026: a 4 by 8 by 12 part's is 4 across).
	if (kind === "cylinder" && !modifier) {
		const d = Math.min(size[1], size[2]);
		size = [size[0], d, d];
	}
	if (modifier?.className === "CylinderMesh") {
		const d = Math.min(size[0], size[2]);
		size = [d, size[1], d];
	}

	const r = cf.rotation;
	let x = [r[0], r[3], r[6]];
	let y = [r[1], r[4], r[7]];
	const z = [r[2], r[5], r[8]];
	let sx = size[0];
	let sy = size[1];
	// A CylinderMesh stands upright: its axis is the part's Y, which is the
	// unit cylinder's X turned a quarter about Z.
	if (modifier?.className === "CylinderMesh") {
		const tx = x;
		x = y;
		y = [-tx[0], -tx[1], -tx[2]];
		[sx, sy] = [sy, sx];
	}
	const p = [0, 1, 2].map(
		(a) =>
			cf.position[a] + r[a * 3] * offset[0] + r[a * 3 + 1] * offset[1] + r[a * 3 + 2] * offset[2],
	);
	const see = typeof transparency === "number" ? Math.max(0, Math.min(1, transparency)) : 0;
	const alpha = Math.round((1 - see) * 255);
	const colour = (rgb[0] & 255) | ((rgb[1] & 255) << 8) | ((rgb[2] & 255) << 16) | (alpha << 24);
	const material = materialIndex(inst.props.get("Material")?.value);
	// CastShadow off: it neither shades nor hides the sky from what is near it.
	const casts = inst.props.get("CastShadow")?.value !== false;
	const reflectance = inst.props.get("Reflectance")?.value;
	// As much of it as the material shows: see reflectanceShown.
	const shine = Math.round(
		reflectanceShown(
			material,
			Math.max(0, Math.min(1, typeof reflectance === "number" ? reflectance : 0)),
		) * 255,
	);
	const through = alpha < 255 || MATERIALS[material].shade === MATERIAL_SHADE.forceField;
	let mesh: PartRow["mesh"];
	if (kind === "mesh") {
		const asset = sceneAssetOf(contentText(modifier ?? inst, "MeshId", "MeshContent"));
		const scale = modifier && (vec3(modifier, "Scale") ?? [1, 1, 1]).map((v, a) => v / size[a]);
		// A MeshPart's own; a SpecialMesh has no DoubleSided.
		const doubleSided =
			!modifier && inst.className === "MeshPart" && inst.props.get("DoubleSided")?.value === true;
		if (asset && (!scale || scale.every(Number.isFinite))) {
			const key = `${scale ? `${asset}|${scale.map((v) => v.toFixed(6)).join(",")}` : asset}${doubleSided ? "|both" : ""}`;
			mesh = {
				key,
				mesh: {
					asset,
					...(scale ? { scale } : {}),
					...(doubleSided ? { doubleSided: true } : {}),
				},
			};
		}
	}
	// Decals and Textures: on a block or a mesh, which are drawn as their box.
	if ((kind === "block" || kind === "mesh") && !modifier && !ghost) {
		const layer: SceneImage["layer"] = through ? "seeThrough" : "solid";
		for (const image of faceImages(inst, id, r, cf.position, size))
			own.images.push({ ...image, layer });
	}
	own.row = {
		set: ghost ? "ghost" : through ? "seeThrough" : "solid",
		kind,
		words: [
			x[0] * sx,
			x[1] * sx,
			x[2] * sx,
			y[0] * sy,
			y[1] * sy,
			y[2] * sy,
			z[0] * size[2],
			z[1] * size[2],
			z[2] * size[2],
			p[0],
			p[1],
			p[2],
			colour,
			id,
			(material | (shine << 8)) + (casts ? 0 : NO_SHADOW),
		],
		...(mesh ? { mesh } : {}),
	};
	if (ghost) return own;
	// The pivot, where it is not the drawn box's centre and axes.
	const pivotOffset = inst.props.get("PivotOffset")?.value as Frame | undefined;
	if (modifier || (pivotOffset && moves(pivotOffset))) {
		const pivot = partPivot(inst);
		if (pivot) own.pivot = flat(pivot);
	}
	return own;
}

/**
 * Each face as Roblox names it (Enum.NormalId), as the part's axes: which way
 * it looks, and which ways are up and right on the image to someone facing it.
 * An axis is its index and sign. Right is up × normal. The side faces' up is
 * the part's Y, and both Top's and Bottom's is the part's +Z, towards Back.
 * Measured in Studio, 13 Nov 2026, on a cube with a Decal on each face.
 */
const FACES: Record<
	number,
	{ n: [number, number]; up: [number, number]; right: [number, number] }
> = {
	0: { n: [0, 1], up: [1, 1], right: [2, -1] }, // Right
	1: { n: [1, 1], up: [2, 1], right: [0, -1] }, // Top
	2: { n: [2, 1], up: [1, 1], right: [0, 1] }, // Back
	3: { n: [0, -1], up: [1, 1], right: [2, 1] }, // Left
	4: { n: [1, -1], up: [2, 1], right: [0, 1] }, // Bottom
	5: { n: [2, -1], up: [1, 1], right: [0, -1] }, // Front
};

/**
 * How far off its face an image's corners are placed, in studs, so the face
 * does not show through. WebGPU's view draws an image back on its face, with a
 * depth bias instead (see IMAGE_DEPTH_BIAS in webgpu.ts); its reflections and
 * WebGL2 draw it here.
 */
export const IMAGE_LIFT = 0.02;

/** An image's asset id: from a ContentId string, or a Content value's uri. */
function imageAsset(inst: RbxInstance): string | undefined {
	const content = inst.props.get("TextureContent")?.value as { uri?: string } | undefined;
	const raw = content?.uri ?? stringProp(inst, "Texture") ?? "";
	return sceneAssetOf(raw.trim());
}

function numberProp(inst: RbxInstance, name: string, fallback: number): number {
	const v = inst.props.get(name)?.value;
	return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

/**
 * The Decals and Textures directly under a part, as quads. `rotation` is the
 * part's, row-major; `size` its size in studs.
 */
export function faceImages(
	part: RbxInstance,
	id: number,
	rotation: number[],
	position: number[],
	size: number[],
): SceneImage[] {
	const out: SceneImage[] = [];
	const axis = (a: number, sign: number) =>
		[rotation[a], rotation[3 + a], rotation[6 + a]].map((v) => v * sign + 0);
	for (const child of part.children) {
		if (child.className !== "Decal" && child.className !== "Texture") continue;
		const asset = imageAsset(child);
		if (!asset) continue;
		const transparency = numberProp(child, "Transparency", 0);
		if (transparency >= 0.999) continue;
		const face = FACES[numberProp(child, "Face", 5)] ?? FACES[5];
		const n = axis(face.n[0], face.n[1]);
		const up = axis(face.up[0], face.up[1]);
		const right = axis(face.right[0], face.right[1]);
		const out_ = size[face.n[0]] / 2 + IMAGE_LIFT;
		const hu = size[face.up[0]] / 2;
		const hr = size[face.right[0]] / 2;
		const centre = [0, 1, 2].map((k) => position[k] + n[k] * out_);
		const corner = (r: number, u: number) =>
			[0, 1, 2].map((k) => centre[k] + right[k] * hr * r + up[k] * hu * u);
		let uv = [0, 0, 1, 0, 1, 1, 0, 1];
		if (child.className === "Texture") {
			const su = Math.max(numberProp(child, "StudsPerTileU", 2), 0.01);
			const sv = Math.max(numberProp(child, "StudsPerTileV", 2), 0.01);
			const ou = numberProp(child, "OffsetStudsU", 0);
			const ov = numberProp(child, "OffsetStudsV", 0);
			const u0 = ou / su;
			const u1 = (hr * 2 + ou) / su;
			const v0 = ov / sv;
			const v1 = (hu * 2 + ov) / sv;
			uv = [u0, v0, u1, v0, u1, v1, u0, v1];
		}
		const colour = child.props.get("Color3")?.value;
		const tint = Array.isArray(colour) && colour.length === 3 ? (colour as number[]) : [1, 1, 1];
		const zIndex = numberProp(child, "ZIndex", 1);
		out.push({
			...(zIndex !== 1 ? { zIndex } : {}),
			asset,
			part: id,
			corners: [...corner(-1, 1), ...corner(1, 1), ...corner(1, -1), ...corner(-1, -1)],
			uv,
			normal: n,
			tint,
			alpha: 1 - Math.max(0, Math.min(1, transparency)),
		});
	}
	return out;
}
