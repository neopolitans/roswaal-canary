/**
 * Water that stands up or runs, and is no single wave: a choppy patch, spray
 * off a crest, the wash on a beach, the burst on a rock, a whirlpool, and
 * waves as ribbons, as card and as scales. Each is made of what `skin.ts` and
 * `strip.ts` lay, so nothing of it steps where two pieces meet.
 */

import { chance, clamp, colourAt, hex, Line, RAD } from "../along.js";
import { CLEAR } from "../cut.js";
import { BALL, CYLINDER, type PieceWriter } from "../pieces.js";
import { DETAIL, type SeaKind, type SeaShape } from "../recipe.js";
import type { Skin } from "./skin.js";
import { edges, net, strip } from "./strip.js";
import { add, cross, soft, turned, unit, type V } from "./vec.js";

const UP: V = [0, 1, 0];
const ROUND = 2 * Math.PI;

/** Chance that runs on: smooth between whole numbers, 0 to 1. */
function drift(x: number, k: number): number {
	const i = Math.floor(x);
	return chance(i, k) + (chance(i + 1, k) - chance(i, k)) * soft(x - i);
}

const at15 = new Float64Array(15);
const level = new Float64Array(1);

/** What they are made with. */
class Water {
	readonly size: number;
	readonly spread: number;
	readonly much: number;
	/** 1 to the right of the way the line goes, seen from above. */
	readonly side: 1 | -1;
	readonly skin: Skin;
	/** How far a line may be off what it stands for, and how many steps there are where there would be `n`. */
	readonly off: number;
	readonly detail: number;
	readonly long: number;
	private readonly ink = new Float64Array(3);
	private readonly colour: ReturnType<typeof colourAt>;
	private readonly white: readonly number[];
	private readonly line = new Line();
	private readonly room = new Float64Array(9);

	constructor(
		readonly f: SeaShape,
		readonly out: PieceWriter,
	) {
		const { s, pts } = f;
		this.size = s.size;
		this.spread = s.spread;
		this.much = s.much;
		this.side = s.side === "left" ? -1 : 1;
		this.detail = s.detail ?? DETAIL;
		this.off = s.size * 0.012 * 4 ** (1 - this.detail / DETAIL);
		this.colour = colourAt(s);
		this.white = hex(s.foam);
		this.skin = {
			out,
			ink: this.ink,
			// Small, it is thin too, or its pieces would stand out of one another.
			thick: Math.min(s.thick, 0.012 * s.size + 0.02, s.transparency ? CLEAR : 100),
			inwards: 0,
			give: 0.012 * s.size,
			grow: 0.0008 * s.size,
		};
		if (pts.length > 1)
			this.line.smooth(
				new Float64Array(pts.flatMap(({ p }) => p)),
				pts.length,
				(i) => !!pts[i].sharp,
				false,
			);
		this.long = pts.length > 1 ? this.line.length : 0;
	}

	luck(k: number, c: number): number {
		const v = this.even(k, c);
		return clamp(0.5 + ((v - 0.5) * this.f.s.vary) / 0.6, 0, 1);
	}
	/** A chance that is as uneven whatever varies. */
	even(k: number, c: number): number {
		return chance(k, c + (this.f.seed ?? 0) * 3.7);
	}
	drift(x: number, k: number): number {
		return drift(x, k + (this.f.seed ?? 0) * 3.7);
	}
	some(n: number): number {
		return Math.max(1, Math.round(n * this.much));
	}
	/** So many steps with this detail as `n` are with the usual. */
	steps(n: number, least = 2): number {
		return Math.max(least, Math.round(n * 2 ** ((this.detail - DETAIL) * 1.6)));
	}

	/** Dips in its colours at `t`, 0 the deepest, or in foam. */
	dye(t: number, light = 1): void {
		level[0] = clamp(t, 0, 1);
		this.colour(level, 0, this.ink);
		for (let q = 0; q < 3; q++) this.ink[q] *= light;
	}
	foam(light = 1): void {
		for (let q = 0; q < 3; q++) this.ink[q] = this.white[q] * light;
	}

