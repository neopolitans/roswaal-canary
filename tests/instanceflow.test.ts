/**
 * A shape of the flow tools made in a place and read back (instanceFlow.ts):
 * the tree put in as a model's is, binary and XML, everything the place had as
 * it was, the recipe good after the file, a .rbxm and a move, and what is said
 * where the pieces were changed by hand.
 */

import { describe, expect, it } from "vitest";
import { PIECE_STRIDE, PieceWriter } from "../src/core/flow/pieces.js";
import type { FlowShape } from "../src/core/flow/recipe.js";
import { fitted } from "../src/core/flow/recipeFit.js";
import { unpackRecipe } from "../src/core/flow/recipePack.js";
import { shapePieces, writeShape } from "../src/core/flow/shape.js";
import { moveShape, spinShape } from "../src/core/flow/transform.js";
import { encodeAttributes } from "../src/core/rbx/attributes.js";
import { blankPlaceBytes, blankPlaceXml } from "../src/core/rbx/blankPlace.js";
import { type CFrameValue, pathOf, type RbxInstance, walk } from "../src/core/rbx/dom.js";
import { writeProperty } from "../src/core/rbx/edit.js";
import { recipeOf } from "../src/core/rbx/flowMark.js";
import { composeFrame, scaledBy } from "../src/core/rbx/frames.js";
import { readRbx } from "../src/core/rbx/index.js";
import {
	FLOW_ATTRIBUTE,
	FLOW_MOST,
	type FlowMade,
	flowModel,
	flowName,
	flowTree,
	isFlowModel,
	readFlow,
} from "../src/core/rbx/instanceFlow.js";
import { changeInstances, type InstanceChange } from "../src/core/rbx/instances.js";
import { readModel, writeModel } from "../src/core/rbx/model.js";
import { encodeRaw } from "../src/core/rbx/rawValue.js";
import {
	someBreaker,
	someFall,
	someLoop,
	somePath,
	someRings,
	someSwell,
	someWake,
	someWave,
	tidy,
	varied,
} from "./flowshapes.js";

const utf8 = new TextEncoder();

const find = (bytes: Uint8Array, p: string) => {
	const doc = readRbx(bytes);
	const inst = doc.instances.find((i) => pathOf(i).join("/") === p);
	if (!inst) throw new Error(`no ${p}`);
	return { doc, inst };
};

/** A small place: a Model of two parts and a wedge, a weld and a value that point at them, and a script. */
function smallPlace(format: "binary" | "xml"): Uint8Array {
	let bytes = format === "binary" ? blankPlaceBytes() : utf8.encode(blankPlaceXml());
	for (const [parent, className, name] of [
		["Workspace", "Model", "Hut"],
		["Workspace/Hut", "Part", "Wall"],
		["Workspace/Hut", "WedgePart", "Roof"],
		["Workspace/Hut/Wall", "WeldConstraint", "Weld"],
		["Workspace", "ObjectValue", "Watcher"],
		["Workspace/Hut", "Script", "Run"],
	]) {
		const change: InstanceChange = {
			kind: "add",
			parent: find(bytes, parent).inst.ref as number | string,
			className,
			name,
		};
		bytes = changeInstances(bytes, change).bytes;
	}
	const point = (from: string, prop: string, to: string) => {
		const { doc, inst } = find(bytes, from);
		const target = doc.instances.find((i) => pathOf(i).join("/") === to);
		bytes = writeProperty(bytes, doc, inst, prop, target);
	};
	point("Workspace/Hut/Wall/Weld", "Part0Internal", "Workspace/Hut/Wall");
	point("Workspace/Hut/Wall/Weld", "Part1Internal", "Workspace/Hut/Roof");
	point("Workspace/Watcher", "Value", "Workspace/Hut");
	return bytes;
}

/** Every value of every instance but those in `without`, references by path: what a place holds, to compare. */
function whole(bytes: Uint8Array, without = "") {
	const doc = readRbx(bytes);
	if (doc.format === "binary")
		expect(new Set(doc.instances.map((i) => i.ref))).toEqual(new Set(doc.instances.keys()));
	const said = (inst: RbxInstance) => pathOf(inst).join("/");
	return Object.fromEntries(
		[...walk(doc.roots)]
			.filter((inst) => !without || !`${said(inst)}/`.startsWith(`${without}/`))
			.map((inst, i) => [
				`${i} ${said(inst)}`,
				Object.fromEntries(
					[...inst.props].map(([name, prop]) => [
						name,
						JSON.stringify(encodeRaw(prop.value, said as never)),
					]),
				),
			]),
	);
}

