/**
 * One colour among a panel's settings: a button that shows it, with its hex,
 * and opens Roswaal's colour picker beside it. And, for a colour in a graph,
 * the picker's drags as one step to undo.
 */

import { useRef, useState } from "react";

import type { NodeScript } from "../core/schema.js";
import { ColourPicker, type ColourPickerProps } from "./ColourPicker.jsx";
import { hexOfRgb, type Rgb, sameRgb } from "./colourMath.js";
import { spokenColour } from "./colourNames.js";
import { store } from "./store.js";

export function PickColour({
	label,
	value,
	disabled,
	swatches,
	keeps,
	stores,
	onShow,
	onPick,
	onCancel,
}: Pick<ColourPickerProps, "swatches" | "keeps" | "stores" | "onCancel"> & {
	/** What it is the colour of: "Comment". */
	label: string;
	value: readonly number[];
	disabled?: boolean;
	/** Each colour on the way there. */
	onShow: (rgb: Rgb) => void;
	/** The colour picked: heard once, and only for another than it was. */
	onPick: (rgb: Rgb) => void;
}) {
	const button = useRef<HTMLButtonElement>(null);
	/** The colour it opened on, while it is open. */
	const [open, setOpen] = useState<readonly number[] | null>(null);
	const hex = hexOfRgb(value);
	return (
		<>
			<button
				ref={button}
				type="button"
				className="tb colour-button"
				disabled={disabled}
				aria-label={`${label}: ${spokenColour(value)}, ${hex}`}
				aria-haspopup="dialog"
				aria-expanded={open !== null}
				onClick={() => setOpen([...value])}
			>
				<i style={{ background: hex }} aria-hidden="true" />
				{hex}
			</button>
			{open && (
				<ColourPicker
					value={open}
					label={label}
					anchor={button.current}
					form="compact"
					keeps={keeps}
					stores={stores}
					swatches={swatches}
					onChange={onShow}
					onCancel={() => {
						setOpen(null);
						onCancel();
					}}
					onCommit={(rgb) => {
						setOpen(null);
						if (sameRgb(rgb, open)) onCancel();
						else onPick(rgb);
					}}
				/>
			)}
		</>
	);
}

/** The parts of the store a colour in a graph uses. */
export interface ColourStore {
	begin(): void;
	end(): void;
	edit(fn: (script: NodeScript) => NodeScript): void;
}

/**
 * A graph's colour while it is picked: every step is in the graph at once,
 * the whole of it is one step to undo, and a cancel leaves the graph, and its
 * undo, as they were.
 */
export class ColourEdit {
	private before: NodeScript | null = null;
	constructor(private readonly target: ColourStore = store) {}

	show(change: (script: NodeScript) => NodeScript): void {
		if (!this.before) this.target.begin();
		this.target.edit((script) => {
			this.before ??= script;
			return change(script);
		});
	}
	done(change: (script: NodeScript) => NodeScript): void {
		this.show(change);
		this.close();
	}
	cancel(): void {
		const { before } = this;
		if (!before) return;
		this.target.edit(() => before);
		this.close();
	}
	private close(): void {
		this.before = null;
		this.target.end();
	}
}
