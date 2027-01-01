/**
 * Editing what is picked in a sculpture by hand: its handles and marks
 * pressed and dragged, taps that go inwards and out, and a line drawn round
 * several. What each does to a shape is `grips.ts`'s and what is picked
 * `picking.ts`'s; the session (`session.ts`) says whose the hand is.
 */

import type { FlowShape } from "../../../../core/flow/recipe.js";
import { handleReach } from "../viewport/handleDrag.js";
import type { HandleBuilder } from "../viewport/handles.js";
import { screenPoint } from "../viewport/marquee.js";
import {
	drawGrips,
	type Grip,
	GripDrag,
	type GripView,
	gripAt,
	markOf,
	sameGrip,
} from "./grips.js";
import type { HandEvent } from "./hands.js";
import { pointPut, pointTaken } from "./linePoints.js";
import { type Marked, Marks } from "./marks.js";
import type { SheetSeen, Tell } from "./overlay.js";
import {
	dragMark,
	drawnRing,
	holdMark,
	isLined,
	linesOf,
	lowsOf,
	outwards,
	shownPoints,
	type Target,
	tapInside,
	tapMark,
	tapRound,
	targetOf,
	WHOLE,
} from "./picking.js";
import type { Sculpture } from "./sculpture.js";
import type { ShapesHost } from "./session.js";
import type { V3 } from "./strokes.js";

/** What the hand has: how near a thing a press has to be differs by it. */
export type Pointed = "mouse" | "pen" | "touch";
export const pointedBy = (e: Pick<HandEvent, "pointerType">): Pointed =>
	e.pointerType === "pen" || e.pointerType === "touch" ? e.pointerType : "mouse";
/** How near a mark, and how near the line itself, a press is on it, in pixels: the nearest of them is. */
export const MARKS = { mouse: 14, pen: 18, touch: 26 };
export const LINES = { mouse: 10, pen: 14, touch: 22 };
/** A tap no further beside all of that than so many times as far was meant for one of them: nothing is let go of. */
const MISSED = 2;
/** The line kept hold of for so long, in milliseconds, is pulled; a hand that goes at once draws it anew. */
const HELD = 260;
/** How much nearer than a mark a handle counts as, as it stands among them. */
const HANDLE_FIRST = 4;
/** Two taps in one place this close together, in milliseconds and in pixels, put a point on the line there, or take away the one there is. */
export const TWICE = { ms: 500, mouse: 10, pen: 18, touch: 26 };
/** How long what an undo was of shows, in milliseconds, and the most shapes that do. */
const FLASH = 420;
const FLASHED = 12;

/** What the marks are of while another tool is in hand. */
export interface LinesShown {
	picked?: FlowShape;
	over?: FlowShape;
	/** The ring that shows how long a pen has been kept still. */
	ring?: Marked["still"];
	/** The points a clean shape is changed by, and which is held. */
	spots?: readonly V3[];
	grid?: SheetSeen | null;
	spot?: number;
	tells?: readonly Tell[];
	/** The sketched line that a tap follows, and its details. */
	followed?: Marked["followed"];
	/** The rubber, and what goes once it is lifted. */
	rub?: Marked["rub"];
	lit?: readonly FlowShape[];
}

/** The line itself, or where it hangs lowest: a place of it. */
const isOnLine = (grip: Grip | null): grip is Extract<Grip, { at: number }> =>
	grip?.kind === "line" || grip?.kind === "sag";

export class Editing {
	private readonly marks = new Marks();
	/** The grip under the pointer, or held. */
	private hot: Grip | null = null;
	private held: GripDrag | null = null;
	/** A grip has been pressed, and not moved yet: a tap on it, where it is let go. */
	private pressed: Grip | null = null;
	private round: [number, number][] | null = null;
	/** The last tap, and what was tapped of the line picked: a second there is one of two. */
	private tapped: { ms: number; x: number; y: number; on: string } | null = null;
	/** Till when a tap is still one of those that did something: a hand that taps on and on does it once. */
	private quiet = Number.NEGATIVE_INFINITY;
	/** Since when the line itself is pressed, in milliseconds, and what says that it is pulled from now on. */
	private since = 0;
	private holding: ReturnType<typeof setTimeout> | undefined;
	private by: Pointed = "mouse";

