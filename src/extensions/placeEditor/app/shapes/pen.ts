/** What of the pen is used, kept in this browser: one choice for Shapes and Sketches. */

import { restTime } from "../../../../core/flow/tidy/rest.js";
import { BEFORE, between, PEN, type PenChoice } from "./strokes.js";

export interface PenKept {
	pen: PenChoice;
	/** Fingers draw beside it. */
	fingers: boolean;
	/** A line has been kept still and made clean: how is not said any more. */
	held: boolean;
}

const KEY = "roswaal.shapes.pen";
export function keptPen(): PenKept {
	try {
		const from = JSON.parse(localStorage.getItem(KEY) ?? "null");
		if (from)
			return {
				pen: {
					press: from.press !== false,
					tilt: from.tilt !== false,
					soft: between(Number(from.soft) || 0, -1, 1),
					hold: from.hold !== false,
					wait: restTime(Number(from.wait) || PEN.wait),
					before: BEFORE.find((one) => one === from.before) ?? PEN.before,
				},
				fingers: from.fingers === true,
				held: from.held === true,
			};
	} catch {
		// Storage that refuses, or something else's: as a pen starts.
	}
	return { pen: PEN, fingers: false, held: false };
}
export function keepPen({ pen, fingers, held }: PenKept): void {
	try {
		localStorage.setItem(KEY, JSON.stringify({ ...pen, fingers, held }));
	} catch {
		// Storage that refuses: it lasts as long as the page.
	}
}

/** Whether a pen has been seen since the page was opened: a session begun after it knows. */
export const penSeen = { yes: false };

/** Kept once it has been said: it is not said again in this browser, and the Pen page has it. */
const DEAF = "roswaal.shapes.pen.deaf";
/** Whether the last pen's pressure did not arrive, since the page was opened. */
export const penDeaf = { yes: false };

export const deafNote = (): string => {
	const windows = typeof navigator !== "undefined" && /Windows/.test(navigator.userAgent);
	return `This pen's pressure is not reaching the browser.${windows ? " Turn on Windows Ink in the pen's own software." : ""}`;
};
/** What is said of a pen whose pressure does not arrive, once; null where it has been said. */
export function deafWords(): string | null {
	const said = penDeaf.yes;
	penDeaf.yes = true;
	if (said) return null;
	try {
		if (localStorage.getItem(DEAF)) return null;
		localStorage.setItem(DEAF, "said");
	} catch {
		// Storage that refuses: once a page.
	}
	return deafNote();
}
