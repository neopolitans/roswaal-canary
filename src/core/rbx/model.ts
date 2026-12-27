/**
 * Model files, `.rbxm` and `.rbxmx`: instances out of a place, and into one.
 *
 * The same formats as a place, holding instances rather than services. What
 * goes in is put into the place as a deleted instance is put back
 * (`instances.ts`'s restore), with ids of its own.
 */

import { classDefaults } from "./classDefaults.js";
import {
	type CFrameValue,
	type Prop,
	type RbxDocument,
	RbxError,
	type RbxInstance,
	walk,
} from "./dom.js";
import { worldFrames } from "./frames.js";
import { readRbx } from "./index.js";
import { convertPlace, writeBinaryPlace } from "./serialize.js";
import { isSketchFolder } from "./sketchFolder.js";

export { isModelFile } from "./modelName.js";

const utf8 = new TextEncoder();

/**
 * The instances in a model file as one tree, for a place of `format`: the one
 * at its top, or a Folder named for the file around several. `leftOut` names
 * the properties the reader does not decode, which are not in it.
 */
export function readModel(
	bytes: Uint8Array,
	fileName: string,
	format: RbxDocument["format"],
): { tree: RbxInstance; leftOut: string[] } {
	let doc: RbxDocument = readRbx(bytes);
	const leftOut = [...doc.undecoded.keys()].sort();
	// The two formats name some types apart: read as the place's own has them.
	if (doc.format !== format)
		doc = readRbx(convertPlace(bytes, format === "binary" ? "rbxl" : "rbxlx").bytes);
	const { roots } = doc;
	if (roots.length === 0) throw new RbxError("there is nothing in it");
	if (roots.length === 1) return { tree: roots[0], leftOut };
	const name =
		fileName
			.split(/[\\/]/)
			.pop()!
			.replace(/\.[^.]*$/, "") || "Model";
	const props = new Map<string, Prop>(classDefaults("Folder", ["Folder", "Instance"]) ?? []);
	props.set("Name", { type: "String", value: utf8.encode(name) });
	const tree: RbxInstance = {
		className: "Folder",
		name,
		parent: null,
		children: roots,
		props,
		service: false,
		ref: undefined,
	};
	for (const root of roots) root.parent = tree;
	return { tree, leftOut };
}

/** Those of `picked` at the top of the file they make, in its order: one inside another that is picked too is in it already. */
export function modelTops(picked: readonly RbxInstance[]): RbxInstance[] {
	const all = new Set(picked);
	const inside = (inst: RbxInstance) => {
		for (let at = inst.parent; at; at = at.parent) if (all.has(at)) return true;
		return false;
	};
	return [...all].filter((inst) => !inside(inst));
}

/**
 * `picked` and everything inside each as a `.rbxm`, one after another at its
 * top (`modelTops`). A reference to something outside the file is written as
 * nil.
 */
export function writeModel(picked: readonly RbxInstance[]): Uint8Array {
	const roots = modelTops(picked);
	for (const inst of roots)
		if (inst.service || !inst.parent)
			throw new RbxError(`${inst.name} is a service, and a service is not a model`);
	return writeBinaryPlace({
		format: "binary",
		roots,
		instances: [...walk(roots)],
		undecoded: new Map(),
	});
}

/** The box round every part in `tree`, square to the world, or null with none. Notes in it are none of its parts. */
export function modelBox(tree: RbxInstance): { centre: number[]; size: number[] } | null {
	return boxRound(withoutSketch(tree));
}
function* withoutSketch(inst: RbxInstance): Generator<RbxInstance> {
	if (isSketchFolder(inst)) return;
	yield inst;
	for (const child of inst.children) yield* withoutSketch(child);
}

/** The box round those of `parts` that are parts. */
function boxRound(parts: Iterable<RbxInstance>): { centre: number[]; size: number[] } | null {
	const low = [Infinity, Infinity, Infinity];
	const high = [-Infinity, -Infinity, -Infinity];
	for (const inst of parts) {
		const frame = inst.props.get("CFrame")?.value as CFrameValue | undefined;
		const size = (inst.props.get("size") ?? inst.props.get("Size"))?.value;
		if (!frame?.rotation || !Array.isArray(size) || size.length !== 3) continue;
		for (let a = 0; a < 3; a++) {
			let reach = 0;
			for (let b = 0; b < 3; b++) reach += Math.abs(frame.rotation[a * 3 + b]) * size[b];
			low[a] = Math.min(low[a], frame.position[a] - reach / 2);
			high[a] = Math.max(high[a], frame.position[a] + reach / 2);
		}
	}
	if (!low.every(Number.isFinite)) return null;
	return {
		centre: low.map((v, a) => (v + high[a]) / 2),
		size: low.map((v, a) => high[a] - v),
	};
}

