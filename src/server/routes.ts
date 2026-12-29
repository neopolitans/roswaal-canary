/**
 * The Roswaal API, as a table of handlers rather than a web server.
 *
 * These were Express routes in `app.ts`, and moving them out is what lets the
 * hosted editor exist. The daemon mounts this table on Express; the worker
 * behind the playground calls it directly. Neither has an opinion about what a
 * project is — the rules live in `project.ts`, and `project.ts` runs on a
 * filesystem it is handed (`./host.js`), so there is one implementation of the
 * API and one implementation of the rules underneath it.
 *
 * That matters more than the tidiness. The alternative was a second, browser-
 * shaped copy of these forty-odd handlers, and the two would have disagreed the
 * first time either changed — about which write is refused, about what counts
 * as a pack, about what the tree shows. The web build would then be a tool that
 * behaves *almost* like Roswaal, which is worse for a developer trying it out
 * than one that plainly is not Roswaal at all.
 *
 * What is **not** here is anything that needs a machine: the OS folder picker,
 * revealing a file, handing one to an editor, and inspecting a path before a
 * project is opened. Those arrive as `capabilities`, and a host that cannot do
 * one simply does not pass it — the route then answers 501, which the editor
 * already knows how to read as "drop the button" rather than as a failure.
 */

import { VERSION } from "../cli/version.js";
import { fromBase64, toBase64 } from "../core/base64.js";
import { foldToBlock, foldToExpression } from "../core/fold.js";
import { addHeld, type HeldMemory } from "../core/heldMemory.js";
import { graphNameOf, importLuau, LARGEST_IMPORT } from "../core/import/fromLuau.js";
import type { ImportMode, Rewrites, TopLevelLocals } from "../core/import/modes.js";
import { NEW_PLACE_FILE } from "../core/newProject.js";
import {
	emptyFilesystemMap,
	emptyMap,
	isFilesystemMap,
	type NodeMap,
	parkedOutput,
	SERVED_OUTPUT,
} from "../core/nodemap.js";
import { type VersionQuestion, versionAfterSave } from "../core/projectVersion.js";
import {
	type AttributeEntry,
	attributeEntries,
	attributeNameProblem,
	attributeValue,
	defaultAttribute,
	encodeAttributes,
	encodeTags,
	NEW_ATTRIBUTE_TYPES,
	robloxOwn,
	tagProblem,
	tagsOf,
} from "../core/rbx/attributes.js";
import { isBinaryRbx } from "../core/rbx/binary.js";
import { blankPlaceBytes, blankPlaceXml } from "../core/rbx/blankPlace.js";
import {
	describeInstance,
	fingerprint,
	outlinePlace,
	type PlaceOutline,
	propertyEdit,
	roswaalMark,
	sameOutline,
	withCamera,
	withRoswaalMark,
	withShapeMark,
} from "../core/rbx/browse.js";
import { chunkData, readChunks } from "../core/rbx/chunks.js";
import { documentDifference, sameAsWritten, sameBytes } from "../core/rbx/compare.js";
import {
	ADDED_IF_MISSING,
	applyChecked,
	type CheckedWrite,
	type PropertyWrite,
	storedValue,
	takeChecked,
	takeReadBack,
	unstoredValue,
	withProperty,
	writeProperties,
	writeProperty,
} from "../core/rbx/edit.js";
import {
	changesWhatIsStored,
	heldValue,
	UNSTORED,
	unstoredDefault,
	writeValues,
} from "../core/rbx/editValues.js";
import {
	framesOf,
	isFrame,
	isVector3,
	movedBy,
	sameKind,
	scaledBy,
	scaledTo,
	VALUE_PROPERTIES,
} from "../core/rbx/frames.js";
import {
	SCRIPT_CLASSES,
	pathOf,
	type RbxDocument,
	RbxError,
	type RbxInstance,
	readRbx,
	walk,
} from "../core/rbx/index.js";
import type { Made } from "../core/rbx/instanceArrange.js";
import { readFlow } from "../core/rbx/instanceFlow.js";
import { changeInstances, takeInstanceNote } from "../core/rbx/instanceNote.js";
import { parentProblem } from "../core/rbx/instanceRules.js";
import { ShapesDiffer, type ShapesMade, shapesChange } from "../core/rbx/instanceShapes.js";
import {
	changeProblem,
	type InstanceChange,
	type InstanceRef,
	type KeptDocument,
	placedAt,
} from "../core/rbx/instances.js";
import { isPart, partFrame, type RealTips, readTips, writeTips } from "../core/rbx/instanceTips.js";
import {
	aboveBy,
	inWorkspace,
	modelBox,
	modelTops,
	placeModel,
	readModel,
	writeModel,
} from "../core/rbx/model.js";
import { isModelFile, stampFile } from "../core/rbx/modelName.js";
import { modelFileOf, openModelFile } from "../core/rbx/modelPlace.js";
import {
	type LeftRow,
	leftRows,
	type PlaceReport,
	planPlaceUpdate,
	sameLeftRow,
} from "../core/rbx/placeExport.js";
import { publishName, type Trimmed, trimmable, trimPlace } from "../core/rbx/publishCopy.js";
import { packPieces, unpackPieces } from "../core/rbx/rawPieces.js";
import {
	decodeRaw,
	decodeTree,
	encodeRaw,
	encodeTree,
	type Raw,
	type RawProp,
} from "../core/rbx/rawValue.js";
import { newRoswaalObject, withEverySetting } from "../core/rbx/roswaalEdit.js";
import { roswaalHolder } from "../core/rbx/roswaalObjects.js";
import { convertPlace, leftOutOf, placeFormatOf, writeBinaryPlace } from "../core/rbx/serialize.js";
import { othersIn } from "../core/rbx/sketchFolder.js";
import { isPlacesOwn, readWithSketch, withSketchesIn } from "../core/rbx/sketchPlace.js";
import { studioJson } from "../core/rbx/studioJson.js";
import { legacyBinaryUniqueId } from "../core/rbx/uniqueId.js";
import { isSubclassOf } from "../core/roblox.js";
import { emptyScript, type NodeDef, type NodeScript, type Target } from "../core/schema.js";
import { servicesUsed } from "../core/servicesUsed.js";
import { sketchesFromStudio } from "../core/sketches/fromStudio.js";
import { sketchBeside, sketchNear } from "../core/sketches/near.js";
import { lineCount, type Sketch } from "../core/sketches/sketch.js";
import { readSketch, writeSketch } from "../core/sketches/sketchFile.js";
import { countsInStudio, type StudioCounts, sketchInStudio } from "../core/sketches/toStudio.js";
import { splitDraft, syncbackDraft } from "../core/syncback.js";
import {
	type ExtensionCapabilities,
	extensionAbilities,
	extensionRoutes,
} from "../extensions/server.js";
import { errorMessage, HttpError, UserError } from "./errors.js";
import { exists, walkFiles, writeFileAtomically } from "./files.js";
import { heldPlaces } from "./held.js";
import { fs, path } from "./host.js";
import { makeGraphFolders, makeMapGraphFolders } from "./mapFolders.js";
import { createProject } from "./newProject.js";
import { graphWriters, importGraphPath } from "./outputs.js";
import { graphOfPlaceScript } from "./placeScripts.js";
import { servedMap, syncPackages } from "./packageSync.js";
import { tidyPath, toPosix } from "./paths.js";
import {
	assertNoNameClash,
	assertNotInit,
	buildTree,
	type CompileStep,
	collectBinaries,
	collectMaps,
	collectProject,
	compileAll,
	compileGraph,
	compileMap,
	compileScript,
	copyPackBetween,
	createFolder,
	createPack,
	deletePack,
	deletePackNode,
	duplicatePack,
	editedOutput,
	exportedModuleFunctions,
	exportedTypes,
	exportPlace,
	findOrphanOutputs,
	findPlaceFile,
	findRojoProjects,
	followLinkedFiles,
	freeFileName,
	freePlaceName,
	graphName,
	graphOutputPath,
	importRojoProject,
	initProject,
	linkedFiles,
	listPacks,
	locateFile,
	MODELS_DIR,
	moveEntry,
	moveInLinks,
	nestScript,
	type OpenProject,
	openProject,
	packUsage,
	placeEntries,
	placeReport,
	putLinks,
	putLinksBack,
	readConfig,
	readLinksText,
	readLuaurcFiles,
	readMap,
	readPack,
	readPlaceBytes,
	readScript,
	readText,
	recordSave,
	relink,
	removeOutputs,
	renameEntry,
	renameInLinks,
	safeJoin,
	savePackNode,
	scanProjectPacks,
	setPackRequires,
	staleGraphs,
	unlinkUnder,
	unsyncedGraphs,
	versionQuestionAt,
	versionRefusal,
	writeAbout,
	writeConfig,
	writeLuaurcFile,
	writeMap,
	writePlaceFile,
	writeScript,
	writeSource,
} from "./project.js";
import {
	bytes as bytesOf,
	fields,
	need,
	optionalQuery,
	query,
	type RouteRequest,
	realmOf,
	text,
} from "./request.js";
import { instancePathOf, modulesRequiredBy, projectInstances, requireCycles } from "./requires.js";
import {
	afterMove,
	assertNotLoneInit,
	deleteGraphs,
	flattenIfEmpty,
	followMaps,
	graphsUnder,
	moveMetaFile,
	outputsOf,
} from "./reshape.js";
import { followSketches, readSketches, sketchesOf } from "./sketches.js";
import { addFromWally, installGithub, installZip, packageUses, removePackage } from "./wally.js";

export { type ErrorBody, errorResponse, HttpError, UserError } from "./errors.js";
export type { RouteRequest } from "./request.js";

export type RouteHandler = (req: RouteRequest) => Promise<unknown>;

/**
 * What the machine underneath can do, when there is one.
 *
 * Every member is optional and every absence is answered with a 501 rather than
 * an error, because "this machine cannot do that" is not the caller's fault and
 * is not worth retrying. The daemon passes all four. A browser tab passes none,
 * and the editor drops the buttons — which is the behaviour it already had for
 * a daemon running over SSH with no dialog to show.
 */
export interface HostCapabilities {
	inspect?(root: string): Promise<{
		root: string;
		exists: boolean;
		directory: boolean;
		initialised: boolean;
		/** A folder with nothing in it, where a new project can go. */
		empty?: boolean;
		/** What it compiles for, when it is a project whose roswaal.json reads. */
		target?: Target;
		/** How many graphs it has, likewise. */
		graphs?: number;
		/** Whether it has a place file. */
		place?: boolean;
		/** The tags it was given, for the projects list. */
		tags?: string[];
		/** And its note. */
		note?: string;
	}>;
	browse?(startIn?: string): Promise<string | null>;
	/**
	 * Throws the project away so the host can start from its own beginning.
	 *
	 * Only a host whose project is *its* copy has any business offering this.
	 * The daemon does not pass it: there, the project is a directory somebody
	 * owns, and "start again" would mean deleting their work.
	 */
	reset?(): Promise<void>;
	reveal?(abs: string): Promise<void>;
	edit?(abs: string): Promise<string>;
	/**
	 * Copy a demo that shipped with Roswaal into a project of somebody's own.
	 *
	 * The demos are files on disk beside the tool, and opening one puts the
	 * editor straight onto them — so the first thing anybody does to try a demo
	 * is edit the copy every other user of that install will get. Worse, it is
	 * a copy under version control here, so the edit turns up in `git status`
	 * as a change to the repository rather than as somebody's own work.
	 *
	 * So a demo is taken rather than opened. `dir` is the folder name in
	 * `DEMO_PROJECTS`; `into` is where the developer wants it. What comes back
	 * is the new root, which is what then gets opened.
	 */
	duplicateDemo?(dir: string, into: string): Promise<string>;
	/**
	 * A GitHub repository's archive, `ref` a branch, tag or commit, or "" for
	 * the default branch. The
	 * daemon's alone: GitHub's archive download refuses a web page, so the
	 * hosted editor cannot fetch one and does not offer to.
	 */
	githubDownload?(owner: string, repo: string, ref: string): Promise<Uint8Array>;
	/** This computer's memory, for a page on it: see `systemMemory.ts`. The daemon's alone. */
	memory?(page: PageSystem): SystemMemory | null;
	/** Share View: other devices of the home network look on. The daemon's alone, whose routes it is on (`share/`). */
	share?: true;
}

/** The kind of system a page is on, by Node's names: those the daemon runs on. */
export type PageSystem = "win32" | "darwin" | "linux";

/** A computer's memory, in bytes. `used` is null where the system does not say. */
export interface SystemMemory {
	total: number;
	used: number | null;
}

export interface SessionHooks {
	capabilities?: HostCapabilities;
	/** What the host gives each extension: `src/extensions/server.ts`. */
	extensions?: ExtensionCapabilities;
	/**
	 * The open project changed. `switched` separates "a different project is now
	 * open", which every tab needs to hear about, from "the same project was
	 * reloaded because its packs moved", which is nobody else's business. `by`
	 * is the tab that asked for the switch, where one did.
	 */
	projectChanged?(project: OpenProject, info: { switched: boolean; by?: string }): void;
	/** What the host itself holds in memory beside the session: see `GET /system/held`. */
	held?(): HeldMemory;
	/** One file's turn in a whole-project compile, while it is still running. */
	compileStep?(step: CompileStep): void;
	/**
	 * Where this host keeps the demo projects, if it has them.
	 *
	 * A hook rather than a capability: a capability is something the editor
	 * offers a button for and disables with a reason, and there is nothing to
	 * say about a host that ships no demos except to not offer any. The daemon
	 * has them on disk beside itself and the playground has them on its volume;
	 * which ones exist is the host's to answer because it is the only one that
	 * can see them.
	 *
	 * Returns roots keyed by the folder name in `DEMO_PROJECTS`, so the names
	 * and the runtime chips stay in core and only the paths come from here.
	 */
	demos?(): Promise<Record<string, string>>;
	/**
	 * TESTS ONLY: the version this build says it is, for what is asked before
	 * a project opens and what a save records. The tool's own when absent.
	 */
	version?: string;
	/**
	 * TESTS ONLY (see `CHECKS_EVERY_EDIT`):
	 * whether each place edit kept in the document is held to a reading of the
	 * bytes written. A canary build's does unless told not to; a test says.
	 */
	checkPlaceEdits?: boolean;
	/** TESTS ONLY: how long after the last edit that check runs; a test says 0. */
	checkPlaceEditsAfter?: number;
}

/**
 * Whether a session holds the document it keeps for edits to a reading of
 * the place written, once edits pause (`ApiSession.checkLater`). No build
 * does: canaries did until the 1.1.0 release candidate, and found nothing
 * in the author's use; it cost the whole read an edit no longer makes. A
 * test asks for it with `checkPlaceEdits`, as a second oracle for what it
 * holds. Save and Export still read the place whole (heldToKept).
 */
const CHECKS_EVERY_EDIT = false;

/**
 * The routes that save something of the project's own -- its graphs, maps,
 * packs, files, sketches, settings or place -- after which `roswaal.json` records this
 * build (`savedWith`).
 *
 * Not compiling, whose output any Roswaal can write again: a project compiled
 * in CI, or by an open editor, must not have its settings changed by it. Nor
 * an edit to the place, which writes nothing until `POST /place/save`. That
 * and `POST /wally/add` record it themselves, as they do not always write. Nor
 * `PUT /project/about`, which is a word on the projects list and nothing another
 * Roswaal could misread.
 */
export const SAVES_PROJECT: ReadonlySet<string> = new Set([
	"PUT /project/config",
	"POST /place/copy",
	"POST /place/use",
	"POST /place/new",
	"POST /place/import",
	"POST /place/extract",
	"POST /place/script",
	"PUT /place/sketches",
	"POST /model/add",
	"PUT /luaurc",
	"POST /wally/zip",
	"POST /wally/remove",
	"POST /wally/github",
	"POST /rojo/import",
	"PUT /script",
	"POST /script/create",
	"POST /script/child",
	"POST /script/import",
	"POST /script/recover",
	"POST /script/move",
	"POST /script/delete",
	"PUT /map",
	"POST /map/serve",
	"POST /map/create",
	"POST /folder/create",
	"POST /entry/rename",
	"PUT /source",
	"POST /packs/create",
	"POST /packs/duplicate",
	"POST /packs/delete",
	"POST /packs/import",
	"PUT /packs/node",
	"POST /packs/requires",
	"POST /packs/node/delete",
]);

/** How many versions' outlines are held for an asker to be told its own still stands. */
const OUTLINES_HELD = 4;
/** And how many versions they are found by. */
const OUTLINES_NAMED = 256;
/** How many files are held as they were read: the place, and the model files last worked in. */
const PLACES_HELD = 3;
/** How many versions of model files are held as the places they open as: their bytes alone. */
const MODELS_HELD = 32;
const CHECK_AFTER_MS = 1500;

/** The most brushes with parts of their own in one Make, and letters of one of them. */
const REAL_MOST = { brushes: 64, text: 6_000_000 };
/** The parts of brushes a Make came with, read for a place of `format`: refused where one is no such file. */
function brushParts(from: unknown, format: "binary" | "xml"): Map<string, RealTips> {
	const all = Object.entries(from && typeof from === "object" ? from : {});
	if (all.length > REAL_MOST.brushes) throw new HttpError(400, "Too many brushes at once.");
	return new Map(
		all.map(([name, text]) => {
			if (typeof text !== "string" || text.length > REAL_MOST.text)
				throw new HttpError(400, "The parts of a brush are base64.");
			try {
				return [name, readTips(fromBase64(text), format)];
			} catch (err) {
				throw new HttpError(422, `The parts of a brush could not be read: ${errorMessage(err)}.`);
			}
		}),
	);
}

/**
 * One project open at a time. The editor is a single window over a single
 * repository, so a session registry would be ceremony without a purpose.
 */
export class ApiSession {
	current: OpenProject | null = null;
	/**
	 * A project the host was started on and has not opened: it has to be asked
	 * about first, and there was nobody to ask yet. See `openOrHold`.
	 */
	held: { root: string; version: VersionQuestion } | null = null;

	/**
	 * The place last read, kept while its bytes stay the same: the DataModel
	 * browser asks for one instance at a time, and parsing the place for each
	 * would cost more than every answer together. Each file has its own: the
	 * project's place, and the model files open beside it.
	 */
	private placeHeld(project: OpenProject, file: string): LoadedPlace | null {
		return this.places.get(path.join(project.root, file)) ?? null;
	}
	/** `next` kept as the reading of the file it is of, or with null none; the longest unused let go past PLACES_HELD. */
	private holdPlace(project: OpenProject, file: string, next: LoadedPlace | null): void {
		const key = path.join(project.root, file);
		this.places.delete(key);
		if (next) this.places.set(key, next);
		for (const old of this.places.keys()) {
			if (this.places.size <= PLACES_HELD) break;
			this.places.delete(old);
		}
		for (const watch of this.placeWatchers) watch(next);
	}
	/** Every reading let go: another project's places are not this one's. */
	private letGoOfPlaces(): void {
		this.places.clear();
		this.models.clear();
		for (const watch of this.placeWatchers) watch(null);
	}
	private readonly places = new Map<string, LoadedPlace>();
	/** TESTS ONLY: the reading last used, or null with none held. */
	get place(): LoadedPlace | null {
		return [...this.places.values()].at(-1) ?? null;
	}
	/**
	 * Each model file opened as a place (`modelPlace.ts`), by its file and its
	 * bytes' fingerprint: what its edits begin from, and what it is again after
	 * a save, at the version its edits had.
	 */
	private readonly models = new Map<string, OpenedModel>();
	/** What each model file, as it was last read, holds that is not read, and whether it may be written over. */
	private readonly modelFacts = new Map<string, { unread: readonly string[]; copyOnly: boolean }>();
	/**
	 * Told each time a place above is replaced or let go, so that what an
	 * extension keeps of one place is let go with it: see `ExtensionContext`.
	 */
	private readonly placeWatchers = new Set<(place: LoadedPlace | null) => void>();
	/** TESTS ONLY: the check waiting for edits to pause, and what one found. */
	private pendingCheck: { timer: ReturnType<typeof setTimeout>; run: () => void } | null = null;
	private drift: { root: string; differs: string } | null = null;

	/**
	 * The outline of each version of the place lately read, by project and
	 * stamp: the last OUTLINES_HELD. One who holds an earlier version's
	 * outline and asks for the place (`GET /place`, `known` with
	 * `outline=held`) is told when the outline is that one still, and is not
	 * sent every instance's name again for a change that renamed, added,
	 * moved and removed none: a value set, a drag.
	 */
	private outlines = new Map<string, PlaceOutline>();

	/**
	 * What `GET /place/services` found, kept between asks: the DataModel
	 * browser asks again whenever a file in the project changes, as it does at
	 * every compile. Each Luau file's services by its text, and the place's
	 * scripts' by the place's stamp, so an unchanged file is not parsed again
	 * and an unchanged place's scripts are not decoded again.
	 */
	private servicesByFile = new Map<string, { text: string; names: readonly string[] }>();
	private servicesInPlace: { root: string; stamp: string; names: readonly string[] } | null = null;

	/**
	 * The stamp of each place file as a property change last wrote it. A
	 * change to a file that still holds what was written needs no new backup;
	 * one that has changed since -- Studio saved it, or it was never written
	 * here -- is copied first.
	 */
	private placeWrites = new Map<string, string>();
	/**
	 * Edits a save has written, and the file's stamp it wrote them as: a
	 * change begun from them that is answered after the save is begun from
	 * the save (see `stage`), as one answered during it is (POST /place/save).
	 */
	private readonly savedAs = new WeakMap<NonNullable<PlaceRead["edits"]>, string>();
	/** Edits re-stamped by a failed check before a save (heldToKept), so each stamp is new. */
	private rereadings = 0;

	/**
	 * Each place's edits not saved yet, by its file: the place as they leave
	 * it, which every route reads in place of the file until `POST
	 * /place/save` writes it or `POST /place/revert` lets it go.
	 */
	private unsaved = new Map<string, UnsavedPlace>();

	/**
	 * Graphs whose generated Luau is open as a draft in the code editor, by
	 * the graph's path, and whether a Dynamic compile was held back meanwhile.
	 * A draft is never written to disk; Dynamic mode leaves its graph's file
	 * alone until the draft is applied or discarded, so the text the draft
	 * started from stays the file's.
	 */
	private drafts = new Map<string, { missed: boolean }>();

	/**
	 * Whether a Dynamic compile of this graph should wait for its draft,
	 * noting that one did. For the host's file watcher, which compiles
	 * without asking a route.
	 */
	holdForDraft(relPath: string): boolean {
		const draft = this.drafts.get(toPosix(relPath));
		if (!draft) return false;
		draft.missed = true;
		return true;
	}

	readonly routes: Readonly<Record<string, RouteHandler>>;

	constructor(private readonly hooks: SessionHooks = {}) {
		this.routes = this.build();
	}

	/** The project this request is about, or a 409 saying there is not one. */
	private project(): OpenProject {
		if (!this.current) throw new HttpError(409, "No project is open. Open one first.");
		return this.current;
	}

	/** The capabilities this host passed, by name, for the editor to read. */
	private abilities(): string[] {
		const given = this.hooks.capabilities ?? {};
		return [
			...(Object.keys(given) as (keyof HostCapabilities)[]).filter(
				(name) => given[name] !== undefined,
			),
			...extensionAbilities(this.hooks.extensions),
		].sort();
	}

	private ability<K extends keyof HostCapabilities>(name: K): NonNullable<HostCapabilities[K]> {
		const able = this.hooks.capabilities?.[name];
		if (!able) {
			throw new HttpError(
				501,
				`This copy of Roswaal cannot do that: no ${name} is available here.`,
			);
		}
		return able as NonNullable<HostCapabilities[K]>;
	}

