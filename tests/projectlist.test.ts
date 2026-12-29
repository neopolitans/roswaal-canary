/**
 * The projects list by its tags: which tiles a filter leaves, what its menu
 * offers, and what a tile and the tags' window say to somebody who cannot see
 * a colour or a sign.
 */

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ProjectTile } from "../src/app/ProjectTile.jsx";
import { hasAll, PickedTags, tagCounts, toggled, wordsUsed } from "../src/app/projectFilter.jsx";
import { AboutWindow, addedTag, TagEditor } from "../src/app/projectTagEditor.jsx";
import { DEMO_PROJECTS } from "../src/core/demoProjects.js";
import { NOTE_LONGEST } from "../src/core/projectAbout.js";
import { cleanTags, hasTag, MADE_TAGS, shownTags, TAGS_MOST } from "../src/core/projectTags.js";

const TILES = [
	["Build", "Sketch", "City", "Place"],
	["Build", "Place", "Water"],
	["Graphs", "city"],
	["Lune"],
];

describe("the filter", () => {
	it("leaves the tiles that have every tag picked, however each is written", () => {
		const shown = (...picked: string[]) => TILES.map((has) => hasAll(has, picked));
		expect(shown()).toEqual([true, true, true, true]);
		expect(shown("Build")).toEqual([true, true, false, false]);
		expect(shown("Build", "CITY")).toEqual([true, false, false, false]);
	});

	it("offers each tag once, Roswaal's own first, with how many it would leave", () => {
		const { roswaals, words } = tagCounts(TILES, ["Build"]);
		expect(roswaals.map(({ tag, count }) => `${tag} ${count}`)).toEqual([
			"Build 2",
			"Sketch 1",
			"Place 2",
			"Graphs 0",
			"Lune 0",
		]);
		expect(words.map(({ tag, count }) => `${tag} ${count}`)).toEqual(["City 1", "Water 1"]);
		expect(wordsUsed(TILES)).toEqual(["City", "Water"]);
	});

	it("finds the golden one among Roswaal's own", () => {
		const { roswaals, words } = tagCounts([["Legendary", "Build"], ["Lune"]], []);
		expect(roswaals.map(({ tag }) => tag)).toEqual(["Build", "Legendary", "Lune"]);
		expect(words).toEqual([]);
	});

	it("picks a tag and lets go of it", () => {
		expect(toggled(["Build"], "City")).toEqual(["Build", "City"]);
		expect(toggled(["Build", "City"], "build")).toEqual(["City"]);
	});

	it("says what is picked, and lets go of one or all at a press", () => {
		const html = renderToStaticMarkup(
			createElement(PickedTags, { picked: ["Build", "City"], showing: 3, onPick: () => {} }),
		);
		expect(html).toContain('aria-label="Show those without Build too"');
		expect(html).toContain(">Clear</button>");
		expect(html).toMatch(/role="status">3 with Build and City</);
		const none = renderToStaticMarkup(
			createElement(PickedTags, { picked: [], showing: 4, onPick: () => {} }),
		);
		expect(none).not.toContain("<button");
	});
});

