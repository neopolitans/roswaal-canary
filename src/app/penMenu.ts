/**
 * The browser's own menu -- Back, Print, Translate -- is of no use over
 * Roswaal's bars and panels, and covers what one is setting: a right-click,
 * a pen that rests or its side button, and a finger held down all ask for it.
 * Where Roswaal has a menu it is Roswaal's; where it has none, nothing comes.
 * Writing keeps the browser's, for its Paste and its spelling, and so do links
 * and text that is picked out, for Copy.
 */

/** What the browser's own menu is of use on: writing, and links. */
const ITS_OWN =
	'input:not([type="range"], [type="checkbox"], [type="button"]), textarea, [contenteditable=""], [contenteditable="true"], a[href]';

/** Whether the browser's menu is kept away: `its`, on something it is of use on; `picked`, with text picked out there; `heard`, where a menu of Roswaal's came. */
export const keptAway = (its: boolean, picked: boolean, heard: boolean): boolean =>
	!heard && !its && !picked;

/** Whether text is picked out at `on`. */
function pickedAt(on: Element): boolean {
	const picked = getSelection();
	return !!picked && !picked.isCollapsed && picked.containsNode(on, true);
}

export function keepPenMenu(): () => void {
	const asked = (e: MouseEvent) => {
		const on = e.target instanceof Element ? e.target : null;
		if (keptAway(!!on?.closest(ITS_OWN), !!on && pickedAt(on), e.defaultPrevented))
			e.preventDefault();
	};
	addEventListener("contextmenu", asked);
	return () => removeEventListener("contextmenu", asked);
}
