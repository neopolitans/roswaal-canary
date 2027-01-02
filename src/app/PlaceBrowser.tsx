/**
 * The DataModel browser: the project's place as Studio's Explorer shows it.
 * And, in a panel of its own, the properties of an instance opened from it.
 *
 * The host parses the place and answers with names and classes; properties
 * come one instance at a time, already formatted, so the editor holds a list
 * of names however large the place is.
 *
 * Read-only unless Enable Place Editing is on. Then a property the host
 * offers an edit for is changed in Properties, an instance is added, deleted
 * or duplicated from its menu and moved by dragging it onto another. The host
 * keeps each change until the place is saved (see `placeSave.ts`).
 */

import {
	Fragment,
	memo,
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useReducer,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { classIconOf, purposeColor, wearsClassIcon } from "../core/classIcons.js";
import { errorMessage } from "../core/errorMessage.js";
import { brickColorRgb } from "../core/rbx/brickColors.js";
import {
	assetIdOf,
	classGlyph,
	groupProperties,
	isScriptClass,
	type PlaceInstanceInfo,
	type PlaceOutline,
	type PlaceProperty,
	propertyCount,
} from "../core/rbx/browse.js";
import type { CFrameEdit, PropertyEdit } from "../core/rbx/edit.js";
import { groupedProblem, parentProblem, targetProblem } from "../core/rbx/instanceRules.js";
import { scaleProblem } from "../core/rbx/modelScale.js";
import { notDrawnText, objectNotDrawn } from "../core/rbx/roswaalDrawn.js";
import {
	appliesInHolder,
	atDefault,
	enumChoices,
	materialChoices,
	materialNames,
	materialRows,
	type RoswaalField,
	type RoswaalSection,
	roswaalSection,
	roswaalShown,
	roswaalShownAt,
	settingGroups,
	settingLabel,
	settingWrite,
	standInsFor,
	unmetConditions,
	usedOnText,
	usedWhenText,
	withMaterialAdded,
	withMaterialNamed,
	withMaterialWeight,
	withoutMaterial,
} from "../core/rbx/roswaalEdit.js";
import {
	ROSWAAL_CLASSES,
	type RoswaalSetting,
	type RoswaalValue,
} from "../core/rbx/roswaalObjects.js";
import {
	DEFAULTS_PRESET,
	defaultWrites,
	PRESET_KEEPS,
	presetShown,
	presetsFor,
	presetWrites,
	type RoswaalPreset,
} from "../core/rbx/sketchbookPresets.js";
import { readOnlyToScripts } from "../core/robloxEngine.js";
import { offersOf } from "./actions/offers.js";
import { SCENE, SCENE_CLASS } from "./actions/scene.js";
import { onPresetAsked, presetAsked } from "./actions/takers.js";
import { useOffers } from "./actions/useOffers.js";
import {
	addChange,
	addChoices,
	addDetail,
	addGroup,
	FILE_ROW_MENU,
	numberedChange,
	type RowMenuEntry,
	roswaalChoice,
	rowMenu,
} from "./addChild.js";
import {
	api,
	type PlaceArranged,
	type PlaceInstanceChange,
	type PlaceStepSent,
	type PlaceTree,
	type PlaceWritten,
} from "./api.js";
import { PanelHead, usePanelMenu } from "./Cards.jsx";
import { ClassIcon as EngineIcon } from "./ClassIcon.jsx";
import { ColourPicker } from "./ColourPicker.jsx";
import { hexOfRgb, type Rgb } from "./colourMath.js";
import { spokenColour } from "./colourNames.js";
import { cx } from "./cx.js";
import { ExplorerIcon } from "./ExplorerIcon.jsx";
import { previewColour } from "./effectPreview.js";
import { useEffectsView } from "./effectsView.js";
import {
	type HierarchyAction,
	hierarchyPick,
	hierarchyProblem,
	isHierarchyAction,
	rowsAbove,
} from "./hierarchySelect.js";
import { Icon, type IconName } from "./icons.jsx";
import {
	type InsertAim,
	type InsertUnder,
	insertParent,
	type PlaceInserter,
	parentUnder,
	setPlaceInserter,
	spotFor,
	TOUCH_SCREEN,
	takePendingInsert,
} from "./insertObject.js";
import { asMenuEntries } from "./instanceMenu.js";
import { ifKeyed, keyboardHere } from "./keyboardHere.js";
import { isTextEntry } from "./keys.js";
import { Menu } from "./Menu.jsx";
import type { MenuAnchor } from "./menuPlace.js";
import { useNextLayout } from "./nextLayout.js";
import { heldBy, useNumberFit } from "./numberFit.js";
import {
	AboutBox,
	AddButton,
	depthStyle,
	Heading,
	Ident,
	INDENT,
	SectionHead,
} from "./PanelParts.jsx";
import { useShowing } from "./pageHost.jsx";
import {
	copyPlaceJson,
	editAsModel,
	type PlaceActor,
	saveModelFile,
	setPlaceActor,
	takePendingTreeAction,
} from "./placeActions.js";
import {
	deleteInstances,
	deleteKey,
	deleteLabel,
	deletePlan,
	deleteQuestion,
	sendInOrder,
} from "./placeDelete.js";
import { ABOVE, type Above, duplicateLabel, duplicateTops, sendCopies } from "./placeDuplicate.js";
import { answered, type Elsewhere, setTreeWorker, type TreeWorker } from "./placeElsewhere.js";
import { isFileRow, isVersionOf, modelOf, placeKey, placeKeyAt, stampFile } from "./placeFile.js";
import {
	followTrees,
	madeAfterAll,
	noteFollowed,
	renumber,
	rowsMade,
	type TreeChangeMade,
} from "./placeFollow.js";
import {
	type GroupAction,
	groupChange,
	groupLabel,
	groupStep,
	pickedAfter,
	pickedKey,
	ungroups,
} from "./placeGroup.js";
import {
	type Direction,
	grouped,
	historyOf,
	type InstanceStep,
	inverseOf,
	onPlaceSteps,
	type PlaceStep,
	placeHasKeys,
	recorded,
	recordedEach,
	seen,
	sendGroup,
	sendInstances,
	setHistory,
	setPlaceStepper,
	setWorked,
	stepHere,
	undoKey,
} from "./placeHistory.js";
import { requestIsolate } from "./placeIsolate.js";
import {
	type ManyWrite,
	MIXED,
	manyFields,
	manyHeading,
	nothingShared,
	readInTurn,
	type SharedRow,
	setOnEvery,
	sharedGroups,
	sharedRows,
	writeMany,
} from "./placeMany.js";
import {
	carriesFiles,
	MODEL_FILES,
	modelSpot,
	modelsAmong,
	setModelTaker,
	takePendingModels,
} from "./placeModels.js";
import { currentOutline, rememberOutline, showOutline } from "./placeOutline.js";
import {
	isMove,
	numberedAsAnswered,
	PlaceRefusal,
	placeQueueAsked,
	placeQueueBusy,
	queueChange,
	queueStep,
	refusalText,
	stepWaits,
	undoStepsInTurn,
} from "./placeQueue.js";
import {
	carried,
	type PanelRead,
	type PlaceRead,
	queueTreeChange,
	Reading,
	readOnceSettled,
} from "./placeRead.js";
import { renamedTo, renameKey, renameProblem, setTreeShown, treeShown } from "./placeRename.js";
import { movedItems, selectionAfterStep } from "./placeReselect.js";
import { usePlaceSave } from "./placeSave.js";
import {
	clickMode,
	clickRow,
	NO_SELECTION,
	opensRow,
	primaryOf,
	type RowSelection,
} from "./placeSelection.js";
import { requestShapeEdit } from "./placeShapeAsk.js";
import {
	FORGET,
	isShape,
	isTip,
	SHAPE_CLASS,
	type ShapesMake,
	sendShapes,
	shapesLabel,
} from "./placeShapes.js";
import { requestTile, type TileMade, tileChange, tileLabel } from "./placeTile.js";
import { isMac, readPreferences } from "./preferences.js";
import {
	CUSTOM_CHOICE,
	customObjectKey,
	DEFAULTS_CHOICE,
	keepCustom,
	keptCustom,
	keptVersion,
	onKeptCustom,
	presetChoice,
} from "./presetCustom.js";
import { holdsRowStill, PROPERTY_DRAG, type PropertyDrag } from "./propertyDrag.js";
import { RefPickBanner } from "./RefPickBanner.jsx";
import { RenameField } from "./RenameField.jsx";
import {
	aClass,
	cancelRefPick,
	offerRefPick,
	refAccepts,
	startRefPick,
	useRefPick,
} from "./refPick.js";
import { RoswaalIcon, useRoswaalObjects, useSketchbookEffect } from "./roswaalObjectsOn.jsx";
import { isSequence, SequenceField, SequencePreview } from "./SequenceField.jsx";
import { type SlideHow, SliderField, sliderHeld } from "./SliderField.jsx";
import { carriesOn, joinsBurst, type Press } from "./scrub.js";
import { selectAdding, useSelectAdding } from "./selectAdding.js";
import type { Key } from "./sequenceMath.js";
import {
	SERVICE_GROUPS_FIRST,
	type ServiceChoice,
	serviceChoices,
	serviceGroup,
} from "./servicePicker.js";
import type { Ask, Gesture } from "./showkeys/gestures.js";
import { placeNow, treeGestures } from "./showkeys/placeGestures.js";
import { offerKeySurface } from "./showkeys/surfaces.js";
import { sketchKeeper } from "./sketchKeeping.js";
import { type SliderRange, sliderRange, typedValue } from "./sliderRange.js";
import { showToast } from "./Toast.jsx";
import type { Dialogs } from "./useDialogs.js";
import { ValuePicker } from "./ValuePicker.jsx";

/** Where the services added to Explorer by hand are kept: per project and place, in this browser. */
const ADDED_SERVICES_KEY = "roswaal.explorerServices";

function addedServicesKey(file: string): string {
	return `${api.projectRoot() ?? ""}|${file}`;
}

function readAddedServices(file: string): ReadonlySet<string> {
	try {
		const all = JSON.parse(localStorage.getItem(ADDED_SERVICES_KEY) ?? "{}") as Record<
			string,
			string[]
		>;
		return new Set(all[addedServicesKey(file)] ?? []);
	} catch {
		return new Set();
	}
}

function writeAddedServices(file: string, services: ReadonlySet<string>): void {
	try {
		const all = JSON.parse(localStorage.getItem(ADDED_SERVICES_KEY) ?? "{}") as Record<
			string,
			string[]
		>;
		all[addedServicesKey(file)] = [...services].sort();
		localStorage.setItem(ADDED_SERVICES_KEY, JSON.stringify(all));
	} catch {
		// Storage refused: the service shows for now, and is gone next time.
	}
}

/** Children listed before a "Show all" row, so a folder of parts opens at once. */
const CHILD_LIMIT = 200;

/** Past this many picked at once, the rows above the first alone are opened: see `openAbove`. */
const MANY_ROWS = 200;

/** Matches listed for a filter; past this the filter wants narrowing. */
const MATCH_LIMIT = 300;

/**
 * Versions of the place a property change here wrote. A change renames
 * nothing, so the outline of one of these is the outline on screen, and
 * reading it again keeps what was open and picked.
 */
const writtenStamps = new Set<string>();

/** The renames written here, by the version they made: what the tree follows a renamed instance by. */
const renamedAt = new Map<string, { from: string[]; to: string[] }>();

/** Versions a change to the tree here wrote: Properties follows what it shows, or lets it go. */
const treeChanges = new Set<string>();

/** The history a change to the project's place goes on. */
/** Model files put in since the page was opened. */
let modelsPut = 0;

const historyKey = () => placeKey(null);

/** A change written here, at `stamp`, with what undoes it or nothing to. */
function remember(step: PlaceStep | null, stamp: string): void {
	setWorked(historyKey(), recorded(historyOf(historyKey()), step, stamp));
}

/**
 * A drag the place editor wrote, at `stamp`: a version of the place this
 * keeps the tree open and picked through, as it does its own. Its step is on
 * this history by the queue it was sent through (placeQueue.ts), so Ctrl+Z
 * here takes it back.
 */
export function viewerWrote(stamp: string): void {
	writtenStamps.add(stamp);
}

/**
 * Scripts the Export menu took out of the place, leaving it at `stamp`: a step
 * for each deletion, so Ctrl+Z here puts them back one at a time, and a
 * version the tree follows as it does a deletion of its own.
 */
export function rememberRemoval(steps: readonly (PlaceStep | null)[], stamp: string): void {
	writtenStamps.add(stamp);
	treeChanges.add(stamp);
	setWorked(historyKey(), recordedEach(historyOf(historyKey()), steps, stamp));
}

/**
 * The Export menu's Undo: puts back what a removal there took, as Ctrl+Z here
 * would one at a time, and the tree follows each version as it does an undo
 * of its own. Stops at a change made since; see `undoSteps`. After whatever
 * is still on its way to the place (placeQueue.ts).
 */
export function undoRemoval(
	steps: readonly (PlaceStep | null)[],
): Promise<{ undone: number; stamp: string | null }> {
	return undoStepsInTurn(historyKey(), steps, async (stamp, change) => {
		const answer = await api.placeChange(stamp, change);
		writtenStamps.add(answer.stamp);
		treeChanges.add(answer.stamp);
		return answer;
	});
}

/**
 * Writes the Name of the instance `read` names, `from` its path then: one
 * step to undo, which the tree follows the instance by. `after` is told once
 * the history has it. Rejects as `queueChange` does.
 */
export async function writeName(
	read: PlaceRead,
	from: readonly string[],
	name: string,
	after: (answer: PlaceWritten) => void,
): Promise<void> {
	await queueChange(placeKeyAt(read.stamp), {
		at: read.stamp,
		renumbers: true,
		send: async (against) => {
			const answer = await api.placeProperty(against, read.index, "Name", name);
			writtenStamps.add(answer.stamp);
			treeChanges.add(answer.stamp);
			renamedAt.set(answer.stamp, { from: [...from], to: answer.instance.path });
			return {
				stamp: answer.stamp,
				step: answer.undo
					? {
							kind: "property",
							index: answer.instance.index,
							...answer.undo,
							label: `${from[from.length - 1]}.Name`,
						}
					: null,
				after: () => after(answer),
			};
		},
	});
}

/**
 * A script or folder renamed in the place with its file (the Rename dialog),
 * from `from`: on this history as a Name change made here, so Ctrl+Z takes it
 * back and the tree follows it as it does a rename of its own.
 */
export function rememberPlaceRename(answer: PlaceWritten, from: readonly string[]): void {
	writtenStamps.add(answer.stamp);
	renamedAt.set(answer.stamp, { from: [...from], to: answer.instance.path });
	remember(
		answer.undo
			? {
					kind: "property",
					index: answer.instance.index,
					...answer.undo,
					label: `${from.at(-1) ?? answer.instance.name}.Name`,
				}
			: null,
		answer.stamp,
	);
}

/** What a drag out of the tree carries when it can move the instance: its index. */
const PLACE_MOVE = "application/x-roswaal-place-move";

/** What every drag out of the tree carries, for a reference in Properties to take: its index. */
export const PLACE_REF = "application/x-roswaal-place-ref";

/** Terrain in Properties: drawn, but not picked or changed in the 3D view yet. */
const TERRAIN_NOTE = "Drawn in the 3D view. Terrain can't be picked or edited there yet.";

/** Properties, while Enable Place Editing is off. */
const READ_ONLY =
	"Read-only. Settings › Place Editor › Editing › Enable Place Editing lets you change values.";

/** Said on an undo or redo while Enable Place Editing is off. */
const TURN_ON =
	"Turn on Enable Place Editing in Settings › Place Editor › Editing to change the place.";

/** An instance the Properties panel is showing, by the version of the place it is in. */
export interface PlaceTarget {
	stamp: string;
	index: number;
	name: string;
	className: string;
	path: string[];
	/** Directly under the place: a service. */
	service: boolean;
	/** The project file that writes it, for a script. */
	file?: string;
	/** Studio had the place open when it was read. */
	studio?: boolean;
	/**
	 * It is a Roswaal object: the `RoswaalClass` it names, as the outline has
	 * it. `className` is still the Folder it is; what it is shown as is for
	 * `roswaalShown` to say, by the preference.
	 */
	roswaal?: string;
	/** For a Roswaal object, where it is: what Properties says it is drawn or used by. */
	roswaalPlace?: RoswaalPlace;
	/** It keeps the recipe of a shape made in Shapes: shown as a Shape, though `className` is Model. */
	shape?: true;
}

/** Where a Roswaal object is in the place, as the outline has it. */
export interface RoswaalPlace {
	/** The class of the service it is in, at any depth. */
	within: string;
	/** Its parent's index, and Roswaal class where that is a Roswaal object; -1 for none. */
	parent: number;
	parentClass?: string;
	/** Its parent's class as the file has it: a Folder for a Roswaal object. */
	parentInstanceClass?: string;
	/** The Roswaal classes of the Roswaal objects directly inside it. */
	childClasses: string[];
	/** Whether the place holds a SketchbookStyle anywhere, whose settings may stand in for an effect's. */
	styled?: true;
}

export interface PlaceBrowserProps {
	/** The place file, project-relative. */
	file: string;
	/** Changes whenever the project tree is read again, which is when to look again. */
	refreshKey: unknown;
	/**
	 * Show this instance in the Properties panel, or clear it. `open` is a
	 * double-click or a double tap, which brings the panel out; a single one
	 * only changes it while it is already showing something.
	 */
	onInspect: (target: PlaceTarget | null, open: boolean) => void;
	/** The instance the Properties panel is showing, if any. */
	inspecting: number | null;
	/**
	 * Pick and show this instance: a reference followed from Properties, or a
	 * pick in the place's view. `open` false shows it in Properties without
	 * bringing the panel out; an index of -1 picks nothing. A pick of many in the
	 * view gives them all as `selection`, the last of them as `index`.
	 */
	reveal: { index: number; seq: number; open?: boolean; selection?: readonly number[] } | null;
	/** The rows picked here changed, however they were picked, the last picked last: for the place's view to follow. */
	onSelect?: (indices: readonly number[], outline?: PlaceOutline) => void;
	/**
	 * The DataModel row at the top: the place itself, which opens its view.
	 * Without it the services are the top rows.
	 */
	onOpenPlace?: () => void;
	/** Opens a script: its graph, or a new one. None in a model file, whose scripts are its own. */
	onOpenScript?: (target: PlaceTarget) => void;
	/** The place's view is in front: its row is the open document. */
	placeOpen?: boolean;
	/** The version of the place a property change last wrote: read it again. */
	written?: string | null;
	/** Enable Place Editing is on: instances are added, deleted, moved and duplicated here. */
	editable?: boolean;
	/** Settings › Place Editor › Editing › Ask before deleting. */
	askBeforeDelete?: boolean;
	/** Asks before the first change to the place; resolves to whether to go on. */
	confirmEdit?: (studio: boolean) => Promise<boolean>;
	/** For the confirmation a deletion asks. */
	ask?: Dialogs["ask"];
	/** A change to the tree was made: the place's new version. */
	onChanged?: (stamp: string) => void;
	/** The 1.2.0 layout: a row's menu pins its instance in a window. */
	onPin?: (target: PlaceTarget) => void;
	/**
	 * Where a new part of `size` goes in front of the 3D view's camera, for
	 * Insert… and Insert Object (`insertObject.ts`), or on what `aim`
	 * meets (the 3D view's menu); null, or none, where the place's view is
	 * not open.
	 */
	placeInFront?: (size: readonly number[], aim?: InsertAim) => Promise<number[] | null>;
	/** What a copy above keeps to, the Move Snap's step, while the 3D view is open (`placeDuplicate.ts`). */
	copyAbove?: () => Above | null;
	/** What is beside the place and no instance of it: rows of their own under the place's. */
	beside?: (at: BesideAt) => ReactNode;
	/** The place itself, or none of the rows, is picked: so is nothing beside it. */
	onLeaveBeside?: () => void;
	/** No one sees it: it runs what the 3D view asks of the tree (`PlaceBrowserBehind`). */
	behind?: boolean;
}

/** What the rows beside the place are told of the tree they are in, and may ask of it. */
/** The keys held as a row is pressed. */
export interface RowKeys {
	shiftKey: boolean;
	ctrlKey: boolean;
	metaKey: boolean;
}
export interface BesideAt {
	/** What is typed in the filter. */
	filter: string;
	stamp: string;
	outline: PlaceOutline;
	/** The instances picked. */
	chosen: ReadonlySet<number>;
	/** An instance picked, as a press on its row does; `open` brings Properties out. */
	pick(index: number, open: boolean): void;
	/** A press on one of these rows, which are in that order: alone, or with what is picked, as on a row of the tree. */
	press(index: number, keys: RowKeys, order: readonly number[]): void;
	/** Add to selection is on: a press adds, for a finger. */
	adding: boolean;
	/** No instance is picked any more. */
	clear(): void;
	/** The rows have the keys. */
	hasKeys(): boolean;
}

/** How many of the trees mounted are in a panel. */
let inPanels = 0;
const panelsHeard = new Set<() => void>();
function panelTree(by: 1 | -1): void {
	inPanels += by;
	for (const heard of panelsHeard) heard();
}
/** How long a panel's tree has to mount before one is run behind: two would each read the place. */
const BEHIND_AFTER_MS = 400;

/**
 * DataModel's tree with its panel closed. Undo, Delete, Duplicate, the
 * Groups and Rename are run by the tree, so with none mounted the 3D view
 * had no Undo at all (24 Dec 2026).
 */
export function PlaceBrowserBehind(props: PlaceBrowserProps) {
	const panel = useSyncExternalStore(
		(heard) => {
			panelsHeard.add(heard);
			return () => panelsHeard.delete(heard);
		},
		() => inPanels > 0,
	);
	const [alone, setAlone] = useState(false);
	useEffect(() => {
		if (panel) return setAlone(false);
		const timer = setTimeout(() => setAlone(true), BEHIND_AFTER_MS);
		return () => clearTimeout(timer);
	}, [panel]);
	return panel || !alone ? null : (
		<div hidden>
			<PlaceBrowser {...props} behind />
		</div>
	);
}

type Loaded = Extract<PlaceTree, { stamp: string }>;

/**
 * One change to the place, written against the version `stamp` names, to
 * the instance numbered `index` in the version the change was begun at.
 */
type Write = (stamp: string, index: number) => Promise<Written>;

export const PlaceBrowser = memo(function PlaceBrowser(props: PlaceBrowserProps) {
	const { file, refreshKey, onInspect, inspecting, reveal: revealRequest, written } = props;
	const { editable, confirmEdit, ask, onChanged } = props;
	// The file these rows are of: the place, or a model file open by itself.
	// One tree is of one file for as long as it is mounted, so nothing it
	// holds is carried from one to another.
	const model = modelOf(file);
	const historyKey = useCallback(() => placeKey(file), [file]);
	const live = useRef(true);
	useEffect(() => {
		live.current = true;
		return () => {
			live.current = false;
			// Unless another tree, mounted meanwhile, shows its own.
			if (currentOutline() === placeRef.current?.outline) showOutline(null);
		};
	}, []);
	const [place, setPlace] = useState<Loaded | null>(null);
	const [problem, setProblem] = useState<string | null>(null);
	const [loading, setLoading] = useState(true);
	const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
	const [showAll, setShowAll] = useState<ReadonlySet<number>>(new Set());
	// Which services are listed: those holding something, those the project's
	// Luau reaches, and those added by hand. The rest wait behind Add Service.
	const [used, setUsed] = useState<ReadonlySet<string>>(new Set());
	const [added, setAdded] = useState<ReadonlySet<string>>(() => readAddedServices(file));
	// Shown for this visit because something on it was asked for: a pick in the view.
	const [revealed, setRevealed] = useState<ReadonlySet<number>>(new Set());
	const [pickingService, setPickingService] = useState(false);
	// A reference being picked in Properties: rows it cannot take are dimmed.
	const refPick = useRefPick();
	useEffect(() => setAdded(readAddedServices(file)), [file]);
	const [filter, setFilter] = useState("");
	// What is picked: one row or many. The last picked is the one Properties shows.
	const [selection, setSelection] = useState<RowSelection>(NO_SELECTION);
	const selectionRef = useRef(selection);
	selectionRef.current = selection;
	const selected = primaryOf(selection);
	const chosen = useMemo(() => new Set(selection.items), [selection.items]);
	// Add to selection, for a finger: taps add rows, as on the graph (selectAdding.ts).
	const addingRows = useSelectAdding();
	const { onSelect, onOpenPlace, placeOpen } = props;
	// The DataModel row's own fold: the services under it.
	const [placeShut, setPlaceShut] = useState(false);
	// Edits not saved: the place's row says so, as its tab does, wherever they were made.
	const { unsaved } = usePlaceSave(model);
	// With the outline its numbers are of: the 3D view may not have drawn that version yet.
	useEffect(
		() => onSelect?.(selection.items, placeRef.current?.outline),
		[selection.items, onSelect],
	);
	const treeRef = useRef<HTMLDivElement>(null);
	const { behind } = props;
	useEffect(() => {
		if (behind) return;
		panelTree(1);
		return () => panelTree(-1);
	}, [behind]);
	// The version of the file on screen: a new one renumbers everything.
	const stampRef = useRef<string | null>(null);
	// And the outline it had, to renumber what is open by.
	const placeRef = useRef<Loaded | null>(null);
	// What Properties shows, for following it through a change to the tree.
	const inspectingRef = useRef(inspecting);
	inspectingRef.current = inspecting;
	// Each of these holds a row across a menu, a picker or a drag: its number
	// with the version it was read in (placeRead.ts), followed to the next
	// version by `show` or let go there.
	const [menu, setMenu] = useState<({ at: MenuAnchor } & PlaceRead) | null>(null);
	/** The instance a class is being picked to add to. */
	const [adding, setAdding] = useState<PlaceRead | null>(null);
	/** The instance whose name is being typed over in its row. */
	const [renaming, setRenaming] = useState<PlaceRead | null>(null);
	// A change to the place is waiting its turn or on its way: see placeQueue.ts.
	const stepping = useSyncExternalStore(onPlaceSteps, () => placeQueueBusy(historyKey()));
	const [refusal, setRefusal] = useState<string | null>(null);
	const dragging = useRef<PlaceRead | null>(null);
	const [dropAt, setDropAt] = useState<number | null>(null);
	const placeOpenRef = useRef(placeOpen);
	placeOpenRef.current = placeOpen;

	/** The row to scroll to once it is drawn: the first of many picked. A new object each time asked. */
	const [firstRow, setFirstRow] = useState<{ index: number } | null>(null);
	/**
	 * Opens what is above these rows, so that they can be seen. Past
	 * MANY_ROWS of them only what is above the first, which is scrolled to:
	 * each row opened is drawn, and thousands at once stopped the page.
	 */
	const openAbove = useCallback(
		(items: readonly number[], all: Loaded["outline"]["nodes"], firstOnly = false) => {
			const first = firstOnly || items.length > MANY_ROWS;
			const { open, whole } = first
				? rowsAbove(all, items.slice(0, 1), CHILD_LIMIT)
				: rowsAbove(all, items);
			setOpen((prev) => new Set([...prev, ...open]));
			// Past the first children of a big folder too, or it stays unseen.
			setShowAll((prev) => new Set([...prev, ...whole]));
			const services = (first ? items.slice(0, 1) : items).filter((i) => all[i][2] === -1);
			if (services.length) setRevealed((prev) => new Set([...prev, ...services]));
			if (first) setFirstRow({ index: items[0] });
		},
		[],
	);

	/**
	 * Picks rows of `inPlace` as a click on them would, for an undo or a redo
	 * that changed them: shown in the tree with what is above them open, in
	 * the place's view, and in Properties while it is showing something.
	 * Nothing else moves: not the camera, not the keys, and no panel comes out.
	 */
	const pickRows = useCallback(
		(given: readonly number[], inPlace: Loaded) => {
			const all = inPlace.outline.nodes;
			const items = given.filter((i) => !isFileRow(inPlace.outline, i));
			const last = items[items.length - 1];
			if (last === undefined) return;
			setSelection({ items: [...items], anchor: last });
			openAbove(items, all);
			if (inspectingRef.current !== null || placeOpenRef.current)
				onInspect(targetIn(inPlace, last), false);
		},
		[onInspect, openAbove],
	);

	/**
	 * What an undo or a redo is to pick once the tree is at the version its
	 * answer gave: the rows are chosen from that version's outline, which is
	 * not the one on screen after a step that numbered the instances anew.
	 */
	const toPick = useRef<{
		stamp: string;
		choose: (nodes: Loaded["outline"]["nodes"]) => number[] | null;
	} | null>(null);

	/**
	 * A version of the place on screen, keeping what was open where it was
	 * written here. `changes` are those to the tree that made it from the one
	 * on screen: what is picked follows them, not its name (placeFollow.ts).
	 */
	const show = useCallback(
		(answer: Loaded, changes?: readonly TreeChangeMade[]) => {
			// Answered after another file came to the front: its history has it already.
			if (!live.current || !isVersionOf(answer.stamp, model)) return;
			if (
				stampRef.current !== null &&
				stampRef.current !== answer.stamp &&
				!writtenStamps.has(answer.stamp)
			) {
				setOpen(new Set());
				setShowAll(new Set());
				setSelection(NO_SELECTION);
				onInspect(null, false);
			}
			// A version written here keeps the tree as it was, renumbered.
			const previous = placeRef.current;
			let followed: ((index: number) => number | undefined) | null = null;
			if (previous && stampRef.current !== answer.stamp && writtenStamps.has(answer.stamp)) {
				const map =
					(changes && followTrees(previous.outline.nodes, changes)) ??
					renumber(previous.outline.nodes, answer.outline.nodes, renamedAt.get(answer.stamp));
				// And for what else holds rows of it: what the 3D view isolates.
				noteFollowed({
					before: previous.outline.nodes,
					after: answer.outline.nodes,
					to: map,
					made: rowsMade(changes ?? []),
				});
				const each = (set: ReadonlySet<number>) =>
					new Set([...set].map(map).filter((i): i is number => i !== undefined));
				setOpen(each);
				setShowAll(each);
				setSelection((was) => ({
					items: was.items.map(map).filter((i): i is number => i !== undefined),
					anchor: was.anchor === null ? null : (map(was.anchor) ?? null),
				}));
				const shown = inspectingRef.current;
				if (treeChanges.has(answer.stamp) && shown !== null) {
					const now = map(shown);
					onInspect(now === undefined ? null : targetIn(answer, now), false);
				}
				followed = map;
			}
			// A row held by its menu, the class picker or a drag: renumbered with
			// the rest, or let go where this version is not followed.
			if (stampRef.current !== answer.stamp) {
				const map = followed;
				setMenu((was) => carried(was, answer.stamp, map));
				setAdding((was) => carried(was, answer.stamp, map));
				setRenaming((was) => carried(was, answer.stamp, map));
				dragging.current = carried(dragging.current, answer.stamp, map);
			}
			// What an undo answered at this version picks, now that its rows are these.
			const wanted = toPick.current;
			if (wanted && (wanted.stamp === answer.stamp || stampRef.current !== answer.stamp)) {
				toPick.current = null;
				const items = wanted.stamp === answer.stamp ? wanted.choose(answer.outline.nodes) : null;
				if (items) pickRows(items, answer);
			}
			// A version written elsewhere leaves nothing here to undo.
			setHistory(historyKey(), seen(historyOf(historyKey()), answer.stamp));
			stampRef.current = answer.stamp;
			placeRef.current = answer;
			setPlace(answer);
			if (model === null) rememberOutline(answer.outline);
			showOutline(answer.outline);
			setProblem(null);
		},
		[onInspect, pickRows, model, historyKey],
	);

	/**
	 * Picks what a step answered at `stamp` changed (placeReselect.ts), by
	 * that version's numbers: at once where the rows on screen are numbered
	 * as it is, and otherwise when the tree shows it. False where nothing was
	 * picked yet. `choose` answers null to leave what is picked.
	 */
	const pickAfter = useCallback(
		(stamp: string, choose: (nodes: Loaded["outline"]["nodes"]) => number[] | null): boolean => {
			const now = placeRef.current;
			if (!now || !numberedAsAnswered(historyKey(), now.stamp)) {
				toPick.current = { stamp, choose };
				return false;
			}
			toPick.current = null;
			const items = choose(now.outline.nodes);
			if (items) pickRows(items, now);
			return items !== null;
		},
		[pickRows, historyKey],
	);

	/** Notes a reading put off while changes were on their way. */
	const skipped = useRef<(() => void) | null>(null);
	const load = useCallback(async () => {
		// Asked again for a change elsewhere in the project, as every compile
		// makes: the version on screen is sent, and kept where it still is.
		const held = placeRef.current;
		// Not while steps wait their turn (placeQueue.ts): each one's answer is
		// shown as it comes, and a reading between two of them may be of a
		// version the history has not been told of yet, which would empty it.
		// Made up for once they are answered: see `readOnceSettled`.
		const asked = placeQueueAsked(historyKey());
		if (held && placeQueueBusy(historyKey())) {
			skipped.current?.();
			return;
		}
		if (!held) setLoading(true);
		try {
			const answer = held
				? await api.placeIfChanged(held.stamp, held.outline, model)
				: await api.place(model);
			if (asked !== placeQueueAsked(historyKey())) {
				skipped.current?.();
				return;
			}
			if (answer.file === null) {
				setPlace(null);
				setProblem("The project has no place file.");
			} else if ("unchanged" in answer) {
				// Only asked so with a version held: see above.
				if (!held) return;
				const { unchanged: _same, ...rest } = answer;
				const now = { ...rest, outline: held.outline };
				// Only what may have moved beside the outline: which file writes each
				// script, Studio's lock, the edits waiting. The same, nothing is drawn again.
				if (
					held.studio !== now.studio ||
					held.unsaved !== now.unsaved ||
					held.diskChanged !== now.diskChanged ||
					JSON.stringify(held.scripts) !== JSON.stringify(now.scripts)
				) {
					show(now);
					// A graph was made of the script that Properties shows: it says whose it is.
					const shown = inspectingRef.current;
					if (shown !== null && held.scripts[shown] !== now.scripts[shown])
						onInspect(targetIn(now, shown), false);
				}
			} else show(answer);
		} catch (err) {
			// An unreadable place answers with an error, whose message names the file.
			setPlace(null);
			setProblem(errorMessage(err));
		} finally {
			setLoading(false);
		}
	}, [show, model, historyKey]);

	useEffect(() => {
		void load();
	}, [load, file, refreshKey, written]);

	// A reading put off is made once the changes are answered, and after any refusal.
	useEffect(() => {
		const again = readOnceSettled(historyKey, () => void load());
		skipped.current = again.missed;
		return () => {
			skipped.current = null;
			again.stop();
		};
	}, [load, historyKey]);

	// Not again for the place's own edits (`written`): they change instances,
	// never which services the Luau reaches.
	useEffect(() => {
		// A model file has no service to list.
		if (model !== null) return;
		api.placeServices().then(
			(answer) =>
				setUsed((was) =>
					was.size === answer.used.length && answer.used.every((name) => was.has(name))
						? was
						: new Set(answer.used),
				),
			() => setUsed(new Set()),
		);
	}, [model, refreshKey]);

	const nodes = place?.outline.nodes;
	const classes = place?.outline.classes;

	// Children of each node, and the roots, in the outline's order.
	const children = useMemo(() => {
		const map = new Map<number, number[]>();
		nodes?.forEach(([, , parent], i) => {
			const list = map.get(parent);
			if (list) list.push(i);
			else map.set(parent, [i]);
		});
		return map;
	}, [nodes]);

	const classOf = (i: number) => classes![nodes![i][0]];
	/** The Roswaal class the instance at `i` is shown as, which Insert… offers its own under. */
	const shownAt = (i: number) => (place ? roswaalShownAt(place.outline, i, roswaalOn) : undefined);
	const roswaalOn = useRoswaalObjects();

	const targetOf = useCallback((index: number): PlaceTarget => targetIn(place!, index), [place]);

	// Properties is out and showing something: an instance, or the place while
	// its view is in front. A single click then changes what it shows.
	const showing = inspecting !== null || placeOpen === true;

	// Picks an instance alone, and shows it in Properties when that is open or asked for.
	const pick = useCallback(
		(index: number, openPanel: boolean) => {
			setSelection({ items: [index], anchor: index });
			if (openPanel || showing) onInspect(targetOf(index), openPanel);
		},
		[showing, onInspect, targetOf],
	);

	// Opens every folder above these instances, so they can be seen.
	const showRows = useCallback(
		(indices: readonly number[]) => {
			if (nodes) openAbove(indices, nodes);
		},
		[nodes, openAbove],
	);

	// Picks an instance and opens every folder above it, so it can be seen.
	const reveal = useCallback(
		(index: number, openPanel = false) => {
			if (!nodes) return;
			pick(index, openPanel);
			showRows([index]);
		},
		[nodes, pick, showRows],
	);

	// Shift+click on an arrow: the instance and every descendant with children
	// open, or all of them shut, as Studio's Explorer does. Which, by the
	// instance clicked.
	const toggleDeep = (index: number) => {
		const all: number[] = [];
		const stack = [index];
		while (stack.length > 0) {
			const at = stack.pop()!;
			const kids = children.get(at);
			if (!kids || kids.length === 0) continue;
			all.push(at);
			stack.push(...kids);
		}
		setOpen((prev) => {
			const opening = !prev.has(index);
			const next = new Set(prev);
			for (const i of all) {
				if (opening) next.add(i);
				else next.delete(i);
			}
			return next;
		});
	};

	// A reference followed in Properties, or a pick in the view: shown here, and there.
	// Each request once, and a request made before the rows came -- the
	// panel opened after a pick in the view -- as soon as they do: it was
	// dropped, and DataModel opened at its top with nothing picked (the
	// author, on an iPad, 22 Dec 2026).
	const revealDone = useRef<typeof revealRequest>(null);
	useEffect(() => {
		if (!revealRequest || !nodes || revealDone.current === revealRequest) return;
		revealDone.current = revealRequest;
		const { index, open = true } = revealRequest;
		const many = revealRequest.selection?.filter((i) => i >= 0 && i < nodes.length);
		if (many && many.length > 1) {
			// The view's pick of many: each row picked, the last shown.
			const last = many[many.length - 1];
			setSelection({ items: many, anchor: last });
			showRows(many);
			onInspect(targetOf(last), false);
		} else if (index < 0) {
			setSelection(NO_SELECTION);
			onInspect(null, false);
		} else if (index < nodes.length) {
			reveal(index, open);
			if (!open) onInspect(targetOf(index), false);
		}
		// Only a new request, or the rows' first coming; `reveal` changes with every pick.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [revealRequest, !nodes]);

	// Keep the picked row in view when it was picked from somewhere else.
	useEffect(() => {
		if (selected === null) return;
		treeRef.current
			?.querySelector(`[data-index="${selected}"]`)
			?.scrollIntoView({ block: "nearest" });
	}, [selected, filter]);
	// Of many, the first instead: after the one above, which looks for the last.
	useEffect(() => {
		if (!firstRow) return;
		treeRef.current
			?.querySelector(`[data-index="${firstRow.index}"]`)
			?.scrollIntoView({ block: "nearest" });
	}, [firstRow]);

	// Picked while the tree was hidden (the Project panel at Files, or folded
	// away): nothing scrolled then, so the picked row is scrolled to as the
	// tree comes into sight (the author, 22 Dec 2026).
	const selectedRef = useRef(selected);
	selectedRef.current = selected;
	useEffect(() => {
		const tree = treeRef.current;
		if (!tree || typeof ResizeObserver === "undefined") return;
		let seen = tree.offsetHeight > 0;
		const watch = new ResizeObserver(() => {
			const now = tree.offsetHeight > 0;
			if (now && !seen && selectedRef.current !== null)
				tree
					.querySelector(`[data-index="${selectedRef.current}"]`)
					?.scrollIntoView({ block: "nearest" });
			seen = now;
		});
		watch.observe(tree);
		return () => watch.disconnect();
	}, [!nodes]);

	// Opened after something was picked elsewhere: what Properties shows is
	// picked here too, once the tree has its rows, as a pick in the view would.
	const loaded = !!nodes;
	// biome-ignore lint/correctness/useExhaustiveDependencies: only as the rows first come.
	useEffect(() => {
		if (!nodes || inspecting === null || inspecting >= nodes.length) return;
		if (selectionRef.current.items.length > 0) return;
		// A pick from the view, just taken as the rows came (above), comes first.
		if (revealRequest && revealDone.current === revealRequest) return;
		setSelection({ items: [inspecting], anchor: inspecting });
		showRows([inspecting]);
	}, [loaded]);

	const rows = useMemo(() => {
		if (!nodes) return [];
		const out: Row[] = [];
		const needle = filter.trim().toLowerCase();
		if (needle) {
			for (let i = model === null ? 0 : 1; i < nodes.length && out.length < MATCH_LIMIT; i++) {
				const [cls, name] = nodes[i];
				if (name.toLowerCase().includes(needle) || classes![cls].toLowerCase() === needle) {
					out.push({ kind: "node", index: i, depth: 0, match: true });
				}
			}
			if (out.length === MATCH_LIMIT)
				out.push({
					kind: "more",
					depth: 0,
					text: `First ${MATCH_LIMIT} shown. Narrow the filter to see the rest.`,
				});
			return out;
		}
		const add = (index: number, depth: number) => {
			out.push({ kind: "node", index, depth });
			if (!open.has(index)) return;
			const kids = children.get(index) ?? [];
			const shown = showAll.has(index) ? kids : kids.slice(0, CHILD_LIMIT);
			for (const kid of shown) add(kid, depth + 1);
			if (shown.length < kids.length) {
				out.push({
					kind: "more",
					depth: depth + 1,
					parent: index,
					text: `Show all ${kids.length}`,
				});
			}
		};
		// Under the DataModel row when there is one, as Studio's tree is under the game.
		const top = onOpenPlace ? 1 : 0;
		if (onOpenPlace) {
			out.push({ kind: "datamodel", depth: 0 });
			if (placeShut) return out;
		}
		if (model !== null) {
			// What the file has at its top, under the file: there is nothing else at the top of it.
			const kids = children.get(0) ?? [];
			const shown = showAll.has(0) ? kids : kids.slice(0, CHILD_LIMIT);
			for (const kid of shown) add(kid, top);
			if (shown.length < kids.length)
				out.push({ kind: "more", depth: top, parent: 0, text: `Show all ${kids.length}` });
			return out;
		}
		const roots = children.get(-1) ?? [];
		const listed = (i: number) =>
			(children.get(i)?.length ?? 0) > 0 ||
			used.has(classes?.[nodes[i][0]] ?? "") ||
			added.has(classes?.[nodes[i][0]] ?? "") ||
			revealed.has(i);
		for (const root of roots) if (listed(root)) add(root, top);
		if (roots.some((i) => !listed(i)))
			out.push({ kind: "addService", depth: top, text: "Add Service to Explorer" });
		return out;
	}, [
		nodes,
		classes,
		children,
		open,
		showAll,
		filter,
		placeShut,
		onOpenPlace,
		used,
		added,
		revealed,
		model,
	]);

	/** The services DataModel holds and does not list, for Add Service's picker. */
	const unlisted = useMemo(() => {
		if (!nodes || !classes || model !== null) return [];
		return serviceChoices(
			(children.get(-1) ?? [])
				.filter(
					(i) =>
						(children.get(i)?.length ?? 0) === 0 &&
						!used.has(classes[nodes[i][0]]) &&
						!added.has(classes[nodes[i][0]]) &&
						!revealed.has(i),
				)
				.map((i) => ({ className: classes[nodes[i][0]], name: nodes[i][1] })),
		);
	}, [nodes, classes, children, used, added, revealed, model]);

	/**
	 * What gives the place its mood, by its class: shown in Properties, and put
	 * in the place first where there is none. The first there is, as only that
	 * one is drawn.
	 */
	const showScene = (key: keyof typeof SCENE) => {
		if (!place || !nodes) return;
		const [cls, parent] = SCENE_CLASS[key];
		const find = (name: string) => {
			const hits = nodes.flatMap((_, i) => (classOf(i) === name || shownAt(i) === name ? [i] : []));
			return hits[0] ?? -1;
		};
		const there = find(cls);
		if (there >= 0) return reveal(there, true);
		const into = find(parent);
		if (into < 0) return setRefusal(`There is no ${parent} in this place to put ${cls} in.`);
		void begin().then((yes) => {
			if (yes) void addClass(place, into, cls);
		});
	};
	useOffers(() =>
		place && nodes && model === null
			? offersOf(
					SCENE,
					Object.fromEntries(
						(Object.keys(SCENE) as (keyof typeof SCENE)[]).map((key) => [
							key,
							{ run: () => showScene(key) },
						]),
					),
				)
			: {},
	);

	/** Lists a service from now on, in this project, in this browser. */
	const addService = useCallback(
		(className: string) => {
			const next = new Set(added).add(className);
			setAdded(next);
			writeAddedServices(file, next);
		},
		[added, file],
	);

	/**
	 * A click on a row, read by `clickMode` as Studio's Explorer reads it: alone,
	 * Ctrl or Cmd to add or take out, Shift for a run, or a tap with Add to
	 * selection on. Properties follows the last picked while it is open, and
	 * shows what they share with several.
	 */
	/** The last two rows pressed, the older first: see `opensRow`. */
	const pressed = useRef<[number | null, number | null]>([null, null]);
	const clickPick = (
		index: number,
		e: RowKeys,
		order: readonly number[] = rows.flatMap((r) => (r.kind === "node" ? [r.index] : [])),
	) => {
		// A reference being picked in Properties takes the row instead.
		if (offerRefPick([index])) return;
		const mode = clickMode(e, selectAdding.get());
		const row = rows.find((r) => r.kind === "node" && r.index === index);
		if (mode === "only") {
			if (row?.kind === "node" && row.match) reveal(index);
			else pick(index, false);
			return;
		}
		const next = clickRow(selection, index, mode, order);
		setSelection(next);
		const last = primaryOf(next);
		if (last !== null && showing) onInspect(targetOf(last), false);
	};

	/** A change to the tree written: the tree follows it, and shows what it made or moved. */
	const followChange = useCallback(
		(
			answer: Loaded & { index?: number },
			changes: readonly TreeChangeMade[],
			moved?: { from: string[]; to: string[] },
			/** It was done in another window, and what is picked here stays. */
			elsewhere = false,
		) => {
			writtenStamps.add(answer.stamp);
			treeChanges.add(answer.stamp);
			if (moved) renamedAt.set(answer.stamp, moved);
			show(answer, changes);
			const made = answer.index;
			if (made === undefined || elsewhere) return;
			if (moved) {
				const above: number[] = [];
				for (let p = answer.outline.nodes[made][2]; p !== -1; p = answer.outline.nodes[p][2])
					above.push(p);
				setOpen((prev) => new Set([...prev, ...above]));
				setSelection({ items: [made], anchor: made });
				return;
			}
			// Made here, added, duplicated or inserted from a file: picked as a
			// click picks it, in the tree and the view, and shown in Properties
			// whether or not it was showing something (the author, 22 Dec 2026).
			pickRows([made], answer);
			onInspect(targetIn(answer, made), false);
		},
		[show, pickRows, onInspect],
	);

	/** Whether a change may take its place in the queue: `from` another window, where that says so. */
	const mayGo = useCallback((from: Elsewhere | undefined): boolean => {
		const no = from?.check() ?? null;
		if (no !== null) from?.refused(no);
		else if (!from) setRefusal(null);
		return no === null;
	}, []);
	/** A change for another window that was not made: said there, and here where this one's own went with it. */
	const notDone = useCallback((from: Elsewhere, err: unknown): void => {
		from.refused(errorMessage(err));
		if (err instanceof PlaceRefusal && err.behind)
			showToast({
				title: "Something from the other window was not done",
				detail: refusalText(err),
				tone: "warn",
			});
	}, []);

	/**
	 * One change to the tree written, the tree following it and showing what
	 * it made or moved. Sent in its turn (placeQueue.ts) behind a value or an
	 * undo still on its way, where it was dropped before. Not sent where one
	 * of those may number the instances anew, since it names its own by the
	 * rows on screen: the note says so.
	 *
	 * `read` is the version `body`'s numbers were read from the rows of,
	 * however long ago: a dialog, the menu, the class picker or a drag may lie
	 * between, and a change answered meanwhile. Never the version on screen as
	 * this runs, which those numbers may not be of (placeRead.ts).
	 */
	const change = useCallback(
		async (
			body: PlaceInstanceChange,
			read: Loaded,
			moved?: { from: string[]; to: string[] },
			from?: Elsewhere,
		) => {
			if (!mayGo(from)) return;
			const label = changeLabel(body, read.outline.nodes);
			// What is sketched on a model goes and comes again with it.
			const by = body.kind === "model" ? `model ${++modelsPut}` : undefined;
			try {
				await queueTreeChange(historyKey(), read.stamp, async (against) => {
					const answer = await api.placeChange(against, body);
					return {
						stamp: answer.stamp,
						step: answer.undo
							? {
									kind: "instance",
									change: answer.undo,
									label,
									...(by ? { by } : {}),
								}
							: null,
						after: () => {
							if (by && answer.sketch) {
								const of = stampFile(answer.stamp);
								const root = api.projectRoot() ?? "";
								if ((sketchKeeper()?.take(root, of, answer.sketch, by) ?? 0) > 0)
									showToast({
										title: "It came with notes",
										detail: "They are in your sketch now.",
										icon: "sketch",
									});
							}
							followChange(answer, [madeBy(body, answer)], moved, from !== undefined);
							from?.did(answer.stamp, answer.index === undefined ? [] : [answer.index]);
							onChanged?.(answer.stamp);
							if (answer.leftOut?.length)
								showToast({
									title: "Some properties were left out",
									detail: `Roswaal does not read these kinds: ${answer.leftOut.join(", ")}.`,
									tone: "warn",
								});
						},
					};
				});
			} catch (err) {
				if (from) return notDone(from, err);
				setRefusal(
					err instanceof PlaceRefusal && err.reason !== "refused"
						? `${label} was not made. ${errorMessage(err)}`
						: refusalText(err),
				);
			}
		},
		[followChange, onChanged, historyKey, mayGo, notDone],
	);

	/**
	 * Undoes or redoes the last change to the place, from wherever it was
	 * made: what undoes it is sent as any change is, and what undoes that goes
	 * on the other stack. Each press is taken at once and sent in its turn
	 * (placeQueue.ts), so a press while another is on its way is not lost, and
	 * a drag undone moves in the 3D view before its answer.
	 */
	const step = useCallback(
		(which: Direction, whole = false, elsewhere = false) => {
			const key = historyKey();
			if (!placeRef.current || !stepWaits(key, which)) return;
			if (!editable) {
				showToast({ title: `Could not ${which}`, detail: TURN_ON, tone: "warn" });
				return;
			}
			setRefusal(null);
			// The parts a drag moved were picked as the view showed them moved.
			let pickedAhead = false;
			// Asked for in another window, which has picks of its own: these stay.
			const choose: typeof pickAfter = elsewhere ? () => true : pickAfter;
			queueStep(key, which, {
				whole,
				stamp: () => placeRef.current?.stamp ?? null,
				shown: (s) => {
					const now = placeRef.current;
					if (elsewhere || s.kind !== "instance" || !now || !numberedAsAnswered(key, now.stamp))
						return;
					const items = movedItems(s.change, now.outline.nodes, s.moved);
					if (!items) return;
					pickRows(items, now);
					pickedAhead = true;
				},
				sendAll: async (stamp, steps) => {
					const answer = await api.placeSteps(
						stamp,
						steps.map((s) =>
							s.kind === "property"
								? { index: s.index, property: s.property, raw: s.raw }
								: ((s as InstanceStep).change as Exclude<PlaceStepSent, { kind?: undefined }>),
						),
					);
					if (!answer) return null;
					const last = steps[steps.length - 1];
					const undo = answer.undos[steps.length - 1];
					return {
						stamp: answer.stamp,
						inverses: steps.map((s, i) => {
							const undo = answer.undos[i];
							if (undo.kind === undefined)
								return { ...(s as Extract<PlaceStep, { kind: "property" }>), ...undo };
							return inverseOf(s as InstanceStep, undo);
						}),
						after: () => {
							writtenStamps.add(answer.stamp);
							treeChanges.add(answer.stamp);
							choose(answer.stamp, (all) =>
								selectionAfterStep(
									last,
									last.kind === "property"
										? { instances: [last.index] }
										: { undo: undo as InstanceStep["change"] },
									all,
								),
							);
							onChanged?.(answer.stamp);
						},
					};
				},
				send: async (stamp, s) => {
					const now = placeRef.current;
					// Paths the tree follows its own state by, read before the change.
					const nodes = now && stamp === now.stamp ? now.outline.nodes : null;
					if (s.kind === "property") {
						const answer = await api.placeRestoreProperty(stamp, s.index, s.property, s.raw);
						return {
							stamp: answer.stamp,
							inverse: answer.undo ? { ...s, index: answer.instance.index, ...answer.undo } : null,
							after: () => {
								writtenStamps.add(answer.stamp);
								treeChanges.add(answer.stamp);
								if (s.property === "Name" && nodes)
									renamedAt.set(answer.stamp, {
										from: pathTo(nodes, s.index),
										to: answer.instance.path,
									});
								choose(answer.stamp, (all) =>
									selectionAfterStep(s, { instances: [answer.instance.index] }, all),
								);
								onChanged?.(answer.stamp);
							},
						};
					}
					if (s.kind === "group") {
						const instances: number[] = [];
						const done = await sendGroup(s, stamp, async (at, part) => {
							const answer = await api.placeRestoreProperty(
								at,
								part.index,
								part.property,
								part.raw,
							);
							writtenStamps.add(answer.stamp);
							treeChanges.add(answer.stamp);
							instances.push(answer.instance.index);
							return {
								stamp: answer.stamp,
								inverse: answer.undo
									? { ...part, index: answer.instance.index, ...answer.undo }
									: null,
							};
						});
						return {
							stamp: done.stamp,
							inverse: done.inverse,
							after: () => {
								choose(done.stamp, (all) => selectionAfterStep(s, { instances }, all));
								onChanged?.(done.stamp);
							},
						};
					}
					if (s.kind === "instances") {
						const made: TreeChangeMade[] = [];
						const done = await sendInstances(s, stamp, async (at, part) => {
							const answer = await api.placeChange(at, part.change);
							writtenStamps.add(answer.stamp);
							treeChanges.add(answer.stamp);
							made.push(madeBy(part.change, answer));
							return { answer, inverse: answer.undo ? inverseOf(part, answer.undo) : null };
						});
						const last = done.answers[done.answers.length - 1];
						return {
							stamp: done.stamp,
							inverse: done.inverse,
							after: () => {
								followChange(last, made, undefined, elsewhere);
								const instances = madeAfterAll(made);
								const picked = choose(done.stamp, (all) =>
									selectionAfterStep(s, { instances }, all),
								);
								if (!picked && s.steps.some((each) => each.change.kind === "delete"))
									setSelection(NO_SELECTION);
								onChanged?.(done.stamp);
							},
						};
					}
					const c = s.change;
					const was = nodes && c.kind === "move" ? pathTo(nodes, c.index) : null;
					const answer = await api.placeChange(stamp, c);
					return {
						stamp: answer.stamp,
						inverse: answer.undo ? inverseOf(s, answer.undo) : null,
						after: () => {
							followChange(
								answer,
								[madeBy(c, answer)],
								was && nodes && c.kind === "move"
									? { from: was, to: [...pathTo(nodes, c.parent), was[was.length - 1]] }
									: undefined,
								elsewhere,
							);
							// The tree is at the answer's version now: what the step changed
							// is picked by its numbers. A drag picked as it was shown is left
							// as it is, whatever was picked since.
							const picked =
								(pickedAhead && isMove(s)) ||
								choose(answer.stamp, (all) =>
									selectionAfterStep(s, { index: answer.index, undo: answer.undo }, all),
								);
							if (!picked && c.kind === "delete") setSelection(NO_SELECTION);
							onChanged?.(answer.stamp);
						},
					};
				},
				done: (s) =>
					showToast({ title: which === "undo" ? "Undo" : "Redo", detail: s.label, icon: which }),
				// Kept to try again, and what was asked after it let go, which the
				// notice says. Read again: a place changed elsewhere empties the history.
				failed: (err, behind) => {
					const detail = refusalText(new PlaceRefusal("refused", errorMessage(err), behind));
					setRefusal(detail);
					showToast({ title: `Could not ${which}`, detail, tone: "warn" });
					void load();
				},
				// Its step was gone by its turn: said, where the press did nothing.
				dropped: (behind) => {
					const detail = refusalText(
						new PlaceRefusal("refused", `Nothing was left to ${which}.`, behind),
					);
					setRefusal(detail);
					showToast({ title: `Could not ${which}`, detail, tone: "warn" });
					void load();
				},
			});
		},
		[editable, followChange, onChanged, load, pickAfter, pickRows, historyKey],
	);

	// Ctrl+Z and Ctrl+Y, or Cmd, while the place has the keys: see `placeHasKeys`.
	const showingPage = useShowing();
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			const which = undoKey(e);
			if (!which || !showingPage() || isTextEntry(e.target) || !placeHasKeys(e.target)) return;
			if (document.querySelector('[role$="dialog"]')) return;
			e.preventDefault();
			stepHere(which);
		};
		addEventListener("keydown", onKey);
		return () => removeEventListener("keydown", onKey);
	}, [showingPage]);

	// And from the viewport bar's Undo and Redo, where a touch screen has no keys.
	useEffect(() => {
		return setPlaceStepper({ project: historyKey, step });
	}, [step, historyKey]);

	/** Whether a change may begin: with editing off, it asks to turn it on. */
	const begin = useCallback(
		async () => Boolean(confirmEdit && (await confirmEdit(Boolean(place?.studio)))),
		[confirmEdit, place?.studio],
	);

	/**
	 * A name typed over in a row, written as Properties writes a Name: the
	 * same request through the same queue, so it is the one step to undo, and
	 * the tree and Properties follow the instance to where its name sorts it
	 * as they do an undo's. `from` is its path as `read` had it.
	 */
	const rename = useCallback(
		async (read: PlaceRead, from: readonly string[], name: string) => {
			setRefusal(null);
			try {
				await writeName(read, from, name, (answer) => onChanged?.(answer.stamp));
			} catch (err) {
				setRefusal(`${from[from.length - 1]} was not renamed. ${refusalText(err)}`);
			}
		},
		[onChanged],
	);

	/** Opens the field on a row, once the first change to the place has been agreed to. */
	const startRename = useCallback(
		async (read: PlaceRead) => {
			if (await begin()) setRenaming(read);
		},
		[editable, begin],
	);

	// Whether the rows have the keys: the last click or focus went to them.
	// They take no focus themselves, so there is none to ask.
	const inTree = useRef(false);
	// What Show Keys says of the rows, while the pointer is over them.
	const keysSaid = useRef<(ask: Ask) => Gesture[]>(() => []);
	keysSaid.current = (ask) => {
		const { items } = selection;
		const nodes = place?.outline.nodes;
		const last = items.at(-1);
		return treeGestures(
			{
				picked: items.length,
				renames: last !== undefined && nodes?.[last] !== undefined && nodes[last][2] !== -1,
				ungroups: place !== null && ungroups(place.outline, items),
				touch: matchMedia(TOUCH_SCREEN).matches,
				...placeNow(),
			},
			ask,
		);
	};
	useEffect(
		() =>
			offerKeySurface({
				element: () => treeRef.current,
				main: false,
				gestures: (ask) => keysSaid.current(ask),
			}),
		[],
	);
	useEffect(() => {
		const note = (e: Event) => {
			inTree.current = e.target instanceof Node && treeRef.current?.contains(e.target) === true;
		};
		addEventListener("pointerdown", note, true);
		addEventListener("focusin", note, true);
		return () => {
			removeEventListener("pointerdown", note, true);
			removeEventListener("focusin", note, true);
		};
	}, []);

	// Whether these rows can be seen, for a rename asked for in the 3D view.
	useEffect(
		() =>
			setTreeShown(() => {
				const box = treeRef.current?.getBoundingClientRect();
				return (
					box !== undefined &&
					box.width > 0 &&
					box.height > 0 &&
					box.right > 0 &&
					box.bottom > 0 &&
					box.left < innerWidth &&
					box.top < innerHeight
				);
			}),
		[],
	);

	// F2 renames the row picked, as Studio's Explorer does: see `renameKey`.
	// From the 3D view too, while the rows are on screen; else it is renamed
	// over the view (RenameOver.tsx).
	// The row and its version are the ones drawn together, never the version
	// last answered, which the row picked may not have been renumbered to yet.
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			const held = place;
			const row =
				held && selected !== null && held.outline.nodes[selected]
					? { topLevel: held.outline.nodes[selected][2] === -1 }
					: null;
			const where = {
				inTree: showingPage() && (inTree.current || (treeShown() && placeHasKeys(e.target))),
				typing: isTextEntry(e.target),
				dialog: document.querySelector('[role$="dialog"]') !== null,
				row,
			};
			if (!held || selected === null || !renameKey(e, where)) return;
			e.preventDefault();
			showRows([selected]);
			void startRename({ stamp: held.stamp, index: selected });
		};
		addEventListener("keydown", onKey);
		return () => removeEventListener("keydown", onKey);
	}, [place, selected, showingPage, startRename, showRows]);

	// Insert Object, as Studio's Ctrl+I (Cmd+I on a Mac): the editor hears the
	// key (insertObject.ts) and this opens Insert… under the row picked,
	// else the 3D view's pick, else Workspace. A press made before the place
	// was read here waits for it.
	// The 3D view's menu on empty space asks for Workspace, aimed where it was
	// opened, and its Add Part for a Part at once, without the picker. Its
	// menu for what is picked asks for the instance it was opened on.
	const insertNow = useRef<PlaceInserter>(() => false);
	insertNow.current = (picked, ask) => {
		const held = place;
		if (!held) return false;
		const all = held.outline.nodes;
		const given = picked !== null && all[picked] ? picked : null;
		const under = ask?.under ? placeUnder(ask.under, held) : undefined;
		if (under === null) return true;
		const parent =
			under ??
			insertParent(
				all,
				(i) => held.outline.classes[all[i][0]],
				ask?.workspace ? null : (selected ?? given),
			);
		if (parent === null) return true;
		// It asks to turn editing on itself.
		if (ask?.className) {
			void addClass(held, parent, ask.className, ask.aim);
			return true;
		}
		const open = () => {
			addAim.current = ask?.aim;
			setAdding({ stamp: held.stamp, index: parent });
		};
		if (editable) open();
		else
			void begin().then((yes) => {
				if (yes) open();
			});
		return true;
	};
	useEffect(() => setPlaceInserter((picked, ask) => insertNow.current(picked, ask)), []);
	useEffect(() => {
		if (!place) return;
		const waiting = takePendingInsert();
		if (waiting) insertNow.current(waiting.picked, waiting.ask);
	}, [place]);
	/** Where the picker open now puts a part or a Model: on what this ray met, or in front of the camera. */
	const addAim = useRef<InsertAim | undefined>(undefined);
	/**
	 * The instance the 3D view's menu was opened on, in `held`: null where the
	 * place changed while the menu was open, which says so.
	 */
	const placeUnder = (under: InsertUnder, held: Loaded): number | null => {
		const index = parentUnder(under, held.stamp, held.outline.nodes.length);
		if (index !== "changed") return index;
		showToast({
			title: model === null ? "The place changed" : "The file changed",
			detail: "It was changed while the menu was open. Pick it again.",
			tone: "warn",
		});
		return null;
	};
	/** Where a part or a Model of a size goes, `aim` or not: see `placeInFront`. */
	const inFront = (aim?: InsertAim) => {
		const spot = props.placeInFront;
		return spot && ((size: readonly number[]) => spot(size, aim));
	};
	/**
	 * A new `className` in the instance at `parent`: a part or a Model in front
	 * of the camera while the place's 3D view is open (insertObject.ts), or on
	 * what `aim` meets; otherwise where a fresh one is.
	 */
	const addClass = async (
		read: Loaded,
		parent: number,
		className: string,
		aim?: InsertAim,
		from?: Elsewhere & { spot: (size: readonly number[]) => Promise<number[] | null> },
	) => {
		const at = await spotFor(className, from ? from.spot : inFront(aim));
		const added = numberedChange(
			addChange(parent, className, classOf(parent), roswaalOn, shownAt(parent), at),
			readPreferences().numberRepeatedNames,
		);
		// Another window's hand has been let in to edit already.
		if (from) return change(added, read, undefined, from);
		if (await begin()) await change(added, read);
	};

	/** Models put in the instance at `index`, one after another, each a step to undo. */
	const insertModels = useCallback(
		async (files: readonly File[], index: number, aim?: InsertAim) => {
			if (files.length === 0 || !placeRef.current) return;
			const into = pathTo(placeRef.current.outline.nodes, index);
			if (!(await begin())) return;
			for (const file of files) {
				const data = new Uint8Array(await file.arrayBuffer());
				// Read again for each: the one before numbered the instances anew.
				const now: Loaded | null = placeRef.current;
				const parent = now ? indexAt(now.outline.nodes, into) : null;
				if (!now || parent === null) return;
				// In Workspace, in front of the 3D view's camera as a new part is;
				// anywhere else, where the file has it.
				const spot = props.placeInFront;
				const at =
					model !== null || into[0] === "Workspace"
						? await modelSpot(data, file.name, spot && ((size) => spot(size, aim)))
						: null;
				await change(
					{
						kind: "model",
						index: parent,
						fileName: file.name,
						data,
						...(at ? { at } : {}),
						// With nobody to take them they stay in the model, for the view to find.
						...(sketchKeeper() ? { notes: true } : {}),
					},
					now,
				);
				// The next is read from the rows this one makes, once they are drawn.
				for (let i = 0; i < 50 && placeRef.current === now; i++)
					await new Promise((r) => setTimeout(r, 40));
			}
		},
		[editable, begin, change, props.placeInFront, model],
	);
	/**
	 * Dropped on the 3D view, or picked from its menus' Insert model… (`aim`):
	 * into Workspace, or into the instance the menu for what is picked was
	 * opened on (`under`).
	 */
	const takeModels = useRef<(files: File[], aim?: InsertAim, under?: InsertUnder) => boolean>(
		() => false,
	);
	takeModels.current = (files, aim, under) => {
		if (!nodes || !place) return false;
		const into = under ? placeUnder(under, place) : insertParent(nodes, classOf, null);
		if (into === null) return Boolean(under);
		void insertModels(files, into, aim);
		return true;
	};
	useEffect(() => setModelTaker((files, aim, under) => takeModels.current(files, aim, under)), []);
	useEffect(() => {
		if (!place) return;
		const waiting = takePendingModels();
		if (waiting) takeModels.current(waiting.files, waiting.aim, waiting.under);
	}, [place]);
	/** Where Insert model…'s picker puts what is picked. */
	const modelInput = useRef<HTMLInputElement>(null);
	const modelInto = useRef<number | null>(null);

	/**
	 * Several changes to the tree, sent one after another and kept as one
	 * step to undo, `label` its notice: what deletes several instances at
	 * once (placeDelete.ts). One refused part-way keeps what was made before
	 * it, still one step to undo, and says so.
	 */
	const changeMany = useCallback(
		async (
			bodies: readonly PlaceInstanceChange[],
			read: Loaded,
			label: string,
			from?: Elsewhere,
		) => {
			if (!mayGo(from)) return;
			try {
				await queueTreeChange(historyKey(), read.stamp, async (against) => {
					const made: TreeChangeMade[] = [];
					const sent = await sendInOrder(
						bodies,
						against,
						async (at, body) => {
							const answer = await api.placeChange(at, body);
							writtenStamps.add(answer.stamp);
							treeChanges.add(answer.stamp);
							made.push(madeBy(body, answer));
							return answer;
						},
						(body) => changeLabel(body, read.outline.nodes),
						label,
					);
					return {
						stamp: sent.stamp,
						step: sent.step,
						after: () => {
							followChange(sent.last, made, undefined, from !== undefined);
							from?.did(sent.stamp, []);
							onChanged?.(sent.stamp);
							if (!sent.failed) return;
							const title = `Only ${sent.made} of ${bodies.length} were deleted`;
							const detail = refusalText(sent.failed);
							if (from) from.refused(`${title}. ${detail}`);
							else showToast({ title, detail, tone: "warn" });
						},
					};
				});
			} catch (err) {
				if (from) return notDone(from, err);
				setRefusal(
					err instanceof PlaceRefusal && err.reason !== "refused"
						? `${label} was not made. ${errorMessage(err)}`
						: refusalText(err),
				);
			}
		},
		[followChange, onChanged, historyKey, mayGo, notDone],
	);

	/**
	 * The instances at `indexes` deleted, once asked (placeDelete.ts): the one
	 * change, or several kept as one step to undo. One inside another goes
	 * with it, and a service stays. `stamp` is the version the numbers were
	 * read in: another, and nothing is asked.
	 */
	const remove = useCallback(
		async (indexes: readonly number[], stamp: string) => {
			if (!nodes || !place || place.stamp !== stamp || !ask) return;
			const plan = deletePlan(
				nodes,
				(i) => place.outline.classes[nodes[i][0]],
				place.scripts,
				indexes,
			);
			if (!plan) return;
			await deleteInstances(plan, file, {
				begin,
				ask,
				one: (body) => change(body, place),
				many: (bodies, label) => changeMany(bodies, place, label),
				confirm: props.askBeforeDelete === true,
			});
		},
		[nodes, place, ask, begin, file, change, changeMany, props.askBeforeDelete],
	);

	/**
	 * The instances at `indexes` duplicated, once editing is on, as one step to
	 * undo, and the copies picked: above them, or with `inPlace` exactly where
	 * they are (placeDuplicate.ts).
	 */
	const duplicate = async (
		indexes: readonly number[],
		read: Loaded,
		inPlace: boolean,
		from?: Elsewhere & { step: number },
	) => {
		const { nodes, classes } = read.outline;
		const tops = duplicateTops(nodes, (i) => classes[nodes[i][0]], indexes);
		if (tops.length === 0) return from?.refused("Nothing there can be duplicated.");
		if (!from && !(await begin())) return;
		if (!mayGo(from)) return;
		const label = duplicateLabel(tops.map((i) => nodes[i][1]));
		const above = inPlace ? null : from ? { step: from.step } : (props.copyAbove?.() ?? ABOVE);
		try {
			await queueTreeChange(historyKey(), read.stamp, async (against) => {
				const sent = await sendCopies(nodes, tops, above, against, async (at, body) => {
					const answer = await api.placeChange(
						at,
						numberedChange(body, readPreferences().numberRepeatedNames),
					);
					writtenStamps.add(answer.stamp);
					treeChanges.add(answer.stamp);
					return answer;
				});
				return {
					stamp: sent.stamp,
					step: sent.step,
					after: () => {
						show(sent.last, sent.changes);
						if (from) from.did(sent.stamp, sent.copies);
						else {
							pickRows(sent.copies, sent.last);
							const last = sent.copies.at(-1);
							if (last !== undefined) onInspect(targetIn(sent.last, last), false);
						}
						onChanged?.(sent.stamp);
						if (!sent.failed) return;
						const title = `Only ${sent.changes.length} of ${tops.length} were duplicated`;
						const detail = refusalText(sent.failed);
						if (from) from.refused(`${title}. ${detail}`);
						else showToast({ title, detail, tone: "warn" });
					},
				};
			});
		} catch (err) {
			if (from) return notDone(from, err);
			setRefusal(
				err instanceof PlaceRefusal && err.reason !== "refused"
					? `${label} was not made. ${errorMessage(err)}`
					: refusalText(err),
			);
		}
	};

	/**
	 * A tiling made, once editing is on, as one change and one step to undo:
	 * the Folder it is in is picked (placeTile.ts). Answers whether it was.
	 */
	const tile = async (made: TileMade, read: Loaded): Promise<boolean> => {
		if (!(await begin())) return false;
		setRefusal(null);
		const label = tileLabel(made.name);
		const body = tileChange(made);
		try {
			await queueTreeChange(historyKey(), read.stamp, async (against) => {
				const answer = await api.placeChange(against, body);
				return {
					stamp: answer.stamp,
					step: groupStep(answer.undo, made.items, answer, label),
					after: () => {
						followChange(answer, [madeBy(body, answer)]);
						onChanged?.(answer.stamp);
					},
				};
			});
			return true;
		} catch (err) {
			// Said over the view, which is where it was asked for.
			showToast({ title: "Nothing was tiled", detail: refusalText(err), tone: "warn" });
			return false;
		}
	};

	/**
	 * Shapes drawn in the 3D view made, or made again in place of others, once
	 * editing is on: one step to undo however many there are, their Models picked
	 * (placeShapes.ts). Answers whether it was.
	 */
	const makeShapes = async (made: ShapesMake, read: Loaded): Promise<boolean> => {
		if (!(await begin())) return false;
		setRefusal(null);
		try {
			await queueTreeChange(historyKey(), read.stamp, async (against) => {
				const changes: TreeChangeMade[] = [];
				const place = { stamp: against, outline: read.outline };
				const { answer, step, picked, lost } = await sendShapes(made, place, (body, one) => {
					writtenStamps.add(one.stamp);
					treeChanges.add(one.stamp);
					changes.push(madeBy(body, one));
				});
				return {
					stamp: answer.stamp,
					step,
					after: () => {
						show(answer, changes);
						pickRows(picked, answer);
						const last = picked.at(-1);
						if (last !== undefined) onInspect(targetIn(answer, last), false);
						onChanged?.(answer.stamp);
						if (lost.length)
							showToast({
								title:
									lost.length === 1
										? "1 thing lost its spot"
										: `${lost.length} things lost their spot`,
								detail: `Now at the nearest one: ${lost
									.slice(0, 4)
									.map((i) => answer.outline.nodes[i]?.[1])
									.join(", ")}${lost.length > 4 ? "…" : ""}.`,
								tone: "warn",
							});
					},
				};
			});
			return true;
		} catch (err) {
			// Said over the view, where they were drawn.
			showToast({ title: "Nothing was made", detail: refusalText(err), tone: "warn" });
			return false;
		}
	};

	/** The shape the Model at `index` was made from forgotten, its parts left: an attribute taken off it. */
	const forgetShape = async (index: number, read: Loaded): Promise<boolean> => {
		if (!(await begin())) return false;
		setRefusal(null);
		const name = read.outline.nodes[index][1];
		try {
			await queueChange(historyKey(), {
				at: read.stamp,
				send: async (against) => {
					const answer = await api.placeAttribute(against, index, FORGET);
					writtenStamps.add(answer.stamp);
					return {
						stamp: answer.stamp,
						step: answer.undo
							? { kind: "property", index, ...answer.undo, label: `Forget ${name}’s shape` }
							: null,
						after: () => onChanged?.(answer.stamp),
					};
				},
			});
			return true;
		} catch (err) {
			showToast({ title: "The shape was not forgotten", detail: refusalText(err), tone: "warn" });
			return false;
		}
	};

	/**
	 * What is in, or above, `items` picked in their place, from Hierarchy in
	 * either menu (hierarchySelect.ts). Nothing is changed, so nothing is
	 * asked, and there is no step to undo.
	 */
	const selectFrom = (action: HierarchyAction, items: readonly number[], read: Loaded) => {
		const found = hierarchyPick(read.outline.nodes, items, action).filter(
			(i) => !isFileRow(read.outline, i),
		);
		const last = found.at(-1);
		if (last === undefined) return;
		setSelection({ items: found, anchor: last });
		openAbove(found, read.outline.nodes, true);
		if (showing) onInspect(targetIn(read, last), false);
	};

	/**
	 * What is picked put in a new Model or Folder, or let out of the ones
	 * picked, once editing is on: one change and one step to undo
	 * (placeGroup.ts). `fromView`: DataModel may be shut, so a refusal is
	 * said over the page too.
	 */
	const group = async (
		action: GroupAction,
		indexes: readonly number[],
		read: Loaded,
		fromView = false,
	) => {
		if (indexes.length === 0 || !(await begin())) return;
		setRefusal(null);
		const body = groupChange(action, indexes);
		const label = changeLabel(body, read.outline.nodes);
		try {
			await queueTreeChange(historyKey(), read.stamp, async (against) => {
				const answer = await api.placeChange(
					against,
					numberedChange(body, readPreferences().numberRepeatedNames),
				);
				writtenStamps.add(answer.stamp);
				treeChanges.add(answer.stamp);
				return {
					stamp: answer.stamp,
					step: groupStep(answer.undo, indexes, answer, label),
					after: () => {
						show(answer, [madeBy(body, answer)]);
						const picked = pickedAfter(answer);
						pickRows(picked, answer);
						const last = picked.at(-1);
						if (last !== undefined) onInspect(targetIn(answer, last), false);
						onChanged?.(answer.stamp);
					},
				};
			});
		} catch (err) {
			const detail =
				err instanceof PlaceRefusal && err.reason !== "refused"
					? errorMessage(err)
					: refusalText(err);
			const title = action === "ungroup" ? "Nothing was ungrouped" : "Nothing was grouped";
			setRefusal(`${title}. ${detail}`);
			if (fromView) showToast({ title, detail, tone: "warn" });
		}
	};

	// Delete, Duplicate, the Groups and Properties asked for from the 3D view (placeActions.ts),
	// by the numbers of the version it drew. Read at its request, as Insert
	// Object's is; a request made before the place was read here waits for it.
	const actNow = useRef<PlaceActor>(() => false);
	actNow.current = (request) => {
		const held = place;
		if (!held) return false;
		if (request.stamp !== held.stamp) {
			showToast({
				title: model === null ? "The place changed" : "The file changed",
				detail: "It was changed while the menu was open. Pick it again.",
				tone: "warn",
			});
			request.done?.(false);
			return true;
		}
		if (request.action === "shapes") {
			const made = request.shapes && makeShapes(request.shapes, held);
			void made?.then((was) => request.done?.(was));
			return true;
		}
		const items = request.indexes.filter(
			(i) => held.outline.nodes[i] !== undefined && !isFileRow(held.outline, i),
		);
		if (items.length === 0) {
			request.done?.(false);
			return true;
		}
		if (request.action === "delete") {
			void remove(items, held.stamp);
			return true;
		}
		if (request.action === "rename") {
			const last = items[items.length - 1];
			if (renameProblem(held.outline.nodes[last][2] === -1)) return true;
			setSelection({ items, anchor: last });
			showRows([last]);
			void startRename({ stamp: held.stamp, index: last });
			return true;
		}
		if (request.action === "tile") {
			if (request.tile) void tile(request.tile, held).then((made) => request.done?.(made));
			return true;
		}
		if (request.action === "forgetShape") {
			void forgetShape(items[0], held).then((was) => request.done?.(was));
			return true;
		}
		if (request.action === "duplicate" || request.action === "duplicateInPlace") {
			void duplicate(items, held, request.action === "duplicateInPlace");
			return true;
		}
		if (isHierarchyAction(request.action)) {
			selectFrom(request.action, items, held);
			return true;
		}
		if (request.action !== "properties") {
			void group(request.action, items, held, true);
			return true;
		}
		// Properties: what is picked stays picked, the last shown, and the panel brought out.
		const last = items[items.length - 1];
		setSelection({ items, anchor: last });
		showRows(items);
		onInspect(targetIn(held, last), true);
		return true;
	};
	useEffect(() => setPlaceActor((request) => actNow.current(request)), []);

	// The same three for a hand in another window (placeElsewhere.ts), by the
	// numbers of the version that drew: this tree's own where nothing between
	// the two numbered the instances anew, and else not yet, or not at all.
	const workNow = useRef<TreeWorker>(async () => ({ ok: false, behind: true }));
	workNow.current = async (asked) => {
		const held = place;
		const key = historyKey();
		const same =
			held &&
			(held.stamp === asked.stamp ||
				(numberedAsAnswered(key, held.stamp) && numberedAsAnswered(key, asked.stamp)));
		if (!held || !same) return { ok: false, behind: true };
		const { nodes, classes } = held.outline;
		const is = (i: number) => classes[nodes[i][0]];
		const { check } = asked;
		if (asked.kind === "insert") {
			const parent = insertParent(nodes, is, asked.parent);
			if (parent === null) return { ok: false, why: "There is no Workspace to put it in." };
			const { className, spot } = asked;
			return answered(check, (from) =>
				addClass(held, parent, className, undefined, { ...from, spot }),
			);
		}
		const items = asked.items.filter((i) => nodes[i] && !isFileRow(held.outline, i));
		if (asked.kind === "duplicate") {
			const { step } = asked;
			return answered(check, (from) =>
				duplicate(items, held, step === null, { ...from, step: step ?? 0 }),
			);
		}
		const plan = deletePlan(nodes, is, held.scripts, items);
		if (!plan) return { ok: false, why: "Nothing there can be deleted." };
		const asks = props.askBeforeDelete === true || plan.owners.length > 0;
		if (asks && !asked.agreed) return { ok: false, asks: deleteQuestion(plan, file) };
		return answered(check, (from) =>
			plan.bodies.length === 1
				? change(plan.bodies[0], held, undefined, from)
				: changeMany(plan.bodies, held, deleteLabel(plan), from),
		);
	};
	useEffect(() => setTreeWorker((asked) => workNow.current(asked)), []);
	useEffect(() => {
		if (!place) return;
		const waiting = takePendingTreeAction();
		if (waiting) actNow.current(waiting);
	}, [place]);

	// Delete, or Backspace on a Mac, deletes every row picked, as the menus'
	// Delete does: see `deleteKey`. While the rows have the keys, or the 3D
	// view is in front; the rows and version are the ones drawn together.
	const deleteNow = useRef<(e: KeyboardEvent) => void>(() => undefined);
	deleteNow.current = (e) => {
		const held = place;
		const where = {
			keys: showingPage() && (inTree.current || placeHasKeys(e.target)),
			typing: isTextEntry(e.target),
			dialog: document.querySelector('[role$="dialog"]') !== null,
			picked: selection.items.length > 0,
		};
		if (!held || !deleteKey(e, where, isMac())) return;
		e.preventDefault();
		void remove(selection.items, held.stamp);
	};
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => deleteNow.current(e);
		addEventListener("keydown", onKey);
		return () => removeEventListener("keydown", onKey);
	}, []);

	// Duplicate, Group, Group as Folder and Ungroup, by Studio's keys: see `pickedKey`.
	const groupNow = useRef<(e: KeyboardEvent) => void>(() => undefined);
	groupNow.current = (e) => {
		const held = place;
		const action = pickedKey(e, {
			keys: showingPage() && (inTree.current || placeHasKeys(e.target)),
			typing: isTextEntry(e.target),
			dialog: document.querySelector('[role$="dialog"]') !== null,
			picked: selection.items.length > 0,
		});
		if (!held || !action) return;
		e.preventDefault();
		if (e.repeat) return;
		if (action === "duplicate") void duplicate(selection.items, held, false);
		else void group(action, selection.items, held, true);
	};
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => groupNow.current(e);
		addEventListener("keydown", onKey);
		return () => removeEventListener("keydown", onKey);
	}, []);

	/** Whether the instance at `from` can be dropped into the one at `to`. */
	const canDrop = (from: number, to: number) => {
		if (!nodes || nodes[from][2] === to) return false;
		for (let p = to; p !== -1; p = nodes[p][2]) if (p === from) return false;
		return !parentProblem(classOf(from), classOf(to));
	};

	if (!place) {
		return (
			<div className="place-browser">
				<p className="place-note">{loading ? `Reading ${file}…` : problem}</p>
			</div>
		);
	}

	/** What a row takes: a model file dragged in from the computer, or another row, put in the instance at `i`. */
	const dropsInto = (i: number) => ({
		onDragOver: (e: React.DragEvent) => {
			if (carriesFiles(e.dataTransfer)) {
				e.preventDefault();
				e.dataTransfer.dropEffect = "copy";
				setDropAt(i);
				return;
			}
			const from = dragging.current;
			if (from === null || from.stamp !== place.stamp || !canDrop(from.index, i)) return;
			e.preventDefault();
			e.dataTransfer.dropEffect = "move";
			setDropAt(i);
		},
		onDragLeave: () => setDropAt((at) => (at === i ? null : at)),
		onDrop: (e: React.DragEvent) => {
			const held = dragging.current;
			setDropAt(null);
			if (carriesFiles(e.dataTransfer)) {
				e.preventDefault();
				void insertModels(modelsAmong(e.dataTransfer.files), i);
				return;
			}
			// Both rows as this version numbers them: the one dragged is
			// followed here by `show`, or the drag is let go.
			if (held === null || held.stamp !== place.stamp || !canDrop(held.index, i)) return;
			e.preventDefault();
			dragging.current = null;
			const from = held.index;
			const was = pathTo(nodes!, from);
			const to = [...pathTo(nodes!, i), was[was.length - 1]];
			void (async () => {
				if (!(await begin())) return;
				await change({ kind: "move", index: from, parent: i }, place, { from: was, to });
			})();
		},
	});
	const openRowMenu = (i: number) => (e: React.MouseEvent) => {
		e.preventDefault();
		// A row already picked keeps the rest picked with it; a file's own is never picked.
		if (!chosen.has(i) && !isFileRow(place.outline, i)) pick(i, false);
		setMenu({ at: { x: e.clientX, y: e.clientY }, stamp: place.stamp, index: i });
	};

	return (
		<div className="place-browser">
			<div className="place-browser-head">
				<input
					className="tb place-filter"
					type="search"
					placeholder="Filter by name or class"
					value={filter}
					spellCheck={false}
					onChange={(e) => setFilter(e.target.value)}
				/>
				{/* Ctrl for a finger, the graph's own toggle: a tap adds a row or takes it out. */}
				<button
					type="button"
					className={cx("tb icon-only place-add-select", addingRows && "on")}
					title={`Add to selection: a tap adds a row to what is picked, or takes it out${keyboardHere() ? ", as Ctrl does" : ""}`}
					aria-label="Add to selection"
					aria-pressed={addingRows}
					onClick={() => selectAdding.set(!addingRows)}
				>
					<Icon name="selectAdd" size={15} />
				</button>
				<button
					className="tb icon-only"
					title={`Read ${file} again`}
					disabled={loading}
					onClick={() => void load()}
				>
					<Icon name="refresh" size={15} />
				</button>
			</div>

			<div className="tree place-tree" ref={treeRef} role="tree" aria-multiselectable>
				{rows.map((row, n) => {
					if (row.kind === "datamodel") {
						// The place itself: a click opens its view, and Properties
						// describes it while nothing in it is picked.
						const openPlace = () => {
							props.onLeaveBeside?.();
							setSelection(NO_SELECTION);
							onInspect(null, false);
							onOpenPlace?.();
						};
						// A model file's own row stands for what holds its instances: what
						// is dropped on it, or added from its menu, goes at the file's top.
						const holds = model === null ? {} : { ...dropsInto(0), onContextMenu: openRowMenu(0) };
						return (
							<div
								key="datamodel"
								role="treeitem"
								aria-expanded={!placeShut}
								aria-selected={placeOpen && selected === null}
								className={cx(
									"tree-row place-row place-datamodel",
									placeOpen && selected === null && "selected",
									placeOpen && "open-doc",
									model !== null && dropAt === 0 && "drop-target",
								)}
								style={depthStyle(0)}
								title={
									model === null
										? `${file} (DataModel). Click to see the place in 3D.`
										: `${file}. What is in the file is under it.`
								}
								{...holds}
								onClick={openPlace}
							>
								<span
									className="place-twist"
									onClick={(e) => {
										e.stopPropagation();
										setPlaceShut((was) => !was);
									}}
								>
									<Icon name="chevron" size={14} className="twist" rotate={placeShut ? -90 : 0} />
								</span>
								<Icon
									name={model === null ? "build" : "instance"}
									size={15}
									className="kind tree-folder-place"
								/>
								<span className="label">{file.split("/").pop()}</span>
								{unsaved && <span className="tree-dirty" title="Changes not saved yet" />}
								<span className="place-class">{model === null ? "DataModel" : "Model file"}</span>
								{model !== null && selected === null && (
									<button
										type="button"
										className="tb icon-only place-more-button"
										title="Add an instance, or insert a model"
										aria-label={`More for ${file}`}
										onClick={(e) => {
											e.stopPropagation();
											setMenu({
												at: { element: e.currentTarget, align: "end" },
												stamp: place.stamp,
												index: 0,
											});
										}}
									>
										<Icon name="more" size={14} />
									</button>
								)}
							</div>
						);
					}
					if (row.kind !== "node") {
						return (
							<div
								key={`more-${n}`}
								className="tree-row place-more"
								style={{ ...depthStyle(row.depth), paddingLeft: 6 + row.depth * INDENT + 20 }}
								onClick={() => {
									if (row.kind === "addService") setPickingService(true);
									else if (row.parent !== undefined) setShowAll((s) => new Set(s).add(row.parent!));
								}}
							>
								<span className="label">{row.text}</span>
							</div>
						);
					}
					const i = row.index;
					const [, name, parent] = nodes![i];
					const cls = classOf(i);
					// A Roswaal object is shown by its own class; it is dragged as the Folder it is.
					const roswaal = roswaalShownAt(place.outline, i, roswaalOn);
					const kind = roswaal ?? (isShape(place.outline, i) ? SHAPE_CLASS : cls);
					const kids = children.get(i)?.length ?? 0;
					const isOpen = open.has(i);
					const typing =
						renaming !== null && renaming.stamp === place.stamp && renaming.index === i;
					return (
						<div
							key={i}
							data-index={i}
							role="treeitem"
							aria-selected={chosen.has(i)}
							aria-expanded={kids && !row.match ? isOpen : undefined}
							className={cx(
								"tree-row place-row",
								chosen.has(i) && "selected",
								inspecting === i && "open-doc",
								dropAt === i && "drop-target",
								refPick && !refPick.accepts(i) && "place-row-unpickable",
							)}
							style={depthStyle(row.depth)}
							title={`${row.match ? pathTo(nodes!, i).join(".") : name} (${kind}). Double-click for its properties; ${
								model === null
									? `drag onto a graph for an Instance node${editable ? ", or onto another instance to move it there" : ""}`
									: "drag onto another instance to move it there"
							}.`}
							// Not while its name is typed over: a drag there selects text.
							draggable={!typing}
							onDragStart={(e) => {
								// Nothing in a model file is anywhere a script could reach.
								if (model === null) dragOut(e, { path: pathTo(nodes!, i), className: cls });
								// Onto a reference in Properties, editable or not: it asks then.
								e.dataTransfer.setData(PLACE_REF, String(i));
								if (!editable || targetProblem(cls, parent === -1)) return;
								// Copy for a graph, move for the tree: the drop picks which.
								e.dataTransfer.setData(PLACE_MOVE, String(i));
								e.dataTransfer.effectAllowed = "copyMove";
								dragging.current = { stamp: place.stamp, index: i };
							}}
							onDragEnd={() => {
								dragging.current = null;
								setDropAt(null);
							}}
							{...dropsInto(i)}
							onContextMenu={openRowMenu(i)}
							onClick={(e) => {
								pressed.current = [pressed.current[1], i];
								clickPick(i, e);
							}}
							onDoubleClick={(e) => {
								const adding = addingRows || e.ctrlKey || e.metaKey || e.shiftKey;
								if (!opensRow(i, pressed.current, adding)) return;
								if (isScriptClass(cls) && props.onOpenScript)
									return props.onOpenScript(targetOf(i));
								if (row.match) reveal(i, true);
								else pick(i, true);
							}}
						>
							{kids && !row.match ? (
								<span
									className="place-twist"
									title={
										keyboardHere() ? "Shift+click to open or close everything inside" : undefined
									}
									onClick={(e) => {
										e.stopPropagation();
										if (e.shiftKey) toggleDeep(i);
										else toggle(setOpen, i);
									}}
									onDoubleClick={(e) => e.stopPropagation()}
								>
									<Icon name="chevron" size={14} className="twist" rotate={isOpen ? 0 : -90} />
								</span>
							) : (
								<span className="place-twist" />
							)}
							{roswaal ? (
								<RoswaalIcon of={roswaal} />
							) : (
								<ClassIcon className={cls} service={parent === -1} open={isOpen} />
							)}
							{typing ? (
								<RenameField
									name={name}
									onDone={(typed) => {
										setRenaming(null);
										const to = typed === null ? undefined : renamedTo(name, typed);
										if (to !== undefined)
											void rename({ stamp: place.stamp, index: i }, pathTo(nodes!, i), to);
									}}
								/>
							) : (
								<span className="label">{name}</span>
							)}
							{row.match && parent !== -1 && !isFileRow(place.outline, parent) && (
								<span className="place-where">{nodes![parent][1]}</span>
							)}
							<span className="place-class">{kind}</span>
							{selected === i && (
								<button
									type="button"
									className="tb icon-only place-more-button"
									title="Add a child, insert or save a model, isolate, copy as JSON, rename, duplicate, group, delete"
									aria-label={`More for ${name}`}
									onClick={(e) => {
										e.stopPropagation();
										setMenu({
											at: { element: e.currentTarget, align: "end" },
											stamp: place.stamp,
											index: i,
										});
									}}
									onDoubleClick={(e) => e.stopPropagation()}
								>
									<Icon name="more" size={14} />
								</button>
							)}
						</div>
					);
				})}
				{!behind &&
					props.beside?.({
						filter,
						stamp: place.stamp,
						outline: place.outline,
						chosen,
						pick: (i, open) => (open ? reveal(i, true) : pick(i, false)),
						press: clickPick,
						adding: addingRows,
						clear: () => {
							if (selection.items.length > 0) setSelection(NO_SELECTION);
							if (inspecting !== null) onInspect(null, false);
						},
						hasKeys: () => showingPage() && inTree.current,
					})}
			</div>
			{(stepping || refusal) && (
				<p className={cx("place-note", refusal && "place-refused")}>
					{stepping ? (model === null ? "Changing the place…" : "Changing the file…") : refusal}
				</p>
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
					if (modelInto.current !== null) void insertModels(files, modelInto.current);
				}}
			/>

			{pickingService && (
				<ServicePicker
					services={unlisted}
					onPick={addService}
					onClose={() => setPickingService(false)}
				/>
			)}

			{menu && menu.stamp === place.stamp && nodes![menu.index] && (
				<Menu
					at={menu.at}
					label={nodes![menu.index][1]}
					onClose={() => setMenu(null)}
					sections={(() => {
						const i = menu.index;
						const cls = classOf(i);
						const fixed = targetProblem(cls, nodes![i][2] === -1);
						// With editing off an entry is still there: choosing it asks to turn editing on.
						const off = (problem?: string) => (problem ? { disabled: true, title: problem } : {});
						// A row already picked is one of every row picked, and the entries below take them all.
						const many = chosen.has(i) ? [...chosen] : [i];
						const runs: Record<RowMenuEntry["action"], () => void> = {
							openScript: () => props.onOpenScript?.(targetOf(i)),
							add: () => {
								addAim.current = undefined;
								if (editable) setAdding({ stamp: place.stamp, index: i });
								else void begin().then((yes) => yes && setAdding({ stamp: place.stamp, index: i }));
							},
							insert: () => {
								modelInto.current = i;
								modelInput.current?.click();
							},
							save: () => void saveModelFile(place.stamp, many),
							// Within the click: Safari copies only while it is fresh.
							copyJson: () => void copyPlaceJson(place.stamp, many),
							editModel: () => void editAsModel(place.stamp, many),
							// In the 3D view too.
							editShape: () => {
								if (requestShapeEdit({ stamp: place.stamp, items: many }) === "waiting")
									props.onOpenPlace?.();
							},
							brushTip: () => {
								if (requestShapeEdit({ stamp: place.stamp, items: many, as: "tip" }) === "waiting")
									props.onOpenPlace?.();
							},
							pin: () => props.onPin?.(targetOf(i)),
							rename: () => void startRename({ stamp: place.stamp, index: i }),
							duplicate: () => void duplicate(many, place, false),
							duplicateInPlace: () => void duplicate(many, place, true),
							group: () => void group("group", many, place),
							groupFolder: () => void group("groupFolder", many, place),
							ungroup: () => void group("ungroup", many, place),
							// In the 3D view, opened for it where it is not.
							tile: () => {
								if (requestTile({ stamp: place.stamp, items: many }) === "waiting")
									props.onOpenPlace?.();
							},
							// Alone in the 3D view, opened for it where it is not.
							isolate: () => {
								if (requestIsolate({ stamp: place.stamp, items: many }) === "waiting")
									props.onOpenPlace?.();
							},
							delete: () => void remove(many, place.stamp),
							// Not in a row's menu: a double-click does it.
							properties: () => reveal(i, true),
							selectChildren: () => selectFrom("selectChildren", many, place),
							selectDescendants: () => selectFrom("selectDescendants", many, place),
							selectParent: () => selectFrom("selectParent", many, place),
							selectAncestors: () => selectFrom("selectAncestors", many, place),
						};
						const entryOf = (action: RowMenuEntry["action"]) => ({
							// Pinning, picking, isolating, saving and copying change nothing, so they are there with editing off.
							...(action === "pin" || action === "copyJson"
								? {}
								: isHierarchyAction(action)
									? off(
											hierarchyProblem(nodes!, many, action) ??
												(hierarchyPick(nodes!, many, action).some(
													(row) => !isFileRow(place.outline, row),
												)
													? undefined
													: "It is at the top of the file"),
										)
									: action === "save" || action === "isolate" || action === "editModel"
										? fixed
											? { disabled: true, title: "A service is not a model" }
											: {}
										: off(
												action === "add" || action === "insert"
													? undefined
													: action === "rename"
														? renameProblem(nodes![i][2] === -1)
														: action === "group" || action === "groupFolder"
															? groupedProblem(
																	cls,
																	nodes![i][2] === -1,
																	classOf(nodes![i][2] === -1 ? i : nodes![i][2]),
																	place.outline.camera === i,
																)
															: fixed,
											)),
							run: runs[action],
						});
						if (isFileRow(place.outline, i))
							return [{ entries: asMenuEntries(FILE_ROW_MENU, entryOf) }];
						return rowMenu(
							props.onPin !== undefined,
							ungroups(place.outline, many),
							many.every((row) => isShape(place.outline, row)),
							many.every((row) => isTip(classOf(row))),
							many.length === 1 && isScriptClass(cls) && props.onOpenScript !== undefined,
						).map((entries) => ({ entries: asMenuEntries(entries, entryOf) }));
					})()}
				/>
			)}

			{adding !== null && adding.stamp === place.stamp && nodes![adding.index] && (
				<ValuePicker
					what="class"
					options={addChoices(classOf(adding.index), roswaalOn, shownAt(adding.index))}
					value=""
					groupOf={(value) =>
						addGroup(value, classOf(adding.index), roswaalOn, shownAt(adding.index))
					}
					detailOf={(value) =>
						addDetail(value, classOf(adding.index), roswaalOn, shownAt(adding.index))
					}
					// Roswaal's own wear its mark; every other keeps its class icon.
					iconOf={(value) =>
						roswaalChoice(value, classOf(adding.index), roswaalOn, shownAt(adding.index)) && (
							<RoswaalIcon of={value} />
						)
					}
					classes
					onPick={(value) => {
						const parent = adding.index;
						setAdding(null);
						void addClass(place, parent, value, addAim.current);
					}}
					onClose={() => setAdding(null)}
				/>
			)}
		</div>
	);
});

