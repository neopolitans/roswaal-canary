/**
 * Isolate asked for from DataModel's tree: the 3D view shows the rows alone
 * (`viewport/isolate.ts`), at once where one is on screen, or once one is
 * opened for it. The place is not changed: there is nothing to answer.
 */

/** The most a request waits for a view to open and draw the place. */
const WAIT = 20_000;

/** Rows to show alone, by the numbers of the place's version `stamp`. */
export interface IsolateAsked {
	stamp: string;
	items: readonly number[];
}

let isolator: ((asked: IsolateAsked) => boolean) | null = null;
let pending: { asked: IsolateAsked; at: number } | null = null;

/** The view that isolates: set while one is on screen, until the returned function. */
export function setIsolator(run: (asked: IsolateAsked) => boolean): () => void {
	isolator = run;
	return () => {
		if (isolator === run) isolator = null;
	};
}

/** Asked for from the tree: done now, or kept for a view that is opened for it ("waiting"). */
export function requestIsolate(asked: IsolateAsked, now = Date.now()): "done" | "waiting" {
	if (isolator?.(asked)) {
		pending = null;
		return "done";
	}
	pending = { asked, at: now };
	return "waiting";
}

/** The request kept for a view, once it has drawn the version `stamp`: taken once. */
export function takeIsolateAsked(stamp: string | undefined, now = Date.now()): IsolateAsked | null {
	const was = pending;
	if (!was || was.asked.stamp !== stamp) return null;
	pending = null;
	return now - was.at <= WAIT ? was.asked : null;
}
