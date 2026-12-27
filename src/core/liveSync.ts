/**
 * Live Sync (1.1.0, syncback phase 2): what becomes of a graph's Luau, typed
 * into in the code editor, at each pause in the typing.
 *
 * The author's decisions, 9 Dec 2026: off by default, behind a warning, in
 * Settings › This Project › Compiling; project-wide, never per graph; a pause of 0.8 s by
 * default, on a slider stepped at 0.5, 0.8, 1, 1.5, 2, 3, 4 and 5 s; an edit that would
 * take 10 or more nodes out of the graph, rebuild it, or re-import the whole
 * file and lose something worth asking about (a large edit), waits for Apply
 * to graph and its preview unless "Apply large edits too" is on.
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

/**
 * Nodes an edit may take out of the graph before Live Sync leaves it for
 * Apply's preview, whatever the patch's reach: 10 or more can change how a
 * graph works (the author, 16 Dec 2026). A deletion inside one function is a
 * block's patch, and 200 lines of it went through unasked.
 */
export const LARGE_REMOVAL = 10;

/**
 * Whether an edit is one Live Sync leaves for Apply and its preview:
 *
 * - one that takes LARGE_REMOVAL or more nodes out of the graph;
 * - a rebuild, whatever it says it loses. The graph is made anew from the
 *   draft, every node placed afresh: Live Sync never does that unasked (the
 *   author, 18 Dec 2026, on the review of that day);
 * - a patch that re-imports the whole file and would lose something worth
 *   asking about: a comment box and its colour, a group, or a variable or
 *   function taken away. One that loses nothing is applied (the author, 18
 *   Dec 2026: renaming a near-empty script's only variable waited for Apply).
 */
export function largeEdit(
	preview: Pick<SyncbackPreview, "level" | "removed"> & Partial<Pick<SyncbackPreview, "loses">>,
): boolean {
	if (preview.removed.length >= LARGE_REMOVAL) return true;
	if (preview.level === "rebuild") return true;
	if (preview.level !== "file") return false;
	const loses = preview.loses;
	// A preview that does not say: asked, as before.
	if (!loses) return true;
	return (
		loses.comments > 0 ||
		loses.groups.length > 0 ||
		loses.variables.length > 0 ||
		loses.functions.length > 0
	);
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
	preview: Parameters<typeof changesNothing>[0] &
		Pick<SyncbackPreview, "level" | "code"> &
		Partial<Pick<SyncbackPreview, "loses">>,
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
