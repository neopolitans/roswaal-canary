/**
 * The modes as tabs in the middle of the top row. The open documents' own tabs
 * are at the row's start, and give way to these.
 */

import { useLayoutEffect, useRef, useState } from "react";
import { cx } from "../../../app/cx.js";
import { Icon } from "../../../app/icons.jsx";
import { Menu } from "../../../app/Menu.jsx";
import type { MenuSection } from "../../../app/menuModel.js";
import { type Corner, over } from "./BarChips.jsx";
import { VIEW_MODES, type ViewMode } from "./viewport/viewModes.js";

export function ModeTabs({
	mode,
	waits,
	disabled,
	form,
	first,
	onMode,
}: {
	mode: ViewMode;
	/** In the middle of the window; beside the documents with the mode's name alone; or one button, whose menu has them. */
	form: "full" | "short" | "one";
	/** Beside the mark, before the documents, and not in the middle. */
	first: boolean;
	/** Shapes drawn before are not in the place yet: Sculpt says so. */
	waits: boolean;
	disabled?: boolean;
	onMode: (mode: ViewMode) => void;
}) {
	const pill = useRef<HTMLDivElement>(null);
	const [at, setAt] = useState<Corner | null>(null);
	// In the middle of the window whatever stands at either side: how wide the
	// documents' tabs may be is what is left before it.
	const mid = form === "full" && !first;
	useLayoutEffect(() => {
		const el = pill.current;
		const row = el?.closest<HTMLElement>(".floating-tools");
		if (!el || !row || !mid) return;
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
	}, [mid]);
	if (form === "one") {
		const now = VIEW_MODES.find(({ id }) => id === mode) ?? VIEW_MODES[0];
		return (
			<div className="tool-group view-modes">
				<button
					type="button"
					className={cx("tb with-icon on", waits && mode !== "sculpt" && "shapes-kept")}
					title={`Mode: ${now.label}`}
					aria-label={`Mode: ${now.label}`}
					aria-haspopup="menu"
					disabled={disabled}
					onClick={(e) => setAt(over(e.currentTarget))}
				>
					<Icon name={now.icon} size={18} />
					<Icon name="chevron" size={10} />
				</button>
				{at && (
					<Menu
						at={at}
						label="Mode"
						className="vp-context-menu--touch"
						onClose={() => setAt(null)}
						sections={[modeSection(mode, onMode)]}
					/>
				)}
			</div>
		);
	}
	return (
		<div
			ref={pill}
			className={cx("tool-group view-modes", mid && "view-modes--mid")}
			role="radiogroup"
			aria-label="Mode"
		>
			{VIEW_MODES.map(({ id, label, icon, title }) => {
				const kept = id === "sculpt" && waits && mode !== "sculpt";
				return (
					<button
						key={id}
						type="button"
						role="radio"
						aria-label={label}
						aria-checked={id === mode}
						className={cx("tb with-icon", id === mode && "on", kept && "shapes-kept")}
						title={kept ? "Go on with the shapes that are not in the place yet" : title}
						disabled={disabled}
						onClick={() => id !== mode && onMode(id)}
					>
						<Icon name={icon} size={16} />
						{(form === "full" || id === mode) && <span>{label}</span>}
					</button>
				);
			})}
		</div>
	);
}

/** The modes as a menu has them: a phone's. */
export const modeSection = (mode: ViewMode, onMode: (mode: ViewMode) => void): MenuSection => ({
	label: "Mode",
	entries: VIEW_MODES.map(({ id, label, icon, title }) => ({
		label,
		icon,
		title,
		current: id === mode,
		run: () => id !== mode && onMode(id),
	})),
});
