/**
 * A script of the place made a graph of the project's: what a double-tap on it
 * in the DataModel opens where no file writes it yet (`POST /place/script`).
 *
 * The graph goes where Rojo would have it: ServerScriptService's Main at
 * `ServerScriptService/Main.nodescript` under the graphs. The folders above it
 * are made, and a node map that syncs the service, so nobody has to know that
 * one is needed. What Rojo cannot sync, a script inside a part, goes under
 * `place`, as an import has it. Either way `.roswaal/place.json` says which
 * script it is, so saving scripts into the place finds the same one again.
 *
 * The place itself is not changed.
 */

import { graphNameOf, type ImportReport, importLuau } from "../core/import/fromLuau.js";
import { emptyMap, isFilesystemMap, locateSegments, type MapNode } from "../core/nodemap.js";
import { pathOf, type RbxInstance, stringProp } from "../core/rbx/dom.js";
import {
	LINKS_FILE,
	PLACE_DIR,
	type PlaceLinks,
	ROOT_CONTAINERS,
	whyPlaceOnly,
} from "../core/rbx/placeImport.js";
import type { NodeScript, ScriptClass } from "../core/schema.js";
import { compileMap, compileScript } from "./compile.js";
import type { OpenProject } from "./config.js";
import {
	collectMaps,
	findRojoProjects,
	graphName,
	readMap,
	writeMap,
	writeScript,
} from "./documents.js";
import { UserError } from "./errors.js";
import { exists, writeFileAtomically } from "./files.js";
import { fs, path } from "./host.js";
import { graphOutputPath, importGraphPath } from "./outputs.js";
import { servedMap } from "./packageSync.js";
import { safeJoin, toPosix } from "./paths.js";

export interface PlaceScriptGraph {
	path: string;
	script: NodeScript;
	/** The node map that was made, or that has the service in it now. */
	map?: string;
	/** What became of the Luau that was in it; none where there was none. */
	report?: ImportReport;
}

/** The folders a graph for `inst` goes in, and whether Rojo can sync it there. */
function foldersOf(inst: RbxInstance): { folders: string[]; syncs: boolean } {
	const above = pathOf(inst).slice(0, -1);
	// Beside a script that has children, Rojo wants its `init` file: left to the link alone.
	let inScript = false;
	for (let up = inst.parent; up; up = up.parent) inScript ||= /Script$/.test(up.className);
	if (!inScript && whyPlaceOnly(inst) === undefined) return { folders: above, syncs: true };
	const safe = above.map((name) => graphName(name) || "_");
	return { folders: [PLACE_DIR, ...safe], syncs: false };
}

/** The first map that puts files of `dir` somewhere, or one that now does. */
async function mapFor(
	project: OpenProject,
	inst: RbxInstance,
	newId: () => string,
): Promise<string | undefined> {
	const chain: RbxInstance[] = [];
	for (let up = inst.parent; up; up = up.parent) chain.unshift(up);
	const [service, inside] = chain;
	if (!service) return undefined;
	const roots =
		inside && ROOT_CONTAINERS.has(inside.className) ? [service.name, inside.name] : [service.name];
	const out = path.posix.join(toPosix(project.config.outDir), ...roots);
	for (const at of await collectMaps(project)) {
		const map = await readMap(project, at).catch(() => null);
		if (map && !isFilesystemMap(map) && locateSegments(map, `${out}/x.luau`)) return undefined;
	}
	const served = await servedMap(project);
	// A project file somebody wrote by hand says what syncs: it is theirs to change.
	if (!served && (await findRojoProjects(project)).length > 0) return undefined;
	const at = served ?? path.posix.join(project.config.sourceDir, "Tree.nodemap");
	if (!served && (await exists(safeJoin(project.root, at)))) return undefined;
	const map = served
		? await readMap(project, served)
		: emptyMap("Tree", newId(), newId, project.config.outDir);
	// A new one begins with ServerScriptService, which may be all there is to it.
	if (served || out !== `${toPosix(project.config.outDir)}/ServerScriptService`) {
		const kept = served ? map.root.children : [];
		const made: MapNode = { id: newId(), name: roots[0], children: [] };
		if (roots.length > 1) {
			const old = kept.find((one) => one.name === roots[0]);
			made.children = [...(old?.children ?? [])];
			made.children.push({ id: newId(), name: roots[1], path: out, children: [] });
			map.root.children = [
				...kept.filter((one) => one !== old),
				old ? { ...old, children: made.children } : made,
			];
		} else {
			const old = kept.find((one) => one.name === roots[0]);
			// It is there, and has a path of its own that this file is not under.
			if (old?.path) return undefined;
			map.root.children = [
				...kept.filter((one) => one !== old),
				{ ...(old ?? made), path: out },
			];
		}
	}
	await writeMap(project, at, map);
	await compileMap(project, at, { write: true });
	return at;
}

