/**
 * Shapes being worked on in the 3D view: what the hands do to the sculpture,
 * the pieces it comes to as the view draws them, and Make.
 *
 * The geometry is `core/flow`'s, whose hand each pointer is `hands.ts`'s, the
 * sculpture and its undo `sculpture.ts`'s, its grips `grips.ts`'s, and the
 * dock and the panel `ShapesDock.tsx`'s and `ShapesPanel.tsx`'s. The
 * controller makes a session as the tool is brought out, and asks it for a
 * frame's changes as it draws one. Nothing here changes the place: Make hands
 * over the recipes.
 */

import { type FlowPiece, PieceWriter } from "../../../../core/flow/pieces.js";
import type { FlowShape, PathShape, PathStyle, Vec } from "../../../../core/flow/recipe.js";
import { writeShape } from "../../../../core/flow/shape.js";
import { loopRound, type Standing } from "../../../../core/flow/tie.js";
import {
	flipShape,
	moveShape,
	shapeAxes,
	shapeFoot,
	shapePivot,
	tidyShape,
} from "../../../../core/flow/transform.js";
import { FLOW_MOST } from "../../../../core/rbx/instanceFlow.js";
import { sceneBox } from "../../core/isolate.js";
import { type PlaceScene, SCENE_KINDS, SCENE_STRIDE } from "../../core/scene.js";
import { shownGizmos } from "../../gizmoColours.js";
import { rayHit } from "../viewport/geometry.js";
import type { HandleBuilder } from "../viewport/handles.js";
import { screenPoint, type ViewShot } from "../viewport/marquee.js";
import type { ViewRenderer } from "../viewport/view.js";
import { Editing } from "./editing.js";
import { type HandEvent, Hands, type HandsHost, type Hover } from "./hands.js";
import { LiveRows, rowOfShape, shapeOfRow } from "./liveRows.js";
import { type ArrangeMode, firstRings, type SculptTool, type Sculpture } from "./sculpture.js";
import { type Parts, partsIn, withoutPicked } from "./picking.js";
import type { Styled } from "./settings.js";
import {
	add,
	between,
	dot,
	lean,
	lieOff,
	onPlane,
	PEN,
	type PenChoice,
	pathOf,
	Stroke,
	scaled,
	sub,
	unit,
	type V3,
	widest,
} from "./strokes.js";

/** Where a ray meets something: how many of its own lengths along it, and the way the face there looks. */
export interface Met {
	t: number;
	normal: readonly number[];
}
/** And whose row it is: a part's, or one of a shape's (`shapeOfRow`), or Terrain's. */
export type Hit = Met & { id: number };
const TERRAIN = 0xffffffff;

/** What Make sends. */
export interface ShapesMade {
	shapes: FlowShape[];
	counts: number[];
	collide: boolean;
	replaces?: number[];
}

/** The camera as a session reads it: from what it looks at back to it, how far, and how far down it looks. */
export interface Eye {
	eye: V3;
	back: V3;
	target: V3;
	dist: number;
	pitch: number;
}

/** What a session asks of the view it is in. Places on the view are in CSS pixels of the page. */
export interface ShapesHost
	extends Pick<
		HandsHost,
		"capture" | "turn" | "pan" | "zoom" | "pose" | "letGo" | "give" | "onStick"
	> {
	canvas(): HTMLElement | null;
	view(): ViewRenderer | null;
	/** The place as the view draws it, without the shapes. */
	scene(): PlaceScene | null;
	look(): Eye;
	/** The way into the view at a point of the page. */
	ray(x: number, y: number): number[];
	shot(): ViewShot | null;
	snap(): { move: number; rotate: number };
	/** The snaps' own steps, whether they are on or not. */
	steps(): { move: number; rotate: number };
	/** The handles are square to the world. */
	world(): boolean;
	/** The editor's marks are drawn: not while a picture of the place is taken. */
	marked(): boolean;
	/** The pointer is over a handle, or off it again. */
	pointing(on: boolean): void;
	gizmoSize(): number;
	/** How high Isolate's grid is; null without one. */
	grid(): number | null;
	/** Where a ray meets Terrain; null in a place with none. */
	ground(eye: V3, dir: V3, most: number): Promise<Met | null> | null;
	/** Every row of the outermost Model the part `id` is in, itself among them. */
	around(id: number): ReadonlySet<number>;
	redraw(): void;
	/** Sends it; answers whether it was made. */
	make(made: ShapesMade): Promise<boolean>;
	/** The shapes came to rest: what follows their size does. */
	settled(): void;
	/** Made, or put away: the session is over. `drawn`: the view has the place without them already. */
	over(drawn: boolean): void;
}

