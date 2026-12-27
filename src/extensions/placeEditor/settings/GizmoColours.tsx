/** Settings › Place Editor › Gizmos › Each colour: the gizmos' colours, with what they colour beside them. */

import { ColourSet } from "../../../app/ColourSet.jsx";
import type { ColourSetProps } from "../../manifest.js";
import {
	GIZMO_PAIRS,
	GIZMO_PARTS,
	GIZMO_PRESETS,
	type GizmoPart,
	gizmoMadeFrom,
	gizmoPalette,
	gizmoRecoloured,
	gizmoReset,
	gizmoSwatches,
} from "../gizmoColours.js";
import { GizmoPicture } from "./GizmoPicture.jsx";

const GROUPS = (
	[
		["Axes", ["x", "y", "z"]],
		["Handles", ["held", "first", "second"]],
		["Marks", ["selection", "attachment", "camera", "probe"]],
	] satisfies [string, GizmoPart[]][]
).map(([title, parts]) => ({
	title,
	items: parts.map((part) => GIZMO_PARTS.findIndex(([one]) => one === part)),
}));

export function GizmoColours({ values, onSet }: ColourSetProps) {
	const { preset, changed } = gizmoMadeFrom(values);
	const { edge } = gizmoPalette(values);
	return (
		<ColourSet
			groups={GROUPS}
			colours={gizmoSwatches(values).map((one, i) => ({ ...one, changed: changed[i] }))}
			pairs={GIZMO_PAIRS}
			madeFrom={GIZMO_PRESETS.find(({ value }) => value === preset)?.label ?? preset}
			custom={values.gizmoColours === "custom"}
			picture={(of) => <GizmoPicture {...of} edge={edge} />}
			onPick={(index, rgb) => onSet(gizmoRecoloured(values, index, rgb))}
			onReset={(index) => onSet(gizmoReset(values, index))}
			// The colours made are kept: choosing Custom has them back.
			onResetAll={() => onSet({ gizmoColours: preset })}
		/>
	);
}
