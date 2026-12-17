/**
 * Places and comparisons for the tests of the scene kept between edits: a
 * place Roswaal writes that holds one of everything the 3D view draws, and a
 * scene as plain data, its rows as the bits they are.
 */

import { blankPlace } from "../src/core/rbx/blankPlace.js";
import { outlinePlace } from "../src/core/rbx/browse.js";
import type { Prop, PropType, RbxDocument, RbxInstance } from "../src/core/rbx/dom.js";
import { writeBinaryPlace } from "../src/core/rbx/serialize.js";
import {
	buildPlaceScene,
	type PlaceScene,
	SCENE_KINDS,
} from "../src/extensions/placeEditor/core/scene.js";
import { withUnions } from "../src/extensions/placeEditor/core/unions.js";

const utf8 = new TextEncoder();
const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** A quarter turn about Y. */
const TURNED = [0, 0, 1, 0, 1, 0, -1, 0, 0];

type Props = Record<string, [PropType, unknown]>;

function make(className: string, name: string, props: Props, children: RbxInstance[] = []) {
	const inst: RbxInstance = {
		className,
		name,
		parent: null,
		children,
		service: false,
		props: new Map<string, Prop>([
			["Name", { type: "String", value: utf8.encode(name) }],
			...Object.entries(props).map(([key, [type, value]]): [string, Prop] => [
				key,
				{ type, value },
			]),
		]),
	};
	for (const child of children) child.parent = inst;
	return inst;
}

const frame = (position: number[], rotation = IDENTITY): [PropType, unknown] => [
	"CFrame",
	{ position, rotation },
];

function part(
	className: string,
	name: string,
	position: number[],
	more: Props = {},
	children: RbxInstance[] = [],
) {
	return make(
		className,
		name,
		{
			CFrame: frame(position),
			size: ["Vector3", [4, 2, 6]],
			Color3uint8: ["Color3uint8", [200, 40, 90]],
			Transparency: ["Float32", 0],
			Reflectance: ["Float32", 0],
			Material: ["Enum", 256],
			CastShadow: ["Bool", true],
			Locked: ["Bool", false],
			PivotOffset: frame([0, 0, 0]),
			...(className === "Part" || className === "Seat" || className === "SpawnLocation"
				? { shape: ["Enum", 1] as [PropType, unknown] }
				: {}),
			...more,
		},
		children,
	);
}

const light = (className: string, name: string, more: Props = {}) =>
	make(className, name, {
		Brightness: ["Float32", 1],
		Range: ["Float32", 12],
		Color: ["Color3", [1, 0.8, 0.6]],
		Enabled: ["Bool", true],
		...(className === "PointLight"
			? {}
			: {
					Angle: ["Float32", 60] as [PropType, unknown],
					Face: ["Enum", 1] as [PropType, unknown],
				}),
		...more,
	});

const image = (className: string, name: string, more: Props = {}) =>
	make(className, name, {
		Texture: ["String", utf8.encode("rbxassetid://1234")],
		Face: ["Enum", 1],
		Transparency: ["Float32", 0],
		Color3: ["Color3", [1, 1, 1]],
		ZIndex: ["Int32", 1],
		...(className === "Texture"
			? {
					StudsPerTileU: ["Float32", 2] as [PropType, unknown],
					StudsPerTileV: ["Float32", 2] as [PropType, unknown],
					OffsetStudsU: ["Float32", 0] as [PropType, unknown],
					OffsetStudsV: ["Float32", 0] as [PropType, unknown],
				}
			: {}),
		...more,
	});

const attachment = (name: string, position: number[], children: RbxInstance[] = []) =>
	make("Attachment", name, { CFrame: frame(position, TURNED) }, children);

const emitter = (name: string) =>
	make("ParticleEmitter", name, {
		Enabled: ["Bool", true],
		Rate: ["Float32", 20],
		Lifetime: ["NumberRange", [1, 2]],
		Speed: ["NumberRange", [3, 5]],
		Texture: ["String", utf8.encode("rbxassetid://777")],
		LightEmission: ["Float32", 0.5],
		Drag: ["Float32", 0],
	});

