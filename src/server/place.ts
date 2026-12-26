/**
 * A project's place file: finding it, making a project from one, and writing
 * the project's scripts back into a copy of it.
 *
 * Reading the place for the DataModel browser is `routes.ts`'s, which caches
 * it; this is the part that decides which files belong in it.
 */

import { isFilesystemMap, locateSegments } from "../core/nodemap.js";

import { addInstances } from "../core/rbx/adder.js";
import { readRbx } from "../core/rbx/index.js";
import {
	leftRows,
	type PlaceEntry,
	type PlaceReport,
	type PlaceUpdate,
	planPlaceUpdate,
} from "../core/rbx/placeExport.js";
import {
	LINKS_FILE,
	type PlaceImport,
	type PlaceLink,
	type PlaceLinks,
} from "../core/rbx/placeImport.js";
import { isPublishCopy } from "../core/rbx/publishCopy.js";
import { writeSources } from "../core/rbx/writer.js";
import { defaultConfig, type RoswaalConfig } from "../core/schema.js";
import { compileMap, type MapOutcome } from "./compile.js";
import { type OpenProject, openProject, writeConfig } from "./config.js";
import { collectMaps, readMap } from "./documents.js";
import { errorMessage, UserError } from "./errors.js";
import { exists, walkFiles, writeFileAtomically } from "./files.js";
import { fs, path } from "./host.js";
import { safeJoin, toPosix } from "./paths.js";

/**
 * The place file a project reads instances from, project-relative, or null.
 *
 * `place` in roswaal.json when it is set and the file is there. Otherwise a
 * `.rbxl` or `.rbxlx` in the root: `place.rbxl` first, as Rojo projects
 * conventionally keep one, then the first by name. A place is data the
 * project reads; nothing is written into it unless an export is asked for,
 * or edits made in the editor are saved.
 */
export async function findPlaceFile(root: string, config: RoswaalConfig): Promise<string | null> {
	if (config.place) {
		// safeJoin as well as parseConfig's check, which a config made in code
		// skips. A place outside the project is no place of this project's.
		let abs: string;
		try {
			abs = safeJoin(root, config.place);
		} catch {
			return null;
		}
		const found = await fs.stat(abs).catch(() => null);
		return found?.isFile() ? toPosix(config.place) : null;
	}
	const names = (await fs.readdir(root).catch(() => [] as string[]))
		// A copy to publish is never the place to work in, whatever it is beside.
		.filter((n) => /\.rbxlx?$/i.test(n) && !isPublishCopy(n))
		.sort((a, b) => a.localeCompare(b));
	return names.find((n) => n.toLowerCase() === "place.rbxl") ?? names[0] ?? null;
}

/**
 * Writes a project made from a place: roswaal.json, the files the import
 * planned, and the Rojo project compiled from its map.
 *
 * The caller has put the place file itself in the root already -- it is bytes,
 * and the project filesystem carries text -- and passes its name so the config
 * can point at it. A plan with no node map is refused before anything is
 * written, since the map is what the Rojo project is compiled from.
 */
export async function writePlaceImport(
	root: string,
	files: PlaceImport["files"],
	placeFile: string,
): Promise<MapOutcome> {
	const mapPath = Object.keys(files).find((f) => f.endsWith(".nodemap"));
	if (mapPath === undefined) {
		throw new UserError(
			"This import plans no node map, so there is no Rojo project to write from it.",
		);
	}
	const config: RoswaalConfig = { ...defaultConfig(), place: placeFile };
	await fs.mkdir(root, { recursive: true });
	await writeConfig(root, config);
	await fs.mkdir(path.join(root, config.sourceDir), { recursive: true });
	await fs.mkdir(path.join(root, config.nodePaths[0] ?? ".roswaal/nodes"), { recursive: true });
	for (const [rel, content] of Object.entries(files)) {
		const abs = safeJoin(root, rel);
		await fs.mkdir(path.dirname(abs), { recursive: true });
		await fs.writeFile(abs, content, "utf8");
	}
	return compileMap(await openProject(root), mapPath, { write: true });
}

