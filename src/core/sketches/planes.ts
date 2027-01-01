/**
 * Where a line drawn in a place's own space lies. A pen gives a place on the
 * page and nothing of how far off it is, so the whole line is looked at, again
 * and again while it is drawn, and laid on the flat that makes the most sense
 * of it. Whichever that is, the line looks the same from where one stands: a
 * change of mind about it costs the hand nothing.
 *
 * What a line is begun on it goes through, there and nowhere else: a part, the
 * ground, a line that is kept. Only where nothing is under the hand, or no
 * more than what is far behind all one looks at, is it begun in the air.
 *
 * Three rules make lines a thing one can walk round: a straight line drawn
 * along one of the ways of what is there runs that way; one from a line to
 * another joins the two; and after the view is turned, the side one looks at
 * is the one meant.
 *
 * And a line begun on or near one that was drawn from elsewhere goes on from
 * it: from that very place, on a flat that faces the view one has now
 * (`goesFrom`), whether either is a note or not.
 *
 * Nothing here knows of a page or a renderer.
 */

import type { Vec } from "../flow/recipe.js";
import { type Built, ON_PLANE } from "./built.js";
import { JOINT, POINT } from "./line.js";
import { lineBox, lineJoints, type Paper, type SketchLine } from "./sketch.js";
import { aheadOf, offOf, seenFrom, shareOf, stoodBack } from "./stood.js";
import {
	add,
	apart,
	between,
	cross,
	dot,
	long,
	scaled,
	sub,
	turned,
	unit,
	type V3,
} from "./ways.js";

/** The place as it is seen from one camera. Points of the page are in its pixels. */
export interface PlaceView {
	eye: Vec;
	/** From what is looked at back to the camera, 1 long. */
	back: Vec;
	/** How far off what one looks at is, studs. */
	readonly dist: number;
	/** How far off the camera's own middle is, where that is further. */
	readonly target?: number;
	/** Studs a pixel is across, one stud into the view. */
	pixel: number;
	left: number;
	top: number;
	width: number;
	height: number;
	/** The way into the view, 1 long along the way the camera looks. */
	ray(x: number, y: number): V3;
	/** Where a place is on the page, and how far into the view. */
	page(p: V3): readonly [number, number, number];
	/** What is seen there, and the way out of it. */
	seen(x: number, y: number): { p: Vec; n: Vec; is?: Land } | null;
	/** What the gap is in that one sees through there, as if it went on over that; null for none. */
	before?(x: number, y: number): { p: Vec; n: Vec } | null;
	/** How far into the view a part one sees through is there, whatever is behind it; null for none. */
	glass?(x: number, y: number): number | null;
	/** What is built, to begin and end on. */
	built(): Built | null;
}

/** Of what is seen, what is Terrain's own, and what is its water. */
export type Land = "land" | "water";

/** A flat a line may lie on. It has no edge. */
export interface Plane {
	o: Vec;
	/** The way out of it, along it and up it. */
	n: Vec;
	x: Vec;
	y: Vec;
	/** The lines that belong together, by their number; 0 before there is one. */
	group: number;
	/** It stands on something, and is not only in the air. */
	held: boolean;
	/** Chosen by hand; and drawn on since, so that turning the view is an end to it. */
	chosen: boolean;
	used?: boolean;
	/** The camera it was last drawn on from. */
	from: PlaceView | null;
	/** It is a wall that is there; or, not flat at all, the line follows what is seen. */
	wall?: boolean;
	skin?: boolean;
	/** It is the land's own slope there, or the water's surface. */
	is?: Land;
	/** It is no more than how what the line began on leans: the rest of it goes past that. */
	leans?: boolean;
	/** Chosen by hand, the ways there are to choose from, and which of them it is. */
	ways?: readonly Vec[];
	way?: number;
}

/** What a line begins or ends on. */
export interface Touch {
	p: Vec;
	/** The way out of what it is on. */
	n: Vec | null;
	/** Where that is on the page, and how far into the view. */
	at: readonly [number, number, number];
	/** Pixels off, less for what is likelier to be meant. */
	score: number;
	/** An end, or a corner; else anywhere along it. */
	end: boolean;
	line: SketchLine | null;
	/** "on": anywhere on what is seen under the hand. */
	built: "corner" | "middle" | "side" | "edge" | "on" | null;
	/** That is the land, or the water. */
	is?: Land;
}

export interface PagePoint {
	x: number;
	y: number;
	/** What is seen there, once it was asked. */
	hit?: Hit | null;
	/** How far into the view what a note there is of is, once it was asked; Infinity for nothing. */
	deep?: number;
	/** And what stands before that, where it is seen through a gap. */
	front?: Touch | null;
}
interface Hit {
	p: Vec;
	n: Vec;
	/** From the camera, studs. */
	far: number;
	is?: Land;
}

/** A line under way: what it began on, and the flat it lies on for now. */
export interface AirLine {
	raw: readonly PagePoint[];
	/** Pixels round the hand within which it touches a thing. */
	reach: number;
	/** Undefined until it was looked for. */
	start?: Touch | null;
	/** What the gap is in that it was begun in, once that was looked for; and whether the hand has come over it since. */
	gap?: Touch | null;
	over?: boolean;
	/** The flat it was put on by hand while it is drawn. */
	chosen?: Plane | null;
	/** The hand is on its way past what is there, and ends on none of it. */
	passing?: boolean;
	laid?: Laid;
	ended?: { x: number; y: number; plane: Plane; touch: Touch | null };
	/** When it began, in milliseconds: what is drawn soon after another thing goes with it. */
	at?: number;
	/** It is put down as a note: writing, whatever it looks like. */
	note?: boolean;
	/** The line there was that it goes on from, once that was looked for; null for none. */
	from?: From | null;
	/** How far into the view a thing is that stands beside where it began; Infinity for none. */
	beside?: number;
}

/** A place on a line there was, for a new one to go on from, and the flat that one lies on. */
interface From {
	touch: Touch & { line: SketchLine };
	plane: Plane;
	/** It begins right there, and belongs with that line; else it is only as far off as that. */
	joined: boolean;
	/** It goes on only once it is larger than a letter. */
	grows?: boolean;
}

/** Strokes that are one piece of writing. */
interface Writing {
	plane: Plane;
	view: PlaceView;
	/** All of it on the page, how tall the tallest of them is, and when the last was done. */
	box: Box;
	tall: number;
	until: number;
	group: number;
	/** How many there are, how many of them are no straight lines, and the lines they are. */
	many: number;
	round: number;
	lines: SketchLine[];
	/** The last is not among the lines yet. */
	waits: boolean;
	/** Something of the place is before it. */
	hidden: boolean;
	/** It was asked for as a note; else it was told by how it looks. */
	note: boolean;
	/** The last stroke of it may be a letter, and so the next one too: that goes on from no line it comes near. */
	letter: boolean;
	/** Gone back to: the next stroke goes on with it, whenever that is and wherever on the page. */
	again?: boolean;
	/** The flat in hand before it. */
	before: Plane | null;
}
/** The last line where that is on no flat to go on with: what is drawn beside it soon goes on its own. */
interface Beside {
	plane: Plane;
	view: PlaceView;
	box: Box;
	until: number;
}

export interface Laid {
	plane: Plane;
	/** What it begins on, and ends on. */
	start: Touch | null;
	end: Touch | null;
	/** It belongs with the lines before it. */
	same: boolean;
	/** Those before it were in the air, and stand where this one touches the ground. */
	stands: boolean;
	/** It runs from one line to another, off every flat there is. */
	joins: boolean;
	/** Lines before it which are on this flat after all. */
	takes?: readonly SketchLine[];
	/** It is writing: it touches nothing, and is not made clean. */
	writes?: boolean;
	/** The line it goes on from. */
	from?: SketchLine;
	/** The flat is the one a clean shape was the most regular on. */
	suits?: boolean;
}

/** How a hand's line is on the page. */
interface Way {
	/** How long, and how far its ends are apart. */
	length: number;
	chord: number;
	dir: readonly [number, number];
	straight: boolean;
	/** It bends as letters do: more than a hand's straight line that is not quite one. */
	bends: boolean;
	shut: boolean;
}

const RAD = Math.PI / 180;
const UP: Vec = [0, 1, 0];
const level = (v: V3): Vec | null => {
	const flat: Vec = [v[0], 0, v[2]];
	return long(flat) > 1e-4 ? unit(flat) : null;
};
/** The world's level way nearest to `v`. */
const nearAxis = (v: V3): Vec =>
	Math.abs(v[0]) > Math.abs(v[2]) ? [Math.sign(v[0]) || 1, 0, 0] : [0, 0, Math.sign(v[2]) || 1];
const isLevel = (n: V3) => Math.abs(n[1]) > 0.95;

/** What speaks against each flat a shape may be on, beside the one it was laid on: see `flatsFor`. */
const SAID = {
	upright: 0.004,
	across: 0.006,
	ground: 0.011,
	level: 0.014,
	facing: 0.008,
	other: 0.002,
	leans: 0.02,
};

/** Small enough on the page to be a letter: so many pixels, or this share of how high the view is; a stroke that goes up and down may be a word, so many times as long. */
const LETTER = { px: 90, share: 0.11, word: 7, long: 1.6 };
/** One that goes on with writing begins within so many times how tall that is, or so many pixels, and so many milliseconds; close by it may be longer. */
const GOES_ON = { tall: 2, px: 70, ms: 6000, close: 1.2, closeMs: 60_000 };
/** What is drawn beside another thing begins, or comes, this near it: pixels, or a share of how large that is; and within so many milliseconds. */
const BY = { px: 160, share: 0.9, ms: 20_000 };
/** A flat seen more aslant than this is none to write on. */
const SQUARE = 0.5;

/**
 * Going on from a line: its middle is met at so much of the reach its ends
 * are; the new one's flat is square to the world where the view is this near
 * one of its ways, and else upright while the view goes up or down no more
 * than this, both as cosines. One from a line to another is on a flat with
 * both where that is seen at least so squarely. And a view is all but another
 * where its eye is no further from that than so much of how far off things
 * are, and it is turned no more than this: writing gone on with after the page
 * was moved a little is still writing.
 */
const FROM = { beside: 0.82, square: 0.906, upright: 0.643, both: 0.35, near: 0.12, turned: 0.99 };

type Box = [number, number, number, number];
const NOWHERE = (): Box => [1e9, 1e9, -1e9, -1e9];
const joined = (a: Box, b: ArrayLike<number>) => {
	a[0] = Math.min(a[0], b[0]);
	a[1] = Math.min(a[1], b[1]);
	a[2] = Math.max(a[2], b[2]);
	a[3] = Math.max(a[3], b[3]);
};

export const planeName = ({ n, way, is, chosen }: Plane): string =>
	way === 3
		? "Facing you"
		: is === "water"
			? "Water"
			: is === "land" && !chosen
				? "Land"
				: isLevel(n)
					? "Level"
					: Math.abs(n[1]) > 0.2
						? "Slope"
						: Math.abs(n[2]) > 0.97
							? "Front"
							: Math.abs(n[0]) > 0.97
								? "Side"
								: "Upright";

const boxOf = (raw: readonly PagePoint[]): Box => {
	const box = NOWHERE();
	for (const { x, y } of raw) joined(box, [x, y, x, y]);
	return box;
};
/** How far two boxes are apart, in pixels; 0 where they meet. */
const gapOf = (a: Box, b: Box): number =>
	Math.hypot(Math.max(0, a[0] - b[2], b[0] - a[2]), Math.max(0, a[1] - b[3], b[1] - a[3]));
/** How often a stroke turns from going up to going down, or back, by at least `far` pixels. */
function turnsOf(raw: readonly PagePoint[], far: number): number {
	let turns = 0;
	let goes = 0;
	let [low, high] = [raw[0].y, raw[0].y];
	for (const { y } of raw) {
		low = Math.min(low, y);
		high = Math.max(high, y);
		const now = goes <= 0 && y - low > far ? 1 : goes >= 0 && high - y > far ? -1 : 0;
		if (now === 0) continue;
		if (goes !== 0) turns++;
		goes = now;
		low = high = y;
	}
	return turns;
}
/** What is so many times as far off as what one looks at is behind all of it, and nothing a line is begun on. */
const BEHIND = 2.3;
/**
 * The land and the water are begun on as far off as this, studs, whatever else
 * is looked at. A line is on them where all but so much of it is, with no leap
 * from one place to the next of so many times how far the hand went there; and
 * on one flat of the land where that is no further off it than this, studs or
 * a share of how far the line goes.
 */
