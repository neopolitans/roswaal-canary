/**
 * A path with pieces along it: plates that make a ribbon, a square rope,
 * scales, cylinders, balls that touch or wedges standing on it. It may be
 * several locks that part, or strands laid round each other, or both, and its
 * end may run on into its start.
 *
 * Each strand is laid first, `joints` and what lies between them, and the
 * pieces are made from that. Where gaps are closed, plates that turn too much
 * from one to the next are cut to the ribbon as cloth between rings is, and
 * a ball fills a corner that is too sharp for two cylinders to meet in.
 */

import { clamp, colourAt, ease, Line, met, RAD, stepsOn, valueAt, wayAt } from "./along.js";
import {
	allCovered,
	around,
	CLEAR,
	FLAT,
	FLAT_WORDS,
	facet,
	ink,
	inside,
	lining,
	PLATE_WORDS,
	THICK,
	trapezoid,
	twoTriangles,
	WHOLE,
} from "./cut.js";
import { dabAt } from "./dabs.js";
import { type Hanging, hangCopy, hangsEach, mayFollow, writeHung } from "./hang.js";
import { lockLuck, lockOut, lockSide, luckOf } from "./locks.js";
import { BALL, BLOCK, CYLINDER, LINING, type PieceWriter, WEDGE } from "./pieces.js";
import {
	type CurveStop,
	type PathShape,
	type PathStyle,
	type Tips,
	type Vec,
	WIND,
} from "./recipe.js";
import { pitchOf } from "./row.js";
import { Pace, restMore, restOf, shortened, Tapers } from "./taper.js";
import { copyOf, holdTip, type TipCopy, tipWidth, writeCopy } from "./tips.js";

/** A bend round pieces may turn by reaching into each other: past this a ball fills the corner. */
const ELBOW = 50 * RAD;
/** Past this a taper is blunt: its last cylinder ends flat. */
const SOFT = 0.75;
/** Pieces in a turn of strands laid round each other, at least, and in one strand at most. */
const TURN_PIECES = 12;
const STRAND_MOST = 2000;
const LINE_MOST = 260;
const BEADS_MOST = 4000;
/** The least a taper leaves of a bead: smaller ones are a crowd of dots. */
const LEAST_BEAD = 0.3;

/**
 * `n` strands laid round each other in a rope 1 across: how thick each is,
 * how far out its middle is, and how thick a heart it takes to fill the
 * hollow in the middle, or 0. They press into each other a little, as straw
 * does.
 */
export function laidStrands(n: number): { thick: number; out: number; heart: number } {
	if (n < 2) return { thick: 1, out: 0, heart: 0 };
	const k = 0.935 / Math.sin(Math.PI / n);
	const r = 0.5 / (1 + k);
	return { thick: 2 * r, out: k * r, heart: k > 1.15 ? 2 * (k - 1) * r * 1.25 : 0 };
}

/** One strand as it is laid: `count` pieces, and a joint at each end of each. */
class Strand {
	count = 0;
	loop = false;
	/** Which lock and which strand of it this is; the last of some is their heart. */
	lock = 0;
	index = 0;
	/** How much of the whole line it goes along: a lock may stop short of its end. */
	short = 1;
	heart = false;
	/** The first of its chances: its pieces' are those that follow. */
	set = 0;
	/** Whether a round piece at its start and at its end is rounded off. */
	soft = [false, false];
	/** `count` + 1 joints, and the two edges of the ribbon at each. For beads, their middles instead. */
	joints = new Float64Array(0);
	edges = new Float64Array(0);
	/** Each piece's way along, across and out; how far along the line it is; its length, width, thickness and tip. */
	along = new Float64Array(0);
	across = new Float64Array(0);
	out = new Float64Array(0);
	at = new Float64Array(0);
	length = new Float64Array(0);
	width = new Float64Array(0);
	thick = new Float64Array(0);
	tip = new Float64Array(0);
	/** How far along the colours it is, and times how light. */
	tones = new Float64Array(0);
	shades = new Float64Array(0);
	/**
	 * How many strips a ribbon that bends across is laid in, side by side, and
	 * the lines those have in common, `strips` + 1 at each joint. A piece where
	 * it hardly bends is `flat`: one, as wide as all of them.
	 */
	strips = 1;
	bends = new Float64Array(0);
	flat = new Uint8Array(0);
	/** For a strip: how far along its ribbon it starts. */
	from = 0;

	room(count: number): void {
		if (this.at.length > count) return;
		const n = Math.ceil((count + 1) * 1.5);
		for (const key of ["joints", "along", "across", "out"] as const)
			this[key] = grown(this[key], n * 3);
		this.edges = grown(this.edges, n * 6);
		for (const key of ["at", "length", "width", "thick", "tip", "tones", "shades"] as const)
			this[key] = grown(this[key], n);
	}

	/** The piece `i` along, round a loop, or -1: past an end, or too short to be one. */
	piece(i: number): number {
		const j = this.loop ? (i + this.count) % this.count : i;
		return j >= 0 && j < this.count && this.length[j] > 0 ? j : -1;
	}
}

function grown(was: Float64Array, words: number): Float64Array<ArrayBuffer> {
	const array = new Float64Array(words);
	array.set(was);
	return array;
}

const strand = new Strand();
const base = new Line();
const locked = new Line();
const wound = new Line();
const moved = new Line();
/** The points a line is drawn through, and the frame carried along the first: which way it faces, and goes. */
let through = new Float64Array(0);
let facing = new Float64Array(0);
let going = new Float64Array(0);
/** How far each piece of a strand is turned about the line. */
let spins = new Float64Array(0);
/** How far along its line each joint is. */
let steps = new Float64Array(0);
const spot = new Float64Array(3);
/** The chances of the line being laid: those of its seed. */
let seed = 0;
const luck = (i: number, k: number): number => luckOf(seed, i, k);
/** Where pieces end that are not all as long. */
const pace = new Pace();
const never = () => false;

const dot = (A: Float64Array, a: number, B: Float64Array, b: number): number =>
	A[a] * B[b] + A[a + 1] * B[b + 1] + A[a + 2] * B[b + 2];

/** `a` cross `b`, into `to`: not either of them. */
function cross(
	A: Float64Array,
	a: number,
	B: Float64Array,
	b: number,
	to: Float64Array,
	o: number,
): void {
	to[o] = A[a + 1] * B[b + 2] - A[a + 2] * B[b + 1];
	to[o + 1] = A[a + 2] * B[b] - A[a] * B[b + 2];
	to[o + 2] = A[a] * B[b + 1] - A[a + 1] * B[b];
}

/** Makes `a` one long, and says how long it was. */
function unit(A: Float64Array, a: number): number {
	const l = Math.sqrt(dot(A, a, A, a));
	const by = l || 1;
	A[a] /= by;
	A[a + 1] /= by;
	A[a + 2] /= by;
	return l;
}

/** Makes `a` square to the unit `b`, and one long; how long what was left of it was. */
function square(A: Float64Array, a: number, B: Float64Array, b: number): number {
	const k = dot(A, a, B, b);
	A[a] -= B[b] * k;
	A[a + 1] -= B[b + 1] * k;
	A[a + 2] -= B[b + 2] * k;
	return unit(A, a);
}

/** Turns `a` about the unit `k` by `angle`, right-handed. */
function spin(A: Float64Array, a: number, K: Float64Array, k: number, angle: number): void {
	const c = Math.cos(angle);
	const s = Math.sin(angle);
	const x = A[a];
	const y = A[a + 1];
	const z = A[a + 2];
	const kx = K[k];
	const ky = K[k + 1];
	const kz = K[k + 2];
	const d = (kx * x + ky * y + kz * z) * (1 - c);
	A[a] = x * c + (ky * z - kz * y) * s + kx * d;
	A[a + 1] = y * c + (kz * x - kx * z) * s + ky * d;
	A[a + 2] = z * c + (kx * y - ky * x) * s + kz * d;
}

const W = new Float64Array(12);

/** The way each point says pieces face; one that does not say goes by those either side of it. Null where none does. */
function saidFacings(pts: PathShape["pts"], loop: boolean): (readonly number[])[] | null {
	if (!pts.some((q) => q.n)) return null;
	const n = pts.length;
	const seek = (i: number, step: 1 | -1) => {
		for (let k = 1; k < n; k++) {
			const j = i + k * step;
			if (!loop && (j < 0 || j >= n)) return null;
			const facing = pts[((j % n) + n) % n].n;
			if (facing) return { facing, k };
		}
		return null;
	};
	return pts.map((q, i) => {
		if (q.n) return q.n;
		const a = seek(i, -1);
		const b = seek(i, 1);
		if (!a || !b) return (a ?? b)?.facing ?? [0, 0, 1];
		return a.facing.map((v, k) => (v * b.k + b.facing[k] * a.k) / (a.k + b.k));
	});
}

/** Carries a frame along `base`, so that nothing spins that was not asked to; what a loop has left over is spread along it. */
function carryFrame({ face, pts }: PathShape, loop: boolean): number {
	const points = pts.length;
	const m = loop ? Math.max(80, points * 8) : 80;
	if (facing.length < (m + 1) * 3) {
		facing = new Float64Array((m + 1) * 3);
		going = new Float64Array((m + 1) * 3);
	}
	W[0] = face[0];
	W[1] = face[1];
	W[2] = face[2];
	const said = saidFacings(pts, loop);
	for (let i = 0; i <= m; i++) {
		const g = i * 3;
		wayAt(base, i / m, 0.008, going, g);
		if (said) {
			// Its points say which way it faces: half way between two of them, half way between those.
			base.at(i / m, W, 6);
			const x = base.through * (loop ? points : points - 1);
			const j = Math.min(Math.floor(x), points - 1);
			const next = said[(j + 1) % points];
			for (let q = 0; q < 3; q++) W[q] = said[j][q] + (next[q] - said[j][q]) * (x - j);
		} else if (i > 0) {
			cross(going, g - 3, going, g, W, 3);
			const l = unit(W, 3);
			if (l > 1e-5) spin(W, 0, W, 3, Math.atan2(l, dot(going, g - 3, going, g)));
		}
		const k = dot(W, 0, going, g);
		W[0] -= going[g] * k;
		W[1] -= going[g + 1] * k;
		W[2] -= going[g + 2] * k;
		if (dot(W, 0, W, 0) < 1e-6) {
			W[3] = 0;
			W[4] = 0;
			W[5] = 0;
			W[Math.abs(going[g + 1]) < 0.9 ? 4 : 3] = 1;
			cross(going, g, W, 3, W, 0);
		}
		unit(W, 0);
		facing[g] = W[0];
		facing[g + 1] = W[1];
		facing[g + 2] = W[2];
	}
	if (loop && !said) {
		cross(facing, m * 3, facing, 0, W, 3);
		const off = Math.atan2(dot(W, 3, going, 0), dot(facing, m * 3, facing, 0));
		for (let i = 0; i <= m; i++) spin(facing, i * 3, going, i * 3, (off * i) / m);
	}
	return m;
}

