/**
 * Foam lying on the water, sixteen kinds of it, in as few pieces as it takes:
 * a round of foam is one flat cylinder, and an edge of many rounds an edge of
 * many cylinders; a line is a piece for each stretch of it that is straight
 * enough. Where water is to be seen through it there is nothing, but for the
 * inside of a bubble, which is in the colour of the water.
 *
 * Raised, it stands out of the water: a round is then a low cake, with a
 * smaller one on it where it is large. A ball would be seen under the water.
 */

import { chance, clamp, colourAt, hex, Line, RAD } from "../along.js";
import { BALL, BLOCK, CYLINDER, type PieceWriter } from "../pieces.js";
import { DETAIL, type FoamKind, type FoamShape } from "../recipe.js";
import { four, type Skin, three } from "./skin.js";
import { add, cross, soft, sub, unit, type V } from "./vec.js";

const UP: V = [0, 1, 0];
const ROUND = 2 * Math.PI;

/** Chance that runs on: smooth between whole numbers, 0 to 1. */
function drift(x: number, k: number): number {
	const i = Math.floor(x);
	return chance(i, k) + (chance(i + 1, k) - chance(i, k)) * soft(x - i);
}

const one = new Float64Array(15);

/** What foam is laid with. Heights are over the water. */
class Laid {
	readonly foam: Float64Array;
	readonly shade: Float64Array;
	/** The water seen through it, or an outline. */
	readonly under: Float64Array;
	readonly size: number;
	readonly spread: number;
	readonly much: number;
	/** 1 to the right of the way the line goes, seen from above. */
	readonly side: 1 | -1;
	/** Degrees a line bends before it is cut, and the smallest round there is: those go first with less detail. */
	private readonly turn: number;
	private readonly least: number;
	private readonly skin: Skin;
	private readonly raised: number;
	private readonly thick: number;
	private readonly line = new Line();
	private readonly room = new Float64Array(9);
	private readonly colour: ReturnType<typeof colourAt>;
	readonly long: number;
	readonly closed: boolean;

	constructor(
		private readonly f: FoamShape,
		private readonly out: PieceWriter,
	) {
		const { s, pts } = f;
		const tones = [s.foam, s.c2, s.c1].map((c) => new Float64Array([...hex(c)]));
		[this.foam, this.shade, this.under] = tones;
		this.colour = colourAt(s);
		this.size = s.size;
		this.spread = s.spread;
		this.much = s.much;
		this.side = s.side === "left" ? -1 : 1;
		this.raised = s.raised;
		this.thick = s.thick;
		const detail = s.detail ?? DETAIL;
		this.turn = 30 * (8 / 30) ** detail;
		this.least = s.size * 0.3 * Math.max(0, 0.3 - detail);
		this.skin = { out, ink: this.foam, thick: 0.1, inwards: 0, give: 0.03 * s.size, grow: 0 };
		this.closed = !!f.closed && pts.length > 2;
		if (pts.length > 1)
			this.line.smooth(
				new Float64Array(pts.flatMap(({ p }) => p)),
				pts.length,
				(i) => !!pts[i].sharp,
				this.closed,
			);
		this.long = pts.length > 1 ? this.line.length : 0;
	}

	/** Its colours at `t`, 0 to 1. */
	tone(t: number): Float64Array {
		const ink = new Float64Array(3);
		this.colour(new Float64Array([t]), 0, ink);
		return ink;
	}

	/** A chance for `k`, about the middle where nothing varies. */
	luck(k: number, c: number): number {
		const v = chance(k, c + (this.f.seed ?? 0) * 3.7);
		return clamp(0.5 + ((v - 0.5) * this.f.s.vary) / 0.6, 0, 1);
	}
	/** A chance for `k` that is as uneven whatever varies: where things lie. */
	even(k: number, c: number): number {
		return chance(k, c + (this.f.seed ?? 0) * 3.7);
	}
	/** So many of them, as many as are asked for. */
	some(n: number): number {
		return Math.max(1, Math.round(n * this.much));
	}

	/** `u` of the way along its line and `off` to the side foam goes to. */
	at(u: number, off = 0): V {
		const { line, room, closed } = this;
		const on = (v: number) => (closed ? v : clamp(v, 0, 1));
		line.at(on(u), room, 0);
		// The way it goes near an end is the way it goes a little in from that, or what lies beside it would have a corner there.
		// And what is far to its side goes by more of it: inside a bend it would fold over itself.
		const e = clamp(Math.abs(off) / (line.length || 1), 0.02, 0.3);
		const near = closed ? u : clamp(u, e, 1 - e);
		line.at(near - e, room, 3);
		line.at(near + e, room, 6);
		const x = room[6] - room[3];
		const z = room[8] - room[5];
		const l = Math.hypot(x, z) || 1;
		const far = (off * this.side) / l;
		return [room[0] - z * far, room[1], room[2] + x * far];
	}
	/** Points along it, `n` + 1 of them. */
	along(n: number, at: (t: number) => V): V[] {
		return Array.from({ length: n + 1 }, (_, i) => at(i / n));
	}

