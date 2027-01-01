/**
 * Quality levels: Automatic and Level 1–21, as Studio's Enum.QualityLevel.
 * A level sets the Rendering panel's switches, the antialiasing, how far
 * parts are drawn, how far the sun's shadows reach and the size of their
 * maps. The render scale is its own setting, since 1.1.0.
 *
 * The render distances and the bands where glow and sharp shadows begin were
 * fitted to Studio's screen captures at each EditQualityLevel (22 Nov 2026):
 * rows of Neon cubes out to 9,750 studs, and one spot for light. Antialiasing
 * is this viewer's own: it is one of a tablet's biggest costs.
 */

import { lowMemory, touchScreen } from "../../touch.js";
import type { AntialiasMode } from "./antialias.js";
import { grassAtLevel } from "./grass.js";
import { ROSWAAL_TOP, STUDIO_TOP } from "./levels.js";
import { painterlyAtLevel, painterlyCaps } from "./painterly.js";
import { featuresAtLevel, type RenderFeatures } from "./renderFeatures.js";
import { sketchbookAtLevel } from "./sketchbook.js";
import { ssrQuality } from "./ssr.js";
import { untileAtLevel } from "./terrainUntile.js";
import { GLOW_COARSE_RATIO, type ViewQuality } from "./view.js";
import { weatherAtLevel } from "./weather.js";

export interface QualityLevel {
	level: number;
	/** How far from the camera parts are drawn, in studs; null, all of them. */
	distance: number | null;
	/**
	 * Antialiasing: none, then a pass over the frame, which costs a tablet
	 * least, then four samples a pixel.
	 */
	antialias: AntialiasMode;
	/** How far from the camera the sun's sharp shadows reach, in studs. */
	reach: number;
	/** Past `reach`, how far soft shadows go on, as Studio's do at Levels 10 to 18; null, none. */
	softReach: number | null;
	/**
	 * Where the sun's shadows fade out and where they are gone, in studs from
	 * the camera, as Studio's are at Levels 1 to 21 (SHADOW_END); null from
	 * Level 22, Roswaal's own, whose shadows go on over the whole place.
	 */
	shadowEnd: readonly [number, number] | null;
	/** Each sun shadow map's side, in texels. */
	shadowMap: number;
	/**
	 * Below Level 10 Studio has no shadow map and casts soft blobs from its
	 * voxel lighting: here a small map blurred this wide, in studs, stands in.
	 */
	blobWidth: number | null;
	features: RenderFeatures;
}

/** Studio's highest level: everything, As Studio. Automatic climbs no higher (see levels.ts). */
export const TOP_LEVEL = STUDIO_TOP;

/** Studio's render distance at each level, by its lowest level; null from 17, none. */
const DISTANCE: [number, number | null][] = [
	[1, 500],
	[2, 800],
	[3, 1100],
	[4, 1550],
	[13, 2200],
	[14, 3000],
	[15, 4000],
	[16, 6000],
	[17, null],
];

/**
 * How far from the camera the sun's sharp shadows reach, fitted to Studio's
 * captures at each level (22 Nov 2026): a floor of shadows from 40 to 1,200
 * studs, cast from just above it and from 1,000 studs up, which reached as
 * far. Below Level 10 the blurred stand-in reaches as far as Studio's soft
 * shadows did (SHADOW_END).
 */
const REACH: [number, number][] = [
	[10, 90],
	[11, 124],
	[12, 164],
	[13, 209],
	[14, 269],
	[15, 318],
	[16, 385],
	[17, 430],
	[18, 528],
	// The sharp maps go on to where Studio's shadows are gone: see SHADOW_END.
	[19, 600],
];

