/**
 * Shapes being worked on in the 3D view: what the hands do to the sculpture,
 * the pieces it comes to as the view draws them, and Make.
 *
 * The geometry is `core/flow`'s, whose hand each pointer is `hands.ts`'s, the
 * sculpture and its undo `sculpture.ts`'s, its grips `grips.ts`'s, and the
 * mode's bars and panels `SculptBar.tsx`'s and `ShapesPanel.tsx`'s. The
 * controller makes a session as the tool is brought out, and asks it for a
 * frame's changes as it draws one. Nothing here changes the place: Make hands
 * over the recipes.
 */

import {
	beforeSaid,
	type PlaceNext,
	type PlaceSteps,
	placeStepSaid,
} from "../../../../app/placeHistory.js";
import { ASK_WAITS, StepAsk } from "../../../../app/stepOrder.js";
import { hangPath } from "../../../../core/flow/above.js";
import { byItsEnds, pointsOf } from "../../../../core/flow/alongSketch.js";
import { type Brush, restyled, sizedStyle } from "../../../../core/flow/brush.js";
import { type AnyBrush, NEW_BRUSH } from "../../../../core/flow/brushFile.js";
import { dabRadius } from "../../../../core/flow/dabs.js";
import { drapePath, type Ground, groundOf, grounds } from "../../../../core/flow/drape.js";
import { countPieces, withinMost } from "../../../../core/flow/most.js";
import { type FlowPiece, PieceWriter } from "../../../../core/flow/pieces.js";
import {
	type FlowShape,
	hasDetail,
	type PathShape,
	type PathStyle,
	type Vec,
	type WaterShape,
} from "../../../../core/flow/recipe.js";
import { drawnOver } from "../../../../core/flow/redraw.js";
import { seenBy } from "../../../../core/flow/seen.js";
import { shapeFoot, writeShape } from "../../../../core/flow/shape.js";
import type { Standing } from "../../../../core/flow/tie.js";
import {
	flipShape,
	into,
	moveShape,
	outOf,
	shapeAxes,
	shapePivot,
	tidyShape,
} from "../../../../core/flow/transform.js";
import { waterShape } from "../../../../core/flow/waterBrush.js";
import {
	bandOf,
	joinedOn,
	Post,
	reaching,
	strandsOf,
	type Thing,
	tiedOn,
	type Way,
} from "../../../../core/flow/wind.js";
import type { DrawnFrom } from "../../../../core/sketches/sketch.js";
import { isFarBack, offOf, stoodBack } from "../../../../core/sketches/stood.js";
import { sceneBox } from "../../core/isolate.js";
import { type PlaceScene, SCENE_KINDS, SCENE_STRIDE } from "../../core/scene.js";
import { shownGizmos } from "../../gizmoColours.js";
import { lowMemory, touchScreen } from "../../touch.js";
import type { SketchBook } from "../sketches/book.js";
import { type AfterUse, afterUse, setAfterUse } from "../sketches/used.js";
import { rayHit } from "../viewport/geometry.js";
import type { HandleBuilder } from "../viewport/handles.js";
import { screenPoint, type ViewShot } from "../viewport/marquee.js";
import type { ViewRenderer } from "../viewport/view.js";
import { type HandWords, sayAtHand } from "./AtHand.jsx";
import { lyingOn } from "./along.js";
import { type BrushHand, brushHand, isLine } from "./brushHand.js";
import type { Clean } from "./clean.js";
import {
	begun,
	Drawing,
	type Eye,
	type Follow,
	gapsOf,
	type Hit,
	isForAir,
	type LineHost,
	nearTo,
	seedAt,
	strayOf,
	TERRAIN,
} from "./drawing.js";
import { Editing, stepsFor } from "./editing.js";
import { feltRound, hitsAlong, isParted, startsOn, stepAt } from "./feel.js";
import { floorGround, stood } from "./floor.js";
import { followable, type Lit, SketchFollow } from "./followSketch.js";
import { GridHand, type GridState, type Pose } from "./gridHand.js";
import { ringAtHand } from "./handAsks.js";
import { type HandEvent, Hands, type HandsHost, type Hover } from "./hands.js";
import type { Held } from "./held.js";
import { HOVER_CLEAR, HOVER_MOST, HoverBrush } from "./hoverBrush.js";
import { endsOf, isOfBrush, type LineEnd, PlaceLines, wayOut } from "./lineEnds.js";
import { LiveRows, rowOfShape, shapeOfRow } from "./liveRows.js";
import { type SheetSeen, studsSaid, type Tell } from "./overlay.js";
import { Patches } from "./patches.js";
import { choosePen, deafWords, keepPen, keptPen, onPen, penKind, penOf, penSeen } from "./pen.js";
import {
	areSharp,
	LINE_STEPS,
	linesOf,
	lineThrough,
	makeSharp,
	type Parts,
	partsIn,
	ringAdded,
	tautLine,
	withoutPicked,
} from "./picking.js";
import {
	keptRubber,
	madeParts,
	Rub,
	type Rubber,
	rubberRound,
	rubberSet,
	rubberStep,
	TWICE,
} from "./rubHand.js";
import {
	type ArrangeMode,
	firstRings,
	type Origin,
	type SculptTool,
	type Sculpture,
} from "./sculpture.js";
import { type Dyed, isDyed, nameOfShape } from "./settings.js";
import {
	acrossOf,
	add,
	between,
	cross,
	dot,
	lean,
	length,
	lieOff,
	onPlane,
	type PenChoice,
	roundTo,
	scaled,
	sub,
	thickest,
	unit,
	type V3,
	widest,
} from "./strokes.js";
import { heapThing, partThing, shapeThing } from "./things.js";
import { setThroughWater, throughWater } from "./throughWater.js";
import { nameOfReal, REAL_MOST, styleOfTips, type TipPiece, type TipThing } from "./tipFrom.js";
import { isWater, waterSize, waterSized } from "./water.js";
import { WetStroke } from "./wet.js";

/** What Make sends. */
export interface ShapesMade {
	/** What the step that puts them in the place is known by. */
	id?: string;
	shapes: FlowShape[];
	counts: number[];
	collide: boolean;
	/** What was put on those stays where it is. */
	carry?: false;
	/** The parts of brushes that have real ones, by what the recipes call them. */
	real?: Record<string, string>;
	replaces?: number[];
}

/** A shape made before, as it is read back from its Model: see `ShapeRead` (`src/app/api.ts`). */
export type ShapeBack =
	| {
			shape: FlowShape;
			same: boolean;
			changes: readonly string[];
			collide: boolean;
			/** The real parts its brush lays, as a model file in base64. */
			real?: string;
	  }
	| { problem: string }
	| null;

/** One taken up that was changed by hand since: what is to be done is asked. */
export interface Asking {
	row: number;
	name: string;
	changes: readonly string[];
	shape: FlowShape;
}

/** What a session asks of the view it is in. Places on the view are in CSS pixels of the page. */
export interface ShapesHost
	extends Pick<
		HandsHost,
		"capture" | "turn" | "pan" | "zoom" | "pose" | "letGo" | "give" | "onStick"
	> {
	canvas(): HTMLElement | null;
	view(): ViewRenderer | null;
	/** The place as the view draws it, without the shapes, and without the Models `rows`: those they were taken up from. */
	scene(): PlaceScene | null;
	without(rows: readonly number[]): void;
	/** The version of the place it is, and every Model in it that keeps a shape. */
	stamp(): string;
	shapeRows(): number[];
	/** The one of those that the part `id` is in, or -1; and what it is called. */
	madeAt(id: number): number;
	nameOf(row: number): string;
	/** The shapes those Models were made from. */
	read(rows: readonly number[]): Promise<ShapeBack[]>;
	/** One of them is under the pointer: outlined, or none is. */
	outline(row: number | null): void;
	look(): Eye;
	/** The camera as it is, for a shape to keep. */
	from?(): DrawnFrom;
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
	/** The pointer is over a handle, or over what a click picks, or off both. */
	pointing(on: "handle" | "pick" | null): void;
	gizmoSize(): number;
	/** How high Isolate's grid is; null without one. */
	grid(): number | null;
	/** The camera to another place in a moment; answers where it was. */
	fly(to: Pose): Pose;
	/** Where a ray meets Terrain as it is drawn, or its water; null for neither within `most` of its lengths. */
	land?(eye: V3, dir: V3, most: number): (Pick<Hit, "t" | "normal"> & { water: boolean }) | null;
	/** There is water here. */
	water?(): boolean;
	/** And its colour; null where there is none. */
	waterColour?(): string | null;
	/** Where a ray meets Terrain, asked of the place; null in one with none, and where `land` has it. */
	ground(eye: V3, dir: V3, most: number): ReturnType<LineHost["terrain"]>;
	/** Every row of the outermost Model the part `id` is in, itself among them. */
	around(id: number): ReadonlySet<number>;
	redraw(): void;
	/** Sends it; answers whether it was made. With no shapes, those it replaces only go. */
	make(made: ShapesMade): Promise<boolean>;
	/** What was made as `id` taken out of the place again; false where it is in it still, with other changes after it. A number: so many shapes of it were still there, the others undone one by one. */
	unmake(id: string): boolean | number;
	/** And put in it again, `count` shapes; false where it cannot be. */
	remake(id: string, count: number): boolean;
	/** What is sketched in the place, whose lines a brush may follow. */
	sketch?(): SketchBook | null;
	/** The place's own steps, where they can be taken from here. */
	place?: PlaceSteps;
	/** What there is to be seen of them is another. */
	built?(): void;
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
	/** Every point of a line is out, and not only those that matter. */
	every: boolean;
	/** What is open is of the shape picked, and not of what is in hand. */
	ofPick: boolean;
	/** How many points of a line have been put down by taps, while there may be more. */
	points: number;
	looping: boolean;
	/** Every drag turns the view. */
	looking: boolean;
	/** A key has been pressed: they are shown on the buttons, for a hand with no mouse too. */
	keys: boolean;
	collide: boolean;
	/** What lies on a shape goes along with it. */
	carry: boolean;
	canUndo: boolean;
	canRedo: boolean;
	/** How wide and how thick the line in hand is, studs; null where it has none. */
	wide: number | null;
	thick: number | null;
	follow: Follow;
	/** Pieces there are, and those of the shape picked. */
	count: number;
	/** They are more than this device bears with ease. */
	much: boolean;
	pickCount: number;
	/** A pen has been seen, what of it is used, and whether fingers draw beside it. */
	penSeen: boolean;
	pen: PenChoice;
	fingersDraw: boolean;
	/** Said for a moment, in place of what the tool in hand does. */
	said: string | null;
	making: boolean;
	/** There is something to make: a shape, or one taken up that is to go. */
	some: boolean;
	/** Something of it is not in the place yet. */
	waits: boolean;
	asking: Asking | null;
	/** Nothing but the drawing is on the screen. */
	bare: boolean;
	open: Open;
	/** The brushes stay out while a line is drawn. */
	pinned: boolean;
	/** The brush in hand, and how many times its own size it is drawn. */
	brush: AnyBrush;
	brushSize: BrushHand["size"];
	rubber: Rubber;
	/** The grid a line is drawn on, while it is out. */
	grid: GridState | null;
	/** One of them is lit: a tap follows it. */
	follows: boolean;
	/** Lines are sketched here that a brush may follow: whether it does, what becomes of them then, and how many are used; null for none. */
	sketched: { follow: boolean; after: AfterUse; used: number } | null;
	/** Lines go through water, or lie on it; null where there is none. */
	through: boolean | null;
	/** The last line, kept still at its end and made clean: for a moment it can be changed for another. */
	tidy: TidyState | null;
	/** The last line goes over one thing: how it goes by that, for a moment, while it can go another way. */
	round: Way | null;
	/** How a line is made clean has not been found yet, and a few have been drawn. */
	teach: boolean;
}

export interface TidyState {
	name: string;
	/** What else it may be, by name. */
	also: string[];
	closed: boolean;
	/** Its points are being dragged. */
	edit: boolean;
}

/** What is open over the edge: the brushes, a brush's settings, the colours, or what of the pen is used. */
const PINNED = "roswaal.shapes.pinned";
function keptPinned(): boolean {
	try {
		return localStorage.getItem(PINNED) === "on";
	} catch {
		return false;
	}
}
function keepPinned(on: boolean): void {
	try {
		localStorage.setItem(PINNED, on ? "on" : "off");
	} catch {
		// Storage that refuses: it lasts as long as the page.
	}
}

export type Open = "brushes" | "studio" | "colour" | "pen" | "picked" | null;

/** Pieces, all told, that a device shows and makes with no wait to speak of. More are only that: nothing is refused for it. */
const MUCH = { small: 12_000, large: 40_000 };

/** How long what an undo did is said, in milliseconds. */
const STEP_SAID = 1600;
const plural = (name: string) => {
	const small = name.toLowerCase();
	return small.endsWith("s") || small === "swell" ? small : `${small}s`;
};
/** How often the counts are said while a hand moves, in milliseconds. */
const SAY_EVERY = 120;
/**
 * How long the hands rest before what is drawn casts its shadow, in ms: the
 * maps are the whole place's, and are not drawn again between two strokes.
 */
export const SHADE_REST = 600;
/** How long what was made may take to be drawn before the shapes go anyway. */
const MADE_WAIT = 4000;

/** How long a line made clean can be changed for another shape, in milliseconds. */
const TIDY_LASTS = 6000;
/** How long after its last move the clean shape is laid on what is there, and how often a pen kept still is looked at. */
const TIDY_LAID = 110;
const PEEK = 50;
/** A line no further off the grid than this, studs, lies on it. */
const ON_FLOOR = 2;
/** How near the end of a line one begins that goes on with it, in pixels. */
const ENDS = { pen: 16, finger: 26 };
/** And how near one shows itself, before that. */
const NEARS = 60;
/** What a post or a beam covers of an end that is on it, studs, and a share of how far off that is. */
const COVERS = { studs: 1.5, share: 0.02 };
/** Two taps this close together, in milliseconds and in pixels, are one of two: the last point of a line. */
const TWO_TAPS = { ms: 420, pen: 14, finger: 26 };
/** And how near a line that is drawn over the hand is back on it. */
const OVER = { pen: 14, finger: 24 };
/** How near a point of it a press is, in pixels. */
const SPOT = { mouse: 20, pen: 16, finger: 30 };
/** A press that has gone so far, in pixels, is of a hand that draws. */
const STIRS = 5;
/** While a line is put down by taps, and on a line's points in Edit, one that went no further than this and was no longer is a tap all the same. */
const DAB = { far: 12, ms: 260 };
/** How far over a line that is put down point by point, and under it, the land may be, studs. */
const OVER_LAND = 40;
/** How far Terrain is looked for under a tap, studs. */
const FAR_OFF = 4000;

const TAP_ON = "Tap on, point by point. Tap twice to end.";
const DAB_ON = "Each tap is a dab. Enter ends them.";

/** One of the points a line is put down by: its place, the way out of what it is on, and how a line begun there faces. */
interface Tapped {
	p: Vec;
	n: Vec | null;
	hangs: boolean;
	face: Vec;
}

/**
 * A line being put down by taps, as one of its steps left it. `on`: the end of
 * a line that was there, which it goes on from; `pts` begins with that.
 */
interface Chain {
	on: LineEnd | null;
	pts: readonly Tapped[];
	/** Which of the shapes it is; -1 before it is one. */
	at: number;
	/** To come to this was a step of the sculpture's. */
	step: boolean;
	/** Edit is what it was begun from, and what is come back to. */
	edits: boolean;
}

/** What else a clean shape may be, the likelier first, as it is offered. */
const likely = (clean: Clean, name: string): string[] =>
	clean.also
		.filter((one) => one.name !== name && one.score < 0.2)
		.slice(0, 3)
		.map((one) => one.name);

/** The next line, before it is one: what the panel shows its style of. */
const NEXT_LINE: Omit<PathShape, "s"> = {
	type: "path",
	pts: [{ p: [0, 0, 0] }, { p: [1, 0, 0] }],
	face: [0, 0, 1],
};

/** How far a sketched line may be off what it was drawn on, studs, and be on it. */
const ON_IT = 0.35;

/** Lines no further from each other than this on the page are drawn beside each other, in pixels. */
const SIDE_BY_SIDE = 160;

