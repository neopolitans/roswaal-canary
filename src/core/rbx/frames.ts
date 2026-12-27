/**
 * Moving parts and Models whole, as a drag in the place editor does: one
 * rigid turn and shift, applied to each part's CFrame and each Model's
 * WorldPivot, and the values they held before, which put them back exactly.
 */

import { isSubclassOf } from "../roblox.js";
import { sameAsWritten } from "./compare.js";
import { type CFrameValue, RbxError, type RbxInstance, walk } from "./dom.js";
import type { PropertyWrite } from "./edit.js";
import { heldValue } from "./editValues.js";
import { MAX_SIZE, MIN_SIZE, SCALE_FACTOR, scaleProblem } from "./modelScale.js";

/** `by` after `cf`: `cf` turned and moved as `by` turns and moves the world. */
export function composeFrame(by: CFrameValue, cf: CFrameValue): CFrameValue {
	const a = by.rotation;
	const b = cf.rotation;
	const rotation: number[] = [];
	for (let i = 0; i < 3; i++)
		for (let j = 0; j < 3; j++)
			rotation.push(a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]);
	const p = cf.position;
	const position = [0, 1, 2].map(
		(i) => a[i * 3] * p[0] + a[i * 3 + 1] * p[1] + a[i * 3 + 2] * p[2] + by.position[i],
	) as [number, number, number];
	return { position, rotation };
}

const isPart = (inst: RbxInstance) => isSubclassOf(inst.className, "BasePart");
/** A Model a drag moves: not Workspace, nor another world of its own. */
export const isModel = (inst: RbxInstance) =>
	isSubclassOf(inst.className, "Model") && !isSubclassOf(inst.className, "WorldRoot");

/** Whether a drag can move `inst`: a part, or a Model. */
export function movable(inst: RbxInstance): boolean {
	return isPart(inst) || isModel(inst);
}

/** A stored frame: a part's CFrame, or a Model's WorldPivot when it has one. */
function frameOf(inst: RbxInstance): PropertyWrite | null {
	const stored = isPart(inst) ? "CFrame" : isModel(inst) ? "WorldPivotData" : null;
	const value = stored ? inst.props.get(stored)?.value : undefined;
	if (!stored || !value || typeof value !== "object") return null;
	return { inst, stored, value };
}

/**
 * The frames moving `targets` changes, as they are now: a part's own CFrame
 * (the parts inside it stay, as in Studio), and in a Model every part and
 * every pivot it holds. A target inside a Model that is one too moves once,
 * with it; one inside a part that is moves by its own frame.
 */
export function framesOf(targets: readonly RbxInstance[]): PropertyWrite[] {
	const picked = new Set(targets);
	const out: PropertyWrite[] = [];
	for (const target of picked) {
		if (!movable(target)) throw new RbxError(`${target.name} is not a part or a Model`);
		let inside = false;
		for (let up = target.parent; up && !inside; up = up.parent)
			inside = picked.has(up) && isModel(up);
		if (inside) continue;
		const each = isPart(target) ? [target] : [...walk([target])];
		for (const inst of each) {
			const frame = frameOf(inst);
			if (frame) out.push(frame);
		}
	}
	return out;
}

/**
 * Every frame in `trees` that is in the world: each part's CFrame, those
 * inside another part too, and each Model's WorldPivot. What a ViewportFrame
 * holds is not: that is a picture's own scene.
 */
export function worldFrames(trees: readonly RbxInstance[]): PropertyWrite[] {
	const out: PropertyWrite[] = [];
	const visit = (inst: RbxInstance) => {
		if (inst.className === "ViewportFrame") return;
		const frame = frameOf(inst);
		if (frame) out.push(frame);
		inst.children.forEach(visit);
	};
	trees.forEach(visit);
	return out;
}

/** `frames` turned and moved by `by`: what a drag writes. */
export function movedBy(frames: readonly PropertyWrite[], by: CFrameValue): PropertyWrite[] {
	return frames.map((f) => ({ ...f, value: composeFrame(by, f.value as CFrameValue) }));
}

/** Whether `v` reads as a CFrame: three numbers and nine, all finite. */
export function isFrame(v: unknown): v is CFrameValue {
	if (!v || typeof v !== "object") return false;
	const { position, rotation } = v as { position?: unknown; rotation?: unknown };
	const finite = (a: unknown, n: number) =>
		Array.isArray(a) &&
		a.length === n &&
		a.every((x) => typeof x === "number" && Number.isFinite(x));
	return finite(position, 3) && finite(rotation, 9);
}

/** Enum.MeshType.FileMesh. */
const FILE_MESH = 5;