	/** Where its line is at `u`, the way it goes and the way to its side. */
	frame(u: number, span = 0.02): { o: V; way: V; side: V } {
		const { line, room, side: to } = this;
		const near = clamp(u, span, 1 - span);
		line.at(clamp(u, 0, 1), room, 0);
		line.at(near - span, room, 3);
		line.at(near + span, room, 6);
		const way = unit([room[6] - room[3], 0, room[8] - room[5]]);
		return { o: [room[0], room[1], room[2]], way, side: [-way[2] * to, 0, way[0] * to] };
	}
	at(u: number, off: number, up = 0): V {
		const { o, side } = this.frame(u, clamp(Math.abs(off) / (this.long || 1) / 2, 0.02, 0.25));
		return [o[0] + side[0] * off, o[1] + up, o[2] + side[2] * off];
	}

	ball(p: V, across: number): void {
		if (across < 0.04) return;
		at15.set([...p, 1, 0, 0, 0, 1, 0, 0, 0, 1, across, across, across]);
		this.out.add(at15, 0, this.ink, BALL);
	}
	/** A round card standing along `way`; or lying flat, with none. */
	disc(p: V, across: number, thick: number, way?: V): void {
		if (way) at15.set([...p, ...unit(cross(UP, way)), ...UP, ...way, thick, across, across]);
		else at15.set([...p, 0, 1, 0, -1, 0, 0, 0, 0, 1, thick, across, across]);
		this.out.add(at15, 0, this.ink, CYLINDER);
	}
	/** A line over a surface that faces `up`, thin at both its ends. */
	thread(pts: readonly V[], wide: number, up: (i: number) => V = () => UP): void {
		const n = pts.length - 1;
		const [left, right] = edges(pts, (t) => wide * Math.sin(Math.PI * t) ** 0.7, up);
		left[0] = right[0] = pts[0];
		left[n] = right[n] = pts[n];
		strip(this.skin, left, right, this.off);
	}
	/** A blade that leaves `root` along `way`, falls over by `over` degrees and turns aside by `aside`, its broad side `roll` degrees up from level, and runs out in a point. */
	blade(
		root: V,
		way: V,
		{
			long,
			wide,
			over,
			aside,
			roll = 0,
		}: { long: number; wide: number; over: number; aside: number; roll?: number },
		thick: number,
	): { tip: V; way: V } {
		const n = 12;
		const start = unit(way);
		let lift = Math.asin(clamp(start[1], -1, 1));
		let heads = Math.atan2(start[2], start[0]);
		let going = start;
		// Lying level across, or rolled up on one of its edges.
		const across = (): V => {
			const flat: V = [-Math.sin(heads), 0, Math.cos(heads)];
			return roll ? turned(flat, cross(going, flat), roll) : flat;
		};
		const left: V[] = [add(root, across(), wide / 2)];
		const right: V[] = [add(root, across(), -wide / 2)];
		let p = root;
		for (let i = 1; i <= n; i++) {
			const t = i / n;
			// Later more than sooner, as what is thrown does.
			lift -= over * RAD * (t ** 2 - ((i - 1) / n) ** 2);
			heads += (aside * RAD) / n;
			const flat = Math.cos(lift);
			going = [Math.cos(heads) * flat, Math.sin(lift), Math.sin(heads) * flat];
			p = add(p, going, long / n);
			const w = (wide / 2) * (1 - t ** 1.7);
			left.push(add(p, across(), w));
			right.push(add(p, across(), -w));
		}
		this.skin.thick = thick;
		strip(this.skin, left, right, this.off);
		return { tip: p, way: going };
	}
}

type Sea = (w: Water, pts: readonly V[]) => void;

