/**
 * What a shape made of flat pieces is made from: a path with pieces along it,
 * a stack of rings with cloth between them, or a few plain blocks.
 *
 * A recipe is an object, or its JSON; what a Model keeps is that packed
 * (`recipePack.ts`), short enough to send to everybody. Its numbers are
 * rounded before anything is drawn from them, so a preview, the place and a
 * recipe read back all start from the same ones. `readRecipe` takes anything
 * at all and answers a recipe the geometry can use, or why there is none.
 */

import { NEWER, readText } from "./recipePack.js";

/** A recipe's version: raised when an older Roswaal could not read a newer one's. */
export const RECIPE_VERSION = 1;

/** A point or a way: X, Y, Z. */
export type Vec = [number, number, number];

/** A colour along a shape: at `t`, 0 to 1, `c`, "#rrggbb". */
export interface ColourStop {
	t: number;
	c: string;
}

/** A number along a shape: `v` at `t`, each piece straying up to `e` either way. */
export interface CurveStop {
	t: number;
	v: number;
	e?: number;
}

export interface PathCurves {
	/** Studs, in place of w0, w1 and w2. */
	width?: CurveStop[];
	/** Degrees at that point of the line, in place of `twist` and `wavy`. */
	twist?: CurveStop[];
	tip?: CurveStop[];
	thick?: CurveStop[];
}

export interface RingsCurves {
	/** Times the outline's own size at that height. */
	width?: CurveStop[];
	/** Degrees at that height, in place of `turn`. */
	twist?: CurveStop[];
	tip?: CurveStop[];
	thick?: CurveStop[];
	/** How far every second point is drawn in at that height, in place of `fold`. */
	fold?: CurveStop[];
}

/** Where a shape is: its own space's origin, its three axes and the point it turns about, that in its own space. */
export interface Placed {
	o?: Vec;
	r?: [Vec, Vec, Vec];
	piv?: Vec;
	/** How many times as large it was made since its pieces were laid out: they are laid out as they were then (`writeShape`). */
	grain?: number;
	/** Which way of making its pieces it is made with, of those there have been for its kind (`WAYS`); left out for the first. */
	made?: number;
	/** What a path drawn on it names it by, where they are made together. */
	id?: string;
	/** The name of the brush it was drawn with, for people: nothing is looked up by it. */
	brush?: string;
	/** The camera it was made from: see `seen.ts`. Nothing is made by it. */
	seen?: Seen;
}
/** Where an eye was and what it looked at, in a shape's own space, and how much it saw from top to bottom, in degrees, where that was not 70. */
export type Seen = [
	x: number,
	y: number,
	z: number,
	atX: number,
	atY: number,
	atZ: number,
	fov?: number,
];
/** One that is no camera is none: no shape is refused for it. */
function seenIn(from: unknown): Seen | null {
	if (!Array.isArray(from) || from.length < 6 || from.length > 7) return null;
	if (!from.every((v) => typeof v === "number" && Math.abs(v) < 1e6)) return null;
	const seen = from.map((v) => Math.round(v * 100) / 100 || 0) as Seen;
	const [fov] = seen.slice(6);
	if (fov !== undefined && !(fov >= 1 && fov < 179)) return null;
	return seen.slice(0, 3).some((v, i) => v !== seen[i + 3]) ? seen : null;
}

/**
 * A spot on the surface of a shape, by where on what it is made from it is
 * rather than by where in the world, so that it is the same spot when that is
 * changed. `surface.ts` makes and reads them; to all else they are closed.
 */
export interface SurfaceAddress {
	on: FlowShape["type"];
	/** Which part of it: a lock and a strand of that, or a block and a side of that. */
	part?: [number, number];
	/**
	 * How far along or down, in the points or rings it is drawn from: 2.5 is
	 * half way from the third to the fourth. Not by length, which would have a
	 * change at one end of a line move what is at the other.
	 */
	v: number;
	/** How many of those there were, and how far along it was of the whole: for when there are more of them, or fewer. */
	of: number;
	h: number;
	/** How far across or round, 0 to 1, and which side: 1 the outside. */
	u: number;
	side: 1 | -1;
}

/** Where something is, and its X, Y and Z axes there. */
export interface Frame {
	o: Vec;
	r: [Vec, Vec, Vec];
}

/** What a path lies on: a shape's `id`, and for each of its points a spot there and how it stood off that. */
export interface LiesOn {
	shape: string;
	at: { address: SurfaceAddress; off: Frame }[];
}

export interface PathPoint {
	p: Vec;
	/** The way its pieces face here. */
	n?: Vec;
	/** The line turns a corner here. */
	sharp?: boolean;
	/** Somebody put it here to change the line by, though that goes on as it would without. */
	put?: true;
	/** Times the width here, as a pencil was pressed or it was pulled wider, and how far that leaned, 0 to 1. */
	w?: number;
	t?: number;
	/** Its own turn about the line, and its own tip, in degrees more than the style's; and times the thickness. */
	roll?: number;
	lean?: number;
	thick?: number;
	/** Times a piece's length here, so how close they lie; and how far along the colours it is, in place of along the line. */
	piece?: number;
	hue?: number;
	/** How far the edges of a flat ribbon come down here from its middle, more than the style's: of its width. */
	bow?: number;
	/** What the pen said here, 0 to 1 each, or -1 for what it did not: its pressure, its tilt and its speed. For another brush to go by. */
	pen?: Vec;
}

/** How a line comes to one of its ends. */
export interface TaperEnd {
	/** How far in from the end it goes: of the line's length, or in studs. */
	long: number;
	studs?: true;
	/** 0 fine, a half round, 1 blunt. */
	shape: number;
}
/** Both of them; the end as the start where it has none of its own, its width and thickness too. */
export interface Taper {
	start: TaperEnd;
	end?: TaperEnd;
}

/** How far each piece strays from what the style says; none where left out. */
export interface Strays {
	/** Up to this much larger or smaller, of its size. */
	size?: number;
	/** Up to so many degrees round, lying as it does; a square rope's about the line. */
	turn?: number;
	/** Up to this much to either side, of its width. */
	place?: number;
	/** Up to this much to either side of the line, of its width, that itself going there: a crack, or lightning. */
	wander?: number;
	/** Strands that part, or lie abreast, stop short of the end by up to this much of the line. A third where left out, and nothing where abreast. */
	ends?: number;
	/** 0 for the colour it has, 1 for one far lighter or darker and from elsewhere along the colours. */
	colour?: number;
}

export const PATH_PIECES = ["plate", "rope", "scale", "round", "bead", "fin"] as const;
export type PathPieceKind = (typeof PATH_PIECES)[number];

/** A part of a tip as a plain piece, in the tip's own space: 0 a block, 1 a wedge, 2 a cylinder, 3 a ball. */
export interface TipPart {
	g?: 0 | 1 | 2 | 3;
	p: Vec;
	/** Its axes, where it is turned in the tip. */
	r?: [Vec, Vec, Vec];
	s: Vec;
	c: string;
	/** It is something else, and this is only the box of it. */
	box?: true;
	/** Where its copy stands above what the line lies on, it reaches down to that. A block or a cylinder. */
	down?: true;
}
/** A part or a Model that copies are made of, from the middle of its box. */
export interface Tip {
	name: string;
	size: Vec;
	parts: TipPart[];
	/** How often it comes, next to the others, where they come by chance. 1 where left out. */
	often?: number;
}
export const TIP_UPS = ["y", "-y", "x", "-x", "z", "-z"] as const;
export type TipUp = (typeof TIP_UPS)[number];
export interface Tips {
	/** One or several, and whether they come in turn or by chance. */
	list: Tip[];
	order?: "turn" | "chance";
	/** Whole, set evenly along the line, or each made as long as its place. */
	fit?: "whole" | "stretch";
	/** What is left between two, of a copy's own length; they overlap where it is below 0. */
	gap?: number;
	/** Which of its axes goes out of the surface, and how many degrees it is turned about that. */
	up?: TipUp;
	turn?: number;
	/** What of it is on the line: its foot, its middle or its head. */
	at?: "foot" | "middle" | "head";
	/** It keeps upright however the line slopes. */
	upright?: true;
	/** How much higher than the last each stands at least, in studs, from the line's lower end: steps. Round a loop there is none. */
	rise?: number;
	/** They are made of the parts they were taken from, materials, meshes and all, and not of plain ones: what those are kept under. */
	real?: string;
}

