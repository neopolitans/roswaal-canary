/** Settings › Editing places: where Sculpt's and Sketch's tools stand, and which hand draws. The bars' own ⋯ has the same two. */

import { cx } from "../../../app/cx.js";
import { useNextLayout } from "../../../app/nextLayout.js";
import { Row } from "../../../app/settingsParts.jsx";
import { HANDS, TOOLS_AT, useHand, useToolsAt } from "../app/shapes/modeForm.js";
import { DRAWING } from "./drawingWords.js";
import { TouchControlsRow } from "./TouchControls.jsx";

function Ways<T extends string>({
	label,
	ways,
	now,
	set,
}: {
	label: string;
	ways: readonly (readonly [T, string])[];
	now: T;
	set: (to: T) => void;
}) {
	return (
		<div className="segmented drawing-ways" role="radiogroup" aria-label={label}>
			{ways.map(([id, name]) => (
				<button
					key={id}
					type="button"
					role="radio"
					aria-checked={id === now}
					className={cx(id === now && "on")}
					onClick={() => set(id)}
				>
					{name}
				</button>
			))}
		</div>
	);
}

function DrawingToolsRows() {
	const [at, setAt] = useToolsAt();
	const [hand, setHand] = useHand();
	if (!useNextLayout()) return null;
	return (
		<>
			<Row
				label={DRAWING.drawingTools.title}
				setting="drawingTools"
				help={DRAWING.drawingTools.help}
				words={DRAWING.drawingTools.words}
			>
				<Ways label={DRAWING.drawingTools.title} ways={TOOLS_AT} now={at} set={setAt} />
			</Row>
			<Row
				label={DRAWING.drawingHand.title}
				setting="drawingHand"
				help={DRAWING.drawingHand.help}
				words={DRAWING.drawingHand.words}
			>
				<Ways label={DRAWING.drawingHand.title} ways={HANDS} now={hand} set={setHand} />
			</Row>
		</>
	);
}

/** What the page has of the place editor's own, besides what is declared. */
export function PlaceEditingRows({ onClose }: { onClose: () => void }) {
	return (
		<>
			<DrawingToolsRows />
			<TouchControlsRow onClose={onClose} />
		</>
	);
}
