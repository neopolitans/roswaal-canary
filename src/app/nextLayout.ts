/**
 * Whether the editor is drawing the New Layout: Settings › Appearance › Layout and Size ›
 * New Layout, on by default. A context, so the panels' parts -- an Inspector
 * section, a count field -- can ask without every caller passing it down.
 * Outside the editor's provider it is off, which draws the Legacy Layout.
 * Comments that say "the 1.2.0 layout" mean this one: it was brought forward.
 */

import { createContext, useContext } from "react";

export const NextLayout = createContext(false);

export function useNextLayout(): boolean {
	return useContext(NextLayout);
}