const LAND = { far: 1500, most: 0.96, leap: 14, flat: 0.5, share: 0.03 };
/**
 * A note hangs so much of the way to what it is written over. That is where
 * most of it is, so near each other as this share of how far off it is. Land and water go on
 * behind most things: where a part stands within so many pixels of where the
 * note began, and they are so many times as far off, the note is that part's.
 */
const OVER = { before: 0.985, share: 0.6, rounds: [30, 60, 90, 120], ways: 16, times: 1.3 };
/** What a ring that is a note goes round is looked for at so many places each way; a part is that where it is at so many of those inside. */
const ROUND = { each: 11, part: 0.04 };
/** What a hand goes along runs on by so many pixels at least, and so much of how far the hand went; so much of the way there is on it, within so many studs, and so much of its length; it is asked so many pixels apart, and may be so many off a straight line on the page. */
const RUN = { least: 44, of: 0.3, share: 0.72, studs: 0.6, off: 0.05, apart: 6, aside: 4 };
/** A line along a railing goes over so many of its bars and gaps, so far on the page, in pixels; and so much of that is so near one upright flat, studs and a share of how far off it is, with the rest behind. That is looked for through so many of its places furthest to either side. */
const RAILING = { bars: 2, gaps: 2, px: 60, most: 0.6, off: 0.35, share: 0.012, tries: 5 };
/** Looked straight along one of the world's ways, within about two degrees. */
const STRAIGHT = 0.9994;
/** A line goes past what it began on where less than this share of it is on the flat of that, and it is so large on the page, in pixels. */
const PAST = { share: 0.5, px: 110 };
/** So much of a line has to have a place on its flat. */
const MOST_OF = 0.9;

/** The nearest of those of `all` that most of them are by: most may be of one thing, and the rest of what is seen past that, as a post, or a gap. */
function mostOf(all: number[]): number | null {
	if (all.length === 0) return null;
	all.sort((a, b) => a - b);
	let [near, most] = [all[0], 0];
	for (let i = 0, end = 0; i < all.length; i++) {
		while (end < all.length && all[i] >= shareOf(all[end], OVER.share)) end++;
		if (end - i > most) [near, most] = [all[i], end - i];
	}
	return near;
}
/** Whether a place of the page is inside `ring`. */
function holds(ring: readonly PagePoint[], x: number, y: number): boolean {
	let inside = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		const [p, q] = [ring[i], ring[j]];
		if (p.y > y !== q.y > y && x < ((q.x - p.x) * (y - p.y)) / (q.y - p.y) + p.x) inside = !inside;
	}
	return inside;
}

function wayOf(raw: readonly PagePoint[]): Way {
	const [a, b] = [raw[0], raw[raw.length - 1]];
	const chord = Math.hypot(b.x - a.x, b.y - a.y) || 1e-6;
	let length = 0;
	let off = 0;
	for (let i = 1; i < raw.length; i++) {
		const q = raw[i];
		length += Math.hypot(q.x - raw[i - 1].x, q.y - raw[i - 1].y);
		off = Math.max(off, Math.abs((q.x - a.x) * (b.y - a.y) - (q.y - a.y) * (b.x - a.x)) / chord);
	}
	return {
		length,
		chord,
		dir: [(b.x - a.x) / chord, (b.y - a.y) / chord],
		bends: length > 8 && (off > chord * 0.2 || length > chord * 1.35),
		straight: chord > 26 && off < chord * 0.085 && length < chord * 1.16,
		shut: length > 90 && chord < length * 0.12,
	};
}
/** A line that goes no way yet. */
const STILL: Way = {
	length: 0,
	chord: 1e-6,
	dir: [1, 0],
	straight: false,
	bends: false,
	shut: false,
};
/** How near the middle of a line is met, of how near its ends are. */
const BESIDE = 0.45;
/** A line shorter than this, in pixels, ends on nothing yet. */
const ENDS = 34;

/** They are of two things: two lines, or two places of what is built. */
const differs = (a: Touch, b: Touch): boolean =>
	a.line || b.line ? a.line !== b.line : apart(a.p, b.p) > 1e-3;

const joint = (joints: Float32Array, i: number): Vec => [
	joints[i * JOINT],
	joints[i * JOINT + 1],
	joints[i * JOINT + 2],
];
const lastOf = (joints: Float32Array): number => joints.length / JOINT - 1;

/** What is worked out of the lines from one camera, until either is another. */
interface Known {
	/** For each line, in turn, where the middle of it is on the page and how far from there it may reach. */
	screen?: Float32Array;
	groups: Map<number, Box>;
	within?: { plane: Plane; box: Box };
	closed?: { p: Vec; n: Vec; is: boolean };
}

/**
 * The numbers that lines drawn here share are of a range of this window's own:
 * the editor's under a million, a second hand's on another device above it, so
 * that two notes begun at once are never one.
 */
const GROUPS = { here: 1e6, span: 1e5, spans: 9000 };
let groupsFrom = 0;
export function ownGroups(): void {
	groupsFrom = GROUPS.here + Math.floor(Math.random() * GROUPS.spans) * GROUPS.span;
}
/** The number a line shares with others, where it was given here; else the one under the first of these. */
export function ownGroup({ lies }: SketchLine): number {
	const group = lies?.group ?? 0;
	const isOwn =
		groupsFrom > 0 ? group >= groupsFrom && group < groupsFrom + GROUPS.span : group < GROUPS.here;
	return isOwn ? group : groupsFrom;
}

export class Planes {
	/** The one drawn on, for the next line; null before there is one. */
	plane: Plane | null = null;
	private view!: PlaceView;
	private lines: readonly SketchLine[] = [];
	/** The one drawn last. */
	private last: SketchLine | undefined;
	private known: Known = { groups: new Map() };
	/** The flat the last line went off, by nothing but the way it was drawn. */
	private left: Plane | null = null;
	private readonly onPage = new WeakMap<
		SketchLine,
		{ view: PlaceView; at: Float32Array; box: Box }
	>();

	/** What it is asked of from here on: the camera, and the lines that lie in the place. */
	look(
		view: PlaceView,
		lines: readonly SketchLine[],
		last = lines[lines.length - 1],
		most = groupsFrom,
	): void {
		this.last = last;
		this.most = most;
		const { writing } = this;
		if (writing?.waits && last) {
			writing.waits = false;
			writing.lines.push(last);
		}
		if (this.view === view && this.lines === lines) return;
		this.view = view;
		this.lines = lines;
		this.known = { groups: new Map() };
		// All that was drawn on it has gone again.
		const { plane } = this;
		if (plane && !plane.chosen && !lines.some(({ lies }) => lies?.group === plane.group))
			this.plane = null;
	}
	/** The highest number that any lines of the page share: of those not drawn on, too. */
	private most = groupsFrom;
	/** A number for lines that belong with none there are. */
	private get newGroup(): number {
		return this.lines.reduce((m, line) => Math.max(m, ownGroup(line)), this.most) + 1;
	}
	/**
	 * What `lines` are is gone on with, from the camera it was drawn from: the
	 * next line is on the flat of the last of them and has their number, and
	 * what is written goes on with that note. Not for lines on no flat.
	 */
	resume(lines: readonly SketchLine[]): void {
		// Of one gone on with from elsewhere, what was drawn from here.
		const last =
			[...lines].reverse().find((line) => this.isFromHere(line)) ?? lines[lines.length - 1];
		if (!last?.lies) return;
		const { out, group } = last.lies;
		const { view } = this;
		const [x, y, z] = last.points;
		this.writing = this.beside = this.left = null;
		const plane = this.at([x, y, z], out, { group, held: true, from: view });
		if (!last.note) {
			this.plane = plane;
			return;
		}
		const box = NOWHERE();
		let tall = 0;
		for (const line of lines) {
			const own = this.shown(line).box;
			joined(box, own);
			tall = Math.max(tall, own[3] - own[1]);
		}
		this.writing = {
			...{ plane, view, box, tall, group, lines: [], waits: false, hidden: true, note: true },
			...{ until: Number.NEGATIVE_INFINITY, many: lines.length, round: lines.length },
			before: this.plane,
			letter: true,
			again: true,
		};
	}
	/** The flat a drafting tool lies on, for lines along it: through `o`, facing `n`. */
	draftFlat(o: Vec, n: V3): Plane {
		return this.at(o, n, { held: true, chosen: true, from: this.view });
	}
	/** A line begins. `reach`: how many pixels round the hand it touches a thing; `at`: when. */
	begin(reach: number, at?: number, note = false): AirLine {
		const { plane } = this;
		// A note faces the view one has now: a distance it was given is for the view that was given in.
		if (plane?.chosen && (plane.used || note) && plane.from !== this.view) this.free();
		return { raw: [], reach, at, note };
	}

	// -- flats ---------------------------------------------------------------------------------

	private at(o: Vec, out: V3, more: Partial<Plane> = {}): Plane {
		const n = unit(out);
		const up = isLevel(n) ? nearAxis(scaled(this.view.back, -1)) : UP;
		const y = unit(add(up, n, -dot(up, n)));
		const own = { o, n, y, x: unit(cross(y, n)) };
		return { ...own, group: 0, held: false, chosen: false, from: null, ...more };
	}
	/** How squarely the camera looks at a flat through `p`. */
	private faces(n: V3, p: V3): number {
		return Math.abs(dot(n, unit(sub(this.view.eye, p))));
	}
	/** How far before the camera a place is. */
	private far(p: V3): number {
		return aheadOf(apart(p, this.view.eye));
	}
	/** What is so far before the camera, in the middle of the view. */
	private ahead(far: number): Vec {
		return add(this.view.eye, this.view.back, -far - stoodBack());
	}
	private get near(): number {
		return Math.max(0.06, this.view.dist * 0.005);
	}
	private on(plane: Plane, p: V3): boolean {
		return Math.abs(dot(sub(p, plane.o), plane.n)) < this.near;
	}
	/** Where a point of the page is on it. */
	under({ o, n }: Pick<Plane, "o" | "n">, x: number, y: number): Vec | null {
		const { eye } = this.view;
		const d = this.view.ray(x, y);
		const down = dot(d, n);
		if (Math.abs(down) < 1e-6) return null;
		const t = dot(sub(o, eye), n) / down;
		return t > 0.02 ? add(eye, d, t) : null;
	}
	private studs(p: V3): number {
		return -dot(sub(p, this.view.eye), this.view.back) * this.view.pixel;
	}
	private lies(plane: Plane, line: SketchLine): boolean {
		const joints = lineJoints(line);
		return this.on(plane, joint(joints, 0)) && this.on(plane, joint(joints, lastOf(joints)));
	}

	// -- the lines there are, on the page --------------------------------------------------------