/** The way the line faces at `s`, into `to`. */
function faceAt(m: number, s: number, to: Float64Array, o: number): void {
	const x = clamp(s, 0, 1) * m;
	const i = Math.min(m - 1, Math.floor(x));
	const k = x - i;
	for (let q = 0; q < 3; q++) {
		const a = facing[i * 3 + q];
		to[o + q] = a + (facing[i * 3 + 3 + q] - a) * k;
	}
	unit(to, o);
}

/** A line whose sheet faces no further up than this is seen from the side: what follows it stands in that sheet. */
const SIDEWAYS = 0.7;
/** Which end of its sheet is up is told by which way a line goes, where that is more level than this. */
const LEVEL = 0.05;
/**
 * Turns `facing` to the side of the line that what stands or hangs on it is
 * on: the upper one of a line seen from the side, and out of what one lies on
 * that is seen from above. It is one side all along, so that round a curl
 * what is on it goes round too. Of a loop, and of a line that goes straight
 * up, there is no upper one: `heads` says that what is on it hangs by its
 * head, and that goes outwards.
 */
function faceUpwards(m: number, up: Vec, heads: boolean): void {
	let faced = 0;
	/** How far round it goes, as it is seen by whoever it faces: twice its area. */
	let round = 0;
	base.at(0, W, 0);
	for (let q = 0; q < 3; q++) W[3 + q] = 0;
	for (let i = 0; i <= m; i++) {
		const g = i * 3;
		base.at(i / m, W, 6);
		for (let q = 0; q < 3; q++) {
			faced += (facing[g + q] * up[q]) / (m + 1);
			W[6 + q] -= W[q];
		}
		cross(W, 3, W, 6, W, 9);
		round += dot(W, 9, facing, g);
		for (let q = 0; q < 3; q++) W[3 + q] = W[6 + q];
	}
	if (Math.abs(faced) > SIDEWAYS) {
		if (faced < 0) for (let i = 0; i < (m + 1) * 3; i++) facing[i] *= -1;
		return;
	}
	let upper = 0;
	for (let i = 0; i <= m; i++) {
		const g = i * 3;
		cross(facing, g, going, g, W, 0);
		unit(W, 0);
		for (let q = 0; q < 3; q++) {
			facing[g + q] = W[q];
			upper += (W[q] * up[q]) / (m + 1);
		}
	}
	// To its left as it goes: inwards of what goes round against the clock.
	const side = Math.abs(upper) > LEVEL ? upper : heads ? round : -round;
	if (side < 0) for (let i = 0; i < (m + 1) * 3; i++) facing[i] *= -1;
}

/** The way it faces at each piece's middle, into `out`, square to the piece. */
function facePieces(m: number, s: Strand, short: number): void {
	const { at, out, along, count } = s;
	for (let i = 0; i < count; i++) {
		const v = i * 3;
		const x = clamp(at[i] * short, 0, 1) * m;
		const j = Math.min(m - 1, Math.floor(x));
		const k = x - j;
		for (let q = 0; q < 3; q++) {
			const a = facing[j * 3 + q];
			out[v + q] = a + (facing[j * 3 + 3 + q] - a) * k;
		}
		square(out, v, along, v);
	}
}

/** The two edges of the ribbon at joint `j`: see `edgesOf`. */
const edge = (j: number, side: 0 | 3): number => j * 6 + side;

/**
 * Where the pieces each side of a joint should meet: across it half way
 * between the two pieces' own. It reaches out to where their sides would
 * cross on the outside of a bend, though never far, and on the inside stops
 * before the edge would turn back on itself.
 */
function edgesOf(s: Strand): void {
	const { joints, edges, along, across, width, length } = s;
	for (let j = 0; j <= s.count; j++) {
		const before = s.loop || j > 0 ? s.piece(j - 1) : -1;
		const after = s.loop || j < s.count ? s.piece(j) : -1;
		const p = before < 0 ? after : before;
		const q = after < 0 ? before : after;
		if (p < 0) {
			for (let i = 0; i < 3; i++) {
				edges[edge(j, 0) + i] = joints[j * 3 + i];
				edges[edge(j, 3) + i] = joints[j * 3 + i];
			}
			continue;
		}
		const half = Math.min(width[p], width[q]) / 2;
		for (let i = 0; i < 3; i++) W[i] = across[p * 3 + i] + across[q * 3 + i];
		if (dot(W, 0, W, 0) < 0.04) for (let i = 0; i < 3; i++) W[i] = across[q * 3 + i];
		unit(W, 0);
		const m = Math.min(Math.abs(dot(W, 0, along, q * 3)), 0.999);
		const out = half * Math.min(2, 1 / Math.sqrt(1 - m * m));
		const room = m > 1e-6 ? Math.min(out, (Math.min(length[p], length[q]) * 0.5) / m) : out;
		// Which side of the bend is its inside.
		const side = dot(W, 0, along, q * 3) - dot(W, 0, along, p * 3);
		const left = side < 0 ? room : out;
		const right = side > 0 ? room : out;
		for (let i = 0; i < 3; i++) {
			edges[edge(j, 0) + i] = joints[j * 3 + i] - W[i] * left;
			edges[edge(j, 3) + i] = joints[j * 3 + i] + W[i] * right;
		}
	}
}

type Own = "w" | "t" | "roll" | "lean" | "thick" | "piece" | "hue" | "bow";

/** The most strips a ribbon is laid in. What is left of the bend within each is a ninth of it. */
const STRIPS = 3;

/** How far the ribbon's corners at piece `i` are out of true with a flat one there. */
function warpOf(s: Strand, i: number): number {
	const v = i * 3;
	let most = 0;
	for (const j of [i, i + 1])
		for (const side of [0, 3] as const) {
			let off = 0;
			for (let q = 0; q < 3; q++) {
				const middle = (s.joints[v + q] + s.joints[v + 3 + q]) / 2;
				off += (s.edges[edge(j, side) + q] - middle) * s.out[v + q];
			}
			most = Math.max(most, Math.abs(off));
		}
	return most;
}

/**
 * Lays out the strips of a ribbon whose edges come down from its middle by
 * `bow` of its width: as few as hide that they are flat. One that turns too
 * much for a flat piece as wide as it is may not for narrower ones.
 */
function bendAcross(s: Strand, bow: (g: number) => number): void {
	const { count, edges, joints, out, thick } = s;
	const drops = new Float64Array(count + 1);
	/** How far they come down before a piece is worth more than one. */
	const least = (i: number) => thick[i] * 0.35 + 0.02;
	let more = 1;
	for (let j = 0; j <= count; j++) {
		let w = 0;
		for (let q = 0; q < 3; q++) w += (edges[edge(j, 3) + q] - edges[edge(j, 0) + q]) ** 2;
		drops[j] = bow(steps[j] * s.short) * Math.sqrt(w);
		more = Math.max(more, Math.sqrt(Math.abs(drops[j]) / least(Math.min(j, count - 1))));
	}
	const warps = Float64Array.from({ length: count }, (_, i) => warpOf(s, i) / (thick[i] * FLAT));
	for (const warp of warps) more = Math.max(more, warp);
	if (more <= 1) return;
	const n = Math.min(STRIPS, Math.max(2, Math.ceil(more)));
	s.strips = n;
	const words = (count + 1) * (n + 1) * 3;
	if (s.bends.length < words) s.bends = new Float64Array(Math.ceil(words * 1.5));
	if (s.flat.length < count) s.flat = new Uint8Array(Math.ceil(count * 1.5));
	for (let i = 0; i < count; i++)
		s.flat[i] =
			Math.max(Math.abs(drops[i]), Math.abs(drops[i + 1])) < least(i) && warps[i] <= 1 ? 1 : 0;
	for (let j = 0; j <= count; j++) {
		// Down is half way between how the pieces either side of the joint face.
		const a = Math.max(0, s.piece(j - 1));
		const b = Math.max(0, s.piece(j) < 0 ? a : s.piece(j));
		for (let q = 0; q < 3; q++) W[q] = out[a * 3 + q] + out[b * 3 + q];
		unit(W, 0);
		for (let k = 0; k <= n; k++) {
			const u = (2 * k) / n - 1;
			const down = drops[j] * u * u;
			const to = (j * (n + 1) + k) * 3;
			// The ribbon's middle is its joint, which is not always half way between its edges.
			const side = edge(j, u < 0 ? 0 : 3);
			for (let q = 0; q < 3; q++) {
				const m = joints[j * 3 + q];
				s.bends[to + q] = m + (edges[side + q] - m) * Math.abs(u) - W[q] * down;
			}
		}
	}
}

