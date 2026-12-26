/**
 * Finds what holds up a line that hangs, and keeps it with the line: what is
 * above each of its copies, and what its ends are on or near. How that is
 * drawn is `hang.ts`'s.
 *
 * A line that lies on the underside of something is put right against it, and
 * its copies hang as far below as their cords are long. Anywhere else a copy
 * stays where it was drawn, and its cord is as long as it takes; but under a
 * low ceiling it comes down, so that it has a cord at all.
 */

import type { Ground } from "./drape.js";
import { add, cross, dot, type Hanging, hangsEach, length, stringEnds, sub, unit } from "./hang.js";
import { lineFrames, tipCopies } from "./paths.js";
import {
	FLOW_COUNTS,
	type Grip,
	type Hang,
	type Hung,
	OFF,
	type PathPoint,
	type PathShape,
	type Round,
	type Tips,
	type Vec,
} from "./recipe.js";
import { holdTip } from "./tips.js";
import { into, outOf, shapeAxes } from "./transform.js";

const UP: Vec = [0, 1, 0];
/** How far an end reaches to something beside it, studs: past this it hangs from above, or stands on a post. */
const ARM = 1.6;
/** How near something a line between its ends touches it, past its own half width; and how far apart two ties are. */
const TOUCH = 0.25;
const TIES = 4;
/** The thickest thing a cord goes round. */
const GIRTHS = [0.3, 0.6, 1.2, 2.4] as const;
/** What a cord can hang from faces down at least so much. */
const DOWN = -0.15;

/** Every way there is to look for what is near: along the edges, faces and corners of a cube. */
const WAYS: readonly Vec[] = [-1, 0, 1].flatMap((x) =>
	[-1, 0, 1].flatMap((y) => [-1, 0, 1].flatMap((z) => (x || y || z ? [unit([x, y, z])] : []))),
);

/** The nearest place on anything within `most` of `e`. `along`: the way a line goes from there, whose end may be inside what it was drawn to. */
function nearest(ground: Ground, e: Vec, most: number, along?: Vec): Grip | null {
	let best: Grip | null = null;
	let least = most;
	const look = (from: Vec, way: Vec, far: number) => {
		const hit = ground(from, way, far);
		if (!hit) return null;
		const d = length(sub(hit.p, e));
		// Of two as near, the first: a hair more or less is no other one.
		if (d < least - 0.01) {
			least = d;
			best = { p: hit.p, n: unit(hit.n) };
		}
		return hit;
	};
	const all = (from: Vec) => {
		for (const way of WAYS) {
			const hit = look(from, way, most);
			// Straight to the face it is on, from there.
			if (hit) look(from, unit(hit.n).map((v) => -v) as Vec, most);
		}
	};
	all(e);
	// From inside a thing nothing is seen of it: from a little way along the line, too, and from just over it.
	if (along) all(add(e, along, 0.35));
	if (!best) all(add(e, UP, 0.06));
	return best;
}

/** How far it is from `c` to the outside of what is there, the way `way`; null where it goes on further than a cord goes round. */
function outside(ground: Ground, c: Vec, way: Vec): number | null {
	for (const far of GIRTHS) {
		const back = way.map((v) => -v) as Vec;
		const hit = ground(add(c, way, far), back, far - 0.005);
		if (hit && dot(hit.n, way) > 0.6) return far - length(sub(hit.p, add(c, way, far)));
	}
	return null;
}

