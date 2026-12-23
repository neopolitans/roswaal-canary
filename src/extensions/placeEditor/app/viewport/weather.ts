/**
 * A WeatherEffect in the 3D view (Roswaal's own: roswaalObjects.ts), what
 * both renderers share: rain, snow or sleet falling round the camera, and
 * surfaces wet or under snow.
 *
 * What falls is drawn as instances of one quad, none of them stored: each
 * is placed by a hash of its instance's number in a cube round the camera,
 * moved by its fall since the view began and wrapped back into the cube, so
 * as the camera moves the same few thousand fill the air round it and none
 * is made or let go a frame. Rain is a streak along its fall, as long as it
 * falls in a thirtieth of a second; snow a soft round flake, fluttering;
 * sleet half of each, its pellets short streaks. They are tested against the
 * place's depth, not written into it, lit as particles are (effects.ts's
 * effectLight), faded into the air, and faded out before the cube's edge so
 * none pops where it wraps. Each stops at whatever is over it, found in a
 * small depth map looked along its fall (weatherRoof.ts): a streak is cut
 * where its way down meets the roof, a flake fades out just over it. With
 * the camera under cover most of them are over a roof and never seen: those
 * fall farther out, in a cube WIDER times as wide, or a doorway across a
 * hall would show dry air past it.
 *
 * Rain runs off edges too (EdgeDrips, weatherDrips), in the same draw, its
 * instances past the falling's, each a cell of that map in a window round
 * the eye. A cell whose depth along the fall steps down DRIP_STEP studs or
 * more to its neighbour across or along is an edge: an eave, a rail, a
 * ledge. Two drops from each, in turns of their own: each hangs at the
 * higher side's top, growing, lets go, falls from rest to rain's speed down
 * the lower side's line to what that shows, and splashes there. The map
 * knows only tops, so they let go at the top of an eave's edge, not under
 * it, and a hanging drop is tested DRIP_OVER studs nearer the eye, or the
 * edge's own thickness hides it from under the eave. Whether a cell drips,
 * where along it and when are hashes of its place in the world, not of the
 * frame: the line of drips holds still however the map or the window is
 * drawn again round the eye.
 *
 * From Level 22 (Roswaal's own) the map holds twice the span, its texels as fine,
 * and drips are drawn past the window in rings of coarser cells, to 50
 * studs, 75 from Level 24; and where the map shows no edge, the map under it
 * (weatherRoof.ts) may: a lower roof's under a higher one's eaves, which
 * drips where that roof goes on in from its edge to where the first map
 * shows it, so rain reaches it there, and the first shows a higher roof over
 * its lower side (UNDER_OPEN). Under an edge of the first map, a lower roof
 * as far out as it, or the edge's own underside: each drop falls onto that,
 * splashes, and hangs and falls again from there, its two falls no more
 * than DRIP_MOST together. In a coarse cell, a ring's or a touch screen's,
 * an edge is a step within one texel (DRIP_SHARP), not a steep roof's slope.
 *
 * Wetness and SnowCover are worked out in the lit shaders, in pipelines
 * built for them alone (webgpu.ts's ownShader, webgl2.ts's mainFor), so the
 * place's own shader and every frame without a WeatherEffect are as they
 * were; turned on in a place already drawn, they are built one at a time,
 * the place drawn dry meanwhile (webgpu.ts's lineFor). Both follow where the sky reaches a surface (skyAt's visibility, read
 * anyway), so the floor under a roof stays dry. Wet surfaces darken and gain
 * a tight highlight; flat ones gather puddles where a world-space noise is
 * low, which reflect as a mirror does (an SSREffect's reflections where one
 * is drawn); rain landing near the camera rings them (Splashes). Snow lies
 * on what faces up, thinning on slopes and at its edge by the same noise.
 * The puddles' noise is worked out, not read from a baked texture: the lit
 * pipelines' group has no sampled texture to spare (the images' are at
 * sixteen), and the Sky's sun image's place is the clouds' shadows'. From
 * Level 22 puddles are larger, on level ground only and deep (POOL_WGSL),
 * and what they mirror is read from the reflections' cube as if it stood
 * near them (weatherSeen), not as far off as the sky.
 */

import type { LightingParams, WeatherSettings } from "../../core/lighting.js";
import { CLOUD_SHADE_BLOCK } from "./clouds.js";
import { effectLight } from "./effects.js";
import { FEATURE_BIT } from "./renderFeatures.js";
import {
	type CoverView,
	coverReadGlsl,
	coverReadWgsl,
	ROOF_BLOCK,
	ROOF_MAP,
	ROOF_MAP_WIDE,
	ROOF_READ_WGSL,
	ROOF_SLACK,
	type RoofView,
	roofReadGlsl,
} from "./weatherRoof.js";

/** The first level that draws a WeatherEffect: what falls is cheap. */
export const WEATHER_FROM_LEVEL = 1;
/** The first level that draws its surfaces, wet or under snow, and its splashes. */
export const WEATHER_COVER_FROM_LEVEL = 10;
/** The same on a touch screen: see weatherAtLevel. */
export const WEATHER_COVER_TOUCH_LEVEL = 13;

/** How a WeatherEffect is drawn at a Quality level, on a device. */
export interface WeatherQuality {
	/** Rain's streaks at Intensity 1: snow draws 0.6 of these, sleet 0.8. */
	most: number;
	/**
	 * Studs from the camera the farthest is drawn: the cube they fall in is
	 * 0.6 of it across each way for rain, 0.5 for snow (REACH_SHARE), so
	 * near the camera they are dense; past it the haze stands for them.
	 */
	reach: number;
	/** Whether surfaces are drawn wet or under snow, with their splashes. */
	cover: boolean;
	/** The most cells of the map of what lies over that drip (weatherDrips), DRIPS_A_CELL each: none without the surfaces. */
	drips: number;
	/**
	 * Texels of that map a side of a drip's cell: 1, and on a touch screen 2,
	 * or 3 below Level 19 (WEATHER_DRIP_FINE_TOUCH_LEVEL), where 2 would
	 * leave too few cells to reach a roof's edge.
	 */
	dripStride: number;
	/**
	 * Studs round the eye drips are drawn to past the first window's, in
	 * rings of cells each twice as wide as the one inside it (DRIP_RINGS):
	 * none, one or two of them. From Level 22.
	 */
	dripRings: readonly number[];
	/** Texels a side of the map of what lies over: ROOF_MAP, or ROOF_MAP_WIDE from Level 22 where rain drips. */
	mapTexels: number;
	/** Whether drips run off a lower roof's edge under a higher one, from the map under the first (weatherRoof.ts). */
	under: boolean;
	/** Whether puddles are larger, deep and mirror the place near them (weatherCover). */
	pools: boolean;
}

/** Roswaal's levels past Studio's: farther drips, a lower roof's, and deep puddles. */
export const WEATHER_MORE_FROM_LEVEL = 22;
/** The level a second ring of drips is added from, farther still. */
export const WEATHER_FARTHEST_LEVEL = 24;
/** The level a touch screen's drips are in cells of two texels from, not three: see weatherAtLevel. */
export const WEATHER_DRIP_FINE_TOUCH_LEVEL = 19;

/**
 * A WeatherEffect by Quality level: a few thousand streaks near the camera
 * from Level 1, more and farther at Levels 6, 10, 19 and Roswaal's 22;
 * wet and snowy surfaces from Level 10. On a touch screen half as many,
 * four fifths as far: a tablet's GPU pays for each streak's pixels, and
 * blending is its dearest work; and its surfaces from Level 13
 * (WEATHER_COVER_TOUCH_LEVEL), past Automatic's first level for a tablet:
 * they add about a third to a plain place's lit pass (Dawn, 20 Dec 2026).
 *
 * From Level 22 (WEATHER_MORE_FROM_LEVEL), Roswaal's own: drips to 50
 * studs, 75 from Level 24, in coarser rings round the first window, and
 * off a lower roof's edge under a higher one; and puddles larger and deep,
 * mirroring what is near them. On a touch screen to 40 and 60 studs, its
 * rings as much coarser as its first window.
 *
 * A touch screen's drips below Level 19 are in cells of three texels: of
 * two, the cells it has room for reached 10 studs, fading out from 7,
 * and no roof's edge seen from the ground dripped; of three, fewer of them
 * reach DRIP_SHARE of the falling's reach, as a computer's do. From Level
 * 19 two texels reach 14 studs, and finer drips show more of them.
 */
export function weatherAtLevel(level: number, touch: boolean): WeatherQuality | null {
	if (!(level >= WEATHER_FROM_LEVEL)) return null;
	const more = level >= WEATHER_MORE_FROM_LEVEL;
	const rings = (near: number, far: number) =>
		!more ? [] : level >= WEATHER_FARTHEST_LEVEL ? [near, far] : [near];
	const at = (most: number, reach: number, cover: boolean): WeatherQuality => ({
		most,
		reach,
		cover,
		drips: cover ? most : 0,
		dripStride: 1,
		dripRings: rings(50, 75),
		mapTexels: more ? ROOF_MAP_WIDE : ROOF_MAP,
		under: more,
		pools: more,
	});
	const q: WeatherQuality =
		level >= 22
			? at(36_000, 56, true)
			: level >= 19
				? at(24_000, 48, true)
				: level >= WEATHER_COVER_FROM_LEVEL
					? at(16_000, 40, true)
					: level >= 6
						? at(10_000, 34, false)
						: at(6_000, 28, false);
	if (!touch) return q;
	// Drips on a touch screen: half as many as its streaks at most, each cell four texels, nine below Level 19.
	const most = Math.round(q.most * 0.5);
	const cover = level >= WEATHER_COVER_TOUCH_LEVEL;
	return {
		...q,
		most,
		reach: Math.round(q.reach * 0.8),
		cover,
		drips: cover ? Math.round((most * 0.5) / DRIPS_A_CELL) : 0,
		dripStride: level >= WEATHER_DRIP_FINE_TOUCH_LEVEL ? 2 : 3,
		dripRings: rings(40, 60),
	};
}

/** Rain's fall, studs a second (about 9 m/s), and how much of the wind it is carried by. */
export const RAIN_FALL = 34;
const RAIN_CARRY = 0.6;
/** Snow's fall and its carry: slow, and blown with the wind. */
export const SNOW_FALL = 3.5;
const SNOW_CARRY = 0.9;
/** Sleet's pellets: between the two. */
const PELLET_FALL = 20;
/** The most a fall slants from straight down, however hard the wind: tan 70°. */
const MOST_SLANT = Math.tan((70 * Math.PI) / 180);
/** How long a streak is, in seconds of its fall: as long as the eye sees a drop fall. */
const STREAK_SECONDS = 1 / 12;
/** A streak's width and a flake's radius, studs, before each is held to a pixel or so. */
const STREAK_WIDTH = 0.02;
const FLAKE_SIZE = 0.085;
/** The share of the level's reach each kind's cube reaches: see WeatherQuality.reach. */
const REACH_SHARE = [0.6, 0.5, 0.55] as const;
/** How far the time read by the shaders runs before it starts again, seconds: within a float's room. */
const TIME_WRAP = 600;

/** How many times as wide the cube is for those a roof hides from a camera under cover. */
const WIDER = 2;

/** The share of them drawn as ink on a SketchbookEffect's page. */
export const WEATHER_INKED = 0.4;

/** Whether `w` draws anything falling. */
export function weatherFalls(w: WeatherSettings | undefined): w is WeatherSettings {
	return !!w && w.precipitation !== "None" && w.intensity > 0;
}

/** Whether `w` draws surfaces wet or under snow. */
export function weatherCovers(w: WeatherSettings | undefined): w is WeatherSettings {
	return !!w && (w.wetness > 0 || w.snowCover > 0);
}

