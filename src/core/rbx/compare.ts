/**
 * Whether two readings of a place are the same, to the last part of every
 * value: what a write is checked by, where the place is not read again whole.
 *
 * Stricter than the checks a write's new value gets (`edit.ts`'s `same`, a
 * float as its 32 bits): what a write did not touch reads back exactly as it
 * read before, so anything less is a difference.
 */

/** Whether two byte runs hold the same bytes. */
export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
	if (a === b) return true;
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
	return true;
}

/**
 * Whether two values a reader decoded are the same in every part. An
 * instance, where a value holds one, is the same if `sameInstance` says so:
 * by default only itself.
 */
export function exactly(
	a: unknown,
	b: unknown,
	sameInstance: (a: object, b: object) => boolean = (x, y) => x === y,
): boolean {
	// Not `===` first: that takes -0 for 0, and they are different bytes.
	if (typeof a === "number" || typeof b === "number") return Object.is(a, b);
	if (a === b) return true;
	if (a instanceof Uint8Array || b instanceof Uint8Array)
		return a instanceof Uint8Array && b instanceof Uint8Array && sameBytes(a, b);
	if (Array.isArray(a) || Array.isArray(b)) {
		if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
		for (let i = 0; i < a.length; i++) if (!exactly(a[i], b[i], sameInstance)) return false;
		return true;
	}
	if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
	// An instance, from a reference: never walked into, as its tree leads back to it.
	if ("children" in a || "children" in b) return sameInstance(a, b);
	const keys = Object.keys(a);
	if (keys.length !== Object.keys(b).length) return false;
	for (const k of keys) {
		if (!(k in b)) return false;
		const [x, y] = [(a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]];
		if (!exactly(x, y, sameInstance)) return false;
	}
	return true;
}
