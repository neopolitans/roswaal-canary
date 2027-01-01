/**
 * What a link to the site says about itself before anybody opens it: the
 * search result, Discord's embed, the DevForum's onebox.
 *
 * None of those run JavaScript. They read the page's `<head>` as it arrives,
 * so the app's three pages carry these tags in their HTML (injected by the web
 * build, `vite.web.config.ts`) rather than setting them once the app is up.
 *
 * Open Graph is what both Discord and Discourse read: the title, the
 * description, the picture and the site's name. On top of that:
 *
 * - **`twitter:card`** decides how big the picture is drawn. Discord shows a
 *   `summary_large_image` across the embed and a `summary` as a thumbnail
 *   beside the words: large for the site's front doors, small for a docs page,
 *   where the words are the point and the picture would be the same on all 482.
 * - **`theme-color`** is the stripe down the side of a Discord embed: the
 *   site's blue, or the canary's yellow, so the two are told apart in a chat.
 * - **`twitter:label1` / `twitter:data1`**: Discourse prints the pair under the
 *   description, for a short list of labels of which Price is one.
 * - **A PNG favicon.** The tab's icon is an SVG `data:` URI, which neither can
 *   use; a onebox shows the site's icon beside its name.
 *
 * Every address is absolute, because a crawler resolves nothing. The copy at
 * the site's old address points at roswaal.app: that is where it went.
 */

export const SITE_ORIGIN = {
	stable: "https://roswaal.app",
	canary: "https://canary.roswaal.app",
} as const;

/** The build a page belongs to. */
export interface SiteBuild {
	canary: boolean;
	/** The copy at the old address, which says where the site went. */
	backup?: boolean;
}

export interface PageMeta {
	/** The preview's title: `og:title`. The `<title>` is the page's own. */
	title: string;
	/** A sentence or two. Search results cut at about 155 characters. */
	description: string;
	/** What a chat shows under the link (`og:description`), where it is not `description`. */
	preview?: string;
	/** From the site's root, without a leading slash: `try.html`, `docs/casting.html`. */
	path: string;
	/** Where search engines should send people for this content, if not `path`. */
	canonical?: string;
	/** A front door, drawn large; a docs page, drawn as a thumbnail. */
	large?: boolean;
	/** Its link plays the short film of her, where a chat can. */
	film?: boolean;
	/** `article` for a docs page; `website` otherwise. */
	type?: "website" | "article";
}

/** The author's line for what Roswaal is: what a chat shows under a link to the front page. */
export const SITE_LINE = "Sketch, shape, build, script. Flowing as one workspace.";

/** The same for a search engine, which is also told what people look for. */
export const SITE_DESCRIPTION = `${SITE_LINE} Free, for Roblox places, with nothing to install.`;

/** The canary's few words in front of either. */
export const CANARY_LEAD = "Roswaal's next build, ahead of its release.";

/** What each of the app's pages says, by its file. */
export const APP_PAGES: Record<string, PageMeta> = {
	"try.html": {
		title: "Open Roswaal in your browser",
		description: SITE_DESCRIPTION,
		preview: SITE_LINE,
		path: "try.html",
		large: true,
	},
	"designer.html": {
		title: "Node Design · Roswaal",
		description:
			"Make nodes of your own: write one in Luau or wire it from others, and keep it " +
			"with your project.",
		path: "designer.html",
		large: true,
	},
	"docs.html": {
		title: "Roswaal docs",
		description:
			"Guides for every part of Roswaal, and a page for every node: what it does and " +
			"what it writes.",
		path: "docs.html",
		// The same pages, readable without JavaScript: the ones to index.
		canonical: "docs/",
		large: true,
	},
};

// The stripe beside a link: the sea's blue of the picture, and the canary's amber.
const COLOUR = { stable: "#1f5f8a", canary: "#b8860b" };

function origin(build: SiteBuild): string {
	return build.canary && !build.backup ? SITE_ORIGIN.canary : SITE_ORIGIN.stable;
}

