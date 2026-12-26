/**
 * A gradient's editor: the colours as they will be, and the stops that make
 * them. A press on the bar adds a stop there in the colour it has, and the
 * same press drags it; a stop is dragged along, past its neighbours too; the
 * ends stay at 0 and 1. Its time is typed, its colour picked in Roswaal's
 * colour picker.
 *
 * It takes keypoints and gives keypoints back (`sequenceEditing.tsx`), and
 * knows nothing of where they are kept.
 */

import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";

import type { ColorKeypoint } from "../core/rbx/dom.js";
import { ColourPicker } from "./ColourPicker.jsx";
import { hexOfRgb } from "./colourMath.js";
import { cx } from "./cx.js";
import {
	commonKeys,
	type Editing,
	FINE,
	isModifier,
	KeyRow,
	leaveField,
	NumberField,
	type SequenceEditorProps,
	usePress,
	useSequence,
} from "./sequenceEditing.jsx";
import {
	added,
	addedBeside,
	clamp,
	gradientCss,
	isEnd,
	keyAt,
	moved,
	nearest,
	nextAtSamePlace,
	removed,
	reversed,
	rgbOfKey,
	rounded,
	sameKeys,
	shortNumber,
	spread,
} from "./sequenceMath.js";

/** Ctrl's step along the bar, and an arrow key's. */
const SNAP = 0.05;
const STEP = 0.01;

/** `key` in a colour from 0 to 1: one on the line beside a brighter one may be past it. */
const inRange = ([t, r, g, b, e]: ColorKeypoint): ColorKeypoint => [
	t,
	clamp(r, 0, 1),
	clamp(g, 0, 1),
	clamp(b, 0, 1),
	e,
];

