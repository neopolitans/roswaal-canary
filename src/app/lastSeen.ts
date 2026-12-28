/**
 * The page as it was the moment something threw, to stand behind the message:
 * a copy of what is drawn, that nobody can press. Taken while React still has
 * the old page up, which it takes down for the message.
 *
 * Whatever is wrong already is not to be made worse: anything that fails here
 * leaves no picture, and the message stands on plain ground.
 */

/** Past so many elements a copy is a wait of its own, and is not made. */
const MOST = 20_000;

/** Those who draw once more for it, as what a graphics card drew is gone from the page when its turn ends. */
const drawers = new Set<() => void>();
export function drawsForLastSeen(draw: () => void): () => void {
	drawers.add(draw);
	return () => void drawers.delete(draw);
}

export function lastSeen(root: Element | null = document.getElementById("root")): Element | null {
	try {
		if (!root?.firstChild || root.getElementsByTagName("*").length > MOST) return null;
		const copy = root.cloneNode(true) as Element;
		copy.removeAttribute("id");
		for (const draw of drawers) {
			try {
				draw();
			} catch {
				// It may be what broke.
			}
		}
		const were = root.getElementsByTagName("canvas");
		const now = copy.getElementsByTagName("canvas");
		for (let i = 0; i < were.length; i++) {
			// What a graphics card drew may be gone from it by now: that one stays empty.
			try {
				now[i].getContext("2d")?.drawImage(were[i], 0, 0);
			} catch {
				continue;
			}
		}
		return copy;
	} catch {
		return null;
	}
}
