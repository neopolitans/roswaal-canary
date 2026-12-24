/** Settings › Editing places › Touch controls: opens the 3D view's arranging mode. */

import { useSyncExternalStore } from "react";
import { useNextLayout } from "../../../app/nextLayout.js";
import { useMedia } from "../../../app/Popout.jsx";
import { Row } from "../../../app/settingsParts.jsx";
import { onTouchLayout, setArranging, touchLayout } from "../touchLayout.js";

/** Why the button is off, by where the touch controls are. */
const WAITS = {
	shown: null,
	away: "Hold the phone upright to arrange them.",
	none: "Open a place to arrange them.",
} as const;

export function TouchControlsRow({ onClose }: { onClose: () => void }) {
	const { controls } = useSyncExternalStore(onTouchLayout, touchLayout);
	const touch = useMedia("(hover: none) and (pointer: coarse)");
	const next = useNextLayout();
	if (!touch || !next) return null;
	const waits = WAITS[controls];
	return (
		<Row
			label="Touch controls"
			setting="touchControls"
			help={`Drag the sticks, and Up and Down, to where your thumbs rest. Upright and sideways are saved apart.${waits ? ` ${waits}` : ""}`}
		>
			<button
				type="button"
				className="tb vp-arrange-open"
				disabled={waits !== null}
				onClick={() => {
					setArranging(true);
					onClose();
				}}
			>
				Arrange…
			</button>
		</Row>
	);
}