/** A place file's bytes, by its project-relative path. */
export async function readPlaceBytes(project: OpenProject, file: string): Promise<Uint8Array> {
	return fs.readFile(safeJoin(project.root, file));
}

/** Where copies of a place are kept before a property change, project-relative. */
export const PLACE_BACKUPS = ".roswaal/backups";

/**
 * Where a project keeps the places it is not using: one place is in use, at
 * the root or where roswaal.json's `place` says, and the rest wait here.
 */
export const PLACES_DIR = ".roswaal/places";

/** Where a model file brought into a project to be worked on is kept. */
export const MODELS_DIR = "models";

/** A name for `base` in .roswaal/places that nothing has yet: "place copy 2.rbxl". */
export function freePlaceName(root: string, base: string): Promise<string> {
	return freeFileName(root, PLACES_DIR, base);
}

/** A name for `base` in the project's folder `dir` that nothing has yet, numbered from 2. */
export async function freeFileName(root: string, dir: string, base: string): Promise<string> {
	const dot = base.lastIndexOf(".");
	const stem = dot > 0 ? base.slice(0, dot) : base;
	const ext = dot > 0 ? base.slice(dot) : ".rbxl";
	for (let n = 1; ; n++) {
		const name = n === 1 ? `${stem}${ext}` : `${stem} ${n}${ext}`;
		const at = dir === "." || dir === "" ? name : `${dir}/${name}`;
		if (!(await exists(safeJoin(root, at)))) return at;
	}
}

/**
 * Writes a changed place over the project's place file, and when `backUp`,
 * first keeps `before` -- the file as it was -- under `PLACE_BACKUPS`, named
 * after the place and the time, and never over an earlier one. Returns the backup's project-relative path.
 */
export async function writePlaceFile(
	project: OpenProject,
	file: string,
	before: Uint8Array,
	after: Uint8Array,
	backUp: boolean,
	now = new Date(),
): Promise<string | undefined> {
	let backup: string | undefined;
	if (backUp) {
		const ext = /\.rbx[lm]x?$/i.exec(file)?.[0] ?? "";
		const base = path.posix.basename(file, ext);
		// The time where the developer is, as they would read it off their clock.
		const two = (n: number) => String(n).padStart(2, "0");
		const time =
			`${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}-` +
			`${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`;
		backup = `${PLACE_BACKUPS}/${base}.${time}${ext}`;
		// Two in the same second are two backups, not one over the other.
		for (let n = 2; await exists(safeJoin(project.root, backup)); n++)
			backup = `${PLACE_BACKUPS}/${base}.${time}-${n}${ext}`;
		const abs = safeJoin(project.root, backup);
		await fs.mkdir(path.dirname(abs), { recursive: true });
		await writeFileAtomically(abs, before);
	}
	await writeFileAtomically(safeJoin(project.root, file), after);
	return backup;
}

/** A project's place with its scripts written in, and what was and was not. */
export interface PlaceExport {
	/** The place file, project-relative. */
	file: string;
	bytes: Uint8Array;
	update: PlaceUpdate;
}

/**
 * The project's place, with every script the project has a file for holding
 * that file's text. Nothing on disk changes: the caller decides where the
 * bytes go -- a download, or a path somebody named.
 *
 * The files are the ones `.roswaal/place.json` links to the place, and any
 * other Luau under `outDir` a node map places: a graph compiled since the
 * import, or hand-written Luau in a Rojo project. `unsaved` is the place
 * with edits not saved yet, when it has some: what the editor shows.
 */