/** Whether `w` runs off edges in drips: EdgeDrips on with some DripAmount, rain or sleet falling, some Wetness. */
export function weatherDripping(w: WeatherSettings | undefined): w is WeatherSettings {
	return (
		weatherFalls(w) &&
		w.edgeDrips &&
		w.dripAmount > 0 &&
		w.wetness > 0 &&
		(w.precipitation === "Rain" || w.precipitation === "Sleet")
	);
}

/** Whether `w` rings wet surfaces as rain lands: Splashes on, rain or sleet falling, some Wetness. */
export function weatherSplashes(w: WeatherSettings | undefined): w is WeatherSettings {
	return (
		weatherFalls(w) &&
		w.splashes &&
		w.wetness > 0 &&
		(w.precipitation === "Rain" || w.precipitation === "Sleet")
	);
}

/**
 * A WeatherEffect as the view draws it: blown by Workspace.GlobalWind where
 * the preview is on (Settings' Preview GlobalWind), unless its Wind says
 * otherwise (Always even with it off, Off never), as a CloudEffect's clouds
 * are (clouds.ts's cloudsAsDrawn). Without a wind it falls at its slant.
 */
export function weatherAsDrawn(w: WeatherSettings, preview: boolean): WeatherSettings {
	const follows = w.wind === "Always" || (w.wind === "Preview" && preview);
	return { ...w, blown: follows ? [w.globalWind[0], w.globalWind[1]] : [0, 0] };
}

/** A fall `down` studs a second, carried `carry` of the wind, or at the slant without one; held to MOST_SLANT. */
function fallOf(w: WeatherSettings, down: number, carry: number): [number, number, number] {
	const [bx, bz] = w.blown ?? [0, 0];
	const windy = bx !== 0 || bz !== 0;
	let x = windy ? bx * carry : w.slant[0] * down;
	let z = windy ? bz * carry : w.slant[1] * down;
	const across = Math.hypot(x, z);
	if (across > down * MOST_SLANT) {
		x *= (down * MOST_SLANT) / across;
		z *= (down * MOST_SLANT) / across;
	}
	return [x, -down, z];
}

/** The kind the shaders draw: 0 rain, 1 snow, 2 sleet. */
function kindOf(w: WeatherSettings): number {
	return w.precipitation === "Snow" ? 1 : w.precipitation === "Sleet" ? 2 : 0;
}

/** How many are drawn this frame: by Intensity, of the level's most for the kind. */
export function weatherCount(w: WeatherSettings, q: WeatherQuality): number {
	if (!weatherFalls(w)) return 0;
	const share = w.precipitation === "Snow" ? 0.6 : w.precipitation === "Sleet" ? 0.8 : 1;
	return Math.max(0, Math.round(q.most * share * Math.min(1, w.intensity)));
}

/**
 * The way it falls and how far round the camera, for the map of what lies
 * over it (weatherRoof.ts's roofView), and its texels a side. Sleet falls
 * two ways in a wind, its pellets the more slanted: between them, a few
 * degrees off either. Where drips reach farther (q.mapTexels), twice the
 * texels over twice the span, each texel as wide: only while rain drips.
 */
export function weatherFallLine(
	w: WeatherSettings,
	q: WeatherQuality,
): { fall: [number, number, number]; reach: number; texels: number } {
	const kind = kindOf(w);
	const rain = fallOf(w, RAIN_FALL, RAIN_CARRY);
	const pellet = fallOf(w, PELLET_FALL, RAIN_CARRY);
	const fall: [number, number, number] =
		kind === 1
			? fallOf(w, SNOW_FALL, SNOW_CARRY)
			: kind === 2
				? [
						(rain[0] / RAIN_FALL + pellet[0] / PELLET_FALL) / 2,
						-1,
						(rain[2] / RAIN_FALL + pellet[2] / PELLET_FALL) / 2,
					]
				: rain;
	const reach = q.reach * REACH_SHARE[kind];
	if (q.mapTexels <= ROOF_MAP || !weatherDripping(w) || q.drips <= 0)
		return { fall, reach, texels: ROOF_MAP };
	const k = q.mapTexels / ROOF_MAP;
	return { fall, reach: k * (reach + ROOF_SLACK + 1) - ROOF_SLACK - 1, texels: q.mapTexels };
}

/** Whether the map under the first is drawn: see weatherRoof.ts's note. */
export function weatherUnderDrawn(
	w: WeatherSettings | undefined,
	q: WeatherQuality | null,
): boolean {
	return !!q?.under && q.drips > 0 && weatherDripping(w);
}

/** Where the words of the map of what lies over it start in the falling's uniform. */
const ROOF_AT = 56;
/** Where the drips' words start, and how many: see dripWords. */
export const DRIP_AT = ROOF_AT + ROOF_BLOCK;
const DRIP_BLOCK = 28;
/** Words in the falling's uniform: see weatherBlock. */
export const WEATHER_BLOCK = DRIP_AT + DRIP_BLOCK;

/** Studs along the fall a neighbour's depth must step down for an edge to drip: more than a stair. */
export const DRIP_STEP = 1.5;
/** Studs a drip falls at most: one off a cliff fades out by then. */
const DRIP_MOST = 40;
/** Studs a second a second: Workspace.Gravity's default, which a drip falls by until it has rain's speed. */
const DRIP_GRAVITY = 196.2;
/** Seconds of its fall a drip's streak is: shorter than rain's, as it starts from rest. */
const DRIP_STREAK = STREAK_SECONDS * 0.6;
/** A drip's width, studs: a drop off an edge is larger than one in the air. */
const DRIP_WIDTH = STREAK_WIDTH * 1.5;
/** Seconds a drip's splash lasts. */
const DRIP_SPLASH = 0.14;
/** Seconds a drip hangs at the edge at least, growing, before it lets go: the edge's line of drops. */
const DRIP_HANG = 0.15;
/** The share of a two-stage drip's hanging (weatherDrip) at the lower roof it fell onto. */
const DRIP_GATHER = 0.8;
/** Drips from each cell at once, each its own turn and place along the edge: two, for the edge to read as a line of them. */
const DRIPS_A_CELL = 2;
/** The share of the falling's reach drips are drawn to. */
const DRIP_SHARE = 0.75;
/**
 * Studs nearer the eye a hanging drip is tested at: it hangs at the top of
 * an edge (the map knows only tops), and from under an eave the edge's own
 * thickness hid it.
 */
const DRIP_OVER = 2;
/** A drip's opacity over a streak's. */
const DRIP_OPACITY = 1.8;

/** At most this many rings of coarser cells round the first window: see WeatherQuality.dripRings. */
export const DRIP_RINGS = 2;
/** Studs in from a lower roof's edge it is looked at to see whether rain falls on it: two places. */
const UNDER_IN = [3, 7] as const;

/** A ring of drips' cells round those inside it: its first instance past the drips' first, its side and its hole's in its own cells, and its cells' texels. */
export interface DripRing {
	first: number;
	side: number;
	hole: number;
	stride: number;
}

/** The drips drawn this frame: after `first` of the falling, `side` by `side` cells of `stride` texels round the eye, to `radius` studs. */
export interface WeatherDrips {
	first: number;
	side: number;
	stride: number;
	radius: number;
	/** Instances: DRIPS_A_CELL for each of side by side cells, and each ring's. */
	count: number;
	/** The rings round that window, coarser each (WeatherQuality.dripRings): none below Level 22. */
	rings: DripRing[];
	/** Whether a lower roof's edges drip too, from the map under the first. */
	under: boolean;
}

/** Drips from a cell of `stride` texels, the first window's `first` a side: as many to a stud of edge as the first window's. */
const dripsACell = (stride: number, first: number) => (DRIPS_A_CELL * stride) / first;

/**
 * The drips off edges for `w` at `q`, instances after the `first` of the
 * falling, read from `roof`, the map of what lies over: a square window of
 * its cells round the eye, as far as DRIP_SHARE of the falling's reach,
 * held to q.drips of them. Null without: no map yet, a level without the
 * surfaces, snow, EdgeDrips off or no Wetness.
 *
 * From Level 22, on a map ROOF_MAP_WIDE a side, rings round that window
 * to q.dripRings' studs, each ring's cells twice as wide as those inside
 * it and as many drips to a stud of edge: the window's sides a multiple of
 * four cells, all of them round one texel a whole number of the coarsest
 * cells, so each ring's hole is the one inside it.
 */
export function weatherDrips(
	w: WeatherSettings,
	q: WeatherQuality,
	roof: RoofView | null,
	first: number,
): WeatherDrips | null {
	if (!weatherDripping(w) || !roof || q.drips <= 0) return null;
	const texel = roof.size / roof.texels;
	const cell = texel * q.dripStride;
	const want = q.reach * REACH_SHARE[kindOf(w)] * DRIP_SHARE;
	let side = Math.min(Math.ceil((2 * want) / cell), Math.floor(Math.sqrt(q.drips)));
	if (side <= 0) return null;
	const under = q.under && roof.texels > ROOF_MAP;
	if (!(q.dripRings.length > 0 && roof.texels > ROOF_MAP))
		return {
			first,
			side,
			stride: q.dripStride,
			radius: Math.min(want, (side * cell) / 2),
			count: side * side * DRIPS_A_CELL,
			rings: [],
			under,
		};
	side = Math.max(4, Math.floor(side / 4) * 4);
	// The studs round the eye the map holds wherever the eye is in its slack.
	const held = roof.size / 2 - ROOF_SLACK - 1;
	const rings: DripRing[] = [];
	let count = side * side * DRIPS_A_CELL;
	let inside = side;
	let stride = q.dripStride;
	let radius = Math.min(want, (side * cell) / 2);
	for (const studs of q.dripRings.slice(0, DRIP_RINGS)) {
		const s = stride * 2;
		const reach = Math.min(studs, held);
		const ringSide = Math.ceil((2 * reach) / (texel * s) / 4) * 4;
		const hole = (inside * stride) / s;
		if (ringSide <= hole) break;
		rings.push({ first: count, side: ringSide, hole, stride: s });
		count += (ringSide * ringSide - hole * hole) * dripsACell(s, q.dripStride);
		inside = ringSide;
		stride = s;
		radius = reach;
	}
	return { first, side, stride: q.dripStride, radius, count, rings, under };
}

/**
 * The drips' words: the first of their instances, the window's side, a
 * cell's texels and the share of edge cells that drip; the window's first
 * texel in the map, and the map's first in the world's (texels along its
 * two ways from the world's origin); their reach, how often each drips,
 * their opacity, and 1 where a lower roof's edges drip; texels in from a
 * lower roof's edge it is looked at (UNDER_IN); then each ring's first
 * instance, side, hole and cells' texels, and its first texel in the map.
 */
function dripWords(
	w: WeatherSettings,
	d: WeatherDrips,
	roof: RoofView,
	eye: readonly number[],
): number[] {
	const texel = roof.size / roof.texels;
	const world = [0, 1].map((k) => Math.round(roof.at[k] / texel) - roof.texels / 2);
	const coarsest = d.rings.at(-1)?.stride ?? d.stride;
	const eyeAt = [0, 1].map((k) => {
		const a = roof.axes[k];
		return Math.floor((a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]) / texel);
	});
	// Without rings, round the eye's cell; with them, round a texel on the coarsest's.
	const middle = eyeAt.map((e) => Math.floor(e / coarsest) * coarsest);
	const start = [0, 1].map((k) =>
		d.rings.length > 0
			? middle[k] - (d.side / 2) * d.stride - world[k]
			: (Math.floor(eyeAt[k] / d.stride) - Math.floor(d.side / 2)) * d.stride - world[k],
	);
	const ringStart = (r: DripRing | undefined) =>
		r ? [0, 1].map((k) => middle[k] - (r.side / 2) * r.stride - world[k]) : [0, 0];
	const ring = (r: DripRing | undefined) =>
		r ? [r.first, r.side, r.hole, r.stride] : [0, 0, 0, 0];
	const intensity = Math.min(1, w.intensity);
	const share =
		Math.min(1, Math.max(0, w.dripAmount)) *
		1.5 *
		(0.3 + 0.7 * intensity) *
		(0.25 + 0.75 * Math.min(1, w.wetness));
	return [
		d.first,
		d.side,
		d.stride,
		Math.min(1, share),
		start[0],
		start[1],
		world[0],
		world[1],
		d.radius,
		0.35 + 0.65 * intensity,
		DRIP_OPACITY,
		d.under ? 1 : 0,
		...(d.under ? UNDER_IN.map((s) => Math.round(s / texel)) : [0, 0]),
		0,
		0,
		...ring(d.rings[0]),
		...ring(d.rings[1]),
		...ringStart(d.rings[0]),
		...ringStart(d.rings[1]),
	];
}

