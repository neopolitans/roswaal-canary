/** The drafting tools as they are now, for what stands elsewhere and shows them: the Tool Plaza. Sketch says what they are, and does what is asked. */

import type { DraftKind } from "../../../../core/sketches/drafting.js";
import type { DraftWays } from "./draftWays.js";

export interface DraftOffer {
	/** Those that are out. */
	readonly out: readonly DraftKind[];
	readonly ways: DraftWays;
	set(ways: Partial<DraftWays>): void;
	/** The one in hand nearer by so many steps, or further off. */
	push(steps: number): void;
	/** Back to the view one had of the one in hand as it was put there. */
	look(): void;
	/** The one in hand comes to the view one has now. */
	here(): void;
	away(): void;
}
let now: DraftOffer | null = null;
export const drafting = (): DraftOffer | null => now;
/** Sketch is here, and has them, until the returned function. */
export function offerDrafting(offer: DraftOffer): () => void {
	now = offer;
	return () => {
		if (now === offer) now = null;
	};
}
