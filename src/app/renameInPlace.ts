/**
 * The Rename dialog, for a graph or folder whose script is in the project's
 * place: the new name, and whether the place's instance takes it too. Asked
 * each time, so only what is renamed on purpose changes in the place.
 *
 * Apart from the actions so it can be read without drawing it. The renaming
 * is the host's (`POST /entry/rename` with `place`).
 */

import type { DialogRequest, FormAnswers } from "./Dialog.jsx";

/** What `GET /place/rename-target` found: the place file, and the instance it would rename. */
export interface RenameTarget {
	file: string;
	stamp: string;
	index: number;
	path: string[];
}

/** The Rename dialog: a plain prompt, or with the place's instance to rename too where there is one. */
export function renameRequest(current: string, target: RenameTarget | null): DialogRequest {
	if (!target)
		return {
			kind: "prompt",
			title: "Rename",
			label: "New name",
			value: current,
			confirmLabel: "Rename",
		};
	return {
		kind: "form",
		title: "Rename",
		subtitle: target.path.join("."),
		message: "",
		fields: [
			{ id: "name", kind: "text", label: "New name", value: current },
			{
				id: "place",
				kind: "check",
				label: `In ${target.file}`,
				value: true,
				states: { on: "Rename it too", off: "Keep its name" },
				help: "Its script in the place takes the new name. Switched off, the place keeps the old one and an export adds the renamed one beside it.",
			},
		],
		confirmLabel: "Rename",
	};
}

/** The dialog's answer: the name, and whether the place's instance is renamed. Null when dismissed. */
export function renameAnswer(
	answer: string | boolean | null | undefined,
	target: RenameTarget | null,
): { name: string; place: boolean } | null {
	if (typeof answer !== "string") return null;
	if (!target) return { name: answer, place: false };
	const form = JSON.parse(answer) as FormAnswers;
	return { name: String(form.name ?? ""), place: form.place === true };
}
