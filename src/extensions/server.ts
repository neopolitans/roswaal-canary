/**
 * The extensions' routes, for the session's route table.
 *
 * One of the two places outside `src/extensions/` may import (the other is
 * `daemon.ts`; the editor's is `index.ts`). Both hosts load it -- the daemon
 * and the website's worker -- so nothing it reaches may need Node.
 */

import type { OpenProject } from "../server/project.js";
import type { RobloxSignIn } from "../server/roblox/signin.js";
import type { LoadedPlace, RouteHandler } from "../server/routes.js";
import { type PlaceEditorCapabilities, placeEditorRoutes } from "./placeEditor/server/routes.js";
import { placeEditorWebsite } from "./placeEditor/server/website.js";

/** What a session lends an extension's routes. */
export interface ExtensionContext {
	/** The open project, or a 409 saying there is not one. */
	project(): OpenProject;
	/** The open project, or null. */
	current(): OpenProject | null;
	/**
	 * The file a request about a place is of: the model file its version, or
	 * its `file`, names, else the project's place; null for a project with none.
	 */
	placeFile(
		project: OpenProject,
		named: { file?: unknown; stamp?: unknown },
	): Promise<string | null>;
	/** That file, parsed, from the session's cache while its bytes are unchanged. */
	loadPlace(project: OpenProject, file: string): Promise<LoadedPlace>;
	/** The session's place while it is the one at `stamp`, nothing read: for a change just made. */
	placeAt?(project: OpenProject, stamp: string): LoadedPlace | null;
	/**
	 * Calls `watch` each time the session's place is replaced or let go (null:
	 * let go, for a moment while an edit is made, or for good with its project
	 * closed), so that whatever an extension keeps of a place is not held
	 * past it.
	 */
	watchPlace?(watch: (place: LoadedPlace | null) => void): void;
	/**
	 * CANARY ONLY, to go at the release candidate with the session's own
	 * check: how long after the last edit, in milliseconds, whatever an
	 * extension kept between edits is held to the place itself. Undefined in a
	 * build that does not check.
	 */
	checkEditsAfter?: number;
}

/** What a host gives each extension. */
export interface ExtensionCapabilities {
	placeEditor?: PlaceEditorCapabilities;
}

/**
 * What the website's worker gives the extensions: its sign-in, and what that
 * downloads, kept in this browser's own storage for the site. `forget`
 * deletes every download, for the sign-in's `onForget`.
 */
export function websiteExtensions(roblox: RobloxSignIn): {
	capabilities: ExtensionCapabilities;
	forget(): Promise<void>;
} {
	const placeEditor = placeEditorWebsite(roblox);
	return { capabilities: { placeEditor: placeEditor.capabilities }, forget: placeEditor.forget };
}

/**
 * Every extension's routes, for one session. `core` is the session's own
 * routes, which know of no extension: one may answer a route of theirs under
 * its own name, calling the session's and adding to what it answered, never
 * answering in its place.
 */
export function extensionRoutes(
	ctx: ExtensionContext,
	capabilities: ExtensionCapabilities = {},
	core: Readonly<Record<string, RouteHandler>> = {},
): Record<string, RouteHandler> {
	return { ...placeEditorRoutes(ctx, capabilities.placeEditor, core) };
}

/** The names of what a host gave the extensions, for `/health`'s capability list. */
export function extensionAbilities(capabilities: ExtensionCapabilities = {}): string[] {
	return Object.values(capabilities).flatMap((given) =>
		Object.entries(given ?? {})
			.filter(([, able]) => able !== undefined)
			.map(([name]) => name),
	);
}
