/**
 * Turning the editor's HTTP calls into messages to the worker.
 *
 * The editor builds URLs and reads a status and a payload, and it goes on
 * doing exactly that here — this hands it the worker's reply as `api.ts` reads
 * a daemon's, so `ok`, the payload and the project-changed guard are the same
 * code on the web as on a developer's machine. The alternative was a second
 * client with its own error handling, which is the kind of duplication that is
 * invisible until the two disagree about what a failure looks like.
 *
 * It was a real `Response` once, built from the reply's JSON text, which the
 * editor then parsed: the reply copied as an object, made text and read back,
 * all on the page. Now the worker sends the text and the page reads it once
 * (`src/core/wire.ts`), and binary in an answer arrives as buffers.
 */

import type { Answered, ApiInit, EventStream, Transport } from "../app/api.js";
import { askToLeave, askToTakeOver, type KeptShelf } from "../app/host.js";
import { versionErrorOf } from "../app/projectVersion.js";
import type { AboutChange } from "../core/projectAbout.js";

import type { Target } from "../core/schema.js";
import { fromMessage, messageOf, WIRE_VERSION, type WireMessage } from "../core/wire.js";
import type { ErrorBody } from "../server/errors.js";

import type {
	ApiRequestMessage,
	FromWorker,
	ImportMessage,
	ImportPlaceMessage,
	KeptMessage,
	MountMessage,
	NewProjectMessage,
	ToWorker,
} from "./protocol.js";

export interface WorkerTransport {
	request: Transport;
	events: () => EventStream;
	/**
	 * Hands a folder the developer picked to the worker.
	 *
	 * Resolves with `notAProject` rather than rejecting when the folder has no
	 * `roswaal.json`: that is an answer the caller acts on by asking, not a
	 * failure. Calling again with `initialise` is what the yes turns into.
	 */
	mount: (
		handle: FileSystemDirectoryHandle,
		initialise?: boolean,
		create?: { target: Target; place: boolean },
		acceptVersion?: boolean,
	) => Promise<{ root: string } | { notAProject: string }>;
	/** The projects this browser keeps. */
	kept: {
		list: () => Promise<KeptShelf>;
		remove: (project: string) => Promise<KeptShelf>;
		about: (project: string, change: AboutChange) => Promise<KeptShelf>;
		open: (project: string) => Promise<{ root: string }>;
	};
	/** A project from nothing, beside those the browser keeps. */
	newProject: (name: string, target: Target, place: boolean) => Promise<{ root: string }>;
	/** A project out of a zip, beside those the browser keeps. Answers as `mount` does. */
	importProject: (
		name: string,
		files: Record<string, string>,
		dirs: string[],
		initialise?: boolean,
		binaries?: Record<string, Uint8Array>,
		acceptVersion?: boolean,
	) => Promise<{ root: string } | { notAProject: string }>;
	/** A project made from a place, beside those the browser keeps. */
	importPlace: (
		name: string,
		files: Record<string, string>,
		placeFile: string,
		place: Uint8Array,
	) => Promise<{ root: string }>;
	/** The worker answers the readings of this window's second views: see `looked.ts`. */
	lookedAt: (editor: string) => Promise<void>;
}

