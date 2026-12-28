/**
 * A sketch as a file: JSON, a line of text for each line drawn, so that it is
 * read by anything and a change to one is a change of one line. The format is
 * Roswaal's own and open; every number is in studs or a share of 1.
 *
 * ```
 * { "format": "roswaal-sketches", "version": 2, "pages": [
 *   { "name": "Front",
 *     "paper": { "at": [0, 8, 0], "right": [1, 0, 0], "up": [0, 1, 0],
 *                "size": [18, 13], "solid": 0.86 },
 *     "layers": [ { "name": "Lines", "lines": [
 *       { "kind": "pencil", "colour": "#23282f", "points": [
 *         "p1:1mEDUVkrU44I1e58MtWoWXAAAA0m...",
 *         "p1:uoEOlZK1N0llXyx5LVaqdwIAAbAY..." ] } ] } ] } ] }
 * ```
 *
 * A page with no `paper` has the lines that lie in the place itself. On a
 * paper, x and y are studs to the right and up from its middle, and z is 0.
 * `hidden`, a layer's `locked` and `strong`, and a line's `strong`, are left
 * out where they are false and 1.
 *
 * Lines drawn one after another that are alike are together, what they share
 * said once: their `kind`, "pencil", "ink", "highlight" or "wash", and their
 * colour. Each of their `points` is one line drawn: how wide it is and its
 * points, as packed text whose first letters say how it is packed
 * (`linePack.ts`).
 *
 * Lines drawn in the place's own space have three more: `out`, the way out of
 * the flat they lie on, `eye`, where they were drawn from, and `group`, a
 * whole number that lines drawn as one thing share. Ones that are writing have
 * `note`, true: they are shown whole, whatever of the place stands before them.
 * Ones that something was made along since have `used`, true. The camera they
 * were drawn from is `view`, seven numbers: where it was, its turn and tilt in
 * degrees, how far off what it turned about was, and what it saw from top to
 * bottom, in degrees. Ones of a note or a drawing that was given a name have
 * `name`, and ones hidden by themselves `hidden`, true. A Roswaal that does
 * not know of one of these reads the rest.
 *
 * **Every version is read for good.** Opening a file writes nothing: it is
 * written again, as the newest version, once what is in it has changed. One
 * from a newer Roswaal is left alone. A line whose text is damaged is left
 * out, and how many were is told; the rest is as it was.
 *
 * In version 1 a line stood by itself, with its numbers as they are:
 *
 * ```
 * { "kind": "pencil", "colour": "#23282f", "wide": 0.1, "strong": 1,
 *   "at": [-4, 2.5, 0], "step": 0.002, "of": "xyp",
 *   "points": [0, 0, 40, 12, -3, 5, ...] }
 * ```
 *
 * `points` had as many whole numbers for each point as `of` has letters: x,
 * y and z in `step`s, p the press and l the lean in hundredths. Each says how
 * much it differs from the same number of the point before; the first point's
 * places from `at`, its press and lean from 0. In version 2 a line may still
 * be written so: one no hand drew here, that has more digits than packing keeps.
 */

import type { Vec } from "../flow/recipe.js";
import { POINT } from "./line.js";
import { PACK, packLine, packOf, unpackLine } from "./linePack.js";
import {
	type DrawnFrom,
	FIRST_STEP,
	LINE_KINDS,
	type LineKind,
	newLayer,
	type Paper,
	PRESS_STEP,
	pageId,
	SKETCH_MOST,
	type Sketch,
	type SketchLayer,
	type SketchLine,
	type SketchPage,
	stepOf,
} from "./sketch.js";

export const SKETCH_FORMAT = "roswaal-sketches";
export const SKETCH_VERSION = 2;

const LETTERS = "xyzpl";

