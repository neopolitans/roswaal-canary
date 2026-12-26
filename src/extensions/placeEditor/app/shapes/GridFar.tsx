/** How far off the grid is, to be slid: evenly by how many times further. */

import { REACHES } from "./grid.js";
import { ModeSlider } from "./ModeSlider.jsx";
import { studsSaid } from "./overlay.js";

const RANGE = { min: REACHES.least, max: REACHES.most, soft: false, times: true };

export function GridFar({ far, onFar }: { far: number | null; onFar: (far: number) => void }) {
	return (
		<div className="shapes-number">
			<span className="shapes-name">Distance</span>
			<ModeSlider
				label="How far off the grid is"
				range={RANGE}
				value={far}
				said={(v, decimals) => (decimals === undefined ? studsSaid(v) : `${v.toFixed(1)} studs`)}
				unit="studs"
				onChange={onFar}
				onEnd={() => undefined}
			/>
		</div>
	);
}
