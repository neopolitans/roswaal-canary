/**
 * The pieces of a shape as an undo keeps them (rawPieces.ts): what comes back
 * is what was there, value by value and in the same order, and it is small
 * enough for a touch device to keep many.
 */

import { describe, expect, it } from "vitest";
import { STEPS_BUDGET_SMALL } from "../src/app/placeHistory.js";
import type { FlowShape } from "../src/core/flow/recipe.js";
import { shapePieces } from "../src/core/flow/shape.js";
import { moveShape, spinShape } from "../src/core/flow/transform.js";
import { blankPlaceBytes, blankPlaceXml } from "../src/core/rbx/blankPlace.js";
import { exactly } from "../src/core/rbx/compare.js";
import { type CFrameValue, type RbxInstance, walk } from "../src/core/rbx/dom.js";
import { framesOf, movedBy, scaledBy } from "../src/core/rbx/frames.js";
import { readRbx } from "../src/core/rbx/index.js";
import { FLOW_MOST, flowModel } from "../src/core/rbx/instanceFlow.js";
import { changeInstances } from "../src/core/rbx/instances.js";
import { packPieces, unpackPieces } from "../src/core/rbx/rawPieces.js";
import { decodeTree, encodeTree } from "../src/core/rbx/rawValue.js";
import { someLoop, somePath, someRings, tidy, varied } from "./flowshapes.js";

const FORMATS = ["binary", "xml"] as const;
const placed = <F extends FlowShape>(f: F): F =>
	tidy(moveShape(spinShape(f, [1, 3, 0.4], 50, [0, 0, 0]), [1120.5, 14, -87.25]));

/** The Model of `f` as a place reads back with it in. */
function made(f: FlowShape, format: (typeof FORMATS)[number], collide = true): RbxInstance {
	const start = format === "binary" ? blankPlaceBytes() : new TextEncoder().encode(blankPlaceXml());
	const parent = readRbx(start).instances.find((i) => i.className === "Workspace")?.ref;
	const { bytes } = changeInstances(start, {
		kind: "restore",
		fresh: true,
		parent: parent as number,
		tree: flowModel(f, "Shape", collide),
	});
	return readRbx(bytes).instances.find((i) => i.name === "Shape") as RbxInstance;
}

/** What is not the same in two trees, a reference by where in its own tree it points; nothing where they are one. */
function unlike(a: RbxInstance, b: RbxInstance): string | undefined {
	const [p, q] = [[...walk([a])], [...walk([b])]];
	if (p.length !== q.length) return `${p.length} instances, and ${q.length}`;
	const same = (x: object, y: object) =>
		p.indexOf(x as RbxInstance) === q.indexOf(y as RbxInstance);
	for (let i = 0; i < p.length; i++) {
		const [x, y] = [p[i], q[i]];
		const what = `${i} ${x.name}`;
		if (x.className !== y.className || x.name !== y.name) return what;
		if (x.children.length !== y.children.length) return what;
		if ([...x.props.keys()].join() !== [...y.props.keys()].join()) return what;
		for (const [key, prop] of x.props) {
			const other = y.props.get(key);
			if (other?.type !== prop.type || !exactly(prop.value, other.value, same))
				return `${what}.${key}`;
		}
	}
	return undefined;
}

/** `model` there and back as JSON: the characters it took. */
function crossed(model: RbxInstance): number {
	const text = JSON.stringify(encodeTree(model, () => undefined, packPieces));
	const back = decodeTree(JSON.parse(text), () => null, unpackPieces);
	expect(unlike(model, back)).toBeUndefined();
	return text.length;
}
const plain = (model: RbxInstance) => JSON.stringify(encodeTree(model, () => undefined)).length;

const set = (inst: RbxInstance, prop: string, value: unknown) =>
	inst.props.set(prop, { type: inst.props.get(prop)?.type ?? "Bool", value });
const rounded = (value: unknown, near: (v: number) => number) =>
	typeof value === "number"
		? near(value)
		: Array.isArray(value)
			? value.map(near)
			: {
					position: (value as CFrameValue).position.map(near),
					rotation: (value as CFrameValue).rotation.map(near),
				};

const SHAPES: [string, FlowShape][] = [
	["a path", placed(somePath(4))],
	["rings", placed(varied(someRings(6), 6))],
	["rings where they were drawn, square to the world", someRings(3)],
	["a rope", placed(someLoop(7, { shape: "round", strands: 3 }))],
	["fins", placed(somePath(3, { shape: "fin" }))],
];

