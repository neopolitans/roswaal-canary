/**
 * Several named colours in a row of swatches, each opening Roswaal's colour
 * picker beside it: a `colours` setting's, in Settings and in the panels that
 * offer the same setting.
 */

import { useState } from "react";

import type { ColourSwatch } from "../extensions/index.js";
import { ColourPicker } from "./ColourPicker.jsx";
import { hexOfRgb, type Rgb, sameRgb } from "./colourMath.js";

export function ColourSwatches({
	swatches,
	onPick,
}: {
	swatches: readonly ColourSwatch[];
	onPick: (index: number, rgb: Rgb) => void;
}) {
	const [open, setOpen] = useState<{ index: number; anchor: HTMLElement } | null>(null);
	const shown = open && swatches[open.index];
	return (
		<div className="colour-swatches">
			{swatches.map(({ label, rgb }, index) => (
				<button
					key={label}
					type="button"
					className="colour-swatch"
					aria-haspopup="dialog"
					aria-expanded={open?.index === index}
					onClick={(e) => setOpen({ index, anchor: e.currentTarget })}
				>
					<span
						className="colour-swatch-chip"
						style={{ "--swatch": hexOfRgb(rgb) } as React.CSSProperties}
					/>
					{label}
				</button>
			))}
			{open && shown && (
				<ColourPicker
					value={shown.rgb}
					label={shown.label}
					anchor={open.anchor}
					onCancel={() => setOpen(null)}
					onCommit={(rgb) => {
						setOpen(null);
						if (!sameRgb(rgb, shown.rgb)) onPick(open.index, rgb);
					}}
				/>
			)}
		</div>
	);
}
