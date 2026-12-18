/**
 * Bytes as base64 and back, for where bytes have to be text: a value an undo
 * puts back, which the editor keeps and sends as JSON (`rbx/rawValue.ts`), an
 * XML place's own binary values, and a file from a caller that can send JSON
 * alone. What crosses between the editor and its host as bytes crosses as
 * bytes: `wire.ts`. `atob` and `TextDecoder` exist in Node, the browser and a
 * worker alike.
 */

/** The browser's own encoder, where it has one. */
const nativeToBase64 = (Uint8Array.prototype as { toBase64?: (this: Uint8Array) => string })
	.toBase64;

export function toBase64(bytes: Uint8Array): string {
	if (nativeToBase64) return nativeToBase64.call(bytes);
	return toBase64ByHand(bytes);
}

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const LETTERS = Uint8Array.from(ALPHABET, (letter) => letter.charCodeAt(0));
const PAD = "=".charCodeAt(0);
const ascii = new TextDecoder();

/**
 * `toBase64` where there is no native encoder: the letters as bytes, read as
 * text once. `btoa` of a string built from the bytes in slices gave the same
 * text eight times slower (26 ms of an edit's answer, 17 Dec 2026, when a
 * place's scene crossed as base64). Exported for its test.
 */
export function toBase64ByHand(bytes: Uint8Array): string {
	const n = bytes.length;
	const out = new Uint8Array(Math.ceil(n / 3) * 4);
	let at = 0;
	let i = 0;
	for (; i + 2 < n; i += 3) {
		const three = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
		out[at++] = LETTERS[three >> 18];
		out[at++] = LETTERS[(three >> 12) & 63];
		out[at++] = LETTERS[(three >> 6) & 63];
		out[at++] = LETTERS[three & 63];
	}
	if (i < n) {
		const two = i + 1 < n;
		const three = (bytes[i] << 16) | (two ? bytes[i + 1] << 8 : 0);
		out[at++] = LETTERS[three >> 18];
		out[at++] = LETTERS[(three >> 12) & 63];
		out[at++] = two ? LETTERS[(three >> 6) & 63] : PAD;
		out[at++] = PAD;
	}
	return ascii.decode(out);
}

/** The browser's own decoder, where it has one: many times quicker on a place's buffers. */
const nativeFromBase64 = (Uint8Array as { fromBase64?: (text: string) => Uint8Array }).fromBase64;

export function fromBase64(text: string): Uint8Array {
	if (nativeFromBase64) return nativeFromBase64.call(Uint8Array, text);
	return fromBase64ByHand(text);
}

/** `fromBase64` where there is no native decoder. Exported for its test. */
export function fromBase64ByHand(text: string): Uint8Array {
	const binary = atob(text);
	const out = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
	return out;
}
