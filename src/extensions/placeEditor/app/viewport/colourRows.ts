/**
 * The colours of the scene's rows: written over as one is picked, before the
 * place has it; read for the picker's dropper; and counted, for the colours a
 * place has already.
 */

import { type PlaceScene, SCENE_KINDS, SCENE_STRIDE, type SceneKind } from "../../core/scene.js";
import type { Touched } from "./rowMoves.js";

/** Where a row's colour and its instance's number are (see scene.ts). */
const COLOUR = 12;
const ID = 13;
const SETS = ["kinds", "translucent"] as const;

type Rgb = [number, number, number];
const packed = (rgb: readonly number[]): number =>
	rgb.slice(0, 3).reduce((all, c, i) => {
		const whole = Math.min(255, Math.max(0, Math.trunc(c + 1e-6)));
		return all | (whole << (8 * i));
	}, 0);
const opened = (word: number): Rgb => [word & 255, (word >> 8) & 255, (word >> 16) & 255];
const wordsOf = ({ data, count }: { data: Float32Array; count: number }) =>
	new Uint32Array(data.buffer, data.byteOffset, count * SCENE_STRIDE);

/**
 * A scene whose rows of some instances take another colour, as often as one is
 * dragged to: `scene` and `touched` are what `ViewRenderer.moveRows` asks for.
 * The lists those rows are in are copied once; the rest is the scene's own.
 * An instance drawn as rows of several colours, a union of parts that keep
 * their own, is left as it is.
 */
export class Recoloured {
	readonly scene: PlaceScene;
	/** The instances asked for, and those of them that take the colour. */
	readonly asked: ReadonlySet<number>;
	readonly ids: ReadonlySet<number>;
	readonly touched: Touched = {};
	private readonly rows: { words: Uint32Array; at: number[]; clear: boolean }[] = [];
	/** How many rows take the colour. */
	readonly count: number = 0;

	constructor(
		readonly of: PlaceScene,
		ids: readonly number[],
	) {
		const wanted = new Set(ids);
		const colours = new Map<number, number>();
		for (const set of SETS)
			for (const kind of SCENE_KINDS) {
				const words = wordsOf(of[set][kind]);
				for (let o = 0; o < words.length; o += SCENE_STRIDE) {
					const id = words[o + ID];
					if (!wanted.has(id)) continue;
					const colour = words[o + COLOUR] & 0xffffff;
					const was = colours.get(id);
					if (was === undefined) colours.set(id, colour);
					else if (was !== colour) wanted.delete(id);
				}
			}
		this.asked = new Set(ids);
		this.ids = wanted;
		const lists = { kinds: { ...of.kinds }, translucent: { ...of.translucent } };
		for (const set of SETS)
			for (const kind of SCENE_KINDS) {
				const from = of[set][kind];
				const words = wordsOf(from);
				const at: number[] = [];
				for (let o = 0; o < words.length; o += SCENE_STRIDE)
					if (wanted.has(words[o + ID])) at.push(o);
				if (at.length === 0) continue;
				const copy = words.slice();
				lists[set][kind] = { data: new Float32Array(copy.buffer), count: from.count };
				this.rows.push({ words: copy, at, clear: set === "translucent" });
				this.count += at.length;
				this.touch(set, kind, at);
			}
		this.scene = { ...of, ...lists };
	}

	private touch(set: (typeof SETS)[number], kind: SceneKind, at: readonly number[]) {
		const range: [number, number] = [at[0] / SCENE_STRIDE, at[at.length - 1] / SCENE_STRIDE + 1];
		if (set === "kinds") this.touched[kind] = range;
		else {
			this.touched.translucent ??= {};
			this.touched.translucent[kind] = range;
		}
	}

	/** Every row in `rgb`, 0 to 255 a channel; those seen through, as clear as `transparency` says. */
	paint(rgb: readonly number[], transparency?: number): void {
		const colour = packed(rgb);
		const alpha =
			transparency === undefined
				? undefined
				: Math.round(Math.min(1, Math.max(0, 1 - transparency)) * 255);
		for (const { words, at, clear } of this.rows)
			for (const o of at) {
				const own = clear && alpha !== undefined ? alpha : words[o + COLOUR] >>> 24;
				words[o + COLOUR] = (colour | (own << 24)) >>> 0;
			}
	}
}

/** The colour an instance is drawn in; undefined for one that is not drawn. */
export function colourOfRow(scene: PlaceScene, id: number): Rgb | undefined {
	for (const set of SETS)
		for (const kind of SCENE_KINDS) {
			const words = wordsOf(scene[set][kind]);
			for (let o = 0; o < words.length; o += SCENE_STRIDE)
				if (words[o + ID] === id) return opened(words[o + COLOUR]);
		}
	return undefined;
}

/** The colours the scene is drawn in, the most used first. */
export function coloursUsed(scene: PlaceScene, most: number): Rgb[] {
	const counts = new Map<number, number>();
	for (const set of SETS)
		for (const kind of SCENE_KINDS) {
			const words = wordsOf(scene[set][kind]);
			for (let o = 0; o < words.length; o += SCENE_STRIDE) {
				const colour = words[o + COLOUR] & 0xffffff;
				counts.set(colour, (counts.get(colour) ?? 0) + 1);
			}
		}
	return [...counts]
		.sort((a, b) => b[1] - a[1])
		.slice(0, most)
		.map(([colour]) => opened(colour));
}