/**
 * Where Studio draws the last of the sun's shadows, by the lowest level:
 * the distance from the camera its fade starts at, and where nothing is
 * left. Fitted to Studio's screen captures at each EditQualityLevel (5 Dec
 * 2026): a wall 80 studs high and 4,000 long on a grey floor, its shadow
 * running away from the camera, the darkness read every 2 studs. At Levels
 * 19 to 21 nine tenths of it was left at 577 to 582 studs, half at 587 to
 * 590 and a tenth at 594 to 598, from 60, 100, 200 and 450 studs above the
 * floor, facing the wall and 35 degrees off it, at FieldOfView 70 and 40
 * alike, and under posts 12 studs high as under the wall: a distance from
 * the camera, not a depth. Lower levels' soft shadows ended sooner and over
 * fewer studs: half left at 337 (Levels 1 to 5), 441, 477, 512, 547 (6 to
 * 9), 583 (10 to 12) and 587 (13 to 18).
 */
const SHADOW_END: [number, readonly [number, number]][] = [
	[1, [334, 340]],
	[6, [438, 446]],
	[7, [472, 480]],
	[8, [509, 517]],
	[9, [542, 552]],
	[10, [576, 589]],
	[13, [582, 592]],
	[19, [576, 600]],
];

/** Where a level's sun shadows fade out and end, or null past Studio's levels: see SHADOW_END. */
export function shadowEnd(level: number): readonly [number, number] | null {
	return level > STUDIO_TOP ? null : stepped(SHADOW_END, level);
}

function stepped<T>(table: [number, T][], level: number): T {
	let value = table[0][1];
	for (const [from, v] of table) if (level >= from) value = v;
	return value;
}

function makeLevel(level: number): QualityLevel {
	// Studio's own end, at every level: Roswaal's levels draw on past it, from the place's one map.
	const end = stepped(SHADOW_END, level)[1];
	return {
		level,
		distance: stepped(DISTANCE, level),
		// No level multisamples: at the screen's own pixels MSAA 4× took an iPad
		// Mini from 15 ms of GPU a frame to 62, one draw or two (canary.16), for
		// little to see over SMAA. It is the Antialiasing setting's to choose.
		antialias: level >= 13 ? "smaa" : level >= 10 ? "fxaa" : "off",
		// Below Level 10 the blurred stand-in, as far as Studio's soft shadows went.
		reach: level <= 9 ? end : stepped(REACH, level),
		// Past the sharp reach, soft shadows as Studio's at Levels 10 to 18, to where they end: see SOFT_REACH.
		softReach: level >= 10 && level <= 18 ? end : null,
		shadowEnd: shadowEnd(level),
		shadowMap: level <= 9 ? 512 : level <= 12 ? 1024 : 2048,
		blobWidth: level <= 9 ? 3 : null,
		features: featuresAtLevel(level),
	};
}

/** Levels 1 to 25: those past 21 draw as 21 does, with Roswaal's own on top (see levels.ts). */
export const QUALITY_LEVELS: readonly QualityLevel[] = Array.from({ length: ROSWAAL_TOP }, (_, i) =>
	makeLevel(i + 1),
);

/** The level by number, held within 1–25. */
export function qualityLevel(level: number): QualityLevel {
	const n = Number.isFinite(level)
		? Math.max(1, Math.min(ROSWAAL_TOP, Math.round(level)))
		: TOP_LEVEL;
	return QUALITY_LEVELS[n - 1];
}

/** What the view itself is told of a level: see ViewRenderer.setQuality. */
/** `pixelRatio`: the view's pixels a screen point, for the glow's size (see ViewQuality.glowCoarse). */
export function viewQuality(q: QualityLevel, pixelRatio = 1): ViewQuality {
	return {
		distance: q.distance,
		reach: q.reach,
		softReach: q.softReach,
		shadowFade: q.shadowEnd,
		blobWidth: q.blobWidth,
		glowHalf: q.level <= 12,
		glowCoarse: pixelRatio >= GLOW_COARSE_RATIO,
		ssr: ssrQuality(q.level),
		sketchbook: sketchbookAtLevel(q.level),
		painterly: painterlyAtLevel(q.level) ? painterlyCaps(q.level, touchScreen()) : undefined,
		grass: grassAtLevel(q.level, touchScreen() || lowMemory()),
		weather: weatherAtLevel(q.level, touchScreen()),
		terrainUntile: untileAtLevel(q.level, touchScreen()),
	};
}