export const HANG_BYS = ["each", "ends", "start"] as const;
export type HangBy = (typeof HANG_BYS)[number];
export const HANG_MOUNTS = ["rose", "hook", "knot", "bracket"] as const;
export type HangMount = (typeof HANG_MOUNTS)[number];
/** How a line is held up: what is above or beside it is looked for as it is laid (`above.ts`), and kept as `Hung`. */
export interface Hang {
	/** Each of its tips by a cord of its own, the line by both its ends, or by its start. "each" where left out. */
	by?: HangBy;
	/** A turned rose, a hook on its plate, the cord knotted round what it is on, or a bracket. */
	mount: HangMount;
	/** The shortest a tip's cord is, and how much longer some are by chance, of that. */
	long: number;
	vary?: number;
	/** How high over a floor they hang, for a line drawn on one. */
	high: number;
	/** How far up it looks, and down for a post to stand on. */
	reach: number;
	/** Nothing being above or beside an end, that is on a post. */
	posts?: true;
	/** How thick the cord is, and how wide a mount; and the colours of the two. */
	thick: number;
	size: number;
	c: string;
	m: string;
}
export const HANG_STYLE: Hang = {
	mount: "rose",
	long: 1.2,
	high: 7.5,
	reach: 16,
	posts: true,
	thick: 0.08,
	size: 0.5,
	c: "#3a2c20",
	m: "#6b4a30",
};
export const HANG_RANGES = {
	long: [0, 100, 0.001],
	vary: [0, 1, 0.001],
	high: [0, 200, 0.001],
	reach: [0, 200, 0.001],
	thick: [0.05, 5, 0.001],
	size: [0.05, 20, 0.001],
} as const;

/** What a cord goes round: its middle there, the way along it, a way across, and how far it is through that way and the other. */
export interface Round {
	o: Vec;
	a: Vec;
	n: Vec;
	s: [number, number];
	round?: true;
}
/** Where something is held: the place on what holds it, and the way that faces. */
export interface Grip {
	p: Vec;
	n: Vec;
	/** On a cord down from there, or on a post that stands there; else right from it. */
	by?: "cord" | "post";
	round?: Round;
}
/** What holds a line up, as it was found, in the line's own space. */
export interface Hung {
	/** The places looked up from, and the way what is above each faces: none where nothing is. `under`: a beam beside it comes so much further down, and what hangs there is under that. */
	tops?: { p: Vec; n?: Vec; under?: number }[];
	/** They are a row (`row.ts`): evenly apart, this many times their style's gap, their tops on the line and cords as long as that takes. */
	even?: number;
	/** Of `of` in the row, those left out: there is no room for them where it comes back on itself. */
	gone?: { of: number; at: number[] };
	start?: Grip;
	end?: Grip;
	/** Where between its ends it lies on something: `e`, `at` of its way along. `own`: at a corner that somebody put there, which stays one. */
	ties?: (Grip & { e: Vec; at: number; own?: true })[];
}

export const LINE_LIES = ["free", "on", "over"] as const;
export type LineLie = (typeof LINE_LIES)[number];

export interface PathStyle {
	/** A piece's length in studs, and how much of it the next covers. */
	piece: number;
	overlap: number;
	/** The width at the start, along the middle and at the end. */
	w0: number;
	w1: number;
	w2: number;
	/** How it goes from the middle to each end. In thirds where left out. */
	taper?: Taper;
	/** The thickness at the start and at the end; `thick` where left out. */
	thick0?: number;
	thick2?: number;
	/** Degrees from start to end; `wavy`, to and fro instead. */
	twist: number;
	wavy: boolean;
	tip: number;
	thick: number;
	/** Strands that part, how far they fan out, and how much they curl. */
	locks: number;
	spread: number;
	curl: number;
	/** Strands laid round each other, and how many times in ten studs. 1 and 2 where left out. */
	strands?: number;
	wind?: number;
	/** One strand winds round the line, so far out, of its width: `wind` times in ten studs. `level`: only to and fro along what it lies on. */
	coil?: number;
	level?: true;
	/** The strands of `locks` lie side by side all along, `spread` from the first to the last. */
	abreast?: true;
	/** It hangs between its ends, and between its sharp corners: how far down in the middle, of how far apart those are. */
	sag?: number;
	/** Studs it is moved across the line and out of what that lies on. */
	shift?: [across: number, out: number];
	/** Straight up, that, however the ground slopes: a rail between posts that stand. */
	upright?: true;
	/** What is upright of it, and of all laid along with it, stands square to the line instead, and turns as that bends. Never in what is laid along with another. */
	follow?: true;
	/** Laid along the same line as well, each a style of its own: a cord with what hangs from it. */
	also?: PathStyle[];
	/** Flat plates, a square rope, scales, cylinders, balls that touch, or wedges standing on the line. */
	shape: PathPieceKind;
	/** Gaps between plates are closed. */
	close: boolean;
	/** How much is seen through it: 0 none, 1 all. */
	transparency?: number;
	c1: string;
	c2: string;
	/** In place of c1 and c2. */
	colours?: ColourStop[];
	/** The colours go from one strand or lock to the next, not along the line. */
	across?: true;
	strays?: Strays;
	/** Copies of these are laid along the line, in place of `shape`. As wide as they are where `w1` is that. */
	tips?: Tips;
	/** How far the edges of a ribbon of plates come down from its middle, of its width; up, where below 0. */
	bow?: number;
	/** It hangs from what is above or beside it. */
	hang?: Hang;
	/** How it meets what is under it: lying on it, keeping `off` studs over it, or in the air. "free" where left out. */
	lie?: LineLie;
	off?: number;
	curves?: PathCurves;
}

/** Strands laid by themselves. They count as long as the line is about as it was then. */
export interface Parted {
	/** How many points the line had, and how long it was. */
	of: number;
	long: number;
	/** For each strand, five numbers a place: how far along the line, 0 to 1, studs across, out of and along it, and degrees turned. */
	strands: number[][];
}

export interface PathShape extends Placed {
	type: "path";
	pts: PathPoint[];
	/** Its end runs on into its start. For three points or more. */
	closed?: boolean;
	/** It is no line: each of its points is a patch of its brush by itself (`dabs.ts`). One is enough. */
	dabs?: true;
	/** The way its pieces face as it starts, where its points do not say. */
	face: Vec;
	/** Which of the many ways its chances may fall it has. 0 where left out. */
	seed?: number;
	/** Where its strands that part lie on what is under them, seen from the line: `partings.ts` makes it. */
	parted?: Parted;
	/** What holds it up, where its style has it hang. */
	hung?: Hung;
	on?: LiesOn;
	s: PathStyle;
}

export const OUTLINE_KINDS = [
	"round",
	"square",
	"polygon",
	"star",
	"flower",
	"leaf",
	"heart",
	"own",
] as const;
export type OutlineKind = (typeof OUTLINE_KINDS)[number];

/** A point of an outline, about 1 across from the middle to the edge. */
export interface OutlinePoint {
	x: number;
	z: number;
	sharp?: boolean;
}

export interface Outline {
	kind: OutlineKind;
	/** Degrees round. */
	rot?: number;
	/** How round a square's corners are; how many points a polygon, star or flower has, and how far in it goes between. */
	corner?: number;
	points?: number;
	inner?: number;
	/** One drawn by hand, and which of its points is its front. */
	pts?: OutlinePoint[];
	front?: number;
}

export interface Ring {
	y: number;
	rx: number;
	rz: number;
	x: number;
	z: number;
	/** Degrees it is turned about its own middle, the cloth with it, and tilted out of level: about X and about Z at once. */
	turn?: number;
	tilt?: [number, number];
	/** The cloth creases here. */
	sharp?: boolean;
	o?: Outline;
}

export interface RingsStyle {
	/** Folds round it, and how deep. */
	sides: number;
	fold: number;
	rows: number;
	/** Degrees from top to foot, most of it low down. */
	turn: number;
	overlap: number;
	tip: number;
	thick: number;
	skin: "plates" | "fitted" | "loose";
	close: boolean;
	transparency?: number;
	c1: string;
	c2: string;
	colours?: ColourStop[];
	curves?: RingsCurves;
}

export interface RingsShape extends Placed {
	type: "rings";
	rings: Ring[];
	s: RingsStyle;
}

export interface PlainBlock {
	p: Vec;
	s: Vec;
	c: string;
	/** Degrees about X. */
	a?: number;
}

export interface BlocksShape extends Placed {
	type: "blocks";
	blocks: PlainBlock[];
}

/** A line water is drawn along, or the points it starts from. */
export interface WaterPoint {
	p: Vec;
	sharp?: boolean;
}

/** What each kind of water has: its colours, how thick its skin is, and how clear. */
interface WaterLook {
	/** From its foot, its start or its trough, to its lip, its landing or its crest. */
	c1: string;
	c2: string;
	colours?: ColourStop[];
	foam: string;
	thick: number;
	/** 0 not at all, 1 altogether. */
	transparency?: number;
	/** How finely it is cut, from few pieces at 0 to many at 1. It is the same water either way. `DETAIL` where it does not say. */
	detail?: number;
}

export interface WaveCurves {
	high?: CurveStop[];
	base?: CurveStop[];
	lean?: CurveStop[];
	curl?: CurveStop[];
	hollow?: CurveStop[];
	lip?: CurveStop[];
}

