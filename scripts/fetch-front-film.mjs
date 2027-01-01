/**
 * Fetches the front page's film for a build that does not have it:
 *
 *     node scripts/fetch-front-film.mjs <folder>
 *
 * The film is over a hundred megabytes, so it is a release's file and not in
 * the repository. `lib/frontPage/film.json` names the release and the file's
 * SHA-256. The folder is then what `ROSWAAL_FRONT_FILM` asks for: it holds
 * `film/`.
 *
 * A film that cannot be fetched is a warning, and the page is built without
 * it, with the live view and the still pictures. A file that is not the one
 * named is an error, and stops the build: nothing unknown is published.
 *
 * A new film is a new release (`front-film-2`) and a change to `film.json`.
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const TRIES = 3;

/** Where the film named in `film.json` is downloaded from. */
export function filmAddress({ repository, tag, file }) {
	return `https://github.com/${repository}/releases/download/${tag}/${file}`;
}

/** Throws unless `bytes` are the file that `film` names. */
export function checkFilm(film, bytes) {
	const sha256 = createHash("sha256").update(bytes).digest("hex");
	if (bytes.length !== film.bytes || sha256 !== film.sha256)
		throw new Error(
			`${film.file} is not the file named in film.json: ${bytes.length} bytes, SHA-256 ${sha256}`,
		);
}

async function download(address) {
	let why;
	for (let n = 1; n <= TRIES; n++) {
		try {
			const response = await fetch(address, { signal: AbortSignal.timeout(180_000) });
			if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
			return Buffer.from(await response.arrayBuffer());
		} catch (error) {
			why = error;
			if (n < TRIES) await new Promise((done) => setTimeout(done, 5000 * n));
		}
	}
	throw why;
}

/** True when the film lies in `folder` after it; false when it could not be fetched. */
export async function fetchFilm(film, folder, get = download) {
	let bytes;
	try {
		bytes = await get(filmAddress(film));
	} catch (error) {
		console.log(
			`::warning::the front page is built without its film: ${filmAddress(film)}: ${error.message}`,
		);
		return false;
	}
	checkFilm(film, bytes);
	const into = resolve(folder);
	await mkdir(into, { recursive: true });
	const held = await mkdtemp(join(into, "fetched-"));
	try {
		await writeFile(join(held, "film.tar"), bytes);
		// Run where the file is, with names and no paths: a tar reads `C:` in a path as another computer.
		execFileSync("tar", ["-xf", "film.tar", "-C", ".."], { cwd: held, stdio: "inherit" });
	} finally {
		await rm(held, { recursive: true, force: true });
	}
	console.log(`front page's film: ${film.tag}, ${(bytes.length / 1e6).toFixed(1)} MB -> ${into}`);
	return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const folder = process.argv[2];
	if (!folder) throw new Error("say which folder: node scripts/fetch-front-film.mjs <folder>");
	const film = JSON.parse(
		await readFile(new URL("./lib/frontPage/film.json", import.meta.url), "utf8"),
	);
	await fetchFilm(film, folder);
}
