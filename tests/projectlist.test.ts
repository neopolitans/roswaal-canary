/**
 * The projects list by its tags: which tiles a filter leaves, what its menu
 * offers, and what a tile and the tags' window say to somebody who cannot see
 * a colour or a sign.
 */

import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { chipsShown, ProjectTile } from "../src/app/ProjectTile.jsx";
import { hasAll, PickedTags, tagCounts, toggled, wordsUsed } from "../src/app/projectFilter.jsx";
import { PINS_KEY, pinnedFirst, pinnedProjects, pinProject } from "../src/app/projectPins.js";
import { AboutWindow, addedTag, TagEditor } from "../src/app/projectTagEditor.jsx";
import { forget, recentProjects, remember } from "../src/app/recents.js";
import { DEMANDING, DEMO_PROJECTS } from "../src/core/demoProjects.js";
import { mixed } from "../src/core/oklab.js";
import { NOTE_LONGEST } from "../src/core/projectAbout.js";
import { cleanTags, hasTag, MADE_TAGS, TAGS_MOST, tileTags } from "../src/core/projectTags.js";
import { contrast } from "../src/core/theme.js";
import { BUILTIN_THEMES } from "../src/core/themeData.js";

const TILES = [
	["Build", "Sketch", "City", "Place"],
	["Build", "Place", "Water"],
	["Graphs", "city"],
	["Lune"],
];

describe("two rows of tags", () => {
	/** Chips of these widths, laid out as a row that wraps would. */
	const laid = (widths: number[], room: number) => {
		let [x, top] = [0, 0];
		return widths.map((w) => {
			if (x > 0 && x + w > room) [x, top] = [0, top + 27];
			const chip = { top, right: x + w };
			x += w + 5;
			return chip;
		});
	};

	it("show all there is room for, and leave some for the number of the others", () => {
		expect(chipsShown(laid([60, 60, 60], 160), 160)).toBe(3);
		expect(chipsShown(laid([88, 54, 60, 62], 158), 158)).toBe(4);
		// Three rows' worth: the last of the second gives its place to "+3".
		expect(chipsShown(laid([88, 54, 60, 62, 50, 70], 158), 158)).toBe(3);
		// Room beside the last one: nothing has to go for it.
		expect(chipsShown(laid([88, 54, 60, 140], 158), 158)).toBe(3);
		expect(chipsShown([], 158)).toBe(0);
	});
});

describe("pins", () => {
	beforeEach(() => {
		const held = new Map<string, string>();
		vi.stubGlobal("localStorage", {
			getItem: (key: string) => held.get(key) ?? null,
			setItem: (key: string, value: string) => void held.set(key, value),
			removeItem: (key: string) => void held.delete(key),
		});
	});
	afterEach(() => vi.unstubAllGlobals());

	it("put projects first in the order they were pinned, and leave the others as they stood", () => {
		for (const one of ["c", "a"]) pinProject(one, true);
		pinProject("c", true);
		expect(pinnedProjects()).toEqual(["a", "c"]);
		expect(pinnedFirst(["x", "c", "y", "a"], pinnedProjects(), (one) => one)).toEqual([
			"a",
			"c",
			"x",
			"y",
		]);
		pinProject("a", false);
		expect(pinnedFirst([null, "c"], pinnedProjects(), (one) => one)).toEqual(["c", null]);
	});

	it("keep a project on the list however many are opened after it, until it is let go of", () => {
		remember("/one");
		pinProject("/one", true);
		for (let i = 0; i < 9; i++) remember(`/p${i}`);
		expect(recentProjects()).toEqual(["/p8", "/p7", "/p6", "/p5", "/p4", "/p3", "/one"]);
		forget("/one");
		expect(pinnedProjects()).toEqual([]);
		expect(recentProjects()).not.toContain("/one");
	});

	it("are none where what is stored is no list", () => {
		localStorage.setItem(PINS_KEY, '{"a":1}');
		expect(pinnedProjects()).toEqual([]);
	});
});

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

	/** A tile's picture, and what stands under it. */
	const halves = (html: string) => html.split('class="project-tile-name"');

	it("says each tag in words under the name, beside its sign and its colour, and none on the picture", () => {
		const html = tile({
			kind: "place",
			tags: ["Legendary", "Build", "Sketch", "City"],
			counts: ["2 graphs"],
		});
		const [picture, under] = halves(html);
		expect(picture).not.toMatch(/project-kind|legendary|svg/);
		expect(under).toMatch(/legendary-chip"><svg[^>]*aria-hidden="true".*?<\/svg>Legendary</);
		expect(under).toMatch(/project-kind build"><svg[^>]*aria-hidden="true".*?<\/svg>Build</);
		expect(under).toMatch(/project-kind graphs">.*?<\/svg>2 graphs</);
		expect(under).toContain("<span>City</span>");
		// They are heard with the project's name, though they are not in its button.
		const id = /aria-describedby="([^"]+)"/.exec(html)?.[1];
		expect(html).toContain(`id="${id}" class="project-tags`);
	});

	it("has colours that can be read under the name in every theme", () => {
		const css = readFileSync(new URL("../src/app/theme.css", import.meta.url), "utf8");
		const colours = [...css.matchAll(/\t--tag: (#\w{6});/g)].map((m) => m[1]);
		expect(colours).toHaveLength(5);
		expect(css).toContain("color: color-mix(in srgb, var(--tag) 45%, var(--fg));");
		for (const { name, look, colors } of BUILTIN_THEMES)
			for (const colour of look ? [] : colours)
				expect(
					contrast(mixed(colors.text, colour, 0.45), colors.canvas),
					`${colour} in ${name}`,
				).toBeGreaterThan(4.5);
	});

	it("has the warning's sign alone on the picture, with its words to hear and as its tooltip", () => {
		const her = DEMO_PROJECTS.find((one) => one.dir === "aemoria")!;
		const [picture, under] = halves(tile({ kind: her.kind, tags: her.tags, demanding: true }));
		expect(picture).toContain(`class="demanding-chip bare" title="${DEMANDING.spoken}"`);
		const seen = picture
			.replace(/<span class="visually-hidden">.*?<\/span>/g, "")
			.replace(/<[^>]*>/g, "");
		expect(seen).not.toContain("Legendary");
		expect(under.match(/>Legendary</g)).toHaveLength(1);
	});

	it("can be pinned, where it is one's own", () => {
		const html = (on: boolean) => tile({ pin: { on, onToggle: () => {} } });
		expect(html(false)).toMatch(/project-pin" aria-pressed="false"[^>]*aria-label="Pin haven"/);
		expect(html(true)).toMatch(/project-pin on" aria-pressed="true" title="Unpin haven"/);
		expect(tile({})).not.toContain("project-pin");
	});

	it("shows its note as text, whatever is written in it, and nothing where there is none", () => {
		expect(tile({ about: "<img src=x onerror=alert(1)> & more" })).toContain(
			'<span class="project-tile-about">&lt;img src=x onerror=alert(1)&gt; &amp; more</span>',
		);
		expect(tile({ about: "" })).not.toContain("project-tile-about");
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
		expect(tileTags(demo.kind, demo.tags).length).toBeGreaterThan(1);
	});
});