/** What the dock and the panel show. */
export interface ShapesState {
	tool: SculptTool;
	mode: ArrangeMode;
	shapes: readonly FlowShape[];
	pick: number;
	/** What of the shape is picked, whether a tap adds to it, and whether what is near follows, and how near. */
	at: Parts;
	several: boolean;
	softly: boolean;
	reach: number;
	looping: boolean;
	collide: boolean;
	canUndo: boolean;
	canRedo: boolean;
	/** Pieces there are, and those of the shape picked. */
	count: number;
	pickCount: number;
	/** A pen has been seen, what of it is used, and whether fingers draw beside it. */
	penSeen: boolean;
	pen: PenChoice;
	fingersDraw: boolean;
	/** Said for a moment, in place of what the tool in hand does. */
	said: string | null;
	making: boolean;
}

/** The most pieces a Make takes. */
export const SHAPES_MOST = FLOW_MOST;

/** The most numbers a queued sample has: its place on the page, its pressure and its lean. */
const SAMPLE = 4;
/** How far Terrain is looked for, studs. */
const GROUND_REACH = 4000;
/** Down this steeply with nothing under the pen, a line lies flat; and on Isolate's grid from less. */
const STEEP = 1.1;
const STEEP_GRID = 0.6;
/** How often the counts are said while a hand moves, in milliseconds. */
const SAY_EVERY = 120;
/** How long what was made may take to be drawn before the shapes go anyway. */
const MADE_WAIT = 4000;

const PEN_KEY = "roswaal.shapes.pen";
function keptPen(): { pen: PenChoice; fingers: boolean } {
	try {
		const from = JSON.parse(localStorage.getItem(PEN_KEY) ?? "null");
		if (from)
			return {
				pen: {
					press: from.press !== false,
					tilt: from.tilt !== false,
					soft: between(Number(from.soft) || 0, -1, 1),
				},
				fingers: from.fingers === true,
			};
	} catch {
		// Storage that refuses, or something else's: as a pen starts.
	}
	return { pen: PEN, fingers: false };
}

/** A pen has been seen since the page was opened: a session begun after it knows. */
let penWas = false;
/** Said once: see `Stroke.deaf`. */
let deafSaid = false;

/** The next line, before it is one: what the panel shows its style of. */
const NEXT_LINE: Omit<PathShape, "s"> = {
	type: "path",
	pts: [{ p: [0, 0, 0] }, { p: [1, 0, 0] }],
	face: [0, 0, 1],
};

/** A line being drawn, and what it follows. */
interface Drawing {
	stroke: Stroke;
	style: PathStyle;
	/** Samples not in the line yet. */
	queue: Float64Array;
	queued: number;
	/** Terrain is being asked where the last of them is. */
	asking: boolean;
	/** It began on something, and follows it. */
	on: boolean;
	/** The last place it met something, and the way the sheet it is drawn on faces past that. */
	at: Vec | null;
	sheet: Vec;
	ended: boolean;
}

export class ShapesSession {
	readonly hands: Hands;
	readonly editing: Editing;
	private state: ShapesState;
	private readonly listeners = new Set<() => void>();
	private live: PathShape | null = null;
	private drawing: Drawing | null = null;
	/** The last line's middle, which the next one with nothing under it is drawn as far off as. */
	private through: Vec | null = null;
	private rows: LiveRows | null = null;
	/** Each shape's pieces, and the shape they were built from. */
	private built: { shape: FlowShape; pieces: PieceWriter }[] = [];
	private spare: PieceWriter[] = [];
	private given = false;
	private over = false;
	private making = false;
	private looping = false;
	private pen: PenChoice;
	private fingersDraw: boolean;
	private said: string | null = null;
	private saidTimer: ReturnType<typeof setTimeout> | undefined;
	private toldAt = 0;
	/** Where a pen is held over the view, to show how wide its line would be. */
	private hovered: Hover | null = null;

	constructor(
		readonly sculpture: Sculpture,
		private readonly host: ShapesHost,
	) {
		const { pen, fingers } = keptPen();
		this.pen = pen;
		this.fingersDraw = fingers;
		this.hands = new Hands({
			capture: (id) => host.capture(id),
			turn: (dx, dy) => host.turn(dx, dy),
			pan: (dx, dy) => host.pan(dx, dy),
			zoom: (factor) => host.zoom(factor),
			pose: () => host.pose(),
			letGo: () => host.letGo(),
			give: (id, type, at) => host.give(id, type, at),
			onStick: (id) => host.onStick(id),
			tool: () => sculpture.tool,
			looping: () => this.looping,
			fingersDraw: () => this.fingersDraw,
			take: (e) => this.take(e),
			drag: (e, first) => this.drag(e, first),
			begin: (e) => this.begin(e),
			draw: (samples) => this.draw(samples),
			release: (e, moved) => this.release(e, moved),
			drop: () => this.drop(),
			tap: (x, y, more) => this.tap(x, y, more),
			hover: (at) => this.hover(at),
			penSeen: () => {
				penWas = true;
				this.tell();
			},
		});
		this.hands.pen = penWas;
		this.editing = new Editing(sculpture, host, (said) => {
			if (said !== undefined) this.said = said;
			this.changed();
		});
		this.state = this.stateNow();
	}

