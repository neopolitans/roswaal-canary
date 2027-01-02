/**
 * Drawing in a place: the tool in hand, the line under it, and what the page
 * shows of them. What is drawn is the book's (`book.ts`), a line under way
 * `stroke.ts`'s, whose each pointer is `../shapes/hands.ts`'s, and how it
 * looks `../viewport/pencil.ts`'s.
 *
 * Nothing here changes the place. While a hand draws, the view draws the line
 * alone again, and not the place under it (`SketchHost.redrawLine`).
 */

import { beforeSaid, type PlaceSteps, placeStepSaid } from "../../../../app/placeHistory.js";
import { ASK_WAITS, StepAsk, stepped, steppedAt, undoneSince } from "../../../../app/stepOrder.js";
import type { Vec } from "../../../../core/flow/recipe.js";
import type { CleanShape } from "../../../../core/flow/tidy/shapes.js";
import { perfected } from "../../../../core/flow/tidy/shapes.js";
import { Built, type BuiltBlock } from "../../../../core/sketches/built.js";
import type { DraftKind, Pose } from "../../../../core/sketches/drafting.js";
import { facesOf, type Lies, outOfThree } from "../../../../core/sketches/laid.js";
import { layerAt, withLayer, withLinesOf } from "../../../../core/sketches/layers.js";
import { JOINT } from "../../../../core/sketches/line.js";
import { lineMarks } from "../../../../core/sketches/lineMarks.js";
import {
	ownGroup,
	type PlaceView,
	type Plane,
	Planes,
	planeName,
	relaid,
	type Touch,
} from "../../../../core/sketches/planes.js";
import type { OnPage } from "../../../../core/sketches/rubLine.js";
import {
	changedPage,
	type DrawnFrom,
	isFine,
	keptLine,
	type LineKind,
	lineCount,
	lineJoints,
	linesGone,
	newLayer,
	onPaper,
	outOf,
	type Paper,
	pageId,
	SKETCH_MOST,
	type Sketch,
	type SketchLayer,
	type SketchLine,
	type SketchPage,
	shownLines,
	withoutPage,
	withPage,
} from "../../../../core/sketches/sketch.js";
import { STEADY_SEEN } from "../../../../core/sketches/steady.js";
import { aheadOf, offOf, shareOf } from "../../../../core/sketches/stood.js";
import { begunFrom, framed, thingById } from "../../../../core/sketches/things.js";
import type { Sheet } from "../shapes/drawing.js";
import { type Pointed, pointedBy } from "../shapes/editing.js";
import { seenThrough } from "../shapes/feel.js";
import { type Along, farOf, pushed, sheetAt } from "../shapes/grid.js";
import type { GripView } from "../shapes/grips.js";
import { ringAtHand } from "../shapes/handAsks.js";
import { type HandEvent, Hands, type HandsHost, type Hover } from "../shapes/hands.js";
import {
	choosePen,
	deafWords,
	type HandKind,
	handOf,
	keepPen,
	keptPen,
	onPen,
	penKind,
	penOf,
	penSeen,
} from "../shapes/pen.js";
import {
	keptRubber,
	type Rubber,
	rubberRound,
	rubberSet,
	rubberStep,
	TWICE,
} from "../shapes/rubHand.js";
import {
	add,
	between,
	cross,
	dot,
	onPlane,
	type PenChoice,
	scaled,
	sub,
	unit,
	type V3,
} from "../shapes/strokes.js";
import { setThroughWater, throughWater } from "../shapes/throughWater.js";
import { DeepShot } from "../viewport/deepShot.js";
import type { HandleBuilder } from "../viewport/handles.js";
import type { ViewShot } from "../viewport/marquee.js";
import { LineRows, type PencilLook, type PencilPage } from "../viewport/pencil.js";
import type { SketchBook } from "./book.js";
import { Draft, type DraftStep } from "./draft.js";
import type { DraftMode } from "./draftHandles.js";
import { offerDrafting } from "./draftNow.js";
import type { DraftWays } from "./draftWays.js";
import { type EditMode, LineEdit } from "./lineEdit.js";
import { type SketchMarked, SketchMarks } from "./marks.js";
import {
	cornersOf,
	FACING,
	PAPER_WAYS,
	type PaperWay,
	paperAt,
	paperOn,
	paperPage,
	paperUnder,
	squareTo,
} from "./papers.js";
import { LineRub } from "./rubbing.js";
import { type LineInHand, SteadiedStroke } from "./steadied.js";
import { type CleanLine, namesOf, type Pencil, SketchStroke } from "./stroke.js";
import {
	draws,
	FADES,
	inFirstColour,
	keepTools,
	keptTools,
	type Pencils,
	SIZES,
	type SketchTool,
	STRENGTHS,
} from "./tools.js";

/** Where the camera is, and what it looks at. */
export interface SketchPose {
	target: V3;
	yaw: number;
	pitch: number;
	dist: number;
}

/** What a session asks of the view it is in. Places on the view are in CSS pixels of the page. */
export interface SketchHost
	extends Pick<
		HandsHost,
		"capture" | "turn" | "pan" | "zoom" | "pose" | "letGo" | "give" | "onStick"
	> {
	canvas(): HTMLElement | null;
	look(): { eye: V3; back: V3; target: V3; dist: number };
	ray(x: number, y: number): V3;
	shot(): ViewShot | null;
	/** The editor's marks are drawn: not while a picture of the place is taken. */
	marked(): boolean;
	/** The view shows this of the sketch from its next whole frame on. */
	show(look: PencilLook): void;
	/** The next frame draws the line in hand again, and nothing else that has not changed. */
	redrawLine(): void;
	redraw(): void;
	/** How bright the picture is about there, or in its middle, 0 to 1; null where it cannot be read. */
	behind?(at?: { x: number; y: number }): number | null;
	/** What is seen, once it is read back; null where it cannot be. */
	deep(): Promise<DeepShot | null>;
	/** How far into the view a part one sees through is there; null for none. */
	glass?(x: number, y: number): number | null;
	/** The blocks of the place that are large enough on the page to begin and end a line on. */
	blocks(): readonly BuiltBlock[];
	/** The camera goes there in a moment; answers where it was. */
	fly(to: SketchPose): SketchPose;
	/** The camera as it is now, for a line to keep. */
	from?(): DrawnFrom;
	/** Its eye to that very place, turned that way, in a moment: true once it is there, false where something else has moved it meanwhile. */
	goTo?(to: Omit<DrawnFrom, "fov">): Promise<boolean>;
	/** The place under a point of the page, as it is this moment; null for the sky. */
	met?(x: number, y: number): V3 | null;
	/** `visit`, out of Isolate first where the thing is not of what is isolated. */
	visit?(id: string): void;
	/** It is there now, where it is still on its way. */
	arrive?(): void;
	/** A line or a rub begins. */
	begins?(): void;
	/** The press was the one that shut a menu, and draws nothing. */
	shuts?(): boolean;
	/** The menu of what is sketched at a place of the page; false where nothing is. */
	menu?(x: number, y: number, touch: boolean): boolean;
	/** The step of the snap, studs; 0 for none. */
	snap(): number;
	/** And of a turn, in degrees. */
	turnSnap?(): number;
	/** How large handles are, times their usual size. */
	gizmoSize?(): number;
	/** The notes and drawings picked in DataModel, by their ids. */
	things?(): readonly string[];
	/** The handles are drawn anew, where nothing else has moved. */
	handles?(): void;
	/** There is water here. */
	water?(): boolean;
	/** The place's own steps, where they can be taken from here. */
	place?: PlaceSteps;
	/** The session is over. */
	over(): void;
}

/** What a line is drawn on: the place's own space, a paper, or what is seen there. */
export type DrawnOn = "air" | "note" | "paper" | "surface";
export const DRAWN_ON: readonly DrawnOn[] = ["air", "note", "paper", "surface"];
/** In the place's own space, on flats that are found. */
const isAir = (on: DrawnOn): boolean => on === "air" || on === "note";
export type SketchOpen = "papers" | "layers" | "colour" | "pen" | null;

export interface SketchState {
	/** The drafting tool that lies in the place, null for none; and whether it snaps. */
	/** The drafting tool in hand, all that are out, and how they behave; `size`: studs to a mark. */
	draft: {
		kind: DraftKind;
		out: readonly DraftKind[];
		ways: DraftWays;
		size: number;
		/** How it is turned in the place, in degrees about X, Y and Z, and the angle between the arm's rulers. */
		turned: readonly [number, number, number] | null;
		swing: number;
		/** The compass's arm: how far round, in degrees, and how far open, in studs. */
		arm: { at: number; open: number };
		/** It is its second form. */
		second: boolean;
		/** The protractor is all the way round, whichever is in hand. */
		full: boolean;
	} | null;
	on: DrawnOn;
	tool: SketchTool;
	/** Edit is in hand: what a drag does, whether a line is picked, and a point of it. */
	edit: { mode: EditMode; line: boolean; point: boolean; many: number; several: boolean } | null;
	/** What the tool in hand draws with; with the rubber, what the last one did; and with a line picked in Edit, that one's own. */
	pencil: Pencil;
	rubber: Rubber;
	/** How far the place steps back behind the sketch, 0 to 1. */
	fade: number;
	/** The layer drawn on, by its id. */
	layer: number;
	pages: readonly SketchPage[];
	/** The one drawn on. */
	page: number;
	hidden: boolean;
	/** The flat the next line in the air lies on, where there is one; `moves`: the last line could be put on it. */
	/** The flat drawn on, and how far off it is where the hand is, studs. */
	flat: { name: string; chosen: boolean; moves: boolean; far: number | null } | null;
	/** Lines go through water, or lie on it; null where there is none. */
	through: boolean | null;
	/** A line begun near another goes on from it. */
	joins: boolean;
	/** The camera stands square to a paper, or to that flat. */
	square: boolean;
	/** The next tap puts a paper on what is tapped. */
	placing: boolean;
	looking: boolean;
	keys: boolean;
	canUndo: boolean;
	canRedo: boolean;
	penSeen: boolean;
	/** Whose hand it is, by what drew last; and what that draws with. */
	hand: HandKind;
	pen: PenChoice;
	fingersDraw: boolean;
	said: string | null;
	/** Why nothing is kept. */
	problem: string | null;
	bare: boolean;
	open: SketchOpen;
	/** It came to where it is by going to a sketch, and nothing was drawn since: it can go back. */
	goesBack: boolean;
	/** The last line, made clean: for a moment it can be another. */
	tidy: { name: string; also: string[] } | null;
	/** How a line is made clean has not been found yet, and a few have been drawn. */
	teach: boolean;
}

/** The colours to start with. */
export const COLOURS = [
	"#23282f",
	"#5b6470",
	"#a4adb8",
	"#fbfaf6",
	"#b8493d",
	"#d9803f",
	"#ffcf6e",
	"#5d8f4e",
	"#2f7d86",
	"#3f6fb0",
	"#6b59a8",
	"#c77f9b",
] as const;

/** How long a line made clean can be changed for another shape, what an undo did is lit, and that is said, in milliseconds. */
const TIDY_LASTS = 6000;
const FLASH = 900;
const STEP_SAID = 1600;
/** The colour or the size of a line is a step once it has not changed for so long, in milliseconds. */
const EDIT_SETTLES = 900;
/** What a hand did a moment ago is still on its way here: a tip that comes after it goes so far behind the clock, in milliseconds. */
const LATE = 12;
/** A line let go is there after so long, in milliseconds, whether the view draws or not. */
const LANDS = 400;
/** How often a pen kept still is looked at while nothing shows of it. */
const PEEK = 50;
/** How much nearer a new paper is than what is seen, and how much before the paper one looks square at is seen, studs. */
const BEFORE = 0.95;
const CUT_BEFORE = 0.3;
/** With Overlay the view is so many studs high where a tool lies: a mark of it is one. And a view with less than this of the way up at a stud's distance has no perspective. */
const OVERLAID = 25;
/** Or so many wide, in a view that is taller than it is wide: a tool there came up with its corner behind the tools' column. */
export const overlaidHigh = ({ width, height }: { width: number; height: number }): number =>
	OVERLAID * Math.max(1, width > 0 ? height / width : 1);
const FLAT = 0.05;
/** So many moves of the drafting tools are gone back over. */
const DRAFT_STEPS = 60;
/** A step of the wheel takes them so many times as far off. */
const FAR_STEP = 1.08;
/** What a tool is laid against is asked of so many pixels beside each other: the hill and not a stone on it. */
const FACED = 26;
const NO_MARKS: readonly V3[] = [];
/** Places of a line along a tool, where it lies on what is behind that. */
const LANDED = 96;
const lineMarked = new WeakMap<SketchLine, { paper: Paper | null; at: readonly V3[] }>();
/** The places of a line that another is drawn to, found once for each where it lies. */
function marksOfLine(line: SketchLine, paper: Paper | null): readonly V3[] {
	const was = lineMarked.get(line);
	if (was?.paper === paper) return was.at;
	const at = lineMarks(placesOf(line, paper));
	lineMarked.set(line, { paper, at });
	return at;
}
/** What is heard of a hand, as an object of its own: an event's are not. */
const heard = (e: HandEvent): HandEvent => {
	const { type, pointerId, pointerType, clientX, clientY, button, buttons } = e;
	const { ctrlKey, metaKey, shiftKey, altKey, pressure, tiltX, tiltY, timeStamp } = e;
	return {
		...{ type, pointerId, pointerType, clientX, clientY, button, buttons },
		...{ ctrlKey, metaKey, shiftKey, altKey, pressure, tiltX, tiltY, timeStamp },
		altitudeAngle: e.altitudeAngle,
	};
};

