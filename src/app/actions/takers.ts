/**
 * What takes a thing by its name, for whoever shows them all and does none of
 * it: a graph takes a node, the 3D view what it is to show. Each says so for
 * as long as it is there.
 */

export interface Takers {
	/** Adds the node `id` to the graph in front, and says whether that has such a node. */
	node: { can(id: string): boolean; take(id: string): void };
	/** Shows the place as one of the Rendering panel's views. */
	shows: { now(): string; can(id: string): boolean; take(id: string): void };
	/** Brings one of the project's Roswaal effects out, put in the place first where there is none, as its preset. */
	preset: { take(className: string, preset: string): void };
}
const now: { [K in keyof Takers]?: Takers[K] } = {};

export const takerOf = <K extends keyof Takers>(kind: K): Takers[K] | null =>
	(now[kind] as Takers[K] | undefined) ?? null;

/** `taker` from now on, until what this answers is called. */
export function setTaker<K extends keyof Takers>(kind: K, taker: Takers[K]): () => void {
	(now as Record<string, unknown>)[kind] = taker;
	return () => {
		if (takerOf(kind) === taker) delete now[kind];
	};
}

/** A preset chosen for an effect that Properties has still to bring out. */
let waiting: { className: string; preset: string; until: number } | null = null;
export function askPreset(className: string, preset: string): void {
	waiting = { className, preset, until: Date.now() + 8000 };
	for (const hear of heard) hear();
}
/** The one that waits for `className`, once. */
export function presetAsked(className: string): string | null {
	if (!waiting || waiting.className !== className || Date.now() > waiting.until) return null;
	const { preset } = waiting;
	waiting = null;
	return preset;
}
const heard = new Set<() => void>();
export function onPresetAsked(hear: () => void): () => void {
	heard.add(hear);
	return () => heard.delete(hear);
}
