/**
 * The key of the menu round the pointer. As it comes it is Space, which held
 * turns the view with a drag: tapped, or held with the view unmoved and nothing
 * pressed meanwhile, it is for the menu.
 */

import { useEffect } from "react";
import { asks } from "../../../../app/actions/keys.js";
import { PLACE_MORE } from "../../../../app/actions/more.js";
import { SpaceTap } from "../../../../app/actions/open.js";
import { isKeyed, isSpace, TYPED, viewMoves } from "../../../../app/heldView.js";
import { useShowing } from "../../../../app/pageHost.jsx";
import { askHand } from "./handAsks.js";

/** Held still for so long, it opens before it is let go of, in milliseconds. */
export const HOLD = 400;
const OPEN = '[role$="dialog"], [role="menu"], dialog[open]';

export function useHandKey(on: boolean): void {
	const showing = useShowing();
	useEffect(() => {
		if (!on) return;
		const tap = new SpaceTap(viewMoves);
		let holding: ReturnType<typeof setTimeout> | undefined;
		const spoil = () => {
			clearTimeout(holding);
			tap.spoil();
		};
		const down = (e: KeyboardEvent) => {
			if (e.repeat) return;
			const target = e.target instanceof Element ? e.target : null;
			const mine = asks(e, PLACE_MORE.hand) && showing() && !document.querySelector(OPEN);
			if (!mine || target?.closest(TYPED)) return spoil();
			if (!isSpace(e)) {
				e.preventDefault();
				return askHand({ what: "menu" });
			}
			// On a button that Tab went to, Space presses that.
			if (isKeyed(target)) return spoil();
			e.preventDefault();
			tap.begin();
			clearTimeout(holding);
			holding = setTimeout(() => {
				if (tap.end()) askHand({ what: "menu", keyed: true });
			}, HOLD);
		};
		const up = (e: KeyboardEvent) => {
			if (!isSpace(e)) return;
			clearTimeout(holding);
			if (!tap.end()) return;
			e.preventDefault();
			askHand({ what: "menu" });
		};
		addEventListener("keydown", down, true);
		addEventListener("keyup", up, true);
		for (const type of ["pointerdown", "wheel", "blur"]) addEventListener(type, spoil, true);
		return () => {
			clearTimeout(holding);
			removeEventListener("keydown", down, true);
			removeEventListener("keyup", up, true);
			for (const type of ["pointerdown", "wheel", "blur"]) removeEventListener(type, spoil, true);
		};
	}, [on, showing]);
}
