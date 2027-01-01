/**
 * The sketch of one place while the page is open: what is in it now, the
 * steps back and forth, and its keeping (`server/sketches.ts`). It is there
 * whether or not it is being drawn in, for the view to show.
 *
 * It is written a moment after each step, one writing at a time. What another
 * window wrote is never written over, nor is a file that cannot be read here:
 * then nothing more is kept, and `problem` says so.
 *
 * Until it is written the browser itself has what differs from the file
 * (`../shapes/keepStore.ts`), as a page that goes may not see a writing done.
 * The next time that is taken up where the file is still the one it was drawn
 * over. That is quick for a sketch of any size; the file is all of it, so a
 * large one is written less often, and never while a hand draws.
 */

import { holdsMemory } from "../../../../app/heldMemory.js";
import { IS_STATIC_HOST } from "../../../../app/pages.js";
import { placeKeyIn } from "../../../../app/placeFile.js";
import { onPlaceSteps, stepsMadeBy } from "../../../../app/placeHistory.js";
import { setSketchKeeper } from "../../../../app/sketchKeeping.js";
import {
	insteadOf,
	lineOf,
	StepLine,
	stepped,
	steppedAt,
	undoneSince,
} from "../../../../app/stepOrder.js";
import { type SketchChange, sketchChange, withChange } from "../../../../core/sketches/change.js";
import {
	drawnOn,
	type LayerSet,
	layerAdded,
	layerAt,
	layerMoved,
	withLayer,
	withLines,
	withLinesOf,
	withoutLayer,
} from "../../../../core/sketches/layers.js";
import { sketchBeside } from "../../../../core/sketches/near.js";
import {
	changedPage,
	EMPTY_SKETCH,
	lineCount,
	type Sketch,
	type SketchLayer,
	type SketchLine,
	type SketchPage,
	shownLines,
	withoutPage,
} from "../../../../core/sketches/sketch.js";
import {
	asUsed,
	type LineMarks,
	linesIn,
	marked,
	readSketch,
	sketchMark,
	writeSketch,
} from "../../../../core/sketches/sketchFile.js";
import { boxOf, copied, thingById, thingsOf } from "../../../../core/sketches/things.js";
import { dropKept, getKept, keysKept, putKept } from "../shapes/keepStore.js";
import { LayerRows, type PencilPage } from "../viewport/pencil.js";
import { keptByHost } from "./sketchApi.js";
import { onAfterUse, shownUsed } from "./used.js";

/** Where a book is read from and written to. */
export interface BookKeeping {
	read(): Promise<string | null>;
	/** Answers the mark of what it wrote; `was`, the mark of what is there. */
	write(text: string | null, was: string): Promise<string>;
}

/** What the browser has of a sketch that is not written yet. */
export interface BookNear {
	get(): Promise<string | null>;
	/** Answers false, now or later, where there was no room for it. */
	put(text: string | null): unknown;
	/** The project itself is in this browser too, and is as short of room. */
	alone?: boolean;
	/** Nothing has the last step but the page. Told once. */
	unkept?(): void;
	/** So many lines of the file are damaged, and left out. */
	lost?(lines: number): void;
}
const NOWHERE: BookNear = { get: async () => null, put: () => undefined };
/** A sketch that takes longer than this to be put there, in milliseconds, is not with every step, but as the page goes. */
const SLOW = 12;

/** The most steps kept to go back. */
const STEPS = 300;
/** How long after a step it is written, in milliseconds. */
const SOON = 400;
/** One that takes a while is written so much less often than it takes, and no later than this after a step. */
const RARER = 25;
const LATEST = 20_000;
/** And how long after one that could not be. */
const AGAIN = 5000;

