/**
 * A drag that zooms, from its press to where it is let go: towards what was
 * under the pointer as it began, which keeps its place in the picture. The
 * camera slows down as that comes near and stops a little before it, however
 * far the drag goes on, so that it does not end inside a wall (27 Dec 2026).
 * Another drag, begun there, goes on through it; so does one with nothing
 * under it, which has nothing to stop at. Drawn back, it is where it was.
 */

import { MIN_DIST, zoomThrough } from "./tools.js";

type V = readonly number[];

/** How far before a thing it stops, studs: further than what is so near that it is not drawn. */
export const STOPS = 3;
/** Begun no further off than this many times that, it is there already. */
export const THERE = 1.35;

export interface ZoomCamera {
	eye: V;
	/** The way from what it looks at to it, 1 long. */
	back: V;
	/** How far off what it turns round is. */
	dist: number;
}

export class ZoomOn {
	private readonly way: V;
	private readonly from: number;
	/** The logarithm of how many times as far off the drag has asked for, all told. */
	private asked = 0;
	private far: number;
	private readonly through: boolean;

	/** From `eye` towards `to`. `thing`: something is there. `least`: how near what is turned round may come. */
	constructor(
		eye: V,
		to: V,
		thing: boolean,
		private readonly stops = STOPS,
		private readonly least = MIN_DIST,
	) {
		const way = to.map((v, a) => v - eye[a]);
		this.from = Math.max(1e-6, Math.hypot(...way));
		this.far = this.from;
		this.way = way.map((v) => v / this.from);
		this.through = !thing || this.from <= stops * THERE;
	}

	/** So many times as far off, from where `camera` is now: what it turns round then, and how far off that is. */
	by(factor: number, { eye, back, dist }: ZoomCamera): { target: number[]; dist: number } {
		if (!(factor > 0) || !Number.isFinite(factor))
			return { target: eye.map((v, a) => v - back[a] * dist), dist };
		const was = this.far;
		let on: number;
		let round: number;
		if (this.through) {
			const next = zoomThrough(was, factor, this.least);
			this.far = next.dist;
			on = was - next.dist + next.advance;
			round = zoomThrough(dist, factor, this.least).dist;
		} else {
			this.asked += Math.log(factor);
			const { from, stops, asked } = this;
			this.far = asked < 0 ? stops + (from - stops) * Math.exp(asked) : from * Math.exp(asked);
			on = was - this.far;
			round = zoomThrough(dist, this.far / was, this.least).dist;
		}
		return {
			target: eye.map((v, a) => v + this.way[a] * on - back[a] * round),
			dist: round,
		};
	}
}
