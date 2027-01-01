/**
 * What Automatic measured and chose in this place, as the Rendering panel's
 * Inspect tab shows it: a row for each choice, with the times behind it.
 * Today these choices are made out of sight; this is where they are seen.
 */

import type { DepthPath, LampMode } from "./depthChoice.js";

/** The controller's choices, as `ViewportController.automaticChoices` gives them. */
export interface AutomaticChoices {
	/** The renderer drawing, or null before the view has started. */
	backend: "WebGPU" | "WebGL2" | null;
	/** Why WebGPU did not start, where WebGL2 draws in its place. */
	fellBackWhy: string | null;
	quality: { auto: boolean; level: number };
	/** The depth path, where the renderer has two; null where it draws one way. */
	depth:
		| (DepthMeasure & {
				/** The same for still frames, measured apart: see WebGpuView.stillDepthPath. */
				still?: DepthMeasure;
		  })
		| null;
	lamps: {
		/** Light objects in the place. */
		lights: number;
		/** How the view draws them now. */
		mode: LampMode;
	};
	/** Dynamic's render scale and Dynamic optimization's savings, or null with both off. */
	dynamic: { share: number; savings: string[] } | null;
	/** Automatic's lighter choices are taken: 4 GB of memory or less (see lighterDefaults). */
	lighter?: boolean;
}

/** One depth path's measure: what was chosen, and the times behind it. */
export interface DepthMeasure {
	chosen: DepthPath | null;
	averages: Record<DepthPath, number> | null;
	/** Measured on this device before and kept: see keptDepth. */
	kept: boolean;
}

/** A depth path's row: `label`, and what its frames are measured on. */
function depthLine(depth: DepthMeasure, label: string, measuredOn: string): AutomaticLine {
	const m = depth.averages;
	return {
		label,
		value: depth.chosen
			? m && depth.chosen === "lean"
				? `Lean · ${ms(m.full - m.lean)} faster`
				: cap(depth.chosen)
			: m
				? "Measuring"
				: measuredOn,
		detail: m
			? `A frame's average: full ${ms(m.full)}, lean ${ms(m.lean)}.`
			: depth.kept
				? "Measured on this device before, and kept."
				: "Full shades each pixel once after the depth; lean shades and tests depth in one draw.",
	};
}

export interface AutomaticLine {
	label: string;
	value: string;
	detail?: string;
}

const cap = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
const ms = (n: number) => `${n.toFixed(1)} ms`;

/** The rows, in the order the view makes its choices. `labelOf` names a switch by key. */
export function automaticLines(
	choices: AutomaticChoices,
	labelOf: (key: string) => string,
): AutomaticLine[] {
	const lines: AutomaticLine[] = [];
	const { backend, fellBackWhy, quality, depth, lamps, dynamic } = choices;

	lines.push(
		backend === null
			? { label: "Renderer", value: "Not started" }
			: fellBackWhy && backend === "WebGL2"
				? { label: "Renderer", value: "WebGL2", detail: `WebGPU did not start: ${fellBackWhy}` }
				: { label: "Renderer", value: backend },
	);

	lines.push({
		label: "Quality",
		value: quality.auto ? `Automatic · Level ${quality.level}` : `Level ${quality.level}`,
		detail: quality.auto
			? "Level 1, 5, 10, 15 or 21, by how fast frames are drawn. It keeps one for at least a minute."
			: "Chosen in Settings or Picture's Quality.",
	});

	if (depth) {
		lines.push(depthLine(depth, "Depth path", "Measured as the view moves"));
		if (depth.still)
			lines.push(depthLine(depth.still, "Depth path, still", "Measured while the view is still"));
	}

	lines.push(
		lamps.lights === 0
			? { label: "Light objects", value: "None in this place" }
			: {
					label: "Light objects",
					value: cap(lamps.mode),
					detail: "Set in Settings › Place Editor › Graphics, not measured.",
				},
	);

	lines.push(
		dynamic === null
			? {
					label: "Dynamic",
					value: "Off",
					detail: "Render scale Dynamic and Dynamic optimization are off.",
				}
			: {
					label: "Dynamic",
					value: dynamic.share < 1 ? `${Math.round(dynamic.share * 100)}% of Native` : "Full scale",
					detail:
						dynamic.savings.length > 0
							? `Savings taken: ${dynamic.savings.map(labelOf).join(", ")}.`
							: "No savings taken: frames fit.",
				},
	);
	if (choices.lighter)
		lines.push({
			label: "This device",
			value: "Lighter choices",
			detail:
				"4 GB of memory or less: where they are Automatic, Ambient lighting and Light grid are Grid and 4 studs, surface reflections come from the grid, antialiasing is FXAA for SMAA, textures are filtered without anisotropy, sun maps are at most 1024 and drawn one a frame while moving, sky and sun maps hold 16 bits, near sky light waits for the camera to rest, and Dynamic goes to 40%. Any of them set by hand stays as set.",
		});
	return lines;
}
