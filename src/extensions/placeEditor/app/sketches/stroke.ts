/**
 * A line of a sketch under the hand: where each of its places lies, on a
 * paper, on what is seen there (`viewport/deepShot.ts`), or in the place's own
 * space on the flat it is meant for (`core/sketches/planes.ts`), and once the hand keeps
 * still at its end, the clean shape it was meant to be (`core/flow/tidy`),
 * which the hand then sizes and turns.
 *
 * It is worked out from all of its places at each frame it has grown, so what
 * is drawn meanwhile is what is kept.
 */

import { type Meant, tidyShape } from "../../../../core/flow/tidy/find.js";
import type { Spot } from "../../../../core/flow/tidy/plane.js";
import { Rest } from "../../../../core/flow/tidy/rest.js";
import {
	type CleanShape,
	cleanName,
	followed,
	isClosed,
	isMostOfRing,
	isRoundPart,
	leaned,
	perfected,
	traceClean,
} from "../../../../core/flow/tidy/shapes.js";
import {
	eased,
	grained,
	type HandPoint,
	halfOf,
	jointsOf,
	POINT,
	steadied,
	thinned,
} from "../../../../core/sketches/line.js";
import { type HandFlat, meantAs } from "../../../../core/sketches/meant.js";
import {
	type AirLine,
	type PagePoint,
	type Plane,
	type Planes,
	relaid,
} from "../../../../core/sketches/planes.js";
import {
	type DrawnFrom,
	keptLine,
	type LineKind,
	onPaper,
	outOf,
	type Paper,
	SKETCH_MOST,
	type SketchLine,
} from "../../../../core/sketches/sketch.js";
import { offOf, shareOf } from "../../../../core/sketches/stood.js";
import { isStepped, stepAt } from "../shapes/feel.js";
import type { HandEvent } from "../shapes/hands.js";
import {
	add,
	between,
	cross,
	dot,
	lean,
	length,
	onPlane,
	type PenChoice,
	pressureShaped,
	sub,
	unit,
	type V3,
} from "../shapes/strokes.js";
import type { DeepShot } from "../viewport/deepShot.js";
import type { LineRows } from "../viewport/pencil.js";
import { hasApplePencil, pencilLaid, pencilPress } from "./applePencil.js";

/** What a line is drawn with. */
export interface Pencil {
	kind: LineKind;
	colour: string;
	/** Pixels of the page it is across, where it begins. */
	size: number;
	strong: number;
}

/** What it asks of the view. Places are in CSS pixels of the page. */
export interface StrokeView {
	eye: V3;
	/** From what is looked at back to the camera, 1 long. */
	back: V3;
	/** The way into the view, 1 long along the way the camera looks. */
	ray(x: number, y: number): V3;
	/** Studs a pixel is across, one stud into the view. */
	pixel: number;
	/** What is seen, for a line on a surface: null until it is read back. */
	deep(): DeepShot | null;
	/** What the gap is in that one sees through there, as if it went on over that, and how far into the view; null for none. */
	before?(x: number, y: number): { p: V3; n: V3; far: number } | null;
	/** Where a place is on the page. */
	page(p: V3): Spot;
	/** A point of the page as one of the view's corner. */
	corner(x: number, y: number): readonly [number, number];
	/** The camera, for the line to keep. */
	from?: DrawnFrom;
}

interface Placed extends HandPoint, PagePoint {
	/** The way out of what it lies on. */
	n: V3 | null;
	/** What the pen said of how hard it is pressed, and what the hand's pace says. */
	said: number;
	pace: number;
	/** On another thing than the one before. */
	leaps: boolean;
}

/** How far off a surface a line lies, studs. */
const CLEAR = 0.02;
/** How much nearer or further the next place may be and be of the same thing, studs or a share of how far off it is, where neither face leads to the other. */
const LEAP = { studs: 0.8, share: 0.02, led: 0.15 };
/** A hand on a surface goes on over a gap in it, or past its edge, by so many pixels. */
const GAP = 4;
/** Places closer together than this, in pixels, are one. */
const SAME = 0.35;
/** A hand that has gone no further than this from where it came down, in pixels, has made a dot. */
export const DOT = 7;
/** A pen that has gone no further than this from where it came down, in pixels, for so long, in milliseconds, was at rest there. */
const RESTS = { far: 2, long: 24 };
/** How far the hand's line is evened out over, in pixels, and how far its ends are drawn out thin where no pen is heard, and how thin: not a highlighter's or a wash's. */
const STEADY = 7;
const EASED: Partial<Record<LineKind, readonly [reach: number, least: number]>> = {
	pencil: [20, 0.35],
	ink: [44, 0.03],
};
/** Points left out are no further than this from the line, in pixels. */
const OFF = 0.18;
/** A hand as quick as this, in pixels a millisecond, is on its way past what is there. */
const PASSES = 0.3;
/** How far the pen goes from where it rested before the shape follows it, in pixels. */
const HOLDS = 6;
/** What are one flat: how alike they face, and how near to it they are, studs or a share of the line's size. */
const FLAT = { faces: 0.985, off: 0.05, share: 0.02 };
/** A clean line's end is put on what the hand's own was on from no further than this, in pixels. */
const JOINS = 20;
/** Places round a ring that lies on a paper. */
const ROUND = 32;
/** What is written is smaller than this, in pixels: a note's line as large may be a clean shape. */
const LETTER = 130;
/** And is sure to be one: letters joined in a word come to 0.07 at the best, and a circle meant as one to 0.01. */
const SURE = 0.03;
/** Points of a clean shape are so many pixels apart. */
const APART = 14;