const slip = new Strand();
/** Strip `k` of ribbon `s` in `slip`, from its piece `a` to before `b`. */
function layStrip(s: Strand, k: number, a: number, b: number): Strand {
	const n = s.strips;
	slip.room(b - a);
	slip.count = b - a;
	slip.loop = s.loop && b - a === s.count;
	slip.lock = s.lock;
	slip.index = s.index;
	slip.from = a;
	slip.set = s.set + a + k * 977;
	const { bends } = s;
	for (let j = 0; j <= slip.count; j++) {
		const at = ((j + a) * (n + 1) + k) * 3;
		for (let q = 0; q < 3; q++) {
			slip.edges[edge(j, 0) + q] = bends[at + q];
			slip.edges[edge(j, 3) + q] = bends[at + 3 + q];
			slip.joints[j * 3 + q] = (bends[at + q] + bends[at + 3 + q]) / 2;
		}
	}
	const { joints, edges, along, across, out } = slip;
	for (let i = 0; i < slip.count; i++) {
		const v = i * 3;
		for (let q = 0; q < 3; q++) {
			along[v + q] = joints[v + 3 + q] - joints[v + q];
			across[v + q] =
				edges[edge(i, 3) + q] -
				edges[edge(i, 0) + q] +
				edges[edge(i + 1, 3) + q] -
				edges[edge(i + 1, 0) + q];
		}
		const l = unit(along, v);
		square(across, v, along, v);
		cross(across, v, along, v, out, v);
		let wide = 0;
		for (const j of [i, i + 1]) {
			let w = 0;
			for (let q = 0; q < 3; q++)
				w += (edges[edge(j, 3) + q] - edges[edge(j, 0) + q]) * across[v + q];
			wide = Math.max(wide, w);
		}
		slip.length[i] = l < 1e-4 || !(s.length[i + a] > 0) ? 0 : l;
		slip.thick[i] = s.thick[i + a];
		// A little wider, so that two at an angle still meet on the outside of it.
		slip.width[i] = Math.max(wide, s.width[i + a] / n) + slip.thick[i] * 0.3;
		slip.tip[i] = s.tip[i + a];
		slip.at[i] = s.at[i + a];
		slip.tones[i] = s.tones[i + a];
		slip.shades[i] = s.shades[i + a];
	}
	return slip;
}

/** What a path's style comes to at `s` along it: curves where it has them, else its numbers. */
function readings(f: PathShape, loop: boolean) {
	const { s } = f;
	const curves = s.curves ?? {};
	const round = (stops: readonly CurveStop[] | undefined) => (stops && loop ? met(stops) : stops);
	const ends = (list: number[]) => {
		if (loop) list.push(list[0]);
		return list;
	};
	const width = round(curves.width);
	const tip = round(curves.tip);
	const thick = round(curves.thick);
	/** What each point has of its own; undefined where none does. */
	const own = (key: Own, none: number | ((i: number) => number)) =>
		f.pts.some((q) => q[key] !== undefined)
			? ends(f.pts.map((q, i) => q[key] ?? (typeof none === "number" ? none : none(i))))
			: undefined;
	const press = own("w", 1);
	const leans = own("t", 0);
	const rolls = own("roll", 0);
	const tips = own("lean", 0);
	const thicks = own("thick", 1);
	const longs = own("piece", 1);
	const hues = own("hue", (i) => i / f.pts.length);
	const bows = !s.tips && s.shape === "plate" && (s.strands ?? 1) < 2 ? own("bow", 0) : undefined;
	const mine = bows ?? press ?? leans ?? rolls ?? tips ?? thicks ?? longs ?? hues;
	const { size = 0, colour: stain = 0, turn: about = 0 } = s.strays ?? {};
	const rolled = s.shape === "rope" ? about : 0;
	const last = loop ? s.w0 : s.w2;
	const wide = [s.w0, s.w1, s.w1 * 0.92 + last * 0.08, last];
	// A loop has no ends to thin towards.
	const tapers = s.taper ? new Tapers(s) : undefined;
	const [thin0, thin2] = loop
		? [1, 1]
		: [s.thick0 ?? s.thick, s.thick2 ?? s.thick].map((v) => v / s.thick);
	const swell =
		!tapers && (thin0 !== 1 || thin2 !== 1) ? [thin0, 1, 0.92 + thin2 * 0.08, thin2] : undefined;
	const part = (at: number, start: number, end: number) =>
		loop || !tapers ? 1 : tapers.times(at, start, end);
	const widthAt = (at: number, by: number, least = 0) => {
		const middle = width ? valueAt(width, at, by) : tapers ? s.w1 : ease(wide, at);
		return tapers ? middle * Math.max(least, part(at, s.w0 / s.w1, s.w2 / s.w1)) : middle;
	};
	const thickAt = (at: number, by: number) => {
		const middle = thick ? Math.max(0.05, valueAt(thick, at, by)) : s.thick;
		return tapers || swell
			? Math.max(0.05, middle * (swell ? ease(swell, at) : part(at, thin0, thin2)))
			: middle;
	};
	const turn = (at: number, by: number) =>
		curves.twist
			? valueAt(curves.twist, at, by)
			: s.twist * (s.wavy ? Math.sin(at * 9) * 0.35 : at);
	// Round a loop the twist comes to whole turns, a quarter for a square rope, so that its end is as its start.
	const whole = s.shape === "rope" ? 90 : 360;
	const over = loop ? turn(1, 0.5) - turn(0, 0.5) : 0;
	const mend = loop ? Math.round(over / whole) * whole - over : 0;
	/** Where `g` along the whole line is among its points: at one of them, what that has is had whole. */
	const pointAt = (g: number) => {
		if (!mine) return 0;
		if (g >= 1) return 1;
		base.at(g, spot, 0);
		return base.through;
	};
	return {
		/** That what follows is asked of a lock `length` studs long. */
		over: (length: number) => tapers?.over(length),
		lies: (s.lie ?? "free") !== "free",
		wander: s.strays?.wander ?? 0,
		tapered: !!tapers && !loop,
		/** Whether its pieces are not all as long, and how long one is `at` along, of its usual length. */
		uneven: (!!tapers && !loop) || !!longs,
		long: (at: number, short: number) =>
			(loop || !tapers ? 1 : shortened(part(at, s.w0 / s.w1, s.w2 / s.w1))) *
			(longs ? ease(longs, pointAt(at * short)) : 1),
		/** `at` along the strand, `g` along the whole line: a lock may stop short of its end. */
		width: (at: number, g: number, by: number, least?: number) =>
			Math.max(0.06, widthAt(at, by, least) * (press ? ease(press, pointAt(g)) : 1)),
		/** How far out from its line it is `at` along, so as to lie on what is under it however thin or thick it is there. */
		rest:
			s.lie === "on" || s.lie === "over"
				? (at: number, g: number) => {
						const p = pointAt(g);
						return restMore(
							s,
							Math.max(0.06, widthAt(at, 0.5) * (press ? ease(press, p) : 1)),
							thickAt(at, 0.5) * (thicks ? ease(thicks, p) : 1),
						);
					}
				: undefined,
		/**
		 * Every piece of `to` at once, `at` known: its width, its tip and its
		 * thickness, and in `spins` how far it is turned about the line.
		 */
		pieces: (to: Strand, short: number, part: number, set: number, lean: number) => {
			for (let i = 0; i < to.count; i++) {
				const at = to.at[i];
				const p = pointAt(at * short);
				const z = set + i;
				to.width[i] =
					Math.max(0.06, widthAt(at, luck(z, 33)) * (press ? ease(press, p) : 1)) *
					part *
					(size ? 1 + (luck(z, 41) * 2 - 1) * size : 1);
				to.tip[i] =
					((tip ? valueAt(tip, at, luck(z, 32)) : s.tip) +
						(leans ? ease(leans, p) * 35 : 0) +
						(tips ? ease(tips, p) : 0)) *
					RAD;
				to.thick[i] = thickAt(at, luck(z, 34)) * (thicks ? ease(thicks, p) : 1);
				spins[i] = (turn(at, luck(z, 31)) + mend * at + lean + (rolls ? ease(rolls, p) : 0)) * RAD;
				if (rolled) spins[i] += (luck(z, 42) * 2 - 1) * rolled * RAD;
			}
		},
		/**
		 * How far along the colours each piece of `to` is, `at` known, into its
		 * `tones`, and times how light into its `shades`. All of them are at
		 * `over` where that is not below 0.
		 */
		dyes: (to: Strand, short: number, over: number) => {
			for (let i = 0; i < to.count; i++) {
				const z = to.set + i;
				const at = to.at[i];
				const tone = over >= 0 ? over : hues ? ease(hues, pointAt(at * short)) : at;
				to.tones[i] = stain ? clamp(tone + (luck(z, 45) - 0.5) * stain, 0, 1) : tone;
				to.shades[i] = stain ? 1 + (luck(z, 46) - 0.5) * stain * 0.9 : 1;
			}
		},
		/** What its points have of their own there. */
		own: (g: number) => {
			const p = pointAt(g);
			return { w: press ? ease(press, p) : 1, thick: thicks ? ease(thicks, p) : 1 };
		},
		/** Where its strands that part lie, where that was found out and the line has not changed much since. */
		parted:
			f.parted &&
			!loop &&
			f.parted.of === f.pts.length &&
			f.parted.strands.length === Math.round(s.locks) &&
			Math.abs(base.length / (f.parted.long || 1) - 1) < 0.3
				? f.parted.strands
				: undefined,
		/** How high its pieces are along the middle. */
		high: Math.max(0.05, restOf(s) * 2),
		/** How far the ribbon's edges come down from its middle, of its width; none where it is flat all along. */
		bow:
			bows || (!s.tips && s.shape === "plate" && s.bow)
				? (g: number) => (s.bow ?? 0) + (bows ? ease(bows, pointAt(g)) : 0)
				: undefined,
		/** How far the first line is turned about itself `g` along it, and how far it is tipped, chance left out: degrees. */
		turned: (g: number) => turn(g, 0.5) + mend * g + (rolls ? ease(rolls, pointAt(g)) : 0),
		tipped: (g: number) =>
			(tip ? valueAt(tip, g, 0.5) : s.tip) +
			(leans ? ease(leans, pointAt(g)) * 35 : 0) +
			(tips ? ease(tips, pointAt(g)) : 0),
	};
}
type Readings = ReturnType<typeof readings>;