	subscribe = (heard: () => void): (() => void) => {
		this.listeners.add(heard);
		return () => this.listeners.delete(heard);
	};
	getState = (): ShapesState => this.state;

	private stateNow(): ShapesState {
		const { sculpture: s } = this;
		return {
			tool: s.tool,
			mode: s.mode,
			shapes: s.shapes,
			pick: s.pick,
			at: s.at,
			several: s.several,
			softly: s.softly,
			reach: s.reach,
			looping: this.looping,
			collide: s.collide,
			canUndo: s.canUndo,
			canRedo: s.canRedo,
			count: this.built.reduce((n, { pieces }) => n + pieces.wanted, 0),
			pickCount: this.built[s.pick]?.pieces.wanted ?? 0,
			penSeen: this.hands.pen,
			pen: this.pen,
			fingersDraw: this.fingersDraw,
			said: this.said,
			making: this.making,
		};
	}

	/** The dock and the panel hear of it. */
	private tell(): void {
		if (this.over) return;
		this.toldAt = performance.now();
		this.state = this.stateNow();
		for (const heard of this.listeners) heard();
	}

	/** Said in the hint's place for a while. */
	say(words: string, ms = 6000): void {
		this.said = words;
		clearTimeout(this.saidTimer);
		this.saidTimer = setTimeout(() => {
			this.said = null;
			this.tell();
		}, ms);
		this.tell();
	}

	/** Something in it is another: built and drawn at the next frame, and told once that is. */
	private changed(): void {
		this.dirty = true;
		this.host.redraw();
	}
	private dirty = true;
	private untold = true;

	// -- a frame ---------------------------------------------------------------------

	/** The view is about to draw: what the hands did since the last frame, in its rows. */
	frame(): void {
		if (this.over) return;
		if (this.drawing) this.feed(this.drawing);
		if (this.dirty) this.build();
		if (this.untold && (!this.hands.busy || performance.now() - this.toldAt > SAY_EVERY)) {
			this.untold = false;
			// Not within the frame: React draws its own.
			queueMicrotask(() => this.tell());
		}
		this.editing.draw(this.sculpture.tool === "edit" && !this.making && !this.drawing && this.host.marked());
		for (const heard of this.framed) heard();
		if (this.moved && !this.hands.busy) {
			this.moved = false;
			this.host.settled();
		}
	}

	/** Hears each frame as it is about to be drawn: what stands beside something in the view. */
	onFrame = (heard: () => void): (() => void) => {
		this.framed.add(heard);
		return () => this.framed.delete(heard);
	};
	private readonly framed = new Set<() => void>();

	/** The pieces of every shape that is another than it was, and their rows into the view. */
	private build(): void {
		const base = this.host.scene();
		const view = this.host.view();
		if (!base || !view) return;
		this.dirty = false;
		this.untold = true;
		const { shapes } = this.sculpture;
		const { live, built } = this;
		const n = shapes.length + (live ? 1 : 0);
		let from = n;
		for (let i = 0; i < n; i++) {
			const shape = i < shapes.length ? shapes[i] : (live as PathShape);
			if (built[i]?.shape === shape) continue;
			from = Math.min(from, i);
			// One that only has another place in the list keeps its pieces.
			let k = i + 1;
			while (k < built.length && built[k].shape !== shape) k++;
			if (k < built.length) {
				for (const gone of built.splice(i, k - i)) this.spare.push(gone.pieces);
				continue;
			}
			const later = built[i] && shapes.indexOf(built[i].shape, i + 1) >= 0;
			if (!built[i] || later)
				built.splice(i, 0, { shape, pieces: this.spare.pop() ?? new PieceWriter(512, 16384) });
			else built[i].shape = shape;
			this.pieces(shape, built[i].pieces);
		}
		// The last ones gone: nothing is left to write, and their rows are still in the view.
		const fewer = built.length > n;
		if (fewer) {
			from = Math.min(from, n);
			for (const gone of built.splice(n)) this.spare.push(gone.pieces);
		}
		let { rows } = this;
		if (!rows || rows.base !== base) {
			rows = new LiveRows(base);
			this.rows = rows;
			this.given = false;
			from = 0;
		}
		// Given with nothing in it, so that the rows in use come out of chunks of their own.
		if (!this.given) {
			view.setScene(rows.scene, true);
			this.given = true;
			from = 0;
		}
		if (from >= n && !fewer && rows.count === this.shown) return;
		this.writers.length = 0;
		for (const { pieces } of built) this.writers.push(pieces);
		rows.write(this.writers, from);
		this.shown = rows.count;
		this.moved = true;
		if (!view.moveRows?.(rows.scene, rows.ids, rows.touched)) view.setScene(rows.scene, true);
	}
	private readonly writers: PieceWriter[] = [];
	private shown = 0;
	/** The rows are others since the shapes last came to rest. */
	private moved = false;

	/** The box round every piece; null with none. */
	box(): { low: number[]; high: number[] } | null {
		return this.rows && this.rows.count > 0 ? sceneBox(this.rows.own) : null;
	}

