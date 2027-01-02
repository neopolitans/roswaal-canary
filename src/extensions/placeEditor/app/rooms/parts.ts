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
import { askHand } from "../shapes/handAsks.js";
import { sizeSaid, type TallSize } from "../shapes/SizeNumber.jsx";
import type { RingMode } from "./ownRing.js";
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
	| {
			kind: "tools";
			tools: readonly Tool[] /** What they are, over them. */;
			title?: string;
			/** Of the tool in hand alone: they come and go, and nothing else makes way for that. */
			passing?: boolean;
	  }
	| {
			kind: "sizes";
			sizes: readonly TallSize[] /** What goes with them, under them. */;
			tool?: Tool;
	  }
	| { kind: "brushes"; tool: Tool; cards: readonly BrushCard[]; liked: boolean }
	| { kind: "colours"; tool: Tool; last: readonly Dye[] }
	| { kind: "layers"; tool: Tool; rows: readonly LayerRow[] };
type Of<K extends Block["kind"]> = Omit<Extract<Block, { kind: K }>, "kind">;

export interface ModeParts {
	mode: Extract<RingMode, "sculpt" | "sketch">;
	/** What a press in the scene does: one of them is in hand. */
	tools: readonly Tool[];
	/** What is drawn on, where that is chosen. */
	on: readonly Tool[];
	/** Of the tool in hand alone: what the rubber takes, how Edit moves. */
	now: readonly Tool[];
	/** How a line lies on what is there. */
	lies: readonly Tool[];
	/** What else opens a panel of the mode's. */
	panels: readonly Tool[];
	sizes: readonly TallSize[];
	/** How far what is drawn comes after the hand: under the sizes. */
	steady?: Tool;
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
	/** The ring's first seven by their ids, the first straight up, the same in every room; `size` is the first of `sizes`. The eighth is More. */
	ring: readonly string[];
	/** Table's few; the colour is beside them. One of them may do more there than elsewhere. */
	near: readonly Tool[];
}

/** Every tool there is, each once. */
export function everyTool(parts: ModeParts): Tool[] {
	const { tools, on, now, lies, panels, steps, done, view, card } = parts;
	const { steady, brushes, colours, layers } = parts;
	const own = [{ tool: steady }, brushes, colours, layers];
	const opens = own.flatMap((one) => (one?.tool ? [one.tool] : []));
	const all = [...tools, ...on, ...now, ...lies, ...panels, ...opens, ...steps, ...view, ...card];
	return done ? [...all, done] : all;
}

