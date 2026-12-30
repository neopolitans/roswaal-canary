/** Takes a brush by its id, by whoever sculpts now: for a menu that is no part of Sculpt. */
let taker: ((id: string) => void) | null = null;
export function setBrushTaker(take: (id: string) => void): () => void {
	taker = take;
	return () => {
		if (taker === take) taker = null;
	};
}
export const brushTaker = (): ((id: string) => void) | null => taker;
