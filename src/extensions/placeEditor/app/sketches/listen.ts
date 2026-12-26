/** The keys while a place is sketched in, by `gestures.ts`. */

import { listenKeys } from "../shapes/listen.js";
import { sketchKey } from "./gestures.js";
import { DRAWN_ON, type SketchSession } from "./session.js";

/** A key's share of a size each time it is heard. */
const LARGER = 1.12;

/** Until the returned function. */
export function listenSketchKeys(session: SketchSession): () => void {
	const { getState } = session;
	const once = (run: () => void) => (again: boolean) => {
		if (!again) run();
	};
	return listenKeys(session, sketchKey, {
		pencil: once(() => session.take("pencil")),
		ink: once(() => session.take("ink")),
		highlight: once(() => session.take("highlight")),
		wash: once(() => session.take("wash")),
		rub: once(() => session.take("rub")),
		on: once(() =>
			session.drawOn(DRAWN_ON[(DRAWN_ON.indexOf(getState().on) + 1) % DRAWN_ON.length]),
		),
		flat: once(() => session.turnFlat()),
		square: once(() => session.lookSquare()),
		hidden: once(() => session.hide(!getState().hidden)),
		look: once(() => session.look(!getState().looking)),
		colour: once(() => session.setOpen(getState().open === "colour" ? null : "colour")),
		bare: once(() => session.setBare(!getState().bare)),
		smaller: () => session.wider(1 / LARGER),
		larger: () => session.wider(LARGER),
		lighter: () => session.wider(1, 1 / LARGER),
		stronger: () => session.wider(1, LARGER),
		undo: () => session.step("undo"),
		redo: () => session.step("redo"),
		done: once(() => session.close()),
		back: (again) => !again && (session.letGo() || session.close()),
		hold: () => session.hands.holdSpace(true),
	});
}