export interface WaveStyle extends WaterLook {
	/** Its height, how far through it is at its foot, and where over that its crest stands: 0 the back, 1 the front. */
	high: number;
	base: number;
	lean: number;
	/** Degrees its lip has turned over, how deep it is scooped out in front, and how thick the lip is. */
	curl: number;
	hollow: number;
	lip: number;
	/** The side it breaks to, seen the way its line was drawn. */
	breaks: "left" | "right";
	/** How much of its length it rises out of the water over, at each end: 0 cuts it off. Not where its height has a curve. */
	ends: number;
	/** A piece's length along it, and how many there are from its foot to its lip. */
	piece: number;
	rows: number;
	/** Where foam begins, from its foot to its lip: 1 has none. */
	foamAt: number;
	/** Claws of foam along its lip: how many, how long, how far they hook, and how unlike they are. */
	claws: number;
	claw: number;
	hook: number;
	vary: number;
	/** Light lines along each side, and loose drops. */
	lines: number;
	drops: number;
	/** How many more waves follow it, and how far apart they are, studs. None where it does not say. */
	sets?: number;
	apart?: number;
	curves?: WaveCurves;
}

export interface WaveShape extends Placed {
	type: "wave";
	/** The line its crest stands over, at the height of the water. */
	pts: WaterPoint[];
	closed?: boolean;
	s: WaveStyle;
}

export interface FallCurves {
	/** Times its width at the lip, from there to where it lands. */
	width?: CurveStop[];
	thick?: CurveStop[];
}

export interface FallStyle extends WaterLook {
	/** How wide it is, where it starts from one point; a line it starts from says itself. */
	width: number;
	/** How far it falls. */
	drop: number;
	/** How fast it leaves: this many studs out by the time it is as many down. */
	speed: number;
	/** Times its width it is as it lands. */
	spread: number;
	/** Strands it parts in, how far they part, of their own width, and how uneven they are. */
	strands: number;
	part: number;
	vary: number;
	/** How far each strand stands forward of its edges, of its width. */
	fold: number;
	/** Studs of it that lie on the edge before it goes over. */
	run: number;
	rows: number;
	/** Where it turns to foam, from its lip to where it lands: 1 for never. */
	foamAt: number;
	/** Splashes thrown up round where it lands, how high, and rings of ripples. */
	splash: number;
	leap: number;
	ripples: number;
	curves?: FallCurves;
}

export interface FallShape extends Placed {
	type: "fall";
	/** The edge it goes over, or one point. */
	pts: WaterPoint[];
	/** The way it goes over the edge. Level: what it has up or down is left out. */
	way: Vec;
	s: FallStyle;
}

export interface RipplesStyle extends WaterLook {
	/** How many rings, how far the first is out and how far each is from the last. */
	rings: number;
	first: number;
	gap: number;
	/** How wide a ring's line is, and of that how much the last has left. */
	width: number;
	thin: number;
	/** How much of a ring is broken off, and how uneven it all is. */
	broken: number;
	vary: number;
	/** A piece's length along a ring. */
	piece: number;
	/** Degrees a wake opens out to each side. */
	open: number;
}

export interface RipplesShape extends Placed {
	type: "ripples";
	/** One point they are round, a closed line they follow, or the way a boat came: then they are its wake, the boat at the last. */
	pts: WaterPoint[];
	closed?: boolean;
	s: RipplesStyle;
}

export interface SwellStyle extends WaterLook {
	/** How high its waves stand over its middle, how far apart, and the way they go, in degrees round from Z. */
	high: number;
	long: number;
	way: number;
	/** How peaked its crests are, and how much smaller waves cross them. */
	sharp: number;
	vary: number;
	/** A facet's size. */
	piece: number;
	/** Where foam begins, from its troughs to its crests: 1 for none. */
	foamAt: number;
}

export interface SwellShape extends Placed {
	type: "swell";
	/** Its edge: an outline, and how far that is each way. */
	rx: number;
	rz: number;
	edge?: Outline;
	s: SwellStyle;
}

/** Every kind of foam: `sea/foam.ts` says what each is. */
export const FOAM_KINDS = [
	"edge",
	"rings",
	"bubbles",
	"cells",
	"patch",
	"corner",
	"arcs",
	"streaks",
	"crescents",
	"scallops",
	"fingers",
	"swirl",
	"dots",
	"trail",
	"sparkles",
	"splash",
	"lace",
	"currents",
] as const;
export type FoamKind = (typeof FOAM_KINDS)[number];

/** `foam` is its colour, `c2` that of its shaded side, and `c1` of the water seen in it, or of its outline. */
export interface FoamStyle extends WaterLook {
	kind: FoamKind;
	/** About half as wide as one large round of it, studs: all of it goes by that. */
	size: number;
	/** How far it spreads from where it was drawn, and how much of it there is, of what is usual. */
	spread: number;
	much: number;
	/** How unlike its parts are. */
	vary: number;
	/** How far it stands out of the water: 0 lies flat on it. */
	raised: number;
	/** The side of its line it goes to, seen the way that was drawn. */
	side: "left" | "right";
}

export interface FoamShape extends Placed {
	type: "foam";
	/** The line it lies along, or where it lies and which way from there. */
	pts: WaterPoint[];
	closed?: boolean;
	/** Which of the ways chance falls: no two strokes are alike. */
	seed?: number;
	s: FoamStyle;
}

/** Water that is no single wave: `sea/seas.ts` says what each is. */
export const SEA_KINDS = [
	"chop",
	"spray",
	"wash",
	"burst",
	"whirl",
	"ribbon",
	"paper",
	"scales",
] as const;
export type SeaKind = (typeof SEA_KINDS)[number];

export interface SeaStyle extends WaterLook {
	kind: SeaKind;
	/** The one size all of it goes by, studs: how high, how far or how wide it is, by its kind. */
	size: number;
	/** As foam's. */
	spread: number;
	much: number;
	vary: number;
	/** How much a beach it runs up climbs, for each stud in. */
	rise: number;
	side: "left" | "right";
}

export interface SeaShape extends Placed {
	type: "sea";
	pts: WaterPoint[];
	seed?: number;
	s: SeaStyle;
}

export type WaterShape = WaveShape | FallShape | RipplesShape | SwellShape | FoamShape | SeaShape;
export type FlowShape = PathShape | RingsShape | BlocksShape | WaterShape;

/** What each kind is called: in the place, "Path 1", and in what an undo says. */
export const SHAPE_NAMES: Readonly<Record<FlowShape["type"], string>> = {
	path: "Path",
	rings: "Rings",
	blocks: "Blocks",
	wave: "Wave",
	fall: "Fall",
	ripples: "Ripples",
	swell: "Swell",
	foam: "Foam",
	sea: "Water",
};

/** What `f` is called: by its brush, where it says one. */
export const shapeName = (f: FlowShape): string => f.brush || SHAPE_NAMES[f.type];

/** A path as one starts, and a stack of rings. */
export const PATH_STYLE: PathStyle = {
	piece: 1.5,
	overlap: 0.28,
	w0: 1.1,
	w1: 1.7,
	w2: 0.4,
	twist: 0,
	wavy: false,
	tip: 4,
	thick: 0.28,
	locks: 1,
	spread: 3,
	curl: 0,
	shape: "plate",
	close: true,
	c1: "#e9e4d8",
	c2: "#4f8ea3",
};
export const RINGS_STYLE: RingsStyle = {
	sides: 11,
	rows: 9,
	fold: 0.14,
	turn: 38,
	overlap: 0.12,
	tip: 4,
	thick: 0.3,
	skin: "plates",
	close: true,
	c1: "#ece7db",
	c2: "#2f6f88",
};

/** Studs a line that keeps over things is off them, where a recipe does not say. */
export const OFF = 1;

/** Turns in ten studs of strands laid round each other, where a recipe does not say. */
export const WIND = 2;

/** How finely water is cut where a recipe does not say. Never changed: recipes that leave it out go by it. */
export const DETAIL = 0.4;
/** How many times as finely as its own numbers say a fall, ripples or swell is cut: once where nothing is said. */
export const finer = ({ detail = DETAIL }: { detail?: number }): number => 4 ** (detail - DETAIL);
/** Kinds whose `detail` says how finely they are cut. Of falls, ripples and swell it is beside their own numbers for that, which hold where it says nothing. */
export const DETAILED = ["wave", "fall", "ripples", "swell", "foam", "sea"] as const;
/** Whether `f` is one of them: a wave made in the older way has other numbers for it. */
export const hasDetail = (f: FlowShape): f is WaterShape =>
	DETAILED.some((type) => type === f.type) && (f.type !== "wave" || (f.made ?? 1) > 1);

/** A wave as one starts. */
export const WAVE_STYLE: WaveStyle = {
	high: 10,
	base: 12,
	lean: 0.6,
	curl: 200,
	hollow: 0.6,
	lip: 1.1,
	breaks: "right",
	ends: 0.4,
	piece: 2.2,
	rows: 8,
	thick: 0.3,
	foamAt: 0.82,
	claws: 14,
	claw: 2.6,
	hook: 80,
	vary: 0.6,
	lines: 3,
	drops: 6,
	c1: "#1a3e54",
	c2: "#80bac8",
	foam: "#ecf4f2",
};