describe("a tile", () => {
	const tile = (more: object) =>
		renderToStaticMarkup(createElement(ProjectTile, { name: "haven", onOpen: () => {}, ...more }));

	it("says each tag in words, beside its sign and its colour", () => {
		const html = tile({ kind: "place", tags: ["Build", "Sketch", "City"], counts: ["2 graphs"] });
		expect(html).toMatch(/project-kind build"><svg[^>]*aria-hidden="true".*?<\/svg>Build</);
		expect(html).toMatch(/project-kind sketch">.*?<\/svg>Sketch</);
		expect(html).not.toContain(">Place<");
		expect(html).toContain(
			'<span class="project-tags"><span>City</span><span>2 graphs</span></span>',
		);
	});

	it("wears the golden tag with its star, apart from the rest and beside three others", () => {
		const html = tile({ kind: "place", tags: ["Build", "Sculpt", "Sketch", "Legendary", "City"] });
		expect(html.match(/project-kind /g)).toHaveLength(3);
		expect(html).toMatch(/legendary-chip"><svg[^>]*aria-hidden="true".*?<\/svg>Legendary</);
		expect(html).toContain('<span class="project-tags"><span>City</span></span>');
		// Nothing else about it is another.
		expect(html).not.toContain("demanding-chip");
	});

	it("says the word once where a warning says it: the star stands alone then", () => {
		const her = DEMO_PROJECTS.find((one) => one.dir === "aemoria")!;
		expect(her.tags).toContain("Legendary");
		const html = tile({ kind: her.kind, tags: her.tags, demanding: true });
		expect(html).toMatch(/legendary-chip bare"><svg.*?<\/svg><\/span>/);
		const seen = html.replace(/<span class="visually-hidden">.*?<\/span>/g, "");
		expect(seen.match(/Legendary/g)).toHaveLength(1);
		const heard = html.replace(/<span aria-hidden="true">.*?<\/span>/g, "");
		expect(heard.match(/Legendary/g)).toHaveLength(1);
	});

	it("shows its note as text, whatever is written in it, and nothing where there is none", () => {
		expect(tile({ about: "<img src=x onerror=alert(1)> & more" })).toContain(
			'<span class="project-tile-about">&lt;img src=x onerror=alert(1)&gt; &amp; more</span>',
		);
		expect(tile({ about: "" })).not.toContain("project-tile-about");
	});

	it("keeps its word for a project with no tags", () => {
		expect(tile({ kind: "place" })).toMatch(/project-kind place">.*?<\/svg>Place</);
		expect(tile({})).not.toContain("project-kind");
	});
});

describe("the tags' window", () => {
	const editor = (more: object) =>
		renderToStaticMarkup(createElement(TagEditor, { tags: [], onChange: () => {}, ...more }));

	it("says which of Roswaal's own are on, and offers words used elsewhere", () => {
		const html = editor({ tags: ["Sketch", "City"], others: ["city", "Work"] });
		expect(html).toMatch(/aria-pressed="false"[^>]*><svg.*?<\/svg>Build</);
		expect(html).toMatch(/aria-pressed="true"[^>]*><svg.*?<\/svg>Sketch</);
		expect(html).toContain('aria-label="Take City off"');
		expect(html).toMatch(/On your other projects.*Work/);
		expect(html.match(/city/gi)).toHaveLength(3);
	});

	it("only says that there are sketches, and no more once it is tagged so", () => {
		expect(editor({ seen: ["Sketch"] })).toContain("if you want to tag Sketch");
		expect(editor({ seen: ["Sketch"] })).toMatch(/aria-pressed="false"[^>]*><svg.*?<\/svg>Sketch</);
		expect(editor({ seen: ["Sketch"], tags: ["Sketch"] })).not.toContain("if you want");
	});

	it("has Legendary to give, which shines only as it is given", () => {
		expect(editor({})).toMatch(/tag-chip legendary" aria-pressed="false"/);
		const html = editor({ tags: ["Legendary"] });
		expect(html).toMatch(/tag-chip legendary on" aria-pressed="true"/);
		// It is not among one's own words, nor offered as another project's.
		expect(html).not.toContain("Take Legendary off");
		expect(editor({ others: ["Legendary"] })).not.toContain("On your other projects");
		expect(addedTag(["City", "Build"], "LEGENDARY")).toMatchObject({
			tags: ["Build", "Legendary", "City"],
		});
	});

	it("adds a word once, and says why it does not", () => {
		expect(addedTag(["City"], " sketch ")).toEqual({
			tags: ["Sketch", "City"],
			said: "Added Sketch.",
		});
		expect(addedTag(["City"], "city")).toEqual({ said: "It has City already." });
		expect(addedTag([], "  ")).toEqual({ said: "" });
		const full = Array.from({ length: TAGS_MOST }, (_, i) => `t${i}`);
		expect(addedTag(full, "one more")).toEqual({
			said: `${TAGS_MOST} tags are the most a project can have.`,
		});
	});
});

describe("the window", () => {
	const html = renderToStaticMarkup(
		createElement(AboutWindow, {
			name: "haven",
			about: { tags: ["Build"], note: "Stopped at the bridge." },
			onSave: async () => ({ tags: [], note: "" }),
			onClose: () => {},
		}),
	);

	it("has one field for the note, named, and says that both go with the project", () => {
		const id = /<label class="project-note" for="([^"]+)">Note</.exec(html)?.[1];
		expect(html).toContain(`<textarea id="${id}"`);
		expect(html).toContain(">Stopped at the bridge.</textarea>");
		expect(html).toContain(`maxLength="${NOTE_LONGEST}"`);
		expect(html).toContain("Whoever you give it to can read them.");
	});
});

describe.each(DEMO_PROJECTS)("the $name example's tags", (demo) => {
	it("are such as a project can have, with Roswaal's own first", () => {
		expect(cleanTags(demo.tags)).toEqual(demo.tags);
		// A place says what was made in it.
		expect(MADE_TAGS.some((tag) => hasTag(demo.tags, tag))).toBe(demo.kind === "place");
		expect(shownTags(demo.kind, demo.tags).under.length).toBeGreaterThan(0);
	});
});
