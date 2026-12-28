/**
 * Which Roswaal a project belongs to, and what to ask before another opens it.
 *
 * roswaal.json records it as `savedWith`: the newest Roswaal that has saved
 * the project. Stable and canary builds open each other's projects, from a
 * folder or a zip, so a build may meet one with things in it that it cannot
 * read, or one it would change past what an older Roswaal can. Either is asked
 * about before anything is opened.
 *
 * Pure, and the one place that decides: the daemon, the website's worker, the
 * command line and the editor all ask here.
 */

import { formatLike, sameProject } from "./rojoImport.js";
import { isNewer, isPrerelease, parseVersion, releaseOf } from "./version.js";

/** What to ask before opening a project. See `versionQuestion`. */
export interface VersionQuestion {
	/** `newer`: a newer Roswaal saved it. `older`: an older one did, and this is a prerelease. */
	kind: "newer" | "older";
	/** The version recorded. Absent on a project saved before versions were recorded. */
	savedWith?: string;
	/** The version asking. */
	build: string;
}

/** The version a `savedWith` names, or undefined for none, or anything that is not one. */
export function recordedVersion(value: unknown): string | undefined {
	return typeof value === "string" && parseVersion(value) ? value : undefined;
}

/**
 * What to ask before `build` opens a project that recorded `savedWith`, or
 * null to open it.
 *
 * A newer Roswaal's project is asked about in every build, a later prerelease
 * of the same version included. An older one's is asked about only in a
 * prerelease, and only from another release: rc.28's opens in rc.29. A project
 * with no record was saved before there was one, so it is an older Roswaal's.
 */
export function versionQuestion(savedWith: unknown, build: string): VersionQuestion | null {
	if (!parseVersion(build)) return null;
	const recorded = recordedVersion(savedWith);
	if (recorded === undefined) return isPrerelease(build) ? { kind: "older", build } : null;
	if (isNewer(recorded, build)) return { kind: "newer", savedWith: recorded, build };
	if (isPrerelease(build) && releaseOf(recorded) !== releaseOf(build))
		return { kind: "older", savedWith: recorded, build };
	return null;
}

/** The settings a roswaal.json's text holds, or null when it is not an object of them. */
export function settingsIn(text: string): Record<string, unknown> | null {
	try {
		const parsed: unknown = JSON.parse(text);
		return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
			? (parsed as Record<string, unknown>)
			: null;
	} catch {
		return null;
	}
}

/**
 * `versionQuestion`, of the text of a roswaal.json. Null with no file, as the
 * folder is not a project yet, and for one that does not read, as opening it
 * says what is wrong with it.
 */
export function versionQuestionIn(text: string | undefined, build: string): VersionQuestion | null {
	const settings = text === undefined ? null : settingsIn(text);
	return settings && versionQuestion(settings.savedWith, build);
}

/** The version a roswaal.json's text records, or undefined. */
export function versionIn(text: string | undefined): string | undefined {
	return text === undefined ? undefined : recordedVersion(settingsIn(text)?.savedWith);
}

/**
 * The version to record once `build` has saved a project that recorded
 * `savedWith`: the newer of the two.
 *
 * An older build never lowers it. What the newer one wrote is still there
 * after an older one saves, the parts it could not read among them, so every
 * build older than the record should still ask, and the older build's own
 * changes are nothing a newer one has to be warned of. 1.0.x agrees without
 * knowing of the record: it keeps the settings it does not know.
 */
export function versionAfterSave(savedWith: unknown, build: string): string {
	const recorded = recordedVersion(savedWith);
	return recorded !== undefined && !isNewer(build, recorded) ? recorded : build;
}

/**
 * A roswaal.json's text once `build` has saved the project, or null when it
 * already says so, or does not read.
 *
 * Changes that one line and leaves the rest as it was laid out: teams commit
 * the file, and the record should be all the diff there is.
 */
export function recordSaveIn(text: string, build: string): string | null {
	const settings = settingsIn(text);
	if (!settings) return null;
	const savedWith = versionAfterSave(settings.savedWith, build);
	if (settings.savedWith === savedWith) return null;
	const wanted = { ...settings, savedWith };
	const line = `"savedWith": ${JSON.stringify(savedWith)}`;
	const edited =
		"savedWith" in settings
			? text.replace(/"savedWith"\s*:\s*(?:"[^"\\]*"|[^\s"{}[\],]+)/, line)
			: text.replace(/^(\s*\{)(\s*)("schemaVersion"\s*:\s*\d+)/, `$1$2$3,$2${line}`);
	const reads = settingsIn(edited);
	if (reads && sameProject(reads, wanted)) return edited;
	// Laid out some other way: written again, in the file's own indent.
	return formatLike(`${JSON.stringify(wanted, null, 2)}\n`, text);
}

/** The question as a person reads it. */
export function versionQuestionText(question: VersionQuestion): { title: string; message: string } {
	const { kind, savedWith, build } = question;
	if (kind === "newer")
		return {
			title: "Open a newer Roswaal's project?",
			message: `It was saved with Roswaal ${savedWith}. This is Roswaal ${build}, and some things in it may not be read.`,
		};
	return {
		title: "Open an older Roswaal's project?",
		message:
			(savedWith
				? `It was saved with Roswaal ${savedWith}, which may not open it properly once it is changed here, in Roswaal ${build}.`
				: `It was saved with an older Roswaal, which may not open it properly once it is changed here, in Roswaal ${build}.`) +
			" Keep a copy first.",
	};
}
