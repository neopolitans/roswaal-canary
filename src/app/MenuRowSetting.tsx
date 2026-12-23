/**
 * Settings › Workspace › Menus: Menu row height, a stepped slider from the
 * mouse's 28 pixels to 56 (menuRow.ts). Every menu follows it as it moves.
 */

import {
	MENU_ROWS,
	menuRowChosen,
	menuRowDefault,
	shownMenuRow,
	TREE_ROWS,
	touchScreenNow,
	treeRowDefault,
} from "./menuRow.js";
import type { Preferences } from "./preferences.js";
import { StepSlider } from "./StepSlider.jsx";
import { Group, Row } from "./settingsParts.jsx";

export function MenuRowSetting({
	prefs,
	onPrefs,
}: {
	prefs: Preferences;
	onPrefs: (patch: Partial<Preferences>) => void;
}) {
	const touch = touchScreenNow();
	const own = menuRowDefault(touch);
	const ownTree = treeRowDefault(touch);
	return (
		<Group title="Menus and lists">
			<Row
				setting="menuRow"
				label="Menu row height"
				help="How tall each entry is, in every menu."
				detail={`28 to 56 pixels. ${own} on this screen until it is set: 44 on a touch screen, 28 with a mouse.`}
				changed={prefs.menuRow !== null}
				onReset={() => onPrefs({ menuRow: null })}
				resetTitle={`Reset to ${own} px`}
			>
				<StepSlider
					label="Menu row height"
					stops={MENU_ROWS.map((rows) => ({ value: rows, text: `${rows} px` }))}
					value={shownMenuRow(prefs.menuRow, touch)}
					onChange={(rows) => onPrefs({ menuRow: menuRowChosen(rows, touch) })}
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