/** Whether `inst` is in Workspace, where what has a place in the world is. */
export function inWorkspace(inst: RbxInstance): boolean {
	let top = inst;
	while (top.parent) top = top.parent;
	return top !== inst && top.className === "Workspace";
}

/** Parts nearer than this, in studs, are side by side and not in each other's way. */
const TOUCH = 0.01;
/**
 * Clear space further than this over the top of what is copied, in studs, is
 * no help: the copy is out of sight. In a finished house the nearest was
 * above its roof, 24 studs up for half its parts.
 */
const FAR_UP = 10;
/** Past this many parts copied, the one box round them all stands for them. */
const EACH = 200;

/**
 * How far straight up a copy of `picked` goes to be in the nearest clear
 * space above them, as [0, up, 0]: past the originals, and past any part of
 * the place one of the copies would otherwise be in. Each is taken as the box
 * round it square to the world, so a sloping one is given a little more than
 * it needs. With `step`, the Move snap's, to a whole step. Straight on top of
 * them where the nearest clear space is far off. Null where none of them has
 * a part in Workspace: there is no above.
 */
export function aboveBy(picked: readonly RbxInstance[], step: number): number[] | null {
	const placed = picked.filter(inWorkspace);
	const reach = (inst: RbxInstance) => {
		const box = boxRound([inst]);
		return box
			? {
					low: box.centre.map((v, a) => v - box.size[a] / 2),
					high: box.centre.map((v, a) => v + box.size[a] / 2),
				}
			: [];
	};
	const own = worldFrames(placed).map((f) => f.inst);
	const whole = boxRound(own);
	if (!whole) return null;
	const all = {
		low: whole.centre.map((v, a) => v - whole.size[a] / 2),
		high: whole.centre.map((v, a) => v + whole.size[a] / 2),
	};
	const moving = own.length > EACH ? [all] : own.flatMap(reach);
	let workspace = placed[0];
	while (workspace.parent) workspace = workspace.parent;
	const mine = new Set(own);
	const there = worldFrames([workspace]).flatMap(({ inst }) => {
		// Its box is the whole map's, not its ground's.
		if (inst.className === "Terrain") return [];
		// What cannot be seen is in nobody's way, but for what is copied.
		const clear = inst.props.get("Transparency")?.value;
		return !mine.has(inst) && typeof clear === "number" && clear >= 1 ? [] : reach(inst);
	});
	/** How far up is refused, from and to: one of the copies would be in one of the parts there. */
	const refused: [number, number][] = [];
	for (const p of moving)
		for (const q of there) {
			const to = q.high[1] - p.low[1];
			if (to <= TOUCH) continue;
			const apart = [0, 2].some(
				(a) => p.high[a] <= q.low[a] + TOUCH || q.high[a] <= p.low[a] + TOUCH,
			);
			if (!apart) refused.push([q.low[1] - p.high[1] + TOUCH, to]);
		}
	refused.sort((a, b) => a[0] - b[0]);
	// A hair over a whole step, by the file's 32-bit numbers, is that step.
	const kept = (up: number) => (step > 0 ? Math.max(1, Math.ceil(up / step - 1e-3)) * step : up);
	const top = kept(all.high[1] - all.low[1]);
	let up = 0;
	for (const [from, to] of refused) {
		if (up <= from) break;
		if (up < to - TOUCH) up = kept(to);
	}
	return [0, up === 0 || up > top + FAR_UP ? top : up, 0];
}

/**
 * Moves `tree` so the middle of its parts is at `at`, to the nearest whole
 * stud on each axis: what was made to a grid in it is on that grid still.
 */
export function placeModel(tree: RbxInstance, at: readonly number[]): void {
	const box = modelBox(tree);
	if (!box) return;
	const by = at.map((v, a) => Math.round(v - box.centre[a]));
	for (const inst of walk([tree]))
		for (const key of ["CFrame", "WorldPivotData"]) {
			const prop = inst.props.get(key);
			const frame = prop?.value as CFrameValue | null | undefined;
			if (!prop || !frame?.position) continue;
			const position = frame.position.map((v, a) => v + by[a]) as CFrameValue["position"];
			inst.props.set(key, { type: prop.type, value: { ...frame, position } });
		}
}
