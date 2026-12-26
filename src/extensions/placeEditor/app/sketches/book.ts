/**
 * The sketch of one place while the page is open: what is in it now, the
 * steps back and forth, and its keeping (`server/sketches.ts`). It is there
 * whether or not it is being drawn in, for the view to show.
 *
 * It is written a moment after each step, one writing at a time. What another
 * window wrote is never written over, nor is a file that cannot be read here:
 * then nothing more is kept, and `problem` says so.
 */

import {
	EMPTY_SKETCH,
	lineCount,
	type Sketch,
	type SketchLine,
	type SketchPage,
} from "../../../../core/sketches/sketch.js";
import { readSketch, sketchMark, writeSketch } from "../../../../core/sketches/sketchFile.js";
import { LineRows, type PencilPage } from "../viewport/pencil.js";

/** Where a book is read from and written to. */
export interface BookKeeping {
	read(): Promise<string | null>;
	/** Answers the mark of what it wrote; `was`, the mark of what is there. */
	write(text: string | null, was: string): Promise<string>;
}

/** The most steps kept to go back. */
const STEPS = 300;
/** How long after a step it is written, in milliseconds. */
const SOON = 400;
/** And how long after one that could not be. */
const AGAIN = 5000;

/** The pages a sketch is of and which of them was drawn on: what a step goes back to. */
export interface BookStep {
	sketch: Sketch;
	page: number;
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

	constructor(private readonly keeping: BookKeeping) {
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
				const { sketch: kept } = read;
				this.kept = kept;
				// Something was drawn before it came: that lies over what was kept, and so did each step to it.
				const under = (sketch: Sketch): Sketch =>
					sketch.pages.length > 0 ? { pages: [...kept.pages, ...sketch.pages] } : kept;
				const step = (one: BookStep): BookStep => ({ ...one, sketch: under(one.sketch) });
				const { sketch, last } = this;
				this.last = step(last);
				this.sketch = sketch === last.sketch ? this.last.sketch : under(sketch);
				this.undos = this.undos.map(step);
				this.redos = this.redos.map(step);
			}
		} catch {
			this.problem = "The sketches here could not be read. What you draw is not kept.";
		}
		this.ready = true;
		this.soon();
		this.tell();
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

	// -- steps -----------------------------------------------------------------------------

	get canUndo(): boolean {
		return this.undos.length > 0 || this.sketch !== this.last.sketch;
	}
	get canRedo(): boolean {
		return this.redos.length > 0;
	}

	/** What has changed since the last step is a step, to go back over. */
	commit(): void {
		if (this.sketch === this.last.sketch) return;
		this.undos.push(this.last);
		if (this.undos.length > STEPS) this.undos.shift();
		this.redos = [];
		this.last = { sketch: this.sketch, page: this.page };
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
		to.push({ sketch: was, page: this.page });
		this.sketch = next.sketch;
		this.page = next.sketch.pages.some(({ id }) => id === next.page) ? next.page : 0;
		this.last = { sketch: this.sketch, page: this.page };
		this.soon();
		return was;
	}

	// -- keeping ---------------------------------------------------------------------------

	private soon(after = SOON): void {
		clearTimeout(this.timer);
		if (this.sketch === this.kept || this.problem || !this.ready) return;
		this.timer = setTimeout(() => void this.keep(), after);
	}

	/** Written now, where it has changed since it was. */
	async keep(): Promise<void> {
		clearTimeout(this.timer);
		while (this.writing) await this.writing;
		const { last, kept, mark } = this;
		if (!this.ready || this.problem || last.sketch === kept) return;
		const some = lineCount(last.sketch) > 0 || last.sketch.pages.some(({ paper }) => paper);
		this.writing = this.keeping
			.write(some ? writeSketch(last.sketch) : null, mark)
			.then(
				(now) => {
					this.mark = now;
					this.kept = last.sketch;
				},
				(err: { message?: string; code?: string }) => {
					if (err.code === "sketches-stay") {
						this.problem = `${err.message} What you draw now is not kept.`;
						this.tell();
					} else this.soon(AGAIN);
				},
			)
			.finally(() => {
				this.writing = null;
			});
		await this.writing;
	}

	/** Its place is out again: what could not be written meanwhile is. */
	resume(): void {
		this.soon();
	}

	// -- as it is drawn ----------------------------------------------------------------------

	private readonly rows = new Map<number, LineRows>();
	private readonly shown = new WeakMap<SketchPage["layers"], readonly SketchLine[]>();

	/** The pages the view shows, each with its lines' rows; `on`: what is drawn on, a paper whose edge is lit or the air of the place. */
	pages(on: "paper" | "air" | null = null): PencilPage[] {
		const { sketch, rows } = this;
		for (const id of rows.keys()) if (!sketch.pages.some((page) => page.id === id)) rows.delete(id);
		if (this.hidden) return [];
		return sketch.pages.flatMap((page) => {
			if (page.hidden) return [];
			let own = rows.get(page.id);
			if (!own) {
				own = new LineRows();
				rows.set(page.id, own);
			}
			let lines = this.shown.get(page.layers);
			if (!lines) {
				lines = page.layers.flatMap((layer) => (layer.hidden ? [] : layer.lines));
				this.shown.set(page.layers, lines);
			}
			own.set(lines);
			const { paper } = page;
			const picked = on === "paper" && page.id === this.page;
			return [{ paper: paper && { ...paper, picked }, air: on === "air", rows: own }];
		});
	}
}

const books = new Map<string, SketchBook>();
/** The one of the place `file` in the project `root`: the same for as long as the page is open. */
export function bookOf(
	root: string,
	file: string,
	keeping: (root: string, file: string) => BookKeeping,
): SketchBook {
	const key = `${root}|${file}`;
	let book = books.get(key);
	if (!book) {
		book = new SketchBook(keeping(root, file));
		books.set(key, book);
	}
	return book;
}
/** All of them written now: the page may be going. */
export function keepBooks(): void {
	for (const book of books.values()) void book.keep();
}
