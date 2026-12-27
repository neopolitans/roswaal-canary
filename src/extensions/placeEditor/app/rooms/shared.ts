/** The tools that Sculpt and Sketch have alike. */

import { keyFor } from "../../../../app/actions/keys.js";
import { SCULPT } from "../../../../app/actions/sculpt.js";
import type { Tool } from "./Tool.jsx";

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
