/** How far off the grid is, to be slid: evenly by how much further each step is, and not by studs. */

import { REACHES } from "./grid.js";
import { studsSaid } from "./overlay.js";

const [LOW, HIGH] = [Math.log(REACHES.least), Math.log(REACHES.most)];

export function GridFar({ far, onFar }: { far: number | null; onFar: (far: number) => void }) {
	return (
		<label className="shapes-far" title="How far off the grid is (hold G and scroll)">
			<input
				type="range"
				aria-label="How far off the grid is"
				min={0}
				max={1}
				step={0.002}
				value={far === null ? 0.5 : (Math.log(far) - LOW) / (HIGH - LOW)}
				aria-valuetext={far === null ? undefined : studsSaid(far)}
				onChange={(e) => onFar(Math.exp(LOW + Number(e.target.value) * (HIGH - LOW)))}
			/>
			<small>{far === null ? "" : studsSaid(far)}</small>
		</label>
	);
}
