/**
 * What a mode has to draw with, once, and where each room puts it.
 *
 * A mode says its tools here (`SculptBar.tsx`, `SketchBar.tsx`) and nowhere
 * else: a tool added to `ModeParts` is in Desk, in Scene and in Table by that
 * alone. `arrange` is the only place that knows the rooms apart, and what it
 * finds no place for in sight is in the ring at the hand.
 */

import type { ReactNode } from "react";
import type { Room } from "../../../../app/drawRoom.js";
import type { TallSize } from "../shapes/SizeNumber.jsx";
import type { Tool } from "./Tool.jsx";

/** A brush as a picture, one press away. */
export interface BrushCard {
	id: string;
	name: string;
	picture: ReactNode;
	on: boolean;
	take: () => void;
}
/** A colour used before. */
export interface Dye {
	key: string;
	paint: string;
	take: () => void;
}
/** A layer to draw on. */
export interface LayerRow {
	id: string;
	name: string;
	on: boolean;
	take: () => void;
}

/** What stands together. Each opens what there is of it by its `tool`. */
export type Block =
	| { kind: "tools"; tools: readonly Tool[] }
	| { kind: "sizes"; sizes: readonly TallSize[] }
	| { kind: "brushes"; tool: Tool; cards: readonly BrushCard[]; liked: boolean }
	| { kind: "colours"; tool: Tool; last: readonly Dye[] }
	| { kind: "layers"; tool: Tool; rows: readonly LayerRow[] };
type Of<K extends Block["kind"]> = Omit<Extract<Block, { kind: K }>, "kind">;

export interface ModeParts {
	/** What a press in the scene does: one of them is in hand. */
	tools: readonly Tool[];
	/** What is drawn on, where that is chosen. The first is a tool to a hand, and stands with those. */
	on: readonly Tool[];
	/** Of the tool in hand alone: what the rubber takes, how Edit moves. */
	now: readonly Tool[];
	/** How a line lies on what is there. */
	lies: readonly Tool[];
	sizes: readonly TallSize[];
	brushes?: Of<"brushes">;
	colours?: Of<"colours">;
	layers?: Of<"layers">;
	steps: readonly Tool[];
	/** The way out, while work waits. */
	done: Tool | null;
	/** Of the view, under its ball. */
	view: readonly Tool[];
	/** Of the view as well, and seldom wanted: in its card, in every room. */
	card: readonly Tool[];
	/** The ring's eight by their ids, the first straight up, the same in every room. */
	ring: readonly string[];
	/** Table's few; the colour is beside them. One of them may do more there than elsewhere. */
	near: readonly Tool[];
}

/** Every tool there is, each once. */
export function everyTool(parts: ModeParts): Tool[] {
	const { tools, on, now, lies, brushes, colours, layers, steps, done, view, card } = parts;
	const opens = [brushes, colours, layers].flatMap((one) => (one ? [one.tool] : []));
	const all = [...tools, ...on, ...now, ...lies, ...opens, ...steps, ...view, ...card];
	return done ? [...all, done] : all;
}

export interface Arranged {
	/** From the top down at the side of the hand that rests, box by box. */
	tools: readonly (readonly Block[])[];
	/** And at the side of the one that draws. */
	hand: readonly (readonly Block[])[];
	/** In a row at the top, over the ball. */
	near: readonly (readonly Block[])[];
	/** Along the foot. */
	shelf: readonly Block[];
	/** Under the ball. */
	view: readonly Tool[];
	/** The ring, and those that open from its last part: eight at the most in each. */
	ring: readonly (readonly Tool[])[];
}

/** The ring's parts. */
const EIGHT = 8;

/** `all` in rings of eight: the last part of one that is not the last opens the next, and is not among them. */
export function inRings(all: readonly Tool[]): Tool[][] {
	if (all.length <= EIGHT) return [[...all]];
	return [all.slice(0, EIGHT - 1), ...inRings(all.slice(EIGHT - 1))];
}

const tools = (of: readonly (Tool | null | undefined)[]): Block[] => {
	const there = of.filter((one): one is Tool => !!one);
	return there.length > 0 ? [{ kind: "tools", tools: there }] : [];
};
const boxes = (all: readonly (readonly Block[])[]) => all.filter((box) => box.length > 0);

