import { useEffect } from "react";
import { asks } from "../../../../app/actions/keys.js";
import { PLACE_MORE } from "../../../../app/actions/more.js";
import { isTextEntry } from "../../../../app/keys.js";
import { useShowing } from "../../../../app/pageHost.jsx";
import { askHand } from "../shapes/handAsks.js";

const OPEN = '[role$="dialog"], [role="menu"], dialog[open]';

/** Hears the ring's key where no session does: in Build, in a graph and in a node map. */
export function useRingKey(): void {
	const showing = useShowing();
	useEffect(() => {
		const key = (e: KeyboardEvent) => {
			if (e.repeat || e.defaultPrevented || !showing() || isTextEntry(e.target)) return;
			if (!asks(e, PLACE_MORE.ring) || document.querySelector(OPEN)) return;
			e.preventDefault();
			askHand({ what: "ring" });
		};
		addEventListener("keydown", key);
		return () => removeEventListener("keydown", key);
	}, [showing]);
}
