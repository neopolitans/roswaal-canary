/**
 * Instances alone, as the model file they would make: the scene, the light
 * and the measure of what Isolate shows, for a place's own instances or for a
 * model file read by itself.
 *
 * What is shown is what `writeModel` (`src/core/rbx/model.ts`) writes: what is
 * picked and everything inside each, one inside another that is picked too
 * counted once, and a reference to anything outside it nil. Two ways there:
 *
 * - `modelScene`, from the instances: a stand-in for Workspace holding copies
 *   of them, each reference that leaves them nil, given to `buildPlaceScene`.
 *   A model file's scene is this one, and so is what is in another service
 *   than Workspace, which the place's scene does not hold.
 * - `onlyRows`, from the place's scene the view has: its rows of those
 *   instances and no others. The same rows, at once, whatever step the view is
 *   showing. What a scene does not name an instance for (what it adorns) it
 *   cannot tell apart, and takes from a `modelScene`.
 */

import type { PlaceOutline } from "../../../core/rbx/browse.js";
import type { Prop, RbxInstance } from "../../../core/rbx/dom.js";
import type { LightingParams } from "./lighting.js";
import {
	buildPlaceScene,
	LIGHT_STRIDE,
	type PlaceScene,
	SCENE_KINDS,
	SCENE_STRIDE,
	sceneBounds,
} from "./scene.js";
import { withUnions } from "./unions.js";

/** An outline's nodes: a class, a name, the parent's index and flags. */
type Nodes = PlaceOutline["nodes"];

// -- which instances -----------------------------------------------------------------

/**
 * Of `items`, those at the top of the model they would make: none inside
 * another, no service, each once and in the order picked.
 */
export function modelRoots(nodes: Nodes, items: readonly number[]): number[] {
	const all = new Set(items.filter((i) => nodes[i] !== undefined && nodes[i][2] >= 0));
	const inside = (i: number) => {
		for (let at = nodes[i][2]; at >= 0; at = nodes[at][2]) if (all.has(at)) return true;
		return false;
	};
	return [...all].filter((i) => !inside(i));
}

/** Every row of `roots` and of what is in them: an outline numbers a tree's instances one after another. */
export function rowsWithin(nodes: Nodes, roots: readonly number[]): Set<number> {
	const out = new Set<number>();
	for (const root of roots) {
		if (!nodes[root]) continue;
		out.add(root);
		for (let i = root + 1; i < nodes.length && nodes[i][2] >= root; i++) out.add(i);
	}
	return out;
}

// -- from the place's scene ------------------------------------------------------------

/**
 * What `onlyRows` cannot tell apart by instance, taken from a scene of them
 * alone. `highlights` and `beams` name their parts and their own row, and not
 * the Highlight, or an Attachment outside.
 */
export type ModelExtras = Pick<PlaceScene, "adornments" | "highlights">;

/** Whether only a `modelScene` has all of what `scene` shows of `ids`: see `onlyRows`. */
export function needsModelScene(scene: PlaceScene, ids: ReadonlySet<number>): boolean {
	return (
		!!scene.adornments ||
		!!scene.highlights?.length ||
		!!scene.effects?.beams.some((beam) => ids.has(beam.id))
	);
}

/** `scene` without the parts of `ids`, all else as it is and shared with it. */
export function rowsWithout<S extends PlaceScene>(scene: S, ids: ReadonlySet<number>): S {
	const rows = (from: PlaceScene["kinds"]): PlaceScene["kinds"] => {
		const out = { ...from };
		for (const kind of SCENE_KINDS) {
			const { data, count } = from[kind];
			const words = new Uint32Array(data.buffer, data.byteOffset, count * SCENE_STRIDE);
			let left = 0;
			for (let i = 0; i < count; i++) if (!ids.has(words[i * SCENE_STRIDE + 13])) left++;
			if (left === count) continue;
			const kept = new Float32Array(left * SCENE_STRIDE);
			// As words, so a colour that reads as a NaN float is not changed on the way.
			const to = new Uint32Array(kept.buffer);
			let at = 0;
			for (let i = 0; i < count; i++) {
				const o = i * SCENE_STRIDE;
				if (ids.has(words[o + 13])) continue;
				to.set(words.subarray(o, o + SCENE_STRIDE), at);
				at += SCENE_STRIDE;
			}
			out[kind] = { data: kept, count: left };
		}
		return out;
	};
	return { ...scene, kinds: rows(scene.kinds), translucent: rows(scene.translucent) };
}

