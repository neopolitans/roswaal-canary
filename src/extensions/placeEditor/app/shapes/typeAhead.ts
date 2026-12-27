/**
 * Letters typed while the pointer is on the brush library are words to find a
 * brush by, and not the mode's keys: those of `listen.ts` ask here first.
 */

type Takes = (e: KeyboardEvent) => boolean;
let takes: Takes | null = null;

/** `take` is asked of each key, until the answer is called: true for one it took. */
export function takeTyping(take: Takes): () => void {
	takes = take;
	return () => {
		if (takes === take) takes = null;
	};
}
export const isTyping = (e: KeyboardEvent): boolean => takes?.(e) ?? false;

/** Whether a key is a letter or a number by itself, or takes back the last of some `there` are. */
export function isLetter(
	{ key, ctrlKey, metaKey, altKey, repeat }: KeyboardEvent,
	there: boolean,
): boolean {
	if (ctrlKey || metaKey || altKey || repeat) return false;
	return /^[\p{L}\p{N}]$/u.test(key) || (there && key === "Backspace");
}