/** The graph that is this script's already: one it is linked to that has written nothing yet, or one made by hand where it would go. */
async function graphAlready(
	project: OpenProject,
	inst: RbxInstance,
	dir: string,
	read: (at: string) => Promise<NodeScript>,
): Promise<string | undefined> {
	const raw = await fs.readFile(safeJoin(project.root, LINKS_FILE), "utf8").catch(() => null);
	const links = raw === null ? [] : (JSON.parse(raw) as PlaceLinks).scripts;
	const id = inst.props.get("UniqueId")?.value;
	const own = JSON.stringify(pathOf(inst));
	const graphs = new Map(links.map((one) => [importGraphPath(project, one.file), one]));
	for (const [graph, { instances }] of graphs)
		if (instances.some((one) => (one.id && id ? one.id === id : JSON.stringify(one.path) === own)))
			if (await exists(safeJoin(project.root, graph))) return graph;
	const at = `${dir}/${graphName(inst.name)}.nodescript`;
	if (dir.includes(`/${PLACE_DIR}/`) || graphs.has(at)) return undefined;
	const there = (await exists(safeJoin(project.root, at))) ? await read(at).catch(() => null) : null;
	return there?.scriptClass === inst.className ? at : undefined;
}

/** Puts `file` down as what writes `inst`. */
async function link(project: OpenProject, place: string, file: string, inst: RbxInstance) {
	const at = safeJoin(project.root, LINKS_FILE);
	const raw = await fs.readFile(at, "utf8").catch(() => null);
	const links: PlaceLinks =
		raw === null ? { schemaVersion: 1, place, scripts: [] } : (JSON.parse(raw) as PlaceLinks);
	const id = inst.props.get("UniqueId")?.value;
	links.scripts = links.scripts.filter((one) => one.file !== file);
	links.scripts.push({
		file,
		className: inst.className,
		instances: [{ path: pathOf(inst), ...(typeof id === "string" ? { id } : {}) }],
	});
	await fs.mkdir(path.dirname(at), { recursive: true });
	await writeFileAtomically(at, `${JSON.stringify(links, null, "\t")}\n`);
}

/** `make`: an empty graph, as New Graph makes one. */
export async function graphOfPlaceScript(
	project: OpenProject,
	place: string,
	inst: RbxInstance,
	newId: () => string,
	make: (dir: string, name: string, of: ScriptClass) => Promise<{ path: string }>,
	read: (at: string) => Promise<NodeScript>,
): Promise<PlaceScriptGraph> {
	const { folders, syncs } = foldersOf(inst);
	const map = syncs ? await mapFor(project, inst, newId) : undefined;
	const dir = path.posix.join(project.config.sourceDir, ...folders);
	await fs.mkdir(safeJoin(project.root, dir), { recursive: true });

	const had = await graphAlready(project, inst, dir, read);
	if (had) {
		const file = await graphOutputPath(project, had);
		if (file) await link(project, place, file, inst);
		return { path: had, script: await read(had), ...(map ? { map } : {}) };
	}

	const base = graphName(inst.name) || "Script";
	let name = base;
	const taken = async () => {
		for (const ending of [".nodescript", ""])
			if (await exists(safeJoin(project.root, `${dir}/${name}${ending}`))) return true;
		const out = path.posix.join(toPosix(project.config.outDir), ...folders, name);
		for (const ending of [".luau", ".server.luau", ".client.luau", ".lua"])
			if (await exists(safeJoin(project.root, out + ending))) return true;
		return false;
	};
	for (let n = 2; name.toLowerCase() === "init" || (await taken()); n++) name = `${base} ${n}`;

	const of = inst.className as ScriptClass;
	const source = stringProp(inst, "Source") ?? "";
	let at: string;
	let report: ImportReport | undefined;
	if (source.trim() === "") at = (await make(dir, name, of)).path;
	else {
		const ending = of === "Script" ? ".server" : of === "LocalScript" ? ".client" : "";
		const result = importLuau(source, {
			...graphNameOf(`${name}${ending}.luau`),
			target: project.config.target,
			idPrefix: newId().slice(0, 8),
		});
		if (!result.ok)
			throw new UserError(`${inst.name} could not be read as Luau. ${result.error}`);
		at = `${dir}/${name}.nodescript`;
		await writeScript(project, at, result.script);
		report = result.report;
	}
	// Its file is there at once, as it is by that that the place knows whose it is.
	const file = await graphOutputPath(project, at);
	await compileScript(project, at, { write: true });
	if (file) await link(project, place, file, inst);
	return { path: at, script: await read(at), ...(map ? { map } : {}), ...(report ? { report } : {}) };
}