	constructor(
		private readonly sculpture: Sculpture,
		private readonly host: ShapesHost,
		/** Something in the sculpture is another; `said`: what the drag has come to, or null once it is over. */
		private readonly changed: (said?: string | null) => void,
	) {}

	/** What is picked, and where its handles stand; null with nothing picked. */
	target(): Target | null {
		const { picked, at, spot } = this.sculpture;
		return picked ? targetOf(picked, at, spot) : null;
	}

	private view(): GripView | null {
		const shot = this.host.shot();
		if (!shot) return null;
		const { eye, back } = this.host.look();
		return { eye, back, shot, scale: this.host.gizmoSize(), world: this.host.world() };
	}

	private readonly screen = (p: V3): readonly [number, number] | null => {
		const shot = this.host.shot();
		return shot && screenPoint(shot, p as number[]);
	};

	/** The grip at a point of the canvas: the nearest of the handles, the marks and the line. */
	private under(x: number, y: number, by: Pointed): Grip | null {
		const { mode, picked } = this.sculpture;
		const target = this.target();
		const view = target && this.view();
		if (!picked || !target || !view) return null;
		const own = handleReach(by === "touch", this.host.gizmoSize());
		const reach = by === "pen" ? Math.max(own, LINES.pen) : own;
		const mark = this.marks.at(x, y, Math.max(reach, MARKS[by]));
		// A handle that is as near as a mark is what is pressed: no further off than the mark is, and a little more.
		const near = mark ? Math.min(reach, mark.far + HANDLE_FIRST) : reach;
		const handle = gripAt(target, mode, view, [x, y], near);
		// The middle is on the one mark picked, and moves the same thing: the mark's own press takes it.
		if (handle && !(handle.kind === "middle" && mark?.grip.kind === "mark" && mode === "move"))
			return handle;
		if (mark) return mark.grip;
		const at = isLined(picked) ? this.marks.lineAt(x, y, LINES[by]) : -1;
		return at >= 0 ? { kind: "line", at } : null;
	}

	/** The pointer is over `x`, `y` of the canvas, or null for off it. Answers whether that changed anything. */
	over(at: { x: number; y: number; by: Pointed } | null): boolean {
		const hot = at ? this.under(at.x, at.y, at.by) : null;
		if (sameGrip(hot, this.hot)) return false;
		this.hot = hot;
		return true;
	}

	/** The pointer is over a handle, a mark or the line. */
	get hovered(): boolean {
		return this.hot !== null;
	}
	/** Something of what is picked is pressed: a tap is that one's. */
	get holds(): boolean {
		return this.pressed !== null || this.round !== null;
	}

	/** A press at `x`, `y`: takes hold of what is there, or begins a line round several. False for neither: the view's. */
	take(x: number, y: number, e: HandEvent): boolean {
		const { sculpture } = this;
		const more = sculpture.several || e.shiftKey;
		this.by = pointedBy(e);
		const grip = this.under(x, y, this.by);
		clearTimeout(this.holding);
		if (grip?.kind === "line") {
			this.since = performance.now();
			this.holding = setTimeout(() => {
				if (this.pressed?.kind === "line")
					this.changed(this.pulls ? "Pull it lower or higher" : "Pull it");
			}, HELD);
		}
		if (grip) {
			sculpture.commit();
			this.hot = grip;
			this.pressed = grip;
			const mark = markOf(grip);
			if (mark) sculpture.pickParts(holdMark(sculpture.at, mark, more));
			if (grip.kind === "edge" && !sculpture.at.parts.includes(grip.ring))
				sculpture.pickParts({ parts: [grip.ring], dots: [] });
			this.changed();
			return true;
		}
		if (!sculpture.picked || !more) return false;
		this.round = [[x, y]];
		return true;
	}

	/** The line picked hangs: pulled, it hangs lower or higher. */
	private get pulls(): boolean {
		const { picked } = this.sculpture;
		return !!picked && lowsOf(picked).length > 0;
	}

