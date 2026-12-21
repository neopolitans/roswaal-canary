/**
 * Whether the editor is drawing its 1.2.0 layout: Settings › Experimental ›
 * 1.2.0 layout, on by default in canary builds. A context, so the panels'
 * parts -- an Inspector section, a count field -- can ask without every
 * caller passing it down. Off, the default, draws 1.1.0's.
 */

import { createContext, useContext } from "react";

export const NextLayout = createContext(false);

export function useNextLayout(): boolean {
	return useContext(NextLayout);
}
