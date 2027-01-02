/** A drafting tool as it is seen: clear, with its edges and numbers, on the sheet it lies on. */

import {
	ARM,
	type At,
	DEGREE,
	foot,
	grips,
	type Hold,
	hinge,
	insideOf,
	knob,
	OPENING,
	onSecond,
	outOf,
	POSES,
	type Pose,
	ROUND,
	RULER,
	secondOf,
	squareSides,
	whole,
} from "../../../../core/sketches/drafting.js";
import type { DraftSeen } from "./draft.js";

const [RIM, INK] = ["#c9ecf7", "#f2fbff"];
/** Dark, so that its numbers can be read before the sky as well as before a cliff: how much so is one's own to say. */
const GLASS = { clear: "#12344d47", soft: "#12344d85", full: "#12344dd1" } as const;
const [WARM, KNOB, BLUE] = ["#ffd479", "#173a55", "#6cc4dc"];
/** An edge that is in a wall. */
const WALL = "#ff9470";
/** Places that are the sheet's own already. */
const FLAT: Pose = { ...POSES.ruler, x: 0, y: 0, a: 0, big: 1 };

/** Marks of a ruler nearer each other than this, in pixels, are not drawn. */
const TICKS_APART = 2.2;
/** A number is this high at least and at most, in pixels, and as wide for its height at least and at most. */
const READ = { least: 6, most: 130, squashed: 0.16 };
/** Whether a number is one that can be read: `right` and `down` are a hundredth of its size each way, on the page, times ten. */
export function isRead([ax, ay]: At, [bx, by]: At, size: number): boolean {
	const [wide, high] = [Math.hypot(ax, ay), Math.hypot(bx, by)];
	const most = Math.max(wide, high);
	if (Math.min(wide, high) * 10 * size < READ.least * 0.5 || high * 10 * size < READ.least)
		return false;
	if (most * 10 * size > READ.most) return false;
	return Math.abs(ax * by - ay * bx) > READ.squashed * most * most;
}
/** What of a way is further before the camera than `near`: a shut one as one, and one with ends in as many pieces as are seen of it. */
export function cutAt(
	places: readonly At[],
	deep: (at: At) => number,
	near: number,
	shut: boolean,
): At[][] {
	const deeps = places.map(deep);
	if (deeps.every((d) => d >= near)) return [[...places]];
	const between = (i: number, j: number): At => {
		const s = (near - deeps[i]) / (deeps[j] - deeps[i]);
		const [a, b] = [places[i], places[j]];
		return [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s];
	};
	const parts: At[][] = [];
	let part: At[] = [];
	for (let i = 0; i < places.length; i++) {
		if (deeps[i] >= near) part.push(places[i]);
		const j = i + 1 < places.length ? i + 1 : shut ? 0 : -1;
		if (j < 0 || deeps[i] >= near === deeps[j] >= near) continue;
		part.push(between(i, j));
		if (shut || deeps[j] >= near) continue;
		parts.push(part);
		part = [];
	}
	if (part.length > 1) parts.push(part);
	return parts;
}

