/** What a mode that has the whole screen to itself is made of, Shapes and Sketches alike. */

import { useLayoutEffect, useState } from "react";

export const PHONE = "(max-width: 699px), (max-height: 499px)";
export const FINGER = "(hover: none) and (pointer: coarse)";

const HAND = "roswaal.shapes.hand";
/** Which hand draws, kept in this browser: the tools are on its side. */
export function useHand(): ["right" | "left", () => void] {
	const [hand, setHand] = useState<"right" | "left">(() => {
		try {
			return localStorage.getItem(HAND) === "left" ? "left" : "right";
		} catch {
			return "right";
		}
	});
	const swap = () => {
		const next = hand === "right" ? "left" : "right";
		setHand(next);
		try {
			localStorage.setItem(HAND, next);
		} catch {
			// Storage that refuses: it lasts as long as the page.
		}
	};
	return [hand, swap];
}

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

/** The key of a button, small in its corner: shown while a mouse, a pen or a keyboard is in use. */
export function KeyMark({ keys }: { keys: string }) {
	return (
		<kbd className="shapes-key" aria-hidden="true">
			{keys}
		</kbd>
	);
}
