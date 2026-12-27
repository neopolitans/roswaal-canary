/** Whether there is a keyboard to press (`keyboard.ts`), for what React draws. */

import { useSyncExternalStore } from "react";
import { keyboardHere, onKeyboardHere } from "./keyboard.js";

export * from "./keyboard.js";

/** Whether there is a keyboard, drawn again as one is first pressed. */
export const useKeyboardHere = (): boolean =>
	useSyncExternalStore(onKeyboardHere, keyboardHere, () => true);
