/** The tools that Sculpt and Sketch have alike. */

import { keyFor } from "../../../../app/actions/keys.js";
import { APP, PLACE_MORE } from "../../../../app/actions/more.js";
import { setFinding } from "../../../../app/actions/open.js";
import { SCULPT } from "../../../../app/actions/sculpt.js";
import { askHand, viewMiddle } from "../shapes/handAsks.js";
import type { ViewportController } from "../viewport/controller.js";
import type { Tool } from "./Tool.jsx";

/** Opens the ring for a hand with no key and no pen's button to do it by, and says that there is one. */
export const RING: Tool = {
	id: "ring",
	icon: "tileRing",
	label: "Tool Ring",
	title: "Every tool, at the hand. A tap of the pen's button opens it there",
	keys: keyFor(SCULPT.ring),
	run: () => askHand({ what: "ring", at: viewMiddle() }),
};

/** The menu that Space opens round the pointer, for whoever has not met it there. */
export const HAND_MENU: Tool = {
	id: "handMenu",
	icon: PLACE_MORE.hand.icon,
	label: PLACE_MORE.hand.name,
	short: "Menu",
	title: "Everything here in one menu, each with a letter. A tap of its key opens it at the hand",
	keys: keyFor(PLACE_MORE.hand),
	run: () => askHand({ what: "menu", at: viewMiddle() }),
};

/** The same on a touch screen, by its own name: it has no key there, and this is the way to it. */
export const PLAZA: Tool = {
	...HAND_MENU,
	icon: "plaza",
	short: undefined,
	title: "Every menu there is, in rows",
};

/** The search for anything that can be done. */
export const SEARCH: Tool = {
	id: "find",
	icon: APP.find.icon,
	label: APP.find.name,
	short: "Search",
	title: "Type what you want to do",
	keys: keyFor(APP.find),
	run: () => setFinding(true),
};

/** Undo and Redo, of all that was done in the place. */
export const modeSteps = ({
	canUndo,
	canRedo,
	step,
}: {
	canUndo: boolean;
	canRedo: boolean;
	step: (which: "undo" | "redo") => void;
}): Tool[] => [
	{
		id: "undo",
		icon: "undo",
		label: "Undo",
		title: "Take back what was done last",
		keys: keyFor(SCULPT.undo),
		disabled: !canUndo,
		run: () => step("undo"),
	},
	{
		id: "redo",
		icon: "redo",
		label: "Redo",
		title: "Do it again",
		keys: keyFor(SCULPT.redo),
		disabled: !canRedo,
		run: () => step("redo"),
	},
];

export const lookTool = (
	session: { look: (on: boolean) => void },
	on: boolean,
	keys: string,
): Tool => ({
	id: "look",
	icon: "panToolAlt",
	label: "Any drag turns the view",
	short: "Turn view",
	title: "For a hand with no key to hold",
	keys,
	on,
	run: () => session.look(!on),
});

export const bareTool = (session: { setBare: (on: boolean) => void }, keys: string): Tool => ({
	id: "bare",
	icon: "eyeOff",
	label: "Hide the Tools",
	title: "The scene alone, until they are asked for",
	keys,
	run: () => session.setBare(true),
});

/** What can be done with what is sketched where the ring is opened. */
export const sketchedTools =
	(controller: Pick<ViewportController, "sketchedHere" | "goToSketch">) =>
	(x: number, y: number): Tool[] => {
		const here = controller.sketchedHere(x, y);
		return here
			? [
					{
						id: "there",
						icon: "sketch",
						label: "Go to Sketch View",
						short: "Go to View",
						title: "To where you drew it, to go on with it",
						run: () => controller.goToSketch(here.id),
					},
				]
			: [];
	};
