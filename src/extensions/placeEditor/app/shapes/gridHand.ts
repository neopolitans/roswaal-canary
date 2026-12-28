/**
 * The grid in Shapes: whether it is out, the sheet that was put there by
 * hand, and where on the page it is shown. What it shows is what a line begun
 * there would be drawn on, asked of the line's own rules (`begun`,
 * `wetBegun`); how a sheet turns and moves is `grid.ts`'s.
 */

import { sizedStyle } from "../../../../core/flow/brush.js";
import type { Vec } from "../../../../core/flow/recipe.js";
import { aheadOf, stoodBack } from "../../../../core/sketches/stood.js";
import type { BrushHand } from "./brushHand.js";
import { isLine } from "./brushHand.js";
import { begun, type Follow, gapsOf, type Hit, type LineHost, type Sheet } from "./drawing.js";
import { feltRound, startsOn } from "./feel.js";
import {
	type Along,
	countedFrom,
	farOf,
	keepGrid,
	keptGrid,
	linesOn,
	nextSheet,
	pushed,
	sheetAt,
	sheetName,
	squareOn,
} from "./grid.js";
import type { SheetSeen } from "./overlay.js";
import { acrossOf, add, dot, length, lieOff, unit, type V3 } from "./strokes.js";
import { wetBegun } from "./wet.js";

/** Where the camera is, and what it looks at. */
export interface Pose {
	target: V3;
	yaw: number;
	pitch: number;
	dist: number;
}

export interface GridHost {
	line: LineHost;
	/** What a line begun now is drawn with. */
	brushes: BrushHand;
	follow(): Follow;
	/** Whatever else what is there depends on: another one, and it is asked again. */
	stand(): readonly unknown[];
	/** The step of the snap, studs; 0 for none. */
	snap(): number;
	/** The middle of the view, on the page. */
	middle(): { x: number; y: number } | null;
	fly(to: Pose): Pose;
	redraw(): void;
	/** What the panel shows of it is another. */
	changed(): void;
}

/** What the panel shows of it. */
export interface GridState {
	name: string;
	/** It was put there by hand. */
	put: boolean;
	/** How far off it is, studs. */
	far: number | null;
	/** The camera was put square to it. */
	square: boolean;
}

/** What there is at a place of the page. */
export interface Shown {
	sheet: Sheet;
	/** The face of something, and not a sheet in the air. */
	on: boolean;
	/** What a line there hangs from. */
	tied: Vec | null;
	is?: "land" | "water";
}

/** What a line lies on where that is what is there. */
const NAMES = { land: "Land", water: "Water", thing: "Surface" };
/** Terrain is looked for as far as a line looks, studs. */
const REACH = 4000;
/** How long the camera takes to be square to it, in milliseconds. */
const FLIES = 400;
/** How often its numbers are said while they change, in milliseconds. */
const SAYS = 140;

export class GridHand {
	private out = keptGrid();
	private put: Sheet | null = null;
	/** Where on the page it is: under the hand, or where that was last. */
	private spot: { x: number; y: number } | null = null;
	private asked: { by: readonly unknown[]; shown: Shown | null } | null = null;
	private asking = false;
	private squared: { from: Pose; n: Vec; since: number } | null = null;
	/** Its key is down: whether it was out before, and whether something was done with it since. */
	private key: { was: boolean; used: boolean } | null = null;
	private said = "";
	private saidAt = 0;
	private timer: ReturnType<typeof setTimeout> | undefined;

	constructor(
		private readonly host: GridHost,
		private readonly now: () => number = () => performance.now(),
	) {}

	get on(): boolean {
		return this.out;
	}
	/** The one a line keeps to. */
	get kept(): Sheet | null {
		return this.out ? this.put : null;
	}
	/** Its key is held: a scroll moves it. */
	get holds(): boolean {
		return this.key !== null;
	}

	set(on: boolean): void {
		if (on === this.out) return;
		this.out = on;
		keepGrid(on);
		this.another();
	}
	/** Its key pressed and let go: out, or away where nothing was done with it held. */
	hold(on: boolean): void {
		const { key } = this;
		if (on) {
			if (key) return;
			this.key = { was: this.out, used: false };
			this.set(true);
			return;
		}
		this.key = null;
		if (key?.was && !key.used) this.set(false);
	}

