/** Thin wrapper over the daemon's HTTP API. */

import type { FlowShape } from "../core/flow/recipe.js";
import type { HeldMemory } from "../core/heldMemory.js";
import type { DocComment } from "../core/luau/docComment.js";
import type { TableMember } from "../core/luau/infer.js";
import type { InstanceOutline } from "../core/luau/instances.js";
import type { AboutChange, ProjectAbout } from "../core/projectAbout.js";
import type { VersionQuestion } from "../core/projectVersion.js";
import type { PlaceInstanceInfo, PlaceOutline } from "../core/rbx/browse.js";
import type { LeftRow, PlaceReport } from "../core/rbx/placeExport.js";
import type { Trimmed } from "../core/rbx/publishCopy.js";
import type { RawItem, RawPacked, RawProp } from "../core/rbx/rawValue.js";
import type { NearCount } from "../core/sketches/near.js";
import type { StudioCounts } from "../core/sketches/toStudio.js";
import { frame, handOver, type Packed, pack, unframe, WIRE_TYPE, WireError } from "../core/wire.js";
import { notePlaceRequest, placeRequestLabel, placeRequestsHeard } from "./editTimings.js";
import { readPreferences } from "./preferences.js";
import { noteRefusedProject, ProjectVersionError, versionErrorOf } from "./projectVersion.js";

/** What adding a package did. See `src/server/wally.ts`. */
export interface WallyOutcome {
	line?: { realm: string; alias: string; spec: string };
	installed: string[];
	problem?: string;
	requests: number;
	/** The versions to choose between, newest first, when nothing was installed for want of one. */
	choose?: string[];
}

/** A module a local in a Luau file holds, as the host followed it. */
export interface RequiredModule {
	name: string;
	file: string;
	path?: string[];
	kind: "table" | "function" | "value" | "module";
	members: TableMember[];
	detail?: string;
	doc?: DocComment;
}

import type { Diagnostic } from "../core/compiler/index.js";
import type { FunctionInfo } from "../core/functionGraph.js";
import type { ImportReport } from "../core/import/fromLuau.js";
import type { ImportMode, Rewrites, TopLevelLocals } from "../core/import/modes.js";
import type { LuaurcSource } from "../core/luaurc.js";
import type { InstanceLocation, MapDiagnostic, NodeMap } from "../core/nodemap.js";
import { isModelFile, stampFile } from "../core/rbx/modelName.js";
import type { NodeDef, NodeScript, RoswaalConfig, ScriptClass, Target } from "../core/schema.js";
import type { ExportedFunction } from "../core/scriptCalls.js";
import type { SyncbackPreview } from "../core/syncback.js";
import type { TypeField } from "../core/typeFields.js";
import { keyedEventStream } from "./keyedEvents.js";
import { forgetPlaceSaves, type ModelFacts, notePlaceSave, notePlaceWritten } from "./placeSave.js";
import type { RenameTarget } from "./renameInPlace.js";
import { askingForScene, sceneTaken } from "./sceneCarry.js";

/**
 * A script with children that became a plain graph again when its last child
 * went: where its graph was and is. See `flattenEmptyScripts`.
 */
export interface Flattened {
	from: string;
	to: string;
}

/** The kind of system the page is on, and a computer's memory in bytes: see the daemon's copy in `src/server/routes.ts`. */
export type PageSystem = "win32" | "darwin" | "linux";
export interface SystemMemory {
	total: number;
	/** Null where the system does not say. */
	used: number | null;
}

/** What a node map's row says: see the daemon's copy in `src/server/tree.ts`. */
export interface MapFacts {
	output?: string;
	state?: "same" | "differs" | "missing";
	serves?: boolean;
	clash?: string;
	syncs: { id: string; trail: string; className?: string; service: boolean; path: string }[];
}

export interface TreeEntry {
	/** On a node map: the project file it writes, what it syncs, and clashes. */
	mapFacts?: MapFacts;
	/** On a place: the one in use. Others wait in .roswaal/places. */
	inUse?: boolean;
	/** A folder a node map gives a path to: the map's path. */
	syncedBy?: string;
	path: string;
	name: string;
	/** `wally` is `wally.toml` and `package` a dependency under it; see the daemon's copy. */
	kind:
		| "directory"
		| "nodescript"
		| "nodemap"
		| "luau"
		| "luaurc"
		| "wally"
		| "package"
		| "place"
		| "model";
	/** On generated Luau: the path of the graph that writes it. */
	generatedFrom?: string;
	/** On generated Luau no graph writes any more. */
	orphaned?: true;
	/** On hand-written Luau already imported: the graph Reimport replaces. */
	graph?: string;
	/** A graph's functions, as the file on disk has them. */
	functions?: FunctionInfo[];
	children?: TreeEntry[];
	/** A folder that is a service or container, a script, place-only, or Wally's. */
	role?: "service" | "synced" | "script" | "place" | "packages";
	/** A graph folder that is a script: its `init.nodescript`, the graph it is. */
	script?: string;
	/** On a graph, or a script folder: the script it compiles to, which the tree colours. */
	realm?: "server" | "client" | "module";
	/** A package's installed version. */
	version?: string;
	/** The file a package opens: its module in `_Index`. */
	target?: string;
	/** A package `wally.toml` lists that is not installed. */
	missing?: boolean;
	/** A package that is code put in Packages/ itself, from a zip or GitHub: no version of its own. */
	vendored?: boolean;
	/** A package's line in `wally.toml`, `scope/name@version`: what Install installs. */
	spec?: string;
	/** Under a package: one Wally installed because the package depends on it. */
	dependency?: boolean;
}

/** A Rojo project file in the project's root. */
export interface RojoProject {
	file: string;
	/** The node map that writes it, if one does. */
	mappedBy: string | null;
	/** The folders it syncs, project-relative. */
	paths: string[];
}

export interface ProjectInfo {
	root: string;
	config: RoswaalConfig;
	packErrors: string[];
	tree: TreeEntry[];
	/** The place file the project reads instances from, or null. */
	place?: string | null;
}

/**
 * The project's place as the DataModel browser reads it. See `core/rbx/browse.ts`.
 * A place that cannot be read is an error answer (422), not one of these.
 */
export type PlaceTree =
	| { file: null }
	| {
			file: string;
			stamp: string;
			outline: PlaceOutline;
			scripts: Record<number, string>;
			/** Studio has the place open: its lock file is beside it. */
			studio?: boolean;
			/** Edits are waiting for a save: see `POST /place/save`. */
			unsaved?: boolean;
			/** The file changed on disk since those edits began. */
			diskChanged?: boolean;
			/** On a model file opened by itself. */
			model?: ModelFacts;
	  };

/**
 * `api.place(known)` where the place is still the version `known` names: all
 * but the outline, which the asker already holds.
 */
export type PlaceSame = Omit<Extract<PlaceTree, { stamp: string }>, "outline"> & {
	unchanged: true;
};

/**
 * `api.placeIfChanged(known, outline)` where the place is another version
 * with the outline `known` had: all but the outline, which the asker holds.
 */
