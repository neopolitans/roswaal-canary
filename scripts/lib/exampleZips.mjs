/**
 * The examples as zips on the website: `examples/<dir>.zip`, one for each in
 * `DEMO_PROJECTS`, which the editor fetches when one is opened and reads as
 * it reads any zip. Beside the page rather than in the bundle, so nobody
 * downloads a place they did not ask for.
 */

import { readdir, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { zip } from "../../src/app/zip.ts";
import { DEMO_PROJECTS } from "../../src/core/demoProjects.ts";
import { recordSaveIn } from "../../src/core/projectVersion.ts";

const EXAMPLES = fileURLToPath(new URL("../../examples", import.meta.url));
const VERSION_FILE = fileURLToPath(new URL("../../version.json", import.meta.url));

const TILES = "CliffsideTiles.rbxm";

/** One example's zip, its files in a folder of its name, as Export writes one. */
export async function exampleZip(dir) {
	const root = join(EXAMPLES, dir);
	const files = {};
	for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
		if (!entry.isFile()) continue;
		const path = join(entry.parentPath, entry.name);
		files[`${dir}/${relative(root, path).split(sep).join("/")}`] = new Uint8Array(
			await readFile(path),
		);
	}
	// This build's own, so opening one asks nothing about its version.
	const settings = `${dir}/roswaal.json`;
	const { version } = JSON.parse(await readFile(VERSION_FILE, "utf8"));
	const recorded = recordSaveIn(new TextDecoder().decode(files[settings]), version);
	if (recorded !== null) files[settings] = new TextEncoder().encode(recorded);
	// One date, so the same files are the same zip whenever it is built.
	const blob = zip(files, new Date(2026, 0, 1));
	return new Uint8Array(await blob.arrayBuffer());
}

export function exampleZipsPlugin() {
	return {
		name: "roswaal-example-zips",
		configureServer(server) {
			server.middlewares.use(async (req, res, next) => {
				const dir = /\/examples\/([a-z0-9-]+)\.zip(?:\?|$)/.exec(req.url ?? "")?.[1];
				if (!DEMO_PROJECTS.some((one) => one.dir === dir)) return next();
				res.setHeader("Content-Type", "application/zip");
				res.end(await exampleZip(dir));
			});
		},
		async generateBundle() {
			// The tile set Cliffside Haven is built from, to insert in a place.
			this.emitFile({
				type: "asset",
				fileName: `examples/${TILES}`,
				source: new Uint8Array(await readFile(join(EXAMPLES, "cliffside-tiles", TILES))),
			});
			for (const { dir } of DEMO_PROJECTS)
				this.emitFile({
					type: "asset",
					fileName: `examples/${dir}.zip`,
					source: await exampleZip(dir),
				});
		},
	};
}
