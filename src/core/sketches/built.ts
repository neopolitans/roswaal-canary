/**
 * What is built, for a line to begin and end on: the corners of parts that are
 * seen, the middles of their edges and sides, and the edges themselves. Laid
 * out once for a view, and looked up by where they are on the page.
 */

import type { Vec } from "../flow/recipe.js";
import type { PlaceView, Touch } from "./planes.js";
import { offOf } from "./stood.js";
import { add, between, dot, sub, type V3 } from "./ways.js";

/** A block: its middle, its ways out, each 1 long, and its size along them. */
export interface BuiltBlock {
	p: V3;
	ways: readonly [V3, V3, V3];
	size: V3;
}

type Seen = readonly [number, number, number];
interface Place {
	p: Vec;
	n: Vec;
	at: Seen;
	kind: "corner" | "middle" | "side";
}
interface Edge {
	p: Vec;
	q: Vec;
	n: Vec;
	from: Seen;
	to: Seen;
}

/** Nearer to the camera than this nothing is asked of, studs. */
const LEAST = 0.3;
/** A place is met before others that are so many pixels nearer to the hand. */
const FIRST = { corner: 4, middle: 2, side: 0 };
/** And one on the plane drawn on, before others. */
export const ON_PLANE = 9;
/** The most that are asked whether they are in sight. */
const ASKED = 5;

export class Built {
	private readonly places: Place[] = [];
	private readonly edges: Edge[] = [];

	constructor(
		blocks: Iterable<BuiltBlock>,
		private readonly view: PlaceView,
	) {
		for (const block of blocks) this.take(block);
	}

	private take({ p: middle, ways, size }: BuiltBlock): void {
		const { eye, width, height, left, top } = this.view;
		const half = [size[0] / 2, size[1] / 2, size[2] / 2];
		const place = (at: V3): Vec => {
			let p = add(middle, ways[0], at[0] * half[0]);
			p = add(p, ways[1], at[1] * half[1]);
			return add(p, ways[2], at[2] * half[2]);
		};
		/** The way out of the side of `a` at `s`, 1 or -1, where the camera sees it, and how squarely. */
		const face = (a: number, s: number): { n: Vec; square: number } | null => {
			const n: Vec = [ways[a][0] * s, ways[a][1] * s, ways[a][2] * s];
			const off = sub(eye, add(middle, n, half[a]));
			const square = dot(n, off);
			return square > 0 ? { n, square: square / Math.sqrt(dot(off, off) || 1) } : null;
		};
		const faces = [0, 1, 2].map((a) => [face(a, -1), face(a, 1)]);
		const best = (...some: ReturnType<typeof face>[]): Vec | null => {
			let most: ReturnType<typeof face> = null;
			for (const one of some) if (one && (!most || one.square > most.square)) most = one;
			return most?.n ?? null;
		};
		const put = (at: V3, n: Vec | null, kind: Place["kind"]) => {
			if (!n) return;
			const p = place(at);
			const on = this.view.page(p);
			if (on[2] < LEAST) return;
			if (on[0] < left || on[1] < top || on[0] > left + width || on[1] > top + height) return;
			this.places.push({ p, n, at: on, kind });
		};
		const side = (a: number, s: number) => faces[a][s > 0 ? 1 : 0];
		for (const i of [-1, 1])
			for (const j of [-1, 1])
				for (const k of [-1, 1]) put([i, j, k], best(side(0, i), side(1, j), side(2, k)), "corner");
		for (let a = 0; a < 3; a++) {
			const [b, c] = [(a + 1) % 3, (a + 2) % 3];
			const at = (along: number, s: number, t: number) => {
				const v = [0, 0, 0];
				v[a] = along;
				v[b] = s;
				v[c] = t;
				return v;
			};
			for (const s of [-1, 1])
				for (const t of [-1, 1]) {
					const n = best(side(b, s), side(c, t));
					if (!n) continue;
					const [p, q] = [place(at(-1, s, t)), place(at(1, s, t))];
					const [from, to] = [this.view.page(p), this.view.page(q)];
					if (from[2] > LEAST && to[2] > LEAST) this.edges.push({ p, q, n, from, to });
					if (size[a] > 1.5) put(at(0, s, t), n, "middle");
				}
			if (size[b] > 2 && size[c] > 2)
				for (const s of [-1, 1]) put(at(s, 0, 0), side(a, s)?.n ?? null, "side");
		}
	}

	/** What the hand touches within `r` pixels of a point of the page; `on`: whether a place is on the plane drawn on, null with none. */
	touch(x: number, y: number, r: number, on: ((p: V3) => boolean) | null): Touch | null {
		const found: Touch[] = [];
		for (const { p, n, at, kind } of this.places) {
			if (Math.abs(at[0] - x) >= r || Math.abs(at[1] - y) >= r) continue;
			const d = Math.hypot(at[0] - x, at[1] - y);
			const own = on?.(p) ?? false;
			const most = (own || !on ? r : r * 0.6) * (kind === "side" ? 0.6 : 1);
			if (d >= most) continue;
			const score = d - FIRST[kind] - (own ? ON_PLANE : 0);
			found.push({ p, n, at, score, end: true, line: null, built: kind });
		}
		for (const { p: a, q: b, n, from, to } of this.edges) {
			// Beside it on the page: most are, and there may be thousands.
			if ((from[0] < x - r && to[0] < x - r) || (from[0] > x + r && to[0] > x + r)) continue;
			if ((from[1] < y - r && to[1] < y - r) || (from[1] > y + r && to[1] > y + r)) continue;
			const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
			const t = between(((x - from[0]) * dx + (y - from[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1);
			const [u, v] = [from[0] + dx * t, from[1] + dy * t];
			const d = Math.hypot(u - x, v - y);
			if (d > r * 0.6) continue;
			// Along the edge itself it is one over the distance that changes evenly.
			const k = t / to[2] / ((1 - t) / from[2] + t / to[2]);
			const p = add(a, sub(b, a), k);
			const own = on?.(p) ?? false;
			if (on && !own) continue;
			const at: Seen = [u, v, 1 / ((1 - t) / from[2] + t / to[2])];
			const score = d + 4 - (own ? ON_PLANE : 0);
			found.push({ p, n, at, score, end: false, line: null, built: "edge" });
		}
		found.sort((a, b) => a.score - b.score);
		return found.slice(0, ASKED).find((one) => this.inSight(one)) ?? null;
	}

	private inSight({ p, at }: Touch): boolean {
		const { eye } = this.view;
		const d = Math.sqrt(dot(sub(p, eye), sub(p, eye)));
		// Seen at the place itself, or beside it: a corner has the air on three sides.
		const slack = 0.08 + offOf(d) * 0.004;
		const there = this.view.seen(at[0], at[1]);
		return !there || Math.sqrt(dot(sub(there.p, eye), sub(there.p, eye))) > d - slack;
	}
}