/** Draws `seen` with `pen`. `put`: where a place of the sheet is in the picture; null behind the camera. */
export function drawDraft(
	pen: CanvasRenderingContext2D,
	{
		kind,
		pose: t,
		sheet,
		lit,
		grip,
		near,
		glass: how,
		said,
		free: handles,
		idle,
		walls,
	}: DraftSeen,
	put: (at: At) => readonly [number, number] | null,
	/** How far before the camera a place of the sheet is, studs. */
	deep: (at: At) => number,
	saidAt: readonly [number, number] | null,
	from: readonly [number, number] | null,
	/** Takes away what is before them. */
	free?: () => void,
): void {
	const base = pen.getTransform();
	/** So near the camera all of it is cut off: a fiftieth of a mark, or a little of a stud. */
	const near0 = Math.max(0.02, sheet.size * t.big * 0.02);
	/** The way through places in the tool's own measure, as much of it as is before the camera; false for none of it. */
	const path = (places: readonly At[], shut = false, own: Pose = t, anew = true): boolean => {
		if (anew) pen.beginPath();
		const parts = cutAt(
			places.map((p) => outOf(own, p)),
			deep,
			near0,
			shut,
		);
		for (const part of parts)
			for (const [i, p] of part.entries()) {
				const at = put(p);
				if (!at) continue;
				if (i === 0) pen.moveTo(at[0], at[1]);
				else pen.lineTo(at[0], at[1]);
			}
		if (shut) pen.closePath();
		return parts.length > 0;
	};
	const line = (a: At, b: At, own = t) => path([a, b], false, own) && pen.stroke();
	const ring = ([x, y]: At, r: number, from = 0, to = Math.PI * 2): At[] =>
		Array.from({ length: 49 }, (_, i) => {
			const a = from + ((to - from) * i) / 48;
			return [x + Math.cos(a) * r, y + Math.sin(a) * r];
		});
	const ink = () => {
		pen.strokeStyle = pen.fillStyle = INK;
		pen.lineCap = "butt";
	};
	const glass = (shape: readonly At[], hole?: readonly At[]) => {
		if (!path(shape, true)) return;
		if (hole) path(hole, true, t, false);
		pen.fillStyle = GLASS[how];
		pen.fill("evenodd");
		pen.strokeStyle = RIM;
		pen.lineWidth = 1.4;
		pen.stroke();
	};
	/** Words that lie on the sheet, `turn` from the tool's own way, and never upside down. */
	const word = (text: string, at: At, turn: number, size: number, own = t) => {
		let a = own.a + turn;
		const unit = 0.1 * t.big;
		const p = outOf(own, at);
		const [o, q0] = [put(p), put([p[0] + Math.cos(a) * unit, p[1] + Math.sin(a) * unit])];
		if (!o || !q0) return;
		if (q0[0] < o[0] - 0.01) a += Math.PI;
		const q = put([p[0] + Math.cos(a) * unit, p[1] + Math.sin(a) * unit]);
		const r = put([p[0] + Math.sin(a) * unit, p[1] - Math.cos(a) * unit]);
		if (!q || !r) return;
		const [ax, ay, bx, by] = [q[0] - o[0], q[1] - o[1], r[0] - o[0], r[1] - o[1]];
		// Too small to be read, too large or nearly edge on, it is only in the way.
		if (deep(p) < near0 || !isRead([ax, ay], [bx, by], size)) return;
		pen.save();
		pen.setTransform(base);
		pen.transform(ax / 10, ay / 10, bx / 10, by / 10, o[0], o[1]);
		pen.font = `600 ${size * 100}px system-ui, sans-serif`;
		pen.textAlign = "center";
		pen.textBaseline = "middle";
		pen.fillText(text, 0, 0);
		pen.restore();
	};
	const studs = (v: number) => (Math.round(v * sheet.size * t.big * 1000) / 1000).toString();
	const ticks = (o: At, d: At, n: At, many: number, long = 0.62) => {
		for (let i = 0; i <= many * 2; i++) {
			const s = i / 2;
			const l = i % 2 ? 0.28 : i % 4 ? 0.42 : long;
			const p: At = [o[0] + d[0] * s, o[1] + d[1] * s];
			// Closer together than one can tell them apart, they are a smear.
			const [a, b] = [put(outOf(t, p)), put(outOf(t, [p[0] + d[0] * 0.5, p[1] + d[1] * 0.5]))];
			if (!a || !b || Math.hypot(a[0] - b[0], a[1] - b[1]) < TICKS_APART) continue;
			pen.lineWidth = i % 2 ? 0.9 : 1.3;
			line(p, [p[0] + n[0] * l, p[1] + n[1] * l]);
			if (i && i % 4 === 0 && s < many - 0.2) {
				const off = long + 0.3;
				word(studs(s), [p[0] + n[0] * off, p[1] + n[1] * off], Math.atan2(d[1], d[0]), 0.44);
			}
		}
	};
	const round = (at: At, r: number, text: string, size: number, own = t) => {
		if (!path(ring(at, r), true, own)) return;
		pen.fillStyle = KNOB;
		pen.fill();
		pen.strokeStyle = BLUE;
		pen.lineWidth = 2;
		pen.stroke();
		pen.fillStyle = "#fff";
		word(text, at, -own.a, size, own);
	};
	const angle = (a: number) => `${Math.round(whole(a) / DEGREE) % 360}°`;
	const turner = knob(kind, t);

	if (kind === "arm" && turner) {
		const w = ARM.wide;
		const { along, out } = secondOf(t);
		// The one ruler, the other, and round the corner they swing about.
		const from = Math.atan2(out[1], out[0]);
		const back = whole(-Math.PI / 2 - from);
		if (t.swing <= Math.PI)
			glass([
				...([[t.long, 0], [0, 0], onSecond(t, t.high, 0), onSecond(t, t.high, w)] as const),
				...Array.from({ length: 13 }, (_, i): At => {
					const a = from + (back * i) / 12;
					return [Math.cos(a) * w, Math.sin(a) * w];
				}),
				[t.long, -w],
			]);
		else {
			// Past one straight line they lie over each other.
			glass([
				[0, 0],
				[t.long, 0],
				[t.long, -w],
				[0, -w],
			]);
			glass([[0, 0], onSecond(t, t.high, 0), onSecond(t, t.high, w), onSecond(t, 0, w)]);
		}
		ink();
		ticks([0, 0], [1, 0], [0, -1], t.long);
		ticks([0, 0], along, out, t.high);
		// Square is what it is at first, and goes without saying.
		const said = Math.round(t.swing / DEGREE);
		if (said !== 90 || grip === "swingA" || grip === "swingB") {
			pen.strokeStyle = WARM;
			pen.lineWidth = 2;
			if (path(ring([0, 0], 2.4, 0, t.swing))) pen.stroke();
			pen.fillStyle = INK;
			const mid = t.swing / 2;
			word(`${said}°`, [Math.cos(mid) * 3.5, Math.sin(mid) * 3.5], -t.a, 0.62);
		}
		round(turner.at, turner.r, angle(t.a), 0.85);
		// Its head stands still, and says how far the arm is turned.
		const [x, y] = outOf(t, turner.at);
		const head: Pose = { ...t, x, y, a: 0 };
		ink();
		for (let i = 0; i < 24; i++) {
			const a = i * 15 * DEGREE;
			const l = i % 6 ? 1.38 : 1.22;
			pen.lineWidth = 1.2;
			line([Math.cos(a) * l, Math.sin(a) * l], [Math.cos(a) * 1.52, Math.sin(a) * 1.52], head);
		}
		pen.strokeStyle = WARM;
		pen.lineWidth = 3.5;
		const [c, s] = [Math.cos(t.a), Math.sin(t.a)];
		line([c * 1.15, s * 1.15], [c * 1.58, s * 1.58], head);
	}
	if (kind === "ruler" && turner) {
		glass([
			[0, 0],
			[t.long, 0],
			[t.long, RULER.wide],
			[0, RULER.wide],
		]);
		ink();
		ticks([0, 0], [1, 0], [0, 1], t.long - 2, 0.5);
		round(turner.at, turner.r, angle(t.a), 0.4);
	}
	if (kind === "square" && turner) {
		const [a, b] = squareSides(t);
		glass(
			[
				[0, 0],
				[a, 0],
				[0, b],
			],
			insideOf(t),
		);
		ink();
		ticks([0, 0], [1, 0], [0, 1], Math.max(2, Math.floor(a * 0.34) * 2), 0.42);
		ticks([0, 0], [0, 1], [1, 0], Math.floor(b * 0.3) * 2, 0.42);
		round(turner.at, turner.r, angle(t.a), 0.38);
	}
	if (kind === "protractor" && turner) {
		const { r: rim, hand } = ROUND;
		const turns = t.full ? Math.PI * 2 : Math.PI;
		const opening = t.full ? [0, turns] : [OPENING.from, Math.PI - OPENING.from];
		glass(ring([0, 0], rim, 0, turns), ring([0, 0], OPENING.r, opening[0], opening[1]));
		ink();
		if (t.full) {
			// Its middle, with nothing else there to see it by.
			pen.lineWidth = 1.2;
			line([-0.5, 0], [0.5, 0]);
			line([0, -0.5], [0, 0.5]);
		}
		const many = t.full ? 71 : 36;
		for (let i = 0; i <= many; i++) {
			const a = i * 5 * DEGREE;
			const [c, s, l] = [Math.cos(a), Math.sin(a), i % 3 ? rim - 0.25 : rim - 0.5];
			pen.lineWidth = i % 3 ? 0.9 : 1.4;
			line([c * l, s * l], [c * rim, s * rim]);
			if (i % 6 === 0 && (t.full || (i && i < 36)))
				word(`${i * 5}`, [c * (rim - 0.9), s * (rim - 0.9)], a - Math.PI / 2, 0.42);
		}
		const [c, s] = [Math.cos(t.ray), Math.sin(t.ray)];
		pen.strokeStyle = WARM;
		pen.lineWidth = 2.5;
		line([0, 0], [c * (hand - 0.6), s * (hand - 0.6)]);
		round([c * hand, s * hand], 0.6, angle(t.ray), 0.42);
		round(turner.at, turner.r, angle(t.a), 0.34);
	}
	if (kind === "compass") {
		const own: Pose = { ...t, x: 0, y: 0, a: 0, big: 1 };
		const [h, f, needle] = [hinge(t), foot(t), [t.x, t.y] as At];
		pen.setLineDash([4, 6]);
		pen.strokeStyle = "#c9ecf799";
		pen.lineWidth = 1.2;
		if (path(ring(needle, t.r * t.big), true, own)) pen.stroke();
		pen.setLineDash([]);
		pen.lineCap = "round";
		for (const [end, dye] of [
			[needle, RIM],
			[f, WARM],
		] as const)
			for (const [wide, colour] of [
				[9, "#0b1d2e99"],
				[5, dye],
			] as const) {
				pen.lineWidth = wide;
				pen.strokeStyle = colour;
				line(h, end, own);
			}
		round(h, 0.8 * t.big, studs(t.r), 0.6, own);
		for (const end of [needle, f])
			if (path(ring(end, 0.22 * t.big), true, own)) {
				pen.fillStyle = "#fff";
				pen.fill();
			}
	}

	// What one would not see of a line drawn there, and where it goes in.
	for (const [wide, colour, dash] of [
		[5, "#0b1d2eb3", []],
		[2.8, WALL, [3, 6]],
	] as const) {
		pen.lineWidth = wide;
		pen.strokeStyle = colour;
		pen.lineCap = "round";
		pen.setLineDash([...dash]);
		for (const part of walls.hidden) if (path(part, false, FLAT)) pen.stroke();
	}
	pen.setLineDash([]);
	for (const at of walls.through) {
		const p = deep(at) >= near0 && put(at);
		if (!p) continue;
		pen.beginPath();
		pen.arc(p[0], p[1], 5.5, 0, Math.PI * 2);
		pen.fillStyle = WALL;
		pen.fill();
		pen.lineWidth = 2;
		pen.strokeStyle = "#0b1d2e";
		pen.stroke();
	}

	if (lit) {
		pen.strokeStyle = WARM;
		pen.lineWidth = 3;
		pen.lineCap = "round";
		if ("round" in lit) {
			if (path(ring([0, 0], lit.round, lit.lo ?? 0, lit.hi ?? Math.PI * 2))) pen.stroke();
		} else
			line(
				[lit.o[0] + lit.d[0] * lit.lo, lit.o[1] + lit.d[1] * lit.lo],
				[lit.o[0] + lit.d[0] * lit.hi, lit.o[1] + lit.d[1] * lit.hi],
			);
	}
	// As large as a hand likes them, and smaller where the tool is, so that none lies on the next.
	const [zero, one] = [put(outOf(t, [0, 0])), put(outOf(t, [1, 0]))];
	const wide = zero && one ? Math.hypot(one[0] - zero[0], one[1] - zero[1]) : 20;
	const size = Math.max(7, Math.min(12, wide * 0.62));
	for (const { hold, at } of idle ? [] : grips(kind, t)) {
		// With handles it is moved by those.
		const isDrawn = near ? hold !== "move" || handles.length === 0 : hold === "move";
		const own = isDrawn ? put(outOf(t, at)) : null;
		// The round ends say how they are turned: a mark by them says that they turn.
		if (own && hold !== "turn" && hold !== "ray")
			drawGrip(pen, own, hold, waysOf(hold, t, ways(put, t, at)), grip === hold, size);
		else if (own && grip === hold) {
			pen.strokeStyle = WARM;
			pen.lineWidth = 3;
			pen.beginPath();
			pen.arc(own[0], own[1], 17, 0, Math.PI * 2);
			pen.stroke();
		}
	}
	free?.();
	if (from) drawStart(pen, from);
	const name = grip && !said ? GRIP_SAID[grip] : null;
	const by = name ? grips(kind, t).find(({ hold }) => hold === grip) : null;
	const beside = by && put(outOf(t, by.at));
	if (name && beside) write(pen, name, beside);
	if (said && saidAt) write(pen, said.words, saidAt);
}