export async function exportPlace(
	project: OpenProject,
	unsaved?: Uint8Array,
): Promise<PlaceExport | null> {
	const file = await findPlaceFile(project.root, project.config);
	if (!file) return null;
	const bytes = unsaved ?? (await fs.readFile(safeJoin(project.root, file)));
	const doc = readRbx(bytes);
	const entries = await placeEntries(project);

	const update = planPlaceUpdate(doc, entries);
	const written = writeSources(bytes, doc, update.changes);
	try {
		return { file, bytes: addInstances(written, doc, update.added), update };
	} catch (err) {
		// The sources still go in; the new scripts are reported, not half-added.
		const addError = errorMessage(err);
		return {
			file,
			bytes: written,
			update: {
				...update,
				added: [],
				addedFiles: [],
				addError,
				notInPlace: [...update.notInPlace, ...update.addedFiles],
			},
		};
	}
}

/**
 * What an export did, as the editor and `roswaal export` both report it: the
 * update without the instances themselves, counted.
 */
export function placeReport(update: PlaceUpdate): PlaceReport {
	const { changes, added, left, ...report } = update;
	// A folder is an addition with no script source to write into it.
	const folders = added.filter((one) => one.source === undefined).length;
	return {
		...report,
		scripts: changes.length,
		folders,
		...(left ? { left: leftRows(left) } : {}),
	};
}

/**
 * `.roswaal/place.json` after an instance was renamed: every script it links
 * at that instance or under it, at its new path. The link is found by its
 * UniqueId where the place has one, and by its path where it does not, so the
 * path follows the name. Nothing is written when nothing it links moved.
 */
export async function renameInLinks(
	project: OpenProject,
	from: readonly string[],
	to: readonly string[],
): Promise<boolean> {
	const file = safeJoin(project.root, LINKS_FILE);
	const raw = await fs.readFile(file, "utf8").catch(() => null);
	if (raw === null) return false;
	const links = JSON.parse(raw) as PlaceLinks;
	const under = (p: readonly string[]) =>
		p.length >= from.length && from.every((n, i) => p[i] === n);
	let moved = false;
	for (const link of links.scripts) {
		for (const target of link.instances) {
			if (!under(target.path)) continue;
			target.path = [...to, ...target.path.slice(from.length)];
			moved = true;
		}
	}
	if (moved) await writeFileAtomically(file, `${JSON.stringify(links, null, "\t")}\n`);
	return moved;
}

/** Scripts put elsewhere in the place at once: the instance each is, or is in, by its path before and after. */
export interface LinkMove {
	from: readonly string[];
	to: readonly string[];
	/** The UniqueIds of the scripts in it. */
	ids: ReadonlySet<string>;
}

/**
 * `renameInLinks` for several instances put elsewhere at once. A link with a
 * UniqueId follows the script that has it, so of siblings that share a name
 * only the one that moved takes its link along: `staying` has the ids of the
 * scripts that did not. Any other link goes by its path. Answers with the
 * links as they were of each file one changed for, which `putLinks` puts back.
 */
export async function moveInLinks(
	project: OpenProject,
	moves: readonly LinkMove[],
	staying: ReadonlySet<string>,
): Promise<Pick<PlaceLink, "file" | "instances">[]> {
	if (moves.length === 0) return [];
	const file = safeJoin(project.root, LINKS_FILE);
	const raw = await fs.readFile(file, "utf8").catch(() => null);
	if (raw === null) return [];
	const links = JSON.parse(raw) as PlaceLinks;
	const byId = new Map<string, LinkMove>();
	const byPath = new Map<string, LinkMove>();
	for (const move of moves) {
		for (const id of move.ids) byId.set(id, move);
		const key = JSON.stringify(move.from);
		if (!byPath.has(key)) byPath.set(key, move);
	}
	const under = (p: readonly string[], move: LinkMove | undefined) =>
		move && move.from.every((n, i) => p[i] === n) ? move : undefined;
	const moveOf = ({ path: at, id }: PlaceLink["instances"][number]): LinkMove | undefined => {
		if (id !== undefined && staying.has(id)) return undefined;
		const own = id === undefined ? undefined : under(at, byId.get(id));
		if (own) return own;
		for (let n = at.length; n > 0; n--) {
			const move = byPath.get(JSON.stringify(at.slice(0, n)));
			if (move) return move;
		}
		return undefined;
	};
	const were: Pick<PlaceLink, "file" | "instances">[] = [];
	for (const link of links.scripts) {
		const now = link.instances.map((target) => {
			const move = moveOf(target);
			return move
				? { ...target, path: [...move.to, ...target.path.slice(move.from.length)] }
				: target;
		});
		if (now.every((target, i) => target === link.instances[i])) continue;
		were.push({ file: link.file, instances: link.instances });
		link.instances = now;
	}
	if (were.length) await writeFileAtomically(file, `${JSON.stringify(links, null, "\t")}\n`);
	return were;
}

