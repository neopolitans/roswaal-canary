/**
 * The place in 3D: a document tab of its own, its bar where a graph's strip
 * is, and a summary of the place in Properties while nothing is picked.
 *
 * The drawing, the camera and the input are `ViewportController`'s, which App
 * keeps for the session; these lend it the window.
 */

import {
	Fragment,
	type KeyboardEvent as ReactKeyboardEvent,
	type ReactNode,
	type PointerEvent as ReactPointerEvent,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { hint } from "../../../app/actions/keys.js";
import { PLACE, VIEW } from "../../../app/actions/place.js";
import { api } from "../../../app/api.js";
import { PanelHead } from "../../../app/Cards.jsx";
import { useCaptureOn } from "../../../app/captureOn.js";
import { offerColours } from "../../../app/colourSource.js";
import { cx } from "../../../app/cx.js";
import { onColourPreview, onEffectPreview } from "../../../app/effectPreview.js";
import { setEffectsView } from "../../../app/effectsView.js";
import { holdsMemory } from "../../../app/heldMemory.js";
import { isHierarchyAction } from "../../../app/hierarchySelect.js";
import { Icon, type IconName } from "../../../app/icons.jsx";
import { type InsertAim, type InsertUnder, requestInsert } from "../../../app/insertObject.js";
import { asMenuEntries, type InstanceAction, viewMenu } from "../../../app/instanceMenu.js";
import { ifKeyed, wordsHere } from "../../../app/keyboardHere.js";
import { keyboardInset } from "../../../app/keyboardSettle.js";
import { drawsForLastSeen } from "../../../app/lastSeen.js";
import { SIDE_SHEET } from "../../../app/MarkMenu.jsx";
import { Menu, type MenuSheet } from "../../../app/Menu.jsx";
import { motionTime } from "../../../app/motion.js";
import { useNextLayout } from "../../../app/nextLayout.js";
import { Ident, SectionHead, useFold } from "../../../app/PanelParts.jsx";
import { useMedia } from "../../../app/Popout.jsx";
import {
	copyPlaceJson,
	editAsModel,
	requestTreeAction,
	saveModelFile,
	type TreeRequest,
} from "../../../app/placeActions.js";
import { CAMERA_KEEP_MS, cameraKeeper } from "../../../app/placeCamera.js";
import { modelOf, placeKey } from "../../../app/placeFile.js";
import { onPlaceSteps, stepHere, stepsHere } from "../../../app/placeHistory.js";
import { MODEL_FILES, modelsAmong, offerModels } from "../../../app/placeModels.js";
import { onPlaceServer, placeQueueAsked, placeQueueBusy } from "../../../app/placeQueue.js";
import { setShapesWaiting } from "../../../app/placeShapes.js";
import { usePreviewGlobalWind } from "../../../app/previewWindOn.js";
import { useRoswaalObjects, useSketchbookEffect } from "../../../app/roswaalObjectsOn.jsx";
import { SliderField } from "../../../app/SliderField.jsx";
import { setSceneTaker } from "../../../app/sceneCarry.js";
import { editorSide } from "../../../app/secondView/editorSide.js";
import { matches } from "../../../app/settingsList.js";
import { InfoButton } from "../../../app/settingsParts.jsx";
import { offerKeySurface } from "../../../app/showkeys/surfaces.js";
import type { SliderRange } from "../../../app/sliderRange.js";
import { useWorkspaceControls } from "../../../app/Workspace.jsx";
import { VERSION } from "../../../cli/version.js";
import { shownChoices } from "../../manifest.js";
import { startBenchmark } from "../benchmarkEvent.js";
import { MemoryUsage } from "../MemoryUsage.jsx";
import {
	antialiasSetting,
	PLACE_EDITING,
	type PlaceEditorSettings,
	renderScaleLabels,
	SCENE_VIEW,
	VIEWPORT_AMBIENT_LIGHTING,
	VIEWPORT_ANTIALIAS,
	VIEWPORT_BLOOM_RESOLUTIONS,
	VIEWPORT_DEPTH_PATHS,
	VIEWPORT_FRAME_RATES,
	VIEWPORT_LAMP_RESOLUTIONS,
	VIEWPORT_LIGHT_GRIDS,
	VIEWPORT_PARTICLE_RESOLUTIONS,
	VIEWPORT_REFLECTION_UPDATES,
	VIEWPORT_RENDER_SCALES,
	VIEWPORT_RENDERERS,
	VIEWPORT_SHADOW_MAPS,
	VIEWPORT_SKY_PRECISIONS,
	VIEWPORT_SKY_REACHES,
	VIEWPORT_SKY_RESOLUTIONS,
	VIEWPORT_STILL_FRAMES,
	VIEWPORT_SUN_RESOLUTIONS,
	VIEWPORT_TEXTURE_COMPRESSIONS,
	VIEWPORT_TEXTURE_RESOLUTIONS,
	VIEWPORT_UPSCALES,
} from "../settings.js";
import { touchScreen } from "../touch.js";
import { offerViewMemory } from "../viewMemory.js";
import { AutomaticSection, automaticText } from "./AutomaticSection.jsx";
import { shortAuto, useTight } from "./autoFit.js";
import { BrowserCapHint } from "./BrowserCapHint.jsx";
import { effectsViewOf } from "./benchmark/effectGate.js";
import { PROFILE_SETTINGS, recordedSetting } from "./benchmark/result.js";
import { CaptureCountdown, CapturePop, RecordingBadge, useCapture } from "./CaptureMenu.jsx";
import { FileButton } from "./FileButton.jsx";
import { GizmoSection } from "./GizmoSection.jsx";
import { hostReader, type Reading } from "./hostReader.js";
import { IsolateBar, type ModelActions } from "./IsolateBar.jsx";
import { NextViewportBar } from "./NextBar.jsx";
import { RenameOver } from "./RenameOver.jsx";
import { StartLogSection } from "./StartLogSection.jsx";
import { StatsOverlay } from "./StatsOverlay.jsx";
import { saveFile } from "./saveFile.js";
import { placeScene } from "./sceneApi.js";
import { type DrawnIn, drawnIn } from "./sceneDrawn.js";
import { tellViews } from "./second/tells.js";
import { KeyMark } from "./shapes/alone.jsx";
import { isLine } from "./shapes/brushHand.js";
import { shapeGestures } from "./shapes/gestures.js";
import { hasSculpture } from "./shapes/keeping.js";
import { sketchGestures } from "./sketches/gestures.js";
import { GO_TO_SKETCH } from "./sketches/Layers.jsx";
import { SketchProperties, useBeside } from "./sketches/SketchProperties.jsx";
import { TileDock } from "./TileDock.jsx";
import { TouchLayout } from "./TouchLayout.jsx";
import { OrthoMark } from "./ViewBall.jsx";
import { ModeLegends, ViewKeyOverlay, ViewTiles } from "./ViewParts.jsx";
import {
	AB_ROUNDS,
	abFileName,
	abHalfFrames,
	abJson,
	abMeasures,
	abReport,
	abWords,
} from "./viewport/ab.js";
import { antialiasInfo } from "./viewport/antialias.js";
import {
	type AssetProgress,
	assetsMissing,
	assetsPending,
	assetWords,
	unionBoxesText,
} from "./viewport/assetProgress.js";
import {
	type Snap,
	type Stick,
	TOOLS,
	type Tool,
	type ViewportController,
} from "./viewport/controller.js";
import { fader } from "./viewport/fade.js";
import {
	FRAME_GUIDES,
	type FrameHistory,
	gpuTotal,
	graphTop,
	graphY,
} from "./viewport/frameGraph.js";
import {
	MEMORY_KINDS,
	type MemoryUse,
	memoryItemText,
	memoryLine,
	memoryParts,
	memoryText,
	shareText,
} from "./viewport/gpuMemory.js";
import { type HeavyMesh, shortCount } from "./viewport/heaviest.js";
import { downloadFailures, onDownloadFailures } from "./viewport/images.js";
import { STUDIO_TOP } from "./viewport/levels.js";
import { probeCost } from "./viewport/probe.js";
import {
	areaText,
	type CameraPose,
	fpsText,
	type LevelRow,
	levelSettings,
	msText,
	type ProfileResult,
	type ProfileTrail,
	parseCameraPose,
	profileFileName,
	profileJson,
	profilePose,
	profileReport,
	profileVerdict,
	readProfileFile,
	STAGE_HINTS,
	STAGE_LABELS,
	stepCosts,
	trailLast,
	trailText,
} from "./viewport/profile.js";
import { presetLevel, qualityLevel } from "./viewport/quality.js";
import {
	changedFrom,
	DEBUG_PRESETS,
	FEATURE_GROUPS,
	featureOn,
	presetById,
	presetLine,
	QUALITY_PRESETS,
	RENDER_STEPS,
	type RenderFeatures,
	stepOf,
	upToStep,
} from "./viewport/renderFeatures.js";
import { type ShadersNow, shaderWords } from "./viewport/shaderCount.js";
import {
	SOAK_MINUTES,
	soakFileName,
	soakJson,
	soakMinutes,
	soakReport,
	soakWords,
} from "./viewport/soak.js";
import {
	clampSpeed,
	readSpeed,
	SPEED_MAX,
	SPEED_MIN,
	SPEED_STEP,
	speedText,
} from "./viewport/speed.js";
import { startRuns, startText } from "./viewport/startLog.js";
import { sticksGiveWay } from "./viewport/stickHands.js";
import type { TerrainState } from "./viewport/terrain.js";
import {
	heatStyled,
	RENDER_HEAT,
	RENDER_MODES,
	type RenderMode,
	type RenderSettings,
	type RenderStats,
} from "./viewport/view.js";
import { turnGestures, viewGestures, viewWhere } from "./viewport/viewGestures.js";
import {
	type AddUnderAction,
	addUnderSection,
	type PickedMenu,
	type SpaceMenu,
	type ViewMenu,
} from "./viewport/viewMenu.js";

export const GIZMO = 104;
const TOOL_ICON: Record<Tool, IconName> = {
	select: "vpSelect",
	move: "vpMove",
	rotate: "vpRotate",
	scale: "vpScale",
};
/** What each editing tool's handles do, for its button's hint. */
const TOOL_HINT: Record<Tool, string> = {
	select: "",
	move: "drag an arrow to slide what is picked along it",
	rotate: "drag a ring to turn what is picked about its pivot",
	scale:
		"drag a ball to resize: one part along its side, a model or several parts all together; {{Ctrl or }}Both Sides moves both sides at once",
};
/** Said by an editing tool while Enable Place Editing is off. */
const EDITING_OFF =
	"Editing is off: turn on Enable Place Editing in Settings › Place Editor › Editing";

export function useViewport(controller: ViewportController) {
	return useSyncExternalStore(controller.subscribe, controller.getState);
}

export function Viewport({
	controller,
	file,
	refreshKey,
	written,
	onTreeWanted,
	modelActions,
}: {
	controller: ViewportController;
	/** The file shown: the project's place, or a model file open by itself. */
	file: string;
	/** Changes whenever the project tree is read again, which is when to look again. */
	refreshKey: unknown;
	/** The version of the place a change last made: read it again. */
	written?: string | null;
	/**
	 * The menu's Delete, Duplicate or Properties, or what it adds, waits for DataModel's
	 * tree, which runs them (placeActions.ts, insertObject.ts), and none is
	 * mounted: mount one.
	 */
	onTreeWanted?: () => void;
	/** What the bar over a model file offers. */
	modelActions?: ModelActions;
}) {
	const holder = useRef<HTMLDivElement>(null);
	// The menus' Insert model…: the file picker outlives the menu, which closes as it opens.
	const modelInput = useRef<HTMLInputElement>(null);
	const modelAim = useRef<InsertAim | undefined>(undefined);
	const modelUnder = useRef<InsertUnder | undefined>(undefined);
	const [problem, setProblem] = useState<string | null>(null);
	// The file the view has drawn since it was mounted. Until that is the one
	// in front, what is in the view is another's, and is covered.
	const [drawnFile, setDrawnFile] = useState<string | null>(null);
	const state = useViewport(controller);
	// Roswaal's own objects drawn or not as the setting changes, not at the place's next lighting.
	const roswaalObjects = useRoswaalObjects();
	const sketchbookEffect = useSketchbookEffect();
	// And the clouds drifting or still as Preview GlobalWind changes.
	const previewWind = usePreviewGlobalWind();
	const roswaalWas = useRef([roswaalObjects, sketchbookEffect, previewWind]);
	useEffect(() => {
		const [objects, sketchbook, wind] = roswaalWas.current;
		if (objects === roswaalObjects && sketchbook === sketchbookEffect && wind === previewWind)
			return;
		roswaalWas.current = [roswaalObjects, sketchbookEffect, previewWind];
		controller.relight();
	}, [controller, roswaalObjects, sketchbookEffect, previewWind]);
	// What Properties says of Roswaal's effects follows the view: its
	// renderer, its level as Automatic moves it, and the Rendering switches.
	const effects = effectsViewOf(state.backend, state.quality, state.render.features);
	useEffect(() => setEffectsView(controller, effects));
	useEffect(() => () => setEffectsView(controller, null), [controller]);
	// A gradient or a curve dragged in Properties, drawn as it goes.
	useEffect(() => onEffectPreview((preview) => controller.previewEffect(preview)), [controller]);
	// So is a colour being picked; and the picker's dropper takes one from the view.
	useEffect(() => onColourPreview((preview) => controller.previewColour(preview)), [controller]);
	useEffect(() => offerColours(controller.colours), [controller]);
	useEffect(() => drawsForLastSeen(controller.drawNow), [controller]);
	// The scene drawn, as the host sent it, with its file and outline: an edit
	// sends what changed since, and its answer carries that (`sceneDrawn.ts`).
	const drawn = useRef<DrawnIn<ViewportController> | null>(null);
	drawn.current = drawnIn(drawn.current, controller);
	const { scenes } = drawn.current;
	// What the place was last read for, so a version an edit's answer carried is not asked for again.
	const readFor = useRef<{
		controller: ViewportController;
		file: string;
		refreshKey: unknown;
	} | null>(null);

	useEffect(() => {
		if (!holder.current) return;
		return controller.mount({ holder: holder.current });
	}, [controller]);
	useEffect(
		() =>
			offerKeySurface({
				element: () => holder.current,
				main: true,
				subscribe: controller.subscribe,
				doing: () => controller.keysNow().dragging !== null,
				stays: (hand) => {
					const { shaping, sketching, profiling } = controller.getState();
					const mode = shaping ?? sketching;
					// In Build a pen's, which has no wheel; a mouse is told while a key is held.
					if (!mode && hand !== "pen") return false;
					return controller.keysSaid && !(mode?.getState().bare ?? profiling !== null);
				},
				gestures: (ask) => {
					const { shaping, sketching } = controller.getState();
					// First, as a number of the pad is none of the row's; none is said until it is pressed.
					const pad = turnGestures(ask);
					if (shaping) {
						const { tool, points, brush, follows } = shaping.getState();
						const dabs = isLine(brush) && !!brush.dabs;
						const own = shapeGestures(tool, ask, controller.keysSaid, points, dabs, follows);
						return [...pad, ...own];
					}
					if (sketching) {
						const { edit } = sketching.getState();
						const whole = !!edit && edit.mode !== "pick";
						const hand = edit ? "edit" : "draw";
						return [...pad, ...sketchGestures(ask, controller.keysSaid, hand, whole)];
					}
					return [...pad, ...viewGestures(viewWhere(controller), ask)];
				},
			}),
		[controller],
	);
	useEffect(() => tellViews(controller, editorSide()), [controller]);
	useEffect(() => offerViewMemory(() => controller.renderStats()?.memory ?? null), [controller]);
	useEffect(
		() => holdsMemory("the 3D view's page side", () => controller.heldMemory()),
		[controller],
	);
	useEffect(() => {
		controller.treeWanted = onTreeWanted ?? null;
	}, [controller, onTreeWanted]);

	useEffect(
		() => setShapesWaiting((file) => hasSculpture(`${api.projectRoot() ?? ""}|${file}`)),
		[],
	);

	/** Reads the host's place into the view: see `hostReader`. */
	const read = useRef<((how: Reading, stamp: string | null) => void) | null>(null);

	// The one place a scene from the host reaches the view, asked for or carried.
	useEffect(() => {
		const root = () => api.projectRoot() ?? "";
		const model = modelOf(file);
		/** What the file's queue goes by: another's changes are nothing to this view. */
		const project = () => placeKey(file);
		setProblem(null);
		// Where the camera was left, per project and place (placeCamera.ts).
		const camera = cameraKeeper(controller.wholeCamera);
		controller.sceneSteps = scenes.steps;
		scenes.show = (next, from, asShown) => {
			const place = { ...next.scene, outline: next.outline, stamp: next.stamp };
			// A capture's file is named for the place's.
			controller.placeFile = next.file;
			controller.placeProject = root();
			// An edit, or the file saved elsewhere: drawn where it stands, the
			// rows it changed replaced, rather than the place loaded again.
			if (from?.file === next.file) controller.updatePlace(place, asShown);
			else controller.setPlace(place);
			camera.shown(root(), next.file);
			setDrawnFile(next.file);
			setProblem(null);
		};
		const keepCamera = () => camera.keep();
		const keepWhenHidden = () => {
			if (document.visibilityState === "hidden") camera.keep();
		};
		const keeping = setInterval(keepCamera, CAMERA_KEEP_MS);
		addEventListener("pagehide", keepCamera);
		document.addEventListener("visibilitychange", keepWhenHidden);
		// An undo, a redo or a drag is on screen before its answer (placeQueue.ts).
		// While any waits, each answer's scene is held and not shown: the place
		// between two of them would move the parts back for a moment.
		scenes.waits = () => placeQueueBusy(project());
		const closeTaker = setSceneTaker(scenes);
		const reader = hostReader({
			project,
			busy: () => placeQueueBusy(project()),
			asked: () => placeQueueAsked(project()),
			scenes,
			showHost: () => controller.showHost(),
			placeIfChanged: (known, outline) => api.placeIfChanged(known, outline, model),
			place: () => api.place(model),
			placeScene,
			setProblem,
		});
		read.current = reader.run;
		const stop = onPlaceServer(reader.heard);
		return () => {
			camera.keep();
			clearInterval(keeping);
			removeEventListener("pagehide", keepCamera);
			document.removeEventListener("visibilitychange", keepWhenHidden);
			reader.close();
			read.current = null;
			stop();
			closeTaker();
		};
	}, [controller, scenes, file]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: refreshKey and written are when to read the place again.
	useEffect(() => {
		// Told only of a change made here (`written`), not that the project was
		// read again: the version that change made is then the place's.
		const edited =
			readFor.current?.controller === controller &&
			readFor.current.file === file &&
			readFor.current.refreshKey === refreshKey;
		readFor.current = { controller, file, refreshKey };
		read.current?.("changed", edited && written ? written : null);
	}, [controller, file, refreshKey, written]);

	const rise = useFade<HTMLSpanElement>();
	const touch = useRef<HTMLDivElement>(null);
	const drawing = state.shaping !== null || state.sketching !== null;
	useEffect(() => {
		if (!drawing || !touch.current) return;
		return sticksGiveWay(
			touch.current,
			() => holder.current?.querySelector<HTMLElement>("canvas") ?? null,
		);
	}, [drawing]);
	const shown = problem ?? state.error;
	const covered = drawnFile !== file && (drawnFile !== null || modelOf(file) !== null);
	return (
		<div className="viewport">
			<div className="vp-holder" ref={holder} />
			{shown && !covered && <p className="vp-problem">{shown}</p>}
			{state.statsOverlay && <StatsOverlay controller={controller} />}
			<RenameOver controller={controller} />
			{covered && (
				<div className="vp-cover" role="status">
					<p>{problem ?? `Reading ${file.split("/").pop()}…`}</p>
				</div>
			)}
			{!covered && <IsolateBar controller={controller} modelActions={modelActions} />}
			{state.menu && (
				<ViewContextMenu
					menu={state.menu}
					controller={controller}
					onTreeWanted={onTreeWanted}
					onInsertModel={(aim, under) => {
						modelAim.current = aim;
						modelUnder.current = under;
						modelInput.current?.click();
					}}
				/>
			)}
			<input
				ref={modelInput}
				type="file"
				accept={MODEL_FILES}
				multiple
				hidden
				onChange={(event) => {
					const files = modelsAmong(event.target.files);
					event.target.value = "";
					if (
						files.length > 0 &&
						offerModels(files, Date.now(), modelAim.current, modelUnder.current) === "waiting"
					)
						onTreeWanted?.();
				}}
			/>
			<ViewKeyOverlay controller={controller} />
			<div className="vp-touch" ref={touch}>
				<TouchStick stick="move" label="Move" controller={controller} />
				<span className="vp-touch-right">
					<span className="vp-rise" ref={rise}>
						<RiseButton rise={1} label="Up" controller={controller} />
						<RiseButton rise={-1} label="Down" controller={controller} />
					</span>
					<TouchStick stick="look" label="Look round" controller={controller} />
				</span>
			</div>
			<TouchLayout touch={touch} controller={controller} />
		</div>
	);
}

/** What is sketched where the menu was opened: over the rest of it. */
const sketchedSection = ({ sketched }: ViewMenu, controller: ViewportController) =>
	sketched
		? [
				{
					label: sketched.name,
					entries: [
						{
							label: GO_TO_SKETCH.label,
							icon: "sketch" as const,
							title: GO_TO_SKETCH.title,
							run: () => controller.goToSketch(sketched.id),
						},
					],
				},
			]
		: [];

/**
 * The menu over the view, where a long press was let go or the right-click
 * was: for what is picked, or on empty space for adding to Workspace.
 */
function ViewContextMenu({
	menu,
	...rest
}: {
	menu: ViewMenu;
	controller: ViewportController;
	onTreeWanted?: () => void;
	onInsertModel: (aim: InsertAim | undefined, under?: InsertUnder) => void;
}) {
	// On a phone held sideways, over the rails from the side.
	const sideways = useMedia(SIDE_SHEET);
	const sheet = useNextLayout() && sideways ? "side" : undefined;
	if (menu.kind === "sketched")
		return (
			<Menu
				at={{ x: menu.x, y: menu.y }}
				label={menu.label}
				className={cx("vp-context-menu", menu.touch && "vp-context-menu--touch")}
				sheet={sheet}
				onClose={() => rest.controller.closeMenu()}
				sections={sketchedSection(menu, rest.controller)}
			/>
		);
	return menu.kind === "space" ? (
		<AddMenu menu={menu} sheet={sheet} {...rest} />
	) : (
		<PickedMenuView menu={menu} sheet={sheet} {...rest} />
	);
}

/**
 * The menu on empty space, Terrain or the sky, with Select or another tool
 * on: what DataModel adds to Workspace, put where the press was. Each goes
 * through DataModel's tree, which asks to turn on Enable Place Editing where
 * it is off (insertObject.ts, placeModels.ts).
 */
function AddMenu({
	menu,
	sheet,
	controller,
	onTreeWanted,
	onInsertModel,
}: {
	menu: SpaceMenu & Pick<ViewMenu, "sketched">;
	sheet?: MenuSheet;
	controller: ViewportController;
	onTreeWanted?: () => void;
	onInsertModel: (aim: InsertAim | undefined, under?: InsertUnder) => void;
}) {
	const insert = (className?: string) => {
		const ask = { workspace: true, aim: menu.aim, ...(className ? { className } : {}) };
		if (requestInsert(null, Date.now(), ask) === "waiting") onTreeWanted?.();
	};
	return (
		<Menu
			at={{ x: menu.x, y: menu.y }}
			label={menu.label}
			className={cx("vp-context-menu", menu.touch && "vp-context-menu--touch")}
			sheet={sheet}
			onClose={() => controller.closeMenu()}
			sections={[
				...sketchedSection(menu as ViewMenu, controller),
				{
					label: menu.label,
					entries: [
						{
							label: "Add Part",
							icon: "instance",
							title: "A Part, where you pressed",
							run: () => insert("Part"),
						},
						{
							label: "Insert…",
							icon: "plus",
							title: "Pick a class to add, where you pressed",
							run: () => insert(),
						},
					],
				},
				{
					entries: [
						{
							label: "Insert Model…",
							icon: "folderOpen",
							title: "A .rbxm or .rbxmx file, where you pressed",
							run: () => onInsertModel(menu.aim),
						},
					],
				},
			]}
		/>
	);
}

/**
 * The menu for what is picked in the view: DataModel's entries for an
 * instance (instanceMenu.ts), and what Alt and a click would pick there,
 * where a press kept what was picked. Copy as JSON writes within the tap
 * that chose it, as Safari asks.
 *
 * After Properties, the menu on empty space's Add Part, Insert… and Insert
 * model…, adding in the picked instance the press was on (`menu.under`),
 * where the press was. DataModel's tree adds them, asking to turn on Enable
 * Place Editing where it is off, and picks what it made.
 */
function PickedMenuView({
	menu,
	sheet,
	controller,
	onTreeWanted,
	onInsertModel,
}: {
	menu: PickedMenu & Pick<ViewMenu, "sketched">;
	sheet?: MenuSheet;
	controller: ViewportController;
	onTreeWanted?: () => void;
	onInsertModel: (aim: InsertAim | undefined, under?: InsertUnder) => void;
}) {
	const { stamp, items } = menu;
	const indexes = [...items];
	const tree = (action: TreeRequest["action"]) => {
		if (requestTreeAction({ action, stamp, indexes }) === "waiting") onTreeWanted?.();
	};
	const runs: Record<InstanceAction, () => void> = {
		properties: () => tree("properties"),
		rename: () => controller.onRename?.(),
		duplicate: () => tree("duplicate"),
		duplicateInPlace: () => tree("duplicateInPlace"),
		tile: () => controller.startTile(indexes),
		group: () => tree("group"),
		groupFolder: () => tree("groupFolder"),
		ungroup: () => tree("ungroup"),
		copyJson: () => void copyPlaceJson(stamp, indexes),
		isolate: () => controller.isolate(indexes),
		save: () => void saveModelFile(stamp, indexes),
		editModel: () => void editAsModel(stamp, indexes),
		editShape: () => controller.editShapes({ stamp, items }),
		brushTip: () => controller.editShapes({ stamp, items, as: "tip" }),
		delete: () => tree("delete"),
		selectChildren: () => tree("selectChildren"),
		selectDescendants: () => tree("selectDescendants"),
		selectParent: () => tree("selectParent"),
		selectAncestors: () => tree("selectAncestors"),
	};
	const entryOf = (action: InstanceAction) => {
		const problem = isHierarchyAction(action) && controller.hierarchyProblem(items, action);
		return { run: runs[action], ...(problem ? { disabled: true, title: problem } : {}) };
	};
	const under = { index: menu.under.index, stamp };
	const insert = (className?: string) => {
		const ask = {
			under,
			...(menu.aim ? { aim: menu.aim } : {}),
			...(className ? { className } : {}),
		};
		if (requestInsert(null, Date.now(), ask) === "waiting") onTreeWanted?.();
	};
	const adds: Record<AddUnderAction, () => void> = {
		part: () => insert("Part"),
		class: () => insert(),
		model: () => onInsertModel(menu.aim, under),
	};
	const add = addUnderSection(menu.under.name);
	const inner = menu.inner;
	const shared = viewMenu(
		controller.ungroups(items),
		items.length === 1,
		controller.areShapes(items),
		controller.areTips(items),
	).map((entries, i) => ({
		entries: [
			...(i === 0 && inner
				? [
						{
							key: "inner",
							label: `Select ${inner.name}`,
							icon: "vpSelect" as const,
							title: `Pick it${ifKeyed(", as Alt and a click do")}`,
							run: () => controller.pickInner(),
						},
					]
				: []),
			...asMenuEntries(entries, entryOf),
		],
	}));
	const sections = [
		...sketchedSection(menu as ViewMenu, controller),
		shared[0],
		{
			label: add.label,
			entries: add.entries.map(({ action, ...entry }) => ({ ...entry, run: adds[action] })),
		},
		...shared.slice(1),
	];
	return (
		<Menu
			at={{ x: menu.x, y: menu.y }}
			label={menu.label}
			className={cx("vp-context-menu", menu.touch && "vp-context-menu--touch")}
			sheet={sheet}
			onClose={() => controller.closeMenu()}
			sections={sections}
		/>
	);
}

/**
 * Fades a touch control a while after the last touch in it lets go, and wakes
 * it at the next; and keeps the browser's own press (a selection, its loupe, a
 * zoom, a callout) off it. The class goes straight on the element, so the viewport does
 * not draw again for it.
 */
export function useFade<T extends HTMLElement>() {
	const area = useRef<T>(null);
	useEffect(() => {
		const el = area.current;
		if (!el) return;
		const f = fader((faded) => el.classList.toggle("vp-faded", faded));
		const down = (e: PointerEvent) => f.down(e.pointerId);
		const up = (e: PointerEvent) => f.up(e.pointerId);
		const ends = ["pointerup", "pointercancel", "lostpointercapture"] as const;
		el.addEventListener("pointerdown", down, true);
		for (const end of ends) el.addEventListener(end, up, true);
		// Safari: a thumb held hard on a stick started a text selection, its
		// loupe or a zoom (an iPhone, 23 Dec 2026); touch-action and
		// user-select alone do not stop them. The touch's own default does,
		// and the pointer events the stick reads still come.
		const hold = (e: Event) => e.preventDefault();
		el.addEventListener("touchstart", hold, { passive: false });
		el.addEventListener("touchmove", hold, { passive: false });
		el.addEventListener("contextmenu", hold);
		return () => {
			f.stop();
			el.removeEventListener("pointerdown", down, true);
			for (const end of ends) el.removeEventListener(end, up, true);
			el.removeEventListener("touchstart", hold);
			el.removeEventListener("touchmove", hold);
			el.removeEventListener("contextmenu", hold);
			el.classList.remove("vp-faded");
		};
	}, []);
	return area;
}

/** How far a stick's knob goes from the middle, in pixels. */
const STICK_REACH = 44;

/**
 * A touch stick, where a touch screen has no keys: a ring and a knob, pushed
 * as far as the ring in any direction, back to the middle when let go.
 */
function TouchStick({
	stick,
	label,
	controller,
}: {
	stick: Stick;
	label: string;
	controller: ViewportController;
}) {
	const knob = useRef<HTMLSpanElement>(null);
	const area = useFade<HTMLSpanElement>();
	const held = useRef<{ id: number; x: number; y: number } | null>(null);
	const push = (e: ReactPointerEvent) => {
		const at = held.current;
		if (!at || e.pointerId !== at.id) return;
		let dx = e.clientX - at.x;
		let dy = e.clientY - at.y;
		const d = Math.hypot(dx, dy);
		if (d > STICK_REACH) {
			dx *= STICK_REACH / d;
			dy *= STICK_REACH / d;
		}
		if (knob.current) knob.current.style.transform = `translate(${dx}px, ${dy}px)`;
		// A little give in the middle, so a resting thumb does not drift.
		const k = d < 6 ? 0 : 1 / STICK_REACH;
		controller.setStick(stick, dx * k, dy * k);
	};
	const end = (e: ReactPointerEvent) => {
		if (held.current?.id !== e.pointerId) return;
		held.current = null;
		if (knob.current) knob.current.style.transform = "";
		controller.setStick(stick, 0, 0);
	};
	return (
		<span
			className="vp-stick"
			ref={area}
			role="img"
			aria-label={label}
			title={label}
			onPointerDown={(e) => {
				e.currentTarget.setPointerCapture(e.pointerId);
				const box = e.currentTarget.getBoundingClientRect();
				held.current = {
					id: e.pointerId,
					x: box.left + box.width / 2,
					y: box.top + box.height / 2,
				};
				push(e);
			}}
			onPointerMove={push}
			onPointerUp={end}
			onPointerCancel={end}
		>
			<span className="vp-stick-knob" ref={knob} />
		</span>
	);
}

/** Up or down, for as long as it is held: Q and E, for a touch screen. */
export function RiseButton({
	rise,
	label,
	controller,
}: {
	rise: number;
	label: string;
	controller: ViewportController;
}) {
	const stop = () => controller.setRise(0);
	// In a frame while they follow the camera, so the two are told apart.
	const camera = useViewport(controller).riseBy === "camera";
	return (
		<button
			type="button"
			className="vp-rise-button"
			aria-label={label}
			title={label}
			onPointerDown={(e) => {
				e.currentTarget.setPointerCapture(e.pointerId);
				controller.setRise(rise);
			}}
			onPointerUp={stop}
			onPointerCancel={stop}
			onContextMenu={(e) => e.preventDefault()}
		>
			{camera ? (
				<Icon name="vpRiseCamera" size={28} rotate={rise > 0 ? 0 : 180} />
			) : (
				<Icon name="chevron" size={18} rotate={rise > 0 ? 180 : 0} />
			)}
		</button>
	);
}

/** The Move and Rotate Snaps: on or off, and the step each keeps to. */
export function SnapFields({
	snap,
	controller,
	plane = true,
}: {
	snap: Snap;
	controller: ViewportController;
	/** Whether Plane is among them: the New Layout shows it for Move alone. */
	plane?: boolean;
}) {
	const step = (value: string, set: (n: number) => void) => {
		const n = Number(value);
		if (Number.isFinite(n) && n > 0) set(n);
	};
	return (
		<>
			<label className="vp-snap">
				<input
					type="checkbox"
					checked={snap.moveOn}
					aria-label="Snap moves"
					onChange={(e) => controller.setSnap({ moveOn: e.target.checked })}
				/>
				<Icon name="vpMove" size={14} />
				<input
					className="vp-step"
					type="number"
					inputMode="decimal"
					min={0.001}
					step={0.5}
					defaultValue={snap.move}
					aria-label="Move Snap, in studs"
					onChange={(e) => step(e.target.value, (move) => controller.setSnap({ move }))}
				/>
				<span>studs</span>
			</label>
			<label className="vp-snap">
				<input
					type="checkbox"
					checked={snap.rotateOn}
					aria-label="Snap turns"
					onChange={(e) => controller.setSnap({ rotateOn: e.target.checked })}
				/>
				<Icon name="vpRotate" size={14} />
				<input
					className="vp-step"
					type="number"
					inputMode="decimal"
					min={1}
					step={5}
					defaultValue={snap.rotate}
					aria-label="Rotate Snap, in degrees"
					onChange={(e) => step(e.target.value, (rotate) => controller.setSnap({ rotate }))}
				/>
				<span>°</span>
			</label>
			{plane && (
				<label
					className="vp-snap"
					title="Plane: a part dragged by itself slides across the height it was taken at, rather than resting on what is under the pointer"
				>
					<input
						type="checkbox"
						checked={snap.plane}
						aria-label="Drag on a plane"
						onChange={(e) => controller.setSnap({ plane: e.target.checked })}
					/>
					<span>Plane</span>
				</label>
			)}
		</>
	);
}

/** The Speed slider's usual span: dragged within it, typed past it to SPEED_MAX. */
const SPEED_RANGE: SliderRange = { min: SPEED_MIN, max: 10, soft: true };

/**
 * How fast the camera flies: a slider as Properties' numbers are, dragged
 * sideways, or tapped to type (the author found a typed field hard to use
 * on a touch screen, 22 Dec 2026). Shift+scroll sets it too, which it follows.
 */
export function SpeedField({
	speed,
	controller,
}: {
	speed: number;
	controller: ViewportController;
}) {
	const [typing, setTyping] = useState(false);
	const field = useRef<HTMLInputElement>(null);
	// Not while it is being typed in, which would take the text from under the caret.
	useEffect(() => {
		const el = field.current;
		if (el && el !== document.activeElement) el.value = speedText(speed);
	}, [speed]);
	return (
		<label className="vp-snap vp-speed-field" title={speedTitle()}>
			<span>Speed</span>
			{typing ? (
				<input
					ref={field}
					className="vp-step"
					type="number"
					inputMode="decimal"
					min={SPEED_MIN}
					max={SPEED_MAX}
					step={SPEED_STEP}
					defaultValue={speedText(speed)}
					aria-label="Camera speed"
					autoFocus
					onChange={(e) => {
						const n = readSpeed(e.target.value);
						if (n !== null) controller.setSpeed(n);
					}}
					onKeyDown={(e) => {
						if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
						e.stopPropagation();
					}}
					onBlur={() => setTyping(false)}
				/>
			) : (
				<span className="vp-speed-slider">
					<SliderField
						label="Camera speed"
						range={SPEED_RANGE}
						value={speed}
						text={speedText(speed)}
						whole={false}
						begin={async () => true}
						commit={async (value) => controller.setSpeed(clampSpeed(value))}
						onType={() => setTyping(true)}
					/>
				</span>
			)}
			<span>×</span>
		</label>
	);
}

const speedTitle = () =>
	`How fast the camera flies${ifKeyed(", with WASD. Shift+scroll changes it too")}.`;

/** One of the bar's tiles: a large icon over its name, after Studio's compact bar. */
export function Tile({
	icon,
	label,
	short,
	title,
	on,
	disabled,
	caret,
	className,
	keys,
	onClick,
	...rest
}: {
	icon: IconName;
	label: string;
	/** What it says under its glyph, where its name is too long for that. */
	short?: string;
	title: string;
	on?: boolean;
	disabled?: boolean;
	caret?: boolean;
	/** The key that does it, small in its corner. */
	keys?: string;
	onClick?: () => void;
	role?: string;
	className?: string;
	"aria-checked"?: boolean;
	"aria-pressed"?: boolean;
	"aria-haspopup"?: "menu";
	"aria-expanded"?: boolean;
}) {
	return (
		<button
			type="button"
			className={cx("vp-tile", on && "on", className)}
			title={title}
			aria-label={label}
			aria-keyshortcuts={keys}
			disabled={disabled}
			onClick={onClick}
			{...rest}
		>
			<span className="vp-tile-icon">
				<Icon name={icon} size={22} />
				{caret && <Icon name="chevron" size={9} className="vp-caret" />}
			</span>
			<span className="vp-tile-label">{short ?? label}</span>
			{keys && <KeyMark keys={keys} />}
		</button>
	);
}

/** The viewport's bar, where a graph's strip is: the tools, framing, the cards, and the camera's speed. */
/**
 * How much of the bar the on-screen keyboard covers, while a field in `box`
 * has it: the bar rises above it, so the field being typed in can be seen
 * (the author, on an iPad, 22 Dec 2026). Nought otherwise.
 */
export function useKeyboardOver(box: React.RefObject<HTMLElement | null>): number {
	const [over, setOver] = useState(0);
	useEffect(() => {
		const visible = window.visualViewport;
		if (!visible) return;
		let frame = 0;
		const read = () => {
			const here = !!box.current?.contains(document.activeElement);
			setOver(here ? keyboardInset(visible, window.innerHeight) : 0);
		};
		const measure = () => {
			window.cancelAnimationFrame(frame);
			frame = window.requestAnimationFrame(read);
		};
		// The keyboard rising: some iPads (an A12X, 23 Dec 2026) send no resize
		// while it slides up, only once something is typed, so the bar stayed
		// under it until then. For a second after a field takes focus, it is
		// read every frame, and the bar follows the keyboard up.
		let watch = 0;
		const rising = (e: FocusEvent) => {
			measure();
			if (!box.current?.contains(e.target as Node | null)) return;
			window.cancelAnimationFrame(watch);
			const until = performance.now() + 1000;
			const step = () => {
				read();
				if (performance.now() < until) watch = window.requestAnimationFrame(step);
			};
			watch = window.requestAnimationFrame(step);
		};
		visible.addEventListener("resize", measure);
		visible.addEventListener("scroll", measure);
		document.addEventListener("focusin", rising);
		document.addEventListener("focusout", measure);
		return () => {
			window.cancelAnimationFrame(frame);
			window.cancelAnimationFrame(watch);
			visible.removeEventListener("resize", measure);
			visible.removeEventListener("scroll", measure);
			document.removeEventListener("focusin", rising);
			document.removeEventListener("focusout", measure);
		};
	}, [box]);
	return over;
}

export function ViewportBar({ controller }: { controller: ViewportController }) {
	const state = useViewport(controller);
	const gizmo = useRef<HTMLDivElement>(null);
	const rotation = useRef<HTMLSpanElement>(null);
	const position = useRef<HTMLSpanElement>(null);
	const rate = useRef<HTMLSpanElement>(null);
	useEffect(() => {
		if (!gizmo.current || !rotation.current || !rate.current) return;
		return controller.mountCorner({
			gizmo: gizmo.current,
			rotation: rotation.current,
			position: position.current ?? undefined,
			rate: rate.current,
		});
	}, [controller]);
	const cards = useWorkspaceControls();
	/** The snaps behind a tile, where the bar has no room for them: open, and where. */
	const [snapAt, setSnapAt] = useState<number | null>(null);
	const dock = useRef<HTMLDivElement>(null);
	const pop = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (snapAt === null) return;
		const away = (e: PointerEvent) => {
			const target = e.target as Element;
			if (!pop.current?.contains(target) && !target.closest?.(".vp-snap-tile")) setSnapAt(null);
		};
		addEventListener("pointerdown", away);
		return () => removeEventListener("pointerdown", away);
	}, [snapAt]);
	const [undoCount, redoCount] = useSyncExternalStore(onPlaceSteps, stepsHere).split("|");
	const canUndo = undoCount !== "0";
	const canRedo = redoCount !== "0";
	// Capture, where Settings has it on: a canary test.
	const captureOn = useCaptureOn();
	const capture = useCapture(controller);
	const [captureOpen, setCaptureOpen] = useState(false);
	const captureWrap = useRef<HTMLSpanElement>(null);
	useEffect(() => {
		if (!captureOpen) return;
		const away = (e: PointerEvent) => {
			if (!captureWrap.current?.contains(e.target as Element)) setCaptureOpen(false);
		};
		addEventListener("pointerdown", away);
		return () => removeEventListener("pointerdown", away);
	}, [captureOpen]);
	const recording = state.capture?.kind === "video";
	const counting = state.capture?.kind === "countdown";
	// Over the view, not in the bar: the countdown in its middle, the badge at its top.
	const captureHost = recording || counting ? controller.captureHost() : null;
	const snapTitle =
		"Snapping, for dragging the handles: Move and Scale in studs, Rotate in degrees";
	// Any screen that takes a finger: an iPad with a trackpad attached says its pointer is fine.
	const finger =
		touchScreen() || (typeof navigator !== "undefined" && navigator.maxTouchPoints > 0);
	const popTitle = "Snapping, and the camera's speed";
	const keyboard = useKeyboardOver(dock);
	return (
		// The bar centred in the window, as the view is, with the axes and the
		// readout standing on its right-hand end: none of them moves when a card
		// opens or shuts. Above the on-screen keyboard while one of its fields has it.
		<div
			className={cx(
				"vp-dock",
				(state.tiling || state.shaping || state.sketching) && "vp-dock--away",
			)}
			ref={dock}
			style={
				keyboard > 0 ? ({ "--vp-keyboard": `${keyboard}px` } as React.CSSProperties) : undefined
			}
		>
			{state.tiling &&
				createPortal(
					<TileDock controller={controller} session={state.tiling} />,
					controller.captureHost() ?? document.body,
				)}
			{/* Sculpt and Sketch are the New Layout's, whichever this is. */}
			{(state.shaping || state.sketching) &&
				createPortal(
					<NextViewportBar controller={controller} onEditingWanted={async () => state.editable} />,
					controller.captureHost() ?? document.body,
				)}
			{captureHost &&
				createPortal(
					<>
						<RecordingBadge
							state={state.capture}
							said={capture.recordingAs}
							onStop={() => void capture.stop()}
						/>
						<CaptureCountdown at={counting ? capture.counting : null} onCancel={capture.cancel} />
					</>,
					captureHost,
				)}
			<div className="vp-above">
				<div className="vp-above-left">
					<ShaderCard shaders={state.shaders} />
					<AssetCard assets={state.assets} boxed={state.summary?.unionBoxes ?? 0} />
					<RenderBadge render={state.render} />
					<OrthoMark controller={controller} />
					{state.handleNote && (
						<div className="vp-render-badge vp-handle-note" role="status">
							{state.handleNote}
						</div>
					)}
				</div>
				<div className="vp-cluster">
					<div className="vp-gizmo" ref={gizmo}>
						<svg
							width={GIZMO}
							height={GIZMO}
							viewBox={`${-GIZMO / 2} ${-GIZMO / 2} ${GIZMO} ${GIZMO}`}
							aria-label="View axes: click an end to look along it, drag to orbit"
						/>
					</div>
					<div className="vp-corner">
						<span
							className="vp-rot"
							ref={rotation}
							title="The camera's rotation, as Roblox's Orientation reads it: X, Y, Z, in degrees"
						/>
						<span
							className="vp-rot vp-pos"
							ref={position}
							title="Where the camera is in the world, as Roblox's Position reads it: X, Y, Z, in studs"
						/>
						<span
							className="vp-fps"
							ref={rate}
							title="Frames a second while the view moves, and what draws it. Nothing is drawn while nothing changes."
						/>
					</div>
				</div>
			</div>
			<div className="side-strip tool-group vp-bar" role="toolbar" aria-label="Viewport">
				<span className="vp-group" role="radiogroup" aria-label="Tool">
					{TOOLS.map(([id, label]) => (
						<Tile
							key={id}
							icon={TOOL_ICON[id]}
							label={label}
							title={
								id === "select"
									? `${hint(label, VIEW[id])}; again for the camera alone`
									: state.editable
										? id === "scale" && state.pivotEdit
											? `${label}. Not while Edit Pivot is on: Move's arrows and Rotate's rings move and turn the pivot`
											: `${hint(label, VIEW[id])}: ${wordsHere(TOOL_HINT[id])}`
										: `${label}. ${EDITING_OFF}`
							}
							role="radio"
							aria-checked={state.tool === id}
							on={state.tool === id}
							disabled={(id !== "select" && !state.editable) || (id === "scale" && state.pivotEdit)}
							onClick={() => controller.chooseTool(id)}
						/>
					))}
				</span>
				{/* A left-drag's box, where a finger orbits: a toggle, as the graph's Add to selection is. */}
				{finger && (
					<Tile
						icon="vpBox"
						label="Box"
						title="Box select: one finger draws a box that adds what it takes in, and a tap adds or takes away. Two fingers still move the camera."
						on={state.boxSelect}
						aria-pressed={state.boxSelect}
						onClick={() => controller.setBoxSelect(!state.boxSelect)}
					/>
				)}
				{state.tool === "scale" && state.editable && (
					<Tile
						icon="vpBothSides"
						label="Both Sides"
						title={`Scale moves both sides at once${ifKeyed(", as Ctrl does")}`}
						on={state.scaleBoth}
						aria-pressed={state.scaleBoth}
						onClick={() => controller.setScaleBoth(!state.scaleBoth)}
					/>
				)}
				<Tile
					icon="shapes"
					label="Shape"
					title={
						controller.hasShapes()
							? hint("Shape: go on with the shapes that are not in the place yet", VIEW.shapes)
							: hint("Shape: draw paths, ropes and rings out of parts", VIEW.shapes)
					}
					className={cx(controller.hasShapes() && "shapes-kept")}
					onClick={() => controller.act("shapes")}
				/>
				<Tile
					icon="sketch"
					label="Sketch"
					title={hint(
						"Sketch: draw on papers and on what is here. It is never part of the place",
						VIEW.sketches,
					)}
					onClick={() => controller.act("sketches")}
				/>
				{/* Esc's job, where a touch screen has no keys. */}
				<span className="vp-clear">
					<Tile
						icon="close"
						label="Clear Selection"
						title={hint("Clear the selection", VIEW.clear)}
						disabled={!state.picked}
						onClick={() => controller.clear()}
					/>
				</span>
				{/* Ctrl+Z's and Ctrl+Y's, likewise: the place's own history. */}
				<Tile
					icon="undo"
					label="Undo"
					title={hint("Undo the last change to the place", PLACE.undo)}
					disabled={!canUndo}
					onClick={() => stepHere("undo")}
				/>
				<Tile
					icon="redo"
					label="Redo"
					title={hint("Redo it", PLACE.redo)}
					disabled={!canRedo}
					onClick={() => stepHere("redo")}
				/>
				<span className="vp-rule" />
				<span className="vp-snaps" title={snapTitle}>
					<SnapFields snap={state.snap} controller={controller} />
				</span>
				<span
					className="vp-snap-tile"
					onClickCapture={(e) => {
						// The tile's own place in the bar: its wrapper draws no box of its own.
						const left = (e.target as Element).closest<HTMLElement>(".vp-tile")?.offsetLeft ?? 0;
						setSnapAt((was) => (was === null ? left : null));
					}}
				>
					<Tile
						icon="vpSnap"
						label="Snap"
						title={popTitle}
						caret
						on={snapAt !== null}
						aria-pressed={snapAt !== null}
					/>
				</span>
				{snapAt !== null && (
					<div className="vp-snap-pop" ref={pop} style={{ left: snapAt }}>
						<span className="vp-snap-rows" title={snapTitle}>
							<SnapFields snap={state.snap} controller={controller} />
						</span>
						<SpeedField speed={state.speed} controller={controller} />
					</div>
				)}
				{/* Beside the steps a drag keeps to: how the handles stand, not a tool of their own. */}
				<Tile
					icon="vpPivot"
					label="Edit Pivot"
					title={
						!state.editable
							? `Edit Pivot. ${EDITING_OFF}`
							: state.pivotNote
								? `Edit Pivot. ${state.pivotNote}`
								: "Edit Pivot: Move's arrows move the pivot of what is picked, and Rotate's rings turn it"
					}
					// Greyed for a Folder, which has no pivot; still there to turn off if it is on.
					disabled={!state.editable || (state.pivotNote !== null && !state.pivotEdit)}
					on={state.pivotEdit}
					aria-pressed={state.pivotEdit}
					onClick={() => controller.setPivotEdit(!state.pivotEdit)}
				/>
				<Tile
					icon={state.space === "world" ? "vpGlobe" : "instance"}
					label={state.space === "world" ? "Global" : "Object"}
					title={
						state.editable
							? hint("The handles' axes: the object's own, or the world's", VIEW.space)
							: `The handles' axes. ${EDITING_OFF}`
					}
					disabled={!state.editable}
					onClick={() => controller.setSpace(state.space === "world" ? "object" : "world")}
				/>
				{/* Part, Material, Color, Group, Lock and Anchor come back here once
				    they work: greyed, they crowded the bar (the author, 16 Dec 2026). */}
				<span className="vp-rule" />
				<Tile
					icon="locate"
					label="Focus"
					title={hint(controller.focusSaid(), VIEW.focus)}
					onClick={() => controller.act("focus")}
				/>
				<Tile
					icon="fit"
					label="Fit All"
					title={hint("Frame the whole place", VIEW.fit)}
					onClick={() => controller.fitAll()}
				/>
				<span className="vp-rule" />
				<Tile
					icon="vpExplorer"
					label="Explorer"
					title="Show or hide the Project card, with DataModel"
					aria-pressed={cards.cardShown("tree")}
					on={cards.cardShown("tree")}
					onClick={() => cards.toggleCard("tree")}
				/>
				<Tile
					icon="vpProperties"
					label="Properties"
					title="Show or hide Properties"
					aria-pressed={cards.cardShown("properties")}
					on={cards.cardShown("properties")}
					onClick={() => cards.toggleCard("properties")}
				/>
				{(captureOn || recording || counting) && (
					<span className="vp-capture" ref={captureWrap}>
						{counting ? (
							<Tile
								icon="close"
								label="Cancel"
								title="Cancel the countdown: nothing is recorded"
								on
								onClick={capture.cancel}
							/>
						) : recording ? (
							<Tile
								icon="close"
								label="Stop"
								title="Stop recording, and save the video"
								on
								onClick={() => void capture.stop()}
							/>
						) : (
							<Tile
								icon="vpCapture"
								label="Capture"
								title="A screenshot or a video of the place"
								caret
								on={captureOpen}
								aria-pressed={captureOpen}
								onClick={() => setCaptureOpen((was) => !was)}
							/>
						)}
						{captureOpen && !recording && !counting && (
							<CapturePop
								controller={controller}
								capture={capture}
								busy={state.capture !== null || state.profiling !== null}
								onClose={() => setCaptureOpen(false)}
							/>
						)}
					</span>
				)}
				<span className="vp-rule" />
				<span className="vp-speed">
					<SpeedField speed={state.speed} controller={controller} />
				</span>
			</div>
		</div>
	);
}