function attr(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/"/g, "&quot;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;");
}

/** A page's address on the site it belongs to. */
export function siteUrl(build: SiteBuild, path: string): string {
	return `${origin(build)}/${path.replace(/^\/+/, "")}`;
}

/** Which drawing of them these are: a chat keeps a picture and a film for weeks by their address, so new ones have another. */
const DRAWN = "?v=3";

/** Once round Aemoria, each step of the page rising where it stands there: silent, 16 seconds, and it begins and ends on the picture. */
const FILM = `social-aemoria.mp4${DRAWN}`;

/** The preview picture for a build. */
export function cardUrl(build: SiteBuild): string {
	return siteUrl(
		build,
		(build.canary && !build.backup ? "social-aemoria-canary.png" : "social-aemoria.png") + DRAWN,
	);
}

/** The tags for a page's `<head>`, one per line. */
export function metaTags(meta: PageMeta, build: SiteBuild): string {
	const url = siteUrl(build, meta.path);
	const canonical = siteUrl(build, meta.canonical ?? meta.path);
	const canary = build.canary && !build.backup;
	const colour = canary ? COLOUR.canary : COLOUR.stable;
	// The canary says so in the title, where a chat shows it beside the link.
	const title = canary && !/canary/i.test(meta.title) ? `${meta.title} · Canary` : meta.title;
	const tags: [string, string, string][] = [
		["name", "description", meta.description],
		["property", "og:site_name", "Roswaal"],
		["property", "og:type", meta.type ?? "website"],
		["property", "og:locale", "en_GB"],
		["property", "og:url", url],
		["property", "og:title", title],
		["property", "og:description", meta.preview ?? meta.description],
		["property", "og:image", cardUrl(build)],
		["property", "og:image:type", "image/png"],
		["property", "og:image:width", "1200"],
		["property", "og:image:height", "630"],
		[
			"property",
			"og:image:alt",
			"Aemoria, the Goddess of Divine Water, whole on the open sea, water falling from her cupped hands. At the left the Roswaal mark and name, the line The flow of creation, in your palms. and, written by hand: and it's yours!",
		],
		// A chat that plays one shows it in the picture's place.
		...(meta.film
			? ([
					["property", "og:video", siteUrl(build, FILM)],
					["property", "og:video:secure_url", siteUrl(build, FILM)],
					["property", "og:video:type", "video/mp4"],
					["property", "og:video:width", "1200"],
					["property", "og:video:height", "630"],
				] as [string, string, string][])
			: []),
		["name", "twitter:card", meta.large ? "summary_large_image" : "summary"],
		["name", "twitter:label1", "Price"],
		["name", "twitter:data1", "Free"],
		["name", "theme-color", colour],
	];
	return [
		`<link rel="canonical" href="${attr(canonical)}" />`,
		...tags.map(([key, name, content]) => `<meta ${key}="${name}" content="${attr(content)}" />`),
		`<link rel="icon" type="image/png" sizes="32x32" href="${attr(siteUrl(build, "favicon-32.png"))}" />`,
		`<link rel="apple-touch-icon" href="${attr(siteUrl(build, "apple-touch-icon.png"))}" />`,
	].join("\n");
}

/**
 * What the front page is, for a search engine that reads structured data:
 * free software for developers, on the web and on a computer.
 */
export function softwareJsonLd(build: SiteBuild): string {
	const data = {
		"@context": "https://schema.org",
		"@type": "SoftwareApplication",
		name: "Roswaal",
		url: siteUrl(build, ""),
		description: SITE_DESCRIPTION,
		image: cardUrl(build),
		applicationCategory: "DeveloperApplication",
		operatingSystem: "Web, Windows, macOS, Linux",
		license: "https://opensource.org/license/0bsd",
		offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
	};
	// `<` escaped, so nothing in a string can close the script element.
	return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;
}
