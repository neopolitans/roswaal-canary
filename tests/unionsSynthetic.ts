/**
 * A made-up place of many unions over a few SolidModel assets, for the tests
 * of how unions scale: nothing in it is read from a real place. Each asset's
 * ChildData holds blocks, wedges, cylinders and balls, NegateOperations of
 * its own, and now and then a union inside, held inline or named by asset.
 * The unions using them stand at many CFrames, some square to the world and
 * some at any angle, stretched or not, in many paints.
 */

import type { Prop, PropType, RbxInstance } from "../src/core/rbx/dom.js";
import { writeBinaryPlace } from "../src/core/rbx/serialize.js";
import { buildPlaceScene, type PlaceScene } from "../src/extensions/placeEditor/core/scene.js";
import { withUnions } from "../src/extensions/placeEditor/core/unions.js";

const utf8 = new TextEncoder();
type Props = Record<string, [PropType, unknown]>;

export function inst(className: string, props: Props, children: RbxInstance[] = []): RbxInstance {
	const made: RbxInstance = {
		className,
		name: className,
		parent: null,
		children,
		service: false,
		props: new Map<string, Prop>([
			["Name", { type: "String", value: utf8.encode(className) }],
			...Object.entries(props).map(([k, [type, value]]): [string, Prop] => [k, { type, value }]),
		]),
	};
	for (const child of children) child.parent = made;
	return made;
}

/** A binary model of `roots`, as ChildData holds one. */
export function model(...roots: RbxInstance[]): Uint8Array {
	const instances: RbxInstance[] = [];
	const all = (i: RbxInstance) => {
		instances.push(i);
		for (const c of i.children) all(c);
	};
	for (const r of roots) all(r);
	return writeBinaryPlace({ format: "binary", roots, instances, undecoded: new Map() });
}