/** Draws `base` through the points of `f`; whether that is long enough to lay anything along. */
function layBase({ pts, r, s, climbs, made = 1, under = 0 }: Laid, loop: boolean): boolean {
	if (pts.length < 2) return false;
	if (through.length < Math.max(31, pts.length) * 3)
		through = new Float64Array(Math.max(31, pts.length) * 3);
	pts.forEach((q, i) => {
		through.set(q.p, i * 3);
	});
	base.smooth(through, pts.length, (i) => !!pts[i].sharp, loop);
	if (s.sag)
		base.sag(
			upOf({ r }).map((v) => -v),
			s.sag,
			made === 1 ? undefined : under,
		);
	const steps = loop ? undefined : (climbs ?? stepsOf(s));
	lifts = steps ? base.climb(upOf({ r }), ...steps) : undefined;
	return base.length >= 0.2;
}
/** How high and how long the steps are that a line climbs in. */
type Steps = [rise: number, pitch: number];
/** A path laid along with another: with its steps, which it goes up with, and hanging so much `under` it, of how far apart its ends are. */
type Laid = PathShape & { climbs?: Steps; under?: number };
/** How far up the line was lifted for its steps, at even places through its points; none where it has none. */
let lifts: number[] | undefined;
function stepsOf({ tips, w1 }: PathStyle): Steps | undefined {
	if (!tips?.rise) return undefined;
	const long = tips.list.reduce((sum, tip) => sum + holdTip(tip, tips).box[2], 0);
	const pitch = (long / tips.list.length) * (1 + (tips.gap ?? 0)) * (w1 / tipWidth(tips));
	return [tips.rise, pitch];
}

/** Which way is up in the world, in the space of `f`. */
export const upOf = ({ r }: Pick<PathShape, "r">): Vec =>
	[0, 1, 2].map((q) => r?.[q][1] ?? (q === 1 ? 1 : 0)) as Vec;

/** `line` moved `across` it and `out` of what it lies on, or up where `up` says which way that is. */
function moveLine(
	line: Line,
	m: number,
	[across, out]: readonly [number, number],
	up?: readonly number[],
): Line {
	const n = Math.max(48, Math.min(600, Math.round(line.length * 4)));
	const points = moved.room(n, strand.loop);
	for (let i = 0; i <= n; i++) {
		const at = i / n;
		frameAt(m, at);
		if (up) {
			for (let q = 0; q < 3; q++) W[q] = up[q];
			cross(W, 3, W, 0, W, 6);
			unit(W, 6);
		}
		for (let q = 0; q < 3; q++) points[i * 3 + q] = W[9 + q] + W[6 + q] * across + W[q] * out;
	}
	moved.measure();
	moved.corners = [...line.corners];
	return moved;
}

/** `f` with what was upright of it held by the line alone; `f` itself where nothing was. */
function followed(f: PathShape): PathShape {
	const { upright, tips, ...s } = f.s;
	if (!(upright || tips?.upright) || hangsEach(f) || tips?.rise) return f;
	const { upright: _, ...held } = tips ?? {};
	return { ...f, s: { ...s, ...(tips ? { tips: { ...held, list: tips.list } } : {}) } };
}

/** Lays each strand of `f` in `strand` in turn, and calls `each` when it is there. */
function layStrands(own: PathShape, each: (s: Strand) => void): void {
	const f = own.s.follow ? followed(own) : own;
	const { s } = f;
	const pts = f.pts;
	const loop = !!f.closed && pts.length > 2;
	seed = f.seed ?? 0;
	if (!layBase(f, loop)) return;
	const m = carryFrame(f, loop);
	if (f !== own) faceUpwards(m, upOf(f), s.tips?.at === "head");
	const read = readings(f, loop);
	const locks = Math.max(1, Math.round(s.locks));
	if (locks > 1 && read.parted) flatly = facing.slice(0, (m + 1) * 3);
	const strands = s.tips ? 1 : clamp(Math.round(s.strands ?? 1), 1, 6);
	const wind = s.wind ?? WIND;
	const laid = laidStrands(strands);
	const step = Math.max(0.12, s.piece * (1 - s.overlap));
	// One strand may wind round the line too, or to and fro along it.
	const coil = strands === 1 && !s.tips ? (s.coil ?? 0) : 0;
	strand.loop = loop;
	const { taper } = s;
	strand.soft = [taper?.start, taper?.end ?? taper?.start].map(
		(end) => !loop && !!end && end.shape <= SOFT,
	);
	for (let k = 0; k < locks; k++) {
		const short = locks > 1 && !loop ? lockLuck(seed, k, s).short : 1;
		const line =
			locks > 1
				? layLock(f, m, k, short, loop, read)
				: s.shift
					? moveLine(base, m, s.shift, s.upright && upOf(f))
					: base;
		const turns =
			strands > 1 || coil
				? loop
					? Math.round((wind * line.length) / 10)
					: (wind * line.length) / 10
				: 0;
		read.over(line.length);
		if (read.uneven) pace.set((at) => read.long(at, short));
		strand.lock = k;
		strand.short = short;
		for (let r = 0; r < strands + (laid.heart ? 1 : 0); r++) {
			const heart = r === strands;
			const winds = (strands > 1 && !heart) || coil > 0;
			strand.index = r;
			strand.heart = heart;
			const own = winds
				? windLine(
						line,
						m,
						read,
						coil || laid.out,
						turns,
						coil && locks > 1 ? luck(k, 5) : r / strands,
						short,
						step,
						coil > 0 && !!s.level,
					)
				: line;
			const part = heart ? laid.heart : laid.thick;
			// Each strand has chances of its own; one alone keeps those it had before there were strands.
			const set = (k * (strands + 1) + r) * 4096;
			strand.set = set;
			strand.strips = 1;
			if (s.tips) layTips(f, s.tips, own, m, read, short);
			else if (s.shape === "bead") layBeads(own, m, read, part, short, set);
			else {
				let count = clamp(
					Math.round((own.length / step) * (read.uneven ? pace.more : 1)),
					2,
					LINE_MOST,
				);
				if (winds)
					count = Math.max(count, Math.min(STRAND_MOST, Math.ceil(TURN_PIECES * Math.abs(turns))));
				count = Math.max(count, own.corners.length + 1);
				if (loop) count = Math.max(4, 2 * Math.round(count / 2));
				// Lying on something it hardly leans: an edge would go into that.
				const lean = locks > 1 ? (luck(k, 1) - 0.5) * (read.lies ? 6 : 30) : 0;
				layPieces(own, m, read, part, short, count, strands > 1 ? set : k * count, lean);
				if (s.shape === "plate") {
					edgesOf(strand);
					if (read.bow && strands < 2) bendAcross(strand, read.bow);
				}
			}
			// Colours that go across: from the first lock to the last, or from strand to strand of the only one.
			const [nth, all] = locks > 1 ? [k, locks] : [heart ? strands / 2 : r, strands];
			read.dyes(strand, short, s.across && all > 1 ? nth / (all - 1) : -1);
			each(strand);
		}
	}
}

/** How the first line faces, while a lock has its own way in `facing`. */
let flatly = new Float64Array(0);

/**
 * The line of lock `k` of several: it leaves the first line sideways and out,
 * more the further along; round a loop, there and back. One laid on what is
 * under it goes and faces as it lies there.
 */
function layLock(
	f: PathShape,
	m: number,
	k: number,
	short: number,
	loop: boolean,
	read: Readings,
): Line {
	const laid = read.parted?.[k];
	if (laid) return layParted(laid, m);
	const { u, j } = lockLuck(seed, k, f.s);
	const [aside, over] = f.s.shift ?? [0, 0];
	const points = Math.max(8, Math.min(30, Math.round(base.length / 1.2)));
	const count = loop ? points : points + 1;
	for (let i = 0; i < count; i++) {
		const at = (i / points) * short;
		const s = loop ? Math.sin(at * Math.PI) ** 2 : at;
		faceAt(m, at, W, 0);
		wayAt(base, at, 0.01, W, 3);
		cross(W, 3, W, 0, W, 6);
		if (f.s.upright) {
			W.set(upOf(f));
			cross(W, 3, W, 0, W, 6);
			unit(W, 6);
		}
		const side = lockSide(f.s, k, u, j, s) + aside;
		const out = lockOut(f.s, j, s, loop ? 0 : i / points, read.high) + over;
		base.at(at, W, 9);
		for (let q = 0; q < 3; q++) through[i * 3 + q] = W[9 + q] + W[6 + q] * side + W[q] * out;
	}
	locked.smooth(through, count, never, loop);
	return locked;
}

/** How the first line goes at `at` along it, into `W`: the way out of it, along it and across it, and where that is. */
function frameAt(m: number, at: number): void {
	// At its very ends by what is just before them: the last of a hand's line may turn back on itself.
	wayAt(base, clamp(at, 0.03, 0.97), 0.02, W, 3);
	faceAt(m, at, W, 0);
	square(W, 0, W, 3);
	cross(W, 3, W, 0, W, 6);
	base.at(at, W, 9);
}

/** A place of one of several strands: how far along the first line, 0 to 1, where that is, and how it faces. */
export interface LockPlace {
	at: number;
	p: Vec;
	n: Vec;
}

/** Each strand of `f`, a line that does not close, as it lies: `count` places and one more of each. */
export function lockLines(f: PathShape, count: number): LockPlace[][] {
	if (!layBase(f, false)) return [];
	seed = f.seed ?? 0;
	const m = carryFrame(f, false);
	const read = readings(f, false);
	if (read.parted) flatly = facing.slice(0, (m + 1) * 3);
	return Array.from({ length: Math.round(f.s.locks) }, (_, k) => {
		const { short } = lockLuck(seed, k, f.s);
		const line = layLock(f, m, k, short, false, read);
		return Array.from({ length: count + 1 }, (_, i): LockPlace => {
			const at = (i / count) * short;
			faceAt(m, at, W, 0);
			line.at(i / count, W, 9);
			return { at, p: [W[9], W[10], W[11]], n: [W[0], W[1], W[2]] };
		});
	});
}

