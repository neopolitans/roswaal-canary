/**
 * Asking before a project another Roswaal saved is opened.
 *
 * What to ask is decided where the project is read -- the daemon, or the
 * website's worker -- which refuses with code `project-version` until it is
 * called again with a yes. This is the half that asks, for both: see
 * `core/projectVersion.ts` for when and why.
 */

import { type VersionQuestion, versionQuestionText } from "../core/projectVersion.js";
import type { Dialogs } from "./useDialogs.js";

/** Thrown for a project that was refused until its question is answered. */
export class ProjectVersionError extends Error {
	constructor(
		message: string,
		/** The project, as the host names it. */
		readonly root: string,
		readonly question: VersionQuestion,
	) {
		super(message);
	}
}

/** The error an answer with code `project-version` stands for, or null for any other answer. */
export function versionErrorOf(body: {
	code?: string;
	error?: string;
	root?: string;
	version?: VersionQuestion;
}): ProjectVersionError | null {
	if (body.code !== "project-version" || !body.version) return null;
	return new ProjectVersionError(
		body.error ?? "Another version of Roswaal saved this project.",
		body.root ?? "",
		body.version,
	);
}

/** The projects said yes to, by root: the versions each yes was about. */
const ANSWERS_KEY = "roswaal.versionAnswers";
/** Past this many, the oldest is asked about again. */
const ANSWERS_KEPT = 50;

/** What a yes is about. Another record, or another build, is another question. */
const about = ({ savedWith, build }: VersionQuestion) => `${savedWith ?? ""}|${build}`;

function answers(): Record<string, string> {
	try {
		const raw = JSON.parse(localStorage.getItem(ANSWERS_KEY) ?? "{}") as unknown;
		return typeof raw === "object" && raw !== null && !Array.isArray(raw)
			? (raw as Record<string, string>)
			: {};
	} catch {
		// Nothing kept, so it is asked again.
		return {};
	}
}

function keepAnswer(root: string, question: VersionQuestion): void {
	const { [root]: _was, ...others } = answers();
	const kept = [...Object.entries(others), [root, about(question)]].slice(-ANSWERS_KEPT);
	try {
		localStorage.setItem(ANSWERS_KEY, JSON.stringify(Object.fromEntries(kept)));
	} catch {
		// Storage refused: the project opens, and is asked about next time.
	}
}

let asker: Dialogs["ask"] | null = null;

/** The editor's dialog, while there is an editor to show one. */
export function setVersionAsker(ask: Dialogs["ask"] | null): void {
	asker = ask;
}

/**
 * Opens a project, asking first when the host says to: `open` is called with
 * false, and again with true after a yes. Null when the answer was no.
 *
 * A yes is kept in this browser until the project's record or this build
 * changes, so reopening the project asks nothing. Without `ask` it is the
 * editor's dialog; with no editor yet, the refusal is thrown as it came.
 */
export async function askingVersion<T>(
	open: (accepted: boolean) => Promise<T>,
	ask?: Dialogs["ask"],
): Promise<T | null> {
	try {
		return await open(false);
	} catch (err) {
		if (!(err instanceof ProjectVersionError)) throw err;
		// Taken up here, so the editor has nothing left to ask about at its start.
		takeRefusedProject();
		const { root, question } = err;
		if (answers()[root] !== about(question)) {
			const put = ask ?? asker;
			if (!put) throw err;
			const yes = await put({
				kind: "confirm",
				...versionQuestionText(question),
				subtitle: root,
				confirmLabel: "Open anyway",
				icon: "folderOpen",
			});
			if (yes !== true) return null;
			keepAnswer(root, question);
		}
		return open(true);
	}
}

/**
 * A project refused in a window with no dialog to ask in -- the projects
 * panel of the docs or Node Design -- which goes to the editor next. Kept for
 * the tab, as that can be another page load; the editor takes it as it starts.
 */
const REFUSED_KEY = "roswaal.refusedProject";

export function noteRefusedProject(root: string): void {
	try {
		sessionStorage.setItem(REFUSED_KEY, root);
	} catch {
		// The editor starts as it would have, and the project can be opened there.
	}
}

export function takeRefusedProject(): string | null {
	try {
		const root = sessionStorage.getItem(REFUSED_KEY);
		sessionStorage.removeItem(REFUSED_KEY);
		return root;
	} catch {
		return null;
	}
}
