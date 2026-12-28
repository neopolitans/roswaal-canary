/**
 * Drawing in a second view that may (`draws`): what the hand does stands here
 * at once, over the editor's sketch as it was last told, and is sent. As the
 * editor tells of its sketch with that in it, it is taken from over it, the
 * same line in the same place, and nothing is seen of that.
 *
 * Until the editor has done it, a change waits here, and is sent again: with
 * the link gone it waits for as long as that takes, and in the browser's own
 * store for a page that is loaded again. It may arrive twice, as done twice it
 * is done once.
 */

import { OWN_KEY } from "../../../../app/secondView/reads.js";
import type { LinkState, ViewSide } from "../../../../app/secondView/viewSide.js";
import {
	type ChangeSent,
	changeSent,
	lineMark,
	markSent,
	readChange,
	type SketchChange,
	settled,
	sketchChange,
	withChange,
} from "../../../../core/sketches/change.js";
import { EMPTY_SKETCH, type Sketch, type SketchLine } from "../../../../core/sketches/sketch.js";
import type { SketchBook } from "../sketches/book.js";
import { type Act, ELSEWHERE, MISSED } from "./drawnThere.js";
import { HandTeller } from "./handTold.js";
import type { LineUnderWay } from "./sketchTold.js";

interface Waiting {
	seq: number;
	of: string;
	change: SketchChange;
	sent: ChangeSent;
	/** When it was drawn, and last sent; 0 for not yet. */
	made: number;
	at: number;
	/** The editor has said that it is done: only the word of the sketch with it is to come. */
	done: boolean;
}

/** How often it is looked whether anything is to be sent again, and how long an answer is waited for, in milliseconds. */
const LOOKS = 500;
const ANSWERS = 1500;
/** How long after a change is said to be done all of the sketch is asked for, where that was not told. */
const TOLD = 4000;
/** One that waits longer than this is said to. */
const SAID = 1500;
/** So many are sent again in one go. */
const ONCE = 60;
/** The most lines remembered as drawn here, and steps back kept for a page loaded again. */
const KNOWN = 6000;
const STEPS = 60;

export const waitingKey = (as: string): string => `${OWN_KEY}.drawn:${as}`;
interface Kept {
	at: number;
	waiting: { of: string; sent: ChangeSent }[];
	undo: { of: string; steps: ChangeSent[] };
}
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

export class DrawnHere {
	/** The sketch as the editor has it. */
	private base: Sketch = EMPTY_SKETCH;
	/** Which sketch that is. */
	private of: string | null = null;
	/** The book as it was sent last. */
	private was: Sketch = EMPTY_SKETCH;
	private waiting: Waiting[] = [];
	private seq = 0;
	private readonly numbers = new Map<number, number>();
	private readonly known = new Map<string, SketchLine>();
	private back: Kept["undo"] | null = null;
	private timer: ReturnType<typeof setInterval> | undefined;
	private link: string | null = null;
	private due = false;
	private readonly listeners = new Set<() => void>();
	/** How many wait longer than they should. */
	private late = 0;
	/** Hears why something was not done. */
	refused: ((why: string) => void) | null = null;

	constructor(
		private readonly side: Pick<
			ViewSide,
			"act" | "onDone" | "getState" | "subscribe" | "again" | "as"
		>,
		readonly book: SketchBook,
		/** A line is being drawn, or rubbed out: nothing of the others' is laid under it until it is done. */
		private readonly busy: () => boolean,
		private readonly store: Store | null = storeHere(),
		private readonly now: () => number = () => Date.now(),
	) {
		book.heard = () => this.drew();
		side.onDone = (n, ok, why) => this.answered(n, ok, why);
	}