/** The line of a strand laid by itself, from its places as the first line has them; and in `facing`, how it faces along it. */
function layParted(laid: readonly number[], m: number): Line {
	const count = laid.length / 5;
	if (through.length < count * 3) through = new Float64Array(count * 3);
	facing.set(flatly);
	for (let i = 0; i < count; i++) {
		const [at, x, y, z] = laid.slice(i * 5, i * 5 + 4);
		frameAt(m, at);
		for (let q = 0; q < 3; q++)
			through[i * 3 + q] = W[9 + q] + W[6 + q] * x + W[q] * y + W[3 + q] * z;
	}
	for (let i = 0, j = 0; i <= m; i++) {
		const at = i / m;
		while (j < count - 2 && laid[(j + 1) * 5] < at) j++;
		const [a, b] = [laid[j * 5], laid[(j + 1) * 5]];
		const t = clamp((at - a) / (b - a || 1), 0, 1);
		const from = laid[j * 5 + 4];
		// The shorter way from the one to the other.
		const by = ((((laid[j * 5 + 9] - from) % 360) + 540) % 360) - 180;
		spin(facing, i * 3, going, i * 3, (from + by * t) * RAD);
	}
	locked.smooth(through, count, never, false);
	return locked;
}

/** How a line goes at one place along it: where that is, and the ways across it, out of it and along it. */
export interface LineFrame {
	at: number;
	o: Vec;
	across: Vec;
	out: Vec;
	along: Vec;
	/** What its points have of their own there: times its width, and its thickness. */
	w: number;
	thick: number;
	/** How long all of the line is. */
	length: number;
}

/** The first line of `f` at each of `places`, 0 to 1 along it. None for a path too short to be one. */
export function lineFrames(f: PathShape, places: readonly number[]): LineFrame[] {
	const loop = !!f.closed && f.pts.length > 2;
	if (!layBase(f, loop)) return [];
	const m = carryFrame(f, loop);
	const read = readings(f, loop);
	return places.map((at) => {
		frameAt(m, at);
		const [out, along, across, o] = [0, 3, 6, 9].map((i) => [W[i], W[i + 1], W[i + 2]] as Vec);
		return { at, o, across, out, along, ...read.own(at), length: base.length };
	});
}

/** The line of one strand laid round `line`: `turns` round it in all, from `start` of a turn, `out` of the width away. */
function windLine(
	line: Line,
	m: number,
	read: Readings,
	out: number,
	turns: number,
	start: number,
	short: number,
	step: number,
	level = false,
): Line {
	const n = Math.min(
		4000,
		Math.max(48, Math.ceil(24 * Math.abs(turns)), Math.round(line.length / step) * 2),
	);
	const points = wound.room(n, strand.loop);
	for (let i = 0; i <= n; i++) {
		const s = i / n;
		wayAt(line, s, 0.01, W, 0);
		faceAt(m, s * short, W, 3);
		square(W, 3, W, 0);
		cross(W, 0, W, 3, W, 6);
		const a = (turns * s + start) * 2 * Math.PI;
		const far = read.width(s, s * short, 0.5) * out;
		const c = level ? 0 : Math.cos(a) * far;
		const d = Math.sin(a) * far;
		line.at(s, W, 9);
		const up = read.rest?.(s, s * short) ?? 0;
		for (let q = 0; q < 3; q++) points[i * 3 + q] = W[9 + q] + W[3 + q] * (c + up) + W[6 + q] * d;
	}
	wound.measure();
	return wound;
}

/** Moves the joint at `o`, `at` along its line, to where its piece lies on what is under it. */
function settle(
	joints: Float64Array,
	o: number,
	m: number,
	read: Readings,
	at: number,
	short: number,
): void {
	const up = read.rest?.(at, at * short) ?? 0;
	faceAt(m, at * short, W, 0);
	for (let q = 0; q < 3; q++) joints[o + q] += W[q] * up;
}

/** Moves each joint but the first and the last to one side, as its chance has it. */
function wander(count: number, m: number, read: Readings, short: number, set: number): void {
	const { joints } = strand;
	const loose = Float64Array.from(joints.subarray(0, (count + 1) * 3));
	for (let i = strand.loop ? 0 : 1; i < count; i++) {
		const v = i * 3;
		const before = i > 0 ? v - 3 : (count - 1) * 3;
		for (let q = 0; q < 3; q++) W[q] = loose[v + 3 + q] - loose[before + q];
		faceAt(m, steps[i] * short, W, 3);
		cross(W, 0, W, 3, W, 6);
		unit(W, 6);
		const far =
			(luck(set + i, 48) * 2 - 1) * read.wander * read.width(steps[i], steps[i] * short, 0.5);
		for (let q = 0; q < 3; q++) joints[v + q] += W[6 + q] * far;
	}
	if (strand.loop) joints.copyWithin(count * 3, 0, 3);
}

/** Joints at even steps along `line`, one on each of its corners, and what is between each two. */
function layPieces(
	line: Line,
	m: number,
	read: Readings,
	part: number,
	short: number,
	count: number,
	set: number,
	lean: number,
): void {
	strand.room(count);
	if (spins.length <= count) {
		spins = new Float64Array(Math.ceil(count * 1.5) + 1);
		steps = new Float64Array(spins.length);
	}
	strand.count = count;
	if (read.uneven) {
		stepsOn(
			line.corners.map((at) => pace.before(at)),
			count,
			steps,
		);
		pace.spread(steps, count);
	} else stepsOn(line.corners, count, steps);
	const { joints, along, across, out, at, length } = strand;
	line.walk(steps, count, joints);
	if (read.rest && line !== wound)
		for (let i = 0; i <= count; i++) settle(joints, i * 3, m, read, steps[i], short);
	if (read.wander) wander(count, m, read, short, set);
	for (let i = 0; i < count; i++) {
		const v = i * 3;
		for (let q = 0; q < 3; q++) along[v + q] = joints[v + 3 + q] - joints[v + q];
		const l = unit(along, v);
		length[i] = l < 1e-4 ? 0 : l;
		at[i] = (steps[i] + steps[i + 1]) / 2;
	}
	facePieces(m, strand, short);
	read.pieces(strand, short, part, set, lean);
	for (let i = 0; i < count; i++) {
		const v = i * 3;
		if (spins[i] !== 0) spin(out, v, along, v, spins[i]);
		cross(along, v, out, v, across, v);
		unit(across, v);
	}
}

/**
 * Beads along `line`, each as wide as it says there and touching the next: as
 * many as come nearest to filling it, an even number round a loop, and then
 * all made a little larger or smaller to fill it exactly.
 */
function layBeads(
	line: Line,
	m: number,
	read: Readings,
	part: number,
	short: number,
	set: number,
): void {
	const { loop } = strand;
	const least = loop ? 4 : 2;
	const L = line.length;
	let x = 0;
	/** How far the beads so far reach, and those one fewer did, and two. */
	let reach = 0;
	let one = 0;
	let two = 0;
	let n = 0;
	while (n < BEADS_MOST) {
		strand.room(n + 1);
		const by = luck(set + n, 33);
		const was = n > 0 ? strand.width[n - 1] : 0;
		let d = read.width(x / L, (x / L) * short, by) * part;
		// In a taper as wide as it says at the bead's own middle, and no less than some of the line's.
		for (let k = 0; k < 4 && read.tapered; k++) {
			const at = n > 0 ? Math.min(1, (reach + (was + d) / 2) / L) : 0;
			d = read.width(at, at * short, by, LEAST_BEAD) * part;
		}
		strand.width[n] = d;
		two = one;
		one = reach;
		if (loop) reach += d;
		else if (n > 0) reach += (was + d) / 2;
		n++;
		x += d;
		if (reach >= L && n >= least && !(loop && n % 2)) break;
	}
	const fewer = loop ? 2 : 1;
	const less = loop ? two : one;
	if (n - fewer >= least && L - less < reach - L) {
		n -= fewer;
		reach = less;
	}
	const grow = L / reach;
	const { joints, along, across, out, at, width, length } = strand;
	strand.count = n;
	let from = 0;
	for (let i = 0; i < n; i++) {
		if (i > 0) from += ((width[i - 1] / grow + width[i]) / 2) * grow;
		width[i] *= grow;
		const v = i * 3;
		const s = from / L;
		at[i] = s;
		length[i] = width[i];
		line.at(s, joints, v);
		if (read.rest && line !== wound) settle(joints, v, m, read, s, short);
		wayAt(line, s, 0.01, along, v);
		faceAt(m, s * short, out, v);
		square(out, v, along, v);
		cross(along, v, out, v, across, v);
		unit(across, v);
	}
}

/** Copies of tips a lock has at most. */
const TIPS_MOST = 2000;
/** The copies of the strand laid last. */
let copies: TipCopy[] = [];
/** Those of all strands, each with its stretch of the line, where they hang by themselves. */
let hanging: Hanging[] = [];

/**
 * Copies of `tips` along `line`, as many as come nearest to filling each
 * stretch between two corners, and the gaps between them, or they themselves,
 * then made to fill it. Each is held along the chord from its start to its
 * end, so that a long one does not stick out of a bend at both.
 */
