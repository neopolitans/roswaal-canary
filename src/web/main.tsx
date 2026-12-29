/**
 * The editor as a website.
 *
 * The same editor. Its whole back end is the worker started below — the route
 * table from `routes.ts`, the project rules from `project.ts`, and a volume in
 * memory where the disk would be — so what a stranger tries in a browser tab
 * behaves like the tool they would install, rather than like a demonstration of
 * it. What it cannot do, it does not offer: there is no folder to reveal a file
 * in and no editor to hand one to, and those routes answer 501, which the
 * editor already reads as "drop the button".
 *
 * Everything here happens before the first render, because the editor asks for
 * a project as soon as it mounts and a transport installed afterwards would
 * miss it.
 */

// First of all: a browser below the floor is told so in words (browserFloor.ts).
import "../app/browserFloor.js";
import { useTransport } from "../app/api.js";
import { bootEditor } from "../app/boot.jsx";
import {
	type DirectoryPick,
	installKeptProjects,
	type NewProjectRequest,
	type PlacePreview,
	setRememberedFolders,
	settleOpen,
	useDirectoryOpener,
	useFolderForgetter,
	usePlaceImporter,
	useProjectMaker,
	useZipImporter,
	type ZipPreview,
} from "../app/host.js";
import { pageBroken, watchBuild } from "../app/newBuild.js";
import { IS_BACKUP } from "../app/pages.js";
import { askingVersion, ProjectVersionError } from "../app/projectVersion.js";
import { editorSide } from "../app/secondView/editorSide.js";
import { looksAt } from "../app/secondView/messages.js";
import { unzip } from "../app/unzip.js";
import { readRbx } from "../core/rbx/index.js";
import { planImport, surveyPlace } from "../core/rbx/placeImport.js";

import { canOpenDirectory } from "./directoryFs.js";
import { folderOffers } from "./folderOffers.js";
import { keepEntry, projectFromZip, projectName } from "./importZip.js";
import { lookTransport } from "./lookTransport.js";
import {
	askPermissionFor,
	carriesOnInFolder,
	forgetFolder,
	nowIn,
	permissionFor,
	rememberedFolders,
	rememberFolder,
} from "./remember.js";
import { type WorkerTransport, workerTransport } from "./transport.js";

/** The project this window is a second view of: it has none itself, nor a worker, and asks the editor's. */
const looking = looksAt();
let transport!: WorkerTransport;

if (looking === null) {
	const worker = new Worker(new URL("./worker.js", import.meta.url), {
		type: "module",
		name: "roswaal-project",
	});

	// A worker that never loaded says nothing but this: an old page kept by the
	// browser, whose worker the site no longer has. One that ran and failed is another matter.
	let workerSpoke = false;
	worker.addEventListener("message", () => {
		workerSpoke = true;
	});
	worker.addEventListener("error", (event) => {
		if (!workerSpoke && !event.message) pageBroken();
	});
	watchBuild();

	transport = workerTransport(worker);
	useTransport(transport);
	editorSide().admit = transport.lookedAt;
}

/** A folder is open: remembered, and what a refresh carries on in. */
async function tookFolder(handle: FileSystemDirectoryHandle): Promise<void> {
	nowIn("folder");
	await rememberFolder(handle);
	void offers.refresh(handle);
}

/** `opening`, and once it has opened a project of the browser's, a refresh carries on in that. */
async function inBrowser<T extends object>(opening: Promise<T>): Promise<T> {
	const opened = await opening;
	if ("root" in opened) {
		nowIn("browser");
		// The folder that was open is one to go back to now.
		if (!IS_BACKUP && canOpenDirectory()) void offers.refresh(null);
	}
	return opened;
}

/**
 * Hands a folder to the worker, and remembers it once it is really open.
 *
 * Remembered only on success, and only after any setting-up: a folder that
 * turned out not to be a project, or that the developer declined to initialise,
 * is not one they were working in.
 */
