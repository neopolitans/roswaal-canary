/**
 * Roswaal's extensions, as the editor knows them: parts of the tool that can
 * be turned off, each with its own version.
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
	ExtensionAddition,
	ExtensionManifest,
	ExtensionPage,
	ExtensionRelease,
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
export { PLACE_EDITOR, type PlaceEditorModule } from "./placeEditor/manifest.js";
export {
	antialiasSetting,
	gizmoScale,
	OUTLINE_WIDTHS,
	type OutlineWidth,
	type PlaceEditorSettings,
	type ViewportFrameRate,
	type ViewportRenderer,
} from "./placeEditor/settings.js";
export { reportShaders, SHADER_EVENT } from "./placeEditor/shaderEvent.js";

/** Every extension, in the order Settings lists them. */
export const EXTENSIONS: readonly ExtensionManifest[] = [PLACE_EDITOR];
