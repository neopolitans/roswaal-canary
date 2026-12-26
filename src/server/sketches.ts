/**
 * Where a place's sketches are kept (`src/core/sketches/`): in a file of
 * their own in the project, never in the place's. That of a place waiting in
 * `.roswaal/places` is beside it; any other's is in `.roswaal/sketches`, by
 * the path the place has in the project. It goes where the place goes.
 */

import { exists, writeFileAtomically } from "./files.js";
import { fs, path } from "./host.js";
import { safeJoin, toPosix } from "./paths.js";
import { PLACES_DIR } from "./place.js";

export const SKETCHES_DIR = ".roswaal/sketches";
export const SKETCHES_END = ".sketches";

const HAS_SKETCHES = /\.rbx[lm]x?$/i;

/** The file of the sketches of the place or model `file`, both project-relative; null for any other file. */
export function sketchesOf(file: string): string | null {
	const at = toPosix(file).replace(/^\.\//, "");
	if (!HAS_SKETCHES.test(at) || at.split("/").includes("..")) return null;
	const waits = at.startsWith(`${PLACES_DIR}/`);
	return `${waits ? "" : `${SKETCHES_DIR}/`}${at}${SKETCHES_END}`;
}

export async function readSketches(root: string, file: string): Promise<string | null> {
	const kept = sketchesOf(file);
	// One that is there and cannot be read is an error, not none: none may be written over.
	if (!kept || !(await exists(safeJoin(root, kept)))) return null;
	return fs.readFile(safeJoin(root, kept), "utf8");
}

/** Keeps `text`, or with null has the file gone. */
export async function writeSketches(root: string, kept: string, text: string | null) {
	const abs = safeJoin(root, kept);
	if (text === null) return fs.rm(abs, { force: true });
	await fs.mkdir(path.dirname(abs), { recursive: true });
	await writeFileAtomically(abs, text);
}

/** The sketches of a place that is at `to` now, or has a copy there. */
export async function followSketches(
	root: string,
	from: string,
	to: string,
	how: "move" | "copy" = "move",
): Promise<void> {
	const [was, now] = [sketchesOf(from), sketchesOf(to)];
	if (!was || !now || was === now || !(await exists(safeJoin(root, was)))) return;
	await fs.mkdir(path.dirname(safeJoin(root, now)), { recursive: true });
	if (how === "copy") await fs.copyFile(safeJoin(root, was), safeJoin(root, now));
	else await fs.rename(safeJoin(root, was), safeJoin(root, now));
}
