/** Settings › Workspace › Animation speed: its slider, and a small tile that shows what it comes to. */

import { useEffect, useRef } from "react";
import { COME, MOTION, motionReduced, motionTime, SPEEDS, whenLetGo } from "./motion.js";
import type { Preferences } from "./preferences.js";
import { StepSlider } from "./StepSlider.jsx";
import type { Control } from "./settingsParts.jsx";

const STOPS = SPEEDS.map((value) => ({ value, text: `${value}%` }));

/** One tile that goes across once, each time `speed` is another and nothing is held any more. */
function Sample({ speed }: { speed: number }) {
	const tile = useRef<HTMLSpanElement>(null);
	const was = useRef(speed);
	useEffect(() => {
		if (was.current === speed) return;
		was.current = speed;
		return whenLetGo(() => {
			const el = tile.current;
			const room = el?.parentElement;
			if (!el || !room || motionReduced()) return;
			const from = el.offsetWidth - room.clientWidth;
			el.getAnimations().forEach((one) => {
				one.cancel();
			});
			el.animate([{ transform: `translateX(${from}px)` }, { transform: "none" }], {
				duration: motionTime(MOTION.usual),
				easing: COME,
			});
		});
	}, [speed]);
	return (
		<span className="motion-sample" aria-hidden="true">
			<span ref={tile} />
		</span>
	);
}

export function motionSpeedControl({
	prefs,
	onPrefs,
}: {
	prefs: Preferences;
	onPrefs: (patch: Partial<Preferences>) => void;
}): Control {
	const off = prefs.lessMotion ?? motionReduced();
	return {
		help: off ? "Not while Reduced UX Animations is on." : undefined,
		changed: prefs.motionSpeed !== 100,
		onReset: () => onPrefs({ motionSpeed: 100 }),
		resetTitle: "Reset to 100%",
		control: (
			<span className="motion-speed">
				<Sample speed={prefs.motionSpeed} />
				<StepSlider
					label="Animation speed"
					disabled={off}
					stops={STOPS}
					value={prefs.motionSpeed}
					onChange={(motionSpeed) => onPrefs({ motionSpeed })}
				/>
			</span>
		),
	};
}
