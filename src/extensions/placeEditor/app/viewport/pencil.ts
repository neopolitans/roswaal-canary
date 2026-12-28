/**
 * Sketches in the view (`core/sketches/`): what both renderers are given of
 * them, in what order it is drawn, and the shaders it is drawn by.
 * `pencilGpu.ts` and `pencilGl.ts` draw it.
 *
 * It is laid over the finished picture, at the screen's own pixels: no light,
 * exposure or antialiasing of the place's reaches it, and a place with no
 * sketch shown builds nothing and draws nothing for one. The place's depth is
 * read for what stands before it, never written.
 *
 * A line is a row for each of its joints, and each two of them are one box in
 * which every pixel works out how far it is from the line itself: on a paper
 * in the paper's own flat, else on the screen. An edge is then as sharp from
 * an inch away as from across the street, at any slant.
 *
 * Pencil darkens where it goes over itself. What is seen through, a
 * highlighter, a wash and thin ink, is even there: each such line is drawn a
 * few times over, its strongest parts first, and each place of the screen
 * keeps the first of a line it is given, by an order kept beside the picture.
 *
 * While a hand draws, the picture as it was is kept with all the rest of the
 * sketch on it (`PencilLook.keeps`), and only the line in hand is drawn anew
 * over it: that costs the same in any place, with three lines or three
 * thousand.
 */

import { JOINT } from "../../../../core/sketches/line.js";
import {
	boxOf,
	LINE_KINDS,
	type LineKind,
	lineBox,
	lineJoints,
	outOf,
	type Paper,
	type SketchLine,
} from "../../../../core/sketches/sketch.js";
import { type Mat4, multiply } from "./math.js";

/** Words a joint's row takes: the joint, its line's colour and kind, what is beside it with how strong the line is, and its order. */
export const ROW = JOINT + 3;
/** What of a joint's neighbours are of its own line: the one before, the next, the one after that. */
const BEFORE = 1;
const AFTER = 2;
const NEXT = 4;
/** It is not hidden by what is before it. */
const OVER = 8;

export type Dye = Pick<SketchLine, "kind" | "colour" | "strong" | "note">;

/** How many times over a line is drawn for it to be even where it crosses itself: once for one that may darken there. */
const timesOf = ({ kind, strong }: Dye): number =>
	kind === "wash" ? 8 : kind === "highlight" || (kind === "ink" && strong < 0.995) ? 2 : 1;
/** The most there may be in order in one picture. */
const ORDERS = 4_194_304;

/**
 * The joints of lines as a renderer takes them, one blank row before them and
 * two after: a box is drawn from four rows in turn. Only what is another than
 * the last time is written, from `from` on, which is all a renderer that had
 * `version` less one need send.
 */
export class LineRows {
	private data = new Float32Array(ROW * 64);
	private bytes = new Uint8Array(this.data.buffer);
	/** The bytes its rows have room for. */
	get held(): number {
		return this.data.byteLength;
	}
	/** Boxes to draw: joints, the last of each line's drawn as nothing. */
	count = 0;
	version = 0;
	from = 0;
	/** The least and the most of its places, on its page. */
	readonly low = [0, 0, 0];
	readonly high = [0, 0, 0];
	/** Half of the thickest of it, studs: it reaches so far past those. */
	half = 0;
	private lines: readonly SketchLine[] = [];
	/** What it holds alone, as it was given: a line under way, for a second view to be told of. */
	alone: { runs: readonly Float32Array[]; line: Dye } | null = null;
	/** Where each of them starts, in joints, and where the next would; and in order. */
	private starts = [0];
	private orders = [0];
	/** How many of them are drawn more than once over, up to each. */
	private evens = [0];
	/** How many places there are in its order, and whether any of it has a use for that. */
	order = 0;
	get even(): boolean {
		return this.evens[this.evens.length - 1] > 0;
	}

	/** All there is to send: a row more at the head, two at the foot. */
	get rows(): Float32Array {
		return this.data.subarray(0, (this.count + 3) * ROW);
	}

	/** Holds `lines`. A line's own things never change, so those that lead both lists are left. */
	set(lines: readonly SketchLine[]): void {
		if (lines === this.lines) return;
		let same = 0;
		while (same < lines.length && same < this.lines.length && lines[same] === this.lines[same])
			same++;
		if (same === lines.length && same === this.lines.length) {
			this.lines = lines;
			return;
		}
		// Those that end both are moved to where they are now, as they were written.
		let still = 0;
		const [was, most] = [this.lines, Math.min(lines.length, this.lines.length) - same];
		while (still < most && lines[lines.length - 1 - still] === was[was.length - 1 - still]) still++;
		const { starts, orders, evens } = this;
		const after = was.length - still;
		const moved =
			still > 0
				? {
						rows: this.data.slice((starts[after] + 1) * ROW, (this.count + 1) * ROW),
						starts: starts.slice(after + 1).map((n) => n - starts[after]),
						orders: orders.slice(after + 1).map((n) => n - orders[after]),
						evens: evens.slice(after + 1).map((n) => n - evens[after]),
						order: orders[after],
					}
				: null;
		const start = starts[same];
		starts.length = orders.length = evens.length = same + 1;
		this.count = start;
		this.order = orders[same];
		for (let i = same; i < lines.length - still; i++) {
			this.put(lineJoints(lines[i]), lines[i]);
			starts.push(this.count);
			orders.push(this.order);
			evens.push(evens[i] + (timesOf(lines[i]) > 1 ? 1 : 0));
		}
		if (moved) {
			const count = moved.rows.length / ROW;
			this.room(count);
			const at = (this.count + 1) * ROW;
			this.data.set(moved.rows, at);
			const by = this.order - moved.order;
			if (by !== 0) for (let i = 0; i < count; i++) this.data[at + i * ROW + JOINT + 2] += by;
			const [rows, order, even] = [this.count, this.order, this.evens[evens.length - 1]];
			for (const n of moved.starts) starts.push(n + rows);
			for (const n of moved.orders) orders.push(n + order);
			for (const n of moved.evens) evens.push(n + even);
			this.count = starts[starts.length - 1];
			this.order = orders[orders.length - 1];
		}
		this.lines = lines;
		this.end(start);
		this.clear();
		for (const line of lines) this.reach(lineBox(line));
	}

	/** Holds one line alone, by its joints: the one a hand is drawing. */
	only(runs: readonly Float32Array[], line: Dye): void {
		this.alone = { runs, line };
		this.lines = [];
		this.starts = [0];
		this.orders = [0];
		this.evens = [timesOf(line) - 1];
		this.count = this.order = 0;
		for (const joints of runs) this.put(joints, line);
		this.end(0);
		this.clear();
		for (const joints of runs) this.reach(boxOf(joints));
	}

	private end(from: number): void {
		this.from = from;
		this.data.fill(0, (this.count + 1) * ROW, (this.count + 3) * ROW);
		this.version++;
	}

	/** Room for so many more. */
	private room(more: number): void {
		const need = (this.count + more + 3) * ROW;
		if (need <= this.data.length) return;
		const larger = new Float32Array(Math.ceil(need * 1.6));
		larger.set(this.data.subarray(0, (this.count + 1) * ROW));
		this.data = larger;
		this.bytes = new Uint8Array(larger.buffer);
	}

