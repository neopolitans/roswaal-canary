/**
 * What a key or a held button asks for at the hand: the ring of tools, or a
 * size to follow it. The mode that is out hears it, and has them (HandTools.tsx).
 */

export type HandAsk =
	/** `held`: by a pointer that is still down, from where it is. */
	{ what: "ring"; held?: { id: number; x: number; y: number } } | { what: "size" | "second" };

const listeners = new Set<(ask: HandAsk) => void>();
export function askHand(ask: HandAsk): void {
	for (const heard of listeners) heard(ask);
}
export function onHandAsk(heard: (ask: HandAsk) => void): () => void {
	listeners.add(heard);
	return () => void listeners.delete(heard);
}

/** How long a press is held before it is for the ring, in milliseconds. */
export const HOLDS = 380;