/** What a cord goes round to be tied at `grip`: a post, a rail or a beam. */
function roundOf(ground: Ground, { p, n }: Grip): Round | undefined {
	const side = Math.abs(n[1]) < 0.7 ? unit(cross(n, UP)) : null;
	const ways: Vec[] = side ? [UP, side] : [[1, 0, 0], [0, 0, 1], unit([1, 0, 1]), unit([1, 0, -1])];
	const back = n.map((v) => -v) as Vec;
	const deep = outside(ground, add(p, n, -0.01), back);
	if (deep === null) return undefined;
	const middle = add(p, n, -(deep + 0.01) / 2);
	let best: Round | undefined;
	for (const way of ways) {
		const a = unit(
			sub(
				way,
				n.map((v) => v * dot(way, n)),
			),
		);
		const b = cross(a, n);
		const [one, two] = [
			outside(ground, middle, b),
			outside(ground, middle, b.map((v) => -v) as Vec),
		];
		if (one === null || two === null) continue;
		const s: [number, number] = [deep + 0.01, one + two];
		if (best && best.s[1] <= s[1]) continue;
		const o = add(middle, b, (one - two) / 2);
		const corner = outside(ground, o, unit(add(n, b)));
		const round =
			Math.abs(s[0] - s[1]) < 0.06 * s[0] && corner !== null && corner < (s[0] / 2) * 1.15;
		best = { o, a, n, s, ...(round ? { round: true as const } : {}) };
	}
	return best;
}

const mounted = (ground: Ground, hang: Hang, grip: Grip): Grip => {
	const round = hang.mount === "knot" ? roundOf(ground, grip) : undefined;
	return round ? { ...grip, round } : grip;
};

/** What is straight above `e`, seen from `under` below it. */
function above(ground: Ground, e: Vec, reach: number, under = 0): Grip | null {
	const hit = ground(add(e, UP, -under), UP, reach + under);
	return hit && hit.n[1] < DOWN ? { p: hit.p, n: unit(hit.n) } : null;
}

/** What holds a line's end at `e`: what it is on or near, else what is above it, else the ground under it. */
function heldAt(ground: Ground, hang: Hang, e: Vec, along: Vec): Grip | undefined {
	const near = nearest(ground, e, ARM, along);
	if (near) return mounted(ground, hang, near);
	const top = above(ground, e, hang.reach);
	if (top) return { ...mounted(ground, hang, top), by: "cord" };
	if (!hang.posts) return undefined;
	const foot = ground(e, [0, -1, 0], hang.reach);
	return foot && foot.n[1] > 0.3 ? { p: foot.p, n: unit(foot.n), by: "post" } : undefined;
}

/** What held an end before, where that is still over or under it: Terrain is not always there to be felt for. */
const still = (
	was: Grip | undefined,
	e: Vec,
	{ out }: Places,
	{ posts }: Hang,
): Grip | undefined => {
	if (!was?.by || (was.by === "post" && !posts)) return undefined;
	const p = out(was.p);
	return Math.hypot(p[0] - e[0], p[2] - e[2]) < 0.5 ? was : undefined;
};

/** `path` in the world, and back. */
function placesOf(path: PathShape) {
	const [x, y, z] = shapeAxes(path);
	return {
		out: (p: Vec): Vec => outOf(path, p),
		back: (p: Vec): Vec => into(path, p),
		turned: (n: Vec): Vec => [dot(x, n), dot(y, n), dot(z, n)],
		faced: (n: Vec): Vec => add(add([x[0] * n[0], x[1] * n[0], x[2] * n[0]], y, n[1]), z, n[2]),
	};
}
type Places = ReturnType<typeof placesOf>;

const gripIn = <G extends Grip>({ back, turned }: Places, grip: G): G => ({
	...grip,
	p: back(grip.p),
	n: turned(grip.n),
	...(grip.round
		? {
				round: {
					...grip.round,
					o: back(grip.round.o),
					a: turned(grip.round.a),
					n: turned(grip.round.n),
				},
			}
		: {}),
});

/** A line on the underside of something, right against that. */
function raised(path: PathShape, ground: Ground, places: Places): PathShape | null {
	const { pts, s } = path;
	if (!s.lie || s.lie === "free") return null;
	const down = pts.filter(({ n }) => n && places.faced(n)[1] < -0.5).length;
	if (down < pts.length / 2) return null;
	const far = (s.off ?? OFF) + 2;
	return {
		...path,
		pts: pts.map((q) => {
			const p = places.out(q.p);
			const top = above(ground, p, far, 0.2);
			return top ? { ...q, p: places.back(top.p) } : q;
		}),
	};
}

