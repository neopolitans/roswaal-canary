/**
 * The drafting tools laid in the place: the sheet each lies on, the hand and the
 * handles that move one, and the line that runs along it. What each tool is stands in
 * `core/sketches/drafting.ts`. It is never part of the sketch, nor of a
 * picture or an export.
 */

import { orientationOf, rotationOf } from "../../../../core/rbx/edit.js";
import {
	type At,
	type DraftKind,
	dragged,
	type Edge,
	edgeAt,
	edges,
	freePlace,
	type Hold,
	holdSaid,
	isAround,
	keysOf,
	type Marks,
	markAt,
	markedAs,
	outOf,
	POSES,
	type Pose,
	pieceAt,
	type Room,
	type Run,
	remarked,
	roomOf,
	runFrom,
	runPlaces,
	runSaid,
	runTo,
	sizeFor,
	startOf,
	swingOf,
} from "../../../../core/sketches/drafting.js";
import { meeting, offEdge, placeOf } from "../../../../core/sketches/goesOn.js";
import type { Paper } from "../../../../core/sketches/sketch.js";
import {
	drawGrips,
	type Grip,
	GripDrag,
	type GripLine,
	type GripView,
	gripAt,
	gripLines,
	sameGrip,
} from "../shapes/grips.js";
import type { Target } from "../shapes/picking.js";
import { add, cross, dot, onPlane, sub, unit, type V3 } from "../shapes/strokes.js";
import { handleReach } from "../viewport/handleDrag.js";
import type { HandleBuilder } from "../viewport/handles.js";
import {
	type DraftMode,
	draftGone,
	draftProbe,
	draftTarget,
	draftTurned,
	middleOf,
	placeOn,
} from "./draftHandles.js";
import { type Walls, wallsOf } from "./draftWalls.js";
import { type DraftWays, type Glass, keepWays, keptWays } from "./draftWays.js";

/** A flat in the place: a place on it, the ways to the right and up, as one looks at it, and out of it to the eye. */
export interface DraftSheet {
	o: V3;
	x: V3;
	y: V3;
	n: V3;
	/** Studs to a measure of the tool's. */
	size: number;
}
/** What is drawn of one over the view. */
export interface DraftSeen {
	kind: DraftKind;
	pose: Pose;
	sheet: DraftSheet;
	/** The edge a line begun here would run along. */
	lit: Edge | null;
	/** The grip the hand is on. */
	grip: Hold | null;
	/** It is in hand, or under it: it shows all its grips, and not only that to move it by. */
	near: boolean;
	/** Another tool than a pencil is in hand: it is only there. */
	idle: boolean;
	/** Where a line begun here would begin. */
	start: V3 | null;
	glass: Glass;
	said: { at: V3; words: string } | null;
	/** Where the handles are before it, for it to leave them free. */
	free: readonly GripLine[];
	/** What of its edges is inside something, or behind it. */
	walls: Walls;
}
export interface DraftHost {
	eye(): V3;
	ray(x: number, y: number): V3;
	/** Where a place is on the page. */
	page(p: V3): readonly [number, number];
	/** The part of the page that is free for them: its left, its top, its right and its foot. */
	room?(): readonly [number, number, number, number] | null;
	/** The ends and corners of what is drawn, which tools and lines are drawn to: none, where lines are not to join. */
	marks?(): readonly V3[];
	/** The view as its handles stand in it, a point of the page from its corner, and the snaps. */
	view?(): GripView | null;
	corner?(x: number, y: number): [number, number];
	/** The place under a point of the page, as it is this moment; null for the sky. */
	met?(x: number, y: number): V3 | null;
	snaps?(): { move: number; rotate: number };
}
/** All of them as they lie, to go back to. */
export interface DraftStep {
	kind: DraftKind | null;
	out: readonly DraftKind[];
	sheets: Readonly<Partial<Record<DraftKind, DraftSheet>>>;
	poses: Readonly<Record<DraftKind, Pose>>;
}

/** How near an edge a pencil is on it, and a finger, in pixels. */
const REACH = { pen: 15, touch: 26, handle: 13 };
/**
 * A line that goes on, in pixels of the hand's way. Which edge it is on is said
 * by the way the hand goes, and little by how near it is: the hand is over the
 * drawing, and cannot be seen past (May, 30 Dec 2026). `heads`: the way is told
 * from so much of it. `far`: so far off an edge counts as much as going square
 * to it does `turn` times. `stays`: so much more it takes to leave the one it is
 * on, for `after`. `on`: on another tool only so near. `left`: past this, and
 * going away, it is the hand's own. `meets`: edges meet no further off than so.
 */
const GOES = {
	...{ heads: 26, far: 100, turn: 1.5, stays: 0.35, after: 9 },
	...{ on: 14, off: 20, left: 150, meets: 320 },
};
/** Going along an edge, or away from it: how much of the way is along. */
const ALONG = 0.8;
/** The compass, by its pencil, goes over to an edge as it always did: near its circle. */
const ROUND_ON = { off: 8, on: 12, meets: 110 };
const ALL_ROUND = Math.PI * 2;
/** How near a corner a line that goes round it has a place, in the tool's measure. */
const CORNER = 0.05;
/** Seen more edge on than this, there is no drawing on it. */
const EDGE_ON = 0.08;
/** How long its number stays once the hand has let go, in milliseconds. */
const STAYS = 1100;
/** A mark is on the sheet where it is no further off it than this, in measures. */
const ON_SHEET = 0.35;
/** Half of what is seen at a stud's distance, as the view is at first. */
const SEEN = Math.tan((35 * Math.PI) / 180);
/** How near a tool comes to the eye, and how far off it goes, studs. */
const [NEAREST, FURTHEST] = [0.5, 20000];
/** More marks than this are not looked through at each move of the hand. */
const LOOKED = 6000;

/** Another edge the hand has come to: how far along it, how far off in pixels, and how much of its sheet a pixel is. */
interface NextEdge {
	kind: DraftKind;
	at: number;
	edge: Edge;
	s: number;
	off: number;
	pixel: number;
}
/** Places of an edge nearer each other than so many pixels are not both looked at, nor more than so many of one; and it is done again no sooner than so many milliseconds on, or so many times as long as it took. */
const WALLS = { apart: 7, most: 72, every: 40, rests: 12 };
const NO_WALLS: Walls = { hidden: [], through: [] };
const sameEdge = (a: Edge, b: Edge): boolean => JSON.stringify(a) === JSON.stringify(b);

