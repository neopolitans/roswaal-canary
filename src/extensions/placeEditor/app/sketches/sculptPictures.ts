/**
 * What each sculpture was made with, as a small picture for DataModel's rows:
 * a short piece of its brush, or a shape that is no line itself, by its own
 * recipe and in its own colours, drawn without a graphics card
 * (`core/flow/picture.ts`).
 *
 * Asked for by the rows in sight alone. Recipes are read a few at a time and
 * pictures drawn one at a time while the page has nothing else to do, never
 * while a hand is at work, and each is kept: sculptures of one brush share it.
 */

import { contrast, luminance } from "../../../../app/colourMath.js";
import { readShapes } from "../../../../app/placeShapes.js";
import { pictureOf } from "../../../../core/flow/brushPicture.js";
import type { PictureView } from "../../../../core/flow/picture.js";
import { type FlowShape, shapeName, type Vec } from "../../../../core/flow/recipe.js";
import { backOf, frontOf } from "../../../../core/flow/seen.js";

/** Dots of one: twice and more what the highest row has. */
export const WIDE = 132;
export const HIGH = 46;

export interface SculptMade {
	/** What it was made with, as people call it. */
	brush: string;
	/** Its picture, as `drawnOf` has it. */
	key: string;
}

/** From where a shape that is no line is looked at: its front, a little above, or from over it. */
function lookOf(f: FlowShape): PictureView {
	const yaw = frontOf(f);
	return { to: yaw === null ? [0.12, 1, 0.9] : backOf({ yaw, pitch: 25 }) };
}
/** One short line of its style, the same for all that have that: how it looks, and not where it goes. */
function sampleOf(f: FlowShape): { shape: FlowShape; view: PictureView } {
	if (f.type !== "path") return { shape: f, view: lookOf(f) };
	const { hang, ...s } = f.s;
	const wide = Math.max(s.w0, s.w1, s.w2, ...(s.curves?.width ?? []).map((q) => q.v));
	const each = s.tips ? Math.max(...s.tips.list.map(({ size }) => Math.max(...size))) * 4 : 0;
	const long = Math.min(60, Math.max(wide * 4, s.piece * 5, each, 1));
	// In the air it is seen from the side, and on the ground from over it.
	const hangs = (s.lie ?? "free") === "free" || !!hang;
	const n: Vec = hangs ? [0, 0, 1] : [0, 1, 0];
	const pts = Array.from({ length: 25 }, (_, i) => {
		const [x, bend] = [(i / 24) * long, Math.sin((i / 24) * Math.PI * 2) * long * 0.06];
		return { p: (hangs ? [x, -bend, 0] : [x, 0, bend]) as Vec, n };
	});
	const { made, seed } = f;
	return {
		shape: { type: "path", pts, face: n, s, ...(seed ? { seed } : {}), ...(made ? { made } : {}) },
		view: { to: hangs ? [0.1, 0.25, 1] : [0.12, 1, 0.9] },
	};
}
/** `f`'s picture, red, green, blue and how solid. */
export function sculptPicture(f: FlowShape): Uint8ClampedArray<ArrayBuffer> {
	const { shape, view } = sampleOf(f);
	const [x, y, z] = view.to ?? [0, 0, 1];
	const flat = Math.hypot(x, z) || 1;
	// Lit from over the shoulder: what is turned away from a sun that stands still is all shade.
	const sun: Vec = [x - (z / flat) * 0.5, y + 0.7, z + (x / flat) * 0.5];
	return begun(
		pictureOf([shape], WIDE, HIGH, { margin: 1, shadow: false, sides: 6, ...view, sun }),
	);
}
/** With nothing before it: it begins right after the name, however narrow it is. */
function begun(picture: Uint8ClampedArray<ArrayBuffer>): Uint8ClampedArray<ArrayBuffer> {
	let first = WIDE;
	for (let y = 0; y < HIGH; y++)
		for (let x = 0; x < first; x++) if (picture[(y * WIDE + x) * 4 + 3] > 0) first = x;
	if (first <= 1 || first === WIDE) return picture;
	const by = (first - 1) * 4;
	for (let at = 0; at < picture.length; at += WIDE * 4) {
		picture.copyWithin(at, at + by, at + WIDE * 4);
		picture.fill(0, at + WIDE * 4 - by, at + WIDE * 4);
	}
	return picture;
}

// -- on its row ----------------------------------------------------------------------------

/** How plainly each dot of one stands out from its row, as WCAG has it. */
export const STANDS_OUT = 1.9;
/** How sharply what does so by itself is left alone. */
const SHARP = 4;

const LINEAR = Float64Array.from({ length: 256 }, (_, i) => {
	const v = i / 255;
	return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});
const screen = (v: number): number =>
	Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055));

/**
 * `picture` to be made out on `ground`: what is nearly as light as that is made
 * lighter on a dark one and darker on a pale one, only as far as it needs, and
 * keeps its colour. The lights and shades of it stay in their order.
 */
