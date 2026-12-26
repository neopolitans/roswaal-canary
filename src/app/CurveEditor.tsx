/**
 * A number's editor over time: a graph whose points are pressed into place
 * and dragged, past their neighbours too, with the ends staying at 0 and 1.
 * The envelope, how far a value may stray either way, is the band round the
 * line, dragged by the picked point's own handle.
 *
 * The graph shows the values there are with room to spare, or the range
 * typed beside it; that is a way of looking, and changes nothing. What a
 * value may be is `limits`: none is dragged or typed past them, its envelope
 * included, and one that came past them is left as it is until it is moved.
 *
 * It takes keypoints and gives keypoints back (`sequenceEditing.tsx`), and
 * knows nothing of where they are kept.
 */

import { useState } from "react";

import type { NumberKeypoint } from "../core/rbx/dom.js";
import { CurveGraph } from "./CurveGraph.jsx";
import { KeyRow, NumberField, type SequenceEditorProps, useSequence } from "./sequenceEditing.jsx";
import {
	addedBeside,
	type CurveLimits,
	clamp,
	fittedRange,
	flat,
	isEnd,
	mostEnvelope,
	moved,
	removed,
	reversed,
	sameKeys,
	valued,
} from "./sequenceMath.js";

export interface CurveEditorProps extends SequenceEditorProps<NumberKeypoint> {
	limits?: CurveLimits;
}

const NO_LIMITS: CurveLimits = {};

export function CurveEditor(props: CurveEditorProps) {
	const { initial, label, limits = NO_LIMITS, value } = props;
	const edit = useSequence(props);
	const { keys, at } = edit;
	/** The values typed for the graph to show. */
	const [shown, setShown] = useState<[number, number] | null>(null);
	// Fitted to the value, not to the change under way: a graph that moved
	// under the finger would take the point with it.
	const [lo, hi] = shown ?? fittedRange(value, limits);
	const picked = keys[at];
	const room = mostEnvelope(picked[1], limits);

	const remove = () => {
		const next = removed(keys, at);
		if (next) edit.commit(next);
	};
	const negative = limits.min === undefined || limits.min < 0;
	return (
		<div className="seq-editor seq-curve" role="group" aria-label={label}>
			<div className="seq-graph">
				<div className="seq-range">
					<NumberField
						name="Top of the graph"
						value={hi}
						negative={negative}
						onEnter={(n) => n > lo && setShown([lo, n])}
					/>
					<button
						type="button"
						className="tb"
						disabled={shown === null}
						title="Fit the graph to the curve"
						onClick={() => setShown(null)}
					>
						Fit
					</button>
					<NumberField
						name="Bottom of the graph"
						value={lo}
						negative={negative}
						onEnter={(n) => n < hi && setShown([n, hi])}
					/>
				</div>
				<CurveGraph edit={edit} range={[lo, hi]} limits={limits} onRemove={remove} />
			</div>

			<KeyRow
				what="Point"
				keys={keys}
				at={at}
				onPick={edit.pick}
				onAdd={() => {
					const next = addedBeside(keys, at);
					if (next) edit.commit(next);
				}}
				onDelete={remove}
			/>

			<div className="seq-fields">
				<NumberField
					label="Time"
					name="Time"
					value={picked[0]}
					disabled={isEnd(keys, at)}
					onEnter={(n) => edit.commit(moved(keys, at, [clamp(n, 0, 1), picked[1], picked[2]]))}
				/>
				<NumberField
					label="Value"
					name="Value"
					value={picked[1]}
					negative={negative}
					onEnter={(n) => edit.commit(moved(keys, at, valued(picked, n, limits)))}
				/>
				<NumberField
					label="Envelope"
					name="Envelope"
					value={picked[2]}
					disabled={room <= 0 && picked[2] === 0}
					onEnter={(n) => edit.commit(moved(keys, at, [picked[0], picked[1], clamp(n, 0, room)]))}
				/>
			</div>

			<div className="seq-row seq-whole">
				<button
					type="button"
					className="tb"
					onClick={() => edit.commit({ keys: reversed(keys), at: keys.length - 1 - at })}
				>
					Reverse
				</button>
				<button
					type="button"
					className="tb"
					title="One value the whole way: this point's"
					onClick={() => edit.commit({ keys: flat(keys, at), at: 0 })}
				>
					Flat
				</button>
				{initial && (
					<button
						type="button"
						className="tb"
						disabled={sameKeys(keys, initial)}
						onClick={() => edit.commit({ keys: [...initial], at: 0 })}
					>
						Reset
					</button>
				)}
			</div>
		</div>
	);
}