export interface PlacePropertiesProps {
	target: PlaceTarget;
	/** A reference was followed: show that instance instead. */
	onPick: (index: number) => void;
	onOpenFile: (path: string) => void;
	onOpenScript?: (target: PlaceTarget) => void;
	/** The graph a Luau file is generated from, when it is. */
	graphFor: (path: string) => string | undefined;
	onClose: () => void;
	/** Enable Place Editing is on: properties the host can write are changed here. */
	editable?: boolean;
	/** Asks before the first change to the place; resolves to whether to go on. */
	confirmEdit?: (target: PlaceTarget) => Promise<boolean>;
	/**
	 * A change was made: the place's new version, and the instance as it now
	 * is -- a rename moves it in the tree.
	 */
	onWritten?: (stamp: string, instance?: PlaceInstanceInfo) => void;
	/** For an attribute's name and type, and a tag's name, as one is added. */
	ask?: Dialogs["ask"];
	/** Pins what is shown in a window of its own, the panel left to follow the pick. */
	onPin?: () => void;
	/** This is a pinned window's: its close button closes the window. */
	pinned?: boolean;
	/** The 1.2.0 layout's Read-only button: asks to turn on Enable Place Editing. */
	onReadOnly?: () => void;
	/** A change the host refused, its value put back: for a warning that says so. */
	onRefused?: (title: string, message: string) => void;
	/** Opens the place in 3D, where a shape is edited. */
	onOpenPlace?: () => void;
}

