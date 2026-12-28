/** The rows of the small panels: a name at the left, and at the right what it is set to. */

import type { ReactNode } from "react";
import { NumberSlider } from "../../../../app/NumberSlider.jsx";
import { restDecimals } from "../../../../app/sliderRange.js";
import { said, type Unit } from "./settings.js";

export interface SettingRowProps {
	label: string;
	/** What a slider spans, and what may be typed. */
	min: number;
	max: number;
	step: number;
	limits: readonly [number, number, ...number[]];
	unit: Unit;
	value: number;
	/** What is shown of it, where that is not the number. */
	words?: string;
	disabled?: boolean;
	onChange: (v: number) => void;
	/** The hand has let go of it. */
	onEnd: () => void;
}

export function SettingRow(props: SettingRowProps) {
	const { label, min, max, step, limits, unit, value, words, disabled, onChange, onEnd } = props;
	const range = { min, max, soft: limits[0] < min || limits[1] > max };
	return (
		<div className="shapes-number">
			<span className="shapes-name">{label}</span>
			<NumberSlider
				label={label}
				range={range}
				value={value}
				whole={step >= 1}
				percent={unit === "%"}
				unit={unit}
				limits={[limits[0], limits[1]]}
				disabled={disabled}
				said={(v, decimals) =>
					words ??
					(decimals === undefined || unit === "%"
						? said(v, unit)
						: `${v.toFixed(Math.min(decimals, restDecimals(range) + 1))}${unit === "°" ? unit : ""}`)
				}
				onChange={onChange}
				onEnd={onEnd}
			/>
		</div>
	);
}

/** Rows that are of one thing, under its name. */
export const SettingGroup = ({ name, children }: { name: string; children: ReactNode }) => (
	<section className="shapes-group" aria-label={name}>
		<h3>{name}</h3>
		{children}
	</section>
);

/** One that is on or off. */
export const TickRow = ({
	label,
	on,
	set,
}: {
	label: string;
	on: boolean;
	set: (on: boolean) => void;
}) => (
	<label className="shapes-tick shapes-tick--row">
		<span className="shapes-name">{label}</span>
		<input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} />
	</label>
);