/** Rows as an instance's Properties draws them: a name, and its value. */
/**
 * GPU memory as one bar split by what holds it, as a phone's storage page
 * draws it, its rows beneath both the key and the figures: each part's
 * colour, name, amount and share. Parts keep their order and colour as the
 * amounts change (memoryParts).
 */
function MemoryBar({ use }: { use: MemoryUse }) {
	const parts = memoryParts(use);
	return (
		<div className="place-memory">
			<Rows rows={[["GPU memory (estimate)", memoryText(use.total)]]} />
			{parts.length > 0 && (
				<div className="place-memory-bar" role="img" aria-label={memoryLine(use)}>
					{parts.map((p) => (
						<span
							key={p.kind}
							className="place-memory-part"
							data-kind={p.kind}
							style={{ flexGrow: p.share }}
							title={`${MEMORY_KINDS[p.kind]}: ${memoryText(p.bytes)}, ${shareText(p.share)}`}
						/>
					))}
				</div>
			)}
			{parts.map((p) => (
				<div className="place-prop" key={p.kind}>
					<span className="place-prop-name">
						<span className="place-memory-key" data-kind={p.kind} aria-hidden="true" />
						{MEMORY_KINDS[p.kind]}
					</span>
					<span className="place-prop-value">
						{memoryText(p.bytes)} · {shareText(p.share)}
					</span>
				</div>
			))}
			{/* What holds it, one by one: what made each, its format and size. */}
			{use.items && use.items.length > 0 && (
				<details className="place-memory-items">
					<summary>Each texture and buffer</summary>
					{use.items.slice(0, 40).map((item) => (
						<div className="place-prop" key={`${item.kind}|${item.name}|${item.what}`}>
							<span className="place-prop-name" title={memoryItemText(item)}>
								<span className="place-memory-key" data-kind={item.kind} aria-hidden="true" />
								{memoryItemText(item)}
							</span>
							<span className="place-prop-value">{memoryText(item.bytes)}</span>
						</div>
					))}
				</details>
			)}
		</div>
	);
}

