/**
 * No pinch zooms the page itself, in the editor and Node Design.
 *
 * Safari on iPad ignores the viewport's `maximum-scale`, so a pinch on
 * anything that does not take it -- a panel's notice, a toolbar, the space
 * round a card -- zoomed the whole page, chrome and all, and a pinch meant for
 * the 3D view that began a finger off it did too (canary.402, an iPad
 * recording redone twice for it). The canvases and the 3D view take their own
 * pinches first; this answers every other one with nothing.
 *
 * The documentation window is left alone: it is text to read, and zooming it
 * is how some people read it.
 */

import { currentPage } from "./pages.js";

const installed = new WeakSet<EventTarget>();

export function installPageZoomGuard(
	target: EventTarget = document,
	onDocs: () => boolean = () => currentPage() === "docs",
): void {
	if (installed.has(target)) return;
	installed.add(target);
	const refuse = (event: Event) => {
		if (!onDocs()) event.preventDefault();
	};
	// Safari's own pinch events, which every browser on an iPad sends:
	// refused, the page does not scale. Touches are left as they are, so a
	// list still scrolls and the 3D view still reads its fingers.
	target.addEventListener("gesturestart", refuse);
	target.addEventListener("gesturechange", refuse);
}