	private put(joints: Float32Array, dye: Dye): void {
		const times = timesOf(dye);
		for (let k = 0; k < times; k++) this.putOnce(joints, dye, k, times);
		if (times > 1) this.order++;
	}

	private putOnce(
		joints: Float32Array,
		{ kind, colour, strong, note }: Dye,
		nth: number,
		times: number,
	): void {
		const n = joints.length / JOINT;
		// One that ends where it begins goes on into itself there, by a row more at each end.
		const end = joints.length - JOINT;
		const loop = n > 3 && [0, 1, 2].every((a) => Math.abs(joints[a] - joints[end + a]) < 1e-5);
		const [first, last] = loop ? [-1, n] : [0, n - 1];
		const all = last - first + 1;
		this.room(all);
		const { data, bytes } = this;
		const rgb = [1, 3, 5].map((i) => Number.parseInt(colour.slice(i, i + 2), 16));
		const k = LINE_KINDS.indexOf(kind as LineKind);
		for (let i = first; i <= last; i++) {
			const at = (this.count + 1 + i - first) * ROW;
			const from = i < 0 ? n - 2 : i === n ? 1 : i;
			for (let j = 0; j < JOINT; j++) data[at + j] = joints[from * JOINT + j];
			const b = (at + JOINT) * 4;
			bytes[b] = rgb[0];
			bytes[b + 1] = rgb[1];
			bytes[b + 2] = rgb[2];
			bytes[b + 3] = k;
			const own = i >= 0 && i < n - 1;
			bytes[b + 4] = own
				? (i > first ? BEFORE : 0) | (i + 2 <= last ? AFTER : 0) | NEXT | (note ? OVER : 0)
				: 0;
			bytes[b + 5] = Math.round(strong * 255);
			bytes[b + 6] = nth;
			bytes[b + 7] = times;
			data[at + JOINT + 2] = times > 1 ? this.order : this.order++;
		}
		this.count += all;
	}

	private clear(): void {
		this.low.fill(Number.POSITIVE_INFINITY);
		this.high.fill(Number.NEGATIVE_INFINITY);
		this.half = 0;
	}
	/** It goes as far as `box`: `lineBox`'s numbers. */
	private reach(box: ArrayLike<number>): void {
		const { low, high } = this;
		for (let a = 0; a < 3; a++) {
			if (box[a] < low[a]) low[a] = box[a];
			if (box[a + 3] > high[a]) high[a] = box[a + 3];
		}
		if (box[6] > this.half) this.half = box[6];
	}
}

/** The most lines in one of a layer's lists of rows. */
export const PER_ROWS = 128;

/**
 * The rows of a layer, in lists of not many lines each, one after another:
 * what is rubbed out or added anywhere is written and sent again with the few
 * lines about it, and not with all that come after. Drawn in turn they are
 * what one list of them all would be.
 */
export class LayerRows {
	private lists: { rows: LineRows; lines: readonly SketchLine[] }[] = [];
	private lines: readonly SketchLine[] = [];

	get rows(): readonly LineRows[] {
		return this.lists.map(({ rows }) => rows);
	}

	set(lines: readonly SketchLine[]): void {
		if (lines === this.lines) return;
		this.lines = lines;
		const { lists } = this;
		/** Whether all of `own` are there from `at` on. */
		const isAt = (own: readonly SketchLine[], at: number): boolean => {
			if (at < 0 || at + own.length > lines.length) return false;
			for (let i = 0; i < own.length; i++) if (own[i] !== lines[at + i]) return false;
			return true;
		};
		// Those that lead both and those that end both are as they were.
		let [first, from] = [0, 0];
		while (first < lists.length && isAt(lists[first].lines, from))
			from += lists[first++].lines.length;
		let [last, to] = [lists.length, lines.length];
		while (last > first && to - lists[last - 1].lines.length >= from) {
			const { length } = lists[last - 1].lines;
			if (!isAt(lists[last - 1].lines, to - length)) break;
			to -= length;
			last--;
		}
		// One with room for them takes what comes after it.
		if (first > 0 && from < to && lists[first - 1].lines.length < PER_ROWS)
			from -= lists[--first].lines.length;
		// The rest: each line in the list it was in, and a new one in that of the line before it.
		const was = new Map<SketchLine, number>();
		for (let k = first; k < last; k++) for (const line of lists[k].lines) was.set(line, k);
		const parts: SketchLine[][] = lists.slice(first, last).map(() => []);
		let now = 0;
		for (let i = from; i < to; i++) {
			now = Math.max(now, (was.get(lines[i]) ?? first + now) - first);
			(parts[now] ??= []).push(lines[i]);
		}
		const next: typeof lists = [];
		parts.forEach((part, k) => {
			const rows = lists[first + k]?.rows;
			for (let i = 0; i < part.length; i += PER_ROWS) {
				// A few over are left where they are, or each rub would part a full one.
				const few = part.length - i <= PER_ROWS * 1.5;
				const own = few ? part.slice(i) : part.slice(i, i + PER_ROWS);
				const into = i === 0 && k < last - first && rows ? rows : new LineRows();
				into.set(own);
				next.push({ rows: into, lines: own });
				if (few) break;
			}
		});
		lists.splice(first, last - first, ...next);
	}
}

/** One page of a sketch, as it is drawn. */
export interface PencilPage {
	/** Lines are drawn in the air of it just now. */
	air?: boolean;
	paper: (Paper & { picked: boolean }) | null;
	/** Its layers that show, from the lowest up, each with how much of it does. */
	layers: readonly { rows: LineRows; strong: number }[];
}
/** Whether there is any line on it. */
export const isDrawn = ({ layers }: PencilPage): boolean =>
	layers.some(({ rows }) => rows.count > 0);

export interface PencilLook {
	/** Those that are shown. */
	pages: readonly PencilPage[];
	/** The line in hand, the page it is on, and how much of its layer shows; with no rows, none. */
	live: { page: PencilPage; rows: LineRows; strong: number } | null;
	/** How far the place steps back behind it, 0 to 1. */
	fade?: number;
	/** The picture is kept under the line in hand: while a hand may draw. */
	keeps: boolean;
}

/** What a frame is drawn by. */
export interface PencilFrame {
	viewProj: ArrayLike<number>;
	eye: readonly number[];
	/** With no perspective: the way back to the camera, which every place is seen from. */
	back?: readonly number[];
	/** The target's size, and the place's depth's, in pixels. */
	width: number;
	height: number;
	deepWidth: number;
	deepHeight: number;
	/** The target's pixels to one of CSS's. */
	ratio: number;
}

// -- in what order ---------------------------------------------------------------------

/** The most papers a part of the sketch is parted by: more is not drawn right where they all cross. */
const CUTS = 4;
/** How far past a paper it crosses another is drawn, studs, so that two that meet have no gap. */
const MEETS = 0.01;

/** A page, or the part of it on one side of others: what is on the near side of each of `cuts`, x, y, z and how far. */
export interface PencilPart {
	page: PencilPage;
	cuts: readonly (readonly number[])[];
	/** Its paper is there already, and only its lines are drawn. */
	bare?: true;
}