/**
 * A sea of many small waves: long rows that go one way, each rising and
 * sinking along its length, so that a wave has no beginning but where it comes
 * out of the water; and lower rows between them that go a little across.
 */
const chop: Sea = (w) => {
	const { size, long, spread, skin } = w;
	const wide = size * 5.2 * spread;
	const apart = (size * 2.55) / Math.sqrt(w.much);
	const rows = Math.max(2, Math.round((wide * 2) / apart));
	const n = w.steps(clamp((long / size) * 1.05, 6, 160), 6);
	/** How far down its feet go: only just under the water, which is clear enough to see more of them by. */
	const deep = 0.045 * size;
	skin.inwards = skin.thick / 2;
	// Across a row, from the foot of its back to that of its front: how far ahead and how high, and the colour up to the next.
	const cut = [
		[-2.2, 0, 0.2],
		[-1, 0.5, 0.42],
		[-0.28, 0.94, -1],
		[0.08, 1, 0.14],
		[0.26, 0.45, 0.22],
		[0.85, 0, 0],
	] as const;
	const last = cut.length - 1;
	const row = (lane: number, tall: number, across: number, k: number) => {
		// Fewer and lower to the sides and the ends of it all.
		const near = clamp((1.15 - Math.abs(lane)) * 1.8, 0.25, 1);
		const all = Array.from({ length: n + 1 }, (_, i) => {
			const u = i / n;
			const x = (u * long) / size;
			// Each row stands high where the one before it is low, only not to the letter.
			const turn = (x / 5.6 + (k % 2) * 0.5 + 1.1 * (w.drift(x / 5 + k * 9, 261) - 0.5)) * ROUND;
			const swell = 0.5 + 0.36 * Math.sin(turn) + 0.34 * (w.drift(x / 1.6 + k * 5, 262) - 0.5);
			const ends = soft(Math.min(u, 1 - u) * 5);
			// Above nought is out of the water.
			const h = size * tall * near * (1.4 * swell * ends - 0.26);
			const high = Math.max(0, h);
			const o =
				lane * wide +
				across * (u - 0.5) * long +
				size * 1.1 * (w.drift(x / 3.1 + k * 7, 263) - 0.5);
			// What stands higher is further on its way, so its crest is bowed.
			const on = o + 0.45 * high;
			// Where it sinks it narrows, and goes under in a point: no edge of it is left lying there.
			const through = 0.42 * size * tall * soft(high / (0.32 * size)) + 0.55 * high;
			return cut.map(([a, y]) =>
				w.at(u, on + a * through, y * high - deep * (1 - y * soft(high / (0.12 * size)))),
			);
		});
		const lines = cut.map((_, j) => all.map((one) => one[j]));
		const [c0] = w.f.pts;
		const under = (p: V) => p[1] - c0.p[1] < 0;
		const ordered = w.side > 0 ? [...lines].reverse() : lines;
		net(skin, ordered, (i, j) => {
			// What is all under water is not made, nor what would only join two waves there.
			const four = [ordered[i][j], ordered[i][j + 1], ordered[i + 1][j], ordered[i + 1][j + 1]];
			if (four.every(under)) return false;
			const tone = cut[w.side > 0 ? last - 1 - i : i][2];
			const top = Math.min(lines[3][j][1], lines[3][j + 1][1]) - c0.p[1];
			if (tone < 0 && top > 0.36 * size) w.foam();
			else w.dye((tone < 0 ? 0.55 : tone) + clamp(top / size, 0, 0.5) * 0.3);
			return true;
		});
	};
	for (let k = 0; k < rows; k++) {
		const lane = ((k + 0.5 + (w.luck(k, 264) - 0.5) * 0.35) / rows) * 2 - 1;
		row(lane, 0.8 + 0.4 * w.luck(k, 265), 0.12 * (w.luck(k, 266) - 0.5), k);
		if (k + 1 < rows)
			row(lane + 1 / rows, 0.42 + 0.16 * w.luck(k, 267), 0.3 * (w.luck(k, 268) - 0.5), k + 40);
	}
};

