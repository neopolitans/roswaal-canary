/**
 * The keyboard's edits, as buttons, for a phone or a tablet.
 *
 * Its own module because two canvases draw it: the editor's graph and Node
 * Design's logic graph. Each has its own key handler with the same keys, and
 * the bar asks as they do, so it works under either without knowing which.
 */

import type { NodeScript } from "../core/schema.js";
import { askFor } from "./actions/ask.js";
import { GRAPH, type GraphKey } from "./actions/graph.js";
import { cx } from "./cx.js";
import { Icon, type IconName } from "./icons.jsx";
import { keyboardHere } from "./keyboardHere.js";
import type { ActionLabels, ActionRowStyle } from "./preferences.js";
import { selectAdding, useSelectAdding } from "./selectAdding.js";
import { useStore } from "./store.js";

/**
 * How many selected things still exist. A delete leaves the removed ids in the
 * selection, which nothing drew and a keyboard never noticed -- but the touch
 * bar counted them and went on offering Copy and Delete for nothing.
 */
export function liveSelection(script: NodeScript, selection: ReadonlySet<string>): number {
	let live = 0;
	for (const id of selection) {
		if (script.nodes.some((n) => n.id === id) || script.comments.some((c) => c.id === id)) live++;
	}
	return live;
}

export function TouchBar({
	selected,
	canPaste,
	locked,
	labels = "icons",
	style = "separate",
}: {
	selected: number;
	canPaste: boolean;
	locked: boolean;
	/** Glyphs or names; see the Action buttons preference. */
	labels?: ActionLabels;
	/** Buttons each on their own, or one bar; see the Action row preference. */
	style?: ActionRowStyle;
}) {
	const store = useStore();
	// Read at render: the bar redraws with the editor on every edit.
	const history = { undo: store.canUndo(), redo: store.canRedo() };
	const adding = useSelectAdding();

	// One action. Its name is always its accessible name and its tooltip -- a
	// long press shows it on an iPad -- so choosing icons hides a word, never
	// the meaning.
	const action = (name: string, icon: IconName, key: GraphKey, disabled: boolean) => (
		<button
			key={name}
			className={labels === "icons" ? "tb icon-only" : "tb"}
			title={name}
			aria-label={name}
			disabled={disabled}
			onClick={() => askFor(GRAPH[key])}
		>
			{labels === "icons" ? <Icon name={icon} size={24} /> : name}
		</button>
	);

	return (
		<div className={cx("touch-bar-group", style === "unified" && "unified")}>
			{action("Undo", "undo", "undo", locked || !history.undo)}
			{action("Redo", "redo", "redo", locked || !history.redo)}
			{/* Shift for a finger: taps and the held finger's marquee add to the selection. */}
			<button
				className={cx(labels === "icons" ? "tb icon-only" : "tb", adding && "on")}
				title={`Add to selection: taps and a marquee add to what is picked${keyboardHere() ? ", as Shift does" : ""}`}
				aria-label="Add to selection"
				aria-pressed={adding}
				onClick={() => selectAdding.set(!adding)}
			>
				{labels === "icons" ? <Icon name="selectAdd" size={24} /> : "Add to selection"}
			</button>
			{/* A lines the selection up on the node picked first. */}
			{selected > 1 && action("Align", "straighten", "align", locked)}
			{selected > 0 && (
				<>
					{action("Copy", "copy", "copy", false)}
					{action("Cut", "cut", "cut", locked)}
					{action("Duplicate", "duplicate", "duplicate", locked)}
					{action("Delete", "remove", "delete", locked)}
				</>
			)}
			{canPaste && action("Paste", "paste", "paste", locked)}
		</div>
	);
}