/**
 * The falling's uniform, WEATHER_BLOCK words: the view-projection; the eye
 * and the time (wrapped); rain's velocity, and the second kind's (snow's,
 * or sleet's pellets') with the kind; the reach, a streak's seconds, its
 * width and the pixels a stud fills a stud away; the light it is drawn in
 * (Color over effectLight's) and its opacity; the air (fog's start, end, on,
 * the haze's density), its colour and the exposure; the camera's right and
 * up; the ink (with a SketchbookEffect's page: its line colour, opacity);
 * how to read the map of what lies over it (`roof`; without, nothing does);
 * and the drips off edges (`drips`, weatherDrips; without, none).
 */
export function weatherBlock(
	w: WeatherSettings,
	q: WeatherQuality,
	lighting: LightingParams,
	view: {
		viewProj: Float32Array;
		eye: readonly number[];
		right: readonly number[];
		up: readonly number[];
		height: number;
		fovY: number;
	},
	seconds: number,
	ink: readonly number[] | null,
	roof: RoofView | null = null,
	drips: WeatherDrips | null = null,
): Float32Array {
	const out = new Float32Array(WEATHER_BLOCK);
	if (roof) out.set(roof.words, ROOF_AT);
	if (roof && drips) out.set(dripWords(w, drips, roof, view.eye), DRIP_AT);
	out.set(view.viewProj, 0);
	const time = ((seconds % TIME_WRAP) + TIME_WRAP) % TIME_WRAP;
	out.set([view.eye[0], view.eye[1], view.eye[2], time], 16);
	const kind = kindOf(w);
	out.set([...fallOf(w, RAIN_FALL, RAIN_CARRY), w.intensity], 20);
	out.set(
		[...(kind === 2 ? fallOf(w, PELLET_FALL, RAIN_CARRY) : fallOf(w, SNOW_FALL, SNOW_CARRY)), kind],
		24,
	);
	out.set(
		[
			q.reach * REACH_SHARE[kind],
			STREAK_SECONDS,
			kind === 1 ? FLAKE_SIZE : STREAK_WIDTH,
			view.height / (2 * Math.tan(view.fovY / 2)),
		],
		28,
	);
	const light = effectLight(lighting);
	// Rain is mostly what is behind it, lit and bent: a light grey, see-through.
	// Snow is white, and more of it covers.
	const albedo = kind === 1 ? 0.8 : 0.55;
	const opacity = kind === 1 ? 0.85 : 0.32 + 0.12 * Math.min(1, w.intensity);
	out.set([...light.map((v, k) => v * albedo * (w.colour[k] ?? 1)), opacity], 32);
	const fog = lighting.fog;
	out.set([fog.start, fog.end, fog.on ? 1 : 0, lighting.hazeDensity], 36);
	out.set([...(fog.on ? fog.colour : lighting.hazeColour), lighting.exposure], 40);
	out.set([view.right[0], view.right[1], view.right[2], 0], 44);
	out.set([view.up[0], view.up[1], view.up[2], ink ? 1 : 0], 48);
	out.set(ink ? [ink[0], ink[1], ink[2], 0.75] : [0, 0, 0, 0], 52);
	return out;
}

/** A drip's splash at a pixel (`uv` its quad's, -1 to 1): a ring, its lower part in the water. */
const SPLASH_SHAPE =
	"(1.0 - smoothstep(0.1, 0.3, abs(length(uv) - 0.62))) * smoothstep(-0.6, 0.0, uv.y)";

/**
 * Whether the first map's step from `a` to `b`, `stride` texels on along
 * `way` from `t`, is an edge, not a steep roof's slope read over a coarse
 * cell (a ring's, or a touch screen's): it steps DRIP_STEP within one texel,
 * at either end of the cell or between, the slope at its ends taken off the
 * middle. Two reads, each once. As WGSL, or GLSL by `gl`; `flag` the bool it
 * sets. Read only where the cell's step passed, and the cell is coarse.
 */
const DRIP_SHARP = (gl: boolean, flag: string, way: string, a: string, b: string) => {
	const read = (at: string) =>
		gl ? `texelFetch(roofMap, ${at}, 0).r` : `textureLoad(roofMap, ${at}, 0)`;
	const v = gl ? "float" : "let";
	const w = gl ? `ivec2${way}` : `vec2i${way}`;
	return `if (${flag} && stride > 1) {
		${v} ${flag}A = ${read(`t + ${w}`)};
		${v} ${flag}B = ${read(`t + ${w} * (stride - 1)`)};
		${v} ${flag}0 = (${flag}A - ${a}) * deep;
		${v} ${flag}1 = (${b} - ${flag}B) * deep;
		${v} ${flag}M = (${flag}B - ${flag}A) * deep - (${flag}0 + ${flag}1) * 0.5 * ${gl ? "float" : "f32"}(stride - 2);
		${flag} = max(max(abs(${flag}0), abs(${flag}1)), abs(${flag}M)) > ${DRIP_STEP};
	}`;
};

/** Studs a lower roof's top may rise UNDER_IN[0] in from its edge: up a slope. */
const UNDER_RISE = (0.6 + 0.75 * UNDER_IN[0]).toFixed(2);
/** Studs off the slope through its edge and that rise the lower roof may be UNDER_IN[1] in: its tiles. */
const UNDER_ON = 0.6;
/** Studs the roof over a lower roof's edge may rise out past it: more, it is a roof's own beams and rafters under its slope. */
const UNDER_OVER_RISE = 0.3;

/**
 * Whether a lower roof whose edge is at `top` (its depth) goes on in from
 * that edge and rain reaches it (see DRIP_WGSL): UNDER_IN[0] studs in, the
 * map under shows it (still under the higher roof) or the first map does
 * (rain reaches it), no more than UNDER_RISE over its edge; UNDER_IN[1] in,
 * one of them shows it on the slope through its edge and there, within
 * UNDER_ON; the first map shows it at one of the two; and the roof over its
 * edge does not rise out past it. A roof's own framing under its slope
 * (beams, rafters, a ceiling) fails: what is over it is the roof it is
 * under, not open sky. It reads, by name: `top2`, `deep`; `nearIn` and
 * `farIn`, the first map's depths in from the edge, and `nearUnder` and
 * `farUnder`, the map under's; and `atRim` and `over`, the first map's over
 * the edge and over its lower side. As WGSL, or GLSL by `gl`.
 */
const UNDER_OPEN = (gl: boolean) => {
	const v = gl ? "float" : "let";
	const ratio = gl ? "D3.y / D3.x" : "wu.drip[3].y / wu.drip[3].x";
	return `${v} nearLow = (top2 - nearUnder) * deep;
		${v} nearTop = (top2 - nearIn) * deep;
		${gl ? "bool" : "let"} stillOver = nearLow > -0.5 && nearLow < ${UNDER_RISE};
		${gl ? "bool" : "let"} openNear = !stillOver && nearTop > -0.5 && nearTop < ${UNDER_RISE};
		${v} slope = ${gl ? "(stillOver ? nearLow : nearTop)" : "select(nearTop, nearLow, stillOver)"} * ${ratio};
		${gl ? "bool" : "let"} openFar = abs((top2 - farIn) * deep - slope) < ${UNDER_ON};
		${gl ? "bool" : "let"} goesOn = openFar || abs((top2 - farUnder) * deep - slope) < ${UNDER_ON};
		${gl ? "bool" : "let"} level = (atRim - over) * deep < ${UNDER_OVER_RISE};
		${gl ? "bool" : "let"} reached = (stillOver || openNear) && (openNear || openFar) && goesOn && level;`;
};

/**
 * A drip off an edge, for vsWeather (see the module's note): drip `n` of
 * the window round the eye, a cell of the map of what lies over; an edge
 * where that map steps down DRIP_STEP studs to the next cell across or
 * along. Three reads of the map, each once, and no loop.
 *
 * From Level 22 (weatherDrips): past the window's, a ring's cell
 * (weatherRing); and with no edge in that map, one in the map under it,
 * of a lower roof under a higher one's eaves, where it goes on UNDER_IN
 * studs in from its edge and the first map shows it there, so rain reaches
 * it (UNDER_OPEN): seven more reads, each once, only where the first map
 * has no edge. Where it has one, one read of the map under at its higher
 * side, for a lower roof under that edge, or the edge's underside, that
 * each drop lands on and then falls from; and in a coarse cell, two more
 * of the first map each way to tell a step from a slope (DRIP_SHARP).
 */
