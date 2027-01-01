/**
 * Edit in Sketch: the line picked, the few points it is changed by
 * (`core/sketches/bend.ts`), and the handles that move, rotate and scale all of
 * it, which are Sculpt's own (`shapes/grips.ts`). What it changes is the book's
 * as it goes, as with the rubber: the session (`session.ts`) shows it, and
 * says what is a step.
 *
 * Several may be picked: the first of them is the one whose points are shown
 * while it is alone, and all of them go together (May, 1 Jan 2027).
 *
 * Lines that were joined to it (`Planes.goesFrom`) stay so: their end goes
 * along with the place of it that they are on, unless lines are not to join.
 */

import { PATH_STYLE, type PathShape, type Vec } from "../../../../core/flow/recipe.js";
import {
	type Bendable,
	bendable,
	bentLine,
	placeAt,
	pulled,
	sharesOf,
	withKey,
	withoutKey,
} from "../../../../core/sketches/bend.js";
import { withLinesOf } from "../../../../core/sketches/layers.js";
import { POINT } from "../../../../core/sketches/line.js";
import type { OnPage } from "../../../../core/sketches/rubLine.js";
import {
	keptLine,
	onPaper,
	outOf,
	type Paper,
	type Sketch,
	type SketchLayer,
	type SketchLine,
	type SketchPage,
} from "../../../../core/sketches/sketch.js";
import { copied, thingsOf } from "../../../../core/sketches/things.js";
import { MARKS as KEYS, LINES, type Pointed, TWICE } from "../shapes/editing.js";
import {
	drawGrips,
	type Grip,
	GripDrag,
	type GripView,
	gripAt,
	sameGrip,
} from "../shapes/grips.js";
import { inside, partPlaces, type Target } from "../shapes/picking.js";
import type { ArrangeMode } from "../shapes/sculpture.js";
import { add, cross, dot, length, onPlane, scaled, sub, unit, type V3 } from "../shapes/strokes.js";
import { handleReach } from "../viewport/handleDrag.js";
import type { HandleBuilder } from "../viewport/handles.js";
import { LineRub } from "./rubbing.js";

/**
 * How far a press on a line, and on none of its points, may go and still be a
 * tap, in pixels: a pen on glass shakes by more than it does elsewhere, and
 * two taps pulled the line (May, 1 Jan 2027).
 */
const TAPS = { mouse: 6, pen: 11, touch: 12 };

/** What a drag does: to its points, or to all of it. */
export type EditMode = Extract<ArrangeMode, "pick" | "move" | "turn" | "size">;

export interface EditHost {
	sketch(): Sketch;
	/** It is another now, under the hand. */
	put(sketch: Sketch): void;
	view(): GripView | null;
	/** Into the view through a point of the page. */
	ray(x: number, y: number): V3;
	/** A point of the page as one of the view's corner. */
	corner(x: number, y: number): [number, number];
	/** Where a place of a page is on the browser's page. */
	onPage(page: SketchPage): OnPage;
	/** The snaps, 0 for none. */
	snaps(): { move: number; rotate: number };
	/** A line of the place near a point of the page, other than `not`, for an end to be put on: where on it. */
	near(x: number, y: number, by: Pointed, not: readonly SketchLine[]): Vec | null;
	/** Lines stay joined. */
	joins(): boolean;
	say(words: string): void;
}

interface Picked {
	page: number;
	layer: number;
	line: SketchLine;
	paper: Paper | null;
	own: Bendable;
}
/** What is held: a point of it, a handle of all of it, or no more than a press on it. */
interface Held {
	x: number;
	y: number;
	/** As all was when it was taken. */
	was: Picked;
	key?: {
		k: number;
		/** The flat it is dragged on, and where on that the hand took it. */
		plane: { o: Vec; n: Vec; x: Vec; y: Vec };
		from: Vec;
		shares: Float64Array;
		follows: Follow[];
		/** An end is on another line there. */
		on: Vec | null;
	};
	/** The others that are picked with it, as they were. */
	rest: readonly Picked[];
	grip?: { drag: GripDrag; target: Target; mode: EditMode };
	/** On the line itself, at this place: pulled, it has a point there. */
	at?: number;
}
/** A line with an end on the one picked: as it was, as it is, and where it is held. */
interface Follow {
	was: Bendable;
	from: SketchLine;
	now: SketchLine;
	shares: Float64Array;
	/** The place of the line picked that it is on. */
	at: number;
}

