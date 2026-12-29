/**
 * What makes one state of a sketch into another, as something that can be
 * done to a third: the lines that went and those that came, and what was set
 * of a layer or a page. Two hands draw in one sketch by it, on two devices,
 * and each takes back its own: what one did is done to what is there now, and
 * all that the other drew meanwhile stays.
 *
 * A line is known by what it looks like (`lineMark`), so that both sides mean
 * the same one. A change that finds a line gone leaves it gone, one that puts
 * a line that is there already leaves it once, and so doing it twice is doing
 * it once.
 *
 * It is sent as text, its lines as a sketch file has them, and is read with
 * all the checks a file is read with (`readChange`).
 */

import {
	changedPage,
	lineCount,
	SKETCH_MOST,
	type Sketch,
	type SketchLayer,
	type SketchLine,
	type SketchPage,
} from "./sketch.js";
import { linesAsText, linesIn, readSketch, SKETCH_FORMAT, SKETCH_VERSION } from "./sketchFile.js";

type LayerHead = Omit<SketchLayer, "lines">;
type PageHead = Omit<SketchPage, "layers">;
/** Lines that go one after another, over the one with the mark `after`; null, under all. */
interface Put {
	after: string | null;
	lines: readonly SketchLine[];
}
type Op =
	/** `page` over the first `at` pages, with nothing on it. */
	| { op: "page"; page: PageHead; at: number }
	| { op: "pageSet"; page: number; name?: string; hidden?: boolean }
	/** Goes, unless somebody drew on it meanwhile. */
	| { op: "pageGone"; page: number }
	| { op: "layer"; page: PageHead; layer: LayerHead; under: number | null }
	| {
			op: "layerSet";
			layer: number;
			name?: string;
			strong?: number;
			hidden?: boolean;
			locked?: boolean;
	  }
	| { op: "layerGone"; layer: number }
	| { op: "order"; page: number; layers: readonly number[] }
	/** On `layer`, which is made again where it is gone: nothing drawn is lost by it. */
	| {
			op: "lines";
			page: PageHead;
			layer: LayerHead;
			gone: readonly string[];
			put: readonly Put[];
	  };
export type SketchChange = readonly Op[];

// -- a line by what it looks like ----------------------------------------------------------

const marks = new WeakMap<SketchLine, string>();
/** The same for a line on every device that has it, whatever it is called there, and whether it is shown. */
export function lineMark(line: SketchLine): string {
	let mark = marks.get(line);
	if (!mark) {
		const { points, kind, colour, wide, strong, lies, note } = line;
		const head = JSON.stringify([
			kind,
			colour,
			wide,
			strong,
			lies?.out,
			lies?.eye,
			lies?.group,
			!!note,
		]);
		const bytes = new Uint8Array(points.buffer, points.byteOffset, points.byteLength);
		let [a, b] = [0x811c9dc5, 0x1b873593];
		const mix = (v: number) => {
			a = Math.imul(a ^ v, 0x01000193);
			b = Math.imul(b ^ v, 0x85ebca6b) + a;
		};
		for (let i = 0; i < head.length; i++) mix(head.charCodeAt(i));
		for (let i = 0; i < bytes.length; i++) mix(bytes[i]);
		mark = [points.length, a, b].map((v) => (v >>> 0).toString(36)).join("-");
		marks.set(line, mark);
	}
	return mark;
}
/** Whether two of one mark are the same in what the mark leaves out. */
const isAlike = (a: SketchLine, b: SketchLine) =>
	a.name === b.name && !!a.hidden === !!b.hidden && !!a.used === !!b.used;

// -- what changed ----------------------------------------------------------------------------

const headOf = ({ lines: _, ...head }: SketchLayer): LayerHead => head;
const pageHead = ({ layers: _, ...head }: SketchPage): PageHead => head;
const NONE: readonly SketchLine[] = [];