const seenBy = (eye: V3, back: V3): string => [...eye, ...back].join();
/** How many pixels round a pen, and round a finger, a line in the air touches a thing. */
const REACH = { pen: 17, finger: 24 };
/** The middle of the view, whose nearest is what one looks at where that is nearer than the camera's own middle. */
const LOOKED_AT = 0.4;
/** The most places kept to go back to. */
const VISITS = 20;
interface Visit {
	from: DrawnFrom;
	on: DrawnOn;
	/** What was drawn on, by their ids. */
	page: number;
	layer: number;
	/** It was not in Sketch that one was: who took one here takes one back. */
	leave: ((to: DrawnFrom) => void) | null;
}
const DEG = 180 / Math.PI;
const fromPose = ({ target, yaw, pitch, dist }: SketchPose): Omit<DrawnFrom, "fov"> => {
	const c = Math.cos(pitch);
	const back: V3 = [c * Math.sin(yaw), Math.sin(pitch), c * Math.cos(yaw)];
	return { eye: add(target, back, dist), yaw: yaw * DEG, pitch: pitch * DEG, dist };
};
/** Nothing seen at all: for a line in the air where what is seen cannot be read back. */
const NOTHING = new DeepShot(
	{ width: 1, height: 1, depth: new Float32Array(1), studs: () => Number.POSITIVE_INFINITY },
	[0, 0, 0],
	() => [0, 0, -1],
	{ width: 1, height: 1 },
);
const NONE: readonly SketchLine[] = [];
/** The most lines an undo lights. */
const LIT = 60;
/** How much of the view a paper looked square at fills, across and up. */
const ROOM: readonly [number, number] = [0.72, 0.8];

/** Where the joints of a line are in the world. */
function placesOf(line: SketchLine, paper: Paper | null): V3[] {
	const joints = lineJoints(line);
	const out: V3[] = [];
	for (let i = 0; i < joints.length; i += JOINT)
		out.push(
			paper ? onPaper(paper, joints[i], joints[i + 1]) : [joints[i], joints[i + 1], joints[i + 2]],
		);
	return out;
}

export class SketchSession {
	readonly hands: Hands;
	private state: SketchState;
	private readonly listeners = new Set<() => void>();
	private readonly marks = new SketchMarks();
	private readonly live = new LineRows();
	private stroke: {
		/** It runs along a drafting tool: how that line is made, and how hard the pen has pressed. */
		along: { firm: number[]; make(): SketchStroke } | null;
		line: LineInHand;
		/** The same, where its tip comes after the hand. */
		steady: SteadiedStroke | null;
		page: PencilPage;
		id: number;
		/** The layer it goes on, and how much of that shows. */
		layer: number;
		strong: number;
	} | null = null;
	private pencils: Pencils;
	/** The colour is a person's, or has a line drawn in it. */
	private chosen: boolean;
	private tool: SketchTool = "pencil";
	private kind: LineKind = "pencil";
	private rubber = keptRubber();
	private fade: number;
	private on: DrawnOn;
	/** Whose hand it is: by what drew last, or a pen's where one was seen. */
	private hand: HandKind = penSeen.yes ? penKind() : "hand";
	private pen: PenChoice = penOf(this.hand);
	private get fingersDraw(): boolean {
		return keptPen().fingers;
	}
	private get heldOnce(): boolean {
		return keptPen().held;
	}
	private over = false;
	private untold = false;

	constructor(
		readonly book: SketchBook,
		private readonly host: SketchHost,
	) {
		const { pencils, on, fade, chosen } = keptTools();
		this.chosen = chosen;
		this.pencils = pencils;
		this.firstSeen();
		this.fade = fade;
		// The first time, what is written anywhere and faces whoever reads it.
		this.on = DRAWN_ON.find((one) => one === on) ?? "note";
		this.hands = new Hands({
			capture: (id) => host.capture(id),
			turn: (dx, dy) => {
				this.square = null;
				host.turn(dx, dy);
			},
			pan: (dx, dy) => host.pan(dx, dy),
			zoom: (...by) => host.zoom(...by),
			pose: () => host.pose(),
			letGo: () => host.letGo(),
			give: (id, type, at) => host.give(id, type, at),
			onStick: (id) => host.onStick(id),
			tool: () => (this.tool === "edit" ? "edit" : "draw"),
			// The next tap is a place: until then every drag is the camera's.
			looping: () => this.placing,
			fingersDraw: () => this.fingersDraw,
			grips: (x, y) => draws(this.tool) && this.draft.takes(x, y),
			take: (e) => this.editFrom(e),
			drag: (e, first) => this.editOn(e, first),
			slop: (e) => this.editing.slop(e.clientX, e.clientY, pointedBy(e)),
			begin: (e) => this.begin(e),
			draw: (samples) => this.draw(samples),
			menu: (x, y, touch) => host.menu?.(x, y, touch) ?? false,
			// On what is sketched its own menu, and anywhere else every tool there is.
			button: (x, y, touch) => void (host.menu?.(x, y, touch) || ringAtHand(x, y)),
			release: (e, moved) => {
				if (this.editing.isHeld) this.editDone(e, moved);
				else if (this.draft.isHeld) {
					this.draftLetGo();
					// It was touched with Edit in hand: one drafts again, once this press is over.
					if (!draws(this.tool)) queueMicrotask(() => this.take(this.kind));
				} else if (this.rub) this.rubDone(this.rub, moved);
				else this.release(e);
			},
			beside: (on) => this.evened(on),
			drop: () => this.drop(),
			tap: (x, y, more) => this.tap(x, y, more),
			hover: (at) => (this.tool === "edit" ? this.editOver(at) : this.hover(at)),
			fingers: (count) => {
				if (count === 2) this.step("undo");
				if (count === 3) this.step("redo");
			},
			penSeen: () => {
				penSeen.yes = true;
				this.handIs(penKind());
				this.tell();
			},
		});
		this.hands.pen = penSeen.yes;
		const page = book.sketch.pages.find(({ id }) => id === book.page);
		if (!page?.paper) book.page = this.papers.at(-1)?.id ?? 0;
		this.state = this.stateNow();
		this.unhear = book.subscribe(() => this.changed());
		// Changed in Settings, it is another here at once: for the next line.
		this.unhearPen = onPen(() => {
			this.pen = penOf(this.hand);
			this.tell();
		});
		const { draft } = this;
		this.unoffer = offerDrafting({
			get out() {
				return draft.kind ? draft.out : [];
			},
			get ways() {
				return draft.ways;
			},
			set: (ways) => (ways.lies ? this.draftLies(ways.lies) : this.draftSet(ways)),
			push: (steps) => this.draftPush(steps),
			look: () => this.draftLook(),
			here: () => this.draftHere(),
			away: () => this.draftAway(),
		});
		this.show();
	}
	private readonly unoffer: () => void;
	private readonly unhear: () => void;
	private readonly unhearPen: () => void;
	private handIs(hand: HandKind): void {
		if (hand === this.hand) return;
		this.hand = hand;
		this.pen = penOf(hand);
		this.untold = true;
	}

	subscribe = (heard: () => void): (() => void) => {
		this.listeners.add(heard);
		return () => this.listeners.delete(heard);
	};
	getState = (): SketchState => this.state;

	private stateNow(): SketchState {
		const { book, hands, pen } = this;
		const { kind, out, ways, mark } = this.draft;
		return {
			draft: kind && {
				kind,
				out,
				ways,
				size: mark,
				turned: this.draft.turned,
				swing: this.draft.swing,
				arm: this.draft.arm,
				second: this.draft.isSecond(kind),
				full: this.draft.isSecond("protractor"),
			},
			on: this.on,
			tool: this.tool,
			edit:
				this.tool === "edit"
					? {
							mode: this.editing.mode,
							line: this.editing.line !== null,
							point: this.editing.hasPoint,
							many: this.editing.lines.length,
							several: this.several,
						}
					: null,
			pencil: this.pencil,
			rubber: this.rubber,
			fade: this.fade,
			layer: this.drawnLayer()?.id ?? 0,
			pages: book.sketch.pages,
			page: book.page,
			hidden: book.hidden,
			square: this.square !== null,
			placing: this.placing,
			flat: this.flatNow(),
			through: this.host.water?.() ? throughWater() : null,
			joins: this.planes.joins,
			looking: hands.look,
			keys: this.keys,
			canUndo: book.canUndo || this.draftPast.length > 0 || !!this.host.place?.next("undo"),
			canRedo:
				book.canRedo ||
				undoneSince(this.draftBack, book.worked).length > 0 ||
				!!this.host.place?.next("redo"),
			penSeen: hands.pen,
			hand: this.hand,
			pen,
			fingersDraw: this.fingersDraw,
			said: this.said,
			problem: book.problem,
			bare: this.bare,
			open: this.open,
			goesBack: this.visits.length > 0,
			tidy: this.tidied && namesOf(this.tidied.clean, this.tidied.shape),
			teach: pen.hold && !this.heldOnce && lineCount(book.sketch) > 2,
		};
	}

	private tell(): void {
		if (this.over) return;
		this.state = this.stateNow();
		for (const heard of this.listeners) heard();
	}

	private said: string | null = null;
	private saidTimer: ReturnType<typeof setTimeout> | undefined;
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

	private get pencil(): Pencil {
		const line = this.tool === "edit" ? this.editing.line : null;
		if (!line) return this.pencils[this.kind];
		const { kind, colour, strong } = line;
		return { kind, colour, strong, size: Math.round((line.wide / this.editing.pixel) * 10) / 10 };
	}
	/** The layer the next line goes on; null before there is a page for it. */
	private drawnLayer(): SketchLayer | null {
		const { book, on } = this;
		const page = book.sketch.pages.find((one) =>
			on === "paper" ? one.id === book.page : !one.paper,
		);
		return page ? book.layerOf(page) : null;
	}

	private get papers(): SketchPage[] {
		return this.book.sketch.pages.filter(({ paper }) => paper);
	}

	// -- what the view shows ---------------------------------------------------------------------

	/** The pages as they are now, to the view: a whole frame draws them. */
	private show(): void {
		const pages = this.book.pages(isAir(this.on) ? "air" : this.on === "paper" ? "paper" : null);
		const { stroke, live } = this;
		const { hidden } = this.book;
		this.host.show({
			pages,
			live: stroke && { page: stroke.page, rows: live, strong: stroke.strong },
			keeps: true,
			fade: hidden ? 0 : this.fade,
		});
	}
	/** The sketch as it was last shown. */
	private shown: Sketch | null = null;
	/** What is shown is another. */
	private changed(): void {
		if (this.over) return;
		this.book.busy = this.isBusy;
		const { shown } = this;
		this.shown = this.book.sketch;
		// Another hand has changed the line that is picked, or taken it away.
		if (shown && shown !== this.shown && this.editing.line && !this.editing.isHeld) {
			this.editing.follow(shown);
			this.host.handles?.();
		}
		// A drafting tool that came, went or was moved has its handles where it is.
		if (this.draft.isOut || this.isDrafted) this.draftHandles();
		this.isDrafted = this.draft.isOut;
		this.show();
		this.tell();
	}
	private isDrafted = false;

	/** A line is in hand. */
	get isDrawing(): boolean {
		return this.stroke !== null || this.editing.isHeld;
	}
	/** A hand is at work on what is kept. */
	private get isBusy(): boolean {
		return this.stroke !== null || this.rub !== null || this.editing.isHeld || this.draft.isHeld;
	}
	/** Shown again to a view made anew. */
	again(): void {
		this.show();
	}

	/** The view is about to draw: what the hand did since the last frame, in the line's rows. */
	frame(): void {
		if (this.over) return;
		const { stroke, live, host } = this;
		this.book.busy = this.isBusy;
		let ring: Parameters<SketchMarks["draw"]>[2]["still"] = null;
		if (stroke) {
			const { line, steady } = stroke;
			const now = performance.now();
			steady?.go(steady.isLetGo ? now : now - LATE);
			ring = this.restSoon(line);
			if (!line.feed(live)) this.nothingThere();
			// Its tip is somewhere else in the next frame, though the hand rests and nothing else is drawn.
			if (steady?.isGoing) host.redrawLine();
			// Not within the frame: it is put down, and React draws its own.
			else if (steady?.isLetGo) queueMicrotask(() => this.land(stroke));
		}
		this.lookAhead();
		const shown = host.marked();
		const { flashed } = this;
		const left = flashed ? 1 - (performance.now() - flashed.since) / FLASH : 0;
		if (left <= 0) this.flashed = null;
		// Until it has faded, a frame more each time.
		else host.redrawLine();
		const { hovered } = this;
		// With Edit or the rubber in hand they lie there still, and are in nobody's hand.
		const drafted = shown ? this.draft.seen(performance.now(), !draws(this.tool)) : null;
		// Its number goes by itself.
		if (drafted?.goes) host.redrawLine();
		const guide =
			shown && !drafted && !this.placing && !this.hands.look && draws(this.tool)
				? this.guide()
				: null;
		this.marks.draw(host.canvas(), host.shot(), {
			drafts: drafted ? [...drafted.beside, drafted.what] : [],
			guide,
			hover:
				shown && hovered && !stroke && !this.placing && !this.hands.look && draws(this.tool)
					? this.nextNow(hovered)
					: null,
			rub: shown && this.tool === "rub" ? this.rubAt : null,
			lit: this.rub ? this.litNow(this.rub) : [],
			edit: shown && this.tool === "edit" ? this.editing.look() : null,
			still: ring,
			trail: shown ? this.trailNow() : null,
			flash: shown && flashed && left > 0 ? { ...flashed, left } : null,
		});
		if (!this.untold) return;
		this.untold = false;
		// Not within the frame: React draws its own.
		queueMicrotask(() => this.tell());
	}