export class Draft {
	/** The one in hand: of those that are out, the one touched last. */
	kind: DraftKind | null = null;
	out: DraftKind[] = [];
	ways: DraftWays = keptWays();
	/** What each lies on. One that is laid beside another begins on that one's, and is on its own once it is moved. */
	private sheets: Partial<Record<DraftKind, DraftSheet>> = {};
	private readonly poses: Record<DraftKind, Pose> = { ...POSES };
	/** That of the one in hand. */
	private get sheet(): DraftSheet | null {
		return (this.kind && this.sheets[this.kind]) ?? null;
	}
	private set sheet(to: DraftSheet) {
		if (this.kind) this.sheets[this.kind] = to;
	}
	private held: {
		hold: Hold;
		was: Pose;
		from: At;
		/** The sheet as it was. */
		sheet: DraftSheet;
		/** By a handle, and not by a piece of its own. */
		by: { grip: Grip; drag: GripDrag; target: Target; mode: DraftMode } | null;
		/** It is a drag within its sheet, by its middle: laid on what is drawn there. */
		flat: boolean;
	} | null = null;
	/** The handle under the hand. */
	private hot: Grip | null = null;
	private run: Run | null = null;
	/** The line that goes on: what of it is done, on the first tool's sheet, and what the hand has drawn of its own since the last edge. */
	private way: {
		first: DraftSheet;
		touch: boolean;
		/** Which edge of the one in hand it is on. */
		at: number;
		done: V3[];
		/** The hand is turning off its edge: where on that it began to, and its way since. */
		turns: { to: number; trail: V3[] } | null;
		/** Between edges. */
		free: V3[] | null;
		/** Where on the page the hand was of late, and the edge it seems to go along now, for so far. */
		hand: (readonly [number, number])[];
		leans: { at: number; gone: number } | null;
	} | null = null;
	private over: { kind: DraftKind; lit: Edge | null; grip: Hold | null } | null = null;
	private start: At | null = null;
	/** The same, where that is a mark that is not on the sheet. */
	private startOff: V3 | null = null;
	private said: { at: V3; words: string; until: number } | null = null;
	/** The marks that are on each sheet, and of what they were found. */
	private marked = new WeakMap<DraftSheet, { of: readonly V3[]; at: Marks }>();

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
	/** Whether any of it goes by steps. */
	get snap(): boolean {
		const { move, turn, curve, line } = this.ways;
		return move || turn > 0 || curve > 0 || line;
	}
	/** By how many degrees a curve goes. `other`: by whole ones where it goes by more, and by 15 where it goes freely. */
	private curveBy(other = false): number {
		const { curve } = this.ways;
		return !other ? curve : curve > 1 ? 1 : curve > 0 ? 0 : 15;
	}
	/** The compass's arm: how far round it stands, in degrees, and how far it is open, in studs. */
	get arm(): { at: number; open: number } {
		const { a, r, big } = this.poses.compass;
		const at = Math.round((a * 1800) / Math.PI) / 10;
		const open = r * big * (this.sheets.compass?.size ?? 1);
		return { at: (at + 360) % 360, open: Math.round(open * 1000) / 1000 };
	}
	armAt(degrees: number): void {
		this.poses.compass = { ...this.poses.compass, a: (degrees * Math.PI) / 180 };
		this.clear();
	}
	openTo(studs: number): void {
		const { compass } = this.poses;
		const r = studs / (compass.big * (this.sheets.compass?.size ?? 1));
		this.poses.compass = { ...compass, r: Math.max(0.5, Math.min(60, r)) };
		this.clear();
	}
	/** As it was, for a line along it to be undone with what that did to the arm. */
	get compass(): Pose | null {
		return this.out.includes("compass") ? this.poses.compass : null;
	}
	set compass(to: Pose | null) {
		if (to && this.out.includes("compass")) this.poses.compass = to;
	}
	set(ways: Partial<DraftWays>): void {
		this.ways = { ...this.ways, ...ways };
		keepWays(this.ways);
	}