/** The flat a clean shape is worked out on. */
interface Flat {
	to(p: V3): Spot;
	at(p: Spot): V3;
	/** A place on it in the world: `at` is one of a paper's own. */
	world(p: Spot): V3;
	/** Where the hand is on it, at a point of the page. */
	under(x: number, y: number): Spot | null;
}

/** One a closed line is tried on. */
interface ShapeFlat extends HandFlat {
	flat: Flat;
	plane?: Plane;
}

/** A line in the place's own space: what finds the flat it lies on, and how many pixels round the hand it touches a thing. */
export interface AirStroke {
	planes: Planes;
	reach: number;
	/** When it began, and whether it is put down as a note. */
	at: number;
	note: boolean;
}

/** Whether `line` lies on that flat. */
const isOnFlat = ({ points: p }: SketchLine, { o, n }: Pick<Plane, "o" | "n">): boolean =>
	[0, p.length - POINT].every((i) => Math.abs(dot(sub([p[i], p[i + 1], p[i + 2]], o), n)) < 0.01);

/** A line once it was kept still: the shape it is, and what else it may be. */
export interface CleanLine {
	readonly shape: CleanShape;
	readonly also: readonly Meant[];
	/** `shape` as a line like the hand's own. */
	line(shape: CleanShape): SketchLine;
}

/** Whether a pen rested as it came down, and how hard it was pressed when it left that spot. */
export class Start {
	private from: { x: number; y: number; t: number; first: number; press: number } | null = null;
	private left = false;

	/** One more place of the hand: how hard the line is to begin, once, as it leaves; null for all else. */
	hear({ clientX: x, clientY: y, timeStamp: t, pressure }: HandEvent): number | null {
		const { from } = this;
		if (this.left) return null;
		if (!from) {
			this.from = { x, y, t, first: pressure, press: pressure };
			return null;
		}
		if (Math.hypot(x - from.x, y - from.y) <= RESTS.far) {
			from.press = pressure;
			return null;
		}
		this.left = true;
		// Less than it was: one that only ever says a half is told by its saying nothing else.
		return t - from.t >= RESTS.long && from.press > from.first ? from.press - 1e-4 : null;
	}
}

export class SketchStroke {
	private readonly raw: Placed[] = [];
	/** Heard, and not placed yet: what is seen is still being read back. */
	private waiting: HandEvent[] = [];
	private pace = 0.5;
	private low = 2;
	private high = -1;
	private heard = 0;
	/** Studs a pixel is across where it began. */
	private px = 0;
	/** How far into the view it last was. */
	private far = 0;
	private still: Rest | null = null;
	private tried: { x: number; y: number } | null = null;
	private flat: Flat | null = null;
	private clean: {
		base: CleanShape;
		shape: CleanShape;
		also: readonly Meant[];
		from: Spot;
		moved: boolean;
	} | null = null;
	/** Shift, or another finger beside it: the clean shape is made even. */
	even = false;
	/** How quickly the hand goes, pixels a millisecond, and when it was last heard. */
	private quick = 0;
	private heardAt = 0;
	/** Where on the page the hand last was. */
	readonly last = { x: 0, y: 0 };
	private grown = false;
	/** Where it came down, and how hard it has been pressed since, for as long as it may be a dot; null once it is none. */
	private tap: { x: number; y: number; least: number; most: number } | null = null;

	constructor(
		private readonly view: StrokeView,
		private readonly paper: Paper | null,
		private readonly pencil: Pencil,
		private readonly pen: PenChoice,
		private readonly isPen: boolean,
		air: AirStroke | null = null,
	) {
		this.planes = air?.planes ?? null;
		this.air = air && air.planes.begin(air.reach, air.at, air.note);
		this.apple = isPen && pencil.kind === "pencil" && hasApplePencil();
		if (pen.hold) this.still = new Rest(pen.wait * 1000);
		if (isPen && pen.press && pen.firmStart) this.start = new Start();
	}
	/** Drawn along a tool: as wide where it begins and ends as anywhere. */
	crisp = false;
	private readonly start: Start | null = null;
	/** All there is of it so far, which is where the pen rested, is pressed `least` at the least. */
	begun(least: number): void {
		for (const q of this.raw) q.said = Math.max(q.said, least);
		this.waiting = this.waiting.map((e) => ({ ...e, pressure: Math.max(e.pressure, least) }));
	}