/** The pages a sketch is of and which of them was drawn on: what a step goes back to. */
export interface BookStep {
	sketch: Sketch;
	page: number;
	/** It was done from DataModel's rows, and is Undo's in Build as well: what it did, in words. */
	label?: string;
	/**
	 * Somebody else drew in it since: what this step does, to be done to what
	 * there is then, where going back to `sketch` would take theirs back too.
	 */
	by?: SketchChange;
}

const HIDDEN = "roswaal.sketches.hidden";
const keptHidden = (): boolean => {
	try {
		return localStorage.getItem(HIDDEN) === "true";
	} catch {
		return false;
	}
};

export class SketchBook {
	sketch: Sketch = EMPTY_SKETCH;
	/** The page drawn on, by its id; 0 for the lines in the place itself, which may have none yet. */
	page = 0;
	/** None of it is shown. */
	hidden = keptHidden();
	/** Why what is drawn is not kept; null while it is. */
	problem: string | null = null;
	/** It has been read, or was found not to be readable. */
	ready = false;
	private last: BookStep = { sketch: EMPTY_SKETCH, page: 0 };
	private undos: BookStep[] = [];
	private redos: BookStep[] = [];
	private readonly listeners = new Set<() => void>();
	private mark = "";
	private kept: Sketch = EMPTY_SKETCH;
	private timer: ReturnType<typeof setTimeout> | undefined;
	private writing: Promise<void> | null = null;

	constructor(
		private readonly keeping: BookKeeping,
		private readonly near: BookNear = NOWHERE,
		/** The steps of the place it is of, among which its own are. */
		private readonly line = new StepLine(),
	) {
		line.hold((work) => {
			const redos = undoneSince(this.redos, work);
			if (redos.length === this.redos.length) return;
			this.redos = redos;
			this.tell();
		});
		void this.open();
	}

	subscribe = (heard: () => void): (() => void) => {
		this.listeners.add(heard);
		return () => this.listeners.delete(heard);
	};
	/** Those who show it hear that it is another. */
	tell(): void {
		for (const heard of this.listeners) heard();
	}

	private async open(): Promise<void> {
		try {
			const text = await this.keeping.read();
			this.mark = sketchMark(text);
			const read = text === null ? { sketch: EMPTY_SKETCH } : readSketch(text);
			if ("problem" in read)
				this.problem = `The sketches here could not be read: ${read.problem}. What you draw is not kept.`;
			else {
				if ("lost" in read && read.lost > 0) this.near.lost?.(read.lost);
				this.kept = read.sketch;
				const kept = (await this.unwritten()) ?? read.sketch;
				// Something was drawn before it came: that lies over what was kept, and so did each step to it.
				const under = (sketch: Sketch): Sketch =>
					sketch.pages.length > 0 ? { pages: [...kept.pages, ...sketch.pages] } : kept;
				const step = (one: BookStep): BookStep => ({ ...one, sketch: under(one.sketch) });
				const { sketch, last } = this;
				this.last = step(last);
				this.sketch = sketch === last.sketch ? this.last.sketch : under(sketch);
				this.undos = this.undos.map((was) => insteadOf(was, step(was)));
				this.redos = this.redos.map((was) => insteadOf(was, step(was)));
			}
		} catch {
			this.problem = "The sketches here could not be read. What you draw is not kept.";
		}
		this.ready = true;
		this.soon();
		this.tell();
	}

