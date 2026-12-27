/**
 * Roswaal Technical as its own site: every page has a folder, every link
 * inside it lands on a page it has, every address spec.roswaal.app served is
 * still there under `/specification/`, links out go to the published docs,
 * and a frozen draft stays inside itself.
 */

import { existsSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { inlineHtml, pagePath } from "../src/core/docs/inlineHtml.js";
import { LEFT_PAGES, leftFor } from "../src/core/docs/moved.js";
import { allPages, buildSite, GROUPS } from "../src/core/docs/site.js";
import { technicalSections } from "../src/core/docs/technical/index.js";
import { linkedSources } from "../src/core/docs/technical/source.js";
import { SPEC_DRAFT } from "../src/core/docs/technical/spec.js";
import {
	renderTechnicalSite,
	TECHNICAL_ORIGIN,
	technicalPaths,
} from "../src/core/docs/technical/technicalSite.js";
import { createRegistry } from "../src/core/nodes/index.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const registry = createRegistry();
const sections = technicalSections(GROUPS.technical, { registry });
const base = {
	sections,
	render: { version: "test" },
	docsBase: "https://roswaal.app/docs/",
	tryHref: "https://roswaal.app/try.html",
	origin: TECHNICAL_ORIGIN,
	draft: SPEC_DRAFT,
	drafts: [SPEC_DRAFT],
	version: "test",
};

const site = renderTechnicalSite({ ...base, tree: "site" });
const frozen = renderTechnicalSite({ ...base, tree: "frozen" });
/** Both trees as the build lays them out: the frozen one at `/specification/<draft>/`. */
const files = [
	...site,
	...frozen.map((f) => ({ ...f, path: `specification/${SPEC_DRAFT}/${f.path}` })),
];
const paths = new Set(files.map((f) => f.path));
const page = (path: string) => files.find((f) => f.path === path)?.contents ?? "";

function hrefs(html: string): string[] {
	return [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
}

/**
 * Every page spec.roswaal.app served from Draft 0.1, by its path there. The
 * redirect sends `spec.roswaal.app/<path>` to `/specification/<path>` here.
 */
const SPEC_PAGES = [
	"",
	"overview/",
	"principles/",
	"abstractions/",
	"interaction/",
	"visual-grammar/",
	"types/",
	"execution/",
	"accessibility/",
	"file-format/",
	"writing-a-profile/",
	"luau-for-roblox/",
	"luau-for-lune/",
	"conformance/",
	"process/",
	"requirements/",
];

describe("the specification, out of the docs", () => {
	const docs = allPages(buildSite(registry, new Set()));

	it("is on Roswaal Technical alone, and each page's old address leads to it there", () => {
		const where = technicalPaths(sections);
		const inDocs = new Set(docs.map((page) => page.slug));
		const left = sections.flatMap((s) => s.pages).filter((page) => !inDocs.has(page.slug));
		expect(docs.some((page) => page.spec)).toBe(false);
		expect(Object.keys(LEFT_PAGES).sort()).toEqual(left.map((page) => page.slug).sort());
		for (const { slug } of left)
			expect(leftFor(slug)).toBe(`https://technical.roswaal.app/${where.get(slug)}`);
	});

	it("is linked where an old page names it, with the place on the page kept", () => {
		const html = inlineHtml(
			"[a](technical/types#r-6-3-r1) [b](technical/architecture)",
			(slug) => leftFor(slug) ?? pagePath(slug),
		);
		expect(html).toContain('href="https://technical.roswaal.app/specification/types/#r-6-3-r1"');
		expect(html).toContain('href="technical/architecture.html"');
	});
});

describe("Roswaal Technical's site", () => {
	it("writes a page for every page of the Docs panel's technical group, and a search index", () => {
		const where = technicalPaths(sections);
		for (const doc of sections.flatMap((s) => s.pages)) {
			expect(where.has(doc.slug), doc.slug).toBe(true);
			expect(paths.has(`${where.get(doc.slug)}index.html`), doc.slug).toBe(true);
		}
		expect(paths.has("search.json")).toBe(true);
		expect(paths.has(`specification/${SPEC_DRAFT}/search.json`)).toBe(true);
	});

	it("puts each kind of article in a folder of its own, with an index", () => {
		for (const path of [
			"index.html",
			"how-roswaal-works/index.html",
			"how-roswaal-works/architecture/index.html",
			"how-roswaal-works/place-file-objects/index.html",
			"concepts/index.html",
			"concepts/execution-and-data-wires/index.html",
			"concepts/pure-and-impure-nodes/index.html",
			"concepts/where-a-value-can-be-read/index.html",
			"specification/index.html",
			"specification/visual-grammar/index.html",
		])
			expect(paths.has(path), path).toBe(true);
	});

	it("keeps every address spec.roswaal.app served, under /specification/", () => {
		for (const old of SPEC_PAGES) {
			expect(paths.has(`specification/${old}index.html`), old).toBe(true);
			expect(paths.has(`specification/${SPEC_DRAFT}/${old}index.html`), old).toBe(true);
		}
	});

	it("links every page to a page it has", () => {
		const broken: string[] = [];
		let checked = 0;
		for (const file of files.filter((f) => f.path.endsWith(".html"))) {
			const dir = posix.dirname(file.path);
			for (const href of hrefs(file.contents)) {
				if (/^(https?:|#|mailto:|data:)/.test(href)) continue;
				const bare = href.split("#")[0];
				const target = posix.normalize(posix.join(dir, bare)).replace(/\/$/, "");
				const at =
					target === "." || bare.endsWith("/")
						? `${target === "." ? "" : `${target}/`}index.html`
						: target;
				checked++;
				if (!paths.has(at) && !/\.(css|js)$/.test(at)) broken.push(`${file.path} -> ${href}`);
			}
		}
		expect(broken).toEqual([]);
		expect(checked).toBeGreaterThan(1000);
	});

	it("names technical.roswaal.app, and never spec.roswaal.app", () => {
		expect(page("specification/execution/index.html")).toContain(
			'<link rel="canonical" href="https://technical.roswaal.app/specification/execution/">',
		);
		expect(page("index.html")).toContain(
			'<link rel="canonical" href="https://technical.roswaal.app/">',
		);
		for (const file of files) expect(file.contents, file.path).not.toContain("spec.roswaal.app");
	});

	it("calls itself Roswaal Technical", () => {
		expect(page("index.html")).toContain("<title>Roswaal Technical</title>");
		expect(page("concepts/pure-and-impure-nodes/index.html")).toContain(
			"<title>Pure and impure nodes · Roswaal Technical</title>",
		);
		expect(page("specification/types/index.html")).toContain(
			"<title>6 Types · Specification · Roswaal Technical</title>",
		);
		expect(page("index.html")).toContain(
			'<meta property="og:site_name" content="Roswaal Technical">',
		);
	});

	it("shows the three kinds of article on every page, and the draft only on the specification's", () => {
		for (const path of ["index.html", "concepts/index.html", "specification/types/index.html"]) {
			const html = page(path);
			for (const kind of ["How Roswaal works", "Concepts", "Specification"])
				expect(html, path).toContain(`>${kind}</a>`);
		}
		expect(page("specification/types/index.html")).toContain('class="spec-drafts"');
		expect(page("how-roswaal-works/architecture/index.html")).not.toContain('class="spec-drafts"');
	});

	it("sends links to the rest of the docs to the published docs", () => {
		const types = page("specification/types/index.html");
		for (const href of hrefs(types).filter((h) => h.startsWith("https://roswaal.app/docs/")))
			expect(href).toMatch(/^https:\/\/roswaal\.app\/docs\/[\w./-]+\.html(#.*)?$/);
		expect(page("specification/principles/index.html")).toContain(
			'href="https://roswaal.app/docs/coming-from-blueprints.html"',
		);
		expect(page("how-roswaal-works/place-file-objects/index.html")).toContain(
			'href="https://roswaal.app/docs/roswaal-objects.html"',
		);
	});

	it("keeps a frozen draft's links inside the frozen draft, and Latest one folder up", () => {
		const types = page(`specification/${SPEC_DRAFT}/types/index.html`);
		expect(types).toContain('href="../overview/"');
		expect(types).toContain('href="../../">Latest</a>');
		expect(types).toContain(
			`<link rel="canonical" href="https://technical.roswaal.app/specification/${SPEC_DRAFT}/types/">`,
		);
		// Out of the specification, up to the site.
		expect(types).toContain('href="../../../concepts/"');
	});

	it("links only source files that exist", () => {
		const linked = new Set(files.flatMap((f) => linkedSources(f.contents)));
		expect(linked.size).toBeGreaterThan(10);
		for (const file of linked) expect(existsSync(join(ROOT, file)), file).toBe(true);
	});
});