	/** A pencil line by an Apple Pencil, which says pressure and lean by a measure of its own. */
	private readonly apple: boolean;
	private leant(e: HandEvent): number {
		return this.apple ? pencilLaid(e, this.pen) : lean(e, this.pen);
	}

	// -- in the air: see `core/sketches/planes.ts` -----------------------------------------------

	private readonly planes: Planes | null;
	readonly air: AirLine | null;
	/** Its places as they lie, those that lie anywhere. */
	private laid: Placed[] = [];
	private lies: SketchLine["lies"];
	/** It is writing, to be read whatever is before it. */
	private notes = false;

	/** All of it put on the flat it is likeliest meant for. */
	private lay(): void {
		const { planes, air, raw } = this;
		if (!planes || !air || raw.length === 0) return;
		air.raw = raw;
		this.lie(planes.lay(air));
	}
	/** Its places are `at` those of the world, each of the hand's in turn; null for one that is nowhere. */
	private lie(at: readonly (readonly number[] | null)[]): void {
		const { raw, view } = this;
		this.laid = [];
		raw.forEach((q, i) => {
			const p = at[i];
			if (!p) return;
			q.p = p;
			this.laid.push(q);
		});
		const [first] = this.laid;
		if (first) this.px = -dot(sub(first.p, view.eye), view.back) * view.pixel;
	}

	/** The next flat there is through where it began, for this line and those after it. */
	turnFlat(): void {
		const { planes, air } = this;
		if (!planes || !air || this.clean) return;
		const [first] = this.laid;
		air.chosen = planes.next(first ? add(first.p, [0, 0, 0]) : null);
		this.grown = true;
		this.lay();
	}

	/** A line there was, put where this one shows that it is: itself, for most. */
	moved(line: SketchLine): SketchLine {
		const laid = this.air?.laid;
		const own = this.lies?.group;
		const takes = laid?.takes?.includes(line);
		const moves = laid && (takes || (laid.stands && own && line.lies?.group === own));
		if (!moves) return line;
		const { planes, notes } = this;
		const whole = notes && takes;
		const lies = line.lies ?? { out: laid.plane.n, eye: add(this.view.eye, [0, 0, 0]), group: 0 };
		if (takes && laid.writes && isOnFlat(line, laid.plane) && (line.note || !whole)) return line;
		const group = takes && own ? own : lies.group;
		const now = keptLine({
			...relaid({ ...line, lies: { ...lies, group } }, laid.plane),
			...(whole ? { note: true } : {}),
		});
		planes?.replaced(line, now);
		return now;
	}

	// -- the hand ------------------------------------------------------------------------------

	// -- for one that comes after its hand: see `steadied.ts` --------------------------------------

	/** All it has heard is put where it lies, though nothing asks to see it. */
	placed(): void {
		this.place();
	}
	/** It is to lie on that flat, though it did not find it. */
	takeFlat(plane: Plane | null | undefined): void {
		if (!this.air) return;
		this.air.chosen = plane;
		this.grown = true;
		this.lay();
	}
	/** Its lines as they lie where `by`'s do, which is the same hand's, and done. */
	linesAs(by: SketchStroke): SketchLine[] {
		const { planes, air } = this;
		if (!planes || !air || !by.air?.laid) return this.lines();
		if (!this.place() || this.raw.length === 0) return [];
		this.lie(planes.put(air, by.air.laid.plane));
		this.lies = by.lies;
		this.notes = by.notes;
		return this.runs().map((q) => this.lineOf(planes.leant(air, q)));
	}
	/** Half of how wide its line is where it has come to, in pixels of the page; null before it is anywhere. */
	get halfNow(): number | null {
		const q = this.raw[this.raw.length - 1];
		if (!q) return null;
		const { kind, size } = this.pencil;
		return halfOf(kind, size, this.pressOf(q), q.lean);
	}

	/** Round there, so many pixels from it, as that lies on its paper; null for a line that is on none. */
	roundNow(half: number): V3[] | null {
		const { paper, px } = this;
		const at = this.raw[this.raw.length - 1]?.p;
		if (!paper || !at) return null;
		return Array.from({ length: ROUND + 1 }, (_, i) => {
			const a = (i / ROUND) * Math.PI * 2;
			return onPaper(paper, at[0] + half * px * Math.cos(a), at[1] + half * px * Math.sin(a));
		});
	}