/** Spray the wind takes off a crest: veils that lift, stretch and fall, and drops further out. The wind blows to its side. */
const spray: Sea = (w) => {
	const { size, long, spread, skin } = w;
	const n = w.some(clamp((long / size) * 9, 6, 90));
	const gusts = (u: number) =>
		w.drift((u * long) / size / 0.7, 302) * Math.min(1, Math.min(u, 1 - u) * 6 + 0.15);
	const { thick } = skin;
	for (let k = 0; k < n; k++) {
		const u = clamp((k + 0.5 + (w.luck(k, 301) - 0.5)) / n, 0, 1);
		const gust = gusts(u);
		if (gust < 0.15) continue;
		const { o, way, side } = w.frame(u);
		const leave = unit(
			add(add(side, UP, 0.22 + 0.3 * w.luck(k, 304)), way, 0.55 + (w.luck(k, 305) - 0.5) * 0.4),
		);
		w.foam(1 - 0.08 * w.luck(k, 306));
		w.blade(
			add(o, leave, -0.02 * size),
			leave,
			{
				long: size * spread * (0.3 + 0.9 * gust) * (0.6 + 0.6 * w.luck(k, 303)),
				wide: size * (0.07 + 0.16 * w.luck(k, 307) * gust),
				over: 24 + 26 * w.luck(k, 308),
				aside: (w.luck(k, 309) - 0.5) * 20,
				roll: 30 + 45 * w.luck(k, 313),
			},
			thick,
		);
	}
	const drops = w.some(n * 0.8);
	w.foam();
	for (let k = 0; k < drops; k++) {
		const u = w.even(k, 310);
		const gust = gusts(u);
		if (gust < 0.25) continue;
		const { o, way, side } = w.frame(u);
		const t = w.even(k, 311) ** 0.7;
		const far = t * size * spread * (0.5 + 0.9 * gust);
		const p = add(add(add(o, side, far), UP, far * (0.42 - 0.4 * t)), way, far * 0.55);
		w.ball(
			add(p, UP, (w.luck(k, 312) - 0.3) * size * 0.07),
			size * (0.008 + 0.02 * (1 - t) * w.luck(k, 314)),
		);
	}
};

