/**
 * The editor's part in what second views draw: each act of theirs done in the
 * editor's own book, as one more hand's (`core/sketches/change.ts`). It is the
 * only one that writes; all who look, the one that drew too, have it from what
 * the editor tells of its sketch.
 */

import type { Did, Viewer } from "../../../../app/secondView/editorSide.js";
import { readChange, tooMuch, withChange } from "../../../../core/sketches/change.js";
import type { Paper } from "../../../../core/sketches/sketch.js";
import type { SketchBook } from "../sketches/book.js";
import type { Dye } from "../viewport/pencil.js";
import { HandHearer, type HandTold, MOST } from "./handTold.js";
import type { LineUnderWay } from "./sketchTold.js";

/** What a second view's hand did, or is doing. */
export type Act =
	| {
			kind: "change";
			/** The sketch it is of: see `SketchTold.of`. */
			of: string;
			/** Which of the view's changes it is, from 1; and the first of those it has not been told of. */
			seq: number;
			oldest: number;
			change: unknown;
	  }
	/** The line under way, for the others to see. */
	| { kind: "hand"; of: string; hand: HandTold };

/** Said back for those that are to come again: one before it did not arrive, or its place is not out now. */
export const MISSED = "missed";
export const ELSEWHERE = "elsewhere";

/** What of the 3D view this needs. */
export interface DrawnIn {
	/** The sketch that is out, by the name it is told under, and its book; null for none. */
	sketchOut(): { of: string; book: SketchBook } | null;
	/** A line that another's hand has under way, or that it has none. */
	seeOther(hand: LineUnderWay | null): void;
}

const isCount = (v: unknown): v is number =>
	typeof v === "number" && Number.isSafeInteger(v) && v > 0;
const isNumber = (v: unknown, most: number): v is number =>
	typeof v === "number" && Math.abs(v) <= most;
const isWay = (v: unknown): v is Paper["at"] =>
	Array.isArray(v) && v.length === 3 && v.every((one) => isNumber(one, 1e7));

/** A line under way, or null for none, or for one that cannot be shown. */
export function readHand(from: unknown): LineUnderWay | null {
	if (typeof from !== "object" || from === null) return null;
	const { runs, line, paper, air, strong } = from as Partial<LineUnderWay>;
	if (!Array.isArray(runs) || runs.length > MOST.runs) return null;
	if (!runs.every((run) => run instanceof Float32Array && run.length <= MOST.numbers)) return null;
	if (runs.some((run) => run.some((v: number) => !Number.isFinite(v)))) return null;
	const { kind, colour, strong: dyed, note } = (line ?? {}) as Partial<Dye>;
	if (!["pencil", "ink", "highlight", "wash"].includes(kind as string)) return null;
	if (typeof colour !== "string" || !/^#[0-9a-f]{6}$/.test(colour)) return null;
	if (!isNumber(dyed, 1) || !isNumber(strong, 1)) return null;
	const sheet = paper ?? null;
	if (sheet) {
		const { at, right, up, size, solid } = sheet;
		const ways = isWay(at) && isWay(right) && isWay(up) && isNumber(solid, 1);
		if (!ways || !Array.isArray(size) || !size.every((v) => isNumber(v, 1e5))) return null;
	}
	return {
		runs: runs as Float32Array[],
		line: { kind: kind as Dye["kind"], colour, strong: dyed, note: note === true },
		paper: sheet,
		air: air === true,
		strong,
	};
}

export class DrawnThere {
	/** The last change of each view that was done, or that never will be. */
	private readonly last = new Map<string, number>();
	private handOf: string | null = null;
	private readonly hands = new Map<string, HandHearer>();

	constructor(private readonly at: DrawnIn) {}

	/** For what is told of the sketch: which of each view's changes are in it. A new object once one more is. */
	acts: Readonly<Record<string, number>> = {};

	act = (viewer: Pick<Viewer, "id">, from: unknown): Did | null => {
		const act = (typeof from === "object" && from !== null ? from : {}) as Partial<Act>;
		const out = this.at.sketchOut();
		if (act.kind === "hand") {
			const hears = this.hands.get(viewer.id) ?? new HandHearer();
			this.hands.set(viewer.id, hears);
			const said = hears.next(act.hand);
			// It goes on from one that did not arrive: the next whole one will do.
			if (said === undefined) return null;
			const hand = out && act.of === out.of ? readHand(said) : null;
			if (!hand && this.handOf !== viewer.id) return null;
			this.handOf = hand && viewer.id;
			this.at.seeOther(hand);
			return null;
		}
		if (act.kind !== "change") return { ok: false, why: "It is of a kind not known here." };
		if (!out || act.of !== out.of) return { ok: false, why: ELSEWHERE };
		const { seq, oldest } = act;
		if (!isCount(seq) || !isCount(oldest)) return { ok: false, why: "It is not counted." };
		const last = this.last.get(viewer.id);
		if (last !== undefined && seq <= last) return { ok: true };
		if (seq !== oldest && seq !== (last ?? 0) + 1) return { ok: false, why: MISSED };
		const { book } = out;
		if (book.problem) return { ok: false, why: book.problem };
		const read = readChange(act.change);
		if ("problem" in read) return this.never(viewer.id, seq, read.problem);
		const now = withChange(book.lastSketch, read.change);
		const over = tooMuch(now);
		if (over) return this.never(viewer.id, seq, over);
		this.count(viewer.id, seq);
		// Its line under way is this one now: they change places in one picture.
		if (this.handOf === viewer.id) {
			this.handOf = null;
			this.at.seeOther(null);
		}
		book.joinedBy(now);
		return { ok: true };
	};
	private never(view: string, seq: number, why: string): Did {
		this.count(view, seq);
		return { ok: false, why };
	}
	private count(view: string, seq: number): void {
		this.last.set(view, seq);
		this.acts = { ...this.acts, [view]: seq };
	}
	/** Those that look are these now: the line of one that left goes with it. */
	watched(views: readonly Pick<Viewer, "id">[]): void {
		for (const view of this.hands.keys())
			if (!views.some(({ id }) => id === view)) this.hands.delete(view);
		if (this.handOf === null || views.some(({ id }) => id === this.handOf)) return;
		this.handOf = null;
		this.at.seeOther(null);
	}
}