	/** One more place of the hand. `lifted`: where it let go, whose pressure is none. */
	hear(e: HandEvent, lifted = false): void {
		const { still, clean, tried, last } = this;
		const { clientX: x, clientY: y, timeStamp } = e;
		if (this.air) {
			const quick = Math.hypot(x - last.x, y - last.y) / Math.max(1, timeStamp - this.heardAt);
			this.quick += (quick - this.quick) * 0.35;
			// Where it is let go it ends, however quick it was.
			this.air.passing = !lifted && this.quick > PASSES;
			this.heardAt = timeStamp;
		}
		last.x = x;
		last.y = y;
		const firm = lifted ? null : (this.start?.hear(e) ?? null);
		if (firm !== null) this.begun(firm);
		this.tapped(e, lifted);
		if (still && !lifted) {
			if (!tried) still.move(x, y, timeStamp);
			// A stop at a corner: the hand's own line goes on.
			else if (!clean?.moved && still.goesOn(x, y, timeStamp)) this.clean = this.tried = null;
			else if (!clean && Math.hypot(x - tried.x, y - tried.y) > HOLDS) {
				this.tried = null;
				this.still = new Rest(this.pen.wait * 1000);
			}
		}
		this.grown = true;
		if (this.clean) this.follow(x, y);
		else if (this.raw.length + this.waiting.length < SKETCH_MOST.points)
			this.waiting.push(lifted ? { ...plain(e), pressure: Number.NaN } : plain(e));
	}

	/**
	 * A dot is as firm as it was pressed at the most, all of it. Its first
	 * place, which is as light as the pen's first touch, may be the only one it
	 * has: those that are the same place are left out.
	 */
	private tapped(e: HandEvent, lifted: boolean): void {
		const { clientX: x, clientY: y, pressure } = e;
		if (this.raw.length + this.waiting.length === 0)
			this.tap = { x, y, least: pressure, most: pressure };
		const { tap } = this;
		if (!tap) return;
		if (Math.hypot(x - tap.x, y - tap.y) > DOT) this.tap = null;
		else if (!lifted) {
			tap.least = Math.min(tap.least, pressure);
			tap.most = Math.max(tap.most, pressure);
		} else if (this.isPen) {
			const { least, most } = tap;
			// One that only ever says a half, or all, tells of no pressure: this one does.
			const firm = least < most ? most - 1e-4 : most;
			for (const q of this.raw) q.said = firm;
			this.waiting = this.waiting.map((one) => ({ ...one, pressure: firm }));
		}
	}

	/** Every place heard put where it lies. False once it is known that there is nothing where it began. */
	private place(): boolean {
		const { waiting, view, paper } = this;
		if (waiting.length === 0) return true;
		const deep = paper ? null : view.deep();
		if (!paper && !deep) return true;
		const { air } = this;
		this.waiting = [];
		for (const e of waiting) {
			const { clientX: x, clientY: y } = e;
			const was = this.raw[this.raw.length - 1];
			if (was && Math.hypot(x - was.x, y - was.y) < SAME) continue;
			if (air) {
				const press = { press: 0, lean: this.leant(e), ...this.pressed(e, was) };
				this.raw.push({ x, y, p: [0, 0, 0], n: null, leaps: false, ...press });
				continue;
			}
			const at = paper ? this.onSheet(paper, x, y) : this.onSeen(deep as DeepShot, x, y, was);
			if (!at) {
				if (was) continue;
				return false;
			}
			const { eye, back, pixel } = view;
			const world = paper ? onPaper(paper, at.p[0], at.p[1]) : at.p;
			this.far = -dot(sub(world, eye), back);
			this.px ||= this.far * pixel;
			this.raw.push({ x, y, ...at, press: 0, lean: this.leant(e), ...this.pressed(e, was) });
		}
		this.lay();
		return true;
	}

	/** How hard it is pressed: what the pen says, and for a hand that no pen speaks for, slow is firm and quick is light. */
	private pressed(e: HandEvent, was: Placed | undefined): Pick<Placed, "said" | "pace"> {
		if (was) {
			const quick =
				Math.hypot(e.clientX - was.x, e.clientY - was.y) / Math.max(1, e.timeStamp - this.at);
			this.pace += (0.72 - 0.44 * between(quick / 3, 0, 1) - this.pace) * 0.22;
		}
		this.at = e.timeStamp;
		// Let go: a pen that lifts says nothing.
		if (Number.isNaN(e.pressure)) return { said: (was?.said ?? 0) * 0.8, pace: this.pace };
		if (this.isPen) {
			this.heard++;
			this.low = Math.min(this.low, e.pressure);
			this.high = Math.max(this.high, e.pressure);
		}
		return { said: e.pressure, pace: this.pace };
	}
	private at = 0;

