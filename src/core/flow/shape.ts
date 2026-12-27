/** Shapes made into pieces: a path's, a stack of rings' or plain blocks', where the shape is and as it is turned. */

import { hex, RAD } from "./along.js";
import { fallPieces } from "./falls.js";
import { pathPieces } from "./paths.js";
import {
	BLOCK,
	type FlowPiece,
	PIECE_MIDDLE,
	PIECE_SIZE,
	PIECE_STRIDE,
	PieceWriter,
} from "./pieces.js";
import type { BlocksShape, FlowShape, Vec } from "./recipe.js";
import { ringPieces } from "./rings.js";
import { ripplePieces } from "./ripples.js";
import { wavesPieces } from "./sea/breaker.js";
import { foamPieces } from "./sea/foam.js";
import { seaPieces } from "./sea/seas.js";
import { swellPieces } from "./swell.js";
import { shapeMiddle, sizeShape } from "./transform.js";
import { wavePieces } from "./waves.js";

function blockPieces(f: BlocksShape, out: PieceWriter): void {
	const ink = new Float64Array(3);
	for (const { p, s, c, a } of f.blocks) {
		const cos = Math.cos((a ?? 0) * RAD);
		const sin = Math.sin((a ?? 0) * RAD);
		ink.set(hex(c));
		out.add(new Float64Array([...p, 1, 0, 0, 0, cos, sin, 0, -sin, cos, ...s]), 0, ink, BLOCK);
	}
}

/**
 * The pieces of `f`, added to `out` where the shape is in the world. One with a
 * `grain` is made as large as it first was and then drawn that many times
 * larger: how far pieces reach over each other, and what is too small to
 * close, are studs, and would come out as other pieces at another size.
 */
export function writeShape(f: FlowShape, out: PieceWriter): void {
	const { grain, ...as } = f;
	out.within(f, grain);
	if (!grain) return write(f, out);
	const by = 1 / grain;
	// As it is turned, too: what hangs goes down in the world.
	write(sizeShape({ ...as, o: undefined } as FlowShape, [by, by, by], [0, 0, 0]), out);
}

type Maker<F> = (f: F, out: PieceWriter) => void;
/** Every way each kind has been made in, the first first: a shape's `made` says which. One that was released is never changed, and never taken out. */
export const MAKERS: {
	readonly [K in FlowShape["type"]]: readonly Maker<Extract<FlowShape, { type: K }>>[];
} = {
	path: [pathPieces, pathPieces],
	rings: [ringPieces],
	blocks: [blockPieces],
	wave: [wavePieces, wavesPieces],
	fall: [fallPieces],
	ripples: [ripplePieces],
	swell: [swellPieces],
	foam: [foamPieces],
	sea: [seaPieces],
};

function write(f: FlowShape, out: PieceWriter): void {
	(MAKERS[f.type][(f.made ?? 1) - 1] as Maker<FlowShape>)(f, out);
}

const own = new PieceWriter();

/** The pieces of `f` as objects. */
export function shapePieces(f: FlowShape): FlowPiece[] {
	own.clear();
	writeShape(f, own);
	return own.list();
}

/** The middle of a shape's foot in its own space: as low as its pieces go. Its middle, for one with none. */
export function shapeFoot(f: FlowShape): Vec {
	const middle = shapeMiddle(f);
	own.clear();
	writeShape({ ...f, o: undefined, r: undefined }, own);
	let low = Number.POSITIVE_INFINITY;
	for (let i = 0; i < own.count; i++) {
		const at = i * PIECE_STRIDE;
		const d = own.data;
		let half = 0;
		for (let a = 0; a < 3; a++) half += Math.abs(d[at + a * 3 + 1]) * d[at + PIECE_SIZE + a];
		low = Math.min(low, d[at + PIECE_MIDDLE + 1] - half / 2);
	}
	return [middle[0], Number.isFinite(low) ? low : middle[1], middle[2]];
}
