/**
 * A line whose tip comes after the hand (`core/sketches/steady.ts`): what is
 * drawn and kept is the tip's. The hand's own line is there beside it and is
 * never seen, for all that is asked of the hand: whether it keeps still, and
 * the clean shape that it meant, which it then sizes and turns. So a shape is
 * found just as it is with no stabiliser, however far behind the tip is.
 *
 * The tip goes on while the hand rests, and once it has let go it runs on to
 * where that was. Whoever has the line asks for a frame for as long as it is
 * on its way (`isGoing`).
 *
 * A dot, or a stroke of a few pixels, is the hand's own, and as strong as it
 * was pressed at the most: it would be over before the tip had gone anywhere.
 */

import type { SketchLine } from "../../../../core/sketches/sketch.js";
import { Steady, type SteadyPlace } from "../../../../core/sketches/steady.js";
import type { HandEvent } from "../shapes/hands.js";
import type { V3 } from "../shapes/strokes.js";
import type { LineRows } from "../viewport/pencil.js";
import { type CleanLine, DOT, SketchStroke, Start } from "./stroke.js";

/** What a session asks of a line in hand, whichever it is. */
export type LineInHand = Pick<
	SketchStroke,
	| "hear"
	| "feed"
	| "lines"
	| "moved"
	| "cleaned"
	| "touched"
	| "turnFlat"
	| "rested"
	| "resting"
	| "isClean"
	| "even"
	| "deaf"
	| "last"
	| "air"
>;

/** Where the hand and the tip are, on the page, and half of how wide the line is at each, in pixels. */
export interface Trail {
	hand: { x: number; y: number; half: number };
	/** `round`: as it lies on its paper, in the world, where it is on one. */
	tip: { x: number; y: number; half: number; round: readonly V3[] | null };
}

type Asked = ConstructorParameters<typeof SketchStroke>;

/** Which of `told` is how hard it is pressed. */
const PRESSED = 2;
/** What an event says that goes along with the tip, after its place on the page. */
const told = (e: HandEvent, pressure = e.pressure): number[] => [
	e.clientX,
	e.clientY,
	pressure,
	e.tiltX || 0,
	e.tiltY || 0,
	e.altitudeAngle ?? 0,
];

export class SteadiedStroke implements LineInHand {
	private tip: SketchStroke;
	private readonly hand: SketchStroke;
	private readonly steady: Steady;
	private readonly start: Start | null;
	/** A line of the tip's, with nothing in it: of the two the hand alone is asked whether it keeps still. */
	private readonly newTip: () => SketchStroke;
	/** The last the hand said, which the tip's places are else like. */
	private said: HandEvent | null = null;
	/** All it has said, for as long as it may be a dot; null once it is none. */
	private dot: HandEvent[] | null = [];
	/** Where the tip is still to go through: the hand has let go. */
	private ahead: SteadyPlace[] | null = null;
	/** Where the tip was last. */
	private at: readonly [x: number, y: number] = [0, 0];

	constructor(...[view, paper, pencil, pen, isPen, air]: Asked) {
		this.steady = new Steady(pen.steady);
		// Whether a line began at rest is the hand's to say: a tip on its string always does.
		const own = { ...pen, hold: false, firmStart: false };
		this.newTip = () => new SketchStroke(view, paper, pencil, own, isPen, air);
		this.start = isPen && pen.press && pen.firmStart ? new Start() : null;
		this.tip = this.newTip();
		this.hand = new SketchStroke(view, paper, pencil, pen, isPen, air);
	}

	// -- what is heard ---------------------------------------------------------------------------

	hear(e: HandEvent, lifted = false): void {
		const { hand, steady, dot } = this;
		if (lifted) return this.letGo(e);
		hand.hear(e);
		this.said = e;
		if (dot) {
			const [first = e] = dot;
			if (Math.hypot(e.clientX - first.clientX, e.clientY - first.clientY) > DOT) this.dot = null;
			else dot.push(e);
		}
		// It sizes and turns a shape: the tip stays where it is.
		if (hand.isClean) return;
		const firm = this.start?.hear(e) ?? null;
		if (firm !== null) {
			steady.begun(PRESSED, firm);
			this.tip.begun(firm);
		}
		const out: SteadyPlace[] = [];
		steady.hear({ at: told(e), t: e.timeStamp }, out);
		this.pass(out);
	}

