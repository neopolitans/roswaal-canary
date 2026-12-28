/** Insert… in a second window: the classes there are for where it goes, as DataModel lists them. */

import { addChoices, addDetail, addGroup, roswaalChoice } from "../../../../app/addChild.js";
import { type InsertAim, insertParent } from "../../../../app/insertObject.js";
import type { PlaceRead } from "../../../../app/placeRead.js";
import { RoswaalIcon, useRoswaalObjects } from "../../../../app/roswaalObjectsOn.jsx";
import { ValuePicker } from "../../../../app/ValuePicker.jsx";
import { roswaalShownAt } from "../../../../core/rbx/roswaalEdit.js";
import type { ViewportController } from "../viewport/controller.js";
import type { BuiltHere } from "./builtHere.js";

/** What is asked for: into which instance, and on what the ray of a press meets. */
export interface Inserting {
	under: PlaceRead;
	aim?: InsertAim;
}

/** Into what is picked, the last of several, else Workspace. */
export function insertingInto(
	controller: ViewportController,
	given: Partial<Inserting> & { workspace?: boolean } = {},
): Inserting | null {
	const outline = controller.outlineNow();
	const stamp = controller.stampNow();
	if (given.under) return { under: given.under, aim: given.aim };
	if (!outline || stamp === null) return null;
	const { nodes, classes } = outline;
	const picked = given.workspace ? null : controller.picked();
	const index = insertParent(nodes, (i) => classes[nodes[i][0]], picked);
	return index === null ? null : { under: { stamp, index }, aim: given.aim };
}

export function InsertHere({
	controller,
	built,
	into,
	onClose,
}: {
	controller: ViewportController;
	built: BuiltHere;
	into: Inserting;
	onClose: () => void;
}) {
	const on = useRoswaalObjects();
	const outline = controller.outlineNow();
	const node = outline?.nodes[into.under.index];
	if (!outline || !node) return null;
	const parent = outline.classes[node[0]];
	const shown = roswaalShownAt(outline, into.under.index, on);
	return (
		<ValuePicker
			what="class"
			options={addChoices(parent, on, shown)}
			value=""
			groupOf={(value) => addGroup(value, parent, on, shown)}
			detailOf={(value) => addDetail(value, parent, on, shown)}
			iconOf={(value) => roswaalChoice(value, parent, on, shown) && <RoswaalIcon of={value} />}
			classes
			onPick={(value) => {
				onClose();
				void built.insert(value, into.under, into.aim);
			}}
			onClose={onClose}
		/>
	);
}