	/** Lays `kind` on the flat through `o` that faces `n`, `high` studs of it in the view; its up is as near the view's `up` as can be. */
	lay(kind: DraftKind, flat: { o: V3; n: V3 }, up: V3, high: number, as?: Partial<Pose>): void {
		this.kind = kind;
		this.sheet = this.sheetOf(flat, up, sizeFor(high));
		this.out = this.ways.single ? [kind] : [...this.out.filter((one) => one !== kind), kind];
		this.put(kind, [0, 0], as);
		this.clear();
	}
	/** The one in hand laid there anew, as long and as far open as it is. */
	bring(flat: { o: V3; n: V3 }, up: V3, high: number): void {
		if (!this.kind) return;
		const { long, high: tall, r, ray, swing } = this.pose;
		this.lay(this.kind, flat, up, high, { long, high: tall, r, ray, swing });
	}
	private sheetOf(flat: { o: V3; n: V3 }, up: V3, size: number): DraftSheet {
		const toEye = sub(this.host.eye(), flat.o);
		const n = unit(dot(flat.n, toEye) < 0 ? [-flat.n[0], -flat.n[1], -flat.n[2]] : flat.n);
		const y = unit(add(up, n, -dot(up, n)));
		const x = unit(cross(y, n));
		return { o: [...flat.o] as unknown as V3, x, y, n, size };
	}
	/** Where the one in hand is, about which its sheet is turned. */
	get place(): V3 | null {
		return this.isOut ? this.world([this.pose.x, this.pose.y]) : null;
	}
	/** The sheet turned to face `n`, about where the one in hand is: it stays where it is. */
	reface(n: V3, up: V3): void {
		const { sheet, place } = this;
		if (!sheet || !place) return;
		this.about(place);
		this.sheet = this.sheetOf({ o: place, n }, up, sheet.size);
		this.clear();
	}
	/** The sheet's own middle put where `p` of it is. */
	private about(p: V3): void {
		const { sheet } = this;
		if (!sheet) return;
		const d = sub(p, sheet.o);
		const [x, y] = [dot(d, sheet.x) / sheet.size, dot(d, sheet.y) / sheet.size];
		const { kind, pose } = this;
		if (kind) this.poses[kind] = { ...pose, x: pose.x - x, y: pose.y - y };
		this.sheet = { ...sheet, o: p };
	}
	/** One as it is at first, about a place of the sheet. */
	private put(kind: DraftKind, [x, y]: At, as?: Partial<Pose>): void {
		const first = POSES[kind];
		const by = (v: number) => Math.round(v * 2) / 2;
		const { slim, full } = this.poses[kind];
		const own = { ...first, slim, full, ...as, x: first.x + by(x), y: first.y + by(y) };
		// On none of those that are out.
		const there = this.out.filter((one) => one !== kind).flatMap((one) => this.roomOn(kind, one));
		this.poses[kind] = freePlace(kind, own, there, this.viewed(), this.sheet?.size);
	}
	/** The room `other` takes on the sheet of `kind`, as one sees it now. */
	private roomOn(kind: DraftKind, other: DraftKind): Room[] {
		const rooms = roomOf(other, this.poses[other]);
		const on = this.sheets[other];
		if (on === this.sheets[kind]) return rooms;
		return rooms.flatMap(([x0, y0, x1, y1]) => {
			const at: (At | undefined)[] = [
				[x0, y0],
				[x1, y0],
				[x1, y1],
				[x0, y1],
			].map((p) => {
				const [x, y] = this.host.page(this.world(p as unknown as At, on));
				return this.under(x, y, false, kind)?.at;
			});
			if (at.some((one) => !one?.every(Number.isFinite))) return [];
			const [us, vs] = [0, 1].map((k) => at.map((one) => (one as At)[k]));
			return [[Math.min(...us), Math.min(...vs), Math.max(...us), Math.max(...vs)] as Room];
		});
	}
	private clear(): void {
		this.over = this.start = this.startOff = this.said = this.hot = null;
	}
	/**
	 * One more tool beside the one in hand: on its sheet, however that leans,
	 * turned as it is and as large, where the nearest room is. From wherever one
	 * looks: that one was put there with care (May, 30 Dec 2026).
	 */
	layBeside(kind: DraftKind): void {
		const { sheet, kind: last } = this;
		if (!sheet || !last) return;
		const { x, y, a, big } = this.poses[last];
		const first = POSES[kind];
		// In measures of its own size: the room looked through is as large as the tools are.
		const own = { ...first, x: x / big + 1, y: y / big, a: kind === "compass" ? first.a : a };
		const there = this.out
			.filter((one) => one !== kind && this.sheets[one] === sheet)
			.flatMap((one) => roomOf(one, this.poses[one]))
			.map((room) => room.map((v) => v / big) as unknown as Room);
		const at = freePlace(kind, own, there, null);
		this.poses[kind] = { ...at, x: at.x * big, y: at.y * big, big };
		this.kind = kind;
		this.sheet = sheet;
		this.out = this.ways.single ? [kind] : [...this.out.filter((one) => one !== kind), kind];
		this.clear();
	}
	/** One that is out is the one in hand. */
	take(kind: DraftKind): void {
		if (this.out.includes(kind)) this.kind = kind;
	}
	/** One is put away, and those beside it stay; without one, all of them. */
	away(kind?: DraftKind): void {
		// Each is its first form when it is next taken.
		for (const one of kind ? [kind] : this.out)
			this.poses[one] = { ...this.poses[one], slim: false, full: false };
		this.out = kind ? this.out.filter((one) => one !== kind) : [];
		this.kind = this.out.at(-1) ?? null;
		this.held = this.run = this.way = null;
		this.clear();
	}
	/** Whether one that has a second form has that: the right angle of 30 and 60 degrees, the protractor all the way round. */
	isSecond(kind: DraftKind): boolean {
		const { slim, full } = this.poses[kind];
		return kind === "square" ? slim : kind === "protractor" ? full : true;
	}
	/** One that is out is its other form. */
	flip(kind: DraftKind): void {
		const pose = this.poses[kind];
		const ray = pose.full && pose.ray > Math.PI ? pose.ray - Math.PI : pose.ray;
		this.poses[kind] =
			kind === "square" ? { ...pose, slim: !pose.slim } : { ...pose, full: !pose.full, ray };
		this.kind = kind;
		this.clear();
	}
	/** The one in hand's own turn in the place, in degrees about X, Y and Z, as a part's Orientation is. */
	get turned(): readonly [number, number, number] | null {
		const { target } = this;
		if (!target) return null;
		const [x, y, n] = target.own;
		const at = orientationOf([x[0], y[0], n[0], x[1], y[1], n[1], x[2], y[2], n[2]]);
		return at.map((v) => Math.round(v * 1000) / 1000 + 0) as [number, number, number];
	}
	/** Turned so, on the spot: about its middle. Within its sheet it is its own degrees that change. */
	turnTo(to: readonly [number, number, number]): void {
		const { kind, target, sheet } = this;
		if (!kind || !target || !sheet) return;
		const r = rotationOf(to);
		const own = [0, 1, 2].map((i): V3 => [r[i], r[3 + i], r[6 + i]]);
		const turn = { target, grip: { kind: "ring", axis: this.isLevelWith(own[2]) ? 2 : 0 } as Grip };
		const { pose } = this;
		const gone = draftTurned(kind, { pose, sheet }, turn, own, middleOf(kind, pose));
		this.poses[kind] = gone.pose;
		this.sheet = gone.sheet;
	}
	private isLevelWith(n: V3): boolean {
		return !!this.sheet && dot(this.sheet.n, n) > 1 - 1e-9;
	}
	/** Its sheet round the middle of the one in hand, `high` marks of it each way: for the camera to go square before it. */
	sheetRound(high: number): Paper | null {
		const { kind, sheet, pose } = this;
		if (!kind || !sheet) return null;
		const long = high * sheet.size * pose.big;
		const at = placeOn(sheet, middleOf(kind, pose));
		const [right, up] = [sheet.x, sheet.y].map((v): [number, number, number] => [v[0], v[1], v[2]]);
		return { at: [at[0], at[1], at[2]], right, up, size: [long, long], solid: 0 };
	}
	/** The arm's rulers at an angle to each other, in degrees: the second goes, and the first stays. */
	swingTo(degrees: number): void {
		const swing = swingOf((degrees * Math.PI) / 180);
		this.poses.arm = { ...this.poses.arm, swing };
	}
	get swing(): number {
		return Math.round((this.poses.arm.swing * 180) / Math.PI);
	}
	/** Finer numbers on the one in hand, or coarser. */
	resize(by: 1 | -1): void {
		const { sheet, kind } = this;
		if (!sheet || !kind) return;
		this.poses[kind] = remarked(this.pose, sheet.size, by);
		this.clear();
	}
	/** A mark of the one in hand is so many studs, and it as long as it was. */
	markAs(studs: number): void {
		const { sheet, kind } = this;
		if (!sheet || !kind) return;
		this.poses[kind] = markedAs(this.pose, sheet.size, studs);
		this.clear();
	}
	/** Studs to a mark of the one in hand. */
	get mark(): number {
		return this.isOut ? (this.sheet?.size ?? 1) * this.pose.big : 1;
	}
	/** How far off it is, studs. */
	get distance(): number {
		const { place } = this;
		return place ? Math.hypot(...sub(place, this.host.eye())) : 0;
	}
	/**
	 * The one in hand so many times as far off, along the way one looks at it.
	 * With no perspective the eye is far behind all there is: how far off a
	 * thing is, is then by how much of the place is seen round it.
	 */
	push(times: number): void {
		const { sheet, place } = this;
		if (!sheet || !place) return;
		const way = sub(place, this.host.eye());
		const deep = Math.hypot(...way);
		const tan = this.host.view?.()?.shot.tan ?? SEEN;
		const isFlat = tan < SEEN / 8;
		const now = isFlat ? (deep * tan) / SEEN : deep;
		const to = Math.max(NEAREST, Math.min(FURTHEST, now * times));
		this.sheet = { ...sheet, o: add(sheet.o, way, (to - now) / deep) };
		this.start = this.startOff = null;
		const round = (v: number) => Math.round(v * 10) / 10;
		const words = isFlat
			? `${round(Math.abs(to - now))} studs ${to < now ? "nearer" : "further"}`
			: `${round(to)} studs away`;
		this.say([this.pose.x, this.pose.y], words);
	}