	private pieces(shape: FlowShape, to: PieceWriter): void {
		to.clear();
		try {
			writeShape(previewed(shape), to);
		} catch {
			// One that cannot be worked out has none, and the rest still show.
			to.clear();
		}
	}

	/** The place was given to the view again, without the shapes: into it with them. */
	placeDrawn(): void {
		if (this.over) return;
		this.given = false;
		if (this.making) {
			this.replaced = true;
			this.onReplaced?.();
			return;
		}
		this.build();
		this.host.redraw();
	}

	/** No more is drawn or asked for: what is unfinished in hand is dropped. */
	end(): void {
		if (this.over) return;
		this.hands.cancel();
		this.sculpture.commit();
		this.over = true;
		this.editing.end();
		clearTimeout(this.saidTimer);
		this.rows = null;
		this.listeners.clear();
	}

	// -- a line ------------------------------------------------------------------------

	private begin(e: HandEvent): boolean {
		if (this.making) return false;
		this.finish();
		const pen = e.pointerType === "pen";
		const style = this.sculpture.styleNow;
		this.drawing = {
			stroke: new Stroke(pen, this.host.look().dist),
			style,
			queue: new Float64Array(SAMPLE * 64),
			queued: 0,
			asking: false,
			on: false,
			at: null,
			sheet: [0, 0, 1],
			ended: false,
		};
		this.draw([e]);
		return true;
	}

	private draw(samples: readonly HandEvent[]): void {
		const d = this.drawing;
		if (!d) return;
		for (const e of samples) {
			d.stroke.hear(pressureOf(e));
			this.queue(d, e);
		}
		this.host.redraw();
	}

	private queue(d: Drawing, e: HandEvent): void {
		const o = d.queued * SAMPLE;
		if (o + SAMPLE > d.queue.length) {
			const more = new Float64Array(d.queue.length * 2);
			more.set(d.queue);
			d.queue = more;
		}
		d.queue[o] = e.clientX;
		d.queue[o + 1] = e.clientY;
		d.queue[o + 2] = pressureOf(e);
		d.queue[o + 3] = lean(e, this.pen);
		d.queued++;
	}

	/**
	 * What a ray meets first: a part, or a piece of a shape but the one being
	 * drawn. Terrain is not among them: the host has it (`host.ground`).
	 */
	ground(eye: V3, dir: V3): Hit | null {
		const base = this.host.scene();
		const o = [...eye];
		const d = [...dir];
		const part = base && rayHit(base, o, d);
		const piece = this.pieceAt(o, d);
		return piece && (!part || piece.t < part.t) ? piece : part;
	}

	private pieceAt(eye: number[], dir: number[]) {
		const { rows, live } = this;
		if (!rows || rows.count === 0) return null;
		const mine = live ? rowOfShape(this.sculpture.shapes.length) : -1;
		return rayHit(rows.own, eye, dir, (id) => id === mine);
	}

	/**
	 * The samples there are into the line. One ray is asked a frame, for the
	 * newest: those before it are as far off as between the last one's place
	 * and its. Terrain answers a moment later, and the line waits for it.
	 */
	private feed(d: Drawing): void {
		if (d.asking || d.queued === 0) return;
		const { eye, back } = this.host.look();
		const n = d.queued;
		// The samples and their rays as the camera is now, while Terrain is asked.
		const rays = new Array<number[]>(n);
		const told = d.queue.slice(0, n * SAMPLE);
		for (let i = 0; i < n; i++) rays[i] = this.host.ray(told[i * SAMPLE], told[i * SAMPLE + 1]);
		d.queued = 0;
		const dir = rays[n - 1];
		const from: V3 = [...eye];
		const met = this.ground(from, dir);
		const long = Math.hypot(dir[0], dir[1], dir[2]);
		const place = (hit: Hit | null) => {
			this.place(d, told, rays, from, [...back], hit);
			const next = pathOf(d.stroke, d.style, this.pen, this.screen);
			if (!next && !this.live) return;
			this.live = next && tidyShape(next);
			this.dirty = true;
		};
		// A line's own first place decides what it follows, so it is asked first, by itself.
		const ground = this.host.ground(from, scaled(dir, 1 / long), met ? met.t * long : GROUND_REACH);
		if (!ground) return place(met);
		d.asking = true;
		void ground
			.catch(() => null)
			.then((hit) => {
				d.asking = false;
				if (this.drawing !== d) return;
				place(hit ? { t: hit.t / long, normal: hit.normal, id: TERRAIN } : met);
				if (d.ended && d.queued === 0) this.finish();
				else this.host.redraw();
			});
	}