	private shown(line: SketchLine) {
		const was = this.onPage.get(line);
		if (was?.view === this.view) return was;
		const joints = lineJoints(line);
		const n = joints.length / JOINT;
		const at = was?.at.length === n * 3 ? was.at : new Float32Array(n * 3);
		const box = NOWHERE();
		for (let i = 0; i < n; i++) {
			const [x, y, deep] = this.view.page(joint(joints, i));
			// Behind the camera: nowhere on the page.
			const there = deep > 0.2 + seenFrom();
			at[i * 3] = there ? x : -1e6;
			at[i * 3 + 1] = there ? y : -1e6;
			at[i * 3 + 2] = there ? deep : 0.2;
			if (there) joined(box, [x, y, x, y]);
		}
		const now = { view: this.view, at, box };
		this.onPage.set(line, now);
		return now;
	}
	/**
	 * Where each line is at the most, by the ball its box is in: a view that
	 * turns asks this of every line in every frame, and most are far from the
	 * hand. What comes near is then asked joint by joint.
	 */
	protected screen(): Float32Array {
		const { known, lines, view } = this;
		if (!known.screen) {
			const all = new Float32Array(lines.length * 3);
			const [mx, my] = [view.left + view.width / 2, view.top + view.height / 2];
			for (let l = 0; l < lines.length; l++) {
				const b = lineBox(lines[l]);
				const [x, y, deep] = view.page([(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2]);
				const [dx, dy, dz] = [b[3] - b[0], b[4] - b[1], b[5] - b[2]];
				const round = Math.sqrt(dx * dx + dy * dy + dz * dz) / 2 + 1e-3;
				const aside = Math.max(Math.abs(x - mx), Math.abs(y - my)) * view.pixel;
				all[l * 3] = x;
				all[l * 3 + 1] = y;
				// Some of it may be beside the camera: it may be anywhere on the page.
				all[l * 3 + 2] =
					deep - round > 0.25 ? (round * (1 + aside)) / view.pixel / (deep - round) + 1 : 1e9;
			}
			known.screen = all;
		}
		return known.screen;
	}
	private groupBox(group: number): Box {
		let box = this.known.groups.get(group);
		if (!box) {
			box = NOWHERE();
			for (const line of this.lines)
				if (line.lies?.group === group) joined(box, this.shown(line).box);
			this.known.groups.set(group, box);
		}
		return box;
	}

	/** Lines begin and end on others that they come near. */
	joins = true;
	/** `line` was drawn from where one looks from now; `nearly`: or from all but there. */
	private isFromHere({ lies, view: from }: SketchLine, nearly = false): boolean {
		if (!lies) return false;
		const { eye, back, dist } = this.view;
		// By where the camera was: the eye of an orthographic view is far behind it.
		const by = stoodBack();
		const gone = by > 0 && from ? apart(from.eye, add(eye, back, -by)) : apart(lies.eye, eye);
		if (gone > dist * (nearly ? FROM.near : 1e-4)) return false;
		if (!from) return nearly || !lies.out || Math.abs(dot(lies.out, back)) > 0.2;
		const [yaw, pitch] = [from.yaw * RAD, from.pitch * RAD];
		const was: Vec = [
			Math.cos(pitch) * Math.sin(yaw),
			Math.sin(pitch),
			Math.cos(pitch) * Math.cos(yaw),
		];
		return dot(was, back) > (nearly ? FROM.turned : 1 - 1e-6);
	}
	/** `line` is longer on the page than any letter, and no word of joined ones. */
	private isLong(line: SketchLine): boolean {
		const { at, box } = this.shown(line);
		const [left, top, right, foot] = box;
		const most = Math.max(LETTER.px, this.view.height * LETTER.share);
		if (Math.max(right - left, foot - top) < most * LETTER.long) return false;
		const raw = Array.from({ length: at.length / 3 }, (_, i) => ({
			x: at[i * 3],
			y: at[i * 3 + 1],
		}));
		return !this.small(raw, [left, top, right, foot]);
	}
	/** `line` may be a letter written from here, or nearly: what is drawn close by is one more, and nothing that goes on from it. */
	private isLetter(line: SketchLine): boolean {
		const [, top, , foot] = this.shown(line).box;
		const small = foot - top <= Math.max(LETTER.px, this.view.height * LETTER.share);
		return small && this.isFromHere(line, true);
	}

	/**
	 * What a point of the page touches. One on `plane` comes before others, and
	 * an end before a middle. `begins`: a line would begin there, for which those
	 * drawn from elsewhere are met all along them; `notes`: also what is written,
	 * but letters only with "all"; `built`: false for lines alone; `not`: those left out.
	 */
	touch(
		x: number,
		y: number,
		r: number,
		plane: Plane | null,
		{
			begins = false,
			notes = false,
			built: solid = true,
			not = [],
		}: {
			begins?: boolean;
			notes?: boolean | "all";
			built?: boolean;
			not?: readonly SketchLine[];
		} = {},
	): Touch | null {
		let best: Touch | null = null;
		const lines = this.joins ? this.lines : [];
		const rough = this.screen();
		const owned = (p: V3) => (plane && this.on(plane, p) ? ON_PLANE : 0);
		for (let l = 0; l < lines.length; l++) {
			const far = rough[l * 3 + 2] + r;
			if (Math.abs(x - rough[l * 3]) > far || Math.abs(y - rough[l * 3 + 1]) > far) continue;
			const line = lines[l];
			// Nothing begins or ends on writing, but where it is asked for.
			if ((line.note && !notes) || not.includes(line)) continue;
			const { at, box: b } = this.shown(line);
			if (x < b[0] - r || y < b[1] - r || x > b[2] + r || y > b[3] + r) continue;
			if (line.note && notes !== "all" && this.isLetter(line)) continue;
			const goesOn = begins && !this.isFromHere(line, true);
			const beside = goesOn ? FROM.beside : BESIDE;
			const joints = lineJoints(line);
			const n = at.length / 3;
			const out = line.lies?.out ?? null;
			const better = (p: Vec, u: number, v: number, deep: number, score: number, end: boolean) => {
				if (score < (best?.score ?? r))
					best = { p, n: out, at: [u, v, deep], score, end, line, built: null };
			};
			for (let i = 0; i < n - 1; i++) {
				const a = i * 3;
				const [xa, ya, xb, yb] = [at[a], at[a + 1], at[a + 3], at[a + 4]];
				if (Math.max(xa, xb) < x - r || Math.min(xa, xb) > x + r) continue;
				if (Math.max(ya, yb) < y - r || Math.min(ya, yb) > y + r) continue;
				const [dx, dy] = [xb - xa, yb - ya];
				const t = between(((x - xa) * dx + (y - ya) * dy) / (dx * dx + dy * dy || 1), 0, 1);
				const [u, v] = [xa + dx * t, ya + dy * t];
				const d = Math.hypot(x - u, y - v);
				// Anywhere along a line it is met only close by: most of those a hand comes near it only passes.
				if (d > r * beside) continue;
				const deep = 1 / ((1 - t) / at[a + 2] + t / at[a + 5]);
				const p0 = joint(joints, i);
				const p = add(p0, sub(joint(joints, i + 1), p0), (t / at[a + 5]) * deep);
				const end = (i === 0 && t < 0.02) || (i === n - 2 && t > 0.98);
				better(p, u, v, deep, d - (end ? 5 : 0) - owned(p), end);
			}
			for (const i of [0, n - 1]) {
				const d = Math.hypot(x - at[i * 3], y - at[i * 3 + 1]);
				if (d >= r) continue;
				const p = joint(joints, i);
				// One that goes on from it does so from its end wherever that is within reach.
				const less = goesOn ? r : 7;
				better(p, at[i * 3], at[i * 3 + 1], at[i * 3 + 2], d - less - owned(p), true);
			}
		}
		const found = best as Touch | null;
		if (!solid) return found;
		const built = this.view.built()?.touch(x, y, r, plane && ((p) => this.on(plane, p)));
		return built && (!found || built.score + 2 < found.score) ? built : found;
	}

	/** Is a place on the page within what is drawn on `plane`? */
	private within(plane: Plane, x: number, y: number): boolean {
		const { known } = this;
		let was = known.within;
		if (!was || apart(was.plane.n, plane.n) > 1e-6 || !this.on(plane, was.plane.o)) {
			const box = NOWHERE();
			for (const line of this.lines) if (this.lies(plane, line)) joined(box, this.shown(line).box);
			was = known.within = { plane, box };
		}
		const { box } = was;
		return x > box[0] && y > box[1] && x < box[2] && y < box[3];
	}
	/** A line seen through what is drawn on the plane in hand, further back, is not the one meant. */
	private behind(touch: Touch | null, x: number, y: number): boolean {
		const { plane, view } = this;
		if (!touch || touch.end || !plane || plane.from !== view || this.on(plane, touch.p))
			return false;
		if (!this.within(plane, x, y)) return false;
		const p = this.under(plane, x, y);
		return !!p && this.far(p) < this.far(touch.p) - this.near;
	}

	// -- going on from a line ------------------------------------------------------------------------

	/** The flat through `p` that faces the view: that of the line there where it does, else the world's way nearest, upright unless one looks far up or down. */
	private facing(p: Vec, out: V3 | null): Plane {
		const { back } = this.view;
		const near = (n: V3) => Math.abs(dot(n, back)) > FROM.square;
		if (out && near(out)) return this.at(p, out, { held: true });
		if (near(UP)) return this.at(p, UP, { held: true });
		const to = level(back);
		if (!to || Math.abs(back[1]) > FROM.upright) return this.at(p, back, { held: true });
		const axis = nearAxis(to);
		return this.at(p, dot(to, axis) > FROM.square ? axis : to, { held: true });
	}
	/**
	 * The line that one begun at `raw` goes on from. A note goes on from any
	 * that was drawn from elsewhere, and one in 3D from a note; from what is
	 * drawn in 3D itself it goes on by the flats there are (`through`).
	 * Letters of what is being written go on from none.
	 */
	private goesFrom(line: AirLine): From | null {
		const [{ x, y }] = line.raw;
		const { reach, note } = line;
		// With no reach it goes on from nothing.
		if (!this.joins || (note && reach <= 0)) return null;
		const was = this.goesOn(line, [x, y, x, y]);
		if (was && (was.letter || was.again)) return null;
		const { plane } = this;
		const touch = this.touch(x, y, reach, plane, {
			begins: true,
			notes: note ? "all" : true,
			built: !note,
		});
		if (!touch?.line || !(note || touch.line.note)) return null;
		const { p, line: own, end } = touch;
		if (was && !end) return null;
		const found = { ...touch, line: own };
		const flat = plane?.chosen ? { ...plane, o: p } : this.facing(p, touch.n);
		const group = own.lies?.group ?? 0;
		// What is written from here goes on as it is written, but from an end that is on another flat.
		const apartFrom = !!was && !this.on(was.plane, p);
		const joined =
			!note || (this.isFromHere(own) ? apartFrom && !this.isLetter(own) : !this.isLetter(own));
		// From the end of a long line it goes on all the same, once it is no letter itself (May, 1 Jan 2027).
		const grows = !joined && end && this.isLong(own);
		return { touch: found, plane: { ...flat, group }, joined: joined || grows, grows };
	}
	/** Where `line` lies, which goes on from another. */
	private from(line: AirLine, { touch: start, plane }: From, way: Way): Laid {
		const { raw, note } = line;
		const flat = line.chosen ? { ...line.chosen, o: start.p, group: plane.group } : plane;
		const laid = { plane: flat, start, end: null, stands: false, joins: false };
		const own = { ...laid, same: true, writes: !!note, from: start.line };
		if (way.length <= ENDS || way.shut || line.passing || (note && this.small(raw, boxOf(raw))))
			return own;
		const last = raw[raw.length - 1];
		const end = this.touch(last.x, last.y, line.reach, flat, { notes: true, built: !note });
		const far = end && Math.hypot(end.at[0] - start.at[0], end.at[1] - start.at[1]);
		if (!end || !far || far < ENDS || !(end.end || (way.straight && !note))) return own;
		if (this.on(flat, end.p)) return { ...own, end };
		if (flat.chosen) return own;
		// On a flat that both are on, as near to the one that faces the view as that can be.
		const run = unit(sub(end.p, start.p));
		const n = add(flat.n, run, -dot(flat.n, run));
		if (long(n) < 1e-3 || this.faces(unit(n), start.p) < FROM.both) return own;
		return {
			...own,
			plane: this.at(start.p, n, { held: true, group: plane.group }),
			end,
			joins: true,
		};
	}

	// -- which flat --------------------------------------------------------------------------------

	/** What is seen where a line begins, as what it is begun on; null where that is nothing, or far behind what one looks at. */
	private seenAt(q: PagePoint): Touch | null {
		const { dist, target = 0 } = this.view;
		const h = this.hit(q);
		if (!h || h.far > Math.max(dist * BEHIND, target, h.is ? LAND.far : 0)) return null;
		const p = add(h.p, h.n, 0.02);
		const on = { p, n: h.n, at: this.view.page(p), score: 0, end: false, line: null };
		return { ...on, built: "on", is: h.is };
	}
	/**
	 * What a line begins on at `q`, of the `touch` found near it there. What is
	 * right under the hand comes before one that is behind that; and before
	 * the air on `own`, the flat in hand, but where that is nearer or the same.
	 */
	private beginsOn(q: PagePoint, touch: Touch | null, own: Plane | null): Touch | null {
		if (own?.chosen) return touch;
		const seen = this.seenAt(q);
		if (!seen) return touch;
		const at = this.far(seen.p);
		if (touch) {
			// An edge of the thing itself is on that side of it, or not much behind.
			const behind =
				!touch.line &&
				this.far(touch.p) > at + Math.max(this.near * 6, offOf(at) * 0.04) &&
				Math.abs(dot(sub(touch.p, seen.p), seen.n ?? this.view.back)) > this.near * 2;
			return behind ? seen : touch;
		}
		const there = own && own.from === this.view ? this.under(own, q.x, q.y) : null;
		return there && this.far(there) < at + this.near * 3 ? null : seen;
	}

	/** What a line begun there touches. */
	private begunAt(x: number, y: number, reach: number, own: Plane | null): Touch | null {
		return this.touch(x, y, reach, own, { begins: true });
	}

	/** What stands before `p`, which is seen at `x`, `y` through a gap in it: a railing's bars, a fence. */
	private gapBefore(x: number, y: number, p: V3): Touch | null {
		const front = this.view.before?.(x, y);
		if (!front) return null;
		const far = this.far(front.p);
		if (this.far(p) < far + Math.max(this.near * 6, offOf(far) * 0.04)) return null;
		const at = add(front.p, front.n, 0.02);
		const on = { p: at, n: front.n, at: this.view.page(at), score: 0, end: false, line: null };
		return { ...on, built: "on" };
	}
	/**
	 * What a line begun in a gap is begun on, `start` being what is seen there:
	 * that, for as long as the line is all in the gap, and what the gap is in
	 * once it goes over that.
	 */
	private overGap(line: AirLine, start: Touch): Touch {
		const { raw } = line;
		if (line.gap === undefined) line.gap = this.gapBefore(raw[0].x, raw[0].y, start.p);
		const { gap } = line;
		if (!gap) return start;
		const [front, far] = [gap.p, start.p].map((p) => this.far(p));
		line.over ||= raw.some((q) => {
			const h = this.hit(q);
			return !!h && h.far > shareOf(front, 0.8) && h.far < front + (far - front) * 0.25;
		});
		return line.over ? gap : start;
	}

	/**
	 * The upright flat of what one sees through that a line goes along, a
	 * railing's or a fence's, whichever side of a bar it was begun on; null
	 * where it goes along none.
	 */
	private railing({ raw }: AirLine): Plane | null {
		const [left, , right] = boxOf(raw);
		if (!this.view.before || right - left < RAILING.px) return null;
		const { eye } = this.view;
		const on: { p: Vec; gap: boolean; x: number }[] = [];
		for (const q of raw) {
			const p = this.hit(q)?.p ?? add(eye, this.view.ray(q.x, q.y), 1e5 + stoodBack());
			if (q.front === undefined) q.front = this.gapBefore(q.x, q.y, p);
			on.push({ p: q.front?.p ?? p, gap: !!q.front, x: q.x });
		}
		const off = RAILING.off + offOf(Math.min(...on.map(({ p }) => this.far(p)))) * RAILING.share;
		let best: { o: Vec; n: Vec; is: (p: V3) => boolean; many: number } | null = null;
		const { tries } = RAILING;
		const across = [...on].sort((a, b) => a.x - b.x);
		for (const { p: o } of across.slice(0, tries))
			for (const { p } of across.slice(-tries)) {
				const run = level(sub(p, o));
				if (!run || apart(o, p) < this.near * 4) continue;
				const n = cross(run, UP);
				if (this.faces(n, o) < 0.08) continue;
				const is = (at: V3) => Math.abs(dot(sub(at, o), n)) < off;
				const many = on.filter((one) => is(one.p)).length;
				if (!best || many > best.many) best = { o, n, is, many };
			}
		if (!best || best.many < on.length * RAILING.most) return null;
		const { o, n, is } = best;
		const side = Math.sign(dot(sub(eye, o), n));
		let [bars, gaps, was] = [0, 0, "" as "" | "bar" | "gap"];
		for (const { p, gap } of on) {
			const isOn = is(p);
			// Something else stands before it: it is not all of it on that.
			if (dot(sub(p, o), n) * side > off * 3) return null;
			const now = isOn && !gap ? "bar" : "gap";
			if (now !== was) now === "bar" ? bars++ : gaps++;
			was = now;
		}
		if (bars < RAILING.bars || gaps < RAILING.gaps) return null;
		// Through the middle of its bars there, the way that runs; and as the world does, or all but.
		const there = on.filter(({ p, gap }) => is(p) && !gap).map(({ p }) => p);
		const middle = scaled(
			there.reduce((sum, p) => add(sum, p), [0, 0, 0] as Vec),
			1 / there.length,
		);
		let [xx, xz, zz] = [0, 0, 0];
		for (const p of there) {
			const [x, , z] = sub(p, middle);
			[xx, xz, zz] = [xx + x * x, xz + x * z, zz + z * z];
		}
		const a = Math.atan2(2 * xz, xx - zz) / 2;
		const out: Vec = [-Math.sin(a), 0, Math.cos(a)];
		const axis = nearAxis(out);
		return this.at(middle, dot(out, axis) > 0.995 ? axis : out, { held: true });
	}

	/** Whether `touch`, where it ends, is only seen through a gap in what the line is on. */
	private isBehind(line: AirLine, touch: Touch): boolean {
		const start = (line.over && line.gap) || line.start;
		const [x, y] = touch.at;
		const front = start && this.gapBefore(x, y, touch.p);
		if (!front || !start) return false;
		const [on, own, there] = [front, start, touch].map(({ p }) => this.far(p));
		return Math.abs(own - on) < (there - on) / 2;
	}

	private hit(q: PagePoint): Hit | null {
		if (q.hit === undefined) {
			const spot = this.view.seen(q.x, q.y);
			q.hit = spot && { ...spot, far: this.far(spot.p) };
		}
		return q.hit;
	}

	/** How far the hand's way is from `u` as that is seen through `p`, in degrees, either way along it. */
	private askew(dir: Way["dir"], p: Vec, u: V3): number {
		const a = this.view.page(p);
		const b = this.view.page(add(p, u, this.studs(p) * 60));
		const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
		const l = Math.hypot(dx, dy);
		// It runs into the view: no way on the page is its own.
		if (l < 9 || b[2] < 0.2) return 90;
		return Math.acos(between(Math.abs(dx * dir[0] + dy * dir[1]) / l, 0, 1)) / RAD;
	}

	/** Two lines meet at `p` on that flat: one more from there is likelier to leave it. */
	private closed(plane: Plane, p: Vec): boolean {
		const was = this.known.closed;
		if (was && apart(was.p, p) < 1e-6 && Math.abs(dot(was.n, plane.n)) > 0.9999) return was.is;
		const r = this.near * 4.5;
		let meet = 0;
		for (const line of this.lines) {
			const joints = lineJoints(line);
			const ends = [0, lastOf(joints)].some((i) => apart(joint(joints, i), p) < r);
			if (ends && this.lies(plane, line)) meet++;
			if (meet > 1) break;
		}
		this.known.closed = { p, n: plane.n, is: meet > 1 };
		return meet > 1;
	}

	/**
	 * The flat through `p` for a line that starts there, which would lie on
	 * `plane` with nothing else to say so. `looked`: the view was turned since.
	 */
	private through(plane: Plane, p: Vec, way: Way, looked: boolean, loose = looked): Plane {
		const own = this.faces(plane.n, p);
		if (way.straight) {
			const [x, y, out] = [plane.x, plane.y, plane.n].map((u) => this.askew(way.dir, p, u));
			const along = Math.min(x, y);
			// Where two lines meet already, one more leaves their flat, also where both ways look alike.
			const clear = loose ? out + (this.closed(plane, p) ? (looked ? -3 : 1) : 4) : 12;
			if (out < (looked ? 10 : 6) && along > clear) {
				// Back from it: on the upright flat that goes that way, else the level one.
				const back = [plane.x, plane.y].map((n) => this.at(p, n));
				const good = (one: Plane) => this.faces(one.n, p) + (Math.abs(one.n[1]) < 0.2 ? 0.5 : 0);
				return good(back[0]) >= good(back[1]) ? back[0] : back[1];
			}
		}
		// Seen from another side, the one now looked at is the one meant.
		const others = [plane.x, plane.n, ...(own < 0.16 ? [plane.y] : [])].map((n) => this.at(p, n));
		const best = others.reduce((a, b) => (this.faces(b.n, p) > this.faces(a.n, p) ? b : a));
		if (own < 0.16 || (looked && this.faces(best.n, p) > own * 1.15)) return best;
		return { ...plane, o: this.on(plane, p) ? plane.o : p };
	}

	/** The upright flat at `p` that faces the way nearest to where one looks from. */
	private standing(p: Vec): Plane {
		return this.at(p, nearAxis(level(this.view.back) ?? [0, 0, 1]));
	}

	/** A tall line that ends below on something level stands there: a post, the corner of a wall. */
	private post(raw: readonly PagePoint[], way: Way): Vec | null {
		if (!way.straight || way.chord < this.view.height * 0.2) return null;
		const [a, b] = [raw[0], raw[raw.length - 1]];
		const h = this.hit(a.y > b.y ? a : b);
		if (!h || h.n[1] < 0.9 || h.far > this.view.dist * BEHIND) return null;
		return this.askew(way.dir, h.p, UP) < 16 ? h.p : null;
	}

	/** Where there is nothing to go by yet but the place itself. */
	private first(raw: readonly PagePoint[], way: Way): Plane {
		const { view } = this;
		const round = way.shut ? this.inside(raw) : null;
		const { dist, back } = view;
		const post = this.post(raw, way);
		if (post) return { ...this.standing(post), held: true };
		const asked: (Hit | null)[] = [];
		let last: PagePoint | null = null;
		for (const q of raw)
			if (!last || Math.hypot(q.x - last.x, q.y - last.y) > 6) {
				asked.push(this.hit(q));
				last = q;
			}
		const hits = asked.filter((h) => h !== null);
		const n = asked.length;
		// Most of it is on one flat side.
		const sides: { h: Hit; many: number }[] = [];
		for (const h of hits) {
			const own = sides.find(
				({ h: { p, n: out } }) =>
					dot(out, h.n) > 0.985 &&
					Math.abs(dot(sub(h.p, p), out)) < Math.max(0.1, offOf(h.far) * 0.006),
			);
			if (own) own.many++;
			else sides.push({ h, many: 1 });
		}
		const top = sides.reduce<(typeof sides)[number] | null>(
			(a, b) => (a && a.many >= b.many ? a : b),
			null,
		);
		const ground = !!top && top.h.n[1] > 0.9;
		const off = (h: Hit) => add(h.p, h.n, 0.02);
		// Nearly all one draws has the ground behind it. It is meant to lie there only where all of
		// it does, near, and where it would be no further from end to end than it is wide: a circle
		// in the air would be a long streak on the ground.
		if (
			ground &&
			hits.length === n &&
			top.many >= n * 0.97 &&
			hits.every((h) => h.far < dist * 1.7)
		) {
			const a = hits[0].p;
			const run = level(sub(hits[hits.length - 1].p, a));
			if (way.straight) {
				if (run) {
					// Along the ground: the foot of something that stands there.
					const axis = nearAxis(run);
					const along = Math.abs(dot(run, axis)) > 0.94 ? axis : run;
					const plane = this.at(a, cross(along, UP));
					if (this.faces(plane.n, a) > 0.4) return { ...plane, held: true };
				}
			} else {
				const ahead = level(back) ?? [0, 0, 1];
				const aside = cross(ahead, UP);
				const wide = (u: V3) => {
					const on = hits.map((h) => dot(h.p, u));
					return Math.max(...on) - Math.min(...on);
				};
				if (wide(ahead) < wide(aside) * 2) return this.at(off(top.h), top.h.n, { held: true });
			}
		}
		if (
			top &&
			!ground &&
			top.many >= n * 0.85 &&
			this.faces(top.h.n, top.h.p) > 0.12 &&
			top.h.far < dist * 2.2
		)
			return this.at(off(top.h), top.h.n, { held: true, wall: top.h.n[1] < 0.9 });
		// Round something: it follows it.
		const low = Math.min(...hits.map((h) => (h.n[1] > 0.9 ? h.p[1] : Number.POSITIVE_INFINITY)));
		const solid = hits.filter((h) => h.n[1] < 0.9 || h.p[1] > low + 0.5);
		if (solid.length >= n * 0.9 && !way.straight) {
			const leap = Math.max(1.6, dist * 0.05);
			if (solid.every((h, i) => i === 0 || Math.abs(h.far - solid[i - 1].far) < leap))
				return this.at(solid[0].p, back, { skin: true });
		}
		const ahead = this.ahead(dist);
		const middle = round
			? round
			: solid.length > 1
				? solid[solid.length >> 1].p
				: hits[0] && hits[0].far < dist * 1.4 && hits[0].n[1] < 0.9
					? hits[0].p
					: ahead;
		return this.over(this.before(middle), raw);
	}
	/** One in the air: upright, square to the world where one looks nearly along it, else to the camera; and level from high above. */
	private before(p: Vec): Plane {
		const { back } = this.view;
		if (Math.abs(back[1]) > Math.sin(1.05)) return this.at(p, UP);
		const to = level(back) ?? [0, 0, 1];
		const axis = nearAxis(to);
		return this.at(p, dot(to, axis) > 0.8 ? axis : to);
	}

	/**
	 * Which way what a line is begun on runs, where the hand goes along it: a
	 * rail, an edge, the foot of a wall. Its places lie on one straight line
	 * from `p`, whatever else the hand went over on its way. Null for none.
	 */
	private runsFrom({ p, n }: Touch, raw: readonly PagePoint[]): Vec | null {
		const hits: { p: Vec; at: readonly [number, number]; away: number }[] = [];
		const [x, y] = this.view.page(p);
		let last: PagePoint | null = null;
		for (const q of raw) {
			if (last && Math.hypot(q.x - last.x, q.y - last.y) < RUN.apart) continue;
			last = q;
			const h = this.hit(q);
			const at = [q.x - x, q.y - y] as const;
			if (h) hits.push({ p: h.p, at, away: Math.hypot(...at) });
		}
		const wide = Math.max(RUN.studs, this.near * 2);
		let best: Vec | null = null;
		// Of a curve only a little is as straight as that.
		let most = Math.max(RUN.least, ...hits.map(({ away }) => away * RUN.of));
		for (const { p: to, at, away } of hits) {
			if (away <= most) continue;
			const way = sub(to, p);
			const far = long(way);
			const d = scaled(way, 1 / (far || 1));
			const near = Math.min(wide, Math.max(0.12, far * RUN.off));
			// How much of the way there on the page has something on that line, and the middle of all that.
			const on = new Set<number>();
			let mean: Vec = [0, 0, 0];
			let was: number | null = null;
			for (const one of hits) {
				const off = sub(one.p, p);
				const t = dot(off, d);
				// As straight on the page: a curve laid on the ground is as good as straight there.
				const aside = Math.abs(one.at[0] * at[1] - one.at[1] * at[0]) / away;
				const there =
					one.away <= away &&
					aside < Math.max(RUN.aside, away * RUN.off * 0.8) &&
					t > -near &&
					t < far + near;
				if (!there || apart(off, scaled(d, t)) >= near) {
					was = null;
					continue;
				}
				// A quick hand's places are far apart: from one on it to the next it was on it too.
				const now = Math.floor(one.away / RUN.apart);
				for (let k = Math.min(was ?? now, now); k <= Math.max(was ?? now, now); k++) on.add(k);
				was = now;
				mean = add(mean, off);
			}
			if (on.size * RUN.apart >= away * RUN.share) [best, most] = [unit(mean), away];
		}
		if (!best || !n) return best;
		// The ground, or a wall, that the rest of it is drawn over as well runs every way, and so none.
		const way = best;
		const rest = hits.filter((one) => {
			const off = sub(one.p, p);
			return apart(off, scaled(way, dot(off, way))) > wide;
		});
		const level = rest.filter((one) => Math.abs(dot(sub(one.p, p), n)) < wide);
		return level.length > rest.length * 0.5 ? null : best;
	}
	/** The flats through `p` that such a way lies on, the one seen the most squarely first; none where it runs no way. */
	private alongside(start: Touch, raw: readonly PagePoint[]): Plane[] {
		const { p } = start;
		const d = this.runsFrom(start, raw);
		if (!d) return [];
		const { back } = this.view;
		const facing = unit(add(back, d, -dot(back, d)));
		// Upright, and level but for how the way itself goes up; one that goes straight up is on neither.
		const [side, flat] = [cross(d, UP), add(UP, d, -d[1])];
		const ways = long(side) > 0.25 ? [unit(side), unit(flat)] : [nearAxis(facing), facing];
		return ways.map((n) => this.at(p, n)).sort((a, b) => this.faces(b.n, p) - this.faces(a.n, p));
	}

	/** The world's way that one looks straight along; null for none. */
	private get axisSeen(): Vec | null {
		const { back } = this.view;
		const k = [0, 1, 2].find((i) => Math.abs(back[i]) > STRAIGHT);
		return k === undefined ? null : ([0, 1, 2].map((i) => (i === k ? 1 : 0)) as Vec);
	}
	/** Whether a line only begins on the face at `start`, and goes on far past it. */
	private goesPast({ p, n }: Touch, raw: readonly PagePoint[]): boolean {
		const [left, top, right, foot] = boxOf(raw);
		if (!n || Math.hypot(right - left, foot - top) < PAST.px) return false;
		const on = raw.filter((q) => {
			const h = this.hit(q);
			const off = h && Math.abs(dot(sub(h.p, p), n));
			return h && off !== null && dot(h.n, n) > 0.9 && off < Math.max(1, apart(h.p, p) * 0.06);
		});
		return on.length < raw.length * PAST.share;
	}

	/** The flat of a line begun on what is seen under the hand, which is through that place whatever comes after. */
	private upon(start: Touch, raw: readonly PagePoint[], way: Way): Plane {
		const { p, n } = start;
		const land = this.onLand(start, raw, way);
		if (land) return land;
		// All of it on that one side, or round it: there.
		const first = this.first(raw, way);
		if (first.skin || (first.held && this.on(first, p))) return first;
		// Along a rail, say, and off it: the flat has all of that in it.
		const [along] = this.alongside(start, raw);
		if (along) return { ...along, held: true };
		const out = n ?? this.view.back;
		const past = Math.abs(out[1]) < 0.999 && this.goesPast(start, raw);
		// Seen straight from above or from a side, it is drawn as on a plan: a slope it began on says nothing of the rest.
		const axis = past ? this.axisSeen : null;
		if (axis) return this.at(p, axis, { held: true });
		const own = out[1] > 0.9 && !way.straight ? this.before(p) : this.at(p, out);
		const plane = { ...this.through(own, p, way, true), held: true, leans: past };
		if (out[1] < 0.9) return plane;
		// Begun on the ground and drawn on below that, on the page: it stands where it is lowest.
		return this.isGround(start, raw) ? this.over(plane, raw) : plane;
	}
	/**
	 * Begun on the land or the water, and all of it seen there with no leap to
	 * what is further back: it lies there. On water that is level, however far
	 * it goes; on land the slope there is, or all its ups and downs. Null for one
	 * that stands on it.
	 */
	private onLand({ p, n, is }: Touch, raw: readonly PagePoint[], way: Way): Plane | null {
		if (!is || !n) return null;
		const hits: { h: Hit | null; x: number; y: number }[] = [];
		for (const q of raw) {
			const last = hits[hits.length - 1];
			if (!last || Math.hypot(q.x - last.x, q.y - last.y) > 6)
				hits.push({ h: this.hit(q), x: q.x, y: q.y });
		}
		const on = hits.flatMap(({ h, x, y }) => (h?.is === is ? { ...h, x, y } : []));
		if (on.length < hits.length * LAND.most) return null;
		// A fall is as steep as it is.
		if (is === "water") return this.at(p, isLevel(n) ? UP : n, { held: true, is });
		if (n[1] > 0.9 && raw.length > 1) {
			// A tall line on level ground stands there; so does a round one that would be a long streak.
			if (way.straight && this.askew(way.dir, p, UP) < 16) return null;
			const ahead = level(this.view.back) ?? [0, 0, 1];
			const wide = (u: V3) => {
				const all = on.map((h) => dot(h.p, u));
				return Math.max(...all) - Math.min(...all);
			};
			if (!way.straight && wide(ahead) > wide(cross(ahead, UP)) * 4) return null;
		}
		const leaps = on.some((h, i) => {
			const was = on[i - 1];
			if (!was) return false;
			const went = Math.hypot(h.x - was.x, h.y - was.y) * this.studs(h.p);
			return apart(h.p, was.p) > Math.max(2, went * LAND.leap);
		});
		if (leaps) return null;
		const out = unit(on.reduce<Vec>((sum, h) => add(sum, h.n), [0, 0, 0]));
		const far = Math.max(...on.map((h) => apart(h.p, p)));
		const off = Math.max(...on.map((h) => Math.abs(dot(sub(h.p, p), out))));
		if (off <= Math.max(LAND.flat, far * LAND.share)) return this.at(p, out, { held: true, is });
		return this.at(p, out, { skin: true, is });
	}

	/** Whether it is begun on the ground that all of it is seen before. */
	private isGround({ p, n }: Touch, raw: readonly PagePoint[]): boolean {
		const foot = n && n[1] > 0.9 && this.foot(raw);
		return !!foot && Math.abs(foot.p[1] - p[1]) < this.near * 2;
	}

	/** What a closed line goes round: what is seen in the middle of it, where that is near and no ground. */
	private inside(raw: readonly PagePoint[]): Vec | null {
		const [a, b, c, d] = boxOf(raw);
		let best: Hit | null = null;
		for (const [u, v] of [
			[0.5, 0.5],
			[0.38, 0.5],
			[0.62, 0.5],
			[0.5, 0.38],
			[0.5, 0.62],
		]) {
			const h = this.hit({ x: a + (c - a) * u, y: b + (d - b) * v });
			if (h && h.n[1] < 0.9 && h.far < this.view.dist * BEHIND && (!best || h.far < best.far))
				best = h;
		}
		return best?.p ?? null;
	}

	/** The ground where `raw` is lowest on the page; null for none that is near. */
	private foot(raw: readonly PagePoint[]): { p: Vec; low: PagePoint } | null {
		const low = raw.reduce((a, q) => (q.y > a.y ? q : a), raw[0]);
		const h = this.hit(low);
		return h && h.n[1] > 0.9 && h.far < this.view.dist * BEHIND ? { p: h.p, low } : null;
	}
	/** `plane` with none of `raw` under the ground it is seen before: else it stands there. */
	private over(plane: Plane, raw: readonly PagePoint[]): Plane {
		const foot = this.foot(raw);
		const at = foot && this.under(plane, foot.low.x, foot.low.y);
		return at && at[1] < foot.p[1] - 0.05 ? this.at(foot.p, plane.n) : plane;
	}

	/** What it ends on: asked again only once its end has moved a little, or the flat is another. */
	private end(line: AirLine, plane: Plane): Touch | null {
		if (line.passing) return null;
		const way = wayOf(line.raw);
		// One that comes round to its own start ends there.
		if (way.shut) return null;
		const touch = this.endOn(line, plane);
		// A curve runs across lines and beside them: only a straight one is drawn up to one.
		return touch && (touch.end || way.straight) ? touch : null;
	}
	private endOn(line: AirLine, plane: Plane): Touch | null {
		const { x, y } = line.raw[line.raw.length - 1];
		const was = line.ended;
		if (
			was &&
			Math.abs(was.x - x) + Math.abs(was.y - y) < 2.5 &&
			apart(was.plane.n, plane.n) < 1e-6 &&
			apart(was.plane.o, plane.o) < 1e-6
		)
			return was.touch;
		let touch = this.touch(x, y, line.reach, plane);
		if (touch?.built && !this.on(plane, touch.p) && this.isBehind(line, touch)) touch = null;
		line.ended = { x, y, plane, touch };
		return touch;
	}

	/** The plane in hand is still the one for a line that starts on nothing at `from`, or on `start` which may not be on it. */
	private stays(plane: Plane, line: AirLine, start: Touch | null, way: Way): boolean {
		const { raw } = line;
		const [from, to] = [raw[0], raw[raw.length - 1]];
		const looked = plane.from !== this.view;
		if (plane.chosen) return true;
		if (start) return !looked || this.on(plane, start.p);
		const box = this.groupBox(plane.group);
		if (looked) {
			const m = Math.max(110, 0.45 * Math.max(box[2] - box[0], box[3] - box[1]));
			if (from.x < box[0] - m || from.y < box[1] - m || from.x > box[2] + m || from.y > box[3] + m)
				return false;
			if (way.length > 30) {
				// A wall that is there, looked at more squarely than the plane is, is meant.
				const f = this.first(raw, way);
				if (f.wall && this.faces(f.n, f.o) > this.faces(plane.n, plane.o) * 1.25) return false;
			}
		} else if (
			way.length > 30 &&
			(to.x < box[0] - 60 || to.x > box[2] + 60 || to.y < box[1] - 60 || to.y > box[3] + 60)
		) {
			// All of it on a wall nearer than the plane, and away from the rest: something new.
			const f = this.first(raw, way);
			const p = f.wall && this.under(plane, from.x, from.y);
			const h = this.hit(from);
			if (p && h && this.far(p) > h.far + 1) return false;
		}
		// Closed round a piece of the ground, beside what is drawn: a plan of something, that lies there.
		return !(way.shut && !this.within(plane, from.x, from.y) && isLevel(this.first(raw, way).n));
	}

	/**
	 * Drawn from one side only, a line that goes up aslant may point where one
	 * that goes back would. The next one tells: two from beside each other on a
	 * flat that meet are both on it, as the two of a gable are.
	 */
	private gable(line: AirLine, start: Touch | null, way: Way) {
		const { left } = this;
		const { last } = this;
		if (!left || !last || !start || left.from !== this.view) return null;
		if (!way.straight || way.length <= ENDS || !this.on(left, start.p)) return null;
		const end = this.end(line, left);
		if (!end?.end || end.line !== last || start.line === last) return null;
		const beside = Math.abs(dot(sub(joint(lineJoints(last), 0), start.p), left.x));
		return beside > this.near * 4 ? { plane: left, end, takes: [last] } : null;
	}

	// -- writing, and what belongs together --------------------------------------------------------

	private writing: Writing | null = null;
	private beside: Beside | null = null;

	/** Whether `raw` may be a letter, or a word of joined ones. */
	private small(raw: readonly PagePoint[], [left, top, right, foot]: Box): boolean {
		const most = Math.max(LETTER.px, this.view.height * LETTER.share);
		const [wide, high] = [right - left, foot - top];
		if (high > most) return false;
		if (wide <= most * 1.3) return true;
		return wide < most * LETTER.word && turnsOf(raw, high * 0.25) > 2;
	}
	/** The writing in hand, where `line`, whose box is `box`, goes on with it. */
	private goesOn({ at, note }: AirLine, box: Box): Writing | null {
		const { writing, view } = this;
		if (!writing || at === undefined || writing.view !== view) return null;
		if (writing.note !== !!note) return null;
		if (writing.again) return writing;
		const [gap, late] = [gapOf(box, writing.box), at - writing.until];
		const near = (times: number) => gap < Math.max(GOES_ON.px, writing.tall * times);
		const goes =
			(near(GOES_ON.tall) && late < GOES_ON.ms) || (near(GOES_ON.close) && late < GOES_ON.closeMs);
		return goes ? writing : null;
	}
	/** Whether a line that begins now, there, would be more of what is written. */
	private goesOnAt(x: number, y: number, at: number | undefined): Writing | null {
		const { writing } = this;
		if (!writing || (writing.many < 2 && !writing.note)) return null;
		return this.goesOn({ raw: [], reach: 0, at, note: writing.note }, [x, y, x, y]);
	}
	/** A line that is writing, on the flat all of that is on; null for any other. */
	private writes(line: AirLine, way: Way): Laid | null {
		const { raw, note } = line;
		const box = boxOf(raw);
		if (!note && !this.small(raw, box)) return null;
		const was = this.goesOn(line, box);
		const laid = { start: null, end: null, stands: false, joins: false, writes: true };
		if (was) {
			const round = was.round + (way.bends ? 1 : 0);
			if (!note && (round < 1 || was.many + round < 2)) return null;
			return { ...laid, plane: was.plane, same: true, takes: was.lines };
		}
		if (!note) return null;
		const { plane } = this;
		return { ...laid, plane: plane?.chosen ? plane : this.pageAt(line, box), same: false };
	}
	/** The flat for something to be read: it faces the eye, as far off as what it is beside, before what a note is written over, before what is behind any other, or as what is looked at. */
	private pageAt(line: AirLine, box: Box): Plane {
		const { view } = this;
		const by = this.by(line, box);
		if (by) {
			const o = this.under(by.plane, (by.box[0] + by.box[2]) / 2, (by.box[1] + by.box[3]) / 2);
			if (o) return this.at(o, view.back);
		}
		// As far off as a line it is begun on.
		if (line.from) return this.at(line.from.touch.p, view.back);
		const { raw } = line;
		const step = Math.max(1, raw.length >> 4);
		const some = raw.filter((_, i) => i % step === 0);
		let near = line.note ? (this.roundAt(raw, box) ?? this.overAt(line, some)) : null;
		if (near === null) {
			near = view.dist;
			for (const q of some) {
				const h = this.hit(q);
				if (h) near = Math.min(near, shareOf(this.into(h.p), OVER.before));
			}
		}
		return this.at(this.ahead(near), view.back);
	}
	/** How far into the view a place is. */
	private into(p: V3): number {
		return aheadOf(-dot(sub(p, this.view.eye), this.view.back));
	}
	/** How far into the view a note through `some` hangs, by what it is written over; null where that is nothing, or further off than all one would write of. */
	private overAt(line: AirLine, some: readonly PagePoint[]): number | null {
		const { view } = this;
		let land = 0;
		const all: number[] = [];
		for (const q of some) {
			const h = this.hit(q);
			q.deep ??= Math.min(h ? this.into(h.p) : Infinity, view.glass?.(q.x, q.y) ?? Infinity);
			if (q.deep > LAND.far) continue;
			all.push(q.deep);
			if (h?.is && q.deep === this.into(h.p)) land++;
		}
		if (all.length === 0) return null;
		let near = mostOf(all) as number;
		if (land * 2 > all.length) {
			line.beside ??= this.partBy(line.raw[0]);
			if (near > shareOf(line.beside, OVER.times)) near = line.beside;
		}
		return shareOf(near, OVER.before);
	}
	/** How far into the view a note that is a ring hangs, by what it goes round and not by what its line happens to go over: a part, where there is one in it, and else most of what is. Null for any other. */
	private roundAt(raw: readonly PagePoint[], box: Box): number | null {
		if (raw.length < 3 || this.small(raw, box) || !wayOf(raw).shut) return null;
		const { view } = this;
		const [a, b, c, d] = box;
		const [parts, all]: [number[], number[]] = [[], []];
		let many = 0;
		for (let i = 0; i < ROUND.each; i++)
			for (let j = 0; j < ROUND.each; j++) {
				const [x, y] = [
					a + ((c - a) * (i + 0.5)) / ROUND.each,
					b + ((d - b) * (j + 0.5)) / ROUND.each,
				];
				if (!holds(raw, x, y)) continue;
				many++;
				const spot = view.seen(x, y);
				const glass = view.glass?.(x, y) ?? Infinity;
				const deep = spot ? this.into(spot.p) : Infinity;
				if (Math.min(deep, glass) > LAND.far) continue;
				all.push(Math.min(deep, glass));
				if (glass < deep || !spot?.is) parts.push(Math.min(deep, glass));
			}
		const some = parts.length >= Math.max(2, many * ROUND.part) ? parts : all;
		const near = mostOf(some);
		return near === null ? null : shareOf(near, OVER.before);
	}
	/** How far into the view the nearest part is that is seen round a point of the page; Infinity for none. */
	private partBy({ x, y }: PagePoint): number {
		const { view } = this;
		let near = Infinity;
		for (const round of OVER.rounds)
			for (let k = 0; k < OVER.ways; k++) {
				const turn = (k / OVER.ways) * Math.PI * 2;
				const [u, v] = [x + Math.cos(turn) * round, y + Math.sin(turn) * round];
				const spot = view.seen(u, v);
				if (spot && !spot.is) near = Math.min(near, this.into(spot.p));
				near = Math.min(near, view.glass?.(u, v) ?? Infinity);
			}
		return near;
	}
	/** The thing drawn just now that `line`, whose box is `box`, belongs with; null where it is by itself, or nearer to what is on the plane in hand. */
	private by({ at }: AirLine, box: Box): Beside | null {
		const { beside, plane, view } = this;
		if (!beside || at === undefined || beside.view !== view || at - beside.until > BY.ms)
			return null;
		const [a, b, c, d] = beside.box;
		const gap = gapOf(box, beside.box);
		if (gap > Math.max(BY.px, Math.max(c - a, d - b) * BY.share)) return null;
		if (plane && plane.group !== beside.plane.group && gapOf(box, this.groupBox(plane.group)) < gap)
			return null;
		return beside;
	}

	private decide(line: AirLine): Laid {
		const { raw } = line;
		const way = wayOf(raw);
		if (line.from === undefined) line.from = this.goesFrom(line);
		// What is written beside the end of a line stays where it is written.
		const waits = line.from?.grows && this.small(raw, boxOf(raw));
		if (line.from?.joined && !waits) return this.from(line, line.from, way);
		const written = line.chosen ? null : this.writes(line, way);
		if (written) return written;
		const from = raw[0];
		const by = this.plane?.chosen ? null : this.by(line, boxOf(raw));
		const own = by ? by.plane : this.plane;
		if (line.start === undefined)
			line.start = this.beginsOn(from, this.begunAt(from.x, from.y, line.reach, own), own);
		let start = line.start;
		if (start?.built) start = this.overGap(line, start);
		// A curve from the middle of a line only passes it, unless the view was turned to go on from there.
		const passes = start?.line && !start.end && this.isFromHere(start.line, true);
		if (passes && way.length > ENDS && !way.straight) start = null;
		// Small and round, beside what was drawn just now: a letter, and no curve from there.
		const letter = by && way.bends && way.length > ENDS && this.small(raw, boxOf(raw));
		if (letter) start = null;
		if (own && this.behind(start, from.x, from.y)) {
			const end = way.length > ENDS && this.end(line, own);
			if (!(way.straight && end && start && differs(end, start) && !this.on(own, end.p)))
				start = null;
		}
		const laid = { start, end: null, same: false, stands: false, joins: false };
		if (line.chosen) {
			const plane = { ...line.chosen, o: start?.p ?? line.chosen.o, group: own?.group ?? 0 };
			const end = way.length > ENDS ? this.end(line, plane) : null;
			return { ...laid, plane, same: true, end: end && this.on(plane, end.p) ? end : null };
		}

		const railing = start ? start.built && this.railing(line) : !own && this.railing(line);
		if (railing) {
			const p = this.under(railing, from.x, from.y);
			const same =
				!!own && !own.chosen && this.on(own, railing.o) && Math.abs(dot(own.n, railing.n)) > 0.999;
			const plane = { ...(same && own ? own : railing), group: same && own ? own.group : 0 };
			const end = way.length > ENDS ? this.end(line, plane) : null;
			const on = start && p && { ...start, p, at: this.view.page(p), built: "on" as const };
			return { ...laid, start: on, plane, same, end: end && this.on(plane, end.p) ? end : null };
		}

		const upon = start?.built === "on" ? start : null;
		const gable = upon ? null : this.gable(line, start, way);
		if (gable) return { ...laid, ...gable, same: true };
		const looked = !!own && own.from !== this.view;
		let plane: Plane | null = null;
		let same = false;
		if (own && this.stays(own, line, start, way)) {
			same = true;
			const off = start && !this.on(own, start.p);
			if (own.chosen) plane = off && start ? { ...own, o: start.p } : own;
			else if (off) plane = null;
			else if (start) {
				const end = !looked && way.length > ENDS ? this.end(line, own) : null;
				plane =
					end && differs(end, start) && this.on(own, end.p)
						? own
						: this.through(own, start.p, way, looked, looked || start.end);
			} else {
				const at = this.under(own, from.x, from.y);
				plane = this.faces(own.n, own.o) < 0.16 && at ? this.through(own, at, STILL, true) : own;
			}
		}
		if (upon && (!plane || !this.on(plane, upon.p))) {
			plane = this.upon(upon, raw, way);
			same = false;
		} else if (!plane && start?.built && this.alongside(start, raw).length > 0) {
			plane = this.upon(start, raw, way);
		} else if (!plane && start) {
			plane = this.through(this.at(start.p, start.n ?? this.view.back), start.p, way, true);
			plane = { ...plane, held: true, group: start.line?.lies?.group ?? 0 };
			same = !start.built;
		}
		let stands = false;
		if (!plane) {
			plane = this.first(raw, way);
			same = false;
		} else if (same && own && !own.held && !looked && !own.chosen) {
			const post = !start || start.line?.lies?.group === own.group ? this.post(raw, way) : null;
			if (post) {
				plane = this.at(post, own.n, { held: true, group: own.group });
				stands = true;
			}
		}
		if (same && !plane.group && own) plane = { ...plane, group: own.group };
		// It ends on another line: where that is on the flat, there; where it is not, a straight
		// line goes from the one to the other.
		const end = way.length > ENDS && !plane.skin ? this.end(line, plane) : null;
		if (end && this.on(plane, end.p)) return { ...laid, plane, end, same, stands };
		if (end && start && way.straight && differs(end, start) && !plane.chosen) {
			const off = [plane.x, plane.y].map((u) => this.askew(way.dir, start.p, u));
			if ((start.end && end.end) || Math.min(...off) > 4.5) {
				const run = unit(sub(end.p, start.p));
				const to = unit(sub(this.view.eye, start.p));
				const upright = cross(run, UP);
				const n =
					long(upright) > 0.25 && this.faces(unit(upright), start.p) > 0.15
						? upright
						: cross(cross(run, to), run);
				if (long(n) > 0.12) {
					const held = this.at(start.p, n, { held: true, group: plane.group || own?.group || 0 });
					return { ...laid, plane: held, end, same, joins: true };
				}
			}
		}
		return { ...laid, plane, same, stands };
	}

	// -- a line --------------------------------------------------------------------------------------

	/**
	 * Where each of its points lies: each pulled a little on the page towards
	 * what it starts and ends on, then put on the flat. Null for one that has
	 * no place on it.
	 */
	lay(line: AirLine): (Vec | null)[] {
		const laid = this.decide(line);
		line.laid = laid;
		const { raw } = line;
		const { plane, end, start } = laid;
		const n = raw.length;
		const far = [0];
		for (let i = 1; i < n; i++)
			far.push(far[i - 1] + Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y));
		const whole = far[n - 1] || 1;
		const pull = (to: Touch | null | undefined, q: PagePoint) =>
			to ? [to.at[0] - q.x, to.at[1] - q.y] : [0, 0];
		const own = start && !plane.skin && (laid.stands || this.on(plane, start.p)) ? start : null;
		const a = pull(own, raw[0]);
		const b = pull(end, raw[n - 1]);
		const over = laid.joins ? 1 : between(60 / whole, 0.12, 1);
		const most = this.view.dist * 8;
		const place = (q: PagePoint, i: number): Vec | null => {
			const u = far[i] / whole;
			const s = Math.max(0, 1 - u / over);
			const t = Math.max(0, 1 - (1 - u) / over);
			if (plane.skin) {
				const h = this.hit(q);
				return h && add(h.p, h.n, 0.02);
			}
			const p = this.under(plane, q.x + a[0] * s + b[0] * t, q.y + a[1] * s + b[1] * t);
			const anywhere = plane.is === "water" || laid.writes || laid.from;
			return p && (anywhere || this.far(p) < most) ? p : null;
		};
		const there = raw.map(place);
		if (there.filter((p) => p).length > n * MOST_OF) return there;
		// Hardly any of it is on that: as far off as what is looked at, there is always a place.
		const { view } = this;
		const first = there.find((p) => p);
		const facing = this.at(first ?? this.ahead(view.dist), view.back);
		line.laid = { ...laid, plane: { ...facing, group: plane.group }, start: null, end: null };
		return raw.map((q) => this.under(facing, q.x, q.y));
	}