const insert = (bytes: Uint8Array, tree: RbxInstance) =>
	changeInstances(bytes, {
		kind: "restore",
		parent: find(bytes, "Workspace").inst.ref as number | string,
		tree,
		fresh: true,
	});

const read = (model: RbxInstance): FlowMade => {
	const made = readFlow(model);
	if (!made || "problem" in made) throw new Error(made?.problem ?? "no recipe");
	return made;
};

/** The parts of a Model against the pieces of a shape: each where it is, as it is turned, its size and its colour. */
function matches(model: RbxInstance, f: FlowShape, near = 1e-6): void {
	const out = new PieceWriter();
	writeShape(f, out);
	expect(model.children).toHaveLength(out.count);
	const kinds = ["Part", "WedgePart", "Part", "Part"];
	const shapes = [1, undefined, 2, 0];
	model.children.forEach((part, k) => {
		const row = out.data.subarray(k * PIECE_STRIDE, (k + 1) * PIECE_STRIDE);
		const form = out.kinds[k] & 3;
		if (part.className !== kinds[form]) throw new Error(`piece ${k} is a ${part.className}`);
		const value = (prop: string) => part.props.get(prop)?.value;
		if (form !== 1 && value("shape") !== shapes[form]) throw new Error(`piece ${k}'s shape`);
		const at = value("CFrame") as CFrameValue;
		const now = [
			...at.position,
			...[0, 1, 2].flatMap((axis) => [0, 1, 2].map((i) => at.rotation[i * 3 + axis])),
			...(value("size") as number[]),
			...(value("Color3uint8") as number[]).map((v) => v / 255),
		];
		const was = [...row.subarray(9, 12), ...row.subarray(0, 9), ...row.subarray(12, 18)];
		now.forEach((v, i) => {
			const most = i >= 15 ? 0.5 / 255 + 1e-6 : i < 3 ? near * 100 : near;
			if (Math.abs(v - was[i]) > most) throw new Error(`piece ${k}: ${v} is not ${was[i]}`);
		});
		if (value("Anchored") !== true || value("Material") !== 272) throw new Error(`piece ${k}`);
	});
}

const placed = <F extends FlowShape>(f: F): F =>
	fitted(tidy(moveShape(spinShape(f, [1, 3, 0.4], 50, [0, 0, 0]), [120.5, 14, -87.25])));

const SHAPES: [string, FlowShape][] = [
	["a path", placed(somePath(4))],
	["rings, with curves and colours", placed(varied(someRings(6), 6))],
	["a rope tied round, of three strands", placed(someLoop(7, { shape: "round", strands: 3 }))],
	["beads", fitted(tidy(someLoop(2, { shape: "bead", locks: 1 })))],
	["fins", placed(somePath(3, { shape: "fin" }))],
	["a wave as they are made now", placed(someBreaker(5, { detail: 0.7 }))],
	["a wave, seen through", placed(someWave(4, { transparency: 0.35 }))],
	["a fall and where it lands", placed(someFall(5))],
	["a wake", placed(someWake())],
	["a patch of swell", placed(someSwell(6))],
	[
		"blocks",
		tidy({
			type: "blocks",
			blocks: [
				{ p: [0, 3, 0], s: [1, 2, 3], c: "#336699", a: 20 },
				{ p: [0, 5, 0], s: [2, 1, 1], c: "#ffffff" },
			],
		}),
	],
];