	/** Opens a project and tells the host, which is the only way `current` moves. */
	private async open(root: string, switched: boolean, by?: unknown): Promise<OpenProject> {
		const was = this.current?.root;
		this.current = await openProject(root);
		this.held = null;
		this.drafts.clear();
		// Another project's place is not this one's: let go of it now, not when a place is read next.
		if (was !== root) this.letGoOfPlaces();
		// A project opened with a map of its own -- one imported from Rojo, one
		// made elsewhere -- gets the graph folders its synced folders want, as a
		// new project starts with. A folder that cannot be written opens anyway.
		if (switched) await makeGraphFolders(this.current).catch(() => []);
		// Wally's folders where roswaal.json's packageSync keeps them.
		await syncPackages(this.current).catch(() => []);
		this.hooks.projectChanged?.(this.current, {
			switched,
			...(typeof by === "string" ? { by: by.slice(0, 64) } : {}),
		});
		return this.current;
	}

	/** Reopens the project in place, so a pack change reaches the palette at once. */
	private async reload(): Promise<OpenProject> {
		return this.open(this.project().root, false);
	}

	/**
	 * Opens a project without a request having asked for it.
	 *
	 * For a host that knows which project it is serving before anything is
	 * listening: `roswaal serve <dir>` on the command line, and the playground
	 * mounting its starting project before the editor is rendered. Goes through
	 * the same path a request would, so the hooks fire either way.
	 */
	async openAt(root: string): Promise<OpenProject> {
		return this.open(root, true);
	}

	/**
	 * `openAt`, for a host with an editor to ask in: a project that has to be
	 * asked about first is held, not opened, and the first editor to ask what
	 * is open (`GET /project`) is told of it and asks.
	 */
	async openOrHold(root: string): Promise<OpenProject | null> {
		const version = await versionQuestionAt(path.resolve(root), this.version);
		if (!version) return this.openAt(root);
		this.held = { root: path.resolve(root), version };
		return null;
	}

	/** The version this is, as far as projects are concerned. */
	private get version(): string {
		return this.hooks.version ?? VERSION;
	}

	/**
	 * Refuses a project that has to be asked about first, unless the answer was
	 * yes. The one open already has been, until its record changes: another tab
	 * following the daemon, or the website's page after its worker opened it.
	 */
	private async checkVersion(root: string, accepted: unknown): Promise<void> {
		if (accepted === true) return;
		const resolved = path.resolve(root);
		const version = await versionQuestionAt(resolved, this.version);
		if (!version) return;
		const open = this.current;
		if (open?.root === resolved && open.config.savedWith === version.savedWith) return;
		throw versionRefusal(resolved, version);
	}

	/**
	 * After a save: `roswaal.json` says this build made one. The file is read
	 * only when the record would change, and a record that cannot be written
	 * does not fail the save it follows.
	 */
	private async noteSave(project: OpenProject): Promise<void> {
		const { savedWith } = project.config;
		if (versionAfterSave(savedWith, this.version) === savedWith) return;
		const recorded = await recordSave(project.root, this.version).catch(() => undefined);
		if (recorded === undefined) return;
		project.config.savedWith = recorded;
		// Opened again meanwhile, by a pack that changed.
		if (this.current?.root === project.root) this.current.config.savedWith = recorded;
	}

	private async described(project: OpenProject) {
		return {
			root: project.root,
			config: project.config,
			packErrors: project.packErrors,
			tree: await buildTree(project),
			place: await findPlaceFile(project.root, project.config),
		};
	}

	/**
	 * One change made to the project's place, unsaved: the instance at
	 * `index` in the version `stamp` names, the stored property and value
	 * `change` gives for it, and the instance as it now is. A 409 when the
	 * place has changed since `stamp`.
	 *
	 * Answers with `undo` too: the property and the value it held, which
	 * `POST /place/property` given as `raw` puts back exactly.
	 */
	private async changePlace(
		body: { stamp?: string; index?: number },
		change: (inst: RbxInstance, loaded: LoadedPlace) => { stored: string; value: unknown },
	) {
		const project = this.project();
		this.reportDrift(project);
		const file = await this.fileNamed(project, body);
		if (!file) throw new HttpError(404, "The project has no place file.");
		const stamp = need(text(body.stamp), "stamp");
		const read = await this.placeBytes(project, file);
		const before = read.bytes;
		const loaded = this.placeOf(project, file, read);
		if (stamp !== loaded.stamp || loaded.stamp !== read.stamp)
			throw new HttpError(409, "The place file has changed. Reload it.");
		const inst = typeof body.index === "number" ? loaded.order[body.index] : undefined;
		if (!inst) throw new HttpError(404, `No instance ${body.index} in the place.`);
		if (isModelFile(file) && !inst.parent)
			throw new HttpError(422, `That is ${file} itself, and not an instance in it.`);

		let after: Uint8Array;
		let undo: { property: string; raw: RawProp } | undefined;
		// The property given to the place, where it kept none for the class.
		let given: string | undefined;
		try {
			const { stored, value } = change(inst, loaded);
			// A place that keeps no such property for the class -- attributes,
			// tags, or a Transparency a place Roswaal wrote left out -- gets it,
			// each instance of the class its default, and then the value.
			let bytes = before;
			let doc = loaded.doc;
			let target = inst;
			const missing = unstoredValue(inst, stored);
			// What it held, for the undo: a property it lacked held its default.
			const was = inst.props.get(stored) ?? missing;
			if (was)
				undo = {
					property: stored,
					raw: {
						type: was.type,
						value: encodeRaw(was.value, (other) => loaded.index.get(other) ?? null),
					},
				};
			if (missing) {
				given = stored;
				bytes = withProperty(before, loaded.doc, inst.className, stored, missing);
				doc = readRbx(bytes);
				const again = doc.instances.find((other) => other.ref === inst.ref);
				if (!again) throw new RbxError(`"${inst.name}" was lost giving it ${stored}`);
				target = again;
			}
			// A place just given the property is read back whole, as it always was.
			after = writeProperty(bytes, doc, target, stored, value, { whole: Boolean(missing) });
		} catch (err) {
			if (err instanceof RbxError) throw new HttpError(422, errorMessage(err));
			throw err;
		}
		// What was written, for a place read back whole: a property the place
		// lacked was given to every instance of the class, each its default,
		// which is not always what a reader took an instance without one to
		// hold. Empty attributes and tags are what one without them has.
		const classWide = given && !ADDED_IF_MISSING.has(given) ? inst.className : undefined;
		const now = await this.stage(project, file, read, after, {
			instances: [inst],
			...(classWide ? { className: classWide } : {}),
		});
		const index = now.order.findIndex((other) => other.ref === inst.ref);
		return {
			stamp: now.stamp,
			instance: describeInstance(now.order[index], index, (other) => now.index.get(other), now.doc),
			...this.saveState(project, file),
			...(undo ? { undo } : {}),
		};
	}

	/**
	 * The place's bytes as the editor sees them: with its unsaved edits when
	 * it has some, else the file's. `disk` is the file's stamp either way.
	 * Edits that leave the place as the file has it are no longer unsaved.
	 */
	private async placeBytes(project: OpenProject, file: string): Promise<PlaceRead> {
		if (isModelFile(file)) return this.modelBytes(project, file);
		const disk = await readPlaceBytes(project, file);
		const diskStamp = placeStamp(file, disk);
		const key = path.join(project.root, file);
		const edits = this.unsaved.get(key);
		if (edits && edits.stamp === diskStamp) this.unsaved.delete(key);
		else if (edits) {
			edits.seen = diskStamp;
			return { bytes: edits.bytes, stamp: edits.stamp, disk: diskStamp, edits };
		}
		return { bytes: disk, stamp: diskStamp, disk: diskStamp };
	}

	/**
	 * The file a request about a place is of: a model file it names, by `file`
	 * or by the version it is made on, else the project's place. A version
	 * names its file (`placeStamp`), so a change begun in one file is never
	 * made to another, whichever is in front by the time it is sent; one that
	 * names two is refused. Null where the project has no place.
	 */
	private async fileNamed(
		project: OpenProject,
		named: { file?: unknown; stamp?: unknown },
	): Promise<string | null> {
		const stamp = text(named.stamp);
		const of = stamp === undefined ? undefined : stampFile(stamp);
		const given = text(named.file);
		const asked = given === undefined ? undefined : toPosix(given);
		const file = asked ?? of;
		if (file !== undefined && isModelFile(file)) {
			if (of !== undefined && of !== file)
				throw new HttpError(409, `That is a version of ${of}, and not of ${file}.`);
			// Outside the project is refused, as for any other file.
			safeJoin(project.root, file);
			return file;
		}
		const place = await findPlaceFile(project.root, project.config);
		if (asked !== undefined && asked !== place)
			throw new HttpError(409, `${asked} is not the project's place.`);
		return place;
	}

	/**
	 * `placeBytes`, of a model file: the place it is edited as. The file's
	 * stamp is that place's, so edits undone to the last leave none.
	 */
	private async modelBytes(project: OpenProject, file: string): Promise<PlaceRead> {
		const key = path.join(project.root, file);
		const raw = await readPlaceBytes(project, file).catch(() => null);
		const edits = this.unsaved.get(key);
		let disk = `${file}:`;
		let opened: OpenedModel | undefined;
		if (raw) {
			try {
				opened = this.openModel(project, file, raw);
				disk = opened.stamp;
			} catch (err) {
				// Broken on disk under edits: they are still here, and the page is told it changed.
				if (!edits || !(err instanceof RbxError)) throw err;
				disk = placeStamp(file, raw);
			}
		} else if (!edits)
			throw new HttpError(404, `${file} is not there any more.`, { code: "model-gone" });
		this.modelFacts.set(key, {
			unread: opened?.unread ?? [],
			// One that was written here holds what was not read of the file it came from, as it was.
			copyOnly: Boolean(opened?.unread.length) && this.placeWrites.get(key) !== disk,
		});
		if (edits && edits.stamp === disk) this.unsaved.delete(key);
		else if (edits) {
			edits.seen = disk;
			return { bytes: edits.bytes, stamp: edits.stamp, disk, edits };
		}
		return { bytes: opened!.bytes, stamp: disk, disk };
	}

	/** The model file `raw` holds, as a place: opened once for each version of it. Throws `RbxError`. */
	private openModel(project: OpenProject, file: string, raw: Uint8Array): OpenedModel {
		const key = `${path.join(project.root, file)}\0${fingerprint(raw)}`;
		let opened = this.models.get(key);
		if (!opened) {
			const { bytes, unread } = openModelFile(raw, file);
			opened = { bytes, unread, stamp: placeStamp(file, bytes) };
		}
		this.keepModel(key, opened);
		return opened;
	}

	private keepModel(key: string, opened: OpenedModel): void {
		this.models.delete(key);
		this.models.set(key, opened);
		for (const old of this.models.keys()) {
			if (this.models.size <= MODELS_HELD) break;
			this.models.delete(old);
		}
	}

	/**
	 * Writes a model file: over itself, or with `copy` beside itself under a
	 * name nothing has. `stamp` is the version on screen, and has to be the one
	 * written. A file holding what is not read is written over only where what
	 * it holds is what was written here: see `modelPlace.ts`.
	 */
	private async saveModel(
		project: OpenProject,
		file: string,
		how: { stamp?: string; overwrite?: boolean; copy?: boolean },
	) {
		const read = await this.placeBytes(project, file);
		if (need(text(how.stamp), "stamp") !== read.stamp)
			throw new HttpError(409, `${file} has changed. Try again.`);
		const answer = async (more: object = {}) => ({
			...(await this.placeAnswer(project, file, await this.loadPlace(project, file))),
			...more,
		});
		const { edits } = read;
		if (!edits && how.copy !== true) return answer();
		const key = path.join(project.root, file);
		const mine = this.placeWrites.get(key) === read.disk;
		const { unread, copyOnly } = this.modelFacts.get(key)!;
		if (how.copy !== true) {
			if (copyOnly)
				throw new HttpError(422, `${file} holds what Roswaal can't read: ${unread.join(", ")}.`, {
					code: "model-unread",
				});
			if (edits?.base !== read.disk && how.overwrite !== true)
				throw new HttpError(409, `${file} changed on disk since your edits began.`, {
					code: "place-changed-on-disk",
				});
		}
		if (edits) this.heldToKept(project, file, edits, "saved");
		let after: Uint8Array;
		try {
			after = modelFileOf(read.bytes);
		} catch (err) {
			if (!(err instanceof RbxError)) throw err;
			throw new HttpError(
				500,
				`${file} was not saved: ${errorMessage(err)}. Your changes are still held. Please report this.`,
			);
		}
		if (this.placeOf(project, file, read).doc.instances.length === 1)
			throw new HttpError(422, "There is nothing in it to save.", { code: "model-empty" });

		if (how.copy === true) {
			const base = path.posix.basename(file);
			const dot = base.lastIndexOf(".");
			const copy = await freeFileName(
				project.root,
				path.posix.dirname(file),
				`${base.slice(0, dot)} copy${base.slice(dot)}`,
			);
			// Known as written here before it is: one read at once is not another's.
			const opened = this.openModel(project, copy, after);
			await writeFileAtomically(safeJoin(project.root, copy), after);
			this.placeWrites.set(path.join(project.root, copy), opened.stamp);
			await this.noteSave(project);
			return answer({ copy });
		}

		const saving = edits!;
		const saved = placeStamp(file, saving.bytes);
		// What the file is about to hold is what its edits are: said first, so
		// a request between the write and here finds no other version.
		this.keepModel(`${key}\0${fingerprint(after)}`, { bytes: saving.bytes, stamp: saved, unread });
		const before = await readPlaceBytes(project, file).catch(() => null);
		let backup: string | undefined;
		if (before) backup = await writePlaceFile(project, file, before, after, !mine);
		else {
			await fs.mkdir(path.dirname(safeJoin(project.root, file)), { recursive: true });
			await writeFileAtomically(safeJoin(project.root, file), after);
		}
		// As a place's save: a change made meanwhile stays, begun from the save.
		const since = this.unsaved.get(key);
		if (since === saving) this.unsaved.delete(key);
		else if (since) {
			since.base = saved;
			since.seen = saved;
		}
		this.placeWrites.set(key, saved);
		this.savedAs.set(saving, saved);
		await this.noteSave(project);
		return answer(backup ? { backup } : {});
	}

	/** A 409 where a model file at or under `target` has edits not saved: moved or deleted, they would have no file. */
	private noEditsUnder(project: OpenProject, target: string): void {
		const at = toPosix(path.join(project.root, target));
		for (const key of this.unsaved.keys())
			if (isModelFile(key) && `${toPosix(key)}/`.startsWith(`${at}/`))
				throw new HttpError(
					409,
					`${path.basename(key)} has changes not saved. Save or discard them first.`,
				);
	}

	/**
	 * `after`, made from the place as `read` found it, as the place's unsaved
	 * edits: the file is left as it is, and the place as it now is answered.
	 * `.roswaal/place.json` is kept as it was before the first edit, for a
	 * discard to put back.
	 *
	 * `wrote` is what a property write changed, by the instances of the place
	 * as `read` found it: all the write changed but, with `className`, a
	 * property given to every instance of that class.
	 */
	private async stage(
		project: OpenProject,
		file: string,
		read: PlaceRead,
		after: Uint8Array,
		wrote?: { instances: readonly RbxInstance[]; className?: string },
	): Promise<LoadedPlace> {
		// Taken before anything waits: a write made meanwhile takes its place.
		const written = takeChecked(after);
		const made = takeInstanceNote(after);
		const key = path.join(project.root, file);
		const stamp = placeStamp(file, after);
		// Begun from edits a save wrote while this was made: begun from the
		// save, the file as it now is. Otherwise the next save took the
		// session's own write for the file changed on disk, and refused.
		const savedAs = read.edits ? this.savedAs.get(read.edits) : undefined;
		const disk = savedAs ?? read.disk;
		const first = stamp !== disk && (!read.edits || savedAs !== undefined);
		const links =
			first && !isModelFile(file) ? await readLinksText(project) : (read.edits?.links ?? null);
		// Nothing waits from here to the edits being set: they, their stamp and
		// the document kept for them change together, or a request between them
		// would find a document that is not the place its stamp names.
		if (written) this.keep(project, file, read, stamp, after, written);
		if (stamp === disk) this.unsaved.delete(key);
		else
			this.unsaved.set(key, {
				bytes: after,
				stamp,
				base: savedAs ?? read.edits?.base ?? read.disk,
				seen: disk,
				links,
			});
		// Not read from the disk again: a file changed there since `read` is
		// seen by the next request, as one changed just after this is.
		const now = this.placeOf(project, file, { bytes: after, stamp });
		// An instance change made from the place as it was read, and this the
		// first reading of what it wrote: the 3D view's scene is changed by it.
		if (made?.from === read.bytes && now.stamp === stamp && !now.edit)
			now.edit = {
				from: read.stamp,
				instances: made.kind,
				...(made.removed === undefined ? {} : { removed: made.removed }),
				...(made.edited ? { edited: made.edited } : {}),
			};
		// A property write read back whole: this reading is another document,
		// the same instances in the same places, and what was written is
		// found in it by referent, which no property write changes.
		if (wrote && !written && !made && now.stamp === stamp && stamp !== read.stamp && !now.edit) {
			const was = new Map(wrote.instances.map((inst) => [inst.ref, inst]));
			const changed: RbxInstance[] = [];
			let found = 0;
			let renamed = false;
			for (const inst of now.doc.instances) {
				const before = was.get(inst.ref);
				if (before) {
					found++;
					renamed ||= before.name !== inst.name;
				}
				if (before || inst.className === wrote.className) changed.push(inst);
			}
			if (found === was.size) now.edit = { from: read.stamp, changed, renamed, reread: true };
		}
		return now;
	}

	/**
	 * Keeps the place just written, `after` at `stamp`, as the document it was
	 * written from with the values written set in it: the place is not read
	 * again for a property changed. Only while that document is still the one
	 * kept, at the stamp the write was made from; otherwise nothing is kept,
	 * and `loadPlace` reads `after`.
	 *
	 * A new `LoadedPlace` each time, though the document inside is the same
	 * one: the viewport's scene is kept by this object (`GET /place/scene`), and
	 * would stay the scene before the edit. The outline is made again only for
	 * a new Name; an instance's tags or attributes written change only whether
	 * it is marked a Roswaal object, and as what (`withRoswaalMark`), or a
	 * shape (`withShapeMark`), and a
	 * CurrentCamera which Camera is Workspace's own (`withCamera`).
	 */
	private keep(
		project: OpenProject,
		file: string,
		read: PlaceRead,
		stamp: string,
		after: Uint8Array,
		written: CheckedWrite,
	): void {
		const was = this.placeHeld(project, file);
		this.holdPlace(project, file, null);
		if (was?.root !== project.root || was.doc !== written.doc || was.stamp !== read.stamp) return;
		const applied = applyChecked(written);
		if (!applied) return;
		const remade = applied.renamed ? outlineOf(file, was.doc) : was;
		const { order } = remade;
		const index = applied.renamed ? new Map(order.map((inst, i) => [inst, i])) : was.index;
		let { outline } = remade;
		if (!applied.renamed)
			for (const { inst, stored } of written.changes) {
				const at = stored === "Tags" || stored === "AttributesSerialize" ? index.get(inst) : -1;
				if (at !== undefined && at >= 0) {
					outline = withRoswaalMark(outline, at, roswaalMark(inst));
					outline = withShapeMark(outline, at, inst);
				}
				if (stored === "CurrentCamera") outline = withCamera(outline, order);
			}
		// With the changes before this one, for a scene asked for after several:
		// the last EDIT_RUN of them, as no 3D view may be asking at all.
		const edit: PropertiesEdit = {
			from: read.stamp,
			changed: written.changes.map((change) => change.inst),
			renamed: applied.renamed,
			...(was.edit && "changed" in was.edit ? { earlier: was.edit } : {}),
		};
		let oldest = edit;
		for (let n = 1; n < EDIT_RUN && oldest.earlier; n++) oldest = oldest.earlier;
		oldest.earlier = undefined;
		this.holdPlace(project, file, {
			root: was.root,
			file,
			stamp,
			doc: was.doc,
			outline,
			order,
			index,
			edit,
		});
		// TESTS ONLY: see `CHECKS_EVERY_EDIT`.
		if (this.hooks.checkPlaceEdits ?? CHECKS_EVERY_EDIT)
			this.checkLater(project, file, stamp, after);
	}

	/**
	 * TESTS ONLY: once edits pause, the document kept held to a reading of
	 * the place last written. Each edit puts it off again, so a run of them,
	 * a drag's, is read once; an edit made since leaves it to that one's.
	 */
	private checkLater(project: OpenProject, file: string, stamp: string, after: Uint8Array): void {
		if (this.pendingCheck) clearTimeout(this.pendingCheck.timer);
		const run = () => {
			this.pendingCheck = null;
			const kept = this.placeHeld(project, file);
			if (kept?.stamp !== stamp) return;
			let differs: string | undefined;
			try {
				differs = documentDifference(kept.doc, readRbx(after));
			} catch (err) {
				// In a timer nothing catches it: a daemon would stop.
				differs = `whether it can be read at all: ${errorMessage(err)}`;
			}
			if (!differs) return;
			// Read again from the file: the next request gets the place itself.
			this.holdPlace(project, file, null);
			this.drift = { root: kept.root, differs };
			console.error(
				`Roswaal: the place kept for edits differs from the file written, in ${differs}.`,
			);
		};
		const timer = setTimeout(run, this.hooks.checkPlaceEditsAfter ?? CHECK_AFTER_MS);
		this.pendingCheck = { timer, run };
	}

	/**
	 * TESTS ONLY: what the check found after an earlier edit to this project,
	 * said once, at the next change of any kind; the change is not made.
	 */
	private reportDrift(project: OpenProject): void {
		const drift = this.drift;
		if (!drift) return;
		this.drift = null;
		if (drift.root !== project.root) return;
		throw new Error(
			`After an earlier change, the place Roswaal kept for edits was not the place written: they differed in ${drift.differs}. It has read the place again, and this change was not made: make it again. Please report this.`,
		);
	}

	/** TESTS ONLY: the check now, if one is waiting; a test's way to wait for it. */
	checkKept(): void {
		if (!this.pendingCheck) return;
		clearTimeout(this.pendingCheck.timer);
		this.pendingCheck.run();
	}

	/**
	 * Holds the place's edits to the document kept for them, before they leave
	 * the session for a file or a download: the edits are read whole, which no
	 * property change does any more, and must read as that document does, in
	 * every part. Throws, the edits kept and nothing written, when they do not
	 * or cannot be read; the document is let go, so the place is read again.
	 * Answers that reading, which is nobody else's.
	 */
	private heldToKept(
		project: OpenProject,
		file: string,
		edits: UnsavedPlace,
		doing: "saved" | "exported",
		fast = false,
	): RbxDocument | undefined {
		let read: RbxDocument | undefined;
		let differs: string | undefined;
		let unreadable: string | undefined;
		// Fast Export (the developer's choice): a binary place is held only to
		// being whole -- every chunk framed and opening to its length, END last
		// -- not read and compared. An XML place is read whole either way:
		// reading it is the check.
		if (fast && isBinaryRbx(edits.bytes)) {
			try {
				for (const chunk of readChunks(edits.bytes)) chunkData(chunk);
				return undefined;
			} catch (err) {
				if (!(err instanceof RbxError)) throw err;
				unreadable = errorMessage(err);
				differs = "whether they can be read at all";
			}
		}
		if (differs === undefined)
			try {
				read = readRbx(edits.bytes);
				const kept = this.placeHeld(project, file);
				if (kept?.stamp === edits.stamp) differs = documentDifference(kept.doc, read);
			} catch (err) {
				if (!(err instanceof RbxError)) throw err;
				unreadable = errorMessage(err);
				differs = "whether they can be read at all";
			}
		if (differs === undefined) return read;
		this.holdPlace(project, file, null);
		// Every view of the place (outline, Properties, the 3D view) is kept
		// by its stamp: a new one has each read the edits again, so what is
		// shown is what a save would write. A reload would not do: on the
		// website the edits live only in this session, and would be lost.
		edits.stamp = `${edits.stamp}~${++this.rereadings}`;
		const again = doing === "saved" ? "save" : "export";
		throw new HttpError(
			500,
			unreadable
				? `${file} was not ${doing}: its edits cannot be read (${unreadable}). They are still held, not saved; Revert lets them go. Please report this.`
				: `${file} was not ${doing}: the place shown did not match its edits, in ${differs}. It now shows the edits as they are: check them, then ${again} again. They are still held. Please report this.`,
			{ code: "place-edits-differ" },
		);
	}