/** Properties' line for the place's Terrain; none with none. */
export function terrainText(t: TerrainState | null): string | null {
	if (!t) return null;
	if (t.kind === "empty") return null;
	if (t.kind === "expanded") return "Not drawn: Expanded Terrain is not read yet";
	if (t.kind === "legacy") return "Not drawn: pre-2015 terrain";
	if (t.failed) return `Not drawn: ${t.failed}`;
	if (t.blocks === 0) return t.busy ? "Loading…" : "None";
	const tris = `${Math.round(t.triangles / 1000).toLocaleString()}k triangles`;
	const shown = t.overBudget
		? `${t.drawn.toLocaleString()} blocks nearest the camera, ${tris}: the rest past this device's budget`
		: `${t.drawn.toLocaleString()} blocks, ${tris}`;
	const w = t.water;
	const water = !w
		? ""
		: w.overBudget
			? `; water: ${w.drawn.toLocaleString()} of ${w.blocks.toLocaleString()} blocks nearest the camera, ${Math.round(w.triangles / 1000).toLocaleString()}k triangles`
			: `; water: ${Math.round(w.triangles / 1000).toLocaleString()}k triangles`;
	const g = t.grass;
	const grass = !g
		? ""
		: g === "off"
			? "; grass: none at this Quality level"
			: `; grass: ${g.tufts.toLocaleString()} tufts within ${g.reach} studs`;
	return t.busy ? `${shown}${water}${grass}, meshing…` : `${shown}${water}${grass}`;
}

