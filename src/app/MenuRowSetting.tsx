/**
 * Settings › Appearance › Layout and Size › Size of Rows: what sets Row height, a stepped slider from
 * 20 pixels to 64 (menuRow.ts), and DataModel's own. Every row follows it as
 * it moves.
 */

import {
	MENU_ROWS,
	menuRowDefault,
	ROW_TARGET,
	shownMenuRow,
	TREE_ROWS,
	touchScreenNow,
	treeRowDefault,
} from "./menuRow.js";
import type { Preferences } from "./preferences.js";
import { useRowScreen } from "./rowNow.js";
import { StepSlider } from "./StepSlider.jsx";
import type { Control } from "./settingsParts.jsx";

export function useMenuRows({
	prefs,
	onPrefs,
}: {
	prefs: Preferences;
	onPrefs: (patch: Partial<Preferences>) => void;
}): Record<"menuRow" | "treeRow", Control> {
	const screen = useRowScreen();
	const own = menuRowDefault(screen);
	const shown = shownMenuRow(prefs.menuRow, screen);
	const ownTree = treeRowDefault(touchScreenNow());
	return {
		menuRow: {
			help:
				prefs.menuRow === null
					? "In menus and lists of actions. Fits your screen, and a pen or a finger."
					: prefs.menuRow < shown
						? `${ROW_TARGET} px while you use a finger.`
						: "In menus and lists of actions.",
			changed: prefs.menuRow !== null,
			onReset: () => onPrefs({ menuRow: null }),
			resetTitle: "Back to automatic",
			control: (
				<StepSlider
					label="Row height"
					stops={MENU_ROWS.map((rows) => ({
						value: rows,
						text: prefs.menuRow === null && rows === own ? `${rows} px, automatic` : `${rows} px`,
					}))}
					value={prefs.menuRow ?? own}
					onChange={(rows) => onPrefs({ menuRow: rows })}
				/>
			),
		},
		treeRow: {
			detail: `24 to 48 pixels. ${ownTree} on this screen until it is set.`,
			changed: prefs.treeRow !== null,
			onReset: () => onPrefs({ treeRow: null }),
			resetTitle: `Reset to ${ownTree} px`,
			control: (
				<StepSlider
					label="DataModel row height"
					stops={TREE_ROWS.map((rows) => ({ value: rows, text: `${rows} px` }))}
					value={prefs.treeRow ?? ownTree}
					onChange={(rows) => onPrefs({ treeRow: rows === ownTree ? null : rows })}
				/>
			),
		},
	};
}
