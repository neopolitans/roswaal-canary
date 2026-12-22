/**
 * A setting chosen from a few values on a slider: the field Properties'
 * sliders draw (num-field), filled to the chosen stop, with a mark at each.
 * A click or a drag lands on the nearest stop; the arrow keys step, Home and
 * End go to the ends. For a choice whose values are an order -- Live Sync's
 * pause, 0.5 s to 5 s -- where buttons would hide that they are one.
 */

import { useRef, useState } from "react";
import { cx } from "./cx.js";

/** The most stops drawn each with a mark. */
const MOST_MARKS = 24;

export interface Stop<T> {
	value: T;
	/** What the field says at this stop: "0.8 s". */
	text: string;
}

/** The stop nearest `x` across a field `width` wide: the stops evenly spaced, the first at the left. */
export function stopAt(x: number, width: number, count: number): number {
	if (count <= 1 || width <= 0) return 0;
	return Math.min(count - 1, Math.max(0, Math.round((x / width) * (count - 1))));
}

export function StepSlider<T>({
	label,
	stops,
	value,
	disabled,
	onChange,
}: {
	label: string;
	stops: readonly Stop<T>[];
	value: T;
	disabled?: boolean;
	onChange: (value: T) => void;
}) {
	const field = useRef<HTMLDivElement>(null);
	/** The stop under a drag, shown before it is let go. */
	const [dragged, setDragged] = useState<number | null>(null);
	const chosen = Math.max(
		0,
		stops.findIndex((s) => s.value === value),
	);
	const at = dragged ?? chosen;
	const fill = stops.length > 1 ? at / (stops.length - 1) : 1;
	const pick = (k: number) => {
		const to = stops[Math.min(stops.length - 1, Math.max(0, k))];
		if (to && to.value !== value) onChange(to.value);
	};
	const under = (clientX: number) => {
		const r = field.current?.getBoundingClientRect();
		return r ? stopAt(clientX - r.left, r.width, stops.length) : chosen;
	};

	return (
		<div
			ref={field}
			className={cx(
				"num-field",
				"step-slider",
				fill <= 0 && "num-field-empty",
				fill >= 1 && "num-field-full",
			)}
			style={{ "--num-f": String(fill) } as React.CSSProperties}
			tabIndex={disabled ? -1 : 0}
			role="slider"
			aria-label={label}
			aria-disabled={disabled || undefined}
			aria-valuemin={0}
			aria-valuemax={stops.length - 1}
			aria-valuenow={at}
			aria-valuetext={stops[at]?.text}
			title={`${label}: ${stops.map((s) => s.text).join(", ")}`}
			onPointerDown={(e) => {
				if (disabled || e.button !== 0) return;
				e.preventDefault();
				e.currentTarget.focus({ preventScroll: true });
				try {
					e.currentTarget.setPointerCapture(e.pointerId);
				} catch {
					// A pointer the page no longer has: the click still lands.
				}
				setDragged(under(e.clientX));
			}}
			onPointerMove={(e) => {
				if (dragged === null) return;
				setDragged(under(e.clientX));
			}}
			onPointerUp={(e) => {
				if (dragged === null) return;
				const k = under(e.clientX);
				setDragged(null);
				pick(k);
			}}
			onPointerCancel={() => setDragged(null)}
			onKeyDown={(e) => {
				if (disabled) return;
				const k =
					e.key === "ArrowRight" || e.key === "ArrowUp"
						? chosen + 1
						: e.key === "ArrowLeft" || e.key === "ArrowDown"
							? chosen - 1
							: e.key === "Home"
								? 0
								: e.key === "End"
									? stops.length - 1
									: null;
				if (k === null) return;
				e.preventDefault();
				e.stopPropagation();
				pick(k);
			}}
		>
			<span className="num-field-fill" />
			{stops.map((s, k) =>
				// Many stops, a mark at the chosen one alone: a hundred would be a line.
				stops.length > MOST_MARKS && k !== at ? null : (
					<span
						key={s.text}
						className={cx("step-slider-mark", k === at && "on")}
						style={{
							left: `calc(6px + ${stops.length > 1 ? k / (stops.length - 1) : 0.5} * (100% - 12px))`,
						}}
						aria-hidden="true"
					/>
				),
			)}
			<span className="num-field-text">{stops[at]?.text}</span>
		</div>
	);
}