async function openFolder(handle: FileSystemDirectoryHandle): Promise<DirectoryPick | null> {
	if (!(await settleOpen())) return null;
	const opened = await askingVersion((accepted) =>
		transport.mount(handle, undefined, undefined, accepted),
	);
	if (!opened) return null;
	if ("root" in opened) {
		await tookFolder(handle);
		return opened;
	}
	return {
		notAProject: opened.notAProject,
		initialise: async () => {
			const made = await transport.mount(handle, true);
			if (!("root" in made)) throw new Error("It could not be set up.");
			await tookFolder(handle);
			return made;
		},
	};
}

/**
 * A real folder, in the browser, with nothing installed.
 *
 * Only offered where the browser has the picker at all — Chrome and Edge, at
 * time of writing. Everywhere else the editor simply does not mention it, which
 * is the same rule every other capability follows.
 *
 * The click that opens the picker has to be the developer's own: the API
 * refuses without a gesture, which is what stops a page helping itself to
 * somebody's home directory.
 */
/**
 * A project from a zip: read here, handed to the worker only once the editor
 * has said yes, so a zip that is picked and then declined replaces nothing.
 */
async function readProjectZip(file: File): Promise<ZipPreview> {
	const project = projectFromZip(file.name, await unzip(await file.arrayBuffer(), keepEntry));
	const count = Object.keys(project.files).length;
	if (count === 0) throw new Error("There is no project in this zip: it has no text files in it.");

	const send = (initialise?: boolean, accepted?: boolean) => {
		askToPersist();
		return inBrowser(
			transport.importProject(
				project.name,
				project.files,
				project.dirs,
				initialise,
				project.binaries,
				accepted,
			),
		);
	};
	return {
		name: project.name,
		files: count,
		open: async () => {
			const opened = await askingVersion((accepted) => send(undefined, accepted));
			if (!opened) return null;
			const pick: DirectoryPick =
				"root" in opened
					? opened
					: {
							notAProject: opened.notAProject,
							initialise: async () => {
								const made = await send(true);
								if (!("root" in made)) throw new Error("It could not be set up.");
								return made;
							},
						};
			return { pick, skipped: project.skipped };
		},
	};
}

/**
 * A project from a place: read and surveyed here, so the menu can show what is
 * in it, and handed to the worker only once the choices are made.
 */
async function readProjectPlace(file: File): Promise<PlacePreview> {
	const bytes = new Uint8Array(await file.arrayBuffer());
	const survey = surveyPlace(readRbx(bytes));
	const ext = /\.rbxlx$/i.test(file.name) ? ".rbxlx" : ".rbxl";
	const stem = file.name.replace(/\.[^.]*$/, "");
	return {
		file: file.name,
		name: projectName(stem),
		scripts: survey.scripts.length,
		rojo: survey.rojo,
		placeOnly: survey.placeOnly,
		placeOnlyDistinct: survey.placeOnlyDistinct,
		open: async (choice) => {
			const name = projectName(choice.name);
			const placeFile = `${projectName(stem)}${ext}`;
			const plan = planImport(survey, {
				scope: choice.scope,
				dedupe: choice.dedupe,
				outDir: "src",
				placeFile,
				name,
			});
			askToPersist();
			const { root } = await inBrowser(transport.importPlace(name, plan.files, placeFile, bytes));
			return { root, leftInPlace: plan.skipped.length };
		},
	};
}

/**
 * A project from nothing: in place of the browser's, or in an empty folder
 * picked here -- the picker needs this window and the click that asked.
 */
/**
 * Asks the browser not to clear what is kept here when the device runs low.
 * Once, as a project is first added: some browsers show a question for it.
 */
let askedToPersist = false;
function askToPersist(): void {
	if (askedToPersist) return;
	askedToPersist = true;
	void navigator.storage?.persist?.().catch(() => false);
}

