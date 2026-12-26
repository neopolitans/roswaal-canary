/**
 * A shape of the flow tools as instances, and back.
 *
 * Each shape is one Model of anchored parts, its pivot at the middle of its
 * foot and turned as the shape is. The Model keeps the recipe it was made
 * from as one string attribute, its points measured in the shape's own space,
 * so that a Model moved or turned as a whole still has a recipe that fits.
 * Beside it is a print of the parts as they were made: how many of each, and
 * sums of where they are, how they are turned, their sizes and colours. A
 * Model whose parts no longer come to it was changed by hand since.
 *
 * The tree goes into a place as a model's does, a `restore` with `fresh`
 * (`instances.ts`), so nothing here writes a file.
 */

import {
	BALL,
	BLOCK,
	CYLINDER,
	FORM,
	LINING,
	PIECE_COLOUR,
	PIECE_MIDDLE,
	PIECE_SIZE,
	PIECE_STRIDE,
	PieceWriter,
	WEDGE,
} from "../flow/pieces.js";
import { type FlowShape, readRecipe, type Vec, writeRecipe } from "../flow/recipe.js";
import { writeShape } from "../flow/shape.js";
import { outOf, shapeAxes, shapeFoot, sizeShape } from "../flow/transform.js";
import { isSubclassOf } from "../roblox.js";
import { attributeEntries, encodeAttributes } from "./attributes.js";
import { type CFrameValue, type Prop, RbxError, type RbxInstance, walk } from "./dom.js";
import { nextFreeName } from "./instanceRules.js";

/** The attribute a Model made from a recipe keeps it in. */
export const FLOW_ATTRIBUTE = "RoswaalFlow";
/** Pieces made at once, at most. */
export const FLOW_MOST = 4000;

const utf8 = new TextEncoder();
const fromUtf8 = new TextDecoder();
const bool = (value: boolean): Prop => ({ type: "Bool", value });
const token = (value: number): Prop => ({ type: "Enum", value });

/** Enum.Material.SmoothPlastic, Enum.SurfaceType.Smooth, and Enum.PartType's three. */
const SMOOTH_PLASTIC = 272;
const SMOOTH = token(0);
const PART_TYPE: Readonly<Record<number, Prop>> = {
	[BLOCK]: token(1),
	[CYLINDER]: token(2),
	[BALL]: token(0),
};
/** What every piece is made with. Each is one object, as nothing changes a value in place. */
const MADE: readonly (readonly [string, Prop])[] = [
	["Anchored", bool(true)],
	["Material", token(SMOOTH_PLASTIC)],
	["TopSurface", SMOOTH],
	["BottomSurface", SMOOTH],
];

/** What a remake would put back to how it was made, and what a person calls it otherwise. */
const KEPT: readonly (readonly [prop: string, made: unknown, words: string])[] = [
	["Material", SMOOTH_PLASTIC, "another material"],
	["Transparency", 0, "another transparency"],
	["Reflectance", 0, "another reflectance"],
	["Anchored", true, "Anchored off"],
	["CanCollide", true, "CanCollide off"],
	["CastShadow", true, "CastShadow off"],
];

/** The parts of a Model as they were made. Every sum is in the Model's own space. */
interface Print {
	/** How many blocks, wedges, cylinders and balls. */
	n: number[];
	/** Their middles, and the squares of how far out those are. */
	p: number[];
	/** Their X axes, then their Y axes. */
	r: number[];
	s: number[];
	/** Red, green and blue, 0 to 255. */
	c: number[];
}

/** A part as a print and a comparison take it, in the Model's own space. */
interface Laid {
	form: number;
	p: Vec;
	x: Vec;
	y: Vec;
	s: Vec;
	c: Vec;
}

const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const three = (f: (i: number) => number): Vec => [f(0), f(1), f(2)];
/** The column `i` of a frame's rotation: one of its axes. */
const axisOf = (frame: CFrameValue, i: number): Vec => three((j) => frame.rotation[j * 3 + i]);
const dye = (v: number) => Math.min(255, Math.max(0, Math.round(v * 255)));

const formOf = (inst: RbxInstance): number => {
	if (inst.className === "WedgePart") return WEDGE;
	const shape = inst.props.get("shape")?.value;
	return shape === 0 ? BALL : shape === 2 ? CYLINDER : BLOCK;
};