/** A line as text: what it shares with those like it, "" for one that stands by itself, and what is its own. */
interface LineText {
	head: string;
	text: string;
}
const texts = new WeakMap<SketchLine, LineText>();
/** What a line was read from that has steps of its own: it is written so again. */
const own = new WeakMap<SketchLine, string>();
/** Worked out once: a sketch of thousands is written again after each new one. */
function textOf(line: SketchLine): LineText {
	let known = texts.get(line);
	if (!known) {
		const text = packLine(line, line.lies?.out);
		known =
			text === null
				? { head: "", text: own.get(line) ?? loneText(line) }
				: { head: headOf(line), text };
		texts.set(line, known);
	}
	return known;
}
type Shared = Omit<SketchLine, "wide" | "points">;
const viewText = ({ eye, yaw, pitch, dist, fov }: DrawnFrom) => [...eye, yaw, pitch, dist, fov];
const headOf = ({ kind, colour, strong, lies, note, used, view, name, hidden }: Shared): string =>
	JSON.stringify({
		kind,
		colour,
		...(strong === 1 ? {} : { strong }),
		...(note ? { note } : {}),
		...(used ? { used } : {}),
		...(lies ? { out: lies.out, eye: lies.eye, group: lies.group } : {}),
		...(view ? { view: viewText(view) } : {}),
		...(name ? { name } : {}),
		...(hidden ? { hidden } : {}),
	});

/** One line by itself, its numbers as they are. */
function loneText(line: SketchLine): string {
	const { kind, colour, wide, strong, points, lies, note, used, view, name, hidden } = line;
	const step = stepOf(wide);
	const first = [0, 1, 2].map((k) => Math.round(points[k] * FIRST_STEP) / FIRST_STEP);
	const some = (k: number) => points.some((v, i) => i % POINT === k && v !== 0);
	const has = [0, 1, ...(some(2) ? [2] : []), 3, ...(some(4) ? [4] : [])];
	const was = [0, 0, 0, 0, 0];
	const out: number[] = [];
	for (let i = 0; i < points.length; i += POINT)
		for (const k of has) {
			const v = points[i + k];
			const now = Math.round(k < 3 ? (v - first[k]) / step : v * PRESS_STEP);
			// No -0: JSON has none to give back.
			out.push(now - was[k] || 0);
			was[k] = now;
		}
	return JSON.stringify({
		kind,
		colour,
		wide,
		strong,
		...(lies ? { out: lies.out, eye: lies.eye, group: lies.group } : {}),
		...(note ? { note } : {}),
		...(used ? { used } : {}),
		...(view ? { view: viewText(view) } : {}),
		...(name ? { name } : {}),
		...(hidden ? { hidden } : {}),
		at: first.map((v) => v || 0),
		step,
		of: has.map((k) => LETTERS[k]).join(""),
		points: out,
	});
}

/** What may be set of a line that is there, beside how it is drawn. */
export type LineMarks = Pick<SketchLine, "used" | "name" | "hidden">;
/** `line` with these marks, one that is undefined taken away: written as it was but for that, its points never packed anew. */
export function marked(line: SketchLine, marks: LineMarks): SketchLine {
	const keys = Object.keys(marks) as (keyof LineMarks)[];
	if (keys.every((key) => line[key] === marks[key])) return line;
	const put = <T extends object>(on: T): T => {
		const next = { ...on, ...marks } as T & LineMarks;
		for (const key of keys) if (marks[key] === undefined) delete next[key];
		return next;
	};
	const next = put(line);
	const alone = own.get(line);
	if (alone) own.set(next, JSON.stringify(put(JSON.parse(alone) as Loose)));
	const known = texts.get(line);
	if (known?.head) texts.set(next, { head: headOf(next), text: known.text });
	return next;
}
/** `line` as one that is used, or is not. */
export const asUsed = (line: SketchLine, on: boolean): SketchLine =>
	marked(line, { used: on || undefined });

const rounded = (v: readonly number[], to: number) => v.map((x) => Math.round(x * to) / to || 0);

/** Every line of a sketch, in the order its file has them. */
export const linesIn = ({ pages }: Sketch): SketchLine[] =>
	pages.flatMap(({ layers }) => layers.flatMap(({ lines }) => lines));

/**
 * The lines of a layer as text, those alike that follow each other together;
 * those `known` has a number for as `[first, how many]`, each run of them in
 * turn.
 */
