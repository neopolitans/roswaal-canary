/** A copy to publish opened to be worked in (`core/rbx/publishCopy.ts`): said once for each, kindly. */

import { isPublishCopy } from "../core/rbx/publishCopy.js";
import { api } from "./api.js";
import { showToast } from "./Toast.jsx";

const TOLD = "roswaal.publishCopies.told";
/** The most remembered. */
const MOST = 50;

export function tellPublishCopy(file: string): void {
	if (!isPublishCopy(file)) return;
	const own = `${api.projectRoot() ?? ""}|${file}`;
	try {
		const kept = JSON.parse(localStorage.getItem(TOLD) ?? "[]");
		const told: unknown[] = Array.isArray(kept) ? kept : [];
		if (told.includes(own)) return;
		localStorage.setItem(TOLD, JSON.stringify([...told, own].slice(-MOST)));
	} catch {
		// Storage that refuses: it is said again the next time.
	}
	showToast({
		title: "This is the copy to publish",
		detail:
			"Its shapes are plain parts. Make your changes in your own place, and save a new copy from there.",
	});
}
