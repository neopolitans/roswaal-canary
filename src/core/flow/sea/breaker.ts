/**
 * A wave as a recipe says it, on its smooth surface (`form.ts`): its colours
 * from its foot to its lip, foam along the edge of that and fingers off it.
 * This is the second way waves are made; the first is `waves.ts`.
 */

import { chance, clamp, colourAt, hex, Line, met, valueAt } from "../along.js";
import { CLEAR } from "../cut.js";
import { BALL, type PieceWriter } from "../pieces.js";
import { type CurveStop, DETAIL, type WaveShape } from "../recipe.js";
import { type Along, cutOf, type Fine, thinness, type WaveCut, WaveForm } from "./form.js";
import { four, type Skin, three } from "./skin.js";
import { add, cross, mix, soft, sub, turned, unit, type V } from "./vec.js";

/** How finely water is cut, from its few pieces to its many: degrees between one and the next, and the most columns. */
export function fineness(detail = DETAIL): Fine {
	const turn = 46 * (11 / 46) ** detail;
	return { turn, wide: turn * 0.05, long: turn * 0.022, most: 64 + 340 * detail };
}

/** A number along a wave as a smooth line, from what its curve is at even steps. */
function smoothly(stops: readonly CurveStop[], closed: boolean, k: number): (u: number) => number {
	const n = 96;
	const read = closed ? met(stops) : stops;
	let v = Array.from({ length: n + 1 }, (_, i) =>
		valueAt(read, i / n, chance(closed && i === n ? 0 : i, k)),
	);
	const at = (i: number) => (closed ? v[((i % n) + n) % n] : v[clamp(i, 0, n)]);
	for (let pass = 0; pass < 10; pass++)
		v = v.map((x, i) =>
			!closed && (i === 0 || i === n) ? x : (at(i - 1) + 2 * x + at(i + 1)) / 4,
		);
	return (u) => {
		const x = (closed ? u - Math.floor(u) : clamp(u, 0, 1)) * n;
		const i = Math.min(n - 1, Math.floor(x));
		const t = x - i;
		const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
		return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
	};
}

/** Foam that reaches in less far than this is not there. */
const SEEN = 0.03;

/** Degrees its lip turns for it to rear up, and to curl over. */
export const SPILLS = 100;
export const CURLS_OVER = 225;

interface Breaker {
	form: WaveForm;
	/** How much foam it has at `u`, 0 to 1. */
	foams: (u: number) => number;
	reach: (u: number) => readonly [over: number, under: number];
	/** How far from its ends it is, 0 to 1. */
	in: (u: number) => number;
}

