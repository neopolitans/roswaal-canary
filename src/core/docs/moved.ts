/**
 * Pages that moved: an old slug and the page that has its content now.
 *
 * Links written before the move -- in old release notes, on the DevForum, in
 * bookmarks -- keep working: the site writes a page at the old address that
 * sends the reader on, and a link inside the docs goes straight to the new one.
 */
export const MOVED_PAGES: Readonly<Record<string, string>> = {
	// Split on 20 Nov 2026 into Rojo projects and node maps, Editing a place
	// and The place in 3D, each one feature.
	"places-and-rojo": "editing-a-place",
	// Split the same day: compiling stayed, node maps went to Rojo projects.
	"building-and-rojo": "compiling-for-roblox",
	// There was one, the Place Editor, which is a part of Roswaal like any other.
	extensions: "place-in-3d",
	// Sculpt was renamed Shape in 1.1.0-rc.34.
	"sketch-and-sculpt": "sketch-and-shape",
};

/** Where Roswaal Technical is published. */
const TECHNICAL_SITE = "https://technical.roswaal.app/";

/**
 * Pages the documentation no longer has, and the address each is at now: the
 * specification, which is read to build another editor and not to use this
 * one. Roswaal Technical is its only home from 1.1.0.
 */
export const LEFT_PAGES: Readonly<Record<string, string>> = {
	technical: TECHNICAL_SITE,
	"technical/specification": `${TECHNICAL_SITE}specification/`,
	...Object.fromEntries(
		[
			"overview",
			"principles",
			"abstractions",
			"interaction",
			"visual-grammar",
			"types",
			"execution",
			"accessibility",
			"file-format",
			"writing-a-profile",
			"luau-for-roblox",
			"luau-for-lune",
			"conformance",
			"process",
			"requirements",
		].map((chapter) => [`technical/${chapter}`, `${TECHNICAL_SITE}specification/${chapter}/`]),
	),
};

/** The address of a page that left the documentation, keeping any `#` part; undefined for one that is in it. */
export function leftFor(slug: string): string | undefined {
	const [bare, hash] = slug.split("#");
	if (!Object.hasOwn(LEFT_PAGES, bare)) return undefined;
	return hash ? `${LEFT_PAGES[bare]}#${hash}` : LEFT_PAGES[bare];
}

/** Where a slug's page is now, keeping any `#` part. */
export function currentSlug(slug: string): string {
	const [bare, hash] = slug.split("#");
	const moved = MOVED_PAGES[bare];
	if (!moved) return slug;
	return hash ? `${moved}#${hash}` : moved;
}