/** The line in hand, over all the rest. */
export const inHand = ({ live }: PencilLook): PencilPart[] =>
	live && live.rows.count > 0
		? [
				{
					page: { ...live.page, layers: [{ rows: live.rows, strong: live.strong }] },
					cuts: [],
					bare: true,
				},
			]
		: [];

/** One thing to be drawn of a sketch: the veil over the place, a paper, or the lines of a layer. */
export interface PencilStep {
	draws: "veil" | "sheet" | "lines";
	part: PencilPart;
	rows: LineRows | null;
	strong: number;
	/** How many places in the order come before its own. */
	base: number;
}

const NO_PART: PencilPart = { page: { paper: null, layers: [] }, cuts: [] };
/** `parts` as the steps they are drawn in, after a veil of `fade`. */
export function stepsOf(parts: readonly PencilPart[], fade = 0): PencilStep[] {
	const out: PencilStep[] = [];
	if (fade > 0) out.push({ draws: "veil", part: NO_PART, rows: null, strong: fade, base: 0 });
	let base = 0;
	for (const part of parts) {
		if (part.page.paper && !part.bare)
			out.push({ draws: "sheet", part, rows: null, strong: 1, base: 0 });
		for (const { rows, strong } of part.page.layers) {
			if (rows.count === 0 || strong <= 0) continue;
			out.push({ draws: "lines", part, rows, strong, base });
			base += rows.order;
		}
	}
	return out;
}
/** Whether any of them goes by the order beside the picture. */
export const isOrdered = (steps: readonly PencilStep[]): boolean =>
	steps.some(({ rows }) => rows?.even);
/** Every list of rows `look` has. */
export const rowsIn = ({ pages, live }: PencilLook): Set<LineRows> =>
	new Set([
		...pages.flatMap(({ layers }) => layers.map(({ rows }) => rows)),
		...(live ? [live.rows] : []),
	]);

const dot3 = (a: readonly number[], b: readonly number[]): number =>
	a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** How far the nearest and the furthest of a paper's corners are along `n`. */
function reachOf({ at, right, up, size }: Paper, n: readonly number[]): [number, number] {
	const middle = dot3(at, n);
	const half = (Math.abs(dot3(right, n)) * size[0] + Math.abs(dot3(up, n)) * size[1]) / 2;
	return [middle - half, middle + half];
}

/** Whether nothing in the box is on the near side of a cut. */
const outside = ({ low, high, half }: LineRows, cuts: PencilPart["cuts"]): boolean =>
	cuts.some((cut) => {
		let most = half;
		for (let a = 0; a < 3; a++) most += cut[a] * (cut[a] > 0 ? high[a] : low[a]);
		return most < cut[3];
	});

/**
 * The pages from the furthest to the nearest. Where two papers cross, each is
 * parted along the other, so front and side can stand in each other; and the
 * lines that lie in the place are parted by them all.
 */
export function inOrder(
	pages: readonly PencilPage[],
	eye: readonly number[],
	flat?: readonly number[],
): PencilPart[] {
	const out: PencilPart[] = [];
	const loose = pages.filter((page) => !page.paper && isDrawn(page));
	const go = (papers: readonly PencilPage[], cuts: readonly (readonly number[])[]) => {
		const [first, ...rest] = papers;
		if (!first?.paper) {
			for (const page of loose) {
				const layers = page.layers.filter(({ rows }) => !outside(rows, cuts));
				if (layers.length > 0) out.push({ page: { ...page, layers }, cuts });
			}
			return;
		}
		const n = outOf(first.paper);
		const d = dot3(first.paper.at, n);
		const front: PencilPage[] = [];
		const back: PencilPage[] = [];
		for (const page of rest) {
			const [low, high] = reachOf(page.paper as Paper, n);
			if (high > d + MEETS) front.push(page);
			if (low < d - MEETS || high <= d + MEETS) back.push(page);
		}
		const before = [...n, d];
		const behind = [...n.map((v) => -v), -d];
		const faces = flat ? dot3(flat, n) >= 0 : dot3(eye, n) >= d;
		const part = (side: readonly number[]) => [...cuts, side].slice(-CUTS);
		go(faces ? back : front, part(faces ? behind : before));
		out.push({ page: first, cuts: cuts.map(([x, y, z, w]) => [x, y, z, w - MEETS]) });
		go(faces ? front : back, part(faces ? before : behind));
	};
	go(
		pages.filter(({ paper }) => paper),
		[],
	);
	return out;
}

/** Pixels past its edge that a line's box may reach: never thinner than one, with its soft edge. */
const PAST = 8;
/**
 * Whether none of it is in the picture, for sure: past one side of it, all of
 * its corners. `block` at `at`: its step's, whose first matrix takes a place
 * of its page to the picture.
 */
export function isOut(
	{ low, high, half }: LineRows,
	block: Float32Array,
	at: number,
	{ width, height }: Pick<PencilFrame, "width" | "height">,
): boolean {
	const [w, h] = [1 + (2 * PAST) / width, 1 + (2 * PAST) / height];
	/** How many corners are past the left, the right, the foot, the top. */
	const past = [0, 0, 0, 0];
	for (let k = 0; k < 8; k++) {
		const x = k & 1 ? high[0] + half : low[0] - half;
		const y = k & 2 ? high[1] + half : low[1] - half;
		const z = k & 4 ? high[2] + half : low[2] - half;
		const on = (row: number) =>
			block[at + row] * x +
			block[at + 4 + row] * y +
			block[at + 8 + row] * z +
			block[at + 12 + row];
		const [cx, cy, cw] = [on(0), on(1), on(3)];
		// Beside the camera or behind it: it says nothing of where the rest is seen.
		if (cw < 0.05) return false;
		if (cx < -cw * w) past[0]++;
		if (cx > cw * w) past[1]++;
		if (cy < -cw * h) past[2]++;
		if (cy > cw * h) past[3]++;
	}
	return past.includes(8);
}

// -- a part's block --------------------------------------------------------------------

/** Floats of a step's block: two matrices, four vectors, the cuts, and what the step itself is told. 512 bytes: a block's place is a whole number of 256. */
export const PENCIL_BLOCK = 128;
/** How much shows, behind what is in front of it, of a line in the place, and of one on the paper drawn on. */
const FAINT = 0.2;
const FAINT_OWN = 0.35;
/** And of those in the place while more are drawn in the air there, which often lie behind things. */
const FAINT_AIR = 0.55;