const DRIP_WGSL = /* wgsl */ `// Rain running off an edge: see weather.ts's weatherDrips.
// The m-th cell of a ring: a square \`side\` cells a side less its \`hole\`,
// row by row below the hole, then above it, then either side of it.
fn weatherRing(m: u32, side: u32, hole: u32) -> vec2i {
	let o = (side - hole) / 2u;
	let band = o * side;
	if (m < band) { return vec2i(i32(m % side), i32(m / side)); }
	if (m < 2u * band) {
		let q = m - band;
		return vec2i(i32(q % side), i32(o + hole + q / side));
	}
	let q = m - 2u * band;
	let w = max(2u * o, 1u);
	let c = q % w;
	return vec2i(i32(select(c, c + hole, c >= o)), i32(o + q / w));
}
fn weatherDrip(k: vec2f, n: u32) -> WOut {
	var stride = i32(wu.drip[0].z);
	var cell: vec2i;
	// This drip's number in its cell, of how many.
	var j = n % ${DRIPS_A_CELL}u;
	let r1 = wu.drip[4];
	if (r1.y > 0.5 && n >= u32(r1.x)) {
		// Past the window: a ring's cell, as many drips to a stud of edge.
		let ringTwo = wu.drip[5].y > 0.5 && n >= u32(wu.drip[5].x);
		let r = select(r1, wu.drip[5], ringTwo);
		stride = i32(r.w);
		let per = u32(r.w / wu.drip[0].z) * ${DRIPS_A_CELL}u;
		j = (n - u32(r.x)) % per;
		let c = weatherRing((n - u32(r.x)) / per, u32(r.y), u32(r.z));
		cell = vec2i(select(wu.drip[6].xy, wu.drip[6].zw, ringTwo)) + c * stride;
	} else {
		let side = u32(wu.drip[0].y);
		let at = n / ${DRIPS_A_CELL}u;
		cell = vec2i(wu.drip[1].xy) + vec2i(i32(at % side), i32(at / side)) * stride;
	}
	let texels = i32(wu.roof[3].z);
	let t = clamp(cell, vec2i(0), vec2i(texels - 1) - stride);
	// By its place in the world: the same drip however the map or the window is drawn round the eye.
	let g = t + vec2i(wu.drip[1].zw);
	let s = weatherHash((bitcast<u32>(g.x) * 0x9e3779b1u) ^ (bitcast<u32>(g.y) * 0x85ebca77u));
	// This drip of the cell's: its own place along the edge and its own turn.
	let own = weatherHash(s + j * 0x68e31da4u);
	var here = textureLoad(roofMap, t, 0);
	var across = textureLoad(roofMap, t + vec2i(stride, 0), 0);
	var along = textureLoad(roofMap, t + vec2i(0, stride), 0);
	let deep = wu.roof[3].x;
	var byAcross = abs(across - here) * deep > ${DRIP_STEP} && min(here, across) < 1.0;
	var byAlong = abs(along - here) * deep > ${DRIP_STEP} && min(here, along) < 1.0;
	// In a coarse cell, a ring's or a touch screen's, a steep roof's slope is no edge.
	${DRIP_SHARP(false, "byAcross", "(1, 0)", "here", "across")}
	${DRIP_SHARP(false, "byAlong", "(0, 1)", "here", "along")}
	let firstEdge = byAcross || byAlong;
	if (!firstEdge && wu.drip[2].w > 0.5) {
		// A lower roof's edge under a higher one, in the map under it.
		let h2 = textureLoad(roofUnder, t, 0);
		let a2 = textureLoad(roofUnder, t + vec2i(stride, 0), 0);
		let l2 = textureLoad(roofUnder, t + vec2i(0, stride), 0);
		let x2 = abs(a2 - h2) * deep > ${DRIP_STEP} && min(h2, a2) < 1.0;
		let y2 = abs(l2 - h2) * deep > ${DRIP_STEP} && min(h2, l2) < 1.0;
		let pick = x2 && (!y2 || (s & 1u) == 1u);
		let way = select(vec2i(0, 1), vec2i(1, 0), pick);
		let there2 = select(l2, a2, pick);
		// In from the edge on its higher side, where the first map should show that roof.
		let higher = there2 < h2;
		let rim = select(t, t + way * stride, higher);
		let inward = select(-way, way, higher);
		let most = vec2i(texels - 1);
		let nearAt = clamp(rim + inward * i32(wu.drip[3].x), vec2i(0), most);
		let farAt = clamp(rim + inward * i32(wu.drip[3].y), vec2i(0), most);
		let nearIn = textureLoad(roofMap, nearAt, 0);
		let farIn = textureLoad(roofMap, farAt, 0);
		let nearUnder = textureLoad(roofUnder, nearAt, 0);
		let farUnder = textureLoad(roofUnder, farAt, 0);
		let top2 = min(h2, there2);
		// Over its lower side the first map shows a higher roof, not the ground it would start in.
		let over = select(select(along, across, pick), here, higher);
		let atRim = select(here, select(along, across, pick), higher);
		${UNDER_OPEN(false)}
		if ((x2 || y2) && (top2 - over) * deep > 1.0 && reached) {
			here = h2;
			across = a2;
			along = l2;
			byAcross = x2;
			byAlong = y2;
		}
	}
	// At a corner, one of the two by its hash.
	let first = byAcross && (!byAlong || (s & 1u) == 1u);
	let there = select(along, across, first);
	var top = min(here, there);
	var foot = max(here, there);
	// From rest to rain's speed, then at it.
	let speed = length(wu.fall.xyz);
	let tc = speed / ${DRIP_GRAVITY};
	let sc = 0.5 * speed * tc;
	// Under the higher side, in the map under the first (from Level 22): a lower roof as far out as
	// this edge, or the edge's own underside. A drip falls onto that, and hangs from it and falls on.
	var below = foot;
	if (firstEdge && wu.drip[2].w > 0.5) {
		let under = textureLoad(roofUnder, t + select(vec2i(0, stride), vec2i(stride, 0), first) * i32(there < here), 0);
		if ((foot - under) * deep > ${DRIP_STEP}) { below = under; }
	}
	let two = below < foot;
	let stages = select(1.0, 2.0, two);
	let fall1 = min((below - top) * deep, ${DRIP_MOST}.0);
	// Its two falls together no more than one's most.
	let fall2 = min((foot - below) * deep, max(${DRIP_MOST}.0 - fall1, 0.0));
	let takes1 = select(tc + (fall1 - sc) / speed, sqrt(2.0 * fall1 / ${DRIP_GRAVITY}), fall1 < sc);
	let takes2 = select(tc + (fall2 - sc) / speed, sqrt(2.0 * fall2 / ${DRIP_GRAVITY}), fall2 < sc);
	// One at a time from each, in its own turn, more often the harder it rains: it hangs at the
	// edge growing, lets go (time 0), falls, and splashes; and where it fell onto a lower roof's
	// edge, hangs and falls again from there.
	let turn = max(mix(0.3, 0.9, weatherUnit(own + 2u)) / wu.drip[2].y, takes1 + takes2 + stages * ${(DRIP_SPLASH + DRIP_HANG).toFixed(3)});
	// What it hangs, of its turn's time to spare: the longer from the lower roof, where it gathers.
	let spare = turn - takes1 - takes2 - stages * ${DRIP_SPLASH};
	let hang1 = spare * select(1.0, ${1 - DRIP_GATHER}, two);
	var hang = hang1;
	var time = fract(wu.cam.w / turn + weatherUnit(own + 3u)) * turn - hang1;
	var takes = takes1;
	if (two && time >= takes1 + ${DRIP_SPLASH}) {
		hang = spare * ${DRIP_GATHER};
		time = time - takes1 - ${DRIP_SPLASH} - hang;
		takes = takes2;
		top = below;
	} else {
		foot = below;
	}
	// At the edge, a little out over the lower side, and anywhere along it.
	let out = f32(stride + 1) * 0.5 + select(-0.6, 0.6, there > here);
	let by = weatherUnit(own + 1u) * f32(stride);
	let m = (vec2f(t) + select(vec2f(by, out), vec2f(out, by), first)) / wu.roof[3].z;
	let f = wu.roof[2].xyz * deep;
	let lip = (wu.roof[0].xyz * (m.x - wu.roof[0].w) + wu.roof[1].xyz * (m.y - wu.roof[1].w))
		/ dot(wu.roof[0].xyz, wu.roof[0].xyz) + f * ((top - wu.roof[2].w) * deep + 0.1);
	// Studs to what it lands on; nothing under it in the map, it fades out of reach.
	let drop = (foot - top) * deep;
	let lands = foot < 1.0 && drop < ${DRIP_MOST}.0;
	let fall = min(drop, ${DRIP_MOST}.0);
	let now = max(time, 0.0);
	let was = max(time - ${DRIP_STREAK.toFixed(4)}, 0.0);
	let gone = select(sc + speed * (now - tc), 0.5 * ${DRIP_GRAVITY} * now * now, now < tc);
	let goneWas = select(sc + speed * (was - tc), 0.5 * ${DRIP_GRAVITY} * was * was, was < tc);
	let edge = (byAcross || byAlong) && all(t == cell) && weatherUnit(s) < wu.drip[0].w;
	var a = select(0.0, wu.drip[2].z, edge);
	let head = lip + f * min(gone, fall);
	let toEye = wu.cam.xyz - head;
	let d = max(length(toEye), 1e-3);
	let reach = wu.drip[2].x;
	a = a * (1.0 - smoothstep(reach * 0.7, reach, d)) * smoothstep(0.4, 1.6, d);
	let px = d / wu.box.w;
	var o: WOut;
	var pos: vec3f;
	if (time < 0.0) {
		// Hanging from the edge, a drop growing till it lets go.
		let r0 = mix(0.02, 0.045, 1.0 + time / hang);
		let r = max(r0, px * 0.9);
		a = a * min(1.0, (r0 * r0) / (r * r));
		let c = vec2f(k.x, k.y * 2.0 - 1.0);
		pos = lip + f * r0 + (wu.right.xyz * c.x + wu.up.xyz * c.y) * r;
		o.uv = c;
		o.look = vec3f(1.0, a, 1.3);
	} else if (time < takes) {
		if (!lands) { a = a * (1.0 - smoothstep(fall * 0.6, fall, gone)); }
		let tail = lip + f * min(goneWas, fall);
		var aside = cross(f, toEye);
		let l = length(aside);
		aside = select(wu.right.xyz, aside / l, l > 1e-6);
		let w = max(${DRIP_WIDTH.toFixed(4)}, px * 0.7);
		a = a * min(1.0, ${DRIP_WIDTH.toFixed(4)} / w);
		pos = mix(tail, head, k.y) + aside * k.x * w;
		o.uv = k;
		o.look = vec3f(0.0, a, 1.1);
	} else {
		// Its splash where it lands: a ring opening as it fades.
		let p = (time - takes) / ${DRIP_SPLASH};
		if (!lands) { a = 0.0; }
		let r = max(0.08 + 0.3 * p, px * 1.5);
		let c = vec2f(k.x, k.y * 2.0 - 1.0);
		pos = head - f * 0.02 + (wu.right.xyz * c.x + wu.up.xyz * (c.y * 0.6 + 0.3)) * r;
		o.uv = c;
		o.look = vec3f(2.0, a * (1.0 - p) * 0.8, 1.2);
	}
	if (o.look.y < 0.002) { pos = head; }
	o.clip = wu.viewProj * vec4f(pos, 1.0);
	if (time < 0.0) {
		// Hanging: in front of the edge's own thickness, which the map does not know, as seen from under it.
		let c = wu.viewProj * vec4f(pos + normalize(wu.cam.xyz - pos) * min(${DRIP_OVER.toFixed(1)}, d * 0.5), 1.0);
		o.clip = vec4f(o.clip.xy * (c.w / o.clip.w), c.z, c.w);
	}
	o.world = pos;
	return o;
}
`;