/** Takes the shapes at `items` up in Shapes. */
function EditShapes(props: { stamp: string; items: readonly number[]; onOpenPlace?: () => void }) {
	const { stamp, items, onOpenPlace } = props;
	return (
		<button
			type="button"
			className="tb"
			onClick={() => {
				if (requestShapeEdit({ stamp, items }) === "waiting") onOpenPlace?.();
			}}
		>
			{items.length > 1 ? `Edit ${items.length} shapes` : "Edit Shape"}
		</button>
	);
}

/** Roblox's reference page for a class. */
function classDocs(className: string): string {
	return `https://create.roblox.com/docs/reference/engine/classes/${encodeURIComponent(className)}`;
}

/** The Properties panel: one instance of the place, read from the host. */
export const PlaceProperties = memo(function PlaceProperties(props: PlacePropertiesProps) {
	const { target, onPick, onOpenFile, graphFor, onClose, editable, confirmEdit, onWritten, ask } =
		props;
	const { onPin, pinned, onReadOnly, onRefused, onOpenPlace } = props;
	const next = useNextLayout();
	const roswaalOn = useRoswaalObjects();
	// A Roswaal object of a class known here is headed by that class; the
	// instance dragged out, and Roblox's page for it, are the Folder's.
	const shownAs = roswaalShown(target.roswaal, roswaalOn);
	const [info, setInfo] = useState<PlaceInstanceInfo | null>(null);
	// By what was read of it last: it may have been kept as parts since it was picked.
	const lastRead = info && info.index === target.index ? info : null;
	const isShaped = lastRead
		? lastRead.properties.some((p) => p.category === "Attributes" && p.name === FORGET.name)
		: target.shape === true;
	const shownClass = shownAs ?? (isShaped ? SHAPE_CLASS : target.className);
	const ofModel = modelOf(stampFile(target.stamp)) !== null;
	const inFile = ofModel ? "model file" : "place file";
	const [about, setAbout] = useState(false);
	// What the panel adds to its card's menu, in the 1.2.0 layout: About and
	// the docs, then Pin and Stop showing, which leave the heading.
	usePanelMenu(
		next && !pinned
			? [
					{
						label: target.name,
						entries: [
							{
								label: `About ${shownClass}`,
								icon: "help",
								checked: about,
								run: () => setAbout((was) => !was),
							},
							{
								label: "Docs page",
								icon: "external",
								link: { href: classDocs(target.className), target: "_blank", rel: "noopener" },
							},
						],
					},
					{
						entries: [
							onPin && { label: "Pin in a window", icon: "pin", run: onPin },
							{ label: `Stop showing ${target.name}`, icon: "close", run: onClose },
						],
					},
				]
			: null,
	);
	const [problem, setProblem] = useState<string | null>(null);
	/** The property being written, and the last change refused, by property name. */
	const [busy, setBusy] = useState<string | null>(null);
	const [refused, setRefused] = useState<{ name: string; message: string } | null>(null);
	/**
	 * A value set and not yet written, shown in its field at once: a change on
	 * a large place took a moment to come back, and the field showed the old
	 * value meanwhile. Put back if the host refuses it (the author, 17 Dec 2026).
	 */
	const [shown, setShown] = useState<{ name: string; value: unknown } | null>(null);
	// What a change names the instance by, number and version together: the
	// target's, or the last answer's here (placeRead.ts).
	const reading = useRef<Reading | null>(null);
	reading.current ??= new Reading(target);
	const here = reading.current;
	useEffect(() => {
		here.show({ stamp: target.stamp, index: target.index });
	}, [here, target.stamp, target.index]);
	/** The instance as a change begun now names it: read before anything is waited for. */
	const read = useCallback(
		() => here.read({ stamp: target.stamp, index: target.index }),
		[here, target.stamp, target.index],
	);
	// biome-ignore lint/correctness/useExhaustiveDependencies: another instance clears the last refusal.
	useEffect(() => {
		setRefused(null);
		setShown(null);
	}, [target.index]);

	const begin = useCallback(
		async () => (confirmEdit ? confirmEdit(target) : false),
		[confirmEdit, target],
	);
	/** The last key press on a slider written here: the next on the same one soon after is the same change. */
	const lastPress = useRef<Press | null>(null);
	/** The last change asked for here, where it was a key press: for the queue to count a run as one step. */
	const lastAsked = useRef<Pick<Press, "key" | "at"> | null>(null);
	/**
	 * One change written, under `label` for its busy mark and its refusal. A
	 * `press` names the slider a key press changed, whose run is one step to undo.
	 * Several writes, each against the place the one before left, are one step
	 * to undo too: as many of them as were written, if one is refused.
	 *
	 * `from` is the instance as it was read before a dialog was asked; without
	 * one it is read here, before anything is waited for.
	 *
	 * Sent in its turn (placeQueue.ts): behind an undo or a drag still on its
	 * way, it goes out against the version that one's answer gives, where it
	 * was refused before for naming the version on screen.
	 */
	const run = useCallback(
		async (
			label: string,
			write: Write | readonly { label: string; write: Write }[],
			press?: string,
			from: PanelRead = read(),
		) => {
			setBusy(label);
			setRefused(null);
			const at = performance.now();
			const what = (name: string) =>
				name === ATTRIBUTES
					? `${target.name} attributes`
					: name === TAGS
						? `${target.name} tags`
						: `${target.name}.${name}`;
			const writes = typeof write === "function" ? [{ label, write }] : write;
			let failed: unknown = null;
			const run =
				press === undefined
					? undefined
					: { key: press, carries: carriesOn(lastAsked.current, press, at) };
			lastAsked.current = press === undefined ? null : { key: press, at };
			try {
				await queueChange(placeKeyAt(from.stamp), {
					at: from.stamp,
					...(run ? { run } : {}),
					// A Name set sorts the instance elsewhere, and others with it.
					renumbers: writes.some((w) => w.label === "Name"),
					send: async (against) => {
						const answers: Written[] = [];
						for (const w of writes) {
							try {
								answers.push(await w.write(answers.at(-1)?.stamp ?? against, from.index));
							} catch (err) {
								failed = err;
								break;
							}
						}
						const answer = answers.at(-1);
						if (!answer) throw failed;
						const step: PlaceStep | null = answer.change
							? {
									kind: "instance",
									change: answer.change,
									label: what(label),
									moved: [from.index],
								}
							: grouped(
									answers.map((a, i) =>
										a.undo
											? {
													kind: "property" as const,
													index: a.instance.index,
													...a.undo,
													label: what(writes[i].label),
												}
											: null,
									),
									what(label),
								);
						for (const a of answers) writtenStamps.add(a.stamp);
						// What the next change of this panel is sent against and joins,
						// set before the queue sends it: it may be waiting already.
						const joins =
							press !== undefined &&
							historyOf(placeKeyAt(from.stamp)).stamp === against &&
							joinsBurst(lastPress.current, press, at, against);
						lastPress.current =
							press === undefined ? null : { key: press, at, stamp: answer.stamp };
						if (label === "Name" && info)
							renamedAt.set(answer.stamp, { from: info.path, to: answer.instance.path });
						here.wrote(from, answer);
						return {
							stamp: answer.stamp,
							step,
							joins,
							after: () => {
								setInfo(answer.instance);
								onWritten?.(answer.stamp, answer.instance);
							},
						};
					},
				});
				if (failed) throw failed;
			} catch (err) {
				const message = errorMessage(err);
				setRefused({ name: label, message });
				previewColour(null);
				const refusal = err instanceof PlaceRefusal ? err : null;
				// Let go behind another change's refusal: that one's notice says so.
				if (refusal?.reason !== "behind")
					onRefused?.(
						`${target.name}.${label} was not changed`,
						refusal?.behind
							? `${stopped(message)} It is back as it was, and ${refusal.behind}.`
							: `${stopped(message)} It is back as it was.`,
					);
			} finally {
				setShown(null);
				setBusy(null);
			}
		},
		[here, read, onWritten, onRefused, info, target.name],
	);
	const commit = useCallback(
		async (property: PlaceProperty, value: unknown, how?: SlideHow, beside?: Beside) => {
			const edit = property.edit;
			if (!edit) return;
			// Shown at once where the value is of the field's own shape; a
			// reference's pick and an attribute go by the host's answer.
			if (!edit.attribute && sameShape(value, edit.value)) setShown({ name: property.name, value });
			// A MaterialVariant picked sets the Material it is for too, which
			// Studio leaves as it was: a variant shows only on its own material.
			// One step to undo.
			const variant = edit.variants?.find((v) => v.name === value);
			const material = info?.properties.find((p) => p.edit?.stored === "Material")?.edit;
			if (variant && material?.kind === "enum" && material.value !== variant.material) {
				await run(property.name, [
					{
						label: "Material",
						write: (s, index) => api.placeProperty(s, index, "Material", variant.material),
					},
					{
						label: property.name,
						write: (s, index) => api.placeProperty(s, index, edit.stored, value),
					},
				]);
				return;
			}
			const other = beside?.property.edit;
			if (beside && other) {
				await run(property.name, [
					{
						label: property.name,
						write: (s, index) => api.placeProperty(s, index, edit.stored, value),
					},
					{
						label: beside.property.name,
						write: (s, index) => api.placeProperty(s, index, other.stored, beside.value),
					},
				]);
				return;
			}
			await run(
				property.name,
				(s, index) =>
					edit.attribute
						? api.placeAttribute(s, index, { name: edit.stored, value })
						: edit.scales && info
							? scaleTo(s, index, value as number, info)
							: api.placeProperty(s, index, edit.stored, value),
				how === "keys" ? `${read().index}:${property.name}` : undefined,
			);
		},
		[run, read, info],
	);
	/**
	 * One setting of a Roswaal object written: its attribute, added where the
	 * Folder has none yet, as one step to undo. A slider's key presses on one
	 * setting are a run, as a property's are.
	 */
	const setRoswaal = useCallback(
		async (setting: RoswaalSetting, value: RoswaalValue, how?: SlideHow) => {
			const write = settingWrite(setting, value);
			await run(
				setting.name,
				(s, index) => api.placeAttribute(s, index, write),
				how === "keys" ? `${read().index}:roswaal:${setting.name}` : undefined,
			);
		},
		[run, read],
	);
	/**
	 * A preset applied to a Roswaal object of `className`: every setting but
	 * Enabled written at once, the preset's value or the default, as one
	 * step to undo.
	 */
	const applyPreset = useCallback(
		async (className: string, preset: RoswaalPreset) => {
			const sets = presetWrites(className, preset);
			await run(PRESET, (s, index) => api.placeAttributes(s, index, sets));
		},
		[run],
	);
	/** A Roswaal object's settings but Enabled back at their defaults, as one step to undo. */
	const resetRoswaal = useCallback(
		async (className: string) => {
			const sets = defaultWrites(className);
			await run(RESET, (s, index) => api.placeAttributes(s, index, sets));
		},
		[run],
	);
	const addAttribute = useCallback(async () => {
		// Read before the dialogs: the instance they are asked about.
		const from = read();
		if (!ask || !(await begin())) return;
		const answer = await ask({
			kind: "form",
			title: "Add an attribute",
			message: `Added to ${target.name} in the ${inFile}, with its default value.`,
			fields: [
				{ id: "name", kind: "text", label: "Name", value: "" },
				{
					id: "type",
					kind: "choice",
					label: "Type",
					value: "string",
					options: ["string", "number", "boolean", "Vector3", "Color3"].map((value) => ({
						value,
						label: value,
					})),
				},
			],
			confirmLabel: "Add",
		});
		if (typeof answer !== "string") return;
		const { name, type } = JSON.parse(answer) as { name?: string; type?: string };
		await run(
			ATTRIBUTES,
			(s, index) => api.placeAttribute(s, index, { name: String(name ?? "").trim(), add: type }),
			undefined,
			from,
		);
	}, [ask, begin, run, read, target.name, inFile]);
	const removeAttribute = useCallback(
		async (name: string) => {
			const from = read();
			if (await begin())
				await run(
					name,
					(s, index) => api.placeAttribute(s, index, { name, remove: true }),
					undefined,
					from,
				);
		},
		[begin, run, read],
	);
	const addTag = useCallback(async () => {
		const from = read();
		if (!ask || !(await begin())) return;
		const tag = await ask({
			kind: "prompt",
			title: "Add a tag",
			label: "Tag",
			hint: `Added to ${target.name} in the ${inFile}.`,
			confirmLabel: "Add",
		});
		if (typeof tag === "string")
			await run(TAGS, (s, index) => api.placeTag(s, index, tag), undefined, from);
	}, [ask, begin, run, read, target.name, inFile]);
	const removeTag = useCallback(
		async (tag: string) => {
			const from = read();
			if (await begin())
				await run(TAGS, (s, index) => api.placeTag(s, index, tag, true), undefined, from);
		},
		[begin, run, read],
	);

	useEffect(() => {
		let live = true;
		setProblem(null);
		api.placeInstance(target.stamp, target.index).then(
			(answer) => live && setInfo(answer),
			(err: Error) => live && setProblem(err.message),
		);
		return () => {
			live = false;
		};
	}, [target.stamp, target.index]);

	// A material's object directly inside its effect: the effect's settings,
	// for whether the effect is drawn (`objectNotDrawn`).
	const under = shownAs ? ROSWAAL_CLASSES[shownAs].appliesUnder : undefined;
	const parentIndex =
		under !== undefined && target.roswaalPlace?.parentClass === under
			? target.roswaalPlace.parent
			: -1;
	const [parentSection, setParentSection] = useState<RoswaalSection | null>(null);
	useEffect(() => {
		setParentSection(null);
		if (parentIndex < 0) return;
		let live = true;
		api.placeInstance(target.stamp, parentIndex).then(
			(answer) => {
				const read = roswaalSection(answer);
				if (live && read) setParentSection(read);
			},
			() => {
				// Not known, the line says nothing of the effect: nothing to show.
			},
		);
		return () => {
			live = false;
		};
	}, [target.stamp, parentIndex]);

	const graph = target.file ? graphFor(target.file) : undefined;
	const shownInfo = lastRead;
	const roswaal = roswaalOn && shownInfo ? roswaalSection(shownInfo) : null;
	// A Roswaal object is described as what it is, where Roblox's line is the Folder's.
	const summary = shownAs
		? `${ROSWAAL_CLASSES[shownAs].description} Roswaal's own: other apps and games see a Folder.`
		: isShaped
			? "Made in Shape, and edited there again. Other apps and games see a Model."
			: shownInfo?.summary;
	const classGlyphOf = (size: number) =>
		shownAs ? (
			<RoswaalIcon size={size} of={shownAs} />
		) : wearsClassIcon(target.className) ? (
			<EngineIcon name={target.className} size={size} />
		) : (
			<span style={{ color: badgeColor(target.className, target.service), display: "inline-flex" }}>
				<Icon
					name={classGlyph(target.className, target.service, false).icon as IconName}
					size={size}
				/>
			</span>
		);
	return (
		<div className="place-properties">
			{next ? (
				<PanelHead
					heading={
						<span
							className="heading-drag"
							data-drag
							draggable={!ofModel}
							title={
								ofModel
									? undefined
									: "Drag onto a graph for an Instance node at this path, or into Code Block"
							}
							onDragStart={(e) => dragOut(e, { path: target.path, className: target.className })}
						>
							<Heading
								name={target.name}
								kind={shownClass}
								color="var(--bg-input)"
								glyph={classGlyphOf(15)}
								readOnly={!editable}
								onTile={() => setAbout((was) => !was)}
								tileOn={about}
								tileTitle={`About ${shownClass}`}
							/>
						</span>
					}
				>
					{pinned && (
						<button
							className="tb icon-only"
							title="Close this window"
							aria-label="Close"
							onClick={onClose}
						>
							<Icon name="close" size={14} />
						</button>
					)}
				</PanelHead>
			) : (
				<PanelHead sub={target.name}>
					{onPin && (
						<button
							className="tb icon-only"
							title={`Pin ${target.name} in a window of its own; this panel goes on following what you pick`}
							aria-label="Pin in a window"
							onClick={onPin}
						>
							<Icon name="pin" size={14} />
						</button>
					)}
					<button
						className="tb icon-only"
						title={pinned ? "Close this window" : "Stop showing this instance"}
						aria-label="Close"
						onClick={onClose}
					>
						<Icon name="close" size={14} />
					</button>
				</PanelHead>
			)}
			<div className="place-props">
				{next && about && (
					<AboutBox
						docs={{ href: classDocs(target.className), target: "_blank" }}
						note={headLine({ ...target, className: shownClass })}
					>
						{summary && <p className="about-text">{withCode(summary)}</p>}
						{!editable && (
							<button
								type="button"
								className="tb about-readonly"
								title="Enable place editing"
								onClick={onReadOnly}
								disabled={!onReadOnly}
							>
								<Icon name="lock" size={13} />
								Read-only
							</button>
						)}
					</AboutBox>
				)}
				{!next && (
					<div
						className="place-props-head"
						draggable={!ofModel}
						title={
							ofModel
								? undefined
								: "Drag onto a graph for an Instance node at this path, or into Code Block"
						}
						onDragStart={(e) => dragOut(e, { path: target.path, className: target.className })}
					>
						<Ident
							className="place-ident"
							name={target.name}
							kind={headLine({ ...target, className: shownClass })}
							color="transparent"
							glyph={
								shownAs ? (
									<RoswaalIcon size={20} of={shownAs} />
								) : wearsClassIcon(target.className) ? (
									<EngineIcon name={target.className} size={20} />
								) : (
									<span style={{ color: badgeColor(target.className, target.service) }}>
										<Icon
											name={classGlyph(target.className, target.service, false).icon as IconName}
											size={20}
										/>
									</span>
								)
							}
						/>
					</div>
				)}
				{!next && summary && <p className="place-summary">{withCode(summary)}</p>}
				{!next && !editable && <p className="place-note place-readonly">{READ_ONLY}</p>}
				{!next && target.className === "Terrain" && <p className="place-note">{TERRAIN_NOTE}</p>}
				{isShaped && (
					<div className="place-owner">
						<EditShapes stamp={target.stamp} items={[target.index]} onOpenPlace={onOpenPlace} />
						{editable && shownInfo?.attributes && (
							<button
								type="button"
								className="tb"
								title="Its parts stay as they are, in a plain Model: no shape to edit any more"
								disabled={busy !== null}
								onClick={() => void removeAttribute(FORGET.name)}
							>
								Keep as parts
							</button>
						)}
					</div>
				)}
				{target.file ? (
					<div className="place-owner">
						<button className="tb" onClick={() => onOpenFile(target.file!)} title={target.file}>
							Open {target.file.split("/").pop()}
						</button>
						{graph && (
							<button className="tb" onClick={() => onOpenFile(graph)} title={graph}>
								Open its graph
							</button>
						)}
					</div>
				) : (
					isScriptClass(target.className) &&
					!ofModel && (
						<div className="place-owner">
							<button
								className="tb"
								disabled={!props.onOpenScript}
								title="Makes a graph of it. The place stays as it is until you add scripts to it"
								onClick={() => props.onOpenScript?.(target)}
							>
								Open as a Graph
							</button>
						</div>
					)
				)}
				{editable && target.studio && (
					<p className="place-summary place-studio">
						Roblox Studio has this place open. Its next save puts back the old values.
					</p>
				)}
				{problem ? (
					<p className="place-note">{problem}</p>
				) : info && info.index === target.index ? (
					<Properties
						properties={info.properties}
						onPick={onPick}
						owner={target.index}
						path={target.path}
						className={target.className}
						roswaal={roswaal}
						roswaalPlace={target.roswaalPlace}
						parentSection={parentSection}
						edits={
							editable
								? {
										busy,
										refused,
										shown,
										begin,
										commit,
										setRoswaal,
										applyPreset,
										resetRoswaal,
										...(info.attributes && ask ? { addAttribute, removeAttribute } : {}),
										...(info.tags && ask ? { addTag, removeTag } : {}),
									}
								: undefined
						}
					/>
				) : (
					<p className="place-note">Reading…</p>
				)}
			</div>
		</div>
	);
});

