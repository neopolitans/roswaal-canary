/**
 * A drafting tool laid in the place: the sheet it lies on, the hand that moves
 * it, and the line that runs along it. What each tool is stands in
 * `core/sketches/drafting.ts`. It is never part of the sketch, nor of a
 * picture or an export.
 */

import {
	type At,
	type DraftKind,
	dragged,
	type Edge,
	edgeAt,
	type Hold,
	holdSaid,
	outOf,
	POSES,
	type Pose,
	pieceAt,
	type Run,
	runFrom,
	runPlaces,
	runSaid,
	runTo,
	sizeFor,
} from "../../../../core/sketches/drafting.js";
import { add, cross, dot, onPlane, sub, unit, type V3 } from "../shapes/strokes.js";

/** A flat in the place: a place on it, the ways to the right and up, as one looks at it, and out of it to the eye. */
export interface DraftSheet {
	o: V3;
	x: V3;
	y: V3;
	n: V3;
	/** Studs to a measure of the tool's. */
	size: number;
}
/** What is drawn of it over the view. */
export interface DraftSeen {
	kind: DraftKind;
	pose: Pose;
	sheet: DraftSheet;
	/** The edge a line begun here would run along. */
	lit: Edge | null;
	said: { at: V3; words: string } | null;
}
export interface DraftHost {
	eye(): V3;
	ray(x: number, y: number): V3;
	/** Where a place is on the page. */
	page(p: V3): readonly [number, number];
}

/** How near an edge a pencil is on it, and a finger, in pixels. */
const REACH = { pen: 15, touch: 26 };
/** Seen more edge on than this, there is no drawing on it. */
const EDGE_ON = 0.08;
/** How long its number stays once the hand has let go, in milliseconds. */
const STAYS = 1100;

export class Draft {
	kind: DraftKind | null = null;
	snap = true;
	private sheet: DraftSheet | null = null;
	private readonly poses: Record<DraftKind, Pose> = { ...POSES };
	private held: { hold: Hold; was: Pose; from: At } | null = null;
	private run: Run | null = null;
	private lit: Edge | null = null;
	private said: { at: V3; words: string; until: number } | null = null;

	constructor(private readonly host: DraftHost) {}

	get isOut(): boolean {
		return this.kind !== null && this.sheet !== null;
	}
	get isHeld(): boolean {
		return this.held !== null;
	}
	/** The flat a line along it lies on. */
	get plane(): DraftSheet | null {
		return this.sheet;
	}

	/** Lays `kind` on the flat through `o` that faces `n`, `high` studs of it in the view; its up is as near the view's `up` as can be. */
	lay(kind: DraftKind, flat: { o: V3; n: V3 }, up: V3, high: number): void {
		const toEye = sub(this.host.eye(), flat.o);
		const n = unit(dot(flat.n, toEye) < 0 ? [-flat.n[0], -flat.n[1], -flat.n[2]] : flat.n);
		const y = unit(add(up, n, -dot(up, n)));
		const x = unit(cross(y, n));
		this.sheet = { o: [...flat.o] as unknown as V3, x, y, n, size: sizeFor(high) };
		this.kind = kind;
		this.poses[kind] = { ...POSES[kind], slim: this.poses[kind].slim };
		this.lit = this.said = null;
	}
	/** Another tool on the sheet that is there: in the middle of where the last one was. */
	change(kind: DraftKind): void {
		if (kind === "square" && this.kind === kind)
			this.poses.square = { ...this.poses.square, slim: !this.poses.square.slim };
		this.kind = kind;
		this.lit = this.said = null;
	}
	away(): void {
		this.kind = null;
		this.held = this.run = this.lit = this.said = null;
	}

