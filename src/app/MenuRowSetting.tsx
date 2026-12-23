/**
 * Settings › Workspace › Menus: Menu row height, a stepped slider from the
 * mouse's 28 pixels to 56 (menuRow.ts). Every menu follows it as it moves.
 */

import {
	MENU_ROWS,
	menuRowChosen,
	menuRowDefault,
	shownMenuRow,
	touchScreenNow,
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
	return (
		<Group title="Menus">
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
		</Group>
	);
}