	/** What was not written the last time, where that is over what the file still is. */
	private async unwritten(): Promise<Sketch | null> {
		try {
			const text = await this.near.get();
			this.isNear = text !== null;
			const from = JSON.parse(text ?? "null");
			if (!from || from.over !== this.mark || typeof from.sketch !== "string") return null;
			const read = readSketch(from.sketch, linesIn(this.kept));
			return "problem" in read ? null : read.sketch;
		} catch {
			return null;
		}
	}
	private took = 0;
	private isNear = false;
	/** The number of each line of what the file has. */
	private numbered: { of: Sketch; lines: ReadonlyMap<SketchLine, number> } | null = null;
	/** Into the browser until it is written; `going`: the page may be, so however long that takes. */
	toNear(going = false): void {
		const { last, kept, mark } = this;
		if (!this.ready || this.problem || (this.took > SLOW && !going)) return;
		if (last.sketch === kept) {
			if (this.isNear) this.near.put(null);
			this.isNear = false;
			return;
		}
		if (this.numbered?.of !== kept)
			this.numbered = { of: kept, lines: new Map(linesIn(kept).map((line, i) => [line, i])) };
		const from = performance.now();
		const sketch = writeSketch(last.sketch, this.numbered.lines);
		const put = this.near.put(JSON.stringify({ over: mark, sketch }));
		this.isNear = true;
		this.took = performance.now() - from;
		void Promise.resolve(put).then((kept) => {
			this.noRoom = kept === false;
			if (this.near.alone) this.sayUnkept();
		});
	}
	/** The browser had no room for the last step, which the project may have all the same. */
	private noRoom = false;
	private toldUnkept = false;
	private sayUnkept(): void {
		if (!this.noRoom || this.toldUnkept) return;
		this.toldUnkept = true;
		this.near.unkept?.();
	}

	hide(on: boolean): void {
		if (this.hidden === on) return;
		this.hidden = on;
		try {
			localStorage.setItem(HIDDEN, String(on));
		} catch {
			// Storage that refuses: it lasts as long as the page.
		}
		this.tell();
	}

	// -- lines that something was made along ----------------------------------------------------

	/**
	 * Those with these `points` are used, or are not any more: in what is there
	 * now and in every step of it, as this is no step of the sketch. It goes
	 * with what was made along them, and is undone and redone with that.
	 */
	use(points: ReadonlySet<Float64Array>, on: boolean): void {
		if (points.size === 0) return;
		// One that several steps have is the same one in all of them still.
		const known = new Map<SketchLine, SketchLine>();
		const one = (line: SketchLine): SketchLine => {
			if (!points.has(line.points)) return line;
			let next = known.get(line);
			if (!next) {
				next = asUsed(line, on);
				known.set(line, next);
			}
			return next;
		};
		const layers = new Map<readonly SketchLine[], readonly SketchLine[]>();
		const lines = (was: readonly SketchLine[]): readonly SketchLine[] => {
			let next = layers.get(was);
			if (!next) {
				const now = was.map(one);
				next = now.some((line, i) => line !== was[i]) ? now : was;
				layers.set(was, next);
			}
			return next;
		};
		const sketches = new Map<Sketch, Sketch>();
		const to = (was: Sketch): Sketch => {
			let next = sketches.get(was);
			if (!next) {
				next = withLines(was, lines);
				sketches.set(was, next);
			}
			return next;
		};
		this.everywhere(to);
	}

	/** What is there now, and every step of it, as `to` makes them: no step of the sketch itself. */
	private everywhere(to: (sketch: Sketch) => Sketch): void {
		const step = (was: BookStep): BookStep => ({ ...was, sketch: to(was.sketch) });
		const { sketch } = this;
		this.sketch = to(sketch);
		this.last = step(this.last);
		this.undos = this.undos.map((was) => insteadOf(was, step(was)));
		this.redos = this.redos.map((was) => insteadOf(was, step(was)));
		if (this.sketch === sketch) return;
		this.soon();
		this.tell();
	}

