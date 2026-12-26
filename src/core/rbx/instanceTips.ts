/**
 * The real parts a brush lays along a line, in place of the plain pieces a
 * recipe has of them: their materials, meshes and textures, and what is in
 * them, a light or a decal, on every copy.
 *
 * They go between a place, a brush and the page as a model file: a Folder for
 * each tip, its parts directly in it in the order of the tip's own. A piece of
 * a shape is dressed as its part is, and is still where, how large and of the
 * colour the recipe has it; so the shape is told by its pieces as any other is
 * (`instanceFlow.ts`), and nothing more of the parts is kept in the place than
 * the copies are.
 *
 * Nothing that runs, joins or points elsewhere comes along.
 */

import { tipCopies } from "../flow/paths.js";
import type { FlowShape, Vec } from "../flow/recipe.js";
import { isSubclassOf } from "../roblox.js";
import { attributeEntries, encodeAttributes } from "./attributes.js";
import { classDefaults } from "./classDefaults.js";
import { type CFrameValue, type Prop, RbxError, type RbxInstance } from "./dom.js";
import { FLOW_ATTRIBUTE } from "./flowMark.js";
import { readModel, writeModel } from "./model.js";

/** The parts of each tip, in the order of its own. */
export type RealTips = readonly (readonly RbxInstance[])[];

/** What a piece has of its own, or a copy has none of. */
const OWN =
	/^(Name|CFrame|[sS]ize|Color3uint8|Anchored|CanCollide|PivotOffset|UniqueId|HistoryId|Velocity|RotVelocity|AssemblyLinearVelocity|AssemblyAngularVelocity)$/;
const NOT_INSIDE = [
	"LuaSourceContainer",
	"JointInstance",
	"Constraint",
	"WeldConstraint",
	"NoCollisionConstraint",
	"BodyMover",
	"BasePart",
	"Model",
	"Folder",
];
const comes = (inst: RbxInstance): boolean =>
	!NOT_INSIDE.some((of) => isSubclassOf(inst.className, of));

export const isPart = (inst: RbxInstance): boolean => isSubclassOf(inst.className, "BasePart");
const sizeOf = (inst: RbxInstance): number[] | undefined =>
	(inst.props.get("size") ?? inst.props.get("Size"))?.value as number[] | undefined;

/** Where a part is, how it is turned and its size, as the place has them. */
export function partFrame(inst: RbxInstance): CFrameValue & { size: number[] } {
	const frame = inst.props.get("CFrame")?.value as CFrameValue | undefined;
	const size = sizeOf(inst);
	if (!frame?.rotation || !size) throw new RbxError(`${inst.name} does not say where it is`);
	return { position: frame.position, rotation: frame.rotation, size };
}

/** An attribute that is a shape's recipe is no part of a copy. */
function withoutRecipe(prop: Prop): Prop {
	const entries = attributeEntries(prop.value as Uint8Array) ?? [];
	if (!entries.some(({ name }) => name === FLOW_ATTRIBUTE)) return prop;
	const value = encodeAttributes(entries.filter(({ name }) => name !== FLOW_ATTRIBUTE));
	return { type: prop.type, value };
}

/** `inst` with what of it comes along, in `parent`: made once more, its references to what is in it kept. */
function cloned(inst: RbxInstance, parent: RbxInstance | null): RbxInstance {
	const twin = new Map<RbxInstance, RbxInstance>();
	const make = (from: RbxInstance, into: RbxInstance | null): RbxInstance => {
		const { className, name } = from;
		const to: RbxInstance = {
			className,
			name,
			parent: into,
			children: [],
			props: new Map(from.props),
			service: false,
			ref: undefined,
		};
		twin.set(from, to);
		to.props.delete("UniqueId");
		to.props.delete("HistoryId");
		for (const child of from.children) if (comes(child)) to.children.push(make(child, to));
		return to;
	};
	const top = make(inst, parent);
	for (const to of twin.values())
		for (const [name, prop] of to.props) {
			if (prop.type === "Ref") {
				const at = prop.value as RbxInstance | null;
				to.props.set(name, { type: "Ref", value: (at && twin.get(at)) ?? null });
			} else if (name === "AttributesSerialize") to.props.set(name, withoutRecipe(prop));
		}
	return top;
}

const utf8 = new TextEncoder();
function folder(name: string, parent: RbxInstance | null): RbxInstance {
	const props = new Map<string, Prop>(classDefaults("Folder", ["Folder", "Instance"]) ?? []);
	props.set("Name", { type: "String", value: utf8.encode(name) });
	const made: RbxInstance = {
		className: "Folder",
		name,
		parent,
		children: [],
		props,
		service: false,
		ref: undefined,
	};
	parent?.children.push(made);
	return made;
}

