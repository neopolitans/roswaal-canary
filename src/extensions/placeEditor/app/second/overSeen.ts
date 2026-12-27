/** What lies over the editor's place, in a second view: what is picked, the sketch, and shapes not made yet. */

import type { PicksTold } from "../../../../app/secondView/messages.js";
import type { ViewSide } from "../../../../app/secondView/viewSide.js";
import { EMPTY_SKETCH, type Sketch } from "../../../../core/sketches/sketch.js";
import { SketchBook } from "../sketches/book.js";
import type { ViewportController } from "../viewport/controller.js";
import { ShapesHearer, type ShapesTold } from "./shapesTold.js";
import { type SketchTold, sketchHeard } from "./sketchTold.js";

/** How long shapes wait for the version of the place they were told with, in milliseconds. */
const WAITS = 800;

/** A sketch that is read from nowhere and written nowhere: it is the editor's. */
const seenBook = () =>
	new SketchBook({
		read: async () => null,
		write: () => Promise.reject(new Error("A second view writes no sketch.")),
	});

export function followOver(side: ViewSide, controller: ViewportController): () => void {
	const book = seenBook();
	controller.seeBook(book);
	let sketch: Sketch = EMPTY_SKETCH;
	side.on<SketchTold>("sketch", (told, whole) => {
		const now = sketchHeard(whole ? EMPTY_SKETCH : sketch, told);
		if (!now) return side.again("sketch");
		sketch = now;
		book.sketch = now;
		book.hidden = told.hidden;
		controller.seeHand(told.hand);
		book.tell();
	});

	side.on("assets", () => controller.assetsAgain());
	side.on<PicksTold>("picks", ({ stamp, items }) => controller.pickAllAt(stamp, items));

	const shapes = new ShapesHearer();
	let held: { stamp: string; show: () => void } | null = null;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const letGo = () => {
		clearTimeout(timer);
		const now = held;
		held = null;
		now?.show();
	};
	side.on<ShapesTold>("shapes", (told, whole) => {
		const now = shapes.hear(told, whole);
		if (!now) return side.again("shapes");
		const { stamp, taken } = told;
		held = { stamp, show: () => controller.seeShapes(now, taken, stamp) };
		// Put in the place by now, they go from over it as it comes with them, and not before.
		if (stamp === controller.picksNow()?.stamp) return letGo();
		clearTimeout(timer);
		timer = setTimeout(letGo, WAITS);
	});
	return controller.subscribe(() => {
		if (held && held.stamp === controller.picksNow()?.stamp) letGo();
	});
}
