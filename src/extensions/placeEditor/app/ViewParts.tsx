/**
 * The place view's views, as the editor shows them: Inspect's tiles, what a
 * view's colours mean (renderLegend), and the key drawn over the view while
 * one is up (viewKey), so a screenshot explains itself. Every swatch and bar
 * is painted from the colours the shaders are written with.
 */

import { useSyncExternalStore } from "react";
import { SectionHead, useFold } from "../../../app/PanelParts.jsx";
import type { ViewportController } from "./viewport/controller.js";
import {
	type HazeShown,
	heatStyled,
	RENDER_HEAT,
	RENDER_MODES,
	type RenderHeat,
	type RenderLegend,
	type RenderMode,
	type RenderSettings,
	renderLegend,
	type ViewKey,
	viewKey,
} from "./viewport/view.js";

/** What a view's colours mean: a bar along a ramp with its ticks, or swatches with their names. */
export function ViewLegend({ legend }: { legend: RenderLegend }) {
	if (legend.kind === "bar")
		return (
			<div className="render-legend">
				<span
					className="render-legend-bar"
					style={{ background: `linear-gradient(to right, ${legend.stops})` }}
				/>
				<span className="render-legend-ends">
					{legend.ticks.map((tick) => (
						<span key={tick}>{tick}</span>
					))}
				</span>
				<span className="render-legend-caption">{legend.caption}</span>
			</div>
		);
	return (
		<ul className="render-legend render-legend-key">
			{legend.items.map((item) => (
				<li key={item.label}>
					<span className="render-legend-swatch" style={{ background: item.colour }} />
					<span>{item.label}</span>
				</li>
			))}
		</ul>
	);
}

/** A view's heat style and what its colours mean: under View in Picture, and under Views in Inspect. */
export function ModeLegends({
	render,
	apply,
	haze,
}: {
	render: RenderSettings;
	apply: (next: RenderSettings) => void;
	/** What the place has for the Atmosphere haze view, for its caption. */
	haze: HazeShown;
}) {
	const legend = renderLegend(render.mode, haze);
	return (
		<>
			{heatStyled(render.mode) && (
				<label className="render-heat">
					<span>Heat</span>
					<select
						className="tb place-edit-field"
						value={render.heat}
						onChange={(e) => apply({ ...render, heat: e.target.value as RenderHeat })}
					>
						{RENDER_HEAT.map(([value, label]) => (
							<option key={value} value={value}>
								{label}
							</option>
						))}
					</select>
				</label>
			)}
			{legend && <ViewLegend legend={legend} />}
		</>
	);
}

/** The views as tiles, one tap each, with what the colours of the one shown mean. */
export function ViewTiles({
	render,
	apply,
	modes,
	haze,
}: {
	render: RenderSettings;
	apply: (next: RenderSettings) => void;
	/** The views offered here: Inspect's tabs have theirs. */
	modes: readonly RenderMode[];
	haze: HazeShown;
}) {
	const [open, toggle] = useFold(true);
	return (
		<div className="place-group">
			<SectionHead title="Views" open={open} onToggle={toggle} />
			{open && (
				<>
					<div className="view-tiles">
						{RENDER_MODES.filter(([mode]) => modes.includes(mode)).map(([mode, label]) => (
							<button
								key={mode}
								type="button"
								className={render.mode === mode ? "on" : ""}
								aria-pressed={render.mode === mode}
								onClick={() => apply({ ...render, mode })}
							>
								{label}
							</button>
						))}
					</div>
					<ModeLegends render={render} apply={apply} haze={haze} />
				</>
			)}
		</div>
	);
}

/** The key's card: the view's name, its colours, and a line where it has none of its own. */
export function ViewKeyCard({ shown }: { shown: ViewKey }) {
	return (
		<aside className="vp-view-key" aria-label={`Key: ${shown.title}`}>
			<span className="vp-view-key-title">{shown.title}</span>
			{shown.legend && <ViewLegend legend={shown.legend} />}
			{shown.note && <span className="vp-view-key-note">{shown.note}</span>}
		</aside>
	);
}

/**
 * The key over the view, in its top right corner, clear of the bar, the touch
 * sticks and the axes along the foot: shown while a view other than Final
 * output is drawn, and gone during a measurement, which draws Final output.
 */
export function ViewKeyOverlay({ controller }: { controller: ViewportController }) {
	const state = useSyncExternalStore(
		controller.subscribe,
		controller.getState,
		controller.getState,
	);
	const mode = controller.shownView();
	const shown = viewKey(
		{ mode, heat: state.render.heat },
		// Worked out for the haze view alone: it reads the place's lighting.
		mode === "haze" ? controller.hazeShown() : "atmosphere",
		state.backend,
	);
	return shown ? <ViewKeyCard shown={shown} /> : null;
}
