/**
 * A sketch as an editor tells a second view of it: whole once, and after that
 * as what changed. Nothing in a sketch is ever written into
 * (`core/sketches/sketch.ts`), so what changed is told by what is another
 * object, and a line drawn costs that line, however many there are.
 */

import type {
	Sketch,
	SketchLayer,
	SketchLine,
	SketchPage,
} from "../../../../core/sketches/sketch.js";
import type { Dye, PencilPage } from "../viewport/pencil.js";
import type { HandTold } from "./handTold.js";

/** Of a layer's lines as they were: `gone` of them from `from` on, where `put` go. */
interface LinesTold {
	from: number;
	gone: number;
	put: readonly SketchLine[];
}
type LayerTold = Omit<SketchLayer, "lines"> & { lines: readonly LinesTold[] | null };
/** The line a hand is drawing: its joints as they are now, and what it is drawn on. */
export interface LineUnderWay {
	runs: readonly Float32Array[];
	line: Dye;
	paper: PencilPage["paper"];
	air: boolean;
	strong: number;
}

/** `layers` null: the page is as it was, all of it. */
type PageTold = Omit<SketchPage, "layers"> & { layers: readonly LayerTold[] | null };

export interface SketchTold {
	/** None of it is shown. */
	hidden: boolean;
	pages: readonly PageTold[];
	/** Which sketch it is: the project and the file it is of. */
	of?: string;
	/** Of each second view that draws, by its id, the last of its changes that is in this. */
	acts?: Readonly<Record<string, number>>;
	/** With the pages, so that it goes from over them just as it is one of theirs. */
	hand: HandTold;
}

const NONE: readonly SketchLine[] = [];

/**
 * What makes the one list into the other, place by place: rubbing out changes
 * a line here and one there, and all between them stay as they are.
 */
function linesTold(
	was: readonly SketchLine[],
	now: readonly SketchLine[],
): readonly LinesTold[] | null {
	if (was === now) return null;
	let from = 0;
	while (from < was.length && from < now.length && was[from] === now[from]) from++;
	let end = 0;
	while (
		end < was.length - from &&
		end < now.length - from &&
		was[was.length - 1 - end] === now[now.length - 1 - end]
	)
		end++;
	const [wasEnd, nowEnd] = [was.length - end, now.length - end];
	const at = new Map<SketchLine, number>();
	for (let i = from; i < wasEnd; i++) at.set(was[i], i);
	const out: LinesTold[] = [];
	let next = from;
	let put: SketchLine[] = [];
	const cut = (to: number) => {
		if (to > next || put.length > 0) out.push({ from: next, gone: to - next, put });
		put = [];
	};
	for (let i = from; i < nowEnd; i++) {
		const stood = at.get(now[i]);
		// One that has been put further down goes with those that came.
		if (stood === undefined || stood < next) put.push(now[i]);
		else {
			cut(stood);
			next = stood + 1;
		}
	}
	cut(wasEnd);
	return out;
}

/** What makes `was` into `now`; `was` null: all of it. */
export function sketchTold(
	was: Sketch | null,
	now: Sketch,
	hidden: boolean,
	hand: HandTold = { n: 0, hand: null },
): SketchTold {
	const pages = new Map(was?.pages.map((page) => [page.id, page]));
	return {
		hidden,
		hand,
		pages: now.pages.map((page) => {
			const old = pages.get(page.id);
			if (old === page) return { ...page, layers: null };
			const layers = new Map(old?.layers.map((layer) => [layer.id, layer.lines]));
			return {
				...page,
				layers: page.layers.map(({ lines, ...layer }) => ({
					...layer,
					// One that has just been made has none to go by, though it may have none itself.
					lines: linesTold(layers.get(layer.id) ?? NONE, lines),
				})),
			};
		}),
	};
}

/** `was` as `told` says it is now; null where that is of another sketch than `was`. */
export function sketchHeard(was: Sketch, { pages }: SketchTold): Sketch | null {
	const known = new Map(was.pages.map((page) => [page.id, page]));
	const out: SketchPage[] = [];
	for (const { layers, ...page } of pages) {
		const old = known.get(page.id);
		if (!layers) {
			if (!old) return null;
			out.push(old);
			continue;
		}
		const had = new Map(old?.layers.map((layer) => [layer.id, layer.lines]));
		const now: SketchLayer[] = [];
		for (const { lines, ...layer } of layers) {
			const own = had.get(layer.id) ?? NONE;
			const next: SketchLine[] = [];
			let at = 0;
			for (const { from, gone, put } of lines ?? []) {
				if (from < at || from + gone > own.length) return null;
				for (; at < from; at++) next.push(own[at]);
				for (const line of put) next.push(line);
				at = from + gone;
			}
			for (; lines && at < own.length; at++) next.push(own[at]);
			now.push({ ...layer, lines: lines ? next : own });
		}
		out.push({ ...page, layers: now });
	}
	return { pages: out };
}