/** What a scale or a `values` change may write: frames, and the vectors and numbers a scale changes. */
export const VALUE_PROPERTIES: ReadonlySet<string> = new Set([
	"CFrame",
	"WorldPivotData",
	"PivotOffset",
	"size",
	"Scale",
	"Offset",
	"C0",
	"C1",
	"CFrame0",
	"Length",
	SCALE_FACTOR,
]);

/** Whether `value` can stand where `was` does: a frame for a frame, a vector for one, a number for one. */
export function sameKind(was: unknown, value: unknown): boolean {
	if (typeof was === "number") return typeof value === "number" && Number.isFinite(value);
	return isFrame(was) ? isFrame(value) : isVector3(was) && isVector3(value);
}

/** Whether `v` reads as a Vector3: three finite numbers. */
export function isVector3(v: unknown): v is number[] {
	return (
		Array.isArray(v) &&
		v.length === 3 &&
		v.every((x) => typeof x === "number" && Number.isFinite(x))
	);
}

/** A Model's Scale: the factor its file keeps, or 1 where that says nothing. */
export function scaleOf(model: RbxInstance): number {
	const factor = heldValue(model, SCALE_FACTOR);
	return typeof factor === "number" && Number.isFinite(factor) && factor > 0 ? factor : 1;
}

const isAttachment = (inst: RbxInstance) => isSubclassOf(inst.className, "Attachment");
/**
 * An Attachment or a Bone in a part, or in others down from one: where each is
 * kept is seen from what it is in, so its own offset grows, whatever is above it.
 */
function sitsInPart(inst: RbxInstance): boolean {
	if (!isAttachment(inst)) return false;
	let up = inst.parent;
	while (up && isAttachment(up)) up = up.parent;
	return up !== null && isPart(up);
}

/** What several scales one after another come to: each reads what the one before it left. */
class Scaling {
	private readonly now = new Map<RbxInstance, Map<string, unknown>>();

	private value(inst: RbxInstance, stored: string): unknown {
		const held = this.now.get(inst);
		return held?.has(stored) ? held.get(stored) : heldValue(inst, stored);
	}
	private put(inst: RbxInstance, stored: string, value: unknown): void {
		const held = this.now.get(inst);
		if (held) held.set(stored, value);
		else this.now.set(inst, new Map([[stored, value]]));
	}

	scale(model: RbxInstance): number {
		return (this.now.get(model)?.get(SCALE_FACTOR) as number | undefined) ?? scaleOf(model);
	}

	/** Everything in `trees` grown by `factor` about `about`. */
	grow(trees: readonly RbxInstance[], about: readonly number[], factor: number): void {
		const from = (p: readonly number[]) => p.map((v, i) => about[i] + (v - about[i]) * factor);
		const times = (p: readonly number[]) => p.map((v) => v * factor);
		const frame = (inst: RbxInstance, stored: string, move: (p: readonly number[]) => number[]) => {
			const value = this.value(inst, stored);
			if (isFrame(value))
				this.put(inst, stored, {
					position: move(value.position),
					rotation: [...value.rotation],
				});
		};
		const vector = (inst: RbxInstance, stored: string) => {
			const value = this.value(inst, stored);
			if (isVector3(value)) this.put(inst, stored, times(value));
		};
		const all = [...walk(trees)];
		const grown = new Set(all.filter(isPart));
		const holds = (inst: RbxInstance, end: string) =>
			grown.has(inst.props.get(end)?.value as RbxInstance);
		for (const inst of all) {
			if (isPart(inst)) {
				vector(inst, "size");
				frame(inst, "CFrame", from);
				frame(inst, "PivotOffset", times);
			} else if (isModel(inst)) {
				frame(inst, "WorldPivotData", from);
				this.say(inst, this.scale(inst) * factor);
			} else if (sitsInPart(inst)) frame(inst, "CFrame", times);
			else if (inst.className === "SpecialMesh") {
				// A FileMesh's Scale is in studs; the other kinds' are of the part's Size, which grows.
				if (inst.props.get("MeshType")?.value === FILE_MESH) vector(inst, "Scale");
				vector(inst, "Offset");
			} else if (isSubclassOf(inst.className, "JointInstance")) {
				// Each is a spot on its own part, which is that much further from the part's middle now.
				if (holds(inst, "Part0")) frame(inst, "C0", times);
				if (holds(inst, "Part1")) frame(inst, "C1", times);
			} else if (inst.className === "WeldConstraint") {
				// Where one part is, seen from the other.
				if (holds(inst, "Part0Internal") && holds(inst, "Part1Internal"))
					frame(inst, "CFrame0", times);
			} else if (inst.className === "RopeConstraint" || inst.className === "RodConstraint") {
				const length = this.value(inst, "Length");
				if (typeof length === "number") this.put(inst, "Length", length * factor);
			}
		}
	}

