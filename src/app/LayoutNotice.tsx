/**
 * The one-time notice that the layout is new, and where to switch back.
 *
 * Drawn as the editor's notices are, in their layer, which takes no clicks:
 * the canvas under it stays live. It has two answers, so it stays until one is
 * taken, and it never takes the focus.
 */

import { useEffect, useState } from "react";

import { Icon } from "./icons.jsx";
import { layoutNoticeDue, rememberLayoutNotice } from "./layoutSeen.js";
import type { Preferences } from "./preferences.js";

const storage = typeof localStorage === "undefined" ? undefined : localStorage;

export function LayoutNotice({
	prefs,
	covered,
	onOpenSetting,
}: {
	prefs: Preferences;
	/** Something is over the editor, so it waits: it is shown only once. */
	covered: boolean;
	onOpenSetting: () => void;
}) {
	const [due, setDue] = useState(() => layoutNoticeDue(storage, prefs));
	// Picking a layout in Settings answers it too.
	const shown = due && !covered && prefs.nextLayout && !prefs.layoutChosen;
	useEffect(() => {
		if (shown) rememberLayoutNotice(storage);
	}, [shown]);
	if (!shown) return null;
	return (
		<div className="toast shown layout-notice" role="status">
			<span className="toast-icon">
				<Icon name="build" size={15} />
			</span>
			<span className="toast-text">
				<b>Roswaal has a new layout</b>
				<span>Panels and tools have moved. Switch back in Settings.</span>
			</span>
			<button
				type="button"
				className="tb"
				onClick={() => {
					setDue(false);
					onOpenSetting();
				}}
			>
				Open setting
			</button>
			<button
				type="button"
				className="tb icon-only"
				title="Dismiss"
				aria-label="Dismiss"
				onClick={() => setDue(false)}
			>
				<Icon name="close" size={14} />
			</button>
		</div>
	);
}