	/** Whether the place has edits not saved, and whether the file changed on disk under them. */
	private saveState(project: OpenProject, file: string): { unsaved?: true; diskChanged?: true } {
		const edits = this.unsaved.get(path.join(project.root, file));
		if (!edits) return {};
		return edits.base === edits.seen ? { unsaved: true } : { unsaved: true, diskChanged: true };
	}

	/**
	 * Refuses a change that would take a script the project's files write out of
	 * the place with `pieces`: it is a person's own, put in a piece of a shape.
	 */
	private async scriptsStay(
		project: OpenProject,
		loaded: LoadedPlace,
		pieces: readonly RbxInstance[],
	): Promise<void> {
		const scripts = new Set(
			[...walk(pieces)].filter((inst) => isSubclassOf(inst.className, "LuaSourceContainer")),
		);
		if (scripts.size === 0) return;
		const found: string[] = [];
		planPlaceUpdate(loaded.doc, await placeEntries(project), (script, owner) => {
			if (scripts.has(script))
				found.push(`${script.name} is in one of its pieces, and ${owner} writes it`);
		});
		if (found.length) throw new HttpError(422, `${found[0]}. Move the script out first.`);
	}

	/**
	 * A `transform` or `frames` change to the place: see `POST /place/instance`.
	 * Every frame is written in one pass, and the answer's `undo` puts each
	 * back as it was.
	 */
	private async moveFrames(
		project: OpenProject,
		file: string,
		read: PlaceRead,
		loaded: LoadedPlace,
		at: (index: unknown) => RbxInstance,
		body: { kind?: string; items?: unknown; by?: unknown; sets?: unknown },
	) {
		let was: PropertyWrite[];
		let writes: PropertyWrite[];
		try {
			if (body.kind === "transform") {
				if (!Array.isArray(body.items) || !isFrame(body.by))
					throw new HttpError(400, "A transform takes `items` and a CFrame `by`.");
				was = framesOf(body.items.map(at));
				writes = movedBy(was, body.by);
			} else {
				if (!Array.isArray(body.sets)) throw new HttpError(400, "Frames take `sets`.");
				writes = body.sets.map((s) => {
					const { index, property, position, rotation } = (s ?? {}) as Record<string, unknown>;
					const value = { position, rotation };
					if ((property !== "CFrame" && property !== "WorldPivotData") || !isFrame(value))
						throw new HttpError(400, "Each of `sets` is an index, a property and a CFrame.");
					return { inst: at(index), stored: property, value };
				});
				was = writes.map((w) => {
					const value = w.inst.props.get(w.stored)?.value;
					if (!isFrame(value))
						throw new HttpError(
							409,
							`${w.inst.name}.${w.stored} is not as it was. Reload the place.`,
						);
					return { ...w, value };
				});
			}
		} catch (err) {
			if (err instanceof RbxError) throw new HttpError(422, errorMessage(err));
			throw err;
		}
		if (writes.length === 0) throw new HttpError(422, "Nothing there moves.");
		let after: Uint8Array;
		try {
			after = writeProperties(read.bytes, loaded.doc, writes);
		} catch (err) {
			if (err instanceof RbxError) throw new HttpError(422, errorMessage(err));
			throw err;
		}
		const now = await this.stage(project, file, read, after, {
			instances: writes.map((w) => w.inst),
		});
		const indexOf = new Map(now.order.map((other, i) => [other.ref, i]));
		const sets = was.flatMap((w) => {
			const index = indexOf.get(w.inst.ref);
			const { position, rotation } = w.value as { position: number[]; rotation: number[] };
			return index === undefined
				? []
				: [{ index, property: w.stored, position: [...position], rotation: [...rotation] }];
		});
		return {
			...(await this.placeAnswer(project, file, now)),
			...(sets.length === was.length
				? { undo: { kind: "frames", index: sets[0].index, sets } }
				: {}),
		};
	}

	/**
	 * A `scale` or `values` change to the place: see `POST /place/instance`.
	 * A scale grows parts and Models about a point, as Studio's Scale does a
	 * model (`scaledBy`), or Models to a Scale of `to` (`scaledTo`); values put
	 * each one back exactly, null for one the place did not store, which is
	 * what a scale's undo is. Every value is written in one pass, and the
	 * answer's `undo` puts each back as it was. A scale that leaves everything
	 * as it is changes nothing, and has none.
	 */
	private async writeValues(
		project: OpenProject,
		file: string,
		read: PlaceRead,
		loaded: LoadedPlace,
		at: (index: unknown) => RbxInstance,
		body: {
			kind?: string;
			items?: unknown;
			about?: unknown;
			factor?: unknown;
			to?: unknown;
			sets?: unknown;
		},
	) {
		let writes: PropertyWrite[];
		try {
			if (body.kind === "scale" && body.to !== undefined) {
				if (!Array.isArray(body.items) || typeof body.to !== "number")
					throw new HttpError(400, "A scale takes `items`, and `to` is a number.");
				writes = scaledTo(body.items.map(at), body.to);
			} else if (body.kind === "scale") {
				const factor = body.factor;
				if (!Array.isArray(body.items) || !isVector3(body.about))
					throw new HttpError(400, "A scale takes `items`, a point `about` and a `factor`.");
				if (typeof factor !== "number" || !Number.isFinite(factor) || factor <= 0)
					throw new HttpError(400, "A scale's `factor` is a number above 0.");
				writes = scaledBy(body.items.map(at), body.about, factor);
			} else {
				if (!Array.isArray(body.sets)) throw new HttpError(400, "Values take `sets`.");
				writes = body.sets.map((s) => {
					const { index, property, value } = (s ?? {}) as Record<string, unknown>;
					const inst = at(index);
					const known = typeof property === "string" && VALUE_PROPERTIES.has(property);
					if (known && value === null && unstoredDefault(inst.className, property))
						return { inst, stored: property, value: UNSTORED };
					const fits = known && sameKind(heldValue(inst, property), value);
					if (!fits)
						throw new HttpError(
							409,
							`${inst.name}.${String(property)} is not as it was. Reload the place.`,
						);
					return { inst, stored: property as string, value };
				});
			}
		} catch (err) {
			if (err instanceof RbxError) throw new HttpError(422, errorMessage(err));
			throw err;
		}
		// Models at the Scale asked for have nothing to write, which is no fault.
		if (writes.length === 0 && body.to === undefined)
			throw new HttpError(422, "Nothing there scales.");
		const was = writes.map((w) => ({ ...w, value: w.inst.props.get(w.stored)?.value }));
		if (body.kind === "scale" && writes.every((w, i) => sameAsWritten(w.value, was[i].value)))
			return this.placeAnswer(project, file, loaded);
		// Given to every instance of a class, or taken from them: each may be drawn otherwise.
		const classes = new Set(changesWhatIsStored(writes).map((w) => w.inst.className));
		let after: Uint8Array;
		try {
			after = writeValues(read.bytes, loaded.doc, writes);
		} catch (err) {
			if (err instanceof RbxError) throw new HttpError(422, errorMessage(err));
			throw err;
		}
		const now = await this.stage(project, file, read, after, {
			instances: [
				...new Set([
					...writes.map((w) => w.inst),
					...loaded.doc.instances.filter((inst) => classes.has(inst.className)),
				]),
			],
		});
		const indexOf = new Map(now.order.map((other, i) => [other.ref, i]));
		const sets = was.flatMap((w) => {
			const index = indexOf.get(w.inst.ref);
			return index === undefined ? [] : [{ index, property: w.stored, value: copied(w.value) }];
		});
		return {
			...(await this.placeAnswer(project, file, now)),
			...(sets.length === was.length
				? { undo: { kind: "values", index: sets[0].index, sets } }
				: {}),
		};
	}

	/**
	 * The scripts the project entry at `relPath` writes, each by the file it
	 * is written from (its own path): every graph's Luau under it, and every
	 * hand-written Luau file, a linked one as much as a graph's. Apart from
	 * `outputsOf`, which feeds steps for graphs alone.
	 */
	private async scriptsUnder(project: OpenProject, relPath: string): Promise<Map<string, string>> {
		const out = new Map(await outputsOf(project, await graphsUnder(project, relPath)));
		const posix = toPosix(relPath);
		const luau = (name: string) => /\.luau?$/.test(name);
		if (luau(posix)) out.set(posix, posix);
		else if (!/\.nodescript$/.test(posix))
			for (const file of await walkFiles(project.root, { from: posix, accept: luau }))
				out.set(file.path, file.path);
		return out;
	}

	/**
	 * The instance in the place that the project entry at `relPath` writes,
	 * given its graphs' Luau (`outputs`, graph to file): a graph's own script,
	 * or the folder's own instance, the one above its scripts named as the
	 * folder is. Null where the project has no place, none of the scripts is
	 * in it, the instance is named otherwise, or they do not agree on one.
	 */
	private async placeTargetOf(
		project: OpenProject,
		relPath: string,
		outputs: ReadonlyMap<string, string>,
	): Promise<{ file: string; loaded: LoadedPlace; inst: RbxInstance } | null> {
		if (outputs.size === 0) return null;
		const file = await findPlaceFile(project.root, project.config);
		if (!file) return null;
		const loaded = await this.loadPlace(project, file);
		const written = new Map<string, RbxInstance>();
		planPlaceUpdate(loaded.doc, await placeEntries(project), (inst, owner) => {
			if (!written.has(owner)) written.set(owner, inst);
		});
		const name = instanceNameOf(relPath, outputs);
		const graph = /\.(nodescript|luau|lua)$/.test(relPath);
		const found = new Set<RbxInstance>();
		for (const output of outputs.values()) {
			let inst = written.get(output);
			// A graph's script is its own; a folder's is the one above its scripts.
			while (!graph && inst && inst.name !== name) inst = inst.parent ?? undefined;
			if (inst && inst.name === name) found.add(inst);
		}
		return found.size === 1 ? { file, loaded, inst: [...found][0] } : null;
	}

	/** The place as the DataModel browser is given it. See `GET /place`. */
	private async placeAnswer(project: OpenProject, file: string, loaded: LoadedPlace) {
		// A model's scripts are its own: no file of the project's writes them.
		if (isModelFile(file)) {
			return {
				file,
				stamp: loaded.stamp,
				outline: loaded.outline,
				scripts: {},
				model: this.modelFacts.get(path.join(project.root, file)) ?? {
					unread: [],
					copyOnly: false,
				},
				...this.saveState(project, file),
			};
		}
		const scripts: Record<number, string> = {};
		planPlaceUpdate(loaded.doc, await placeEntries(project), (inst, owner) => {
			const i = loaded.index.get(inst);
			if (i !== undefined) scripts[i] = owner;
		});
		// Studio keeps a lock file beside a place it has open.
		const studio = await exists(path.join(project.root, `${file}.lock`));
		return {
			file,
			stamp: loaded.stamp,
			outline: loaded.outline,
			scripts,
			...(studio ? { studio } : {}),
			...this.saveState(project, file),
		};
	}

	/** The project's place, parsed, from the cache while its bytes are unchanged. */
	private async loadPlace(project: OpenProject, file: string): Promise<LoadedPlace> {
		return this.placeOf(project, file, await this.placeBytes(project, file));
	}

	/** The place as the editor shows it, or the model file `model`; null with none. For what is no route: see `share/reads.ts`. */
	async placeShown(model: string | null): Promise<RbxDocument | null> {
		const project = this.project();
		const file = await this.fileNamed(project, model === null ? {} : { file: model });
		return file ? (await this.loadPlace(project, file)).doc : null;
	}

	/**
	 * `loadPlace`, of the place as this request has read it already. A change
	 * read and stamped the file four times over, 15 ms of an undo's 41 (the
	 * example place, 24 Dec 2026).
	 */
	private placeOf(
		project: OpenProject,
		file: string,
		{ bytes, stamp }: Pick<PlaceRead, "bytes" | "stamp">,
	): LoadedPlace {
		let held = this.placeHeld(project, file);
		if (held?.stamp !== stamp) {
			// Just written here, and read back then: see takeReadBack.
			const doc = takeReadBack(bytes) ?? readRbx(bytes);
			const { outline, order } = outlineOf(file, doc);
			const index = new Map(order.map((inst, i) => [inst, i]));
			held = { root: project.root, file, stamp, doc, outline, order, index };
			this.holdPlace(project, file, held);
		} else {
			// The last used are the ones kept.
			const at = path.join(project.root, file);
			this.places.delete(at);
			this.places.set(at, held);
		}
		// Every version passes here before the next is made: its outline, for `outlines`.
		const key = `${project.root}\0${stamp}`;
		this.outlines.delete(key);
		this.outlines.set(key, held.outline);
		// Versions with the same outline hold it once: many of those, and few outlines.
		let apart = new Set(this.outlines.values()).size;
		for (const [old, outline] of this.outlines) {
			if (apart <= OUTLINES_HELD && this.outlines.size <= OUTLINES_NAMED) break;
			this.outlines.delete(old);
			if (![...this.outlines.values()].includes(outline)) apart--;
		}
		return held;
	}

	/** The route table, gathered from one method per area. */
	private build(): Record<string, RouteHandler> {
		const core: Record<string, RouteHandler> = {
			...this.projectRoutes(),
			...Object.fromEntries(
				Object.entries(this.placeRoutes()).map(([route, handler]) => [route, inOwnWords(handler)]),
			),
			...this.luauRoutes(),
			...this.packageRoutes(),
			...this.documentRoutes(),
			...this.entryRoutes(),
			...this.packRoutes(),
			...this.compileRoutes(),
		};
		return {
			...core,
			// Given the routes above: an extension may add to what one answers.
			...extensionRoutes(
				{
					project: () => this.project(),
					current: () => this.current,
					loadPlace: (project, file) => this.loadPlace(project, file),
					placeFile: (project, named) => this.fileNamed(project, named),
					placeAt: (project, stamp) => {
						const held = this.placeHeld(project, stampFile(stamp));
						return held?.stamp === stamp ? held : null;
					},
					watchPlace: (watch) => {
						this.placeWatchers.add(watch);
					},
					// TESTS ONLY: see `CHECKS_EVERY_EDIT`.
					...((this.hooks.checkPlaceEdits ?? CHECKS_EVERY_EDIT)
						? { checkEditsAfter: this.hooks.checkPlaceEditsAfter ?? CHECK_AFTER_MS }
						: {}),
				},
				this.hooks.extensions,
				core,
			),
		};
	}

	/** What is serving, the open project, its settings, and the demos. */
	private projectRoutes(): Record<string, RouteHandler> {
		return {
			/**
			 * The demo projects this host can open, by folder name.
			 *
			 * Its own route rather than a field on `/health`, which every page
			 * asks for on load: finding out costs a stat per demo and the
			 * answer is only wanted when somebody opens the panel.
			 */
			"GET /demos": async () => ({
				demos: this.hooks.demos ? await this.hooks.demos() : {},
			}),

			/**
			 * Take a copy of a demo, and answer with where it went.
			 *
			 * A copy rather than opening the original, so trying a demo cannot
			 * change what the next person who tries it will see.
			 */
			"POST /demos/duplicate": async (req) => {
				const { dir, into } = fields<{ dir: string; into: string }>(req);
				const demo = need(text(dir), "dir", "Which demo? Pass its `dir`.");
				const where = need(text(into), "into", "Where should it go? Pass `into`.");
				return { root: await this.ability("duplicateDemo")(demo, where) };
			},

			/**
			 * What is serving, and what it can do.
			 *
			 * The capability list is the editor's, not a diagnostic: it hides the
			 * controls behind anything absent rather than offering them and
			 * failing on the click. Names, not a boolean each, so a host that
			 * gains one does not need this shape changed.
			 */
			"GET /health": async () => ({
				ok: true,
				project: this.current?.root ?? null,
				version: VERSION,
				capabilities: this.abilities(),
			}),

			/**
			 * How much memory the computer has and how much is in use, for the
			 * memory bar. `on` is the page's kind of system: null for one that is
			 * not the daemon's, whose memory this is not.
			 */
			"GET /system/memory": async (req) => {
				const on = optionalQuery(req, "on", ["win32", "darwin", "linux"]);
				if (!on) throw new HttpError(400, 'Say what the page is on: pass "on".');
				return { memory: this.ability("memory")(on) };
			},

			/**
			 * What this host holds in memory, in bytes by part, for the memory bar
			 * (`src/core/heldMemory.ts`): the session's places, and what the host
			 * adds of its own.
			 */
			"GET /system/held": async () => ({
				held: addHeld(
					heldPlaces(
						[...this.places.values()].map(({ doc }) => doc),
						[...this.unsaved.values(), ...this.models.values()].map(({ bytes }) => bytes),
					),
					this.hooks.held?.() ?? {},
				),
			}),

			/**
			 * The project the host already has open. `roswaal serve` opens one
			 * before listening and the playground mounts one before starting, so
			 * the editor should adopt it rather than asking for a directory the
			 * developer is already standing in.
			 */
			"GET /project": async () => {
				if (!this.current)
					return { open: false as const, ...(this.held ? { held: this.held.root } : {}) };
				return { open: true as const, ...(await this.described(this.current)) };
			},

			"GET /project/inspect": async (req) =>
				this.ability("inspect")(path.resolve(query(req, "root"))),

			/**
			 * Opens a project. One saved by a newer Roswaal, or by an older one
			 * where this is a prerelease, is a 409 with code `project-version`
			 * and what to ask, until asked for again with `acceptVersion`.
			 */
			"POST /project/open": async (req) => {
				const body = fields<{ root: string; acceptVersion: boolean; by: string }>(req);
				const root = need(body.root, "root", "Provide a project root.");
				await this.checkVersion(root, body.acceptVersion);
				return this.described(await this.open(root, true, body.by));
			},

			/**
			 * Opens the operating system's folder picker and returns what was
			 * chosen. Answers `{ path: null }` on cancel, which is an ordinary
			 * outcome and not a 4xx; the editor simply does nothing.
			 *
			 * Deliberately does not open the project. Choosing a folder and
			 * opening it are two decisions, and the picker's own inspection —
			 * Open versus Initialise — belongs between them.
			 */
			"POST /project/browse": async (req) => {
				const { startIn } = fields<{ startIn: string }>(req);
				return { path: await this.ability("browse")(startIn) };
			},

			"POST /project/init": async (req) => {
				const body = fields<{ root: string; acceptVersion: boolean; by: string }>(req);
				const root = need(body.root, "root", "Provide a project root.");
				await this.checkVersion(root, body.acceptVersion);
				await initProject(root);
				return this.described(await this.open(root, true, body.by));
			},

			/**
			 * A project from nothing, in a folder that is empty or not there yet,
			 * named after the folder. Refused anywhere with files in it: that is
			 * what Initialise is for.
			 */
			"POST /project/new": async (req) => {
				const body = fields<{ root: string; target: string; place: boolean; by: string }>(req);
				const root = need(body.root, "root", "Provide a folder for the new project.");
				if (body.target !== "roblox" && body.target !== "lune") {
					throw new UserError('A new project is for "roblox" or "lune".');
				}
				const resolved = path.resolve(root);
				await createProject(resolved, {
					name: path.basename(resolved),
					target: body.target,
					place: body.target === "roblox" && body.place === true,
				});
				return this.described(await this.open(resolved, true, body.by));
			},

			"PUT /project/config": async (req) => {
				const project = this.project();
				// Checked before it is written, and written before the reload reads it.
				await writeConfig(project.root, req.body, this.version);
				return { config: (await this.reload()).config };
			},

			/**
			 * The tags or the note of the project at `root`, or of the open one:
			 * what is given is put there whole, and what is not stays. Only those
			 * keys of its `roswaal.json` change: nothing is reloaded, compiled or
			 * recorded as a save, and the place is not read.
			 */
			"PUT /project/about": async (req) => {
				const {
					root: at,
					tags,
					note,
				} = fields<{ root: string; tags: string[]; note: string }>(req);
				if (tags !== undefined && !Array.isArray(tags))
					throw new HttpError(400, "Provide the tags, as a list.");
				if (note !== undefined && typeof note !== "string")
					throw new HttpError(400, "Provide the note, as text.");
				const root = at ? path.resolve(at) : this.project().root;
				const about = await writeAbout(root, { tags, note });
				if (this.current?.root === root) {
					const { config } = this.current;
					if (about.tags.length > 0) config.tags = about.tags;
					else delete config.tags;
					if (about.note) config.note = about.note;
					else delete config.note;
				}
				return about;
			},

			/**
			 * What of Roswaal's own is in the open project, for the Tags window to
			 * offer and never to add: whether its place has sketches.
			 */
			"GET /project/about/seen": async () => {
				const project = this.project();
				const place = await findPlaceFile(project.root, project.config);
				const sketch = place === null ? null : sketchesOf(place);
				const seen = sketch !== null && (await exists(safeJoin(project.root, sketch)));
				return { seen: seen ? ["Sketch"] : [] };
			},

			"GET /tree": async () => {
				const project = this.project();
				return {
					tree: await buildTree(project),
					place: await findPlaceFile(project.root, project.config),
				};
			},

			/**
			 * Forgets what the host has stored. The caller reloads afterwards:
			 * the editor is holding open documents that name graphs which are
			 * about to stop existing, and a reload is a shorter answer than
			 * reconciling every one of them.
			 */
			"POST /reset": async () => {
				await this.ability("reset")();
				return { ok: true };
			},
		};
	}