/** How far along a line is looked for what it is to go over, studs either way. */
const ROUND_ABOUT = 3;
/** A line drawn on a floor, as high over that as it is to be: over what stands on it too, and with no steps. */
function lifted(path: PathShape, ground: Ground, places: Places, high: number): PathShape {
	const { pts, s } = path;
	const off = s.lie === "over" ? (s.off ?? OFF) : 0;
	const at = pts.map(({ p }) => places.out(p));
	const floors = pts.map(({ n }, i) => {
		if (!n || places.faced(n)[1] < 0.5) return null;
		return ground(add(at[i], UP, 0.1), [0, -1, 0], off * 2 + 2)?.p[1] ?? null;
	});
	if (floors.filter((y) => y !== null).length < pts.length / 2) return path;
	const about = (list: readonly (number | null)[], i: number) =>
		list.filter(
			(y, j): y is number =>
				y !== null && Math.hypot(at[j][0] - at[i][0], at[j][2] - at[i][2]) <= ROUND_ABOUT,
		);
	const tops = floors.map((y, i) => (about(floors, i).length ? Math.max(...about(floors, i)) : y));
	return {
		...path,
		pts: pts.map((q, i) => {
			const near = about(tops, i);
			if (near.length === 0) return q;
			const y = near.reduce((sum, v) => sum + v, 0) / near.length + high;
			return { ...q, p: places.back([at[i][0], y, at[i][2]]) };
		}),
	};
}

/** Whether a line was drawn on a wall. */
const isBefore = ({ pts }: PathShape, places: Places): boolean =>
	pts.filter(({ n }) => n && Math.abs(places.faced(n)[1]) < 0.5).length >= pts.length / 2;

/** A line drawn on a wall, as near to that as its copies may be. */
function before(path: PathShape, ground: Ground, places: Places): PathShape | null {
	const { pts, s } = path;
	if (!s.lie || s.lie === "free") return null;
	if (!isBefore(path, places)) return null;
	const tips = s.tips as Tips;
	const clear =
		0.2 +
		Math.max(
			...tips.list.map((tip) => Math.hypot(...holdTip(tip, tips).box.filter((_, i) => i !== 1))),
		) /
			2;
	return {
		...path,
		pts: pts.map((q) => {
			if (!q.n) return q;
			const n = places.faced(q.n);
			const hit = ground(places.out(q.p), n.map((v) => -v) as Vec, (s.off ?? OFF) + 2);
			return hit ? { ...q, p: places.back(add(hit.p, n, clear)) } : q;
		}),
	};
}

/** The wall `head` is before: behind the point of `path` it is nearest to. */
function wallBy(ground: Ground, path: PathShape, head: Vec, places: Places): Grip | null {
	let best: Vec | null = null;
	let least = Number.POSITIVE_INFINITY;
	for (const { p, n } of path.pts) {
		const d = length(sub(places.out(p), head));
		if (!n || d >= least) continue;
		[least, best] = [d, places.faced(n)];
	}
	if (!best) return null;
	const hit = ground(head, best.map((v) => -v) as Vec, 4);
	return hit && Math.abs(hit.n[1]) < 0.4 ? { p: hit.p, n: unit(hit.n) } : null;
}
/** A roof higher over a wall than this is not what a thing on that wall hangs from, studs. */
const EAVE = 4;

