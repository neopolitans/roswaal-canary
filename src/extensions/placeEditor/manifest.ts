/** The Place Editor: a place drawn in 3D, in a tab of its own. */

import type { ExtensionManifest } from "../manifest.js";
import { BENCHMARK, DRAWING, GRAPHICS, PENCIL } from "./settings/ownWords.js";
import { PLACE_EDITING, SCENE_VIEW } from "./settings.js";

/** The ring and the menu at the hand, for a graph and a node map: a piece of their own, without the 3D view. */
export const loadDeskRing = () => import("./app/rooms/DeskRing.jsx");
export type { ViewMode } from "./app/viewport/viewModes.js";

export type PlaceEditorModule = typeof import("./app/placeEditorModule.js");

export const PLACE_EDITOR: ExtensionManifest<PlaceEditorModule> = {
	id: "placeEditor",
	formerIds: ["placeViewer"],
	name: "Place Editor",
	legacyOn: "placeViewer",
	groups: [...SCENE_VIEW, ...PLACE_EDITING],
	own: { ...DRAWING, ...PENCIL, ...GRAPHICS, ...BENCHMARK },
	rows: [
		{
			ids: ["room"],
			load: () => import("./settings/DrawingTools.jsx").then((m) => ({ default: m.RoomRow })),
		},
		{
			ids: ["toolNames"],
			load: () => import("./settings/DrawingTools.jsx").then((m) => ({ default: m.NamesRow })),
		},
		{
			ids: ["toolRing"],
			load: () => import("./settings/DrawingTools.jsx").then((m) => ({ default: m.RingRow })),
		},
		{
			ids: ["ringMiddle"],
			load: () => import("./settings/DrawingTools.jsx").then((m) => ({ default: m.RingMiddleRow })),
		},
		{
			ids: ["ringArrange"],
			load: () =>
				import("./settings/DrawingTools.jsx").then((m) => ({ default: m.RingArrangeRow })),
		},
		{
			ids: ["menuIcons"],
			load: () => import("./settings/DrawingTools.jsx").then((m) => ({ default: m.MenuIconsRow })),
		},
		{
			ids: ["menuRows"],
			load: () => import("./settings/DrawingTools.jsx").then((m) => ({ default: m.MenuRowsRow })),
		},
		{
			ids: ["handMenu"],
			load: () => import("./settings/DrawingTools.jsx").then((m) => ({ default: m.HandMenuRow })),
		},
		{
			ids: ["sizeShown"],
			load: () => import("./settings/DrawingTools.jsx").then((m) => ({ default: m.SizeShownRow })),
		},
		{
			ids: ["drawingHand"],
			load: () => import("./settings/DrawingTools.jsx").then((m) => ({ default: m.HandRow })),
		},
		{
			ids: [
				"pencilTry",
				"pencilPressure",
				"pencilStart",
				"pencilLean",
				"pencilGrain",
				"pencilSteady",
				"pencilJoin",
			],
			load: () =>
				import("./settings/PencilSettings.jsx").then((m) => ({ default: m.PencilSettings })),
		},
		{
			ids: ["axisBall"],
			load: () => import("./settings/DrawingTools.jsx").then((m) => ({ default: m.AxisBallRow })),
		},
		{
			ids: ["touchControls"],
			load: () =>
				import("./settings/TouchControls.jsx").then((m) => ({ default: m.TouchControlsRow })),
		},
		{
			ids: ["downloadedAssets"],
			load: () =>
				import("./settings/DownloadedAssets.jsx").then((m) => ({ default: m.DownloadedAssetsRow })),
		},
		{
			ids: ["shadersAhead", "shadersNow"],
			load: () => import("./settings/ShaderRows.jsx").then((m) => ({ default: m.ShaderRows })),
		},
		{
			ids: ["profileImport", "profileExport"],
			load: () => import("./settings/ProfileRows.jsx").then((m) => ({ default: m.ProfileRows })),
		},
		{
			ids: ["memoryUsage"],
			load: () =>
				import("./settings/MemorySection.jsx").then((m) => ({ default: m.MemorySection })),
		},
		{
			ids: [
				"benchmarkRun",
				"benchmarkSmoothness",
				"benchmarkSwitch",
				"benchmarkPixels",
				"benchmarkWarm",
			],
			load: () => import("./settings/BenchmarkRows.jsx").then((m) => ({ default: m.BenchmarkRun })),
		},
		{
			ids: ["benchmarkCompare"],
			load: () =>
				import("./settings/BenchmarkRows.jsx").then((m) => ({ default: m.BenchmarkCompare })),
		},
	],
	forgets: (root) => import("./app/forgetDrawn.js").then(({ forgetDrawn }) => forgetDrawn(root)),
	load: () => import("./app/placeEditorModule.js"),
};
