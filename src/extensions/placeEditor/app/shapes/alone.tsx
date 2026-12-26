/** What a mode that has the whole screen to itself is made of, Shapes and Sketches alike. */

import { useLayoutEffect } from "react";
import { useKeyboardHere } from "../../../../app/keyboardHere.js";

export const PHONE = "(max-width: 699px), (max-height: 499px)";
export const FINGER = "(hover: none) and (pointer: coarse)";

/** Marks the page for as long as this is on it: shapes.css puts the rest away. */
export function useAlone(): void {
	useLayoutEffect(() => {
		const { dataset } = document.documentElement;
		dataset.shapes = "";
		return () => {
			delete dataset.shapes;
		};
	}, []);
}

/** The key of a button, small in its corner: shown where there is a keyboard. */
export function KeyMark({ keys }: { keys: string }) {
	if (!useKeyboardHere() || !keys) return null;
	return (
		<kbd className="shapes-key" aria-hidden="true">
			{keys.replace("Enter", "↵")}
		</kbd>
	);
}