type PlaceSameOutline = Omit<Extract<PlaceTree, { stamp: string }>, "outline"> & {
	sameOutline: true;
};

/** A node pack on disk. The daemon's copy is in `src/server/project.ts`. */
/** What is at a path: whether it is a project, and if so what kind. */
/** What a new project is for, and whether it starts with a place. */
export interface NewProjectChoice {
	target: Target;
	place: boolean;
}

export interface ProjectLook {
	root: string;
	exists: boolean;
	directory: boolean;
	initialised: boolean;
	/** A folder with nothing in it, where a new project can go. */
	empty?: boolean;
	target?: Target;
	graphs?: number;
	/** Whether it has a place file. */
	place?: boolean;
	/** The tags it was given: `projectTags.ts`. */
	tags?: readonly string[];
	/** And its note. */
	note?: string;
}

export interface PackFile {
	path: string;
	name: string;
	format: "json" | "luau";
	nodes: string[];
	errors: string[];
	/** The targets all of its nodes run on, or null when they run on both. */
	targets: Target[] | null;
	requires: string[];
}

/** A type a module graph exports. The daemon's copy is in `src/server/project.ts`. */
export interface ExportedType {
	graph: string;
	name: string;
	location: InstanceLocation | null;
	/** Its fields, when it is a table of fixed ones. What Get Member offers. */
	fields?: TypeField[];
}

/**
 * A function a module graph exports, with the signature a Script Function takes
 * its pins from. The daemon's copy is in `src/server/locate.ts`.
 */
export interface ExportedModuleFunction extends ExportedFunction {
	location: InstanceLocation | null;
}

export interface MapOutcome {
	mapPath: string;
	outputPath: string;
	written: boolean;
	/** It already said what the map says, and was left as it was. */
	unchanged?: boolean;
	skipped?: string;
	diagnostics: MapDiagnostic[];
	json: string;
	/** Folders the map syncs that compiling it made. */
	made?: string[];
	/** Synced folders moved to follow their entry's new path, with any file left behind. */
	moved?: {
		name: string;
		from: string;
		to: string;
		graphsFrom: string;
		graphsTo: string;
		kept: string[];
	}[];
	/** Folders not moved because the new path already holds files. */
	held?: { name: string; from: string; to: string }[];
}

/** Modules that require each other as they load: files in require order, ending where they start. */
export interface RequireCycle {
	files: string[];
	/** The graph each file is compiled from, where one is. */
	graphs: Record<string, string>;
}

export interface CompileOutcome {
	scriptPath: string;
	outputPath: string;
	written: boolean;
	skipped?: string;
	/** Files this graph used to write and no longer does, now deleted. */
	superseded?: string[];
	/** Why StyLua left the file as emitted, when it ran and refused. */
	unformatted?: string;
	/** A Dynamic compile that would have written what is already there, so wrote nothing. */
	unchanged?: true;
	/** A Dynamic compile that waited: the graph's Luau is open as a draft. */
	paused?: true;
	diagnostics: Diagnostic[];
	sourceMap: { line: number; node: string }[];
	code: string;
}

/**
 * One file's turn in a project compile, pushed over the event stream while the
 * compile is still running rather than returned when it finishes.
 *
 * Declared here rather than imported from `src/server`: this file is the whole
 * description of the wire, and the editor bundle does not depend on the daemon's
 * source. The daemon's copy is in `src/server/project.ts`, where the states are
 * documented and decided.
 */
export interface CompileStep {
	index: number;
	total: number;
	scriptPath: string;
	state: "working" | "wrote" | "skipped" | "failed" | "checked";
	note?: string;
}

/**
 * The project this tab believes is open, sent with every request that writes.
 *
 * The daemon serves one project at a time and can be pointed at another one
 * while this tab is still open on the old one. Without this the tab went on
 * autosaving into whatever repository the daemon had moved to, which is how two
 * stray graphs ended up in `examples/demo`. The daemon refuses a mismatch, so
 * the worst case is a save that does not happen and says why.
 */
let projectRoot: string | null = null;

let tab: string | null = null;
/**
 * This tab's name for itself, new each time it loads. It goes with the opening
 * of a project, and comes back in the daemon's news of it to every tab.
 */
export function thisTab(): string {
	tab ??= [...crypto.getRandomValues(new Uint8Array(8))]
		.map((byte) => byte.toString(16).padStart(2, "0"))
		.join("");
	return tab;
}

/** Thrown when the daemon has moved to a different project under this tab. */
export class ProjectChangedError extends Error {
	constructor(
		message: string,
		readonly root: string,
	) {
		super(message);
		this.name = "ProjectChangedError";
	}
}

/**
 * A change to the place's tree: see `POST /place/instance`. A restore puts
 * back what a delete took, as the delete's `undo` gives it. An add or a
 * duplicate that is `numbered` gives what it makes a name no sibling has.
 */
