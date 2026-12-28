/**
 * How far off everything in the view is, read back from what was drawn: where
 * a line drawn on a surface lies. It is the place as it is seen, a mesh by its
 * own faces and not its box, Terrain and all, with nothing asked of it again
 * while the hand moves.
 */

import { offOf } from "../../../../core/sketches/stood.js";

/** A renderer's depth, read back: `depth` row by row from the top, `studs` how far into the view one of its numbers is. */
export interface DeepRead {
	width: number;
	height: number;
	depth: Float32Array;
	/** Infinity where there is nothing. */
	studs(depth: number): number;
}

/** A place on what is seen, and the way out of it. */
export interface DeepSpot {
	p: [number, number, number];
	n: [number, number, number];
	/** It is Terrain's own, or the water's surface. */
	is?: "land" | "water";
}
/**
 * Terrain and its water as they are drawn, asked along `dir`: how many of its
 * lengths off, and the way out of it there. `over`: how far off the water is
 * that this is under, and is seen through.
 */
export type LandSeen = (
	dir: readonly number[],
) => { t: number; normal: [number, number, number]; water: boolean; over?: number } | null;

type V3 = readonly number[];

/** How much further off one pixel is than the next, as a share of how far they are, on one slanted face: more is another thing. */
const STEP = 0.02;
/** How far round a pixel its face is looked at, in pixels. */
const ROUND = 2;
/** What is seen is Terrain where that is so far off as well: a share of it, and studs. */
const SAME = { share: 0.012, studs: 0.4 };
/** And where grass before it is what is seen, no further off than this. */
const GRASS = { studs: 5, share: 0.06 };
/** The middle of the view is asked for water so many times each way: it may be no part of what was read back. */
const ASKED = 6;

export class DeepShot {
	/**
	 * `ray`: the way into the view at a point of it, in CSS pixels from its
	 * corner, 1 long along the way the camera looks; `size` the view's own.
	 */
	constructor(
		private readonly read: DeepRead,
		private readonly eye: V3,
		private readonly ray: (x: number, y: number) => V3,
		private readonly size: { width: number; height: number },
		private readonly land: LandSeen = () => null,
		/** Whether nothing but Terrain and what grows on it is along `dir` within `most` of its lengths. */
		private readonly bare: (dir: readonly number[], most: number) => boolean = () => false,
	) {}

	/** How far into the view it is at a pixel of the read; Infinity for nothing. */
	private at(i: number, j: number): number {
		const { width, height, depth } = this.read;
		if (i < 0 || j < 0 || i >= width || j >= height) return Number.POSITIVE_INFINITY;
		return this.read.studs(depth[j * width + i]);
	}

	/** How far into the view what is at a point of it is: between pixels, where those are of one face. */
	far(x: number, y: number): number {
		const { width, height } = this.read;
		const u = (x / this.size.width) * width - 0.5;
		const v = (y / this.size.height) * height - 0.5;
		const [i, j] = [Math.floor(u), Math.floor(v)];
		const own = this.at(Math.round(u), Math.round(v));
		if (!Number.isFinite(own)) return own;
		const [s, t] = [u - i, v - j];
		// Along a face it is one over the distance that changes evenly.
		let sum = 0;
		for (const [k, share] of [
			[this.at(i, j), (1 - s) * (1 - t)],
			[this.at(i + 1, j), s * (1 - t)],
			[this.at(i, j + 1), (1 - s) * t],
			[this.at(i + 1, j + 1), s * t],
		]) {
			if (Math.abs(k - own) > offOf(own) * STEP) return own;
			sum += share / k;
		}
		return 1 / sum;
	}

	/** How far into the view the nearest of what is seen in the middle `share` of it is; Infinity with nothing there. */
	nearest(share: number): number {
		const { width, height } = this.read;
		const [i0, j0] = [width, height].map((v) => Math.floor((v * (1 - share)) / 2));
		let least = Number.POSITIVE_INFINITY;
		// Every other pixel each way: nothing worth the name is thinner.
		for (let j = j0; j < height - j0; j += 2)
			for (let i = i0; i < width - i0; i += 2) least = Math.min(least, this.at(i, j));
		const { width: w, height: h } = this.size;
		for (let j = 0; j < ASKED; j++)
			for (let i = 0; i < ASKED; i++) {
				const [u, v] = [i, j].map((k) => 0.5 + share * ((k + 0.5) / ASKED - 0.5));
				const hit = this.land(this.ray(w * u, h * v));
				if (hit?.water) least = Math.min(least, hit.t);
			}
		return least;
	}

	private place(x: number, y: number, far: number): [number, number, number] {
		const d = this.ray(x, y);
		return [this.eye[0] + d[0] * far, this.eye[1] + d[1] * far, this.eye[2] + d[2] * far];
	}

	/** What is seen at a point of the view; null for nothing. */
	spot(x: number, y: number): DeepSpot | null {
		const far = this.far(x, y);
		const land = this.land(this.ray(x, y));
		// By its own faces, and not by pixels. Water may be what was read back there, or what is seen through it.
		const isAt = (t: number) => Math.abs(t - far) < SAME.studs + offOf(far) * SAME.share;
		// Grass stands before the ground it is on: a line is drawn on that, and not on a blade.
		const isGrass = (t: number) =>
			t > far && t - far < GRASS.studs + offOf(far) * GRASS.share && this.bare(this.ray(x, y), t);
		if (land && (isAt(land.over ?? land.t) || (land.water ? land.t < far : isGrass(land.t))))
			return {
				p: this.place(x, y, land.t),
				n: land.normal,
				is: land.water ? "water" : "land",
			};
		if (!Number.isFinite(far)) return null;
		const p = this.place(x, y, far);
		// The way its face runs each way across, from the side that is of the same face.
		const across = (dx: number, dy: number): [number, number, number] | null => {
			let best: [number, number, number] | null = null;
			let least = offOf(far) * STEP * ROUND;
			for (const k of [1, -1]) {
				const there = this.far(x + dx * k, y + dy * k);
				if (Math.abs(there - far) >= least) continue;
				least = Math.abs(there - far);
				const q = this.place(x + dx * k, y + dy * k, there);
				best = [(q[0] - p[0]) * k, (q[1] - p[1]) * k, (q[2] - p[2]) * k];
			}
			return best;
		};
		const a = across(ROUND, 0);
		const b = across(0, ROUND);
		const back = this.ray(this.size.width / 2, this.size.height / 2);
		let n: [number, number, number] = [-back[0], -back[1], -back[2]];
		if (a && b)
			n = [b[1] * a[2] - b[2] * a[1], b[2] * a[0] - b[0] * a[2], b[0] * a[1] - b[1] * a[0]];
		const long = Math.hypot(...n) || 1;
		return { p, n: [n[0] / long, n[1] / long, n[2] / long] };
	}
}