/** What the page shows of it. Places are in the world. */
export interface EditSeen {
	line: readonly V3[];
	/** The others picked with it. */
	more: readonly (readonly V3[])[];
	keys: readonly { p: V3; on: boolean; hot: boolean }[];
	/** The one under the pointer, which a press would pick. */
	over: readonly V3[] | null;
	/** What is drawn round several, in the view's own pixels. */
	round: readonly (readonly [number, number])[] | null;
	/** The flat a point is dragged on, where the hand is on it, and the line it would end on. */
	flat: { o: Vec; x: Vec; y: Vec; at: Vec; on: Vec | null } | null;
}

/** How squarely the flat of a line is seen for its points to be dragged on it; and a paper, for anything of it to be. */
const FACES = { line: 0.35, paper: 0.08 };
/** Points nearer to each other on the page than this, in pixels, are not all shown. */
const APART = 14;
/** A press tries for a line this near, one after another, in pixels: the nearest is meant. */
const TRIES = [2, 5, 9];
/** Two lines meet where an end of one is within this share of the width of the other, or so many studs. */
const MEETS = { wide: 0.4, studs: 0.02 };
const WORLD: readonly Vec[] = [
	[1, 0, 0],
	[0, 1, 0],
	[0, 0, 1],
];
const WAYS = [true, true, true];

const countOf = (q: Float64Array) => q.length / POINT;
/** How far beside what it was made from a copy lies, in pixels each way. */
const ASIDE = 14;
/** So many places of a line are asked of, for whether the hand went round it. */
const ASKED = 64;
/** They go together: in the place's own space, or on one paper. */
const sameSheet = (a: Picked, b: Picked) => (!a.paper && !b.paper) || a.page === b.page;

export class LineEdit {
	mode: EditMode = "pick";
	private own: Picked | null = null;
	/** What is picked with it. */
	private rest: readonly Picked[] = [];
	/** The point last taken hold of. */
	private key = -1;
	private held: Held | null = null;
	private hot: { grip?: Grip; key?: number; line?: SketchLine; page?: SketchPage } | null = null;
	private tapped: { ms: number; x: number; y: number; on: string } | null = null;
	/** The rubs a line is looked for by, for as long as the view and the sketch are the same. */
	private seen: { key: string; sketch: Sketch; rubs: Map<number, LineRub> } | null = null;

	constructor(private readonly host: EditHost) {}

	get line(): SketchLine | null {
		return this.own?.line ?? null;
	}
	/** All that are picked, the first first. */
	get lines(): readonly SketchLine[] {
		return this.all.map(({ line }) => line);
	}
	private get all(): readonly Picked[] {
		return this.own ? [this.own, ...this.rest] : [];
	}
	/** What a drag does: several have no points to be dragged by, and are moved. */
	private get does(): EditMode {
		return this.mode === "pick" && this.rest.length > 0 ? "move" : this.mode;
	}
	/** One of its points is picked that may be taken away: no end, which stays. */
	get hasPoint(): boolean {
		return (
			this.rest.length === 0 && this.key > 0 && this.key < (this.own?.own.keys.length ?? 0) - 1
		);
	}
	get isHeld(): boolean {
		return this.held !== null || this.round !== null;
	}
	/** A line is drawn round what is to be picked. */
	get isRound(): boolean {
		return this.round !== null;
	}
	private round: [number, number][] | null = null;
	/** Studs a pixel is across where it begins; 1 with nothing picked. */
	get pixel(): number {
		const { own } = this;
		const page = own && this.pageOf(own.page);
		if (!own || !page) return 1;
		const [x, y, z] = own.own.q;
		return this.host.onPage(page)(x, y, z)[2];
	}

	private pageOf(id: number): SketchPage | undefined {
		return this.host.sketch().pages.find((page) => page.id === id);
	}

	// -- which line ------------------------------------------------------------------------------

