/**
 * Gizmos: the Rendering panel's switches for what `visualGizmos.ts` draws
 * over the view -- Attachments, constraints, welds, and what is picked. A
 * group of its own, for the panel to mount; the view's alone, for the session.
 * And their colours and edges, which are Settings' own (Editing places).
 */

import { useSyncExternalStore } from "react";
import { ColourSwatches } from "../../../app/ColourSwatches.jsx";
import { useExtension } from "../../../app/extensionSettings.js";
import { SectionHead, useFold } from "../../../app/PanelParts.jsx";
import { GIZMO_EDGES, GIZMO_PRESETS, gizmoRecoloured, gizmoSwatches } from "../gizmoColours.js";
import { PLACE_EDITOR } from "../manifest.js";
import type { ViewportController } from "./viewport/controller.js";
import { GIZMO_SWITCHES } from "./viewport/visualGizmos.js";

export function GizmoSection({ controller }: { controller: ViewportController }) {
	const { gizmos } = useSyncExternalStore(controller.subscribe, controller.getState);
	const [open, toggle] = useFold(false);
	return (
		<div className="place-group">
			<SectionHead title="Gizmos" open={open} onToggle={toggle} />
			{open &&
				GIZMO_SWITCHES.map(([key, label]) => (
					<label className="render-switch" key={key}>
						<span>{label}</span>
						<input
							type="checkbox"
							checked={gizmos[key]}
							onChange={(e) => controller.setGizmos({ ...gizmos, [key]: e.target.checked })}
						/>
					</label>
				))}
			{open && <GizmoColours />}
		</div>
	);
}

/** The preset, the edges, and each colour as it now is: pressing one makes it Custom. */
function GizmoColours() {
	const { values, set } = useExtension(PLACE_EDITOR);
	return (
		<div className="render-setting">
			<div className="render-setting-head">
				<span className="render-setting-name">Colours</span>
				<select
					className="tb place-edit-field"
					aria-label="Gizmo colours"
					value={String(values.gizmoColours)}
					onChange={(e) => set("gizmoColours", e.target.value)}
				>
					{GIZMO_PRESETS.map(({ value, label }) => (
						<option key={value} value={value}>
							{label}
						</option>
					))}
				</select>
			</div>
			<div className="render-setting-head">
				<span className="render-setting-name">Edges</span>
				<select
					className="tb place-edit-field"
					aria-label="Gizmo edges"
					value={String(values.gizmoEdges)}
					onChange={(e) => set("gizmoEdges", e.target.value)}
				>
					{GIZMO_EDGES.map(({ value, label }) => (
						<option key={value} value={value}>
							{label}
						</option>
					))}
				</select>
			</div>
			<ColourSwatches
				swatches={gizmoSwatches(values)}
				onPick={(index, rgb) => {
					for (const [key, value] of Object.entries(gizmoRecoloured(values, index, rgb)))
						set(key, value);
				}}
			/>
		</div>
	);
}
