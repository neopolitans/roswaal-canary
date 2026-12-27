/**
 * Shapes whose brush lays real parts of the place (`core/rbx/instanceTips.ts`):
 * what each copy keeps of them, in the file as it is saved and read again,
 * made again with more of them, and put back by an undo.
 */

import { afterEach, describe, expect, it } from "vitest";
import type { PlaceInstanceChange, ShapeRead } from "../src/app/api.js";
import { fromBase64, toBase64 } from "../src/core/base64.js";
import { PATH_STYLE, type PathShape, type Tip, type Vec } from "../src/core/flow/recipe.js";
import { shapePieces } from "../src/core/flow/shape.js";
import { tidyShape } from "../src/core/flow/transform.js";
import { blankPlaceBytes, blankPlaceXml } from "../src/core/rbx/blankPlace.js";
import type { Prop, RbxInstance } from "../src/core/rbx/dom.js";
import { readRbx } from "../src/core/rbx/index.js";
import { readTips } from "../src/core/rbx/instanceTips.js";
import { writeModel } from "../src/core/rbx/model.js";
import { type Answer, find, making, type Opened, opened, rowOf, whole } from "./shapeplaces.js";

const utf8 = new TextEncoder();
/** An instance with `props`, and `children` in it. */
function made(
	className: string,
	name: string,
	props: Record<string, Prop> = {},
	children: RbxInstance[] = [],
): RbxInstance {
	const inst: RbxInstance = {
		className,
		name,
		parent: null,
		children,
		props: new Map(
			Object.entries({ Name: { type: "String", value: utf8.encode(name) }, ...props }),
		),
		service: false,
		ref: undefined,
	};
	for (const child of children) child.parent = inst;
	return inst;
}
const vector = (value: Vec): Prop => ({ type: "Vector3", value });
const token = (value: number): Prop => ({ type: "Enum", value });
const at = (position: Vec): Prop => ({
	type: "CFrame",
	value: { position, rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
});
const NEON = 288;
const METAL = 1088;

/** A lantern: a mesh with a texture and a light in it, a script, and a cap of another mesh, welded on. */
function lantern(): RbxInstance {
	const shade = made(
		"MeshPart",
		"Shade",
		{
			CFrame: at([10, 20, 30]),
			size: vector([2, 3, 2]),
			Color3uint8: { type: "Color3uint8", value: [200, 40, 30] },
			Material: token(NEON),
			Reflectance: { type: "Float32", value: 0.25 },
			Transparency: { type: "Float32", value: 0.5 },
		},
		[
			made("SurfaceAppearance", "Paper"),
			made("PointLight", "Glow", { Brightness: { type: "Float32", value: 3 } }),
			made("Script", "Flicker"),
			made("Attachment", "Hook", { CFrame: at([0, 1.5, 0]) }),
		],
	);
	const cap = made(
		"Part",
		"Cap",
		{
			CFrame: at([10, 21.75, 30]),
			size: vector([1, 0.5, 1]),
			Color3uint8: { type: "Color3uint8", value: [20, 20, 20] },
			Material: token(METAL),
		},
		[
			made("SpecialMesh", "Mesh", {
				MeshType: token(5),
				Scale: vector([1, 2, 3]),
				Offset: vector([0, 0.5, 0]),
			}),
		],
	);
	const weld = made("WeldConstraint", "Weld", {
		Part0Internal: { type: "Ref", value: shade },
		Part1Internal: { type: "Ref", value: cap },
	});
	return made("Model", "Lantern", {}, [shade, cap, weld]);
}
const TIP: Tip = {
	name: "Lantern",
	size: [2, 3.5, 2],
	parts: [
		{ p: [0, -0.25, 0], s: [2, 3, 2], c: "#c8281e", box: true },
		{ p: [0, 1.5, 0], s: [1, 0.5, 1], c: "#141414" },
	],
};
const line = (long: number, more: object = {}, tips: object = {}): PathShape =>
	tidyShape({
		type: "path",
		brush: "Lantern",
		pts: [{ p: [0, 5, 0] }, { p: [long, 5, 0] }],
		face: [0, 1, 0],
		s: {
			...PATH_STYLE,
			w0: 2,
			w1: 2,
			w2: 2,
			tip: 0,
			tips: { list: [TIP], real: "lantern", ...tips },
			...more,
		},
	});

let place: Opened | undefined;
afterEach(async () => {
	await place?.done();
	place = undefined;
});
/** A place with a lantern in it, and that as a brush keeps it. */
async function open(format: "binary" | "xml") {
	place = await opened(format === "binary" ? blankPlaceBytes() : utf8.encode(blankPlaceXml()), {
		checkPlaceEdits: true,
	});
	const on = place;
	const now = await on.tree();
	const top = lantern();
	top.parent = made("Folder", "");
	const put = await on.session.handle("POST", "/place/instance", {
		body: {
			stamp: now.stamp,
			kind: "model",
			index: rowOf(now.outline, "Workspace"),
			fileName: "Lantern.rbxm",
			data: writeModel([top]),
		} as never,
	});
	const { stamp, outline } = put as Answer;
	const rows = ["Shade", "Cap"].map((name) => rowOf(outline, `Workspace/Lantern/${name}`));
	const { real } = await on.post<{ real: string }>("/place/tips", { stamp, tips: [rows] });
	return { on, stamp, workspace: rowOf(outline, "Workspace"), real };
}
const value = (inst: RbxInstance, prop: string) => inst.props.get(prop)?.value;
const good = (read: ShapeRead | null) => {
	if (!read || read.problem !== undefined) throw new Error(read?.problem ?? "no recipe");
	return read;
};
const sorted = (inst: RbxInstance) => inst.children.map(({ className }) => className).sort();

describe.each(["binary", "xml"] as const)("real parts in a %s place", (format) => {
	it("are taken without what runs or joins", async () => {
		const { real } = await open(format);
		const [[shade, cap], ...none] = readTips(fromBase64(real), "binary");
		expect(none).toEqual([]);
		expect([shade.className, cap.className]).toEqual(["MeshPart", "Part"]);
		expect(sorted(shade)).toEqual(["Attachment", "PointLight", "SurfaceAppearance"]);
		expect(sorted(cap)).toEqual(["SpecialMesh"]);
		const all = readRbx(fromBase64(real)).instances.map(({ className }) => className);
		for (const gone of ["Script", "WeldConstraint", "Model"]) expect(all).not.toContain(gone);
	});

	it("are on every copy, with their looks, and the file is whole", async () => {
		const { on, stamp, workspace, real } = await open(format);
		const before = await on.saved();
		const f = line(12);
		const now = await on.tree();
		const step = await on.send(now.stamp, making(workspace, [f], { real: { lantern: real } }));
		expect(stamp).not.toBe(step.stamp);
		const saved = await on.saved();
		const model = find(saved, "Workspace/Shapes/Lantern 1");
		const pieces = shapePieces(f);
		expect(model.children).toHaveLength(pieces.length);
		model.children.forEach((part, i) => {
			const shade = i % 2 === 0;
			expect(part.className).toBe(shade ? "MeshPart" : "Part");
			expect(value(part, "Material")).toBe(shade ? NEON : METAL);
			expect(sorted(part)).toEqual(
				shade ? ["Attachment", "PointLight", "SurfaceAppearance"] : ["SpecialMesh"],
			);
			expect(value(part, "Anchored")).toBe(true);
			const { position } = value(part, "CFrame") as { position: number[] };
			position.forEach((v, q) => expect(v).toBeCloseTo(pieces[i].p[q], 3));
			if (shade) expect(value(part, "Transparency")).toBeCloseTo(0.5);
		});
		const lights = model.children.flatMap((part) =>
			part.children.filter(({ className }) => className === "PointLight"),
		);
		expect(new Set(lights.map((light) => value(light, "Brightness")))).toEqual(new Set([3]));
		// Read back, it is the shape it was made from, and has its parts to give.
		const read = good((await on.read(step.stamp, step.shapes as number[]))[0]);
		expect(read).toMatchObject({ same: true, changes: [], shape: f });
		expect(readTips(fromBase64(read.real as string), "binary")[0]).toHaveLength(2);
		// Its undo leaves the place as it was, and the redo gives it again.
		const back = await on.send(step.stamp, step.undo);
		expect(whole(await on.saved())).toEqual(whole(before));
		await on.send(back.stamp, back.undo);
		expect(whole(await on.saved())).toEqual(whole(saved));
	});

	it("are as much larger as their line is, a mesh in them too", async () => {
		const { on, workspace, real } = await open(format);
		const now = await on.tree();
		const f = line(24, { w0: 4, w1: 4, w2: 4 });
		await on.send(now.stamp, making(workspace, [f], { real: { lantern: real } }));
		const [shade, cap] = find(await on.saved(), "Workspace/Shapes/Lantern 1").children;
		expect((value(shade, "size") as Vec).map((v) => Math.round(v * 100) / 100)).toEqual([4, 6, 4]);
		const mesh = cap.children[0];
		(value(mesh, "Scale") as Vec).forEach((v, q) => expect(v).toBeCloseTo([2, 4, 6][q], 3));
		(value(mesh, "Offset") as Vec).forEach((v, q) => expect(v).toBeCloseTo([0, 1, 0][q], 3));
		const hook = shade.children.find(({ className }) => className === "Attachment");
		expect((value(hook as RbxInstance, "CFrame") as { position: Vec }).position[1]).toBeCloseTo(3);
	});

	it("are found in the place once the page has them no more, and what a person put on one stays", async () => {
		const { on, workspace, real } = await open(format);
		let now = await on.tree();
		const send = async (change: PlaceInstanceChange) => {
			now = await on.send(now.stamp, change);
			return now;
		};
		const made_ = await send(making(workspace, [line(12)], { real: { lantern: real } }));
		const [row] = made_.shapes as number[];
		await send({ kind: "add", index: row + 1, className: "Decal", name: "Mine" });
		const again = await send(making(workspace, [line(20)], { replaces: [row] }));
		const model = find(await on.saved(), "Workspace/Shapes/Lantern 1");
		expect(model.children).toHaveLength(shapePieces(line(20)).length);
		for (const [i, part] of model.children.entries())
			expect(sorted(part).filter((name) => name !== "Decal")).toEqual(
				i % 2 ? ["SpecialMesh"] : ["Attachment", "PointLight", "SurfaceAppearance"],
			);
		const decals = model.children.flatMap(({ children }) =>
			children.filter(({ name }) => name === "Mine"),
		);
		expect(decals).toHaveLength(1);
		expect(good((await on.read(again.stamp, again.shapes as number[]))[0]).same).toBe(true);
		// Of plain parts again, where that is chosen.
		const [shape] = again.shapes as number[];
		await send(making(workspace, [line(20, {}, { real: undefined })], { replaces: [shape] }));
		const plain = find(await on.saved(), "Workspace/Shapes/Lantern 1");
		expect(new Set(plain.children.map(({ className }) => className))).toEqual(new Set(["Part"]));
	});

	it("are refused in words where they are not here or are no parts, the bytes as they were", async () => {
		const { on, workspace, real } = await open(format);
		const before = await on.saved();
		const { stamp } = await on.tree();
		const refused = async (more: object, why: RegExp) => {
			const err = await on
				.send(stamp, making(workspace, [line(12)], more))
				.then(() => null)
				.catch((err: Error) => err);
			expect(err?.message).toMatch(why);
			expect(Buffer.compare(await on.saved(), before)).toBe(0);
		};
		await refused({}, /made of parts that are not here/);
		await refused({ real: { other: real } }, /not here/);
		await refused({ real: { lantern: "AAAA" } }, /could not be read/);
		await refused({ real: { lantern: 7 } }, /base64/);
		const folder = made("Folder", "Empty");
		folder.parent = made("Folder", "");
		const empty = toBase64(writeModel([folder]));
		await refused({ real: { lantern: empty } }, /could not be read/);
	});
});
