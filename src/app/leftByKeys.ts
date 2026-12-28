/**
 * Ctrl zooms with a drag and W flies on, and Ctrl+W is the browser's own for
 * closing the tab, which no page is asked about: the author's window was gone in
 * the middle of a flight (28 December 2026). A page may still ask on its way
 * out, so it does where Ctrl is down and the view was steered a moment ago.
 *
 * S flies back, and Ctrl+S has the browser save its page as a file, which is of
 * no use to anybody here: that one a page may stop.
 */

/** How long after it a hand still counts as steering, in milliseconds. */
const STEERED = 2500;
const FLIES = /^(?:Key[WASDQE]|Arrow\w+)$/;

type Heard = Pick<Window, "addEventListener" | "removeEventListener">;

export function watchKeys(
	page: Heard,
	now: () => number = () => performance.now(),
): { slipped(): boolean; stop(): void } {
	let ctrl = false;
	let steered = Number.NEGATIVE_INFINITY;
	const down = (e: Event) => {
		const { key, code, ctrlKey, metaKey, altKey } = e as KeyboardEvent;
		if (code === "KeyS" && (ctrlKey || metaKey) && !altKey) e.preventDefault();
		if (key === "Control" || key === "Meta") ctrl = true;
		else if (FLIES.test(code) && !isTyped(e.target)) steered = now();
	};
	const up = (e: Event) => {
		const { key } = e as KeyboardEvent;
		if (key === "Control" || key === "Meta") ctrl = false;
	};
	const hand = (e: Event) => {
		const { buttons, target } = e as PointerEvent;
		if (buttons && (target as Element | null)?.tagName === "CANVAS") steered = now();
	};
	const away = () => {
		ctrl = false;
	};
	const all: [string, (e: Event) => void][] = [
		["keydown", down],
		["keyup", up],
		["pointerdown", hand],
		["pointermove", hand],
		["blur", away],
	];
	for (const [name, heard] of all) page.addEventListener(name, heard, { capture: true });
	return {
		slipped: () => ctrl && now() - steered < STEERED,
		stop: () => {
			for (const [name, heard] of all) page.removeEventListener(name, heard, { capture: true });
		},
	};
}

const isTyped = (at: EventTarget | null): boolean =>
	/^(?:INPUT|TEXTAREA|SELECT)$/.test((at as Element | null)?.tagName ?? "") ||
	(at as HTMLElement | null)?.isContentEditable === true;