	/** Each of the samples in `told` where it is in the world. */
	private place(
		d: Drawing,
		told: Float64Array,
		rays: readonly number[][],
		eye: V3,
		back: V3,
		met: Hit | null,
	): void {
		const { stroke } = d;
		const off = lieOff(d.style);
		const n = rays.length;
		const last = rays[n - 1];
		let hit = met;
		if (!d.at) {
			d.on = hit !== null;
			stroke.face = unit(hit ? hit.normal : back);
			d.sheet = [back[0], back[1], back[2]];
			d.at = hit ? this.onto(eye, last, hit, off) : this.sheetAt(d, eye, rays[0], off);
			stroke.reach = Math.max(0.05, Math.abs(dot(sub(d.at, eye), back)));
		} else if (hit) {
			// Over an edge: not a leap to something far behind.
			const to = this.onto(eye, last, hit, off);
			if (Math.abs(dot(sub(to, d.at), back)) > Math.max(4, stroke.reach * 0.15)) hit = null;
		}
		const was = d.at;
		const end = d.on && hit ? this.onto(eye, last, hit, off) : onPlane(eye, last, was, d.sheet);
		if (!end) return;
		if (d.on && hit) d.at = end;
		const depth = (p: V3) => -dot(sub(p, eye), back);
		const [a, b] = [depth(was), depth(end)];
		for (let i = 0; i < n; i++) {
			let at: Vec | null = end;
			if (i < n - 1) {
				if (d.on && hit) {
					const k = (a + ((b - a) * (i + 1)) / n) / -dot(rays[i], back);
					at = add(eye, rays[i], k);
				} else at = onPlane(eye, rays[i], was, d.sheet);
			}
			const o = i * SAMPLE;
			// The last of a line lifted has the pressure of the one before: a pen lifting says none.
			const lifted = told[o + 2] < 0;
			if (at)
				stroke.add(
					at,
					told[o + 2],
					told[o + 3],
					lifted ? 0.0005 : stroke.reach * 0.004,
					lifted,
					d.on ? hit : null,
				);
		}
	}

	private onto(eye: V3, dir: V3, hit: Met, off: number): Vec {
		return add(add(eye, dir, hit.t), hit.normal, off);
	}

	/** Where a line with nothing under it begins, and the sheet it is drawn on: `d.sheet`, the way that faces. */
	private sheetAt(d: Drawing, eye: V3, dir: V3, off: number): Vec {
		const { target, pitch, back, dist } = this.host.look();
		const grid = this.host.grid();
		if (grid !== null && pitch > STEEP_GRID) {
			const on = onPlane(eye, dir, [0, grid + off, 0], [0, 1, 0]);
			if (on) {
				d.sheet = [0, 1, 0];
				return on;
			}
		}
		const f = this.sculpture.picked;
		const near = this.through ?? (f ? shapePivot(f) : null);
		const far = near ? -dot(sub(near, eye), back) : 0;
		const through = near && far > dist * 0.1 && far < dist * 4 ? near : target;
		if (pitch > STEEP) {
			const on = onPlane(eye, dir, through, [0, 1, 0]);
			if (on) {
				d.sheet = [0, 1, 0];
				return on;
			}
		}
		return onPlane(eye, dir, through, back) ?? [through[0], through[1], through[2]];
	}

	private readonly screen = (p: V3): [number, number] | null => {
		const shot = this.host.shot();
		const at = shot && screenPoint(shot, p as number[]);
		return at ? [at[0], at[1]] : null;
	};

	/** The line let go: the last of it, and it is a shape. */
	private finish(): void {
		const d = this.drawing;
		if (!d) return;
		if (!d.ended) return;
		this.drawing = null;
		const f = pathOf(d.stroke, d.style, this.pen, this.screen);
		this.live = null;
		const { sculpture } = this;
		if (f) {
			sculpture.commit();
			sculpture.add(f);
			const { pts } = f;
			this.through = pts[pts.length >> 1].p;
			sculpture.commit();
			if (d.stroke.deaf && d.stroke.heard > 9 && this.pen.press && !deafSaid) {
				deafSaid = true;
				const windows = typeof navigator !== "undefined" && /Windows/.test(navigator.userAgent);
				this.say(
					`This pen's pressure is not reaching the browser.${windows ? " Turn on Windows Ink in the pen's own software." : ""}`,
					12_000,
				);
			}
		}
		this.changed();
	}

	// -- grips: see grips.ts ---------------------------------------------------------------

	/** A point of the page as one of the canvas's corner. */
	private onCanvas({ clientX, clientY }: Pick<HandEvent, "clientX" | "clientY">): [number, number] {
		const box = this.host.canvas()?.getBoundingClientRect();
		return [clientX - (box?.left ?? 0), clientY - (box?.top ?? 0)];
	}

	private take(e: HandEvent): boolean {
		if (this.making) return false;
		return this.editing.take(...this.onCanvas(e), e);
	}

	private drag(e: HandEvent, first: boolean): void {
		this.editing.drag(...this.onCanvas(e), e, first);
	}

	private release(e: HandEvent, moved: boolean): void {
		const d = this.drawing;
		// A press let go where it was is a tap, which comes next.
		if (!d) return moved ? this.editing.release(e.shiftKey) : undefined;
		if (!moved) return this.drop();
		// Where it lifted, with the last sample's pressure.
		if (e.type === "pointerup") {
			this.queue(d, e);
			d.queue[(d.queued - 1) * SAMPLE + 2] = -1;
		}
		d.ended = true;
		this.feed(d);
		if (!d.asking) this.finish();
	}

