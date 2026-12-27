/**
 * "With its notes": what Save as RBXM asks where something is sketched on what
 * is saved, or by it (`core/sketches/near.ts`). Where nothing is there is no
 * question, and off, as it is each time, the file is the one it always was.
 */

import type { NearCount } from "../core/sketches/near.js";
import type { DialogRequest, DialogResult, FormAnswers } from "./Dialog.jsx";

const many = (n: number, one: string): string[] =>
	n > 0 ? [`${n.toLocaleString("en-GB")} ${one}${n === 1 ? "" : "s"}`] : [];

/** What that is, in words: a dot is said for what it is, as it is no note to look for. */
export function notesInWords({ notes, drawings, dots }: NearCount): string {
	const all = [...many(notes, "note"), ...many(drawings, "drawing"), ...many(dots, "dot")];
	const last = all.pop() ?? "";
	return all.length > 0 ? `${all.join(", ")} and ${last}` : last;
}

/** Whether there is anything to ask about. A dot alone, mostly a press by accident, is not. */
export const hasNotes = ({ notes, drawings }: NearCount): boolean => notes + drawings > 0;

const WITH = "notes";
export const notesRequest = (count: NearCount): DialogRequest => ({
	kind: "form",
	icon: "save",
	title: "Save as RBXM",
	message: `Sketched here: ${notesInWords(count)}.`,
	fields: [
		{
			id: WITH,
			kind: "check",
			label: "With its notes",
			value: false,
			help: "Roblox Studio shows them too.",
		},
	],
	confirmLabel: "Save",
});

/** Whether they go too; null where nothing is to be saved after all. */
export const notesAnswer = (answer: DialogResult): boolean | null =>
	typeof answer === "string" ? (JSON.parse(answer) as FormAnswers)[WITH] === true : null;