	private letGo(e: HandEvent): void {
		const { said, steady, dot } = this;
		this.ahead = [];
		if (dot && dot.length > 0) {
			this.tip = this.newTip();
			for (const own of dot) this.tip.hear(own);
			this.tip.hear(e, true);
			this.at = [e.clientX, e.clientY];
			return;
		}
		// What it was pressed is what the pen said last: one that lifts says nothing more of that.
		const out: SteadyPlace[] = [];
		steady.hear({ at: told(e, said?.pressure), t: e.timeStamp }, out);
		this.pass(out);
		steady.lift(this.ahead);
		this.said = e;
	}

	private pass(places: readonly SteadyPlace[], lifted = false): void {
		const { said, tip } = this;
		if (!said) return;
		const { type, pointerId, pointerType, button, buttons } = said;
		const { shiftKey, ctrlKey, metaKey, altKey } = said;
		const like = { type, pointerId, pointerType, button, buttons, shiftKey, ctrlKey };
		for (const { at, t } of places) {
			const [clientX, clientY, pressure, tiltX, tiltY, altitude] = at;
			const place = { clientX, clientY, pressure, tiltX, tiltY, timeStamp: t };
			const altitudeAngle = said.altitudeAngle === undefined ? undefined : altitude;
			tip.hear({ ...like, metaKey, altKey, ...place, altitudeAngle }, lifted);
			this.at = [clientX, clientY];
		}
	}

	/** Until `now`: the tip after a hand that rests, or on to where that let go. */
	go(now: number): void {
		const { ahead, hand, steady } = this;
		if (!ahead) {
			if (hand.isClean) return;
			const out: SteadyPlace[] = [];
			steady.rest(now, out);
			return this.pass(out);
		}
		const due = ahead.findIndex(({ t }) => t > now);
		const isLast = due < 0;
		const places = ahead.splice(0, isLast ? ahead.length : due);
		if (places.length === 0) return;
		this.pass(isLast ? places.slice(0, -1) : places);
		if (isLast) this.pass(places.slice(-1), true);
	}
	/** The hand has let go. */
	get isLetGo(): boolean {
		return this.ahead !== null;
	}
	/** The tip is on its way: it is somewhere else in the next frame, though the hand says nothing. */
	get isGoing(): boolean {
		return this.ahead ? this.isLanding : !this.hand.isClean && !this.steady.isThere;
	}
	/** The hand has let go, and the tip is not there yet. */
	get isLanding(): boolean {
		return this.ahead !== null && this.ahead.length > 0;
	}

	/** Where both are, for as long as they are two; null for a shape that is sized. */
	trail(): Trail | null {
		const { hand, tip, said, at } = this;
		if (!said || hand.isClean || (this.ahead && !this.isLanding)) return null;
		hand.placed();
		const [of, own] = [hand.halfNow, tip.halfNow];
		if (of === null || own === null) return null;
		return {
			hand: { x: said.clientX, y: said.clientY, half: of },
			tip: { x: at[0], y: at[1], half: own, round: tip.roundNow(own) },
		};
	}

	// -- what it is, as a session asks it ---------------------------------------------------------

	feed(rows: LineRows): boolean {
		return (this.isClean ? this.hand : this.tip).feed(rows);
	}

	/** As the tip drew it; and of one made clean on the flat which that is on. */
	lines(): SketchLine[] {
		if (!this.ahead) {
			this.ahead = [];
			this.steady.lift(this.ahead);
		}
		this.go(Number.POSITIVE_INFINITY);
		if (!this.isClean) return this.tip.lines();
		// The hand is done, by which what it lies on is known.
		const own = this.hand.lines();
		const lines = this.tip.linesAs(this.hand);
		return lines.length > 0 ? lines : own;
	}
	moved(line: SketchLine): SketchLine {
		return (this.isClean ? this.hand : this.tip).moved(line);
	}
	cleaned(): CleanLine | null {
		return this.hand.cleaned();
	}
	touched(): void {
		this.hand.touched();
	}
	turnFlat(): void {
		if (this.isClean) return;
		this.tip.turnFlat();
		this.hand.takeFlat(this.tip.air?.chosen);
	}

	get resting(): boolean {
		return this.ahead === null && this.hand.resting;
	}
	rested(now: number): number {
		// That it is writing is known only once it lies somewhere.
		this.hand.placed();
		return this.hand.resting ? this.hand.rested(now) : 0;
	}
	get isClean(): boolean {
		return this.hand.isClean;
	}
	get even(): boolean {
		return this.hand.even;
	}
	set even(on: boolean) {
		this.hand.even = on;
	}
	get deaf(): boolean {
		return this.tip.deaf;
	}
	get last(): SketchStroke["last"] {
		return this.hand.last;
	}
	get air(): SketchStroke["air"] {
		return (this.isClean ? this.hand : this.tip).air;
	}
}
