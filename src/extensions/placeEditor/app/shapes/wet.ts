/**
 * Water as it is drawn: a stroke on the level of what the pen came down on,
 * which says where a wave stands, what rings go round or a boat's way, how
 * far a patch of sea reaches, or the edge a fall goes over and its way. A
 * fall goes down to whatever is under it.
 */

import { styleOf } from "../../../../core/flow/brush.js";
import { NEW_BRUSH } from "../../../../core/flow/brushFile.js";
import { type Ground, grounds } from "../../../../core/flow/drape.js";
import { fallsTo } from "../../../../core/flow/falls.js";
import type {
	FallStyle,
	FlowShape,
	FoamShape,
	PathShape,
	SeaShape,
	Vec,
	WaterPoint,
	WaterShape,
} from "../../../../core/flow/recipe.js";
import { FOAM_STYLE, madeNew, readRecipe } from "../../../../core/flow/recipe.js";
import { FOAM_PLACED } from "../../../../core/flow/sea/foam.js";
import { SEA_PLACED } from "../../../../core/flow/sea/seas.js";
import type { WaterBrush } from "../../../../core/flow/waterBrush.js";
import { aheadOf, offOf, stoodBack } from "../../../../core/sketches/stood.js";
import { Clean, type Place } from "./clean.js";
import { type LineHost, pressureOf, type Sheet } from "./drawing.js";
import { floorGround, floorHit } from "./floor.js";
import type { HandEvent } from "./hands.js";
import { Held } from "./held.js";
import { alongShore, climbs, cornerBy, type Feel, postBy } from "./shore.js";
import {
	add,
	between,
	dot,
	length,
	onPlane,
	type PenChoice,
	sub,
	unit,
	type V3,
} from "./strokes.js";
import { waterSized } from "./water.js";

const UP: Vec = [0, 1, 0];
/** Further off than so many times what is looked at, there is no more water. */
const FAR = 12;
/** Terrain is looked for this far, studs. */
const REACH = 4000;
/** A press that goes no further than this, studs, has no way and no size of its own. */
const SMALL = 1.5;
/** How large a patch of sea is that was only pressed. */
const PATCH = 14;
/** What foam lies against is looked for so far off, times as large as it is, and at least so many studs. */
const BESIDE = { times: 4, studs: 6 };
/** How many times its size foam reaches that goes round one place, or away from it. */
const REACHES = {
	rings: 3.5,
	bubbles: 3,
	swirl: 3.4,
	splash: 2.8,
	corner: 6,
	crescents: 7,
} as const;
/** A stroke's seed is one of so many. */
const SEEDS = 9973;

export interface Wet {
	brush: WaterBrush;
	width: number;
	thick: number;
}

/** `v` made level and one long; null for one straight up. */
function level(v: V3): Vec | null {
	const long = Math.hypot(v[0], v[2]);
	return long > 1e-3 ? [v[0] / long, 0, v[2] / long] : null;
}

/** Where water begun along `ray` begins, which is the level of all of it. `met`: what is there. */
export function wetBegun(
	host: LineHost,
	kind: WaterBrush["kind"],
	{ eye, ray, met }: { eye: V3; ray: V3; met: Vec | null },
): Vec {
	const { target, back, dist } = host.look();
	const through = host.through() ?? target;
	const seen = (at: Vec | null) => (at && aheadOf(length(sub(at, eye))) < dist * FAR ? at : null);
	const put = host.sheet?.();
	const grid = host.grid();
	const floor = grid === null ? null : floorHit(eye, ray, grid, dist);
	// With nothing there a fall starts in the air before the camera, and other water lies as high as the last shape did.
	return (
		(put ? seen(onPlane(eye, ray, put.p, put.n)) : met) ??
		(kind === "fall"
			? onPlane(eye, ray, through, back)
			: floor
				? add(eye, ray, floor.t)
				: seen(onPlane(eye, ray, through, UP))) ?? [through[0], through[1], through[2]]
	);
}