/** The same for WebGL2, line for line: the falling's uniform `WU`, the maps `roofMap` and `roofUnder`. */
const DRIP_GLSL = `
ivec2 weatherRing(uint m, uint side, uint hole) {
	uint o = (side - hole) / 2u;
	uint band = o * side;
	if (m < band) return ivec2(int(m % side), int(m / side));
	if (m < 2u * band) {
		uint q = m - band;
		return ivec2(int(q % side), int(o + hole + q / side));
	}
	uint q = m - 2u * band;
	uint w = max(2u * o, 1u);
	uint c = q % w;
	return ivec2(int(c >= o ? c + hole : c), int(o + q / w));
}
void weatherDrip(vec2 k, uint n) {
	vec4 D0 = WU[${DRIP_AT / 4}], D1 = WU[${DRIP_AT / 4 + 1}], D2 = WU[${DRIP_AT / 4 + 2}], D3 = WU[${DRIP_AT / 4 + 3}];
	vec4 R1 = WU[${DRIP_AT / 4 + 4}], R2 = WU[${DRIP_AT / 4 + 5}], R0 = WU[${DRIP_AT / 4 + 6}];
	vec4 U = WU[${ROOF_AT / 4}], V = WU[${ROOF_AT / 4 + 1}], F = WU[${ROOF_AT / 4 + 2}];
	float deep = WU[${ROOF_AT / 4 + 3}].x;
	int texels = int(WU[${ROOF_AT / 4 + 3}].z);
	int stride = int(D0.z);
	ivec2 cell;
	uint j = n % ${DRIPS_A_CELL}u;
	if (R1.y > 0.5 && n >= uint(R1.x)) {
		bool ringTwo = R2.y > 0.5 && n >= uint(R2.x);
		vec4 r = ringTwo ? R2 : R1;
		stride = int(r.w);
		uint per = uint(r.w / D0.z) * ${DRIPS_A_CELL}u;
		j = (n - uint(r.x)) % per;
		ivec2 c = weatherRing((n - uint(r.x)) / per, uint(r.y), uint(r.z));
		cell = ivec2(ringTwo ? R0.zw : R0.xy) + c * stride;
	} else {
		uint side = uint(D0.y);
		uint at = n / ${DRIPS_A_CELL}u;
		cell = ivec2(D1.xy) + ivec2(int(at % side), int(at / side)) * stride;
	}
	ivec2 t = clamp(cell, ivec2(0), ivec2(texels - 1) - stride);
	ivec2 g = t + ivec2(D1.zw);
	uint s = weatherHash((uint(g.x) * 0x9e3779b1u) ^ (uint(g.y) * 0x85ebca77u));
	uint own = weatherHash(s + j * 0x68e31da4u);
	float here = texelFetch(roofMap, t, 0).r;
	float across = texelFetch(roofMap, t + ivec2(stride, 0), 0).r;
	float along = texelFetch(roofMap, t + ivec2(0, stride), 0).r;
	bool byAcross = abs(across - here) * deep > ${DRIP_STEP} && min(here, across) < 1.0;
	bool byAlong = abs(along - here) * deep > ${DRIP_STEP} && min(here, along) < 1.0;
	${DRIP_SHARP(true, "byAcross", "(1, 0)", "here", "across")}
	${DRIP_SHARP(true, "byAlong", "(0, 1)", "here", "along")}
	bool firstEdge = byAcross || byAlong;
	if (!firstEdge && D2.w > 0.5) {
		float h2 = texelFetch(roofUnder, t, 0).r;
		float a2 = texelFetch(roofUnder, t + ivec2(stride, 0), 0).r;
		float l2 = texelFetch(roofUnder, t + ivec2(0, stride), 0).r;
		bool x2 = abs(a2 - h2) * deep > ${DRIP_STEP} && min(h2, a2) < 1.0;
		bool y2 = abs(l2 - h2) * deep > ${DRIP_STEP} && min(h2, l2) < 1.0;
		bool pick = x2 && (!y2 || (s & 1u) == 1u);
		ivec2 way = pick ? ivec2(1, 0) : ivec2(0, 1);
		float there2 = pick ? a2 : l2;
		bool higher = there2 < h2;
		ivec2 rim = higher ? t + way * stride : t;
		ivec2 inward = higher ? way : -way;
		ivec2 most = ivec2(texels - 1);
		ivec2 nearAt = clamp(rim + inward * int(D3.x), ivec2(0), most);
		ivec2 farAt = clamp(rim + inward * int(D3.y), ivec2(0), most);
		float nearIn = texelFetch(roofMap, nearAt, 0).r;
		float farIn = texelFetch(roofMap, farAt, 0).r;
		float nearUnder = texelFetch(roofUnder, nearAt, 0).r;
		float farUnder = texelFetch(roofUnder, farAt, 0).r;
		float top2 = min(h2, there2);
		float over = higher ? here : (pick ? across : along);
		float atRim = higher ? (pick ? across : along) : here;
		${UNDER_OPEN(true)}
		if ((x2 || y2) && (top2 - over) * deep > 1.0 && reached) {
			here = h2;
			across = a2;
			along = l2;
			byAcross = x2;
			byAlong = y2;
		}
	}
	bool first = byAcross && (!byAlong || (s & 1u) == 1u);
	float there = first ? across : along;
	float top = min(here, there);
	float foot = max(here, there);
	float speed = length(WU[5].xyz);
	float tc = speed / ${DRIP_GRAVITY};
	float sc = 0.5 * speed * tc;
	float below = foot;
	if (firstEdge && D2.w > 0.5) {
		float under = texelFetch(roofUnder, t + (first ? ivec2(stride, 0) : ivec2(0, stride)) * int(there < here), 0).r;
		if ((foot - under) * deep > ${DRIP_STEP}) below = under;
	}
	bool two = below < foot;
	float stages = two ? 2.0 : 1.0;
	float fall1 = min((below - top) * deep, ${DRIP_MOST}.0);
	float fall2 = min((foot - below) * deep, max(${DRIP_MOST}.0 - fall1, 0.0));
	float takes1 = fall1 < sc ? sqrt(2.0 * fall1 / ${DRIP_GRAVITY}) : tc + (fall1 - sc) / speed;
	float takes2 = fall2 < sc ? sqrt(2.0 * fall2 / ${DRIP_GRAVITY}) : tc + (fall2 - sc) / speed;
	float turn = max(mix(0.3, 0.9, weatherUnit(own + 2u)) / D2.y, takes1 + takes2 + stages * ${(DRIP_SPLASH + DRIP_HANG).toFixed(3)});
	float spare = turn - takes1 - takes2 - stages * ${DRIP_SPLASH};
	float hang = spare * (two ? ${1 - DRIP_GATHER} : 1.0);
	float time = fract(WU[4].w / turn + weatherUnit(own + 3u)) * turn - hang;
	float takes = takes1;
	if (two && time >= takes1 + ${DRIP_SPLASH}) {
		hang = spare * ${DRIP_GATHER};
		time = time - takes1 - ${DRIP_SPLASH} - hang;
		takes = takes2;
		top = below;
	} else {
		foot = below;
	}
	float out_ = float(stride + 1) * 0.5 + (there > here ? 0.6 : -0.6);
	float by = weatherUnit(own + 1u) * float(stride);
	vec2 m = (vec2(t) + (first ? vec2(out_, by) : vec2(by, out_))) / WU[${ROOF_AT / 4 + 3}].z;
	vec3 f = F.xyz * deep;
	vec3 lip = (U.xyz * (m.x - U.w) + V.xyz * (m.y - V.w)) / dot(U.xyz, U.xyz) + f * ((top - F.w) * deep + 0.1);
	float drop = (foot - top) * deep;
	bool lands = foot < 1.0 && drop < ${DRIP_MOST}.0;
	float fall = min(drop, ${DRIP_MOST}.0);
	float now = max(time, 0.0);
	float was = max(time - ${DRIP_STREAK.toFixed(4)}, 0.0);
	float gone = now < tc ? 0.5 * ${DRIP_GRAVITY} * now * now : sc + speed * (now - tc);
	float goneWas = was < tc ? 0.5 * ${DRIP_GRAVITY} * was * was : sc + speed * (was - tc);
	bool edge = (byAcross || byAlong) && all(equal(t, cell)) && weatherUnit(s) < D0.w;
	float a = edge ? D2.z : 0.0;
	vec3 head = lip + f * min(gone, fall);
	vec3 toEye = WU[4].xyz - head;
	float d = max(length(toEye), 1e-3);
	float reach = D2.x;
	a *= (1.0 - smoothstep(reach * 0.7, reach, d)) * smoothstep(0.4, 1.6, d);
	float px = d / WU[7].w;
	vec3 pos;
	if (time < 0.0) {
		float r0 = mix(0.02, 0.045, 1.0 + time / hang);
		float r = max(r0, px * 0.9);
		a *= min(1.0, (r0 * r0) / (r * r));
		vec2 c = vec2(k.x, k.y * 2.0 - 1.0);
		pos = lip + f * r0 + (WU[11].xyz * c.x + WU[12].xyz * c.y) * r;
		vUv = c;
		vLook = vec3(1.0, a, 1.3);
	} else if (time < takes) {
		if (!lands) a *= 1.0 - smoothstep(fall * 0.6, fall, gone);
		vec3 tail = lip + f * min(goneWas, fall);
		vec3 aside = cross(f, toEye);
		float l = length(aside);
		aside = l > 1e-6 ? aside / l : WU[11].xyz;
		float w = max(${DRIP_WIDTH.toFixed(4)}, px * 0.7);
		a *= min(1.0, ${DRIP_WIDTH.toFixed(4)} / w);
		pos = mix(tail, head, k.y) + aside * k.x * w;
		vUv = k;
		vLook = vec3(0.0, a, 1.1);
	} else {
		float p = (time - takes) / ${DRIP_SPLASH};
		if (!lands) a = 0.0;
		float r = max(0.08 + 0.3 * p, px * 1.5);
		vec2 c = vec2(k.x, k.y * 2.0 - 1.0);
		pos = head - f * 0.02 + (WU[11].xyz * c.x + WU[12].xyz * (c.y * 0.6 + 0.3)) * r;
		vUv = c;
		vLook = vec3(2.0, a * (1.0 - p) * 0.8, 1.2);
	}
	if (vLook.y < 0.002) pos = head;
	mat4 vp = mat4(WU[0], WU[1], WU[2], WU[3]);
	gl_Position = vp * vec4(pos, 1.0);
	if (time < 0.0) {
		vec4 c = vp * vec4(pos + normalize(WU[4].xyz - pos) * min(${DRIP_OVER.toFixed(1)}, d * 0.5), 1.0);
		gl_Position = vec4(gl_Position.xy * (c.w / gl_Position.w), c.z, c.w);
	}
	vWorld = pos;
#ifdef LOG_DEPTH
	vDepthW = 1.0 + gl_Position.w;
#endif
}
`;

/**
 * The falling's shaders: vsWeather builds each instance's quad (see the
 * module's note), fsWeather lights it and lays it premultiplied, as the
 * effects are laid, and fsWeatherInk draws it on a SketchbookEffect's page:
 * rain a dash of the page's ink, snow a ring of it.
 */