/** Water that runs up a beach in lobes, thin, with a rim of foam and what the waves before have left behind it. `rise` is how the beach climbs, and the beach is to its side. */
const wash: Sea = (w) => {
	const { f, size, long, spread, skin } = w;
	const lobes = Math.max(1, long / (size * 1.45 * spread));
	const front = (u: number) => {
		const x = u * lobes;
		const lobe = Math.abs(Math.sin(Math.PI * (x + 0.35 * w.drift(x * 1.3, 201)))) ** 0.55;
		const ends = soft(Math.min(1, Math.min(u, 1 - u) * 7) * 0.8 + 0.2);
		return size * (0.42 + 0.4 * lobe + 0.2 * w.drift(x * 1.4, 202)) * ends;
	};
	const { rise } = f.s;
	const at = (u: number, s: number, over = 0): V => {
		const x = front(u) * s;
		return w.at(
			u,
			x,
			Math.max(0, x) * rise + size * 0.008 * Math.sin(Math.PI * clamp(s, 0, 1)) + 0.1 + over,
		);
	};
	const n = w.steps(clamp(lobes * 11, 8, 160), 8);
	const us = Array.from({ length: n + 1 }, (_, i) => i / n);
	const rim = (u: number) => 1 - Math.min(0.12, (size * 0.05) / front(u));
	const rows = [
		() => 0,
		(u: number) => 0.34 + 0.2 * w.drift(u * lobes * 2, 203),
		() => 0.7,
		rim,
		() => 1,
	];
	const tones = [0.25, 0.55, 0.95, -1];
	skin.inwards = (-skin.thick / 2) * w.side;
	// Its rows go up the beach, so that a colour is one long band along it.
	net(
		skin,
		rows.map((row) => us.map((u) => at(u, row(u)))),
		(row) => {
			if (tones[row] < 0) w.foam();
			else w.dye(tones[row]);
			return true;
		},
	);
	skin.inwards = 0;
	w.foam();
	const { thick } = skin;
	skin.thick = Math.max(0.05, thick * 0.6);
	const left = w.some(lobes * 4);
	for (let k = 0; k < left; k++) {
		const s = 0.16 + 0.62 * ((k % 4) / 3) + 0.06 * w.luck(k, 206);
		const run = (0.35 + 0.4 * w.luck(k, 207)) / lobes;
		const from = clamp(
			(Math.floor(k / 4) + 0.1 + 0.5 * w.luck(k, 205)) / lobes / w.much,
			0,
			1 - run,
		);
		const all = Array.from({ length: 19 }, (_, i) => {
			const t = i / 18;
			return at(from + run * t, s + 0.07 * (w.drift(t * 4 + k * 5, 214) - 0.5), size * 0.012);
		});
		w.thread(all, size * 0.035 * (0.7 + 0.6 * w.luck(k, 208)));
	}
	const beads = w.some(lobes * 7);
	for (let k = 0; k < beads; k++) {
		const u = 0.03 + 0.94 * w.even(k, 211);
		w.disc(at(u, 1.03 + 0.05 * w.luck(k, 212)), size * (0.02 + 0.045 * w.luck(k, 213) ** 2), 0.12);
	}
	skin.thick = thick;
};

/** The burst of a wave on a rock: blades of water thrown up and out in families, falling over at their tips. It faces the way it was drawn, all round where it was only tapped. */
const burst: Sea = (w, pts) => {
	const { size: H, spread, skin } = w;
	const [c, to] = [pts[0], pts[pts.length - 1]];
	const faces = pts.length > 1 ? Math.atan2(to[2] - c[2], to[0] - c[0]) : Math.PI / 2;
	const fan = (pts.length > 1 ? 190 : 330) * RAD;
	const { thick } = skin;
	const tips: { tip: V; way: V }[] = [];
	const family = (count: number, long: number, wide: number, lean: number, c0: number) => {
		const n = w.some(count);
		for (let k = 0; k < n; k++) {
			const q = c0 + k;
			const a = faces + ((k + 0.5 + (w.luck(q, 227) - 0.5) * 0.9) / n - 0.5) * fan;
			const outward: V = [Math.cos(a), 0, Math.sin(a)];
			const way = unit(add(UP, outward, Math.tan((lean + 18 * w.luck(q, 226)) * RAD) * spread));
			w.dye(clamp(0.35 + 0.75 * w.luck(q, 221), 0, 1));
			const root = add(add(c, outward, H * (0.1 + 0.14 * w.luck(q, 222)) * spread), UP, -0.03 * H);
			const one = w.blade(
				root,
				way,
				{
					long: H * long * (0.75 + 0.5 * w.luck(q, 225)),
					wide: H * wide * (0.8 + 0.4 * w.luck(q, 220)),
					over: 20 + 70 * w.luck(q, 223),
					aside: (w.luck(q, 224) - 0.5) * 50,
				},
				Math.max(thick, H * wide * 0.16),
			);
			if (long > 0.4) tips.push(one);
		}
	};
	family(9, 1, 0.2, 8, 0);
	family(14, 0.56, 0.15, 20, 30);
	family(18, 0.28, 0.11, 38, 70);
	w.foam();
	const drops = w.some(34);
	for (let k = 0; k < drops; k++) {
		const { tip, way } = tips[k % tips.length];
		const p = add(
			add(tip, way, H * 0.2 * w.even(k, 234)),
			[w.even(k, 235) - 0.5, w.even(k, 236) - 0.35, w.even(k, 237) - 0.5],
			H * 0.2,
		);
		if (p[1] > c[1]) w.ball(p, H * (0.014 + 0.035 * w.even(k, 238) ** 2));
	}
	// Foam it falls back into, in rounds about its foot.
	const rounds = w.some(18);
	for (let k = 0; k < rounds; k++) {
		const a = faces + ((k + 0.6 * w.luck(k, 239)) / rounds - 0.5) * Math.min(ROUND, fan * 1.1);
		const r = H * (0.1 + 0.08 * w.luck(k, 240));
		const far = H * (0.3 + 0.1 * w.luck(k, 241)) * spread;
		w.disc(add(c, [Math.cos(a), 0, Math.sin(a)], far), r * 2, 0.16 + 0.05 * (k % 3));
	}
};