function linesChanged(
	page: SketchPage,
	layer: SketchLayer,
	was: readonly SketchLine[],
	now: readonly SketchLine[],
	told: (lines: readonly SketchLine[]) => void,
): Op[] {
	if (was === now) return [];
	let from = 0;
	while (from < was.length && from < now.length && was[from] === now[from]) from++;
	let end = 0;
	const least = Math.min(was.length, now.length) - from;
	while (end < least && was[was.length - 1 - end] === now[now.length - 1 - end]) end++;
	const [old, fresh] = [was.slice(from, was.length - end), now.slice(from, now.length - end)];
	const [had, has] = [new Set(old), new Set(fresh)];
	told(fresh.filter((line) => !had.has(line)));
	const put: { after: string | null; lines: SketchLine[] }[] = [];
	let run: SketchLine[] | null = null;
	fresh.forEach((line, i) => {
		if (had.has(line)) {
			run = null;
			return;
		}
		if (!run) {
			run = [];
			const before = now[from + i - 1];
			put.push({ after: before ? lineMark(before) : null, lines: run });
		}
		run.push(line);
	});
	const gone = old.filter((line) => !has.has(line)).map(lineMark);
	if (gone.length + put.length === 0) return [];
	return [{ op: "lines", page: pageHead(page), layer: headOf(layer), gone, put }];
}

/** What makes `was` into `now`; null for nothing. `told` is given the lines that came, before any is named. */
export function sketchChange(
	was: Sketch,
	now: Sketch,
	told: (lines: readonly SketchLine[]) => void = () => undefined,
): SketchChange | null {
	if (was === now) return null;
	const ops: Op[] = [];
	const [before, after] = [was, now].map(({ pages }) => new Map(pages.map((p) => [p.id, p])));
	const layersOf = (sketch: Sketch) =>
		new Map(sketch.pages.flatMap((page) => page.layers.map((layer) => [layer.id, layer] as const)));
	const [had, has] = [layersOf(was), layersOf(now)];
	now.pages.forEach((page, at) => {
		const old = before.get(page.id);
		if (old === page) return;
		if (!old) ops.push({ op: "page", page: pageHead(page), at });
		else if (old.name !== page.name || old.hidden !== page.hidden)
			ops.push({ op: "pageSet", page: page.id, name: page.name, hidden: page.hidden });
		page.layers.forEach((layer, i) => {
			const own = had.get(layer.id);
			if (own === layer) return;
			if (!own) {
				const under = page.layers.slice(i + 1).find(({ id }) => had.has(id))?.id ?? null;
				ops.push({ op: "layer", page: pageHead(page), layer: headOf(layer), under });
			} else {
				const { name, strong, hidden, locked } = layer;
				if (
					own.name !== name ||
					own.strong !== strong ||
					own.hidden !== hidden ||
					own.locked !== locked
				)
					ops.push({ op: "layerSet", layer: layer.id, name, strong, hidden, locked });
			}
			ops.push(...linesChanged(page, layer, own?.lines ?? NONE, layer.lines, told));
		});
		const order = page.layers.map(({ id }) => id);
		const kept = old?.layers.map(({ id }) => id).filter((id) => has.has(id)) ?? [];
		const same = order.filter((id) => kept.includes(id));
		if (same.some((id, i) => id !== kept[i]))
			ops.push({ op: "order", page: page.id, layers: order });
	});
	for (const page of was.pages) {
		for (const layer of page.layers)
			if (!has.has(layer.id)) {
				ops.push(...linesChanged(page, layer, layer.lines, NONE, told));
				ops.push({ op: "layerGone", layer: layer.id });
			}
		if (!after.has(page.id)) ops.push({ op: "pageGone", page: page.id });
	}
	return ops.length > 0 ? ops : null;
}

// -- done to what is there ---------------------------------------------------------------------