	private onSheet(paper: Paper, x: number, y: number): Pick<Placed, "p" | "n" | "leaps"> | null {
		const { eye } = this.view;
		const p = onPlane(eye, this.view.ray(x, y), paper.at, outOf(paper));
		if (!p) return null;
		const d = sub(p, paper.at);
		return { p: [dot(d, paper.right), dot(d, paper.up), 0], n: null, leaps: false };
	}

	/** What the gap is in that it was begun in, and whether the hand has come over that. */
	private gap: { far: number } | null = null;
	private over = false;
	/** Through a gap in what it is on it does not go: on over that, as far off. */
	private overGap(x: number, y: number, deeper: boolean): Pick<Placed, "p" | "n" | "leaps"> | null {
		const front = deeper ? this.view.before?.(x, y) : null;
		if (
			!front ||
			Math.abs(front.far - this.far) > Math.max(LEAP.studs, offOf(this.far) * LEAP.share) * 2
		)
			return null;
		return { p: add(front.p, front.n, CLEAR), n: front.n, leaps: false };
	}
	/** Begun in a gap and come over what that is in, all of it so far is on that. */
	private comesOver(far: number): void {
		const { gap, raw, view } = this;
		if (!gap || this.over) return;
		const behind = -dot(sub(raw[0].p, view.eye), view.back);
		if (far < shareOf(gap.far, 0.8) || far > gap.far + (behind - gap.far) * 0.25) return;
		this.over = true;
		for (const q of raw) {
			const front = view.before?.(q.x, q.y);
			q.p = add(view.eye, view.ray(q.x, q.y), front?.far ?? gap.far);
			q.n = front?.n ?? null;
			q.leaps = false;
		}
		this.far = gap.far;
		this.px = gap.far * view.pixel;
	}

	/** On what is seen there; and off its edge, on in the air as far off as it was. */
	private onSeen(
		deep: DeepShot,
		x: number,
		y: number,
		was: Placed | undefined,
	): Pick<Placed, "p" | "n" | "leaps"> | null {
		let there = this.seenAt(deep, x, y, was);
		if (!was) {
			this.gap = this.view.before?.(x, y) ?? null;
			return there;
		}
		const deeper = !there || -dot(sub(there.p, this.view.eye), this.view.back) > this.far;
		// Also where the side of a bar seen edge on would lead to what is behind it.
		if (there && deeper && !there.leaps) {
			const { corner } = this.view;
			const far = (u: number, v: number) => deep.far(u, v);
			const from = corner(was.x, was.y);
			// It was over a gap already, or comes to one.
			const isOver = far(...from) > this.far + stepAt(this.far);
			if (!isOver && !isStepped(far, from, corner(x, y))) return there;
			return this.overGap(x, y, true) ?? there;
		}
		if (!(there === null || there.leaps)) return there;
		if (this.gap && there && !this.over) {
			this.comesOver(-dot(sub(there.p, this.view.eye), this.view.back));
			if (this.over) there = this.seenAt(deep, x, y, this.raw[this.raw.length - 1]);
			if (there && !there.leaps) return there;
		}
		const on = this.overGap(x, y, deeper);
		if (on) return on;
		// Seen through a gap no wider than this: it goes on over that, as far off as beside it.
		const { eye, ray, back } = this.view;
		let best: ReturnType<SketchStroke["seenAt"]> = null;
		for (let i = 0; i < 8; i++) {
			const a = (i / 8) * Math.PI * 2;
			const by = this.seenAt(deep, x + Math.cos(a) * GAP, y + Math.sin(a) * GAP, was);
			if (!by?.n || by.leaps) continue;
			const far = -dot(sub(by.p, eye), back);
			const p = add(eye, ray(x, y), far);
			if (!best || length(sub(p, was.p)) < length(sub(best.p, was.p))) best = { ...by, p };
		}
		return best ?? there;
	}
	private seenAt(
		deep: DeepShot,
		x: number,
		y: number,
		was: Placed | undefined,
	): Pick<Placed, "p" | "n" | "leaps"> | null {
		const { eye, ray, corner } = this.view;
		const spot = deep.spot(...corner(x, y));
		if (!spot) return was ? { p: add(eye, ray(x, y), this.far), n: null, leaps: false } : null;
		const p = add(spot.p, spot.n, CLEAR);
		let leaps = false;
		if (was) {
			const d = sub(p, was.p);
			const least = Math.max(LEAP.studs, offOf(this.far) * LEAP.share);
			// One face leads to the other where the hand has gone no further from either than it could.
			const went = Math.hypot(x - was.x, y - was.y) * this.far * this.view.pixel;
			const near = LEAP.led + went * 1.5;
			const led = [spot.n, was.n].some((n) => n && Math.abs(dot(d, n)) < near);
			const deeper = Math.abs(-dot(sub(p, eye), this.view.back) - this.far);
			leaps = !led && deeper > least;
		}
		return { p, n: spot.n, leaps };
	}

