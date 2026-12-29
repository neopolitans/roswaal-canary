/**
 * What the Stabiliser's list shows of each step: one short, slightly shaky
 * hand, two waves, a loop and a dot, and the line that comes of it at that
 * step, by the stabiliser itself (`core/sketches/steady.ts`). Nothing of it is
 * drawn by hand.
 *
 * It is as long as a hand would write it on a page, for the steps are in
 * pixels and in time, and is shown at about a third of that. Worked out when
 * the list is first opened, and kept.
 */

import { STEADY_MOST, Steady, type SteadyPlace } from "../../../../core/sketches/steady.js";

/** How large the hand's page is: what the picture of a row has room for. */
export const SHOWN_WIDE = 900;
export const SHOWN_HIGH = 86;
/** How long the hand takes over its line, and when its dot comes after, in milliseconds. */
const LONG = 2400;
const DOT_AT = LONG + 420;
/** How often it speaks, as a pen does. */
const EVERY = 8;
/** Where the dot is. */
const DOT = [868, 58] as const;

/** A line as it was written: where, when, and how far along it that is. */
export interface Written {
	path: string;
	places: readonly { x: number; y: number; t: number; far: number }[];
	long: number;
}
export interface StepShown {
	hand: Written;
	/** What is drawn. At 0 it is the hand's own. */
	line: Written;
	dot: { x: number; y: number; t: number };
	/** When all of it is there. */
	ends: number;
}

/** Where the hand is a share `s` of its way in: waves that turn into a loop, and shake throughout. */
function handAt(s: number): readonly [x: number, y: number] {
	const t = (s * LONG) / 1000;
	const turn = Math.PI * 2 * 1.25 * t;
	// Its middle is where it goes back over itself: about 1.7 s in.
	const loop = Math.exp(-(((t - 1.72) / 0.42) ** 2));
	const x = 24 + s * 790 - 74 * loop * Math.sin(turn);
	const y = 45 - (22 + 8 * loop) * Math.cos(turn) * Math.min(1, s * 9);
	const shake = (hz: number, from: number) => Math.sin(Math.PI * 2 * hz * t + from);
	return [
		x + 2.5 * shake(8.3, 0.4) + 1.5 * shake(12.1, 2),
		y + 4.2 * shake(7.4, 0) + 2.6 * shake(10.7, 1.3),
	];
}

const said = (v: number) => String(Math.round(v * 10) / 10);
function written(all: readonly SteadyPlace[]): Written {
	let far = 0;
	const places = all.map(({ at: [x, y], t }, i) => {
		if (i > 0) far += Math.hypot(x - all[i - 1].at[0], y - all[i - 1].at[1]);
		return { x, y, t, far };
	});
	return {
		places,
		long: far,
		path: `M${places.map(({ x, y }) => `${said(x)} ${said(y)}`).join("L")}`,
	};
}

let hand: Written | null = null;
const steps: StepShown[] = [];
/** The hand, and what is drawn of it at `level`. */
export function stepShown(level: number): StepShown {
	const kept = steps[level];
	if (kept) return kept;
	const told: SteadyPlace[] = Array.from({ length: LONG / EVERY + 1 }, (_, i) => ({
		at: handAt((i * EVERY) / LONG),
		t: i * EVERY,
	}));
	hand ??= written(told);
	let line = hand;
	if (level > 0) {
		const steady = new Steady(level);
		const all: SteadyPlace[] = [];
		for (const place of told) steady.hear(place, all);
		steady.lift(all);
		line = written(all);
	}
	const last = line.places[line.places.length - 1].t;
	// A dot stays what it is at every step, as in the tool.
	const dot = { x: DOT[0], y: DOT[1], t: Math.max(DOT_AT, last + 120) };
	const shown = { hand, line, dot, ends: dot.t + 260 };
	steps[level] = shown;
	return shown;
}

/** Where a line is at `t`, and how much of it is there by then. */
export function writtenBy({ places }: Written, t: number): { x: number; y: number; far: number } {
	let [from, to] = [0, places.length - 1];
	while (from < to) {
		const middle = (from + to + 1) >> 1;
		if (places[middle].t <= t) from = middle;
		else to = middle - 1;
	}
	const [a, b] = [places[from], places[Math.min(places.length - 1, from + 1)]];
	const s = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
	return {
		x: a.x + (b.x - a.x) * s,
		y: a.y + (b.y - a.y) * s,
		far: a.far + (b.far - a.far) * s,
	};
}

export const STEPS = Array.from({ length: STEADY_MOST + 1 }, (_, level) => level);