	/** The project's place file, for the DataModel browser. */
	private placeRoutes(): Record<string, RouteHandler> {
		return {
			/**
			 * The project's place as a tree, for the DataModel browser: classes
			 * and names only, and which project file writes each script -- the
			 * match Modify RBXL makes. `stamp` names this version of the file,
			 * for asking about one instance of it. A place that will not read
			 * is a 422 saying why.
			 */
			/**
			 * What a graph or folder writes in the place, for the Rename dialog
			 * to offer to rename with it: the script, or the folder's own
			 * instance. `{}` where the project has no place or it writes nothing
			 * there. Its stamp and index go back with `POST /entry/rename`.
			 */
			"GET /place/rename-target": async (req) => {
				const project = this.project();
				const relPath = query(req, "path");
				const target = await this.placeTargetOf(
					project,
					relPath,
					await this.scriptsUnder(project, relPath),
				);
				if (!target) return {};
				return {
					file: target.file,
					stamp: target.loaded.stamp,
					index: target.loaded.index.get(target.inst),
					path: pathOf(target.inst),
				};
			},

			/**
			 * The scripts in the place that files linked to it would leave behind
			 * if the entry at `path` were deleted: the entry itself, the files
			 * under it, and the Luau of its graphs. Each by its path in the place,
			 * for Delete's confirm to say they stay. `{ scripts: [] }` where the
			 * project has no place or nothing linked goes.
			 */
			"GET /place/linked-under": async (req) => {
				const project = this.project();
				const relPath = toPosix(query(req, "path"));
				const file = await findPlaceFile(project.root, project.config);
				if (!file) return { scripts: [] };
				const outputs = new Set(
					(await outputsOf(project, await graphsUnder(project, relPath))).values(),
				);
				const goes = [...(await linkedFiles(project))].filter(
					(f) => f === relPath || f.startsWith(`${relPath}/`) || outputs.has(f),
				);
				if (goes.length === 0) return { file, scripts: [] };
				const loaded = await this.loadPlace(project, file);
				const found = new Set<RbxInstance>();
				planPlaceUpdate(loaded.doc, await placeEntries(project), (inst, owner) => {
					if (goes.includes(owner)) found.add(inst);
				});
				return { file, scripts: [...found].map(pathOf) };
			},

			"GET /place": async (req) => {
				const project = this.project();
				const file = await this.fileNamed(project, { file: req.query?.file });
				if (!file) return { file: null };
				let loaded: LoadedPlace;
				try {
					loaded = await this.loadPlace(project, file);
				} catch (err) {
					if (!(err instanceof RbxError)) throw err;
					throw new HttpError(422, `${file} could not be read: ${errorMessage(err)}`, {
						code: "place-unreadable",
					});
				}
				const answer = await this.placeAnswer(project, file, loaded);
				// The asker has this version's outline already (`known`): the rest
				// without it, rather than every instance again for a change elsewhere
				// in the project, which a compile makes every time.
				const known = text(req.query?.known);
				if (known === loaded.stamp) {
					const { outline: _kept, ...rest } = answer;
					return { ...rest, unchanged: true };
				}
				// Another version than the asker's, whose outline is the one the
				// asker says it holds (`outline=held`): the rest, and `sameOutline`,
				// rather than the outline again after a value was set or a model
				// dragged, as it was after every one (467 kB of a place of 22,000).
				const was =
					known !== undefined && req.query?.outline === "held"
						? this.outlines.get(`${project.root}\0${known}`)
						: undefined;
				if (was && sameOutline(was, loaded.outline)) {
					const { outline: _kept, ...rest } = answer;
					return { ...rest, sameOutline: true };
				}
				return answer;
			},

			/**
			 * Adds a place to a project that has none: the place a new project
			 * starts with, at `place.rbxl` -- or at the file roswaal.json's
			 * `place` names, in that file's format, when it is not there yet.
			 * A 409 when the project has a place already, or is for Lune.
			 */
			/**
			 * A copy of the place in use, into .roswaal/places: as the file has
			 * it, without edits not saved yet.
			 */
			"POST /place/copy": async () => {
				const project = this.project();
				const inUse = await findPlaceFile(project.root, project.config);
				if (!inUse) throw new HttpError(404, "The project has no place to copy.");
				const base = path.posix.basename(inUse);
				const dot = base.lastIndexOf(".");
				const file = await freePlaceName(
					project.root,
					`${base.slice(0, dot)} copy${base.slice(dot)}`,
				);
				const abs = safeJoin(project.root, file);
				await fs.mkdir(path.dirname(abs), { recursive: true });
				await fs.copyFile(safeJoin(project.root, inUse), abs);
				await followSketches(project.root, inUse, file, "copy");
				return { file };
			},

			/**
			 * Puts a waiting place in use: the one in use goes to .roswaal/places,
			 * this one takes its place, and roswaal.json names it. Refused while
			 * Studio has either open, or while the place in use has edits not saved.
			 */
			"POST /place/use": async (req) => {
				const project = this.project();
				// A place waiting in .roswaal/places, or one anywhere else in the
				// project -- a second file beside the one in use.
				const target = toPosix(need(fields<{ path: string }>(req).path, "path"));
				if (!/\.rbxlx?$/i.test(target))
					throw new HttpError(400, "Only a place file can be put in use.");
				if (!(await exists(safeJoin(project.root, target))))
					throw new HttpError(404, `${target} is not there.`);
				const inUse = await findPlaceFile(project.root, project.config);
				for (const one of [inUse, target]) {
					if (one && (await exists(safeJoin(project.root, `${one}.lock`))))
						throw new HttpError(409, `${one} is open in another app. Close it there first.`);
				}
				if (inUse && this.unsaved.has(path.join(project.root, inUse)))
					throw new HttpError(409, `${inUse} has edits not saved. Save or discard them first.`);
				const name = path.posix.basename(target);
				const dir = inUse ? path.posix.dirname(inUse) : ".";
				const dest = dir === "." ? name : `${dir}/${name}`;
				if (inUse === target) return { file: target };
				if (inUse) {
					const waiting = await freePlaceName(project.root, path.posix.basename(inUse));
					await fs.mkdir(path.dirname(safeJoin(project.root, waiting)), { recursive: true });
					await fs.rename(safeJoin(project.root, inUse), safeJoin(project.root, waiting));
					await followSketches(project.root, inUse, waiting);
				}
				// One beside the place in use stays where it is.
				if (dest !== target) {
					if (await exists(safeJoin(project.root, dest)))
						throw new HttpError(409, `${dest} is there already.`);
					await fs.rename(safeJoin(project.root, target), safeJoin(project.root, dest));
					await followSketches(project.root, target, dest);
				}
				await writeConfig(project.root, { ...project.config, place: dest }, this.version);
				if (inUse) this.holdPlace(project, inUse, null);
				await this.reload();
				return { file: dest };
			},

			"POST /place/new": async () => {
				const project = this.project();
				if (project.config.target !== "roblox")
					throw new HttpError(
						409,
						"A Lune project has no place: there is no DataModel to put one in.",
					);
				const file = (await findPlaceFile(project.root, project.config))
					? await freePlaceName(project.root, "Baseplate.rbxl")
					: (project.config.place ?? NEW_PLACE_FILE);
				const abs = safeJoin(project.root, file);
				await fs.mkdir(path.dirname(abs), { recursive: true });
				await fs.writeFile(
					abs,
					/\.rbxlx$/i.test(file) ? new TextEncoder().encode(blankPlaceXml()) : blankPlaceBytes(),
				);
				return { file };
			},

			/**
			 * A place file the developer has, as the project's place: kept under
			 * its own name, or at the file roswaal.json's `place` names, in that
			 * file's format. Read first, so a file that is not a place is refused
			 * before anything is written. A 409 when the project has a place
			 * already, or is for Lune.
			 */
			"POST /place/import": async (req) => {
				const project = this.project();
				if (project.config.target !== "roblox")
					throw new HttpError(
						409,
						"A Lune project has no place: there is no DataModel to put one in.",
					);
				const inUse = await findPlaceFile(project.root, project.config);
				const { data, fileName } = fields<{ data: unknown; fileName: string }>(req);
				const name = path.basename(need(fileName, "fileName", "Pass the file's name.")).trim();
				if (!/\.rbxlx?$/i.test(name))
					throw new UserError(`${name} is not a place: choose a .rbxl or .rbxlx file.`);
				const bytes = bytesOf(data, "data", "Pass the place's bytes as `data`.");
				try {
					readRbx(bytes);
				} catch (error) {
					if (error instanceof RbxError)
						throw new UserError(`${name} could not be read: ${error.message}.`);
					throw error;
				}
				// With a place in use, another waits in .roswaal/places until it is used.
				const file = inUse
					? await freePlaceName(project.root, name)
					: (project.config.place ?? name);
				const abs = safeJoin(project.root, file);
				await fs.mkdir(path.dirname(abs), { recursive: true });
				await fs.writeFile(abs, convertPlace(bytes, placeFormatOf(file)).bytes);
				return { file, ...(inUse ? { waiting: true } : {}) };
			},

			/**
			 * Changes one property of one instance, as an unsaved edit to the
			 * place: the file changes at `POST /place/save`. Only a property the
			 * instance's answer offers an `edit` for, with a value that property
			 * can hold; anything else is a 422 saying why, and the place is left
			 * as it was. A 409 when the place has changed since `stamp`.
			 *
			 * Answers with the new stamp, the instance as it now is, and
			 * `unsaved` while the place has edits not saved.
			 *
			 * An undo sends `raw` instead of `value`: a value as the file holds
			 * it, from a change's `undo`, put back exactly. It may name the
			 * AttributesSerialize and Tags an attribute or tag change wrote.
			 */
			"POST /place/property": async (req) => {
				const body = fields<{
					stamp: string;
					index: number;
					property: string;
					value: unknown;
					raw: RawProp;
				}>(req);
				const property = need(text(body.property), "property");
				// A rename moves the paths the project's links go by.
				let renamed: { from: string[]; to: string[] } | undefined;
				const answer = await this.changePlace(body, (inst, loaded) => {
					const value =
						body.raw === undefined
							? edited(inst, loaded, property, body.value)
							: restored(inst, loaded, property, body.raw);
					if (property === "Name") {
						const from: string[] = [];
						for (let cur: RbxInstance | null = inst; cur; cur = cur.parent) from.unshift(cur.name);
						const name = value instanceof Uint8Array ? new TextDecoder().decode(value) : "";
						renamed = { from, to: [...from.slice(0, -1), name] };
					}
					return { stored: property, value };
				});
				if (renamed && !isModelFile(stampFile(answer.stamp)))
					await renameInLinks(this.project(), renamed.from, renamed.to);
				return answer;
			},

			/**
			 * Several undos, or several redos, as one change: `steps`, each a
			 * property's `raw` as `POST /place/property` takes it, or the
			 * `sets` of a `frames` or `values` as `POST /place/instance` does,
			 * in the order they are to be made. The place is written once, with
			 * what they leave, and all are made or none.
			 *
			 * Answers with the new stamp and `undos`, what undoes each, in the
			 * same order, each meeting the place as the step after it left it.
			 * A 422 with code `singly` where one must be made on its own (a
			 * Name, a property the place does not store, a shared string):
			 * nothing is changed, and each is to be sent as itself.
			 */
			"POST /place/steps": async (req) => {
				const body = fields<{ stamp: string; steps: unknown }>(req);
				const project = this.project();
				this.reportDrift(project);
				const file = await this.fileNamed(project, body);
				if (!file) throw new HttpError(404, "The project has no place file.");
				const stamp = need(text(body.stamp), "stamp");
				const read = await this.placeBytes(project, file);
				const loaded = this.placeOf(project, file, read);
				if (stamp !== loaded.stamp || loaded.stamp !== read.stamp)
					throw new HttpError(409, "The place file has changed. Reload it.");
				if (!Array.isArray(body.steps) || body.steps.length === 0)
					throw new HttpError(400, "Pass the `steps`.");
				const made = stepsTogether(loaded, body.steps);
				let after: Uint8Array;
				try {
					after = writeProperties(read.bytes, loaded.doc, made.writes);
				} catch (err) {
					if (err instanceof RbxError) throw new HttpError(422, errorMessage(err));
					throw err;
				}
				const now = await this.stage(project, file, read, after, {
					instances: [...new Set(made.writes.map((w) => w.inst))],
				});
				return { stamp: now.stamp, undos: made.undos, ...this.saveState(project, file) };
			},

			/**
			 * Changes, adds or removes one attribute, as an unsaved edit:
			 * `value` for a new value, `add` with a type to add one, `remove`.
			 * `set` with a type and `value` leaves it of that type holding that
			 * value, whatever it was: added where there is none, and written
			 * over where it is of another type. A Roswaal object's setting is
			 * written so, since one not yet stored is shown at its default.
			 * `sets` is several of those at once, each with its own name, as
			 * the one change: a preset applied, and one step to undo.
			 * The whole list is written back, every other attribute as it was.
			 */
			"POST /place/attribute": async (req) => {
				const body = fields<{
					stamp: string;
					index: number;
					name: string;
					value?: unknown;
					add?: string;
					set?: string;
					remove?: boolean;
					sets?: { name?: unknown; set?: unknown; value?: unknown }[];
				}>(req);
				const name = text(body.name) ?? "";
				return this.changePlace(body, (inst) => {
					const blob = inst.props.get("AttributesSerialize")?.value;
					const entries = blob instanceof Uint8Array ? attributeEntries(blob) : [];
					if (!entries)
						throw new HttpError(
							422,
							`The place keeps no attributes Roswaal can rewrite for ${inst.name}.`,
						);
					let next: AttributeEntry[];
					/** `entries` with the attribute `name` left of `type` holding `value`. */
					const withSet = (
						entries: AttributeEntry[],
						name: string,
						set: string,
						value: unknown,
					): AttributeEntry[] => {
						if (robloxOwn(name))
							throw new HttpError(422, `${name} is Roblox’s own, and is left as it is.`);
						const type = NEW_ATTRIBUTE_TYPES[set];
						if (type === undefined)
							throw new HttpError(422, `An attribute is not set as a ${set}.`);
						const problem = attributeNameProblem(name);
						if (problem) throw new HttpError(422, problem);
						const blank = { name, type, value: defaultAttribute(type) };
						const made = { ...blank, value: attributeValue(blank, value) };
						return entries.some((e) => e.name === name)
							? entries.map((e) => (e.name === name ? made : e))
							: [...entries, made];
					};
					if (Array.isArray(body.sets)) {
						if (body.sets.length === 0) throw new HttpError(422, "No attributes to set.");
						next = entries;
						for (const one of body.sets)
							next = withSet(next, text(one?.name) ?? "", text(one?.set) ?? "", one?.value);
						return {
							stored: "AttributesSerialize",
							value: encodeAttributes(withEverySetting(inst, next)),
						};
					}
					if (robloxOwn(name))
						throw new HttpError(422, `${name} is Roblox’s own, and is left as it is.`);
					if (body.remove === true) {
						if (!entries.some((e) => e.name === name))
							throw new HttpError(404, `No attribute ${name}.`);
						next = entries.filter((e) => e.name !== name);
					} else if (body.add !== undefined) {
						const type = NEW_ATTRIBUTE_TYPES[body.add];
						if (type === undefined)
							throw new HttpError(422, `An attribute is not added as a ${body.add}.`);
						const problem = attributeNameProblem(name);
						if (problem) throw new HttpError(422, problem);
						if (entries.some((e) => e.name === name))
							throw new HttpError(409, `${inst.name} has an attribute ${name} already.`);
						next = [...entries, { name, type, value: defaultAttribute(type) }];
					} else if (body.set !== undefined) {
						next = withSet(entries, name, body.set, body.value);
					} else {
						const entry = entries.find((e) => e.name === name);
						if (!entry) throw new HttpError(404, `No attribute ${name}.`);
						next = entries.map((e) =>
							e === entry ? { ...e, value: attributeValue(e, body.value) } : e,
						);
					}
					// A Roswaal object made whole as it is written: see withEverySetting.
					// Not for a removal, which would put back what was taken.
					if (body.remove !== true) next = withEverySetting(inst, next);
					return { stored: "AttributesSerialize", value: encodeAttributes(next) };
				});
			},

			/** Adds or removes one tag, as an unsaved edit. */
			"POST /place/tag": async (req) => {
				const body = fields<{ stamp: string; index: number; tag: string; remove?: boolean }>(req);
				const tag = (body.tag ?? "").trim();
				return this.changePlace(body, (inst) => {
					const blob = inst.props.get("Tags")?.value;
					const tags = blob instanceof Uint8Array ? tagsOf(blob) : [];
					if (body.remove === true) {
						if (!tags.includes(tag)) throw new HttpError(404, `${inst.name} is not tagged ${tag}.`);
						return { stored: "Tags", value: encodeTags(tags.filter((t) => t !== tag)) };
					}
					const problem = tagProblem(tag, tags);
					if (problem) throw new HttpError(422, problem);
					return { stored: "Tags", value: encodeTags([...tags, tag]) };
				});
			},

			/**
			 * Adds, deletes, moves or duplicates an instance, as an unsaved edit
			 * to the place: the instance at `index`, which an add makes a
			 * `className` named `name` in and a move puts in the instance at
			 * `parent`. What Studio would refuse is a 422 saying why, and the
			 * place is left as it was; a 409 when the place has changed since
			 * `stamp`.
			 *
			 * Deleting scripts the project's files write is a 409 with code
			 * `linked-scripts` naming them, until asked again with `unlink`: their
			 * links go, and the files stay. A move takes the links with it.
			 * Answers with the place as `GET /place` does, and `index`, where
			 * the instance made or moved now is. An add with `roswaal` makes a
			 * Roswaal object of that class instead (`roswaalEdit.ts`): the tagged
			 * Folder with its class and icon, made whole, so one undo takes it.
			 * An add or a duplicate with `numbered` gives what it makes a number
			 * at the end of its name where a sibling has the name already, the
			 * lowest free from 2 (`nextFreeName`); nothing else is renamed. An
			 * add of a part or a Model with `at` (X Y Z) puts it there, square
			 * to the world (`placedAt`): Insert Object's spot in front of the camera.
			 *
			 * A duplicate's copy is exactly where the original is. With `above`,
			 * it goes straight up to the nearest clear space (`aboveBy`) over the
			 * instances `of`, to a whole `step`. The answer's `by` is how far that
			 * was, given back as `by` with the others copied with it, so they keep
			 * their places among themselves. Nothing outside Workspace is moved.
			 *
			 * And with `undo`, the change to send back to undo it, naming
			 * instances as the place now does: a delete for what was made, a
			 * move back in front of the sibling it left, and for a deletion a
			 * `restore` of what was taken -- every value, and the references
			 * and links the deletion cleared. A move given `before` goes in
			 * front of that child rather than last.
			 *
			 * A `model` puts what a `.rbxm` or `.rbxmx` holds, its bytes as `data`
			 * and named `fileName`, in the instance at `index`: several at its top
			 * in a Folder named for the file. With `at` (X Y Z) the middle of its
			 * parts goes there, to the nearest stud; without, where the file has
			 * it. `leftOut` is
			 * the kinds of property in it that are not read.
			 *
			 * A `transform` moves `items` (parts and Models) by `by`, a CFrame
			 * the world is turned and moved by, as a drag in the place editor
			 * does: each part's CFrame and each Model's WorldPivot. Its undo, and
			 * a `frames`'s, is a `frames` putting each back exactly: `sets` of
			 * an index, a property and a position and rotation.
			 *
			 * A `scale` grows `items` by `factor` about the point `about`, as the
			 * Scale tool does, or, with `to` in their place, Models to that Scale
			 * about each one's pivot, as Studio's `Model:ScaleTo` does; a Model's
			 * `ScaleFactor` goes with it. Its undo, and a `values`'s, is a `values`
			 * putting each back exactly: `sets` of an index, a property and a
			 * value, null where the place stored none.
			 *
			 * A `group` puts `items` in one new `className`, a Model or a Folder,
			 * last in the nearest instance they are all in; one inside another goes
			 * along with it. An `ungroup` takes each Model or Folder of `items` out,
			 * and puts what was in it in what it was in. Each is made whole or not
			 * at all, and undone by an `arrange` (`instanceArrange.ts`): `makes`,
			 * trees as a restore's; `puts`, each an item, its parent and what it
			 * goes in front of, one made as -1 less its place in `makes`; and
			 * `removes`. They answer with `made` too, where each instance made is;
			 * `removed`, where each taken out was; and `moved`, where each put
			 * elsewhere was (`from`) and is (`to`).
			 *
			 * A `tile` puts `items` in a new Folder `name` where the first of them
			 * is, with a copy of them all at each of `places`, a CFrame the world
			 * is turned and moved by: tiled duplicates (`instanceTile.ts`). The
			 * originals are not moved. One change, answered and undone as a group's.
			 *
			 * A `shapes` makes each of `shapes`, a recipe where it is in the world
			 * (`flow/recipe.ts`), a Model of anchored parts that keeps it: last in
			 * the instance at `index`, or for Workspace in its Folder `Shapes`, which
			 * is made where there is none; in a model file, at its top. `counts` is the pieces
			 * the page showed of each, and other pieces here are a 409 with code
			 * `shapes-differ`. `collide` false lets things pass through them. With
			 * `replaces`, rows of shapes made before, each takes the place of the one
			 * of its number: under its name, with what was put in it, and with what
			 * pointed at it (`instanceShapes.ts`). What was put on it moves with the
			 * surface it is on, but for `carry` false. Answered as a restore, or with
			 * `replaces` as a group, and with `shapes`, where each one's Model is, and
			 * `carried`: how many things were moved, and where those are whose spot
			 * is gone, at the nearest left.
			 */
			"POST /place/instance": async (req) => {
				const body = fields<{
					stamp: string;
					kind: string;
					index: number;
					parent?: number;
					before?: number;
					className?: string;
					name?: string;
					roswaal?: string;
					numbered?: boolean;
					at?: unknown;
					above?: { of?: unknown; step?: unknown };
					by?: unknown;
					unlink?: boolean;
					tree?: unknown;
					repoint?: unknown;
					links?: unknown;
					data?: unknown;
					notes?: unknown;
					fileName?: string;
					items?: unknown;
					sets?: unknown;
					about?: unknown;
					factor?: unknown;
					to?: unknown;
					places?: unknown;
					makes?: unknown;
					puts?: unknown;
					removes?: unknown;
					shapes?: unknown;
					counts?: unknown;
					collide?: boolean;
					replaces?: unknown;
					carry?: boolean;
					real?: unknown;
				}>(req);
				const project = this.project();
				this.reportDrift(project);
				const file = await this.fileNamed(project, body);
				if (!file) throw new HttpError(404, "The project has no place file.");
				const stamp = need(text(body.stamp), "stamp");
				const read = await this.placeBytes(project, file);
				const before = read.bytes;
				const loaded = this.placeOf(project, file, read);
				if (stamp !== loaded.stamp || loaded.stamp !== read.stamp)
					throw new HttpError(409, "The place file has changed. Reload it.");
				const at = (index: unknown) => {
					const inst = typeof index === "number" ? loaded.order[index] : undefined;
					if (inst?.ref === undefined)
						throw new HttpError(404, `No instance ${index} in the place.`);
					return inst;
				};
				if (body.kind === "transform" || body.kind === "frames")
					return this.moveFrames(project, file, read, loaded, at, body);
				if (body.kind === "scale" || body.kind === "values")
					return this.writeValues(project, file, read, loaded, at, body);
				const inst = at(body.index);
				const sibling = body.before === undefined ? {} : { before: at(body.before).ref! };
				// Settings › Place Editor › Editing › Number repeated names.
				const numbered = body.numbered === true ? { numbered: true } : {};
				let change: InstanceChange;
				let links: LostLinks = [];
				// Kinds of property in a model that are not read, so not brought in.
				let leftOut: string[] = [];
				// What is sketched on a model brought in, for the project's own sketch.
				let sketch: string | undefined;
				// How far a copy is set from its original.
				let by: number[] | null = null;
				let shapes: ShapesMade | undefined;
				switch (body.kind) {
					case "add":
						if (body.roswaal !== undefined) {
							const made = newRoswaalObject(text(body.roswaal) ?? "", roswaalHolder(inst));
							if (typeof made === "string") throw new HttpError(422, made);
							change = { kind: "add", parent: inst.ref!, ...made, ...numbered };
							break;
						}
						{
							const className = need(text(body.className), "className");
							// Insert Object's: a part or a Model in front of the camera.
							const values = placedAt(className, body.at);
							change = {
								kind: "add",
								parent: inst.ref!,
								className,
								name: text(body.name) ?? "",
								...(values ? { values } : {}),
								...numbered,
							};
						}
						break;
					case "move":
						change = { kind: "move", target: inst.ref!, parent: at(body.parent).ref!, ...sibling };
						break;
					case "delete":
						change = { kind: "delete", target: inst.ref! };
						break;
					case "duplicate": {
						if (body.above !== undefined) {
							const { of, step } = body.above;
							if (!Array.isArray(of) || typeof step !== "number" || !Number.isFinite(step))
								throw new HttpError(400, "`above` takes `of` and a `step`.");
							by = aboveBy(of.map(at), step);
						} else if (body.by !== undefined) {
							if (!isVector3(body.by)) throw new HttpError(400, "`by` is X, Y and Z, in studs.");
							by = body.by;
						}
						change = {
							kind: "duplicate",
							target: inst.ref!,
							...numbered,
							...(by && inWorkspace(inst) ? { by } : {}),
						};
						break;
					}
					case "restore": {
						let tree: RbxInstance;
						let repoint: { holder: InstanceRef; prop: string; target: RbxInstance }[];
						try {
							tree = decodeTree(body.tree, (index) => ({ outside: at(index).ref! }), unpackPieces);
							const members = [...walk([tree])];
							repoint = (Array.isArray(body.repoint) ? body.repoint : []).map((r) => {
								const { holder, prop, target } = r as {
									holder: unknown;
									prop: unknown;
									target: unknown;
								};
								if (typeof prop !== "string" || typeof target !== "number" || !members[target])
									throw new Error("a reference to put back");
								return { holder: at(holder).ref!, prop, target: members[target] };
							});
							links = restoredLinks(body.links);
						} catch (err) {
							if (err instanceof HttpError) throw err;
							throw new HttpError(
								400,
								`That is not an instance to put back: ${errorMessage(err)}.`,
							);
						}
						change = { kind: "restore", parent: inst.ref!, tree, repoint, ...sibling };
						break;
					}
					case "group":
					case "ungroup": {
						if (!Array.isArray(body.items))
							throw new HttpError(
								400,
								`A${body.kind === "group" ? "" : "n"} ${body.kind} takes \`items\`.`,
							);
						const targets = body.items.map((index) => at(index).ref!);
						if (body.kind === "ungroup") change = { kind: "ungroup", targets };
						else {
							const className = text(body.className);
							if (className !== "Model" && className !== "Folder")
								throw new HttpError(400, "A group's `className` is Model or Folder.");
							change = { kind: "group", targets, className, ...numbered };
						}
						break;
					}
					case "tile":
						if (!Array.isArray(body.items) || !Array.isArray(body.places))
							throw new HttpError(400, "A tile takes `items` and `places`.");
						if (!body.places.every(isFrame))
							throw new HttpError(400, "Each of `places` is a CFrame.");
						change = {
							kind: "tile",
							targets: body.items.map((index) => at(index).ref!),
							name: need(text(body.name), "name"),
							places: body.places,
						};
						break;
					case "shapes": {
						const { shapes: asked, counts, replaces = [] } = body;
						if (!Array.isArray(asked) || !Array.isArray(counts) || !Array.isArray(replaces))
							throw new HttpError(400, "Shapes take `shapes`, `counts` and perhaps `replaces`.");
						try {
							shapes = shapesChange(inst, {
								shapes: asked,
								counts,
								collide: body.collide !== false,
								replaces: replaces.map(at),
								carry: body.carry !== false,
								model: isModelFile(file),
								all: loaded.doc.instances,
								real: brushParts(body.real, loaded.doc.format),
							});
						} catch (err) {
							if (err instanceof ShapesDiffer)
								throw new HttpError(409, errorMessage(err), { code: "shapes-differ" });
							if (err instanceof RbxError) throw new HttpError(422, errorMessage(err));
							throw err;
						}
						change = shapes.change;
						await this.scriptsStay(project, loaded, shapes.pieces);
						break;
					}
					case "arrange":
						try {
							change = arrangeFrom(body, (index) => at(index).ref!);
							links = restoredLinks(body.links);
						} catch (err) {
							if (err instanceof HttpError) throw err;
							throw new HttpError(400, `That is not a change to put back: ${errorMessage(err)}.`);
						}
						break;
					case "model": {
						const name = path.basename(need(text(body.fileName), "fileName")).trim();
						if (!isModelFile(name))
							throw new HttpError(400, `${name} is not a model: choose a .rbxm or .rbxmx file.`);
						const data = bytesOf(body.data, "data", "Pass the model's bytes as `data`.");
						try {
							const model = readModel(data, name, loaded.doc.format);
							leftOut = model.leftOut;
							const spot = body.at;
							if (Array.isArray(spot) && spot.length === 3 && spot.every(Number.isFinite))
								placeModel(model.tree, spot);
							if (body.notes === true) sketch = sketchOutOf(model.tree);
							change = { kind: "restore", fresh: true, parent: inst.ref!, tree: model.tree };
						} catch (err) {
							throw new HttpError(422, `${name} could not be read: ${errorMessage(err)}.`);
						}
						break;
					}
					default:
						throw new HttpError(
							400,
							"`kind` is add, delete, move, duplicate, group, ungroup, tile, shapes, arrange, restore, model, transform or frames.",
						);
				}

				// Where it is and where a move takes it, said before anything waits
				// and before the change: the change is made on the document these
				// are read from, and so is any other made meanwhile.
				const from = pathOf(inst);
				const to = change.kind === "move" ? [...pathOf(at(body.parent)), inst.name] : from;

				// The scripts a deletion takes that the project's files write.
				const owners = new Set<string>();
				const ids = new Set<string>();
				// The scripts in a model file are its own, and no file's: it has no links to keep.
				const linked = !isModelFile(file);
				if (change.kind === "delete") {
					// Refused first, so nobody is asked about links for a deletion that cannot happen.
					const problem = changeProblem({ kind: "delete", target: inst });
					if (problem) throw new HttpError(422, problem);
					const doomed = new Set(walk([inst]));
					if (linked)
						planPlaceUpdate(loaded.doc, await placeEntries(project), (script, owner) => {
							if (doomed.has(script)) owners.add(owner);
						});
					for (const script of doomed) {
						const id = script.props.get("UniqueId")?.value;
						if (typeof id === "string") ids.add(id).add(legacyBinaryUniqueId(id));
					}
					if (owners.size && body.unlink !== true) {
						const links = await linkedFiles(project);
						const files = [...owners].sort();
						throw new HttpError(409, `Deleting ${inst.name} unlinks ${files.join(", ")}.`, {
							code: "linked-scripts",
							linked: files.filter((f) => links.has(f)),
							placed: files.filter((f) => !links.has(f)),
						});
					}
				}

				// Where each instance was, for a change that puts several elsewhere:
				// their paths are read from the outline, which it does not touch.
				const arranges =
					change.kind === "group" ||
					change.kind === "ungroup" ||
					change.kind === "tile" ||
					change.kind === "arrange";
				const wasAt = new Map(arranges ? loaded.order.map((other, i) => [other.ref, i]) : []);

				let after: Uint8Array;
				let focus: InstanceRef | undefined;
				let undone: InstanceChange<RbxInstance>;
				// Things on a shape that lost their spot, each by what of it is put elsewhere and where in that it is.
				const lost = (shapes?.lost ?? []).map((inst) => {
					let top = inst;
					while (top.parent && top.parent.className === "Folder") top = top.parent;
					return { top: top.ref, at: [...walk([top])].indexOf(inst) };
				});
				let moved: { was: InstanceRef; inst: RbxInstance }[] = [];
				// The document kept is changed where it stands, where the place was
				// read again for every change. Let go first: from its first touch
				// until the edits and their stamp are set, it is the reading of
				// neither place, and a request between must find none and read.
				const kept: KeptDocument = { doc: loaded.doc };
				const held = this.placeHeld(project, file) === loaded;
				if (held) this.holdPlace(project, file, null);
				try {
					({
						bytes: after,
						ref: focus,
						undo: undone,
						moved = [],
					} = changeInstances(before, change, held ? kept : undefined));
				} catch (err) {
					// Refused before it was touched: still the reading of the place.
					if (held && !kept.changed && this.placeHeld(project, file) === null)
						this.holdPlace(project, file, loaded);
					if (err instanceof RbxError) throw new HttpError(422, errorMessage(err));
					// A tree put back holds what its writer cannot take: refused, not a crash.
					if (change.kind === "restore" || change.kind === "arrange")
						throw new HttpError(422, `That could not be put back: ${errorMessage(err)}.`);
					throw err;
				}
				// Said before anything waits, as the document may change again after.
				const scripts = arranges ? scriptIdsOf(moved.map(({ inst }) => inst)) : null;
				const now = await this.stage(project, file, read, after);
				// TESTS ONLY: see `CHECKS_EVERY_EDIT`.
				// The document kept through the change is held to the place written.
				if (now.doc === loaded.doc && (this.hooks.checkPlaceEdits ?? CHECKS_EVERY_EDIT))
					this.checkLater(project, file, now.stamp, after);
				if (change.kind === "delete" && owners.size) links = await unlinkUnder(project, from, ids);
				if (change.kind === "restore" && linked && links.length) await relink(project, links);
				if (change.kind === "move" && linked) await renameInLinks(project, from, to);
				const indexOf = new Map(now.order.map((other, i) => [other.ref, i]));
				const index = focus === undefined ? -1 : (indexOf.get(focus) ?? -1);
				let arranged: { made: number[]; removed: number[]; moved: object } | undefined;
				if (scripts && undone.kind === "arrange") {
					const from = moved.map(({ was }) => wasAt.get(was)!);
					const to = moved.map(({ inst }) => indexOf.get(inst.ref)!);
					arranged = {
						made: undone.removes.map((inst) => indexOf.get(inst.ref)!),
						removed: undone.makes.map((inst) => wasAt.get(inst.ref)!),
						moved: { from, to },
					};
					const were = !linked
						? []
						: await moveInLinks(
								project,
								scripts.moved.flatMap((ids, i) =>
									ids
										? [
												{
													from: outlinePath(loaded.outline, from[i]),
													to: outlinePath(now.outline, to[i]),
													ids,
												},
											]
										: [],
								),
								scripts.staying(now.doc),
							);
					// An undo's, exactly as they were.
					if (linked && links.length) await putLinks(project, links);
					links = were;
				}
				// Undoing a restore deletes what the developer deleted once already, links and all.
				const undo = undoBody(
					undone,
					(other) => indexOf.get(other.ref),
					links,
					change.kind === "restore",
				);
				return {
					...(await this.placeAnswer(project, file, now)),
					...(index === -1 ? {} : { index }),
					...(arranged ?? {}),
					...(shapes ? { shapes: shapes.models.map((made) => indexOf.get(made.ref) ?? -1) } : {}),
					...(shapes?.moved.length || shapes?.lost.length
						? {
								carried: {
									moved: shapes.moved.length,
									lost: lost.flatMap(({ top, at }) => {
										const now = moved.find(({ was }) => was === top)?.inst;
										const inst = now && [...walk([now])][at];
										return indexOf.get(inst?.ref) ?? [];
									}),
								},
							}
						: {}),
					...(undo ? { undo } : {}),
					...(by ? { by } : {}),
					...(leftOut.length ? { leftOut } : {}),
					...(sketch ? { sketch } : {}),
				};
			},

			/**
			 * The instances at `indexes`, and everything inside each, as a model
			 * file's bytes: unsaved edits and all, the place left as it is. A
			 * reference to something outside the file is written as nil. A 422 for
			 * a service, and a 409 when the place has changed since `stamp`. With
			 * `notes`, what is sketched on each or by it (`core/sketches/near.ts`)
			 * is in it, as an export has a sketch; without, the file is the same
			 * as if nothing were.
			 */
			"POST /place/model": async (req) => {
				const { project, file, loaded, picked } = await this.pickedFor(req);
				const { notes } = fields<{ notes: unknown }>(req);
				try {
					let data = writeModel(picked);
					const sketch = notes === true ? await this.sketchOf(project, file) : null;
					if (sketch) {
						const tops = modelTops(picked);
						const edge = project.config.export?.sketchEdge === true;
						const folders = sketchNear(sketch, tops.map(modelBox)).own.map(
							(own) => own && sketchInStudio(own, { shown: true, notes: true, edge }),
						);
						data = withSketchesIn(data, folders, (one) => isTaken(one, sketch));
					}
					return {
						name: picked[0].name,
						data,
						leftOut: [...loaded.doc.undecoded.keys()].sort(),
					};
				} catch (err) {
					if (err instanceof RbxError) throw new HttpError(422, `${errorMessage(err)}.`);
					throw err;
				}
			},

			/** How many notes and drawings `POST /place/model` with `notes` would put in the file. */
			"POST /place/model/notes": async (req) => {
				const { project, file, picked } = await this.pickedFor(req);
				const sketch = await this.sketchOf(project, file);
				if (!sketch) return { notes: 0, drawings: 0, dots: 0 };
				return sketchNear(sketch, modelTops(picked).map(modelBox)).count;
			},

			/**
			 * A model file the developer has, brought into the project to be
			 * worked on by itself: `data`, kept in MODELS_DIR under its own name,
			 * or that name numbered where another file has it. The same file
			 * again is the one there already. Read first: one that is broken,
			 * newer or a place is a 422 saying so, and nothing is written.
			 */
			"POST /model/add": async (req) => {
				const project = this.project();
				const { data, fileName } = fields<{ data: unknown; fileName: string }>(req);
				const name = path
					.basename(need(fileName, "fileName", "Pass the file's name."))
					// What a file's name cannot hold on one system or another.
					.replace(/[\u0000-\u001f\\/:*?"<>|]+/g, "-")
					.replace(/^\.+/, "")
					.trim();
				if (!isModelFile(name) || /^\.rbxmx?$/i.test(name))
					throw new UserError(`${name} is not a model: choose a .rbxm or .rbxmx file.`);
				const bytes = bytesOf(data, "data", "Pass the model's bytes as `data`.");
				try {
					openModelFile(bytes, name);
				} catch (err) {
					if (!(err instanceof RbxError)) throw err;
					throw new HttpError(422, `${name} could not be opened: ${errorMessage(err)}.`);
				}
				const own = `${MODELS_DIR}/${name}`;
				const there = await readPlaceBytes(project, own).catch(() => null);
				if (there && sameBytes(there, bytes)) return { file: own };
				const file = there ? await freeFileName(project.root, MODELS_DIR, name) : own;
				const abs = safeJoin(project.root, file);
				await fs.mkdir(path.dirname(abs), { recursive: true });
				await writeFileAtomically(abs, bytes);
				return { file };
			},

			/**
			 * A model file as it would be saved now, unsaved edits and all, for a
			 * download or to be put in the place: its bytes, in its own format.
			 * Nothing is written. A 409 when it has changed since `stamp`.
			 */
			"POST /model/bytes": async (req) => {
				const project = this.project();
				const body = fields<{ file: string; stamp: string }>(req);
				const file = await this.fileNamed(project, body);
				if (!file || !isModelFile(file)) throw new HttpError(400, "That is not a model file.");
				const read = await this.placeBytes(project, file);
				if (read.stamp !== body.stamp) throw new HttpError(409, `${file} has changed. Try again.`);
				try {
					return { name: path.posix.basename(file), data: modelFileOf(read.bytes) };
				} catch (err) {
					if (err instanceof RbxError) throw new HttpError(422, `${errorMessage(err)}.`);
					throw err;
				}
			},

			/**
			 * The shapes the Models at `indexes` were made from, in their order,
			 * each where its Model now is in the world: moved, turned or scaled
			 * since. `same` says making it again loses nothing done by hand, and
			 * `changes` what it would lose, in words. A `problem` in words for a
			 * recipe that cannot be read, and null for an instance with none. A
			 * 409 when the place has changed since `stamp`.
			 */
			"POST /place/shapes": async (req) => {
				const { stamp, indexes } = fields<{ stamp: string; indexes: unknown }>(req);
				const project = this.project();
				const file = await this.fileNamed(project, { stamp });
				if (!file) throw new HttpError(404, "The project has no place file.");
				const loaded = await this.loadPlace(project, file);
				if (stamp !== loaded.stamp)
					throw new HttpError(409, "The place file has changed. Reload it.");
				if (!Array.isArray(indexes)) throw new HttpError(400, "Pass the instances as `indexes`.");
				return {
					shapes: indexes.map((index) => {
						const inst = typeof index === "number" ? loaded.order[index] : undefined;
						if (!inst) throw new HttpError(404, `No instance ${index} in the place.`);
						const made = readFlow(inst);
						if (!made) return null;
						if ("problem" in made) return { index, problem: made.problem };
						const { shape, same, changes, collide, real } = made;
						return {
							index,
							shape,
							same,
							changes,
							collide,
							...(real ? { real: toBase64(writeTips(real.tips)) } : {}),
						};
					}),
				};
			},

			/**
			 * Parts of the place as what a brush lays: `tips`, the instances of each
			 * in the order its recipe has them. Answers a model file in base64
			 * (`instanceTips.ts`), and where each part is and its own size, which for
			 * one with a mesh in it is not the size it is seen at. A 422 where one is
			 * no part.
			 */
			"POST /place/tips": async (req) => {
				const { stamp, tips } = fields<{ stamp: string; tips: unknown }>(req);
				const project = this.project();
				const file = await this.fileNamed(project, { stamp });
				if (!file) throw new HttpError(404, "The project has no place file.");
				const loaded = await this.loadPlace(project, file);
				if (stamp !== loaded.stamp)
					throw new HttpError(409, "The place file has changed. Reload it.");
				if (!Array.isArray(tips) || tips.length === 0 || !tips.every(Array.isArray))
					throw new HttpError(400, "Pass the parts of each tip as `tips`.");
				const parts = tips.map((all) =>
					all.map((index: unknown) => {
						const inst = typeof index === "number" ? loaded.order[index] : undefined;
						if (!inst) throw new HttpError(404, `No instance ${index} in the place.`);
						if (!isPart(inst)) throw new HttpError(422, `${inst.name} is not a part.`);
						return inst;
					}),
				);
				return { real: toBase64(writeTips(parts)), frames: parts.map((all) => all.map(partFrame)) };
			},

			/**
			 * The script at `index` as a graph of the project's: made where no file
			 * writes it, with the folders and the node map it needs
			 * (`placeScripts.ts`). A 409 when the place has changed since `stamp`,
			 * and a 422 where it is no script or a file has it already.
			 */
			"POST /place/script": async (req) => {
				const body = fields<{ stamp: string; index: number }>(req);
				const { stamp } = body;
				const index = need(body.index, "index");
				const project = this.project();
				const file = await this.fileNamed(project, { stamp });
				if (!file) throw new HttpError(404, "The project has no place file.");
				if (isModelFile(file)) throw new HttpError(422, "A model's scripts are its own.");
				const loaded = await this.loadPlace(project, file);
				if (stamp !== loaded.stamp)
					throw new HttpError(409, "The place file has changed. Reload it.");
				const inst = loaded.order[index];
				if (!inst) throw new HttpError(404, `No instance ${index} in the place.`);
				if (!SCRIPT_CLASSES.has(inst.className))
					throw new HttpError(422, `${inst.name} is not a script.`);
				const { scripts } = await this.placeAnswer(project, file, loaded);
				const owner = (scripts as Record<number, string>)[index];
				if (owner) throw new HttpError(422, `${owner} writes ${inst.name}.`);
				return graphOfPlaceScript(
					project,
					file,
					inst,
					newId,
					(dir, name, of) => createGraph(project, dir, name, of),
					(at) => readScript(project, at),
				);
			},

			/**
			 * The instances at `indexes` as Studio's Copy as JSON writes them
			 * (`studioJson.ts`): `text`, and `leftOut`, what it could not carry.
			 * Unsaved edits and all; a 409 when the place has changed since `stamp`.
			 */
			"POST /place/json": async (req) => {
				const { stamp, indexes } = fields<{ stamp: string; indexes: unknown }>(req);
				const project = this.project();
				const file = await this.fileNamed(project, { stamp });
				if (!file) throw new HttpError(404, "The project has no place file.");
				const loaded = await this.loadPlace(project, file);
				if (stamp !== loaded.stamp)
					throw new HttpError(409, "The place file has changed. Reload it.");
				const picked = (Array.isArray(indexes) ? indexes : []).map((index) => {
					const inst = typeof index === "number" ? loaded.order[index] : undefined;
					if (!inst) throw new HttpError(404, `No instance ${index} in the place.`);
					return inst;
				});
				if (picked.length === 0) throw new HttpError(400, "Pass the instances as `indexes`.");
				return studioJson(picked);
			},

			/**
			 * Takes out of the place the scripts an export reports as left in
			 * it: each written once by a linked file the project no longer has.
			 * `scripts` names them by `file`, `path` and `id`, as the report's
			 * `left` lists them; one that is not in that list is a 422, and
			 * nothing is removed. Never anything else in the place. What is
			 * inside a script goes with it, and its links go, as a deletion in
			 * Explorer takes them. An unsaved edit, as that is; a 409 when the
			 * place has changed since `stamp`.
			 *
			 * Answers with the place as `GET /place` does, `removed`, and
			 * `undo`: for each deletion in the order made, the change that
			 * undoes it as `POST /place/instance` takes it, to be sent last first.
			 */
			"POST /place/remove-left": async (req) => {
				const body = fields<{ stamp: string; scripts: unknown }>(req);
				const project = this.project();
				const file = await findPlaceFile(project.root, project.config);
				if (!file) throw new HttpError(404, "The project has no place file.");
				const stamp = need(text(body.stamp), "stamp");
				const read = await this.placeBytes(project, file);
				if (stamp !== read.stamp)
					throw new HttpError(409, "The place file has changed. Reload it.");
				const asked = leftAsked(body.scripts);
				if (asked.length === 0) throw new HttpError(400, "`scripts` names no script.");

				const entries = await placeEntries(project);
				const leftIn = (doc: RbxDocument) => planPlaceUpdate(doc, entries).left ?? [];
				let bytes = read.bytes;
				let doc = readRbx(bytes);
				const rows = leftRows(leftIn(doc));
				const picked = new Set<number>();
				for (const one of asked) {
					const row = rows.findIndex((r) => sameLeftRow(r, one));
					if (row === -1)
						throw new HttpError(
							422,
							`${one.path.join(".")} is not a script ${one.file} left in the place.`,
						);
					picked.add(row);
				}
				// One inside another that goes is gone with it.
				const tops = [...picked].filter((row) => {
					for (let up = rows[row].under; up !== undefined; up = rows[up].under)
						if (picked.has(up)) return false;
					return true;
				});

				// Every deletion made before anything is kept: all of them, or none.
				const steps: {
					undone: InstanceChange<RbxInstance>;
					indexOf: Map<InstanceRef | undefined, number>;
					from: string[];
					ids: Set<string>;
				}[] = [];
				try {
					for (const row of tops) {
						const left = leftIn(doc);
						const inst = left[leftRows(left).findIndex((r) => sameLeftRow(r, rows[row]))]?.inst;
						if (inst?.ref === undefined)
							throw new RbxError(`${rows[row].path.join(".")} is no longer in the place`);
						const ids = new Set<string>();
						for (const inside of walk([inst])) {
							const id = inside.props.get("UniqueId")?.value;
							if (typeof id === "string") ids.add(id).add(legacyBinaryUniqueId(id));
						}
						const from = pathOf(inst);
						const made = changeInstances(bytes, { kind: "delete", target: inst.ref });
						bytes = made.bytes;
						doc = readRbx(bytes);
						const { order } = outlinePlace(doc);
						steps.push({
							undone: made.undo,
							indexOf: new Map(order.map((other, i) => [other.ref, i])),
							from,
							ids,
						});
					}
				} catch (err) {
					if (err instanceof RbxError) throw new HttpError(422, errorMessage(err));
					throw err;
				}

				const now = await this.stage(project, file, read, bytes);
				const undo: (Record<string, unknown> | null)[] = [];
				for (const step of steps) {
					const links = await unlinkUnder(project, step.from, step.ids);
					undo.push(
						undoBody(step.undone, (other) => step.indexOf.get(other.ref), links, false) ?? null,
					);
				}
				return {
					...(await this.placeAnswer(project, file, now)),
					removed: picked.size,
					undo,
				};
			},

			/**
			 * Writes the place's unsaved edits into its file, the file as it
			 * was copied under `.roswaal/backups/` first unless it still holds
			 * what the last save here wrote. A 409 with code
			 * `place-changed-on-disk` when the file changed since the edits
			 * began -- Studio saved it -- unless `overwrite`. Answers with the
			 * place as `GET /place` does, at the same stamp, and `backup`.
			 */
			"POST /place/save": async (req) => {
				const body = fields<{
					file: string;
					stamp: string;
					overwrite: boolean;
					copy: boolean;
					fast: boolean;
				}>(req);
				const { overwrite, fast } = body;
				const project = this.project();
				const file = await this.fileNamed(project, body);
				if (!file) throw new HttpError(404, "The project has no place file.");
				if (isModelFile(file)) return this.saveModel(project, file, body);
				const read = await this.placeBytes(project, file);
				let backup: string | undefined;
				if (read.edits) {
					if (read.edits.base !== read.disk && overwrite !== true)
						throw new HttpError(409, `${file} changed on disk since your edits began.`, {
							code: "place-changed-on-disk",
						});
					// Nothing reaches the file that has not been read whole.
					this.heldToKept(project, file, read.edits, "saved", fast === true);
					const key = path.join(project.root, file);
					const saving = read.edits;
					backup = await writePlaceFile(
						project,
						file,
						await readPlaceBytes(project, file),
						saving.bytes,
						this.placeWrites.get(key) !== read.disk,
					);
					// The file's stamp now: the edits' own may be a re-reading's (heldToKept).
					const saved = placeStamp(file, saving.bytes);
					// A change made while the file was written was made on top of
					// what it now holds: it stays, unsaved, begun from the save.
					const since = this.unsaved.get(key);
					if (since === saving) this.unsaved.delete(key);
					else if (since) {
						since.base = saved;
						since.seen = saved;
						since.links = await readLinksText(project);
					}
					this.placeWrites.set(key, saved);
					this.savedAs.set(saving, saved);
					await this.noteSave(project);
				}
				const now = await this.loadPlace(project, file);
				return { ...(await this.placeAnswer(project, file, now)), ...(backup ? { backup } : {}) };
			},

			/**
			 * Lets the place's unsaved edits go: the place is the file again,
			 * and `.roswaal/place.json` as it was before the first of them.
			 */
			"POST /place/revert": async (req) => {
				const project = this.project();
				const file = await this.fileNamed(project, fields<{ file: string }>(req));
				if (!file) throw new HttpError(404, "The project has no place file.");
				const key = path.join(project.root, file);
				const edits = this.unsaved.get(key);
				if (edits) {
					this.unsaved.delete(key);
					if (!isModelFile(file)) await putLinksBack(project, edits.links);
				}
				return this.placeAnswer(project, file, await this.loadPlace(project, file));
			},

			/**
			 * Keeps the unsaved edits over a file that changed on disk under
			 * them: the next save writes them over it without asking.
			 */
			"POST /place/keep": async (req) => {
				const project = this.project();
				const file = await this.fileNamed(project, fields<{ file: string }>(req));
				if (!file) throw new HttpError(404, "The project has no place file.");
				const read = await this.placeBytes(project, file);
				if (read.edits) read.edits.base = read.disk;
				return this.placeAnswer(project, file, await this.loadPlace(project, file));
			},

			/**
			 * One instance's properties, as text. A 409 when the place has
			 * changed since `stamp`, since an index into the old tree names
			 * something else in the new one.
			 */
			/**
			 * Copies one instance of the place, and everything inside it, out to a
			 * binary model file a node map can sync from. The place keeps it:
			 * nothing is taken out of a place. A Ref to something outside the copy
			 * is written as nil. A 409 where the file is there already.
			 */
			"POST /place/extract": async (req) => {
				const project = this.project();
				const { stamp, index, to } = fields<{ stamp: string; index: number; to: string }>(req);
				const file = await this.fileNamed(project, { stamp });
				if (!file) throw new HttpError(404, "The project has no place file.");
				const target = need(to, "to");
				if (!/\.rbxm$/i.test(target)) throw new HttpError(400, "A model file ends in .rbxm.");
				const loaded = await this.loadPlace(project, file);
				if (stamp !== loaded.stamp)
					throw new HttpError(409, "The place file has changed. Reload it.");
				const inst = loaded.order[Number(index)];
				if (!inst) throw new HttpError(404, `No instance ${index} in the place.`);
				if (inst.service)
					throw new HttpError(400, `${inst.name} is a service, and a service is not a model.`);
				const abs = safeJoin(project.root, target);
				if (
					await fs.stat(abs).then(
						() => true,
						() => false,
					)
				)
					throw new HttpError(409, `${target} is there already.`);
				const bytes = writeBinaryPlace({
					format: "binary",
					roots: [inst],
					instances: [],
					undecoded: new Map(),
				});
				await fs.mkdir(path.dirname(abs), { recursive: true });
				await fs.writeFile(abs, bytes);
				return {
					path: target,
					// Properties the reader does not decode are not in the copy.
					leftOut: [...loaded.doc.undecoded.keys()].sort(),
				};
			},

			"GET /place/instance": async (req) => {
				const project = this.project();
				const file = await this.fileNamed(project, { stamp: req.query?.stamp });
				if (!file) throw new HttpError(404, "The project has no place file.");
				const loaded = await this.loadPlace(project, file);
				if (query(req, "stamp") !== loaded.stamp)
					throw new HttpError(409, "The place file has changed. Reload it.");
				const index = Number(query(req, "index"));
				const inst = loaded.order[index];
				if (!inst) throw new HttpError(404, `No instance ${index} in the place.`);
				return describeInstance(inst, index, (other) => loaded.index.get(other), loaded.doc);
			},

			/**
			 * Several instances described as `GET /place/instance` does one, in
			 * the order of `indexes`: for Properties with thousands picked. A 409
			 * when the place has changed since `stamp`.
			 */
			"POST /place/instances": async (req) => {
				const { stamp, indexes } = fields<{ stamp: string; indexes: unknown }>(req);
				const project = this.project();
				const file = await this.fileNamed(project, { stamp });
				if (!file) throw new HttpError(404, "The project has no place file.");
				const loaded = await this.loadPlace(project, file);
				if (stamp !== loaded.stamp)
					throw new HttpError(409, "The place file has changed. Reload it.");
				if (!Array.isArray(indexes)) throw new HttpError(400, "Pass the instances as `indexes`.");
				return indexes.map((index) => {
					const inst = typeof index === "number" ? loaded.order[index] : undefined;
					if (!inst) throw new HttpError(404, `No instance ${index} in the place.`);
					return describeInstance(inst, index, (other) => loaded.index.get(other), loaded.doc);
				});
			},

			/**
			 * The DataModel as the project knows it: the place's instances and
			 * what the node maps' files add, for instance-aware lint, hover and
			 * completion. Answers without a place too, from the files alone.
			 */
			/**
			 * The services the project's Luau reaches -- its files, and the
			 * scripts inside the place -- for DataModel, which lists those and the
			 * ones holding something, and keeps the rest behind Add Service.
			 */
			"GET /place/services": async () => {
				const project = this.project();
				const used = new Set<string>();
				const luau = await walkFiles(project.root, { accept: (n) => /\.(luau|lua)$/.test(n) });
				const seen = new Map<string, { text: string; names: readonly string[] }>();
				for (const file of luau) {
					const text = await fs.readFile(file.abs, "utf8").catch(() => "");
					const kept = this.servicesByFile.get(file.abs);
					const names = kept && kept.text === text ? kept.names : [...servicesUsed(text)];
					seen.set(file.abs, { text, names });
					for (const name of names) used.add(name);
				}
				// Files gone since are let go.
				this.servicesByFile = seen;
				const place = await findPlaceFile(project.root, project.config);
				if (place) {
					const loaded = await this.loadPlace(project, place).catch(() => null);
					if (loaded) {
						const kept = this.servicesInPlace;
						let names: readonly string[];
						if (kept && kept.root === project.root && kept.stamp === loaded.stamp)
							names = kept.names;
						else {
							const inPlace = new Set<string>();
							const text = new TextDecoder();
							for (const inst of loaded.doc.instances) {
								const source = inst.props.get("Source")?.value;
								const code =
									source instanceof Uint8Array
										? text.decode(source)
										: typeof source === "string"
											? source
											: null;
								if (code !== null) for (const name of servicesUsed(code)) inPlace.add(name);
							}
							names = [...inPlace];
							this.servicesInPlace = { root: project.root, stamp: loaded.stamp, names };
						}
						for (const name of names) used.add(name);
					}
				}
				return { used: [...used].sort() };
			},

			"GET /instances": async () => {
				const project = this.project();
				const file = await findPlaceFile(project.root, project.config);
				let place: PlaceOutline | null = null;
				// A place that will not read leaves the files' instances to answer with.
				if (file)
					place = await this.loadPlace(project, file).then(
						(p) => p.outline,
						() => null,
					);
				return { outline: await projectInstances(project, place) };
			},
		};
	}

	/** What Luau and graphs can see: modules, types, locations and `.luaurc`. */
	private luauRoutes(): Record<string, RouteHandler> {
		return {
			/**
			 * The modules a Luau file's locals hold -- `local Flux =
			 * require(Packages.Flux)` -- followed to what each gives back, for
			 * hover to describe `Flux.new`. `text` is the file as the editor
			 * has it, when that differs from the disk.
			 */
			"POST /luau/modules": async (req) => {
				const { path: given, text: edited } = fields<{ path: string; text: string }>(req);
				const file = need(given, "path", "Which file? Pass its `path`.");
				const project = this.project();
				// A graph's code runs from the file it compiles to.
				const runsFrom = file.endsWith(".nodescript")
					? ((await graphOutputPath(project, file)) ?? file)
					: file;
				return {
					modules: await modulesRequiredBy(project, runsFrom, edited),
					// Where the file is in the DataModel, for `script.Parent`.
					self: await instancePathOf(project, runsFrom),
				};
			},

			// Types and functions together: both are what a module exports, and
			// both change when somebody edits one.
			"GET /types": async () => {
				const project = this.project();
				const [types, functions] = await Promise.all([
					exportedTypes(project),
					exportedModuleFunctions(project),
				]);
				return { types, functions };
			},

			"GET /resolve": async (req) => ({
				location: await locateFile(this.project(), query(req, "path")),
			}),

			/**
			 * Every `.luaurc` in the project, as text.
			 *
			 * All of them rather than the chain for one script: the editor keeps
			 * several graphs open and asks which aliases are in scope on every
			 * keystroke in a specifier field, and `chainFor` turns this into that
			 * answer without a round trip.
			 */
			"GET /luaurc": async () => ({ files: await readLuaurcFiles(this.project()) }),

			/**
			 * Writes one, whole.
			 *
			 * The caller sends the file's whole text because a `.luaurc` is the
			 * developer's: it may carry `languageMode` and settings that are none
			 * of our business, and rebuilding it from the aliases we understood
			 * would drop the rest without saying so.
			 */
			"PUT /luaurc": async (req) => {
				const { dir, text: contents } = fields<{ dir: string; text: string }>(req);
				if (typeof contents !== "string") throw new HttpError(400, "text is required");
				await writeLuaurcFile(this.project(), typeof dir === "string" ? dir : "", contents);
				return { files: await readLuaurcFiles(this.project()) };
			},
		};
	}

	/** Wally packages, vendored code, and Rojo project files read into maps. */
	private packageRoutes(): Record<string, RouteHandler> {
		return {
			/**
			 * Adds `scope/name[@version]` to wally.toml and installs it, with what
			 * it depends on, from the Wally registry -- asking it as little as it
			 * can. What could not be installed is said, not retried.
			 */
			"POST /wally/add": async (req) => {
				const { spec, realm, alias, choose } = fields<{
					spec: string;
					realm: string;
					alias: string;
					choose: boolean;
				}>(req);
				const wanted = need(spec, "spec", "Which package? Pass its `spec`, scope/name.");
				// `choose`: with no version given and more than one listed, answer
				// the versions rather than install the newest.
				const added = await addFromWally(this.project(), wanted, realmOf(realm), alias, {
					choose: choose === true,
				});
				await syncPackages(this.project()).catch(() => []);
				if (!added.choose) await this.noteSave(this.project());
				return added;
			},

			/** A package from a zip: a Wally package where `wally install` puts one, anything else vendored. */
			"POST /wally/zip": async (req) => {
				const { data, alias, realm, fileName } = fields<{
					data: unknown;
					alias: string;
					realm: string;
					fileName: string;
				}>(req);
				const bytes = bytesOf(data, "data", "Pass the zip's bytes as `data`.");
				const added = await installZip(this.project(), bytes, {
					alias,
					realm: realmOf(realm),
					fileName,
				});
				await syncPackages(this.project()).catch(() => []);
				return added;
			},

			/** Files that still require a Wally package, before it is removed. */
			"GET /wally/uses": async (req) => ({
				uses: await packageUses(
					this.project(),
					query(req, "alias"),
					realmOf(req.query?.realm) ?? "shared",
				),
			}),

			/** Takes a Wally dependency out, with the `_Index` folders only it kept. */
			"POST /wally/remove": async (req) => {
				const { alias, realm, vendored } = fields<{
					alias: string;
					realm: string;
					vendored: boolean;
				}>(req);
				const name = need(alias, "alias", "Which package? Pass its `alias`.");
				return removePackage(this.project(), name, realmOf(realm), { vendored: vendored === true });
			},

			/** A GitHub repository, vendored into Packages/. The daemon's alone; see `githubDownload`. */
			"POST /wally/github": async (req) => {
				const { repo, alias } = fields<{ repo: string; alias: string }>(req);
				const named = need(repo, "repo", "Which repository? Pass `repo`, owner/repo.");
				const added = await installGithub(
					this.project(),
					named,
					this.ability("githubDownload"),
					alias,
				);
				await syncPackages(this.project()).catch(() => []);
				return added;
			},

			/**
			 * The Rojo project files in the project's root, and which already
			 * have a map writing them: what Import Rojo project offers.
			 */
			"GET /rojo/projects": async () => ({ projects: await findRojoProjects(this.project()) }),

			/** Reads a Rojo project file into a node map. See `importRojoProject`. */
			"POST /rojo/import": async (req) => {
				const file = need(
					fields<{ file: string }>(req).file,
					"file",
					"Which project file? Pass its `file`.",
				);
				const imported = await importRojoProject(this.project(), file);
				// The map's synced folders get their graph folders, as a new project's do.
				await makeGraphFolders(this.project()).catch(() => []);
				return imported;
			},
		};
	}

	/** Graphs and node maps: reading, saving and creating them. */
	private documentRoutes(): Record<string, RouteHandler> {
		return {
			"GET /script": async (req) => ({
				script: await readScript(this.project(), query(req, "path")),
			}),

			"PUT /script": async (req) => {
				const { path: relPath, script } = fields<{ path: string; script: NodeScript }>(req);
				await writeScript(this.project(), need(relPath, "path"), need(script, "script"));
				return { ok: true };
			},

			"POST /script/create": async (req) => {
				const project = this.project();
				const { dir, name, scriptClass } = fields<{
					dir: string;
					name: string;
					scriptClass: NodeScript["scriptClass"];
				}>(req);
				return createGraph(project, dir ?? project.config.sourceDir, name, scriptClass);
			},

			/**
			 * A new graph as another graph's child. A graph with no children yet
			 * becomes its folder's `init.nodescript` first -- `Foo.nodescript`
			 * to `Foo/init.nodescript` -- as Rojo makes a folder holding
			 * `init.server.luau` a Script, and a Rojo meta file beside its Luau
			 * goes with it. In Dynamic mode it is compiled again there, which
			 * removes the Luau it wrote before.
			 */
			"POST /script/child": async (req) => {
				const project = this.project();
				const { parent, name, scriptClass } = fields<{
					parent: string;
					name: string;
					scriptClass: NodeScript["scriptClass"];
				}>(req);
				const graph = need(parent, "parent");
				const before = await graphOutputPath(project, graph);
				const nested = await nestScript(project, graph);
				if (nested.moved) {
					// The graph, now its folder's init, writes its Luau there.
					const after = await graphOutputPath(project, nested.graph);
					if (before && after) await moveMetaFile(project, before, after);
					if (project.config.compileMode === "hot")
						await compileScript(project, nested.graph, { write: true });
				}
				const child = await createGraph(project, nested.dir, name, scriptClass);
				return { ...child, parent: nested.graph, moved: nested.moved };
			},

			/**
			 * A `.luau` file as a new graph, beside the graphs, where compiling it
			 * would write that same file back.
			 *
			 * The file itself is left alone, and compiling over it is refused
			 * until it is taken over with force, as with any file Roswaal did not
			 * write. A graph already at the path is never replaced: it may be the
			 * one you built by hand.
			 */
			"POST /script/import": async (req) => {
				const project = this.project();
				const body = fields<{
					path: string;
					locals?: TopLevelLocals;
					mode?: ImportMode;
					target?: Target;
					/** Import over the graph an earlier import of this file made. */
					replace?: boolean;
					/** Statements kept as code share Code Blocks. */
					codeRuns?: boolean;
					rewrites?: Rewrites;
				}>(req);
				const luauPath = need(body.path, "path");
				const fileName = path.posix.basename(luauPath);
				const { name, scriptClass } = graphNameOf(fileName);
				const relPath = importGraphPath(project, luauPath);
				const source = await readText(project, luauPath);
				if (source.length > LARGEST_IMPORT)
					throw new HttpError(
						422,
						`${fileName} is larger than ${LARGEST_IMPORT / 1024 / 1024} MiB, more than Roswaal imports as a graph.`,
					);
				// Whether anything is there is asked apart from reading it. A graph
				// that cannot be read -- not JSON, or from a newer Roswaal -- is
				// still somebody's graph, not a free path.
				const taken = await exists(safeJoin(project.root, relPath));
				const existing = taken ? await readScript(project, relPath).catch(() => null) : null;
				if (taken && !existing)
					throw new HttpError(
						409,
						`${relPath} is there but cannot be read as a graph, so it is not imported over. Move or rename it first.`,
					);
				if (existing && !body.replace)
					throw new HttpError(
						409,
						`${relPath} already exists. Move or rename it to import ${fileName}.`,
					);
				// Only over a graph an import made, and only while the file is
				// still the one written by hand: once the graph is compiled over
				// it, the file is the graph's.
				if (existing && existing.asWritten !== true)
					throw new HttpError(
						409,
						`${relPath} was not imported from ${fileName}, so it is not imported over. Move or rename it first.`,
					);
				if (existing && /^-- roswaal-graph: /m.test(source.slice(0, 512)))
					throw new HttpError(
						409,
						`${fileName} is compiled from ${relPath} now. Change the graph instead.`,
					);

				const result = importLuau(source, {
					name,
					scriptClass,
					target: body.target ?? project.config.target,
					locals: body.locals,
					mode: body.mode,
					...(body.codeRuns !== undefined ? { codeRuns: body.codeRuns } : {}),
					...(body.rewrites ? { rewrites: body.rewrites } : {}),
					idPrefix: newId().slice(0, 8),
				});
				if (!result.ok)
					throw new HttpError(422, `${fileName} could not be read as Luau. ${result.error}`);
				await writeScript(project, relPath, result.script);
				// Read back, so an `init` file comes back named for its folder, as a read would.
				const script = await readScript(project, relPath);
				return { path: relPath, script, report: result.report };
			},

			/**
			 * Recover graph: generated Luau whose graph is gone, made a graph
			 * again where compiling it writes this same file.
			 *
			 * From the draft when one is given, else the file. A file already gone
			 * -- its graph deleted with it, its tab still open -- is recovered from
			 * the text the tab sends. The header is not
			 * imported. The graph keeps the header's id unless another graph has
			 * it, so the file stays the recovered graph's. Refused when a graph
			 * still writes the file, or something is already where the graph
			 * would go. In Dynamic mode the graph is compiled at once.
			 */
			"POST /script/recover": async (req) => {
				const project = this.project();
				const body = fields<{ path: string; draft?: string }>(req);
				const luauPath = toPosix(need(body.path, "path"));
				const fileName = path.posix.basename(luauPath);
				const onDisk = await readText(project, luauPath).catch(() => null);
				const given = typeof body.draft === "string" ? body.draft : null;
				if (onDisk === null && given === null)
					throw new HttpError(404, `${luauPath} is not in the project.`);
				const header = /^-- roswaal-graph: (.+)$/m.exec((onDisk ?? given ?? "").slice(0, 512));
				if (!header)
					throw new HttpError(
						409,
						`Roswaal did not write ${fileName}. Use Import as graph instead.`,
					);
				const { writers, ids, unsure } = await graphWriters(project);
				const writer = writers.get(luauPath);
				if (writer) throw new HttpError(409, `${writer} writes ${fileName}: it has a graph.`);
				if (unsure)
					throw new HttpError(
						409,
						"A graph in the project will not read, and it may be the one that writes this file. Fix it first.",
					);
				const relPath = importGraphPath(project, luauPath);
				if (await exists(safeJoin(project.root, relPath)))
					throw new HttpError(
						409,
						`${relPath} is already there. Move or rename it to recover ${fileName}.`,
					);
				const text = given ?? onDisk ?? "";
				if (text.length > LARGEST_IMPORT)
					throw new HttpError(
						422,
						`${fileName} is larger than ${LARGEST_IMPORT / 1024 / 1024} MiB, more than Roswaal imports as a graph.`,
					);
				const { directives, body: lines } = splitDraft(text);
				const { name, scriptClass } = graphNameOf(fileName);
				const result = importLuau([...directives, ...lines].join("\n"), {
					name,
					scriptClass,
					target: project.config.target,
					idPrefix: newId().slice(0, 8),
				});
				if (!result.ok)
					throw new HttpError(422, `${fileName} could not be read as Luau. ${result.error}`);
				const id = header[1].trim();
				await writeScript(project, relPath, {
					...result.script,
					...(ids.has(id) ? {} : { id }),
				});
				const script = await readScript(project, relPath);
				const compiled =
					project.config.compileMode === "hot"
						? await compileScript(project, relPath, { write: true }).catch(() => null)
						: null;
				return { path: relPath, script, report: result.report, compiled };
			},

			/**
			 * Syncback: a generated file edited since it was compiled, imported
			 * back as its graph, so the graph says what the file now does.
			 *
			 * Answers the graph rather than writing it: the editor takes it as one
			 * edit, which Undo puts back. It keeps the graph's identity (its id,
			 * name, kind and target) and imports as the graph was last imported,
			 * or as Import as graph would.
			 */
			"POST /script/syncback": async (req) => {
				const project = this.project();
				const relPath = need(fields<{ path: string }>(req).path, "path");
				const graph = await readScript(project, relPath);
				const outputPath = await graphOutputPath(project, relPath);
				if (!outputPath) throw new HttpError(409, `${relPath} writes no file to bring back.`);
				const text = await readText(project, outputPath).catch(() => null);
				if (text === null) throw new HttpError(409, `${outputPath} is not there.`);
				if (text.length > LARGEST_IMPORT)
					throw new HttpError(
						422,
						`${outputPath} is larger than ${LARGEST_IMPORT / 1024 / 1024} MiB, more than Roswaal imports as a graph.`,
					);
				const source = editedOutput(text);
				if (source === null)
					throw new HttpError(
						409,
						`${outputPath} is as the graph wrote it, or Roswaal did not write it: nothing to bring back.`,
					);
				const result = importLuau(source, {
					name: graph.name,
					scriptClass: graph.scriptClass,
					target: graph.target,
					locals: graph.importedAs?.locals,
					mode: graph.importedAs?.mode,
					...(graph.importedAs?.codeRuns !== undefined
						? { codeRuns: graph.importedAs.codeRuns }
						: {}),
					idPrefix: newId().slice(0, 8),
				});
				if (!result.ok)
					throw new HttpError(422, `${outputPath} could not be read as Luau. ${result.error}`);
				const script: NodeScript = {
					...result.script,
					id: graph.id,
					name: graph.name,
					scriptClass: graph.scriptClass,
					target: graph.target,
					...(graph.runContext ? { runContext: graph.runContext } : {}),
					...(graph.init ? { init: graph.init } : {}),
					...(graph.importedAs ? { importedAs: graph.importedAs } : {}),
				};
				return { script, report: result.report };
			},

			/**
			 * A graph's generated Luau opened as a draft in the code editor
			 * (`open: true`), or let go of (`open: false`). While it is open,
			 * Dynamic compiles of the graph wait, so the file the draft began
			 * from is not written under it. Letting go compiles the graph once,
			 * in Dynamic mode, if a compile waited.
			 */
			"POST /script/draft": async (req) => {
				const project = this.project();
				const body = fields<{ path: string; open: boolean; all: boolean }>(req);
				// Every draft let go of at once, by a page that has just loaded:
				// drafts live in the page, so one reloaded holds none, and without
				// this the graphs it had drafts of stayed held until the project
				// was opened again. Each that missed a compile gets it now.
				if (body.all === true && body.open === false) {
					const held = [...this.drafts.entries()];
					this.drafts.clear();
					const compiled: Awaited<ReturnType<typeof compileScript>>[] = [];
					if (project.config.compileMode === "hot")
						for (const [graph, draft] of held)
							if (draft.missed)
								compiled.push(
									await compileScript(project, graph, { write: true, skipUnchanged: true }),
								);
					return { open: false, released: held.length, compiledAll: compiled };
				}
				const relPath = toPosix(need(body.path, "path"));
				if (body.open === true) {
					if (!this.drafts.has(relPath)) this.drafts.set(relPath, { missed: false });
					return { open: true };
				}
				const draft = this.drafts.get(relPath);
				this.drafts.delete(relPath);
				if (!draft?.missed || project.config.compileMode !== "hot") return { open: false };
				const outcome = await compileScript(project, relPath, { write: true, skipUnchanged: true });
				return { open: false, compiled: outcome };
			},

			/**
			 * What applying a draft would do: the graph with the draft's changes
			 * patched in, keeping every node the draft leaves alone, and a
			 * preview of the change. Answers, writes nothing; the editor applies
			 * it as one edit. `script` is the graph as the editor has it, which
			 * may be newer than the file; the file's when absent.
			 */
			"POST /script/draft/preview": async (req) => {
				const project = this.project();
				const body = fields<{ path: string; draft: string; script?: NodeScript }>(req);
				const relPath = toPosix(need(body.path, "path"));
				const draft = typeof body.draft === "string" ? body.draft : "";
				if (draft.length > LARGEST_IMPORT)
					throw new HttpError(
						422,
						`The draft is larger than ${LARGEST_IMPORT / 1024 / 1024} MiB, more than Roswaal imports as a graph.`,
					);
				const graph = body.script ?? (await readScript(project, relPath));
				const luaurc = await readLuaurcFiles(project);
				const compiled = compileGraph(project, relPath, graph, luaurc);
				const result = syncbackDraft({
					graph,
					compiled,
					draft,
					registry: project.registry,
					compile: (script) => compileGraph(project, relPath, script, luaurc),
					idPrefix: newId().slice(0, 8),
				});
				if (!result.ok)
					throw new HttpError(422, `The draft could not be read as Luau. ${result.error}`);
				return { script: result.script, preview: result.preview };
			},

			/**
			 * Convert to Code Block and Convert to Expression (see core/fold.ts):
			 * nodes folded into one, the graph's own compile the text and the
			 * check. Not saved: the app applies it as one edit. A refusal is an
			 * answer, with its reason, not an error.
			 */
			"POST /script/fold": async (req) => {
				const project = this.project();
				const body = fields<{
					path: string;
					nodes: string[];
					as: "block" | "expression";
					script?: NodeScript;
				}>(req);
				const relPath = toPosix(need(body.path, "path"));
				const nodes = Array.isArray(body.nodes)
					? body.nodes.filter((n) => typeof n === "string")
					: [];
				const graph = body.script ?? (await readScript(project, relPath));
				const luaurc = await readLuaurcFiles(project);
				const fold = body.as === "expression" ? foldToExpression : foldToBlock;
				return fold({
					script: graph,
					registry: project.registry,
					nodes,
					compile: (script) => compileGraph(project, relPath, script, luaurc),
					idPrefix: newId().slice(0, 8),
				});
			},

			/**
			 * Convert to Nodes: Code Blocks made into the nodes their code
			 * imports as, and nothing else. The graph's own Luau is the draft,
			 * so syncback's check holds the result to writing the same file.
			 * Not saved: the app applies it as one edit, undone as one.
			 */
			"POST /script/unfold": async (req) => {
				const project = this.project();
				const body = fields<{ path: string; nodes: string[]; script?: NodeScript }>(req);
				const relPath = toPosix(need(body.path, "path"));
				const nodes = Array.isArray(body.nodes)
					? body.nodes.filter((n) => typeof n === "string")
					: [];
				const graph = body.script ?? (await readScript(project, relPath));
				const luaurc = await readLuaurcFiles(project);
				const compiled = compileGraph(project, relPath, graph, luaurc);
				const result = syncbackDraft({
					graph,
					compiled,
					draft: compiled.code,
					registry: project.registry,
					compile: (script) => compileGraph(project, relPath, script, luaurc),
					idPrefix: newId().slice(0, 8),
					unfold: nodes,
				});
				if (!result.ok)
					throw new HttpError(422, `The Code Block could not be read as Luau. ${result.error}`);
				return { script: result.script, preview: result.preview };
			},

			/**
			 * Moves a graph, or a folder with every graph in it. Their meta files
			 * follow their Luau, Dynamic mode compiles them where they are now,
			 * and a script left with no children may flatten: see `reshape.ts`.
			 */
			"POST /script/move": async (req) => {
				const project = this.project();
				const { from, toDir } = fields<{ from: string; toDir: string }>(req);
				const source = need(from, "from");
				assertNotLoneInit(source, "move");
				const before = await outputsOf(project, await graphsUnder(project, source));
				this.noEditsUnder(project, source);
				const moved = await moveEntry(project, source, need(toDir, "toDir"));
				await afterMove(project, source, moved, before);
				const maps = await followMaps(project, source, moved);
				const flattened = await flattenIfEmpty(project, path.posix.dirname(toPosix(source)));
				return {
					path: moved,
					...(flattened ? { flattened } : {}),
					...(maps.length > 0 ? { maps } : {}),
				};
			},

			/** Deletes a graph or a folder, and the Luau Roswaal wrote for it. */
			"POST /script/delete": async (req) => {
				const target = String(fields<{ path: string }>(req).path ?? "");
				this.noEditsUnder(this.project(), target);
				const flattened = await deleteGraphs(this.project(), target);
				return { ok: true, ...(flattened ? { flattened } : {}) };
			},

			"GET /map": async (req) => ({ map: await readMap(this.project(), query(req, "path")) }),

			"PUT /map": async (req) => {
				const { path: relPath, map } = fields<{ path: string; map: NodeMap }>(req);
				const saved = need(map, "map");
				await writeMap(this.project(), need(relPath, "path"), saved);
				// The graph folders its synced folders need, at once: graphs can be made there
				// before the project file is written (the author, 10 Dec 2026).
				const graphFolders = await makeMapGraphFolders(this.project(), saved).catch(() => []);
				return { ok: true, ...(graphFolders.length > 0 ? { graphFolders } : {}) };
			},

			/**
			 * Makes a map the served one: it writes default.project.json, which
			 * `rojo serve` reads, and the map that did writes its own under
			 * .roswaal. Both are written and compiled. Answers the maps changed.
			 */
			"POST /map/serve": async (req) => {
				const project = this.project();
				const target = need(fields<{ path: string }>(req).path, "path");
				const map = await readMap(project, target);
				if (isFilesystemMap(map))
					throw new HttpError(400, "A filesystem map writes no project file to serve.");
				const changed: string[] = [];
				const was = await servedMap(project);
				if (was !== null && was !== target) {
					const other = await readMap(project, was);
					other.output = parkedOutput(was);
					await writeMap(project, was, other);
					await compileMap(project, was, { write: true, sync: false });
					changed.push(was);
				}
				if (tidyPath(map.output) !== SERVED_OUTPUT) {
					const parked = tidyPath(map.output);
					map.output = SERVED_OUTPUT;
					await writeMap(project, target, map);
					// Its own file under .roswaal is nobody's now.
					if (parked.startsWith(".roswaal/"))
						await fs.rm(safeJoin(project.root, parked), { force: true }).catch(() => undefined);
				}
				await compileMap(project, target, { write: true, sync: false });
				changed.push(target);
				for (const one of await syncPackages(project).catch(() => [])) {
					if (!changed.includes(one)) changed.push(one);
				}
				return { changed };
			},

			"POST /map/create": async (req) => {
				const project = this.project();
				const { dir, name } = fields<{ dir: string; name: string }>(req);
				const safeName = graphName(name ?? "Tree") || "Tree";
				const relPath = path.posix.join(dir ?? project.config.sourceDir, `${safeName}.nodemap`);
				// A map describes where files end up, and that question has a
				// different shape per runtime. The project already says which
				// one it is, so a new map starts as the kind that project needs
				// rather than as the kind Roblox needed.
				const map =
					project.config.target === "lune"
						? emptyFilesystemMap(safeName, newId(), newId)
						: emptyMap(safeName, newId(), newId, project.config.outDir);
				// One map is served. With one already writing default.project.json,
				// a new map writes its own, under .roswaal, until it is served.
				if (!isFilesystemMap(map) && (await servedMap(project)) !== null)
					map.output = parkedOutput(relPath);
				await writeMap(project, relPath, map);
				return { path: relPath, map };
			},
		};
	}

	/** Folders and entries in the tree, and handing one to the machine. */
	private entryRoutes(): Record<string, RouteHandler> {
		return {
			"POST /folder/create": async (req) => {
				const relPath = need(fields<{ path: string }>(req).path, "path", "Provide a path.");
				return { path: await createFolder(this.project(), relPath) };
			},

			"POST /entry/reveal": async (req) => {
				const project = this.project();
				const { path: relPath } = fields<{ path: string }>(req);
				await this.ability("reveal")(relPath ? safeJoin(project.root, relPath) : project.root);
				return { ok: true };
			},

			/**
			 * Hands a file to the developer's own editor.
			 *
			 * Roswaal owns the graphs; it does not want to own the Luau somebody
			 * wrote by hand, and showing that file read-only while offering no way
			 * out of the read-only view is a dead end.
			 */
			"POST /entry/edit": async (req) => {
				const project = this.project();
				const relPath = need(fields<{ path: string }>(req).path, "path", "Provide a path.");
				return { editor: await this.ability("edit")(safeJoin(project.root, relPath)) };
			},

			/**
			 * Renames a graph or a folder. With `place` (the place's stamp, and
			 * the index `GET /place/rename-target` gave), what it writes in the
			 * place is renamed to match, as an unsaved edit answered with its
			 * undo, and its links follow the files: an export then writes the
			 * same script, not a second beside the old. Asked for, never done
			 * for you. A place change refused after the files moved is said in
			 * `place.problem`; the files stay renamed.
			 */
			"POST /entry/rename": async (req) => {
				const project = this.project();
				const {
					path: relPath,
					name,
					place,
				} = fields<{ path: string; name: string; place?: { stamp?: string; index?: number } }>(req);
				const source = need(relPath, "path");
				assertNotLoneInit(source, "rename");
				this.noEditsUnder(project, source);
				const before = await outputsOf(project, await graphsUnder(project, source));
				const scripts = place ? await this.scriptsUnder(project, source) : null;
				// Checked before anything moves: the instance asked about is still the one.
				const target = scripts ? await this.placeTargetOf(project, source, scripts) : null;
				if (
					place &&
					(!target ||
						target.loaded.stamp !== place.stamp ||
						target.loaded.index.get(target.inst) !== place.index)
				)
					throw new HttpError(409, "The place has changed since you asked. Try the rename again.");
				const renamed = await renameEntry(project, source, need(name, "name"));
				await afterMove(project, source, renamed, before);
				const maps = await followMaps(project, source, renamed);
				let placed: Record<string, unknown> | undefined;
				if (target && place && scripts) {
					try {
						const now = await this.scriptsUnder(project, renamed);
						const newName = instanceNameOf(renamed, now);
						const from = pathOf(target.inst);
						placed = await this.changePlace(place, (inst, loaded) => ({
							stored: "Name",
							value: edited(inst, loaded, "Name", newName),
						}));
						await renameInLinks(project, from, [...from.slice(0, -1), newName]);
						const moves = new Map<string, string>();
						const was = toPosix(source);
						for (const [key, output] of scripts) {
							const keyNow = renamed + key.slice(was.length);
							const moved = now.get(keyNow);
							if (!moved || moved === output) continue;
							// A link follows only to Luau that is there: compiled now if
							// not, or it would read as a file gone, and its script be
							// offered to "Remove from the place". Left where it was if
							// the graph does not compile, writing what it last wrote.
							const there = () => exists(safeJoin(project.root, moved));
							if (!(await there()) && /\.nodescript$/.test(keyNow))
								await compileScript(project, keyNow, { write: true }).catch(() => undefined);
							if (await there()) moves.set(output, moved);
						}
						await followLinkedFiles(project, moves);
					} catch (err) {
						placed = { problem: errorMessage(err) };
					}
				}
				return {
					path: renamed,
					...(maps.length > 0 ? { maps } : {}),
					...(placed ? { place: placed } : {}),
				};
			},

			"GET /source": async (req) => ({
				text: await readText(this.project(), query(req, "path")),
			}),

			/** A hand-written Luau file, saved from its tab: see writeSource. */
			"PUT /source": async (req) => {
				const { path: relPath, text } = fields<{ path: string; text: string }>(req);
				if (typeof text !== "string") throw new HttpError(400, "text is required");
				await writeSource(this.project(), need(relPath, "path"), text);
				return { ok: true };
			},
		};
	}

	/** Node packs, for the designer: listing, editing, and moving between projects. */
	private packRoutes(): Record<string, RouteHandler> {
		return {
			/**
			 * Custom node packs only. The editor bundles the built-in definitions,
			 * because their pin derivation and display rules are code and cannot
			 * survive a round trip through JSON.
			 *
			 * **The project says which ones are packs; this does not work it out.**
			 * A filter for definitions that look like data matches most of the
			 * built-in library, and copies of those shadow the real ones in the
			 * editor, losing every field that is a function.
			 */
			"GET /nodes": async () => {
				const project = this.project();
				return { custom: project.packs, errors: project.packErrors };
			},

			/**
			 * The node packs on disk, and where a new one would go. The designer
			 * asks so it can offer a destination rather than choosing one.
			 */
			"GET /packs": async () => {
				const project = this.project();
				return {
					packs: await listPacks(project),
					dir: project.config.nodePaths[0] ?? ".roswaal/nodes",
					// What a pack's targets are checked against on its card.
					target: project.config.target,
				};
			},

			"GET /packs/read": async (req) => {
				const { pack, nodes } = await readPack(this.project(), query(req, "path"));
				return { pack, nodes };
			},

			"POST /packs/create": async (req) => {
				const pack = await createPack(this.project(), fields<{ name: string }>(req).name ?? "");
				await this.reload();
				return { pack };
			},

			"POST /packs/duplicate": async (req) => {
				const relPath = need(fields<{ path: string }>(req).path, "path", "Provide a path.");
				const pack = await duplicatePack(this.project(), relPath);
				await this.reload();
				return { pack };
			},

			"GET /packs/usage": async (req) => ({
				usage: await packUsage(this.project(), query(req, "path")),
			}),

			"POST /packs/delete": async (req) => {
				const relPath = need(fields<{ path: string }>(req).path, "path", "Provide a path.");
				await deletePack(this.project(), relPath);
				await this.reload();
				return { ok: true };
			},

			/** Another project's packs, to import from. Reading, so harmless. */
			"GET /packs/scan": async (req) => scanProjectPacks(query(req, "root")),

			"POST /packs/import": async (req) => {
				const { root, path: relPath } = fields<{ root: string; path: string }>(req);
				const from = await scanProjectPacks(need(root, "root"));
				const fromConfig = await readConfig(from.root);
				const pack = await copyPackBetween(
					{ root: from.root, config: fromConfig },
					need(relPath, "path"),
					this.project(),
				);
				await this.reload();
				return { pack };
			},

			"POST /packs/export": async (req) => {
				const { root, path: relPath } = fields<{ root: string; path: string }>(req);
				const to = await scanProjectPacks(need(root, "root"));
				const toConfig = await readConfig(to.root);
				const pack = await copyPackBetween(this.project(), need(relPath, "path"), {
					root: to.root,
					config: toConfig,
				});
				// The other project is the one saved.
				await recordSave(to.root, this.version).catch(() => undefined);
				return { pack };
			},

			/**
			 * Writes one designed node into a pack, and reopens the project so the
			 * editor has it immediately — a node you cannot place until you restart
			 * is a node you have to take on trust.
			 */
			"PUT /packs/node": async (req) => {
				const {
					path: relPath,
					def,
					replaces,
				} = fields<{ path: string; def: NodeDef; replaces: string }>(req);
				const written = await savePackNode(
					this.project(),
					need(relPath, "path"),
					need(def, "def"),
					replaces,
				);
				return { pack: written, packs: (await this.reload()).packs };
			},

			"POST /packs/requires": async (req) => {
				const { path: relPath, requires } = fields<{ path: string; requires: string[] }>(req);
				if (!Array.isArray(requires))
					throw new HttpError(400, "Provide a path and a requires list.");
				const pack = await setPackRequires(this.project(), need(relPath, "path"), requires);
				await this.reload();
				return { pack };
			},

			"POST /packs/node/delete": async (req) => {
				const { path: relPath, id } = fields<{ path: string; id: string }>(req);
				const pack = await deletePackNode(this.project(), need(relPath, "path"), need(id, "id"));
				await this.reload();
				return { pack };
			},
		};
	}

	/** Compiling, what it leaves behind, and the whole project handed over. */
	private compileRoutes(): Record<string, RouteHandler> {
		return {
			"POST /compile": async (req) => {
				const project = this.project();
				const {
					path: relPath,
					write,
					force,
					skipUnchanged,
					dynamic,
				} = fields<{
					path: string;
					write: boolean;
					force: boolean;
					skipUnchanged: boolean;
					dynamic: boolean;
				}>(req);
				// Dynamic mode's compile after a save waits while the graph's Luau
				// is open as a draft: see `POST /script/draft`.
				if (relPath && dynamic === true && write && !force && this.holdForDraft(relPath)) {
					return {
						results: [
							{
								scriptPath: relPath,
								outputPath: "",
								written: false,
								paused: true,
								diagnostics: [],
								sourceMap: [],
								code: "",
							},
						],
					};
				}
				// Only the whole-project walk narrates itself. One file has nothing
				// to report a position in, and the POST answering is the news.
				const results = relPath
					? [
							await compileScript(project, relPath, {
								write,
								force,
								skipUnchanged: skipUnchanged === true,
							}),
						]
					: await compileAll(project, { write, force }, this.hooks.compileStep);
				return { results };
			},

			"POST /map/compile": async (req) => {
				const project = this.project();
				const {
					path: relPath,
					write,
					force,
					sync,
					merge,
				} = fields<{ path: string; write: boolean; force: boolean; sync: boolean; merge: boolean }>(
					req,
				);
				const targets = relPath ? [relPath] : await collectMaps(project);
				const results = [];
				for (const target of targets)
					results.push(await compileMap(project, target, { write, force, sync, merge }));
				return { results };
			},

			/**
			 * Generated files whose graph has moved or gone. Reported rather than
			 * removed: deleting files is not something to do behind somebody's back.
			 */
			"GET /orphans": async () => ({
				orphans: await findOrphanOutputs(this.project()),
				// And graphs whose Luau goes where no node map syncs it.
				unsynced: await unsyncedGraphs(this.project()),
				// And modules that require each other as they load.
				cycles: await requireCycles(this.project()).catch(() => []),
			}),

			"POST /orphans/remove": async (req) => {
				const { paths } = fields<{ paths: string[] }>(req);
				return { removed: await removeOutputs(this.project(), paths ?? []) };
			},

			/**
			 * The whole project, as text, for the editor to zip and hand over.
			 *
			 * On both hosts, not just the hosted one. It costs nothing on the
			 * daemon -- where the answer is a directory somebody already has --
			 * and a route that only exists on one of them is a route that only
			 * works on one of them, which is the arrangement this whole file
			 * exists to avoid.
			 *
			 * `place=modify` writes the project's scripts into its place; the
			 * report says what went in and what could not. `format` saves the
			 * place as `.rbxl` or `.rbxlx`: one in the other format is converted,
			 * goes in under its new name, and `leftOut` names the kinds of
			 * property the conversion could not carry. `convertLoses` says the
			 * same for the format the place is not in, whichever was asked for,
			 * so the menu can warn before anyone picks it. `stamp` is the place
			 * as read, before any of that: what `POST /place/remove-left` is
			 * asked with.
			 *
			 * `trims` is what only the editor reads of the place as it goes out;
			 * with `trim`, a copy without it goes with it, named in `publish`
			 * (`publishCopy.ts`).
			 *
			 * `sketches`, `all` or `shown`, puts the place's sketch in it for
			 * Studio to show, without its writing at `notes=0` and with a dark
			 * edge to that at `edge=1` (`core/sketches/toStudio.ts`); `sketch`
			 * says how many instances each of those would come to.
			 *
			 * `stale` lists the graphs whose Luau is older than the graph, for
			 * the menu to offer to compile first.
			 */
			"GET /export": (req) => this.exported(req),

			/**
			 * The copy of the place to publish, written beside it: the one
			 * `GET /export` gives with `trim`. Named after the place, and never
			 * its own file.
			 */
			"POST /place/publish": async (req) => {
				const { modify, format } = fields<{ modify?: boolean; format?: string }>(req);
				const { place, binaries } = await this.exported({
					query: {
						trim: "1",
						...(modify ? { place: "modify" } : {}),
						...(format ? { format } : {}),
					},
				});
				if (!place?.publish) throw new HttpError(404, "The project has no place file.");
				const project = this.project();
				const abs = safeJoin(project.root, place.publish);
				if (await exists(`${abs}.lock`))
					throw new HttpError(
						409,
						`${place.publish} is open in another app. Close it there first.`,
					);
				await writeFileAtomically(abs, binaries[place.publish] as Uint8Array);
				return { file: place.publish, trims: place.trims };
			},
		};
	}

	/** What `GET /export` answers. */
	private async exported(req: RouteRequest) {
		const project = this.project();
		const modify = optionalQuery(req, "place", ["modify"]) === "modify";
		const format = optionalQuery(req, "format", ["rbxl", "rbxlx"]);
		const binaries = await collectBinaries(project);
		const placeFile = await findPlaceFile(project.root, project.config);
		// The place as the editor shows it, unsaved edits and all.
		const placeRead = placeFile ? await this.placeBytes(project, placeFile) : undefined;
		const unsaved = placeRead?.edits;
		// Nor a download: the edits leave the session here as they do at a save.
		const fast = optionalQuery(req, "fast", ["1"]) === "1";
		// The one reading of what goes out, asked all there is to ask of it: a
		// large place read anew for each question ran out of memory beside the
		// one that is open (28 Dec 2026).
		let doc =
			placeFile && unsaved
				? this.heldToKept(project, placeFile, unsaved, "exported", fast)
				: undefined;
		if (placeFile && unsaved) binaries[placeFile] = unsaved.bytes;
		let place:
			| {
					file: string;
					stamp?: string;
					report?: PlaceReport;
					savedAs?: string;
					leftOut?: [string, number][];
					convertLoses?: [string, number][];
					trims?: Trimmed;
					publish?: string;
					sketch?: StudioCounts;
			  }
			| undefined = placeFile ? { file: placeFile, stamp: placeRead?.stamp } : undefined;
		if (placeFile && modify) {
			doc = undefined;
			const written = await exportPlace(project, unsaved?.bytes);
			if (written) {
				binaries[written.file] = written.bytes;
				place = {
					file: written.file,
					stamp: placeRead?.stamp,
					report: placeReport(written.update),
				};
			}
		}
		const layers = optionalQuery(req, "sketches", ["all", "shown"]);
		const sketch = placeFile ? await this.sketchOf(project, placeFile) : null;
		if (place && sketch) place.sketch = countsInStudio(sketch);
		if (place && binaries[place.file] !== undefined) {
			const own = placeFormatOf(place.file);
			try {
				if (sketch && layers) {
					const own = (one: RbxInstance) => isPlacesOwn(one) || isTaken(one, sketch);
					const folder = sketchInStudio(sketch, {
						shown: layers === "shown",
						notes: optionalQuery(req, "notes", ["0"]) !== "0",
						edge: optionalQuery(req, "edge", ["1"]) === "1",
					});
					const made = readWithSketch({ bytes: binaries[place.file]!, doc }, folder, own);
					binaries[place.file] = made.bytes;
					doc = made.doc;
				}
				const bytes = binaries[place.file]!;
				doc ??= readRbx(bytes);
				place.convertLoses = leftOutOf(bytes, doc);
				if (format && format !== own) {
					doc = undefined;
					const converted = convertPlace(bytes, format);
					const savedAs = place.file.replace(/\.rbxlx?$/i, `.${format}`);
					delete binaries[place.file];
					binaries[savedAs] = converted.bytes;
					place.savedAs = savedAs;
					place.leftOut = converted.leftOut;
				}
				const out = place.savedAs ?? place.file;
				const outgoing = binaries[out] as Uint8Array;
				if (optionalQuery(req, "trim", ["1"]) === "1") {
					doc = undefined;
					const { bytes: copy, what } = trimPlace(outgoing);
					place.trims = what;
					place.publish = publishName(out);
					binaries[place.publish] = copy;
				} else place.trims = trimmable(outgoing, doc);
			} catch (err) {
				if (!(err instanceof RbxError)) throw err;
				throw new HttpError(
					422,
					`${place.file} could not be saved${format ? ` as .${format}` : ""}: ${errorMessage(err)}`,
				);
			}
		}
		return {
			name: path.posix.basename(toPosix(project.root)) || "project",
			files: await collectProject(project),
			binaries,
			...(place ? { place } : {}),
			stale: await staleGraphs(project),
		};
	}

	/** The instances a request names by `indexes`, in the place or model of its `stamp`. */
	private async pickedFor(req: RouteRequest) {
		const { stamp, indexes } = fields<{ stamp: string; indexes: unknown }>(req);
		const project = this.project();
		const file = await this.fileNamed(project, { stamp });
		if (!file) throw new HttpError(404, "The project has no place file.");
		const loaded = await this.loadPlace(project, file);
		if (stamp !== loaded.stamp) throw new HttpError(409, "The place file has changed. Reload it.");
		const picked = (Array.isArray(indexes) ? indexes : []).map((index) => {
			const inst = typeof index === "number" ? loaded.order[index] : undefined;
			if (!inst) throw new HttpError(404, `No instance ${index} in the place.`);
			return inst;
		});
		if (picked.length === 0) throw new HttpError(400, "Pass the instances as `indexes`.");
		return { project, file, loaded, picked };
	}

	/** What is sketched in the place `file`; null for nothing, or a sketch that cannot be read here. */
	private async sketchOf(project: OpenProject, file: string): Promise<Sketch | null> {
		const text = await readSketches(project.root, file);
		const read = text === null ? null : readSketch(text);
		return read && "sketch" in read && lineCount(read.sketch) > 0 ? read.sketch : null;
	}

	/**
	 * Runs one request. Unknown routes are a 404 rather than a throw, because
	 * both hosts have to answer something and "there is no such route" is an
	 * answer the editor can report.
	 */
	async handle(method: string, routePath: string, req: RouteRequest = {}): Promise<unknown> {
		// Its own entries only: a name the request makes up never reaches
		// something every object has.
		const key = `${method.toUpperCase()} ${routePath}`;
		const handler = Object.hasOwn(this.routes, key) ? this.routes[key] : undefined;
		if (typeof handler !== "function")
			throw new HttpError(404, `No such route: ${method} ${routePath}`);
		if (!SAVES_PROJECT.has(key)) return handler(req);
		// Named before it runs: another may be open by the time it answers.
		const project = this.current;
		const answer = await handler(req);
		if (project) await this.noteSave(project);
		return answer;
	}
}

/** Whether the sketch in a Folder of one is in `sketch` too, every line. */
function isTaken(folder: RbxInstance, sketch: Sketch): boolean {
	const [found] = sketchesFromStudio([folder]);
	return !!found && found.lost === 0 && sketchBeside(found.sketch, sketch) === null;
}

/**
 * The sketch that a model file has in it, taken out of its `tree` for the
 * project to go on with where the model now stands, as a file; undefined for
 * none. One that cannot be read whole stays where it is, and so does what
 * somebody put with it.
 */
function sketchOutOf(tree: RbxInstance): string | undefined {
	const found = sketchesFromStudio(walk([tree])).filter(
		({ folder, lost }) => folder !== tree && lost === 0,
	);
	const pages = found.flatMap(({ sketch }) => sketch.pages);
	const text = pages.length > 0 ? writeSketch({ pages }) : undefined;
	if (text === undefined || "problem" in readSketch(text)) return undefined;
	for (const { folder } of found) {
		const { parent } = folder;
		if (!parent) continue;
		const others = othersIn(folder).filter(
			({ className }) => !parentProblem(className, parent.className),
		);
		parent.children = [...parent.children.filter((one) => one !== folder), ...others];
		for (const one of others) one.parent = parent;
	}
	return text;
}

/** A place's version, as every change to it names one: the file it is of, and its bytes. */
const placeStamp = (file: string, bytes: Uint8Array): string => `${file}:${fingerprint(bytes)}`;

/** `handler`, a refusal of a request about a model file said of the file: the rules are a place's, and so are their words. */
function inOwnWords(handler: RouteHandler): RouteHandler {
	return async (req) => {
		try {
			return await handler(req);
		} catch (err) {
			const { file, stamp } = {
				...req.query,
				...fields<{ file: unknown; stamp: unknown }>(req),
			} as { file?: unknown; stamp?: unknown };
			const of = text(file) ?? stampFile(text(stamp) ?? "");
			if (err instanceof HttpError && isModelFile(of))
				err.message = err.message
					.replace(/\b([Tt])he place file\b/g, "$1he file")
					.replace(/\b([Tt])he place\b/g, "$1he file");
			throw err;
		}
	};
}

/** `outlinePlace`, of `file`: a model file's says it is one. */
function outlineOf(file: string, doc: RbxDocument): ReturnType<typeof outlinePlace> {
	const made = outlinePlace(doc);
	return isModelFile(file) ? { ...made, outline: { ...made.outline, model: true } } : made;
}

/** A model file opened as a place, at the version `stamp`: see `modelPlace.ts`. */
interface OpenedModel {
	bytes: Uint8Array;
	stamp: string;
	unread: readonly string[];
}

export interface LoadedPlace {
	root: string;
	/** The file it is, project-relative: the project's place, or a model file opened as one. */
	file: string;
	stamp: string;
	doc: RbxDocument;
	outline: PlaceOutline;
	order: RbxInstance[];
	index: Map<RbxInstance, number>;
	/** The change made here that this reading came of, where one did: see `PlaceEdit`. */
	edit?: PlaceEdit;
}

/** The most property changes in a row noted for the scene to take together. */
const EDIT_RUN = 64;

/**
 * How a reading of the place came of the one before it, by a change made in
 * this session: what the 3D view's scene needs to change with the place
 * rather than be built again (`GET /place/scene`). `from` is the stamp of the
 * place before.
 *
 * - Properties set, in the same document: `changed` are the instances, and
 *   `renamed` says the outline is another. `earlier` is the change before
 *   this one, to the same document.
 * - Properties set, and the place read back whole (`reread`): another
 *   document, of the same instances in the same places. `changed` are that
 *   document's, and there is no `earlier`.
 * - An instance added, deleted, moved, duplicated or put back, in another
 *   reading of the place: `removed` is what a deletion took, by its referent
 *   in the place before, and `edited` those whose values it changed too.
 */
export type PlaceEdit =
	| PropertiesEdit
	| {
			from: string;
			instances: InstanceChange["kind"];
			removed?: InstanceRef;
			edited?: readonly RbxInstance[];
	  };

interface PropertiesEdit {
	from: string;
	changed: readonly RbxInstance[];
	renamed: boolean;
	earlier?: PropertiesEdit;
	reread?: true;
}

/** A place's edits not saved yet: see `ApiSession.unsaved`. */
interface UnsavedPlace {
	/** The place with every edit made. */
	bytes: Uint8Array;
	stamp: string;
	/** The file's stamp when the edits began, or when they were kept over a newer one. */
	base: string;
	/** The file's stamp when it was last read; not `base` once it changed on disk under the edits. */
	seen: string;
	/** `.roswaal/place.json` before the first edit, for a discard to put back; null for none. */
	links: string | null;
}

/** The place as `placeBytes` read it. */
interface PlaceRead {
	bytes: Uint8Array;
	stamp: string;
	/** The file's own stamp. */
	disk: string;
	edits?: UnsavedPlace;
}

/** The links a deletion took, per file, which its undo puts back. */
type LostLinks = Awaited<ReturnType<typeof unlinkUnder>>;

/** `scripts` from a removal's body: each a file, a path and perhaps a UniqueId. */
function leftAsked(scripts: unknown): Pick<LeftRow, "file" | "path" | "id">[] {
	if (!Array.isArray(scripts)) throw new HttpError(400, "`scripts` is a list of scripts.");
	return scripts.map((one) => {
		const { file, path: at, id } = (one ?? {}) as { file: unknown; path: unknown; id: unknown };
		if (
			typeof file !== "string" ||
			!Array.isArray(at) ||
			!at.every((n) => typeof n === "string") ||
			(id !== undefined && typeof id !== "string")
		)
			throw new HttpError(400, "Each of `scripts` is a file, a path and perhaps an id.");
		return id === undefined ? { file, path: at as string[] } : { file, path: at as string[], id };
	});
}

/** `links` from a restore's body, or a throw for anything not a list of them. */
function restoredLinks(links: unknown): LostLinks {
	if (links === undefined) return [];
	if (!Array.isArray(links)) throw new Error("links");
	return links.map((link) => {
		const { file, instances } = (link ?? {}) as { file?: unknown; instances?: unknown };
		if (typeof file !== "string" || !Array.isArray(instances)) throw new Error("a link");
		return {
			file,
			instances: instances.map((t) => {
				const { path: at, id } = (t ?? {}) as { path?: unknown; id?: unknown };
				if (!Array.isArray(at) || !at.every((n) => typeof n === "string"))
					throw new Error("a link's path");
				if (id !== undefined && typeof id !== "string") throw new Error("a link's id");
				return id === undefined ? { path: at as string[] } : { path: at as string[], id };
			}),
		};
	});
}

/**
 * What undoes a change, as `POST /place/instance` takes it, naming instances
 * by `indexOf`; nothing when one it names is not in the place as now read.
 */
function undoBody(
	undo: InstanceChange<RbxInstance>,
	indexOf: (inst: RbxInstance) => number | undefined,
	links: LostLinks,
	unlink: boolean,
): Record<string, unknown> | undefined {
	const before = (inst: RbxInstance | undefined) => {
		if (!inst) return {};
		const index = indexOf(inst);
		return index === undefined ? undefined : { before: index };
	};
	switch (undo.kind) {
		case "delete": {
			const index = indexOf(undo.target);
			if (index === undefined) return undefined;
			return { kind: "delete", index, ...(unlink ? { unlink: true } : {}) };
		}
		case "move": {
			const [index, parent, next] = [
				indexOf(undo.target),
				indexOf(undo.parent),
				before(undo.before),
			];
			if (index === undefined || parent === undefined || !next) return undefined;
			return { kind: "move", index, parent, ...next };
		}
		case "restore": {
			const [index, next] = [indexOf(undo.parent), before(undo.before)];
			if (index === undefined || !next) return undefined;
			const members = [...walk([undo.tree])];
			const repoint = [];
			for (const { holder, prop, target } of undo.repoint ?? []) {
				const at = indexOf(holder);
				if (at !== undefined) repoint.push({ holder: at, prop, target: members.indexOf(target) });
			}
			return {
				kind: "restore",
				index,
				...next,
				tree: encodeTree(undo.tree, indexOf, packPieces),
				...(repoint.length ? { repoint } : {}),
				...(links.length ? { links } : {}),
			};
		}
		case "arrange": {
			let known = true;
			const index = (inst: RbxInstance): number => {
				const at = indexOf(inst);
				if (at === undefined) known = false;
				return at ?? 0;
			};
			const one = (inst: RbxInstance | Made): number | [number, number] =>
				!("made" in inst) ? index(inst) : inst.at ? [-1 - inst.made, inst.at] : -1 - inst.made;
			const puts = undo.puts.map(({ item, parent, before }) => [
				one(item),
				one(parent),
				...(before ? ["child" in before ? -1 - before.child : one(before)] : []),
			]);
			const removes = undo.removes.map(index);
			const sets = (undo.sets ?? []).map(({ inst, prop, to }) => ({
				index: index(inst),
				prop,
				raw: { type: to.type, value: encodeRaw(to.value, () => null) },
			}));
			const makes = undo.makes.map((tree) => [...walk([tree])]);
			const repoint = (undo.repoint ?? []).map(({ holder, prop, target }) => {
				const make = makes.findIndex((members) => members.includes(target));
				return { holder: index(holder), prop, make, target: makes[make].indexOf(target) };
			});
			if (!known) return undefined;
			return {
				kind: "arrange",
				// An instance of the place it is against, as every change names one.
				index: puts.flat().find((n) => typeof n === "number" && n >= 0) ?? 0,
				makes: undo.makes.map((tree) => encodeTree(tree, indexOf, packPieces)),
				puts,
				removes,
				...(sets.length ? { sets } : {}),
				...(repoint.length ? { repoint } : {}),
				...(links.length ? { links } : {}),
			};
		}
		default:
			return undefined;
	}
}

/** An `arrange` as `undoBody` gave one, its instances by their referents; throws for anything else. */
function arrangeFrom(
	body: {
		makes?: unknown;
		puts?: unknown;
		removes?: unknown;
		repoint?: unknown;
		sets?: unknown;
	},
	refOf: (index: unknown) => InstanceRef,
): Extract<InstanceChange, { kind: "arrange" }> {
	const { makes: trees, puts, removes, repoint, sets } = body;
	if (!Array.isArray(trees) || !Array.isArray(puts) || !Array.isArray(removes))
		throw new Error("what is made, put and taken out");
	const makes = trees.map((tree) =>
		decodeTree(tree, (index) => ({ outside: refOf(index) }), unpackPieces),
	);
	const one = (index: unknown): InstanceRef | Made => {
		if (Array.isArray(index)) {
			const [made, at] = index as unknown[];
			if (typeof made !== "number" || made >= 0 || typeof at !== "number")
				throw new Error("one inside what is made");
			return { made: -1 - made, at };
		}
		return typeof index === "number" && index < 0 ? { made: -1 - index } : refOf(index);
	};
	return {
		kind: "arrange",
		makes,
		puts: puts.map((put) => {
			if (!Array.isArray(put) || put.length < 2 || put.length > 3)
				throw new Error("where one goes");
			const [item, parent, before] = put as unknown[];
			return {
				item: one(item),
				parent: one(parent),
				...(before === undefined
					? {}
					: {
							before:
								typeof before === "number" && before < 0 ? { child: -1 - before } : refOf(before),
						}),
			};
		}),
		removes: removes.map(refOf),
		sets: (Array.isArray(sets) ? sets : []).map((one) => {
			const { index, prop, raw } = (one ?? {}) as Record<string, unknown>;
			const { type, value } = (raw ?? {}) as Partial<RawProp>;
			if (typeof prop !== "string" || typeof type !== "string") throw new Error("a value to set");
			return { inst: refOf(index), prop, to: { type, value: decodeRaw(value, () => null) } };
		}),
		repoint: (Array.isArray(repoint) ? repoint : []).map((r) => {
			const { holder, prop, make, target } = (r ?? {}) as Record<string, unknown>;
			const tree = typeof make === "number" ? makes[make] : undefined;
			const found = tree && typeof target === "number" ? [...walk([tree])][target] : undefined;
			if (typeof prop !== "string" || !found) throw new Error("a reference to put back");
			return { holder: refOf(holder), prop, target: found };
		}),
	};
}

/**
 * The UniqueIds of the scripts in each of `insts`, in either form a link has
 * one in (null for one with no script in it), and of a place's others.
 */
function scriptIdsOf(insts: readonly RbxInstance[]) {
	const all = new Set<string>();
	const idsIn = (inst: RbxInstance, into: Set<string>) => {
		const id = inst.props.get("UniqueId")?.value;
		if (typeof id === "string") into.add(id).add(legacyBinaryUniqueId(id));
	};
	const isScript = (inst: RbxInstance) => isSubclassOf(inst.className, "LuaSourceContainer");
	const moved = insts.map((top) => {
		let ids: Set<string> | null = null;
		for (const inst of walk([top])) {
			if (!isScript(inst)) continue;
			ids ??= new Set();
			idsIn(inst, ids);
		}
		for (const id of ids ?? []) all.add(id);
		return ids;
	});
	return {
		moved,
		staying: (doc: RbxDocument) => {
			const ids = new Set<string>();
			for (const inst of doc.instances) if (isScript(inst)) idsIn(inst, ids);
			for (const id of all) ids.delete(id);
			return ids;
		},
	};
}

/** The names from the top of the place down to the instance at `index`. */
function outlinePath({ nodes }: PlaceOutline, index: number): string[] {
	const names: string[] = [];
	for (let at = index; at !== -1; at = nodes[at][2]) names.push(nodes[at][1]);
	return names.reverse();
}

/** A new value from Properties, in the form the file stores it. */
/**
 * The name what `relPath` writes goes by in the place, as Rojo names it: a
 * graph's from its Luau (`Foo.server.luau` is Foo, an `init` its folder's),
 * a folder's its own.
 */
function instanceNameOf(relPath: string, outputs: ReadonlyMap<string, string>): string {
	const posix = toPosix(relPath);
	if (!/\.(nodescript|luau|lua)$/.test(posix)) return path.posix.basename(posix);
	const output = outputs.get(posix) ?? [...outputs.values()][0] ?? posix;
	const base = path.posix
		.basename(output)
		.replace(/(\.server|\.client)?\.(luau|lua|nodescript)$/, "");
	return base === "init" ? path.posix.basename(path.posix.dirname(output)) : base;
}

function edited(inst: RbxInstance, loaded: LoadedPlace, property: string, value: unknown): unknown {
	const edit = propertyEdit(inst, property);
	if (!edit) throw new HttpError(422, `${property} cannot be changed here.`);
	const prop = inst.props.get(property) ?? unstoredValue(inst, property);
	return storedValue(edit, prop!, value, (index) => loaded.order[index], inst);
}

/** What an attribute or tag change writes whole, and an undo puts back whole: each checked as it is read. */
const WHOLE = new Map<string, (bytes: Uint8Array) => boolean>([
	["AttributesSerialize", (bytes) => attributeEntries(bytes) !== null],
	["Tags", (bytes) => tagsOf(bytes).length >= 0],
]);

/**
 * A value an undo puts back, as a change's `undo` gave it: only for what
 * Properties may change, and only while the property is of the same type.
 */
function restored(inst: RbxInstance, loaded: LoadedPlace, property: string, raw: RawProp): unknown {
	const whole = WHOLE.get(property);
	if (!whole && !propertyEdit(inst, property))
		throw new HttpError(422, `${property} cannot be changed here.`);
	const type = (inst.props.get(property) ?? unstoredValue(inst, property))?.type;
	if (typeof raw !== "object" || raw === null || raw.type !== type)
		throw new HttpError(409, `${inst.name}.${property} is not as it was. Reload the place.`);
	let value: unknown;
	try {
		value = decodeRaw(raw.value, (pointer: Raw) => {
			if (pointer === null) return null;
			const target = typeof pointer === "number" ? loaded.order[pointer] : undefined;
			if (!target) throw new Error("no such instance");
			return target;
		});
		if (whole && !(value instanceof Uint8Array && whole(value))) throw new Error("not readable");
	} catch {
		throw new HttpError(400, `That is not a value ${property} can hold.`);
	}
	return value;
}

/** A frame, a vector or a number, as an undo has it; null where the place stores none. */
function copied(v: unknown): unknown {
	if (isFrame(v)) return { position: [...v.position], rotation: [...v.rotation] };
	return Array.isArray(v) ? [...v] : (v ?? null);
}

/** One of several steps, as `POST /place/steps` takes it and answers it. */
type TogetherStep =
	| { index: number; property: string; raw: RawProp }
	| { kind: "frames"; index: number; sets: object[] }
	| { kind: "values"; index: number; sets: object[] };

/**
 * What `steps` write, taken one after another: the last value of each
 * property they change, and what undoes each step. Only instances' own
 * values change, so every index names the same instance throughout.
 */
function stepsTogether(
	loaded: LoadedPlace,
	steps: readonly unknown[],
): { writes: PropertyWrite[]; undos: TogetherStep[] } {
	const now = new Map<RbxInstance, Map<string, unknown>>();
	const singly = (why: string) => new HttpError(422, why, { code: "singly" });
	const at = (index: unknown) => {
		const inst = typeof index === "number" ? loaded.order[index] : undefined;
		if (inst?.ref === undefined) throw new HttpError(404, `No instance ${index} in the place.`);
		return inst;
	};
	const valueOf = (inst: RbxInstance, property: string) => {
		const held = now.get(inst);
		return held?.has(property) ? held.get(property) : inst.props.get(property)?.value;
	};
	const write = (inst: RbxInstance, property: string, value: unknown) => {
		const held = now.get(inst) ?? new Map<string, unknown>();
		now.set(inst, held.set(property, value));
	};
	const undos = steps.map((given): TogetherStep => {
		const step = (given ?? {}) as Record<string, unknown>;
		if (step.kind === undefined) {
			const property = need(text(step.property), "property");
			const inst = at(step.index);
			const type = inst.props.get(property)?.type;
			if (property === "Name" || type === undefined || type === "SharedString")
				throw singly(`${property} is changed on its own.`);
			const value = restored(inst, loaded, property, step.raw as RawProp);
			const was = encodeRaw(valueOf(inst, property), (other) => loaded.index.get(other) ?? null);
			write(inst, property, value);
			return { index: step.index as number, property, raw: { type, value: was } };
		}
		const { kind } = step;
		if ((kind !== "frames" && kind !== "values") || !Array.isArray(step.sets) || !step.sets.length)
			throw singly("That is changed on its own.");
		const sets = step.sets.map((given) => {
			const set = (given ?? {}) as Record<string, unknown>;
			const { index, property } = set;
			const inst = at(index);
			const was = typeof property === "string" ? valueOf(inst, property) : undefined;
			// One the place does not store, or is not to: see `writeValues`.
			if (kind === "values" && (set.value === null || was === undefined))
				throw singly(`${property} is changed on its own.`);
			const value =
				kind === "frames" ? { position: set.position, rotation: set.rotation } : set.value;
			const fits =
				typeof property === "string" &&
				(kind === "frames"
					? property === "CFrame" || property === "WorldPivotData"
					: VALUE_PROPERTIES.has(property)) &&
				sameKind(was, value);
			if (!fits)
				throw new HttpError(409, `${inst.name}.${property} is not as it was. Reload the place.`);
			write(inst, property, value);
			const held = copied(was);
			return { index, property, ...(kind === "frames" ? (held as object) : { value: held }) };
		});
		return { kind, index: sets[0].index as number, sets };
	});
	const writes: PropertyWrite[] = [];
	for (const [inst, held] of now)
		for (const [stored, value] of held) writes.push({ inst, stored, value });
	return { writes, undos };
}

/** Kept out of the handlers so the id source is one line to find and to change. */
function newId(): string {
	return globalThis.crypto.randomUUID();
}

/**
 * A new, empty graph in `dir`, with somewhere for execution to start. Its
 * name goes through the same function renaming uses, so a graph created as
 * "My Graph" and one renamed to it end up called the same thing.
 */
async function createGraph(
	project: OpenProject,
	dir: string,
	name: string | undefined,
	scriptClass: NodeScript["scriptClass"] | undefined,
): Promise<{ path: string; script: NodeScript }> {
	const safeName = graphName(name ?? "Untitled") || "Untitled";
	const relPath = path.posix.join(dir, `${safeName}.nodescript`);
	assertNotInit(relPath);
	await assertNoNameClash(project, relPath);

	const script = emptyScript(safeName, newId());
	script.target = project.config.target;
	if (scriptClass) script.scriptClass = scriptClass;
	script.nodes.push({
		id: newId(),
		def: scriptClass === "ModuleScript" ? "module.exports" : "script.begin",
		x: 120,
		y: 160,
	});

	await writeScript(project, relPath, script);
	return { path: relPath, script };
}
