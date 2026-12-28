/**
 * Opening a project: `roswaal.json`, read and written, and the node packs it
 * loads.
 *
 * A project is any directory containing a `roswaal.json`. Graphs live under
 * `sourceDir`, compiled Luau is written to `outDir`, and Rojo picks it up from
 * there; Roswaal never talks to Studio itself. Everything else a project does
 * is in the modules beside this one, which `project.ts` gathers.
 */

import { VERSION } from "../cli/version.js";
import { LIVE_SYNC_PAUSES } from "../core/liveSync.js";
import { parseLuauData } from "../core/luauData.js";
import { namingProblem } from "../core/naming.js";
import { createRegistry, parseNodePack, type Registry } from "../core/nodes/index.js";
import {
	type AboutChange,
	aboutIn,
	aboutPutIn,
	cleanNote,
	type ProjectAbout,
} from "../core/projectAbout.js";
import { cleanTags } from "../core/projectTags.js";
import {
	recordedVersion,
	recordSaveIn,
	settingsIn,
	type VersionQuestion,
	versionAfterSave,
	versionIn,
	versionQuestionIn,
} from "../core/projectVersion.js";
import { defaultConfig, type NodeDef, type RoswaalConfig, SCHEMA_VERSION } from "../core/schema.js";
import { errorMessage, HttpError, UserError } from "./errors.js";
import { exists, writeTextAtomically } from "./files.js";
import { fs, path } from "./host.js";
import { safeJoin, staysInside } from "./paths.js";

/** The file that makes a folder a Roswaal project. */
const CONFIG_FILE = "roswaal.json";

export interface OpenProject {
	root: string;
	config: RoswaalConfig;
	registry: Registry;
	/**
	 * The definitions this project's node packs contributed, on their own.
	 *
	 * Kept apart from the registry because the editor has to be told which ones
	 * are packs — it bundles the built-ins itself, and their pin derivation and
	 * display rules are code that cannot survive a round trip through JSON.
	 * Working it out from the registry does not work: a filter for "looks like
	 * data" matches most of the built-in library, and function-less copies of
	 * those shadow the real ones in the editor.
	 */
	packs: NodeDef[];
	packErrors: string[];
	packCount: number;
	/**
	 * Whether the folder has a `roswaal.json`. Any directory opens -- with the
	 * defaults, when it has none -- and what to do with one that is not a
	 * project yet is the caller's to decide: the daemon's picker offers to
	 * initialise it, `roswaal serve` refuses it, the web worker asks.
	 */
	initialised: boolean;
}

/** Opens the project at `root`, which must be a directory. See `initialised`. */
export async function openProject(root: string): Promise<OpenProject> {
	const resolved = path.resolve(root);
	// Missing and unreadable are the same answer here: not something to open.
	const stat = await fs.stat(resolved).catch(() => null);
	if (!stat?.isDirectory()) throw new UserError(`Not a directory: ${resolved}`);

	const config = await readConfig(resolved);
	const { defs, errors } = await loadNodePacks(resolved, config);

	return {
		root: resolved,
		config,
		registry: createRegistry(defs),
		packs: defs,
		packErrors: errors,
		packCount: defs.length,
		initialised: await isInitialised(resolved),
	};
}

/** Whether `root` is a Roswaal project: whether it has a `roswaal.json`. */
export async function isInitialised(root: string): Promise<boolean> {
	return exists(path.join(root, CONFIG_FILE));
}

/** A project's `roswaal.json`, or the defaults when it has none. */
export async function readConfig(root: string): Promise<RoswaalConfig> {
	const file = path.join(root, CONFIG_FILE);
	// Absent is a folder that is not a project yet; `openProject` says which.
	const raw = await fs.readFile(file, "utf8").catch(() => null);
	if (raw === null) return defaultConfig();
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch (err) {
		throw new UserError(`roswaal.json is not valid JSON: ${errorMessage(err)}`);
	}
	return parseConfig(parsed);
}

/** `roswaal.json` as text, or undefined when there is none to read. */
async function configText(root: string): Promise<string | undefined> {
	return fs.readFile(path.join(root, CONFIG_FILE), "utf8").catch(() => undefined);
}

/**
 * One write of a `roswaal.json` at a time: each reads the file first, and a
 * record made beside a setting being saved would put the old setting back.
 */
let configWrites: Promise<unknown> = Promise.resolve();
function inTurn<T>(write: () => Promise<T>): Promise<T> {
	const done = configWrites.then(write);
	configWrites = done.catch(() => undefined);
	return done;
}

