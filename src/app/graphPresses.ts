/**
 * What a press, a scroll and a key do on the graph canvas and on a node map,
 * as plain answers: which modifiers a gesture reads, and what it then does.
 *
 * The canvases ask these as they handle an event, and Show Keys asks them to
 * say what is held (`showkeys/graphGestures.ts`), so a hint cannot say one
 * thing and the canvas do another. Nothing here changes a graph.
 */

import { GRAPH, type GraphKey, MAP, type MapKey } from "./actions/graph.js";
import { heard } from "./actions/keys.js";
import type { KeyPress } from "./keys.js";

/** The modifiers a pointer or wheel event carries. */
export type Modifiers = Pick<KeyPress, "shiftKey" | "ctrlKey" | "altKey" | "metaKey">;

/** A press on the canvas: which button, by what, with what held. */
export interface CanvasPress extends Modifiers {
	button: number;
	pointerType: string;
}

/** What a drag from empty canvas does; null for a press it leaves alone. */
export type SurfaceDrag = "pan" | "zoom" | "box" | "addBox" | null;

/** Shift or Ctrl adds what is pressed to the selection. */
export function addsToGraph(e: Modifiers): boolean {
	return e.shiftKey || e.ctrlKey;
}

/** Ctrl or Cmd and a drag from empty canvas zooms, as in the 3D view, but for a finger. */
const zooms = (press: CanvasPress): boolean =>
	press.button === 0 && press.pointerType !== "touch" && (press.ctrlKey || press.metaKey);

/** A drag from empty canvas on a graph: the middle button, Alt or a finger pans, and Shift's box adds. */
export function graphDrag(press: CanvasPress): SurfaceDrag {
	if (press.button === 1) return "pan";
	if (press.button !== 0) return null;
	if (zooms(press)) return "zoom";
	if (press.altKey || press.pointerType === "touch") return "pan";
	return press.shiftKey ? "addBox" : "box";
}

/** On a node map Cmd adds as well, and a pen pans as a finger does. */
export function addsToMap(e: Modifiers): boolean {
	return e.shiftKey || e.ctrlKey || e.metaKey;
}

/** A drag from empty canvas on a node map. */
export function mapDrag(press: CanvasPress): SurfaceDrag {
	if (zooms(press)) return "zoom";
	if (press.pointerType !== "mouse") return "pan";
	if (press.button === 1) return "pan";
	if (press.button !== 0) return null;
	if (press.altKey) return "pan";
	return press.shiftKey ? "addBox" : "box";
}

/** Shift, as a node is dragged, keeps it to the grid. */
export function snapsMove(e: Modifiers): boolean {
	return e.shiftKey;
}

/** Shift on a pin takes every wire off it. */
export function clearsPin(e: Modifiers): boolean {
	return e.shiftKey;
}

/** Shift or Alt on a wire takes it away. */
export function cutsWire(e: Modifiers): boolean {
	return e.shiftKey || e.altKey;
}

/** Ctrl or Cmd asks for the picker that draws each node, rather than the menu. */
export function picksByPicture(e: Modifiers): boolean {
	return e.ctrlKey || e.metaKey;
}

/** Ctrl as something is dropped: a Set for a Get, or a Cast for a local. */
export function dropsOther(e: Modifiers): boolean {
	return e.ctrlKey;
}

/**
 * Whether a scroll zooms. Ctrl is also what a browser adds to a trackpad's
 * pinch, and anything sideways is a trackpad or a tilting wheel, only ever
 * meant to move.
 */
export function wheelZooms(e: Modifiers, wheel: "zoom" | "pan", dx: number): boolean {
	return e.ctrlKey || e.metaKey || (wheel === "zoom" && dx === 0);
}

/** What a key asks of a graph: the editor's canvas, and Node Design's for the part it takes. */
export const graphKey = (e: KeyPress): GraphKey | null => heard(e, GRAPH);

/** What a key asks of a node map, which has fewer. */
export const mapKey = (e: KeyPress): MapKey | null => heard(e, MAP);