/** Water falling as it starts, ripples, and a patch of swell. */
export const FALL_STYLE: FallStyle = {
	width: 4,
	drop: 20,
	speed: 1.6,
	spread: 1.3,
	strands: 4,
	part: 0.5,
	vary: 0.6,
	fold: 0.3,
	run: 1,
	rows: 12,
	thick: 0.3,
	foamAt: 0.75,
	splash: 10,
	leap: 2.4,
	ripples: 2,
	c1: "#80bac8",
	c2: "#cfe4e4",
	foam: "#ecf4f2",
};
export const SEA_STYLE: SeaStyle = {
	kind: "chop",
	size: 3,
	spread: 1,
	much: 1,
	vary: 0.6,
	rise: 0.12,
	thick: 0.12,
	side: "right",
	c1: "#1d4a5b",
	c2: "#a9dad6",
	foam: "#f0f7f5",
};
export const FOAM_STYLE: FoamStyle = {
	kind: "edge",
	size: 1.6,
	spread: 1,
	much: 1,
	vary: 0.6,
	raised: 0,
	thick: 0.1,
	side: "right",
	c1: "#2c6675",
	c2: "#bfe6ea",
	foam: "#f4fcfa",
};
export const RIPPLES_STYLE: RipplesStyle = {
	rings: 3,
	first: 3,
	gap: 2.4,
	width: 0.5,
	thin: 0.45,
	broken: 0.35,
	vary: 0.6,
	piece: 1.6,
	open: 19,
	thick: 0.2,
	c1: "#dcebea",
	c2: "#8fc3cf",
	foam: "#ecf4f2",
};
export const SWELL_STYLE: SwellStyle = {
	high: 1.2,
	long: 9,
	way: 20,
	sharp: 0.5,
	vary: 0.5,
	piece: 2.4,
	thick: 0.3,
	foamAt: 0.9,
	c1: "#1a3e54",
	c2: "#5fa3b8",
	foam: "#ecf4f2",
};

/** The least and the most of each number, and the step it is rounded to. */
type Range = readonly [least: number, most: number, step: number];
const STUDS = 0.001;
const SHARE = 0.0001;
const DEGREES = 0.01;
/** Any place in a shape's own space, and in the world. */
const PLACE: Range = [-100_000, 100_000, STUDS];
const AXIS: Range = [-1, 1, 1e-7];
const T: Range = [0, 1, SHARE];

/** Degrees round, and degrees out of true. */
const SPIN: Range = [-3600, 3600, DEGREES];
const LEAN: Range = [-80, 80, DEGREES];

/** A ribbon's bend across, of its width. */
const BOW: Range = [-0.5, 0.5, STUDS];

/** How many of each thing a recipe holds. */
export const FLOW_COUNTS = {
	points: [2, 256],
	rings: [2, 64],
	outline: [3, 64],
	blocks: [1, 256],
	stops: [2, 20],
	tips: [1, 8],
	tipParts: [1, 64],
	also: [1, 4],
	tops: [1, 400],
	ties: [1, 64],
} as const satisfies Record<string, readonly [number, number]>;

export const PATH_RANGES = {
	piece: [0.05, 200, STUDS],
	overlap: [0, 0.9, SHARE],
	w0: [0.01, 200, STUDS],
	w1: [0.01, 200, STUDS],
	w2: [0.01, 200, STUDS],
	twist: [-3600, 3600, DEGREES],
	tip: [-80, 80, DEGREES],
	thick: [0.05, 100, STUDS],
	locks: [1, 16, 1],
	spread: [0, 200, STUDS],
	curl: [0, 10, SHARE],
} as const satisfies Record<string, Range>;

/** Those of a path that may be left out. */
const ROPE_RANGES = {
	strands: [1, 6, 1],
	wind: [-20, 20, SHARE],
} as const satisfies Record<string, Range>;

export const RINGS_RANGES = {
	sides: [2, 64, 1],
	rows: [1, 128, 1],
	fold: [0, 0.95, SHARE],
	turn: [-3600, 3600, DEGREES],
	overlap: [0, 0.9, SHARE],
	tip: [-80, 80, DEGREES],
	thick: [0.05, 100, STUDS],
} as const satisfies Record<string, Range>;

export const PATH_CURVES = {
	width: [0.01, 200, STUDS],
	twist: [-3600, 3600, DEGREES],
	tip: [-80, 80, DEGREES],
	thick: [0.05, 100, STUDS],
} as const satisfies Record<keyof PathCurves, Range>;

export const RINGS_CURVES = {
	width: [0, 10, SHARE],
	twist: [-3600, 3600, DEGREES],
	tip: [-80, 80, DEGREES],
	thick: [0.05, 100, STUDS],
	fold: [0, 0.5, SHARE],
} as const satisfies Record<keyof RingsCurves, Range>;

/** The most each may stray. */
export const STRAY_RANGES = {
	size: [0, 0.9, SHARE],
	turn: [0, 180, DEGREES],
	place: [0, 3, SHARE],
	wander: [0, 5, SHARE],
	ends: [0, 0.9, SHARE],
	colour: [0, 1, SHARE],
} as const satisfies Record<keyof Strays, Range>;
/** One more than the highest seed. */
export const SEEDS = 10_000;

const OUTLINE_RANGES = {
	rot: [-360, 360, DEGREES],
	corner: [0, 0.95, SHARE],
	points: [3, 24, 1],
	inner: [0.05, 1, SHARE],
} as const satisfies Record<string, Range>;

/** With a step of its own, so that it is no length. */
const GRAIN: Range = [0.01, 100, 1e-6];

/** Why a recipe is refused; caught by `readRecipe` alone. */
class Refused extends Error {}
const refuse = (why: string): never => {
	throw new Refused(why);
};

type Loose = Record<string, unknown>;

/** The grain of the recipe being read, 1 but while one with another is. */
let grain = 1;

/** `v` to the nearest `step`, inside the range, never -0. Written so that a thousandth is a thousandth. */
function fit(v: number, range: Range): number {
	const [least, most, step] = range;
	let per = Math.round(1 / step);
	if (grain === 1 || (step !== STUDS && range !== PATH_RANGES.curl))
		return Math.min(most, Math.max(least, Math.round(v * per) / per)) || 0;
	// A length of a shape made larger or smaller since may be that much more or less, and of a smaller one is finer.
	const [less, more] = [Math.min(1, grain), Math.max(1, grain)];
	if (grain < 1) per *= 10;
	const low = least * (least < 0 ? more : less);
	return Math.min(most * more, Math.max(low, Math.round(v * per) / per)) || 0;
}

const number = (v: unknown, range: Range, what: string): number =>
	typeof v === "number" && Number.isFinite(v) ? fit(v, range) : refuse(`${what} is not a number`);

const object = (v: unknown, what: string): Loose =>
	typeof v === "object" && v !== null && !Array.isArray(v)
		? (v as Loose)
		: refuse(`${what} is missing`);

function list(v: unknown, [least, most]: readonly [number, number], what: string): unknown[] {
	if (!Array.isArray(v)) return refuse(`${what} are missing`);
	if (v.length < least || v.length > most)
		return refuse(`${what} are ${least} to ${most}, and there are ${v.length}`);
	return v;
}

function vec(v: unknown, range: Range, what: string): Vec {
	if (!Array.isArray(v) || v.length !== 3) return refuse(`${what} is not three numbers`);
	return [number(v[0], range, what), number(v[1], range, what), number(v[2], range, what)];
}

const colour = (v: unknown, what: string): string =>
	typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v)
		? v.toLowerCase()
		: refuse(`${what} is not a colour`);

const oneOf = <K extends string>(v: unknown, kinds: readonly K[], what: string): K =>
	kinds.includes(v as K) ? (v as K) : refuse(`${what} is not one Roswaal knows`);

const flag = (v: unknown, otherwise: boolean, what: string): boolean =>
	v === undefined ? otherwise : typeof v === "boolean" ? v : refuse(`${what} is not yes or no`);

const ID = /^[A-Za-z0-9_-]{1,40}$/;
const idOf = (v: unknown, what: string): string =>
	typeof v === "string" && ID.test(v) ? v : refuse(`${what} is not a name`);

const FINE = 1e-6;

/** A spot on a shape, or a refusal. Its numbers are kept finer than any other, as what stands on it is put back by them. */
function addressIn(v: unknown): SurfaceAddress {
	const from = object(v, "A spot");
	const part = from.part;
	const whole: Range = [0, 100_000, 1];
	return {
		on: oneOf(from.on, SHAPE_TYPES, "A spot's shape"),
		...(Array.isArray(part)
			? {
					part: [number(part[0], whole, "A spot"), number(part[1], whole, "A spot")] as [
						number,
						number,
					],
				}
			: {}),
		v: number(from.v, [0, 1000, FINE], "A spot"),
		of: number(from.of, [0, 1000, 1], "A spot"),
		h: number(from.h, [0, 1, FINE], "A spot"),
		u: number(from.u, [0, 1, FINE], "A spot"),
		side: from.side === -1 ? -1 : 1,
	};
}

/** `v` read as an address, or null where it is not one. */
export function readAddress(v: unknown): SurfaceAddress | null {
	try {
		return addressIn(v);
	} catch (e) {
		if (e instanceof Refused) return null;
		throw e;
	}
}

