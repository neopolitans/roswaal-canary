/**
 * The sketch in a place's own Folder of it (`toStudio.ts`), read from what
 * each drawing and note keeps of its lines. What was moved or turned in Studio
 * is where it is there, what was taken away is gone, and what was copied is
 * there twice. A colour or a curve changed on the instances is not read: the
 * lines are.
 */

import type { Vec } from "../flow/recipe.js";
import type { CFrameValue, RbxDocument, RbxInstance } from "../rbx/dom.js";
import {
	isPaper,
	isSketchFolder,
	LAYER_ATTRIBUTE,
	LINES_ATTRIBUTE,
	PAGE_ATTRIBUTE,
	SKETCH_ATTRIBUTE,
	textAttribute,
} from "../rbx/sketchFolder.js";
import { POINT } from "./line.js";
import {
	keptLine,
	newLayer,
	type Paper,
	pageId,
	type Sketch,
	type SketchLayer,
	type SketchLine,
	type SketchPage,
} from "./sketch.js";
import { readSketch, writeSketch } from "./sketchFile.js";
import { paperFrame } from "./toStudio.js";
import { add, type V3 } from "./ways.js";

/** The sketch in each such Folder of `all`, those that can be read, and how many lines of it are damaged. */
export function sketchesFromStudio(
	all: Iterable<RbxInstance>,
): { folder: RbxInstance; sketch: Sketch; lost: number }[] {
	return [...all].flatMap((folder) => {
		const found = isSketchFolder(folder) ? readFolder(folder) : null;
		return found && found.sketch.pages.length > 0 ? [{ folder, ...found }] : [];
	});
}

/** The sketch in the first such Folder of `doc`, as its file, and how many lines of it are damaged; null for none that can be read. */
export function sketchFromStudio(doc: RbxDocument): { text: string; lost: number } | null {
	for (const { sketch, lost } of sketchesFromStudio(doc.instances)) {
		// Read as any file is, so that what is kept is one that can be.
		const text = writeSketch(sketch);
		if (!("problem" in readSketch(text))) return { text, lost };
	}
	return null;
}

type Loose = Record<string, unknown>;
const loose = (text: string | undefined): Loose => {
	try {
		const read: unknown = JSON.parse(text ?? "null");
		return typeof read === "object" && read !== null ? (read as Loose) : {};
	} catch {
		return {};
	}
};

function readFolder(folder: RbxInstance): { sketch: Sketch; lost: number } | null {
	const { format, version } = loose(textAttribute(folder, SKETCH_ATTRIBUTE));
	/** What a file of this version with `inside` as its one page reads as. */
	const read = (page: string) => {
		const text = `{"format":${JSON.stringify(format)},"version":${JSON.stringify(version)},"pages":[${page}]}`;
		const got = readSketch(text);
		return "problem" in got ? null : { page: got.sketch.pages[0], lost: got.lost };
	};
	if (!read('{"name":""}')) return null;
	let lost = 0;
	const linesOf = (holder: RbxInstance): SketchLine[] => {
		const text = textAttribute(holder, LINES_ATTRIBUTE);
		if (text === undefined) return [];
		const from = /^\{"at":(\[[^\]]*\]),"lines":([\s\S]*)\}$/.exec(text);
		const got = from && read(`{"layers":[{"lines":${from[2]}}]}`);
		if (!got) {
			lost++;
			return [];
		}
		lost += got.lost;
		const { lines } = got.page.layers[0];
		const now = worldFrame(holder);
		const move = now && movedFrom(JSON.parse(from[1]), now);
		return move ? lines.map((line) => movedLine(line, move)) : [...lines];
	};
	const pages = folder.children.flatMap((shelf): SketchPage[] => {
		const said = textAttribute(shelf, PAGE_ATTRIBUTE);
		if (said === undefined) return [];
		const { hidden, paper: sheet } = loose(said);
		const head = { name: shelf.name, hidden: hidden === true };
		const flat = sheet
			? read(JSON.stringify({ ...head, paper: sheet, layers: [] }))?.page.paper
			: null;
		if (sheet && !flat) {
			lost++;
			return [];
		}
		const layers = shelf.children.flatMap((part): SketchLayer[] => {
			const own = textAttribute(part, LAYER_ATTRIBUTE);
			if (own === undefined) return [];
			const { strong, hidden, locked } = loose(own);
			return [
				{
					id: pageId(),
					name: part.name,
					strong: typeof strong === "number" ? Math.min(1, Math.max(0, strong)) : 1,
					hidden: hidden === true,
					locked: locked === true,
					// What is on a sheet goes where that goes.
					lines: part.children.flatMap(linesOf),
				},
			];
		});
		const paper = flat ? movedPaper(flat, shelf) : null;
		if (!paper && layers.every(({ lines }) => lines.length === 0)) return [];
		return [{ id: pageId(), ...head, paper, layers: layers.length > 0 ? layers : [newLayer()] }];
	});
	return { sketch: { pages }, lost };
}