	// -- what it makes -------------------------------------------------------------------------

	/** No pressure to go by though a pen draws and is asked for it. */
	private get quiet(): boolean {
		return this.low >= this.high && (this.high === 0 || this.high === 0.5 || this.high === 1);
	}
	get deaf(): boolean {
		return this.isPen && this.pen.press && this.quiet && this.heard > 12;
	}

	/** Its pressure is told, and used. */
	private get tells(): boolean {
		return this.isPen && this.pen.press && !this.quiet;
	}
	/** How hard it is pressed there, for its line. */
	private pressOf({ said, pace }: Placed, tells = this.tells): number {
		const { pen, isPen, pencil } = this;
		const press = tells
			? pressureShaped(this.apple ? pencilPress(said) : said, pen)
			: isPen && !pen.press
				? 0.6
				: pace;
		return pencil.kind === "pencil" ? grained(press, pen.grain) : press;
	}

	/** The hand's points, steadied: a run for each thing it is on. */
	private runs(): Float64Array[] {
		const { pen, isPen } = this;
		const ends = (this.crisp ? undefined : EASED[this.pencil.kind]);
		const raw = this.air ? this.laid : this.raw;
		const heard = this.tells;
		for (const q of raw) q.press = this.pressOf(q, heard);
		const runs: Placed[][] = [];
		for (const q of raw) {
			const run = runs[runs.length - 1];
			if (run && !q.leaps) run.push(q);
			else runs.push([q]);
		}
		return runs
			.filter((run) => run.length > 1 || runs.length === 1)
			.map((run) => steadied(run, STEADY))
			.map((q) =>
				heard || !ends || (isPen && !pen.press) ? q : eased(q, ends[0] * this.px, ends[1]),
			);
	}

	private lineOf(points: Float64Array): SketchLine {
		const { kind, colour, strong, size } = this.pencil;
		const wide = Math.max(1e-4, size * this.px);
		const { lies, notes } = this;
		return keptLine({
			kind,
			colour,
			strong,
			wide,
			points: thinned(points, OFF * this.px),
			...(lies ? { lies } : {}),
			...(notes ? { note: true } : {}),
			...(this.view.from ? { view: this.view.from } : {}),
		});
	}

	/** Into `rows`, as it is now. Answers false where there is nothing it could be drawn on. */
	feed(rows: LineRows): boolean {
		if (!this.grown) return true;
		this.grown = false;
		if (!this.place()) return false;
		const { kind, colour, strong, size } = this.pencil;
		const wide = size * this.px;
		const runs = this.clean ? [this.traced(this.now as CleanShape)] : this.runs();
		rows.only(
			runs.map((q) => jointsOf(q, wide, kind)),
			{ kind, colour, strong, note: this.isNote },
		);
		return true;
	}

	/** It is writing; or goes on from a line, and is what that is. */
	private get isNote(): boolean {
		const { writes = false, from } = this.air?.laid ?? {};
		return from?.lies ? !!from.note : writes;
	}

	/** The hand's own line, each part of it that lies on another thing by itself; none where there is nothing to draw on. */
	lines(): SketchLine[] {
		if (!this.place() || this.raw.length === 0) return [];
		const runs = this.runs();
		const { planes, air } = this;
		if (!planes || !air || runs.length === 0) return runs.map((q) => this.lineOf(q));
		this.lies = planes.done(air, this.heardAt) ?? undefined;
		this.notes = this.isNote && (!!air.laid?.from || planes.wrote);
		return runs.map((q) => this.lineOf(planes.leant(air, q)));
	}

	// -- kept still ------------------------------------------------------------------------------

	/** It may yet be kept still long enough: asked again in a while, though the hand says nothing. */
	get resting(): boolean {
		// A letter that the hand rests at the end of stays one: a shape is larger than that.
		if (this.air?.laid?.writes && this.wide() < LETTER) return false;
		return this.still !== null && !this.tried;
	}
	/** How large it is on the page, the longer way. */
	private wide(): number {
		let [left, right, top, foot] = [Infinity, -Infinity, Infinity, -Infinity];
		for (const { x, y } of this.raw) {
			left = Math.min(left, x);
			right = Math.max(right, x);
			top = Math.min(top, y);
			foot = Math.max(foot, y);
		}
		return Math.max(right - left, foot - top);
	}
	/** It is to be worked out again, though the hand has not moved. */
	touched(): void {
		this.grown = true;
	}
	get isClean(): boolean {
		return this.clean !== null;
	}

	/** How much of the ring that shows it is full, 0 to 1. Once it is, and there is a clean shape for it, it is that. */
	rested(now: number): number {
		const { still } = this;
		if (!still || !this.resting) return 0;
		if (still.at(now) < 1) return still.ring(now);
		this.place();
		if (this.waiting.length > 0) return 1;
		this.tried = { ...this.last };
		this.tidy();
		return 0;
	}