	/** The hand goes at once from where it pressed the line itself, which is to be drawn over from there: the place of `lineThrough` that is. Null for a drag of anything else. */
	drawsOver(): number | null {
		const { pressed } = this;
		if (pressed?.kind !== "line" || this.sculpture.picked?.type !== "path") return null;
		if (performance.now() - this.since >= HELD) return null;
		this.drop();
		return pressed.at;
	}

	/** What is pressed may still be tapped, by a hand that slides a little as it touches: a mark, the line or the plus, and no handle. */
	get mayTap(): boolean {
		const { pressed } = this;
		return pressed !== null && ["mark", "line", "sag", "more"].includes(pressed.kind);
	}
	/** Whether a tap on `what` of the line picked is the second of two. The next is a first again. */
	private isTwice(what: string, x: number, y: number): boolean {
		const { tapped: was, by } = this;
		const ms = performance.now();
		const twice =
			was?.on === what && ms - was.ms < TWICE.ms && Math.hypot(x - was.x, y - was.y) < TWICE[by];
		if (twice) this.quiet = ms + TWICE.ms;
		this.tapped = ms < this.quiet ? null : { ms, x, y, on: what };
		return twice;
	}
	/** A point on the line picked at the place `at` of it, picked to be moved. */
	private putPoint(at: number): string | undefined {
		const { sculpture } = this;
		const { picked: f } = sculpture;
		if (f?.type !== "path") return undefined;
		const { shape, part } = pointPut(f, at);
		if (shape !== f && !sculpture.put(shape)) return "That is as many points as a line has";
		sculpture.pickParts({ parts: [part], dots: [] });
		return shape === f ? undefined : "A point more. Drag it";
	}
	private takePoint(i: number): string | undefined {
		const { sculpture } = this;
		const { picked: f } = sculpture;
		if (f?.type !== "path") return undefined;
		const without = pointTaken(f, i);
		if (typeof without === "string") return without;
		if (!sculpture.put(without)) return undefined;
		sculpture.pickParts(WHOLE);
		return "The point is gone. Undo brings it back";
	}

	/** The plus beyond an end of the line picked is what is pressed: `before` its start. Let go of, as it is the session's from here. Null for anything else. */
	goesFrom(): { before: boolean } | null {
		const { pressed } = this;
		if (pressed?.kind !== "more") return null;
		this.drop();
		return { before: pressed.before };
	}

	/** The hand has moved to `x`, `y` with what it holds; `first`: only now enough to mean it. */
	drag(x: number, y: number, e: HandEvent, first: boolean): void {
		const { sculpture, host } = this;
		if (this.round) {
			const [u, v] = this.round[this.round.length - 1];
			if (Math.hypot(u - x, v - y) > 3) this.round.push([x, y]);
			host.redraw();
			return;
		}
		const ray = host.ray(e.clientX, e.clientY);
		if (first) this.begin(x, y, ray, sculpture.several || e.shiftKey);
		const to = this.held?.to({ x, y, ray }, stepsFor(host, e.shiftKey), e.altKey);
		if (!to) return;
		if (to.shape && !sculpture.put(to.shape)) return this.changed("That is as far as it goes");
		if (to.spot) sculpture.spot = to.spot;
		if (to.reach !== undefined) sculpture.reach = to.reach;
		this.changed(to.said);
	}

	private begin(x: number, y: number, ray: V3, more: boolean): void {
		const { sculpture } = this;
		const grip = this.pressed;
		const f = sculpture.picked;
		this.pressed = null;
		if (!grip || !f) return;
		if (grip.kind === "line" && this.pulls) this.hot = { kind: "sag", at: grip.at };
		else if (grip.kind === "line") {
			// Pulled: a point there, and that is what is held.
			if (f.type !== "path") return;
			const { shape, part } = pointPut(f, grip.at);
			if (!sculpture.put(shape)) return;
			sculpture.pickParts({ parts: [part], dots: [] });
			this.hot = { kind: "mark", mark: { k: "point", i: part } };
		} else {
			const mark = markOf(grip);
			if (mark) sculpture.pickParts(dragMark(sculpture.at, mark, more));
		}
		const { picked: shape, mode, softly, reach, every } = sculpture;
		const target = this.target();
		const view = this.view();
		if (!shape || !target || !view || !this.hot) return;
		const taken = {
			shape,
			target,
			mode: mode === "pick" ? ("move" as const) : mode,
			reach: softly ? reach : 0,
			...(isLined(shape) && !every ? { keys: shownPoints(shape, false, []) } : {}),
		};
		this.held = new GripDrag(this.hot, taken, view, { x, y, ray });
	}

