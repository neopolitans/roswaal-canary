/**
 * A panel that is dragged out of tucks to the side while the drag is on.
 *
 * A file from the Project tree, an instance from the DataModel, a variable:
 * each reaches a graph or the code by being dragged there, and the panel it is
 * dragged out of -- a tablet's drawer, a window floating over the graph -- sat
 * on top of the place it was headed for. A drawer used to be put away as the
 * drag left it, which showed the graph but meant opening the drawer again for
 * every file after the first (the author, 16 Dec 2026).
 *
 * So the panel slides most of the way off toward its own edge instead, leaving
 * a strip in sight to say it is still there, and slides back when the drag
 * ends -- dropped or given up -- with its scroll, selection, open folders and
 * filter as they were, since it never left the page.
 *
 * - **Once the drag leaves the panel, not as it starts.** A file dropped into a
 *   folder, an instance onto another, a variable moved up its list: those end
 *   inside the panel, which has to stay for them.
 * - **Back over the strip brings the panel back**, for a drop inside it after
 *   all. It does not tuck again until the drag has been inside it: a window
 *   comes back to where it was, which need not be under the pointer, and would
 *   otherwise leave and return for as long as the pointer stayed put.
 * - **Moved by a transform**, set from here on the element itself. Nothing is
 *   laid out again and React is not asked to draw: the row being dragged has to
 *   stay the same element in the page, or Safari and Chrome end the drag.
 *   Marked with an attribute rather than a class, since React writes the whole
 *   class back whenever one of the card's own changes.
 * - **Only what covers the editor**: drawers, floating cards and pinned
 *   windows. A column docked along a side of a computer's window is at the edge
 *   already, with the graph in sight beside it.
 *
 * Both kinds of drag arrive here as the same events: the browser's own, and
 * the ones `touch.ts` makes from a held finger. The styles are in `theme.css`,
 * under "a panel tucked aside".
 */

export interface TuckRect {
	left: number;
	top: number;
	width: number;
	height: number;
}

export interface TuckSize {
	width: number;
	height: number;
}

export type TuckEdge = "left" | "right" | "top" | "bottom";

/** How much of a tucked panel stays in sight, in CSS pixels. */
export const TUCK_SLIVER = 32;

/** What tucks: a tablet's or phone's drawer, a floating card, a pinned window. */
export const TUCK_CONTAINERS = ".dock.drawer, .float-panel";

/** How much of the window's width a panel spans before it tucks down or up instead. */
const WIDE = 0.8;

/**
 * The edge a panel tucks toward: the nearer side of the window, by its middle.
 * A panel most of the window wide -- a phone's sheet from the bottom -- has no
 * side to go to, so it goes down, or up when it is in the top half.
 */
export function tuckEdge(rect: TuckRect, viewport: TuckSize): TuckEdge {
	if (rect.width >= viewport.width * WIDE)
		return rect.top + rect.height / 2 < viewport.height / 2 ? "top" : "bottom";
	return rect.left + rect.width / 2 <= viewport.width / 2 ? "left" : "right";
}

/**
 * How far a panel moves to be tucked: off its edge of the window but for a
 * strip. Never back toward the middle, for a panel already further off than
 * that, and never by more than is left of it to hide.
 */
export function tuckOffset(
	rect: TuckRect,
	viewport: TuckSize,
	edge: TuckEdge = tuckEdge(rect, viewport),
	sliver = TUCK_SLIVER,
): { x: number; y: number } {
	switch (edge) {
		case "left":
			return { x: Math.min(0, sliver - (rect.left + rect.width)), y: 0 };
		case "right":
			return { x: Math.max(0, viewport.width - sliver - rect.left), y: 0 };
		case "top":
			return { x: 0, y: Math.min(0, sliver - (rect.top + rect.height)) };
		default:
			return { x: 0, y: Math.max(0, viewport.height - sliver - rect.top) };
	}
}