/** Said at the top, once a tap has shown that somebody may take a note for a line to build along. */
const NOT_A_NOTE: HandWords = {
	words: "That's a note, so brushes don't follow it",
	more: "Draw it In 3D or on a Surface to build along it",
	atTop: true,
	stays: true,
};

export class ShapesSession {
	readonly hands: Hands;
	readonly editing: Editing;
	readonly grid: GridHand;
	private state: ShapesState;
	private readonly listeners = new Set<() => void>();
	private live: FlowShape | null = null;
	private drawing: Held | null = null;
	/** A line is in hand. */
	get isDrawing(): boolean {
		return this.drawing !== null;
	}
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
	/** A finger tells of no pressure and no lean: what is used of a pen is the pen's that is here. */
	private readonly penHere = penKind();
	private pen: PenChoice = penOf(this.penHere);
	private readonly unhearPen: () => void;
	private get fingersDraw(): boolean {
		return keptPen().fingers;
	}
	private said: string | null = null;
	private saidTimer: ReturnType<typeof setTimeout> | undefined;
	private toldAt = 0;
	/** Where a pen is held over the view, to show how wide its line would be. */
	private hovered: Hover | null = null;

	constructor(
		readonly sculpture: Sculpture,
		private readonly host: ShapesHost,
		readonly brushes: BrushHand = brushHand(),
	) {
		this.placeLines = new PlaceLines(host);
		this.sketched = new SketchFollow(
			{
				book: () => host.sketch?.() ?? null,
				eye: () => host.look().eye,
				ray: (x, y) => host.ray(x, y),
				page: (p) => this.toClient(p),
				isHidden: (p) => this.isHidden(p),
				upon: (eye, p) => this.uponAt(eye, p),
				brush: () => ({ brush: brushes.brush, ...brushes.size }),
				hangs: () =>
					this.follow === "off" || (this.follow === "auto" && isForAir(brushes.brush as Brush)),
				shapes: () => sculpture.shapes,
				placed: () => this.placeLines.all(new Set(sculpture.opened.map(({ row }) => row))),
			},
			sculpture,
		);
		const { land } = host;
		this.line.waterColour = () => host.waterColour?.() ?? null;
		if (land) this.line.land = (eye, dir, most) => land(eye, dir, most);
		// Changed in Settings, it is another here at once.
		this.unhearPen = onPen(() => {
			this.pen = penOf(this.penHere);
			this.tell();
		});
		this.hands = new Hands({
			capture: (id) => host.capture(id),
			turn: (dx, dy) => host.turn(dx, dy),
			pan: (dx, dy) => host.pan(dx, dy),
			zoom: (...by) => host.zoom(...by),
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
			beside: (on) => this.evened(on),
			drop: () => this.drop(),
			button: (x, y) => ringAtHand(x, y),
			tap: (x, y, more) => this.tap(x, y, more),
			hover: (at) => this.hover(at),
			fingers: (count) => {
				if (count === 2) this.step("undo");
				if (count === 3) this.step("redo");
			},
			penSeen: () => {
				penSeen.yes = true;
				this.tell();
			},
		});
		this.hands.pen = penSeen.yes;
		this.editing = new Editing(sculpture, host, (said) => {
			if (said !== undefined) this.said = said;
			this.changed();
		});
		this.grid = new GridHand({
			line: {
				...this.line,
				// Where a line there would go on from another's end.
				from: () => {
					const { aim } = this;
					return this.goesOn?.p ?? (aim ? (this.endUnder(aim.x, aim.y, false)?.p ?? null) : null);
				},
			},
			brushes,
			follow: () => this.follow,
			stand: () => [sculpture.shapes, host.scene(), host.grid(), this.through, this.aim === null],
			snap: () => host.snap().move,
			middle: () => {
				const box = host.canvas()?.getBoundingClientRect();
				return box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : null;
			},
			fly: (to) => host.fly(to),
			redraw: () => host.redraw(),
			changed: () => this.changed(),
		});
		this.state = this.stateNow();
		this.relink();
		sculpture.settling = () => this.wentAlong();
	}

	subscribe = (heard: () => void): (() => void) => {
		this.listeners.add(heard);
		return () => this.listeners.delete(heard);
	};
	getState = (): ShapesState => this.state;