	/** A Model's Scale said to be `to`: set to a number, what it is worked out to be may be a hair off it. */
	say(model: RbxInstance, to: number): void {
		this.put(model, SCALE_FACTOR, to);
	}

	/**
	 * Where a Model's pivot is now, as Studio has it: its PrimaryPart's, else
	 * its own, else the middle of the box round its parts.
	 */
	pivot(model: RbxInstance): readonly number[] | undefined {
		const primary = model.props.get("PrimaryPart")?.value as RbxInstance | null | undefined;
		const at = primary && this.value(primary, "CFrame");
		if (primary && isFrame(at)) {
			const offset = this.value(primary, "PivotOffset");
			return isFrame(offset) ? composeFrame(at, offset).position : at.position;
		}
		const own = this.value(model, "WorldPivotData");
		if (isFrame(own)) return own.position;
		const low = [Infinity, Infinity, Infinity];
		const high = [-Infinity, -Infinity, -Infinity];
		for (const inst of walk([model])) {
			if (!isPart(inst)) continue;
			const cf = this.value(inst, "CFrame");
			const size = this.value(inst, "size");
			if (!isFrame(cf) || !isVector3(size)) continue;
			for (let i = 0; i < 3; i++) {
				const reach = size.reduce((sum, s, j) => sum + Math.abs(cf.rotation[i * 3 + j] * s) / 2, 0);
				low[i] = Math.min(low[i], cf.position[i] - reach);
				high[i] = Math.max(high[i], cf.position[i] + reach);
			}
		}
		return low[0] <= high[0] ? low.map((v, i) => (v + high[i]) / 2) : undefined;
	}

	/** What is to be written: not a default the place leaves out, and still would. */
	writes(): PropertyWrite[] {
		return [...this.now].flatMap(([inst, held]) =>
			[...held].flatMap(([stored, value]) =>
				inst.props.has(stored) || !sameAsWritten(value, heldValue(inst, stored))
					? [{ inst, stored, value }]
					: [],
			),
		);
	}
}

/**
 * What scaling `targets` by `factor` about the world point `about` writes,
 * as Studio's Scale does a model: each part's Size times `factor` and its
 * middle moved out from `about`, each Model's pivot moved so and its Scale
 * times `factor`, and what sits in a part at an offset (a PivotOffset, an
 * Attachment or a Bone, one in another too, a SpecialMesh's Offset and Scale)
 * times `factor`. So are the
 * offsets joints hold those parts at, and a rope's and a rod's Length: left as
 * they were, they pull the parts out of place once the game runs. Turns are
 * kept. A target inside another target is scaled once, with it.
 */
export function scaledBy(
	targets: readonly RbxInstance[],
	about: readonly number[],
	factor: number,
): PropertyWrite[] {
	const picked = new Set(targets);
	const tops = [...picked].filter((target) => {
		if (!movable(target)) throw new RbxError(`${target.name} is not a part or a Model`);
		for (let up = target.parent; up; up = up.parent) if (picked.has(up)) return false;
		return true;
	});
	const scaling = new Scaling();
	scaling.grow(tops, about, factor);
	return scaling.writes();
}

/**
 * What setting the Scale of each of `models` to `to` writes: each grown about
 * its own pivot by as much as takes it there from the Scale it has, as
 * Studio's `Model:ScaleTo` does. One inside another is scaled after it, from
 * where that left it. Refused where a part would be larger or smaller than
 * one can be.
 */
export function scaledTo(models: readonly RbxInstance[], to: number): PropertyWrite[] {
	const problem = scaleProblem(to);
	if (problem) throw new RbxError(problem);
	const depth = (inst: RbxInstance) => {
		let n = 0;
		for (let up = inst.parent; up; up = up.parent) n++;
		return n;
	};
	const scaling = new Scaling();
	for (const model of [...new Set(models)].sort((a, b) => depth(a) - depth(b))) {
		if (!isModel(model)) throw new RbxError(`${model.name} is not a Model`);
		// At it already, as its file can hold it.
		if (Math.fround(to) !== Math.fround(scaling.scale(model)))
			scaling.grow([model], scaling.pivot(model) ?? [0, 0, 0], to / scaling.scale(model));
		scaling.say(model, to);
	}
	const writes = scaling.writes();
	for (const { inst, stored, value } of writes) {
		if (stored !== "size") continue;
		const was = heldValue(inst, stored) as number[];
		(value as number[]).forEach((side, i) => {
			if (side > MAX_SIZE && side > was[i])
				throw new RbxError(`The part ${inst.name} would be larger than ${MAX_SIZE} studs`);
			if (side < MIN_SIZE && side < was[i])
				throw new RbxError(`The part ${inst.name} would be smaller than ${MIN_SIZE} studs`);
		});
	}
	return writes;
}