	/**
	 * A line put down almost along the ways of its flat, turned the last little
	 * bit as it is, so that a hand's line stays one: `points`, `POINT` numbers each.
	 */
	leant({ raw, laid }: AirLine, points: Float64Array): Float64Array {
		const n = points.length / POINT;
		if (!laid || laid.plane.skin || laid.joins || laid.writes || n < 2 || !wayOf(raw).straight)
			return points;
		const { plane, start, end } = laid;
		if (start?.end && end?.end && (laid.from || differs(start, end))) return points;
		const p = (i: number): Vec => [points[i * POINT], points[i * POINT + 1], points[i * POINT + 2]];
		const run = sub(p(n - 1), p(0));
		const [u, v] = [dot(run, plane.x), dot(run, plane.y)];
		const is = Math.atan2(v, u);
		const by = (Math.round(is / (Math.PI / 2)) * Math.PI) / 2 - is;
		if (Math.abs(by) > 3.4 * RAD) return points;
		if ((Math.abs(by) * Math.hypot(u, v)) / this.studs(p(0)) > 20) return points;
		const about = start ? p(0) : end ? p(n - 1) : scaled(add(p(0), p(n - 1)), 0.5);
		const out = points.slice();
		for (let i = 0; i < n; i++)
			out.set(add(about, turned(sub(p(i), about), plane.n, by)), i * POINT);
		return out;
	}