function layTips(f: PathShape, tips: Tips, line: Line, m: number, read: Readings, short: number) {
	const { list, order, fit, gap = 0, at: held, upright } = tips;
	const { set } = strand;
	const { size = 0, turn: about = 0, place = 0 } = f.s.strays ?? {};
	const all = list.reduce((sum, { often = 1 }) => sum + often, 0);
	const L = line.length;
	const w1 = f.s.w1;
	/** Which one is the `i`th, as it is held, and how many times its size. */
	const nth = (i: number, at: number) => {
		let k = i % list.length;
		if (order === "chance" && all > 0) {
			let left = luck(set + i, 47) * all;
			for (k = 0; k < list.length - 1 && left >= (list[k].often ?? 1); k++)
				left -= list[k].often ?? 1;
		}
		const held = holdTip(list[k], tips);
		const wide = read.width(at, at * short, luck(set + i, 33), LEAST_BEAD);
		// Several tips are each as much larger as the line is wider: not all made as wide as each other.
		const first = tipWidth(tips);
		const by = Math.max(0.02, (wide / first) * (1 + (luck(set + i, 41) * 2 - 1) * size));
		return { k, by, long: Math.max(0.02, held.box[2] * by) };
	};
	copies = [];
	// A row of what hangs has the same gap between any two, and none that has no room.
	const even = hangsEach(f) ? f.hung?.even : undefined;
	const apart = even === undefined ? 0 : pitchOf(f.s).gap * even;
	const spanOf = (long: number) =>
		Math.max(0.02, even === undefined ? long * (1 + gap) : long + apart);
	const upwards = upOf(f);
	const ends = [0, ...line.corners, 1];
	for (let part = 1; part < ends.length && copies.length < TIPS_MOST; part++) {
		const [from, to] = [ends[part - 1], ends[part]];
		const room = (to - from) * L;
		const first = copies.length;
		const row: ReturnType<typeof nth>[] = [];
		let filled = 0;
		let was = 0;
		while (first + row.length < TIPS_MOST) {
			const at = (x: number) => from + Math.min(room, x) / L;
			// As large as the line has it at its own middle.
			let one = nth(first + row.length, at(filled));
			one = nth(first + row.length, at(filled + one.long / 2));
			row.push(one);
			was = filled;
			filled += spanOf(one.long);
			if (filled >= room - (even === undefined ? 0 : 1e-3)) break;
		}
		const over = even === undefined ? room - was < filled - room : filled > room + 1e-2;
		if (row.length > 1 && over) {
			row.pop();
			filled = was;
		}
		const grow = room / filled;
		let start = from;
		for (const { k, by, long } of row) {
			const i = copies.length;
			const span = (spanOf(long) * grow) / L;
			const middle = start + span / 2;
			start += span;
			const half = fit === "stretch" ? (span * (long / spanOf(long))) / 2 : long / 2 / L;
			// Round a loop it runs on past the seam; at an end it stops, and is held by what there is.
			const inside = (s: number) =>
				strand.loop && line.corners.length === 0 ? s : clamp(s, from, to);
			line.at(inside(middle - half), W, 0);
			line.at(inside(middle + half), W, 3);
			const p: Vec = [(W[0] + W[3]) / 2, (W[1] + W[4]) / 2, (W[2] + W[5]) / 2];
			// Steps are each as far above the last, also where the line begins to climb or ends to.
			if (lifts) {
				line.at(inside(middle), spot, 0);
				for (let q = 0; q < 3; q++) p[q] = spot[q];
			}
			for (let q = 0; q < 3; q++) W[q] = W[3 + q] - W[q];
			const chord = unit(W, 0);
			if (chord < 1e-6) wayAt(line, middle, 0.01, W, 0);
			faceAt(m, clamp(middle, 0, 1) * short, W, 3);
			const up = read.rest?.(clamp(middle, 0, 1), clamp(middle, 0, 1) * short) ?? 0;
			for (let q = 0; q < 3; q++) p[q] += W[3 + q] * up;
			if (upright) for (let q = 0; q < 3; q++) W[3 + q] = upwards[q];
			if (upright && square(W, 0, W, 3) < 1e-3) {
				// The line goes straight up there: it looks the way the line faces.
				faceAt(m, clamp(middle, 0, 1) * short, W, 0);
				square(W, 0, W, 3);
			} else if (!upright) square(W, 3, W, 0);
			strand.room(i + 1);
			strand.at[i] = middle;
			strand.width[i] = w1;
			copies.push({ tip: k, o: p, r: [p, p, p], scale: [by, long, chord], shade: 1, at: middle });
			strand.along.set(W.subarray(0, 3), i * 3);
			strand.out.set(W.subarray(3, 6), i * 3);
		}
	}
	const n = copies.length;
	strand.count = n;
	// What follows the line reaches down to nothing: it stands on that, whichever way it goes.
	const reaches = !f.s.follow || !!tips.rise;
	if (reaches && list.some(({ parts }) => parts.some(({ down }) => down))) deepen(upwards, short);
	if (spins.length <= n) {
		spins = new Float64Array(Math.ceil(n * 1.5) + 1);
		steps = new Float64Array(spins.length);
	}
	// Its tip, its turn about the line and its thickness as any piece has them; its width is its own.
	read.pieces(strand, short, 1, set, 0);
	const { along, across, out, joints, length, width, thick } = strand;
	for (let i = 0; i < n; i++) {
		const v = i * 3;
		const copy = copies[i];
		const [by, long, chord] = copy.scale;
		if (spins[i] !== 0) spin(out, v, along, v, spins[i]);
		cross(along, v, out, v, across, v);
		unit(across, v);
		if (strand.tip[i]) {
			spin(along, v, across, v, -strand.tip[i]);
			spin(out, v, across, v, -strand.tip[i]);
		}
		const tip = holdTip(list[copy.tip], tips, about ? (luck(set + i, 42) * 2 - 1) * about : 0);
		width[i] = tip.box[0] * by;
		if (place) {
			const side = (luck(set + i, 43) * 2 - 1) * width[i] * place;
			for (let q = 0; q < 3; q++) copy.o[q] += across[v + q] * side;
		}
		thick[i] = tip.box[1] * by;
		length[i] = long;
		joints.set(copy.o, v);
		const axes = [across, out, along].map((A) => [A[v], A[v + 1], A[v + 2]]);
		Object.assign(
			copy,
			copyOf(
				tip,
				held,
				copy.o,
				axes as [number[], number[], number[]],
				by,
				fit === "stretch" ? chord / long : 1,
			),
		);
		if (!hangsEach(f)) continue;
		const head = [0, 1, 2].map((q) => copy.o[q] + (out[v + q] * thick[i]) / 2) as Vec;
		// What is held by its middle or its foot is so no more: its top is where its line is.
		const up = held === "head" ? 0 : (thick[i] / 2) * (held === "middle" ? 1 : 2);
		for (let q = 0; q < 3; q++) {
			copy.o[q] -= out[v + q] * up;
			head[q] -= out[v + q] * up;
		}
		hangCopy(f, copy, head, upwards, luck(set + i, 48));
		joints.set(copy.o, v);
	}
	const gone = f.hung?.gone;
	if (gone?.of === n) for (const i of gone.at) if (copies[i]) copies[i].gone = true;
}

/**
 * Says how far down it is from each copy to what the line lies on: to the lower
 * of those beside it, so that nothing shows between them on a steep slope.
 */
function deepen(up: Vec, short: number): void {
	const by = copies.map(({ at }) => {
		if (!lifts) return 0;
		base.at(at * short, spot, 0);
		return ease(lifts, base.through);
	});
	const low = copies.map(({ o }, i) => o[0] * up[0] + o[1] * up[1] + o[2] * up[2] - by[i]);
	copies.forEach((copy, i) => {
		const deep = by[i] + low[i] - Math.min(low[i], low[i - 1] ?? Infinity, low[i + 1] ?? Infinity);
		if (deep > 1e-6) copy.down = up.map((v) => -v * deep) as Vec;
	});
}

/** Where each copy of a path's tips is, in the path's own space, in the order its pieces are written. None for a path with none. */
export function tipCopies(f: PathShape): TipCopy[] {
	if (f.dabs) return f.pts.flatMap((_, i) => tipCopies(dabAt(f, i)));
	const all: TipCopy[] = [];
	if (f.s.tips)
		layStrands(f, (s) => {
			all.push(
				...copies.flatMap((copy, i) =>
					copy.gone ? [] : [{ ...copy, shade: s.shades[i], at: copy.at * s.short }],
				),
			);
		});
	return all;
}

/** The plates of a strand, `PLATE_WORDS` each, and whether each is one or is cut from the ribbon instead. */
let plates = new Float64Array(0);
let cuts = new Uint8Array(0);
/** The corners of the ribbon at one piece, the joints it is between, and a flat shape seen along it. */
const Q = new Float64Array(12);
const F = new Float64Array(FLAT_WORDS);
const hue = new Float64Array(3);
const P = new Float64Array(PLATE_WORDS);

/** How sharply the line bends from piece `i` into piece `j`. */
const bend = (s: Strand, i: number, j: number): number =>
	j < 0 ? 0 : Math.acos(clamp(dot(s.along, i * 3, s.along, j * 3), -1, 1));

/** Puts `A` at `a` in `P` at `p`. */
function put(p: number, A: Float64Array, a: number, by = 1): void {
	P[p] = A[a] * by;
	P[p + 1] = A[a + 1] * by;
	P[p + 2] = A[a + 2] * by;
}

/** The middle of piece `i`; every second one of a run that lies flat stands out by a hair, so that two never share a face. */
const HAIR = 0.012;
function middle(s: Strand, i: number, flat: boolean): void {
	const v = i * 3;
	const up = flat && (i + s.from) % 2 ? HAIR : 0;
	for (let q = 0; q < 3; q++)
		P[q] = (s.joints[v + q] + s.joints[v + 3 + q]) / 2 + s.out[v + q] * up;
}

/** Across, along and out as a piece's axes, tipped up. */
function tipped(s: Strand, i: number): void {
	const v = i * 3;
	put(3, s.across, v);
	put(6, s.along, v);
	put(9, s.out, v);
	spin(P, 6, P, 3, -s.tip[i]);
	spin(P, 9, P, 3, -s.tip[i]);
}

/** Whether what is made is seen through: then no piece reaches into another. */
let clear = false;

/** How far pieces that lie or stand on the line may turn on it, and leave it. */
const astray = { turn: 0, place: 0 };
/** Moves and turns the piece in `P` as its chances have it. */
function stray(s: Strand, i: number): void {
	const z = s.set + i;
	if (astray.place) {
		const w = s.width[i] * astray.place;
		const side = (luck(z, 43) * 2 - 1) * w;
		const on = (luck(z, 44) - 0.5) * Math.min(w, s.length[i]);
		for (let q = 0; q < 3; q++) P[q] += s.across[i * 3 + q] * side + s.along[i * 3 + q] * on;
	}
	if (astray.turn) {
		const by = (luck(z, 42) * 2 - 1) * astray.turn;
		spin(P, 3, P, 9, by);
		spin(P, 6, P, 9, by);
	}
}

