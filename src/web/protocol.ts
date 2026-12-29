/**
 * What the editor and its worker say to each other.
 *
 * Deliberately shaped like HTTP, because on a developer's machine it *is* HTTP
 * and the editor above this line cannot tell which it got. A request carries a
 * method, a path and a query; a reply carries a status and a payload. The
 * translation lives in `transport.ts` and is about fifteen lines, which is the
 * whole cost of the hosted editor speaking to a worker instead of a daemon.
 *
 * A request's body and a route's answer cross as `src/core/wire.ts` packs
 * them: the JSON as text, read once where it arrives, and any binary in it as
 * buffers moved with the message, never made text.
 */

import type { AboutChange } from "../core/projectAbout.js";
import type { Target } from "../core/schema.js";
import type { WireMessage } from "../core/wire.js";

export interface ApiRequestMessage {
	kind: "request";
	/** Matches a reply to its caller; the worker answers out of order freely. */
	id: number;
	method: string;
	/** Relative to `/api`, matching the keys of the route table. */
	path: string;
	query: Record<string, string>;
	/** The body, packed; absent for a request with none. */
	body?: WireMessage;
	/** The project it is of, by its root, as the daemon is told in a header. */
	project?: string;
}

export interface ApiResponseMessage {
	kind: "response";
	id: number;
	status: number;
	/** A route's answer, packed: what a request is answered with. */
	packed?: WireMessage;
	/** What a project handed over is answered with (a mount, an import): small, and copied as it is. */
	payload?: unknown;
}

/**
 * Something the worker says without being asked.
 *
 * The daemon's server-sent events, by another road. Only `compile` ever arrives
 * in the playground — there is no file watcher, because there are no files for
 * anything but this tab to change — but the editor listens for the others
 * anyway, and hearing nothing is the correct answer rather than a gap.
 */
export interface ApiEventMessage {
	kind: "event";
	event: string;
	data: unknown;
}

/**
 * Finish anything still settling, because the tab may be about to go.
 *
 * Sent by the main thread, which is the only side that can see it coming: a
 * dedicated worker gets no `beforeunload` — that is a window event — and is
 * simply terminated when the page goes. `visibilitychange` is the signal that
 * actually arrives in time.
 */
export interface FlushMessage {
	kind: "flush";
}

/**
 * A folder on the developer's own disk, handed over.
 *
 * The picker is a window API and cannot be called from a worker, so the main
 * thread opens it and sends the handle here. Handles are structured-cloneable,
 * which is what makes this possible at all — permission travels with it, and
 * the worker can read and write through it directly.
 *
 * Answered like a request, because the editor has to know whether the folder
 * turned out to be a project before it shows one.
 */
export interface MountMessage {
	kind: "mount";
	id: number;
	handle: FileSystemDirectoryHandle;
	/**
	 * Make it a Roswaal project on the way in.
	 *
	 * Absent on the first attempt, which is how a folder that is not one gets
	 * reported rather than adopted. The editor asks, and asks again with this
	 * set — so writing into a folder somebody picked for another reason is
	 * always something they said yes to, never something that happened.
	 */
	initialise?: boolean;
	/**
	 * Make a new project in it, named after the folder. Refused unless the
	 * folder is empty: `createProject` writes nothing over somebody's files.
	 */
	create?: { target: Target; place: boolean };
	/** Open it whichever Roswaal saved it: asked, and said yes to. */
	acceptVersion?: boolean;
}

/** A project from nothing, beside those the browser keeps. */
export interface NewProjectMessage {
	kind: "newProject";
	id: number;
	name: string;
	target: Target;
	place: boolean;
	/** Lose what is open where the browser will not keep it: said yes to. */
	leave?: boolean;
}

/**
 * A project out of a zip, beside those the browser keeps.
 *
 * The files and not the archive: unpacking needs nothing a worker lacks, but
 * deciding what counts as the project is easier to test on the main thread's
 * side of the line, and it is a few hundred kilobytes of text either way.
 */
export interface ImportMessage {
	kind: "import";
	id: number;
	name: string;
	/** Path below the project root, to contents. */
	files: Record<string, string>;
	/** Places and models, path below the root to bytes. */
	binaries?: Record<string, Uint8Array>;
	dirs: string[];
	/** Set it up as a Roswaal project when it has no `roswaal.json`. */
	initialise?: boolean;
	/** Open it whichever Roswaal saved it: asked, and said yes to. */
	acceptVersion?: boolean;
	/** Lose what is open where the browser will not keep it: said yes to. */
	leave?: boolean;
}

/**
 * A project made from a place, beside those the browser keeps.
 *
 * The plan is made on the main thread, where the place was read and the
 * choices were asked; the worker writes it through the same
 * `writePlaceImport` the CLI uses, so both hosts make the same project.
 */
export interface ImportPlaceMessage {
	kind: "importPlace";
	id: number;
	name: string;
	/** The files the import planned, path below the project root to text. */
	files: Record<string, string>;
	/** Where the place goes, below the root. */
	placeFile: string;
	place: Uint8Array;
	/** Lose what is open where the browser will not keep it: said yes to. */
	leave?: boolean;
}

/** The projects this browser keeps: listed, one opened, one deleted, or one that is not open given its tags or its note. */
export type KeptMessage = { kind: "kept"; id: number } & (
	| { do: "list" }
	/** `here`: open in another tab, and wanted in this one: asked, and said yes to. */
	| { do: "open"; project: string; leave?: boolean; here?: boolean }
	| { do: "delete"; project: string }
	| { do: "about"; project: string; change: AboutChange }
);

/** A second view looks at this window, `editor`: its readings are answered from here on (`looked.ts`). */
export interface LookedAtMessage {
	kind: "lookedAt";
	id: number;
	editor: string;
}

export type ToWorker =
	| ApiRequestMessage
	| LookedAtMessage
	| FlushMessage
	| MountMessage
	| ImportMessage
	| ImportPlaceMessage
	| NewProjectMessage
	| KeptMessage;
export type FromWorker = ApiResponseMessage | ApiEventMessage;