function linesText(lines: readonly SketchLine[], known?: ReadonlyMap<SketchLine, number>): string {
	const out: string[] = [];
	let head = "";
	let alike: string[] = [];
	const end = () => {
		if (alike.length > 0) out.push(`${head.slice(0, -1)},"points":[\n${alike.join(",\n")}\n]}`);
		alike = [];
	};
	for (let i = 0; i < lines.length; i++) {
		const first = known?.get(lines[i]);
		if (known && first !== undefined) {
			let many = 1;
			while (i + 1 < lines.length && known.get(lines[i + 1]) === first + many) {
				many++;
				i++;
			}
			end();
			out.push(`[${first},${many}]`);
			continue;
		}
		const one = textOf(lines[i]);
		if (one.head !== head) end();
		head = one.head;
		if (head === "") out.push(one.text);
		else alike.push(`"${one.text}"`);
	}
	end();
	return out.join(",\n");
}

/** `lines` as a layer's `lines` has them in the file. */
export const linesAsText = (lines: readonly SketchLine[]): string => linesText(lines);

/**
 * The file of `sketch`. With `known`, the lines of another by their number in
 * `linesIn` it, it is no file but what differs from that one: short, however
 * many lines both have. `readSketch` takes it back with the same lines.
 */
export function writeSketch(sketch: Sketch, known?: ReadonlyMap<SketchLine, number>): string {
	const layer = ({ name, strong, hidden, locked, lines }: SketchLayer) => {
		const head = JSON.stringify({
			name,
			...(strong === 1 ? {} : { strong }),
			...(hidden ? { hidden } : {}),
			...(locked ? { locked } : {}),
		});
		return `${head.slice(0, -1)},"lines":[\n${linesText(lines, known)}\n]}`;
	};
	const page = ({ name, hidden, paper, layers }: SketchPage) => {
		const head = JSON.stringify({
			name,
			...(hidden ? { hidden } : {}),
			...(paper
				? {
						paper: {
							at: rounded(paper.at, 1e4),
							right: rounded(paper.right, 1e7),
							up: rounded(paper.up, 1e7),
							size: rounded(paper.size, 1e4),
							solid: paper.solid,
						},
					}
				: {}),
		});
		return `${head.slice(0, -1)},"layers":[\n${layers.map(layer).join(",\n")}\n]}`;
	};
	const head = `{"format":"${SKETCH_FORMAT}","version":${SKETCH_VERSION},"pages":[`;
	return `${head}\n${sketch.pages.map(page).join(",\n")}\n]}\n`;
}

/** A few letters that tell one file's text from another's; "" for no file. */
export function sketchMark(text: string | null): string {
	if (text === null) return "";
	let [a, b] = [0x811c9dc5, 0x1b873593];
	for (let i = 0; i < text.length; i++) {
		a = Math.imul(a ^ text.charCodeAt(i), 0x01000193);
		b = Math.imul(b ^ text.charCodeAt(i), 0x85ebca6b) + a;
	}
	return [text.length, a, b].map((v) => (v >>> 0).toString(16)).join("-");
}

type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose =>
	typeof v === "object" && v !== null && !Array.isArray(v);
class Refused extends Error {}
const refuse = (why: string): never => {
	throw new Refused(why);
};

const numberOf = (v: unknown, least: number, most: number, what: string): number =>
	typeof v === "number" && v >= least && v <= most
		? v
		: refuse(`${what} is not a number it can be`);
const vectorOf = (v: unknown, most: number, what: string): Vec =>
	Array.isArray(v) && v.length === 3
		? (v.map((x) => numberOf(x, -most, most, what)) as Vec)
		: refuse(`${what} is not three numbers`);
const listOf = (v: unknown, most: number, what: string): unknown[] =>
	Array.isArray(v) && v.length <= most ? v : refuse(`its ${what} are no list, or too many`);
const nameOf = (v: unknown): string => (typeof v === "string" ? v.slice(0, 100) : "");
/** The furthest off a place may be, studs. */
const FAR = 1e7;

/** The camera a line was drawn from; none where that is not one: the line is no worse for it. */
function readView(from: unknown): Pick<SketchLine, "view"> {
	if (!Array.isArray(from) || from.length !== 7) return {};
	if (!from.every((v) => typeof v === "number" && Math.abs(v) <= FAR)) return {};
	const [x, y, z, yaw, pitch, dist, fov] = from as number[];
	const isOne = dist > 0 && Math.abs(pitch) <= 90 && fov > 0 && fov < 180;
	return isOne ? { view: { eye: [x, y, z], yaw, pitch, dist, fov } } : {};
}