/** The path that each style laid along with another makes: on the same line, as far off what that lies on as its own pieces need. */
export function alsoOf(f: PathShape): PathShape[] {
	const { also = [], lie = "free" } = f.s;
	// What is laid along steps goes up with them.
	const climbs = stepsOf(f.s);
	const follow = f.s.follow && mayFollow(f.s);
	return also.map((s): Laid => {
		const { parted: _, hung: __, ...rest } = f;
		// What is held by its middle or its head is strung on the line; all else lies where that does.
		const strung = s.tips && s.tips.at && s.tips.at !== "foot";
		const up = lie === "free" || strung ? 0 : restOf(s) - restOf(f.s);
		const [across, out] = s.shift ?? [0, 0];
		// By its own way of making, what the first is drawn as is where both hang from.
		const by = (f.made ?? 1) > 1 && f.s.sag !== undefined && s.sag !== undefined;
		const sag = by ? f.s.sag : (s.sag ?? f.s.sag);
		return {
			...rest,
			...(climbs ? { climbs } : {}),
			...(by ? { under: (s.sag ?? 0) - (f.s.sag ?? 0) } : {}),
			s: {
				...s,
				...(follow ? { follow } : {}),
				lie: strung ? "free" : lie,
				...(sag ? { sag } : {}),
				...(across || out + up ? { shift: [across, out + up] } : {}),
			},
		};
	});
}

/** The pieces of a path, added to `out` in its own space. */
export function pathPieces(f: PathShape, out: PieceWriter): void {
	if (f.dabs) return dabPieces(f, out);
	const first = onePath(f, out, 0);
	alsoOf(f).reduce((from, one) => onePath(one, out, from), first);
}

/** Those of each of its patches, all of one said to be for that patch's share of the way. */
function dabPieces(f: PathShape, out: PieceWriter): void {
	const n = f.pts.length;
	for (let i = 0; i < n; i++) {
		const from = out.count;
		pathPieces(dabAt(f, i), out);
		for (let k = from; k < out.count; k++) {
			out.ways[k * 2] = i / n;
			out.ways[k * 2 + 1] = (i + 1) / n;
		}
	}
}

/** Says of the piece that follows, `i` of `s`, which stretch of the line it is made for: between its joints, or half way to those beside it. */
function stretch(s: Strand, i: number, single: boolean, out: PieceWriter): void {
	const { way } = out;
	if (!single) {
		way[0] = steps[i] * s.short;
		way[1] = steps[i + 1] * s.short;
		return;
	}
	const { at } = s;
	const last = s.count - 1;
	const half = last > 0 ? Math.abs(i > 0 ? at[i] - at[i - 1] : at[1] - at[0]) / 2 : 0.5;
	way[0] = Math.max(0, (at[i] - half) * s.short);
	way[1] = Math.min(1, (i < last ? (at[i] + at[i + 1]) / 2 : at[i] + half) * s.short);
}

/** The pieces of one style along a path, the first of them numbered `first`; the number after the last. */
function onePath(f: PathShape, out: PieceWriter, first: number): number {
	const { shape, close } = f.s;
	clear = !!f.s.transparency;
	const overlap = clear ? 0 : f.s.overlap;
	astray.turn = (f.s.strays?.turn ?? 0) * RAD;
	astray.place = f.s.strays?.place ?? 0;
	const colour = colourAt(f.s, !!f.closed && f.pts.length > 2);
	hanging = [];
	layStrands(f, (s) => {
		// What fills the middle of a rope is not for looking at.
		if (clear && s.heart) {
			first += s.count;
			return;
		}
		const by = s.heart ? 0.8 : [1, 0.95, 0.88][s.index % 3];
		const dyeOf =
			({ tones, shades }: Strand): Dye =>
			(i, shade) => {
				colour(tones, i, hue);
				const k = SHADES[shade] * by * shades[i];
				for (let q = 0; q < 3; q++) ink[q] = Math.min(1, hue[q] * k);
			};
		const dye = dyeOf(s);
		const { tips } = f.s;
		if (tips) {
			copies.forEach((copy, i) => {
				if (copy.gone) return;
				out.cell = first + i;
				stretch(s, i, true, out);
				writeCopy(tips.list[copy.tip], { ...copy, shade: s.shades[i] }, out);
				if (copy.hangs) hanging.push({ hangs: copy.hangs, way: [out.way[0], out.way[1]] });
			});
			first += s.count;
			return;
		}
		if (shape === "plate") {
			const n = s.strips;
			if (n < 2) ribbon(s, out, first, 1, overlap, close, dye);
			// Stretches that bend in strips, those that hardly do as they are.
			for (let a = 0, b = 0; n > 1 && a < s.count; a = b) {
				for (b = a + 1; b < s.count && s.flat[b] === s.flat[a]; ) b++;
				if (s.flat[a]) ribbon(s, out, first + (n >> 1), n, overlap, close, dye, a, b);
				else
					for (let k = 0; k < n; k++) {
						const strip = layStrip(s, k, a, b);
						ribbon(strip, out, first + a * n + k, n, overlap, close, dyeOf(strip));
					}
			}
			first += s.count * n;
			return;
		}
		for (let i = 0; i < s.count; i++) {
			if (!(s.length[i] > 0)) continue;
			out.cell = first + i;
			stretch(s, i, shape === "bead", out);
			if (shape === "bead") bead(s, i, out, dye);
			else if (shape === "round") cylinder(s, i, out, close, dye);
			else single(s, i, out, shape, overlap, close, dye);
		}
		first += s.count;
	});
	if (f.s.hang) writeHung(f, hanging, upOf(f), out);
	return first;
}
/** Which of `SHADES` a piece is: as it is, darker, as every second one that lies flat is, or behind either. */
type Shade = 0 | 1 | 2 | 3;
const SHADES = [1, 0.88, 0.93, 0.88 * 0.93];
type Dye = (i: number, shade: Shade) => void;

const shadeOf = (s: Strand, i: number): 0 | 1 => ((i + s.from + s.lock) % 2 ? 0 : 1);

function bead(s: Strand, i: number, out: PieceWriter, dye: Dye): void {
	put(0, s.joints, i * 3);
	put(3, s.along, i * 3);
	put(6, s.out, i * 3);
	put(9, s.across, i * 3);
	P[12] = s.width[i];
	P[13] = s.width[i];
	P[14] = s.width[i];
	stray(s, i);
	dye(i, 0);
	out.add(P, 0, ink, BALL);
}

/** How far a cylinder reaches past its joint with piece `j`, so that the two meet all round. */
function past(s: Strand, i: number, j: number, close: boolean): number {
	const w = s.width[i];
	if (clear) return 0;
	if (!close || j < 0) return w * 0.08;
	const h = bend(s, i, j);
	return h <= ELBOW ? Math.max(w * 0.08, (w / 2) * Math.tan(h / 2) * 1.03) : 0;
}

function cylinder(s: Strand, i: number, out: PieceWriter, close: boolean, dye: Dye): void {
	const w = s.width[i];
	const next = s.piece(i + 1);
	const a0 = past(s, i, s.piece(i - 1), close);
	const a1 = past(s, i, next, close);
	middle(s, i, false);
	for (let q = 0; q < 3; q++) P[q] += (s.along[i * 3 + q] * (a1 - a0)) / 2;
	put(3, s.along, i * 3);
	put(6, s.out, i * 3);
	put(9, s.across, i * 3);
	P[12] = s.length[i] + a0 + a1;
	P[13] = w;
	P[14] = w;
	if (!close) stray(s, i);
	dye(i, 0);
	out.add(P, 0, ink, CYLINDER);
	if (clear) return;
	const knob = (joint: number, d: number) => {
		put(0, s.joints, joint * 3);
		P[12] = d;
		P[13] = d;
		P[14] = d;
		out.add(P, 0, ink, BALL);
	};
	if (i === 0 && s.soft[0]) knob(0, w);
	if (i === s.count - 1 && s.soft[1]) knob(s.count, w);
	if (close && next >= 0 && bend(s, i, next) > ELBOW) knob(i + 1, Math.max(w, s.width[next]));
}

/** A piece that takes no more than its own place: a fin, a square rope's, or a scale. */
function single(
	s: Strand,
	i: number,
	out: PieceWriter,
	shape: "fin" | "rope" | "scale",
	overlap: number,
	close: boolean,
	dye: Dye,
): void {
	const w = s.width[i];
	const l = s.length[i];
	dye(i, shadeOf(s, i));
	tipped(s, i);
	if (shape === "fin") {
		// Standing on the line, its tall end behind.
		middle(s, i, false);
		stray(s, i);
		for (let q = 0; q < 3; q++) {
			const up = P[9 + q];
			P[q] += (up * w) / 2;
			P[9 + q] = -P[6 + q];
			P[6 + q] = up;
		}
		P[12] = s.thick[i];
		P[13] = w;
		P[14] = l * (close ? 1.02 : 1);
		out.add(P, 0, ink, WEDGE);
		return;
	}
	middle(s, i, true);
	if (shape === "scale") {
		stray(s, i);
		spin(P, 3, P, 9, 45 * RAD);
		spin(P, 6, P, 9, 45 * RAD);
		const d = Math.max(w * 0.76, close ? l * 1.02 : 0);
		P[12] = d;
		P[13] = d;
		P[14] = s.thick[i];
	} else {
		const more = close
			? Math.max(asFar(halfBend(s, i, i - 1)), asFar(halfBend(s, i, i + 1))) * w * 0.71
			: 0;
		P[12] = w;
		P[13] = Math.max(l / (1 - overlap), close ? l + 2 * more : 0);
		P[14] = w;
	}
	out.add(P, 0, ink, BLOCK);
}

/** The tangent of half the bend into piece `j`: how far past the joint two outsides cross, of half the width. 0 with no such piece. */
function halfBend(s: Strand, i: number, j: number): number {
	const next = s.piece(j);
	return next < 0 ? 0 : Math.tan(Math.max(bend(s, i, next) / 2, 0.01));
}

/** That as a piece may reach: no further than where its inside corner would come out past the next one's outside. */
const asFar = (t: number): number => (t > 1 ? 1 / t : t);

/** The most a plate may, of its width: half of it round any bend up to a right angle, and less past that. */
const mostPast = (t: number): number => (t > 1 ? 0.5 / t : t > 0 ? 0.5 : 0);