export const WEATHER_WGSL = /* wgsl */ `
struct WeatherU {
	viewProj: mat4x4f,
	cam: vec4f, fall: vec4f, second: vec4f, box: vec4f,
	light: vec4f, air: vec4f, airColour: vec4f,
	right: vec4f, up: vec4f, ink: vec4f, roof: array<vec4f, 4>, drip: array<vec4f, ${DRIP_BLOCK / 4}>,
};
@group(0) @binding(0) var<uniform> wu: WeatherU;
${ROOF_READ_WGSL}struct WOut {
	@builtin(position) clip: vec4f,
	@location(0) uv: vec2f,
	// x: 1 for a round flake; y: its opacity; z: its brightness.
	@location(1) @interpolate(flat) look: vec3f,
	@location(2) world: vec3f,
};
fn weatherHash(n: u32) -> u32 {
	var x = n;
	x ^= x >> 16u;
	x *= 0x7feb352du;
	x ^= x >> 15u;
	x *= 0x846ca68bu;
	x ^= x >> 16u;
	return x;
}
fn weatherUnit(n: u32) -> f32 { return f32(weatherHash(n) >> 8u) / 16777216.0; }
${DRIP_WGSL}@vertex fn vsWeather(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> WOut {
	var corners = array<vec2f, 6>(
		vec2f(-1.0, 0.0), vec2f(1.0, 0.0), vec2f(1.0, 1.0),
		vec2f(-1.0, 0.0), vec2f(1.0, 1.0), vec2f(-1.0, 1.0),
	);
	let k = corners[vi];
	// Past the falling's instances, the drips off edges.
	if (wu.drip[0].y > 0.5 && ii >= u32(wu.drip[0].x)) { return weatherDrip(k, ii - u32(wu.drip[0].x)); }
	let s = ii * 5u + 0x9e37u;
	let place = vec3f(weatherUnit(s), weatherUnit(s + 1u), weatherUnit(s + 2u));
	let jitter = weatherUnit(s + 3u);
	let kind = wu.second.w;
	// Snow: every one a flake. Sleet: every other one a pellet, a short thick streak.
	let flake = kind > 0.5 && kind < 1.5;
	let pellet = kind > 1.5 && (ii & 1u) == 1u;
	let v = select(wu.fall.xyz, wu.second.xyz, flake || pellet) * (0.85 + 0.3 * jitter);
	let reach = wu.box.x;
	let side = reach * 2.0;
	let t = wu.cam.w;
	var p = place * side + v * t;
	var sway = vec3f(0.0);
	if (flake) {
		let ph = jitter * 6.2832;
		sway = vec3f(sin(t * 1.7 + ph), 0.0, cos(t * 1.3 + ph * 1.7)) * 0.35;
		p = p + sway;
	}
	// Wrapped into the cube round the eye.
	let lo = wu.cam.xyz - vec3f(reach);
	p = lo + (p - lo) - side * floor((p - lo) / side);
	// To the roof or the ground under it, from the line it falls along (a flake's without its
	// sway, or it would come and go at a roof's edge): see weatherRoof.ts.
	var room = weatherRoom(p - sway);
	// Its line cut over the eye's level and the eye under cover: never seen, so it falls farther out.
	// By its line, not where it is on it, so that it does not change over as it falls.
	var wide = 1.0;
	if (room < 9999.0 && p.y - sway.y + room * wu.roof[2].y * wu.roof[3].x > wu.cam.y + 1.0 && jitter < weatherUnder()) {
		wide = ${WIDER}.0;
		let out = wu.cam.xyz - vec3f(reach * wide);
		p = place.yzx * side * wide + v * t + sway;
		p = out + (p - out) - side * wide * floor((p - out) / (side * wide));
		room = weatherRoom(p - sway);
	}
	let toEye = wu.cam.xyz - p;
	let d = max(length(toEye), 1e-3);
	// Gone before the cube's edge, so none pops as it wraps, and near the eye.
	var a = (1.0 - smoothstep(reach * wide * 0.55, reach * wide * 0.95, d)) * smoothstep(0.4, 1.6, d);
	// Farther out, only past where the rest thin away.
	if (wide > 1.0) { a = a * smoothstep(reach * 0.3, reach * 0.6, d); }
	// Studs a pixel covers this far off.
	let px = d / wu.box.w;
	// As ink on a page (up.w 1): a pen's width, a few pixels at most, and none close by.
	let inked = wu.up.w > 0.5;
	if (inked) { a = a * smoothstep(3.0, 6.0, d); }
	var o: WOut;
	var pos: vec3f;
	if (flake) {
		let r0 = wu.box.z * (0.7 + 0.6 * jitter);
		let r = select(max(r0, px * 0.9), clamp(r0, px * 2.0, px * 4.5), inked);
		a = a * min(1.0, (r0 * r0) / (r * r)) * smoothstep(0.0, 0.4, room);
		let c = vec2f(k.x, k.y * 2.0 - 1.0);
		pos = p + (wu.right.xyz * c.x + wu.up.xyz * c.y) * r;
		o.uv = c;
		o.look = vec3f(1.0, a, 0.85 + 0.3 * jitter);
	} else {
		let tail = p - v * wu.box.y * select(1.0, 0.45, pellet);
		let along = p - tail;
		// What of it, from the tail, is still over the roof it meets.
		let over = clamp(1.0 + (room + 0.1) / max(length(along), 1e-3), 0.0, 1.0);
		if (over <= 0.0) { a = 0.0; }
		var across = cross(along, toEye);
		let l = length(across);
		across = select(wu.right.xyz, across / l, l > 1e-6);
		let w0 = wu.box.z * select(1.0, 2.2, pellet);
		let w = select(max(w0, px * 0.7), clamp(w0, px * 0.6, px * 1.3), inked);
		a = a * min(1.0, w0 / w);
		pos = mix(tail, p, k.y * over) + across * k.x * w;
		o.uv = vec2f(k.x, k.y * over);
		o.look = vec3f(0.0, a, select(0.8 + 0.4 * jitter, 1.25, pellet));
	}
	// Nothing to see: its corners at one point, no pixels drawn.
	if (a < 0.002) { pos = p; }
	o.clip = wu.viewProj * vec4f(pos, 1.0);
	o.world = pos;
	return o;
}
// Stephen Hill's fit of the ACES curve, as BakingLab (MIT) has it: the place's own display curve.
fn weatherAces(colour: vec3f) -> vec3f {
	let v = min(colour, vec3f(60000.0));
	let a = v * (v + 0.0245786) - 0.000090537;
	let b = v * (0.983729 * v + 0.4329510) + 0.238081;
	return clamp(a / b, vec3f(0.0), vec3f(1.0));
}
// Its shape's cover at a pixel: a drip's splash, a soft disc, or a streak soft across and fading to its tail.
fn weatherShape(i: WOut) -> f32 {
	let uv = i.uv;
	if (i.look.x > 1.5) { return ${SPLASH_SHAPE}; }
	if (i.look.x > 0.5) { return 1.0 - smoothstep(0.35, 1.0, length(i.uv)); }
	return (1.0 - smoothstep(0.2, 1.0, abs(i.uv.x))) * (0.2 + 0.8 * i.uv.y);
}
@fragment fn fsWeather(i: WOut) -> @location(0) vec4f {
	let a = weatherShape(i) * i.look.y * wu.light.w;
	let d = distance(i.world, wu.cam.xyz);
	var air: f32;
	if (wu.air.z > 0.5) { air = clamp((d - wu.air.x) / max(wu.air.y - wu.air.x, 1.0), 0.0, 1.0); }
	else { air = 1.0 - exp(-d * wu.air.w); }
	let c = mix(wu.light.rgb * i.look.z, wu.airColour.rgb, air);
	let shown = pow(weatherAces(c * wu.airColour.w), vec3f(1.0 / 2.2));
	return vec4f(shown * a, a);
}
// On a SketchbookEffect's page: rain a dash of ink, its tail left bare; snow a ring.
@fragment fn fsWeatherInk(i: WOut) -> @location(0) vec4f {
	var cover: f32;
	if (i.look.x > 0.5) {
		let r = length(i.uv);
		cover = 1.0 - smoothstep(0.12, 0.3, abs(r - 0.62));
	} else {
		cover = (1.0 - smoothstep(0.35, 1.0, abs(i.uv.x))) * smoothstep(0.35, 0.55, i.uv.y);
	}
	let a = cover * min(1.0, i.look.y * 1.6) * wu.ink.a;
	return vec4f(wu.ink.rgb * a, a);
}
`;

// -- the surfaces ---------------------------------------------------------------

/** Words of the surfaces' uniform, in the place's uniform past its struct: see weatherCoverBlock. */
export const WEATHER_COVER_BLOCK = 16;
/** Studs a splash's cell is across: a ring at most in each, at a time. */
const SPLASH_CELL = 0.9;
/** Studs from the camera splashes are drawn to. */
const SPLASH_REACH = 45;

/**
 * The surfaces' uniform, WEATHER_COVER_BLOCK words: Wetness, SnowCover,
 * the splashes' rate (0 none) and the time; the snow's colour (linear,
 * Color over a white a little blue) and the rain's Intensity; and the
 * splashes' cell and reach, and 1 for Roswaal's deep puddles (`q`'s
 * pools, from Level 22); and how the map of see-through roofs is read
 * (coverView), noughts without one.
 */
export function weatherCoverBlock(
	w: WeatherSettings,
	seconds: number,
	cover: CoverView | null = null,
	q: WeatherQuality | null = null,
): Float32Array {
	const time = ((seconds % TIME_WRAP) + TIME_WRAP) % TIME_WRAP;
	const rate = weatherSplashes(w) ? 0.6 + 1.6 * Math.min(1, w.intensity) : 0;
	const snow = [0.86, 0.9, 0.95].map((v, k) => v * (w.colour[k] ?? 1));
	return new Float32Array([
		Math.min(1, Math.max(0, w.wetness)),
		Math.min(1, Math.max(0, w.snowCover)),
		rate,
		time,
		...snow,
		Math.min(1, w.intensity),
		1 / SPLASH_CELL,
		SPLASH_REACH,
		q?.pools ? 1 : 0,
		0,
		...(cover?.words ?? [0, 0, 0, 0]),
	]);
}

/** Studs under the water a deep puddle's bed is drawn as, for its far bank seen through it. */
const POOL_DEPTH = 0.35;
/** Studs across the larger of a deep puddle's two noises, and the smaller's. */
const POOL_SIZE = [11, 3.4] as const;

/**
 * Roswaal's deep puddles, from Level 22 (WeatherQuality.pools), inside
 * weatherCover: about twice as large, on level ground only, deeper toward
 * their middles, which mirror more and show a darker bed; the far bank seen
 * through the water, where the eye's line meets a bed POOL_DEPTH down past
 * the puddle's edge; and a bright line at the water's edge. The noise is
 * worked out, as the puddles' is: no texture read.
 */
const POOL_WGSL = /* wgsl */ `		let level = smoothstep(0.975, 0.995, up);
		let lowPool = 0.3 + 0.12 * k0.x;
		var inside = -1.0;
		var bankIn = -1.0;
		if (far < 1.0 && level > 0.0 && k0.x > 0.0) {
			let pool = mix(noise2(p.xz / ${POOL_SIZE[0]}.0) * 0.75 + noise2(p.xz / ${POOL_SIZE[1]}) * 0.25, 0.5, far);
			inside = lowPool - pool;
			let bed = p.xz - v.xz / max(v.y, 0.3) * (${POOL_DEPTH} * clamp(inside / 0.1, 0.0, 1.0));
			bankIn = lowPool - mix(noise2(bed / ${POOL_SIZE[0]}.0) * 0.75 + noise2(bed / ${POOL_SIZE[1]}) * 0.25, 0.5, far);
		}
		puddle = level * smoothstep(-0.015, 0.015, inside) * wet;
		weatherPool = clamp(inside / 0.1, 0.0, 1.0) * puddle;
		// What it mirrors, read nearer wherever it is a puddle at all.
		weatherNear = smoothstep(0.0, 0.25, puddle);
		let bank = (1.0 - smoothstep(-0.02, 0.01, bankIn)) * puddle;
		weatherDeep = weatherPool * 0.35 + bank * 0.25;
		meniscus = (1.0 - smoothstep(0.0, 0.01, abs(inside))) * level * wet;
`;

/** The same for WebGL2. */
const POOL_GLSL = `		float level = smoothstep(0.975, 0.995, up);
		float lowPool = 0.3 + 0.12 * k0.x;
		float inside = -1.0;
		float bankIn = -1.0;
		if (far < 1.0 && level > 0.0 && k0.x > 0.0) {
			float pool = mix(noise2(p.xz / ${POOL_SIZE[0]}.0) * 0.75 + noise2(p.xz / ${POOL_SIZE[1]}) * 0.25, 0.5, far);
			inside = lowPool - pool;
			vec2 bed = p.xz - v.xz / max(v.y, 0.3) * (${POOL_DEPTH} * clamp(inside / 0.1, 0.0, 1.0));
			bankIn = lowPool - mix(noise2(bed / ${POOL_SIZE[0]}.0) * 0.75 + noise2(bed / ${POOL_SIZE[1]}) * 0.25, 0.5, far);
		}
		puddle = level * smoothstep(-0.015, 0.015, inside) * wet;
		weatherPool = clamp(inside / 0.1, 0.0, 1.0) * puddle;
		// What it mirrors, read nearer wherever it is a puddle at all.
		weatherNear = smoothstep(0.0, 0.25, puddle);
		float bank = (1.0 - smoothstep(-0.02, 0.01, bankIn)) * puddle;
		weatherDeep = weatherPool * 0.35 + bank * 0.25;
		meniscus = (1.0 - smoothstep(0.0, 0.01, abs(inside))) * level * wet;
`;

/**
 * The surfaces' WGSL, appended to a lit pipeline's module (weatherShader):
 * `u.weather` the uniform above. weatherCover gives a pixel's wetness, its
 * snow, its puddle and its splash's ring, and leaves the snow, the mirror a
 * puddle adds and the ring's bend of the normal for what surface() reads
 * after (weatherSnow, weatherMirror, weatherBend).
 */
