/**
 * The two sliders at the edge by the hand that does not draw: how wide the
 * line is and how thick, each drawn at its size in the view while it moves;
 * under them Undo and Redo, and View, for a pen with no key by it.
 */

import { type KeyboardEvent, type PointerEvent, useRef, useState } from "react";
import { hint } from "../../../../app/actions/keys.js";
import { SCULPT } from "../../../../app/actions/sculpt.js";
import { cx } from "../../../../app/cx.js";
import { Icon } from "../../../../app/icons.jsx";
import { KeyMark } from "./alone.jsx";
import { keyFor } from "./gestures.js";
import { RUBBERS } from "./rubHand.js";
import type { ShapesSession, ShapesState } from "./session.js";
import { ACROSS, shareOf, sizeAt, THICKS, WIDTHS } from "./sizes.js";

export function SideSliders({ session, state }: { session: ShapesSession; state: ShapesState }) {
	const { wide, thick, making, looking, shapes, pick } = state;
	const rings = shapes[pick]?.type === "rings";
	const rubs = state.tool === "rub";
	return (
		<div className="shapes-side" role="group" aria-label="The size in hand, and undo">
			{rubs && (
				<SizeSlider
					label="Size"
					value={state.rubber.size}
					range={RUBBERS}
					unit=" pixels"
					disabled={making}
					onChange={(size) => session.setRubber({ size })}
					onEnd={() => undefined}
				/>
			)}
			{!rubs && (
				<>
					<SizeSlider
						label="Width"
						value={wide}
						range={rings ? ACROSS : WIDTHS}
						disabled={making}
						onChange={(v) => session.setWide(v)}
						onEnd={() => session.sizeSet()}
					/>
					<SizeSlider
						label="Thickness"
						value={thick}
						range={THICKS}
						disabled={making}
						onChange={(v) => session.setThick(v)}
						onEnd={() => session.sizeSet()}
					/>
				</>
			)}
			{(
				[
					["undo", "Undo", "Undo (Ctrl+Z, or two fingers)", state.canUndo],
					["redo", "Redo", "Redo (Ctrl+Y, or three fingers)", state.canRedo],
				] as const
			).map(([which, label, title, can]) => (
				<button
					key={which}
					type="button"
					className="shapes-step"
					title={title}
					aria-label={label}
					disabled={making || !can}
					onClick={() => session.step(which)}
				>
					<Icon name={which} size={24} />
				</button>
			))}
			<button
				type="button"
				className={cx("shapes-step", looking && "on")}
				title={hint("Every drag turns the view, until pressed again", SCULPT.look)}
				aria-label="View"
				aria-pressed={looking}
				disabled={making}
				onClick={() => session.look(!looking)}
			>
				<Icon name="instance" size={24} />
				<KeyMark keys={keyFor("look")} />
			</button>
		</div>
	);
}

/** `shown`: how its value is written, where it is not in studs. */
export function SizeSlider({
	label,
	value,
	range,
	shown = String,
	unit = " studs",
	disabled,
	onChange,
	onEnd,
}: {
	label: string;
	/** Null where what is in hand has none. */
	value: number | null;
	range: readonly [number, number];
	shown?: (v: number) => string;
	unit?: string;
	disabled: boolean;
	onChange: (v: number) => void;
	onEnd: () => void;
}) {
	const [held, setHeld] = useState(false);
	/** How far the press was from the thumb: a slider pressed beside it does not leap. */
	const off = useRef(0);
	const track = useRef<HTMLDivElement>(null);
	const none = value === null || disabled;
	const share = value === null ? 0 : shareOf(value, range);
	const at = (e: PointerEvent) => {
		const box = track.current?.getBoundingClientRect();
		return box ? 1 - (e.clientY - box.top) / box.height : 0;
	};
	const end = () => {
		if (!held) return;
		setHeld(false);
		onEnd();
	};
	return (
		<div
			className={cx("shapes-size", held && "held")}
			role="slider"
			tabIndex={none ? -1 : 0}
			aria-label={label}
			aria-orientation="vertical"
			aria-valuemin={range[0]}
			aria-valuemax={range[1]}
			aria-valuenow={value ?? range[0]}
			aria-valuetext={value === null ? "None" : `${shown(value)}${unit}`}
			aria-disabled={none}
			title={label}
			onPointerDown={(e) => {
				if (none || e.button !== 0) return;
				e.preventDefault();
				e.currentTarget.setPointerCapture(e.pointerId);
				off.current = share - at(e);
				setHeld(true);
				onChange(value);
			}}
			onPointerMove={(e) => {
				if (held) onChange(sizeAt(at(e) + off.current, range));
			}}
			onPointerUp={end}
			onPointerCancel={end}
			onKeyDown={(e: KeyboardEvent) => {
				const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
				if (!by || none) return;
				e.preventDefault();
				e.stopPropagation();
				onChange(sizeAt(share + by * 0.02, range));
			}}
			onKeyUp={onEnd}
		>
			<div className="shapes-track" ref={track}>
				<i style={{ height: `${share * 100}%` }} />
				<b style={{ bottom: `${share * 100}%` }} />
			</div>
			<span>{value === null ? "–" : shown(value)}</span>
			{held && (
				<output>
					{label} {value !== null && shown(value)}
				</output>
			)}
		</div>
	);
}
