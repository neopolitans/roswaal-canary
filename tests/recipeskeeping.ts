/** What `recipeskept.test.ts` keeps of a recipe, and how the pieces of two makings are told apart. */

import { deflateRawSync, inflateRawSync } from "node:zlib";
import {
	PIECE_COLOUR,
	PIECE_MIDDLE,
	PIECE_SIZE,
	PIECE_STRIDE,
	PieceWriter,
} from "../src/core/flow/pieces.js";
import { type FlowShape, readRecipe } from "../src/core/flow/recipe.js";
import { readText } from "../src/core/flow/recipePack.js";
import { writeShape } from "../src/core/flow/shape.js";

/** One recipe: its text as its Model has it, how many pieces it made, and those, packed. */
export interface Kept {
	name: string;
	text: string;
	count: number;
	pieces: string;
}
const whole = () => true;
/** The shape in `text`, where it was made. */
export function shapeIn(text: string): FlowShape {
	const { held, problem } = readText(text, whole);
	if (!held) throw new Error(problem);
	const { shape, problem: why } = readRecipe({ ...held, ...(held.at as object | undefined) });
	if (!shape) throw new Error(why);
	return shape;
}

export const WORDS = 16;
/** Each piece as whole numbers: what it is, its middle and its size in thousandths, two axes in ten-thousandths, and its colour. */
export function rowsOf(f: FlowShape): Int32Array {
	const out = new PieceWriter();
	writeShape(f, out);
	const rows = new Int32Array(out.count * WORDS);
	for (let k = 0; k < out.count; k++) {
		const at = k * PIECE_STRIDE;
		const put = (to: number, from: number, by: number, n = 3) => {
			for (let i = 0; i < n; i++)
				rows[k * WORDS + to + i] = Math.round(out.data[at + from + i] * by);
		};
		rows[k * WORDS] = out.kinds[k];
		put(1, PIECE_MIDDLE, 1000);
		put(4, PIECE_SIZE, 1000);
		put(7, 0, 10_000, 6);
		put(13, PIECE_COLOUR, 255);
	}
	return rows;
}
/** How far each word may be off, in its own steps. */
const NEAR = [0, 10, 10, 10, 10, 10, 10, 30, 30, 30, 30, 30, 30, 1, 1, 1];

/** A column at a time, each as how far it is from the one before: a fifth of the size. */
function packedRows(rows: Int32Array): string {
	const n = rows.length / WORDS;
	const out = new Int32Array(rows.length);
	for (let w = 0; w < WORDS; w++)
		for (let k = 0; k < n; k++)
			out[w * n + k] = rows[k * WORDS + w] - (k ? rows[(k - 1) * WORDS + w] : 0);
	return deflateRawSync(new Uint8Array(out.buffer), { level: 9 }).toString("base64");
}
export function unpackedRows(text: string): Int32Array {
	const bytes = Uint8Array.from(inflateRawSync(Buffer.from(text, "base64")));
	const from = new Int32Array(bytes.buffer);
	const n = from.length / WORDS;
	const rows = new Int32Array(from.length);
	for (let w = 0; w < WORDS; w++)
		for (let k = 0; k < n; k++)
			rows[k * WORDS + w] = from[w * n + k] + (k ? rows[(k - 1) * WORDS + w] : 0);
	return rows;
}
/** The first piece that is another, in words. */
export function other(now: Int32Array, was: Int32Array): string {
	if (now.length !== was.length)
		return `${now.length / WORDS} pieces, and there were ${was.length / WORDS}`;
	const at = was.findIndex((v, i) => Math.abs(v - now[i]) > NEAR[i % WORDS]);
	if (at === -1) return "";
	const k = Math.floor(at / WORDS);
	const row = (of: Int32Array) => of.slice(k * WORDS, (k + 1) * WORDS).join(" ");
	return `piece ${k} is ${row(now)}, and was ${row(was)}`;
}

export const kept = (name: string, text: string): Kept => {
	const rows = rowsOf(shapeIn(text));
	return { name, text, count: rows.length / WORDS, pieces: packedRows(rows) };
};