function Rows({ rows }: { rows: [string, string][] }) {
	return rows.map(([name, value]) => (
		<div className="place-prop" key={name}>
			<span className="place-prop-name">{name}</span>
			<span className="place-prop-value">{value}</span>
		</div>
	));
}

/**
 * Properties while the place is in front and nothing is picked: the place
 * itself, drawn as an instance's Properties are, so it reads the same docked,
 * floating or in a tablet's drawer.
 */
export function PlaceSummary({
	controller,
	file,
}: {
	controller: ViewportController;
	file: string;
}) {
	const { summary, terrain, isolated } = useViewport(controller);
	const beside = useBeside(controller);
	const model = modelOf(file) !== null;
	const name = file.split("/").pop() ?? file;
	const terrainLine = isolated ? null : terrainText(terrain);
	if (beside) return <SketchProperties controller={controller} {...beside} />;
	return (
		<div className="place-properties">
			<PanelHead sub={name} />
			<div className="place-props">
				<div className="place-props-head">
					<Ident
						name={name}
						kind={model ? "Model file" : "DataModel"}
						color="var(--danger)"
						icon={model ? "instance" : "build"}
					/>
				</div>
				<p className="place-summary">
					{model
						? "A model file by itself. Pick an instance in it for its properties."
						: "The place in 3D. Pick an instance in it, or in DataModel, for its properties."}
				</p>
				{summary && (
					<div className="place-groups">
						<div className="place-group">
							<SectionHead title="Drawn" />
							<Rows
								rows={[
									["Parts", summary.parts.toLocaleString()],
									[
										"MeshParts",
										summary.meshesDrawn >= summary.meshes
											? summary.meshes.toLocaleString()
											: summary.meshesDrawn > 0
												? `${summary.meshes.toLocaleString()}, ${(summary.meshes - summary.meshesDrawn).toLocaleString()} as their boxes`
												: `${summary.meshes.toLocaleString()}, as their boxes`,
									],
									...((summary.unions > 0
										? [
												[
													"Unions",
													summary.unionBoxes > 0
														? `${summary.unions.toLocaleString()}, ${summary.unionBoxes.toLocaleString()} as their boxes: too many to build in this tab`
														: summary.unions.toLocaleString(),
												],
											]
										: []) as [string, string][]),
									...((terrainLine ? [["Terrain", terrainLine]] : []) as [string, string][]),
									["Seen through", `${summary.translucent.toLocaleString()}, blended`],
									["Left out", `${summary.transparent.toLocaleString()} fully transparent`],
								]}
							/>
						</div>
					</div>
				)}
			</div>
		</div>
	);
}

/**
 * How the view is drawn, over the bar's left end: what the Rendering panel
 * shows, a heatmap's style, and under it the preset chosen and how many
 * switches are changed from it.
 */
export function RenderBadge({ render }: { render: RenderSettings }) {
	const mode = RENDER_MODES.find(([m]) => m === render.mode)?.[1] ?? "";
	const heat = heatStyled(render.mode)
		? RENDER_HEAT.find(([h]) => h === render.heat)?.[1]
		: undefined;
	const plain = render.preset === "level-21" && changedFrom(render.features).length === 0;
	return (
		<div className="vp-render-badge" title="How the view is drawn: the Rendering panel">
			<span>{heat ? `${mode} · ${heat}` : mode}</span>
			{!plain && <span className="vp-render-badge-off">{presetLine(render, true)}</span>}
			{render.freezeShadows && <span className="vp-render-badge-frozen">Shadows frozen</span>}
		</div>
	);
}

/** How long the card stays once nothing is pending: a moment, or longer when some did not come. */
const ASSETS_HOLD = 2500;
const ASSETS_HOLD_MISSING = 7000;
const ASSETS_FADE = 600;

/**
 * The place's assets on their way: how many are in the view, a bar for those
 * downloaded and those on the GPU, and what will not come. Once nothing is
 * pending it settles to one line and fades. A count seen before, as after the
 * place is saved, is not shown again.
 */
/** The commonest reason downloads failed, for the asset card's notes. */
function useFailureWhy(): { reason: string; count: number; others: number } | undefined {
	const list = useSyncExternalStore(onDownloadFailures, downloadFailures);
	const top = list[0];
	return top ? { reason: top.reason, count: top.count, others: list.length - 1 } : undefined;
}

export function AssetCard({ assets, boxed }: { assets: AssetProgress | null; boxed: number }) {
	const why = useFailureWhy();
	const [phase, setPhase] = useState<"hidden" | "shown" | "fading">("hidden");
	/** Whether the card is up: read by the effect, which does not follow it. */
	const up = useRef(false);
	up.current = phase !== "hidden";
	/** The last counts settled on, so the same ones are not shown twice. */
	const seen = useRef("");
	const pending = assets ? assetsPending(assets) : 0;
	// Unions drawn as their boxes are said as long as what did not come.
	const missing = assets ? assetsMissing(assets) + boxed : 0;
	const counted = assets
		? `${assets.needed}:${assets.uploaded}:${assets.failed}:${assets.signIn}:${assets.unavailable}:${boxed}`
		: "";
	useEffect(() => {
		if (!counted) {
			setPhase("hidden");
			return;
		}
		if (pending > 0) {
			setPhase("shown");
			return;
		}
		const fresh = counted !== seen.current;
		seen.current = counted;
		if (!up.current && !(fresh && missing > 0)) return;
		setPhase("shown");
		const hold = missing > 0 ? ASSETS_HOLD_MISSING : ASSETS_HOLD;
		const fade = setTimeout(() => setPhase("fading"), hold);
		const hide = setTimeout(() => setPhase("hidden"), hold + motionTime(ASSETS_FADE));
		return () => {
			clearTimeout(fade);
			clearTimeout(hide);
		};
	}, [counted, pending, missing]);
	if (!assets || phase === "hidden") return null;
	const words = assetWords(assets, why);
	const head = words.head;
	const boxes = unionBoxesText(boxed);
	const notes = boxes ? [...words.notes, boxes] : words.notes;
	const share = (n: number) => `${Math.min(100, (n / Math.max(1, assets.needed)) * 100)}%`;
	return (
		<div
			className={cx(
				"vp-assets",
				pending === 0 && "vp-assets-settled",
				phase === "fading" && "vp-assets-fading",
			)}
			role="status"
			title={`${assets.arrived.toLocaleString()} downloaded, ${assets.uploaded.toLocaleString()} on the GPU`}
		>
			<span className="vp-assets-head">{head}</span>
			{pending > 0 && (
				<span className="vp-assets-bar" aria-hidden="true">
					<span className="vp-assets-arrived" style={{ width: share(assets.arrived + missing) }} />
					<span
						className="vp-assets-uploaded"
						style={{ width: share(assets.uploaded + missing) }}
					/>
				</span>
			)}
			{notes.map((note) => (
				<span key={note} className="vp-assets-note">
					{note}
				</span>
			))}
		</div>
	);
}

/**
 * The shaders on their way, where the place's assets are told of: how many of
 * them are built, and a bar. It is there from the start of a view that needs
 * them until the place can be drawn whole.
 */
export function ShaderCard({ shaders }: { shaders: ShadersNow | null }) {
	if (!shaders) return null;
	return (
		<div className="vp-assets vp-shaders" role="status" aria-label="Compiling shaders">
			<span className="vp-assets-head" aria-hidden="true">
				{shaderWords(shaders)}
			</span>
			{shaders.share !== null && (
				<span className="vp-assets-bar" aria-hidden="true">
					<span className="vp-assets-uploaded" style={{ width: `${shaders.share * 100}%` }} />
				</span>
			)}
			<span className="vp-assets-note">The place shows once they are done.</span>
		</div>
	);
}

/** Settings' own words for a Graphics or Place Editor setting, by key: the panel says what Settings says. */
const SCENE_WORDS = new Map(
	[...SCENE_VIEW, ...PLACE_EDITING]
		.flatMap((group) => group.settings)
		.map((decl) => [decl.key, decl] as const),
);

/** What Quality is here, as Settings' Quality. */
const QUALITY_WORDS = {
	help: "Level 1 to 25, or Automatic.",
	detail:
		"A quality level sets the switches as Settings' Quality does. Levels 1 to 21 draw more as they go up. 22 to 25 each add one of Roswaal's own effects. Automatic moves " +
		"with how fast frames are drawn, never past 21.",
};

/** What Show is, which is the panel's own and not a setting. */
const SHOW_WORDS = {
	help: "The finished picture, or a view to look into it.",
	detail:
		"For your place: the wireframe, overdraw, triangle density and the heatmaps, the place as " +
		"the switches leave it. Roswaal's renderer: the sun's shadow maps; how each pixel's sky " +
		"light was found, what reflections and the haze give it, and the glow's rectangle " +
		"(WebGPU only); and one feature of the picture alone. Final output goes back to the picture.",
};

/** Show's views for your place, and the renderer's own: see Inspect's tabs too. */
const PLACE_MODES: readonly RenderMode[] = ["wireframe", "overdraw", "density", "cost", "lights"];
const RENDERER_MODES: readonly RenderMode[] = [
	"sunMaps",
	"skyPath",
	"reflections",
	"glowArea",
	"haze",
];
const MODE_LABEL = new Map(RENDER_MODES);

/**
 * A setting in the panel: its name with an "i" for the rest, its one line, and
 * its control beside the name, or with `below`, across the panel under it.
 * `below="touch"`, for a dropdown: under it on a touch screen, where its text
 * is 16px so Safari does not zoom, and beside the name had no room for both.
 */
function PanelSetting({
	settingKey,
	words,
	label,
	below = false,
	children,
}: {
	settingKey?: string;
	/** Words of the panel's own, for what is not a setting. */
	words?: { help: string; detail?: string };
	label?: string;
	below?: boolean | "touch";
	children: ReactNode;
}) {
	const touch = useMedia("(hover: none) and (pointer: coarse)");
	const under = below === true || (below === "touch" && touch);
	const decl = settingKey ? SCENE_WORDS.get(settingKey) : undefined;
	const said = words ?? decl;
	const name = label ?? decl?.title ?? settingKey ?? "";
	const [open, setOpen] = useState(false);
	const detailId = useId();
	return (
		<div className="render-setting">
			<div className="render-setting-head">
				<span className="render-setting-name">
					{name}
					{said?.detail && (
						<InfoButton
							label={name}
							open={open}
							controls={detailId}
							onToggle={() => setOpen((was) => !was)}
						/>
					)}
				</span>
				{!under && children}
			</div>
			{said && <span className="render-setting-line">{said.help}</span>}
			{open && said?.detail && (
				<p className="render-detail" id={detailId}>
					{said.detail}
				</p>
			)}
			{under && children}
		</div>
	);
}

/**
 * A dropdown whose options say "Auto" for "Automatic" while it has not the
 * room for its chosen words (see autoFit.ts). Its options are drawn by
 * `children`, told whether it is tight; each option that shortens carries
 * its full words in `data-full`.
 */
function FitSelect({
	label,
	value,
	words,
	onChoose,
	children,
}: {
	label: string;
	value: string;
	/** Whatever changes the options' words. */
	words: string;
	onChoose: (value: string) => void;
	children: (tight: boolean) => ReactNode;
}) {
	const [ref, tight] = useTight<HTMLSelectElement>(`${value}|${words}`);
	return (
		<select
			ref={ref}
			className="tb place-edit-field"
			aria-label={label}
			value={value}
			onChange={(e) => onChoose(e.target.value)}
		>
			{children(tight)}
		</select>
	);
}

/** Choices side by side, "Auto" for "Automatic" while a button has not the room. */
function SettingButtons({
	label,
	choices,
	value,
	onChoose,
}: {
	label: string;
	/** `negative`: how it slowed tested devices, marked and said on hover (see shownChoices). */
	choices: readonly { value: string; label: string; negative?: string }[];
	value: string;
	onChoose: (value: string) => void;
}) {
	const [ref, tight] = useTight<HTMLDivElement>(choices.map((c) => c.label).join("|"));
	return (
		<div ref={ref} className="segmented render-segmented" role="group" aria-label={label}>
			{choices.map((c) => (
				<button
					key={c.value}
					type="button"
					data-full={c.label}
					className={cx(value === c.value && "on", c.negative && "negative-choice")}
					aria-pressed={value === c.value}
					aria-label={
						c.negative
							? `${c.label}, slowed tested devices`
							: tight && shortAuto(c.label, true) !== c.label
								? c.label
								: undefined
					}
					title={c.negative}
					onClick={() => onChoose(c.value)}
				>
					{c.negative && <Icon name="warning" size={11} />}
					{shortAuto(c.label, tight)}
				</button>
			))}
		</div>
	);
}

/**
 * The Graphics settings the Rendering panel offers beside Quality and
 * Antialiasing, so they are at hand while looking at the view: each saved
 * as Settings saves it. Three or four short choices are side by side, so all
 * of them show and each is one tap.
 */
function SceneSettings({
	scene,
	onScene,
}: {
	scene: PlaceEditorSettings;
	onScene: (key: string, value: string | boolean) => void;
}) {
	const scaleLabels = renderScaleLabels(
		typeof devicePixelRatio === "number" ? devicePixelRatio : 1,
		typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent),
	);
	const valueOf = (key: keyof PlaceEditorSettings, choices: readonly { value: string }[]) =>
		String(scene[key] ?? choices[0].value);
	// Choices that slowed tested devices: hidden unless Settings shows them, or chosen;
	// marked where shown. See NEGATIVE_IMPACT_KEY.
	const offered = (
		key: keyof PlaceEditorSettings,
		choices: readonly { value: string; label: string; negative?: string }[],
	) => shownChoices(choices, scene.showNegativeImpact === true, valueOf(key, choices));
	const choice = (
		key: keyof PlaceEditorSettings,
		choices: readonly { value: string; label: string }[],
		labels: Record<string, string> = {},
	) => (
		<PanelSetting settingKey={key} key={key} below="touch">
			<FitSelect
				label={SCENE_WORDS.get(key)?.title ?? key}
				value={valueOf(key, choices)}
				words={offered(key, choices)
					.map((c) => labels[c.value] ?? c.label)
					.join("|")}
				onChoose={(value) => onScene(key, value)}
			>
				{(tight) =>
					offered(key, choices).map((c) => (
						<option key={c.value} value={c.value} data-full={labels[c.value] ?? c.label}>
							{shortAuto(labels[c.value] ?? c.label, tight)}
							{c.negative ? " (slower)" : ""}
						</option>
					))
				}
			</FitSelect>
		</PanelSetting>
	);
	const segmented = (
		key: keyof PlaceEditorSettings,
		choices: readonly { value: string; label: string }[],
	) => (
		<PanelSetting settingKey={key} key={key} below>
			<SettingButtons
				label={SCENE_WORDS.get(key)?.title ?? key}
				choices={offered(key, choices)}
				value={valueOf(key, choices)}
				onChoose={(value) => onScene(key, value)}
			/>
		</PanelSetting>
	);
	return (
		<>
			{choice("frameRate", VIEWPORT_FRAME_RATES)}
			{choice("renderScale", VIEWPORT_RENDER_SCALES, scaleLabels)}
			{segmented("upscale", VIEWPORT_UPSCALES)}
			{segmented("lampResolution", VIEWPORT_LAMP_RESOLUTIONS)}
			{choice("lightGrid", VIEWPORT_LIGHT_GRIDS)}
			{segmented("ambientLighting", VIEWPORT_AMBIENT_LIGHTING)}
			{choice("skyReach", VIEWPORT_SKY_REACHES)}
			{segmented("skyResolution", VIEWPORT_SKY_RESOLUTIONS)}
			{segmented("sunShadowResolution", VIEWPORT_SUN_RESOLUTIONS)}
			{segmented("skyMapPrecision", VIEWPORT_SKY_PRECISIONS)}
			{segmented("bloomResolution", VIEWPORT_BLOOM_RESOLUTIONS)}
			{choice("shadowMapSize", VIEWPORT_SHADOW_MAPS)}
			{segmented("textureResolution", VIEWPORT_TEXTURE_RESOLUTIONS)}
			{segmented("textureCompression", VIEWPORT_TEXTURE_COMPRESSIONS)}
			{segmented("depthPath", VIEWPORT_DEPTH_PATHS)}
			{choice("stillFrames", VIEWPORT_STILL_FRAMES)}
			{segmented("particleResolution", VIEWPORT_PARTICLE_RESOLUTIONS)}
			{choice("reflectionUpdates", VIEWPORT_REFLECTION_UPDATES)}
			<PanelSetting settingKey="dynamicOptimization">
				<input
					type="checkbox"
					role="switch"
					className="render-toggle"
					aria-label="Dynamic optimization"
					checked={scene.dynamicOptimization === true}
					onChange={(e) => onScene("dynamicOptimization", e.target.checked)}
				/>
			</PanelSetting>
			<PanelSetting settingKey="motionResolution">
				<input
					type="checkbox"
					role="switch"
					className="render-toggle"
					aria-label="Lower resolution while moving"
					checked={scene.motionResolution === true}
					onChange={(e) => onScene("motionResolution", e.target.checked)}
				/>
			</PanelSetting>
			{segmented("renderer", VIEWPORT_RENDERERS)}
		</>
	);
}

