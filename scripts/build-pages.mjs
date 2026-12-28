/**
 * Assembles the website out of the two builds that already exist.
 *
 * `dist-site/` is the editor and Node Design over a volume in memory;
 * `dist-docs/` is the documentation as a static site. Neither knows about the
 * other, and neither should — this puts them in one tree and writes the page
 * that sits in front of them:
 *
 *     index.html      the front page: one picture in 3D, walked round by scrolling
 *     front/          its script, what it draws, its still pictures; and its
 *                     film, where the machine that builds has it
 *     classic.html    the page that was in front before, kept until it is retired
 *     404.html        so a mistyped path goes somewhere rather than to GitHub
 *     terms.html, privacy.html, attributions.html
 *                     short addresses, /terms, /privacy and /attributions, on to
 *                     the docs' pages
 *     try.html        the editor
 *     designer.html   Node Design
 *     docs.html       the docs, in the app: the same bundle, with your packs
 *     assets/         their shared chunks
 *     docs/           the documentation as static pages, for search and links
 *     social-card*.png, favicon-32.png, apple-touch-icon.png
 *                     what a link's preview is drawn with, from `site/`
 *
 * The documentation nests without being rebuilt because every link it writes is
 * relative — `attributions.html` from the root, `../attributions.html` from a
 * node page — which `build-docs.mjs` set out to do so the site could be served
 * from anywhere or read off a disk. It turns out "anywhere" includes a
 * subdirectory of another site.
 *
 * Where the site is mounted is set once, as `ROSWAAL_BASE` on the editor build,
 * and read back out of the built HTML here -- so there is no second place to
 * get it wrong. A base may be passed as an argument, and is checked against the
 * build rather than believed.
 */

import { execFileSync } from "node:child_process";
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { FRONT_SCRIPT, filmSets, frontPage } from "./lib/frontPage.mjs";
import { landingPage } from "./lib/landing.mjs";
import { notFoundPage } from "./lib/notFound.mjs";
import { CALLBACK_SCRIPT, callbackPage } from "./lib/oauthCallback.mjs";
import { withPolicyThroughout } from "./lib/policy.mjs";
import { TOUR_SCRIPT } from "./lib/tour.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "dist-pages");

/**
 * Where the site is mounted, read out of the editor Vite just built.
 *
 * Asked of the build rather than of the caller, because the build is the one
 * that has already committed to an answer: its asset URLs are absolute and
 * carry the base, so a copy built for `/Roswaal/` cannot be published at `/`
 * whatever anybody passes here. Taking it from the artefact means there is one
 * place the base is set — `ROSWAAL_BASE` on the editor build — and no second
 * spelling to disagree with it.
 *
 * A base may still be passed, and is then checked rather than used. Worth
 * keeping: on Windows, Git Bash rewrites an argument that looks like an
 * absolute path, so `ROSWAAL_BASE=/Roswaal/` reaches Vite as
 * `/Program Files/Git/Roswaal/` and the site builds, publishes, and 404s on
 * every asset. Prefix the command with `MSYS_NO_PATHCONV=1`.
 */
function baseOf(entryHtml) {
	const found = /(?:src|href)="([^"]*)\/assets\//.exec(entryHtml);
	if (!found) {
		throw new Error("dist-site/try.html names no assets, so it did not build properly.");
	}
	return found[1] + "/";
}

function checkClaimedBase(base) {
	const claimed = process.argv[2] ?? process.env.ROSWAAL_BASE;
	if (claimed === undefined || claimed === base) return;
	throw new Error(
		`dist-site was built for a base of ${JSON.stringify(base)}, and this was asked for ` +
			`${JSON.stringify(claimed)}. Rebuild the editor, or drop the argument and let the ` +
			"build say where it goes.",
	);
}

const { version } = JSON.parse(await readFile(join(root, "version.json"), "utf8"));

// ---------------------------------------------------------------------------