describe.each(["binary", "xml"] as const)("a shape made in a %s place", (format) => {
	const start = smallPlace(format);

	it.each(SHAPES)("is one Model of the pieces shown, and its recipe: %s", (_, f) => {
		const { bytes } = insert(start, flowModel(f, "Shape 1"));
		const { inst: model } = find(bytes, "Workspace/Shape 1");
		expect(model.className).toBe("Model");
		matches(model, f);
		const made = read(model);
		expect(made).toMatchObject({ same: true, changes: [], remakes: true });
		// The recipe is as it was, and its pieces are where they are.
		expect({ ...made.shape, o: undefined, r: undefined }).toEqual({
			...f,
			o: undefined,
			r: undefined,
		});
		matches(model, made.shape, 2e-5);
	});

	it("leaves everything else as it was, and undo takes it all out", () => {
		const { bytes, ref } = insert(start, flowModel(SHAPES[1][1], "Shape 1"));
		const was = whole(start);
		const back = changeInstances(bytes, { kind: "delete", target: ref as number | string }).bytes;
		for (const now of [whole(bytes, "Workspace/Shape 1"), whole(back)]) {
			expect(Object.keys(now)).toEqual(Object.keys(was));
			for (const [name, props] of Object.entries(was)) {
				expect(now[name]).toMatchObject(props);
				// A binary place keeps one column for each property of a class. One it did not have holds, for the
				// parts it had, what they start with, which is what the file meant by leaving it out.
				for (const key of Object.keys(now[name]).filter((k) => !(k in props)))
					expect([key, now[name][key]]).toEqual([key, { Material: "256", shape: "1" }[key]]);
			}
		}
	});

	it("goes out as a .rbxm and into another place, and still opens", () => {
		for (const [, f] of SHAPES) {
			const { bytes } = insert(start, flowModel(f, "Shape 1"));
			const file = writeModel([find(bytes, "Workspace/Shape 1").inst]);
			const { tree, leftOut } = readModel(file, "Shape.rbxm", format);
			expect(leftOut).toEqual([]);
			expect(read(tree).same).toBe(true);
			const other = insert(smallPlace(format), tree).bytes;
			const { inst: model } = find(other, "Workspace/Shape 1");
			matches(model, f);
			expect(read(model)).toMatchObject({ same: true, remakes: true });
		}
	}, 30_000);

	it("puts several in one Folder, each a Model with a recipe of its own", () => {
		const tree = flowTree([SHAPES[0][1], SHAPES[2][1], SHAPES[4][1]]);
		const { bytes } = insert(start, tree);
		const { inst: folder } = find(bytes, "Workspace/Shapes");
		expect(folder.className).toBe("Folder");
		expect(folder.children.map((m) => m.name)).toEqual(["Path 1", "Path 2", "Path 3"]);
		for (const model of folder.children) expect(read(model).same).toBe(true);
	});
});