export function workerTransport(worker: Worker): WorkerTransport {
	let nextId = 1;
	const pending = new Map<number, (message: Extract<FromWorker, { kind: "response" }>) => void>();
	// Live listeners by event name, across every stream the editor has opened.
	const listeners = new Map<string, Set<(event: MessageEvent) => void>>();

	worker.addEventListener("message", (event: MessageEvent<FromWorker>) => {
		const message = event.data;

		if (message.kind === "response") {
			pending.get(message.id)?.(message);
			pending.delete(message.id);
			return;
		}

		// Delivered as a `MessageEvent` carrying JSON text, because that is what
		// `EventSource` delivers and what the editor's handlers already parse.
		for (const handler of listeners.get(message.event) ?? []) {
			handler(new MessageEvent(message.event, { data: JSON.stringify(message.data) }));
		}
	});

	const request: Transport = (url, init) => {
		const { message, transfer } = requestOf(nextId++, url, init);
		return new Promise<Answered>((resolve) => {
			pending.set(message.id, (reply) => resolve(answered(reply)));
			worker.postMessage(message, transfer);
		});
	};

	const events = (): EventStream => {
		// This stream's own handlers, so closing it takes out only its own.
		const mine: [string, (event: MessageEvent) => void][] = [];

		return {
			addEventListener(type, handler) {
				let set = listeners.get(type);
				if (!set) {
					set = new Set();
					listeners.set(type, set);
				}
				set.add(handler);
				mine.push([type, handler]);
				// What the daemon's stream says first. It tells the editor the
				// host compiles each graph it saves in Dynamic mode, which the
				// worker does too (`dynamicCompile`). Without it the editor
				// compiled every save a second time, toast and all.
				if (type === "ready") {
					queueMicrotask(() => handler(new MessageEvent("ready", { data: "{}" })));
				}
			},
			close() {
				for (const [type, handler] of mine) listeners.get(type)?.delete(handler);
				mine.length = 0;
			},
		};
	};

	// Hands the worker a project to take, and reads its answer: the root it
	// opened, or the name of a folder or archive that is not a project yet.
	const call = (message: WithoutId<ProjectMessage>) =>
		new Promise<{ root: string } | { notAProject: string }>((resolve, reject) => {
			const id = nextId++;
			pending.set(id, (reply) => {
				const payload = (reply.payload ?? {}) as Partial<ErrorBody> & { root?: string };
				const version = versionErrorOf(payload);
				if (reply.status === 200 && typeof payload.root === "string")
					resolve({ root: payload.root });
				else if (version) reject(version);
				else if (payload.code === "not-a-project") resolve({ notAProject: payload.name ?? "" });
				else if (payload.code === "not-kept" && !("leave" in message && message.leave)) {
					// What is open would be lost with it: said, and asked.
					void askToLeave(payload.name ?? "", payload.error ?? "").then(
						(yes) =>
							yes
								? call({ ...message, leave: true } as WithoutId<ProjectMessage>).then(
										resolve,
										reject,
									)
								: reject(new Error("Nothing was opened.")),
						reject,
					);
				} else if (payload.code === "open-elsewhere" && message.kind === "kept" && !message.here) {
					void askToTakeOver(payload.root).then(
						(yes) =>
							yes
								? call({ ...message, here: true }).then(resolve, reject)
								: reject(new Error("It is still open in the other tab.")),
						reject,
					);
				} else reject(new Error(payload.error ?? "It would not open."));
			});
			worker.postMessage({ ...message, id } as ToWorker);
		});

	// The folder itself, not its contents.
	//
	// A directory handle is structured-cloneable and carries its permission with
	// it, so the worker gets the real thing rather than a copy of the files. The
	// picker cannot be called from a worker — it needs a window and a gesture —
	// which is the whole reason this crosses the boundary in this direction.
	const mount = (
		handle: FileSystemDirectoryHandle,
		initialise?: boolean,
		create?: { target: Target; place: boolean },
		acceptVersion?: boolean,
	) => call({ kind: "mount", handle, initialise, acceptVersion, ...(create ? { create } : {}) });

	// A question about the projects kept, answered with the list as it then is.
	const shelf = (message: WithoutId<KeptMessage>) =>
		new Promise<KeptShelf>((resolve, reject) => {
			const id = nextId++;
			pending.set(id, ({ status, payload }) =>
				status === 200
					? resolve(payload as KeptShelf)
					: reject(new Error((payload as Partial<ErrorBody>)?.error ?? "It could not be read.")),
			);
			worker.postMessage({ ...message, id } as ToWorker);
		});
	const kept: WorkerTransport["kept"] = {
		list: () => shelf({ kind: "kept", do: "list" }),
		remove: (project) => shelf({ kind: "kept", do: "delete", project }),
		about: (project, change) => shelf({ kind: "kept", do: "about", project, change }),
		open: async (project) => {
			const found = await call({ kind: "kept", do: "open", project });
			if (!("root" in found)) throw new Error("It could not be opened.");
			return found;
		},
	};

	// A project from nothing. Always one: it has a config.
	const newProject = async (name: string, target: Target, place: boolean) => {
		const made = await call({ kind: "newProject", name, target, place });
		if (!("root" in made)) throw new Error("It could not be made.");
		return made;
	};

	// A project out of a zip. See `importZip.ts`.
	const importProject = (
		name: string,
		files: Record<string, string>,
		dirs: string[],
		initialise?: boolean,
		binaries?: Record<string, Uint8Array>,
		acceptVersion?: boolean,
	) => call({ kind: "import", name, files, binaries, dirs, initialise, acceptVersion });

	// A project made from a place. Always one: it has a config.
	const importPlace = async (
		name: string,
		files: Record<string, string>,
		placeFile: string,
		place: Uint8Array,
	) => {
		const made = await call({ kind: "importPlace", name, files, placeFile, place });
		if (!("root" in made)) throw new Error("It could not be set up.");
		return made;
	};

	// Tell the worker to finish writing while there is still time.
	//
	// `visibilitychange` rather than `beforeunload`: a hidden tab may be
	// discarded without any further warning, and every close is preceded by a
	// hide. `pagehide` as well, for a navigation that never hides first.
	const flush = () => worker.postMessage({ kind: "flush" } satisfies ToWorker);
	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState === "hidden") flush();
	});
	window.addEventListener("pagehide", flush);

	const lookedAt = (editor: string) =>
		new Promise<void>((resolve, reject) => {
			const id = nextId++;
			pending.set(id, ({ status }) =>
				status === 200 ? resolve() : reject(new Error("It is open in another tab now.")),
			);
			worker.postMessage({ kind: "lookedAt", id, editor } satisfies ToWorker);
		});

	return { request, events, mount, importProject, importPlace, newProject, kept, lookedAt };
}