	over(x: number, y: number): void {
		this.spot = { x, y };
	}

	private another(): void {
		this.asked = null;
		this.host.changed();
		this.host.redraw();
	}

	private along(): (Along & { back: V3; x: number; y: number }) | null {
		const { line, middle } = this.host;
		const at = this.spot ?? middle();
		if (!at) return null;
		const { eye, back } = line.look();
		return { eye, back, dir: line.ray(at.x, at.y), ...at };
	}

	/**
	 * What a line begun where the hand is would be drawn on. Terrain answers a
	 * little later: until then it is what it was, and does not leap twice.
	 */
	shown(): Shown | null {
		const along = this.along();
		if (!along) return null;
		const { eye, back, dir, x, y } = along;
		const { host, put, asked } = this;
		const { brush, size } = host.brushes;
		const by = [x, y, ...eye, ...back, put, brush, size, host.follow(), ...host.stand()];
		if (asked && by.every((one, i) => one === asked.by[i])) return asked.shown;
		if (this.asking) return asked?.shown ?? null;
		const free = put !== null || (isLine(brush) && host.follow() === "off");
		const met = free ? null : host.line.ground(eye, dir);
		const wide = isLine(brush) ? acrossOf(sizedStyle(brush.s, size.width, size.thick)) : 0;
		const felt =
			free || !isLine(brush) || host.follow() === "on"
				? null
				: feltRound(host.line, { x, y, finger: false, wide, gaps: gapsOf(brush) });
		const long = length(dir);
		const terrain = free
			? null
			: host.line.terrain(eye, unit(dir), met ? met.t * long : REACH + stoodBack());
		if (!terrain) {
			this.asked = { by, shown: this.begins(along, startsOn(felt, met)) };
			return this.asked.shown;
		}
		this.asking = true;
		void terrain
			.catch(() => null)
			.then((hit) => {
				this.asking = false;
				const best = hit ? { t: hit.t / long, normal: hit.normal, id: -1 } : met;
				this.asked = { by, shown: this.begins(along, startsOn(felt, best)) };
				host.redraw();
			});
		return asked?.shown ?? null;
	}

	private begins({ eye, back, dir }: Along & { back: V3 }, met: Hit | null): Shown | null {
		const { line, brushes, follow } = this.host;
		const { brush, size } = brushes;
		if (!isLine(brush)) {
			const at = met && add(eye, dir, met.t);
			const p = wetBegun(line, brush.kind, { eye, ray: dir, met: at });
			return { sheet: { p, n: [0, 1, 0] }, on: met !== null, tied: null };
		}
		const style = sizedStyle(brush.s, size.width, size.thick);
		const from = begun(line, { brush, style, follow: follow() }, { eye, back, dir, met });
		if (!from) return null;
		const { at, on, face, sheet, tied } = from;
		if (!on) return { sheet: { p: at, n: sheet }, on: false, tied };
		const sheetOn = { p: add(at, face, -lieOff(style)), n: face };
		return { sheet: sheetOn, on: true, tied: null, is: on.is };
	}