/** The Rendering panel's preset id for a level, and back. */
export function levelPreset(level: number): string {
	return `level-${level}`;
}
export function presetLevel(id: string): number | null {
	const m = /^level-(\d+)$/.exec(id);
	return m ? qualityLevel(Number(m[1])).level : null;
}

/** What Automatic knows of the device before a frame is drawn. */
export interface DeviceClass {
	/** A touch screen with no fine pointer. */
	touch: boolean;
	/** The screen's shorter side, in CSS pixels. */
	shortSide: number;
	/** The GPU's name, where the browser gives it. */
	gpu: string;
	/** navigator.hardwareConcurrency, where the browser gives it. */
	cores?: number;
}

/**
 * A computer with this many threads or fewer starts at WEAK_START: a 2015
 * MacBook's Core M (4) and a Chromebook's Celeron (2), whose GPUs drew
 * Cliffside Haven too slowly to use at the level Automatic chose (the
 * author, 22 Dec 2026). Safari names no GPU, so the threads tell it apart
 * from an Apple silicon Mac (8 or more), as from any recent laptop.
 */
export const WEAK_CORES = 4;
export const WEAK_START = 5;

/**
 * A computer, not a touch screen, with WEAK_CORES threads or fewer: it takes
 * the savings a GPU short of memory takes (lowMemory) while the camera moves,
 * which Safari, saying nothing of memory, never gave a 2015 MacBook.
 */
export function weakComputer(
	cores: unknown = (globalThis.navigator as { hardwareConcurrency?: unknown } | undefined)
		?.hardwareConcurrency,
	touch = false,
): boolean {
	return !touch && typeof cores === "number" && cores > 0 && cores <= WEAK_CORES;
}

/**
 * Automatic's first level: a phone 5, a tablet 10, a laptop's built-in GPU
 * 15 and any other computer 21. Frame times may move it later (see AutoQuality).
 */
export function startLevel(device: DeviceClass): number {
	if (device.touch) return device.shortSide < 600 ? 5 : 10;
	if (device.cores !== undefined && device.cores > 0 && device.cores <= WEAK_CORES)
		return WEAK_START;
	if (BUILT_IN_GPU.test(device.gpu)) return 15;
	return TOP_LEVEL;
}

/**
 * A laptop's built-in GPU, as WebGPU's adapter info or WebGL's renderer string
 * names it: Intel's, a software renderer's, and a phone-class GPU in an ARM
 * Chromebook, PowerVR (Imagination), Mali (Arm) or Adreno (Qualcomm). A
 * PowerVR GX6250 took about 29 ms a frame at Level 21 with nothing to draw
 * (Dec 2026). Apple's own GPUs are left at 21.
 */
const BUILT_IN_GPU =
	/intel|uhd|iris|swiftshader|llvmpipe|basic render|powervr|imagination|img-tec|mali|\barm\b|adreno|qualcomm/i;

/**
 * The levels Automatic chooses among. Each level has shaders of its own, and
 * one level at a time it built those of many that it did not stay at: an M2
 * iPad slowed to a crawl (May, 1 Jan 2027).
 */
export const AUTO_LEVELS: readonly number[] = [1, 5, 10, 15, TOP_LEVEL];

/** Frame times past this, for DOWN_AFTER, take Automatic down to its next level; under UP_UNDER for UP_AFTER, up. */
export const DOWN_OVER = 20;
export const DOWN_AFTER = 2000;
export const UP_UNDER = 11;
export const UP_AFTER = 5000;
/** It keeps a level this long, from when the place is loaded and its shaders are built, before it chooses another. */
export const HOLD = 60_000;
/** And counts no frame sooner than this after anything was loaded or built. */
export const SETTLE = 1500;
/**
 * Frames past this, for FAR_AFTER, are of a level far too high: it is left
 * after FAR_HOLD, for the one below the next. A minute at a few frames to a
 * second cannot be worked in (a 2015 MacBook, 22 Dec 2026).
 */
export const FAR_OVER = 100;
export const FAR_AFTER = 3000;
export const FAR_HOLD = 10_000;

