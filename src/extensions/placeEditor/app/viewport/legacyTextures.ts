/**
 * Roswaal's own images for Fire, Smoke and Sparkles (core/legacyEffects.ts):
 * worked out once here, white with the alpha of each shape, as the particle
 * stand-ins are (effects.ts's fallbackPixels), and kept beside them by both
 * renderers. Made from shapes and a small seeded noise, never from an image
 * of Roblox's.
 */

import { FLAME_TEXTURE, SMOKE_TEXTURE, SPARKLE_TEXTURE } from "../../core/legacyEffects.js";

/** Each image's name and side, in pixels. */
export const LEGACY_TEXTURES: readonly (readonly [string, number])[] = [
	[FLAME_TEXTURE, 128],
	[SMOKE_TEXTURE, 128],
	[SPARKLE_TEXTURE, 64],
];

/** A whole-number lattice's value at a point, 0 to 1: the same for the same point. */
function lattice(x: number, y: number, seed: number): number {
	let h = Math.imul(x + 0x3c6ef372, 0x9e3779b1) ^ Math.imul(y + 0x0b5297a4, 0x85ebca6b) ^ seed;
	h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
	h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
	return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Smooth value noise that wraps every `period` cells, 0 to 1. */
function noise(x: number, y: number, period: number, seed: number): number {
	const x0 = Math.floor(x);
	const y0 = Math.floor(y);
	const fx = x - x0;
	const fy = y - y0;
	const sx = fx * fx * (3 - 2 * fx);
	const sy = fy * fy * (3 - 2 * fy);
	const at = (i: number, j: number) =>
		lattice(((i % period) + period) % period, ((j % period) + period) % period, seed);
	const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
	const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
	return a + (b - a) * sy;
}

/** Three octaves of `noise`, 0 to 1. */
function fbm(x: number, y: number, seed: number): number {
	return (
		(noise(x * 4, y * 4, 4, seed) * 0.55 +
			noise(x * 8, y * 8, 8, seed + 1) * 0.3 +
			noise(x * 16, y * 16, 16, seed + 2) * 0.15) /
		1
	);
}

const smooth = (a: number, b: number, x: number) => {
	const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
	return t * t * (3 - 2 * t);
};

/**
 * The alpha of each image at (x, y), each -1 to 1, y up; u and v 0 to 1
 * across and down, for the noise.
 */
function alphaOf(kind: string, x: number, y: number, u: number, v: number): number {
	if (kind === FLAME_TEXTURE) {
		// A tongue of flame: wide and full low down, narrowing to a tip, its
		// edge torn by noise that leans it a little.
		const t = (y + 1) / 2;
		const n = fbm(u, v, 11);
		const lean = (n - 0.5) * 0.35 * t;
		const width = 0.62 * (1 - t) ** 0.7 * (0.75 + 0.25 * Math.sin(Math.PI * Math.min(1, t * 1.6)));
		const across = Math.abs(x - lean) / Math.max(width, 1e-3);
		const body = 1 - smooth(0.45, 1, across + (n - 0.5) * 0.5);
		const ends = smooth(0, 0.18, t) * (1 - smooth(0.7, 1, t));
		return body * ends * (0.75 + 0.25 * n);
	}
	if (kind === SMOKE_TEXTURE) {
		// A puff: round and soft, thick and thin by billows of noise.
		const n = fbm(u, v, 23);
		const r = Math.hypot(x, y) + (n - 0.5) * 0.45;
		const round = Math.max(0, 1 - r * r);
		return round * round * (0.35 + 0.65 * n);
	}
	// A glint: a bright core, four long rays and four short ones between.
	const r2 = x * x + y * y;
	const core = Math.exp(-r2 / 0.012);
	const glow = Math.exp(-r2 / 0.08) * 0.35;
	const ray = (a: number, b: number) =>
		Math.exp(-Math.abs(a) / 0.035) * (1 - Math.min(1, Math.abs(b))) ** 3;
	const d1 = (x + y) / Math.SQRT2;
	const d2 = (x - y) / Math.SQRT2;
	const rays = ray(x, y) + ray(y, x) + 0.45 * (ray(d1, d2 * 1.8) + ray(d2, d1 * 1.8));
	return Math.min(1, core + glow + rays);
}

/** An image's pixels, `size` square, RGBA8: white, with the alpha of its shape. */
export function legacyPixels(kind: string, size: number): Uint8Array {
	const out = new Uint8Array(size * size * 4);
	for (let py = 0; py < size; py++)
		for (let px = 0; px < size; px++) {
			const o = (py * size + px) * 4;
			const u = (px + 0.5) / size;
			const v = (py + 0.5) / size;
			const a = alphaOf(kind, u * 2 - 1, 1 - v * 2, u, v);
			out[o] = out[o + 1] = out[o + 2] = 255;
			out[o + 3] = Math.round(Math.max(0, Math.min(1, a)) * 255);
		}
	return out;
}
