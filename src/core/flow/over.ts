/**
 * Cloth thrown over a rail. A line drawn down across something thin that it
 * is over at the top, a railing, a beam or a branch, is laid as cloth would
 * lie: it falls some way behind, goes over the top, and hangs in front by its
 * own weight, clear of whatever stands out under it, its lower edge free. It
 * is a line like any other afterwards: its points say all of it.
 */

import type { Ground } from "./drape.js";
import { add, cross, dot, length, sub, unit } from "./hang.js";
import { lockLuck, lockSide } from "./locks.js";
import type { Parted, PathPoint, PathShape, PathStyle, Vec } from "./recipe.js";
import { outOf } from "./transform.js";

const UP: Vec = [0, 1, 0];
/** Studs: how far before and behind the line a rail is looked for, how thick it may be, and how much higher than the line's start its top. */
const REACH = 2.5;
const THIN = 1.9;
const HIGHER = 1.2;
/** Of a line's length, how much of it goes down, for it to be thrown over something. */
const DOWN = 0.6;
/** Of how far it hangs in front, how far it does behind; and the least and the most of that, studs. */
const BEHIND = { share: 0.38, least: 0.9, most: 5 };
/** How far off what it hangs before it is, past half its thickness, studs. */
const CLEAR = 0.05;

/** What a line goes over: the middle of its top there, the way out to the front, the way along it, and how far it is through. */
interface Rail {
	top: Vec;
	n: Vec;
	along: Vec;
	deep: number;
}

/** Half of how wide a line of `s` is, all its strands. */
const halfOf = (s: PathStyle, by: number): number =>
	((s.locks > 1 ? s.spread : 0) + Math.max(s.w0, s.w1, s.w2) * by) / 2;

/** Where over the width of cloth a rail is measured, of half of that. */
const ACROSS = [0, -0.4, 0.4, -0.8, 0.8];

/** The rail that `spots`, a line from its top down, is drawn across by cloth `half` as wide to each side; null for none. */
function railUnder(ground: Ground, spots: readonly Vec[], face: Vec, half: number): Rail | null {
	const flat = unit([face[0], 0, face[2]]);
	const back = flat.map((v) => -v) as Vec;
	const [high, low] = [spots[0][1], spots[spots.length - 1][1]];
	const right = unit(cross(UP, flat));
	/** What is met level with `p`: its top there, and how far it is through. */
	const measured = (p: Vec) => {
		const met = ground(add(p, flat, REACH), back, REACH * 2);
		// Its top, just inside the face that was met.
		const top = met && ground(add(add(met.p, back, 0.06), UP, HIGHER), [0, -1, 0], HIGHER + 0.6);
		if (!met || !top || top.n[1] < 0.7) return null;
		const y = top.p[1];
		/** From either side, how far back from the face that was met what faces that way is. */
		const side = (way: Vec) => {
			const from = add([met.p[0], y - 0.07, met.p[2]], way, -THIN * 1.5);
			const hit = ground(from, way, THIN * 1.5 + 0.2);
			return hit && dot(sub(hit.p, met.p), back);
		};
		const [front, rear] = [side(back), side(flat)];
		const deep = front === null || rear === null ? 0 : rear - front;
		if (front === null || !(deep > 0.02 && deep < THIN)) return null;
		const n = unit([met.n[0], 0, met.n[2]]);
		return { y, deep, n: dot(n, flat) > 0.5 ? n : flat, p: add(met.p, back, front + deep / 2) };
	};
	for (const p of spots) {
		if (!measured(p)) continue;
		// The rail, and not the knob of a post it is on: what most of its width goes over.
		const all = ACROSS.flatMap((aside) => {
			for (let fall = 0; fall <= HIGHER; fall += 0.2) {
				const one = measured(add(add(p, right, aside * half), UP, -fall));
				if (one) return [one];
			}
			return [];
		});
		all.sort((a, b) => a.y - b.y);
		const { y, deep, n, p: middle } = all[(all.length - 1) >> 1];
		if (y > high + HIGHER || y < low + 0.8) return null;
		return { top: [middle[0], y, middle[2]], n, along: unit(cross(UP, n)), deep };
	}
	return null;
}

