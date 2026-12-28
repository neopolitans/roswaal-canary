/** The Stabiliser at the Desk: Off, 1 to 15 and S1 to S5, all to be seen at once, for the hand that drew last. */

import { type KeyboardEvent, useEffect, useRef } from "react";
import { cx } from "../../../../app/cx.js";
import { MenuSurface } from "../../../../app/Menu.jsx";
import type { MenuAnchor } from "../../../../app/menuPlace.js";
import { STEADY_MOST, steadySaid } from "../../../../core/sketches/steady.js";
import { handName } from "../shapes/PencilFields.jsx";
import type { HandKind } from "../shapes/pen.js";

/** How many are beside each other. */
const ACROSS = 5;
/** Off has a line of its own, and what is under it begins at 1. */
const placeOf = (level: number): readonly [row: number, column: number] =>
	level === 0 ? [0, 0] : [Math.ceil(level / ACROSS), (level - 1) % ACROSS];
/** Where a key goes from `level`; null for one that goes nowhere. */
export function steadyKey(key: string, level: number): number | null {
	const [row, column] = placeOf(level);
	switch (key) {
		case "ArrowRight":
			return level === STEADY_MOST ? 0 : level + 1;
		case "ArrowLeft":
			return level === 0 ? STEADY_MOST : level - 1;
		case "ArrowDown":
			return row === 0 ? 1 : level + ACROSS > STEADY_MOST ? 0 : level + ACROSS;
		case "ArrowUp":
			return row === 0 ? STEADY_MOST - ACROSS + 1 + column : row === 1 ? 0 : level - ACROSS;
		case "Home":
			return 0;
		case "End":
			return STEADY_MOST;
		default:
			return null;
	}
}

const LEVELS = Array.from({ length: STEADY_MOST + 1 }, (_, level) => level);

export function SteadyMenu({
	at,
	level,
	hand,
	onTake,
	onClose,
}: {
	at: MenuAnchor;
	level: number;
	hand: HandKind;
	onTake: (level: number) => void;
	onClose: () => void;
}) {
	const all = useRef<HTMLDivElement>(null);
	const focus = (to: number) =>
		all.current
			?.querySelector<HTMLElement>(`[data-level="${to}"]`)
			?.focus({ preventScroll: false });
	// The one there is has the keyboard first, and is where that goes on from.
	// biome-ignore lint/correctness/useExhaustiveDependencies: as it opens, and not as another is taken.
	useEffect(() => focus(level), []);
	const onKeyDown = (e: KeyboardEvent) => {
		if (e.key === "Tab") return onClose();
		const from = Number((document.activeElement as HTMLElement | null)?.dataset.level ?? level);
		const to = steadyKey(e.key, from);
		if (to === null) return;
		e.preventDefault();
		focus(to);
	};
	return (
		<MenuSurface
			at={at}
			label={`Stabiliser, ${handName(hand)}`}
			className="steady-menu"
			onClose={onClose}
			onKeyDown={onKeyDown}
		>
			<div className="steady-head" aria-hidden="true">
				<b>Stabiliser</b>
				<span>{handName(hand)}</span>
			</div>
			<div ref={all} className="steady-all">
				{LEVELS.map((one) => (
					<button
						key={one}
						type="button"
						role="menuitemradio"
						aria-checked={one === level}
						data-level={one}
						tabIndex={-1}
						className={cx("steady-one", one === level && "on", one === 0 && "steady-off")}
						onClick={() => {
							onTake(one);
							onClose();
						}}
					>
						{steadySaid(one)}
					</button>
				))}
			</div>
		</MenuSurface>
	);
}