/** What a line has beside its width and its points: of one by itself, or of several alike. */
function readHead(from: Loose): Shared {
	const { kind, colour } = from;
	if (!LINE_KINDS.includes(kind as LineKind)) return refuse("a line is of a kind not known here");
	if (typeof colour !== "string" || !/^#[0-9a-f]{6}$/.test(colour))
		return refuse("a line's colour is not #rrggbb");
	const lies =
		from.group === undefined
			? {}
			: {
					lies: {
						out: vectorOf(from.out, 1.001, "a line's `out`"),
						eye: vectorOf(from.eye, FAR, "a line's `eye`"),
						group: numberOf(from.group, 1, 1e9, "a line's `group`"),
					},
				};
	return {
		...lies,
		...(from.note === true ? { note: true } : {}),
		...(from.used === true ? { used: true } : {}),
		kind: kind as LineKind,
		colour,
		strong: numberOf(from.strong ?? 1, 0, 1, "a line's `strong`"),
		...readView(from.view),
		...(nameOf(from.name) ? { name: nameOf(from.name) } : {}),
		...(from.hidden === true ? { hidden: true } : {}),
	};
}

/** Lines alike, each packed; `lost` is told of one that is damaged. */
function readAlike(from: Loose, packed: unknown[], lost: () => void): SketchLine[] {
	const head = readHead(from);
	const shared = headOf(head);
	return packed.flatMap((text) => {
		const pack = typeof text === "string" ? packOf(text) : null;
		if (pack !== null && pack > PACK) return refuse("it is from a newer Roswaal");
		const own =
			pack === null ? null : unpackLine(text as string, head.lies?.out, SKETCH_MOST.points);
		if (!own || own.points.some((v) => !(Math.abs(v) <= FAR))) {
			lost();
			return [];
		}
		const line: SketchLine = { ...head, ...own };
		// As it was written: a line that nothing is done to is never packed anew.
		texts.set(line, { head: shared, text: text as string });
		return [line];
	});
}

/** One line by itself. */
function readLine(from: Loose): SketchLine {
	const { of } = from;
	const head = readHead(from);
	const at = vectorOf(from.at, FAR, "a line's `at`");
	const step = numberOf(from.step, 1e-9, 1e3, "a line's `step`");
	const has = typeof of === "string" ? [...of].map((letter) => LETTERS.indexOf(letter)) : [-1];
	if (has.length === 0 || has.length > POINT || has.includes(-1) || new Set(has).size < has.length)
		return refuse("a line's `of` is not letters of xyzpl");
	const numbers = listOf(from.points, SKETCH_MOST.points * has.length, "points");
	if (numbers.length === 0 || numbers.length % has.length > 0)
		return refuse("a line's points are not whole");
	const points = new Float64Array((numbers.length / has.length) * POINT);
	const now = [0, 0, 0, 0, 0];
	numbers.forEach((v, i) => {
		if (!Number.isSafeInteger(v)) refuse("a line's points are not whole numbers");
		const k = has[i % has.length];
		now[k] += v as number;
		if (i % has.length < has.length - 1) return;
		const o = Math.floor(i / has.length) * POINT;
		for (let a = 0; a < 3; a++) {
			points[o + a] = at[a] + now[a] * step;
			if (Math.abs(points[o + a]) > FAR) refuse("a line goes too far");
		}
		for (let a = 3; a < POINT; a++) points[o + a] = Math.min(1, Math.max(0, now[a] / PRESS_STEP));
	});
	const line = { ...head, wide: numberOf(from.wide, 1e-6, 1e4, "a line's `wide`"), points };
	if (step !== stepOf(line.wide) || at.some((v) => Math.round(v * FIRST_STEP) / FIRST_STEP !== v))
		own.set(line, JSON.stringify(from));
	return line;
}

function readPaper(from: unknown): Paper {
	if (!isObject(from)) return refuse("a paper is no object");
	const right = vectorOf(from.right, 1.001, "a paper's `right`");
	const up = vectorOf(from.up, 1.001, "a paper's `up`");
	const across = right[0] * up[0] + right[1] * up[1] + right[2] * up[2];
	const long = [right, up].map((v) => Math.hypot(...v));
	if (Math.abs(across) > 1e-3 || long.some((v) => Math.abs(v - 1) > 1e-3))
		return refuse("a paper's `right` and `up` are not square to each other and 1 long");
	const [wide, high] = listOf(from.size, 2, "sizes");
	return {
		at: vectorOf(from.at, FAR, "a paper's `at`"),
		right,
		up,
		size: [numberOf(wide, 1e-3, 1e5, "a size"), numberOf(high, 1e-3, 1e5, "a size")],
		solid: numberOf(from.solid ?? 1, 0, 1, "a paper's `solid`"),
	};
}

/** The run of `known` that `from` names. */
function runOf(from: unknown, known: readonly SketchLine[]): readonly SketchLine[] {
	const [first, many] = listOf(from, 2, "runs of lines");
	numberOf(first, 0, known.length, "a run's first line");
	numberOf(many, 1, known.length - (first as number), "a run's length");
	return known.slice(first as number, (first as number) + (many as number));
}

/** A line of a file that is one packed line and no more. */
const WHOLE = /^"p\d+:[\w-]*",?\r?$/;
/** The same with something wrong in it. */
const BROKEN = /^\s*"?p\d*:/;

/** `text` as JSON. Where it is none, lines of it that are damaged are read as empty ones; else it is refused. */
function parsed(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		const lines = text.split("\n");
		const mended = lines.map((line, i) => {
			if (WHOLE.test(line) || !BROKEN.test(line)) return line;
			return `""${/^\s*\]/.test(lines[i + 1] ?? "") ? "" : ","}`;
		});
		try {
			return JSON.parse(mended.join("\n"));
		} catch {
			return refuse("it is not JSON");
		}
	}
}

