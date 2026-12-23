/**
 * How many of a place's backups the browser keeps.
 *
 * A place is backed up whole before its first save of each visit
 * (`writePlaceFile`). On a disk those are the developer's to keep or clear;
 * in the browser they are out of sight, and weeks of them filled a site's
 * storage with copies nobody knew of. The newest are kept.
 */

import type { ProjectFs } from "../server/filesystem.js";
import { PLACE_BACKUPS } from "../server/place.js";

export const BACKUPS_KEPT = 5;

/** A backup's place, and its time as text that sorts: `place.20261223-191630-2.rbxl`. */
const BACKUP = /^(.*)\.(\d{8}-\d{6})(?:-(\d+))?(\.rbxlx?)$/i;

/** Deletes each place's backups past the newest `BACKUPS_KEPT`. Files named any other way are left. */
export async function pruneBackups(fs: ProjectFs, root: string): Promise<string[]> {
	const folder = `${root}/${PLACE_BACKUPS}`;
	const names = await fs.readdir(folder).catch(() => [] as string[]);
	const places = new Map<string, { name: string; time: string; n: number }[]>();
	for (const name of names) {
		const [, place, time, n, ext] = BACKUP.exec(name) ?? [];
		if (place === undefined) continue;
		const of = places.get(place + ext) ?? [];
		of.push({ name, time, n: Number(n ?? 1) });
		places.set(place + ext, of);
	}
	const gone: string[] = [];
	for (const of of places.values()) {
		of.sort((a, b) => b.time.localeCompare(a.time) || b.n - a.n);
		for (const { name } of of.slice(BACKUPS_KEPT)) {
			await fs.rm(`${folder}/${name}`, { force: true });
			gone.push(name);
		}
	}
	return gone;
}