const weatherCoverWgsl = (layer: number) => /* wgsl */ `
${coverReadWgsl(layer)}var<private> weatherSnow: f32 = 0.0;
var<private> weatherMirror: f32 = 0.0;
var<private> weatherBend: vec3f = vec3f(0.0);
// A deep puddle's (from Level 22): how much darker its bed shows, and how
// much of what it mirrors is near it, for the cube's read (weatherSeen).
var<private> weatherDeep: f32 = 0.0;
var<private> weatherPool: f32 = 0.0;
var<private> weatherNear: f32 = 0.0;
var<private> weatherNearNow: f32 = 0.0;
// A surface's weather (weather.ts): x wet, y snow, z puddle, w splash.
fn weatherCover(p: vec3f, n: vec3f, v: vec3f, vis: f32, d: f32) -> vec4f {
	let k0 = u.weather[0];
	let k2 = u.weather[2];
	// Only where the sky reaches: under a roof it stays dry, and under Glass, which the sky's light goes through.
	var open = smoothstep(0.2, 0.55, vis);
	if (open <= 0.0) { return vec4f(0.0); }
	open *= weatherOpen(p);
	if (open <= 0.0) { return vec4f(0.0); }
	let up = n.y;
	let s = k0.y;
	let flatness = smoothstep(0.93, 0.99, up);
	// The patches' noise only where snow may lie or a puddle form, and near
	// enough to be seen: past that, the mean, as a walls-and-roofs street is
	// mostly walls and a far noise only shimmers.
	var spread = 0.5;
	let far = smoothstep(80.0, 300.0, d);
	if (far < 1.0 && ((s > 0.0 && up > 0.3) || (flatness > 0.0 && k0.x > 0.0))) {
		spread = mix(noise2(p.xz / 4.5) * 0.7 + noise2(p.xz / 1.6) * 0.3, 0.5, far);
	}
	// Snow on what faces up, onto steeper slopes the more there is, patchy where there is little.
	let slope = smoothstep(mix(0.9, 0.42, s), mix(0.97, 0.58, s), up + (spread - 0.5) * 0.22);
	let snow = slope * clamp(s * 1.6 - (1.0 - spread) * 0.6, 0.0, 1.0) * open;
	// Wet everywhere the sky reaches, least underneath; puddles where flat ground is low.
	let wet = k0.x * open * (0.55 + 0.45 * clamp(up + 0.5, 0.0, 1.0)) * (1.0 - snow);
	// About a quarter of flat ground at Wetness 1, a tenth at a half.
	let low = 0.28 + 0.14 * k0.x;
	var puddle = flatness * (1.0 - smoothstep(low - 0.025, low + 0.025, spread)) * wet;
	var meniscus = 0.0;
	if (k2.z > 0.5) {
${POOL_WGSL}	}
	var ring = 0.0;
	if (k0.z > 0.0 && flatness > 0.0 && wet > 0.0 && d < k2.y) {
		let q = p.xz * k2.x;
		let c = floor(q);
		let h = hash2(c);
		// Some cells at a time, more the harder it rains, each ring in its turn.
		let phase = fract(k0.w * k0.z * (0.7 + 0.6 * h.y) + h.x * 7.31);
		let centre = c + 0.3 + 0.4 * h;
		let off = q - centre;
		let r = length(off);
		let at = phase * 0.32;
		let band = 1.0 - smoothstep(0.0, 0.045, abs(r - at));
		let live = step(h.y, 0.35 + 0.65 * u.weather[1].w);
		// Not under a roof's edge or a bridge, damp from the sky at its sides but with nothing landing on it.
		let lands = smoothstep(0.38, 0.55, vis) * open;
		ring = band * (1.0 - phase) * live * lands * flatness * (1.0 - smoothstep(k2.y * 0.6, k2.y, d));
		weatherBend = vec3f(off.x, 0.0, off.y) / max(r, 1e-3) * ring * 0.5;
	}
	weatherSnow = snow;
	let glance = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0);
	weatherMirror = puddle * (0.35 + 0.55 * glance) + wet * glance * 0.18 + ring * 0.1;
	if (k2.z > 0.5) {
		// Deep water mirrors more of what is over it; its shallow edge shows its bed.
		weatherMirror = puddle * (0.45 + 0.5 * glance) * (0.7 + 0.3 * weatherPool) + wet * glance * 0.18 + ring * 0.1 + meniscus * 0.15;
		ring = max(ring, meniscus * 0.6);
	}
	return vec4f(wet, snow, puddle, ring);
}
// What a puddle mirrors: as envSees, but the cube read nearer, as much as it is a deep puddle's.
fn weatherSeen(p: vec3f, r: vec3f, vis: f32) -> vec3f {
	weatherNearNow = weatherNear;
	let s = envSees(p, r, vis, 0.0);
	weatherNearNow = 0.0;
	return s;
}
`;

/** What a mirror's share reads in surface(), and in WebGL2's main program: a puddle's reads nearer. */
const MIRROR_SEEN = "envSees(i.world, r, vis, 0.0)";
const MIRROR_SEEN_GL = "envSees(world, r, vis, 0.0)";
/**
 * The cube's read's sphere, round where it was drawn from: a deep puddle's
 * (weatherNearNow) is twice as far out as the puddle and some, so what is
 * near it is mirrored under it, not as far off as the sky.
 */
const SCENE_RADIUS = /(let|float) radius = (max\(\d+\.0, length\(o\) \+ 50\.0\));/;
const nearer = (_all: string, kind: string, far: string) =>
	`${kind} radius = mix(${far}, length(o) + 24.0, weatherNearNow);`;

/** Where surface()'s lighting reads the sky's reach: the surfaces' weather goes after it. */
const AFTER_VIS = "let vis = skyAt(i, n);";
/** Where it works out a metal's share of the light, a mirror's share, and what is reflected. */
const METAL_SHARE = "let metalShare = max(a.z * 2.0 - 1.0, 0.0);";
const MIRROR_OF = "var mirror = select(shine, 0.0, a.z > 0.5);";
const REFLECTED = "let r = reflect(-v, n);";

/**
 * A lit pipeline's module text with a WeatherEffect's surfaces, from the
 * place's (`text`, its uniform's struct ending as `uEnd`, and whether it
 * already has the clouds' shadows' words, `shaded`): the struct gains the
 * surfaces' words after the clouds' shadows' (their room kept whether or
 * not they are read), and surface() is wet and white after the sky's reach
 * is read: wet darkens the albedo and adds a tight highlight, snow takes
 * the albedo to its colour, damps the highlight, the metal and the mirror,
 * puddles mirror, and a splash bends what is reflected. `coverLayer`: the
 * layer of the sky's maps see-through roofs are in.
 */
export function weatherShader(
	text: string,
	uEnd: string,
	shadeEnd: string,
	shaded: boolean,
	coverLayer: number,
): string {
	const withWords = shaded
		? text.replace(
				shadeEnd,
				shadeEnd.replace("\n};", `\n\tweather: array<vec4f, ${WEATHER_COVER_BLOCK / 4}>,\n};`),
			)
		: text.replace(
				uEnd,
				uEnd.replace(
					"\n};",
					`\n\tcloudShade: array<vec4f, ${CLOUD_SHADE_BLOCK / 4}>,\n\tweather: array<vec4f, ${WEATHER_COVER_BLOCK / 4}>,\n};`,
				),
			);
	const start = withWords.indexOf("fn surface(i: VOut) -> vec4f {");
	const end = withWords.indexOf("\nfn ", start + 10);
	if (start < 0 || end < 0)
		throw new Error("surface() is not in the place's shader as the weather expects");
	const body = withWords.slice(start, end);
	const once = (s: string, find: string) => {
		if (s.split(find).length !== 2)
			throw new Error(`surface() has no single "${find}" for the weather`);
		return s;
	};
	const wetBody = once(
		once(once(once(once(body, AFTER_VIS), METAL_SHARE), MIRROR_OF), REFLECTED),
		MIRROR_SEEN,
	)
		.replace(
			AFTER_VIS,
			`${AFTER_VIS}
		// A WeatherEffect's surfaces: wet and white where the sky reaches (weather.ts).
		let wc = weatherCover(i.world, n, v, vis, d);
		albedo = mix(albedo * (1.0 - 0.42 * wc.x) * (1.0 - weatherDeep), u.weather[1].rgb, wc.y);
		if (has(${FEATURE_BIT.highlights}u)) {
			let wn = normalize(n + weatherBend);
			let wetShine = pow(max(dot(wn, h), 0.0), 90.0) * (0.05 + 0.55 * wc.z + 0.6 * wc.w) * wc.x;
			spec = mix(max(spec, wetShine), pow(max(dot(n, h), 0.0), 10.0) * 0.06, wc.y);
		}`,
		)
		.replace(METAL_SHARE, "let metalShare = max(a.z * 2.0 - 1.0, 0.0) * (1.0 - weatherSnow);")
		.replace(
			MIRROR_OF,
			"var mirror = max(select(shine, 0.0, a.z > 0.5) * (1.0 - weatherSnow), weatherMirror);",
		)
		.replace(REFLECTED, "let r = reflect(-v, normalize(n + weatherBend));")
		// What a puddle mirrors: the cube read nearer (weatherSeen).
		.replace(MIRROR_SEEN, "weatherSeen(i.world, r, vis)");
	if (!withWords.includes(`weather: array<vec4f, ${WEATHER_COVER_BLOCK / 4}>,`))
		throw new Error("the place's uniform's struct is not as the weather expects");
	// The cube's read, before surface() or after it.
	const head = withWords.slice(0, start);
	const tail = withWords.slice(end);
	const at = head.match(SCENE_RADIUS) ? 0 : 1;
	if ([head, tail].filter((t) => SCENE_RADIUS.test(t)).length !== 1)
		throw new Error("the cube's read is not in the place's shader as the weather expects");
	const near = (t: string) => t.replace(SCENE_RADIUS, nearer);
	return (
		(at === 0 ? near(head) : head) +
		wetBody +
		(at === 1 ? near(tail) : tail) +
		weatherCoverWgsl(coverLayer)
	);
}

// -- WebGL2 ---------------------------------------------------------------------

/**
 * The falling for WebGL2: vsWeather and fsWeather's arithmetic, line for
 * line, the uniform `WU` (weatherBlock's words). LOG_DEPTH where the depth
 * is not reversed: as effectsGl.ts writes it, logarithmic, with `logFar`.
 */