/**
 * Writes `roswaal.json`, after checking it is one: a config that would not
 * read back is refused here rather than found by the next `roswaal serve`.
 *
 * A save, so `savedWith` goes with it: worked out from the file, whatever
 * `config` says, as an editor sends back the settings it was given a while ago.
 * So do the file's tags and note, which are `writeAbout`'s to change.
 */
export async function writeConfig(
	root: string,
	config: unknown,
	build: string = VERSION,
): Promise<RoswaalConfig> {
	const {
		schemaVersion: _schema,
		savedWith: _given,
		tags,
		note,
		...settings
	} = parseConfig(config);
	return inTurn(async () => {
		const text = await configText(root);
		// The file's as it holds them, in whatever shape a newer Roswaal may give them.
		const kept: Partial<RoswaalConfig> =
			text === undefined ? { tags, note } : (settingsIn(text) ?? {});
		const written: RoswaalConfig = {
			schemaVersion: SCHEMA_VERSION,
			savedWith: versionAfterSave(versionIn(text), build),
			...settings,
			...(kept.tags === undefined ? {} : { tags: kept.tags }),
			...(kept.note === undefined ? {} : { note: kept.note }),
		};
		await writeTextAtomically(
			path.join(root, CONFIG_FILE),
			JSON.stringify(written, null, 2) + "\n",
		);
		return written;
	});
}

/**
 * Records in `roswaal.json` that this build saved the project, and answers the
 * version it now has recorded. For after something else in it was written: the
 * file is left alone when it already says so, and a folder without one too.
 */
export async function recordSave(
	root: string,
	build: string = VERSION,
): Promise<string | undefined> {
	return inTurn(async () => {
		const text = await configText(root);
		const recorded = text === undefined ? null : recordSaveIn(text, build);
		if (recorded === null) return versionIn(text);
		await writeTextAtomically(path.join(root, CONFIG_FILE), recorded);
		return versionIn(recorded);
	});
}

/**
 * Gives a project its tags, all of them at once, or its note, and answers what
 * it now has. Only `roswaal.json` is written, and in it only that: `aboutPutIn`.
 */
export async function writeAbout(root: string, change: AboutChange): Promise<ProjectAbout> {
	return inTurn(async () => {
		const text = await configText(root);
		if (text === undefined) throw new UserError("There is no project there.");
		const next = aboutPutIn(text, change);
		if (next === null)
			throw new UserError("Its roswaal.json does not read, so it was left as it is.");
		if (next !== text) await writeTextAtomically(path.join(root, CONFIG_FILE), next);
		return aboutIn(next);
	});
}

/**
 * The refusal for a project that has to be asked about first: a 409 the editor
 * acts on by asking, and calling again with the answer. `root` is what the
 * editor knows the project by.
 */
export function versionRefusal(root: string, version: VersionQuestion): HttpError {
	return new HttpError(
		409,
		version.kind === "newer"
			? `This project was saved with Roswaal ${version.savedWith}, newer than this one (${version.build}).`
			: `This project was saved with an older Roswaal than this one (${version.build}).`,
		{ code: "project-version", root, version },
	);
}

/** What to ask before opening the project at `root`, or null. Reads one file, writes nothing. */
export async function versionQuestionAt(
	root: string,
	build: string = VERSION,
): Promise<VersionQuestion | null> {
	return versionQuestionIn(await configText(root), build);
}

/** Throws `versionRefusal` when the project at `root` has to be asked about first. */
export async function refuseUnaskedVersion(root: string, build: string = VERSION): Promise<void> {
	const question = await versionQuestionAt(root, build);
	if (question) throw versionRefusal(root, question);
}

const TARGETS: readonly string[] = ["roblox", "lune"];
const COMPILE_MODES: readonly string[] = ["manual", "hot"];
const INDENT_STYLES: readonly string[] = ["tab", "space"];

/**
 * A config as `roswaal.json` holds it, checked and with defaults filled in.
 *
 * The one reading of the file's shape, for reading it and for writing it, so
 * the two cannot disagree. A key that is absent takes its default; a key that
 * is there must be the right kind of thing, because `nodePaths: null` read as
 * a project would fail somewhere far from the file that caused it. Keys this
 * does not know are kept, so a newer Roswaal's settings survive an older one.
 * An optional key set to `null` is taken as absent.
 */