/** `text` with a full stop, where more is said after it. */
const stopped = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);

/** What a write in Properties answers; `change` where a change to the place undoes it, as a Scale's does. */
type Written = PlaceWritten & { change?: PlaceInstanceChange };

/** A Model scaled to `to`. `was` is what is shown of it, until the panel reads it again. */
async function scaleTo(
	stamp: string,
	index: number,
	to: number,
	was: PlaceInstanceInfo,
): Promise<Written> {
	const made = await api.placeChange(stamp, { kind: "scale", index, items: [index], to });
	const instance = await api.placeInstance(made.stamp, index).catch(() => was);
	return { stamp: made.stamp, instance, ...(made.undo ? { change: made.undo } : {}) };
}

/** Sends one of several picked's changes: a property, an attribute, or a Roswaal object's setting. */
function sendManyWrite(stamp: string, index: number, w: ManyWrite): Promise<PlaceWritten> {
	if (w.kind === "property") return api.placeProperty(stamp, index, w.property, w.value);
	return api.placeAttribute(
		stamp,
		index,
		w.set ? { name: w.name, set: w.set, value: w.value } : { name: w.name, value: w.value },
	);
}

export interface PlaceManyPropertiesProps
	extends Pick<
		PlacePropertiesProps,
		| "onPick"
		| "onClose"
		| "editable"
		| "confirmEdit"
		| "onWritten"
		| "onRefused"
		| "onReadOnly"
		| "onOpenPlace"
	> {
	/** The last picked, by the version of the place every one of `items` is numbered in. */
	target: PlaceTarget;
	/** Every picked instance, the last picked last: `target.index`. */
	items: readonly number[];
}

