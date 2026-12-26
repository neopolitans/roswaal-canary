/**
 * Several named colours, each a button that opens Roswaal's colour picker
 * beside it: a `colours` setting's in the panels that offer it too, and a
 * colour or two among a panel's other settings.
 */

import { useState } from "react";

import type { ColourSwatch } from "../extensions/index.js";
import { ColourPicker } from "./ColourPicker.jsx";
import { hexOfRgb, type Rgb, sameRgb } from "./colourMath.js";
import { spokenColour } from "./colourNames.js";

export function ColourSwatches({
	swatches,
	onShow,
	onPick,
	dropper,
}: {
	swatches: readonly ColourSwatch[];
	/** Each colour on the way, for what it colours to follow; its first one again where it is cancelled. */
	onShow?: (index: number, rgb: Rgb) => void;
	onPick: (index: number, rgb: Rgb) => void;
	/** False where the 3D view is covered. */
	dropper?: boolean;
}) {
	const [open, setOpen] = useState<{ index: number; anchor: HTMLElement; was: Rgb } | null>(null);
	const [now, setNow] = useState<Rgb | null>(null);
	const shown = open && swatches[open.index];
	const close = () => {
		setOpen(null);
		setNow(null);
	};
	return (
		<div className="colour-swatches">
			{swatches.map(({ label, rgb }, index) => {
				const colour = (open?.index === index && now) || rgb;
				return (
					<button
						key={label}
						type="button"
						className="colour-swatch"
						aria-haspopup="dialog"
						aria-expanded={open?.index === index}
						aria-label={`${label}: ${spokenColour(colour)}`}
						onClick={(e) =>
							setOpen({ index, anchor: e.currentTarget, was: [rgb[0], rgb[1], rgb[2]] })
						}
					>
						<span
							className="colour-swatch-chip"
							style={{ "--swatch": hexOfRgb(colour) } as React.CSSProperties}
						/>
						{label}
					</button>
				);
			})}
			{open && shown && (
				<ColourPicker
					value={open.was}
					label={shown.label}
					anchor={open.anchor}
					form="compact"
					dropper={dropper}
					onChange={(rgb) => {
						setNow(rgb);
						onShow?.(open.index, rgb);
					}}
					onCancel={() => {
						if (now) onShow?.(open.index, open.was);
						close();
					}}
					onCommit={(rgb) => {
						close();
						if (!sameRgb(rgb, open.was)) onPick(open.index, rgb);
						else if (now) onShow?.(open.index, open.was);
					}}
				/>
			)}
		</div>
	);
}