	private high(layer: number): number {
		return 0.03 + layer * Math.max(0.05, this.thick * 0.4);
	}
	private lies([x, y, z]: V, high: number, tall: number, r: number, ink: Float64Array): void {
		// A cylinder lies along its X: that is up here.
		one.set([x, y + high + tall / 2, z, 0, 1, 0, -1, 0, 0, 0, 0, 1, tall, r * 2, r * 2]);
		this.out.add(one, 0, ink, CYLINDER);
	}
	/** A round, `r` across half of it. */
	round(p: V, r: number, layer = 1, ink = this.foam): void {
		if (r < Math.max(0.03, this.least)) return;
		const { raised } = this;
		if (raised > 0 && layer > 0 && ink !== this.under && ink !== this.shade) {
			const tall = Math.max(this.thick, clamp(r * 0.42, 0.14, 0.3 * this.size) * raised);
			const up = tall + layer * 0.02;
			this.lies(p, 0, up, r, ink);
			if (r > 0.3 * this.size) this.lies(p, up - 0.02, tall * 0.55, r * 0.72, ink);
			return;
		}
		this.lies(p, this.high(layer), this.thick, r, ink);
	}
	/** Three or four corners, flat on the water. */
	flat(corners: readonly V[], layer = 1, ink = this.foam): void {
		const { skin, raised, thick, size } = this;
		const tall = raised > 0 && ink !== this.under ? Math.max(thick, 0.22 * size * raised) : thick;
		const high = tall > thick ? tall / 2 : this.high(layer) + thick / 2;
		skin.ink = ink;
		skin.thick = tall;
		const at = corners.map(([x, y, z]): V => [x, y + high, z]);
		if (at.length === 3) three(skin, at[0], at[1], at[2]);
		else four(skin, at[0], at[1], at[2], at[3]);
	}
	private bar(a: V, b: V, w: number, layer: number, ink: Float64Array): void {
		const way = sub(b, a);
		const long = Math.hypot(way[0], way[2]);
		if (long < 0.02 || w < 0.03) return;
		const { raised, thick } = this;
		const x: V = [way[0] / long, 0, way[2] / long];
		const tall = raised > 0 && ink !== this.under ? Math.max(thick, w * 0.45 * raised) : thick;
		const high = tall > thick ? 0 : this.high(layer);
		one.set([(a[0] + b[0]) / 2, a[1] + high + tall / 2, (a[2] + b[2]) / 2]);
		one.set([...x, 0, 1, 0, -x[2], 0, x[0], long, tall, w], 3);
		this.out.add(one, 0, ink, BLOCK);
	}
	/** A line through `pts`, `wide(t)` across, cut only where it bends or widens: its ends are points, or round. */
	stroke(
		pts: readonly V[],
		wide: (t: number) => number,
		{ blunt = false, layer = 1, ink = this.foam, taper = 0.45 } = {},
	): void {
		const n = pts.length - 1;
		const way = (i: number) => unit(sub(pts[i + 1], pts[i]));
		const bent = (a: V, b: V) => Math.acos(clamp(a[0] * b[0] + a[2] * b[2], -1, 1)) / RAD;
		/** Whether what is between two of them is as good as straight. */
		const isStraight = (j: number, e: number) => {
			const [a, b] = [pts[j], pts[e]];
			const [x, z] = [b[0] - a[0], b[2] - a[2]];
			const l = Math.hypot(x, z) || 1;
			for (let i = j + 1; i < e; i++) {
				const off = Math.abs((pts[i][0] - a[0]) * z - (pts[i][2] - a[2]) * x) / l;
				if (off > Math.max(0.03, (wide(i / n) * this.turn) / 90)) return false;
			}
			return true;
		};
		for (let j = 0; j < n; ) {
			let e = j + 1;
			while (
				e < n &&
				bent(way(j), way(e)) < this.turn * 1.6 &&
				isStraight(j, e + 1) &&
				Math.abs(wide((e + 1) / n) - wide(j / n)) <
					taper * Math.max(wide(j / n), wide((e + 1) / n), 0.1)
			)
				e++;
			const [a, b] = [pts[j], pts[e]];
			const [w0, w1] = [wide(j / n), wide(e / n)];
			const side = unit(cross(UP, unit(sub(b, a))));
			if (!blunt && (j === 0 || e === n)) {
				const [root, tip, w] = j === 0 ? [b, a, w1] : [a, b, w0];
				this.flat([add(root, side, w / 2), add(root, side, -w / 2), tip], layer, ink);
			} else {
				const long = unit(sub(b, a));
				const w = (w0 + w1) / 2;
				// On past where it bends by as much as closes the outside of that.
				const lap = (i: number) => {
					if (i < 1 || i >= n) return 0;
					const half = bent(way(i - 1), way(i)) + bent(long, j === i ? way(i - 1) : way(i));
					return Math.min(w * 0.4, 0.02 + (w / 2) * Math.tan((Math.min(half, 90) / 2) * RAD));
				};
				this.bar(add(a, long, -lap(j)), add(b, long, lap(e)), w, layer, ink);
			}
			j = e;
		}
		if (blunt && !this.closed) {
			this.round(pts[0], wide(0) / 2, layer, ink);
			this.round(pts[n], wide(1) / 2, layer, ink);
		}
	}
	/** An arc round `c`, `r` off, from `from` to `to`, radians. */
	arc(c: V, r: number, from: number, to: number, wide: (t: number) => number): void {
		const n = Math.max(4, Math.ceil(Math.abs(to - from) / (6 * RAD)));
		this.stroke(
			this.along(n, (t) => round(c, from + (to - from) * t, r)),
			wide,
		);
	}
	/** A bubble: a rim, the water seen in it, and a glint. */
	bubble(p: V, r: number): void {
		if (this.raised > 0) return this.round(p, r);
		this.round(p, r, 2);
		this.round(p, r * 0.72, 3, this.under);
		if (r > 0.18 * this.size) this.round(add(p, [-r * 0.3, 0, -r * 0.3]), r * 0.17, 4);
	}
	/** A star of four points. */
	star(p: V, r: number, turn: number): void {
		for (let k = 0; k < 4; k++) {
			const a = turn + (k * Math.PI) / 2;
			const [left, right] = [
				round(p, a + Math.PI / 4, r * 0.13),
				round(p, a - Math.PI / 4, r * 0.13),
			];
			this.flat([left, right, round(p, a, k % 2 ? r * 0.72 : r)], 2 + (k % 2));
		}
	}
	ball(p: V, across: number): void {
		one.set([...p, 1, 0, 0, 0, 1, 0, 0, 0, 1, across, across, across]);
		this.out.add(one, 0, this.foam, BALL);
	}
	/** Pieces that stand up, as thick as `tall`. */
	card(corners: readonly V[], tall: number, ink: Float64Array): void {
		this.skin.ink = ink;
		this.skin.thick = tall;
		if (corners.length === 3) three(this.skin, corners[0], corners[1], corners[2]);
		else four(this.skin, corners[0], corners[1], corners[2], corners[3]);
	}
}