export type PlaceInstanceChange =
	| {
			kind: "add";
			index: number;
			className: string;
			name: string;
			numbered?: boolean;
			/** For a part or a Model: where it goes, its centre or its pivot (Insert Object, insertObject.ts). */
			at?: number[];
	  }
	/** A Roswaal object of the class `roswaal` names, made whole in the instance at `index`. */
	| { kind: "add"; index: number; roswaal: string; numbered?: boolean }
	| { kind: "delete"; index: number; unlink?: boolean }
	| { kind: "move"; index: number; parent: number; before?: number }
	| {
			/**
			 * A copy exactly where the original is; `above` it, in the nearest
			 * clear space over the instances `of`, to a whole `step` (0, none);
			 * or `by` as far as such an answer gave.
			 */
			kind: "duplicate";
			index: number;
			numbered?: boolean;
			above?: { of: number[]; step: number };
			by?: number[];
	  }
	| {
			kind: "restore";
			index: number;
			before?: number;
			tree: (RawItem | RawPacked)[];
			repoint?: { holder: number; prop: string; target: number }[];
			links?: { file: string; instances: { path: string[]; id?: string }[] }[];
	  }
	| {
			/**
			 * `items` into a new Folder `name` where the first is, not moved in the
			 * world, with a copy of them at each of `places`: a move of the world.
			 */
			kind: "tile";
			index: number;
			items: number[];
			name: string;
			places: PlaceFrame[];
	  }
	| {
			/**
			 * Shapes made into Models of parts, where each is in the world: last in
			 * the instance at `index`; in Workspace, in its Folder of them. `counts` is the pieces
			 * shown of each. With `replaces`, each in place of the shape of its number.
			 */
			kind: "shapes";
			index: number;
			shapes: FlowShape[];
			counts: number[];
			/** Left out, they collide. */
			collide?: boolean;
			replaces?: number[];
			/** False: what is on those replaced stays where it is, and does not move with their surface. */
			carry?: boolean;
			/** The parts of brushes that have real ones, as model files in base64, by what recipes call them. */
			real?: Record<string, string>;
	  }
	/** `items` put in one new Model or Folder, last in the nearest instance they are all in. */
	| {
			kind: "group";
			index: number;
			items: number[];
			className: "Model" | "Folder";
			numbered?: boolean;
	  }
	/** Each Model or Folder of `items` taken out, and what was in it put in what it was in. */
	| { kind: "ungroup"; index: number; items: number[] }
	| {
			/**
			 * What undoes either, as the host gave it: trees made, instances taken
			 * out, and where each goes: an item, its parent, and what it goes in
			 * front of; one made as -1 less its place in `makes`, and one inside it
			 * as that and its place in the tree.
			 */
			kind: "arrange";
			index: number;
			makes: (RawItem | RawPacked)[][];
			puts: (number | [number, number])[][];
			removes: number[];
			/** Values put back on those that stay. */
			sets?: { index: number; prop: string; raw: RawProp }[];
			repoint?: { holder: number; prop: string; make: number; target: number }[];
			links?: { file: string; instances: { path: string[]; id?: string }[] }[];
	  }
	/** What a model file holds, put in the instance at `index`. Its bytes are given up as it is sent. */
	/** `notes`: those in it are for the project's sketch, and answered as `sketch`, not put in the place. */
	| {
			kind: "model";
			index: number;
			fileName: string;
			data: Uint8Array;
			at?: number[];
			notes?: true;
	  }
	| {
			/** Parts and Models moved whole by `by`, as the place editor's drag moves them. */
			kind: "transform";
			index: number;
			items: number[];
			by: PlaceFrame;
	  }
	| {
			/** Parts and Models grown by `factor` about the world point `about`, as Studio's Scale does a model. */
			kind: "scale";
			index: number;
			items: number[];
			about: number[];
			factor: number;
	  }
	| {
			/** Models scaled to a Scale of `to`, each about its own pivot, as Studio's Model:ScaleTo does. */
			kind: "scale";
			index: number;
			items: number[];
			to: number;
	  }
	| {
			/** Values put back exactly: what a scale's undo is. Null: one the place did not store. */
			kind: "values";
			index: number;
			sets: {
				index: number;
				property: string;
				value: PlaceFrame | number[] | number | null;
			}[];
	  }
	| {
			/** Frames put back exactly: what a transform's undo is. */
			kind: "frames";
			index: number;
			sets: (PlaceFrame & { index: number; property: "CFrame" | "WorldPivotData" })[];
	  };

/** Where a group, an ungroup or the undo of one put things: `removed` and `from` as numbered before it. */
export interface PlaceArranged {
	made: number[];
	removed: number[];
	moved: { from: number[]; to: number[] };
}

/** What `POST /place/shapes` reads of one Model: null for one that keeps no shape. */
export type ShapeRead =
	| {
			index: number;
			/** Where the Model now is in the world. */
			shape: FlowShape;
			/** Making it again loses nothing done by hand since; else `changes` says what, in words. */
			same: boolean;
			changes: string[];
			collide: boolean;
			/** The real parts its brush lays, as a model file in base64: read out of its copies. */
			real?: string;
			problem?: undefined;
	  }
	/** Its recipe cannot be read, and why. */
	| { index: number; problem: string };

/** A CFrame: a position, and a row-major rotation. */
export interface PlaceFrame {
	position: number[];
	rotation: number[];
}

/** What a property, attribute or tag change answers: the instance now, and what puts it back. */
/** One of several steps sent together: a property put back, or a drag's or a scale's values. */
export type PlaceStepSent =
	| { kind?: undefined; index: number; property: string; raw: RawProp }
	| Extract<PlaceInstanceChange, { kind: "frames" | "values" }>;

export interface PlaceWritten {
	stamp: string;
	instance: PlaceInstanceInfo;
	undo?: { property: string; raw: RawProp };
	/** Edits are waiting for a save. */
	unsaved?: boolean;
	diskChanged?: boolean;
}

const stampsHeard = new Set<(stamp: string) => void>();
/** Hears the version of a place that each answer about one is of, or left: a second view goes by it. */
export function onPlaceStamp(heard: (stamp: string) => void): () => void {
	stampsHeard.add(heard);
	return () => stampsHeard.delete(heard);
}

/** An answer about the place, read for whether the file it is of has edits waiting, and handed on. */
function noted<T extends object>(answer: T): T {
	const { stamp } = answer as { stamp?: unknown };
	const file = typeof stamp === "string" ? stampFile(stamp) : "";
	notePlaceSave(
		answer as { unsaved?: boolean; diskChanged?: boolean },
		isModelFile(file) ? file : null,
	);
	return answer;
}

/** `noted`, of a save, or of its edits let go: said where none are left, as what is kept elsewhere until then may go. */
const filed =
	(saved: boolean) =>
	<T extends { stamp: string; unsaved?: boolean }>(answer: T): T => {
		noted(answer);
		if (!answer.unsaved)
			notePlaceWritten({ root: projectRoot ?? "", file: stampFile(answer.stamp), saved });
		return answer;
	};

/**
 * How a request reaches whatever is serving the API.
 *
 * `fetch` to the daemon on a developer's machine; a message to a worker holding
 * the project in memory on the hosted editor. It answers with a status and a
 * payload either way, which is not a formality — it means everything below
 * this line, the error shape and the project guard included, is the same code
 * in both.
 *
 * The daemon's answer is a `Response`: JSON, or where it carries binary, one
 * framed body (`src/core/wire.ts`). The worker's is its message, the payload
 * read from it with nothing made text and back on the way (`Answered`).
 */
export type Transport = (url: string, init: ApiInit) => Promise<Response | Answered>;

/** A request as a transport is given it: its body JSON text, or a value split for the wire. */
export type ApiInit = Omit<RequestInit, "body"> & { body?: string | Packed };

/** An answer that is not a `Response`: its status, and its payload once read. */
export interface Answered {
	ok: boolean;
	status: number;
	statusText: string;
	/** The payload. Rejects where there is none to read, as `Response.json` does. */
	payload(): Promise<unknown>;
}

/** `init` for `fetch`: a body split for the wire sent as one framed body. */
function fetchInit(init: ApiInit): RequestInit {
	const { body } = init;
	if (body === undefined || typeof body === "string") return init as RequestInit;
	return {
		...init,
		headers: { ...(init.headers as Record<string, string>), "Content-Type": WIRE_TYPE },
		body: new Blob(frame(body) as BlobPart[]),
	};
}

/** What a `Response` holds: a framed body read as it was framed, anything else as JSON. */
async function readResponse(response: Response): Promise<unknown> {
	if (response.headers.get("Content-Type")?.startsWith(WIRE_TYPE))
		return unframe(new Uint8Array(await response.arrayBuffer()));
	return response.json();
}

/** What the editor needs of the daemon's event stream. `EventSource` fits it. */
export interface EventStream {
	addEventListener(type: string, handler: (event: MessageEvent) => void): void;
	close(): void;
}

let transport: Transport = (url, init) => fetch(url, fetchInit(init));
let openStream: () => EventStream = () => new EventSource("/api/events");