export interface Arranged {
	/** Over the touch stick of the hand that rests, box by box, in the same place in every room; empty where there are no sticks. */
	thumb: readonly (readonly Block[])[];
	/** The way out, for as long as work waits, where it stands by itself. */
	done: Tool | null;
	/**
	 * From the top down at the side of the hand that rests, box by box. The one
	 * that draws lies over its own side, where the camera alone is.
	 */
	tools: readonly (readonly Block[])[];
	/** Beside those: what the tool in hand has of its own, where that is much. */
	beside: readonly (readonly Block[])[];
	/** In a row at the top, over the ball. */
	near: readonly (readonly Block[])[];
	/** Along the foot. */
	shelf: readonly Block[];
	/** Under the ball. */
	view: readonly Tool[];
	/** Behind the ball's dots, besides the mode's own there. */
	card: readonly Tool[];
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

const tools = (of: readonly (Tool | null | undefined)[], title?: string): Block[] => {
	const there = of.filter((one): one is Tool => !!one);
	return there.length > 0 ? [{ kind: "tools", tools: there, title }] : [];
};
const boxes = (all: readonly (readonly Block[])[]) => all.filter((box) => box.length > 0);

/** What of a block is in sight as a tool of its own. */
export const toolsIn = (blocks: readonly Block[]): Tool[] =>
	blocks.flatMap((block) =>
		block.kind === "tools" ? [...block.tools] : block.tool ? [block.tool] : [],
	);

/** Every tool in rings: what the hand wants most in the first, and then the steps, and all the rest. */
export function ringsOf(parts: ModeParts): Tool[][] {
	const [size] = parts.sizes;
	const bySize: Tool[] =
		size && size.value !== null
			? [
					{
						id: "size",
						icon: size.icon,
						face: sizeSaid(size, size.value),
						tells: true,
						label: size.label,
						title: "It follows the hand, to the right for more",
						disabled: size.disabled,
						run: () => askHand({ what: "size" }),
					},
				]
			: [];
	const all = [
		...new Map([...parts.steps, ...everyTool(parts)].map((one) => [one.id, one])).values(),
	];
	const first = parts.ring.flatMap((id) => [...bySize, ...all].find((one) => one.id === id) ?? []);
	return [first, all.filter((one) => !first.includes(one))];
}

/** What is about the place and not the pen: Desk has it by the view, clear of the tools. */
const ABOUT = ["datamodel"];

/** `ringTool`: none where the ring is turned off. `finders`: the other ways to every tool, which Desk alone has room for. */
export function arrange(
	room: Room,
	parts: ModeParts,
	ringTool: Tool | null,
	finders: readonly Tool[] = [],
): Arranged {
	const { on, now, lies, panels, done, steps, view, near } = parts;
	const rings = ringsOf(parts);
	const sizes: Block[] =
		parts.sizes.length > 0 ? [{ kind: "sizes", sizes: parts.sizes, tool: parts.steady }] : [];
	const brushes: Block[] = parts.brushes ? [{ kind: "brushes", ...parts.brushes }] : [];
	const colours: Block[] = parts.colours ? [{ kind: "colours", ...parts.colours }] : [];
	const layers: Block[] = parts.layers ? [{ kind: "layers", ...parts.layers }] : [];
	const none = { tools: [], beside: [], near: [], shelf: [], thumb: [], card: [], done: null };
	// Where a brush is in hand it leads, and stays where it was as another tool is taken up.
	const [lead, trail] = parts.brushes || parts.on.length > 0 ? [[], tools(now)] : [tools(now), []];
	if (room === "scene")
		return {
			...none,
			view,
			ring: rings,
			shelf: [
				...tools(parts.tools),
				...sizes,
				...lead,
				...brushes,
				...tools(on),
				...layers,
				...colours,
				...trail,
				...tools([...lies, ...panels, ringTool]),
				...tools([...steps, done]),
			],
		};
	const isMuch = now.length > 2;
	if (room === "desk")
		return {
			...none,
			view: [
				...view,
				...(parts.layers ? [parts.layers.tool] : []),
				...panels.filter(({ id }) => ABOUT.includes(id)),
			],
			ring: rings,
			// More than a pair would push the names off all the others.
			beside: boxes([isMuch ? tools(now) : lead]),
			tools: boxes([
				tools(parts.tools),
				// What a line is made with, together: the brush, how it lies, and its colour.
				brushes,
				tools(lies),
				colours,
				sizes,
				tools(on, "Draw On"),
				isMuch ? [] : trail,
				tools([...panels.filter(({ id }) => !ABOUT.includes(id)), ringTool, ...finders]),
				tools([...steps, done]),
			]),
		};
	return {
		...none,
		tools: boxes([sizes, [...tools(steps), ...tools([ringTool, done])]]),
		near: boxes([
			[...tools(near), ...colours.map((one) => ({ ...one, last: [] }) as Block)],
			tools(now),
		]),
		view: [],
		ring: rings,
	};
}

/**
 * The same on a tablet, between the touch sticks. All that the hands want is
 * at the side of the one that rests: its thumb has the sizes, and under them
 * the four that are in every room. What the tool in hand has of its own is at
 * the foot, between the sticks, and the drawing hand's side has the view alone.
 * `plaza`: none where that is turned off.
 */
export function arrangeTouch(
	room: Room,
	parts: ModeParts,
	ringTool: Tool | null,
	plaza: Tool | null,
): Arranged {
	const { on, now, lies, panels, done, steps, view, near } = parts;
	const sizes: Block[] =
		parts.sizes.length > 0 ? [{ kind: "sizes", sizes: parts.sizes, tool: parts.steady }] : [];
	const brushes: Block[] = parts.brushes ? [{ kind: "brushes", ...parts.brushes }] : [];
	const colours: Block[] = parts.colours ? [{ kind: "colours", ...parts.colours }] : [];
	const four = tools([plaza, ringTool, ...steps]);
	const pens = panels.filter(({ id }) => !ABOUT.includes(id));
	// Under the ball are Focus, Fit All and Square on alone, and the dots, whose card has the rest first.
	const under = view.filter(({ id }) => id === "square");
	const about = [
		...view.filter((one) => !under.includes(one)),
		...(parts.layers ? [parts.layers.tool] : []),
		...panels.filter(({ id }) => ABOUT.includes(id)),
	];
	const all = {
		...{ beside: [], near: [], ring: ringsOf(parts), done },
		view: under,
		shelf: tools(now),
		thumb: boxes([sizes, four]),
		card: [...about, ...pens],
	};
	if (room === "desk")
		return {
			...all,
			// With nothing said of the next line, the pen has no box of its own either.
			tools: boxes([
				tools(parts.tools),
				brushes,
				on.length + lies.length > 0 ? tools([...on, ...lies, ...pens]) : [],
			]),
			card: on.length + lies.length > 0 ? about : [...about, ...pens],
			thumb: boxes([[...colours, ...sizes], four]),
		};
	if (room === "table")
		return {
			...all,
			tools: [[...tools(near), ...colours.map((one) => ({ ...one, last: [] }) as Block)]],
			view: [],
			card: [...about.filter((one) => !near.some(({ id }) => id === one.id)), ...pens],
		};
	// With so much to do to a line, how the next one is drawn can wait: it is in the ring.
	const edits = now.length > 2;
	return {
		...all,
		tools: [],
		shelf: [
			...tools(parts.tools),
			...colours,
			...tools(now).map((one) => ({ ...one, passing: true }) as Block),
			...brushes,
			...(edits ? [] : [...tools(on), ...tools(lies)]),
		],
	};
}

/** A phone on its side: the tools and the steps on its two rails, and the rest along the foot between them. */
export function arrangeRails(parts: ModeParts, ringTool: Tool) {
	const { shelf, ring } = arrange("scene", parts, ringTool);
	// The shelf there has one line: what is seldom wanted is in the card.
	const inCard = [...parts.view, ...parts.panels, ringTool, ...parts.card];
	const onRails = new Set([...parts.tools, ...parts.steps, ...inCard].map(({ id }) => id));
	return {
		ring,
		shelf: shelf.flatMap((block): Block[] => {
			if (block.kind === "tools") return tools(block.tools.filter(({ id }) => !onRails.has(id)));
			if (block.kind === "brushes") return [{ ...block, cards: [] }];
			if (block.kind === "colours") return [{ ...block, last: block.last.slice(0, 3) }];
			return [block.kind === "layers" ? { ...block, rows: [] } : block];
		}),
		/** In the card of the view, as there is no box under a ball. */
		card: inCard,
	};
}

/** Every tool a room has, wherever: for its test, and to be sure that none is lost. */
export function toolsOf({
	tools: side,
	beside,
	near,
	shelf,
	view,
	ring,
	thumb,
	card,
	done,
}: Arranged): string[] {
	const blocks = [...side.flat(), ...beside.flat(), ...near.flat(), ...shelf, ...thumb.flat()];
	const all = [...toolsIn(blocks), ...view, ...card, ...ring.flat(), ...(done ? [done] : [])];
	return [...new Set(all.map(({ id }) => id))];
}