/** Water going round and down: arms wound in, foam along them, and a lip round it that stands out of the sea. */
const whirl: Sea = (w, [c]) => {
	const { size: R, spread, skin } = w;
	const lip = R * 0.13 * spread;
	// What stands out of one of its long thin pieces is seen as a line.
	skin.give = 0.004 * R;
	const go = (u: number, s: number, over = 0): V => {
		// `s` 0 at the outer edge, 1 at the hole.
		const r = R * (0.04 + 0.96 * (1 - s) ** 0.9);
		// It winds only past its lip: outside that it slopes down to the sea.
		const a = (u + 0.82 * Math.max(0, s - 0.14) ** 1.05) * ROUND * w.side;
		const y = s < 0.22 ? lip * soft(s / 0.22) : lip * (1 - ((s - 0.22) / 0.78) ** 0.75 * 0.98);
		return [c[0] + Math.cos(a) * r, c[1] + y - 0.05 + over, c[2] + Math.sin(a) * r];
	};
	skin.inwards = (skin.thick / 2) * w.side;
	const n = w.steps(28, 14);
	const m = w.steps(7, 5);
	// A row is a way in, all of them cut at the same places.
	const s = Array.from({ length: m + 1 }, (_, j) =>
		j < 2 ? j * 0.22 : 0.22 + 0.78 * ((j - 1) / (m - 1)) ** 0.85,
	);
	const rows = Array.from({ length: n + 1 }, (_, i) => s.map((v) => go((i % n) / n, v)));
	const arms = 4;
	net(skin, rows, (i, j) => {
		const v = (s[j] + s[j + 1]) / 2;
		const arm = ((i * arms) / n) % 1;
		if (arm < 0.26 && v > 0.16 && v < 0.9) w.foam(1 - 0.12 * v);
		else w.dye(v < 0.2 ? 0.62 + v : 0.95 * (1 - v) ** 0.9 + 0.12 * Math.sin(arm * Math.PI));
		return true;
	});
	// Threads of foam that go in faster than the water does.
	w.foam();
	skin.inwards = 0;
	const { thick } = skin;
	skin.thick = Math.max(0.05, thick * 0.6);
	const threads = w.some(14);
	for (let k = 0; k < threads; k++) {
		const u = w.even(k, 254);
		const from = 0.24 + 0.36 * w.luck(k, 255);
		const to = Math.min(0.95, from + 0.18 + 0.22 * w.luck(k, 256));
		const all = Array.from({ length: 25 }, (_, i) => {
			const v = from + ((to - from) * i) / 24;
			return go(u + 0.05 * (v - from), v, R * 0.022);
		});
		w.thread(all, R * (0.014 + 0.012 * w.luck(k, 257)));
	}
	skin.thick = thick;
};

