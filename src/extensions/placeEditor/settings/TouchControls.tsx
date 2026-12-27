/** Settings › Controls › Mouse, Pen and Touch › Touch controls: opens the 3D view's arranging mode. */

import { useSyncExternalStore } from "react";
import { useNextLayout } from "../../../app/nextLayout.js";
import { useMedia } from "../../../app/Popout.jsx";
import { Row } from "../../../app/settingsParts.jsx";
import { onTouchLayout, setArranging, touchLayout } from "../touchLayout.js";
import { DRAWING } from "./ownWords.js";

export function TouchControlsRow({ onClose }: { onClose: () => void }) {
	const { open } = useSyncExternalStore(onTouchLayout, touchLayout);
	const touch = useMedia("(hover: none) and (pointer: coarse)");
	const next = useNextLayout();
	if (!touch || !next) return null;
	return (
		<Row
			label={DRAWING.touchControls.title}
			words={DRAWING.touchControls.words}
			setting="touchControls"
			help={`${DRAWING.touchControls.help}${open ? "" : " Open a place to arrange them."}`}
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
