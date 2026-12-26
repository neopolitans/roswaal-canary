/** Shapes made into pieces: a path's, a stack of rings' or plain blocks', where the shape is and as it is turned. */

import { hex, RAD } from "./along.js";
import { fallPieces } from "./falls.js";
import { pathPieces } from "./paths.js";
import { BLOCK, type FlowPiece, PieceWriter } from "./pieces.js";
import type { BlocksShape, FlowShape } from "./recipe.js";
import { ringPieces } from "./rings.js";
import { ripplePieces } from "./ripples.js";
import { swellPieces } from "./swell.js";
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

/** The pieces of `f`, added to `out` where the shape is in the world. */
export function writeShape(f: FlowShape, out: PieceWriter): void {
	out.within(f);
	if (f.type === "path") pathPieces(f, out);
	else if (f.type === "rings") ringPieces(f, out);
	else if (f.type === "wave") wavePieces(f, out);
	else if (f.type === "fall") fallPieces(f, out);
	else if (f.type === "ripples") ripplePieces(f, out);
	else if (f.type === "swell") swellPieces(f, out);
	else blockPieces(f, out);
}

const own = new PieceWriter();

/** The pieces of `f` as objects. */
export function shapePieces(f: FlowShape): FlowPiece[] {
	own.clear();
	writeShape(f, own);
	return own.list();
}
