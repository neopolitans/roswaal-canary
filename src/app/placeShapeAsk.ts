/**
 * Edit shape asked for from DataModel's tree, a menu or Properties: the 3D
 * view brings Shapes out with those shapes taken up in it, at once where one
 * is on screen, or once one is opened for it (`viewport/controller.ts`). Use
 * as brush tip goes the same way, for parts and Models that are no shapes.
 */

/** The most a request waits for a view to open and draw the place. */
const WAIT = 20_000;

/** The Models of shapes to edit, by the numbers of the place's version `stamp`; or what a brush is to lay along its lines. */
export interface ShapesAsked {
	stamp: string;
	items: readonly number[];
	as?: "tip";
}

let editor: ((asked: ShapesAsked) => boolean) | null = null;
let pending: { asked: ShapesAsked; at: number } | null = null;

/** The view that edits them: set while one is on screen, until the returned function. */
export function setShapeEditor(run: (asked: ShapesAsked) => boolean): () => void {
	editor = run;
	return () => {
		if (editor === run) editor = null;
	};
}

/** Done now, or kept for a view that is opened for it ("waiting"). */
export function requestShapeEdit(asked: ShapesAsked, now = Date.now()): "done" | "waiting" {
	if (editor?.(asked)) {
		pending = null;
		return "done";
	}
	pending = { asked, at: now };
	return "waiting";
}

/** The request kept for a view, once it has drawn the version `stamp`: taken once. */
export function takeShapesAsked(stamp: string | undefined, now = Date.now()): ShapesAsked | null {
	const was = pending;
	if (!was || was.asked.stamp !== stamp) return null;
	pending = null;
	return now - was.at <= WAIT ? was.asked : null;
}