	/**
	 * `found`, that a model put in the place had with it, among what is here:
	 * on the layer of its name, or one of its own under the others. As with
	 * the lines that are used it is no step here: it goes with the model.
	 * Answers what it is here, without what there is already.
	 */
	join(found: Sketch): Sketch | null {
		const beside = sketchBeside(found, this.sketch);
		if (!beside) return null;
		// Lines drawn as one thing are known by a number: not one that others have.
		const last = linesIn(this.sketch).reduce((n, { lies }) => Math.max(n, lies?.group ?? 0), 0);
		const own = withLines(beside, (lines) =>
			lines.map((line) =>
				line.lies ? { ...line, lies: { ...line.lies, group: line.lies.group + last } } : line,
			),
		);
		this.put(own, true);
		return own;
	}
	/** `own`, once joined, put in again or taken out, as the model it came with is. */
	put(own: Sketch, on: boolean): void {
		const lines = new Set(linesIn(own).map(({ points }) => points));
		const known = new Map<Sketch, Sketch>();
		this.everywhere((was) => {
			let next = known.get(was);
			if (!next) {
				next = on ? joined(was, own) : parted(was, own, lines);
				known.set(was, next);
			}
			return next;
		});
	}

	/** How many lines are used, of those that may be changed. */
	get used(): number {
		let n = 0;
		for (const page of this.sketch.pages)
			for (const { lines, locked } of page.layers)
				if (!locked) for (const { used } of lines) if (used) n++;
		return n;
	}
	/** All that are used taken away, but for those on a locked layer: a step. Answers how many. */
	clearUsed(): number {
		const { used } = this;
		if (used > 0)
			this.act((sketch) =>
				withLines(sketch, (lines, { locked }) =>
					locked || !lines.some((line) => line.used) ? lines : lines.filter((line) => !line.used),
				),
			);
		return used;
	}

	// -- steps -----------------------------------------------------------------------------

	get canUndo(): boolean {
		return this.undos.length > 0 || this.sketch !== this.last.sketch;
	}
	get canRedo(): boolean {
		return this.redos.length > 0;
	}

	/** When something new was last done, in the place or in any of its sketches. */
	get worked(): number {
		return this.line.worked;
	}
	/** Something new was done beside it, on the same line of steps. */
	work(at?: number): void {
		this.line.work(at);
	}
	/** When the step that `which` would take was done, or undone. */
	steppedAt(which: "undo" | "redo"): number {
		this.commit();
		return steppedAt((which === "undo" ? this.undos : this.redos).at(-1));
	}

	/** What has changed since the last step is a step, to go back over. */
	commit(label?: string): void {
		if (this.sketch === this.last.sketch) return;
		this.undos.push(stepped(label === undefined ? this.last : { ...this.last, label }));
		if (this.undos.length > STEPS) this.undos.shift();
		this.redos = [];
		this.last = { sketch: this.sketch, page: this.page };
		this.line.work();
		this.soon();
	}
	/** It is of the last step still: a change of mind right after it. */
	amend(): void {
		this.last = { sketch: this.sketch, page: this.page };
		this.soon();
	}
	/** All as it was at the last step. */
	revert(): void {
		this.sketch = this.last.sketch;
		this.page = this.last.page;
	}

	/** A step back or forth; answers what it was before, or null where there is none. */
	step(which: "undo" | "redo"): Sketch | null {
		this.commit();
		const [from, to] = which === "undo" ? [this.undos, this.redos] : [this.redos, this.undos];
		const next = from.pop();
		if (!next) return null;
		const was = this.sketch;
		// To the page the change is on, so that it is seen.
		const { label, by } = next;
		this.sketch = by ? withChange(was, by) : next.sketch;
		const back = by && (sketchChange(this.sketch, was) ?? []);
		to.push(
			stepped({
				...{ sketch: was, page: this.page },
				...(label === undefined ? {} : { label }),
				...(back ? { by: back } : {}),
			}),
		);
		// The next goes on from where this one led, which is not where one is.
		if (by) this.stepsBy(from, next.sketch);
		this.page = this.sketch.pages.some(({ id }) => id === next.page) ? next.page : 0;
		this.last = { sketch: this.sketch, page: this.page };
		this.soon();
		return was;
	}
	/** The last of `steps`, which leads on from `here`, is done by what it changes from now on. */
	private stepsBy(steps: BookStep[], here: Sketch): void {
		const last = steps.at(-1);
		if (last && !last.by) last.by = sketchChange(here, last.sketch) ?? [];
	}