/** How far out from the middle of `rail` cloth is at each of `falls` below its top, the way `n`: over what stands out there, straight from one such place to the next. */
function hangsClear(
	ground: Ground,
	{ top, along, deep }: Rail,
	n: Vec,
	falls: readonly number[],
	half: number,
	clear: number,
): number[] {
	const far = deep / 2 + REACH;
	const back = n.map((v) => -v) as Vec;
	const own = deep / 2 + clear;
	const outs = falls.map((fall) => {
		let out = own;
		for (const aside of [-0.9, -0.45, 0, 0.45, 0.9]) {
			const from = add(add(add(top, along, aside * half), n, far), UP, -fall);
			const hit = ground(from, back, far);
			const at = hit ? far - length(sub(hit.p, from)) : 0;
			// Right before it there is something else: that is not hung over.
			if (at < far - 0.05) out = Math.max(out, at + clear);
		}
		return out;
	});
	// As a string would go down it, from the top: it is led out, and falls straight from what is furthest out.
	const string = [0];
	for (let i = 1; i < outs.length; i++) {
		while (string.length > 1) {
			const [a, b] = string.slice(-2);
			if ((outs[b] - outs[a]) * (falls[i] - falls[a]) > (outs[i] - outs[a]) * (falls[b] - falls[a]))
				break;
			string.pop();
		}
		string.push(i);
	}
	const now = [...outs];
	let k = 0;
	for (let i = 0; i < outs.length; i++) {
		while (k < string.length - 2 && string[k + 1] < i) k++;
		const [a, b] = [string[k], string[k + 1] ?? string[k]];
		const t = b === a ? 0 : (falls[i] - falls[a]) / (falls[b] - falls[a]);
		now[i] = outs[a] + (outs[b] - outs[a]) * t;
		if (i > 0) now[i] = Math.max(now[i], now[i - 1]);
	}
	return now;
}

/** One place of the cloth: out from the middle of the rail, and up from its top; the way it faces, and how long its pieces are. */
type Fold = readonly [
	out: number,
	up: number,
	face: readonly [out: number, up: number],
	piece: number,
];

/**
 * `path`, in the world, thrown over what it was drawn across, or null where it
 * was not drawn down over anything it could be.
 */