/** What is `r` from `c` in the direction `a`, on the water. */
const round = (c: V, a: number, r: number, flat = 1): V => [
	c[0] + Math.cos(a) * r,
	c[1],
	c[2] + Math.sin(a) * r * flat,
];
/** Thin at both ends of 0 to 1, and out in a point. */
const dash = (t: number, ends = 0.06): number => Math.sin(Math.PI * (ends + (1 - 2 * ends) * t));

type Foam = (L: Laid, pts: readonly V[]) => void;

/** Along a shore, a wall or round a post: a clean band on the side it hugs, rounds of many sizes out from it, and a broken line further out. */
const edge: Foam = (L) => {
	const { size, long, spread } = L;
	const n = L.some(long / (size * 0.95));
	for (let i = 0; i <= n; i++) {
		const u = (i + (L.luck(i, 1) - 0.5) * 0.5) / n;
		const big = 0.45 + 0.75 * L.luck(i, 2) * (0.6 + 0.8 * drift(i * 0.3, 11));
		L.round(L.at(u, size * (0.1 + 0.6 * big * spread)), size * big);
	}
	const m = Math.max(48, Math.round((long / size) * 2));
	L.stroke(
		L.along(m, (t) => L.at(t, size * 0.3)),
		() => size * 0.75,
		{ blunt: true },
	);
	let u = 0.02;
	for (let k = 0; u < 0.95; k++) {
		const run = Math.min((size * (1.6 + 3.2 * L.luck(k, 3))) / long, 1 - u);
		const off = size * (2.1 + 0.35 * drift(k * 0.8, 12)) * spread;
		L.stroke(
			L.along(12, (t) => L.at(u + run * t, off + size * 0.22 * Math.sin(t * 9.6 + k))),
			(t) => size * 0.26 * dash(t, 0.08),
		);
		u += run + (size * (0.5 + 1.1 * L.luck(k, 4))) / long;
	}
};

/** Round what stands in the water: rings that open, each further out thinner and more broken. */
const rings: Foam = (L, [c]) => {
	const { size, spread } = L;
	const n = L.some(14);
	for (let i = 0; i < n; i++) {
		const a = ((i + L.luck(i, 21) * 0.6) / n) * ROUND;
		L.round(round(c, a, size * (0.95 + 0.12 * L.luck(i, 22))), size * (0.2 + 0.16 * L.luck(i, 23)));
	}
	[0.75, 1.6, 2.5].forEach((off, k) => {
		const arcs = 3 + k;
		for (let j = 0; j < arcs; j++) {
			const q = j + k * 7;
			const from = ((j + 0.35 * L.luck(q, 24)) / arcs) * ROUND + k;
			const run = ((0.88 - 0.2 * k) / arcs) * ROUND * (0.7 + 0.35 * L.luck(q, 25));
			const r = size * (1 + off * spread) * (1 + 0.04 * L.luck(q, 26));
			L.arc(c, r, from, from + run, (t) => size * (0.24 - 0.05 * k) * dash(t));
		}
	});
};