/** `scene` without anything of `ids`, its parts, its Beams and what stands for its Attachments; else as it is. */
export function sceneWithout<S extends PlaceScene>(scene: S, ids: ReadonlySet<number>): S {
	const out = rowsWithout(scene, ids);
	const { effects, gizmos } = scene;
	const others = <T extends { id: number }>(list: T[]) => list.filter(({ id }) => !ids.has(id));
	if (effects) out.effects = { ...effects, beams: others(effects.beams) };
	if (gizmos) out.gizmos = { ...gizmos, attachments: others(gizmos.attachments) };
	return out;
}

/** `scene` with the rows of `ids` and no others: no Terrain, no camera, and of lights those of its parts. */
export function onlyRows(
	scene: PlaceScene,
	ids: ReadonlySet<number>,
	extras: ModelExtras = {},
): PlaceScene {
	const positions: number[] = [];
	const rows = (from: PlaceScene["kinds"], counted = true): PlaceScene["kinds"] => {
		const out = {} as PlaceScene["kinds"];
		for (const kind of SCENE_KINDS) {
			const { data, count } = from[kind];
			const words = new Uint32Array(data.buffer, data.byteOffset, count * SCENE_STRIDE);
			const at: number[] = [];
			for (let i = 0; i < count; i++)
				if (ids.has(words[i * SCENE_STRIDE + 13])) at.push(i * SCENE_STRIDE);
			const kept = new Float32Array(at.length * SCENE_STRIDE);
			at.forEach((o, i) => {
				kept.set(data.subarray(o, o + SCENE_STRIDE), i * SCENE_STRIDE);
				if (counted) positions.push(data[o + 9], data[o + 10], data[o + 11]);
			});
			out[kind] = { data: kept, count: at.length };
		}
		return out;
	};
	const has = (id: number) => ids.has(id);
	const kinds = rows(scene.kinds);
	const translucent = rows(scene.translucent);
	const pivots: Record<number, number[]> = {};
	for (const key of Object.keys(scene.pivots ?? {}).map(Number))
		if (has(key)) pivots[key] = scene.pivots![key];
	const some = <T>(list: readonly T[] | undefined, one: (item: T) => boolean): T[] | undefined => {
		const kept = list?.filter(one);
		return kept?.length ? kept : undefined;
	};
	const images = some(scene.images, (image) => has(image.part));
	const locked = some(scene.locked, has);
	const unions = some(scene.unions, (use) => has(use.id));
	const lights: number[] = [];
	const lightParts: number[] = [];
	for (const [i, part] of (scene.lightParts ?? []).entries()) {
		if (!has(part)) continue;
		lightParts.push(part);
		for (let v = i * LIGHT_STRIDE; v < (i + 1) * LIGHT_STRIDE; v++)
			lights.push(scene.lights?.[v] ?? 0);
	}
	const beams = scene.effects?.beams.filter((beam) => has(beam.id)) ?? [];
	const emitters = scene.effects?.emitters.filter((one) => has(one.id)) ?? [];
	const attachments = scene.gizmos?.attachments.filter((one) => has(one.id)) ?? [];
	// A joint with an end outside would be saved with that end nil: it joins nothing here.
	const joints = scene.gizmos?.joints.filter((one) => has(one.id) && one.ties.every(has)) ?? [];
	return {
		kinds,
		translucent,
		...sceneBounds(positions),
		transparent: 0,
		pivots,
		...(images ? { images } : {}),
		// Whole, as a row names its mesh by its place among them.
		...(scene.meshes ? { meshes: scene.meshes } : {}),
		...(locked ? { locked } : {}),
		...(unions
			? {
					unions,
					unionsDrawn: scene.unionsDrawn?.filter(has),
					unionCuts: scene.unionCuts?.filter(has),
					unionBoxes: scene.unionBoxes?.filter(has),
				}
			: {}),
		...(beams.length + emitters.length > 0 ? { effects: { beams, emitters } } : {}),
		...(attachments.length + joints.length > 0 ? { gizmos: { attachments, joints } } : {}),
		...(lightParts.length > 0 ? { lights, lightParts } : {}),
		...(extras.adornments ? { adornments: extras.adornments } : {}),
		...(extras.highlights?.length
			? {
					highlights: extras.highlights,
					...(scene.ghosts ? { ghosts: rows(scene.ghosts, false) } : {}),
				}
			: {}),
	};
}

