/**
 * The scene Isolate shows: some instances alone in grey, on a grid, with the
 * camera round them. It takes a `PlaceScene`, wherever that came from, so the
 * same scene shows what is picked in a place (`onlyRows`, or `modelScene` on
 * the host) and a model file opened by itself (`openModel`).
 *
 * Within a place it is a filter over the scene the view has, not a second
 * scene. The rows shown are the place's own, by the numbers they have there,
 * so a click, a handle, Properties, tiling and Undo are of the real instances
 * with nothing to carry back; and the place's scene is still kept as the host
 * gives it, for a step shown ahead of its answer and for the way out. A second
 * scene would have needed every one of those told which it was for.
 */

import { type Follow, followedTo, renumber } from "../../../../app/placeFollow.js";
import { outlinePlace, type PlaceOutline } from "../../../../core/rbx/browse.js";
import { readRbx } from "../../../../core/rbx/index.js";
import {
	isolateLight,
	type ModelExtras,
	modelRoots,
	modelScene,
	needsModelScene,
	onlyRows,
	type Piece,
	rowsWithin,
	sceneBox,
} from "../../core/isolate.js";
import type { LightingParams } from "../../core/lighting.js";
import type { PlaceScene } from "../../core/scene.js";
import { sameNumbers } from "../sceneApi.js";
import { type GridLook, gridOrigin, strongEvery } from "./alignGrid.js";
import { type Box, fitDistance } from "./fitBox.js";

type Nodes = PlaceOutline["nodes"];

// -- the scene, the grid and the framing -----------------------------------------------

/** A scene as it is shown alone: with the neutral light, and the box round it. */
export type IsolatedScene = PlaceScene & { lighting: LightingParams; box: Box };

/** `scene` as it is shown alone; null where there is nothing in it to see. */
export function isolatedScene(scene: PlaceScene): IsolatedScene | null {
	const box = sceneBox(scene);
	return box && { ...scene, lighting: isolateLight(), box };
}

/** A model file, `.rbxm` or `.rbxmx`, as a view draws it by itself: its scene, and its instances' outline. */
export function openModel(bytes: Uint8Array): (IsolatedScene & { outline: PlaceOutline }) | null {
	const doc = readRbx(bytes);
	const { outline, order } = outlinePlace(doc);
	const index = new Map(order.map((inst, i) => [inst, i]));
	const scene = isolatedScene(modelScene(doc.roots, (inst) => index.get(inst)));
	return scene && { ...scene, outline };
}

/** What a person has set of the grid: whether it is drawn, and its step, or null to keep to the Move snap's. */
export interface GridChoice {
	on: boolean;
	step: number | null;
}

/** The steps the grid's menu offers, beside the Move snap's own. */
export const GRID_STEPS = [0.1, 0.25, 0.5, 1, 2, 4, 8, 16] as const;

/** The grid under `box`. `origin`: where its axis lines cross, kept while the piece moves about on it. */
export function gridUnder(
	box: Box,
	step: number,
	on: boolean,
	origin: readonly number[] = gridOrigin(box, step),
	marks: Float32Array = NO_MARKS,
): GridLook {
	return { origin, step, every: strongEvery(step), box, on, marks };
}
const NO_MARKS = new Float32Array(0);

/** Room round the piece, for the bars over the view and the sizes beside it. */
const ROOM = 1.38;
/** The least the camera looks down at it by, so the ground is seen. */
const LEAST_PITCH = 0.32;
const MOST_PITCH = 1.1;

/** Where a camera turned as `cam` is stands to see all of `box`, brought a little above level. */
export function framing(
	box: Box,
	cam: { yaw: number; pitch: number },
	tan: number,
	aspect: number,
	keepPitch = false,
): { target: number[]; dist: number; yaw: number; pitch: number } {
	const pitch = keepPitch ? cam.pitch : Math.min(MOST_PITCH, Math.max(LEAST_PITCH, cam.pitch));
	return {
		target: box.low.map((v, a) => (v + box.high[a]) / 2),
		dist: Math.max(0.05, fitDistance(box, { yaw: cam.yaw, pitch }, tan, aspect) * ROOM),
		yaw: cam.yaw,
		pitch,
	};
}