type P2 = readonly [x: number, z: number];
/** What of the outline `poly` is nearer to `a` than to `b`, each corner with whom it borders on after it. */
function nearer(
	poly: readonly { p: P2; to: number }[],
	a: P2,
	b: P2,
	other: number,
): { p: P2; to: number }[] {
	const [mx, mz, nx, nz] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, b[0] - a[0], b[1] - a[1]];
	const past = ([x, z]: P2) => (x - mx) * nx + (z - mz) * nz;
	const out: { p: P2; to: number }[] = [];
	poly.forEach((q, i) => {
		const next = poly[(i + 1) % poly.length];
		const [d, e] = [past(q.p), past(next.p)];
		const cut = (): P2 => {
			const t = d / (d - e);
			return [q.p[0] + (next.p[0] - q.p[0]) * t, q.p[1] + (next.p[1] - q.p[1]) * t];
		};
		if (d <= 0) {
			out.push(q);
			if (e > 0) out.push({ p: cut(), to: other });
		} else if (e <= 0) out.push({ p: cut(), to: q.to });
	});
	return out;
}

/** A net of foam: its holes `stretch` times as long as they are wide, and its walls `wall` wide, of how large its holes are: `hole`, of its size. */
function web(L: Laid, stretch: number, wall: number, hole = 1): void {
	const { spread } = L;
	const size = L.size * hole;
	const long = L.long / stretch;
	const wide = L.size * 2.8 * spread;
	// Along the line and across it, so that the net bends as that does. There are some past its edge too, for those within it to border on.
	const seeds: { p: P2; in: boolean }[] = [];
	const past = size * 2.6;
	/** How far out of the patch a place is: less than 1 is in it. */
	const out = ([x, z]: P2) =>
		Math.hypot(Math.max(0, Math.abs(x / long - 0.5) - 0.2) / 0.28, z / wide);
	// As many tries as fill it, however long it is.
	const tries = clamp(((long + past * 2) * (wide + past) * L.much * 5) / size ** 2, 300, 9000);
	for (let k = 0; k < tries && seeds.length < 420; k++) {
		const p: P2 = [
			(long + past * 2) * L.even(k, 31) - past,
			(wide + past) * (2 * L.even(k, 32) - 1),
		];
		const apart = (size * (1.05 + 0.95 * L.luck(k, 33) ** 1.5)) / Math.sqrt(L.much);
		if (seeds.every(({ p: q }) => Math.hypot(q[0] - p[0], q[1] - p[1]) > apart))
			seeds.push({ p, in: out(p) < 0.8 + 0.3 * L.luck(k, 36) });
	}
	const far = size * 4;
	const w = size * wall;
	const place = ([x, z]: P2) => L.at(x / long, z);
	const met = new Map<string, { p: P2; n: number }>();
	seeds.forEach(({ p: a, in: inner }, i) => {
		let poly: { p: P2; to: number }[] = [
			{ p: [a[0] - far, a[1] - far], to: -1 },
			{ p: [a[0] + far, a[1] - far], to: -1 },
			{ p: [a[0] + far, a[1] + far], to: -1 },
			{ p: [a[0] - far, a[1] + far], to: -1 },
		];
		seeds.forEach(({ p: b }, j) => {
			if (j !== i && Math.hypot(a[0] - b[0], a[1] - b[1]) < far * 2) poly = nearer(poly, a, b, j);
		});
		poly.forEach(({ p, to }, k) => {
			const next = poly[(k + 1) % poly.length].p;
			const beside = seeds[to]?.in ?? false;
			// Each wall once; those round the outside only here and there.
			if (beside && to < i) return;
			if (!inner && !beside) return;
			if (inner !== beside && L.luck(i * 7 + k, 34) < 0.45) return;
			const long2 = Math.hypot(next[0] - p[0], next[1] - p[1]);
			if (long2 < 0.12 * size || (inner !== beside && long2 > 1.6 * size)) return;
			const [from, to2] = [place(p), place(next)];
			const thin = w * (0.75 + 0.6 * L.luck(i * 5 + k, 35));
			L.stroke([from, to2], () => thin, { blunt: true, layer: 1 });
			for (const end of [p, next]) {
				const key = `${Math.round(end[0] / size / 0.15)},${Math.round(end[1] / size / 0.15)}`;
				const had = met.get(key);
				if (had) had.n++;
				else met.set(key, { p: end, n: 1 });
			}
		});
	});
	for (const { p, n } of met.values()) if (n > 1) L.round(place(p), w * 1.15, 2);
}