/** A binary model of `roots`, as a union's ChildData holds one. */
function model(...roots: RbxInstance[]): Uint8Array {
	const instances: RbxInstance[] = [];
	const all = (inst: RbxInstance) => {
		instances.push(inst);
		for (const child of inst.children) all(child);
	};
	for (const root of roots) all(root);
	return writeBinaryPlace({ format: "binary", roots, instances, undecoded: new Map() });
}

const union = (name: string, position: number[], more: Props) =>
	make("UnionOperation", name, {
		CFrame: frame(position),
		size: ["Vector3", [4, 4, 4]],
		InitialSize: ["Vector3", [4, 4, 4]],
		Color3uint8: ["Color3uint8", [10, 200, 30]],
		Material: ["Enum", 256],
		Transparency: ["Float32", 0],
		Reflectance: ["Float32", 0],
		UsePartColor: ["Bool", false],
		AssetId: ["String", utf8.encode("")],
		ChildData: ["String", new Uint8Array(0)],
		...more,
	});

/**
 * A place as Roswaal writes one, with one of everything the scene is made
 * from under Workspace: parts of each shape, see-through and unseen, mesh
 * modifiers and MeshParts, Decals and Textures, each light in a part and in
 * an Attachment, a Beam, ParticleEmitters, Models with and without a
 * PrimaryPart, welds and constraints, and unions drawn here, waiting for an
 * asset and unseen. With `highlight`, its Highlights: one over a Model it
 * names, one over the Model it is in, one that is off over a folder with an
 * unseen part in it, and one that names what is not in Workspace.
 */