export class WetStroke extends Held {
	private readonly raw: Place[] = [];
	private readonly queue: HandEvent[] = [];
	private asking = false;
	/** Where it began, which is the level of all of it, and how the face there looks. */
	private from: Vec | null = null;
	private face: V3 | null = null;
	private met = false;
	/** How high Terrain is under a fall, where there is any. */
	private bed: number | null = null;
	private sounding: Promise<void> | null = null;
	private near: Ground | null = null;
	/** Foam as it lies against what is beside it: found once, when the hand is up. */
	private lain: FoamShape | SeaShape | null = null;
	/** How hard the pen has pressed, all told. */
	private pressed = 0;

	constructor(
		private readonly host: LineHost,
		private readonly wet: Wet,
		pen: () => PenChoice,
		private readonly isPen: boolean,
		now: () => number = () => performance.now(),
	) {
		// A fall is a point and a way, and a patch a size: there is nothing to make clean.
		const { brush } = wet;
		super(
			pen,
			now,
			brush.kind === "wave" ||
				brush.kind === "ripples" ||
				(brush.kind === "foam" && !FOAM_PLACED[brush.s.kind]) ||
				(brush.kind === "sea" && !SEA_PLACED[brush.s.kind]),
		);
	}

	get deaf(): boolean {
		return false;
	}

	hear(e: HandEvent, lifted = false): void {
		if (this.goesOn(e, lifted)) this.queue.push(e);
	}

	protected get settled(): boolean {
		return !this.asking && this.queue.length === 0;
	}

	feed(): boolean {
		if (this.asking || this.queue.length === 0) return false;
		if (this.from) {
			this.take();
			return true;
		}
		const [{ clientX, clientY }] = this.queue;
		const { host } = this;
		const eye: Vec = [...host.look().eye] as Vec;
		const ray = host.ray(clientX, clientY);
		const met = host.ground(eye, ray);
		const long = length(ray);
		const asked = host.terrain(eye, unit(ray), met ? met.t * long : REACH + stoodBack());
		const begin = (t: number | undefined, normal?: V3) => {
			this.begin(eye, ray, t === undefined ? null : { at: add(eye, ray, t), normal: normal ?? UP });
			this.take();
		};
		if (!asked) {
			begin(met?.t, met?.normal);
			return true;
		}
		this.wait(
			asked
				.catch(() => null)
				.then((hit) => (hit ? begin(hit.t / long, hit.normal) : begin(met?.t, met?.normal))),
		);
		return false;
	}

	/** The level it is on; null before it has begun. */
	get sheetNow(): (Sheet & { on: boolean }) | null {
		const { from, met } = this;
		return from && { p: from, n: UP, on: met };
	}

	/** Nothing more is taken until `answer` is there. */
	private wait(answer: Promise<void>): void {
		this.asking = true;
		void answer.then(() => {
			this.asking = false;
			if (this.ended) this.host.ended();
			else this.host.redraw();
		});
	}

	private begin(eye: Vec, ray: V3, met: { at: Vec; normal: V3 } | null): void {
		const { host } = this;
		this.face = met && unit(met.normal);
		this.met = met !== null;
		this.from = wetBegun(host, this.wet.brush.kind, { eye, ray, met: met?.at ?? null });
		if ((this.wet.brush.kind === "foam" || this.wet.brush.kind === "sea") && met && !this.onCrest)
			this.from = this.onWater(this.from, unit(met.normal));
		if (this.wet.brush.kind !== "fall") return;
		const out = add(this.from, this.way());
		const there = host.land?.(out, [0, -1, 0], REACH);
		if (there) this.bed = out[1] - there.t;
		const down = host.land ? null : host.terrain(out, [0, -1, 0], REACH);
		if (!down) return;
		this.sounding = down
			.catch(() => null)
			.then((hit) => {
				this.sounding = null;
				if (hit) this.bed = out[1] - hit.t;
				if (!this.ended) host.redraw();
			});
	}

	/** `at`, on what is out of the water, down on the water beside it; itself where there is none. */
	private onWater(at: Vec, face: V3): Vec {
		const { host } = this;
		const from = add(add(at, face, 0.6), UP, 0.3);
		const down = host.ground(from, [0, -1, 0]);
		return down?.is === "water" ? [at[0], from[1] - down.t, at[2]] : at;
	}

