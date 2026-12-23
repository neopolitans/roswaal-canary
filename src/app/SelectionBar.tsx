/**
 * The selection's own bar, over the selection, in the 1.2.0 layout.
 *
 * What can be done to what is picked sits beside it rather than at the foot
 * of the screen, as Photoshop's contextual task bar does: Copy, Cut,
 * Duplicate and Delete, Align for two or more, Convert to Code Block, and
 * the node menu for the rest. It leaves when the selection clears. Keys and
 * the right-click menu still do all of it.
 *
 * Placed from the picked nodes on screen, measured after each render, so it
 * follows a pan or a zoom. It keeps clear of the top row, of a docked or open
 * column on the right, and of the window's edges.
 */

import { useLayoutEffect, useRef, useState } from "react";

import { cx } from "./cx.js";
import { Icon, type IconName } from "./icons.jsx";
import { useView } from "./store.js";

interface SelectionBarProps {
	/** How many picked things still exist: `liveSelection`. */
	count: number;
	locked: boolean;
	/** Convert to Code Block, on what is picked. */
	onConvert: () => void;
	/** The node menu, opened at the bar's More button. */
	onMore: (at: { x: number; y: number }) => void;
}

/** A key the editor's own handler takes, as the touch bar sends it. */
function press(key: string, withMod: boolean) {
	document.body.dispatchEvent(
		new KeyboardEvent("keydown", { key, ctrlKey: withMod, bubbles: true }),
	);
}

/** The box round what is picked on screen, or null when none of it is in view. */
function pickedBox(): DOMRect | null {
	const picked = document.querySelectorAll(
		".centre-body .node--selected, .centre-body .comment--selected",
	);
	let left = Number.POSITIVE_INFINITY;
	let top = Number.POSITIVE_INFINITY;
	let right = Number.NEGATIVE_INFINITY;
	let bottom = Number.NEGATIVE_INFINITY;
	for (const el of picked) {
		const r = el.getBoundingClientRect();
		if (r.width === 0) continue;
		left = Math.min(left, r.left);
		top = Math.min(top, r.top);
		right = Math.max(right, r.right);
		bottom = Math.max(bottom, r.bottom);
	}
	return left === Number.POSITIVE_INFINITY
		? null
		: new DOMRect(left, top, right - left, bottom - top);
}

/** How far right the bar may reach: short of a column or drawer on the right. */
function rightLimit(): number {
	let limit = window.innerWidth - 8;
	for (const dock of document.querySelectorAll(
		// A drawer that is in is still laid out, out of sight: it takes no room.
		".workspace .dock.right:not(.drawer), .workspace .dock.right.drawer-open",
	)) {
		const r = dock.getBoundingClientRect();
		if (r.width > 0 && r.height > 0) limit = Math.min(limit, r.left - 8);
	}
	return limit;
}

export function SelectionBar({ count, locked, onConvert, onMore }: SelectionBarProps) {
	// Read so a pan or a zoom re-renders the bar, which then measures again.
	useView();
	const bar = useRef<HTMLDivElement>(null);
	const [at, setAt] = useState<{ left: number; top: number } | null>(null);

	// After every render: a pan, a zoom, a drag or a new pick all move what it
	// sits over. The state only changes when the place does, so this settles.
	useLayoutEffect(() => {
		const box = pickedBox();
		const el = bar.current;
		if (!box || !el) {
			setAt(null);
			return;
		}
		const w = el.offsetWidth;
		const h = el.offsetHeight;
		const chrome =
			Number.parseFloat(
				getComputedStyle(document.documentElement).getPropertyValue("--chrome-top"),
			) || 56;
		const left = Math.max(8, Math.min(rightLimit() - w, box.left + box.width / 2 - w / 2));
		// Above the selection where there is room, else just under the top row.
		const top = Math.max(chrome + 8, box.top - h - 14);
		setAt((was) => (was && was.left === left && was.top === top ? was : { left, top }));
	});

	if (count === 0) return null;

	const action = (
		name: string,
		icon: IconName,
		run: () => void,
		disabled = false,
		danger = false,
	) => (
		<button
			key={name}
			type="button"
			className={cx("tb icon-only", danger && "danger")}
			title={name}
			aria-label={name}
			disabled={disabled}
			onClick={run}
		>
			<Icon name={icon} size={16} />
		</button>
	);

	return (
		<div
			ref={bar}
			className="tool-group selection-bar"
			role="toolbar"
			aria-label="Selection"
			style={at ? { left: at.left, top: at.top } : { visibility: "hidden" }}
		>
			<span className="selection-count">{count === 1 ? "1 node" : `${count} nodes`}</span>
			{action("Copy", "copy", () => press("c", true))}
			{action("Cut", "cut", () => press("x", true), locked)}
			{action("Duplicate", "duplicate", () => press("d", true), locked)}
			{action("Delete", "remove", () => press("Delete", false), locked)}
			<span className="divider" />
			{count > 1 && action("Align", "straighten", () => press("a", false), locked)}
			{action("Convert to Code Block", "codeFile", onConvert, locked)}
			<button
				type="button"
				className="tb icon-only"
				title="More — everything the node menu can do"
				aria-label="More"
				onClick={(e) => {
					const r = e.currentTarget.getBoundingClientRect();
					onMore({ x: r.left, y: r.bottom + 4 });
				}}
			>
				<Icon name="more" size={16} />
			</button>
		</div>
	);
}
