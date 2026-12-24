/**
 * How long each change to the place took, as the page waited for it: the
 * change itself, and the 3D view's scene after it. Said to whoever listens --
 * the Stats recording, whose events column carries them -- so an edit's speed
 * can be measured on a device with nothing but a recording.
 */

type Listener = (event: string) => void;

const listeners = new Set<Listener>();

/** Hears each place change's timing; returns the way to stop. */
export function onPlaceRequest(listener: Listener): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

/** Whether anyone is listening: the request is timed only then. */
export function placeRequestsHeard(): boolean {
	return listeners.size > 0;
}

/**
 * What a request to the place was, in words, or null for one not timed. A
 * change whose answer carried the 3D view's scene (`sceneCarry.ts`) says so:
 * its time is the change's and the scene's, and no "3D update" follows it.
 */
export function placeRequestLabel(
	method: string,
	url: string,
	body: unknown,
	answer: unknown,
): string | null {
	const label = requestLabel(method, url, body, answer);
	const scene = (answer as { carried?: { scene?: { patch?: boolean } } } | null)?.carried?.scene;
	if (!label || !scene) return label;
	return `${label} with 3D update (${scene.patch ? "changed" : "whole"})`;
}

function requestLabel(method: string, url: string, body: unknown, answer: unknown): string | null {
	const route = url.split("?")[0];
	// Reads are not changes: Properties asks for an instance as a GET.
	if (route !== "/api/place/scene" && method !== "POST") return null;
	const b = (body ?? {}) as {
		kind?: string;
		property?: string;
		items?: unknown[];
		sets?: unknown[];
	};
	switch (route) {
		case "/api/place/steps":
			return `${(b as { steps?: unknown[] }).steps?.length ?? 0} steps together`;
		case "/api/place/property":
			return `edit ${b.property ?? "property"}`;
		case "/api/place/instance": {
			const kind = b.kind ?? "change";
			if (kind === "transform") return `drag ${b.items?.length ?? 0} item(s)`;
			if (kind === "frames") return `drag put back (${b.sets?.length ?? 0} frames)`;
			return kind;
		}
		case "/api/place/save":
			return "save";
		case "/api/place/scene":
			return (answer as { patch?: boolean } | null)?.patch
				? "3D update (changed)"
				: "3D update (whole)";
		default:
			return null;
	}
}

/** One request done: said to every listener, with its time. */
export function notePlaceRequest(label: string, ms: number, failed: boolean): void {
	const event = `${label} ${Math.round(ms)} ms${failed ? " (refused)" : ""}`;
	for (const listener of listeners) listener(event);
}

/**
 * An undo or redo shown in the 3D view before its request was answered
 * (placeQueue.ts): said with how long the showing took, so a recording tells
 * a step that moved at once from one that waited for the two after it.
 */
export function notePlaceShown(which: string, ms: number): void {
	if (listeners.size === 0) return;
	const event = `${which} shown at once ${ms < 10 ? ms.toFixed(1) : Math.round(ms)} ms`;
	for (const listener of listeners) listener(event);
}