// -- which of the place's rows -----------------------------------------------------------

/** What `Isolation.follow` found: the same rows, other rows, or none left. */
export type Followed = "same" | "other" | "gone";

/**
 * The instances a place's view shows alone, through the changes made to the
 * place meanwhile: their rows by the numbers of the version last followed.
 *
 * A change numbers the place's instances anew. Where they went is DataModel's
 * tree's to say (`noteFollowed`), which knows the change; until it has, and
 * where no tree is there to, they are followed by name, and put right when it
 * says otherwise.
 */
export class Isolation {
	/** The rows picked for it, at the top of what is shown, and those made since. */
	roots: number[];
	/** Every row shown. */
	ids: ReadonlySet<number>;
	/** Begun with nothing of the place in it. */
	readonly bare: boolean;
	/** What only a scene of them alone says: see `needsModelScene`. */
	extras: ModelExtras = {};
	/** The lights last shown. */
	private lights: number[] | undefined;
	/** The last numbering followed for certain, and the roots by it. */
	private sure: { nodes: Nodes; roots: number[] };
	private nodes: Nodes;
	private certain = true;
	/** The names of roots deleted while others stayed: one put back by an undo is shown again. */
	private lost: string[] = [];

	/** `items` none: nothing of the place, for the shapes drawn before they are made to be seen alone. */
	constructor(nodes: Nodes, items: readonly number[]) {
		this.nodes = nodes;
		this.bare = items.length === 0;
		this.roots = modelRoots(nodes, items);
		this.sure = { nodes, roots: this.roots };
		this.ids = rowsWithin(nodes, this.roots);
	}

	/** The rows by the numbers of `nodes`, a later version's, or this one's again once more is known. */
	follow(nodes: Nodes): Followed {
		if (nodes === this.nodes && this.certain) return "same";
		const { sure } = this;
		const known = followedTo(sure.nodes, nodes);
		const to: Follow = known?.to ?? renumber(sure.nodes, nodes, undefined);
		const roots: number[] = [];
		const lost = [...this.lost];
		for (const root of sure.roots) {
			const now = to(root);
			if (now === undefined) lost.push(sure.nodes[root][1]);
			else if (!roots.includes(now)) roots.push(now);
		}
		for (const { index, how } of known?.made ?? []) {
			if (!nodes[index] || roots.includes(index)) continue;
			const back = lost.indexOf(nodes[index][1]);
			// Put back: only what was shown. Put round: only round what is shown.
			if (how === "restored" && back < 0) continue;
			if (how === "around" && !roots.some((root) => isIn(nodes, root, index))) continue;
			if (how === "restored") lost.splice(back, 1);
			roots.push(index);
		}
		this.nodes = nodes;
		this.certain = known !== null;
		if (known) {
			this.sure = { nodes, roots };
			this.lost = lost;
		}
		this.roots = roots;
		const ids = rowsWithin(nodes, roots);
		const same = ids.size === this.ids.size && [...ids].every((id) => this.ids.has(id));
		this.ids = ids;
		return roots.length === 0 && !this.bare ? "gone" : same ? "same" : "other";
	}

	/** Whether another word on where they went could change what is shown. */
	get waiting(): boolean {
		return !this.certain;
	}

	/** The name it goes by: the one instance's, or how many there are. */
	name(): string {
		const { nodes } = this;
		const tops = modelRoots(nodes, this.roots);
		if (tops.length === 0) return "Shapes";
		return tops.length === 1 ? nodes[tops[0]][1] : `${tops.length} instances`;
	}

	/** Whether all of it is in Workspace, whose scene the view has. */
	inWorkspace(workspace: number): boolean {
		return workspace >= 0 && this.roots.every((root) => isIn(this.nodes, root, workspace));
	}

