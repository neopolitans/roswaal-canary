/**
 * A size in the row, in a card, or standing at the edge of the view: each the
 * same slider (`NumberSlider.tsx`). And the chip of what is in hand, dragged for
 * its size.
 */

import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { cx } from "../../../../app/cx.js";
import { Icon, type IconName } from "../../../../app/icons.jsx";
import { NumberSlider } from "../../../../app/NumberSlider.jsx";
import { type Readout, SliderReadout } from "../../../../app/SliderField.jsx";
import {
	fineWords,
	gestureOf,
	readoutBy,
	type Scrub,
	scrubStep,
	startScrub,
} from "../../../../app/scrub.js";
import type { SliderRange } from "../../../../app/sliderRange.js";
import { askHand, HOLDS } from "./handAsks.js";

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

/** In words; `decimals`, while it is dragged, so that it does not jump about. */
export const sizeSaid = (
	{ percent, unit }: Pick<SizeOf, "percent" | "unit">,
	v: number,
	decimals?: number,
): string =>
	percent
		? `${(v * 100).toFixed(Math.max(0, (decimals ?? 2) - 2))}%`
		: `${decimals === undefined ? Math.round(v * 100) / 100 : v.toFixed(decimals)} ${unit}`;

/** Per cents go evenly, and sizes by how many times larger. */
export const rangeOf = ({ range: [min, max], percent }: SizeOf): SliderRange => ({
	min,
	max,
	soft: false,
	times: !percent,
});
export const isWhole = ({ unit }: SizeOf): boolean => unit === "pixels";

/** How far a drag on the chip goes for the whole range, in pixels. */
export const LONG = 320;

/** Drags `size` with what the handlers are put on; `pressed`: a press that was no drag. Held still, it is for the ring. */
export function useSizeDrag(size: SizeOf, pressed: () => void) {
	const drag = useRef<{ id: number; x: number; y: number; last: number; by: Scrub } | null>(null);
	const [readout, setReadout] = useState<Readout | null>(null);
	const holds = useRef<ReturnType<typeof setTimeout>>(undefined);
	useEffect(() => () => clearTimeout(holds.current), []);
	const range = rangeOf(size);
	const end = (e: PointerEvent, let_: boolean) => {
		clearTimeout(holds.current);
		const { current: now } = drag;
		if (now?.id !== e.pointerId) return;
		drag.current = null;
		setReadout(null);
		if (readout) size.onEnd();
		else if (let_) pressed();
	};
	const on = {
		onPointerDown: (e: PointerEvent<HTMLElement>) => {
			if (size.disabled || e.button !== 0 || drag.current) return;
			const { top, bottom } = e.currentTarget.getBoundingClientRect();
			// A chip with no size in hand is still pressed.
			const by = startScrub(
				range,
				size.value ?? range.min,
				{ width: LONG, trackY: (top + bottom) / 2 },
				e.pointerType !== "mouse",
				isWhole(size),
			);
			drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, last: e.clientX, by };
			const { currentTarget: chip, pointerId: id, clientX: x, clientY: y } = e;
			chip.setPointerCapture(id);
			holds.current = setTimeout(() => {
				drag.current = null;
				if (chip.hasPointerCapture(id)) chip.releasePointerCapture(id);
				askHand({ what: "ring", held: { id, x, y } });
			}, HOLDS);
		},
		onPointerMove: (e: PointerEvent<HTMLElement>) => {
			const { current: now } = drag;
			if (now?.id !== e.pointerId || size.value === null) return;
			if (Math.hypot(e.clientX - now.x, e.clientY - now.y) > 6) clearTimeout(holds.current);
			if (!readout && gestureOf(e.clientX - now.x, e.clientY - now.y, now.by.finger) !== "scrub")
				return;
			const step = scrubStep(now.by, range, {
				dx: e.clientX - now.last,
				y: e.clientY,
				shift: e.shiftKey,
				ctrl: e.ctrlKey || e.metaKey,
			});
			now.last = e.clientX;
			now.by.raw = step.raw;
			const box = e.currentTarget.getBoundingClientRect();
			setReadout({
				value: sizeSaid(size, step.value, step.decimals),
				fine: fineWords(step.speed),
				...readoutBy(box, { width: 150, height: 86 }, false, window.innerWidth),
			});
			if (step.value !== size.value) size.onChange(step.value);
		},
		onPointerUp: (e: PointerEvent) => end(e, true),
		onPointerCancel: (e: PointerEvent) => end(e, false),
	};
	const said: ReactNode = readout && <SliderReadout label={size.label} at={readout} />;
	return { on, said };
}

/** What the slider is told of a size. */
const sliderOf = (size: SizeOf) => ({
	...size,
	range: rangeOf(size),
	whole: isWhole(size),
	said: (v: number, decimals?: number) => sizeSaid(size, v, decimals),
});

export function SizeNumber({ keys, ...size }: SizeOf & { keys: string }) {
	const none = size.value === null || size.disabled;
	return (
		<span className={cx("vp-chip vp-num", none && "none")}>
			<span className="vp-num-name">{size.label}</span>
			<NumberSlider {...sliderOf(size)} keys={keys} />
		</span>
	);
}

export interface TallSize extends SizeOf {
	/** What it is, at its foot. */
	icon: IconName;
}

/** The same field on the shelf: what it is, by its glyph, and the field beside it. */
export function SizeFlat({ icon, finger, ...size }: TallSize & { finger: boolean }) {
	const said = (v: number, decimals?: number) => sizeSaid(size, v, decimals).replace(/ .*/, "");
	return (
		<span className={cx("vp-flat-size", finger && "vp-flat-size--finger")} data-name={size.label}>
			<Icon name={icon} size={16} />
			<NumberSlider {...sliderOf(size)} said={said} />
		</span>
	);
}

/** The same field stood on its end, at the edge of the view: its number at its head. */
export function SizeTall({ icon, ...size }: TallSize) {
	const said = (v: number, decimals?: number) => sizeSaid(size, v, decimals).replace(/ .*/, "");
	return (
		<div className="vp-tall">
			<NumberSlider {...sliderOf(size)} said={said} up={icon} />
			<span className="vp-side-name" aria-hidden="true">
				{size.label}
			</span>
		</div>
	);
}
