/** What of the editor's window and of its graph can be done now, for the search for an action. */

import { keyboardHere } from "../keyboardHere.js";
import { switchMode } from "../pageHost.jsx";
import type { Page } from "../pages.js";
import type { ListedSetting, SettingsAt } from "../settingsList.js";
import { setShareAbout, sharesElsewhere } from "../share/elsewhere.js";
import { showsAlways, toggleShowKeys } from "../showkeys/toggle.js";
import { askFor } from "./ask.js";
import { DOCS, GRAPH, type GraphKey } from "./graph.js";
import { APP } from "./more.js";
import { type Offer, type Offers, offersOf } from "./offers.js";

/** What every window has: the other ones, the projects and Settings. */
export function windowOffers(
	here: Page,
	does: {
		onSettings: (at?: SettingsAt) => void;
		/** The settings this window has. */
		settings: () => readonly ListedSetting[];
		onKeys: () => void;
		onProjects: () => void;
		onNewProject: () => void;
		onDocs?: (look?: string) => void;
	},
): Offers {
	const to = (page: Page): Offer | undefined =>
		page === here ? undefined : { run: () => void switchMode(page) };
	return {
		...offersOf(APP, {
			settings: {
				among: does.settings,
				run: ({ text, setting }) =>
					does.onSettings(
						setting
							? setting.id
								? { mark: setting.id }
								: { tab: setting.tab }
							: text
								? { look: text }
								: undefined,
					),
			},
			keys: keyboardHere() ? { run: does.onKeys } : undefined,
			projects: { run: does.onProjects },
			newProject: { run: does.onNewProject },
			editor: to("editor"),
			nodeDesign: to("designer"),
			docs: to("docs"),
			...(sharesElsewhere() ? { shareView: { run: () => setShareAbout(true) } } : {}),
			...(here === "docs" || !keyboardHere()
				? {}
				: { showKeys: { on: showsAlways(), run: () => void toggleShowKeys() } }),
		}),
		...(does.onDocs ? offersOf(DOCS, { find: { run: ({ text }) => does.onDocs?.(text) } }) : {}),
	};
}

/** What each needs selected, and how that is asked for. */
const NEEDS: Partial<Record<GraphKey, number>> = {
	align: 2,
	connect: 2,
	copy: 1,
	cut: 1,
	duplicate: 1,
	delete: 1,
};

/** What a graph's keys do, each as its handler would find it. */
export function graphOffers(graph: {
	selected: number;
	locked: boolean;
	undoes: boolean;
	redoes: boolean;
	pastes: boolean;
}): Offers {
	const why = (key: GraphKey): string | undefined => {
		const needs = NEEDS[key] ?? 0;
		if (graph.selected < needs)
			return needs === 1 ? "Select a node first" : "Select two nodes first";
		if (key === "undo" && !graph.undoes) return "Nothing to undo";
		if (key === "redo" && !graph.redoes) return "Nothing to redo";
		if (key === "paste" && !graph.pastes) return "Nothing copied";
		if (graph.locked && !["selectAll", "copy", "preview"].includes(key))
			return "Not while it compiles";
		return undefined;
	};
	const rows: Partial<Record<GraphKey, Offer>> = {};
	// The window's own, whether or not there is a graph.
	for (const key of Object.keys(GRAPH) as GraphKey[])
		if (key !== "docs" && key !== "export")
			rows[key] = {
				why: why(key),
				run: () => {
					const canvas = [...document.querySelectorAll<HTMLElement>(".centre-body .canvas")].find(
						(one) => one.offsetParent !== null,
					);
					askFor(GRAPH[key], canvas ?? document.body);
				},
			};
	return offersOf(GRAPH, rows);
}