type Put = (at: At) => readonly [number, number] | null;
type Spot = readonly [number, number];
const GRIP_SAID: Readonly<Record<Hold, string>> = {
	move: "Move",
	turn: "Turn",
	ray: "Angle",
	open: "Radius",
	long: "Length",
	high: "Length",
	swingA: "Swing",
	swingB: "Swing",
};
/** The tool's own ways to the right and up at a place of it, on the page, 1 long. */
function ways(put: Put, t: Pose, at: At): readonly [Spot, Spot] {
	const o = put(outOf(t, at));
	const way = ([x, y]: At, first: Spot): Spot => {
		const p = put(outOf(t, [at[0] + x, at[1] + y]));
		const [dx, dy] = o && p ? [p[0] - o[0], p[1] - o[1]] : first;
		const l = Math.hypot(dx, dy);
		return l > 1e-3 ? [dx / l, dy / l] : first;
	};
	return [way([0.2, 0], [1, 0]), way([0, 0.2], [0, -1])];
}
/** The same for a grip of the arm's second ruler: that ruler's own ways. */
function waysOf(hold: Hold, t: Pose, [right, up]: readonly [Spot, Spot]): readonly [Spot, Spot] {
	if (hold !== "high" && hold !== "swingB") return [right, up];
	const { along, out } = secondOf(t);
	const by = ([u, v]: At): Spot => {
		const [x, y] = [right[0] * u + up[0] * v, right[1] * u + up[1] * v];
		const l = Math.hypot(x, y) || 1;
		return [x / l, y / l];
	};
	return [by([-out[0], -out[1]]), by(along)];
}
/** A grip: as large however far off the tool lies, as it is the hand's and not the tool's. */
function drawGrip(
	pen: CanvasRenderingContext2D,
	[x, y]: Spot,
	hold: Hold,
	[right, up]: readonly [Spot, Spot],
	on: boolean,
	size: number,
): void {
	const k = size / 12;
	pen.beginPath();
	pen.arc(x, y, on ? size + 2 : size, 0, Math.PI * 2);
	pen.fillStyle = on ? WARM : KNOB;
	pen.fill();
	pen.lineWidth = 1 + k;
	pen.strokeStyle = on ? "#fff" : BLUE;
	pen.stroke();
	pen.strokeStyle = on ? "#10222f" : "#fff";
	pen.lineCap = pen.lineJoin = "round";
	const arrow = ([dx, dy]: Spot) => {
		const [ex, ey] = [x + dx * 8 * k, y + dy * 8 * k];
		pen.beginPath();
		pen.moveTo(x, y);
		pen.lineTo(ex, ey);
		pen.moveTo(ex - (dx + dy) * 3 * k, ey - (dy - dx) * 3 * k);
		pen.lineTo(ex, ey);
		pen.lineTo(ex - (dx - dy) * 3 * k, ey - (dy + dx) * 3 * k);
		pen.stroke();
	};
	const both = ([dx, dy]: Spot) => {
		arrow([dx, dy]);
		arrow([-dx, -dy]);
	};
	if (hold === "swingA" || hold === "swingB") {
		// Round the corner, which is behind it: a bow with an arrow at each end.
		const [on, to] = hold === "swingA" ? [right, up] : [up, right];
		const at = (a: number, r: number): Spot => [
			x + (on[0] * (Math.cos(a) * r - r * 0.55) + to[0] * Math.sin(a) * r) * k,
			y + (on[1] * (Math.cos(a) * r - r * 0.55) + to[1] * Math.sin(a) * r) * k,
		];
		pen.beginPath();
		for (let i = 0; i <= 12; i++) {
			const p = at(-1 + i / 6, 7.5);
			if (i === 0) pen.moveTo(...p);
			else pen.lineTo(...p);
		}
		for (const side of [-1, 1])
			for (const r of [4.6, 10.4]) {
				pen.moveTo(...at(side, 7.5));
				pen.lineTo(...at(side * 0.62, r));
			}
		pen.stroke();
		return;
	}
	if (hold !== "high") both(right);
	if (hold !== "long" && hold !== "open") both(up);
}
/** Where a line begun now would begin. */
function drawStart(pen: CanvasRenderingContext2D, [x, y]: Spot): void {
	pen.lineCap = "round";
	for (const [wide, colour] of [
		[5, "#0b1d2ecc"],
		[2.4, WARM],
	] as const) {
		pen.lineWidth = wide;
		pen.strokeStyle = colour;
		pen.beginPath();
		pen.arc(x, y, 7, 0, Math.PI * 2);
		for (const [dx, dy] of [
			[1, 0],
			[-1, 0],
			[0, 1],
			[0, -1],
		] as const) {
			pen.moveTo(x + dx * 7, y + dy * 7);
			pen.lineTo(x + dx * 13, y + dy * 13);
		}
		pen.stroke();
	}
	pen.beginPath();
	pen.arc(x, y, 2, 0, Math.PI * 2);
	pen.fillStyle = WARM;
	pen.fill();
}
function write(pen: CanvasRenderingContext2D, words: string, [x, y]: Spot): void {
	pen.font = "600 14px system-ui, sans-serif";
	pen.textAlign = "left";
	pen.textBaseline = "alphabetic";
	pen.lineWidth = 4;
	pen.lineJoin = "round";
	pen.strokeStyle = "#0b1d2ee6";
	pen.fillStyle = "#fff";
	pen.strokeText(words, x + 16, y - 18);
	pen.fillText(words, x + 16, y - 18);
}