/**
 * `.roswaal/place.json` with the links of each file as `moveInLinks` said they
 * were, once an undo has put the instances back: where the file is still
 * listed, and linked as many times.
 */
export async function putLinks(
	project: OpenProject,
	given: readonly Pick<PlaceLink, "file" | "instances">[],
): Promise<void> {
	const file = safeJoin(project.root, LINKS_FILE);
	const raw = await fs.readFile(file, "utf8").catch(() => null);
	if (raw === null) return;
	const links = JSON.parse(raw) as PlaceLinks;
	let changed = false;
	for (const { file: owner, instances } of given) {
		const link = links.scripts.find((l) => l.file === owner);
		if (link?.instances.length !== instances.length) continue;
		if (JSON.stringify(link.instances) === JSON.stringify(instances)) continue;
		link.instances = instances;
		changed = true;
	}
	if (changed) await writeFileAtomically(file, `${JSON.stringify(links, null, "\t")}\n`);
}

/**
 * `.roswaal/place.json` after linked files were renamed in the project and
 * their script in the place with them (`POST /entry/rename` with `place`):
 * each link at a file in `moves` takes the file's new path, so an export
 * writes the same script, not a second beside it. Nothing is written when
 * no link names one.
 */
export async function followLinkedFiles(
	project: OpenProject,
	moves: ReadonlyMap<string, string>,
): Promise<boolean> {
	if (moves.size === 0) return false;
	const file = safeJoin(project.root, LINKS_FILE);
	const raw = await fs.readFile(file, "utf8").catch(() => null);
	if (raw === null) return false;
	const links = JSON.parse(raw) as PlaceLinks;
	let moved = false;
	for (const link of links.scripts) {
		const now = moves.get(link.file);
		if (now === undefined) continue;
		link.file = now;
		moved = true;
	}
	if (moved)
		await writeFileAtomically(
			file,
			`${JSON.stringify(links, null, "	")}
`,
		);
	return moved;
}

/**
 * `.roswaal/place.json` after the instance at `under` was deleted: every link
 * at it or inside it, found by path or by one of `ids`, taken off. A file left
 * linked to nothing keeps its entry, so an export neither puts the script back
 * nor takes the file for a new one. Answers with each file unlinked and the
 * links it lost, which `relink` puts back.
 */
export async function unlinkUnder(
	project: OpenProject,
	under: readonly string[],
	ids: ReadonlySet<string>,
): Promise<Pick<PlaceLink, "file" | "instances">[]> {
	const file = safeJoin(project.root, LINKS_FILE);
	const raw = await fs.readFile(file, "utf8").catch(() => null);
	if (raw === null) return [];
	const links = JSON.parse(raw) as PlaceLinks;
	const inside = (p: readonly string[]) =>
		p.length >= under.length && under.every((n, i) => p[i] === n);
	const unlinked: Pick<PlaceLink, "file" | "instances">[] = [];
	for (const link of links.scripts) {
		const gone = (t: PlaceLink["instances"][number]) =>
			inside(t.path) || Boolean(t.id && ids.has(t.id));
		const lost = link.instances.filter(gone);
		if (lost.length === 0) continue;
		link.instances = link.instances.filter((t) => !gone(t));
		unlinked.push({ file: link.file, instances: lost });
	}
	if (unlinked.length) await writeFileAtomically(file, `${JSON.stringify(links, null, "\t")}\n`);
	return unlinked;
}

