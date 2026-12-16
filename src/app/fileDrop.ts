/**
 * Dropping a file from the Project tree into the code editor.
 *
 * A graph or a `.luau` file dragged out of the tree becomes the code that
 * reaches the module it is: under Roblox, a `require` of the instance a node
 * map puts it at, `require(game:GetService("ReplicatedStorage").Tank.Config)`;
 * under Lune, a `require` of its path from the file being edited,
 * `require("./Config")`. A Script is not required -- nothing comes back from
 * one -- so it is its instance path, as a drop from the DataModel writes. On a
 * blank line the whole `local Config = ...` is written; anywhere else, the
 * expression alone.
 *
 * Where a file ends up is the host's to say (`api.resolve`, which the canvas
 * asks when a file is dropped on it), so the drop waits for the answer and
 * writes where the pointer let go, wherever typing has moved that since.
 */

import type { Extension } from "@codemirror/state";
import { dropCursor, EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view";

import { quoteString } from "../core/compiler/quote.js";
import type { LuauFragment } from "../core/luau/check.js";
import {
	type KnownInstance,
	referenceExpression,
	referenceName,
} from "../core/luau/instanceReference.js";
import type { InstanceLocation } from "../core/nodemap.js";
import type { Target } from "../core/schema.js";
import type { TreeEntry } from "./api.js";
import { droppedText } from "./instanceDrop.js";
import { findTreeEntry, generatedFileOf } from "./treeEntry.js";

/** What a row of the project tree carries when dragged: its file paths. */
export const TREE_DRAG = "application/x-roswaal";

/** What a dropped file is, in code. */
export type DroppedFile =
	/** A ModuleScript in the place: required by its instance path. */
	| { kind: "require"; path: string[] }
	/** A Script, or a folder: its instance path. */
	| { kind: "instance"; path: string[] }
	/** A Lune module: required by its path from the file. */
	| { kind: "specifier"; spec: string; name: string };

/** Why a dropped file writes nothing, for the toast that says so. */
export interface DropRefusal {
	title: string;
	message: string;
}

export type FileDropAnswer = { file: DroppedFile } | { refused: DropRefusal };

/** What working out a dropped file needs to know. */
export interface FileDropContext {
	/** The file being edited, project-relative. */
	from: string;
	/** The graph that writes it, when it is generated. */
	graph?: string;
	target: Target;
	tree: readonly TreeEntry[];
	/** Where a file lands in the DataModel, by the node maps: `api.resolve`. */
	locate: (path: string) => Promise<InstanceLocation | null>;
}

const INIT = /(^|\/)init(\.server|\.client)?\.luau?$/i;

const dirname = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("/")));
const segments = (path: string) => path.split("/").filter(Boolean);

/**
 * The specifier that requires `to` from `from`, both project-relative, as
 * Luau resolves `./` and `../`: from the file's folder, or from the folder
 * above for an `init` file, which is its folder. A module that is an `init`
 * file is required by its folder; any other by its name without `.luau`.
 */
export function relativeSpecifier(from: string, to: string): string {
	const base = segments(INIT.test(from) ? dirname(dirname(from)) : dirname(from));
	const target = segments(INIT.test(to) ? dirname(to) : to.replace(/\.luau?$/i, ""));
	let common = 0;
	while (common < base.length && common < target.length - 1 && base[common] === target[common])
		common++;
	const up = base.length - common;
	const rest = target.slice(common).join("/");
	return up === 0 ? `./${rest}` : `${"../".repeat(up)}${rest}`;
}

/** The local a Lune module is held in: its file's name, or its folder's for an `init`. */
function moduleLocal(file: string): string {
	const name = segments(INIT.test(file) ? dirname(file) : file.replace(/\.luau?$/i, "")).at(-1);
	return referenceName({ path: [name ?? "module"] });
}

const named = (path: string) => path.split("/").pop() ?? path;

/**
 * What a file dragged out of the tree is in code, or why it is nothing: a
 * node map, a place or a `.luaurc` is not code to reach, a file is not
 * required by itself, and a module no node map places has no path.
 */
