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
import {
	add,
	cross,
	dot,
	type Hanging,
	hangsEach,
	LEAST_CORD,
	length,
	stringEnds,
	sub,
	unit,
} from "./hang.js";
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
import { CLEAR, crowded, levelled, rowOf, straightAsSeen } from "./row.js";
import { holdTip, type TipCopy } from "./tips.js";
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
	const look = (from: Vec, way: Vec, far: number, hair = 0.01) => {
		const hit = ground(from, way, far);
		if (!hit) return null;
		const d = length(sub(hit.p, e));
		// Of two as near, the first: a hair more or less is no other one.
		if (d < least - hair) {
			least = d;
			best = { p: hit.p, n: unit(hit.n) };
		}
		return hit;
	};
	const all = (from: Vec) => {
		for (const way of WAYS) {
			const hit = look(from, way, most);
			// Straight to the face it is on, from there.
			if (hit) look(from, unit(hit.n).map((v) => -v) as Vec, most, 1e-6);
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
	if (drawnOn(path, places) !== "ceiling") return null;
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
	if (drawnOn(path, places) !== "floor") return path;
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

/**
 * What a line was drawn on, by the ways its points face. The sides of joists
 * and steps it goes across face along it, and say nothing.
 */
function drawnOn({ pts }: PathShape, places: Places): "ceiling" | "floor" | "wall" | null {
	const at = pts.map(({ p }) => places.out(p));
	const last = pts.length - 1;
	const run = unit([at[last][0] - at[0][0], 0, at[last][2] - at[0][2]]);
	const say = { ceiling: 0, floor: 0, wall: 0 };
	for (const { n } of pts) {
		if (!n) continue;
		const face = places.faced(n);
		if (face[1] < -0.5) say.ceiling++;
		else if (face[1] > 0.5) say.floor++;
		else if (Math.abs(dot(face, run)) < 0.7) say.wall++;
	}
	const all = say.ceiling + say.floor + say.wall;
	if (all < pts.length / 5) return null;
	return (["ceiling", "floor", "wall"] as const).find((one) => say[one] >= all / 2) ?? null;
}
const isBefore = (path: PathShape, places: Places): boolean => drawnOn(path, places) === "wall";

/** The furthest what stands out before a line is looked for, studs. */
const OUT = 3;

/** A line drawn on a wall, as near to that as its copies may be. */
function before(
	path: PathShape,
	ground: Ground,
	places: Places,
	{ eye, seen }: Hanged,
): PathShape | null {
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
	const straight = eye && seen && straightAsSeen(seen, eye);
	if (straight) {
		// One line before all of it: rafters' ends stand out, and the wall is far behind them.
		const [a, b] = [straight[0], straight[straight.length - 1]];
		const side = unit([b[2] - a[2], 0, a[0] - b[0]]);
		const n = dot(sub(eye, a), side) < 0 ? (side.map((v) => -v) as Vec) : side;
		const back = n.map((v) => -v) as Vec;
		const out = straight.map((p) => {
			const hit = ground(add(p, n, OUT), back, OUT + clear);
			return hit ? dot(sub(hit.p, p), n) + clear : 0;
		});
		const by = Math.max(0, ...out);
		return {
			...path,
			pts: straight.map((p) => {
				// Nearer by that where the eye saw it, so that it is as long there as it was drawn.
				const ray = sub(p, eye);
				const on = dot(ray, n);
				const at = Math.abs(on) > length(ray) * 0.2 ? add(eye, ray, 1 + by / on) : add(p, n, by);
				return { p: places.back(at), n: places.turned(n) };
			}),
		};
	}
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

/** How low the lowest thing is that comes down within what hangs with its top at `head`, looking up from under all of it. */
function lowest(
	ground: Ground,
	{ tip, r, scale }: TipCopy,
	{ s }: PathShape,
	places: Places,
	head: Vec,
): number | null {
	const { size } = (s.tips as Tips).list[tip];
	const ways = r.map((axis, i) => {
		const way = places.faced(axis);
		return [way[0] * size[i] * scale[i] * 0.45, 0, way[2] * size[i] * scale[i] * 0.45] as Vec;
	});
	const tall = Math.max(...size.map((v, i) => v * scale[i]));
	const across = ways.filter((way) => length(way) > 0.05);
	const from = add(head, UP, -tall);
	let low: number | null = null;
	for (const at of [from, ...across.flatMap((way) => [add(from, way), add(from, way, -1)])]) {
		const hit = ground(at, UP, tall + 0.5);
		if (hit && hit.n[1] < DOWN) low = Math.min(low ?? hit.p[1], hit.p[1]);
	}
	return low;
}

/** Those of `tops` that say all: along one plane the first and the last do. */
function fewest(tops: NonNullable<Hung["tops"]>): NonNullable<Hung["tops"]> {
	const same = (a: (typeof tops)[number], b: (typeof tops)[number]) =>
		Math.abs((a.under ?? 0) - (b.under ?? 0)) < 0.002 &&
		(a.n && b.n
			? dot(a.n, b.n) > 1 - 1e-6 && Math.abs(dot(sub(a.p, b.p), a.n)) < 0.002
			: !a.n && !b.n);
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

/** What of a line laid says it was drawn on; how it is seen, where that is known; and whether it is still being drawn. */
export interface Hanged {
	eye?: Vec;
	/** The places the hand was over, each where the eye saw it. */
	seen?: readonly Vec[];
	quick?: boolean;
}

/** `path`, whose tips hang by themselves, put where they are to be: a row of them (`row.ts`). */
function inRow(path: PathShape, ground: Ground, places: Places, hanged: Hanged): PathShape {
	const hang = path.s.hang as Hang;
	const up = raised(path, ground, places);
	const wall = up ? null : before(path, ground, places, hanged);
	const floor = up || wall ? path : lifted(path, ground, places, hang.high);
	const line = up ?? wall ?? floor;
	const on = up ? "ceiling" : wall ? "wall" : floor !== path ? "floor" : "air";
	// Corners are somebody's, and so is the way round: those are kept, and only what is above is found.
	const kept = !!path.closed || line.pts.some(({ sharp }) => sharp);
	if (kept || line.pts.length < 2) {
		const down = on === "ceiling" ? hang.long : 0;
		const at = levelled(
			line.pts.map(({ p }) => places.out(p)),
			down,
		);
		const pts = line.pts.map((q, i) => ({ ...q, p: places.back(at[i]) }));
		return { ...line, pts, hung: { even: 1 } };
	}
	const under =
		on === "ceiling"
			? hang.long + 0.5
			: on === "floor"
				? hang.high * 0.6
				: on === "wall"
					? 1.5
					: 0.3;
	const reach = on === "wall" ? Math.min(EAVE, hang.reach) : hang.reach;
	const { at, even } = rowOf(
		(on === "ceiling" && hanged.seen) || line.pts.map(({ p }) => places.out(p)),
		path.s,
		{
			eye: hanged.eye,
			quick: hanged.quick,
			on,
			look: (p) => above(ground, p, reach, under)?.p[1] ?? null,
		},
	);
	const far = (k: number) => Math.round((k / (at.length - 1)) * (line.pts.length - 1));
	const pts = at.map((p, i): PathPoint => {
		const { n, w, thick, hue, pen } = line.pts[far(i)];
		return {
			p: places.back(p),
			...(n ? { n } : {}),
			...(w === undefined ? {} : { w }),
			...(thick === undefined ? {} : { thick }),
			...(hue === undefined ? {} : { hue }),
			...(pen ? { pen } : {}),
		};
	});
	return { ...line, pts, hung: { even } };
}

/** `path` with what holds it up as `ground` has it: itself, where it does not hang. */
export function hangPath(path: PathShape, ground: Ground, hanged: Hanged = {}): PathShape {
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
		const line = was ? path : inRow(bare, ground, places, hanged);
		const { even } = line.hung ?? {};
		const onWall = isBefore(line, places);
		const { hung: _, ...plain } = line;
		const laid = tipCopies({ ...plain, ...(even === undefined ? {} : { hung: { even } }) });
		const heads = laid.map(({ hangs }) => (hangs as NonNullable<typeof hangs>).head);
		const gone =
			even === undefined
				? []
				: crowded(
						heads,
						laid.map(({ tip }) => tip),
						line.s,
						places.turned(UP),
						even,
					);
		// A row may be laid a little into a roof that comes down: from under it, then.
		const from = even === undefined ? 0.3 : 1.5;
		type Top = NonNullable<Hung["tops"]>[number];
		const tops = heads.slice(0, FLOW_COUNTS.tops[1]).map((own, i): Top => {
			const head = out(own);
			const top =
				above(ground, head, onWall ? Math.min(EAVE, hang.reach) : hang.reach, from) ??
				(onWall && wallBy(ground, line, head, places));
			if (!top) return { p: head };
			const low = even === undefined || onWall ? null : lowest(ground, laid[i], line, places, head);
			const under = low === null ? 0 : top.p[1] - low + CLEAR;
			return { p: top.p, n: top.n, ...(under > hang.long * LEAST_CORD ? { under } : {}) };
		});
		if (tops.length === 0) return line;
		const hung: Hung = {
			...(even === undefined ? {} : { even }),
			...(gone.length ? { gone: { of: heads.length, at: gone } } : {}),
			tops: fewest(tops).map(({ p, n, under }) => ({
				p: back(p),
				...(n ? { n: places.turned(n) } : {}),
				...(under ? { under } : {}),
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

/** How far above a line that goes along a roof what it is tied to may be, studs; and how much of the line has a roof so near, and at how many places it touches, for it to go along that. */
const NIGH = 4;
const ALONG = { share: 0.6, touches: 2 };

/** Which of `spots` a line is tied at, of those that `met` something: no two nearer than they may be. */
function tiesAt(spots: readonly Vec[], met: readonly (Grip | null)[]): number[] {
	const far = farAlong(spots);
	const whole = far[far.length - 1];
	const some: number[] = [];
	met.forEach((one, i) => {
		const free = [0, whole, ...some.map((j) => far[j])].every((d) => Math.abs(d - far[i]) >= TIES);
		if (one && free) some.push(i);
	});
	return some;
}
function farAlong(spots: readonly Vec[]): number[] {
	const far = [0];
	for (let i = 1; i < spots.length; i++) far.push(far[i - 1] + length(sub(spots[i], spots[i - 1])));
	return far;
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
		if (!q.sharp || !were.some(({ e, own }) => !own && length(sub(e, q.p)) < 0.01)) return q;
		const { sharp: _, ...rest } = q;
		return rest;
	});
	const touch = (s.tips ? 0 : Math.max(s.w0, s.w1, s.w2) / 2) + TOUCH;
	const spots = pts.map(({ p }) => out(p));
	const inner = (i: number) => i > 0 && i < last && hang.by !== "start";
	const met = spots.map((e, i) => (inner(i) ? nearest(ground, e, touch) : null));
	const ties: NonNullable<Hung["ties"]> = [];
	/** It is tied there, and hangs from there anew. */
	const tie = (i: number, grip: Grip) => {
		const own = pts[i].sharp ? { own: true as const } : {};
		pts[i] = { ...pts[i], sharp: true };
		ties.push({ ...gripIn(places, mounted(ground, hang, grip)), e: pts[i].p, at: 0, ...own });
	};
	const far = farAlong(spots);
	const whole = far[last];
	const roofed = spots.filter(
		(e, i) => inner(i) && (met[i] || above(ground, e, NIGH, touch)),
	).length;
	const touches = met.filter((one) => one).length;
	const stretches = Math.min(FLOW_COUNTS.ties[1], Math.round(whole / (TIES * 1.25)));
	// Not where somebody put corners in it: it hangs from one to the next of those.
	const own = pts.some(({ sharp }, i) => sharp && inner(i));
	if (!own && stretches > 1 && roofed >= (last - 1) * ALONG.share && touches >= ALONG.touches) {
		// Along a roof or a wall: evenly, on a cord where the nearest wood is a little higher.
		const gripAt = (e: Vec): Grip | null => {
			const top = above(ground, e, NIGH, touch);
			return nearest(ground, e, touch) ?? (top && { ...top, by: "cord" });
		};
		// From the end, so that those before keep their places as points are put between.
		for (let k = stretches - 1; k > 0; k--) {
			const t = (whole * k) / stretches;
			const i = Math.max(
				1,
				far.findIndex((d) => d >= t),
			);
			const near = [i - 1, i].find((j) => j > 0 && j < last && Math.abs(far[j] - t) < 0.3);
			const part = (t - far[i - 1]) / (far[i] - far[i - 1] || 1);
			const e =
				near === undefined ? add(spots[i - 1], sub(spots[i], spots[i - 1]), part) : spots[near];
			const grip = gripAt(e);
			if (!grip) continue;
			if (near === undefined) {
				const { sharp: _, ...from } = pts[i - 1];
				pts.splice(i, 0, { ...from, p: places.back(e) });
			}
			tie(near ?? i, grip);
		}
		ties.reverse();
	} else for (const i of tiesAt(spots, met).slice(0, FLOW_COUNTS.ties[1])) tie(i, met[i] as Grip);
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