	// -- a line ------------------------------------------------------------------------------------

	private begin(e: HandEvent): boolean {
		const { book, host } = this;
		this.land();
		if (host.shuts?.()) return true;
		this.handIs(handOf(e.pointerType));
		host.arrive?.();
		host.begins?.();
		if (this.open && (!this.roomy || this.open === "colour")) this.setOpen(null);
		this.tidied = null;
		if (book.hidden) book.hide(false);
		if (this.tool === "rub") return this.rubFrom(e);
		const lay = this.draft.step();
		const draft = this.draft.press(
			...([e.clientX, e.clientY, e.pointerType === "touch", this.isOther(e)] as const),
		);
		// Only what is held has a step to go back to: a line left its own here, and the next turn by numbers began from before that line.
		this.draftWas = this.draft.isHeld ? lay : null;
		this.armWas = draft === "run" ? lay.poses.compass : null;
		if (draft) this.draftHandles();
		if (draft === "held") {
			// Which of them it is, the bar says.
			this.untold = true;
			return true;
		}
		const ruled = draft === "run" ? this.drawnFrom : null;
		// One that begins on a mark is there exactly, and on the sheet that is on.
		const begins = draft === "mark" ? this.draft.begins : null;
		// With a tool out every line is where the tools are: on their sheet, or on what lies behind it.
		const lands = this.draftLands;
		const lain = this.on === "paper" || lands || !this.draft.isOut ? null : this.drawnFrom;
		const flat = lain && (begins ? { ...lain, o: begins } : lain);
		if (lineCount(book.sketch) >= SKETCH_MOST.lines) {
			this.say(`${SKETCH_MOST.lines.toLocaleString("en-GB")} lines is the most.`);
			return true;
		}
		const { eye, back } = host.look();
		const paper = this.on === "paper";
		const sheet = paper ? this.sheetFor(e, eye) : null;
		// Along a tool that lies beside every paper, a line is in the place itself.
		const page = paper && (sheet || !ruled) ? sheet : this.loosePage();
		const inAir = !lands && (isAir(this.on) || (flat !== null && !page?.paper));
		if (!page) return false;
		const shot = host.shot();
		if (!shot) return false;
		let layer = book.layerOf(page);
		if (layer.locked) {
			this.say(`${layer.name} is locked.`, 2500);
			return true;
		}
		if (layer.hidden) {
			book.sketch = withLayer(book.sketch, layer.id, { hidden: false });
			book.amend();
			layer = { ...layer, hidden: false };
		}
		if (!page.paper) this.readDeep();
		book.page = page.id;
		if (inAir && this.lookAir()) this.takeAgain();
		if (!this.chosen) {
			this.firstSeen({ x: e.clientX, y: e.clientY });
			this.chosen = true;
			this.keepPencil();
		}
		const asked: ConstructorParameters<typeof SketchStroke> = [
			{
				eye,
				back,
				ray: (x, y) => host.ray(x, y),
				pixel: (2 * shot.tan) / shot.height,
				deep: () => this.deep,
				before: (x, y) => this.beforeAt(x, y),
				page: (p) => this.pageOf(p),
				corner: (x, y) => this.onCanvas(x, y),
				from: host.from?.(),
			},
			page.paper,
			this.pencil,
			this.pen,
			e.pointerType === "pen",
			inAir
				? {
						planes: this.planes,
						reach:
							this.on === "note"
								? this.noteReach(e.pointerType === "touch")
								: e.pointerType === "touch"
									? REACH.finger
									: REACH.pen,
						at: e.timeStamp,
						note: this.on === "note",
					}
				: null,
		];
		// Along a tool the line is that tool's: made anew from where it began to where the hand is.
		const along = ruled && {
			firm: [] as number[],
			make: () => {
				const [view, on, pencil, pen, isPen, air] = asked;
				const own = new SketchStroke(view, on, pencil, { ...pen, hold: false }, isPen, air);
				own.crisp = true;
				if (own.air) {
					own.air.chosen = this.planes.draftFlat(add(ruled.o, ruled.n, 0), ruled.n);
					// It lies there, whatever it begins and ends on.
					own.air.start = own.air.from = null;
				}
				return own;
			},
		};
		// With no stabiliser its places are the hand's own, as they come.
		const steady = !along && this.pen.steady > 0 ? new SteadiedStroke(...asked) : null;
		const line = along ? along.make() : (steady ?? new SketchStroke(...asked));
		if (!ruled && flat && line.air) {
			line.air.chosen = this.planes.draftFlat(add(flat.o, flat.n, 0), flat.n);
			line.air.start = line.air.from = null;
		}
		this.live.only([], this.pencil);
		const own = {
			paper: page.paper && { ...page.paper, picked: true },
			air: inAir,
			layers: [],
		};
		this.stroke = {
			along,
			line,
			steady,
			page: own,
			id: page.id,
			layer: layer.id,
			strong: layer.strong,
		};
		this.wide = e.pointerType === "touch";
		this.show();
		this.untold = true;
		if (begins) {
			const [clientX, clientY] = this.pageOf(begins);
			this.draw([{ ...heard(e), clientX, clientY }]);
		} else this.draw([e]);
		return true;
	}
	/** Shift, or a finger laid beside the pen: a tool goes by steps where it goes freely, and freely where it goes by steps. */
	private isOther(e: HandEvent): boolean {
		return e.shiftKey || this.beside;
	}

	/** Where a place is on the page. */
	private pageOf(p: V3): [number, number] {
		const shot = this.host.shot();
		const box = this.host.canvas()?.getBoundingClientRect();
		if (!shot || !box) return [0, 0];
		const { eye, forward, right, up, tan, width, height } = shot;
		const d = sub(p, eye);
		const k = height / 2 / tan / Math.max(1e-6, dot(d, forward));
		return [box.left + width / 2 + dot(d, right) * k, box.top + height / 2 - dot(d, up) * k];
	}

	/** The paper under the hand; one that faces it where there is none yet; null where it is beside them all. */
	private sheetFor(e: HandEvent, eye: V3): SketchPage | null {
		const { book } = this;
		const under = paperUnder(book.sketch, book.page, eye, this.host.ray(e.clientX, e.clientY));
		if (under || this.papers.some(({ hidden }) => !hidden)) return under;
		return this.addPaper("facing");
	}

	/** The lines that lie in the place itself. */
	private loosePage(): SketchPage {
		const { book } = this;
		const there = book.sketch.pages.find(({ paper }) => !paper);
		if (there?.hidden) {
			book.sketch = changedPage(book.sketch, there.id, (page) => ({ ...page, hidden: false }));
			book.amend();
		}
		if (there) return { ...there, hidden: false };
		const page: SketchPage = {
			id: pageId(),
			name: "In the place",
			hidden: false,
			paper: null,
			layers: [newLayer()],
		};
		// Not a step: an undo of the first line leaves it, empty.
		book.sketch = { pages: [page, ...book.sketch.pages] };
		book.amend();
		return page;
	}

	private draw(samples: readonly HandEvent[]): void {
		if (this.rub) return this.rubOn(samples);
		const last = samples[samples.length - 1];
		if (this.draft.isHeld) {
			this.draft.drag(last.clientX, last.clientY, this.isOther(last));
			return this.draftHandles();
		}
		const { stroke } = this;
		if (!stroke) return;
		if (stroke.along) {
			stroke.along.firm.push(...samples.map(({ pressure }) => pressure));
			this.alongTool(stroke, last);
			return this.host.redrawLine();
		}
		for (const e of samples) {
			const was = stroke.line.isClean;
			stroke.line.even = e.shiftKey || this.beside;
			stroke.line.hear(e);
			this.spot = { x: e.clientX, y: e.clientY };
			if (was && !stroke.line.isClean) this.said = null;
		}
		this.host.redrawLine();
	}

	/** The line along the tool, with the hand at `e`: a hand's own that went there and nowhere else, as hard as it has pressed. */
	private alongTool(
		stroke: NonNullable<SketchSession["stroke"]>,
		e: HandEvent,
		done = false,
	): void {
		const { along } = stroke;
		const places =
			along &&
			this.draft.along(
				...([e.clientX, e.clientY, this.isOther(e)] as const),
				// On the ground it goes up and down with that.
				this.draftLands ? LANDED : undefined,
			);
		if (!along || !places) return;
		const { firm } = along;
		const pressure = firm.reduce((sum, one) => sum + one, 0) / Math.max(1, firm.length) || 0.5;
		const line = along.make();
		places.forEach((p, i) => {
			const [clientX, clientY] = this.pageOf(p);
			const lifted = done && i === places.length - 1;
			line.hear(
				{
					...{ type: lifted ? "pointerup" : "pointermove", pointerId: e.pointerId },
					...{ pointerType: e.pointerType, clientX, clientY, button: 0 },
					...{ buttons: lifted ? 0 : 1, pressure, tiltX: e.tiltX, tiltY: e.tiltY },
					...{ shiftKey: false, ctrlKey: false, metaKey: false, altKey: false },
					timeStamp: e.timeStamp + i * 12,
				} as HandEvent,
				lifted,
			);
		});
		stroke.line = line;
	}

	// -- drafting tools: see draft.ts --------------------------------------------------------------