	/** The samples heard, on the level it began on. */
	private take(): void {
		const { host, raw, from } = this;
		const { eye, dist } = host.look();
		for (const e of this.queue.splice(0)) {
			const p =
				raw.length === 0
					? from
					: from &&
						((this.onCrest ? this.crestAt(eye, e) : null) ??
							onPlane(eye, host.ray(e.clientX, e.clientY), from, UP));
			if (!p || aheadOf(length(sub(p, eye))) > dist * FAR) continue;
			const press = pressureOf(e);
			if (press > 0) {
				this.pressed += press;
				this.heard++;
			}
			raw.push({ p, x: e.clientX, y: e.clientY, ms: e.timeStamp });
		}
	}

	/** What stands out of the water under the pen; null for none. */
	private crestAt(eye: V3, e: HandEvent): Vec | null {
		const ray = this.host.ray(e.clientX, e.clientY);
		const hit = this.host.ground(eye, ray);
		return hit && !hit.is ? add(eye, ray, hit.t) : null;
	}

	/** The way a fall goes: the way it was drawn, out of the wall it starts on, or towards the camera. */
	private way(): Vec {
		const { raw, face, from } = this;
		const last = raw[raw.length - 1];
		const drawn = last && from ? sub(last.p, from) : UP;
		const wall = face && Math.abs(face[1]) < 0.7 ? level(face) : null;
		return (
			(length(drawn) > SMALL && !wall ? level(drawn) : null) ??
			wall ??
			level(this.host.look().back) ?? [0, 0, 1]
		);
	}

	private ground(): Ground {
		const { host, from, bed } = this;
		this.near ??= host.beneath(from ?? [0, 0, 0], host.look().dist);
		const grid = host.grid();
		return grounds(
			this.near,
			...(bed === null ? [] : [floorGround(bed)]),
			...(grid === null ? [] : [floorGround(grid)]),
		);
	}

	/** What was drawn as a line, steadied, all on one level; null for a press that went nowhere. */
	private line(): WaterPoint[] | null {
		const { raw, from } = this;
		if (raw.length < 3 || !from) return null;
		const { steady } = this.wet.brush;
		const path = styleOf(
			{ ...NEW_BRUSH, steady, pen: {} },
			{
				points: raw.map(({ p, ms }) => ({ p, ms })),
				reach: this.host.look().dist * 1.6,
				face: UP,
				seed: 0,
			},
		);
		return path && path.pts.map(({ p }) => ({ p: [p[0], this.onCrest ? p[1] : from[1], p[2]] }));
	}

	/** The water `f` is, by the name of its brush; null for what cannot be made. */
	private named(f: WaterShape): FlowShape | null {
		const { shape } = readRecipe({ ...f, brush: this.wet.brush.name });
		return shape ? madeNew(shape) : null;
	}

	path(): FlowShape | null {
		const { raw, from, wet } = this;
		if (!from || raw.length === 0) return null;
		const { brush, width, thick } = wet;
		const wide = Math.max(...raw.map(({ p }) => length(sub(p, from))));
		const far = length(sub(raw[raw.length - 1].p, from));
		switch (brush.kind) {
			case "wave": {
				const pts = wide > 0.5 ? this.line() : null;
				return (
					pts && this.named({ type: "wave", pts, s: waterSized("wave", brush.s, width, thick) })
				);
			}
			case "ripples": {
				const pts = wide > SMALL ? this.line() : null;
				const shut = pts && pts.length > 4 && far < wide * 0.25;
				if (shut) pts.pop();
				return this.named({
					type: "ripples",
					pts: pts ?? [{ p: from }],
					...(shut ? { closed: true } : {}),
					s: waterSized("ripples", brush.s, width, thick),
				});
			}
			case "foam":
			case "sea": {
				if (this.ended && this.lain) return this.named(this.lain);
				const drawn = wide > SMALL;
				const f = brush.kind === "foam" ? this.foam(drawn, far) : this.sea(drawn, far);
				if (this.ended && f) this.lain = f;
				return f && this.named(f);
			}
			case "swell": {
				const r = Math.max(1, wide > 1 ? far : PATCH);
				const s = waterSized("swell", brush.s, width, thick);
				return this.named({ type: "swell", rx: r, rz: r, o: from, s });
			}
			case "fall": {
				const press = this.isPen && this.pen().press && this.heard > 0;
				const times = press ? 0.4 + (1.2 * this.pressed) / this.heard : 1;
				const sized = waterSized("fall", brush.s, width, thick);
				const s: FallStyle = { ...sized, width: sized.width * times };
				const fall = { type: "fall" as const, pts: [{ p: from }], way: this.way(), s };
				const drop = fallsTo({ ...fall, s: { ...s, drop: 500 } }, this.ground());
				return this.named({ ...fall, s: { ...s, drop: Math.max(0.5, drop ?? s.drop) } });
			}
		}
	}

