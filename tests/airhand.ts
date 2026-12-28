/** A hand that draws in the air of a small place, for the tests of where its lines lie. */

import type { Vec } from "../src/core/flow/recipe.js";
import { Built, type BuiltBlock } from "../src/core/sketches/built.js";
import { POINT } from "../src/core/sketches/line.js";
import { type AirLine, type PlaceView, Planes, relaid } from "../src/core/sketches/planes.js";
import type { SketchLine } from "../src/core/sketches/sketch.js";
import { add, apart, dot, long as length, sub, unit, type V3 } from "../src/core/sketches/ways.js";
import { camera } from "./shapeshand.js";

/** A block square to the world. */
export const block = (p: Vec, size: Vec): BuiltBlock => ({
	p,
	size,
	ways: [
		[1, 0, 0],
		[0, 1, 0],
		[0, 0, 1],
	],
});

/** The view from `eye` of the ground at 0 and of `blocks` on it. */
export function placeView(
	from: Vec,
	at: Vec,
	blocks: readonly BuiltBlock[] = [],
	ortho = false,
): PlaceView {
	const see = camera(from, at, ortho);
	const { eye } = see;
	const seen = (x: number, y: number) => {
		const d = see.ray(x, y);
		let best = d[1] < -1e-6 ? -eye[1] / d[1] : Number.POSITIVE_INFINITY;
		let n: Vec = [0, 1, 0];
		for (const { p, size } of blocks) {
			let [near, far, side] = [0, Number.POSITIVE_INFINITY, 0];
			for (let k = 0; k < 3; k++) {
				const a = (p[k] - (Math.sign(d[k]) * size[k]) / 2 - eye[k]) / (d[k] || 1e-12);
				const b = (p[k] + (Math.sign(d[k]) * size[k]) / 2 - eye[k]) / (d[k] || 1e-12);
				if (a > near) [near, side] = [a, k];
				far = Math.min(far, b);
			}
			if (near <= 0 || near > far || near >= best) continue;
			best = near;
			n = [0, 0, 0];
			n[side] = -Math.sign(d[side]);
		}
		return Number.isFinite(best) ? { p: add(eye, d, best), n } : null;
	};
	let built: Built | null = null;
	const view: PlaceView = {
		eye: see.eye,
		back: see.back,
		dist: see.dist,
		pixel: ortho ? length(sub(see.ray(501, 400), see.ray(500, 400))) : 1 / 800,
		left: 0,
		top: 0,
		width: 1000,
		height: 800,
		ray: see.ray,
		page: (p) => [...see.page(p), -dot(sub(p, eye), see.back)] as const,
		seen,
		built: () => {
			if (blocks.length === 0) return null;
			built ??= new Built(blocks, view);
			return built;
		},
	};
	return view;
}

/** Chances that fall the same each time. */
export function chances(seed: number) {
	let a = seed * 0x9e3779b1;
	return () => {
		a = Math.imul(a ^ (a >>> 15), 0x2c1b3c6d) + 0x1337;
		a = Math.imul(a ^ (a >>> 12), 0x297a2d39);
		return ((a ^ (a >>> 15)) >>> 0) / 2 ** 32;
	};
}

export class AirHand {
	readonly planes = new Planes();
	lines: SketchLine[] = [];
	view!: PlaceView;
	last!: AirLine;
	/** The time, in milliseconds. */
	now = 0;

	/** `off`: how far from where it is meant to be each end is put, at most, in pixels. */
	constructor(
		private readonly chance: () => number = () => 0.5,
		private readonly off = 0,
	) {}

	from(view: PlaceView): this {
		this.view = view;
		return this;
	}

	/** A line through points of the page, as it is while it is drawn and once it is done. */
	draw(raw: readonly (readonly [number, number])[]): SketchLine {
		const { planes, view } = this;
		planes.look(view, this.lines);
		// A line begins as soon after the last as a quick hand's.
		this.now += 600;
		const line: AirLine = planes.begin(17, this.now);
		const all = raw.map(([x, y]) => ({ x, y }));
		let at: (Vec | null)[] = [];
		// As it grows, as the view asks for it.
		for (let n = 1; n <= all.length; n += 4) {
			line.raw = all.slice(0, n);
			planes.lay(line);
		}
		line.raw = all;
		at = planes.lay(line);
		this.last = line;
		const there = at.filter((p) => p !== null);
		const points = new Float64Array(there.length * POINT);
		there.forEach((p, i) => points.set([...p, 0.5, 0], i * POINT));
		this.now += raw.length * 12;
		const lies = planes.done(line, this.now);
		const made: SketchLine = {
			kind: "pencil",
			colour: "#23282f",
			wide: 0.1,
			strong: 1,
			points: planes.leant(line, points),
			...(lies ? { lies } : {}),
		};
		const { laid } = line;
		const kept = this.lines.map((one) =>
			laid?.takes?.includes(one) || (laid?.stands && one.lies?.group === lies?.group)
				? relaid(one, laid.plane)
				: one,
		);
		this.lines = [...kept, made];
		return made;
	}

	/** From `a` to `b` in the world, as a hand would that sees them. */
	line(a: V3, b: V3): SketchLine {
		const { chance, off } = this;
		const some = () => (chance() * 2 - 1) * off;
		const [p, q] = [this.view.page(a), this.view.page(b)].map(([x, y]) => [x + some(), y + some()]);
		const run = [q[0] - p[0], q[1] - p[1]];
		const long = Math.hypot(run[0], run[1]) || 1;
		const bow = (chance() * 2 - 1) * Math.min(off, long * 0.02);
		const n = Math.max(4, Math.round(long / 9));
		return this.draw(
			Array.from({ length: n + 1 }, (_, i) => {
				const t = i / n;
				const k = Math.sin(t * Math.PI) * bow;
				return [
					p[0] + run[0] * t - (run[1] / long) * k,
					p[1] + run[1] * t + (run[0] / long) * k,
				] as const;
			}),
		);
	}
}

export const ends = ({ points }: SketchLine): [Vec, Vec] => {
	const o = points.length - POINT;
	return [
		[points[0], points[1], points[2]],
		[points[o], points[o + 1], points[o + 2]],
	];
};
/** How far the ends of a line are from where they were meant, the worse of them. */
export const offBy = (line: SketchLine, a: V3, b: V3): number => {
	const [p, q] = ends(line);
	return Math.max(apart(p, a), apart(q, b));
};
export const outward = ({ lies }: SketchLine): Vec => unit(lies?.out ?? [0, 0, 0]);
