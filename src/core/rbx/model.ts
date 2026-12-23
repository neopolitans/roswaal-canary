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

/**
 * `picked` and everything inside each as a `.rbxm`, one after another at its
 * top. One inside another that is picked too is in it already. A reference to
 * something outside the file is written as nil.
 */
export function writeModel(picked: readonly RbxInstance[]): Uint8Array {
	const all = new Set(picked);
	const inside = (inst: RbxInstance) => {
		for (let at = inst.parent; at; at = at.parent) if (all.has(at)) return true;
		return false;
	};
	const roots = [...all].filter((inst) => !inside(inst));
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

/** The box round every part in `tree`, square to the world, or null with none. */
export function modelBox(tree: RbxInstance): { centre: number[]; size: number[] } | null {
	return boxRound(walk([tree]));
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

/**
 * How far a copy of `picked` is set from them to stand beside them: along
 * `along` (X Y Z, unit length, one of the world's axes) by as much as they
 * measure that way together, so the copy touches them and is not in them. With `step`, the
 * Move snap's, to the next whole step, so it keeps to the grid they are on.
 * Null where none of them has a part in Workspace: there is no beside.
 */
export function besideBy(
	picked: readonly RbxInstance[],
	along: readonly number[],
	step: number,
): number[] | null {
	const frames = worldFrames(picked.filter(inWorkspace));
	const box = boxRound(frames.map((f) => f.inst));
	if (!box) return null;
	const wide = along.reduce((sum, v, a) => sum + Math.abs(v) * box.size[a], 0);
	// A hair over a whole step, by the file's 32-bit numbers, is that step.
	const far = step > 0 ? Math.max(1, Math.ceil(wide / step - 1e-3)) * step : wide;
	return along.map((v) => v * far || 0);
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