/** Cells: holes of many sides and sizes, side by side, whose walls are shared: thicker where three meet, and open round the outside. */
const cells: Foam = (L) => web(L, 1, 0.2);

/** Lace: a finer net whose holes lie long with the stroke, torn at its edges. */
const lace: Foam = (L) => web(L, 1.8, 0.17, 0.62);

/** Long lines of water going one way, meeting and parting round the same eddies, some with a curl where they stop. */
const currents: Foam = (L) => {
	const { size, long, spread } = L;
	const n = L.some(20);
	const wide = size * 5 * spread;
	for (let k = 0; k < n; k++) {
		const lane = ((k + 0.5) / n) * 2 - 1;
		const run = 0.25 + 0.55 * L.luck(k, 291);
		const from = (1 - run) * L.even(k, 292);
		const off = (u: number) => {
			// All of them give way to the same eddies, more the nearer they are to one.
			const x = (u * long) / size;
			const sway = Math.sin(x * 0.36 + lane * 1.2) * 0.16 + Math.sin(x * 0.73 - lane * 2) * 0.07;
			return (lane * (0.72 + 0.28 * Math.cos(u * 7.5 + 1)) + sway) * wide;
		};
		const pts = L.along(50, (t) => L.at(from + run * t, off(from + run * t)));
		if (k % 4 === 1) {
			// It ends in a curl.
			const way = unit(sub(pts[50], pts[49]));
			const to = lane > 0 ? 1 : -1;
			const r = wide * (0.08 + 0.07 * L.luck(k, 293));
			const side = cross(way, UP);
			const c = add(pts[50], side, r * to);
			for (let i = 1; i <= 24; i++) {
				const a = i * 0.27;
				const q = r * (1 - i / 30);
				pts.push(add(add(c, side, -Math.cos(a) * q * to), way, Math.sin(a) * q));
			}
		}
		const w = size * (0.12 + 0.24 * L.luck(k, 295) ** 2);
		L.stroke(pts, (t) => w * dash(t, 0.02) ** 0.6, {
			ink: L.tone(L.even(k, 294)),
			taper: 0.7,
			layer: k % 3,
		});
	}
};

/** Bubbles packed together, large ones among small, and a few that got away. */
const bubbles: Foam = (L, [c]) => {
	const { size, spread } = L;
	const all: { p: V; r: number }[] = [];
	const want = L.some(26);
	for (let k = 0; k < want * 10 && all.length < want; k++) {
		const n = all.length / want;
		const v = L.luck(k, 43);
		const r = size * (n < 0.15 ? 0.7 + 0.35 * v : n < 0.46 ? 0.32 + 0.2 * v : 0.14 + 0.13 * v);
		const far = size * 2.6 * spread * Math.sqrt(L.even(k, 42) * Math.max(1, L.much));
		const p = round(c, L.even(k, 41) * ROUND, far * 1.2, 0.72);
		if (all.every((o) => Math.hypot(o.p[0] - p[0], o.p[2] - p[2]) > (o.r + r) * 0.93))
			all.push({ p, r });
	}
	for (const { p, r } of all) L.bubble(p, r);
};

/** A sheet of foam with holes in it, wide in the middle: rounds side by side, and some left out. */
const patch: Foam = (L) => {
	const { size, long, spread } = L;
	const step = size * 1.02;
	const rows = Math.max(1, Math.round(2 * spread));
	const n = Math.max(2, Math.round(long / step));
	for (let j = -rows; j <= rows; j++)
		for (let i = 0; i <= n; i++) {
			const u = (i + (j % 2 ? 0.5 : 0)) / n;
			if (u > 1.001) continue;
			const k = i * 17 + j + 9;
			// It runs out at its ends and its sides, unevenly.
			const fat =
				soft(0.15 + Math.min(u, 1 - u) * 4.5) * (0.8 + 0.4 * drift(i * 0.6 + (j < 0 ? 0 : 40), 15));
			const off = Math.abs(j) / (rows + 0.5);
			if (off > fat + 0.12) continue;
			const inner = off < fat - 0.25;
			// Holes come in ones and twos.
			if (inner && L.luck(k, 152) * 0.7 + 0.3 * drift(i * 0.9 + j * 5, 16) > 0.28 + 0.3 * L.much)
				continue;
			const wander = (L.luck(k, 153) - 0.5) * 0.3 * size;
			const p = L.at(u + (wander * 0.7) / long, j * step * 0.86 + wander);
			L.round(p, size * (inner ? 0.62 + 0.14 * L.luck(k, 151) : 0.42 + 0.4 * L.luck(k, 151)));
		}
};

