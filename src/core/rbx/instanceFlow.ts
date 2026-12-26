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
import {
	type FlowShape,
	RECIPE_VERSION,
	readRecipe,
	SHAPE_NAMES,
	shapeName,
	type Vec,
} from "../flow/recipe.js";
import { fitted } from "../flow/recipeFit.js";
import { isPacked, knownFields, packRecipe, unpackRecipe } from "../flow/recipePack.js";
import { shapeFoot, writeShape } from "../flow/shape.js";
import { into, outOf, shapeAxes, sizeShape } from "../flow/transform.js";
import { encodeAttributes } from "./attributes.js";
import { type CFrameValue, type Prop, RbxError, type RbxInstance } from "./dom.js";
import { FLOW_ATTRIBUTE, recipeOf } from "./flowMark.js";
import { composeFrame } from "./frames.js";
import { nextFreeName } from "./instanceRules.js";
import { dressed, isPart, type RealTips, realPieces, tipsOf } from "./instanceTips.js";

export { FLOW_ATTRIBUTE, isFlowModel } from "./flowMark.js";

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

/** How clear a shape's pieces are made: 0 for a kind that does not say. */
const clearOf = (f: FlowShape): number =>
	f32((f as { s?: { transparency?: number } }).s?.transparency ?? 0);

/** What a remake would put back to how it was made, and what a person calls it otherwise. */
const KEPT: readonly (readonly [prop: string, made: unknown, words: string])[] = [
	["Material", SMOOTH_PLASTIC, "another material"],
	["Reflectance", 0, "another reflectance"],
	["Anchored", true, "Anchored off"],
	["CastShadow", true, "CastShadow off"],
];

/** The longest recipe read, in bytes, as JSON; and the longest one written, which everybody who plays the place is sent. */
const TEXT_MOST = 2_000_000;
export const RECIPE_MOST = 50_000;

const count = (n: number) => n.toLocaleString("en-GB");
/** What more pieces than are made at once is refused with. */
const tooMany = (n?: number): string =>
	`That is ${n === undefined ? `more than ${count(FLOW_MOST)}` : count(n)} pieces: ${count(FLOW_MOST)} are made at once, at most`;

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
const f32 = (v: number) => Math.fround(v) || 0;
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
	if (out.wanted > FLOW_MOST) throw new RbxError(tooMany(out.wanted));
	return out;
}

const still = <F extends FlowShape>(f: F): F => ({ ...f, o: undefined, r: undefined });

/** The piece `k` of `pieces` as a part keeps it, and what the part is called. */
export function pieceAt(f: FlowShape, { data, kinds }: PieceWriter, k: number) {
	const at = k * PIECE_STRIDE;
	const form = kinds[k] & FORM;
	const frame: CFrameValue = {
		position: three((i) => data[at + PIECE_MIDDLE + i] || 0),
		// Its axes are the columns.
		rotation: [0, 1, 2].flatMap((row) => [0, 3, 6].map((axis) => data[at + axis + row] || 0)),
	};
	return {
		className: form === WEDGE ? "WedgePart" : "Part",
		name: pieceName(f, kinds[k]),
		frame,
		size: three((i) => data[at + PIECE_SIZE + i]),
		colour: three((i) => dye(data[at + PIECE_COLOUR + i])),
		/** A Part's alone. */
		shape: form === WEDGE ? undefined : (PART_TYPE[form].value as number),
	};
}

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
	if (f.type !== "path" && f.type !== "rings") return SHAPE_NAMES[f.type];
	const shape = f.type === "path" ? f.s.shape : "plate";
	if (shape === "plate") return (kind & FORM) === WEDGE ? "Wedge" : "Plate";
	if (shape === "round" && (kind & FORM) === BALL) return "Bend";
	return `${shape[0].toUpperCase()}${shape.slice(1)}`;
}

/** The name a shape's Model takes among `siblings`: "Silk 1", "Rings 2". */
export const flowName = (f: FlowShape, siblings: Iterable<string>): string =>
	nextFreeName(`${shapeName(f)} 1`, siblings);

