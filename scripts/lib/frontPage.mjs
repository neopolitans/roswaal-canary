/**
 * The new front page: one picture in 3D that the page's scrolling walks round, ten stops with a few words at each.
 *
 * Its look, its markup and its script are in `frontPage/`: `front.css`, `body.html` and `front.script` are made from the page's
 * draft and are not edited here, and `choose.script` is the site's own: it decides whether the picture is drawn live, shown as a
 * film, or shown as still pictures, and why. What the page draws (`data-*.js`) and its still pictures are in `site/front/`, which
 * the site build copies as it is. The film is far too heavy to keep with the code: `filmFolders` finds it on the machine that
 * builds, and a build without it shows the live view or the stills.
 *
 * This writes what the present page (`landing.mjs`) also has: the site's tags for search and for a link's preview, its icon,
 * the canary's and the backup's word and `noindex`, the version, and the notices at the foot. The policy of every page is
 * added by the site build. No script is in the page itself: `front.js` is a file, as the policy asks.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { faviconHref } from "../../src/app/logo.tsx";
import { BACKUP_BANNER } from "../../src/app/previewMark.ts";
import { escapeHtml } from "../../src/core/docs/html.ts";
import { FEEDBACK_REPOSITORY, SOURCE_REPOSITORY, STABLE_SITE } from "../../src/core/docs/links.ts";
import { taglineFor } from "../../src/core/docs/releases.ts";
import {
	CANARY_LEAD,
	metaTags,
	SITE_DESCRIPTION,
	SITE_LINE,
	softwareJsonLd,
} from "../../src/core/siteMeta.ts";

const here = join(dirname(fileURLToPath(import.meta.url)), "frontPage");
const part = (name) => readFileSync(join(here, name), "utf8");

const CANARY_DESCRIPTION = `${CANARY_LEAD} ${SITE_DESCRIPTION}`;
const CANARY_STRIP = {
	badge: "Work in Progress",
	says: "You're seeing the future of Roswaal!",
	/** Aemoria's own way of saying so. */
	hers: "Our creativity is still finding its course, so things may not flow naturally.",
};

/** How high the strip is, for what stands under it: with its badge over the words, on a narrow screen, a line more. */
const stripRoom = (badge) =>
	badge
		? ":root{--bar:24px}\n@media (max-width:840px){:root{--bar:47px}}\n@media (max-width:640px){:root{--bar:65px}}\n"
		: ":root{--bar:24px}\n@media (max-width:640px){:root{--bar:42px}}\n";

/** The page's script: the draft's, then what chooses between live, film and stills. */
export const FRONT_SCRIPT = `${part("front.script")}\n${part("choose.script")}\n${part("hand.script")}`;

/** Whether the opening line's handwriting is there (`site/front/hand.json`, made from the author's own sketch): without it the line is in type. */
const HAND = existsSync(join(here, "..", "..", "..", "site", "front", "hand.json"));
/** Whether the last words' handwriting is there (`site/front/yours.json`, the author's own "And it's yours!"): without it the heading is in type. */
const YOURS = existsSync(join(here, "..", "..", "..", "site", "front", "yours.json"));

/**
 * Which films a folder has: "full" (AV1 and H.264 at the size they were made) where `film/` holds clips, "small" (H.264 at half
 * the width) where `film-small/` does. The page is told, and asks for no film a build does not have.
 */
export function filmSets(folder) {
	const has = (name) =>
		existsSync(join(folder, name)) &&
		readdirSync(join(folder, name), { recursive: true }).some((f) => String(f).endsWith(".mp4"));
	if (!folder) return [];
	// A draft's film may be one shape (`film/hd`), in H.264 alone: the page is told that too.
	const one = existsSync(join(folder, "film", "hd"));
	const av1 =
		has("film") &&
		readdirSync(join(folder, "film"), { recursive: true }).some((f) => String(f).endsWith(".webm"));
	return [
		...(has("film") ? ["full"] : []),
		...(has("film-small") ? ["small"] : []),
		...(one ? ["hd"] : []),
		...(has("film") && !av1 ? ["h264"] : []),
	];
}