	readonly draft = new Draft({
		eye: () => this.host.look().eye,
		ray: (x, y) => this.host.ray(x, y) as V3,
		page: (p) => this.pageOf(p),
		room: () => {
			const box = this.host.canvas()?.getBoundingClientRect();
			const shot = this.host.shot();
			if (!box || !shot) return null;
			const [w, h] = [shot.width, shot.height];
			// Clear of the columns at the sides, the bar at the top and their own at the foot, where there is that much.
			const [x, y] = [Math.min(120, w * 0.12), Math.min(110, h * 0.12)];
			return [box.left + x, box.top + y * 0.6, box.left + w - x, box.top + h - y];
		},
		marks: () => (this.planes.joins && !this.book.hidden ? this.marksThere() : NO_MARKS),
		view: () => this.gripView(),
		corner: (x, y) => this.onCanvas(x, y),
		met: (x, y) => this.host.met?.(x, y) ?? null,
		snaps: () => this.gripSnaps(),
	});
	/** The ends and corners of all that is shown, found once for each sketch there is. */
	private marksThere(): readonly V3[] {
		const { sketch } = this.book;
		if (this.marksOf?.of === sketch) return this.marksOf.at;
		const at: V3[] = [];
		for (const page of sketch.pages) {
			if (page.hidden) continue;
			for (const { hidden, lines } of page.layers)
				if (!hidden) for (const line of lines) at.push(...marksOfLine(line, page.paper));
		}
		this.marksOf = { of: sketch, at };
		return at;
	}
	private marksOf: { of: Sketch; at: readonly V3[] } | null = null;
	/** How the tools lay before the hand took one; and before each time it did, with what was undone of that. */
	private draftWas: DraftStep | null = null;
	private draftPast: DraftStep[] = [];
	private draftBack: DraftStep[] = [];
	/** What a line did to the compass's arm, which goes round with it: undone with that line, and made again with it. */
	private readonly armOf = new WeakMap<object, { was: Pose; now: Pose }>();
	private armSteps: { undo: number; redo: number; was: Pose; now: Pose }[] = [];
	private armWas: Pose | null = null;
	private stepArm(which: "undo" | "redo", at: number): void {
		const arm = this.armSteps.find((one) => one[which] === at);
		if (!arm) return;
		arm[which === "undo" ? "redo" : "undo"] = this.book.steppedAt(
			which === "undo" ? "redo" : "undo",
		);
		arm[which] = -2;
		if (!this.draft.ways.undoes) return;
		this.draft.compass = which === "undo" ? arm.was : arm.now;
		this.host.handles?.();
	}
	private draftStepped(was: DraftStep | null): void {
		if (!was || !this.draft.ways.undoes || !this.draft.isMoved(was)) return;
		this.draftPast = [...this.draftPast.slice(1 - DRAFT_STEPS), stepped(was)];
		this.draftBack = [];
		// New work, as a line is: there is nothing to redo from before it, in any history.
		this.book.work(steppedAt(this.draftPast.at(-1)));
	}
	/** Undo or Redo for the tools, where one of theirs was done last. `after`: when the last of all else was. */
	private stepDraft(which: "undo" | "redo", after: number): boolean {
		this.draftBack = undoneSince(this.draftBack, this.book.worked);
		const [from, to] =
			which === "undo" ? [this.draftPast, this.draftBack] : [this.draftBack, this.draftPast];
		const step = from.at(-1);
		if (!step || steppedAt(step) < after) return false;
		from.pop();
		to.push(stepped(this.draft.step()));
		this.draft.goTo(step);
		this.changed();
		this.say(which === "undo" ? "Tool put back" : "Tool moved again", STEP_SAID);
		return true;
	}
	/** A tool laid where one looks: on the paper drawn on, on what is seen there, or facing one. The one that lies there again takes it away, but the right angle, which has two. */
	draftWith(kind: DraftKind): void {
		this.land();
		const { draft } = this;
		if (!draws(this.tool)) this.take(this.kind);
		if (this.open) this.setOpen(null);
		// One that is out is put away; the right angle is the other one first.
		if (draft.out.includes(kind) && draft.isSecond(kind)) {
			if (draft.out.length < 2) return this.draftAway();
			draft.away(kind);
			return this.changed();
		}
		if (draft.out.includes(kind)) {
			draft.flip(kind);
			return this.changed();
		}
		// As one looks now, and not as another lies that has been turned since; but where that is asked for.
		if (draft.isOut && draft.ways.beside) draft.layBeside(kind);
		else {
			const flat = this.draftFlat();
			const shot = this.host.shot();
			if (!flat || !shot) return;
			const deep = Math.max(0.1, dot(sub(flat.o, shot.eye), shot.forward));
			draft.lay(kind, flat, flat.up, (2 * shot.tan * deep * OVERLAID) / overlaidHigh(shot));
		}
		this.guided = null;
		this.changed();
	}
	/** The one in hand comes to what one looks at now; those beside it stay. */
	draftHere(): void {
		const flat = this.draft.isOut && this.draftFlat();
		const shot = this.host.shot();
		if (!flat || !shot) return;
		const was = this.draft.step();
		const deep = Math.max(0.1, dot(sub(flat.o, shot.eye), shot.forward));
		this.draft.bring(flat, flat.up, (2 * shot.tan * deep * OVERLAID) / overlaidHigh(shot));
		this.draftStepped(was);
		this.changed();
	}
	/** The handles the one in hand has; the same again, and it has none. */
	draftBy(mode: DraftMode): void {
		const { handles } = this.draft.ways;
		this.draftSet({ handles: handles === mode ? "none" : mode });
	}
	private draftHandles(): void {
		this.host.handles?.();
		this.host.redraw();
	}
	/** All that are out put away; or, with none, those that were out last. */
	draftAll(): void {
		if (this.draft.isOut) return this.draftAway();
		for (const kind of this.draftLast) this.draftWith(kind);
	}
	private draftLast: readonly DraftKind[] = ["arm"];
	/** Nearer, or further off: `steps` as those of a wheel. */
	draftPush(steps: number): void {
		const was = this.draft.step();
		this.draft.push(FAR_STEP ** steps);
		this.draft.letGo();
		this.draftStepped(was);
		this.draftHandles();
	}
	draftAway(): void {
		if (this.draft.out.length > 0) this.draftLast = [...this.draft.out];
		this.draft.away();
		// What is not there is not put back.
		this.draftPast = [];
		this.draftBack = [];
		this.armSteps = [];
		// What is drawn next is the hand's own again.
		this.planes.free();
		this.changed();
	}
	/** All steps off, or all on. */
	draftSnap(): void {
		const on = !this.draft.snap;
		this.draftSet({ move: on, turn: on ? 15 : 0, curve: on ? 15 : 0, line: on });
		this.say(on ? "Drafting tools snap" : "Drafting tools go freely", STEP_SAID);
	}
	draftSet(ways: Partial<DraftWays>): void {
		this.draft.set(ways);
		this.changed();
	}
	/**
	 * The tool in hand turned to so many degrees about one of X, Y and Z; and
	 * the arm's rulers at an angle. One step until the hand is off it, and each
	 * time from how it lay as that began: the other two stay what they were.
	 */
	draftTurn(axis: 0 | 1 | 2, degrees: number): void {
		const { draft } = this;
		if (!this.draftWas) {
			this.draftWas = draft.step();
			this.draftTurnedAt = draft.turned;
		}
		const at = this.draftTurnedAt;
		if (!at) return;
		draft.goTo(this.draftWas);
		draft.turnTo([0, 1, 2].map((i) => (i === axis ? degrees : at[i])) as [number, number, number]);
		this.draftHandles();
		this.tell();
	}
	private draftTurnedAt: readonly [number, number, number] | null = null;
	draftSwing(degrees: number): void {
		this.draftWas ??= this.draft.step();
		this.draft.swingTo(degrees);
		this.draftHandles();
		this.tell();
	}
	/** The compass's arm set by number: no line is drawn. */
	draftArm(to: { at?: number; open?: number }): void {
		this.draftWas ??= this.draft.step();
		if (to.at !== undefined) this.draft.armAt(to.at);
		if (to.open !== undefined) this.draft.openTo(to.open);
		this.draftHandles();
		this.tell();
	}
	draftTurned(): void {
		this.draftLetGo();
		this.changed();
	}
	/** The one in hand is its other form: all of 360 degrees, or half; 30 and 60 degrees, or 45. */
	draftFlip(): void {
		const { kind } = this.draft;
		if (kind !== "square" && kind !== "protractor") return;
		this.draft.flip(kind);
		this.changed();
	}
	/** A mark of so many studs. */
	draftMark(studs: number): void {
		const was = this.draft.step();
		this.draft.markAs(studs);
		this.draftStepped(was);
		this.changed();
	}
	private draftLetGo(): void {
		this.draft.letGo();
		this.draftStepped(this.draftWas);
		this.draftWas = null;
		this.draftHandles();
		// Its numbers are others now.
		this.untold = true;
		this.host.redrawLine();
	}
	/**
	 * The camera square to the one in hand and before it, as if it were just
	 * laid there. It was the view one had as it was put there, and with each
	 * move of a tool that was another (May, 31 Dec 2026).
	 */
	draftLook(): void {
		const { host, draft } = this;
		const [shot, sheet] = [host.shot(), draft.sheetRound(OVERLAID)];
		if (!sheet || !shot) return;
		this.square = null;
		host.fly(squareTo(sheet, shot, [1, 1]));
		this.tell();
	}
	/** Lines along a tool, and all others while one is out, lie on what is there behind it. */
	private get draftLands(): boolean {
		if (!this.draft.isOut || this.on === "paper") return false;
		const { from, lies } = this.draft.ways;
		if (from !== "tool") return from === "surface";
		return this.on === "surface" || lies === "surface";
	}
	/** The flat that a line lies on with a tool out: the tool's own, or the one right before the camera. */
	private get drawnFrom(): { o: V3; n: V3 } | null {
		const { draft, host } = this;
		const { plane } = draft;
		if (!plane || draft.ways.from !== "overlay") return plane;
		const { eye, back, target } = host.look();
		const shot = host.shot();
		const tan = shot?.tan ?? 0;
		if (!shot || tan <= 0) return plane;
		const n = unit(back);
		// With no perspective all is as large wherever it is: where one looks.
		return {
			o: tan < FLAT ? (target ?? plane.o) : add(eye, n, -overlaidHigh(shot) / (2 * tan)),
			n,
		};
	}
	/** How the tools lie: those that are out are turned that way at once, and stay where they are. */
	draftLies(lies: Lies): void {
		const was = this.draft.step();
		this.draft.set({ lies });
		const { place } = this.draft;
		// Where those three are is what they are: before the camera, or where what is seen is.
		const goes = lies === "overlay" || lies === "facing" || lies === "surface";
		if (place && goes && this.on !== "paper") return this.draftHere();
		if (place && this.on !== "paper") {
			const { n, up } = this.draftFaces(...this.pageOf(place));
			this.draft.reface(n, up);
			this.draftStepped(was);
		}
		this.changed();
	}
	/** The way out of a sheet laid at a point of the page now, and up on it. */
	private draftFaces(x: number, y: number): { n: V3; up: V3 } {
		const { host } = this;
		const shot = host.shot();
		const back = unit(host.look().back);
		const up = (shot?.up ?? [0, 1, 0]) as V3;
		const met = [
			[0, 0],
			[FACED, 0],
			[0, FACED],
		].map(([u, v]) => host.met?.(x + u, y + v) ?? null);
		const [a, b, c] = met;
		const face = a && b && c ? outOfThree(a, b, c, back) : null;
		return facesOf(this.draft.ways.lies, back, up, face) as { n: V3; up: V3 };
	}
	/**
	 * Overlay: as near before the camera as a tool of plain studs is seen well,
	 * whatever is behind it. Where one looked at the land it lay as far off as
	 * that, and was as large (May, 31 Dec 2026). With no perspective what is seen
	 * is as large wherever it is: it lies where one looks.
	 */
	private overlaid(eye: V3, ray: V3, back: V3, target: V3): V3 | null {
		const shot = this.host.shot();
		const tan = shot?.tan ?? 0;
		if (!shot || this.draft.ways.lies !== "overlay" || tan <= 0) return null;
		if (tan < FLAT) return onPlane(eye, ray, target, back);
		return add(eye, back, -overlaidHigh(shot) / (2 * tan));
	}
	/** What a tool put down now lies on: before what is in the middle of the view, and turned as is asked. */
	private draftFlat(): { o: V3; n: V3; up: V3 } | null {
		const { host, book } = this;
		const box = host.canvas()?.getBoundingClientRect();
		const shot = host.shot();
		if (!box || !shot) return null;
		const [x, y] = [box.left + shot.width / 2, box.top + shot.height / 2];
		const { eye, back, target } = host.look();
		const ray = host.ray(x, y);
		if (this.on === "paper") {
			const paper = paperUnder(book.sketch, book.page, eye, ray)?.paper;
			const n = paper && unit(cross(paper.right, paper.up));
			const o = paper && n && onPlane(eye, ray, paper.at, n);
			if (o && n) return { o, n, up: shot.up as V3 };
		}
		const o =
			this.overlaid(eye, ray, back, target) ?? host.met?.(x, y) ?? onPlane(eye, ray, target, back);
		return o && { o, ...this.draftFaces(x, y) };
	}

	/** Every part of the hand's line that is done: a step, and its clean shape one more. */
	private release(e: HandEvent): void {
		const { stroke } = this;
		if (!stroke) return;
		if (stroke.along) {
			const { ran } = this.draft;
			if (ran) this.alongTool(stroke, e, true);
			const [was, now] = [this.armWas, this.draft.compass];
			if (ran) {
				if (was && now && was !== now) this.armOf.set(stroke, { was, now });
				this.armWas = null;
			}
			this.draft.letGo();
			return ran ? this.putDown(stroke) : this.drop();
		}
		if (!stroke.line.isClean) stroke.line.hear(e, true);
		if (this.stroke !== stroke) return;
		if (!stroke.steady?.isLanding) return this.putDown(stroke);
		// Its tip runs on to where the hand was, and then it is put down.
		this.landing = setTimeout(() => this.land(stroke), LANDS);
		this.host.redrawLine();
	}
	private landing: ReturnType<typeof setTimeout> | undefined;
	/** A line that the hand has let go of is there now, wherever its tip is: before anything else is done. */
	private land(which = this.stroke): void {
		const { stroke } = this;
		if (this.over || !stroke?.steady?.isLetGo || stroke !== which) return;
		this.putDown(stroke);
	}
	private putDown(stroke: NonNullable<SketchSession["stroke"]>): void {
		clearTimeout(this.landing);
		// What is seen is still being read back: it is put down once it is.
		if (!stroke.page.paper && !this.deep) {
			void this.reading?.then(() => this.put(stroke));
			this.stroke = null;
			return;
		}
		this.put(stroke);
		this.stroke = null;
		this.changed();
	}

	/** The hand and the tip that comes after it, while they are two that can be seen to be. */
	private trailNow(): SketchMarked["trail"] {
		const { stroke } = this;
		if (!stroke?.steady || this.pen.steady < STEADY_SEEN) return null;
		const trail = stroke.steady.trail();
		if (!trail) return null;
		const { hand, tip } = trail;
		const [[hx, hy], [x, y]] = [this.onCanvas(hand.x, hand.y), this.onCanvas(tip.x, tip.y)];
		return { hand: { ...hand, x: hx, y: hy }, tip: { ...tip, x, y } };
	}

	private put(stroke: NonNullable<SketchSession["stroke"]>): void {
		if (this.over) return;
		const { line, id, layer } = stroke;
		const { book } = this;
		const lines = line.lines();
		if (lines.length === 0) return this.nothingThere();
		book.commit();
		book.page = id;
		// What was in the air stands where this one does, and looks the same from where it was drawn.
		book.sketch = withLinesOf(
			this.eachLine(id, (one) => line.moved(one)),
			layer,
			(all) => [...all, ...lines],
		);
		[this.lastDrawn] = lines;
		book.commit();
		const arm = this.armOf.get(stroke);
		if (arm)
			this.armSteps = [
				...this.armSteps.slice(1 - DRAFT_STEPS),
				{ undo: book.steppedAt("undo"), redo: -2, ...arm },
			];
		this.visits = [];
		this.resumes = null;
		const clean = line.cleaned();
		if (clean) {
			this.said = null;
			this.tidied = { clean, shape: clean.shape, id, line: lines[0] };
			this.putTidied();
			book.commit();
			this.tidyLast();
		} else {
			const deaf = line.deaf && deafWords();
			if (deaf) this.say(deaf, 12_000);
		}
		this.changed();
	}

