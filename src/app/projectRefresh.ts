/**
 * Asking the app to read the project again, as it does after each Dynamic
 * compile: the tree, and everything that watches the tree (DataModel, the 3D
 * view, Script analysis's stale files).
 *
 * An event rather than a prop, because the asker is the Profiler's test
 * switch "Project refreshed every half second (test)", in the place editor,
 * which wants nothing back. It lets the cost of compiling while the 3D view
 * flies be measured on a tablet, where a graph cannot be edited at the same
 * time.
 */

export const REFRESH_PROJECT = "roswaal:refresh-project";

export function requestProjectRefresh(): void {
	window.dispatchEvent(new Event(REFRESH_PROJECT));
}
