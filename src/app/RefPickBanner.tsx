/**
 * The banner while a reference is picked in the place (`refPick.ts`): what is
 * being set and what it takes, why the last instance tapped was not, and
 * Cancel. Esc cancels too. Drawn over everything, at the top of the window,
 * by the Properties field that started the pick.
 */

import { useEffect } from "react";
import { createPortal } from "react-dom";

import { Icon } from "./icons.jsx";
import { cancelRefPick, type RefPick } from "./refPick.js";

export function RefPickBanner({ pick }: { pick: RefPick }) {
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.key !== "Escape") return;
			e.preventDefault();
			e.stopPropagation();
			cancelRefPick(pick.choose);
		};
		window.addEventListener("keydown", onKey, true);
		return () => window.removeEventListener("keydown", onKey, true);
	}, [pick.choose]);
	return createPortal(
		<div className="ref-pick-layer">
			<div className="ref-pick-banner" role="status">
				<span className="ref-pick-icon" aria-hidden>
					<Icon name="locate" size={16} />
				</span>
				<span className="ref-pick-text">
					<b>
						Pick {pick.owner}.{pick.what}
					</b>
					<span className={pick.refused ? "ref-pick-refused" : undefined}>
						{pick.refused ?? `Tap or click ${pick.wants} in the 3D view or DataModel`}
					</span>
				</span>
				<button
					type="button"
					className="tb ref-pick-cancel"
					onClick={() => cancelRefPick(pick.choose)}
				>
					Cancel
				</button>
			</div>
		</div>,
		document.body,
	);
}