/** A request as a worker takes it, and the buffers to move with it. */
export function requestOf(
	id: number,
	url: string,
	init: ApiInit,
): { message: ApiRequestMessage; transfer: ArrayBuffer[] } {
	const parsed = new URL(url, self.location.origin);
	const query: Record<string, string> = {};
	parsed.searchParams.forEach((value, key) => {
		query[key] = value;
	});

	// The body as text is read by the worker; one with binary has its
	// buffers moved there with the message.
	let body: WireMessage | undefined;
	let transfer: ArrayBuffer[] = [];
	if (typeof init.body === "string") body = { wire: WIRE_VERSION, json: init.body };
	else if (init.body) ({ message: body, transfer } = messageOf(init.body));

	const project = new Headers(init.headers).get("X-Roswaal-Project");
	const message: ApiRequestMessage = {
		kind: "request",
		id,
		method: init.method ?? "GET",
		// The route table is keyed on the path below `/api`, which is what the
		// daemon's own guard reads too.
		path: parsed.pathname.replace(/^\/api/, ""),
		query,
		...(body ? { body } : {}),
		...(project ? { project } : {}),
	};
	return { message, transfer };
}

/**
 * A worker's reply as `api.ts` reads an answer: its status, and its payload
 * read from the message when asked for. An answer with nothing in it has no
 * payload to read, as a `Response` with no body has no JSON.
 */
export function answered(reply: { status: number; packed?: WireMessage }): Answered {
	return {
		ok: reply.status >= 200 && reply.status < 300,
		status: reply.status,
		statusText: "",
		payload: async () => {
			const payload = fromMessage(reply.packed as WireMessage);
			if (payload === undefined) throw new Error("The answer is empty.");
			return payload;
		},
	};
}

/** The messages that hand the worker a project, answered like a request. */
type ProjectMessage =
	| MountMessage
	| ImportMessage
	| ImportPlaceMessage
	| NewProjectMessage
	| (KeptMessage & { do: "open" });

/** A message before `call` gives it an id; distributed, so each kind keeps its own fields. */
type WithoutId<T> = T extends unknown ? Omit<T, "id"> : never;