// -- from the instances ----------------------------------------------------------------

const isInstance = (value: unknown): value is RbxInstance =>
	typeof value === "object" && value !== null && "className" in value && "children" in value;

/**
 * A stand-in for Workspace holding copies of `roots`, and which instance each
 * copy is of. The copies share their properties' values with the originals:
 * neither they nor the instances are written to.
 */
function alone(roots: readonly RbxInstance[]): {
	workspace: RbxInstance;
	of: ReadonlyMap<RbxInstance, RbxInstance>;
} {
	const workspace: RbxInstance = {
		className: "Workspace",
		name: "Workspace",
		parent: null,
		children: [],
		props: new Map(),
		service: true,
		ref: undefined,
	};
	const of = new Map<RbxInstance, RbxInstance>();
	const copies = new Map<RbxInstance, RbxInstance>();
	const copy = (inst: RbxInstance, parent: RbxInstance): RbxInstance => {
		const made: RbxInstance = { ...inst, parent, children: [] };
		of.set(made, inst);
		copies.set(inst, made);
		for (const child of inst.children) made.children.push(copy(child, made));
		return made;
	};
	for (const root of roots) workspace.children.push(copy(root, workspace));
	for (const made of of.keys()) {
		let props: Map<string, Prop> | undefined;
		for (const [name, prop] of made.props) {
			if (!isInstance(prop.value)) continue;
			props ??= new Map(made.props);
			props.set(name, { ...prop, value: copies.get(prop.value) ?? null });
		}
		if (props) made.props = props;
	}
	return { workspace, of };
}

/**
 * The scene of `roots` alone, as their model file would hold them; `idOf` is
 * each instance's row, as `buildPlaceScene` has it.
 */
export function modelScene(
	roots: readonly RbxInstance[],
	idOf: (inst: RbxInstance) => number | undefined,
): PlaceScene {
	const { workspace, of } = alone(roots.filter((root) => root.className !== "Terrain"));
	const id = (inst: RbxInstance) => {
		const original = of.get(inst);
		return original && idOf(original);
	};
	// A Camera in a model is no camera of the view's.
	const { camera: _, ...scene } = withUnions(buildPlaceScene(workspace, id), workspace, id);
	return scene;
}

// -- the light -------------------------------------------------------------------------

/** The scene's grey, sRGB 0 to 255. */
export const ISOLATE_GREY = [53, 58, 66] as const;

/**
 * The linear light the view's curve (ACES, channel by channel: the shaders'
 * `display`) shows as `level`, 0 to 255. Its inverse, found by halves.
 */
