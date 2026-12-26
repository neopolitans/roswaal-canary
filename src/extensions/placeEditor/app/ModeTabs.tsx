/**
 * The modes as tabs in the middle of the top row. The open documents' own tabs
 * are at the row's start, and give way to these.
 */

import { useLayoutEffect, useRef } from "react";
import { cx } from "../../../app/cx.js";
import { Icon } from "../../../app/icons.jsx";
import { VIEW_MODES, type ViewMode } from "./viewport/viewModes.js";

export function ModeTabs({
	mode,
	waits,
	disabled,
	onMode,
}: {
	mode: ViewMode;
	/** Shapes drawn before are not in the place yet: Sculpt says so. */
	waits: boolean;
	disabled?: boolean;
	onMode: (mode: ViewMode) => void;
}) {
	const pill = useRef<HTMLDivElement>(null);
	// In the middle of the window whatever stands at either side: how wide the
	// documents' tabs may be is what is left before it.
	useLayoutEffect(() => {
		const el = pill.current;
		const row = el?.closest<HTMLElement>(".floating-tools");
		if (!el || !row) return;
		const place = () => {
			const tabs = row.querySelector(".graph-tabs");
			if (!tabs) return;
			const room = el.getBoundingClientRect().left - tabs.getBoundingClientRect().left - 8;
			row.style.setProperty("--tabs-most", `${Math.max(90, Math.floor(room))}px`);
		};
		place();
		const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
		watch?.observe(row);
		watch?.observe(el);
		return () => {
			watch?.disconnect();
			row.style.removeProperty("--tabs-most");
		};
	}, []);
	return (
		<div ref={pill} className="tool-group view-modes" role="radiogroup" aria-label="Mode">
			{VIEW_MODES.map(({ id, label, icon, title }) => {
				const kept = id === "sculpt" && waits && mode !== "sculpt";
				return (
					<button
						key={id}
						type="button"
						role="radio"
						aria-checked={id === mode}
						className={cx("tb with-icon", id === mode && "on", kept && "shapes-kept")}
						title={kept ? "Go on with the shapes that are not in the place yet" : title}
						disabled={disabled}
						onClick={() => id !== mode && onMode(id)}
					>
						<Icon name={icon} size={16} />
						<span>{label}</span>
					</button>
				);
			})}
		</div>
	);
}