export function richPlace(options: { highlight?: boolean } = {}): RbxDocument {
	const doc = blankPlace();
	const ws = doc.roots.find((r) => r.className === "Workspace") as RbxInstance;

	const a0 = attachment("A0", [0, 1, 0], [light("SpotLight", "Spot"), emitter("Sparks")]);
	const b0 = attachment("B0", [1, 0, 0]);
	const hull = part("Part", "Hull", [0, 5, 0], { PivotOffset: frame([0, 1, 0]) }, [
		light("PointLight", "Lamp"),
		image("Decal", "Badge"),
		a0,
	]);
	const glass = part("Part", "Glass", [8, 5, 0], { Transparency: ["Float32", 0.5] }, [
		image("Texture", "Tiles"),
		light("SurfaceLight", "Panel"),
		b0,
		emitter("Smoke"),
	]);
	const wheel = part("Part", "Wheel", [4, 2, 0], { shape: ["Enum", 2] });
	const rig = make(
		"Model",
		"Rig",
		{ PrimaryPart: ["Ref", hull], WorldPivotData: ["OptionalCFrame", null] },
		[
			hull,
			glass,
			wheel,
			make("Beam", "Ray", {
				Attachment0: ["Ref", a0],
				Attachment1: ["Ref", b0],
				Enabled: ["Bool", true],
				Width0: ["Float32", 1],
				Width1: ["Float32", 2],
				CurveSize0: ["Float32", 0],
				CurveSize1: ["Float32", 0],
				Segments: ["Int32", 10],
				Texture: ["String", utf8.encode("rbxassetid://4321")],
			}),
			make("WeldConstraint", "Fixed", {
				Part0Internal: ["Ref", hull],
				Part1Internal: ["Ref", glass],
				Enabled: ["Bool", true],
			}),
			make("Weld", "Joint", {
				Part0: ["Ref", hull],
				Part1: ["Ref", wheel],
				C0: frame([0, -1, 0]),
				Enabled: ["Bool", true],
			}),
			make("Motor6D", "Motor", {
				Part0: ["Ref", glass],
				Part1: ["Ref", wheel],
				C0: frame([1, 0, 0]),
				Enabled: ["Bool", true],
			}),
			make("RopeConstraint", "Rope", {
				Attachment0: ["Ref", a0],
				Attachment1: ["Ref", b0],
				Length: ["Float32", 7],
				Thickness: ["Float32", 0.2],
				Color: ["BrickColor", 21],
				Enabled: ["Bool", true],
			}),
			make("HingeConstraint", "Hinge", {
				Attachment0: ["Ref", a0],
				Attachment1: ["Ref", null],
				LimitsEnabled: ["Bool", true],
				LowerAngle: ["Float32", -30],
				UpperAngle: ["Float32", 45],
				Radius: ["Float32", 0.3],
				Enabled: ["Bool", true],
			}),
		],
	);

	const shapes = make("Folder", "Shapes", {}, [
		part("Part", "Ball", [-10, 3, 0], { shape: ["Enum", 0] }),
		part("WedgePart", "Ramp", [-10, 3, 8]),
		part("CornerWedgePart", "Corner", [-10, 3, 16]),
		part("TrussPart", "Truss", [-10, 3, 24]),
		part("Seat", "Chair", [-10, 3, 32], { Locked: ["Bool", true] }),
		part("Part", "Field", [-18, 3, 0], { Material: ["Enum", 1584] }),
		part("Part", "Unseen", [-18, 3, 8], { Transparency: ["Float32", 1] }, [
			image("Decal", "Sign", { Face: ["Enum", 5] }),
		]),
		part("Part", "Headed", [-18, 3, 16], {}, [
			make("SpecialMesh", "Mesh", {
				MeshType: ["Enum", 5],
				MeshId: ["String", utf8.encode("rbxassetid://9001")],
				Scale: ["Vector3", [1, 2, 1]],
				Offset: ["Vector3", [0, 1, 0]],
			}),
		]),
		part("Part", "Boxed", [-18, 3, 24], {}, [
			make("BlockMesh", "Mesh", {
				Scale: ["Vector3", [0.5, 1, 1]],
				Offset: ["Vector3", [0, 0, 0]],
			}),
		]),
		part("Part", "Drum", [-18, 3, 32], {}, [
			make("CylinderMesh", "Mesh", {
				Scale: ["Vector3", [1, 1, 1]],
				Offset: ["Vector3", [0, 0, 0]],
			}),
		]),
		part("MeshPart", "Statue", [-26, 3, 0], {
			MeshId: ["String", utf8.encode("rbxassetid://9002")],
			DoubleSided: ["Bool", false],
		}),
		part("MeshPart", "Twin", [-26, 3, 8], {
			MeshId: ["String", utf8.encode("rbxassetid://9002")],
			DoubleSided: ["Bool", false],
		}),
		make(
			"Model",
			"Loose",
			{ PrimaryPart: ["Ref", null], WorldPivotData: ["OptionalCFrame", null] },
			[part("Part", "Plank", [-26, 3, 16]), part("Part", "Post", [-26, 3, 24])],
		),
	]);

	const block = (position: number[]) =>
		part("Part", "Piece", position, { size: ["Vector3", [2, 2, 2]] });
	const unions = make("Folder", "Unions", {}, [
		union("Joined", [20, 3, 0], {
			ChildData: ["String", model(block([-1, 0, 0]), block([1, 0, 0]))],
		}),
		union("Waiting", [20, 3, 8], { AssetId: ["String", utf8.encode("rbxassetid://5550")] }),
		union("Gone", [20, 3, 16], {
			Transparency: ["Float32", 1],
			ChildData: ["String", model(block([0, 0, 0]))],
		}),
	]);

	const added = [rig, shapes, unions];
	if (options.highlight) {
		const highlight = (name: string, adornee: RbxInstance | null, on = true) =>
			make("Highlight", name, {
				Adornee: ["Ref", adornee],
				Enabled: ["Bool", on],
				FillColor: ["Color3", [1, 0, 0]],
				FillTransparency: ["Float32", 0.5],
				OutlineColor: ["Color3", [1, 1, 1]],
				OutlineTransparency: ["Float32", 0],
				DepthMode: ["Enum", 0],
			});
		const within = (holder: RbxInstance, inst: RbxInstance) => {
			inst.parent = holder;
			holder.children.push(inst);
		};
		added.push(highlight("Glow", rig));
		within(
			shapes.children.find((inst) => inst.name === "Loose") as RbxInstance,
			highlight("Aura", null),
		);
		within(shapes, highlight("Off", null, false));
		added.push(highlight("Lost", doc.roots.find((r) => r.className === "Lighting") ?? null));
	}
	for (const inst of added) {
		inst.parent = ws;
		ws.children.push(inst);
		const all = (at: RbxInstance) => {
			doc.instances.push(at);
			for (const child of at.children) all(child);
		};
		all(inst);
	}
	return doc;
}