/** What of a block is in sight as a tool of its own. */
export const toolsIn = (blocks: readonly Block[]): Tool[] =>
	blocks.flatMap((block) =>
		block.kind === "tools" ? [...block.tools] : block.kind === "sizes" ? [] : [block.tool],
	);

/** Opens the ring for a hand with no key and no pen's button to do it by. */
export type RingTool = Tool;

export function arrange(room: Room, parts: ModeParts, ringTool: RingTool): Arranged {
	const { on, now, lies, done, steps, view, ring, near } = parts;
	const all = everyTool(parts);
	const byId = (ids: readonly string[]) =>
		ids.flatMap((id) => all.find((one) => one.id === id) ?? []);
	const sizes: Block[] = parts.sizes.length > 0 ? [{ kind: "sizes", sizes: parts.sizes }] : [];
	const brushes: Block[] = parts.brushes ? [{ kind: "brushes", ...parts.brushes }] : [];
	const colours: Block[] = parts.colours ? [{ kind: "colours", ...parts.colours }] : [];
	const layers: Block[] = parts.layers ? [{ kind: "layers", ...parts.layers }] : [];
	const none = { tools: [], hand: [], near: [], shelf: [] };
	// Where a brush is in hand it leads, and stays where it was as another tool is taken up.
	const [lead, trail] = parts.brushes || parts.on.length > 0 ? [[], tools(now)] : [tools(now), []];
	if (room === "scene")
		return {
			...none,
			view,
			ring: [byId(ring)],
			shelf: [
				...tools(parts.tools),
				...sizes,
				...lead,
				...brushes,
				...tools(on),
				...layers,
				...colours,
				...trail,
				...tools([...lies, ...steps, done]),
			],
		};
	if (room === "desk") {
		const [first, ...rest] = on;
		return {
			...none,
			view,
			ring: [byId(ring)],
			tools: boxes([[...tools(parts.tools), ...tools([first])], sizes, tools(steps)]),
			hand: boxes([
				[
					...lead,
					...brushes,
					...colours,
					...tools(rest),
					...tools(lies),
					...layers,
					...trail,
					...tools([done]),
				],
			]),
		};
	}
	const seen = [...near, ...now, ...steps, ...(done ? [done] : [])];
	const inSight = new Set([...seen, ...toolsIn(colours), ...parts.card].map(({ id }) => id));
	const eight = byId(ring);
	const others = all.filter(({ id }) => !inSight.has(id) && !ring.includes(id));
	return {
		...none,
		tools: boxes([sizes, [...tools(steps), ...tools([ringTool, done])]]),
		near: boxes([
			[...tools(near), ...colours.map((one) => ({ ...one, last: [] }) as Block)],
			tools(now),
		]),
		view: [],
		ring: inRings([...eight, ...others]),
	};
}

/** A phone on its side: the tools and the steps on its two rails, and the rest along the foot between them. */
export function arrangeRails(parts: ModeParts) {
	const { shelf, ring } = arrange("scene", parts, parts.tools[0]);
	const onRails = new Set([...parts.tools, ...parts.steps].map(({ id }) => id));
	return {
		ring,
		shelf: shelf.flatMap((block): Block[] => {
			if (block.kind === "tools") return tools(block.tools.filter(({ id }) => !onRails.has(id)));
			if (block.kind === "brushes") return [{ ...block, cards: [] }];
			if (block.kind === "colours") return [{ ...block, last: block.last.slice(0, 3) }];
			return [block.kind === "layers" ? { ...block, rows: [] } : block];
		}),
		/** In the card of the view, as there is no box under a ball. */
		card: [...parts.view, ...parts.card],
	};
}

/** Every tool a room has, wherever: for its test, and to be sure that none is lost. */
export function toolsOf({ tools: side, hand, near, shelf, view, ring }: Arranged): string[] {
	const blocks = [...side.flat(), ...hand.flat(), ...near.flat(), ...shelf];
	return [...new Set([...toolsIn(blocks), ...view, ...ring.flat()].map(({ id }) => id))];
}