/**
 * Points the editor at something other than a daemon on localhost.
 *
 * Called once, before anything renders, by the hosted editor's entry point —
 * see `src/web/main.tsx`. The daemon build never calls it and keeps `fetch`.
 */
export function useTransport(next: { request: Transport; events: () => EventStream }): void {
	transport = next.request;
	openStream = next.events;
}

/** What asks the host from now on, made of what did: a second view's asks for readings alone. */
export function throughTransport(wrap: (now: Transport) => Transport): void {
	transport = wrap(transport);
}

let sentKey: string | null = null;
/** The daemon's key as this window was given it, for a second view of it; null on the website. */
export const daemonKey = (): string | null => sentKey;

/**
 * Sends the daemon's key with every call, in its header, the event stream
 * included: that is read with `fetch` rather than `EventSource`, which cannot
 * send headers (see `keyedEvents.ts`). Called once by `main.tsx`, the daemon
 * build's entry point. See `server/token.ts`.
 */
export function sendDaemonKey(key: string): void {
	sentKey = key;
	transport = (url, init) => {
		const sent = fetchInit(init);
		return fetch(url, {
			...sent,
			headers: { ...(sent.headers as Record<string, string>), "X-Roswaal-Token": key },
		});
	};
	openStream = () => keyedEventStream("/api/events", { "X-Roswaal-Token": key });
}

/** The daemon's event stream, or whatever is standing in for it. */
export function openEventStream(): EventStream {
	return openStream();
}

/**
 * A request to the API with the project's header, answered with its payload
 * or thrown as an error. Exported for extensions, whose routes join the same
 * table. Binary in an answer arrives as binary: typed arrays, where they were.
 */
export async function apiRequest<T>(url: string, init?: ApiInit): Promise<T> {
	// A change to the place, timed for a Stats recording when one is listening.
	if (placeRequestsHeard() && url.startsWith("/api/place/")) {
		const from = performance.now();
		let answer: unknown = null;
		let failed = false;
		try {
			answer = await sendRequest<T>(url, init);
			return answer as T;
		} catch (err) {
			failed = true;
			throw err;
		} finally {
			const body = typeof init?.body === "string" ? safeJson(init.body) : null;
			const label = placeRequestLabel(init?.method ?? "GET", url, body, answer);
			if (label) notePlaceRequest(label, performance.now() - from, failed);
		}
	}
	return sendRequest<T>(url, init);
}

function safeJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}

async function sendRequest<T>(url: string, init?: ApiInit): Promise<T> {
	const response = await transport(url, {
		...init,
		headers: {
			"Content-Type": "application/json",
			...(projectRoot ? { "X-Roswaal-Project": projectRoot } : {}),
			...init?.headers,
		},
	});
	const payload = await ("payload" in response ? response.payload() : readResponse(response)).catch(
		(err: unknown) => {
			// Another version's bytes are never taken for an answer.
			if (err instanceof WireError) throw err;
			return { error: response.statusText };
		},
	);
	if (!response.ok) {
		const body = payload as {
			error?: string;
			code?: string;
			root?: string;
			version?: VersionQuestion;
		};
		const refused = versionErrorOf(body);
		if (refused) throw refused;
		if (body.code === "project-changed") {
			throw new ProjectChangedError(body.error ?? "The project changed.", body.root ?? "");
		}
		// The code goes with it, for a caller that answers one refusal differently.
		throw Object.assign(new Error(body.error ?? "Request failed"), { code: body.code });
	}
	const { stamp } = (payload ?? {}) as { stamp?: unknown };
	if (typeof stamp === "string" && url.startsWith("/api/place"))
		for (const heard of stampsHeard) heard(stamp);
	return payload as T;
}

const post = <T>(url: string, body: unknown) =>
	request<T>(url, { method: "POST", body: JSON.stringify(body) });

/** A POST whose body holds binary, sent as binary (`src/core/wire.ts`). */
const postBinary = <T>(url: string, body: unknown) => {
	const packed = pack(body);
	return request<T>(url, { method: "POST", body: packed.refs.length > 0 ? packed : packed.json });
};

const request = apiRequest;

/**
 * A change to the place: asked for the 3D view's scene after it where a view
 * is open, which its answer then carries to the view. See `sceneCarry.ts`.
 */
const change = <T extends object>(url: string, body: object): Promise<T> => {
	const { data, stamp } = body as { data?: unknown; stamp?: unknown };
	const asked = askingForScene(url, typeof stamp === "string" ? stamp : undefined);
	const sent =
		data instanceof Uint8Array
			? postBinary<T>(asked.url, { ...body, data: handOver(data) })
			: post<T>(asked.url, body);
	return sent.then((answer) => sceneTaken(answer, asked.since));
};

