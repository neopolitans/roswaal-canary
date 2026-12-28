/**
 * The place editor, as one module App loads when it is wanted: the Place
 * Viewer extension is on and a place's tab is open. Loaded only through
 * `PLACE_EDITOR.load()`, so the bundler gives it a file of its own and a
 * browser that never draws a place never downloads it.
 */

export { Benchmark } from "./Benchmark.jsx";
export { GizmoSection } from "./GizmoSection.jsx";
export { NextViewportBar } from "./NextBar.jsx";
export { type RailApp, SideRails } from "./SideRails.jsx";
export { SecondView } from "./second/SecondView.jsx";
export { BesideRows } from "./sketches/BesideRows.jsx";
export {
	MeshesPanel,
	PlaceSummary,
	ProfilerPanel,
	RenderPanel,
	Viewport,
	ViewportBar,
} from "./Viewport.jsx";
export { ViewportController } from "./viewport/controller.js";
