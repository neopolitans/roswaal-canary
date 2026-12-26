/** Keys in a dialog: which Enter answers it, and Tab kept inside it. */

/** What has an Enter of its own: a button is pressed by it, Cancel too. */
const OWN_ENTER = "button, a[href], select, textarea, summary";
const REACHED = `button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled),
	textarea:not(:disabled), summary, [tabindex]:not([tabindex="-1"])`;

type Asked = { closest?: (selector: string) => unknown };

/** Whether Enter pressed at `target` gives the dialog's main answer. */
export const entersFrom = (target: unknown): boolean => {
	const at = target as Asked | null;
	return typeof at?.closest !== "function" || !at.closest(OWN_ENTER);
};

/** Tab at the last of what `box` holds goes to the first, and back. True where it was moved here. */
export function keepTabIn(box: HTMLElement, back: boolean): boolean {
	const all = [...box.querySelectorAll<HTMLElement>(REACHED)].filter(
		(one) => one.getClientRects().length > 0,
	);
	const [first, last] = [all[0], all[all.length - 1]];
	if (!first) return true;
	const now = box.ownerDocument.activeElement;
	const inside = now !== box && box.contains(now);
	if (inside && now !== (back ? first : last)) return false;
	(back ? last : first).focus();
	return true;
}