	/** Takes up `line`, or lets go of the one there is. */
	pick(line: SketchLine | null): void {
		this.pickAll(line ? [line] : []);
	}
	/** Takes up all of `lines`. Those of a paper are changed on it, so they are not picked with what is elsewhere: the first says where. */
	pickAll(lines: readonly SketchLine[]): void {
		this.held = null;
		this.key = -1;
		const wanted = new Set(lines);
		const found = new Map<SketchLine, Picked>();
		if (wanted.size > 0)
			for (const page of this.host.sketch().pages)
				for (const { id, lines: own } of page.layers)
					for (const line of own)
						if (wanted.has(line))
							found.set(line, {
								...{ page: page.id, layer: id, line, paper: page.paper },
								own: bendable(line),
							});
		const all = [...wanted].flatMap((line) => found.get(line) ?? []);
		const [first] = all;
		this.own = first ?? null;
		this.rest = all.slice(1).filter((one) => sameSheet(one, first));
	}
	/**
	 * What is under a point of the page picked with the rest, or no longer where
	 * it was: all of the note or the drawing it is of, or `one` line. False for
	 * nothing there.
	 */
	add(x: number, y: number, by: Pointed, one: boolean): boolean {
		const { host } = this;
		const own = this.all.find((each) => this.placeUnder(x, y, by, each) >= 0);
		const found = own
			? { line: own.line, layer: this.layerOf(own.line) }
			: (this.under(x, y, by) ?? { line: null, layer: undefined });
		const { line, layer } = found;
		if (!line || !layer) return false;
		if (layer.locked) {
			host.say(`${layer.name} is locked.`);
			return true;
		}
		const whole = one
			? [line]
			: (thingsOf(host.sketch())
					.find(({ lines }) => lines.includes(line))
					?.lines.filter(({ hidden }) => !hidden) ?? [line]);
		const was = this.lines;
		const isIn = whole.every((each) => was.includes(each));
		const next = isIn
			? was.filter((each) => !whole.includes(each))
			: [...was, ...whole.filter((each) => !was.includes(each))];
		this.pickAll(next);
		if (!isIn && this.lines.length < next.length)
			host.say("What is on a paper is picked by itself");
		return true;
	}
	/** A press that adds: let go where it was it is `add`'s, and dragged it goes round several. */
	beginRound(x: number, y: number): void {
		this.hot = null;
		this.pressed = true;
		this.round = [[x, y]];
	}
	/** Picked with the rest: every line more than half of which the hand went round. */
	takeRound(): void {
		const { round, host } = this;
		this.round = null;
		if (!round || round.length < 3) return;
		const found: SketchLine[] = [];
		for (const page of host.sketch().pages) {
			if (page.hidden) continue;
			const on = host.onPage(page);
			for (const { lines, hidden, locked } of page.layers)
				for (const line of hidden || locked ? [] : lines) {
					if (line.hidden) continue;
					const many = countOf(line.points);
					const step = Math.max(1, Math.floor(many / ASKED));
					let [of, within] = [0, 0];
					for (let i = 0; i < many; i += step) {
						const [u, v, w] = placeAt(line.points, i);
						const [x, y, studs] = on(u, v, w);
						of++;
						if (studs > 1e-5 && inside(round, x, y)) within++;
					}
					if (within * 2 > of) found.push(line);
				}
		}
		this.pickAll([...new Set([...this.lines, ...found])]);
	}
	/** Whether a press there would take hold of a handle. */
	isOverGrip(x: number, y: number, by: Pointed): boolean {
		return !!this.found(x, y, by)?.grip;
	}
	private layerOf(line: SketchLine): SketchLayer | undefined {
		return this.host
			.sketch()
			.pages.flatMap(({ layers }) => layers)
			.find(({ lines }) => lines.includes(line));
	}

	/** The sketch is another by a step or another hand: the line that came in its place is picked, or none. `was`: before. */
	follow(was: Sketch): void {
		const { own } = this;
		const now = this.host.sketch();
		const linesOf = (sketch: Sketch, id: number): readonly SketchLine[] =>
			sketch.pages.flatMap(({ layers }) => layers).find((layer) => layer.id === id)?.lines ?? [];
		if (!own) {
			// One that was deleted is back.
			const all = (sketch: Sketch) =>
				sketch.pages.flatMap(({ layers }) => layers.map(({ id }) => id));
			const come = all(now).flatMap((id) => {
				const had = new Set(linesOf(was, id));
				return linesOf(now, id).filter((line) => !had.has(line));
			});
			this.pickAll(come);
			return;
		}
		const { lines: picked } = this;
		const next = this.all.flatMap(({ layer, line }) => {
			const lines = linesOf(now, layer);
			if (lines.includes(line)) return line;
			const had = linesOf(was, layer);
			const own = lines.length === had.length ? lines[had.indexOf(line)] : undefined;
			return own && !had.includes(own) ? own : [];
		});
		if (next.some((line, i) => line !== picked[i]) || next.length < picked.length)
			this.pickAll(next);
	}

	private rubOf(page: SketchPage): LineRub {
		const { host } = this;
		const view = host.view();
		const key = view ? [...view.eye, ...view.back, view.shot.width, view.shot.height].join() : "";
		const sketch = host.sketch();
		if (this.seen?.key !== key || this.seen.sketch !== sketch)
			this.seen = { key, sketch, rubs: new Map() };
		const { rubs } = this.seen;
		let rub = rubs.get(page.id);
		if (!rub) {
			rub = new LineRub(host.onPage(page), false);
			rubs.set(page.id, rub);
		}
		return rub;
	}
	/** The line nearest to a point of the page: of those as near, the thinnest, and then the uppermost. */
	private under(x: number, y: number, by: Pointed) {
		const pages = this.host.sketch().pages.filter(({ hidden }) => !hidden);
		for (const r of [...TRIES, LINES[by]]) {
			let best: { page: SketchPage; layer: SketchLayer; line: SketchLine } | null = null;
			for (const page of [...pages].reverse())
				for (const layer of [...page.layers].reverse()) {
					if (layer.hidden) continue;
					const rub = this.rubOf(page);
					for (let i = layer.lines.length - 1; i >= 0; i--) {
						const line = layer.lines[i];
						if (line.hidden || (best && line.wide >= best.line.wide)) continue;
						if (rub.touches(line, [x, y], r)) best = { page, layer, line };
					}
				}
			if (best) return best;
		}
		return null;
	}