/** Its block, into `out` at `at`. */
export function pencilBlock(
	{ part: { page, cuts }, strong, base }: PencilStep,
	frame: PencilFrame,
	out: Float32Array,
	at: number,
	/** There is an order kept beside the picture. */
	ordered: boolean,
): void {
	const { paper, air } = page;
	const { viewProj: vp, eye } = frame;
	let own: Mat4 = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
	const n = paper && outOf(paper);
	if (paper && n) {
		const { at: o, right: r, up: u } = paper;
		own = new Float32Array([...r, 0, ...u, 0, ...n, 0, ...o, 1]);
	}
	const both = paper ? multiply(Float32Array.from(vp), own) : vp;
	for (let i = 0; i < 16; i++) {
		out[at + i] = both[i];
		out[at + 16 + i] = own[i];
	}
	// Pixels a stud is across, one stud off: the view's own angle, whatever way it looks.
	const pixels = (Math.hypot(vp[1], vp[5], vp[9]) * frame.height) / 2;
	const away = paper ? Math.hypot(...eye.map((v, a) => v - paper.at[a])) : 1;
	const towards = paper && n ? dot3(eye, n) - dot3(paper.at, n) : 0;
	const faces = frame.back && n ? dot3(frame.back, n) * away : towards;
	out.set([eye[0], eye[1], eye[2], paper ? 0 : 1], at + 32);
	out.set([frame.width, frame.height, frame.deepWidth, frame.deepHeight], at + 36);
	const faint = paper ? (paper.picked ? FAINT_OWN : 0) : air ? FAINT_AIR : FAINT;
	out.set([pixels, faint, paper?.solid ?? 0, faces < 0 ? 0.9 : 1], at + 40);
	const [wide, high] = paper?.size ?? [0, 0];
	// How far past its edge a paper's box goes, for the edge itself to be smooth.
	const spare = ((away / pixels) * 4) / Math.max(0.05, Math.abs(faces) / (away || 1));
	// Less than nothing for the paper that is drawn on, whose edge is wider and lit.
	const edge = paper?.picked ? [2 * frame.ratio, -spare] : [frame.ratio, spare];
	out.set([wide / 2, high / 2, ...edge], at + 44);
	for (let i = 0; i < CUTS; i++) out.set(cuts[i] ?? [0, 0, 0, -1], at + 48 + i * 4);
	out.set([base, strong, ordered ? 1 : 0, Math.max(1, frame.ratio)], at + 64);
}

// -- shaders -----------------------------------------------------------------------------

/** What the paper of a sheet looks like, its edge, and the edge of the one drawn on. */
const PAPER = [0.965, 0.955, 0.93];
const EDGE = [0.1, 0.11, 0.13, 0.3];
const PICKED = [0.42, 0.69, 0.93, 0.95];
/** How much of a pencil's line is in the gaps of its tooth, on a screen of two pixels to one of the page's or more; none on one with as many. */
const FILLED = 0.35;
/** What the place fades to: tracing paper. */
const VEIL = [0.93, 0.92, 0.895];
const list = (v: readonly number[]) => v.map((x) => x.toFixed(4)).join(", ");

/**
 * The WebGPU shader. `samples`: the place's depth's. `deep` is a pixel's
 * depth in three parts, so that both a paper's, which is seen aslant, and a
 * line's box, which lies on the screen, give theirs: z and w of the clip, and
 * what both were divided by.
 */