const ms = (n: number) => `${n.toFixed(2)} ms`;

/** The graph's colours, from its CSS: see `.render-graph`. */
function graphColours(el: Element) {
	const css = getComputedStyle(el);
	const get = (name: string) => css.getPropertyValue(`--render-graph-${name}`).trim() || "#888";
	return {
		frame: get("frame"),
		guide: get("guide"),
		text: get("text"),
		shadows: get("shadows"),
		scene: get("scene"),
		post: get("post"),
		page: get("page"),
	};
}

/**
 * The last frames, newest on the right: each frame's interval as a line, and
 * under it the GPU's passes stacked where the browser times them, else the
 * page's time; across it, 60 and 30 frames a second.
 */
function paintFrameGraph(canvas: HTMLCanvasElement, history: FrameHistory): void {
	const dpr = Math.min(2, devicePixelRatio || 1);
	const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
	const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
	if (canvas.width !== w || canvas.height !== h) {
		canvas.width = w;
		canvas.height = h;
	}
	const g = canvas.getContext("2d");
	if (!g) return;
	const c = graphColours(canvas);
	const samples = history.samples();
	const top = graphTop(samples);
	const step = w / history.size;
	const x0 = w - samples.length * step;
	g.clearRect(0, 0, w, h);
	samples.forEach((s, i) => {
		const x = x0 + i * step;
		let below = 0;
		const bar = (ms: number, colour: string) => {
			if (!Number.isFinite(ms) || ms <= 0) return;
			const from = graphY(below, top, h);
			below += ms;
			const to = graphY(below, top, h);
			g.fillStyle = colour;
			g.fillRect(x, to, Math.max(1, step - dpr * 0.5), from - to);
		};
		if (Number.isFinite(gpuTotal(s))) {
			bar(s.shadows, c.shadows);
			bar(s.scene, c.scene);
			bar(s.post, c.post);
		} else bar(s.page, c.page);
	});
	g.font = `${10 * dpr}px system-ui, sans-serif`;
	g.textBaseline = "bottom";
	g.lineWidth = dpr;
	g.setLineDash([3 * dpr, 3 * dpr]);
	g.strokeStyle = c.guide;
	g.fillStyle = c.text;
	let labelled = Number.POSITIVE_INFINITY;
	for (const ms of FRAME_GUIDES) {
		const y = Math.round(graphY(ms, top, h)) + 0.5;
		g.beginPath();
		g.moveTo(0, y);
		g.lineTo(w, y);
		g.stroke();
		// A guide too close to the one below goes unlabelled: the scale's top says how far up it is.
		if (labelled - y < 11 * dpr) continue;
		g.fillText(`${ms.toFixed(1)} ms`, 3 * dpr, y - 1);
		labelled = y;
	}
	g.setLineDash([]);
	g.textBaseline = "top";
	g.textAlign = "right";
	g.fillText(`${top} ms`, w - 3 * dpr, 2 * dpr);
	g.textAlign = "left";
	g.strokeStyle = c.frame;
	g.lineWidth = 1.5 * dpr;
	g.lineJoin = "round";
	g.beginPath();
	samples.forEach((s, i) => {
		const x = x0 + (i + 0.5) * step;
		const y = graphY(s.interval, top, h);
		if (i === 0) g.moveTo(x, y);
		else g.lineTo(x, y);
	});
	g.stroke();
}

/** The frame-time graph, drawn four times a second at most, and only when frames were drawn. */
function FrameGraph({ controller, timed }: { controller: ViewportController; timed: boolean }) {
	const ref = useRef<HTMLCanvasElement>(null);
	// The browser holding frames at 30 Hz (Low Power Mode), read as the graph is.
	const [capped, setCapped] = useState(() => controller.browserCapped());
	useEffect(() => {
		let drawn = -1;
		let wide = 0;
		const paint = () => {
			setCapped(controller.browserCapped());
			const canvas = ref.current;
			const history = controller.frameHistory();
			if (!canvas || (history.version === drawn && canvas.clientWidth === wide)) return;
			drawn = history.version;
			wide = canvas.clientWidth;
			paintFrameGraph(canvas, history);
		};
		paint();
		const tick = setInterval(paint, 250);
		const unwatch = controller.watchFrames();
		return () => {
			clearInterval(tick);
			unwatch();
		};
	}, [controller]);
	const keys: [string, string][] = timed
		? [
				["shadows", "GPU shadows"],
				["scene", "GPU place"],
				["post", "GPU effects"],
			]
		: [["page", "Page"]];
	return (
		<div className="render-graph">
			<canvas
				ref={ref}
				className="render-graph-canvas"
				role="img"
				aria-label="Frame times, the last 240 frames"
			/>
			<div className="render-graph-legend">
				<span className="render-graph-key render-graph-key-frame">Frame</span>
				{keys.map(([key, label]) => (
					<span className={`render-graph-key render-graph-key-${key}`} key={key}>
						{label}
					</span>
				))}
			</div>
			<BrowserCapHint capped={capped} />
		</div>
	);
}

/**
 * Mesh Debug: the meshes costing the most triangles, and drawn most often.
 * A click picks every copy and frames them.
 */
export function MeshesPanel({ controller }: { controller: ViewportController }) {
	const { heaviest } = useViewport(controller);
	const list = (title: string, meshes: HeavyMesh[], value: (m: HeavyMesh) => string) =>
		meshes.length > 0 && (
			<div className="render-heavy-list">
				<div className="render-heavy-head">{title}</div>
				{meshes.map((m) => {
					const { name, className } = controller.rowName(m.rows[0]);
					return (
						<button
							type="button"
							className="render-heavy-row"
							key={m.key}
							title={`${className}: ${m.copies.toLocaleString()} × ${m.triangles.toLocaleString()} triangles`}
							onClick={() => controller.pickRows(m.rows)}
						>
							<span className="render-heavy-name">{name || className}</span>
							<span className="render-heavy-value">{value(m)}</span>
						</button>
					);
				})}
			</div>
		);
	return (
		<div className="place-properties render-panel">
			<PanelHead sub="Heaviest meshes" />
			<div className="place-props">
				<div className="place-groups">
					<div className="place-group">
						{heaviest ? (
							<>
								{list("By triangles", heaviest.byTriangles, (m) =>
									m.copies > 1 ? `${shortCount(m.total)} · ×${m.copies}` : shortCount(m.total),
								)}
								{list("By copies", heaviest.byCopies, (m) => `×${m.copies.toLocaleString()}`)}
							</>
						) : (
							<p className="place-summary">No meshes drawn yet.</p>
						)}
					</div>
				</div>
			</div>
		</div>
	);
}

/** A Rendering panel switch for a tool, off to begin with: not something the view leaves out. */
function RenderToolSwitch({
	label,
	on,
	onChange,
}: {
	label: string;
	on: boolean;
	onChange: (on: boolean) => void;
}) {
	return (
		<label className="render-switch">
			<span>{label}</span>
			<input
				type="checkbox"
				role="switch"
				checked={on}
				onChange={(e) => onChange(e.target.checked)}
			/>
		</label>
	);
}

/** A row with a bar: a name, a time and its share of the longest. */
/**
 * A quality level in the profile: its frame, a bar split by its stages, and
 * what it drew at under it. Each stage's time is on its part's hover.
 */
function LevelBar({ row, most }: { row: LevelRow; most: number }) {
	const scale = Number.isFinite(row.median) && most > 0 ? Math.min(1, row.median / most) : 0;
	// The GPU's own times where it has them: the waited ones charge a stage for waiting on the screen.
	const stages = row.gpu.length > 0 ? row.gpu : row.stages;
	const total = stages.reduce((n, s) => n + s.median, 0);
	return (
		<div className="place-prop profile-row profile-level" title={levelSettings(row)}>
			<span className="place-prop-name">{row.label}</span>
			<span className="profile-bar profile-stacked" aria-hidden="true">
				{total > 0 ? (
					stages.map((s) => (
						<span
							key={s.stage}
							className={`profile-stage profile-stage-${s.stage}`}
							style={{ width: `${(s.median / total) * scale * 100}%` }}
							title={`${STAGE_LABELS[s.stage]}: ${msText(s.median)}`}
						/>
					))
				) : (
					<span style={{ width: `${scale * 100}%` }} />
				)}
			</span>
			<span className="place-prop-value profile-time">{msText(row.median)}</span>
			<span className="profile-second">{fpsText(row.median)}</span>
			<span className="profile-level-facts">{levelSettings(row)}</span>
		</div>
	);
}

function TimeBar({
	name,
	hint,
	value,
	second,
	most,
}: {
	name: string;
	hint?: string;
	value: number;
	second?: string;
	most: number;
}) {
	const share = Number.isFinite(value) && most > 0 ? Math.max(0, Math.min(1, value / most)) : 0;
	return (
		<div className="place-prop profile-row" title={hint}>
			<span className="place-prop-name">{name}</span>
			<span className="profile-bar" aria-hidden="true">
				<span style={{ width: `${share * 100}%` }} />
			</span>
			<span className="place-prop-value profile-time">{msText(value)}</span>
			{second !== undefined && <span className="profile-second">{second}</span>}
		</div>
	);
}

/** Puts the report where it can be pasted, or selects it to copy by hand. */
/** Where the Profiler keeps whether its sweeps that build the view again are on. */
const REBUILDS_KEY = "roswaal.profileRebuilds";

/**
 * Whether the Profile tab's sweeps that build the view again are on: as last
 * set, otherwise off on a touch screen, where an iPad's page was closed for
 * its memory during them, and on elsewhere.
 */
function profileRebuildsKept(): boolean {
	try {
		const kept = localStorage.getItem(REBUILDS_KEY);
		if (kept === "on" || kept === "off") return kept === "on";
	} catch {
		// Storage refused: the device's default.
	}
	return !touchScreen();
}

function keepProfileRebuilds(on: boolean): void {
	try {
		localStorage.setItem(REBUILDS_KEY, on ? "on" : "off");
	} catch {
		// Not kept: the default next time.
	}
}

async function copyReport(text: string, area: HTMLTextAreaElement | null): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(text);
		return true;
	} catch {
		area?.focus();
		area?.select();
		return false;
	}
}

/** The camera fields' text: what is typed, kept for the session while the tab is away. */
type PoseFields = Record<"x" | "y" | "z" | "rx" | "ry" | "orbit", string>;
let keptFields: PoseFields | null = null;

/** One decimal, as the view's corner and the reports give it, and no "-0.0". */
const fieldText = (v: number) => (Math.abs(v) < 0.05 ? 0 : v).toFixed(1);

function fieldsOf(p: CameraPose): PoseFields {
	return {
		x: fieldText(p.position[0]),
		y: fieldText(p.position[1]),
		z: fieldText(p.position[2]),
		rx: fieldText(p.rotation[0]),
		ry: fieldText(p.rotation[1]),
		orbit: fieldText(p.orbit),
	};
}

/** The pose the fields say, or null while one of them is not a number. */
function poseOf(f: PoseFields): CameraPose | null {
	const n = (s: string) => (s.trim() === "" ? Number.NaN : Number(s.replace(/°$/, "")));
	const v = [f.x, f.y, f.z, f.rx, f.ry, f.orbit].map(n);
	if (!v.every(Number.isFinite) || v[5] <= 0) return null;
	return { position: [v[0], v[1], v[2]], rotation: [v[3], v[4]], orbit: v[5] };
}

const POSE_FIELDS: { key: keyof PoseFields; axis: string; name: string }[][] = [
	[
		{ key: "x", axis: "X", name: "Position X, in studs" },
		{ key: "y", axis: "Y", name: "Position Y, in studs" },
		{ key: "z", axis: "Z", name: "Position Z, in studs" },
	],
	[
		{ key: "rx", axis: "X", name: "Rotation X, in degrees: up or down" },
		{ key: "ry", axis: "Y", name: "Rotation Y, in degrees: turned left" },
	],
	[{ key: "orbit", axis: "", name: "Orbit, in studs ahead of the camera" }],
];
const POSE_ROWS = ["Position", "Rotation", "Orbit"];

/**
 * Camera: where a profile is taken from, typed, pasted from a report's camera
 * line or the view's corner, or taken from the view or a results file.
 */
function CameraSection({
	controller,
	fields,
	setFields,
}: {
	controller: ViewportController;
	fields: PoseFields;
	setFields: (f: PoseFields) => void;
}) {
	const [open, toggle] = useFold(true);
	const [said, setSaid] = useState<string | null>(null);
	const pose = poseOf(fields);
	return (
		<div className="place-group">
			<SectionHead
				title="Camera"
				open={open}
				onToggle={toggle}
				hint="Where the profile is taken from. Paste a report's camera line, or the view's corner, into any field."
			/>
			{open && (
				<>
					<div className="profiler-pose">
						{POSE_FIELDS.map((row, i) => (
							<div className="profiler-pose-row" key={POSE_ROWS[i]}>
								<span className="profiler-pose-name">{POSE_ROWS[i]}</span>
								{row.map((f) => (
									<label className="profiler-field" key={f.key}>
										{f.axis && <span aria-hidden="true">{f.axis}</span>}
										<input
											type="text"
											inputMode="decimal"
											spellCheck={false}
											value={fields[f.key]}
											aria-label={f.name}
											aria-invalid={!Number.isFinite(Number(fields[f.key])) || undefined}
											onChange={(e) => {
												setSaid(null);
												setFields({ ...fields, [f.key]: e.target.value });
											}}
											onPaste={(e) => {
												const text = e.clipboardData.getData("text");
												const pasted = parseCameraPose(
													text,
													pose?.orbit ?? controller.cameraPose().orbit,
												);
												if (!pasted) return;
												e.preventDefault();
												setFields(fieldsOf(pasted));
												setSaid("Filled from the pasted camera.");
											}}
										/>
									</label>
								))}
								{i === 2 && <span className="profiler-pose-unit">studs</span>}
							</div>
						))}
					</div>
					<div className="profile-run">
						<button
							type="button"
							className="tb"
							onClick={() => {
								setFields(fieldsOf(controller.cameraPose()));
								setSaid(null);
							}}
						>
							Use this view
						</button>
						<button
							type="button"
							className="tb"
							disabled={!pose}
							onClick={() => pose && controller.goToPose(pose)}
						>
							Go there
						</button>
						<span className="profile-progress">
							{said ?? (pose ? "" : "Each field needs a number; Orbit more than 0.")}
						</span>
					</div>
				</>
			)}
		</div>
	);
}

/**
 * Profile: the frame measured stage by stage, step by step and at fewer
 * pixels, for a device whose browser has no GPU timers -- see `profile.ts`.
 * Taken from the Camera section's pose, or opened from a results file.
 */
