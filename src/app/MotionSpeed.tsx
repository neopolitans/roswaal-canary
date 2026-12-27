/** Settings › Appearance › Motion › Animation speed and Overshoot: their sliders, and a small tile that shows what each comes to. */

import { useEffect, useRef } from "react";
import { clicksInto, motionReduced, OVERSHOOT, OVERSHOOTS, SPEEDS, whenLetGo } from "./motion.js";
import { DEFAULTS, type Preferences } from "./preferences.js";
import { StepSlider } from "./StepSlider.jsx";
import type { Control } from "./settingsParts.jsx";

const stops = (all: readonly number[]) => all.map((value) => ({ value, text: `${value}%` }));

/** Each with its name, what it goes through, and what it is until it is changed. */
const SLIDERS = {
	motionSpeed: { label: "Animation speed", stops: stops(SPEEDS), first: DEFAULTS.motionSpeed },
	overshoot: { label: "Overshoot", stops: stops(OVERSHOOTS), first: OVERSHOOT },
} as const;

/** How far the tile goes, in pixels: `.motion-sample` (theme.css) is so wide. */
const SAMPLE = 34;

/** One tile that goes across once and clicks in, each time `at` is another and nothing is held any more. */
function Sample({ at }: { at: number }) {
	const tile = useRef<HTMLSpanElement>(null);
	const was = useRef(at);
	useEffect(() => {
		if (was.current === at) return;
		was.current = at;
		return whenLetGo(() => {
			const el = tile.current;
			if (el && !motionReduced()) clicksInto(el, SAMPLE);
		});
	}, [at]);
	return (
		<span className="motion-sample" aria-hidden="true">
			<span ref={tile} />
		</span>
	);
}

/** The slider of `which`, greyed while there is nothing for it to change. */
export function motionControl(
	which: keyof typeof SLIDERS,
	{ prefs, onPrefs }: { prefs: Preferences; onPrefs: (patch: Partial<Preferences>) => void },
): Control {
	const off = prefs.lessMotion ?? motionReduced();
	const { label, stops, first } = SLIDERS[which];
	return {
		help: off ? "Not while Reduced UX Animations is on." : undefined,
		changed: prefs[which] !== first,
		onReset: () => onPrefs({ [which]: first }),
		resetTitle: `Reset to ${first}%`,
		control: (
			<span className="motion-speed">
				<Sample at={prefs[which]} />
				<StepSlider
					label={label}
					disabled={off}
					stops={stops}
					value={prefs[which]}
					onChange={(to) => onPrefs({ [which]: to })}
				/>
			</span>
		),
	};
}