/**
 * Automatic's steps: frames drawn one after another (the camera moving) are
 * timed; a slow run takes it down to its next level, a long fast run up, never
 * back up to a level it has come down from. A pause between frames starts a
 * new run, as an idle view's frame times say nothing, and so does anything
 * being loaded or built: those frames are slow at every level, and a level
 * left for them has more built, which slows the next.
 */
export class AutoQuality {
	level: number;
	/** The lowest level it has come down from: it climbs no higher than under it. */
	private ceiling = TOP_LEVEL + 1;
	private slowFor = 0;
	private fastFor = 0;
	private farFor = 0;
	/** When the level was first drawn with nothing left to load or build; null until then. */
	private since: number | null = null;
	/** When something was last being loaded or built. */
	private busyAt = Number.NEGATIVE_INFINITY;

	/** `slow`: a level known to be too slow here, which it does not climb to. */
	constructor(start: number, slow: number | null = null) {
		if (slow !== null) this.ceiling = slow;
		// Of its own levels, the one at or under that: from one of Roswaal's own, Level 21.
		const from = qualityLevel(start).level;
		this.level = AUTO_LEVELS.filter((level) => level <= from).at(-1) ?? AUTO_LEVELS[0];
	}

	/**
	 * One frame, drawn at `now`, `ms` after the last one ended; 0 is a pause.
	 * `busy`: the place is still loading, or shaders are being built. The
	 * controller says which frames run on from the one before (FRAME_RUN), so
	 * a long frame in a run counts in full: on a Chromebook's HD 400 every
	 * orbit frame took 150-240 ms, and a cut-off at 100 ms read each as a
	 * pause, so Automatic never came down (Dec 2026).
	 * Returns the new level when it changes, otherwise null.
	 */
	frame(ms: number, now: number, busy = false): number | null {
		if (busy) this.busyAt = now;
		if (busy || now - this.busyAt < SETTLE || !(ms > 0)) return this.again();
		this.since ??= now;
		const held = now - this.since;
		if (held < FAR_HOLD) return this.again();
		this.farFor = ms > FAR_OVER ? this.farFor + ms : 0;
		if (this.farFor >= FAR_AFTER) return this.down(2);
		if (held < HOLD) return null;
		if (ms > DOWN_OVER) {
			this.slowFor += ms;
			this.fastFor = 0;
		} else if (ms < UP_UNDER) {
			this.fastFor += ms;
			this.slowFor = 0;
		} else {
			this.slowFor = 0;
			this.fastFor = 0;
		}
		if (this.slowFor >= DOWN_AFTER) return this.down(1);
		const up = AUTO_LEVELS.find((level) => level > this.level);
		if (this.fastFor >= UP_AFTER && up !== undefined && up < this.ceiling) return this.move(up);
		return null;
	}

	/** The lowest level it has found too slow; null for none. */
	get slow(): number | null {
		return this.ceiling > TOP_LEVEL ? null : this.ceiling;
	}
	/** It has drawn at its level for as long as it keeps one, and stays. */
	settled(now: number): boolean {
		return this.since !== null && now - this.since >= HOLD;
	}

	private down(steps: number): number | null {
		const at = AUTO_LEVELS.indexOf(this.level);
		if (at === 0) return this.again();
		this.ceiling = this.level;
		return this.move(AUTO_LEVELS[Math.max(0, at - steps)]);
	}
	/** The runs begin again. */
	private again(): null {
		this.slowFor = 0;
		this.fastFor = 0;
		this.farFor = 0;
		return null;
	}
	private move(level: number): number {
		this.level = level;
		this.since = null;
		this.again();
		return level;
	}
}

/**
 * A frame's time for Automatic where the GPU is not timed: the gap since the
 * last frame, unless frames are held at 30 Hz while costing well under it
 * (`held`: the browser's Low Power Mode, or a 30 Hz display; see
 * browserCap.ts). Then the gap is that pace, not their cost, and every
 * level would read as slow: the frame's own cost instead where WebGPU says
 * when the GPU is done (`work`), and otherwise 0, a pause, as nothing then
 * says what a frame costs.
 */
export function autoTime(interval: number, held: boolean, work: number): number {
	if (!held) return interval;
	return Number.isFinite(work) && work > 0 ? work : 0;
}
