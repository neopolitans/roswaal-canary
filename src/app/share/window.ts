/**
 * Share View is open for one window of Roswaal's: the one whose menu it was
 * chosen in. That window holds a lock of the browser's by its own name for as
 * long as it is there. It is let go of as the window is closed or loaded
 * again, and as it crashes, when it could say nothing itself. Share View's
 * page waits for that lock, and closes everything as it gets it: so nothing
 * goes on, or begins again, without being opened.
 */

const lockOf = (window: string): string => `roswaal-window:${window}`;

const held = new Set<string>();
/** This window is there, by the name `window`, until it is not. */
export function isHere(window: string): void {
	if (held.has(window)) return;
	held.add(window);
	void navigator.locks
		?.request(lockOf(window), () => new Promise(() => undefined))
		.catch(() => held.delete(window));
}

/** Whether that window is there now; and if it is, `gone` hears that it went, until `signal`. */
export async function watchWindow(
	window: string,
	gone: () => void,
	signal: AbortSignal,
): Promise<boolean> {
	const { locks } = navigator;
	if (!locks) return false;
	const free = await locks.request(lockOf(window), { ifAvailable: true }, async (lock) => !!lock);
	if (free) return false;
	locks.request(lockOf(window), { signal }, async () => gone()).catch(() => undefined);
	return true;
}

/** `#by=` in Share View's address: the window it was opened from. */
export const openedBy = (hash: string): string | null =>
	/(?:^#|&)by=([a-z0-9]{1,40})(?=&|$)/.exec(hash)?.[1] ?? null;