/** Foam that drifted into a corner and stayed: rounds piled close where it is deepest, and thinning out. The corner is the first point, and the last is out of it. */
const corner: Foam = (L, pts) => {
	const { size, spread } = L;
	const [c, to] = [pts[0], pts[pts.length - 1]];
	const goes = Math.atan2(to[2] - c[2], to[0] - c[0]);
	const far = Math.max(size * 2, Math.hypot(to[2] - c[2], to[0] - c[0]));
	const n = L.some(46);
	for (let k = 0; k < n; k++) {
		const t = (k / n) ** 0.75;
		const a = (L.luck(k, 121) - 0.5) * (Math.PI / 2 - 0.12) * Math.min(1.2, spread);
		const d = far * t * (0.75 + 0.35 * L.luck(k, 122));
		const r = size * (1.05 * (1 - t) ** 0.8 + 0.12) * (0.65 + 0.5 * L.luck(k, 123));
		// Not into either wall.
		const wall = d * Math.sin(Math.max(0, Math.PI / 4 - Math.abs(a)));
		L.round(round(c, goes + a, d), Math.min(r, Math.max(size * 0.1, wall + size * 0.12)));
	}
	L.bubble(round(c, goes, far * 1.1), size * 0.4);
};

/** Short bent dashes side by side, as light lies on water that moves: long in the middle, short at the sides. */
const arcs: Foam = (L) => {
	const { size, long, spread } = L;
	const rows = L.some(5);
	for (let j = 0; j < rows; j++) {
		const lane = ((j - (rows - 1) / 2) * 5) / rows;
		let u = 0.02 + 0.12 * L.luck(j, 51);
		for (let k = 0; u < 0.94 && k < 60; k++) {
			const q = j * 61 + k;
			const by = (size * (1.4 + 3.4 * L.luck(q, 52)) * (1.15 - 0.16 * Math.abs(lane))) / long;
			const run = Math.min(by, 1 - u);
			const bow = size * (0.35 + 0.35 * L.luck(q, 53));
			const off = lane * size * 1.15 * spread + (L.luck(q, 54) - 0.5) * size * 0.5;
			L.stroke(
				L.along(10, (t) => L.at(u + run * t, off + 4 * t * (1 - t) * bow)),
				(t) => size * (0.36 - 0.05 * Math.abs(lane)) * dash(t, 0.05) ** 0.8,
			);
			u += run + (size * (0.6 + 1.4 * L.luck(q, 55))) / long;
		}
	}
};

/** Long thin streaks that drift one way, with beads where one breaks up. */
const streaks: Foam = (L) => {
	const { size, long, spread } = L;
	const n = L.some(11);
	for (let k = 0; k < n; k++) {
		const lane = (((k - (n - 1) / 2) * 11) / n) * 0.72 + (L.luck(k, 61) - 0.5) * 0.5;
		const run = 0.28 + 0.5 * L.luck(k, 62);
		const from = (1 - run) * L.luck(k, 63);
		const w = size * (0.13 + 0.24 * L.luck(k, 64) ** 1.5);
		const off = (u: number) => size * spread * (lane + 0.55 * Math.sin(u * 7 + lane * 0.45));
		L.stroke(
			L.along(30, (t) => L.at(from + run * t, off(from + run * t))),
			(t) => w * dash(t, 0.02) ** 0.6,
			{ taper: 0.6 },
		);
		if (k % 2)
			for (let i = 1; i <= 4; i++) {
				const u = from + run + (size * 0.55 * i) / long;
				if (u < 1) L.round(L.at(u, off(u)), w * (0.75 - 0.13 * i));
			}
	}
};

/** Behind a rock in a current: bows of foam one after another, thick in the middle and out to points. The last point is where the water goes. */
const crescents: Foam = (L, pts) => {
	const { size, spread } = L;
	const [c, to] = [pts[0], pts[pts.length - 1]];
	const goes = Math.atan2(to[2] - c[2], to[0] - c[0]);
	const far = Math.hypot(to[2] - c[2], to[0] - c[0]);
	const n = L.some(5);
	for (let k = 0; k < n; k++) {
		const t = n > 1 ? k / (n - 1) : 0;
		const r = size * (1.25 + 3 * t * spread);
		const m = round(c, goes, far * 0.75 * t - size * 0.8 * t);
		const half = (78 - 44 * t) * RAD;
		const lean = goes + (L.luck(k, 71) - 0.5) * 0.25;
		L.arc(m, r, lean - half, lean + half, (q) => size * (0.62 - 0.4 * t) * dash(q, 0.02) ** 1.3);
	}
};

