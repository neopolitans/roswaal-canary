/**
 * The drafting tools laid in the place: the sheet they lie on, the hand that
 * moves one, and the line that runs along it. What each tool is stands in
 * `core/sketches/drafting.ts`. It is never part of the sketch, nor of a
 * picture or an export.
 */

import {
	type At,
	type DraftKind,
	dragged,
	type Edge,
	edgeAt,
	freePlace,
	type Hold,
	holdSaid,
	keysOf,
	type Marks,
	markAt,
	outOf,
	POSES,
	type Pose,
	pieceAt,
	type Run,
	remarked,
	roomOf,
	runFrom,
	runPlaces,
	runSaid,
	runTo,
	sizeFor,
	startOf,
} from "../../../../core/sketches/drafting.js";
import { turnedAbout } from "../../../../core/sketches/laid.js";
import { add, cross, dot, onPlane, sub, unit, type V3 } from "../shapes/strokes.js";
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
	/** Where a line begun here would begin. */
	start: V3 | null;
	glass: Glass;
	said: { at: V3; words: string } | null;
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
}
/** All of them as they lie, to go back to. */
export interface DraftStep {
	kind: DraftKind | null;
	out: readonly DraftKind[];
	sheet: DraftSheet | null;
	poses: Readonly<Record<DraftKind, Pose>>;
}

/** How near an edge a pencil is on it, and a finger, in pixels. */
const REACH = { pen: 15, touch: 26 };
/** Seen more edge on than this, there is no drawing on it. */
const EDGE_ON = 0.08;
/** How long its number stays once the hand has let go, in milliseconds. */
const STAYS = 1100;
/** A measure is so many pixels wide where a tool can be worked with: less, and it is a speck; more, and it is in one's face. */
const WORKED = { least: 9, most: 150 };
/** A mark is on the sheet where it is no further off it than this, in measures. */
const ON_SHEET = 0.35;
/** A pixel leans the sheet by so much, in degrees; and by steps, by so many. */
const LEANS = { pixel: 0.4, step: 15 };
/** A pixel up takes the sheet so many times as far off. */
const GOES = 1.007;
/** How near a tool comes to the eye, and how far off it goes, studs. */
const [NEAREST, FURTHEST] = [0.5, 20000];
/** A distance in round studs: 7.5, 42, 380. */
const rounded = (v: number): number => {
	const by = v < 10 ? 0.5 : v < 100 ? 1 : v < 1000 ? 10 : 50;
	return Math.round(v / by) * by;
};
/** More marks than this are not looked through at each move of the hand. */
const LOOKED = 6000;
/** So far from the middle of the view, in measures, a tool that is taken again is brought there. */
const NEAR_BY = 14;