	/** The part of `scene`, the place's, that is shown. */
	of(scene: PlaceScene): PlaceScene {
		const shown = onlyRows(scene, this.ids, this.extras);
		// The list it had where its lights are as they were: the grid made for them is that list's.
		if (this.lights && shown.lights && sameNumbers(this.lights, shown.lights))
			shown.lights = this.lights;
		this.lights = shown.lights;
		return shown;
	}

	/** Whether the host is to be asked for the scene of them alone as well. */
	asks(scene: PlaceScene, workspace: number): boolean {
		if (this.roots.length === 0) return false;
		return !this.inWorkspace(workspace) || needsModelScene(scene, this.ids);
	}
}

/** Whether `row` is in `holder`, or is it. */
function isIn(nodes: Nodes, row: number, holder: number): boolean {
	for (let at = row; at >= 0; at = nodes[at]?.[2] ?? -1) if (at === holder) return true;
	return false;
}

// -- its sizes, drawn beside it ------------------------------------------------------------

/** One of the piece's sizes on the screen: a line beside an edge, and where its number goes. */
export interface SizeMark {
	axis: number;
	from: [number, number];
	to: [number, number];
	label: [number, number];
}

/** How far a size's line stands off the edge it measures, and the shortest edge that has one, in CSS pixels. */
const OFF = 18;
const SHORT = 14;

/**
 * Where the sizes of `piece` are drawn, one an axis: each beside an edge on
 * its outline, the lowest on the screen for what lies flat and the leftmost
 * for what stands, off to the side away from the middle. `project` puts a
 * point on the screen, null for one behind the camera; none for an axis seen
 * end on.
 */
export function sizeMarks(
	piece: Piece,
	eye: readonly number[],
	project: (point: number[]) => [number, number] | null,
): SizeMark[] {
	const half = piece.axes.map((axis, a) => axis.map((v) => (v * piece.size[a]) / 2));
	const corner = (s: readonly number[]) =>
		piece.centre.map((v, i) => v + half[0][i] * s[0] + half[1][i] * s[1] + half[2][i] * s[2]);
	const middle = project([...piece.centre]);
	if (!middle) return [];
	/** Whether the face on `side` of `axis` is turned to the eye. */
	const faces = (axis: number, side: number) => {
		const n = piece.axes[axis];
		const out = n.reduce((sum, v, i) => sum + v * (eye[i] - piece.centre[i]), 0) * side;
		return out > piece.size[axis] / 2;
	};
	const out: SizeMark[] = [];
	for (let a = 0; a < 3; a++) {
		const b = (a + 1) % 3;
		const c = (a + 2) % 3;
		const upright = Math.abs(piece.axes[a][1]) > 0.7;
		let best: { from: [number, number]; to: [number, number]; score: number } | null = null;
		for (const p of [-1, 1])
			for (const q of [-1, 1]) {
				// On the outline: one of its two faces is seen, and the other is not.
				if (faces(b, p) === faces(c, q)) continue;
				const end = (k: number) => {
					const s = [0, 0, 0];
					s[a] = k;
					s[b] = p;
					s[c] = q;
					return project(corner(s));
				};
				const from = end(-1);
				const to = end(1);
				if (!from || !to) continue;
				const score = upright ? -(from[0] + to[0]) : from[1] + to[1];
				if (!best || score > best.score) best = { from, to, score };
			}
		if (!best) continue;
		const { from, to } = best;
		const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
		if (long < SHORT) continue;
		let off = [-(to[1] - from[1]) / long, (to[0] - from[0]) / long];
		const mid = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
		if (off[0] * (mid[0] - middle[0]) + off[1] * (mid[1] - middle[1]) < 0) off = off.map((v) => -v);
		const put = ([x, y]: readonly number[], k: number): [number, number] => [
			x + off[0] * k,
			y + off[1] * k,
		];
		out.push({ axis: a, from: put(from, OFF), to: put(to, OFF), label: put(mid, OFF) });
	}
	return out;
}