export function madeOut(
	picture: Uint8ClampedArray,
	ground: readonly [r: number, g: number, b: number],
	least = STANDS_OUT,
): Uint8ClampedArray<ArrayBuffer> {
	const out = new Uint8ClampedArray(picture);
	const under = luminance(ground);
	const isDark = contrast([255, 255, 255], ground) > contrast([0, 0, 0], ground);
	const to = isDark ? (under + 0.05) * least - 0.05 : (under + 0.05) / least - 0.05;
	for (let i = 0; i < out.length; i += 4) {
		if (out[i + 3] === 0) continue;
		const [r, g, b] = [LINEAR[out[i]], LINEAR[out[i + 1]], LINEAR[out[i + 2]]];
		const own = Math.max(1e-4, 0.2126 * r + 0.7152 * g + 0.0722 * b);
		const by = isDark ? 1 : -1;
		// The one of the two that is further off the ground, and a little more where they are alike.
		const light = (own ** (SHARP * by) + Math.max(1e-4, to) ** (SHARP * by)) ** (by / SHARP);
		const times = light / own;
		const most = Math.max(r, g, b) * times;
		// Past all the light a colour has it goes on towards white.
		const pale = most > 1 ? (light - light / most) / Math.max(1e-6, 1 - light / most) : 0;
		const scale = most > 1 ? times / most : times;
		// What is all but black has no colour to make lighter.
		const grey = Math.max(0, light - (0.2126 * r + 0.7152 * g + 0.0722 * b) * times);
		[r, g, b].forEach((v, k) => {
			out[i + k] = screen(v * scale + (1 - v * scale) * pale + grey);
		});
	}
	return out;
}

// -- asked for by the rows -----------------------------------------------------------------

/** How many recipes are read at once. */
const AT_ONCE = 12;
/** So long after it is asked for, for all that come into sight together, in milliseconds; and again while a hand is at work. */
const SOON = 60;
const LATER = 400;
/** The most pictures kept, the oldest given up. */
const MOST = 300;

interface Asked {
	stamp: string;
	row: number;
	heard: (made: SculptMade | null) => void;
}
const waiting = new Set<Asked>();
const pictures = new Map<string, Uint8ClampedArray<ArrayBuffer>>();
/** What was read of the place's version that is out; null for a recipe that cannot be. */
let read = { stamp: "", rows: new Map<number, SculptMade | null>() };
let timer: ReturnType<typeof setTimeout> | null = null;
let working = false;

/** The picture of what `key` says it was made with. */
export const drawnOf = (key: string): Uint8ClampedArray<ArrayBuffer> | undefined =>
	pictures.get(key);
/** What tells one's picture from another's: of a line its style, and of what is none all of it but where it is. */
const keyOf = (f: FlowShape): string => {
	if (f.type === "path") return JSON.stringify([f.s, f.seed, f.made]);
	const { o: _, id: __, seen: ___, piv: ____, ...own } = f;
	return JSON.stringify(own);
};

const idle = (): Promise<void> =>
	new Promise((run) => {
		if (typeof requestIdleCallback === "function")
			requestIdleCallback(() => run(), { timeout: 1000 });
		else setTimeout(run, 16);
	});

/**
 * Hears what the sculpture at `row` of the version `stamp` was made with, once
 * that has been read and its picture drawn; null where its recipe is a newer
 * Roswaal's, or broken. `busy`: a hand is at work. Until the returned function.
 */
export function askSculpt(
	stamp: string,
	row: number,
	heard: (made: SculptMade | null) => void,
	busy: () => boolean,
): () => void {
	const known = read.stamp === stamp ? read.rows.get(row) : undefined;
	if (known === null || (known && pictures.has(known.key))) {
		heard(known);
		return () => undefined;
	}
	const one = { stamp, row, heard };
	waiting.add(one);
	soon(busy);
	return () => waiting.delete(one);
}
function soon(busy: () => boolean, ms = SOON): void {
	if (timer !== null || working) return;
	timer = setTimeout(() => {
		timer = null;
		if (waiting.size === 0) return;
		if (busy()) return soon(busy, LATER);
		working = true;
		void some(busy).finally(() => {
			working = false;
			if (waiting.size > 0) soon(busy);
		});
	}, ms);
}
async function some(busy: () => boolean): Promise<void> {
	const [last] = [...waiting].slice(-1);
	const { stamp } = last;
	// Those of a version before this one are asked for anew by their rows.
	for (const one of waiting) if (one.stamp !== stamp) waiting.delete(one);
	if (read.stamp !== stamp) read = { stamp, rows: new Map() };
	const { rows } = read;
	const now = [...new Set([...waiting].map(({ row }) => row))].slice(0, AT_ONCE);
	const fresh = now.filter((row) => !rows.has(row));
	const shapes = new Map<string, FlowShape>();
	const answers =
		fresh.length > 0 ? await readShapes(stamp, fresh).catch(() => fresh.map(() => null)) : [];
	fresh.forEach((row, i) => {
		const one = answers[i];
		rows.set(row, null);
		if (!one || one.problem !== undefined) return;
		const key = keyOf(one.shape);
		shapes.set(key, one.shape);
		rows.set(row, { brush: shapeName(one.shape), key });
	});
	for (const row of now) {
		const made = rows.get(row) ?? null;
		const shape = made && shapes.get(made.key);
		if (made && !pictures.has(made.key)) {
			await idle();
			// It goes on once the hand is up.
			if (busy()) return;
			// Read before, and its picture given up since.
			if (!shape) {
				rows.delete(row);
				continue;
			}
			pictures.set(made.key, sculptPicture(shape));
			const [oldest] = pictures.keys();
			if (pictures.size > MOST) pictures.delete(oldest);
		}
		for (const one of [...waiting])
			if (one.row === row && one.stamp === stamp) {
				waiting.delete(one);
				one.heard(made);
			}
	}
}