/** Where the last line of `lines` with `mark` is; -1 for none. */
function placeOf(lines: readonly SketchLine[], mark: string): number {
	// Most often it is one of the last.
	for (let i = lines.length - 1; i >= 0; i--) if (lineMark(lines[i]) === mark) return i;
	return -1;
}

/** A few are looked for one by one; more than this by a list of where each is. */
const FEW = 8;

function withPut(was: readonly SketchLine[], gone: readonly string[], put: readonly Put[]) {
	const marksIn = put.reduce((n, { lines }) => n + 1 + lines.length, gone.length);
	const lines = marksIn > FEW ? withMany(was, gone, put) : withFew(was, gone, put);
	return lines.length === was.length && lines.every((line, i) => line === was[i]) ? was : lines;
}

/** One line after another, so that one is put in or taken out without moving the rest. */
interface Link {
	line: SketchLine | null;
	before: Link;
	next: Link;
}

/** As `withFew`, in time that grows with what there is and not with that times what is asked. */
function withMany(was: readonly SketchLine[], gone: readonly string[], put: readonly Put[]) {
	const ends = { line: null } as unknown as Link;
	ends.before = ends.next = ends;
	const addAfter = (at: Link, line: SketchLine): Link => {
		const link: Link = { line, before: at, next: at.next };
		at.next.before = link;
		at.next = link;
		return link;
	};
	// The last of each mark at the end of its list.
	const at = new Map<string, Link[]>();
	const known = (mark: string, link: Link) => {
		const all = at.get(mark);
		if (all) all.push(link);
		else at.set(mark, [link]);
	};
	for (const line of was) known(lineMark(line), addAfter(ends.before, line));
	const find = (mark: string) => at.get(mark)?.at(-1);
	for (const mark of gone) {
		const link = at.get(mark)?.pop();
		if (!link) continue;
		link.before.next = link.next;
		link.next.before = link.before;
	}
	for (const { after, lines: fresh } of put) {
		const own = fresh.filter((line) => !find(lineMark(line)));
		// What it was drawn over is gone: over all there is.
		let to = after === null ? ends : (find(after) ?? ends.before);
		for (const line of own) {
			to = addAfter(to, line);
			known(lineMark(line), to);
		}
	}
	const lines: SketchLine[] = [];
	for (let link = ends.next; link.line; link = link.next) lines.push(link.line);
	return lines;
}

function withFew(was: readonly SketchLine[], gone: readonly string[], put: readonly Put[]) {
	const lines = [...was];
	for (const mark of gone) {
		const at = placeOf(lines, mark);
		if (at >= 0) lines.splice(at, 1);
	}
	for (const { after, lines: fresh } of put) {
		const own = fresh.filter((line) => placeOf(lines, lineMark(line)) < 0);
		const at = after === null ? 0 : placeOf(lines, after) + 1;
		// What it was drawn over is gone: over all there is.
		lines.splice(after !== null && at === 0 ? lines.length : at, 0, ...own);
	}
	return lines;
}