export const pencilWgsl = (samples: number) => /* wgsl */ `
struct Part {
	vp: mat4x4f, world: mat4x4f, eye: vec4f, px: vec4f, look: vec4f, half: vec4f, cuts: array<vec4f, ${CUTS}>,
	// What comes before it in the order, how much of its layer shows, whether there is an order at all, and the screen's pixels to one of the page's, 1 or more.
	more: vec4f, rest: array<vec4f, 15>,
};
@group(0) @binding(0) var<uniform> P: Part;
@group(0) @binding(1) var place: ${samples > 1 ? "texture_depth_multisampled_2d" : "texture_depth_2d"};

fn cut(world: vec3f) -> bool {
	var out = false;
	for (var i = 0; i < ${CUTS}; i++) { out = out || dot(world, P.cuts[i].xyz) < P.cuts[i].w; }
	return out;
}
// How much of what is \`deep\` off shows past the place there: 1 before it. \`change\` is how much that differs a pixel.
fn shows(at: vec4f, deep: f32, change: f32) -> f32 {
	let there = textureLoad(place, vec2i(at.xy * P.px.zw / P.px.xy), 0);
	return clamp((deep - there) / max(change, 1e-7) + 0.5, 0.0, 1.0);
}
// A place drawn a little nearer the eye than it is: what lies on a wall is not lost in it.
fn nearer(world: vec3f) -> vec3f {
	let to = P.eye.xyz - world;
	let off = length(to);
	return world + to / max(off, 1e-6) * min(0.03 + 0.0009 * off, off * 0.5);
}

struct Row {
	@location(0) before: vec3f,
	@location(1) a: vec4f, @location(2) a2: vec3f, @location(6) dye: vec4u, @location(7) flags: vec4u, @location(8) order: f32,
	@location(3) b: vec4f, @location(4) b2: vec3f,
	@location(5) after: vec3f,
};
struct Line {
	@builtin(position) clip: vec4f,
	@location(0) q: vec2f, @location(1) deep: vec3f, @location(2) world: vec3f,
	@location(3) @interpolate(flat) A: vec4f, @location(4) @interpolate(flat) B: vec4f,
	@location(5) @interpolate(flat) J: vec4f, @location(6) @interpolate(flat) I: vec3f,
	@location(7) @interpolate(flat) L: vec4f, @location(8) @interpolate(flat) C: vec4f,
	// Its kind, which of how many times over this is, and its order.
	@location(9) @interpolate(flat) M: vec4f,
};
fn way(v: vec2f) -> vec2f { let l = length(v); return select(vec2f(0.0), v / max(l, 1e-20), l > 1e-9); }
// Where two pieces of a line meet: the line that parts them, and whether it also parts the inside of the bend.
fn joint(e: vec2f, d: vec2f, le: f32, l: f32, r: f32) -> vec3f {
	let c = dot(e, d);
	if (c < -0.7) { return vec3f(0.0); }
	let t = sqrt(max(0.0, (1.0 - c) / (1.0 + c)));
	return vec3f(way(e + d), select(0.0, 1.0, 2.0 * r * t < min(le, l)));
}
@vertex fn vsLine(r: Row, @builtin(vertex_index) i: u32) -> Line {
	var o: Line;
	o.clip = vec4f(2.0, 2.0, 2.0, 1.0);
	let u = vec2f(f32(i & 1u), f32((i >> 1u) & 1u) * 2.0 - 1.0);
	let f = r.flags.x;
	if ((f & ${NEXT}u) == 0u) { return o; }
	let loose = P.eye.w > 0.5;
	let ca = P.vp * vec4f(r.a.xyz, 1.0);
	let cb = P.vp * vec4f(r.b.xyz, 1.0);
	var a = r.a.xy; var b = r.b.xy; var z = r.before.xy; var c = r.after.xy;
	var ra = r.a.w; var rb = r.b.w; var fa = 1.0; var fb = 1.0; var scale = 1.0;
	if (loose) {
		if (ca.w < 0.05 || cb.w < 0.05) { return o; }
		let h = P.px.xy * 0.5;
		let cz = P.vp * vec4f(r.before, 1.0);
		let cc = P.vp * vec4f(r.after, 1.0);
		a = ca.xy / ca.w * h; b = cb.xy / cb.w * h;
		z = select(a, cz.xy / max(cz.w, 0.05) * h, cz.w > 0.05);
		c = select(b, cc.xy / max(cc.w, 0.05) * h, cc.w > 0.05);
		scale = P.look.x / ca.w; ra *= scale; rb *= P.look.x / cb.w;
	} else {
		// A pixel there, in studs, with something over for a paper seen aslant.
		fa = max(ca.w, 0.05) / P.look.x * 3.0; fb = max(cb.w, 0.05) / P.look.x * 3.0;
	}
	var d = b - a;
	let l = length(d);
	d = select(vec2f(1.0, 0.0), d / max(l, 1e-20), l > 1e-9);
	var ja = vec3f(0.0); var jb = vec3f(0.0);
	if ((f & ${BEFORE}u) != 0u) { ja = joint(way(a - z), d, length(a - z), l, ra); }
	if ((f & ${AFTER}u) != 0u) { jb = joint(d, way(c - b), l, length(c - b), rb); }
	o.J = vec4f(ja.xy, jb.xy);
	o.I = vec3f(ja.z, jb.z, scale);
	// The strong middle of a soft line needs no more than the middle.
	let nth = f32(r.flags.z); let times = f32(r.flags.w);
	let within = select(1.0, min(1.0, 0.27 + 0.75 * (0.5 - sin(asin(1.0 - 2.0 * min(1.0, (nth + 1.0) / times)) / 3.0))), times > 2.5);
	let wide = max(ra, rb) * within + 2.0 * max(fa, fb);
	let q = mix(a - d * (ra + 2.0 * fa), b + d * (rb + 2.0 * fb), u.x) + vec2f(-d.y, d.x) * wide * u.y;
	o.q = q;
	o.A = vec4f(a, ra, r.a2.x);
	o.B = vec4f(b, rb, r.b2.x);
	o.L = vec4f(r.a2.y, r.b2.y, r.a2.z, r.b2.z);
	// Less than none: it is not hidden.
	o.C = vec4f(vec3f(r.dye.rgb) / 255.0, f32(r.flags.y) / 255.0 * select(1.0, -1.0, (f & ${OVER}u) != 0u));
	o.M = vec4f(f32(r.dye.a), nth, times, r.order);
	if (loose) {
		let e = clamp(select(0.0, dot(q - a, d) / max(l, 1e-6), l > 1e-6), -1.0, 2.0);
		let da = P.vp * vec4f(nearer(r.a.xyz), 1.0);
		let db = P.vp * vec4f(nearer(r.b.xyz), 1.0);
		o.deep = vec3f(mix(da.z / da.w, db.z / db.w, e), 1.0, 1.0);
		o.world = mix(r.a.xyz, r.b.xyz, u.x);
		o.clip = vec4f(q / (P.px.xy * 0.5), 0.0, 1.0);
	} else {
		o.world = (P.world * vec4f(q, 0.0, 1.0)).xyz;
		o.clip = P.vp * vec4f(q, 0.0, 1.0);
		// Beside its paper, which is as far off: not a hair behind it.
		let near = way3(P.world, nearer(o.world));
		let at = P.vp * vec4f(near, 1.0);
		o.deep = vec3f(at.z, at.w, 1.0);
	}
	return o;
}
// A place of the world as one of the page's: a paper's ways are square to each other and 1 long.
fn way3(m: mat4x4f, world: vec3f) -> vec3f {
	let v = world - m[3].xyz;
	return vec3f(dot(v, m[0].xyz), dot(v, m[1].xyz), dot(v, m[2].xyz));
}
fn hash(p: vec2u) -> u32 {
	var v = p * 1664525u + 1013904223u;
	v.x += v.y * 1664525u; v.y += v.x * 1664525u;
	v ^= v >> vec2u(16u);
	v.x += v.y * 1664525u; v.y += v.x * 1664525u;
	v ^= v >> vec2u(16u);
	return v.x;
}
fn cell(i: vec2f) -> f32 { return f32(hash(vec2u(vec2i(i) + vec2i(1048576))) & 65535u) / 65535.0; }
fn noise(p: vec2f) -> f32 {
	let i = floor(p);
	var f = p - i;
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(cell(i), cell(i + vec2f(1.0, 0.0)), f.x),
		mix(cell(i + vec2f(0.0, 1.0)), cell(i + vec2f(1.0, 1.0)), f.x), f.y);
}
fn tooth(p: vec2f) -> f32 {
	let q = mat2x2f(0.8, 0.6, -0.6, 0.8) * p;
	return 0.62 * noise(q) + 0.38 * noise(q * 2.17 + 31.7);
}
// The paper's tooth, as fine on the screen from near and from far: one size fades into the next.
fn grain(p: vec2f, ft: f32) -> f32 {
	let l = log2(max(ft, 1e-6) * 2.7);
	let f = floor(l);
	let s = exp2(-f);
	return mix(tooth(p * s), tooth(p * s * 0.5), l - f);
}
// Soft blots, as large as the line has them from near and from far.
fn blot(p: vec2f, z: f32) -> f32 {
	let l = log2(max(z, 1e-6));
	let f = floor(l);
	let s = exp2(-f);
	return mix(noise(p * s), noise(p * s * 0.5 + 7.3), l - f);
}
struct Kept { @location(0) colour: vec4f, @builtin(frag_depth) order: f32 };
@fragment fn fsLine(v: Line) -> @location(0) vec4f { return ink(v); }
@fragment fn fsOrdered(v: Line) -> Kept { return Kept(ink(v), 1.0 - (P.more.x + v.M.w + 1.0) / ${ORDERS}.0); }
fn ink(v: Line) -> vec4f {
	let gx = dpdx(v.q);
	let gy = dpdy(v.q);
	let deep = v.deep.x / v.deep.y;
	let change = fwidth(deep);
	let ab = v.B.xy - v.A.xy;
	let l2 = dot(ab, ab);
	let along = select(0.0, dot(v.q - v.A.xy, ab) / max(l2, 1e-20), l2 > 1e-14);
	let t = clamp(along, 0.0, 1.0);
	let eps = 0.04 * min(length(gx), length(gy));
	if (dot(v.J.xy, v.J.xy) > 0.0 && dot(v.q - v.A.xy, v.J.xy) < -eps && (v.I.x > 0.5 || along < 0.0)) { discard; }
	if (dot(v.J.zw, v.J.zw) > 0.0 && dot(v.q - v.B.xy, v.J.zw) > eps && (v.I.y > 0.5 || along > 1.0)) { discard; }
	if (cut(v.world)) { discard; }
	let g = v.q - (v.A.xy + ab * t);
	let d = length(g);
	let r = mix(v.A.z, v.B.z, t);
	let n = select(vec2f(0.0, 1.0), g / max(d, 1e-20), d > 1e-9);
	let ft = max(length(vec2f(dot(n, gx), dot(n, gy))), 1e-9);
	// No thinner than a pixel: fainter instead.
	let rr = max(r, 0.55 * ft);
	let fine = clamp(r / rr, 0.12, 1.0);
	let cover = clamp(0.5 + (rr - d) / ft, 0.0, 1.0);
	let strong = mix(v.A.w, v.B.w, t);
	let loose = P.eye.w > 0.5;
	let kind = v.M.x;
	let u = d / rr;
	// A line over itself counts once, by the strongest of it: the strong parts are drawn first and keep the place.
	let much = select(cover, cover * (1.0 - smoothstep(0.25, 1.0, u)), kind > 2.5);
	if (v.M.z > 1.5) {
		if (P.more.z < 0.5) { if (v.M.y < v.M.z - 1.5) { discard; } }
		else if (v.M.z > 2.5) {
			let j = fract(52.9829189 * fract(dot(floor(v.clip.xy), vec2f(0.06711056, 0.00583715))));
			if (v.M.y < v.M.z - 1.5 && much <= 1.0 - (v.M.y + 1.0 - j) / v.M.z) { discard; }
		} else if (v.M.y < 0.5 && much < 0.985) { discard; }
	}
	let side = select(-d, d, dot(g, vec2f(-ab.y, ab.x)) > 0.0);
	let at = select(v.q, vec2f(mix(v.L.z, v.L.w, t), side / v.I.z), loose);
	let foot = select(max(length(gx), length(gy)), 1.0 / v.I.z, loose);
	// A pencil: the paper's tooth in it once it is wide enough to be seen, by the page's pixels and not the screen's, more of it the lighter it is pressed.
	// On a fine screen the gaps of it are too small to be seen as a tooth, and only take from the line: some of it is in them too.
	let lean = mix(v.L.x, v.L.y, t);
	let k = smoothstep(1.0, 3.4, rr / (ft * P.more.w));
	let bare = mix(0.5, smoothstep(0.2, 0.8, grain(at, foot)), k * (0.92 - 0.34 * lean));
	let p = strong * (1.0 - 0.4 * u * u * k);
	let soft = clamp(0.5 + (rr * 0.86 - d) / max(ft * 1.6, rr * 0.3), 0.0, 1.0);
	let least = ${FILLED} * clamp(P.more.w - 1.0, 0.0, 1.0);
	var a = mix(cover, soft, k) * max(clamp((p * 1.36 + 0.1 - bare) / mix(0.62, 0.46, p), 0.0, 1.0), least)
		* (0.42 + 0.6 * p) * mix(1.0, 0.6, lean);
	let across = r / v.I.z;
	if (kind > 2.5) {
		let blots = blot(at, max(across * 1.1, foot * 3.0)) * 0.6 + blot(at + 3.7, max(across * 0.45, foot * 3.0)) * 0.4;
		a = much * strong * (0.36 + 0.2 * (blots - 0.5));
	} else if (kind > 1.5) { a = cover * (0.74 + 0.05 * blot(at, max(across * 0.7, foot * 4.0))); }
	else if (kind > 0.5) { a = cover; }
	a *= abs(v.C.w) * fine * P.more.y;
	if (!loose) {
		let e = (P.half.xy - abs(v.q)) / max(vec2f(length(vec2f(gx.x, gy.x)), length(vec2f(gx.y, gy.y))), vec2f(1e-9));
		a *= clamp(0.5 + min(e.x, e.y), 0.0, 1.0);
	}
	a *= mix(select(P.look.y, 1.0, v.C.w < 0.0), 1.0, shows(v.clip, deep, change));
	if (a <= 0.0025) { discard; }
	return vec4f(v.C.rgb * a, a);
}

@vertex fn vsVeil(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
	return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fsVeil() -> @location(0) vec4f { return vec4f(vec3f(${list(VEIL)}), 1.0) * P.more.y; }

struct Sheet {
	@builtin(position) clip: vec4f, @location(0) q: vec2f, @location(1) deep: vec2f, @location(2) world: vec3f,
};
@vertex fn vsSheet(@builtin(vertex_index) i: u32) -> Sheet {
	let corner = vec2f(f32(i & 1u), f32((i >> 1u) & 1u)) * 2.0 - 1.0;
	var o: Sheet;
	o.q = corner * (P.half.xy + vec2f(abs(P.half.w)));
	o.world = (P.world * vec4f(o.q, 0.0, 1.0)).xyz;
	o.clip = P.vp * vec4f(o.q, 0.0, 1.0);
	let at = P.vp * vec4f(way3(P.world, nearer(o.world)), 1.0);
	o.deep = at.zw;
	return o;
}
@fragment fn fsSheet(v: Sheet) -> @location(0) vec4f {
	let gx = dpdx(v.q);
	let gy = dpdy(v.q);
	let deep = v.deep.x / v.deep.y;
	let change = fwidth(deep);
	if (cut(v.world)) { discard; }
	let e = (P.half.xy - abs(v.q)) / max(vec2f(length(vec2f(gx.x, gy.x)), length(vec2f(gx.y, gy.y))), vec2f(1e-9));
	let inside = min(e.x, e.y);
	let edge = select(vec4f(${list(EDGE)}), vec4f(${list(PICKED)}), P.half.w < 0.0);
	let on = (1.0 - clamp(inside - P.half.z + 0.5, 0.0, 1.0)) * edge.a;
	let a = mix(P.look.z, 1.0, on);
	let c = mix(vec3f(${list(PAPER)}) * P.look.w * P.look.z, edge.rgb, on);
	return vec4f(c, a) * clamp(inside + 0.5, 0.0, 1.0) * shows(v.clip, deep, change);
}
`;