describe.each(FORMATS)("the pieces of a shape in a %s place", (format) => {
	it.each(SHAPES)("untouched are the recipe: %s", (_, f) => {
		const model = made(f, format);
		const size = crossed(model);
		expect(model.children.length).toBeGreaterThan(20);
		// The Model itself, the recipe twice, and a column for each property: no more with more pieces.
		expect(size).toBeLessThan(25_000);
		expect(plain(model) / size).toBeGreaterThan(model.children.length / 12);
	});

	it("walked through, or edited here and there, are the recipe and what was edited", () => {
		const model = made(SHAPES[1][1], format, false);
		const clean = crossed(model);
		const { children } = model;
		set(children[0], "Color3uint8", [1, 2, 3]);
		set(children[5], "CFrame", { position: [1, 2, 3], rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1] });
		set(children[7], "Material", 512);
		children[9].name = "Mine";
		set(children[9], "Name", new TextEncoder().encode("Mine"));
		expect(crossed(model) - clean).toBeLessThan(1000);
		// One gone, and those after it are still theirs.
		children.splice(12, 1);
		expect(crossed(model) - clean).toBeLessThan(model.children.length * 8 + 1000);
	});

	it("moved or scaled as a whole are their numbers", () => {
		const near = format === "binary" ? Math.fround : (v: number) => Number(v.toFixed(4));
		const model = made(SHAPES[0][1], format);
		const by: CFrameValue = {
			position: [812.3, -40, 1500.7],
			rotation: [0.36, 0.48, -0.8, -0.8, 0.6, 0, 0.48, 0.64, 0.6],
		};
		for (const { inst, stored, value } of movedBy(framesOf([model]), by))
			set(inst, stored, rounded(value, near));
		const n = model.children.length;
		expect(crossed(model)).toBeLessThan(25_000 + n * 66);
		for (const { inst, stored, value } of scaledBy([model], [0, 0, 0], 1.7))
			set(inst, stored, rounded(value, near));
		expect(crossed(model)).toBeLessThan(25_000 + n * 84);
	});

	it("scaled until the recipe makes more pieces or fewer are kept whole", () => {
		const near = format === "binary" ? Math.fround : (v: number) => Number(v.toFixed(4));
		for (const [, f] of SHAPES)
			for (const factor of [0.13, 0.71, 1.9]) {
				const model = made(f, format);
				for (const { inst, stored, value } of scaledBy([model], [3, 2, 1], factor))
					set(inst, stored, rounded(value, near));
				crossed(model);
			}
	});

	it("with other things among them and in them come back too", () => {
		const model = made(SHAPES[3][1], format);
		const light = (parent: RbxInstance): RbxInstance => ({
			className: "PointLight",
			name: "Glow",
			parent,
			children: [],
			props: new Map([
				["Name", { type: "String", value: new TextEncoder().encode("Glow") }],
				["At", { type: "Ref", value: model.children[2] }],
			]),
			service: false,
		});
		model.children[20].children.push(light(model.children[20]));
		model.children.splice(40, 0, light(model));
		model.children.reverse();
		expect(crossed(model)).toBeLessThan(plain(model) / 8);
	});
});

it("a shape of 4,000 pieces takes a small part of what a touch device keeps", () => {
	// As many rows as there is room for, whatever a row comes to: the geometry may be changed.
	const tall = (rows: number) =>
		tidy({ ...someRings(1), s: { ...someRings(1).s, sides: 30, rows, fold: 0, close: false } });
	let f = tall(10);
	for (let rows = 11; shapePieces(tall(rows)).length <= FLOW_MOST; rows++) f = tall(rows);
	const n = shapePieces(f).length;
	expect(n).toBeGreaterThan(FLOW_MOST * 0.85);
	const model = made(f, "binary");
	expect(plain(model)).toBeGreaterThan(STEPS_BUDGET_SMALL / 3);
	expect(crossed(model)).toBeLessThan(STEPS_BUDGET_SMALL / 500);
	for (const { inst, stored, value } of movedBy(framesOf([model]), {
		position: [0.1, 0.2, 0.3],
		rotation: [0.6, 0, 0.8, 0, 1, 0, -0.8, 0, 0.6],
	}))
		set(inst, stored, rounded(value, Math.fround));
	expect(crossed(model)).toBeLessThan(STEPS_BUDGET_SMALL / 40);
});

it("refuses an entry this Roswaal would shape otherwise, or that is not one", () => {
	const items = encodeTree(made(SHAPES[0][1], "binary"), () => undefined, packPieces);
	const wrong = (change: object) =>
		decodeTree([items[0], { ...items[1], ...change }], () => null, unpackPieces);
	expect(() => wrong({ sum: 1 })).toThrow(/differently/);
	expect(() => wrong({ run: 1e9 })).toThrow(/how many/);
	expect(() => wrong({ run: 0 })).toThrow(/how many/);
	expect(() => wrong({ run: 12 })).toThrow();
	expect(() => wrong({ numbers: [1e6] })).toThrow(/piece/);
	expect(() => wrong({ classes: [] })).toThrow(/classes/);
	expect(() => wrong({ shape: { type: "path" } })).toThrow();
	expect(() => wrong({ parent: 7 })).toThrow(/parent/);
});