/** A part seen from `frame`, `by` times smaller; null for one the file says too little of. */
function laidOf(inst: RbxInstance, frame: CFrameValue, by: number): Laid | null {
	const at = inst.props.get("CFrame")?.value as CFrameValue | undefined;
	const size = (inst.props.get("size") ?? inst.props.get("Size"))?.value as number[] | undefined;
	const colour = inst.props.get("Color3uint8")?.value as number[] | undefined;
	if (!at?.rotation || size?.length !== 3) return null;
	const axes = [0, 1, 2].map((i) => axisOf(frame, i));
	const own = (v: Vec): Vec => three((i) => dot(v, axes[i]));
	const off = own(three((i) => at.position[i] - frame.position[i]));
	return {
		form: formOf(inst),
		p: three((i) => off[i] / by),
		x: own(axisOf(at, 0)),
		y: own(axisOf(at, 1)),
		s: three((i) => size[i] / by),
		c: three((i) => colour?.[i] ?? 0),
	};
}

/** The pieces in `out`, laid out from `base` of the space they are in. */
function laidFrom(out: PieceWriter, base: Vec): Laid[] {
	const { data, kinds, count } = out;
	return Array.from({ length: count }, (_, k) => {
		const at = k * PIECE_STRIDE;
		return {
			form: kinds[k] & FORM,
			p: three((i) => data[at + PIECE_MIDDLE + i] - base[i]),
			x: three((i) => data[at + i]),
			y: three((i) => data[at + 3 + i]),
			s: three((i) => data[at + PIECE_SIZE + i]),
			c: three((i) => dye(data[at + PIECE_COLOUR + i])),
		};
	});
}

function printOf(parts: readonly Laid[]): Print {
	const print: Print = {
		n: [0, 0, 0, 0],
		p: [0, 0, 0, 0],
		r: [0, 0, 0, 0, 0, 0],
		s: [0, 0, 0],
		c: [0, 0, 0],
	};
	for (const part of parts) {
		print.n[part.form]++;
		print.p[3] += dot(part.p, part.p);
		for (let i = 0; i < 3; i++) {
			print.p[i] += part.p[i];
			print.r[i] += part.x[i];
			print.r[3 + i] += part.y[i];
			print.s[i] += part.s[i];
			print.c[i] += part.c[i];
		}
	}
	const short = (list: number[]) => list.map((v) => Math.round(v * 1000) / 1000 || 0);
	return { n: print.n, p: short(print.p), r: short(print.r), s: short(print.s), c: print.c };
}

/**
 * How far off a number of a place may be from what it was made as: a place
 * keeps 32 bits of each, so the further from the world's middle the coarser.
 */
const coarse = (far: number) => 1e-6 + far * 1.2e-7;

/** Whether two prints are of the same parts, `far` the furthest of them from the world's middle. */
function samePrint(a: Print, b: Print, far: number): boolean {
	const n = a.n.reduce((sum, v) => sum + v, 0);
	const each = coarse(far);
	const near = (x: readonly number[], y: readonly number[], by: number) =>
		x.length === y.length && x.every((v, i) => Math.abs(v - y[i]) <= by);
	const out = Math.sqrt(Math.max(a.p[3], b.p[3]) / Math.max(1, n));
	return (
		near(a.n, b.n, 0) &&
		near(a.c, b.c, 0) &&
		near(a.s, b.s, 0.01 + n * 0.0001) &&
		near(a.r, b.r, 0.01 + n * 0.0001) &&
		near(a.p.slice(0, 3), b.p.slice(0, 3), 0.01 + n * each) &&
		near(a.p.slice(3), b.p.slice(3), 0.02 + n * each * 4 * Math.max(1, out))
	);
}

/** `f`'s pieces, or a refusal where there are none or more than are made at once. */
function piecesOf(f: FlowShape): PieceWriter {
	const out = new PieceWriter(512, FLOW_MOST);
	writeShape(f, out);
	if (out.wanted === 0) throw new RbxError("There is nothing to make: the shape has no pieces");
	if (out.wanted > FLOW_MOST)
		throw new RbxError(
			`That is ${out.wanted.toLocaleString("en-GB")} pieces: ${FLOW_MOST.toLocaleString("en-GB")} are made at once, at most`,
		);
	return out;
}

const still = <F extends FlowShape>(f: F): F => ({ ...f, o: undefined, r: undefined });
const f32 = (v: number) => Math.fround(v) || 0;

function made(
	className: string,
	name: string,
	parent: RbxInstance | null,
	props: Iterable<readonly [string, Prop]>,
): RbxInstance {
	const inst: RbxInstance = {
		className,
		name,
		parent,
		children: [],
		props: new Map([["Name", { type: "String", value: utf8.encode(name) }], ...props]),
		service: false,
		ref: undefined,
	};
	parent?.children.push(inst);
	return inst;
}