/** `sketch` with `change` done to it: itself where that comes to nothing. */
export function withChange(sketch: Sketch, change: SketchChange): Sketch {
	let now = sketch;
	/** The page meant: that one, or for what lies in the place itself the one there is for that. */
	const pageOf = (head: PageHead): SketchPage | undefined =>
		now.pages.find(({ id }) => id === head.id) ??
		(head.paper ? undefined : now.pages.find(({ paper }) => !paper));
	const pageFor = (head: PageHead): SketchPage => {
		const there = pageOf(head);
		if (there) return there;
		const page = { ...head, layers: [] };
		now = { pages: head.paper ? [...now.pages, page] : [page, ...now.pages] };
		return page;
	};
	const layerPage = (id: number) => now.pages.find(({ layers }) => layers.some((l) => l.id === id));
	const setLayer = (id: number, to: (layer: SketchLayer) => SketchLayer) => {
		const page = layerPage(id);
		if (!page) return;
		const layers = page.layers.map((layer) => (layer.id === id ? to(layer) : layer));
		if (layers.some((layer, i) => layer !== page.layers[i]))
			now = changedPage(now, page.id, (own) => ({ ...own, layers }));
	};
	for (const op of change)
		switch (op.op) {
			case "page": {
				if (pageOf(op.page)) break;
				const pages = [...now.pages];
				pages.splice(op.at, 0, { ...op.page, layers: [] });
				now = { pages };
				break;
			}
			case "pageSet": {
				const { name, hidden } = op;
				now = changedPage(now, op.page, (page) => ({
					...page,
					...(name === undefined ? {} : { name }),
					...(hidden === undefined ? {} : { hidden }),
				}));
				break;
			}
			case "pageGone": {
				const page = now.pages.find(({ id }) => id === op.page);
				if (page?.layers.every(({ lines }) => lines.length === 0))
					now = { pages: now.pages.filter((one) => one !== page) };
				break;
			}
			case "layer": {
				if (layerPage(op.layer.id)) break;
				const { id } = pageFor(op.page);
				now = changedPage(now, id, (page) => {
					const layers = [...page.layers];
					const at = op.under === null ? -1 : layers.findIndex((l) => l.id === op.under);
					layers.splice(at < 0 ? layers.length : at, 0, { ...op.layer, lines: [] });
					return { ...page, layers };
				});
				break;
			}
			case "layerSet": {
				const { op: _, layer: id, ...set } = op;
				setLayer(id, (layer) => ({ ...layer, ...set }));
				break;
			}
			case "layerGone": {
				const page = layerPage(op.layer);
				const layer = page?.layers.find(({ id }) => id === op.layer);
				if (page && layer?.lines.length === 0)
					now = changedPage(now, page.id, (own) => ({
						...own,
						layers: own.layers.filter((one) => one !== layer),
					}));
				break;
			}
			case "order": {
				const at = new Map(op.layers.map((id, i) => [id, i]));
				now = changedPage(now, op.page, (page) => {
					const known = page.layers.filter(({ id }) => at.has(id));
					known.sort((a, b) => (at.get(a.id) ?? 0) - (at.get(b.id) ?? 0));
					// One it does not know of stays where it is.
					return {
						...page,
						layers: page.layers.map((l) => (at.has(l.id) ? (known.shift() ?? l) : l)),
					};
				});
				break;
			}
			case "lines": {
				if (!layerPage(op.layer.id)) {
					if (op.put.length === 0) break;
					const { id } = pageFor(op.page);
					now = changedPage(now, id, (page) => ({
						...page,
						layers: [...page.layers, { ...op.layer, lines: [] }],
					}));
				}
				setLayer(op.layer.id, (layer) => {
					const lines = withPut(layer.lines, op.gone, op.put);
					return lines === layer.lines ? layer : { ...layer, lines };
				});
				break;
			}
		}
	return now;
}

/**
 * `now` with what it has alike with `was` taken from there, and `was` itself
 * where that is all of it. `known`: lines there are here already, by their
 * marks. So what was drawn here stays the same line, drawn once, as the word
 * of it comes back.
 */
export function settled(
	was: Sketch,
	now: Sketch,
	known: (mark: string) => SketchLine | undefined = () => undefined,
): Sketch {
	const pages = new Map(was.pages.map((page) => [page.id, page]));
	const layers = new Map(was.pages.flatMap((page) => page.layers.map((l) => [l.id, l] as const)));
	const sameList = <T>(a: readonly T[], b: readonly T[]) =>
		a.length === b.length && a.every((one, i) => one === b[i]);
	const sameHead = (a: object, b: object, but: string) =>
		(Object.keys(b) as (keyof typeof b)[]).every(
			(k) => k === but || a[k] === b[k] || JSON.stringify(a[k]) === JSON.stringify(b[k]),
		);
	const next = now.pages.map((page) => {
		const old = pages.get(page.id);
		if (old === page) return page;
		const own = page.layers.map((layer) => {
			const had = layers.get(layer.id);
			if (had === layer) return layer;
			const lines = layer.lines.map((line) => {
				const here = known(lineMark(line));
				return here && isAlike(here, line) ? here : line;
			});
			const same = had && sameList(had.lines, lines);
			if (same && sameHead(had, layer, "lines")) return had;
			return { ...layer, lines: same ? had.lines : lines };
		});
		if (old && sameList(old.layers, own) && sameHead(old, page, "layers")) return old;
		return { ...page, layers: own };
	});
	return sameList(was.pages, next) ? was : { pages: next };
}