export function parseConfig(value: unknown): RoswaalConfig {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		throw new UserError("roswaal.json must be an object of settings.");
	}
	const given: Record<string, unknown> = { ...value };
	for (const key of [
		"place",
		"rojoProject",
		"castsByHierarchy",
		"conditionalBindings",
		"flattenEmptyScripts",
		"liveSync",
		"liveSyncPauseMs",
		"liveSyncLarge",
		"naming",
		"export",
		"packageSync",
		"tags",
		"note",
	]) {
		if (given[key] === null) delete given[key];
	}
	// Not a setting, so one that is no version is no record rather than an error.
	if (recordedVersion(given.savedWith) === undefined) delete given.savedWith;
	// Only what a list shows of the project: a tag that is none is left out, never a reason not to open.
	if (given.tags !== undefined) given.tags = cleanTags(given.tags);
	if (given.note !== undefined) given.note = cleanNote(given.note);
	const config = { ...defaultConfig(), ...given } as Record<string, unknown>;
	const wrong = (key: string, kind: string) =>
		new UserError(`roswaal.json: "${key}" must be ${kind}.`);

	for (const key of ["sourceDir", "outDir"]) {
		if (typeof config[key] !== "string" || config[key] === "") throw wrong(key, "a folder path");
		// The project's own folders: a roswaal.json that names one elsewhere is
		// pointing Roswaal at something that is not this project.
		if (!staysInside(config[key] as string)) throw wrong(key, "a folder inside the project");
	}
	for (const key of ["place", "rojoProject"]) {
		if (config[key] === undefined) continue;
		if (typeof config[key] !== "string" || config[key] === "") throw wrong(key, "a file path");
		// Checked as it is read, as sourceDir and outDir are, rather than only
		// where it is used: one file outside the project is not this project's (F8).
		if (!staysInside(config[key] as string)) throw wrong(key, "a file inside the project");
	}
	for (const key of ["format", "comments"]) {
		if (typeof config[key] !== "boolean") throw wrong(key, "true or false");
	}
	for (const key of [
		"castsByHierarchy",
		"conditionalBindings",
		"flattenEmptyScripts",
		"liveSync",
		"liveSyncLarge",
	]) {
		if (config[key] !== undefined && typeof config[key] !== "boolean") {
			throw wrong(key, "true or false");
		}
	}
	if (
		config.liveSyncPauseMs !== undefined &&
		!(LIVE_SYNC_PAUSES as readonly unknown[]).includes(config.liveSyncPauseMs)
	) {
		throw wrong("liveSyncPauseMs", `one of ${LIVE_SYNC_PAUSES.join(", ")}`);
	}
	if (config.naming !== undefined) {
		const problem = namingProblem(config.naming);
		if (problem) throw wrong("naming", problem);
	}
	const nodePaths = config.nodePaths;
	if (!Array.isArray(nodePaths) || nodePaths.some((dir) => typeof dir !== "string" || dir === "")) {
		throw wrong("nodePaths", "a list of folder paths");
	}
	// Packs are code that ships in the game, so they come from the project only.
	if (nodePaths.some((dir) => !staysInside(dir))) {
		throw wrong("nodePaths", "a list of folders inside the project");
	}
	if (!TARGETS.includes(config.target as string))
		throw wrong("target", `one of ${TARGETS.join(", ")}`);
	if (!COMPILE_MODES.includes(config.compileMode as string)) {
		throw wrong("compileMode", `one of ${COMPILE_MODES.join(", ")}`);
	}
	if (!INDENT_STYLES.includes(config.indentStyle as string)) {
		throw wrong("indentStyle", `one of ${INDENT_STYLES.join(", ")}`);
	}
	if (typeof config.indentWidth !== "number" || !Number.isFinite(config.indentWidth)) {
		throw wrong("indentWidth", "a number");
	}
	if (config.export !== undefined) checkExport(config.export, wrong);
	if (config.packageSync !== undefined) checkPackageSync(config.packageSync, wrong);
	// Every key the interface names has now been checked above.
	return config as unknown as RoswaalConfig;
}

/**
 * `packageSync` in roswaal.json: for each Wally realm, the DataModel path its
 * folder is kept at, service first and dot-separated.
 */
function checkPackageSync(value: unknown, wrong: (key: string, kind: string) => UserError): void {
	if (typeof value !== "object" || value === null || Array.isArray(value))
		throw wrong("packageSync", "an object of shared, server and dev");
	for (const [realm, at] of Object.entries(value as Record<string, unknown>)) {
		if (!["shared", "server", "dev"].includes(realm))
			throw wrong(`packageSync.${realm}`, "one of shared, server and dev");
		if (at === null || at === undefined) continue;
		const parts = typeof at === "string" ? at.split(".") : [];
		if (parts.length < 2 || parts.some((part) => part.trim() === ""))
			throw wrong(`packageSync.${realm}`, "a DataModel path such as ReplicatedStorage.Packages");
	}
}

