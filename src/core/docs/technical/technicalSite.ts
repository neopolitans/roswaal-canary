/**
 * Roswaal Technical as a site of its own: technical.roswaal.app.
 *
 * The same pages the Docs panel shows (`technicalSections`), drawn by the same
 * block renderer (`renderBlocksHtml`), with chrome and addresses of their own.
 * Three kinds of article, each in a folder: How Roswaal works at
 * `/how-roswaal-works/`, Concepts at `/concepts/`, and the specification at
 * `/specification/`, a chapter per folder below it. A search over the site
 * alone, and a stylesheet a fraction of the editor's. Nothing here knows about
 * the editor, so a reader downloads only what they read.
 *
 * Two trees are built. The **site** is everything, with the latest draft of
 * the specification under `/specification/`. A **frozen** tree is that draft's
 * specification alone, served at `/specification/<draft>/`: the address a
 * citation keeps once a newer draft is the latest. A frozen tree carries its
 * own stylesheet, script and search, so an archived copy keeps working as it
 * was published; its links out of the specification go up to the site.
 *
 * Pure, and in core, so a test can render it without a browser or a build;
 * `scripts/build-technical.mjs` writes it to disk.
 */

import {
	escapeHtml,
	headingId,
	type RenderedFile,
	type RenderOptions,
	renderBlocksHtml,
} from "../html.js";
import { blockText, stripMarkup } from "../markup.js";
import type { Block, DocPage, DocSection } from "../site.js";
import { CONCEPTS, HOW_IT_WORKS, TECHNICAL_HOME } from "./index.js";
import { DRAFT_DETAIL, SPEC_DETAILS, specStatusLabel } from "./spec.js";

/** The site's name, in its bar, its titles and its previews. */
export const TECHNICAL_NAME = "Roswaal Technical";

/** Where the site is published. */
export const TECHNICAL_ORIGIN = "https://technical.roswaal.app/";

/** The specification's front page. */
export const SPEC_FRONT = "technical/specification";

/** The three kinds of article, and the home. */
export type ArticleKind = "home" | "how" | "concepts" | "spec";

/** Each kind's folder on the site, and its name in the bar. */
export const KINDS: Record<Exclude<ArticleKind, "home">, { folder: string; title: string }> = {
	how: { folder: "how-roswaal-works/", title: "How Roswaal works" },
	concepts: { folder: "concepts/", title: "Concepts" },
	spec: { folder: "specification/", title: "Specification" },
};

/** What each kind's own index page says under its title. */
const KIND_SUMMARIES: Record<"how" | "concepts", string> = {
	how: "Plain breakdowns of one part of Roswaal each: what it does, and where the code is.",
	concepts: "Short explainers of the ideas the rest builds on. Start here if you are new.",
};

export interface TechnicalSiteOptions {
	/** The site's sections, as `technicalSections` builds them. */
	sections: DocSection[];
	/** How blocks are drawn: highlighting, node pictures, the registry. */
	render: RenderOptions;
	/** Where the rest of the documentation lives, for links out of the site. */
	docsBase: string;
	/** Where the site is published, for canonical links: `TECHNICAL_ORIGIN`. */
	origin: string;
	/** The draft this build's specification is, and the drafts there are to switch to. */
	draft: string;
	drafts: readonly string[];
	/**
	 * `site` for the whole site, with the latest draft under `/specification/`;
	 * `frozen` for this draft's specification alone, served at
	 * `/specification/<draft>/`.
	 */
	tree: "site" | "frozen";
	/** The Roswaal release it was built from. */
	version: string;
	/** Where "Try Roswaal" goes: the editor in the browser. */
	tryHref: string;
	/** Keep it out of search indexes: the canary's preview. */
	noindex?: boolean;
}

/** One page placed on the site: what it is, which kind, and its heading in the nav. */
interface Placed {
	page: DocPage;
	kind: ArticleKind;
	/** The section it is listed under: "Concepts", "Part I · Principles". */
	part: string;
}

/** The kind of article a section holds, by its slug. */
function kindOf(section: DocSection): ArticleKind {
	if (section.slug === TECHNICAL_HOME) return "home";
	if (section.slug === HOW_IT_WORKS) return "how";
	if (section.slug === CONCEPTS) return "concepts";
	return "spec";
}