// -- what was moved -------------------------------------------------------------------------------

const times = (r: V3, v: V3): Vec =>
	[0, 1, 2].map((k) => r[k * 3] * v[0] + r[k * 3 + 1] * v[1] + r[k * 3 + 2] * v[2]) as Vec;
/** `a` times `b`, or times `b` the other way about. */
const product = (a: V3, b: V3, back = false): number[] =>
	[0, 1, 2].flatMap((i) =>
		[0, 1, 2].map((j) =>
			[0, 1, 2].reduce((sum, k) => sum + a[i * 3 + k] * (back ? b[j * 3 + k] : b[k * 3 + j]), 0),
		),
	);
const ownFrame = (inst: RbxInstance): CFrameValue | undefined => {
	const value = inst.props.get("CFrame")?.value as CFrameValue | undefined;
	return value?.position ? value : undefined;
};
/** Where `inst` is: a Part of itself, an Attachment in what it is in. */
function worldFrame(inst: RbxInstance): CFrameValue | undefined {
	const own = ownFrame(inst);
	if (!own || inst.className !== "Attachment" || !inst.parent) return own;
	const under = worldFrame(inst.parent);
	return (
		under && {
			position: add(under.position, times(under.rotation, own.position)),
			rotation: product(under.rotation, own.rotation),
		}
	);
}

interface Move {
	turn: number[];
	by: Vec;
}
/** What put something from where it was, `at`, to `now`; null where it was not moved, but for the last digits. */
function movedFrom(at: unknown, now: CFrameValue): Move | null {
	if (!Array.isArray(at) || at.length !== 12 || !at.every(Number.isFinite)) return null;
	const [position, rotation] = [at.slice(0, 3), at.slice(3)];
	const far = Math.max(1, ...position.map(Math.abs));
	const same =
		position.every((v, k) => Math.abs(v - now.position[k]) < 1e-6 * far + 1e-3) &&
		rotation.every((v, k) => Math.abs(v - now.rotation[k]) < 1e-4);
	if (same) return null;
	const turn = product(now.rotation, rotation, true);
	const was = times(turn, position);
	return { turn, by: now.position.map((v, k) => v - was[k]) as Vec };
}
const put = ({ turn, by }: Move, p: V3): Vec => add(times(turn, p), by);

/** The camera moved along; none where that would have it lean, as a camera here cannot. */
function movedView(view: SketchLine["view"], move: Move): Pick<SketchLine, "view"> {
	if (!view || times(move.turn, [0, 1, 0])[1] < 1 - 1e-6) return {};
	const [x, , z] = times(move.turn, [0, 0, 1]);
	const yaw = view.yaw + (Math.atan2(x, z) * 180) / Math.PI;
	return { view: { ...view, eye: put(move, view.eye), yaw } };
}

function movedLine(line: SketchLine, move: Move): SketchLine {
	const points = new Float64Array(line.points);
	for (let i = 0; i < points.length; i += POINT)
		points.set(put(move, points.subarray(i, i + 3) as unknown as V3), i);
	const { lies, view, ...rest } = line;
	return keptLine({
		...rest,
		points,
		...movedView(view, move),
		...(lies
			? { lies: { ...lies, out: times(move.turn, lies.out), eye: put(move, lies.eye) } }
			: {}),
	});
}

/** A page's sheet, where its Part is now. */
function movedPaper(paper: Paper, shelf: RbxInstance): Paper {
	const part = shelf.children.find(
		(one) => isPaper(one) && textAttribute(one, LAYER_ATTRIBUTE) === undefined,
	);
	const now = part && ownFrame(part);
	const { position, rotation } = paperFrame(paper);
	const move = now && movedFrom([...position, ...rotation], now);
	if (!move) return paper;
	const { at, right, up } = paper;
	return { ...paper, at: put(move, at), right: times(move.turn, right), up: times(move.turn, up) };
}