	private drop(): void {
		if (this.drawing) {
			this.drawing = null;
			this.live = null;
		}
		this.editing.drop();
		this.said = null;
		this.sculpture.revert();
		this.changed();
	}

	// -- taps ------------------------------------------------------------------------------

	private tap(x: number, y: number, more: boolean): void {
		const { sculpture } = this;
		if (this.making) return;
		const { eye } = this.host.look();
		const dir = this.host.ray(x, y);
		const hit = this.ground(eye, dir);
		if (this.looping && sculpture.tool === "draw") {
			if (hit) this.tie(hit.id, eye[1] + dir[1] * hit.t);
			return;
		}
		const shape = hit ? shapeOfRow(hit.id) : -1;
		const on = hit && sculpture.shapes[shape] ? { shape, at: add(eye, dir, hit.t) } : null;
		if (sculpture.tool === "edit")
			this.editing.tap(...this.onCanvas({ clientX: x, clientY: y }), more, on);
		else if (on) sculpture.choose(shape);
		sculpture.commit();
		this.changed();
	}

	/** Ties the style in hand round the shape, the Model or the part that `id`'s row is of, at the height `y`. */
	private tie(id: number, y: number): void {
		const { sculpture, built } = this;
		const style = sculpture.styleNow;
		const i = shapeOfRow(id);
		const round: Iterable<Standing> =
			i >= 0 && built[i]
				? built[i].pieces.list()
				: standingIn(this.host.scene(), this.host.around(id));
		const pts = loopRound(round, y, lieOff(style), 24);
		if (pts.length < 3) {
			this.say("There is nothing to tie round here.");
			return;
		}
		const middle = scaled(
			pts.reduce<Vec>((sum, q) => add(sum, q.p), [0, 0, 0]),
			1 / pts.length,
		);
		sculpture.commit();
		sculpture.add({
			type: "path",
			pts,
			closed: true,
			face: unit(sub(pts[0].p, middle)),
			s: style,
		});
		sculpture.commit();
		this.looping = false;
		this.changed();
	}

	private hover(at: Hover | null): void {
		const { tool } = this.sculpture;
		const pen = at?.pen && tool === "draw" && !this.looping ? at : null;
		const [x, y] = at ? this.onCanvas({ clientX: at.x, clientY: at.y }) : [0, 0];
		const edits = tool === "edit" && !this.making;
		const other = this.editing.over(at && edits ? { x, y, finger: at.pen } : null);
		if (!other && !pen && !this.hovered) return;
		this.hovered = pen;
		this.host.redraw();
	}

	// -- from the dock, the panel and the keys ------------------------------------------------

	/** One change, as a step. */
	act(change: (sculpture: Sculpture) => void): void {
		if (this.over || this.making) return;
		this.hands.cancel();
		this.sculpture.commit();
		change(this.sculpture);
		this.sculpture.commit();
		this.changed();
	}

	/** A change under way: no step until `settle`. */
	show(change: (sculpture: Sculpture) => void): void {
		if (this.over || this.making) return;
		change(this.sculpture);
		this.changed();
	}
	settle(): void {
		this.sculpture.commit();
		this.changed();
	}
	/** The change under way taken back. */
	revert(): void {
		this.sculpture.revert();
		this.changed();
	}

	/** The shape whose style the panel shows: the one picked, or as the next line will be. None for blocks. */
	styled(): Styled | null {
		const f = this.sculpture.picked;
		if (f) return f.type === "blocks" ? null : f;
		return { ...NEXT_LINE, s: this.sculpture.style };
	}

	/** Another style for it: a change under way, until `settle`. */
	restyle(change: (f: Styled) => Styled): void {
		const f = this.styled();
		if (!f || this.making) return;
		const { sculpture } = this;
		const next = change(f);
		if (sculpture.picked) sculpture.put(next);
		else if (next.type === "path") sculpture.style = tidyShape(next).s;
		this.changed();
	}

	collide(on: boolean): void {
		this.sculpture.collide = on;
		this.tell();
	}

	tool(tool: SculptTool): void {
		if (this.making) return;
		this.hands.cancel();
		this.sculpture.tool = tool;
		this.looping = false;
		this.editing.over(null);
		this.changed();
	}

	mode(mode: ArrangeMode): void {
		this.hands.cancel();
		this.sculpture.tool = "edit";
		this.sculpture.mode = mode;
		this.looping = false;
		this.editing.over(null);
		this.changed();
	}

	loop(on: boolean): void {
		if (on) this.tool("draw");
		this.looping = on;
		this.changed();
	}

	setPen(patch: Partial<PenChoice>, fingers = this.fingersDraw): void {
		this.pen = { ...this.pen, ...patch };
		this.fingersDraw = fingers;
		try {
			localStorage.setItem(PEN_KEY, JSON.stringify({ ...this.pen, fingers }));
		} catch {
			// Storage that refuses: it lasts as long as the page.
		}
		this.tell();
	}