/** Bands of colour lying beside each other that swing up with the stroke and roll in at its end. */
const ribbon: Sea = (w) => {
	const { size: H, long, spread, skin } = w;
	// Along its line and up: a rise, and then a roll at the top of it.
	const roll = H * 0.34;
	const flat: [x: number, y: number][] = [];
	const from = Math.max(0, long - roll * 1.1);
	for (let i = 0; i <= 60; i++) {
		const t = i / 60;
		flat.push([from * t, H * (0.07 + 0.93 * soft(t ** 1.25))]);
	}
	const [ex, ey] = flat[60];
	for (let i = 1; i <= 46; i++) {
		const a = i * 0.21;
		const q = roll * (1 - i / 56);
		flat.push([ex + Math.sin(a) * q, ey - roll + Math.cos(a) * q]);
	}
	const n = flat.length - 1;
	const bands = Math.max(2, Math.round(6 * w.much));
	const wide = H * 0.085 * spread;
	const { o: end, way } = w.frame(1);
	const place = ([x, y]: readonly [number, number], out: number): V => {
		const u = x / long;
		const p = u <= 1 ? w.at(u, out, y) : add(add(end, way, x - long), UP, y);
		return u <= 1 ? p : add(p, w.frame(1).side, out);
	};
	const { thick } = skin;
	for (let k = 0; k < bands; k++) {
		// Each lies under the last, sets out later and ends sooner.
		const first = Math.round(n * 0.05 * k * (0.6 + 0.8 * w.luck(k, 321)));
		const last = Math.round(n * (1 - 0.055 * k));
		const left: V[] = [];
		const right: V[] = [];
		for (let i = first; i <= last; i++) {
			const [a, b] = [flat[Math.max(0, i - 1)], flat[Math.min(n, i + 1)]];
			const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
			const under = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
			const t = i / n;
			const each = wide * (t < 0.62 ? 1 : Math.max(0.12, 1 - (t - 0.62) * 2.3));
			const runs = Math.min(1, (i - first) / 12, (last - i) / 9);
			const out = -k * 0.03 * H;
			const edge = (far: number) =>
				place([flat[i][0] + under[0] * far, flat[i][1] + under[1] * far], out);
			left.push(edge(each * k));
			right.push(edge(each * (k + runs)));
		}
		if (k === 0) w.foam();
		else w.dye(1 - k / (bands - 1));
		skin.thick = Math.max(thick, H * (0.16 - 0.014 * k));
		strip(skin, left, right, w.off);
	}
	skin.thick = thick;
};

