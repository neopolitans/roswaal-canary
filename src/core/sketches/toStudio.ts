/**
 * A sketch as instances, so that Studio shows it with no plugin and nothing to
 * run: one Folder in Workspace (`core/rbx/sketchFolder.ts`), a Folder a page
 * in it, and a small unseen Part a layer.
 *
 * What is drawn is Beams, all of a drawing in one Attachment: they are as wide
 * as the line is all along, and stand among what is built. A note is writing,
 * to be read from anywhere: one thin unseen Part, a SurfaceGui on its front
 * that shows through walls, and a Path2D a stroke, each of one thickness.
 *
 * Each drawing and each note has its own lines on it as the sketch's file has
 * them, so that what is moved, taken away or copied in Studio is so when the
 * sketch is read again (`fromStudio.ts`).
 */

import type { Vec } from "../flow/recipe.js";
import { encodeTags } from "../rbx/attributes.js";
import type { CFrameValue, Prop, RbxInstance } from "../rbx/dom.js";
import {
	asAttribute,
	LAYER_ATTRIBUTE,
	LINES_ATTRIBUTE,
	PAGE_ATTRIBUTE,
	SKETCH_ATTRIBUTE,
	SKETCH_TAG,
} from "../rbx/sketchFolder.js";
import { type Cubic, curvesThrough, type Joint, piecesOf } from "./curves.js";
import { JOINT } from "./line.js";
import {
	FADED,
	lineJoints,
	onPaper,
	outOf,
	type Paper,
	type Sketch,
	type SketchLayer,
	type SketchLine,
	shownLines,
} from "./sketch.js";
import { linesAsText, SKETCH_FORMAT, SKETCH_VERSION } from "./sketchFile.js";
import { add, apart, between, cross, dot, long, scaled, sub, unit, type V3 } from "./ways.js";

export interface StudioChoices {
	/** Those hidden in Roswaal are left out. */
	shown?: boolean;
	/** Writing is put in too. */
	notes: boolean;
	/** A thicker dark path under each stroke of it. */
	edge?: boolean;
	/** Drawings that lie on a flat as smooth paths, front and back: tried beside Beams, and not in the app. */
	flat?: boolean;
}

/** How far off its line a curve may lie, as a share of how wide that is. */
const OFF = 0.15;
/** A Beam may be cut into so many straight pieces. */
const PIECES = 60;
/** The most control points Studio lets a Path2D have. */
const POINTS = 100;
/** A Path2D's thickness, in dots: from and to. */
const THICK = [1, 100] as const;
/** Dots a stud on a sheet, and the most along one of its sides. */
const DOTS = 600;
const DOTS_LONG = 2000;
/** What is under a stroke for its dark edge: its colour, and how much thicker, in all and in dots. */
const EDGE = { colour: [0.05, 0.07, 0.1], times: 1.9, more: 2 };

// -- instances ------------------------------------------------------------------------------------

const f32 = (v: V3): number[] => Array.from(v, Math.fround);
const bool = (value: boolean): Prop => ({ type: "Bool", value });
const int = (value: number): Prop => ({ type: "Int32", value });
const float = (value: number): Prop => ({ type: "Float32", value: Math.fround(value) });
const token = (value: number): Prop => ({ type: "Enum", value });
const vector = (value: V3): Prop => ({ type: "Vector3", value: f32(value) });
const colour3 = (value: readonly number[]): Prop => ({ type: "Color3", value: [...value] });
const ref = (value: RbxInstance): Prop => ({ type: "Ref", value });
const frame = (value: CFrameValue): Prop => ({ type: "CFrame", value });

const LEVEL = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** A frame at `at` with its three ways, as the file keeps one: a column each. */
const framed = (at: V3, x: V3, y: V3, z: V3): CFrameValue => ({
	position: f32(at) as Vec,
	rotation: f32([x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]]),
});
const levelAt = (at: V3): CFrameValue => ({ position: f32(at) as Vec, rotation: LEVEL });

function made(
	className: string,
	name: string,
	parent: RbxInstance | null,
	props: Record<string, Prop> = {},
): RbxInstance {
	const inst: RbxInstance = {
		className,
		name,
		parent,
		children: [],
		props: new Map(Object.entries(props)),
		service: false,
	};
	parent?.children.push(inst);
	return inst;
}
/** A Part that is in nobody's way, in Studio or in a game. */
const still = (at: CFrameValue, size: V3, transparency = 1): Record<string, Prop> => ({
	CFrame: frame(at),
	size: vector(size),
	Transparency: float(transparency),
	Anchored: bool(true),
	CanCollide: bool(false),
	CanQuery: bool(false),
	CanTouch: bool(false),
	CastShadow: bool(false),
});
/** Where an instance was as it was written, on what is read again: to tell that it was moved. */
const numbersOf = ({ position, rotation }: CFrameValue): number[] => [...position, ...rotation];

