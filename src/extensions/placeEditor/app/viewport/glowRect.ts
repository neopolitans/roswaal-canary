/**
 * Where on the screen Neon's glow can be: the glowing parts' boxes as the
 * camera sees them, and as far round them as the blur spreads. The glow's
 * passes over the whole screen -- averaging its source down, the blur's
 * four, and laying it over the frame -- run inside this rectangle alone.
 * An A12X iPad Pro at Level 21, outdoors with much Neon in view, paid
 * 1.9 ms of a 24 ms frame for Glow, and 0.4 ms with little Neon in view
 * (5 Dec 2026): per pixel, as half the pixels halved its GPU time. Apple's
 * GPUs drop hidden fragments before shading them, so leaving Neon out on
 * the CPU saves draw calls, not that; the passes over the screen are what
 * a few small parts paid for in full.
 */

import { type PixelRect, padBounds, screenBounds, unionBounds } from "./highlightRect.js";
import { GLOW_NARROW, GLOW_WIDE } from "./view.js";

/** A frame's glow: where its source can be drawn, and where its halo can reach. */
export interface GlowSpan {
	source: PixelRect;
	reach: PixelRect;
}

/**
 * Pixels past a glowing part's box its source can be drawn: a thin Neon
 * part widened to a pixel and a half (vsGlow) and a small one's cover
 * (glowCover), the frame's jitter, and rounding.
 */
export const GLOW_SOURCE_PAD = 3;

/**
 * How far the glow's halo spreads past its source, in the view's pixels:
 * every tap the blur takes, as fsBlur takes them, and the reads between
 * texels. `spread` is glowSpread's for targets `high` texels high (the
 * narrow blur's, half or a quarter of the view), `quarterHigh` the wide
 * blur's. Past this the blurred glow is exactly nothing, as its Gaussian
 * stops at three widths, so the rectangle changes no pixel.
 */
export function glowReach(
	view: { width: number; height: number },
	glow: { w: number; h: number; qh: number },
	spread: number,
): number {
	// fsBlur's own floor on the width.
	const narrow = Math.max(0.5, spread * GLOW_NARROW.width);
	const more = spread * Math.sqrt(GLOW_WIDE.width ** 2 - GLOW_NARROW.width ** 2);
	const wide = Math.max(0.5, (more * glow.qh) / glow.h);
	// fsBlur's taps reach 3 widths and a texel; the fetch between two texels one more.
	const narrowTexels = Math.ceil(3 * narrow) + 2;
	// The wide blur's two passes at a quarter, its texels this many of the narrow's.
	const quarter = glow.h / glow.qh;
	const wideTexels = 2 * (Math.ceil(3 * wide) + 2) * quarter;
	// The lay-over's reads between texels: one of the narrow, one of the wide.
	const laid = 1 + quarter;
	const texels = narrowTexels + wideTexels + laid + 1;
	const scale = Math.max(view.width / glow.w, view.height / glow.h);
	return Math.ceil(texels * scale);
}

/**
 * The glow's rectangles for a frame: the boxes of the Neon parts (and
 * CrackedLava's, with `lava`) that come within `far` studs of the eye --
 * past it glowSource fades them to nothing -- under `viewProj`, kept to the
 * screen with GLOW_SOURCE_PAD, then widened by `reach`. A part off the
 * screen is not in the source (the source is the screen's size), so its
 * halo never reached onto the screen: only what is on it is widened.
 * null where nothing that glows is on the screen.
 */
export function glowSpan(
	boxes: { neon: Float32Array; lava: Float32Array },
	lava: boolean,
	viewProj: ArrayLike<number>,
	width: number,
	height: number,
	eye: readonly number[],
	far: number,
	reach: number,
): GlowSpan | null {
	const near = (set: Float32Array) => (b: number) => {
		let sq = 0;
		for (let a = 0; a < 9; a++) sq += set[b + a] * set[b + a];
		const d = Math.hypot(set[b + 9] - eye[0], set[b + 10] - eye[1], set[b + 11] - eye[2]);
		return d - Math.sqrt(sq) / 2 < far;
	};
	const bounds = unionBounds(
		screenBounds(boxes.neon, viewProj, width, height, near(boxes.neon)),
		lava ? screenBounds(boxes.lava, viewProj, width, height, near(boxes.lava)) : null,
	);
	const source = padBounds(bounds, GLOW_SOURCE_PAD, width, height);
	if (!source) return null;
	const out = padBounds(source, reach, width, height);
	return out ? { source, reach: out } : null;
}

/** The share of a `width` x `height` screen a rectangle covers, 0 to 1. */
export function rectShare(rect: PixelRect | null, width: number, height: number): number {
	if (!rect || width <= 0 || height <= 0) return 0;
	return ((rect.x1 - rect.x0) * (rect.y1 - rect.y0)) / (width * height);
}

/** `rect` of a `width` x `height` screen in a target `tw` x `th`, a texel wider each way, kept to it. */
export function rectIn(
	rect: PixelRect,
	width: number,
	height: number,
	tw: number,
	th: number,
): PixelRect {
	const x0 = Math.max(0, Math.floor((rect.x0 * tw) / width) - 1);
	const y0 = Math.max(0, Math.floor((rect.y0 * th) / height) - 1);
	const x1 = Math.min(tw, Math.ceil((rect.x1 * tw) / width) + 1);
	const y1 = Math.min(th, Math.ceil((rect.y1 * th) / height) + 1);
	return { x0, y0, x1: Math.max(x0, x1), y1: Math.max(y0, y1) };
}

/** Whether two rectangles are the same, null alike. */
export function sameRect(a: PixelRect | null, b: PixelRect | null): boolean {
	if (!a || !b) return a === b;
	return a.x0 === b.x0 && a.y0 === b.y0 && a.x1 === b.x1 && a.y1 === b.y1;
}