	start(): () => void {
		this.load();
		this.timer = setInterval(this.look, LOOKS);
		const over = this.side.subscribe(() => this.linked(this.side.getState()));
		this.linked(this.side.getState());
		const keep = () => this.keep();
		globalThis.addEventListener?.("pagehide", keep);
		return () => {
			clearInterval(this.timer);
			over();
			globalThis.removeEventListener?.("pagehide", keep);
			this.keep();
		};
	}
	subscribe = (heard: () => void): (() => void) => {
		this.listeners.add(heard);
		return () => this.listeners.delete(heard);
	};
	/** How many changes wait for the editor for longer than they should. */
	lateNow = (): number => this.late;

	// -- what is drawn here ------------------------------------------------------------------

	private drew(): void {
		const { lastSketch: now } = this.book;
		if (now === this.was || this.of === null) return;
		const change = sketchChange(this.was, now, (lines) => {
			markSent(lines);
			for (const line of lines) this.known.set(lineMark(line), line);
		});
		this.was = now;
		while (this.known.size > KNOWN) this.known.delete(this.known.keys().next().value as string);
		if (!change) return;
		this.add(change, changeSent(change), this.of);
		if (this.due) queueMicrotask(() => this.lay());
		this.keepSoon();
	}
	private add(change: SketchChange, sent: ChangeSent, of: string): void {
		const one = { seq: ++this.seq, of, change, sent, made: this.now(), at: 0, done: false };
		this.waiting.push(one);
		this.send(one);
	}
	private send(one: Waiting): void {
		const { is, editor } = this.side.getState();
		if (is !== "with" || !editor?.draws || one.of !== this.of) return;
		const oldest = this.waiting.find(({ done, of }) => !done && of === one.of)?.seq ?? one.seq;
		const act: Act = { kind: "change", of: one.of, seq: one.seq, oldest, change: one.sent };
		const n = this.side.act(act);
		if (n === null) return;
		one.at = this.now();
		this.numbers.set(n, one.seq);
	}
	/** The line under way, for the others to see. */
	hand(hand: LineUnderWay | null): void {
		const { is, editor } = this.side.getState();
		if (is !== "with" || !editor?.draws || this.of === null) return;
		this.side.act({ kind: "hand", of: this.of, hand: this.hands.next(hand) } satisfies Act);
	}
	private readonly hands = new HandTeller();

	// -- what the editor says ------------------------------------------------------------------

	/** The sketch as the editor has it now, which is `of`; `acts`: the last change of this view's that is in it. */
	told(sketch: Sketch, of: string, acts: number): void {
		this.base = settled(this.base, sketch, (mark) => this.known.get(mark));
		const another = of !== this.of;
		this.of = of;
		const count = this.waiting.length;
		this.waiting = this.waiting.filter((one) => one.seq > acts || one.of !== of);
		if (this.waiting.length !== count) this.keepSoon();
		if (another) {
			const undo = this.back?.of === of ? this.back.steps : [];
			this.back = null;
			this.was = this.over();
			this.book.startWith(this.was, undo.flatMap(readBack));
			this.resend();
		} else this.lay();
	}
	/** The editor's, with what waits here over it. */
	private over(): Sketch {
		return this.waiting
			.filter(({ of }) => of === this.of)
			.reduce((sketch, { change }) => withChange(sketch, change), this.base);
	}
	private lay(): void {
		if (this.busy()) {
			this.due = true;
			return;
		}
		this.due = false;
		// Done here since it was last asked: that waits as well, and is not lost under this.
		this.drew();
		this.was = settled(this.book.lastSketch, this.over());
		this.book.joinedBy(this.was);
	}
	private answered(n: number, ok: boolean, why?: string): void {
		const seq = this.numbers.get(n);
		this.numbers.delete(n);
		const one = this.waiting.find((each) => each.seq === seq);
		if (!one) return;
		if (ok) {
			one.done = true;
			one.at = this.now();
			return this.look();
		}
		if (why === ELSEWHERE) return;
		if (why === MISSED) return this.resend();
		this.waiting = this.waiting.filter((each) => each !== one);
		this.lay();
		this.keepSoon();
		this.refused?.(why ?? "The editor did not take that.");
	}
	private linked({ is, editor }: LinkState): void {
		const link = is === "with" && editor?.draws ? editor.id : null;
		if (link === this.link) return;
		this.link = link;
		// Another editor, or this one back: what it has of these is told with its sketch.
		if (link === null) return;
		for (const one of this.waiting) one.done = false;
		this.resend();
	}
	private resent = Number.NEGATIVE_INFINITY;
	private resend(): void {
		if (this.now() - this.resent < LOOKS / 2) return;
		this.resent = this.now();
		const all = this.waiting.filter(({ done, of }) => !done && of === this.of);
		for (const one of all.slice(0, ONCE)) this.send(one);
	}
	private look = (): void => {
		const now = this.now();
		if (this.due) this.lay();
		const { waiting, link } = this;
		const open = waiting.find(({ done, of }) => !done && of === this.of);
		if (link && open && now - open.at > ANSWERS) this.resend();
		if (link && waiting.some(({ done, at }) => done && now - at > TOLD)) {
			for (const one of waiting) if (one.done) one.at = now;
			this.side.again("sketch");
		}
		const late = waiting.filter(({ done, made }) => !done && now - made > SAID).length;
		if (late === this.late) return;
		this.late = late;
		for (const heard of this.listeners) heard();
	};