export function thrownOver(path: PathShape, ground: Ground): PathShape | null {
	const { s, closed } = path;
	if (closed || path.pts.length < 2) return null;
	const pts = path.pts.map((q) => ({ ...q, p: outOf(path, q.p) }));
	if (pts[0].p[1] < pts[pts.length - 1].p[1]) pts.reverse();
	const far = [0];
	for (let i = 1; i < pts.length; i++) far.push(far[i - 1] + length(sub(pts[i].p, pts[i - 1].p)));
	const whole = far[far.length - 1];
	const [first, last] = [pts[0].p, pts[pts.length - 1].p];
	if (whole < 1 || first[1] - last[1] < whole * DOWN) return null;
	const at = (d: number): Vec => {
		let i = 1;
		while (i < pts.length - 1 && far[i] < d) i++;
		const t = (d - far[i - 1]) / (far[i] - far[i - 1] || 1);
		return pts[i - 1].p.map((v, q) => v + (pts[i].p[q] - v) * t) as Vec;
	};
	const steps = Math.min(80, Math.ceil(whole / 0.15));
	const spots = Array.from({ length: steps + 1 }, (_, i) => at((whole * i) / steps));
	const by = pts.reduce((sum, q) => sum + (q.w ?? 1), 0) / pts.length;
	const half = halfOf(s, by);
	const rail = railUnder(ground, spots, path.face, half);
	if (!rail) return null;

	const { top, n, along, deep } = rail;
	const over = s.thick / 2;
	const clear = over + CLEAR;
	const front = top[1] - last[1];
	// What was drawn above the rail goes down behind it.
	const wanted = Math.max(first[1] - top[1], front * BEHIND.share, BEHIND.least);
	const behind = n.map((v) => -v) as Vec;
	const under = ground(add(add(top, behind, deep / 2 + clear + 0.3), UP, -0.1), [0, -1, 0], 12);
	const room = under ? top[1] - under.p[1] - 0.12 : 12;
	const rear = Math.min(wanted, BEHIND.most, Math.max(0.3, room));
	const falls = (long: number) => {
		const m = Math.max(3, Math.min(14, Math.ceil(long / 0.6)));
		return Array.from({ length: m + 1 }, (_, i) => 0.12 + ((long - 0.12) * i) / m);
	};
	const [infront, inback] = [falls(front), falls(rear)];
	const outs = hangsClear(ground, rail, n, infront, half, clear);
	const ins = hangsClear(ground, rail, behind, inback, half, clear);
	const edge = deep / 2;
	// Where it turns its pieces are as long as the rail is thick, or it would go over that in one.
	const SHORT = Math.min(1, Math.max(0.3, deep * 0.6) / Math.max(0.05, s.piece * (1 - s.overlap)));
	const folds: Fold[] = [
		...inback.map((fall, i): Fold => [-ins[i], -fall, [-1, 0], i < 1 ? SHORT : 1]).reverse(),
		[-edge * 0.95, clear, [-0.5, 0.85], SHORT],
		[edge * 0.95, clear, [0.5, 0.85], SHORT],
		// It swings out a little, and back in to its free edge.
		...infront.map((fall, i): Fold => {
			const t = i / (infront.length - 1);
			return [
				outs[i] + 0.16 * Math.sin(Math.PI * t * 1.15) * Math.min(1, front / 4),
				-fall,
				[1, 0],
				i < 1 ? SHORT : 1,
			];
		}),
	];
	// Where it went over it: from there it hangs straight down.
	const crosses = spots.find((p) => p[1] <= top[1]) ?? first;
	const base = add(top, along, dot(sub(crosses, top), along));
	const place = (out: number, up: number) => add(add(base, n, out), UP, up);
	// One cloth is as wide and as thick all the way: what the pen said of that, taken together.
	const all = (key: "w" | "thick" | "piece") => {
		const mean = pts.reduce((sum, q) => sum + (q[key] ?? 1), 0) / pts.length;
		return Math.abs(mean - 1) > 0.01 ? { [key]: mean } : {};
	};
	const says = { ...all("w"), ...all("thick") };
	const { piece: own = 1 }: { piece?: number } = all("piece");
	const laid = folds.map(([out, up, face, piece]): PathPoint => {
		return {
			...says,
			p: place(out, up),
			n: unit(add(n.map((v) => v * face[0]) as Vec, UP, face[1])),
			...(piece === 1 && own === 1 ? {} : { piece: Math.max(0.25, piece * own) }),
		};
	});
	const parted = foldsIn(laid, s, inback.length + 2, path.seed ?? 0);
	const { o: _, r: __, parted: ___, ...rest } = path;
	return { ...rest, face: laid[0].n as Vec, pts: laid, ...(parted ? { parted } : {}) };
}

/** Degrees the strands of cloth are turned to and fro at its free edge: beside each other their edges still meet. */
const PLEAT = 24;
/** Folds that open towards its lower edge, for cloth of several strands side by side: from the point `from` on it hangs in front. */
function foldsIn(
	pts: readonly PathPoint[],
	s: PathStyle,
	from: number,
	seed: number,
): Parted | undefined {
	const locks = Math.round(s.locks);
	if (locks < 2 || !s.abreast) return undefined;
	const far = [0];
	for (let i = 1; i < pts.length; i++) far.push(far[i - 1] + length(sub(pts[i].p, pts[i - 1].p)));
	const long = far[far.length - 1];
	const strands = Array.from({ length: locks }, (_, k) => {
		const { u, j, short } = lockLuck(seed, k, s);
		// Only what hangs in front is torn off short.
		const ends = far[from] + (long - far[from]) * short;
		const own = [...far.filter((d) => d < ends - 0.05), ends];
		return own.flatMap((d) => {
			const t = Math.max(0, (d - far[from]) / (long - far[from]));
			const open = t * t * (3 - 2 * t);
			return [d / long, lockSide(s, k, u, j, d / long), 0, 0, (k % 2 ? -1 : 1) * PLEAT * open];
		});
	});
	return { of: pts.length, long, strands };
}
