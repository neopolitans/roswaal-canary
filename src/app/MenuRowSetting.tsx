/**
 * Settings › Workspace › Menus and lists: Row height, a stepped slider from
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
import { Group, Row } from "./settingsParts.jsx";

export function MenuRowSetting({
	prefs,
	onPrefs,
}: {
	prefs: Preferences;
	onPrefs: (patch: Partial<Preferences>) => void;
}) {
	const screen = useRowScreen();
	const own = menuRowDefault(screen);
	const shown = shownMenuRow(prefs.menuRow, screen);
	const ownTree = treeRowDefault(touchScreenNow());
	return (
		<Group title="Menus and lists">
			<Row
				setting="menuRow"
				label="Row height"
				help={
					prefs.menuRow === null
						? "In menus and lists of actions. Fits your screen, and a pen or a finger."
						: prefs.menuRow < shown
							? `${ROW_TARGET} px while you use a pen or a finger.`
							: "In menus and lists of actions."
				}
				detail="20 to 64 pixels. Until you set it, a mouse has 20 to 40 by the size of the window, a pen 44 or 48, and a finger 44 to 56. Larger text in your browser or device makes rows taller."
				changed={prefs.menuRow !== null}
				onReset={() => onPrefs({ menuRow: null })}
				resetTitle="Back to automatic"
			>
				<StepSlider
					label="Row height"
					stops={MENU_ROWS.map((rows) => ({
						value: rows,
						text: prefs.menuRow === null && rows === own ? `${rows} px, automatic` : `${rows} px`,
					}))}
					value={prefs.menuRow ?? own}
					onChange={(rows) => onPrefs({ menuRow: rows })}
				/>
			</Row>
			<Row
				setting="treeRow"
				label="DataModel row height"
				help="How tall each instance's row is in DataModel."
				detail={`24 to 48 pixels. ${ownTree} on this screen until it is set.`}
				changed={prefs.treeRow !== null}
				onReset={() => onPrefs({ treeRow: null })}
				resetTitle={`Reset to ${ownTree} px`}
			>
				<StepSlider
					label="DataModel row height"
					stops={TREE_ROWS.map((rows) => ({ value: rows, text: `${rows} px` }))}
					value={prefs.treeRow ?? ownTree}
					onChange={(rows) => onPrefs({ treeRow: rows === ownTree ? null : rows })}
				/>
			</Row>
		</Group>
	);
}