/** What a small wave leaves on a beach: scallops side by side, and a thin line before them. */
const scallops: Foam = (L) => {
	const { size, long, spread } = L;
	let u = 0;
	for (let k = 0; u < 0.98 && k < 80; k++) {
		const run = Math.min((size * (2 + 2.2 * L.luck(k, 81))) / long / L.much, 1 - u);
		const deep = run * long * (0.3 + 0.14 * L.luck(k, 82)) * spread;
		for (const [gap, w] of [
			[0, 0.34],
			[0.62, 0.12],
		] as const)
			L.stroke(
				L.along(15, (t) =>
					L.at(u + run * (gap ? 0.06 + 0.88 * t : t), deep * (4 * t * (1 - t)) ** 0.6 - size * gap),
				),
				(t) => size * w * (0.5 + 0.7 * Math.sin(Math.PI * t)),
				{ blunt: gap === 0 },
			);
		u += run;
	}
};

/** Fingers that run down from a wavy edge: they thin out, bend a little one way, end round, and are long and short by families. */
const fingers: Foam = (L) => {
	const { size, long, spread } = L;
	const turns = 9 * L.even(2, 160);
	const wave = (u: number) => {
		const x = (u * long) / size;
		return size * (0.42 * Math.sin(x / 1.3 + turns) + 0.26 * Math.sin(x / 0.62 + turns * 2));
	};
	const m = Math.max(40, Math.round((long / size) * 3));
	L.stroke(
		L.along(m, (t) => L.at(t, wave(t))),
		(t) => size * (0.6 + 0.5 * drift((t * long) / size / 1.7, 18)),
		{ blunt: true },
	);
	const n = L.some(long / (size * 0.92));
	for (let k = 0; k < n; k++) {
		const u = (k + 0.5 + (L.luck(k, 161) - 0.5) * 0.6) / n;
		// A family is a swell of them, the longest in its middle.
		const family = drift((u * long) / size / 2.4 + 9 * L.even(1, 160), 19);
		const far = size * spread * (0.6 + 3.4 * family ** 1.3 * (0.55 + 0.7 * L.luck(k, 162)));
		const w = size * (0.44 + 0.26 * L.luck(k, 163)) * (0.7 + 0.5 * family);
		const bend = (0.12 + 0.2 * L.luck(k, 164)) * far;
		const at = (t: number) => L.at(u + (bend * t * t) / long, wave(u) + far * t);
		const end = w * 0.42;
		const steps = far > size * 1.6 ? 3 : 2;
		for (let i = 0; i < steps; i++) {
			const [t0, t1] = [i / steps, (i + 1) / steps];
			const [a, b] = [at(t0), at(t1)];
			const side = unit(cross(UP, unit(sub(b, a))));
			const wide = (t: number) => (w + (end - w) * t ** 0.7) / 2;
			const [p, q] = [wide(t0), wide(t1)];
			L.flat([add(a, side, -p), add(b, side, -q), add(b, side, q), add(a, side, p)]);
			if (i) L.round(a, p, 1);
		}
		L.round(at(1), end * 0.85);
		if (far > size * 2.4) L.round(at(1 + (size * 0.75) / far), end * 0.45);
	}
};

/** Foam caught turning: arms that wind in and widen, and what they have thrown off. */
const swirl: Foam = (L, [c]) => {
	const { size, spread } = L;
	const arm = (from: number, turns: number, big: number, w: number) =>
		L.stroke(
			L.along(64, (t) =>
				round(
					c,
					(from + turns * ROUND * t) * L.side,
					size * big * spread * (1 - 0.86 * t ** 0.8),
					0.92,
				),
			),
			(t) => size * w * (0.15 + 0.95 * Math.sin(Math.PI * Math.min(1, 0.04 + t * 0.9)) ** 0.8),
		);
	arm(0, 1.7, 3, 0.55);
	arm(Math.PI * 0.9, 1.25, 3.3, 0.34);
	L.round(c, size * 0.42);
	const n = L.some(9);
	for (let k = 0; k < n; k++) {
		const a = (k / n) * ROUND + L.luck(k, 91);
		const r = size * spread * (3.2 + 0.9 * L.luck(k, 92));
		L.round(round(c, a, r, 0.92), size * (0.08 + 0.13 * L.luck(k, 93)));
	}
};

/** Dots, close and large along the stroke, and fewer and smaller away from it. */
const dots: Foam = (L) => {
	const { size, long, spread } = L;
	const n = L.some((long / size) * 2.6);
	for (let k = 0; k < n; k++) {
		const f = L.even(k, 111) ** 1.7;
		const p = L.at((k + L.even(k, 112) * 2) / n, size * 5.2 * f * spread);
		L.round(p, size * (0.46 * (1 - f) ** 1.3 + 0.07) * (0.6 + 0.6 * L.luck(k, 113)));
	}
};

