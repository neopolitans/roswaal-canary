/** The keys while a place is sketched in, by `gestures.ts`. */

import { SKETCH } from "../../../../app/actions/sculpt.js";
import { askHand } from "../shapes/handAsks.js";
import { listenKeys } from "../shapes/listen.js";
import type { SketchSession } from "./session.js";

/** A key's share of a size each time it is heard. */
const LARGER = 1.12;

/** Until the returned function. `picked`: something sketched is picked in DataModel. */
export function listenSketchKeys(
	session: SketchSession,
	picked: () => boolean = () => false,
): () => void {
	const { getState } = session;
	const once = (run: () => void) => (again: boolean) => {
		if (!again) run();
	};
	return listenKeys(session, SKETCH, {
		pencil: once(() => session.take("pencil")),
		ink: once(() => session.take("ink")),
		highlight: once(() => session.take("highlight")),
		wash: once(() => session.take("wash")),
		rub: once(() => session.take("rub")),
		edit: once(() => session.select()),
		move: once(() => session.edit("move")),
		turn: once(() => session.edit("turn")),
		scale: once(() => session.edit("size")),
		delete: once(() => session.deleteLine()),
		duplicate: once(() => session.duplicateLines()),
		// And back to 3D.
		note: once(() => session.drawOn(getState().on === "note" ? "air" : "note")),
		// Held in 3D, a scroll moves the flat: what it does by itself waits until it is let go.
		on: once(() =>
			getState().draft || ["air", "note"].includes(getState().on)
				? session.grid.hold(true)
				: session.drawOnNext(),
		),
		flat: once(() => session.turnFlat()),
		arm: once(() => session.draftWith("arm")),
		ruler: once(() => session.draftWith("ruler")),
		angle: once(() => session.draftWith("square")),
		protractor: once(() => session.draftWith("protractor")),
		compass: once(() => session.draftWith("compass")),
		draftSnap: once(() => session.draftSnap()),
		join: once(() => session.join(!getState().joins)),
		square: once(() => session.lookSquare()),
		hidden: once(() => session.hide(!getState().hidden)),
		look: once(() => session.look(!getState().looking)),
		colour: once(() => session.setOpen(getState().open === "colour" ? null : "colour")),
		ring: once(() => askHand({ what: "ring" })),
		// With something picked it goes to that, as in Build and in Sculpt: the view's own.
		size: (again) =>
			getState().tool === "edit" || picked() ? "on" : !again && askHand({ what: "size" }),
		strength: once(() => askHand({ what: "second" })),
		bare: once(() => session.setBare(!getState().bare)),
		smaller: () => session.wider(1 / LARGER),
		larger: () => session.wider(LARGER),
		lighter: () => session.wider(1, 1 / LARGER),
		stronger: () => session.wider(1, LARGER),
		undo: () => session.step("undo"),
		redo: () => session.step("redo"),
		done: once(() => session.close()),
		back: (again) => !again && (session.letGo() || session.close()),
	});
}