function breakerOf(f: WaveShape): Breaker | null {
	const { s, pts } = f;
	const closed = !!f.closed && pts.length > 2;
	if (pts.length < 2) return null;
	const line = new Line();
	line.smooth(
		new Float64Array(pts.flatMap(({ p }) => p)),
		pts.length,
		(i) => !!pts[i].sharp,
		closed,
	);
	if (line.length < 0.2) return null;
	const { curves = {} } = s;
	const track = (key: keyof typeof curves, k: number) => {
		const stops = curves[key];
		return stops && smoothly(stops, closed, k);
	};
	const [highs, bases, leans, curls, hollows, lips] = (
		["high", "base", "lean", "curl", "hollow", "lip"] as const
	).map((key, i) => track(key, 41 + i));
	const H = curves.high ? Math.max(...curves.high.map(({ v }) => v)) : s.high;
	if (H < 0.05) return null;
	/** What it rises over at each end, of its length: longer where it runs out than where it begins. */
	const ends = closed || highs ? 0 : Math.min(s.ends, 0.4);
	const [first, last] = [ends * 0.95, ends * 1.55];
	/** From the 40% on, where the two meet, its middle is narrower instead. */
	const sharp = 1 + Math.max(0, s.ends - 0.4) * 8;
	const rise = (u: number): number => {
		if (highs) return clamp(highs(u) / H, 0, 1);
		if (u < first) return soft(u / first) ** (0.9 * sharp);
		return 1 - u < last ? soft((1 - u) / last) ** (0.75 * sharp) : 1;
	};
	/** How far over it goes for so many degrees: where it curls it does so past its highest, till what it throws comes down to the water, so that the edge of its lip is one long line. */
	const over = (u: number): number => {
		const turns = curls ? curls(u) : s.curl;
		const k = clamp(turns / SPILLS, 0, 1);
		const more = Math.max(0, turns - SPILLS) / (CURLS_OVER - SPILLS);
		if (curls || ends === 0) {
			const by = curls || !highs ? 1 : soft(rise(u) * 1.2);
			return (k + more * (curls ? 1 : 1.3)) * by;
		}
		const up = u >= first ? soft(Math.min(1, ((1 - u) / last) * 1.05)) : 1;
		const falls = soft((1 - u) / Math.min(1, last * 1.43));
		const low = Math.min(1, more);
		// Where it begins, its lip closes into the water.
		const lands = 1.05 * soft((0.62 - u / first) / 0.42);
		return k * up * (1 - low) + low * (2.95 * falls + lands) + Math.max(0, more - 1);
	};
	const along = (u: number): Along => {
		const r = rise(u);
		return {
			rise: r,
			over: over(u),
			wide: (bases ? bases(u) : s.base) / 1.2 / H,
			lean: ((leans ? leans(u) : s.lean) - 0.6) * 0.8,
			deep: ((hollows ? hollows(u) : s.hollow) - 0.6) * 0.4,
			lip: clamp((lips ? lips(u) : s.lip) / H - 0.11, -0.1, 0.3) * 0.7,
		};
	};
	const inFrom = (u: number): number => {
		if (highs || ends === 0) return soft((rise(u) - 0.12) / 0.4);
		return soft((u / first - 0.08) / 0.32) * soft(((1 - u) / last - 0.226) / 0.645);
	};
	const foamy = s.foamAt < 1;
	const foams = (u: number) => (foamy ? inFrom(u) * clamp(over(u) * 2, 0, 1) : 0);
	// Its edge goes in and out a little, in long waves of its own.
	const round = (line.length / H) * 1.54;
	const reach = (u: number): readonly [number, number] => {
		const e = foams(u);
		const wave =
			1 +
			s.vary *
				0.42 *
				(Math.sin((closed ? Math.round(round / 6.2832) * 6.2832 : round) * u + 1) - 0.15);
		const far = (1 - s.foamAt) * 1.67 * (1 + 0.8 * clamp(2 - over(u), 0, 1));
		return [clamp(far * e * wave, 0.02, 0.96), Math.max(0.02, Math.min(0.12, 1 - s.foamAt) * e)];
	};
	/** Where its foam begins and where it ends. */
	const marks: number[] = [];
	if (foamy && !closed)
		for (let i = 1, had = reach(0)[0] > SEEN; i <= 256; i++) {
			const has = reach(i / 256)[0] > SEEN;
			if (has !== had) marks.push((i - 0.5) / 256);
			had = has;
		}
	const form = new WaveForm({
		line,
		closed,
		high: H,
		side: s.breaks === "left" ? -1 : 1,
		along,
		bow: closed ? 0 : 0.35,
		...(foamy ? { foam: reach, marks } : {}),
	});
	return { form, foams, reach, in: inFrom };
}

/** How far up its colours what is at `s` has them: light where it is thin, deep where it is thick. */
const tint = (s: number): number =>
	s < 1
		? 0.28 + 0.44 * soft(s)
		: s < 2
			? 0.72 + 0.28 * (s - 1)
			: s < 3
				? 1 - 0.58 * soft(s - 2)
				: 0.42 - 0.42 * soft(s - 3);

const level = new Float64Array(1);
const hue = new Float64Array(3);