	/** The sketch with each line of the page `id` what `to` says of it. */
	private eachLine(id: number, to: (line: SketchLine) => SketchLine): Sketch {
		return changedPage(this.book.sketch, id, (page) => ({
			...page,
			layers: page.layers.map((layer) => {
				const lines = layer.lines.map(to);
				return lines.some((line, i) => line !== layer.lines[i]) ? { ...layer, lines } : layer;
			}),
		}));
	}

	/** The page may be going: a line in hand is all there as far as it is. */
	keepNow(): void {
		const { stroke } = this;
		if (stroke && (stroke.page.paper || this.deep)) {
			this.stroke = null;
			this.put(stroke);
			this.hands.cancel();
		}
		this.book.commit();
	}

	private drop(): void {
		if (this.draft.isHeld && this.draftWas) {
			this.draft.goTo(this.draftWas);
			this.draftWas = null;
			return this.changed();
		}
		// No line came of it: nor was the compass's arm moved.
		if (this.armWas) this.draft.compass = this.armWas;
		this.armWas = null;
		this.draft.letGo();
		if (this.editing.isHeld) {
			this.editing.drop();
			this.book.revert();
			return this.changed();
		}
		if (this.rub) {
			this.rub = null;
			this.book.revert();
			return this.changed();
		}
		if (!this.stroke) return;
		this.stroke = null;
		this.said = null;
		this.changed();
	}

	private nothingThere(): void {
		this.stroke = null;
		this.show();
		this.said = null;
		// Not within the frame that found it.
		queueMicrotask(() => this.say("There is nothing there to draw on.", 2500));
	}

	// -- what is seen, read back: see deepShot.ts -----------------------------------------------------

	private deep: DeepShot | null = null;
	private seenFrom = "";
	private reading: Promise<void> | null = null;

	private readDeep(): void {
		const { eye, back } = this.host.look();
		const from = seenBy(eye, back);
		if (this.seenFrom === from && (this.deep || this.reading)) return;
		this.seenFrom = from;
		this.deep = null;
		const reading = this.host.deep().then((deep) => {
			if (this.reading !== reading || this.over) return;
			this.reading = null;
			this.deep = deep;
			if (deep) this.host.redrawLine();
			else if (isAir(this.on)) {
				this.deep = NOTHING;
				this.seenFrom = "";
				this.host.redrawLine();
			} else {
				this.seenFrom = "";
				this.drop();
				this.say("This cannot be drawn on just now.", 2500);
			}
		});
		this.reading = reading;
	}

	private lastFrom = "";
	/** The next line puts a paper before what is seen, or goes by it in the air: it is read once the camera rests. */
	private lookAhead(): void {
		if (this.stroke || this.rub || (this.on === "surface" && this.tool !== "edit")) return;
		if (this.tool !== "edit" && this.on === "paper" && this.papers.some((one) => !one.hidden))
			return;
		const { eye, back } = this.host.look();
		const from = seenBy(eye, back);
		if (from === this.lastFrom) {
			this.readDeep();
			// Laid out now, not under the pen as it comes down.
			if (isAir(this.on) && this.lookAir()) this.airView?.view.built();
		}
		// Looked at again, though nothing else asks for a frame.
		else this.host.redrawLine();
		this.lastFrom = from;
	}

	/** While the camera stands square to a paper, how far into the view it is seen from: what stands before the paper is cut away. */
	cut(): number | null {
		const paper = this.square?.paper;
		if (!paper) return null;
		const { eye, back } = this.host.look();
		const n = outOf(paper);
		if (dot(back, n) < 0.9995) return null;
		return dot(sub(eye, paper.at), n) - CUT_BEFORE;
	}

	// -- in the air: see core/sketches/planes.ts ----------------------------------------------------------

	private readonly planes = new Planes();
	private airView: { from: string; view: PlaceView } | null = null;
	/** The page's lines as `planes` is given them: the same list for as long as they are the same. */
	private readonly loose = new WeakMap<
		SketchPage["layers"],
		{
			lines: readonly SketchLine[];
			/** The highest number that any of the page's lines share, shown or not. */
			most: number;
		}
	>();

	/** The planes asked from the camera as it is now, of the lines as they are now. False where there is no view. */
	private lookAir(): boolean {
		const { host, book } = this;
		const { eye, back, dist } = host.look();
		const shot = host.shot();
		const box = host.canvas()?.getBoundingClientRect();
		if (!shot || !box) return false;
		const from = [seenBy(eye, back), shot.width, shot.height, box.left, box.top].join();
		if (this.airView?.from !== from) {
			let near: { deep: DeepShot; dist: number } | null = null;
			let built: Built | null = null;
			const { forward: f, right: r, up: u, tan, width, height } = shot;
			const k = height / 2 / tan;
			const session = this;
			const view: PlaceView = {
				eye: [eye[0], eye[1], eye[2]],
				back: [back[0], back[1], back[2]],
				get dist() {
					const { deep } = session;
					if (!deep) return dist;
					if (near?.deep !== deep)
						near = { deep, dist: between(aheadOf(deep.nearest(LOOKED_AT)), dist * 0.1, dist) };
					return near.dist;
				},
				target: dist,
				pixel: 1 / k,
				left: box.left,
				top: box.top,
				width,
				height,
				ray: (x, y) => host.ray(x, y),
				page: (p) => {
					const d = sub(p, eye);
					const deep = dot(d, f);
					const by = k / (Math.abs(deep) < 1e-6 ? 1e-6 : deep);
					return [
						box.left + width / 2 + dot(d, r) * by,
						box.top + height / 2 - dot(d, u) * by,
						deep,
					];
				},
				seen: (x, y) => this.deep?.spot(x - box.left, y - box.top) ?? null,
				before: (x, y) => this.beforeAt(x, y),
				glass: (x, y) => {
					const far = host.glass?.(x, y);
					return far == null ? null : aheadOf(far);
				},
				built: () => {
					built ??= new Built(host.blocks(), view);
					return built;
				},
			};
			this.airView = { from, view };
		}
		const page = book.sketch.pages.find(({ paper }) => !paper);
		let loose = page && this.loose.get(page.layers);
		if (page && !loose) {
			const lines = page.hidden
				? NONE
				: page.layers.flatMap((l) =>
						// What is laid over things is nothing to begin or end on.
						l.hidden ? [] : l.lines.filter(({ kind, hidden }) => !hidden && isFine(kind)),
					);
			let most = 0;
			for (const l of page.layers)
				for (const line of l.lines) most = Math.max(most, ownGroup(line));
			loose = { lines, most };
			this.loose.set(page.layers, loose);
		}
		const { lines = NONE, most } = loose ?? {};
		this.planes.look(this.airView.view, lines, this.lastAir() ?? undefined, most);
		return true;
	}

	/** What the gap is in that one sees through there: see shapes/feel.ts. */
	private beforeAt(x: number, y: number): { p: Vec; n: Vec; far: number } | null {
		const { deep, host } = this;
		if (!deep) return null;
		const [u, v] = this.onCanvas(x, y);
		const at = seenThrough((a, b) => deep.far(a, b), u, v, this.wide);
		const spot = at && deep.spot(at.x, at.y);
		if (!at || !spot) return null;
		const { eye, back } = host.look();
		const ray = host.ray(x, y);
		// Where its face would be there, unless that is seen edge on.
		const on = onPlane(eye, ray, spot.p, spot.n);
		const deeper = on ? -dot(sub(on, eye), back) : at.far;
		const far = Math.abs(deeper - at.far) < offOf(at.far) * 0.05 ? deeper : at.far;
		return { p: add(eye, ray, far), n: spot.n, far };
	}

	private lastDrawn: SketchLine | undefined;
	/** The last line in the air there is: the one drawn last, on whichever layer, while it is there. */
	private lastAir(): SketchLine | null {
		const page = this.book.sketch.pages.find(({ paper }) => !paper);
		const { lastDrawn } = this;
		if (!page) return null;
		if (lastDrawn && page.layers.some(({ lines }) => lines.includes(lastDrawn))) return lastDrawn;
		return shownLines(this.book.layerOf(page).lines).at(-1) ?? null;
	}

	/** How far apart the lines of a flat are where a snap has a say. */
	private get cell(): number | undefined {
		return this.host.snap() || undefined;
	}
	private flatNow(): SketchState["flat"] {
		const { plane } = this.planes;
		if (this.on !== "air" || !plane) return null;
		const last = this.lastAir();
		const moves = plane.chosen && !!last?.lies && Math.abs(dot(last.lies.out, plane.n)) < 0.999;
		return { name: planeName(plane), chosen: plane.chosen, moves, far: this.flatFar(plane) };
	}

	/** Lines go through water to what is under it, or lie on it. */
	throughWater(on: boolean): void {
		setThroughWater(on);
		// What is seen there is another, though the camera is where it was.
		this.airView = null;
		this.guided = null;
		this.tell();
		this.host.redrawLine();
	}

	/** The next flat there is: for the line in hand, or for those to come. */
	turnFlat(): void {
		this.land();
		if (this.on === "note" && !this.stroke) {
			this.planes.newNote();
			return this.say("A new note.", STEP_SAID);
		}
		if (this.on !== "air") return;
		if (this.stroke) this.stroke.line.turnFlat();
		else if (this.lookAir()) {
			const { planes, spot } = this;
			const { plane: own } = planes;
			const there =
				!own?.chosen && spot && this.deep && planes.guess(spot.x, spot.y, REACH.pen, undefined);
			// On the land, or the water, it is put where the hand is, as that slopes.
			if (there && there.plane && there.start?.is) planes.puts(there.plane, there.start.p);
			else {
				const joints = this.lastAir()?.lies && lineJoints(this.lastAir() as SketchLine);
				const at = joints ? joints.length - JOINT : 0;
				// One that nothing was drawn on yet turns where it was put.
				const stays = own?.chosen && !own.used;
				planes.next(joints && !stays ? [joints[at], joints[at + 1], joints[at + 2]] : null);
			}
		}
		this.guided = null;
		const { plane } = this.planes;
		if (plane) this.say(planeName(plane), STEP_SAID);
		this.host.redrawLine();
	}
	/** Lines begun near others go on from them, or are by themselves. */
	join(on: boolean): void {
		this.planes.joins = on;
		this.guided = null;
		this.say(on ? "Lines join" : "Lines do not join", STEP_SAID);
		this.host.redrawLine();
	}
	/** The flat is found by what is drawn again. */
	freeFlat(): void {
		this.planes.free();
		this.guided = null;
		this.tell();
		this.host.redrawLine();
	}
	/** The last line put on the flat chosen, looking as it did from where it was drawn. */
	moveLast(): void {
		const { plane } = this.planes;
		const last = this.lastAir();
		const page = this.book.sketch.pages.find(({ paper }) => !paper);
		if (!plane || !last?.lies || !page) return;
		const next = keptLine(
			relaid({ ...last, lies: { ...last.lies, group: plane.group || last.lies.group } }, plane),
		);
		this.lastDrawn = next;
		this.change(() => this.eachLine(page.id, (line) => (line === last ? next : line)));
	}

	/** Where on the page the hand last was, or the middle of the view. */
	private spot: { x: number; y: number } | null = null;
	private along(): (Along & { x: number; y: number }) | null {
		const box = this.host.canvas()?.getBoundingClientRect();
		if (!box) return null;
		const at = this.spot ?? { x: box.left + box.width / 2, y: box.top + box.height / 2 };
		return { ...at, eye: this.host.look().eye, dir: this.host.ray(at.x, at.y) };
	}
	private flatFar(plane: Pick<Plane, "o" | "n">): number | null {
		const along = this.along();
		return along && farOf({ p: plane.o, n: plane.n }, along);
	}
	/** The flat put elsewhere by `how`, and kept to. */
	private moveFlat(how: (sheet: Sheet, along: Along) => Sheet): void {
		const along = this.along();
		if (!isAir(this.on) || this.stroke || !along || !this.lookAir()) return;
		const { planes } = this;
		const note = this.on === "note" && { plane: planes.noteAt(along.x, along.y) };
		const { plane } = planes.plane?.chosen
			? planes
			: note || planes.guess(along.x, along.y, 0, undefined);
		if (!plane) return;
		planes.moved(plane, how({ p: plane.o, n: plane.n }, along).p);
		this.guided = null;
		this.tell();
		this.host.redrawLine();
	}
	/** The flat so far off where the hand is, studs. */
	setFar(far: number): void {
		this.moveFlat((sheet, along) => sheetAt(sheet, along, far, this.host.snap()));
	}
	/** G held: a scroll moves the flat. Let go with nothing done, it is the key that goes on to the next of what is drawn on. */
	private gridKey: { used: boolean } | null = null;
	readonly grid = ((session: SketchSession) => ({
		get holds(): boolean {
			return session.gridKey !== null;
		},
		hold(on: boolean): void {
			const key = session.gridKey;
			session.gridKey = on ? (key ?? { used: false }) : null;
			if (!on && key && !key.used) session.drawOnNext();
		},
		push(steps: number): void {
			if (session.gridKey) session.gridKey.used = true;
			if (session.draft.isOut) return session.draftPush(steps);
			session.moveFlat((sheet, along) => pushed(sheet, along, steps, session.host.snap()));
		},
	}))(this);
	/** What is drawn on, the next of them. */
	drawOnNext(): void {
		this.drawOn(DRAWN_ON[(DRAWN_ON.indexOf(this.on) + 1) % DRAWN_ON.length]);
	}

