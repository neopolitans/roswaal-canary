/**
 * What Apply to graph shows before it applies a draft: the counts, the nodes
 * by name, what the draft declares, what becomes code, what is lost, and the
 * lines. Words only; the confirm dialog draws them.
 */

import type { SyncbackPreview } from "../core/syncback.js";

/** The most nodes listed by name; the rest are counted. */
const LISTED = 12;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export interface DraftDialog {
	title: string;
	message: string;
	items: string[];
	points: string[];
}

export function draftDialog(graphName: string, p: SyncbackPreview): DraftDialog {
	const parts: string[] = [];
	if (p.changed.length > 0) parts.push(`${plural(p.changed.length, "node")} changed`);
	if (p.added.length > 0) parts.push(`${p.added.length} added`);
	if (p.removed.length > 0) parts.push(`${p.removed.length} removed`);
	const counts =
		parts.length > 0 ? `${parts.join(", ")}; ${p.kept} kept as they are.` : "No node changes.";
	const reach =
		p.level === "block"
			? ` Re-imported whole: ${(p.blocks ?? []).join(", ")}.`
			: p.level === "file"
				? " The whole file is re-imported; nodes that still match keep their places."
				: p.level === "rebuild"
					? " The graph is rebuilt from the draft, as Import as graph builds one."
					: "";

	const at = (line?: number) => (line ? ` (line ${line})` : "");
	const listed = [
		...p.changed.map((n) => `Changed: ${n.title}${at(n.line)}`),
		...p.added.map((n) => `Added: ${n.title}${at(n.line)}`),
		...p.removed.map((n) => `Removed: ${n.title}`),
	];
	const items =
		listed.length > LISTED
			? [...listed.slice(0, LISTED), `and ${listed.length - LISTED} more`]
			: listed;

	const points: string[] = [];
	const unparsed = p.code.items.filter((c) => c.why === "unparsed");
	const unnodeable = p.code.items.filter((c) => c.why === "unnodeable");
	if (unnodeable.length > 0)
		points.push(
			`${plural(unnodeable.length, "statement")} ${unnodeable.length === 1 ? "becomes a Code node" : "become Code nodes"}: ${unnodeable.map((c) => c.text).join("; ")}`,
		);
	for (const c of unparsed)
		points.push(
			`Line ${c.line} does not parse. It becomes a Code node, and the graph will not compile until it is fixed.`,
		);
	const named = (label: string, list: readonly string[]) => {
		if (list.length > 0) points.push(`${label}: ${list.join(", ")}`);
	};
	named("Declares services", p.declarations.services.added);
	named("No longer declares services", p.declarations.services.removed);
	named("Requires", p.declarations.modules.added);
	named("No longer requires", p.declarations.modules.removed);
	named("New variables", p.declarations.variables.added);
	named("Variables changed", p.declarations.variables.changed);
	named("New comments", p.comments.added);
	named("Comments changed", p.comments.changed);
	named(
		"Renamed",
		p.renames.map((r) => `${r.from} to ${r.to}`),
	);
	for (const lost of p.lost) points.push(`Lost: ${lost}`);
	for (const d of p.diagnostics.filter((d) => d.severity === "error")) points.push(d.message);

	return {
		title: `Apply to ${graphName}?`,
		message: `${counts}${reach} Undo puts the graph back.`,
		items,
		points,
	};
}