// -- on the way ---------------------------------------------------------------------------------

/** A change as it is sent and kept: plain, its lines as text. */
export type ChangeSent = readonly Record<string, unknown>[];

const wrapped = (text: string) =>
	`{"format":"${SKETCH_FORMAT}","version":${SKETCH_VERSION},"pages":[{"name":"","layers":[{"name":"","lines":[${text}]}]}]}`;

export function changeSent(change: SketchChange): ChangeSent {
	return change.map((op) => {
		if (op.op !== "lines") return op;
		return {
			...op,
			put: op.put.map(({ after, lines }) => {
				const text = linesAsText(lines);
				// It is known from here on by the mark it has once it is read there, to the last digit.
				const read = readSketch(wrapped(text));
				if ("sketch" in read)
					linesIn(read.sketch).forEach((line, i) => marks.set(lines[i], lineMark(line)));
				return { after, text };
			}),
		};
	});
}
/** Those lines of a change that are new, marked as they will be known there: before a change over them is worked out. */
export function markSent(lines: readonly SketchLine[]): void {
	for (const line of lines) if (!marks.has(line)) changeSent([alone(line)]);
}
const EMPTY_HEAD: LayerHead = { id: 1, name: "", strong: 1, hidden: false, locked: false };
const alone = (line: SketchLine): Op => ({
	...{ op: "lines", page: { id: 1, name: "", hidden: false, paper: null }, layer: EMPTY_HEAD },
	...{ gone: [], put: [{ after: null, lines: [line] }] },
});

/** The most of a change: more is none a hand makes. Marks: every line there may be gone, and as many come. */
const MOST_OPS = 400;
const MOST_MARKS = 2 * SKETCH_MOST.lines;
const MARK = /^[0-9a-z]{1,8}(-[0-9a-z]{1,8}){2}$/;

class Refused extends Error {}
const refuse = (why: string): never => {
	throw new Refused(why);
};
type Loose = Record<string, unknown>;
const looseOf = (v: unknown): Loose =>
	typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Loose) : refuse("not a change");
const idOf = (v: unknown): number =>
	typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : refuse("an id is none");
const listOf = (v: unknown, most: number): unknown[] =>
	Array.isArray(v) && v.length <= most ? v : refuse("a list is none, or too long");
const markOf = (v: unknown): string =>
	typeof v === "string" && MARK.test(v) ? v : refuse("a line's mark is none");

/** A page and a layer by the checks of a file; their ids are the sender's. */
function headsOf(page: unknown, layer: unknown): { page: PageHead; layer: LayerHead } {
	const [p, l] = [looseOf(page), looseOf(layer)];
	const { name, hidden, paper } = p;
	const own = { name: l.name, strong: l.strong, hidden: l.hidden, locked: l.locked, lines: [] };
	const read = readSketch(
		JSON.stringify({
			...{ format: SKETCH_FORMAT, version: SKETCH_VERSION },
			pages: [{ name, hidden, ...(paper === null ? {} : { paper }), layers: [own] }],
		}),
	);
	if ("problem" in read) return refuse(read.problem);
	const [found] = read.sketch.pages;
	return {
		page: { ...pageHead(found), id: idOf(p.id) },
		layer: { ...headOf(found.layers[0]), id: idOf(l.id) },
	};
}
function putOf(from: unknown): Put {
	const { after, text } = looseOf(from);
	if (typeof text !== "string") return refuse("its lines are no text");
	const read = readSketch(wrapped(text));
	if ("problem" in read) return refuse(read.problem);
	const { pages } = read.sketch;
	if (read.lost > 0 || pages.length !== 1 || pages[0].layers.length !== 1)
		return refuse("a line is damaged");
	return { after: after === null ? null : markOf(after), lines: pages[0].layers[0].lines };
}
const NO_LAYER = { name: "", strong: 1 };
const NO_PAGE = { name: "", hidden: false, paper: null };