/** What a piece is called: what it is of, or what it does there. */
function pieceName(f: FlowShape, kind: number): string {
	if (kind & LINING) return "Lining";
	if (f.type === "blocks") return "Block";
	const shape = f.type === "path" ? f.s.shape : "plate";
	if (shape === "plate") return (kind & FORM) === WEDGE ? "Wedge" : "Plate";
	if (shape === "round" && (kind & FORM) === BALL) return "Bend";
	return `${shape[0].toUpperCase()}${shape.slice(1)}`;
}

/** The name a shape's Model takes among `siblings`: "Path 1", "Rings 2". */
export const flowName = (f: FlowShape, siblings: Iterable<string>): string =>
	nextFreeName(`${{ path: "Path", rings: "Rings", blocks: "Blocks" }[f.type]} 1`, siblings);

/**
 * The Model `given` makes, to be put in a place by a `restore` that is
 * `fresh`. Its recipe is rounded first, so the parts are those a preview of
 * the rounded recipe shows. Throws for a shape that cannot be made.
 */
export function flowModel(given: FlowShape, name: string): RbxInstance {
	const { shape: f, problem } = readRecipe(given);
	if (!f) throw new RbxError(problem);
	const pieces = piecesOf(f);
	const base = shapeFoot(f).map((v) => Math.round(v * 1000) / 1000 || 0) as Vec;
	const axes = shapeAxes(f);
	const pivot: CFrameValue = {
		position: outOf(f, base).map(f32) as Vec,
		rotation: [0, 1, 2].flatMap((row) => axes.map((axis) => f32(axis[row]))),
	};
	const model = made("Model", name, null, [
		["WorldPivotData", { type: "OptionalCFrame", value: pivot }],
	]);
	const { data, kinds, count } = pieces;
	const names = new Map<number, string>();
	for (let k = 0; k < count; k++) {
		const at = k * PIECE_STRIDE;
		const kind = kinds[k];
		const form = kind & FORM;
		if (!names.has(kind)) names.set(kind, pieceName(f, kind));
		const frame: CFrameValue = {
			position: three((i) => data[at + PIECE_MIDDLE + i] || 0),
			// Its axes are the columns.
			rotation: [0, 1, 2].flatMap((row) => [0, 3, 6].map((axis) => data[at + axis + row] || 0)),
		};
		const part = made(form === WEDGE ? "WedgePart" : "Part", names.get(kind) as string, model, [
			...MADE,
			["CFrame", { type: "CFrame", value: frame }],
			["size", { type: "Vector3", value: three((i) => data[at + PIECE_SIZE + i]) }],
			[
				"Color3uint8",
				{ type: "Color3uint8", value: three((i) => dye(data[at + PIECE_COLOUR + i])) },
			],
		]);
		if (form !== WEDGE) part.props.set("shape", PART_TYPE[form]);
	}
	const { o: _o, r: _r, ...own } = f;
	const print = printOf(model.children.map((part) => laidOf(part, pivot, 1) as Laid));
	const text = utf8.encode(
		JSON.stringify({ ...JSON.parse(writeRecipe(own as FlowShape)), base, print }),
	);
	const value = new Uint8Array(4 + text.length);
	new DataView(value.buffer).setUint32(0, text.length, true);
	value.set(text, 4);
	model.props.set("AttributesSerialize", {
		type: "String",
		value: encodeAttributes([{ name: FLOW_ATTRIBUTE, type: 0x02, value }]),
	});
	return model;
}

/**
 * Several shapes made together: each a Model of its own, in one Folder where
 * there is more than one. `siblings` are the names already where it goes.
 */
export function flowTree(shapes: readonly FlowShape[], siblings: Iterable<string>): RbxInstance {
	if (shapes.length === 0) throw new RbxError("There is nothing to make");
	if (shapes.length === 1) return flowModel(shapes[0], flowName(shapes[0], siblings));
	const folder = made("Folder", nextFreeName("Shapes 1", siblings), null, []);
	for (const f of shapes) {
		const model = flowModel(
			f,
			flowName(
				f,
				folder.children.map((one) => one.name),
			),
		);
		model.parent = folder;
		folder.children.push(model);
	}
	const all = folder.children.reduce((sum, model) => sum + model.children.length, 0);
	if (all > FLOW_MOST)
		throw new RbxError(
			`That is ${all.toLocaleString("en-GB")} pieces: ${FLOW_MOST.toLocaleString("en-GB")} are made at once, at most`,
		);
	return folder;
}

