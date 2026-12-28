/**
 * A line under way, as one side tells the other of it thirty times a second:
 * whole once, and after that by what came at its end, since a line grows there
 * and is long by the time it matters. Each telling is numbered, and names the
 * one it goes on from: one who missed that says nothing and waits for a whole
 * one, which comes every second.
 */

import type { LineUnderWay } from "./sketchTold.js";

/** What the last one had and this one has not: of each run, so much stays, and `runs` come after it. */
export interface HandGrown {
	on: number;
	kept: readonly number[];
	runs: readonly Float32Array[];
}
export type HandTold = { n: number } & (
	| { hand: LineUnderWay | null; grown?: undefined }
	| { grown: HandGrown; hand?: undefined }
);

const WHOLE_EVERY = 1000;
/** What is taken from another device: no line a hand draws is as long. */
export const MOST = { runs: 64, numbers: 400_000 } as const;

const headOf = ({ line, paper, air, strong }: LineUnderWay): string =>
	JSON.stringify([line, paper, air, strong]);
const alike = (a: Float32Array, b: Float32Array): number => {
	const most = Math.min(a.length, b.length);
	let n = 0;
	while (n < most && a[n] === b[n]) n++;
	return n;
};

/** The side that tells. */
export class HandTeller {
	private n = 0;
	private had: { head: string; runs: Float32Array[] } | null = null;
	private wholeAt = Number.NEGATIVE_INFINITY;

	constructor(private readonly now: () => number = () => Date.now()) {}

	/** The one told last, whole, for one who comes now: those who have it go on from the same. */
	again(hand: LineUnderWay | null): HandTold {
		if (!this.had) return this.next(hand);
		return { n: this.n, hand: hand && { ...hand, runs: this.had.runs } };
	}

	next(hand: LineUnderWay | null): HandTold {
		const n = ++this.n;
		const { had } = this;
		if (!hand) {
			this.had = null;
			return { n, hand };
		}
		const head = headOf(hand);
		// Copies: what a hand draws into may be written on.
		this.had = { head, runs: hand.runs.map((run) => run.slice()) };
		const all = hand.runs.reduce((sum, { length }) => sum + length, 0);
		const grows = had?.head === head && had.runs.length <= hand.runs.length;
		if (!had || !grows || this.now() - this.wholeAt >= WHOLE_EVERY || all < 90) {
			this.wholeAt = this.now();
			return { n, hand };
		}
		const kept = hand.runs.map((run, i) => (had.runs[i] ? alike(had.runs[i], run) : 0));
		return { n, grown: { on: n - 1, kept, runs: hand.runs.map((run, i) => run.slice(kept[i])) } };
	}
}

const isRun = (run: unknown): run is Float32Array => run instanceof Float32Array;

/** The side that hears. */
export class HandHearer {
	private n = 0;
	private had: LineUnderWay | null = null;

	/** The line as it is now; undefined where what was told goes on from another than was heard. */
	next(told: unknown): LineUnderWay | null | undefined {
		const { n, hand, grown } = (told ?? {}) as Partial<HandTold>;
		if (typeof n !== "number") return undefined;
		if (!grown) {
			this.n = n;
			this.had = hand ?? null;
			return this.had;
		}
		const { had } = this;
		const { on, kept, runs } = grown as Partial<HandGrown>;
		if (!had || on !== this.n || !Array.isArray(kept) || !Array.isArray(runs)) return undefined;
		if (runs.length !== kept.length || runs.length > MOST.runs || !runs.every(isRun))
			return undefined;
		if (!Array.isArray(had.runs) || !had.runs.every(isRun)) return undefined;
		const next: Float32Array[] = [];
		for (const [i, more] of (runs as Float32Array[]).entries()) {
			const before = (had.runs[i] ?? new Float32Array()).subarray(0, kept[i] as number);
			if (before.length + more.length > MOST.numbers) return undefined;
			const run = new Float32Array(before.length + more.length);
			run.set(before);
			run.set(more, before.length);
			next.push(run);
		}
		this.n = n;
		this.had = { ...had, runs: next };
		return this.had;
	}
}