function liesOn(v: unknown, points: number): LiesOn {
	const from = object(v, "What it lies on");
	return {
		shape: idOf(from.shape, "What it lies on"),
		at: list(from.at, [points, points], "The spots it lies on").map((one) => {
			const spot = object(one, "A spot");
			const off = object(spot.off, "A spot");
			return {
				address: addressIn(spot.address),
				off: { o: vec(off.o, [PLACE[0], PLACE[1], 1e-4], "A spot"), r: axesOf(off.r) },
			};
		}),
	};
}

/** Whether stops run from 0 to 1 in order. */
function inOrder<S extends { t: number }>(stops: S[], what: string): S[] {
	if (stops[0].t !== 0 || stops[stops.length - 1].t !== 1)
		return refuse(`${what} do not run from 0 to 1`);
	for (let i = 1; i < stops.length; i++)
		if (stops[i].t < stops[i - 1].t) return refuse(`${what} are not in order`);
	return stops;
}

const coloursOf = (v: unknown): ColourStop[] =>
	inOrder(
		list(v, FLOW_COUNTS.stops, "Colours").map((one) => {
			const stop = object(one, "A colour");
			return { t: number(stop.t, T, "A colour's place"), c: colour(stop.c, "A colour") };
		}),
		"Colours",
	);

function curvesOf<K extends string>(
	v: unknown,
	ranges: Readonly<Record<K, Range>>,
): { [P in K]?: CurveStop[] } | undefined {
	const from = object(v, "Curves");
	const out: { [P in K]?: CurveStop[] } = {};
	for (const key of Object.keys(ranges) as K[]) {
		if (from[key] === undefined) continue;
		const range = ranges[key];
		const what = `The points of ${key}`;
		out[key] = inOrder(
			list(from[key], FLOW_COUNTS.stops, what).map((one) => {
				const stop = object(one, `A point of ${key}`);
				const e =
					stop.e === undefined
						? 0
						: number(stop.e, [0, range[1] - range[0], range[2]], `The spread of ${key}`);
				return {
					t: number(stop.t, T, `A point of ${key}`),
					v: number(stop.v, range, `A point of ${key}`),
					...(e ? { e } : {}),
				};
			}),
			what,
		);
	}
	return Object.keys(out).length ? out : undefined;
}

/** The numbers of a style by name: `from`'s where it has one, else as one starts. */
function numbersOf<K extends string>(
	from: Loose,
	ranges: Readonly<Record<K, Range>>,
	start: Readonly<Record<NoInfer<K>, number>>,
): Record<K, number> {
	const out = {} as Record<K, number>;
	for (const key of Object.keys(ranges) as K[])
		out[key] = from[key] === undefined ? start[key] : number(from[key], ranges[key], key);
	return out;
}

/** What both styles have after their numbers. */
function dyes(s: Loose, start: { c1: string; c2: string }) {
	return {
		c1: s.c1 === undefined ? start.c1 : colour(s.c1, "The first colour"),
		c2: s.c2 === undefined ? start.c2 : colour(s.c2, "The last colour"),
		...(s.colours === undefined ? {} : { colours: coloursOf(s.colours) }),
	};
}

function taperEndOf(v: unknown): TaperEnd {
	const from = object(v, "A taper");
	const studs = flag(from.studs, false, "A taper in studs");
	return {
		long: number(from.long, studs ? [0, 1000, STUDS] : T, "A taper's length"),
		...(studs ? { studs: true as const } : {}),
		shape: from.shape === undefined ? 0.5 : number(from.shape, T, "A taper's shape"),
	};
}

function taperOf(v: unknown): Taper {
	const from = object(v, "The tapers");
	return {
		start: taperEndOf(from.start),
		...(from.end === undefined ? {} : { end: taperEndOf(from.end) }),
	};
}

function straysOf(v: unknown): Strays | undefined {
	const from = object(v, "Chance");
	const out: Strays = {};
	for (const key of Object.keys(STRAY_RANGES) as (keyof Strays)[]) {
		const most =
			from[key] === undefined ? 0 : number(from[key], STRAY_RANGES[key], `Chance in ${key}`);
		if (most) out[key] = most;
	}
	return Object.keys(out).length ? out : undefined;
}