/** A Model's recipe, read back from it. */
export interface FlowMade {
	/** The shape, where the Model is now. */
	shape: FlowShape;
	/** Whether the Model is as it was made, moved or turned as a whole at most. */
	same: boolean;
	/** What was changed by hand since, each as a person would say it. */
	changes: string[];
	/** Whether making the recipe again gives the same pieces; false where a later Roswaal shapes them otherwise. */
	remakes: boolean;
}

/** The text of the recipe `model` keeps, or undefined where it keeps none. */
function recipeOf(model: RbxInstance): string | undefined {
	const blob = model.props.get("AttributesSerialize")?.value;
	if (model.className !== "Model" || !(blob instanceof Uint8Array)) return undefined;
	const entry = attributeEntries(blob)?.find(({ name }) => name === FLOW_ATTRIBUTE);
	return entry?.type === 0x02 ? fromUtf8.decode(entry.value.subarray(4)) : undefined;
}

/** Whether `inst` was made from a recipe and still has it. */
export const isFlowModel = (inst: RbxInstance): boolean => recipeOf(inst) !== undefined;

const numbers = (v: unknown, n: number): v is number[] =>
	Array.isArray(v) &&
	v.length === n &&
	v.every((one) => typeof one === "number" && Number.isFinite(one));

function printIn(v: unknown): Print | null {
	const { n, p, r, s, c } = (v ?? {}) as Partial<Record<keyof Print, unknown>>;
	return numbers(n, 4) && numbers(p, 4) && numbers(r, 6) && numbers(s, 3) && numbers(c, 3)
		? { n, p, r, s, c }
		: null;
}

/** The frame that puts the piece `own` where the part `at` is, sized by `by`. */
function frameFrom(at: CFrameValue, own: Laid, by: number): CFrameValue {
	const z: Vec = [
		own.x[1] * own.y[2] - own.x[2] * own.y[1],
		own.x[2] * own.y[0] - own.x[0] * own.y[2],
		own.x[0] * own.y[1] - own.x[1] * own.y[0],
	];
	const from = [own.x, own.y, z];
	const to = [0, 1, 2].map((i) => axisOf(at, i));
	// Each of the piece's axes, from where it is in its own space to where the part's is.
	const rotation = [0, 1, 2].flatMap((row) =>
		[0, 1, 2].map((col) => to.reduce((sum, axis, i) => sum + axis[row] * from[i][col], 0)),
	);
	return {
		position: three(
			(row) => at.position[row] - dot(rotation.slice(row * 3, row * 3 + 3), own.p) * by,
		),
		rotation,
	};
}

const UPRIGHT: CFrameValue = { position: [0, 0, 0], rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1] };

const plural = (n: number, one: string) =>
	`${n.toLocaleString("en-GB")} ${one}${n === 1 ? "" : "s"}`;

/** How many of a Model's parts are not as they were made, and how many more there are, or fewer. */
interface Changed {
	more: number;
	moved: number;
	sized: number;
	dyed: number;
	/** They are not the same ones, and which is not known. */
	unlike: boolean;
}
const AS_MADE: Changed = { more: 0, moved: 0, sized: 0, dyed: 0, unlike: false };

const said = ({ more, moved, sized, dyed, unlike }: Changed): string[] => [
	...(more
		? [`${plural(Math.abs(more), "piece")} ${more < 0 ? "fewer" : "more"} than were made`]
		: []),
	...(moved ? [`${plural(moved, "piece")} moved`] : []),
	...(sized ? [`${plural(sized, "piece")} resized`] : []),
	...(dyed ? [`${plural(dyed, "piece")} recoloured`] : []),
	...(unlike ? ["Its pieces are not as they were made"] : []),
];

/**
 * What of `parts` is not as in `was`. They are looked at in order, and one
 * that is not where the piece of its number is, among the rest of those: a
 * file may list them in another order.
 */
