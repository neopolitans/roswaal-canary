/**
 * What the thing serving the API can actually do.
 *
 * The editor is a client, and it has two of them now: a daemon with a machine
 * under it, and a worker holding a project in a browser tab. Some of what the
 * editor offers needs the machine — showing a file in a file manager, handing
 * one to VS Code, opening the folder picker, opening a *different* project at
 * all. A tab has none of that.
 *
 * Asking the host and hiding what it cannot do, rather than offering everything
 * and failing on the click. The routes already answer 501 for a capability the
 * host did not pass, and 501 is the right answer to a request that should not
 * have been made; it is not a good thing for somebody to discover by pressing a
 * button and watching nothing happen.
 *
 * Held outside React state for the reason `projectTypes.ts` is: unrelated parts
 * of two different pages read it — the project tree, the source view, the
 * project menu, Node Design's pack cards — and threading it down from whichever
 * component happened to fetch it would be props for their own sake.
 */

import { useSyncExternalStore } from "react";
import { errorMessage } from "../core/errorMessage.js";
import type { AboutChange } from "../core/projectAbout.js";
import type { Target } from "../core/schema.js";
import { api } from "./api.js";

/**
 * The four the routes gate on, named as the routes name them.
 *
 * `inspect` is the interesting one: it stands for "there is a filesystem with
 * other projects on it". A daemon over SSH has no folder picker and can still
 * be pointed at another directory by typing the path, so `browse` gates the
 * button and `inspect` gates everything about a second project — switching to
 * one, the recent list, copying a node pack between two.
 *
 * `reset` is the one a machine does *not* have: throwing the project away and
 * starting from the demo only means anything where the project is the host's
 * own copy. On the daemon it would mean deleting a repository.
 */
export type Capability =
	| "inspect"
	| "browse"
	| "reveal"
	| "edit"
	| "reset"
	| "githubDownload"
	| "memory"
	| "share"
	| "roblox";

/**
 * Nothing until the host has answered.
 *
 * Starting empty rather than assuming the daemon's four: a control that appears
 * and then vanishes is worse than one that appears a moment late, and the
 * answer arrives in the same breath as the project does.
 */
let capabilities: ReadonlySet<string> = new Set();
let asked = false;

/** True in the website's build: see `pages.ts`. */
declare const __ROSWAAL_STATIC__: boolean;

/**
 * Why the host could not be reached, when it could not.
 *
 * A host that does not answer and a host with a project it has not opened yet
 * look identical from the editor: both leave it with nothing to show. It used
 * to treat them the same and fall through to the folder picker, which is right
 * for a daemon that has not been started and actively misleading in a browser
 * tab, where the picker cannot pick anything and the real problem is that the
 * worker threw on the way up.
 *
 * Both times the hosted build broke during its first week, this is what it
 * looked like: an editor asking for a project directory, with the actual error
 * sitting unread in a worker nobody thought to open.
 */
let failure: string | null = null;

/**
 * The failure of a daemon that asked for its key and was not given it: this
 * tab was opened without the address `roswaal serve` printed, or before the
 * daemon's last start. See `server/token.ts`.
 */
export const KEY_MISSING = "key";

const listeners = new Set<() => void>();

function announce(): void {
	for (const listener of listeners) listener();
}

/**
 * Asks the host what it can do. Once per page, and never throws — a host that
 * will not answer is a host that can do nothing, which is the safe reading and
 * also what a broken one deserves.
 */
export async function loadCapabilities(): Promise<void> {
	if (asked) return;
	asked = true;
	try {
		const health = await api.health();
		capabilities = new Set(health.capabilities ?? []);
		failure = health.locked ? KEY_MISSING : null;
		// Not in the website's build, which has no Share View to ask about.
		if (!__ROSWAAL_STATIC__ && capabilities.has("share"))
			await import("./share/press.js")
				.then(({ askShareOn }) => askShareOn())
				.catch(() => undefined);
	} catch (err) {
		capabilities = new Set();
		failure = errorMessage(err) || "It did not answer.";
	}
	announce();
}

