/**
 * What a key or a held button asks for at the hand: the ring of tools, or a
 * size to follow it. The mode that is out hears it, and has them (HandTools.tsx).
 */

export type HandAsk =
	/** `held`: by a pointer that is still down, from where it is. `at`: there, and not where the hand was last. */
	| { what: "ring"; held?: { id: number; x: number; y: number }; at?: { x: number; y: number } }
	| { what: "size" | "second" }
	/** Everything the mode has, round the hand. */
	| { what: "menu" };

/** A tap of the pen's button, or a click of the mouse's right one, in a mode that draws. */
export const ringAtHand = (x: number, y: number): void => askHand({ what: "ring", at: { x, y } });

const listeners = new Set<(ask: HandAsk) => void>();
export function askHand(ask: HandAsk): void {
	for (const heard of listeners) heard(ask);
}
export function onHandAsk(heard: (ask: HandAsk) => void): () => void {
	listeners.add(heard);
	return () => void listeners.delete(heard);
}

/** Where the hand was last, for what it opens with no button of its own. */
let hand = { x: 0, y: 0 };
export const handAt = (): { x: number; y: number } => hand;
export const handWas = (at: { x: number; y: number }): void => {
	hand = at;
};

/** How long a press is held before it is for the ring, in milliseconds. */
export const HOLDS = 380;