	/**
	 * The flats a closed line may be meant for, the one it lies on first, each
	 * with what speaks against it as a clean shape's score has it: small, for
	 * how regular the shape is there is to say. `lies`: it is a ring that goes
	 * most of the way round something. Only that one where it was
	 * chosen, or is a wall that is there.
	 */
	flatsFor({ raw, laid }: AirLine, lies = false): { plane: Plane; said: number }[] {
		if (!laid) return [];
		// What is all but round something lies there before it stands.
		const [upright, level_] = lies ? [SAID.level, SAID.upright] : [SAID.upright, SAID.level];
		const own = laid.plane;
		const axis = this.axisSeen;
		// The land is no wall that one draws on, where it leans away from the way one looks straight along.
		const isWall = own.wall && !(axis && this.isLand(raw));
		if (own.chosen || isWall || own.is === "water" || laid.from || laid.writes)
			return [{ plane: own, said: 0 }];
		const { start } = laid;
		// Along a rail, say: the flats that all of that is on come first, where it is a shape on one of
		// them. Drawn square to the eye instead it is that, and what it was begun on it goes through.
		const along = start?.built ? this.alongside(start, raw) : [];
		const { back, dist } = this.view;
		const ground = this.foot(raw)?.p ?? null;
		const [xs, ys] = [raw.map(({ x }) => x), raw.map(({ y }) => y)];
		const mid = (list: number[]) => (Math.min(...list) + Math.max(...list)) / 2;
		const middle = isLevel(own.n) ? ground : this.under(own, mid(xs), mid(ys));
		const through =
			start?.p ??
			(isLevel(own.n) ? null : this.inside(raw)) ??
			middle ??
			this.hit(raw[raw.length >> 1])?.p ??
			own.o;
		const free = !start || this.isGround(start, raw);
		const slope = own.leans || (own.is === "land" && !isLevel(own.n));
		const leans = slope || (axis !== null && !start?.line && Math.abs(dot(own.n, axis)) < 0.999);
		// It stands by no more than a guess: in the air, or begun on the water or a floor.
		const onFloor = start?.built === "on" && !!start.n && isLevel(start.n);
		const isGuess = lies && !laid.same && !isLevel(own.n) && (start ? onFloor : !own.held);
		const isGround = isLevel(own.n) && !laid.same && !along.length;
		const ownSaid = isGuess ? upright : isGround ? (lies ? 0 : SAID.ground) : 0;
		const out: { plane: Plane; said: number }[] = own.skin
			? []
			: [
					{ plane: own, said: leans ? SAID.leans : axis ? 0 : ownSaid },
					...along.slice(1).map((plane) => ({ plane, said: SAID.other })),
				];
		const add = (o: Vec, n: Vec, said: number, stands = true) => {
			// None of it is under the ground it is over.
			const plane = stands && free ? this.over(this.at(o, n), raw) : this.at(o, n);
			if (this.faces(plane.n, plane.o) < 0.26) return;
			if (
				out.some(
					(one) => Math.abs(dot(one.plane.n, plane.n)) > 0.9995 && this.on(one.plane, plane.o),
				)
			)
				return;
			out.push({ plane, said: said + (laid.same ? SAID.other : 0) });
		};
		// Looked at straight, what is round to the eye is round on the flat square to that, and on no other.
		if (axis && !along.length) {
			add(through, axis, 0, !isLevel(axis));
			return out;
		}
		const to = level(back);
		if (to) {
			const axis = nearAxis(to);
			add(through, axis, upright);
			add(through, to, upright);
			add(through, cross(axis, UP), Math.max(upright, SAID.across));
		}
		const hits = raw.map((q) => this.hit(q));
		const flat =
			!!ground &&
			hits.every(
				(h) => h && h.n[1] > 0.9 && Math.abs(h.p[1] - ground[1]) < 0.3 && h.far < dist * BEHIND,
			);
		if (flat && ground) add([ground[0], ground[1] + 0.02, ground[2]], UP, SAID.ground, false);
		else add(through, UP, level_, false);
		add(through, back, SAID.facing);
		return out;
	}