/**
 * The sketch in `text`, and how many lines of it were `lost`, damaged; or, in
 * words, why it cannot be read here. `known`: the lines it was written beside.
 */
export function readSketch(
	text: string,
	known?: readonly SketchLine[],
): { sketch: Sketch; lost: number } | { problem: string } {
	try {
		const from = parsed(text);
		let lost = 0;
		if (!isObject(from) || from.format !== SKETCH_FORMAT) return refuse("it is no sketch file");
		if (typeof from.version !== "number") return refuse("it does not say its version");
		if (from.version > SKETCH_VERSION) return refuse("it is from a newer Roswaal");
		let left = SKETCH_MOST.lines;
		const pages = listOf(from.pages, SKETCH_MOST.pages, "pages").map((page): SketchPage => {
			if (!isObject(page)) return refuse("a page is no object");
			const layers = listOf(page.layers ?? [], SKETCH_MOST.layers, "layers").map((layer) => {
				if (!isObject(layer)) return refuse("a layer is no object");
				const lines = listOf(layer.lines ?? [], left, "lines").flatMap((line) => {
					if (known && Array.isArray(line)) return runOf(line, known);
					if (!isObject(line)) return refuse("a line is no object");
					const { points } = line;
					// Numbers are of one line, and texts of one each.
					if (!Array.isArray(points) || typeof points[0] !== "string") return readLine(line);
					return readAlike(line, listOf(points, left, "lines"), () => lost++);
				});
				left -= lines.length;
				if (left < 0) return refuse("its lines are too many");
				return {
					id: pageId(),
					name: nameOf(layer.name) || "Lines",
					strong: numberOf(layer.strong ?? 1, 0, 1, "a layer's `strong`"),
					hidden: layer.hidden === true,
					locked: layer.locked === true,
					lines,
				};
			});
			return {
				id: pageId(),
				name: nameOf(page.name) || "Paper",
				hidden: page.hidden === true,
				paper: page.paper === undefined ? null : readPaper(page.paper),
				layers: layers.length > 0 ? layers : [newLayer()],
			};
		});
		return { sketch: { pages }, lost };
	} catch (err) {
		if (err instanceof Refused) return { problem: err.message };
		throw err;
	}
}