function ProfileSection({
	controller,
	profiling,
	profile,
	profileFile,
	stopped,
	pose,
	setFields,
}: {
	controller: ViewportController;
	profiling: { phase: string; done: number; of: number } | null;
	profile: ProfileResult | null;
	profileFile: string | null;
	stopped: ProfileTrail | null;
	pose: CameraPose | null;
	setFields: (f: PoseFields) => void;
}) {
	const [open, toggle] = useFold(true);
	const [copied, setCopied] = useState<"yes" | "select" | null>(null);
	const [fileError, setFileError] = useState<string | null>(null);
	const [rebuilds, setRebuilds] = useState(profileRebuildsKept);
	const area = useRef<HTMLTextAreaElement>(null);
	const report = useMemo(() => (profile ? profileReport(profile) : ""), [profile]);
	// The GPU's own time a stage, where its timers are: a stage waited for on
	// its own takes the wait for the frame with it, and on WebGPU that lands on
	// whichever stage is cut first, Sky maps read 29.5 ms against 0.14 of GPU
	// time (4 Dec 2026). Waited times only where the GPU has no timers.
	const gpuStaged = (profile?.gpuStages.length ?? 0) > 0;
	const stageRows = profile ? (gpuStaged ? profile.gpuStages : profile.stages) : [];
	const stageTotal = profile ? (gpuStaged ? profile.gpuStageTotal : profile.stageTotal) : null;
	const stagesMost = Math.max(0, ...stageRows.map((r) => r.p95));
	const costs = profile ? stepCosts(profile.steps) : [];
	const costMost = Math.max(0, ...costs.map((c) => (Number.isFinite(c.cost) ? c.cost : 0)));
	const resMost = Math.max(0, ...(profile?.resolution.map((r) => r.median) ?? []));
	const profilePlace = profile ? profilePose(profile) : null;
	const taken = profile?.facts.takenAt
		? new Date(profile.facts.takenAt).toLocaleString(undefined, {
				dateStyle: "medium",
				timeStyle: "short",
			})
		: null;
	return (
		<div className="place-group">
			<SectionHead
				title="Profile"
				open={open}
				onToggle={toggle}
				hint="The frame measured stage by stage, step by step, and at fewer pixels, on any device."
			/>
			{open && (
				<>
					<div className="profile-run">
						<button
							type="button"
							className="tb primary"
							disabled={profiling !== null || !pose}
							onClick={() => {
								setCopied(null);
								setFileError(null);
								if (pose) void controller.runProfile(pose, rebuilds);
							}}
						>
							{profiling ? "Profiling…" : "Profile from the camera"}
						</button>
						<FileButton
							label="Open results…"
							accept=".json,application/json"
							onFiles={async ([file]) => {
								const read = readProfileFile(await file.text());
								if ("error" in read) {
									setFileError(`${file.name}: ${read.error}`);
									return;
								}
								setFileError(null);
								setCopied(null);
								controller.showProfile(read.result, file.name);
								const at = profilePose(read.result);
								if (at) setFields(fieldsOf(at));
							}}
						/>
					</div>
					<label className="profile-rebuilds">
						<input
							type="checkbox"
							checked={rebuilds}
							disabled={profiling !== null}
							onChange={(e) => {
								setRebuilds(e.target.checked);
								keepProfileRebuilds(e.target.checked);
							}}
						/>
						Antialiasing and precision sweeps
					</label>
					<p className="place-summary">
						{profiling
							? `${profiling.phase} · ${Math.round((profiling.done / profiling.of) * 100)}%`
							: rebuilds
								? "About a minute, from the camera above. Keep the view still. The sweeps build the view again, which an iPad's memory may not hold."
								: "About a minute, from the camera above. Keep the view still."}
					</p>
					{fileError && <p className="place-summary profile-error">{fileError}</p>}
					{stopped && !profiling && (
						<>
							<p className="place-summary profile-error">
								The last profile stopped at {trailLast(stopped)}: the page was closed during it.
							</p>
							<div className="profile-run">
								<button
									type="button"
									className="tb"
									onClick={() =>
										void saveFile(
											`roswaal-profile-stopped-${stopped.started.slice(0, 19).replace(/:/g, "-")}.txt`,
											trailText(stopped),
											"text/plain",
										)
									}
								>
									Download its steps
								</button>
								<button
									type="button"
									className="tb"
									onClick={() => controller.dismissStoppedProfile()}
								>
									Dismiss
								</button>
							</div>
						</>
					)}
					{profiling && (
						<div className="profile-meter" aria-hidden="true">
							<span style={{ width: `${(profiling.done / profiling.of) * 100}%` }} />
						</div>
					)}
					{profile && !profiling && (
						<>
							<Rows
								rows={[
									...((profileFile ? [["Opened", profileFile]] : []) as [string, string][]),
									["Taken", [taken, profile.facts.version].filter(Boolean).join(" · ") || "Here"],
									[
										"On screen",
										`${fpsText(profile.baseline.median)} · ${msText(profile.baseline.median)}`,
									],
									[
										"One frame",
										`${msText(profile.frame.median)} · slow ${msText(profile.frame.p95)}`,
									],
									...((profile.glowArea !== undefined
										? [["Glow area", areaText(profile.glowArea)]]
										: []) as [string, string][]),
								]}
							/>
							<div className="profile-run">
								<button
									type="button"
									className="tb"
									onClick={async () =>
										setCopied((await copyReport(report, area.current)) ? "yes" : "select")
									}
								>
									{copied === "yes" ? "Copied" : "Copy report"}
								</button>
								<button
									type="button"
									className="tb"
									onClick={() => void saveFile(profileFileName(profile), profileJson(profile))}
								>
									Download results
								</button>
								{copied === "select" && (
									<span className="profile-progress">Selected below: copy it from there.</span>
								)}
							</div>
							{profileVerdict(profile).map((line) => (
								<p className="place-summary profile-verdict" key={line}>
									{line}
								</p>
							))}
							<h4 className="profile-head">
								Stages{" "}
								<span>{gpuStaged ? "GPU time, median · slow frames" : "median · slow frames"}</span>
							</h4>
							{stageRows.map((row) => (
								<TimeBar
									key={row.stage}
									name={STAGE_LABELS[row.stage]}
									hint={STAGE_HINTS[row.stage]}
									value={row.median}
									second={msText(row.p95)}
									most={stagesMost}
								/>
							))}
							{stageTotal && (
								<TimeBar
									name="All stages"
									value={stageTotal.median}
									second={msText(stageTotal.p95)}
									most={Math.max(stagesMost, stageTotal.median)}
								/>
							)}
							<p className="place-summary">
								{gpuStaged
									? "By the GPU's own timers, with the sun's maps drawn every frame."
									: "Each stage is waited for on its own, so together they can take longer than one frame."}
							</p>
							<h4 className="profile-head">
								Base <span>every feature off</span>
							</h4>
							{profile.base.map((b) => (
								<TimeBar
									key={b.label}
									name={b.label}
									value={b.median}
									second={Number.isFinite(b.median) ? msText(b.p95) : "WebGPU only"}
									most={Math.max(
										...profile.base.map((x) => (Number.isFinite(x.median) ? x.median : 0)),
									)}
								/>
							))}
							{profile.asSet && profile.without.length > 0 && (
								<Rows rows={[["As set, just before", msText(profile.asSet.median)]]} />
							)}
							{profile.without.map((group) => (
								<Fragment key={group.title}>
									<h4 className="profile-head">
										{group.title}, each off alone <span>saves · frame</span>
									</h4>
									{group.rows.map((r) => (
										<TimeBar
											key={r.label}
											name={`Without ${r.label}`}
											value={r.saves}
											second={msText(r.median)}
											most={Math.max(
												0,
												...profile.without.flatMap((g) => g.rows.map((x) => x.saves)),
											)}
										/>
									))}
								</Fragment>
							))}
							<h4 className="profile-head">
								Steps <span>cost · frame</span>
							</h4>
							{costs.map((c) => (
								<TimeBar
									key={c.label}
									name={c.label}
									value={Number.isFinite(c.cost) ? c.cost : c.frame}
									second={Number.isFinite(c.cost) ? msText(c.frame) : "the start"}
									most={Number.isFinite(c.cost) ? costMost : resMost}
								/>
							))}
							<h4 className="profile-head">
								Resolution <span>frame · rate</span>
							</h4>
							{profile.resolution.map((r) => (
								<TimeBar
									key={r.label}
									name={r.label}
									value={r.median}
									second={fpsText(r.median)}
									most={resMost}
								/>
							))}
							{profile.antialias.length > 0 && (
								<>
									<h4 className="profile-head">
										Antialiasing <span>frame · rate</span>
									</h4>
									{profile.antialias.map((r) => (
										<TimeBar
											key={r.label}
											name={r.label}
											value={r.median}
											second={fpsText(r.median)}
											most={Math.max(...profile.antialias.map((x) => x.median))}
										/>
									))}
								</>
							)}
							{profile.precision.length > 0 && (
								<>
									<h4 className="profile-head">
										Shader precision <span>frame · rate</span>
									</h4>
									{profile.precision.map((r) => (
										<TimeBar
											key={r.label}
											name={r.label}
											value={r.median}
											second={fpsText(r.median)}
											most={Math.max(...profile.precision.map((x) => x.median))}
										/>
									))}
								</>
							)}
							{profile.depthPath.length > 0 && (
								<>
									<h4 className="profile-head">
										Depth path <span>frame · rate</span>
									</h4>
									{profile.depthPath.map((r) => (
										<TimeBar
											key={r.label}
											name={r.label}
											value={r.median}
											second={fpsText(r.median)}
											most={Math.max(...profile.depthPath.map((x) => x.median))}
										/>
									))}
								</>
							)}
							{profile.moving.length > 0 && (
								<>
									<h4 className="profile-head">
										Camera moving{" "}
										<span>{profile.moving[0].gpu.length > 0 ? "GPU · rate" : "frame · rate"}</span>
									</h4>
									{profile.moving.map((r) => {
										const value = r.gpu.length > 0 ? r.gpuTotal.median : r.median;
										const lowered = r.lowered
											? `${Math.round(r.lowered.share * 100)}% of frames at ${Math.round(r.lowered.scale * 100)}% resolution`
											: null;
										const redrawn = r.redrawn
											? `Over ${r.frames} frames: ${r.redrawn.probeFaces} reflection faces, ${r.redrawn.nearMaps} near sky maps drawn again`
											: null;
										return (
											<TimeBar
												key={r.label}
												name={
													r.lowered
														? `${r.label}, ${Math.round(r.lowered.share * 100)}% lowered`
														: r.label
												}
												hint={[redrawn, lowered].filter(Boolean).join(". ") || undefined}
												value={value}
												second={fpsText(r.median)}
												most={Math.max(
													...profile.moving.map((x) =>
														x.gpu.length > 0 ? x.gpuTotal.median : x.median,
													),
												)}
											/>
										);
									})}
								</>
							)}
							{profile.quality.length > 0 && (
								<>
									<h4 className="profile-head">
										Quality levels <span>frame · rate</span>
									</h4>
									{profile.quality.map((r) => (
										<LevelBar
											key={r.label}
											row={r}
											most={Math.max(...profile.quality.map((x) => x.median))}
										/>
									))}
								</>
							)}
							<h4 className="profile-head">Device</h4>
							<Rows
								rows={[
									["Renderer", profile.facts.renderer],
									["GPU", profile.facts.gpu],
									["GPU timers", profile.facts.gpuTimers ? "Offered" : "Not offered"],
									[
										"Canvas",
										`${profile.facts.canvas.width}×${profile.facts.canvas.height} at ${Number(profile.facts.pixelRatio.toFixed(2))}×`,
									],
									["Quality", profile.facts.quality],
									...((profile.facts.switches
										? [["Switches changed", profile.facts.switches.join(", ") || "None"]]
										: []) as [string, string][]),
									...PROFILE_SETTINGS.flatMap((key): [string, string][] => {
										const value = recordedSetting(profile.facts.settings, key);
										return value === undefined ? [] : [[SCENE_WORDS.get(key)?.title ?? key, value]];
									}),
									["Antialiasing", profile.facts.antialias || `${profile.facts.samples}×`],
									["Camera", profile.facts.camera],
									["Clock step", msText(profile.clock)],
								]}
							/>
							{profilePlace && (
								<div className="profile-run">
									<button
										type="button"
										className="tb"
										onClick={() => setFields(fieldsOf(profilePlace))}
									>
										Use its camera
									</button>
								</div>
							)}
							<textarea
								ref={area}
								className="profile-report"
								readOnly
								value={report}
								aria-label="The profile as text"
								rows={6}
							/>
						</>
					)}
				</>
			)}
		</div>
	);
}

/** Live: what the last frame took, and the last 240 frames' times. Polled only while shown. */
function LiveSection({ controller }: { controller: ViewportController }) {
	const { backend, assets, summary } = useViewport(controller);
	const why = useFailureWhy();
	const boxes = unionBoxesText(summary?.unionBoxes ?? 0);
	const [stats, setStats] = useState<RenderStats | null>(null);
	useEffect(() => {
		setStats(controller.renderStats());
		const tick = setInterval(() => setStats(controller.renderStats()), 500);
		return () => clearInterval(tick);
	}, [controller]);
	const gpu = stats?.gpu;
	return (
		<div className="place-group">
			<FrameGraph controller={controller} timed={!!gpu} />
			{stats ? (
				<Rows
					rows={[
						["Draw calls", stats.draws.toLocaleString()],
						["Instances", stats.instances.toLocaleString()],
						[
							"Solid parts drawn",
							stats.culled
								? `${stats.culled.drawn.toLocaleString()} of ${stats.culled.of.toLocaleString()}`
								: "All: culling off",
						],
						["Triangles", Math.round(stats.triangles).toLocaleString()],
						["Beams", stats.beams.toLocaleString()],
						["Particles", stats.particles.toLocaleString()],
						["Page", ms(stats.cpu)],
						...((gpu
							? [
									["GPU, shadows", ms(gpu.shadows)],
									["GPU, place", ms(gpu.scene)],
									["GPU, effects", ms(gpu.post)],
								]
							: [["GPU", backend === "WebGL2" ? "Not timed in WebGL2" : "Not timed here"]]) as [
							string,
							string,
						][]),
						// How the frames so far laid their glow: for finding a flicker.
						...((stats.glowFrames
							? [
									[
										"Glow, frames",
										`${stats.glowFrames.moving.toLocaleString()} moving · ${stats.glowFrames.laidAfter.toLocaleString()} laid after · ${stats.glowFrames.none.toLocaleString()} none`,
									],
									...(stats.glowFrames.noSource > 0
										? [["Glow, no source", stats.glowFrames.noSource.toLocaleString()]]
										: []),
									...(stats.glowFrames.why ? [["Glow, last none", stats.glowFrames.why]] : []),
								]
							: []) as [string, string][]),
						// Particle resolution Half or Automatic: frames with particles drawn at half size, and Automatic's cover.
						...((stats.particleFrames
							? [
									[
										"Particles at half size",
										`${stats.particleFrames.half.toLocaleString()} of ${(stats.particleFrames.half + stats.particleFrames.full).toLocaleString()} frames${stats.particleFrames.cover !== undefined ? ` · cover ${stats.particleFrames.cover.toFixed(1)} screens` : ""}`,
									],
								]
							: []) as [string, string][]),
						// Where the glow's passes ran in the last frame: see glowRect.ts.
						...((stats.glowArea !== undefined ? [["Glow area", areaText(stats.glowArea)]] : []) as [
							string,
							string,
						][]),
					]}
				/>
			) : (
				<p className="place-summary">Nothing drawn yet.</p>
			)}
			{assets && (
				<Rows
					rows={[
						[
							"Assets",
							[
								`${assets.uploaded.toLocaleString()} of ${assets.needed.toLocaleString()} loaded`,
								...assetWords(assets, why).notes,
								...(boxes ? [boxes] : []),
							].join(", "),
						],
					]}
				/>
			)}
			{stats?.memory && <MemoryBar use={stats.memory} />}
		</div>
	);
}

/**
 * A/B: the view marked as A, then changed by any switch or setting to B,
 * the two measured in turns at the Camera's pose: see runAb and ab.ts.
 */
function AbSection({
	controller,
	pose,
}: {
	controller: ViewportController;
	pose: CameraPose | null;
}) {
	const { profiling, abMark, abChanges, ab } = useViewport(controller);
	const [open, toggle] = useFold(true);
	const [rounds, setRounds] = useState<number>(AB_ROUNDS);
	const [mine, setMine] = useState(false);
	const [copied, setCopied] = useState<"yes" | "select" | null>(null);
	const area = useRef<HTMLTextAreaElement>(null);
	const report = useMemo(() => (ab ? abReport(ab) : ""), [ab]);
	const measures = useMemo(() => (ab ? abMeasures(ab) : []), [ab]);
	const busy = profiling !== null;
	const note = !abMark
		? "Mark A, then change any switch or setting for B."
		: abChanges.length === 0
			? "A marked. Change a switch or setting for B."
			: !pose
				? "The Camera needs a number in each field."
				: `${rounds} rounds, about ${rounds <= AB_ROUNDS ? "half a minute" : rounds <= AB_ROUNDS * 2 ? "a minute" : "two minutes"}; the view is left as B.`;
	return (
		<div className="place-group">
			<SectionHead
				title="A/B"
				open={open}
				onToggle={toggle}
				hint="Mark A, change any switch or setting, then run: A and B take turns at the Camera above, so a device warming as it runs falls on both alike."
			/>
			{open && (
				<>
					<div className="profile-run">
						<button
							type="button"
							className="tb"
							disabled={busy}
							onClick={() => controller.markAb()}
						>
							{abMark ? "Mark A again" : "Mark A"}
						</button>
						<button
							type="button"
							className="tb"
							disabled={busy || !abMark || abChanges.length === 0 || !pose}
							onClick={() => {
								setCopied(null);
								if (!pose) return;
								setMine(true);
								void controller.runAb(pose, rounds).finally(() => setMine(false));
							}}
						>
							{busy && mine ? "Running…" : "Run A/B"}
						</button>
						<select
							className="tb place-edit-field"
							aria-label="Rounds"
							value={rounds}
							disabled={busy}
							onChange={(e) => setRounds(Number(e.target.value))}
						>
							{[AB_ROUNDS, AB_ROUNDS * 2, AB_ROUNDS * 4].map((n) => (
								<option key={n} value={n}>
									{n} rounds
								</option>
							))}
						</select>
						{abMark && (
							<button
								type="button"
								className="tb"
								disabled={busy}
								onClick={() => controller.forgetAb()}
							>
								Forget A
							</button>
						)}
						<span className="profile-progress">{note}</span>
					</div>
					{abMark && abChanges.length > 0 && (
						<>
							<h4 className="profile-head">B changes</h4>
							{abChanges.map((c) => (
								<p className="place-summary" key={c}>
									{c}
								</p>
							))}
						</>
					)}
					{ab && !busy && (
						<>
							<h4 className="profile-head">
								Last A/B <span>B against A</span>
							</h4>
							{measures
								.filter((m) => m.label === "GPU" || m.label === "Frame")
								.map((m) => (
									<p className="place-summary profile-verdict" key={m.label}>
										{m.label}: {abWords(m, ab.rounds)}.
									</p>
								))}
							{abHalfFrames(ab) && <p className="place-summary">{abHalfFrames(ab)}.</p>}
							<Rows
								rows={measures.map(
									(m) =>
										[
											m.label,
											`A ${msText(m.a)} · B ${msText(m.b)} · ${m.verdict === "no clear difference" ? "no clear difference" : `${m.verdict} ${msText(Math.abs(m.diff))}`}`,
										] as [string, string],
								)}
							/>
							<div className="profile-run">
								<button
									type="button"
									className="tb"
									onClick={async () =>
										setCopied((await copyReport(report, area.current)) ? "yes" : "select")
									}
								>
									{copied === "yes" ? "Copied" : "Copy report"}
								</button>
								<button
									type="button"
									className="tb"
									onClick={() => void saveFile(abFileName(ab), abJson(ab))}
								>
									Download results
								</button>
								{copied === "select" && (
									<span className="profile-progress">Selected below: copy it from there.</span>
								)}
							</div>
							<textarea
								ref={area}
								className="profile-report"
								readOnly
								value={report}
								aria-label="The A/B as text"
								rows={6}
							/>
						</>
					)}
				</>
			)}
		</div>
	);
}

/**
 * Soak: the view drawn without a break at the Camera's pose for minutes,
 * timed a window at a time, to see when a device slows as it warms: see
 * runSoak and soak.ts.
 */