	private get pose(): Pose {
		return this.poses[this.kind as DraftKind];
	}
	/** Where a place of the page is on the sheet, and how far the hand reaches there; null off it. */
	private under(x: number, y: number, touch: boolean): { at: At; reach: number } | null {
		const { sheet, host } = this;
		if (!sheet) return null;
		const eye = host.eye();
		const ray = host.ray(x, y);
		if (Math.abs(dot(unit(ray), sheet.n)) < EDGE_ON) return null;
		const p = onPlane(eye, ray, sheet.o, sheet.n);
		if (!p) return null;
		const d = sub(p, sheet.o);
		const at: At = [dot(d, sheet.x) / sheet.size, dot(d, sheet.y) / sheet.size];
		const here = host.page(p);
		const wide = Math.max(
			...[sheet.x, sheet.y].map((way) => {
				const q = host.page(add(p, way, sheet.size));
				return Math.hypot(q[0] - here[0], q[1] - here[1]);
			}),
		);
		return { at, reach: (touch ? REACH.touch : REACH.pen) / Math.max(1e-3, wide) };
	}
	private world([u, v]: At): V3 {
		const { o, x, y, size } = this.sheet as DraftSheet;
		return add(add(o, x, u * size), y, v * size);
	}
	private say(at: At, words: string): void {
		this.said = words ? { at: this.world(at), words, until: Number.POSITIVE_INFINITY } : null;
	}

	/** A press there: "held" by a piece of the tool, "run" for a line along it, or null for neither. */
	press(x: number, y: number, touch: boolean): "held" | "run" | null {
		const { kind } = this;
		const here = kind && this.under(x, y, touch);
		if (!kind || !here) return null;
		const { at, reach } = here;
		const piece = pieceAt(kind, this.pose, at, reach);
		this.lit = null;
		if (piece && piece !== "draw") {
			this.held = { hold: piece, was: this.pose, from: at };
			return "held";
		}
		this.run = runFrom(kind, this.pose, at, reach, this.snap);
		return this.run && "run";
	}
	/** Whether a press there would take hold of it: a finger's drag moves the view anywhere else. */
	takes(x: number, y: number): boolean {
		const { kind } = this;
		const here = kind && this.under(x, y, true);
		const piece = here && pieceAt(kind, this.pose, here.at, here.reach);
		return !!piece && piece !== "draw";
	}

	/** The hand that holds it goes to a place of the page. */
	drag(x: number, y: number): void {
		const { kind, held, sheet } = this;
		const here = kind && held && sheet && this.under(x, y, false);
		if (!here) return;
		const pose = dragged(held.was, held.hold, held.from, here.at, this.snap);
		this.poses[kind] = pose;
		this.say(here.at, holdSaid(held.hold, pose, sheet.size));
	}
	/** The line along it with the hand there now: its places in the world. */
	along(x: number, y: number): V3[] | null {
		const { kind, sheet } = this;
		const here = kind && this.run && sheet && this.under(x, y, false);
		if (here && this.run) {
			this.run = runTo(kind, this.run, here.at, this.snap);
			// Its legs go round with it.
			if (kind === "compass") this.poses.compass = { ...this.run.t, a: this.run.t.a + this.run.to };
		}
		if (!kind || !this.run || !sheet) return null;
		const places = runPlaces(this.run);
		this.say(places[places.length - 1], runSaid(kind, this.run, sheet.size));
		return places.map((p) => this.world(p));
	}
	/** Whether the line along it has gone anywhere. */
	get ran(): boolean {
		return this.run !== null && this.run.from !== this.run.to;
	}
	/** The hand let go. */
	letGo(now = performance.now()): void {
		this.held = this.run = null;
		if (this.said) this.said.until = now + STAYS;
	}
	/** The pointer is over it, with nothing pressed. */
	hover(x: number, y: number): void {
		const { kind } = this;
		const here = kind && this.under(x, y, false);
		this.lit = null;
		if (!kind || !here || pieceAt(kind, this.pose, here.at, here.reach)) return;
		this.lit = edgeAt(kind, this.pose, here.at, here.reach)?.edge ?? null;
	}

	/** What there is to draw of it now, and whether its number is still to go. */
	seen(now = performance.now()): { what: DraftSeen; goes: boolean } | null {
		const { kind, sheet, said, lit } = this;
		if (!kind || !sheet) return null;
		if (said && now > said.until) this.said = null;
		return {
			what: { kind, pose: this.pose, sheet, lit, said: this.said },
			goes: this.said !== null && this.said.until !== Number.POSITIVE_INFINITY,
		};
	}
	/** Where the middle of it is, for the view to stand square to. */
	get middle(): V3 | null {
		return this.sheet && this.world(outOf(this.pose, [0, 0]));
	}
}