/**
 * The Properties panel with several instances picked, as Studio's has it:
 * the rows they all have (placeMany.ts), "—" where their values differ, and
 * a value set on every one of them at once, as one step to undo. Name is
 * not among them, and tags are not.
 */
export const PlaceManyProperties = memo(function PlaceManyProperties(
	props: PlaceManyPropertiesProps,
) {
	const { target, items, onPick, onClose, editable, confirmEdit, onWritten, onRefused } = props;
	const { onReadOnly, onOpenPlace } = props;
	const next = useNextLayout();
	const roswaalOn = useRoswaalObjects();
	const [infos, setInfos] = useState<PlaceInstanceInfo[] | null>(null);
	const [problem, setProblem] = useState<string | null>(null);
	const [busy, setBusy] = useState<string | null>(null);
	const [refused, setRefused] = useState<{ name: string; message: string } | null>(null);
	const [shut, setShut] = useState<ReadonlySet<string>>(new Set());
	const key = items.join(",");
	// biome-ignore lint/correctness/useExhaustiveDependencies: `key` is `items`, by value.
	useEffect(() => {
		let live = true;
		setProblem(null);
		readInTurn(
			items,
			(some) => api.placeInstances(target.stamp, some),
			() => live,
			nothingShared(roswaalOn),
		).then(
			(answers) => live && answers && setInfos(answers),
			(err: Error) => live && setProblem(err.message),
		);
		return () => {
			live = false;
		};
	}, [target.stamp, key, roswaalOn]);
	// Read for these, not for the ones picked before.
	const shownInfos =
		infos?.length && infos.every((info, i) => info.index === items[i]) ? infos : null;
	// Fewer than are picked: those read had no row in common, so nor have they all (nothingShared).
	const short = shownInfos !== null && shownInfos.length < items.length;
	const rows = useMemo(
		() =>
			shownInfos
				? short
					? []
					: sharedRows(shownInfos.map((info) => manyFields(info, roswaalOn)))
				: null,
		[shownInfos, short, roswaalOn],
	);
	const outline = currentOutline();
	const classes = items.map((index) => {
		const mark = outline?.roswaal?.[index];
		const shown = roswaalShown(mark, roswaalOn);
		const node = outline?.nodes[index];
		if (outline && !shown && isShape(outline, index)) return SHAPE_CLASS;
		return shown ?? (node ? outline!.classes[node[0]] : target.className);
	});
	const heading = manyHeading(classes);
	const oneClass = classes.every((c) => c === classes[0]);

	const begin = useCallback(
		async () => (confirmEdit ? confirmEdit(target) : false),
		[confirmEdit, target],
	);
	/** One value set on every picked: one change in its turn (placeQueue.ts), one step to undo. */
	const write = useCallback(
		async (row: SharedRow, writes: ManyWrite[]) => {
			setBusy(row.name);
			setRefused(null);
			const label = `${row.label} of ${heading}`;
			let failed: unknown = null;
			try {
				await queueChange(placeKeyAt(target.stamp), {
					at: target.stamp,
					send: async (against) => {
						// Each Model to that Scale, in one change of them all.
						if (row.property.edit?.scales) {
							const { stamp, undo } = await api.placeChange(against, {
								kind: "scale",
								index: items[0],
								items: [...items],
								to: writes[0].value as number,
							});
							writtenStamps.add(stamp);
							return {
								stamp,
								step: undo ? { kind: "instance", change: undo, label, moved: [...items] } : null,
								after: () => onWritten?.(stamp),
							};
						}
						const done = await writeMany(items, writes, against, sendManyWrite, label);
						failed = done.failed;
						const answers = done.answers as PlaceWritten[];
						const last = answers.at(-1);
						if (!last) throw failed;
						for (const a of answers) writtenStamps.add(a.stamp);
						return {
							stamp: last.stamp,
							step: done.step,
							after: () => {
								if (!failed) setInfos(answers.map((a) => a.instance));
								onWritten?.(last.stamp);
							},
						};
					},
				});
				if (failed) throw failed;
			} catch (err) {
				const message = errorMessage(err);
				setRefused({ name: row.name, message });
				previewColour(null);
				const refusal = err instanceof PlaceRefusal ? err : null;
				if (refusal?.reason !== "behind")
					onRefused?.(
						`${label} was not changed`,
						`${stopped(message)} What was not written is as it was.`,
					);
			} finally {
				setBusy(null);
			}
		},
		[heading, items, target.stamp, onWritten, onRefused],
	);

	return (
		<div className="place-properties place-many">
			{next ? (
				<PanelHead
					heading={
						<Heading
							name={heading}
							kind="Picked together"
							color="var(--bg-input)"
							glyph={<Icon name="selectAdd" size={15} />}
							readOnly={!editable}
						/>
					}
				/>
			) : (
				<PanelHead sub={heading}>
					<button
						className="tb icon-only"
						title="Stop showing these instances"
						aria-label="Close"
						onClick={onClose}
					>
						<Icon name="close" size={14} />
					</button>
				</PanelHead>
			)}
			<div className="place-props">
				{!next && (
					<div className="place-props-head">
						<Ident
							className="place-ident"
							name={heading}
							kind="Picked together: what they share, set on every one"
							color="transparent"
							glyph={<Icon name="selectAdd" size={20} />}
						/>
					</div>
				)}
				{!editable && (
					<p className="place-note place-readonly">
						{READ_ONLY}
						{next && onReadOnly && (
							<>
								{" "}
								<button type="button" className="tb" onClick={onReadOnly}>
									Enable place editing
								</button>
							</>
						)}
					</p>
				)}
				{classes.every((c) => c === SHAPE_CLASS) && (
					<div className="place-owner">
						<EditShapes stamp={target.stamp} items={items} onOpenPlace={onOpenPlace} />
					</div>
				)}
				{editable && target.studio && (
					<p className="place-summary place-studio">
						Roblox Studio has this place open. Its next save puts back the old values.
					</p>
				)}
				{problem ? (
					<p className="place-note">{problem}</p>
				) : !rows ? (
					<p className="place-note">Reading…</p>
				) : rows.length === 0 ? (
					<p className="place-note">They have no properties in common.</p>
				) : (
					<div className="place-groups place-instance-groups">
						{sharedGroups(rows).map(([category, list]) => (
							<div className="place-group" key={category}>
								<SectionHead
									title={category}
									count={list.length}
									open={!shut.has(category)}
									onToggle={() =>
										setShut((was) => {
											const next = new Set(was);
											if (next.has(category)) next.delete(category);
											else next.add(category);
											return next;
										})
									}
								/>
								{!shut.has(category) &&
									list.map((row, i) => {
										const p = row.property;
										// A value shown as several rows: its name once, above its parts.
										const groupHead = p.group && list[i - 1]?.property.group !== p.group && (
											<div className="place-prop place-prop-group">
												<span className="place-prop-name">{p.group}</span>
											</div>
										);
										// A slider only where every one has the same: values that differ are typed.
										const range = row.mixed
											? null
											: row.range
												? { ...row.range, soft: false }
												: oneClass
													? sliderOf(target.className, p)
													: null;
										return (
											<Fragment key={row.name}>
												{groupHead}
												<div
													className={cx(
														"place-prop",
														p.sub && "place-prop-sub",
														editable && p.edit && "place-prop-editable",
														editable && !p.edit && "place-prop-readonly",
														editable &&
															FIELDS_ACROSS.has(p.edit?.kind ?? "") &&
															"place-prop-fields",
														editable && range && "place-prop-slider",
														row.mixed && "place-prop--mixed",
													)}
													title={
														row.mixed
															? `${row.label}: ${p.type}. The values differ; a value set here is set on every one.`
															: `${row.label}: ${p.type}.`
													}
												>
													<span className="place-prop-name">{row.label}</span>
													<span className="place-prop-value">
														{editable && p.edit ? (
															<PropEditor
																// A sequence keeps its editor open through what it changes.
																key={
																	isSequence(p.edit)
																		? `${key}:${row.name}`
																		: `${row.name}:${p.value}:${JSON.stringify(p.edit.value)}`
																}
																property={{ ...p, name: row.label }}
																edit={p.edit}
																mixed={row.mixed}
																mixedParts={row.mixedParts}
																busy={busy === row.name}
																begin={begin}
																// Asked through `begin` once more: at once while editing is on,
																// which is the only time a field here can be changed.
																commit={async (value) => {
																	await setOnEvery(row, value, {
																		begin,
																		write: (writes) => write(row, writes),
																	});
																}}
																range={range}
																items={items}
															/>
														) : (
															<>
																<span className="place-prop-shown">
																	{p.color && !isSequence(p.edit) && (
																		<span
																			className="place-swatch"
																			style={{ background: p.color }}
																		/>
																	)}
																	{p.ref !== undefined ? (
																		<button className="place-ref" onClick={() => onPick(p.ref!)}>
																			<Icon name="instance" size={12} />
																			{p.value}
																		</button>
																	) : (
																		<PropShown property={p} />
																	)}
																</span>
																{editable && <ReadOnlyMark />}
															</>
														)}
													</span>
													{refused?.name === row.name && (
														<span className="place-prop-refused" role="alert">
															{refused.message}
														</span>
													)}
												</div>
											</Fragment>
										);
									})}
							</div>
						))}
					</div>
				)}
			</div>
		</div>
	);
});