/** Whether a point is on the panel where it rests while tucked. */
export function overTucked(
	point: { x: number; y: number },
	rect: TuckRect,
	offset: { x: number; y: number },
): boolean {
	const left = rect.left + offset.x;
	const top = rect.top + offset.y;
	return (
		point.x >= left &&
		point.x <= left + rect.width &&
		point.y >= top &&
		point.y <= top + rect.height
	);
}

/**
 * Where a panel is during a drag that began in it: `home`, where it was;
 * `tucked`; or `returning`, on its way back because the drag came over its
 * strip, and not to tuck again until the drag is inside it.
 */
export type TuckPhase = "home" | "tucked" | "returning";

/**
 * The phase after a drag has moved.
 *
 * @param inside the drag is over the panel itself, wherever it is now.
 * @param onStrip the pointer is where the panel rests while tucked. Asked as
 *   well as `inside` because a panel sliding away passes under a pointer that
 *   has only just left it, which is not the drag coming back.
 */
export function tuckPhase(phase: TuckPhase, inside: boolean, onStrip: boolean): TuckPhase {
	if (phase === "home") return inside ? "home" : "tucked";
	if (phase === "tucked") return inside && onStrip ? "returning" : "tucked";
	return inside ? "home" : "returning";
}

let installed = false;

/** Watches the page's drags, and tucks the panel one is dragged out of. Once. */
export function installDragTuck(target: Window = window): void {
	if (installed) return;
	installed = true;

	const root = target.document.documentElement;
	let drag: {
		panel: HTMLElement;
		phase: TuckPhase;
		rect: TuckRect;
		offset: { x: number; y: number };
	} | null = null;

	const show = () => {
		if (!drag) return;
		if (drag.phase === "tucked") {
			drag.panel.style.setProperty("--tuck-x", `${drag.offset.x}px`);
			drag.panel.style.setProperty("--tuck-y", `${drag.offset.y}px`);
			drag.panel.setAttribute("data-drag-tucked", "");
			// For what lies over the editor on the panel's behalf: a drawer's
			// backdrop would take the drop the graph under it is there for.
			root.setAttribute("data-drag-tucking", "");
		} else {
			drag.panel.removeAttribute("data-drag-tucked");
			root.removeAttribute("data-drag-tucking");
		}
	};

	const end = () => {
		if (!drag) return;
		const { panel } = drag;
		drag = null;
		// The distances stay on the panel: they mean nothing without the attribute.
		panel.removeAttribute("data-drag-tucked");
		root.removeAttribute("data-drag-tucking");
	};

	// As it bubbles, after the source has had its say: a slider in a row
	// refuses the drag, and a refused drag never ends.
	target.addEventListener("dragstart", (e) => {
		end();
		if (e.defaultPrevented || !(e.target instanceof Element)) return;
		// One made from a finger that the source put nothing in is dropped by
		// `touch.ts` without a `dragend`.
		if (!e.isTrusted && (e.dataTransfer?.types.length ?? 0) === 0) return;
		const panel = e.target.closest<HTMLElement>(TUCK_CONTAINERS);
		if (!panel) return;
		// Measured now, while it is where it belongs.
		const box = panel.getBoundingClientRect();
		const rect = { left: box.left, top: box.top, width: box.width, height: box.height };
		const viewport = { width: target.innerWidth, height: target.innerHeight };
		drag = { panel, phase: "home", rect, offset: tuckOffset(rect, viewport) };
	});

	target.addEventListener(
		"dragover",
		(e) => {
			if (!drag) return;
			const inside = e.target instanceof Node && drag.panel.contains(e.target);
			const next = tuckPhase(
				drag.phase,
				inside,
				overTucked({ x: e.clientX, y: e.clientY }, drag.rect, drag.offset),
			);
			if (next === drag.phase) return;
			drag.phase = next;
			show();
		},
		true,
	);

	// Dropped, given up with Escape, let go over nothing, or the finger lost:
	// each ends in `dragend` on the source. `drop` as well, and the next press,
	// for a source that was taken out of the page meanwhile and so cannot say.
	target.addEventListener("dragend", end, true);
	target.addEventListener("drop", end, true);
	target.addEventListener(
		"pointerdown",
		(e) => {
			if (e.isPrimary) end();
		},
		true,
	);
}
