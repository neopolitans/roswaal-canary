/**
 * Biome's formatter and linter on the files named, from its WebAssembly build.
 *
 * Usage: node scripts/biome.mjs [--write] <file>...
 *
 * For a PC whose Smart App Control refuses Biome's unsigned program. Without
 * `--write` it reports what would change and what the linter says; with it,
 * formatting and import order are written, and lint is still only reported.
 *
 * Files are named one by one, never a directory or none at all: a write with
 * no paths once reformatted the whole project. Each file keeps the line
 * endings it has.
 */

import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const args = process.argv.slice(2);
const write = args.includes("--write");
const files = args.filter((arg) => !arg.startsWith("--"));
const unknown = args.filter((arg) => arg.startsWith("--") && arg !== "--write");

/** @param {string} why @returns {never} */
function stop(why) {
	console.error(why);
	process.exit(2);
}

if (unknown.length) stop(`Unknown option: ${unknown.join(" ")}`);
if (files.length === 0) stop("Name the files: node scripts/biome.mjs [--write] <file>...");

const named = files.map((file) => {
	const path = resolve(file);
	const inside = relative(ROOT, path).replaceAll("\\", "/");
	if (inside.startsWith("..") || !existsSync(path) || !statSync(path).isFile())
		stop(`Not a file in this project: ${file}`);
	return { path, inside };
});

const { Workspace } = createRequire(import.meta.url)("@biomejs/wasm-nodejs");
const configuration = JSON.parse(readFileSync(join(ROOT, "biome.json"), "utf8"));
// No Git here to read .gitignore with: the files are named.
configuration.vcs = { enabled: false };

const workspace = new Workspace();
// A root of its own: the config leaves out `.claude`, where a worktree stands.
const root = "/project";
const { projectKey } = workspace.openProject({ path: root, openUninitialized: true });
workspace.updateSettings({ projectKey, configuration, workspaceDirectory: root });

let wrong = 0;
for (const { path, inside } of named) {
	const at = `${root}/${inside}`;
	const was = readFileSync(path, "utf8");
	const crlf = was.includes("\r\n");
	const text = was.replaceAll("\r\n", "\n");
	const { featuresSupported } = workspace.fileFeatures({
		projectKey,
		path: at,
		features: ["format"],
	});
	if (featuresSupported.format !== "supported") {
		console.log(`${inside}: left out by biome.json`);
		continue;
	}
	workspace.openFile({
		projectKey,
		path: at,
		content: { type: "fromClient", content: text, version: 0 },
	});
	const fixed = workspace.fixFile({
		projectKey,
		path: at,
		fixFileMode: "safeFixes",
		ruleCategories: ["syntax", "action"],
		shouldFormat: true,
	}).code;
	const found = workspace.pullDiagnostics({
		projectKey,
		path: at,
		categories: ["syntax", "lint"],
	}).diagnostics;
	workspace.closeFile({ projectKey, path: at });

	if (fixed !== text) {
		if (write) {
			writeFileSync(path, crlf ? fixed.replaceAll("\n", "\r\n") : fixed);
			console.log(`${inside}: formatted`);
		} else {
			wrong++;
			console.log(`${inside}: not formatted`);
		}
	}
	for (const said of found) {
		if (said.severity === "error" || said.severity === "fatal") wrong++;
		const start = said.location?.span?.[0] ?? 0;
		// Spans count bytes of UTF-8.
		const line = Buffer.from(text).subarray(0, start).toString().split("\n").length;
		console.log(`${inside}:${line} ${said.severity} ${said.category ?? ""} ${said.description}`);
	}
}
console.log(`${named.length} checked${wrong ? `, ${wrong} to fix` : ""}`);
process.exitCode = wrong ? 1 : 0;