export function hostCan(capability: Capability): boolean {
	return capabilities.has(capability);
}

/** Why the host is unreachable, or `null` while it is answering. */
export function useHostFailure(): string | null {
	return useSyncExternalStore(
		subscribe,
		() => failure,
		() => null,
	);
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

/** `hostCan`, for a component that should redraw when the answer arrives. */
export function useHostCan(capability: Capability): boolean {
	return useSyncExternalStore(
		subscribe,
		() => capabilities.has(capability),
		() => false,
	);
}

/**
 * Opening a folder on the developer's own disk.
 *
 * Installed by the hosted editor's entry point, because only it can: the picker
 * is a window API, it needs a click to open, and the handle it produces has to
 * reach the worker. `src/app` cannot import `src/web` — the daemon build does
 * not have it — so the ability arrives the way the transport does.
 *
 * `null` in the daemon build, where the daemon's own folder dialog does this
 * and the editor would be offering the same thing twice.
 */
export type DirectoryPick =
	/** Opened. The editor loads this root the ordinary way. */
	| { root: string }
	/**
	 * The folder is not a Roswaal project yet, and setting it up would write
	 * into it. The editor asks, and calls `initialise` if the answer is yes —
	 * so the question is asked where the editor's own dialogs are, rather than
	 * by whatever happened to open the picker.
	 */
	| { notAProject: string; initialise: () => Promise<{ root: string }> };

export type DirectoryOpener = () => Promise<DirectoryPick | null>;

let opener: DirectoryOpener | null = null;

export function useDirectoryOpener(next: DirectoryOpener): void {
	opener = next;
	announce();
}

/** Whether this build can put a folder from the developer's disk in the editor. */
export function canOpenDirectory(): boolean {
	return opener !== null;
}

/** What the picker produced, or `null` when the developer cancelled. */
export async function openDirectory(): Promise<DirectoryPick | null> {
	if (!opener) throw new Error("This copy of Roswaal cannot open a folder.");
	return opener();
}

/**
 * A folder from a previous session that is waiting on a click.
 *
 * Set only when the browser still has the handle but no longer has permission
 * to use it. Permission does not survive a session, and asking for it back
 * needs a gesture — so the editor offers the folder by name and the click that
 * accepts is the same click that asks.
 *
 * When permission *did* survive, nothing is set here: the folder is already
 * open by the time anything renders, which is the point.
 */
export interface RememberedFolder {
	/** Stable, so a card and a forget refer to the same one. */
	id: string;
	/** The folder's own name — the leaf. A browser is never told a path. */
	name: string;
	/**
	 * Whether it can be read without asking.
	 *
	 * `false` is not a problem to report: it is the ordinary state of a handle
	 * in a new session, and the click that opens it is the click that asks.
	 */
	granted: boolean;
	open: () => Promise<DirectoryPick | null>;
	/** Stops offering this one. */
	forget: () => Promise<void>;
}

let remembered: RememberedFolder[] = [];

export function setRememberedFolders(next: RememberedFolder[]): void {
	remembered = next;
	announce();
}

const NONE: RememberedFolder[] = [];

export function useRememberedFolders(): RememberedFolder[] {
	return useSyncExternalStore(
		subscribe,
		() => remembered,
		() => NONE,
	);
}

/**
 * Stops offering the remembered folder, and forgets it for next time.
 *
 * Part of starting again: a reset that put the demo back and then reopened
 * somebody's project on the next load would not be a reset.
 */
let forgetter: (() => Promise<void>) | null = null;

export function useFolderForgetter(next: () => Promise<void>): void {
	forgetter = next;
}

export async function forgetRememberedFolder(): Promise<void> {
	setRememberedFolders([]);
	await forgetter?.();
}

/**
 * Opening a project from a zip, in place of the one the browser holds.
 *
 * Installed by the hosted editor, as the folder opener is, and for the same
 * reason: unpacking and the worker are `src/web`'s. Offered in every browser,
 * which is the point of it -- Safari and an iPad cannot open a folder, and can
 * pick a zip from the Files app.
 */
export interface ZipImport {
	/** Opened, or waiting on a yes to set it up. The same answer a folder gives. */
	pick: DirectoryPick;
	/** Files the zip had and the project does not, with why. */
	skipped: { path: string; reason: string }[];
}

/** What `zipName` would open as, before anything is replaced. */
export interface ZipPreview {
	name: string;
	files: number;
	/** Null where another Roswaal saved it, and the answer to opening it was no. */
	open: () => Promise<ZipImport | null>;
}

export type ZipImporter = (file: File) => Promise<ZipPreview>;

let zipImporter: ZipImporter | null = null;

export function useZipImporter(next: ZipImporter): void {
	zipImporter = next;
	announce();
}

/** Reads a zip and says what is in it. Nothing is replaced until `open`. */
export async function readZip(file: File): Promise<ZipPreview> {
	if (!zipImporter) throw new Error("This copy of Roswaal cannot open a zip.");
	return zipImporter(file);
}

/** Whether this build can open a project from a zip, redrawing when that changes. */
export function useCanImportZip(): boolean {
	return useSyncExternalStore(
		subscribe,
		() => zipImporter !== null,
		() => false,
	);
}

/**
 * Making a project from a place file, in place of the one the browser holds.
 *
 * Installed by the hosted editor, as the zip importer is. The place is read
 * and surveyed before anything is replaced, so the choices can be asked with
 * the numbers in front of the person answering them.
 */
export interface PlacePreview {
	/** The file as picked. */
	file: string;
	/** A project name to suggest: the file's, made safe. */
	name: string;
	scripts: number;
	/** Scripts Rojo can sync, and those only the place can hold. */
	rojo: number;
	placeOnly: number;
	/** Place-only files once identical copies are merged. */
	placeOnlyDistinct: number;
	open: (choice: PlaceChoice) => Promise<{ root: string; leftInPlace: number }>;
}

export interface PlaceChoice {
	name: string;
	/** Only what Rojo can sync, or every script. */
	scope: "rojo" | "all";
	/** One file for identical place-only scripts. */
	dedupe: boolean;
}

export type PlaceImporter = (file: File) => Promise<PlacePreview>;

let placeImporter: PlaceImporter | null = null;

export function usePlaceImporter(next: PlaceImporter): void {
	placeImporter = next;
	announce();
}

/** Reads a place and says what is in it. Nothing is replaced until `open`. */
export async function readPlace(file: File): Promise<PlacePreview> {
	if (!placeImporter) throw new Error("This copy of Roswaal cannot open a place.");
	return placeImporter(file);
}

/** Whether this build can make a project from a place, redrawing when that changes. */
export function useCanImportPlace(): boolean {
	return useSyncExternalStore(
		subscribe,
		() => placeImporter !== null,
		() => false,
	);
}

/**
 * A project from nothing, in the browser.
 *
 * Installed by the hosted editor, as the importers are: the worker holds the
 * project, so making one is `src/web`'s. `browser` adds it to those the
 * browser keeps; `folder` asks for an empty folder on the computer and makes
 * it there, named after the folder. A daemon has none of this -- it is given a
 * path -- so a build without a maker sends `api.newProject` instead.
 */
export interface NewProjectRequest {
	name: string;
	target: Target;
	place: boolean;
	where: "browser" | "folder";
}

/** Resolves with the new project's root, or null when the folder pick was cancelled. */
export type ProjectMaker = (request: NewProjectRequest) => Promise<{ root: string } | null>;

let projectMaker: ProjectMaker | null = null;

export function useProjectMaker(next: ProjectMaker): void {
	projectMaker = next;
	announce();
}

/** Whether this build makes projects itself, rather than at a path the daemon is given. */
export function canMakeProject(): boolean {
	return projectMaker !== null;
}

export async function makeProject(request: NewProjectRequest): Promise<{ root: string } | null> {
	if (!projectMaker) throw new Error("This copy of Roswaal makes projects at a path.");
	return projectMaker(request);
}

/**
 * The projects the website keeps in this browser, each in a folder of its
 * own: see `src/web/kept.ts`. Installed by the hosted editor; a daemon's
 * projects are folders on the disk.
 */
export interface KeptEntry {
	id: string;
	name: string;
	root: string;
	savedAt: number | null;
	version: string | null;
	bytes: number;
	open: boolean;
	/** Another tab has it open. */
	elsewhere: boolean;
	/** The tags it was given: `projectTags.ts`. */
	tags: string[];
	/** And its note, empty for none. */
	note: string;
}
export interface KeptShelf {
	projects: KeptEntry[];
	/** What is open is a folder on the disk, and none of these. */
	folder: boolean;
	/** What the Place Editor has downloaded from Roblox, in bytes. */
	downloads: number;
	/** Why the last project did not open with the page, where it did not. */
	trouble: string | null;
}
export interface KeptProjects {
	list: () => Promise<KeptShelf>;
	remove: (id: string) => Promise<KeptShelf>;
	/** Gives one that is not open its tags or its note. */
	about: (id: string, change: AboutChange) => Promise<KeptShelf>;
	open: (id: string) => Promise<{ root: string }>;
}

let keptHere: KeptProjects | null = null;

export function installKeptProjects(next: KeptProjects): void {
	keptHere = next;
	announce();
}

/** The projects kept here, or null in a build that keeps none. */
export function useKeptHere(): KeptProjects | null {
	return useSyncExternalStore(
		subscribe,
		() => keptHere,
		() => null,
	);
}

/**
 * Why the website's last project did not open with the page -- another tab has
 * it, or it would not read -- or null where it did.
 */
export async function keptTrouble(): Promise<string | null> {
	return keptHere ? ((await keptHere.list().catch(() => null))?.trouble ?? null) : null;
}

export async function openKept(id: string): Promise<{ root: string }> {
	if (!keptHere) throw new Error("This copy of Roswaal keeps no projects in the browser.");
	return keptHere.open(id);
}

/**
 * Asked before a project the browser will not store is left, which loses it.
 * The editor installs the question; without one the answer is no.
 */
let leaving: ((name: string, why: string) => Promise<boolean>) | null = null;

export function installLeaveQuestion(ask: typeof leaving): void {
	leaving = ask;
}

export function askToLeave(name: string, why: string): Promise<boolean> {
	return leaving ? leaving(name, why) : Promise.resolve(false);
}

/**
 * Writes what the open project still holds, before a folder on the disk takes
 * its place: once it has, that would be written into the folder. False to stay.
 */
let settling: (() => Promise<boolean>) | null = null;

export function installSettling(settle: typeof settling): void {
	settling = settle;
}

/** True at the start, with no editor and nothing to write yet. */
export const settleOpen = async (): Promise<boolean> => (settling ? settling() : true);

/** Asked before a project is taken from another tab that has it open. */
let taking: ((root: string | undefined) => Promise<boolean>) | null = null;

export function installTakeOverQuestion(ask: typeof taking): void {
	taking = ask;
}

/** `root`: where it is open there, for a second view of it, which is the other answer. */
export function askToTakeOver(root?: string): Promise<boolean> {
	return taking ? taking(root) : Promise.resolve(false);
}

/** `canOpenDirectory`, for a component that should redraw when it is installed. */
export function useCanOpenDirectory(): boolean {
	return useSyncExternalStore(
		subscribe,
		() => opener !== null,
		() => false,
	);
}

/**
 * Why a control is there but cannot be used, for its tooltip.
 *
 * The file-manager and editor buttons are disabled rather than hidden, and the
 * difference is deliberate: they describe something the tool genuinely does,
 * just not here, and somebody trying Roswaal in a browser is exactly who should
 * find that out. The ones that need a *second project* are hidden instead —
 * there is nothing to say about them that would help, because there is no
 * action behind them to take.
 */
export const NOT_HERE = "Not in the browser version — this needs Roswaal running on your machine.";