	// -- another hand -------------------------------------------------------------------------

	/** Hears each change made here, once it is of a step. */
	heard: (() => void) | null = null;
	/** The sketch as its last step here left it. */
	get lastSketch(): Sketch {
		return this.last.sketch;
	}
	/**
	 * It is `next` now by another hand than this one's: no step here, and what
	 * is under way here stays over it. The steps there are take back what they
	 * did, and nothing of that one's.
	 */
	joinedBy(next: Sketch): void {
		const { sketch } = this.last;
		if (next === sketch) return;
		const own = this.sketch === sketch ? null : sketchChange(sketch, this.sketch);
		this.stepsBy(this.undos, sketch);
		this.stepsBy(this.redos, sketch);
		this.sketch = own ? withChange(next, own) : next;
		this.page = this.sketch.pages.some(({ id }) => id === this.page) ? this.page : 0;
		this.last = { sketch: next, page: this.page };
		this.soon(false);
		this.tell();
	}
	/** What the last steps here take back, the last of them last: for a page that is loaded again. */
	stepsBack(most: number): SketchChange[] {
		const { undos, last } = this;
		return undos.slice(-most).map((step, i, some) => {
			if (step.by) return step.by;
			let by = this.takes.get(step);
			if (!by) {
				by = sketchChange((some[i + 1] ?? last).sketch, step.sketch) ?? [];
				this.takes.set(step, by);
			}
			return by;
		});
	}
	private readonly takes = new WeakMap<BookStep, SketchChange>();
	/** Another sketch than this was: none of its steps are. */
	startWith(sketch: Sketch, undos: readonly SketchChange[] = []): void {
		this.sketch = sketch;
		this.last = { sketch, page: 0 };
		this.page = 0;
		this.undos = undos.map((by) => stepped({ sketch: EMPTY_SKETCH, page: 0, by }));
		this.redos = [];
		this.tell();
	}

	// -- from DataModel's rows: see rows.ts ----------------------------------------------------

	/** The last step each way where it was done from there; null for another, or none. */
	nextThere(which: "undo" | "redo"): { at: number; label: string } | null {
		if (this.sketch !== this.last.sketch) return null;
		const step = (which === "undo" ? this.undos : this.redos).at(-1);
		return step?.label === undefined ? null : { at: steppedAt(step), label: step.label };
	}
	stepThere(which: "undo" | "redo"): void {
		this.step(which);
		this.tell();
	}
	/** A note or a drawing called something else, or with nothing by what it is again; or hidden by itself. */
	markThing(id: string, marks: Pick<LineMarks, "name" | "hidden">, label: string): void {
		this.markThings([id], marks, label);
	}
	removeThing(id: string, label: string): void {
		this.removeThings([id], label);
	}
	/** Several at once are one step. */
	markThings(
		ids: readonly string[],
		marks: Pick<LineMarks, "name" | "hidden">,
		label: string,
	): void {
		this.withThings(ids, (line) => marked(line, marks), label);
	}
	removeThings(ids: readonly string[], label: string): void {
		this.withThings(ids, () => null, label);
	}
	/** Each again, a little to the side of itself. Answers the ids of the copies. */
	duplicateThings(ids: readonly string[], label: string): string[] {
		const lines = ids.flatMap((id) => thingById(this.sketch, id)?.lines ?? []);
		if (lines.length === 0) return [];
		const by = Math.max(boxOf(lines).size * 0.05, 0.05);
		const made = copied(this.sketch, lines, [by, by, 0]);
		this.act(() => made.sketch, false, label);
		const own = new Set(made.lines);
		return thingsOf(this.sketch).flatMap(({ id, lines }) =>
			lines.some((line) => own.has(line)) ? id : [],
		);
	}
	private withThings(
		ids: readonly string[],
		to: (line: SketchLine) => SketchLine | null,
		label: string,
	): void {
		const things = ids.flatMap((id) => thingById(this.sketch, id) ?? []);
		if (things.length === 0) return;
		const own = new Set(things.flatMap(({ lines }) => lines));
		this.act(
			(sketch) =>
				[...new Set(things.map(({ layer }) => layer.id))].reduce(
					(all, id) =>
						withLinesOf(all, id, (lines) =>
							lines.flatMap((line) => (own.has(line) ? (to(line) ?? []) : line)),
						),
					sketch,
				),
			false,
			label,
		);
	}
	setPage(id: number, set: Partial<Pick<SketchPage, "name" | "hidden">>, label: string): void {
		this.act((sketch) => changedPage(sketch, id, (page) => ({ ...page, ...set })), false, label);
	}
	removePage(id: number, label: string): void {
		this.act((sketch) => withoutPage(sketch, id), false, label);
		if (this.page === id) this.page = 0;
	}