/** Text as it is, without what would hide some of it, and short. */
const nameOf = (v: unknown, otherwise: string): string =>
	(typeof v === "string"
		? [...v.replace(/\p{Cc}|[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/gu, "").trim()]
				.slice(0, 80)
				.join("")
		: "") || otherwise;

function tipOf(v: unknown): Tip {
	const from = object(v, "A tip");
	const size: Range = [0.01, 2048, STUDS];
	const often =
		from.often === undefined ? 1 : number(from.often, [0, 100, SHARE], "How often it is");
	return {
		name: nameOf(from.name, "Part"),
		size: vec(from.size, size, "A tip's size"),
		parts: list(from.parts, FLOW_COUNTS.tipParts, "A tip's parts").map((one) => {
			const q = object(one, "A tip's part");
			const g = q.g === undefined ? 0 : number(q.g, [0, 3, 1], "A tip's part");
			const r = q.r === undefined ? undefined : axesOf(q.r);
			return {
				...(g ? { g: g as TipPart["g"] } : {}),
				p: vec(q.p, [-2048, 2048, STUDS], "A tip's part"),
				...(r && !isStill(r) ? { r } : {}),
				s: vec(q.s, size, "A tip's part"),
				c: colour(q.c, "A tip's colour"),
				...(flag(q.box, false, "A tip's part") ? { box: true as const } : {}),
				...(flag(q.down, false, "A tip's part") ? { down: true as const } : {}),
			};
		}),
		...(often === 1 ? {} : { often }),
	};
}

function tipsOf(v: unknown): Tips {
	const from = object(v, "Tips");
	const order = oneOf(from.order ?? "turn", ["turn", "chance"], "The order of tips");
	const fitted = oneOf(from.fit ?? "whole", ["whole", "stretch"], "How tips fit");
	const gap = from.gap === undefined ? 0 : number(from.gap, [-0.9, 50, SHARE], "The gap of tips");
	const up = oneOf(from.up ?? "y", TIP_UPS, "The way a tip is up");
	const turn =
		from.turn === undefined ? 0 : number(from.turn, [-360, 360, DEGREES], "A tip's turn");
	const at = oneOf(from.at ?? "foot", ["foot", "middle", "head"], "Where a tip is held");
	const rise = from.rise === undefined ? 0 : number(from.rise, [0, 50, STUDS], "How steps rise");
	return {
		list: list(from.list, FLOW_COUNTS.tips, "Tips").map(tipOf),
		...(order === "turn" ? {} : { order }),
		...(fitted === "whole" ? {} : { fit: fitted }),
		...(gap ? { gap } : {}),
		...(up === "y" ? {} : { up }),
		...(turn ? { turn } : {}),
		...(at === "foot" ? {} : { at }),
		...(flag(from.upright, false, "Upright") ? { upright: true as const } : {}),
		...(rise ? { rise } : {}),
		...(from.real === undefined ? {} : { real: idOf(from.real, "What tips are made of") }),
	};
}

function shiftOf(v: unknown): [number, number] {
	if (!Array.isArray(v) || v.length !== 2) return refuse("How far it is moved is not two numbers");
	const by: Range = [-200, 200, STUDS];
	return [number(v[0], by, "How far it is moved"), number(v[1], by, "How far it is moved")];
}

function hangOf(v: unknown): Hang {
	const from = object(v, "How it hangs");
	const by = oneOf(from.by ?? "each", HANG_BYS, "What it hangs by");
	const numbers = numbersOf(from, HANG_RANGES, { ...HANG_STYLE, vary: 0 });
	const { vary, ...sizes } = numbers;
	return {
		...(by === "each" ? {} : { by }),
		mount: oneOf(from.mount ?? HANG_STYLE.mount, HANG_MOUNTS, "What it hangs on"),
		...sizes,
		...(vary ? { vary } : {}),
		...(flag(from.posts, false, "Posts") ? { posts: true as const } : {}),
		c: colour(from.c ?? HANG_STYLE.c, "A cord's colour"),
		m: colour(from.m ?? HANG_STYLE.m, "A mount's colour"),
	};
}

function gripOf(v: unknown): Grip {
	const from = object(v, "What holds it");
	const round = from.round === undefined ? undefined : object(from.round, "What it goes round");
	const size: Range = [0, 100, STUDS];
	return {
		p: vec(from.p, PLACE, "What holds it"),
		n: vec(from.n, AXIS, "What holds it"),
		...(from.by === undefined
			? {}
			: { by: oneOf(from.by, ["cord", "post"] as const, "What holds it") }),
		...(round
			? {
					round: {
						o: vec(round.o, PLACE, "What it goes round"),
						a: vec(round.a, AXIS, "What it goes round"),
						n: vec(round.n, AXIS, "What it goes round"),
						s: list(round.s, [2, 2], "What it goes round").map((one) =>
							number(one, size, "What it goes round"),
						) as [number, number],
						...(flag(round.round, false, "What it goes round") ? { round: true as const } : {}),
					},
				}
			: {}),
	};
}
function hungOf(v: unknown): Hung {
	const from = object(v, "What holds it up");
	const tops =
		from.tops === undefined
			? undefined
			: list(from.tops, FLOW_COUNTS.tops, "What is above it").map((one) => {
					const top = object(one, "What is above it");
					return {
						p: vec(top.p, PLACE, "What is above it"),
						...(top.n === undefined ? {} : { n: vec(top.n, AXIS, "What is above it") }),
						...(top.under === undefined
							? {}
							: { under: number(top.under, [0, 200, STUDS], "What is above it") }),
					};
				});
	const gone = from.gone === undefined ? undefined : object(from.gone, "What is left out");
	const nth: Range = [0, 2000, 1];
	return {
		...(tops ? { tops } : {}),
		...(from.even === undefined ? {} : { even: number(from.even, [1, 10, 1e-6], "Its gaps") }),
		...(gone
			? {
					gone: {
						of: number(gone.of, nth, "What is left out"),
						at: list(gone.at, [1, 2000], "What is left out").map((one) =>
							number(one, nth, "What is left out"),
						),
					},
				}
			: {}),
		...(from.start === undefined ? {} : { start: gripOf(from.start) }),
		...(from.end === undefined ? {} : { end: gripOf(from.end) }),
		...(from.ties === undefined
			? {}
			: {
					ties: list(from.ties, FLOW_COUNTS.ties, "Its ties").map((one) => {
						const tie = object(one, "A tie");
						return {
							...gripOf(tie),
							e: vec(tie.e, PLACE, "A tie"),
							at: number(tie.at, T, "A tie"),
							...(flag(tie.own, false, "A tie") ? { own: true as const } : {}),
						};
					}),
				}),
	};
}

function styleIn(v: unknown): PathStyle {
	const s = object(v, "The style");
	const curves = s.curves === undefined ? undefined : curvesOf(s.curves, PATH_CURVES);
	const strands = s.strands === undefined ? 1 : number(s.strands, ROPE_RANGES.strands, "strands");
	const wind = s.wind === undefined ? WIND : number(s.wind, ROPE_RANGES.wind, "wind");
	const taper = s.taper === undefined ? undefined : taperOf(s.taper);
	const strays = s.strays === undefined ? undefined : straysOf(s.strays);
	const lie = s.lie === undefined ? "free" : oneOf(s.lie, LINE_LIES, "How it lies");
	const off = s.off === undefined ? OFF : number(s.off, [0, 100, STUDS], "How far off it is");
	const tips = s.tips === undefined ? undefined : tipsOf(s.tips);
	const bow = s.bow === undefined ? 0 : number(s.bow, BOW, "Its bend across");
	const coil = s.coil === undefined ? 0 : number(s.coil, [0, 20, SHARE], "Its coil");
	const sag = s.sag === undefined ? 0 : number(s.sag, [0, 1, SHARE], "How far it hangs");
	const shift = s.shift === undefined ? undefined : shiftOf(s.shift);
	const also =
		s.also === undefined
			? undefined
			: list(s.also, FLOW_COUNTS.also, "What goes along with it").map((one) => {
					const { also: _, hang: __, follow: ___, ...layer } = styleIn(one);
					return layer;
				});
	const hang = s.hang === undefined ? undefined : hangOf(s.hang);
	const linked = !!taper && !taper.end;
	const numbers = numbersOf(s, PATH_RANGES, PATH_STYLE);
	if (linked) numbers.w2 = numbers.w0;
	const thickAt = (v: unknown) =>
		v === undefined ? numbers.thick : number(v, PATH_RANGES.thick, "An end's thickness");
	const thick0 = thickAt(s.thick0);
	const thick2 = linked ? thick0 : thickAt(s.thick2);
	return {
		...numbers,
		...(taper ? { taper } : {}),
		...(thick0 === numbers.thick ? {} : { thick0 }),
		...(thick2 === numbers.thick ? {} : { thick2 }),
		...(strands === 1 ? {} : { strands }),
		...(wind === WIND ? {} : { wind }),
		...(coil ? { coil } : {}),
		...(coil && flag(s.level, false, "Level") ? { level: true as const } : {}),
		...(flag(s.abreast, false, "Abreast") ? { abreast: true as const } : {}),
		...(sag ? { sag } : {}),
		...(shift?.some((v) => v !== 0) ? { shift } : {}),
		...(shift && flag(s.upright, false, "Upright") ? { upright: true as const } : {}),
		...(flag(s.follow, false, "Whether it follows the line") ? { follow: true as const } : {}),
		...(also ? { also } : {}),
		wavy: flag(s.wavy, PATH_STYLE.wavy, "Wavy"),
		shape:
			s.shape === undefined ? PATH_STYLE.shape : oneOf(s.shape, PATH_PIECES, "The kind of piece"),
		close: flag(s.close, true, "Close gaps"),
		...clearness(s),
		...dyes(s, PATH_STYLE),
		...(flag(s.across, false, "Colours across") ? { across: true as const } : {}),
		...(strays ? { strays } : {}),
		...(tips ? { tips } : {}),
		...(bow ? { bow } : {}),
		...(hang ? { hang } : {}),
		...(lie === "free" ? {} : { lie }),
		...(off === OFF ? {} : { off }),
		...(curves ? { curves } : {}),
	};
}

/** `v` as a path's style, or why it is not one. */
export function readStyle(
	v: unknown,
): { style: PathStyle; problem?: undefined } | { style?: undefined; problem: string } {
	try {
		return { style: styleIn(v) };
	} catch (e) {
		if (e instanceof Refused) return { problem: e.message };
		throw e;
	}
}

function partedOf(v: unknown): Parted {
	const from = object(v, "Where its strands lie");
	return {
		of: number(from.of, [0, FLOW_COUNTS.points[1], 1], "A strand"),
		long: number(from.long, [0, 1e6, STUDS], "A strand"),
		strands: list(from.strands, [1, PATH_RANGES.locks[1]], "Strands").map((one) => {
			const words = list(one, [10, 800], "A strand's numbers");
			if (words.length % 5) return refuse("A strand's numbers are not five to a place");
			return words.map((word, i) =>
				number(word, i % 5 ? [PLACE[0], PLACE[1], 0.01] : T, "A strand"),
			);
		}),
	};
}

function pathOf(from: Loose): PathShape {
	const seed = from.seed === undefined ? 0 : number(from.seed, [0, SEEDS - 1, 1], "The seed");
	const face = from.face === undefined ? ([0, 0, 1] as Vec) : vec(from.face, AXIS, "The facing");
	const dabs = flag(from.dabs, false, "Dabs");
	const pts = list(from.pts, [dabs ? 1 : FLOW_COUNTS.points[0], FLOW_COUNTS.points[1]], "Points");
	return {
		type: "path",
		...(dabs ? { dabs: true as const } : {}),
		pts: pts.map((one) => {
			const q = object(one, "A point");
			const n = q.n === undefined ? undefined : vec(q.n, AXIS, "A point's facing");
			const w = q.w === undefined ? 1 : number(q.w, [0.01, 10, STUDS], "A point's width");
			const t = q.t === undefined ? 0 : number(q.t, [-1, 1, STUDS], "A point's lean");
			const roll = q.roll === undefined ? 0 : number(q.roll, SPIN, "A point's roll");
			const lean = q.lean === undefined ? 0 : number(q.lean, LEAN, "A point's lean");
			const thick =
				q.thick === undefined ? 1 : number(q.thick, [0.05, 20, STUDS], "A point's thickness");
			const piece =
				q.piece === undefined ? 1 : number(q.piece, [0.25, 4, STUDS], "A point's pieces");
			const bow = q.bow === undefined ? 0 : number(q.bow, BOW, "A point's bend");
			const pen = q.pen === undefined ? undefined : vec(q.pen, [-1, 1, 0.01], "A point's pen");
			const hue = q.hue === undefined ? undefined : number(q.hue, T, "A point's colour");
			return {
				p: vec(q.p, PLACE, "A point"),
				...(n?.some((x) => Math.abs(x) > 1e-3) ? { n } : {}),
				...(flag(q.sharp, false, "A corner") ? { sharp: true } : {}),
				...(flag(q.put, false, "A point") ? { put: true as const } : {}),
				...(w === 1 ? {} : { w }),
				...(t === 0 ? {} : { t }),
				...(roll ? { roll } : {}),
				...(lean ? { lean } : {}),
				...(thick === 1 ? {} : { thick }),
				...(piece === 1 ? {} : { piece }),
				...(hue === undefined ? {} : { hue }),
				...(bow ? { bow } : {}),
				...(pen ? { pen } : {}),
			};
		}),
		...(flag(from.closed, false, "Closed") && !dabs ? { closed: true } : {}),
		face: face.every((v) => Math.abs(v) < 1e-3) ? [0, 0, 1] : face,
		...(seed ? { seed } : {}),
		...(from.parted === undefined ? {} : { parted: partedOf(from.parted) }),
		...(from.on === undefined ? {} : { on: liesOn(from.on, pts.length) }),
		...(from.hung === undefined ? {} : { hung: hungOf(from.hung) }),
		s: styleIn(from.s ?? {}),
	};
}

function outlineOf(v: unknown): Outline {
	const from = object(v, "An outline");
	const kind = oneOf(from.kind ?? "round", OUTLINE_KINDS, "An outline");
	const out: Outline = { kind };
	const rot =
		from.rot === undefined ? 0 : number(from.rot, OUTLINE_RANGES.rot, "An outline's turn");
	if (rot) out.rot = rot;
	const takes: Partial<Record<OutlineKind, readonly ("corner" | "points" | "inner")[]>> = {
		square: ["corner"],
		polygon: ["points"],
		star: ["points", "inner"],
		flower: ["points", "inner"],
	};
	for (const key of takes[kind] ?? [])
		if (from[key] !== undefined)
			out[key] = number(from[key], OUTLINE_RANGES[key], `An outline's ${key}`);
	if (kind === "own") {
		const pts = list(from.pts, FLOW_COUNTS.outline, "An outline's points").map((one) => {
			const q = object(one, "An outline's point");
			return {
				x: number(q.x, [-10, 10, SHARE], "An outline's point"),
				z: number(q.z, [-10, 10, SHARE], "An outline's point"),
				...(flag(q.sharp, false, "A corner") ? { sharp: true } : {}),
			};
		});
		out.pts = pts;
		if (from.front !== undefined && from.front !== null)
			out.front = number(from.front, [0, pts.length - 1, 1], "An outline's front");
	}
	return out;
}

function tiltOf(v: unknown): [number, number] {
	if (!Array.isArray(v) || v.length !== 2) return refuse("A ring's tilt is not two numbers");
	return [number(v[0], LEAN, "A ring's tilt"), number(v[1], LEAN, "A ring's tilt")];
}

function ringsOf(from: Loose): RingsShape {
	const s = object(from.s ?? {}, "The style");
	const curves = s.curves === undefined ? undefined : curvesOf(s.curves, RINGS_CURVES);
	const size: Range = [0, 10_000, STUDS];
	return {
		type: "rings",
		rings: list(from.rings, FLOW_COUNTS.rings, "Rings").map((one) => {
			const g = object(one, "A ring");
			const o = g.o === undefined || g.o === null ? undefined : outlineOf(g.o);
			const turn = g.turn === undefined ? 0 : number(g.turn, SPIN, "A ring's turn");
			const tilt = g.tilt === undefined ? undefined : tiltOf(g.tilt);
			return {
				y: number(g.y, PLACE, "A ring's height"),
				rx: number(g.rx, size, "A ring's width"),
				rz: number(g.rz, size, "A ring's depth"),
				x: g.x === undefined ? 0 : number(g.x, PLACE, "A ring's middle"),
				z: g.z === undefined ? 0 : number(g.z, PLACE, "A ring's middle"),
				...(turn ? { turn } : {}),
				...(tilt?.some((v) => v !== 0) ? { tilt } : {}),
				...(flag(g.sharp, false, "A crease") ? { sharp: true } : {}),
				...(o && !(o.kind === "round" && !o.rot) ? { o } : {}),
			};
		}),
		s: {
			...numbersOf(s, RINGS_RANGES, RINGS_STYLE),
			skin:
				s.skin === undefined
					? RINGS_STYLE.skin
					: oneOf(s.skin, ["plates", "fitted", "loose"], "The kind of cloth"),
			close: flag(s.close, true, "Close gaps"),
			...clearness(s),
			...dyes(s, RINGS_STYLE),
			...(curves ? { curves } : {}),
		},
	};
}

const blocksOf = (from: Loose): BlocksShape => ({
	type: "blocks",
	blocks: list(from.blocks, FLOW_COUNTS.blocks, "Blocks").map((one) => {
		const b = object(one, "A block");
		const a = b.a === undefined ? 0 : number(b.a, [-360, 360, DEGREES], "A block's turn");
		return {
			p: vec(b.p, PLACE, "A block's place"),
			s: vec(b.s, [0.05, 2048, STUDS], "A block's size"),
			c: colour(b.c, "A block's colour"),
			...(a ? { a } : {}),
		};
	}),
});

export const WAVE_RANGES = {
	high: [0, 1000, STUDS],
	base: [0.1, 2000, STUDS],
	lean: [-0.5, 1.5, SHARE],
	curl: [0, 300, DEGREES],
	hollow: [0, 1, SHARE],
	lip: [0, 200, STUDS],
	ends: [0, 0.5, SHARE],
	piece: [0.2, 200, STUDS],
	rows: [3, 24, 1],
	thick: [0.05, 100, STUDS],
	foamAt: [0, 1, SHARE],
	claws: [0, 80, 1],
	claw: [0.05, 200, STUDS],
	hook: [0, 240, DEGREES],
	vary: [0, 1, SHARE],
	lines: [0, 6, 1],
	drops: [0, 100, 1],
} as const satisfies Record<string, Range>;
export const WAVE_CURVES = {
	high: WAVE_RANGES.high,
	base: WAVE_RANGES.base,
	lean: WAVE_RANGES.lean,
	curl: WAVE_RANGES.curl,
	hollow: WAVE_RANGES.hollow,
	lip: WAVE_RANGES.lip,
} as const satisfies Record<keyof WaveCurves, Range>;
export const FALL_RANGES = {
	width: [0.05, 2000, STUDS],
	drop: [0.1, 5000, STUDS],
	speed: [0, 200, STUDS],
	spread: [0, 20, SHARE],
	strands: [1, 24, 1],
	part: [0, 1, SHARE],
	vary: [0, 1, SHARE],
	fold: [0, 2, SHARE],
	run: [0, 200, STUDS],
	rows: [3, 60, 1],
	thick: [0.05, 100, STUDS],
	foamAt: [0, 1, SHARE],
	splash: [0, 80, 1],
	leap: [0.05, 200, STUDS],
	ripples: [0, 8, 1],
} as const satisfies Record<string, Range>;
export const FALL_CURVES = {
	width: [0, 20, SHARE],
	thick: [0.05, 100, STUDS],
} as const satisfies Record<keyof FallCurves, Range>;
export const RIPPLES_RANGES = {
	rings: [1, 24, 1],
	first: [0, 2000, STUDS],
	gap: [0.05, 500, STUDS],
	width: [0.05, 200, STUDS],
	thin: [0, 1, SHARE],
	broken: [0, 0.95, SHARE],
	vary: [0, 1, SHARE],
	piece: [0.2, 200, STUDS],
	open: [0, 80, DEGREES],
	thick: [0.05, 100, STUDS],
} as const satisfies Record<string, Range>;
export const SWELL_RANGES = {
	high: [0, 500, STUDS],
	long: [0.5, 2000, STUDS],
	way: [-3600, 3600, DEGREES],
	sharp: [0, 1, SHARE],
	vary: [0, 1, SHARE],
	piece: [0.2, 200, STUDS],
	thick: [0.05, 100, STUDS],
	foamAt: [0, 1, SHARE],
} as const satisfies Record<string, Range>;

export const SEA_RANGES = {
	size: [0.2, 1000, STUDS],
	spread: [0.1, 6, SHARE],
	much: [0.1, 4, SHARE],
	vary: [0, 1, SHARE],
	rise: [0, 2, SHARE],
	thick: [0.02, 100, STUDS],
} as const satisfies Record<string, Range>;
export const FOAM_RANGES = {
	size: [0.05, 200, STUDS],
	spread: [0.1, 6, SHARE],
	much: [0.1, 4, SHARE],
	vary: [0, 1, SHARE],
	raised: [0, 3, SHARE],
	thick: [0.02, 100, STUDS],
} as const satisfies Record<string, Range>;

/** What every kind of water has after its numbers. */
function waterLook(s: Loose, start: WaterLook) {
	return {
		...dyes(s, start),
		foam: s.foam === undefined ? start.foam : colour(s.foam, "The foam's colour"),
		...clearness(s),
		...finely(s),
	};
}

/** How finely it is cut, where it says. */
function finely(s: Loose): { detail?: number } {
	const v = s.detail === undefined ? DETAIL : number(s.detail, T, "Its detail");
	return v === DETAIL ? {} : { detail: v };
}

/** How much is seen through a shape, where it says. */
function clearness(s: Loose): { transparency?: number } {
	const v = s.transparency === undefined ? 0 : number(s.transparency, T, "How clear it is");
	return v ? { transparency: v } : {};
}

function waterPoints(v: unknown, least: number): WaterPoint[] {
	return list(v, [least, FLOW_COUNTS.points[1]], "Points").map((one) => {
		const q = object(one, "A point");
		return {
			p: vec(q.p, PLACE, "A point"),
			...(flag(q.sharp, false, "A corner") ? { sharp: true } : {}),
		};
	});
}
const closedIn = (from: Loose) => (flag(from.closed, false, "Closed") ? { closed: true } : {});

function waveOf(from: Loose): WaveShape {
	const s = object(from.s ?? {}, "The style");
	const curves = s.curves === undefined ? undefined : curvesOf(s.curves, WAVE_CURVES);
	return {
		type: "wave",
		pts: waterPoints(from.pts, 2),
		...closedIn(from),
		s: {
			...numbersOf(s, WAVE_RANGES, WAVE_STYLE),
			breaks:
				s.breaks === undefined
					? WAVE_STYLE.breaks
					: oneOf(s.breaks, ["left", "right"], "The side it breaks to"),
			...waterLook(s, WAVE_STYLE),
			...(s.sets ? { sets: number(s.sets, [0, 8, 1], "How many follow it") } : {}),
			...(s.apart === undefined
				? {}
				: { apart: number(s.apart, [0.5, 5000, STUDS], "How far apart they are") }),
			...(curves ? { curves } : {}),
		},
	};
}

function fallOf(from: Loose): FallShape {
	const s = object(from.s ?? {}, "The style");
	const curves = s.curves === undefined ? undefined : curvesOf(s.curves, FALL_CURVES);
	const way = from.way === undefined ? ([0, 0, 1] as Vec) : vec(from.way, AXIS, "The way it falls");
	return {
		type: "fall",
		pts: waterPoints(from.pts, 1),
		way: Math.hypot(way[0], way[2]) < 1e-3 ? [0, 0, 1] : way,
		s: {
			...numbersOf(s, FALL_RANGES, FALL_STYLE),
			...waterLook(s, FALL_STYLE),
			...(curves ? { curves } : {}),
		},
	};
}

function ripplesOf(from: Loose): RipplesShape {
	const s = object(from.s ?? {}, "The style");
	return {
		type: "ripples",
		pts: waterPoints(from.pts, 1),
		...closedIn(from),
		s: { ...numbersOf(s, RIPPLES_RANGES, RIPPLES_STYLE), ...waterLook(s, RIPPLES_STYLE) },
	};
}

function swellOf(from: Loose): SwellShape {
	const s = object(from.s ?? {}, "The style");
	const far: Range = [0.1, 5000, STUDS];
	const edge = from.edge === undefined || from.edge === null ? undefined : outlineOf(from.edge);
	return {
		type: "swell",
		rx: number(from.rx, far, "How wide it is"),
		rz: number(from.rz, far, "How deep it is"),
		...(edge && !(edge.kind === "round" && !edge.rot) ? { edge } : {}),
		s: { ...numbersOf(s, SWELL_RANGES, SWELL_STYLE), ...waterLook(s, SWELL_STYLE) },
	};
}

function foamOf(from: Loose): FoamShape {
	const s = object(from.s ?? {}, "The style");
	const kind =
		s.kind === undefined ? FOAM_STYLE.kind : oneOf(s.kind, FOAM_KINDS, "The kind of foam");
	const seed = from.seed === undefined ? 0 : number(from.seed, [0, SEEDS - 1, 1], "The seed");
	return {
		type: "foam",
		pts: waterPoints(from.pts, 1),
		...closedIn(from),
		...(seed ? { seed } : {}),
		s: {
			kind,
			...numbersOf(s, FOAM_RANGES, FOAM_STYLE),
			side:
				s.side === undefined
					? FOAM_STYLE.side
					: oneOf(s.side, ["left", "right"], "The side it goes to"),
			...waterLook(s, FOAM_STYLE),
		},
	};
}

function seaOf(from: Loose): SeaShape {
	const s = object(from.s ?? {}, "The style");
	const kind =
		s.kind === undefined ? SEA_STYLE.kind : oneOf(s.kind, SEA_KINDS, "The kind of water");
	const seed = from.seed === undefined ? 0 : number(from.seed, [0, SEEDS - 1, 1], "The seed");
	return {
		type: "sea",
		pts: waterPoints(from.pts, 1),
		...(seed ? { seed } : {}),
		s: {
			kind,
			...numbersOf(s, SEA_RANGES, SEA_STYLE),
			side:
				s.side === undefined
					? SEA_STYLE.side
					: oneOf(s.side, ["left", "right"], "The side it goes to"),
			...waterLook(s, SEA_STYLE),
		},
	};
}

/** Three axes, square to each other and right-handed, or a refusal. */
function axesOf(v: unknown): [Vec, Vec, Vec] {
	if (!Array.isArray(v) || v.length !== 3) return refuse("The turning is not three axes");
	const [x, y, z] = v.map((one) => vec(one, AXIS, "The turning"));
	const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
	const off = (a: Vec, b: Vec, is: number) => Math.abs(dot(a, b) - is) > 1e-4;
	const cross: Vec = [
		x[1] * y[2] - x[2] * y[1],
		x[2] * y[0] - x[0] * y[2],
		x[0] * y[1] - x[1] * y[0],
	];
	if (off(x, x, 1) || off(y, y, 1) || off(x, y, 0) || off(z, cross, 1) || off(z, z, 1))
		return refuse("The turning is not a turning");
	return [x, y, z];
}

/** Every kind of shape there is. */
export const SHAPE_TYPES = [
	"path",
	"rings",
	"blocks",
	"wave",
	"fall",
	"ripples",
	"swell",
	"foam",
	"sea",
] as const;

/**
 * How many ways there have been of making each kind into pieces. A new way is
 * one more here and one more of its `MAKERS` (`shape.ts`), and the ways before
 * it stay: a shape is made the way it was first made until somebody asks for
 * the new one, so that opening a place changes nothing in it.
 */
export const WAYS: Readonly<Record<FlowShape["type"], number>> = {
	// 2: a line that was drawn hanging does not hang by its style as well.
	path: 2,
	rings: 1,
	blocks: 1,
	// 2: one smooth surface, cut as finely as its `detail` says.
	wave: 2,
	fall: 1,
	ripples: 1,
	swell: 1,
	foam: 1,
	sea: 1,
};

/** Whether the newest way of making `f` can make anything else of it than those before. */
const isMadeOtherwise = (f: FlowShape): boolean =>
	f.type === "wave" || (f.type === "path" && [f.s, ...(f.s.also ?? [])].some(({ sag }) => sag));

/** `f` to be made the newest way, as whatever is drawn now is. It says so only where that is another. */
export function madeNew<F extends FlowShape>(f: F): F {
	const { made: _, ...own } = f;
	return (WAYS[f.type] > 1 && isMadeOtherwise(f) ? { ...own, made: WAYS[f.type] } : own) as F;
}
/** Whether it is made an older way, and would be another shape the newest way. */
export const isMadeOld = (f: FlowShape): boolean =>
	(f.made ?? 1) < WAYS[f.type] && isMadeOtherwise(f);
/** `next`, which `was` is changed to: a line that hung by nothing and now does is made as one drawn now. */
export const madeAs = <F extends FlowShape>(was: FlowShape, next: F): F =>
	isMadeOtherwise(was) ? next : madeNew(next);

const isStill = (r: readonly Vec[]) =>
	r.every((axis, i) => axis.every((v, j) => v === (i === j ? 1 : 0)));

const READERS: { [K in FlowShape["type"]]: (from: Loose) => Extract<FlowShape, { type: K }> } = {
	path: pathOf,
	rings: ringsOf,
	blocks: blocksOf,
	wave: waveOf,
	fall: fallOf,
	ripples: ripplesOf,
	swell: swellOf,
	foam: foamOf,
	sea: seaOf,
};

/**
 * `value`, an object or its JSON, as a shape every number of which is rounded
 * and in range, or why it is not one. What is left out is as a new shape has
 * it, and what a recipe does not have is dropped. Read again it is the same.
 */
export function readRecipe(
	value: unknown,
): { shape: FlowShape; problem?: undefined } | { shape?: undefined; problem: string } {
	try {
		let from = value;
		if (typeof value === "string") {
			const read = readText(value, (held) => readRecipe(held).problem === undefined);
			if (!read.held) return read;
			from = read.held;
		}
		const held = object(from, "The recipe");
		if (held.v !== undefined) {
			if (typeof held.v !== "number") return { problem: "The recipe's version is not a number" };
			if (held.v > RECIPE_VERSION) return { problem: NEWER };
		}
		grain = held.grain === undefined ? 1 : number(held.grain, GRAIN, "Its grain");
		const type = oneOf(held.type, SHAPE_TYPES, "The shape");
		const made = held.made ?? 1;
		if (typeof made !== "number" || !(made >= 1) || made % 1)
			return { problem: "The way it is made is not a whole number" };
		// Made as an older way would, it would be another shape.
		if (made > WAYS[type]) return { problem: NEWER };
		const shape: FlowShape = READERS[type](held);
		const o = held.o === undefined ? undefined : vec(held.o, PLACE, "Its place");
		const r = held.r === undefined ? undefined : axesOf(held.r);
		const piv = held.piv ? vec(held.piv, PLACE, "Its pivot") : undefined;
		if (o?.some((v) => v !== 0)) shape.o = o;
		if (r && !isStill(r)) shape.r = r;
		if (piv) shape.piv = piv;
		if (grain !== 1) shape.grain = grain;
		if (made > 1) shape.made = made;
		const brush = nameOf(held.brush, "");
		if (brush) shape.brush = brush;
		const seen = seenIn(held.seen);
		if (seen) shape.seen = seen;
		if (held.id !== undefined) shape.id = idOf(held.id, "Its name");
		return { shape };
	} catch (e) {
		if (e instanceof Refused) return { problem: e.message };
		throw e;
	} finally {
		grain = 1;
	}
}

/** `shape` as a recipe is kept: its version, then itself. */
export const writeRecipe = (shape: FlowShape): string =>
	JSON.stringify({ v: RECIPE_VERSION, ...shape });
