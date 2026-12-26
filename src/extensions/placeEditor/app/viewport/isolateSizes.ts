/** An isolated piece's sizes, drawn over the view beside its edges: `isolate.ts` says where. */

import { type Piece, studsSaid } from "../../core/isolate.js";
import { gizmoCss, gizmoEdgeOf, shownGizmos } from "../../gizmoColours.js";
import { axisColours, axisCss } from "./axisColours.js";
import { GIZMO_EDGE, GIZMO_EDGE_ALPHA, GIZMO_LINE } from "./gizmoDraw.js";
import { sizeMarks } from "./isolate.js";
import { screenPoint, type ViewShot } from "./marquee.js";

/** Room for a number, in CSS pixels a figure and round them. */
const FIGURE = 7.5;
const PAD = 14;

/** `piece`'s sizes as `shot` sees it, over `canvas`: in `was` where that is still there, else in one made for it. */
export function drawSizes(
	was: SVGSVGElement | null,
	canvas: HTMLCanvasElement,
	piece: Piece | null,
	shot: (box: DOMRect) => ViewShot,
): SVGSVGElement | null {
	const holder = canvas.parentElement;
	if (!piece || !holder) {
		was?.remove();
		return null;
	}
	let mark = was;
	if (!mark || mark.parentElement !== holder) {
		mark?.remove();
		mark = document.createElementNS("http://www.w3.org/2000/svg", "svg");
		mark.setAttribute("class", "vp-pivot vp-sizes");
		mark.setAttribute("aria-hidden", "true");
		holder.append(mark);
	}
	const box = canvas.getBoundingClientRect();
	Object.assign(mark.style, {
		left: `${canvas.offsetLeft}px`,
		top: `${canvas.offsetTop}px`,
		width: `${box.width}px`,
		height: `${box.height}px`,
	});
	const seen = shot(box);
	const n = (v: number) => v.toFixed(1);
	const text = sizeMarks(piece, seen.eye, (point) => screenPoint(seen, point))
		.map(({ axis, from, to, label: [x, y] }) => {
			const said = studsSaid(piece.size[axis]);
			const wide = said.length * FIGURE + PAD;
			const ends = `x1="${n(from[0])}" y1="${n(from[1])}" x2="${n(to[0])}" y2="${n(to[1])}"`;
			// As the gizmos' lines are drawn: their edge, then the axis's colour.
			const { edge } = shownGizmos();
			const rim = gizmoCss(gizmoEdgeOf(edge, axisColours()[axis]));
			const round = GIZMO_LINE + 2 * GIZMO_EDGE * edge.wide;
			return (
				(edge.wide > 0
					? `<line ${ends} stroke="${rim}" stroke-opacity="${GIZMO_EDGE_ALPHA}" stroke-width="${round}"/>`
					: "") +
				`<line ${ends} stroke="${axisCss(axis)}" stroke-width="${GIZMO_LINE}"/>` +
				`<rect x="${n(x - wide / 2)}" y="${n(y - 10)}" width="${n(wide)}" height="20" rx="5"/>` +
				`<text x="${n(x)}" y="${n(y + 4.5)}">${said}</text>`
			);
		})
		.join("");
	// Read back it is written another way: kept beside it, a still view's frames write nothing.
	if (mark.dataset.drawn !== text) {
		mark.dataset.drawn = text;
		mark.innerHTML = text;
	}
	return mark;
}