async function makeNewProject(request: NewProjectRequest): Promise<{ root: string } | null> {
	if (request.where === "browser") {
		askToPersist();
		return inBrowser(
			transport.newProject(projectName(request.name), request.target, request.place),
		);
	}
	if (IS_BACKUP || !canOpenDirectory())
		throw new Error("This copy of Roswaal does not open folders.");
	let handle: FileSystemDirectoryHandle;
	try {
		handle = await window.showDirectoryPicker({ mode: "readwrite" });
	} catch (err) {
		if ((err as DOMException)?.name === "AbortError") return null;
		throw err;
	}
	if (!(await settleOpen())) return null;
	const made = await transport.mount(handle, false, {
		target: request.target,
		place: request.place,
	});
	if (!("root" in made)) throw new Error("It could not be made.");
	await tookFolder(handle);
	return made;
}

/** The folders to go back to, as the gallery offers them. */
const offers = folderOffers({
	kept: rememberedFolders,
	permission: permissionFor,
	ask: askPermissionFor,
	open: openFolder,
	forget: forgetFolder,
	show: setRememberedFolders,
});

async function start(): Promise<void> {
	useZipImporter(readProjectZip);
	usePlaceImporter(readProjectPlace);
	useProjectMaker(makeNewProject);
	installKeptProjects({
		...transport.kept,
		open: (id) => inBrowser(transport.kept.open(id)),
	});
	// The backup copy lives on neopolitans.github.io, and browser storage
	// belongs to the origin, not the path: every other Pages site on that
	// account could open the folders it remembered, and write to any still
	// allowed. So it opens no folders, and forgets the ones it kept; the
	// banner sends people to roswaal.app, which has an origin of its own.
	if (IS_BACKUP) await forgetFolder();
	if (IS_BACKUP || !canOpenDirectory()) {
		bootEditor();
		return;
	}

	useDirectoryOpener(async () => {
		let handle: FileSystemDirectoryHandle;
		try {
			handle = await window.showDirectoryPicker({ mode: "readwrite" });
		} catch (err) {
			// Cancelling is an answer, not a failure — the same way the daemon's
			// folder dialog reports one.
			if ((err as DOMException)?.name === "AbortError") return null;
			throw err;
		}
		return openFolder(handle);
	});

	useFolderForgetter(() => forgetFolder());

	/**
	 * The folder from last time.
	 *
	 * Three answers, and they are genuinely different things. **Granted** means
	 * the permission outlived the session, so the folder is opened before
	 * anything renders and the developer simply carries on — awaited rather than
	 * left to settle, because the alternative is a flash of the demo and then a
	 * project appearing underneath them.
	 *
	 * **Prompt** means the handle is still here but the permission is not, and
	 * asking needs a click. So it is offered by name instead, and the click that
	 * accepts is the click that asks.
	 *
	 * **Denied**, or no folder at all, means the playground — which is also what
	 * a first visit gets, and needs no explaining either way.
	 */
	const stored = await rememberedFolders();
	if (stored.length === 0) {
		bootEditor();
		return;
	}

	/** The newest one whose permission outlived the session, if any and if it was what was open. */
	const granted = await offers.refresh(null);
	const carryOn = carriesOnInFolder() ? (granted[0]?.handle ?? null) : null;

	if (carryOn) {
		// A folder that has since been deleted or moved fails here rather than
		// leaving the editor half-open on something that is not there.
		// One another Roswaal saved has to be asked about, which waits for the
		// editor: it stays on the list, to be opened from there.
		let asks = false;
		const opened = await openFolder(carryOn).catch((err: unknown) => {
			asks = err instanceof ProjectVersionError;
			return null;
		});
		if (!asks && (!opened || !("root" in opened))) {
			const lost = stored.find((one) => one.handle === carryOn);
			if (lost) await forgetFolder(lost.id);
			await offers.refresh(null);
		}
	}

	bootEditor();
}

if (looking === null) void start();
else
	void import("../app/secondView/boot.jsx").then(({ bootSecondView }) =>
		bootSecondView(looking, lookTransport),
	);