/**
 * The Model `given` makes, to be put in a place by a `restore` that is
 * `fresh`. Its recipe is rounded first, so the parts are those a preview of
 * the rounded recipe shows. With `collide` false its parts are walked
 * through; with `real`, those of a brush that has them are made of its parts;
 * and `unknown` is what a recipe it takes the place of had that is not known
 * here, which is kept. Throws for a shape that cannot be made.
 */
export function flowModel(
	given: FlowShape,
	name: string,
	collide = true,
	real: RealModels = NONE,
	unknown?: object,
): RbxInstance {
	const { shape: read, problem } = readRecipe(given);
	if (!read) throw new RbxError(problem);
	piecesOf(read);
	// What is made is what is kept: with no digit in it that its pieces do not show.
	const f = fitted(read);
	const pieces = piecesOf(f);
	const base = shapeFoot(f).map((v) => Math.round(v * 1000) / 1000 || 0) as Vec;
	const axes = shapeAxes(f);
	const pivot: CFrameValue = {
		position: outOf(f, base).map(f32) as Vec,
		rotation: [0, 1, 2].flatMap((row) => axes.map((axis) => f32(axis[row]))),
	};
	const clear = clearOf(f);
	const each: (readonly [string, Prop])[] = [
		...MADE,
		...(collide ? [] : [["CanCollide", bool(false)] as const]),
		...(clear ? [["Transparency", { type: "Float32", value: clear } as Prop] as const] : []),
	];
	const model = made("Model", name, null, [
		["WorldPivotData", { type: "OptionalCFrame", value: pivot }],
	]);
	for (let k = 0; k < pieces.count; k++) {
		const piece = pieceAt(f, pieces, k);
		const part = made(piece.className, piece.name, model, [
			...each,
			["CFrame", { type: "CFrame", value: piece.frame }],
			["size", { type: "Vector3", value: piece.size }],
			["Color3uint8", { type: "Color3uint8", value: piece.colour }],
		]);
		if (piece.shape !== undefined) part.props.set("shape", token(piece.shape));
	}
	dress(model, f, real, clear > 0);
	const { o, r, ...own } = f;
	// Of the pieces in the shape's own space, not of the parts: far out in the world those are coarser.
	const print = printOf(laidFrom(piecesOf(still(f)), base));
	const held = {
		...withUnknown(own as FlowShape, unknown),
		v: RECIPE_VERSION,
		base,
		print,
		// Where it was made, to the last digit: a Model that is there still is read back so.
		at: { ...(o ? { o } : {}), ...(r ? { r } : {}) },
		...(collide ? {} : { collide }),
	};
	const text = utf8.encode(packRecipe(held) ?? JSON.stringify(held));
	if (text.length > RECIPE_MOST)
		throw new RbxError(
			`There is too much in ${shapeName(f)} to keep with it. Use fewer points, or a simpler brush`,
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

/** The parts of brushes, by what a recipe calls them (`Tips.real`). */
export type RealModels = ReadonlyMap<string, RealTips>;
const NONE: RealModels = new Map();

/** Gives the pieces of `model` the parts its brush lays, where it has them. */
function dress(model: RbxInstance, f: FlowShape, real: RealModels, clear: boolean): void {
	const of = realPieces(f);
	const from = f.type === "path" && f.s.tips?.real;
	if (!of || !from) return;
	const tips = real.get(from);
	if (!tips || of.some(({ tip, part }) => !tips[tip]?.[part]))
		throw new RbxError(
			`${shapeName(f)} is made of parts that are not here: turn off Real parts in its settings`,
		);
	of.forEach(({ tip, part }, k) => {
		if (model.children[k]) dressed(model.children[k], tips[tip][part], clear);
	});
}

/**
 * Several shapes made together: each a Model of its own, in one Folder where
 * there is more than one. `siblings` are the names already where it goes.
 */
export function flowTree(
	shapes: readonly FlowShape[],
	siblings: Iterable<string>,
	collide = true,
	real: RealModels = NONE,
): RbxInstance {
	if (shapes.length === 0) throw new RbxError("There is nothing to make");
	if (shapes.length === 1)
		return flowModel(shapes[0], flowName(shapes[0], siblings), collide, real);
	const folder = made("Folder", nextFreeName("Shapes 1", siblings), null, []);
	for (const model of flowModels(shapes, [], collide, real)) {
		model.parent = folder;
		folder.children.push(model);
	}
	return folder;
}

/** A Model of each of `shapes`, each named apart from the others and from `siblings`; refused past `FLOW_MOST` in all. */
export function flowModels(
	shapes: readonly FlowShape[],
	siblings: Iterable<string>,
	collide = true,
	real: RealModels = NONE,
	/** What each of them has beside, as `flowModel` takes it. */
	unknown: readonly (object | undefined)[] = [],
): RbxInstance[] {
	const taken = new Set(siblings);
	let all = 0;
	return shapes.map((f, i) => {
		const model = flowModel(f, flowName(f, taken), collide, real, unknown[i]);
		taken.add(model.name);
		all += model.children.length;
		// Now, rather than once every one of them has been made.
		if (all > FLOW_MOST) throw new RbxError(tooMany());
		return model;
	});
}

/** A Model's recipe, read back from it. */
export interface FlowMade {
	/** The shape, where the Model is now. */
	shape: FlowShape;
	/**
	 * Whether making it again loses nothing done by hand: the Model is as it was
	 * made, or was moved, turned or scaled as a whole. What was put in it since,
	 * or in one of its pieces, is kept by a remake, and does not count.
	 */
	same: boolean;
	/** What was changed by hand since, each as a person would say it. */
	changes: string[];
	/** Whether making the recipe again gives the same pieces; false where a later Roswaal shapes them otherwise. */
	remakes: boolean;
	/** Whether its pieces collide: as all of them now do or do not, else as they were made. */
	collide: boolean;
	/** The parts in it that are its pieces, and what else is directly in it: a person's own. */
	pieces: RbxInstance[];
	own: RbxInstance[];
	/** The real parts it is made of, where its brush has them and one of each is left, and what in its pieces is theirs. */
	real?: { tips: RealTips; own: ReadonlySet<RbxInstance> };
	/** Which piece of the recipe each of `pieces` is; none where it no longer makes them. */
	numbers?: number[];
	/** Where its pivot is from where it was made, for one moved by hand. */
	pivot?: CFrameValue;
	/** What its recipe has that is not known here, for one made in its place: a newer Roswaal's. */
	unknown?: object;
}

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

/** What puts `frame` back at the world's middle, upright. */
function inverse({ position, rotation }: CFrameValue): CFrameValue {
	const across = [0, 1, 2].flatMap((row) => three((col) => rotation[col * 3 + row]));
	return {
		position: three((row) => -dot(across.slice(row * 3, row * 3 + 3), position)),
		rotation: across,
	};
}

const plural = (n: number, one: string) => `${count(n)} ${one}${n === 1 ? "" : "s"}`;

/** Its pieces, made again, are not the ones in the Model. */
const OTHERWISE = "Its pieces would come out differently now";

/** Whether each of three numbers is within `by` of the other's; not where one is no number. */
const close = (a: readonly number[], b: readonly number[], by: number) =>
	Math.abs(a[0] - b[0]) <= by && Math.abs(a[1] - b[1]) <= by && Math.abs(a[2] - b[2]) <= by;
const sameSpot = (a: Laid, b: Laid, near: number, askew: number) =>
	close(a.p, b.p, near) && close(a.x, b.x, askew) && close(a.y, b.y, askew);
const sameSize = (a: Laid, b: Laid) => a.form === b.form && close(a.s, b.s, 0.002);

/**
 * Which piece each part is, by where it is: the one of its own number, or,
 * as a file may list them in another order, one no other part is. -1 for a
 * part that is where none is.
 */
function matched(
	parts: readonly (Laid | null)[],
	pieces: readonly Laid[],
	near: number,
	askew = 0.001,
): { of: Int32Array; found: number } {
	const of = new Int32Array(parts.length).fill(-1);
	const taken = new Uint8Array(pieces.length);
	let found = 0;
	parts.forEach((part, i) => {
		if (!part || i >= pieces.length || !sameSpot(part, pieces[i], near, askew)) return;
		of[i] = i;
		taken[i] = 1;
		found++;
	});
	if (found === Math.min(parts.length, pieces.length)) return { of, found };
	// The rest by the cell of a grid they are in, a part looked for in those about it too.
	const cell = Math.max(0.25, near * 4);
	const spot = (p: Vec, x = 0, y = 0, z = 0) =>
		`${Math.floor(p[0] / cell) + x},${Math.floor(p[1] / cell) + y},${Math.floor(p[2] / cell) + z}`;
	const grid = new Map<string, number[]>();
	pieces.forEach((piece, k) => {
		if (taken[k]) return;
		const key = spot(piece.p);
		const here = grid.get(key);
		if (here) here.push(k);
		else grid.set(key, [k]);
	});
	parts.forEach((part, i) => {
		if (!part || of[i] !== -1) return;
		let best = -1;
		for (let c = 0; c < 27; c++)
			for (const k of grid.get(
				spot(part.p, (c % 3) - 1, (Math.floor(c / 3) % 3) - 1, Math.floor(c / 9) - 1),
			) ?? []) {
				if (taken[k] || !sameSpot(part, pieces[k], near, askew)) continue;
				if (sameSize(part, pieces[k])) {
					best = k;
					c = 27;
					break;
				}
				if (best === -1) best = k;
			}
		if (best === -1) return;
		of[i] = best;
		taken[best] = 1;
		found++;
	});
	return { of, found };
}

/**
 * Whether `now` looks as `was` does made `by` times as large. A recipe's
 * numbers are rounded, so a few pieces of a large one may be cut otherwise:
 * what an eye sees is whether nearly all are there, of their size.
 */
function looksAlike(was: readonly Laid[], now: readonly Laid[], by: number): boolean {
	const most = Math.max(was.length, now.length);
	const small = (part: Laid) => ({
		...part,
		p: three((i) => part.p[i] / by),
		s: three((i) => part.s[i] / by),
	});
	// Two hundredths of a stud, or a hundredth of how large it is.
	const near = (large: number) => Math.max(0.02 / by, large / 100);
	const size = Math.max(...was.flatMap(({ s }) => s));
	const { of } = matched(now.map(small), was, near(size), 0.02);
	let same = 0;
	of.forEach((k, i) => {
		if (k === -1) return;
		const [a, b] = [now[i].s, was[k].s];
		if (a.every((v, j) => Math.abs(v / by - b[j]) <= near(b[j]))) same++;
	});
	return most - same <= 1 + most * 0.05;
}

const middle = (list: number[]): number => list.sort((a, b) => a - b)[list.length >> 1];
const worldOf = (inst: RbxInstance) => inst.props.get("CFrame")?.value as CFrameValue | undefined;

/** A Model's parts told apart: its pieces, and how they are not as they were made. */
interface Told {
	pieces: RbxInstance[];
	numbers?: number[];
	/** Where the Model's foot is now, and how many times its size it is. */
	frame: CFrameValue;
	by: number;
	changes: string[];
}

/**
 * `parts` told apart by the pieces the recipe makes, `again`, each called
 * `names`. A part is a piece where one was made, whatever was done to its
 * looks; and a part of a piece's class and name elsewhere is one that was
 * moved, while there is a piece not found. Any other is a person's own.
 */
function toldByPieces(
	parts: readonly RbxInstance[],
	again: readonly Laid[],
	names: readonly string[],
	pivot: CFrameValue | null | undefined,
	scale: number,
	far: number,
): Told {
	const near = 0.002 + coarse(far) * 4;
	const all = Math.min(parts.length, again.length);
	// Studio's Scale leaves how much on the Model. Roswaal's does not, but the pieces say.
	const sized = middle(
		Array.from({ length: all }, (_, i) => {
			const size = laidOf(parts[i], UPRIGHT, 1)?.s;
			return size ? size[2] / again[i].s[2] : Number.NaN;
		}).filter((v) => v > 0 && Number.isFinite(v)),
	);
	const scales = sized && Math.abs(sized / scale - 1) > 1e-3 ? [scale, sized] : [scale];
	let best: { frame: CFrameValue; by: number; laid: (Laid | null)[]; of: Int32Array } | undefined;
	let found = -1;
	look: for (const by of scales) {
		// Its pivot may have been moved on its own, or its PrimaryPart's be the one that counts: a piece
		// says where it is too, and what the most of them agree with is where it is.
		for (const i of [-1, 0, all >> 1, all - 1]) {
			const at = i < 0 ? (pivot ?? UPRIGHT) : parts[i] && worldOf(parts[i]);
			if (!at?.rotation) continue;
			const frame = i < 0 ? at : frameFrom(at, again[i], by);
			const laid = parts.map((part) => laidOf(part, frame, by));
			const now = matched(laid, again, near);
			// One found by where it is itself says nothing.
			if (now.found <= found || (i >= 0 && now.found < 2 && all > 1)) continue;
			best = { frame, by, laid, of: now.of };
			found = now.found;
			if (found === all) break look;
		}
	}
	if (!best) return { pieces: [], frame: pivot ?? UPRIGHT, by: scale, changes: [] };
	const { frame, by, laid, of } = best;
	const missing = new Map<string, Set<number>>();
	const called = (k: number) => `${again[k].form === WEDGE ? "WedgePart" : "Part"} ${names[k]}`;
	const placed = new Set(of);
	again.forEach((_, k) => {
		if (placed.has(k)) return;
		const kind = missing.get(called(k));
		if (kind) kind.add(k);
		else missing.set(called(k), new Set([k]));
	});
	const pieces: RbxInstance[] = [];
	const numbers: number[] = [];
	const n = { moved: 0, sized: 0, dyed: 0, named: 0 };
	parts.forEach((part, i) => {
		// By its form: a real part of a brush is of any class.
		const kind = `${formOf(part) === WEDGE ? "WedgePart" : "Part"} ${part.name}`;
		let k = of[i];
		// Where a piece was, but neither called as it is nor of its size: another put in its place.
		if (k !== -1 && kind !== called(k) && !sameSize(laid[i] as Laid, again[k])) return;
		if (k === -1) {
			const left = missing.get(kind);
			if (!left?.size) return;
			k = left.has(i) ? i : (left.values().next().value as number);
			left.delete(k);
			n.moved++;
		}
		pieces.push(part);
		numbers.push(k);
		const own = laid[i];
		if (!own) return;
		if (!sameSize(own, again[k])) n.sized++;
		if (!close(own.c, again[k].c, 0)) n.dyed++;
		if (part.name !== names[k]) n.named++;
	});
	const fewer = again.length - pieces.length;
	return {
		pieces,
		numbers,
		frame,
		by,
		changes: [
			...(fewer ? [`${plural(fewer, "piece")} fewer than were made`] : []),
			...(n.moved ? [`${plural(n.moved, "piece")} moved`] : []),
			...(n.sized ? [`${plural(n.sized, "piece")} resized`] : []),
			...(n.dyed ? [`${plural(n.dyed, "piece")} recoloured`] : []),
			...(n.named ? [`${plural(n.named, "piece")} renamed`] : []),
		],
	};
}

/**
 * `parts` told apart where the recipe no longer makes the pieces they are: as
 * many of each kind as the print has, of those called what a piece is, in the
 * order the file has them.
 */
function toldByPrint(
	parts: readonly RbxInstance[],
	print: Print,
	names: ReadonlySet<string>,
	pivot: CFrameValue | null | undefined,
	scale: number,
	far: number,
): Told {
	const left = [...print.n];
	const pieces = parts.filter((part) => {
		const form = formOf(part);
		if (!names.has(part.name) || left[form] === 0) return false;
		left[form]--;
		return true;
	});
	const frame = pivot ?? UPRIGHT;
	const sum = (s: readonly number[]) => s[0] + s[1] + s[2];
	const sizes = pieces.reduce((n, part) => n + sum(laidOf(part, UPRIGHT, 1)?.s ?? [0, 0, 0]), 0);
	const sized = sizes / sum(print.s);
	const alike = (by: number) =>
		samePrint(printOf(pieces.flatMap((part) => laidOf(part, frame, by) ?? [])), print, far);
	const by = [scale, sized].find((v) => v > 0 && Number.isFinite(v) && alike(v));
	const fewer = left.reduce((n, v) => n + v, 0);
	return {
		pieces,
		frame,
		by: by ?? scale,
		changes: [
			...(fewer ? [`${plural(fewer, "piece")} fewer than were made`] : []),
			...(by === undefined && !fewer ? ["Its pieces are not as they were made"] : []),
		],
	};
}

/** What a Model keeps, from its text: packed, or as JSON, as the first ones were. Null where it is neither. */
function heldIn(text: string): Record<string, unknown> | null {
	if (isPacked(text)) return unpackRecipe(text);
	try {
		const held = JSON.parse(text);
		return typeof held === "object" && !Array.isArray(held) ? held : null;
	} catch {
		return null;
	}
}

/** What of a recipe is a Model's, beside the shape. */
const BESIDE = new Set(["v", "base", "print", "at", "collide"]);
const loose = (v: unknown) =>
	(typeof v === "object" && v !== null && !Array.isArray(v) ? v : {}) as Record<string, unknown>;

/** What `held` has that no recipe read here does, in the shape and in its style; undefined for nothing. */
function unknownIn(held: Record<string, unknown>): object | undefined {
	const none = (from: Record<string, unknown>, known: ReadonlySet<string>) =>
		Object.fromEntries(Object.entries(from).filter(([key]) => !known.has(key)));
	const { type } = held;
	const own = none(held, new Set([...knownFields(type), ...BESIDE]));
	const s = none(loose(held.s), knownFields(type, "s"));
	const some = { ...own, ...(Object.keys(s).length > 0 ? { s } : {}) };
	return Object.keys(some).length > 0 ? some : undefined;
}
function withUnknown(f: FlowShape, unknown: object | undefined): object {
	if (!unknown) return f;
	const { s, ...own } = unknown as Record<string, unknown>;
	return { ...own, ...f, ...("s" in f ? { s: { ...loose(s), ...f.s } } : {}) };
}

/**
 * The recipe `model` keeps, and whether its parts are still what it made: one
 * moved, turned or scaled as a whole is, and one whose pivot alone was moved.
 * Null where it keeps none; a `problem` where it cannot be read.
 */
export function readFlow(model: RbxInstance): FlowMade | { problem: string } | null {
	const bytes = recipeOf(model);
	if (bytes === undefined) return null;
	if (bytes.length > TEXT_MOST) return { problem: "The recipe is too large" };
	const held = heldIn(fromUtf8.decode(bytes));
	if (!held) return { problem: "The recipe is not whole" };
	const { shape: own, problem } = readRecipe(held);
	if (!own) return { problem };
	const print = printIn(held.print);
	if (!numbers(held.base, 3) || !print) return { problem: "The recipe is not whole" };
	const base = held.base as Vec;
	const pivot = model.props.get("WorldPivotData")?.value as CFrameValue | null | undefined;
	const factor = model.props.get("ScaleFactor")?.value;
	const scale = typeof factor === "number" && Number.isFinite(factor) && factor > 0 ? factor : 1;

	const out = new PieceWriter(512, FLOW_MOST);
	writeShape(still(own), out);
	if (out.wanted > FLOW_MOST) return { problem: tooMany(out.wanted) };
	const again = laidFrom(out, base);
	const remakes = samePrint(printOf(again), print, 0);

	const isReal = own.type === "path" && own.s.tips?.real !== undefined;
	const parts = model.children.filter((inst) =>
		isReal ? isPart(inst) : inst.className === "Part" || inst.className === "WedgePart",
	);
	let far = 0;
	for (const part of parts)
		for (const v of worldOf(part)?.position ?? []) far = Math.max(far, Math.abs(v));
	const told = remakes
		? toldByPieces(
				parts,
				again,
				again.map((_, k) => pieceName(own, out.kinds[k])),
				pivot,
				scale,
				far,
			)
		: toldByPrint(
				parts,
				print,
				new Set(Array.from({ length: 8 }, (_, kind) => pieceName(own, kind))),
				pivot,
				scale,
				far,
			);
	const { pieces, frame, by, changes } = told;

	const having = (prop: string, was: unknown) =>
		pieces.filter((part) => {
			const value = part.props.get(prop)?.value;
			if (value === undefined || value === was) return false;
			// An XML place writes a number short of its last digit.
			const near = typeof value === "number" && typeof was === "number";
			return !(near && Math.abs(value - was) < 1e-6);
		}).length;
	// Real parts have looks of their own.
	const plain = [...KEPT, ["Transparency", clearOf(own), "another transparency"] as const];
	for (const [prop, was, words] of isReal ? KEPT.filter(([one]) => one === "Anchored") : plain) {
		const n = having(prop, was);
		if (n) changes.push(`${plural(n, "piece")} with ${words}`);
	}
	// Set of every one alike, it is how the shape now is; of some, it is a change to them.
	const made = held.collide !== false;
	const off = pieces.filter(
		(part) => (part.props.get("CanCollide")?.value ?? true) !== made,
	).length;
	const turned = off > 0 && off === pieces.length;
	if (off && !turned)
		changes.push(`${plural(off, "piece")} with CanCollide ${made ? "off" : "on"}`);

	const r = [0, 1, 2].map((i) => axisOf(frame, i)) as [Vec, Vec, Vec];
	const o = three(
		(i) => frame.position[i] - r.reduce((sum, axis, j) => sum + axis[i] * base[j], 0),
	);
	// Where it was made, if it is there still: else each reading would be a hair off the one before.
	const { shape: first } = readRecipe({ ...own, ...(held.at as object | undefined) });
	const there =
		by === 1 &&
		first !== undefined &&
		close(first.o ?? [0, 0, 0], o, 0.002 + coarse(far) * 4) &&
		shapeAxes(first).every((axis, i) => close(axis, r[i], 1e-5));
	const placed: FlowShape = there ? first : { ...own, o, r };
	const whole: FlowShape =
		by === 1
			? placed
			: {
					...sizeShape(placed, [by, by, by], frame.position),
					// Studio made each piece larger: its pieces are those, not what would be laid out at this size.
					grain: (own.grain ?? 1) * by,
				};
	if (!(whole.o ?? o).every((v) => Math.abs(v) < 100_000))
		return { problem: "It is too far from the middle of the world" };
	const { shape } = readRecipe(whole);
	if (!shape) return { problem: "It is not placed as a shape can be" };
	if (!remakes) changes.push(OTHERWISE);
	else if (by !== 1) {
		// A number of a recipe has a most: past it, one scaled up is not what it was.
		out.clear();
		writeShape(still(shape), out);
		const off = into(placed, shape.o ?? [0, 0, 0]);
		const now = laidFrom(
			out,
			three((i) => base[i] - off[i]),
		);
		if (out.wanted > FLOW_MOST || !looksAlike(again, now, by)) changes.push(OTHERWISE);
	}
	const kept = new Set(pieces);
	const unknown = unknownIn(held);
	const real = isReal && told.numbers ? tipsOf(own, pieces, told.numbers) : null;
	return {
		shape,
		same: changes.length === 0,
		changes,
		remakes,
		collide: turned ? !made : made,
		pieces,
		...(told.numbers ? { numbers: told.numbers } : {}),
		...(real ? { real } : {}),
		...(unknown ? { unknown } : {}),
		own: model.children.filter((inst) => !kept.has(inst)),
		...(pivot?.rotation && frame !== pivot ? { pivot: composeFrame(inverse(frame), pivot) } : {}),
	};
}