/** A page's slug without `technical/`: `technical/types` is `types`. */
function tail(slug: string): string {
	return slug.replace(/^technical\//, "");
}

/** A kind's own index, listing its articles: the page the bar's link opens. */
function kindIndex(kind: "how" | "concepts", pages: readonly DocPage[]): DocPage {
	return {
		slug: `technical/${KINDS[kind].folder.replace(/\/$/, "")}`,
		title: KINDS[kind].title,
		summary: KIND_SUMMARIES[kind],
		blocks: [
			{
				t: "ul",
				items: pages.map((p) => `[${p.title}](${p.slug}): ${stripMarkup(p.summary)}`),
			},
		],
	};
}

/**
 * Every page of the site, in order, with each kind's index before its
 * articles. In a frozen tree, the specification's pages alone.
 */
function placedPages(sections: DocSection[], tree: "site" | "frozen"): Placed[] {
	const placed: Placed[] = [];
	for (const section of sections) {
		const kind = kindOf(section);
		if (tree === "frozen" && kind !== "spec") continue;
		if (kind === "how" || kind === "concepts")
			placed.push({
				page: kindIndex(kind, section.pages),
				kind,
				part: KINDS[kind].title,
			});
		for (const page of section.pages) placed.push({ page, kind, part: section.title });
	}
	return placed;
}

/**
 * Each page's folder on the site, by slug: `` for the home,
 * `concepts/pure-and-impure-nodes/`, `specification/` for the
 * specification's front page and `specification/types/` for a chapter.
 */
export function technicalPaths(sections: DocSection[]): Map<string, string> {
	const paths = new Map<string, string>();
	for (const { page, kind } of placedPages(sections, "site")) {
		if (kind === "home") paths.set(page.slug, "");
		else if (kind === "spec")
			paths.set(
				page.slug,
				page.slug === SPEC_FRONT ? "specification/" : `specification/${tail(page.slug)}/`,
			);
		else {
			const folder = KINDS[kind].folder;
			const own = tail(page.slug);
			paths.set(page.slug, `${folder.replace(/\/$/, "")}` === own ? folder : `${folder}${own}/`);
		}
	}
	return paths;
}

/** Each page's folder within a tree: the site's, or within a frozen draft. */
function treePaths(sections: DocSection[], tree: "site" | "frozen"): Map<string, string> {
	const site = technicalPaths(sections);
	if (tree === "site") return site;
	const frozen = new Map<string, string>();
	for (const [slug, path] of site)
		if (path.startsWith("specification/")) frozen.set(slug, path.slice("specification/".length));
	return frozen;
}

/** `../` enough times to climb from a page's folder to its tree's root. */
function upFrom(path: string): string {
	return "../".repeat(path.split("/").filter(Boolean).length);
}

/** One entry of the search index: a page and its sections, as plain text. */
export interface TechnicalSearchEntry {
	path: string;
	title: string;
	part: string;
	summary: string;
	headings: { id: string; text: string }[];
	text: string;
}

export function renderTechnicalSite(options: TechnicalSiteOptions): RenderedFile[] {
	const pages = placedPages(options.sections, options.tree);
	const paths = treePaths(options.sections, options.tree);
	const site = technicalPaths(options.sections);
	const files: RenderedFile[] = pages.map((placed, i) => ({
		path: `${paths.get(placed.page.slug)}index.html`,
		contents: renderPage(placed, i, pages, { ...options, paths, site }),
	}));

	const index: TechnicalSearchEntry[] = pages.map(({ page, part, kind }) => ({
		path: paths.get(page.slug) ?? "",
		title: page.title,
		part: kind === "spec" && part !== KINDS.spec.title ? `Specification · ${part}` : part,
		summary: stripMarkup(page.summary),
		headings: page.blocks
			.filter((b): b is Block & { t: "h" } => b.t === "h" && b.level === 2)
			.map((h) => ({ id: headingId(h.text), text: stripMarkup(h.text) })),
		text: page.blocks.map(blockText).join(" ").replace(/\s+/g, " ").slice(0, 40000),
	}));
	files.push({ path: "search.json", contents: JSON.stringify(index) });
	return files;
}

interface PageOptions extends TechnicalSiteOptions {
	/** Each page's folder within this tree. */
	paths: Map<string, string>;
	/** Each page's folder on the site. */
	site: Map<string, string>;
}

function renderPage(placed: Placed, at: number, pages: Placed[], options: PageOptions): string {
	const { page, kind, part } = placed;
	const path = options.paths.get(page.slug) ?? "";
	const up = upFrom(path);
	// From a frozen tree, the site's root is two folders above the tree's.
	const siteUp = options.tree === "frozen" ? `${up}../../` : up;
	const frozen = options.tree === "frozen";

	// A link from this page: within the tree, relative, so a frozen copy at
	// `/specification/0.1/` links to its own pages; to the rest of the site,
	// up to it; out of it, to the published docs.
	const link = (slug: string): string => {
		const [bare, hash] = slug.split("#");
		const anchor = hash ? `#${hash}` : "";
		const own = options.paths.get(bare);
		if (own !== undefined) return `${up}${own}${anchor}` || "./";
		const elsewhere = options.site.get(bare);
		if (elsewhere !== undefined) return `${siteUp}${elsewhere}${anchor}`;
		return `${options.docsBase}${bare}.html${anchor}`;
	};
	const toSite = (sitePath: string): string => `${siteUp}${sitePath}` || "./";

	const body = renderBlocksHtml(page.blocks, options.render, link);
	const reqs = page.blocks.filter((b): b is Block & { t: "req" } => b.t === "req");
	const met = reqs.filter((r) => r.roswaal === "meets").length;
	const tally =
		reqs.length > 0
			? `<a class="spec-tally" href="${link("technical/requirements")}">${reqs.length} requirement${reqs.length === 1 ? "" : "s"} · Roswaal meets ${met}</a>`
			: "";
	const status = page.spec
		? `<p class="spec-status">` +
			`<span class="badge ${page.spec.status}" title="${escapeHtml(SPEC_DETAILS[page.spec.status])}">${escapeHtml(specStatusLabel(page.spec))}</span>` +
			`<span class="badge draft" title="${escapeHtml(DRAFT_DETAIL)}">Draft ${escapeHtml(page.spec.draft)}</span>` +
			tally +
			"</p>"
		: "";

	// Back and Next stay within the kind: the specification reads as a book,
	// the concepts as a short course.
	const same = pages.filter((p) => p.kind === kind);
	const here = same.indexOf(pages[at]);
	const prev = kind === "home" ? undefined : same[here - 1]?.page;
	const next = kind === "home" ? undefined : same[here + 1]?.page;
	const neighbour = (to: DocPage | undefined, which: "prev" | "next") =>
		to
			? `<a class="site-neighbour ${which}" href="${link(to.slug)}">` +
				`<span class="which">${which === "prev" ? "Back" : "Next"}</span>` +
				`<span class="title">${escapeHtml(to.title)}</span></a>`
			: "<span></span>";

	const served = frozen ? `specification/${options.draft}/${path}` : path;
	const canonical = `${options.origin}${served}`;
	const title =
		kind === "home"
			? TECHNICAL_NAME
			: kind === "spec"
				? `${page.title} · Specification · ${TECHNICAL_NAME}`
				: `${page.title} · ${TECHNICAL_NAME}`;
	const description = stripMarkup(page.blurb ?? page.summary);
	const kicker = kind === "home" ? "" : `<p class="site-part">${escapeHtml(part)}</p>\n`;

	return `<!doctype html>
<html lang="en" data-root="${up || "./"}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${options.noindex ? `<meta name="robots" content="noindex">\n` : ""}<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
<link rel="canonical" href="${escapeHtml(canonical)}">
<meta property="og:site_name" content="${TECHNICAL_NAME}">
<meta property="og:type" content="${kind === "home" ? "website" : "article"}">
<meta property="og:url" content="${escapeHtml(canonical)}">
<meta property="og:title" content="${escapeHtml(kind === "home" ? TECHNICAL_NAME : page.title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta name="twitter:card" content="summary">
${options.render.logo ? `<link rel="icon" type="image/svg+xml" href="${escapeHtml(options.render.logo.icon)}">\n` : ""}<link rel="stylesheet" href="${up}technical.css">
<script src="${up}technical.js" defer></script>
</head>
<body>
<a class="site-skip" href="#main">Skip to the text</a>
<header class="site-bar">
<a class="site-home" href="${toSite("")}">${options.render.logo?.mark ?? ""}<span class="name">Roswaal</span><span class="what">Technical</span></a>
<nav class="site-kinds" aria-label="Kinds of article">
${(["how", "concepts", "spec"] as const)
	.map(
		(k) =>
			`<a href="${toSite(KINDS[k].folder)}"${k === kind ? ` aria-current="true"` : ""}>${escapeHtml(KINDS[k].title)}</a>`,
	)
	.join("\n")}
</nav>
${kind === "spec" ? `${draftSwitcher(options, frozen ? `${up}../` : `${up}specification/`)}\n` : ""}<div class="site-search" role="search"><input id="site-search" type="search" placeholder="Search ${frozen ? `Draft ${escapeHtml(options.draft)}` : TECHNICAL_NAME}" aria-label="Search ${frozen ? `Draft ${escapeHtml(options.draft)} of the specification` : TECHNICAL_NAME}" autocomplete="off"><div id="site-results" class="site-results" hidden></div></div>
<a class="site-try" href="${escapeHtml(options.tryHref)}">Try Roswaal</a>
</header>
<div class="site-body">
<nav class="site-nav" aria-label="${kind === "home" ? "Articles" : escapeHtml(KINDS[kind].title)}">
<details class="site-nav-fold" open><summary>${kind === "spec" ? "Chapters" : "Articles"}</summary>
${navHtml(kind === "home" ? pages : same, page, link)}
</details>
</nav>
<main id="main" class="site-main">
<article class="site-article">
${kicker}<h1>${escapeHtml(page.title)}</h1>
<p class="site-summary">${escapeHtml(stripMarkup(page.summary))}</p>
${status}
${body}
${prev || next ? `<nav class="site-neighbours" aria-label="Either side">${neighbour(prev, "prev")}${neighbour(next, "next")}</nav>\n` : ""}</article>
</main>
</div>
<footer class="site-foot">
<p>${footText(kind, options)} <a href="https://github.com/neopolitans/Roswaal/issues/new?title=${encodeURIComponent(`Technical: ${page.title}`)}">Suggest a change</a>.</p>
</footer>
</body>
</html>
`;
}

/** What the foot says: where the page came from. */
function footText(kind: ArticleKind, options: PageOptions): string {
	const built = `Built from Roswaal ${escapeHtml(options.version)}`;
	if (kind !== "spec") return `${built}, which is open source under 0BSD.`;
	const which = options.tree === "site" ? ", the latest" : ", frozen as published";
	return `Draft ${escapeHtml(options.draft)}${which}. ${built}, whose source the tables are generated from.`;
}

/** The pages listed by the section they are in; the page being read opens to its sections. */
function navHtml(pages: Placed[], current: DocPage, link: (slug: string) => string): string {
	const parts: string[] = [];
	let open = "";
	let items: string[] = [];
	const flush = () => {
		if (open)
			parts.push(`<p class="site-nav-part">${escapeHtml(open)}</p><ol>${items.join("")}</ol>`);
		items = [];
	};
	for (const { page, part, kind } of pages) {
		// A kind's own index is reached from the bar; its articles are listed.
		if (
			kind !== "spec" &&
			kind !== "home" &&
			page.slug === `technical/${KINDS[kind].folder.replace(/\/$/, "")}`
		)
			continue;
		if (part !== open) {
			flush();
			open = part;
		}
		const on = page.slug === current.slug;
		const sections = on
			? page.blocks
					.filter((b): b is Block & { t: "h" } => b.t === "h" && b.level === 2)
					.map(
						(h) =>
							`<li><a href="#${headingId(h.text)}">${escapeHtml(stripMarkup(h.text))}</a></li>`,
					)
					.join("")
			: "";
		items.push(
			`<li${on ? ` class="on"` : ""}><a href="${link(page.slug)}"${on ? ` aria-current="page"` : ""}>${escapeHtml(page.title)}</a>` +
				(sections ? `<ol class="site-nav-sections">${sections}</ol>` : "") +
				"</li>",
		);
	}
	flush();
	return parts.join("\n");
}

/**
 * Latest, and each frozen draft. `specRoot` is the way from this page to the
 * latest specification, `/specification/`, under which each draft has its folder.
 */
function draftSwitcher(options: TechnicalSiteOptions, specRoot: string): string {
	const latest = options.tree === "site";
	const links = [
		`<li><a href="${specRoot}"${latest ? ` aria-current="true"` : ""}>Latest</a></li>`,
		...options.drafts.map(
			(draft) =>
				`<li><a href="${specRoot}${escapeHtml(draft)}/"${!latest && draft === options.draft ? ` aria-current="true"` : ""}>Draft ${escapeHtml(draft)}</a></li>`,
		),
	].join("");
	return (
		`<details class="spec-drafts"><summary>Draft ${escapeHtml(options.draft)}` +
		`${latest ? "" : " · frozen"}</summary><ul>${links}</ul></details>`
	);
}