export class Draft {
	/** The one in hand: of those that are out, the one touched last. */
	kind: DraftKind | null = null;
	out: DraftKind[] = [];
	ways: DraftWays = keptWays();
	private sheet: DraftSheet | null = null;
	private readonly poses: Record<DraftKind, Pose> = { ...POSES };
	/** Those that have had a place on this sheet. */
	private readonly laid = new Set<DraftKind>();
	private held: {
		hold: Hold;
		was: Pose;
		from: At;
		/** The sheet as it was, and where on the page it was taken. */
		sheet: DraftSheet;
		all: Record<DraftKind, Pose>;
		page: readonly [number, number];
	} | null = null;
	private run: Run | null = null;
	private over: { kind: DraftKind; lit: Edge | null; grip: Hold | null } | null = null;
	private start: At | null = null;
	/** The same, where that is a mark that is not on the sheet. */
	private startOff: V3 | null = null;
	private said: { at: V3; words: string; until: number } | null = null;
	/** The marks that are on the sheet, and of what they were found. */
	private marked: { of: readonly V3[]; on: DraftSheet; at: Marks } | null = null;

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
		const { move, turn, line } = this.ways;
		return move || turn || line;
	}
	set(ways: Partial<DraftWays>): void {
		this.ways = { ...this.ways, ...ways };
		keepWays(this.ways);
	}

	/** Lays `kind` on the flat through `o` that faces `n`, `high` studs of it in the view; its up is as near the view's `up` as can be. */
	lay(kind: DraftKind, flat: { o: V3; n: V3 }, up: V3, high: number): void {
		this.sheet = this.sheetOf(flat, up, sizeFor(high));
		this.kind = kind;
		this.out = [kind];
		this.laid.clear();
		this.put(kind, [0, 0]);
		this.clear();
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
		for (const kind of Object.keys(this.poses) as DraftKind[]) {
			const pose = this.poses[kind];
			this.poses[kind] = { ...pose, x: pose.x - x, y: pose.y - y };
		}
		this.sheet = { ...sheet, o: p };
	}
	/** One as it is at first, about a place of the sheet. */
	private put(kind: DraftKind, [x, y]: At): void {
		const first = POSES[kind];
		const by = (v: number) => Math.round(v * 2) / 2;
		const { slim } = this.poses[kind];
		const own = { ...first, slim, x: first.x + by(x), y: first.y + by(y) };
		// On none of those that are out.
		const there = this.out
			.filter((one) => one !== kind)
			.flatMap((one) => roomOf(one, this.poses[one]));
		this.poses[kind] = freePlace(kind, own, there, this.viewed(), this.sheet?.size);
		this.laid.add(kind);
	}
	private clear(): void {
		this.over = this.start = this.startOff = this.said = null;
	}
	/** One more tool on the sheet that is there: where it lay, or by `middle`, the middle of the view, where that is far from there. */
	change(kind: DraftKind, middle: At | null = null): void {
		const { x, y } = this.poses[kind];
		const off = middle ? Math.hypot(x - middle[0], y - middle[1]) : 0;
		if (kind === "square") this.poses.square = { ...this.poses.square, slim: false };
		if (!this.out.includes(kind) && (!this.laid.has(kind) || off > NEAR_BY))
			this.put(kind, middle ?? [0, 0]);
		this.kind = kind;
		this.out = this.ways.single ? [kind] : [...this.out.filter((one) => one !== kind), kind];
		this.clear();
	}
	/** One that is out is the one in hand. */
	take(kind: DraftKind): void {
		if (this.out.includes(kind)) this.kind = kind;
	}
	/** One is put away, and those beside it stay; without one, all of them. */
	away(kind?: DraftKind): void {
		this.out = kind ? this.out.filter((one) => one !== kind) : [];
		this.kind = this.out.at(-1) ?? null;
		this.held = this.run = null;
		this.clear();
	}
	get isSlim(): boolean {
		return this.poses.square.slim;
	}
	/** The right angle that is out is the other one. */
	flip(): void {
		this.poses.square = { ...this.poses.square, slim: !this.poses.square.slim };
		this.kind = "square";
		this.clear();
	}
	/** Finer numbers on the one in hand, or coarser. */
	resize(by: 1 | -1): void {
		const { sheet, kind } = this;
		if (!sheet || !kind) return;
		this.poses[kind] = remarked(this.pose, sheet.size, by);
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
	/** The sheet, and all that lies on it, so many times as far off: along the way one looks at the one in hand. */
	push(times: number, snap = false): void {
		const { sheet, place } = this;
		if (!sheet || !place) return;
		const eye = this.host.eye();
		const way = sub(place, eye);
		const now = Math.hypot(...way);
		let to = Math.max(NEAREST, Math.min(FURTHEST, now * times));
		if (snap) to = Math.max(NEAREST, rounded(to));
		this.sheet = { ...sheet, o: add(sheet.o, way, to / now - 1) };
		this.start = this.startOff = null;
		this.say([this.pose.x, this.pose.y], `${Math.round(to * 10) / 10} studs away`);
	}

	/** All of it as it is now; and back to how it was. */
	step(): DraftStep {
		const { kind, out, sheet, poses } = this;
		return { kind, out: [...out], sheet, poses: { ...poses } };
	}
	goTo({ kind, out, sheet, poses }: DraftStep): void {
		this.held = this.run = null;
		this.kind = kind;
		this.out = [...out];
		this.sheet = sheet;
		Object.assign(this.poses, poses);
		this.clear();
	}
	/** Whether it lies otherwise than it did at `step`. */
	isMoved(step: DraftStep): boolean {
		return this.sheet !== step.sheet || this.out.some((one) => this.poses[one] !== step.poses[one]);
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
	/** Where the middle of the page is on the sheet, where the sheet can be worked on as it is seen now. */
	middleOf(x: number, y: number): At | null {
		const here = this.under(x, y, false);
		if (!here) return null;
		const wide = REACH.pen / here.reach;
		return wide > WORKED.least && wide < WORKED.most ? here.at : null;
	}
	private world([u, v]: At): V3 {
		const { o, x, y, size } = this.sheet as DraftSheet;
		return add(add(o, x, u * size), y, v * size);
	}
	private say(at: At, words: string): void {
		this.said = words ? { at: this.world(at), words, until: Number.POSITIVE_INFINITY } : null;
	}
	/** The marks there are on the sheet. */
	private get marks(): Marks {
		const { sheet, marked } = this;
		const of = this.host.marks?.() ?? [];
		if (!sheet || of.length === 0) return [];
		if (marked?.of === of && marked.on === sheet) return marked.at;
		const at: At[] = [];
		for (const p of of) {
			const d = sub(p, sheet.o);
			if (Math.abs(dot(d, sheet.n)) < ON_SHEET * sheet.size)
				at.push([dot(d, sheet.x) / sheet.size, dot(d, sheet.y) / sheet.size]);
		}
		this.marked = { of, on: sheet, at };
		return at;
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
		const here = this.under(x, y, touch);
		const { sheet } = this;
		if (!here || !sheet) return null;
		const { at, reach } = here;
		this.over = this.start = this.startOff = null;
		for (const kind of this.all) {
			const piece = pieceAt(kind, this.poses[kind], at, reach);
			if (piece && piece !== "draw") {
				this.kind = kind;
				const all = { ...this.poses };
				this.held = { hold: piece, was: this.pose, from: at, sheet, all, page: [x, y] };
				return "held";
			}
			const run = runFrom(kind, this.poses[kind], at, reach, this.ways.line !== other, this.marks);
			if (!run) continue;
			this.kind = kind;
			this.run = run;
			return "run";
		}
		this.start = markAt(this.marks, at, reach);
		if (!this.start) this.startOff = this.markOff(x, y, touch ? REACH.touch : REACH.pen);
		return this.start || this.startOff ? "mark" : null;
	}
	/** Where a line begins that begins on a mark. */
	get begins(): V3 | null {
		return this.start ? this.world(this.start) : this.startOff;
	}
	/** Whether a press there would take hold of one: a finger's drag moves the view anywhere else. */
	takes(x: number, y: number): boolean {
		const here = this.under(x, y, true);
		if (!here) return false;
		return this.all.some((kind) => {
			const piece = pieceAt(kind, this.poses[kind], here.at, here.reach);
			return !!piece && piece !== "draw";
		});
	}

	/** The hand that holds it goes to a place of the page. */
	drag(x: number, y: number, other = false): void {
		const { kind, held, ways } = this;
		if (!kind || !held) return;
		// Each time from how it lay: what the hand did on the way there is nothing to it.
		const { sheet } = held;
		this.sheet = sheet;
		Object.assign(this.poses, held.all);
		if (held.hold === "tilt") return this.lean(x, y, ways.turn !== other);
		if (held.hold === "far") return this.push(GOES ** (held.page[1] - y), ways.line !== other);
		const here = this.under(x, y, false);
		if (!here) return;
		const by: Partial<Record<Hold, boolean>> = { move: ways.move, turn: ways.turn, ray: ways.turn };
		const snap = (by[held.hold] ?? ways.line) !== other;
		const to = { kind, marks: this.marks, reach: here.reach, size: sheet.size };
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
	/** The sheet leant by its grip: up and down about its own way across, and from side to side about its way up. */
	private lean(x: number, y: number, snap: boolean): void {
		const { held, place } = this;
		if (!held || !place) return;
		this.about(place);
		const sheet = this.sheet as DraftSheet;
		const by = (v: number): number => {
			const own = v * LEANS.pixel;
			return snap ? Math.round(own / LEANS.step) * LEANS.step : Math.round(own);
		};
		const [over, round] = [by(y - held.page[1]), by(x - held.page[0])];
		const turned = (v: V3): V3 =>
			turnedAbout(
				turnedAbout(v, sheet.x, (over * Math.PI) / 180) as V3,
				sheet.y,
				(round * Math.PI) / 180,
			) as V3;
		this.sheet = { ...sheet, x: turned(sheet.x), y: turned(sheet.y), n: turned(sheet.n) };
		const words = over || round ? [over && `${over}° over`, round && `${round}° round`] : ["0°"];
		this.say([this.pose.x, this.pose.y], words.filter(Boolean).join(" · "));
	}
	/** The line along it with the hand there now: its places in the world. */
	along(x: number, y: number, other = false, least?: number): V3[] | null {
		const { kind, sheet } = this;
		const here = kind && this.run && sheet && this.under(x, y, false);
		if (here && this.run) {
			this.run = runTo(
				...([kind, this.run, here.at, this.ways.line !== other] as const),
				...([this.marks, here.reach] as const),
			);
			// Its legs go round with it.
			if (kind === "compass") this.poses.compass = { ...this.run.t, a: this.run.t.a + this.run.to };
		}
		if (!kind || !this.run || !sheet) return null;
		const places = runPlaces(this.run, least);
		this.say(places[places.length - 1], runSaid(kind, this.run, sheet.size));
		return places.map((p) => this.world(p));
	}
	/** Whether the line along it has gone anywhere. */
	get ran(): boolean {
		return this.run !== null && this.run.from !== this.run.to;
	}
	/** The hand let go. */
	letGo(now = performance.now()): void {
		this.held = this.run = this.start = this.startOff = null;
		if (this.said) this.said.until = now + STAYS;
	}
	/** The pointer is over it, with nothing pressed: what a press would take hold of, or where a line would begin. */
	hover(x: number, y: number): void {
		const here = this.under(x, y, false);
		this.over = this.start = this.startOff = null;
		if (!here) return;
		const { at, reach } = here;
		for (const kind of this.all) {
			const pose = this.poses[kind];
			const piece = pieceAt(kind, pose, at, reach);
			if (piece) {
				this.over = { kind, lit: null, grip: piece === "draw" ? null : piece };
				return;
			}
			const run = runFrom(kind, pose, at, reach, this.ways.line, this.marks);
			if (!run) continue;
			this.over = { kind, lit: edgeAt(kind, pose, at, reach)?.edge ?? null, grip: null };
			this.start = startOf(run);
			return;
		}
		this.start = markAt(this.marks, at, reach);
		if (!this.start) this.startOff = this.markOff(x, y, REACH.pen);
	}

	/** What there is to draw of them now, the one in hand and those beside it, and whether its number is still to go. */
	seen(now = performance.now()): { what: DraftSeen; beside: DraftSeen[]; goes: boolean } | null {
		const { kind: own, sheet, said, over, held } = this;
		if (!own || !sheet) return null;
		if (said && now > said.until) this.said = null;
		const one = (kind: DraftKind): DraftSeen => ({
			kind,
			pose: this.poses[kind],
			sheet,
			lit: over?.kind === kind ? over.lit : null,
			grip: held && kind === own ? held.hold : over?.kind === kind ? over.grip : null,
			near: kind === own || over?.kind === kind,
			start: kind === own && !held && !this.run ? this.begins : null,
			glass: this.ways.glass,
			said: kind === own ? this.said : null,
		});
		return {
			what: one(own),
			beside: this.all.slice(1).map(one),
			goes: this.said !== null && this.said.until !== Number.POSITIVE_INFINITY,
		};
	}
	/** Where the middle of it is, for the view to stand square to. */
	get middle(): V3 | null {
		return this.sheet && this.world(outOf(this.pose, [0, 0]));
	}
}
