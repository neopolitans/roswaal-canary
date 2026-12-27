/**
 * What Roswaal holds in memory, by what it is for: the parts of the memory
 * bar (`src/extensions/placeEditor/MemoryUsage.tsx`), as the page and the host
 * each say their own. Nothing in a browser tells a page what it uses in all,
 * so each part is counted by whoever holds it, from sizes it knows: exact for
 * arrays of numbers and files, and from counts for what is made of objects,
 * by the bytes one of each took in a heap snapshot (27 Dec 2026, Chromium).
 */

/**
 * What is held outside the 3D view's textures and buffers, in the bar's order:
 * one that may be missing stands between two that hardly ever are, so that
 * their colours need telling apart from few others.
 */
export const HELD_PARTS = {
	place: "The Place",
	steps: "Undo Steps",
	graphs: "Graphs and Scripts",
	terrain: "Terrain",
	pictures: "Pictures and Models",
	drawings: "Sketches and Shapes",
	own: "Roswaal Itself",
} as const;
export type HeldPart = keyof typeof HELD_PARTS;

/** Bytes by part; a part with none left out. */
export type HeldMemory = Partial<Record<HeldPart, number>>;

/** `b` added to `a`. */
export function addHeld(a: HeldMemory, b: HeldMemory): HeldMemory {
	const out = { ...a };
	for (const part of Object.keys(b) as HeldPart[]) out[part] = (out[part] ?? 0) + (b[part] ?? 0);
	return out;
}

/** What a file is held as, by its name: for a project whose files are in memory. */
export function partOfFile(name: string): HeldPart {
	if (/\.rbx[lm]x?$/i.test(name)) return "place";
	if (/\.(png|jpe?g|webp|mesh|asset|bin)$/i.test(name)) return "pictures";
	return "graphs";
}

/**
 * A place as it is read: each instance, each of its properties, and the row,
 * the name and the numbers the tree and the 3D view's scene are made from.
 * Text and data in a property are counted by their length.
 */
export const INSTANCE_BYTES = 1500;
export const PROPERTY_BYTES = 40;

/** An open graph's node, with its pins, its wires and its place. */
export const NODE_BYTES = 1200;

/** What a letter of a step's JSON comes to in memory (`src/app/placeHistory.ts`). */
export const STEP_LETTER = 1.5;

/**
 * What a page's or a worker's own code takes once it runs, to a byte of it as
 * it was sent: its text, what the browser made of it, and the engine's and the
 * docs' data that is part of it.
 */
export const RUNNING = 6.5;