async function main() {
	const editor = join(root, "dist-site");
	const docs = join(root, "dist-docs");

	for (const [what, where] of [
		["the editor", editor],
		["the documentation", docs],
	]) {
		const found = await readdir(where).catch(() => null);
		if (!found?.length) {
			throw new Error(
				`${where} is empty, so ${what} has not been built. ` +
					"Run `npm run build:site` and `npm run build:docs` first.",
			);
		}
	}

	const base = baseOf(await readFile(join(editor, "try.html"), "utf8"));
	checkClaimedBase(base);

	await rm(out, { recursive: true, force: true });
	await mkdir(out, { recursive: true });

	await cp(editor, out, { recursive: true });
	await cp(docs, join(out, "docs"), { recursive: true });
	// What a link's preview is drawn with, at the root where every page's tags
	// point: `npm run build:social` makes them. See `src/core/siteMeta.ts`.
	await cp(join(root, "site"), out, { recursive: true });

	// The front page. Its film is not in the repository: it is copied in where
	// this machine has it, and the page is told which films there are.
	const film = await filmFolder();
	const films = filmSets(film);
	for (const [set, to] of [
		["full", "film"],
		["small", "film-small"],
	]) {
		if (!films.includes(set)) continue;
		// The small film lies in `s/` beside the clips it is the lesser of.
		for (const shape of await readdir(join(film, to), { withFileTypes: true })) {
			if (!shape.isDirectory()) continue;
			const into = join(out, "front", "film", shape.name, ...(set === "small" ? ["s"] : []));
			await mkdir(into, { recursive: true });
			for (const clip of await readdir(join(film, to, shape.name))) {
				if (/\.(mp4|webm)$/.test(clip))
					await cp(join(film, to, shape.name, clip), join(into, clip));
			}
		}
	}
	const local = !process.env.CI && !process.env.GITHUB_ACTIONS;
	await writeFile(join(out, "index.html"), frontPage(version, { films, local }), "utf8");
	await writeFile(join(out, "front", "front.js"), FRONT_SCRIPT, "utf8");
	// The page that was in front before it, until the word comes to retire it.
	await writeFile(join(out, "classic.html"), landingPage(version), "utf8");
	// What makes the tour's demonstrations answer: the page's only script.
	await writeFile(join(out, "landing.js"), TOUR_SCRIPT, "utf8");
	await writeFile(join(out, "404.html"), notFoundPage(base, version), "utf8");
	// `/terms`, `/privacy` and `/attributions`: the addresses Roswaal's Roblox
	// app registration and anyone typing them by hand use. Pages serves
	// `terms.html` for `/terms`, and a relative link reaches the docs under any
	// base.
	for (const [slug, title] of [
		["terms", "Terms of Service"],
		["privacy", "Privacy Policy"],
		["attributions", "Attributions"],
	]) {
		await writeFile(join(out, `${slug}.html`), shortcut(`docs/${slug}.html`, title), "utf8");
	}
	// `/technical/`: Roswaal Technical as technical.roswaal.app serves it -- the
	// canary's preview of it, and a copy on roswaal.app for the address the
	// specification was first given. Every page names technical.roswaal.app as
	// its canonical address, so search engines index the one. Built by
	// `build-technical.mjs`; without that build, a redirect to the published site.
	const technical = join(root, "dist-technical");
	if ((await readdir(technical).catch(() => [])).length > 0) {
		await cp(technical, join(out, "technical"), { recursive: true });
		// The specification's chapters were at `/technical/<chapter>/` before
		// it moved under `/specification/`: each old address leads on.
		for (const page of await readdir(join(technical, "specification"), { recursive: true })) {
			const at = page.replace(/\\/g, "/");
			if (!at.endsWith("index.html") || at === "index.html") continue;
			const folder = at.slice(0, -"index.html".length);
			const old = join(out, "technical", folder);
			if ((await readdir(old).catch(() => [])).length > 0) continue;
			await mkdir(old, { recursive: true });
			const up = "../".repeat(folder.split("/").filter(Boolean).length);
			await writeFile(
				join(old, "index.html"),
				shortcut(`${up}specification/${folder}`, "Technical specification"),
				"utf8",
			);
		}
	} else {
		await mkdir(join(out, "technical"), { recursive: true });
		await writeFile(join(out, "technical", "index.html"), technicalRedirect(), "utf8");
	}

	// `/oauth/callback`: where Roblox sends the tab that Sign in with Roblox
	// opened, registered with Roswaal's app for roswaal.app and the canary.
	// It hands the visit to the editor's worker and shows its answer: see
	// `src/web/robloxSignIn.ts`. Its script is a file, as the policy allows
	// no inline script.
	await mkdir(join(out, "oauth"), { recursive: true });
	await writeFile(join(out, "oauth", "callback.html"), callbackPage(), "utf8");
	await writeFile(join(out, "oauth", "callback.js"), CALLBACK_SCRIPT, "utf8");

	// Tells Pages not to run the files through Jekyll, which would drop every
	// directory whose name begins with an underscore.
	await writeFile(join(out, ".nojekyll"), "", "utf8");

	// Every page carries the policy, here and only here: whichever build wrote
	// a page, it passes through this tree on its way to the host. Pages sends
	// no headers, so a <meta> tag is the one way to say it.
	const policed = await withPolicyThroughout(out);

	const pages = (await readdir(join(out, "docs", "node")).catch(() => [])).length;
	console.log(
		`site: ${base} -> dist-pages/ (editor, ${pages} node pages, docs; ${policed} pages with the policy; ` +
			`front page ${films.length ? `with its film (${films.join(", ")})` : "without its film"})`,
	);
}

/**
 * Where the front page's film is on this machine, or null: `ROSWAAL_FRONT_FILM`
 * (a folder holding `film/` and `film-small/`, or `none`), else the page's
 * draft among the working documents, of this checkout or of the one a
 * worktree belongs to. The film is hundreds of megabytes, so it is never in
 * the repository.
 */
async function filmFolder() {
	const asked = process.env.ROSWAAL_FRONT_FILM;
	if (asked === "none") return null;
	const draft = ["docs", "design", "front-page", "hands-new"];
	const places = asked ? [asked] : [join(root, ...draft)];
	if (!asked) {
		try {
			const common = execFileSync(
				"git",
				["rev-parse", "--path-format=absolute", "--git-common-dir"],
				{
					cwd: root,
					encoding: "utf8",
				},
			).trim();
			places.push(join(dirname(common), ...draft));
		} catch {
			// Not a checkout, or no git: only the first place is looked in.
		}
	}
	for (const place of places) if (filmSets(place).length > 0) return place;
	return null;
}

/** A short address on to a docs page, relative so it holds under any base. */
function shortcut(to, title) {
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="0; url=${to}">
<link rel="canonical" href="${to}">
<title>${title} · Roswaal</title>
</head>
<body>
<p><a href="${to}">Roswaal's ${title}</a></p>
</body>
</html>
`;
}

/** The page at `/technical/` when Roswaal Technical was not built: on to its site. */
function technicalRedirect() {
	const to = "https://technical.roswaal.app/";
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="0; url=${to}">
<link rel="canonical" href="${to}">
<title>Roswaal Technical</title>
</head>
<body>
<p><a href="${to}">Roswaal Technical</a></p>
</body>
</html>
`;
}

await main();