/** The instance at `index` of `place`, as Properties is given it. */
/**
 * The instance at `path`, of `className`, in the place as now read: where a
 * pinned window finds what it shows again after the place is written.
 */
export function targetAtPath(
	place: PlaceTree,
	path: readonly string[],
	className: string,
): PlaceTarget | null {
	if (!("stamp" in place)) return null;
	const { nodes, classes } = place.outline;
	for (let i = 0; i < nodes.length; i++) {
		if (nodes[i][1] !== path[path.length - 1] || classes[nodes[i][0]] !== className) continue;
		const at = pathTo(nodes, i);
		if (at.length === path.length && at.every((name, k) => name === path[k]))
			return targetIn(place, i);
	}
	return null;
}

function targetIn(place: Loaded, index: number): PlaceTarget {
	const { nodes, classes } = place.outline;
	const [cls, name, parent] = nodes[index];
	const owner = place.scripts[index];
	return {
		stamp: place.stamp,
		index,
		name,
		className: classes[cls],
		path: pathTo(nodes, index),
		service: parent === -1,
		...(owner ? { file: owner } : {}),
		...(place.studio ? { studio: true } : {}),
		...(isShape(place.outline, index) ? { shape: true } : {}),
		...(place.outline.roswaal?.[index] === undefined
			? {}
			: {
					roswaal: place.outline.roswaal[index],
					roswaalPlace: roswaalPlaceOf(place.outline, index),
				}),
	};
}

/** Where the outline's Roswaal object at `index` is: see `RoswaalPlace`. */
function roswaalPlaceOf(outline: Loaded["outline"], index: number): RoswaalPlace {
	const { nodes, classes } = outline;
	const marks = outline.roswaal ?? {};
	let root = index;
	while (nodes[root][2] !== -1) root = nodes[root][2];
	const parent = nodes[index][2];
	const childClasses: string[] = [];
	for (let i = index + 1; i < nodes.length; i++)
		if (nodes[i][2] === index && marks[i] !== undefined) childClasses.push(marks[i]);
	const styled = Object.values(marks).includes("SketchbookStyle");
	return {
		within: classes[nodes[root][0]],
		parent,
		...(parent !== -1 && marks[parent] !== undefined ? { parentClass: marks[parent] } : {}),
		...(parent !== -1 ? { parentInstanceClass: classes[nodes[parent][0]] } : {}),
		childClasses,
		...(styled ? { styled: true as const } : {}),
	};
}

type Row =
	| { kind: "datamodel"; depth: number }
	| { kind: "node"; index: number; depth: number; match?: boolean }
	| { kind: "more" | "addService"; depth: number; parent?: number; text: string };

function toggle(set: (f: (s: ReadonlySet<number>) => ReadonlySet<number>) => void, i: number) {
	set((prev) => {
		const next = new Set(prev);
		if (next.has(i)) next.delete(i);
		else next.add(i);
		return next;
	});
}

function pathTo(nodes: readonly [number, string, number, number][], index: number): string[] {
	const names: string[] = [];
	for (let i = index; i !== -1; i = nodes[i][2]) names.unshift(nodes[i][1]);
	return names;
}

/** The row at `path`, the first of a name where siblings share one, or null. */
function indexAt(
	nodes: readonly [number, string, number, number][],
	path: readonly string[],
): number | null {
	let at = -1;
	for (const name of path) {
		const next = nodes.findIndex((node) => node[2] === at && node[1] === name);
		if (next === -1) return null;
		at = next;
	}
	return at === -1 ? null : at;
}

/** A change to the tree as its answer left the place, for what is picked to follow. */
const madeBy = (
	change: PlaceInstanceChange,
	answer: Loaded & { index?: number } & Partial<PlaceArranged>,
): TreeChangeMade => {
	const { made, removed, moved } = answer;
	return {
		change: { kind: change.kind, index: change.index },
		nodes: answer.outline.nodes,
		made: answer.index,
		...(made && removed && moved ? { arranged: { made, removed, moved } } : {}),
	};
};

/** What a change to the tree is called in the undo notice: Delete Hull, Add Part. */
function changeLabel(
	body: PlaceInstanceChange,
	nodes: readonly [number, string, number, number][],
): string {
	const name = nodes[body.index]?.[1] ?? "";
	switch (body.kind) {
		case "add":
			return `Add ${"roswaal" in body ? body.roswaal : body.className}`;
		case "delete":
			return `Delete ${name}`;
		case "move":
			return `Move ${name}`;
		case "duplicate":
			return `Duplicate ${name}`;
		case "tile":
			return `Tile ${name}`;
		case "shapes":
			return shapesLabel(body);
		case "group":
		case "ungroup":
			return groupLabel(
				body,
				body.items.map((i) => nodes[i][1]),
			);
		case "restore":
		case "arrange":
			return "Put back";
		case "model":
			return `Insert ${body.fileName}`;
		case "transform":
		case "frames":
			return `Drag ${name}`;
		case "scale":
		case "values":
			return `Scale ${name}`;
	}
}

/**
 * The line under an instance's name in Properties: its class, a service said
 * so, then where it is, from the service down, when that is more than itself.
 */
function headLine(target: { className: string; service: boolean; path: string[] }): string {
	const kind = target.service ? `${target.className} · service` : target.className;
	return target.path.length > 1 ? `${kind} · ${target.path.join(" › ")}` : kind;
}

/** A class's colour: its purpose's, or the colour the project tree draws its glyph in. */
function badgeColor(className: string, service: boolean): string {
	const icon = wearsClassIcon(className) ? classIconOf(className) : undefined;
	if (icon) return purposeColor(icon.purpose);
	const { tone } = classGlyph(className, service, false);
	const script = /tree-script-(\w+)/.exec(tone);
	if (script) return `var(--tree-script-${script[1]})`;
	if (tone === "tree-folder-special" || tone === "tree-folder-plain") return `var(--${tone})`;
	return "var(--fg-faint)";
}

/** Engine summaries mark code with backticks; show it as code rather than as backticks. */
function withCode(text: string): ReactNode[] {
	return text.split("`").map((part, i) => (i % 2 === 1 ? <code key={i}>{part}</code> : part));
}

/** A value as it reads best: true and false as a box, an enum's number set back. */
function PropValue({ value }: { value: string }) {
	if (value === "true" || value === "false") {
		const on = value === "true";
		return (
			<span className={cx("place-bool", on && "on")}>
				<i aria-hidden>{on ? "✓" : ""}</i>
				{value}
			</span>
		);
	}
	const asset = assetIdOf(value);
	if (asset) {
		return (
			<a
				className="place-asset"
				href={`https://create.roblox.com/store/asset/${asset}`}
				target="_blank"
				rel="noreferrer"
				title={`Asset ${asset} on the Creator Store`}
			>
				{value}
			</a>
		);
	}
	const item = /^(.+) \((-?\d+)\)$/.exec(value);
	if (item) {
		return (
			<>
				{item[1]} <span className="place-enum-value">{item[2]}</span>
			</>
		);
	}
	return <>{value}</>;
}

/** A value not changed now: a gradient or a curve as its picture, any other as text. */
function PropShown({ property }: { property: PlaceProperty }) {
	const { edit, name, value } = property;
	if (!edit || !isSequence(edit) || value === MIXED) return <PropValue value={value} />;
	return (
		<span role="img" aria-label={value} title={value}>
			<SequencePreview kind={edit.kind} name={name} keys={edit.value as unknown as Key[]} />
		</span>
	);
}

/**
 * Beside a value Properties cannot change while it changes the rest: a lock,
 * named for a screen reader, with the value muted beside it.
 */
function ReadOnlyMark() {
	return (
		<span className="place-lock" role="img" aria-label="Read-only" title="Read-only">
			<Icon name="lock" size={12} />
		</span>
	);
}

/** The class's own icon, or for a script or a Folder the glyph the project tree uses. */
const ClassIcon = ExplorerIcon;

/**
 * Add Service to Explorer: the services DataModel holds and does not list, in
 * the type picker's shape. Search at the top, grouped by purpose, in columns,
 * each with the icon its row will have. Only these can be picked.
 */
function ServicePicker({
	services,
	onPick,
	onClose,
}: {
	services: readonly ServiceChoice[];
	onPick: (className: string) => void;
	onClose: () => void;
}) {
	const names = useMemo(() => new Map(services.map((s) => [s.className, s.name])), [services]);
	return (
		<ValuePicker
			what="services"
			variant="value-picker-services"
			options={services.map((s) => s.className)}
			value=""
			labelOf={(className) => names.get(className) ?? className}
			groupOf={serviceGroup}
			groupsFirst={SERVICE_GROUPS_FIRST}
			detailOf={(className) => (names.has(className) ? "Holds nothing yet" : "")}
			iconOf={(className) => <ClassIcon className={className} service open={false} />}
			listOnly
			onPick={onPick}
			onClose={onClose}
		/>
	);
}

export { PROPERTY_DRAG, type PropertyDrag } from "./propertyDrag.js";

function dragOut(e: React.DragEvent, payload: PropertyDrag) {
	e.dataTransfer.setData(PROPERTY_DRAG, JSON.stringify(payload));
	e.dataTransfer.effectAllowed = "copy";
}

/**
 * A press in a field selects its text, as in any field, and a press on a
 * slider scrubs it, rather than dragging its row onto a graph: the row is not
 * draggable until the press ends. iPadOS Safari can lift the nearest
 * draggable ancestor of a held finger, past a `draggable="false"` field, and
 * cancels the finger's pointer when it does.
 */
function holdStill(e: React.PointerEvent<HTMLElement>) {
	if (!holdsRowStill(e.target as Element)) return;
	const row = e.currentTarget;
	row.draggable = false;
	const back = () => {
		row.draggable = true;
		window.removeEventListener("pointerup", back, true);
		window.removeEventListener("pointercancel", back, true);
	};
	window.addEventListener("pointerup", back, true);
	window.addEventListener("pointercancel", back, true);
}

/** Another property of the instance, set with the first as one step: a colour's Transparency. */
interface Beside {
	property: PlaceProperty;
	value: unknown;
}

/** What Properties needs to change values, when Enable Place Editing is on. */
interface Edits {
	busy: string | null;
	refused: { name: string; message: string } | null;
	/** A value set and not yet written back, shown in its field meanwhile. */
	shown: { name: string; value: unknown } | null;
	begin: () => Promise<boolean>;
	/** `how` a slider changed it: a run of key presses on one property is one step to undo. */
	commit: (
		property: PlaceProperty,
		value: unknown,
		how?: SlideHow,
		beside?: Beside,
	) => Promise<void>;
	/** Writes one setting of a Roswaal object, as its attribute. */
	setRoswaal: (setting: RoswaalSetting, value: RoswaalValue, how?: SlideHow) => Promise<void>;
	/** Applies a preset to a Roswaal object of a class: its settings written in one step. */
	applyPreset: (className: string, preset: RoswaalPreset) => Promise<void>;
	/** Puts every setting of a Roswaal object of a class but Enabled back to its default, in one step. */
	resetRoswaal: (className: string) => Promise<void>;
	/** Where the place keeps attributes Roswaal can rewrite: adding and removing them. */
	addAttribute?: () => Promise<void>;
	removeAttribute?: (name: string) => Promise<void>;
	/** Where the place keeps the instance's tags. */
	addTag?: () => Promise<void>;
	removeTag?: (tag: string) => Promise<void>;
}

/**
 * Whether a value a field committed has the shape of the value it showed, so
 * it can be shown in that field before the host answers: the same type, and
 * as many numbers for a colour or a vector.
 */
export function sameShape(value: unknown, was: unknown): boolean {
	// Keypoints, of which there may be more or fewer than there were.
	if (Array.isArray(was) && Array.isArray(was[0]))
		return Array.isArray(value) && value.length > 0 && value.every((v) => sameShape(v, was[0]));
	if (Array.isArray(was))
		return (
			Array.isArray(value) &&
			value.length === was.length &&
			value.every((n) => typeof n === "number")
		);
	return value !== null && typeof value === typeof was && typeof was !== "object";
}

/** What runs across the panel on a touch screen: values of several numbers, and a reference, which has three buttons beside its name. */
const FIELDS_ACROSS: ReadonlySet<string> = new Set(["vector", "cframe", "color", "ref"]);

/** The busy and refusal labels for changes that are not one property's. */
const ATTRIBUTES = "::attributes";
const TAGS = "::tags";
/** The same for a preset applied to a Roswaal object, and its row's name: no setting has it. */
const PRESET = "Preset";
/** The same for a Roswaal object's settings reset to their defaults. */
const RESET = "::reset";

/** The range a property's field fills across when it is drawn as a slider; null for any other. */
function sliderOf(className: string, p: PlaceProperty): SliderRange | null {
	const edit = p.edit;
	if (!edit || edit.attribute || (edit.kind !== "number" && edit.kind !== "int")) return null;
	return sliderRange(className, p.member ?? p.name);
}

function Properties({
	properties,
	onPick,
	owner,
	path,
	className,
	roswaal,
	roswaalPlace,
	parentSection,
	edits,
}: {
	properties: PlaceProperty[];
	onPick: (index: number) => void;
	/** The instance shown, by its outline index: what a reference inside it is checked against. */
	owner?: number;
	path: string[];
	className: string;
	/** The instance as a Roswaal object, where it is one and they are shown (`roswaalSection`). */
	roswaal?: RoswaalSection | null;
	/** Where that Roswaal object is, and the settings of the effect it is directly inside. */
	roswaalPlace?: RoswaalPlace;
	parentSection?: RoswaalSection | null;
	edits?: Edits;
}) {
	const groups = useMemo(() => {
		// A shape's recipe is for Shapes to change: `EditShapes` stands for it.
		const found = groupProperties(
			properties.filter((p) => !(p.category === "Attributes" && p.name === FORGET.name)),
		);
		// Shown empty where one can be added, so there is somewhere to add it.
		for (const [category, can] of [
			["Attributes", edits?.addAttribute],
			["Tags", edits?.addTag],
		] as const) {
			if (can && !found.some(([c]) => c === category)) found.push([category, []]);
		}
		return found;
	}, [properties, edits?.addAttribute, edits?.addTag]);
	const [shut, setShut] = useState<ReadonlySet<string>>(new Set());

	if (groups.length === 0 && !roswaal)
		return <p className="place-note">No properties Roswaal reads.</p>;
	return (
		<div className="place-groups place-instance-groups">
			{roswaal && (
				<RoswaalSettings
					section={roswaal}
					edits={edits}
					place={roswaalPlace}
					parentSection={parentSection}
					path={path}
				/>
			)}
			{groups.map(([category, list]) => (
				<div className="place-group" key={category}>
					<SectionHead
						title={category}
						count={propertyCount(list)}
						open={!shut.has(category)}
						onToggle={() =>
							setShut((was) => {
								const next = new Set(was);
								if (next.has(category)) next.delete(category);
								else next.add(category);
								return next;
							})
						}
					>
						{category === "Attributes" && edits?.addAttribute && (
							<AddButton title="Add an attribute" onClick={() => void edits.addAttribute?.()} />
						)}
						{category === "Tags" && edits?.addTag && (
							<AddButton title="Add a tag" onClick={() => void edits.addTag?.()} />
						)}
					</SectionHead>
					{edits?.refused &&
						((category === "Attributes" && edits.refused.name === ATTRIBUTES) ||
							(category === "Tags" && edits.refused.name === TAGS)) && (
							<p className="place-prop-refused" role="alert">
								{edits.refused.message}
							</p>
						)}
					{shut.has(category) ? null : category === "Tags" ? (
						<div className="place-tags">
							{list.map((p) => (
								<span className="place-tag" key={p.name}>
									{p.name}
									{edits?.removeTag && (
										<button
											className="place-tag-remove"
											title={`Remove the tag ${p.name}`}
											aria-label={`Remove the tag ${p.name}`}
											disabled={edits.busy !== null}
											onClick={() => void edits.removeTag?.(p.name)}
										>
											<Icon name="close" size={10} />
										</button>
									)}
								</span>
							))}
						</div>
					) : (
						list.flatMap((p, i) => [
							// A value shown as several rows: its name once, above its parts.
							p.group && list[i - 1]?.group !== p.group && (
								<div
									key={`${p.group}:group`}
									className="place-prop place-prop-group"
									title={`${p.member ?? p.group}: ${p.type}. Drag onto a graph for a Get Member.`}
									draggable
									onDragStart={(e) =>
										dragOut(e, { path, className, property: p.member ?? p.group })
									}
								>
									<span className="place-prop-name">{p.group}</span>
								</div>
							),
							<div
								className={cx(
									"place-prop",
									p.sub && "place-prop-sub",
									edits && p.edit && "place-prop-editable",
									edits && !p.edit && "place-prop-readonly",
									edits && FIELDS_ACROSS.has(p.edit?.kind ?? "") && "place-prop-fields",
									edits && sliderOf(className, p) && "place-prop-slider",
									category === "Attributes" &&
										edits?.removeAttribute &&
										!/^RBX/i.test(p.name) &&
										"place-prop--removable",
								)}
								key={p.name}
								title={
									category !== "Attributes" && readOnlyToScripts(className, p.member ?? p.name)
										? `${p.member ?? p.name}: ${p.type}. Drag onto a graph for a Get Member. Read-only: a script can read it, not set it.`
										: `${p.member ?? p.name}: ${p.type}. Drag onto a graph for a Get Member${ifKeyed("; hold Ctrl as you drop to set it")}.`
								}
								draggable
								onPointerDown={holdStill}
								onDragStart={(e) =>
									// A slider field's scrub is not a drag of its row.
									sliderHeld()
										? e.preventDefault()
										: dragOut(
												e,
												category === "Attributes"
													? { path, className, attribute: p.name }
													: { path, className, property: p.member ?? p.name },
											)
								}
							>
								<span className="place-prop-name">{p.sub ?? p.name}</span>
								<span className="place-prop-value">
									{edits && p.edit ? (
										<PropEditor
											// A slider keeps its field, and the keys, through a run of changes.
											key={
												isSequence(p.edit)
													? // Its editor stays open through what it changes, on this instance.
														`${owner}:${p.name}`
													: sliderOf(className, p)
														? p.name
														: `${p.name}:${p.value}:${edits.shown?.name === p.name ? JSON.stringify(edits.shown.value) : ""}`
											}
											property={p}
											edit={
												edits.shown?.name === p.name
													? { ...p.edit, value: edits.shown.value as typeof p.edit.value }
													: p.edit
											}
											busy={edits.busy === p.name}
											begin={edits.begin}
											commit={(value, how, beside) => edits.commit(p, value, how, beside)}
											clear={p.edit.kind === "color" ? clearnessOf(p, properties) : undefined}
											onGo={p.ref !== undefined ? () => onPick(p.ref!) : undefined}
											range={sliderOf(className, p)}
											items={owner === undefined ? undefined : [owner]}
											owner={owner}
											ownerName={path[path.length - 1]}
										/>
									) : (
										<>
											<span className="place-prop-shown">
												{p.color && !isSequence(p.edit) && (
													<span className="place-swatch" style={{ background: p.color }} />
												)}
												{p.ref !== undefined ? (
													<button className="place-ref" onClick={() => onPick(p.ref!)}>
														<Icon name="instance" size={12} />
														{p.value}
													</button>
												) : p.auto ? (
													<AutoParent parent={p.auto} />
												) : (
													<PropShown property={p} />
												)}
											</span>
											{edits && <ReadOnlyMark />}
										</>
									)}
								</span>
								{category === "Attributes" && edits?.removeAttribute && !/^RBX/i.test(p.name) && (
									<button
										className="place-prop-remove"
										title={`Remove the attribute ${p.name}`}
										aria-label={`Remove the attribute ${p.name}`}
										disabled={edits.busy !== null}
										onClick={() => void edits.removeAttribute?.(p.name)}
									>
										<Icon name="close" size={11} />
									</button>
								)}
								{edits?.refused?.name === p.name && (
									<span className="place-prop-refused" role="alert">
										{edits.refused.message}
									</span>
								)}
							</div>,
						])
					)}
				</div>
			))}
		</div>
	);
}