	private readonly small = touchScreen() || lowMemory();
	private stateNow(): ShapesState {
		const { sculpture: s } = this;
		const count = this.built.reduce((n, { pieces }) => n + pieces.wanted, 0);
		return {
			tool: s.tool,
			mode: s.mode,
			shapes: s.shapes,
			pick: s.pick,
			at: s.at,
			several: s.several,
			softly: s.softly,
			reach: s.reach,
			every: s.every,
			ofPick: this.isOfPick(),
			points: this.chain?.pts.length ?? 0,
			looping: this.looping,
			looking: this.hands.look,
			keys: this.keys,
			collide: s.collide,
			carry: s.carry,
			canUndo: s.canUndo || this.sketched.steppedAt("undo") >= 0 || this.placeNext("undo") !== null,
			canRedo: s.canRedo || this.sketched.steppedAt("redo") >= 0 || this.placeNext("redo") !== null,
			...this.sizeNow(),
			follow: this.follow,
			count,
			much: count > (this.small ? MUCH.small : MUCH.large),
			pickCount: this.built[s.pick]?.pieces.wanted ?? 0,
			penSeen: this.hands.pen,
			pen: this.pen,
			fingersDraw: this.fingersDraw,
			said: this.said,
			making: this.making,
			some: s.shapes.length + s.opened.length > 0,
			waits: s.waits,
			asking: this.asking,
			bare: this.bare,
			open: this.open,
			pinned: this.pinned,
			brush: this.brushes.brush,
			brushSize: this.brushes.size,
			rubber: this.rubber,
			grid: this.grid.state(),
			follows: this.sketched.lit !== null,
			sketched: this.sketchedNow(),
			through: this.host.water?.() ? throughWater() : null,
			tidy: this.tidyState(),
			round: this.crossed?.way ?? null,
			teach: this.pen.hold && !this.heldOnce && s.shapes.length > 2,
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
		if (this.drawing?.feed()) this.dirty = true;
		this.ahead();
		this.lookSketched();
		this.restSoon();
		if (this.dirty && this.drawing) {
			this.follows(this.drawing);
			this.goesNoFurther(this.drawing);
		}
		if (this.dirty) this.goAlong();
		this.showsNext();
		if (this.dirty) this.build();
		this.lookUnder();
		if (this.sculpture.tool === "draw") this.placeLines.look();
		if (this.untold && (!this.hands.busy || performance.now() - this.toldAt > SAY_EVERY)) {
			this.untold = false;
			// Not within the frame: React draws its own.
			queueMicrotask(() => this.tell());
		}
		const { tool, picked } = this.sculpture;
		const marked = !this.making && !this.drawing && !this.rub && this.host.marked();
		const over = this.under?.shape;
		this.editing.draw(marked && tool === "edit", {
			picked: marked && tool !== "edit" ? picked : undefined,
			// Of a line only what the rubber is on goes, and the ring says where that is.
			over:
				marked && over !== undefined && (tool !== "rub" || this.rubber.whole)
					? this.sculpture.shapes[over]
					: undefined,
			rub: tool === "rub" && this.host.marked() ? this.rubAt : null,
			lit: this.rub ? this.litNow(this.rub) : undefined,
			ring: this.host.marked() ? this.ring : null,
			spots: marked ? this.spotsNow() : undefined,
			tells: marked ? this.tellsNow() : undefined,
			followed: this.host.marked() ? this.followedNow() : undefined,
			spot: this.spot?.i,
			grid: this.gridNow(),
		});
		if (!this.hands.busy && this.grid.saysMore()) this.untold = true;
		if (this.untold && !this.hands.busy) {
			this.untold = false;
			queueMicrotask(() => this.tell());
		}
		for (const heard of this.framed) heard();
		if (this.moved && !this.hands.busy) {
			this.moved = false;
			this.host.settled();
			this.shadeSoon();
		}
	}

	// -- the next stroke, before it is drawn: see hoverBrush.ts -------------------------------------

	private readonly ghost = new HoverBrush();
	/** It is among the rows the view has. */
	private ghosted = false;
	/** Where the pen is over the place, what is there, and the camera and the hand it was found for. */
	private tip: { of: string; at: Hover; met: Hit | null } | null = null;
	private tipAt(at: Hover): Hit | null {
		const { eye, back } = this.host.look();
		const of = [...eye, ...back].join();
		if (this.tip?.at !== at || this.tip.of !== of)
			this.tip = { of, at, met: this.metAt(at.x, at.y) };
		return this.tip.met;
	}
	/** A little of the brush where the pen would begin, where nothing else is shown there. */
	private showsNext(): void {
		const { hovered: at, brushes, host } = this;
		const { tool } = this.sculpture;
		const shows =
			!!at &&
			this.pen.before === "brush" &&
			tool === "draw" &&
			host.marked() &&
			!(this.drawing || this.live || this.chain || this.sketched.lit) &&
			!(this.making || this.hands.busy || this.hands.look || this.sizing !== null);
		if (!shows || !at) {
			if (this.ghosted) this.dirty = true;
			this.ghosted = false;
			return;
		}
		const { eye, back, target } = host.look();
		const dir = host.ray(at.x, at.y);
		const met = this.tipAt(at);
		const p = met ? add(eye, dir, met.t) : onPlane(eye, dir, this.through ?? target, back);
		if (!p) return;
		this.ghost.take(brushes.brush, brushes.size, at.by ? lean(at.by, this.pen) : 0);
		this.ghost.put({ p, n: met?.normal ?? back, far: offOf(length(sub(p, eye))) });
		this.ghosted = true;
		this.dirty = true;
	}

	/** What waits casts its shadow and takes the light as parts do, once the hands have rested. */
	private shadeSoon(): void {
		clearTimeout(this.shadeTimer);
		this.shadeTimer = setTimeout(() => {
			if (this.over) return;
			// At work again: when they next rest.
			if (this.hands.busy) {
				this.moved = true;
				return;
			}
			this.host.view()?.castersMoved?.();
			this.host.redraw();
		}, SHADE_REST);
	}
	private shadeTimer: ReturnType<typeof setTimeout> | undefined;

	/** The line under way as the hand has it now. */
	private follows(d: Held): void {
		const next = d.clean ? d.clean.path(this.cleanLaid) : d.path();
		if (this.goesOn) {
			if (this.goesOn.at >= 0) this.putOn(next, d instanceof Drawing && d.isRound);
		} else this.live = next ? tidyShape(next) : this.sketched.preview;
	}
	/** One that has all the pieces one shape has stays as it was drawn up to there, and says so. */
	private goesNoFurther(d: Held): void {
		if (!(d instanceof Drawing) || d.clean || d.full) return;
		const whole = () => {
			const f = this.goesOn ? this.sculpture.shapes[this.goesOn.at] : this.live;
			return !f || withinMost(f) === f;
		};
		if (whole()) return;
		do this.follows(d);
		while (d.shorter() && (this.follows(d), !whole()));
		queueMicrotask(() => this.say("That is as long as one line gets. Lift, and draw on.", 5000));
	}

	/** The grid as it is drawn: where the hand is, and not where it would say nothing true. */
	private gridNow(): SheetSeen | null {
		const { grid, drawing, sculpture } = this;
		if (!grid.on || sculpture.tool !== "draw" || this.making || !this.host.marked()) return null;
		if (this.hands.look || this.looping || this.tidied?.edit) return null;
		if (drawing instanceof Drawing || drawing instanceof WetStroke) {
			const sheet = drawing.sheetNow;
			// A clean shape lies on all of what is under it, and one that goes round something on no flat at all.
			if (drawing.clean && sheet?.on) return null;
			if (drawing instanceof Drawing && drawing.isRound) return null;
			return this.gridAt(grid.seen({ sheet, x: drawing.last.clientX, y: drawing.last.clientY }));
		}
		return this.gridAt(grid.seen(null));
	}
	private gridAt(seen: ReturnType<GridHand["seen"]>): SheetSeen | null {
		if (!seen) return null;
		const [x, y] = this.onCanvas({ clientX: seen.spot.x, clientY: seen.spot.y });
		return { ...seen.guide, x, y };
	}
	/** Lines go through water to what is under it, or lie on it. */
	throughWater(on: boolean): void {
		setThroughWater(on);
		this.grid.again();
		this.changed();
		this.tell();
	}
	/** The next way the grid faces; false where it is not in hand. */
	turnGrid(): boolean {
		if (!this.grid.on || this.sculpture.tool !== "draw") return false;
		if (!this.drawing) this.grid.next();
		return true;
	}
	squareGrid(): void {
		if (this.sculpture.tool !== "draw" || this.drawing) return;
		this.grid.set(true);
		this.grid.square();
	}

	/** The points of a clean shape that may be dragged, or of a line put down by taps. */
	private spotsNow(): readonly V3[] | undefined {
		if (this.tidied?.edit) return this.tidied.clean.points();
		return this.chain?.pts.map(({ p }) => p);
	}
	/** What the next press does where it is not a point, or a line, like any other: it says so itself. */
	private tellsNow(): readonly Tell[] | undefined {
		const { chain, aim } = this;
		if (this.sculpture.tool !== "draw" || this.looping || this.hands.look) return undefined;
		const [x, y] = aim ? this.onCanvas({ clientX: aim.x, clientY: aim.y }) : [0, 0];
		const isOn = (p: V3) => !!aim && this.farFrom(p, x, y) < SPOT.pen;
		if (chain && this.dabs) return [];
		if (chain) {
			const { pts } = chain;
			const last = pts[pts.length - 1].p;
			const tells: Tell[] = [];
			if (this.closes(chain) && isOn(pts[0].p) && !isOn(last))
				tells.push({ p: pts[0].p, is: "end", hot: true, said: "Close it" });
			if (chain.at >= 0 || chain.on)
				tells.push({ p: last, is: "check", hot: isOn(last), said: "End here" });
			return tells;
		}
		const { lit } = this.sketched;
		if (lit) return [{ p: lit.near, is: "end", hot: true, said: this.sketchSaid(lit) }];
		if (!aim) return undefined;
		return this.endsNear(aim.x, aim.y, NEARS).map(({ p }, i) => ({
			p,
			is: "end",
			hot: i === 0 && this.farFrom(p, x, y) < ENDS.pen,
			said: "Go on from here",
		}));
	}
	/** How far `p` is from a point of the canvas, in pixels. */
	/** Where a line of the shapes comes nearest to a place of the page, and how many pixels off that is. */
	private nearestOf(f: FlowShape | undefined, x: number, y: number) {
		if (f?.type !== "path") return null;
		const [u, v] = this.onCanvas({ clientX: x, clientY: y });
		let best: { p: Vec; off: number } | null = null;
		for (const p of lineThrough(f)) {
			const off = this.farFrom(p, u, v);
			if (!best || off < best.off) best = { p, off };
		}
		return best;
	}
	/**
	 * How much further off `f` begins than the line `was` does right beside it,
	 * studs, where the one is behind an edge of what the other is on: 0 for all
	 * else. The hand sees the two side by side.
	 */
	private farBehind(f: FlowShape, was: FlowShape | undefined): number {
		const from = f.type === "path" ? lineThrough(f)[0] : null;
		const at = from && this.toClient(from);
		const by = at && this.nearestOf(was, ...at);
		const to = by && this.toClient(by.p);
		if (!from || !at || !by || !to || by.off > SIDE_BY_SIDE) return 0;
		const { eye, back } = this.host.look();
		const deep = (p: V3) => -dot(sub(p, eye), back);
		const more = deep(from) - deep(by.p);
		if (more <= stepAt(deep(by.p)) * 2) return 0;
		const seen = (x: number, y: number) => {
			const dir = this.host.ray(x, y);
			const hit = this.seen(eye, dir);
			return hit && { far: hit.t * -dot(dir, back), n: hit.normal, p: add(eye, dir, hit.t) };
		};
		return isParted(seen, at, to, more / 2) ? more : 0;
	}

	private farFrom(p: V3, x: number, y: number): number {
		const at = this.screen(p);
		return at ? Math.hypot(at[0] - x, at[1] - y) : Number.POSITIVE_INFINITY;
	}

	private litNow({ lit }: Rub): FlowShape[] {
		return [...lit].flatMap((own) =>
			typeof own === "number" ? (this.litModels.get(own) ?? []) : own,
		);
	}

	/** Hears each frame as it is about to be drawn: what stands beside something in the view. */
	onFrame = (heard: () => void): (() => void) => {
		this.framed.add(heard);
		return () => this.framed.delete(heard);
	};
	private readonly framed = new Set<() => void>();

	/** What lies on the shape picked put where that now has it, from how both were at the last step. */
	private goAlong(): void {
		const { sculpture } = this;
		const { kept, shapes, pick } = sculpture;
		const [was, now] = [kept[pick], shapes[pick]];
		// Not where another list of them is under way: a line rubbed out, or a shape taken away.
		if (!sculpture.carry || was === now || was?.type !== now?.type || !now) return;
		if (kept.length !== shapes.length) return;
		if (this.lying?.kept !== kept || this.lying.pick !== pick)
			this.lying = { kept, pick, all: lyingOn(kept, pick) };
		for (const [i, goes] of this.lying.all) {
			const next = goes(now);
			if (next !== sculpture.shapes[i]) sculpture.put(next, i);
		}
	}
	private lying: {
		kept: readonly FlowShape[];
		pick: number;
		all: ReturnType<typeof lyingOn>;
	} | null = null;
	/** The last of that, as a change is about to be a step. */
	private wentAlong(): void {
		this.goAlong();
		const { kept, shapes } = this.sculpture;
		if (this.lying?.kept === kept)
			// Strands that part are laid where they now lie.
			for (const i of this.lying.all.keys()) {
				const f = shapes[i];
				if (f !== kept[i] && f.type === "path" && f.s.locks > 1) this.lay(i);
			}
		// What hangs does so from what is above it where it now is.
		if (kept.length === shapes.length)
			shapes.forEach((f, i) => {
				if (f !== kept[i]) this.hangAgain(i);
			});
	}
	/** The shape at `i` hung anew, where it is a line that hangs. */
	private hangAgain(i: number): void {
		const { sculpture } = this;
		const f = sculpture.shapes[i];
		if (f?.type !== "path" || !(f.s.hang || f.hung) || sculpture.from[i]?.shape === f) return;
		if (this.dirty) this.build();
		const at = f.pts[f.pts.length >> 1].p;
		const reach = Math.max(...f.pts.map(({ p }) => Math.hypot(...sub(p, at))));
		const grid = this.host.grid();
		const floor = grid === null ? [] : [floorGround(grid)];
		const beneath = grounds(this.beneath(outOf(f, at), reach, i), ...this.landBy(f), ...floor);
		const hung = hangPath(f, beneath);
		sculpture.put(this.sketched.isAlong(hung) ? byItsEnds(hung) : hung, i);
	}

	/** The pieces of every shape that is another than it was, and their rows into the view. */
	private build(): void {
		const { opened } = this.sculpture;
		// What of the place is shown is another: its shadows and its light are worked out again.
		let another = false;
		if (opened !== this.hidden) {
			another = opened.length + (this.hidden?.length ?? 0) > 0;
			this.hidden = opened;
			const stamp = this.host.stamp();
			this.host.without(opened.flatMap((own) => (own.stamp === stamp ? own.row : [])));
		}
		const base = this.host.scene();
		const view = this.host.view();
		if (!base || !view) return;
		this.dirty = false;
		this.untold = true;
		const { shapes } = this.sculpture;
		const { live, built } = this;
		this.host.built?.();
		const n = shapes.length + (live ? 1 : 0);
		let from = n;
		/** Whether the one picked, where it was changed, would be more than one shape is. */
		let fuller: boolean | null = null;
		for (let i = 0; i < n; i++) {
			const shape = i < shapes.length ? shapes[i] : (live as FlowShape);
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
			if (i === this.sculpture.pick) fuller = withinMost(shape) !== shape;
		}
		if (fuller !== null) {
			// Once, and not for each number it is given after that.
			if (fuller && !this.fuller)
				queueMicrotask(() => this.say("That is as many pieces as one shape has"));
			this.fuller = fuller;
		}
		// The last ones gone: nothing is left to write, and their rows are still in the view.
		const fewer = built.length > n;
		if (fewer) {
			from = Math.min(from, n);
			for (const gone of built.splice(n)) this.spare.push(gone.pieces);
		}
		let { rows } = this;
		if (!rows || rows.base !== base) {
			// Room for the little of the brush under a pen from the start: the scene is not given again for it.
			rows = rows ? rows.more(base) : new LiveRows(base, undefined, HOVER_MOST);
			this.rows = rows;
			this.given = false;
			from = 0;
		}
		// Given with nothing in it, so that the rows in use come out of chunks of their own.
		if (!this.given) {
			// By itself, as the rows not in use lie far under it and are no part of how large it is.
			if (another) view.setScene(base);
			view.setScene(rows.scene, true);
			this.given = true;
			from = 0;
		}
		const { ghosted } = this;
		const same = from >= n && !fewer;
		if (same && !ghosted && !this.ghostGiven && rows.count === this.shown) return;
		this.writers.length = 0;
		this.clears.length = 0;
		for (const { shape, pieces } of built) {
			this.writers.push(pieces);
			this.clears.push(clearness(shape));
		}
		if (ghosted) {
			this.writers.push(this.ghost.pieces);
			this.clears.push(HOVER_CLEAR);
		}
		rows.write(this.writers, from, this.clears);
		if (rows.short > 0) {
			// The first clear shape, or many more pieces: the scene is given once with room for them.
			this.rows = rows.more();
			this.given = false;
			return this.build();
		}
		this.shown = rows.count;
		this.ghostGiven = ghosted;
		// What is only under the pen casts no shadow, and is no change to what there is.
		if (!same) this.moved = true;
		if (!view.moveRows?.(rows.scene, rows.ids, rows.touched)) view.setScene(rows.scene, true);
	}
	/** What is seen of them: every shape and the one being drawn, and the Models left out for them. */
	outNow(): { shapes: readonly FlowShape[]; taken: readonly number[]; stamp: string } {
		const { shapes, opened } = this.sculpture;
		const stamp = this.host.stamp();
		return {
			shapes: this.live ? [...shapes, this.live] : shapes,
			taken: opened.flatMap((own) => (own.stamp === stamp && own.row >= 0 ? own.row : [])),
			stamp,
		};
	}
	/** The Models the view leaves out, for the shapes taken up from them. */
	private hidden: readonly Origin[] | null = null;
	private fuller = false;
	private readonly writers: PieceWriter[] = [];
	private readonly clears: number[] = [];
	private shown = 0;
	private ghostGiven = false;
	/** The rows are others since the shapes last came to rest. */
	private moved = false;

	/** The box round every piece; null with none. */
	box(): { low: number[]; high: number[] } | null {
		// What is only shown under the pen is none of it.
		if (this.ghostGiven) {
			this.ghosted = false;
			this.build();
		}
		return this.rows && this.rows.count > 0 ? sceneBox(this.rows.own) : null;
	}

	/** Where the shape picked is and how large, or all of them with none picked: what the camera is brought near. */
	/** `f`, new, with the camera it is made from: Focus goes back there. */
	private keepsView<F extends FlowShape>(f: F): F {
		return seenBy(f, this.host.from?.());
	}
	near(): { middle: Vec; radius: number; low: number[]; high: number[] } | null {
		const { picked, shapes } = this.sculpture;
		const places = (picked ? [picked] : shapes).flatMap((f) => linesOf(f).flat());
		if (places.length === 0) return null;
		const low = [0, 1, 2].map((q) => Math.min(...places.map((p) => p[q])));
		const high = [0, 1, 2].map((q) => Math.max(...places.map((p) => p[q])));
		const middle = scaled(add(low, high), 0.5);
		return { middle, radius: Math.hypot(...sub(high, low)) / 2, low, high };
	}

	private pieces(shape: FlowShape, to: PieceWriter): void {
		to.clear();
		try {
			writeShape(withinMost(shape), to);
		} catch {
			// One that cannot be worked out has none, and the rest still show.
			to.clear();
		}
	}

	/** The place was given to the view again, without the shapes: into it with them. */
	placeDrawn(): void {
		if (this.over) return;
		this.given = false;
		// What was left out is numbered as it was before.
		this.hidden = null;
		this.relink();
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
		this.unhearPen();
		this.sculpture.settling = null;
		this.editing.end();
		this.grid.end();
		for (const timer of [
			this.saidTimer,
			this.peeks,
			this.laying,
			this.tidyTimer,
			this.crossedTimer,
			this.shadeTimer,
		])
			clearTimeout(timer);
		this.rows = null;
		this.listeners.clear();
	}

	// -- a line: see drawing.ts ---------------------------------------------------------------

	private begin(e: HandEvent): boolean {
		if (this.making) return false;
		// Out of the way while the hand is at work.
		if (this.open && !this.roomy) this.setOpen(null);
		if (this.sculpture.tool === "rub") return this.rubFrom(e);
		if (this.open === "brushes" && !this.pinned) this.setOpen(null);
		if (this.drawing?.ended) this.finish();
		this.draws = true;
		this.live = null;
		this.aheadOf = "";
		if (this.takeSpot(e)) return true;
		this.tidied = null;
		this.crossed = null;
		const { brush, size } = this.brushes;
		const pen = () => this.pen;
		const isPen = e.pointerType === "pen";
		const finger = e.pointerType === "touch";
		this.pressedAt = e;
		this.pressedMs = performance.now();
		this.goesOn = this.chainEnd() ?? this.endUnder(e.clientX, e.clientY, finger);
		const { goesOn } = this;
		// A tap there follows what is sketched; a line drawn from there does not, and goes on from an end as ever.
		if (!this.chain && !this.looping) this.sketched.look({ x: e.clientX, y: e.clientY }, finger);
		this.drawing = goesOn
			? this.moreOf(goesOn.f, e)
			: isLine(brush)
				? new Drawing(this.line, { brush, ...size }, pen, this.follow, isPen, undefined, finger)
				: new WetStroke(this.line, { brush, ...size }, pen, isPen);
		this.draw([e]);
		return true;
	}

	private draw(samples: readonly HandEvent[]): void {
		if (this.rub) this.rubOn(samples);
		else if (this.spot) this.pullSpot(samples[samples.length - 1]);
		else for (const e of samples) this.hear(e);
		this.host.redraw();
	}

	private hear(e: HandEvent): void {
		const d = this.drawing;
		if (!d) return;
		const was = d.clean;
		if (was) was.even = e.shiftKey || this.beside;
		d.hear(e);
		this.handAt = e;
		this.wide = e.pointerType === "touch";
		this.grid.over(e.clientX, e.clientY);
		if (this.sketched.lit && this.isFar(e)) this.dirty = this.sketched.clear();
		if (this.goesOn && this.goesOn.at < 0 && this.isFar(e)) this.takeEnd(this.goesOn);
		if (!was && !d.clean) return;
		this.dirty = true;
		this.cleanLaid = false;
		if (d.clean) this.layClean();
		// Only a stop at a corner: the hand's own line goes on.
		else this.said = null;
	}

	// -- on from the end of a line there is -------------------------------------------------------

	/** The line that is gone on with, as it was, and the end of it that is from. */
	private goesOn:
		| (LineEnd & {
				/** It is drawn over, from this place of it on, counted in its points: not on from its end. */
				over?: number;
				/** The hand began beside the end: on whatever is there, and not as far off as that is. */
				beside?: boolean;
		  })
		| null = null;
	private readonly placeLines: PlaceLines;

	/** The ends of lines of the brush in hand within `most` pixels of a point of the page, where they are seen: the nearest first. */
	private endsNear(x: number, y: number, most: number): LineEnd[] {
		const { shapes, opened } = this.sculpture;
		const { brush } = this.brushes;
		if (!isLine(brush)) return [];
		const [u, v] = this.onCanvas({ clientX: x, clientY: y });
		const found: [far: number, end: LineEnd][] = [];
		const look = (end: LineEnd) => {
			const far = this.farFrom(end.p, u, v);
			if (far < most && !this.isHidden(end.p, COVERS)) found.push([far, end]);
		};
		shapes.forEach((f, at) => {
			if (f.type !== "path" || !isOfBrush(f, brush.name)) return;
			for (const end of endsOf(f, this.built[at]?.pieces.wanted ?? 0)) look({ ...end, f, at });
		});
		const taken = new Set(opened.map(({ row }) => row));
		for (const end of this.placeLines.ends(brush.name, taken)) look(end);
		return found.sort(([a], [b]) => a - b).map(([, end]) => end);
	}
	private endUnder(x: number, y: number, finger: boolean): LineEnd | null {
		return this.endsNear(x, y, finger ? ENDS.finger : ENDS.pen)[0] ?? null;
	}
	/** The line of the place that `end` is of taken up, for it to go on: under way, so that what goes on and that are one step. False where it is not there any more. */
	private takeEnd(end: LineEnd): boolean {
		const { made } = end;
		if (end.at >= 0) return true;
		if (!made || made.stamp !== this.host.stamp()) return false;
		const { sculpture } = this;
		const n = sculpture.shapes.length;
		sculpture.commit();
		if (n === 0) sculpture.collide = made.back.collide;
		this.hasReal(made.back);
		const { pick } = sculpture;
		this.takeBack(made.row, this.host.nameOf(made.row), made.back.shape);
		if (sculpture.shapes.length === n) return false;
		sculpture.choose(pick);
		end.at = n;
		end.f = sculpture.shapes[n] as PathShape;
		return true;
	}
	/** The press under way has gone far enough to be no tap. */
	private isFar({ clientX, clientY }: HandEvent): boolean {
		const { pressedAt: from } = this;
		return !!from && Math.hypot(clientX - from.clientX, clientY - from.clientY) > STIRS;
	}
	/** A pen that slid a little as it touched: in the middle of tapping it has drawn nothing, and in Edit it has moved nothing. */
	private isDab({ clientX, clientY }: HandEvent): boolean {
		const { pressedAt: from } = this;
		const far = from ? Math.hypot(clientX - from.clientX, clientY - from.clientY) : 0;
		return far < DAB.far && performance.now() - this.pressedMs < DAB.ms;
	}
	/** A hand that draws more of the line `f`, as that is drawn. */
	private moreOf(f: PathShape, e: HandEvent): Drawing {
		return new Drawing(
			this.line,
			{ brush: this.brushOf(f), width: 1, thick: 1 },
			() => ({ ...this.pen, hold: false }),
			this.follow,
			e.pointerType === "pen",
			undefined,
			e.pointerType === "touch",
		);
	}
	/** What `f` was drawn with, as far as it is known: to go on as it does. */
	private brushOf({ s, brush: name }: PathShape): Brush {
		const { brush } = this.brushes;
		const own = isLine(brush) ? brush : NEW_BRUSH;
		return { ...own, name: name ?? own.name, ground: undefined, s };
	}
	/** `next`, in the world, as more of `f`: on from its end, or before its start. */
	private withMore(f: PathShape, next: PathShape, before: boolean, round = false): PathShape {
		const [x, y, z] = shapeAxes(f);
		const turned = (n: Vec): Vec => [dot(x, n), dot(y, n), dot(z, n)];
		const pts = next.pts.map((q) => ({
			...q,
			p: into(f, q.p),
			...(q.n ? { n: turned(q.n) } : {}),
		}));
		// What held its end up holds it there still.
		const holds = !round && (f.s.hang || (f.s.sag ?? 0) > 0);
		const own = holds && !before ? [{ ...f.pts[f.pts.length - 1], sharp: true as const }] : [];
		if (holds && before) pts[0] = { ...pts[0], sharp: true };
		const was = own.length > 0 ? { ...f, pts: [...f.pts.slice(0, -1), ...own] } : f;
		return joinedOn(was, { ...next, pts }, before, round);
	}
	/** `next` as more of the line it goes on from: under way, and no step yet. */
	private putOn(next: FlowShape | null, round: boolean): void {
		const { goesOn, sculpture } = this;
		if (!goesOn || next?.type !== "path") return;
		const { f, at, before, over } = goesOn;
		if (over === undefined) sculpture.put(tidyShape(this.withMore(f, next, before, round)), at);
		else {
			const [taut, seen] = [tautLine(f), lineThrough(f)];
			const last = seen.length - 1;
			const lift = (u: number): Vec => {
				const i = ((Math.round(u * LINE_STEPS) % last) + last) % last || (u > 0 ? last : 0);
				return sub(into(f, taut[i]), into(f, seen[i]));
			};
			const own = next.pts.map((q) => ({ ...q, p: into(f, q.p) }));
			const made = drawnOver(f, own, { from: over, to: this.backOn(f) }, lift);
			sculpture.put(tidyShape(made), at);
		}
	}
	/** Where on the line `f`, as it was, the hand that draws over it is now, counted in its points; null beside it. */
	private backOn(f: PathShape): number | null {
		if (!this.handAt) return null;
		const [x, y] = this.onCanvas(this.handAt);
		let near: number = this.wide ? OVER.finger : OVER.pen;
		let found: number | null = null;
		lineThrough(f).forEach((p, i) => {
			const at = this.screen(p);
			const far = at ? Math.hypot(at[0] - x, at[1] - y) : near;
			if (far < near) [near, found] = [far, i / LINE_STEPS];
		});
		return found;
	}
	/** The line picked is drawn over, from its place `at` on: see `core/flow/redraw.ts`. */
	private drawOver(e: HandEvent, at: number): void {
		const { pick, picked: f } = this.sculpture;
		if (f?.type !== "path") return;
		this.goesOn = { f, at: pick, before: false, p: lineThrough(f)[at], over: at / LINE_STEPS };
		this.drawing = this.moreOf(f, e);
		this.draw([e]);
	}
	/** The end that the plus pressed in Edit is beyond. */
	private moreEnd(): LineEnd | null {
		const more = this.editing.goesFrom();
		return more && this.endOf(more.before);
	}
	/** An end of the line picked. */
	private endOf(before: boolean): LineEnd | null {
		const { pick, picked: f } = this.sculpture;
		const p = f?.type === "path" && endsOf(f, 0).find((end) => end.before === before)?.p;
		return p ? { f, at: pick, before, p } : null;
	}

	/** What a line may be wound round of which the row `id` is, near `at`. */
	private thingAt(id: number, at: V3): Thing | null {
		const { built, host } = this;
		const shape = shapeOfRow(id);
		const made = shape >= 0 ? built[shape] : undefined;
		if (made) return shapeThing(made.shape, made.pieces.list(), at);
		const scene = host.scene();
		const [own] = standingIn(scene, new Set([id]));
		if (!own) return null;
		const reach = Math.max(...own.s) / 2 + 2;
		return partThing(own, standingNear(scene, own.p, reach));
	}

	// -- a line put down point by point ---------------------------------------------------------------

	/**
	 * Taps, one after another, with a line's brush in hand: each is a point on
	 * what is under it, and the line goes through them all. From the second on
	 * it is one of the shapes, and each point a step, so that it is kept and
	 * undone as any other is. A tap on the end of a line goes on with that.
	 */
	private chain: Chain | null = null;
	/** What it was before each of its steps, and what was undone of it. */
	private chainWas: Chain[] = [];
	private chainOn: Chain[] = [];
	/** The press under way is one that draws: let go where it was, it puts a point. */
	private draws = false;
	/** The last tap, while a second there says that it was the last. */
	private tappedAt: { ms: number; x: number; y: number } | null = null;
	/** Terrain is asked what is under a tap. */
	private tapping: Promise<void> | null = null;

	/** All of it is there, as far as it was tapped. */
	private ends(): void {
		const { chain, sculpture } = this;
		if (!chain) return;
		this.chain = null;
		this.chainWas = [];
		this.chainOn = [];
		this.live = null;
		if (chain.edits) {
			sculpture.tool = "edit";
			sculpture.choose(chain.at);
		}
		this.changed();
	}
	/** Its next step. */
	private chainTo(next: Chain): void {
		if (this.chain) this.chainWas.push(this.chain);
		this.chainOn = [];
		this.chain = next;
		this.through = next.pts[next.pts.length - 1].p;
	}
	private closes({ on, pts }: Chain): boolean {
		return !on && pts.length > 2;
	}
	/** Taps go on from `end`; `edits`: of the line picked in Edit. */
	private chainFrom(end: LineEnd, edits = false): void {
		const { f, before, p } = end;
		const { n } = f.pts[before ? 0 : f.pts.length - 1];
		const hangs = this.follow === "auto" && isForAir(this.brushOf(f));
		const from = { p, n: !hangs && n ? wayOut(f, n) : null, hangs, face: wayOut(f, f.face) };
		this.sculpture.choose(-1);
		this.sculpture.tool = "draw";
		this.chainTo({ on: end, pts: [from], at: end.at, step: false, edits });
		this.say(TAP_ON, 5000);
		this.changed();
	}
	/** The end that a hand which draws in the middle of tapping goes on from: the pen has the next stretch at it, and that is what is drawn. */
	private chainEnd(): ShapesSession["goesOn"] {
		const { chain, sculpture } = this;
		// What is drawn among dabs is a line of its own.
		if (!chain || this.dabs) return null;
		const { on, at, pts } = chain;
		const f = sculpture.shapes[at] ?? on?.f;
		if (f?.type !== "path") return null;
		const { p } = pts[pts.length - 1];
		this.through = p;
		return { ...on, f, at, before: on?.before ?? false, p, beside: true };
	}

	/** A tap at a point of the page, as the next of them. */
	private async tapPoint(x: number, y: number): Promise<void> {
		const { sculpture, wide: finger, tappedAt } = this;
		const ms = performance.now();
		const twice =
			tappedAt &&
			ms - tappedAt.ms < TWO_TAPS.ms &&
			Math.hypot(x - tappedAt.x, y - tappedAt.y) < TWO_TAPS[finger ? "finger" : "pen"];
		this.tappedAt = twice ? null : { ms, x, y };
		if (this.tapping) await this.tapping;
		const { chain, dabs } = this;
		if (twice && !dabs) return this.ends();
		const [u, v] = this.onCanvas({ clientX: x, clientY: y });
		const on = (one: Tapped) => this.farFrom(one.p, u, v) < (finger ? SPOT.finger : SPOT.pen);
		if (chain && !dabs && on(chain.pts[chain.pts.length - 1])) return this.ends();
		if (chain && !dabs && this.closes(chain) && on(chain.pts[0])) {
			this.putChain(chain.pts, true);
			return this.ends();
		}
		const { eye, back } = this.host.look();
		const dir = this.host.ray(x, y);
		const met = this.metAt(x, y, finger);
		const long = Math.hypot(...dir);
		const asked = this.host.ground(eye, unit(dir), met ? met.t * long : FAR_OFF + stoodBack());
		const put = (earth: Pick<Hit, "t" | "normal"> | null) => {
			if (this.over || this.making || this.chain !== chain || sculpture.tool !== "draw") return;
			const hit = earth ? { t: earth.t / long, normal: earth.normal, id: TERRAIN } : met;
			const one = this.pointAt([...eye], [...back], dir, hit);
			if (!one) return;
			if (chain) return this.putChain([...chain.pts, one]);
			this.chainTo({ on: null, pts: [one], at: -1, step: false, edits: false });
			this.say(dabs ? DAB_ON : TAP_ON, 5000);
			if (dabs) {
				this.putChain([one]);
				// The first of them is a step like any after it.
				this.chainWas = [];
			}
			this.changed();
		};
		if (!asked) return put(null);
		const tapping = asked.then(put, () => put(null));
		this.tapping = tapping;
		await tapping;
		if (this.tapping === tapping) this.tapping = null;
	}
	/** What a line begun there would be on: see feel.ts. */
	private metAt(x: number, y: number, finger = false): Hit | null {
		const { eye } = this.host.look();
		const met = this.seen(eye, this.host.ray(x, y));
		if (this.follow === "on") return met;
		const { brush, style } = this.chainBrush;
		const wide = style ? acrossOf(style) : 0;
		const gaps = isLine(brush) ? gapsOf(brush) : "none";
		return startsOn(feltRound(this.line, { x, y, finger, wide, gaps }), met);
	}
	/** What the line put down by taps is drawn with: the brush in hand, or the line's own that it goes on with. */
	private get chainBrush() {
		const { brush, style } = this.brushes;
		const f = this.chain?.on?.f;
		return f ? { brush: this.brushOf(f), style: f.s } : { brush, style };
	}
	private pointAt(eye: V3, back: V3, dir: V3, met: Hit | null): Tapped | null {
		const { brush, style } = this.chainBrush;
		if (!isLine(brush) || !style) return null;
		const at = begun(this.line, { brush, style, follow: this.follow }, { eye, back, dir, met });
		return at && { p: at.tied ?? at.at, n: at.on ? at.face : null, hangs: at.hangs, face: at.face };
	}
	/** Taps are patches of the brush in hand, and no points of a line: `core/flow/dabs.ts`. */
	private get dabs(): boolean {
		const { brush } = this.brushes;
		return isLine(brush) && !!brush.dabs && !this.chain?.on;
	}
	/** The line through `pts`: from post to post where it is one that hangs, a corner at each; else smooth. */
	private chained(pts: readonly Tapped[], closed = false): PathShape | null {
		const { brush, style } = this.chainBrush;
		const { dabs } = this;
		if (!isLine(brush) || !style || pts.length < (dabs ? 1 : 2)) return null;
		const [{ hangs, n, face }] = pts;
		const lie = hangs || !n ? undefined : style.lie === "over" ? "over" : "on";
		const last = pts.length - 1;
		return tidyShape({
			type: "path",
			pts: pts.map(({ p, n: out }, i) => ({
				p,
				...(out ? { n: out } : {}),
				...(hangs && !dabs && (closed || (i > 0 && i < last)) ? { sharp: true } : {}),
			})),
			...(dabs ? { dabs: true as const } : {}),
			face,
			seed: seedAt(pts[0].p),
			brush: brush.name,
			s: { ...style, lie },
			...(closed ? { closed: true } : {}),
		} satisfies PathShape);
	}
	/** The line through `pts` in the place of what it was: a step. */
	private putChain(pts: readonly Tapped[], closed = false): void {
		const { sculpture, chain } = this;
		const f = this.chained(pts, closed);
		if (!chain || !f) return;
		this.live = null;
		let { at } = chain;
		const { on } = chain;
		sculpture.commit();
		if (on) {
			const from = { ...on, at };
			if (!this.takeEnd(from)) return this.ends();
			at = from.at;
			sculpture.put(tidyShape(this.withMore(on.f, this.laidOn(f, at) ?? f, on.before)), at);
		} else if (at < 0) {
			this.keepReal();
			sculpture.add(this.keepsView(f));
			at = sculpture.shapes.length - 1;
			sculpture.choose(-1);
			this.brushes.used();
		} else sculpture.put(f, at);
		this.dirty = true;
		if (!on && !this.dabs) this.lay(at);
		this.hangAgain(at);
		sculpture.commit();
		this.chainTo({ ...chain, pts, at, step: true });
		this.changed();
	}
	/** Undo and Redo while a line is put down so: a point back, or on again. False where that is not theirs. */
	private stepChain(which: "undo" | "redo"): boolean {
		const { chain, sculpture, chainWas, chainOn } = this;
		if (!chain) return false;
		const back = which === "undo";
		const next = (back ? chainWas : chainOn).pop();
		if (!back && !next) return false;
		(back ? chainOn : chainWas).push(chain);
		if ((back ? chain : next)?.step) sculpture.step(which);
		if (!next) this.ends();
		else {
			this.chain = next;
			this.through = next.pts[next.pts.length - 1].p;
		}
		this.live = null;
		const what = this.dabs ? "dab" : "point";
		this.say(back ? `A ${what} back` : `The ${what} again`, STEP_SAID);
		this.changed();
		return true;
	}
	/** From the last point to under a hand that is held over the view: the next stretch, as it would be. */
	private ahead(): void {
		const { chain, aim } = this;
		if (this.drawing || (!chain && !this.aheadOf)) return;
		const last = chain?.pts[chain.pts.length - 1];
		// Not over the last point: a tap there is the end, and nothing hangs from it.
		const isOn = () => {
			const [x, y] = aim ? this.onCanvas({ clientX: aim.x, clientY: aim.y }) : [0, 0];
			return !!last && this.farFrom(last.p, x, y) < SPOT.pen;
		};
		const key =
			chain && aim && !this.hands.busy && !isOn() ? `${aim.x},${aim.y},${chain.pts.length}` : "";
		if (key === this.aheadOf) return;
		this.aheadOf = key;
		const { eye, back } = this.host.look();
		const next =
			key && aim && this.pointAt(eye, back, this.host.ray(aim.x, aim.y), this.metAt(aim.x, aim.y));
		this.live = (last && next && this.chained(this.dabs ? [next] : [last, next])) || null;
		this.dirty = true;
	}
	private aheadOf = "";
	/** Enter: a line put down point by point is all there; else all of it is made. */
	enter(): void {
		const lit = this.sketched.keyed;
		if (this.chain) this.ends();
		else if (lit) this.followSketched([lit]);
		else void this.make();
	}

	// -- along what is sketched: see followSketch.ts ------------------------------------------------

	readonly sketched: SketchFollow;
	private sketchedNow(): ShapesState["sketched"] {
		const book = this.host.sketch?.();
		if (!book || followable(book.sketch).length + book.used === 0) return null;
		return { follow: this.sketched.on, after: afterUse(), used: book.used };
	}
	/** Which sketched line the pointer is by, and what the brush would make of it. */
	private lookSketched(): void {
		if (this.hands.busy || this.drawing) return;
		const { tool } = this.sculpture;
		const may = tool === "draw" && !this.chain && !this.looping && !this.hands.look && !this.making;
		const changed = may ? this.sketched.look(this.aim) : this.sketched.clear();
		if (!changed || this.chain) return;
		// What the keys say a tap does.
		if (this.state.follows !== (this.sketched.lit !== null)) this.untold = true;
		const { preview } = this.sketched;
		if (this.live === preview) return;
		this.live = preview;
		this.dirty = true;
	}
	private followedNow() {
		const { lit } = this.sketched;
		return lit ? { line: pointsOf(lit.line), details: lit.details.map(pointsOf) } : undefined;
	}
	private sketchSaid(lit: Lit): string {
		const { name } = this.brushes.brush;
		const others = this.keys && !lit.had ? this.sketched.all(lit).length : 1;
		const all = others > 1 ? `. With Shift, all ${others}` : "";
		return lit.had?.f.brush && lit.had.f.brush !== name
			? `${name} in place of ${lit.had.f.brush}`
			: `${name} along it${all}`;
	}
	/** What `p`, drawn from `eye`, lies on; null in the air. */
	private uponAt(eye: V3, p: Vec): Vec | null {
		const way = sub(p, eye);
		const far = length(way);
		const hit = far > 0 ? this.seen(eye, way) : null;
		// Drawn in an orthographic view, it was from very far: as far off as one looks from now.
		const off = isFarBack(eye) ? this.host.look().dist : far;
		return hit && Math.abs(hit.t - 1) * far < ON_IT + off * 0.004 ? unit(hit.normal) : null;
	}
	/** What the brush makes along each of `all`, and what is sketched there used with it: one step. */
	private followSketched(all: readonly Lit[]): void {
		const { sculpture, sketched } = this;
		const made: Lit[] = [];
		this.live = null;
		sculpture.commit();
		this.keepReal();
		for (const lit of all) {
			const { had, shape } = lit;
			let at = had ? sculpture.shapes.indexOf(had.f) : -1;
			if (had?.end) {
				if (!this.takeEnd(had.end)) continue;
				at = had.end.at;
			}
			if (at >= 0) sculpture.put(shape, at);
			else {
				sculpture.add(this.keepsView(shape));
				at = sculpture.shapes.length - 1;
			}
			this.dirty = true;
			this.lay(at);
			this.hangAgain(at);
			this.through = shape.pts[shape.pts.length >> 1].p;
			sketched.used(sculpture.shapes[at], lit);
			made.push(lit);
		}
		sculpture.choose(-1);
		sketched.clear();
		if (made.length > 0 && sculpture.commit()) {
			this.brushes.used();
			const { name } = this.brushes.brush;
			this.say(
				made.length > 1
					? `${name} along ${made.length} sketched lines`
					: made[0].had?.f.brush && made[0].had.f.brush !== name
						? `${name} in place of ${made[0].had.f.brush}`
						: `${name} along the sketched line`,
				STEP_SAID,
			);
		} else if (all.length > 0) this.say("That line has changed. Tap it again.", STEP_SAID);
		this.aimed = false;
		this.changed();
	}
	/** The next sketched line in view, lit by a key: Enter follows it. */
	nextSketched(): void {
		if (this.making || this.hands.busy) return;
		this.ends();
		if (this.sculpture.tool !== "draw") this.tool("draw");
		const next = this.sketched.next();
		const { lit } = this.sketched;
		this.live = this.sketched.preview;
		const { name } = this.brushes.brush;
		if (next && lit) {
			const n = lit.details.length;
			this.say(
				`Sketched line ${next.nth} of ${next.of}${n > 0 ? `, with ${n} ${n === 1 ? "detail" : "details"}` : ""}. Enter: ${name} along it.`,
				9000,
			);
		} else this.say("No sketched line here is left to follow", STEP_SAID);
		this.changed();
	}
	followSketch(on: boolean): void {
		this.sketched.set(on);
		this.live = null;
		this.changed();
		this.tell();
	}
	/** What becomes of sketched lines once they are used. */
	afterSketch(to: AfterUse): void {
		setAfterUse(to);
		this.changed();
		this.tell();
	}
	/** The sketched lines that are used go from the sketch: a step of it, which Undo here takes back too. */
	clearSketched(): void {
		if (this.making) return;
		this.ends();
		this.sculpture.commit();
		const gone = this.host.sketch?.()?.clearUsed() ?? 0;
		this.sketched.clear();
		this.say(
			gone === 0
				? "No sketched line is used yet"
				: `${gone} used ${gone === 1 ? "line" : "lines"} cleared from the sketch`,
			STEP_SAID,
		);
		this.changed();
		this.tell();
	}
	/** The sketch's own step, where that was done here, or undone, after everything else that is. */
	private stepSketched(which: "undo" | "redo"): boolean {
		const at = this.sketched.steppedAt(which);
		if (at < 0 || at < this.sculpture.steppedAt(which) || at < (this.placeNext(which)?.at ?? -1))
			return false;
		this.host.sketch?.()?.step(which);
		this.host.sketch?.()?.tell();
		this.say(which === "undo" ? "Sketched lines back" : "Sketched lines cleared again", STEP_SAID);
		this.changed();
		this.tell();
		return true;
	}

	// -- a line that goes over one thing: over it, behind it, or round it ----------------------------

	private crossed: {
		f: FlowShape;
		/** As it was drawn. */
		f0: FlowShape;
		make: (way: Way) => PathShape | null;
		way: Way;
	} | null = null;
	private crossedTimer: ReturnType<typeof setTimeout> | undefined;

	/** The last line another way by what it goes over: a change of mind, which is no step. */
	goRound(way: Way): void {
		const { crossed, sculpture } = this;
		const at = crossed ? sculpture.shapes.indexOf(crossed.f) : -1;
		if (!crossed || at < 0 || this.making) return;
		const f = way === "over" ? crossed.f0 : crossed.make(way);
		if (!f) return;
		sculpture.put(tidyShape(f), at);
		sculpture.amend();
		this.crossed = { ...crossed, f: sculpture.shapes[at], way };
		this.crossLast();
		this.changed();
	}
	private crossLast(): void {
		clearTimeout(this.crossedTimer);
		this.crossedTimer = setTimeout(() => {
			this.crossed = null;
			this.tell();
		}, TIDY_LASTS);
	}

	/** What a line is drawn on. */
	private readonly line: LineHost = {
		thing: (id, at) => this.thingAt(id, at),
		sheet: () => this.grid.kept,
		from: () => (this.goesOn && !this.goesOn.beside ? this.goesOn.p : null),
		look: () => this.host.look(),
		ray: (x, y) => this.host.ray(x, y),
		ground: (eye, dir) => this.seen(eye, dir),
		feel: (eye, dirs) => this.feel(eye, dirs),
		terrain: (eye, dir, most) => this.host.ground(eye, dir, most),
		land: undefined,
		last: (x, y) => {
			const { shapes } = this.sculpture;
			return this.nearestOf(shapes[shapes.length - 1], x, y);
		},
		beneath: (at, reach) => this.beneath(at, reach),
		grid: () => this.host.grid(),
		through: () => {
			const f = this.sculpture.picked;
			return this.through ?? (f ? shapePivot(f) : null);
		},
		screen: (p) => this.screen(p),
		redraw: () => {
			this.dirty = true;
			this.host.redraw();
		},
		ended: () => this.finish(),
	};

	// -- a line kept still, made clean: see clean.ts ---------------------------------------------

	private beside = false;
	private wide = false;
	private ring: { x: number; y: number; full: number; wide: boolean } | null = null;
	private peeks: ReturnType<typeof setTimeout> | undefined;
	/** It has been done once: how it is done is not said any more. */
	private get heldOnce(): boolean {
		return keptPen().held;
	}
	/** The clean shape is to be laid on what is there, not only cast on it. */
	private cleanLaid = false;
	private laying: ReturnType<typeof setTimeout> | undefined;
	/** The last line, while it can be changed for another: which of the shapes it is, and as it was put there. */
	private tidied: { clean: Clean; f: FlowShape; edit: boolean } | null = null;
	private tidyTimer: ReturnType<typeof setTimeout> | undefined;
	/** The one of its points that is held. */
	private spot: { i: number; to: ReturnType<Clean["hold"]>; far: boolean } | null = null;

	/** Whether the pen rests: looked at in every frame, and for one more while it may. */
	private restSoon(): void {
		const d = this.drawing;
		this.ring = null;
		if (!d?.resting) return;
		const full = d.rested();
		if (d.clean) {
			this.dirty = true;
			this.layClean();
			this.said = "Move to size and turn it.";
			if (!this.heldOnce) keepPen({ held: true });
			return;
		}
		if (!d.resting) return;
		if (full > 0) {
			const [x, y] = this.onCanvas(d.last);
			this.ring = { x, y, full, wide: this.wide };
			this.host.redraw();
			return;
		}
		clearTimeout(this.peeks);
		this.peeks = setTimeout(() => this.host.redraw(), PEEK);
	}

	/** Laid once the hand rests: where there is much, that takes a while. */
	private layClean(): void {
		clearTimeout(this.laying);
		const clean = this.drawing?.clean ?? (this.spot && this.tidied?.clean);
		if (!clean) return;
		const lay = () => {
			const drawn = this.drawing?.clean === clean;
			if (this.over || !(drawn || (this.spot && this.tidied?.clean === clean))) return;
			if (drawn) this.cleanLaid = !clean.slow;
			else this.putTidied(true);
			this.changed();
		};
		this.laying = setTimeout(() => {
			const learnt = clean.learn();
			if (learnt) void learnt.then(lay);
			else lay();
		}, TIDY_LAID);
	}

	/** Shift, or another finger, held beside the shape: made even. Answers whether there is one. */
	evened(on: boolean): boolean {
		this.beside = on;
		const clean = this.drawing?.clean;
		if (!clean) return false;
		clean.even = on;
		this.layClean();
		this.changed();
		return true;
	}

	private tidyState(): TidyState | null {
		const { tidied, sculpture } = this;
		// Another line, an undo, or another tool: it is a line like any other.
		if (!tidied || sculpture.tool !== "draw" || !sculpture.shapes.includes(tidied.f)) {
			this.tidied = null;
			return null;
		}
		const { clean, edit } = tidied;
		const { name, closed } = clean;
		const rings = closed && tidied.f.type === "path";
		return { name, also: likely(clean, name), closed: rings, edit };
	}

	/** The clean shape in place of the hand's own line, which was the last: a step of its own, so that Undo gives that back. */
	private tidy(clean: Clean): void {
		const { sculpture } = this;
		const at = sculpture.shapes.length - 1;
		const f = this.unseen(at, () => clean.path(true));
		if (!f || !sculpture.put(tidyShape(f), at)) return;
		sculpture.commit();
		this.tidied = { clean, f: sculpture.shapes[at], edit: false };
		this.tidyLast();
	}
	private tidyLast(): void {
		clearTimeout(this.tidyTimer);
		this.tidyTimer = setTimeout(() => {
			if (!this.tidied || this.tidied.edit) return;
			this.tidied = null;
			this.tell();
		}, TIDY_LASTS);
	}

	/** It as it is now, in the place of what it was. */
	private putTidied(laid: boolean): void {
		const { tidied, sculpture } = this;
		const at = tidied ? sculpture.shapes.indexOf(tidied.f) : -1;
		if (!tidied || at < 0) return;
		const f = this.unseen(at, () => tidied.clean.path(laid));
		if (f && sculpture.put(tidyShape(f), at)) tidied.f = sculpture.shapes[at];
	}

	/** Another shape for it, by its name, or it made even: a change of mind, which is no step. */
	tidyTo(name: string | null): void {
		const { tidied } = this;
		if (!tidied || this.making) return;
		tidied.clean.become(name);
		const put = () => {
			if (this.tidied !== tidied || this.over) return;
			this.putTidied(true);
			this.sculpture.amend();
			this.tidyLast();
			this.changed();
		};
		const learnt = tidied.clean.learn();
		if (learnt) void learnt.then(put);
		else put();
	}
	/** Its points to be dragged, or no more. */
	tidyEdit(on: boolean): void {
		if (!this.tidied) return;
		if (on) this.tidied.edit = true;
		else this.tidied = null;
		this.changed();
	}
	/** The hand's own line again. */
	tidyUndo(): void {
		this.tidied = null;
		this.step("undo");
	}
	/** A closed one as the outline of a stack of rings. */
	tidyRings(): void {
		const { tidied, sculpture } = this;
		const at = tidied ? sculpture.shapes.indexOf(tidied.f) : -1;
		const rings = tidied && tidied.f.type === "path" && tidied.clean.rings(tidied.f.s);
		if (at < 0 || !rings) return;
		this.tidied = null;
		this.act((s) => {
			s.put(tidyShape(this.stands(rings)), at);
			s.choose(at);
			s.tool = "edit";
		});
	}

	private takeSpot(e: HandEvent): boolean {
		const { tidied, sculpture } = this;
		if (!tidied?.edit || !sculpture.shapes.includes(tidied.f)) return false;
		const reach = e.pointerType === "touch" ? SPOT.finger : SPOT.mouse;
		const [x, y] = this.onCanvas(e);
		let near = reach;
		let i = -1;
		tidied.clean.points().forEach((p, j) => {
			const at = this.screen(p);
			const far = at ? Math.hypot(at[0] - x, at[1] - y) : near;
			if (far < near) [near, i] = [far, j];
		});
		if (i < 0) return false;
		sculpture.commit();
		this.spot = { i, to: tidied.clean.hold(i), far: false };
		this.host.redraw();
		return true;
	}
	private pullSpot(e: HandEvent): void {
		const { spot } = this;
		if (!spot) return;
		spot.far = true;
		spot.to(e.clientX, e.clientY, e.shiftKey);
		this.putTidied(false);
		this.layClean();
		this.changed();
	}
	private spotSet(): void {
		const { spot, tidied } = this;
		this.spot = null;
		clearTimeout(this.laying);
		if (!spot?.far || !tidied) return;
		this.putTidied(true);
		this.sculpture.amend();
		this.changed();
	}

	/** What `make` makes, past the shape at `i`: it is not to lie on what it was. */
	private unseen<T>(i: number, make: () => T): T {
		this.skipped = i;
		try {
			return make();
		} finally {
			this.skipped = -1;
		}
	}
	private skipped = -1;

	/** The parts and the shapes near `at` as ground to feel for. `skip`: the shape that is not to lie on itself. */
	private beneath(at: V3, reach: number, skip = this.goesOn?.at ?? this.skipped): Ground {
		const near = Math.max(40, reach * 1.2);
		const pieces: Standing[] = standingNear(this.host.scene(), at, near);
		this.built.forEach(({ shape, pieces: own }, i) => {
			if (shape !== this.live && i !== skip) pieces.push(...own.list());
		});
		return groundOf(pieces);
	}
	/** Terrain along the line `f`, and under its ends: for one that no hand went over it with. */
	private landBy(f: PathShape): Ground[] {
		const { land } = this.host;
		if (!land) return [];
		const line = lineThrough(f);
		const wide = Math.max(widest(f.s), 1);
		const patches = new Patches(() => wide * 1.5);
		const ask = (from: Vec, way: Vec, far: number) => {
			const hit = land(from, way, far);
			if (hit) patches.meet(add(from, way, hit.t), unit(hit.normal));
		};
		if (f.s.lie && f.s.lie !== "free") {
			const n = f.pts.length;
			let left = 0;
			line.forEach((p, i) => {
				left -= i > 0 ? length(sub(p, line[i - 1])) : 0;
				if (left > 0 && i < line.length - 1) return;
				left = wide;
				// Down on it, the way the point before this faces: between two it may be well over the line, or under.
				const own = f.pts[Math.min(n - 1, Math.floor(i / LINE_STEPS))].n;
				const out = own ? wayOut(f, own) : ([0, 1, 0] as Vec);
				ask(add(p, out, OVER_LAND), scaled(out, -1), OVER_LAND * 2);
			});
		}
		for (const p of [line[0], line[line.length - 1]]) ask(p, [0, -1, 0], f.s.hang?.reach ?? wide);
		return [patches.ground];
	}

	/** What a ray meets first of all that is there: what is drawn on. */
	private seen(eye: V3, dir: V3): Hit | null {
		const met = this.ground(eye, dir);
		// From as far back as a line of an orthographic view was drawn.
		const from = Math.hypot(...eye);
		const reach = FAR_OFF + (isFarBack(eye) ? from : 0);
		const land = this.host.land?.(eye, dir, met?.t ?? reach / length(dir));
		if (!land) return met;
		return { t: land.t, normal: land.normal, id: TERRAIN, is: land.water ? "water" : "land" };
	}

	/**
	 * What a ray meets first: a part, or a piece of a shape but the one being
	 * drawn. Terrain is not among them: see `seen`.
	 */
	ground(eye: V3, dir: V3): Hit | null {
		const base = this.host.scene();
		const o = [...eye];
		const d = [...dir];
		const part = base && rayHit(base, o, d);
		const piece = this.pieceAt(o, d);
		return piece && (!part || piece.t < part.t) ? piece : part;
	}

	/** The same for several rays that are close together. */
	private feel(eye: V3, dirs: readonly V3[]): (Hit | null)[] {
		const o = [...eye];
		return hitsAlong([this.host.scene(), this.rows?.own], eye, dirs, ([parts, own], dir) => {
			const d = [...dir];
			const part = parts ? rayHit(parts, o, d) : null;
			const piece = own ? this.pieceAt(o, d, own) : null;
			return piece && (!part || piece.t < part.t) ? piece : part;
		});
	}

	private pieceAt(eye: number[], dir: number[], of?: PlaceScene) {
		const { rows, live } = this;
		if (!rows || rows.count === 0) return null;
		const next = this.sculpture.shapes.length;
		const own = live ? next : (this.goesOn?.at ?? this.skipped);
		const mine = own < 0 ? -1 : rowOfShape(own);
		// Nor what is only shown under the pen.
		const ghost = this.ghostGiven ? rowOfShape(next) : -1;
		return rayHit(of ?? rows.own, eye, dir, (id) => id === mine || id === ghost);
	}

	private readonly screen = (p: V3): readonly [number, number] | null => {
		const shot = this.host.shot();
		return shot && screenPoint(shot, p as number[]);
	};

	/** The line let go: the last of it, and it is a shape. */
	private finish(): void {
		const d = this.drawing;
		if (!d?.ended) return;
		this.drawing = null;
		const f = d.path(true);
		this.live = null;
		this.cleanLaid = false;
		this.ring = null;
		if (d.clean) this.said = null;
		const { sculpture, goesOn } = this;
		if (goesOn) {
			this.goesOn = null;
			const { chain } = this;
			const last = f?.type === "path" ? f.pts[f.pts.length - 1] : null;
			if (last && f?.type === "path" && this.takeEnd(goesOn)) {
				this.goesOn = goesOn;
				this.putOn(f, d instanceof Drawing && d.isRound);
				this.goesOn = null;
				sculpture.commit();
				const p = outOf(f, last.p);
				this.through = p;
				const now = sculpture.shapes[goesOn.at];
				if (chain && now?.type === "path") {
					// The taps go on from where it was drawn to.
					const n = last.n ? wayOut(f, last.n) : null;
					const { hangs, face } = chain.pts[chain.pts.length - 1];
					const on = { f: now, at: goesOn.at, before: goesOn.before, p };
					this.chainTo({ ...chain, on, pts: [{ p, n, hangs, face }], at: on.at, step: true });
				}
			} else sculpture.revert();
			return this.changed();
		}
		// A line drawn is not one of its points: that line is all there.
		if (f) this.ends();
		if (f) {
			this.keepReal();
			sculpture.commit();
			sculpture.add(this.keepsView(f));
			this.through = f.type === "path" ? outOf(f, f.pts[f.pts.length >> 1].p) : shapePivot(f);
			// The brush stays in hand: what is set is the next line's.
			sculpture.choose(-1);
			sculpture.commit();
			if (d.clean) this.tidy(d.clean);
			const make = d instanceof Drawing ? d.crossing() : null;
			if (make) {
				const own = sculpture.shapes[sculpture.shapes.length - 1];
				this.crossed = { f: own, f0: own, make, way: "over" };
				this.crossLast();
			}
			this.brushes.used();
			const deaf = d.deaf && d.heard > 9 && this.pen.press && deafWords();
			const { shapes } = sculpture;
			const behind = this.farBehind(f, shapes[shapes.length - 2]);
			if (behind > 0)
				this.say(`${studsSaid(Math.round(behind))} behind the last one. Undo takes it back.`, 7000);
			else if (deaf) this.say(deaf, 12_000);
		}
		this.changed();
	}

	// -- rubbing out: see rub.ts -----------------------------------------------------------------

	private rub: Rub | null = null;
	private rubber = keptRubber();
	/** Where the rubber is, from the canvas's corner, and how large: under a hand that is down, or a pointer that is not. */
	private rubAt: { x: number; y: number; r: number } | null = null;
	/** The shapes that Models touched since the hand came down keep, to be lit. */
	private readonly litModels = new Map<number, FlowShape>();
	/** The last tap: another there soon after takes what is left of what it cut. */
	private tapped: { at: number; x: number; y: number; left: readonly FlowShape[] } | null = null;

	setRubber(patch: Partial<Rubber>): void {
		this.rubber = rubberSet(this.rubber, patch);
		this.tell();
	}

	private rubFrom(e: HandEvent): boolean {
		this.sculpture.commit();
		if (this.dirty) this.build();
		const { host } = this;
		this.rubAt = null;
		this.litModels.clear();
		this.rub = new Rub(
			{
				drawn: () => this.built,
				cut: (i, left) => {
					const { sculpture } = this;
					const others = sculpture.shapes.length - 1;
					sculpture.swap(i, left);
					this.build();
					return sculpture.shapes.slice(i, i + sculpture.shapes.length - others);
				},
				made: () => {
					const scene = host.scene();
					return scene && host.shapeRows().length > 0
						? madeParts(scene, (id) => host.madeAt(id))
						: [];
				},
				hidden: (p) => this.isHidden(p),
				touched: (row) => {
					const stamp = host.stamp();
					void host.read([row]).then(
						([one]) => {
							if (!one || "problem" in one || host.stamp() !== stamp) return;
							this.litModels.set(row, one.shape);
							host.redraw();
						},
						() => undefined,
					);
				},
			},
			this.rubber.whole,
		);
		this.draw([e]);
		return true;
	}

	/** Something of the place is before `p`, which is a piece's middle. */
	private isHidden(p: V3, covers = { studs: 0.75, share: 0.01 }): boolean {
		const scene = this.host.scene();
		const { eye } = this.host.look();
		const way = sub(p, eye);
		const far = length(way);
		// A piece lies on things, and partly in them.
		const most = 1 - (covers.studs + offOf(far) * covers.share) / far;
		const hit = scene && rayHit(scene, [...eye], way);
		return !!hit && hit.t < most && this.host.madeAt(hit.id) < 0;
	}

	/** The rubber goes on through `samples`, and all the way between them. */
	private rubOn(samples: readonly HandEvent[]): void {
		const { rub, rubAt } = this;
		const shot = this.host.shot();
		if (!rub || !shot) return;
		const places = rubAt ? [rubAt.x, rubAt.y] : [];
		for (const e of samples) places.push(...this.onCanvas(e));
		const r = rubberRound(this.rubber, samples[samples.length - 1], this.pen.press);
		rub.go(shot, places, r);
		this.rubAt = { x: places[places.length - 2], y: places[places.length - 1], r };
	}
	/** The hand that rubs is up: all it took is one step, and each Model one more. */
	private rubDone(rub: Rub, moved: boolean): void {
		const { sculpture, rubAt } = this;
		this.rub = null;
		const { shapes, rows } = rub.end(!moved);
		for (const f of shapes) sculpture.remove(sculpture.shapes.indexOf(f));
		const { tapped } = this;
		const now = performance.now();
		const again =
			!moved &&
			tapped &&
			rubAt &&
			now - tapped.at < TWICE.ms &&
			Math.hypot(rubAt.x - tapped.x, rubAt.y - tapped.y) < TWICE.far;
		if (again) {
			for (const f of [...tapped.left, ...rub.torn]) {
				const i = sculpture.shapes.indexOf(f);
				if (i >= 0) sculpture.remove(i);
			}
			// Of the step the first tap was.
			sculpture.amend();
			this.tapped = null;
		} else {
			const torn = rub.torn.flatMap((f) => {
				const i = sculpture.shapes.indexOf(f);
				if (i < 0) return [];
				this.hangAgain(i);
				return sculpture.shapes[i];
			});
			sculpture.commit();
			this.tapped = !moved && rubAt ? { at: now, x: rubAt.x, y: rubAt.y, left: torn } : null;
		}
		if (rows.length > 0) void this.takeAway(rows);
		this.changed();
	}

	/** The shapes the Models `rows` keep are to go from the place, each a step: they are out of the view now, and gone with Done. */
	private async takeAway(rows: readonly number[]): Promise<void> {
		const { host, sculpture } = this;
		const stamp = host.stamp();
		const read = await host.read(rows).catch(() => null);
		if (this.over || this.making) return;
		if (!read || host.stamp() !== stamp) return this.say("The place changed. Try again.");
		rows.forEach((row, i) => {
			const back = read[i];
			const name = host.nameOf(row);
			if (!back || sculpture.opened.some((own) => own.stamp === stamp && own.row === row)) return;
			if ("problem" in back) return this.say(`${name}: ${back.problem}`);
			sculpture.commit();
			const { picked } = sculpture;
			this.takeBack(row, name, back.shape);
			sculpture.remove(sculpture.shapes.length - 1);
			sculpture.choose(picked ? sculpture.shapes.indexOf(picked) : -1);
			sculpture.commit();
		});
		this.changed();
	}

	// -- grips: see grips.ts ---------------------------------------------------------------

	/** A point of the page as one of the canvas's corner. */
	private toClient(p: V3): [number, number] | null {
		const at = this.screen(p);
		const box = this.host.canvas()?.getBoundingClientRect();
		return at && [at[0] + (box?.left ?? 0), at[1] + (box?.top ?? 0)];
	}
	private onCanvas({ clientX, clientY }: Pick<HandEvent, "clientX" | "clientY">): [number, number] {
		const box = this.host.canvas()?.getBoundingClientRect();
		return [clientX - (box?.left ?? 0), clientY - (box?.top ?? 0)];
	}

	private take(e: HandEvent): boolean {
		if (this.making) return false;
		if (this.drawing?.ended) this.finish();
		this.pressedAt = e;
		this.pressedMs = performance.now();
		this.maySlide = this.editing.take(...this.onCanvas(e), e) && this.editing.mayTap;
		return this.maySlide || this.editing.holds;
	}
	/** What is pressed in Edit may still come to a tap: see `isDab`. */
	private maySlide = false;

	private pressedAt: HandEvent | null = null;
	private pressedMs = 0;
	private handAt: HandEvent | null = null;

	private drag(e: HandEvent, begins: boolean): void {
		let first = begins;
		if (this.maySlide) {
			if (this.isDab(e)) return;
			this.maySlide = false;
			first = true;
		}
		const from = first ? this.moreEnd() : null;
		const over = first && !from ? this.editing.drawsOver() : null;
		if (from) {
			this.goesOn = { ...from, beside: true };
			this.through = from.p;
			this.drawing = this.moreOf(from.f, e);
			this.draw([this.pressedAt ?? e]);
		} else if (over !== null) this.drawOver(this.pressedAt ?? e, over);
		if (this.drawing) return this.draw([e]);
		// From where it was pressed, however late that is known to be a drag.
		if (first && !begins && this.pressedAt) {
			this.editing.drag(...this.onCanvas(this.pressedAt), this.pressedAt, true);
			first = false;
		}
		this.editing.drag(...this.onCanvas(e), e, first);
	}

	private release(e: HandEvent, moved: boolean): void {
		if (this.rub) return this.rubDone(this.rub, moved);
		const d = this.drawing;
		// A press let go where it was is a tap, which comes next.
		if (this.spot) return this.spotSet();
		if (this.maySlide) {
			this.maySlide = false;
			// It slid a little as it touched: a tap all the same, where it was pressed.
			const { clientX: x, clientY: y } = this.pressedAt ?? e;
			return moved ? this.tap(x, y, e.shiftKey || e.ctrlKey || e.metaKey) : undefined;
		}
		if (!d) return moved ? this.editing.release(e.shiftKey) : undefined;
		if (moved && this.chain && this.isDab(e)) {
			const { clientX: x, clientY: y } = this.pressedAt ?? e;
			this.drop();
			return void this.tapPoint(x, y);
		}
		// Rings on water, a fall and a patch of sea are put where they are pressed, but for on a shape, which is picked.
		const { kind } = this.brushes.brush;
		const puts = !moved && kind !== undefined && kind !== "wave" && e.type === "pointerup";
		this.placed = puts && !this.pickable(e.clientX, e.clientY);
		if (!moved && !this.placed) return this.drop();
		// Where it lifted, with the last sample's pressure.
		if (e.type === "pointerup") {
			d.hear(e, true);
			this.handAt = e;
		}
		if (d.clean) this.dirty = true;
		if (d.end()) this.finish();
	}

	private drop(): void {
		this.maySlide = false;
		this.drawing = null;
		this.live = null;
		this.cleanLaid = false;
		this.ring = null;
		this.spot = null;
		this.rub = null;
		this.goesOn = null;
		this.editing.drop();
		this.said = null;
		this.sculpture.revert();
		this.changed();
	}

	/** The press just let go of put water there: it is no tap. */
	private placed = false;

	// -- taps ------------------------------------------------------------------------------

	private tap(x: number, y: number, more: boolean): void {
		const { sculpture, placed } = this;
		const { tool } = sculpture;
		const { draws } = this;
		this.placed = false;
		this.draws = false;
		if (this.making || placed) return;
		if (more && tool === "draw" && !draws) {
			// With Shift it draws nothing: all that is sketched there, or none.
			const lit = this.chain || this.looping ? null : this.sketched.at(x, y, this.wide);
			if (lit) this.followSketched(this.sketched.all(lit));
			return;
		}
		const { eye } = this.host.look();
		const dir = this.host.ray(x, y);
		const hit = this.ground(eye, dir);
		if (this.looping && sculpture.tool === "draw") {
			if (hit) this.tie(hit.id, add(eye, dir, hit.t));
			return;
		}
		const shape = hit ? shapeOfRow(hit.id) : -1;
		const on = hit && sculpture.shapes[shape] ? { shape, at: add(eye, dir, hit.t) } : null;
		// What the rubber touched went as it was let go.
		if (sculpture.tool === "rub") return;
		const lit = tool === "draw" && draws && !this.chain ? this.sketched.at(x, y, this.wide) : null;
		if (lit) return this.followSketched([lit]);
		const end =
			tool === "edit" ? this.moreEnd() : draws && !this.chain && this.endUnder(x, y, this.wide);
		if (end) {
			this.tappedAt = { ms: performance.now(), x, y };
			return this.chainFrom(end, tool === "edit");
		}
		const isMade = !on && hit && this.host.madeAt(hit.id) >= 0;
		if (tool === "draw" && draws && isLine(this.brushes.brush) && (this.chain || !(on || isMade))) {
			if (!this.chain) {
				sculpture.choose(-1);
				if (this.sketched.isNoteAt(x, y, this.wide)) sayAtHand(NOT_A_NOTE);
			}
			void this.tapPoint(x, y);
			return;
		}
		const missed =
			tool === "edit" &&
			!on &&
			this.editing.justMissed(...this.onCanvas({ clientX: x, clientY: y }));
		if (!on && hit && !missed && !this.editing.holds && this.host.madeAt(hit.id) >= 0) {
			void this.takeUp([this.host.madeAt(hit.id)]);
			return;
		} else if (sculpture.tool === "edit") {
			const said = this.editing.tap(...this.onCanvas({ clientX: x, clientY: y }), more, on);
			if (said) this.say(said, 2200);
		} else sculpture.choose(on ? shape : -1);
		sculpture.commit();
		this.changed();
	}

	// -- shapes made before ------------------------------------------------------------------

	/** Takes up the shapes the Models `rows` were made from: a step. One changed by hand since is asked about first. */
	async takeUp(rows: readonly number[]): Promise<void> {
		const { host, sculpture } = this;
		const stamp = host.stamp();
		const isUp = (row: number) =>
			sculpture.opened.some((own) => own.stamp === stamp && own.row === row);
		const wanted = rows.filter((row) => !isUp(row));
		if (this.over || this.making || wanted.length === 0) return;
		const read = await host.read(wanted).catch(() => null);
		if (this.over || this.making) return;
		if (!read || host.stamp() !== stamp) return this.say("The place changed. Try again.");
		this.hands.cancel();
		sculpture.commit();
		const first = sculpture.shapes.length === 0;
		let asking: Asking | null = null;
		wanted.forEach((row, i) => {
			const back = read[i];
			if (!back) return;
			const name = host.nameOf(row);
			if ("problem" in back) return this.say(`${name}: ${back.problem}`);
			if (first) sculpture.collide = back.collide;
			this.hasReal(back);
			if (back.same) this.takeBack(row, name, back.shape);
			else asking ??= { row, name, changes: back.changes, shape: back.shape };
		});
		this.asking = asking;
		// Nothing is done to them by that.
		sculpture.commit(false);
		this.changed();
		this.tell();
	}
	private hasReal({ shape, real }: Extract<ShapeBack, { shape: unknown }>): void {
		const of = shape.type === "path" ? shape.s.tips?.real : undefined;
		if (real && of && !this.sculpture.real.has(of)) this.sculpture.real.set(of, real);
	}
	private asking: Asking | null = null;

	private takeBack(row: number, name: string, shape: FlowShape): void {
		const origin = { row, stamp: this.host.stamp(), name, was: JSON.stringify(shape) };
		if (!this.sculpture.take(shape, origin)) this.say(`${name} cannot be edited`);
	}

	/** What is to be done with one changed by hand: made again as its shape has it, another made beside it, or nothing. */
	answer = (what: "again" | "beside" | null): void => {
		const { asking } = this;
		this.asking = null;
		if (asking && what)
			this.act((s) => {
				if (what === "again") this.takeBack(asking.row, asking.name, asking.shape);
				else s.add(moveShape(asking.shape, scaled(shapeAxes(asking.shape)[0], 2)));
			});
		this.tell();
	};

	/**
	 * The Models taken up found again in another version of the place: by the
	 * shape each keeps, else by its name where that is one's alone. One that is
	 * gone has its shape stay, to be made as a new one.
	 */
	private relink(): void {
		const { host } = this;
		const stamp = host.stamp();
		const lost = [...this.sculpture.origins].filter((own) => own.stamp !== stamp);
		if (lost.length === 0 || this.linking === stamp || this.making) return;
		this.linking = stamp;
		const rows = host.shapeRows();
		void (rows.length > 0 ? host.read(rows) : Promise.resolve([]))
			.catch(() => null)
			.then((read) => {
				this.linking = "";
				if (this.over || !read || host.stamp() !== stamp) return;
				const free = new Map(rows.map((row, i) => [row, read[i]]));
				const left = lost.filter((own) => {
					const row = [...free].find(
						([, back]) => back && "shape" in back && JSON.stringify(back.shape) === own.was,
					)?.[0];
					if (row === undefined) return true;
					free.delete(row);
					Object.assign(own, { row, stamp });
					return false;
				});
				for (const own of left) {
					const named = [...free.keys()].filter((row) => host.nameOf(row) === own.name);
					const row = named.length === 1 ? named[0] : -1;
					free.delete(row);
					Object.assign(own, { row, stamp });
				}
				this.hidden = null;
				this.changed();
			});
	}
	private linking = "";

	/** Ties the style in hand round what `id`'s row is of, at `p`: that post, that beam, that neck, or a Model of many parts. */
	private tie(id: number, p: Vec): void {
		const { sculpture, brushes } = this;
		// Tied, it is where it was put: it does not lie down.
		const own = brushes.style;
		if (!own) return this.say("Take a brush that draws lines first.");
		const s: PathStyle = { ...own, lie: undefined, hang: undefined };
		const thing =
			this.thingAt(id, p) ?? heapThing(standingIn(this.host.scene(), this.host.around(id)));
		const post = thing && new Post(thing, lieOff(s) + 0.02, bandOf(s));
		const turn = post?.turnAt(p);
		// What parts, or hangs, is tied in a knot and its ends hang from that; a rope is a ring.
		const { brush } = brushes;
		const hangs =
			isLine(brush) && !s.tips && (s.locks > 1 || (isForAir(brush) && s.shape === "plate"));
		const tails = post && turn && hangs ? between(post.around(turn.h) * 0.45, 1.2, 5) : 0;
		const wound = post && turn && tiedOn(post, turn, tails, s);
		if (!wound) {
			this.say("There is nothing to tie round here.");
			return;
		}
		const face = wound.pts[wound.zones[0][0]].n ?? [0, 0, 1];
		const f: PathShape = {
			type: "path",
			pts: wound.pts,
			face,
			brush: brush.name,
			s: hangs ? reaching(s, wound.pts, wound.zones) : s,
		};
		const parted = hangs ? strandsOf(f, wound.zones, post) : undefined;
		sculpture.commit();
		sculpture.add(
			this.keepsView(
				this.stands({
					...f,
					...(hangs ? {} : { closed: true }),
					...(parted ? { parted } : {}),
				}),
			),
		);
		sculpture.commit();
		this.looping = false;
		this.changed();
	}

	/** Where a pointer is over the view with nothing pressed, and what a click there would pick. */
	private aim: Hover | null = null;
	private aimed = true;
	private under: { shape?: number; row?: number } | null = null;

	/** What the pointer is over, once a frame while it moves: a shape's line shows, and one made before is outlined. */
	private lookUnder(): void {
		if (this.aimed) return;
		this.aimed = true;
		const { aim } = this;
		const picks = aim && !this.making && !this.hands.busy && !this.looping;
		const was = this.under;
		this.under = picks ? this.pickable(aim.x, aim.y) : null;
		const row = this.under?.row ?? null;
		if (row !== (was?.row ?? null)) this.host.outline(row);
		this.host.pointing(this.editing.hovered ? "handle" : this.under ? "pick" : null);
	}

	/** The shape at a point of the page, or the Model of one made before. */
	private pickable(x: number, y: number): { shape?: number; row?: number } | null {
		const hit = this.ground(this.host.look().eye, this.host.ray(x, y));
		if (!hit) return null;
		const shape = shapeOfRow(hit.id);
		if (this.sculpture.shapes[shape]) return { shape };
		const row = this.host.madeAt(hit.id);
		return row >= 0 ? { row } : null;
	}

	private hover(at: Hover | null): void {
		if (at) this.grid.over(at.x, at.y);
		this.aim = at;
		this.aimed = false;
		if (at || this.under) this.host.redraw();
		const { tool } = this.sculpture;
		if (!this.rub) {
			const [x, y] = at ? this.onCanvas({ clientX: at.x, clientY: at.y }) : [0, 0];
			this.rubAt = at && tool === "rub" ? { x, y, r: this.rubber.size / 2 } : null;
		}
		const shown = this.pen.before !== "off" || !!at?.pen;
		const pen = at && shown && tool === "draw" && !this.looping ? at : null;
		const [x, y] = at ? this.onCanvas({ clientX: at.x, clientY: at.y }) : [0, 0];
		const edits = tool === "edit" && !this.making;
		const other = this.editing.over(at && edits ? { x, y, by: at.pen ? "pen" : "mouse" } : null);
		if (!other && !pen && !this.hovered) return;
		if (pen && !this.hovered) {
			const { back } = this.host.look();
			this.ghost.begin(unit(cross([0, 1, 0], back)));
		}
		this.hovered = pen;
		this.host.redraw();
	}

	// -- from the dock, the panel and the keys ------------------------------------------------

	/** One change, as a step. */
	act(change: (sculpture: Sculpture) => void): void {
		if (this.over || this.making) return;
		this.ends();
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
		this.layAgain();
		this.sculpture.commit();
		this.changed();
	}

	/** The line picked laid anew on what it lies on, where more of it was changed than its colours. */
	private layAgain(): void {
		const { picked: f, before, pick } = this.sculpture;
		if (f?.type !== "path" || before?.type !== "path" || f.s === before.s) return;
		const form = ({ c1: _, c2: __, colours: ___, across: ____, ...s }: PathStyle) =>
			JSON.stringify(s);
		if (form(f.s) !== form(before.s)) this.lay(pick);
	}

	/** The shape at `i`, a line that lies on something, laid there: under way. */
	private lay(i: number): void {
		const { sculpture } = this;
		const laid = this.laidOn(sculpture.shapes[i], i);
		if (laid) sculpture.put(laid, i);
	}
	/** `f` laid on what is there but for the shape at `i`; null for one that lies on nothing. */
	private laidOn(f: FlowShape | undefined, i: number): PathShape | null {
		if (f?.type !== "path" || !f.s.lie || f.s.lie === "free") return null;
		if (this.dirty) this.build();
		const at = f.pts[f.pts.length >> 1].p;
		const reach = Math.max(...f.pts.map(({ p }) => Math.hypot(...sub(p, at))));
		const beneath = this.beneath(outOf(f, at), reach, i);
		const grid = this.host.grid();
		const low = Math.min(...f.pts.map(({ p }) => outOf(f, p)[1]));
		const floor = grid !== null && low - grid < ON_FLOOR ? [floorGround(grid)] : [];
		const laid = drapePath(f, grounds(beneath, ...this.landBy(f), ...floor));
		const { pts, parted } = laid;
		const near = nearTo(
			pts,
			f.closed ? roundTo(f.pts) : f.pts,
			strayOf(f.s),
			into(f, this.host.look().eye),
		);
		return this.stands({
			...laid,
			pts: near,
			...(parted ? { parted: { ...parted, of: near.length } } : {}),
		});
	}
	/** `f` with none of it under the grid, where one is shown. */
	private stands<F extends FlowShape>(f: F): F {
		const grid = this.host.grid();
		return grid === null || this.follow === "off" ? f : stood(f, grid);
	}
	/** The change under way taken back. */
	revert(): void {
		this.sculpture.revert();
		this.changed();
	}

	/** The shape whose style the panel shows: the one picked, or as the next stroke will be. None for blocks. */
	styled(): Dyed | null {
		const f = this.sculpture.picked;
		if (f) return isDyed(f) ? f : null;
		const { brush } = this.brushes;
		if (isLine(brush)) return { ...NEXT_LINE, s: brush.s };
		return (waterShape(brush) as WaterShape | undefined) ?? null;
	}

	/** Another style for it: a change under way, until `settle`. */
	restyle(change: (f: Dyed) => Dyed): void {
		const f = this.styled();
		if (!f || this.making) return;
		const { sculpture } = this;
		const next = change(f);
		if (sculpture.picked) sculpture.put(next);
		else if (next.type === f.type) {
			const { s } = tidyShape(next);
			this.brushes.change((brush) => ({ ...brush, s }) as AnyBrush);
		}
		this.changed();
	}

	/** How finely the water picked is cut, or with `all` every one there is that has that: a change under way. */
	detail(detail: number, all: boolean): void {
		const { sculpture } = this;
		if (!all || !sculpture.picked)
			return this.restyle((was) => ({ ...was, s: { ...was.s, detail } }) as Dyed);
		if (this.making) return;
		sculpture.shapes.forEach((f, i) => {
			if (hasDetail(f)) sculpture.put({ ...f, s: { ...f.s, detail } } as FlowShape, i);
		});
		this.changed();
	}
	/** Pieces of every shape whose detail can be set. */
	detailed(): number {
		return this.built.reduce(
			(n, { shape, pieces }) => n + (hasDetail(shape) ? pieces.wanted : 0),
			0,
		);
	}

	/** Whether what lies on a shape goes along as that is changed. */
	carry(on: boolean): void {
		this.sculpture.carry = on;
		this.tell();
	}

	collide(on: boolean): void {
		this.sculpture.collide = on;
		this.tell();
	}

	tool(tool: SculptTool): void {
		if (this.making) return;
		this.ends();
		this.hands.cancel();
		this.hands.look = false;
		if (tool === "edit") this.shutHands();
		this.sculpture.tool = tool;
		if (tool === "edit") this.pickLast();
		// The row is then the brush's, and not the last shape's.
		else this.sculpture.choose(-1);
		if (!this.roomy) this.open = null;
		this.looping = false;
		this.editing.over(null);
		this.changed();
	}

	/** What was open of the brush in hand would be the picked shape's in Edit: shut as it begins. */
	private shutHands(): void {
		if (this.sculpture.tool !== "edit" && (this.open === "studio" || this.open === "colour"))
			this.open = null;
	}

	/** Edit is of something: the shape drawn last, where none is picked. */
	private pickLast(): void {
		const { sculpture } = this;
		if (sculpture.picked) return;
		sculpture.choose(sculpture.shapes.length - 1);
		sculpture.commit();
	}

	mode(mode: ArrangeMode): void {
		this.ends();
		this.hands.cancel();
		this.hands.look = false;
		this.shutHands();
		this.sculpture.tool = "edit";
		this.pickLast();
		if (!this.roomy) this.open = null;
		this.sculpture.mode = mode;
		this.looping = false;
		this.editing.over(null);
		this.changed();
	}

	/** Every drag turns the view, for a pen with no key and no button: until it is put away, or a tool is taken. */
	look(on: boolean): void {
		this.hands.cancel();
		this.hands.look = on;
		this.hover(null);
		this.tell();
	}

	keysOut(): void {
		if (this.keys) return;
		this.keys = true;
		this.tell();
	}
	private keys = false;

	loop(on: boolean): void {
		if (on) this.tool("draw");
		this.looping = on;
		this.changed();
	}

	/** How wide and how thick what is in hand is: of rings, the widest of those picked. */
	private sizeNow(): { wide: number | null; thick: number | null } {
		const { picked: f, at } = this.sculpture;
		const to = (v: number) => Math.round(v * 100) / 100;
		if (f?.type === "rings") {
			const rings = at.parts.length > 0 ? at.parts.map((i) => f.rings[i]) : f.rings;
			return { wide: to(2 * Math.max(...rings.map(({ rx }) => rx))), thick: to(f.s.thick) };
		}
		const water = f ? (isWater(f) ? { kind: f.type, s: f.s } : null) : this.brushes.sized;
		if (water?.kind) return { wide: to(waterSize(water.kind, water.s)), thick: to(water.s.thick) };
		const s = f?.type === "path" ? f.s : f ? null : this.brushes.style;
		if (!s) return { wide: null, thick: null };
		const flat = ["plate", "scale", "fin"].includes(s.shape) && !s.tips;
		return { wide: to(widest(s)), thick: flat ? to(thickest(s)) : null };
	}

	/** What is in hand made so wide, or so thick: under way until `sizeSet`, and shown at its size in the view. */
	setWide(v: number): void {
		const { wide } = this.sizeNow();
		if (wide) this.resize(v / wide, 1, v);
	}
	setThick(v: number): void {
		const { thick } = this.sizeNow();
		if (thick) this.resize(1, v / thick, v);
	}
	private resize(width: number, thick: number, shown: number | null): void {
		if (this.making) return;
		const { sculpture } = this;
		const { picked: f, at } = sculpture;
		this.sizing = shown;
		if (f?.type === "path") sculpture.put({ ...f, s: sizedStyle(f.s, width, thick) });
		else if (f && isWater(f))
			sculpture.put({ ...f, s: waterSized(f.type, f.s, width, thick) } as FlowShape);
		else if (f?.type === "rings") {
			const all = at.parts.length === 0;
			const rings = f.rings.map((ring, i) =>
				all || at.parts.includes(i) ? { ...ring, rx: ring.rx * width, rz: ring.rz * width } : ring,
			);
			sculpture.put({ ...f, rings, s: { ...f.s, thick: f.s.thick * thick } });
		} else if (!f) this.brushes.resize({ width, thick });
		this.changed();
	}
	sizeSet(): void {
		if (this.sizing === null) return;
		this.sizing = null;
		this.settle();
	}
	private sizing: number | null = null;

	/** Something done to the brushes: which is in hand, or what it is. */
	brushed<T>(change: (brushes: BrushHand) => T): T {
		const answer = change(this.brushes);
		this.changed();
		this.tell();
		return answer;
	}

	/**
	 * Another brush in hand, to draw with: what is picked is let go, as it is.
	 * Opened for the line picked, it is that line's from now on instead; what
	 * no brush is for is let go.
	 */
	takeBrush(id: string): void {
		if (this.making) return;
		if (!this.isOfPick()) {
			const { open } = this;
			this.tool("draw");
			this.brushes.take(id);
			this.keepReal();
			// It is still there to look for another in.
			this.open = open;
			this.settle();
			return this.tell();
		}
		this.hands.cancel();
		const { brushes, sculpture } = this;
		brushes.take(id);
		const f = sculpture.picked;
		sculpture.commit();
		const { brush, sized } = brushes;
		this.keepReal();
		if (f?.type === "path" && isLine(brush)) sculpture.put(restyled(f, brush, brushes.size));
		else if (f && sized.kind && f.type === sized.kind)
			// A fall goes on down as far as it did.
			sculpture.put({
				...f,
				brush: sized.name,
				s: f.type === "fall" ? { ...sized.s, drop: f.s.drop } : sized.s,
			} as FlowShape);
		else if (f) sculpture.choose(-1);
		this.settle();
		this.tell();
	}

	/** The real parts the brush in hand lays, kept with what is drawn: the brush may be thrown away before that is made. */
	private keepReal(): void {
		const { brush } = this.brushes;
		const of = isLine(brush) ? brush.s.tips?.real : undefined;
		if (isLine(brush) && of && brush.model) this.sculpture.real.set(of, brush.model);
	}

	/**
	 * A brush that lays `things` along its lines, one after another, kept among
	 * a person's own and in hand. `model`: the parts themselves, as a file.
	 */
	useAsTip(things: readonly TipThing[], model?: string): void {
		if (this.over) return;
		const real = model && model.length <= REAL_MOST ? model : undefined;
		const s = styleOfTips(things, real && nameOfReal(real));
		if (typeof s === "string") return this.say(`${s}.`);
		const name = things.length === 1 ? things[0].name : `${things[0].name} and others`;
		this.sculpture.choose(-1);
		this.tool("draw");
		const kept = this.brushed((all) =>
			all.saveNew({ s, pen: {}, ...(real ? { model: real } : {}) }, name),
		);
		const boxes = things.reduce((sum, { pieces }) => sum + pieces.filter((q) => q.box).length, 0);
		const are = boxes === 1 ? "is drawn as its box" : "are drawn as their boxes";
		const rest = !real
			? " Its parts are made plain."
			: boxes > 0
				? ` ${boxes} of its parts ${are} until you press Done.`
				: "";
		if (kept) this.say(`${kept} is in hand, and kept under Mine.${rest}`, 9000);
	}

	/** Every tool put away, or brought back. */
	setBare(on: boolean): void {
		this.bare = on;
		this.tell();
	}
	private bare = false;

	/** Opens the brushes, then their settings, then shuts them; the colours, then shuts those. */
	openNext(what: "brushes" | "colour"): void {
		const { open } = this;
		const ofPick = open !== null && this.isOfPick();
		if (what === "colour") this.setOpen(open === "colour" ? null : "colour", ofPick);
		else this.setOpen(open === "brushes" ? "studio" : open === "studio" ? null : "brushes", ofPick);
	}
	/**
	 * `ofPick`: it is of the shape picked, asked for on its card. Else it is of
	 * the hand's: what is set there is of the next line, so that is drawn next.
	 */
	setOpen(open: Open, ofPick = false): void {
		this.ofPick = ofPick;
		const sets = open === "studio" || open === "colour";
		if (sets && !ofPick && this.sculpture.tool === "edit") this.tool("draw");
		this.open = open;
		if (open) this.bare = false;
		this.tell();
	}
	private open: Open = null;
	private ofPick = false;
	private isOfPick = (): boolean => this.ofPick && !!this.sculpture.picked;
	/** What is open is beside what is drawn, and stays while a hand is at work: but for the brushes, which are for choosing one. */
	roomy = false;
	/** Those stay as well. */
	private pinned = keptPinned();
	pin(on: boolean): void {
		this.pinned = on;
		keepPinned(on);
		this.tell();
	}

	/** Whether the next line lies on what is under it. */
	setFollow(follow: Follow): void {
		this.follow = follow;
		this.tell();
	}
	private follow: Follow = "auto";

	setPen(patch: Partial<PenChoice>, fingers = this.fingersDraw): void {
		choosePen(this.penHere, patch, { fingers });
	}

	/** What is in hand so many times as wide, or as thick: a step once the key is let go (`settle`). */
	wider(by: number, thicker = 1): void {
		if (this.hands.busy || this.making) return;
		if (this.sculpture.tool === "rub") {
			if (thicker !== 1) return;
			this.setRubber({ size: rubberStep(this.rubber, by) });
			if (this.rubAt) this.rubAt = { ...this.rubAt, r: this.rubber.size / 2 };
			return this.say(`Size ${this.rubber.size}`, 1500);
		}
		this.resize(by, thicker, null);
		const { wide, thick } = this.sizeNow();
		const said = thicker === 1 ? wide && `Width ${wide}` : thick && `Thickness ${thick}`;
		if (said) this.say(said, 1500);
	}

	addRings(): void {
		const { target, eye, back } = this.host.look();
		const far = Math.max(1, offOf(-dot(sub(this.through ?? target, eye), back)));
		// A quarter of what is seen there, and not a size nobody would choose.
		const size = between(Math.round((far * 0.25) / 8 / 0.25) * 0.25, 0.25, 8);
		const at = this.through ?? target;
		const grid = this.host.grid();
		this.sculpture.tool = "edit";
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
	picks(patch: { several?: boolean; softly?: boolean; every?: boolean }): void {
		Object.assign(this.sculpture, patch);
		this.changed();
	}

	/** What is picked made sharp, or smooth where all of it is. */
	sharp(): void {
		const { picked, at } = this.sculpture;
		if (picked) this.replace(makeSharp(picked, at, !areSharp(picked, at)));
	}

	/** The path picked closed into a loop, or opened. */
	closed(on: boolean): void {
		const f = this.sculpture.picked;
		if (f?.type === "path") this.replace({ ...f, closed: on || undefined });
	}

	/** A ring more, between the two furthest apart. */
	addRing(): void {
		const f = this.sculpture.picked;
		if (f?.type !== "rings") return;
		const { shape, part } = ringAdded(f);
		this.replace(shape, { parts: [part], dots: [] });
	}

	/** The box on the page round what is picked and its handles. */
	pickedBox(): [number, number, number, number] | null {
		const box = this.editing.box();
		const canvas = this.host.canvas()?.getBoundingClientRect();
		if (!box || !canvas) return null;
		const [x, y] = [canvas.left, canvas.top];
		return [box[0] + x, box[1] + y, box[2] + x, box[3] + y];
	}

	/** The way from what is looked at to the camera. */
	back(): Vec {
		return unit(this.host.look().back);
	}

	/** Whether a drag snaps now: Shift the other way than the snaps are. */
	snaps(other: boolean): boolean {
		return stepsFor(this.host, other).move > 0;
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
		if (this.stepChain(which)) return;
		this.ends();
		if (this.stepSketched(which)) return;
		if (this.stepPlace(which)) return;
		const { host, sculpture } = this;
		const was = sculpture.shapes;
		const { placed, places } = sculpture;
		const there = which === "undo" && placed !== null ? host.unmake(placed) : null;
		if (there === false)
			return this.say("Your last shapes are in the place. Edit picks them up again.");
		if (which === "redo" && places !== null && !host.remake(places, was.length))
			return this.say("Nothing to redo", STEP_SAID);
		if (!this.sculpture.step(which))
			return this.say(which === "undo" ? "Nothing more to undo" : "Nothing to redo", STEP_SAID);
		// Those that Undo in Build took out one by one are undone here too.
		if (typeof there === "number" && there < sculpture.shapes.length) {
			sculpture.only(there);
			if (there === 0) return this.step(which);
		}
		const now = this.sculpture.shapes;
		this.sayStep(
			was.filter((f) => !now.includes(f)),
			now.filter((f) => !was.includes(f)),
			which === "undo",
		);
		this.changed();
	}

	/** What `which` would do to the place itself, where that is nothing of what is made here. */
	private placeNext(which: "undo" | "redo"): PlaceNext | null {
		const { sculpture } = this;
		const next = this.host.place?.next(which) ?? null;
		if (!next) return null;
		// What Undo in Build took out of what was made here goes back there.
		if (which === "redo" && next.by !== undefined && next.by === sculpture.placed) return next;
		if (next.by !== undefined && sculpture.puts.has(next.by)) return null;
		// Models taken up are known by their rows, which a step back would move.
		if (which === "undo" && sculpture.origins.size > 0) return null;
		return next;
	}
	private readonly asks = new StepAsk();
	/** The place's step, where that was done, or undone, after the last one here. */
	private stepPlace(which: "undo" | "redo"): boolean {
		const next = this.placeNext(which);
		if (!next || next.at < this.sculpture.steppedAt(which)) {
			// What is made here is this visit's, whenever it was.
			if (which === "undo") this.asks.waits(false);
			return false;
		}
		const before = next.by === undefined && !this.asks.here(next.at);
		if (which === "undo" && this.asks.waits(before)) {
			this.say(beforeSaid(next.label), ASK_WAITS);
			return true;
		}
		this.host.place?.step(which);
		this.say(placeStepSaid(which, next), STEP_SAID);
		return true;
	}
	/** The place has other steps than it had: Undo and Redo may have something to do, or nothing. */
	placeStepped(): void {
		this.tell();
	}

	/** What a step did, where it did it and in a few words: `gone` and `come` are the shapes it took and gave. */
	private sayStep(gone: readonly FlowShape[], come: readonly FlowShape[], back: boolean): void {
		const more = come.length - gone.length;
		const some = more < 0 ? gone : come;
		// Several of one brush are lines: a brush's name has no other form.
		const kinds = new Set(some.map((f) => (f.type === "path" ? "Line" : nameOfShape(f))));
		const count = Math.abs(more);
		const what =
			count > 1
				? `${count} ${kinds.size > 1 ? "shapes" : plural([...kinds][0])}`
				: some.slice(0, 1).map(nameOfShape).join("");
		if (some.length > 0) this.editing.flash(come.length > 0 ? come : gone, come.length === 0);
		if (more < 0) this.say(`${what} ${back ? "undone" : "taken away again"}`, STEP_SAID);
		else if (more > 0) this.say(`${what} back`, STEP_SAID);
		else this.say(`Change ${back ? "undone" : "made again"}`, STEP_SAID);
	}

	/** Esc: a line or a grip let go of, then Loop, then a step out of what is picked. False for none of them. */
	letGo(): boolean {
		if (this.hands.cancel()) return true;
		if (this.sketched.keyed) {
			this.sketched.clear();
			this.live = null;
			this.changed();
		} else if (this.chain) this.ends();
		else if (this.looping) this.loop(false);
		else if (this.hands.look) this.look(false);
		else if (this.open) this.setOpen(null);
		else if (this.tidied?.edit) this.tidyEdit(false);
		else if (this.sculpture.tool === "edit" && this.editing.out()) this.changed();
		else if (this.sculpture.pick >= 0) {
			this.sculpture.choose(-1);
			this.changed();
		} else if (this.sculpture.tool !== "draw") this.tool("draw");
		else return false;
		return true;
	}
	/** The page may be going: a line in hand is all there as far as it is, and a step. */
	keepNow(): void {
		const { drawing } = this;
		if (drawing && !this.making && !this.rub) {
			drawing.end();
			this.finish();
			this.hands.cancel();
		}
		this.sculpture.commit();
	}
	/** Others were put beside what is here, by keeping.ts. */
	joined(): void {
		this.relink();
		this.changed();
	}

	/** Esc: one step out each time. It never leaves with work that is not in the place. */
	stepOut(): void {
		if (this.letGo() || this.making) return;
		if (this.sculpture.waits)
			this.say("Your shapes are not in the place yet. Done puts them there.");
		else this.close();
	}

	close(): void {
		if (this.making) return;
		// One taken up and not changed is as it is in the place.
		this.sculpture.putBack();
		this.host.over(false);
	}

	/**
	 * Out of it for another mode, what is drawn put in the place first. Where
	 * the place would not have it, that was said, and it is kept to go on with:
	 * nobody is held here for it. False only while it is being made.
	 */
	async leave(): Promise<boolean> {
		if (this.making) return false;
		if (this.sculpture.waits) await this.make();
		if (!this.over) this.close();
		return this.over;
	}

	async make(): Promise<void> {
		if (this.over || this.making) return;
		this.ends();
		this.hands.cancel();
		this.sculpture.commit();
		const { sculpture } = this;
		sculpture.putBack();
		const { collide, opened } = sculpture;
		if (sculpture.shapes.length + opened.length === 0) return this.close();
		const stamp = this.host.stamp();
		const there = opened.filter((own) => own.stamp === stamp && own.row >= 0);
		// Those with a Model to take the place of come first, each beside its own; then what is new.
		const at = (i: number) => there.indexOf(sculpture.from[i] as Origin);
		const order = sculpture.shapes.map((_, i) => i);
		const mine = order.filter((i) => at(i) >= 0);
		const shapes = [...mine, ...order.filter((i) => at(i) < 0)].map((i) => sculpture.shapes[i]);
		const linked = mine.map((i) => there[at(i)]);
		const replaces = [...linked, ...there.filter((own) => !linked.includes(own))].map(
			({ row }) => row,
		);
		if (this.dirty) this.build();
		const shown = new Map(this.built.map(({ shape, pieces }) => [shape, pieces.wanted]));
		// As each is shown: with fewer pieces than it asks for, where that is more than one shape has.
		const made = shapes.map((shape) => withinMost(shape));
		const counts = shapes.map((shape, i) => shown.get(shape) ?? countPieces(made[i]));
		this.making = true;
		this.tell();
		const real = sculpture.realOf(shapes);
		const id = `shapes-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
		const done = await this.host
			.make({
				shapes: made,
				counts,
				collide,
				...(sculpture.carry ? {} : { carry: false }),
				...(real ? { real } : {}),
				...(replaces.length > 0 ? { replaces } : {}),
				id,
			})
			.catch(() => false);
		if (done) {
			// Kept until the place is saved: see keeping.ts.
			this.sculpture.empty(id);
			this.sketched.put(id, shapes);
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
		if (done) this.host.over(this.replaced);
		else {
			if (this.replaced) this.placeDrawn();
			// The notice at the top says why; whoever draws is not looking there.
			this.say("It could not be put in the place. It is all still here.");
		}
		this.replaced = false;
		// Refused: its handles and marks are back.
		this.changed();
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
		const { eye, back, target } = this.host.look();
		if (this.sizing !== null) {
			// As wide as the line is, in the middle of the view and as far off as the last one was.
			const from = this.through ?? target;
			const far = Math.max(0.1, -dot(sub(from, eye), back));
			const k = far * 0.016 * this.host.gizmoSize();
			built.ring(add(eye, back, -far), [...back], this.sizing / 2, k * 0.25, [
				...shownGizmos().first,
			]);
			return;
		}
		if (!hovered || this.drawing || this.pen.before === "off") return;
		const dir = this.host.ray(hovered.x, hovered.y);
		const met = this.tipAt(hovered);
		const at = met
			? add(add(eye, dir, met.t), met.normal, 0.05)
			: onPlane(eye, dir, this.through ?? target, back);
		if (!at) return;
		const k = Math.hypot(...sub(eye, at)) * 0.016 * this.host.gizmoSize();
		const { first, held } = shownGizmos();
		const { brush, style, size } = this.brushes;
		// Of a dab the patch it is, and of water how large that is.
		const own = isLine(brush)
			? style && (brush.dabs ? dabRadius(style) : 0) + acrossOf(style) / 2
			: waterSize(brush.kind, waterSized(brush.kind, brush.s, size.width, size.thick)) / 2;
		const wide = Math.max(own ?? 0, k * 0.6);
		// Water lies level, whatever it is begun on.
		const n = brush.kind && brush.kind !== "fall" ? [0, 1, 0] : [...(met ? met.normal : back)];
		built.ring(at, n, wide, k * 0.22, [...(met ? first : held)], 40);
	}
}

/** How much is seen through a shape. */
export const clearness = (f: FlowShape): number => (isDyed(f) ? (f.s.transparency ?? 0) : 0);

/** By a scene's kinds: what of the four a part is taken as. A corner wedge and a mesh are their boxes. */
const FORMS: Partial<Record<(typeof SCENE_KINDS)[number], FlowPiece["g"]>> = {
	wedge: 1,
	cylinder: 2,
	ball: 3,
};

/** The parts of `scene` within `near` studs of `at`, their own size aside. */
export const standingNear = (scene: PlaceScene | null, at: V3, near: number): Standing[] =>
	standing(scene, (data, o) => {
		const far = Math.hypot(data[o + 9] - at[0], data[o + 10] - at[1], data[o + 11] - at[2]);
		if (far < near) return true;
		return far - Math.hypot(...data.subarray(o, o + 9)) / 2 < near;
	});

/** The same with their colours, as a brush lays them; those of no plain form are their boxes. */
export const tipPieces = (scene: PlaceScene | null, ids: ReadonlySet<number>): TipPiece[] =>
	standing(
		scene,
		(_, o, words) => ids.has(words[o + 13]),
		(one, kind, colour, id): TipPiece => ({
			...one,
			row: id,
			c: `#${[colour, colour >>> 8, colour >>> 16].map((v) => (v & 255).toString(16).padStart(2, "0")).join("")}`,
			...(kind === "block" || FORMS[kind] !== undefined ? {} : { box: true }),
		}),
	);

/** The parts of `scene` whose rows are in `ids`, as a loop is tied round them. */
export const standingIn = (scene: PlaceScene | null, ids: ReadonlySet<number>): Standing[] =>
	standing(scene, (_, o, words) => ids.has(words[o + 13]));

function standing<T extends Standing = Standing>(
	scene: PlaceScene | null,
	is: (data: Float32Array, o: number, words: Uint32Array) => boolean,
	as: (one: Standing, kind: (typeof SCENE_KINDS)[number], colour: number, id: number) => T = (
		one,
	) => one as T,
): T[] {
	const out: T[] = [];
	if (!scene) return out;
	for (const set of [scene.kinds, scene.translucent])
		for (const kind of SCENE_KINDS) {
			const { data, count } = set[kind];
			const words = new Uint32Array(data.buffer, data.byteOffset, data.length);
			for (let i = 0; i < count; i++) {
				const o = i * SCENE_STRIDE;
				if (!is(data, o, words)) continue;
				const axis = (a: number): Vec => [
					data[o + a * 3],
					data[o + a * 3 + 1],
					data[o + a * 3 + 2],
				];
				const long = [0, 1, 2].map((a) => Math.hypot(...axis(a)) || 1e-6);
				const [x, y, z] = [0, 1, 2].map((a) => scaled(axis(a), 1 / long[a]));
				const one: Standing = {
					p: [data[o + 9], data[o + 10], data[o + 11]],
					x,
					y,
					z,
					s: [long[0], long[1], long[2]],
					g: FORMS[kind] ?? 0,
				};
				out.push(as(one, kind, words[o + 12], words[o + 13]));
			}
		}
	return out;
}