	/** How far off a note is, on a faint paper round the hand; near a line it would go on from, that place and its flat. Nothing as one writes on. */
	private noteGuide(): SketchMarked["guide"] {
		const { stroke, hovered } = this;
		// Straight ahead, and so the same wherever on it the hand is.
		const sheetFar = ({ o, n }: Plane) => Math.abs(dot(sub(this.host.look().eye, o), n));
		const shown = (found: { plane: Plane; touched: Touch[] }, x: number, y: number) => {
			const [u, v] = this.onCanvas(x, y);
			const at = this.planes.under(found.plane, x, y);
			return { x: u, y: v, at, light: 0.5, cell: this.cell, ...found };
		};
		if (stroke) {
			const { last, air } = stroke.line;
			if (!air?.laid || stroke.line.isClean) return null;
			const { plane, start, end } = air.laid;
			// More of what is written: where that is was said as it began.
			if (!air.laid.from)
				return air.laid.same
					? null
					: {
							...shown({ plane, touched: [] }, last.x, last.y),
							light: 0.3,
							far: sheetFar(plane),
						};
			return shown({ plane, touched: [start, end].flatMap((one) => one ?? []) }, last.x, last.y);
		}
		if (!hovered || !this.deep || !this.lookAir()) return null;
		const box = this.host.canvas()?.getBoundingClientRect();
		const [x, y] = [hovered.x + (box?.left ?? 0), hovered.y + (box?.top ?? 0)];
		const from = this.planes.noteFrom(x, y, this.noteReach(false), performance.now());
		if (from) return shown({ plane: from.plane, touched: [from.touch] }, x, y);
		const plane = this.planes.noteAt(x, y, performance.now());
		return plane && { ...shown({ plane, touched: [] }, x, y), light: 0.5, far: sheetFar(plane) };
	}

	/** How near a note's line begins to the end of another to go on from it: the hand's own, and half as much again for a finger; 0 for never. */
	private noteReach(finger: boolean): number {
		return this.pen.join * (finger ? 1.5 : 1);
	}
	private guided: { key: string; guide: ReturnType<Planes["guess"]> } | null = null;
	/** Where the hand is, the flat it draws on there, and what the line begins and ends on. */
	private guide(): SketchMarked["guide"] {
		const { stroke, hovered } = this;
		if (!isAir(this.on)) return null;
		if (this.on === "note") return this.noteGuide();
		if (stroke) {
			const { air } = stroke.line;
			if (!air?.laid || air.laid.writes || stroke.line.isClean) return null;
			const { last } = stroke.line;
			const [x, y] = this.onCanvas(last.x, last.y);
			const at = this.planes.under(air.laid.plane, last.x, last.y);
			const touched = [air.laid.start, air.laid.end].flatMap((one) => (one ? [one] : []));
			const far = air.laid.plane.wall ? null : this.flatFar(air.laid.plane);
			return { x, y, at, plane: air.laid.plane, light: 0.5, touched, far, cell: this.cell };
		}
		// Not until what is seen is known: it would leap once it is.
		if (!hovered || !this.deep || !this.lookAir()) return null;
		const box = this.host.canvas()?.getBoundingClientRect();
		const [x, y] = [hovered.x + (box?.left ?? 0), hovered.y + (box?.top ?? 0)];
		const key = `${x},${y},${this.airView?.from},${lineCount(this.book.sketch)}`;
		if (this.guided?.key !== key)
			this.guided = { key, guide: this.planes.guess(x, y, REACH.pen, performance.now()) };
		const { plane, start, air } = this.guided.guide;
		if (!plane) return null;
		const at = this.planes.under(plane, x, y);
		const far = start || plane.wall ? null : this.flatFar(plane);
		const touched = start ? [start] : [];
		return { ...hovered, at, plane, light: 1, touched, far, air, cell: this.cell };
	}

	// -- a line kept still, made clean ------------------------------------------------------------------

	private beside = false;
	private wide = false;
	private peeks: ReturnType<typeof setTimeout> | undefined;
	private tidied: { clean: CleanLine; shape: CleanShape; id: number; line: SketchLine } | null =
		null;
	private tidyTimer: ReturnType<typeof setTimeout> | undefined;

	/** The ring that shows the pen rests, where it may: looked at in every frame, and for one more while it may. */
	private restSoon(line: LineInHand) {
		if (!line.resting) return null;
		const full = line.rested(performance.now());
		if (line.isClean) {
			this.said = "Move to size and turn it.";
			this.untold = true;
			if (!this.heldOnce) keepPen({ held: true });
			return null;
		}
		if (!line.resting) return null;
		if (full > 0) {
			const [x, y] = this.onCanvas(line.last.x, line.last.y);
			this.host.redrawLine();
			return { x, y, full, wide: this.wide };
		}
		clearTimeout(this.peeks);
		this.peeks = setTimeout(() => this.host.redrawLine(), PEEK);
		return null;
	}

	/** Shift, or another finger, held beside the shape: made even. Answers whether there is one. */
	evened(on: boolean): boolean {
		this.beside = on;
		const line = this.stroke?.line;
		if (!line?.isClean) return false;
		line.even = on;
		line.touched();
		this.host.redrawLine();
		return true;
	}

	private putTidied(): void {
		const { tidied, book } = this;
		if (!tidied) return;
		const next = tidied.clean.line(tidied.shape);
		const was = tidied.line;
		tidied.line = next;
		book.sketch = this.eachLine(tidied.id, (line) => (line === was ? next : line));
		if (this.lastDrawn === was) this.lastDrawn = next;
	}
	private tidyLast(): void {
		clearTimeout(this.tidyTimer);
		this.tidyTimer = setTimeout(() => {
			this.tidied = null;
			this.tell();
		}, TIDY_LASTS);
	}
	/** The last line another of what it may have been, by its name, or with null made even. */
	tidyTo(name: string | null): void {
		const { tidied, book } = this;
		if (!tidied) return;
		const other = tidied.clean.also.find((one) => one.name === name);
		tidied.shape = other ? other.shape : perfected(tidied.shape);
		this.putTidied();
		book.amend();
		this.tidyLast();
		this.changed();
	}
	/** The hand's own line again. */
	tidyUndo(): void {
		this.tidied = null;
		this.step("undo");
	}

	// -- papers -------------------------------------------------------------------------------------------

	private placing = false;
	private square: { from: SketchPose; paper: Paper } | null = null;

	private newPage(page: SketchPage): SketchPage {
		const { book } = this;
		book.commit();
		book.sketch = withPage(book.sketch, page);
		book.page = page.id;
		book.commit();
		this.on = "paper";
		this.keepPencil();
		return page;
	}

	addPaper(way: PaperWay): SketchPage | null {
		const { host, book } = this;
		const shot = host.shot();
		if (!shot || book.sketch.pages.length >= SKETCH_MOST.pages) return null;
		const { eye, back, target } = host.look();
		let far = Math.max(1, -dot(sub(target, eye), back));
		// Before all that is seen, so that nothing is in the way of the hand.
		if (way === "facing" && this.deep && this.seenFrom === seenBy(eye, back))
			far = between(shareOf(this.deep.nearest(FACING), BEFORE), shareOf(far, 0.1), far);
		const label = way === "facing" ? "View" : (PAPER_WAYS.find(([id]) => id === way)?.[1] ?? "");
		const page = this.newPage(paperPage(book.sketch, label, paperAt(way, shot, far)));
		this.changed();
		return page;
	}
	/** The next tap puts one on what is tapped. */
	placePaper(on: boolean): void {
		this.placing = on;
		if (on) this.setOpen(null);
		this.tell();
	}
	private tap(x: number, y: number, more: boolean): void {
		const { host, book } = this;
		const { eye, back } = host.look();
		if (this.tool === "edit" && !this.placing) {
			const { pressed } = this.editing;
			this.editing.pressed = false;
			// With Ctrl the one line there is picked with the rest.
			if (!pressed && more) this.editAdd(x, y, "mouse", true);
			// On nothing: the line is let go of.
			if (!pressed && !more && !this.several) {
				this.editSettled();
				this.editing.pick(null);
				this.host.handles?.();
				this.changed();
				host.redraw();
			}
			return;
		}
		if (this.tool === "rub" && !this.placing) return;
		if (!this.placing) {
			const page = paperUnder(book.sketch, 0, eye, host.ray(x, y));
			if (page && this.on === "paper") this.pickPage(page.id);
			return;
		}
		this.placing = false;
		this.readDeep();
		const put = () => {
			const spot = this.deep?.spot(...this.onCanvas(x, y));
			if (!spot || this.over) {
				if (this.deep) this.say("There is nothing there to put one on.", 2500);
				return;
			}
			const far = -dot(sub(spot.p, eye), back);
			this.newPage(paperPage(book.sketch, "Wall", paperOn(spot, far, scaled(back, -1))));
			this.changed();
		};
		if (this.deep) put();
		else void this.reading?.then(put);
		this.tell();
	}

	pickPage(id: number): void {
		const page = this.book.sketch.pages.find((one) => one.id === id);
		if (!page?.paper) return;
		this.on = "paper";
		this.book.page = id;
		this.changed();
	}
	hidePage(id: number): void {
		this.change((sketch) => changedPage(sketch, id, (page) => ({ ...page, hidden: !page.hidden })));
	}
	renamePage(id: number, name: string): void {
		const own = name.trim().slice(0, 100);
		if (own) this.change((sketch) => changedPage(sketch, id, (page) => ({ ...page, name: own })));
	}
	removePage(id: number): void {
		const { book } = this;
		this.change((sketch) => withoutPage(sketch, id));
		if (book.page === id) book.page = this.papers.at(-1)?.id ?? 0;
		this.changed();
	}
	private change(how: (sketch: Sketch) => Sketch): void {
		const { book } = this;
		this.tidied = null;
		book.commit();
		book.sketch = how(book.sketch);
		book.commit();
		this.changed();
	}

	/** The camera square to the paper drawn on, all of it in view; and back to where it was. */
	lookSquare(): void {
		const { host, book, square } = this;
		if (square) {
			host.fly(square.from);
			this.square = null;
			return this.tell();
		}
		const shot = host.shot();
		if (this.on === "note") return;
		if (this.on === "air") {
			const sheet = this.lookAir() && this.planes.sheet();
			if (!sheet || !shot) return this.say("Draw a line first.", 2500);
			const { at, right } = sheet;
			// Seen from the side one is on.
			const back = dot(outOf(sheet), sub(host.look().eye, at)) < 0;
			const paper = back ? { ...sheet, right: scaled(right, -1) } : sheet;
			this.square = { from: host.fly(squareTo(paper, shot, ROOM)), paper };
			return this.tell();
		}
		const page = this.papers.find(({ id }) => id === book.page) ?? this.papers.at(-1);
		if (!page?.paper || !shot) return this.say("Add a paper first.", 2500);
		this.square = { from: host.fly(squareTo(page.paper, shot, ROOM)), paper: page.paper };
		this.pickPage(page.id);
	}

	// -- going to what is there: see core/sketches/things.ts --------------------------------------------------

	/** Where one was before each time one went to a sketch, until something is drawn. */
	private visits: Visit[] = [];
	/** What is gone on with, for as long as the camera is where that was drawn from. */
	private resumes: { lines: readonly SketchLine[]; from: string } | null = null;
	private takeAgain(): void {
		const { eye, back } = this.host.look();
		if (this.resumes?.from === seenBy(eye, back)) this.planes.resume(this.resumes.lines);
	}
	private hereNow(): Omit<Visit, "leave"> | null {
		const from = this.host.from?.();
		const { on, book } = this;
		return from ? { from, on, page: book.page, layer: this.drawnLayer()?.id ?? 0 } : null;
	}
	/**
	 * To where a thing was begun, by its id: its layer is the one drawn on, and
	 * what is drawn next goes on with it. What is in hand stays there, and so
	 * does what is hidden or locked: that is said. `leave`: what else there is
	 * to do to be where one was, once one goes back.
	 */
	async visit(id: string, leave: Visit["leave"] = null, was = this.hereNow()): Promise<void> {
		const { host, book } = this;
		const thing = thingById(book.sketch, id);
		const shot = host.shot();
		if (!thing || !host.goTo || !shot) return;
		this.hands.cancel();
		this.land();
		book.commit();
		this.placing = false;
		this.square = this.tidied = this.resumes = null;
		const { page, layer, lines, name } = thing;
		const { back } = host.look();
		const to =
			begunFrom(lines) ??
			(page.paper
				? fromPose(squareTo(page.paper, shot, ROOM))
				: framed(lines, back, shot.wide ?? shot.tan));
		if (was) this.visits = [...this.visits, { ...was, leave }].slice(-VISITS);
		// Over a small view it would be in the way of what one came to see.
		if (!this.roomy) this.open = null;
		this.on = page.paper ? "paper" : !lines[0].lies ? "surface" : lines[0].note ? "note" : "air";
		book.pickLayer(layer.id);
		this.changed();
		if (book.hidden) this.say("The sketches are hidden. Draw to show them");
		else if (page.hidden) this.say(`${page.name} is hidden.`);
		else if (layer.hidden) this.say(`${layer.name} is hidden.`);
		else if (layer.locked) this.say(`${layer.name} is locked.`);
		else this.say(name, STEP_SAID);
		if (!(await host.goTo(to)) || this.over) return;
		if (isAir(this.on)) {
			this.lastDrawn = lines[lines.length - 1];
			const { eye, back } = host.look();
			this.resumes = { lines, from: seenBy(eye, back) };
			if (this.lookAir()) this.takeAgain();
		}
		this.guided = null;
		this.changed();
	}
	/** The line picked in Edit. */
	get pickedLine(): SketchLine | null {
		return this.tool === "edit" ? this.editing.line : null;
	}
	/** Go to Sketch View, asked for in Sketch itself. */
	goToSketch(id: string): void {
		if (this.host.visit) this.host.visit(id);
		else void this.visit(id);
	}
	/** Back to where one was before the last time, as it was. */
	goBack(): void {
		const last = this.visits.at(-1);
		if (!last) return;
		this.visits = this.visits.slice(0, -1);
		this.hands.cancel();
		this.land();
		this.resumes = null;
		const { book } = this;
		this.planes.newNote();
		this.on = last.on;
		if (last.layer && layerAt(book.sketch, last.layer)) book.pickLayer(last.layer);
		book.page = book.sketch.pages.some(({ id }) => id === last.page) ? last.page : 0;
		this.changed();
		if (last.leave) last.leave(last.from);
		else void this.host.goTo?.(last.from);
	}

