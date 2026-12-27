/**
 * Gizmos: the Rendering panel's switches for what `visualGizmos.ts` draws
 * over the view -- Attachments, constraints, welds, and what is picked. A
 * group of its own, for the panel to mount; the view's alone, for the session.
 * And their colours and edges, which are Settings' own (Place Editor › Gizmos).
 */

import { useRef, useSyncExternalStore } from "react";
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

/** The preset, the edges, and each colour as it now is: pressing one makes it Custom, the view following. */
function GizmoColours() {
	const { values, set } = useExtension(PLACE_EDITOR);
	/** The set a colour's picker opened on, which a cancel puts back whole. */
	const before = useRef<{ gizmoColours: string; gizmoCustom: string } | null>(null);
	const write = (to: { gizmoColours: string; gizmoCustom: string }) => {
		for (const [key, value] of Object.entries(to)) set(key, value);
	};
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
				onShow={(index, rgb) => {
					before.current ??= {
						gizmoColours: String(values.gizmoColours),
						gizmoCustom: String(values.gizmoCustom),
					};
					write(gizmoRecoloured(values, index, rgb));
				}}
				onCancel={() => {
					if (before.current) write(before.current);
					before.current = null;
				}}
				onPick={(index, rgb) => {
					write(gizmoRecoloured(values, index, rgb));
					before.current = null;
				}}
			/>
		</div>
	);
}