function SoakSection({
	controller,
	pose,
}: {
	controller: ViewportController;
	pose: CameraPose | null;
}) {
	const { profiling, soak } = useViewport(controller);
	const [open, toggle] = useFold(false);
	const [minutes, setMinutes] = useState<number>(SOAK_MINUTES[1]);
	const [copied, setCopied] = useState<"yes" | "select" | null>(null);
	const [mine, setMine] = useState(false);
	const area = useRef<HTMLTextAreaElement>(null);
	const report = useMemo(() => (soak ? soakReport(soak) : ""), [soak]);
	const rows = useMemo(() => (soak ? soakMinutes(soak) : []), [soak]);
	const busy = profiling !== null;
	const running = busy && mine;
	return (
		<div className="place-group">
			<SectionHead
				title="Soak"
				open={open}
				onToggle={toggle}
				hint="The view drawn without a break at the Camera above for minutes, timed a second at a time, to see when the device slows as it warms."
			/>
			{open && (
				<>
					<div className="profile-run">
						{running ? (
							<button type="button" className="tb" onClick={() => controller.stopSoak()}>
								Stop
							</button>
						) : (
							<button
								type="button"
								className="tb"
								disabled={busy || !pose}
								onClick={async () => {
									if (!pose) return;
									setCopied(null);
									setMine(true);
									try {
										await controller.runSoak(pose, minutes);
									} finally {
										setMine(false);
									}
								}}
							>
								Run soak
							</button>
						)}
						<select
							className="tb place-edit-field"
							aria-label="Soak length"
							value={minutes}
							disabled={busy}
							onChange={(e) => setMinutes(Number(e.target.value))}
						>
							{SOAK_MINUTES.map((n) => (
								<option key={n} value={n}>
									{n} minutes
								</option>
							))}
						</select>
						<span className="profile-progress">
							{running
								? profiling?.phase
								: "Keep the screen on and the device as you use it: plugged in or not."}
						</span>
					</div>
					{soak && !busy && (
						<>
							{soakWords(soak).map((line) => (
								<p className="place-summary profile-verdict" key={line}>
									{line}
								</p>
							))}
							<Rows
								rows={rows.map(
									(m) =>
										[
											`Minute ${m.minute + 1}`,
											`${m.gpu !== undefined ? `GPU ${msText(m.gpu)} · ` : ""}frame ${msText(m.frame)} · Level ${m.level}`,
										] as [string, string],
								)}
							/>
							<div className="profile-run">
								<button
									type="button"
									className="tb"
									onClick={async () =>
										setCopied((await copyReport(report, area.current)) ? "yes" : "select")
									}
								>
									{copied === "yes" ? "Copied" : "Copy report"}
								</button>
								<button
									type="button"
									className="tb"
									onClick={() => void saveFile(soakFileName(soak), soakJson(soak))}
								>
									Download results
								</button>
								{copied === "select" && (
									<span className="profile-progress">Selected below: copy it from there.</span>
								)}
							</div>
							<textarea
								ref={area}
								className="profile-report"
								readOnly
								value={report}
								aria-label="The soak as text"
								rows={6}
							/>
						</>
					)}
				</>
			)}
		</div>
	);
}

/** Benchmark: Roswaal's own test scenes, each run started here; the rest are in Settings › Place Editor › Benchmark. */
function BenchmarkTab({ busy }: { busy: boolean }) {
	const runs: [string, () => void, string][] = [
		["Current settings", () => startBenchmark("current"), "About 2 minutes."],
		["Smoothness", () => startBenchmark("smooth", 1), "How smooth it looks. About 2 minutes."],
		["Pixel cost", () => startBenchmark("pixels", 1), "Each render scale. About 10 minutes."],
		["Full sweep", () => startBenchmark("sweep"), "Every level and scale. About 45 minutes."],
	];
	return (
		<div className="place-group">
			<p className="place-summary">
				Roswaal Benchmark 5: test scenes made by Roswaal, the same on every device. The editor is
				hidden while one runs; Esc stops it.
			</p>
			<div className="profiler-runs">
				{runs.map(([label, run, note]) => (
					<Fragment key={label}>
						<button type="button" className="tb" disabled={busy} onClick={run}>
							{label}
						</button>
						<span className="profile-progress">{note}</span>
					</Fragment>
				))}
			</div>
			<p className="place-summary">
				A/B a switch, Warm pass and Compare are in Settings › Place Editor › Benchmark.
			</p>
		</div>
	);
}

/** The Profiler's tabs: the last frame, a profile of this view, and Roswaal's own test scenes. */
const PROFILER_TABS = [
	["live", "Live"],
	["profile", "Profile"],
	["benchmark", "Benchmark"],
] as const;
type ProfilerTab = (typeof PROFILER_TABS)[number][0];

const PROFILER_TAB_KEY = "roswaal.profilerPanel";

/** The tab this viewer left the Profiler on, where the browser keeps it. */
function readProfilerTab(): ProfilerTab {
	try {
		const saved = localStorage.getItem(PROFILER_TAB_KEY);
		return PROFILER_TABS.find(([id]) => id === saved)?.[0] ?? "live";
	} catch {
		return "live";
	}
}

/** Profiler: the last frame, a profile taken from a camera given exactly, and the benchmark. */
export function ProfilerPanel({ controller }: { controller: ViewportController }) {
	const { profiling, profile, profileFile, stoppedProfile } = useViewport(controller);
	const uid = useId();
	const [tab, setTab] = useState<ProfilerTab>(readProfilerTab);
	const [fields, setFieldsState] = useState<PoseFields>(
		() => keptFields ?? fieldsOf(controller.cameraPose()),
	);
	const setFields = (f: PoseFields) => {
		keptFields = f;
		setFieldsState(f);
	};
	const choose = (next: ProfilerTab) => {
		setTab(next);
		try {
			localStorage.setItem(PROFILER_TAB_KEY, next);
		} catch {
			// Kept for this panel alone.
		}
	};
	const tabKeys = (e: ReactKeyboardEvent<HTMLDivElement>) => {
		const at = PROFILER_TABS.findIndex(([id]) => id === tab);
		const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
		if (by === 0) return;
		e.preventDefault();
		const next = PROFILER_TABS[(at + by + PROFILER_TABS.length) % PROFILER_TABS.length][0];
		choose(next);
		document.getElementById(`${uid}-tab-${next}`)?.focus();
	};
	return (
		<div className="place-properties render-panel profiler-panel">
			<PanelHead
				sub={tab === "live" ? "Last frame" : tab === "profile" ? "This view" : "Test scenes"}
			/>
			<div
				className="segmented render-tabs"
				role="tablist"
				aria-label="Profiler"
				onKeyDown={tabKeys}
			>
				{PROFILER_TABS.map(([id, label]) => (
					<button
						key={id}
						type="button"
						role="tab"
						id={`${uid}-tab-${id}`}
						aria-selected={tab === id}
						aria-controls={`${uid}-body-${id}`}
						tabIndex={tab === id ? 0 : -1}
						className={tab === id ? "on" : ""}
						onClick={() => choose(id)}
					>
						{label}
					</button>
				))}
			</div>
			<div
				className="place-props render-tab-body"
				role="tabpanel"
				id={`${uid}-body-${tab}`}
				aria-labelledby={`${uid}-tab-${tab}`}
			>
				<div className="place-groups">
					{tab === "live" && <LiveSection controller={controller} />}
					{tab === "profile" && (
						<>
							<CameraSection controller={controller} fields={fields} setFields={setFields} />
							<ProfileSection
								controller={controller}
								profiling={profiling}
								profile={profile}
								profileFile={profileFile}
								stopped={stoppedProfile}
								pose={poseOf(fields)}
								setFields={setFields}
							/>
							<AbSection controller={controller} pose={poseOf(fields)} />
							<SoakSection controller={controller} pose={poseOf(fields)} />
						</>
					)}
					{tab === "benchmark" && <BenchmarkTab busy={profiling !== null} />}
				</div>
			</div>
		</div>
	);
}

/** The panel's tabs: what is kept, the frame's switches, and the tools for looking into it. */
const RENDER_TABS = [
	["picture", "Picture"],
	["switches", "Switches"],
	["inspect", "Inspect"],
] as const;
type RenderTab = (typeof RENDER_TABS)[number][0];

/** Inspect's two halves: tools for a developer's place, and for Roswaal's renderer. */
const INSPECT_TABS = [
	["place", "Your place"],
	["renderer", "Renderer"],
] as const;
type InspectTab = (typeof INSPECT_TABS)[number][0];

/**
 * How far the panel is pulled up where it is a sheet from the bottom, on a
 * touch screen held upright: enough for what changed last, half the screen,
 * or nearly all of it.
 */
const DETENTS = ["peek", "half", "full"] as const;
type Detent = (typeof DETENTS)[number];
const DETENT_NAMES: Record<Detent, string> = { peek: "Peek", half: "Half", full: "Full" };

const PANEL_PLACE_KEY = "roswaal.renderPanel";

/** The tab and the sheet's height this viewer left the panel at, where the browser keeps them. */
function readPanelPlace(): { tab: RenderTab; detent: Detent; inspect: InspectTab } {
	try {
		const saved = JSON.parse(localStorage.getItem(PANEL_PLACE_KEY) ?? "{}");
		return {
			tab: RENDER_TABS.some(([id]) => id === saved.tab) ? saved.tab : "picture",
			detent: DETENTS.includes(saved.detent) ? saved.detent : "half",
			inspect: INSPECT_TABS.some(([id]) => id === saved.inspect) ? saved.inspect : "place",
		};
	} catch {
		return { tab: "picture", detent: "half", inspect: "place" };
	}
}

function keepPanelPlace(place: { tab: RenderTab; detent: Detent; inspect: InspectTab }): void {
	try {
		localStorage.setItem(PANEL_PLACE_KEY, JSON.stringify(place));
	} catch {
		// A browser that keeps nothing opens the panel at Picture, half up.
	}
}

type FeatureInfo = (typeof FEATURE_GROUPS)[number]["features"][number];

/**
 * One switch: its name, its "i" and what it waits for, the switch itself. The
 * row is the switch's label, so a tap anywhere on it flips it; a tap on the
 * "i" opens what it does instead.
 */
function SwitchRow({
	info,
	id,
	features,
	base,
	saying,
	onTell,
	onSet,
}: {
	info: FeatureInfo;
	/** Unique in the page: the switch's own, and the prefix of what describes it. */
	id: string;
	features: RenderFeatures;
	base: { label: string; features: RenderFeatures };
	saying: boolean;
	onTell: () => void;
	onSet: (on: boolean) => void;
}) {
	const needs =
		info.parent && !featureOn(features, info.parent) ? FEATURE_LABEL.get(info.parent) : undefined;
	return (
		<>
			<label
				htmlFor={id}
				className={cx(
					"render-switch",
					info.parent && "render-switch-under",
					!featureOn(features, info.key) && features[info.key] && "render-switch-held",
				)}
			>
				<span className="render-switch-name">
					{features[info.key] !== base.features[info.key] && (
						<span className="render-switch-changed" title={`Changed from ${base.label}`} />
					)}
					{info.label}
					<InfoButton label={info.label} open={saying} controls={`${id}-what`} onToggle={onTell} />
					{needs && (
						<span className="render-switch-needs" id={`${id}-needs`}>
							Needs {needs}
						</span>
					)}
				</span>
				<input
					id={id}
					type="checkbox"
					role="switch"
					checked={features[info.key]}
					disabled={needs !== undefined}
					aria-label={info.label}
					aria-describedby={
						[needs ? `${id}-needs` : "", saying ? `${id}-what` : ""].filter(Boolean).join(" ") ||
						undefined
					}
					onChange={(e) => onSet(e.target.checked)}
				/>
			</label>
			{saying && (
				<p className="render-detail render-detail-switch" id={`${id}-what`}>
					{info.hint}
				</p>
			)}
		</>
	);
}

/**
 * Rendering: how the viewer draws the place, as engines' editors offer. Three
 * tabs: Picture, what is kept in Settings too; Switches, a switch for each
 * part of the picture and the ten steps a frame is built in; Inspect, the
 * tools for looking into a frame. On a touch screen held upright it is a sheet
 * from the bottom, pulled to Peek, Half or Full, so the view stays in sight.
 * The view's alone, for the session; the place is untouched.
 */