// -- the lines ------------------------------------------------------------------------------------

/** The joints of `line` in the world; a dot as a line as long as it is wide. */
function jointsIn(line: SketchLine, paper: Paper | null): Joint[] {
	const raw = lineJoints(line);
	const lift = paper && scaled(outOf(paper), ON_SHEET);
	const out: Joint[] = [];
	for (let i = 0; i < raw.length; i += JOINT) {
		const p: Vec = paper
			? add(onPaper(paper, raw[i], raw[i + 1]), lift!)
			: [raw[i], raw[i + 1], raw[i + 2]];
		if (out.length > 0 && apart(p, out[out.length - 1].p) < 1e-6) continue;
		out.push({ p, half: raw[i + 3], strong: raw[i + 4] });
	}
	let length = 0;
	for (let i = 1; i < out.length; i++) length += apart(out[i].p, out[i - 1].p);
	const [first] = out;
	if (!first || length > first.half * 0.4) return out;
	const across = paper ? paper.right : line.lies ? beside(line.lies.out) : ([1, 0, 0] as Vec);
	return [-0.9, 0.9].map((k) => ({ ...first, p: add(first.p, across, first.half * k) }));
}
/** How far over its sheet a line lies, studs. */
const ON_SHEET = 0.02;
/** Any way square to `a`. */
const beside = (a: V3): Vec => unit(cross(a, Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
const rgb = (hex: string): number[] =>
	[1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
/** How much of a line shows, on its layer; one that was used stands back, as it does in Roswaal. */
const strongOf = (line: SketchLine, layer: SketchLayer): number =>
	line.strong * layer.strong * (line.used ? FADED : 1);

/** A row of Beams from Attachment to Attachment in `holder`, which stands at `from`. */
function beams(
	line: SketchLine,
	layer: SketchLayer,
	paper: Paper | null,
	holder: RbxInstance,
	from: V3,
) {
	const joints = jointsIn(line, paper);
	const strong = strongOf(line, layer);
	const clear = ({ strong: s }: Joint) => between(1 - s * strong, 0, 1);
	const [r, g, b] = rgb(line.colour);
	// On a sheet it lies in the sheet: across it is the Attachment's Y. In the place it faces whoever looks, as in Roswaal.
	const out = paper && outOf(paper);
	const pin = (at: V3, x: Vec) => {
		const y = cross(out ?? beside(x), x);
		return made("Attachment", holder.name, holder, {
			CFrame: frame(framed(sub(at, from), x, y, cross(x, y))),
		});
	};
	const curves = curvesThrough(joints, { off: OFF, even: true });
	let before = pin(curves[0].p[0], wayOf(curves[0], 0));
	for (const curve of curves) {
		const { p } = curve;
		const [a, z] = [joints[curve.from], joints[curve.to]];
		const next = pin(p[3], wayOf(curve, 1));
		made("Beam", holder.name, holder, {
			Attachment0: ref(before),
			Attachment1: ref(next),
			CurveSize0: float(apart(p[1], p[0])),
			CurveSize1: float(apart(p[3], p[2])),
			Width0: float(a.half * 2),
			Width1: float(z.half * 2),
			FaceCamera: bool(!paper),
			Segments: int(piecesOf(p, PIECES)),
			Color: {
				type: "ColorSequence",
				value: [
					[0, r, g, b, 0],
					[1, r, g, b, 0],
				],
			},
			Transparency: {
				type: "NumberSequence",
				value: [
					[0, clear(a), 0],
					[1, clear(z), 0],
				],
			},
			LightInfluence: float(0),
			LightEmission: float(0),
			Brightness: float(1),
			Texture: { type: "String", value: new Uint8Array(0) },
		});
		before = next;
	}
}
/** The way a curve sets out, or comes in. */
function wayOf({ p }: Cubic, end: 0 | 1): Vec {
	const own = end === 0 ? sub(p[1], p[0]) : sub(p[3], p[2]);
	return unit(long(own) > 1e-9 ? own : sub(p[3], p[0]));
}

// -- on a sheet -----------------------------------------------------------------------------------

/** The flat that lines lie on, as large as they are, and each joint across and down it from its top left corner. */
interface Sheet {
	middle: Vec;
	/** To the right on it, up it, and out of it to who drew it. */
	right: Vec;
	up: Vec;
	out: Vec;
	wide: number;
	high: number;
	lines: { line: SketchLine; joints: Joint[] }[];
	/** The furthest any of it is off the flat, and its widest line. */
	off: number;
	widest: number;
}

function sheetOf(lines: readonly SketchLine[]): Sheet | null {
	const { lies } = lines[0];
	if (!lies) return null;
	const drawn = lines.map((line) => ({ line, joints: jointsIn(line, null) }));
	const all = drawn.flatMap(({ joints }) => joints);
	const mean = scaled(
		all.reduce<Vec>((sum, { p }) => add(sum, p), [0, 0, 0]),
		1 / all.length,
	);
	const own = unit(lies.out);
	const out = dot(own, sub(lies.eye, mean)) < 0 ? scaled(own, -1) : own;
	const right = unit(Math.abs(out[1]) < 0.999 ? cross([0, 1, 0], out) : cross([0, 0, -1], out));
	const up = cross(out, right);
	let [x0, x1, y0, y1, off, widest] = [1e9, -1e9, 1e9, -1e9, 0, 0];
	for (const { p, half } of all) {
		const d = sub(p, mean);
		const [x, y] = [dot(d, right), dot(d, up)];
		[x0, x1] = [Math.min(x0, x), Math.max(x1, x)];
		[y0, y1] = [Math.min(y0, y), Math.max(y1, y)];
		off = Math.max(off, Math.abs(dot(d, out)));
		widest = Math.max(widest, half * 2);
	}
	const edge = widest * 2 + 0.05;
	const [wide, high] = [x1 - x0 + edge * 2, y1 - y0 + edge * 2];
	const middle = add(add(mean, right, (x0 + x1) / 2), up, (y0 + y1) / 2);
	const down = ({ p, ...joint }: Joint): Joint => {
		const d = sub(p, middle);
		return { ...joint, p: [dot(d, right) + wide / 2, high / 2 - dot(d, up), 0] };
	};
	return {
		middle,
		right,
		up,
		out,
		wide,
		high,
		off,
		widest,
		lines: drawn.map(({ line, joints }) => ({ line, joints: joints.map(down) })),
	};
}
/** Lines as flat as this lie well enough on a sheet. */
const isFlat = ({ off, widest }: Sheet): boolean => off <= Math.max(0.05, widest);

/**
 * A Path2D's points as it keeps them, in `PropertiesSerialize`: how many, then
 * for each a byte 0x23 and three UDim2, little-endian: where it is, and the
 * handles before and after it, both from the point itself. A UDim2 is its X
 * scale and offset, then its Y's. All here is in scale, a share of the sheet,
 * which is finer than whole dots.
 */
export function pathBytes(points: readonly { at: V3; left: V3; right: V3 }[]): Uint8Array {
	const bytes = new Uint8Array(4 + points.length * 49);
	const view = new DataView(bytes.buffer);
	view.setUint32(0, points.length, true);
	let o = 4;
	for (const { at, left, right } of points) {
		bytes[o++] = 0x23;
		for (const [x, y] of [at, left, right]) {
			view.setFloat32(o, x, true);
			view.setFloat32(o + 8, y, true);
			o += 16;
		}
	}
	return bytes;
}

/** Dots a stud on `sheet`: fine, but no side of it past what a gui has, nor a stroke thicker than one can be. */
const dotsOn = ({ wide, high, widest }: Sheet): number =>
	Math.max(1, Math.round(Math.min(DOTS, DOTS_LONG / Math.max(wide, high), THICK[1] / widest)));

/** The lines of `sheet` as paths in `gui`, one a stroke; `back`: seen from behind. */
function paths(sheet: Sheet, gui: RbxInstance, edge: boolean, back = false): void {
	const per = dotsOn(sheet);
	const share = ([x, y]: V3): Vec => [((back ? -1 : 1) * x) / sheet.wide, y / sheet.high, 0];
	const place = ([x, y]: V3): Vec => share([back ? x - sheet.wide : x, y]);
	for (const { line, joints } of sheet.lines) {
		const mean = joints.reduce((sum, { half }) => sum + half * 2, 0) / joints.length;
		const even = joints.map((joint) => ({ ...joint, half: mean / 2 }));
		const curves = curvesThrough(even, { off: OFF });
		const put = (
			name: string,
			colour: readonly number[],
			thick: number,
			order: number,
			bytes: Uint8Array,
		) =>
			made("Path2D", name, gui, {
				Color3: colour3(colour),
				Thickness: float(between(thick, ...THICK)),
				ZIndex: int(order),
				Visible: bool(true),
				Closed: bool(false),
				PropertiesSerialize: { type: "String", value: bytes },
			});
		// One with more points than a path may have goes on in another, from where that ends.
		for (let first = 0; first < curves.length; first += POINTS - 1) {
			const some = curves.slice(first, first + POINTS - 1).map(({ p }) => p);
			const none: Vec = [0, 0, 0];
			const bytes = pathBytes(
				[...some.map((p) => p[0]), some[some.length - 1][3]].map((at, i) => ({
					at: place(at),
					left: i > 0 ? share(sub(some[i - 1][2], some[i - 1][3])) : none,
					right: i < some.length ? share(sub(some[i][1], some[i][0])) : none,
				})),
			);
			const thick = mean * per;
			if (edge) put("Edge", EDGE.colour, thick * EDGE.times + EDGE.more, 1, bytes);
			put("Stroke", rgb(line.colour), thick, 2, bytes);
		}
	}
}

/** `sheet` as a thin unseen Part whose front, its -Z, looks at who drew it; across on a gui there is its -X. */
function sheetPart(sheet: Sheet, name: string, parent: RbxInstance, over: boolean, edge = false) {
	const { right, up, out, wide, high } = sheet;
	const at = framed(sheet.middle, scaled(right, -1), up, scaled(out, -1));
	const part = made("Part", name, parent, still(at, [wide, high, THIN]));
	const gui = (face: number) =>
		made("SurfaceGui", "Strokes", part, {
			Face: token(face),
			AlwaysOnTop: bool(over),
			LightInfluence: float(0),
			Brightness: float(1),
			SizingMode: token(1),
			PixelsPerStud: float(dotsOn(sheet)),
			ClipsDescendants: bool(false),
			Active: bool(false),
			Adornee: ref(part),
		});
	paths(sheet, gui(FRONT), edge);
	// What does not show through things is seen from behind as well.
	if (!over) paths(sheet, gui(BACK), edge, true);
	return { part, at };
}
const THIN = 0.02;
/** Enum.NormalId's. */
const [BACK, FRONT] = [2, 5];

// -- the whole of it ------------------------------------------------------------------------------

/** Lines drawn as one thing, next to each other in their layer: a drawing, or a note. */
export function thingsIn(lines: readonly SketchLine[]): SketchLine[][] {
	const out: SketchLine[][] = [];
	for (const line of lines) {
		const last = out[out.length - 1]?.[0];
		const group = line.lies?.group;
		if (last && group !== undefined && last.lies?.group === group && !!last.note === !!line.note)
			out[out.length - 1].push(line);
		else out.push([line]);
	}
	return out;
}

function layerPart(
	paper: Paper | null,
	layer: SketchLayer,
	shelf: RbxInstance,
	{ notes, edge = false, flat = false, shown = false }: StudioChoices,
): void {
	const things = thingsIn(shown ? shownLines(layer.lines) : layer.lines).filter(
		([{ note }]) => notes || !note,
	);
	if (things.length === 0) return;
	const [lo, hi] = [
		[1e9, 1e9, 1e9],
		[-1e9, -1e9, -1e9],
	];
	for (const lines of things)
		for (const line of lines)
			for (const { p } of jointsIn(line, paper))
				for (let k = 0; k < 3; k++) {
					lo[k] = Math.min(lo[k], p[k]);
					hi[k] = Math.max(hi[k], p[k]);
				}
	// One small part nobody sees, in the middle of what is drawn: all of it is placed from there.
	const middle = lo.map((v, k) => Math.round((v + hi[k]) / 2)) as Vec;
	const { strong, hidden, locked } = layer;
	const part = made("Part", layer.name, shelf, {
		...still(levelAt(middle), [0.2, 0.2, 0.2]),
		AttributesSerialize: asAttribute(LAYER_ATTRIBUTE, JSON.stringify({ strong, hidden, locked })),
	});
	const many = { Drawing: 0, Note: 0 };
	for (const lines of things) {
		const isNote = !!lines[0].note;
		const kind = isNote ? "Note" : "Drawing";
		const name = `${kind} ${++many[kind]}`;
		const sheet = paper || !(isNote || flat) ? null : sheetOf(lines);
		let [holder, at] = [part, levelAt(middle)];
		if (sheet && isFlat(sheet)) {
			({ part: holder, at } = sheetPart(sheet, name, part, isNote, isNote && edge));
		} else {
			const first = jointsIn(lines[0], paper)[0].p;
			const own = levelAt(sub(first, middle));
			// Where that is in the world as it is kept, to the last digit.
			const from = add(middle, own.position);
			at = { position: from, rotation: LEVEL };
			holder = made("Attachment", name, part, { CFrame: frame(own) });
			for (const line of lines) beams(line, layer, paper, holder, from);
		}
		holder.props.set(
			"AttributesSerialize",
			asAttribute(
				LINES_ATTRIBUTE,
				`{"at":${JSON.stringify(numbersOf(at))},"lines":[\n${linesAsText(lines)}\n]}`,
			),
		);
	}
}

/** Where the Part of a sheet is: its front, on which the lines lie, is the paper. */
export function paperFrame(paper: Paper): CFrameValue {
	const out = outOf(paper);
	return framed(add(paper.at, out, -THIN / 2), paper.right, paper.up, out);
}

/** `sketch` as the Folder for Workspace; null where nothing is to be in it. */
export function sketchInStudio(sketch: Sketch, choices: StudioChoices): RbxInstance | null {
	const folder = made("Folder", "Sketches", null, {
		AttributesSerialize: asAttribute(
			SKETCH_ATTRIBUTE,
			JSON.stringify({ format: SKETCH_FORMAT, version: SKETCH_VERSION }),
		),
		Tags: { type: "String", value: encodeTags([SKETCH_TAG]) },
	});
	for (const page of sketch.pages) {
		if (choices.shown && page.hidden) continue;
		const { paper, hidden } = page;
		const shelf = made("Folder", page.name, folder);
		if (paper) {
			made("Part", "Paper", shelf, {
				...still(paperFrame(paper), [paper.size[0], paper.size[1], THIN], 1 - paper.solid),
				Color3uint8: { type: "Color3uint8", value: [251, 250, 246] },
				Material: token(SMOOTH),
			});
		}
		shelf.props.set(
			"AttributesSerialize",
			asAttribute(PAGE_ATTRIBUTE, JSON.stringify({ hidden, paper })),
		);
		for (const layer of page.layers)
			if (!choices.shown || !layer.hidden) layerPart(paper, layer, shelf, choices);
		if (shelf.children.length === 0) folder.children.pop();
	}
	return folder.children.length > 0 ? folder : null;
}
/** Enum.Material.SmoothPlastic. */
const SMOOTH = 272;

/** How many instances a sketch comes to with its writing and without it, and how many strokes that has: a dark edge is one more for each. */
export interface StudioCount {
	noted: number;
	plain: number;
	strokes: number;
}
/** That of all of a sketch, and of what of it is shown. */
export type StudioCounts = Record<"all" | "shown", StudioCount>;

export function countsInStudio(sketch: Sketch): StudioCounts {
	const known = new Map<readonly SketchLine[], StudioCount>();
	const ownOf = (layer: SketchLayer, paper: Paper | null, shown: boolean): StudioCount => {
		const lines = shown ? shownLines(layer.lines) : layer.lines;
		let own = known.get(lines);
		if (!own) {
			own = countLayer({ ...layer, lines }, paper);
			known.set(lines, own);
		}
		return own;
	};
	const of = (shown: boolean): StudioCount => {
		const count = { noted: 0, plain: 0, strokes: 0 };
		for (const { hidden, paper, layers } of sketch.pages) {
			if (shown && hidden) continue;
			const some = layers.flatMap((layer) =>
				shown && layer.hidden ? [] : ownOf(layer, paper, shown),
			);
			for (const which of ["noted", "plain"] as const) {
				const inside = some.reduce((n, one) => n + one[which], paper ? 1 : 0);
				if (inside > 0) count[which] += inside + 1;
			}
			count.strokes += some.reduce((n, { strokes }) => n + strokes, 0);
		}
		for (const which of ["noted", "plain"] as const) if (count[which] > 0) count[which]++;
		return count;
	};
	return { all: of(false), shown: of(true) };
}
function countLayer(layer: SketchLayer, paper: Paper | null): StudioCount {
	const shelf = made("Folder", "", null);
	layerPart(paper, layer, shelf, { notes: true });
	const [part] = shelf.children;
	if (!part) return { noted: 0, plain: 0, strokes: 0 };
	let [noted, plain, strokes] = [1, 1, 0];
	thingsIn(layer.lines).forEach(([{ note }], i) => {
		const thing = part.children[i];
		const size = sizeOf(thing);
		noted += size;
		if (!note) plain += size;
		else if (thing.className === "Part") strokes += thing.children[0].children.length;
	});
	return { noted, plain: plain > 1 ? plain : 0, strokes };
}
const sizeOf = (inst: RbxInstance): number =>
	inst.children.reduce((n, child) => n + sizeOf(child), 1);
