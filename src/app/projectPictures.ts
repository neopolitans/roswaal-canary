/**
 * A small picture of each project, for its tile in the projects panel: the
 * place or the graph that was in front the last time the panel was opened
 * over it. Kept in this browser, beside the recent list, and only for
 * projects still on it.
 */

import { nodeBounds } from "../core/nodeBox.js";
import type { Registry } from "../core/nodes/index.js";
import type { NodeScript } from "../core/schema.js";
import { pinnedProjects } from "./projectPins.js";

const KEY = "roswaal.projectPictures";
/** The example each project was started from, by its root, for a picture until it has its own. */
const EXAMPLES_KEY = "roswaal.projectExamples";
/** The most kept: the recent list's six, and the one open. */
const MOST = 7;
/** Longest a picture's data URL may be: what is past it is not worth the storage. */
const LONGEST = 60_000;
/** The most nodes drawn, and wires, in a picture 200 points wide. */
const MOST_NODES = 150;

export function projectPictures(): Record<string, string> {
	try {
		const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as unknown;
		if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
		return Object.fromEntries(
			Object.entries(raw).filter(
				(entry): entry is [string, string] =>
					typeof entry[1] === "string" && entry[1].startsWith("data:image/"),
			),
		);
	} catch {
		return {};
	}
}

/** The latest of them, to stand beside one more, and any that is pinned: that stays on the list. */
function latest(all: Record<string, string>): Record<string, string> {
	const pins = pinnedProjects();
	const others = Object.keys(all).filter((root) => !pins.includes(root));
	const given = new Set(others.slice(0, Math.max(0, others.length - (MOST - 1))));
	return Object.fromEntries(Object.entries(all).filter(([root]) => !given.has(root)));
}

/** Keeps `picture` for the project at `root`, the oldest given up past the most kept. */
export function keepPicture(root: string, picture: string): void {
	if (picture.length > LONGEST) return;
	try {
		const { [root]: _, ...others } = projectPictures();
		localStorage.setItem(KEY, JSON.stringify({ ...latest(others), [root]: picture }));
	} catch {
		// No room, or no storage: the tile says there is no picture.
	}
}

/** The examples projects were started from, by root: folder names in EXAMPLE_PICTURES. */
export function projectExamples(): Record<string, string> {
	try {
		const raw = JSON.parse(localStorage.getItem(EXAMPLES_KEY) ?? "{}") as unknown;
		if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
		return Object.fromEntries(
			Object.entries(raw).filter(
				(entry): entry is [string, string] => typeof entry[1] === "string",
			),
		);
	} catch {
		return {};
	}
}

/**
 * Each project's tile picture: its own, kept by keepPicture, or else the
 * picture of the example it was started from, given as `examplePictures`.
 */
export function tilePictures(examplePictures: Record<string, string[]>): Record<string, string> {
	const fromExamples = Object.entries(projectExamples()).flatMap(([root, dir]) => {
		const picture = examplePictures[dir]?.[0];
		return picture ? [[root, picture] as const] : [];
	});
	return { ...Object.fromEntries(fromExamples), ...projectPictures() };
}

/** Notes that the project at `root` was started from the example `dir`. */
export function startedFromExample(root: string, dir: string): void {
	try {
		const { [root]: _, ...others } = projectExamples();
		localStorage.setItem(EXAMPLES_KEY, JSON.stringify({ ...latest(others), [root]: dir }));
	} catch {
		// No storage: the tile has no picture until one is kept.
	}
}

/** The picture of a project found again in another folder goes with it. */
export function movePicture(from: string, to: string): void {
	const picture = projectPictures()[from];
	const example = projectExamples()[from];
	forgetPicture(from);
	if (picture !== undefined) keepPicture(to, picture);
	if (example !== undefined) startedFromExample(to, example);
}

/** Forgets the picture of the project at `root`, and the example it came from: another took its place. */
export function forgetPicture(root: string): void {
	try {
		const { [root]: _, ...pictures } = projectPictures();
		localStorage.setItem(KEY, JSON.stringify(pictures));
		const { [root]: __, ...examples } = projectExamples();
		localStorage.setItem(EXAMPLES_KEY, JSON.stringify(examples));
	} catch {
		// No storage: nothing was kept.
	}
}

/** A graph as a picture: its nodes as blocks where they stand, and the wires between them. */
export function graphPicture(
	script: NodeScript,
	graph: string | null,
	registry: Registry,
): string | null {
	const nodes = script.nodes.filter((node) => (node.graph ?? null) === graph).slice(0, MOST_NODES);
	if (nodes.length === 0) return null;
	const boxes = new Map(nodes.map((node) => [node.id, nodeBounds(node, registry)]));
	const all = [...boxes.values()];
	const left = Math.min(...all.map((b) => b.x));
	const top = Math.min(...all.map((b) => b.y));
	const wide = Math.max(...all.map((b) => b.x + b.w)) - left;
	const high = Math.max(...all.map((b) => b.y + b.h)) - top;
	// 4:3 around what is there, no closer than a few nodes across; a graph too
	// wide to make out at a tile's size shows its start.
	const w = Math.min(1400, Math.max(wide + 80, (high + 80) * (4 / 3), 640));
	const h = w * 0.75;
	const x = Math.max(left - 40, left + wide / 2 - w / 2) - Math.max(0, w - wide - 80) / 2;
	const y = high + 80 > h ? top - 40 : top + high / 2 - h / 2;
	const n = (v: number) => Math.round(v);
	const wires = script.links
		.slice(0, MOST_NODES * 2)
		.map(({ from, to }) => {
			const a = boxes.get(from.node);
			const b = boxes.get(to.node);
			if (!a || !b) return "";
			const [ax, ay, bx, by] = [a.x + a.w, a.y + a.h / 2, b.x, b.y + b.h / 2];
			const reach = Math.max(40, Math.abs(bx - ax) / 2);
			return `<path d="M${n(ax)} ${n(ay)}C${n(ax + reach)} ${n(ay)} ${n(bx - reach)} ${n(by)} ${n(bx)} ${n(by)}"/>`;
		})
		.join("");
	const blocks = all
		.map(
			(b) =>
				`<rect x="${n(b.x)}" y="${n(b.y)}" width="${n(b.w)}" height="${n(b.h)}" rx="10" fill="#2b3039" stroke="#5b6575" stroke-width="3"/>` +
				`<rect x="${n(b.x)}" y="${n(b.y)}" width="${n(b.w)}" height="${n(Math.min(24, b.h))}" rx="10" fill="#4a7fb0"/>`,
		)
		.join("");
	const svg =
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(x)} ${n(y)} ${n(w)} ${n(h)}">` +
		`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="#111318"/>` +
		`<g fill="none" stroke="#aab1bd" stroke-width="4">${wires}</g>${blocks}</svg>`;
	return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
