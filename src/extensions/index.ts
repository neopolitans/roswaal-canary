/**
 * What is kept apart from the rest of Roswaal, as the editor knows it: today
 * the Place Editor, whose code is a chunk of its own.
 *
 * The one place the editor may import from `src/extensions/` (the server's are
 * `server.ts` and `daemon.ts`). A test holds that line, so an extension's
 * insides never become something core depends on.
 */

import type { ExtensionManifest } from "./manifest.js";
import { PLACE_EDITOR } from "./placeEditor/manifest.js";

export type {
	ColourSetProps,
	ColourSwatch,
	ExtensionManifest,
	ExtensionRows,
	SettingChoice,
	SettingDecl,
	SettingGroup,
	SettingWords,
} from "./manifest.js";
export { NEGATIVE_IMPACT_KEY, shownChoices } from "./manifest.js";
export {
	BENCHMARK_EVENT,
	BENCHMARK_KINDS,
	type BenchmarkKind,
	type BenchmarkRequest,
	startBenchmark,
} from "./placeEditor/benchmarkEvent.js";
export { gizmoPalette } from "./placeEditor/gizmoColours.js";
export {
	loadDeskRing,
	PLACE_EDITOR,
	type PlaceEditorModule,
	type ViewMode,
} from "./placeEditor/manifest.js";
export {
	type OutlineWidth,
	type PlaceEditorSettings,
	type ViewportFrameRate,
	type ViewportRenderer,
} from "./placeEditor/settings.js";
export { reportShaders, SHADER_EVENT } from "./placeEditor/shaderEvent.js";
export { viewOptionsOf } from "./placeEditor/viewOptions.js";

/** All there are. */
export const EXTENSIONS: readonly ExtensionManifest[] = [PLACE_EDITOR];