/** The kept picture under the line in hand: a pixel for a pixel. */
export const KEPT_WGSL = /* wgsl */ `
@group(0) @binding(0) var kept: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
	return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f {
	return textureLoad(kept, vec2i(at.xy), 0);
}
`;

/** The place's depth, a pixel for every so many: read back for what is drawn on a surface (deepShot.ts). */
export const deepWgsl = (samples: number) => /* wgsl */ `
@group(0) @binding(0) var place: ${samples > 1 ? "texture_depth_multisampled_2d" : "texture_depth_2d"};
@group(0) @binding(1) var<uniform> scale: vec4f;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
	return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f {
	return vec4f(textureLoad(place, vec2i(at.xy * scale.xy), 0), 0.0, 0.0, 1.0);
}
`;

/** The block in GLSL: `pencilBlock`'s, a vector after a vector. */
const GLSL_BLOCK = `
uniform vec4 part[${PENCIL_BLOCK / 4}];
#define VP mat4(part[0], part[1], part[2], part[3])
#define WORLD mat4(part[4], part[5], part[6], part[7])
#define pEye part[8]
#define pPx part[9]
#define pLook part[10]
#define pHalf part[11]
#define pMore part[16]
`;
const GLSL_VERTEX = `
vec3 nearer(vec3 world) {
	vec3 to = pEye.xyz - world;
	float off = length(to);
	return world + to / max(off, 1e-6) * min(0.03 + 0.0009 * off, off * 0.5);
}
vec3 way3(vec3 world) {
	vec3 v = world - part[7].xyz;
	return vec3(dot(v, part[4].xyz), dot(v, part[5].xyz), dot(v, part[6].xyz));
}
`;
/** LOG_DEPTH: where depth is by the logarithm of distance, as webgl2.ts's shaders write it, and nearer is less. */
const GLSL_FRAGMENT = `
uniform highp sampler2D place;
uniform float logFar;
bool cut(vec3 world) {
	bool gone = false;
	for (int i = 0; i < ${CUTS}; i++) gone = gone || dot(world, part[12 + i].xyz) < part[12 + i].w;
	return gone;
}
float depthAt(vec3 deep) {
#ifdef LOG_DEPTH
	if (logFar < 0.0) return -0.5 - 0.5 * deep.x / deep.y;
	return -log2(1.0 + deep.y / deep.z) * logFar;
#else
	return deep.x / deep.y;
#endif
}
float shows(float deep, float change) {
	float there = texelFetch(place, ivec2(gl_FragCoord.xy * pPx.zw / pPx.xy), 0).r;
#ifdef LOG_DEPTH
	there = -there;
#endif
	return clamp((deep - there) / max(change, 1e-7) + 0.5, 0.0, 1.0);
}
`;

