/**
 * Terrain as a line has met it: flat round each place that was on it, and felt
 * for as anything else is. A line is laid by hundreds of rays, which the land
 * itself is too much to be asked for each.
 */

import type { Ground } from "../../../../core/flow/drape.js";
import type { Vec } from "../../../../core/flow/recipe.js";
import { add, dot, length, sub } from "./strokes.js";

/** A cube by its place among them. Two may have one name: that costs a look and no more. */
const named = (i: number, j: number, k: number) =>
	Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(k, 83492791);

export class Patches {
	/** Each place on it once, as it was met. */
	private readonly places: { p: Vec; n: Vec }[] = [];
	/** Those places, in every cube that one speaks for some of. */
	private readonly met = new Map<number, { p: Vec; n: Vec }[]>();
	private round: number | null = null;

	/** `wide`: how far round it a place speaks for, studs: as it is when the first is met. */
	constructor(private readonly own: () => number) {}

	private get wide(): number {
		this.round ??= this.own();
		return this.round;
	}

	readonly ground: Ground = (from, way, far) => {
		const { met } = this;
		if (met.size === 0) return null;
		const { wide } = this;
		let best: ReturnType<Ground> = null;
		let least = far;
		const ask = ({ p, n }: { p: Vec; n: Vec }) => {
			const down = dot(way, n);
			if (down > -0.05) return;
			const t = dot(sub(p, from), n) / down;
			if (t < 0 || t > least) return;
			const at = add(from, way, t);
			if (length(sub(at, p)) > wide) return;
			least = t;
			best = { p: at, n };
		};
		// Only the cubes the ray goes through: the box round a long one that slants has millions.
		const each = wide * 2;
		const cube = from.map((v) => Math.floor(v / each));
		const step = way.map(Math.sign);
		const next = way.map((w, q) =>
			w ? ((cube[q] + (w > 0 ? 1 : 0)) * each - from[q]) / w : Number.POSITIVE_INFINITY,
		);
		const on = way.map((w) => (w ? each / Math.abs(w) : Number.POSITIVE_INFINITY));
		const { places } = this;
		// A thin line's are so small that all the places are fewer.
		if ((far / each) * 2 > places.length) {
			for (const place of places) ask(place);
			return best;
		}
		for (let t = 0; t <= least; ) {
			for (const place of met.get(named(cube[0], cube[1], cube[2])) ?? []) ask(place);
			const q = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : next[1] < next[2] ? 1 : 2;
			t = next[q];
			cube[q] += step[q];
			next[q] += on[q];
		}
		return best;
	};

	meet(p: Vec, n: Vec): void {
		const { wide, met } = this;
		const place = { p, n };
		this.places.push(place);
		// Every cube, twice as wide as a place speaks for, that this one reaches into.
		const low = p.map((v) => Math.floor((v - wide) / (wide * 2)));
		const high = p.map((v) => Math.floor((v + wide) / (wide * 2)));
		for (let i = low[0]; i <= high[0]; i++)
			for (let j = low[1]; j <= high[1]; j++)
				for (let k = low[2]; k <= high[2]; k++) {
					const key = named(i, j, k);
					const there = met.get(key);
					if (there) there.push(place);
					else met.set(key, [place]);
				}
	}
}