	// -- keeping ---------------------------------------------------------------------------

	private soon(here = true, after = Math.min(LATEST, Math.max(SOON, this.wrote * RARER))): void {
		if (here) this.heard?.();
		clearTimeout(this.timer);
		this.toNear();
		if (this.sketch === this.kept || this.problem || !this.ready) {
			this.due = 0;
			return;
		}
		const now = performance.now();
		// Step after step does not put it off for ever.
		this.due = this.due > 0 && after > SOON ? Math.min(this.due, now + after) : now + after;
		this.timer = setTimeout(() => this.keepOnce(), Math.max(0, this.due - now));
	}
	/** When it is to be written, and how long that took the last time, in milliseconds. */
	private due = 0;
	private wrote = 0;
	/** A hand draws or rubs: it is not written under it. */
	busy = false;
	private keepOnce(): void {
		if (this.busy) this.timer = setTimeout(() => this.keepOnce(), SOON);
		else void this.keep();
	}

	/** Written now, where it has changed since it was. */
	async keep(): Promise<void> {
		clearTimeout(this.timer);
		while (this.writing) await this.writing;
		const { last, kept, mark } = this;
		if (!this.ready || this.problem || last.sketch === kept) return;
		this.due = 0;
		const from = performance.now();
		const some = lineCount(last.sketch) > 0 || last.sketch.pages.some(({ paper }) => paper);
		this.writing = this.keeping
			.write(some ? writeSketch(last.sketch) : null, mark)
			.then(
				(now) => {
					this.wrote = performance.now() - from;
					this.mark = now;
					this.kept = last.sketch;
					this.toNear();
				},
				(err: { message?: string; code?: string }) => {
					if (err.code === "sketches-stay") {
						this.problem = `${err.message} What you draw now is not kept.`;
						this.tell();
					} else {
						this.sayUnkept();
						this.soon(false, AGAIN);
					}
				},
			)
			.finally(() => {
				this.writing = null;
			});
		await this.writing;
	}

	/** Its project is gone: it is written nowhere from here on. */
	close(): void {
		clearTimeout(this.timer);
		this.problem = "The project is not there any more.";
	}

	/** Its place is out again: what could not be written meanwhile is. */
	resume(): void {
		this.soon(false);
	}

	// -- layers: see core/sketches/layers.ts ---------------------------------------------------