describe("a Model with a recipe", () => {
	const f = SHAPES[1][1];
	/** The Model as a place has it, with every value a fresh part has. */
	const fresh = (shape: FlowShape = f) =>
		find(insert(smallPlace("binary"), flowModel(shape, "Rings 1")).bytes, "Workspace/Rings 1").inst;
	const part = (model: RbxInstance, i: number) => model.children[i];
	const set = (inst: RbxInstance, prop: string, value: unknown) => {
		const was = inst.props.get(prop);
		if (!was) throw new Error(`no ${prop}`);
		inst.props.set(prop, { type: was.type, value });
	};
	const frameOf = (inst: RbxInstance) => inst.props.get("CFrame")?.value as CFrameValue;
	const by: CFrameValue = {
		position: [812.3, -40, 1500.7],
		rotation: [0.36, 0.48, -0.8, -0.8, 0.6, 0, 0.48, 0.64, 0.6],
	};
	const round = (frame: CFrameValue): CFrameValue => ({
		position: frame.position.map(Math.fround) as CFrameValue["position"],
		rotation: frame.rotation.map(Math.fround),
	});

	it("is still the same one moved and turned as a whole", () => {
		for (const [, shape] of SHAPES) {
			const model = fresh(shape);
			for (const inst of model.children)
				set(inst, "CFrame", round(composeFrame(by, frameOf(inst))));
			const pivot = model.props.get("WorldPivotData")?.value as CFrameValue;
			// Its pivot goes with it, as Studio and Roswaal move one; and where it does not, the pieces say where it is.
			for (const moved of [round(composeFrame(by, pivot)), pivot, null]) {
				set(model, "WorldPivotData", moved);
				const made = read(model);
				expect(made).toMatchObject({ same: true, remakes: true });
				matches(model, made.shape, 5e-5);
			}
		}
	});
	it("is still the same one scaled as a whole, and its recipe is scaled with it", () => {
		const shape = tidy(moveShape(someRings(9, { skin: "loose", close: false }), [10, 5, 3]));
		const model = fresh(shape);
		const pivot = (model.props.get("WorldPivotData")?.value as CFrameValue).position;
		for (const inst of model.children) {
			const { position, rotation } = frameOf(inst);
			const at = position.map((v, i) => Math.fround(pivot[i] + (v - pivot[i]) * 1.5));
			set(inst, "CFrame", { position: at, rotation });
			set(
				inst,
				"size",
				(inst.props.get("size")?.value as number[]).map((v) => Math.fround(v * 1.5)),
			);
		}
		set(model, "ScaleFactor", 1.5);
		const made = read(model);
		expect(made.same).toBe(true);
		const pieces = shapePieces(made.shape);
		expect(pieces).toHaveLength(model.children.length);
		pieces.forEach((q, i) => {
			const { position } = frameOf(part(model, i));
			for (let k = 0; k < 3; k++) expect(Math.abs(q.p[k] - position[k])).toBeLessThan(0.05);
		});
	});
	it("says what was changed by hand", () => {
		const changed = (change: (model: RbxInstance) => void) => {
			const model = fresh();
			change(model);
			const made = read(model);
			expect(made.same).toBe(false);
			return made.changes;
		};
		expect(
			changed((m) => {
				const { position, rotation } = frameOf(part(m, 3));
				set(part(m, 3), "CFrame", {
					position: [position[0] + 0.5, position[1], position[2]],
					rotation,
				});
			}),
		).toEqual(["1 piece moved"]);
		expect(changed((m) => set(part(m, 0), "size", [9, 9, 9]))).toEqual(["1 piece resized"]);
		expect(
			changed((m) => {
				set(part(m, 1), "Color3uint8", [1, 2, 3]);
				set(part(m, 2), "Color3uint8", [1, 2, 3]);
			}),
		).toEqual(["2 pieces recoloured"]);
		expect(changed((m) => m.children.splice(4, 2))).toEqual(["2 pieces fewer than were made"]);
		expect(changed((m) => set(part(m, 5), "Material", 512))).toEqual([
			"1 piece with another material",
		]);
		// Listed in another order they are the same pieces, and one of them moved is one.
		const again = fresh();
		again.children.reverse();
		expect(read(again).same).toBe(true);
		// What was put in it, or in one of its pieces, is kept, and is no change to it.
		const script = (m: RbxInstance): RbxInstance => ({ ...m, className: "Script", children: [] });
		const added = fresh();
		part(added, 2).children.push(script(added));
		added.children.push(script(added));
		expect(read(added)).toMatchObject({ same: true, own: [{ className: "Script" }] });
	});
	it("is the same one however far out in the world it is made", () => {
		for (const [, shape] of SHAPES)
			for (const far of [1000, 9000, 60_000]) {
				const there = tidy(moveShape(shape, [far, 0, -far]));
				expect(read(fresh(there))).toMatchObject({ same: true, remakes: true, shape: there });
			}
	});
	it("tells a person's own parts from its pieces", () => {
		const model = fresh();
		const n = model.children.length;
		const copy = (of: RbxInstance, name: string, props: Record<string, unknown>): RbxInstance => {
			const inst = { ...of, name, props: new Map(of.props), children: [] };
			for (const [prop, value] of Object.entries(props)) set(inst, prop, value);
			return inst;
		};
		const away = { position: [900, 5, 5], rotation: frameOf(part(model, 1)).rotation };
		// One of its plates copied and moved off, one copied where it is, and a part of another name.
		const own = [
			copy(part(model, 1), part(model, 1).name, { CFrame: away }),
			copy(part(model, 2), part(model, 2).name, {}),
			copy(part(model, 3), "Lamp", { size: [1, 1, 1] }),
		];
		model.children.push(...own);
		const made = read(model);
		expect(made).toMatchObject({ same: true, changes: [] });
		expect(made.own).toHaveLength(3);
		expect(made.own.every((inst, i) => inst === own[i])).toBe(true);
		expect(made.pieces).toHaveLength(n);
		// One gone, and the copy moved off is taken for it.
		model.children.splice(1, 1);
		expect(read(model).changes).toEqual(["1 piece moved"]);
		// Renamed where it is, a piece still.
		const named = fresh();
		part(named, 4).name = "Mine";
		expect(read(named).changes).toEqual(["1 piece renamed"]);
	});
	it("has how every piece collides, as made or as set of all of them since", () => {
		const model = fresh();
		expect(read(model).collide).toBe(true);
		const through = (inst: RbxInstance) =>
			inst.props.set("CanCollide", { type: "Bool", value: false });
		through(part(model, 0));
		expect(read(model)).toMatchObject({
			same: false,
			collide: true,
			changes: ["1 piece with CanCollide off"],
		});
		for (const inst of model.children) through(inst);
		expect(read(model)).toMatchObject({ same: true, collide: false, changes: [] });
	});
	it("is scaled as its pieces are where the Model does not say", () => {
		const shape = tidy(moveShape(someRings(9, { skin: "loose", close: false }), [10, 5, 3]));
		const model = fresh(shape);
		const about = [30, 0, -7];
		// As a place scaled by Roswaal 1.0 has it: without the factor.
		for (const { inst, stored, value } of scaledBy([model], about, 1.6).filter(
			(w) => w.stored !== "ScaleFactor",
		))
			set(
				inst,
				stored,
				Array.isArray(value) ? value.map(Math.fround) : round(value as CFrameValue),
			);
		const made = read(model);
		expect(made).toMatchObject({ same: true, changes: [] });
		const pieces = shapePieces(made.shape);
		expect(pieces).toHaveLength(model.children.length);
		pieces.forEach((q, i) => {
			const { position } = frameOf(part(model, i));
			for (let k = 0; k < 3; k++) expect(Math.abs(q.p[k] - position[k])).toBeLessThan(0.05);
		});
	});
	it("is none where the attribute is gone, and one it cannot read is said to be", () => {
		const model = fresh();
		expect(isFlowModel(model)).toBe(true);
		const kept = recipeOf(model);
		set(model, "AttributesSerialize", new Uint8Array(0));
		expect(isFlowModel(model)).toBe(false);
		expect(readFlow(model)).toBeNull();
		const held = unpackRecipe(new TextDecoder().decode(kept));
		for (const [change, why] of [
			[{ v: 9 }, /newer/],
			[{ type: "cubes" }, /not one Roswaal knows/],
			[{ print: undefined }, /not whole/],
		] as const) {
			// As JSON, which the first ones were.
			const text = utf8.encode(JSON.stringify({ ...held, ...change }));
			const value = new Uint8Array(4 + text.length);
			new DataView(value.buffer).setUint32(0, text.length, true);
			value.set(text, 4);
			const entry = { name: FLOW_ATTRIBUTE, type: 0x02, value };
			set(model, "AttributesSerialize", encodeAttributes([entry]));
			expect(readFlow(model)).toEqual({ problem: expect.stringMatching(why) });
		}
	});
	it("is not made of nothing, nor of more pieces than one shape has: how many shapes there are is not counted", () => {
		const point = { p: [1, 1, 1] as [number, number, number] };
		expect(() => flowModel(tidy({ ...somePath(1), pts: [point, point] }), "Path 1")).toThrow(
			/no pieces/,
		);
		const many = someRings(3, { sides: 48, rows: 60, turn: 170 });
		expect(() => flowModel(many, "Rings 1")).toThrow(/one shape has 4,000 at most/);
		const half = someRings(3, { sides: 24, rows: 24, skin: "loose", close: false });
		const n = shapePieces(half).length;
		expect(n).toBeLessThan(FLOW_MOST);
		const several = Math.ceil(FLOW_MOST / n) + 1;
		expect(flowTree(Array(several).fill(half)).children).toHaveLength(several);
		expect(flowName(half, ["Rings 1", "Rings 2"])).toBe("Rings 3");
	});
	it("keeps its recipe short", () => {
		for (const [, shape] of SHAPES) {
			const blob = flowModel(shape, "Shape").props.get("AttributesSerialize")?.value as Uint8Array;
			expect(blob.length).toBeLessThan(6000);
		}
	});
});