	/** Foam as it was drawn; and once the hand is up, against the shore, the wall or the post beside it. */
	private foam(drawn: boolean, far: number): FoamShape | null {
		const { from, raw, wet } = this;
		if (wet.brush.kind !== "foam" || !from) return null;
		const s = this.dyed(waterSized("foam", wet.brush.s, wet.width, wet.thick));
		const { kind } = s;
		const placed = FOAM_PLACED[kind];
		const feel = this.ended ? this.feel : null;
		const reach = Math.max(BESIDE.studs, s.size * BESIDE.times);
		const last = raw[raw.length - 1].p;
		// Pressed on a wall or a post, it is looked for from a little off that.
		const wall = this.face && level(this.face);
		const off = wall ? add(from, wall, 0.3) : from;
		const with_ = (pts: WaterPoint[], more: Partial<FoamShape["s"]> = {}): FoamShape => ({
			type: "foam",
			pts,
			seed: this.seed,
			s: { ...s, ...more },
		});
		if (placed === "at") {
			const size = drawn ? far / REACHES[kind as keyof typeof REACHES] : s.size;
			const post = kind === "rings" && feel ? postBy(off, reach, feel) : null;
			// Its first ring lies close round what stands there.
			if (post)
				return with_([{ p: post.p }], {
					size: drawn ? size : between(post.r, s.size * 0.5, s.size * 5),
				});
			return with_([{ p: from }], { size });
		}
		if (placed) {
			const corner = kind === "corner" && feel ? cornerBy(off, reach, feel) : null;
			const long = drawn ? far : s.size * REACHES[kind as keyof typeof REACHES];
			if (corner) return with_([{ p: corner.p }, { p: add(corner.p, corner.way, long) }]);
			return with_([{ p: from }, { p: drawn ? last : add(from, this.way(), long) }]);
		}
		const pts = drawn ? this.line() : null;
		return pts ? this.against(with_(pts)) : with_([{ p: from }]);
	}
	/** Spray is drawn along the crest of what is there, and not on one level. */
	private get onCrest(): boolean {
		const { brush } = this.wet;
		return brush.kind === "sea" && brush.s.kind === "spray";
	}
	/** Water of the sea as it was drawn; and once the hand is up, up the beach beside it. */
	private sea(drawn: boolean, far: number): SeaShape | null {
		const { from, raw, wet, seed } = this;
		if (wet.brush.kind !== "sea" || !from) return null;
		const s = waterSized("sea", wet.brush.s, wet.width, wet.thick);
		const placed = SEA_PLACED[s.kind];
		if (placed === "at")
			return { type: "sea", seed, pts: [{ p: from }], s: drawn ? { ...s, size: far } : s };
		if (placed) {
			const to = raw[raw.length - 1].p;
			return { type: "sea", seed, pts: [{ p: from }, ...(drawn ? [{ p: to }] : [])], s };
		}
		const pts = drawn ? this.line() : null;
		return pts && this.upBeach({ type: "sea", seed, pts, s });
	}
	private upBeach(f: SeaShape): SeaShape {
		const { size, kind } = f.s;
		if (!this.ended || kind !== "wash") return f;
		const found = alongShore(
			f.pts.map(({ p }) => p),
			size,
			this.feel,
		);
		const side = found ? (found.side === "left" ? "right" : "left") : f.s.side;
		const pts = found ? found.pts.map((p) => ({ p })) : f.pts;
		const beach = climbs(
			pts.map(({ p }) => p),
			side,
			size * 0.6,
			this.feel,
		);
		if (!beach) return { ...f, pts, s: { ...f.s, side } };
		const over = pts.map(({ p, ...q }) => ({ ...q, p: add(p, UP, beach.up) }));
		return { ...f, pts: over, s: { ...f.s, side, rise: beach.rise } };
	}
	/** Foam along a line, laid along the shore or the wall beside that where it is of a kind that lies there. */
	private against(f: FoamShape): FoamShape {
		const { kind, size } = f.s;
		if (!this.ended || f.closed || (kind !== "edge" && kind !== "scallops")) return f;
		const found = alongShore(
			f.pts.map(({ p }) => p),
			Math.max(BESIDE.studs, size * BESIDE.times),
			this.feel,
		);
		return found
			? { ...f, pts: found.pts.map((p) => ({ p })), s: { ...f.s, side: found.side } }
			: f;
	}
	private readonly feel: Feel = (from, way, most) => {
		const hit = this.host.ground(from, way);
		return hit && hit.is !== "water" && hit.t <= most ? { t: hit.t, n: hit.normal } : null;
	};
	/** Foam's style with the water in it as that is here, where nobody chose another colour for it. */
	private dyed(s: FoamShape["s"]): FoamShape["s"] {
		const c1 = s.c1 === FOAM_STYLE.c1 ? this.host.waterColour?.() : null;
		return c1 ? { ...s, c1 } : s;
	}
	/** No two strokes alike, and each the same whenever it is made. */
	private get seed(): number {
		const [{ x, y, ms }] = this.raw;
		return 1 + (Math.floor(x * 73 + y * 151 + (ms ?? 0)) % SEEDS);
	}