export const WEATHER_VS_GLSL = `#version 300 es
precision highp float;
precision highp int;
uniform vec4 WU[${WEATHER_BLOCK / 4}];
out vec2 vUv; flat out vec3 vLook; out vec3 vWorld;
#ifdef LOG_DEPTH
out float vDepthW;
#endif
const vec2 CORNERS[6] = vec2[6](vec2(-1.0, 0.0), vec2(1.0, 0.0), vec2(1.0, 1.0), vec2(-1.0, 0.0), vec2(1.0, 1.0), vec2(-1.0, 1.0));
uint weatherHash(uint n) {
	uint x = n;
	x ^= x >> 16u;
	x *= 0x7feb352du;
	x ^= x >> 15u;
	x *= 0x846ca68bu;
	x ^= x >> 16u;
	return x;
}
float weatherUnit(uint n) { return float(weatherHash(n) >> 8u) / 16777216.0; }
${roofReadGlsl(ROOF_AT / 4)}${DRIP_GLSL}void main() {
	vec2 k = CORNERS[gl_VertexID];
	uint ii = uint(gl_InstanceID);
	// Past the falling's instances, the drips off edges.
	if (WU[${DRIP_AT / 4}].y > 0.5 && ii >= uint(WU[${DRIP_AT / 4}].x)) {
		weatherDrip(k, ii - uint(WU[${DRIP_AT / 4}].x));
		return;
	}
	uint s = ii * 5u + 0x9e37u;
	vec3 place = vec3(weatherUnit(s), weatherUnit(s + 1u), weatherUnit(s + 2u));
	float jitter = weatherUnit(s + 3u);
	float kind = WU[6].w;
	bool flake = kind > 0.5 && kind < 1.5;
	bool pellet = kind > 1.5 && (ii & 1u) == 1u;
	vec3 v = (flake || pellet ? WU[6].xyz : WU[5].xyz) * (0.85 + 0.3 * jitter);
	float reach = WU[7].x;
	float side = reach * 2.0;
	float t = WU[4].w;
	vec3 p = place * side + v * t;
	vec3 sway = vec3(0.0);
	if (flake) {
		float ph = jitter * 6.2832;
		sway = vec3(sin(t * 1.7 + ph), 0.0, cos(t * 1.3 + ph * 1.7)) * 0.35;
		p += sway;
	}
	vec3 lo = WU[4].xyz - vec3(reach);
	p = lo + (p - lo) - side * floor((p - lo) / side);
	float room = weatherRoom(p - sway);
	float wide = 1.0;
	if (room < 9999.0 && p.y - sway.y + room * WU[${ROOF_AT / 4 + 2}].y * WU[${ROOF_AT / 4 + 3}].x > WU[4].y + 1.0 && jitter < weatherUnder()) {
		wide = ${WIDER}.0;
		vec3 outer = WU[4].xyz - vec3(reach * wide);
		p = place.yzx * side * wide + v * t + sway;
		p = outer + (p - outer) - side * wide * floor((p - outer) / (side * wide));
		room = weatherRoom(p - sway);
	}
	vec3 toEye = WU[4].xyz - p;
	float d = max(length(toEye), 1e-3);
	float a = (1.0 - smoothstep(reach * wide * 0.55, reach * wide * 0.95, d)) * smoothstep(0.4, 1.6, d);
	if (wide > 1.0) a *= smoothstep(reach * 0.3, reach * 0.6, d);
	float px = d / WU[7].w;
	vec3 pos;
	if (flake) {
		float r0 = WU[7].z * (0.7 + 0.6 * jitter);
		float r = max(r0, px * 0.9);
		a *= min(1.0, (r0 * r0) / (r * r)) * smoothstep(0.0, 0.4, room);
		vec2 c = vec2(k.x, k.y * 2.0 - 1.0);
		pos = p + (WU[11].xyz * c.x + WU[12].xyz * c.y) * r;
		vUv = c;
		vLook = vec3(1.0, a, 0.85 + 0.3 * jitter);
	} else {
		vec3 tail = p - v * WU[7].y * (pellet ? 0.45 : 1.0);
		vec3 along = p - tail;
		float over = clamp(1.0 + (room + 0.1) / max(length(along), 1e-3), 0.0, 1.0);
		if (over <= 0.0) a = 0.0;
		vec3 across = cross(along, toEye);
		float l = length(across);
		across = l > 1e-6 ? across / l : WU[11].xyz;
		float w0 = WU[7].z * (pellet ? 2.2 : 1.0);
		float w = max(w0, px * 0.7);
		a *= min(1.0, w0 / w);
		pos = mix(tail, p, k.y * over) + across * k.x * w;
		vUv = vec2(k.x, k.y * over);
		vLook = vec3(0.0, a, pellet ? 1.25 : 0.8 + 0.4 * jitter);
	}
	if (a < 0.002) pos = p;
	mat4 viewProj = mat4(WU[0], WU[1], WU[2], WU[3]);
	gl_Position = viewProj * vec4(pos, 1.0);
	vWorld = pos;
#ifdef LOG_DEPTH
	vDepthW = 1.0 + gl_Position.w;
#endif
}`;

export const WEATHER_FS_GLSL = `#version 300 es
precision highp float;
uniform vec4 WU[${WEATHER_BLOCK / 4}];
in vec2 vUv; flat in vec3 vLook; in vec3 vWorld;
#ifdef LOG_DEPTH
in float vDepthW; uniform float logFar;
#endif
out vec4 o;
vec3 weatherAces(vec3 colour) {
	vec3 v = min(colour, vec3(60000.0));
	vec3 a = v * (v + 0.0245786) - 0.000090537;
	vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
	return clamp(a / b, 0.0, 1.0);
}
void main() {
#ifdef LOG_DEPTH
	gl_FragDepth = log2(max(vDepthW, 1e-6)) * logFar;
#endif
	vec2 uv = vUv;
	float shape = vLook.x > 1.5
		? ${SPLASH_SHAPE}
		: vLook.x > 0.5
			? 1.0 - smoothstep(0.35, 1.0, length(vUv))
			: (1.0 - smoothstep(0.2, 1.0, abs(vUv.x))) * (0.2 + 0.8 * vUv.y);
	float a = shape * vLook.y * WU[8].w;
	float d = distance(vWorld, WU[4].xyz);
	float air = WU[9].z > 0.5 ? clamp((d - WU[9].x) / max(WU[9].y - WU[9].x, 1.0), 0.0, 1.0) : 1.0 - exp(-d * WU[9].w);
	vec3 c = mix(WU[8].rgb * vLook.z, WU[10].rgb, air);
	o = vec4(pow(weatherAces(c * WU[10].w), vec3(1.0 / 2.2)) * a, a);
}`;

/**
 * The surfaces for WebGL2's main program: weatherCover's arithmetic, line
 * for line, the uniform `weather` (weatherCoverBlock's words).
 */
const weatherCoverGlsl = (layer: number) => `
uniform vec4 weather[${WEATHER_COVER_BLOCK / 4}];
${coverReadGlsl(layer)}float weatherSnow = 0.0;
float weatherMirror = 0.0;
vec3 weatherBend = vec3(0.0);
float weatherDeep = 0.0;
float weatherPool = 0.0;
float weatherNear = 0.0;
vec4 weatherCover(vec3 p, vec3 n, vec3 v, float vis, float d) {
	vec4 k0 = weather[0];
	vec4 k2 = weather[2];
	float open = smoothstep(0.2, 0.55, vis);
	if (open <= 0.0) return vec4(0.0);
	open *= weatherOpen(p);
	if (open <= 0.0) return vec4(0.0);
	float up = n.y;
	float s = k0.y;
	float flatness = smoothstep(0.93, 0.99, up);
	float spread = 0.5;
	float far = smoothstep(80.0, 300.0, d);
	if (far < 1.0 && ((s > 0.0 && up > 0.3) || (flatness > 0.0 && k0.x > 0.0))) {
		spread = mix(noise2(p.xz / 4.5) * 0.7 + noise2(p.xz / 1.6) * 0.3, 0.5, far);
	}
	float slope = smoothstep(mix(0.9, 0.42, s), mix(0.97, 0.58, s), up + (spread - 0.5) * 0.22);
	float snow = slope * clamp(s * 1.6 - (1.0 - spread) * 0.6, 0.0, 1.0) * open;
	float wet = k0.x * open * (0.55 + 0.45 * clamp(up + 0.5, 0.0, 1.0)) * (1.0 - snow);
	float low = 0.28 + 0.14 * k0.x;
	float puddle = flatness * (1.0 - smoothstep(low - 0.025, low + 0.025, spread)) * wet;
	float meniscus = 0.0;
	if (k2.z > 0.5) {
${POOL_GLSL}	}
	float ring = 0.0;
	if (k0.z > 0.0 && flatness > 0.0 && wet > 0.0 && d < k2.y) {
		vec2 q = p.xz * k2.x;
		vec2 c = floor(q);
		vec2 h = hash2(c);
		float phase = fract(k0.w * k0.z * (0.7 + 0.6 * h.y) + h.x * 7.31);
		vec2 centre = c + 0.3 + 0.4 * h;
		vec2 off = q - centre;
		float r = length(off);
		float at = phase * 0.32;
		float band = 1.0 - smoothstep(0.0, 0.045, abs(r - at));
		float live = step(h.y, 0.35 + 0.65 * weather[1].w);
		float lands = smoothstep(0.38, 0.55, vis) * open;
		ring = band * (1.0 - phase) * live * lands * flatness * (1.0 - smoothstep(k2.y * 0.6, k2.y, d));
		weatherBend = vec3(off.x, 0.0, off.y) / max(r, 1e-3) * ring * 0.5;
	}
	weatherSnow = snow;
	float glance = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0);
	weatherMirror = puddle * (0.35 + 0.55 * glance) + wet * glance * 0.18 + ring * 0.1;
	if (k2.z > 0.5) {
		weatherMirror = puddle * (0.45 + 0.5 * glance) * (0.7 + 0.3 * weatherPool) + wet * glance * 0.18 + ring * 0.1 + meniscus * 0.15;
		ring = max(ring, meniscus * 0.6);
	}
	return vec4(wet, snow, puddle, ring);
}
vec3 weatherSeen(vec3 p, vec3 r, float vis) {
	weatherNearNow = weatherNear;
	vec3 s = envSees(p, r, vis, 0.0);
	weatherNearNow = 0.0;
	return s;
}
`;

/** Where WebGL2's main program reads the sky's reach, a metal's share, a mirror's, and what is reflected. */
const AFTER_VIS_GL = "float vis = skyVisibility(world, n);";
const METAL_SHARE_GL = "float metalShare = max(a.z * 2.0 - 1.0, 0.0);";
const MIRROR_OF_GL = "float mirror = a.z > 0.5 ? 0.0 : shine;";
const REFLECTED_GL = "vec3 r = reflect(-v, n);";
/** Where WebGL2's main program declares the cube's read: the weather's word for it goes before. */
const SCENE_DECLARED_GL = "vec4 sceneSees(vec3 p, vec3 dir, float lod) {";

/**
 * WebGL2's main program's fragment shader with a WeatherEffect's surfaces,
 * as weatherShader makes WebGPU's: the cover's function before `before`
 * (a function of the program's after its noise), and the same reads after
 * the sky's reach. `fs` itself is left as it is.
 */
export function weatherGlsl(fs: string, before: string, coverLayer: number): string {
	for (const find of [
		AFTER_VIS_GL,
		METAL_SHARE_GL,
		MIRROR_OF_GL,
		REFLECTED_GL,
		MIRROR_SEEN_GL,
		SCENE_DECLARED_GL,
		before,
	])
		if (fs.split(find).length !== 2)
			throw new Error(`the main program has no single "${find}" for the weather`);
	if (!SCENE_RADIUS.test(fs))
		throw new Error("the main program's cube read is not as the weather expects");
	return fs
		.replace(SCENE_DECLARED_GL, `float weatherNearNow = 0.0;\n${SCENE_DECLARED_GL}`)
		.replace(SCENE_RADIUS, nearer)
		.replace(MIRROR_SEEN_GL, "weatherSeen(world, r, vis)")
		.replace(before, weatherCoverGlsl(coverLayer) + before)
		.replace(
			AFTER_VIS_GL,
			`${AFTER_VIS_GL}
		vec4 wc = weatherCover(world, n, v, vis, d);
		albedo = mix(albedo * (1.0 - 0.42 * wc.x) * (1.0 - weatherDeep), weather[1].rgb, wc.y);
		if (has(${FEATURE_BIT.highlights})) {
			vec3 wn = normalize(n + weatherBend);
			float wetShine = pow(max(dot(wn, h), 0.0), 90.0) * (0.05 + 0.55 * wc.z + 0.6 * wc.w) * wc.x;
			spec = mix(max(spec, wetShine), pow(max(dot(n, h), 0.0), 10.0) * 0.06, wc.y);
		}`,
		)
		.replace(METAL_SHARE_GL, "float metalShare = max(a.z * 2.0 - 1.0, 0.0) * (1.0 - weatherSnow);")
		.replace(
			MIRROR_OF_GL,
			"float mirror = max((a.z > 0.5 ? 0.0 : shine) * (1.0 - weatherSnow), weatherMirror);",
		)
		.replace(REFLECTED_GL, "vec3 r = reflect(-v, normalize(n + weatherBend));");
}