/** A line's shaders for WebGL2: `pencilWgsl`'s vsLine and fsLine. */
export const LINE_VS_GLSL = `#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec3 before; layout(location=1) in vec4 a_; layout(location=2) in vec3 a2;
layout(location=3) in vec4 b_; layout(location=4) in vec3 b2; layout(location=5) in vec3 after;
layout(location=6) in vec4 dye; layout(location=7) in vec4 flags; layout(location=8) in float order;
${GLSL_BLOCK}
${GLSL_VERTEX}
out vec2 q; out vec3 deep; out vec3 world;
flat out vec4 A, B, J, L, C, M; flat out vec3 I;
vec2 way(vec2 v) { float l = length(v); return l > 1e-9 ? v / l : vec2(0.0); }
vec3 joint(vec2 e, vec2 d, float le, float l, float r) {
	float c = dot(e, d);
	if (c < -0.7) return vec3(0.0);
	float t = sqrt(max(0.0, (1.0 - c) / (1.0 + c)));
	return vec3(way(e + d), 2.0 * r * t < min(le, l) ? 1.0 : 0.0);
}
void main() {
	gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
	q = vec2(0.0); deep = vec3(1.0); world = vec3(0.0);
	A = B = J = L = C = M = vec4(0.0); I = vec3(0.0);
	vec2 u = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1) * 2.0 - 1.0);
	int f = int(flags.x + 0.5);
	if ((f & ${NEXT}) == 0) return;
	mat4 vp = VP;
	bool loose = pEye.w > 0.5;
	vec4 ca = vp * vec4(a_.xyz, 1.0), cb = vp * vec4(b_.xyz, 1.0);
	vec2 a = a_.xy, b = b_.xy, z = before.xy, c = after.xy;
	float ra = a_.w, rb = b_.w, fa = 1.0, fb = 1.0, scale = 1.0;
	if (loose) {
		if (ca.w < 0.05 || cb.w < 0.05) return;
		vec2 h = pPx.xy * 0.5;
		vec4 cz = vp * vec4(before, 1.0), cc = vp * vec4(after, 1.0);
		a = ca.xy / ca.w * h; b = cb.xy / cb.w * h;
		z = cz.w > 0.05 ? cz.xy / cz.w * h : a;
		c = cc.w > 0.05 ? cc.xy / cc.w * h : b;
		scale = pLook.x / ca.w; ra *= scale; rb *= pLook.x / cb.w;
	} else {
		fa = max(ca.w, 0.05) / pLook.x * 3.0; fb = max(cb.w, 0.05) / pLook.x * 3.0;
	}
	vec2 d = b - a;
	float l = length(d);
	d = l > 1e-9 ? d / l : vec2(1.0, 0.0);
	vec3 ja = (f & ${BEFORE}) != 0 ? joint(way(a - z), d, length(a - z), l, ra) : vec3(0.0);
	vec3 jb = (f & ${AFTER}) != 0 ? joint(d, way(c - b), l, length(c - b), rb) : vec3(0.0);
	J = vec4(ja.xy, jb.xy);
	I = vec3(ja.z, jb.z, scale);
	float nth = flags.z, times = flags.w;
	float inner = times > 2.5 ? min(1.0, 0.27 + 0.75 * (0.5 - sin(asin(1.0 - 2.0 * min(1.0, (nth + 1.0) / times)) / 3.0))) : 1.0;
	float wide = max(ra, rb) * inner + 2.0 * max(fa, fb);
	q = mix(a - d * (ra + 2.0 * fa), b + d * (rb + 2.0 * fb), u.x) + vec2(-d.y, d.x) * wide * u.y;
	A = vec4(a, ra, a2.x);
	B = vec4(b, rb, b2.x);
	L = vec4(a2.y, b2.y, a2.z, b2.z);
	C = vec4(dye.rgb / 255.0, (f & ${OVER}) != 0 ? -flags.y / 255.0 : flags.y / 255.0);
	M = vec4(dye.a, nth, times, order);
	if (loose) {
		float e = clamp(l > 1e-6 ? dot(q - a, d) / l : 0.0, -1.0, 2.0);
		vec4 da = vp * vec4(nearer(a_.xyz), 1.0), db = vp * vec4(nearer(b_.xyz), 1.0);
		deep = vec3(mix(da.z / da.w, db.z / db.w, e), 1.0, mix(1.0 / da.w, 1.0 / db.w, e));
		world = mix(a_.xyz, b_.xyz, u.x);
		gl_Position = vec4(q / (pPx.xy * 0.5), 0.0, 1.0);
	} else {
		world = (WORLD * vec4(q, 0.0, 1.0)).xyz;
		gl_Position = vp * vec4(q, 0.0, 1.0);
		vec4 at = vp * vec4(way3(nearer(world)), 1.0);
		deep = vec3(at.zw, 1.0);
	}
}`;