	// -- over a page loaded again -----------------------------------------------------------------

	private keeping: ReturnType<typeof setTimeout> | undefined;
	private keepSoon(): void {
		clearTimeout(this.keeping);
		this.keeping = setTimeout(() => this.keep(), 250);
	}
	private keep(): void {
		clearTimeout(this.keeping);
		const { store, side } = this;
		if (!store || !side.as) return;
		const steps = this.of === null ? [] : this.book.stepsBack(STEPS).map(sentOnce);
		const kept: Kept = {
			at: this.now(),
			waiting: this.waiting.map(({ of, sent }) => ({ of, sent })),
			undo: this.back ?? { of: this.of ?? "", steps },
		};
		try {
			if (kept.waiting.length + kept.undo.steps.length === 0) store.removeItem(waitingKey(side.as));
			else store.setItem(waitingKey(side.as), JSON.stringify(kept));
		} catch {
			// No room for the steps back: what waits is worth more.
			try {
				store.setItem(
					waitingKey(side.as),
					JSON.stringify({ ...kept, undo: { of: "", steps: [] } }),
				);
			} catch {
				// Then it lasts as long as the page.
			}
		}
	}
	private load(): void {
		const { store, side } = this;
		if (!store || !side.as) return;
		const own = waitingKey(side.as);
		const keys = Array.from({ length: store.length }, (_, i) => store.key(i) ?? "");
		for (const key of keys.filter((one) => one.startsWith(waitingKey("")))) {
			try {
				const kept = JSON.parse(store.getItem(key) ?? "null") as Kept | null;
				if (!kept || !Array.isArray(kept.waiting)) continue;
				for (const { of, sent } of kept.waiting) {
					const read = readChange(sent);
					if (typeof of === "string" && "change" in read) this.add(read.change, sent, of);
				}
				if (key === own && kept.undo?.steps?.length > 0) this.back = kept.undo;
				// Another tab's, which is gone: what waited there waits here, and arrives once.
				if (key !== own) store.removeItem(key);
			} catch {
				store.removeItem(key);
			}
		}
	}
}

const readBack = (sent: ChangeSent): SketchChange[] => {
	const read = readChange(sent);
	return "change" in read ? [read.change] : [];
};
const texts = new WeakMap<SketchChange, ChangeSent>();
const sentOnce = (change: SketchChange): ChangeSent => {
	let sent = texts.get(change);
	if (!sent) {
		sent = changeSent(change);
		texts.set(change, sent);
	}
	return sent;
};
function storeHere(): Store | null {
	try {
		return globalThis.localStorage ?? null;
	} catch {
		return null;
	}
}