	/** Every width of the path in hand times `by`: a step once the key is let go (`settle`). */
	wider(by: number): void {
		if (this.hands.busy || this.making) return;
		const { sculpture } = this;
		const s = widened(sculpture.styleNow, by);
		const f = sculpture.picked;
		if (f?.type === "path") sculpture.put({ ...f, s });
		else sculpture.style = s;
		this.changed();
		this.say(`Width ${Math.round(widest(s) * 100) / 100}`, 1500);
	}

	addRings(): void {
		const { target, eye, back } = this.host.look();
		const far = Math.max(1, -dot(sub(this.through ?? target, eye), back));
		// A quarter of what is seen there, and not a size nobody would choose.
		const size = between(Math.round((far * 0.25) / 8 / 0.25) * 0.25, 0.25, 8);
		const at = this.through ?? target;
		const grid = this.host.grid();
		this.act((s) => s.add(firstRings([at[0], grid ?? at[1] - 4 * size, at[2]], size)));
	}

	/** What is picked goes: points of an outline, rings, points of a line, or the whole shape. */
	remove(): void {
		const { picked, at } = this.sculpture;
		if (!picked) return;
		const without = withoutPicked(picked, at);
		if (typeof without === "string") return this.say(without);
		this.act((s) => {
			if (!without) s.remove();
			else if (s.put(without)) s.pickOut();
		});
	}

	/** Another shape for the one picked, as a step, and what of it is picked then. */
	replace(shape: FlowShape, at = this.sculpture.at): void {
		this.act((s) => {
			if (s.put(shape)) s.pickParts(partsIn(shape, at));
			else this.say("That is as far as it goes");
		});
	}

	/** What a tap picks, and whether what is near it follows, for a hand with no keys. */
	picks(patch: { several?: boolean; softly?: boolean }): void {
		Object.assign(this.sculpture, patch);
		this.changed();
	}

	/** Other parts of the shape picked. */
	pickParts(at: Parts): void {
		this.sculpture.pickParts(at);
		this.changed();
	}

	/** A copy of the shape picked, 2 studs along its own X, and picked. */
	duplicate(): void {
		const f = this.sculpture.picked;
		if (f) this.act((s) => s.add(moveShape(f, scaled(shapeAxes(f)[0], 2))));
	}

	/** The shape picked and its mirror image: across its pivot where that was put, else across what the camera looks at. */
	mirror(): void {
		const f = this.sculpture.picked;
		const about = f?.piv ? shapePivot(f) : this.host.look().target;
		if (f) this.act((s) => s.add(flipShape(f, about)));
	}

	step(which: "undo" | "redo"): void {
		if (this.making) return;
		// What is in hand is what is undone first.
		if (this.hands.cancel()) return this.changed();
		if (this.sculpture.step(which)) this.changed();
	}

	/** Esc: a line or a grip let go of, then Loop, then a step out of what is picked. False for none of them. */
	letGo(): boolean {
		if (this.hands.cancel()) return true;
		if (this.looping) this.loop(false);
		else if (this.sculpture.tool === "edit" && this.editing.out()) this.changed();
		else return false;
		return true;
	}

	close(): void {
		if (!this.making) this.host.over(false);
	}

	async make(): Promise<void> {
		if (this.over || this.making) return;
		this.hands.cancel();
		this.sculpture.commit();
		const { shapes, collide } = this.sculpture;
		if (shapes.length === 0) return;
		if (this.dirty) this.build();
		const counts = shapes.map((shape, i) => {
			if (previewed(shape) === shape) return this.built[i].pieces.wanted;
			const whole = new PieceWriter(16, SHAPES_MOST);
			writeShape(shape, whole);
			return whole.wanted;
		});
		const all = counts.reduce((sum, n) => sum + n, 0);
		if (all > SHAPES_MOST) {
			this.say(
				`That is ${all.toLocaleString("en-GB")} pieces. ${SHAPES_MOST.toLocaleString("en-GB")} is the most.`,
			);
			return;
		}
		this.making = true;
		this.tell();
		const made = await this.host.make({ shapes: [...shapes], counts, collide }).catch(() => false);
		if (made) {
			this.sculpture.empty();
			// The parts are in the view before the shapes go from it.
			if (!this.replaced && !this.over)
				await Promise.race([
					new Promise<void>((drawn) => {
						this.onReplaced = drawn;
					}),
					new Promise((late) => setTimeout(late, MADE_WAIT)),
				]);
		}
		this.making = false;
		if (this.over) return;
		if (made) this.host.over(this.replaced);
		else if (this.replaced) this.placeDrawn();
		this.replaced = false;
		this.tell();
	}
	/** The place was drawn again, without the shapes, while they were being made. */
	private replaced = false;
	private onReplaced: (() => void) | null = null;

