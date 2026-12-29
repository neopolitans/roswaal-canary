/**
 * The key of the menu round the pointer. As it comes it is Space, which held
 * turns the view: only a short tap with the view unmoved and nothing pressed
 * meanwhile is for the menu.
 */

import { useEffect } from "react";
import { asks } from "../../../../app/actions/keys.js";
import { PLACE_MORE } from "../../../../app/actions/more.js";
import { SpaceTap } from "../../../../app/actions/open.js";
import { isKeyed, isSpace, TYPED, viewMoves } from "../../../../app/heldView.js";
import { useShowing } from "../../../../app/pageHost.jsx";
import { askHand } from "./handAsks.js";

/** Longer than this it was held, in milliseconds. */
export const TAP = 600;
const OPEN = '[role$="dialog"], [role="menu"], dialog[open]';

export function useHandKey(on: boolean): void {
	const showing = useShowing();
	useEffect(() => {
		if (!on) return;
		const tap = new SpaceTap(viewMoves);
		let since = 0;
		const down = (e: KeyboardEvent) => {
			if (e.repeat) return;
			const target = e.target instanceof Element ? e.target : null;
			const mine = asks(e, PLACE_MORE.hand) && showing() && !document.querySelector(OPEN);
			if (!mine || target?.closest(TYPED)) return tap.spoil();
			if (!isSpace(e)) {
				e.preventDefault();
				return askHand({ what: "menu" });
			}
			// On a button that Tab went to, Space presses that.
			if (isKeyed(target)) return tap.spoil();
			e.preventDefault();
			since = e.timeStamp;
			tap.begin();
		};
		const up = (e: KeyboardEvent) => {
			if (!isSpace(e) || !tap.end() || e.timeStamp - since > TAP) return;
			e.preventDefault();
			askHand({ what: "menu" });
		};
		const spoil = () => tap.spoil();
		addEventListener("keydown", down, true);
		addEventListener("keyup", up, true);
		for (const type of ["pointerdown", "wheel", "blur"]) addEventListener(type, spoil, true);
		return () => {
			removeEventListener("keydown", down, true);
			removeEventListener("keyup", up, true);
			for (const type of ["pointerdown", "wheel", "blur"]) removeEventListener(type, spoil, true);
		};
	}, [on, showing]);
}