	// -- what is set --------------------------------------------------------------------------------------

	private keys = false;
	/** A key has been pressed: they are shown on the buttons. */
	keysOut(): void {
		if (this.keys) return;
		this.keys = true;
		this.tell();
	}
	drawOn(on: DrawnOn): void {
		this.land();
		this.on = on;
		this.placing = false;
		this.keepPencil();
		this.changed();
	}
	/** Another tool in hand. */
	take(tool: SketchTool): void {
		this.land();
		this.hands.cancel();
		this.editSettled();
		this.placing = false;
		this.hands.look = false;
		this.tool = tool;
		if (draws(tool)) this.kind = tool;
		else this.tidied = null;
		// The line drawn last is the likeliest to be changed.
		const last = tool === "edit" && !this.editing.line ? this.lastAir() : null;
		// Before that, what is picked in DataModel.
		const asked =
			tool === "edit" && !this.editing.line ? this.linesOf(this.host.things?.() ?? []) : [];
		if (asked.length > 0) this.editing.pickAll(asked);
		else if (last && last === this.lastDrawn) this.editing.pick(last);
		if (tool !== "edit") this.editing.pick(null);
		this.rubAt = null;
		if (tool === "edit") this.hovered = null;
		this.host.handles?.();
		this.tell();
		this.host.redrawLine();
	}
	/** While nobody has picked a colour, the first is one that shows on what is behind it. */
	private firstSeen(at?: { x: number; y: number }): void {
		const behind = this.chosen ? null : (this.host.behind?.(at) ?? null);
		if (behind !== null) this.pencils = inFirstColour(this.pencils, behind);
	}
	setPencil(patch: Partial<Pencil>): void {
		if (this.tool === "edit" && this.editing.line) return this.editSet(patch);
		const { kind } = this;
		if (patch.colour) this.chosen = true;
		if (patch.size) this.hands.stays();
		this.pencils = { ...this.pencils, [kind]: { ...this.pencil, ...patch, kind } };
		this.tell();
		if (this.hovered) this.host.redrawLine();
	}
	setRubber(patch: Partial<Rubber>): void {
		this.rubber = rubberSet(this.rubber, patch);
		if (this.rubAt) this.rubAt = { ...this.rubAt, r: this.rubber.size / 2 };
		this.tell();
		this.host.redrawLine();
	}
	/** The place steps back behind the sketch as far as `fade` says, 0 to 1. */
	setFade(fade: number): void {
		this.fade = between(fade, 0, FADES);
		this.changed();
	}
	/** A size step by step, by its keys. */
	wider(by: number, stronger = 1): void {
		if (this.tool === "rub") {
			if (stronger !== 1) return;
			this.setRubber({ size: rubberStep(this.rubber, by) });
			return this.say(`Size ${this.rubber.size}`, STEP_SAID);
		}
		const { size, strong } = this.pencil;
		this.setPencil({
			size: between(Math.round(size * by * 10) / 10, ...SIZES),
			strong: between(strong * stronger, ...STRENGTHS),
		});
		this.say(
			stronger === 1
				? `Size ${this.pencil.size}`
				: `Strength ${Math.round(this.pencil.strong * 100)}%`,
			STEP_SAID,
		);
	}
	/** Let go of a slider or a key: kept in this browser. */
	settle(): void {
		this.editSettled();
		this.keepPencil();
	}
	private keepPencil(): void {
		const { pencils, on, fade, chosen } = this;
		keepTools({ pencils, on, fade, chosen });
	}

	// -- rubbing out: see rubbing.ts -------------------------------------------------------------------------

	private rub: LineRub | null = null;
	/** The layer it is on, its page, and where a place of that is on the page of the browser. */
	private rubs: { page: SketchPage; layer: number } | null = null;
	/** The rubber, from the canvas's corner: under a hand that is down, or a pointer that is not. */
	private rubAt: { x: number; y: number; r: number } | null = null;
	private rubWas: readonly [number, number] | null = null;
	/** The last tap: another there soon after takes what is left of what it cut. */
	private tapped: { at: number; x: number; y: number; left: readonly SketchLine[] } | null = null;

	/** Where a place of `page` is on the browser's page, and how many studs a pixel is there. */
	private onPageOf({ paper }: SketchPage): OnPage {
		const shot = this.host.shot();
		const { eye: from, back } = this.host.look();
		const box = this.host.canvas()?.getBoundingClientRect();
		if (!shot || !box) return () => [0, 0, 1];
		// Asked of each joint of each line that is rubbed near: nothing is asked of the page there, and little made.
		const { eye, forward: f, right: r, up: u, tan, width, height } = shot;
		const k = height / 2 / tan;
		const [left, top] = [box.left + width / 2, box.top + height / 2];
		return (x, y, z) => {
			const p: V3 = paper ? onPaper(paper, x, y) : [x, y, z];
			const [dx, dy, dz] = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
			const by = k / Math.max(1e-6, dx * f[0] + dy * f[1] + dz * f[2]);
			const deep = -(
				(p[0] - from[0]) * back[0] +
				(p[1] - from[1]) * back[1] +
				(p[2] - from[2]) * back[2]
			);
			return [
				left + (dx * r[0] + dy * r[1] + dz * r[2]) * by,
				top - (dx * u[0] + dy * u[1] + dz * u[2]) * by,
				(Math.max(1e-3, deep) * 2 * tan) / height,
			];
		};
	}

	private rubFrom(e: HandEvent): boolean {
		const { book, host } = this;
		const own =
			this.on === "paper"
				? (paperUnder(book.sketch, book.page, host.look().eye, host.ray(e.clientX, e.clientY)) ??
					this.papers.find(({ id }) => id === book.page))
				: book.sketch.pages.find(({ paper }) => !paper);
		book.commit();
		this.rubWas = null;
		if (!own || own.hidden) {
			this.rubs = null;
			this.rub = new LineRub(() => [0, 0, 1], false);
			this.draw([e]);
			return true;
		}
		const layer = book.layerOf(own);
		if (own.paper) book.page = own.id;
		this.rubs = { page: own, layer: layer.id };
		this.rub = new LineRub(this.onPageOf(own), this.rubber.whole);
		if (layer.locked) {
			this.rubs = null;
			this.say(`${layer.name} is locked.`, 2500);
		}
		this.draw([e]);
		return true;
	}

	private rubOn(samples: readonly HandEvent[]): void {
		const { rub, rubs, book } = this;
		if (!rub) return;
		const places = this.rubWas ? [...this.rubWas] : [];
		for (const { clientX, clientY } of samples) places.push(clientX, clientY);
		const last = samples[samples.length - 1];
		const r = rubberRound(this.rubber, last, this.pen.press);
		this.rubWas = [last.clientX, last.clientY];
		const [x, y] = this.onCanvas(last.clientX, last.clientY);
		this.rubAt = { x, y, r };
		if (rubs) {
			const was = book.sketch;
			book.sketch = withLinesOf(was, rubs.layer, (lines) => rub.go(lines, places, r));
			if (book.sketch !== was) return this.show();
		}
		this.host.redrawLine();
	}

	/** The hand that rubs is up: all it took is one step. */
	private rubDone(rub: LineRub, moved: boolean): void {
		const { book, rubs, rubWas, tapped } = this;
		this.rub = null;
		if (!rubs) return this.changed();
		const took = rub.took || rub.lit.size > 0;
		if (took) this.visits = [];
		const now = performance.now();
		const again =
			!moved &&
			tapped &&
			rubWas &&
			now - tapped.at < TWICE.ms &&
			Math.hypot(rubWas[0] - tapped.x, rubWas[1] - tapped.y) < TWICE.far;
		const gone = new Set<SketchLine>([...rub.lit, ...(again ? [...tapped.left, ...rub.torn] : [])]);
		if (gone.size > 0)
			book.sketch = withLinesOf(book.sketch, rubs.layer, (lines) =>
				lines.filter((line) => !gone.has(line)),
			);
		// Of the step the first tap was.
		if (again) book.amend();
		else book.commit();
		this.tapped =
			!moved && !again && rubWas ? { at: now, x: rubWas[0], y: rubWas[1], left: rub.torn } : null;
		if (!took && !again) this.elsewhere(rub, rubs.layer);
		this.changed();
	}
	/** Nothing went, though there is a line under the hand: which layer that is on is said. */
	private elsewhere(rub: LineRub, own: number): void {
		const r = this.rubber.size / 2;
		for (const page of this.book.sketch.pages) {
			if (page.hidden) continue;
			const other = new LineRub(this.onPageOf(page), false);
			for (const { id, name, hidden, lines } of [...page.layers].reverse()) {
				if (
					id === own ||
					hidden ||
					!shownLines(lines).some((line) => other.touches(line, rub.way, r))
				)
					continue;
				return this.say(`That is on ${page.id === this.rubs?.page.id ? name : page.name}.`, 3000);
			}
		}
	}
	/** The lines that go once the hand is up, by their places in the world. */
	private litNow({ lit }: LineRub): V3[][] {
		const paper = this.rubs?.page.paper;
		return [...lit].map((line) => placesOf(line, paper ?? null));
	}

	// -- a line there is, changed: see lineEdit.ts ---------------------------------------------------------------