	end(): boolean {
		this.ended = true;
		this.feed();
		// What it falls on is known before it is made.
		if (!this.asking && this.sounding) this.wait(this.sounding);
		return !this.asking;
	}

	protected cleaned(held: { x: number; y: number }): Clean | null {
		const { host, raw, from, wet } = this;
		if (!from || raw.length < 3) return null;
		const { eye, back } = host.look();
		return Clean.of(
			{
				brush: { ...NEW_BRUSH, name: wet.brush.name, pen: {} },
				style: NEW_BRUSH.s,
				places: raw,
				on: false,
				floor: from[1],
				sheet: UP,
				reach: Math.max(1, offOf(-dot(sub(from, eye), back))),
				eye: [...eye],
				back: [...back],
				seed: 0,
				air: null,
				ray: (x, y) => host.ray(x, y),
				from: () => host.look().eye,
				over: () => [],
				ground: () => () => null,
				near: (laid) => [...laid],
				learn: () => null,
				made: (f) => this.along(f),
			},
			held,
		);
	}

	/** Water along the clean line `f`. */
	private along({ pts, closed }: PathShape): FlowShape | null {
		const { brush, width, thick } = this.wet;
		const at = pts.map(({ p, sharp }) => ({ p, ...(sharp ? { sharp: true } : {}) }));
		const shut = closed ? { closed: true } : {};
		if (brush.kind === "wave")
			return this.named({
				type: "wave",
				pts: at,
				...shut,
				s: waterSized("wave", brush.s, width, thick),
			});
		if (brush.kind === "foam")
			return this.named(
				this.against({
					type: "foam",
					pts: at,
					...shut,
					seed: this.seed,
					s: this.dyed(waterSized("foam", brush.s, width, thick)),
				}),
			);
		if (brush.kind === "sea")
			return this.named(
				this.upBeach({
					type: "sea",
					pts: at,
					seed: this.seed,
					s: waterSized("sea", brush.s, width, thick),
				}),
			);
		if (brush.kind !== "ripples") return null;
		return this.named({
			type: "ripples",
			pts: at,
			...shut,
			s: waterSized("ripples", brush.s, width, thick),
		});
	}
}