/**
 * @param {string} version
 * @param {{ canary?: boolean, backup?: boolean, films?: string[], local?: boolean }} [build]
 *   `films`: the films this build carries (`filmSets`). `local`: a build on one's own machine, which says at the foot what it shows.
 */
export function frontPage(
	version,
	{
		canary = process.env.ROSWAAL_CHANNEL === "canary",
		backup = process.env.ROSWAAL_BACKUP === "1",
		films = [],
		local = false,
	} = {},
) {
	const tagline = taglineFor(version);
	const v = encodeURIComponent(version);
	const strip = backup
		? `<p class="strip"><b>${escapeHtml(BACKUP_BANNER.mark)}</b> ${escapeHtml(BACKUP_BANNER.app)} <a href="${STABLE_SITE}">${escapeHtml(BACKUP_BANNER.wayOut)}</a></p>\n`
		: canary
			? `<p class="strip"><span class="said"><span class="wip">${escapeHtml(CANARY_STRIP.badge)}</span> ${escapeHtml(CANARY_STRIP.says)} <span class="hers">${escapeHtml(CANARY_STRIP.hers)}</span></span></p>\n`
			: "";
	const foot = `<footer class="foot">
  <ul>
    <li class="version">Roswaal ${escapeHtml(version)}${tagline ? ` — ${escapeHtml(tagline)}` : ""}</li>
    <li><a href="${FEEDBACK_REPOSITORY}/issues/new">Report something</a></li>
    <li><a href="docs/release-notes.html">Release notes</a></li>
    <li><a href="${SOURCE_REPOSITORY}" rel="noreferrer noopener">Source on GitHub</a></li>
    <li><a href="docs/attributions.html">Attributions and licence</a></li>
  </ul>
  <p>Roblox, Roblox Studio and the Luau name belong to Roblox Corporation. Rojo is by the
  Rojo Developers, and Lune by Filip Tibell and its contributors. Unreal Engine and
  Blueprint are trademarks of Epic Games, Inc. Roswaal is an independent open-source
  project, not affiliated with, endorsed by or approved by any of them.</p>
  <p>Aemoria is by MayLizbeth and Claude, under <a href="https://creativecommons.org/licenses/by/4.0/" rel="noreferrer noopener">CC BY 4.0</a>.</p>
</footer>`;
	const body = part("body.html").replace("<!--FOOT-->", () => foot);
	return `<!doctype html>
<html lang="en" data-v="${escapeHtml(version)}"${films.length ? ` data-film="${films.join(" ")}"` : ""}${local ? " data-local" : ""}${HAND ? ` data-hand="front/hand.json?v=${v}"` : ""}${YOURS ? ` data-yours="front/yours.json?v=${v}"` : ""}>
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
${canary || backup ? '<meta name="robots" content="noindex" />\n' : ""}<title>Roswaal${canary ? " canary" : ""} — The flow of creation, in your palms</title>
${metaTags(
	{
		title: `Roswaal${canary ? " canary" : ""} — The flow of creation, in your palms`,
		description: canary ? CANARY_DESCRIPTION : SITE_DESCRIPTION,
		preview: canary ? `${CANARY_LEAD} ${SITE_LINE}` : SITE_LINE,
		path: "",
		large: true,
	},
	{ canary, backup },
)}
${softwareJsonLd({ canary, backup })}
<link rel="icon" href="${faviconHref()}" />
<style>
${part("front.css")}${strip ? stripRoom(!backup) : ""}</style>
<script src="front/front.js?v=${v}" defer></script>
</head>
<body>
${strip}${body}<p id="shows" aria-hidden="true" hidden></p>
</body>
</html>
`;
}