export function RenderPanel({
	controller,
	onQuality,
	antialias,
	onAntialias,
	scene,
	onScene,
}: {
	controller: ViewportController;
	/** Settings' Quality, chosen here too: "auto" or a level, "1" to "21". */
	onQuality: (quality: string) => void;
	/** Settings' Antialiasing, chosen here too: "auto", or a mode's setting value. */
	antialias: string;
	onAntialias: (antialias: string) => void;
	/** Settings' Graphics, chosen here too: frame rate, render scale, upscaling, renderer, Dynamic optimization. */
	scene?: PlaceEditorSettings;
	onScene?: (key: string, value: string | boolean) => void;
}) {
	const { render, quality, antialiasModes, statsOverlay } = useViewport(controller);
	const apply = (next: RenderSettings) => controller.setRender(next);
	// For the Atmosphere haze view's caption: read again as the switches change.
	const haze = controller.hazeShown();
	const { features } = render;
	// See, the preset and the switches are independent: a switch changes only itself.
	const setFeatures = (next: RenderFeatures) => apply({ ...render, features: next });
	const { step, exact } = stepOf(features);
	const [shut, setShut] = useState<ReadonlySet<string>>(() => new Set(["Post effects"]));
	// The switches whose "i" is open: what each does, under it.
	const [told, setTold] = useState<ReadonlySet<string>>(() => new Set());
	const tell = (key: string) =>
		setTold((was) => {
			const next = new Set(was);
			if (!next.delete(key)) next.add(key);
			return next;
		});
	// The three switches changed last, newest first: what Peek offers.
	const [recent, setRecent] = useState<readonly string[]>([]);
	const flip = (key: keyof RenderFeatures, on: boolean) => {
		setFeatures({ ...features, [key]: on });
		setRecent((was) => [key, ...was.filter((k) => k !== key)].slice(0, 3));
	};
	const [query, setQuery] = useState("");
	// Hold to compare: the switch changed last, turned back while the button is held.
	const holding = useRef(false);
	const [place, setPlace] = useState(readPanelPlace);
	const movePlace = (next: Partial<typeof place>) =>
		setPlace((was) => {
			const moved = { ...was, ...next };
			keepPanelPlace(moved);
			return moved;
		});
	const uid = useId();
	const [toolsOpen, toggleTools] = useFold(false);
	const base = presetById(render.preset);
	const changed = changedFrom(features, base.features).length;
	const toStep = (n: number) =>
		setFeatures(upToStep(Math.max(0, Math.min(RENDER_STEPS.length, n))));
	const choose = (id: string) => {
		const p = presetById(id);
		apply({ ...render, preset: p.id, features: p.features });
	};
	/**
	 * One dropdown for what the panel shows: a preset is the final output with
	 * its switches; an inspecting view keeps the switches as they are, so the
	 * wireframe shows the place as culled, and so on.
	 */
	const pick = (value: string) => {
		const [kind, id] = value.split(":");
		if (kind === "quality") {
			// The view shown stays: a level's switches under Overdraw, say.
			controller.chooseQuality(id === "auto" ? "auto" : Number(id));
			apply({ ...controller.renderSettings(), mode: render.mode });
			onQuality(id);
		} else if (kind === "final") {
			// From one feature alone, back to the level's picture.
			if (presetLevel(base.id) === null) {
				const level = quality.auto ? "auto" : String(quality.level);
				controller.chooseQuality(level === "auto" ? "auto" : Number(level));
				apply({ ...controller.renderSettings(), mode: "lit" });
			} else apply({ ...render, mode: "lit" });
		} else if (kind === "preset") {
			const p = presetById(id);
			apply({ ...render, mode: "lit", preset: p.id, features: p.features });
		} else apply({ ...render, mode: id as RenderMode });
	};
	const row = (info: FeatureInfo, prefix: string) => (
		<SwitchRow
			key={info.key}
			info={info}
			id={`${uid}-${prefix}-${info.key}`}
			features={features}
			base={base}
			saying={told.has(`${prefix}:${info.key}`)}
			onTell={() => tell(`${prefix}:${info.key}`)}
			onSet={(on) => flip(info.key, on)}
		/>
	);

	// The sheet's grab: dragged up or down a height, or tapped to the next one.
	const grabFrom = useRef<number | null>(null);
	const towards = (by: 1 | -1) => {
		const at = DETENTS.indexOf(place.detent);
		movePlace({ detent: DETENTS[Math.max(0, Math.min(DETENTS.length - 1, at + by))] });
	};
	const endGrab = (y: number) => {
		const from = grabFrom.current;
		grabFrom.current = null;
		if (from === null) return;
		const moved = y - from;
		if (moved < -24) towards(1);
		else if (moved > 24) towards(-1);
		else
			movePlace({
				detent: place.detent === "full" ? "peek" : DETENTS[DETENTS.indexOf(place.detent) + 1],
			});
	};

	const tabKeys = (e: ReactKeyboardEvent<HTMLDivElement>) => {
		const at = RENDER_TABS.findIndex(([id]) => id === place.tab);
		const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
		if (by === 0) return;
		e.preventDefault();
		const next = RENDER_TABS[(at + by + RENDER_TABS.length) % RENDER_TABS.length][0];
		movePlace({ tab: next });
		document.getElementById(`${uid}-tab-${next}`)?.focus();
	};

	const searching = query.trim() !== "";
	const found = (info: FeatureInfo) => !searching || matches(query, info.label, info.hint);
	const recentInfos = recent
		.map((key) =>
			FEATURE_GROUPS.flatMap((group) => group.features).find((info) => info.key === key),
		)
		.filter((info): info is FeatureInfo => info !== undefined);
	const last = recentInfos[0];
	const hold = (on: boolean) => {
		if (!last || holding.current === on) return;
		holding.current = on;
		// Flipped and flipped back; never added to the switches changed last.
		setFeatures({ ...features, [last.key]: !features[last.key] });
	};

	return (
		<div className="place-properties render-panel" data-detent={place.detent}>
			<button
				type="button"
				className="render-grab"
				aria-label={`Panel height: ${DETENT_NAMES[place.detent]}. Drag or tap to change it.`}
				onPointerDown={(e) => {
					grabFrom.current = e.clientY;
					e.currentTarget.setPointerCapture(e.pointerId);
				}}
				onPointerUp={(e) => endGrab(e.clientY)}
				onPointerCancel={() => {
					grabFrom.current = null;
				}}
				onKeyDown={(e) => {
					if (e.key === "ArrowUp") towards(1);
					else if (e.key === "ArrowDown") towards(-1);
					else return;
					e.preventDefault();
				}}
				onClick={(e) => {
					// A keyboard's Enter or Space; a pointer's tap is handled as it lifts.
					if (e.detail === 0)
						movePlace({
							detent: place.detent === "full" ? "peek" : DETENTS[DETENTS.indexOf(place.detent) + 1],
						});
				}}
			>
				<span aria-hidden="true" />
			</button>
			<PanelHead sub="The view only" />
			<div className="render-recent" aria-label="Changed last">
				<span className="render-recent-title">Changed last</span>
				{recentInfos.length === 0 ? (
					<span className="render-setting-line">The switches you change show here.</span>
				) : (
					recentInfos.map((info) => row(info, "recent"))
				)}
			</div>
			<div
				className="segmented render-tabs"
				role="tablist"
				aria-label="Rendering"
				onKeyDown={tabKeys}
			>
				{RENDER_TABS.map(([id, label]) => (
					<button
						key={id}
						type="button"
						role="tab"
						id={`${uid}-tab-${id}`}
						aria-selected={place.tab === id}
						aria-controls={`${uid}-body-${id}`}
						tabIndex={place.tab === id ? 0 : -1}
						className={place.tab === id ? "on" : ""}
						onClick={() => movePlace({ tab: id })}
					>
						{label}
					</button>
				))}
			</div>
			<div
				className="place-props render-tab-body"
				role="tabpanel"
				id={`${uid}-body-${place.tab}`}
				aria-labelledby={`${uid}-tab-${place.tab}`}
			>
				<div className="place-groups">
					{place.tab === "picture" && (
						<div className="place-group">
							<PanelSetting label="Quality" words={QUALITY_WORDS} below="touch">
								<FitSelect
									label="Quality"
									value={quality.auto ? "quality:auto" : `quality:${quality.level}`}
									words={`${quality.auto}${quality.level}`}
									onChoose={pick}
								>
									{(tight) => (
										<>
											<option
												value="quality:auto"
												data-full={
													quality.auto ? `Automatic · Level ${quality.level}` : "Automatic"
												}
											>
												{shortAuto(
													quality.auto ? `Automatic · Level ${quality.level}` : "Automatic",
													tight,
												)}
											</option>
											<optgroup label="Roswaal Exclusive">
												{QUALITY_PRESETS.filter((p) => (presetLevel(p.id) ?? 0) > STUDIO_TOP).map(
													(p) => (
														<option key={p.id} value={`quality:${presetLevel(p.id)}`}>
															{p.label}
														</option>
													),
												)}
											</optgroup>
											<optgroup label="Standard">
												{QUALITY_PRESETS.filter((p) => (presetLevel(p.id) ?? 0) <= STUDIO_TOP).map(
													(p) => (
														<option key={p.id} value={`quality:${presetLevel(p.id)}`}>
															{p.label}
														</option>
													),
												)}
											</optgroup>
										</>
									)}
								</FitSelect>
							</PanelSetting>
							<PanelSetting label="Show" words={SHOW_WORDS} below="touch">
								<FitSelect
									label="Show"
									value={
										render.mode !== "lit"
											? `mode:${render.mode}`
											: presetLevel(base.id) === null
												? `preset:${base.id}`
												: "final:"
									}
									words={`${render.mode}${base.id}`}
									onChoose={pick}
								>
									{() => (
										<>
											<option value="final:">Final output</option>
											<optgroup label="For your place">
												{PLACE_MODES.map((mode) => (
													<option key={mode} value={`mode:${mode}`}>
														{MODE_LABEL.get(mode)}
													</option>
												))}
											</optgroup>
											<optgroup label="Roswaal's renderer">
												{RENDERER_MODES.map((mode) => (
													<option key={mode} value={`mode:${mode}`}>
														{MODE_LABEL.get(mode)}
													</option>
												))}
												{DEBUG_PRESETS.map((p) => (
													<option key={p.id} value={`preset:${p.id}`}>
														{p.label}
													</option>
												))}
											</optgroup>
										</>
									)}
								</FitSelect>
							</PanelSetting>
							<ModeLegends render={render} apply={apply} haze={haze} />
							<PanelSetting settingKey="antialiasing" below="touch">
								<FitSelect
									label="Antialiasing"
									value={antialias}
									words={antialiasInfo(qualityLevel(quality.level).antialias).label}
									onChoose={onAntialias}
								>
									{(tight) => (
										<>
											<option
												value="auto"
												data-full={`Automatic · ${antialiasInfo(qualityLevel(quality.level).antialias).label}`}
											>
												{shortAuto(
													`Automatic · ${antialiasInfo(qualityLevel(quality.level).antialias).label}`,
													tight,
												)}
											</option>
											{VIEWPORT_ANTIALIAS.filter((a) => {
												const mode = antialiasSetting(a.value);
												return mode !== undefined && antialiasModes.includes(mode);
											}).map((a) => (
												<option key={a.value} value={a.value}>
													{a.label}
												</option>
											))}
										</>
									)}
								</FitSelect>
							</PanelSetting>
							{scene && onScene && <SceneSettings scene={scene} onScene={onScene} />}
						</div>
					)}
					{place.tab === "switches" && (
						<>
							<div className="place-group">
								<input
									type="search"
									className="tb place-edit-field render-search"
									placeholder={`Search ${FEATURE_LABEL.size} switches`}
									aria-label="Search the switches"
									value={query}
									onChange={(e) => setQuery(e.target.value)}
								/>
								{render.mode === "lit" && !searching && (
									<div className="render-step">
										<button
											type="button"
											className="tb icon-only"
											aria-label="Previous step"
											disabled={step === 0 && exact}
											onClick={() => toStep(exact ? step - 1 : step)}
										>
											<Icon name="chevron" size={14} className="render-step-back" />
										</button>
										<span className="render-step-where" aria-live="polite">
											<span className="render-step-count">
												{step === 0 ? "Before step 1" : `Step ${step} of ${RENDER_STEPS.length}`}
											</span>
											<span className="render-step-name">
												{step === 0 ? "Nothing lit" : RENDER_STEPS[step - 1][0]}
												{exact ? "" : ", and more"}
											</span>
										</span>
										<button
											type="button"
											className="tb icon-only"
											aria-label="Next step"
											disabled={step === RENDER_STEPS.length}
											onClick={() => toStep(step + 1)}
										>
											<Icon name="chevron" size={14} className="render-step-on" />
										</button>
									</div>
								)}
							</div>
							{FEATURE_GROUPS.map((group) => {
								const shown = group.features.filter(found);
								if (shown.length === 0) return null;
								const open = searching || !shut.has(group.title);
								const on = group.features.filter((i) => featureOn(features, i.key)).length;
								const allOn = group.features.every((i) => features[i.key]);
								return (
									<div className="place-group" key={group.title}>
										<SectionHead
											title={group.title}
											open={open}
											onToggle={() =>
												setShut((was) => {
													const next = new Set(was);
													if (!next.delete(group.title)) next.add(group.title);
													return next;
												})
											}
										>
											<button
												type="button"
												className="render-group-count"
												aria-label={`${group.title}: ${on} of ${group.features.length} on. Turn them all ${allOn ? "off" : "on"}.`}
												onClick={() =>
													setFeatures({
														...features,
														...Object.fromEntries(group.features.map((i) => [i.key, !allOn])),
													})
												}
											>
												{on}/{group.features.length}
											</button>
										</SectionHead>
										{open && shown.map((info) => row(info, "switch"))}
									</div>
								);
							})}
							{searching && FEATURE_GROUPS.every((group) => !group.features.some(found)) && (
								<p className="render-setting-line render-none">No switch matches.</p>
							)}
						</>
					)}
					{place.tab === "inspect" && (
						<div className="segmented render-subtabs" role="tablist" aria-label="Inspect">
							{INSPECT_TABS.map(([id, label]) => (
								<button
									key={id}
									type="button"
									role="tab"
									aria-selected={place.inspect === id}
									tabIndex={place.inspect === id ? 0 : -1}
									className={place.inspect === id ? "on" : ""}
									onClick={() => movePlace({ inspect: id })}
								>
									{label}
								</button>
							))}
						</div>
					)}
					{place.tab === "inspect" && place.inspect === "renderer" && (
						<>
							<div className="place-group">
								<RenderToolSwitch
									label="Stats Overlay"
									on={statsOverlay}
									onChange={(on) => controller.setStatsOverlay(on)}
								/>
								<span className="render-setting-line">
									The frame, GPU stages and refills over the view as you fly, and Record to log
									them. Shift+F2.
								</span>
							</div>
							<FrameSection controller={controller} />
							<AutomaticSection controller={controller} />
							<ViewTiles
								render={render}
								apply={apply}
								modes={["lit", ...RENDERER_MODES]}
								haze={haze}
							/>
							<div className="place-group">
								<SectionHead title="Tools" open={toolsOpen} onToggle={toggleTools} />
								{toolsOpen && (
									<RenderToolSwitch
										label="Freeze shadows"
										on={render.freezeShadows}
										onChange={(freezeShadows) => apply({ ...render, freezeShadows })}
									/>
								)}
							</div>
							<StartLogSection />
							<CopyReport controller={controller} />
						</>
					)}
					{place.tab === "inspect" && place.inspect === "place" && (
						<>
							<ProbeSection controller={controller} />
							<CostlySection controller={controller} onTurnOff={(key) => flip(key, false)} />
							<div className="place-group">
								<SectionHead title="Compare" />
								<button
									type="button"
									className="tb render-hold"
									disabled={!last}
									onPointerDown={() => hold(true)}
									onPointerUp={() => hold(false)}
									onPointerLeave={() => hold(false)}
									onPointerCancel={() => hold(false)}
									onContextMenu={(e) => e.preventDefault()}
									onKeyDown={(e) => {
										if ((e.key === " " || e.key === "Enter") && !e.repeat) {
											e.preventDefault();
											hold(true);
										}
									}}
									onKeyUp={() => hold(false)}
								>
									{last ? `Hold to compare: ${last.label}` : "Hold to compare"}
								</button>
								<span className="render-setting-line render-hold-line">
									{last
										? "While held, the switch changed last is turned back; let go to return."
										: "Change a switch first: holding turns it back while held."}
								</span>
							</div>
							<ViewTiles
								render={render}
								apply={apply}
								modes={["lit", ...PLACE_MODES]}
								haze={haze}
							/>
							<GizmoSection controller={controller} />
							<div className="place-group">
								<SectionHead title="Tools" open={toolsOpen} onToggle={toggleTools} />
								{toolsOpen && (
									<RenderToolSwitch
										label="Light ranges"
										on={render.lightRanges}
										onChange={(lightRanges) => apply({ ...render, lightRanges })}
									/>
								)}
							</div>
						</>
					)}
				</div>
			</div>
			<div className="render-foot">
				<MemoryUsage
					before={<span>{presetLine(render)}</span>}
					after={
						<button
							type="button"
							className="tb"
							disabled={changed === 0}
							onClick={() => choose(base.id)}
						>
							Reset
						</button>
					}
				/>
			</div>
		</div>
	);
}

/** This frame's time, stage by stage where the browser times them: Performance's graph. */
function FrameSection({ controller }: { controller: ViewportController }) {
	const [open, toggle] = useFold(true);
	const [timed, setTimed] = useState(false);
	useEffect(() => {
		const read = () => setTimed(!!controller.renderStats()?.gpu);
		read();
		const every = setInterval(read, 1000);
		return () => clearInterval(every);
	}, [controller]);
	return (
		<div className="place-group">
			<SectionHead title="This frame" open={open} onToggle={toggle} />
			{open && <FrameGraph controller={controller} timed={timed} />}
		</div>
	);
}

/** The version, the browser, Automatic's choices and the start log, as text for a report. */
function CopyReport({ controller }: { controller: ViewportController }) {
	const [said, setSaid] = useState("");
	const copy = async () => {
		const text = [
			`Roswaal ${VERSION}`,
			typeof navigator === "undefined" ? "" : navigator.userAgent,
			controller.cameraText(),
			"",
			"Automatic's choices",
			automaticText(controller),
			"",
			"Start log",
			...startRuns().map(startText),
			"",
			"GPU errors",
			...(controller.gpuErrorsNow().length > 0 ? controller.gpuErrorsNow() : ["None"]),
		].join("\n");
		try {
			await navigator.clipboard.writeText(text);
			setSaid("Copied");
		} catch {
			setSaid("Copy failed");
		}
		setTimeout(() => setSaid(""), 2000);
	};
	return (
		<div className="place-group render-report">
			<button type="button" className="tb" onClick={copy}>
				{said || "Copy report"}
			</button>
			<span className="render-setting-line">
				The version, the browser, the camera, Automatic's choices and the start log, to paste into
				an issue.
			</span>
		</div>
	);
}

/**
 * What's costly here: each switch that is on, turned off alone at this view,
 * and the three that save most, each a tap from being turned off.
 */
function CostlySection({
	controller,
	onTurnOff,
}: {
	controller: ViewportController;
	onTurnOff: (key: keyof RenderFeatures) => void;
}) {
	const { profiling } = useViewport(controller);
	const [open, toggle] = useFold(true);
	const [rows, setRows] = useState<
		{ key: keyof RenderFeatures; label: string; saves: number }[] | null
	>(null);
	const [ran, setRan] = useState(false);
	const run = async () => {
		setRows(null);
		setRows(await controller.costlyHere());
		setRan(true);
	};
	return (
		<div className="place-group">
			<SectionHead title="What's costly here" open={open} onToggle={toggle} />
			{open && (
				<>
					<button
						type="button"
						className="tb render-hold"
						disabled={profiling !== null}
						onClick={() => void run()}
					>
						{profiling
							? `${profiling.phase} · ${profiling.done} of ${profiling.of}`
							: "Find what's costly here"}
					</button>
					{rows && rows.length > 0 ? (
						<ol className="costly-rows" aria-live="polite">
							{rows.map((row) => (
								<li key={row.key}>
									<span>
										{row.label}
										<span className="render-setting-line">
											saves {row.saves.toFixed(1)} ms a frame
										</span>
									</span>
									<button type="button" className="tb" onClick={() => onTurnOff(row.key)}>
										Turn off
									</button>
								</li>
							))}
						</ol>
					) : (
						<span className="render-setting-line render-hold-line">
							{ran
								? "Nothing saves a measurable time here: the frame is cheap at this view."
								: "Turns each switch that is on off alone, here, and names the three that save most. A few seconds: keep the view still."}
						</span>
					)}
				</>
			)}
		</div>
	);
}

/** Light objects by kind, in words: "9 SurfaceLights, 2 PointLights". */
function lightKinds(lights: { point: number; spot: number; surface: number }): string {
	const kinds: [number, string][] = [
		[lights.surface, "SurfaceLight"],
		[lights.point, "PointLight"],
		[lights.spot, "SpotLight"],
	];
	return kinds
		.filter(([n]) => n > 0)
		.map(([n, kind]) => `${n} ${kind}${n === 1 ? "" : "s"}`)
		.join(", ");
}

/**
 * The pixel probe: armed, a tap on the view says what is there and what it
 * costs to shade, and marks the spot. Put away when Inspect is left, so a tap
 * picks again.
 */
function ProbeSection({ controller }: { controller: ViewportController }) {
	const { probe } = useViewport(controller);
	const [open, toggle] = useFold(true);
	useEffect(() => () => controller.armProbe(false), [controller]);
	const found = probe.result;
	const cost = found ? probeCost(found) : null;
	return (
		<div className="place-group">
			<SectionHead title="Probe" open={open} onToggle={toggle} />
			{open && (
				<>
					<button
						type="button"
						className={cx("tb render-hold", probe.armed && "on")}
						aria-pressed={probe.armed}
						onClick={() => controller.armProbe(!probe.armed)}
					>
						{probe.armed ? "Probing: tap the view" : "Probe a spot"}
					</button>
					{found && cost ? (
						<dl className="auto-lines" aria-live="polite">
							<div>
								<dt>Part</dt>
								<dd>
									{found.name || "A part"}
									<span className="render-setting-line">
										{found.className && found.className !== found.name
											? `${found.className} · `
											: ""}
										{found.distance.toFixed(1)} studs away
									</span>
								</dd>
							</div>
							<div>
								<dt>Material</dt>
								<dd>{found.material}</dd>
							</div>
							<div>
								<dt>Light objects</dt>
								<dd>
									{found.lights.total === 0 ? "None reach it" : found.lights.total}
									{found.lights.total > 0 && (
										<span className="render-setting-line">{lightKinds(found.lights)}</span>
									)}
								</dd>
							</div>
							<div>
								<dt>Sun</dt>
								<dd>
									{found.sun === "lit"
										? "Lit"
										: found.sun === "in shadow"
											? "In shadow"
											: "Faces away"}
								</dd>
							</div>
							<div>
								<dt>Sky</dt>
								<dd>{`${Math.round(found.sky * 100)}% seen`}</dd>
							</div>
							<div>
								<dt>Cost</dt>
								<dd>
									{cost.level === "high" ? "High" : cost.level === "medium" ? "Medium" : "Low"}
									<span className="render-setting-line">{cost.why}.</span>
								</dd>
							</div>
						</dl>
					) : (
						<span className="render-setting-line render-hold-line">
							{probe.armed
								? "Tap anywhere on the place. The sky has nothing to probe."
								: "Arm it, then tap the view: what is there, and what it costs to shade."}
						</span>
					)}
				</>
			)}
		</div>
	);
}

/** A switch's name, by key: what a switch held off waits for. */
const FEATURE_LABEL = new Map(
	FEATURE_GROUPS.flatMap((group) => group.features).map((info) => [info.key, info.label] as const),
);
