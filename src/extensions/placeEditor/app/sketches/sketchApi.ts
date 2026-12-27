/** A place's sketches, by the host's `GET` and `PUT /place/sketches`. */

import { apiRequest } from "../../../../app/api.js";
import type { BookKeeping } from "./book.js";

/** Of the project `root`, whichever is open by the time it is written. */
export const keptByHost = (root: string, file: string): BookKeeping => {
	const headers: Record<string, string> = root ? { "X-Roswaal-Project": root } : {};
	return {
		read: async () => {
			const url = `/api/place/sketches?file=${encodeURIComponent(file)}`;
			return (await apiRequest<{ text: string | null }>(url, { headers })).text;
		},
		write: async (text, was) => {
			const body = JSON.stringify({ file, text, was });
			const init = { method: "PUT", body, headers };
			return (await apiRequest<{ mark: string }>("/api/place/sketches", init)).mark;
		},
	};
};

interface InPlace {
	found: { text: string; lost: number } | null;
	within: string | null;
}
/** The sketch the place itself has, from an export of it (`core/sketches/fromStudio.ts`), and what is `within` Models of it; null for none. */
export const sketchInPlace = (stamp: string): Promise<InPlace> =>
	apiRequest<InPlace>(`/api/place/sketches/found?stamp=${encodeURIComponent(stamp)}`);