export const LINE_FS_GLSL = `#version 300 es
precision highp float;
precision highp int;
in vec2 q; in vec3 deep; in vec3 world;
flat in vec4 A, B, J, L, C, M; flat in vec3 I;
out vec4 o;
${GLSL_BLOCK}
${GLSL_FRAGMENT}
uint hash(uvec2 v) {
	v = v * 1664525u + 1013904223u;
	v.x += v.y * 1664525u; v.y += v.x * 1664525u;
	v ^= v >> 16u;
	v.x += v.y * 1664525u; v.y += v.x * 1664525u;
	v ^= v >> 16u;
	return v.x;
}
float cell(vec2 i) { return float(hash(uvec2(ivec2(i) + ivec2(1048576))) & 65535u) / 65535.0; }
float noise(vec2 p) {
	vec2 i = floor(p), f = p - i;
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(cell(i), cell(i + vec2(1.0, 0.0)), f.x),
		mix(cell(i + vec2(0.0, 1.0)), cell(i + vec2(1.0, 1.0)), f.x), f.y);
}
float tooth(vec2 p) {
	p = mat2(0.8, 0.6, -0.6, 0.8) * p;
	return 0.62 * noise(p) + 0.38 * noise(p * 2.17 + 31.7);
}
float grain(vec2 p, float ft) {
	float l = log2(max(ft, 1e-6) * 2.7), f = floor(l), s = exp2(-f);
	return mix(tooth(p * s), tooth(p * s * 0.5), l - f);
}
float blot(vec2 p, float z) {
	float l = log2(max(z, 1e-6)), f = floor(l), s = exp2(-f);
	return mix(noise(p * s), noise(p * s * 0.5 + 7.3), l - f);
}
void main() {
	vec2 gx = dFdx(q), gy = dFdy(q);
	float far = depthAt(deep), change = fwidth(far);
	vec2 ab = B.xy - A.xy;
	float l2 = dot(ab, ab), along = l2 > 1e-14 ? dot(q - A.xy, ab) / l2 : 0.0, t = clamp(along, 0.0, 1.0);
	float eps = 0.04 * min(length(gx), length(gy));
	if (dot(J.xy, J.xy) > 0.0 && dot(q - A.xy, J.xy) < -eps && (I.x > 0.5 || along < 0.0)) discard;
	if (dot(J.zw, J.zw) > 0.0 && dot(q - B.xy, J.zw) > eps && (I.y > 0.5 || along > 1.0)) discard;
	if (cut(world)) discard;
	vec2 g = q - (A.xy + ab * t);
	float d = length(g), r = mix(A.z, B.z, t);
	vec2 n = d > 1e-9 ? g / d : vec2(0.0, 1.0);
	float ft = max(length(vec2(dot(n, gx), dot(n, gy))), 1e-9);
	float rr = max(r, 0.55 * ft), fine = clamp(r / rr, 0.12, 1.0);
	float cover = clamp(0.5 + (rr - d) / ft, 0.0, 1.0), strong = mix(A.w, B.w, t);
	bool loose = pEye.w > 0.5;
	float kind = M.x, u = d / rr, much = kind > 2.5 ? cover * (1.0 - smoothstep(0.25, 1.0, u)) : cover;
	if (M.z > 1.5) {
		if (pMore.z < 0.5) { if (M.y < M.z - 1.5) discard; }
		else if (M.z > 2.5) {
			float j = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
			if (M.y < M.z - 1.5 && much <= 1.0 - (M.y + 1.0 - j) / M.z) discard;
		} else if (M.y < 0.5 && much < 0.985) discard;
	}
	float side = dot(g, vec2(-ab.y, ab.x)) > 0.0 ? d : -d;
	vec2 at = loose ? vec2(mix(L.z, L.w, t), side / I.z) : q;
	float foot = loose ? 1.0 / I.z : max(length(gx), length(gy));
	float lean = mix(L.x, L.y, t), k = smoothstep(1.0, 3.4, rr / (ft * pMore.w));
	float bare = mix(0.5, smoothstep(0.2, 0.8, grain(at, foot)), k * (0.92 - 0.34 * lean));
	float p = strong * (1.0 - 0.4 * u * u * k);
	float soft = clamp(0.5 + (rr * 0.86 - d) / max(ft * 1.6, rr * 0.3), 0.0, 1.0);
	float least = ${FILLED} * clamp(pMore.w - 1.0, 0.0, 1.0);
	float a = mix(cover, soft, k) * max(clamp((p * 1.36 + 0.1 - bare) / mix(0.62, 0.46, p), 0.0, 1.0), least)
		* (0.42 + 0.6 * p) * mix(1.0, 0.6, lean);
	float across = r / I.z;
	if (kind > 2.5) {
		float blots = blot(at, max(across * 1.1, foot * 3.0)) * 0.6 + blot(at + 3.7, max(across * 0.45, foot * 3.0)) * 0.4;
		a = much * strong * (0.36 + 0.2 * (blots - 0.5));
	} else if (kind > 1.5) a = cover * (0.74 + 0.05 * blot(at, max(across * 0.7, foot * 4.0)));
	else if (kind > 0.5) a = cover;
	a *= abs(C.w) * fine * pMore.y;
	if (!loose) {
		vec2 e = (pHalf.xy - abs(q)) / max(vec2(length(vec2(gx.x, gy.x)), length(vec2(gx.y, gy.y))), vec2(1e-9));
		a *= clamp(0.5 + min(e.x, e.y), 0.0, 1.0);
	}
	a *= mix(C.w < 0.0 ? 1.0 : pLook.y, 1.0, shows(far, change));
	if (a <= 0.0025) discard;
	o = vec4(C.rgb * a, a);
	gl_FragDepth = 1.0 - (pMore.x + M.w + 1.0) / ${ORDERS}.0;
}`;
/** The veil over the place: vsVeil and fsVeil, its vertex shader the kept picture's. */
export const VEIL_FS_GLSL = `#version 300 es
precision highp float;
${GLSL_BLOCK}
out vec4 o;
void main() { o = vec4(vec3(${list(VEIL)}), 1.0) * pMore.y; }`;

/** A paper's shaders: vsSheet and fsSheet. */
export const SHEET_VS_GLSL = `#version 300 es
precision highp float;
precision highp int;
${GLSL_BLOCK}
${GLSL_VERTEX}
out vec2 q; out vec3 deep; out vec3 world;
void main() {
	vec2 corner = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)) * 2.0 - 1.0;
	q = corner * (pHalf.xy + vec2(abs(pHalf.w)));
	world = (WORLD * vec4(q, 0.0, 1.0)).xyz;
	gl_Position = VP * vec4(q, 0.0, 1.0);
	vec4 at = VP * vec4(way3(nearer(world)), 1.0);
	deep = vec3(at.zw, 1.0);
}`;
export const SHEET_FS_GLSL = `#version 300 es
precision highp float;
precision highp int;
in vec2 q; in vec3 deep; in vec3 world;
out vec4 o;
${GLSL_BLOCK}
${GLSL_FRAGMENT}
void main() {
	vec2 gx = dFdx(q), gy = dFdy(q);
	float far = depthAt(deep), change = fwidth(far);
	if (cut(world)) discard;
	vec2 e = (pHalf.xy - abs(q)) / max(vec2(length(vec2(gx.x, gy.x)), length(vec2(gx.y, gy.y))), vec2(1e-9));
	float from = min(e.x, e.y);
	vec4 edge = pHalf.w < 0.0 ? vec4(${list(PICKED)}) : vec4(${list(EDGE)});
	float on = (1.0 - clamp(from - pHalf.z + 0.5, 0.0, 1.0)) * edge.a;
	vec3 c = mix(vec3(${list(PAPER)}) * pLook.w * pLook.z, edge.rgb, on);
	o = vec4(c, mix(pLook.z, 1.0, on)) * clamp(from + 0.5, 0.0, 1.0) * shows(far, change);
}`;
/** The kept picture's: KEPT_WGSL's. */
export const KEPT_VS_GLSL = `#version 300 es
void main() {
	gl_Position = vec4(float((gl_VertexID << 1) & 2) * 2.0 - 1.0, float(gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0);
}`;
export const KEPT_FS_GLSL = `#version 300 es
precision highp float;
uniform sampler2D kept;
out vec4 o;
void main() { o = vec4(texelFetch(kept, ivec2(gl_FragCoord.xy), 0).rgb, 1.0); }`;
/** And the place's depth's, deepWgsl's: its number's own bytes as a colour, which every device reads back. */
export const DEEP_FS_GLSL = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D place;
uniform vec2 scale;
out vec4 o;
void main() {
	uint bits = floatBitsToUint(texelFetch(place, ivec2(gl_FragCoord.xy * scale), 0).r);
	o = vec4(uvec4(bits, bits >> 8u, bits >> 16u, bits >> 24u) & 255u) / 255.0;
}`;