	private tidy(): void {
		const { air } = this;
		const hand = this.raw.map(({ x, y }): Spot => [x, y]);
		if (hand.length < 3 || this.raw.some((q) => q.leaps)) return;
		const own = this.flatNow();
		// As it is on the page is as the hand meant it: whether it is closed is asked of that.
		const seen = tidyShape(
			hand.map(([x, y]): Spot => [x, -y]),
			{ px: 1 },
		);
		if (this.air?.laid?.writes && (seen.best?.score ?? 1) > SURE) return;
		const closed = !!seen.best && isClosed(seen.best.shape);
		// One that joins two things is on the flat that has both.
		const shape = seen.best?.shape;
		const bends = !closed && !!air && !!shape && isRoundPart(shape);
		if (air && bends) {
			air.passing = false;
			this.lay();
		}
		const { end, joins } = air?.laid ?? {};
		const isRound = bends && !end && !joins;
		if (closed || isRound) {
			const flats: (ShapeFlat | null)[] =
				air && this.planes
					? this.planes
							.flatsFor(air, !closed && !!shape && isMostOfRing(shape))
							.map(({ plane, said }) => this.shapeFlat(this.flatOf(plane), said, plane))
					: [own && this.shapeFlat(own)];
			const found = meantAs(
				hand,
				flats.flatMap((one) => one ?? []),
				closed,
			);
			if (!found && closed) return;
			if (found) {
				const { flat, plane } = found.flat;
				this.flat = flat;
				if (air && this.planes && plane) this.lie(this.planes.put(air, plane));
				return this.become(found.best, found.also);
			}
		}
		if (air) {
			// It has come to rest: on what is there, if it is on something.
			air.passing = false;
			this.lay();
		}
		const raw = air ? this.laid : this.raw;
		this.flat = own && this.flatNow();
		const { flat } = this;
		if (!flat || raw.length === 0) return;
		const { best, also } = tidyShape(
			raw.map((q) => flat.to(q.p)),
			{ px: this.px },
		);
		// Closed where it lies and open as it was drawn: it is no shape that looks like it.
		if (best && !isClosed(best.shape)) this.become(best, also);
		else this.flat = null;
	}

	/** The flat it is on; null where it is on none, or more than one. */
	private flatNow(): Flat | null {
		if (this.paper) return this.sheet(this.paper);
		const plane = this.air?.laid?.plane;
		return plane && !plane.skin ? this.flatOf(plane) : this.wall();
	}
	private shapeFlat(flat: Flat, said = 0, plane?: Plane): ShapeFlat {
		const { page } = this.view;
		return {
			flat,
			plane,
			said,
			under: (x, y) => flat.under(x, y),
			page: (p) => page(flat.world(p)),
		};
	}

	private become(best: Meant, also: readonly Meant[]): void {
		const { shape } = best;
		const from = this.flat?.under(this.last.x, this.last.y) ?? [0, 0];
		this.clean = { base: shape, shape, also: [best, ...also], from, moved: false };
		this.grown = true;
	}

	private follow(x: number, y: number): void {
		const { clean, flat, tried } = this;
		if (!clean || !flat || !tried) return;
		if (!clean.moved && Math.hypot(x - tried.x, y - tried.y) < HOLDS) return;
		clean.moved = true;
		const to = flat.under(x, y);
		if (to) clean.shape = leaned(followed(clean.base, clean.from, to), undefined, 0.05);
	}

	private get now(): CleanShape | null {
		return this.clean && (this.even ? perfected(this.clean.shape) : this.clean.shape);
	}

	private sheet(paper: Paper): Flat {
		return {
			to: ([x, y]) => [x, y],
			at: ([x, y]) => [x, y, 0],
			world: ([x, y]) => onPaper(paper, x, y),
			under: (x, y) => {
				const p = this.onSheet(paper, x, y)?.p;
				return p ? [p[0], p[1]] : null;
			},
		};
	}

	/** The one flat side all of it is on; null where it is on more, or on what is round. */
	private wall(): Flat | null {
		const { raw } = this;
		if (raw.length === 0 || raw.some((q) => !q.n)) return null;
		const mean = (of: (q: Placed) => V3) =>
			raw.reduce<V3>((sum, q) => add(sum, of(q), 1 / raw.length), [0, 0, 0]);
		const face = mean((q) => q.n as V3);
		if (length(face) < FLAT.faces) return null;
		const n = unit(face);
		const o = add(
			mean((q) => q.p),
			[0, 0, 0],
		);
		const size = Math.max(...raw.map((q) => length(sub(q.p, o))));
		const most = Math.max(FLAT.off, size * FLAT.share);
		if (raw.some((q) => Math.abs(dot(sub(q.p, o), n)) > most)) return null;
		const x = Math.abs(n[1]) > 0.95 ? unit(cross([0, 0, -1], n)) : unit(cross([0, 1, 0], n));
		return this.flatOf({ o, n, x, y: cross(n, x) });
	}