	// -- where things are ------------------------------------------------------------------------

	private world({ paper }: Pick<Picked, "paper">, p: V3): Vec {
		return paper ? onPaper(paper, p[0], p[1]) : [p[0], p[1], p[2]];
	}
	/** A way in the world as one of the page's own. */
	private wayIn({ paper }: Pick<Picked, "paper">, d: Vec): Vec {
		return paper ? [dot(d, paper.right), dot(d, paper.up), 0] : d;
	}

	/** The points shown, those with the number of their key: an end always, and one too near the last not. */
	private keysSeen(): { k: number; p: Vec; x: number; y: number }[] {
		const { own, host } = this;
		const page = own && this.pageOf(own.page);
		if (!own || !page) return [];
		const on = host.onPage(page);
		const { q, keys, shut } = own.own;
		const out: { k: number; p: Vec; x: number; y: number }[] = [];
		keys.forEach((i, k) => {
			if (shut && k === keys.length - 1) return;
			const p = placeAt(q, i);
			const [x, y, studs] = on(p[0], p[1], p[2]);
			// Behind the camera.
			if (!(studs > 1e-5)) return;
			const end = k === 0 || k === keys.length - 1;
			const near = out.some((o) => Math.hypot(o.x - x, o.y - y) < APART);
			if (!end && k !== this.key && near) return;
			out.push({ k, p: this.world(own, p), x, y });
		});
		return out;
	}
	private keyAt(x: number, y: number, by: Pointed): number {
		let [best, near] = [-1, KEYS[by]];
		for (const one of this.keysSeen()) {
			const far = Math.hypot(one.x - x, one.y - y);
			if (far < near) [best, near] = [one.k, far];
		}
		return best;
	}
	/** The place of the line picked within reach of a point of the page; -1 for none. */
	private placeUnder(x: number, y: number, by: Pointed, own = this.own): number {
		const { host } = this;
		const page = own && this.pageOf(own.page);
		if (!own || !page) return -1;
		const on = host.onPage(page);
		const { q } = own.own;
		let best = -1;
		let near = Number.POSITIVE_INFINITY;
		let was: readonly [number, number, number] | null = null;
		for (let i = 0; i < countOf(q); i++) {
			const now = on(q[i * POINT], q[i * POINT + 1], q[i * POINT + 2]);
			if (!(now[2] > 1e-5)) {
				was = null;
				continue;
			}
			const [u, v] = was ? [now[0] - was[0], now[1] - was[1]] : [0, 0];
			const from = was ?? now;
			const t = Math.max(
				0,
				Math.min(1, ((x - from[0]) * u + (y - from[1]) * v) / (u * u + v * v || 1)),
			);
			const far = Math.hypot(x - from[0] - u * t, y - from[1] - v * t) - own.line.wide / 2 / now[2];
			if (far < near) [near, best] = [far, was && t < 0.5 ? i - 1 : i];
			was = now;
		}
		return near < LINES[by] ? best : -1;
	}