/** Those of `tops` that say all: along one plane the first and the last do. */
function fewest(tops: NonNullable<Hung["tops"]>): NonNullable<Hung["tops"]> {
	const same = (a: (typeof tops)[number], b: (typeof tops)[number]) =>
		a.n && b.n
			? dot(a.n, b.n) > 1 - 1e-6 && Math.abs(dot(sub(a.p, b.p), a.n)) < 0.002
			: !a.n && !b.n;
	const some = tops.filter(
		(one, i) => !(i > 0 && i < tops.length - 1 && same(one, tops[i - 1]) && same(one, tops[i + 1])),
	);
	const flat = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[2] - b[2]);
	const holds = tops.every((one) => {
		let best = some[0];
		for (const other of some) if (flat(other.p, one.p) < flat(best.p, one.p)) best = other;
		return same(best, one);
	});
	return holds ? some : tops;
}

/** `path` with what holds it up as `ground` has it: itself, where it does not hang. */
export function hangPath(path: PathShape, ground: Ground): PathShape {
	const { hung: was, ...bare } = path;
	const { hang } = path.s;
	if (!hang) return was ? bare : path;
	const places = placesOf(path);
	const { out, back } = places;
	const closed = !!path.closed && path.pts.length > 2;
	const endOf = (e: Vec, next: Vec, before: Grip | undefined) => {
		const grip = heldAt(ground, hang, e, unit(sub(next, e)));
		return grip ? gripIn(places, grip) : still(before, e, places, hang);
	};
	if (hangsEach(path)) {
		// Put where it is to be once: from then on it is where somebody has it.
		const up = was ? null : raised(bare, ground, places);
		const wall = up || was ? null : before(bare, ground, places);
		const line = up ?? wall ?? (was ? bare : lifted(bare, ground, places, hang.high));
		// From near the floor for one drawn on that: the ceiling may be lower than it is to be.
		const under = up ? hang.long + 0.5 : was || wall ? 0.3 : hang.high * 0.6;
		const onWall = !!wall || isBefore(line, places);
		const tops = tipCopies(line)
			.slice(0, FLOW_COUNTS.tops[1])
			.map(({ hangs }): { p: Vec; n?: Vec } => {
				const head = out((hangs as NonNullable<typeof hangs>).head);
				const top =
					above(ground, head, onWall ? Math.min(EAVE, hang.reach) : hang.reach, under) ??
					(onWall && wallBy(ground, line, head, places));
				return top ? { p: top.p, n: top.n } : { p: head };
			});
		if (tops.length === 0) return line;
		const hung: Hung = {
			tops: fewest(tops).map(({ p, n }) => ({
				p: back(p),
				...(n ? { n: places.turned(n) } : {}),
			})),
		};
		const as: PathShape = { ...line, hung };
		if (tops[0].n && tops[tops.length - 1].n) return as;
		const hanging = tipCopies(as) as Pick<Hanging, "hangs">[] as Hanging[];
		const ends = stringEnds(as, hanging, places.turned(UP));
		const start = tops[0].n ? undefined : endOf(out(ends[0]), out(ends[1]), was?.start);
		const end =
			closed || tops[tops.length - 1].n ? undefined : endOf(out(ends[1]), out(ends[0]), was?.end);
		return {
			...as,
			hung: {
				...hung,
				...(start ? { start } : {}),
				...(end ? { end } : {}),
			},
		};
	}
	const line = was ? path : hungDown(path, places);
	const last = line.pts.length - 1;
	const start = endOf(out(line.pts[0].p), out(line.pts[1].p), was?.start);
	const both = hang.by !== "start" && !closed;
	const end = both ? endOf(out(line.pts[last].p), out(line.pts[last - 1].p), was?.end) : undefined;
	const { pts, ties } = tied(line, ground, hang, places);
	return {
		...bare,
		pts,
		hung: {
			...(start ? { start } : {}),
			...(end ? { end } : {}),
			...(ties.length ? { ties } : {}),
		},
	};
}