/** `tips` as a model file. */
export function writeTips(tips: RealTips): Uint8Array {
	const all = folder("Tips", folder("", null));
	tips.forEach((parts, i) => {
		const own = folder(`${i + 1}`, all);
		for (const part of parts) own.children.push(cloned(part, own));
	});
	return writeModel([all]);
}

/** The parts in what `writeTips` wrote, for a place of `format`. Throws for anything else. */
export function readTips(bytes: Uint8Array, format: "binary" | "xml"): RealTips {
	const { tree } = readModel(bytes, "Tips.rbxm", format);
	const tips = tree.children.map(({ children }) => children.filter(isPart));
	if (tips.length === 0 || tips.some((parts) => parts.length === 0))
		throw new RbxError("The parts of the brush cannot be read");
	return tips;
}

/** What of `f` is made of real parts: which copy's part each of its first pieces is; null for a shape of plain ones. */
export function realPieces(f: FlowShape): { tip: number; part: number }[] | null {
	const tips = f.type === "path" ? f.s.tips : undefined;
	if (f.type !== "path" || !tips?.real) return null;
	return tipCopies(f).flatMap(({ tip }) => tips.list[tip].parts.map((_, part) => ({ tip, part })));
}

const FILE_MESH = 5;
const times = (v: unknown, by: Vec): Vec => (v as Vec).map((n, i) => Math.fround(n * by[i])) as Vec;

/** What is in a part sized with it: a mesh of a file, which is as large as it says itself, and where things are on it. */
function sizedIn(inst: RbxInstance, by: Vec): void {
	for (const child of inst.children) {
		const { props } = child;
		const set = (name: string, value: (was: unknown) => unknown) => {
			const prop = props.get(name);
			if (prop) props.set(name, { type: prop.type, value: value(prop.value) } as Prop);
		};
		if (isSubclassOf(child.className, "DataModelMesh")) {
			set("Offset", (was) => times(was, by));
			if (props.get("MeshType")?.value === FILE_MESH) set("Scale", (was) => times(was, by));
		} else if (isSubclassOf(child.className, "Attachment"))
			set("CFrame", (was) => {
				const { position, rotation } = was as CFrameValue;
				return { position: times(position, by), rotation };
			});
	}
}

/** The plain piece `piece` made what `part` is, where it is and as large and as coloured as it was; `clear` where the shape says how clear it is. */
export function dressed(piece: RbxInstance, part: RbxInstance, clear: boolean): void {
	const from = cloned(part, null);
	const [size, was] = [sizeOf(piece), sizeOf(part)];
	piece.className = from.className;
	const own = piece.props;
	piece.props = new Map();
	for (const [name, prop] of from.props)
		if (!OWN.test(name) && !(clear && name === "Transparency")) piece.props.set(name, prop);
	for (const [name, prop] of own)
		if (OWN.test(name) || (clear && name === "Transparency")) piece.props.set(name, prop);
	piece.children = from.children;
	for (const child of piece.children) child.parent = piece;
	if (size && was) sizedIn(piece, size.map((v, i) => v / (was[i] || 1)) as Vec);
}

const called = ({ className, name }: RbxInstance) => `${className} ${name}`;

/**
 * The real parts of a shape's tips, out of its pieces as they are in the
 * place: `pieces`, and which of the recipe each is. What is in every copy of a
 * part is the part's own, and what is in some of them a person put there:
 * `theirs` has the first. Null where not one of some part is left.
 */
export function tipsOf(
	f: FlowShape,
	pieces: readonly RbxInstance[],
	numbers: readonly number[],
): { tips: RealTips; own: Set<RbxInstance> } | null {
	const of = realPieces(f);
	if (!of || f.type !== "path" || !f.s.tips) return null;
	const copies = f.s.tips.list.map(({ parts }) => parts.map((): RbxInstance[] => []));
	pieces.forEach((piece, i) => {
		const one = of[numbers[i]];
		if (one) copies[one.tip][one.part].push(piece);
	});
	const own = new Set<RbxInstance>();
	const tips = copies.map((parts) =>
		parts.map((all): RbxInstance | null => {
			const [first] = all;
			if (!first) return null;
			const kept = first.children.filter((child) =>
				all.every((one) => one.children.some((other) => called(other) === called(child))),
			);
			const names = new Set(kept.map(called));
			for (const one of all)
				for (const child of one.children) if (names.has(called(child))) own.add(child);
			return { ...first, children: kept };
		}),
	);
	if (tips.some((parts) => parts.some((part) => part === null))) return null;
	return { tips: tips as RbxInstance[][], own };
}