export function lightShownAs(level: number): number {
	const wanted = (level / 255) ** 2.2;
	const shown = (v: number) =>
		(v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
	let [low, high] = [0, 16];
	for (let i = 0; i < 48; i++) {
		const mid = (low + high) / 2;
		if (shown(mid) < wanted) low = mid;
		else high = mid;
	}
	return (low + high) / 2;
}

const grey = (v: number) => [v, v, v];
const SKY = ISOLATE_GREY.map(lightShownAs);
/** Up, to the front and to the right: no two faces of a block square to the world are lit alike. */
const SUN = [0.42, 0.78, 0.46];

/**
 * The light Isolate shows everything by, whatever the place's: one white
 * light from over the shoulder with no shadow cast, a little of it back onto
 * what faces away, and grey all round. No air, no clouds, no post effects.
 */
export function isolateLight(): LightingParams {
	return {
		sun: SUN.map((v) => v / Math.hypot(...SUN)),
		sunColour: grey(1.25),
		// Past any angle: no sun is drawn in the grey.
		sunDisc: 2,
		// A tenth of it only where the sky reaches, so an inside corner is told from a flat wall.
		ambient: grey(0.2),
		indoor: grey(0.58),
		sunShadows: false,
		sunBack: grey(0.3),
		shadowSoftness: 0,
		skyFill: 0,
		zenith: [...SKY],
		horizon: [...SKY],
		ground: [...SKY],
		exposure: 1,
		hazeDensity: 0,
		hazeColour: [...SKY],
		fog: { start: 0, end: 100000, colour: [...SKY], on: false },
		glare: 0,
		skyboxSun: false,
		post: { notDrawn: [] },
		notes: [],
	};
}

// -- its measure -----------------------------------------------------------------------

/** A box on axes of its own: its middle, its axes as unit vectors, and its size along each, in studs. */
export interface Piece {
	centre: number[];
	axes: number[][];
	size: number[];
}

/** A scene row's box, or `outlineBox`'s: its first twelve words. Null for none. */
export function pieceOf(row: ArrayLike<number>): Piece | null {
	if (row.length < 12) return null;
	const cols = [0, 1, 2].map((a) => [row[a * 3], row[a * 3 + 1], row[a * 3 + 2]]);
	const size = cols.map((c) => Math.hypot(c[0], c[1], c[2]));
	return {
		centre: [row[9], row[10], row[11]],
		size,
		axes: cols.map((c, a) =>
			size[a] > 1e-6 ? c.map((v) => v / size[a]) : [0, 1, 2].map((b) => (b === a ? 1 : 0)),
		),
	};
}

/** The box round every row drawn in `scene`, square to the world: its lowest and highest corner. Null with none. */
export function sceneBox(scene: PlaceScene): { low: number[]; high: number[] } | null {
	const low = [Infinity, Infinity, Infinity];
	const high = [-Infinity, -Infinity, -Infinity];
	for (const set of [scene.kinds, scene.translucent])
		for (const kind of SCENE_KINDS) {
			const { data, count } = set[kind];
			for (let o = 0; o < count * SCENE_STRIDE; o += SCENE_STRIDE)
				for (let a = 0; a < 3; a++) {
					const reach =
						(Math.abs(data[o + a]) + Math.abs(data[o + 3 + a]) + Math.abs(data[o + 6 + a])) / 2;
					low[a] = Math.min(low[a], data[o + 9 + a] - reach);
					high[a] = Math.max(high[a], data[o + 9 + a] + reach);
				}
		}
	// A union waiting to be drawn has its box to go by, and an image on a part not drawn its corners.
	for (const { box } of scene.unions ?? [])
		for (let a = 0; a < 3; a++) {
			const reach = (Math.abs(box[a]) + Math.abs(box[3 + a]) + Math.abs(box[6 + a])) / 2;
			low[a] = Math.min(low[a], box[9 + a] - reach);
			high[a] = Math.max(high[a], box[9 + a] + reach);
		}
	for (const { corners } of scene.images ?? [])
		for (let i = 0; i < corners.length; i++) {
			low[i % 3] = Math.min(low[i % 3], corners[i]);
			high[i % 3] = Math.max(high[i % 3], corners[i]);
		}
	return low.every(Number.isFinite) ? { low, high } : null;
}

/** A size as it is said: 12 × 4 × 0.5 studs, to a hundredth. */
export function sizeSaid(size: readonly number[]): string {
	return `${size.map(studsSaid).join(" × ")} studs`;
}

/** Studs to a hundredth, a size under that to a thousandth. */
export function studsSaid(v: number): string {
	const places = Math.abs(v) < 0.1 ? 1000 : 100;
	return (Math.round(v * places) / places).toLocaleString("en-GB", { maximumFractionDigits: 3 });
}
