/**
 * A size as a number in the row: dragged sideways, pressed to be typed over,
 * or stepped with the arrow keys. What it is now stands over it while it moves.
 */

import { type KeyboardEvent, type PointerEvent, type ReactNode, useRef, useState } from "react";
import { cx } from "../../../../app/cx.js";
import { SizeDrag, sizeTyped } from "./sizeDrag.js";
import { shareOf, sizeAt } from "./sizes.js";

export interface SizeOf {
	label: string;
	/** Null where what is in hand has none. */
	value: number | null;
	range: readonly [number, number];
	unit: string;
	/** Per cent of the most there is, and not a size. */
	percent?: boolean;
	disabled?: boolean;
	onChange: (v: number) => void;
	/** The hand has let go, or it was typed. */
	onEnd: () => void;
}

export const sizeSaid = ({ percent, unit }: Pick<SizeOf, "percent" | "unit">, v: number): string =>
	percent ? `${Math.round(v * 100)}%` : `${v} ${unit}`;

/** Drags `size` with what the handlers are put on; `pressed`: a press that was no drag. */
export function useSizeDrag(size: SizeOf, long: number, pressed: () => void) {
	const drag = useRef<{ id: number; by: SizeDrag } | null>(null);
	const [held, setHeld] = useState<{ fine: boolean } | null>(null);
	const end = (e: PointerEvent, let_: boolean) => {
		const { current: now } = drag;
		if (now?.id !== e.pointerId) return;
		drag.current = null;
		setHeld(null);
		if (now.by.moved) size.onEnd();
		else if (let_) pressed();
	};
	const on = {
		onPointerDown: (e: PointerEvent<HTMLElement>) => {
			if (size.disabled || e.button !== 0 || drag.current) return;
			if ((e.target as Element).closest("input")) return;
			const box = e.currentTarget.getBoundingClientRect();
			// A chip with no size in hand is still pressed.
			const by = new SizeDrag(size.value ?? size.range[0], size.range, long, {
				x: e.clientX,
				y: (box.top + box.bottom) / 2,
			});
			drag.current = { id: e.pointerId, by };
			e.currentTarget.setPointerCapture(e.pointerId);
		},
		onPointerMove: (e: PointerEvent) => {
			if (drag.current?.id !== e.pointerId || size.value === null) return;
			const { by } = drag.current;
			const v = by.move(e.clientX, e.clientY, e.shiftKey);
			if (v === null) return;
			if (held?.fine !== by.fine) setHeld({ fine: by.fine });
			if (v !== size.value) size.onChange(v);
		},
		onPointerUp: (e: PointerEvent) => end(e, true),
		onPointerCancel: (e: PointerEvent) => end(e, false),
	};
	const bubble: ReactNode = held && size.value !== null && (
		<output className="vp-size-said">
			<small>
				{size.label}
				{held.fine && " · fine"}
			</small>
			<b>{sizeSaid(size, size.value)}</b>
		</output>
	);
	return { on, bubble, held: held !== null };
}

/** How long the field is, in pixels: a drag over it is the whole range. */
const LONG = 160;

export function SizeNumber({ keys, ...size }: SizeOf & { keys: string }) {
	const { label, value, range, percent, disabled, onChange, onEnd } = size;
	const [typed, setTyped] = useState<string | null>(null);
	const type = () => value !== null && setTyped(`${percent ? Math.round(value * 100) : value}`);
	const { on, bubble, held } = useSizeDrag(size, LONG, type);
	const share = value === null ? 0 : shareOf(value, range);
	const none = value === null || disabled;
	const take = () => {
		const k = percent ? 100 : 1;
		const v = typed === null ? null : sizeTyped(typed, [range[0] * k, range[1] * k]);
		setTyped(null);
		if (v === null || v / k === value) return;
		onChange(v / k);
		onEnd();
	};
	const step = (e: KeyboardEvent) => {
		if (e.key === "Enter" && !none) {
			e.preventDefault();
			e.stopPropagation();
			return type();
		}
		const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
		if (!by || none) return;
		e.preventDefault();
		e.stopPropagation();
		onChange(sizeAt(share + by * 0.02, range));
	};
	return (
		<span className={cx("vp-chip vp-num", none && "none")}>
			<span className="vp-num-name">{label}</span>
			{typed === null ? (
				<span
					className={cx("num-field", held && "num-field-dragging")}
					style={{ "--num-f": String(share) } as React.CSSProperties}
					role="slider"
					tabIndex={none ? -1 : 0}
					aria-label={label}
					aria-valuemin={range[0]}
					aria-valuemax={range[1]}
					aria-valuenow={value ?? range[0]}
					aria-valuetext={value === null ? "None" : sizeSaid(size, value)}
					aria-disabled={none}
					title={`${label}: drag, or press to type (${keys})`}
					{...on}
					onKeyDown={step}
					onKeyUp={(e) => e.key.startsWith("Arrow") && onEnd()}
				>
					<span className="num-field-fill" />
					<span className="num-field-text">{value === null ? "–" : sizeSaid(size, value)}</span>
				</span>
			) : (
				<input
					className="tb vp-num-typed"
					inputMode="decimal"
					autoComplete="off"
					aria-label={`${label}, in ${percent ? "per cent" : size.unit}`}
					value={typed}
					// biome-ignore lint/a11y/noAutofocus: it was pressed to be typed over.
					autoFocus
					onFocus={(e) => e.currentTarget.select()}
					onChange={(e) => setTyped(e.target.value)}
					onBlur={take}
					onKeyDown={(e) => {
						if (e.key === "Enter") e.currentTarget.blur();
						if (e.key === "Escape") setTyped(null);
						e.stopPropagation();
					}}
				/>
			)}
			{bubble}
		</span>
	);
}