/** A reading of a place as a scene is built from one. */
export interface Reading {
	doc: RbxDocument;
	index: Map<RbxInstance, number>;
}

export function reading(doc: RbxDocument): Reading & { order: RbxInstance[] } {
	const { order } = outlinePlace(doc);
	return { doc, order, index: new Map(order.map((inst, i) => [inst, i])) };
}

export const workspaceOf = (doc: RbxDocument) => doc.roots.find((r) => r.className === "Workspace");

/** The place's scene built whole, as it was before one was kept: every instance walked. */
export function wholeScene({ doc, index }: Reading): PlaceScene {
	const workspace = workspaceOf(doc);
	const idOf = (inst: RbxInstance) => index.get(inst);
	return withUnions(buildPlaceScene(workspace, idOf), workspace, idOf);
}

/**
 * A scene as plain data, each list of rows as the words it holds, so that
 * two are the same only bit for bit: a colour is a NaN as a float, and every
 * NaN the same one to a comparison of numbers.
 */
export function sceneBits(scene: PlaceScene): Record<string, unknown> {
	const out: Record<string, unknown> = { ...scene };
	for (const set of ["kinds", "translucent", "ghosts"] as const) {
		const lists = scene[set];
		if (!lists) continue;
		out[set] = Object.fromEntries(
			SCENE_KINDS.map((kind) => {
				const { data, count } = lists[kind];
				return [
					kind,
					{ count, words: [...new Uint32Array(data.buffer, data.byteOffset, data.length)] },
				];
			}),
		);
	}
	return out;
}

/** The instances under Workspace, by class, so that a class of three is picked as often as one of thousands. */
function byClass(doc: RbxDocument): RbxInstance[][] {
	const classes = new Map<string, RbxInstance[]>();
	const visit = (inst: RbxInstance) => {
		const list = classes.get(inst.className);
		if (list) list.push(inst);
		else classes.set(inst.className, [inst]);
		for (const child of inst.children) visit(child);
	};
	const workspace = workspaceOf(doc);
	if (workspace) visit(workspace);
	return [...classes.values()];
}

const pick =
	<T>(...of: T[]) =>
	(next: () => number): T =>
		of[Math.floor(next() * of.length)];
const vector = (next: () => number) => [0.5 + next() * 6, 0.5 + next() * 6, 0.5 + next() * 6];
const content = (next: () => number) =>
	utf8.encode(pick("", "rbxassetid://9001", "rbxassetid://9002", "rbxassetid://31")(next));
const either = pick(true, false);

/**
 * Values the scene tells apart, for the properties it reads: a random number
 * is seldom a Transparency of 1, a Shape Studio has, or the ForceField
 * material. By the property's name; each is used only where the value held
 * is of its kind.
 */
const LIKELY: Record<string, (next: () => number) => unknown> = {
	Transparency: pick(0, 0.25, 0.5, 0.999, 1),
	Reflectance: pick(0, 0.3, 1),
	shape: pick(0, 1, 2, 3, 4),
	Shape: pick(0, 1, 2, 3),
	ShapeStyle: pick(0, 1),
	Material: pick(256, 272, 288, 1040, 1584),
	Face: pick(0, 1, 2, 3, 4, 5),
	MeshType: pick(0, 1, 2, 3, 4, 5, 11),
	Enabled: either,
	Locked: either,
	CastShadow: either,
	DoubleSided: either,
	UsePartColor: either,
	LimitsEnabled: either,
	FaceCamera: either,
	FillTransparency: pick(0, 0.5, 1),
	OutlineTransparency: pick(0, 0.5),
	DepthMode: pick(0, 1),
	Brightness: pick(0, 0.5, 2),
	Range: pick(0, 8, 30, 90),
	Angle: pick(0, 45, 120, 200),
	Rate: pick(0, 10),
	Width0: pick(0, 1),
	Width1: pick(0, 2),
	ZIndex: pick(1, 2),
	StudsPerTileU: pick(0, 1, 4),
	OffsetStudsV: pick(0, 1.5),
	size: vector,
	Size: vector,
	InitialSize: vector,
	Scale: vector,
	Offset: (next) => [next() * 2 - 1, next() * 2 - 1, 0],
	Texture: content,
	MeshId: content,
	AssetId: content,
};

