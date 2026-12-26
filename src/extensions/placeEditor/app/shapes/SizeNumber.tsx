/**
 * A size as a number in the row: dragged sideways, pressed to be typed over,
 * or stepped with the arrow keys. What it is now stands over it while it moves.
 */

import {
	type CSSProperties,
	type KeyboardEvent,
	type PointerEvent,
	type ReactNode,
	useRef,
	useState,
} from "react";
import { cx } from "../../../../app/cx.js";
import { Icon, type IconName } from "../../../../app/icons.jsx";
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

/**
 * Drags `size` with what the handlers are put on, across or, `tall`, up;
 * `pressed`: a press that was no drag.
 */
export function useSizeDrag(size: SizeOf, long: number, pressed: () => void, tall = false) {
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
			const from = tall
				? { x: -e.clientY, y: (box.left + box.right) / 2 }
				: { x: e.clientX, y: (box.top + box.bottom) / 2 };
			const by = new SizeDrag(size.value ?? size.range[0], size.range, long, from);
			drag.current = { id: e.pointerId, by };
			e.currentTarget.setPointerCapture(e.pointerId);
		},
		onPointerMove: (e: PointerEvent) => {
			if (drag.current?.id !== e.pointerId || size.value === null) return;
			const { by } = drag.current;
			const v = tall
				? by.move(-e.clientY, e.clientX, e.shiftKey)
				: by.move(e.clientX, e.clientY, e.shiftKey);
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

/** Its number typed over: what the field has, and the keys that step it. */
function useSizeTyped({ value, range, percent, disabled, onChange, onEnd, label, unit }: SizeOf) {
	const [typed, setTyped] = useState<string | null>(null);
	const none = value === null || disabled;
	const type = () => value !== null && setTyped(`${percent ? Math.round(value * 100) : value}`);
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
		onChange(sizeAt((value === null ? 0 : shareOf(value, range)) + by * 0.02, range));
	};
	const field = typed !== null && (
		<input
			className="tb vp-num-typed"
			inputMode="decimal"
			enterKeyHint="done"
			autoComplete="off"
			aria-label={`${label}, in ${percent ? "per cent" : unit}`}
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
	);
	const slider = {
		style: { "--num-f": String(value === null ? 0 : shareOf(value, range)) } as CSSProperties,
		role: "slider",
		tabIndex: none ? -1 : 0,
		"aria-label": label,
		"aria-valuemin": range[0],
		"aria-valuemax": range[1],
		"aria-valuenow": value ?? range[0],
		"aria-valuetext": value === null ? "None" : sizeSaid({ percent, unit }, value),
		"aria-disabled": none,
		onKeyDown: step,
		onKeyUp: (e: KeyboardEvent) => e.key.startsWith("Arrow") && onEnd(),
	} as const;
	return { field, type, slider, none };
}

/** How long the field is, in pixels: a drag over it is the whole range. */
const LONG = 160;

export function SizeNumber({ keys, ...size }: SizeOf & { keys: string }) {
	const { label, value } = size;
	const { field, type, slider, none } = useSizeTyped(size);
	const { on, bubble, held } = useSizeDrag(size, LONG, type);
	return (
		<span className={cx("vp-chip vp-num", none && "none")}>
			<span className="vp-num-name">{label}</span>
			{field || (
				<span
					className={cx("num-field", held && "num-field-dragging")}
					title={`${label}: drag, or press to type${keys && ` (${keys})`}`}
					{...slider}
					{...on}
				>
					<span className="num-field-fill" />
					<span className="num-field-text">{value === null ? "–" : sizeSaid(size, value)}</span>
				</span>
			)}
			{bubble}
		</span>
	);
}

export interface TallSize extends SizeOf {
	/** What it is, as a glyph over its track. */
	icon: IconName;
}

/** The same, standing at the edge of the view: a slim track under its glyph. What takes the hand is wider than it. */
export function SizeTall(size: TallSize) {
	const { icon, label, value, percent } = size;
	const { field, type, slider, none } = useSizeTyped(size);
	const { on, bubble, held } = useSizeDrag(size, 190, type, true);
	return (
		<div className={cx("vp-tall", held && "held", none && "none")}>
			<div
				className="vp-tall-slide"
				data-name={label}
				title={`${label}: drag, further away for finer, or press to type`}
				{...slider}
				aria-orientation="vertical"
				{...on}
			>
				<Icon name={icon} size={18} />
				<span className="vp-tall-track">
					<i />
					<b />
				</span>
				<span className="vp-tall-said">
					{value === null ? "–" : percent ? Math.round(value * 100) : value}
				</span>
			</div>
			{field && (
				<span className="vp-chip vp-num vp-tall-typed">
					<span className="vp-num-name">{label}</span>
					{field}
				</span>
			)}
			{bubble}
		</div>
	);
}