/** The pieces of a wave, and of those that follow it, added to `out` in its own space. */
export function wavesPieces(f: WaveShape, out: PieceWriter): void {
	breakerPieces(f, out);
	const { sets = 0, apart = SET_APART * f.s.high, detail = DETAIL } = f.s;
	if (f.closed || f.pts.length < 2) return;
	const n = f.pts.length;
	const [a, b] = [f.pts[0].p, f.pts[n - 1].p];
	const way = unit([b[0] - a[0], 0, b[2] - a[2]]);
	const back = f.s.breaks === "left" ? -1 : 1;
	const middle = [0, 1, 2].map((q) => f.pts.reduce((sum, { p }) => sum + p[q], 0) / n) as V;
	for (let i = 1; i <= sets; i++) {
		// Each longer than the one before it and less far over, as they are on their way in.
		const wide = 1 + 0.3 * i;
		const by = 1 - (0.35 * i) / sets;
		const pts = f.pts.map(({ p }, k) => {
			const x = (p[0] - middle[0]) * way[0] + (p[2] - middle[2]) * way[2];
			const go = x * (wide - 1) + apart * 0.2 * (chance(i, 441) - 0.5);
			const off = apart * i + 0.12 * apart * (chance(i * 7 + k, 442) - 0.5);
			return {
				p: [
					p[0] + way[0] * go + way[2] * off * back,
					p[1],
					p[2] + way[2] * go - way[0] * off * back,
				] as V,
			};
		});
		const { curves: _, ...s } = f.s;
		breakerPieces(
			{
				...f,
				pts,
				s: {
					...s,
					high: s.high * (0.86 + 0.2 * chance(i, 443)),
					curl: Math.min(s.curl, SPILLS) * by ** 2,
					claws: 0,
					drops: 0,
					detail: detail * (1 - (0.5 * i) / sets),
				},
			},
			out,
			{ apart: true },
		);
	}
}
/** How far waves that follow one another are apart where that is not said, of their height. */
export const SET_APART = 3.6;

/** `apart`: another shape's cells are not to be taken for this one's. */
export function breakerPieces(
	f: WaveShape,
	out: PieceWriter,
	{ apart }: { apart?: boolean } = {},
): void {
	const { s } = f;
	const one = breakerOf(f);
	if (!one) return;
	const { form } = one;
	const { high: H, side, closed } = form.look;
	const cut = cutOf(form, fineness(s.detail));
	const { columns, of } = cut;
	if (columns.length < 2) return;
	const colour = colourAt(s);
	const foam = hex(s.foam);
	const thick = Math.min(s.thick, s.transparency ? CLEAR : 0.012 * H);
	const ink = new Float64Array(3);
	const skin: Skin = { out, ink, thick, inwards: thick / 2, give: 0.013 * H, grow: 0.001 * H };
	const flip = side > 0;
	const rows = columns[0].p.length - 1;
	columns.slice(1).forEach((B, i) => {
		const A = columns[i];
		const u = (A.u + B.u) / 2;
		const [over, under] = one.reach(u);
		const melt = 1 - one.in(u);
		for (let k = 0; k < rows; k++) {
			const c = [A.p[k], B.p[k], B.p[k + 1], A.p[k + 1]];
			const v = (A.s[k] + A.s[k + 1] + B.s[k] + B.s[k + 1]) / 4;
			const m = form.at(u, v);
			const thin = thinness(form, u, v, m);
			// Foam under the edge of its lip too, and all through where that is as good as one sheet.
			const light =
				over > SEEN &&
				(of[k] === 2 ||
					(of[k] === 3 && under > SEEN) ||
					(of[k] > 2 && of[k] < 5 && thin < 0.07 * H));
			if (light && form.look.foam)
				for (let q = 0; q < 3; q++) ink[q] = foam[q] * (of[k] === 2 ? 1 : 0.94);
			else {
				// Under its stripes its face stays light enough for them to be seen.
				const t = s.lines && v > 3 ? 0.42 + 0.1 * soft(v - 3) : tint(v);
				// Where it sinks into the water it has the colour of that.
				level[0] = t + (0.36 - t) * melt * 0.9;
				colour(level, 0, hue);
				ink.set(hue);
			}
			skin.thick = Math.min(thick, Math.max(0.05, thin * 0.3));
			skin.inwards = skin.thick / 2;
			out.cell = apart ? -1 : i * rows + k;
			four(skin, ...((flip ? c.reverse() : c) as [V, V, V, V]), m);
		}
	});
	out.cell = -1;
	stripes(f, one, cut, skin, colour);
	if (!closed) for (const c of [columns[0], columns[columns.length - 1]]) shut(skin, colour, c);
	if (form.look.foam) fingers(f, one, skin);
}

