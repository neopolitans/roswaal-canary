/**
 * Whether the page is in a browser's tab, which has some keys for its tabs
 * (Ctrl and a number, on the number pad as well) and gives a page none of
 * them. Installed, in a window with no tabs, those are Roswaal's.
 */
export function inTab(): boolean {
	const shown = (mode: string) =>
		typeof matchMedia === "function" && matchMedia(`(display-mode: ${mode})`).matches;
	return !(shown("standalone") || shown("window-controls-overlay") || shown("minimal-ui"));
}
