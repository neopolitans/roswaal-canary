/**
 * Application shell: project chrome around the canvas.
 *
 * Diagnostics are produced by running the compiler in the browser against the
 * in-memory graph, so they update as you wire rather than when you compile.
 * The daemon is asked only to put files on disk — same compiler, same result,
 * one source of truth.
 */

import {
	cloneElement,
	lazy,
	type ReactNode,
	Suspense,
	useCallback,
	useDeferredValue,
	useEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { compile, type Diagnostic } from "../core/compiler/index.js";
import { offTargetNames, offTargetNodes } from "../core/compiler/validate.js";
import type { DemoProject } from "../core/demoProjects.js";
import { readDocText, tidyDoc } from "../core/docComments.js";
import { buildSearchIndex, buildSite } from "../core/docs/site.js";
import { errorMessage } from "../core/errorMessage.js";
import { viewOf } from "../core/functionGraph.js";
import { diffLines, shownLines } from "../core/lineDiff.js";
import { liveStep, liveSummary, liveSyncPause, unreadLine } from "../core/liveSync.js";
import { instanceSpecifier } from "../core/modules.js";
import { refusalMessage, styleFor } from "../core/naming.js";
import type { InstanceLocation } from "../core/nodemap.js";
import { FUNCTION_NODES } from "../core/nodes/flow.js";
import { BUILTIN_NODES, createRegistry, type Registry } from "../core/nodes/index.js";
import type { PlaceInstanceInfo, PlaceOutline } from "../core/rbx/browse.js";
import {
	type GraphNode,
	indentUnit,
	type NodeDef,
	type NodeScript,
	type RoswaalConfig,
	writesConditionalBindings,
} from "../core/schema.js";
import { unformattedGroups, unformattedMessage, unformattedWhat } from "../core/unformatted.js";
import {
	BENCHMARK_EVENT,
	BENCHMARK_KINDS,
	type BenchmarkRequest,
	EXTENSIONS,
	gizmoPalette,
	loadDeskRing,
	PLACE_EDITOR,
	type PlaceEditorModule,
	type PlaceEditorSettings,
	reportShaders,
	SHADER_EVENT,
	type ViewMode,
	viewOptionsOf,
} from "../extensions/index.js";
import { AddPackageDialog, realmLanding } from "./AddPackageDialog.jsx";
import { AliasDocument } from "./AliasDocument.jsx";
import { AnalysisPill } from "./AnalysisPill.jsx";
import type { Where } from "./actions/action.js";
import { GRAPH } from "./actions/graph.js";
import { hint, withKey } from "./actions/keys.js";
import { APP, GRAPH_MORE } from "./actions/more.js";
import { type Offers, offersOf } from "./actions/offers.js";
import { PLACE } from "./actions/place.js";
import { Offering } from "./actions/useOffers.js";
import { graphOffers, windowOffers } from "./actions/windowOffers.js";
import { analyseProject, countOf, graphLabel, mergeOutcomes } from "./analysis.js";
import {
	api,
	type CompileOutcome,
	type CompileStep,
	type MapOutcome,
	type NewProjectChoice,
	openEventStream,
	ProjectChangedError,
	type ProjectInfo,
	type RequireCycle,
	type TreeEntry,
	thisTab,
} from "./api.js";
import { Canvas } from "./Canvas.jsx";
import { CanvasStrip, frameNode } from "./CanvasStrip.jsx";
import { PanelHead } from "./Cards.jsx";
import { CodePanel, type CodeTab, codeTabKey, codeValue } from "./CodePanel.jsx";
import { CompileToast } from "./CompileToast.jsx";
import { setCaptureOn } from "./captureOn.js";
import { type CodeOpenRequest, onCodeEditRequest } from "./codeEditRequests.js";
import { cx } from "./cx.js";
import { DataModelEmpty } from "./DataModelEmpty.jsx";
import { Dialog, type FormAnswers } from "./Dialog.jsx";
import { previewFor } from "./DocsPanel.jsx";
import { DocsSearch } from "./DocsSearch.jsx";
import { draftDialog } from "./draftPreview.js";
import { useRoom } from "./drawRoom.js";
import { ExportMenu } from "./ExportMenu.jsx";
import { keepSession, keptSession, takeSession } from "./editorSession.js";
import {
	type Clipping,
	declareModule,
	disconnectPin,
	setLiteral,
	setConfig as setNodeConfig,
	updateComment,
} from "./edits.js";
import { useExtension } from "./extensionSettings.js";
import { FloatingTools, ToolGroup } from "./FloatingTools.jsx";
import { resolveDroppedFile } from "./fileDrop.js";
import { opensPlace } from "./firstView.js";
import { chooseFolder } from "./folderDialog.js";
import { GraphSettings } from "./GraphSettings.jsx";
import { GraphTabs } from "./GraphTabs.jsx";
import {
	installLeaveQuestion,
	installSettling,
	installTakeOverQuestion,
	keptTrouble,
	NOT_HERE,
	openKept,
	readZip,
	useCanImportPlace,
	useCanImportZip,
	useCanOpenDirectory,
	useHostCan,
	useRememberedFolders,
} from "./host.js";
import { Inspector } from "./Inspector.jsx";
import { IntroPanel } from "./IntroPanel.jsx";
import {
	type InsertAim,
	inInsertSurface,
	insertKey,
	requestInsert,
	TOUCH_SCREEN,
	takePendingInsert,
} from "./insertObject.js";
import { isTextEntry } from "./keys.js";
import { LayoutNotice } from "./LayoutNotice.jsx";
import { watchKeys } from "./leftByKeys.js";
import { luauFacts, sameFacts } from "./luauFacts.js";
import { MapCanvas, MapStrip, MapTools, MapTouchBar } from "./MapCanvas.jsx";
import {
	MapFilePanel,
	MapInstancePanel,
	MapSettingsPanel,
	MapTreeView,
	useMapEditor,
} from "./MapEditor.jsx";
import { MarkMenu, type MarkMenuActions, SIDE_SHEET } from "./MarkMenu.jsx";
import { ModeStrip } from "./ModeStrip.jsx";
import { selectedCollectionWire, type WireFrom } from "./menuSearch.js";
import { NewBuildBanner } from "./NewBuildBanner.jsx";
import type { NodeMenuTarget } from "./NodeActionMenu.jsx";
import type { MenuAnchor } from "./NodeMenu.jsx";
import { NodePicker } from "./NodePicker.jsx";
import { beforeRefresh, checkBuild, refreshPage, usePageState } from "./newBuild.js";
import { NextLayout } from "./nextLayout.js";
import { functionNameOf } from "./nodeConfig.js";
import { Overlays } from "./Overlays.jsx";
import type { PinMenuTarget } from "./PinMenu.jsx";
import { DockedPin, type PinnedFrame, PinnedWindow } from "./PinnedWindow.jsx";
import {
	type BesideAt,
	PlaceBrowser,
	PlaceBrowserBehind,
	PlaceManyProperties,
	PlaceProperties,
	type PlaceTarget,
	rememberPlaceRename,
	rememberRemoval,
	targetAtPath,
	undoRemoval,
	viewerWrote,
	writeName,
} from "./PlaceBrowser.jsx";
import { PlaceEditorOff } from "./PlaceEditorOff.jsx";
import { useMedia, usePhone } from "./Popout.jsx";
import { ProjectPicker } from "./ProjectPicker.jsx";
import { ProjectTree } from "./ProjectTree.jsx";
import { setEditorOpener, setPageReady, switchMode, useOnShown, useShowing } from "./pageHost.jsx";
import { IS_STATIC_HOST, openHome, openPage } from "./pages.js";
import {
	cardOf,
	DEFAULT_LAYOUT,
	foldCard,
	type PanelId,
	panelsFor,
	reopenPanel,
	showTab,
} from "./panels.js";
import { allOrNone, anyOut, type DrawMode, layoutIn } from "./panelsAside.js";
import { keepPenMenu } from "./penMenu.js";
import {
	hasPlaceActor,
	openModelFiles,
	requestTreeAction,
	setModelAsker,
	setModelOpener,
	takePendingTreeAction,
} from "./placeActions.js";
import { forgetPlaceCameras } from "./placeCamera.js";
import { deleteKey } from "./placeDelete.js";
import { isModelFile, isVersionOf, placeKey } from "./placeFile.js";
import { forgetFollowed } from "./placeFollow.js";
import { pickedKey } from "./placeGroup.js";
import {
	historyOf,
	EMPTY as NO_PLACE_HISTORY,
	placeHasKeys,
	seen,
	setHistory as setPlaceHistory,
	setPlaceInFront,
	watchPlaceFocus,
} from "./placeHistory.js";
import {
	carriesFiles,
	MODEL_FILES,
	modelsAmong,
	offerModels,
	takePendingModels,
} from "./placeModels.js";
import { placeClassAt, readInstances, readOutline, rememberOutline } from "./placeOutline.js";
import { placeSettled, refusalText, setPlacePredictor } from "./placeQueue.js";
import { setPlaceRenamer } from "./placeRename.js";
import {
	modelFactsOf,
	placeSaveState,
	saveKey,
	unsavedModels,
	useModelFacts,
	usePlaceSave,
	useUnsavedModels,
} from "./placeSave.js";
import { shapesWaitIn } from "./placeShapes.js";
import { placeWriters } from "./placeWriters.js";
import { isMac, readPreferences, wheelAction } from "./preferences.js";
import { MarkedLogo, SiteBanner } from "./previewBuild.jsx";
import { setPreviewGlobalWindOn } from "./previewWindOn.js";
import { setProjectAliases } from "./projectAliases.js";
import { lateNames, movedWords } from "./projectMoved.js";
import { forgetPicture, graphPicture, keepPicture, startedFromExample } from "./projectPictures.js";
import { setProjectFunctions, setProjectTypes } from "./projectTypes.js";
import { askingVersion, setVersionAsker, takeRefusedProject } from "./projectVersion.js";
import { tellPublishCopy } from "./publishCopyNotice.js";
import { RefactorPanel } from "./RefactorPanel.jsx";
import { forget, lastProject, projectName, remember } from "./recents.js";
import { cancelRefPick } from "./refPick.js";
import { setRobloxStatus } from "./robloxAccount.js";
import { setRoswaalObjectsOn, setSketchbookEffectOn } from "./roswaalObjectsOn.jsx";
import { SelectionBar } from "./SelectionBar.jsx";
import { previewSelection } from "./SelectionPreview.jsx";
import { SettingsPanel } from "./SettingsPanel.jsx";
import { type FileProblem, forgetDraft, type LiveResult, SourceView } from "./SourceView.jsx";
import { type MapProblem, StatusPanel, type StatusPanelProps } from "./StatusPanel.jsx";
import { SaveQueue } from "./saveQueue.js";
import { editorSide } from "./secondView/editorSide.js";
import {
	becomeSecondView,
	openSecondView,
	openShareView,
	shareAddress,
} from "./secondView/open.js";
import { useSecondViews } from "./secondView/useSecondViews.js";
import { onSettingsAsked } from "./settingsAsked.js";
import { settingsHere } from "./settingsHere.js";
import type { SettingsAt } from "./settingsList.js";
import { sharesElsewhere } from "./share/elsewhere.js";
import { useShareOn } from "./share/on.js";
import { openHomeShare } from "./share/open.js";
import { keepSketches } from "./sketchKeeping.js";
import { isStaleBuild, STALE_BUILD_MESSAGE } from "./staleBuild.js";
import { offerStart, type StartWays, setStartCard } from "./startCard/whenShown.js";
import { sideKey, store, tabKey, useDocuments, useEditor, useOutline } from "./store.js";
import { showToast, Toasts } from "./Toast.jsx";
import {
	DocumentAction,
	DocumentBar,
	graphMenuEntries,
	ProjectBar,
	type ProjectBarProps,
} from "./Toolbar.jsx";
import { liveSelection, TouchBar } from "./TouchBar.jsx";
import { healthOf, healthOfScript, type TabHealth } from "./tabHealth.js";
import { findTreeEntry, graphsIn } from "./treeEntry.js";
import { useAutosave } from "./useAutosave.js";
import { useDialogs } from "./useDialogs.js";
import { useGraphCommands } from "./useGraphCommands.js";
import { useLayoutPrefs } from "./useLayoutPrefs.js";
import { dataModelField, useProjectActions } from "./useProjectActions.js";
import { SpecifierHints, VariablesPanel } from "./VariablesPanel.jsx";
import { WindowMark } from "./WindowMark.jsx";
import { useCompact, Workspace } from "./Workspace.jsx";
import { download } from "./zip.js";

/** Node packs, from the Project panel's foot. A module-level function, so ProjectTree's memo holds. */
const openNodePacks = () => void switchMode("designer");

/** Written as a code unit so the escape survives the JSX attribute. */
const SEP = String.fromCharCode(92);

/**
 * Asks the daemon which types the project's modules export. Best effort: a
 * daemon from before 0.30.0 has no answer, and the lists simply go without.
 */
function refreshTypes(): void {
	void api.exportedTypes().then(
		({ types, functions }) => {
			setProjectTypes(types);
			setProjectFunctions(functions ?? []);
		},
		() => {
			setProjectTypes([]);
			setProjectFunctions([]);
		},
	);
}

/**
 * Asks the daemon for the project's `.luaurc` files, so a specifier field can
 * offer the aliases somebody has already defined.
 *
 * Best effort and refreshed with the types: they change for the same reasons —
 * somebody edited a file — and a project with no `.luaurc` simply has none.
 */
function refreshAliases(): void {
	void api.luaurcFiles().then(
		({ files }) => setProjectAliases(files),
		() => setProjectAliases([]),
	);
}

/**
 * The page was opened on `#picker`: the docs' mark links here, and it opens
 * the editor with the projects panel up, as pressing the editor's own mark
 * does. That panel rather than the bare picker screen, because in the browser
 * build the panel is where the demos and your folders are.
 *
 * Read once when the module loads. The effect that tidies the address runs
 * twice in development, and the second run would find nothing to read.
 */
/** Script analysis with its own chevron down: a window of it is only its bar. */
/** How far right of its node a cast picked from a pin's Cast To lands, in studs of the canvas. */
const CAST_TO_STEP = 280;
/** Where there is no view to hear. */
const NEVER = () => () => undefined;

const STATUS_FOLDED: ReadonlySet<PanelId> = new Set<PanelId>(["analysis"]);

/** A pick in the 3D view, or a reference followed, for DataModel's tree to show: `of` the model file it is in, or null for the place. */
interface PlaceRevealed {
	of: string | null;
	index: number;
	seq: number;
	open?: boolean;
	selection?: readonly number[];
}
const NOTHING_PICKED: { of: string | null; items: readonly number[] } = { of: null, items: [] };

const OPENED_FOR_PICKER = typeof window !== "undefined" && window.location.hash === "#picker";

/**
 * An open Luau tab's text read again from its file, where it changed: one a
 * graph writes is rewritten by each compile. A file gone or unreadable
 * leaves the tab as it was.
 */
async function refreshLuauTab(path: string): Promise<void> {
	const key = `luau:${path}`;
	if (!store.getTabs().some((t) => t.key === key)) return;
	let text: string;
	try {
		({ text } = await api.readSource(path));
	} catch {
		return;
	}
	store.updateSide(key, (side) =>
		side.kind === "luau" && side.doc.text !== text
			? { kind: "luau", doc: { ...side.doc, text } }
			: side,
	);
}

/** True in the website's build: see `pages.ts`. */
declare const __ROSWAAL_STATIC__: boolean;

/** The first graph of a tree, as it is listed. */
function firstGraph(tree: readonly TreeEntry[]): TreeEntry | undefined {
	for (const entry of tree) {
		if (entry.path.endsWith(".nodescript")) return entry;
		const inside = entry.children && firstGraph(entry.children);
		if (inside) return inside;
	}
	return undefined;
}
/** Its own piece, as most of it is the place editor's, which a project of graphs may never open. */
const DeskRing = lazy(() =>
	loadDeskRing().then((m) => ({
		default: m.DeskRing,
	})),
);

export function App() {
	const editor = useEditor();
	const documents = useDocuments();
	const outline = useOutline();
	const [project, setProject] = useState<ProjectInfo | null>(null);
	const [customNodes, setCustomNodes] = useState<NodeDef[]>([]);
	const [menu, setMenu] = useState<MenuAnchor | null>(null);
	/**
	 * Where a node picked from the picker would land, and whether it is open.
	 *
	 * A world position rather than a boolean: the picker is opened by a
	 * right-click on the canvas, and the node goes where that click was however
	 * long you spend looking through it.
	 */
	const [nodePicker, setNodePicker] = useState<{ x: number; y: number; from?: WireFrom } | null>(
		null,
	);
	// A wire dropped into the menu or the picker is still half-done: a graph
	// taken from disk now would take the pin it is waiting to land on.
	useEffect(() => {
		store.hold("menu", Boolean(menu?.from || nodePicker?.from));
	}, [menu, nodePicker]);
	/** The docs page the editor's Ctrl+K jumped to, opened in the docs window. */
	/** The docs' search is open, and with what looked for: "" for nothing yet. */
	const [docsLook, setDocsLook] = useState("");
	const [docsJump, setDocsJump] = useState(false);
	const [pinMenu, setPinMenu] = useState<PinMenuTarget | null>(null);
	const [nodeMenu, setNodeMenu] = useState<NodeMenuTarget | null>(null);
	const [outcomes, setOutcomes] = useState<CompileOutcome[]>([]);
	/**
	 * Every graph as the last project compile or Check saw it, for Script
	 * analysis's Project scope; a graph compiled on its own since is merged in.
	 */
	const [checked, setChecked] = useState<{ outcomes: CompileOutcome[]; at: number } | null>(null);
	const [checking, setChecking] = useState<string | null>(null);
	/** Whether the walk the progress card shows was a Check: it says so, and that nothing was written. */
	const [walkIsCheck, setWalkIsCheck] = useState(false);
	/** Graphs saved since that check: what is listed of them is older. */
	const [editedSince, setEditedSince] = useState<ReadonlySet<string>>(new Set());
	/** A compile's outcomes, for the Project scope: all of them, or one graph's. */
	const noteOutcomes = useCallback((results: CompileOutcome[], whole: boolean) => {
		// An open tab of a file the compile wrote shows what was written.
		for (const r of results) if (r.written) void refreshLuauTab(r.outputPath);
		if (whole) {
			setChecked({ outcomes: results, at: Date.now() });
			setEditedSince(new Set());
			return;
		}
		setChecked((was) => (was ? { ...was, outcomes: mergeOutcomes(was.outcomes, results) } : was));
		setEditedSince((was) => {
			const next = new Set(was);
			for (const r of results) next.delete(r.scriptPath);
			return next;
		});
	}, []);
	// The walk of the current project compile, one entry per file. Empty
	// between compiles, and it holds the last walk until the next one starts.
	const [progress, setProgress] = useState<CompileStep[]>([]);
	// A compile this tab asked for is in flight. Narrower than `busy`, which is
	// also set for opening a project and writing a node map — neither of which
	// is a reason to stop editing the graph.
	const [compiling, setCompiling] = useState(false);
	const [statusOpen, setStatusOpen] = useState(true);
	// Script analysis under the code in a Luau tab: the Analysis button shows and hides it.
	const [codeAnalysis, setCodeAnalysis] = useState(true);
	// A touch screen: Script analysis opens from the top row rather than sitting on the graph.
	const compact = useCompact();
	const phone = usePhone();
	const {
		prefs,
		updatePrefs,
		revealPanel,
		onDockResize,
		onDockResizeEnd,
		onDockToggle,
		onLayout,
		onBuildLayout,
		drawing: drawingNow,
		onFramePanel,
		onFramePanelEnd,
	} = useLayoutPrefs();
	const [settingsOpen, setSettingsOpen] = useState(false);
	/** Where Settings opened, when something pointed at one setting: a Read-only button. */
	const [settingsAt, setSettingsAt] = useState<SettingsAt | undefined>();
	useEffect(keepPenMenu, []);
	useEffect(
		() =>
			onSettingsAsked(
				(at) => {
					setSettingsAt(at);
					setSettingsOpen(true);
				},
				() => setSettingsOpen(false),
			),
		[],
	);
	/**
	 * The node map, Luau file or `.luaurc` in front, if a graph is not. Each has
	 * a tab of its own, kept by the store beside the graphs'.
	 *
	 * A `.luaurc` carries every one in the project, because the open file
	 * inherits from the files above it and a name added here must not collide
	 * with one of those. They are read when it is opened rather than held, so
	 * the document cannot be showing a file somebody changed on disk half an
	 * hour ago.
	 */
	const aliasDoc = editor.side?.kind === "luaurc" ? editor.side.doc : null;
	const source = editor.side?.kind === "luau" ? editor.side.doc : null;
	// A Luau tab brought to the front shows the file as it is now: one a
	// graph writes changes with each compile, and was shown as it was when
	// its tab was opened until it was opened again from the explorer.
	const sourcePath = source?.path ?? null;
	useEffect(() => {
		if (sourcePath) void refreshLuauTab(sourcePath);
	}, [sourcePath]);
	const mapDoc = editor.side?.kind === "map" ? editor.side.doc : null;
	// The place in front, or a model file: it is edited as the place is, by the
	// same panels and the same 3D view (`placeFile.ts`).
	const placeDoc =
		editor.side?.kind === "place" || editor.side?.kind === "model" ? editor.side.doc : null;
	/** The model file in front, or null: the panels are the project's place's. */
	const frontModel = editor.side?.kind === "model" ? editor.side.doc.path : null;
	const frontModelRef = useRef(frontModel);
	frontModelRef.current = frontModel;
	/** Whether a version is of what is in front: what is said of another file is not shown on this one. */
	const inFrontNow = useCallback((stamp: string) => isVersionOf(stamp, frontModelRef.current), []);
	// Ctrl+Z undoes the place while its tab is in front, or Explorer or Properties was last clicked.
	useEffect(() => setPlaceInFront(placeDoc !== null), [placeDoc]);
	useEffect(() => watchPlaceFocus(), []);
	// Settings › Place Editor › Graphics › Roswaal objects, for DataModel and Properties.
	useEffect(() => setRoswaalObjectsOn(prefs.roswaalObjects), [prefs.roswaalObjects]);
	useEffect(() => setSketchbookEffectOn(prefs.sketchbookEffect), [prefs.sketchbookEffect]);
	// Settings › Place Editor › Editing › Capture, for the 3D view's bar.
	useEffect(() => setCaptureOn(prefs.capture), [prefs.capture]);
	// Settings › Place Editor › Graphics › Preview GlobalWind, for the 3D view.
	useEffect(() => setPreviewGlobalWindOn(prefs.previewGlobalWind), [prefs.previewGlobalWind]);
	const layout = prefs.layout;
	/**
	 * The 1.2.0 layout's one bar for the graph: its tools in the strip, a bar
	 * over the selection, and no bar along a tablet's foot. Not on a phone,
	 * which keeps its own bottom bar and More menu.
	 */
	const railLayout = prefs.nextLayout && !phone;

	/**
	 * The Refactor panel, there once the toolbar's Refactor button opens it.
	 * The button shuts it again, and a session starts without it.
	 */
	const [refactorShown, setRefactorShown] = useState(false);
	const toggleRefactor = useCallback(() => {
		if (refactorShown && layout.panels.refactor.open) {
			setRefactorShown(false);
			return;
		}
		setRefactorShown(true);
		setShowDrawer((prev) => ({ panel: "refactor", seq: (prev?.seq ?? 0) + 1 }));
		revealPanel("refactor");
		// A window never moved opens at the top of the graph, between the docks,
		// rather than over the Project panel.
		onLayout((l) => {
			const panel = l.panels.refactor;
			const start = DEFAULT_LAYOUT.panels.refactor.frame;
			if (!panel.floating || panel.frame.x !== start.x || panel.frame.y !== start.y) return l;
			const x = Math.max(start.x, Math.round((window.innerWidth - panel.frame.w) / 2));
			return {
				...l,
				panels: { ...l.panels, refactor: { ...panel, frame: { ...panel.frame, x } } },
			};
		});
	}, [refactorShown, layout.panels.refactor.open, revealPanel, onLayout]);

	/**
	 * Code and Properties opened from the Panels menu with nothing in them yet:
	 * each shows how to fill it, until it fills or is shut. A panel left open
	 * in a layout does not linger empty; only one asked for does.
	 */
	const [askedPanels, setAskedPanels] = useState<ReadonlySet<PanelId>>(new Set());
	const askPanel = useCallback(
		(id: PanelId) => {
			setAskedPanels((was) => new Set(was).add(id));
			revealPanel(id);
		},
		[revealPanel],
	);

	/** The selection preview, which is opened deliberately and never sits open. */
	const [previewOpen, setPreviewOpen] = useState(false);
	// Where a Luau tab's tools and main action go in the top bar: see SourceSlots.
	const [sourceTools, setSourceTools] = useState<HTMLElement | null>(null);
	const [sourceAction, setSourceAction] = useState<HTMLElement | null>(null);
	/** Where the 3D view's bar puts Capture, in the top row. */
	const [captureSlot, setCaptureSlot] = useState<HTMLElement | null>(null);
	const [modesSlot, setModesSlot] = useState<HTMLElement | null>(null);
	const [sourceStrip, setSourceStrip] = useState<HTMLElement | null>(null);
	// What the open Luau file's editor marks, for Script analysis' This File, and
	// how a problem picked there puts the cursor on its line.
	const [fileProblems, setFileProblems] = useState<FileProblem[]>([]);
	const sourceJump = useRef<((line: number) => void) | null>(null);

	const [mapOutcomes, setMapOutcomes] = useState<MapOutcome[]>([]);
	// Generated files whose graph has moved or gone. Rojo cannot tell they are
	// stale, so it syncs them, and the same module turns up twice.
	const [orphans, setOrphans] = useState<string[]>([]);
	const [unsynced, setUnsynced] = useState<{ graph: string; folder: string }[]>([]);
	const [cycles, setCycles] = useState<RequireCycle[]>([]);
	/** The project's own lines in Script analysis: stale and unsynced files, require cycles. */
	const refreshStale = useCallback(async () => {
		const stale = await api.orphans().catch(() => ({ orphans: [], unsynced: [], cycles: [] }));
		setOrphans(stale.orphans);
		setUnsynced(stale.unsynced ?? []);
		setCycles(stale.cycles ?? []);
	}, []);
	// And after every Check and compile: a compile changes the Luau a cycle is read from.
	useEffect(() => {
		if (checked) void refreshStale();
	}, [checked, refreshStale]);
	/**
	 * The Code panel's tabs, for each open graph: the fields of its nodes
	 * open as code, and the one in front. A graph's tabs come back when it
	 * does; see `CodePanel.tsx`.
	 */
	const [codeTabs, setCodeTabs] = useState<
		Record<string, { tabs: CodeTab[]; active: string | null }>
	>({});
	// Full view: the Code panel grown up over the graph, the side panels kept.
	const [codeFull, setCodeFull] = useState(false);
	/**
	 * The folder a new graph or map goes into.
	 *
	 * Set by clicking anything in the tree — a folder is itself, a file is its
	 * parent — and shown in the dialog before anything is created, so it is
	 * never a hidden setting. `null` means the project's source root, which is
	 * where everything went before this existed.
	 */
	const [targetDir, setTargetDir] = useState<string | null>(null);
	/**
	 * What the Project panel shows when the project has a place: its files, or
	 * the place's instances. The browser stays mounted once opened, as the
	 * tree does, so switching back keeps what was open.
	 */
	const [projectView, setProjectView] = useState<"files" | "datamodel">("files");
	const [placeSeen, setPlaceSeen] = useState(false);
	/** The place instance the Properties panel shows; the panel is there only while one is. */
	const [inspected, setPlaceInspect] = useState<PlaceTarget | null>(null);
	const placeInspect = inspected && isVersionOf(inspected.stamp, frontModel) ? inspected : null;
	/**
	 * Every instance picked in DataModel and the 3D view, the last picked last:
	 * with several, Properties shows what they share (PlaceManyProperties).
	 */
	const [picked, setPicked] = useState<{ of: string | null; items: readonly number[] }>(
		NOTHING_PICKED,
	);
	const placePicked = picked.of === frontModel ? picked.items : NOTHING_PICKED.items;
	const setPlacePicked = useCallback(
		(items: readonly number[]) => setPicked({ of: frontModelRef.current, items }),
		[],
	);
	/** A reference followed in Properties, for the browser to pick and show: in the file it was of. */
	const [revealed, setRevealed] = useState<PlaceRevealed | null>(null);
	const placeReveal = revealed?.of === frontModel ? revealed : null;
	const setPlaceReveal = useCallback(
		(next: (prev: PlaceRevealed | null) => Omit<PlaceRevealed, "of">) =>
			setRevealed((prev) => ({ ...next(prev), of: frontModelRef.current })),
		[],
	);
	/** Slides a drawer out on a phone or a tablet: Properties, when it is asked for. */
	const [showDrawer, setShowDrawer] = useState<{ panel: PanelId; seq: number } | null>(null);

	/**
	 * Shows an instance's properties. Asked for outright -- a double-click or
	 * a double tap -- it also brings the panel out: its drawer on a tablet,
	 * and its dock back if that was collapsed.
	 */
	const onPlaceInspect = useCallback(
		(target: PlaceTarget | null, open: boolean) => {
			// Said by a tree of another file, answered after this one came to the front.
			if (target && !inFrontNow(target.stamp)) return;
			setPlaceInspect(target);
			if (!target || !open) return;
			setShowDrawer((prev) => ({ panel: "properties", seq: (prev?.seq ?? 0) + 1 }));
			revealPanel("properties");
		},
		[revealPanel, inFrontNow],
	);
	const onPlacePick = useCallback(
		(index: number) => {
			setPlaceReveal((prev) => ({ index, seq: (prev?.seq ?? 0) + 1 }));
		},
		[setPlaceReveal],
	);
	const onPlaceClose = useCallback(() => setPlaceInspect(null), []);
	// Another project's place numbers its instances differently.
	useEffect(() => setPlaceInspect(null), [project?.root]);
	/**
	 * The place in 3D, kept for the session so the camera is where it was when
	 * its tab comes back. A pick in the view picks in the browser, which shows
	 * it in Properties without bringing the panel out -- on a tablet its drawer
	 * would cover the view -- and the sky picks nothing. A box drawn in the view
	 * picks many, and the browser picks each. The view follows the browser's
	 * picked rows. Another project's place is a new view.
	 */
	//
	// Loaded the first time a place's tab opens, and never while places are not
	// shown in 3D, so a browser that does not want it pays for none of it.
	const placeEditor = useExtension(PLACE_EDITOR);
	const sceneView = placeEditor.values as unknown as PlaceEditorSettings;
	const [viewer, setViewer] = useState<PlaceEditorModule | null>(null);
	const wantsViewer = placeEditor.on && placeDoc !== null;
	const onItsSide = useMedia(SIDE_SHEET);
	useEffect(() => {
		if (!wantsViewer || viewer) return;
		let live = true;
		void PLACE_EDITOR.load().then(
			(loaded) => {
				if (live) setViewer(loaded);
			},
			(err: unknown) => {
				if (!live) return;
				notify(
					isStaleBuild(err) ? "Roswaal was updated" : "The Place Editor did not load",
					isStaleBuild(err) ? STALE_BUILD_MESSAGE : errorMessage(err),
				);
			},
		);
		return () => {
			live = false;
		};
	}, [wantsViewer, viewer]);
	/** From a graph's menu at the hand: the place, once it is there, in that mode. */
	const [modeAsked, setModeAsked] = useState<ViewMode | null>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new project is a new view.
	const viewport = useMemo(
		() =>
			viewer && placeEditor.on
				? new viewer.ViewportController((indices) =>
						setPlaceReveal((prev) => ({
							index: indices.at(-1) ?? -1,
							seq: (prev?.seq ?? 0) + 1,
							open: false,
							selection: indices,
						})),
					)
				: null,
		[viewer, placeEditor.on, project?.root],
	);
	useEffect(() => {
		if (!modeAsked || !viewport || !placeDoc) return;
		setModeAsked(null);
		void viewport.goTo(modeAsked);
	}, [modeAsked, viewport, placeDoc]);
	const onPlaceSelect = useCallback(
		(indices: readonly number[], outline?: PlaceOutline) => {
			setPlacePicked(indices);
			viewport?.select(indices, outline);
		},
		[viewport, setPlacePicked],
	);
	// Another project's place numbers its instances differently.
	useEffect(() => setPlacePicked([]), [project?.root, setPlacePicked]);
	// What is sketched and sculpted has rows of its own under the place's, while that is in front.
	const { besideRows } = sceneView;
	const besidePlace = useMemo(
		() =>
			viewer && viewport && besideRows && placeDoc
				? (at: BesideAt) => <viewer.BesideRows controller={viewport} at={at} />
				: undefined,
		[viewer, viewport, besideRows, placeDoc],
	);
	const onLeaveBeside = useCallback(() => viewport?.pickBeside(null), [viewport]);
	// Insert…'s spot for a new part, in front of the 3D view's camera while
	// the place's view is open, or on what `aim` meets (the view's menu on empty
	// space); none otherwise, and it is made where a fresh one is.
	const placeViewOpen = placeDoc !== null;
	// The place closed: opened again, it is all of it.
	useEffect(() => {
		if (!placeViewOpen) viewport?.showWhole();
	}, [viewport, placeViewOpen]);
	const placeInFront = useCallback(
		async (size: readonly number[], aim?: InsertAim) =>
			placeViewOpen && viewport ? viewport.insertSpot(size, aim) : null,
		[viewport, placeViewOpen],
	);
	// And what Duplicate's copy above keeps to: the view's Move Snap.
	const copyAbove = useCallback(
		() => (placeViewOpen && viewport ? viewport.copyAbove() : null),
		[viewport, placeViewOpen],
	);
	// Insert Object, as Studio's Ctrl+I (Cmd+I on a Mac): heard here rather
	// than by the tree, so it works from the 3D view before DataModel was ever
	// opened. The tree opens the picker (insertObject.ts); where none is
	// mounted, the panel holding DataModel is brought out and the press waits.
	const insertHere = useRef(false);
	useEffect(() => {
		const note = (e: Event) => {
			insertHere.current = inInsertSurface(e.target);
		};
		addEventListener("pointerdown", note, true);
		addEventListener("focusin", note, true);
		return () => {
			removeEventListener("pointerdown", note, true);
			removeEventListener("focusin", note, true);
		};
	}, []);
	/** The file the place's panels are of: the model file in front, else the project's place. */
	const frontFile = frontModel ?? project?.place ?? null;
	useSecondViews(project?.root ?? null, frontModel);
	const hasPlace = frontFile !== null;
	// Another file in front: what was asked of the last one, and waits for its
	// tree, is let go, and so is a reference being picked in it.
	const lastFront = useRef(frontFile);
	/** Models on their way to the place from a file by itself, until the place is in front. */
	const toPlace = useRef<File[]>([]);
	useEffect(() => {
		if (lastFront.current === frontFile) return;
		lastFront.current = frontFile;
		takePendingInsert();
		takePendingModels();
		takePendingTreeAction();
		cancelRefPick();
		forgetFollowed();
		setPlaceInspect(null);
		const files = toPlace.current.splice(0);
		if (frontModel === null && files.length > 0) offerModels(files);
	}, [frontFile, frontModel]);
	const dataModelPanelNow = prefs.nextLayout && project?.config.target === "roblox";
	const showingEditor = useShowing();
	useEffect(() => {
		if (!hasPlace) return;
		const onKey = (e: KeyboardEvent) => {
			const where = {
				inSurface: insertHere.current && showingEditor(),
				typing: isTextEntry(e.target),
				dialog: document.querySelector('[role$="dialog"]') !== null,
				touch: typeof matchMedia === "function" && matchMedia(TOUCH_SCREEN).matches,
			};
			if (!insertKey(e, where)) return;
			e.preventDefault();
			if (e.repeat) return;
			if (requestInsert(viewport?.picked() ?? null) === "opened") return;
			if (dataModelPanelNow) revealPanel("datamodel");
			else {
				// Mounted behind Files if that is the view: the picker comes out over it.
				setPlaceSeen(true);
				revealPanel("tree");
			}
		};
		addEventListener("keydown", onKey);
		return () => removeEventListener("keydown", onKey);
	}, [hasPlace, viewport, dataModelPanelNow, revealPanel, showingEditor]);
	// Delete (Backspace on a Mac) in the 3D view with no DataModel tree mounted:
	// the tree runs it (placeActions.ts), so one is mounted and the press waits.
	// With a tree mounted, it hears the key itself.
	useEffect(() => {
		if (!hasPlace || !viewport) return;
		const onKey = (e: KeyboardEvent) => {
			if (hasPlaceActor()) return;
			const picked = viewport.pickedIn();
			const where = {
				keys: showingEditor() && placeHasKeys(e.target),
				typing: isTextEntry(e.target),
				dialog: document.querySelector('[role$="dialog"]') !== null,
				picked: picked !== null,
			};
			if (!picked || !deleteKey(e, where, isMac())) return;
			e.preventDefault();
			const request = { action: "delete" as const, stamp: picked.stamp, indexes: picked.items };
			if (requestTreeAction(request) === "done") return;
			if (dataModelPanelNow) revealPanel("datamodel");
			else setPlaceSeen(true);
		};
		addEventListener("keydown", onKey);
		return () => removeEventListener("keydown", onKey);
	}, [hasPlace, viewport, dataModelPanelNow, revealPanel, showingEditor]);
	// Duplicate, Group, Group as Folder and Ungroup, the same way.
	useEffect(() => {
		if (!hasPlace || !viewport) return;
		const onKey = (e: KeyboardEvent) => {
			if (hasPlaceActor()) return;
			const picked = viewport.pickedIn();
			const action = pickedKey(e, {
				keys: showingEditor() && placeHasKeys(e.target),
				typing: isTextEntry(e.target),
				dialog: document.querySelector('[role$="dialog"]') !== null,
				picked: picked !== null,
			});
			if (!picked || !action) return;
			e.preventDefault();
			if (e.repeat) return;
			if (requestTreeAction({ action, stamp: picked.stamp, indexes: picked.items }) === "done")
				return;
			if (dataModelPanelNow) revealPanel("datamodel");
			else setPlaceSeen(true);
		};
		addEventListener("keydown", onKey);
		return () => removeEventListener("keydown", onKey);
	}, [hasPlace, viewport, dataModelPanelNow, revealPanel, showingEditor]);
	// A model file dropped on the 3D view goes in Workspace. A row of DataModel's
	// takes its own drops, and answers for them first.
	useEffect(() => {
		if (!hasPlace) return;
		const onView = (e: DragEvent) =>
			carriesFiles(e.dataTransfer) &&
			e.target instanceof Element &&
			e.target.closest(".viewport") !== null;
		const over = (e: DragEvent) => {
			if (!onView(e)) return;
			e.preventDefault();
			if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
		};
		const drop = (e: DragEvent) => {
			if (!onView(e)) return;
			e.preventDefault();
			const models = modelsAmong(e.dataTransfer?.files);
			if (models.length === 0 || offerModels(models) === "taken") return;
			if (dataModelPanelNow) revealPanel("datamodel");
			else {
				setPlaceSeen(true);
				revealPanel("tree");
			}
		};
		addEventListener("dragover", over);
		addEventListener("drop", drop);
		return () => {
			removeEventListener("dragover", over);
			removeEventListener("drop", drop);
		};
	}, [hasPlace, dataModelPanelNow, revealPanel]);
	// The same function while the place is: a new one each render undid the
	// DataModel tree's memo, and every row was drawn again with the shell.
	const placeFile = project?.place ?? null;
	const onOpenModel = useCallback(() => undefined, []);
	/**
	 * The projects panel, with a picture of what is in front kept first, for
	 * this project's tile: the place as it is drawn, or the graph.
	 */
	const registryRef = useRef<Registry | null>(null);
	const openIntro = useCallback(() => {
		if (IS_STATIC_HOST) void checkBuild();
		const root = api.projectRoot();
		const { script, graph } = store.getSnapshot();
		const placeShown = document.querySelector<HTMLElement>("canvas.vp-canvas")?.offsetParent;
		if (!root || !(placeShown || script)) {
			setIntroOpen(true);
			return;
		}
		void (async () => {
			try {
				const picture =
					placeShown && viewport
						? await viewport.picture(400, 300)
						: script && registryRef.current && graphPicture(script, graph, registryRef.current);
				if (picture) keepPicture(root, picture);
			} catch {
				// The tile keeps the picture it had.
			}
			setIntroOpen(true);
		})();
	}, [viewport]);
	const onOpenPlace = useCallback(() => {
		if (placeFile) store.openSide({ kind: "place", doc: { path: placeFile } });
	}, [placeFile]);
	const goToPlace = (mode: ViewMode) => {
		setModeAsked(mode);
		onOpenPlace();
	};
	useEffect(() => {
		if (placeFile) tellPublishCopy(placeFile);
	}, [placeFile]);
	const { gizmoColours, gizmoCustom, gizmoEdges } = sceneView;
	const gizmos = useMemo(
		() => gizmoPalette({ gizmoColours, gizmoCustom, gizmoEdges }),
		[gizmoColours, gizmoCustom, gizmoEdges],
	);
	// Settings' say in how the place is drawn: the editor's view's, and a benchmark's.
	const viewOptions = useMemo(
		() => viewOptionsOf(sceneView, gizmos, prefs.modifyDataModel),
		[sceneView, gizmos, prefs.modifyDataModel],
	);
	useEffect(() => viewport?.setOptions(viewOptions), [viewport, viewOptions]);
	// Roswaal Benchmark: asked for from Settings or the Rendering panel. The
	// editor stays as it is underneath, its own view paused; Esc or the logo
	// stops the run and brings it back.
	// It draws with the editor's render switches as they are when it starts (the Rendering panel's).
	type Features = ReturnType<NonNullable<typeof viewport>["renderSettings"]>["features"];
	const [benchmark, setBenchmark] = useState<(BenchmarkRequest & { features?: Features }) | null>(
		null,
	);
	const viewportNow = useRef(viewport);
	viewportNow.current = viewport;
	useEffect(() => {
		const start = (e: Event) => {
			const asked = (e as CustomEvent<BenchmarkRequest>).detail;
			if (!BENCHMARK_KINDS.includes(asked?.kind)) return;
			if (asked.kind === "ab" && !asked.ab) return;
			setSettingsOpen(false);
			setBenchmark({
				kind: asked.kind,
				passes: asked.passes === 2 && (asked.kind === "current" || asked.kind === "sweep") ? 2 : 1,
				...(asked.ab ? { ab: asked.ab } : {}),
				features: viewportNow.current?.renderSettings().features,
			});
		};
		window.addEventListener(BENCHMARK_EVENT, start);
		return () => window.removeEventListener(BENCHMARK_EVENT, start);
	}, []);
	// Settings' "Build shaders now": the open place's view builds them, or says there is none.
	useEffect(() => {
		const build = () => {
			if (viewportNow.current) void viewportNow.current.buildShaders();
			else reportShaders({ state: "no-view" });
		};
		window.addEventListener(SHADER_EVENT, build);
		return () => window.removeEventListener(SHADER_EVENT, build);
	}, []);
	useEffect(() => {
		if (!benchmark || viewer) return;
		let live = true;
		void PLACE_EDITOR.load().then(
			(loaded) => {
				if (live) setViewer(loaded);
			},
			(err: unknown) => {
				if (!live) return;
				setBenchmark(null);
				notify("The benchmark did not load", errorMessage(err));
			},
		);
		return () => {
			live = false;
		};
	}, [benchmark, viewer]);
	useEffect(() => {
		// Its view let go meanwhile, so the benchmark's has the GPU's memory to itself.
		viewport?.setSuspended(benchmark !== null, true);
	}, [viewport, benchmark]);
	useEffect(() => {
		if (!benchmark) return;
		const key = (e: KeyboardEvent) => {
			if (e.key !== "Escape") return;
			e.preventDefault();
			e.stopPropagation();
			setBenchmark(null);
		};
		window.addEventListener("keydown", key, true);
		return () => window.removeEventListener("keydown", key, true);
	}, [benchmark]);
	// The folder from a previous session, when one is waiting on a click.
	const rememberedFolders = useRememberedFolders();
	// What this host can do, for the project actions in the panel's footer.
	// Hidden rather than disabled: a button that needs a different host is a
	// button with no action behind it to explain.
	const hostCanBrowse = useHostCan("browse");
	const hostCanReset = useHostCan("reset");
	const shareOn = useShareOn();
	const hostCanGithub = useHostCan("githubDownload");
	const hostCanOpenFolder = useCanOpenDirectory();
	const hostCanImportZip = useCanImportZip();
	const zipInput = useRef<HTMLInputElement>(null);
	const hostCanImportPlace = useCanImportPlace();
	const placeInput = useRef<HTMLInputElement>(null);
	// Add Place's own: a place for the open project, not a project from one.
	const addPlaceInput = useRef<HTMLInputElement>(null);
	/**
	 * The introduction panel. No anchor: it is centred rather than dropped
	 * under the mark, because it is the same panel in all three windows and
	 * two of them have nothing to anchor it to.
	 */
	// On the website a project is always open, so "Show last project on
	// startup" off is the gallery over it from the start.
	const [introOpen, setIntroOpen] = useState(
		OPENED_FOR_PICKER || (IS_STATIC_HOST && !readPreferences().showLastProject),
	);
	// Started at the gallery on the website, before a project is chosen: there
	// is none to go back to, so its Done is Back, to the front page.
	const [introAtStart, setIntroAtStart] = useState(
		!OPENED_FOR_PICKER && IS_STATIC_HOST && !readPreferences().showLastProject,
	);
	// A file dropped on the canvas, once we know where it lives in the DataModel
	// and therefore what can usefully be made from it.
	const [dropMenu, setDropMenu] = useState<{
		screen: { x: number; y: number };
		world: { x: number; y: number };
		name: string;
		location: InstanceLocation;
	} | null>(null);

	const { dialog, dialogOpen, ask, notify } = useDialogs();
	// Before anything below opens a project, which may have to ask about it.
	useEffect(() => {
		setVersionAsker(ask);
		return () => setVersionAsker(null);
	}, [ask]);

	/** The version of the place a change last made, for the browser and the view to read. */
	const [written, setWritten] = useState<string | null>(null);
	const placeWritten = written && isVersionOf(written, frontModel) ? written : null;
	const setPlaceWritten = useCallback(
		(stamp: string) => {
			if (inFrontNow(stamp)) setWritten(stamp);
		},
		[inFrontNow],
	);
	/** Whether what is in front has edits not saved, and whether its file changed under them. */
	const placeSave = usePlaceSave(frontModel);
	/** Shapes in Sculpt that a Save puts in the place first. */
	const shapesWait = useSyncExternalStore(
		viewport?.subscribe ?? NEVER,
		() => viewport?.getState().shapesWait ?? false,
	);
	/** Sculpt or Sketch, where the panels step aside; on a tablet or a phone they are drawers already. */
	const drawMode = useSyncExternalStore(viewport?.subscribe ?? NEVER, (): DrawMode | null => {
		const { shaping, sketching } = viewport?.getState() ?? {};
		return shaping ? "sculpt" : sketching ? "sketch" : null;
	});
	const [room] = useRoom();
	const drawing = placeDoc && prefs.nextLayout && !compact ? drawMode : null;
	drawingNow.current = drawing;
	const placeUnsaved = usePlaceSave().unsaved;
	const modelsUnsaved = useUnsavedModels();
	const [placeSaving, setPlaceSaving] = useState(false);

	/**
	 * The place's edits let go, or the model file `model`'s: the file's version
	 * again, with nothing to undo. After any still on their way, which would
	 * otherwise be made to the file's version.
	 */
	const revertPlace = useCallback(
		async (model: string | null = null) => {
			const key = placeKey(model);
			await placeSettled(key);
			const answer = await api.placeRevert(model);
			setPlaceHistory(key, seen(NO_PLACE_HISTORY, answer.stamp));
			setPlaceWritten(answer.stamp);
		},
		[setPlaceWritten],
	);

	/**
	 * A model file's edits written, with `how`: at the version on screen, which
	 * the host refuses where it has another. A copy takes the edits with it:
	 * the file is as it was, and its tab shows the copy.
	 */
	const writeModelFile = useCallback(
		async (model: string, how: { overwrite?: boolean; copy?: boolean }) => {
			const key = placeKey(model);
			const stamp =
				historyOf(key).stamp ?? ((await api.place(model)) as { stamp?: string }).stamp ?? "";
			const answer = await api.modelSave(stamp, how);
			if (answer.copy === undefined) return answer;
			await revertPlace(model);
			const { tree, place } = await api.tree();
			setProject((p) => (p ? { ...p, tree, place } : p));
			const front = store.getTabs().find((t) => t.active);
			store.openSide({ kind: "model", doc: { path: answer.copy } });
			store.closePath(model);
			// Saved from another tab, which stays in front.
			if (front && front.path !== model) store.activate(front.key);
			return answer;
		},
		[revertPlace],
	);

	/**
	 * Writes the place's edits into its file, or the model file `model`'s into
	 * that. When Studio saved the file since they began, asks which to keep; a
	 * model holding what is not read is saved as a copy. Resolves to whether
	 * nothing is left unsaved: saved, or let go for the file's version.
	 *
	 * Changes still on their way are on screen already, so they are saved too:
	 * this waits for them (`placeSettled`), and says so.
	 */
	const savePlace = useCallback(
		async (model: string | null = null): Promise<boolean> => {
			const file = model ?? project?.place;
			if (!file) return true;
			const name = file.split("/").pop();
			const what = model === null ? "The place" : `${name}`;
			const saved = ({ backup, copy }: { backup?: string; copy?: string }) =>
				showToast({
					title: `Saved **${(copy ?? file).split("/").pop()}**`,
					detail: backup ? `Backup: ${backup}` : undefined,
					icon: "save",
					tone: "ok",
				});
			const write = (how: { overwrite?: boolean; copy?: boolean } = {}) =>
				model === null ? api.placeSave(how.overwrite) : writeModelFile(model, how);
			setPlaceSaving(true);
			try {
				if (model === frontModel && viewport && !(await viewport.putShapes())) return false;
				await placeSettled(placeKey(model), () =>
					showToast({
						title: `Waiting for the ${model === null ? "place" : "model"}'s changes`,
						detail: "Saved once they are made.",
						icon: "save",
					}),
				);
				if (!placeSaveState(model).unsaved) return true;
				const facts = model === null ? undefined : modelFactsOf(model);
				if (facts?.copyOnly) {
					const yes = await ask({
						kind: "confirm",
						title: "Save a copy?",
						message: `${name} holds properties Roswaal can't read. It stays as it is, and your changes go in a copy.`,
						items: [...facts.unread],
						confirmLabel: "Save a Copy",
					});
					if (yes !== true) return false;
					saved(await write({ copy: true }));
					return true;
				}
				saved(await write());
				return true;
			} catch (err) {
				if ((err as { code?: string }).code !== "place-changed-on-disk") {
					notify(`${what} was not saved`, errorMessage(err));
					return false;
				}
				const choice = await ask({
					kind: "choice",
					title: `${what} changed on disk`,
					message: "It was saved outside Roswaal since your edits began.",
					items: [file],
					choices: [
						{ value: "disk", label: "Use the file" },
						{ value: "mine", label: "Save mine over it", primary: true },
					],
				});
				try {
					if (choice === "mine") saved(await write({ overwrite: true }));
					else if (choice === "disk") await revertPlace(model);
					else return false;
					return true;
				} catch (again) {
					notify(`${what} was not saved`, errorMessage(again));
					return false;
				}
			} finally {
				setPlaceSaving(false);
			}
		},
		[project?.place, frontModel, viewport, ask, notify, revertPlace, writeModelFile],
	);

	/**
	 * Before a file's edits would be left behind -- its tab closed, another
	 * place or project opened -- asks whether to save them. Resolves to
	 * whether to go on.
	 */
	const settleFile = useCallback(
		async (model: string | null): Promise<boolean> => {
			const file = model ?? project?.place;
			if (!file) return true;
			// A change still on its way is not marked unsaved until it is answered.
			await placeSettled(placeKey(model));
			if (!placeSaveState(model).unsaved) return true;
			const choice = await ask({
				kind: "choice",
				title: `Save changes to ${file.split("/").pop()}?`,
				message:
					model === null
						? "Your changes to the place are not saved."
						: "Your changes to the model file are not saved.",
				choices: [
					{ value: "discard", label: "Don't Save" },
					{ value: "save", label: "Save", primary: true },
				],
			});
			if (choice === "save") return savePlace(model);
			if (choice !== "discard") return false;
			try {
				await revertPlace(model);
				return true;
			} catch (err) {
				notify("The changes were not let go", errorMessage(err));
				return false;
			}
		},
		[project?.place, ask, notify, savePlace, revertPlace],
	);

	/** `settleFile`, of the place and every model file open by itself: before the project is left. */
	const settlePlace = useCallback(async (): Promise<boolean> => {
		// What is drawn is asked about by nobody: it is kept, while its project is open.
		await keepSketches();
		if (!(await settleFile(null))) return false;
		for (const side of store.getSides())
			if (side.kind === "model" && !(await settleFile(side.doc.path))) return false;
		return true;
	}, [settleFile]);

	// The file in front changed on disk under edits not saved: which is kept is asked, once.
	const askedDiskChange = useRef(new Set<string>());
	useEffect(() => {
		const model = frontModel;
		const asked = askedDiskChange.current;
		if (!placeSave.diskChanged) {
			asked.delete(model ?? "");
			return;
		}
		const file = model ?? project?.place;
		if (asked.has(model ?? "") || !file) return;
		asked.add(model ?? "");
		void (async () => {
			const choice = await ask({
				kind: "choice",
				title: `${model === null ? "The place" : file.split("/").pop()} changed on disk`,
				message: "It was saved outside Roswaal while you had changes that are not saved.",
				items: [file],
				choices: [
					{ value: "disk", label: "Use the file" },
					{ value: "mine", label: "Keep my changes", primary: true },
				],
			});
			try {
				if (choice === "disk") await revertPlace(model);
				else if (choice === "mine") await api.placeKeep(model);
			} catch (err) {
				notify(
					`${model === null ? "The place" : file.split("/").pop()} could not be read`,
					errorMessage(err),
				);
			}
		})();
	}, [placeSave.diskChanged, frontModel, project?.place, ask, notify, revertPlace]);

	/**
	 * Whether a change to the place may begin. With Enable Place Editing on it
	 * may, unasked: it asked every session's first change to a place whose
	 * editing was already on (the author, 22 Dec 2026). Off, a change tried
	 * asks to turn it on, and goes ahead if it is.
	 */
	const confirmPlaceEdit = useCallback(
		async (target: { studio?: boolean }) => {
			const file = frontModelRef.current ?? project?.place;
			if (!file) return false;
			if (prefs.modifyDataModel) return true;
			const yes = await ask({
				kind: "confirm",
				title: "Enable place editing?",
				message:
					`Changes to ${file} show at once and reach the file when you ${hint("save", PLACE.save)}. A ` +
					"copy of the file as it was goes in .roswaal/backups first.",
				points: [
					...(isModelFile(file)
						? []
						: [
								target.studio
									? "Roblox Studio has this place open. Its next save puts back the old values, so close it first."
									: "If Roblox Studio has this place open, its next save puts back the old values.",
							]),
					"Settings › Place Editor › Editing › Enable Place Editing turns it off again.",
				],
				confirmLabel: "Enable Place Editing",
			});
			if (yes !== true) return false;
			updatePrefs({ modifyDataModel: true });
			return true;
		},
		[ask, project?.place, prefs.modifyDataModel, updatePrefs],
	);
	const confirmTreeEdit = useCallback(
		(studio: boolean) => confirmPlaceEdit({ studio }),
		[confirmPlaceEdit],
	);
	const onPlaceWritten = useCallback(
		(stamp: string, now?: PlaceInstanceInfo) => {
			// A change to another file than the one in front, answered since: that one's history has it.
			if (!inFrontNow(stamp)) return;
			// Renamed, it sorts elsewhere: the panel follows it to its new place.
			setPlaceInspect((shown) =>
				shown && inFrontNow(shown.stamp)
					? {
							...shown,
							stamp,
							...(now ? { index: now.index, name: now.name, path: now.path } : {}),
						}
					: shown,
			);
			setPlaceWritten(stamp);
			// A pick from before the change may name another instance now: a
			// DataModel opened later does not take it (PlaceBrowser's reveal).
			setRevealed(null);
		},
		[inFrontNow, setPlaceWritten],
	);

	// A name typed over the 3D view, with DataModel's rows not on screen.
	useEffect(
		() =>
			setPlaceRenamer({
				begin: () => confirmPlaceEdit({}),
				write: async (read, from, name) => {
					let made: { stamp: string; index: number } | null = null;
					try {
						await writeName(read, from, name, ({ stamp, instance }) => {
							made = { stamp, index: instance.index };
							onPlaceWritten(stamp);
						});
					} catch (err) {
						const title = `${from[from.length - 1]} was not renamed`;
						showToast({ title, detail: refusalText(err), tone: "warn" });
					}
					return made;
				},
			}),
		[confirmPlaceEdit, onPlaceWritten],
	);

	// A drag in the place editor, written into the place as Properties' changes
	// are: the first asks, and Ctrl+Z takes it back. Sent in its turn behind
	// any undo or redo still on its way (placeQueue.ts), against the version
	// the one before it left (placeWriters.ts).
	useEffect(() => {
		if (!viewport) return;
		const { move, edit, scale } = placeWriters(api, {
			may: async () => prefs.modifyDataModel && confirmPlaceEdit({}),
			answered: viewerWrote,
			written: onPlaceWritten,
			warn: (title, detail) => showToast({ title, detail, tone: "warn" }),
		});
		viewport.setMover(move);
		viewport.setEditor(edit);
		// For the readout of a Model's scale by the handles: the Scale it has.
		viewport.setScaleOf(async (stamp, index) => {
			const { properties } = await api.placeInstance(stamp, index);
			const edit = properties.find((p) => p.edit?.scales)?.edit;
			return edit ? (edit.value as number) : null;
		});
		viewport.setScaler(scale);
		// An undo or redo of a drag, shown in the view while its request is on its way.
		type Kept = Parameters<typeof viewport.showKept>[0];
		setPlacePredictor({
			show: (kept, sure, versions) => viewport.showKept(kept as Kept, sure, versions),
			step: (versions) => viewport.showStep(versions),
			back: (kept) => viewport.keptBack(kept as Kept),
		});
		return () => {
			viewport.setMover(null);
			viewport.setEditor(null);
			viewport.setScaler(null);
			viewport.setScaleOf(null);
			setPlacePredictor(null);
		};
	}, [viewport, prefs.modifyDataModel, confirmPlaceEdit, onPlaceWritten]);

	/**
	 * Properties pinned to one instance each, in windows of their own, while the
	 * docked panel follows the pick. Each finds what it shows again by its path
	 * whenever the place is written, from whichever panel.
	 */
	const [pins, setPins] = useState<
		{ id: number; target: PlaceTarget; frame: PinnedFrame; docked?: boolean }[]
	>([]);
	/** A pin into the Properties panel, or out of it into its window again. */
	const dockPin = useCallback(
		(id: number, docked: boolean) =>
			setPins((was) => was.map((p) => (p.id === id ? { ...p, docked } : p))),
		[],
	);
	const pinSeq = useRef(0);
	/**
	 * The 1.2.0 layout on a computer: while an instance is open in Properties,
	 * the graph's Inspector folds to its header so Properties has the column,
	 * and unfolds when it closes. Only when the two are cards of their own: a
	 * shared card would fold Properties with it. A fold made by hand stays.
	 */
	const foldedForInstance = useRef(false);
	const instanceOpen = placeInspect !== null;
	// biome-ignore lint/correctness/useExhaustiveDependencies: an instance opening or closing is the change.
	useEffect(() => {
		if (!prefs.nextLayout || compact) return;
		onBuildLayout((l) => {
			const head = cardOf(l, "inspector");
			if (head === cardOf(l, "properties")) return l;
			if (instanceOpen && !l.panels[head].folded) {
				foldedForInstance.current = true;
				return foldCard(l, head, true);
			}
			if (!instanceOpen && foldedForInstance.current) {
				foldedForInstance.current = false;
				return foldCard(l, head, false);
			}
			return l;
		});
	}, [instanceOpen]);

	/** A Read-only button: asks to turn on Enable Place Editing, as a change tried does. */
	const openReadOnlySetting = useCallback(() => {
		void confirmPlaceEdit({});
	}, [confirmPlaceEdit]);

	const pinProperties = useCallback(
		(what?: PlaceTarget) => {
			const pinned = what ?? placeInspect;
			if (!pinned) return;
			setPins((was) => {
				const n = was.length % 8;
				return [
					...was,
					{
						id: ++pinSeq.current,
						target: pinned,
						frame: {
							x: Math.max(16, innerWidth - 720 - n * 28),
							y: 96 + n * 28,
							w: 320,
							h: Math.min(480, innerHeight - 140),
						},
					},
				];
			});
		},
		[placeInspect],
	);
	useEffect(() => setPins([]), [project?.root]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: the place's version is what moves them.
	useEffect(() => {
		if (!pins.some((pin) => isVersionOf(pin.target.stamp, frontModel))) return;
		let live = true;
		api.place(frontModel).then(
			(answer) => {
				if (!live) return;
				// The docked panel too: a rename in a window can sort what it shows elsewhere.
				setPlaceInspect((shown) =>
					shown && isVersionOf(shown.stamp, frontModel)
						? (targetAtPath(answer, shown.path, shown.className) ?? shown)
						: shown,
				);
				setPins((was) =>
					was.flatMap((pin) => {
						// Another file's stays as it is until that is in front.
						if (!isVersionOf(pin.target.stamp, frontModel)) return [pin];
						const now = targetAtPath(answer, pin.target.path, pin.target.className);
						// Gone from the place, deleted or moved out from under it: its window goes too.
						return now ? [{ ...pin, target: now }] : [];
					}),
				);
			},
			() => {},
		);
		return () => {
			live = false;
		};
	}, [placeWritten, project?.tree, frontModel]);
	/** The pins of the file in front: another's come back with it. */
	const shownPins = pins.filter((pin) => isVersionOf(pin.target.stamp, frontModel));
	/**
	 * The Properties panel's contents with the docked pins under them, each
	 * folding on its own; the panel alone, as before, while none is docked.
	 */
	const withDockedPins = (shown: ReactNode): ReactNode => {
		const docked = frontFile ? shownPins.filter((pin) => pin.docked) : [];
		if (docked.length === 0) return shown;
		return (
			<div className="properties-stack">
				{shown}
				{docked.map((pin) => (
					<DockedPin key={pin.id} onFloat={() => dockPin(pin.id, false)}>
						<PlaceProperties
							target={pin.target}
							pinned
							onPick={onPlacePick}
							onOpenPlace={frontModel === null ? onOpenPlace : onOpenModel}
							onOpenFile={onPlaceOpenFile}
							onOpenScript={frontModel === null ? onPlaceOpenScript : undefined}
							graphFor={placeGraphFor}
							onClose={() => setPins((was) => was.filter((p) => p.id !== pin.id))}
							editable={prefs.modifyDataModel}
							confirmEdit={confirmPlaceEdit}
							onWritten={(stamp, now) => pinWritten(pin.id, stamp, now)}
							onRefused={(title, message) => notify(title, message, "warning")}
							ask={ask}
						/>
					</DockedPin>
				))}
			</div>
		);
	};

	/** A change written from a pinned window: that window follows its instance, renamed or not. */
	const pinWritten = useCallback(
		(id: number, stamp: string, now?: PlaceInstanceInfo) => {
			setPins((was) =>
				was.map((pin) =>
					pin.id === id
						? {
								...pin,
								target: {
									...pin.target,
									stamp,
									...(now ? { index: now.index, name: now.name, path: now.path } : {}),
								},
							}
						: pin,
				),
			);
			if (!inFrontNow(stamp)) return;
			setPlaceInspect((shown) => (shown && inFrontNow(shown.stamp) ? { ...shown, stamp } : shown));
			setPlaceWritten(stamp);
		},
		[inFrontNow, setPlaceWritten],
	);

	/**
	 * The notice for files StyLua left as emitted. Written, so it is a warning
	 * and not a failure; what StyLua said is a click away.
	 */
	const warnUnformatted = useCallback(
		(outcomes: CompileOutcome[]) => {
			const groups = unformattedGroups(outcomes);
			if (groups.length === 0) return;
			showToast({
				title:
					groups.length === 1
						? `StyLua did not format ${unformattedWhat(groups[0])}`
						: "StyLua did not format some files",
				detail: "Written as emitted · click for details",
				tone: "warn",
				onClick: () => notify("Not formatted", groups.map(unformattedMessage).join("\n\n")),
			});
		},
		[notify],
	);
	/** What StyLua last said about a file Dynamic mode wrote, so it is said once. */
	const hotUnformatted = useRef<string | null>(null);
	/**
	 * The last compile Dynamic mode could not do, so it is said once rather than
	 * on every save until it is fixed. These used to arrive and go unshown: a
	 * graph whose output a link led out of the project was refused in silence.
	 */
	const hotFailure = useRef<string | null>(null);

	/**
	 * Autosave's queue: one pending write per file, graphs and node maps alike.
	 * See `saveQueue.ts`.
	 *
	 * One for the life of the page, reading the pause and the failure handler
	 * through refs, so that changing either does not build a new queue and
	 * drop what the old one was holding.
	 */
	const autosaveMs = useRef(prefs.autosaveMs);
	autosaveMs.current = prefs.autosaveMs;
	const writeFailed = useRef<(error: Error) => void>(() => undefined);
	/** Whether the host compiles a graph when it sees it written: the daemon, in Dynamic mode. */
	const hostCompilesOnSave = useRef(false);
	const saves = useMemo(
		() =>
			new SaveQueue(
				() => autosaveMs.current,
				(error) => writeFailed.current(error),
			),
		[],
	);
	const [busy, setBusy] = useState<string | null>(null);
	// Deliberately in-memory rather than the system clipboard: a graph fragment
	// is not text, and round-tripping it through one would lose pin identity.
	const clipboard = useRef<Clipping | null>(null);
	/** Whether there is anything to paste, for the touch bar's Paste button. */
	const [hasClip, setHasClip] = useState(false);
	/**
	 * Where the pointer is over the canvas, in world coordinates.
	 *
	 * A ref rather than state: it changes on every mouse move and nothing
	 * renders from it — only `paste` reads it, once, when a key is pressed.
	 */
	const pointerAt = useRef<{ x: number; y: number } | null>(null);

	const registry = useMemo(() => createRegistry(customNodes), [customNodes]);
	registryRef.current = registry;

	// -- the Code panel ------------------------------------------------------

	// The open graph's tabs, less any whose node has gone -- kept, so an undo
	// that brings the node back brings its tab back too.
	const codeHere = editor.path ? codeTabs[editor.path] : undefined;
	const shownCodeTabs = useMemo(
		() =>
			(codeHere?.tabs ?? []).filter((tab) => codeValue(editor.script, registry, tab) !== undefined),
		[codeHere, editor.script, registry],
	);
	const codeShown = shownCodeTabs.length > 0;
	// The graph each edit is for, read when it lands: an edit typed into one
	// graph's tab must never be written into another that has since opened.
	const openPath = useRef(editor.path);
	openPath.current = editor.path;

	/** A field into the Code panel: its tab added or brought forward, the panel shown. */
	const openCode = useCallback(
		(request: CodeOpenRequest) => {
			const path = openPath.current;
			if (!path) return;
			const key = request.doc
				? `${request.nodeId}:doc`
				: codeTabKey(request.nodeId, request.pin, request.field);
			setCodeTabs((all) => {
				const here = all[path] ?? { tabs: [], active: null };
				const tab: CodeTab = {
					key,
					nodeId: request.nodeId,
					...(request.pin ? { pin: request.pin } : {}),
					...(request.field ? { field: request.field } : {}),
					...(request.kind ? { kind: request.kind } : {}),
					...(request.doc ? { doc: true as const } : {}),
				};
				const tabs = here.tabs.some((t) => t.key === key) ? here.tabs : [...here.tabs, tab];
				return { ...all, [path]: { tabs, active: key } };
			});
			onLayout((l) => (l.panels.code.open ? showTab(l, "code") : reopenPanel(l, "code")));
		},
		[onLayout],
	);
	// The Inspector asks for a field this way; see `codeEditRequests.ts`.
	useEffect(() => onCodeEditRequest(openCode), [openCode]);

	const closeCode = (key: string) => {
		const path = openPath.current;
		if (!path) return;
		setCodeTabs((all) => {
			const here = all[path];
			if (!here) return all;
			const index = here.tabs.findIndex((t) => t.key === key);
			const tabs = here.tabs.filter((t) => t.key !== key);
			const active =
				here.active === key ? ((tabs[index] ?? tabs[index - 1])?.key ?? null) : here.active;
			return { ...all, [path]: { tabs, active } };
		});
	};
	// Code open, or Properties picked: an asked-for empty panel is a full one now.
	useEffect(() => {
		if (codeShown) setAskedPanels((was) => (was.has("code") ? without(was, "code") : was));
	}, [codeShown]);
	useEffect(() => {
		if (placeInspect)
			setAskedPanels((was) => (was.has("properties") ? without(was, "properties") : was));
	}, [placeInspect]);
	useEffect(() => setAskedPanels(new Set()), [project?.root]);
	// With nothing left open, full view has nothing to show.
	useEffect(() => {
		if (!codeShown) setCodeFull(false);
	}, [codeShown]);
	// The place's outline, for the class at an Instance node's path: none for
	// another project's place, then this one's, read once in the background.
	useEffect(() => {
		rememberOutline(null);
		if (project?.place) readOutline();
	}, [project?.root, project?.place]);
	// The DataModel as the project knows it, for Instance nodes: read again,
	// a moment after the tree settles, whenever the tree changes.
	const robloxProject = project?.config.target === "roblox";
	useEffect(() => {
		if (!robloxProject || !project?.tree) return;
		const later = setTimeout(readInstances, 400);
		return () => clearTimeout(later);
	}, [robloxProject, project?.tree]);
	// Ctrl+Shift+Enter: full view in and out, wherever the focus is.
	const showing = useShowing();
	useEffect(() => {
		if (!codeShown) return;
		const onKey = (e: KeyboardEvent) => {
			if (!showing()) return;
			if (e.key === "Enter" && e.shiftKey && (e.ctrlKey || e.metaKey)) {
				e.preventDefault();
				setCodeFull((full) => !full);
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [codeShown, showing]);

	/** How the node picker draws: the same settings the docs pictures follow. */
	const nodePreview = useMemo(() => previewFor(prefs), [prefs]);
	/**
	 * The documentation, for the editor's own Ctrl+K.
	 *
	 * Built here rather than in the docs window, which is a separate page: this
	 * is the index of what there is to jump *to*, and building it costs one walk
	 * of the site the first time somebody asks.
	 */
	const docsIndex = useMemo(
		() => buildSearchIndex(buildSite(registry, new Set(BUILTIN_NODES.map((d) => d.id)))),
		[registry],
	);

	// The store needs it for the rules that resolve a node's pins -- see
	// `Store.apply`. Set here rather than passed to every edit, because every
	// edit goes through the store and none of them should have to remember.
	useEffect(() => {
		store.setRegistry(registry);
	}, [registry]);

	// The project's naming conventions, which every edit applies to the names
	// it enters, and a refused one says why here. See `enteredNames.ts`.
	const naming = project?.config.naming;
	useEffect(() => {
		store.setNaming(naming, (refused) =>
			showToast({ title: "Name not changed", detail: refusalMessage(refused), tone: "warn" }),
		);
	}, [naming]);

	/**
	 * The in-browser compile of the open graph.
	 *
	 * Was `.diagnostics` alone; the whole result is kept now because the
	 * selection preview needs the code and the source map, and they come from
	 * the same call that was already running on every edit. Nothing extra is
	 * compiled to support it.
	 */
	// Indented the way the project says, so the Source view and the compiled
	// file on disk are the same text rather than nearly the same text.
	const indent = project ? indentUnit(project.config) : undefined;
	const withComments = project?.config.comments ?? true;
	const castsByHierarchy = project?.config.castsByHierarchy === true;
	const conditionalBindings = project ? writesConditionalBindings(project.config) : true;
	const serviceStyle = styleFor(project?.config.naming, "services");
	// Deferred, because every pointer move of a drag is an edit: the canvas
	// renders each frame at once, and the compile catches up when React has a
	// moment, skipping the scripts it no longer needs.
	const compileSource = useDeferredValue(editor.script);
	const compiled = useMemo(
		() =>
			compileSource
				? compile(compileSource, registry, {
						indent,
						comments: withComments,
						castsByHierarchy,
						conditionalBindings,
						serviceStyle,
					})
				: null,
		[
			compileSource,
			registry,
			indent,
			withComments,
			castsByHierarchy,
			conditionalBindings,
			serviceStyle,
		],
	);
	const diagnostics: Diagnostic[] = compiled?.diagnostics ?? [];

	/**
	 * The 1.2.0 Build button's Manual dot: the graph it speaks for has changed
	 * since it was last compiled (see `buildChanges`). Each graph's script as it stood then, by path; an
	 * edit makes a new script, so a different one is a change. A graph first
	 * seen counts as compiled, as nothing says otherwise.
	 */
	const compiledAs = useRef(new Map<string, NodeScript>());

	/**
	 * The Luau tab in front's dot, and each open graph's in the 1.2.0 layout: red with errors, amber
	 * with warnings. The graph in front has its diagnostics already; the
	 * others are compiled once each and kept by script, so they cost nothing
	 * until they change.
	 */
	const tabHealth = useMemo(() => {
		const health = new Map<string, TabHealth>();
		// The Luau tab in front, in either layout: what its editor marks. The
		// on-screen keyboard hides Script analysis, and the tab stays in sight
		// (the author, on an iPad, 15 Dec 2026). A Luau tab behind it is not checked.
		const luau = source ? healthOf(fileProblems) : null;
		if (source && luau) health.set(`luau:${source.path}`, luau);
		if (!prefs.nextLayout) return health;
		for (const doc of documents) {
			if (doc.kind !== "nodescript" && doc.kind !== "function") continue;
			const found =
				doc.path === editor.path
					? healthOf(diagnostics)
					: healthOfScript(store.document(doc.path)?.script, registry);
			if (found) health.set(doc.key, found);
		}
		return health;
	}, [prefs.nextLayout, documents, editor.path, diagnostics, registry, source, fileProblems]);

	/** What `P` previews, and the function's name when that is a whole function. */
	const previewScope = useMemo(() => {
		if (!editor.script) return { selection: editor.selection, functionName: undefined };
		const selection = previewSelection(editor.script, editor.graph, editor.selection);
		const fn =
			selection === editor.selection
				? undefined
				: editor.script.nodes.find((n) => n.id === editor.graph);
		const functionName = fn ? functionNameOf(fn) : undefined;
		return { selection, functionName };
	}, [editor.script, editor.graph, editor.selection]);

	// -- project -----------------------------------------------------------

	/**
	 * Opens a project, and says whether it opened.
	 *
	 * The answer matters to the introduction panel, which lists projects from
	 * a previous session: a root that has since been deleted, renamed or -- in
	 * the browser build -- thrown away with the volume is still on that list,
	 * and the panel needs to know the open failed so it can offer to take it
	 * off rather than closing over a dialog that says only what went wrong.
	 */
	/**
	 * Writes what the open project still holds, before another opens.
	 *
	 * Autosave is debounced and follows the document you are looking at, so an
	 * edit from the last few hundred milliseconds -- or one in a tab you moved
	 * away from inside that window -- may not be on disk yet. Closing every
	 * document, which is what changing project does, would take it with it.
	 * False, with the reason said: a write failed and nothing should close.
	 */
	const settleProject = useCallback(async (): Promise<boolean> => {
		if (!(await settlePlace())) return false;
		try {
			await saves.flushAll();
			// Still dirty means an earlier write failed and nothing is
			// queued for it any more: one more try before closing it.
			for (const { path, script } of store.unsaved()) {
				await api.writeScript(path, script);
			}
			for (const map of store.unsavedMaps()) await api.writeMap(map.path, map.map);
			return true;
		} catch (err) {
			notify(
				"Staying where we are",
				`Something still had unsaved changes and they could not be written: ${errorMessage(
					err,
				)}. Nothing was closed and the project has not changed.`,
			);
			return false;
		}
	}, [notify, saves, settlePlace]);

	useEffect(() => {
		installSettling(settleProject);
		return () => installSettling(null);
	}, [settleProject]);

	/** The project open now, for `loadProject` to tell a switch from a reload. */
	const openRoot = useRef<string | null>(null);
	useEffect(() => {
		openRoot.current = project?.root ?? null;
	}, [project?.root]);
	/**
	 * Set by a path that has already left the project and closed what it had,
	 * as when the daemon moves under the editor: nothing is written on the way,
	 * as it would be written into the project the daemon now serves.
	 */
	const abandoned = useRef(false);

	/**
	 * The project whose first view was chosen last: chosen once each time a
	 * project opens, not again when the same one is read again under it.
	 */
	const firstViewFor = useRef<string | null>(null);
	/**
	 * Settings › General › Opening and Saving › Open projects in (`firstView.ts`): the place in
	 * its tab, as the Project panel's Open shows it, when nothing is open and a
	 * kept session has no tabs to put back. With places not shown in 3D, the
	 * tab says so and offers to show them, and DataModel shows the place.
	 */
	const showFirstView = useCallback((info: ProjectInfo, picked = false) => {
		if (firstViewFor.current === info.root) return;
		firstViewFor.current = info.root;
		const tabs = store.getTabs().length > 0 || (keptSession(info.root)?.tabs.length ?? 0) > 0;
		if (!info.place || !opensPlace(readPreferences().openProjectOn, info, { tabs, picked })) return;
		setProjectView("datamodel");
		setPlaceSeen(true);
		store.openSide({ kind: "place", doc: { path: info.place } });
	}, []);

	/**
	 * The openings this tab has asked for and has no answer to. A write refused
	 * meanwhile was refused because of them, and is no news; kept, for when none
	 * of them opens anything.
	 */
	const opening = useRef({ asked: 0, refused: null as ProjectChangedError | null });
	/**
	 * Closes every document, for the project they belong to is not open any
	 * more, and forgets what was waiting to be written: written now, it would
	 * go into the other project. Answers with the graphs and maps that still
	 * held a change.
	 */
	const leaveDocuments = useCallback((): string[] => {
		const lost = [...store.unsaved(), ...store.unsavedMaps()].map(({ path }) => path);
		saves.drop("");
		store.closeAll();
		return lost;
	}, [saves]);

	const loadProject = useCallback(
		async (
			root: string,
			/** `"follow"`: another tab opened it, and this one only goes along. */
			init: boolean | NewProjectChoice | "follow" = false,
			quiet = false,
			/**
			 * The project at `root` was just replaced by another -- a place, a zip
			 * or a new project, in the one this browser keeps -- so what is open
			 * belongs to the one gone, at the same root (the author, 15 Dec 2026).
			 * "kept": one this browser had already, whose tile picture and camera are its own.
			 */
			replaced: boolean | "kept" = false,
		): Promise<boolean> => {
			// Another project: what this one holds is written, and its tabs close
			// once the other has opened. Every way in comes through here -- Open
			// folder, a remembered folder, an import, a new project -- and some
			// of them closed nothing, so the old project's tabs stayed open over
			// the new one's (13 Dec 2026).
			const leaving = openRoot.current;
			const left = abandoned.current;
			abandoned.current = false;
			// Where the host has it open already, that was done before it had.
			if (!left && !replaced && leaving !== root && !(await settleProject())) return false;
			setBusy(typeof init === "object" ? "Making the project…" : "Opening project…");
			let opened = false;
			opening.current.asked++;
			try {
				const info =
					init === "follow"
						? // Read, and not opened again: that would call back a tab that has gone on since.
							await api.currentProject().then((now) => (now.open ? now : null))
						: typeof init === "object"
							? await api.newProject(root, init)
							: await askingVersion(
									(accepted) =>
										init ? api.initProject(root, accepted) : api.openProject(root, accepted),
									async (request) => {
										setBusy(null);
										const answer = await ask(request);
										setBusy("Opening project…");
										return answer;
									},
								);
				// Last saved by another Roswaal, and the answer was no.
				if (!info) return false;
				// What is open belongs to the project left, or to none (Home), or
				// to the one this replaced, whose waiting writes are forgotten.
				opened = true;
				if (replaced || info.root !== leaving) {
					const late = leaveDocuments();
					if (late.length > 0)
						showToast({
							title: "Not everything was saved",
							detail: `The last change to ${lateNames(late)} came while the other project was opening.`,
							tone: "warn",
						});
				}
				if (replaced || info.root !== leaving || typeof init === "object") {
					firstViewFor.current = null;
				}
				// Another project at this root: the tile's picture, and where the
				// 3D view was left, were the one gone's.
				if (replaced === true || typeof init === "object") {
					forgetPicture(info.root);
					forgetPlaceCameras(info.root);
					// And what was drawn in its places, which lay in the new one, and kept that from being saved.
					for (const { forgets } of EXTENSIONS) await forgets?.(info.root).catch(() => undefined);
				}
				api.setProjectRoot(info.root);
				openRoot.current = info.root;
				setProject(info);
				showFirstView(info);
				/**
				 * Only where a root means something next time.
				 *
				 * The browser build's roots are *mount points* on its own volume —
				 * `/lune_test` for a folder whose real name is all the page is ever
				 * told. Between sessions that path means nothing: the folder is
				 * reached through the handle the browser kept, and the mount point
				 * is made again from its name. Remembering it produced a card that
				 * looked openable and was not.
				 */
				if (!IS_STATIC_HOST) remember(info.root);
				setCustomNodes((await api.customNodes()).custom);
				refreshTypes();
				refreshAliases();
				return true;
			} catch (err) {
				// `quiet` is the introduction panel, told by the error, where false is
				// a project left as it was. It stays open and says so on the card
				// itself, with the cross to take it off the list beside it. A dialog
				// as well would be the same news twice, over the top of the one place
				// the reader can act on it.
				if (quiet) throw err;
				notify("Something went wrong", errorMessage(err));
				return false;
			} finally {
				setBusy(null);
				opening.current.asked--;
				const { asked, refused } = opening.current;
				if (opened || asked === 0) opening.current.refused = null;
				// It was no opening of this tab's, then, that the write was refused for.
				if (!opened && asked === 0 && refused) writeFailed.current(refused);
			}
		},
		[ask, settleProject, saves, showFirstView, leaveDocuments],
	);

	/**
	 * Leaves the project that is open and opens another.
	 *
	 * The daemon has always been able to do this — `POST /api/project/open`, and
	 * a 409 guard so a tab left on the old project cannot write into the new one.
	 * What was missing was any way to ask, once the first-run shell was behind
	 * you, and the workaround was to restart the daemon.
	 *
	 * **Unsaved work is written first, and a failure cancels the switch.**
	 * Autosave is debounced and follows the document you are looking at, so an
	 * edit from the last few hundred milliseconds — or one in a tab you moved
	 * away from inside that window — may not be on disk yet. Closing every
	 * document, which is what changing project does, would take it with it.
	 */
	const switchProject = useCallback(
		(root: string, quiet = false): Promise<boolean> => loadProject(root, false, quiet),
		[loadProject],
	);

	/** Import Rojo project, which the project actions further down provide. */
	const offerRojo = useRef<(offered?: "zip" | "folder") => Promise<void>>(async () => undefined);

	/**
	 * The folder dialog, then whatever comes back.
	 *
	 * A directory that is not a project yet is offered rather than refused, on
	 * the same terms the first-run shell offers it: initialising writes a
	 * `roswaal.json` and nothing else. Asked rather than assumed, because
	 * choosing a folder and creating a project in it are two decisions and only
	 * one of them was made by picking it.
	 */
	const browseForProject = useCallback(async () => {
		let chosen: string | null;
		let opened: boolean;
		try {
			chosen = (await chooseFolder()).path;
		} catch (err) {
			// No dialog on this machine — a daemon over SSH, a container. Typing
			// the path is the fallback the shell has always had.
			const typed = await ask({
				kind: "prompt",
				title: "Open a project",
				label: `This machine has no folder dialog (${errorMessage(err)})`,
				icon: "folderOpen",
				placeholder: "C:" + SEP + "path" + SEP + "to" + SEP + "project",
			});
			chosen = typeof typed === "string" && typed.trim() !== "" ? typed.trim() : null;
		}
		if (!chosen) return;

		const look = await api.inspectProject(chosen).catch(() => null);
		if (!look || !look.exists || !look.directory) {
			notify("Nothing to open", `There is no directory at ${chosen}.`);
			return;
		}
		if (!look.initialised) {
			const yes = await ask({
				kind: "confirm",
				title: "Not a Roswaal project yet",
				message:
					`${chosen} has no roswaal.json. Initialising writes one and nothing else — ` +
					"no files are moved and nothing existing is changed.",
				confirmLabel: "Initialise",
			});
			if (yes !== true) return;
			opened = await loadProject(chosen, true);
		} else {
			opened = await switchProject(chosen);
		}
		// As Open folder does: a Rojo project no map writes yet is offered.
		if (opened) await offerRojo.current("folder");
	}, [ask, loadProject, notify, switchProject]);

	/**
	 * Whether the editor has found its first state: the project it reopens and
	 * the session it puts back, or that there is none and the picker is right.
	 *
	 * Until then it draws an empty canvas with the mark and the mode strip,
	 * not the picker. A mode switch crossfades into whatever the first frame
	 * is, and a picker there was a state the editor was never in.
	 */
	const [ready, setReady] = useState(false);
	const [arriving, setArriving] = useState(false);
	const arrive = useCallback(() => {
		setReady((was) => {
			if (!was) setArriving(true);
			return true;
		});
	}, []);
	// A switch to the editor waits for this before the editor fades in.
	useEffect(() => {
		if (ready) setPageReady("editor");
	}, [ready]);
	useEffect(() => {
		if (!arriving) return;
		const done = window.setTimeout(() => setArriving(false), 400);
		return () => window.clearTimeout(done);
	}, [arriving]);
	// A question asked at the start is seen: the empty canvas shows no dialog.
	useEffect(() => {
		if (dialog) arrive();
	}, [dialog, arrive]);
	// The website's storage did not load: nothing more to wait for.
	const pageState = usePageState();
	useEffect(() => {
		if (pageState.broken) arrive();
	}, [pageState.broken, arrive]);
	// However the start went, never longer than this behind an empty canvas.
	useEffect(() => {
		const late = window.setTimeout(arrive, 5000);
		return () => window.clearTimeout(late);
	}, [arrive]);

	const begun = useRef(false);
	useEffect(() => {
		// Once. `loadProject` is another function once the project is closed, and
		// running again put back the one just left, instead of the start page.
		if (begun.current) return;
		begun.current = true;
		// The daemon wins over the remembered path: if it was started with
		// `roswaal serve` in a directory, that is the project the developer meant.
		void (async () => {
			// Taken off the address once read, or every reload would open the
			// projects panel again. See `OPENED_FOR_PICKER`.
			if (OPENED_FOR_PICKER) {
				history.replaceState(null, "", window.location.pathname + window.location.search);
			}
			// One picked in the docs or Node Design, which had no dialog to ask in.
			const refused = takeRefusedProject();
			if (refused && (await loadProject(refused))) return;
			try {
				const existing = await api.currentProject();
				// `roswaal serve` was pointed at one that has to be asked about.
				if (!existing.open && existing.held) {
					if (existing.held === refused || !(await loadProject(existing.held))) arrive();
					return;
				}
				if (existing.open) {
					api.setProjectRoot(existing.root);
					setProject(existing);
					// Not behind the projects gallery, which opens over it at the start.
					const galleryFirst =
						OPENED_FOR_PICKER || (IS_STATIC_HOST && !readPreferences().showLastProject);
					if (!galleryFirst) {
						// The last project did not open with the page, as with it open in
						// another tab: the gallery says so, rather than the demo in its place.
						if (IS_STATIC_HOST && (await keptTrouble()) !== null) {
							setIntroAtStart(true);
							setIntroOpen(true);
						} else showFirstView(existing);
					}
					// Guarded for the reason `loadProject` is: the browser build's
					// roots are mount points on its own volume, and the playground
					// always has one open — so every load was putting `/demo` on
					// the recent list, which is not a project anybody chose.
					if (!IS_STATIC_HOST) remember(existing.root);
					setCustomNodes((await api.customNodes()).custom);
					refreshTypes();
					refreshAliases();
					return;
				}
			} catch {
				// No daemon yet, or an older one. Fall through to the last project.
			}
			// Only this branch is a preference. A project the daemon already has
			// open is the one `roswaal serve` was pointed at, and starting at the
			// picker instead would be ignoring an instruction rather than
			// honouring a setting.
			// No project to wait for: the picker is the editor's real first state.
			if (!readPreferences().showLastProject) {
				arrive();
				return;
			}
			const last = lastProject();
			if (!last || last === refused || !(await loadProject(last))) arrive();
		})();
	}, [loadProject, arrive, showFirstView]);

	/**
	 * Where the editor was, for the next load of this tab.
	 *
	 * Node Design never unloads the editor, but the hosted docs are pages of
	 * their own and a reload is a reload: on the way out the open graphs, the
	 * one in front, their cameras and the Code panel's tabs are written down,
	 * and the same project opening again in this tab puts them back. See
	 * `editorSession.ts`.
	 */
	const leaving = useRef({ root: null as string | null, code: codeTabs });
	useEffect(() => {
		leaving.current = { root: project?.root ?? null, code: codeTabs };
	}, [project?.root, codeTabs]);
	useEffect(() => {
		const keep = () => {
			const { root, code } = leaving.current;
			if (!root) return;
			keepSession({ root, tabs: store.sessionTabs(), active: store.activeTabKey(), code });
		};
		window.addEventListener("pagehide", keep);
		return () => window.removeEventListener("pagehide", keep);
	}, []);
	const resumed = useRef(false);
	useEffect(() => {
		if (!project || resumed.current) return;
		resumed.current = true;
		const session = takeSession(project.root);
		if (!session || store.sessionTabs().length > 0) {
			arrive();
			return;
		}
		void (async () => {
			for (const path of new Set(session.tabs.map((t) => t.path))) {
				try {
					const { script } = await api.readScript(path);
					store.open(path, script);
				} catch {
					// Moved or deleted since: the rest still come back.
				}
			}
			for (const t of session.tabs) if (t.graph !== null) store.openFunction(t.path, t.graph);
			store.restoreViews(
				new Map(session.tabs.map((t) => [tabKey(t.path, t.graph), t.view])),
				session.active,
			);
			setCodeTabs((open) => ({ ...session.code, ...open }));
			arrive();
		})();
	}, [project, arrive]);

	/**
	 * An example, opened with its place or its first graph in front. A copy is
	 * at `root`; without one it is the website's download, which takes the
	 * place of the project the browser holds. The panel has asked by then.
	 */
	const openExample = useCallback(
		async (demo: DemoProject, root: string | null): Promise<boolean> => {
			if (root !== null) {
				if (!(await loadProject(root))) return false;
			} else {
				if (!(await settlePlace())) return false;
				await saves.flushAll();
				const answer = await fetch(`${import.meta.env.BASE_URL}examples/${demo.dir}.zip`);
				if (!answer.ok) throw new Error("It could not be downloaded. Check your connection.");
				const file = new File([await answer.blob()], `${demo.dir}.zip`);
				const read = await (await readZip(file)).open();
				if (!read) return false;
				const { pick } = read;
				if (!("root" in pick)) throw new Error("The download is not a project.");
				if (!(await loadProject(pick.root, false, false, true))) return false;
			}
			// The example's picture on the project's tile, until it has its own.
			const started = api.projectRoot();
			if (started) startedFromExample(started, demo.dir);
			// A place the project opened on (Open a project on) stays in front.
			const onPlace = store.getTabs().some((t) => t.kind === "place" && t.active);
			if (demo.place) store.openSide({ kind: "place", doc: { path: demo.place } });
			else if (demo.graph && !onPlace) {
				store.open(demo.graph, (await api.readScript(demo.graph)).script);
			}
			return true;
		},
		[loadProject, settlePlace, saves],
	);

	/** Opens one of the projects the website keeps in this browser. */
	const openKeptProject = useCallback(
		async (id: string): Promise<boolean> => {
			if (!(await settlePlace())) return false;
			await saves.flushAll();
			const { root } = await openKept(id);
			return loadProject(root, false, false, "kept");
		},
		[loadProject, settlePlace, saves],
	);
	// A project the browser will not store is lost when another is opened.
	useEffect(() => {
		installLeaveQuestion(
			async (name, why) =>
				(await ask({
					kind: "confirm",
					title: `Lose ${name}?`,
					message: `This browser is not keeping it: ${why} Export it first, or delete another project to make room.`,
					confirmLabel: "Open and lose it",
					danger: true,
				})) === true,
		);
		installTakeOverQuestion(async (root) => {
			const choice = await ask({
				kind: "choice",
				title: "It is open in another tab",
				message:
					"Second View shows its place here, live, from another camera, and changes nothing. Take Over opens it here: the other tab saves nothing more, and a place changed there and not saved loses those changes.",
				choices: [
					{ value: "here", label: "Take Over" },
					...(root ? [{ value: "look", label: "Second View", primary: true }] : []),
				],
			});
			if (choice === "look" && root) becomeSecondView(root);
			return choice === "here";
		});
		return () => {
			installLeaveQuestion(null);
			installTakeOverQuestion(null);
		};
	}, [ask]);

	// A refresh for a newer build: what is open is saved first, or it waits.
	useEffect(() => {
		beforeRefresh(settleProject);
		return () => beforeRefresh(null);
	}, [settleProject]);

	/** New project…, which `useProjectActions` makes further down. */
	const askNewProject = useRef<() => void>(() => {});
	// The projects panel in Node Design and the docs opens a project through
	// here while the editor is kept behind them. See `setEditorOpener`.
	useEffect(() => {
		setEditorOpener({
			// The panel that asked has closed: a project that will not open is said here.
			open: (root) => switchProject(root),
			example: openExample,
			kept: openKeptProject,
			newProject: () => askNewProject.current(),
		});
		return () => setEditorOpener(null);
	}, [switchProject, openExample, openKeptProject]);

	/**
	 * Back from Node Design or the docs, which share this tab.
	 *
	 * The editor stayed as it was the whole time -- see `pageHost.tsx` -- but
	 * Node Design may have saved a node into one of the project's packs, and
	 * the palette should have it now rather than after a reload.
	 */
	useOnShown(() => {
		if (!project) return;
		void api.customNodes().then(
			({ custom }) => setCustomNodes(custom),
			() => {
				// The packs the editor had are still right enough to go on with.
			},
		);
	});

	/**
	 * The daemon's event stream.
	 *
	 * Open whenever a project is, rather than only on Dynamic, because it now
	 * carries three kinds of news. Dynamic-compile events say one happened that
	 * this tab did not ask for — a branch switch, a pull, another editor — and
	 * only ever arrive when the watcher is running. The `project` event says the
	 * daemon has been pointed somewhere else, and a tab that does not hear that
	 * goes on editing a document belonging to a project it is no longer serving.
	 * And `compile` events narrate a project compile while it runs, because the
	 * POST that asked for it does not answer until the whole walk is done.
	 */
	useEffect(() => {
		if (!project) return;
		const open = project.root;
		const stream = openEventStream();

		// Only the daemon's stream says it is ready, and the daemon watches the
		// graphs: in Dynamic mode it compiles each saved file itself.
		stream.addEventListener("ready", () => {
			hostCompilesOnSave.current = true;
		});

		stream.addEventListener("hot", (event) => {
			const detail = JSON.parse((event as MessageEvent).data) as {
				type: string;
				path: string;
				outcome?: CompileOutcome;
				message?: string;
			};
			// A save that changed nothing the file says, such as a node moved:
			// nothing was written, so there is nothing to show or reload. The
			// graph's own file did change, which `followDisk` still hears.
			if (detail.outcome?.unchanged) {
				void followDiskRef.current(detail.type, detail.path);
				return;
			}
			if (detail.type === "error") {
				const said = `${detail.path}: ${detail.message ?? "it could not be compiled."}`;
				if (said !== hotFailure.current) notify("Dynamic mode could not compile", said);
				hotFailure.current = said;
			}
			if (detail.type === "compiled") hotFailure.current = null;
			if (detail.outcome) {
				setOutcomes([detail.outcome]);
				noteOutcomes([detail.outcome], false);
				// When StyLua starts refusing, or says something new; every save
				// would be every few seconds.
				const said = detail.outcome.written ? (detail.outcome.unformatted ?? null) : null;
				if (said && said !== hotUnformatted.current) warnUnformatted([detail.outcome]);
				if (detail.outcome.written) hotUnformatted.current = said;
			}
			void api.tree().then(({ tree, place }) => setProject((p) => (p ? { ...p, tree, place } : p)));
			refreshTypes();
			refreshAliases();
			void followDiskRef.current(detail.type, detail.path);
		});

		/**
		 * The walk of a project compile, file by file, while it is running.
		 *
		 * A fresh walk announces itself by starting at 1, which is what resets
		 * the list — rather than the compile button clearing it, because the
		 * compile may have been started in another tab or by the watcher, and
		 * this tab wants to show that one too.
		 */
		stream.addEventListener("compile", (event) => {
			const step = JSON.parse((event as MessageEvent).data) as CompileStep;
			setProgress((steps) => {
				if (step.index === 1 && step.state === "working") return [step];
				const next = steps.slice();
				const at = next.findIndex((s) => s.index === step.index);
				if (at === -1) next.push(step);
				else next[at] = step;
				return next;
			});
		});

		// Sign in with Roblox started, finished or ended: Roswaal's own, which
		// says who and never a token.
		// The website's: the browser stopped keeping the open project, or keeps it again.
		stream.addEventListener("kept", (event) => {
			const { failure, taken } = JSON.parse((event as MessageEvent).data) as {
				failure?: string | null;
				taken?: boolean;
			};
			if (taken) {
				editorSide().leave();
				void ask({
					kind: "confirm",
					title: "Open in another tab",
					message: "This project was opened in another tab. Nothing more is saved in this one.",
					confirmLabel: "Go to my projects",
				}).then((yes) => yes === true && location.reload());
			} else if (failure === null)
				notify("Your project is being kept again", "This browser has stored it.");
			else
				notify(
					"Your project is not being kept",
					`This browser refused to store it: ${failure} Export it, or delete another project to make room.`,
				);
		});
		stream.addEventListener("roblox", (event) => {
			setRobloxStatus(JSON.parse((event as MessageEvent).data));
		});
		// The extensions' own events.
		for (const extension of EXTENSIONS) {
			for (const [name, handle] of Object.entries(extension.events ?? {})) {
				stream.addEventListener(name, (event) => {
					handle(JSON.parse((event as MessageEvent).data));
				});
			}
		}

		stream.addEventListener("project", (event) => {
			const { root, by } = JSON.parse((event as MessageEvent).data) as {
				root: string | null;
				by?: string;
			};
			// This tab's own opening: `loadProject` has its answer, before or after this news.
			if (!root || root === open || by === thisTab()) return;
			void followRef.current(open, root);
		});

		return () => stream.close();
	}, [project?.root, notify, loadProject, warnUnformatted, noteOutcomes]);

	const refreshTree = useCallback(async () => {
		const { tree, place } = await api.tree();
		setProject((p) => (p ? { ...p, tree, place } : p));
		for (const side of store.sideDocuments()) {
			if (side.kind !== "map" || side.doc.dirty) continue;
			const fresh = await api.readMap(side.doc.path).catch(() => null);
			if (!fresh || JSON.stringify(fresh.map) === JSON.stringify(side.doc.map)) continue;
			store.updateSide(`map:${side.doc.path}`, (was) =>
				was.kind === "map" && !was.doc.dirty
					? { kind: "map", doc: { ...was.doc, map: fresh.map } }
					: was,
			);
		}
		// Asked here rather than only after a compile. Renaming, moving and
		// deleting all change what is stale, and none of them compiles anything —
		// so the count went on describing whatever the last compile saw.
		await refreshStale();
		refreshTypes();
		refreshAliases();
	}, [refreshStale]);

	// -- documents ---------------------------------------------------------

	/** The directory a file is in, project-relative. */
	const dirOf = (filePath: string) => filePath.split("/").slice(0, -1).join("/");

	/** Enable Place Editing, as an import's answer sets it. */
	const setModifyDataModel = useCallback(
		(on: boolean) => updatePrefs({ modifyDataModel: on }),
		[updatePrefs],
	);

	/**
	 * A place file the developer has, as the open project's place, shown in
	 * DataModel. Asked first, as an import is, whether it is to be edited here.
	 */
	const addPlaceFile = useCallback(
		async (picked: File) => {
			const answer = await ask({
				kind: "form",
				title: "Import a place",
				message: `${picked.name} becomes the project's place. With View and Edit, Properties and DataModel can change it, with a backup first; Settings › Place Editor › Editing changes this later.`,
				fields: [dataModelField(prefs.modifyDataModel)],
				confirmLabel: "Import",
			});
			if (typeof answer !== "string") return;
			setModifyDataModel((JSON.parse(answer) as FormAnswers).dataModel === "edit");
			try {
				const data = new Uint8Array(await picked.arrayBuffer());
				const { file } = await api.addPlaceFile(picked.name, data);
				await refreshTree();
				setProjectView("datamodel");
				setPlaceSeen(true);
				notify("Place added", `${file} is the project's place.`);
			} catch (err) {
				notify("No place was added", errorMessage(err));
			}
		},
		[ask, notify, refreshTree, prefs.modifyDataModel, setModifyDataModel],
	);

	/** Adds Studio's starting place to a project that has none, and shows it in DataModel. */
	const addPlace = useCallback(async () => {
		try {
			const { file } = await api.newPlace();
			await refreshTree();
			if (file.startsWith(".roswaal/places/")) {
				notify("Place added", `${file} waits there. Use it from its row to work in it.`);
				return;
			}
			setProjectView("datamodel");
			setPlaceSeen(true);
			notify(
				"Place added",
				`${file}: a baseplate, a spawn and the usual services, as a new project starts with.`,
			);
		} catch (err) {
			notify("No place was added", errorMessage(err));
		}
	}, [notify, refreshTree]);

	/** A copy of the place in use, waiting in .roswaal/places. */
	const copyPlace = useCallback(async () => {
		try {
			const { file } = await api.copyPlace();
			await refreshTree();
			notify("Place copied", `${file} waits there, as the file was. Use it from its row.`);
		} catch (err) {
			notify("The place was not copied", errorMessage(err));
		}
	}, [notify, refreshTree]);

	/**
	 * What opening a place from the tree needs, as it is now: `openEntry` is
	 * made once, so it reads these rather than the first render's.
	 */
	const placeContext = useRef<{
		place: string | null | undefined;
		setConfig: (patch: Partial<RoswaalConfig>) => Promise<void>;
		settle: () => Promise<boolean>;
	}>({ place: null, setConfig: async () => {}, settle: async () => true });

	// The output folder, for what a Luau file opened from a stable callback is.
	const outDirRef = useRef("");
	outDirRef.current = project?.config.outDir ?? "";
	const treeRef = useRef<readonly TreeEntry[]>([]);
	treeRef.current = project?.tree ?? [];
	/** The project's settings, for Live Sync's callbacks, which outlive a render. */
	const configRef = useRef(project?.config);
	configRef.current = project?.config;
	// The tree changed: an open Luau tab follows what its file now is -- its
	// graph deleted, moved, or recovered -- rather than what it was when opened.
	useEffect(() => {
		if (!project) return;
		for (const side of store.getSides()) {
			if (side.kind !== "luau") continue;
			const entry = findTreeEntry(project.tree, side.doc.path);
			// Roswaal's output, gone from disk with its tab still open -- its graph
			// deleted, and the file with it: the tab's text is all that is left,
			// so it is offered back as Recover graph.
			const gone = !entry && Boolean(side.doc.generatedFrom || side.doc.orphaned);
			if (!entry && !gone) continue;
			const now = gone
				? { orphaned: true }
				: luauFacts(entry, side.doc.path, side.doc.text, project.config.outDir);
			if (sameFacts(now, side.doc)) continue;
			store.updateSide(`luau:${side.doc.path}`, (s) => {
				if (s.kind !== "luau") return s;
				const { generatedFrom: _g, orphaned: _o, ...rest } = s.doc;
				return { kind: "luau", doc: { ...rest, ...now } };
			});
		}
	}, [project]);

	/** A model file in a tab by itself, in the Place Editor, its instances in DataModel. */
	const showModel = useCallback((path: string) => {
		setProjectView("datamodel");
		setPlaceSeen(true);
		store.openSide({ kind: "model", doc: { path } });
	}, []);

	/** Model files from this device, or made of what is picked: each kept in the project, and opened. */
	const openModels = useCallback(
		async (files: readonly { name: string; data: Uint8Array }[]) => {
			for (const { name, data } of files) {
				try {
					const { file } = await api.addModelFile(name, data);
					await refreshTree();
					showModel(file);
				} catch (err) {
					notify(`${name} was not opened`, errorMessage(err));
				}
			}
		},
		[notify, refreshTree, showModel],
	);
	useEffect(() => setModelOpener((files) => void openModels(files)), [openModels]);
	useEffect(() => setModelAsker(ask), [ask]);
	const modelInput = useRef<HTMLInputElement>(null);
	// A model file dropped anywhere but on the 3D view or a row of DataModel's,
	// which put it in what they show: opened by itself.
	useEffect(() => {
		const taken = (e: DragEvent) =>
			e.defaultPrevented ||
			!carriesFiles(e.dataTransfer) ||
			(e.target instanceof Element && e.target.closest(".viewport") !== null);
		const over = (e: DragEvent) => {
			if (taken(e)) return;
			e.preventDefault();
			if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
		};
		const drop = (e: DragEvent) => {
			if (taken(e)) return;
			const files = [...(e.dataTransfer?.files ?? [])].filter((file) => isModelFile(file.name));
			if (files.length === 0) return;
			e.preventDefault();
			void openModelFiles(files);
		};
		addEventListener("dragover", over);
		addEventListener("drop", drop);
		return () => {
			removeEventListener("dragover", over);
			removeEventListener("drop", drop);
		};
	}, []);
	const modelFacts = useModelFacts(frontModel);
	const placeThere = project?.place;
	const modelActions = useMemo(() => {
		if (frontModel === null) return undefined;
		const bytes = async (what: string, then: (made: { name: string; data: BlobPart }) => void) => {
			try {
				const key = placeKey(frontModel);
				await placeSettled(key);
				const { stamp } = historyOf(key);
				if (stamp) then(await api.modelBytes(stamp));
			} catch (err) {
				notify(what, errorMessage(err));
			}
		};
		return {
			unread: modelFacts?.unread ?? [],
			copyOnly: modelFacts?.copyOnly ?? false,
			download: () =>
				void bytes("The model was not downloaded", ({ name, data }) =>
					download(new Blob([data]), name),
				),
			...(placeThere
				? {
						insert: () =>
							void bytes("The model was not put in the place", ({ name, data }) => {
								// Given to the place's tree once that is the one there is.
								toPlace.current = [new File([data], name)];
								setPlaceSeen(true);
								setProjectView("datamodel");
								store.openSide({ kind: "place", doc: { path: placeThere } });
							}),
					}
				: {}),
		};
	}, [frontModel, modelFacts, placeThere, notify]);

	const openEntry = useCallback(async (entry: TreeEntry): Promise<void> => {
		// A package listed under wally.toml opens the module a require of it reaches.
		if (entry.kind === "package") {
			if (entry.target)
				return openEntry({
					path: entry.target,
					name: entry.target.split("/").pop()!,
					kind: "luau",
				});
			return;
		}
		if (entry.kind === "wally") return;
		if (entry.kind === "model") return showModel(entry.path);
		// The project's place opens in DataModel; another one can become it.
		if (entry.kind === "place") {
			const { place, setConfig: saveConfig, settle } = placeContext.current;
			if (entry.path === place) {
				setProjectView("datamodel");
				setPlaceSeen(true);
				store.openSide({ kind: "place", doc: { path: entry.path } });
				return;
			}
			// Any other place swaps in: the one in use waits in .roswaal/places.
			const yes = await ask({
				kind: "confirm",
				title: `Use ${entry.name}?`,
				message: place
					? `${place} moves to .roswaal/places, and ${entry.name} takes its place. DataModel, Properties, the Place Editor and Export read it from then on.`
					: `${entry.name} becomes the project's place.`,
				confirmLabel: "Use It",
			});
			if (yes !== true || !(await settle())) return;
			// Where you are stays where you are: a graph in front stays in front.
			// The old place's tab, if one is open, shows the new place instead.
			const tabs = store.getTabs();
			const placeTab = place ? tabs.find((t) => t.kind === "place" && t.path === place) : undefined;
			const front = tabs.find((t) => t.active)?.key;
			try {
				const { file } = await api.usePlace(entry.path);
				if (place) store.closePath(place);
				await saveConfig({ place: file });
				await refreshTree();
				if (placeTab) {
					store.openSide({ kind: "place", doc: { path: file } });
					if (!placeTab.active && front) store.activate(front);
				}
			} catch (err) {
				notify("The place was not changed", errorMessage(err));
			}
			return;
		}
		// Each opens in a tab of its own, beside the graphs, and leaves them open.
		if (entry.kind === "luaurc") {
			const { files } = await api.luaurcFiles();
			store.openSide({ kind: "luaurc", doc: { dir: dirOf(entry.path), files } });
			return;
		}
		if (entry.kind === "luau") {
			const { text } = await api.readSource(entry.path);
			store.openSide({
				kind: "luau",
				doc: {
					path: entry.path,
					text,
					...luauFacts(entry, entry.path, text, outDirRef.current),
				},
			});
			return;
		}
		if (entry.kind === "nodemap") {
			const { map } = await api.readMap(entry.path);
			store.openSide({ kind: "map", doc: { path: entry.path, map, dirty: false } });
			return;
		}
		// Already loaded: go to its tab rather than re-reading, which would throw
		// away its undo history and where it was scrolled to. `showGraph` puts
		// the tab back when only a function's tab is keeping the file open.
		if (store.showGraph(entry.path)) return;
		const { script } = await api.readScript(entry.path);
		store.open(entry.path, script);
	}, []);

	/**
	 * Opens a graph by path rather than by tree entry.
	 *
	 * A generated file knows the graph it came from as a path and nothing more,
	 * and hunting for that entry in the tree to open it the long way round would
	 * be work for its own sake.
	 */
	const openGraphPath = useCallback(
		async (path: string) => {
			try {
				if (store.showGraph(path)) return;
				const { script } = await api.readScript(path);
				store.open(path, script);
			} catch (err) {
				notify("Could not open that graph", errorMessage(err));
			}
		},
		[notify],
	);

	// -- Script analysis -----------------------------------------------------

	// Another project's graphs are not this one's.
	useEffect(() => {
		setChecked(null);
		setEditedSince(new Set());
	}, [project?.root]);

	/** Check: every graph compiled and nothing written, for the Project scope. */
	const runCheck = useCallback(async () => {
		setWalkIsCheck(true);
		setChecking("Checking…");
		try {
			// The graphs as they are on screen, edits not yet saved included.
			await saves.flushAll();
			for (const { path: open, script } of store.unsaved()) await api.writeScript(open, script);
			const { results } = await api.compile({ write: false });
			noteOutcomes(results, true);
		} catch (err) {
			notify("Could not check the project", errorMessage(err));
		} finally {
			setChecking(null);
		}
	}, [noteOutcomes, notify, saves]);

	/** A problem clicked: its graph opened, if it is not the open one, and the node framed. */
	const goToProblem = useCallback(
		async (path: string, nodeId?: string) => {
			if (path !== editor.path) await openGraphPath(path);
			if (!nodeId) return;
			setCodeFull(false);
			// A frame later, so a graph just opened is the one revealed in.
			requestAnimationFrame(() => {
				store.reveal(nodeId);
				requestAnimationFrame(() => frameNode(nodeId, registry));
			});
		},
		[openGraphPath, registry, editor.path],
	);

	/**
	 * Another tab opened another project, which the daemon then has open for
	 * all of them: this tab says so and goes along. Heard from the daemon's
	 * news, or from a write it refused where that came sooner; once for both.
	 *
	 * The documents are closed rather than kept open over a project they do not
	 * belong to, for the next keystroke would try to save them again.
	 */
	const following = useRef<string | null>(null);
	const follow = useCallback(
		async (from: string, to: string) => {
			if (following.current === to) return;
			following.current = to;
			const place = placeSaveState().unsaved;
			const { title, message } = movedWords({ from, to, lost: leaveDocuments(), place });
			abandoned.current = true;
			notify(title, message);
			try {
				await loadProject(to, "follow");
			} finally {
				if (following.current === to) following.current = null;
			}
		},
		[notify, loadProject, leaveDocuments],
	);
	const followRef = useRef(follow);
	followRef.current = follow;

	/**
	 * A write the daemon refused because it is now serving a different project.
	 * Nothing was written, which is the point -- before the guard existed this
	 * was a silent success into the wrong repository.
	 */
	const onProjectChanged = useCallback(async (err: ProjectChangedError) => {
		if (opening.current.asked > 0) {
			opening.current.refused = err;
			return;
		}
		// Followed already: the write was on its way since before.
		if (!err.root || err.root === openRoot.current) return;
		await followRef.current(openRoot.current ?? err.root, err.root);
	}, []);

	/** Reports a failed write, telling a moved project apart from a real error. */
	const onWriteFailed = useCallback(
		(err: Error) => {
			if (err instanceof ProjectChangedError) void onProjectChanged(err);
			// A notice rather than a window: a save that fails while you work
			// should not stop the work. The full error is a click away.
			else {
				showToast({
					title: "Could not save",
					detail: "Click for details",
					tone: "warn",
					onClick: () => notify("Could not save", err.message),
				});
			}
		},
		[notify, onProjectChanged],
	);

	writeFailed.current = onWriteFailed;

	// -- compiling ---------------------------------------------------------

	// Defined further down, by the project actions; read through refs so the
	// compile can follow a moved folder and ask again with the answer.
	const followMoveRef = useRef<((from: string, to: string) => Promise<void>) | null>(null);
	const runCompileMapRef = useRef<
		((path: string | undefined, force?: boolean, merge?: boolean) => Promise<void>) | null
	>(null);

	const runCompileMap = useCallback(
		async (path: string | undefined, force = false, merge = false): Promise<void> => {
			setBusy("Writing project file…");
			try {
				// A folder may move under the open graphs: what they hold has to
				// be on disk first, or a late autosave writes them back where
				// they were.
				await saves.flushAll();
				for (const { path: open, script } of store.unsaved()) await api.writeScript(open, script);
				const { results } = await api.compileMap({ path, write: true, force, merge });
				setMapOutcomes(results);
				setStatusOpen(true);
				// The tabs and the open file follow a folder that moved.
				for (const move of results.flatMap((r) => r.moved ?? [])) {
					await followMoveRef.current?.(move.graphsFrom, move.graphsTo);
					await followMoveRef.current?.(move.from, move.to);
				}
				await refreshTree();
				const moved = results.flatMap((r) => r.moved ?? []);
				if (moved.length > 0) {
					const kept = moved.reduce((n, m) => n + m.kept.length, 0);
					showToast({
						title:
							moved.length === 1
								? `Moved ${moved[0].name} to ${moved[0].to}`
								: `Moved ${moved.length} folders to their new paths`,
						detail:
							kept > 0
								? `${kept} file${kept === 1 ? "" : "s"} stayed behind: see Script analysis`
								: "With its graphs, recompiled there",
						icon: "folderOpen",
						tone: kept > 0 ? "warn" : "ok",
					});
				}
				// The new folder had files: moving into it is a decision.
				const held = results.flatMap((r) => r.held ?? []);
				if (held.length > 0 && !merge) {
					const ok = await ask({
						kind: "confirm",
						title: "Move into a folder that has files?",
						message:
							"These map entries point at folders that already hold files. Moving puts the old " +
							"folder's files beside them; a file whose name is already there stays where it was.",
						items: held.map((h) => `${h.name}: ${h.from}/ → ${h.to}/`),
						confirmLabel: "Move",
					});
					if (ok === true) {
						await runCompileMapRef.current?.(path, force, true);
						return;
					}
				}
				const one = path && results.length === 1 ? results[0] : undefined;
				if (moved.length > 0) {
					// Said by the toast above.
				} else if (one?.written) {
					const made = one.made?.length ?? 0;
					showToast({
						title: `Wrote ${one.outputPath}`,
						detail: made > 0 ? `Made ${made} folder${made === 1 ? "" : "s"} it syncs` : undefined,
						icon: "build",
						tone: "ok",
					});
				} else if (one?.skipped) {
					showToast({ title: "Not written", detail: one.skipped, tone: "warn" });
				}
			} catch (err) {
				notify("Something went wrong", errorMessage(err));
			} finally {
				setBusy(null);
			}
		},
		[refreshTree, saves, ask],
	);

	runCompileMapRef.current = runCompileMap;

	/** Opens the overwrite question for a file a compile left alone; see `overwriteWith`. */
	const overwriteRef = useRef<((outcome: CompileOutcome) => Promise<void>) | null>(null);
	/**
	 * Compiles one graph, or the project. `asked`: the developer compiled this
	 * graph themselves, so a file it would overwrite is shown and asked about
	 * at once, rather than left for the status panel. A compile on save asks
	 * nothing.
	 */
	const runCompile = useCallback(
		async (path: string | undefined, write: boolean, force = false, asked = false) => {
			setBusy(write ? "Compiling…" : "Checking…");
			setCompiling(true);
			try {
				if (!path) setWalkIsCheck(false);
				// What is on screen, not what was last saved: a compile asked for
				// straight after an edit read the file from before it, and listed the
				// error just fixed until the next one.
				await saves.flushAll();
				for (const { path: open, script } of store.unsaved()) await api.writeScript(open, script);
				const { results } = await api.compile({ path, write, force });
				setOutcomes(results);
				// What was compiled is what is open now: the Build button's dot goes.
				if (write) {
					if (path) {
						const now = store.document(path)?.script;
						if (now) compiledAs.current.set(path, now);
					} else compiledAs.current.clear();
				}
				if (write) noteOutcomes(results, !path);
				setStatusOpen(true);
				if (write) await refreshTree();
				// One graph compiled: say what it wrote, where you are looking.
				// A project's compile has its own progress toast.
				const one = path && write && results.length === 1 ? results[0] : undefined;
				if (write && !one) warnUnformatted(results);
				if (one?.written && one.unformatted) {
					warnUnformatted([one]);
				} else if (one?.written) {
					const name = graphLabel(path ?? "");
					showToast({
						title: `Compiled ${name}`,
						detail: one.outputPath,
						icon: "build",
						tone: "ok",
					});
				} else if (one?.skipped) {
					const failed = one.diagnostics.some((d) => d.severity === "error");
					if (asked && !failed) void overwriteRef.current?.(one);
					else showToast({ title: "Not written", detail: one.skipped, tone: "warn" });
				}
			} catch (err) {
				notify("Something went wrong", errorMessage(err));
			} finally {
				setBusy(null);
				setCompiling(false);
			}
		},
		[refreshTree, warnUnformatted, noteOutcomes, saves],
	);

	/**
	 * Overwriting a file Roswaal did not write, after showing what changes.
	 *
	 * The file is somebody's own work until this point, and an imported graph
	 * is the usual way here, so what the graph would write is put beside what
	 * is there first. A file that cannot be read has nothing to show, and is
	 * still asked about.
	 */
	const overwriteWith = useCallback(
		async (outcome: CompileOutcome) => {
			let current: string | undefined;
			try {
				current = (await api.readSource(outcome.outputPath)).text;
			} catch {
				current = undefined;
			}
			const diff = current === undefined ? [] : diffLines(current, outcome.code);
			const changed = diff.filter((d) => d.kind !== "same").length;
			const ok = await ask({
				kind: "confirm",
				title: `Overwrite ${outcome.outputPath}?`,
				message:
					current === undefined
						? "Roswaal did not write this file. Compiling replaces it with the graph's output."
						: changed === 0
							? "Roswaal did not write this file, but the graph writes the same lines. Overwriting takes it over."
							: `Roswaal did not write this file. ${changed} line${changed === 1 ? "" : "s"} change:`,
				diff: shownLines(diff),
				confirmLabel: "Overwrite",
				danger: true,
			});
			if (ok === true) await runCompile(outcome.scriptPath, true, true);
		},
		[ask, runCompile],
	);
	overwriteRef.current = overwriteWith;

	/**
	 * Syncback: a generated file somebody changed since it was compiled, brought
	 * into its graph. The graph is rebuilt from the file, as Import as graph
	 * builds one, as one edit that Undo puts back; then it is compiled over
	 * the file, which is the graph's again.
	 */
	const syncBack = useCallback(
		async (outcome: CompileOutcome) => {
			const ok = await ask({
				kind: "confirm",
				title: `Bring ${outcome.outputPath.split("/").pop()} into its graph?`,
				message:
					"The graph is rebuilt from the file as it is now, as Import as graph builds one: its nodes and layout become the import's. Undo puts the graph back.",
				confirmLabel: "Bring into graph",
			});
			if (ok !== true) return;
			try {
				const { script } = await api.syncback(outcome.scriptPath);
				if (openPath.current !== outcome.scriptPath) await openGraphPath(outcome.scriptPath);
				if (openPath.current !== outcome.scriptPath) return;
				store.edit(() => script, { keepNames: true });
				await runCompile(outcome.scriptPath, true, true);
			} catch (err) {
				notify("Not brought into the graph", errorMessage(err));
			}
		},
		[ask, openGraphPath, runCompile],
	);

	/**
	 * A draft of a graph's Luau begins or is let go of. While one is open,
	 * Dynamic compiles of the graph wait; letting go runs the one that waited.
	 */
	/**
	 * Recover graph, on output no graph writes now: a graph made of it again
	 * (of the draft, when there is one) where compiling it writes this file,
	 * then opened.
	 */
	const recoverOrphan = useCallback(
		async (luauPath: string, draft: string | null): Promise<boolean> => {
			const name = luauPath.split("/").pop() ?? luauPath;
			const ok = await ask({
				kind: "confirm",
				title: `Recover a graph from ${name}?`,
				message:
					(draft === null ? "A graph is made from this Luau" : "A graph is made from your edits") +
					", where compiling it writes this file again. Its nodes are rebuilt as Import as graph builds them; the old graph's layout and comment boxes do not come back.",
				confirmLabel: "Recover graph",
				icon: "graph",
			});
			if (ok !== true) return false;
			// A file already gone is recovered from its tab's text.
			const gone = !findTreeEntry(treeRef.current, luauPath);
			const tab = store.getSides().find((s) => s.kind === "luau" && s.doc.path === luauPath);
			const text = draft ?? (gone && tab?.kind === "luau" ? tab.doc.text : undefined);
			try {
				const out = await api.recoverGraph(luauPath, text);
				if (out.compiled) noteOutcomes([out.compiled], false);
				await refreshTree();
				void refreshStale();
				await refreshLuauTab(luauPath);
				// The graph opening is the answer: no notice to dismiss on top of it.
				await openGraphPath(out.path);
				return true;
			} catch (err) {
				notify("Not recovered", errorMessage(err));
				return false;
			}
		},
		[ask, notify, noteOutcomes, refreshTree, refreshStale, openGraphPath],
	);

	/** Delete, on output no graph writes now: the file goes, and its tab with it. */
	const deleteOrphan = useCallback(
		async (luauPath: string): Promise<void> => {
			const name = luauPath.split("/").pop() ?? luauPath;
			const gone = !findTreeEntry(treeRef.current, luauPath);
			const ok = await ask({
				kind: "confirm",
				title: gone ? `Let ${name} go?` : `Delete ${name}?`,
				message: gone
					? "Its file is already gone. Closing the tab lets go of this text, and nothing brings it back."
					: "No graph writes it now, so nothing will make it again. This cannot be undone.",
				confirmLabel: gone ? "Close it" : "Delete",
				danger: true,
			});
			if (ok !== true) return;
			if (gone) {
				forgetDraft(luauPath);
				store.closeDocument(`luau:${luauPath}`);
				return;
			}
			try {
				const { removed } = await api.removeOrphans([luauPath]);
				if (removed === 0) {
					notify("Not deleted", `${name} no longer reads as Roswaal's output.`);
					return;
				}
				forgetDraft(luauPath);
				store.closeDocument(`luau:${luauPath}`);
				await refreshTree();
				void refreshStale();
			} catch (err) {
				notify("Not deleted", errorMessage(err));
			}
		},
		[ask, notify, refreshTree, refreshStale],
	);

	const setDraftOpen = useCallback(
		async (graphPath: string, open: boolean, luauPath?: string) => {
			if (open) drafting.current.add(graphPath);
			else drafting.current.delete(graphPath);
			if (open && luauPath) draftFiles.current.set(graphPath, luauPath);
			else if (!open) draftFiles.current.delete(graphPath);
			try {
				const { compiled } = await api.draft(graphPath, open);
				if (!compiled) return;
				noteOutcomes([compiled], false);
				if (compiled.outputPath) await refreshLuauTab(compiled.outputPath);
				await refreshTree();
			} catch {
				// The host is gone or refused; a draft is still only in the editor.
			}
		},
		[noteOutcomes, refreshTree],
	);

	// A draft's tab closed: the draft goes with it, and Dynamic mode compiles again.
	useEffect(
		() =>
			store.subscribe(() => {
				if (draftFiles.current.size === 0) return;
				const open = new Set(store.getTabs().map((t) => t.key));
				for (const [graph, luau] of [...draftFiles.current]) {
					if (open.has(`luau:${luau}`)) continue;
					forgetDraft(luau);
					void setDraftOpen(graph, false);
				}
			}),
		[setDraftOpen],
	);

	// The first project this page has: it holds no drafts yet, so any the host
	// still holds are from before a reload, and their graphs' Dynamic compiles
	// would wait for a draft nobody has. Let go of them, once a page.
	const draftsReleased = useRef(false);
	useEffect(() => {
		if (!project || draftsReleased.current) return;
		draftsReleased.current = true;
		void api
			.releaseDrafts()
			.then(async ({ compiledAll }) => {
				if (compiledAll.length === 0) return;
				noteOutcomes(compiledAll, false);
				await refreshTree();
			})
			.catch(() => undefined);
	}, [project, noteOutcomes, refreshTree]);

	/**
	 * Apply to graph: what the draft changes is shown first, then patched into
	 * the graph as one edit that Undo puts back, keeping every node the draft
	 * leaves alone, and compiled over the file, which is the graph's again.
	 */
	const applyDraft = useCallback(
		async (graphPath: string, luauPath: string, text: string): Promise<boolean> => {
			let answer: Awaited<ReturnType<typeof api.draftPreview>>;
			try {
				answer = await api.draftPreview(graphPath, text, store.document(graphPath)?.script);
			} catch (err) {
				notify("Not applied", errorMessage(err));
				return false;
			}
			const { script, preview } = answer;
			const dialog = draftDialog(graphLabel(graphPath), preview);
			const ok = await ask({
				kind: "confirm",
				...dialog,
				diff: preview.diff,
				confirmLabel: "Apply to graph",
			});
			if (ok !== true) return false;
			try {
				if (openPath.current !== graphPath) await openGraphPath(graphPath);
				if (openPath.current !== graphPath) return false;
				// The names as the Luau typed them: syncback's preview converts
				// them, in naming conventions' part B.
				store.edit(() => script, { keepNames: true });
				await runCompile(graphPath, true, true);
				drafting.current.delete(graphPath);
				draftFiles.current.delete(graphPath);
				await api.draft(graphPath, false).catch(() => undefined);
				await refreshLuauTab(luauPath);
				return true;
			} catch (err) {
				notify("Not applied", errorMessage(err));
				return false;
			}
		},
		[ask, notify, openGraphPath, runCompile],
	);

	/**
	 * Convert to Code Block and Convert to Expression: nodes folded into one,
	 * writing the same Luau (core/fold.ts), as one edit Undo puts back; a
	 * refusal says why, and changes nothing.
	 */
	const foldNodes = useCallback(
		async (ids: string[], as: "block" | "expression") => {
			const { path: graphPath, script: before } = store.getSnapshot();
			if (!graphPath || !before) return;
			let answer: Awaited<ReturnType<typeof api.fold>>;
			try {
				answer = await api.fold(graphPath, ids, as, before);
			} catch (err) {
				notify("Not converted", errorMessage(err));
				return;
			}
			if (!answer.ok) {
				notify("Not converted", answer.reason);
				return;
			}
			const now = store.getSnapshot();
			if (now.path !== graphPath || now.script !== before) {
				notify("Not converted", "The graph changed meanwhile. Convert it again.");
				return;
			}
			const { script, made } = answer;
			store.edit(() => script, { keepNames: true });
			store.select([made]);
		},
		[notify],
	);

	/**
	 * Convert to Nodes: Code Blocks made into the nodes their code imports as,
	 * writing the same Luau. A change that stays within the blocks is one edit
	 * Undo puts back; one that reaches further -- a loop reading a local that
	 * another Code Block declares takes that block too -- shows what it
	 * changes first, as Apply to graph does.
	 */
	const convertBlocks = useCallback(
		async (ids: string[]) => {
			const { path: graphPath, script: before } = store.getSnapshot();
			if (!graphPath || !before) return;
			let answer: Awaited<ReturnType<typeof api.unfold>>;
			try {
				answer = await api.unfold(graphPath, ids, before);
			} catch (err) {
				notify("Not converted", errorMessage(err));
				return;
			}
			const { script, preview } = answer;
			// Nothing became nodes: what was asked about is back, word for word, as
			// a Code Block or a Luau Expression among the nodes the import made.
			const raw = (def: string) => def === "code.custom" || def === "value.expression";
			const textOf = (n: GraphNode) => {
				const code = n.literals?.code;
				return code && "v" in code ? String(code.v) : "";
			};
			const added = new Set(preview.added.map((n) => n.id));
			const still = new Set(script.nodes.filter((n) => added.has(n.id) && raw(n.def)).map(textOf));
			const asked = before.nodes.filter((n) => ids.includes(n.id)).map(textOf);
			if (asked.every((text) => still.has(text))) {
				notify(
					"Nothing to convert",
					ids.length === 1
						? "Roswaal has no nodes for this code yet, so it stays as it is."
						: "Roswaal has no nodes for this code yet, so they stay as they are.",
				);
				return;
			}
			const wider =
				preview.level !== "statement" || preview.removed.some((n) => !ids.includes(n.id));
			if (wider) {
				const ok = await ask({
					kind: "confirm",
					...draftDialog(graphLabel(graphPath), preview),
					title: "Convert to Nodes?",
					diff: preview.diff,
					confirmLabel: "Convert to Nodes",
				});
				if (ok !== true) return;
			}
			const now = store.getSnapshot();
			if (now.path !== graphPath || now.script !== before) {
				notify("Not converted", "The graph changed meanwhile. Convert it again.");
				return;
			}
			// The names as the graph has them: converting renames nothing.
			store.edit(() => script, { keepNames: true });
		},
		[ask, notify],
	);

	/**
	 * Live Sync's pause (core/liveSync.ts): the draft applied to its graph
	 * without a preview, one step of the graph's undo, the code editor kept
	 * on screen. A large edit waits for Apply to graph unless the project
	 * applies those too; Luau that does not read says where.
	 */
	const livePause = useCallback(async (graphPath: string, text: string): Promise<LiveResult> => {
		let answer: Awaited<ReturnType<typeof api.draftPreview>>;
		try {
			answer = await api.draftPreview(graphPath, text, store.document(graphPath)?.script);
		} catch (err) {
			return {
				kind: "error",
				message: errorMessage(err).replace(/^The draft could not be read as Luau\.\s*/, ""),
			};
		}
		const step = liveStep(answer.preview, configRef.current?.liveSyncLarge === true);
		if (step === "wait-unread")
			return { kind: "unread", message: `line ${unreadLine(answer.preview)} is not Luau yet` };
		if (step === "same") return { kind: "same" };
		if (step === "wait-large") return { kind: "large", summary: liveSummary(answer.preview) };
		if (!store.document(graphPath)) {
			const { script } = await api.readScript(graphPath);
			store.openBehind(graphPath, script);
		}
		if (!store.editDocument(graphPath, () => answer.script))
			return { kind: "error", message: "the graph is busy; applied at the next pause" };
		return { kind: "applied", summary: liveSummary(answer.preview) };
	}, []);

	/** Live Sync on leaving the code editor: the graph compiled and its file written, the draft let go. */
	const liveSettle = useCallback(
		async (graphPath: string, luauPath: string): Promise<void> => {
			try {
				await runCompile(graphPath, true, true);
			} finally {
				drafting.current.delete(graphPath);
				draftFiles.current.delete(graphPath);
				await api.draft(graphPath, false).catch(() => undefined);
				await refreshLuauTab(luauPath);
			}
		},
		[runCompile],
	);

	/**
	 * Writes `roswaal.json` and takes the daemon's answer as the truth.
	 *
	 * A rejection used to be an unhandled promise, which was survivable while
	 * the only caller was a two-position toggle that could not really fail. The
	 * settings panel writes paths, and a path the daemon refuses has to say so —
	 * otherwise the field goes on showing the value that was not saved.
	 */
	const setConfig = useCallback(
		async (patch: Partial<RoswaalConfig>) => {
			if (!project) return;
			const config = { ...project.config, ...patch };
			try {
				const saved = await api.saveConfig(config);
				setProject({ ...project, config: saved.config });
				// Only the settings that decide what is on disk, and where. A
				// compile-mode toggle changes nothing the tree shows, and it is the
				// one of these that gets pressed repeatedly.
				const rereads = ["sourceDir", "outDir", "nodePaths", "packageSync"];
				if (rereads.some((key) => key in patch)) await refreshTree();
			} catch (err) {
				if (err instanceof ProjectChangedError) void onProjectChanged(err);
				else notify("That setting was not saved", errorMessage(err));
			}
		},
		[project, refreshTree, notify, onProjectChanged],
	);
	placeContext.current = {
		place: project?.place,
		setConfig,
		settle: () => settleFile(null),
	};

	// Ctrl+S, or Cmd, saves the place while it has the keys: see `placeHasKeys`.
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (!saveKey(e) || !showing() || !frontFile || !placeHasKeys(e.target)) return;
			e.preventDefault();
			if (!dialogOpen.current) void savePlace(frontModel);
		};
		addEventListener("keydown", onKey);
		return () => removeEventListener("keydown", onKey);
	}, [showing, frontFile, frontModel, dialogOpen, savePlace]);

	// Leaving the page with the place's changes not saved, or by keys meant for the view: the browser asks.
	useEffect(() => {
		const keys = watchKeys(window);
		const leaving = (e: BeforeUnloadEvent) => {
			if (!keys.slipped() && !placeSaveState().unsaved && unsavedModels().length === 0) return;
			e.preventDefault();
			e.returnValue = "";
		};
		addEventListener("beforeunload", leaving);
		return () => {
			keys.stop();
			removeEventListener("beforeunload", leaving);
		};
	}, []);

	/** Tabs closed from their row: the place's asks first when its changes are not saved. */
	const closeTabs = useCallback(
		async (keys: string[], keep?: string) => {
			for (const doc of documents)
				if (keys.includes(doc.key) && (doc.kind === "place" || doc.kind === "model"))
					if (!(await settleFile(doc.kind === "model" ? doc.path : null))) return;
			if (keys.length === 1 && keep === undefined) store.closeDocument(keys[0]);
			else store.closeDocuments(keys, keep);
			const left = documents.find(
				(doc) => doc.kind === "place" && keys.includes(doc.key) && shapesWaitIn(doc.path),
			);
			if (left?.kind === "place")
				showToast({
					title: "Your shapes are waiting",
					detail: `They are not in ${left.path.split("/").pop()} yet. Press to open it.`,
					icon: "shapes",
					onClick: () => store.openSide({ kind: "place", doc: { path: left.path } }),
				});
		},
		[documents, settleFile],
	);
	/** The tabs as the row shows them: the place's dotted while its changes are not saved. */
	const shownDocuments = useMemo(
		() =>
			placeUnsaved || modelsUnsaved.length > 0
				? documents.map((d) =>
						(d.kind === "place" && placeUnsaved) ||
						(d.kind === "model" && modelsUnsaved.includes(d.path))
							? { ...d, dirty: true }
							: d,
					)
				: documents,
		[documents, placeUnsaved, modelsUnsaved],
	);

	/** Graphs whose generated Luau is open as a draft in the code editor. */
	const drafting = useRef(new Set<string>());
	/** The Luau file each draft is of, by graph. */
	const draftFiles = useRef(new Map<string, string>());
	const { writeGraph, followDiskRef } = useAutosave({
		saves,
		project,
		ask,
		notify,
		onWriteFailed,
		runCompile,
		hostCompilesOnSave,
		onMapCompiled: setMapOutcomes,
		// A map row says what it writes and syncs, read with the tree.
		onMapSettled: () => void refreshTree(),
		onGraphSaved: (path) => setEditedSince((was) => new Set(was).add(path)),
		drafting,
	});

	// Set once useProjectActions has the menu's state; the shortcut is wired before it.
	const openExport = useRef<() => void>(() => {});
	const { locked, presets, promotePin, realign, refactor, spawn, spawnComment, splitOrRecombine } =
		useGraphCommands({
			editor,
			project,
			registry,
			prefs,
			updatePrefs,
			ask,
			dialogOpen,
			clipboard,
			setHasClip,
			pointerAt,
			menu,
			setMenu,
			setPreviewOpen,
			setDocsJump,
			openExport: () => openExport.current(),
			compiling,
			runCompile,
			runCompileMap,
			source,
			mapDoc,
		});

	// The Collection the visual picker is open on: the wire dropped off one,
	// or, opened on the canvas, the Collection of the one node selected.
	const pickerCollection = useMemo(() => {
		if (!nodePicker || !editor.script) return undefined;
		return (
			nodePicker.from ??
			selectedCollectionWire(viewOf(editor.script, editor.graph), registry, editor.selection)
		);
	}, [nodePicker, editor.script, editor.graph, editor.selection, registry]);

	const {
		createGraphIn,
		createGraphNear,
		createMapIn,
		importLuauFile,
		importLuauFiles,
		exportOpen,
		importPlace,
		importRojo,
		importZip,
		inDir,
		newProject,
		onPackageZip,
		addingPackage,
		setAddingPackage,
		addPackage,
		onPlaceOpenFile,
		onPlaceOpenScript,
		onTreeDelete,
		onTreeMove,
		onTreeNewFolder,
		onTreeOpen,
		onTreeOpenFunction,
		onTreePackage,
		onTreeRename,
		onTreeReveal,
		openFolder,
		packageZipInput,
		placeGraphFor,
		reopenFolder,
		resetProject,
		setExportOpen,
		followMove,
	} = useProjectActions({
		settlePlace,
		project,
		ask,
		notify,
		saves,
		writeGraph,
		loadProject,
		refreshTree,
		openEntry,
		setIntroOpen,
		modifyDataModel: prefs.modifyDataModel,
		setModifyDataModel,
		onPlaceRenamed: (answer, from) => {
			rememberPlaceRename(answer, from);
			onPlaceWritten(answer.stamp, answer.instance);
		},
	});

	openExport.current = () => setExportOpen(true);
	askNewProject.current = () => void newProject();

	/** Compile project, as its button runs it. Maps first: a folder that moves takes its
	    graphs with it, and they then compile where they are going to stay. */
	const compileProject = useCallback(async () => {
		await runCompileMap(undefined);
		await runCompile(undefined, true);
	}, [runCompileMap, runCompile]);

	followMoveRef.current = followMove;
	offerRojo.current = importRojo;

	/**
	 * Serve this map: it writes default.project.json, and the one that did
	 * writes its own under .roswaal. Open maps are saved first, so the daemon
	 * starts from what is on screen, and read back after.
	 */
	const serveMap = async (at: string) => {
		try {
			for (const one of store.unsavedMaps()) {
				await api.writeMap(one.path, one.map);
				store.markMapSaved(one.path, one.map);
			}
			const { changed } = await api.serveMap(at);
			for (const one of changed) {
				const { map } = await api.readMap(one);
				store.updateSide(`map:${one}`, (side) =>
					side.kind === "map" ? { kind: "map", doc: { ...side.doc, map, dirty: false } } : side,
				);
			}
			await refreshTree();
		} catch (err) {
			notify("The map was not served", errorMessage(err));
		}
	};

	/**
	 * Keeps a Wally realm's folder synced at `at` in the served map, or stops.
	 * Set in roswaal.json; the daemon maps the folder as the setting lands.
	 */
	const syncRealm = async (realm: "shared" | "server" | "dev", at: string | null) => {
		// Open maps first: the daemon moves the folder's mapping on disk, and an
		// older copy saved after it would put the mapping back.
		for (const one of store.unsavedMaps()) {
			await api.writeMap(one.path, one.map).catch(() => undefined);
			store.markMapSaved(one.path, one.map);
		}
		const next = { ...(project?.config.packageSync ?? {}) };
		if (at) next[realm] = at;
		else delete next[realm];
		await setConfig({ packageSync: next });
		await refreshTree();
	};

	// The open node map, shared by the tree in the centre and its three panels.
	const mapEd = useMapEditor(
		mapDoc && project
			? {
					path: mapDoc.path,
					map: mapDoc.map,
					dirty: mapDoc.dirty,
					tree: project.tree,
					outDir: project.config.outDir,
					sourceDir: project.config.sourceDir,
					onChange: (next) => store.editMap(mapDoc.path, next),
					onNewFolder: onTreeNewFolder,
					onRefreshTree: refreshTree,
					onServe: () => void serveMap(mapDoc.path),
					packageSync: project.config.packageSync,
					onPackageSync: syncRealm,
					confirmAutosyncOff: async (realm) =>
						(await ask({
							kind: "confirm",
							title: `Turn off autosync for ${{ shared: "Shared", server: "Server", dev: "Dev" }[realm]} packages?`,
							message:
								"Autosync keeps this folder here in the served map, so deleting the mapping alone would see it put back. Turning autosync off lets it go; Packages or Settings turns it on again.",
							confirmLabel: "Turn off",
						})) === true,
					onMoveFolder: async (next, from, toDir) => {
						const at = mapDoc.path;
						store.editMap(at, next);
						await onTreeMove([from], toDir);
						// The server follows a move in every map it finds, as the Project
						// panel needs. This one already says where its node went, so it is
						// written again over that, project file and all, as the move wrote it.
						try {
							await api.writeMap(at, next);
							store.markMapSaved(at, next);
							await api.compileMap({ path: at, write: true, sync: true });
							await refreshTree();
						} catch (err) {
							notify("The map was not written", errorMessage(err));
						}
					},
				}
			: null,
	);

	// -- render ------------------------------------------------------------

	// The first time the 1.2.0 layout is on, DataModel opens after Project.
	// biome-ignore lint/correctness/useExhaustiveDependencies: once, when the layout turns on.
	const dataModelOn = prefs.nextLayout && project?.config.target === "roblox";
	useEffect(() => {
		if (!dataModelOn || prefs.dataModelOffered) return;
		onBuildLayout((l) => {
			const tree = l.panels.tree;
			return {
				...l,
				panels: {
					...l.panels,
					datamodel: {
						...l.panels.datamodel,
						open: true,
						floating: false,
						dock: tree.floating ? "left" : tree.dock,
						order: tree.order + 0.5,
					},
				},
			};
		});
		updatePrefs({ dataModelOffered: true });
	}, [dataModelOn]);
	const start = useRef<StartWays | null>(null);
	start.current = {
		newProject: () => void newProject(),
		projects: () => setIntroOpen(true),
		settings: () => setSettingsOpen(true),
	};
	useEffect(
		() =>
			offerStart({
				newProject: () => start.current?.newProject(),
				projects: () => start.current?.projects(),
				settings: () => start.current?.settings(),
			}),
		[],
	);
	/** The mark's menu, in the 1.2.0 layout. */
	const markActions: MarkMenuActions = {
		onNewProject: () => void newProject(),
		onSettings: () => setSettingsOpen(true),
	};
	if (!ready) {
		return (
			<StartingFrame
				menu={
					prefs.nextLayout ? { ...markActions, onProjects: () => setIntroOpen(true) } : undefined
				}
			/>
		);
	}
	// The website always has a project, but for a page whose storage did not
	// load: the gallery then, and whatever is pressed in it refreshes. The start
	// page below is an installed Roswaal's, with folders to open.
	if (!project && IS_STATIC_HOST) {
		const refresh = async () => {
			await refreshPage();
			return false;
		};
		return (
			<>
				{pageState.broken || pageState.updated ? (
					<IntroPanel
						surface="editor"
						onExample={refresh}
						onOpenKept={refresh}
						onNew={() => void refresh()}
						onSettings={() => setSettingsOpen(true)}
						onBack={() => void openHome()}
						onClose={() => {}}
					/>
				) : (
					<StartingFrame
						menu={prefs.nextLayout ? { ...markActions, onProjects: undefined } : undefined}
					/>
				)}
				{settingsOpen && (
					<SettingsPanel
						prefs={prefs}
						onPrefs={updatePrefs}
						onClose={() => setSettingsOpen(false)}
					/>
				)}
				{dialog && <Dialog key={dialog.id} {...dialog} />}
			</>
		);
	}
	if (!project) {
		return (
			<>
				<ProjectPicker
					onOpen={(root) => switchProject(root, true)}
					onPath={loadProject}
					doing={busy}
					onForget={(root) => {
						forget(root);
						showToast({
							title: `Took **${projectName(root)}** off the list`,
							detail: "The folder is untouched.",
							icon: "close",
						});
					}}
					onExample={openExample}
					onNew={() => void newProject()}
					onSettings={() => setSettingsOpen(true)}
					markMenu={prefs.nextLayout}
					open={[
						{
							entries: [
								hostCanBrowse && {
									label: "Open Folder…",
									icon: "folderOpen",
									run: () => void browseForProject(),
								},
							],
						},
					]}
				/>
				{settingsOpen && (
					<SettingsPanel
						prefs={prefs}
						onPrefs={updatePrefs}
						onClose={() => setSettingsOpen(false)}
					/>
				)}
				{dialog && <Dialog key={dialog.id} {...dialog} />}
			</>
		);
	}

	// A graph is what the centre shows: not a node map, a source file or aliases.
	const graphOpen = !source && !mapDoc && !aliasDoc && editor.script !== null;
	// What the 1.2.0 Build button speaks for: the graph in front, or the graph
	// a generated Luau file in front was written from (the author, on an iPad,
	// 15 Dec 2026: Compiled and Compiling were missing there).
	const writtenFrom = source && !source.orphaned ? (source.generatedFrom ?? null) : null;
	// A hand-written Luau file in front, as the tree has it: what Import as graph takes.
	const frontEntry =
		source && !source.generatedFrom && !source.orphaned && project
			? findTreeEntry(project.tree, source.path)
			: undefined;
	const importable = frontEntry?.kind === "luau" ? frontEntry : undefined;
	const buildPath = graphOpen ? editor.path : writtenFrom;
	const buildScript = graphOpen
		? editor.script
		: writtenFrom
			? (store.document(writtenFrom)?.script ?? null)
			: null;
	if (buildPath && buildScript && !compiledAs.current.has(buildPath))
		compiledAs.current.set(buildPath, buildScript);
	const buildChanges =
		buildPath !== null && buildScript !== null && compiledAs.current.get(buildPath) !== buildScript;
	const showInspector = graphOpen && editor.selection.size === 1;
	// What the Panels menu offers: the panels for what is in front.
	const offered = panelsFor(
		placeDoc
			? "place"
			: graphOpen
				? "graph"
				: mapDoc
					? "map"
					: source || aliasDoc
						? "document"
						: "none",
		frontFile !== null,
	);
	// 1.2.0: DataModel is a panel of its own, after Project, wherever a place
	// could be: a Roblox project, with a place or without.
	const dataModelPanel = prefs.nextLayout && project.config.target === "roblox";
	const browser = {
		file: frontFile ?? "",
		refreshKey: project.tree,
		onInspect: onPlaceInspect,
		inspecting: placeInspect?.index ?? null,
		reveal: placeReveal,
		onSelect: onPlaceSelect,
		onOpenPlace: frontModel === null ? onOpenPlace : onOpenModel,
		placeOpen: placeDoc !== null,
		onOpenScript: frontModel === null ? onPlaceOpenScript : undefined,
		beside: besidePlace,
		onLeaveBeside,
		written: placeWritten,
		editable: prefs.modifyDataModel,
		askBeforeDelete: prefs.askBeforeDelete,
		confirmEdit: confirmTreeEdit,
		ask,
		onChanged: setPlaceWritten,
		placeInFront,
		copyAbove,
		onPin: prefs.nextLayout ? (target: PlaceTarget) => pinProperties(target) : undefined,
	};
	const panelChoices = dataModelPanel
		? offered.flatMap((id): PanelId[] => (id === "tree" ? ["tree", "datamodel"] : [id]))
		: offered;
	/** Add Place's three ways, as the Project panel's Place section offers them. */
	const addPlaceHow = (how: "import" | "new" | "copy" | "model") => {
		if (how === "copy") void copyPlace();
		else if (how === "model") modelInput.current?.click();
		else if (how === "new") void addPlace();
		else addPlaceInput.current?.click();
	};
	/**
	 * 1.2.0: Project leads in a graph and DataModel in the place editor. The
	 * two swap places in the column as it is drawn, not as it is kept, while
	 * they share a column and neither floats.
	 */
	const shownLayout = (() => {
		const layout = layoutIn(prefs, drawing);
		if (!dataModelPanel || !placeDoc) return layout;
		const tree = layout.panels.tree;
		const dm = layout.panels.datamodel;
		if (tree.floating || dm.floating || tree.dock !== dm.dock || dm.order <= tree.order)
			return layout;
		return {
			...layout,
			panels: {
				...layout.panels,
				tree: { ...tree, order: dm.order },
				datamodel: { ...dm, order: tree.order },
			},
		};
	})();
	// Add Node, from the graph's tools: the palette, at the middle of the view.
	/** A point on screen, in the graph's own coordinates: where the canvas shows it. */
	const worldAt = (screen: { x: number; y: number }) => {
		const view = store.getView();
		const box = document.querySelector(".centre-body .canvas")?.getBoundingClientRect();
		const x = screen.x - (box?.left ?? 0);
		const y = screen.y - (box?.top ?? 0);
		return { x: (x - view.x) / view.zoom, y: (y - view.y) / view.zoom };
	};

	/** Beside the pointer, so that the node comes where the hand was. */
	const addNodeAt = (at: { x: number; y: number }) =>
		setMenu({ screen: { x: at.x, y: at.y }, world: worldAt(at) });
	const addNodeAtCentre = () => {
		const view = store.getView();
		setMenu({
			screen: { x: 320, y: 120 },
			world: { x: (400 - view.x) / view.zoom, y: (240 - view.y) / view.zoom },
		});
	};

	// The open node map's lines in Script analysis, and what its Analysis button counts.
	const mapAnalysis: StatusPanelProps["map"] = mapEd
		? {
				name: graphLabel(mapEd.path).replace(/\.nodemap$/, ""),
				problems: [
					...mapEd.exceptions.map(
						(x): MapProblem => ({
							severity: "warning",
							message: `${x.trail.join(" › ")} syncs ${x.path}, where the reading rule gives it ${x.expected}.`,
							node: x.node,
							fix: {
								label: "use the rule's folder",
								run: () => mapEd.updateNode(x.node, { path: x.expected }),
							},
						}),
					),
					...mapEd.compiled.diagnostics.map(
						(d): MapProblem => ({
							severity: d.severity,
							message: d.message,
							...(d.node ? { node: d.node } : {}),
						}),
					),
				],
				onPick: (node) => mapEd.setPick({ kind: "node", id: node }),
			}
		: null;

	// Script analysis: in the bottom dock for a graph or a node map, and under
	// the code at a Luau tab's foot, where it lists what the editor marks (canary.334).
	const analysisPanel = (
		<StatusPanel
			file={
				source
					? {
							name: source.path.split("/").pop() ?? source.path,
							problems: fileProblems.map(
								(f): MapProblem => ({
									severity: f.severity,
									message: `Line ${f.line}: ${f.message}`,
									node: String(f.line),
								}),
							),
							onPick: (line) => sourceJump.current?.(Number(line)),
						}
					: null
			}
			open={statusOpen}
			onToggle={() => setStatusOpen((v) => !v)}
			scope={prefs.analysisScope}
			onScope={(analysisScope) => {
				updatePrefs({ analysisScope });
				setStatusOpen(true);
			}}
			size={prefs.analysisSize}
			onSize={(analysisSize, persist) => updatePrefs({ analysisSize }, persist)}
			busy={busy}
			graph={editor.path ? graphLabel(editor.path) : null}
			map={mapAnalysis}
			graphPath={editor.path ?? null}
			diagnostics={diagnostics}
			outcome={
				editor.path
					? (outcomes.find((o) => o.scriptPath === editor.path) ??
						checked?.outcomes.find((o) => o.scriptPath === editor.path))
					: undefined
			}
			project={analyseProject({
				outcomes: checked?.outcomes ?? [],
				mapOutcomes,
				orphans,
				unsynced,
				cycles,
				packErrors: project.packErrors,
				edited: editedSince,
			})}
			checkedAt={checked?.at ?? null}
			checking={checking}
			onCheck={() => void runCheck()}
			onGoTo={(path, nodeId) => void goToProblem(path, nodeId)}
			onRemoveOrphans={async () => {
				const ok = await ask({
					kind: "confirm",
					title: "Remove stale files",
					message:
						`Delete ${orphans.length} generated file${orphans.length === 1 ? "" : "s"} ` +
						"with no graph behind them? They are output, so nothing is lost that a " +
						"compile cannot rebuild.",
					confirmLabel: "Remove",
					danger: true,
				});
				if (ok !== true) return;
				await api.removeOrphans(orphans);
				setOrphans([]);
				await refreshTree();
			}}
			onForce={(outcome) => void overwriteWith(outcome)}
			onSyncback={(outcome) => void syncBack(outcome)}
		/>
	);

	/** What the top row and the 3D view's rails both have: see `railsUp`. */
	const barPanels: Pick<ProjectBarProps, "panels" | "onOpenPanel"> = {
		panels: panelChoices,
		onOpenPanel: {
			...(graphOpen && editor.script ? { refactor: toggleRefactor } : {}),
			...(editor.path ? { code: () => askPanel("code") } : {}),
			...(frontFile ? { properties: () => askPanel("properties") } : {}),
		},
	};
	/** The 3D view's bar's and rails' way to editing, and to DataModel's tree. */
	const viewTiles = (controller: NonNullable<typeof viewport>) => ({
		controller,
		onEditingWanted: () => confirmPlaceEdit({}),
		onTreeWanted: () => {
			if (dataModelPanel) revealPanel("datamodel");
			else setPlaceSeen(true);
		},
	});
	/** Where the person is, for Settings › Controls › Keys to begin with. */
	const keysFrom = (): Where => {
		if (!placeDoc) return mapDoc ? "map" : "graph";
		const { shaping, sketching } = viewport?.getState() ?? {};
		return shaping ? "sculpt" : sketching ? "sketch" : "place";
	};
	/** The last graph that is open; or, with none, the first there is, or a new one. */
	const goToScripts = () => {
		const [open] = store.sessionTabs().slice(-1);
		if (open && store.showGraph(open.path)) return;
		const first = firstGraph(project.tree);
		if (first) void onTreeOpen(first);
		else void createGraphIn(inDir(targetDir));
	};
	/** What can be done now, for the search for an action. */
	const offersNow = (): Offers => ({
		...windowOffers("editor", {
			onSettings: (at) => {
				setSettingsAt(at);
				setSettingsOpen(true);
			},
			onKeys: () => {
				setSettingsAt({ tab: "keys" });
				setSettingsOpen(true);
			},
			settings: () => settingsHere("editor", prefs),
			onProjects: openIntro,
			onNewProject: () => void newProject(),
			onDocs: (look = "") => {
				setDocsLook(look);
				setDocsJump(true);
			},
		}),
		...offersOf(APP, {
			secondView: project.place ? { run: () => openSecondView(project.root) } : undefined,
			...(sharesElsewhere()
				? {}
				: {
						shareView: !project.place
							? undefined
							: shareAddress()
								? { run: () => openShareView(project.root) }
								: !__ROSWAAL_STATIC__ && shareOn
									? { run: openHomeShare }
									: undefined,
					}),
			refresh: { run: () => void refreshTree() },
			start: { run: () => setStartCard(true) },
			script: { run: goToScripts },
			newGraph: { run: () => void createGraphIn(inDir(targetDir)) },
			newMap: { run: () => void createMapIn(inDir(targetDir)) },
			compileAll: { run: () => void compileProject() },
			dynamic: {
				on: project.config.compileMode === "hot",
				run: ({ on }) => void setConfig({ compileMode: on ? "hot" : "manual" }),
			},
		}),
		...offersOf(GRAPH, { export: { run: () => setExportOpen(true) } }),
		...(placeDoc
			? offersOf(PLACE, {
					save: {
						why: placeSave.unsaved || shapesWait ? undefined : "Nothing to save",
						run: () => void savePlace(frontModel),
					},
				})
			: {}),
		...(graphOpen && !placeDoc && editor.script
			? {
					...graphOffers({
						selected: liveSelection(editor.script, editor.selection),
						locked,
						undoes: store.canUndo(),
						redoes: store.canRedo(),
						pastes: hasClip,
					}),
					...offersOf(GRAPH_MORE, {
						add: { why: locked ? "Not while it compiles" : undefined, run: addNodeAtCentre },
						refactor: { run: toggleRefactor },
						codeBlock: {
							why:
								liveSelection(editor.script, editor.selection) === 0
									? "Select a node first"
									: undefined,
							run: () => void convertBlocks([...editor.selection]),
						},
					}),
				}
			: {}),
	});
	/** A phone held sideways with the place in front: the view's rails stand in for the top row. */
	const railsUp =
		onItsSide && prefs.nextLayout && placeDoc !== null && viewer !== null && viewport !== null;

	return (
		<NextLayout.Provider value={prefs.nextLayout}>
			<div
				className={cx(
					"app",
					arriving && "arriving",
					prefs.nextLayout && "next-layout",
					railsUp && "rails-up",
				)}
			>
				{/* Above everything, including the toolbar: a build that may be
			    halfway through an idea says so before you start working in it. */}
				<SiteBanner />
				{/* The gallery has its own, over this. */}
				{!introOpen && <NewBuildBanner />}
				{/* One list, at the root, because a `<datalist>` has to be in the
			    document for every field that names it — and the fields that do
			    are in two panels and on the canvas. */}
				<SpecifierHints />
				{!introOpen && <Offering now={offersNow} />}
				{!introOpen && !placeDoc && (graphOpen || mapDoc) && (
					<Suspense>
						<DeskRing
							mode={mapDoc ? "map" : "graph"}
							onAdd={addNodeAt}
							onMode={placeFile ? goToPlace : undefined}
						/>
					</Suspense>
				)}

				{/* Rendered here rather than in the overlay stack: it is about the
			    project, not about the graph, and Overlays takes the script. It
			    is `position: fixed`, so where it sits in the tree is invisible. */}
				{introOpen && (
					<IntroPanel
						surface="editor"
						current={project.root}
						onOpen={(root) => switchProject(root, true)}
						onPath={IS_STATIC_HOST ? undefined : loadProject}
						doing={busy}
						folders={rememberedFolders}
						onOpenFolder={reopenFolder}
						onForget={forget}
						onHome={() => {
							if (IS_STATIC_HOST) void openHome();
							else setProject(null);
						}}
						onClose={() => {
							setIntroOpen(false);
							setIntroAtStart(false);
							// Started at the gallery, the project behind it has opened on
							// nothing yet. Not one just left for another, which has.
							if (introAtStart && api.projectRoot() === project.root) showFirstView(project, true);
						}}
						onSettings={() => {
							setSettingsAt({ mark: "showLastProject" });
							setSettingsOpen(true);
						}}
						onBack={introAtStart ? () => void openHome() : undefined}
						facts={{
							target: project.config.target,
							place: Boolean(project.place),
							graphs: graphsIn(project.tree),
							tags: project.config.tags,
							note: project.config.note,
						}}
						onAbout={async (change) => {
							const { root } = project;
							const now = await api.saveAbout(change, root);
							setProject((was) =>
								was?.root === root ? { ...was, config: { ...was.config, ...now } } : was,
							);
							return now;
						}}
						onExample={openExample}
						onOpenKept={openKeptProject}
						onNew={() => void newProject()}
						markMenu={prefs.nextLayout}
						open={[
							{
								entries: [
									hostCanBrowse && {
										label: "Open Folder…",
										icon: "folderOpen",
										run: () => void browseForProject(),
									},
									hostCanOpenFolder && {
										label: "Open folder…",
										icon: "folder",
										run: () => void openFolder(),
									},
									hostCanImportZip && {
										label: "Open .zip…",
										icon: "folderOpen",
										run: () => zipInput.current?.click(),
									},
									hostCanImportPlace && {
										label: "Open place…",
										icon: "folderOpen",
										run: () => placeInput.current?.click(),
									},
									{
										label: "Open model file…",
										icon: "instance",
										run: () => modelInput.current?.click(),
									},
								],
							},
						]}
						more={[
							{
								// Into the project, and out of it.
								entries: [
									// A Roblox project with no place can start one, as a new project does.
									project.config.target === "roblox" &&
										!project.place && {
											label: "Add a place",
											icon: "build",
											run: () => void addPlace(),
										},
									{
										label: "Import Rojo project…",
										icon: "map",
										run: () => void importRojo(),
									},
									{ label: "Export…", icon: "copy", run: () => setExportOpen(true) },
									hostCanReset && {
										label: "Start again",
										icon: "refresh",
										run: () => void resetProject(),
									},
								],
							},
						]}
					>
						{/* Outside the menu, which closes on the tap that opens
						    the picker; the input has to outlast it. */}
						{hostCanImportPlace && (
							<input
								ref={placeInput}
								type="file"
								accept=".rbxl,.rbxlx,application/octet-stream"
								hidden
								onChange={(event) => {
									const file = event.target.files?.[0];
									event.target.value = "";
									if (file) void importPlace(file);
								}}
							/>
						)}
						{hostCanImportZip && (
							<input
								ref={zipInput}
								type="file"
								accept=".zip,application/zip"
								hidden
								onChange={(event) => {
									const file = event.target.files?.[0];
									// Cleared, so picking the same zip again is a change.
									event.target.value = "";
									if (file) void importZip(file);
								}}
							/>
						)}
					</IntroPanel>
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
						if (files.length === 0) return;
						setIntroOpen(false);
						void openModelFiles(files);
					}}
				/>
				{frontFile && placeDoc && viewport && <PlaceBrowserBehind key={frontFile} {...browser} />}
				<Workspace
					layout={shownLayout}
					collapsed={statusOpen ? undefined : STATUS_FOLDED}
					onCollapse={(panel) => {
						if (STATUS_FOLDED.has(panel)) setStatusOpen((open) => !open);
					}}
					chrome={
						<ProjectBar
							config={project.config}
							busy={busy}
							place={placeDoc !== null}
							{...barPanels}
							aside={
								drawing
									? {
											out: anyOut(shownLayout, panelChoices),
											toggle: () => onLayout(() => allOrNone(prefs, drawing, panelChoices)),
										}
									: undefined
							}
							panelButtons={prefs.barPanelButtons}
							document={
								<>
									{/* The open documents: the active one's name, the others
								    beside it while there is room, and a list of all of them.
								    Graphs, functions, node maps, Luau and .luaurc alike. */}
									<GraphTabs
										documents={shownDocuments}
										health={tabHealth}
										functionTabs={prefs.functionTabs}
										onActivate={(key) => store.activate(key)}
										onClose={(key) => void closeTabs([key])}
										onCloseMany={(keys, keep) => void closeTabs(keys, keep)}
										onReorder={(key, before) => store.reorder(key, before)}
									/>
									{source ? (
										<span ref={setSourceTools} className="source-slot" />
									) : mapDoc ? (
										mapEd ? (
											<MapTools ed={mapEd} />
										) : null
									) : graphOpen && !railLayout ? (
										<DocumentBar
											kind="graph"
											locked={locked}
											selected={editor.selection.size}
											inFunction={editor.graph !== null}
											onAddNode={addNodeAtCentre}
											onRealign={realign}
											onRefactor={toggleRefactor}
											refactorOpen={refactorShown && layout.panels.refactor.open}
											onPreview={() => setPreviewOpen(true)}
										/>
									) : null}
								</>
							}
							build={
								prefs.nextLayout
									? {
											graph: graphOpen || writtenFrom !== null,
											compiling,
											changes: buildChanges,
											canCompile: buildPath !== null,
											onCompileScript: () => {
												if (buildPath) void runCompile(buildPath, true, false, true);
											},
											keepAction: writtenFrom !== null,
										}
									: undefined
							}
							analysis={
								placeDoc ? undefined : source ? (
									<AnalysisPill
										counts={countOf(fileProblems)}
										onOpen={() => setCodeAnalysis(true)}
										under={{
											shown: codeAnalysis,
											onToggle: () => setCodeAnalysis((shown) => !shown),
										}}
									/>
								) : (
									<AnalysisPill
										counts={countOf(mapAnalysis ? mapAnalysis.problems : diagnostics)}
										onOpen={setStatusOpen}
										card={(close) =>
											cloneElement(analysisPanel, {
												open: true,
												onClose: close,
												size: null,
												onSize: undefined,
											})
										}
									/>
								)
							}
							action={
								source ? (
									<span ref={setSourceAction} className="source-slot" />
								) : placeDoc ? (
									<DocumentAction
										kind={frontModel === null ? "place" : "model"}
										busy={placeSaving ? "save" : null}
										hasPath={placeSave.unsaved || shapesWait}
										onCompile={() => void savePlace(frontModel)}
									/>
								) : mapDoc ? (
									<DocumentAction
										kind="map"
										busy={busy}
										hasPath
										onCompile={() => void runCompileMap(mapDoc.path)}
									/>
								) : graphOpen ? (
									<DocumentAction
										kind="graph"
										busy={busy}
										hasPath={editor.path !== null}
										onCompile={() => {
											if (editor.path) void runCompile(editor.path, true, false, true);
										}}
									/>
								) : undefined
							}
							phoneMenu={
								graphOpen
									? graphMenuEntries({
											locked,
											onAddNode: addNodeAtCentre,
											onRealign: realign,
											onRefactor: toggleRefactor,
											refactorOpen: refactorShown && layout.panels.refactor.open,
											onPreview: () => setPreviewOpen(true),
										})
									: undefined
							}
							onRefresh={() => void refreshTree()}
							onNewGraph={() => void createGraphIn(inDir(targetDir))}
							onNewMap={() => void createMapIn(inDir(targetDir))}
							onCompileMode={(mode) => void setConfig({ compileMode: mode })}
							// The code editor's: a graph's Luau in front.
							{...(source?.generatedFrom
								? {
										liveSync: {
											on: project.config.liveSync === true,
											onChange: (on: boolean) => void setConfig({ liveSync: on }),
										},
									}
								: {})}
							onCompileProject={() => void compileProject()}
							onExport={() => setExportOpen(true)}
							onOpenDocs={() => void switchMode("docs")}
							onOpenDesigner={() => void switchMode("designer")}
							onOpenSettings={() => setSettingsOpen(true)}
							onOpenIntro={openIntro}
							onNewProject={() => void newProject()}
							placeTools={
								placeDoc && prefs.nextLayout ? (
									<span ref={setCaptureSlot} className="source-slot" />
								) : undefined
							}
							placeModesFirst={room === "desk"}
							placeModes={
								placeDoc && prefs.nextLayout ? (
									<span ref={setModesSlot} className="source-slot" />
								) : undefined
							}
						/>
					}
					noChrome={railsUp}
					strip={
						source ? (
							<span ref={setSourceStrip} className="source-slot" />
						) : placeDoc ? (
							viewer && viewport ? (
								railsUp ? (
									<viewer.SideRails
										{...viewTiles(viewport)}
										app={{
											mark: <MarkMenu window="editor" {...markActions} onProjects={openIntro} />,
											documents: shownDocuments,
											functionTabs: prefs.functionTabs,
											onActivate: (key) => store.activate(key),
											onClose: (key) => void closeTabs([key]),
											canSave: (placeSave.unsaved || shapesWait) && !placeSaving,
											onSave: () => void savePlace(frontModel),
											...barPanels,
											onExport: () => setExportOpen(true),
											onRefresh: () => void refreshTree(),
											onSettings: () => setSettingsOpen(true),
										}}
									/>
								) : prefs.nextLayout ? (
									<viewer.NextViewportBar
										{...viewTiles(viewport)}
										captureSlot={captureSlot}
										modesSlot={modesSlot}
									/>
								) : (
									<viewer.ViewportBar controller={viewport} />
								)
							) : null
						) : mapEd && mapEd.layout === "graph" ? (
							<MapStrip ed={mapEd} />
						) : graphOpen && editor.script ? (
							<>
								<CanvasStrip
									script={editor.script}
									graph={editor.graph}
									registry={registry}
									wide={prefs.wideNodes}
									tools={
										railLayout ? (
											<DocumentBar
												kind="graph"
												bare
												locked={locked}
												selected={editor.selection.size}
												inFunction={editor.graph !== null}
												onAddNode={addNodeAtCentre}
												onRealign={realign}
												onRefactor={toggleRefactor}
												refactorOpen={refactorShown && layout.panels.refactor.open}
												onPreview={() => setPreviewOpen(true)}
											/>
										) : undefined
									}
									adding={railLayout && compact}
								/>
								{railLayout && (
									<SelectionBar
										count={liveSelection(editor.script, editor.selection)}
										locked={locked}
										onConvert={() => void convertBlocks([...editor.selection])}
										onMore={(screen) => {
											const [first] = editor.selection;
											if (first) setNodeMenu({ screen, world: worldAt(screen), nodeId: first });
										}}
									/>
								)}
							</>
						) : undefined
					}
					noTabletBar={railLayout}
					drawerKey={`${editor.path}|${editor.graph}|${source?.path}|${mapDoc?.path}|${aliasDoc ? "alias" : ""}`}
					showDrawer={showDrawer}
					touchBar={
						editor.script && !source && !mapDoc && !aliasDoc ? (
							<TouchBar
								selected={liveSelection(editor.script, editor.selection)}
								canPaste={hasClip}
								locked={locked}
								labels={prefs.actionLabels}
								style={prefs.actionRow}
							/>
						) : phone && mapEd?.layout === "graph" ? (
							<MapTouchBar ed={mapEd} labels={prefs.actionLabels} style={prefs.actionRow} />
						) : undefined
					}
					onResize={onDockResize}
					onResizeEnd={onDockResizeEnd}
					onToggle={onDockToggle}
					onLayout={onLayout}
					onFramePanel={onFramePanel}
					onFramePanelEnd={onFramePanelEnd}
					fullFoot={codeFull && codeShown}
					contents={{
						datamodel: dataModelPanel ? (
							<>
								<PanelHead sub={frontFile ?? undefined} />
								{frontFile ? (
									<div className="project-view">
										<PlaceBrowser key={frontFile} {...browser} />
									</div>
								) : (
									<DataModelEmpty onAdd={addPlaceHow} />
								)}
							</>
						) : undefined,
						tree: (
							<>
								{/* The project's name beside the card's title, the switch at the
							    header's end, so the tree keeps its height on a phone. */}
								<PanelHead sub={project.root.split(/[\\/]/).pop()}>
									{frontFile && !dataModelPanel && (
										<span className="segmented project-views">
											<button
												className={projectView === "files" ? "on" : ""}
												onClick={() => setProjectView("files")}
											>
												Files
											</button>
											<button
												className={projectView === "datamodel" ? "on" : ""}
												title={`The instances in ${frontFile}`}
												onClick={() => {
													setProjectView("datamodel");
													setPlaceSeen(true);
												}}
											>
												DataModel
											</button>
										</span>
									)}
								</PanelHead>
								{frontFile && placeSeen && !dataModelPanel && (
									<div className="project-view" hidden={projectView !== "datamodel"}>
										<PlaceBrowser key={frontFile} {...browser} />
									</div>
								)}
								<div
									className="project-view"
									hidden={!dataModelPanel && frontFile !== null && projectView === "datamodel"}
								>
									<ProjectTree
										tree={project.tree}
										outDir={project.config.outDir}
										stale={orphans}
										packageSync={project.config.packageSync}
										onPackageSync={(realm, at) => void syncRealm(realm, at)}
										openPath={editor.path ?? source?.path ?? null}
										openGraph={source || mapDoc ? null : editor.graph}
										outline={outline}
										onOpenFunction={onTreeOpenFunction}
										sourceDir={project.config.sourceDir}
										nodePaths={project.config.nodePaths}
										targetDir={targetDir}
										onOpen={onTreeOpen}
										onMove={onTreeMove}
										onReveal={onTreeReveal}
										onImport={importLuauFile}
										onImportMany={importLuauFiles}
										onTargetDir={setTargetDir}
										onNewGraph={createGraphIn}
										onNewGraphNear={(graph) => void createGraphNear(graph)}
										onNewMap={createMapIn}
										onServeMap={(at) => void serveMap(at)}
										onNewFolder={onTreeNewFolder}
										onRename={onTreeRename}
										onDelete={onTreeDelete}
										onRecover={(entry) => void recoverOrphan(entry.path, null)}
										onPackage={onTreePackage}
										onNodePacks={openNodePacks}
										onAddPlace={project.config.target === "roblox" ? addPlaceHow : undefined}
									/>
									<input
										ref={addPlaceInput}
										type="file"
										accept=".rbxl,.rbxlx,application/octet-stream"
										hidden
										onChange={(event) => {
											const file = event.target.files?.[0];
											event.target.value = "";
											if (file) void addPlaceFile(file);
										}}
									/>
									{addingPackage && (
										<AddPackageDialog
											initial={addingPackage}
											canGithub={hostCanGithub}
											notHere={NOT_HERE}
											landing={(realm) =>
												realmLanding(project.tree, project.config.packageSync, realm)
											}
											onClose={() => setAddingPackage(null)}
											onAdd={(answer) => void addPackage(answer)}
										/>
									)}
									<input
										ref={packageZipInput}
										type="file"
										accept=".zip,application/zip"
										hidden
										onChange={(event) => {
											const file = event.target.files?.[0];
											event.target.value = "";
											if (file) void onPackageZip(file);
										}}
									/>
								</div>
							</>
						),
						variables:
							editor.script && !source && !mapDoc ? (
								<VariablesPanel
									locked={locked}
									script={editor.script}
									graph={editor.graph}
									selection={editor.selection}
									registry={registry}
									confirm={async (title, message, confirmLabel) =>
										(await ask({ kind: "confirm", title, message, confirmLabel, danger: true })) ===
										true
									}
									confirmMove={async (title, message, diff) =>
										(await ask({ kind: "confirm", title, message, diff, confirmLabel: "Move" })) ===
										true
									}
									confirmChange={async ({ title, message, checklist, diff, confirmLabel }) =>
										(await ask({
											kind: "confirm",
											title,
											message,
											checklist,
											diff,
											confirmLabel,
										})) === true
									}
									serviceStyle={serviceStyle}
									onModuleFile={async (dropped) => {
										// Where the file lands, from the node maps, as a canvas drop asks.
										const name = dropped.split("/").pop() ?? dropped;
										try {
											const { location } = await api.resolve(dropped);
											if (!location) {
												notify(
													"Nowhere to require it from",
													`No node map says where ${name} ends up in the DataModel. Add one, ` +
														"or point an existing map at the folder it is in.",
												);
												return;
											}
											if (!location.isModule) {
												notify(
													"Not a module",
													`${name} ends up as a script, not a ModuleScript, so there is nothing to require.`,
												);
												return;
											}
											const path = [location.root, ...location.path.split(".").filter(Boolean)];
											store.edit(
												(s) =>
													declareModule(s, path.at(-1) ?? "module", instanceSpecifier(path)).script,
											);
										} catch (err) {
											notify("Could not resolve that file", errorMessage(err));
										}
									}}
								/>
							) : undefined,
						inspector:
							showInspector && editor.script ? (
								<Inspector
									locked={locked}
									script={editor.script}
									registry={registry}
									selection={editor.selection}
								/>
							) : graphOpen && editor.script ? (
								<GraphSettings
									name={editor.script.name}
									scriptClass={editor.script.scriptClass}
									target={editor.script.target}
									projectTarget={project?.config.target}
									typecheck={editor.script.typecheck}
									native={editor.script.native === true}
									optimize={editor.script.optimize}
									locked={locked}
									nodes={editor.script.nodes.length}
									functions={editor.script.nodes.filter((n) => FUNCTION_NODES.has(n.def)).length}
									onScriptClass={(value) => store.edit((s) => ({ ...s, scriptClass: value }))}
									onTarget={async (value) => {
										// Nodes written only for the other target would all become
										// errors, so say how many and ask before switching. The same
										// test `validate` reports them with.
										const off = offTargetNodes(editor.script!, registry, value);
										if (off.length > 0) {
											const name = value === "lune" ? "Lune" : "Roblox";
											const ok = await ask({
												kind: "confirm",
												title: `Compile this graph for ${name}?`,
												message:
													`${off.length === 1 ? "This node is" : `These ${off.length} nodes are`} ` +
													`not available for ${name}, and will show as errors until removed:`,
												items: offTargetNames(editor.script!, registry, value),
												confirmLabel: `Switch to ${name}`,
											});
											if (ok !== true) return;
										}
										store.edit((s) => ({ ...s, target: value }));
									}}
									onTypecheck={(value) => store.edit((s) => ({ ...s, typecheck: value }))}
									onNative={(value) =>
										store.edit(({ native: _, ...s }) => (value ? { ...s, native: true } : s))
									}
									onOptimize={(value) =>
										store.edit(({ optimize: _, ...s }) =>
											value === undefined ? s : { ...s, optimize: value },
										)
									}
								/>
							) : undefined,
						refactor:
							refactorShown && graphOpen && editor.script ? (
								<RefactorPanel
									script={editor.script}
									graph={editor.graph}
									selection={editor.selection}
									locked={locked}
									realignAfter={prefs.realignAfterRefactor}
									onRealign={realign}
									onChange={refactor}
									onRealignAfter={(value) => updatePrefs({ realignAfterRefactor: value })}
								/>
							) : undefined,
						properties: withDockedPins(
							frontFile &&
								placeInspect &&
								placePicked.length > 1 &&
								// The last picked is the one shown: the list is of the same pick.
								placePicked.at(-1) === placeInspect.index ? (
								<PlaceManyProperties
									key={placePicked.join(",")}
									target={placeInspect}
									items={placePicked}
									onPick={onPlacePick}
									onOpenPlace={frontModel === null ? onOpenPlace : onOpenModel}
									onClose={onPlaceClose}
									editable={prefs.modifyDataModel}
									confirmEdit={confirmPlaceEdit}
									onWritten={onPlaceWritten}
									onRefused={(title, message) => notify(title, message, "warning")}
									onReadOnly={openReadOnlySetting}
								/>
							) : frontFile && placeInspect ? (
								<PlaceProperties
									key={frontFile}
									target={placeInspect}
									onPick={onPlacePick}
									onOpenPlace={frontModel === null ? onOpenPlace : onOpenModel}
									onOpenFile={onPlaceOpenFile}
									onOpenScript={frontModel === null ? onPlaceOpenScript : undefined}
									graphFor={placeGraphFor}
									onClose={onPlaceClose}
									editable={prefs.modifyDataModel}
									confirmEdit={confirmPlaceEdit}
									onWritten={onPlaceWritten}
									onRefused={(title, message) => notify(title, message, "warning")}
									ask={ask}
									onPin={() => pinProperties()}
									onReadOnly={openReadOnlySetting}
								/>
							) : frontFile && placeDoc && viewer && viewport ? (
								<viewer.PlaceSummary controller={viewport} file={frontFile} />
							) : frontFile && askedPanels.has("properties") ? (
								// Opened from the Panels menu with nothing picked: how to fill it.
								<div className="inspector-body">
									<p className="about-text">
										Pick an instance in the DataModel for its properties, or open the place for its
										summary.
									</p>
								</div>
							) : undefined,
						),
						code:
							codeShown && editor.path ? (
								<CodePanel
									script={editor.script}
									registry={registry}
									graphPath={editor.path}
									locked={locked}
									tabs={shownCodeTabs}
									active={codeHere?.active ?? null}
									onSelect={(key) => {
										setCodeTabs((all) => {
											const path = openPath.current;
											if (!path || !all[path]) return all;
											return { ...all, [path]: { ...all[path], active: key } };
										});
										// A tab picked from a folded panel is a tab you want to read.
										onLayout((l) => {
											const head = cardOf(l, "code");
											return l.panels[head].folded ? foldCard(l, head, false) : l;
										});
									}}
									onClose={closeCode}
									onApply={(path, tab, text) => {
										// Only into the graph it was typed for.
										if (path !== openPath.current) return;
										if (tab.field)
											store.edit((s) => setNodeConfig(s, tab.nodeId, { [tab.field!]: text }));
										// A doc comment: the Moonwave typed, read into its fields.
										else if (tab.doc) {
											const read = readDocText(text);
											store.edit((s) =>
												updateComment(s, tab.nodeId, {
													text: read.description,
													doc: tidyDoc(read.doc),
												}),
											);
										} else if (tab.pin)
											store.edit((s) => setLiteral(s, tab.nodeId, tab.pin!, { t: "raw", v: text }));
									}}
									onGoTo={(nodeId) => {
										setCodeFull(false);
										store.reveal(nodeId);
										requestAnimationFrame(() => frameNode(nodeId, registry));
									}}
									full={codeFull}
									onToggleFull={() => setCodeFull((full) => !full)}
								/>
							) : editor.path && askedPanels.has("code") ? (
								// Opened from the Panels menu with no code open: how to fill it.
								<div className="inspector-body">
									<p className="about-text">
										Select a Code Block, a Luau Expression or a type, then open its code to edit it
										here.
									</p>
								</div>
							) : undefined,
						render:
							placeDoc && viewer && viewport ? (
								<viewer.RenderPanel
									controller={viewport}
									onQuality={(quality) => placeEditor.set("quality", quality)}
									antialias={sceneView.antialiasing ?? "auto"}
									onAntialias={(value) => placeEditor.set("antialiasing", value)}
									scene={sceneView}
									onScene={(key, value) => placeEditor.set(key, value)}
								/>
							) : undefined,
						performance:
							placeDoc && viewer && viewport ? (
								<viewer.ProfilerPanel controller={viewport} />
							) : undefined,
						meshes:
							placeDoc && viewer && viewport ? (
								<viewer.MeshesPanel controller={viewport} />
							) : undefined,
						mapItem: mapEd && !placeDoc ? <MapInstancePanel ed={mapEd} /> : undefined,
						mapSettings: mapEd && !placeDoc ? <MapSettingsPanel ed={mapEd} /> : undefined,
						mapFile: mapEd && !placeDoc ? <MapFilePanel ed={mapEd} /> : undefined,
						// Script analysis is a graph's or a map's here: the place in front has the
						// bottom to itself, and a Luau tab has it at its foot. On a touch screen
						// it is not on the graph at all: the top row's Analysis button opens it.
						analysis: placeDoc || source || compact ? undefined : analysisPanel,
					}}
					floating={
						<>
							<CompileToast progress={progress} check={walkIsCheck} />
						</>
					}
					centre={
						<>
							<div className="centre-body">
								{placeDoc ? (
									viewer && viewport ? (
										<viewer.Viewport
											controller={viewport}
											file={placeDoc.path}
											modelActions={modelActions}
											refreshKey={project.tree}
											written={placeWritten}
											// The view's Delete and Properties are the tree's
											// (placeActions.ts): one is mounted, out of sight
											// behind Files, or its panel brought out.
											onTreeWanted={() => {
												if (dataModelPanel) revealPanel("datamodel");
												else setPlaceSeen(true);
											}}
										/>
									) : (
										<PlaceEditorOff
											loading={placeEditor.on}
											onTurnOn={() => placeEditor.setOn(true)}
										/>
									)
								) : aliasDoc ? (
									<AliasDocument
										key={aliasDoc.dir}
										dir={aliasDoc.dir}
										files={aliasDoc.files}
										target={project.config.target}
										onWrite={(dir, text) => {
											void api.writeLuaurc(dir, text).then(
												(written) => {
													const side = { kind: "luaurc", doc: aliasDoc } as const;
													store.updateSide(sideKey(side), () => ({
														kind: "luaurc",
														doc: { dir: aliasDoc.dir, files: written.files },
													}));
												},
												(err: unknown) => notify("The .luaurc was not written", errorMessage(err)),
											);
										}}
									/>
								) : mapEd ? (
									mapEd.layout === "graph" ? (
										<MapCanvas
											ed={mapEd}
											wireStyle={prefs.wireStyle}
											wheel={wheelAction(prefs.wheel)}
										/>
									) : (
										<MapTreeView ed={mapEd} />
									)
								) : source ? (
									<SourceView
										key={source.path}
										doc={source}
										onOpenGraph={(path) => void openGraphPath(path)}
										onEdit={async (path) => {
											try {
												const { editor: found } = await api.openInEditor(path);
												notify("Handed over", `Opened ${path.split("/").pop()} in ${found}.`);
											} catch (err) {
												notify("Could not open it", errorMessage(err));
											}
										}}
										onReveal={(path) => void api.reveal(path)}
										{...(importable
											? {
													onImport: {
														again: Boolean(importable.graph),
														run: () => void importLuauFile(importable),
													},
												}
											: {})}
										{...(source.generatedFrom
											? {
													draft: {
														graphName: graphLabel(source.generatedFrom),
														graphRevision: store.document(source.generatedFrom)?.script,
														onOpen: (open: boolean) =>
															void setDraftOpen(source.generatedFrom as string, open, source.path),
														onApply: (text: string) =>
															applyDraft(source.generatedFrom as string, source.path, text),
														...(project.config.liveSync
															? {
																	live: {
																		pauseMs: liveSyncPause(project.config),
																		onPause: (text: string) =>
																			livePause(source.generatedFrom as string, text),
																		onSettle: () =>
																			liveSettle(source.generatedFrom as string, source.path),
																	},
																}
															: {}),
													},
												}
											: {})}
										{...(source.orphaned
											? {
													orphan: {
														onRecover: (draft: string | null) => recoverOrphan(source.path, draft),
														onDelete: () => deleteOrphan(source.path),
													},
												}
											: {})}
										slots={{ tools: sourceTools, action: sourceAction, strip: sourceStrip }}
										foot={codeAnalysis ? analysisPanel : undefined}
										onProblems={setFileProblems}
										jumpRef={sourceJump}
										projectTarget={project.config.target}
										onDropFile={async (dropped, target) => {
											// Where the file lands, from the node maps, as a canvas drop asks.
											try {
												const answer = await resolveDroppedFile(dropped, {
													from: source.path,
													...(source.generatedFrom ? { graph: source.generatedFrom } : {}),
													target,
													tree: project.tree,
													locate: async (path) => (await api.resolve(path)).location,
												});
												if ("file" in answer) return answer.file;
												notify(answer.refused.title, answer.refused.message);
											} catch (err) {
												notify("Could not resolve that file", errorMessage(err));
											}
											return undefined;
										}}
										onSave={async (path, text) => {
											await api.writeSource(path, text);
											// The tab's copy follows, so coming back to it shows what was saved.
											store.updateSide(`luau:${path}`, (side) =>
												side.kind === "luau" ? { kind: "luau", doc: { ...side.doc, text } } : side,
											);
										}}
									/>
								) : editor.script ? (
									<>
										<Canvas
											script={editor.script}
											graph={editor.graph}
											registry={registry}
											diagnostics={diagnostics}
											locked={locked}
											menuOpen={menu !== null}
											onPointerAt={(world) => {
												pointerAt.current = world;
											}}
											wireStyle={prefs.wireStyle}
											wheel={wheelAction(prefs.wheel)}
											wideNodes={prefs.wideNodes}
											onRequestMenu={(screen, world, from) => setMenu({ screen, world, from })}
											onRequestNodePicker={(world, from) => setNodePicker({ ...world, from })}
											onDropNode={(defId, config, world, member, literals) => {
												const def = registry.get(defId);
												if (def) spawn(def, world, config, literals, member);
												setNodePicker(null);
											}}
											onRequestNodeMenu={(screen, world, nodeId) =>
												setNodeMenu({ screen, world, nodeId })
											}
											onRequestPinMenu={(screen, nodeId, pin, side) =>
												setPinMenu({ screen, nodeId, pin, side })
											}
											onEditCode={(nodeId, pin) => openCode({ nodeId, pin: pin.id })}
											onDropFile={async (dropped, screen, world, ontoInstance) => {
												const name = dropped.split("/").pop() ?? dropped;
												try {
													const { location } = await api.resolve(dropped);
													// Onto an Instance node: it now reaches that file's instance.
													if (location && ontoInstance) {
														store.edit((s) => {
															let next = setLiteral(s, ontoInstance, "root", {
																t: "string",
																v: location.root,
															});
															next = setLiteral(next, ontoInstance, "path", {
																t: "string",
																v: location.path,
															});
															const found = placeClassAt(location.root, location.path);
															return setNodeConfig(next, ontoInstance, { className: found });
														});
														return;
													}
													if (!location) {
														notify(
															"Nothing to make from that",
															`No node map says where ${name} ends up in the DataModel, so ` +
																"there is no path to require it by. Add one, or point an " +
																"existing map at the folder it is in.",
														);
														return;
													}
													setDropMenu({ screen, world, name, location });
												} catch (err) {
													notify("Could not resolve that file", errorMessage(err));
												}
											}}
										/>
									</>
								) : (
									<div className="placeholder">
										<h1>No graph open</h1>
										<p>
											Double-click a <code>.nodescript</code> in the tree, or make a new one.
										</p>
									</div>
								)}
							</div>
						</>
					}
				/>

				{/* Ctrl and the right mouse button, on the canvas: the same question as
			    the palette, asked by looking rather than by name. */}
				{nodePicker && editor.script && (
					<NodePicker
						registry={registry}
						target={editor.script.target}
						// The same entries the node menu offers, scoped the same way --
						// a function's parameters inside its own body and nowhere else.
						// Built once above, so the two searches cannot disagree about
						// what this graph has.
						presets={presets}
						// The Collection it was opened on, for its ready-made callbacks.
						collection={pickerCollection}
						preview={nodePreview}
						onPick={(def, config, member, wire, literals) => {
							// A callback picked for the Collection selected lands on it;
							// nothing else picked does, with no wire dropped.
							spawn(def, nodePicker, config, literals, member, nodePicker.from ?? wire);
							setNodePicker(null);
						}}
						onAddComment={() => {
							spawnComment(nodePicker);
							setNodePicker(null);
						}}
						onAddDocComment={() => {
							spawnComment(nodePicker, "doc");
							setNodePicker(null);
						}}
						onClose={() => setNodePicker(null)}
					/>
				)}

				{/* Ctrl+K here jumps to a documentation page, the way it searches them
			    in the docs window. Picking one opens that window on it. */}
				{docsJump && (
					<DocsSearch
						index={docsIndex}
						recent={[]}
						initial={docsLook}
						onPick={(slug) => {
							void openPage("docs", slug);
							setDocsJump(false);
						}}
						onClose={() => {
							setDocsJump(false);
							setDocsLook("");
						}}
					/>
				)}

				{exportOpen && project && (
					<ExportMenu
						onClose={() => setExportOpen(false)}
						onError={notify}
						ask={ask}
						onPlaceRemoved={(steps, stamp) => {
							rememberRemoval(steps, stamp);
							onPlaceWritten(stamp);
						}}
						onUndoRemoval={async (steps) => {
							const { undone, stamp } = await undoRemoval(steps);
							if (stamp) onPlaceWritten(stamp);
							return undone;
						}}
						onSavePlace={() => savePlace(null)}
						config={project.config}
						onConfig={setConfig}
						onCompileProject={compileProject}
					/>
				)}

				<Toasts>
					<LayoutNotice
						prefs={prefs}
						covered={introOpen || settingsOpen || dialog !== null || benchmark !== null}
						onOpenSetting={() => {
							setSettingsAt({ mark: "nextLayout" });
							setSettingsOpen(true);
						}}
					/>
				</Toasts>

				{frontFile &&
					shownPins
						.filter((pin) => !pin.docked)
						.map((pin) => (
							<PinnedWindow
								key={pin.id}
								title="Properties"
								onDock={() => dockPin(pin.id, true)}
								frame={pin.frame}
								onFrame={(frame) =>
									setPins((was) => was.map((p) => (p.id === pin.id ? { ...p, frame } : p)))
								}
							>
								<PlaceProperties
									target={pin.target}
									pinned
									onPick={onPlacePick}
									onOpenPlace={frontModel === null ? onOpenPlace : onOpenModel}
									onOpenFile={onPlaceOpenFile}
									onOpenScript={frontModel === null ? onPlaceOpenScript : undefined}
									graphFor={placeGraphFor}
									onClose={() => setPins((was) => was.filter((p) => p.id !== pin.id))}
									editable={prefs.modifyDataModel}
									confirmEdit={confirmPlaceEdit}
									onWritten={(stamp, now) => pinWritten(pin.id, stamp, now)}
									onRefused={(title, message) => notify(title, message, "warning")}
									ask={ask}
								/>
							</PinnedWindow>
						))}

				<Overlays
					registry={registry}
					script={editor.script}
					selection={editor.selection}
					previewSelection={previewScope.selection}
					previewFunction={previewScope.functionName}
					drop={dropMenu}
					onDropPick={(defId, config) => {
						const def = registry.get(defId);
						if (def && dropMenu) spawn(def, dropMenu.world, config);
						setDropMenu(null);
					}}
					onDropClose={() => setDropMenu(null)}
					menu={menu}
					presets={presets}
					onMenuPick={(def, config, literals, member) =>
						menu && spawn(def, menu.world, config, literals, member)
					}
					onAddComment={() => menu && spawnComment(menu.world)}
					onAddDocComment={() => menu && spawnComment(menu.world, "doc")}
					onMenuClose={() => setMenu(null)}
					pinMenu={pinMenu}
					onPromote={() => pinMenu && promotePin(pinMenu)}
					onBreakLinks={() =>
						pinMenu &&
						store.edit((s) =>
							disconnectPin(s, pinMenu.nodeId, pinMenu.pin.id, pinMenu.side, registry),
						)
					}
					onSplit={(mode) => pinMenu && void splitOrRecombine(pinMenu, undefined, mode)}
					onRecombine={(parent) => pinMenu && void splitOrRecombine(pinMenu, parent, undefined)}
					onCastTo={() => {
						if (!pinMenu) return;
						// The palette, searching casts, carrying this output's wire: the
						// cast picked lands to the right of the node, wired.
						const node = editor.script?.nodes.find((n) => n.id === pinMenu.nodeId);
						if (!node) return;
						setMenu({
							screen: pinMenu.screen,
							world: { x: node.x + CAST_TO_STEP, y: node.y },
							from: {
								ref: { node: pinMenu.nodeId, pin: pinMenu.pin.id },
								side: "out",
								pin: pinMenu.pin,
							},
							query: "Cast to",
						});
						setPinMenu(null);
					}}
					onPinMenuClose={() => setPinMenu(null)}
					nodeMenu={nodeMenu}
					onNodeMenuAddNode={() =>
						nodeMenu && setMenu({ screen: nodeMenu.screen, world: nodeMenu.world })
					}
					onNodeMenuConvert={(ids) => void convertBlocks(ids)}
					onNodeMenuFold={(ids, as) => void foldNodes(ids, as)}
					onNodeMenuClose={() => setNodeMenu(null)}
					preview={previewOpen && compiled ? compiled : null}
					onPreviewClose={() => setPreviewOpen(false)}
					settings={
						settingsOpen
							? {
									root: project.root,
									config: project.config,
									prefs,
									at: settingsAt,
									from: keysFrom(),
								}
							: null
					}
					onConfig={(patch) => void setConfig(patch)}
					onPrefs={updatePrefs}
					onSettingsClose={() => {
						setSettingsOpen(false);
						setSettingsAt(undefined);
					}}
					dialog={dialog}
				/>
				{benchmark && (
					<div className="benchmark-layer">
						{viewer && (
							<viewer.Benchmark
								kind={benchmark.kind}
								passes={benchmark.passes}
								ab={benchmark.ab}
								features={benchmark.features}
								options={viewOptions}
							/>
						)}
						<button
							type="button"
							className="benchmark-mark"
							title={withKey("Stop the benchmark and go back to Roswaal", "Esc")}
							aria-label="Stop the benchmark and go back to Roswaal"
							onClick={() => setBenchmark(null)}
						>
							<MarkedLogo height={22} />
						</button>
					</div>
				)}
			</div>
		</NextLayout.Provider>
	);
}

// ---------------------------------------------------------------------------

/**
 * The editor before it knows its project: the canvas, empty, with the mark
 * and the mode strip where the top row puts them, so a crossfade from another
 * mode keeps them still and shows nothing the editor is not about to be.
 */
function StartingFrame({ menu }: { menu?: MarkMenuActions }) {
	return (
		<div className="app starting" aria-busy="true">
			<SiteBanner />
			<div className="workspace">
				<div className="centre" />
				<div className="workspace-chrome">
					<FloatingTools label="Editor">
						<ToolGroup className="mark-group">
							{menu ? (
								<MarkMenu window="editor" {...menu} />
							) : (
								<WindowMark window="editor" onOpen={() => {}} />
							)}
						</ToolGroup>
						{!menu && <ModeStrip current="editor" />}
					</FloatingTools>
				</div>
			</div>
		</div>
	);
}

/** A set without one of its members. */
function without<T>(set: ReadonlySet<T>, item: T): ReadonlySet<T> {
	const out = new Set(set);
	out.delete(item);
	return out;
}
