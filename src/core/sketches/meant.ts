/**
 * What a closed line, or an open ring, was meant as, and on which flat. A square on the page is
 * a trapezoid on a wall that is seen from above, and a circle is an ellipse on
 * one seen from the side: where neither is what a hand would draw, the flat is
 * not the one meant. So each flat that may be is tried, and the one taken on
 * which the shape is the most regular and still looks as it was drawn.
 */

import { type Meant, tidyShape } from "../flow/tidy/find.js";
import { offRun, type Spot } from "../flow/tidy/plane.js";
import { type CleanShape, isClosed, traceClean } from "../flow/tidy/shapes.js";

/** A flat a line may lie on, by how the page is seen on it. */
export interface HandFlat {
	/** Where a point of the page is on it; null for one that is nowhere on it. */
	under(x: number, y: number): Spot | null;
	/** And where a place on it is on the page. */
	page(p: Spot): Spot;
	/** What speaks against it before anything is drawn, as a shape's score has it. */
	said: number;
}

export interface MeantOn<F extends HandFlat> {
	flat: F;
	best: Meant;
	also: Meant[];
}

/** How far off a clean shape may be from the hand's line on the page, of its size: with nothing said, and at all. */
const LOOKS = { free: 0.02, mean: 0.045, most: 0.14 };

/** How far off `shape` looks from `hand`, all in shares of `size`: on the whole, and at the worst. */
function looks(shape: CleanShape, flat: HandFlat, hand: readonly Spot[], size: number) {
	const clean = traceClean(shape, 0, 96).map(({ p }) => flat.page(p));
	const run = isClosed(shape) ? [...hand, hand[0]] : hand;
	let sum = 0;
	let most = 0;
	const take = (d: number) => {
		sum += d * d;
		most = Math.max(most, d);
	};
	for (const p of hand) take(offRun(p, clean));
	for (const p of clean) take(offRun(p, run));
	return {
		mean: Math.sqrt(sum / (hand.length + clean.length)) / size,
		most: most / size,
	};
}

/** `hand` in fewer places, those kept no nearer than `apart`: what is asked of each flat. */
function fewer(hand: readonly Spot[], apart: number): Spot[] {
	const out = [hand[0]];
	for (const p of hand) {
		const last = out[out.length - 1];
		if (Math.hypot(p[0] - last[0], p[1] - last[1]) >= apart) out.push(p);
	}
	return out;
}

/** The clean shape a `hand`, places of the page, was meant as, on the one of `flats` that suits it; null for none that looks like it. `closed`: whether it is closed, as it was drawn. */
export function meantAs<F extends HandFlat>(
	hand: readonly Spot[],
	flats: readonly F[],
	closed = true,
): MeantOn<F> | null {
	const xs = hand.map((p) => p[0]);
	const ys = hand.map((p) => p[1]);
	const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
	const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
	const size = Math.hypot(x1 - x0, y1 - y0);
	const asked = fewer(hand, Math.max(2, size / 60));
	const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
	let found: (MeantOn<F> & { cost: number }) | null = null;
	// The likeliest first: one that has more said against it than was found already is not asked.
	for (const flat of [...flats].sort((a, b) => a.said - b.said)) {
		if (found && found.cost <= flat.said) break;
		const places = hand.map(([x, y]) => flat.under(x, y));
		const [o, u, v] = [flat.under(cx, cy), flat.under(cx + 1, cy), flat.under(cx, cy + 1)];
		if (!o || !u || !v || places.some((p) => !p)) continue;
		// How large a pixel is there: aslant it is not as long as it is wide.
		const px = Math.sqrt(Math.abs((u[0] - o[0]) * (v[1] - o[1]) - (u[1] - o[1]) * (v[0] - o[0])));
		const { best, also } = tidyShape(places as Spot[], { px });
		if (!best) continue;
		const all = [best, ...also];
		// One taken for a rounder one than it is counts as what it was taken for.
		const least = Math.min(...all.map(({ score }) => score));
		let own: { meant: Meant; cost: number } | null = null;
		for (const meant of all) {
			if (isClosed(meant.shape) !== closed) continue;
			const { mean, most } = looks(meant.shape, flat, asked, size);
			if (mean > LOOKS.mean || most > LOOKS.most) continue;
			const cost =
				(meant === best ? least : meant.score) + flat.said + Math.max(0, mean - LOOKS.free);
			if (!own || cost < own.cost) own = { meant, cost };
		}
		if (!own || (found && found.cost <= own.cost)) continue;
		const { meant, cost } = own;
		found = { flat, best: meant, also: all.filter((one) => one !== meant), cost };
	}
	return found && { flat: found.flat, best: found.best, also: found.also };
}
