/**
 * A number as the slider Roswaal has everywhere, the filled field of
 * Properties (`SliderField`), for one that is the page's own and not a
 * place's: a size in hand, a canvas's zoom. It is heard as it moves, and typed
 * over in its place.
 */

import { useEffect, useRef, useState } from "react";
import type { IconName } from "./icons.jsx";
import { SliderField } from "./SliderField.jsx";
import type { SliderRange } from "./sliderRange.js";

/** Presses of its arrows this close together are one step to undo. */
const RUN_MS = 400;
/** A size goes from fine to very wide: over a short field in the row it would leap. */
const LONG = 160;

/** What was typed, held to `least` and `most`; null for no number, and for none of a size. */
export function typedNumber(text: string, [least, most]: readonly [number, number]): number | null {
	const v = Number.parseFloat(text.replace(",", "."));
	if (!Number.isFinite(v) || (v <= 0 && least > 0)) return null;
	return Math.min(most, Math.max(least, Math.round(v * 1000) / 1000));
}

export interface NumberSliderProps {
	label: string;
	range: SliderRange;
	/** Null where what is in hand has none. */
	value: number | null;
	whole?: boolean;
	/** The value in words, to so many decimals while it is dragged. */
	said: (value: number, decimals?: number) => string;
	/** What may be typed, where that is more than the slider spans. */
	limits?: readonly [number, number];
	/** Per cent: typed in hundreds. */
	percent?: boolean;
	unit?: string;
	disabled?: boolean;
	keys?: string;
	/** Stood on its end, with what it is as a glyph at its foot where it has one; typed beside it. */
	up?: IconName | true;
	onChange: (v: number) => void;
	/** The hand has let go, or it was typed. */
	onEnd: () => void;
}

export function NumberSlider(props: NumberSliderProps) {
	const { label, range, value, whole = false, said, percent, unit, disabled, keys, up } = props;
	const { limits = [range.min, range.max], onChange, onEnd } = props;
	const [typed, setTyped] = useState<string | null>(null);
	const wasTyped = useRef(false);
	const run = useRef<ReturnType<typeof setTimeout>>(undefined);
	const settle = useRef(onEnd);
	settle.current = onEnd;
	/** The end of a run of arrow presses. */
	const runEnds = () => {
		if (run.current === undefined) return;
		clearTimeout(run.current);
		run.current = undefined;
		settle.current();
	};
	const ends = useRef(runEnds);
	ends.current = runEnds;
	useEffect(() => () => ends.current(), []);

	const by = percent ? 100 : 1;
	const take = () => {
		const v = typed === null ? null : typedNumber(typed, [limits[0] * by, limits[1] * by]);
		wasTyped.current = true;
		setTyped(null);
		if (v === null || v / by === value) return;
		onChange(whole ? Math.round(v) : v / by);
		onEnd();
	};
	const field = (
		// biome-ignore lint/a11y/noStaticElementInteractions: hears the keys of the slider in it.
		<span className="number-slider" onKeyUp={() => runEnds()}>
			<SliderField
				label={label}
				range={range}
				value={value ?? range.min}
				text={value === null ? "–" : said(value)}
				said={said}
				whole={whole}
				disabled={disabled || value === null}
				keys={keys}
				up={up !== undefined}
				glyph={up === true ? undefined : up}
				long={LONG}
				focus={wasTyped.current}
				begin={async () => true}
				onLive={onChange}
				commit={async (v, how) => {
					onChange(v);
					if (how === "drag") return onEnd();
					clearTimeout(run.current);
					run.current = setTimeout(() => ends.current(), RUN_MS);
				}}
				onType={() => value !== null && setTyped(`${Math.round(value * by * 1000) / 1000}`)}
			/>
		</span>
	);
	if (typed === null) return field;
	const input = (
		<input
			className="tb vp-num-typed"
			inputMode={limits[0] < 0 ? "text" : "decimal"}
			enterKeyHint="done"
			autoComplete="off"
			aria-label={[label, percent ? "per cent" : unit].filter(Boolean).join(", in ")}
			value={typed}
			// biome-ignore lint/a11y/noAutofocus: it was pressed to be typed over.
			autoFocus
			onFocus={(e) => e.currentTarget.select()}
			onChange={(e) => setTyped(e.target.value)}
			onBlur={take}
			onKeyDown={(e) => {
				if (e.key === "Enter") e.currentTarget.blur();
				if (e.key === "Escape") {
					wasTyped.current = true;
					setTyped(null);
				}
				e.stopPropagation();
			}}
		/>
	);
	if (!up) return input;
	return (
		<>
			{field}
			<span className="vp-chip vp-num vp-tall-typed">
				<span className="vp-num-name">{label}</span>
				{input}
			</span>
		</>
	);
}