export async function resolveDroppedFile(
	dropped: string,
	context: FileDropContext,
): Promise<FileDropAnswer> {
	const name = named(dropped);
	const entry = findTreeEntry(context.tree, dropped);
	// A folder that is a script is its `init` graph.
	const file = entry?.kind === "directory" && entry.script ? entry.script : dropped;
	if (file === context.from || file === context.graph)
		return {
			refused: { title: "Not into itself", message: `${name} is the file being edited.` },
		};
	const code = /\.(nodescript|luau?)$/i.test(file);
	// A plain folder is an instance in the place, and nothing under Lune.
	const folder = entry?.kind === "directory" && file === dropped;
	if (!code && !(folder && context.target === "roblox"))
		return {
			refused: {
				title: "Nothing to write for that",
				message: `${name} is not a script or a module, so there is no code that reaches it.`,
			},
		};

	if (context.target === "lune") {
		const luau = file.endsWith(".nodescript") ? generatedFileOf(context.tree, file) : file;
		if (!luau)
			return {
				refused: {
					title: "Not compiled yet",
					message: `${name} has no Luau to require yet. Compile it, then drag it in again.`,
				},
			};
		if (luau === context.from)
			return {
				refused: { title: "Not into itself", message: `${name} is the file being edited.` },
			};
		return {
			file: {
				kind: "specifier",
				spec: relativeSpecifier(context.from, luau),
				name: moduleLocal(luau),
			},
		};
	}

	const location = await context.locate(file);
	if (!location)
		return {
			refused: {
				title: "Nowhere to require it from",
				message:
					`No node map says where ${name} ends up in the DataModel. Add one, ` +
					"or point an existing map at the folder it is in.",
			},
		};
	const path = [location.root, ...location.path.split(".").filter(Boolean)];
	return { file: { kind: location.isModule ? "require" : "instance", path } };
}

/**
 * What dropping `file` at a point on `line` writes, and where: on a blank line
 * of a block, the whole `local`; anywhere else, the expression.
 */
export function droppedFileText(
	file: DroppedFile,
	kind: LuauFragment,
	line: { from: number; to: number; text: string },
	at: number,
	known: readonly KnownInstance[] = [],
): { from: number; insert: string } {
	if (file.kind === "instance") return droppedText({ path: file.path }, kind, line, at, known);
	const expression =
		file.kind === "require"
			? `require(${referenceExpression({ path: file.path }, known)})`
			: `require(${quoteString(file.spec)})`;
	if (kind === "block" && line.text.trim() === "") {
		const local = file.kind === "require" ? referenceName({ path: file.path }) : file.name;
		return { from: line.to, insert: `local ${local} = ${expression}` };
	}
	return { from: at, insert: expression };
}

/** The first of the paths a tree drag carries, or undefined when it is not one. */
export function draggedFile(raw: string | undefined): string | undefined {
	if (!raw) return undefined;
	try {
		const paths = JSON.parse(raw) as unknown;
		return Array.isArray(paths) && typeof paths[0] === "string" ? paths[0] : undefined;
	} catch {
		return undefined;
	}
}

/**
 * Where drops waiting on the host are to be written, moved along by what is
 * typed meanwhile.
 */
class Waiting {
	spots = new Set<{ at: number }>();
	gone = false;
	update(update: ViewUpdate) {
		if (!update.docChanged) return;
		for (const spot of this.spots) spot.at = update.changes.mapPos(spot.at, 1);
	}
	destroy() {
		this.gone = true;
	}
}

const waiting = ViewPlugin.fromClass(Waiting);

/**
 * Takes files dragged out of the Project tree. `resolve` says what one is,
 * or undefined when it is nothing to write -- having said why -- and `kind`
 * and `known` are asked once the answer is in, as `instanceDrop` asks them.
 * `takes` says whether files are taken at all.
 */
export function fileDrop(
	resolve: (path: string) => Promise<DroppedFile | undefined>,
	kind: () => LuauFragment,
	known: (src: string, at: number) => readonly KnownInstance[] = () => [],
	takes: () => boolean = () => true,
): Extension {
	return [
		dropCursor(),
		waiting,
		EditorView.domEventHandlers({
			dragover(event) {
				if (!event.dataTransfer?.types.includes(TREE_DRAG) || !takes()) return false;
				event.preventDefault();
				// The tree allows copyMove; a copy is what this is.
				event.dataTransfer.dropEffect = "copy";
				return false;
			},
			drop(event, view) {
				const dropped = takes() ? draggedFile(event.dataTransfer?.getData(TREE_DRAG)) : undefined;
				if (!dropped) return false;
				event.preventDefault();
				const plugin = view.plugin(waiting);
				if (!plugin) return true;
				// The nearest place, as CodeMirror drops text: on an empty line, or
				// past a line's end, is that line's end, not wherever the cursor was.
				const spot = {
					at: view.posAtCoords({ x: event.clientX, y: event.clientY }, false),
				};
				plugin.spots.add(spot);
				const settle = (file: DroppedFile | undefined) => {
					plugin.spots.delete(spot);
					if (!file || plugin.gone || view.state.readOnly) return;
					const at = Math.min(spot.at, view.state.doc.length);
					const { from, insert } = droppedFileText(
						file,
						kind(),
						view.state.doc.lineAt(at),
						at,
						known(view.state.doc.toString(), at),
					);
					view.dispatch({
						changes: { from, insert },
						selection: { anchor: from + insert.length },
						scrollIntoView: true,
						userEvent: "input.drop",
					});
					view.focus();
				};
				resolve(dropped).then(settle, () => settle(undefined));
				return true;
			},
		}),
	];
}