/** The bar and the stops under it, pressed, dragged and keyed: a part of `GradientEditor`. */
function GradientTrack({
	edit,
	onRemove,
	onColour,
}: {
	edit: Editing<ColorKeypoint>;
	/** Deletes the picked stop. */
	onRemove: () => void;
	/** Opens the colour picker on it. */
	onColour: () => void;
}) {
	const { keys, at } = edit;
	const press = usePress();
	const bar = useRef<HTMLDivElement>(null);
	const stops = useRef<HTMLDivElement>(null);
	/** A stop picked from the keyboard takes the focus with it. */
	const focusNext = useRef(false);
	useEffect(() => {
		if (!focusNext.current) return;
		focusNext.current = false;
		stops.current?.querySelectorAll<HTMLElement>(".seq-stop")[at]?.focus();
	}, [at]);

	const down = (e: PointerEvent<HTMLDivElement>) => {
		if (e.button !== 0 || !bar.current) return;
		e.preventDefault();
		leaveField();
		edit.settle();
		const keys = edit.read();
		const box = bar.current.getBoundingClientRect();
		const timeAt = (x: number) => clamp((x - box.left) / box.width, 0, 1);
		const onBar = e.clientY <= box.bottom;
		const finger = e.pointerType !== "mouse";
		const places = keys.map((k) => ({ x: box.left + k[0] * box.width, y: 0 }));
		// A stop's own mark has a finger's room; on the bar, only a press right at it is for it.
		const reach = onBar ? (finger ? 14 : 6) : 24;
		const hit = nearest(places, { x: e.clientX, y: 0 }, reach, at);
		const time = rounded(timeAt(e.clientX), 3);
		const fresh = hit === undefined ? added(keys, inRange(keyAt(keys, time))) : null;
		// Beside every stop and under the bar, or 20 already: nothing to press.
		if (hit === undefined && (!onBar || !fresh)) return;
		const from = fresh ?? { keys, at: hit as number };
		stops.current?.querySelectorAll<HTMLElement>(".seq-stop")[from.at]?.focus({
			preventScroll: true,
		});
		if (fresh) edit.show(fresh);
		else edit.pick(from.at);
		const start = from.keys[from.at];
		let last = { keys: [...from.keys], at: from.at };
		press(e, {
			move: (m) => {
				const far = ((m.clientX - e.clientX) / box.width) * (m.shiftKey ? FINE : 1);
				const t = start[0] + far;
				const to = m.ctrlKey || m.metaKey ? Math.round(t / SNAP) * SNAP : t;
				last = moved(from.keys, from.at, [rounded(to, 3), ...start.slice(1)] as ColorKeypoint);
				edit.show(last);
			},
			up: (was) => {
				if (fresh || was) edit.commit(last);
				// Tapped where another stop is too: that one next.
				else if (from.at === at) edit.pick(nextAtSamePlace(places, at));
			},
			cancel: edit.cancel,
		});
	};

	const pick = (i: number) => {
		focusNext.current = i !== at;
		edit.pick(i);
	};
	const onKey = (e: KeyboardEvent) => {
		if (isModifier(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
		const by =
			e.key === "ArrowRight" || e.key === "ArrowUp"
				? STEP
				: e.key === "ArrowLeft" || e.key === "ArrowDown"
					? -STEP
					: 0;
		if (by !== 0) {
			if (isEnd(keys, at)) return e.preventDefault();
			const t = rounded(keys[at][0] + by * (e.shiftKey ? FINE : 1), 4);
			const next = moved(keys, at, [t, ...keys[at].slice(1)] as ColorKeypoint);
			focusNext.current = next.at !== at;
			edit.nudge(next);
		} else if (e.key === "Enter" || e.key === " ") {
			edit.settle();
			onColour();
		} else {
			edit.settle();
			if (!commonKeys(e, { last: keys.length - 1, at, pick, remove: onRemove })) return;
		}
		e.preventDefault();
	};

	return (
		<div className="seq-track" onPointerDown={down} onContextMenu={(e) => e.preventDefault()}>
			<div
				ref={bar}
				className="seq-bar"
				title={keys.length < 20 ? "Press to add a stop" : undefined}
				style={{ backgroundImage: gradientCss(keys) }}
			/>
			<div ref={stops} className="seq-stops">
				{keys.map((k, i) => (
					<span
						// By place in the list: a stop dragged past another is drawn on, not moved.
						key={i}
						className={cx("seq-stop", i === at && "on", isEnd(keys, i) && "end")}
						style={
							{
								left: `${k[0] * 100}%`,
								"--stop": hexOfRgb(rgbOfKey(k)),
							} as React.CSSProperties
						}
						role="slider"
						tabIndex={0}
						aria-label={`Stop ${i + 1} of ${keys.length}`}
						aria-valuemin={0}
						aria-valuemax={1}
						aria-valuenow={k[0]}
						aria-valuetext={`Time ${shortNumber(k[0])}, colour ${rgbOfKey(k).join(", ")}`}
						onFocus={() => edit.pick(i)}
						onKeyDown={onKey}
						onKeyUp={(e) => !isModifier(e.key) && edit.settle()}
						onBlur={edit.settle}
					/>
				))}
			</div>
		</div>
	);
}

export function GradientEditor(props: SequenceEditorProps<ColorKeypoint>) {
	const { initial, label } = props;
	const edit = useSequence(props);
	const { keys, at } = edit;
	const swatch = useRef<HTMLButtonElement>(null);
	/** The colour the picker opened on, while it is open. */
	const [picking, setPicking] = useState<readonly number[] | null>(null);

	const remove = () => {
		const next = removed(keys, at);
		if (next) edit.commit(next);
	};
	const picked = keys[at];
	const rgb = rgbOfKey(picked);
	const colourTo = (to: readonly number[]) => ({
		keys: keys.map((k, i) =>
			i === at ? ([k[0], to[0] / 255, to[1] / 255, to[2] / 255, k[4]] as ColorKeypoint) : k,
		),
		at,
	});
	return (
		<div className="seq-editor seq-gradient" role="group" aria-label={label}>
			<GradientTrack edit={edit} onRemove={remove} onColour={() => setPicking(rgb)} />

			<KeyRow
				what="Stop"
				keys={keys}
				at={at}
				onPick={edit.pick}
				onAdd={() => {
					const next = addedBeside(keys, at);
					if (next)
						edit.commit({
							...next,
							keys: next.keys.map((k, i) => (i === next.at ? inRange(k) : k)),
						});
				}}
				onDelete={remove}
			/>

			<div className="seq-fields">
				<NumberField
					label="Time"
					name="Time"
					value={picked[0]}
					disabled={isEnd(keys, at)}
					onEnter={(n) =>
						edit.commit(moved(keys, at, [clamp(n, 0, 1), ...picked.slice(1)] as ColorKeypoint))
					}
				/>
				<div className="seq-field">
					<span>Colour</span>
					<button
						ref={swatch}
						type="button"
						className="tb seq-colour"
						title="Pick this stop's colour"
						aria-label={`Colour: ${rgb.join(", ")}`}
						aria-haspopup="dialog"
						aria-expanded={picking !== null}
						onClick={() => setPicking(rgb)}
					>
						<i style={{ background: hexOfRgb(rgb) }} aria-hidden="true" />
						{hexOfRgb(rgb)}
					</button>
				</div>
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
					disabled={keys.length === 2}
					onClick={() => edit.commit({ keys: spread(keys), at })}
				>
					Space evenly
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

			{picking && (
				<ColourPicker
					value={picking}
					label={`Stop ${at + 1}`}
					anchor={swatch.current}
					form="compact"
					onChange={(to) => edit.show(colourTo(to))}
					onCancel={() => {
						setPicking(null);
						edit.cancel();
					}}
					onCommit={(to) => {
						setPicking(null);
						// The colour it opened on is the stop's own, to the last digit.
						if (to.join() === picking.join()) edit.cancel();
						else edit.commit(colourTo(to));
					}}
				/>
			)}
		</div>
	);
}