/** A setting's number as its row shows it: to the thousandth, which is what a weight is written to. */
function settingText(value: number): string {
	return String(+value.toFixed(3));
}

/**
 * Which of a Roswaal class's headings are open, by class and heading: kept
 * while the editor is open, as every object of the class shares them, and
 * not stored. The first heading, and any its class opens (`open`), is
 * open until it is shut.
 */
const CATEGORY_OPEN = new Map<string, boolean>();

/** A heading's fold, for the class's objects in every Properties panel. */
function useCategoryFolds(className: string): {
	isOpen: (category: string, index: number) => boolean;
	toggle: (category: string, index: number) => void;
} {
	const [, redraw] = useReducer((n: number) => n + 1, 0);
	const opens = ROSWAAL_CLASSES[className]?.categories;
	const isOpen = (category: string, index: number) =>
		CATEGORY_OPEN.get(`${className}:${category}`) ??
		(index === 0 || opens?.find((c) => c.name === category)?.open === true);
	return {
		isOpen,
		toggle: (category, index) => {
			CATEGORY_OPEN.set(`${className}:${category}`, !isOpen(category, index));
			redraw();
		},
	};
}

/** One chosen by name in the menu at the hand, which brought the row out: taken as the row's own list takes it. */
function PresetTaker(props: {
	className: string;
	presets: readonly RoswaalPreset[];
	values: Readonly<Record<string, RoswaalValue>>;
	kept: Readonly<Record<string, RoswaalValue>> | null;
	edits: Edits;
	keepOwn: () => void;
}) {
	const latest = useRef(props);
	latest.current = props;
	const { className } = props;
	useEffect(() => {
		const take = async () => {
			const { edits, keepOwn, values, kept, presets } = latest.current;
			const name = presetAsked(className);
			const choice = name && presetChoice(name, className, presets, values, kept);
			if (!choice || !(await edits.begin())) return;
			if (choice.keep) keepOwn();
			await edits.applyPreset(className, choice.apply);
		};
		void take();
		return onPresetAsked(() => void take());
	}, [className]);
	return null;
}

/**
 * A Roswaal object's settings of its own, as the preset row's Custom keeps
 * them (`presetCustom.ts`): in this browser, by the open project and the
 * object's class and path. `keepOwn` keeps `values` where they match no
 * preset, before a preset or Defaults replaces them. Without a path, or
 * for a class with no presets, nothing is kept.
 */
function useKeptCustom(
	className: string,
	path: readonly string[] | undefined,
	values: Readonly<Record<string, RoswaalValue>>,
): { kept: Readonly<Record<string, RoswaalValue>> | null; keepOwn: () => void } {
	const project = api.projectRoot() ?? "";
	// Only an object with presets has a Custom to keep for.
	const object = path && presetsFor(className).length > 0 ? customObjectKey(className, path) : null;
	const version = useSyncExternalStore(onKeptCustom, keptVersion, keptVersion);
	const kept = useMemo(
		() => (object && version >= 0 ? keptCustom(project, object, className) : null),
		[project, object, className, version],
	);
	return {
		kept,
		keepOwn: () => {
			if (object && presetShown(className, values) === null)
				keepCustom(project, object, className, values);
		},
	};
}

/**
 * A Roswaal object's presets, as a list that applies one: an action and not
 * a setting, so the place keeps only the attributes written. It shows the
 * preset the values are (`presetShown`): Defaults where every setting is at
 * its default, and Custom where they match no preset.
 *
 * Defaults and Custom are always listed. Defaults writes what Reset does.
 * Custom puts back the object's own settings, as they were before a preset
 * or Defaults last replaced them (`useKeptCustom`), and is dimmed while
 * none are kept.
 */
export function PresetRow({
	className,
	presets,
	values,
	edits,
	refusal,
	kept,
	keepOwn,
}: {
	className: string;
	presets: readonly RoswaalPreset[];
	values: Readonly<Record<string, RoswaalValue>>;
	edits: Edits;
	refusal: ReactNode;
	kept: Readonly<Record<string, RoswaalValue>> | null;
	keepOwn: () => void;
}) {
	const shown = presetShown(className, values);
	const current =
		shown === null ? CUSTOM_CHOICE : shown === DEFAULTS_PRESET ? DEFAULTS_CHOICE : shown.name;
	return (
		<div
			className="place-prop place-prop-editable"
			title="Sets every setting but Enabled: the preset's values, and the default for the rest"
		>
			<PresetTaker {...{ className, presets, values, kept, edits, keepOwn }} />
			<span className="place-prop-name">{PRESET}</span>
			<span className="place-prop-value">
				<select
					className="tb place-edit-field"
					value={current}
					disabled={edits.busy !== null}
					aria-label={`Preset, now ${shown?.name ?? "Custom"}`}
					onChange={async (e) => {
						const choice = presetChoice(e.target.value, className, presets, values, kept);
						if (!choice || !(await edits.begin())) return;
						if (choice.keep) keepOwn();
						await edits.applyPreset(className, choice.apply);
					}}
				>
					<option value={DEFAULTS_CHOICE} title="Every setting but Enabled at its default">
						Defaults
					</option>
					<option
						value={CUSTOM_CHOICE}
						disabled={!kept}
						title={
							kept
								? "This object's own settings, as they were before a preset replaced them"
								: "None kept yet: this object's own settings are kept when a preset or Defaults replaces them"
						}
					>
						Custom
					</option>
					{presets.map((preset) => (
						<option key={preset.name} value={preset.name} title={preset.description}>
							{preset.name}
						</option>
					))}
				</select>
			</span>
			{refusal}
		</div>
	);
}

/**
 * A heading among a Roswaal object's settings: its fold, name and count,
 * and while it is shut a dot where it holds a setting away from its default.
 */
function CategoryHead({
	name,
	count,
	open,
	changed,
	onToggle,
}: {
	name: string;
	count: number;
	open: boolean;
	changed: boolean;
	onToggle: () => void;
}) {
	return (
		<button type="button" className="roswaal-category-head" aria-expanded={open} onClick={onToggle}>
			<Icon name="chevron" size={12} className="pane-fold" />
			<span className="roswaal-category-name">{name}</span>
			<span className="pane-count">{count}</span>
			{!open && changed && (
				<span
					className="roswaal-category-changed"
					title="Holds settings away from their defaults"
				/>
			)}
		</button>
	);
}

/**
 * A Roswaal object's settings, above the Folder's own properties and headed
 * by its class: a tick for a boolean, a slider across a number's range, a
 * list of Enum.Material's names by name for a material, a colour's field for
 * a colour, and for materials a row each, the material picked from
 * Enum.Material and its weight a slider. Each change is the one attribute written (`settingWrite`),
 * which the Attributes section below goes on showing as it is.
 *
 * Above them, a line where the 3D view would not draw it, saying why
 * (`roswaalDrawn.ts`). A class with headings (`categories`) has its
 * settings under them, each folding. A setting the others' values leave
 * doing nothing (`appliesWhen`) is dimmed, and says when it is used. A
 * setting away from its default is marked, with a button that puts it back;
 * the heading's Reset puts back all but Enabled, as a preset is applied.
 *
 * A class this Roswaal does not know has no settings to show: a line says so,
 * and the Folder is shown as any other.
 */
export function RoswaalSettings({
	section,
	edits,
	place,
	parentSection,
	path,
}: {
	section: RoswaalSection;
	edits?: Edits;
	/** Where it is in the place; unknown for a target made without the outline. */
	place?: RoswaalPlace;
	/** Its path of names in the place, for the settings its preset row's Custom keeps. */
	path?: readonly string[];
	/** The settings of the effect it is directly inside, for a material's object. */
	parentSection?: RoswaalSection | null;
}) {
	const [open, setOpen] = useState(true);
	const switches = { roswaalObjects: useRoswaalObjects(), sketchbookEffect: useSketchbookEffect() };
	const drawing = useEffectsView();
	const folds = useCategoryFolds(section.className);
	const { known } = section;
	const presets = known ? presetsFor(known.name) : [];
	// The first setting the place holds no attribute for, if any.
	const unstored = section.fields.find((field) => !field.stored);
	const values: Record<string, RoswaalValue> = {};
	for (const field of section.fields) values[field.setting.name] = field.value;
	const custom = useKeptCustom(section.className, path, values);
	if (!known)
		return (
			<p className="place-note">
				{section.className
					? `This Roswaal does not know the Roswaal class ${section.className}. It is shown as the Folder it is.`
					: "A Roswaal object with no RoswaalClass. It is shown as the Folder it is."}
			</p>
		);
	const byName = new Map(section.fields.map((field) => [field.setting.name, field]));
	// Said only of a view that has started: before, nothing is known of it.
	const view = drawing?.backend ? drawing : null;
	const notDrawn = objectNotDrawn(known.name, values, switches, view, {
		within: place?.within,
		parentClass: place ? (place.parentClass ?? "") : undefined,
		...(section.drawnInstead ? { drawnInstead: section.drawnInstead } : {}),
		...(place?.parentInstanceClass ? { parentInstanceClass: place.parentInstanceClass } : {}),
		...(section.clouds ? { clouds: section.clouds } : {}),
		...(section.cloudLayer !== undefined ? { cloudLayer: section.cloudLayer } : {}),
		...(section.hostDrawn !== undefined ? { hostDrawn: section.hostDrawn } : {}),
		...(section.water ? { water: section.water } : {}),
		...(section.drawnEffect !== undefined
			? { effect: section.drawnEffect && { values: section.drawnEffect.values } }
			: {}),
		...(parentSection
			? {
					parentValues: Object.fromEntries(
						parentSection.fields.map((f) => [f.setting.name, f.value]),
					),
					...(parentSection.drawnInstead ? { parentDrawnInstead: parentSection.drawnInstead } : {}),
				}
			: {}),
	});
	// Materials' objects inside may hold some settings for themselves: with
	// none known of, any might.
	// A style anywhere in the place may stand in for an effect's settings on its parts.
	const standIns = standInsFor(
		known,
		place
			? [...place.childClasses, ...(place.styled ? ["SketchbookStyle"] : [])]
			: Object.keys(ROSWAAL_CLASSES),
	);
	const allDefault = known.settings.every(
		(setting) => PRESET_KEEPS.includes(setting.name) || atDefault(setting, values[setting.name]),
	);
	const refusal = (name: string) =>
		edits?.refused?.name === name && (
			<span className="place-prop-refused" role="alert">
				{edits.refused.message}
			</span>
		);
	/**
	 * A boolean's tick, a number's slider, a colour's field or a material's
	 * list, drawn by the field a property of that kind has. A material is
	 * listed as an enum is, by its items' numbers, and written as its name;
	 * an enum setting's own items (`choices`) the same way.
	 */
	const field = (
		label: string,
		busyAs: string,
		value: boolean | number | string | readonly number[],
		range: SliderRange | null,
		write: (value: boolean | number | string | number[], how?: SlideHow) => Promise<void>,
		choices?: { name: string; value: number }[],
	) => {
		const text =
			typeof value === "number"
				? settingText(value)
				: typeof value === "object"
					? value.join(", ")
					: String(value);
		if (!edits)
			return (
				<span className="place-prop-shown">
					<PropValue value={text} />
				</span>
			);
		const items = typeof value === "string" ? (choices ?? materialChoices(value)) : undefined;
		const edit: PropertyEdit =
			typeof value === "string"
				? {
						stored: label,
						attribute: true,
						kind: "enum",
						enum: choices ? label : "Material",
						value: items!.find((item) => item.name === value)!.value,
						items,
					}
				: typeof value === "object"
					? { stored: label, attribute: true, kind: "color", value: [...value] }
					: {
							stored: label,
							attribute: true,
							kind: typeof value === "number" ? "number" : "bool",
							value,
						};
		return (
			<PropEditor
				// A slider keeps its field, and the keys, through a run of changes.
				key={range ? label : `${label}:${text}`}
				property={{
					name: label,
					type: typeof value === "object" ? "Color3" : typeof value,
					value: text,
					category: known.name,
					edit,
				}}
				edit={edit}
				busy={edits.busy === busyAs}
				begin={edits.begin}
				commit={(next, how) =>
					write(
						items
							? (items.find((item) => item.value === next)?.name ?? (value as string))
							: (next as boolean | number | number[]),
						how,
					)
				}
				range={range}
			/>
		);
	};
	/** The button that puts one setting back to its default, on a row away from it. */
	const resetButton = (setting: RoswaalSetting) =>
		edits && (
			<button
				type="button"
				className="place-prop-remove place-prop-reset"
				title={`Reset ${setting.name} to its default`}
				aria-label={`Reset ${setting.name} to its default`}
				disabled={edits.busy !== null}
				onClick={async () => {
					if (await edits.begin()) await edits.setRoswaal(setting, setting.default);
				}}
			>
				<Icon name="undo" size={11} />
			</button>
		);
	/** A setting's row, or a materials setting's rows. */
	const rows = ({ setting, value }: RoswaalField) => {
		const changed = !atDefault(setting, value);
		const unmet = unmetConditions(setting, values, standIns);
		// A style's setting that is a part's, on clouds, or the other way about.
		const elsewhere =
			setting.appliesTo &&
			!appliesInHolder(setting, place?.parentClass || place?.parentInstanceClass)
				? usedOnText(setting.appliesTo)
				: null;
		const idle = elsewhere !== null || unmet.length > 0;
		const why = elsewhere ?? usedWhenText(unmet);
		// The condition is said in the row as well, where a touch screen reads it.
		const title = idle ? `${why} ${setting.description}` : setting.description;
		if (setting.kind !== "materials") {
			const range =
				setting.kind === "number" ? { min: setting.min, max: setting.max, soft: false } : null;
			return [
				<div
					key={setting.name}
					className={cx(
						"place-prop",
						edits ? "place-prop-editable" : "place-prop-readonly",
						edits && range && "place-prop-slider",
						edits && changed && "place-prop--removable",
						changed && "place-prop--changed",
						idle && "place-prop--idle",
					)}
					title={title}
				>
					<span className="place-prop-name">{settingLabel(setting)}</span>
					<span className="place-prop-value">
						{field(
							setting.name,
							setting.name,
							value as boolean | number | string | readonly number[],
							range,
							(next, how) => edits!.setRoswaal(setting, next, how),
							setting.kind === "enum" ? enumChoices(setting) : undefined,
						)}
					</span>
					{changed && resetButton(setting)}
					{idle && <span className="place-prop-why">{why}</span>}
					{refusal(setting.name)}
				</div>,
			];
		}
		const weights = value as Readonly<Record<string, number>>;
		const names = materialNames();
		const free = names.filter((name) => !Object.hasOwn(weights, name));
		const busy = edits?.busy === setting.name;
		return [
			<div
				key={setting.name}
				className={cx(
					"place-prop place-prop-group",
					edits && "place-prop-editable",
					edits && changed && "place-prop--removable",
					changed && "place-prop--changed",
					idle && "place-prop--idle",
				)}
				title={title}
			>
				<span className="place-prop-name">{setting.name}</span>
				<span className="place-prop-value">
					{edits && free.length > 0 && (
						<AddButton
							title="Add a material that reflects"
							onClick={async () => {
								if (!busy && (await edits.begin()))
									await edits.setRoswaal(setting, withMaterialAdded(weights, names));
							}}
						/>
					)}
				</span>
				{changed && resetButton(setting)}
				{idle && <span className="place-prop-why">{why}</span>}
				{refusal(setting.name)}
			</div>,
			...materialRows(weights).map(({ material, weight }) => (
				<div
					key={`${setting.name}:${material}`}
					className={cx(
						"place-prop place-prop-sub",
						edits
							? "place-prop-editable place-prop-slider place-prop--removable"
							: "place-prop-readonly",
					)}
					title={`${material}: reflects at least this much, from 0 to 1.`}
				>
					<span className="place-prop-name">
						{edits ? (
							<select
								className="tb place-edit-field"
								value={material}
								disabled={busy}
								aria-label={`Material, now ${material}`}
								onChange={async (e) => {
									const list = e.target;
									const to = list.value;
									if (await edits.begin())
										await edits.setRoswaal(setting, withMaterialNamed(weights, material, to));
									// Not allowed: the list shows what the place holds.
									else list.value = material;
								}}
							>
								{[material, ...free].map((name) => (
									<option key={name} value={name}>
										{name}
									</option>
								))}
							</select>
						) : (
							material
						)}
					</span>
					<span className="place-prop-value">
						{field(
							`${material} weight`,
							setting.name,
							weight,
							{ min: 0, max: 1, soft: false },
							(next, how) =>
								edits!.setRoswaal(
									setting,
									withMaterialWeight(weights, material, next as number),
									how,
								),
						)}
					</span>
					{edits && (
						<button
							className="place-prop-remove"
							title={`Remove ${material}`}
							aria-label={`Remove ${material}`}
							disabled={edits.busy !== null}
							onClick={async () => {
								if (await edits.begin())
									await edits.setRoswaal(setting, withoutMaterial(weights, material));
							}}
						>
							<Icon name="close" size={11} />
						</button>
					)}
				</div>
			)),
		];
	};
	const fieldsOf = (settings: readonly RoswaalSetting[]) =>
		settings.flatMap((setting) => {
			const found = byName.get(setting.name);
			return found ? rows(found) : [];
		});
	return (
		<div className="place-group">
			<SectionHead
				title={known.name}
				count={known.settings.length}
				hint={known.description}
				open={open}
				onToggle={() => setOpen((was) => !was)}
			>
				{edits && (
					// As a preset is applied: one step to undo, Enabled left as it is.
					<button
						type="button"
						className="tb pane-add"
						title="Reset every setting but Enabled to its default"
						disabled={edits.busy !== null || allDefault}
						onClick={async () => {
							if (!(await edits.begin())) return;
							// As Defaults in the preset row: settings of its own kept for Custom.
							custom.keepOwn();
							await edits.resetRoswaal(known.name);
						}}
					>
						<Icon name="undo" size={13} />
						Reset
					</button>
				)}
			</SectionHead>
			{open && refusal(RESET)}
			{open && notDrawn && (
				<p className="place-note roswaal-not-drawn" role="status">
					{notDrawnText(known.name, notDrawn)}
					{notDrawn.why === "effectNotDrawn" && (
						// Its effect's own reason, which is the one to act on.
						<span className="roswaal-not-drawn-why">
							{notDrawnText(notDrawn.effect, notDrawn.because)}
						</span>
					)}
				</p>
			)}
			{open && edits && unstored && (
				// One made before every setting was written (canary.409): writing
				// one at its default writes the rest too (withEverySetting).
				<p className="place-note">
					{unstored.setting.name} and others are not stored yet, and read as their defaults.{" "}
					<button
						type="button"
						className="tb"
						disabled={edits.busy !== null}
						title="Write each setting as an attribute, at the value shown, for scripts to read"
						onClick={async () => {
							if (await edits.begin()) await edits.setRoswaal(unstored.setting, unstored.value);
						}}
					>
						Store all settings
					</button>
				</p>
			)}
			{open && edits && presets.length > 0 && (
				<PresetRow
					className={known.name}
					presets={presets}
					values={values}
					edits={edits}
					refusal={refusal(PRESET)}
					kept={custom.kept}
					keepOwn={custom.keepOwn}
				/>
			)}
			{open &&
				settingGroups(known).map((group, index) => {
					if (group.category === null)
						return <Fragment key=":flat">{fieldsOf(group.settings)}</Fragment>;
					const category = group.category;
					const shown = folds.isOpen(category, index);
					return (
						<div className="roswaal-category" key={category}>
							<CategoryHead
								name={category}
								count={group.settings.length}
								open={shown}
								changed={group.settings.some((s) => !atDefault(s, values[s.name]))}
								onToggle={() => folds.toggle(category, index)}
							/>
							{shown && fieldsOf(group.settings)}
						</div>
					);
				})}
		</div>
	);
}

/** A value as it is first put in its field: a float to the digits it holds. */
function fieldText(edit: PropertyEdit, type: string): string {
	const v = edit.value;
	if (edit.kind === "color") return (v as number[]).map(Math.round).join(", ");
	if (edit.kind === "number" && type === "Float32")
		return String(Number((v as number).toPrecision(7)));
	return String(v);
}

/** What a field holds, as the value to write; or why it is not one. */
export function parseField(
	edit: PropertyEdit,
	name: string,
	text: string,
): { value: unknown } | { why: string } {
	const t = text.trim();
	switch (edit.kind) {
		case "string":
			return { value: text };
		case "color": {
			const parts = t
				.split(/[\s,]+/)
				.filter(Boolean)
				.map(Number);
			// A float keeps a fraction; one that goes past 1 is over 255 here.
			const fits = (c: number) =>
				c >= 0 &&
				(edit.keeps ? Number.isFinite(c) : Number.isInteger(c)) &&
				(c <= 255 || edit.keeps === "float");
			return parts.length === 3 && parts.every(fits)
				? { value: parts }
				: {
						why:
							edit.keeps === "float"
								? `${name} is three numbers, 255 being 1`
								: `${name} is three numbers from 0 to 255`,
					};
		}
		default: {
			const n = Number(t);
			if (t === "" || !Number.isFinite(n)) return { why: `${name} is a number` };
			if (edit.kind !== "number" && !Number.isInteger(n))
				return { why: `${name} is a whole number` };
			const why = edit.scales && scaleProblem(n);
			return why ? { why } : { value: n };
		}
	}
}

/** The transparency a colour property is seen through, by its name; "" where a class calls it that alone. */
const CLEARNESS =
	/^(Fill|Outline|Surface|Background|TextStroke|Text|Image|ScrollBarImage|Placeholder)?Color3?$/;

/** The Transparency that goes with a colour of the same instance, where it has one that can be changed. */
export function clearnessOf(
	p: PlaceProperty,
	all: readonly PlaceProperty[],
): PlaceProperty | undefined {
	const of = CLEARNESS.exec(p.name);
	if (!of || p.category === "Attributes") return undefined;
	return all.find(
		(one) =>
			one.name === `${of[1] ?? ""}Transparency` &&
			one.edit?.kind === "number" &&
			!one.edit.attribute,
	);
}

/** A component as it is first put in its field: whole, or a float to the digits it holds. */
const componentText = (n: number, whole: boolean) =>
	whole ? String(n) : String(Number(n.toPrecision(7)));

/** The degrees of an orientation, to the thousandth Properties shows. */
const degrees = (n: number) => {
	const r = Math.round(n * 1000) / 1000;
	return Object.is(r, -0) ? 0 : r;
};

interface FieldRow {
	fields: string[];
	texts: string[];
	whole: boolean[];
}

/**
 * A vector's components, or one part of a CFrame -- its position or its
 * orientation, each on the row of that name -- a field each, always there.
 * Enter in any of them writes them all, Escape puts them back, and leaving
 * the group writes them. A CFrame's orientation is sent only from its own
 * row, so moving a part keeps its rotation exactly.
 */