export const api = {
	/** Called whenever a project is opened, so writes can be guarded. */
	setProjectRoot: (root: string | null) => {
		if (root !== projectRoot) forgetPlaceSaves();
		projectRoot = root;
	},
	/** The open project's root, for what is remembered per project. */
	projectRoot: (): string | null => projectRoot,

	/** What is serving, and what it can do — see `host.ts`. */
	health: () =>
		request<{
			ok: boolean;
			project: string | null;
			version: string;
			capabilities: string[];
			/** The daemon asked for its key and this tab did not have it. */
			locked?: boolean;
		}>("/api/health"),

	/** The computer's memory, where the page can be on it: see `useHostCan("memory")`. */
	systemMemory: (on: PageSystem) =>
		request<{ memory: SystemMemory | null }>(`/api/system/memory?on=${on}`),

	/** What the host holds in memory, by part: see `src/core/heldMemory.ts`. */
	heldMemory: () => request<{ held: HeldMemory }>("/api/system/held"),

	/**
	 * The demo projects this host has, keyed by the folder name in
	 * `DEMO_PROJECTS`. Asked when the panel opens rather than on load: it
	 * costs the host a stat per demo and nobody is waiting on the answer.
	 */
	demos: () => request<{ demos: Record<string, string> }>("/api/demos"),

	/**
	 * Take a copy of a demo into `into`, and answer with the new root.
	 *
	 * A copy rather than opening what shipped: the demos are files beside the
	 * tool, and editing one changes what the next person to try it sees.
	 */
	duplicateDemo: (dir: string, into: string) =>
		post<{ root: string }>("/api/demos/duplicate", { dir, into }),

	/** What the daemon already has open, if `roswaal serve` opened one. */
	currentProject: () =>
		request<
			/** `held`: the one it was started on, which has to be asked about before it opens. */
			{ open: false; held?: string } | ({ open: true } & ProjectInfo)
		>("/api/project"),
	/** What is at a path, before committing to opening it. */
	inspectProject: (root: string) =>
		request<ProjectLook>(`/api/project/inspect?root=${encodeURIComponent(root)}`),
	/**
	 * Asks the daemon to open the OS folder picker. Resolves with `null` when
	 * the developer cancels, which is an answer rather than a failure.
	 *
	 * Rejects with a 501 on a machine that has no dialog to show — a daemon over
	 * SSH, or a Linux box with neither zenity nor kdialog. The caller drops the
	 * button rather than offering something that cannot work twice.
	 */
	browseForProject: (startIn?: string) =>
		post<{ path: string | null }>("/api/project/browse", { startIn }),
	/**
	 * Opens a project, or throws a `ProjectVersionError` when another Roswaal's
	 * has to be asked about first: `askingVersion` asks, and calls this again
	 * with `acceptVersion`.
	 */
	openProject: (root: string, acceptVersion = false) =>
		post<ProjectInfo>("/api/project/open", { root, acceptVersion, by: thisTab() }).catch(
			(err: unknown) => {
				if (err instanceof ProjectVersionError) noteRefusedProject(root);
				throw err;
			},
		),
	initProject: (root: string, acceptVersion = false) =>
		post<ProjectInfo>("/api/project/init", { root, acceptVersion, by: thisTab() }),
	/** A project from nothing, in a folder that is empty or not there yet. */
	newProject: (root: string, choice: NewProjectChoice) =>
		post<ProjectInfo>("/api/project/new", { root, ...choice, by: thisTab() }),
	saveConfig: (config: RoswaalConfig) =>
		request<{ config: RoswaalConfig }>("/api/project/config", {
			method: "PUT",
			body: JSON.stringify(config),
		}),
	/** Gives a project its tags or its note: the one at `root`, or the open one. Answers what it now has. */
	saveAbout: (change: AboutChange, root?: string) =>
		request<ProjectAbout>("/api/project/about", {
			method: "PUT",
			body: JSON.stringify({ ...change, ...(root === undefined ? {} : { root }) }),
		}),
	/** Which of Roswaal's own tags the open project could have, going by what is in it. */
	seenTags: () => request<{ seen: string[] }>("/api/project/about/seen"),

	tree: () => request<{ tree: TreeEntry[]; place: string | null }>("/api/tree"),
	/** What each `local X = require(…)` in a Luau file holds, followed to the module. */
	luauModules: (path: string, text?: string) =>
		post<{ modules: RequiredModule[]; self: string[] | null }>("/api/luau/modules", {
			path,
			...(text === undefined ? {} : { text }),
		}),
	/** The DataModel as the project knows it: the place and what the node maps add. */
	instances: () => request<{ outline: InstanceOutline }>("/api/instances"),
	/**
	 * Adds a Wally package to wally.toml and installs it from the registry. With
	 * `choose`, a package with more than one version and none asked for comes
	 * back with its versions to pick from, and nothing installed.
	 */
	wallyAdd: (spec: string, realm: "shared" | "server" | "dev", alias?: string, choose?: boolean) =>
		post<WallyOutcome>("/api/wally/add", {
			spec,
			realm,
			...(alias ? { alias } : {}),
			...(choose ? { choose } : {}),
		}),
	/**
	 * A package from a zip: a Wally package installed, anything else vendored.
	 * The zip's bytes are given up: sent as they are, and empty afterwards.
	 */
	wallyZip: (
		data: Uint8Array,
		fileName: string,
		alias?: string,
		realm?: "shared" | "server" | "dev",
	) =>
		postBinary<WallyOutcome>("/api/wally/zip", {
			data: handOver(data),
			fileName,
			...(alias ? { alias } : {}),
			...(realm ? { realm } : {}),
		}),
	/** Files that still require a Wally package. */
	wallyUses: (alias: string, realm: string) =>
		request<{ uses: string[] }>(
			`/api/wally/uses?alias=${encodeURIComponent(alias)}&realm=${encodeURIComponent(realm)}`,
		),
	/** Takes a Wally dependency out of wally.toml and Packages/. */
	wallyRemove: (alias: string, realm: string, vendored?: boolean) =>
		post<{ removed: string[]; uses: string[]; kept?: string }>("/api/wally/remove", {
			alias,
			realm,
			...(vendored ? { vendored } : {}),
		}),
	/** A GitHub repository vendored into Packages/. The daemon's alone. */
	wallyGithub: (repo: string, alias?: string) =>
		post<WallyOutcome>("/api/wally/github", { repo, ...(alias ? { alias } : {}) }),
	/**
	 * The `*.project.json` files in the project's root, the maps that write
	 * them, and the folders each syncs.
	 */
	rojoProjects: () => request<{ projects: RojoProject[] }>("/api/rojo/projects"),
	/** Reads a Rojo project file into a node map. */
	importRojo: (file: string) =>
		post<{ file: string; mapPath: string; takenOver: boolean; problems: string[] }>(
			"/api/rojo/import",
			{ file },
		),
	/** Adds the place a new project starts with to a project that has none. */
	newPlace: () => post<{ file: string }>("/api/place/new", {}),
	/** A copy of the place in use, into .roswaal/places. */
	copyPlace: () => post<{ file: string }>("/api/place/copy", {}),
	/** Puts a place waiting in .roswaal/places in use, and the one in use there. */
	usePlace: (path: string) => post<{ file: string }>("/api/place/use", { path }),
	/** Copies an instance of the place, `index` in its outline, out to a .rbxm model file. */
	extractModel: (stamp: string, index: number, to: string) =>
		post<{ path: string; leftOut: string[] }>("/api/place/extract", { stamp, index, to }),
	/**
	 * A place file the developer has, as the project's place. Its bytes are
	 * given up: sent as they are, and empty afterwards.
	 */
	addPlaceFile: (fileName: string, data: Uint8Array) =>
		postBinary<{ file: string }>("/api/place/import", { fileName, data: handOver(data) }),
	/**
	 * A model file the developer has, kept in the project's `models` folder:
	 * the file it is there. Its bytes are given up, as `addPlaceFile`'s are.
	 */
	addModelFile: (fileName: string, data: Uint8Array) =>
		postBinary<{ file: string }>("/api/model/add", { fileName, data: handOver(data) }),
	/** The model file `stamp` is a version of, as a save would write it. */
	modelBytes: (stamp: string) =>
		post<{ name: string; data: Uint8Array<ArrayBuffer> }>("/api/model/bytes", {
			file: stampFile(stamp),
			stamp,
		}),
	/**
	 * The place as a tree of names and classes, for the DataModel browser, or
	 * the model file `model` opened as one.
	 */
	place: (model: string | null = null) =>
		request<PlaceTree>(
			model === null ? "/api/place" : `/api/place?file=${encodeURIComponent(model)}`,
		).then((tree) => {
			notePlaceSave(tree.file === null ? {} : tree, model);
			return tree;
		}),
	/**
	 * The place again, for one that holds version `known` already: without its
	 * outline (PlaceSame) where it is that version still. Given the `outline`
	 * held, another version with the same outline is not sent it again
	 * either: the place is answered whole, with the outline given.
	 */
	placeIfChanged: (known: string, outline?: PlaceOutline, model: string | null = null) =>
		request<PlaceTree | PlaceSame | PlaceSameOutline>(
			`/api/place?known=${encodeURIComponent(known)}${outline ? "&outline=held" : ""}${
				model === null ? "" : `&file=${encodeURIComponent(model)}`
			}`,
		).then((answer): PlaceTree | PlaceSame => {
			let tree: PlaceTree | PlaceSame;
			// Another version with the outline held: the place whole, that outline in it.
			if (outline && "sameOutline" in answer) {
				const { sameOutline: _same, ...rest } = answer;
				tree = { ...rest, outline };
			} else tree = answer as PlaceTree | PlaceSame;
			notePlaceSave(tree.file === null ? {} : tree, model);
			return tree;
		}),
	/**
	 * Writes the place's unsaved edits into its file. Refused with code
	 * `place-changed-on-disk` when Studio saved it since, unless `overwrite`.
	 */
	placeSave: (overwrite = false) =>
		post<Extract<PlaceTree, { stamp: string }> & { backup?: string }>("/api/place/save", {
			overwrite,
			// Settings › General › Opening and Saving › Save places faster.
			fast: readPreferences().fastExport,
		}).then(filed(true)),
	/**
	 * Writes a model file open by itself, at the version `stamp`, which has to
	 * be the host's: over itself, or as a `copy` beside it, whose name comes
	 * back. Refused with code `model-unread` where it holds what is not read,
	 * and `place-changed-on-disk` as `placeSave` is, unless `overwrite`.
	 */
	modelSave: (stamp: string, how: { overwrite?: boolean; copy?: boolean } = {}) =>
		post<Extract<PlaceTree, { stamp: string }> & { backup?: string; copy?: string }>(
			"/api/place/save",
			{ file: stampFile(stamp), stamp, ...how },
		).then(how.copy ? noted : filed(true)),
	/** Lets the place's unsaved edits go, or a model file's: it is the file again. */
	placeRevert: (model: string | null = null) =>
		post<Extract<PlaceTree, { stamp: string }>>(
			"/api/place/revert",
			model === null ? {} : { file: model },
		).then(filed(false)),
	/** Keeps the unsaved edits over a file changed on disk: the next save writes over it. */
	placeKeep: (model: string | null = null) =>
		post<Extract<PlaceTree, { stamp: string }>>(
			"/api/place/keep",
			model === null ? {} : { file: model },
		).then(noted),
	/** The services the project's Luau reaches, for which DataModel lists. */
	/** A script of the place that no file writes, as a graph: made, with the node map it needs. */
	placeScript: (stamp: string, index: number) =>
		post<{ path: string; script: NodeScript; map?: string; report?: ImportReport }>(
			"/api/place/script",
			{ stamp, index },
		),
	placeServices: () => request<{ used: string[] }>("/api/place/services"),
	/** One instance of the place, its properties as text. */
	placeInstance: (stamp: string, index: number) =>
		request<PlaceInstanceInfo>(
			`/api/place/instance?stamp=${encodeURIComponent(stamp)}&index=${index}`,
		),
	/** Several of them at once, in the order of `indexes`. */
	placeInstances: (stamp: string, indexes: readonly number[]) =>
		post<PlaceInstanceInfo[]>("/api/place/instances", { stamp, indexes }),
	/**
	 * Adds, deletes, moves or duplicates an instance in the place, unsaved
	 * until `placeSave`. Answers with the place as it now is, and where the
	 * instance made or moved now is.
	 */
	placeChange: (stamp: string, made: PlaceInstanceChange) =>
		change<
			Extract<PlaceTree, { stamp: string }> &
				Partial<PlaceArranged> & {
					index?: number;
					undo?: PlaceInstanceChange;
					/** For shapes made: each one's Model, in their order. */
					shapes?: number[];
					/** Things on a shape made again: how many moved with it, and where those are whose spot is gone. */
					carried?: { moved: number; lost: number[] };
					/** How far a copy asked for `above` was set, for those copied with it. */
					by?: number[];
					/** Kinds of property in a model that are not read, so not in the place. */
					leftOut?: string[];
					/** What was sketched on a model put in with `notes`, where that stands, as a sketch's file. */
					sketch?: string;
				}
		>("/api/place/instance", { stamp, ...made }).then(noted),
	/** The instances at `indexes` and everything in them, as a `.rbxm`'s bytes; with `notes`, what is sketched by them too. */
	placeModel: (stamp: string, indexes: number[], notes = false) =>
		post<{ name: string; data: Uint8Array<ArrayBuffer>; leftOut: string[] }>("/api/place/model", {
			stamp,
			indexes,
			...(notes ? { notes } : {}),
		}),
	/** How much that is. */
	placeModelNotes: (stamp: string, indexes: number[]) =>
		post<NearCount>("/api/place/model/notes", { stamp, indexes }),
	/** The shapes the Models at `indexes` were made from, each as it now stands. */
	/** Parts of the place as a brush keeps them: a model file in base64. */
	placeTips: (stamp: string, tips: readonly (readonly number[])[]) =>
		post<{ real: string; frames: (PlaceFrame & { size: number[] })[][] }>("/api/place/tips", {
			stamp,
			tips,
		}),
	placeShapes: (stamp: string, indexes: readonly number[]) =>
		post<{ shapes: (ShapeRead | null)[] }>("/api/place/shapes", { stamp, indexes }),
	/** The instances at `indexes` as Studio's Copy as JSON writes them, and what it left out. */
	placeJson: (stamp: string, indexes: number[]) =>
		post<{ text: string; leftOut: string[] }>("/api/place/json", { stamp, indexes }),
	/**
	 * Takes scripts an export reports as left in the place out of it, unsaved
	 * until `placeSave`. `undo` has what undoes each deletion, in the order made.
	 */
	placeRemoveLeft: (stamp: string, scripts: Pick<LeftRow, "file" | "path" | "id">[]) =>
		change<
			Extract<PlaceTree, { stamp: string }> & {
				removed: number;
				undo: (PlaceInstanceChange | null)[];
			}
		>("/api/place/remove-left", { stamp, scripts }).then(noted),
	/**
	 * Changes one property of one instance in the place, unsaved until
	 * `placeSave`. Answers with the place's new stamp and the instance as it
	 * now is.
	 */
	placeProperty: (stamp: string, index: number, property: string, value: unknown) =>
		change<PlaceWritten>("/api/place/property", {
			stamp,
			index,
			property,
			value,
		}).then(noted),
	/** Puts back a value a change's `undo` gave, exactly as the file held it. */
	placeRestoreProperty: (stamp: string, index: number, property: string, raw: RawProp) =>
		change<PlaceWritten>("/api/place/property", { stamp, index, property, raw }).then(noted),
	/**
	 * Several undos or redos made as one change, all or none: `undos` is what
	 * undoes each. Null where one of them must be sent alone.
	 */
	placeSteps: (stamp: string, steps: readonly PlaceStepSent[]) =>
		change<{ stamp: string; undos: PlaceStepSent[]; unsaved?: boolean; diskChanged?: boolean }>(
			"/api/place/steps",
			{ stamp, steps },
		).then(noted, (err: Error & { code?: string }) => {
			if (err.code === "singly") return null;
			throw err;
		}),
	/**
	 * Changes, adds or removes one attribute in the place: `value`, `add` with
	 * a type, or `remove`. `set` with a type and `value` leaves it of that type
	 * with that value, added where there is none: a Roswaal object's setting.
	 */
	placeAttribute: (
		stamp: string,
		index: number,
		attribute: { name: string; value?: unknown; add?: string; set?: string; remove?: boolean },
	) =>
		change<PlaceWritten>("/api/place/attribute", {
			stamp,
			index,
			...attribute,
		}).then(noted),
	/**
	 * Sets several attributes in the place as one change, each left of its
	 * type with its value as `placeAttribute`'s `set` leaves one: a preset
	 * applied to a Roswaal object, and one step to undo.
	 */
	placeAttributes: (
		stamp: string,
		index: number,
		sets: { name: string; set: string; value: unknown }[],
	) => change<PlaceWritten>("/api/place/attribute", { stamp, index, sets }).then(noted),
	/** Adds or removes one tag in the place. */
	placeTag: (stamp: string, index: number, tag: string, remove = false) =>
		change<PlaceWritten>("/api/place/tag", {
			stamp,
			index,
			tag,
			remove,
		}).then(noted),
	customNodes: () => request<{ custom: NodeDef[]; errors: string[] }>("/api/nodes"),

	readScript: (path: string) =>
		request<{ script: NodeScript }>(`/api/script?path=${encodeURIComponent(path)}`),
	writeScript: (path: string, script: NodeScript) =>
		request<{ ok: true }>("/api/script", {
			method: "PUT",
			body: JSON.stringify({ path, script }),
		}),
	/**
	 * A new graph as another's child. A graph with no children yet becomes its
	 * folder's init.nodescript first; `parent` says where it is now.
	 */
	createChildScript: (parent: string, name: string, scriptClass: ScriptClass) =>
		post<{ path: string; script: NodeScript; parent: string; moved: boolean }>(
			"/api/script/child",
			{ parent, name, scriptClass },
		),
	createScript: (dir: string, name: string, scriptClass: ScriptClass) =>
		post<{ path: string; script: NodeScript }>("/api/script/create", { dir, name, scriptClass }),
	/** A `.luau` file read into a new graph; the file itself is left alone. */
	importScript: (
		path: string,
		settings: {
			locals?: TopLevelLocals;
			mode?: ImportMode;
			target?: Target;
			/** Over the graph an earlier import of this file made. */
			replace?: boolean;
			/** Statements kept as code share Code Blocks. */
			codeRuns?: boolean;
			/** Rewrites asked for, each a choice. */
			rewrites?: Rewrites;
		} = {},
	) =>
		post<{ path: string; script: NodeScript; report: ImportReport }>("/api/script/import", {
			path,
			...settings,
		}),
	/** Generated Luau whose graph is gone, made a graph again, from the draft if given. */
	recoverGraph: (path: string, draft?: string) =>
		post<{
			path: string;
			script: NodeScript;
			report: ImportReport;
			compiled: CompileOutcome | null;
		}>("/api/script/recover", { path, ...(draft !== undefined ? { draft } : {}) }),
	moveScript: (from: string, toDir: string) =>
		post<{ path: string; flattened?: Flattened }>("/api/script/move", { from, toDir }),
	deleteScript: (path: string) =>
		post<{ ok: true; flattened?: Flattened }>("/api/script/delete", { path }),

	readMap: (path: string) => request<{ map: NodeMap }>(`/api/map?path=${encodeURIComponent(path)}`),
	writeMap: (path: string, map: NodeMap) =>
		request<{ ok: true }>("/api/map", { method: "PUT", body: JSON.stringify({ path, map }) }),
	/** Makes a map the served one, writing default.project.json; answers the maps changed. */
	serveMap: (path: string) => post<{ changed: string[] }>("/api/map/serve", { path }),
	createMap: (dir: string, name: string) =>
		post<{ path: string; map: NodeMap }>("/api/map/create", { dir, name }),
	compileMap: (opts: {
		path?: string;
		write?: boolean;
		force?: boolean;
		/** False in Dynamic mode: write the project file, but move and make no folders. */
		sync?: boolean;
		/** Move a folder into its new path although that already holds files. */
		merge?: boolean;
	}) => post<{ results: MapOutcome[] }>("/api/map/compile", opts),

	createFolder: (path: string) => post<{ path: string }>("/api/folder/create", { path }),
	/** Throws away what the host has stored. The caller reloads afterwards. */
	resetProject: () => post<{ ok: true }>("/api/reset", {}),
	/** Deletes what the Place Editor downloaded from Roblox: on the website, this browser's. */
	clearDownloads: () => post<{ ok: boolean }>("/api/roblox/assets/clear", {}),
	/**
	 * The whole project, for `zip.ts` to turn into a download. With `modify`,
	 * its place holds the project's scripts; with `sketch`, its sketch for
	 * Studio to show.
	 */
	exportProject: (
		modify = false,
		format?: "rbxl" | "rbxlx",
		trim = false,
		sketch?: { layers: "all" | "shown"; notes: boolean; edge: boolean },
	) => {
		const query = [
			modify ? "place=modify" : "",
			format ? `format=${format}` : "",
			trim ? "trim=1" : "",
			sketch ? `sketches=${sketch.layers}` : "",
			sketch && !sketch.notes ? "notes=0" : "",
			sketch?.edge ? "edge=1" : "",
			readPreferences().fastExport ? "fast=1" : "",
		].filter(Boolean);
		return request<{
			name: string;
			files: Record<string, string>;
			/** The project's places and models, each file's bytes. */
			binaries?: Record<string, Uint8Array>;
			place?: {
				file: string;
				/** The place as read, for `placeRemoveLeft`. */
				stamp?: string;
				report?: PlaceReport;
				/** The place's name in `binaries` when it was saved in the other format. */
				savedAs?: string;
				/** What that conversion left out, by kind, with how many of each. */
				leftOut?: [string, number][];
				/** What saving it in the other format would leave out. */
				convertLoses?: [string, number][];
				/** What only the editor reads of it; and in `binaries`, the copy without that, where it was asked for. */
				trims?: Trimmed;
				publish?: string;
				/** What its sketch would come to in it, where it has one. */
				sketch?: StudioCounts;
			};
			/** Graphs whose Luau is older than the graph. */
			stale?: string[];
		}>(`/api/export${query.length ? `?${query.join("&")}` : ""}`);
	},
	/** That copy written beside the place: the file it is. */
	publishPlace: (modify: boolean, format?: "rbxl" | "rbxlx") =>
		post<{ file: string; trims: Trimmed }>("/api/place/publish", { modify, format }),
	/** Generated files whose graph has moved or gone. */
	orphans: () =>
		request<{
			orphans: string[];
			unsynced?: { graph: string; folder: string }[];
			cycles?: RequireCycle[];
		}>("/api/orphans"),
	removeOrphans: (paths: string[]) => post<{ removed: number }>("/api/orphans/remove", { paths }),

	/** The project's node packs, the directory a new one belongs in, and its target. */
	packs: () => request<{ packs: PackFile[]; dir: string; target: Target }>("/api/packs"),
	/** One pack's nodes as its file writes them. */
	readPack: (path: string) =>
		request<{ pack: PackFile; nodes: Record<string, unknown>[] }>(
			`/api/packs/read?path=${encodeURIComponent(path)}`,
		),
	/** A new, empty JSON pack in the project's first node path. */
	createPack: (name: string) => post<{ pack: PackFile }>("/api/packs/create", { name }),
	/** A copy beside it in its own namespace; for a Luau pack, the editable JSON copy. */
	duplicatePack: (path: string) => post<{ pack: PackFile }>("/api/packs/duplicate", { path }),
	/** The graphs placing this pack's nodes, for the question before deleting it. */
	packUsage: (path: string) =>
		request<{ usage: { graph: string; count: number }[] }>(
			`/api/packs/usage?path=${encodeURIComponent(path)}`,
		),
	deletePack: (path: string) => post<{ ok: true }>("/api/packs/delete", { path }),
	/** Another project's packs, and what that project compiles for. */
	scanPacks: (root: string) =>
		request<{ root: string; target: Target; packs: PackFile[] }>(
			`/api/packs/scan?root=${encodeURIComponent(root)}`,
		),
	importPack: (root: string, path: string) =>
		post<{ pack: PackFile }>("/api/packs/import", { root, path }),
	exportPack: (path: string, root: string) =>
		post<{ pack: PackFile }>("/api/packs/export", { root, path }),
	/** Adds a designed node to a JSON pack, or replaces the one with its id. */
	savePackNode: (path: string, def: NodeDef, replaces?: string) =>
		request<{ pack: PackFile; packs: NodeDef[] }>("/api/packs/node", {
			method: "PUT",
			body: JSON.stringify({ path, def, replaces }),
		}),
	/** The packs a pack's logic can be built from, by name. */
	setPackRequires: (path: string, requires: string[]) =>
		post<{ pack: PackFile }>("/api/packs/requires", { path, requires }),
	/** Takes one node out of a JSON pack. */
	deletePackNode: (path: string, id: string) =>
		post<{ pack: PackFile }>("/api/packs/node/delete", { path, id }),

	/**
	 * Every type and function the project's module graphs export, and where each
	 * module lands. `functions` is absent from a daemon before 0.133.0.
	 */
	exportedTypes: () =>
		request<{ types: ExportedType[]; functions?: ExportedModuleFunction[] }>("/api/types"),
	/**
	 * Every `.luaurc` in the project, as text.
	 *
	 * Text rather than a parsed map so the parser has one home: the panel that
	 * shows a file's complaints shows the ones the compiler saw, and a file
	 * nobody can parse still says so rather than arriving as an empty object.
	 */
	luaurcFiles: () => request<{ files: LuaurcSource[] }>("/api/luaurc"),
	/** Writes one whole, and hands back the project's files as they now are. */
	writeLuaurc: (dir: string, text: string) =>
		request<{ files: LuaurcSource[] }>("/api/luaurc", {
			method: "PUT",
			body: JSON.stringify({ dir, text }),
		}),

	/** Where a file lands in the DataModel, per the project's node maps. */
	resolve: (path: string) =>
		request<{ location: InstanceLocation | null }>(`/api/resolve?path=${encodeURIComponent(path)}`),
	/** Shows a file in the OS file manager. Empty path reveals the project root. */
	reveal: (path?: string) => post<{ ok: true }>("/api/entry/reveal", { path }),
	/** Hands a file to VS Code. Resolves with the editor it found. */
	openInEditor: (path: string) => post<{ editor: string }>("/api/entry/edit", { path }),
	/** With `place` (from placeRenameTarget), the place's instance is renamed too: see POST /entry/rename. */
	renameEntry: (path: string, name: string, place?: { stamp: string; index: number }) =>
		post<{ path: string; place?: PlaceWritten | { problem: string } }>("/api/entry/rename", {
			path,
			name,
			...(place ? { place } : {}),
		}).then(noted),
	/** What a graph or folder writes in the place, for the Rename dialog: `{}` for nothing. */
	placeRenameTarget: (path: string) =>
		request<Partial<RenameTarget>>(`/api/place/rename-target?path=${encodeURIComponent(path)}`),
	/** The scripts in the place that deleting `path` would leave there, by path. See GET /place/linked-under. */
	placeLinkedUnder: (path: string) =>
		request<{ file?: string; scripts: string[][] }>(
			`/api/place/linked-under?path=${encodeURIComponent(path)}`,
		),

	readSource: (path: string) =>
		request<{ text: string }>(`/api/source?path=${encodeURIComponent(path)}`),
	/** A graph as its generated file now says, edited since it was compiled: see syncback. */
	syncback: (path: string) =>
		post<{ script: NodeScript; report: ImportReport }>("/api/script/syncback", { path }),
	/** Saves a hand-written Luau file's text. The host refuses a generated one. */
	writeSource: (path: string, text: string) =>
		request<{ ok: true }>("/api/source", { method: "PUT", body: JSON.stringify({ path, text }) }),

	/** `dynamic`: Dynamic mode's compile after a save, which waits while the graph has a draft. */
	compile: (opts: { path?: string; write?: boolean; force?: boolean; dynamic?: boolean }) =>
		post<{ results: CompileOutcome[] }>("/api/compile", opts),
	/**
	 * A graph's generated Luau opened as a draft in the code editor, or let go
	 * of. Letting go compiles the graph if a Dynamic compile waited meanwhile.
	 */
	draft: (path: string, open: boolean) =>
		post<{ open: boolean; compiled?: CompileOutcome }>("/api/script/draft", { path, open }),
	/**
	 * Every draft let go of, by a page that has just loaded and so holds none:
	 * graphs it had drafts of before a reload compile in Dynamic mode again.
	 */
	releaseDrafts: () =>
		post<{ open: boolean; released: number; compiledAll: CompileOutcome[] }>("/api/script/draft", {
			all: true,
			open: false,
		}),
	/** What applying a draft of a graph's Luau would do, and the graph it would make. */
	draftPreview: (path: string, draft: string, script?: NodeScript) =>
		post<{ script: NodeScript; preview: SyncbackPreview }>("/api/script/draft/preview", {
			path,
			draft,
			...(script ? { script } : {}),
		}),
	/** Convert to Code Block or to Expression: the graph with these nodes folded into one, not saved. */
	fold: (path: string, nodes: string[], as: "block" | "expression", script: NodeScript) =>
		post<{ ok: true; script: NodeScript; made: string } | { ok: false; reason: string }>(
			"/api/script/fold",
			{ path, nodes, as, script },
		),
	/** Convert to Nodes: the graph with these Code Blocks made into nodes, not saved. */
	unfold: (path: string, nodes: string[], script: NodeScript) =>
		post<{ script: NodeScript; preview: SyncbackPreview }>("/api/script/unfold", {
			path,
			nodes,
			script,
		}),
};