/** Which of `spots` a line is tied at, of those that `met` something: evenly far apart along one thing, and at each that is by itself. */
function tiesAt(spots: readonly Vec[], met: readonly (Grip | null)[]): number[] {
	const far = [0];
	for (let i = 1; i < spots.length; i++) far.push(far[i - 1] + length(sub(spots[i], spots[i - 1])));
	const whole = far[far.length - 1];
	const on = met.flatMap((one, i) => (one ? [i] : []));
	const some = new Set<number>();
	const free = (i: number, apart: number) =>
		[0, whole, ...[...some].map((j) => far[j])].every((d) => Math.abs(d - far[i]) >= apart);
	const stretch = whole / Math.max(1, Math.round(whole / (TIES * 1.25)));
	for (let to = stretch; to < whole - stretch / 2; to += stretch) {
		let best = -1;
		for (const i of on)
			if (best < 0 || Math.abs(far[i] - to) < Math.abs(far[best] - to) - 0.01) best = i;
		if (best >= 0 && Math.abs(far[best] - to) < stretch / 2 && free(best, 1)) some.add(best);
	}
	for (const i of on) if (free(i, TIES)) some.add(i);
	return [...some].sort((a, b) => a - b).slice(0, FLOW_COUNTS.ties[1]);
}

/** A line whose tips are moved across it drawn the other way, where they would be over it: they hang. */
function hungDown(path: PathShape, places: Places): PathShape {
	const { tips, shift, upright } = path.s;
	if (!tips || !shift?.[0] || upright || path.closed) return path;
	const [middle] = lineFrames(path, [0.5]);
	if (!middle || places.faced(middle.across)[1] * Math.sign(shift[0]) < 0.3) return path;
	return { ...path, pts: [...path.pts].reverse() };
}

/** Where a line lies on something between its ends, and its points with a corner at each. */
function tied(path: PathShape, ground: Ground, hang: Hang, places: Places) {
	const { out } = places;
	const { s } = path;
	const last = path.pts.length - 1;
	// The corners its ties made the last time are no one's own.
	const were = path.hung?.ties ?? [];
	const pts: PathPoint[] = path.pts.map((q) => {
		if (!q.sharp || !were.some(({ e }) => length(sub(e, q.p)) < 0.01)) return q;
		const { sharp: _, ...rest } = q;
		return rest;
	});
	const touch = (s.tips ? 0 : Math.max(s.w0, s.w1, s.w2) / 2) + TOUCH;
	const spots = pts.map(({ p }) => out(p));
	const met = pts.map((_, i) =>
		i > 0 && i < last && hang.by !== "start" ? nearest(ground, spots[i], touch) : null,
	);
	const ties: NonNullable<Hung["ties"]> = tiesAt(spots, met).map((i) => {
		// It hangs from there anew.
		pts[i] = { ...pts[i], sharp: true };
		return { ...gripIn(places, mounted(ground, hang, met[i] as Grip)), e: pts[i].p, at: 0 };
	});
	if (ties.length) {
		// How far along each is, of the line as it now hangs.
		const n = 200;
		const line = lineFrames(
			{ ...path, pts },
			Array.from({ length: n + 1 }, (_, i) => i / n),
		);
		for (const tie of ties) {
			let least = Number.POSITIVE_INFINITY;
			for (const { o, at } of line) {
				const d = length(sub(o, tie.e));
				if (d < least) [least, tie.at] = [d, at];
			}
		}
	}
	return { pts, ties };
}

/** `hung` for the stretch of a line from `a` to `b` of its way: what held an end that is gone holds nothing. */
export function hungBetween(hung: Hung | undefined, a: number, b: number): Hung | undefined {
	if (!hung) return undefined;
	const { start, end, ties, tops } = hung;
	const left = ties?.filter(({ at }) => at > a && at < b);
	return {
		...(tops ? { tops } : {}),
		...(start && a <= 0 ? { start } : {}),
		...(end && b >= 1 ? { end } : {}),
		...(left?.length ? { ties: left.map((one) => ({ ...one, at: (one.at - a) / (b - a) })) } : {}),
	};
}