/** A small seeded generator, so a run is the same each time. */
export function seeded(seed: number): () => number {
	let s = seed >>> 0;
	return () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let t = s;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const QUARTERS = [
	[1, 0, 0, 0, 1, 0, 0, 0, 1],
	[0, 0, 1, 0, 1, 0, -1, 0, 0],
	[-1, 0, 0, 0, 1, 0, 0, 0, -1],
	[0, 0, -1, 0, 1, 0, 1, 0, 0],
	[1, 0, 0, 0, 0, -1, 0, 1, 0],
	[1, 0, 0, 0, -1, 0, 0, 0, -1],
];

/** A turn: a quarter turn of the set, or any, as a file's float32s hold it. */
function rotation(rand: () => number, any: boolean): number[] {
	if (!any) return QUARTERS[Math.floor(rand() * QUARTERS.length)];
	let [w, x, y, z] = [rand() - 0.5, rand() - 0.5, rand() - 0.5, rand() - 0.5];
	const l = Math.hypot(w, x, y, z) || 1;
	[w, x, y, z] = [w / l, x / l, y / l, z / l];
	return [
		1 - 2 * (y * y + z * z),
		2 * (x * y - z * w),
		2 * (x * z + y * w),
		2 * (x * y + z * w),
		1 - 2 * (x * x + z * z),
		2 * (y * z - x * w),
		2 * (x * z - y * w),
		2 * (y * z + x * w),
		1 - 2 * (x * x + y * y),
	].map(Math.fround);
}

const step = (rand: () => number, lo: number, hi: number) =>
	Math.round((lo + rand() * (hi - lo)) * 5) / 5;
const PALETTE = [
	[163, 162, 165],
	[196, 40, 28],
	[13, 105, 172],
	[75, 151, 75],
	[245, 205, 48],
	[27, 42, 53],
	[255, 255, 255],
	[124, 92, 70],
];

/** A part of ChildData: a block, wedge, corner wedge, cylinder, ball or a CylinderMesh block. */
function part(rand: () => number, any: boolean): RbxInstance {
	const pick = rand();
	const size = [step(rand, 0.4, 6), step(rand, 0.4, 6), step(rand, 0.4, 6)];
	const props: Props = {
		CFrame: [
			"CFrame",
			{
				position: [step(rand, -3, 3), step(rand, -3, 3), step(rand, -3, 3)],
				rotation: rotation(rand, any && rand() < 0.2),
			},
		],
		size: ["Vector3", size],
	};
	if (rand() < 0.7) props.Color3uint8 = ["Color3uint8", PALETTE[Math.floor(rand() * 8)]];
	if (pick < 0.05)
		return inst("MeshPart", {
			...props,
			MeshId: ["String", utf8.encode(`rbxassetid://${900 + Math.floor(rand() * 6)}`)],
		});
	if (pick < 0.55) return inst("Part", { ...props, shape: ["Enum", 1] });
	if (pick < 0.7) return inst("WedgePart", props);
	if (pick < 0.75) return inst("CornerWedgePart", props);
	if (pick < 0.85) return inst("Part", { ...props, shape: ["Enum", 2] });
	if (pick < 0.9) return inst("Part", { ...props, shape: ["Enum", 0] });
	return inst("Part", { ...props, shape: ["Enum", 1] }, [inst("CylinderMesh", {})]);
}

/** A NegateOperation holding a part or two of its own, inline. */
function negation(rand: () => number): RbxInstance {
	const parts = Array.from({ length: 1 + Math.floor(rand() * 2) }, () => part(rand, false));
	return inst("NegateOperation", {
		CFrame: [
			"CFrame",
			{
				position: [step(rand, -2, 2), step(rand, -2, 2), step(rand, -2, 2)],
				rotation: QUARTERS[0],
			},
		],
		size: ["Vector3", [1, 1, 1]],
		Color3uint8: ["Color3uint8", PALETTE[Math.floor(rand() * 8)]],
		ChildData: ["String", model(...parts)],
	});
}

export interface SyntheticPlace {
	/** The place's scene with its unions waiting for their assets. */
	scene: PlaceScene;
	/** Each asset's ChildData, as `childDataOf` reads it. */
	models: Map<string, RbxInstance[]>;
}

/** `count` unions over `assets` SolidModel assets, from `seed`. */
export function syntheticPlace(
	count: number,
	assets: number,
	seed = 1,
	any = true,
): SyntheticPlace {
	const rand = seeded(seed);
	const models = new Map<string, RbxInstance[]>();
	const made: number[][] = [];
	for (let a = 0; a < assets; a++) {
		const roots: RbxInstance[] = Array.from({ length: 2 + Math.floor(rand() * 14) }, () =>
			part(rand, any),
		);
		const cuts = Math.floor(rand() * 4);
		for (let c = 0; c < cuts; c++) roots.push(negation(rand));
		if (rand() < 0.03) roots.push(inst("IntersectOperation", {}));
		if (a > 0 && rand() < 0.15)
			roots.push(
				inst("UnionOperation", {
					AssetId: [
						"String",
						utf8.encode(`http://www.roblox.com//asset/?id=${1000 + Math.floor(rand() * a)}`),
					],
					CFrame: ["CFrame", { position: [step(rand, -2, 2), 0, 0], rotation: QUARTERS[1] }],
					size: ["Vector3", [2, 2, 2]],
					InitialSize: ["Vector3", [2, 2, 2]],
					Color3uint8: ["Color3uint8", PALETTE[Math.floor(rand() * 8)]],
					UsePartColor: ["Bool", rand() < 0.5],
				}),
			);
		else if (rand() < 0.1)
			roots.push(
				inst("UnionOperation", {
					CFrame: ["CFrame", { position: [0, step(rand, -2, 2), 0], rotation: QUARTERS[0] }],
					size: ["Vector3", [3, 3, 3]],
					InitialSize: ["Vector3", [2, 2, 2]],
					ChildData: ["String", model(part(rand, false), negation(rand))],
				}),
			);
		models.set(String(1000 + a), roots);
		made.push([step(rand, 2, 8), step(rand, 2, 8), step(rand, 2, 8)]);
	}
	const unions: RbxInstance[] = [];
	for (let i = 0; i < count; i++) {
		const a = Math.floor(rand() * assets);
		const stretch =
			rand() < 0.7 ? [1, 1, 1] : [step(rand, 0.4, 3), step(rand, 0.4, 3), step(rand, 0.4, 3)];
		const initial = made[a];
		const props: Props = {
			AssetId: ["String", utf8.encode(`http://www.roblox.com//asset/?id=${1000 + a}`)],
			CFrame: [
				"CFrame",
				{
					position: [step(rand, -500, 500), step(rand, 0, 80), step(rand, -500, 500)].map(
						Math.fround,
					),
					rotation: rotation(rand, any && rand() < 0.5),
				},
			],
			size: ["Vector3", initial.map((s, k) => Math.fround(s * stretch[k]))],
			InitialSize: ["Vector3", initial.map(Math.fround)],
			Color3uint8: ["Color3uint8", PALETTE[Math.floor(rand() * 4)]],
			Material: ["Enum", [256, 272, 288, 512][Math.floor(rand() * 4)]],
			UsePartColor: ["Bool", rand() < 0.5],
		};
		if (rand() < 0.08) props.Transparency = ["Float32", 0.5];
		if (rand() < 0.05) props.Reflectance = ["Float32", 0.25];
		unions.push(inst("UnionOperation", props));
	}
	const workspace = inst("Workspace", {}, unions);
	const ids = new Map(unions.map((u, i) => [u, i + 3]));
	const idOf = (x: RbxInstance) => ids.get(x);
	return { scene: withUnions(buildPlaceScene(workspace, idOf), workspace, idOf), models };
}