/** The corners of the ribbon at piece `i` in `Q`, in order round it. */
const [a, b, c, d] = [0, 3, 6, 9];
function cornersAt(s: Strand, i: number): void {
	for (let q = 0; q < 3; q++) {
		Q[a + q] = s.edges[edge(i, 0) + q];
		Q[b + q] = s.edges[edge(i, 3) + q];
		Q[c + q] = s.edges[edge(i + 1, 3) + q];
		Q[d + q] = s.edges[edge(i + 1, 0) + q];
	}
}

/** The plate at piece `i` in `plates`; or none, where the ribbon turns too much within it for a flat one. */
function layPlate(s: Strand, i: number, overlap: number, close: boolean): void {
	const w = s.width[i];
	const l = s.length[i];
	const v = i * 3;
	cuts[i] = 0;
	middle(s, i, true);
	let a0 = 0;
	let a1 = 0;
	if (close) {
		cornersAt(s, i);
		const from = dot(P, 0, s.along, v);
		const level = dot(P, 0, s.out, v);
		for (let q = 0; q < 12; q += 3)
			if (Math.abs(dot(Q, q, s.out, v) - level) > s.thick[i] * FLAT) cuts[i] = 1;
		if (cuts[i]) return;
		// On a bend the outside edge is longer than the line: a piece reaches far enough to meet the next there.
		const back = Math.max(from - dot(Q, a, s.along, v), from - dot(Q, b, s.along, v));
		const on = Math.max(dot(Q, c, s.along, v) - from, dot(Q, d, s.along, v) - from);
		if (back > l / 2) a0 = Math.min(back - l / 2, mostPast(halfBend(s, i, i - 1)) * w);
		if (on > l / 2) a1 = Math.min(on - l / 2, mostPast(halfBend(s, i, i + 1)) * w);
	}
	tipped(s, i);
	for (let q = 0; q < 3; q++) P[q] += (s.along[v + q] * (a1 - a0)) / 2;
	P[12] = w;
	P[13] = Math.max(l / (1 - overlap), l + a0 + a1 + (close ? 0.04 : 0));
	P[14] = s.thick[i];
	stray(s, i);
	plates.set(P, i * PLATE_WORDS);
}

/** The plates of a strand from `from` to before `to`, `every` cells apart, and what is cut to the ribbon where they leave some of it showing. */
function ribbon(
	s: Strand,
	out: PieceWriter,
	first: number,
	every: number,
	overlap: number,
	close: boolean,
	dye: Dye,
	from = 0,
	to = s.count,
): void {
	const n = s.count;
	if (cuts.length < n) {
		cuts = new Uint8Array(Math.ceil(n * 1.5));
		plates = new Float64Array(cuts.length * PLATE_WORDS);
	}
	if (clear) {
		// Seen through, no piece may lie behind another: each is cut to its own part of the ribbon.
		for (let i = 0; i < n; i++) {
			if (!(s.length[i] > 0)) continue;
			out.cell = first + i;
			stretch(s, i, false, out);
			dye(i, shadeOf(s, i));
			cornersAt(s, i);
			ink[THICK] = Math.min(s.thick[i], CLEAR);
			facet(out, Q, a, b, c, d, BLOCK);
		}
		return;
	}
	for (let i = 0; i < n; i++) if (s.length[i] > 0) layPlate(s, i, overlap, close);
	for (let i = 0; i < n; i++) {
		if (i < from || i >= to || !(s.length[i] > 0)) continue;
		out.cell = first + i * every;
		stretch(s, i, false, out);
		dye(i, shadeOf(s, i));
		if (close) cornersAt(s, i);
		if (cuts[i]) {
			ink[THICK] = s.thick[i];
			twoTriangles(out, Q, a, b, c, d, BLOCK);
			continue;
		}
		const p = i * PLATE_WORDS;
		out.add(plates, p, ink, BLOCK);
		if (!close) continue;
		if (
			inside(plates, p, Q, a) &&
			inside(plates, p, Q, b) &&
			inside(plates, p, Q, c) &&
			inside(plates, p, Q, d)
		)
			continue;
		let count = 0;
		around[count++] = p;
		for (const off of BESIDE) {
			const j = s.piece(i + off);
			if (j >= 0 && j !== i && !cuts[j]) around[count++] = j * PLATE_WORDS;
		}
		if (allCovered(plates, count, Q, a, b, c, d)) continue;
		dye(i, shadeOf(s, i) ? 3 : 2);
		fillBehind(s, i, out);
	}
}
const BESIDE = [-1, 1, -2, 2];

/** Fills the ribbon at piece `i` behind its plate: seen along it and as wide as it, a block and what slants at its ends. */
function fillBehind(s: Strand, i: number, out: PieceWriter): void {
	const v = i * 3;
	const half = s.width[i] / 2;
	let warp = 0;
	for (let q = 0; q < 3; q++) {
		F[q] = (s.joints[v + q] + s.joints[v + 3 + q]) / 2;
		F[3 + q] = s.along[v + q];
		F[6 + q] = -s.across[v + q];
	}
	const m = dot(F, 0, s.along, v);
	const side = dot(F, 0, s.across, v);
	const level = dot(F, 0, s.out, v);
	for (let q = 0; q < 12; q += 3) warp = Math.max(warp, Math.abs(dot(Q, q, s.out, v) - level));
	/** Where the ribbon's end from `p` to `q` is along the piece, `to` across it. */
	const end = (p: number, q: number, to: number) => {
		const x0 = dot(Q, p, s.across, v) - side;
		const x1 = dot(Q, q, s.across, v) - side;
		const y0 = dot(Q, p, s.along, v) - m;
		const y1 = dot(Q, q, s.along, v) - m;
		return y0 + ((y1 - y0) * (to - x0)) / (x1 - x0 || 1);
	};
	F[9] = half * 2;
	F[10] = end(a, b, half);
	F[11] = end(d, c, half);
	F[12] = end(a, b, -half);
	F[13] = end(d, c, -half);
	ink[THICK] = lining(s.thick[i], warp);
	let far = 0;
	for (let q = 10; q < 14; q++) far = Math.max(far, Math.abs(F[q]));
	if (far <= s.length[i] / 2 + 2 * half && trapezoid(out, F, 0, LINING, WHOLE)) return;
	twoTriangles(out, Q, a, b, c, d, LINING);
}

/** What a path is made of before any piece is: for tests, for handles to be drawn along, and for what stands on it. */
export interface LaidStrand {
	loop: boolean;
	lock: number;
	index: number;
	heart: boolean;
	/** One more than there are pieces; for beads their middles, one each. */
	joints: number[][];
	/** How far along each joint is: in the points of the line, and as a share of it. */
	points: number[];
	shares: number[];
	/** The two edges of the ribbon at each joint; none for any but plates. */
	edges: [number[], number[]][];
	/** The lines a ribbon that bends across is laid between, at each joint from one edge to the other; none for one that does not. */
	bends?: number[][][];
	/** Which of its pieces are one for all of its width even so. */
	flat?: boolean[];
	/** Each piece's way along, across and out, its width, its thickness and its tip; a length of 0 is no piece. */
	along: number[][];
	across: number[][];
	out: number[][];
	width: number[];
	thick: number[];
	tip: number[];
	length: number[];
}

export function pathStrands(f: PathShape): LaidStrand[] {
	const all: LaidStrand[] = [];
	const three = (A: Float64Array, at: number) => [A[at], A[at + 1], A[at + 2]];
	const list = <T>(n: number, of: (i: number) => T) => Array.from({ length: n }, (_, i) => of(i));
	const beads = !!f.s.tips || f.s.shape === "bead";
	layStrands(f, (s) => {
		const joints = beads ? s.count : s.count + 1;
		const words = (A: Float64Array) => [...A.subarray(0, s.count)];
		const ways = (A: Float64Array) => list(s.count, (i) => three(A, i * 3));
		const spans = s.loop ? f.pts.length : f.pts.length - 1;
		const shares = list(joints, (i) => (beads ? s.at[i] : steps[i]) * s.short);
		all.push({
			loop: s.loop,
			lock: s.lock,
			index: s.index,
			heart: s.heart,
			joints: list(joints, (i) => three(s.joints, i * 3)),
			shares,
			points: shares.map((share, i) => {
				if (s.loop && !beads && i === s.count) return spans;
				base.at(share, spot, 0);
				return base.through * spans;
			}),
			edges:
				!f.s.tips && f.s.shape === "plate"
					? list(joints, (i) => [three(s.edges, edge(i, 0)), three(s.edges, edge(i, 3))])
					: [],
			...(s.strips > 1
				? {
						bends: list(joints, (i) =>
							list(s.strips + 1, (k) => three(s.bends, (i * (s.strips + 1) + k) * 3)),
						),
						flat: list(s.count, (i) => s.flat[i] === 1),
					}
				: {}),
			along: ways(s.along),
			across: ways(s.across),
			out: ways(s.out),
			width: words(s.width),
			thick: words(s.thick),
			tip: words(s.tip),
			length: words(s.length),
		});
	});
	return all;
}

/** A point of a path as its handles need it, in the path's own space: where it is, and the ways across, out of and along what is drawn there. */
export interface PointFrame {
	p: number[];
	across: number[];
	out: number[];
	along: number[];
	/** Degrees its pieces are tipped up from the line. */
	tip: number;
}

/** Each point of `f`, in order. None for a path too short to be one. */
export function pathPointFrames(f: PathShape): PointFrame[] {
	const loop = !!f.closed && f.pts.length > 2;
	if (!layBase(f, loop)) return [];
	const m = carryFrame(f, loop);
	const read = readings(f, loop);
	const spans = loop ? f.pts.length : f.pts.length - 1;
	return f.pts.map(({ p }, i) => {
		const g = base.shareOf(i / spans);
		wayAt(base, g, 0.004, W, 0);
		faceAt(m, g, W, 3);
		square(W, 3, W, 0);
		spin(W, 3, W, 0, read.turned(g) * RAD);
		cross(W, 0, W, 3, W, 6);
		return {
			p: [...p],
			across: [W[6], W[7], W[8]],
			out: [W[3], W[4], W[5]],
			along: [W[0], W[1], W[2]],
			tip: read.tipped(g),
		};
	});
}