/** Where `u` is among a net's columns: which it comes after, and how far to the next. */
function columnAt({ columns }: WaveCut, u: number): [i: number, t: number] {
	let i = 0;
	while (i < columns.length - 2 && columns[i + 1].u < u) i++;
	const [a, b] = [columns[i].u, columns[i + 1].u];
	return [i, clamp((u - a) / (b - a || 1), 0, 1)];
}
/** A place on the net itself, and not on the surface that stands for: at `u`, on row `k` or between two. */
function onNet(cut: WaveCut, u: number, k: number): V {
	const [i, t] = columnAt(cut, u);
	const [A, B] = [cut.columns[i].p, cut.columns[i + 1].p];
	const r = Math.min(A.length - 2, Math.floor(k));
	return mix(mix(A[r], B[r], t), mix(A[r + 1], B[r + 1], t), k - r);
}

/** Stripes in its deepest colours, up its back and over, and up its face: each runs with the water, and out in a point at its foot. */
function stripes(
	f: WaveShape,
	one: Breaker,
	cut: WaveCut,
	skin: Skin,
	colour: ReturnType<typeof colourAt>,
): void {
	const n = Math.round(f.s.lines) * 3;
	const { columns } = cut;
	const { form, reach } = one;
	const { high: H, side, line, along } = form.look;
	level[0] = 0.12;
	colour(level, 0, hue);
	skin.ink.set(hue);
	skin.thick = 0.034 * H;
	// Its outer face just off the skin, and the rest of it in that.
	skin.inwards = skin.thick / 2 - 0.011 * H;
	const put = (...c: V[]) => {
		if (side > 0) c.reverse();
		if (c.length > 3) four(skin, ...(c as [V, V, V, V]));
		else three(skin, ...(c as [V, V, V]));
	};
	for (let i = 0; i < n; i++) {
		const u = (i + 0.5 + (chance(i, 431) - 0.5) * 0.6 * f.s.vary) / n;
		const { rise, over } = along(u);
		if (rise < 0.25 || over > 3.2) continue;
		const wide = H * rise * (0.035 + 0.045 * chance(i, 432));
		// From the foot of its back over to its foam, and from under its lip down to its foot in front: both follow the curve of the wave all the way.
		const [foam] = reach(u);
		const top = over > 0.5 ? 2 - foam : 1.05;
		const runs: [foot: number, lip: number][] = [[0.04 + 0.22 * chance(i, 434) ** 2, top]];
		if (over > 0.5) runs.push([3.95 - 0.35 * chance(i, 436) ** 2, 2.32]);
		const [c, t] = columnAt(cut, u);
		const rows = columns[c].s.map((v, k) => v + (columns[c + 1].s[k] - v) * t);
		const rowOf = (s: number) => {
			let k = 0;
			while (k < rows.length - 2 && rows[k + 1] < s) k++;
			return k + clamp((s - rows[k]) / (rows[k + 1] - rows[k] || 1), 0, 1);
		};
		for (const run of runs) {
			// Out in a point at the foot, and as wide as it is where it goes in under the lip.
			const [foot, lip] = run.map(rowOf);
			const [from, to] = foot < lip ? [foot, lip] : [lip, foot];
			// A step at each row, where the skin bends, and a few more where there are few.
			const inner = rows.map((_, k) => k).filter((k) => k > from + 0.15 && k < to - 0.15);
			const ends = [from, ...inner, to];
			const steps =
				ends.length > 4 ? ends : ends.flatMap((k, j) => (j ? [(k + ends[j - 1]) / 2, k] : [k]));
			const far = steps.map((k) => (k - from) / (to - from || 1));
			const half = far.map(
				(v) => ((wide / 2) * soft((foot < lip ? v : 1 - v) * 1.6) ** 0.8) / line.length,
			);
			for (let j = 0; j + 1 < steps.length; j++) {
				// And parted where it goes over from one column to the next.
				const across = columns
					.map((one) => one.u)
					.filter((v) => Math.abs(v - u) < Math.min(half[j] || 1, half[j + 1] || 1) * 0.8);
				const at = (k: number) =>
					[u - half[k], ...across, u + half[k]].map((v) => onNet(cut, v, steps[k]));
				const [low, high] = [at(j), at(j + 1)];
				for (let q = 0; q + 1 < low.length; q++) {
					if (j === 0 && foot < lip) put(low[0], high[q + 1], high[q]);
					else if (j + 2 === steps.length && foot > lip) put(low[q], low[q + 1], high[0]);
					else put(low[q], low[q + 1], high[q + 1], high[q]);
				}
			}
		}
	}
}