/** The classes a reference the scene follows is likeliest to name. */
const NAMES: Record<string, RegExp> = {
	PrimaryPart: /Part$|^Seat$|^SpawnLocation$/,
	Part0: /Part$/,
	Part1: /Part$/,
	Part0Internal: /Part$/,
	Part1Internal: /Part$/,
	Attachment0: /^Attachment$/,
	Attachment1: /^Attachment$/,
	Adornee: /^Model$|Part$/,
};

/** Whether a likely value is of the kind the property holds. */
function alike(was: unknown, value: unknown): boolean {
	if (was instanceof Uint8Array) return value instanceof Uint8Array;
	if (Array.isArray(was)) return Array.isArray(value) && value.length === was.length;
	return typeof was === typeof value;
}

/**
 * One change to a property the place holds, likelier than not one the scene
 * reads: `any` gives a value of a type, as `randomValue` of `placeedits.ts`
 * does, and `types` are those it writes. Undefined where the pick has none.
 */
export function sceneEdit(
	doc: RbxDocument,
	next: () => number,
	types: readonly PropType[],
	any: (type: PropType, was: unknown, stored: string) => unknown,
): { inst: RbxInstance; stored: string; type: PropType; value: unknown } | undefined {
	const classes = byClass(doc);
	const from =
		next() < 0.9 ? classes[Math.floor(next() * classes.length)] : (doc.instances as RbxInstance[]);
	const inst = from[Math.floor(next() * from.length)];
	if (!inst) return undefined;
	const held = [...inst.props].filter(([, prop]) => types.includes(prop.type));
	const likely = held.filter(
		([stored]) => stored in LIKELY || stored in NAMES || /CFrame|Pivot|C0/.test(stored),
	);
	const pool = next() < 0.75 && likely.length > 0 ? likely : held;
	if (pool.length === 0) return undefined;
	const [stored, prop] = pool[Math.floor(next() * pool.length)];
	if (stored in LIKELY && next() < 0.8) {
		const value = LIKELY[stored](next);
		if (alike(prop.value, value)) return { inst, stored, type: prop.type, value };
	}
	if (stored in NAMES && prop.type === "Ref" && next() < 0.8) {
		const fits = doc.instances.filter(
			(other) => NAMES[stored].test(other.className) && other.ref !== undefined,
		);
		const value = next() < 0.15 ? null : (fits[Math.floor(next() * fits.length)] ?? null);
		return { inst, stored, type: prop.type, value };
	}
	return { inst, stored, type: prop.type, value: any(prop.type, prop.value, stored) };
}

/**
 * The place as another reading of it would be: other instances, each with
 * the referent, the values and the place in the tree of the one it is a copy
 * of, and each reference naming the copy of what it named. What a property
 * write read back whole gives, before the write.
 */
export function rereadOf(doc: RbxDocument): RbxDocument {
	const twin = new Map<RbxInstance, RbxInstance>();
	const copy = (inst: RbxInstance, parent: RbxInstance | null): RbxInstance => {
		const made: RbxInstance = { ...inst, parent, children: [], props: new Map() };
		twin.set(inst, made);
		made.children = inst.children.map((child) => copy(child, made));
		return made;
	};
	const roots = doc.roots.map((root) => copy(root, null));
	for (const [from, to] of twin)
		for (const [name, prop] of from.props)
			to.props.set(
				name,
				prop.type === "Ref" && prop.value
					? { type: "Ref", value: twin.get(prop.value as RbxInstance) ?? null }
					: prop,
			);
	return { ...doc, roots, instances: doc.instances.map((inst) => twin.get(inst) as RbxInstance) };
}