function differences(parts: readonly Laid[], was: readonly Laid[], far: number): Changed {
	if (parts.length !== was.length) return { ...AS_MADE, more: parts.length - was.length };
	const near = 0.002 + coarse(far) * 4;
	const off = (a: readonly number[], b: readonly number[], by: number) =>
		Math.abs(a[0] - b[0]) > by || Math.abs(a[1] - b[1]) > by || Math.abs(a[2] - b[2]) > by;
	const away = (a: Laid, b: Laid) =>
		off(a.p, b.p, near) || off(a.x, b.x, 0.001) || off(a.y, b.y, 0.001);
	const resized = (a: Laid, b: Laid) => a.form !== b.form || off(a.s, b.s, 0.002);
	const pieces = [...was];
	const rest = new Set(parts.keys());
	for (const i of rest) if (!away(parts[i], was[i])) rest.delete(i);
	let moved = 0;
	for (const i of [...rest]) {
		let from = -1;
		for (const k of rest)
			if (!away(parts[i], pieces[k]) && !resized(parts[i], pieces[k])) {
				from = k;
				break;
			}
		if (from < 0) moved++;
		else {
			// Its place in the order is that piece's, and that one's its own.
			const piece = pieces[from];
			pieces[from] = pieces[i];
			pieces[i] = piece;
			rest.delete(i);
		}
	}
	const sized = parts.filter((part, i) => resized(part, pieces[i])).length;
	const dyed = parts.filter((part, i) => off(part.c, pieces[i].c, 0)).length;
	return { ...AS_MADE, moved, sized, dyed };
}

/**
 * The recipe `model` keeps, and whether its parts are still what it made: one
 * moved, turned or scaled as a whole is, and one whose pivot alone was moved.
 * Null where it keeps none; a `problem` where it cannot be read.
 */
export function readFlow(model: RbxInstance): FlowMade | { problem: string } | null {
	const text = recipeOf(model);
	if (text === undefined) return null;
	const { shape: own, problem } = readRecipe(text);
	if (!own) return { problem };
	const held = JSON.parse(text) as { base?: unknown; print?: unknown };
	const print = printIn(held.print);
	const pivot = model.props.get("WorldPivotData")?.value as CFrameValue | null | undefined;
	if (!numbers(held.base, 3) || !print) return { problem: "The recipe is not whole" };
	const base = held.base as Vec;
	const scale = model.props.get("ScaleFactor")?.value;
	const by = typeof scale === "number" && Number.isFinite(scale) && scale > 0 ? scale : 1;

	const inside = [...walk(model.children)];
	const parts = inside.filter((inst) => isSubclassOf(inst.className, "BasePart"));
	const out = new PieceWriter(512, FLOW_MOST);
	writeShape(still(own), out);
	const again = laidFrom(out, base);
	const remakes = samePrint(printOf(again), print, 0);

	const world = (inst: RbxInstance) => inst.props.get("CFrame")?.value as CFrameValue | undefined;
	let far = 0;
	for (const part of parts)
		for (const v of world(part)?.position ?? []) far = Math.max(far, Math.abs(v));
	const seen = (frame: CFrameValue) => parts.flatMap((part) => laidOf(part, frame, by) ?? []);
	/** Piece by piece where the recipe still makes the same ones, else by the print. */
	const lookAt = (list: readonly Laid[]): Changed =>
		remakes
			? differences(list, again, far)
			: { ...AS_MADE, unlike: !samePrint(printOf(list), print, far) };
	let frame: CFrameValue = pivot?.rotation ? pivot : UPRIGHT;
	let changed = lookAt(seen(frame));
	// Its pivot may have been moved on its own, or its PrimaryPart's be the one that counts: a piece says where it is too,
	// and what the most of them agree with is where it is.
	if ((changed.moved || changed.unlike) && again.length === parts.length)
		for (const i of [0, parts.length >> 1, parts.length - 1]) {
			const at = world(parts[i]);
			if (!at) continue;
			const other = frameFrom(at, again[i], by);
			const now = lookAt(seen(other));
			if (now.moved > changed.moved || Number(now.unlike) > Number(changed.unlike)) continue;
			if (now.moved === changed.moved && now.unlike === changed.unlike) continue;
			frame = other;
			changed = now;
			if (!now.moved && !now.unlike) break;
		}

	const changes = said(changed);
	for (const [prop, was, words] of KEPT) {
		const n = parts.filter((part) => {
			const value = part.props.get(prop)?.value;
			return value !== undefined && value !== was;
		}).length;
		if (n) changes.push(`${plural(n, "piece")} with ${words}`);
	}
	const others = inside.length - parts.length;
	if (others) changes.push(`${plural(others, "other thing")} in it`);

	const r = [0, 1, 2].map((i) => axisOf(frame, i)) as [Vec, Vec, Vec];
	const o = three(
		(i) => frame.position[i] - r.reduce((sum, axis, j) => sum + axis[i] * base[j], 0),
	);
	const placed: FlowShape = { ...own, o, r };
	const shape = by === 1 ? placed : sizeShape(placed, [by, by, by], frame.position);
	return { shape: readRecipe(shape).shape ?? shape, same: changes.length === 0, changes, remakes };
}
