/** What lies over the editor's place, in a second view: what is picked, the sketch, and shapes not made yet. */

import type { PicksTold } from "../../../../app/secondView/messages.js";
import type { ViewSide } from "../../../../app/secondView/viewSide.js";
import { EMPTY_SKETCH, type Sketch } from "../../../../core/sketches/sketch.js";
import { SketchBook } from "../sketches/book.js";
import type { ViewportController } from "../viewport/controller.js";
import type { MadeFrom } from "../viewport/madeFrom.js";
import { DrawnHere } from "./drawnHere.js";
import { HandHearer } from "./handTold.js";
import { ShapesHearer, type ShapesTold } from "./shapesTold.js";
import { type SketchTold, sketchHeard } from "./sketchTold.js";
import { paced } from "./tells.js";

/** How long shapes wait for the version of the place they were told with, in milliseconds. */
const WAITS = 800;

/** A sketch that is read from nowhere and written nowhere: it is the editor's. */
const seenBook = () => new SketchBook({ read: async () => null, write: async () => "" });

/** Answers what draws in it, and the end of it all. */
export function followOver(
	side: ViewSide,
	controller: ViewportController,
): { drawn: DrawnHere; stop: () => void } {
	const book = seenBook();
	controller.seeBook(book);
	let sketch: Sketch = EMPTY_SKETCH;
	let hidden: boolean | null = null;
	const hands = new HandHearer();
	const drawn = new DrawnHere(side, book, () => controller.handBusy());
	const drawing = drawn.start();
	const others = othersHand(controller, drawn);
	side.on<SketchTold>("sketch", (told, whole) => {
		const now = sketchHeard(whole ? EMPTY_SKETCH : sketch, told);
		const hand = hands.next(told.hand);
		if (!now || hand === undefined) return side.again("sketch");
		sketch = now;
		const wasHand = controller.seeHand(hand);
		const another = hidden !== told.hidden;
		if (another) book.hidden = told.hidden;
		hidden = told.hidden;
		drawn.told(now, told.of ?? "", told.acts?.[side.id] ?? 0);
		// What is another in the sketch itself the book tells of: the word of a line drawn here is no
		// new picture. Nor is one drawn under a hand that draws, for a line that is not its own.
		if ((wasHand || hand || another) && !controller.handBusy()) book.tell();
	});

	side.on("assets", () => controller.assetsAgain());
	side.on<MadeFrom | null>("made", (made) => controller.seeMade(made));
	side.on<PicksTold>("picks", ({ stamp, items }) => controller.seePicks(stamp, items));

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
	const over = controller.subscribe(() => {
		if (held && held.stamp === controller.picksNow()?.stamp) letGo();
	});
	return {
		drawn,
		stop: () => {
			over();
			others();
			drawing();
		},
	};
}

/** The line under way here, told to the others as it grows. */
function othersHand(controller: ViewportController, drawn: DrawnHere): () => void {
	let was: readonly Float32Array[] | null = null;
	const tell = paced(() => {
		const { hand } = controller.sketchNow();
		if ((hand?.runs ?? null) === was) return;
		was = hand?.runs ?? null;
		drawn.hand(hand);
	});
	const over = controller.onOver(tell);
	return () => {
		over();
		tell.stop();
	};
}
