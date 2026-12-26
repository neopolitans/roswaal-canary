/**
 * An action asked for by something other than its key: a button, or the search
 * for an action. It goes where the key would, as a press that says which
 * action it is, so there is one place that does it, whatever key it is on.
 */

import type { Action } from "./action.js";

const asked = new WeakMap<object, string>();

/** The action a press was made for, by its id; undefined for a key's own. */
export const askedOf = (e: object): string | undefined =>
	asked.get((e as { nativeEvent?: object }).nativeEvent ?? e);

/** Marks `e` as a press for `action`. */
export function asFor<E extends object>(e: E, action: Pick<Action, "id">): E {
	asked.set(e, action.id);
	return e;
}

/** Asks for `action`, as if its key were pressed with `at` in hand. */
export function askFor(action: Pick<Action, "id">, at: EventTarget = document.body): void {
	const e = new KeyboardEvent("keydown", {
		key: "Unidentified",
		bubbles: true,
		cancelable: true,
	});
	at.dispatchEvent(asFor(e, action));
}
