/**
 * A stroke that is under way, and whether the hand is keeping still at the
 * end of it: then it is a clean shape (`clean.ts`), which the hand holds from
 * there on. What a stroke draws is `drawing.ts`'s, and `wet.ts`'s for water.
 */

import type { FlowShape } from "../../../../core/flow/recipe.js";
import { Rest } from "../../../../core/flow/tidy/rest.js";
import type { Clean } from "./clean.js";
import type { HandEvent } from "./hands.js";
import type { PenChoice } from "./strokes.js";

/** How far a hand that nothing clean was found for goes before it may rest again, in pixels. */
const MOVES = 6;

export abstract class Held {
	/** It is over, and is a shape once Terrain has answered. */
	ended = false;
	/** Samples a pen gave, and whether its pressure is not among what they say. */
	heard = 0;
	/** What it is once it has been held still: null until that, and where nothing clean is like it. */
	clean: Clean | null = null;
	/** Where on the page it is. */
	readonly last = { clientX: 0, clientY: 0 };
	private still: Rest | null = null;
	private tried: { x: number; y: number } | null = null;

	/** `rests`: it can be made clean, where the pen is set to do that. */
	protected constructor(
		protected readonly pen: () => PenChoice,
		protected readonly now: () => number,
		rests: boolean,
	) {
		const { hold, wait } = pen();
		if (hold && rests) this.still = new Rest(wait * 1000);
	}

	abstract get deaf(): boolean;
	/** One more place of the hand. `lifted`: where it let go, whose pressure is none. */
	abstract hear(e: HandEvent, lifted?: boolean): void;
	/** What the hand did since the last time into the shape. Answers whether it is another now. */
	abstract feed(): boolean;
	/** The shape it makes so far; null while it is too little to be one. `done`: at its best, now that it is over. */
	abstract path(done?: boolean): FlowShape | null;
	/** The hand let go. Answers whether it is all there: the host hears of it once it is. */
	abstract end(): boolean;
	/** Everything heard so far is in it. */
	protected abstract get settled(): boolean;
	/** The clean shape it is, held at where the page has it. */
	protected abstract cleaned(held: { x: number; y: number }): Clean | null;

	/** Whether the hand still draws it, and does not hold the clean shape of it. */
	protected goesOn(e: HandEvent, lifted: boolean): boolean {
		const { still, clean, tried } = this;
		const { clientX: x, clientY: y, timeStamp } = e;
		this.last.clientX = x;
		this.last.clientY = y;
		if (!still || lifted) return !clean;
		if (!tried) still.move(x, y, timeStamp);
		// A stop at a corner: the hand's own line goes on.
		else if (!clean?.moved && still.goesOn(x, y, timeStamp)) this.clean = this.tried = null;
		else if (clean) clean.follow(x, y);
		else if (Math.hypot(x - tried.x, y - tried.y) > MOVES) {
			this.tried = null;
			this.still = new Rest(this.pen().wait * 1000);
		}
		return !this.clean;
	}

	/** It may yet be kept still long enough: asked again in a while, though the hand says nothing. */
	get resting(): boolean {
		return this.still !== null && !this.tried && !this.ended;
	}

	/** How much of the ring that shows it is full, 0 to 1. Once it is, and there is a clean shape for it, there is `clean`. */
	rested(): number {
		const { still } = this;
		if (!still || !this.resting) return 0;
		const now = this.now();
		if (still.at(now) < 1) return still.ring(now);
		if (!this.settled) return 1;
		this.tried = { x: this.last.clientX, y: this.last.clientY };
		this.clean = this.cleaned(this.tried);
		return 0;
	}
}