	/** Where the handles of all of it stand, and along what. */
	private target(own: Picked): Target {
		const { all } = this;
		const [low, high] = [
			[1e12, 1e12, 1e12],
			[-1e12, -1e12, -1e12],
		];
		for (const { own: one, paper } of all)
			for (let i = 0; i < countOf(one.q); i++) {
				const p = this.world({ paper }, placeAt(one.q, i));
				for (let c = 0; c < 3; c++) {
					low[c] = Math.min(low[c], p[c]);
					high[c] = Math.max(high[c], p[c]);
				}
			}
		const at = low.map((v, c) => (v + high[c]) / 2) as Vec;
		const base = { level: "shape" as const, picked: null, at, flat: false };
		const { paper, line } = own;
		if (paper) {
			const axes = [paper.right, paper.up, outOf(paper)];
			// It stays on its paper.
			const flat = [true, true, false];
			return { ...base, axes, own: axes, moves: flat, turns: [false, false, true], sizes: flat };
		}
		let axes: readonly Vec[] = WORLD;
		// Several lie each its own way: theirs are the place's.
		if (line.lies && all.length === 1) {
			const n = unit(line.lies.out);
			const up: V3 = Math.abs(n[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0];
			const y = unit(add(up, n, -dot(up, n)));
			axes = [unit(cross(y, n)), y, n];
		}
		return { ...base, axes: WORLD, own: axes, moves: WAYS, turns: WAYS, sizes: WAYS };
	}
	/** What a handle's drag is asked of: a shape whose four points say where any other goes. */
	private probe(target: Target): PathShape {
		const pts = [[0, 0, 0] as Vec, ...WORLD].map((p) => ({ p }));
		const [x, y, z] = target.own as readonly Vec[];
		const o: Vec = [target.at[0], target.at[1], target.at[2]];
		return { type: "path", pts, face: [0, 1, 0], s: PATH_STYLE, o, r: [x, y, z], piv: [0, 0, 0] };
	}

	// -- the hand --------------------------------------------------------------------------------

	/** The pointer is over `x`, `y` of the page, or null for off it. Answers whether that changed anything. */
	over(at: { x: number; y: number; by: Pointed } | null): boolean {
		const { hot: was } = this;
		this.hot = at && this.found(at.x, at.y, at.by);
		const now = this.hot;
		return !(
			was?.key === now?.key &&
			was?.line === now?.line &&
			sameGrip(was?.grip ?? null, now?.grip ?? null)
		);
	}
	/** Whether a press there would take hold of a line, or of a handle of one. */
	isOver(x: number, y: number, by: Pointed): boolean {
		return this.found(x, y, by) !== null;
	}
	private found(x: number, y: number, by: Pointed): NonNullable<LineEdit["hot"]> | null {
		const { own, does: mode, host } = this;
		const view = own && host.view();
		if (own && view && mode !== "pick") {
			const reach = Math.max(handleReach(by === "touch", view.scale), by === "pen" ? LINES.pen : 0);
			const grip = gripAt(this.target(own), mode, view, host.corner(x, y), reach);
			if (grip) return { grip };
		}
		if (own && mode === "pick") {
			const key = this.keyAt(x, y, by);
			if (key >= 0) return { key };
		}
		for (const one of this.all) if (this.placeUnder(x, y, by, one) >= 0) return { line: one.line };
		const other = this.under(x, y, by);
		return other && { line: other.line, page: other.page };
	}

	/** A press: takes hold of what is there. False for nothing: the view's. */
	take(x: number, y: number, by: Pointed): boolean {
		const { host } = this;
		const found = this.found(x, y, by);
		this.hot = found;
		this.pressed = found !== null;
		if (!found) return false;
		if (found.line && !this.lines.includes(found.line)) {
			const layer = this.layerOf(found.line);
			if (layer?.locked) {
				host.say(`${layer.name} is locked.`);
				return true;
			}
			this.pick(found.line);
		}
		const now = this.own;
		if (!now) return true;
		this.held = { x, y, was: now, rest: this.rest };
		const view = host.view();
		const { does } = this;
		// By a handle; or, where it is no point that is dragged, by any place of what is picked: it goes across the view.
		const grip: Grip | null =
			found.grip ?? (found.line && does !== "pick" ? { kind: "middle" } : null);
		if (grip && view) {
			const target = this.target(now);
			const [u, v] = host.corner(x, y);
			const mode = found.grip ? does : "move";
			const taken = { shape: this.probe(target), target, mode, reach: 0 };
			const drag = new GripDrag(grip, taken, view, { x: u, y: v, ray: host.ray(x, y) });
			this.held.grip = { drag, target, mode };
		} else if (found.key !== undefined) this.holdKey(found.key);
		else if (this.mode === "pick") this.held.at = this.placeUnder(x, y, by);
		return true;
	}

	private holdKey(k: number): void {
		const { own, held, host } = this;
		const view = host.view();
		this.key = k;
		if (!own || !held || !view) return;
		const p = this.world(own, placeAt(own.own.q, own.own.keys[k]));
		const { paper, line } = own;
		const to = unit(sub(view.eye, p));
		const out = paper ? outOf(paper) : line.lies?.out;
		const isSeen = (n: V3, least: number) => Math.abs(dot(unit(n), to)) > least;
		if (paper && out && !isSeen(out, FACES.paper)) {
			host.say("Turn the view to see the paper");
			return;
		}
		const n = unit(out && (paper || isSeen(out, FACES.line)) ? out : view.back);
		const up: V3 = Math.abs(n[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0];
		const y = unit(add(up, n, -dot(up, n)));
		const plane = { o: p, n, x: unit(cross(y, n)), y };
		const from = onPlane(view.eye, host.ray(held.x, held.y), p, n);
		if (!from) return;
		const shares = sharesOf(own.own, k);
		const start: Vec = [from[0], from[1], from[2]];
		held.key = { k, plane, from: start, shares, follows: this.followers(own, shares), on: null };
	}
	/** The lines that have an end on the one picked, where that goes along with what is held. */
	private followers(own: Picked, shares: Float64Array): Follow[] {
		const page = this.pageOf(own.page);
		if (!page || !this.host.joins()) return [];
		const { q } = own.own;
		const reach = Math.max(MEETS.studs, own.line.wide * MEETS.wide);
		const [low, high] = [0, 1].map((side) =>
			[0, 1, 2].map((c) => {
				let most = side ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY;
				for (let i = c; i < q.length; i += POINT)
					most = side ? Math.max(most, q[i]) : Math.min(most, q[i]);
				return most;
			}),
		);
		const out: Follow[] = [];
		for (const { lines, hidden, locked } of page.layers)
			for (const line of hidden || locked ? [] : lines) {
				if (line === own.line || line.hidden) continue;
				const last = countOf(line.points) - 1;
				const at = [0, last].map((i) => {
					const p = placeAt(line.points, i);
					// Of thousands of lines nearly all end nowhere near: only the others are asked place by place.
					if (p.some((v, c) => v < low[c] - reach || v > high[c] + reach)) return -1;
					let [best, near] = [-1, reach];
					for (let j = 0; j < countOf(q); j++) {
						const far = length(sub(p, placeAt(q, j)));
						if (far < near) [best, near] = [j, far];
					}
					return best >= 0 && shares[best] > 0 ? best : -1;
				});
				if (last < 1 || (at[0] < 0 && at[1] < 0)) continue;
				const was = bendable(line);
				const isEnd = at[0] >= 0;
				const each = sharesOf(was, isEnd ? 0 : was.keys.length - 1);
				out.push({ was, from: line, now: line, shares: each, at: isEnd ? at[0] : at[1] });
			}
		return out;
	}

	/** The hand has moved, with what it holds; `first`: only now enough to mean it. Answers what it has come to, in words. */
	drag(x: number, y: number, by: Pointed, first: boolean): string | null {
		const { held, host } = this;
		if (this.round) {
			this.round.push([x, y]);
			return null;
		}
		const view = host.view();
		if (!held || !view) return null;
		if (first && !held.grip && !held.key && held.at !== undefined && held.at >= 0 && this.own) {
			// Pulled: a point there, and that is what is held.
			const { own, key } = withKey(this.own.own, held.at);
			this.own = { ...this.own, own };
			this.holdKey(key);
		}
		if (held.grip) return this.dragAll(x, y, held.grip);
		if (held.key) this.dragKey(x, y, by, view, held.key);
		return null;
	}

	private dragKey(
		x: number,
		y: number,
		pointed: Pointed,
		view: GripView,
		key: NonNullable<Held["key"]>,
	): void {
		const { own, host } = this;
		if (!own) return;
		const { k, plane, from, shares, follows } = key;
		const to = onPlane(view.eye, host.ray(x, y), plane.o, plane.n);
		if (!to) return;
		const { keys, shut } = own.own;
		const isEnd = !shut && (k === 0 || k === keys.length - 1);
		const others = [own.line, ...follows.map(({ now }) => now)];
		key.on = isEnd && !own.paper && host.joins() ? host.near(x, y, pointed, others) : null;
		const by = key.on ? sub(key.on, plane.o) : sub(to, from);
		// It was taken hold of with all as it was then: nothing adds up.
		const before = this.held?.was.own.q ?? own.own.q;
		const way = this.wayIn(own, by);
		const q = pulled(before, shares, way);
		const next = follows.map((one) => {
			const part = way.map((v) => v * shares[one.at]);
			return { ...one, now: bentLine(one.from, { q: pulled(one.was.q, one.shares, part) }) };
		});
		this.put({ ...own.own, q }, bentLine(own.line, { q }), next, follows);
		key.follows = next;
	}

	private dragAll(
		x: number,
		y: number,
		{ drag, target, mode }: NonNullable<Held["grip"]>,
	): string | null {
		const { own, held, host } = this;
		const [u, v] = host.corner(x, y);
		const to = drag.to({ x: u, y: v, ray: host.ray(x, y) }, host.snaps());
		if (!own || !held || !to?.shape) return null;
		const [o, ...ways] = partPlaces(to.shape);
		const steps = ways.map((p) => sub(p, o));
		const { at, own: axes } = target;
		const turned = (d: V3): Vec =>
			axes.reduce<Vec>((sum, axis, i) => add(sum, steps[i], dot(d, axis)), [0, 0, 0]);
		const moved = (p: V3): Vec => add(o, turned(sub(p, at)));
		// Wider with all of it, and as wide as it was where it grows one way alone.
		const sizes = steps.map(length);
		const all = mode === "size" && Math.max(...sizes) - Math.min(...sizes) < 1e-6;
		const by = sub(o, at);
		const slides = mode === "move" ? this.slides() : null;
		const next = [held.was, ...held.rest].map((was, i): Picked => {
			const q = was.own.q.slice();
			const { paper, line } = was;
			for (let k = 0; k < countOf(q); k++) {
				const p = moved(this.world(was, placeAt(was.own.q, k)));
				q.set(paper ? this.wayIn(was, sub(p, paper.at)) : p, k * POINT);
			}
			const { lies, view } = line;
			const goes = slides?.[i] ?? false;
			const now: SketchLine = {
				...line,
				wide: line.wide * (all ? sizes[0] : 1),
				...(lies
					? {
							lies: {
								...lies,
								out: mode === "turn" ? unit(turned(lies.out)) : lies.out,
								eye: goes ? add(lies.eye, by) : lies.eye,
							},
						}
					: {}),
				// With all that it belongs to, it is gone back to from beside where it is now.
				...(view && goes ? { view: { ...view, eye: add(view.eye, by) } } : {}),
			};
			return { ...was, line: bentLine(now, { q }), own: { ...was.own, q } };
		});
		this.putAll(next);
		this.stands = o;
		return to.said;
	}
	/** Where the handles stand while all of it is held. */
	private stands: Vec | null = null;
	/** Of each that is picked, whether all it belongs to is: nothing of that stays behind. */
	private slides(): boolean[] {
		const { lines } = this;
		const own = new Set(lines);
		const page = this.own && this.pageOf(this.own.page);
		const stay = new Set(
			page?.layers
				.flatMap((layer) => layer.lines)
				.filter((line) => !own.has(line))
				.map(({ lies }) => lies?.group),
		);
		return lines.map(({ lies }) => !stay.has(lies?.group));
	}
	/** All that are picked are `next` now, each in its own place. */
	private putAll(next: readonly Picked[]): void {
		const { host, lines } = this;
		const to = new Map(lines.map((line, i) => [line, next[i].line]));
		const on = new Set(next.map(({ layer }) => layer));
		let sketch = host.sketch();
		for (const id of on)
			sketch = withLinesOf(sketch, id, (all) => all.map((one) => to.get(one) ?? one));
		[this.own, ...this.rest] = next;
		host.put(sketch);
	}

	/** The line picked is `line` now, and those that follow it what they are now. */
	private put(own: Bendable, line: SketchLine, follows: readonly Follow[], was: readonly Follow[]) {
		const { own: picked, host } = this;
		if (!picked) return;
		const to = new Map([[picked.line, line]]);
		follows.forEach(({ now }, i) => to.set(was[i].now, now));
		let sketch = host.sketch();
		for (const { layers } of sketch.pages)
			for (const { id, lines } of layers)
				if (lines.some((one) => to.has(one)))
					sketch = withLinesOf(sketch, id, (all) => all.map((one) => to.get(one) ?? one));
		this.own = { ...picked, line, own };
		host.put(sketch);
	}

	/** The last press was on something: the tap it was is no tap beside the line. */
	pressed = false;

	/** Let go. Answers whether anything is another for it. */
	release(): boolean {
		const { held, own } = this;
		this.held = this.hot = this.stands = null;
		return (
			!!held && (held.was.line !== own?.line || held.rest.some((one, i) => one !== this.rest[i]))
		);
	}
	/** As if it had never been taken hold of: the sketch is put back by who keeps it. */
	drop(): void {
		if (this.held) [this.own, this.rest] = [this.held.was, this.held.rest];
		this.held = this.hot = this.stands = this.round = null;
		this.key = Math.min(this.key, (this.own?.own.keys.length ?? 0) - 1);
	}

	/** How far what is held may go and still be tapped; undefined for as far as anything. */
	slop(x: number, y: number, by: Pointed): number | undefined {
		const { held, tapped } = this;
		if (!held || held.grip) return undefined;
		const again =
			tapped &&
			performance.now() - tapped.ms < TWICE.ms &&
			Math.hypot(x - tapped.x, y - tapped.y) < TWICE[by];
		return again ? TWICE[by] : held.key ? undefined : TAPS[by];
	}
	/** A press let go where it was. A second in the same place puts a point there, or takes the one away. Answers what is to be said of it, and whether it changed the line. */
	tap(x: number, y: number, by: Pointed): { said?: string; changed: boolean } {
		const { own, mode } = this;
		// One of several, tapped, is picked by itself.
		if (this.rest.length > 0) {
			const one = this.all.find((each) => this.placeUnder(x, y, by, each) >= 0);
			if (one) this.pick(one.line);
			return { changed: false };
		}
		if (!own || mode !== "pick") return { changed: false };
		const key = this.keyAt(x, y, by);
		const at = key < 0 ? this.placeUnder(x, y, by) : -1;
		if (key < 0) this.key = -1;
		if (key < 0 && at < 0) return { changed: false };
		const ms = performance.now();
		const [{ tapped: was }, on] = [this, key >= 0 ? `point ${key}` : "line"];
		const twice =
			was?.on === on && ms - was.ms < TWICE.ms && Math.hypot(x - was.x, y - was.y) < TWICE[by];
		this.tapped = twice ? null : { ms, x, y, on };
		if (!twice) return { changed: false };
		if (key >= 0) return this.takePoint();
		const next = withKey(own.own, at);
		this.own = { ...own, own: next.own };
		this.key = next.key;
		return { said: "A point more. Drag it", changed: false };
	}
	/** The point last taken hold of, taken away: the line goes on past where it was. */
	takePoint(): { said?: string; changed: boolean } {
		const { own, key } = this;
		const next = own && key >= 0 ? withoutKey(own.own, key) : null;
		if (!own || !next)
			return { said: "An end stays. Rub it out to make the line shorter", changed: false };
		this.key = -1;
		this.put(next, bentLine(own.line, next), [], []);
		return { said: "The point is gone. Undo brings it back", changed: true };
	}

	// -- what else may be done with it -----------------------------------------------------------

	/** Another colour, width or strength, for all that are picked. */
	set(patch: Partial<Pick<SketchLine, "colour" | "strong" | "wide">>): void {
		if (this.own)
			this.putAll(this.all.map((one) => ({ ...one, line: keptLine({ ...one.line, ...patch }) })));
	}
	/** Taken away. */
	remove(): void {
		const { all, host } = this;
		const gone = new Set(this.lines);
		this.pick(null);
		let sketch = host.sketch();
		for (const id of new Set(all.map(({ layer }) => layer)))
			sketch = withLinesOf(sketch, id, (lines) => lines.filter((line) => !gone.has(line)));
		if (gone.size > 0) host.put(sketch);
	}
	/** The same again, a little to the side so that it is seen, and picked in place of what it was made from. */
	duplicate(): void {
		const { host, own } = this;
		const view = host.view();
		if (!own || !view) return;
		const right = unit(cross([0, 1, 0], view.back));
		const aside: V3 = Number.isFinite(right[0]) ? right : [1, 0, 0];
		const by = scaled(add(aside, cross(view.back, aside), 1), ASIDE * this.pixel);
		const { sketch, lines } = copied(host.sketch(), this.lines, by);
		host.put(sketch);
		this.pickAll(lines);
	}

	// -- what is seen of it ----------------------------------------------------------------------

	/** Into the view: the handles of all of it. */
	draw3d(built: HandleBuilder): void {
		const { own, does: mode, held, host } = this;
		const view = host.view();
		if (!own || !view || mode === "pick") return;
		const target = held?.grip
			? { ...held.grip.target, at: this.stands ?? held.grip.target.at }
			: this.target(own);
		drawGrips(built, target, held?.grip?.mode ?? mode, view, {
			hot: held?.grip?.drag.grip ?? this.hot?.grip ?? null,
			held: !!held?.grip,
		});
	}
	look(): EditSeen | null {
		const { own, hot, held, mode } = this;
		const placesOf = (line: Bendable, paper: Paper | null) =>
			Array.from({ length: countOf(line.q) }, (_, i) => this.world({ paper }, placeAt(line.q, i)));
		const other = hot?.line && !this.lines.includes(hot.line) ? hot : null;
		const { round } = this;
		if (!own && !other && !round) return null;
		const key = held?.key;
		const isOn = (k: number) => k === this.key;
		const keys = own && mode === "pick" && this.rest.length === 0 ? this.keysSeen() : [];
		const at = key && keys.find(({ k }) => k === key.k)?.p;
		return {
			line: own ? placesOf(own.own, own.paper) : [],
			more: this.rest.map((one) => placesOf(one.own, one.paper)),
			keys: keys.map(({ k, p }) => ({ p, on: isOn(k), hot: hot?.key === k || key?.k === k })),
			over: other?.line ? placesOf(bendable(other.line), other.page?.paper ?? null) : null,
			round: round?.map(([x, y]) => this.host.corner(x, y)) ?? null,
			flat: key && at ? { ...key.plane, at, on: key.on } : null,
		};
	}
}
