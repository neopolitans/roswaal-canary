/**
 * The example projects, for the projects panel and the start page.
 *
 * ## Why a declared list and not a directory scan
 *
 * `examples/` also holds working material — `m103` is a survey of a Roblox
 * model, with a place file and notes, and its tank draws as boxes until its
 * meshes are downloaded with a sign-in. What is an example is a decision, so
 * it is written down. One rule for those with a place: it draws in full
 * without signing in to Roblox, so every device can open it.
 *
 * ## Where they actually are
 *
 * `dir` is the folder under `examples/`, and nothing here resolves it. The
 * daemon has them on disk beside itself; the website serves each as a zip,
 * fetched when it is opened (`scripts/lib/exampleZips.mjs`); the published
 * documentation has neither and offers the web app instead.
 */

import type { ProjectKind } from "./projectKind.js";
import type { ProjectTag } from "./projectTags.js";
import type { Target } from "./schema.js";

export interface DemoProject {
	/** Stable, and the folder name under `examples/`. */
	dir: string;
	/** What it is called in the panel. */
	name: string;
	/** What it is, in a sentence or two, on its own sheet. */
	what: string;
	/** Which runtime it compiles for. */
	target: Target;
	/** What Roswaal sees in it: a place, graphs, or Lune scripts. */
	kind: ProjectKind;
	/**
	 * What was made in it, Roswaal's own tags first ("Build", "Sculpt",
	 * "Sketch": they are on its picture), then what else is in it, most
	 * telling first: under the name there is room for about three.
	 */
	tags: ProjectTag[];
	/** Roughly how much is in it, so a card can say without being opened. */
	graphs: number;
	/** What the website downloads for it, where that is worth saying. */
	size?: string;
	/** How much detail a technical demo draws, in two words, so that results from one are not taken for another's. */
	detail?: string;
	/** Its place, opened in 3D with it. */
	place?: string;
	/** Its first graph, opened with it. */
	graph?: string;
	/**
	 * Set on an example that asks for strong hardware: what to know before
	 * opening it, in a sentence or two. Its tile then wears a warning, its
	 * sheet says this, and a touch screen is asked again before it opens.
	 * What the hardware is cannot be known, so nothing is refused.
	 */
	demanding?: string;
	/** Whose work it is, where it has a licence of its own and not Roswaal's 0BSD. Its folder holds the licence. */
	credit?: ExampleCredit;
}

/** Said on an example's sheet; the licence is a link. */
export interface ExampleCredit {
	by: string;
	licence: string;
	url: string;
}

/** What two made together: anybody may do anything with it, and the credit stands. */
const MADE_TOGETHER: ExampleCredit = {
	by: "MayLizbeth and Claude",
	licence: "CC BY 4.0",
	url: "https://creativecommons.org/licenses/by/4.0/",
};

/** The warning on a demanding example's tile: its words, what is read aloud, and its sign on a 16 by 16 box. */
export const DEMANDING = {
	label: "Legendary Detail",
	spoken: "Legendary Detail: designed for enthusiast workstations",
	sign:
		"M8 1.4c.4 0 .7.2.9.5l6 10.4c.4.7-.1 1.6-.9 1.6H2c-.8 0-1.3-.9-.9-1.6l6-10.4c.2-.3.5-.5.9-.5Z" +
		"M7.1 5.4h1.8l-.3 4.3H7.4ZM8 10.5a1 1 0 1 1 0 2 1 1 0 0 1 0-2Z",
} as const;

export const DEMO_PROJECTS: DemoProject[] = [
	{
		dir: "quiet-shrine",
		name: "Quiet Shrine",
		what: "A shrine on tall stilts in a mountain lake. Look around it, add rain, or turn it into an oil painting.",
		target: "roblox",
		kind: "place",
		tags: ["Build", "Terrain", "Water", "Effects"],
		graphs: 0,
		size: "4 MB",
		detail: "Low detail",
		place: "place.rbxl",
		credit: MADE_TOGETHER,
	},
	{
		dir: "aemoria-low",
		name: "Aemoria (Low Detail)",
		what: "She stands in the sea with water in her hands. Walk up to her and look around.",
		target: "roblox",
		kind: "place",
		tags: ["Build", "Sculpt", "Water"],
		graphs: 0,
		size: "2 MB",
		detail: "Low detail",
		place: "place.rbxl",
		credit: MADE_TOGETHER,
	},
	{
		dir: "aemoria",
		name: "Aemoria",
		what: "Aemoria, the Goddess of Divine Water, in all her detail.",
		target: "roblox",
		kind: "place",
		tags: ["Build", "Sculpt", "Legendary", "Water"],
		graphs: 0,
		size: "9 MB",
		place: "place.rbxl",
		demanding:
			"Designed for enthusiast workstations. Devices running an M2 processor or later can run it at 60 Hz, but not smoothly, and weaker devices may slow harshly or close the page. There is a lighter Aemoria for them.",
		credit: MADE_TOGETHER,
	},
	{
		dir: "cliffside-haven-sketches",
		name: "Cliffside Haven Sketches",
		what: "A city with its sketches still in it: May's in many colours, Claude's in orange. Read the notes, hide a layer, or draw on.",
		target: "roblox",
		kind: "place",
		tags: ["Build", "Sketch", "Terrain"],
		graphs: 0,
		size: "7 MB",
		place: "place.rbxl",
		credit: MADE_TOGETHER,
	},
	{
		dir: "demo",
		name: "First graph",
		what: "Greets each player who joins: a script and a module as graphs, a node map, and two node packs.",
		target: "roblox",
		kind: "graphs",
		tags: ["Roblox", "2 graphs", "Node packs"],
		graphs: 2,
		graph: ".roswaal/scripts/ServerScriptService/Source/Main.nodescript",
	},
	{
		dir: "lune-demo",
		name: "Lune scripts",
		what: "Read a file, fetch JSON, walk a directory, take an argument. Running them needs Lune on a computer.",
		target: "lune",
		kind: "lune",
		tags: ["4 graphs", "Files", "Web"],
		graphs: 4,
		graph: ".roswaal/scripts/fetch-json.nodescript",
	},
];

/** What a technical demo's sheet calls it, whole: "Low detail technical demo". */
export const detailSaid = (detail: string): string => `${detail} technical demo`;

/** The demo for a runtime, where there is one. */
export function demoFor(target: Target): DemoProject | undefined {
	return DEMO_PROJECTS.find((one) => one.target === target);
}