	/** Let go, after a drag: what it did is a step. */
	release(more: boolean): void {
		const { sculpture, round } = this;
		clearTimeout(this.holding);
		this.round = null;
		if (round && sculpture.picked)
			sculpture.pickParts(
				tapRound(sculpture.picked, sculpture.at, round, this.screen, more || sculpture.several),
			);
		this.held = null;
		this.pressed = null;
		this.hot = null;
		sculpture.commit();
		this.changed(null);
	}

	/** Let go of with nothing done: the session has taken the sculpture back. */
	drop(): void {
		clearTimeout(this.holding);
		this.held = null;
		this.pressed = null;
		this.hot = null;
		this.round = null;
	}

	/**
	 * A press let go where it was, at `x`, `y`: inwards on the shape picked,
	 * outwards beside it, or another shape. `hit`: the shape there, and where
	 * in the world; null for none. A second tap in the same place puts a point
	 * on the line there, or takes away the one that is. Answers what is to be
	 * said of it.
	 */
	tap(
		x: number,
		y: number,
		more: boolean,
		hit: { shape: number; at: V3 } | null,
	): string | undefined {
		const { sculpture, pressed } = this;
		clearTimeout(this.holding);
		const round = this.round !== null;
		this.pressed = null;
		this.round = null;
		const all = more || sculpture.several;
		const f = sculpture.picked;
		const mark = pressed && markOf(pressed);
		if (mark) {
			const twice = this.isTwice(`${mark.k} ${mark.i}`, x, y);
			if (twice && !all && mark.k === "point" && f?.type === "path") return this.takePoint(mark.i);
			sculpture.pickParts(tapMark(sculpture.at, mark, all));
			return undefined;
		}
		// On the line, under a handle or not; or anywhere on what lies along it.
		const near = pressed ? LINES[this.by] : Number.POSITIVE_INFINITY;
		const isOwn = pressed !== null || hit?.shape === sculpture.pick;
		const at = isOnLine(pressed) ? pressed.at : isOwn ? this.marks.lineAt(x, y, near) : -1;
		if (f?.type === "path" && !all && at >= 0) {
			if (this.isTwice("line", x, y)) return this.putPoint(at);
		} else this.tapped = null;
		if (pressed) return undefined;
		if (!hit) {
			// Beside it: a step out. Not where several are being added to, nor for one that just missed.
			if (!all && !round && !this.justMissed(x, y)) sculpture.pickOut();
			return undefined;
		}
		if (hit.shape !== sculpture.pick) {
			sculpture.choose(hit.shape);
			return undefined;
		}
		if (f)
			sculpture.pickParts(
				tapInside(f, sculpture.at, hit.at, this.screen, {
					x,
					y,
					more: all,
					every: sculpture.every,
				}),
			);
		return undefined;
	}

	/** Whether a tap at `x`, `y` is so near a mark, a handle or the line that it was meant for one of them. */
	justMissed(x: number, y: number): boolean {
		const { by } = this;
		if (!this.sculpture.picked) return false;
		if (this.marks.at(x, y, MARKS[by] * MISSED)) return true;
		if (this.marks.lineOff(x, y) < LINES[by] * MISSED) return true;
		const target = this.target();
		const view = target && this.view();
		if (!target || !view) return false;
		const reach = handleReach(by === "touch", this.host.gizmoSize());
		return gripAt(target, this.sculpture.mode, view, [x, y], reach * MISSED) !== null;
	}

	/** Esc: one step out, where there is one. */
	out(): boolean {
		const next = outwards(this.sculpture.at);
		if (!next) return false;
		this.sculpture.pickParts(next);
		return true;
	}

	/** A light where `shapes` are for a moment, or where they were: what an undo or a redo was of. */
	flash(shapes: readonly FlowShape[], gone: boolean): void {
		this.flashed = { shapes: shapes.slice(0, FLASHED), gone, since: performance.now() };
	}
	private flashed: { shapes: readonly FlowShape[]; gone: boolean; since: number } | null = null;