function readOp(from: unknown): Op {
	const op = looseOf(from);
	switch (op.op) {
		case "page":
			return {
				op: "page",
				page: headsOf(op.page, { ...NO_LAYER, id: 1 }).page,
				at: Math.min(SKETCH_MOST.pages, Math.max(0, Math.trunc(Number(op.at)) || 0)),
			};
		case "pageSet": {
			const { name, hidden } = headsOf({ ...NO_PAGE, ...op, id: 1 }, { ...NO_LAYER, id: 1 }).page;
			return { op: "pageSet", page: idOf(op.page), name, hidden };
		}
		case "pageGone":
			return { op: "pageGone", page: idOf(op.page) };
		case "layer":
			return {
				op: "layer",
				...headsOf(op.page, op.layer),
				under: op.under === null ? null : idOf(op.under),
			};
		case "layerSet": {
			const { name, strong, hidden, locked } = headsOf(
				{ ...NO_PAGE, id: 1 },
				{ ...op, id: 1 },
			).layer;
			return { op: "layerSet", layer: idOf(op.layer), name, strong, hidden, locked };
		}
		case "layerGone":
			return { op: "layerGone", layer: idOf(op.layer) };
		case "order":
			return {
				op: "order",
				page: idOf(op.page),
				layers: listOf(op.layers, SKETCH_MOST.layers).map(idOf),
			};
		case "lines":
			return {
				op: "lines",
				...headsOf(op.page, op.layer),
				gone: listOf(op.gone, SKETCH_MOST.lines).map(markOf),
				put: listOf(op.put, SKETCH_MOST.lines).map(putOf),
			};
		default:
			return refuse("it is of a kind not known here");
	}
}

/** What was sent, with all the checks a file has; or, in words, why it is not taken. Never throws. */
export function readChange(from: unknown): { change: SketchChange } | { problem: string } {
	try {
		const ops = listOf(from, MOST_OPS);
		let marksIn = 0;
		for (const op of ops)
			for (const list of [looseOf(op).gone, looseOf(op).put])
				if (Array.isArray(list)) marksIn += list.length;
		if (marksIn > MOST_MARKS) refuse("it is of too many lines");
		return { change: ops.map(readOp) };
	} catch (err) {
		return { problem: err instanceof Refused ? err.message : "it cannot be read" };
	}
}

/** Each step over lines goes through all of its layer: so many steps, times the lines there are. */
const MOST_WALKED = 100 * SKETCH_MOST.lines;
/** Why `change` from another hand is not done to `sketch`: it would hold up everything. Null where it is no matter. */
export function tooDear(sketch: Sketch, change: SketchChange): string | null {
	const steps = change.filter(({ op }) => op === "lines").length;
	return steps * lineCount(sketch) > MOST_WALKED ? "That is too much at once." : null;
}

/** Why `sketch` cannot be what there is: past what a file may hold. Null where it can. */
export function tooMuch(sketch: Sketch): string | null {
	if (lineCount(sketch) > SKETCH_MOST.lines)
		return `${SKETCH_MOST.lines.toLocaleString("en-GB")} lines is the most.`;
	if (sketch.pages.length > SKETCH_MOST.pages) return "There are too many papers.";
	return sketch.pages.some(({ layers }) => layers.length > SKETCH_MOST.layers)
		? "There are too many layers."
		: null;
}