/** An end that is cut off, closed: from its back across to its front. */
function shut(
	skin: Skin,
	colour: ReturnType<typeof colourAt>,
	{ s, p }: WaveCut["columns"][number],
): void {
	const top = Math.max(...p.map((q) => q[1]));
	if (top - p[0][1] < skin.give * 3) return;
	let [a, b] = [0, p.length - 1];
	skin.inwards = 0;
	while (b - a > 1) {
		// Whichever side is lower goes up next: what is under its lip is met from behind it.
		const back = s[a] < 1 && (p[a + 1][1] <= p[b - 1][1] || s[b] <= 2);
		level[0] = tint(s[a]) * 0.8;
		colour(level, 0, hue);
		skin.ink.set(hue);
		if (back || s[b] <= 2) {
			three(skin, p[a], p[a + 1], p[b]);
			a++;
		} else {
			three(skin, p[a], p[b - 1], p[b]);
			b--;
		}
	}
}

/** The fingers and drops of `claws`, `claw` and `hook`: each as wide as a stretch of its lip where it leaves that, narrows quickly, and goes on in a long thin hook. */
function fingers(f: WaveShape, one: Breaker, skin: Skin): void {
	const { s } = f;
	const { form, foams } = one;
	const { side, line, along } = form.look;
	const { turn } = fineness(s.detail);
	const n = 120;
	const far = [0];
	/** How far its lip is off the water, 0 to 1. */
	const clear = (u: number) => soft((form.at(u, 2)[1] - form.level(u)) / (0.6 * form.look.high));
	const most = (u: number) => {
		const { rise, over } = along(u);
		// Fewer towards where it is low, and where its lip comes down to the water.
		return over > 0.85 ? soft((rise - 0.55) / 0.2) * foams(u) * clear(u) : 0;
	};
	for (let i = 0; i < n; i++) far.push(far[i] + most((i + 0.5) / n));
	const all = far[n];
	if (all < 1e-6) return;
	const placed = (share: number) => {
		let i = 0;
		while (i < n - 1 && far[i + 1] < share * all) i++;
		return (i + clamp((share * all - far[i]) / (far[i + 1] - far[i] || 1), 0, 1)) / n;
	};
	const odd = Math.min(1.4, s.vary / 0.6);
	const give = skin.give;
	const grow = skin.grow;
	skin.inwards = 0;
	const dip = (thick: number) => {
		skin.ink.set(hex(s.foam));
		skin.thick = thick;
	};
	const finger = (u: number, long: number, wide: number, k: number): { tip: V; way: V } => {
		const half = wide / 2 / line.length;
		const [l, r, o] = [form.at(u - half, 2), form.at(u + half, 2), form.at(u, 2)];
		const edge = unit(sub(r, l));
		// On the way the lip was going, and then over and down as what is thrown does; a little towards where the wave runs out.
		let way = unit(sub(o, form.at(u, 1.93)));
		way = unit(add(way, edge, 0.1 + 0.35 * odd * (chance(k, 404) - 0.4)));
		const bend = s.hook * (0.375 + 0.75 * chance(k, 405));
		const aside = (chance(k, 406) - 0.35) * 50 * odd;
		const m = Math.max(3, Math.ceil(Math.hypot(bend, aside) / Math.max(turn, 14)));
		let across = edge;
		let at = o;
		let [a, b] = [l, r];
		skin.give = Math.min(give, wide * 0.05);
		skin.grow = Math.min(grow, wide * 0.02);
		for (let i = 1; i <= m; i++) {
			const t = i / m;
			// Under itself about its own width, and to one side.
			way = unit(turned(way, cross(across, way), (-bend / m) * side));
			const was = way;
			way = unit(turned(way, across, aside / m));
			across = unit(turned(across, was, -aside / m));
			at = add(at, way, long / m);
			const width = wide * (0.62 * (1 - t) ** 3 + 0.38 * (1 - t));
			dip(s.claw * (0.029 - 0.011 * t));
			if (i === m) three(skin, a, b, at);
			else {
				const [c, d] = [add(at, across, -width / 2), add(at, across, width / 2)];
				four(skin, a, b, d, c);
				[a, b] = [c, d];
			}
		}
		return { tip: at, way };
	};
	// Half of what it has is small, and few are large; what only spills throws none of those.
	const large = Math.round(s.claws * 0.36);
	const [middle, small] = [Math.round(s.claws * 0.5), Math.round(s.claws * 0.86)];
	const place = (k: number, count: number, c: number, much: number) =>
		placed((k + 0.5 + (chance(k, c) - 0.5) * much * Math.min(1, odd)) / count);
	const L = s.claw;
	const tips: { tip: V; way: V }[] = [];
	for (let k = 0; k < large; k++) {
		const u = place(k, large, 410, 0.8);
		const by = clamp(along(u).over - 0.6, 0.35, 1) * (0.45 + 0.55 * clear(u));
		tips.push(finger(u, by * L * (0.75 + 0.5 * chance(k, 411)), by * L * 0.62, k));
	}
	for (let k = 0; k < middle; k++)
		finger(place(k, middle, 412, 0.9), L * (0.38 + 0.25 * chance(k, 413)), L * 0.36, 30 + k);
	for (let k = 0; k < small; k++)
		finger(place(k, small, 414, 0.9), L * (0.14 + 0.14 * chance(k, 415)), L * 0.2, 60 + k);
	skin.give = give;
	skin.grow = grow;
	dip(1);
	const ball = new Float64Array(15);
	for (let k = 0; k < Math.round(s.drops); k++) {
		// With no large ones they come off its lip.
		const u = placed((k + chance(k, 421)) / s.drops);
		const { tip, way } = tips.length
			? tips[k % tips.length]
			: { tip: form.at(u, 2), way: unit(sub(form.at(u, 2), form.at(u, 1.93))) };
		const p = add(
			add(tip, way, L * (0.15 + 0.9 * chance(k, 416))),
			[chance(k, 417) - 0.5, 0.3 * chance(k, 418) - 0.15, chance(k, 419) - 0.5],
			L * 0.35,
		);
		const across = L * (0.05 + 0.1 * chance(k, 420) ** 2);
		if (p[1] - across / 2 < form.level(u)) continue;
		ball.set([...p, 1, 0, 0, 0, 1, 0, 0, 0, 1, across, across, across]);
		skin.out.add(ball, 0, skin.ink, BALL);
	}
}

/** Its net, for what lies on it: as `waveNet` of `waves.ts` has it. */
export function breakerNet(f: WaveShape) {
	const one = breakerOf(f);
	const { columns } = one ? cutOf(one.form, fineness(f.s.detail)) : { columns: [] };
	const across = columns[0]?.p.length ?? 0;
	const points = new Float64Array(columns.length * across * 3);
	columns.forEach(({ p }, i) => {
		points.set(p.flat(), i * across * 3);
	});
	const closed = one?.form.look.closed ?? false;
	const spans = closed ? f.pts.length : f.pts.length - 1;
	const at = new Float64Array(3);
	return {
		points,
		stations: columns.length > 1 ? columns.length : 0,
		across,
		closed,
		shares: columns.map(({ u }) => u),
		places: columns.map(({ u }, i) => {
			if (closed && i === columns.length - 1) return spans;
			one?.form.look.line.at(u, at, 0);
			return (one?.form.look.line.through ?? 0) * spans;
		}),
	};
}