/** What a boat leaves: churned foam that opens into two edges and dies away. It was drawn the way the boat went. */
const trail: Foam = (L) => {
	const { size, long, spread } = L;
	const n = L.some(long / (size * 0.4));
	for (let k = 0; k < n; k++) {
		// 1 at the boat.
		const u = (k + 0.5 * L.luck(k, 131)) / n;
		const old = 1 - u;
		const open = size * (0.5 + 3.1 * old ** 0.8 * spread);
		for (const side of [-1, 1]) {
			if (L.even(k * 2 + side, 132) < old * 0.5) continue;
			const p = L.at(u, side * open * (0.93 + 0.14 * L.luck(k, 133 + side)));
			L.round(p, size * (0.62 - 0.42 * old) * (0.55 + 0.65 * L.luck(k, 135 + side)));
		}
		if (u > 0.45 && L.even(k, 137) < u)
			L.round(
				L.at(u, (L.luck(k, 138) - 0.5) * open * 1.3),
				size * (0.25 + 0.5 * L.luck(k, 139)) * u,
			);
	}
};

/** Light on the water: stars of four points, large and small. */
const sparkles: Foam = (L) => {
	const { size, long, spread } = L;
	const n = L.some(long / (size * 1.7));
	for (let k = 0; k < n; k++) {
		const p = L.at((k + L.luck(k, 101)) / n, (L.luck(k, 102) - 0.5) * size * 5 * spread);
		if (k % 3 === 2) L.round(p, size * 0.11);
		else L.star(p, size * (0.55 + 1.25 * L.luck(k, 103) ** 2), 0.12);
	}
};

/** A bold splash as a comic has it: a crown of pointed drops, each with a clean dark edge, and a few round ones over it. */
const splash: Foam = (L, [c]) => {
	const { size, spread } = L;
	const drop = (a: number, r: number, high: number, wide: number, lean: number) => {
		const outward: V = [Math.cos(a), 0, Math.sin(a)];
		const side: V = [-Math.sin(a), 0, Math.cos(a)];
		const foot = add(add(c, outward, r), UP, -0.08 * size);
		const at = (t: number, w: number): V =>
			add(add(add(foot, outward, lean * high * t * t), UP, high * t), side, w);
		// The dark one is larger and thinner, and in the middle of the white: an edge seen from either side.
		for (const [more, tall, ink] of [
			[0, 0.14 * size, L.foam],
			[size * 0.12, 0.05 * size, L.under],
		] as const) {
			const w = wide / 2 + more;
			L.card([at(0, -w), at(0, w), at(0.42, w * 0.86), at(0.42, -w * 0.86)], tall, ink);
			L.card(
				[at(0.42, -w * 0.86), at(0.42, w * 0.86), at(1 + (more * 2.2) / high, w * 0.2)],
				tall,
				ink,
			);
		}
	};
	const n = L.some(11);
	for (let k = 0; k < n; k++)
		drop(
			((k + 0.3 * L.luck(k, 141)) / n) * ROUND,
			size * 1.5 * spread,
			size * (k % 2 ? 1.5 : 2.6) * (0.8 + 0.4 * L.luck(k, 142)),
			size * (k % 2 ? 0.75 : 0.95),
			0.35,
		);
	const m = L.some(7);
	for (let k = 0; k < m; k++)
		L.ball(
			add(
				round(c, (k / m) * ROUND * 0.93, size * 2.6 * spread),
				UP,
				size * (2.6 + 1.2 * L.luck(k, 143)),
			),
			size * (0.26 + 0.24 * L.luck(k, 144)),
		);
	L.round(c, size * 1.95 * spread, 0, L.under);
	L.round(c, size * 1.8 * spread, 1);
	L.round(c, size * 1.25 * spread, 3, L.shade);
};

const KINDS: Readonly<Record<FoamKind, Foam>> = {
	edge,
	rings,
	bubbles,
	cells,
	patch,
	corner,
	arcs,
	streaks,
	crescents,
	scallops,
	fingers,
	swirl,
	dots,
	trail,
	sparkles,
	splash,
	lace,
	currents,
};

/** The pieces of foam, added to `out` in its own space. */
export function foamPieces(f: FoamShape, out: PieceWriter): void {
	const { kind } = f.s;
	const L = new Laid(FOAM_PLACED[kind] ? f : asLine(f), out);
	// One that goes along a line has to have one.
	if (!FOAM_PLACED[kind] && L.long < 0.2) return;
	KINDS[kind](
		L,
		f.pts.map(({ p }) => [p[0], p[1], p[2]]),
	);
}

/** Foam that goes along a line, put down at one place: a patch of it about there, lying whichever way chance has it. */
function asLine(f: FoamShape): FoamShape {
	if (f.pts.length > 1) return f;
	const [{ p }] = f.pts;
	const a = chance(f.seed ?? 0, 7) * ROUND;
	const half = f.s.size * PATCH;
	return { ...f, pts: [-1, 1].map((to) => ({ p: round(p, a, half * to) })) };
}
/** How long such a patch is, half of it, of its size. */
const PATCH = 2.6;

/** Those that lie round one point, and those that go from one to another: all others go along a line. */
export const FOAM_PLACED: Readonly<Partial<Record<FoamKind, "at" | "from">>> = {
	rings: "at",
	bubbles: "at",
	swirl: "at",
	splash: "at",
	corner: "from",
	crescents: "from",
};
