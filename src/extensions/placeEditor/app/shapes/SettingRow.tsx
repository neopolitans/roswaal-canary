/** One number of the settings: its name, what it is, typed or read, and a slider. */

import { useState } from "react";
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
	onChange: (v: number) => void;
	/** The hand has let go of it. */
	onEnd: () => void;
}

export function SettingRow(props: SettingRowProps) {
	const { label, min, max, step, limits, unit, value, words, onChange, onEnd } = props;
	const [typed, setTyped] = useState<string | null>(null);
	const by = unit === "%" ? 100 : 1;
	const take = () => {
		const n = Number.parseFloat((typed ?? "").replace(",", "."));
		setTyped(null);
		if (!Number.isFinite(n)) return;
		onChange(Math.min(limits[1], Math.max(limits[0], n / by)));
		onEnd();
	};
	return (
		<div className="shapes-number">
			<span className="shapes-name">{label}</span>
			<input
				className="shapes-typed"
				inputMode="decimal"
				autoComplete="off"
				aria-label={label}
				value={typed ?? words ?? said(value, unit)}
				onFocus={(e) => {
					const field = e.currentTarget;
					setTyped(String(Math.round(value * by * 1000) / 1000));
					requestAnimationFrame(() => field.select());
				}}
				onChange={(e) => setTyped(e.target.value)}
				onBlur={take}
				onKeyDown={(e) => {
					if (e.key === "Enter") e.currentTarget.blur();
				}}
			/>
			<input
				type="range"
				aria-label={`${label}, slider`}
				min={min}
				max={max}
				step={step}
				value={value}
				onChange={(e) => onChange(Number(e.target.value))}
				onPointerUp={onEnd}
				onPointerCancel={onEnd}
				onKeyUp={onEnd}
			/>
		</div>
	);
}
