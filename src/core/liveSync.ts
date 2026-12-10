/**
 * Live Sync (1.1.0, syncback phase 2): what becomes of a graph's Luau, typed
 * into in the code editor, at each pause in the typing.
 *
 * The author's decisions, 9 Dec 2026: off by default, behind a warning, in
 * Settings > Compiling; project-wide, never per graph; a pause of 0.8 s by
 * default, on a slider stepped at 0.5, 0.8, 1, 1.5, 2, 3, 4 and 5 s; an edit that would
 * re-import the whole file (a large edit) waits for Apply to graph and its
 * preview unless "Apply large edits too" is on.
 */

import type { RoswaalConfig } from "./schema.js";
import type { SyncbackPreview } from "./syncback.js";

/** The pauses Live Sync's slider steps between, in milliseconds (the author, 10 Dec 2026). */
export const LIVE_SYNC_PAUSES = [500, 800, 1000, 1500, 2000, 3000, 4000, 5000] as const;
export const LIVE_SYNC_PAUSE_DEFAULT = 800;

/** The project's pause, or the default where it says none or one not on the slider. */
export function liveSyncPause(config: Pick<RoswaalConfig, "liveSyncPauseMs">): number {
	const ms = config.liveSyncPauseMs;
	return (LIVE_SYNC_PAUSES as readonly number[]).includes(ms ?? -1)
		? (ms as number)
		: LIVE_SYNC_PAUSE_DEFAULT;
}

/** Whether a patch re-imports the whole file: the edits Live Sync leaves for Apply. */
export function largeEdit(preview: Pick<SyncbackPreview, "level">): boolean {
	return preview.level === "file" || preview.level === "rebuild";
}

/** Whether a preview changes nothing in the graph: the draft is as the graph writes it. */
export function changesNothing(
	preview: Pick<SyncbackPreview, "added" | "removed" | "changed" | "comments" | "declarations">,
): boolean {
	const d = preview.declarations;
	return (
		preview.added.length === 0 &&
		preview.removed.length === 0 &&
		preview.changed.length === 0 &&
		preview.comments.added.length +
			preview.comments.removed.length +
			preview.comments.changed.length ===
			0 &&
		d.services.added.length + d.services.removed.length === 0 &&
		d.modules.added.length + d.modules.removed.length === 0 &&
		d.variables.added.length + d.variables.removed.length + d.variables.changed.length === 0
	);
}

/**
 * The first line of the draft that does not parse on its own, though the rest
 * does: a word half typed. Applied, it would become a Code Block, and stay one
 * as the line is finished, so Live Sync waits for it.
 */
export function unreadLine(preview: Pick<SyncbackPreview, "code">): number | undefined {
	return preview.code.items.find((item) => item.why === "unparsed")?.line;
}

/** What Live Sync does with a draft's preview. */
export type LiveStep = "apply" | "same" | "wait-large" | "wait-unread";

export function liveStep(
	preview: Parameters<typeof changesNothing>[0] & Pick<SyncbackPreview, "level" | "code">,
	applyLarge: boolean,
): LiveStep {
	if (unreadLine(preview) !== undefined) return "wait-unread";
	if (changesNothing(preview)) return "same";
	if (largeEdit(preview) && !applyLarge) return "wait-large";
	return "apply";
}

/** A preview's change, in a few words, for Live Sync's bar: "1 node changed, 2 added". */
export function liveSummary(
	preview: Pick<SyncbackPreview, "added" | "removed" | "changed" | "comments">,
): string {
	const parts: string[] = [];
	const n = (count: number, what: string) =>
		count > 0 && parts.push(`${count} ${count === 1 ? "node" : "nodes"} ${what}`);
	n(preview.changed.length, "changed");
	n(preview.added.length, "added");
	n(preview.removed.length, "removed");
	const boxes =
		preview.comments.added.length +
		preview.comments.removed.length +
		preview.comments.changed.length;
	if (boxes > 0) parts.push(`${boxes} comment ${boxes === 1 ? "box" : "boxes"}`);
	return parts.length > 0 ? parts.join(", ") : "nothing changed";
}