/** `export` in roswaal.json: an object of the Export menu's choices, each optional. */
function checkExport(value: unknown, wrong: (key: string, kind: string) => UserError): void {
	if (typeof value !== "object" || value === null || Array.isArray(value))
		throw wrong("export", "an object of the Export menu's choices");
	const given = value as Record<string, unknown>;
	const one = (key: string, allowed: readonly unknown[], kind: string) => {
		if (given[key] !== undefined && !allowed.includes(given[key]))
			throw wrong(`export.${key}`, kind);
	};
	one("shape", ["zip", "place"], '"zip" or "place"');
	one("modify", [true, false], "true or false");
	one("format", ["rbxl", "rbxlx"], '"rbxl" or "rbxlx"');
	one("compileFirst", [true, false], "true or false");
	one("trim", [true, false], "true or false");
	one("sketches", ["all", "shown"], '"all" or "shown"');
	one("sketchNotes", [true, false], "true or false");
	one("sketchEdge", [true, false], "true or false");
}

export interface InitOptions {
	/**
	 * A pack to write into the first node path as `example.nodedef.luau`, for
	 * somebody starting from nothing to read. `roswaal init` passes one; a
	 * folder an editor was pointed at gets only what it needs.
	 */
	examplePack?: string;
}

/** What `initProject` did: the config it settled on, and each path made or found. */
export interface InitOutcome {
	config: RoswaalConfig;
	/** Project-relative, in the order they were seen to. */
	steps: { path: string; created: boolean }[];
}

/**
 * Makes a folder a Roswaal project: `roswaal.json`, the graphs directory and
 * the first node path.
 *
 * Anything already there is kept rather than overwritten, the config
 * included, and the directories are the ones that config names -- so running
 * it in a project that has moved its graphs does not make the default folder
 * beside them. One implementation for `roswaal init`, the daemon's Initialise
 * and the web editor's, so the three cannot make different projects.
 */
export async function initProject(root: string, options: InitOptions = {}): Promise<InitOutcome> {
	const resolved = path.resolve(root);
	const steps: InitOutcome["steps"] = [];
	const ensure = async (rel: string, make: () => Promise<unknown>) => {
		const there = await exists(path.join(resolved, rel));
		if (!there) await make();
		steps.push({ path: rel, created: !there });
	};

	await fs.mkdir(resolved, { recursive: true });
	const config = await readConfig(resolved);
	await ensure(CONFIG_FILE, () => writeConfig(resolved, config));
	await ensure(config.sourceDir, () =>
		fs.mkdir(path.join(resolved, config.sourceDir), { recursive: true }),
	);
	const nodes = config.nodePaths[0] ?? ".roswaal/nodes";
	await ensure(nodes, () => fs.mkdir(path.join(resolved, nodes), { recursive: true }));
	const example = options.examplePack;
	if (example !== undefined) {
		const rel = path.posix.join(nodes, "example.nodedef.luau");
		await ensure(rel, () => fs.writeFile(path.join(resolved, rel), example, "utf8"));
	}
	return { config, steps };
}

async function loadNodePacks(
	root: string,
	config: RoswaalConfig,
): Promise<{ defs: NodeDef[]; errors: string[] }> {
	const defs: NodeDef[] = [];
	const errors: string[] = [];

	for (const dir of config.nodePaths) {
		const abs = safeJoin(root, dir);
		const entries = await fs.readdir(abs, { withFileTypes: true }).catch(() => []);
		for (const entry of entries) {
			if (!entry.isFile()) continue;
			const isJson = entry.name.endsWith(".nodedef.json");
			const isLuau = entry.name.endsWith(".nodedef.luau") || entry.name.endsWith(".nodedef.lua");
			if (!isJson && !isLuau) continue;

			const file = path.join(abs, entry.name);
			try {
				const text = await fs.readFile(file, "utf8");
				// Luau packs are parsed, never executed: a pack is data a project
				// pulls in from somewhere, and running it would mean running a
				// stranger's code every time a project is opened.
				const source = isLuau ? parseLuauData(text) : JSON.parse(text);
				const parsed = parseNodePack(source, entry.name);
				// Where each node came from, for the editor to say: the folder
				// as `roswaal.json` names it, so the same file reads the same on
				// every machine.
				const pack = path.posix.join(dir.replaceAll("\\", "/"), entry.name);
				defs.push(...parsed.defs.map((def) => ({ ...def, pack })));
				errors.push(...parsed.errors, ...parsed.warnings);
			} catch (err) {
				errors.push(`${entry.name}: ${errorMessage(err)}`);
			}
		}
	}
	return { defs, errors };
}