	/**
	 * The marks over the view, for the camera as it is; none unless `shown`.
	 * `picked` and `over`: the shape picked while another tool is in hand, and
	 * the one under the pointer, each by its line alone; and what there is of
	 * a line kept still.
	 */
	draw(shown: boolean, lines: LinesShown = {}): void {
		const { sculpture, host } = this;
		const { picked, at, softly, reach, every } = sculpture;
		const target = shown ? this.target() : null;
		const { flashed } = this;
		const left = flashed ? 1 - (performance.now() - flashed.since) / FLASH : 0;
		if (left <= 0) this.flashed = null;
		// Until it has faded, a frame more each time.
		else host.redraw();
		const { ring = null, spots, spot, rub = null, lit = [], grid = null, tells = [] } = lines;
		const { followed = null } = lines;
		const some =
			lines.picked ||
			lines.over ||
			ring ||
			spots ||
			rub ||
			grid ||
			followed ||
			lit.length + tells.length > 0;
		if (!shown && left <= 0 && !some) return this.marks.none();
		this.marks.draw(host.canvas(), host.shot(), {
			shape: shown ? (picked ?? null) : null,
			at,
			target,
			reach: softly ? reach : 0,
			every,
			hot: this.hot,
			held: this.held !== null,
			round: this.round,
			lines: {
				picked: lines.picked,
				over: lines.over === picked && shown ? undefined : lines.over,
			},
			flash: flashed && left > 0 ? { ...flashed, left } : null,
			still: ring,
			rub,
			lit,
			grid,
			spots: spots ? { at: spots, held: spot ?? -1 } : null,
			tells,
			followed,
			back: host.look().back,
		});
	}

	/** Its handles among the tools' own. */
	draw3d(built: HandleBuilder): void {
		const target = this.target();
		const view = target && this.view();
		// A mark dragged goes by itself: the handles would hide where to.
		if (
			!target ||
			!view ||
			this.sculpture.mode === "pick" ||
			this.round ||
			(this.held && this.hot && (markOf(this.hot) || this.hot.kind === "sag"))
		)
			return;
		drawGrips(built, target, this.sculpture.mode, view, {
			hot: this.hot,
			held: this.held !== null,
		});
	}

	/** The box on the canvas round what is picked and its handles, in CSS pixels; null out of sight. */
	box(): [left: number, top: number, right: number, bottom: number] | null {
		const { picked: f, at } = this.sculpture;
		const target = this.target();
		const mid = target && this.screen(target.at);
		if (!f || !target || !mid) return null;
		const { height, tan } = this.host.shot() ?? { height: 0, tan: 1 };
		// As far as the handles go: `RING` of their units, each 0.016 of the way to the eye.
		const r = (11 * 0.016 * height * this.host.gizmoSize()) / (2 * tan) + 14;
		const box: [number, number, number, number] = [mid[0] - r, mid[1] - r, mid[0] + r, mid[1] + r];
		const round = (p: V3) => {
			const s = this.screen(p);
			if (!s) return;
			box[0] = Math.min(box[0], s[0] - 24);
			box[1] = Math.min(box[1], s[1] - 24);
			box[2] = Math.max(box[2], s[0] + 24);
			box[3] = Math.max(box[3], s[1] + 24);
		};
		// All of a line, and its marks: what is beside it stands over none of them.
		if (at.parts.length === 0 || isLined(f))
			for (const line of linesOf(f)) for (const p of line) round(p);
		else if (f.type === "rings")
			for (const i of at.parts) for (const p of drawnRing(f, i).spots) round(p);
		return box;
	}

	end(): void {
		this.drop();
		this.marks.remove();
	}
}

/** Shift snaps where the snaps are off, and lets go of them where they are on. */
export function stepsFor(
	host: Pick<ShapesHost, "snap" | "steps">,
	other: boolean,
): { move: number; rotate: number } {
	const snap = host.snap();
	if (!other) return snap;
	return snap.move > 0 || snap.rotate > 0 ? { move: 0, rotate: 0 } : host.steps();
}
