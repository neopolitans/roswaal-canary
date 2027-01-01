/** What a size in hand is, in a bar or at the hand, and how it is said. */

import type { SliderRange } from "../../../../app/sliderRange.js";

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
