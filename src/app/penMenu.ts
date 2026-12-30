/**
 * A pen that rests on a page, or its side button, asks for the browser's own
 * menu, and so does a finger held down. Where Roswaal has a menu it is
 * Roswaal's; where it has none, nothing comes over what one is drawing or
 * setting. Writing keeps the browser's, for its Paste and its spelling, and
 * so does a mouse.
 */

/** What the browser's own menu is of use on: writing, and links. */
const ITS_OWN =
	'input:not([type="range"], [type="checkbox"], [type="color"], [type="button"]), textarea, [contenteditable=""], [contenteditable="true"], a[href]';

/** Whether the browser's menu is kept away: `by` is what the page was pressed with last; `its`, on something it is of use on. */
export const keptAway = (by: string, its: boolean, heard: boolean): boolean =>
	!heard && !its && (by === "pen" || by === "touch");

export function keepPenMenu(): () => void {
	let by = "mouse";
	const pressed = (e: PointerEvent) => {
		by = e.pointerType;
	};
	const asked = (e: MouseEvent) => {
		const own = (e as PointerEvent).pointerType || by;
		if (
			keptAway(own, e.target instanceof Element && !!e.target.closest(ITS_OWN), e.defaultPrevented)
		)
			e.preventDefault();
	};
	addEventListener("pointerdown", pressed, true);
	addEventListener("pointermove", pressed, true);
	addEventListener("contextmenu", asked);
	return () => {
		removeEventListener("pointerdown", pressed, true);
		removeEventListener("pointermove", pressed, true);
		removeEventListener("contextmenu", asked);
	};
}