/** Waves as cut from card and stood one behind another: each sheet its own colour, its crests curled. */
const paper: Sea = (w) => {
	const { size: H0, long: L, spread, skin } = w;
	const sheets = Math.max(1, Math.round(4 * w.much));
	for (let k = 0; k < sheets; k++) {
		const off = -k * H0 * 0.6 * spread;
		const H = H0 * (0.62 + (0.72 * k) / sheets);
		const n = Math.max(1, Math.round(L / (H0 * 1.7 * (0.85 + 0.12 * k))));
		const wide = L / n;
		const shift = (k * 0.37) % 1;
		for (let i = -1; i <= n; i++) {
			const x0 = (i + shift) * wide;
			const h = H * (0.75 + 0.45 * w.luck(i + 5, 331 + k));
			const inside = (x: number) => (x0 + x * wide) / L;
			if (inside(1) <= 0.01 || inside(0) >= 0.99) continue;
			const p = (x: number, y: number, out = 0): V => {
				const u = clamp(inside(x), 0, 1);
				const ends = soft(Math.min(1, Math.min(u, 1 - u) * 9));
				return w.at(u, off + out, Math.max(-0.04 * H0, y * h * ends));
			};
			skin.thick = Math.max(0.1, H0 * 0.045);
			w.dye(sheets > 1 ? k / (sheets - 1) : 0.4);
			// A long slope up to the crest and a scooped front, cut where they bend.
			const slope = Array.from({ length: 13 }, (_, j) => (j / 12) * 0.72);
			const top = (x: number) => 0.12 + 0.88 * soft((x / 0.72) ** 1.25);
			const front = Array.from({ length: 9 }, (_, j) => j / 8);
			const fall = (t: number) => [0.72 + 0.28 * t ** 1.8, 0.12 + 0.5 * (1 - t) ** 2.2] as const;
			strip(
				skin,
				slope.map((x) => p(x, -0.1)),
				slope.map((x) => p(x, top(x))),
				w.off,
			);
			strip(
				skin,
				front.map((t) => p(fall(t)[0], -0.1)),
				front.map((t) => p(...fall(t))),
				w.off,
			);
			const u = inside(0.72);
			if (u < 0.05 || u > 0.95) continue;
			// The curl: a band that goes round inside itself.
			const { way } = w.frame(u);
			const r = h * 0.21;
			const mid = add(p(0.72, 1), UP, -r * 1.05);
			const turns = 30;
			const ring = (j: number, less: boolean): V => {
				const g = -0.5 + (j / turns) * 5.06;
				const q =
					r * (1.12 - (0.72 * j) / turns) -
					(less ? r * 0.5 * (1 - (j / turns) ** 1.5) + 0.02 * r : 0);
				return add(add(mid, way, Math.sin(g) * q), UP, Math.cos(g) * q);
			};
			const all = Array.from({ length: turns + 1 }, (_, j) => j);
			strip(
				skin,
				all.map((j) => ring(j, true)),
				all.map((j) => ring(j, false)),
				w.off,
			);
			// A line of light along its back.
			w.foam();
			skin.thick = Math.max(0.12, H0 * 0.055);
			const back = slope.slice(3);
			strip(
				skin,
				back.map((x) => p(x, top(x) - 0.05 - 0.13 * (x / 0.72))),
				back.map((x) => p(x, top(x) - 0.05)),
				w.off,
			);
		}
	}
};

/** The same cards cut as fish scales: arches in arches, each row standing before the gaps of the one behind. */
const scales: Sea = (w) => {
	const { size, long: L, spread, skin } = w;
	const R = size / 2;
	const rows = Math.max(1, Math.round(5 * w.much));
	const n = Math.max(1, Math.floor(L / size));
	const each = L / n;
	const thick = Math.max(0.08, 0.035 * size);
	for (let k = 0; k < rows; k++)
		for (let i = 0; i < n + (k % 2 ? 1 : 0); i++) {
			const x = (i + (k % 2 ? 0 : 0.5)) * each;
			const near = Math.min(x, L - x) / L;
			// Rows run out to the sides as a sea does.
			if (near < 0.05 * k - 0.02) continue;
			const u = clamp(x / L, 0, 1);
			const { way, side } = w.frame(u);
			const mid = w.at(u, -k * size * 0.1 * spread, k * R * 0.52 - R * 0.35);
			// Whole discs one in front of another: their lower halves are behind the row before, or under the water.
			[1, 0.76, 0.54, 0.32].forEach((r, ring) => {
				if (ring % 2) w.foam();
				else w.dye((k / Math.max(1, rows - 1)) * 0.8);
				w.disc(add(mid, side, ring * 0.012 * size), r * size, thick, way);
			});
		}
	skin.thick = thick;
};

const KINDS: Readonly<Record<SeaKind, Sea>> = {
	chop,
	spray,
	wash,
	burst,
	whirl,
	ribbon,
	paper,
	scales,
};

/** Those that stand at one place, and a second is only which way: all others go along a line. */
export const SEA_PLACED: Readonly<Partial<Record<SeaKind, "at" | "from">>> = {
	burst: "from",
	whirl: "at",
};

/** The pieces of such water, added to `out` in its own space. */
export function seaPieces(f: SeaShape, out: PieceWriter): void {
	const w = new Water(f, out);
	const { kind } = f.s;
	if (!SEA_PLACED[kind] && w.long < 0.2) return;
	KINDS[kind](
		w,
		f.pts.map(({ p }) => [p[0], p[1], p[2]]),
	);
}