	/** Which layer of each page is drawn on, by their ids. */
	private readonly on = new Map<number, number>();
	/** The one of `page` that is. */
	layerOf(page: SketchPage): SketchLayer {
		return drawnOn(page, this.on.get(page.id));
	}
	pickLayer(id: number): void {
		const at = layerAt(this.sketch, id);
		if (!at) return;
		this.on.set(at.page.id, id);
		this.page = at.page.id;
		this.tell();
	}
	/** A layer set otherwise: a step, or `underWay` until `commit`, while a slider moves. */
	setLayer(id: number, set: LayerSet, underWay = false, label?: string): void {
		this.act((sketch) => withLayer(sketch, id, set), underWay, label);
	}
	/** A new one right over `over`, and drawn on. */
	addLayer(over: number): void {
		const added = layerAdded(this.sketch, over);
		if (!added) return;
		this.act(() => added.sketch);
		this.pickLayer(added.id);
	}
	moveLayer(id: number, to: number): void {
		this.act((sketch) => layerMoved(sketch, id, to));
	}
	removeLayer(id: number, label?: string): void {
		this.act((sketch) => withoutLayer(sketch, id), false, label);
	}
	/** One found in the place itself (`core/sketches/fromStudio.ts`) is this one from here on: a step, and only where there is none, or `beside` what there is. */
	takeUp(found: Sketch, beside = false): void {
		if (beside) this.act((sketch) => joined(sketch, found));
		else if (lineCount(this.sketch) > 0) return;
		else this.act(({ pages }) => ({ pages: [...found.pages, ...pages] }));
		// Asked for, it is to be seen.
		this.hide(false);
	}
	private act(change: (sketch: Sketch) => Sketch, underWay = false, label?: string): void {
		if (!underWay) this.commit();
		this.sketch = change(this.sketch);
		if (!underWay) this.commit(label);
		this.tell();
	}

	// -- as it is drawn ----------------------------------------------------------------------

	/** Each layer's rows, by its id. */
	private readonly rows = new Map<number, LayerRows>();

	/** What it takes: its lines, each list of them by `weigh`, and their rows. */
	bytes(weigh: (lines: readonly SketchLine[]) => number): number {
		let n = 0;
		for (const { layers } of this.sketch.pages) for (const { lines } of layers) n += weigh(lines);
		for (const layer of this.rows.values()) for (const own of layer.rows) n += own.held;
		return n;
	}

	/** The pages the view shows, each with its layers' rows; `on`: what is drawn on, a paper whose edge is lit or the air of the place. */
	pages(on: "paper" | "air" | null = null): PencilPage[] {
		const { sketch, rows } = this;
		const there = new Set(sketch.pages.flatMap(({ layers }) => layers.map(({ id }) => id)));
		for (const id of rows.keys()) if (!there.has(id)) rows.delete(id);
		if (this.hidden) return [];
		return sketch.pages.flatMap((page) => {
			if (page.hidden) return [];
			const layers = page.layers.flatMap(({ id, lines, hidden, strong }) => {
				if (hidden) return [];
				let own = rows.get(id);
				if (!own) {
					own = new LayerRows();
					rows.set(id, own);
				}
				own.set(shownUsed(shownLines(lines)));
				return own.rows.map((rows) => ({ rows, strong }));
			});
			const { paper } = page;
			const picked = on === "paper" && page.id === this.page;
			return [{ paper: paper && { ...paper, picked }, air: on === "air", layers }];
		});
	}
}

/** `own` in `sketch`: a paper beside its papers, and what lies in the place on the layers of the same name. */
function joined(sketch: Sketch, own: Sketch): Sketch {
	const pages = [...sketch.pages];
	for (const page of own.pages) {
		const at = page.paper ? -1 : pages.findIndex(({ paper }) => !paper);
		if (at < 0) {
			pages.push(page);
			continue;
		}
		const layers = [...pages[at].layers];
		for (const layer of page.layers) {
			const on = layers.findIndex(
				({ name, locked, hidden }) => name === layer.name && !locked && !hidden,
			);
			if (on < 0) layers.unshift(layer);
			else layers[on] = { ...layers[on], lines: [...layers[on].lines, ...layer.lines] };
		}
		pages[at] = { ...pages[at], layers };
	}
	return { pages };
}
/** And without it: its `lines`, and its papers and layers where nothing else is on them. */
function parted(sketch: Sketch, own: Sketch, lines: ReadonlySet<Float64Array>): Sketch {
	const ids = new Set(own.pages.flatMap((page) => [page.id, ...page.layers.map(({ id }) => id)]));
	return {
		pages: sketch.pages.flatMap((page) => {
			const layers = page.layers.flatMap((layer) => {
				if (!layer.lines.some(({ points }) => lines.has(points))) return [layer];
				const left = layer.lines.filter(({ points }) => !lines.has(points));
				return left.length === 0 && ids.has(layer.id) ? [] : [{ ...layer, lines: left }];
			});
			const gone = ids.has(page.id) && layers.every((layer) => layer.lines.length === 0);
			return gone ? [] : [{ ...page, layers }];
		}),
	};
}

