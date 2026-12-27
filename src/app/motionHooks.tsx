/** React's ways to motion (`motion.ts`): a thing that is drawn and is not any more, and several that change place. */

import { Component, type RefObject, useLayoutEffect, useRef } from "react";
import { before, come, go, leaving, type Moving, motionReduced, pop, type Way } from "./motion.js";

/**
 * Brings `ref`'s element in as its component is first drawn, and sends it off
 * as it is taken out. `name` is what it turns round by, where it is asked for
 * again before it has gone; `way` is null while it is not to be seen yet.
 */
export function useComes(ref: RefObject<HTMLElement | null>, name: string, way: Way | null): void {
	const latest = useRef(way);
	latest.current = way;
	const waits = way === null;
	useLayoutEffect(() => {
		const el = ref.current;
		if (!el || waits || !latest.current) return;
		come(el, latest.current, name);
		return () => {
			const by = latest.current;
			if (!by || motionReduced()) return;
			// It is in the page until React has taken it out, which is done by the
			// time this runs; if it still is then, it was not taken out at all.
			const what = leaving(el);
			queueMicrotask(() => {
				if (!el.isConnected) go(what, by, name);
			});
		};
	}, [ref, name, waits]);
}

/** Clicks `ref`'s element in where it stands, as its component is first drawn; `is` it to be. */
export function usePops(ref: RefObject<HTMLElement | null>, is = true): void {
	useLayoutEffect(() => {
		// Once all about it has its place.
		if (is) queueMicrotask(() => ref.current && pop(ref.current));
	}, [ref, is]);
}

interface MovesProps extends Moving {
	/** What the things are in. */
	inside: RefObject<HTMLElement | null>;
	/** Which of them, as a selector; without it, `inside` itself. */
	of?: string;
	/** Each time this changes, they are seen going to their new places. */
	when: string;
}

/**
 * `before` round a change React makes: draws nothing, and stands anywhere in
 * the same tree. A class, as only one is asked before the page is changed.
 */
export class Moves extends Component<MovesProps> {
	override getSnapshotBeforeUpdate(was: MovesProps): (() => void) | null {
		const { inside, of, when, ...how } = this.props;
		return was.when === when ? null : before(inside.current, of, how);
	}
	override componentDidUpdate(
		_props: MovesProps,
		_state: unknown,
		play: (() => void) | null,
	): void {
		// Once all that sets a place as it is drawn has set it, and before it is painted.
		if (play) queueMicrotask(play);
	}
	override render() {
		return null;
	}
}