function FieldsEditor({
	property,
	edit,
	busy,
	write,
	mixedParts,
}: {
	property: PlaceProperty;
	edit: PropertyEdit;
	busy: boolean;
	/** Writes the value, asking first; false when it was not asked for. */
	write: (value: unknown) => Promise<boolean>;
	/**
	 * Several picked: the components whose values differ, empty with "—"
	 * over them. One left so is sent as null, and each keeps its own.
	 */
	mixedParts?: boolean[];
}) {
	const group = useRef<HTMLDivElement>(null);
	// The texts last sent: the blur that follows an Enter does not send them again.
	const sent = useRef<string | null>(null);
	const [why, setWhy] = useState<string | null>(null);

	const cf = edit.kind === "cframe" ? (edit.value as CFrameEdit) : null;
	const turning = cf !== null && property.sub === "Orientation";
	const row: FieldRow = cf
		? turning
			? {
					fields: ["X", "Y", "Z"],
					texts: cf.orientation.map((n) => String(degrees(n))),
					whole: [false, false, false],
				}
			: {
					fields: ["X", "Y", "Z"],
					texts: cf.position.map((n) => componentText(n, false)),
					whole: [false, false, false],
				}
		: {
				fields: edit.fields ?? [],
				texts: (edit.value as number[]).map((n, i) => componentText(n, !!edit.whole?.[i])),
				whole: (edit.fields ?? []).map((_, i) => !!edit.whole?.[i]),
			};
	// Of several picked, a component that differs is empty, "—" over it.
	if (mixedParts) row.texts = row.texts.map((t, i) => (mixedParts[i] ? "" : t));
	const label = cf ? (turning ? "Orientation" : "Position") : undefined;
	const inputs = () => [...(group.current?.querySelectorAll("input") ?? [])];
	const asWas = useNumberFit(group, row.texts);
	const putBack = () => {
		asWas();
		sent.current = null;
		setWhy(null);
	};

	const finish = async () => {
		const texts = inputs().map((input, i) => heldBy(input, row.texts[i]).trim());
		const key = texts.join("\n");
		if (texts.every((t, i) => t === row.texts[i]) || key === sent.current) return;
		const numbers: (number | null)[] = [];
		for (const [i, t] of texts.entries()) {
			const name = label ? `${label} ${row.fields[i]}` : row.fields[i];
			// Left as it was where they differ: each keeps its own (placeMany.ts's `ownValue`).
			if (mixedParts?.[i] && t === "") {
				numbers.push(null);
				continue;
			}
			const n = Number(t);
			if (t === "" || !Number.isFinite(n)) return setWhy(`${name} is a number`);
			if (row.whole[i] && !Number.isInteger(n)) return setWhy(`${name} is a whole number`);
			numbers.push(n);
		}
		sent.current = key;
		const value = !cf
			? numbers
			: turning
				? { position: [...cf.position], orientation: numbers }
				: { position: numbers };
		if (!(await write(value))) putBack();
	};

	return (
		<div
			ref={group}
			className="place-fields"
			onBlur={(e) => {
				if (!group.current?.contains(e.relatedTarget as Node | null)) void finish();
			}}
			onKeyDown={(e) => {
				if (e.key === "Enter") void finish();
				else if (e.key === "Escape") {
					putBack();
					(e.target as HTMLInputElement).select?.();
				}
			}}
		>
			<div className={cx("place-fields-grid", row.fields.length === 4 && "place-fields-four")}>
				{row.fields.map((field, i) => (
					<label className="place-field" key={field}>
						<span>{field}</span>
						<input
							className="tb place-edit-field"
							defaultValue={row.texts[i]}
							placeholder={mixedParts?.[i] ? MIXED : undefined}
							readOnly={busy}
							inputMode="decimal"
							spellCheck={false}
							aria-label={`${property.name} ${field}`}
							onFocus={(e) => e.currentTarget.select()}
							onChange={() => {
								sent.current = null;
								setWhy(null);
							}}
						/>
					</label>
				))}
			</div>
			{why && <span className="place-prop-refused">{why}</span>}
		</div>
	);
}

/** Where a reference's picker says it points at nothing. */
const NOTHING = "none";

/** What an Adornee not set says of the parent the 3D view adorns instead (`autoAdornee`). */
const autoTitle = (parent: string) =>
	`Not set: Roswaal's 3D view adorns the parent, ${parent}. In a game nothing is drawn until Adornee is set.`;

/** An Adornee not set, which Roswaal's 3D view fills in with the parent: nothing in the file. */
function AutoParent({ parent }: { parent: string }) {
	return (
		<span className="place-auto" title={autoTitle(parent)}>
			Auto: Parent
		</span>
	);
}

/**
 * What a reference may point at: every instance in the place of the class
 * the property takes, by its path, grouped under its service, and nothing.
 * A Model's PrimaryPart offers the BaseParts inside the Model; an
 * ObjectValue's Value offers everything.
 */
function RefPicker({
	edit,
	current,
	owner,
	onPick,
	onClose,
}: {
	edit: PropertyEdit;
	current: number | undefined;
	/** The instance that holds the reference, by outline index. */
	owner?: number;
	onPick: (index: number | null) => void;
	onClose: () => void;
}) {
	const outline = currentOutline();
	const found = useMemo(() => {
		const paths: string[] = [];
		const options: string[] = [NOTHING];
		const rootOf: number[] = [];
		const takes = outline ? refAccepts(outline, edit, owner) : () => false;
		outline?.nodes.forEach(([, name, parent], i) => {
			paths[i] = parent < 0 ? name : `${paths[parent]}.${name}`;
			rootOf[i] = parent < 0 ? i : rootOf[parent];
			if (takes(i)) options.push(String(i));
		});
		return { paths, rootOf, options };
	}, [outline, edit, owner]);
	const node = (value: string) => outline?.nodes[Number(value)];
	return (
		<ValuePicker
			what={edit.stored}
			options={found.options}
			value={current === undefined ? NOTHING : String(current)}
			groupOf={(value) =>
				value === NOTHING ? "Nothing" : found.paths[found.rootOf[Number(value)]]
			}
			groupsFirst={["Nothing"]}
			labelOf={(value) => {
				if (value === NOTHING) return "None";
				const path = found.paths[Number(value)];
				const root = found.paths[found.rootOf[Number(value)]];
				return path === root ? path : path.slice(root.length + 1);
			}}
			leadOf={(value) => {
				if (value === NOTHING) return undefined;
				const path = found.paths[Number(value)];
				const root = found.paths[found.rootOf[Number(value)]];
				const name = node(value)?.[1] ?? "";
				return path.slice(root.length + 1, path.length - name.length) || undefined;
			}}
			variant="value-picker-wide"
			detailOf={(value) =>
				value === NOTHING
					? `${edit.stored} points at nothing`
					: `${found.paths[Number(value)]} · ${outline?.classes[node(value)?.[0] ?? 0] ?? ""}`
			}
			onPick={(value) => {
				// Enter on text that matches nothing hands back the text: no instance.
				if (value === NOTHING) onPick(null);
				else if (found.options.includes(value)) onPick(Number(value));
			}}
			onClose={onClose}
		/>
	);
}

/** Where the MaterialVariant picker says a part uses none. */
const NO_VARIANT = "\u0000none";

/**
 * A part's MaterialVariant, as Studio's dropdown has it: None, then each
 * MaterialVariant in the place's MaterialService, narrowed as you type. Text
 * that names none of them is kept as typed, as Studio keeps it.
 */
function VariantPicker({
	edit,
	onPick,
	onClose,
}: {
	edit: PropertyEdit;
	onPick: (name: string) => void;
	onClose: () => void;
}) {
	const variants = edit.variants ?? [];
	const by = new Map(variants.map((v) => [v.name, v]));
	const current = edit.value as string;
	return (
		<ValuePicker
			what="MaterialVariant"
			options={[NO_VARIANT, ...variants.map((v) => v.name)]}
			value={current === "" ? NO_VARIANT : current}
			labelOf={(value) => (value === NO_VARIANT ? "<None>" : value)}
			detailOf={(value) => {
				if (value === NO_VARIANT) return "No MaterialVariant: the material as it is";
				const v = by.get(value);
				return v
					? `For ${v.materialName}: Material is set to ${v.materialName} too`
					: "Not in MaterialService";
			}}
			onPick={(value) => onPick(value === NO_VARIANT ? "" : value)}
			onClose={onClose}
		/>
	);
}

/**
 * A value that can be changed, as its editor from the start, as Studio's
 * Properties has them: a box to tick, a list, a field to type in, a colour, a
 * slider, or a field for each component. One click or tap edits it. Enter or
 * leaving a field writes it; Escape puts it back. Asks first, through
 * `begin`, the first time.
 */
function PropEditor({
	property,
	edit,
	busy,
	begin,
	commit,
	onGo,
	range,
	items,
	owner,
	ownerName,
	mixed = false,
	mixedParts,
	clear,
}: {
	property: PlaceProperty;
	edit: PropertyEdit;
	busy: boolean;
	begin: () => Promise<boolean>;
	commit: (value: unknown, how?: SlideHow, beside?: Beside) => Promise<void>;
	/** For a colour: the Transparency picked with it, as its opacity. */
	clear?: PlaceProperty;
	/** For a reference that points at something: go to it, as one that cannot be changed does. */
	onGo?: () => void;
	/** For a number drawn as a slider: the range its field fills across. */
	range?: SliderRange | null;
	/** For a gradient or a curve: the instances the 3D view shows it on as it is dragged. */
	items?: readonly number[];
	/** For a reference: the instance that holds it, by outline index and by name. */
	owner?: number;
	ownerName?: string;
	/** Several picked, whose values differ: "—" in the field, and a tick neither on nor off. */
	mixed?: boolean;
	/** For a vector or a part of a CFrame of several picked: which components differ. */
	mixedParts?: boolean[];
}) {
	// A reference's picker is open, or a slider is being typed over.
	const [editing, setEditing] = useState(false);
	// A reference picked in the place (refPick.ts): the pick going on, and this
	// field's way of setting it, which ends any of its own as it goes.
	const pickGoing = useRefPick();
	const commitNow = useRef(commit);
	commitNow.current = commit;
	const refNow = useRef(property.ref);
	refNow.current = property.ref;
	const choose = useCallback((index: number) => {
		if (index !== refNow.current) void commitNow.current(index);
	}, []);
	useEffect(() => () => cancelRefPick(choose), [choose]);
	// A list's pick, shown while it is written.
	const [picked, setPicked] = useState<number | null>(null);
	// A DataModel row is being dragged over this reference, or was refused by it.
	const [dropOver, setDropOver] = useState(false);
	const [refused, setRefused] = useState<string | null>(null);
	// A slider typed over: it takes the focus back when its field is done.
	const typed = useRef(false);

	/** Asks, then writes; false when the change was not allowed. */
	const write = useCallback(
		async (value: unknown, beside?: Beside) => {
			if (busy || !(await begin())) return false;
			await commit(value, undefined, beside);
			return true;
		},
		[busy, begin, commit],
	);

	if (edit.kind === "ref") {
		const set = edit.value !== "";
		const picking = pickGoing?.choose === choose;
		// A DataModel row dragged here sets it, when the reference can take it.
		const carriesRow = (e: React.DragEvent) =>
			!busy && Array.from(e.dataTransfer.types).includes(PLACE_REF);
		return (
			<span
				className={cx("place-ref-edit", dropOver && "place-ref-over", refused && "place-refused")}
				title={refused ?? undefined}
				onDragEnter={(e) => {
					if (carriesRow(e)) setDropOver(true);
				}}
				onDragOver={(e) => {
					if (!carriesRow(e)) return;
					e.preventDefault();
					e.dataTransfer.dropEffect = "copy";
				}}
				onDragLeave={(e) => {
					if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropOver(false);
				}}
				onDrop={async (e) => {
					setDropOver(false);
					if (!carriesRow(e)) return;
					e.preventDefault();
					const index = Number(e.dataTransfer.getData(PLACE_REF));
					const outline = currentOutline();
					if (!outline || !Number.isInteger(index) || !outline.nodes[index]) return;
					const cls = outline.classes[outline.nodes[index][0]] ?? "instance";
					if (!refAccepts(outline, edit, owner)(index)) {
						setRefused(`${property.name} cannot take a ${cls}`);
						setTimeout(() => setRefused(null), 2500);
						return;
					}
					setRefused(null);
					if (index !== property.ref && (await begin())) void commit(index);
				}}
			>
				<button
					className="place-edit"
					disabled={busy}
					aria-haspopup="dialog"
					title={
						!set && property.auto
							? autoTitle(property.auto)
							: `Choose ${property.name} from the place's instances`
					}
					onClick={async () => {
						if (await begin()) setEditing(true);
					}}
				>
					{set ? (
						<>
							<Icon name="instance" size={12} />
							<span className="place-ref-name">{edit.value as string}</span>
						</>
					) : property.auto ? (
						<span className="place-auto">Auto: Parent</span>
					) : (
						<span className="place-empty">none</span>
					)}
				</button>
				<button
					type="button"
					className={cx("place-ref place-ref-pick", picking && "on")}
					disabled={busy}
					aria-pressed={picking}
					title={`Pick ${property.name} in the 3D view or DataModel`}
					aria-label={`Pick ${property.name} in the 3D view or DataModel`}
					onClick={async () => {
						if (picking) return cancelRefPick(choose);
						const outline = currentOutline();
						if (!outline || !(await begin())) return;
						startRefPick({
							what: property.name,
							owner: ownerName ?? "",
							wants: aClass(edit.refClass),
							accepts: refAccepts(outline, edit, owner),
							choose,
						});
					}}
				>
					<Icon name="locate" size={12} />
				</button>
				{set && (
					<button
						type="button"
						className="place-ref place-ref-clear"
						disabled={busy}
						title={`Clear ${property.name}`}
						aria-label={`Clear ${property.name}`}
						onClick={() => void write(null)}
					>
						<Icon name="close" size={11} />
					</button>
				)}
				{picking && pickGoing && <RefPickBanner pick={pickGoing} />}
				{onGo && (
					<button
						className="place-ref place-ref-go"
						title={`Go to ${edit.value}`}
						aria-label={`Go to ${edit.value}`}
						onClick={onGo}
					>
						<Icon name="chevron" size={12} rotate={-90} />
					</button>
				)}
				{editing && (
					<RefPicker
						edit={edit}
						current={property.ref}
						owner={owner}
						onPick={(index) => {
							setEditing(false);
							if (index !== (property.ref ?? null)) void commit(index);
						}}
						onClose={() => setEditing(false)}
					/>
				)}
			</span>
		);
	}

	if (edit.variants) {
		const name = edit.value as string;
		return (
			<span className="place-ref-edit place-variant-edit">
				<button
					className="place-edit place-variant"
					disabled={busy}
					aria-label={property.name}
					aria-haspopup="dialog"
					onClick={async () => {
						if (await begin()) setEditing(true);
					}}
				>
					{name === "" ? <span className="place-empty">{"<None>"}</span> : name}
					<Icon name="chevron" size={12} className="place-edit-drop" />
				</button>
				{editing && (
					<VariantPicker
						edit={edit}
						onPick={(picked) => {
							setEditing(false);
							if (picked !== name) void commit(picked);
						}}
						onClose={() => setEditing(false)}
					/>
				)}
			</span>
		);
	}

	// Faces and Axes: a toggle for each face or axis, as Studio's ticks.
	if (edit.kind === "flags") {
		const bits = edit.value as number;
		return (
			<span className="place-flags">
				{(edit.fields ?? []).map((name, i) => {
					const on = ((bits >> i) & 1) === 1;
					return (
						<button
							key={name}
							type="button"
							className={cx("place-flag", on && "on")}
							disabled={busy}
							aria-pressed={on}
							aria-label={`${property.name} ${name}`}
							onClick={() => void write(bits ^ (1 << i))}
						>
							{name}
						</button>
					);
				})}
			</span>
		);
	}

	if (edit.kind === "bool" && mixed) {
		// Neither on nor off: a press turns every one on, as Studio's tick does.
		return (
			<button
				className="place-bool place-edit place-bool-mixed"
				disabled={busy}
				aria-pressed="mixed"
				aria-label={property.name}
				title="On for some, off for others: press to turn it on for every one"
				onClick={() => void write(true)}
			>
				<i aria-hidden>–</i>
				{MIXED}
			</button>
		);
	}

	if (edit.kind === "bool") {
		const on = edit.value === true;
		return (
			<button
				className={cx("place-bool place-edit", on && "on")}
				disabled={busy}
				aria-pressed={on}
				onClick={() => void write(!on)}
			>
				<i aria-hidden>{on ? "✓" : ""}</i>
				{String(on)}
			</button>
		);
	}

	if (isSequence(edit))
		return (
			<SequenceField
				name={property.name}
				edit={edit}
				text={property.value}
				ids={items}
				mixed={mixed}
				begin={begin}
				commit={(keys, how) => commit(keys, how === "keys" ? "keys" : undefined)}
			/>
		);

	if (edit.kind === "vector" || edit.kind === "cframe")
		return (
			<FieldsEditor
				property={property}
				edit={edit}
				busy={busy}
				write={write}
				mixedParts={mixed ? mixedParts : undefined}
			/>
		);

	if (edit.kind === "enum") {
		return (
			<select
				className="tb place-edit-field"
				value={picked ?? (mixed ? "" : (edit.value as number))}
				disabled={busy}
				aria-label={property.name}
				onChange={async (e) => {
					const value = Number(e.target.value);
					setPicked(value);
					try {
						await write(value);
					} finally {
						// Written, the row is drawn afresh; refused, the list shows what the place holds.
						setPicked(null);
					}
				}}
			>
				{mixed && (
					<option value="" disabled>
						{MIXED}
					</option>
				)}
				{(edit.items ?? []).map((item) => (
					<option key={item.value} value={item.value}>
						{item.name}
					</option>
				))}
			</select>
		);
	}

	if (range && !editing && !mixed && (edit.kind === "number" || edit.kind === "int")) {
		return (
			<SliderField
				label={property.name}
				range={range}
				value={edit.value as number}
				text={property.value}
				whole={edit.kind === "int"}
				focus={typed.current}
				begin={begin}
				commit={(value, how) => commit(value, how)}
				onType={async () => {
					if (busy || !(await begin())) return;
					typed.current = true;
					setEditing(true);
				}}
			/>
		);
	}

	return (
		<>
			{(edit.kind === "color" || edit.kind === "brickcolor") && (
				<ColourButton
					property={property}
					edit={edit}
					busy={busy}
					mixed={mixed}
					items={items}
					clear={clear}
					write={write}
				/>
			)}
			<TextEditor
				property={property}
				edit={edit}
				busy={busy}
				range={range}
				// A slider typed over is the slider again once its field is done.
				autoFocus={editing}
				mixed={mixed}
				write={write}
				onDone={editing ? () => setEditing(false) : undefined}
			/>
		</>
	);
}

/**
 * A colour's swatch, which opens the picker beside the panel. The 3D view
 * shows what is picked as it goes; Done writes it once, through `write`,
 * which asks first where nothing has been changed yet, and Cancel puts the
 * view back. A BrickColor is picked by its number.
 */
function ColourButton({
	property,
	edit,
	busy,
	mixed,
	items,
	clear,
	write,
}: {
	property: PlaceProperty;
	edit: PropertyEdit;
	busy: boolean;
	mixed: boolean;
	items?: readonly number[];
	clear?: PlaceProperty;
	write: (value: unknown, beside?: Beside) => Promise<boolean>;
}) {
	const button = useRef<HTMLButtonElement>(null);
	const [picking, setPicking] = useState(false);
	/** Picked, or being picked: shown on the swatch until the place has it. */
	const [shown, setShown] = useState<Rgb | null>(null);
	const brick = edit.kind === "brickcolor" ? (edit.value as number) : undefined;
	const value =
		brick === undefined
			? (edit.value as number[])
			: (brickColorRgb(brick) ?? [0.64, 0.64, 0.65]).map((c) => Math.round(c * 255));
	const seen = clear ? 1 - (clear.edit?.value as number) : undefined;
	const letGo = () => {
		setShown(null);
		previewColour(null);
	};
	const attribute = edit.attribute === true;
	// Gone with the picker open: the row is another instance's now.
	const open = useRef(false);
	open.current = picking;
	useEffect(
		() => () => {
			if (open.current) previewColour(null);
		},
		[],
	);
	return (
		<>
			<button
				ref={button}
				type="button"
				className={cx("place-colour", mixed && !shown && "place-colour-mixed")}
				style={{ "--swatch": hexOfRgb(shown ?? value) } as React.CSSProperties}
				disabled={busy}
				title={`Pick ${property.name}`}
				aria-label={`Pick ${property.name}: ${mixed && !shown ? "values differ" : spokenColour(shown ?? value)}`}
				aria-haspopup="dialog"
				aria-expanded={picking}
				onClick={() => setPicking(true)}
			/>
			{picking && (
				<ColourPicker
					value={value}
					label={property.name}
					anchor={button.current}
					keeps={edit.keeps ?? "bytes"}
					stores={attribute ? undefined : property.name}
					brick={brick}
					opacity={mixed ? undefined : seen}
					onChange={(rgb, { opacity }) => {
						setShown(rgb);
						if (!attribute && items)
							previewColour({
								ids: items,
								property: property.name,
								rgb,
								transparency: opacity === undefined ? undefined : 1 - opacity,
							});
					}}
					onCancel={() => {
						setPicking(false);
						letGo();
					}}
					onCommit={(rgb, picked) => {
						setPicking(false);
						const to = brick === undefined ? rgb : picked.brick;
						const beside =
							clear && picked.opacity !== undefined && picked.opacity !== seen
								? { property: clear, value: +(1 - picked.opacity).toFixed(2) }
								: undefined;
						const same = brick === undefined ? rgb.join() === value.join() : to === brick;
						// Of several that differ, the one shown is set on every one too.
						if (!mixed && same && !beside) return letGo();
						setShown(rgb);
						// Written, the scene on its way takes over from the preview;
						// refused, `run` has let it go; not asked for, it goes here.
						void write(to, beside).then((sent) => (sent ? setShown(null) : letGo()));
					}}
				/>
			)}
		</>
	);
}

/**
 * A field that is the value, typed over in place: a number, text, or a
 * colour's three numbers. Enter or leaving it writes it; Escape puts it back.
 */
function TextEditor({
	property,
	edit,
	busy,
	range,
	autoFocus,
	mixed = false,
	write,
	onDone,
}: {
	property: PlaceProperty;
	edit: PropertyEdit;
	busy: boolean;
	range?: SliderRange | null;
	autoFocus: boolean;
	/** Several picked, whose values differ: empty, "—" over it, until something is typed. */
	mixed?: boolean;
	write: (value: unknown) => Promise<boolean>;
	/** For a slider's field: back to the slider. */
	onDone?: () => void;
}) {
	const [why, setWhy] = useState<string | null>(null);
	// The text last sent: the blur that follows an Enter does not send it again.
	const sent = useRef<string | null>(null);
	const initial = mixed ? "" : fieldText(edit, property.type);
	const box = useRef<HTMLSpanElement>(null);
	const number = edit.kind !== "string";
	const asWas = useNumberFit(box, number ? [initial] : []);

	const putBack = (input: HTMLInputElement) => {
		if (number) asWas();
		else input.value = initial;
	};

	const finish = async (input: HTMLInputElement) => {
		const text = number ? heldBy(input, initial) : input.value;
		if (text === initial || text === sent.current) return onDone?.();
		const parsed = parseField(edit, property.name, text);
		if ("why" in parsed) return setWhy(parsed.why);
		// A slider's hard range holds what is typed, as Studio holds Transparency to 0 to 1.
		const value = range ? typedValue(range, parsed.value as number) : parsed.value;
		onDone?.();
		if (range && value === edit.value) return;
		sent.current = text;
		if (!(await write(value))) {
			putBack(input);
			sent.current = null;
		}
	};
	return (
		<>
			<span ref={box} className="place-text">
				<input
					className="tb place-edit-field"
					autoFocus={autoFocus}
					defaultValue={initial}
					readOnly={busy}
					placeholder={mixed ? MIXED : edit.kind === "string" ? "empty" : undefined}
					inputMode={
						edit.kind === "string" ? "text" : edit.kind === "number" ? "decimal" : "numeric"
					}
					spellCheck={false}
					aria-label={property.name}
					aria-invalid={why ? true : undefined}
					{...(why ? { title: why } : {})}
					onFocus={(e) => e.currentTarget.select()}
					onChange={() => {
						sent.current = null;
						setWhy(null);
					}}
					onKeyDown={(e) => {
						if (e.key === "Enter") void finish(e.currentTarget);
						else if (e.key === "Escape") {
							putBack(e.currentTarget);
							sent.current = null;
							setWhy(null);
							if (onDone) onDone();
							else e.currentTarget.select();
						}
					}}
					onBlur={(e) => void finish(e.currentTarget)}
				/>
			</span>
			{why && <span className="place-prop-refused">{why}</span>}
		</>
	);
}