	/** It put where it is shown, by `how`; as it was where that is nowhere. */
	private move(how: (sheet: Sheet, along: Along & { back: V3 }) => Sheet): boolean {
		const along = this.along();
		if (!this.out || !along) return false;
		if (this.key) this.key.used = true;
		const from = this.put ?? this.shown()?.sheet;
		if (!from) return false;
		this.put = how(from, along);
		this.another();
		return true;
	}
	/** So many steps further off, or nearer. */
	push(steps: number): void {
		this.move((sheet, along) => pushed(sheet, along, steps, this.host.snap()));
	}
	/** So far off, studs. */
	setFar(far: number): void {
		this.move((sheet, along) => sheetAt(sheet, along, far, this.host.snap()));
	}
	/** The next way it may face, through where the hand is. On the land it is put there first, as that slopes. */
	next(): void {
		const shown = this.put ? null : this.shown();
		if (shown?.is) {
			this.slope = shown.sheet.n;
			return void this.move((sheet) => sheet);
		}
		const face = this.put ? this.slope : (shown?.on && shown.sheet.n) || null;
		this.move((sheet, along) => {
			const far = farOf(sheet, along);
			const p = far === null ? sheet.p : add(along.eye, unit(along.dir), far + stoodBack());
			return nextSheet({ p, n: sheet.n }, { ...along, face });
		});
	}
	/** How the land it was put on slopes: one of the ways it may face. */
	private slope: Vec | null = null;
	/** What is there is asked again. */
	again(): void {
		this.another();
	}
	/** Wherever a line would be by itself again. */
	free(): void {
		this.put = null;
		this.slope = null;
		this.another();
	}
	/** The camera square to it, and back to where it was. */
	square(): void {
		const { host } = this;
		if (this.isSquare() && this.squared) {
			host.fly(this.squared.from);
			this.squared = null;
			return this.another();
		}
		const along = this.along();
		if (!along || !this.move((sheet) => sheet) || !this.put) return;
		const to = squareOn(this.put, along, along.back);
		if (!to) return;
		const { eye, dist, target } = host.line.look();
		// As far off by the lens there is.
		const from = host.fly({
			...to,
			dist: (to.dist * dist) / (aheadOf(length(add(eye, target, -1))) || 1),
		});
		this.squared = { from, n: this.put.n, since: this.now() };
		// The place it was looked at is the middle now.
		this.spot = host.middle();
		this.another();
	}
	private isSquare(): boolean {
		const { squared, host } = this;
		if (!squared) return false;
		if (this.now() - squared.since < FLIES) return true;
		return Math.abs(dot(squared.n, host.line.look().back)) > 0.998;
	}

	/** What is drawn of it: with `drawn`, that of the line in hand. */
	seen(drawn: { sheet: (Sheet & { on: boolean }) | null; x: number; y: number } | null) {
		const { line, snap } = this.host;
		const { eye, back } = line.look();
		const found = drawn
			? drawn.sheet && { sheet: drawn.sheet, on: drawn.sheet.on, tied: null }
			: this.shown();
		const spot = drawn ?? this.spot ?? this.host.middle();
		if (!found || !spot) return null;
		const { sheet, on, tied } = found;
		const along = { eye, dir: line.ray(spot.x, spot.y) };
		const far = farOf(sheet, along);
		const at = far === null ? null : add(eye, unit(along.dir), far + stoodBack());
		const guide: Omit<SheetSeen, "x" | "y"> = {
			at,
			plane: { o: countedFrom(sheet), ...linesOn(sheet.n, back) },
			light: drawn ? 0.6 : 1,
			touched: tied
				? [{ p: tied, built: null }]
				: on && at && !drawn
					? [{ p: at, built: "edge" }]
					: [],
			cell: snap() || undefined,
			far: on ? null : far,
		};
		return { guide, spot };
	}

	/** What the panel shows; null while it is not out. */
	state(): GridState | null {
		if (!this.out) return null;
		const { put } = this;
		const along = this.along();
		const found = this.shown();
		const sheet = put ?? found?.sheet;
		return {
			name:
				!put && found?.on
					? NAMES[found.is ?? "thing"]
					: sheet && along
						? sheetName(sheet.n, along.back)
						: "Grid",
			put: put !== null,
			far: sheet && along ? farOf(sheet, along) : null,
			square: this.isSquare(),
		};
	}
	/** Asked in each frame: whether what the panel shows is another, now and then while that goes on. */
	saysMore(): boolean {
		const now = this.state();
		const say = now ? `${now.name}|${now.put}|${now.square}|${now.far?.toPrecision(2)}` : "";
		if (say === this.said) return false;
		clearTimeout(this.timer);
		if (this.now() - this.saidAt < SAYS) {
			this.timer = setTimeout(() => this.host.redraw(), SAYS);
			return false;
		}
		this.said = say;
		this.saidAt = this.now();
		return true;
	}
	end(): void {
		clearTimeout(this.timer);
	}
}