	/** All of it as it is now; and back to how it was. */
	step(): DraftStep {
		const { kind, out, sheets, poses } = this;
		return { kind, out: [...out], sheets: { ...sheets }, poses: { ...poses } };
	}
	goTo({ kind, out, sheets, poses }: DraftStep): void {
		this.held = this.run = this.way = null;
		this.kind = kind;
		this.out = [...out];
		this.sheets = { ...sheets };
		Object.assign(this.poses, poses);
		this.clear();
	}
	/** Whether it lies otherwise than it did at `step`. */
	isMoved(step: DraftStep): boolean {
		return this.out.some(
			(one) => this.sheets[one] !== step.sheets[one] || this.poses[one] !== step.poses[one],
		);
	}

	private get pose(): Pose {
		return this.poses[this.kind as DraftKind];
	}
	/** Those that are out, the one in hand first. */
	private get all(): DraftKind[] {
		return this.kind ? [this.kind, ...this.out.filter((one) => one !== this.kind)] : [];
	}
	/** What of the sheet is in the view, clear of the bars round it; null where not all of the view is on it. */
	private viewed(): readonly [number, number, number, number] | null {
		const page = this.host.room?.();
		if (!page) return null;
		const [left, top, right, foot] = page;
		const at = [
			[left, top],
			[right, top],
			[right, foot],
			[left, foot],
		].map(([x, y]) => this.under(x, y, false)?.at);
		if (at.some((one) => !one)) return null;
		const [us, vs] = [0, 1].map((k) => at.map((one) => (one as At)[k]));
		return [Math.min(...us), Math.min(...vs), Math.max(...us), Math.max(...vs)];
	}
	/** Where a place of the page is on the sheet of `kind`, and how far the hand reaches there; null off it. */
	private under(
		x: number,
		y: number,
		touch: boolean,
		kind = this.kind,
	): { at: At; reach: number } | null {
		const { host } = this;
		const sheet = kind && this.sheets[kind];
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
	private world([u, v]: At, on = this.sheet): V3 {
		const { o, x, y, size } = on as DraftSheet;
		return add(add(o, x, u * size), y, v * size);
	}
	private say(at: At, words: string): void {
		this.saidAt(this.world(at), words);
	}
	private saidAt(at: V3, words: string): void {
		this.said = words ? { at, words, until: Number.POSITIVE_INFINITY } : null;
	}
	/** The marks there are on a sheet. */
	private marksOn(sheet: DraftSheet | null | undefined): Marks {
		const of = this.host.marks?.() ?? [];
		if (!sheet || of.length === 0) return [];
		const had = this.marked.get(sheet);
		if (had?.of === of) return had.at;
		const at: At[] = [];
		for (const p of of) {
			const d = sub(p, sheet.o);
			if (Math.abs(dot(d, sheet.n)) < ON_SHEET * sheet.size)
				at.push([dot(d, sheet.x) / sheet.size, dot(d, sheet.y) / sheet.size]);
		}
		this.marked.set(sheet, { of, at });
		return at;
	}
	private get marks(): Marks {
		return this.marksOn(this.sheet);
	}

	/** The mark nearest to a place of the page that is not on the sheet. */
	private markOff(x: number, y: number, near: number): V3 | null {
		const { sheet, host } = this;
		const all = host.marks?.() ?? [];
		if (!sheet || all.length > LOOKED) return null;
		let best: V3 | null = null;
		let least = near;
		for (const p of all) {
			if (Math.abs(dot(sub(p, sheet.o), sheet.n)) < ON_SHEET * sheet.size) continue;
			if (dot(sub(p, host.eye()), host.ray(x, y)) <= 0) continue;
			const [u, v] = host.page(p);
			const off = Math.hypot(u - x, v - y);
			if (off < least) [best, least] = [p, off];
		}
		return best;
	}
	/** A press there: "held" by a piece of a tool, "run" for a line along one, "mark" for one of the hand's own that begins on a mark, or null for none of them. `other`: by steps where it goes freely, and freely where it goes by steps. */
	press(x: number, y: number, touch: boolean, other = false): "held" | "run" | "mark" | null {
		this.over = this.start = this.startOff = this.hot = null;
		if (this.takeHandle(x, y, touch)) return "held";
		for (const kind of this.all) {
			const here = this.under(x, y, touch, kind);
			const sheet = this.sheets[kind];
			if (!here || !sheet) continue;
			const { at, reach } = here;
			const pose = this.poses[kind];
			const piece = pieceAt(kind, pose, at, reach);
			if (piece && piece !== "draw") {
				this.kind = kind;
				this.held = { hold: piece, was: pose, from: at, sheet, by: null, flat: true };
				return "held";
			}
			const marks = this.marksOn(sheet);
			const run = runFrom(
				...([kind, pose, at, reach, this.ways.line !== other, marks] as const),
				this.curveBy(other),
			);
			if (!run) continue;
			this.kind = kind;
			this.run = run;
			this.way = {
				...{ first: sheet, touch, at: 0, done: [], turns: null, free: null },
				...{ hand: [[x, y]], leans: null },
			};
			return "run";
		}
		const here = this.under(x, y, touch);
		if (!here) return null;
		this.startOn = this.sheet;
		this.start = markAt(this.marks, here.at, here.reach);
		if (!this.start) this.startOff = this.markOff(x, y, touch ? REACH.touch : REACH.pen);
		return this.start || this.startOff ? "mark" : null;
	}
	/** The sheet that is on. */
	private startOn: DraftSheet | null = null;
	/** Where a line begins that begins on a mark. */
	get begins(): V3 | null {
		return this.start ? this.world(this.start, this.startOn ?? this.sheet) : this.startOff;
	}
	/** Whether a press there would take hold of one: a finger's drag moves the view anywhere else. */
	takes(x: number, y: number): boolean {
		if (this.handleUnder(x, y, true)) return true;
		return this.all.some((kind) => {
			const here = this.under(x, y, true, kind);
			const piece = here && pieceAt(kind, this.poses[kind], here.at, here.reach);
			return !!piece && piece !== "draw";
		});
	}

	// -- its handles: see draftHandles.ts --------------------------------------------------------

	/** Those it has, null for none: they are out of the way while a line is drawn, or a piece of it pulled. */
	private get mode(): DraftMode | null {
		const { handles } = this.ways;
		const { held } = this;
		const isLaid = held && (held.by || held.hold === "move" || held.hold === "turn");
		const isBusy = this.way !== null || (held !== null && !isLaid);
		return handles === "none" || isBusy || !this.isOut ? null : handles;
	}
	get hasHandles(): boolean {
		return this.mode !== null;
	}
	private get target(): Target | null {
		const { kind, sheet } = this;
		return kind && sheet && draftTarget(kind, this.pose, sheet);
	}
	private handleUnder(x: number, y: number, touch: boolean): Grip | null {
		const { mode, target, host, kind } = this;
		const view = mode && host.view?.();
		if (!mode || !target || !view || !kind || !host.corner) return null;
		// What it has of its own for the hand comes first: the end of a ruler, the pencil of a compass.
		const here = this.under(x, y, touch);
		const piece = here && pieceAt(kind, this.pose, here.at, here.reach);
		if (piece && piece !== "move" && piece !== "turn") return null;
		const reach = Math.max(handleReach(touch, view.scale), touch ? 0 : REACH.handle);
		return gripAt(target, mode, view, host.corner(x, y), reach);
	}
	private takeHandle(x: number, y: number, touch: boolean): boolean {
		const { mode, target, host, sheet } = this;
		const grip = this.handleUnder(x, y, touch);
		const view = host.view?.();
		if (!grip || !mode || !target || !sheet || !view || !host.corner) return false;
		const [u, v] = host.corner(x, y);
		const taken = { shape: draftProbe(target), target, mode, reach: 0 };
		const drag = new GripDrag(grip, taken, view, { x: u, y: v, ray: host.ray(x, y) });
		const here = this.under(x, y, touch);
		this.held = {
			...{ hold: "move", was: this.pose, from: here?.at ?? [0, 0], sheet },
			by: { grip, drag, target, mode },
			flat: mode === "move" && grip.kind === "middle" && here !== null,
		};
		return true;
	}
	/** The hand that holds a handle is at a place of the page. */
	private byHandle(x: number, y: number, other: boolean): void {
		const { held, host, kind } = this;
		if (!held?.by || !kind || !host.corner) return;
		const { drag, mode } = held.by;
		const [u, v] = host.corner(x, y);
		const free = { move: 0, rotate: 0 };
		// Turned by what is asked for these tools; moved as everything else is.
		const steps = other ? free : { move: host.snaps?.().move ?? 0, rotate: this.ways.turn };
		const to = drag.to({ x: u, y: v, ray: host.ray(x, y) }, steps);
		// The marks say plain numbers, unless one asks for any size at all.
		const own = to && draftGone(kind, { pose: held.was, sheet: held.sheet }, held.by, to, !other);
		if (!own) return;
		this.sheet = own.sheet;
		this.poses[kind] = own.pose;
		const now = this.target;
		if (now) this.saidAt(now.at, mode === "move" ? "" : own.said);
	}
	/** Its handles, into the view. */
	draw3d(built: HandleBuilder): void {
		const { mode, target, held } = this;
		const view = this.host.view?.();
		if (!mode || !target || !view) return;
		const hot = held?.by?.grip ?? this.hot;
		// The tool is before all there is, and so are they.
		built.onTop = true;
		drawGrips(built, this.stood(target), mode, view, { hot, held: !!held?.by });
	}
	/** While one is turned or sized its handles stay as they were, for the hand that holds one. */
	private stood(target: Target): Target {
		const { held } = this;
		if (held?.by?.mode === "size") return held.by.target;
		return held?.by?.mode === "turn" ? { ...held.by.target, at: target.at } : target;
	}

	/** The hand that holds it goes to a place of the page. */
	drag(x: number, y: number, other = false): void {
		const { kind, held, ways } = this;
		if (!kind || !held) return;
		// Each time from how it lay: what the hand did on the way there is nothing to it.
		const { sheet } = held;
		this.sheet = sheet;
		this.poses[kind] = held.was;
		if (!held.flat) return this.byHandle(x, y, other);
		const here = this.under(x, y, false);
		if (!here) return;
		const turns = held.hold === "turn" || held.hold === "ray" || held.hold.startsWith("swing");
		const steps = held.hold === "move" ? ways.move : ways.line;
		// Held the other way: freely where it goes by steps, and by steps where it goes freely.
		const snap = turns ? (other ? (ways.turn ? 0 : 15) : ways.turn) : steps !== other;
		const curve = this.curveBy(other);
		const to = { kind, marks: this.marks, reach: here.reach, size: sheet.size, curve };
		const pose = dragged(held.was, held.hold, held.from, here.at, snap, to);
		this.poses[kind] = pose;
		if (held.hold === "move") this.reachOut(kind);
		this.say(here.at, holdSaid(held.hold, pose, sheet.size));
	}
	/** A corner or an end of it that is before a mark goes there, and all its sheet with it: nearer or further off, as that is. */
	private reachOut(kind: DraftKind): void {
		const { sheet, host } = this;
		if (!sheet) return;
		const pose = this.poses[kind];
		for (const key of keysOf(kind, pose)) {
			const at = outOf(pose, key);
			const [x, y] = host.page(this.world(at));
			const mark = this.markOff(x, y, REACH.pen);
			if (!mark) continue;
			const d = sub(mark, sheet.o);
			this.sheet = { ...sheet, o: add(sheet.o, sheet.n, dot(d, sheet.n)) };
			const to: At = [dot(d, sheet.x) / sheet.size, dot(d, sheet.y) / sheet.size];
			this.poses[kind] = { ...pose, x: pose.x + to[0] - at[0], y: pose.y + to[1] - at[1] };
			return;
		}
	}
	/** The line along it with the hand there now: its places in the world. */
	along(x: number, y: number, other = false, least?: number): V3[] | null {
		this.goOn(x, y);
		const { kind, sheet, way } = this;
		const here = kind && this.run && sheet && this.under(x, y, false);
		if (here && this.run) {
			this.run = runTo(
				...([kind, this.run, here.at, this.ways.line !== other] as const),
				...([this.marks, here.reach, this.curveBy(other)] as const),
			);
			// Its legs go round with it.
			if (kind === "compass") this.poses.compass = { ...this.run.t, a: this.run.t.a + this.run.to };
		}
		if (!kind || !sheet || !way) return null;
		if (!this.run) {
			this.said = null;
			return [...way.done, ...(way.free ?? [])];
		}
		const places = runPlaces(this.run, least);
		this.say(places[places.length - 1], runSaid(kind, this.run, sheet.size));
		// One edge alone is as it always was.
		if (way.done.length === 0) return places.map((p) => this.world(p));
		return [...way.done, ...this.legOf(this.run, least)];
	}

	// -- a line that goes on: see goesOn.ts ------------------------------------------------------

	/** All there is of one to draw along; the compass's is its circle. */
	private edgesOf(kind: DraftKind): Edge[] {
		return kind === "compass" ? [{ round: this.poses.compass.r }] : edges(kind, this.poses[kind]);
	}
	/** Places of another tool's sheet where they are seen on the first one's: the line is on one flat. */
	private laidFlat(places: V3[]): V3[] {
		const { way, sheet, host } = this;
		if (!way || sheet === way.first) return places;
		const { o, n } = way.first;
		return places.map((p) => onPlane(host.eye(), host.ray(...host.page(p)), o, n) ?? p);
	}
	/** The edge nearest to the hand but for the one it is on, near enough to be meant. */
	private nextEdge(x: number, y: number, most: number, others = false): NextEdge | null {
		const { way, run } = this;
		if (!way) return null;
		let best: NextEdge | null = null;
		for (const kind of this.all) {
			if (others && kind === this.kind) continue;
			const here = this.under(x, y, way.touch, kind);
			if (!here) continue;
			const pixel = here.reach / (way.touch ? REACH.touch : REACH.pen);
			for (const [at, edge] of this.edgesOf(kind).entries()) {
				if (run && kind === this.kind && at === way.at) continue;
				const { s, off } = offEdge(edge, this.poses[kind], here.at);
				if (off / pixel < Math.min(most, best?.off ?? most))
					best = { kind, at, edge, s, off: off / pixel, pixel };
			}
		}
		return best;
	}
	/** The way the hand goes on the page, 1 long, and how far it went just now; no way until it has gone a little. */
	private heads(x: number, y: number): { way: At | null; gone: number } {
		const { hand } = this.way ?? { hand: [] as (readonly [number, number])[] };
		const last = hand.at(-1) ?? [x, y];
		const gone = Math.hypot(x - last[0], y - last[1]);
		if (gone > 0) hand.push([x, y]);
		let from = hand.length - 1;
		const far = (i: number) => Math.hypot(x - hand[i][0], y - hand[i][1]);
		while (from > 0 && far(from) < GOES.heads) from--;
		hand.splice(0, Math.max(0, from));
		const long = far(0);
		return {
			way: long < GOES.heads * 0.8 ? null : [(x - hand[0][0]) / long, (y - hand[0][1]) / long],
			gone,
		};
	}
	/** How much of a way over the page is along an edge of the one in hand, there: 1 for all of it. */
	private isAlong(edge: Edge, t: Pose, s: number, way: At): number {
		const by = "round" in edge ? 0.02 : 0.1;
		const [a, b] = [s - by, s + by].map((one) => this.host.page(this.world(placeOf(edge, t, one))));
		const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
		return Math.abs(((b[0] - a[0]) * way[0] + (b[1] - a[1]) * way[1]) / long);
	}
	/** The hand is at a place of the page: the line is still on its edge, or goes over to another, or is the hand's own. */
	private goOn(x: number, y: number): void {
		const { way, run, kind, host } = this;
		if (!way || !kind || !this.ways.follows || run?.or) return;
		if (kind === "compass" && run) return this.goOnRound(x, y, run);
		const more = way.touch ? 1.4 : 1;
		const here = onPlane(host.eye(), host.ray(x, y), way.first.o, way.first.n);
		const { way: goes, gone } = this.heads(x, y);
		if (!run) {
			if (here) way.free?.push(here);
			const next = this.nextEdge(x, y, GOES.on * more);
			if (!next) return;
			way.done.push(...(way.free ?? []));
			return this.goOver(next, next.s);
		}
		const at = this.under(x, y, way.touch);
		if (!at || !goes) return;
		way.at = this.edgesOf(kind).findIndex((one) => sameEdge(one, run.edge));
		const pixel = at.reach / (way.touch ? REACH.touch : REACH.pen);
		const { s, off, side } = offEdge(run.edge, run.t, at.at);
		const along = this.isAlong(run.edge, run.t, s, goes);
		if (
			this.turnsTo(
				at.at,
				pixel,
				goes,
				gone,
				off / pixel / (GOES.far * more) + GOES.turn * (1 - along),
			)
		)
			return;
		// Onto another tool only where the hand is right there, and goes along it.
		if (off / pixel > GOES.off * more) {
			const next = this.nextEdge(x, y, GOES.on * more, true);
			if (next) {
				const met = this.meets(run, next, GOES.meets);
				this.endAt(met ? met.s : (way.turns?.to ?? run.to));
				if (!met) way.done.push(...(way.turns?.trail ?? []));
				return this.goOver(next, met ? met.other : next.s);
			}
		}
		// However far off, it is on the edge as long as it goes the edge's way.
		if (along > ALONG || off / pixel < GOES.off) {
			way.turns = null;
			return;
		}
		way.turns ??= { to: run.to, trail: [] };
		if (here) way.turns.trail.push(here);
		if (side / pixel < GOES.left * more) return;
		this.endAt(way.turns.to);
		way.free = way.turns.trail;
		way.turns = way.leans = this.run = null;
	}
	/** Whether the hand has turned to go along another edge of the same tool, that meets the one the line is on: it is on that, then, from where they meet. `now`: how ill the way it goes fits the one it is on. */
	private turnsTo(at: At, pixel: number, goes: At, gone: number, now: number): boolean {
		const { way, run, kind } = this;
		if (!way || !run || !kind) return false;
		const more = way.touch ? 1.4 : 1;
		const t = this.poses[kind];
		let best: { i: number; edge: Edge; s: number; ill: number } | null = null;
		for (const [i, edge] of this.edgesOf(kind).entries()) {
			if (i === way.at) continue;
			const { s, off } = offEdge(edge, t, at);
			const ill =
				off / pixel / (GOES.far * more) + GOES.turn * (1 - this.isAlong(edge, t, s, goes));
			if (ill < now - GOES.stays && ill < (best?.ill ?? 9)) best = { i, edge, s, ill };
		}
		if (!best) {
			way.leans = null;
			return false;
		}
		const next: NextEdge = { kind, at: best.i, edge: best.edge, s: best.s, off: 0, pixel };
		const met = this.meets(run, next, GOES.meets * more) ?? this.roundEnd(run, next);
		if (!met) return false;
		way.leans = { at: best.i, gone: (way.leans?.at === best.i ? way.leans.gone : 0) + gone };
		if (way.leans.gone < GOES.after) return true;
		this.endAt(met.s);
		if (met.by) way.done.push(...this.laidFlat(met.by.map((p) => this.world(p))));
		this.goOver(next, met.other);
		return true;
	}
	/** From one side of a ruler to its other, round the end the hand is at, however quickly it went round that. */
	private roundEnd(run: Run, next: NextEdge): { s: number; other: number; by: At[] } | null {
		const { edge } = next;
		if (this.kind !== "ruler" || "round" in edge || "round" in run.edge) return null;
		const { long } = run.t;
		const end = run.to > long / 2 ? long : 0;
		const isSide = (one: Edge) => !("round" in one) && one.d[0] === 1;
		if (!isSide(run.edge) || !isSide(edge) || Math.abs(run.to - end) > 1.2) return null;
		return { s: end, other: end, by: [placeOf(run.edge, run.t, end), placeOf(edge, run.t, end)] };
	}
	/** The same for the compass by its pencil. */
	private goOnRound(x: number, y: number, run: Run): void {
		const { way } = this;
		const at = way && this.under(x, y, way.touch);
		if (!way || !at) return;
		way.at = 0;
		const more = way.touch ? 1.6 : 1;
		const off =
			(offEdge(run.edge, run.t, at.at).off / at.reach) * (way.touch ? REACH.touch : REACH.pen);
		if (off < ROUND_ON.off * more) return;
		const next = this.nextEdge(x, y, Math.min(ROUND_ON.on * more, off * 0.8));
		const met = next && this.meets(run, next, ROUND_ON.meets);
		if (!next || !met) return;
		this.endAt(met.s);
		this.goOver(next, met.other);
	}
	/** Where the edge the line is on is met by the next, near the hand. */
	private meets(
		run: Run,
		next: NextEdge,
		most: number,
	): { s: number; other: number; by?: At[] } | null {
		const { kind, host } = this;
		const { edge } = next;
		const t = this.poses[next.kind];
		const on = this.sheets[next.kind];
		if (!kind || !on) return null;
		const [lo, hi] =
			"round" in edge
				? [edge.lo ?? next.s - Math.PI, edge.hi ?? next.s + Math.PI]
				: [edge.lo, edge.hi];
		const isSame = on === this.sheet;
		const there = (s: number): At | null => {
			const at = placeOf(edge, t, s);
			return isSame ? at : (this.under(...host.page(this.world(at, on)), false)?.at ?? null);
		};
		const met = meeting(run.edge, run.t, { lo, hi, on: there }, next.s, next.pixel * 3);
		if (!met) return null;
		const [a, b] = [met.other, next.s].map((s) => host.page(this.world(placeOf(edge, t, s), on)));
		if (Math.hypot(a[0] - b[0], a[1] - b[1]) > most) return null;
		// The compass counts round from where it was begun, and further than once.
		if (!isAround(run.edge)) return met;
		const by = met.s - run.to;
		return { ...met, s: run.to + by - Math.round(by / ALL_ROUND) * ALL_ROUND };
	}
	/** What is along the edge it is on is done, as far as `to`. */
	private endAt(to: number): void {
		const { way, run } = this;
		if (way && run) way.done.push(...this.legOf({ ...run, to }));
	}
	/** The line along one edge, on the first tool's sheet. A curve is put through its places: with two more right by each end it is straight up to a corner, and that is sharp. (With one, the corner's own is eased and the whole edge leans to it.) */
	private legOf(run: Run, least?: number): V3[] {
		const places = runPlaces(run, least);
		const { from, to, edge } = run;
		const by = ("round" in edge ? CORNER / edge.round : CORNER) * Math.sign(to - from);
		if (Math.abs(to - from) > Math.abs(by) * 6) {
			const at = (s: number) => placeOf(edge, run.t, s);
			places.splice(1, 0, at(from + by), at(from + by * 2));
			places.splice(-1, 0, at(to - by * 2), at(to - by));
		}
		return this.laidFlat(places.map((p) => this.world(p)));
	}
	private goOver({ kind, at, edge }: NextEdge, from: number): void {
		const { way } = this;
		if (!way) return;
		this.kind = kind;
		const t = { ...this.poses[kind] };
		this.run = { edge, t, from, to: from, last: t.a + from, sum: from };
		Object.assign(way, { at, turns: null, free: null, leans: null });
	}

	/** Whether the line along it has gone anywhere. */
	get ran(): boolean {
		if (this.way && (this.way.done.length > 0 || this.way.free)) return true;
		return this.run !== null && this.run.from !== this.run.to;
	}
	/** The hand let go. */
	letGo(now = performance.now()): void {
		this.held = this.run = this.way = this.start = this.startOff = null;
		if (this.said) this.said.until = now + STAYS;
	}
	/** The pointer is over it, with nothing pressed: what a press would take hold of, or where a line would begin. */
	hover(x: number, y: number): boolean {
		const was = this.hot;
		this.over = this.start = this.startOff = null;
		this.hot = this.handleUnder(x, y, false);
		if (!this.hot) this.findUnder(x, y);
		return !sameGrip(was, this.hot);
	}
	private findUnder(x: number, y: number): void {
		for (const kind of this.all) {
			const here = this.under(x, y, false, kind);
			if (!here) continue;
			const { at, reach } = here;
			const pose = this.poses[kind];
			const piece = pieceAt(kind, pose, at, reach);
			if (piece) {
				this.over = { kind, lit: null, grip: piece === "draw" ? null : piece };
				return;
			}
			const marks = this.marksOn(this.sheets[kind]);
			const run = runFrom(kind, pose, at, reach, this.ways.line, marks, this.curveBy());
			if (!run) continue;
			this.over = { kind, lit: edgeAt(kind, pose, at, reach)?.edge ?? null, grip: null };
			this.start = startOf(run);
			this.startOn = this.sheets[kind] ?? null;
			return;
		}
		const here = this.under(x, y, false);
		if (!here) return;
		this.startOn = this.sheet;
		this.start = markAt(this.marks, here.at, here.reach);
		if (!this.start) this.startOff = this.markOff(x, y, REACH.pen);
	}

	/** What of each is in a wall, and for how it lay and was looked at; it is looked for again as either changes, and no oftener than it has time for. */
	private readonly walled = new Map<
		DraftKind,
		{ pose: Pose; sheet: DraftSheet; from: string; walls: Walls; at: number; took: number }
	>();
	/** `isOld`: it has changed since, and is looked for in a moment. */
	private wallsOn(kind: DraftKind, now: number): { walls: Walls; isOld: boolean } {
		const { host } = this;
		const [pose, sheet] = [this.poses[kind], this.sheets[kind]];
		if (!host.met || !sheet) return { walls: NO_WALLS, isOld: false };
		const eye = host.eye();
		const o = host.page(sheet.o);
		const x = host.page(add(sheet.o, sheet.x, sheet.size));
		const from = [...eye, ...o, ...x].map((v) => v.toFixed(2)).join();
		const had = this.walled.get(kind);
		if (had && had.pose === pose && had.sheet === sheet && had.from === from)
			return { walls: had.walls, isOld: false };
		if (had && now - had.at < Math.max(WALLS.every, had.took * WALLS.rests))
			return { walls: had.walls, isOld: true };
		const began = performance.now();
		const behind = (at: At): number => {
			const p = this.world(at, sheet);
			if (dot(sub(p, eye), host.ray(...o)) <= 0) return Number.NEGATIVE_INFINITY;
			const met = host.met?.(...host.page(p));
			if (!met) return Number.NEGATIVE_INFINITY;
			return Math.hypot(...sub(p, eye)) - Math.hypot(...sub(met, eye));
		};
		const walls: Walls = { hidden: [], through: [] };
		for (const edge of this.edgesOf(kind)) {
			const long =
				"round" in edge
					? edge.round * ((edge.hi ?? ALL_ROUND) - (edge.lo ?? 0))
					: edge.hi - edge.lo;
			const pixels = Math.hypot(x[0] - o[0], x[1] - o[1]) * long * pose.big;
			const many = Math.max(8, Math.min(WALLS.most, Math.ceil(pixels / WALLS.apart)));
			const near = Math.max(0.06, sheet.size * pose.big * 0.03);
			const own = wallsOf(edge, pose, many, near, behind);
			walls.hidden.push(...own.hidden);
			walls.through.push(...own.through);
		}
		this.walled.set(kind, { pose, sheet, from, walls, at: now, took: performance.now() - began });
		return { walls, isOld: false };
	}

	/** What there is to draw of them now, the one in hand and those beside it, and whether its number is still to go. */
	seen(
		now = performance.now(),
		idle = false,
	): { what: DraftSeen; beside: DraftSeen[]; goes: boolean } | null {
		const { kind: own, sheet, said, over, held } = this;
		if (!own || !sheet) return null;
		if (said && now > said.until) this.said = null;
		const { target } = this;
		const mode = idle ? null : this.mode;
		const view = mode && this.host.view?.();
		const free =
			mode && target && view
				? gripLines(this.stood(target), mode, view, {
						hot: held?.by?.grip ?? this.hot,
						held: !!held?.by,
					})
				: [];
		let isOld = false;
		const walls = (kind: DraftKind): Walls => {
			const on = this.wallsOn(kind, now);
			isOld ||= on.isOld;
			return on.walls;
		};
		const one = (kind: DraftKind): DraftSeen => ({
			walls: walls(kind),
			kind,
			pose: this.poses[kind],
			sheet: this.sheets[kind] ?? sheet,
			free: kind === own ? free : [],
			lit: over?.kind === kind && !idle ? over.lit : null,
			grip:
				held && kind === own
					? held.by
						? null
						: held.hold
					: over?.kind === kind
						? over.grip
						: null,
			near: !idle && (kind === own || over?.kind === kind),
			idle,
			start: kind === own && !held && !this.way && !idle ? this.begins : null,
			glass: this.ways.glass,
			said: kind === own && !idle ? this.said : null,
		});
		const [what, beside] = [one(own), this.all.slice(1).map(one)];
		const goes = this.said !== null && this.said.until !== Number.POSITIVE_INFINITY;
		return { what, beside, goes: goes || isOld };
	}
	/** Where the middle of it is, for the view to stand square to. */
	get middle(): V3 | null {
		return this.sheet && this.world(outOf(this.pose, [0, 0]));
	}
}