	private flatOf({ o, n, x, y }: Pick<Plane, "o" | "n" | "x" | "y">): Flat {
		const { view } = this;
		const to = (p: V3): Spot => {
			const d = sub(p, o);
			return [dot(d, x), dot(d, y)];
		};
		return {
			to,
			at: ([u, v]) => add(add(o, x, u), y, v),
			world: ([u, v]) => add(add(o, x, u), y, v),
			under: (px, py) => {
				const p = onPlane(view.eye, view.ray(px, py), o, n);
				return p && to(p);
			},
		};
	}

	/** The points of a clean shape: its press is the hand's own, evened, and one that closes has no thin ends. */
	private traced(shape: CleanShape): Float64Array {
		const flat = this.flat as Flat;
		const q = this.runs()[0];
		const n = q.length / POINT;
		const at = [0];
		for (let i = 1; i < n; i++) {
			const o = i * POINT;
			at.push(at[i - 1] + Math.hypot(q[o] - q[o - 5], q[o + 1] - q[o - 4], q[o + 2] - q[o - 3]));
		}
		const long = at[n - 1] || 1;
		let [sum, many, leant] = [0, 0, 0];
		for (let i = 0; i < n; i++) {
			leant += q[i * POINT + 4] / n;
			if (at[i] < long * 0.12 || at[i] > long * 0.88) continue;
			sum += q[i * POINT + 3];
			many++;
		}
		const mean = many > 0 ? sum / many : 0.5;
		const shut = isClosed(shape);
		const trace = traceClean(shape, this.px * APART);
		const out = new Float64Array(trace.length * POINT);
		let j = 1;
		trace.forEach(({ p, u }, i) => {
			while (j < n - 1 && at[j] < u * long) j++;
			const from = Math.max(0, j - 1);
			const t = between((u * long - at[from]) / (at[j] - at[from] || 1), 0, 1);
			const press = q[from * POINT + 3] * (1 - t) + (q[j * POINT + 3] ?? mean) * t;
			const kept = shut ? Math.max(0, press - mean) * 0.12 : (press - mean) * 0.62;
			out.set([...flat.at(p), between(mean + kept, 0.04, 1), leant], i * POINT);
		});
		return shut ? out : this.joined(out);
	}
	/** A clean line that goes on from another begins right where that is, and ends where it does on one. */
	private joined(points: Float64Array): Float64Array {
		const { from, start, end } = this.air?.laid ?? {};
		const n = points.length / POINT;
		if (!(from ?? start?.line) || n < 2) return points;
		const off = (to: V3 | undefined, i: number): V3 =>
			to ? sub(to, [points[i * POINT], points[i * POINT + 1], points[i * POINT + 2]]) : [0, 0, 0];
		const [a, b] = [off(start?.p, 0), off(this.clean?.moved ? undefined : end?.p, n - 1)];
		// Not where the hand has moved it off that since.
		if (length(a) > this.px * JOINS || length(b) > this.px * JOINS) return points;
		for (let i = 0; i < n; i++)
			for (let k = 0; k < 3; k++)
				points[i * POINT + k] += a[k] * (1 - i / (n - 1)) + b[k] * (i / (n - 1));
		return points;
	}

	/** The clean shape it is; null for the hand's own line. */
	cleaned(): CleanLine | null {
		const { clean, now } = this;
		if (!clean || !now) return null;
		return { shape: now, also: clean.also, line: (shape) => this.lineOf(this.traced(shape)) };
	}
}

/** What is kept of an event: the browser's own is another by the next frame. */
const plain = (e: HandEvent): HandEvent => ({
	type: e.type,
	pointerId: e.pointerId,
	pointerType: e.pointerType,
	clientX: e.clientX,
	clientY: e.clientY,
	button: e.button,
	buttons: e.buttons,
	ctrlKey: e.ctrlKey,
	metaKey: e.metaKey,
	shiftKey: e.shiftKey,
	altKey: e.altKey,
	pressure: e.pressure,
	tiltX: e.tiltX,
	tiltY: e.tiltY,
	timeStamp: e.timeStamp,
	altitudeAngle: e.altitudeAngle,
});

/** What it is called, and by what other names it could be, the likelier first. */
export function namesOf(clean: Pick<CleanLine, "also">, shape: CleanShape) {
	const name = cleanName(shape);
	const also = clean.also.filter((one) => one.name !== name && one.score < 0.2);
	return { name, also: also.slice(0, 3).map((one) => one.name) };
}