	/** Whether all but little of `raw` is seen on the land. */
	private isLand(raw: readonly PagePoint[]): boolean {
		return raw.filter((q) => this.hit(q)?.is === "land").length > raw.length * 0.8;
	}

	/** It is to lie on `plane`, of those `flatsFor` gave: where each of its points is there. */
	put(line: AirLine, plane: Plane): (Vec | null)[] {
		const was = line.laid;
		const alone = { start: was?.start ?? null, end: null, joins: false };
		line.laid =
			was?.plane === plane
				? { ...was, ...alone, takes: undefined }
				: { ...alone, plane, same: false, stands: false, suits: true };
		return line.raw.map((q) => this.under(plane, q.x, q.y));
	}

	/** Whether what is written lies whole before the place: nothing of it is behind something there. */
	private isBefore(raw: readonly PagePoint[], plane: Plane): boolean {
		return raw.every((q) => {
			const [p, h] = [this.under(plane, q.x, q.y), this.hit(q)];
			return !p || !h || h.far > shareOf(this.far(p), 0.999);
		});
	}
	/** It in what is written: the first of that, or one more. Answers whether it is writing. */
	private keepWriting(line: AirLine, until: number, group: number): Writing | null {
		const { raw, laid, note } = line;
		const { view } = this;
		if (!laid) return null;
		const box = boxOf(raw);
		const way = wayOf(raw);
		const round = way.bends ? 1 : 0;
		const was = laid.writes && this.goesOn(line, box);
		if (was) {
			was.letter = this.small(raw, box);
			was.again = false;
			joined(was.box, box);
			was.tall = Math.max(was.tall, box[3] - box[1]);
			was.many++;
			was.round += round;
			was.until = until;
			was.waits = true;
			was.hidden ||= !this.isBefore(raw, was.plane);
			return was;
		}
		if (!note && !this.small(raw, box)) {
			this.writing = null;
			return null;
		}
		const { plane } = laid;
		const middle = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2] as const;
		const there = plane.skin ? null : this.under(plane, middle[0], middle[1]);
		// It leans as the first of it does, where that is near and can be read.
		const reads =
			plane.chosen ||
			(there &&
				this.faces(plane.n, there) > SQUARE &&
				(laid.same || this.far(there) < view.dist * 1.3));
		const page = note || reads ? { ...plane, group } : { ...this.pageAt(line, box), group };
		this.writing = {
			plane: page,
			view,
			box,
			tall: box[3] - box[1],
			until,
			group,
			many: 1,
			round,
			lines: [],
			waits: true,
			hidden: !!note || !this.isBefore(raw, page),
			note: !!note,
			letter: this.small(raw, box),
			before: this.plane,
		};
		return note ? this.writing : null;
	}

	/**
	 * It is done: its flat is the one in hand for the next. Answers what is
	 * kept with it, or null for one that lies on no flat. `until`: when.
	 */
	done(line: AirLine, until = line.at): NonNullable<SketchLine["lies"]> | null {
		const { laid, chosen, raw } = line;
		if (!laid) return null;
		if (laid.from && line.from) return this.wentOn(line, line.from, laid, until);
		if (until !== undefined && raw.length > 0) {
			const own = this.keepWriting(line, until, laid.plane.group || this.newGroup);
			if (own && laid.writes) {
				// What was in hand before it is again.
				if (!this.plane?.chosen) this.plane = own.before;
				this.left = null;
				this.beside = { plane: own.plane, view: this.view, box: own.box, until };
				return { out: own.plane.n, eye: this.view.eye, group: own.group };
			}
		}
		const lies = this.kept(line, chosen);
		if (until !== undefined && lies && raw.length > 0 && !laid.joins) {
			const own = this.plane;
			const is = own?.group === lies.group && Math.abs(dot(own.n, laid.plane.n)) > 0.9999;
			const plane =
				is && this.on(own, laid.plane.o)
					? own
					: { ...laid.plane, group: lies.group, from: this.view, chosen: false };
			this.beside = { plane, view: this.view, box: boxOf(raw), until };
		}
		return lies;
	}
	/** One that goes on from another is done: what comes next is on its flat, in the same way of drawing. */
	private wentOn(
		{ raw, note, chosen }: AirLine,
		{ plane: facing }: From,
		laid: Laid,
		until: number | undefined,
	): NonNullable<SketchLine["lies"]> {
		const { view } = this;
		const { eye } = view;
		const group = laid.plane.group || this.newGroup;
		// One to another line is on a flat of its own.
		const plane = { ...(laid.joins ? facing : laid.plane), group };
		const box = boxOf(raw);
		this.writing = this.left = null;
		if (until !== undefined && note)
			this.writing = {
				...{ plane, view, box, tall: box[3] - box[1], until, group, lines: [], waits: false },
				...{ many: 1, round: wayOf(raw).bends ? 1 : 0, hidden: true, note: true },
				// Drawn straight from a line it is none.
				letter: wayOf(raw).bends && this.small(raw, box),
				before: this.plane,
			};
		else if (!note)
			this.plane = { ...plane, from: view, chosen: !!chosen || plane.chosen, used: true };
		if (until !== undefined) this.beside = { plane, view, box, until };
		return { out: laid.plane.n, eye, group };
	}
	/** What is written next is by itself. */
	newNote(): void {
		this.writing = this.beside = null;
		this.free();
	}
	/** One of what is written was put there anew, as `now`. */
	replaced(was: SketchLine, now: SketchLine): void {
		const { lines = [] } = this.writing ?? {};
		const at = lines.indexOf(was);
		if (at >= 0) lines[at] = now;
	}
	/** Whether the line just done is writing that is shown whole. */
	get wrote(): boolean {
		return !!this.writing?.hidden && (this.writing.many > 1 || this.writing.note);
	}
	private kept(
		line: AirLine,
		chosen: Plane | null | undefined,
	): NonNullable<SketchLine["lies"]> | null {
		const { laid } = line;
		if (!laid) return null;
		const { plane, same, joins, end, suits } = laid;
		const own = this.plane;
		const went = !!own && own.from === this.view && same && !joins && !end && !chosen;
		this.left = went && Math.abs(dot(own.n, plane.n)) < 0.999 ? own : null;
		if (plane.skin) return null;
		const group = plane.group || this.newGroup;
		const was = this.plane;
		// One that joins two others is on no flat to go on with; nor is a shape on one of its own
		// where there are lines already, or on one that leans as the camera does.
		const upright = Math.abs(plane.n[1]) < 0.02 || isLevel(plane.n);
		if (suits && (was || !upright)) return { out: plane.n, eye: this.view.eye, group };
		if (!(joins && was))
			this.plane = {
				...plane,
				group,
				held: plane.held || (same && !!was?.held),
				from: this.view,
				chosen: !!chosen || plane.chosen,
				used: true,
			};
		else if (!was.group) this.plane = { ...was, group };
		return { out: plane.n, eye: this.view.eye, group };
	}

	/** The next flat through `at`, or the place in hand: the one across it, the level one, the one that faces you, and round again. */
	next(at: Vec | null): Plane {
		this.writing = this.beside = null;
		const own = this.plane;
		const { view } = this;
		const here = at ?? own?.o ?? this.ahead(view.dist);
		const base = own ?? this.standing(here);
		const ways = base.ways ?? [base.n, base.x, base.y];
		const all = [...ways].sort((a, b) => Math.abs(a[1]) - Math.abs(b[1]));
		const you = level(view.back) ?? [0, 0, 1];
		const was = base.way ?? all.findIndex((n) => Math.abs(dot(n, base.n)) > 0.999);
		let way = own ? (was + 1) % 4 : 0;
		if (way === 3 && all.some((n) => Math.abs(dot(you, n)) > 0.985)) way = 0;
		const plane = this.at(here, way === 3 ? you : all[way], {
			ways: all,
			way,
			group: base.group,
			held: true,
			chosen: true,
			from: view,
		});
		this.plane = plane;
		return plane;
	}
	/** That flat through another place, chosen by hand: what is drawn next is on it. */
	moved(plane: Plane, to: Vec): void {
		this.writing = this.beside = null;
		const { view: from } = this;
		this.plane = {
			...plane,
			o: to,
			held: true,
			chosen: true,
			used: false,
			wall: false,
			skin: false,
			from,
		};
	}
	/** One that is there, chosen by hand: from then on it turns about that place, between how it slopes there, upright and level. */
	puts(plane: Plane, at: Vec): void {
		this.moved(plane, at);
		const own = this.plane;
		if (own) this.plane = { ...own, ways: isLevel(own.n) ? undefined : [own.n, own.x, UP] };
	}
	/** It is found by what is drawn again. */
	free(): void {
		if (this.plane)
			this.plane = { ...this.plane, chosen: false, used: false, ways: undefined, way: undefined };
	}

	/** The flat a pen held here would draw on, and what it would begin on, or that it is in the air: for the guide. */
	guess(
		x: number,
		y: number,
		reach: number,
		now?: number,
	): { plane: Plane | null; start: Touch | null; air?: boolean } {
		const found = this.flatAt(x, y, reach, now);
		const { plane, start } = found;
		if (!plane || start) return found;
		// Neither on something nor on a flat that runs along what is seen there.
		const [p, h] = [this.under(plane, x, y), this.hit({ x, y })];
		return { ...found, air: !p || !h || Math.abs(this.far(p) - h.far) > this.near * 3 };
	}
	/** The line that a note begun here would go on from, and the flat it would lie on; null for one by itself. */
	noteFrom(x: number, y: number, reach: number, now?: number): Omit<From, "joined"> | null {
		const from = this.goesFrom({ raw: [{ x, y }], reach, at: now, note: true });
		return from?.joined ? from : null;
	}
	/** The flat a note by itself would lie on, begun here; null where it would go on with what is written. */
	noteAt(x: number, y: number, now?: number): Plane | null {
		if (this.goesOnAt(x, y, now)) return null;
		if (this.plane?.chosen && this.plane.from === this.view) return this.plane;
		return this.pageAt({ raw: [{ x, y }], reach: 0, at: now, note: true }, [x, y, x, y]);
	}
	private flatAt(
		x: number,
		y: number,
		reach: number,
		now: number | undefined,
	): { plane: Plane | null; start: Touch | null } {
		const from = this.goesFrom({ raw: [{ x, y }], reach, at: now, note: false });
		if (from) return { plane: from.plane, start: from.touch };
		const written = this.goesOnAt(x, y, now);
		// Nothing is touched there, and no flat is to be shown.
		if (written) return { plane: null, start: null };
		const by = this.plane?.chosen ? null : this.by({ raw: [], reach, at: now }, [x, y, x, y]);
		const { view } = this;
		const plane = by?.plane ?? this.plane;
		let start = this.beginsOn({ x, y }, this.begunAt(x, y, reach, plane), plane);
		if (this.behind(start, x, y)) start = null;
		if (start?.built === "on") return { plane: this.upon(start, [{ x, y }], STILL), start };
		if (start) {
			const { p, n } = start;
			const on = plane && this.on(plane, p);
			if (plane?.chosen) return { plane: { ...plane, o: p }, start };
			if (plane && on) return { plane: this.through(plane, p, STILL, plane.from !== view), start };
			return { plane: this.through(this.at(p, n ?? view.back), p, STILL, true), start };
		}
		if (plane) {
			if (plane.chosen || plane.from === view) return { plane, start };
			const box = this.groupBox(plane.group);
			const m = Math.max(110, 0.45 * Math.max(box[2] - box[0], box[3] - box[1]));
			if (x > box[0] - m && y > box[1] - m && x < box[2] + m && y < box[3] + m)
				return { plane, start };
		}
		return { plane: this.standing(this.ahead(view.dist)), start };
	}

	/** The one in hand as a sheet to look square at: as large as the lines on it. */
	sheet(): Paper | null {
		const { plane } = this;
		if (!plane) return null;
		const { o, x, y } = plane;
		const box = NOWHERE();
		for (const line of this.lines) {
			if (!this.lies(plane, line)) continue;
			const joints = lineJoints(line);
			for (let i = 0; i <= lastOf(joints); i++) {
				const d = sub(joint(joints, i), o);
				const [u, v] = [dot(d, x), dot(d, y)];
				joined(box, [u, v, u, v]);
			}
		}
		if (box[0] > box[2]) return { at: o, right: x, up: y, size: [16, 11], solid: 0 };
		return {
			at: add(add(o, x, (box[0] + box[2]) / 2), y, (box[1] + box[3]) / 2),
			right: x,
			up: y,
			size: [Math.max(5, (box[2] - box[0]) * 1.15), Math.max(4, (box[3] - box[1]) * 1.15)],
			solid: 0,
		};
	}

	/** Whether a line lies on the plane in hand, all but its middle asked. */
	isOn(line: SketchLine): boolean {
		return !!this.plane && this.lies(this.plane, line);
	}
}

/** `line` put on another flat, looking as it did from where it was drawn; itself where it has no place there. */
export function relaid(line: SketchLine, { o, n }: Pick<Plane, "o" | "n">): SketchLine {
	const { lies, points: from } = line;
	if (!lies) return line;
	const { eye } = lies;
	const points = from.slice();
	let first = 0;
	for (let i = 0; i < points.length; i += POINT) {
		const v = sub([from[i], from[i + 1], from[i + 2]], eye);
		const down = dot(v, n);
		if (Math.abs(down) < 1e-6) return line;
		const t = dot(sub(o, eye), n) / down;
		if (!(t > 0.02 && t < 30)) return line;
		first ||= t;
		points.set(add(eye, v, t), i);
	}
	return { ...line, points, wide: line.wide * first, lies: { ...lies, out: n } };
}
