/** Settings › Editing places › Touch controls: opens the 3D view's arranging mode. */

import { useSyncExternalStore } from "react";
import { useNextLayout } from "../../../app/nextLayout.js";
import { useMedia } from "../../../app/Popout.jsx";
import { Row } from "../../../app/settingsParts.jsx";
import { onTouchLayout, setArranging, touchLayout } from "../touchLayout.js";

export function TouchControlsRow({ onClose }: { onClose: () => void }) {
	const { open } = useSyncExternalStore(onTouchLayout, touchLayout);
	const touch = useMedia("(hover: none) and (pointer: coarse)");
	const next = useNextLayout();
	if (!touch || !next) return null;
	return (
		<Row
			label="Touch controls"
			setting="touchControls"
			help={`Move the sticks and buttons to suit your thumbs.${open ? "" : " Open a place to arrange them."}`}
		>
			<button
				type="button"
				className="tb vp-arrange-open"
				disabled={!open}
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