	/** The view as handles stand in it: those of a line, and those of a drafting tool. */
	private gripView(): GripView | null {
		const shot = this.host.shot();
		if (!shot) return null;
		const { eye, back } = this.host.look();
		return { eye, back, shot, scale: this.host.gizmoSize?.() ?? 1, world: false };
	}
	private gripSnaps(): { move: number; rotate: number } {
		return { move: this.host.snap(), rotate: this.host.turnSnap?.() ?? 0 };
	}
	private readonly editing = new LineEdit({
		sketch: () => this.book.sketch,
		put: (sketch) => {
			this.book.sketch = sketch;
			this.show();
		},
		view: () => this.gripView(),
		ray: (x, y) => this.host.ray(x, y),
		corner: (x, y) => this.onCanvas(x, y),
		onPage: (page) => this.onPageOf(page),
		snaps: () => this.gripSnaps(),
		near: (x, y, by, not) => {
			if (!this.lookAir()) return null;
			const reach = by === "touch" ? REACH.finger : REACH.pen;
			return this.planes.touch(x, y, reach, null, { notes: "all", built: false, not })?.p ?? null;
		},
		joins: () => this.planes.joins,
		say: (words) => this.say(words, 2500),
	});
	/** Edit in hand, and what a drag does to the line picked: to its points, or to all of it. */
	/** As Select elsewhere: the handles go, and what is there stays. With no drafting tool out, it is Edit. */
	select(): void {
		// One goes on drafting: Edit is a press of its own button.
		if (draws(this.tool) && this.draft.isOut) return this.draftSet({ handles: "none" });
		this.edit("pick");
	}
	edit(mode: EditMode): void {
		// A drafting tool in hand is what one would move.
		if (mode !== "pick" && this.draft.isOut && draws(this.tool)) return this.draftBy(mode);
		this.editing.mode = mode;
		if (this.tool !== "edit") this.take("edit");
		this.host.handles?.();
		this.tell();
		this.host.redraw();
	}
	private editFrom(e: HandEvent): boolean {
		const { book, host, editing } = this;
		if (host.shuts?.()) return true;
		host.arrive?.();
		this.editSettled();
		if (this.open && !this.roomy) this.setOpen(null);
		if (book.hidden) {
			this.say("The sketches are hidden. Draw to show them");
			return false;
		}
		// With Shift, as in Shape, or while each tap adds: a tap picks more, and a drag goes round several.
		const at = [e.clientX, e.clientY, pointedBy(e)] as const;
		if (e.shiftKey || (this.several && (this.chooses || !editing.isOverGrip(...at)))) {
			editing.beginRound(e.clientX, e.clientY);
			this.tell();
			return true;
		}
		const { line } = editing;
		// A drafting tool that is touched, where no line is, is in hand again.
		if (this.draft.isOut && !editing.isOver(e.clientX, e.clientY, pointedBy(e)))
			if (this.draft.takes(e.clientX, e.clientY)) {
				this.draftWas = this.draft.step();
				this.draft.press(e.clientX, e.clientY, e.pointerType === "touch", this.isOther(e));
				this.changed();
				return true;
			}
		const took = editing.take(e.clientX, e.clientY, pointedBy(e));
		this.spot = { x: e.clientX, y: e.clientY };
		if (took) book.busy = true;
		if (editing.line !== line) host.handles?.();
		this.tell();
		host.redraw();
		return took;
	}
	private editOn(e: HandEvent, first: boolean): void {
		const { editing, host } = this;
		// It was a drafting tool that was taken hold of.
		if (this.draft.isHeld) {
			this.draft.drag(e.clientX, e.clientY, this.isOther(e));
			return this.draftHandles();
		}
		const words = editing.drag(e.clientX, e.clientY, pointedBy(e), first);
		if (words) this.say(words, STEP_SAID);
		// Its handles go with it, and those are of the whole picture.
		if (editing.isRound || (editing.mode === "pick" && editing.lines.length < 2)) host.redrawLine();
		else host.redraw();
	}
	private editDone(e: HandEvent, moved: boolean): void {
		const { editing, book, host } = this;
		if (editing.isRound) {
			if (moved) editing.takeRound();
			else {
				editing.drop();
				this.editAdd(e.clientX, e.clientY, pointedBy(e), e.ctrlKey || e.metaKey);
			}
			this.editPicked();
			return;
		}
		let is = editing.release();
		if (!moved) {
			const { said, changed } = editing.tap(e.clientX, e.clientY, pointedBy(e));
			if (said) this.say(said, 2500);
			is ||= changed;
		}
		if (is) this.edited();
		else book.revert();
		host.handles?.();
		this.changed();
		host.redraw();
	}
	/** Each tap adds, and a drag goes round several: for a hand with no Shift. */
	private several = false;
	/** One is still at choosing: the handles of several would be under the next tap. */
	private get chooses(): boolean {
		return this.several && this.editing.mode === "pick";
	}
	pickSeveral(on: boolean): void {
		this.several = on;
		if (this.tool !== "edit") this.take("edit");
		this.tell();
	}
	private editAdd(x: number, y: number, by: Pointed, one: boolean): void {
		this.editSettled();
		if (this.editing.add(x, y, by, one)) this.editPicked();
	}
	/** Something else is picked than was. */
	private editPicked(): void {
		const many = this.editing.lines.length;
		if (many > 1) this.say(`${many} lines picked`, STEP_SAID);
		this.host.handles?.();
		this.changed();
		this.host.redraw();
	}
	/** What is picked in DataModel, by its ids, picked here with Edit in hand. */
	pickThings(ids: readonly string[]): void {
		if (this.tool !== "edit" || this.editing.isHeld) return;
		this.editSettled();
		this.editing.pickAll(this.linesOf(ids));
		this.host.handles?.();
		this.changed();
		this.host.redraw();
	}
	private linesOf(ids: readonly string[]): SketchLine[] {
		return ids.flatMap((id) => {
			const thing = thingById(this.book.sketch, id);
			const open = thing && !thing.layer.locked && !thing.layer.hidden && !thing.page.hidden;
			return open ? thing.lines.filter(({ hidden }) => !hidden) : [];
		});
	}
	/** The lines picked again, beside themselves, for the hand to take where they belong. */
	duplicateLines(): void {
		const { editing, host } = this;
		if (this.tool !== "edit" || !editing.line || this.hands.cancel()) return;
		this.editSettled();
		editing.duplicate();
		this.edited();
		const many = editing.lines.length;
		this.say(many > 1 ? `${many} lines duplicated. Drag them` : "Line duplicated. Drag it", 2500);
		host.handles?.();
		this.changed();
		host.redraw();
	}
	/** What was changed is a step, and there is nothing to go back to a sketch from any more. */
	private edited(): void {
		this.book.commit();
		this.visits = [];
		this.resumes = null;
		this.guided = null;
	}
	private editOver(at: Hover | null): void {
		if (at) this.spot = { x: at.x, y: at.y };
		const by = at?.pen ? "pen" : "mouse";
		if (!this.editing.over(at && { x: at.x, y: at.y, by })) return;
		this.host.handles?.();
		if (this.editing.mode === "pick") this.host.redrawLine();
		else this.host.redraw();
	}
	/** Its colour, size and strength, by the same buttons as a pencil's: one step for as long as a hand is at them. */
	private editSet({ colour, size, strong }: Partial<Pencil>): void {
		const { editing } = this;
		editing.set({
			...(colour === undefined ? {} : { colour }),
			...(strong === undefined ? {} : { strong }),
			...(size === undefined ? {} : { wide: Math.max(1e-4, size * editing.pixel) }),
		});
		clearTimeout(this.setTimer);
		this.setTimer = setTimeout(() => this.editSettled(), EDIT_SETTLES);
		this.tell();
	}
	private setTimer: ReturnType<typeof setTimeout> | undefined;
	private editSettled(): void {
		if (this.setTimer === undefined) return;
		clearTimeout(this.setTimer);
		this.setTimer = undefined;
		if (!this.over) this.edited();
	}
	/** The point of it that is picked, or all of the line. */
	deleteLine(): void {
		const { editing, host } = this;
		if (this.tool !== "edit" || !editing.line || this.hands.cancel()) return;
		this.editSettled();
		if (editing.hasPoint && editing.mode === "pick") {
			const { said } = editing.takePoint();
			if (said) this.say(said, 2500);
		} else {
			const many = editing.lines.length;
			editing.remove();
			this.say(many > 1 ? `${many} lines taken away` : "Line taken away", STEP_SAID);
		}
		this.edited();
		host.handles?.();
		this.changed();
		host.redraw();
	}
	/** The handles of the line picked, into the view. */
	draw3d(built: HandleBuilder): void {
		if (this.tool === "edit") {
			if (!this.chooses) this.editing.draw3d(built);
		} else if (draws(this.tool)) this.draft.draw3d(built);
	}
	/** There are some, which the camera's way changes. */
	get hasHandles(): boolean {
		if (draws(this.tool) && this.draft.hasHandles) return true;
		const { line, lines, mode } = this.editing;
		return (
			this.tool === "edit" &&
			line !== null &&
			(mode !== "pick" || (lines.length > 1 && !this.chooses))
		);
	}

	setPen(patch: Partial<PenChoice>, fingers = this.fingersDraw): void {
		choosePen(this.hand, patch, { fingers });
	}

	private open: SketchOpen = null;
	/** What is open is beside what is drawn, and stays while a hand is at work. */
	roomy = false;
	setOpen(open: SketchOpen): void {
		this.open = open;
		if (open) this.bare = false;
		this.tell();
	}
	private bare = false;
	setBare(on: boolean): void {
		this.bare = on;
		if (on) this.open = null;
		this.tell();
	}
	look(on: boolean): void {
		this.hands.look = on;
		this.tell();
	}
	hide(on: boolean): void {
		this.book.hide(on);
	}

	private hovered: Hover | null = null;
	/** The way the hand goes over the page with nothing pressed, 1 long. */
	private going: [number, number] = [1, 0];
	/** What of the next line is shown under it before it is drawn; null for nothing. */
	private nextNow({ x, y }: Hover) {
		const { before } = this.pen;
		if (before === "off") return null;
		const { size: wide, colour } = this.pencil;
		return { x, y, wide, ...(before === "brush" ? { dye: colour, way: this.going } : {}) };
	}
	private hover(at: Hover | null): void {
		if (!at && !this.hovered) return;
		if (at && this.draft.hover(at.x, at.y)) this.draftHandles();
		if (at) this.spot = { x: at.x, y: at.y };
		const [x, y] = at ? this.onCanvas(at.x, at.y) : [0, 0];
		const { hovered: was, going } = this;
		if (at && was) {
			const [dx, dy] = [x - was.x, y - was.y];
			const went = Math.hypot(dx, dy);
			const now = [going[0] * 3 + dx / (went || 1), going[1] * 3 + dy / (went || 1)];
			const l = Math.hypot(...now);
			if (went > 0.5 && l > 0.01) this.going = [now[0] / l, now[1] / l];
		}
		this.hovered = at && { x, y, pen: at.pen };
		if (!this.rub)
			this.rubAt = at && this.tool === "rub" ? { x, y, r: this.rubber.size / 2 } : null;
		this.host.redrawLine();
	}

	private onCanvas(x: number, y: number): [number, number] {
		const box = this.host.canvas()?.getBoundingClientRect();
		return [x - (box?.left ?? 0), y - (box?.top ?? 0)];
	}

	// -- steps ------------------------------------------------------------------------------------------------

	private flashed: { lines: V3[][]; gone: boolean; since: number } | null = null;

	private readonly asks = new StepAsk();
	step(which: "undo" | "redo"): void {
		if (this.hands.cancel()) return;
		this.land();
		this.editSettled();
		this.tidied = null;
		const { book, host } = this;
		// What was done last, or undone last, be it in the place.
		const next = host.place?.next(which);
		const own = book.steppedAt(which);
		const place = !!next && next.at > own;
		if (this.stepDraft(which, Math.max(own, next?.at ?? -1))) return;
		if (which === "undo" && (place || own >= 0)) {
			const { asks } = this;
			// What leaving Sculpt put in the place is this visit's too.
			const before = place ? next.by === undefined && !asks.here(next.at) : !asks.here(own);
			if (asks.waits(before))
				return this.say(beforeSaid(place ? next.label : "what was drawn before"), ASK_WAITS);
		}
		if (place) {
			host.place?.step(which);
			return this.say(placeStepSaid(which, next), STEP_SAID);
		}
		const was = book.step(which);
		if (!was)
			return this.say(which === "undo" ? "Nothing more to undo" : "Nothing to redo", STEP_SAID);
		if (isAir(this.on)) this.lookAir();
		this.stepArm(which, own);
		const now = book.sketch;
		if (this.tool === "edit") {
			this.editing.follow(was);
			this.shown = now;
			host.handles?.();
		}
		const [gone, come] = [linesGone(was, now), linesGone(now, was)];
		const lit = (come.length > 0 ? come : gone)
			.slice(0, LIT)
			.map(({ page, line }) => placesOf(line, page.paper));
		// A paper that came or went, by its edge.
		const sheets = (a: Sketch, b: Sketch) =>
			a.pages.filter((page) => page.paper && !b.pages.some(({ id }) => id === page.id));
		const [lost, back] = [sheets(was, now), sheets(now, was)];
		for (const { paper } of back.length > 0 ? back : lost) {
			const corners = paper ? cornersOf(paper) : [];
			lit.push([...corners, ...corners.slice(0, 1)]);
		}
		if (lit.length > 0)
			this.flashed = {
				lines: lit,
				gone: come.length + back.length === 0,
				since: performance.now(),
			};
		const many = (n: number, one: string) => (n === 1 ? one : `${n} ${one.toLowerCase()}s`);
		const change = [gone.length, come.length];
		const did =
			lost.length + back.length > 0
				? lost.length > 0
					? `${many(lost.length, "Paper")} taken away`
					: `${many(back.length, "Paper")} back`
				: change[0] > 0 && change[1] > 0
					? `Change ${which === "undo" ? "undone" : "made again"}`
					: change[0] > 0
						? `${many(change[0], "Line")} taken away`
						: change[1] > 0
							? `${many(change[1], "Line")} back`
							: `Change ${which === "undo" ? "undone" : "made again"}`;
		this.show();
		this.say(did, STEP_SAID);
	}

	/** The place has other steps than it had: Undo and Redo may have something to do, or nothing. */
	placeStepped(): void {
		this.tell();
	}

	/** Esc: a line let go of, then what is out. False for none of them. */
	letGo(): boolean {
		if (this.hands.cancel()) return true;
		this.land();
		if (this.placing) this.placePaper(false);
		else if (this.hands.look) this.look(false);
		else if (this.open) this.setOpen(null);
		else if (this.square) this.lookSquare();
		else if (this.draft.isOut && draws(this.tool)) this.draftAway();
		else if (this.tool === "edit" && this.editing.line) {
			this.editSettled();
			this.editing.pick(null);
			this.host.handles?.();
			this.tell();
			this.host.redraw();
		} else if (!draws(this.tool)) this.take(this.kind);
		else return false;
		return true;
	}

	close(): void {
		this.host.over();
	}

	/** No more is drawn: what is unfinished in hand is dropped. */
	end(): void {
		if (this.over) return;
		this.hands.cancel();
		this.land();
		this.editSettled();
		this.book.commit();
		this.book.busy = false;
		void this.book.keep();
		this.over = true;
		this.unhear();
		this.unhearPen();
		this.unoffer();
		this.marks.remove();
		for (const timer of [this.saidTimer, this.peeks, this.tidyTimer, this.landing])
			clearTimeout(timer);
		this.listeners.clear();
	}
}
