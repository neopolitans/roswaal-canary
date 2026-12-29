/**
 * How Share View's messages travel between the editor's computer and a device
 * (`src/server/share/`): each value as a frame of `wire.ts`, so that typed
 * arrays stay what they are, and its length before it, one after another in a
 * stream or a request. An empty one only says that somebody is there.
 */

import { frame, frameLength, pack, unframe } from "./wire.js";

/** `value` in pieces ready to be written, its length first. */
export function sealed(value: unknown): Uint8Array[] {
	const pieces = frame(pack(value));
	const length = new Uint8Array(4);
	new DataView(length.buffer).setUint32(0, frameLength(pieces), true);
	return [length, ...pieces];
}
export const NOTHING = new Uint8Array(4);

/** Calls `each` with every value in the bytes given to it, however they are cut. Throws for one longer than `most`. */
export function opener(each: (value: unknown) => void, most: number): (chunk: Uint8Array) => void {
	const head = new Uint8Array(4);
	let have = 0;
	let body: Uint8Array | null = null;
	let got = 0;
	return (chunk) => {
		let at = 0;
		while (at < chunk.length) {
			if (!body) {
				while (have < 4 && at < chunk.length) head[have++] = chunk[at++];
				if (have < 4) return;
				have = 0;
				const length = new DataView(head.buffer).getUint32(0, true);
				if (length === 0) continue;
				if (length > most) throw new Error("What was sent is too large.");
				body = new Uint8Array(length);
				got = 0;
			}
			const piece = chunk.subarray(at, at + body.length - got);
			body.set(piece, got);
			got += piece.length;
			at += piece.length;
			if (got < body.length) return;
			const whole = body;
			body = null;
			each(unframe(whole));
		}
	};
}

/** Every value in `bytes`. Throws for one longer than `most`, and for more than `count` of them. */
export function openAll(bytes: Uint8Array, most: number, count = 1e6): unknown[] {
	const out: unknown[] = [];
	const open = opener((value) => {
		if (out.length >= count) throw new Error("What was sent is too much at once.");
		out.push(value);
	}, most);
	open(bytes);
	return out;
}