/** What of a sketch the browser has is kept by its place, under this. */
const NEAR = "roswaal.sketches.of:";
const books = new Map<string, SketchBook>();
// What becomes of used lines is one choice for every sketch.
onAfterUse(() => {
	for (const book of books.values()) book.tell();
});
/** Each layer's lines in bytes: a layer drawn on has another list. */
const weighed = new WeakMap<readonly SketchLine[], number>();
function weigh(lines: readonly SketchLine[]): number {
	let bytes = weighed.get(lines);
	if (bytes === undefined) {
		// Its numbers, and its colour, its width and the rest beside them.
		bytes = lines.reduce((n, { points }) => n + points.byteLength + 250, 0);
		weighed.set(lines, bytes);
	}
	return bytes;
}
/**
 * What the sketches open take, for the memory bar: every line as it is now,
 * and its rows as the view draws them. Not the lines rubbed out that Undo
 * could bring back: less than there is by those.
 */
holdsMemory("sketches", () => {
	let bytes = 0;
	for (const book of books.values()) bytes += book.bytes(weigh);
	return { drawings: bytes };
});
/** The one of the place `file` in the project `root`: the same for as long as the page is open. */
export function bookOf(
	root: string,
	file: string,
	keeping: (root: string, file: string) => BookKeeping,
	told: Pick<BookNear, "unkept" | "lost"> = {},
): SketchBook {
	const key = `${root}|${file}`;
	let book = books.get(key);
	if (!book) {
		const name = NEAR + key;
		const near: BookNear = {
			get: () => getKept(name),
			put: (text) => putKept(name, text),
			alone: IS_STATIC_HOST,
			...told,
		};
		book = new SketchBook(keeping(root, file), near, lineOf(placeKeyIn(root, file)));
		books.set(key, book);
	}
	return book;
}
/** Those of the project at `root` are gone, with it: another is there now, and none of them is written any more. */
export async function forgetBooks(root: string): Promise<void> {
	for (const [key, book] of books) {
		if (!key.startsWith(`${root}|`)) continue;
		book.close();
		books.delete(key);
	}
	for (const key of await keysKept()) if (key.startsWith(`${NEAR}${root}|`)) await dropKept(key);
}
/** All of them written now: the page may be going, or what is written is about to be read. */
export async function keepBooks(): Promise<void> {
	await Promise.all(
		[...books.values()].map((book) => {
			book.toNear(true);
			return book.keep();
		}),
	);
}

/** What came with each model put in, by the step that did it, and whether it is there. */
const came = new Map<string, { book: SketchBook; own: Sketch; there: boolean }>();
let hears = false;
setSketchKeeper({
	keep: keepBooks,
	hidden: keptHidden,
	take(project, file, text, by) {
		const read = readSketch(text);
		if ("problem" in read) return 0;
		const book = bookOf(project, file, keptByHost);
		const own = book.join(read.sketch);
		if (!own) return 0;
		came.set(by, { book, own, there: true });
		if (!hears) {
			hears = true;
			onPlaceSteps(() => {
				for (const [id, one] of came) {
					const now = stepsMadeBy(id);
					if (!now || (now === "undo") === one.there) continue;
					one.there = !one.there;
					one.book.put(one.own, one.there);
				}
			});
		}
		return lineCount(own);
	},
});