/**
 * `.roswaal/place.json` with the links `unlinkUnder` took put back, once an
 * undo has put back what they link: each on the file that had it, where that
 * file is still listed and does not have it already.
 */
export async function relink(
	project: OpenProject,
	given: readonly Pick<PlaceLink, "file" | "instances">[],
): Promise<void> {
	const file = safeJoin(project.root, LINKS_FILE);
	const raw = await fs.readFile(file, "utf8").catch(() => null);
	if (raw === null) return;
	const links = JSON.parse(raw) as PlaceLinks;
	const key = (t: PlaceLink["instances"][number]) => JSON.stringify([t.path, t.id ?? null]);
	let changed = false;
	for (const { file: owner, instances } of given) {
		const link = links.scripts.find((l) => l.file === owner);
		if (!link) continue;
		const has = new Set(link.instances.map(key));
		for (const t of instances) {
			if (has.has(key(t))) continue;
			link.instances.push(t.id ? { path: [...t.path], id: t.id } : { path: [...t.path] });
			changed = true;
		}
	}
	if (changed) await writeFileAtomically(file, `${JSON.stringify(links, null, "\t")}\n`);
}

/** `.roswaal/place.json` as it is, or null when there is none: what a discard of unsaved edits puts back. */
export async function readLinksText(project: OpenProject): Promise<string | null> {
	return fs.readFile(safeJoin(project.root, LINKS_FILE), "utf8").catch(() => null);
}

/** `.roswaal/place.json` as `readLinksText` read it, written back only when it differs. */
export async function putLinksBack(project: OpenProject, text: string | null): Promise<void> {
	if (text === null || (await readLinksText(project)) === text) return;
	await writeFileAtomically(safeJoin(project.root, LINKS_FILE), text);
}

/** The files `.roswaal/place.json` links to the place. */
export async function linkedFiles(project: OpenProject): Promise<Set<string>> {
	const raw = await fs.readFile(safeJoin(project.root, LINKS_FILE), "utf8").catch(() => null);
	const links = raw === null ? null : (JSON.parse(raw) as PlaceLinks);
	return new Set((links?.scripts ?? []).map((link) => link.file));
}

/**
 * The project's files that belong in its place, by file name: the ones
 * `.roswaal/place.json` links to the place, and any other Luau under `outDir`
 * a node map places. What an export writes in, and what the DataModel browser
 * says writes each script.
 */
export async function placeEntries(project: OpenProject): Promise<PlaceEntry[]> {
	const entries: PlaceEntry[] = [];
	const linked = new Set<string>();
	const raw = await fs.readFile(safeJoin(project.root, LINKS_FILE), "utf8").catch(() => null);
	const links = raw === null ? null : (JSON.parse(raw) as PlaceLinks);
	for (const link of links?.scripts ?? []) {
		linked.add(link.file);
		const text = await fs.readFile(safeJoin(project.root, link.file), "utf8").catch(() => null);
		entries.push({
			file: link.file,
			text: text ?? "",
			className: link.className,
			targets: link.instances,
			...(text === null ? { gone: true } : {}),
		});
	}

	const maps = [];
	for (const mapPath of await collectMaps(project)) {
		const map = await readMap(project, mapPath).catch(() => null);
		if (map && !isFilesystemMap(map)) maps.push(map);
	}
	// Refused, as any path is, when `outDir` points outside the project.
	safeJoin(project.root, project.config.outDir);
	const files = await walkFiles(project.root, {
		from: project.config.outDir,
		accept: (name) => /\.luau?$/.test(name),
	});
	for (const file of files) {
		if (linked.has(file.path)) continue;
		const found = maps.map((map) => locateSegments(map, file.path)).find((at) => at);
		if (!found) continue;
		entries.push({
			file: file.path,
			text: await fs.readFile(file.abs, "utf8"),
			isModule: found.isModule,
			targets: [{ path: found.segments }],
		});
	}
	return entries.sort((a, b) => a.file.localeCompare(b.file));
}
