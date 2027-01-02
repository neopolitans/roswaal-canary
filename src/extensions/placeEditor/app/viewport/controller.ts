/**
 * The viewport's working parts, outside React: the renderer, the camera, the
 * tool and its handles, picking, and the corner's text and axes. App keeps one
 * for the session, so the camera is where it was when the tab comes back; the
 * `Viewport` component lends it a canvas while the tab is in front.
 */

import { onBound } from "../../../../app/actions/bound.js";
import { heard, insteadOf, keyFor } from "../../../../app/actions/keys.js";
import { flyCode, HOLD, PLACE, TURNS, type TurnKey } from "../../../../app/actions/place.js";
import { luminance } from "../../../../app/colourMath.js";
import type { ColourSource } from "../../../../app/colourSource.js";
import type { ColourPreview, EffectPreview } from "../../../../app/effectPreview.js";
import { attachHeldView, heldZoom } from "../../../../app/heldView.js";
import {
	type HierarchyAction,
	hierarchyPick,
	hierarchyProblem,
} from "../../../../app/hierarchySelect.js";
import { INSERT_WAIT, type InsertAim } from "../../../../app/insertObject.js";
import { onKeyboardHere } from "../../../../app/keyboardHere.js";
import { motionReduced, motionTime } from "../../../../app/motion.js";
import {
	dropTreeAction,
	requestTreeAction,
	type TreeRequest,
} from "../../../../app/placeActions.js";
import type { Above } from "../../../../app/placeDuplicate.js";
import { onFollowed, sameNumbers, samePaths } from "../../../../app/placeFollow.js";
import {
	lastPlaceStep,
	onPlaceSteps,
	type PlaceStep,
	placeNext,
	placeStepStands,
	redoMadeBy,
	setStepsBeside,
	stepPlace,
	stepsChanged,
	undoMadeBy,
} from "../../../../app/placeHistory.js";
import { type IsolateAsked, setIsolator, takeIsolateAsked } from "../../../../app/placeIsolate.js";
import { placeRenamer } from "../../../../app/placeRename.js";
import { placeSaveState } from "../../../../app/placeSave.js";
import { addTo, sameItems } from "../../../../app/placeSelection.js";
import {
	type ShapesAsked,
	setShapeEditor,
	takeShapesAsked,
} from "../../../../app/placeShapeAsk.js";
import {
	isShape,
	isTip,
	makeShapes,
	readShapes,
	readTips,
	SHAPE_CLASS,
	shapesParent,
} from "../../../../app/placeShapes.js";
import { setTileStarter, type TileAsked, takeTileAsked } from "../../../../app/placeTile.js";
import { type StepVersions, sameVersion } from "../../../../app/placeVersions.js";
import type { EditAsked, MoveAsked, ScaleAsked } from "../../../../app/placeWriters.js";
import { offerRefPick, refPicking } from "../../../../app/refPick.js";
import { showToast } from "../../../../app/Toast.jsx";
import { RELEASES } from "../../../../core/docs/releases.js";
import type { FlowShape } from "../../../../core/flow/recipe.js";
import type { HeldMemory } from "../../../../core/heldMemory.js";
import { type PlaceOutline, SKETCHED } from "../../../../core/rbx/browse.js";
import { isDefaultSkyImage } from "../../../../core/rbx/defaultSky.js";
import type { RbxInstance } from "../../../../core/rbx/dom.js";
import { isSubclassOf } from "../../../../core/roblox.js";
import { sketchBeside, sketchNear } from "../../../../core/sketches/near.js";
import {
	type DrawnFrom,
	EMPTY_SKETCH,
	lineCount,
	onPaper,
	type Sketch,
} from "../../../../core/sketches/sketch.js";
import { readSketch } from "../../../../core/sketches/sketchFile.js";
import {
	aheadOf,
	FAR_BACK,
	seenFrom,
	standBack,
	stoodBack,
} from "../../../../core/sketches/stood.js";
import {
	type SketchThing,
	thingAt,
	thingById,
	thingsOf,
} from "../../../../core/sketches/things.js";
import { effectTextures } from "../../core/effects.js";
import {
	isolateLight,
	modelRoots,
	onlyRows,
	type Piece,
	pieceOf,
	rowsWithin,
	rowsWithout,
	sceneBox,
	sceneWithout,
	sizeSaid,
} from "../../core/isolate.js";
import { type LightingParams, SKY_FACES, skyImagesMean } from "../../core/lighting.js";
import type { FileMesh } from "../../core/mesh.js";
import { type PlaceScene, SCENE_KINDS, SCENE_STRIDE } from "../../core/scene.js";
import {
	addUnions,
	addUnionsInSteps,
	TOUCH_UNION_BUDGET,
	UNION_BUDGET,
	UnionCache,
	unionOutline,
	unionsBuilt,
	unionsWaiting,
} from "../../core/unions.js";
import {
	type GizmoPalette,
	gizmoCss,
	gizmoEdgeOf,
	gizmoInk,
	paletteAxes,
	STANDARD_GIZMOS,
	showGizmoColours,
} from "../../gizmoColours.js";
import type { OutlineMode } from "../../settings.js";
import {
	autoBuildWanted,
	markShadersBuilt,
	noteShaders,
	readShaderRecord,
	reportShaders,
	shadersNew,
} from "../../shaderEvent.js";
import { effectLevel, effectNotDrawn } from "../benchmark/effectGate.js";
import {
	type BenchmarkEffectsResult,
	type BenchmarkKind,
	type BenchmarkResult,
	type BenchmarkStationResult,
	benchmarkSettings,
	PIXEL_SCALES,
	type PixelPoint,
} from "../benchmark/result.js";
import type { Station, StationVariant } from "../benchmark/stations.js";
import { placeSceneOnly, placeTerrain, placeTerrainHit } from "../sceneApi.js";
import type { SceneSteps } from "../sceneSteps.js";
import type { InsertFrom } from "../second/builtThere.js";
import { ShapesSeen } from "../second/shapesSeen.js";
import type { ShapesOut } from "../second/shapesTold.js";
import type { LineUnderWay } from "../second/sketchTold.js";
import { toldName } from "../second/toldName.js";
import { sayAtHand } from "../shapes/AtHand.jsx";
import { handAt } from "../shapes/handAsks.js";
import { hasSculpture, onKeepRefused, recover, sculptureOf, writeKept } from "../shapes/keeping.js";
import { listenHands, listenShapeKeys } from "../shapes/listen.js";
import { type ShapeBack, type ShapesHost, ShapesSession, tipPieces } from "../shapes/session.js";
import { throughWater } from "../shapes/throughWater.js";
import { asPlaced, type TipThing } from "../shapes/tipFrom.js";
import { seenBlocks } from "../sketches/blocks.js";
import { bookOf, keepBooks, type SketchBook } from "../sketches/book.js";
import { listenSketchKeys } from "../sketches/listen.js";
import { pickedBeside, type RowOf } from "../sketches/rows.js";
import { type SketchHost, type SketchPose, SketchSession } from "../sketches/session.js";
import { keptByHost, sketchInPlace } from "../sketches/sketchApi.js";
import {
	AB_FRAMES,
	AB_ROUNDS,
	AB_SETTLE_FRAMES,
	type AbResult,
	type AbSnapshot,
	type AbTurn,
	abChanges,
	stageMedians,
} from "./ab.js";
import { cellsBox, flatness, gridOrigin, Marks, markCells } from "./alignGrid.js";
import { type AntialiasMode, antialiasInfo, TAA_FRAMES } from "./antialias.js";
import { type AssetGaps, type AssetProgress, AssetTally, assetsPending } from "./assetProgress.js";
import type { AutomaticChoices } from "./automaticLines.js";
import { boxAround, outlineBox } from "./box.js";
import { BROWSER_CAP_HINT, BrowserCapWatch, cappedGaps } from "./browserCap.js";
import {
	CAPTURE_HIDES,
	type CaptureHidden,
	type CaptureSize,
	captureStill,
	fittedRect,
	type StillFormat,
	stillType,
	type VideoFormat,
	type VideoQuality,
	type VideoRate,
	type VideoType,
	viewNdc,
	viewPixel,
} from "./capture.js";
import { colourOfRow, coloursUsed, Recoloured } from "./colourRows.js";
import { DeepShot } from "./deepShot.js";
import {
	DepthChoice,
	keepDepth,
	keptDepth,
	type LampMode,
	type LampResolution,
	lampMode,
} from "./depthChoice.js";
import {
	apply,
	type DragStart,
	dragMove,
	IDENTITY,
	type Mat3,
	type MovingScene,
	moved,
	movedScene,
	moveRow,
	movingScene,
	type Rigid,
	reach,
	rowMoved,
	STILL,
	type Surface,
	still,
	turnedBy,
	undone,
} from "./drag.js";
import { DRAG_GAP, dragReach } from "./dragReach.js";
import {
	axisLetter,
	type ReadoutAmount,
	readoutSpot,
	readoutWords,
	SCALE_ROOM,
} from "./dragReadout.js";
import type { LandHit } from "./drawnLand.js";
import {
	DYNAMIC_STEPS,
	type DynamicSaving,
	DynamicSavings,
	DynamicScale,
	LOW_MEMORY_STEPS,
	savingsCome,
} from "./dynamicScale.js";
import { withSequence } from "./effects.js";
import { type Box, boxesTogether, fitDistance } from "./fitBox.js";
import { FRAME_RUN, FrameHistory, frameInterval, gpuTotal } from "./frameGraph.js";
import { glassAlong, isBehind, partUnder, rayHit, sceneGlows } from "./geometry.js";
import { gizmoCell, Lines, lightGizmoLines } from "./gizmos.js";
import {
	alongAxis,
	awayFrom,
	EDGE_ON,
	groupScale,
	grownAbout,
	type HandleFrame,
	type HandleHit,
	type HandleShapes,
	handleAt,
	handleReach,
	handleShapes,
	resized,
	ringAngle,
	ringFacing,
	screenAngle,
	slide,
	snapAngle,
	snapStep,
	stretch,
	tidy,
	turnAbout,
	unwrapAngle,
} from "./handleDrag.js";
import { HandleBuilder } from "./handles.js";
import { type HandleHow, writesOf } from "./handleWrites.js";
import { type Heaviest, heaviest, meshCosts } from "./heaviest.js";
import { loadImages } from "./images.js";
import {
	AIMED_REACH,
	INSERT_DISTANCE,
	type InsertHit,
	insertSpot,
	nearerHit,
} from "./insertSpot.js";
import { framing, type GridChoice, gridUnder, Isolation } from "./isolate.js";
import { drawSizes } from "./isolateSizes.js";
import { keepLevel, keptLevel, type LevelOf } from "./keptLevel.js";
import { KeyedDrag } from "./keyedDrag.js";
import { isAt, type MadeFrom, madeOfRow, madeOfShape, madePose, nearPose } from "./madeFrom.js";
import {
	boxTargets,
	outermostModel,
	partsInRect,
	rectBetween,
	screenPoint,
	stepDown,
	type ViewShot,
} from "./marquee.js";
import { loadMeshes } from "./meshes.js";
import { MOTION_HOLD_MS, MOTION_SCALE, MotionDrop } from "./motionScale.js";
import { FrameCap, GpuQueue, paintRests, RefreshMeter, SteadyVsync } from "./pacing.js";
import { painterlyNotes } from "./painterly.js";
import { isDrawn, LineRows, type PencilLook } from "./pencil.js";
import { PenTaps } from "./penTaps.js";
import { type ProbeResult, probeAt } from "./probe.js";
import {
	type CameraPose,
	type LevelRow,
	type MovingRow,
	type PageSample,
	type ProfileResult,
	type ProfileTrail,
	pageTime,
	poseFromEyeAt,
	poseText,
	readTrail,
	type ShownWork,
	type StageFrame,
	type StageSink,
	shownFrames,
	shownWithSlowest,
	slowestWork,
	spread,
	stageRows,
	stagesTotal,
	steady,
	type Timed,
	TRAIL_KEY,
	trailStep,
} from "./profile.js";
import {
	AutoQuality,
	autoTime,
	levelPreset,
	presetLevel,
	type QualityLevel,
	qualityLevel,
	startLevel,
	TOP_LEVEL,
	viewQuality,
	weakComputer,
} from "./quality.js";
import { startingText } from "./readout.js";
import {
	changedFrom,
	FEATURE_GROUPS,
	FEATURES,
	type FeatureKey,
	featureOn,
	isFeatureKey,
	litFor,
	offForGpu,
	onThisDevice,
	RENDER_STEPS,
	type RenderFeatures,
	setOffOnThisDevice,
	upToStep,
} from "./renderFeatures.js";
import { DragResampler, type Step } from "./resample.js";
import { keepRows, sameIds, stepShown, type ViewKept, wayBack } from "./rowsKept.js";
import { RowTrees } from "./rowTree.js";
import { type ShadersNow, ShaderWatch } from "./shaderCount.js";
import { shadersFirst } from "./shadersFirst.js";
import { FloatingSticks, type StickPad } from "./sideways.js";
import { boundsOf, type Silhouette } from "./silhouette.js";
import { sketchbookNotes } from "./sketchbook.js";
import { SOAK_FRAMES, type SoakResult, type SoakWindow } from "./soak.js";
import { clampSpeed, SPEED_NOTCH } from "./speed.js";
import { ssrNotes } from "./ssr.js";
import { type Face, hasToBeMeant, Meaning } from "./standing.js";
import { beginStart, endStart, logStep, startOpen, takeShaderTrace } from "./startLog.js";
import {
	frameFigures,
	keepOverlay,
	NO_WORK,
	overlayKept,
	type StatsSnapshot,
} from "./statsOverlay.js";
import { ringAngleNear, SWEEP_ALPHA, sweepLayers, wedgePoints } from "./sweep.js";
import { TerrainLoader, type TerrainState, terrainAtLevel } from "./terrain.js";
import { LOOK_BYTES, layersUsed, loadLayer } from "./textures.js";
import { listenTile, type TileHandle, type TileHost, TileSession, tilePiece } from "./tiling.js";
import {
	cameraUp,
	clickAdds,
	clickReach,
	type DragMode,
	dragMode,
	FLY_KEYS,
	picks,
	type Reach,
	type RiseBy,
	type ScrollRead,
	showsHandles,
	type Tool,
	TrackpadSense,
	toolAfter,
} from "./tools.js";
import { trickle } from "./trickle.js";
import { TwoFingers } from "./twoFingers.js";
import { loadUnionModels } from "./unions.js";
import type { UpscaleMode } from "./upscale.js";
import { makesNv12Frames, Nv12Reader } from "./videoRead.js";
import {
	browserVideoEnv,
	encoderRecording,
	planVideo,
	type RecordStats,
	recordText,
	streamRecording,
	type VideoAsk,
	type VideoPlan,
	type VideoRecording,
	videoFormats,
} from "./videoRecord.js";
import {
	ambientGrid,
	type Camera,
	CascadeCadence,
	cameraKey,
	DEFAULT_RENDER,
	type EffectSteps,
	type HazeShown,
	hazeShown,
	lightGridCell,
	type MeshGeometry,
	madeGeometry,
	meshGeometry,
	type RenderMode,
	type RenderSettings,
	type RenderStats,
	redrawnSince,
	reflectionGrid,
	SKY_GAIN,
	skyLightReach,
	splitByMesh,
	stillSkip,
	TEXTURE_FILTER,
	TEXTURE_STEPS,
	type TimerMode,
	tintedOutline,
	type ViewQuality,
	type ViewRenderer,
	viewFovY,
} from "./view.js";
import { actionForKey, type OwnAction } from "./viewActions.js";
import {
	menuPick,
	spaceMenuFor,
	swallowNextClick,
	type ViewMenu,
	viewMenuFor,
} from "./viewMenu.js";
import { modeOf, VIEW_MODES, type ViewMode } from "./viewModes.js";
import { DEFAULT_GIZMOS, type GizmoSettings, gizmosOn, visualGizmoLines } from "./visualGizmos.js";

/** Of `rows`, those that draw a MeshPart's or FileMesh's mesh, or its box: not a mesh made here. */
function meshPartRows(rows: { data: Float32Array; count: number }, place: PlaceScene): number {
	return splitByMesh(rows, (slot) => !!place.meshes?.[slot]?.made).rest.count;
}

/** How the view is drawn, from Settings: which renderer, and the outline's width and depth. */
export interface ViewportOptions {
	/** Automatic, WebGPU where the browser has it; or either by name. */
	renderer: "auto" | "webgpu" | "webgl2";
	/** In CSS pixels. */
	outlineWidth: number;
	/** What the outline is drawn round: see OUTLINE_MODES. Unset, Axis-Aligned Bounds Box. */
	outlineMode?: OutlineMode;
	/** What is in front of an outline hides it, rather than the outline showing through. */
	hideBehind: boolean;
	/** See-through Glass hides the see-through parts behind it, as it does in Studio. */
	glassHides: boolean;
	/** The place's post effects (ColorCorrection, Blur and the rest) are drawn. */
	postEffects: boolean;
	/** Enable Place Editing: the editing tools are offered only with it on. */
	editable: boolean;
	/** The most frames a second while it moves; `vsync` the display's, `unlimited` as fast as it goes. */
	frameRate: number | "vsync" | "unlimited" | "steady";
	/** Alt and a click, or a long press, picks one Model further in each time, rather than the part. */
	altClickSteps: boolean;
	/** Fit all frames the Terrain with the parts. Unset, it does. */
	fitTerrain?: boolean;
	/** Edit Pivot stays on while Select is out, for the next Move or Rotate. */
	keepPivotEdit?: boolean;
	/** Settings' Gizmo size: the handles drawn this many times their size, 0.1 to 10. Unset, 1. */
	gizmoSize?: number;
	/** Settings' Gizmo colours, and the width of their dark edge. Unset, Standard. */
	gizmoColours?: GizmoPalette;
	/**
	 * The share of the page's own pixels across and down the place is drawn
	 * at (CSS pixels: a Retina screen has twice as many each way); "native",
	 * every pixel the screen has; Automatic, the quality level's.
	 */
	renderScale?: number | "native" | "dynamic";
	/** Savings taken at any level while frames do not fit: see DynamicSavings. */
	dynamicOptimization?: boolean;
	/** Light objects' resolution: measured in use, or as set. See depthChoice.ts's lampMode. */
	lampResolution?: LampResolution;
	/** Light objects from a grid round the camera, its finest cell: see view.ts's lightGridCell. */
	lightGrid?: "auto" | "off" | "4" | "8" | "16" | "32";
	/** Neon's glow and BloomEffect: the quality level's, or as set. See viewQualityFor. */
	bloomResolution?: "auto" | "full" | "half" | "quarter";
	/** The sun's shadow maps, texels a side, or the quality level's. */
	shadowMapSize?: "auto" | number;
	/** The material textures, one or two mip levels smaller. See setTextureDetail. */
	textureResolution?: "full" | "half" | "quarter";
	/** Decals and Textures compressed where the GPU reads ASTC: see WebGpuView.compressImages. The view is built again to change it. */
	textureCompression?: "auto" | "off";
	/** The sky's share at fewer pixels, in the lights' half-size pass: see skyModeNow. */
	skyResolution?: "full" | "half" | "quarter";
	sunShadowResolution?: "full" | "half";
	/** The sky's maps at 16 bits: see WebGpuView.skyHalf; Automatic on a touch screen (skyMapsHalf). The view is built again to change it. */
	skyMapPrecision?: "auto" | "full" | "half";
	/** The sky's share from the lighting cells or the maps: see view.ts's ambientGrid. */
	ambientLighting?: "auto" | "realtime" | "grid";
	/** How far from the camera the sky's shade is looked up: see view.ts's skyLightReach. */
	skyReach?: "auto" | "128" | "192" | "256" | "512" | "unlimited";
	/** Scene reflections following the camera, or kept on a grid: see view.ts's reflectionGrid. */
	reflectionUpdates?: "auto" | "follow" | "32" | "64" | "128";
	/** Effects' frames with the camera still, every display frame or fewer: see view.ts's stillSkip. */
	stillFrames?: "auto" | "full" | "half" | "third" | "quarter";
	/** Beams and particles at half size, or Automatic while they cover much of the screen: see particleAuto.ts. */
	particleResolution?: "auto" | "full" | "half";
	/** The depth path as measured (auto), or set for every frame: see depthChoice.ts. */
	depthPath?: "auto" | "full" | "lean";
	/**
	 * Upscaling: the place drawn at the render scale and brought up to the
	 * screen's own pixels by the renderer, still frames gathered to its
	 * detail (see upscale.ts); off or unset, the browser stretches it.
	 */
	upscale?: UpscaleMode;
	/**
	 * Lower resolution while moving: fewer pixels while the camera turns or
	 * zooms fast, brought up to the canvas (see motionScale.ts). Off unless
	 * set, on touch too: an opt-in once the A12X held 60 Hz without it.
	 */
	motionResolution?: boolean;
	/**
	 * Builds the shaders for every quality level after an update changed
	 * them, as Settings' "Build every shader" says: false for a view of
	 * its own, as the benchmark's, which must not build while it measures.
	 */
	buildShaders?: boolean;
	/** Antialiasing: see antialias.ts; unset, the quality level's. Changing it builds the view again. */
	antialias?: AntialiasMode;
	/** WebGPU's shader in half precision where the device can: see webgpu.ts's HALF. Unset, yes. */
	half?: boolean;
	/** Settings' Quality: a level, 1 to 21, or Automatic. Unset, Level 21. */
	quality?: number | "auto";
}

/** How far a press moves, in CSS pixels, before it is a drag rather than a click. */
/**
 * Whether Automatic takes the lighter choices: a computer whose GPU shares
 * 4 GB or less (lowMemory), as a Chromebook's does. Ambient lighting and the
 * light object grid as on a touch screen, FXAA for SMAA, textures without
 * anisotropic filtering, 16-bit sky and sun maps on WebGL2, Dynamic's lower
 * floor, smaller sun maps redrawn one a frame, and the near sky maps drawn
 * once the camera rests. Each setting chosen by hand still wins.
 */
export function lighterDefaults(): boolean {
	return lowMemory();
}

/** Automatic's largest sun shadow map where the GPU shares 4 GB or less: see shadowMapFor. */
const LOW_MEMORY_SHADOW_MAP = 1024;
const DRAG = 6;
/** So many parts a dragged Model looks through for what it goes on, at most. */
const THROUGH = 48;
/** How far a drag looks for Terrain under the pointer, in studs. */
const GROUND_REACH = 4000;

/** How near the pivot's mark a press takes hold of the pivot rather than the part, in CSS pixels. */
const PIVOT_GRIP = 10;

/**
 * The outline round what is picked, the thinner one round what the pointer is
 * over, and Tiled Duplicates' round each copy not made yet.
 */
const PICKED_ALPHA = 255;
const HOVER_ALPHA = 190;
const COPY_ALPHA = 215;
const EMPTY_IDS: ReadonlySet<number> = new Set();
const NONE_BESIDE: ReadonlySet<string> = new Set();
const NO_ITEMS: readonly number[] = [];

/** Outline Silhouette's parts for what is picked and what the pointer is over, each kept by its list. */
interface ControllerSilhouetteKept {
	picked: { of: readonly number[]; parts: ReadonlySet<number> } | null;
	hover: { of: readonly number[]; parts: ReadonlySet<number> } | null;
}

import { ungroups } from "../../../../app/placeGroup.js";
import { isMac, readPreferences, wheelAction } from "../../../../app/preferences.js";
import { windowsOnArm } from "../../../../app/windowsOnArm.js";
import { lowMemory, touchScreen } from "../../touch.js";
import { cloudLayerCap } from "./clouds.js";
import { WebGl2View } from "./webgl2.js";
import { shaderFingerprint, WebGpuView } from "./webgpu.js";

export { TOOLS, type Tool } from "./tools.js";

import { endUnder, FINGER_SLOP } from "./ballPress.js";
import { GesturePinch, MIN_DIST, wheelScroll, zoomThrough } from "./tools.js";
import { ALONG, type BallEnd, clampPitch, type Heading, nearerBy, turned } from "./turns.js";
import { ZoomAhead } from "./zoomAhead.js";
import { STOPS, ZoomOn } from "./zoomOn.js";

/** What the bar and Properties show, for React. */
export interface ViewportState {
	/** Null with Select put down: the camera alone. */
	tool: Tool | null;
	speed: number;
	/** The view has no perspective, as Roblox's Camera.ProjectionType has it. It is the view's own, and in no file. */
	ortho: boolean;
	/** Which way Up and Down, E and Q go. */
	riseBy: RiseBy;
	backend: "WebGPU" | "WebGL2" | null;
	/** WebGPU was asked for and was not there. */
	fellBack: boolean;
	/** Why nothing is drawn, when nothing can be. */
	error: string | null;
	/** The place as drawn: parts by shape, and what lights it. */
	summary: {
		parts: number;
		meshes: number;
		/** Of `meshes`, those drawn as their mesh rather than their box. */
		meshesDrawn: number;
		/** Seen through: Transparency above 0, or ForceField. */
		translucent: number;
		transparent: number;
		/** Unions, and of them those drawn as their boxes: too many to build in this tab. */
		unions: number;
		unionBoxes: number;
		notes: [string, string][];
	} | null;
	/** Workspace's Terrain as drawn: see `terrain.ts`. Null with none. */
	terrain: TerrainState | null;
	/** The steps a drag of the handles keeps to, in studs and degrees, each on or off. */
	snap: Snap;
	/** Something is picked, for the bar's Clear. */
	picked: boolean;
	/** What is picked, for the row over the bar: how many, and the last picked's name and class. */
	pick: Pick3d | null;
	/** Why Edit Pivot does not apply to the one thing picked (a Folder); null where it does. */
	pivotNote: string | null;
	/** Edit Pivot: the handles stand at the pivot of what is picked, square to it. */
	pivotEdit: boolean;
	/** The handles' axes: what is picked's own, or the world's. Ctrl+L, as in Studio. */
	space: "object" | "world";
	/** Enable Place Editing is on: the editing tools are offered. */
	editable: boolean;
	/** Box select, for a finger: one finger draws a box rather than orbiting, and a tap adds or takes away. */
	boxSelect: boolean;
	/** Scale's handles move both sides at once: Ctrl's, for a finger. */
	scaleBoth: boolean;
	/** Why the handles shown do not drag, said over the view; null when they do. */
	handleNote: string | null;
	/** The Rendering panel's mode and switches: the view's alone, for this session. */
	render: RenderSettings;
	/** The quality level drawn at, and whether Automatic chose it. */
	quality: { level: number; auto: boolean };
	/** The antialiasing modes the view can draw: see antialias.ts. */
	antialiasModes: AntialiasMode[];
	/** A profile running: what it is measuring, and how far along. See `runProfile`. */
	profiling: { phase: string; done: number; of: number } | null;
	/** The profile the Profiler shows: the last one finished, or one opened from a file. */
	profile: ProfileResult | null;
	/** The file `profile` was opened from; null for one taken here. */
	profileFile: string | null;
	/** A profile the page was closed in the middle of, from its trail: see ProfileTrail. */
	stoppedProfile: ProfileTrail | null;
	/** The Profiler's A/B: the view as marked (A), when, and what the view now changes from it. See runAb. */
	abMark: (AbSnapshot & { at: string }) | null;
	abChanges: string[];
	/** The last A/B finished. */
	ab: AbResult | null;
	/** The last soak finished or stopped: see runSoak. */
	soak: SoakResult | null;
	/** Which gizmos are drawn over the view: see `visualGizmos.ts`. The view's alone, for this session. */
	gizmos: GizmoSettings;
	/** The meshes costing the most triangles, and drawn most often: null until meshes are drawn. */
	heaviest: Heaviest | null;
	/** The place's assets: needed, arrived, on the GPU, and not coming. Null while it needs none. */
	assets: AssetProgress | null;
	/** The shaders being compiled before the place can be drawn whole; null once they are built: see ShaderWatch. */
	shaders: ShadersNow | null;
	/**
	 * The pixel probe: while armed, a tap on the view probes the spot rather
	 * than picking, and what it found stays until the next tap or it is put away.
	 */
	probe: { armed: boolean; result: ProbeReport | null };
	/** The stats overlay over the view (Shift+F2, or the Rendering panel), kept between visits. */
	statsOverlay: boolean;
	/**
	 * A screenshot being taken, a video about to be recorded (its countdown),
	 * or one being recorded and since when (Date.now()): see capture.ts.
	 */
	capture: { kind: "still" } | { kind: "countdown" } | { kind: "video"; since: number } | null;
	/**
	 * The menu over the view for what is picked, or on empty space for adding
	 * to Workspace: a long press let go, or a right-click. See viewMenu.ts.
	 */
	menu: ViewMenu | null;
	/** What is picked being tiled, whose numbers take the bar's place: see tiling.ts. */
	tiling: TileSession | null;
	/** Shapes being drawn, whose dock takes the bar's place: see shapes/session.ts. */
	shaping: ShapesSession | null;
	/** What is being sketched over the place, or null: see `sketches/session.ts`. */
	sketching: SketchSession | null;
	/** Shapes in Sculpt are not in the place yet: a Save puts them there. */
	shapesWait: boolean;
	/** What is shown alone, for the bar over it, a model file by itself too; null with the whole place shown. See isolate.ts. */
	isolated: IsolatedState | null;
	/** What is picked of DataModel's rows beside the place, by its row's id: see `sketches/rows.ts`. */
	beside: string | null;
	/** The notes and drawings picked there with it, by their rows' ids: none, or it among them. */
	besideAll: ReadonlySet<string>;
	/** The sculptures the view leaves out, by their rows in the place it has. Nothing of the place is changed by it. */
	shapesUnseen: ReadonlySet<number>;
}

/** What is isolated, as its bar says it. */
export interface IsolatedState {
	/** The one instance's name, or how many there are. */
	name: string;
	/** Its size: 12 × 4 × 1 studs. */
	size: string;
	/** It is a model file open by itself, all of it: there is no place to go back to. */
	file: boolean;
	/** Something is picked, and none of it is shown. */
	away: boolean;
	grid: GridChoice;
	/** The step the grid's fine lines are at now. */
	step: number;
}

/** What the probe found, with the part's name and class as the tree shows them. */
export type ProbeReport = ProbeResult & { name: string; className: string };

export interface Snap {
	move: number;
	moveOn: boolean;
	rotate: number;
	rotateOn: boolean;
	/** Plane: a part dragged by itself slides across the level it was taken at, rather than resting on what is under the pointer. */
	plane: boolean;
}

/** What is picked, as the row over the bar says it. */
export interface Pick3d {
	count: number;
	name: string;
	className: string;
}

export type Stick = "move" | "look";

/** Where a benchmark run is, for its overlay. */
export interface BenchmarkProgress {
	level: string;
	/** "6 Lights · 50 lights". */
	station: string;
	phase: string;
	done: number;
	of: number;
	/** The last station's still frame, waited for. */
	frameMs: number;
}

/** `stamp` is the version of the place it was read from, which a drag's change names. */
export type ViewportPlace = PlaceScene & {
	lighting: LightingParams;
	outline: PlaceOutline;
	stamp?: string;
	/**
	 * Meshes and images the place carries itself, by asset id: a benchmark's
	 * own (see `benchmarkAsset`), never downloaded. Into the caches as the
	 * place is set, so they are drawn as though they had already arrived.
	 */
	provided?: {
		meshes?: ReadonlyMap<string, FileMesh>;
		images?: ReadonlyMap<string, ImageBitmap>;
	};
};

/** What a hand did, for whoever writes the place to do there: see placeWriters.ts. */
export type PlaceMove = MoveAsked;
export type PlaceScale = ScaleAsked;
/** `how`: the same said as numbers, for one that a handle did. */
export type PlaceEdit = EditAsked & { how?: HandleHow };

/** Whether two are one handle; none is no handle. */
const sameHandle = (a: HandleHit | undefined, b: HandleHit | undefined): boolean =>
	a === b ||
	(!!a &&
		!!b &&
		a.kind === b.kind &&
		a.axis === b.axis &&
		(a.kind === "ring" || b.kind === "ring" || a.sign === b.sign));

/** What a handle does: Move's and Edit Pivot's arrows, Rotate's rings, Scale's balls. */
type HandleUse = "move" | "rotate" | "scale" | "pivot";

/** The handles round what is picked, as drawn and as a press meets them. */
interface HandleSet {
	use: HandleUse;
	frame: HandleFrame;
	shapes: HandleShapes;
	/** Whether they drag: grey and still where nothing picked moves. */
	live: boolean;
	/** Why they do not drag, said over the view. */
	note?: string;
	/** Scale's for a model or several things: everything grows together, about a side or the middle. */
	group?: boolean;
}

/** A press on a handle: the handles as they stood, which one, and where. */
interface HandlePress {
	use: HandleUse;
	frame: HandleFrame;
	hit: HandleHit;
	/** Where the press was, in client pixels: the drag counts from there. */
	at: { x: number; y: number };
	/** Scale's: both sides at once, by Ctrl or the bar's Both sides. */
	both: boolean;
	/** A ring's radius as drawn at the press, which the turn's wedge reaches out to. */
	radius?: number;
	/** Scale's for a model or several things: everything grows together. */
	group?: boolean;
}

/** A handle's drag under way. */
interface HandleDragging extends HandlePress {
	/** The way it drags: the arrow's, outward, or the ring's axis. */
	dir: number[];
	/** The reading at the press, along `dir` or round the ring; null until the ray gives one. */
	from: number | null;
	/** A ring's last angle, counted on past half a turn. */
	last: number;
	/** Scale's: the side's size at the press, and now. */
	size: number;
	sized: number;
	/** A model's scale: the box's extent along the handle, and the least and most side of a part in it. */
	extent?: { along: number; smallest: number; largest: number };
	/** A model's scale now: the factor, and the point it grows about. */
	grown?: { factor: number; about: number[] };
	/** One Model's scale: the Scale it had, once the host has said. */
	scaleWas?: number;
	/** Edit Pivot's turn now, in radians. */
	turned?: number;
	/** An arrow's slide now, snapped, in studs along `dir`: the readout's. */
	slid?: number;
	/** A ring's turn shown now, snapped, in radians from the press: the wedge's. */
	shown?: number;
	/** Where on the ring its wedge starts, in the ring's plane: the press's point, or its nearest on the ring. */
	sweepFrom?: number;
	/** A ring near edge on: its angle read on screen, round its middle there, this way round (see `screenAngle`). */
	onScreen?: { facing: number };
}

/** What a press on a part, on the pivot or on a handle would drag, once it moves far enough. */
interface Grip {
	items: number[];
	grab: number[];
	byPivot: boolean;
	handle?: HandlePress;
	/** One of tiling's handles, and where it was pressed. */
	tile?: { id: TileHandle; x: number; y: number };
}

/** A drag under way: what it started from, and the move it makes now. */
interface Dragging {
	items: number[];
	/** What was picked as the drag began, which names it and is picked again by its undo: a Folder, whose parts are `items`. */
	picked?: number[];
	/** Every row that moves: the items and what is in them. */
	ids: Set<number>;
	start: DragStart;
	turn: Mat3;
	move: Rigid;
	/** The pointer's last place, in client pixels, for R and T to set it down again. */
	at: { x: number; y: number };
	/** As it all was, to draw again from and to put back. */
	base: {
		place: ViewportPlace;
		words: Map<number, Float32Array>;
		pivots: Map<number, number[]>;
	};
	/**
	 * The base's place with the dragged rows in sets of their own, and those
	 * rows' own copies for `words`: made once for a base and written again on
	 * each move (showDrag), where each move copied every set and row before.
	 */
	moving: { scene: MovingScene; words: Map<number, Float32Array> } | null;
	/** A handle's drag; none for a part dragged by itself or by its pivot's mark. */
	handle?: HandleDragging;
	/** How the pivots move, where not by `move`: a resize carries a part's pivot with its middle. */
	pivotMove?: Rigid;
	/** A model's scale: the pivots go out from `about` by `factor`, keeping their turn. */
	pivotScale?: { about: number[]; factor: number };
	/** Terrain under the pointer, as the host last answered: see groundUnder. */
	ground?: {
		asking: boolean;
		/** The ray last asked about, so a ray is asked once. */
		asked: string;
		last: { point: number[]; normal: number[] } | null;
	};
	/** What the pointer has to be held still on before a Model goes on it: see standing.ts. */
	meaning?: Meaning;
}

/** Studs a second at 1×: a walk across M103's tank in about half a second. */
const BASE_SPEED = 24;
/** What a model file with no part in it is framed and gridded as: room for the first. */
const EMPTY_MODEL: Box = { low: [-8, 0, -8], high: [8, 1, 8] };
/** How long a touch holds still before it picks as Alt and a click do. */
const LONG_PRESS = 500;
/** How long a line of another's hand stands with no word of it, in milliseconds. */
const OTHER_LOST = 3000;
/** How near a line a press is on it, in pixels. */
const SKETCH_REACH = { mouse: 9, touch: 20 };
/** `flyTo` is there after so long, in milliseconds. */
const FLIES = 340;
/** How long the camera is on its way to a sketch, in milliseconds, and at the very most. */
const GLIDES = { ms: 420, most: 500 };
/** A wheel still for this long is turned anew, in milliseconds. */
const TURNS_ON = 350;
/** How fast the look stick turns the camera at its rim, in the right-drag's pixels a second. */
const LOOK_RATE = 320;

/** Two runs of scene rows as one. */
function joined(a: Float32Array, b: Float32Array): Float32Array {
	const out = new Float32Array(a.length + b.length);
	out.set(a);
	out.set(b, a.length);
	return out;
}

/** Handles that do not drag: Scale's round anything but one part. */
const HANDLE_GREY = [0.55, 0.57, 0.6];
const GIZMO = 104;
const GIZMO_AXES = [
	{ name: "X", dir: [1, 0, 0], col: "var(--gizmo-x)", dark: "var(--gizmo-x-dark)" },
	{ name: "Y", dir: [0, 1, 0], col: "var(--gizmo-y)", dark: "var(--gizmo-y-dark)" },
	{ name: "Z", dir: [0, 0, 1], col: "var(--gizmo-z)", dark: "var(--gizmo-z-dark)" },
];
/** What waits on `asap`, and the one channel it is told by. */
const waiting: ((now: number) => void)[] = [];
let channel: MessageChannel | null = null;

/**
 * Runs `run` as soon as the browser has a moment, not at the next frame: what
 * an Unlimited frame rate draws by. A message rather than a timeout, which the
 * browser holds to 4ms apart.
 */
function asap(run: (now: number) => void): void {
	if (!channel) {
		channel = new MessageChannel();
		channel.port1.onmessage = () => {
			const now = performance.now();
			for (const each of waiting.splice(0)) each(now);
		};
	}
	waiting.push(run);
	if (waiting.length === 1) channel.port2.postMessage(null);
}

/** The world's axes. */
const WORLD = [
	[1, 0, 0],
	[0, 1, 0],
	[0, 0, 1],
];

/** `v` at length 1, or the world's axis `j` where `v` has no length: a part flat on that side. */
function unit(v: number[], j: number): number[] {
	const n = Math.hypot(v[0], v[1], v[2]);
	return n > 1e-9 ? v.map((x) => x / n) : WORLD[j];
}

export interface ViewportElements {
	holder: HTMLElement;
	/**
	 * Shown, not handled: no pointer, wheel or key moves the camera or picks
	 * anything. The benchmark's view, whose runs a stray drag would spoil.
	 */
	watchOnly?: boolean;
	/**
	 * A second view (`../second/`): the camera is all there is to it. Nothing
	 * is picked, no tool is out, and what is kept with a place (shapes not made
	 * yet, its sketches) is neither read nor written here.
	 */
	looksOnly?: boolean;
}

/** How long a second view rests between two things it makes as it opens, in milliseconds. */
const REST_MS = 24;
/** What a second view's keys do, beside flying. */
const LOOKS: readonly OwnAction[] = ["focus", "fit", "stats"];
/** And with Build out there. */
const BUILDS: readonly OwnAction[] = [
	...["select", "move", "rotate", "scale", "pivot", "space", "clear", "box", "bothSides"],
] as OwnAction[];

/** The axes and the readout over them, which stand on the bar rather than in the view. */
export interface CornerElements {
	gizmo: HTMLElement;
	rotation: HTMLElement;
	/** Where the camera is, under its rotation. */
	position?: HTMLElement;
	rate: HTMLElement;
}

/**
 * An image as a renderer takes it: loadImages already decodes its colours as
 * they are, not multiplied by their alpha, which WebGL2 takes as it is. (It
 * once needed a copy made here, a long task on the page's thread for a large
 * sky face.) WebGPU gets a copy in the browser's own form: Chromium's
 * copyExternalImageToTexture multiplies a grey-and-alpha PNG decoded that way
 * by its alpha though told not to, so a Beam's scan lines (white, alpha 0.1 to
 * 0.4) came out at a third of their light. From the browser's own form the
 * copy is right for every PNG.
 */
function forView(view: ViewRenderer, image: ImageBitmap): Promise<ImageBitmap> {
	if (view.backend !== "WebGPU") return Promise.resolve(image);
	return createImageBitmap(image, { premultiplyAlpha: "default" }).catch(() => image);
}

/**
 * A Sky's images' mean colour as the view draws them (skyImagesMean), read
 * from small copies of the six: what parts fade into in Atmosphere's haze.
 * Null where the page has no canvas to read them with.
 */
function meanOfSky(faces: readonly ImageBitmap[]): number[] | null {
	try {
		const side = 32;
		const canvas = new OffscreenCanvas(side, side);
		const ctx = canvas.getContext("2d", { willReadFrequently: true });
		if (!ctx) return null;
		const pixels = faces.map((face) => {
			ctx.clearRect(0, 0, side, side);
			ctx.drawImage(face, 0, 0, side, side);
			return ctx.getImageData(0, 0, side, side).data;
		});
		return skyImagesMean(pixels, SKY_GAIN);
	} catch {
		return null;
	}
}

/**
 * A copy forView made, closed once the view has copied it to the GPU: Safari
 * frees a bitmap's pixels long after it is dropped, and a profile builds the
 * view about ten times, each with a copy of every image (an iPad's page was
 * closed for its memory). The kept original is left open.
 */
function closeCopy(copy: ImageBitmap | undefined, original: ImageBitmap): void {
	if (copy && copy !== original) copy.close();
}

/**
 * The stage sink for a busy run that keeps only the GPU's own times: one that
 * throws the waited stages away, so a renderer with timers still splits its
 * frame by stage (WebGPU labels each pass's stamps as it cuts); none where it
 * has no timers. WebGL2's stages are waited for with finish, and a sink that
 * waits at every stage of every frame drained an iPad's GPU six times a frame:
 * its moving frames took 60 to 137 ms in a busy benchmark (25 Nov 2026), and
 * nothing it measured was kept.
 */
/**
 * Whether the sky's and the sun's maps are drawn at 16 bits: Shadow map
 * precision Half, or Automatic on a touch screen or a device with 4 GB of
 * memory or less (lowMemory: a Chromebook, canary.320). The author's A12X
 * saved about 70 MB on the sky's in the showcase place and saw nothing
 * change (canary.298); the sun's, 25 MB more, the same (canary.331).
 */
export function skyMapsHalf(
	precision: "auto" | "full" | "half",
	touch: boolean,
	low = false,
): boolean {
	return precision === "half" || (precision === "auto" && (touch || low));
}

export function stagesOnly(view: Pick<ViewRenderer, "deviceFacts">): StageSink | null {
	return view.deviceFacts().timers ? () => {} : null;
}

/** A trail a profile left, unfinished, before this page load; null where storage says nothing. */
function keptTrail(): ProfileTrail | null {
	try {
		return readTrail(localStorage.getItem(TRAIL_KEY));
	} catch {
		return null;
	}
}

/** Where the display's fastest pace is kept, in ms a frame: what tells the browser's 30 Hz from the display's. */
const DISPLAY_PACE_KEY = "roswaal.displayPace";

/** The display's fastest pace kept from an earlier visit on this device, or null. */
function readDisplayPace(): number | null {
	try {
		const v = Number(localStorage.getItem(DISPLAY_PACE_KEY));
		return Number.isFinite(v) && v > 0 ? v : null;
	} catch {
		return null;
	}
}

/** The display's fastest pace kept for later visits. */
function keepDisplayPace(ms: number): void {
	try {
		localStorage.setItem(DISPLAY_PACE_KEY, ms.toFixed(2));
	} catch {
		// Kept for this visit alone.
	}
}

/** A look at the display's pace with nothing drawn (lookAtPace): how long, and how often at most. */
const LOOK_MS = 2000;
const LOOK_EVERY_MS = 15_000;
/** The most calls a look takes: two seconds at 240 Hz, and some. */
const LOOK_CALLS = 600;
/** A benchmark's look at the pace before and after it runs: gaps, and the longest it waits for them. */
const CAP_LOOK_GAPS = 40;
const IDLE_GAPS_MS = 3000;

/** How long a profile waits for a view's shaders before it goes on: see viewSettledWithin. */
const SETTLE_LIMIT_MS = 45_000;
/**
 * How long a profile or A/B draws frames for the light grid to be filled
 * before it goes on: a 64-stud cascade whole is 256 frames of its budget.
 */
const GRID_SETTLE_MS = 15_000;
/**
 * A screenshot's waits, shorter than a profile's: someone is waiting for the
 * picture. Past them it is taken as the view then is.
 */
const CAPTURE_ASSETS_MS = 5000;
const CAPTURE_PIPELINES_MS = 15_000;
const CAPTURE_GRID_MS = 8000;

/**
 * How long a start's shader build may go without a pipeline or an asset
 * coming ready before the place's assets load anyway (shadersFirst.ts).
 */
const SHADERS_FIRST_MS = 20000;

/**
 * The Sky's mean colour the view read from its images (skyHaze), carried
 * from the lighting before an edit to the place's new lighting where the Sky
 * is the same: the host never sends it. Without it every edit read as a
 * lighting change once the images were in, and gave the lighting again
 * (stale reflections and light grid each time), and the haze took
 * Atmosphere's colour for the moment before the images' mean was put back.
 */
export function carrySkyMean(was: LightingParams, next: LightingParams): void {
	if (was.skyMean && !next.skyMean && JSON.stringify(next.skybox) === JSON.stringify(was.skybox))
		next.skyMean = was.skyMean;
}

/** Workspace's row in `place`, -1 for none. */
function workspaceOf({ outline: { nodes, classes } }: ViewportPlace): number {
	return nodes.findIndex(([cls, , parent]) => parent < 0 && classes[cls] === "Workspace");
}

/** `place` with nothing in it. */
const onlyRowsOfNone = (place: ViewportPlace): PlaceScene => onlyRows(place, EMPTY_IDS);

/** Whether `row` is somewhere under `holder`. */
function isUnder(nodes: PlaceOutline["nodes"], row: number, holder: number): boolean {
	for (let at = nodes[row]?.[2] ?? -1; at >= 0; at = nodes[at][2]) if (at === holder) return true;
	return false;
}

const TURN = Math.PI * 2;
/** Frames waited for what is seen to be read back, while what reads it is built. */
const DEEP_TRIES = 90;

/** The places whose shapes from another time were looked for since the page was opened. */
const sketchTold = {
	/** The browser refused a sketch that nothing else has: said where it is drawn. */
	unkept: () =>
		sayAtHand({
			words: "This browser has no room to keep your sketch. Export the project to keep it.",
			warns: true,
			stays: true,
		}),
	lost: (lines: number) =>
		showToast({
			title: `${lines === 1 ? "A line" : `${lines} lines`} of the sketches could not be read`,
			detail: "Damaged in the file. All the others are here.",
			tone: "warn",
		}),
};
/** How far into the view Terrain is asked for, studs. */
const LAND_REACH = 6000;
/** Seen from less far above than this the ground is hardly there: see `shownBefore`. */
const LOW = Math.PI / 18;
const recovered = new Set<string>();
/** The places whose own sketch was offered since the page was opened. */
const sketchesOffered = new Set<string>();
/** And those whose Models have notes with them. */
const withinOffered = new Set<string>();

/** The rows of the Folders a sketch is in for Studio. */
function sketchRows(
	{ nodes, classes }: PlaceOutline,
	which: "own" | "within",
): ReadonlySet<number> {
	return rowsWithin(
		nodes,
		nodes.flatMap(([, , parent, flags], i) => {
			if (!(flags & SKETCHED)) return [];
			// The place's own is in Workspace itself: any other came with a Model.
			const own = nodes[parent]?.[2] === -1 && classes[nodes[parent][0]] === "Workspace";
			return own === (which === "own") ? i : [];
		}),
	);
}
const hasLines = (book: SketchBook | null): boolean => !!book && lineCount(book.sketch) > 0;
function sansSketch(whole: ViewportPlace, scene: ViewportPlace, which: "own" | "within") {
	const rows = sketchRows(whole.outline, which);
	return rows.size > 0 ? sceneWithout(scene, rows) : scene;
}

export class ViewportController {
	/** The place's Terrain, meshed off the page and handed to the view: see terrain.ts. */
	private readonly terrain = new TerrainLoader(
		// Kept while something is isolated, and none of it drawn.
		() => (this.isolation ? null : this.view),
		placeTerrain,
		(state) => {
			const rows = state?.rows.join() ?? "";
			const before = this.state.terrain?.rows.join() ?? "";
			this.set({ terrain: state });
			// Its materials' textures, once it is known which they are.
			if (rows !== before && this.view && this.place) this.loadLooks(this.view, this.place);
		},
	);

	/** The place's Terrain shown as the scene now says, from where the camera is. */
	private showTerrain(place: ViewportPlace): void {
		this.terrain.show(place.terrain, place.stamp, this.view ? this.camera().eye : [0, 0, 0]);
	}

	private state: ViewportState = {
		tool: "select",
		speed: 1,
		ortho: false,
		riseBy: "vertical",
		backend: null,
		fellBack: false,
		error: null,
		summary: null,
		terrain: null,
		snap: { move: 0.5, moveOn: true, rotate: 5, rotateOn: true, plane: false },
		picked: false,
		pick: null,
		pivotNote: null,
		pivotEdit: false,
		space: "object",
		editable: false,
		boxSelect: false,
		scaleBoth: false,
		handleNote: null,
		render: DEFAULT_RENDER,
		quality: { level: TOP_LEVEL, auto: false },
		antialiasModes: ["off", "fxaa", "smaa", "msaa4", "taa"],
		profiling: null,
		profile: null,
		profileFile: null,
		stoppedProfile: keptTrail(),
		abMark: null,
		abChanges: [],
		ab: null,
		soak: null,
		gizmos: DEFAULT_GIZMOS,
		heaviest: null,
		assets: null,
		shaders: null,
		probe: { armed: false, result: null },
		statsOverlay: overlayKept(),
		capture: null,
		menu: null,
		tiling: null,
		shaping: null,
		sketching: null,
		shapesWait: false,
		isolated: null,
		beside: null,
		besideAll: NONE_BESIDE,
		shapesUnseen: EMPTY_IDS,
	};
	private listeners = new Set<() => void>();
	private place: ViewportPlace | null = null;
	/** The place as the host last gave it, before unions or a drag changed the copy drawn. */
	private host: ViewportPlace | null = null;
	/** Each drawn part's 14 words, by its row in the DataModel browser. */
	private words = new Map<number, Float32Array>();
	/** The rows the view draws, by id: what Outline Silhouette can line (a union waiting for its parts is not one). */
	private drawnIds = new Set<number>();
	private kids: number[][] = [];
	/** Pivots from the scene: see `PlaceScene.pivots`. */
	private pivots: Record<number, number[]> = {};
	private workspace = -1;
	/** What is picked, by row, the last picked last: the browser's selection too. Always numbered as `place`. */
	private selection: readonly number[] = [];
	/**
	 * What the browser picked in a version of the place the view has not drawn
	 * yet, by that version's numbers: nothing is picked here until it has. An
	 * undo's answer picks at once, and its scene waits for the changes behind
	 * it, so undone and redone fast the numbers were outlined on the parts
	 * that had them before (the author, on an M2 iPad, 23 Dec 2026).
	 */
	private toPick: { indices: readonly number[]; outline: PlaceOutline } | null = null;
	/** The nodes `selection` and `hover` are numbered by. */
	private numbered: PlaceOutline["nodes"] | null = null;
	/** Counts the numberings drawn: a pick the GPU answers after another came is of a part that may not have its number now. */
	private numbering = 0;
	private cam = { target: [0, 0, 0], yaw: 0.8, pitch: 0.42, dist: 60 };
	private framed = false;
	private view: ViewRenderer | null = null;
	private canvas: HTMLCanvasElement | null = null;
	private els: ViewportElements | null = null;
	private corner: CornerElements | null = null;
	private mounted = 0;
	private pending = false;
	/** While the profile's display-paced frames run: each one's page time. See PageTime. */
	private pageSink: PageSample[] | null = null;
	/** The overlays' time in the frame being drawn: see PageTime. */
	private overlayMs = 0;
	/** A profile is drawing its own frames, one at a time: see waitedFrames. */
	private ownFrames = false;
	private holding = 0;
	private looping = false;
	private frames: number[] = [];
	private held = new Set<string>();
	/** The touch sticks, each -1 to 1 across and down, and the up and down buttons. */
	private sticks: Record<Stick, [number, number]> = { move: [0, 0], look: [0, 0] };
	private rise = 0;
	/** Where a phone held sideways lets a touch start a stick; null where the sticks are drawn in their places. */
	private pad: StickPad | null = null;
	private readonly thumbs = new FloatingSticks(
		(stick, x, y) => this.setStick(stick, x, y),
		(stick, thumb) => this.pad?.show(stick, thumb),
	);
	private flying = false;
	private turning = 0;
	/**
	 * The camera drags' step for the frame at `now`, set by `attach`: whether
	 * the camera is still catching up with a pointer. See resample.ts.
	 */
	private cameraStep: ((now: number) => boolean) | null = null;
	/** Whose the pointers are, for what hears them before the view does (shapes/hands.ts), set by `attach`. */
	private viewHands: {
		/** A touch that was another's is the view's. */
		take: (id: number, type: string, t: number, x: number, y: number) => void;
		/** Every pointer the view has is let go of. */
		letGo: () => void;
	} | null = null;

	/** `onPick` hears each pick made in the view: everything picked, the last picked last. */
	constructor(private readonly onPick: (indices: readonly number[]) => void) {
		// One sun map a frame while only the camera moves, where the GPU shares
		// 4 GB or less, or on a computer with few threads (weakComputer).
		const weak = lowMemory() || weakComputer(undefined, touchScreen());
		CascadeCadence.perFrame = weak ? 1 : Number.POSITIVE_INFINITY;
		// And the near sky maps, and terrain's nodes in the sky's maps, drawn
		// round the camera once it rests (WebGL2).
		WebGl2View.holdNear = weak;
		// And fewer CloudLayers drawn on a touch screen or with little memory.
		WebGpuView.cloudLayers = WebGl2View.cloudLayers = cloudLayerCap(touchScreen() || lowMemory());
		// And Dynamic's render scale one step further down: see LOW_MEMORY_STEPS.
		DynamicScale.steps = lowMemory() || windowsOnArm() ? LOW_MEMORY_STEPS : DYNAMIC_STEPS;
		// Textures filtered without anisotropy: a tap fewer on every part's pixel.
		TEXTURE_FILTER.anisotropy = lighterDefaults() ? 1 : 4;
		// Effects stop drawing while the tab is hidden: see `redraw`.
		if (typeof document !== "undefined")
			document.addEventListener("visibilitychange", () => {
				// A hidden page's frames stop: what held them says nothing once it is shown.
				if (document.hidden) this.pace.reset();
				else this.redraw();
			});
	}

	// -- for React ---------------------------------------------------------------

	subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	};

	getState = (): ViewportState => this.state;

	private set(patch: Partial<ViewportState>): void {
		const wasProfiling = this.state.profiling !== null;
		this.state = { ...this.state, ...patch };
		// Starting or ending a measurement: the view drawn as it is to be measured,
		// or as it was chosen again (see withSavings).
		if (wasProfiling !== (this.state.profiling !== null))
			this.view?.setRender(this.withSavings(this.state.render));
		for (const l of this.listeners) l();
	}

	// -- the place ---------------------------------------------------------------

	/** The place to draw, from the host: again after the file changes. */
	setPlace(whole: ViewportPlace): void {
		for (const [asset, mesh] of whole.provided?.meshes ?? [])
			this.meshCache.set(asset, Promise.resolve(mesh));
		for (const [asset, image] of whole.provided?.images ?? [])
			this.images.set(asset, Promise.resolve(image));
		// Another place's file has nothing isolated; the same one, its tab come back to, still has.
		if (this.isolation && this.isolatedIn !== this.placeFile) this.endIsolation();
		const fromModel = this.modelFile;
		this.modelFile = whole.outline.model === true;
		this.autoAfresh();
		// Its bar and its grid went with the last file: this one's are given below.
		this.gridAt = null;
		if (this.state.isolated && !this.isolation) this.set({ isolated: null });
		this.sketchHidden = hasLines(this.bookHere());
		const place = this.seen(whole);
		// A drag under way was of the place as it was: what is read now stands.
		this.drag = null;
		this.endTile();
		// Another place has shapes of its own, and sketches.
		const same = this.shapesIn.file === this.placeFile;
		const left = !same && this.state.shaping && hasSculpture(this.shapesIn.key);
		this.endShapes(same);
		this.endSketch(true);
		if (left)
			showToast({
				title: "Your shapes are waiting",
				detail: `They are kept with ${this.shapesIn.file.split("/").pop()}.`,
				icon: "shapes",
			});
		this.ahead = false;
		this.aheadOf = null;
		this.placeGiven = place;
		// Another place: Automatic's depth path as this device's, or measured for it.
		this.depthAfresh();
		// The start log: another place into the view there is, or the view's own start.
		beginStart(this.view ? "Place opened" : "View starting", `${partCount(place)} parts`);
		if (this.state.probe.result) this.set({ probe: { ...this.state.probe, result: null } });
		this.redrawsLogged = 0;
		this.place = place;
		this.host = whole;
		this.adopt(place);
		this.openBook();
		this.showTerrain(whole);
		if (this.view) {
			this.tally.begin();
			this.view.placeOpened?.();
			this.view.setScene(place);
			this.loadLooks(this.view, place);
			this.loadImages(this.view, place);
			this.view.setLighting(this.lit(place.lighting));
			this.loadSky(this.view, place.lighting);
			this.loadSunImage(this.view, place.lighting);
			this.loadMeshes(this.view, place);
			this.loadUnions(this.view, place);
			this.showOverlay();
			this.refreshSelection();
			logStep("Scene given to the view");
			this.firstFrameLog = true;
		} else void this.start();
		// A file each time it comes to the front, a place after a model file too.
		// Where its camera was moved to and left, it is put after (placeCamera.ts).
		this.frameSized = this.modelFile && !this.canvas?.clientHeight;
		if (this.modelFile) this.frameIsolated(false);
		else if (!this.framed || fromModel) {
			this.framed = true;
			this.startView(place);
		}
		this.giveGrid();
		this.isolatedDrawn();
		this.tileWaiting();
	}

	/**
	 * The place again after an edit, drawn where it stands: the camera, the
	 * pick and what has been downloaded stay, the view's rows are replaced
	 * once, and the meshes are given again only when the place names others.
	 * A drag under way carries on from it.
	 *
	 * `asShown`: it is what the steps shown ahead of it said it would be
	 * (`showStep`). It is on screen then, and is not drawn again.
	 */
	updatePlace(place: ViewportPlace, asShown = false): void {
		const { view, host } = this;
		if (!view || !host) {
			this.setPlace(place);
			return;
		}
		// A file of the same name in another project has sketches of its own.
		if (this.bookIn !== this.shapesOf()) this.openBook();
		const ahead = this.aheadOf;
		this.host = place;
		if (
			asShown &&
			this.ahead &&
			ahead?.whole &&
			this.place &&
			place.stamp !== undefined &&
			sameVersion(ahead.at, place.stamp) &&
			!this.drag &&
			!this.state.tiling &&
			!this.away
		) {
			carrySkyMean((this.placeGiven ?? host).lighting, place.lighting);
			this.ahead = false;
			this.aheadOf = null;
			this.placeGiven = this.seen(place);
			this.place = { ...this.place, stamp: place.stamp, outline: place.outline };
			this.isolatedDrawn();
			this.tileWaiting();
			return;
		}
		this.drawPlace(view, place);
	}

	/** The last preview shown, for its end to have something to undo. */
	private previewed = false;

	/**
	 * A gradient or a curve being dragged in Properties, on the instances it
	 * is of; null, each as the place has it. Drawn over the scene there is,
	 * which stays as it was: the place given after the change is written
	 * takes over from it.
	 */
	previewEffect(preview: EffectPreview | null): void {
		const { view, place } = this;
		if (!view || !place || (!preview && !this.previewed)) return;
		const effects = preview ? withSequence(place.effects, preview) : place.effects;
		this.previewed = effects !== place.effects;
		if (view.retuneEffects(effects)) this.redraw();
	}

	/** The scene with a colour being picked on it, while it is; null, none is. */
	private recoloured: Recoloured | null = null;

	/**
	 * A part's colour as it is picked in Properties, on the instances it is
	 * of; null, each as the place has it. As `previewEffect`: drawn over the
	 * scene there is, and the place given once it is written takes over. A
	 * colour that is no part's own, a light's or the sky's, is not shown
	 * until then.
	 */
	previewColour(preview: ColourPreview | null): void {
		const { view, place } = this;
		const was = this.recoloured;
		if (!view || !place || this.drag || (!preview && !was)) return;
		if (!preview) {
			this.recoloured = null;
			if (!was || was.of !== place) return;
			if (!view.moveRows?.(place, was.ids, was.touched)) view.setScene(place, true);
			this.redraw();
			return;
		}
		if (preview.property !== "Color") return;
		let now = was;
		if (!now || now.of !== place || !preview.ids.every((id) => now?.asked.has(id)))
			now = new Recoloured(place, preview.ids);
		if (now.count === 0) return;
		this.recoloured = now;
		now.paint(preview.rgb, preview.transparency);
		if (!view.moveRows?.(now.scene, now.ids, now.touched)) view.setScene(now.scene, true);
		this.redraw();
	}

	/** What the colour picker's dropper and its Place colours ask of the view. */
	readonly colours: ColourSource = {
		box: () => this.canvas?.getBoundingClientRect() ?? new DOMRect(),
		at: (x, y) => {
			const place = this.rayed();
			const box = this.colours.box();
			if (!place || !this.onPicture(x - box.left, y - box.top, box)) return null;
			const hit = rayHit(place, this.eye(), this.rayAt(x - box.left, y - box.top, box));
			const rgb = hit && colourOfRow(place, hit.id);
			return rgb ? { rgb, of: place.outline?.nodes[hit.id]?.[1] || "Part" } : null;
		},
		used: (most) => (this.place ? coloursUsed(this.place, most) : []),
	};

	/**
	 * `whole`, the host's or a step ahead of it, in the view where the last one
	 * given was: all of it, or what is isolated. `again`: the version drawn
	 * already, shown whole or in part, with nothing tiled or ahead let go.
	 */
	private drawPlace(view: ViewRenderer, whole: ViewportPlace, again = false): void {
		const was = this.placeGiven ?? this.host ?? whole;
		const drag = this.drag;
		this.recoloured = null;
		if (!again) {
			// Made, or changed under it: the place as it now is.
			if (this.state.tiling && !this.state.tiling.getState().making)
				showToast({
					title: this.modelFile ? "The file changed" : "The place changed",
					detail: "Nothing was tiled.",
					tone: "warn",
				});
			this.endTile();
			this.ahead = false;
			this.aheadOf = null;
		}
		const place = this.seen(whole);
		this.placeGiven = place;
		this.adopt(place);
		this.showTerrain(whole);
		// Its unions in the one scene given, where every one has been read
		// already: given late, they built the whole scene again, and their
		// meshes again with it, up to four times an edit on a large place (the
		// author's video, 15 Dec 2026).
		const drawn = this.unionsNow(place);
		this.place = drawn;
		this.unionsBoxed(drawn);
		view.setScene(drawn);
		this.loadLooks(view, drawn);
		this.loadImages(view, place);
		// The lighting again only when the edit changed it: each time, it made
		// the reflections and the light grid stale for an edit to a part.
		carrySkyMean(was.lighting, place.lighting);
		if (JSON.stringify(place.lighting) !== JSON.stringify(was.lighting)) {
			view.setLighting(this.lit(place.lighting));
			this.loadSky(view, place.lighting);
			this.loadSunImage(view, place.lighting);
		}
		if (JSON.stringify(place.meshes ?? []) !== JSON.stringify(was.meshes ?? []))
			this.loadMeshes(view, drawn);
		this.loadUnions(view, place, drawn !== place);
		this.showOverlay(view);
		if (drag) {
			// From the place as it now is: what the drag holds, where it now stands.
			const words = new Map<number, Float32Array>();
			const pivots = new Map<number, number[]>();
			for (const id of drag.ids) {
				const w = this.words.get(id);
				if (w) words.set(id, w);
				const p = this.pivots[id];
				if (p) pivots.set(id, p);
			}
			drag.base = { place: this.place, words, pivots };
			this.showDrag();
		}
		this.isolatedDrawn();
		this.refreshSelection();
		if (again) this.state.tiling?.placeDrawn();
		this.state.shaping?.placeDrawn();
		this.shapesSeen?.placeDrawn();
		this.tileWaiting();
	}

	/** What the controller keeps of a place for picking, boxes and the summary. */
	private adopt(place: ViewportPlace): void {
		this.words.clear();
		this.drawnIds = new Set();
		this.silhouetteKept = { picked: null, hover: null };
		for (const set of [place.kinds, place.translucent])
			for (const k of SCENE_KINDS) {
				const { data, count } = set[k];
				const u = new Uint32Array(data.buffer, data.byteOffset, data.length);
				for (let i = 0; i < count; i++) {
					this.words.set(
						u[i * SCENE_STRIDE + 13],
						data.slice(i * SCENE_STRIDE, (i + 1) * SCENE_STRIDE),
					);
					this.drawnIds.add(u[i * SCENE_STRIDE + 13]);
				}
			}
		this.pivots = place.pivots ?? {};
		this.boxesMoved();
		this.itemsKept = null;
		const { nodes, classes } = place.outline;
		this.kids = nodes.map(() => []);
		this.workspace = -1;
		nodes.forEach(([cls, , parent], i) => {
			if (parent >= 0) this.kids[parent].push(i);
			else if (classes[cls] === "Workspace") this.workspace = i;
		});
		// Numbered anew: what was picked or under the pointer may be another
		// part's number now, and only the browser knows which it is.
		const was = this.numbered;
		this.numbered = nodes;
		if (was && !sameNumbers(was, nodes)) {
			this.numbering++;
			this.hover = null;
			this.selection = [];
		}
		if (this.toPick && sameNumbers(this.toPick.outline.nodes, nodes)) {
			this.selection = this.toPick.indices;
			this.toPick = null;
		}
		if (this.pickLater && place.stamp === this.pickLater.stamp) {
			this.selection = this.pickLater.items;
			this.pickLater = null;
		}
		this.selection = this.selection.filter((i) => i < nodes.length);
		this.set({
			picked: this.toPick !== null || this.selection.length > 0,
			pick: this.pickSaid(place.outline),
			// The place's own outline: adopted before it is the view's.
			pivotNote: this.pivotNote(place.outline),
			summary: {
				parts: this.words.size,
				meshes: meshPartRows(place.kinds.mesh, place) + meshPartRows(place.translucent.mesh, place),
				meshesDrawn: 0,
				translucent: SCENE_KINDS.reduce((n, k) => n + place.translucent[k].count, 0),
				transparent: place.transparent,
				unions: place.unions?.length ?? 0,
				unionBoxes: place.unionBoxes?.length ?? 0,
				notes: this.lightingNotes(place.lighting),
			},
		});
	}

	/**
	 * What is picked elsewhere -- the tree, or Properties -- to outline, each on
	 * its own. Leaves the camera be. `outline` is the one `indices` are of:
	 * where the view has not drawn that version, they wait for it (`toPick`).
	 */
	select(indices: readonly number[], outline?: PlaceOutline): void {
		const drawn = this.place?.outline.nodes;
		const waits =
			outline && drawn && indices.length > 0 && !sameNumbers(outline.nodes, drawn)
				? { indices: [...indices], outline }
				: null;
		if (indices.length > 0) this.pickBeside(null);
		if (!waits && !this.toPick && sameItems(indices, this.selection)) return;
		this.cancelTile();
		this.toPick = waits;
		this.selection = waits ? [] : [...indices];
		// The menu was for what was picked.
		this.closeMenu();
		this.set({ picked: indices.length > 0, pick: this.pickSaid() });
		const pivotNote = this.pivotNote();
		if (pivotNote !== this.state.pivotNote) this.set({ pivotNote });
		if (this.alone) this.tellIsolated();
		if (this.state.gizmos.picked) this.showOverlay();
		this.refreshSelection();
	}

	/** What is picked, for the row over the bar; null with nothing picked. */
	private pickSaid(drawn = this.place?.outline): Pick3d | null {
		// Said at once where it waits to be outlined.
		const items = this.toPick?.indices ?? this.selection;
		const outline = this.toPick?.outline ?? drawn;
		const last = items[items.length - 1];
		const node = last === undefined ? undefined : outline?.nodes[last];
		if (!outline || !node) return null;
		return {
			count: items.length,
			name: node[1],
			className: isShape(outline, last) ? SHAPE_CLASS : (outline.classes[node[0]] ?? ""),
		};
	}

	/** The menu for what is picked, opened at the page's `x`, `y` by the row's chip rather than a press on a part. */
	menuForPicked(x: number, y: number, touch: boolean): void {
		if (!this.place) return;
		const at = { x, y, stamp: this.place.stamp, touch };
		const menu = viewMenuFor(this.place.outline.nodes, this.selection, at, -1);
		if (menu) this.set({ menu });
	}

	/** Whether the menu for `items` offers Ungroup. */
	ungroups(items: readonly number[]): boolean {
		return this.place !== null && ungroups(this.place.outline, items);
	}

	/** Why one of Hierarchy's entries has nothing to pick for `items`; undefined where it has. */
	hierarchyProblem(items: readonly number[], action: HierarchyAction): string | undefined {
		const { nodes = [], model } = this.place?.outline ?? {};
		const problem = hierarchyProblem(nodes, items, action);
		// A model file's own row is not an instance to pick.
		if (problem || !model || hierarchyPick(nodes, items, action).some((row) => row !== 0))
			return problem;
		return "It is at the top of the file";
	}

	/** Picks nothing: the bar's Clear, and Esc. */
	clear(): void {
		this.pickBeside(null);
		if (this.selection.length === 0 && !this.toPick) return;
		this.select([]);
		this.onPick([]);
	}

	/** What a pick in the view picks, told to the browser. */
	private pickHere(indices: readonly number[]): void {
		// The browser is at a version not drawn yet, and would read these by its numbers.
		if (this.toPick && indices.length > 0) return;
		this.select(indices);
		this.onPick(this.selection);
	}

	// -- the menu over the view ----------------------------------------------------

	/** When the menu last closed: a press that closed it is not a tap on the view. */
	private menuShut = Number.NEGATIVE_INFINITY;

	/**
	 * What a press that opens the menu picks: what a click with `reach` would,
	 * at the part `part` (-1, none), unless it is picked already or in
	 * something that is. `adding`: added to what is picked (Box, for a finger).
	 */
	private pickForMenu(part: number, reach: Reach, adding: boolean): void {
		const nodes = this.place?.outline.nodes ?? [];
		const target = part >= 0 ? this.clickTarget(part, reach) : -1;
		const next = menuPick(nodes, this.selection, part, target, adding);
		if (next) this.pickHere(next);
	}

	/**
	 * The menu over the view at the page's `x`, `y`, for what is picked after a
	 * press on `part`: what its Add section adds goes on what the ray through
	 * the press meets.
	 */
	private openMenu(x: number, y: number, part: number, touch: boolean): void {
		if (!this.place) return;
		const inner = this.clickTarget(part, this.reachFor(true));
		const menu = viewMenuFor(
			this.place.outline.nodes,
			this.selection,
			{ x, y, stamp: this.place.stamp, touch, part },
			inner,
			this.aimAt(x, y) ?? undefined,
		);
		if (menu) this.set({ menu: { ...menu, ...this.sketchedAt(x, y, touch) } });
	}

	/**
	 * The menu for adding to Workspace at the page's `x`, `y`, after a press on
	 * empty space, Terrain or the sky: what it adds goes on what the ray
	 * through the press meets, as the camera is now.
	 */
	private openSpaceMenu(x: number, y: number, touch: boolean): void {
		const aim = this.aimAt(x, y);
		if (!this.place || !aim) return;
		const into = this.modelFile ? this.fileName() : "Workspace";
		const menu = spaceMenuFor({ x, y, stamp: this.place.stamp, touch }, aim, into);
		if (menu) this.set({ menu: { ...menu, ...this.sketchedAt(x, y, touch) } });
	}

	/** The ray through the page's `x`, `y`, as the camera is now: null with no canvas. */
	private aimAt(x: number, y: number): InsertAim | null {
		const canvas = this.canvas;
		if (!canvas) return null;
		const box = canvas.getBoundingClientRect();
		const d = this.rayAt(x - box.left, y - box.top, box);
		const n = Math.hypot(d[0], d[1], d[2]) || 1;
		const dir = d.map((v) => v / n);
		// With no perspective from before all that is seen, and not from as far back as the eye is.
		const by = this.state.ortho ? FAR_BACK + this.camera().near : 0;
		return { eye: this.eye().map((v, a) => v + dir[a] * by), dir };
	}

	/** Closes the menu over the view: chosen from, or pressed away from. */
	closeMenu(): void {
		if (!this.state.menu) return;
		this.menuShut = performance.now();
		this.set({ menu: null });
	}

	/** The menu's Select entry: what Alt and a click would have picked at the press. */
	pickInner(): void {
		const menu = this.state.menu;
		const inner = menu?.kind === "picked" ? menu.inner : null;
		if (inner) this.pickHere([inner.index]);
	}

	private refreshSelection(): void {
		this.showSelection();
		this.drawHandles();
		this.redraw();
	}

	/**
	 * The selection as the view is told it: its outline, drawn or hidden for a
	 * capture, and what a SketchbookEffect makes of what is picked, which a
	 * capture keeps, as it is the page's and no mark of the editor's.
	 */
	private showSelection(): void {
		const silhouette = this.outlineMode() === "silhouette";
		this.view?.setSelection(
			this.outlines(),
			this.pickedParts(),
			this.unmarked() || silhouette
				? this.pickedBoxes("own", () => this.boxesOf(this.selection, PICKED_ALPHA))
				: undefined,
		);
		this.view?.setSilhouette?.(silhouette ? this.silhouette() : null);
	}

	/** What is picked in the place has no outline: for a capture, and while shapes are worked on. */
	private unmarked(): boolean {
		return this.hidden("selection") || this.away;
	}

	private outlineMode(): OutlineMode {
		return this.options.outlineMode ?? "axis";
	}

	/**
	 * Outline Silhouette's parts: those drawn in what is picked and in what
	 * the pointer is over, and boxes round them for where on the screen the
	 * line can be. Null where neither has a drawn part.
	 */
	private silhouette(): Silhouette | null {
		const picked = this.unmarked() ? [] : this.selection;
		const over = this.hovered();
		const parts = this.silhouetteParts(picked, "picked");
		const hover = over === null ? EMPTY_IDS : this.silhouetteParts([over], "hover");
		if (parts.size === 0 && hover.size === 0) return null;
		const drawn = () =>
			this.boxesOf(
				picked.filter((i) => this.drawsParts(i)),
				PICKED_ALPHA,
			);
		const boxes = picked === this.selection ? this.pickedBoxes("drawn", drawn) : drawn();
		const under = this.boxesOf(over !== null && hover.size > 0 ? [over] : [], PICKED_ALPHA);
		return {
			picked: parts,
			hover,
			bounds: boundsOf(joined(boxes, under)),
			colour: this.palette.selection,
			alpha: [PICKED_ALPHA / 255, HOVER_ALPHA / 255],
		};
	}

	/**
	 * Every drawn part in these, by its row's id: the same set for the same
	 * list until the place is another, so a view keeps what it made of it
	 * through a drag's frames and the pointer's moves.
	 */
	private silhouetteParts(
		indices: readonly number[],
		slot: keyof ControllerSilhouetteKept,
	): ReadonlySet<number> {
		const kept = this.silhouetteKept[slot];
		if (kept && (kept.of === indices || sameItems(kept.of, indices))) return kept.parts;
		const parts = new Set<number>();
		const visit = (i: number) => {
			if (this.drawnIds.has(i)) parts.add(i);
			for (const k of this.kids[i] ?? []) visit(k);
		};
		for (const index of indices) visit(index);
		this.silhouetteKept[slot] = { of: indices, parts };
		return parts;
	}
	private silhouetteKept: ControllerSilhouetteKept = { picked: null, hover: null };

	/** Whether there is a drawn part in this instance, or it is one. */
	private drawsParts(index: number): boolean {
		if (this.drawnIds.has(index)) return true;
		for (const k of this.kids[index] ?? []) if (this.drawsParts(k)) return true;
		return false;
	}

	/**
	 * Every drawn part in what is picked, by its row's id: what a
	 * SketchbookEffect that keeps the selection leaves in colour. The same
	 * set until the selection or the parts change, as the pointer moving
	 * over something else asks again.
	 */
	private pickedParts(): ReadonlySet<number> {
		const kept = this.partsKept;
		if (kept && kept.of === this.selection) return kept.parts;
		const parts = new Set<number>();
		const visit = (i: number) => {
			if (this.words.has(i)) parts.add(i);
			for (const k of this.kids[i] ?? []) visit(k);
		};
		for (const index of this.selection) visit(index);
		this.partsKept = { of: this.selection, parts };
		return parts;
	}
	private partsKept: { of: readonly number[]; parts: ReadonlySet<number> } | null = null;

	/**
	 * Each thing picked, solid, and what the pointer is over, faint, each in
	 * the selection's blue, as Outline Mode boxes them. Outline Silhouette
	 * lines their shapes instead (silhouette): a box only for what has no
	 * drawn part of its own to line.
	 */
	private outlines(): Float32Array {
		const boxed =
			this.outlineMode() === "silhouette"
				? (list: readonly number[]) => list.filter((i) => !this.drawsParts(i))
				: (list: readonly number[]) => list;
		const picked = this.unmarked() ? [] : this.selection;
		const over = this.hovered();
		const faint =
			over === null ? new Float32Array(0) : this.boxesOf(boxed([over]), HOVER_ALPHA, true);
		const lined = () => this.boxesOf(boxed(picked), PICKED_ALPHA, true);
		const solid = picked === this.selection ? this.pickedBoxes(this.outlineMode(), lined) : lined();
		const others = this.buildsHere && !this.unmarked() ? this.othersPicks : null;
		const theirs =
			others && others.stamp === this.place?.stamp && others.items.length > 0
				? this.boxesOf(boxed(others.items), HOVER_ALPHA, true)
				: new Float32Array(0);
		return joined(joined(joined(solid, faint), theirs), this.copyOutlines());
	}

	/** Tiled Duplicates' copies, a box round each. */
	private copyOutlines(): Float32Array {
		const rows = this.hidden("selection") ? null : this.state.tiling?.copyBoxes();
		if (!rows) return new Float32Array();
		const out = new Float32Array(rows.length);
		for (let i = 0; i < rows.length; i += SCENE_STRIDE)
			out.set(
				tintedOutline(rows.subarray(i, i + SCENE_STRIDE), COPY_ALPHA, this.palette.selection),
				i,
			);
		return out;
	}

	/**
	 * Boxes round what is picked, made once and kept until it or the parts
	 * change: the pointer passing over the view asks for them each time, and
	 * thousands may be picked. `kind` tells one set of them from another.
	 */
	private pickedBoxes(kind: OutlineMode | "own" | "drawn", make: () => Float32Array): Float32Array {
		const kept = this.boxesKept.get(kind);
		if (kept?.of === this.selection) return kept.boxes;
		const boxes = make();
		this.boxesKept.set(kind, { of: this.selection, boxes });
		return boxes;
	}
	private boxesKept = new Map<string, { of: readonly number[]; boxes: Float32Array }>();

	/** What the pointer is over, outlined faintly: not when it is picked, or hidden. */
	private hovered(): number | null {
		const { hover } = this;
		if (this.hidden("hover") || hover === null) return null;
		// What is picked has an outline of its own, where that is drawn.
		return this.unmarked() || !this.selection.includes(hover) ? hover : null;
	}

	/**
	 * Each of `indices`' boxes, in the selection's blue at `alpha`. `asShown`:
	 * square to the world where Outline Mode is World Aligned Bounds Box;
	 * else each on its own axes (boxFor), as before 1.1.0-rc.27.
	 */
	private boxesOf(indices: readonly number[], alpha: number, asShown = false): Float32Array {
		const world = asShown && this.outlineMode() === "world";
		const boxes: Float32Array[] = [];
		for (const index of indices) {
			const box = world ? this.worldBoxOf(index) : this.boxFor(index);
			if (box.length >= SCENE_STRIDE) boxes.push(tintedOutline(box, alpha, this.palette.selection));
		}
		const out = new Float32Array(boxes.length * SCENE_STRIDE);
		boxes.forEach((b, i) => {
			out.set(b, i * SCENE_STRIDE);
		});
		return out;
	}

	/** The instance the pointer is over, outlined faintly; null for none. */
	private hover: number | null = null;
	private setHover(index: number | null): void {
		if (index === this.hover) return;
		this.hover = index;
		this.refreshSelection();
	}

	private options: ViewportOptions = {
		renderer: "auto",
		outlineWidth: 3.5,
		hideBehind: false,
		glassHides: true,
		postEffects: true,
		editable: false,
		frameRate: "vsync",
		altClickSteps: false,
	};

	/** Settings' say in how the view is drawn: a new renderer starts the view again. */
	renderSettings(): RenderSettings {
		return this.state.render;
	}

	setRender(render: RenderSettings): void {
		const was = this.state.render;
		this.set({ render });
		if (render.features !== was.features && this.place)
			this.view?.setLighting(this.lit(this.place.lighting, render.features));
		this.view?.setRender(this.withSavings(render));
		this.applyLampMode();
		if (render.lightRanges !== was.lightRanges) this.showOverlay();
		this.abNoteChanges();
		this.redraw();
	}

	/**
	 * The view shown, chosen from the stats overlay's switcher or Inspect's
	 * tiles: both set the one RenderSettings.mode, so each shows the other's.
	 */
	setView(mode: RenderMode): void {
		if (mode !== this.state.render.mode) this.setRender({ ...this.state.render, mode });
	}

	/** The view drawn: the chosen one, or Final output while a measurement runs (withSavings). */
	shownView(): RenderMode {
		return this.state.profiling !== null ? "lit" : this.state.render.mode;
	}

	/**
	 * The place's lighting as the view is given it (litFor), with Roswaal's
	 * own objects drawn where their preference is on: read as the lighting is
	 * given, so a change to it takes the place's next lighting or the view's
	 * next start.
	 */
	private lit(
		lighting: LightingParams,
		features: RenderFeatures = this.state.render.features,
	): LightingParams {
		const prefs = readPreferences();
		// Studio's default sun, not downloaded: the sun made here is drawn instead (sunStoodIn).
		const given =
			this.sunStoodIn !== null && lighting.sunImage?.asset === this.sunStoodIn
				? { ...lighting, sunImage: undefined }
				: lighting;
		return litFor(
			given,
			features,
			prefs.roswaalObjects,
			prefs.sketchbookEffect,
			prefs.previewGlobalWind,
		);
	}

	/**
	 * The place's lighting given again, and its notes said again, for the
	 * Roswaal objects setting, the Sketchbook effect's or Preview GlobalWind
	 * turned on or off: what `lit` and `lightingNotes`
	 * read from it changes, and nothing else would ask before the place's
	 * next lighting.
	 */
	relight(): void {
		const place = this.place;
		if (!place) return;
		this.view?.setLighting(this.lit(place.lighting));
		const summary = this.state.summary;
		if (summary) this.set({ summary: { ...summary, notes: this.lightingNotes(place.lighting) } });
	}

	/** Properties' notes on the place's lighting, Roswaal's own effects said by what this view's renderer does with them. */
	private lightingNotes(
		lighting: LightingParams,
		backend: "WebGPU" | "WebGL2" | null = this.state.backend,
	): [string, string][] {
		const prefs = readPreferences();
		const own = prefs.roswaalObjects;
		return painterlyNotes(
			sketchbookNotes(
				ssrNotes(lighting.notes, lighting.post, own, backend),
				lighting.post,
				own && prefs.sketchbookEffect,
				backend,
			),
			lighting.post,
			own,
			backend,
		);
	}

	/** What the Atmosphere haze view has to show here: the place's air as the switches leave it. */
	hazeShown(): HazeShown {
		if (!this.place) return "none";
		return hazeShown(litFor(this.place.lighting, this.state.render.features));
	}

	/** Which gizmos are drawn over the view: see `visualGizmos.ts`. */
	gizmoSettings(): GizmoSettings {
		return this.state.gizmos;
	}

	setGizmos(gizmos: GizmoSettings): void {
		this.set({ gizmos });
		this.showOverlay();
		this.redraw();
	}

	/**
	 * What the page itself holds for the view, for the memory bar, beside what
	 * is on the graphics card: the scene's rows, as they were sent and as they
	 * are drawn; Terrain; and the pictures and models of Roblox's and the
	 * materials', kept so that nothing is asked for twice. Every one a list of
	 * numbers or a picture, whose size is known; what is small is left out.
	 */
	heldMemory(): HeldMemory {
		const scenes = new Set<ArrayBufferLike>();
		for (const place of [this.place, this.host])
			if (place)
				for (const set of [place.kinds, place.translucent, place.ghosts])
					if (set) for (const k of SCENE_KINDS) scenes.add(set[k].data.buffer);
		// Each part's words again, by its row: 14 of them in a list of its own.
		let place = this.words.size * 200;
		for (const { byteLength } of scenes) place += byteLength;
		let pictures = this.looks.size * LOOK_BYTES;
		for (const bytes of this.imageBytes.values()) pictures += bytes;
		for (const { positions, normals, uvs, indices } of this.meshesRead.values())
			pictures += positions.byteLength + normals.byteLength + uvs.byteLength + indices.byteLength;
		return { place, pictures, terrain: this.terrain.held() };
	}
	/** The bytes of each picture held, by its asset, four a pixel. */
	private imageBytes = new Map<string, number>();
	private weighImage(asset: string, image: ImageBitmap | null): void {
		if (image) this.imageBytes.set(asset, image.width * image.height * 4);
	}

	/** What the last frame cost, for the Performance panel; null with no view. */
	renderStats(): RenderStats | null {
		return this.view?.stats() ?? null;
	}

	/** The stats overlay shown or hidden, and kept so for the next visit. */
	setStatsOverlay(on: boolean): void {
		keepOverlay(on);
		this.set({ statsOverlay: on });
	}

	/**
	 * The stats overlay's reading, four times a second: what the view and the
	 * controller already keep, read and never asked for. It sets no timer
	 * mode and draws nothing, so the frames it reads are as they would be
	 * without it. Null with no view.
	 */
	statsSnapshot(): StatsSnapshot | null {
		const view = this.view;
		if (!view) return null;
		const now = performance.now();
		// The frames drawn in the last second, and their times from the graph's ring.
		let fps = 0;
		for (let i = this.frames.length - 1; i >= 0 && now - this.frames[i] <= 1000; i--) fps++;
		const held = this.history.length;
		const recent = [];
		for (let i = Math.max(0, held - fps); i < held; i++) {
			const s = this.history.at(i);
			recent.push({ interval: s.interval, page: s.page, gpu: gpuTotal(s) });
		}
		const stats = view.stats();
		const facts = view.deviceFacts();
		const redrawn = view.redraws?.();
		const stages = view.stageTimes?.() ?? null;
		const rate = this.options.frameRate;
		const dynamic = this.dynamicState();
		// The tally itself: the card's copy of it is set a moment late, to batch its updates.
		const tallied = this.tally.progress;
		const progress = tallied.needed > 0 ? tallied : null;
		const pose = this.cameraPose();
		return {
			at: now,
			hidden: typeof document !== "undefined" && document.hidden,
			browserCap: this.pace.capped,
			renderer: view.backend,
			frame: { fps, ...frameFigures(recent) },
			timers: facts.timers ? this.timerModeNow() : "none",
			cap:
				typeof rate === "number"
					? String(rate)
					: rate === "vsync"
						? "VSync"
						: rate === "unlimited"
							? "Unlimited"
							: `Steady${this.steady.divisor > 1 ? ` ÷${this.steady.divisor}` : ""}`,
			dynamic: dynamic ? { share: dynamic.share, savings: dynamic.savings.length } : null,
			level: this.state.quality.level,
			auto: this.state.quality.auto,
			scale: this.drawRatio() / Math.min(2, devicePixelRatio || 1),
			moving: this.motion.low,
			resolution: [this.drawn.width, this.drawn.height],
			depth: view.leanDepth ? (view.leanDepth() ? "lean" : "full") : (view.depthKind?.() ?? ""),
			skyReach: skyLightReach(this.options.skyReach, this.state.quality.level),
			antialias: antialiasInfo(view.antialias).label,
			stages: stages?.stages ?? null,
			stagesAge: stages ? now - stages.at : Number.POSITIVE_INFINITY,
			work: {
				...NO_WORK,
				...(redrawn
					? {
							nearMaps: redrawn.nearMaps,
							farMaps: redrawn.farMaps ?? 0,
							sunMaps: redrawn.sunMaps,
							lightGrid: redrawn.lightGrid ?? 0,
							cells: (redrawn.skyCells ?? 0) + (redrawn.coarseCells ?? 0),
							probeFaces: redrawn.probeFaces,
						}
					: {}),
				nearBegun: view.nearRefillsBegun?.() ?? 0,
				behind: this.behindFrames,
			},
			building: view.pipelinesBuilding?.() ?? null,
			draws: stats.draws,
			triangles: stats.triangles,
			instances: stats.instances,
			glowArea: stats.glowArea ?? null,
			assets: progress
				? { queued: assetsPending(progress), live: progress.uploaded, failed: progress.failed }
				: null,
			memory: stats.memory?.total ?? null,
			camera: { position: pose.position, rotation: pose.rotation },
		};
	}

	/** Settings' Gizmo colours: every mark over the place is drawn in these. */
	private get palette(): GizmoPalette {
		return this.options.gizmoColours ?? STANDARD_GIZMOS;
	}

	/** The marks drawn again in the colours now set; the corner's axes and the readout follow by the page's style. */
	private recolour(): void {
		showGizmoColours(this.palette);
		// Boxes kept are in the colour they were made in.
		this.boxesKept.clear();
		this.view?.setOutline(this.options.outlineWidth, this.options.hideBehind, this.palette.edge);
		this.state.tiling?.recoloured();
		this.showOverlay();
		this.drawPivot();
		this.refreshSelection();
	}

	setOptions(options: ViewportOptions): void {
		const was = this.options;
		this.options = options;
		this.abNoteChanges();
		if (options.gizmoColours !== was.gizmoColours) this.recolour();
		// Gizmo size, live: the handles drawn again at it.
		if ((was.gizmoSize ?? 1) !== (options.gizmoSize ?? 1)) {
			this.drawHandles();
			this.redraw();
		}
		if (options.editable !== this.state.editable) {
			// Editing off takes the editing tools away: back to Select, the handles
			// off the pivot, as they would be in a place opened read-only. No tool
			// stays no tool.
			this.set(
				options.editable
					? { editable: true }
					: {
							editable: false,
							tool: this.state.tool === null ? null : "select",
							pivotEdit: false,
						},
			);
			this.drawHandles();
			this.redraw();
		}
		if ((options.quality ?? TOP_LEVEL) !== this.qualitySetting) {
			this.chooseQuality(options.quality ?? TOP_LEVEL);
			return;
		}
		if (!this.view) return;
		// Antialiasing switches in place where the samples a pixel stay; only
		// another renderer, or another sample count, builds the view again.
		const aa = this.antialiasMode();
		if (
			was.renderer !== options.renderer ||
			(was.skyMapPrecision ?? "auto") !== (options.skyMapPrecision ?? "auto") ||
			(was.textureCompression ?? "auto") !== (options.textureCompression ?? "auto") ||
			(this.view.antialias !== aa && !this.view.setAntialias(aa))
		) {
			void this.restartView();
			return;
		}
		this.view.setOutline(options.outlineWidth, options.hideBehind, this.palette.edge);
		if ((was.outlineMode ?? "axis") !== (options.outlineMode ?? "axis")) this.refreshSelection();
		this.view.setGlassHides(options.glassHides);
		this.view.setPostEffects(options.postEffects);
		if (was.renderScale !== options.renderScale) this.dynamic.reset();
		if (was.dynamicOptimization !== options.dynamicOptimization) {
			this.savings.reset();
			this.applySavings();
		}
		this.applyLampMode();
		// Bloom, the shadow maps and the textures, each changed in place.
		this.view.setQuality(this.viewQualityFor(this.level(), this.pixelRatio()));
		this.view.setShadowMap(this.shadowMapFor(this.level()));
		this.view.setTextureDetail(TEXTURE_STEPS[options.textureResolution ?? "full"]);
		const motionChanged = (was.motionResolution === true) !== (options.motionResolution === true);
		if (motionChanged) this.motion.reset();
		if (was.renderScale !== options.renderScale || was.upscale !== options.upscale || motionChanged)
			this.fit();
		// Off: the smaller size's targets, kept for the next fast move, given back.
		if (motionChanged && options.motionResolution !== true) this.view.dropKept?.();
		this.redraw();
	}

	/** The material textures, fetched once each and kept for the session, by layer. */
	private looks = new Map<number, Promise<HTMLCanvasElement[]>>();

	/**
	 * The textures the place's materials use, into the view as each arrives;
	 * until then a material is drawn in its own pattern.
	 */
	private loadLooks(view: ViewRenderer, place: PlaceScene): void {
		const used = layersUsed(place, this.state.terrain?.rows);
		// The view's array holds the place's materials alone; made again, it is empty.
		if (view.setLookLayers?.(used)) {
			const had = this.given.get(view);
			if (had) for (const key of [...had.keys()]) if (key.startsWith("look:")) had.delete(key);
		}
		for (const layer of used) {
			const key = `look:${layer}`;
			let levels = this.looks.get(layer);
			this.tally.want(key, !levels);
			if (!levels) {
				levels = this.looksOnly ? this.inTurn(() => loadLayer(layer)) : loadLayer(layer);
				this.looks.set(layer, levels);
				// A failed fetch is tried again by the next place or tab.
				levels.catch(() => this.looks.delete(layer));
			}
			levels.then(
				(ready) => {
					this.tally.arrive(key);
					this.upload(
						view,
						key,
						ready,
						async () => {
							// WebGL2 reads a canvas back from the GPU as it uploads it, waiting on
							// whatever the GPU is doing; a bitmap made first is only copied.
							if (view.backend !== "WebGL2") {
								if (this.view === view) view.setLook(layer, ready);
								return;
							}
							const bitmaps = await Promise.all(
								ready.map((level) => createImageBitmap(level, { premultiplyAlpha: "none" })),
							);
							if (this.view === view) view.setLook(layer, bitmaps);
							for (const bitmap of bitmaps) bitmap.close();
						},
						[key],
					);
				},
				() => this.tally.fail(key),
			);
		}
	}

	/**
	 * What a second view makes as it opens, one thing after another and with a
	 * rest between. All its materials' textures at once were 300 drawings for
	 * the browser's one GPU thread, which the editor's frames wait for too: it
	 * stood still for them, 0.08 s on a fast computer (27 Dec 2026).
	 */
	private inTurn<T>(make: () => Promise<T>): Promise<T> {
		const made = this.turns.then(make);
		this.turns = made.then(
			() => new Promise((rested) => setTimeout(rested, REST_MS)),
			() => undefined,
		);
		return made;
	}
	private turns: Promise<unknown> = Promise.resolve();

	/** Textures go to the GPU a few a frame: see `trickle`. */
	private uploads = trickle();
	/** What each view has been given, by what it is, so a place sent again is not uploaded again. */
	private given = new WeakMap<ViewRenderer, Map<string, unknown>>();

	/** Whether `view` has been given `value` as `what`, and nothing since. */
	private gave(view: ViewRenderer, what: string, value: unknown): boolean {
		const had = this.given.get(view);
		return had !== undefined && had.has(what) && had.get(what) === value;
	}

	/**
	 * Gives `view` `value` as `what` through `set`, in its turn among the
	 * uploads, unless the view is gone or already has that value. `keys` are
	 * the assets it carries, counted in once it is in.
	 */
	private upload(
		view: ViewRenderer,
		what: string,
		value: unknown,
		set: () => unknown,
		keys: readonly string[] = [],
	): void {
		const done = () => {
			for (const key of keys) this.tally.give(key);
		};
		if (this.gave(view, what, value)) return done();
		this.uploads.add(async () => {
			if (this.view !== view) return;
			if (this.gave(view, what, value)) return done();
			try {
				await set();
			} catch (err) {
				for (const key of keys) this.tally.fail(key);
				throw err;
			}
			if (this.view !== view) return;
			let had = this.given.get(view);
			if (!had) this.given.set(view, (had = new Map()));
			had.set(what, value);
			done();
			this.redraw();
		});
	}

	/** The place's assets, counted for the progress card: see `assetProgress.ts`. */
	private tally = new AssetTally(() => this.tallied());
	private tallying = false;

	/** The count into the state a tenth of a second after it changes, however often it did. */
	private tallied(): void {
		if (this.tallying) return;
		this.tallying = true;
		setTimeout(() => {
			this.tallying = false;
			const assets = this.tally.progress;
			this.set({ assets: assets.needed > 0 ? assets : null });
		}, 100);
	}

	private images = new Map<string, Promise<ImageBitmap | null>>();

	/**
	 * The images the place's Decals and Textures show, into the view as each
	 * arrives, where Sign in with Roblox has them. Kept for the session, so a
	 * tab or renderer change does not ask again.
	 */
	private loadImages(view: ViewRenderer, place: PlaceScene): void {
		const wanted = [
			...new Set([
				...(place.images ?? []).map((image) => image.asset),
				...effectTextures(place.effects),
			]),
		];
		const fresh = wanted.filter((asset) => !this.images.has(asset));
		const settled = new Map<string, (image: ImageBitmap | null) => void>();
		for (const asset of wanted) this.tally.want(`image:${asset}`, !this.images.has(asset));
		for (const asset of fresh) {
			this.images.set(asset, new Promise((resolve) => settled.set(asset, resolve)));
		}
		if (fresh.length > 0) {
			void loadImages(fresh, (asset, image) => {
				this.weighImage(asset, image);
				settled.get(asset)?.(image);
			})
				.then((why) => {
					if (why) for (const asset of fresh) this.tally.notAsked(`image:${asset}`, why);
				})
				.catch(() => {})
				.finally(() => {
					// What did not arrive is asked for again next time.
					for (const [asset, resolve] of settled) {
						resolve(null);
						void this.images.get(asset)?.then((image) => {
							if (!image) this.images.delete(asset);
						});
					}
				});
		}
		for (const asset of wanted) {
			const key = `image:${asset}`;
			void this.images.get(asset)?.then((image) => {
				if (image) this.tally.arrive(key);
				else this.tally.fail(key);
				if (!image || this.view !== view) return;
				this.upload(
					view,
					key,
					image,
					async () => {
						const ready = await forView(view, image);
						if (this.view === view) view.setImage(asset, ready);
						closeCopy(ready, image);
					},
					[key],
				);
			});
		}
	}

	/** A Sky's six images, kept for the session by the ids they were asked for under. */
	private sky: {
		key: string;
		faces: Promise<ImageBitmap[] | null>;
		/** The images' mean colour, once read: see meanOfSky. */
		mean?: number[] | null;
	} | null = null;

	/**
	 * The haze's colour under a Sky's images, into the lighting and the view
	 * once they are in: their mean, read once a Sky (see litFor).
	 */
	private skyHaze(view: ViewRenderer, asked: LightingParams, faces: ImageBitmap[]): void {
		// The place's lighting now, where an edit has given it since the images
		// were asked for under the same Sky: the older one given after it
		// would put the view back to the place before the edit.
		const now = this.host?.lighting;
		const lighting =
			now && JSON.stringify(now.skybox) === JSON.stringify(asked.skybox) ? now : asked;
		const held = this.sky;
		const mean = held && held.mean !== undefined ? held.mean : meanOfSky(faces);
		if (held) held.mean = mean;
		if (!mean || lighting.skyMean?.every((v, i) => v === mean[i])) return;
		lighting.skyMean = mean;
		if (this.view === view) view.setLighting(this.lit(lighting));
	}

	/**
	 * A Sky's six images into the view once Sign in with Roblox has them all,
	 * at one size; until then, and without a Sky, the sky made here.
	 */
	private loadSky(view: ViewRenderer, lighting: LightingParams): void {
		const box = lighting.skybox;
		if (!box) {
			// Isolated, the place's own is kept for the way out.
			if (!this.isolation) this.sky = null;
			this.upload(view, "sky", null, () => view.setSky(null));
			return;
		}
		const ids = SKY_FACES.map((face) => box[face]);
		const key = ids.join(",");
		const keys = [...new Set(ids)].map((id) => `sky:${id}`);
		// Studio's default Sky, signed out: the sky made here stands in, so it is not missing.
		const standIn = ids.every(isDefaultSkyImage);
		for (const k of keys) this.tally.want(k, this.sky?.key !== key);
		if (this.sky?.key !== key) {
			const got = new Map<string, ImageBitmap>();
			const faces = loadImages(ids, (asset, image) => {
				this.weighImage(asset, image);
				got.set(asset, image);
			})
				.then(async (why) => {
					if (why)
						for (const k of keys)
							if (standIn) this.tally.standIn(k);
							else this.tally.notAsked(k, why);
					const each = ids.map((id) => got.get(id));
					if (each.some((face) => !face)) return null;
					const first = each[0] as ImageBitmap;
					const size = Math.min(2048, Math.max(first.width, first.height));
					return Promise.all(
						(each as ImageBitmap[]).map((face) =>
							face.width === size && face.height === size
								? face
								: createImageBitmap(face, {
										resizeWidth: size,
										resizeHeight: size,
										premultiplyAlpha: "none",
									}),
						),
					);
				})
				.catch(() => null);
			this.sky = { key, faces };
			// What did not arrive is asked for again next time.
			void faces.then((held) => {
				if (!held && this.sky?.key === key) this.sky = null;
			});
		}
		void this.sky.faces.then((faces) => {
			// A Sky is drawn whole or not at all: one face missing, and none are in.
			for (const k of keys) {
				if (faces) this.tally.arrive(k);
				else this.tally.fail(k);
			}
			if (!faces || this.view !== view || this.alone) return;
			if (this.gave(view, "sky", faces)) {
				for (const k of keys) this.tally.give(k);
				this.skyHaze(view, lighting, faces);
				return;
			}
			// Each face readied in a turn of its own, then all six into the view at once.
			const ready: ImageBitmap[] = [];
			faces.forEach((face, i) => {
				this.uploads.add(async () => {
					if (this.view === view) ready[i] = await forView(view, face);
				});
			});
			this.upload(
				view,
				"sky",
				faces,
				() => {
					if (ready.filter(Boolean).length === faces.length && !this.alone) {
						view.setSky(ready);
						this.skyHaze(view, lighting, faces);
					}
					faces.forEach((face, i) => closeCopy(ready[i], face));
				},
				keys,
			);
		});
	}

	/** Done once a start has asked for the place's assets, after its shaders: see start. */
	private assetsAsked: Promise<void> = Promise.resolve();
	/** When the view last reported a pipeline or an asset ready: a start's build moving on. */
	private readyAt = 0;

	/** Each call of `loadMeshes`, counted: only the last one's meshes go into the view. */
	private meshLoads = 0;

	/** Meshes read, kept for the session by asset id; null for one that did not arrive or read. */
	private meshCache = new Map<string, Promise<FileMesh | null>>();

	/** The meshes read so far, by asset id, for handing the view what is here before the rest download. */
	private meshesRead = new Map<string, FileMesh>();

	/**
	 * The meshes a place's MeshParts and FileMeshes name, into the view once
	 * Sign in with Roblox has them, each made for the rows that draw it. The
	 * view is given them all at once: each time rebuilds its buffers.
	 */
	private loadMeshes(view: ViewRenderer, place: PlaceScene): void {
		const load = ++this.meshLoads;
		const uses = place.meshes ?? [];
		if (uses.length === 0) {
			view.setMeshes(new Map());
			this.rankMeshes(place, new Map());
			return;
		}
		const asked = [...new Set(uses.filter((use) => !use.made).map((use) => use.asset))];
		const fresh = asked.filter((a) => !this.meshCache.has(a));
		for (const asset of asked) this.tally.want(`mesh:${asset}`, !this.meshCache.has(asset));
		const settled = new Map<string, (mesh: FileMesh | null) => void>();
		for (const asset of fresh)
			this.meshCache.set(asset, new Promise((resolve) => settled.set(asset, resolve)));
		for (const asset of asked)
			void this.meshCache.get(asset)?.then((mesh) => {
				if (mesh) this.tally.arrive(`mesh:${asset}`);
				else this.tally.fail(`mesh:${asset}`);
			});
		if (fresh.length > 0) {
			void loadMeshes(
				fresh,
				(asset, mesh) => {
					this.meshesRead.set(asset, mesh);
					settled.get(asset)?.(mesh);
				},
				// The kept meshes into the view now, not once every download is done.
				() => give(uses.map((use) => (use.made ? null : (this.meshesRead.get(use.asset) ?? null)))),
			)
				.then((why) => {
					if (why) for (const asset of fresh) this.tally.notAsked(`mesh:${asset}`, why);
				})
				.catch(() => {})
				.finally(() => {
					// What did not arrive is asked for again next time.
					for (const [asset, resolve] of settled) {
						resolve(null);
						void this.meshCache.get(asset)?.then((mesh) => {
							if (!mesh) this.meshCache.delete(asset);
						});
					}
				});
		}
		// A mesh made here (a union's parts as one surface) is here already: into
		// the view now, so it is not drawn as its box while the rest download.
		const here = new Map<number, MeshGeometry>();
		uses.forEach((use, slot) => {
			if (use.made) here.set(slot, madeGeometry(use.made));
		});
		const give = (meshes: readonly (FileMesh | null | false | undefined)[]) =>
			this.giveMeshes(view, place, load, here, meshes);
		if (here.size > 0) view.setMeshes(here);
		this.rankMeshes(place, here);
		const reading = uses.map((use) => !use.made && this.meshCache.get(use.asset));
		void Promise.all(reading).then(give);
	}

	/** Hands the view every mesh in `meshes` (by slot) and the made ones: once kept ones are read, and when all have settled. */
	private giveMeshes(
		view: ViewRenderer,
		place: PlaceScene,
		load: number,
		here: Map<number, MeshGeometry>,
		meshes: readonly (FileMesh | null | false | undefined)[],
	): void {
		const uses = place.meshes ?? [];
		// A later load stands: a drag or an edit since leaves this one's meshes to draw.
		if (this.view !== view || this.meshLoads !== load) return;
		const made = new Map(here);
		meshes.forEach((mesh, slot) => {
			if (mesh) made.set(slot, meshGeometry(mesh, uses[slot]));
		});
		// Nothing downloaded: the view has all there is.
		if (made.size === here.size) return;
		view.setMeshes(made);
		for (const slot of made.keys())
			if (!uses[slot].made) this.tally.give(`mesh:${uses[slot].asset}`);
		this.rankMeshes(place, made);
		const read = (slot: number) => made.has(slot) && !uses[slot].made;
		const drawn = (rows: { data: Float32Array; count: number }) =>
			[...splitByMesh(rows, read).meshes.values()].reduce((n, r) => n + r.count, 0);
		const summary = this.state.summary;
		if (summary)
			this.set({
				summary: {
					...summary,
					meshesDrawn: drawn(place.kinds.mesh) + drawn(place.translucent.mesh),
				},
			});
		this.redraw();
	}

	/** The Mesh Debug panel's lists, from the meshes the view has been given: see `heaviest.ts`. */
	private rankMeshes(place: PlaceScene, meshes: ReadonlyMap<number, MeshGeometry>): void {
		const uses = place.meshes ?? [];
		const costs = meshCosts(
			[place.kinds.mesh, place.translucent.mesh],
			(slot) => {
				const mesh = meshes.get(slot);
				return mesh && mesh.indices.length / 3;
			},
			(slot) => (uses[slot]?.made ? `made:${slot}` : (uses[slot]?.asset ?? `slot:${slot}`)),
		);
		this.set({ heaviest: costs.length > 0 ? heaviest(costs) : null });
	}

	/** Rows from the Mesh Debug panel: picked, as a click in the view picks, and framed. */
	pickRows(rows: readonly number[]): void {
		this.pickHere(rows);
		this.frameSelection();
	}

	/** A DataModel row's name and class, as the tree shows them; empty for none. */
	rowName(row: number): { name: string; className: string } {
		const outline = this.place?.outline;
		const node = outline?.nodes[row];
		return node
			? { name: node[1], className: outline.classes[node[0]] ?? "" }
			: { name: "", className: "" };
	}

	/** Unions' ChildData, kept for the session by the SolidModel asset that held it. */
	private unionModels = new Map<string, readonly RbxInstance[]>();

	/** Unions built from them, kept for the session: an edit places them again rather than building them. */
	private unionCache = new UnionCache();

	/** How much unions may add to a scene: less on a tablet, a phone or a device short of memory. */
	private unionBudget = touchScreen() || lowMemory() ? TOUCH_UNION_BUDGET : UNION_BUDGET;

	/**
	 * The place's unions: each outlined by its own box, and drawn as the parts
	 * it was made from once Sign in with Roblox has its SolidModel asset. The
	 * scene with them added stands in for the host's, so picking and the
	 * meshes their parts draw follow it.
	 */
	/**
	 * The place with its unions drawn in, when every one it uses has been read
	 * already; else the place as it is, for `loadUnions` to finish.
	 */
	private unionsNow(place: ViewportPlace): ViewportPlace {
		if ((place.unions ?? []).length === 0) return place;
		const waiting = unionsWaiting(place);
		if (waiting.length === 0 || waiting.some((asset) => !this.unionModels.has(asset))) return place;
		// Only where each is built already: building thousands would hold the page.
		if (!unionsBuilt(place, this.unionModels, this.unionCache)) return place;
		return addUnions(place, this.unionModels, this.unionBudget, this.unionCache);
	}

	/** The Properties summary's count of unions drawn as their boxes, from the scene drawn. */
	private unionsBoxed(drawn: PlaceScene): void {
		const summary = this.state.summary;
		const boxes = drawn.unionBoxes?.length ?? 0;
		if (summary && summary.unionBoxes !== boxes)
			this.set({ summary: { ...summary, unionBoxes: boxes } });
	}

	/** `drawnAlready`: `unionsNow` put them in the scene given, so only the tally is left. */
	private loadUnions(view: ViewRenderer, place: ViewportPlace, drawnAlready = false): void {
		const uses = place.unions ?? [];
		if (uses.length === 0) return;
		for (const use of uses) this.words.set(use.id, unionOutline(use));
		this.boxesMoved();
		this.itemsKept = null;
		const waiting = unionsWaiting(place);
		const fresh = waiting.filter((asset) => !this.unionModels.has(asset));
		for (const asset of waiting) this.tally.want(`union:${asset}`, !this.unionModels.has(asset));
		const arrived =
			fresh.length > 0
				? loadUnionModels(fresh, (asset, roots) => this.unionModels.set(asset, roots))
						.then((why) => {
							if (why) for (const asset of fresh) this.tally.notAsked(`union:${asset}`, why);
						})
						.catch(() => {})
				: Promise.resolve();
		// A newer place, or a drag under way or a step shown ahead of the host's
		// place, which a union drawn now would undo: drawn with the next place.
		const stale = () =>
			this.view !== view || this.placeGiven !== place || !!this.drag || this.ahead;
		void arrived.then(async () => {
			for (const asset of waiting) {
				if (this.unionModels.has(asset)) this.tally.arrive(`union:${asset}`);
				else this.tally.fail(`union:${asset}`);
			}
			if (stale()) return;
			if (drawnAlready) {
				for (const asset of waiting) this.tally.give(`union:${asset}`);
				return;
			}
			// A slice at a time, so the page answers while thousands are built.
			const drawn = await addUnionsInSteps(place, this.unionModels, {
				budget: this.unionBudget,
				cache: this.unionCache,
				stale,
			});
			if (!drawn || stale()) return;
			for (const asset of waiting)
				if (this.unionModels.has(asset)) this.tally.give(`union:${asset}`);
			this.unionsBoxed(drawn);
			if (drawn === place) return;
			this.place = drawn;
			view.setScene(drawn);
			this.state.tiling?.placeDrawn();
			this.state.shaping?.placeDrawn();
			this.loadLooks(view, drawn);
			this.loadMeshes(view, drawn);
			this.isolatedDrawn(false);
			this.redraw();
		});
	}

	/** A Sky's own sun image, kept for the session by its asset id. */
	private sunImage: { asset: string; image: Promise<ImageBitmap | null> } | null = null;
	/**
	 * Studio's default sun image, where it could not be asked for (signed
	 * out): the lighting is given without it, so the sun made here is drawn.
	 * Given with it, the view hid the made sun and drew an empty image: no
	 * sun at all in Cliffside Haven signed out (22 Dec 2026).
	 */
	private sunStoodIn: string | null = null;

	/** A Sky's own sun image into the view once Sign in with Roblox has it; until then, none. */
	private loadSunImage(view: ViewRenderer, lighting: LightingParams): void {
		const asset = lighting.sunImage?.asset;
		if (!asset) {
			if (!this.isolation) this.sunImage = null;
			this.upload(view, "sun", null, () => view.setSunImage(null));
			return;
		}
		const key = `sun:${asset}`;
		this.tally.want(key, this.sunImage?.asset !== asset);
		if (this.sunImage?.asset !== asset) {
			let got: ImageBitmap | null = null;
			const image = loadImages([asset], (_, bitmap) => {
				got = bitmap;
			})
				.then((why) => {
					// Studio's default sun, signed out: the made sun drawn in its place, and not missed.
					if (why && isDefaultSkyImage(asset)) {
						this.tally.standIn(key);
						if (this.sunStoodIn !== asset) {
							this.sunStoodIn = asset;
							this.relight();
						}
					} else if (why) this.tally.notAsked(key, why);
					return got;
				})
				.catch(() => null);
			this.sunImage = { asset, image };
			// What did not arrive is asked for again next time.
			void image.then((held) => {
				if (!held && this.sunImage?.asset === asset) this.sunImage = null;
			});
		}
		void this.sunImage.image.then((image) => {
			if (image) this.tally.arrive(key);
			else this.tally.fail(key);
			// Arrived after a sign-in: its own image drawn, not the made sun.
			if (image && this.sunStoodIn === asset) {
				this.sunStoodIn = null;
				this.relight();
			}
			if (!image || this.view !== view || this.alone) return;
			this.upload(
				view,
				"sun",
				image,
				async () => {
					const ready = await forView(view, image);
					if (this.view === view) view.setSunImage(ready);
					closeCopy(ready, image);
				},
				[key],
			);
		});
	}

	/** One pick at a time: WebGPU reads a pick back through one buffer. */
	private picking: Promise<unknown> = Promise.resolve();
	private pickId(x: number, y: number): Promise<number> {
		const run = this.picking.then(() => (this.view ? this.view.pick(this.camera(), x, y) : -1));
		this.picking = run.catch(() => -1);
		return run;
	}

	/** A part's own box, or one round every part inside an instance, square to the world. */
	private boxFor(index: number): Float32Array {
		return this.boxRound([index]);
	}

	/**
	 * One part's own box, or one round every part in all of these: square to a
	 * single model's pivot, as Studio's selection box is, else to the world.
	 */
	private boxRound(indices: readonly number[]): Float32Array {
		const own = indices.length === 1 ? this.words.get(indices[0]) : undefined;
		if (own) return own;
		// The selection's, kept: worked out on every pointer move and frame,
		// it walked every part picked (1.5 ms for 5,000 on a computer).
		const kept = this.boxKept;
		if (kept && kept.of === indices) return kept.box;
		// And that of what the pointer goes over, a Model after another and back.
		const one = indices.length === 1 && indices !== this.selection ? indices[0] : null;
		const had = one === null ? undefined : this.boxOfOne.get(one);
		if (had) return had;
		const pivot = indices.length === 1 ? this.pivots[indices[0]] : undefined;
		const box = outlineBox("axis", this.rowsOf(indices), undefined, pivot);
		if (indices === this.selection) this.boxKept = { of: indices, box };
		if (one !== null) this.boxOfOne.set(one, box);
		return box;
	}
	/** One's box square to the world, for Outline Mode's World Aligned Bounds Box. */
	private worldBoxOf(index: number): Float32Array {
		let box = this.worldOfOne.get(index);
		if (!box) {
			box = outlineBox("world", this.rowsOf([index]));
			this.worldOfOne.set(index, box);
		}
		return box;
	}
	private readonly worldOfOne = new Map<number, Float32Array>();
	/** The boxes of single Models and Folders, until the parts change: see boxRound and boxesMoved. */
	private readonly boxOfOne = new Map<number, Float32Array>();

	/** The selection's box, until it or the parts change: see boxRound and boxesMoved. */
	private boxKept: { of: readonly number[]; box: Float32Array } | null = null;

	/** The same square to the world: see worldBox. */
	private worldKept: { of: readonly number[]; box: Float32Array } | null = null;

	/** The parts' boxes or pivots changed: the selection's is worked out again. */
	private boxesMoved(): void {
		this.boxKept = null;
		this.boxOfOne.clear();
		this.worldOfOne.clear();
		this.worldKept = null;
		this.boxesKept.clear();
		this.pieceKept = undefined;
		this.partsKept = null;
	}

	/** The box round these, square to the world: the handles' in global space. */
	private worldBox(indices: readonly number[]): Float32Array {
		if (this.worldKept?.of === indices) return this.worldKept.box;
		const box = boxAround(this.rowsOf(indices));
		if (indices === this.selection) this.worldKept = { of: indices, box };
		return box;
	}

	/** Every drawn part in these and in what they hold. */
	private rowsOf(indices: readonly number[]): ArrayLike<number>[] {
		const rows: ArrayLike<number>[] = [];
		const visit = (i: number) => {
			const w = this.words.get(i);
			if (w) rows.push(w);
			for (const k of this.kids[i] ?? []) visit(k);
		};
		for (const index of indices) visit(index);
		return rows;
	}

	/**
	 * Where one picked thing's pivot is, and its axes: the scene's, else a part's
	 * drawn box's centre and axes, else the middle of its box, square to the world.
	 */
	private pivotOf(index: number): { at: number[]; axes: number[][] } | null {
		const p = this.pivots[index];
		if (p)
			return { at: [p[9], p[10], p[11]], axes: [0, 1, 2].map((j) => [p[j], p[3 + j], p[6 + j]]) };
		const b = this.boxRound([index]);
		if (b.length < SCENE_STRIDE) return null;
		const own = this.words.has(index);
		return {
			at: [b[9], b[10], b[11]],
			axes: own ? [0, 1, 2].map((j) => unit([b[j * 3], b[j * 3 + 1], b[j * 3 + 2]], j)) : WORLD,
		};
	}

	/** What a click on a part picks, by how far it reaches: see Reach. */
	private clickTarget(part: number, reach: Reach): number {
		if (reach === "part" || !this.place) return part;
		const { outline } = this.place;
		const top = this.topOver(part);
		return reach === "down"
			? stepDown(outline, top, part, this.selection)
			: outermostModel(outline, top, part);
	}

	/** What a click on `part` picks a Model in: Workspace, or what holds the instance isolated that it is in. */
	private topOver(part: number): number {
		const nodes = this.place?.outline.nodes;
		if (!this.isolation || !nodes) return this.workspace;
		const roots = new Set(modelRoots(nodes, this.isolation.roots));
		for (let at = part; at >= 0; at = nodes[at]?.[2] ?? -1) if (roots.has(at)) return nodes[at][2];
		return this.workspace;
	}

	/**
	 * What a click on a part offers a reference being picked, best first: what
	 * the click would pick, the part itself, then each thing it is in.
	 */
	private refCandidates(part: number, reach: Reach): number[] {
		const out = [this.clickTarget(part, reach), part];
		const nodes = this.place?.outline.nodes;
		for (let at = nodes?.[part]?.[2] ?? -1; nodes && at >= 0; at = nodes[at][2]) out.push(at);
		return [...new Set(out)];
	}

	/**
	 * How far a click reaches: Alt the part, or one Model further in where
	 * Settings says so. Ctrl (Cmd on a Mac) with Alt always reaches the part,
	 * which the click adds or takes out as Ctrl's does: the part in one click
	 * with stepping on (the author, 23 Dec 2026). Shift no longer reaches the
	 * part: with Ctrl, it adds to what is picked, as in Studio.
	 */
	private reachFor(alt: boolean, ctrl = false): Reach {
		return clickReach(alt, ctrl, this.options.altClickSteps);
	}

	/** What Show Keys asks of the view, besides its state: see viewGestures.ts. */
	keysNow(): {
		dragging: "part" | "handle" | null;
		altSteps: boolean;
		scrolled: ScrollRead | null;
	} {
		const { drag, scrolled } = this;
		const dragging = drag ? (drag.handle ? "handle" : "part") : null;
		return { dragging, altSteps: this.options.altClickSteps, scrolled };
	}
	private scrolled: ScrollRead | null = null;

	// -- dragging parts --------------------------------------------------------------

	/**
	 * Makes a drag's move in the place, answering with the place's new stamp,
	 * or null when it did not: App's, which keeps its undo.
	 */
	private mover: ((move: PlaceMove) => Promise<string | null>) | null = null;
	private drag: Dragging | null = null;

	setMover(mover: ((move: PlaceMove) => Promise<string | null>) | null): void {
		this.mover = mover;
	}

	/** Whether a drag can move this row: a part, or a Model (not Workspace). */
	private movable(index: number, outline = this.place?.outline): boolean {
		if (this.words.has(index)) return true;
		const cls = outline?.classes[outline.nodes[index]?.[0] ?? -1];
		return isSubclassOf(cls, "Model") && !isSubclassOf(cls, "WorldRoot");
	}

	/**
	 * What a transform of `from` moves: each part or Model in it as itself,
	 * and for a Folder, or any other instance that is neither (a WorldModel,
	 * say), the parts and Models under it, outermost first, as Studio moves a
	 * picked Folder's contents. Each once, in the order met.
	 */
	private transformItems(from: readonly number[] = this.selection): number[] {
		// The selection's, kept: the handles ask on every frame, and thousands may be picked.
		if (this.itemsKept?.of === from) return this.itemsKept.items;
		const out: number[] = [];
		const seen = new Set<number>();
		const take = (i: number) => {
			if (seen.has(i)) return;
			seen.add(i);
			if (this.movable(i)) out.push(i);
			// Not Workspace or another service: picked, it is not moved whole, as in Studio.
			else if (!this.isService(i)) for (const k of this.kids[i] ?? []) take(k);
		};
		for (const i of from) take(i);
		if (from === this.selection) this.itemsKept = { of: from, items: out };
		return out;
	}
	private itemsKept: { of: readonly number[]; items: number[] } | null = null;

	/** Whether `index` is Workspace or another service: a root of the place's tree. */
	private isService(index: number): boolean {
		const node = this.place?.outline.nodes[index];
		return index === this.workspace || !node || node[2] < 0;
	}

	/** Why nothing picked moves, said over the view: a container holding no part or Model, or no such thing picked. */
	private stillNote(): string {
		const outline = this.place?.outline;
		const one = this.selection.length === 1 ? this.selection[0] : -1;
		const name = outline?.nodes[one]?.[1];
		if (one >= 0 && name !== undefined && !this.movable(one) && !this.isService(one))
			return `${name} holds no parts or models to move`;
		return "Only parts and models move: nothing picked is one or holds one";
	}

	/**
	 * Why Edit Pivot does not apply to what is picked: one thing that is not
	 * a part or a Model has no pivot. Null where it does, or where several
	 * or nothing is picked.
	 */
	private pivotNote(outline = this.place?.outline): string | null {
		if (this.selection.length !== 1 || this.movable(this.selection[0], outline)) return null;
		const index = this.selection[0];
		const cls = outline?.classes[outline.nodes[index]?.[0] ?? -1];
		if (!cls) return null;
		return `A ${cls} has no pivot of its own: Edit Pivot works on a part or a model`;
	}

	/**
	 * What a press at `x`, `y` (CSS pixels from the canvas's corner) would
	 * drag: the pivot of the one thing picked when the press is on its mark,
	 * else the part under it -- everything picked when that is picked, else
	 * what a click there picks. Null with editing off, or nothing to drag.
	 * `onlyPicked` leaves alone what is not picked: a finger orbits over it.
	 * `seen`: the part the view says is there, -1 for none, as a tap is told
	 * (`pickId`); left out, a ray says, which cannot tell two that meet there.
	 */
	private gripAt(
		x: number,
		y: number,
		box: DOMRect,
		reach: Reach,
		onlyPicked: boolean,
		seen?: number,
	): Grip | null {
		if (!this.state.editable || !this.mover || !this.place?.stamp || !picks(this.state.tool))
			return null;
		if (!this.onPicture(x, y, box)) return null;
		const eye = this.eye();
		const d = this.rayAt(x, y, box);
		const pivot = this.pivotGrip(x, y, box);
		if (pivot) return { items: [pivot.index], grab: pivot.at, byPivot: true };
		const hit = this.partAlong(eye, d, seen);
		// A Locked part stays put, as in Studio: the press draws a box over it instead.
		if (!hit || this.place.locked?.includes(hit.id)) return null;
		const target = this.clickTarget(hit.id, reach);
		// A part inside what is picked drags what is picked, as one picked itself does.
		const picked = this.selection.includes(target) || this.insidePicked(hit.id);
		if (onlyPicked && !picked) return null;
		// A picked Folder drags the parts and Models in it.
		const items = this.transformItems(picked ? this.selection : [target]);
		if (items.length === 0) return null;
		return { items, grab: eye.map((v, a) => v + d[a] * hit.t), byPivot: false };
	}

	private readonly rowTrees = new RowTrees();
	/** The place for a ray to be asked of. While a drag writes its rows where they are, they have no trees. */
	private rayed(): ViewportPlace | null {
		if (this.place && !this.drag) this.rowTrees.follow(this.place);
		return this.place;
	}

	/**
	 * The part a press along `d` is on, and where: what `partUnder` says, but
	 * for one that Terrain stands before. Water is seen through.
	 */
	private partAlong(eye: number[], d: number[], seen?: number): { id: number; t: number } | null {
		const place = this.rayed();
		const hit = place && partUnder(place, eye, d, seen);
		if (!hit || this.alone) return hit;
		const land = (most: number) => this.terrain.land.hit(eye, d, most, true) !== null;
		return isBehind(hit.t, d, land) ? null : hit;
	}

	/** Whether `part`, or anything holding it, is picked. */
	private insidePicked(
		part: number,
		picked: ReadonlySet<number> = new Set(this.selection),
	): boolean {
		const nodes = this.place?.outline.nodes;
		if (!nodes || picked.size === 0) return false;
		for (let p = part; p >= 0; p = nodes[p]?.[2] ?? -1) if (picked.has(p)) return true;
		return false;
	}

	/**
	 * The one thing picked, and where its pivot is, when a press at `x`, `y`
	 * (CSS pixels from the canvas's corner) would take hold of its pivot
	 * rather than of the part there; null otherwise, or with editing off.
	 */
	private pivotGrip(x: number, y: number, box: DOMRect): { index: number; at: number[] } | null {
		if (!this.state.editable || !this.mover || !this.place?.stamp || !picks(this.state.tool))
			return null;
		const one = this.selection.length === 1 ? this.selection[0] : null;
		const pivot = one !== null && this.movable(one) ? this.pivotOf(one) : null;
		if (one === null || !pivot || !this.onPicture(x, y, box)) return null;
		const mark = screenPoint(this.shot(box), pivot.at);
		return mark && Math.hypot(mark[0] - x, mark[1] - y) <= PIVOT_GRIP
			? { index: one, at: pivot.at }
			: null;
	}

	/** The pointer is over the pivot's mark, where a press drags by the pivot. */
	private pivotHover = false;

	/** The pivot's mark grown and ringed, and the move cursor, while a press there would take it. */
	private setPivotHover(on: boolean): void {
		if (on === this.pivotHover) return;
		this.pivotHover = on;
		this.dragLook();
		this.drawPivot();
	}

	/** The canvas's cursor for what a press or the drag under way holds: the pivot, or the part. */
	private dragLook(): void {
		const canvas = this.canvas;
		if (!canvas) return;
		const byPivot = this.drag ? this.drag.start.byPivot : this.pivotHover;
		canvas.classList.toggle("vp-canvas-pivot", byPivot);
		canvas.classList.toggle("vp-canvas-dragging", this.drag !== null && !this.drag.start.byPivot);
	}

	/** Every row in these, and in what they hold. */
	private rowsUnder(indices: readonly number[]): Set<number> {
		const out = new Set<number>();
		const take = (i: number) => {
			if (out.has(i)) return;
			out.add(i);
			for (const k of this.kids[i] ?? []) take(k);
		};
		for (const i of indices) take(i);
		return out;
	}

	// -- dragging the handles ----------------------------------------------------------

	/**
	 * Writes a resize or a pivot moved into the place, answering with the
	 * place's new stamp, or null when it did not: App's, which keeps its undo.
	 */
	private editor: ((edit: PlaceEdit) => Promise<string | null>) | null = null;

	setEditor(editor: ((edit: PlaceEdit) => Promise<string | null>) | null): void {
		this.editor = editor;
	}

	// -- the place worked on from a second window: see ../second/builtThere.ts ----------------------

	/** Why it cannot be, now: what is out here has the place, or is of it as it is. */
	buildOff(): string | null {
		const { editable, shaping, tiling, profiling } = this.state;
		if (!this.place?.stamp) return "No place is open in the editor's window.";
		if (!editable || !this.mover) return "Place editing is off in the editor's window.";
		if (shaping) return "Shape is out in the editor's window. Press Done there first.";
		if (tiling) return "Something is being tiled in the editor's window. Finish that first.";
		if (this.isolation)
			return "The editor's window shows one thing alone. Go back to the place there.";
		return profiling ? "The editor's window is measuring. Wait until it is done." : null;
	}
	stampNow(): string | null {
		return this.place?.stamp ?? null;
	}
	outlineNow(): PlaceOutline | null {
		return this.place?.outline ?? null;
	}
	rowsIn(items: readonly number[]): ReadonlySet<number> {
		return this.rowsUnder(items);
	}
	nameOf(index: number): string {
		return this.place?.outline.nodes[index]?.[1] ?? "";
	}
	/** Another window's hand, by the writers of the one here. */
	async carryOut(
		work:
			| { do: "move"; asked: PlaceMove }
			| { do: "scale"; asked: PlaceScale }
			| { do: "edit"; asked: PlaceEdit },
	): Promise<string | null> {
		if (work.do === "move") return (await this.mover?.(work.asked)) ?? null;
		if (work.do === "scale") return (await this.scaler?.(work.asked)) ?? null;
		return (await this.editor?.(work.asked)) ?? null;
	}

	/** This is a second window with Build out: tools, and picks of its own. */
	private buildsHere = false;
	buildHere(on: boolean): void {
		if (on === this.buildsHere) return;
		if (!on) this.cancelDrag();
		this.buildsHere = on;
		this.set({ tool: on ? "select" : null, boxSelect: false, pivotEdit: false });
		this.setHover(null);
		// Without it what is picked in the editor is outlined here, as what is picked.
		const { othersPicks } = this;
		this.pickLater = null;
		if (on) this.select([]);
		else if (othersPicks) this.pickAllAt(othersPicks.stamp, othersPicks.items);
		this.drawPivot();
		this.refreshSelection();
	}
	/** What is picked in the editor's window: outlined as if it were here, and faintly beside one's own. */
	private othersPicks: { stamp: string; items: readonly number[] } | null = null;
	seePicks(stamp: string, items: readonly number[]): void {
		this.othersPicks = { stamp, items };
		if (!this.buildsHere) return this.pickAllAt(stamp, items);
		this.refreshSelection();
	}
	/**
	 * The place about to be given numbers its instances anew, by another hand:
	 * a drag of the old ones is over, and what is picked is found by its path,
	 * or let go of where that is not one thing alone.
	 */
	renumbered(next: PlaceOutline): void {
		this.cancelDrag();
		const now = this.place?.outline.nodes;
		if (!now || this.selection.length === 0) return;
		this.select(samePaths(now, next.nodes, this.selection));
	}

	/** Sets a property of the last instance picked, from what it is now: one step to undo. */
	async setProperty(property: string, to: (was: unknown) => unknown): Promise<void> {
		const { stamp, index, path } = this.pickedLast() ?? {};
		if (!stamp || index === undefined || !path) return;
		const label = `Change ${path[path.length - 1]}'s ${property}`;
		const writes: PlaceEdit["writes"] = (now) => [{ property, value: to(now.get(property)) }];
		await this.editor?.({ stamp, index, label, writes });
	}

	/** Writes a model's scale into the place: App's, as `editor`. */
	private scaler: ((scale: PlaceScale) => Promise<string | null>) | null = null;

	/** Says a Model's Scale, for the readout alone: a drag does not wait for it. */
	private scaleOf: ((stamp: string, index: number) => Promise<number | null>) | null = null;
	setScaleOf(scaleOf: ((stamp: string, index: number) => Promise<number | null>) | null): void {
		this.scaleOf = scaleOf;
	}

	setScaler(scaler: ((scale: PlaceScale) => Promise<string | null>) | null): void {
		this.scaler = scaler;
	}

	/**
	 * The chosen tool's handles round what is picked, as `drawHandles` draws
	 * them and a press meets them; null for none. All of it in one box, square
	 * to that box (a part's own axes, a Model's pivot) or to the world.
	 *
	 * - Move: arrows, from the box's faces.
	 * - Rotate: rings, round the pivot of the one thing picked, else round the
	 *   middle of the box.
	 * - Scale: balls, on one part's own axes whatever the space; grey and
	 *   still for anything else, as only one part resizes.
	 * - Edit Pivot: Move's arrows or Rotate's rings, at the pivot of the one
	 *   thing picked. None with Select out, which moves nothing.
	 *   Select's handles there were Move's and Rotate's both, beside the pivot
	 *   mark's own axes: three gizmos at once (the author, 22 Dec 2026).
	 */
	private handleSet(eye?: number[]): HandleSet | null {
		const { tool, pivotEdit, space } = this.state;
		const picked = this.selection;
		if (picked.length === 0 || this.hidden("handles")) return null;
		const world = space === "world";
		const from = this.state.ortho ? this.eye() : (eye ?? this.camera().eye);
		// Settings' Gizmo size scales every handle, as it scales how far a press reaches them.
		const size = this.gizmoSize() * this.lens();
		const kAt = (c: number[]) =>
			Math.hypot(from[0] - c[0], from[1] - c[1], from[2] - c[2]) * 0.016 * size;
		// A Folder's parts and Models move with it, as several picked do.
		const live = this.transformItems().length > 0;
		const note = live ? undefined : this.stillNote();
		// The pivot of the one thing picked, where its handles stand, turned as it is.
		const one = picked.length === 1 ? this.pivotOf(picked[0]) : null;
		if (pivotEdit && showsHandles(tool) && picked.length === 1) {
			if (!one) return null;
			const none = this.pivotNote();
			const frame = {
				centre: one.at,
				axes: world ? WORLD : one.axes,
				half: [0, 0, 0],
				k: kAt(one.at),
			};
			// Rotate's rings turn the pivot; Move's arrows move it.
			const rings = tool === "rotate";
			return {
				use: "pivot",
				frame,
				shapes: handleShapes(frame, { arrows: rings ? null : "cone", rings }),
				live: live && none === null,
				note: none ?? note,
			};
		}
		if (!showsHandles(tool)) return null;
		const onePart = picked.length === 1 && this.words.has(picked[0]);
		const b =
			tool === "scale" && onePart
				? this.boxRound(picked)
				: world
					? this.worldBox(picked)
					: this.boxRound(picked);
		if (b.length < SCENE_STRIDE) return null;
		const cols = [0, 1, 2].map((j) => [b[j * 3], b[j * 3 + 1], b[j * 3 + 2]]);
		const frame: HandleFrame = {
			centre: [b[9], b[10], b[11]],
			axes: cols.map((c, j) => unit(c, j)),
			half: cols.map((c) => Math.hypot(c[0], c[1], c[2]) / 2),
			k: 0,
		};
		if (tool !== "scale" && one) {
			// Move's and Rotate's handles stand at the pivot of the one thing picked,
			// square to it in Object space, as Studio's do: a pivot turned turns them.
			frame.centre = one.at;
			if (!world) {
				frame.axes = one.axes;
				frame.half = one.axes.map((axis) => reach(cols, axis));
			}
		}
		frame.k = kAt(frame.centre);
		if (tool === "rotate")
			return {
				use: "rotate",
				frame,
				shapes: handleShapes(frame, { arrows: null, rings: true }),
				live,
				note,
			};
		if (tool === "scale") {
			// One part grows along its side; a model, or several, grows whole.
			const flat = frame.half.some((h) => !(h > 1e-6));
			return {
				use: "scale",
				frame,
				shapes: handleShapes(frame, { arrows: "ball", rings: false }),
				live: live && !flat,
				note: live && flat ? "What is picked is flat on one side, so it does not scale" : note,
				group: !onePart,
			};
		}
		return {
			use: "move",
			frame,
			shapes: handleShapes(frame, { arrows: "cone", rings: false }),
			live,
			note,
		};
	}

	/**
	 * The handle a press at `x`, `y` (CSS pixels from the canvas's corner)
	 * would drag, as a grip on everything picked; null with editing off, or
	 * none there. A finger's reach is 44 pixels across.
	 */
	private handleGrip(
		x: number,
		y: number,
		box: DOMRect,
		finger: boolean,
		press: { x: number; y: number; both: boolean },
	): Grip | null {
		if (this.state.tiling) {
			const id = this.onPicture(x, y, box)
				? this.state.tiling.at(x, y, handleReach(finger, this.gizmoSize()))
				: null;
			return id && { items: [], grab: [], byPivot: false, tile: { id, x: press.x, y: press.y } };
		}
		if (!this.state.editable || !this.place?.stamp || !picks(this.state.tool)) return null;
		if (!this.onPicture(x, y, box)) return null;
		const set = this.handleSet();
		if (!set?.live) return null;
		const writer =
			set.use === "scale"
				? set.group
					? this.scaler
					: this.editor
				: set.use === "pivot"
					? this.editor
					: this.mover;
		if (!writer) return null;
		const hit = handleAt(
			this.shot(box),
			set.frame,
			set.shapes,
			x,
			y,
			handleReach(finger, this.gizmoSize()),
		);
		if (!hit) return null;
		const items = this.transformItems();
		return {
			items,
			grab: set.frame.centre,
			byPivot: false,
			handle: {
				use: set.use,
				frame: set.frame,
				hit,
				at: { x: press.x, y: press.y },
				both: press.both || this.state.scaleBoth,
				group: set.group,
				radius:
					hit.kind === "ring"
						? set.shapes.rings.find((ring) => ring.axis === hit.axis)?.radius
						: undefined,
			},
		};
	}

	/** Settings' Gizmo size, 0.1 to 10. */
	private gizmoSize(): number {
		const size = this.options.gizmoSize;
		return typeof size === "number" && size > 0 ? size : 1;
	}

	/** The handle under the pointer or pressed, which a drag would take: drawn thicker. */
	private handleHover: { hit?: HandleHit; tile?: TileHandle } | null = null;

	private setHandleHover(grip: Grip | null): void {
		const hit = grip?.handle?.hit;
		const tile = grip?.tile?.id;
		const was = this.handleHover;
		if (tile === was?.tile && sameHandle(hit, was?.hit)) return;
		this.handleHover = hit || tile ? { hit, tile } : null;
		this.canvas?.classList.toggle("vp-canvas-handle", this.handleHover !== null);
		this.drawHandles();
		this.redraw();
	}

	/** A handle's drag begins: what is picked, as it was, and where the press met the handle. */
	private beginHandleDrag(grip: Grip, press: HandlePress): void {
		const place = this.place;
		const canvas = this.canvas;
		if (!place || !canvas) return;
		const { items } = grip;
		const { frame, hit, use } = press;
		const axis = frame.axes[hit.axis];
		const dir = hit.kind === "arrow" ? axis.map((v) => v * hit.sign) : axis;
		// Edit Pivot moves the pivot alone: nothing else is held.
		const ids = use === "pivot" ? new Set(items) : this.rowsUnder(items);
		const words = new Map<number, Float32Array>();
		const pivots = new Map<number, number[]>();
		for (const id of ids) {
			const w = this.words.get(id);
			if (w && use !== "pivot") words.set(id, w);
			const p = this.pivots[id];
			if (p) pivots.set(id, p);
		}
		if (use === "pivot" && items.length === 1 && !pivots.has(items[0])) {
			// A pivot that is its box's middle, held as one so the drag moves it.
			const pivot = this.pivotOf(items[0]);
			if (pivot)
				pivots.set(items[0], [
					...[0, 1, 2].flatMap((i) => [pivot.axes[0][i], pivot.axes[1][i], pivot.axes[2][i]]),
					...pivot.at,
				]);
		}
		let size = 0;
		let extent: HandleDragging["extent"];
		if (use === "scale" && press.group) {
			let smallest = Number.POSITIVE_INFINITY;
			let largest = 0;
			for (const w of words.values())
				for (let j = 0; j < 3; j++) {
					const side = Math.hypot(w[j * 3], w[j * 3 + 1], w[j * 3 + 2]);
					if (side > 0) smallest = Math.min(smallest, side);
					largest = Math.max(largest, side);
				}
			const along = 2 * frame.half[hit.axis];
			if (!(along > 0)) return;
			extent = { along, smallest: Number.isFinite(smallest) ? smallest : 0, largest };
			const one = this.selection.length === 1 && this.selection[0] === items[0];
			if (one && place.stamp)
				void this.scaleOf?.(place.stamp, items[0]).then(
					(was) => {
						const held = this.drag?.handle;
						if (was === null || !held?.extent || this.drag?.items !== items) return;
						held.scaleWas = was;
						this.drawReadout();
					},
					// The readout does without it.
					() => {},
				);
		} else if (use === "scale") {
			const w = this.words.get(items[0]);
			if (!w) return;
			size = Math.hypot(w[hit.axis * 3], w[hit.axis * 3 + 1], w[hit.axis * 3 + 2]);
			if (!(size > 0)) return;
		}
		const box = { cols: WORLD.map((c) => [...c]), centre: [...frame.centre] };
		const handle: HandleDragging = {
			...press,
			dir,
			from: null,
			last: 0,
			size,
			sized: size,
			...(extent ? { extent } : {}),
		};
		if (hit.kind === "ring") {
			const facing = ringFacing(this.eye(), frame.centre, dir);
			if (Math.abs(facing) < EDGE_ON) handle.onScreen = { facing };
		}
		this.drag = {
			items,
			ids,
			start: { box, pivot: frame.centre, grab: frame.centre, byPivot: false },
			turn: IDENTITY,
			move: STILL,
			at: press.at,
			base: { place, words, pivots },
			moving: null,
			handle,
			picked: [...this.selection],
		};
		this.setHover(null);
		this.dragLook();
		// The reading at the press, so the drag counts from where the finger came down.
		const r = canvas.getBoundingClientRect();
		handle.from = this.handleReading(handle, press.at.x - r.left, press.at.y - r.top, r);
		if (handle.from !== null) handle.last = handle.from;
		// A ring read on screen: its wedge from the point on the ring nearest the press.
		if (handle.onScreen && handle.radius) {
			const shot = this.shot(r);
			const from = ringAngleNear(
				(p) => screenPoint(shot, p),
				frame.centre,
				dir,
				handle.radius,
				press.at.x - r.left,
				press.at.y - r.top,
			);
			if (from !== null) handle.sweepFrom = from;
		}
	}

	/** Where the pointer's ray meets the handle dragged: along its arrow, or the angle round its ring. */
	private handleReading(
		h: HandleDragging,
		x: number,
		y: number,
		box: { width: number; height: number },
	): number | null {
		if (h.onScreen) {
			const mid = screenPoint(this.shot(box), h.frame.centre);
			return mid ? screenAngle(x, y, mid[0], mid[1], h.onScreen.facing) : null;
		}
		const eye = this.eye();
		const ray = this.rayAt(x, y, box);
		return h.hit.kind === "ring"
			? ringAngle(eye, ray, h.frame.centre, h.dir)
			: alongAxis(eye, ray, h.frame.centre, h.dir);
	}

	/** A handle's drag follows the pointer, at `x`, `y` in client pixels: the move it makes now, shown. */
	private handleDragTo(drag: Dragging, x: number, y: number): void {
		const h = drag.handle;
		const canvas = this.canvas;
		if (!h || !canvas) return;
		const box = canvas.getBoundingClientRect();
		const now = this.handleReading(h, x - box.left, y - box.top, box);
		if (now === null) return;
		if (h.from === null) {
			h.from = now;
			h.last = now;
			return;
		}
		const { move, moveOn, rotate, rotateOn } = this.state.snap;
		const step = moveOn ? move : 0;
		const { centre } = h.frame;
		if (h.hit.kind === "ring") {
			h.last = unwrapAngle(h.last, now);
			const angle = snapAngle(h.last - h.from, rotateOn ? rotate : 0);
			h.shown = angle;
			// Edit Pivot's rings turn the pivot alone.
			if (h.use === "pivot") {
				h.turned = angle;
				drag.pivotMove = turnAbout(centre, h.dir, angle);
			} else drag.move = turnAbout(centre, h.dir, angle);
		} else if (h.use === "move") {
			h.slid = snapStep(now - h.from, step);
			drag.move = slide(h.dir, h.slid);
		} else if (h.use === "pivot") {
			h.slid = snapStep(now - h.from, step);
			drag.pivotMove = slide(h.dir, h.slid);
		} else if (h.extent) {
			const factor = groupScale(
				h.extent.along,
				now - h.from,
				step,
				h.both,
				h.extent.smallest,
				h.extent.largest,
			);
			// About the far side, or the middle with both sides.
			const half = h.extent.along / 2;
			const about = h.both ? [...centre] : centre.map((v, i) => v - h.dir[i] * half);
			h.grown = { factor, about };
			drag.move = grownAbout(about, factor);
			drag.pivotScale = { about, factor };
		} else {
			const sized = resized(h.size, now - h.from, step, h.both);
			h.sized = sized.size;
			const w = drag.base.words.get(drag.items[0]);
			const middle = w ? [w[9], w[10], w[11]] : centre;
			const axis = h.frame.axes[h.hit.axis];
			const sign = h.hit.kind === "arrow" ? h.hit.sign : 1;
			drag.move = stretch(middle, axis, sized.size / h.size, sized.shift, sign);
			drag.pivotMove = slide(h.dir, sized.shift);
		}
		this.showDrag();
		this.drawSweep();
		this.drawReadout();
	}

	/**
	 * A handle's drag let go: a move or turn written as a drag's is, one step;
	 * a resize as the part's Size and CFrame together, one step; a pivot as
	 * its PivotOffset, or a Model's WorldPivot. Null for a move or a turn,
	 * which go as a drag's, and where nothing was changed.
	 */
	private handleEdit(drag: Dragging, stamp: string): PlaceEdit | null {
		const h = drag.handle;
		if (!h || (h.use !== "scale" && h.use !== "pivot")) return null;
		const index = drag.items[0];
		const name = drag.base.place.outline.nodes[index]?.[1] ?? "";
		const said = (label: string, how: HandleHow): PlaceEdit => ({
			...{ stamp, index, label, how },
			writes: writesOf(how, name),
		});
		if (h.use === "scale") {
			if (h.sized === h.size) return null;
			const axis = h.hit.axis;
			const grow = h.sized - h.size;
			const shift = (drag.pivotMove?.t ?? [0, 0, 0]).map(tidy);
			return said(`Resize ${name}`, { kind: "resize", axis, grow, shift });
		}
		// A part's offset is in its own axes; a Model's pivot is in the world's.
		const w = this.words.get(index);
		const property = w ? "PivotOffset" : "WorldPivotData";
		if (h.hit.kind === "ring") {
			const angle = h.turned ?? 0;
			if (Math.abs(angle) < 1e-9) return null;
			const frame = w
				? [0, 1, 2].map((j) => unit([w[j * 3], w[j * 3 + 1], w[j * 3 + 2]], j))
				: undefined;
			const axis = h.dir;
			return said(`Rotate ${name}'s pivot`, {
				...{ kind: "pivotTurn", property, axis, angle },
				...(frame ? { frame } : {}),
			});
		}
		const t = drag.pivotMove?.t;
		if (!t || t.every((v) => Math.abs(v) < 1e-9)) return null;
		const by = w
			? [0, 1, 2].map((j) => {
					const a = unit([w[j * 3], w[j * 3 + 1], w[j * 3 + 2]], j);
					return tidy(a[0] * t[0] + a[1] * t[1] + a[2] * t[2]);
				})
			: t.map(tidy);
		return said(`Move ${name}'s pivot`, { kind: "pivotMove", property, by });
	}

	/** A press moved far enough with a grip: the drag begins, what it holds picked. */
	private beginDrag(grip: Grip, at: { x: number; y: number }): void {
		const place = this.place;
		if (!place) return;
		if (grip.tile) {
			this.state.tiling?.begin(grip.tile.id, grip.tile.x, grip.tile.y);
			this.state.tiling?.dragTo(at.x, at.y);
			return;
		}
		if (grip.handle) {
			this.beginHandleDrag(grip, grip.handle);
			return;
		}
		// Picked already, or inside what is (a picked Folder's parts): picked as it is.
		const picked = new Set(this.selection);
		if (!grip.items.every((i) => this.insidePicked(i, picked))) this.pickHere(grip.items);
		const { items } = grip;
		const ids = this.rowsUnder(items);
		const one = items.length === 1;
		const b = one ? this.boxRound(items) : this.worldBox(items);
		if (b.length < SCENE_STRIDE) return;
		const box = {
			cols: [0, 1, 2].map((j) => [b[j * 3], b[j * 3 + 1], b[j * 3 + 2]]),
			centre: [b[9], b[10], b[11]],
		};
		const pivot = one ? (this.pivotOf(items[0])?.at ?? box.centre) : box.centre;
		const words = new Map<number, Float32Array>();
		const pivots = new Map<number, number[]>();
		for (const id of ids) {
			const w = this.words.get(id);
			if (w) words.set(id, w);
			const p = this.pivots[id];
			if (p) pivots.set(id, p);
		}
		this.drag = {
			items,
			picked: [...this.selection],
			ids,
			start: { box, pivot, grab: grip.grab, byPivot: grip.byPivot },
			turn: IDENTITY,
			move: STILL,
			at,
			base: { place, words, pivots },
			moving: null,
		};
		this.setHover(null);
		this.dragLook();
	}

	/** The drag follows the pointer, at `x`, `y` in client pixels. */
	private dragTo(x: number, y: number): void {
		const drag = this.drag;
		const canvas = this.canvas;
		if (!drag || !canvas) return;
		drag.at = { x, y };
		if (drag.handle) {
			this.handleDragTo(drag, x, y);
			return;
		}
		const box = canvas.getBoundingClientRect();
		const eye = this.eye();
		const d = this.rayAt(x - box.left, y - box.top, box);
		const { plane } = this.state.snap;
		// The bar's Plane: across the level it was taken hold of, whatever is under the pointer.
		const land = plane ? null : this.landUnder(eye, d);
		const face = plane ? null : this.faceUnder(drag, eye, d, land?.t ?? Number.POSITIVE_INFINITY);
		const ground = land ?? (plane || face ? null : this.groundUnder(drag, eye, d));
		let surface: Surface;
		if (face) {
			surface = { ...face, rest: true, align: true };
		} else if (ground) {
			// Terrain under the pointer: set down on it, square to the world's grid.
			surface = {
				point: ground.point,
				normal: ground.normal,
				axes: WORLD,
				origin: [0, 0, 0],
				rest: true,
			};
		} else {
			// Nothing under the pointer: across the level it was taken hold of.
			const level = drag.start.grab[1];
			const s = (level - eye[1]) / d[1];
			if (!(s > 0) || !Number.isFinite(s)) return;
			surface = {
				point: eye.map((v, a) => v + d[a] * s),
				normal: [0, 1, 0],
				axes: WORLD,
				origin: [0, 0, 0],
				rest: false,
			};
		}
		const { move, moveOn } = this.state.snap;
		drag.move = dragMove(drag.start, drag.turn, surface, moveOn ? move : 0);
		this.showDrag();
	}

	/**
	 * Terrain under the pointer as it is drawn, at once and in a second view
	 * too, which may not ask the host for it; null for none, or none drawn yet.
	 */
	private landUnder(
		eye: number[],
		d: number[],
	): { t: number; point: number[]; normal: number[] } | null {
		if (this.alone || !this.terrain.land.some) return null;
		const most = (GROUND_REACH + stoodBack()) / (Math.hypot(d[0], d[1], d[2]) || 1);
		const hit = this.terrain.land.hit(eye, d, most, true);
		return hit && { t: hit.t, point: eye.map((v, a) => v + d[a] * hit.t), normal: hit.normal };
	}

	/**
	 * The part's face under the pointer that what is dragged goes on, no
	 * further off than `most`, where Terrain hides what is behind it. For a
	 * Model not each it meets: see standing.ts. Behind where the Model stood as
	 * it was taken hold of nothing is seen, and so nothing is meant.
	 */
	private faceUnder(
		drag: Dragging,
		eye: number[],
		d: number[],
		most: number,
	): (Face & { origin: number[] }) | null {
		const { place } = drag.base;
		const own = drag.ids.size > 1 && !drag.start.byPivot;
		const { box } = drag.start;
		const now = {
			cols: box.cols.map((col) => apply(drag.move.r, col)),
			centre: moved(drag.move, box.centre),
		};
		const passed = new Set<number>();
		let on: number | null = null;
		let found: (Face & { origin: number[] }) | null = null;
		let hidden = Number.POSITIVE_INFINITY;
		while (passed.size < THROUGH) {
			const hit = rayHit(place, eye, d, (id) => drag.ids.has(id) || passed.has(id));
			if (!hit || hit.t > most) break;
			const row = this.words.get(hit.id);
			const cols = row ? [0, 1, 2].map((j) => [row[j * 3], row[j * 3 + 1], row[j * 3 + 2]]) : WORLD;
			const face = {
				point: eye.map((v, a) => v + d[a] * hit.t),
				normal: hit.normal,
				cols,
				axes: row ? cols.map((col, j) => unit(col, j)) : WORLD,
				origin: row ? [row[9], row[10], row[11]] : [0, 0, 0],
			};
			if (own && row && hasToBeMeant(now, face)) {
				if (passed.size === 0)
					hidden = rayHit(place, eye, d, (id) => !drag.ids.has(id))?.t ?? hidden;
				const whose = this.clickTarget(hit.id, "top");
				if (hit.t < hidden) on ??= whose;
				if (on === whose && hit.t < hidden && drag.meaning?.isMeant(whose)) {
					found = face;
					break;
				}
				passed.add(hit.id);
				continue;
			}
			found = face;
			break;
		}
		if (own) {
			drag.meaning ??= new Meaning();
			drag.meaning.at(on, drag.at.x, drag.at.y, () => {
				if (this.drag === drag) this.dragTo(drag.at.x, drag.at.y);
			});
		}
		return found;
	}

	/**
	 * Terrain under the pointer where it is not drawn yet, for a drag over no part: the host's answer
	 * (`GET /place/terrain/hit`) to the last ray asked, which a frame or so
	 * behind the pointer is. The next ray is asked as each answer comes, and
	 * the drag set down again on it. Null with no Terrain, or no answer yet.
	 */
	private groundUnder(
		drag: Dragging,
		eye: number[],
		d: number[],
	): { point: number[]; normal: number[] } | null {
		const place = drag.base.place;
		if (place.terrain?.kind !== "voxels" || !place.stamp) return null;
		const probe = (drag.ground ??= { asking: false, asked: "", last: null });
		const length = Math.hypot(d[0], d[1], d[2]) || 1;
		const dir = d.map((v) => v / length);
		// Asked again only for another ray: an answer sets the drag down, which asks again.
		const ray = [...eye, ...dir].map((v) => v.toFixed(4)).join(",");
		if (!probe.asking && ray !== probe.asked) {
			probe.asking = true;
			probe.asked = ray;
			this.hostLand(place.stamp, eye, dir, GROUND_REACH + stoodBack())
				.then((hit) => {
					probe.last = hit
						? { point: eye.map((v, a) => v + dir[a] * hit.t), normal: hit.normal }
						: null;
				})
				.catch(() => {
					probe.last = null;
				})
				.finally(() => {
					probe.asking = false;
					if (this.drag === drag) this.dragTo(drag.at.x, drag.at.y);
				});
		}
		return probe.last;
	}

	/** R or T while dragging: a quarter turn more, on the spot. */
	private turnDrag(key: "R" | "T"): void {
		const drag = this.drag;
		if (!drag || drag.handle) return;
		const right = [Math.cos(this.cam.yaw), 0, -Math.sin(this.cam.yaw)];
		drag.turn = turnedBy(drag.turn, key, right);
		this.dragTo(drag.at.x, drag.at.y);
	}

	/** The view's copy of the place with the drag's move: drawn, outlined and picked from until it is written. */
	private showDrag(): void {
		const drag = this.drag;
		if (!drag) return;
		const m = drag.move;
		// Another base (the place edited under the drag): its rows, found again.
		let moving = drag.moving;
		if (!moving || moving.scene.base !== drag.base.place) {
			const words = new Map<number, Float32Array>();
			for (const [id, w] of drag.base.words) words.set(id, w.slice());
			moving = { scene: movingScene(drag.base.place, drag.ids), words };
			drag.moving = moving;
		}
		this.place = { ...drag.base.place, ...movedScene(moving.scene, m) };
		for (const [id, w] of drag.base.words) {
			const copy = moving.words.get(id);
			if (!copy) continue;
			rowMoved(w, 0, copy, 0, m);
			this.words.set(id, copy);
		}
		this.ownPivots();
		for (const [id, p] of drag.base.pivots) {
			const copy = [...p];
			if (drag.pivotScale) {
				const at = awayFrom(drag.pivotScale.about, p.slice(9, 12), drag.pivotScale.factor);
				for (let a = 0; a < 3; a++) copy[9 + a] = at[a];
			} else moveRow(copy, drag.pivotMove ?? m, true);
			this.pivots[id] = copy;
		}
		this.boxesMoved();
		if (this.sceneQueued) return;
		this.sceneQueued = true;
		requestAnimationFrame(() => {
			this.sceneQueued = false;
			// Rows only: the sky's maps and the shadows wait for the drag to be let go.
			// Just the dragged rows written where the view can, the scene given whole where not.
			if (this.view && this.place && this.drag) {
				if (!this.view.moveRows?.(this.place, this.drag.ids)) this.view.setScene(this.place, true);
			}
			this.refreshSelection();
		});
	}

	/** A new scene for the view waits for the next frame: a drag moves faster than it draws. */
	private sceneQueued = false;

	/** The drag put back as it was, nothing written. */
	private undoDrag(drag: Dragging): void {
		this.place = drag.base.place;
		for (const [id, w] of drag.base.words) this.words.set(id, w);
		for (const [id, p] of drag.base.pivots) this.pivots[id] = p;
		this.boxesMoved();
		this.view?.setScene(drag.base.place);
		this.refreshSelection();
	}

	/** Esc while dragging: back where it was. */
	private cancelDrag(): boolean {
		if (this.state.tiling) return this.state.tiling.drop();
		const drag = this.drag;
		if (!drag) return false;
		drag.meaning?.stop();
		this.drag = null;
		this.drawSweep();
		this.drawReadout();
		this.pivotHover = false;
		this.dragLook();
		this.undoDrag(drag);
		return true;
	}

	/** The drag let go: its move made in the place, or everything back where it was. */
	private async endDrag(): Promise<void> {
		this.state.tiling?.release();
		const drag = this.drag;
		if (!drag) return;
		drag.meaning?.stop();
		this.drag = null;
		this.drawSweep();
		this.drawReadout();
		this.pivotHover = false;
		this.dragLook();
		const stamp = drag.base.place.stamp;
		if (drag.handle?.group) {
			const grown = drag.handle.grown;
			const nodes = drag.base.place.outline.nodes;
			const scaler = this.scaler;
			if (!grown || Math.abs(grown.factor - 1) < 1e-9 || !stamp || !scaler) {
				this.undoDrag(drag);
				return;
			}
			const named = drag.picked ?? drag.items;
			const scale: PlaceScale = {
				stamp,
				items: drag.items,
				picked: named,
				about: grown.about.map(tidy),
				factor: grown.factor,
				label:
					named.length === 1
						? `Scale ${nodes[named[0]]?.[1] ?? ""}`
						: `Scale ${named.length} items`,
			};
			await this.sendEdit(drag, stamp, () => scaler(scale));
			return;
		}
		const edit = stamp ? this.handleEdit(drag, stamp) : null;
		if (drag.handle && (drag.handle.use === "scale" || drag.handle.use === "pivot")) {
			const editor = this.editor;
			if (!edit || !editor || !stamp) this.undoDrag(drag);
			else await this.sendEdit(drag, stamp, () => editor(edit));
			return;
		}
		if (still(drag.move) || !stamp || !this.mover) {
			this.undoDrag(drag);
			return;
		}
		// Where it was let go, with the sky's maps and the shadows drawn again once.
		this.sceneQueued = false;
		if (this.view && this.place) this.view.setScene(this.place);
		const wasAhead = this.ahead;
		const shown = this.showAhead();
		this.refreshSelection();
		const { r, t } = drag.move;
		const nodes = drag.base.place.outline.nodes;
		const verb = drag.handle ? (drag.handle.use === "rotate" ? "Rotate" : "Move") : "Drag";
		const named = drag.picked ?? drag.items;
		const label =
			named.length === 1
				? `${verb} ${nodes[named[0]]?.[1] ?? ""}`
				: `${verb} ${named.length} items`;
		let made: string | null = null;
		try {
			made = await this.mover({
				stamp,
				items: drag.items,
				picked: named,
				by: { position: [...t], rotation: [...r] },
				label,
				before: {
					ids: drag.ids,
					by: undone(drag.move),
					held: {
						rows: keepRows(drag.base.place, drag.ids),
						words: drag.base.words,
						pivots: drag.base.pivots,
					},
				},
			});
		} catch {
			made = null;
		}
		const now = this.place;
		if (!now || now.stamp !== stamp) return;
		// Made: this copy is that version until the host's arrives, so a drag at
		// once names it. Refused: back where it was, unless a drag is under way.
		if (made) this.place = { ...now, stamp: made };
		else if (this.drag === null) {
			this.undoDrag(drag);
			// Back as it was before the drag, ahead of the host or not, unless
			// something was shown ahead since. A drag declined or not sent has no
			// answer to clear this by: left set, the view went on taking itself
			// for ahead of the place (the review of 18 Dec 2026).
			if (this.aheadShown === shown) this.ahead = wasAhead;
		}
	}

	/**
	 * A resize or a pivot let go: shown where it was let go until the place
	 * answers, as a drag is, and put back where the edit was not made.
	 */
	private async sendEdit(
		drag: Dragging,
		stamp: string,
		write: () => Promise<string | null>,
	): Promise<void> {
		this.sceneQueued = false;
		if (this.view && this.place) this.view.setScene(this.place);
		const wasAhead = this.ahead;
		const shown = this.showAhead();
		this.refreshSelection();
		let made: string | null = null;
		try {
			made = await write();
		} catch {
			made = null;
		}
		const now = this.place;
		if (!now || now.stamp !== stamp) return;
		if (made) this.place = { ...now, stamp: made };
		else if (this.drag === null) {
			this.undoDrag(drag);
			if (this.aheadShown === shown) this.ahead = wasAhead;
		}
	}

	// -- tiling what is picked: see tiling.ts --------------------------------------------

	/** Puts the tool back, and stops hearing the keys, once tiling is over. */
	private tileOver: (() => void) | null = null;

	/**
	 * Tiles `items`, or what is picked: their numbers over the view in the
	 * bar's place, and no tool out meanwhile, so a press off the handles only
	 * moves the camera. Says why where they cannot be.
	 */
	startTile(items: readonly number[] = this.selection): void {
		const place = this.place;
		if (!place?.stamp || !this.view || this.state.tiling) return;
		const found = tilePiece(place, items, (rows) => this.rowsUnder(rows));
		const problem =
			typeof found === "string"
				? found
				: this.boxRound(found.items).length < SCENE_STRIDE
					? "Nothing in it can be seen, so it has no size to tile by."
					: null;
		if (problem !== null || typeof found === "string") {
			showToast({ title: "That cannot be tiled", detail: problem ?? "", tone: "warn" });
			return;
		}
		if (!sameItems(items, this.selection)) this.pickHere(items);
		this.closeMenu();
		this.setHover(null);
		const { tool, boxSelect } = this.state;
		const host: TileHost = {
			view: () => this.view,
			scene: () => this.place,
			box: (rows, world) => (world ? this.worldBox(rows) : this.boxRound(rows)),
			world: () => this.state.space === "world",
			snap: () => {
				const { move, moveOn, rotate, rotateOn } = this.state.snap;
				return { move: moveOn ? move : 0, rotate: rotateOn ? rotate : 0 };
			},
			shot: () => (this.canvas ? this.shot(this.canvas.getBoundingClientRect()) : null),
			clear: (x, y) => {
				const box = this.canvas?.getBoundingClientRect();
				return !!box && document.elementFromPoint(box.left + x, box.top + y) === this.canvas;
			},
			eye: () => this.eye(),
			ray: (x, y) => {
				const box = this.canvas?.getBoundingClientRect();
				return box ? this.rayAt(x - box.left, y - box.top, box) : [0, 0, -1];
			},
			gizmoSize: () => this.gizmoSize() * this.lens(),
			meshTriangles: (slot) => {
				const use = this.place?.meshes?.[slot];
				const mesh = use && (use.made ?? this.meshesRead.get(use.asset));
				return mesh ? mesh.indices.length / 3 : 12;
			},
			colours: () => this.palette,
			redraw: () => {
				this.giveGrid();
				this.refreshSelection();
			},
			make: (moves) =>
				new Promise((done) => {
					const stamp = this.place?.stamp;
					const { items, name } = found;
					if (!stamp) return done(false);
					const request: TreeRequest = {
						action: "tile",
						stamp,
						indexes: items,
						tile: { items, name, moves },
						done,
					};
					if (requestTreeAction(request) === "done") return;
					this.treeWanted?.();
					// No tree came for it: the numbers are there to try again.
					setTimeout(() => dropTreeAction(request) && done(false), INSERT_WAIT);
				}),
			cancelled: () => this.cancelTile(),
		};
		const session = new TileSession(found, host);
		const deaf = listenTile(session);
		this.tileOver = () => {
			deaf();
			this.set({ tool, boxSelect });
		};
		this.set({ tiling: session, tool: null, boxSelect: false });
		this.drawPivot();
		this.drawHandles();
		this.redraw();
	}

	// -- shapes drawn before they are made: see shapes/session.ts --------------------------------

	/** Puts the tool back, and stops hearing the hands and the keys, once the shapes are put away. */
	private shapesOver: (() => void) | null = null;
	/** They were out as the view went, and are again when there is one. */
	private shapesOut = false;
	/** The place those that are out are of. */
	private shapesIn = { file: "", key: "" };
	/** The project the place's file is in: with `placeFile`, whose shapes they are. */
	placeProject = "";

	/** Whether this place has shapes not made yet. */
	hasShapes(): boolean {
		return hasSculpture(this.shapesOf());
	}
	/** Those are said to be there: as they are left, and once as the place is opened with some from before. */
	private sayKept(title: string): void {
		if (!this.hasShapes()) return;
		showToast({
			title,
			detail: "They are not in the place yet. Press to go on with them.",
			icon: "shapes",
			onClick: () => !this.away && !this.state.shaping && this.act("shapes"),
		});
	}
	/** Shapes that a window closed or lost had for this place, or had put in it and not saved: here again, once. */
	private async recoverShapes(): Promise<void> {
		if (this.looksOnly) return;
		const key = this.shapesOf();
		const { stamp } = this.place ?? {};
		if (recovered.has(key) || !stamp) return;
		recovered.add(key);
		onKeepRefused(() =>
			sayAtHand({
				words: "This browser has no room to keep your shapes. Press Done, and save the place.",
				warns: true,
				stays: true,
			}),
		);
		const model = this.modelFile ? this.placeFile : null;
		const came = await recover(
			key,
			async () => {
				const rows = this.shapeRows();
				return rows.length > 0 ? readShapes(stamp, rows) : [];
			},
			() => placeSaveState(model).unsaved,
		);
		if (came === 0 || this.shapesOf() !== key) return;
		if (this.state.shaping) this.state.shaping.joined();
		else
			this.sayKept(
				came === 1 ? "A shape from last time is here" : `${came} shapes from last time are here`,
			);
		for (const heard of this.listeners) heard();
	}
	private shapeRows(): number[] {
		const { outline } = this.place ?? {};
		return outline ? outline.nodes.flatMap((_, i) => (isShape(outline, i) ? i : [])) : [];
	}
	private shapesOf(): string {
		return `${this.placeProject}|${this.placeFile}`;
	}

	/** What the hands over `canvas` ask of the view, whatever they draw: Shapes' and Sketches'. */
	private handsOf(canvas: HTMLCanvasElement) {
		const at = () => canvas.getBoundingClientRect();
		return {
			canvas: () => this.canvas,
			ray: (x: number, y: number) => {
				const box = at();
				return this.rayAt(x - box.left, y - box.top, box);
			},
			shot: () => this.shot(at()),
			marked: () => !this.hidden("handles"),
			redraw: () => this.redraw(),
			capture: (id: number) => canvas.setPointerCapture(id),
			turn: (dx: number, dy: number) => {
				this.orbit(dx, dy);
				this.redraw();
			},
			pan: (dx: number, dy: number) => {
				this.drawAlong(dx, dy);
				this.redraw();
			},
			zoom: (factor: number, x: number, y: number, begins: boolean) => {
				const box = at();
				this.zoomTo(factor, x - box.left, y - box.top, begins);
				this.redraw();
			},
			pose: () => {
				const was = { ...this.cam, target: [...this.cam.target] };
				return () => {
					this.cam = was;
					this.redraw();
				};
			},
			letGo: () => this.viewHands?.letGo(),
			give: (id: number, type: string, { t, x, y }: { t: number; x: number; y: number }) =>
				this.viewHands?.take(id, type, t, x, y),
			onStick: (id: number) => this.thumbs.has(id),
		};
	}

	/**
	 * Another mode. What is sculpted goes into the place on the way out of
	 * Sculpt; where it cannot, Sculpt stays and says why. What is sketched is
	 * kept as it is drawn.
	 */
	async goTo(mode: ViewMode): Promise<void> {
		// One waited for is no more what is asked.
		if (!this.away) this.shapesOut = this.sketchStays = false;
		if (mode === modeOf(this.state) || this.state.tiling || this.state.profiling) return;
		if (this.state.shaping && !(await this.state.shaping.leave())) return;
		this.state.sketching?.close();
		if (mode === "sculpt")
			this.agreed(() => {
				this.startShapes();
				this.shapesOut = this.waitsFor(mode);
			});
		if (mode === "sketch") {
			this.startSketch();
			this.sketchStays = this.waitsFor(mode);
		}
	}
	/** The place is still being got ready to be drawn: `mode` is gone to once it is. */
	private waitsFor(mode: ViewMode): boolean {
		const { view, place, book, state } = this;
		if (this.away || state.error) return false;
		if (mode === "sketch" ? view && !view.setPencil : view && place) return false;
		if (view && place && book) return false;
		const label = VIEW_MODES.find(({ id }) => id === mode)?.label;
		sayAtHand({ words: `${label} opens once the place is here` });
		return true;
	}

	/** The keys of the mode it is in, Build as well, are said while a hand rests, and not only as one is held: see ShowKeys.tsx. */
	saysKeys(on: boolean): void {
		if (on === this.keysSaid) return;
		this.keysSaid = on;
		// Those who say them hear of it as of any change here.
		for (const heard of this.listeners) heard();
	}
	keysSaid = false;

	/** What is sculpted put in the place, and Sculpt still out, for a Save: false where it could not be. */
	async putShapes(): Promise<boolean> {
		const { shaping } = this.state;
		if (!shaping || !hasSculpture(this.shapesIn.key)) return true;
		if (!(await shaping.leave())) return false;
		this.startShapes();
		return true;
	}
	/** How many shapes the session under way has put in the place, as it ends; and the step that undoes it. */
	private shapesMade = 0;
	private shapesStep: PlaceStep | null = null;
	private sayMade(): void {
		const { shapesMade: count, shapesStep: step } = this;
		this.shapesMade = 0;
		if (count === 0) return;
		const words = count === 1 ? "It is in the place" : `${count} shapes are in the place`;
		sayAtHand({ words });
		showToast({
			title: count === 1 ? "The shape is in the place" : `${count} shapes are in the place`,
			detail: count === 1 ? "Undo takes it back." : "Undo takes back the last one.",
			icon: "shapes",
			tone: "ok",
			// That one, and not a change made since.
			onClick: () => step && placeStepStands(step) === "last" && stepPlace("undo"),
		});
	}

	/** `begin` at once where the place may be changed; else once that is agreed to: before hours are drawn, and not after them. */
	private agreed(begin: () => void): void {
		const asks = this.state.editable ? null : placeRenamer();
		if (!asks) return begin();
		void asks.begin().then((yes) => yes && begin());
	}

	/** Shapes to draw, and those of this place not made yet, over the view: their dock has the bar's place. */
	startShapes(): void {
		const { canvas } = this;
		if (!this.view || !canvas || !this.place || this.state.tiling || this.away) return;
		if (this.state.profiling) return;
		this.shapesOut = false;
		this.closeMenu();
		this.setHover(null);
		const { tool, boxSelect } = this.state;
		const host: ShapesHost = {
			...this.handsOf(canvas),
			view: () => this.view,
			scene: () => {
				const scene = this.shapesScene();
				if (scene && !this.drag) this.rowTrees.follow(scene);
				return scene;
			},
			without: (rows) => {
				this.shapesTaken = rows;
				this.shapesBase = null;
			},
			stamp: () => this.place?.stamp ?? "",
			shapeRows: () => this.shapeRows(),
			madeAt: (id) => this.shapeOver(id),
			nameOf: (row) => this.place?.outline.nodes[row]?.[1] ?? "Shape",
			read: async (rows) => {
				const { stamp } = this.place ?? {};
				if (!stamp) return [];
				return (await readShapes(stamp, rows)).map((one) =>
					one?.problem === undefined ? (one as ShapeBack) : { problem: one.problem },
				);
			},
			outline: (row) => this.setHover(row),
			look: () => ({
				eye: this.eye(),
				back: this.back(),
				target: this.cam.target,
				dist: this.cam.dist,
				pitch: this.cam.pitch,
			}),
			from: () => this.drawnFrom(),
			snap: () => {
				const { move, moveOn, rotate, rotateOn } = this.state.snap;
				return { move: moveOn ? move : 0, rotate: rotateOn ? rotate : 0 };
			},
			steps: () => this.state.snap,
			world: () => this.state.space === "world",
			pointing: (on) => {
				canvas.classList.toggle("vp-canvas-handle", on === "handle");
				canvas.classList.toggle("vp-canvas-pick", on === "pick");
			},
			gizmoSize: () => this.gizmoSize() * this.lens(),
			grid: () => (this.alone && this.gridChoice.on ? (this.gridAt?.[1] ?? null) : null),
			land: (eye, dir, most) => this.landHit(eye, dir, most),
			waterColour: () => this.terrain.waterColour,
			sketch: () => this.book,
			water: () => !this.alone && this.terrain.land.hasWater,
			ground: (eye, dir, most) => {
				const { terrain, stamp } = this.place ?? {};
				if (terrain?.kind !== "voxels" || !stamp || this.alone) return null;
				// As it is drawn, once it is: `land` has it.
				if (this.terrain.land.some) return null;
				return this.hostLand(stamp, eye, dir, most);
			},
			around: (id) => this.rowsUnder([this.clickTarget(id, "top")]),
			fly: (to) => this.flyTo(to),
			make: async (made) => {
				const { stamp, outline } = this.place ?? {};
				if (!stamp || !outline) return false;
				if (made.shapes.length > 0) {
					const parent = shapesParent(outline, this.selection);
					const all = { ...made, ...(parent === undefined ? {} : { parent }) };
					const done = await makeShapes(stamp, all, () => this.treeWanted?.());
					if (done) {
						this.shapesMade = made.shapes.length;
						this.shapesStep = lastPlaceStep();
					}
					return done;
				}
				// All of what was taken up was deleted: so are its Models.
				const indexes = [...(made.replaces ?? [])];
				if (requestTreeAction({ action: "delete", stamp, indexes }) === "waiting")
					this.treeWanted?.();
				return true;
			},
			unmake: undoMadeBy,
			remake: redoMadeBy,
			place: { next: placeNext, step: stepPlace },
			built: () => this.overHeard.forEach((heard) => heard()),
			settled: () => this.alone && this.giveGrid(),
			over: (drawn) => {
				this.endShapes();
				this.sayMade();
				this.sayKept("Your shapes are kept");
				// Nothing of the place was shown, and what was is put away.
				if (this.isolation?.bare && this.isolation.roots.length === 0) this.showWhole();
				else if (!drawn && this.view && this.place) this.view.setScene(this.place);
				this.refreshSelection();
			},
		};
		const session = new ShapesSession(sculptureOf(this.shapesOf()), host);
		const deaf = [
			listenHands(session.hands, canvas, () => {
				session.keepNow();
				void writeKept();
			}),
			listenShapeKeys(session),
			onPlaceSteps(() => session.placeStepped()),
		];
		this.shapesOver = () => {
			for (const stop of deaf) stop();
			host.pointing(null);
			this.setHover(null);
			this.shapesTaken = [];
			this.shapesBase = null;
			// Select, where no tool was out: what is made is picked, and to be worked on.
			this.set({ tool: tool ?? "select", boxSelect });
		};
		this.shapesIn = { file: this.placeFile, key: this.shapesOf() };
		const waits = () => session.getState().waits;
		session.subscribe(() => {
			if (waits() !== this.state.shapesWait) this.set({ shapesWait: waits() });
		});
		this.set({ shaping: session, shapesWait: waits(), tool: null, boxSelect: false });
		this.drawPivot();
		this.refreshSelection();
		this.redraw();
	}

	/** The Models whose shapes are taken up, by row: the view has the place without them meanwhile. */
	private shapesTaken: readonly number[] = [];
	private shapesBase: { of: ViewportPlace; scene: ViewportPlace } | null = null;
	private shapesScene(): ViewportPlace | null {
		const { place, shapesTaken } = this;
		if (!place || shapesTaken.length === 0) return place;
		if (this.shapesBase?.of !== place)
			this.shapesBase = {
				of: place,
				scene: rowsWithout(place, rowsWithin(place.outline.nodes, shapesTaken)),
			};
		return this.shapesBase.scene;
	}

	/** The Model made in Shapes that `index` is, or is in; -1 for none. */
	private shapeOver(index: number): number {
		const { outline } = this.place ?? {};
		for (let at = index; outline?.nodes[at]; at = outline.nodes[at][2])
			if (isShape(outline, at)) return at;
		return -1;
	}

	/** Whether all of `items` were made in Shapes. */
	areShapes(items: readonly number[]): boolean {
		const { outline } = this.place ?? {};
		return !!outline && items.length > 0 && items.every((i) => isShape(outline, i));
	}

	/** Whether all of `items` are parts and Models. */
	areTips(items: readonly number[]): boolean {
		const { outline } = this.place ?? {};
		return !!outline && items.every((i) => isTip(outline.classes[outline.nodes[i]?.[0]] ?? ""));
	}

	/** Each of `items` as the parts it is drawn as, for a brush to lay. */
	private tipsOf(items: readonly number[]): TipThing[] {
		const { place } = this;
		return items.map((i) => ({
			name: place?.outline.nodes[i]?.[1] ?? "",
			pieces: tipPieces(place, this.rowsUnder([i])),
			axes: this.pivotOf(i)?.axes ?? WORLD,
		}));
	}

	/** Shapes brought out with those `asked` for taken up, where they are numbered as the place drawn. */
	editShapes = (asked: ShapesAsked): boolean => {
		if (!this.view || this.place?.stamp !== asked.stamp) return false;
		this.agreed(() => this.takeUp(asked));
		return true;
	};
	private takeUp(asked: ShapesAsked): void {
		if (!this.view || this.place?.stamp !== asked.stamp) return;
		const things = asked.as === "tip" ? this.tipsOf(asked.items) : null;
		const { stamp } = asked;
		this.startShapes();
		const { shaping } = this.state;
		if (things) {
			// Without the parts themselves, where the host cannot give them, it is of plain ones.
			void readTips(
				stamp,
				things.map(({ pieces }) => pieces.map(({ row }) => row)),
			).then(
				({ real, frames }) =>
					shaping?.useAsTip(
						things.map((one, i) => asPlaced(one, frames[i])),
						real,
					),
				() => shaping?.useAsTip(things),
			);
			return;
		}
		shaping?.mode("move");
		void shaping?.takeUp(asked.items);
	}

	/** Their session is over, the view about to be given the place again. `stays`: out again with the next view. */
	private endShapes(stays = false): void {
		const session = this.state.shaping;
		if (!session) return;
		session.end();
		this.shapesOut = stays;
		this.set({ shaping: null, shapesWait: false });
		this.shapesOver?.();
		this.shapesOver = null;
		for (const heard of this.overHeard) heard();
		if (!stays) this.drawHandles();
	}

	/** DataModel's tree, which makes the change, is mounted where it is not: the Viewport's. */
	treeWanted: (() => void) | null = null;

	// -- drawing over the place, which stays as it is: see sketches/session.ts -------------------------

	/** Shapes or Sketches have the screen, and the place's own tools are put away. */
	private get away(): boolean {
		return this.state.shaping !== null || this.state.sketching !== null;
	}

	/** What is sketched in the place that is out, and how it is heard of; null for a place with no file. */
	private book: SketchBook | null = null;
	private bookHeard: (() => void) | null = null;
	private stepsBeside: (() => void) | null = null;
	/** What a session under way shows of it; null, the view shows it as it is kept. */
	private sketchLook: PencilLook | null = null;
	private sketchOver: (() => void) | null = null;
	private sketchStays = false;

	private bookHere(): SketchBook | null {
		if (this.looksOnly) return this.bookSeen;
		const { placeProject, placeFile } = this;
		return placeFile ? bookOf(placeProject, placeFile, keptByHost, sketchTold) : null;
	}

	/** The place that is out is another, or is out again: what is sketched in it is read. */
	private bookIn = "";
	private openBook(): void {
		this.bookIn = this.shapesOf();
		const book = this.bookHere();
		if (book === this.book) {
			book?.resume();
			// A view made since has not been given it.
			return this.showSketch();
		}
		// What is drawn from now on is not the last one's.
		this.endSketch();
		this.bookHeard?.();
		this.book = book;
		this.stepsBeside?.();
		this.stepsBeside =
			book && !this.looksOnly
				? setStepsBeside({
						next: (which) => book.nextThere(which),
						step: (which) => {
							const detail = book.nextThere(which)?.label;
							book.stepThere(which);
							showToast({ title: which === "undo" ? "Undo" : "Redo", detail, icon: which });
						},
					})
				: null;
		this.bookHeard =
			book?.subscribe(() => {
				// Undo and Redo in Build may have something to do, or nothing.
				if (!this.looksOnly) stepsChanged();
				this.showSketch();
				this.sketchTwice();
				this.offerSketch();
				this.offerWithin();
			}) ?? null;
		book?.resume();
		this.showSketch();
		// Another place's: what was picked and left out there is none of it.
		this.pickBeside(null);
		this.unseen = null;
		this.tellUnseen();
		// Asked for before it was here.
		if (this.sketchStays) this.startSketch();
		this.within = null;
		this.sketchTwice();
		this.offerSketch();
		this.offerWithin();
	}

	/**
	 * The place has a sketch in it, from an export to see it in Studio, and
	 * the project has one: that is the one drawn, and the place's own is not.
	 */
	private sketchHidden = false;
	private sketchTwice(): void {
		const hides = hasLines(this.book);
		const within = this.withinTaken();
		if (hides === this.sketchHidden && within === this.withinHidden) return;
		const [own, inside] = [hides !== this.sketchHidden, within !== this.withinHidden];
		this.sketchHidden = hides;
		this.withinHidden = within;
		const outline = this.wholePlace()?.outline;
		if (!outline) return;
		const some = (which: "own" | "within") => sketchRows(outline, which).size > 0;
		if ((own && some("own")) || (inside && some("within"))) this.drawAgain();
	}

	/** What is sketched on Models of the place, saved with their notes; null until it was asked for, or for none. */
	private within: Sketch | null = null;
	private withinHidden = false;
	/** Some of that is in the project's sketch: all of it was, and there it is drawn. */
	private withinTaken(): boolean {
		const { within, book } = this;
		if (!within || !book) return false;
		const left = sketchBeside(within, book.sketch);
		return left === null || lineCount(left) < lineCount(within);
	}

	/** A Model of the place has notes with it, as a file opened by itself may: whether to go on with them, asked once. */
	private offerWithin(): void {
		if (this.looksOnly || this.within) return;
		const { book, host } = this;
		const { stamp, outline } = host ?? {};
		const key = this.shapesOf();
		if (!book?.ready || book.problem || !stamp || !outline || withinOffered.has(key)) return;
		if (sketchRows(outline, "within").size === 0) return;
		withinOffered.add(key);
		void sketchInPlace(stamp).then(
			({ within }) => {
				const read = within === null ? null : readSketch(within);
				if (!read || "problem" in read || this.book !== book) {
					withinOffered.delete(key);
					return;
				}
				this.within = read.sketch;
				this.sketchTwice();
				if (this.withinHidden) return;
				showToast({
					title: this.modelFile ? "This model has notes with it" : "A model here has notes with it",
					detail: "Press to go on with them.",
					icon: "sketch",
					onClick: () => this.book === book && book.takeUp(read.sketch, true),
				});
			},
			() => void withinOffered.delete(key),
		);
	}

	/** The place has a sketch in it and the project has none: whether to go on with that one, asked once, and `again` as one begins to draw. */
	private offerSketch(again = false): void {
		if (this.looksOnly) return;
		const { book, host, placeFile } = this;
		const { stamp, outline } = host ?? {};
		if (!book?.ready || book.problem || lineCount(book.sketch) > 0 || !stamp || !outline) return;
		const key = this.shapesOf();
		if ((sketchesOffered.has(key) && !again) || sketchRows(outline, "own").size === 0) return;
		sketchesOffered.add(key);
		showToast({
			title: "There is a sketch in this place",
			detail: "Press to go on with it here.",
			icon: "sketch",
			onClick: async () => {
				const at = this.host?.stamp;
				const found =
					at && this.placeFile === placeFile
						? ((await sketchInPlace(at).catch(() => null))?.found ?? null)
						: null;
				const read = found && readSketch(found.text);
				if (!found || !read || "problem" in read || this.book !== book)
					return showToast({ title: "The sketch could not be read", tone: "warn" });
				if (found.lost > 0) sketchTold.lost(found.lost);
				book.takeUp(read.sketch);
			},
		});
	}

	/** The sketch to the view, or that there is none: with nothing shown, nothing is drawn for it. */
	private showSketch(view = this.view): void {
		for (const heard of this.overHeard) heard();
		if (!view?.setPencil) return;
		let look = this.sketchLook;
		if (!look && this.book) {
			const pages = this.book.pages().filter((page) => page.paper || isDrawn(page));
			const live = this.handSeen;
			if (pages.length > 0 || live) look = { pages, live, keeps: false };
		}
		// Another's hand, while this one's is at rest.
		else if (look && !look.live && this.handSeen) look = { ...look, live: this.handSeen };
		if (this.hidden("overlay")) look = null;
		if (!look && !this.sketchShown) return;
		this.sketchShown = look !== null;
		view.setPencil(look);
		this.redraw();
	}
	private sketchShown = false;

	/** Whether something is sketched here, and whether it is to be seen. */
	sketched(): { some: boolean; hidden: boolean } {
		const { sketch, hidden = false } = this.book ?? {};
		return { some: !!sketch && sketch.pages.length > 0, hidden };
	}
	hideSketch(on: boolean): void {
		this.book?.hide(on);
	}

	/** The line in hand to be drawn again, where nothing else is: a whole frame that is due draws it too. */
	private redrawLine(): void {
		if (this.lineDue || this.pending) return;
		this.lineDue = true;
		requestAnimationFrame(() => {
			this.lineDue = false;
			const { sketching } = this.state;
			if (this.pending || !sketching) return;
			sketching.frame();
			for (const heard of this.overHeard) heard();
			if (!this.pending && !this.view?.drawPencil?.()) this.redraw();
		});
	}
	private lineDue = false;
	/** The camera the last frame was drawn from, while something is sketched. */
	private drawnAs = "";

	/** A sketch over the view, and the hands and keys its own until it is done. */
	startSketch(): void {
		const { canvas, book } = this;
		if (!this.view?.setPencil || !canvas || !this.place || !book) return;
		if (this.state.tiling || this.away || this.state.profiling) return;
		this.sketchStays = false;
		this.offerSketch(true);
		this.closeMenu();
		this.setHover(null);
		const { tool, boxSelect } = this.state;
		const host: SketchHost = {
			...this.handsOf(canvas),
			look: () => ({
				eye: this.eye(),
				back: this.back(),
				target: this.cam.target,
				dist: this.cam.dist,
			}),
			show: (look) => {
				this.sketchLook = look;
				this.showSketch();
			},
			redrawLine: () => this.redrawLine(),
			things: () => this.thingsPicked(),
			behind: (at) => this.brightness(at),
			deep: () => this.readDeep(),
			glass: (x, y) => {
				const [place, box] = [this.rayed(), canvas.getBoundingClientRect()];
				return place && glassAlong(place, this.eye(), this.rayAt(x - box.left, y - box.top, box));
			},
			water: () => !this.alone && this.terrain.land.hasWater,
			blocks: () => {
				const shot = this.shot(canvas.getBoundingClientRect());
				return this.place && shot ? seenBlocks(this.place, shot) : [];
			},
			fly: (to) => this.flyTo(to),
			from: () => this.drawnFrom(),
			// What was picked in DataModel is no more what one works on.
			begins: () => !this.state.beside?.startsWith("layer:") && this.pickBeside(null),
			goTo: (to) => this.eyeTo(to),
			met: (x, y) => {
				const [box, eye] = [canvas.getBoundingClientRect(), this.eye()];
				const ray = this.rayAt(x - box.left, y - box.top, box);
				const met = this.metAlong(eye, ray);
				return met && [0, 1, 2].map((a) => eye[a] + ray[a] * met.t);
			},
			visit: (id) => this.goToSketch(id),
			arrive: () => this.arriving?.(),
			shuts: () => performance.now() - this.menuShut < 100,
			menu: (x, y, touch) => this.openSketchedMenu(x, y, touch),
			snap: () => (this.state.snap.moveOn ? this.state.snap.move : 0),
			turnSnap: () => (this.state.snap.rotateOn ? this.state.snap.rotate : 0),
			gizmoSize: () => this.gizmoSize() * this.lens(),
			handles: () => this.drawHandles(),
			place: { next: placeNext, step: stepPlace },
			over: () => this.endSketch(),
		};
		const session = new SketchSession(book, host);
		const deaf = [
			listenHands(session.hands, canvas, () => {
				session.keepNow();
				void keepBooks();
			}),
			listenSketchKeys(session, () => this.state.beside !== null),
			onPlaceSteps(() => session.placeStepped()),
		];
		this.sketchOver = () => {
			for (const stop of deaf) stop();
			this.set({ tool: tool ?? (this.looksOnly && !this.buildsHere ? null : "select"), boxSelect });
		};
		this.set({ sketching: session, tool: null, boxSelect: false });
		this.drawPivot();
		this.refreshSelection();
		this.redraw();
	}

	/** It is over, and the view shows what was drawn. `stays`: out again with the next view. */
	private endSketch(stays = false): void {
		const session = this.state.sketching;
		if (!session) return;
		session.end();
		this.sketchStays = stays;
		this.sketchLook = null;
		this.set({ sketching: null });
		this.sketchOver?.();
		this.sketchOver = null;
		this.showSketch();
		this.refreshSelection();
		if (!stays) this.drawHandles();
	}

	// -- going to what is sketched: see core/sketches/things.ts --------------------------------

	/** The note or the drawing seen at a place of the page, for a menu there. */
	private sketchedAt(x: number, y: number, touch: boolean): Pick<ViewMenu, "sketched"> {
		const { book, canvas, place } = this;
		const mayGo = !this.looksOnly || this.drawsHere;
		if (!book || book.hidden || !canvas || !place || !mayGo || this.hidden("overlay")) return {};
		const box = canvas.getBoundingClientRect();
		const { eye, forward, right, up, tan, width, height } = this.shot(box);
		const [left, top] = [x - box.left - width / 2, height / 2 - (y - box.top)];
		const k = height / 2 / tan;
		const ray = this.rayAt(x - box.left, y - box.top, box);
		const solid = rayHit({ ...place, translucent: onlyRowsOfNone(place).kinds }, this.eye(), ray);
		const land = this.landHit(this.eye(), ray, LAND_REACH + stoodBack());
		const thing = thingAt(
			thingsOf(book.sketch),
			({ page: { paper } }, a, b, c) => {
				const p = paper ? onPaper(paper, a, b) : [a, b, c];
				const d = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
				const into = (way: readonly number[]) => d[0] * way[0] + d[1] * way[1] + d[2] * way[2];
				const deep = into(forward);
				const by = k / Math.max(1e-6, deep);
				return [into(right) * by, into(up) * by, deep];
			},
			left,
			top,
			touch ? SKETCH_REACH.touch : SKETCH_REACH.mouse,
			Math.min(solid?.t ?? Number.POSITIVE_INFINITY, land?.t ?? Number.POSITIVE_INFINITY),
		);
		return thing ? { sketched: { id: thing.id, name: thing.name } } : {};
	}
	/** What is sketched at a place of the page, for the ring that opens there. */
	sketchedHere(x: number, y: number): { id: string; name: string } | null {
		return this.state.sketching ? (this.sketchedAt(x, y, true).sketched ?? null) : null;
	}
	/** While one sketches: the menu of what is sketched there, and none elsewhere. */
	private openSketchedMenu(x: number, y: number, touch: boolean): boolean {
		const { sketched } = this.sketchedAt(x, y, touch);
		if (!sketched) return false;
		if (touch) swallowNextClick();
		this.set({ menu: { kind: "sketched", x, y, label: sketched.name, touch, sketched } });
		return true;
	}

	/** Whether a thing is of what is isolated: on it or by it. */
	private isIsolated({ page, layer, lines }: SketchThing): boolean {
		const box = this.isolatedBox();
		if (!box) return true;
		const { low, high } = box;
		const whole = {
			pages: [{ ...page, hidden: false, layers: [{ ...layer, hidden: false, lines }] }],
		};
		const size = high.map((v, k) => v - low[k]);
		return (
			sketchNear(whole, [{ centre: low.map((v, k) => v + size[k] / 2), size }]).own[0] !== null
		);
	}

	/**
	 * Go to Sketch View: into Sketch, where the thing `id` of the book was drawn
	 * from, to go on with it. Out of Isolate first for one that is not of what
	 * is isolated. Nothing of the place changes, and going back is to all of it
	 * as it was.
	 */
	goToSketch(id: string): void {
		const { book, isolation } = this;
		const thing = book && thingById(book.sketch, id);
		const { tiling, profiling, shaping } = this.state;
		if (
			!thing ||
			!this.view ||
			(this.looksOnly && !this.drawsHere) ||
			tiling ||
			profiling ||
			shaping
		)
			return;
		this.closeMenu();
		const from = this.drawnFrom();
		const inSketch = this.state.sketching !== null;
		const out = isolation !== null && !this.isIsolated(thing);
		if (out) {
			this.showWhole();
			this.putEye(from);
		}
		if (!inSketch) this.startSketch();
		const session = this.state.sketching;
		if (!session) return;
		const alone = out ? { rows: [...isolation.roots], stamp: this.host?.stamp } : null;
		const leave = (to: DrawnFrom) => {
			if (!inSketch) this.endSketch();
			const here = this.drawnFrom();
			// Isolated again, where the place is the same one still.
			if (alone && alone.stamp === this.host?.stamp) this.isolate(alone.rows);
			this.putEye(here);
			void this.eyeTo(to);
		};
		void session.visit(
			id,
			out || !inSketch ? leave : null,
			inSketch ? undefined : { from, on: session.getState().on, page: 0, layer: 0 },
		);
	}

	/** The camera as it is, for a line to keep. */
	private drawnFrom(): DrawnFrom {
		const { position, rotation, orbit } = this.cameraPose();
		return {
			eye: position,
			yaw: rotation[1],
			pitch: -rotation[0],
			dist: orbit,
			fov: (this.fovY() * 180) / Math.PI,
		};
	}
	/** The eye at that very place, turned that way, at once. */
	private putEye({ eye, yaw, pitch, dist }: Omit<DrawnFrom, "fov">): void {
		this.frameSized = false;
		this.cam.yaw = (yaw * Math.PI) / 180;
		this.cam.pitch = clampPitch((pitch * Math.PI) / 180);
		this.cam.dist = Math.max(0.5, dist);
		// Isolated, a flat view stands further back than it says.
		const far = this.state.ortho ? this.cam.dist : this.cam.dist / this.lens();
		const back = this.back();
		this.cam.target = eye.map((v, a) => v - far * back[a]);
		this.redraw();
	}
	private arriving: (() => void) | null = null;
	/** And there in a moment: true once it is, false where the camera was sent elsewhere meanwhile. */
	private eyeTo(to: Omit<DrawnFrom, "fov">): Promise<boolean> {
		this.arriving?.();
		const from = this.drawnFrom();
		const run = ++this.turning;
		const ms = Math.min(GLIDES.most, motionTime(GLIDES.ms));
		// The short way round.
		const turn = ((((to.yaw - from.yaw + 180) % 360) + 360) % 360) - 180;
		const start = performance.now();
		return new Promise((done) => {
			const end = (there: boolean) => {
				if (this.arriving !== arrive) return;
				this.arriving = null;
				if (there) this.putEye(to);
				done(there);
			};
			const arrive = () => end(run === this.turning);
			this.arriving = arrive;
			const step = () => {
				if (this.arriving !== arrive) return;
				if (run !== this.turning) return end(false);
				const t = ms > 0 ? Math.min(1, (performance.now() - start) / ms) : 1;
				if (t >= 1) return end(true);
				const e = t * t * (3 - 2 * t);
				this.putEye({
					eye: from.eye.map((v, a) => v + (to.eye[a] - v) * e) as [number, number, number],
					yaw: from.yaw + turn * e,
					pitch: from.pitch + (to.pitch - from.pitch) * e,
					dist: from.dist * (Math.max(0.5, to.dist) / from.dist) ** e,
				});
				requestAnimationFrame(step);
			};
			step();
		});
	}

	// -- DataModel's rows beside the place: see sketches/rows.ts ---------------------------------

	/** The sketch of the place that is out, as it is now; null where there can be none. */
	bookNow(): SketchBook | null {
		return this.looksOnly ? null : this.book;
	}
	/** `all`: the notes and drawings picked together, `id` one of them. With Edit in hand in Sketch their lines are picked there. */
	pickBeside(id: string | null, all: ReadonlySet<string> = NONE_BESIDE): void {
		const { beside, besideAll, sketching } = this.state;
		if (beside === id && all.size === 0 && besideAll.size === 0) return;
		this.set({ beside: id, besideAll: all });
		const things = this.thingsPicked();
		if (things.length > 0) sketching?.pickThings(things);
	}
	/** The notes and drawings picked in DataModel, by their own ids. */
	private thingsPicked(): string[] {
		const { beside, besideAll } = this.state;
		const ids = besideAll.size > 0 ? [...besideAll] : beside ? [beside] : [];
		return ids.flatMap((id) => (id.startsWith("thing:") ? id.slice("thing:".length) : []));
	}
	/** A sculpture picked and gone to, in the view again where it was left out of it. */
	goToShape(row: number): void {
		if (this.state.shapesUnseen.has(row)) this.hideShapes([row], false);
		this.select([row]);
		this.focus();
	}
	/** The sculptures left out of the view, through the changes to the place meanwhile. */
	private unseen: Isolation | null = null;
	/** Some left out of the view, or in it again: the place, its file and what is saved of it have them as ever. */
	hideShapes(some: readonly number[], on: boolean): void {
		const { nodes } = this.wholePlace()?.outline ?? {};
		const all = some.filter((row) => nodes?.[row]);
		if (!nodes || all.length === 0) return;
		this.unseen?.follow(nodes);
		const rows = (this.unseen?.roots ?? []).filter((one) => !all.includes(one));
		if (on) rows.push(...all);
		this.unseen = rows.length > 0 ? new Isolation(nodes, rows) : null;
		this.tellUnseen();
		this.drawAgain();
	}
	private tellUnseen(): void {
		const rows = this.unseen?.roots ?? [];
		if (!sameItems(rows, [...this.state.shapesUnseen]))
			this.set({ shapesUnseen: rows.length > 0 ? new Set(rows) : EMPTY_IDS });
	}
	/** `scene`, of the place `whole`, without those. */
	private withoutUnseen(whole: ViewportPlace, scene: ViewportPlace): ViewportPlace {
		const { unseen } = this;
		if (!unseen) return scene;
		if (unseen.follow(whole.outline.nodes) === "gone") this.unseen = null;
		this.tellUnseen();
		// Isolated, all is shown that a file of it would have.
		return this.unseen && !this.isolation ? sceneWithout(scene, unseen.ids) : scene;
	}

	/** What a ray meets of Terrain as it is drawn, and of its water unless lines go through that; null where neither is shown. */
	private landHit(eye: readonly number[], dir: readonly number[], most: number): LandHit | null {
		return this.alone ? null : this.terrain.land.hit(eye, dir, most, throughWater());
	}

	/** What the host says a ray meets of Terrain within `most`: from an orthographic view's eye, asked from before what is seen. */
	private async hostLand(
		stamp: string,
		eye: readonly number[],
		dir: readonly number[],
		most: number,
	): ReturnType<typeof placeTerrainHit> {
		const by = most > FAR_BACK / 2 ? FAR_BACK + this.camera().near : 0;
		if (by === 0) return placeTerrainHit(stamp, eye, dir, most);
		const from = eye.map((v, a) => v + dir[a] * by);
		const hit = await placeTerrainHit(stamp, from, dir, most - by);
		return hit && { ...hit, t: hit.t + by };
	}

	/** The same for what was read back of a frame, where water covers what a line lies on. */
	private landSeen(eye: readonly number[], dir: readonly number[]) {
		const hit = this.landHit(eye, dir, LAND_REACH + stoodBack());
		if (!hit || !throughWater()) return hit;
		const top = this.terrain.land.hit(eye, dir, hit.t);
		return top?.water ? { ...hit, over: top.t } : hit;
	}

	/** What the last frame shows and how far off it is, once a frame of the camera as it is now has been drawn. */
	private async readDeep(): Promise<DeepShot | null> {
		const { canvas, view } = this;
		if (!canvas || !view?.readDeep) return null;
		// Asked again for as long as a pipeline is being built for it.
		for (let i = 0; i < DEEP_TRIES && this.view === view; i++) {
			// The last frame is of a camera that has gone on since.
			if (this.drawnAs !== cameraKey(this.camera())) {
				await new Promise((r) => requestAnimationFrame(r));
				continue;
			}
			const box = canvas.getBoundingClientRect();
			const [width, height] = [Math.round(box.width), Math.round(box.height)];
			const eye = this.eye();
			const by = stoodBack();
			const seen = await view.readDeep(width, height);
			// From where the ways into the view are given from.
			const read = seen && { ...seen, studs: (depth: number) => seen.studs(depth) + by };
			const ray = (x: number, y: number) => this.rayAt(x, y, box);
			if (read)
				return new DeepShot(
					read,
					eye,
					ray,
					{ width, height },
					(dir) => this.landSeen(eye, dir),
					(dir, most) => {
						const place = this.rayed();
						const hit = place && rayHit(place, [...eye], [...dir]);
						return !hit || hit.t > most;
					},
				);
			this.redraw();
			await new Promise((r) => requestAnimationFrame(r));
		}
		return null;
	}

	/** The camera to another place in a moment; answers where it was. */
	private flyTo(to: SketchPose): SketchPose {
		const { target, yaw, pitch, dist } = this.cam;
		const from = { target: [...target], yaw, pitch, dist };
		// The short way round.
		const turn = ((((to.yaw - yaw + Math.PI) % TURN) + TURN) % TURN) - Math.PI;
		const start = performance.now();
		const run = ++this.turning;
		const step = (now: number) => {
			if (run !== this.turning) return;
			const t = Math.min(1, Math.max(0, now - start) / 320);
			const e = 1 - (1 - t) ** 3;
			this.cam.yaw = yaw + turn * e;
			this.cam.pitch = pitch + (to.pitch - pitch) * e;
			this.cam.dist = dist * (to.dist / dist) ** e;
			this.cam.target = from.target.map((v, a) => v + (to.target[a] - v) * e);
			this.redraw();
			if (t < 1) requestAnimationFrame(step);
		};
		requestAnimationFrame(step);
		return from;
	}

	/** Tiling is over, the view about to be given the place again. */
	private endTile(): void {
		const session = this.state.tiling;
		if (!session) return;
		session.end();
		this.set({ tiling: null });
		this.tileOver?.();
		this.tileOver = null;
		this.giveGrid();
	}

	/** Tiling put away: the ghosts gone, the place as it was. */
	private cancelTile(): void {
		if (!this.state.tiling || this.state.tiling.getState().making) return;
		this.endTile();
		if (this.view && this.place) this.view.setScene(this.place);
		this.refreshSelection();
	}

	/** Rows asked for from DataModel's tree: tiled now, where they are numbered as the place drawn. */
	private tileAsked = (asked: TileAsked): boolean => {
		if (!this.view || this.place?.stamp !== asked.stamp) return false;
		this.startTile(asked.items);
		return true;
	};

	/** And those asked for before the view had drawn their version of the place; to isolate, too. */
	private tileWaiting(): void {
		const asked = this.view && takeTileAsked(this.place?.stamp);
		if (asked) this.startTile(asked.items);
		const alone = this.view && takeIsolateAsked(this.place?.stamp);
		if (alone) this.isolate(alone.items);
		const shapes = this.view && takeShapesAsked(this.place?.stamp);
		if (shapes) this.editShapes(shapes);
	}

	// -- some instances alone: see isolate.ts ------------------------------------------------

	/** What is shown alone; null with the whole place shown. */
	private isolation: Isolation | null = null;
	/** What the view has is a model file by itself, in the same light and on the same grid (`modelPlace.ts`). */
	private modelFile = false;
	/** Whether there is a grid under what is shown, and no place round it. */
	private get alone(): boolean {
		return this.modelFile || this.isolation !== null;
	}
	/** The model file was framed before there was a canvas to frame it in: it is again once there is. */
	private frameSized = false;
	private fileName(): string {
		return this.placeFile.split("/").pop() ?? "";
	}
	/** The place's file it is in, and where the camera was before. */
	private isolatedIn = "";
	private wholePose: CameraPose | null = null;
	private gridChoice: GridChoice = { on: true, step: null };
	/** Where the grid's axis lines cross: kept while the piece is moved about on it. */
	private gridAt: number[] | null = null;
	/** The host's scene of them alone, and the version it is of, where the place's has not got them. */
	private onlyScene: { stamp: string; scene: PlaceScene } | null = null;

	/**
	 * Shows `items`, or what is picked, and nothing else: what Save as RBXM
	 * would write of them. The place is as it was, and so is what is picked;
	 * every tool works on the instances themselves.
	 */
	isolate(items: readonly number[] = this.selection): void {
		const place = this.wholePlace();
		const stamp = place?.stamp;
		if (!place || !stamp || this.state.profiling) return;
		this.closeMenu();
		const { shaping } = this.state;
		if (items.length === 0 && !shaping) return;
		const { nodes } = place.outline;
		const next = new Isolation(nodes, items);
		// The shapes being drawn, by themselves.
		if (next.bare) return this.showIsolated(next, null);
		const refuse = (detail: string) =>
			showToast({ title: "That cannot be isolated", detail, tone: "warn" });
		if (next.roots.length === 0) return refuse("A service is not a model.");
		const empty = "There is nothing in it to see.";
		if (next.inWorkspace(workspaceOf(place))) {
			if (sceneBox(next.of(place))) this.showIsolated(next, null);
			else refuse(empty);
			return;
		}
		// Kept in another service: its parts are in no scene the view has.
		void placeSceneOnly(stamp, next.roots).then(
			(scene) => {
				// Something else was done meanwhile.
				if (this.host?.stamp !== stamp || !this.place) return;
				if (sceneBox(scene)) this.showIsolated(next, { stamp, scene });
				else refuse(empty);
			},
			() => refuse("The place changed. Try again."),
		);
	}

	private showIsolated(next: Isolation, only: { stamp: string; scene: PlaceScene } | null): void {
		this.cancelDrag();
		this.wholePose ??= this.cameraPose();
		this.isolation = next;
		this.isolatedIn = this.placeFile;
		this.onlyScene = only;
		this.gridAt = null;
		this.setHover(null);
		const { view } = this;
		// The loader has no view to give them to now, and keeps what it has.
		if (view) this.terrain.hideFrom(view);
		this.drawAgain();
		this.frameIsolated(false);
	}

	/** The whole place again, and the camera back where it was. */
	showWhole(): void {
		if (!this.isolation) return;
		this.cancelDrag();
		const pose = this.wholePose;
		this.endIsolation();
		this.drawAgain();
		this.terrain.reshow();
		if (pose) this.goToPose(pose);
	}

	/** Nothing isolated from here on: the view is about to be given the place. */
	private endIsolation(): void {
		this.isolation = null;
		this.wholePose = null;
		this.onlyScene = null;
		this.gridAt = null;
		this.set({ isolated: null });
		this.giveGrid();
	}

	/** Whether Esc shows the whole place: nothing is picked, or only what was isolated. */
	private leavesIsolated(): boolean {
		const { isolation, selection } = this;
		return (
			!!isolation && !this.state.menu && selection.every((row) => isolation.roots.includes(row))
		);
	}

	/** The rows isolated, by the numbers of the place drawn: what its Save as RBXM takes. */
	isolatedRows(): { stamp: string; items: number[] } | null {
		const { stamp, outline } = this.place ?? {};
		if (!this.isolation || !stamp || !outline) return null;
		return { stamp, items: modelRoots(outline.nodes, this.isolation.roots) };
	}

	/** The place whole, as the host gave it, or a step ahead of it as it is on screen. */
	private wholePlace(): ViewportPlace | null {
		return (this.ahead && this.aheadOf?.place) || this.host;
	}

	/** The same version drawn again, whole or in part. */
	private drawAgain(): void {
		const whole = this.wholePlace();
		if (!whole) return;
		if (this.view) this.drawPlace(this.view, whole, true);
		else {
			this.place = this.seen(whole);
			this.adopt(this.place);
			this.isolatedDrawn();
		}
	}

	/** What the view is given of the place `whole`: all of it, or what is isolated. */
	private seen(whole: ViewportPlace): ViewportPlace {
		const { isolation } = this;
		if (!isolation) return this.unsketched(whole);
		if (isolation.follow(whole.outline.nodes) === "gone") {
			const pose = this.wholePose;
			this.endIsolation();
			showToast({
				title: this.modelFile ? "The whole model again" : "The whole place again",
				detail: "What was isolated is gone.",
			});
			if (pose) this.goToPose(pose);
			// Given to the view once this scene is.
			queueMicrotask(() => this.terrain.reshow());
			return this.unsketched(whole);
		}
		const shown = isolation.inWorkspace(workspaceOf(whole))
			? isolation.of(whole)
			: this.elsewhere(whole);
		const { stamp, outline } = whole;
		return this.unsketched(whole, { ...shown, lighting: this.isolateLit, outline, stamp });
	}
	/** `scene`, of the place `whole`, without what of a sketch in it is drawn as the project's own. */
	private unsketched(whole: ViewportPlace, scene = whole): ViewportPlace {
		const own = this.sketchHidden ? sansSketch(whole, scene, "own") : scene;
		return this.withoutUnseen(whole, this.withinHidden ? sansSketch(whole, own, "within") : own);
	}
	/** One object, so a place given again has the light it had. */
	private readonly isolateLit = isolateLight();

	/**
	 * What is isolated in another service than Workspace: the host's scene of
	 * it, or until that is of this version what is on screen, with nothing in
	 * it to press where the numbers have changed.
	 */
	private elsewhere(whole: ViewportPlace): PlaceScene {
		const { place, onlyScene } = this;
		if (onlyScene && onlyScene.stamp === whole.stamp) return onlyScene.scene;
		if (place && sameNumbers(place.outline.nodes, whole.outline.nodes)) {
			const { lighting: _, outline: __, stamp: ___, ...rows } = place;
			return rows;
		}
		return onlyRowsOfNone(whole);
	}

	/** The view was given what is isolated: its bar, its grid, and what only the host can say of it. */
	private isolatedDrawn(ask = true): void {
		const { isolation, host } = this;
		if (!this.alone) return;
		this.tellIsolated();
		this.giveGrid();
		if (!isolation) return;
		if (!ask || !host?.stamp || !isolation.asks(host, workspaceOf(host))) return;
		const { stamp } = host;
		if (this.onlyScene?.stamp === stamp) return;
		void placeSceneOnly(stamp, isolation.roots).then(
			(scene) => {
				if (this.isolation !== isolation || this.host?.stamp !== stamp) return;
				const extras = {
					adornments: scene.adornments,
					highlights: scene.highlights,
				};
				const same =
					isolation.inWorkspace(workspaceOf(host)) &&
					JSON.stringify(extras) === JSON.stringify(isolation.extras);
				this.onlyScene = { stamp, scene };
				isolation.extras = extras;
				// A drag, or a step ahead, ends in a version of its own, asked for then.
				if (!same && !this.drag && !this.ahead) this.drawAgain();
			},
			// Changed meanwhile: asked for again with the next version.
			() => undefined,
		);
	}

	/** DataModel's tree said where the place's instances went: put right what was followed by name. */
	private isolationFollowed(): void {
		const { isolation, place, unseen } = this;
		if (unseen?.waiting && place && unseen.follow(place.outline.nodes) !== "same") this.drawAgain();
		if (!isolation?.waiting || !place) return;
		this.onlyScene = null;
		if (isolation.follow(place.outline.nodes) !== "same") this.drawAgain();
	}

	/** The box round what is drawn; some room for the first part, in a model file with nothing in it to see. */
	private shownBox(): Box | null {
		return (this.place && sceneBox(this.place)) ?? (this.modelFile ? EMPTY_MODEL : null);
	}

	/** The box round what is isolated, with what is being tiled of it. */
	private isolatedBox(): Box | null {
		const box = this.shownBox();
		const { tiling, shaping } = this.state;
		if (shaping) {
			const shapes = shaping.box();
			return box && shapes ? boxesTogether(box, shapes) : (box ?? shapes ?? this.emptyBox());
		}
		return box && tiling ? boxesTogether(box, cellsBox(tiling.cells())) : box;
	}

	/** Eight studs a side round what the camera looks at: the room to begin a shape in, with nothing in sight. */
	private emptyBox(): Box {
		const { target } = this.cam;
		return { low: target.map((v) => v - 4), high: target.map((v) => v + 4) };
	}

	/** The camera round what is isolated: from a little above as it opens, and as it is turned after that. */
	private frameIsolated(asTurned: boolean): void {
		const box = this.isolatedBox();
		if (!box) return;
		const { clientWidth = 0, clientHeight = 0 } = this.canvas ?? {};
		const aspect = clientHeight > 0 ? clientWidth / clientHeight : 16 / 9;
		// Through the angle it has when it is not flat: `lens` narrows that and stands back to match.
		const tan = Math.tan(this.fovY() / 2) / (this.state.ortho ? 1 : this.lens());
		this.turning++;
		this.cam = { ...this.cam, ...framing(box, this.cam, tan, aspect, asTurned) };
		this.redraw();
	}

	/** The grid shown or hidden, or another step for it; null keeps to the Move Snap's. */
	chooseGrid(patch: Partial<GridChoice>): void {
		this.gridChoice = { ...this.gridChoice, ...patch };
		if (patch.step !== undefined) this.gridAt = null;
		this.isolatedDrawn(false);
		this.redraw();
	}

	private gridStep(): number {
		return this.gridChoice.step ?? this.state.snap.move;
	}

	/** The grid into the view, under what is isolated, with each copy's cell while it is tiled; or none. */
	private giveGrid(): void {
		const { view } = this;
		if (!view?.setGrid) return;
		// With nothing of the place in it, under the shapes: where they were as it was given first.
		const own =
			this.alone && !this.hidden("overlay") ? (this.shownBox() ?? this.isolatedBox()) : null;
		const box = own && this.isolatedBox();
		if (!own || !box) return view.setGrid(null);
		const step = this.gridStep();
		// Under the piece itself, wherever its copies go.
		this.gridAt ??= gridOrigin(own, step);
		let marks: Float32Array | undefined;
		const { tiling } = this.state;
		if (tiling) {
			const drawn = new Marks(this.gridAt);
			markCells(drawn, tiling.cells(), this.gridAt[1]);
			marks = drawn.build();
		}
		view.setGrid(gridUnder(box, step, this.gridChoice.on, this.gridAt, marks));
	}

	/** What is isolated as one box: the one instance's own, or square to the world round several. */
	private isolatedPiece(): Piece | null {
		if (this.pieceKept === undefined) {
			const all = this.modelFile && !this.isolation;
			const rows = all ? (this.kids[this.workspace] ?? []) : (this.isolatedRows()?.items ?? []);
			this.pieceKept =
				rows.length === 0
					? null
					: pieceOf(rows.length === 1 ? this.boxFor(rows[0]) : this.worldBox(rows));
		}
		return this.pieceKept;
	}
	private pieceKept: Piece | null | undefined;

	private tellIsolated(): void {
		if (!this.alone) return;
		const nodes = this.place?.outline.nodes;
		const ids = this.isolation?.ids;
		const picked = this.toPick ? [] : this.selection;
		// A Folder round what is shown is no less here than what is in it.
		const here = (row: number) =>
			!ids ||
			ids.has(row) ||
			this.isolation?.roots.some((root) => nodes && isUnder(nodes, root, row));
		const piece = this.isolatedPiece();
		const isolated: IsolatedState = {
			name: this.isolation?.name() ?? this.fileName(),
			size: piece ? sizeSaid(piece.size) : "",
			file: this.isolation === null,
			away: picked.length > 0 && !picked.some(here),
			grid: this.gridChoice,
			step: this.gridStep(),
		};
		if (JSON.stringify(isolated) !== JSON.stringify(this.state.isolated)) this.set({ isolated });
	}

	/** Its sizes over the view, beside its edges: see `sizeMarks`. */
	private sizesMark: SVGSVGElement | null = null;

	private drawSizes(): void {
		if (!this.canvas) return;
		const shows = this.alone && !this.state.tiling && !this.hidden("overlay");
		const piece = shows ? this.isolatedPiece() : null;
		this.sizesMark = drawSizes(this.sizesMark, this.canvas, piece, (box) => this.shot(box));
	}

	/** Where the place's own camera is, for what keeps it: while something is isolated, where it was left. */
	readonly wholeCamera = {
		cameraPose: (): CameraPose => this.wholePose ?? this.cameraPose(),
		goToPose: (pose: CameraPose): void => {
			if (this.isolation) this.wholePose = pose;
			else this.goToPose(pose);
		},
	};

	/** Rows asked for from DataModel's tree: isolated now, where they are numbered as the place drawn. */
	private isolateAsked = (asked: IsolateAsked): boolean => {
		if (!this.view || this.place?.stamp !== asked.stamp) return false;
		this.isolate(asked.items);
		return true;
	};

	// -- steps shown before the place answers ----------------------------------------

	/**
	 * The view shows what the host has not given: a drag let go, or an undo
	 * or redo of one shown at once (showKept). Until the host's place comes
	 * (updatePlace), which is the one that stands.
	 */
	private ahead = false;
	/** Counts what has been shown ahead, to know whether anything was since. */
	private aheadShown = 0;
	/**
	 * What the view shows ahead of the host's place, as the host will give it,
	 * and its version (`placeVersions.ts`); null where that is not known.
	 * `whole`: drawn as the host's is, with nothing left for it to finish.
	 */
	private aheadOf: { place: ViewportPlace; at: string; whole: boolean } | null = null;
	/** The place last drawn whole: the host's, or a step ahead of it. */
	private placeGiven: ViewportPlace | null = null;
	/** The changes between the scenes held: what shows a step ahead (`showStep`). Set by the view's owner. */
	sceneSteps: SceneSteps | null = null;

	/** The scene on screen as the host gives it, where that is the place at `at`. */
	private shownAt(at: string): ViewportPlace | null {
		if (this.ahead)
			return this.aheadOf && sameVersion(this.aheadOf.at, at) ? this.aheadOf.place : null;
		return this.host?.stamp !== undefined && sameVersion(this.host.stamp, at) ? this.host : null;
	}

	/**
	 * A step shown at once by what changed when the change it undoes, or
	 * makes again, was drawn: any change the host sent as such, a colour or a
	 * light as much as a move. False, with nothing changed, where the scene
	 * on screen is not the one the step is taken at, or that is not kept.
	 */
	showStep(versions: StepVersions): boolean {
		const { view, sceneSteps } = this;
		const from = this.shownAt(versions.at);
		if (!view || !from || !sceneSteps || this.drag || this.state.tiling) return false;
		const place = sceneSteps.shown(from, versions);
		if (!place) return false;
		// Unions still to be read are the host's place's to finish. Read, but
		// not all built, they would show as their boxes until it came.
		const waiting = this.unionsNow(place) === place ? unionsWaiting(place) : [];
		if (waiting.some((asset) => this.unionModels.has(asset))) return false;
		const whole = waiting.length === 0 && (!this.ahead || this.aheadOf?.whole === true);
		this.drawPlace(view, place);
		this.showAhead();
		this.aheadOf = { place, at: versions.to, whole };
		return true;
	}

	/** Marks the view as ahead of the host's place, and answers which showing this is. */
	private showAhead(): number {
		this.ahead = true;
		this.aheadOf = null;
		return ++this.aheadShown;
	}
	/** The ids last shown by showKept: the same set again for the same ids, as moveRows follows a move by its set. */
	private keptIds: ReadonlySet<number> | null = null;

	/** Whether the view shows a drag or a step the host's place has not been given for. */
	isAhead(): boolean {
		return this.ahead;
	}

	/** The pivots as the controller's own to write: the host's are left as it gave them. */
	private ownPivots(): void {
		if (this.pivots === this.host?.pivots || this.pivots === this.place?.pivots)
			this.pivots = { ...this.pivots };
	}

	/**
	 * A step that moves parts, shown at once: the undo or redo of a drag,
	 * while its request is on its way. The parts go where the view held them
	 * (`kept.held`), to the bit, where it still holds the same parts; else by
	 * the step's own move from where they are, as a drag moves them. Their
	 * rows are written where the view uploaded them, as a drag's are
	 * (moveRows), and the outlines, the pivot and the handles follow. The
	 * sky's maps, the shadows and the lights inside what moved wait for the
	 * host's place, as in a drag.
	 *
	 * Answers what shows the way back: the step's move turned round, and what
	 * the view held of those parts before. Not that with `sure` false: a step
	 * asked for before this one is not on screen yet, so what the view holds
	 * may not be what the place had. Null, with nothing changed, when there is
	 * no view to show it in or a drag is under way.
	 */
	showKept(kept: ViewKept, sure = true, versions?: StepVersions): ViewKept | null {
		const place = this.place;
		const view = this.view;
		if (!place || !view || this.drag) return null;
		// The host's scene after it, for the step after this to be shown from.
		const from = versions && this.shownAt(versions.at);
		const host = from && this.sceneSteps?.shown(from, versions);
		const ids = this.keptIds && sameIds(this.keptIds, kept.ids) ? this.keptIds : kept.ids;
		this.keptIds = ids;
		const words = new Map<number, Float32Array>();
		const pivots = new Map<number, number[]>();
		for (const id of ids) {
			const w = this.words.get(id);
			if (w) words.set(id, w);
			const p = this.pivots[id];
			if (p) pivots.set(id, p);
		}
		const back: ViewKept = {
			ids,
			by: undone(kept.by),
			held: sure ? { rows: keepRows(place, ids), words, pivots } : null,
		};
		const shown = stepShown(place, kept);
		this.place = { ...place, kinds: shown.scene.kinds, translucent: shown.scene.translucent };
		this.ownPivots();
		if (shown.exact && kept.held) {
			for (const [id, w] of kept.held.words) this.words.set(id, w);
			for (const [id, p] of kept.held.pivots) this.pivots[id] = p;
		} else {
			for (const [id, w] of words) {
				const copy = w.slice();
				rowMoved(w, 0, copy, 0, kept.by);
				this.words.set(id, copy);
			}
			for (const [id, p] of pivots) {
				const copy = [...p];
				moveRow(copy, kept.by, true);
				this.pivots[id] = copy;
			}
		}
		this.boxesMoved();
		this.showAhead();
		if (host && versions) this.aheadOf = { place: host, at: versions.to, whole: false };
		// Just the rows where the view can; the scene whole, its rows only, where not.
		if (!view.moveRows?.(this.place, ids)) view.setScene(this.place, true);
		this.refreshSelection();
		return back;
	}

	/** What shows the way back from a step that was not shown: see `wayBack`. */
	keptBack(kept: ViewKept): ViewKept {
		return wayBack(kept);
	}

	/**
	 * The host's place again, as it last gave it, where the view shows
	 * anything ahead of it: the place came back to the version drawn (a drag
	 * and its undo), so no scene is sent, and what was shown gives way.
	 */
	showHost(): void {
		if (this.ahead && this.host && this.view) this.updatePlace(this.host, true);
	}

	// -- the camera ----------------------------------------------------------------

	/** From what the camera looks at back to the camera. */
	private back(): number[] {
		const c = Math.cos(this.cam.pitch);
		return [c * Math.sin(this.cam.yaw), Math.sin(this.cam.pitch), c * Math.cos(this.cam.yaw)];
	}

	/** Where ways into the view are from: the camera, or with no perspective far behind it (stood.ts). */
	private eye(): number[] {
		const { ortho } = this.state;
		if (ortho) standBack(FAR_BACK, this.cam.dist, FAR_BACK + this.cam.dist - this.shownBefore());
		else standBack(0, 0);
		const b = this.back();
		const dist = ortho ? this.cam.dist + FAR_BACK : this.cam.dist / this.lens();
		return this.cam.target.map((v, a) => v + dist * b[a]);
	}
	/** With no perspective: how far before what is looked at what is shown begins, and the distance that was for. */
	private flat = { dist: 0, before: 0 };
	/**
	 * The same as the view is now. It begins at the camera, as with
	 * perspective: a mountain behind that would stand before all one looks at.
	 * Nearer in it stays before what is seen (`scaleTo`); and seen from above it
	 * is further back, for level ground to go on to the foot of the picture, as
	 * far as nothing comes before the middle of it.
	 */
	private shownBefore(): number {
		const { dist, pitch } = this.cam;
		if (this.flat.dist !== dist) this.flat = { dist, before: dist };
		// By itself there is nothing else to be in the way.
		if (this.alone) return 1e5;
		const steep = Math.abs(pitch);
		const ground = Math.tan(this.fovY() / 2) / Math.tan(Math.max(1e-3, steep));
		const share = Math.min(4, ground) * Math.min(1, steep / LOW);
		const { before } = this.flat;
		const more = dist * share - before;
		return more > 0 ? before + Math.min(more, this.freeBehind(more)) : before;
	}
	/** How far on behind where the camera's own view begins there is nothing over the middle of the picture, up to `most`. */
	private freeBehind(most: number): number {
		const { target, yaw, pitch, dist } = this.cam;
		const by = [...target, yaw, pitch, dist, this.flat.before, most];
		const { free } = this;
		if (free.place === this.place && by.every((v, i) => v === free.by[i])) return free.far;
		const back = this.back();
		const ways = [[Math.cos(yaw), 0, -Math.sin(yaw)], cameraUp(yaw, pitch)];
		const wide = dist * Math.tan(this.fovY() / 2) * 0.4;
		let far = most;
		for (const [x, y] of [
			[0, 0],
			[1, 0],
			[-1, 0],
			[0, 1],
			[0, -1],
		]) {
			const at = target.map(
				(v, a) => v + back[a] * this.flat.before + (ways[0][a] * x + ways[1][a] * y) * wide,
			);
			const met = this.metAlong(at, back);
			if (met) far = Math.min(far, met.t * 0.98);
		}
		this.free = { place: this.place, by, far };
		return far;
	}
	private free: { place: unknown; by: number[]; far: number } = { place: null, by: [], far: 0 };
	/** Where the camera is, as it is drawn from and said. */
	private stand(): number[] {
		if (!this.state.ortho) return this.eye();
		const b = this.back();
		return this.cam.target.map((v, a) => v + this.cam.dist * b[a]);
	}

	/**
	 * How much narrower the angle is that ways into the view are given by than
	 * the camera's: with no perspective as the eye is far behind it, and
	 * isolated for looking straight along an axis (see `flatness`).
	 */
	private lens(): number {
		if (this.state.ortho) return this.cam.dist / (this.cam.dist + FAR_BACK);
		return this.alone ? flatness(this.back()) : 1;
	}
	/** Half the view's height, one stud from `eye`. */
	private tan(): number {
		const own = Math.tan(this.fovY() / 2);
		return this.state.ortho ? own * this.lens() : own;
	}

	/**
	 * Whether a point on the canvas, in CSS pixels from its corner, is on the
	 * picture: always, but in the bars beside a video's frame of another
	 * shape (fittedRect). Nothing is picked, held or probed there.
	 */
	private onPicture(x: number, y: number, box: { width: number; height: number }): boolean {
		return !this.recSize || viewNdc(x, y, box, this.recSize).inside;
	}

	/**
	 * The way into the view through a point on it, in CSS pixels from its
	 * corner: through the picture as it lies in the canvas (viewNdc), so
	 * through a video's frame fitted inside it while one is recorded. A point
	 * off the picture is the way on past its edge, which a drag that leaves
	 * the frame follows.
	 */
	private rayAt(x: number, y: number, box: { width: number; height: number }): number[] {
		const b = this.back();
		const forward = b.map((v) => -v);
		const right = [Math.cos(this.cam.yaw), 0, -Math.sin(this.cam.yaw)];
		const up = [
			right[1] * forward[2] - right[2] * forward[1],
			right[2] * forward[0] - right[0] * forward[2],
			right[0] * forward[1] - right[1] * forward[0],
		];
		const tan = this.tan();
		const picture = fittedRect(box, this.recSize);
		const at = viewNdc(x, y, box, this.recSize);
		const sx = at.x * tan * (picture.width / picture.height);
		const sy = at.y * tan;
		return [0, 1, 2].map((a) => forward[a] + right[a] * sx + up[a] * sy);
	}

	private camera(): Camera {
		// Square to a paper, what stands before it is not seen.
		const cut = this.state.sketching?.cut() ?? 0;
		if (this.state.ortho)
			return {
				eye: this.stand(),
				at: this.cam.target,
				...this.deepNow(cut),
				fovY: this.fovY(),
				ortho: true,
			};
		return {
			eye: this.eye(),
			at: this.cam.target,
			// Nearer for a small piece by itself.
			near: Math.max(cut, Math.min(2, Math.max(this.alone ? 0.005 : 0.1, this.cam.dist * 0.01))),
			far: Math.max(40000, this.cam.dist * 200),
			fovY: this.fovY(),
		};
	}

	/**
	 * From where to where an orthographic view sees, from the camera: from
	 * `shownBefore` to the end of the place, and no further than there is
	 * anything, for the depth to tell faces apart.
	 */
	private deepNow(cut: number): { near: number; far: number } {
		const { target, dist } = this.cam;
		const back = this.back();
		let [near, far] = [-4 * dist, 8 * dist];
		const holds = (p: readonly number[], round: number) => {
			const deep = dist - p.reduce((sum, v, a) => sum + (v - target[a]) * back[a], 0);
			near = Math.min(near, deep - round);
			far = Math.max(far, deep + round);
		};
		if (this.place) holds(this.place.centre, this.place.radius);
		const land = this.alone ? null : this.terrain.bounds();
		if (land)
			holds(
				land.low.map((v, a) => (v + land.high[a]) / 2),
				Math.hypot(...land.low.map((v, a) => land.high[a] - v)) / 2,
			);
		// And what is drawn or carried a little out of it.
		near = Math.max(near - 500, dist - this.shownBefore());
		return { near: cut > 0 ? cut - FAR_BACK : near, far: Math.min(far + 500, 1e5) };
	}

	/** The vertical field of view the place's Camera gives the view as it is now: see viewFovY. */
	private fovY(): number {
		const c = this.canvas;
		// A screenshot's own shape, or a video's, where its size is not the view's.
		const shot = this.shotSize ?? this.recSize;
		const aspect = shot
			? shot.width / shot.height
			: c && c.clientHeight > 0
				? c.clientWidth / c.clientHeight
				: 16 / 9;
		const fovY = viewFovY(this.place?.camera, aspect);
		return this.alone && !this.state.ortho ? 2 * Math.atan(Math.tan(fovY / 2) * this.lens()) : fovY;
	}

	/** How the camera sees the view now, for what a box drawn on it holds. */
	private shot(box: { width: number; height: number }): ViewShot {
		const forward = this.back().map((v) => -v);
		const right = [Math.cos(this.cam.yaw), 0, -Math.sin(this.cam.yaw)];
		const up = [
			right[1] * forward[2] - right[2] * forward[1],
			right[2] * forward[0] - right[0] * forward[2],
			right[0] * forward[1] - right[1] * forward[0],
		];
		return {
			eye: this.eye(),
			forward,
			right,
			up,
			tan: this.tan(),
			...(this.state.ortho ? { wide: Math.tan(this.fovY() / 2), begins: seenFrom() } : {}),
			// The picture's own size and place where a video's frame is fitted in the canvas.
			...(this.recSize ? fittedRect(box, this.recSize) : { width: box.width, height: box.height }),
		};
	}

	/** Why Focus would do nothing now, in words; null where there is something to focus on. */
	focusOff(): string | null {
		const { shaping } = this.state;
		if (shaping) return shaping.near() ? null : "Draw a shape first.";
		if (this.rowPicked() || this.madeSeen()) return null;
		if (this.state.sketching) return "Nothing is drawn yet.";
		if (this.selection.length === 0)
			return this.looksOnly && !this.buildsHere
				? "Nothing is picked in the editor."
				: "Pick something first.";
		if (this.alone || this.selection[0] === this.place?.camera?.id) return null;
		return this.boxRound(this.selection).length >= SCENE_STRIDE
			? null
			: "There is nothing to see of what is picked.";
	}
	// -- Focus on what was made here: see madeFrom.ts ---------------------------------------------

	/** What is sketched here and picked, or while one sketches the last there is in hand. */
	private rowPicked(): RowOf | null {
		const { book } = this;
		const { sketching, beside } = this.state;
		if (!book) return null;
		const { sketch } = book;
		const line = sketching?.pickedLine;
		if (line) {
			const thing = thingsOf(sketch).find(({ lines }) => lines.includes(line));
			return thing ? { kind: "thing", thing } : null;
		}
		// While one sketches, the layer that is picked is the one drawn on.
		const layer = sketching?.getState().layer;
		const id = beside?.startsWith("layer:") && layer ? `layer:${layer}` : beside;
		const of = pickedBeside(sketch, id);
		if (of || !sketching) return of;
		const all = [...thingsOf(sketch)].sort((a, b) => b.last - a.last);
		const last = all.find((one) => one.layer.id === layer) ?? all[0];
		return last ? { kind: "thing", thing: last } : null;
	}
	/** The rows picked, where all of them are sculptures. */
	private shapesPicked(): readonly number[] | null {
		const { outline } = this.place ?? {};
		const { selection } = this;
		return outline && selection.length > 0 && selection.every((row) => isShape(outline, row))
			? selection
			: null;
	}
	/** The recipes read for that, by their rows in the version `stamp`. */
	private recipes: { stamp: string; read: Map<number, Promise<FlowShape | null>> } | null = null;
	private recipeAt(row: number): Promise<FlowShape | null> {
		const stamp = this.place?.stamp;
		if (!stamp) return Promise.resolve(null);
		if (this.recipes?.stamp !== stamp) this.recipes = { stamp, read: new Map() };
		const { read } = this.recipes;
		let shape = read.get(row);
		if (!shape) {
			shape = readShapes(stamp, [row]).then(
				([one]) => (one && one.problem === undefined ? one.shape : null),
				() => null,
			);
			read.set(row, shape);
		}
		return shape;
	}
	/** What Focus goes to for what is picked in this window; null where it is no more than Focus. */
	async madeHere(): Promise<MadeFrom | null> {
		const { shaping, sketching } = this.state;
		if (shaping) {
			const { picked } = shaping.sculpture;
			const near = picked && shaping.near();
			return near ? madeOfShape(picked, near) : null;
		}
		const row = this.rowPicked();
		if (row && this.book) return madeOfRow(this.book.sketch, row);
		const rows = sketching ? null : this.shapesPicked();
		const last = rows?.at(-1);
		if (!rows || last === undefined) return null;
		const box = this.worldBox(rows);
		const shape = await this.recipeAt(last);
		if (!shape || box.length < SCENE_STRIDE) return null;
		// Its rows are its axes, each as long as it is that way.
		const half = [0, 1, 2].map((a) => [0, 3, 6].reduce((n, k) => n + Math.abs(box[k + a]), 0) / 2);
		const whole = {
			low: half.map((v, a) => box[9 + a] - v),
			high: half.map((v, a) => box[9 + a] + v),
		};
		return { ...madeOfShape(shape, whole, rows.length > 1), rows: true };
	}
	/** This is a second view, and what is picked in the editor was made from there. */
	private madeThere: MadeFrom | null = null;
	seeMade(made: MadeFrom | null): void {
		this.madeThere = made;
		this.set({});
	}

	/** That, where nothing is picked in this window by itself. */
	private madeSeen(): MadeFrom | null {
		const own = this.buildsHere && this.selection.length > 0;
		return this.looksOnly && !own ? this.madeThere : null;
	}
	/** Something sketched or sculpted is picked. */
	madePicked(): boolean {
		return !!(this.rowPicked() || this.madeSeen() || this.shapesPicked());
	}
	/** What Focus does now, for its button. */
	focusSaid(): string {
		return this.madePicked()
			? "Go to where it was made, and again to bring it near"
			: "Focus on what is picked";
	}

	/**
	 * F, and every Focus button. What was made here is gone to where it was made
	 * from; from there, and for all else, what is picked is brought near.
	 */
	focus(): void {
		const { sketching } = this.state;
		// Not from under a line, nor a drag.
		if (sketching?.hands.busy || this.drag) return;
		const there = this.madeSeen();
		const own = this.state.shaping || this.rowPicked() || (!there && this.shapesPicked());
		if (!own && !there) return this.frameSelection();
		const asked = ++this.focusing;
		const { selection } = this;
		const go = (made: MadeFrom | null) => {
			if (asked !== this.focusing || selection !== this.selection) return;
			this.focusOn(made);
		};
		if (own) void this.madeHere().then(go);
		else go(there);
	}
	private focusing = 0;
	/** Where the last flight of it goes: there, though it is still on its way. */
	private focusTo: { run: number; until: number; to: SketchPose } | null = null;
	private focusOn(made: MadeFrom | null): void {
		if (!made) return this.frameSelection();
		const { cam, focusTo } = this;
		if (focusTo && focusTo.run === this.turning && performance.now() < focusTo.until)
			Object.assign(cam, { ...focusTo.to, target: [...focusTo.to.target] });
		const { clientWidth: w = 0, clientHeight: h = 0 } = this.canvas ?? {};
		const lens = {
			tan: Math.tan(this.fovY() / 2) / (this.alone && !this.state.ortho ? this.lens() : 1),
			aspect: h > 0 ? w / h : 1,
			flat: this.state.ortho,
		};
		const now = { ...cam, target: [...cam.target] as [number, number, number] };
		const to = madePose(made, now, lens, (at, eye) => {
			const dir = eye.map((v, a) => v - at[a]);
			return this.landHit(at, dir, 1) !== null;
		});
		if (isAt(now, to)) {
			this.focusTo = null;
			this.turning++;
			if (made.rows || this.state.shaping) return this.frameSelection();
			return this.flyOr(nearPose(made.box, now, lens));
		}
		this.flyOr(to);
		this.focusTo = { run: this.turning, until: performance.now() + FLIES, to };
	}
	/** There in a moment, or at once where motion is reduced. */
	private flyOr(to: SketchPose): void {
		this.frameSized = false;
		if (!motionReduced()) return void this.flyTo(to);
		this.turning++;
		Object.assign(this.cam, { ...to, target: [...to.target] });
		this.redraw();
	}

	/** Frames the selection; Studio's camera by what its frustum covers. */
	frameSelection(): void {
		const { shaping } = this.state;
		if (shaping) {
			const near = shaping.near();
			if (!near) return;
			this.cam.target = near.middle;
			this.cam.dist = Math.max(1, near.radius * 2.4);
			this.redraw();
			return;
		}
		if (this.selection.length === 0) return;
		const studio = this.place?.camera;
		if (studio && this.selection.length === 1 && this.selection[0] === studio.id) {
			const r = studio.rotation;
			this.cam.target = [0, 1, 2].map((a) => studio.position[a] - r[a * 3 + 2] * 5);
			this.cam.dist = 34;
			this.redraw();
			return;
		}
		const b = this.boxRound(this.selection);
		if (b.length < SCENE_STRIDE) return this.alone ? this.fitAll() : undefined;
		this.cam.target = [b[9], b[10], b[11]];
		const r =
			Math.hypot(
				Math.hypot(b[0], b[1], b[2]),
				Math.hypot(b[3], b[4], b[5]),
				Math.hypot(b[6], b[7], b[8]),
			) / 2;
		this.cam.dist = Math.max(this.alone ? 0.05 : 8, r * 2.4);
		this.redraw();
	}

	/** The first view of a place: its own, where its Camera says so, or the whole of it. */
	private startView(place: PlaceScene): void {
		this.setOrtho(false);
		const { position, rotation: r, startOrbit: orbit } = place.camera ?? {};
		if (!position || !r || !orbit) return this.fitAll();
		const eye = [position[0], position[1], position[2]];
		// The rotation's third column is the way back from what it looks at.
		this.goToPose(
			poseFromEyeAt(eye, [eye[0] - r[2] * orbit, eye[1] - r[5] * orbit, eye[2] - r[8] * orbit]),
		);
	}

	/** Frames the whole place (Home). */
	fitAll(): void {
		if (!this.place) return;
		if (this.alone) return this.frameIsolated(true);
		const { centre, radius } = this.place;
		this.cam.target = [...centre];
		this.cam.dist = radius * 1.6;
		const ground = this.options.fitTerrain === false ? null : this.terrain.bounds();
		if (ground) {
			const parts = { low: centre.map((v) => v - radius), high: centre.map((v) => v + radius) };
			// No parts: the ground alone.
			const box = this.words.size > 0 ? boxesTogether(ground, parts) : ground;
			this.cam.target = box.low.map((v, a) => (v + box.high[a]) / 2);
			const { clientWidth = 0, clientHeight = 0 } = this.canvas ?? {};
			const aspect = clientHeight > 0 ? clientWidth / clientHeight : 1;
			this.cam.dist = fitDistance(box, this.cam, Math.tan(this.fovY() / 2), aspect);
		}
		this.redraw();
	}

	/**
	 * A tool's key or its button: that tool, or with Select chosen again, no
	 * tool at all. The editing tools wait on Enable Place Editing.
	 */
	chooseTool(chosen: Tool): void {
		// Edit Pivot takes Move and Rotate alone: Scale waits for it to be off.
		if (chosen === "scale" && this.state.pivotEdit) return;
		this.setTool(toolAfter(this.state.tool, chosen, this.state.editable));
	}

	/** An action of the view's own, from its key or a bar's tile: see viewActions.ts. */
	act(id: OwnAction): void {
		// Tiling, the camera's keys, the axes' and Isolate's alone; Esc is heard in listenTile.
		const meanwhile: OwnAction[] = ["space", "focus", "fit", "isolate", "stats"];
		const modes = this.state.tiling ? [] : ["shapes", "sketches"];
		if ((this.state.tiling || this.away) && ![...meanwhile, ...modes].includes(id)) return;
		switch (id) {
			case "box":
				return this.setBoxSelect(!this.state.boxSelect);
			case "bothSides":
				return this.setScaleBoth(!this.state.scaleBoth);
			case "clear":
				return this.clear();
			case "pivot":
				// Its button is greyed where it does not apply: the key does nothing there.
				if (!this.state.pivotEdit && this.pivotNote() !== null) return;
				return this.setPivotEdit(!this.state.pivotEdit);
			case "space":
				return this.setSpace(this.state.space === "world" ? "object" : "world");
			case "focus":
				return this.focus();
			case "fit":
				return this.fitAll();
			case "isolate":
				return this.isolation ? this.showWhole() : this.isolate();
			case "stats":
				return this.setStatsOverlay(!this.state.statsOverlay);
			case "shapes":
				return void this.goTo(this.state.shaping ? "build" : "sculpt");
			case "sketches":
				return void this.goTo(this.state.sketching ? "build" : "sketch");
			default:
				return this.chooseTool(id);
		}
	}

	/**
	 * Null puts the tool down: the camera alone, and Edit Pivot off with it.
	 * Select turns it off too, or with `keepPivotEdit` only hides its handles.
	 */
	setTool(tool: Tool | null): void {
		if (tool !== null && tool !== "select" && !this.state.editable) return;
		const pivotOff = tool === null || (tool === "select" && !this.options.keepPivotEdit);
		this.set({
			tool,
			...(pivotOff ? { pivotEdit: false } : {}),
			// Box is Select's: another tool out puts it away.
			...(tool === "select" ? {} : { boxSelect: false }),
		});
		if (!picks(tool)) this.setHover(null);
		this.drawHandles();
		this.redraw();
	}

	/** Which way Up and Down, E and Q go. */
	setRiseBy(riseBy: RiseBy): void {
		if (riseBy !== this.state.riseBy) this.set({ riseBy });
	}

	setSpeed(speed: number): void {
		this.set({ speed: clampSpeed(speed) });
	}

	setSnap(patch: Partial<Snap>): void {
		this.set({ snap: { ...this.state.snap, ...patch } });
		// The grid keeps to the Move Snap's step.
		if (this.alone && patch.move !== undefined) this.isolatedDrawn(false);
	}

	/** What is picked in the view, the last picked: Insert Object's parent before DataModel has read the place. */
	picked(): number | null {
		return this.selection.at(-1) ?? null;
	}

	/** Rename, from the menu for what is picked: set by RenameOver.tsx while it is mounted. */
	onRename: (() => void) | null = null;

	/** The last picked, by its number and its path in the place: to rename. */
	pickedLast(): { stamp?: string; index: number; path: string[] } | null {
		const index = this.picked();
		const { outline, stamp } = this.place ?? {};
		if (index === null || !outline?.nodes[index]) return null;
		const path: string[] = [];
		for (let i = index; i !== -1; i = outline.nodes[i][2]) path.unshift(outline.nodes[i][1]);
		return { stamp, index, path };
	}

	/** Picks `index` as the place at `stamp` numbers it: now, or once that version is drawn. */
	pickAt(stamp: string, index: number): void {
		this.pickAllAt(stamp, [index]);
	}
	/** And the same for `items`. */
	pickAllAt(stamp: string, items: readonly number[]): void {
		this.pickLater = null;
		if (this.place?.stamp === stamp) this.select(items);
		else this.pickLater = { stamp, items };
	}
	private pickLater: { stamp: string; items: readonly number[] } | null = null;

	/** The list picked, as it is kept: another list is another pick. None while it has no outline here. */
	picksNow(): { stamp: string; items: readonly number[] } | null {
		const stamp = this.place?.stamp;
		return stamp === undefined ? null : { stamp, items: this.away ? NO_ITEMS : this.selection };
	}

	/** Everything picked, numbered as the place drawn, whose version it is: null with nothing picked. */
	pickedIn(): { stamp: string; items: number[] } | null {
		const stamp = this.place?.stamp;
		return stamp && this.selection.length ? { stamp, items: [...this.selection] } : null;
	}

	/**
	 * Where Insert Object puts a new part of `size`: in front of the camera,
	 * on the first part or Terrain the centre ray meets if it is near, kept
	 * to the Move Snap where that is on (insertSpot.ts). With `aim`, the ray
	 * a press opened the view's menu on: on what it meets however far, out
	 * to AIMED_REACH. Terrain is asked of the host, which holds the grid
	 * (`GET /place/terrain/hit`); without an answer the parts alone are. Null
	 * before the view has a place.
	 */
	async insertSpot(
		size: readonly number[],
		aim?: InsertAim,
		/** Another window's camera, with the step of its Move Snap: in place of the one here. */
		ahead?: InsertAim & { step: number },
	): Promise<number[] | null> {
		const place = this.rayed();
		if (!place) return null;
		const { eye: from, dir } = aim ?? ahead ?? this.aimAhead();
		const [eye, forward] = [[...from], [...dir]];
		const reach = aim ? AIMED_REACH : INSERT_DISTANCE;
		const { step } = ahead ?? this.copyAbove();
		const part = rayHit(place, eye, forward);
		let ground: InsertHit | null = null;
		if (place.terrain?.kind === "voxels" && place.stamp)
			try {
				ground = await placeTerrainHit(
					place.stamp,
					eye,
					forward,
					Math.min(part?.t ?? Infinity, reach),
				);
			} catch {
				// A place changed meanwhile, or no host: the parts alone.
			}
		return insertSpot(eye, forward, nearerHit(part, ground), size, step, reach);
	}
	/** Where the camera is and the way it looks, for what is put before it. */
	aimAhead(): InsertAim {
		return { eye: this.stand(), dir: this.back().map((v) => -v) };
	}
	spotFrom(size: readonly number[], from: InsertFrom): Promise<number[] | null> {
		return this.insertSpot(size, from.far ? from : undefined, from);
	}

	/** What Duplicate's copy above keeps to: the Move Snap's step. */
	copyAbove(): Above {
		const { move, moveOn } = this.state.snap;
		return { step: moveOn ? move : 0 };
	}

	/** A touch stick, pushed `x` across and `y` down, each -1 to 1: moving, or looking round. */
	setStick(stick: Stick, x: number, y: number): void {
		this.sticks[stick] = [x, y];
		if (x !== 0 || y !== 0) this.fly();
	}

	/** The up and down buttons beside the sticks: 1 up, -1 down, 0 neither. */
	setRise(rise: number): void {
		this.rise = rise;
		if (rise === 0) return;
		this.thumbs.fly();
		this.fly();
	}

	/**
	 * Lets touches on the view itself start the sticks, where `pad` says: see
	 * sideways.ts. Answers with the function that stops it, letting any go.
	 */
	floatSticks(pad: StickPad): () => void {
		this.thumbs.clear();
		this.pad = pad;
		return () => {
			if (this.pad !== pad) return;
			this.thumbs.clear();
			this.pad = null;
		};
	}

	private moving(): boolean {
		const { move, look } = this.sticks;
		return (
			this.held.size > 0 ||
			this.rise !== 0 ||
			move.some((v) => v !== 0) ||
			look.some((v) => v !== 0)
		);
	}

	/** Turns the camera where it stands: the right-drag look. */
	private look(dx: number, dy: number): void {
		// Where it stands with no flat view: see `lens`.
		const from = this.back();
		const eye = this.cam.target.map((v, a) => v + this.cam.dist * from[a]);
		this.letTurn();
		this.cam.yaw -= dx * 0.005;
		this.cam.pitch = clampPitch(this.cam.pitch + dy * 0.005);
		// With no perspective there is nowhere it stands: it turns round what it looks at.
		if (this.state.ortho) return;
		const b = this.back();
		this.cam.target = eye.map((v, a) => v - this.cam.dist * b[a]);
	}

	/**
	 * Round the point looked at, whatever is picked. It went round what was
	 * picked, which swung the view about a part's pivot each time one was
	 * picked and was disorienting (the author, 22 Dec 2026); Focus brings
	 * what is picked to the point looked at.
	 */
	private orbit(dx: number, dy: number): void {
		this.letTurn();
		this.cam.yaw += -dx * 0.008;
		this.cam.pitch = clampPitch(this.cam.pitch + dy * 0.008);
	}

	/** Zooms by `factor`, through the point orbited rather than onto it: see `zoomThrough`. */
	private zoom(factor: number): void {
		if (this.state.ortho) return this.scaleTo(factor);
		const { dist, advance } = this.alone
			? zoomThrough(this.cam.dist, factor, 0.05)
			: zoomThrough(this.cam.dist, factor);
		if (advance > 0) {
			const b = this.back();
			for (let a = 0; a < 3; a++) this.cam.target[a] -= b[a] * advance;
		}
		this.cam.dist = dist;
	}

	/**
	 * With no perspective a zoom makes the picture larger, with nothing in its
	 * way: about the middle, or what is `by` from it there, in studs.
	 */
	private scaleTo(factor: number, by: readonly number[] = [0, 0, 0]): void {
		const { cam } = this;
		const dist = Math.min(1e5, Math.max(this.alone ? 0.05 : 0.5, cam.dist * factor));
		if (!Number.isFinite(dist)) return;
		const goes = 1 - dist / cam.dist;
		// What is seen there stays before what is shown, as it does before a camera that comes nearer.
		const eye = this.eye();
		const far = cam.dist + FAR_BACK;
		const way = this.back().map((v, a) => by[a] / far - v);
		const met = this.metAlong(eye, way);
		const before = met ? cam.dist - aheadOf(met.t) + dist : this.flat.before;
		this.flat = { dist, before: Math.max(dist, before) };
		cam.dist = dist;
		for (let a = 0; a < 3; a++) cam.target[a] += by[a] * goes;
	}

	/**
	 * A pinch or a wheel, along the middle of the view: it stops before what
	 * stands there, and goes through that: see zoomAhead.ts. `begins`: another
	 * pinch, or the wheel turned again after a pause.
	 */
	private zoomBy(factor: number, by: "hand" | "wheel", begins: boolean): void {
		const { alone, cam, place } = this;
		if (!place || this.state.ortho) return this.zoom(factor);
		const least = alone ? 0.05 : undefined;
		if (begins || !this.zoomsAhead) this.zoomsAhead = new ZoomAhead(cam.dist, by, least);
		const back = this.back();
		const eye = this.eye();
		const met = this.metAlong(
			eye,
			back.map((v) => -v),
		);
		const goes = this.zoomsAhead.goes(factor, cam.dist, met?.t ?? null, met?.stops);
		const near = Math.min(cam.dist, least ?? MIN_DIST);
		// Nearer to what is looked at, or that goes on ahead: see zoomThrough.
		const on = Math.max(0, near - (cam.dist - goes));
		cam.dist = Math.max(near, cam.dist - goes);
		for (let a = 0; a < 3; a++) cam.target[a] -= back[a] * on;
	}
	private zoomsAhead: ZoomAhead | null = null;

	/** What a zoom along `d` comes to, a part, the ground or the water, and how near it stops: nearer to a small thing. Null for nothing. */
	private metAlong(eye: number[], d: number[]): { t: number; stops: number } | null {
		const place = this.rayed();
		const part = place && rayHit(place, eye, d);
		const land = this.landHit(eye, d, part?.t ?? LAND_REACH + stoodBack());
		const met = land ?? part;
		if (!met) return null;
		const row = !land && part ? this.words.get(part.id) : undefined;
		const size = row
			? Math.max(...[0, 3, 6].map((a) => Math.hypot(row[a], row[a + 1], row[a + 2])))
			: Number.POSITIVE_INFINITY;
		const stops = Math.max(STOPS * 0.25, Math.min(STOPS, size * 0.6));
		// What is isolated may be no larger than a hand.
		return { t: met.t, stops: this.alone ? Math.min(stops, this.cam.dist * 0.1) : stops };
	}

	/**
	 * Zooms by `factor` towards what is at `x`, `y` of the canvas, which stays
	 * where it is in the picture, and stops before it: see zoomOn.ts. `begins`:
	 * a new zoom, whose way ahead is found: to the part or the ground there,
	 * else as far off as what is looked at.
	 */
	private zoomTo(factor: number, x: number, y: number, begins: boolean): void {
		const box = this.canvas?.getBoundingClientRect();
		if (!box || !this.place) return this.zoom(factor);
		const eye = this.eye();
		const back = this.back();
		if (this.state.ortho) {
			const ray = this.rayAt(x, y, box);
			const far = this.cam.dist + FAR_BACK;
			return this.scaleTo(
				factor,
				ray.map((v, a) => (v + back[a]) * far),
			);
		}
		if (begins || !this.zooming) {
			const ray = this.rayAt(x, y, box);
			const met = this.metAlong(eye, ray);
			const ahead = -(ray[0] * back[0] + ray[1] * back[1] + ray[2] * back[2]);
			const far = met?.t ?? this.cam.dist / Math.max(0.1, ahead);
			const to = eye.map((v, a) => v + ray[a] * far);
			this.zooming = new ZoomOn(eye, to, met !== null, met?.stops, this.alone ? 0.05 : undefined);
		}
		const { target, dist } = this.zooming.by(factor, { eye, back, dist: this.cam.dist });
		this.cam.target = target;
		this.cam.dist = dist;
	}
	private zooming: ZoomOn | null = null;

	/** A button of the view's own is dragged, from its press to its end. */
	steering(on: boolean): void {
		this.hold(on);
	}
	/** So far along with the hand, as with Shift and a drag in the view. */
	steerBy(dx: number, dy: number): void {
		this.drawAlong(dx, dy);
		this.redraw();
	}
	/** So many times as far off, along the middle of the view: `begins` with each drag. */
	steerNearer(factor: number, begins: boolean): void {
		this.zoomBy(factor, "hand", begins);
		this.redraw();
	}

	/**
	 * A drag of one pointer: Speed times as far, as flying is. Close to a thing
	 * a drag goes no further than that is wide, and the next landmark is out of
	 * reach. Two fingers and the wheel keep to the hand. It goes by how far off
	 * what is under the hand is, as the drag begins: see dragReach.ts.
	 */
	private drawAlong(dx: number, dy: number): void {
		const { speed } = this.state;
		const now = performance.now();
		if (now - this.along.at > DRAG_GAP) this.along.times = this.reachTimes();
		this.along.at = now;
		this.pan(dx * speed, dy * speed, this.along.times);
	}
	private readonly along = { at: Number.NEGATIVE_INFINITY, times: 1 };
	/** How many times as far a drag goes that begins now, for what is under the hand, or in the middle of the view where that is the sky. */
	private reachTimes(): number {
		const box = this.canvas?.getBoundingClientRect();
		if (!box || !this.place || this.alone || this.state.ortho) return 1;
		const hand = handAt();
		const eye = this.eye();
		const met = [
			[hand.x - box.left, hand.y - box.top],
			[box.width / 2, box.height / 2],
			[box.width / 2, box.height * 0.8],
		].map(
			([x, y]) =>
				() =>
					this.metAlong(eye, this.rayAt(x, y, box))?.t,
		);
		for (const ask of met) {
			const t = ask();
			if (t !== undefined) return dragReach(this.cam.dist, t) / this.cam.dist;
		}
		return 1;
	}
	private pan(dx: number, dy: number, times = 1): void {
		const { yaw, pitch } = this.cam;
		const dist = this.cam.dist * times;
		const s = (dist * 0.0016 * 1.6) / Math.min(2, devicePixelRatio || 1);
		const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
		const up = cameraUp(yaw, pitch);
		for (let a = 0; a < 3; a++) this.cam.target[a] += (-right[a] * dx + up[a] * dy) * s;
	}

	/** Where the camera is and which way it looks, as the corner shows it: see `CameraPose`. */
	cameraPose(): CameraPose {
		const [x, y, z] = this.stand();
		let turn = ((this.cam.yaw * 180) / Math.PI) % 360;
		if (turn > 180) turn -= 360;
		if (turn <= -180) turn += 360;
		return {
			position: [x, y, z],
			rotation: [(-this.cam.pitch * 180) / Math.PI, turn],
			orbit: this.cam.dist,
		};
	}

	/** The camera put at `pose` at once, a turn under way stopped: the Profiler's Go there. */
	goToPose(pose: CameraPose): void {
		this.turning++;
		this.putAt(pose);
	}

	/** The camera flown to `pose` in a moment, the short way round. */
	flyToPose({ position, rotation, orbit }: CameraPose): void {
		if (motionReduced()) return this.goToPose({ position, rotation, orbit });
		const [pitch, yaw] = [(-rotation[0] * Math.PI) / 180, (rotation[1] * Math.PI) / 180];
		const back = [
			Math.cos(pitch) * Math.sin(yaw),
			Math.sin(pitch),
			Math.cos(pitch) * Math.cos(yaw),
		];
		this.flyTo({
			target: position.map((v, a) => v - orbit * back[a]) as [number, number, number],
			...{ yaw, pitch, dist: orbit },
		});
	}

	/** Where the camera stands and how much it takes in: what another window shows of this one. */
	eyeNow(): { pose: CameraPose; fov: number; aspect: number } | null {
		const { clientWidth: w = 0, clientHeight: h = 0 } = this.canvas ?? {};
		return this.view && h > 0 ? { pose: this.cameraPose(), fov: this.fovY(), aspect: w / h } : null;
	}

	/** The view as its last frame was drawn, for what lies over it: `hidden`, while a picture is taken. */
	frameNow(): { holder: HTMLElement; shot: ViewShot; hidden: boolean } | null {
		const { canvas, els } = this;
		if (!canvas || !els || !this.view || this.alone) return null;
		const box = { width: canvas.clientWidth, height: canvas.clientHeight };
		return { holder: els.holder, shot: this.shot(box), hidden: this.clean };
	}
	/** Hears each frame that is drawn, and the marks put away for a picture or back. */
	onFrame(heard: () => void): () => void {
		this.frameHeard.add(heard);
		return () => this.frameHeard.delete(heard);
	}
	private readonly frameHeard = new Set<() => void>();

	/** This is a second view, and what is sketched in the place as the editor tells it. */
	private looksOnly = false;
	/** Whether a key's action is one there is in a second window. */
	private mayAct(action: OwnAction): boolean {
		return LOOKS.includes(action) || (this.buildsHere && BUILDS.includes(action));
	}
	private bookSeen: SketchBook | null = null;
	seeBook(book: SketchBook): void {
		this.bookSeen = book;
		if (this.place) this.openBook();
	}

	/** What Sculpt has out that is not in the place yet, as the editor tells it. */
	private shapesSeen: ShapesSeen | null = null;
	seeShapes(shapes: readonly FlowShape[], taken: readonly number[], stamp: string): void {
		if (!this.shapesSeen && shapes.length + taken.length === 0) return;
		this.shapesSeen ??= new ShapesSeen({
			view: () => this.view,
			scene: (rows) => {
				if (rows !== this.shapesTaken) this.shapesBase = null;
				this.shapesTaken = rows;
				return this.shapesScene();
			},
			stamp: () => this.place?.stamp ?? "",
			redraw: () => this.redraw(),
		});
		this.shapesSeen.show(shapes, taken, stamp);
	}

	/** What lies over the place here, for a second view to be told of: the sketch, and shapes not made yet. */
	sketchNow(): { sketch: Sketch; hidden: boolean; hand: LineUnderWay | null } {
		const { sketch = EMPTY_SKETCH, hidden = false } = this.book ?? {};
		const { page, rows, strong } = this.sketchLook?.live ?? {};
		const { runs = [], line } = rows?.alone ?? {};
		if (!page || !line || strong === undefined || runs.length === 0)
			return { sketch, hidden, hand: null };
		const { paper, air = false } = page;
		return { sketch, hidden, hand: { runs, line, paper, air, strong } };
	}
	/** The line under way in the editor, in a second view: shown with the sketch the next time that is. */
	private handSeen: PencilLook["live"] = null;
	private readonly handRows = new LineRows();
	/** Answers whether there was one before. */
	seeHand(hand: LineUnderWay | null): boolean {
		const was = this.handSeen !== null;
		if (hand) this.handRows.only(hand.runs, hand.line);
		this.handSeen = hand && {
			page: { paper: hand.paper, air: hand.air, layers: [] },
			rows: this.handRows,
			strong: hand.strong,
		};
		return was;
	}
	/** A hand is at work on the place, whatever it does: nothing else is to take the page's time. */
	isAtHand(): boolean {
		const { sketching, shaping } = this.state;
		return !!(this.drag || sketching?.hands.busy || shaping?.hands.busy);
	}
	/** A line is being drawn here. */
	handBusy(): boolean {
		return this.state.sketching?.isDrawing ?? false;
	}
	/** A line that a second view's hand has under way, or that it has none: the sketch comes with it, where it is that by now. */
	seeOther(hand: LineUnderWay | null): void {
		clearTimeout(this.otherLost);
		this.seeHand(hand);
		this.showSketch();
		// The link may break under a line.
		if (hand) this.otherLost = setTimeout(() => this.seeOther(null), OTHER_LOST);
	}
	private otherLost: ReturnType<typeof setTimeout> | undefined;
	/** The sketch that is out and which it is, for what another's hand draws in it. */
	sketchOut(): { of: string; book: SketchBook } | null {
		const { book } = this;
		return book?.ready ? { of: toldName(this.shapesOf()), book } : null;
	}
	/** This is a second view, and its hand draws: `second/drawnHere.ts`. */
	drawsHere = false;
	shapesNow(): ShapesOut {
		return (
			this.state.shaping?.outNow() ?? { shapes: [], taken: [], stamp: this.place?.stamp ?? "" }
		);
	}
	/** Hears that either may be another. */
	onOver(heard: () => void): () => void {
		this.overHeard.add(heard);
		return () => this.overHeard.delete(heard);
	}
	private readonly overHeard = new Set<() => void>();

	/** What did not come of the place's images and meshes is asked for again: the editor has more of them now. */
	assetsAgain(): void {
		const { view, place } = this;
		if (!view || !place) return;
		this.loadImages(view, place);
		if ((place.meshes ?? []).some(({ made, asset }) => !made && !this.meshCache.has(asset)))
			this.loadMeshes(view, place);
	}

	private putAt(pose: CameraPose): void {
		this.frameSized = false;
		this.cam.pitch = clampPitch((-pose.rotation[0] * Math.PI) / 180);
		this.cam.yaw = (pose.rotation[1] * Math.PI) / 180;
		this.cam.dist = Math.max(0.5, pose.orbit);
		const b = this.back();
		this.cam.target = pose.position.map((v, a) => v - this.cam.dist * b[a]);
		this.redraw();
	}

	/** A profile from a results file, shown in the Profiler as a run here would be. */
	showProfile(result: ProfileResult, file: string): void {
		if (this.state.profiling) return;
		this.set({ profile: result, profileFile: file });
	}

	/**
	 * The view by a key of the number pad, or from the search: see turns.ts. It
	 * waits for a line being drawn, or a part held: that would go with it.
	 */
	turnView(turn: TurnKey, begins = true): void {
		const { profiling, sketching, shaping } = this.state;
		if (!this.view || profiling || this.drag || sketching?.isDrawing) return;
		if (shaping?.isDrawing || shaping?.hands.busy) return;
		if (turn === "ortho") return this.setOrtho(!this.state.ortho, true);
		const by = nearerBy(turn);
		if (by !== null) return this.steerNearer(by, begins);
		// Pressed again on the way, it goes on from where that was to end.
		const on = this.turnsTo?.run === this.turning ? this.turnsTo : this.cam;
		const to = turned(turn, on);
		if (to) this.turnTo(to.yaw, to.pitch);
	}
	/** With perspective or without: the camera is where it was. `says`: which it is now is said. */
	setOrtho(on: boolean, says = false): void {
		if (on === this.state.ortho) return;
		// What is shown begins at the camera again.
		this.flat = { dist: 0, before: 0 };
		this.set({ ortho: on });
		if (says) sayAtHand({ words: on ? "Orthographic" : "Perspective", ms: 1400 });
		this.showOverlay();
		this.redraw();
	}
	/** Where the view is being turned to. */
	private turnsTo: (Heading & { run: number }) | null = null;
	/** A hand turns the view: a turn under way is over, where it is. */
	private letTurn(): void {
		if (this.turnsTo?.run === this.turning) this.turning++;
		this.turnsTo = null;
	}

	private turnTo(yaw: number, pitch: number): void {
		const from = [this.cam.yaw, this.cam.pitch];
		// The short way round.
		let dy = yaw - from[0];
		dy = ((((dy + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
		const start = performance.now();
		const run = ++this.turning;
		const end = () => {
			// Just there: what is square to it is told by this.
			this.cam.yaw = yaw;
			this.cam.pitch = pitch;
			this.turnsTo = null;
			this.redraw();
		};
		if (motionReduced()) return end();
		this.turnsTo = { yaw, pitch, run };
		const step = (now: number) => {
			if (run !== this.turning) return;
			const t = Math.min(1, Math.max(0, now - start) / 260);
			if (t === 1) return end();
			const e = 1 - (1 - t) ** 3;
			this.cam.yaw = from[0] + dy * e;
			this.cam.pitch = from[1] + (pitch - from[1]) * e;
			this.redraw();
			requestAnimationFrame(step);
		};
		requestAnimationFrame(step);
	}

	/**
	 * WASD along the look, Q and E down and up, for as long as they are held;
	 * and the touch sticks and buttons, the same way, as far as they are pushed.
	 */
	private fly(): void {
		if (this.flying) return;
		this.flying = true;
		this.flyLast = performance.now();
		this.redraw();
	}

	/** When the camera was last stepped by the sticks or keys: see flyStep. */
	private flyLast = 0;

	/**
	 * The sticks' and keys' step, taken in the frame that draws it: from its
	 * own requestAnimationFrame, it ran after the frame's and showed a display
	 * frame late; under Unlimited, it stepped by the display's pace while the
	 * frames went at the GPU's (page review; frame pacing review item 5).
	 */
	private flyStep(): void {
		if (!this.flying) return;
		if (!this.moving() || !this.mounted) {
			this.flying = false;
			return;
		}
		const now = performance.now();
		const dt = Math.min(0.1, (now - this.flyLast) / 1000);
		this.flyLast = now;
		{
			const [lx, ly] = this.sticks.look;
			if (lx !== 0 || ly !== 0) this.look(lx * LOOK_RATE * dt, ly * LOOK_RATE * dt);
			const b = this.back();
			const right = [Math.cos(this.cam.yaw), 0, -Math.sin(this.cam.yaw)];
			const up =
				this.state.riseBy === "camera" ? cameraUp(this.cam.yaw, this.cam.pitch) : [0, 1, 0];
			const move = [0, 0, 0];
			const { ortho } = this.state;
			let on = 0;
			const push = (x: number, y: number, z: number) => {
				on += z;
				const into = ortho ? 0 : z;
				for (let a = 0; a < 3; a++) move[a] += right[a] * x - b[a] * into + up[a] * y;
			};
			for (const code of this.held) push(...FLY_KEYS[code]);
			// Pushed up is forward.
			const [mx, my] = this.sticks.move;
			push(mx, this.rise, -my);
			const d = BASE_SPEED * this.state.speed * dt;
			for (let a = 0; a < 3; a++) this.cam.target[a] += move[a] * d;
			// Going into the view shows nothing with no perspective: it is nearer as a zoom is.
			if (ortho && on !== 0)
				this.scaleTo(
					Math.exp(-Math.sign(on) * Math.min(3 * dt, (Math.abs(on) * d) / this.cam.dist)),
				);
		}
	}

	// -- drawing -------------------------------------------------------------------

	/**
	 * Lends the controller a holder for its canvas while the tab is in front.
	 * Answers with the function that takes it back.
	 */
	mount(els: ViewportElements): () => void {
		const run = ++this.mounted;
		this.els = els;
		this.cornerTurn = "";
		const keys = this.keys();
		const listen = !els.watchOnly;
		this.looksOnly = els.looksOnly === true;
		if (this.looksOnly) this.set({ tool: null });
		if (listen) {
			addEventListener("keydown", keys.first, true);
			addEventListener("keydown", keys.down);
			addEventListener("keyup", keys.up);
			addEventListener("blur", keys.blur);
		}
		const resize = new ResizeObserver(() => this.fit());
		resize.observe(els.holder);
		const deaf =
			listen && !this.looksOnly
				? [
						setTileStarter(this.tileAsked),
						setIsolator(this.isolateAsked),
						setShapeEditor(this.editShapes),
						onFollowed(() => this.isolationFollowed()),
					]
				: [];
		// A pen's button with the pen down is the view's own: a press of it opens the menu.
		if (listen)
			deaf.push(
				attachHeldView(
					els.holder,
					{
						on: () => !this.away && this.view !== null,
						button: "own",
						taps: true,
						turn: (dx, dy, button) => {
							// As it does with the pen down.
							if (button) this.look(dx, dy);
							else this.orbit(dx, dy);
							this.redraw();
						},
						move: (dx, dy) => {
							this.drawAlong(dx, dy);
							this.redraw();
						},
						zoom: (factor, x, y, begins) => {
							const box = els.holder.getBoundingClientRect();
							this.zoomTo(factor, x - box.left, y - box.top, begins);
							this.redraw();
						},
					},
					(target) => target === this.canvas,
				),
			);
		void this.start();
		return () => {
			for (const stop of deaf) stop();
			if (this.mounted !== run) return;
			this.endTile();
			this.endShapes(true);
			this.mounted = 0;
			if (listen) {
				removeEventListener("keydown", keys.first, true);
				removeEventListener("keydown", keys.down);
				removeEventListener("keyup", keys.up);
				removeEventListener("blur", keys.blur);
			}
			resize.disconnect();
			this.held.clear();
			this.thumbs.clear();
			this.sticks = { move: [0, 0], look: [0, 0] };
			this.rise = 0;
			this.hideMarquee();
			this.dropRecording();
			this.terrain.stop();
			this.view?.destroy();
			this.view = null;
			this.canvas?.remove();
			this.pivotMark?.remove();
			this.pivotMark = null;
			this.sweepMark?.remove();
			this.sweepMark = null;
			this.sizesMark?.remove();
			this.sizesMark = null;
			this.readout?.remove();
			this.readout = null;
			this.canvas = null;
			this.els = null;
		};
	}

	/** Lends the axes and the readout, from the bar. Answers with the function that takes them back. */
	mountCorner(corner: CornerElements): () => void {
		this.corner = corner;
		showGizmoColours(this.palette);
		this.attachGizmo(corner.gizmo);
		const rate = setInterval(() => this.showRate(), 250);
		// Another corner is empty, whichever way the last one was turned.
		this.cornerTurn = "";
		this.showRotation();
		const named = () => this.nameEnds();
		const deaf = [onBound(named), onKeyboardHere(named)];
		return () => {
			for (const stop of deaf) stop();
			clearInterval(rate);
			if (this.corner === corner) this.corner = null;
		};
	}

	private starting = false;
	/** Why WebGPU did not start, where the view fell back to WebGL2. */
	private fellBackWhy: string | null = null;
	/** The renderer starting, and the share of its shaders compiled, for the readout. */
	private startup: {
		backend: ViewRenderer["backend"];
		shaders: number | null;
		updated: boolean;
	} | null = null;

	private readonly shaderWatch = new ShaderWatch((shaders) => this.set({ shaders }));

	/** Starts `view`, the readout and the card over the view following its shaders as they compile. */
	private async initView(view: ViewRenderer, canvas: HTMLCanvasElement, place: PlaceScene) {
		const startup = {
			backend: view.backend,
			shaders: null as number | null,
			updated: view.backend === "WebGPU" && shadersNew(shaderFingerprint()),
		};
		this.startup = startup;
		const run = this.mounted;
		let begun = () => {};
		void this.shaderWatch.follow(
			new Promise<void>((done) => {
				begun = done;
			}),
			() => view.shadersNow?.() ?? { made: null, of: null, share: startup.shaders },
			() => run === this.mounted,
		);
		try {
			await view.init(canvas, place, (shaders) => {
				if (shaders === startup.shaders) return;
				startup.shaders = shaders;
				logStep("Shaders compiled", String(shaders), true);
				this.showRate();
			});
		} finally {
			if (this.startup === startup) this.startup = null;
			begun();
		}
	}

	private async start(): Promise<void> {
		const els = this.els;
		const place = this.place;
		if (!els || !place || this.view || this.starting) return;
		this.starting = true;
		const run = this.mounted;
		const make = () => {
			this.canvas?.remove();
			this.pivotMark?.remove();
			this.pivotMark = null;
			this.sweepMark?.remove();
			this.sweepMark = null;
			this.sizesMark?.remove();
			this.sizesMark = null;
			const canvas = document.createElement("canvas");
			canvas.className = "vp-canvas";
			els.holder.append(canvas);
			const dpr = this.pixelRatio();
			canvas.width = Math.max(1, Math.round(els.holder.clientWidth * dpr));
			canvas.height = Math.max(1, Math.round(els.holder.clientHeight * dpr));
			this.canvas = canvas;
			return canvas;
		};
		const gl2 = this.options.renderer === "webgl2";
		if (this.gpuSeen === null) {
			this.gpuSeen = await gpuName(gl2);
			logStep("GPU found", String(this.gpuSeen));
			setOffOnThisDevice(offForGpu(this.gpuSeen));
			// The level's own switches, as this device has them.
			const q = this.level();
			if (changedFrom(this.state.render.features, q.features).length === 0)
				this.setRender({ ...this.state.render, features: this.levelFeatures(q) });
		}
		// Automatic's first level, from the device, before the view is made at it.
		if (this.auto && !this.classed) {
			this.classed = true;
			const kept = this.levelOf && keptLevel(this.levelOf);
			this.auto = new AutoQuality(
				kept?.level ??
					startLevel({
						touch: touchScreen(),
						shortSide: Math.min(screen.width, screen.height),
						gpu: this.gpuSeen,
						cores: navigator.hardwareConcurrency,
					}),
				kept?.slow,
			);
			this.levelFor = this.placeFile && `${this.placeProject}|${this.placeFile}`;
			const { level } = this.auto;
			void this.toLevel(level, true);
			logStep("Level chosen", `Level ${level}`);
		}
		const samples = this.antialiasMode();
		const map = this.shadowMapFor(this.level());
		let view: ViewRenderer;
		if (gl2) {
			const gl = new WebGl2View(samples, map);
			// The sky's and sun's maps at 16 bits as WebGpuView's: see skyMapsHalf.
			gl.mapsHalf = skyMapsHalf(this.options.skyMapPrecision ?? "auto", touchScreen(), lowMemory());
			view = gl;
		} else {
			const gpu = new WebGpuView(samples, map);
			gpu.half = this.options.half ?? true;
			// The sun's maps with the sky's: the author saw no change on the A12X (10 Dec 2026).
			gpu.skyHalf = skyMapsHalf(this.options.skyMapPrecision ?? "auto", touchScreen(), lowMemory());
			gpu.sunMapsHalf = gpu.skyHalf;
			gpu.compressImages = this.options.textureCompression !== "off";
			// Settings' "Build every shader": off, a start builds only the lit
			// pipelines for its own switches (see WebGpuView.buildCatchAll).
			gpu.buildCatchAll = autoBuildWanted() && !this.looksOnly;
			gpu.beside = this.looksOnly;
			gpu.traceShaders = takeShaderTrace();
			view = gpu;
		}
		logStep("Renderer starting", gl2 ? "WebGL2" : "WebGPU");
		let fellBack = false;
		try {
			try {
				await this.initView(view, make(), place);
			} catch (err) {
				if (gl2) throw err;
				fellBack = true;
				// Kept for a benchmark's report: a run drawn by WebGL2 is not one by WebGPU.
				this.fellBackWhy = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
				logStep("WebGPU did not start; WebGL2 starting", this.fellBackWhy);
				view = new WebGl2View(samples, map);
				await this.initView(view, make(), place);
			}
		} catch (err) {
			this.starting = false;
			endStart("No renderer started", String(err));
			this.set({ error: `Neither WebGPU nor WebGL2 is available here: ${String(err)}` });
			return;
		}
		this.starting = false;
		logStep("Renderer started", view.backend);
		// Taken back while it started.
		if (run !== this.mounted || this.els !== els) {
			view.destroy();
			return;
		}
		view.setLighting(this.lit((this.place ?? place).lighting));
		this.showOverlay(view);
		view.setOutline(this.options.outlineWidth, this.options.hideBehind, this.palette.edge);
		view.setGlassHides(this.options.glassHides);
		view.setPostEffects(this.options.postEffects);
		view.setQuality(this.viewQualityFor(this.level(), this.pixelRatio()));
		view.setTextureDetail(TEXTURE_STEPS[this.options.textureResolution ?? "full"]);
		view.setRender(this.withSavings(this.state.render));
		this.view = view;
		// The terrain's blocks into the new view, or asked for where none were.
		if (this.host) this.showTerrain(this.host);
		this.terrain.reshow();
		// A new view starts at the render scale: its canvas was made at it.
		this.motion.reset();
		// A new view: the depth path this device kept, or measured afresh.
		this.depthAfresh();
		this.applyLampMode();
		// Something the view waited for is ready (a pipeline, a texture, a mesh,
		// a refill's next share): draw again. Counted as "Redrawn", not "Pipelines
		// ready": on the A15's start it read 1171, mostly assets arriving (6 Dec
		// 2026). WebGPU logs "Pipelines ready" itself, once its set is built.
		this.readyAt = performance.now();
		view.onRedraw = () => {
			this.readyAt = performance.now();
			if (startOpen()) logStep("Redrawn", String(++this.redrawsLogged), true);
			this.redraw();
		};
		this.set({
			backend: view.backend,
			fellBack,
			error: null,
			antialiasModes: view.antialiasModes(),
		});
		// An SSREffect is said by the renderer there now is: see lightingNotes.
		const summary = this.state.summary;
		const lit = (this.place ?? place).lighting;
		if (summary && lit.post.ssr)
			this.set({ summary: { ...summary, notes: this.lightingNotes(lit, view.backend) } });
		if (this.place !== place) view.setScene(this.place ?? place);
		this.state.tiling?.placeDrawn();
		this.sketchShown = false;
		this.showSketch(view);
		if (this.sketchStays) this.startSketch();
		// One asked for before there was a view is agreed to first, as any.
		if (this.shapesOut) this.agreed(() => this.startShapes());
		else if (this.state.shaping) this.state.shaping.placeDrawn();
		this.shapesSeen?.placeDrawn();
		void this.recoverShapes();
		this.tally.begin();
		// The view's shaders first, then the place's assets: compiled while 122
		// assets decoded, an A12X iPad froze at 72 of them on a start after an
		// update (canary.259, 6 Dec 2026; the author's idea to keep them apart).
		// A start with the shaders kept waits a moment; a slow build as long as
		// it goes on, and a stuck one SHADERS_FIRST_MS from its last progress.
		const built = view.pipelinesReady();
		void this.shaderWatch.follow(
			built,
			() => view.shadersNow?.() ?? { made: null, of: null, share: null },
			() => this.view === view,
		);
		const assetsFor = this.place ?? place;
		const loadAssets = () => {
			if (this.view !== view) return;
			logStep("Assets loading");
			this.loadLooks(view, assetsFor);
			this.loadImages(view, assetsFor);
			this.loadSky(view, assetsFor.lighting);
			this.loadSunImage(view, assetsFor.lighting);
			this.loadMeshes(view, assetsFor);
			this.loadUnions(view, assetsFor);
		};
		this.assetsAsked =
			view.backend === "WebGPU"
				? shadersFirst(built, () => this.readyAt, SHADERS_FIRST_MS).then(loadAssets)
				: Promise.resolve(loadAssets());
		logStep("Scene given to the view");
		this.firstFrameLog = true;
		if (this.els?.watchOnly) (this.canvas as HTMLCanvasElement).style.pointerEvents = "none";
		else this.attach(this.canvas as HTMLCanvasElement);
		this.refreshSelection();
		this.isolatedDrawn(false);
		this.fit();
		if (this.frameSized) this.frameIsolated(false);
		this.frameSized = false;
		this.shadersAfterStart(view);
		this.tileWaiting();
	}

	/**
	 * After a start: the shaders noted against what the browser last saw, and,
	 * where they are not yet built for every level, built in the background a
	 * few seconds on, as Settings' "Build every shader" asks.
	 */
	private shadersAfterStart(view: ViewRenderer): void {
		if (view.backend !== "WebGPU" || !view.warmShaders) return;
		const fingerprint = shaderFingerprint();
		noteShaders(fingerprint);
		if (this.options.buildShaders === false || !autoBuildWanted()) return;
		if (readShaderRecord()?.built === fingerprint) return;
		this.warmAhead = true;
		logStep("Shader build waiting", "starts 4 s after the view");
		setTimeout(() => {
			if (this.view === view && !this.state.profiling) void this.buildShaders();
			else {
				this.warmAhead = false;
				endStart("Shader build not run", "the view changed or a profile ran");
			}
		}, 4000);
	}

	private warming = false;
	/** The start log: the first frame after a start is still to be noted. */
	private firstFrameLog = false;
	/** The start log: the shaders' background build is still to come, and the start waits for it. */
	private warmAhead = false;
	/** The start log: redraws the view has asked for, this start (see onRedraw). */
	private redrawsLogged = 0;

	/**
	 * The shaders for every quality level built ahead, for this place: so
	 * Automatic, a level chosen or a sweep waits for none. Progress goes to
	 * Settings (reportShaders).
	 */
	async buildShaders(): Promise<void> {
		const view = this.view;
		if (!view) {
			reportShaders({ state: "no-view" });
			return;
		}
		if (!view.warmShaders) {
			reportShaders({ state: "webgl2" });
			return;
		}
		if (this.warming) return;
		this.warming = true;
		logStep("Shader build started");
		const from = performance.now();
		const sets = [
			...Array.from({ length: TOP_LEVEL }, (_, i) => this.levelFeatures(qualityLevel(i + 1))),
			this.state.render.features,
		];
		try {
			const pipelines = await view.warmShaders(sets, (done, of) => {
				logStep("Shader build", `${done} of ${of}`, true);
				reportShaders({ state: "building", done, of });
			});
			const ms = performance.now() - from;
			markShadersBuilt(shaderFingerprint(), ms, pipelines);
			reportShaders({ state: "built", ms, of: pipelines });
			endStart("Shader build finished", `${pipelines} pipelines in ${Math.round(ms)} ms`);
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			reportShaders({ state: "failed", message });
			endStart("Shader build failed", message);
		} finally {
			this.warming = false;
			this.warmAhead = false;
		}
	}

	/** The view made again: another renderer, or another number of samples a pixel. */
	private async restartView(): Promise<void> {
		const old = this.view;
		const step = this.trailAt.step;
		this.trailNote(step, undefined, undefined, "view destroyed");
		old?.destroy();
		this.view = null;
		// The old device let go before the next is asked for, so the two are
		// never held at once (a profile builds the view about ten times, and an
		// iPad's page was closed for its memory); a second at most.
		// Held as starting meanwhile, so nothing else starts one.
		if (old?.gone) {
			this.starting = true;
			await Promise.race([old.gone(), new Promise((r) => setTimeout(r, 1000))]).catch(() => {});
			this.starting = false;
		}
		this.canvas?.remove();
		this.pivotMark?.remove();
		this.pivotMark = null;
		this.sweepMark?.remove();
		this.sweepMark = null;
		this.canvas = null;
		if (this.trail) this.trail = { ...this.trail, views: this.trail.views + 1 };
		this.trailNote(step, undefined, undefined, "old device gone, new view starting");
		await this.start();
		this.trailNote(step, undefined, undefined, "view started, assets loading");
	}

	/**
	 * Once a view built again has the place's assets on the GPU, as far as they
	 * come in ten seconds, and the pipelines for its switches.
	 */
	/** The view's assets in, then its pipelines: false where they were not ready in time (see pipelinesWithin). */
	private async viewSettled(): Promise<boolean> {
		// Not before the assets are asked for: until then none is pending.
		await this.assetsAsked;
		const from = performance.now();
		while (performance.now() - from < 10000) {
			const a = this.state.assets;
			if (this.view && (a === null || assetsPending(a) <= 0)) break;
			await new Promise((r) => setTimeout(r, 200));
		}
		this.trailNote(this.trailAt.step, undefined, undefined, "assets in, pipelines building");
		const ready = await this.pipelinesWithin();
		this.trailNote(this.trailAt.step, undefined, undefined, "pipelines ready");
		await this.gridFilled();
		return ready;
	}

	/**
	 * Frames drawn until the light grid is filled where it is read, for no
	 * longer than GRID_SETTLE_MS: its costlier cascades fill a budget a frame
	 * (planLightGrid), and a profile or A/B timed meanwhile measures the
	 * light worked out at each pixel past the finer ones.
	 */
	private async gridFilled(): Promise<void> {
		const from = performance.now();
		while (this.view?.lightGridFilling?.() && performance.now() - from < GRID_SETTLE_MS)
			await this.waitedFrames(10, 2000);
	}

	/**
	 * The view's pipelines for its switches, waited for no longer than
	 * SETTLE_LIMIT_MS: false where they were not ready by then, and what is
	 * measured is drawn with the one for every switch. A profile or a
	 * benchmark goes on rather than waiting on a shader a browser never
	 * finishes (an iPad's profile stopped at Antialiasing FXAA, 26 Nov 2026).
	 */
	private async pipelinesWithin(): Promise<boolean> {
		const view = this.view;
		if (!view) return true;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const late = new Promise<false>((r) => {
			timer = setTimeout(() => r(false), SETTLE_LIMIT_MS);
		});
		try {
			return await Promise.race([view.pipelinesReady().then(() => true as const), late]);
		} finally {
			clearTimeout(timer);
		}
	}

	/** A share of the canvas's pixels, below 1 only while a profile measures resolution. */
	private resolutionScale = 1;

	/**
	 * Canvas pixels to a CSS pixel: the screen's, two at most, by Settings'
	 * render scale -- Automatic is less on a touch screen -- and by a profile's
	 * resolution while it measures.
	 */
	// -- quality levels: see quality.ts -------------------------------------------------

	/** Settings' Quality as last applied. */
	private qualitySetting: number | "auto" = TOP_LEVEL;
	/** Automatic's steps; null at a level chosen by hand. */
	private auto: AutoQuality | null = null;
	/** Automatic has had its first level from the device. */
	private classed = false;

	private level(): QualityLevel {
		return qualityLevel(this.state.quality.level);
	}

	/** The GPU's name, asked for once. */
	private gpuSeen: string | null = null;

	/**
	 * A quality level's switches on this device. Occlusion culling is off at
	 * every level (renderFeatures' optIn): the depth pass it needs cost an iPad
	 * Mini 0.7 to 2.6 ms at every Benchmark 3 station and saved nothing at any
	 * (22 Nov 2026), and was slower at 37 of 40 stations on an RTX 40 (a
	 * developer's A/B, 25 Nov). It can still be turned on by hand.
	 */
	private levelFeatures(q: QualityLevel): RenderFeatures {
		return onThisDevice(q.features);
	}

	/**
	 * A quality level's view settings, with Settings' Bloom resolution over
	 * the level's own: Full finds and blurs the glow at the view's size and
	 * half; Half finds it at half; Quarter blurs it at a quarter as well.
	 */
	private viewQualityFor(q: QualityLevel, ratio: number): ViewQuality {
		// Every level given the view comes through here: the terrain's detail with it.
		this.terrain.setDetail(terrainAtLevel(q.level));
		const level = { ...viewQuality(q, ratio), ...this.screenHigh() };
		const set = (() => {
			switch (this.options.bloomResolution) {
				case "full":
					return { ...level, glowHalf: false, glowCoarse: false };
				case "half":
					return { ...level, glowHalf: true, glowCoarse: false };
				case "quarter":
					return { ...level, glowHalf: true, glowCoarse: true };
				default:
					return level;
			}
		})();
		// Dynamic optimization's bloom savings: fewer pixels than set, never more.
		const saving = this.savingsNow().bloom;
		if (saving === "quarter") return { ...set, glowHalf: true, glowCoarse: true };
		if (saving === "half") return { ...set, glowHalf: true };
		return set;
	}

	/**
	 * The screen's own pixels down the view, whatever the render scale: the
	 * glow is as many of them wide (ViewQuality.screenHigh). None before the
	 * view has a size.
	 */
	private screenHigh(): { screenHigh?: number } {
		const down = this.els?.holder.clientHeight ?? 0;
		return down > 0 ? { screenHigh: Math.round(down * (devicePixelRatio || 1)) } : {};
	}

	/** The sun's shadow maps' side: Settings', or the quality level's. */
	private shadowMapFor(q: QualityLevel): number {
		const size = this.options.shadowMapSize;
		if (size !== undefined && size !== "auto") return size;
		// Automatic, where the GPU shares 4 GB or less: at most 1024 a side, a
		// quarter of the texels drawn and kept (DEPTH32F, up to four layers).
		return lowMemory() ? Math.min(q.shadowMap, LOW_MEMORY_SHADOW_MAP) : q.shadowMap;
	}

	/** Antialiasing: Settings', or the quality level's. */
	private antialiasMode(): AntialiasMode {
		if (this.options.antialias !== undefined) return this.options.antialias;
		const mode = this.level().antialias;
		// SMAA is three passes over the frame: FXAA's one where every pixel counts.
		return lighterDefaults() && mode === "smaa" ? "fxaa" : mode;
	}

	/**
	 * A quality level chosen, or Automatic: its switches replace the Rendering
	 * panel's, even where they were changed by hand, as choosing a preset does.
	 */
	chooseQuality(quality: number | "auto"): void {
		this.qualitySetting = quality;
		if (quality === "auto") {
			// The device is read once, as the view is first made; after that Automatic starts where it is.
			const started = this.classed || this.view !== null;
			this.classed = started;
			this.auto = new AutoQuality(started ? this.state.quality.level : TOP_LEVEL);
			this.levelDone = this.toLevel(this.auto.level, true);
		} else {
			this.auto = null;
			this.levelDone = this.toLevel(qualityLevel(quality).level, true);
		}
	}

	/** The last level chosen, done once the view draws at it: see chooseQuality. */
	private levelDone: Promise<void> = Promise.resolve();

	/**
	 * Draws at `level`; `reset`, with its switches in the Rendering panel.
	 * Done once the view is drawing at it, made again where it had to be.
	 */
	/**
	 * One level of the profile's quality sweep, as toLevel left the view: its
	 * frame, its stages waited for one at a time, and what it set.
	 */
	private async timeLevel(n: number): Promise<LevelRow> {
		const timed = await this.timeWaited(`Level ${n}`, 20);
		const view = this.view!;
		const frames: StageFrame[] = [];
		const gpuFrames: StageFrame[] = [];
		view.setProfiling(
			(each) => frames.push(each),
			(each) => gpuFrames.push(each),
		);
		await this.waitedFrames(20, PROFILE_BUDGET);
		view.setProfiling(null);
		await view.settled();
		await new Promise((r) => setTimeout(r, 50));
		const q = qualityLevel(n);
		const features = this.state.render.features;
		const below = n > 1 ? this.levelFeatures(qualityLevel(n - 1)) : null;
		const facts = view.deviceFacts();
		const stats = view.stats();
		return {
			...timed,
			level: n,
			canvas: { ...this.drawn },
			antialias: antialiasInfo(view.antialias).label,
			shadowMap: view.shadowMap,
			reach: q.reach,
			blobs: q.blobWidth !== null,
			distance: q.distance,
			glow: !features.neonGlow && !features.lavaHalo ? "off" : facts.glowHalf ? "half" : "full",
			adds: FEATURES.filter((i) => this.levelFeatures(q)[i.key] && below && !below[i.key]).map(
				(i) => i.label,
			),
			stages: stageRows(frames),
			stageTotal: stagesTotal(frames),
			gpu: stageRows(gpuFrames),
			gpuTotal: stagesTotal(gpuFrames),
			draws: stats.draws,
			instances: stats.instances,
			triangles: stats.triangles,
		};
	}

	/**
	 * The camera moved as each control moves it, a frame at a time at 60 a
	 * second, from where it is, and put back after each: its frames, stages,
	 * and what was drawn again.
	 */
	/**
	 * `n` frames drawn with the GPU kept busy: the next always queued behind
	 * the one it is drawing, two in flight. A GPU that sets its own clock by
	 * how hard it is worked (Apple's) then works at full speed, and its timers
	 * time the work rather than the clock: drawn one at a time and waited for,
	 * an iPad Mini's scenes of 1 and of 100 lights both took about 18.8 ms,
	 * and an empty one 7.7 ms in one pass and 13.8 in the next (Benchmark 1,
	 * 22 Nov 2026). Answers the time between frames finishing.
	 */
	private async busyFrames(
		n: number,
		before?: (frame: number) => void,
		after?: () => void,
		budget = Number.POSITIVE_INFINITY,
		/** Each frame's time to Dynamic and Dynamic optimization, as the frame loop gives them. */
		adapt = false,
	): Promise<number[]> {
		const view = this.view;
		if (!view) return [];
		const done: number[] = [];
		const inFlight: Promise<void>[] = [];
		const from = performance.now();
		for (let i = 0; i < n; i++) {
			if (this.view !== view) break;
			if (i >= PROFILE_FEWEST && performance.now() - from > budget) break;
			before?.(i);
			this.drawOnce(performance.now());
			// A fast move's smaller frame is no sign of room: see redraw.
			const lowered = this.motion.low;
			after?.();
			inFlight.push(
				view.finished().then(() => {
					const at = performance.now();
					const last = done.at(-1);
					done.push(at);
					if (adapt && !lowered && last !== undefined) this.dynamicFrame(at, at - last, true);
				}),
			);
			if (inFlight.length >= 2) await inFlight.shift();
		}
		await Promise.all(inFlight);
		return done.slice(1).map((t, i) => t - done[i]);
	}

	/** The GPU kept busy for `ms` first, so it is at the clock full work gives it. */
	private async warmBusy(ms: number): Promise<void> {
		const until = performance.now() + ms;
		while (performance.now() < until && this.view) await this.busyFrames(10);
	}

	/**
	 * What a frame costs with the GPU kept busy: the time between frames, the
	 * GPU's own time for one (its timers, where it has them) and the page's.
	 */
	private async timeBusy(label: string, n: number): Promise<Timed> {
		await this.pipelinesWithin();
		await this.warmBusy(500);
		const view = this.view;
		const gpu: number[] = [];
		const cpu: number[] = [];
		const effects: number[] = [];
		const culling: number[] = [];
		const fx: Record<keyof EffectSteps, number[]> = { step: [], sort: [], quads: [], upload: [] };
		view?.setProfiling(null, (f) => gpu.push(Object.values(f).reduce((a, b) => a + (b ?? 0), 0)));
		const intervals = await this.busyFrames(n, undefined, () => {
			const s = this.view?.stats();
			if (!s) return;
			cpu.push(s.cpu);
			if (s.cpuSteps) {
				effects.push(s.cpuSteps.effects);
				culling.push(s.cpuSteps.culling);
				const parts = s.cpuSteps.fx;
				if (parts) for (const k of Object.keys(fx) as (keyof EffectSteps)[]) fx[k].push(parts[k]);
			}
		});
		// The last frames' stamps are read back after they finish.
		await view?.settled();
		await new Promise((r) => setTimeout(r, 50));
		view?.setProfiling(null);
		// Each the middle of many rounded times (see steady): `median` here is that, not a median.
		return {
			label,
			...spread(intervals),
			median: steady(intervals),
			...(gpu.length >= Math.min(5, n) ? { gpuMs: steady(gpu) } : {}),
			...(cpu.length > 0 ? { cpuMs: steady(cpu) } : {}),
			...(effects.length > 0
				? {
						cpuSteps: {
							effects: steady(effects),
							culling: steady(culling),
							...(fx.step.length > 0
								? {
										fx: {
											step: steady(fx.step),
											sort: steady(fx.sort),
											quads: steady(fx.quads),
											upload: steady(fx.upload),
										},
									}
								: {}),
						},
					}
				: {}),
		};
	}

	/**
	 * A profile's resolution rows: 100%, 50% and 25% of the pixels, then the
	 * render scale's size again before anything else is timed. Setting the
	 * scale back without the size left every later row of a profile without
	 * view rebuilds at 25% (canary.314 and before): its moving rows with Lower
	 * resolution while moving off, and its memory, read a quarter of the
	 * pixels, so the same rows with it on, at full size, looked three times
	 * as slow.
	 */
	private async timeResolutions(phase: (name: string) => void): Promise<Timed[]> {
		const resolution: Timed[] = [];
		try {
			for (const scale of [1, 0.5, 0.25]) {
				phase(`Resolution ${Math.round(scale * 100)}%`);
				this.resolutionScale = Math.sqrt(scale);
				this.fit();
				const { width: w, height: h } = this.drawn;
				resolution.push(await this.timeWaited(`${Math.round(scale * 100)}% (${w}×${h})`, 30));
			}
		} finally {
			this.resolutionScale = 1;
			this.fit();
		}
		return resolution;
	}

	private async timeMoving(
		phase: (name: string) => void,
		only?: readonly string[],
		busy = false,
		/** A Smoothness run: paced by the display, nothing timed but the frames shown. */
		shown = false,
	): Promise<MovingRow[]> {
		// Each motion by the clock, not by the frame: a drag of 720 px a second
		// (12 a frame at 60), for MOVING_MS, so every device takes the same
		// path at the same speed. By the frame, a GPU drawing 280 a second spun
		// the camera four times as fast as an iPad's 60 and was done in 0.2 s.
		const forward = (dt: number) => {
			const b = this.back();
			const d = BASE_SPEED * this.state.speed * 0.9 * dt;
			for (let a = 0; a < 3; a++) this.cam.target[a] -= b[a] * d;
		};
		const motions: [string, (dt: number) => void][] = [
			["Orbit drag", (dt) => this.orbit(720 * dt, 0)],
			["Pan drag", (dt) => this.pan(720 * dt, 0)],
			["Pinch zoom", (dt) => this.zoom(0.985 ** (60 * dt))],
			["Look stick", (dt) => this.look(0.7 * LOOK_RATE * dt, 0)],
			["Move stick", forward],
		];
		const from = { ...this.cam, target: [...this.cam.target] };
		const rows: MovingRow[] = [];
		// From the render scale's size, whatever was timed before.
		this.fitTargets();
		for (const [label, step] of motions) {
			if (only && !only.includes(label)) continue;
			phase(label);
			const view = this.view;
			if (!view) break;
			const frames: StageFrame[] = [];
			const gpuFrames: StageFrame[] = [];
			const was = view.redraws?.() ?? null;
			// Stage by stage only where the GPU's timers say it: without them
			// (WebGL2) each stage is waited for, six waits a frame, which made
			// the motion it timed several times slower than it is.
			// The sun's maps on their own cadence, as in use (cadence true).
			if (!shown && view.deviceFacts().timers)
				view.setProfiling(
					(each) => frames.push(each),
					(each) => gpuFrames.push(each),
					true,
				);
			if (busy) {
				await this.warmBusy(300);
				// Two frames in flight cross the waited stages' sums: kept to the GPU's own.
				view.setProfiling(stagesOnly(view), (each) => gpuFrames.push(each), true);
			}
			// The page's own time drawing each frame, as the view counts it.
			const cpu: number[] = [];
			let last = performance.now();
			const byClock = () => {
				const now = performance.now();
				// A stall (a tab hidden) is not a leap along the path.
				step(Math.min(0.1, (now - last) / 1000));
				last = now;
			};
			// Dynamic or Dynamic optimization: they settle along the path first,
			// as they would in use, and go on adapting while it is timed.
			// Settled by frames kept in flight whatever the measure: a GPU with no
			// timers (WebGL2's, a Chromebook's) measures waiting for each frame,
			// and with no settling Dynamic stayed at Native through every station.
			const adapting =
				this.options.renderScale === "dynamic" || this.options.dynamicOptimization === true;
			// Lower resolution while moving, on: taken along the path as in use,
			// from the render scale, and the share of frames drawn smaller kept.
			const measured = this.options.motionResolution === true;
			this.motionMeasured = measured;
			this.motionToFull();
			if (adapting) await this.busyFrames(MOVING_MOST, byClock, undefined, DYNAMIC_SETTLE_MS, true);
			this.motionTally = { frames: 0, lowered: 0 };
			const shownRun = shown ? await this.shownFrameGaps(MOVING_MS, byClock) : null;
			const times = shownRun
				? shownRun.gaps
				: busy
					? await this.busyFrames(MOVING_MOST, byClock, undefined, MOVING_MS, adapting)
					: await this.waitedFrames(MOVING_MOST, MOVING_MS, byClock, () =>
							cpu.push(view.stats().cpu),
						);
			const tally = this.motionTally;
			this.motionMeasured = false;
			this.motionToFull();
			await view.settled();
			await new Promise((r) => setTimeout(r, 50));
			view.setProfiling(null);
			const now = view.redraws?.() ?? null;
			rows.push({
				label,
				...spread(times),
				...(busy ? { median: steady(times) } : {}),
				...(shownRun ? { shown: shownWithSlowest(shownRun, this.shownRefresh ?? undefined) } : {}),
				frames: times.length,
				stages: stageRows(frames),
				gpu: stageRows(gpuFrames, busy ? steady : undefined),
				gpuTotal: stagesTotal(gpuFrames, busy ? steady : undefined),
				...(cpu.length > 0 ? { cpu: spread(cpu) } : {}),
				...(measured
					? { lowered: { scale: MOTION_SCALE, share: tally.lowered / Math.max(1, tally.frames) } }
					: {}),
				redrawn:
					was && now
						? {
								probeFaces: now.probeFaces - was.probeFaces,
								nearMaps: now.nearMaps - was.nearMaps,
								sunMaps: now.sunMaps - was.sunMaps,
							}
						: null,
			});
			Object.assign(this.cam, { ...from, target: [...from.target] });
			this.redraw();
		}
		return rows;
	}

	// -- the benchmark: see benchmark/stations.ts ------------------------------------

	/** Drawing stopped while another view is measured: the editor's own, during a benchmark. */
	private suspended = false;

	setSuspended(on: boolean, release = false): void {
		this.suspended = on;
		if (on && release && this.view) {
			// The GPU's memory back for what runs meanwhile: a benchmark's own view
			// beside a large place's ran an iPad short, WebGPU did not start for
			// it, and the tab crashed (24 Nov 2026). The place, its selection and
			// its downloaded assets stay here; the view is built again after.
			this.released = true;
			this.view.destroy();
			this.view = null;
			this.canvas?.remove();
			this.pivotMark?.remove();
			this.pivotMark = null;
			this.canvas = null;
		}
		if (!on) {
			if (this.released) {
				this.released = false;
				void this.start();
				return;
			}
			this.redraw();
		}
	}

	/** Whether the view was let go while suspended, to be built again after. */
	private released = false;

	/** Once the view is made, its assets are in and its pipelines built. False if it never is. */
	async whenReady(): Promise<boolean> {
		const from = performance.now();
		while (!this.view || this.starting) {
			if (this.state.error) return false;
			// Waited for as long as it is under way: after an update a tablet's
			// browser compiles every shader afresh, which took an iPad past the
			// 20 seconds this once allowed (23 Nov 2026). Twenty seconds only
			// for a start that has not begun, and three minutes at most.
			const waited = performance.now() - from;
			if ((!this.starting && waited > 20000) || waited > 180000) return false;
			await new Promise((r) => setTimeout(r, 100));
		}
		await this.viewSettled();
		return true;
	}

	/**
	 * Done once there is a picture of the place to see: the view is there and
	 * has the shaders its first frame is drawn with, or after `most`
	 * milliseconds, as a picture without some of it is better than none.
	 */
	async firstPicture(most = 12_000): Promise<void> {
		const until = performance.now() + most;
		while ((!this.view || this.starting) && !this.state.error && performance.now() < until)
			await new Promise((r) => setTimeout(r, 30));
		const late = new Promise((r) => setTimeout(r, Math.max(0, until - performance.now())));
		await Promise.race([this.view?.pipelinesReady(), late]);
		await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
	}

	/** The camera where a station's pose puts it: at `eye`, looking at `at`. */
	private pose(eye: readonly number[], at: readonly number[]): void {
		const d = eye.map((v, a) => v - at[a]);
		const dist = Math.max(1e-3, Math.hypot(d[0], d[1], d[2]));
		this.cam.target = [...at];
		this.cam.dist = dist;
		this.cam.pitch = Math.asin(d[1] / dist);
		this.cam.yaw = Math.atan2(d[0], d[2]);
	}

	/**
	 * Roswaal Benchmark: each station's place drawn and measured, at the view's
	 * level as set, or at every level from 1 to 21. Still frames waited for,
	 * the GPU's stages, and an orbit (each control's motion, for the Moving
	 * station). Automatic's steps are held while it runs. Partial when
	 * `cancelled` says stop.
	 *
	 * A Current settings run ends with the stations of Roswaal's own effects,
	 * where it is given them: measured where the effects are drawn, at the
	 * run's level or the first that draws them, and named with why where
	 * they are not (see effectGate.ts).
	 */
	async runBenchmark(run: {
		stations: readonly Station[];
		/** The stations of Roswaal's own effects, each with its `effect`: stations.ts's EFFECT_STATIONS. */
		effects?: { version: number; stations: readonly Station[] };
		kind: BenchmarkKind;
		/** 2: a second pass over each level's stations, still frames again: the device warm. */
		passes?: 1 | 2;
		/** "busy": frames timed with the GPU kept busy (Benchmark 2); "waited", one at a time (Benchmark 1). */
		measure?: "waited" | "busy";
		/** The render switches to draw with: the editor's, where it has a view. */
		features?: RenderFeatures;
		/**
		 * An A/B run's switch: each station's still frame measured with it on,
		 * off, on and off again, back to back, so warming falls on both alike.
		 */
		ab?: FeatureKey;
		benchmark: number;
		seed: number;
		onProgress: (progress: BenchmarkProgress) => void;
		cancelled: () => boolean;
	}): Promise<BenchmarkResult | null> {
		if (!this.view || this.state.profiling) return null;
		const options = this.options;
		const auto = this.auto;
		this.auto = null;
		const startLevel = this.state.quality.level;
		// A Full sweep: each level at Native, as the level leaves the render
		// scale alone, then each render scale at the level the view was at.
		const sweep = run.kind === "sweep" && !run.ab;
		const levels: { want: number | null; pixels: boolean }[] = sweep
			? [
					...Array.from({ length: TOP_LEVEL }, (_, i) => ({ want: i + 1, pixels: false })),
					{ want: startLevel, pixels: true },
				]
			: [{ want: null, pixels: run.kind === "pixels" && !run.ab }];
		const passes = run.ab || run.kind === "pixels" ? 1 : (run.passes ?? 1);
		// Smoothness: frames paced by the display, what reached the screen, nothing on the GPU timed.
		const shown = run.kind === "smooth";
		// Busy (two frames in flight) only where the GPU's own timers say what a
		// frame took: without them (WebGL2) each frame is waited for, as
		// nothing else says when the GPU is done (see WebGl2View.finished).
		const busy = run.measure === "busy" && !shown && this.view.deviceFacts().timers;
		this.quietTimers = shown;
		// Whether the browser holds the page at 30 Hz (Low Power Mode), nothing drawn: marked on the result.
		const paceBefore = await this.idleGaps(CAP_LOOK_GAPS);
		// The display's own refresh, nothing drawn, for the frames a Smoothness
		// run's stations miss: taken from their own gaps, a run of late frames
		// set it, and the late frames read as on time.
		this.shownRefresh = shown ? await this.idleRefresh() : null;
		const renderWas = this.state.render;
		const base = run.features ?? renderWas.features;
		if (run.features) this.setRender({ ...renderWas, features: run.features });
		const switchedOff = FEATURES.filter((f) => !featureOn(base, f.key)).map((f) => f.label);
		const timeStill = (label: string) =>
			shown ? this.timeShown(label) : busy ? this.timeBusy(label, 60) : this.timeWaited(label, 60);
		const variants = run.stations.reduce((n, s) => n + s.variants.length, 0) * passes;
		// The effects' stations: a Current settings run's alone, as a sweep's
		// levels, an A/B's switch and a render scale are not what they ask.
		const effects = run.kind === "current" && !run.ab ? run.effects : undefined;
		const prefs = readPreferences();
		const effectsLevel = (effects?.stations ?? []).reduce(
			(most, s) => (s.effect ? effectLevel(s.effect, most) : most),
			startLevel,
		);
		const whyNot = (station: Station) =>
			station.effect
				? effectNotDrawn(station.effect, {
						roswaalObjects: prefs.roswaalObjects,
						sketchbookEffect: prefs.sketchbookEffect,
						backend: this.view?.backend ?? null,
						level: effectsLevel,
						// A level gone up to is drawn with its own switches, as a sweep's are.
						features:
							effectsLevel === startLevel ? base : this.levelFeatures(qualityLevel(effectsLevel)),
					})
				: "no effect of Roswaal's";
		const effectsDrawn = (effects?.stations ?? []).filter((s) => whyNot(s) === null);
		const steps =
			levels.length * variants + effectsDrawn.reduce((n, s) => n + s.variants.length, 0);
		const facts = this.view.deviceFacts();
		const result: BenchmarkResult = {
			benchmark: run.benchmark,
			seed: run.seed,
			kind: run.kind,
			...(passes > 1 ? { passes } : {}),
			...(shown ? { measure: "shown" as const } : busy ? { measure: "busy" as const } : {}),
			...(switchedOff.length > 0 ? { switchedOff } : {}),
			settings: {
				...benchmarkSettings(options),
				// What Automatic measured and chose, which a run draws with too.
				...(this.view.setDepthPath ? { "Depth path, measured": this.depthText() } : {}),
				...(this.view.depthKind ? { Depth: this.view.depthKind() } : {}),
			},
			...(run.ab
				? {
						ab: { feature: run.ab, label: FEATURES.find((f) => f.key === run.ab)?.label ?? run.ab },
					}
				: {}),
			release: RELEASES[0]?.version ?? "",
			date: new Date().toISOString(),
			renderer: this.view.backend,
			...(this.state.fellBack ? { fellBack: this.fellBackWhy ?? "no reason given" } : {}),
			gpu: facts.gpu,
			gpuTimers: facts.timers,
			pixelRatio: devicePixelRatio || 1,
			userAgent: navigator.userAgent,
			levels: [],
		};
		let done = 0;
		let lastFrame = Number.NaN;
		// The GPU's errors, put to what was being drawn before they were seen:
		// those from before the run too, as a view builds some shaders once.
		let errorsSeen = 0;
		let drawing = "Before the benchmark";
		const noteErrors = () => {
			const all = this.view?.gpuErrors?.() ?? [];
			for (const message of all.slice(errorsSeen))
				(result.gpuErrors ??= []).push({ at: drawing, message });
			errorsSeen = all.length;
		};
		const report = (level: string, station: Station | null, variant: string, phase: string) => {
			noteErrors();
			drawing = `${level}${station ? ` · ${station.n} ${station.name}${variant ? ` · ${variant}` : ""}` : ""} · ${phase}`;
			this.set({ profiling: { phase, done, of: steps } });
			run.onProgress({
				level,
				station: station ? `${station.n} ${station.name}${variant ? ` · ${variant}` : ""}` : "",
				phase,
				done,
				of: steps,
				frameMs: lastFrame,
			});
		};
		/** A variant's place in the view at its station's pose, and its first frames drawn. */
		const stand = async (label: string, station: Station, variant: StationVariant) => {
			report(label, station, variant.label, "Building");
			this.setPlace(await variant.place());
			this.pose(station.pose.eye, station.pose.at);
			await this.viewSettled();
			report(label, station, variant.label, "Settling");
			await this.waitedFrames(10, 2000);
			if (variant.settleMs) {
				const until = performance.now() + variant.settleMs;
				while (performance.now() < until && !run.cancelled()) await this.waitedFrames(1, 1000);
			}
		};
		/** The variant standing in the view measured: still frames, the GPU's stages, and its motion. Null with the view gone. */
		const measure = async (
			label: string,
			station: Station,
			variant: StationVariant,
		): Promise<BenchmarkStationResult | null> => {
			// Dynamic starts each station afresh: Native, no savings taken.
			this.resetDynamic();
			report(label, station, variant.label, "Still");
			const still = await timeStill(station.name);
			lastFrame = still.median;
			report(label, station, variant.label, "Stages");
			if (!this.view) return null;
			const gpuFrames = shown ? [] : await this.stageFrames(busy);
			report(label, station, variant.label, station.allMotions ? "Each control's motion" : "Orbit");
			const moving = await this.timeMoving(
				(name) => report(label, station, variant.label, name),
				station.allMotions ? undefined : ["Orbit drag"],
				busy,
				shown,
			);
			return {
				n: station.n,
				id: station.id,
				name: station.name,
				variant: variant.label,
				still,
				gpu: stageRows(gpuFrames, busy ? steady : undefined),
				gpuTotal: stagesTotal(gpuFrames, busy ? steady : undefined),
				moving,
				counts: this.benchCounts(),
			};
		};
		beginStart("Benchmark", `${run.stations.length} stations`);
		try {
			for (const { want, pixels } of levels) {
				if (run.cancelled()) break;
				if (want !== null) {
					this.options = { ...options, antialias: undefined, renderScale: "native" };
					const made: ViewRenderer | null = this.view;
					await this.toLevel(want, true);
					if (this.view !== made) await this.viewSettled();
				}
				const level = this.state.quality.level;
				const label =
					want === null
						? `Level ${level}${auto ? " (Automatic's)" : ""}`
						: `Level ${level}${pixels ? ", each render scale" : ""}`;
				const rows: BenchmarkStationResult[] = [];
				for (const station of run.stations)
					for (const variant of station.variants) {
						if (run.cancelled()) break;
						await stand(label, station, variant);
						if (pixels) {
							rows.push(
								await this.pixelCost(station, variant.label, busy, timeStill, run.cancelled, (p) =>
									report(label, station, variant.label, p),
								),
							);
							lastFrame = rows[rows.length - 1].still.median;
							done++;
							continue;
						}
						if (run.ab) {
							const on: Timed[] = [];
							const off: Timed[] = [];
							for (const turn of [true, false, true, false]) {
								if (run.cancelled()) break;
								this.setRender({
									...this.state.render,
									features: { ...base, [run.ab]: turn },
								});
								await this.viewSettled();
								await this.waitedFrames(10, 2000);
								// No time beside it while it measures: the last was the switch's other way.
								lastFrame = Number.NaN;
								report(
									label,
									station,
									variant.label,
									turn ? "Measuring, switch on" : "Measuring, switch off",
								);
								const timed = await timeStill(station.name);
								(turn ? on : off).push(timed);
								lastFrame = timed.median;
								report(label, station, variant.label, turn ? "Switch on" : "Switch off");
							}
							this.setRender({ ...this.state.render, features: base });
							if (on.length === 2 && off.length === 2)
								rows.push({
									n: station.n,
									id: station.id,
									name: station.name,
									variant: variant.label,
									still: on[0],
									ab: { on, off },
									gpu: [],
									gpuTotal: { median: Number.NaN, p95: Number.NaN },
									moving: [],
									counts: this.benchCounts(),
								});
							done++;
							continue;
						}
						const row = await measure(label, station, variant);
						if (!row) break;
						rows.push(row);
						done++;
					}
				// Again, still frames only, after the whole first pass: what changed
				// between them is mostly the device warming: said as the warm pass.
				if (passes > 1 && !pixels) {
					let i = 0;
					for (const station of run.stations)
						for (const variant of station.variants) {
							const row = rows[i++];
							if (run.cancelled() || !row) break;
							report(label, station, variant.label, "Again");
							this.setPlace(await variant.place());
							this.pose(station.pose.eye, station.pose.at);
							await this.viewSettled();
							await this.waitedFrames(10, 2000);
							if (variant.settleMs) {
								const until = performance.now() + variant.settleMs;
								while (performance.now() < until && !run.cancelled())
									await this.waitedFrames(1, 1000);
							}
							row.repeat = await timeStill(station.name);
							done++;
						}
				}
				result.levels.push({
					label,
					level,
					canvas: { ...this.drawn },
					antialias: this.view ? antialiasInfo(this.view.antialias).label : "",
					stations: rows,
					...(sweep && pixels ? { pixels: true as const } : {}),
				});
			}
			if (effects && !run.cancelled()) {
				// Up to the first level that draws them, where the run's is below:
				// with that level's own switches, and the place without the effect
				// measured there too, so the two are a like for like.
				if (effectsDrawn.length > 0 && effectsLevel !== startLevel) {
					const made: ViewRenderer | null = this.view;
					await this.toLevel(effectsLevel, true);
					if (this.view !== made) await this.viewSettled();
				}
				// Asked again: a view built again for the level may be WebGL2's, where
				// WebGPU did not start a second time.
				const drawn = effectsDrawn.filter((s) => whyNot(s) === null);
				const level = this.state.quality.level;
				const label =
					level === startLevel
						? `Level ${level}${auto ? " (Automatic's)" : ""}`
						: `Level ${level} (the run's is Level ${startLevel})`;
				const rows: BenchmarkStationResult[] = [];
				for (const station of drawn)
					for (const variant of station.variants) {
						if (run.cancelled()) break;
						await stand(label, station, variant);
						const row = await measure(label, station, variant);
						if (!row) break;
						rows.push(row);
						done++;
					}
				const section: BenchmarkEffectsResult = {
					version: effects.version,
					label,
					level,
					canvas: { ...this.drawn },
					antialias: this.view ? antialiasInfo(this.view.antialias).label : "",
					stations: rows,
					notDrawn: effects.stations
						.filter((s) => !drawn.includes(s))
						.map((s) => ({ n: s.n, id: s.id, name: s.name, why: whyNot(s) ?? "" })),
				};
				result.effects = section;
			}
		} finally {
			endStart(run.cancelled() ? "Benchmark stopped" : "Benchmark finished");
			this.quietTimers = false;
			this.set({ profiling: null });
			this.view?.setProbe(null);
			this.options = options;
			this.auto = auto;
			if (levels.some((l) => l.pixels) || sweep) this.fit();
			if (this.state.render.features !== renderWas.features) this.setRender(renderWas);
			// A sweep's last level, or the one the effects' stations went up to.
			if (this.state.quality.level !== startLevel) await this.toLevel(startLevel, false);
		}
		// And after, nothing drawn: Low Power Mode may have come on as it ran.
		const paceAfter = run.cancelled() ? [] : await this.idleGaps(CAP_LOOK_GAPS);
		if (cappedGaps(paceBefore, this.pace.fastest) || cappedGaps(paceAfter, this.pace.fastest))
			result.browserCap = 30;
		noteErrors();
		// A frame refused: which of the shaders built lately did not compile,
		// asked now, with nothing drawing, as the error itself does not say.
		if (result.gpuErrors?.length) {
			const times = this.view?.gpuErrorTimes?.();
			for (const e of result.gpuErrors) {
				const n = times?.get(e.message) ?? 1;
				if (n > 1) e.times = n;
			}
			for (const message of (await this.view?.shaderErrors?.()) ?? [])
				result.gpuErrors.push({ at: "Shaders built before it", message });
		}
		if (run.cancelled()) result.cancelled = true;
		return result;
	}

	/** The place's meshes, unions and images not in the view now. */
	private assetGaps(): AssetGaps {
		return {
			meshes: this.tally.gap("mesh:"),
			unions: this.tally.gap("union:"),
			images: this.tally.gap("image:"),
		};
	}

	/** What the view draws now, for a benchmark station's row. */
	private benchCounts(): BenchmarkStationResult["counts"] {
		const stats = this.view?.stats();
		const gaps = this.assetGaps();
		const missing = gaps.meshes.missing + gaps.unions.missing + gaps.images.missing;
		return {
			draws: stats?.draws ?? 0,
			instances: stats?.instances ?? 0,
			triangles: stats?.triangles ?? 0,
			particles: stats?.particles ?? 0,
			beams: stats?.beams ?? 0,
			...(missing > 0 ? { assets: gaps } : {}),
			...(stats?.memory ? { memory: stats.memory } : {}),
			...(this.dynamicState() ? { dynamic: this.dynamicState()! } : {}),
		};
	}

	/** The GPU's stages for 30 frames, as the benchmark times them. */
	private async stageFrames(busy: boolean): Promise<StageFrame[]> {
		const view = this.view;
		if (!view) return [];
		const gpuFrames: StageFrame[] = [];
		view.setProfiling(stagesOnly(view), (each) => gpuFrames.push(each));
		if (busy) await this.busyFrames(30);
		else await this.waitedFrames(30, PROFILE_BUDGET);
		await view.settled();
		await new Promise((r) => setTimeout(r, 50));
		view.setProfiling(null);
		return gpuFrames;
	}

	/**
	 * A Pixel cost run's station: its still frame at each of PIXEL_SCALES the
	 * screen has (a 1x screen stops at 100%), shaded and as the parts' depth
	 * alone, with the GPU's stages, so the time a pixel adds can be fitted
	 * apart from what a frame costs however few it has (see pixelFit).
	 */
	private async pixelCost(
		station: Station,
		variant: string,
		busy: boolean,
		timeStill: (label: string) => Promise<Timed>,
		cancelled: () => boolean,
		phase: (name: string) => void,
	): Promise<BenchmarkStationResult> {
		const native = Math.min(2, devicePixelRatio || 1);
		const asked = this.options;
		const points: PixelPoint[] = [];
		const sizes = new Set<string>();
		try {
			for (const want of PIXEL_SCALES) {
				if (cancelled() || !this.view) break;
				const scale = Math.min(native, want);
				this.options = { ...asked, renderScale: scale };
				this.fit();
				const { width, height } = this.drawn;
				if (sizes.has(`${width}x${height}`)) continue;
				sizes.add(`${width}x${height}`);
				await this.waitedFrames(10, 2000);
				phase(`${Math.round(scale * 100)}%, shaded`);
				const still = await timeStill(station.name);
				const gpuFrames = await this.stageFrames(busy);
				let depthOnly: Timed | undefined;
				if (this.view?.setProbe("depth")) {
					phase(`${Math.round(scale * 100)}%, depth only`);
					await this.waitedFrames(3, 1000);
					depthOnly = await timeStill(station.name);
					this.view?.setProbe(null);
				}
				points.push({
					scale,
					width,
					height,
					still,
					...(depthOnly ? { depthOnly } : {}),
					gpu: stageRows(gpuFrames, busy ? steady : undefined),
					gpuTotal: stagesTotal(gpuFrames, busy ? steady : undefined),
				});
			}
		} finally {
			this.view?.setProbe(null);
			this.options = asked;
			this.fit();
		}
		const top = points[points.length - 1];
		return {
			n: station.n,
			id: station.id,
			name: station.name,
			variant,
			still: top?.still ?? { label: station.name, median: Number.NaN, p95: Number.NaN },
			gpu: top?.gpu ?? [],
			gpuTotal: top?.gpuTotal ?? { median: Number.NaN, p95: Number.NaN },
			moving: [],
			counts: this.benchCounts(),
			pixels: points,
		};
	}

	private async toLevel(level: number, reset: boolean): Promise<void> {
		const q = qualityLevel(level);
		this.set({ quality: { level: q.level, auto: this.auto !== null } });
		if (reset)
			this.setRender({
				...this.state.render,
				preset: levelPreset(q.level),
				features: this.levelFeatures(q),
			});
		const view = this.view;
		if (!view) return;
		// The level's antialiasing and shadow map size, in place where they can
		// be: a view built again sends every asset to the GPU once more.
		const aa = this.antialiasMode();
		if (view.antialias !== aa && !view.setAntialias(aa)) {
			await this.restartView();
			return;
		}
		view.setShadowMap(this.shadowMapFor(q));
		view.setQuality(this.viewQualityFor(q, this.pixelRatio()));
		// Light objects, ambient lighting and reflections, as the level's Automatic is.
		this.applyLampMode();
		this.fit();
		this.redraw();
	}

	/**
	 * One frame for Automatic: what it cost the GPU where the browser times
	 * it, otherwise how long it took, in a run of frames. It waits while a
	 * profile runs and while the switches are not the level's own.
	 */
	private autoStep(
		run: boolean,
		interval: number,
		gpu: { shadows: number; scene: number; post: number } | null | undefined,
	): void {
		const auto = this.auto;
		// Nor a screenshot's frames: their size is not the view's.
		if (!auto || this.state.profiling || this.starting || this.stillShot) return;
		// A fast move's smaller frame is cheaper for its pixels, not a sign of room.
		if (this.motion.low) return;
		// Dynamic moves first: the level only once it is at either end of its steps.
		if (this.options.renderScale === "dynamic" && !this.dynamic.atEnd()) return;
		// And Dynamic optimization's savings before the level.
		if (this.options.dynamicOptimization && this.savings.taken > 0 && !this.savings.full()) return;
		const render = this.state.render;
		if (presetLevel(render.preset) !== auto.level) return;
		if (changedFrom(render.features, this.levelFeatures(this.level())).length > 0) return;
		const gpuMs = gpu ? gpu.shadows + gpu.scene + gpu.post : Number.NaN;
		const ms = !run ? 0 : Number.isFinite(gpuMs) && gpuMs > 0 ? gpuMs : this.paced(interval);
		const was = auto.level;
		const now = performance.now();
		const next = auto.frame(ms, now, this.stillBuilding());
		if (next !== null) void this.toLevel(next, true);
		// Settled on, or come down to: one climbed to is only tried until it has lasted.
		if (next !== null ? next < was : auto.settled(now)) this.keepAuto(auto);
	}

	/** Whose level Automatic keeps; null for a view that is not a project's own. */
	private get levelOf(): LevelOf | null {
		const { placeFile: file, placeProject: root } = this;
		if (!file || this.looksOnly || this.modelFile) return null;
		return { root, file, renderer: this.options.renderer === "webgl2" ? "webgl2" : "webgpu" };
	}
	/** The place Automatic's level is of, and what was kept of it last. */
	private levelFor = "";
	private levelKept = "";
	private keepAuto({ level, slow }: AutoQuality): void {
		const of = this.levelOf;
		const said = of ? JSON.stringify([of, level, slow]) : "";
		if (!of || said === this.levelKept) return;
		this.levelKept = said;
		keepLevel(of, { level, slow });
	}
	/** Another place in the view: Automatic goes to what was kept for that one. */
	private autoAfresh(): void {
		const of = this.levelOf;
		const is = `${this.placeProject}|${this.placeFile}`;
		if (!this.auto || !this.classed || !of || is === this.levelFor) return;
		this.levelFor = is;
		const was = this.auto.level;
		const kept = keptLevel(of);
		this.auto = new AutoQuality(kept?.level ?? was, kept?.slow);
		if (this.auto.level !== was) void this.toLevel(this.auto.level, true);
	}

	/** The place is still loading, or shaders are being built for it: its frames are slow at any level. */
	private stillBuilding(): boolean {
		const shaders = this.view?.shadersNow?.();
		if (this.warming || this.state.shaders || (shaders?.of ?? 0) > (shaders?.made ?? 0))
			return true;
		return assetsPending(this.tally.progress) > 0;
	}

	/** A frame's time for Automatic where the GPU is not timed: see autoTime. */
	private paced(interval: number): number {
		// A cost from a view since replaced, or long ago, is none.
		const fresh = performance.now() - this.workAt < 500;
		return autoTime(interval, this.pace.held, fresh ? this.workMs : Number.NaN);
	}

	/**
	 * Canvas pixels to a CSS pixel: the render scale's share of the page's
	 * pixels, never past the screen's own (at most 2, as a phone's 3 costs
	 * more than it shows).
	 */
	private pixelRatio(): number {
		const native = Math.min(2, devicePixelRatio || 1);
		const setting = this.options.renderScale ?? "native";
		if (setting === "dynamic") return native * this.dynamic.share() * this.resolutionScale;
		return Math.min(native, setting === "native" ? native : setting) * this.resolutionScale;
	}

	/** The size the place is drawn at: the canvas's, unless it is upscaled. */
	private drawn = { width: 0, height: 0 };
	private upKey = "";

	/** Canvas pixels to a CSS pixel as the place is drawn now: the render scale's, less a fast move's drop. */
	private drawRatio(): number {
		return this.pixelRatio() * (this.motion.low ? MOTION_SCALE : 1);
	}

	private fit(): void {
		this.fitTargets();
		this.redraw();
	}

	/**
	 * The canvas and the size the place is drawn at, as the render scale,
	 * upscaling and a fast move say. `motion`: only a fast move's drop
	 * changed, so the canvas, the quality and the upscaling stay as they
	 * are, and the view goes to the other size (resize's `keep`): down, it
	 * keeps the full size's targets; back up, it takes them up again and
	 * gives the smaller ones back.
	 */
	private fitTargets(motion = false): void {
		const { view, canvas, els } = this;
		if (!view || !canvas || !els) return;
		const base = this.pixelRatio();
		const dpr = this.drawRatio();
		const across = els.holder.clientWidth;
		const down = els.holder.clientHeight;
		// A screenshot's size while one is taken (captureScreenshot): the canvas
		// itself that size, nothing upscaled into it. A video's (armRecording):
		// the place drawn that size into the video's own canvas, and this one
		// left the size the view is.
		const rec = this.shotSize ? null : this.recSize;
		const shot = this.shotSize ?? rec;
		const w = shot?.width ?? Math.max(1, Math.round(across * dpr));
		const h = shot?.height ?? Math.max(1, Math.round(down * dpr));
		// Upscaled: the canvas the screen's own pixels, the place drawn at w x h into it.
		const native = Math.min(2, devicePixelRatio || 1);
		// Dynamic's steps are gathered back up to the screen's pixels while still.
		const asked = this.options.upscale ?? "off";
		const mode = asked === "off" && this.options.renderScale === "dynamic" ? "still" : asked;
		const upscales = !shot && mode !== "off" && !!view.setUpscale && base < native - 1e-3;
		// Lower resolution while moving, on: the canvas stays the render scale's
		// size and is always the upscaler's output, so going down and back up
		// changes only the size drawn. Each frame is stretched (or sharpened,
		// Always), nothing gathered: no history kept for it.
		const lowers = !shot && this.options.motionResolution === true && !!view.setUpscale;
		const out =
			upscales || lowers
				? {
						width: Math.max(1, Math.round(across * (upscales ? native : base))),
						height: Math.max(1, Math.round(down * (upscales ? native : base))),
					}
				: null;
		const upMode: UpscaleMode = upscales
			? mode
			: out
				? asked === "always"
					? "always"
					: "still"
				: "off";
		const cw = rec ? Math.max(1, Math.round(across * dpr)) : (out?.width ?? w);
		const ch = rec ? Math.max(1, Math.round(down * dpr)) : (out?.height ?? h);
		const upKey = out ? `${upMode} ${cw}x${ch} ${upscales}` : "";
		if (
			this.drawn.width === w &&
			this.drawn.height === h &&
			canvas.width === cw &&
			canvas.height === ch &&
			this.upKey === upKey
		)
			return;
		if (motion && canvas.width === cw && canvas.height === ch && this.upKey === upKey) {
			view.resize(w, h, true);
			this.drawn = { width: w, height: h };
			return;
		}
		canvas.width = cw;
		canvas.height = ch;
		// The glow sized for the screen at this scale: see ViewQuality.glowCoarse.
		// The render scale's, never a fast move's: the drop is a moment's, and
		// another quality would make the glow's targets again each way.
		view.setQuality(this.viewQualityFor(this.level(), shot && down > 0 ? h / down : base));
		view.resize(w, h);
		// Another size: the depth path as this device's, or measured afresh.
		this.depthAfresh();
		this.applyLampMode();
		view.setUpscale?.(out, upMode, upscales);
		this.drawn = { width: w, height: h };
		this.upKey = upKey;
	}

	/** Draws at the next frame, once however many things asked. */
	/** The frame asked for is only the view's own animation's: see redraw. */
	private stillNext = false;
	/** The display's refresh, seen from the frames drawn: see pacing.ts. */
	private refresh = new RefreshMeter();
	/** Render scale Dynamic's step: see dynamicScale.ts. */
	private dynamic = new DynamicScale();
	/** Lower resolution while moving: see motionScale.ts. */
	private motion = new MotionDrop();
	/** The check that brings the view back up once the camera has stopped, with no frame to do it. */
	private motionTimer: ReturnType<typeof setTimeout> | null = null;
	/** A profile's moving row measuring the drop, as in use: see timeMoving. */
	private motionMeasured = false;
	/** That row's frames, and those of them drawn smaller. */
	private motionTally = { frames: 0, lowered: 0 };

	/**
	 * Whether a fast move may draw smaller now: the setting on, a renderer
	 * that upscales with its passes built, and no measurement under way
	 * unless it is measuring this. A profile, benchmark, A/B or soak times
	 * the view at its render scale; its moving rows take the drop as in use
	 * while the setting is on, and say how much of it they took.
	 */
	private motionAllowed(): boolean {
		const view = this.view;
		if (this.options.motionResolution !== true || !view?.setUpscale) return false;
		// A screenshot is its own size throughout, and a video.
		if (this.shotSize || this.recSize) return false;
		if (this.state.profiling !== null && !this.motionMeasured) return false;
		return view.upscaleReady?.() === true;
	}

	/** At the render scale again, now, with nothing remembered of the camera's speed. */
	private motionToFull(): void {
		const low = this.motion.low;
		this.motion.reset();
		if (low) this.fitTargets(true);
	}

	/** This frame's camera into the drop: drawn smaller, or back up, before the frame is drawn. */
	private motionStep(now: number): void {
		if (!this.motionAllowed()) {
			this.motionToFull();
			return;
		}
		if (this.motion.frame(now, this.camera())) this.fitTargets(true);
		if (this.motion.low) this.motionRelease();
	}

	/**
	 * Up again once the hold runs out though no frame is drawn: a drag let go
	 * of stops the frames with the view still smaller. Checked every hold
	 * while it is down; a frame still moving fast puts it off.
	 */
	private motionRelease(): void {
		if (this.motionTimer !== null) return;
		this.motionTimer = setTimeout(() => {
			this.motionTimer = null;
			if (!this.motion.low) return;
			if (this.motion.due(performance.now())) {
				this.fitTargets(true);
				this.redraw();
			} else this.motionRelease();
		}, MOTION_HOLD_MS);
	}

	/** Dynamic optimization's savings: see dynamicScale.ts. Only those that can help here are waited on. */
	private savings = (() => {
		const savings = new DynamicSavings();
		savings.setApplies((saving) => this.savingApplies(saving));
		return savings;
	})();
	/** Whether each place drawn has anything glowing, found once: see sceneGlows. */
	private glowsIn = new WeakMap<object, boolean>();

	/**
	 * Whether a saving can change anything in this place as it is drawn:
	 * light objects' with some there and their switches on; the sky's with
	 * its shadows on (the half-size sky is theirs); bloom's with Neon or
	 * CrackedLava glowing, as a BloomEffect only shapes their glow.
	 */
	private savingApplies(saving: DynamicSaving): boolean {
		const features = this.state.render.features;
		const place = this.place;
		switch (saving) {
			case "fullResLamps":
			case "lampsQuarter":
				return (
					(place?.lights?.length ?? 0) > 0 &&
					(featureOn(features, "pointLights") ||
						featureOn(features, "spotLights") ||
						featureOn(features, "surfaceLights"))
				);
			case "skyHalf":
				return featureOn(features, "skyShadows");
			case "bloomHalf":
			case "bloomQuarter": {
				if (!place || !(featureOn(features, "neonGlow") || featureOn(features, "lavaHalo")))
					return false;
				let glows = this.glowsIn.get(place);
				if (glows === undefined) {
					glows = sceneGlows(place);
					this.glowsIn.set(place, glows);
				}
				return glows;
			}
		}
	}
	/** Automatic's depth path, measured in use once a device, then kept: see depthChoice.ts. */
	private depth = new DepthChoice();
	/** The same, for still frames: see WebGpuView.stillDepthPath. */
	private stillDepth = new DepthChoice();

	/** The view's depth paths as measured: the moving one for still frames too until theirs is. */
	private applyDepthPaths(): void {
		const set = this.depthSet();
		if (set) {
			this.view?.setDepthPath?.(set, set);
			return;
		}
		const moving = this.depth.chosen ?? "auto";
		this.view?.setDepthPath?.(moving, this.stillDepth.chosen ?? moving);
	}

	/** The view's light objects as the setting, the switch, Dynamic optimization and the measurement say. */
	private applyLampMode(): void {
		this.view?.setLampMode?.(this.lampModeNow());
		this.view?.setSkyMode?.(this.skyModeNow());
		this.view?.setSunMode?.(this.options.sunShadowResolution ?? "full");
		// A touch screen's Automatic, and a computer's with 4 GB or less: the
		// grids rather than every pixel's own lookups. A Chromebook's HD 400 is
		// bound by what each pixel costs (Dec 2026); see lighterDefaults.
		const lean = touchScreen() || lighterDefaults();
		// Where they are Automatic, as the quality level says past Studio's: see levels.ts.
		const level = this.state.quality.level;
		this.view?.setLightGrid?.(lightGridCell(this.options.lightGrid, lean, level));
		this.view?.setAmbientGrid?.(ambientGrid(this.options.ambientLighting, lean, level));
		this.view?.setSkyReach?.(skyLightReach(this.options.skyReach, level));
		this.view?.setParticleHalf?.(this.options.particleResolution === "half");
		this.view?.setParticleAuto?.(this.options.particleResolution === "auto");
		this.view?.setReflectionGrid?.(reflectionGrid(this.options.reflectionUpdates, lean, level));
	}

	/** The sky's share as drawn now: Settings', or half where Dynamic optimization has taken that, never more pixels. */
	private skyModeNow(): "full" | "half" | "quarter" {
		const set = this.options.skyResolution ?? "full";
		return set === "full" && this.savingsNow().sky === "half" ? "half" : set;
	}

	/** How light objects are drawn now: Settings', the switch's, less Dynamic optimization's savings. */
	private lampModeNow(): LampMode {
		const features = this.withSavings(this.state.render).features;
		const mode = lampMode(this.options.lampResolution, features.fullResLamps);
		return this.savingsNow().lamps === "quarter" ? "quarter" : mode;
	}

	/** What Dynamic optimization's savings come to now; none while it is off. */
	private savingsNow(): ReturnType<typeof savingsCome> {
		return savingsCome(this.options.dynamicOptimization ? this.savings.off() : []);
	}

	/** This device's name for keeping its depth path: its renderer and GPU. */
	private deviceKey(): string | null {
		const view = this.view;
		return view ? `${view.backend} ${view.deviceFacts().gpu}` : null;
	}

	/**
	 * The depth path afresh, for another place, size, view or profile: the one
	 * this device measured before, kept; or none, to be measured as the view
	 * moves (full until then), then kept.
	 */
	private depthAfresh(): void {
		this.depth.reset();
		this.stillDepth.reset();
		const key = this.deviceKey();
		const version = RELEASES[0]?.version ?? "";
		const kept = key && this.view?.setDepthPath ? keptDepth(key, undefined, version) : null;
		const keptStill =
			key && this.view?.setDepthPath ? keptDepth(`${key} still`, undefined, version) : null;
		if (kept) this.depth.keep(kept);
		if (keptStill) this.stillDepth.keep(keptStill);
		this.applyDepthPaths();
	}

	/** Settings' Depth path where it is Full or Lean; null where Automatic measures. */
	private depthSet(): "full" | "lean" | null {
		const set = this.options.depthPath;
		return set === "full" || set === "lean" ? set : null;
	}

	/** What Automatic measured for each depth path, for a report. */
	private depthText(): string {
		const set = this.depthSet();
		if (set) return `set to ${set}, moving and still`;
		const moving = this.depth.chosen ?? "full (not yet measured)";
		const still = this.stillDepth.chosen ?? "as moving (not yet measured)";
		return `${moving} moving, ${still} still`;
	}

	/** Dynamic and Dynamic optimization back to the start: Native, no savings taken. */
	private resetDynamic(): void {
		const was = this.dynamic.step !== 0 || this.savings.taken !== 0;
		this.dynamic.reset();
		this.savings.reset();
		if (!was) return;
		this.applySavings();
		this.fit();
	}

	/** The savings as they stand, given to the view: its switches, light objects' and bloom's resolutions. */
	private applySavings(): void {
		this.view?.setRender(this.withSavings(this.state.render));
		this.view?.setQuality(this.viewQualityFor(this.level(), this.pixelRatio()));
		this.applyLampMode();
	}

	/**
	 * What costs most at this view: each switch that is on, turned off alone,
	 * and what the frame saves without it; the three that save most. Quicker
	 * than a profile: a dozen frames for each, waited for, and nothing else.
	 */
	async costlyHere(): Promise<
		{ key: keyof RenderFeatures; label: string; saves: number }[] | null
	> {
		if (!this.view || this.state.profiling) return null;
		const render = this.state.render;
		const on = FEATURES.filter((f) => featureOn(render.features, f.key));
		this.set({ profiling: { phase: "As set", done: 0, of: on.length + 1 } });
		const rows: { key: keyof RenderFeatures; label: string; saves: number }[] = [];
		let frame = 0;
		try {
			const asSet = await this.timeWaited("As set", 12);
			frame = asSet.median;
			for (const [i, info] of on.entries()) {
				this.set({ profiling: { phase: `Without ${info.label}`, done: i + 1, of: on.length + 1 } });
				this.setRender({ ...render, features: { ...render.features, [info.key]: false } });
				const timed = await this.timeWaited(info.label, 12);
				rows.push({ key: info.key, label: info.label, saves: asSet.median - timed.median });
			}
		} finally {
			this.setRender(render);
			this.set({ profiling: null });
		}
		return (
			rows
				// Above the frames' own spread: 0.2 ms, and a twentieth of the frame.
				.filter((row) => row.saves > Math.max(0.2, frame * 0.05))
				.sort((a, b) => b.saves - a.saves)
				.slice(0, 3)
		);
	}

	/** The pixel probe armed, so a tap on the view probes; or put away, with what it found. */
	armProbe(on: boolean): void {
		this.set({ probe: { armed: on, result: on ? this.state.probe.result : null } });
		this.showOverlay();
		this.redraw();
	}

	/** What is at a point on the view, in client pixels: the probe's answer, and its mark there. */
	private probeHere(clientX: number, clientY: number): void {
		const canvas = this.canvas;
		const place = this.place;
		if (!canvas || !place) return;
		const box = canvas.getBoundingClientRect();
		if (!this.onPicture(clientX - box.left, clientY - box.top, box)) return;
		const found = probeAt(
			place,
			this.eye(),
			this.rayAt(clientX - box.left, clientY - box.top, box),
			place.lighting?.sun ?? [0, 1, 0],
		);
		const result = found ? { ...found, ...this.rowName(found.row) } : null;
		this.set({ probe: { armed: true, result } });
		this.showOverlay();
		this.redraw();
	}

	/** The probe's mark: a cross on the face it found, and its normal, sized to how far away it is. */
	private probeLines(): number[] {
		const found = this.state.probe.result;
		if (!found) return [];
		const lines = new Lines(this.palette.probe);
		const n = found.normal;
		const a = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
		const u = [a[1] * n[2] - a[2] * n[1], a[2] * n[0] - a[0] * n[2], a[0] * n[1] - a[1] * n[0]];
		const ul = Math.hypot(u[0], u[1], u[2]) || 1;
		const t = u.map((x) => x / ul);
		const b = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]];
		const s = Math.max(0.15, found.distance * 0.02);
		const at = (v: number[], k: number) => found.point.map((p, i) => p + v[i] * k);
		lines.line(at(t, -s), at(t, s));
		lines.line(at(b, -s), at(b, s));
		lines.line(found.point, at(n, s * 2));
		return lines.out;
	}

	/**
	 * What Automatic measured and chose in this place, for the Rendering
	 * panel's Inspect tab: the renderer, the level, the depth path, light
	 * objects' resolution and Dynamic, with the times behind them.
	 */
	automaticChoices(): AutomaticChoices {
		const key = this.deviceKey();
		return {
			backend: this.view?.backend ?? null,
			fellBackWhy: this.fellBackWhy,
			quality: this.state.quality,
			depth: this.view?.setDepthPath
				? {
						chosen: this.depth.chosen,
						averages: this.depth.averages(),
						kept: !!key && keptDepth(key, undefined, RELEASES[0]?.version ?? "") !== null,
						still: {
							chosen: this.stillDepth.chosen,
							averages: this.stillDepth.averages(),
							kept:
								!!key && keptDepth(`${key} still`, undefined, RELEASES[0]?.version ?? "") !== null,
						},
					}
				: null,
			lamps: {
				lights: this.place?.lights?.length ?? 0,
				mode: this.lampModeNow(),
			},
			dynamic: this.dynamicState(),
			lighter: lighterDefaults(),
		};
	}

	/** Where Dynamic and Dynamic optimization stand, for a benchmark station's report; null with both off. */
	private dynamicState(): { share: number; savings: string[] } | null {
		const scale = this.options.renderScale === "dynamic";
		const optimizing = this.options.dynamicOptimization === true;
		if (!scale && !optimizing) return null;
		return {
			share: scale ? this.dynamic.share() : 1,
			savings: optimizing ? [...this.savings.off()] : [],
		};
	}

	/** The render settings as the view draws them: less the savings Dynamic optimization has taken. */
	private withSavings(chosen: RenderSettings): RenderSettings {
		// A measurement (a profile, a benchmark, an A/B, a soak, Costly here) is of
		// the finished picture, whatever view is chosen: one taken with the
		// Lighting heatmap left up measured the heatmap (the author, 7 Dec 2026).
		// The chosen view stays in the state and comes back when it ends (set).
		const render =
			this.state.profiling !== null && chosen.mode !== "lit"
				? { ...chosen, mode: "lit" as const }
				: chosen;
		const off = (this.options.dynamicOptimization ? this.savings.off() : []).filter(isFeatureKey);
		if (off.length === 0) return render;
		return {
			...render,
			features: { ...render.features, ...Object.fromEntries(off.map((k) => [k, false])) },
		};
	}

	/**
	 * A moving frame's time for Dynamic optimization and Dynamic's render
	 * scale, against the time a frame has. The savings go first; the scale
	 * goes down only once they are all taken, and they are given back only
	 * once it is back at the screen's own pixels.
	 */
	private dynamicFrame(now: number, ms: number, timed: boolean): void {
		const rate = this.options.frameRate;
		const refresh = this.refresh.period();
		const budget =
			typeof rate === "number"
				? Math.max(refresh, 1000 / rate)
				: rate === "steady"
					? refresh * this.steady.divisor
					: refresh;
		const optimizing = this.options.dynamicOptimization === true;
		if (optimizing && this.savings.frame(now, ms, budget, timed, this.dynamic.step === 0)) {
			this.applySavings();
			this.redraw();
			return;
		}
		if (this.options.renderScale !== "dynamic") return;
		if (optimizing && !this.savings.full()) return;
		if (this.dynamic.frame(now, ms, budget, timed)) this.fit();
	}

	/** When the GPU was last done with a frame: see the draw callback's timing. */
	private lastDone = 0;

	/** A frame rate's cap, keeping its average: see pacing.ts. */
	private cap = new FrameCap();
	/** Display frames let go by since the last still frame, while halved. */
	private stillSkipped = 0;
	/** Steady's halving: see pacing.ts. */
	private steady = new SteadyVsync();
	/** WebGPU's frames still with the GPU, so the display's go no faster than it: see GpuQueue. */
	private gpuQueue = new GpuQueue();
	/** Display frames let go because the GPU was two frames behind, counted for the stats overlay. */
	private behindFrames = 0;
	/** Whether frames are held at 30 Hz, and whether by the browser (Low Power Mode): see browserCap.ts. */
	private pace = new BrowserCapWatch(readDisplayPace());
	/** The display's fastest pace as last kept for this device: see keepDisplayPace. */
	private keptPace = readDisplayPace();
	/** What the last WebGPU frame cost, from its start to the GPU being done: Automatic's reading while frames are held. */
	private workMs = Number.NaN;
	private workAt = Number.NEGATIVE_INFINITY;
	/** A look at the display's pace with nothing drawn, under way, and when the last began: see lookAtPace. */
	private looking = false;
	private lookedAt = Number.NEGATIVE_INFINITY;
	/** Frames drawn since the view was made: a look at the pace stops at the next. */
	private drawnCount = 0;

	/** Whether the browser holds the view at 30 Hz, as Safari's Low Power Mode does. */
	browserCapped(): boolean {
		return this.pace.capped;
	}

	/**
	 * Once the view stops drawing, requestAnimationFrame alone for LOOK_MS,
	 * nothing drawn, at most once in LOOK_EVERY_MS: the display's pace with
	 * no frame's cost in it, so the 30 Hz hold is told from a slow GPU
	 * where the GPU is not timed (WebGL2), and is seen to end. Stops at once
	 * when a frame is drawn, whose own calls say the pace.
	 */
	private lookAtPace(): void {
		if (this.looking || typeof document === "undefined" || document.hidden) return;
		if (!this.view || this.ownFrames || this.state.profiling || this.pending) return;
		if (this.options.frameRate === "unlimited") return;
		const from = performance.now();
		if (from - this.lookedAt < LOOK_EVERY_MS) return;
		this.looking = true;
		this.lookedAt = from;
		const drawn = this.drawnCount;
		// A bound on the calls as well as the time, should the clock given stand still.
		let left = LOOK_CALLS;
		const look = (now: number) => {
			if (
				!this.view ||
				this.pending ||
				this.ownFrames ||
				document.hidden ||
				this.drawnCount !== drawn
			) {
				this.looking = false;
				return;
			}
			this.pace.offered(now, true);
			if (--left > 0 && now - from < LOOK_MS) requestAnimationFrame(look);
			else this.looking = false;
		};
		requestAnimationFrame(look);
	}

	/**
	 * The next frame: the display's, or when the rate is Unlimited, as soon as
	 * the GPU has finished the frame before last, so two are in flight at most.
	 * Not waiting let frames queue up faster than the GPU drew them, and the
	 * view lagged a third of a second behind the pointer.
	 */
	private nextFrame(run: (now: number) => void): void {
		if (this.options.frameRate !== "unlimited") {
			requestAnimationFrame(run);
			return;
		}
		this.inFlight[0].then(
			() => asap(run),
			() => asap(run),
		);
	}

	/** The GPU's work for the frame before last and the last, under Unlimited. */
	private inFlight: [Promise<void>, Promise<void>] = [Promise.resolve(), Promise.resolve()];

	/**
	 * Draws at the next frame, once however many things asked. `still`: only
	 * the view's own animation asked (still-frame TAA's average, beams), so
	 * the frame shows what the last did.
	 */
	/** A frame was asked for while none was drawn but a measurement's or a screenshot's. */
	private missed = false;
	private redraw(still = false): void {
		if (!still) this.stillNext = false;
		if (this.pending || !this.view) return;
		if (this.suspended || this.ownFrames || this.stillShot) {
			// Drawn once those are done: what asked may ask no more, as a pipeline that is ready.
			this.missed ||= !still;
			return;
		}
		this.missed = false;
		this.pending = true;
		this.stillNext = still;
		this.wantedAt = performance.now();
		const draw = (now: number) => {
			// No view, or a profile drawing its own frames (waitedFrames), or a screenshot its: not drawn.
			if (!this.view || this.ownFrames || this.stillShot) {
				this.pending = false;
				this.missed ||= !this.stillNext;
				return;
			}
			// The sticks and keys, stepped for this frame: see flyStep.
			this.flyStep();
			// The camera drags, moved once a frame to where the pointers were: see resample.ts.
			const catching = this.cameraStep?.(now) ?? false;
			// Capped, or Steady halved: not yet this frame's turn, so the next one is asked again.
			// A video's own rate where the cap is under it: its frames are the view's.
			const capped = this.options.frameRate;
			const own = this.recorder?.rate ?? null;
			const rate = own !== null && typeof capped === "number" && capped < own ? own : capped;
			// Steady measures the display's refresh from every frame it offers.
			if (rate === "steady") this.steady.offered(now);
			// And the 30 Hz hold is read from them too: Unlimited's are not the display's.
			if (rate === "unlimited") this.pace.reset();
			else this.pace.offered(now);
			// A painted view at rest waits, unless anything but its own water, cloud
			// or particles asks meanwhile: the display's next frame sees stillNext
			// gone. Asked of the display whatever the rate, as Unlimited would spin.
			const resting =
				this.stillNext && !catching && !this.recorder && this.view.restsPainted?.() === true;
			if (resting && paintRests(now, this.drawnAt)) {
				this.restHeld = true;
				requestAnimationFrame(draw);
				return;
			}
			// Held on purpose: wanted from now, so its gap is no slow frame's (autoStep).
			if (this.restHeld) this.wantedAt = now;
			this.restHeld = false;
			if (
				(typeof rate === "number" && !this.cap.allows(now, rate)) ||
				(rate === "steady" && !this.steady.allows(now))
			) {
				this.nextFrame(draw);
				return;
			}
			// The GPU two frames behind: this refresh is let go, and the next
			// asked, rather than sending a frame it cannot start. (Unlimited
			// waits for it in nextFrame.)
			if (
				rate !== "unlimited" &&
				this.view.backend === "WebGPU" &&
				this.gpuQueue.behind(this.view, now)
			) {
				this.behindFrames++;
				this.nextFrame(draw);
				return;
			}
			// Asked for by the view's own animation alone, the camera still:
			// one display frame in two, three or four, as Particle animation rate says.
			// Counted in display frames, not timed against the refresh, which
			// is measured from the frames drawn: halving them doubled it.
			const still = this.stillNext;
			// A video takes every frame: its particles move at its own rate.
			const skip =
				still && !this.recorder && !resting
					? stillSkip(this.options.stillFrames, touchScreen())
					: 0;
			if (this.stillSkipped < skip) {
				this.stillSkipped++;
				this.nextFrame(draw);
				return;
			}
			this.stillSkipped = 0;
			this.pending = false;
			const started = performance.now();
			// A still frame drawn after some went by: its gap is not the refresh's measure.
			const gap = this.refresh.drawn(now, skip === 0 && !resting);
			// Moving: drawn one after another, for the camera or the place, not a still frame.
			const moving = !still && gap < this.refresh.period() * 4;
			// WebGPU says when the GPU is done with the frame: how much room is left.
			const timed = this.view.backend === "WebGPU";
			// Drawn smaller for a fast move, or back up, before anything reads the frame's size.
			this.motionStep(now);
			// Drawn smaller for a fast move: cheaper for its pixels, not because
			// there is room, so Dynamic, Dynamic optimization, Automatic and the
			// depth path's measure leave the frame out.
			const lowered = this.motion.low;
			// Automatic's depth path, measured on moving frames and on still ones
			// apart (see depthChoice.ts): the way measured drawn for the whole
			// frame, still or not; the rest drawn as measured so far.
			const measuring =
				!lowered && timed && !!this.view.setDepthPath && !this.depthSet()
					? moving
						? this.depth.chosen === null
							? this.depth
							: null
						: this.stillDepth.chosen === null
							? this.stillDepth
							: null
					: null;
			const depthPath = measuring ? measuring.next() : null;
			// Still frames with the glow's source held between turns, as it is at rest.
			if (depthPath)
				this.view.setDepthPath?.(depthPath, depthPath, {
					measuring: measuring === this.stillDepth,
				});
			else this.applyDepthPaths();
			this.videoWants(now);
			this.drawOnce(now, true);
			this.videoFrame(now);
			if (rate === "steady" && !resting) this.steady.drawn(now, timed);
			const dynamic =
				!lowered &&
				(this.options.renderScale === "dynamic" || this.options.dynamicOptimization === true);
			const settled = timed ? this.view.settled() : null;
			if (settled) {
				const steady = this.steady;
				const wanted = rate === "steady" || (dynamic && moving) || !!depthPath;
				void settled.then(() => {
					// From the later of this frame's start and the last one's being
					// done: a frame sent while the one before was still on the GPU
					// counted that wait as its own, and Dynamic, Steady and the depth
					// path read a queued frame as nearly twice as slow (frame pacing
					// review item 4).
					const done = performance.now();
					const ms = done - Math.max(started, this.lastDone);
					this.lastDone = done;
					// What the frame cost, for the 30 Hz hold and Automatic while frames are held.
					this.workMs = ms;
					this.workAt = done;
					this.pace.worked(now, ms);
					if (!wanted) return;
					if (rate === "steady") steady.worked(ms, now);
					if (dynamic && moving) this.dynamicFrame(now, ms, true);
					if (depthPath && measuring) {
						measuring.record(depthPath, ms);
						const chosen = measuring.chosen;
						if (chosen) {
							this.applyDepthPaths();
							// Kept for this device: not measured again for every place and size.
							const key = this.deviceKey();
							if (key)
								keepDepth(
									measuring === this.depth ? key : `${key} still`,
									chosen,
									undefined,
									RELEASES[0]?.version ?? "",
								);
						}
					}
				});
			}
			if (!timed && dynamic && moving) this.dynamicFrame(now, gap, false);
			if (rate === "unlimited") this.inFlight = [this.inFlight[1], settled ?? this.view.settled()];
			else if (settled) this.gpuQueue.sent(this.view, now, settled);
			this.countFrame(now);
			const corner = performance.now();
			this.showRotation();
			this.overlayMs += performance.now() - corner;
			// The page's time for this frame, while a profile counts it: see PageTime.
			const sink = this.pageSink;
			if (sink) {
				const end = performance.now();
				const sample: PageSample = {
					callback: end - started,
					renderer: this.view.stats().cpu,
					overlays: this.overlayMs,
					before: Math.max(0, started - now),
					after: Number.NaN,
				};
				sink.push(sample);
				asap((at) => {
					sample.after = at - end;
				});
			}
			this.overlayMs = 0;
			// Beams and particles that move keep the view drawing, at the frame
			// rate's pace, until nothing moves, the Rendering panel turns them
			// off, or the tab is hidden; shown again, it carries on.
			// Not while a profile runs: its frames are timed one at a time, alone.
			if (this.view.animates() && !document.hidden && !this.state.profiling) this.redraw(true);
			// Still flying, or a drag's camera behind its pointer: the next frame, to step again.
			if (this.flying || catching) this.redraw();
			// A video being recorded: a frame every time, where a still view draws
			// none, so the file's time runs on. Still frames, so TAA's average holds.
			if (this.recorder && !document.hidden) this.redraw(true);
			// Nothing more to draw: a look at the display's pace without frames in it.
			if (!this.pending) this.lookAtPace();
		};
		this.nextFrame(draw);
	}

	/**
	 * The GPU's times only as often as they are read: every frame for a
	 * benchmark or a profile; one frame in a few for Automatic's level, which
	 * adds up time over many frames, and for a frame graph showing, which is
	 * painted four times a second. Timing every frame took an A12X from 53
	 * to 38-42 Hz in a showcase place's largest room while the Renderer
	 * tab's graph was open, 7 Dec 2026. The stats overlay is not
	 * among them: it reads what these time, and asks for no more.
	 */
	private timerModeNow(): TimerMode {
		if (this.quietTimers) return "off";
		if (this.state.profiling !== null) return "every";
		return this.auto !== null || this.frameWatchers > 0 ? "sampled" : "off";
	}

	/** One frame: the handles and gizmos where the camera is, the place, and its time in the graph. */
	private drawOnce(now: number, stepped = false): void {
		const view = this.view;
		if (!view) return;
		// A fast move's drop, where the frame's caller has not taken it already (redraw does).
		if (!stepped) this.motionStep(now);
		if (this.motionMeasured) {
			this.motionTally.frames++;
			if (this.motion.low) this.motionTally.lowered++;
		}
		const camera = this.camera();
		const overlays = performance.now();
		const { tool, pivotEdit, tiling, shaping, sketching } = this.state;
		shaping?.frame();
		sketching?.frame();
		if (sketching) for (const heard of this.overHeard) heard();
		// Tiling's too, which kept the size they had as the camera came nearer.
		const holds = tiling || shaping || sketching?.hasHandles;
		if (holds || ((showsHandles(tool) || pivotEdit) && this.selection.length > 0))
			this.drawHandles(camera.eye);
		this.followGizmos(camera.eye);
		this.overlayMs += performance.now() - overlays;
		view.setTimers?.(this.timerModeNow());
		// Its nodes are chosen by where the place's camera is, not by this one.
		if (!this.isolation) this.terrain.look(camera.eye);
		view.draw(camera, this.stillNext);
		this.stillNext = false;
		if (sketching) this.drawnAs = cameraKey(camera);
		const pivot = performance.now();
		this.drawPivot();
		if (this.alone || this.sizesMark) this.drawSizes();
		for (const heard of this.frameHeard) heard();
		this.overlayMs += performance.now() - pivot;
		this.frames.push(now);
		this.drawnCount++;
		this.recordFrame(now);
		if (this.firstFrameLog) {
			this.firstFrameLog = false;
			logStep("First frame drawn");
			// A page that freezes before this leaves its start unfinished, which the next one reports.
			setTimeout(() => {
				if (!this.warmAhead) endStart("Settled");
			}, 10_000);
		}
	}

	/**
	 * Frames drawn one at a time, each waited for until the GPU has finished
	 * it: from the start of drawing it to the end of the wait is what the frame
	 * costs, with nothing left over from the frame before. Up to `n`, fewer on
	 * a slow device, which stops after `budget` milliseconds.
	 */
	private async waitedFrames(
		n: number,
		budget: number,
		before?: (frame: number) => void,
		after?: () => void,
	): Promise<number[]> {
		const times: number[] = [];
		const from = performance.now();
		// The view's own asks for a frame (a map's share still to draw, a
		// pipeline ready) wait until these are drawn: answered as they were,
		// each sent a frame of its own between these, and a timed frame waited
		// for both. Moving rows that asked every frame timed two frames each:
		// an orbit 25 ms where the GPU and the page came to 11 (2 Dec 2026).
		this.ownFrames = true;
		try {
			for (let i = 0; i < n; i++) {
				const view = this.view;
				if (!view) break;
				before?.(i);
				const start = performance.now();
				this.drawOnce(start);
				await view.finished();
				times.push(performance.now() - start);
				after?.();
				if (times.length >= PROFILE_FEWEST && performance.now() - from > budget) break;
				// The page's turn, between frames: the progress shows, and nothing waits on this.
				await new Promise((r) => setTimeout(r, 0));
			}
		} finally {
			this.ownFrames = false;
			// Between a profile's frames none is drawn: it draws the view as it was at its end.
			if (this.missed && !this.state.profiling) this.redraw();
		}
		return times;
	}

	/** What one frame costs at whatever is set now: a few to settle, then up to `n` timed. */
	private async timeWaited(label: string, n: number, stages?: StageFrame[]): Promise<Timed> {
		// The pipelines for these switches, not the ones drawing while they compile.
		await this.pipelinesWithin();
		await this.waitedFrames(3, 400);
		await this.gridFilled();
		// The GPU's own time beside the waited one, where it has timers; the CPU's for each frame.
		const view = this.view;
		const gpu: number[] = [];
		const cpu: number[] = [];
		const effects: number[] = [];
		const culling: number[] = [];
		view?.setProfiling(null, (f) => {
			gpu.push(Object.values(f).reduce((a, b) => a + (b ?? 0), 0));
			stages?.push(f);
		});
		const sourcesWere = view?.redraws?.().glowSources;
		const placesWere = view?.redraws?.().placesHeld ?? 0;
		const halfWere = view?.redraws?.().particlesHalf;
		const times = await this.waitedFrames(n, PROFILE_BUDGET, undefined, () => {
			const s = this.view?.stats();
			if (!s) return;
			cpu.push(s.cpu);
			if (s.cpuSteps) {
				effects.push(s.cpuSteps.effects);
				culling.push(s.cpuSteps.culling);
			}
		});
		view?.setProfiling(null);
		const sourcesNow = view?.redraws?.().glowSources;
		const placesNow = view?.redraws?.().placesHeld ?? 0;
		const halfNow = view?.redraws?.().particlesHalf;
		return {
			label,
			...spread(times),
			...(halfWere !== undefined && halfNow !== undefined
				? { particlesHalf: { half: halfNow - halfWere, frames: times.length } }
				: {}),
			...(sourcesWere !== undefined && sourcesNow !== undefined
				? {
						glowSources: {
							drawn: sourcesNow - sourcesWere,
							frames: times.length,
							placesHeld: placesNow - placesWere,
						},
					}
				: {}),
			...(gpu.length >= Math.min(5, n) ? { gpuMs: spread(gpu).median } : {}),
			...(cpu.length > 0 ? { cpuMs: spread(cpu).median } : {}),
			means: {
				wall: steady(times),
				...(gpu.length >= Math.min(5, n) ? { gpu: steady(gpu) } : {}),
				...(cpu.length > 0 ? { cpu: steady(cpu) } : {}),
			},
			...(effects.length > 0
				? { cpuSteps: { effects: spread(effects).median, culling: spread(culling).median } }
				: {}),
		};
	}

	/**
	 * Frames the profile counts on screen: drawn at the display's pace, as
	 * the view is, each one's time since the last noted.
	 */
	private counting: {
		left: number;
		last: number;
		/** When the first frame was drawn, and how long it may go on past its fewest. */
		from: number;
		budget: number;
		times: number[];
		done: () => void;
	} | null = null;

	private countFrame(now: number): void {
		const c = this.counting;
		if (!c) return;
		if (c.last > 0) c.times.push(now - c.last);
		else c.from = now;
		c.last = now;
		c.left--;
		// A slow device stops at its budget, once it has enough frames to go on.
		const spent = c.times.length >= PROFILE_FEWEST && now - c.from > c.budget;
		if (c.left > 0 && !spent) this.redraw();
		else {
			this.counting = null;
			c.done();
		}
	}

	/**
	 * Draws up to `n` frames back to back, and the times between them: fewer
	 * on a slow device, which stops after `budget` milliseconds.
	 */
	private drawFrames(n: number, budget = Number.POSITIVE_INFINITY): Promise<number[]> {
		return new Promise((resolve) => {
			const c = {
				left: n + 1,
				last: 0,
				from: 0,
				budget,
				times: [] as number[],
				done: () => resolve(c.times),
			};
			this.counting = c;
			this.redraw();
			// The view closed, or stopped drawing: what was timed is what there is.
			setTimeout(() => {
				if (this.counting !== c) return;
				this.counting = null;
				resolve(c.times);
			}, 30000);
		});
	}

	/** The frame on screen, at the display's pace: a few frames to settle, then up to `n` timed. */
	private async timeFrames(label: string, n: number): Promise<Timed> {
		await this.drawFrames(4, 400);
		const samples: PageSample[] = [];
		this.pageSink = samples;
		let times: number[];
		try {
			times = await this.drawFrames(n, PROFILE_BUDGET);
			// The last frame's after, which waits for the page's next moment.
			await new Promise((r) => setTimeout(r, 20));
		} finally {
			this.pageSink = null;
		}
		const page = pageTime(samples);
		return {
			label,
			...spread(times),
			means: { wall: steady(times) },
			...(page ? { page } : {}),
		};
	}

	/**
	 * Profiles the view: the free-running frame, each stage of it with the GPU
	 * waited for at the end of each (see `profile.ts`), the Rendering panel's
	 * steps added one at a time, and the frame at a half and a quarter of the
	 * pixels. Everything changed is put back, however it ends.
	 */
	/**
	 * `rebuilds`: the antialiasing and precision sweeps, each of which builds
	 * the view again, and the quality sweep at each level's own antialiasing.
	 * Without them the view is never built again: an A12X iPad Pro's page was
	 * closed for its memory during those rebuilds on every profile it took
	 * (1 Dec 2026), and the Profiler leaves them out on touch unless asked.
	 */
	/** The view as it is, for the Profiler's A/B: see runAb. */
	private abSnapshot(): AbSnapshot {
		const q = this.state.quality;
		return {
			render: this.state.render as unknown as AbSnapshot["render"],
			options: this.options,
			quality: `${q.auto ? "Automatic, " : ""}Level ${q.level}`,
		};
	}

	/** A: the view as it is now, to measure against what it is changed to (B). */
	markAb(): void {
		this.set({ abMark: { ...this.abSnapshot(), at: new Date().toISOString() }, abChanges: [] });
	}

	forgetAb(): void {
		this.set({ abMark: null, abChanges: [] });
	}

	/** While an A/B runs, its own changes are not the developer's. */
	private abRunning = false;

	private abNoteChanges(): void {
		const mark = this.state.abMark;
		if (!mark || this.abRunning) return;
		const changes = abChanges(mark, this.abSnapshot());
		if (changes.join("\n") !== this.state.abChanges.join("\n")) this.set({ abChanges: changes });
	}

	/**
	 * One side of an A/B drawn: Settings' Graphics first, the level last
	 * (choosing one replaces the Rendering panel's switches, so they are set
	 * after it), then frames drawn for maps refilled before it is timed.
	 */
	private async abApply(side: AbSnapshot): Promise<void> {
		const options = side.options as ViewportOptions;
		if (options !== this.options) {
			// Everything but the level first: a new level returns before the rest.
			this.setOptions({ ...options, quality: this.options.quality });
			await this.waitedFrames(2, 1000);
			await this.viewSettled();
			this.setOptions(options);
			await this.levelDone;
		}
		this.setRender(side.render as unknown as RenderSettings);
		await this.viewSettled();
		await this.waitedFrames(AB_SETTLE_FRAMES, 4000);
	}

	/**
	 * The Profiler's A/B: the view as marked (A) and as it is now (B), at the
	 * camera given, in turns -- A B, then B A, and so on -- so a device
	 * warming as it runs falls on both alike (see ab.ts). The view is left as
	 * B, as it was when the run began.
	 */
	async runAb(from?: CameraPose, rounds = AB_ROUNDS): Promise<AbResult | null> {
		const mark = this.state.abMark;
		if (!this.view || !mark || this.state.profiling) return null;
		const b = this.abSnapshot();
		const a: AbSnapshot = mark;
		const changes = abChanges(a, b);
		if (changes.length === 0) return null;
		const sideOf = (snap: AbSnapshot, quality: string) => {
			const level = Number(/Level (\d+)/.exec(quality)?.[1] ?? TOP_LEVEL);
			return {
				quality,
				settings: benchmarkSettings(snap.options),
				switches: changedFrom(snap.render.features, this.levelFeatures(qualityLevel(level))).map(
					(k) =>
						`${FEATURES.find((f) => f.key === k)?.label ?? k} ${snap.render.features[k] ? "on" : "off"}`,
				),
			};
		};
		const total = rounds * 2 + 1;
		let done = 0;
		const phase = (name: string) =>
			this.set({ profiling: { phase: name, done: done++, of: total } });
		const takenAt = new Date().toISOString();
		const turns: AbTurn[] = [];
		const gpuErrors: string[] = [];
		let errorView: ViewRenderer | null = this.view;
		let errorsSeen = errorView?.gpuErrors?.().length ?? 0;
		const noteErrors = (at: string) => {
			if (this.view !== errorView) {
				errorView = this.view;
				errorsSeen = 0;
			}
			const all = errorView?.gpuErrors?.() ?? [];
			for (const message of all.slice(errorsSeen)) gpuErrors.push(`${at}: ${message}`);
			errorsSeen = all.length;
		};
		this.abRunning = true;
		let qualityA = a.quality;
		let qualityB = b.quality;
		let result: AbResult | null = null;
		try {
			phase("Going to the camera");
			if (from) this.goToPose(from);
			await this.viewSettled();
			await this.waitedFrames(10, 2000);
			const pose = this.cameraPose();
			for (let r = 0; r < rounds; r++) {
				const order: ["A" | "B", AbSnapshot][] =
					r % 2 === 0
						? [
								["A", a],
								["B", b],
							]
						: [
								["B", b],
								["A", a],
							];
				for (const [side, snap] of order) {
					const label = `Round ${r + 1} of ${rounds}, ${side}`;
					phase(label);
					await this.abApply(snap);
					const frames: StageFrame[] = [];
					const timed = await this.timeWaited(side, AB_FRAMES, frames);
					turns.push({ side, timed, stages: stageMedians(frames) });
					// The level each side drew at: Automatic's own, where it is Automatic.
					const q = this.state.quality;
					const drawn = `${q.auto ? "Automatic, " : ""}Level ${q.level}`;
					if (side === "A") qualityA = drawn;
					else qualityB = drawn;
					noteErrors(label);
				}
			}
			const view = this.view;
			if (!view) return null;
			const facts = view.deviceFacts();
			result = {
				facts: {
					version: RELEASES[0]?.version ?? "",
					renderer: view.backend,
					gpu: facts.gpu,
					gpuTimers: facts.timers,
					...(facts.astc === undefined ? {} : { astc: facts.astc }),
					...(facts.hdr32 === undefined ? {} : { hdr32: facts.hdr32 }),
					canvas: { ...this.drawn },
					camera: poseText(pose),
					pose,
					markedAt: mark.at,
					takenAt,
					userAgent: navigator.userAgent,
				},
				changes,
				a: sideOf(a, qualityA),
				b: sideOf(b, qualityB),
				rounds,
				frames: AB_FRAMES,
				turns,
				...(gpuErrors.length > 0 ? { gpuErrors } : {}),
			};
		} finally {
			// B again, as the developer left it.
			await this.abApply(b);
			this.abRunning = false;
			this.set({ profiling: null, ...(result ? { ab: result } : {}) });
		}
		return result;
	}

	/** Asked of a soak running: stop after the window it is in. */
	private soakStop = false;

	stopSoak(): void {
		this.soakStop = true;
	}

	/**
	 * The Profiler's soak: the view drawn at the camera given without a break
	 * for `minutes`, timed in windows of SOAK_FRAMES one after another, so a
	 * device that slows itself as it warms shows when (see soak.ts). The
	 * screen is kept awake where the browser lets it. Stopped, it keeps what
	 * it measured.
	 */
	async runSoak(from: CameraPose | undefined, minutes: number): Promise<SoakResult | null> {
		if (!this.view || this.state.profiling) return null;
		this.soakStop = false;
		const total = minutes * 60;
		const clockText = (sec: number) =>
			`${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
		this.set({ profiling: { phase: "Going to the camera", done: 0, of: total } });
		let lock: { release(): Promise<void> } | null = null;
		try {
			const wake = (
				navigator as Navigator & {
					wakeLock?: { request(kind: "screen"): Promise<{ release(): Promise<void> }> };
				}
			).wakeLock;
			lock = (await wake?.request("screen")) ?? null;
		} catch {
			// The screen sleeps as it is set to: the soak says to keep it on.
		}
		const takenAt = new Date().toISOString();
		const render = this.state.render;
		const startQ = this.state.quality;
		const windows: SoakWindow[] = [];
		const gpuErrors: string[] = [];
		let errorsSeen = this.view?.gpuErrors?.().length ?? 0;
		let result: SoakResult | null = null;
		let ran = 0;
		try {
			if (from) this.goToPose(from);
			await this.viewSettled();
			await this.waitedFrames(10, 2000);
			const pose = this.cameraPose();
			const start = performance.now();
			while (!this.soakStop) {
				const at = (performance.now() - start) / 1000;
				if (at >= total) break;
				this.set({
					profiling: {
						phase: `Soak ${clockText(at)} of ${clockText(total)}`,
						done: Math.floor(at),
						of: total,
					},
				});
				const frames: StageFrame[] = [];
				const timed = await this.timeWaited(clockText(at), SOAK_FRAMES, frames);
				windows.push({ at, timed, stages: stageMedians(frames), level: this.state.quality.level });
				const all = this.view?.gpuErrors?.() ?? [];
				for (const message of all.slice(errorsSeen)) gpuErrors.push(`${clockText(at)}: ${message}`);
				errorsSeen = all.length;
				ran = (performance.now() - start) / 1000;
			}
			const view = this.view;
			if (!view) return null;
			const facts = view.deviceFacts();
			result = {
				facts: {
					version: RELEASES[0]?.version ?? "",
					renderer: view.backend,
					gpu: facts.gpu,
					gpuTimers: facts.timers,
					canvas: { ...this.drawn },
					camera: poseText(pose),
					pose,
					takenAt,
					userAgent: navigator.userAgent,
					quality: `${startQ.auto ? "Automatic, " : ""}Level ${startQ.level}`,
					settings: benchmarkSettings(this.options),
					switches: changedFrom(
						render.features,
						this.levelFeatures(qualityLevel(startQ.level)),
					).map(
						(k) =>
							`${FEATURES.find((f) => f.key === k)?.label ?? k} ${render.features[k] ? "on" : "off"}`,
					),
				},
				minutes,
				ran: Math.min(ran, total),
				windows,
				...(gpuErrors.length > 0 ? { gpuErrors } : {}),
			};
		} finally {
			void lock?.release().catch(() => undefined);
			this.set({ profiling: null, ...(result ? { soak: result } : {}) });
		}
		return result;
	}

	async runProfile(from?: CameraPose, rebuilds = true): Promise<ProfileResult | null> {
		const view = this.view;
		const canvas = this.canvas;
		if (!view || !canvas || this.state.profiling) return null;
		if (from) {
			// The camera the Profiler's fields give, and the maps round it caught up, before anything is timed.
			this.set({ profiling: { phase: "Going to the camera", done: 0, of: 1 } });
			this.goToPose(from);
			await this.viewSettled();
			await this.waitedFrames(10, 2000);
			const until = performance.now() + 1500;
			while (performance.now() < until) await this.waitedFrames(1, 1000);
			this.set({ profiling: null });
		}
		const render = this.state.render;
		const options = this.options;
		const pixels = { ...this.drawn };
		// Its size on the page, before the antialiasing sweep replaces the canvas.
		const box = canvas.getBoundingClientRect();
		// Before the resolution sweep changes it: Settings' scale, as it comes to here.
		const renderScale = `${options.renderScale === "dynamic" ? "Dynamic, " : ""}${Math.round(this.pixelRatio() * 100)}% of the page's pixels (native ${Math.round(Math.min(2, devicePixelRatio || 1) * 100)}%)${this.upKey ? `, upscaled ${options.upscale === "always" ? "always" : "when still"} to ${canvas.width}×${canvas.height}` : ""}`;
		const steps = RENDER_STEPS.length;
		// The level and the camera the profile began from, for its head.
		const startQ = this.state.quality;
		const changed = changedFrom(render.features, this.levelFeatures(qualityLevel(startQ.level)));
		const startedAt = `${startQ.auto ? "Automatic, " : ""}Level ${startQ.level}${
			changed.length > 0 ? ", switches changed by hand" : ""
		}`;
		// Each switch changed from the level, on or off, and Graphics' settings: what the profile was taken with.
		const switches = changed.map(
			(k) =>
				`${FEATURES.find((f) => f.key === k)?.label ?? k} ${render.features[k] ? "on" : "off"}`,
		);
		const settings: Record<string, string> = {
			...benchmarkSettings(options),
			"View rebuilds": rebuilds ? "Measured" : "Left out: antialiasing kept as set",
			...(view.setDepthPath ? { "Depth path, measured": this.depthText() } : {}),
		};
		const pose = this.cameraPose();
		const camera = poseText(pose);
		const takenAt = new Date().toISOString();
		// The switches turned off one at a time: those of these groups that are on.
		const alone = WITHOUT_GROUPS.map((title) => ({
			title,
			features: (FEATURE_GROUPS.find((g) => g.title === title)?.features ?? []).filter(
				(info) => render.features[info.key],
			),
		}));
		const total =
			1 +
			1 +
			3 +
			1 +
			1 +
			(steps + 1) +
			3 +
			(rebuilds ? view.antialiasModes().length : 0) +
			(rebuilds && view.setDepthPath
				? view.antialiasModes().filter((m) => antialiasInfo(m).samples > 1).length
				: 0) +
			TOP_LEVEL +
			alone.reduce((n, g) => n + g.features.length, 0) +
			(view.setDepthPath ? 2 : 0) +
			(rebuilds && view.deviceFacts().half ? 2 : 0) +
			5;
		// The level drawn at, and Automatic's steps, put back after the quality sweep.
		const level = this.state.quality.level;
		const auto = this.auto;
		let done = 0;
		let phaseNow = "";
		// The GPU's errors, each put to the phase it was seen in. Each view keeps
		// its own, and the sweeps build the view again, so each is read in turn.
		// Those from before the profile too: a view builds some shaders once.
		const gpuErrors: string[] = [];
		let errorView = this.view;
		let errorsSeen = 0;
		const noteErrors = () => {
			const now = this.view;
			if (now !== errorView) {
				errorView = now;
				errorsSeen = 0;
			}
			const all = now?.gpuErrors?.() ?? [];
			for (const message of all.slice(errorsSeen))
				gpuErrors.push(`${phaseNow || "Before the profile"}: ${message}`);
			errorsSeen = all.length;
		};
		const phase = (name: string) => {
			noteErrors();
			phaseNow = name;
			this.trailNote(name, done, total);
			this.set({ profiling: { phase: name, done: done++, of: total } });
		};
		this.trail = { started: takenAt, version: RELEASES[0]?.version ?? "", views: 0, steps: [] };
		this.trailFrom = performance.now();
		this.set({ stoppedProfile: null });
		// What did not settle in time.
		const stalls: string[] = [];
		const settle = async () => {
			if (!(await this.viewSettled()))
				stalls.push(
					`${phaseNow}: the view's shaders were not ready after ${SETTLE_LIMIT_MS / 1000} s; measured as drawn`,
				);
		};
		let result: ProfileResult | null = null;
		try {
			phase("On screen");
			const baseline = await this.timeFrames("On screen", 60);
			phase("One frame");
			const frame = await this.timeWaited("One frame", 40);
			// The base: the frame with nothing drawn, the parts' depth alone, and
			// the parts shaded with every feature off.
			const baseRows: Timed[] = [];
			// Only the switches the view has on, as the steps below: upToStep turns
			// on every switch with no step, Occlusion culling too, which an Apple
			// GPU never runs, and the base rows measured its work.
			const base = upToStep(0);
			this.setRender({
				...render,
				mode: "lit",
				features: Object.fromEntries(
					FEATURES.map((i) => [i.key, base[i.key] && render.features[i.key]]),
				) as unknown as RenderFeatures,
			});
			for (const [probe, label] of [
				["empty", "Empty frame"],
				["depth", "Parts' depth only"],
				[null, "Parts, shaded"],
			] as const) {
				phase(label);
				if (!view.setProbe(probe)) {
					baseRows.push({ label, median: Number.NaN, p95: Number.NaN });
					continue;
				}
				baseRows.push(await this.timeWaited(label, 30));
			}
			view.setProbe(null);
			this.setRender(render);
			phase("Stages");
			const frames: StageFrame[] = [];
			const gpuFrames: StageFrame[] = [];
			view.setProfiling(
				(each) => frames.push(each),
				(each) => gpuFrames.push(each),
			);
			await this.waitedFrames(60, PROFILE_BUDGET * 2);
			view.setProfiling(null);
			// WebGPU's last stages are timed when its queue says they are done.
			await view.settled();
			await new Promise((r) => setTimeout(r, 50));
			// The glow's rectangle as the stages' frames drew it, from the pose.
			const glowArea = view.stats().glowArea;
			const timedSteps: Timed[] = [];
			for (let n = 0; n <= steps; n++) {
				const label = n === 0 ? "Parts, nothing else" : `+ ${RENDER_STEPS[n - 1][0]}`;
				phase(`Step ${n} of ${steps}`);
				// Only the switches the view has on: the last step is the view as
				// set, not every switch there is (Level 21's).
				const upTo = upToStep(n);
				const features = Object.fromEntries(
					FEATURES.map((i) => [i.key, upTo[i.key] && render.features[i.key]]),
				) as unknown as RenderFeatures;
				this.setRender({ ...render, mode: "lit", features });
				timedSteps.push(await this.timeWaited(label, 30));
			}
			this.setRender(render);
			// Each switch of these groups turned off alone, from the view as it is:
			// what the frame saves without it.
			const without: ProfileResult["without"] = [];
			// Measured again just before: a frame that drifts over the profile
			// -- a slow device warming, effects building up -- is compared with
			// itself as it is now, not as it was at the start.
			let asSet: Timed | null = null;
			if (alone.some((g) => g.features.length > 0)) {
				phase("As set");
				asSet = await this.timeWaited("As set", 30);
			}
			for (const group of alone) {
				const rows: ProfileResult["without"][number]["rows"] = [];
				for (const info of group.features) {
					phase(`Without ${info.label}`);
					this.setRender({ ...render, features: { ...render.features, [info.key]: false } });
					const timed = await this.timeWaited(info.label, 30);
					rows.push({ ...timed, saves: (asSet?.median ?? frame.median) - timed.median });
				}
				if (rows.length > 0) without.push({ title: group.title, rows });
			}
			this.setRender(render);
			// The depth path: the parts' depth first, then shaded once; or shaded
			// and depth-tested in one draw, as a tile-based GPU wants.
			// The place and the glow's source held, as a still frame at rest holds them.
			let glowHeld: Timed | undefined;
			if ("holdGlowAlways" in view) {
				phase("Held as at rest");
				view.holdGlowAlways = true;
				try {
					glowHeld = await this.timeWaited("Held as at rest", 30);
				} finally {
					view.holdGlowAlways = false;
				}
			}
			const depthPath: Timed[] = [];
			if (view.setDepthPath) {
				for (const [path, label] of [
					["full", "Full depth pre-pass"],
					["lean", "Lean, for tile GPUs"],
				] as const) {
					phase(label);
					view.setDepthPath(path);
					depthPath.push(await this.timeWaited(label, 30));
				}
				view.setDepthPath("auto");
				// Automatic's own again after the profile's.
				this.depthAfresh();
			}
			const resolution = await this.timeResolutions(phase);
			// Before the antialiasing sweep builds the view again: this one's counts and device.
			const stats = view.stats();
			const facts = view.deviceFacts();
			// Antialiasing: the view built again in each mode this device draws,
			// each measured once it has its assets and pipelines, so they compare.
			const antialias: Timed[] = [];
			for (const mode of rebuilds ? view.antialiasModes() : []) {
				const { label } = antialiasInfo(mode);
				phase(`Antialiasing ${label}`);
				this.options = { ...options, antialias: mode };
				await this.restartView();
				await settle();
				antialias.push(await this.timeWaited(label, 30));
				// Multisampled, with the parts shaded and depth-tested in one draw too:
				// the depth pre-pass stores every sample's depth between its passes.
				const made = this.view;
				if (antialiasInfo(mode).samples > 1 && made?.setDepthPath) {
					phase(`Antialiasing ${label}, one draw`);
					made.setDepthPath("lean");
					antialias.push(await this.timeWaited(`${label}, one draw`, 30));
					made.setDepthPath("auto");
					this.applyDepthPaths();
				}
			}
			this.options = options;
			if (this.view?.antialias !== this.antialiasMode()) {
				await this.restartView();
				await settle();
			}
			// Precision: WebGPU's shader in half, then full, where the device has half.
			const precision: Timed[] = [];
			if (rebuilds && view.deviceFacts().half) {
				for (const [half, label] of [
					[true, "Half precision"],
					[false, "Full precision"],
				] as const) {
					phase(label);
					this.options = { ...options, half };
					await this.restartView();
					await settle();
					precision.push(await this.timeWaited(label, 30));
				}
				this.options = options;
				await this.restartView();
				await settle();
			}
			// The camera moving, as the view is set.
			const moving = await this.timeMoving(phase);
			// Quality: each level as Settings would set it, its own scale and
			// antialiasing too, from Level 1 up, so the view is made again only
			// where a level's samples or shadow maps change. Then back.
			const quality: LevelRow[] = [];
			this.auto = null;
			// Without rebuilds, each level at the view's antialiasing: a level's own
			// with another sample count would build the view again.
			this.options = {
				...options,
				antialias: rebuilds ? undefined : (this.view?.antialias ?? options.antialias),
				renderScale: "native",
			};
			for (let n = 1; n <= TOP_LEVEL; n++) {
				phase(`Quality ${n}`);
				const made = this.view;
				await this.toLevel(n, true);
				if (this.view !== made) await settle();
				quality.push(await this.timeLevel(n));
			}
			this.options = options;
			this.auto = auto;
			this.setRender(render);
			await this.toLevel(level, false);
			await settle();
			result = {
				facts: {
					renderer: view.backend,
					gpu: facts.gpu,
					gpuTimers: facts.timers,
					canvas: pixels,
					css: { width: Math.round(box.width), height: Math.round(box.height) },
					pixelRatio: devicePixelRatio || 1,
					samples: facts.samples,
					frameRate: String(options.frameRate),
					renderScale,
					depthPath: view.leanDepth
						? view.leanDepth()
							? "lean"
							: "full"
						: (view.depthKind?.() ?? ""),
					quality: startedAt,
					assets: this.assetGaps(),
					...(stats.memory ? { memory: stats.memory } : {}),
					antialias: antialiasInfo(view.antialias).label,
					camera,
					pose,
					takenAt,
					settings,
					switches,
					draws: stats.draws,
					instances: stats.instances,
					triangles: stats.triangles,
					beams: stats.beams,
					particles: stats.particles,
					userAgent: navigator.userAgent,
					version: RELEASES[0]?.version ?? "",
				},
				baseline,
				frame,
				stages: stageRows(frames),
				stageTotal: stagesTotal(frames),
				gpuStages: stageRows(gpuFrames),
				gpuStageTotal: stagesTotal(gpuFrames),
				stageFrames: frames.length,
				...(glowArea !== undefined ? { glowArea } : {}),
				steps: timedSteps,
				base: baseRows,
				without,
				asSet,
				resolution,
				depthPath,
				...(glowHeld ? { glowHeld } : {}),
				precision,
				moving,
				antialias,
				quality,
				clock: clockStep(),
				...(stalls.length > 0 ? { stalls } : {}),
				...(noteErrors(), gpuErrors.length > 0 ? { gpuErrors } : {}),
			};
		} finally {
			// Finished, or stopped by an error the page lived through: no trail to keep.
			this.trail = null;
			try {
				localStorage.removeItem(TRAIL_KEY);
			} catch {
				// Storage refused: nothing was kept either.
			}
			// The view as it is now: the antialiasing sweep builds it again.
			this.view?.setProfiling(null);
			this.view?.setProbe(null);
			this.options = options;
			this.counting = null;
			this.resolutionScale = 1;
			this.auto = auto;
			this.setRender(render);
			// A sweep cut short: back to the level it started at.
			if (this.state.quality.level !== level) void this.toLevel(level, false);
			this.fit();
			this.set({ profiling: null, ...(result ? { profile: result, profileFile: null } : {}) });
		}
		return result;
	}

	/** The running profile's trail, kept as it goes: see ProfileTrail. */
	private trail: ProfileTrail | null = null;
	private trailFrom = 0;
	/** The step the trail's last entry is in, and how far along: for the notes within it. */
	private trailAt = { step: "", done: 0, of: 1 };

	/**
	 * A step into the running profile's trail, saved at once: `sub`, a note
	 * within the step (the view built again, its assets in), after its name.
	 */
	private trailNote(
		step: string,
		done = this.trailAt.done,
		of = this.trailAt.of,
		sub?: string,
	): void {
		const trail = this.trail;
		if (!trail) return;
		if (!sub) this.trailAt = { step, done, of };
		const bytes = this.view?.stats().memory?.total;
		const mb = bytes === undefined ? null : Math.round(bytes / (1024 * 1024));
		this.trail = trailStep(
			trail,
			sub ? `${step} › ${sub}` : step,
			done,
			of,
			performance.now() - this.trailFrom,
			mb,
		);
		try {
			localStorage.setItem(TRAIL_KEY, JSON.stringify(this.trail));
		} catch {
			// Storage full or refused: the profile goes on without its trail.
		}
	}

	/** The GPU's errors the view has seen, for the Rendering panel's report. */
	gpuErrorsNow(): readonly string[] {
		return this.view?.gpuErrors?.() ?? [];
	}

	/** Forgets the trail of a profile the page was closed in. */
	dismissStoppedProfile(): void {
		try {
			localStorage.removeItem(TRAIL_KEY);
		} catch {
			// Nothing kept.
		}
		this.set({ stoppedProfile: null });
	}

	/** The Performance panel's frame-time graph: see `frameGraph.ts`. */
	private history = new FrameHistory();
	/** When the frame being waited for was asked for, and when the last was drawn. */
	private wantedAt = 0;
	/** The frame asked for has been held for a painted view at rest: see paintRests. */
	private restHeld = false;
	private drawnAt = Number.NEGATIVE_INFINITY;

	/** A frame drawn, into the graph: a few numbers into a ring, nothing drawn. */
	private recordFrame(now: number): void {
		const stats = this.view?.stats();
		const gpu = stats?.gpu;
		const interval = frameInterval(now, this.drawnAt, this.wantedAt);
		this.autoStep(this.wantedAt - this.drawnAt <= FRAME_RUN, interval, gpu);
		this.drawnAt = now;
		this.history.push({
			interval,
			page: stats?.cpu ?? Number.NaN,
			shadows: gpu?.shadows ?? Number.NaN,
			scene: gpu?.scene ?? Number.NaN,
			post: gpu?.post ?? Number.NaN,
		});
	}

	/** A Smoothness run under way: nothing on the GPU is timed, as in use with nothing reading it. */
	private quietTimers = false;

	/**
	 * Frames drawn as the display paces them, one in each requestAnimationFrame,
	 * for `ms`, `step` before each: the gaps between them, as they reached the
	 * screen. No timer, fence or read back: what a Smoothness run measures.
	 */
	private shownFrameGaps(
		ms: number,
		step?: () => void,
	): Promise<{ gaps: number[]; work: ShownWork[] }> {
		return new Promise((resolve) => {
			const view = this.view;
			const stamps: number[] = [];
			// Each frame's own: the page's time drawing it, and what it drew again.
			const work: ShownWork[] = [];
			let from = Number.NaN;
			const done = () => resolve({ gaps: stamps.slice(1).map((t, i) => t - stamps[i]), work });
			const tick = (at: number) => {
				if (this.view !== view || !view) {
					done();
					return;
				}
				if (Number.isNaN(from)) from = at;
				stamps.push(at);
				step?.();
				const was = view.redraws?.() ?? null;
				const t0 = performance.now();
				this.drawOnce(at);
				const now = view.redraws?.() ?? null;
				work.push({
					page: performance.now() - t0,
					redrawn: was && now ? redrawnSince(was, now) : {},
				});
				if (at - from < ms) requestAnimationFrame(tick);
				else done();
			};
			requestAnimationFrame(tick);
		});
	}

	/** A still frame as it reaches the screen: SHOWN_MS of frames paced by the display, after a short warm. */
	private async timeShown(label: string): Promise<Timed> {
		await this.pipelinesWithin();
		this.view?.setProfiling(null);
		await this.shownFrameGaps(300);
		const { gaps, work } = await this.shownFrameGaps(SHOWN_MS);
		const shown = shownFrames(gaps, this.shownRefresh ?? undefined);
		const slowest = slowestWork(gaps, work);
		return { label, ...spread(gaps), shown: shown && slowest ? { ...shown, slowest } : shown };
	}

	/** The display's refresh as a Smoothness run found it, nothing drawn: see idleRefresh. */
	private shownRefresh: number | null = null;

	/**
	 * The gaps between `n` + 1 requestAnimationFrame calls, for the browser's
	 * 30 Hz cap: only those with no frame drawn between them, whose cost would
	 * be in the gap; those so far after IDLE_GAPS_MS, as a hidden page's calls stop.
	 */
	private idleGaps(n: number): Promise<number[]> {
		return new Promise((resolve) => {
			const stamps: number[] = [];
			const counts: number[] = [];
			let done = false;
			const finish = () => {
				if (done) return;
				done = true;
				const gaps: number[] = [];
				for (let i = 1; i < stamps.length; i++)
					if (counts[i] === counts[i - 1]) gaps.push(stamps[i] - stamps[i - 1]);
				resolve(gaps);
			};
			const tick = (at: number) => {
				if (done) return;
				stamps.push(at);
				counts.push(this.drawnCount);
				if (stamps.length <= n) requestAnimationFrame(tick);
				else finish();
			};
			requestAnimationFrame(tick);
			setTimeout(finish, IDLE_GAPS_MS);
		});
	}

	/** The gap between the display's frames with nothing drawn: the median of 40 requestAnimationFrame gaps. */
	private idleRefresh(): Promise<number> {
		return new Promise((resolve) => {
			const stamps: number[] = [];
			const tick = (at: number) => {
				stamps.push(at);
				if (stamps.length < 41) requestAnimationFrame(tick);
				else resolve(spread(stamps.slice(1).map((t, i) => t - stamps[i])).median);
			};
			requestAnimationFrame(tick);
		});
	}

	/** Performance panel graphs showing: the GPU's passes are timed while any is. */
	private frameWatchers = 0;
	/** A graph of the frames is showing until the returned function is called. */
	watchFrames(): () => void {
		this.frameWatchers++;
		this.redraw();
		let done = false;
		return () => {
			if (done) return;
			done = true;
			this.frameWatchers--;
		};
	}

	/** The last frames drawn, for the Performance panel's graph. */
	frameHistory(): FrameHistory {
		return this.history;
	}

	/** While any pointer or key is held, the view draws every frame. */
	private hold(on: boolean): void {
		this.holding = Math.max(0, this.holding + (on ? 1 : -1));
		if (this.holding === 0 || this.looping) return;
		this.looping = true;
		const tick = () => {
			if (this.holding === 0 || !this.view) {
				this.looping = false;
				return;
			}
			this.redraw();
			this.nextFrame(tick);
		};
		this.nextFrame(tick);
	}

	/** Frames drawn in the last second; idle rather than slow when nothing has moved. */
	private showRate(): void {
		const now = performance.now();
		while (this.frames.length && now - this.frames[0] > 1000) this.frames.shift();
		const last = this.frames.at(-1);
		const idle = last === undefined || now - last > 400;
		// The browser holding frames at 30 Hz, said beside the rate.
		const capped = !idle && !this.startup && this.pace.capped;
		if (this.corner) {
			this.corner.rate.textContent = this.startup
				? startingText(this.startup.backend, this.startup.shaders, this.startup.updated)
				: `${idle ? "Idle" : `${this.frames.length}Hz`}${capped ? ", browser cap" : ""} (${this.state.backend ?? "…"})`;
			// Its own title back once the cap is gone.
			const rate = this.corner.rate;
			rate.dataset.title ??= rate.title;
			const title = capped ? BROWSER_CAP_HINT : rate.dataset.title;
			if (rate.title !== title) rate.title = title;
		}
		// The display's pace seen faster than kept: kept for later visits.
		const fastest = this.pace.fastest;
		if (fastest !== null && (this.keptPace === null || fastest < this.keptPace - 0.5)) {
			this.keptPace = fastest;
			keepDisplayPace(fastest);
		}
	}

	/**
	 * The camera's rotation as Roblox writes an Orientation: X tilts the view up,
	 * Y turns it left, and this camera never rolls. With no turn it looks down
	 * -Z, as Roblox's does.
	 */
	private showRotation(): void {
		if (!this.corner) return;
		const x = (-this.cam.pitch * 180) / Math.PI;
		let y = ((this.cam.yaw * 180) / Math.PI) % 360;
		if (y > 180) y -= 360;
		if (y <= -180) y += 360;
		// No "-0.0": a turn that rounds to nothing is nothing.
		const deg = (v: number) => (Math.abs(v) < 0.05 ? 0 : v).toFixed(1);
		// Written only when they change: every still frame drawn for moving
		// particles rewrote the same text and rebuilt the gizmo's markup, a
		// repaint under the corner's text shadows each time (page review,
		// 2 Dec 2026).
		const rotation = `X ${deg(x)}°  Y ${deg(y)}°  Z 0.0°`;
		if (this.corner.rotation.textContent !== rotation) this.corner.rotation.textContent = rotation;
		if (this.corner.position) {
			const position = this.cameraPosition();
			if (this.corner.position.textContent !== position)
				this.corner.position.textContent = position;
		}
		if (this.cornerTurn !== rotation) {
			this.cornerTurn = rotation;
			this.drawGizmo();
		}
	}

	/** The turn the corner's gizmo was last drawn for: see showRotation. */
	private cornerTurn = "";

	/** Where the camera is in the world, in studs, as Roblox writes a Position: "12.3, 4.5, -67.8". */
	private cameraPosition(): string {
		const n = (v: number) => (Math.abs(v) < 0.05 ? 0 : v).toFixed(1);
		const [x, y, z] = this.stand();
		return `${n(x)}, ${n(y)}, ${n(z)}`;
	}

	/**
	 * The camera, as a report gives it: where it is and which way it looks, so
	 * the view can be put back exactly.
	 */
	cameraText(): string {
		const x = (-this.cam.pitch * 180) / Math.PI;
		let y = ((this.cam.yaw * 180) / Math.PI) % 360;
		if (y > 180) y -= 360;
		if (y <= -180) y += 360;
		return `Camera: position ${this.cameraPosition()}; rotation X ${x.toFixed(1)}°, Y ${y.toFixed(1)}°; ${this.cam.dist.toFixed(1)} studs from what it orbits`;
	}

	/**
	 * The axes, as Blender draws them: where X, Y and Z point from this camera,
	 * the positive ends labelled, the negative ends plainer, nearest on top.
	 */
	private drawGizmo(): void {
		const svg = this.corner?.gizmo.querySelector("svg");
		if (!svg) return;
		const b = this.back();
		const forward = b.map((v) => -v);
		const right = [Math.cos(this.cam.yaw), 0, -Math.sin(this.cam.yaw)];
		const up = [
			right[1] * forward[2] - right[2] * forward[1],
			right[2] * forward[0] - right[0] * forward[2],
			right[0] * forward[1] - right[1] * forward[0],
		];
		const R = GIZMO / 2 - 14;
		const dot = (p: number[], q: number[]) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
		const ends = GIZMO_AXES.flatMap((axis) =>
			[1, -1].map((sign) => {
				const d = axis.dir.map((v) => v * sign);
				// Towards the camera is nearer: drawn last.
				return { x: dot(d, right) * R, y: -dot(d, up) * R, depth: -dot(d, forward), axis, sign };
			}),
		).sort((p, q) => p.depth - q.depth);
		// Its elements made once and moved: built again from markup every
		// frame the camera turned, the page parsed it and laid it out anew each
		// time, a cost a 2015 MacBook paid on every moving frame.
		const els = this.gizmoElements(svg);
		for (const e of ends) {
			const x = e.x.toFixed(1);
			const y = e.y.toFixed(1);
			const end = els.ends.get(`${e.sign > 0 ? "+" : "-"}${e.axis.name}`)!;
			end.circle.setAttribute("cx", x);
			end.circle.setAttribute("cy", y);
			end.text.setAttribute("x", x);
			end.text.setAttribute("y", (e.y + (e.sign > 0 ? 3.6 : 3.2)).toFixed(1));
			if (e.sign > 0) {
				const line = els.lines.get(e.axis.name)!;
				line.setAttribute("x2", x);
				line.setAttribute("y2", y);
			}
		}
		// Nearest on top: moved only when the order changes.
		const order = ends.map((e) => `${e.sign}${e.axis.name}`).join();
		if (order !== els.order) {
			els.order = order;
			for (const e of ends) {
				if (e.sign > 0) svg.appendChild(els.lines.get(e.axis.name)!);
				svg.appendChild(els.ends.get(`${e.sign > 0 ? "+" : "-"}${e.axis.name}`)!.g);
			}
		}
	}

	/** The corner gizmo's elements, made in `svg` the first time it is drawn into: see drawGizmo. */
	private gizmoEls: {
		svg: SVGSVGElement;
		order: string;
		lines: Map<string, SVGLineElement>;
		ends: Map<string, { g: SVGGElement; circle: SVGCircleElement; text: SVGTextElement }>;
	} | null = null;

	private gizmoElements(svg: SVGSVGElement): NonNullable<ViewportController["gizmoEls"]> {
		if (this.gizmoEls?.svg === svg) return this.gizmoEls;
		const ns = "http://www.w3.org/2000/svg";
		const make = <K extends keyof SVGElementTagNameMap>(
			tag: K,
			attrs: Record<string, string>,
		): SVGElementTagNameMap[K] => {
			const el = document.createElementNS(ns, tag);
			for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
			return el;
		};
		svg.replaceChildren(make("circle", { class: "vp-gizmo-back", r: String(GIZMO / 2 - 2) }));
		const lines = new Map<string, SVGLineElement>();
		const ends = new Map<
			string,
			{ g: SVGGElement; circle: SVGCircleElement; text: SVGTextElement }
		>();
		for (const axis of GIZMO_AXES) {
			lines.set(
				axis.name,
				make("line", {
					x1: "0",
					y1: "0",
					stroke: axis.col,
					"stroke-width": "2.5",
					"stroke-linecap": "round",
				}),
			);
			for (const sign of [1, -1]) {
				const id = `${sign > 0 ? "+" : "-"}${axis.name}`;
				const g = make("g", {
					class: sign > 0 ? "vp-gizmo-end" : "vp-gizmo-end vp-gizmo-neg",
					"data-axis": id,
				});
				const circle = make(
					"circle",
					sign > 0
						? { r: "9", fill: axis.col }
						: { r: "7", fill: axis.dark, stroke: axis.col, "stroke-width": "1.5" },
				);
				const text = make("text", {
					"text-anchor": "middle",
					...(sign > 0 ? { style: `fill: var(--gizmo-${axis.name.toLowerCase()}-ink)` } : {}),
				});
				text.textContent = sign > 0 ? axis.name : `−${axis.name}`;
				g.append(circle, text);
				ends.set(id, { g, circle, text });
			}
		}
		this.gizmoEls = { svg, order: "", lines, ends };
		this.nameEnds();
		return this.gizmoEls;
	}

	/** Which side each end of the ball is, with the key for it, for the label at the hand. */
	private nameEnds(): void {
		for (const [id, { g }] of this.gizmoEls?.ends ?? []) {
			const action = TURNS[ALONG[id as BallEnd].turn];
			g.setAttribute("data-name", action.name);
			const by = id === "-Y" ? "" : insteadOf(action);
			const looks = `Looks from ${id.replace("-", "−")}, as Roblox names its sides`;
			g.setAttribute("title", by ? `${looks}. ${by}` : looks);
			const key = keyFor(action);
			if (key) g.setAttribute("aria-keyshortcuts", key);
			else g.removeAttribute("aria-keyshortcuts");
		}
	}

	/**
	 * The chosen tool's handles round the selection (see `handleSet`), in
	 * their axes' colours, the same size on screen near or far: the one under
	 * the pointer thicker, one held that and in a colour of its own, with the
	 * rest thinner beside it; and Scale's grey where they do not drag.
	 */
	private drawHandles(eye?: number[]): void {
		if (!this.view) return;
		const built = new HandleBuilder();
		const from = this.state.ortho || !eye ? this.eye() : eye;
		const set = this.handleSet(from);
		const note = set && !set.live ? (set.note ?? null) : null;
		if (note !== this.state.handleNote) this.set({ handleNote: note });
		if (set) {
			const { frame, shapes } = set;
			const { k } = frame;
			const held = this.drag?.handle?.hit;
			const axes = paletteAxes(this.palette);
			/** Its state set for the shapes that follow, and its colour. */
			const colour = (hit: HandleHit): number[] => {
				const mine = sameHandle(hit, held ?? this.handleHover?.hit);
				built.state = !set.live ? "rest" : mine ? "hot" : held ? "aside" : "rest";
				if (!set.live) return HANDLE_GREY;
				return [...(held && mine ? this.palette.held : axes[hit.axis])];
			};
			for (const ring of shapes.rings)
				built.ring(
					frame.centre,
					frame.axes[ring.axis],
					ring.radius,
					k * 0.36,
					colour({ kind: "ring", axis: ring.axis }),
				);
			for (const arrow of shapes.arrows) {
				const col = colour({ kind: "arrow", axis: arrow.axis, sign: arrow.sign });
				built.along("cylinder", arrow.from, arrow.to, k * 0.36, col);
				if (shapes.tips === "cone") built.along("cone", arrow.to, arrow.end, k * 1.6, col);
				else built.ball(arrow.end, k * 2.1, col);
			}
		}
		if (!this.hidden("handles")) {
			this.state.tiling?.draw(built, from, this.handleHover?.tile);
			this.state.shaping?.draw3d(built);
			this.state.sketching?.draw3d(built);
		}
		this.view.setHandles(built.build(from), built.onTop);
	}

	/** The turn's wedge over the view while a ring is dragged: see sweep.ts. */
	private sweepMark: SVGSVGElement | null = null;

	/**
	 * The wedge a ring dragged now shows, as outlines on the view (CSS pixels
	 * from the canvas's corner), each a layer, and its colour; null with no
	 * ring dragged, nothing turned yet, or the handles hidden for a capture.
	 */
	private sweepNow(box: { width: number; height: number }): {
		colour: number[];
		layers: number[][][];
	} | null {
		const h = this.drag?.handle;
		if (!h || h.hit.kind !== "ring" || h.from === null || !h.radius || this.hidden("handles"))
			return null;
		const { layers } = sweepLayers(h.sweepFrom ?? h.from, h.shown ?? 0);
		if (layers.length === 0) return null;
		const colour = [...paletteAxes(this.palette)[h.hit.axis]];
		const shot = this.shot(box);
		const out: number[][][] = [];
		for (const layer of layers) {
			const points: number[][] = [];
			for (const p of wedgePoints(h.frame.centre, h.dir, h.radius, layer)) {
				const at = screenPoint(shot, p);
				if (at) points.push(at);
			}
			if (points.length > 2) out.push(points);
		}
		return out.length > 0 ? { colour, layers: out } : null;
	}

	/** The turn's wedge drawn over the view, or taken away: see sweepNow. */
	private drawSweep(): void {
		const canvas = this.canvas;
		const holder = canvas?.parentElement;
		const box = canvas?.getBoundingClientRect() ?? { width: 0, height: 0 };
		const sweep = canvas && holder ? this.sweepNow(box) : null;
		if (!canvas || !holder || !sweep) {
			this.sweepMark?.remove();
			this.sweepMark = null;
			return;
		}
		if (!this.sweepMark || this.sweepMark.parentElement !== holder) {
			this.sweepMark?.remove();
			this.sweepMark = document.createElementNS("http://www.w3.org/2000/svg", "svg");
			this.sweepMark.setAttribute("class", "vp-pivot vp-sweep");
			this.sweepMark.setAttribute("aria-hidden", "true");
			holder.append(this.sweepMark);
		}
		Object.assign(this.sweepMark.style, {
			left: `${canvas.offsetLeft}px`,
			top: `${canvas.offsetTop}px`,
			width: `${box.width}px`,
			height: `${box.height}px`,
		});
		const fill = `rgb(${sweep.colour.map((c) => Math.round(c * 255)).join(",")})`;
		this.sweepMark.innerHTML = sweep.layers
			.map((points) => {
				const d = `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}Z`;
				return `<path d="${d}" fill="${fill}" fill-opacity="${SWEEP_ALPHA}" stroke="${fill}" stroke-opacity="0.9" stroke-width="1.5"/>`;
			})
			.join("");
	}

	/** How far the handle dragged has gone, by the pointer: see dragReadout.ts. */
	private readout: HTMLElement | null = null;

	/** The drag in hand was begun by a finger or a pen: its readout stands above it. */
	private dragFinger = false;

	/** What the handle dragged has done, snapped as it is applied; null with none dragged, or the handles hidden for a capture. */
	private readoutNow(): ReadoutAmount | null {
		const h = this.drag?.handle;
		if (!h || h.from === null || this.hidden("handles")) return null;
		const { axis } = h.hit;
		if (h.hit.kind === "ring") return { kind: "turn", axis, radians: h.shown ?? 0 };
		// Signed along the axis, whichever of its two arrows is dragged.
		if (h.use === "move" || h.use === "pivot")
			return { kind: "move", axis, studs: (h.slid ?? 0) * h.hit.sign };
		if (h.extent) return { kind: "factor", factor: h.grown?.factor ?? 1, was: h.scaleWas };
		return { kind: "size", axis, studs: h.sized - h.size };
	}

	/**
	 * The readout by the pointer while a handle is dragged, or taken away once
	 * it is let go. On the page rather than the view, so a panel the pointer
	 * passes over does not hide it.
	 */
	private drawReadout(): void {
		const canvas = this.canvas;
		const holder = typeof document === "undefined" ? undefined : document.body;
		const drag = this.drag;
		const what = drag ? this.readoutNow() : null;
		if (!canvas || !holder || !drag || !what) {
			this.readout?.remove();
			this.readout = null;
			return;
		}
		if (!this.readout || this.readout.parentElement !== holder) {
			this.readout?.remove();
			const el = document.createElement("div");
			el.className = "vp-readout";
			el.setAttribute("role", "status");
			const amount = document.createElement("span");
			amount.className = "vp-readout-amount";
			const letter = document.createElement("span");
			const scale = document.createElement("span");
			scale.className = "vp-readout-scale";
			el.append(amount, letter, scale);
			holder.append(el);
			this.readout = el;
		}
		const el = this.readout;
		const words = readoutWords(what);
		el.classList.toggle("vp-readout--touch", this.dragFinger);
		el.classList.toggle("vp-readout--factor", words.axis === null);
		el.setAttribute("aria-label", words.label);
		const [amount, letter, scale] = [...el.children] as HTMLElement[];
		amount.textContent = words.amount;
		letter.textContent = words.axis === null ? "" : axisLetter(words.axis);
		letter.className =
			words.axis === null
				? ""
				: `vp-readout-axis vp-readout-${axisLetter(words.axis).toLowerCase()}`;
		const box = canvas.getBoundingClientRect();
		scale.textContent = box.width >= SCALE_ROOM ? (words.scale ?? "") : "";
		const spot = readoutSpot(
			drag.at.x - box.left,
			drag.at.y - box.top,
			{ width: el.offsetWidth, height: el.offsetHeight },
			box,
			this.dragFinger,
		);
		el.style.left = `${box.left + spot.left}px`;
		el.style.top = `${box.top + spot.top}px`;
	}

	/** The pivot's mark over the view: drawn over everything, on what one thing is picked. */
	private pivotMark: SVGSVGElement | null = null;

	/**
	 * The pivot of the one thing picked, as Studio shows it: a dot, over
	 * every part in front of it. Where a
	 * press would drag by it the dot grows in a ring of the selection's blue,
	 * and a drag by it keeps it so, filled, with a Pivot tag beside it.
	 */
	private drawPivot(): void {
		const canvas = this.canvas;
		const holder = canvas?.parentElement;
		const pivot =
			this.selection.length === 1 &&
			!this.hidden("pivot") &&
			!this.state.tiling &&
			!this.away &&
			(!this.looksOnly || this.buildsHere)
				? this.pivotOf(this.selection[0])
				: null;
		if (!canvas || !holder || !pivot) {
			this.pivotMark?.remove();
			this.pivotMark = null;
			return;
		}
		if (!this.pivotMark || this.pivotMark.parentElement !== holder) {
			this.pivotMark?.remove();
			this.pivotMark = document.createElementNS("http://www.w3.org/2000/svg", "svg");
			this.pivotMark.setAttribute("class", "vp-pivot");
			this.pivotMark.setAttribute("aria-hidden", "true");
			holder.append(this.pivotMark);
		}
		const mark = this.pivotMark;
		const box = canvas.getBoundingClientRect();
		Object.assign(mark.style, {
			left: `${canvas.offsetLeft}px`,
			top: `${canvas.offsetTop}px`,
			width: `${box.width}px`,
			height: `${box.height}px`,
		});
		const shot = this.shot(box);
		const centre = screenPoint(shot, pivot.at);
		if (!centre) {
			mark.innerHTML = "";
			return;
		}
		// The dot alone: with Edit Pivot on, the handles there are its axes. Its
		// axes drawn here as well were a second gizmo on them (the author, 22 Dec 2026).
		const [cx, cy] = centre.map((v) => v.toFixed(1));
		const colour = gizmoCss(this.palette.selection);
		const ink = gizmoInk(this.palette.selection);
		const held = this.drag?.start.byPivot === true;
		const ringed = held || (this.pivotHover && this.drag === null);
		mark.classList.toggle("vp-pivot-held", held);
		const { edge } = this.palette;
		const rim = gizmoCss(gizmoEdgeOf(edge, this.palette.selection));
		const ring = ringed
			? `<circle cx="${cx}" cy="${cy}" r="11" fill="none" stroke="${rim}" stroke-opacity="${edge.wide > 0 ? 0.7 : 0}" stroke-width="4"/><circle cx="${cx}" cy="${cy}" r="11" fill="${colour}" fill-opacity="0.18" stroke="${colour}" stroke-width="2"/>`
			: "";
		const dot = `<circle cx="${cx}" cy="${cy}" r="${ringed ? 6.5 : 5}" fill="${held ? colour : "#fff"}" stroke="${held ? "#fff" : "#14171c"}" stroke-width="1.5"/>`;
		const tag = held
			? `<g class="vp-pivot-tag" transform="translate(${(centre[0] + 15).toFixed(1)} ${(centre[1] - 27).toFixed(1)})"><rect width="38" height="18" rx="4" fill="${colour}"/><text x="19" y="12.5" text-anchor="middle" fill="${ink}">Pivot</text></g>`
			: "";
		mark.innerHTML = `${ring}${dot}${tag}`;
	}

	/** The handles' axes, object or world: Ctrl+L, and the bar's toggle. */
	setSpace(space: "object" | "world"): void {
		if (!this.state.editable) return;
		this.set({ space });
		this.state.tiling?.spaceChanged();
		this.drawHandles();
		this.redraw();
	}

	/**
	 * Box select, for a finger, on or off: the bar's Box. On, one finger draws
	 * a box that adds what it takes in, and a tap adds or takes away; two
	 * fingers still pinch and pan. It is Select's own, so turning it on brings
	 * Select out.
	 */
	setBoxSelect(on: boolean): void {
		this.set(on ? { boxSelect: true, tool: "select" } : { boxSelect: false });
		this.drawHandles();
		this.redraw();
	}

	/** Scale's handles moving both sides at once, for a finger: Ctrl's, on the bar. */
	setScaleBoth(on: boolean): void {
		this.set({ scaleBoth: on });
	}

	/** Edit Pivot, on or off: the bar's toggle. */
	setPivotEdit(on: boolean): void {
		if (on && !this.state.editable) return;
		// Its handles are Move's or Rotate's: Move, with neither out.
		const { tool } = this.state;
		this.set(
			on && tool !== "move" && tool !== "rotate"
				? { pivotEdit: on, tool: "move", boxSelect: false }
				: { pivotEdit: on },
		);
		this.drawHandles();
		this.redraw();
	}

	/**
	 * Where Studio's camera was when the place was saved, as a frustum ten
	 * studs deep, with a small triangle on its top edge for which way is up.
	 * Not for one the view starts on, which would open inside its own marker.
	 */
	private frustumLines(): number[] {
		const studio = this.place?.camera;
		if (!studio || studio.startOrbit || !this.state.gizmos.studioCamera) return [];
		const fov = studio.fieldOfView * (Math.PI / 180);
		const r = studio.rotation;
		const right = [r[0], r[3], r[6]];
		const up = [r[1], r[4], r[7]];
		const look = [-r[2], -r[5], -r[8]];
		const p = studio.position;
		const D = 10;
		const h = D * Math.tan(fov / 2);
		const w = h * (16 / 9);
		const at = (sx: number, sy: number) =>
			[0, 1, 2].map((a) => p[a] + look[a] * D + right[a] * sx + up[a] * sy);
		const corners = [at(-w, -h), at(w, -h), at(w, h), at(-w, h)];
		const col = this.palette.camera;
		const out: number[] = [];
		const line = (a: number[], b: number[]) => out.push(...a, ...col, ...b, ...col);
		for (const c of corners) line(p, c);
		for (let i = 0; i < 4; i++) line(corners[i], corners[(i + 1) % 4]);
		const tip = at(0, h * 1.45);
		line(at(-w * 0.35, h * 1.06), tip);
		line(tip, at(w * 0.35, h * 1.06));
		line(at(w * 0.35, h * 1.06), at(-w * 0.35, h * 1.06));
		return out;
	}

	/** Where the light ranges and gizmos were last found from, or null with them off. */
	private gizmoAt: string | null = null;

	/** The light ranges or the gizmos are drawn, and so follow the camera. */
	private overlayFollows(): boolean {
		return this.state.render.lightRanges || gizmosOn(this.state.gizmos, this.selection.length > 0);
	}

	/** Every row picked, and every row inside one: what With the selection shows the gizmos of. */
	private pickedRows(): Set<number> {
		const out = new Set<number>();
		const take = (i: number) => {
			if (out.has(i)) return;
			out.add(i);
			for (const k of this.kids[i] ?? []) take(k);
		};
		for (const i of this.selection) take(i);
		return out;
	}

	/**
	 * The overlay: the probe's mark and Studio's camera, which show whatever is
	 * in front of them; and with Light ranges on the lights near `eye`, and the
	 * gizmos that are on (see `visualGizmos.ts`), faint behind what is.
	 */
	private showOverlay(view = this.view, eye: number[] = this.stand()): void {
		if (!view) return;
		if (this.hidden("overlay")) {
			// Found again when shown: followGizmos has nothing to follow meanwhile.
			this.gizmoAt = this.overlayFollows() ? gizmoCell(eye) : null;
			view.setOverlay(new Float32Array());
			return;
		}
		const over = [...this.probeLines(), ...this.frustumLines()];
		const near = this.nearLines(eye);
		const out = new Float32Array(over.length + near.length);
		out.set(over);
		out.set(near, over.length);
		view.setOverlay(out, over.length);
	}

	/** The light ranges and gizmos near `eye`. */
	private nearLines(eye: number[]): Float32Array {
		if (!this.overlayFollows()) {
			this.gizmoAt = null;
			return new Float32Array();
		}
		this.gizmoAt = gizmoCell(eye);
		// Near and sized as from where it stands with no flat view: see `lens`.
		const { target } = this.cam;
		const lens = this.state.ortho ? 1 : this.lens();
		const near = eye.map((v, a) => target[a] + (v - target[a]) * lens);
		const lights = this.state.render.lightRanges
			? lightGizmoLines(this.place?.lights, near)
			: new Float32Array();
		const gizmos = gizmosOn(this.state.gizmos, this.selection.length > 0)
			? visualGizmoLines(
					this.place?.gizmos,
					this.state.gizmos,
					near,
					this.state.gizmos.picked ? this.pickedRows() : undefined,
					undefined,
					this.palette,
				)
			: new Float32Array();
		if (lights.length === 0) return gizmos;
		const out = new Float32Array(lights.length + gizmos.length);
		out.set(lights);
		out.set(gizmos, lights.length);
		return out;
	}

	/** The light ranges and gizmos found again once the camera has moved a step: see `GIZMO_STEP`. */
	private followGizmos(eye: number[]): void {
		if (!this.view || !this.overlayFollows() || this.gizmoAt === gizmoCell(eye)) return;
		this.showOverlay(this.view, eye);
	}

	// -- capture: see capture.ts ---------------------------------------------------

	/** The editor's marks are not drawn: a screenshot is being taken, or a video recorded. */
	private clean = false;
	/** A screenshot's size while it is taken: see fitTargets. */
	private shotSize: CaptureSize | null = null;
	/**
	 * A screenshot is drawing its own frames, from its first to the one read
	 * back: none is drawn for anything else meanwhile, as during a profile's
	 * (ownFrames), since a frame between two of them starts TAA's average again.
	 */
	private stillShot = false;
	/** The place's file, for a capture's name: told by the Viewport as it shows one. */
	placeFile = "";

	private hidden(what: CaptureHidden): boolean {
		return this.clean && CAPTURE_HIDES.includes(what);
	}

	/** Hides the editor's marks (CAPTURE_HIDES), or draws them again as they now are. */
	private setClean(on: boolean): void {
		if (this.clean === on) return;
		this.clean = on;
		if (on) this.hideMarquee();
		this.showSelection();
		this.drawHandles();
		this.showOverlay();
		this.drawPivot();
		this.giveGrid();
		this.showSketch();
		if (this.sizesMark) this.drawSizes();
		for (const heard of this.frameHeard) heard();
		this.redraw();
	}

	/** The view's canvas in pixels, which a screenshot's sizes go by; null with nothing drawn. */
	captureView(): CaptureSize | null {
		const c = this.canvas;
		return this.view && c ? { width: c.width, height: c.height } : null;
	}

	/**
	 * How bright the picture is about a point of the page, or in its middle:
	 * 0 to 1, as light and not as numbers. One frame, drawn to be read.
	 */
	private brightness(at?: { x: number; y: number }): number | null {
		const { view, canvas } = this;
		if (!view || !canvas?.width) return null;
		const box = canvas.getBoundingClientRect();
		if (box.width === 0) return null;
		const scale = canvas.width / box.width;
		const side = Math.min(box.width, box.height) * (at ? 0.25 : 0.6) * scale;
		const x = ((at?.x ?? box.left + box.width / 2) - box.left) * scale;
		const y = ((at?.y ?? box.top + box.height / 2) - box.top) * scale;
		const small = document.createElement("canvas");
		small.width = small.height = 16;
		const pen = small.getContext("2d", { willReadFrequently: true });
		if (!pen) return null;
		this.drawOnce(performance.now());
		pen.drawImage(canvas, x - side / 2, y - side / 2, side, side, 0, 0, 16, 16);
		const { data } = pen.getImageData(0, 0, 16, 16);
		let [sum, count] = [0, 0];
		for (let i = 0; i < data.length; i += 4) {
			// Past the picture's edge there is nothing.
			if (data[i + 3] === 0) continue;
			// As contrast goes: a little sky does not make dark beams bright.
			sum += Math.log(luminance([data[i], data[i + 1], data[i + 2]]) + 0.05);
			count++;
		}
		return count > 0 ? Math.exp(sum / count) - 0.05 : null;
	}

	/** One frame at once, to be read before the page's turn ends. */
	drawNow = (): void => {
		if (this.view && this.canvas?.width) this.drawOnce(performance.now());
	};

	/**
	 * What is drawn now, small, as a JPEG's data URL: the project's tile in the
	 * projects panel. One frame, and none while the view is busy.
	 */
	async picture(width: number, height: number): Promise<string | null> {
		const { view, canvas } = this;
		if (!view || !canvas?.width || this.state.capture || this.state.profiling) return null;
		// The project's tile is of the place.
		if (this.alone) return null;
		// Read at once: the canvas holds a frame only until the page's turn ends.
		this.drawOnce(performance.now());
		const scale = Math.min(canvas.width / width, canvas.height / height);
		const [w, h] = [width * scale, height * scale];
		const small = document.createElement("canvas");
		small.width = width;
		small.height = height;
		const pen = small.getContext("2d");
		if (!pen) return null;
		pen.drawImage(
			canvas,
			(canvas.width - w) / 2,
			(canvas.height - h) / 2,
			w,
			h,
			0,
			0,
			width,
			height,
		);
		return small.toDataURL("image/jpeg", 0.75);
	}

	/**
	 * A screenshot of the place at `size`, as a PNG or a JPEG: the camera and the
	 * Rendering panel's settings as they are, none of the editor's marks. The
	 * canvas is that size while it is taken, since the view draws into its
	 * canvas alone, and the view's size after.
	 */
	async captureScreenshot(size: CaptureSize, format: StillFormat = "png"): Promise<Blob> {
		if (!this.view || !this.canvas) throw new Error("Nothing is drawn yet");
		if (this.state.capture || this.state.profiling) throw new Error("The view is busy");
		const errorsWere = this.view.gpuErrors?.().length ?? 0;
		this.set({ capture: { kind: "still" } });
		this.stillShot = true;
		try {
			return await captureStill<Blob>(
				{
					hide: (on) => this.setClean(on),
					resize: (to) => {
						this.shotSize = to;
						this.fitTargets();
					},
					settle: () => this.shotSettled(),
					read: async () => {
						const { view, canvas } = this;
						if (!view || !canvas) throw new Error("The view was lost");
						this.stillNext = true;
						this.drawOnce(performance.now());
						// Asked before anything is waited for: the canvas holds a frame
						// only until the page's turn ends.
						const as = stillType(format);
						const read = new Promise<Blob | null>((r) => canvas.toBlob(r, as.mime, as.quality));
						await view.finished();
						const blob = await read;
						if (!blob || (view.gpuErrors?.().length ?? 0) > errorsWere)
							throw new Error("The GPU could not draw that size");
						return blob;
					},
				},
				size,
			);
		} finally {
			this.stillShot = false;
			this.set({ capture: null });
			this.redraw();
		}
	}

	/**
	 * Frames drawn until a screenshot's view has settled: the place's assets
	 * in, the pipelines for its switches built, the light grid filled, each
	 * for no longer than its limit, then still frames until TAA's average is
	 * whole. Particles and beams never settle: the frames end at the average's count.
	 */
	private async shotSettled(): Promise<void> {
		const waited = async (until: () => boolean, ms: number, step: () => Promise<unknown>) => {
			const from = performance.now();
			while (!until() && performance.now() - from < ms) await step();
		};
		await waited(
			() => this.state.assets === null || assetsPending(this.state.assets) <= 0,
			CAPTURE_ASSETS_MS,
			() => new Promise((r) => setTimeout(r, 200)),
		);
		let ready = false;
		void this.view?.pipelinesReady().then(() => {
			ready = true;
		});
		await waited(
			() => ready || !this.view,
			CAPTURE_PIPELINES_MS,
			() => this.waitedFrames(1, 1000),
		);
		await this.waitedFrames(3, 2000);
		await waited(
			() => !this.view?.lightGridFilling?.(),
			CAPTURE_GRID_MS,
			() => this.waitedFrames(10, 2000),
		);
		const still = () => {
			this.stillNext = true;
		};
		for (let i = 0; i < TAA_FRAMES + 2; i++) {
			await this.waitedFrames(1, 1000, still);
			if (!this.view?.animates()) break;
		}
	}

	/** The video being recorded: see startRecording. */
	private recorder: {
		rec: VideoRecording;
		/**
		 * The frames a second the view is drawn at at least, whatever Frame
		 * rate caps it to; null (Match view), as the view is drawn.
		 */
		rate: number | null;
		/** MediaRecorder's way, should WebCodecs' fail before its first frame. */
		fallback: VideoPlan | null;
		/**
		 * The frames read back from the GPU as NV12 (videoRead.ts), not made
		 * from the canvas: WebGPU, with WebCodecs. Safari made a frame from a
		 * WebGPU canvas about 3 times a second on an M2 iPad Pro (rc.23).
		 */
		reader: Nv12Reader | null;
	} | null = null;
	/** The video's frames drawn into a texture of its size and read back from it: see readBack. */
	private recTexture = false;
	/** A video's size while it is counted down to and recorded, where it is not the view's: see fitTargets. */
	private recSize: CaptureSize | null = null;
	/** The canvas a video that size is drawn into and recorded from: see armRecording. */
	private recCanvas: HTMLCanvasElement | null = null;

	/**
	 * The element over the view that a countdown and the recording's badge
	 * are put in (the canvas's holder's own): in the page, so in no video.
	 */
	captureHost(): HTMLElement | null {
		return this.els?.holder.parentElement ?? null;
	}

	/** Whether a video can be another size than the view: the renderer draws into a second canvas (WebGPU). */
	recordsAtSize(): boolean {
		return !!this.view?.setRecordTarget;
	}

	/**
	 * The display's frames a second: its fastest pace seen, on this visit or
	 * kept from one before, 30 while the browser holds it there (Low Power
	 * Mode), and 60 until one is seen. Not the view's rate, which is slower
	 * while it draws only now and then: a video's rate was capped by that
	 * until rc.20, and an iPad recorded 12 frames a second.
	 */
	displayRate(): number {
		if (this.pace.capped) return 30;
		const fastest = this.pace.fastest ?? this.keptPace;
		return fastest !== null && fastest > 0 ? Math.round(1000 / fastest) : 60;
	}

	/**
	 * The view as a video will hold it, before one is recorded: the editor's
	 * marks hidden and, with a `size` that is not the view's, the place drawn
	 * that size. The renderer draws into a second canvas of that size, which
	 * the recorder reads, and shows it in the view's own, fitted inside it;
	 * the view's canvas is never resized, as a screenshot's is for its one
	 * frame. The camera takes the video's shape. Held through the countdown,
	 * so the targets that size are made and the picture settled before the
	 * first frame is recorded. Null, or a renderer with one canvas (WebGL2):
	 * the view's size.
	 */
	armRecording(size: CaptureSize | null): void {
		const { view, canvas, els } = this;
		if (!view || !canvas || !els) throw new Error("Nothing is drawn yet");
		if (this.state.capture || this.state.profiling) throw new Error("The view is busy");
		const own =
			size && view.setRecordTarget && (size.width !== canvas.width || size.height !== canvas.height)
				? size
				: null;
		if (own) {
			const to = document.createElement("canvas");
			to.width = own.width;
			to.height = own.height;
			// In the page, where every browser presents a canvas's frames to its
			// stream, and out of sight and of the way.
			to.setAttribute("aria-hidden", "true");
			to.style.cssText =
				"position:absolute;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none";
			els.holder.appendChild(to);
			try {
				view.setRecordTarget?.(to);
			} catch (err) {
				to.remove();
				throw err;
			}
			this.recCanvas = to;
			this.recSize = own;
		}
		this.setClean(true);
		this.set({ capture: { kind: "countdown" } });
		this.fitTargets();
		this.redraw();
	}

	/** The view as it was before armRecording: a countdown cancelled, or a recording over. */
	private disarm(): void {
		const to = this.recCanvas;
		this.recCanvas = null;
		if (this.recSize || this.recTexture) {
			this.recSize = null;
			this.recTexture = false;
			try {
				this.view?.setRecordRead?.(null);
				this.view?.setRecordTarget?.(null);
			} catch {
				// The view already gone.
			}
			this.fitTargets();
		}
		to?.remove();
		this.setClean(false);
		this.set({ capture: null });
		this.redraw();
	}

	/** A countdown cancelled: nothing is recorded, and the view is as it was. */
	cancelRecording(): void {
		if (this.state.capture?.kind === "countdown") this.disarm();
	}

	/** Whether this browser records video at all: WebCodecs, or MediaRecorder with a canvas's stream. */
	canRecord(): boolean {
		const env = browserVideoEnv();
		return !!env.encoderSupports || !!env.recorderSupports;
	}

	/** A recording asked for now, from the canvas it would be read from. */
	private videoAsk(asked: {
		format: VideoFormat;
		rate: VideoRate;
		quality: VideoQuality;
		size?: CaptureSize | null;
	}): VideoAsk | null {
		const canvas = this.canvas;
		if (!canvas) return null;
		const own = asked.size && this.view?.setRecordTarget ? asked.size : null;
		return {
			format: asked.format,
			rate: asked.rate,
			quality: asked.quality,
			size: own ?? { width: canvas.width, height: canvas.height },
			display: this.displayRate(),
		};
	}

	/** How a video asked for now would be recorded, and the formats offered here: for the menu. */
	async videoPlan(asked: {
		format: VideoFormat;
		rate: VideoRate;
		quality: VideoQuality;
		size?: CaptureSize | null;
	}): Promise<{ plan: VideoPlan | null; formats: VideoFormat[] }> {
		const ask = this.videoAsk(asked);
		if (!ask) return { plan: null, formats: ["auto"] };
		const env = browserVideoEnv();
		const [plan, formats] = await Promise.all([planVideo(ask, env), videoFormats(ask, env)]);
		return { plan, formats };
	}

	/**
	 * Records the view as it is drawn, the editor's marks hidden, until
	 * stopRecording: at `size` (armRecording, done here unless a countdown
	 * already has), in `format`, at `rate` frames a second at most, with
	 * `quality`'s bits, encoded as this device does best (planVideo). A
	 * frame is drawn every time meanwhile (see redraw's callback), at the
	 * video's rate at least whatever Frame rate caps the view to, or as the
	 * view is capped with Match view: a still view draws none otherwise,
	 * and the video would hold one frame. Resolves once it has begun, or at
	 * once where the countdown's view was put back meanwhile.
	 */
	async startRecording(asked: {
		format: VideoFormat;
		rate: VideoRate;
		quality: VideoQuality;
		size?: CaptureSize | null;
	}): Promise<void> {
		if (!this.view || !this.canvas) throw new Error("Nothing is drawn yet");
		if (this.state.capture?.kind !== "countdown") this.armRecording(asked.size ?? null);
		const canvas = this.recCanvas ?? this.canvas;
		const env = browserVideoEnv();
		let plan: VideoPlan | null;
		let fallback: VideoPlan | null = null;
		const ask: VideoAsk = {
			format: asked.format,
			rate: asked.rate,
			quality: asked.quality,
			size: { width: canvas.width, height: canvas.height },
			display: this.displayRate(),
		};
		try {
			plan = await planVideo(ask, env);
			if (plan?.engine === "webcodecs")
				fallback = await planVideo(ask, { ...env, encoderSupports: undefined });
		} catch (err) {
			if (this.state.capture?.kind === "countdown") this.disarm();
			throw err;
		}
		// Cancelled, or the view gone, while the browser was asked.
		if (this.state.capture?.kind !== "countdown" || (this.recCanvas ?? this.canvas) !== canvas)
			return;
		let rec: VideoRecording;
		let reader: Nv12Reader | null = null;
		try {
			if (!plan) throw new Error("This browser records no video");
			if (plan.engine === "webcodecs") {
				const gpu = this.readsBack() ? encoderRecording(plan, "gpu") : null;
				reader = gpu ? this.readBack(gpu, canvas) : null;
				if (gpu && !reader) void gpu.stop().catch(() => undefined);
				rec = gpu && reader ? gpu : encoderRecording(plan, "canvas");
			} else rec = streamRecording(plan, canvas);
		} catch (err) {
			if (plan?.engine === "webcodecs" && fallback) {
				this.unreadBack(reader);
				reader = null;
				rec = streamRecording(fallback, canvas);
				fallback = null;
			} else {
				this.unreadBack(reader);
				this.disarm();
				throw err;
			}
		}
		this.recorder = { rec, rate: asked.rate === "view" ? null : rec.plan.rate, fallback, reader };
		this.set({ capture: { kind: "video", since: Date.now() } });
		this.redraw(true);
	}

	/**
	 * A frame drawn while a video is recorded: to the recording. WebCodecs'
	 * failing before its first frame (a canvas it cannot read): MediaRecorder
	 * from then on.
	 */
	private videoFrame(now: number): void {
		const r = this.recorder;
		const canvas = this.recCanvas ?? this.canvas;
		if (!r || !canvas) return;
		if (!r.reader) r.rec.frame(canvas, now);
		if (r.rec.broken && r.rec.frames === 0 && r.fallback) {
			void r.rec.stop().catch(() => undefined);
			// Read back no more: MediaRecorder reads the canvas.
			if (r.reader) {
				this.unreadBack(r.reader);
				r.reader = null;
			}
			try {
				r.rec = streamRecording(r.fallback, canvas);
			} catch {
				// Nothing records: Stop saves nothing.
			}
			r.fallback = null;
		}
	}

	/**
	 * The frame about to be drawn read back for the video, where it is read
	 * back (readBack) and the video wants it; let go where every read back is
	 * still under way, so the view is never held up for one.
	 */
	private videoWants(now: number): void {
		const r = this.recorder;
		if (!r?.reader || !r.rec.wants) return;
		if (!r.rec.wants(now)) return;
		if (r.reader.free()) r.reader.ask(now);
		else r.rec.unread?.();
	}

	/**
	 * Frames read back from the GPU for `rec` (WebCodecs), where the view
	 * draws into a texture (WebGPU) and the browser makes a VideoFrame from
	 * NV12's bytes: the place drawn into a texture in place of `canvas`
	 * (armRecording's, its size; or the view's own, as it is sized), and
	 * shown in the view from there. Null: made from the canvas.
	 */
	private readBack(rec: VideoRecording, canvas: HTMLCanvasElement): Nv12Reader | null {
		const view = this.view;
		if (!view?.setRecordRead || !view.setRecordTarget) return null;
		let reader: Nv12Reader;
		try {
			reader = new Nv12Reader(rec.plan.size, (bytes, at, readMs) =>
				rec.pixels?.(bytes, at, readMs),
			);
			// armRecording's size, or the view's canvas's as it goes.
			view.setRecordTarget(
				canvas === this.recCanvas ? { width: canvas.width, height: canvas.height } : "view",
			);
			view.setRecordRead(reader);
		} catch {
			try {
				view.setRecordRead(null);
				view.setRecordTarget(this.recCanvas);
			} catch {
				// The view already gone.
			}
			return null;
		}
		this.recTexture = true;
		return reader;
	}

	/** Whether this view and browser read a video's frames back: see readBack. */
	private readsBack(): boolean {
		return !!this.view?.setRecordRead && !!this.view.setRecordTarget && makesNv12Frames();
	}

	/** Read back no more: the frames into the canvas again, as armRecording left it. */
	private unreadBack(reader: Nv12Reader | null): void {
		if (!reader) return;
		reader.destroy();
		if (!this.recTexture) return;
		this.recTexture = false;
		try {
			this.view?.setRecordRead?.(null);
			this.view?.setRecordTarget?.(this.recCanvas);
		} catch {
			// The view already gone.
		}
	}

	/** Ends the recording: the video, and what it was recorded as. Null with none under way. */
	async stopRecording(): Promise<{
		blob: Blob;
		type: VideoType;
		/** Frames a second in the file, where known (WebCodecs). */
		fps: number | null;
		/** How it went: also in the start log (Rendering › Inspect). */
		stats: RecordStats;
	} | null> {
		const r = this.recorder;
		if (!r) return null;
		this.recorder = null;
		const reader = r.reader;
		// The frames already sent read back and encoded first.
		const ending = (async () => {
			if (reader) {
				this.view?.setRecordRead?.(null);
				await reader.drain();
			}
			return r.rec.stop();
		})();
		// The view at its own size again at once, not after the file is put
		// together: the view may be going (dropRecording), and its next frame
		// must be one its own canvas takes.
		this.disarm();
		const got = await ending.finally(() => reader?.destroy());
		const fps = got.frames !== null && got.seconds > 0 ? got.frames / got.seconds : null;
		logStep("Video recorded", recordText(r.rec.plan, got.stats, got.seconds));
		return { blob: got.blob, type: got.type, fps, stats: got.stats };
	}

	/** The view is going: a recording under way ends, kept by no one, and a countdown's view is put back. */
	private dropRecording(): void {
		if (this.recorder) void this.stopRecording();
		else this.cancelRecording();
	}

	// -- input -------------------------------------------------------------------

	/** The view's keys, while it is in front: never while typing, nor with Ctrl or Cmd held. */
	private keys() {
		const typing = (e: KeyboardEvent) =>
			Boolean(
				(e.target as Element | null)?.closest?.("input, textarea, select, [contenteditable]"),
			) || Boolean(document.querySelector("dialog[open], .dialog-backdrop"));
		// A menu closes on the way down to here: whether one was open is noted first.
		let menuOpen = false;
		return {
			first: () => {
				menuOpen = document.querySelector('[role="menu"], [role$="dialog"]') !== null;
			},
			down: (e: KeyboardEvent) => {
				if (typing(e)) return;
				const turn = heard(e, TURNS);
				if (turn) {
					// With Num Lock off they are a list's arrows as well, which had them first.
					if (menuOpen || e.defaultPrevented) return;
					e.preventDefault();
					// Held, it steps on, or goes nearer: a side is looked at once.
					if (!e.repeat || turn.startsWith("step") || nearerBy(turn) !== null)
						this.turnView(turn, !e.repeat);
					return;
				}
				// The view's own keys are the actions' (viewActions.ts).
				const action = actionForKey(e);
				if (action && this.looksOnly && !this.mayAct(action)) return;
				// Esc first closes a menu, then lets go of what else is picked, then shows the whole place.
				if (action === "clear" && this.isolation && !this.drag) {
					if (menuOpen) return;
					if (this.leavesIsolated()) return this.showWhole();
				}
				if (e.ctrlKey || e.metaKey) {
					// Ctrl+L is taken from the browser, whose own is the address bar.
					if (!action) return;
					e.preventDefault();
					this.act(action);
					return;
				}
				if (action === "stats" || action === "pivot") {
					e.preventDefault();
					if (!e.repeat) this.act(action);
					return;
				}
				// While a part is dragged, as in Studio: R turns it about the up axis, T
				// tilts it, a quarter each press; Esc puts it back.
				if (this.drag && !e.altKey) {
					const way = heard(e, { quarter: HOLD.quarter, tilt: HOLD.tilt });
					if (way) {
						e.preventDefault();
						if (!e.repeat) this.turnDrag(way === "quarter" ? "R" : "T");
						return;
					}
					if (e.key === "Escape") {
						this.cancelDrag();
						return;
					}
				}
				const flies = flyCode(e.code);
				// A letter that is an action's flies only as the right button is held, where the two meet.
				const taken = action !== null || heard(e, PLACE) !== null;
				if (flies && !e.altKey && (this.rightHeld || !taken)) {
					this.held.add(flies);
					this.fly();
					return;
				}
				if (action) this.act(action);
			},
			up: (e: KeyboardEvent) => {
				const flies = flyCode(e.code);
				if (flies) this.held.delete(flies);
			},
			blur: () => this.held.clear(),
		};
	}

	/** The mouse's right button is down over the view. */
	private rightHeld = false;

	/** The box a left-drag draws, over the canvas; there only while it is drawn. */
	private marquee: HTMLElement | null = null;

	private hideMarquee(): void {
		this.marquee?.remove();
		this.marquee = null;
	}

	/**
	 * The mouse: a click picks, as below. A left-drag draws a box and picks each
	 * part whose centre is inside it, and with Shift adds them to what is
	 * picked. Alt and a left-drag orbits round the point looked at (with Shift, pans), right-drag looks,
	 * and middle-drag, or Shift and a right-drag, pans. Scroll zooms.
	 *
	 * Touch and pen: one finger orbits, or pans with Shift held, two fingers
	 * pinch and pan, a tap picks and a long press picks as Alt and a click do.
	 *
	 * The menu for what is picked (viewMenu.ts): a long press let go without
	 * moving, or a right-click with no drag, opens it there. A right-drag still
	 * looks. The press picks first, as a click would, unless what is under it
	 * is picked or in something picked.
	 *
	 * A press that moves no more than DRAG is a click: the GPU's pick, of the
	 * highest Model in Workspace there, or with Alt the part. With Settings'
	 * `altClickSteps`, Alt picks one Model further in instead, and Ctrl and Alt
	 * the part, added or taken out. Ctrl, Cmd or
	 * Shift adds what it picks to what is picked, or takes it out, as Studio's
	 * viewport does.
	 *
	 * With no tool, nothing picks: no click, box, long press or hover outline,
	 * and a left-drag does nothing. The camera's drags all stay.
	 *
	 * On a phone held sideways a touch may also be a stick's (floatSticks). A
	 * handle or a picked part under it is dragged first, and Box draws its box;
	 * let go where it landed it is a tap, or after a while a long press; and
	 * with a second finger it is a pinch. Only then is it the stick's.
	 */
	private attach(el: HTMLCanvasElement): void {
		const right = (e: PointerEvent) => {
			this.rightHeld = e.pointerType === "mouse" && (e.buttons & 2) !== 0;
		};
		for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const)
			el.addEventListener(type, right);
		const pointers = new Map<number, { x: number; y: number }>();
		// The pointers that hold the view drawing every frame: see pointerdown.
		const holding = new Set<number>();
		let moved = 0;
		let mode: DragMode = "orbit";
		// A drag of the camera by a mouse's button or a pen: what it does is by the keys as it goes on.
		let keyed: KeyedDrag | null = null;
		const taps = new PenTaps();
		/** The next step of a pinch is its first. */
		let pinches = true;
		const fingers = new TwoFingers();
		// Where a left-drag's box started, and whether it adds to what is picked.
		let start: { x: number; y: number; adding: boolean } | null = null;
		// Every pressed pointer's samples, which move the camera once a frame: see resample.ts.
		const drags = new DragResampler();
		// What a press on a part or its pivot holds, and whether it has moved far enough to drag it.
		let grip: Grip | null = null;
		// A press whose part the view is still being asked for: a drag of it waits, and `up` is where it was let go meanwhile.
		let asked: { up: { x: number; y: number } | null } | null = null;
		let dragging = false;
		/** The box from where the drag started to the pointer, in CSS pixels from the canvas's corner. */
		const boxTo = (from: { x: number; y: number }, e: PointerEvent) => {
			const r = el.getBoundingClientRect();
			return {
				r,
				rect: rectBetween(from.x - r.left, from.y - r.top, e.clientX - r.left, e.clientY - r.top),
			};
		};
		/** `e` as a press of `button`. */
		const held = (
			{ pointerType, shiftKey, altKey, ctrlKey, metaKey }: PointerEvent,
			button: number,
		) => ({ button, pointerType, shiftKey, altKey, ctrlKey, metaKey });
		const drawBox = (from: { x: number; y: number }, e: PointerEvent) => {
			const holder = el.parentElement;
			if (!holder || this.hidden("marquee")) return;
			if (!this.marquee) {
				this.marquee = document.createElement("div");
				this.marquee.className = "vp-marquee";
				holder.append(this.marquee);
			}
			const { rect } = boxTo(from, e);
			const s = this.marquee.style;
			s.left = `${el.offsetLeft + rect.left}px`;
			s.top = `${el.offsetTop + rect.top}px`;
			s.width = `${rect.right - rect.left}px`;
			s.height = `${rect.bottom - rect.top}px`;
		};
		const takeBox = (from: { x: number; y: number; adding: boolean }, e: PointerEvent) => {
			const { r, rect } = boxTo(from, e);
			// Each part's outermost Model, as a click takes it, and the parts no Model holds.
			const parts = partsInRect(this.words, this.shot(r), rect);
			const { outline } = this.place ?? {};
			const inside = !outline
				? parts
				: this.isolation
					? [...new Set(parts.map((part) => this.clickTarget(part, "top")))]
					: boxTargets(outline, this.workspace, parts);
			if (from.adding && inside.length === 0) return;
			this.pickHere(from.adding ? addTo(this.selection, inside) : inside);
		};
		// A touch held still picks as Alt and a click do, where a touch screen has
		// no Alt, and let go there opens the menu for what is picked.
		let press: ReturnType<typeof setTimeout> | undefined;
		let pressed = false;
		// What the long press found under the finger, once the GPU has said: -1 for nothing, null where nothing picks.
		let pressing: Promise<number | null> | null = null;
		// This press closed the menu: it is not a tap on the view.
		let closing = false;
		const unpress = () => {
			clearTimeout(press);
			press = undefined;
		};
		const idAt = (x: number, y: number) => {
			const box = el.getBoundingClientRect();
			// The pixel of what is drawn: the canvas's, or a video's frame's.
			const at = viewPixel(x - box.left, y - box.top, box, el, this.recSize);
			if (!at) return Promise.resolve(-1);
			// By the camera as it is now, which may have moved by the answer.
			const [eye, d] = [this.eye(), this.rayAt(x - box.left, y - box.top, box)];
			return this.pickId(at[0], at[1]).then((id) =>
				id < 0 || this.partAlong(eye, d, id) ? id : -1,
			);
		};
		// The mouse over the view outlines, faintly, what a click there would pick:
		// a ray against the parts' own shapes, once a frame while it moves.
		let aim: { x: number; y: number; alt: boolean; ctrl: boolean } | null = null;
		let aiming = 0;
		// The part the ray last met, -1 for none: a step down moves on after each click.
		let aimed = -1;
		// And the numbering it was met in: in another, the number is another part's.
		let aimedIn = 0;
		const hoverAimed = () => {
			this.setHover(
				aim && aimed >= 0 && aimedIn === this.numbering
					? this.clickTarget(aimed, this.reachFor(aim.alt, aim.ctrl))
					: null,
			);
		};
		// `toggle` is Ctrl (Cmd on a Mac) or Shift: what the click reaches joins what is
		// picked, or leaves it, rather than replacing it.
		const pickAt = async (x: number, y: number, reach: Reach, toggle = false) => {
			if (this.state.probe.armed) {
				this.probeHere(x, y);
				return;
			}
			// Picking a reference in Properties: what is under it is offered to that.
			if (this.view && refPicking()) {
				const id = await idAt(x, y);
				offerRefPick(id >= 0 ? this.refCandidates(id, reach) : []);
				return;
			}
			if (!this.view || !picks(this.state.tool)) return;
			const numbering = this.numbering;
			const id = await idAt(x, y);
			if (numbering !== this.numbering) return;
			if (!toggle) this.pickHere(id >= 0 ? [this.clickTarget(id, reach)] : []);
			else if (id >= 0) {
				const target = this.clickTarget(id, reach);
				this.pickHere(
					this.selection.includes(target)
						? this.selection.filter((i) => i !== target)
						: [...this.selection, target],
				);
			}
			// What the next click would pick, which a step down has just moved.
			if (aim) hoverAimed();
		};
		/**
		 * A press that opens the menu: picks what is under it as a click with
		 * `reach` would, unless it is picked or in something picked already.
		 * Answers the part under it, -1 for none (empty space, Terrain or the
		 * sky), null where nothing picks: no tool, or the probe armed.
		 */
		/** The menu at a press on `part`: for what is picked, or on nothing for adding to Workspace. */
		const menuAt = (x: number, y: number, part: number | null, touch: boolean) => {
			if (part === null) return;
			if (part >= 0) this.openMenu(x, y, part, touch);
			else this.openSpaceMenu(x, y, touch);
		};
		const pressAt = async (
			x: number,
			y: number,
			reach: Reach,
			adding: boolean,
		): Promise<number | null> => {
			if (this.state.probe.armed) {
				this.probeHere(x, y);
				return null;
			}
			// No menu while a reference is picked: a tap is what picks.
			if (!this.view || !picks(this.state.tool) || refPicking()) return null;
			const numbering = this.numbering;
			const id = await idAt(x, y);
			if (numbering !== this.numbering) return null;
			this.pickForMenu(id, reach, adding);
			if (aim) hoverAimed();
			return id;
		};
		/**
		 * The camera moved by the pointers' steps, as the drag in hand says: a part
		 * held, a box or no tool move nothing. Answers whether it moved.
		 *
		 * Two pointers pinch by both at once: the camera's distance by the change
		 * of their spread, once that is meant (`TwoFingers`), and the pan by their middle's move. Each finger's
		 * pointermove zoomed and panned on its own before, so a pinch went
		 * "finger A, finger B" in turn and wobbled; the products of the spreads'
		 * ratios and the halves of each finger's moves add up to the same.
		 */
		const steering = () => !grip && mode !== "box" && mode !== "none";
		const steer = (steps: Step[] | null): boolean => {
			if (!steps || !steering()) return false;
			if (steps.length === 2) {
				const [a, b] = steps;
				const was = Math.hypot(a.from.x - b.from.x, a.from.y - b.from.y);
				const now = Math.hypot(a.to.x - b.to.x, a.to.y - b.to.y);
				const dx = (a.to.x - a.from.x + b.to.x - b.from.x) / 2;
				const dy = (a.to.y - a.from.y + b.to.y - b.from.y) / 2;
				const factor = fingers.step(was, now, dx, dy, performance.now());
				if (factor !== 1) {
					// Another pinch is one the fingers were lifted for: a rest at a wall does not open it.
					this.zoomBy(factor, "hand", pinches);
					pinches = false;
				}
				this.pan(dx, dy);
				return true;
			}
			let dx = 0;
			let dy = 0;
			for (const s of steps) {
				dx += s.to.x - s.from.x;
				dy += s.to.y - s.from.y;
			}
			if (mode === "pan") this.drawAlong(dx, dy);
			else if (mode === "zoom" && keyed) {
				const r = el.getBoundingClientRect();
				this.zoomTo(heldZoom(dx, dy), keyed.at.x - r.left, keyed.at.y - r.top, !keyed.begun);
				keyed.begun = true;
			} else if (mode === "look") this.look(dx, dy);
			else this.orbit(dx, dy);
			return true;
		};
		this.cameraStep = (now) => {
			if (drags.size === 0) return false;
			// A part held or a box drawn: the frames are theirs, and the camera
			// asks for none, or a box would redraw the place every frame again.
			if (!steering()) {
				drags.skip();
				return false;
			}
			steer(drags.frame(now));
			return drags.behind();
		};
		/**
		 * What is left of the pointers' moves, applied at once: before a press or
		 * a release changes the gesture, so each part of it moves the camera as
		 * it did, and nothing is lost when a finger lifts.
		 */
		const flush = () => {
			if (steer(drags.flush())) this.redraw();
		};
		/** Each sample the browser took for a move, oldest first: the coalesced ones, where it gives them. */
		const samplesOf = (e: PointerEvent) => {
			const list = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
			const samples = list.map((c) => ({ t: c.timeStamp, x: c.clientX, y: c.clientY }));
			// The event's own place last, so the drag ends exactly where the
			// pointermoves said; at the last coalesced one's time, which a browser
			// stamping the event when it was sent would put after it, a pause.
			const last = samples.at(-1);
			if (last) {
				last.x = e.clientX;
				last.y = e.clientY;
			} else samples.push({ t: e.timeStamp, x: e.clientX, y: e.clientY });
			return samples;
		};
		el.addEventListener("pointermove", (e) => {
			if (e.pointerType !== "mouse" || pointers.size > 0) return;
			// Over a handle, or the pivot's mark, a press drags it: each says so first.
			const r = el.getBoundingClientRect();
			const x = e.clientX - r.left;
			const y = e.clientY - r.top;
			const on = this.handleGrip(x, y, r, false, { x: e.clientX, y: e.clientY, both: false });
			this.setHandleHover(on);
			this.setPivotHover(!on && this.pivotGrip(x, y, r) !== null);
			// With no tool nothing is picked, so nothing is outlined as if it would be.
			if (!picks(this.state.tool)) {
				aim = null;
				aimed = -1;
				return;
			}
			aim = { x: e.clientX, y: e.clientY, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey };
			if (aiming) return;
			aiming = requestAnimationFrame(() => {
				aiming = 0;
				if (!aim || !this.place || pointers.size > 0 || !picks(this.state.tool)) return;
				const box = el.getBoundingClientRect();
				const [x, y] = [aim.x - box.left, aim.y - box.top];
				aimed = this.onPicture(x, y, box)
					? (this.partAlong(this.eye(), this.rayAt(x, y, box))?.id ?? -1)
					: -1;
				aimedIn = this.numbering;
				hoverAimed();
			});
		});
		el.addEventListener("pointerleave", () => {
			aim = null;
			aimed = -1;
			this.setHover(null);
			if (!this.drag) {
				this.setPivotHover(false);
				this.setHandleHover(null);
			}
		});
		el.addEventListener("contextmenu", (e) => e.preventDefault());
		// Twice on something made in Shapes: it is changed there.
		el.addEventListener("dblclick", (e) => {
			const { tool, tiling, probe } = this.state;
			if (!this.place?.stamp || tiling || this.away || probe.armed || refPicking()) return;
			if (!picks(tool) || e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey)
				return;
			const box = el.getBoundingClientRect();
			const ray = this.rayAt(e.clientX - box.left, e.clientY - box.top, box);
			const hit = this.partAlong(this.eye(), ray);
			const row = hit ? this.shapeOver(hit.id) : -1;
			if (row >= 0) this.editShapes({ stamp: this.place.stamp, items: [row] });
		});
		// A touch the view takes after all: a stick's, or a line's, that is the first finger of a pinch.
		const take = (id: number, type: string, t: number, x: number, y: number) => {
			pointers.set(id, { x, y });
			drags.down(id, type, t, x, y);
			holding.add(id);
			this.hold(true);
		};
		this.viewHands = {
			take,
			letGo: () => {
				unpress();
				drags.skip();
				for (const id of pointers.keys()) {
					drags.up(id);
					if (holding.delete(id)) this.hold(false);
				}
				pointers.clear();
				this.thumbs.clear();
				asked = null;
				grip = null;
				dragging = false;
				start = null;
			},
		};
		this.attachSticks(el, {
			free: () => pointers.size === 0,
			pick: (x, y) => void pickAt(x, y, this.reachFor(false)),
			menu: (x, y) =>
				void pressAt(x, y, this.reachFor(true), false).then((part) => menuAt(x, y, part, true)),
			under: async (x, y) => {
				if (!this.view || !picks(this.state.tool) || this.state.probe.armed || refPicking())
					return null;
				const numbering = this.numbering;
				const id = await idAt(x, y);
				return id >= 0 && numbering === this.numbering
					? this.clickTarget(id, this.reachFor(true))
					: null;
			},
			take,
		});
		let another = () => undefined as void;
		/** A drag of what is in hand begun, from where the pointer is. */
		const dragOn = (at: { x: number; y: number }, finger: boolean) => {
			if (!grip) return;
			dragging = true;
			this.dragFinger = finger;
			this.beginDrag(grip, at);
		};
		/**
		 * Which part a press is on, asked of the view as a tap asks it: a ray
		 * takes one of two that meet there, and the drag would move the
		 * neighbour of what a tap picks. A frame or two, less than a press takes
		 * to be a drag; one that is quicker waits for it.
		 */
		const askWhich = (e: PointerEvent, gripOf: (seen: number) => Grip | null) => {
			const own: NonNullable<typeof asked> = { up: null };
			asked = own;
			const { numbering } = this;
			const finger = e.pointerType !== "mouse";
			const answered = (seen: number | null) => {
				if (asked !== own) return;
				asked = null;
				const was = grip;
				// Not told, or of a place that is another by now: as the ray has it.
				const now = seen === null || numbering !== this.numbering ? was : gripOf(seen);
				const { up } = own;
				if (up) {
					grip = now;
					if (now) {
						dragOn(up, finger);
						if (this.drag) this.dragTo(up.x, up.y);
						void this.endDrag();
					}
					grip = null;
					dragging = false;
					return;
				}
				// The camera is on its way already.
				if (!was && moved > DRAG && mode !== "box") return;
				grip = now;
				if (!was !== !now) another();
				const at = pointers.get(e.pointerId);
				if (now && moved > DRAG && at) dragOn(at, finger);
			};
			idAt(e.clientX, e.clientY).then(answered, () => answered(null));
		};
		el.addEventListener("pointerdown", (e) => {
			if (this.thumbs.has(e.pointerId)) return;
			// The gesture so far, finished as it was: a finger joining an orbit turns it into a pinch.
			flush();
			el.setPointerCapture(e.pointerId);
			pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
			drags.down(e.pointerId, e.pointerType, e.timeStamp, e.clientX, e.clientY);
			moved = 0;
			pressed = false;
			pressing = null;
			// The menu closes at a press anywhere else, this one included, before
			// it reaches here: that press picks nothing. A drag from it still moves the camera.
			if (pointers.size === 1) closing = performance.now() - this.menuShut < 100;
			asked = null;
			// A second finger pinches and pans, Box or not.
			// A pen with its button held may say its tip is what is down.
			const button = e.pointerType === "pen" && (e.buttons & 2) > 0 ? 2 : e.button;
			const does = (): DragMode => {
				if (pointers.size > 1 && e.pointerType !== "mouse") return "orbit";
				const drag = dragMode(held(e, button), this.state.tool, this.state.boxSelect);
				// Nothing is picked in a second view: a mouse's own drag turns it.
				return this.looksOnly && drag === "none" ? (e.shiftKey ? "pan" : "orbit") : drag;
			};
			mode = does();
			pinches = true;
			fingers.reset();
			// A handle pressed drags it; a part pressed, with editing on, drags rather
			// than drawing a box, whatever the tool, as in Studio. A finger drags only
			// what is picked, and orbits (or with Box, draws a box) over the rest, as
			// does a pen, and that not what it picked a moment ago. A second finger
			// lets go of a drag not yet begun.
			const holds = e.pointerType !== "pen" || taps.holds(e.timeStamp, this.selection);
			if (pointers.size === 1) {
				dragging = false;
				const r = el.getBoundingClientRect();
				const x = e.clientX - r.left;
				const y = e.clientY - r.top;
				const finger = e.pointerType !== "mouse";
				grip =
					button === 0 && !e.altKey && holds
						? this.handleGrip(x, y, r, finger, {
								x: e.clientX,
								y: e.clientY,
								both: e.ctrlKey || e.metaKey,
							})
						: null;
				// A finger has no hover: the handle it took says so from the press.
				if (finger) this.setHandleHover(grip);
				// Ctrl, Cmd or Shift on a part adds it or takes it out, as in Studio: no drag.
				const plain = !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey;
				if (!grip && button === 0 && plain && holds) {
					const reach = this.reachFor(false);
					grip = this.gripAt(x, y, r, reach, finger);
					if (this.state.editable && picks(this.state.tool) && !grip?.byPivot)
						askWhich(e, (seen) => this.gripAt(x, y, r, reach, finger, seen));
				}
			} else if (grip && !dragging) grip = null;
			const begins = () => {
				if (grip) mode = "none";
				const at = { x: e.clientX, y: e.clientY };
				keyed = grip || pointers.size > 1 ? null : KeyedDrag.of(held(e, button), mode, at);
				if (keyed) ({ mode } = keyed);
				// Drawn every frame only while the camera can move. A box is drawn over
				// the view and changes nothing in it: held, a box redrew the whole place
				// each frame for nothing, and a large place stalled as the drag began.
				const moves = (mode !== "box" && mode !== "none") || pointers.size > 1;
				if (moves && !holding.has(e.pointerId)) {
					holding.add(e.pointerId);
					this.hold(true);
				} else if (!moves && holding.delete(e.pointerId)) this.hold(false);
				// A finger's box adds to what is picked, as Box's taps do.
				start =
					mode === "box"
						? {
								x: e.clientX,
								y: e.clientY,
								adding: e.shiftKey || e.ctrlKey || e.metaKey || e.pointerType !== "mouse",
							}
						: null;
			};
			begins();
			// The part is another than the ray said: the press is of that, or of none.
			another = () => {
				drags.skip();
				mode = does();
				begins();
			};
			this.hideMarquee();
			unpress();
			// A pen held still with a key down is about to move the view by it.
			const waits =
				e.pointerType === "touch" ||
				(e.pointerType === "pen" && !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey));
			const hasMenu = picks(this.state.tool) || this.state.sketching !== null;
			if (pointers.size === 1 && waits && hasMenu && !closing) {
				const { clientX: x, clientY: y } = e;
				press = setTimeout(() => {
					press = undefined;
					if (moved > DRAG || pointers.size !== 1) return;
					pressed = true;
					// Picked now, as Alt and a click pick, so the finger sees what the menu is for.
					pressing = pressAt(x, y, this.reachFor(true), this.state.boxSelect);
				}, LONG_PRESS);
			}
		});
		el.addEventListener("pointermove", (e) => {
			const last = pointers.get(e.pointerId);
			if (!last) return;
			const dx = e.clientX - last.x;
			const dy = e.clientY - last.y;
			moved += Math.abs(dx) + Math.abs(dy);
			// Pressed with Ctrl, it is a click until it has gone as far as a drag, and then no more.
			const waited = keyed?.waits ?? false;
			if (waited) moved = 0;
			const now = { x: e.clientX, y: e.clientY };
			if (keyed?.goes(held(e, keyed.button), last, now, DRAG)) {
				// As far as it had come, by what it did; and from there the other.
				flush();
				({ mode } = keyed);
				if (waited) moved = DRAG + 1;
				// The camera is drawn as it moves from here: see pointerdown.
				if (!holding.has(e.pointerId)) {
					holding.add(e.pointerId);
					this.hold(true);
				}
			}
			if (moved > DRAG) unpress();
			pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
			drags.move(e.pointerId, samplesOf(e));
			if (asked && moved > DRAG && (grip || mode === "box")) return;
			if (grip) {
				if (!dragging && moved > DRAG)
					dragOn({ x: e.clientX, y: e.clientY }, e.pointerType !== "mouse");
				// Esc may have put it back already: then the press does nothing more.
				if (dragging && this.drag) this.dragTo(e.clientX, e.clientY);
				else if (dragging) this.state.tiling?.dragTo(e.clientX, e.clientY);
				return;
			}
			if (mode === "box") {
				if (start && moved > DRAG) drawBox(start, e);
				return;
			}
			// A left-drag with no tool moves nothing, as in Studio.
			if (mode === "none") return;
			// The camera moves at the next frame, by `steer`, to where the pointers were then.
			this.redraw();
		});
		el.addEventListener("pointerup", (e) => {
			if (!pointers.has(e.pointerId)) return;
			// The rest of the drag at once: a release loses none of it.
			flush();
			pointers.delete(e.pointerId);
			drags.up(e.pointerId);
			if (holding.delete(e.pointerId)) this.hold(false);
			unpress();
			this.hideMarquee();
			if (e.pointerType !== "mouse") this.setHandleHover(null);
			if (asked && grip && moved > DRAG && pointers.size === 0) {
				asked.up = { x: e.clientX, y: e.clientY };
				grip = null;
				return;
			}
			asked = null;
			if (grip && pointers.size === 0) {
				const was = dragging;
				const onHandle = grip.handle !== undefined || grip.tile !== undefined;
				if (!was && grip.tile) this.state.tiling?.tap(grip.tile.id);
				grip = null;
				dragging = false;
				if (was) {
					void this.endDrag();
					return;
				}
				// A tap on a handle leaves what is picked as it is, as a click on one does in
				// Studio: it picked what was under it, and a picked Folder's handles went.
				if (onHandle) return;
			}
			const from = start;
			start = null;
			if (mode === "box" && from && moved > DRAG && e.button === 0) {
				takeBox(from, e);
				return;
			}
			// A long press has picked already. Let go where it was held, it opens
			// the menu there, for what is picked; the click the release sends is not a choice from it.
			if (pressed) {
				const held = pressing;
				pressing = null;
				if (!held || pointers.size > 0 || moved > DRAG) return;
				swallowNextClick();
				const { clientX: x, clientY: y } = e;
				void held.then((part) => menuAt(x, y, part, true));
				return;
			}
			// A right-click with no drag: the same menu, after picking as a click would.
			if (e.button === 2 && pointers.size === 0 && moved <= DRAG && !closing) {
				const { clientX: x, clientY: y } = e;
				const reach = this.reachFor(e.altKey, e.ctrlKey || e.metaKey);
				const touch = e.pointerType !== "mouse";
				void pressAt(x, y, reach, false).then((part) => menuAt(x, y, part, touch));
				return;
			}
			if (closing || pointers.size > 0 || moved > DRAG || e.button !== 0) return;
			if (e.pointerType === "pen") taps.tapped(e.timeStamp, this.selection);
			void pickAt(
				e.clientX,
				e.clientY,
				this.reachFor(e.altKey, e.ctrlKey || e.metaKey),
				// Ctrl, Cmd or Shift adds or takes away, as Studio's viewport does; with
				// Box on, a finger's tap does too.
				clickAdds(e, this.state.boxSelect),
			);
		});
		el.addEventListener("pointercancel", (e) => {
			if (!pointers.has(e.pointerId)) return;
			// The moves before it stand, as they did when each moved the camera itself.
			flush();
			drags.up(e.pointerId);
			unpress();
			pressing = null;
			this.hideMarquee();
			start = null;
			if (dragging) this.cancelDrag();
			this.setHandleHover(null);
			asked = null;
			grip = null;
			dragging = false;
			pointers.delete(e.pointerId);
			if (holding.delete(e.pointerId)) this.hold(false);
		});
		// What scrolling does: Settings' "Scrolling the graph" and the two flips,
		// read again after a pause.
		let scrollAt = Number.NEGATIVE_INFINITY;
		let scrollPans = false;
		/** The last of them zoomed. */
		let turned = false;
		// Automatic, on a machine whose wheel zooms: a trackpad's fingers still orbit.
		let senses = false;
		const trackpad = new TrackpadSense();
		let flips = { flipX: false, flipY: false };
		const mac = isMac();
		// Safari's trackpad pinch: see GesturePinch. Each event is cancelled, so
		// no Ctrl+wheel follows it and the page does not zoom. Fingers on the
		// glass pinch by their pointers, above, so a gesture with any pointer
		// pressed (an iPad's two fingers) moves nothing here.
		const pinch = new GesturePinch();
		type SafariGesture = Event & { scale: number };
		el.addEventListener("gesturestart", (e) => {
			e.preventDefault();
			if (pointers.size > 0) pinch.end();
			else pinch.start((e as SafariGesture).scale);
			pinches = true;
		});
		el.addEventListener("gesturechange", (e) => {
			e.preventDefault();
			if (pointers.size > 0) return;
			const factor = pinch.change((e as SafariGesture).scale);
			if (factor === 1) return;
			this.zoomBy(factor, "hand", pinches);
			pinches = false;
			this.redraw();
		});
		el.addEventListener("gestureend", (e) => {
			e.preventDefault();
			pinch.end();
		});
		el.addEventListener(
			"wheel",
			(e) => {
				e.preventDefault();
				// The pinch's own wheels, should any come: the gesture events have it.
				if (pinch.active) return;
				if (e.timeStamp - scrollAt > 500) {
					const prefs = readPreferences();
					scrollPans = wheelAction(prefs.wheel) === "pan";
					senses = prefs.wheel === "auto" && !scrollPans;
					flips = { flipX: prefs.flipOrbitX, flipY: prefs.flipOrbitY };
				}
				const again = e.timeStamp - scrollAt > TURNS_ON;
				scrollAt = e.timeStamp;
				const fingers = trackpad.read(e) && senses;
				const way = { ...flips, mac, fingers };
				const pans = scrollPans || fingers;
				const { deltaX, deltaY, deltaMode } = e;
				this.scrolled = { e: { deltaX, deltaY, deltaMode }, pans, way };
				const scroll = wheelScroll(e, el.clientHeight, pans, way);
				if (scroll.kind === "speed") {
					if (scroll.d !== 0)
						this.setSpeed(this.state.speed * (scroll.d > 0 ? 1 / SPEED_NOTCH : SPEED_NOTCH));
					return;
				}
				if (scroll.kind === "zoom")
					this.zoomBy(scroll.factor, scroll.pinch ? "hand" : "wheel", again || !turned);
				else if (scroll.kind === "pan") this.pan(scroll.dx, scroll.dy);
				else this.orbit(scroll.dx, scroll.dy);
				turned = scroll.kind === "zoom";
				this.redraw();
			},
			{ passive: false },
		);
	}

	/**
	 * The floating sticks' touches, heard before the view's own: see `attach`.
	 * A touch that is a stick's is in `thumbs`, and in none of the view's.
	 */
	private attachSticks(
		el: HTMLCanvasElement,
		view: {
			/** No finger is on the view itself. */
			free: () => boolean;
			pick: (x: number, y: number) => void;
			menu: (x: number, y: number) => void;
			/** What a long press at `x`, `y` would pick. */
			under: (x: number, y: number) => Promise<number | null>;
			take: (id: number, type: string, t: number, x: number, y: number) => void;
		},
	): void {
		const { thumbs } = this;
		thumbs.clear();
		const waits = new Map<number, ReturnType<typeof setTimeout>>();
		/** The touches the menu closed at: not taps on the view. */
		const closed = new Set<number>();
		const settle = (id: number) => {
			clearTimeout(waits.get(id));
			if (waits.delete(id)) this.setHover(null);
			return closed.delete(id);
		};
		/** Whether the press takes hold of a handle, or of what is picked. */
		const grips = (e: PointerEvent) => {
			const r = el.getBoundingClientRect();
			const [x, y] = [e.clientX - r.left, e.clientY - r.top];
			const press = { x: e.clientX, y: e.clientY, both: false };
			return (
				this.handleGrip(x, y, r, true, press) !== null ||
				this.gripAt(x, y, r, this.reachFor(false), true) !== null
			);
		};
		el.addEventListener("pointerdown", (e) => {
			if (!this.pad || e.pointerType === "mouse") return;
			const stick = this.pad.at(e.clientX, e.clientY);
			if (view.free()) {
				const first = thumbs.joined(stick, e.timeStamp);
				if (first) {
					settle(first.id);
					view.take(first.id, e.pointerType, first.since, first.at.x, first.at.y);
					return;
				}
			}
			// Box's own chip is there with Select alone: with another tool the sticks stay.
			const boxes = this.state.boxSelect && this.state.tool === "select";
			if (!stick || !view.free() || boxes || grips(e)) return;
			if (!thumbs.down(e.pointerId, stick, e.clientX, e.clientY, e.timeStamp)) return;
			el.setPointerCapture(e.pointerId);
			// The touch's own default goes (below), and with it a field's giving up the keyboard.
			const field = document.activeElement;
			if (field instanceof HTMLElement && field.matches("input, textarea")) field.blur();
			if (performance.now() - this.menuShut < 100) closed.add(e.pointerId);
			const { pointerId: id, clientX: x, clientY: y } = e;
			// Held still: outlined, not picked, so a thumb that only rested before it
			// flew has changed nothing. Let go there, it picks and opens the menu.
			const held = setTimeout(() => {
				void view.under(x, y).then((target) => {
					if (waits.get(id) === held) this.setHover(target);
				});
			}, LONG_PRESS);
			waits.set(id, held);
		});
		el.addEventListener("pointermove", (e) => {
			if (thumbs.move(e.pointerId, e.clientX, e.clientY)?.flying) settle(e.pointerId);
		});
		el.addEventListener("pointerup", (e) => {
			const thumb = thumbs.up(e.pointerId);
			if (!thumb) return;
			const shut = settle(thumb.id);
			if (thumb.flying || shut) return;
			if (e.timeStamp - thumb.since < LONG_PRESS) view.pick(e.clientX, e.clientY);
			else view.menu(e.clientX, e.clientY);
		});
		el.addEventListener("pointercancel", (e) => {
			if (thumbs.up(e.pointerId)) settle(e.pointerId);
		});
		// Safari's own press (a selection, its loupe, a zoom), kept off as useFade
		// keeps it off the sticks drawn in their places: through the touch's default.
		// No click follows such a touch, so the menu has none to let by.
		const hold = (e: TouchEvent) => {
			const { pad } = this;
			if (pad && [...e.changedTouches].some((t) => pad.at(t.clientX, t.clientY) !== null))
				e.preventDefault();
		};
		el.addEventListener("touchstart", hold, { passive: false });
		el.addEventListener(
			"touchmove",
			(e) => {
				if (thumbs.size > 0) e.preventDefault();
			},
			{ passive: false },
		);
	}

	/** A click on an axis's end looks along it; a drag orbits. */
	private attachGizmo(gizmo: HTMLElement): void {
		let down: {
			x: number;
			y: number;
			moved: number;
			axis?: string;
			/** A finger, where it landed: until it goes somewhere it means an end, and turns nothing. */
			tip: { x: number; y: number } | null;
		} | null = null;
		/** Shows the end that letting go takes, and says it: a finger is over it. */
		const show = (axis: string | undefined) => {
			for (const [id, { g }] of this.gizmoEls?.ends ?? [])
				g.classList.toggle("vp-gizmo-held", id === axis);
			const words = axis && this.gizmoEls?.ends.get(axis)?.g.getAttribute("data-name");
			if (words) sayAtHand({ words, ms: 1200 });
		};
		const drawn = () =>
			[...gizmo.querySelectorAll<SVGGElement>("[data-axis]")].map((end) => {
				const box = end.querySelector("circle")!.getBoundingClientRect();
				const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
				return { id: end.dataset.axis!, x, y };
			});
		gizmo.onpointerdown = (e) => {
			// Another finger beside one that turns it: nobody's.
			if (down) return;
			const finger = e.pointerType === "touch";
			// Which end was pressed, read now: once the gizmo has the pointer, events are its own.
			const axis = finger
				? (endUnder(e.clientX, e.clientY, drawn()) ?? undefined)
				: (e.target as Element).closest?.<SVGGElement>("[data-axis]")?.dataset.axis;
			gizmo.setPointerCapture(e.pointerId);
			const at = { x: e.clientX, y: e.clientY };
			down = { ...at, moved: 0, axis, tip: finger ? at : null };
			if (finger) show(axis);
			this.hold(true);
		};
		gizmo.onpointermove = (e) => {
			if (!down) return;
			if (down.tip) {
				if (Math.hypot(e.clientX - down.tip.x, e.clientY - down.tip.y) < FINGER_SLOP) return;
				// From here on, and not with a leap from where it landed.
				down = { x: e.clientX, y: e.clientY, moved: FINGER_SLOP, tip: null };
				show(undefined);
				return;
			}
			const dx = e.clientX - down.x;
			const dy = e.clientY - down.y;
			down.moved += Math.abs(dx) + Math.abs(dy);
			down.x = e.clientX;
			down.y = e.clientY;
			this.letTurn();
			this.cam.yaw -= dx * 0.012;
			this.cam.pitch = clampPitch(this.cam.pitch + dy * 0.012);
			this.redraw();
		};
		gizmo.onpointerup = () => {
			if (!down) return;
			const clicked = down.moved < 4;
			const along = down.axis ? ALONG[down.axis as BallEnd] : undefined;
			down = null;
			show(undefined);
			this.hold(false);
			if (clicked && along) this.turnView(along.turn);
		};
		gizmo.onpointercancel = () => {
			if (down) this.hold(false);
			down = null;
			show(undefined);
		};
	}
}

/** The Rendering panel's groups whose switches a profile turns off one at a time. */
const WITHOUT_GROUPS = ["Environment light", "Shadows"];

/** How long one of a profile's measurements may take, and the fewest frames it times. */
const PROFILE_BUDGET = 1500;
const PROFILE_FEWEST = 8;
/** How long each motion of a profile or benchmark runs: one second, as many frames as that takes. */
const MOVING_MS = 1000;
/** A Smoothness run's still frames, each station: long enough to catch an uneven refresh. */
const SHOWN_MS = 1500;
/** With Dynamic or Dynamic optimization on, how long a benchmark's motion lets them settle before it is timed. */
const DYNAMIC_SETTLE_MS = 3000;
/** A bound on those frames, for a display or GPU far beyond any yet. */
const MOVING_MOST = 4000;

/**
 * The smallest step the page's clock takes: Safari rounds `performance.now`
 * to a coarse step, which a single short stage cannot be measured under.
 */
function clockStep(): number {
	let smallest = Number.POSITIVE_INFINITY;
	let last = performance.now();
	for (let i = 0; i < 2000 && smallest > 0.001; i++) {
		const now = performance.now();
		if (now > last) {
			smallest = Math.min(smallest, now - last);
			last = now;
		}
	}
	return Number.isFinite(smallest) ? smallest : Number.NaN;
}

/**
 * The GPU's name, for Automatic's first level: WebGPU's adapter's, or
 * WebGL2's renderer string; empty where the browser keeps it back.
 */
async function gpuName(gl2: boolean): Promise<string> {
	try {
		const gpu = (navigator as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
		if (!gl2 && gpu) {
			const adapter = (await gpu.requestAdapter()) as {
				info?: { vendor?: string; architecture?: string; description?: string };
			} | null;
			const info = adapter?.info;
			if (info) return [info.vendor, info.architecture, info.description].filter(Boolean).join(" ");
		}
		const gl = document.createElement("canvas").getContext("webgl2");
		if (!gl) return "";
		const ext = gl.getExtension("WEBGL_debug_renderer_info");
		const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? "");
		gl.getExtension("WEBGL_lose_context")?.loseContext();
		return name;
	} catch {
		return "";
	}
}

/** How many parts a place draws, opaque and see-through: for the start log. */
function partCount(place: PlaceScene): number {
	const sum = (rows: Record<string, { count: number }>) =>
		Object.values(rows).reduce((n, row) => n + row.count, 0);
	return sum(place.kinds) + sum(place.translucent);
}