	/** The pivot put in the middle of what is picked, or under the shape. */
	setPivot(at: "middle" | "foot"): void {
		const { picked: f, at: parts } = this.sculpture;
		if (parts.parts.length > 0) {
			this.sculpture.spot = null;
			return this.changed();
		}
		if (f) this.act((s) => s.put({ ...f, piv: at === "middle" ? undefined : shapeFoot(f) }));
	}

	/** Its handles among the tools' own; and under a pen held over the view, a ring as wide as its line would be. */
	draw3d(built: HandleBuilder): void {
		if (this.over || this.making) return;
		const { tool } = this.sculpture;
		if (tool === "edit") return this.editing.draw3d(built);
		const { hovered } = this;
		if (!hovered || this.drawing) return;
		const { eye, back, target } = this.host.look();
		const dir = this.host.ray(hovered.x, hovered.y);
		const met = this.ground(eye, dir);
		const at = met
			? add(add(eye, dir, met.t), met.normal, 0.05)
			: onPlane(eye, dir, this.through ?? target, back);
		if (!at) return;
		const k = Math.hypot(...sub(eye, at)) * 0.016 * this.host.gizmoSize();
		const { first, held } = shownGizmos();
		const wide = Math.max(widest(this.sculpture.styleNow) / 2, k * 0.6);
		built.ring(at, [...(met ? met.normal : back)], wide, k * 0.22, [...(met ? first : held)], 40);
	}
}

/** A mouse and a finger say a half, or 1, or nothing: only a pen's is its own. */
const pressureOf = (e: HandEvent): number =>
	e.pointerType === "pen" && Number.isFinite(e.pressure) ? e.pressure : 0;

/** `s` with every width times `by`, in what a width may be. */
export function widened(s: PathStyle, by: number): PathStyle {
	const to = (v: number) => Math.round(between(v * by, 0.05, 50) * 1000) / 1000;
	const width = s.curves?.width?.map((q) => ({
		...q,
		v: to(q.v),
		...(q.e ? { e: q.e * by } : {}),
	}));
	return {
		...s,
		w0: to(s.w0),
		w1: to(s.w1),
		w2: to(s.w2),
		...(width ? { curves: { ...s.curves, width } } : {}),
	};
}

/**
 * Pieces along its strands past which a shape is shown with fewer of them: a
 * hand must not wait for it. Three times what can be made, so that whatever
 * can be is shown whole.
 */
const SHOWN_MOST = 12_000;

/** `f` as it is shown while it is far too many pieces to be made: fewer strands of it. */
export function previewed(f: FlowShape): FlowShape {
	if (f.type !== "path") return f;
	const { s, pts } = f;
	let { locks } = s;
	let strands = s.strands ?? 1;
	if (locks * strands < 2) return f;
	let long = 0;
	for (let i = 1; i < pts.length; i++) long += Math.hypot(...sub(pts[i].p, pts[i - 1].p));
	const bead = s.shape === "bead";
	const about = () => {
		const step = bead ? Math.min(s.w0, s.w1) : s.piece * (1 - s.overlap);
		const each = Math.min(bead ? 4000 : 260, long / Math.max(0.03, step));
		if (strands < 2) return locks * each;
		const wound = 1.2 * Math.abs(s.wind ?? 2) * long;
		return locks * (strands + 1) * Math.max(each, Math.min(2000, wound));
	};
	while (about() > SHOWN_MOST && (locks > 1 || strands > 1)) {
		if (locks > 1) locks--;
		else strands--;
	}
	return locks === s.locks && strands === (s.strands ?? 1)
		? f
		: { ...f, s: { ...s, locks, strands } };
}

/** By a scene's kinds: what of the four a part is taken as. A corner wedge and a mesh are their boxes. */
const FORMS: Partial<Record<(typeof SCENE_KINDS)[number], FlowPiece["g"]>> = {
	wedge: 1,
	cylinder: 2,
	ball: 3,
};

/** The parts of `scene` whose rows are in `ids`, as a loop is tied round them. */
export function standingIn(scene: PlaceScene | null, ids: ReadonlySet<number>): Standing[] {
	const out: Standing[] = [];
	if (!scene) return out;
	for (const set of [scene.kinds, scene.translucent])
		for (const kind of SCENE_KINDS) {
			const { data, count } = set[kind];
			const words = new Uint32Array(data.buffer, data.byteOffset, data.length);
			for (let i = 0; i < count; i++) {
				const o = i * SCENE_STRIDE;
				if (!ids.has(words[o + 13])) continue;
				const axis = (a: number): Vec => [
					data[o + a * 3],
					data[o + a * 3 + 1],
					data[o + a * 3 + 2],
				];
				const long = [0, 1, 2].map((a) => Math.hypot(...axis(a)) || 1e-6);
				const [x, y, z] = [0, 1, 2].map((a) => scaled(axis(a), 1 / long[a]));
				out.push({
					p: [data[o + 9], data[o + 10], data[o + 11]],
					x,
					y,
					z,
					s: [long[0], long[1], long[2]],
					g: FORMS[kind] ?? 0,
				});
			}
		}
	return out;
}
