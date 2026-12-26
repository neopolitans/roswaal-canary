/**
 * A canvas's zoom on its strip: out, the number that is its own slider, in,
 * and back to 100%. The strip stands at the side for a finger, with more
 * above; with a mouse it lies along the foot, with more at the right.
 */

import { Icon } from "./icons.jsx";
import { ZOOM } from "./layers.js";
import { NumberSlider } from "./NumberSlider.jsx";
import { useMedia } from "./Popout.jsx";

/** In per cent, and evenly by how many times larger: as far to 200% as to 50%. */
const RANGE = {
	min: Math.round(ZOOM.min * 100),
	max: Math.round(ZOOM.max * 100),
	soft: false,
	times: true,
};
const said = (percent: number) => `${Math.round(percent)}%`;
/** As theme.css lays the strip along the foot. */
const LIES = "(hover: hover) and (pointer: fine) and (min-width: 700px)";

export function StripZoom({ zoom, zoomTo }: { zoom: number; zoomTo: (zoom: number) => void }) {
	const lies = useMedia(LIES);
	const less = (
		<button
			type="button"
			className="tb icon-only"
			title="Zoom out"
			aria-label="Zoom out"
			onClick={() => zoomTo(zoom / 1.25)}
		>
			<Icon name="minus" size={16} />
		</button>
	);
	const more = (
		<button
			type="button"
			className="tb icon-only"
			title="Zoom in"
			aria-label="Zoom in"
			onClick={() => zoomTo(zoom * 1.25)}
		>
			<Icon name="plus" size={16} />
		</button>
	);
	return (
		<>
			{lies ? less : more}
			<span className="strip-zoom">
				<NumberSlider
					label="Zoom"
					range={RANGE}
					value={Math.round(zoom * 100)}
					whole
					said={said}
					unit="per cent"
					up={lies ? undefined : true}
					onChange={(percent) => zoomTo(percent / 100)}
					onEnd={() => undefined}
				/>
			</span>
			{lies ? more : less}
			<button
				type="button"
				className="strip-percent"
				title="Back to 100%"
				aria-label="Back to 100%"
				onClick={() => zoomTo(1)}
			>
				1:1
			</button>
		</>
	);
}
