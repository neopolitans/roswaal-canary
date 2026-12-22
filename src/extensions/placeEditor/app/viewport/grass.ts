/**
 * Terrain's grass in the 3D view, what both renderers share: which tufts
 * (core/terrainGrass.ts) are drawn from where the camera is, how tall, and
 * how they sway, written as the rows a part's shape is drawn with.
 *
 * Tufts stand on the finest level's nodes the view draws, within a reach
 * of the camera that the Quality level sets (grassAtLevel). Near the camera
 * every tuft is drawn; farther, fewer, by each tuft's rank, and each grows
 * out of the ground as its rank comes in and sinks back into it at the
 * reach's very end, so none pops in or out. Studio's, measured at Level 21
 * (22 Dec 2026): every blade to about 90 studs, some two thirds of them on
 * to about 240, and none past it, each at its full height. At rest they stand still and the
 * rows are written again only as the camera moves; with the GlobalWind
 * preview on, as Studio's editor does not show, they sway with
 * Workspace.GlobalWind, gusts running across them downwind.
 */

import { MATERIALS } from "../../core/materials.js";
import { SCENE_STRIDE } from "../../core/scene.js";
import {
	bladeStuds,
	type GrassLook,
	type GrassTufts,
	grassTuftsOver,
	SHARE_LEAST,
	SHARE_SPREAD,
	TUFT_FLOATS,
	TUFT_REACH,
	type TuftMesh,
	tuftMesh,
} from "../../core/terrainGrass.js";
import { TERRAIN_ID, type TerrainBlock } from "../../core/terrainScene.js";

/** How grass is drawn at a Quality level, on a device. */
export interface GrassQuality {
	/** Studs from the camera the farthest tuft stands. */
	reach: number;
	/** Tufts to a square stud of Grass, near the camera. */
	perStud: number;
	/** Tufts drawn at most. */
	most: number;
}

/**
 * Studio's blades to a square stud of Grass, near the camera, in tufts of
 * TUFT_BLADES: some 1.8 blades a square stud, fitted to how much of a black
 * plate its blades cover from above (31%) and of a wall behind them from the
 * side (Studio's captures, 22 Dec 2026).
 */
export const STUDIO_TUFTS = 0.6;

/**
 * Grass by Quality level, each tuft three blades of two triangles: none
 * below Level 6; from it 80 studs, a little thinner than Studio's, 8,000
 * tufts at most; from Level 10 150 studs and 24,000; from 15 Studio's 240
 * studs and its thickness, 50,000, as at Level 21; Roswaal's 22 and up
 * 80,000, so less of the far grass is left out where there is much of it.
 * On a touch screen its reach is cut to half, its tufts to 0.7 a stud and a
 * quarter in all, some 75,000 triangles at most from Level 15 (the old
 * tufts' 67,000): a tablet's GPU pays for every blade in the depth pass and
 * again when it is shaded, and a blade is a large one, though a plain one
 * looks up no texture.
 */
export function grassAtLevel(level: number, touch: boolean): GrassQuality | null {
	if (level < 6) return null;
	const q: GrassQuality =
		level >= 22
			? { reach: 240, perStud: STUDIO_TUFTS, most: 80_000 }
			: level >= 15
				? { reach: 240, perStud: STUDIO_TUFTS, most: 50_000 }
				: level >= 10
					? { reach: 150, perStud: STUDIO_TUFTS, most: 24_000 }
					: { reach: 80, perStud: STUDIO_TUFTS * 0.8, most: 8_000 };
	if (!touch) return q;
	return {
		reach: Math.round(q.reach * 0.5),
		perStud: q.perStud * 0.7,
		most: Math.round(q.most * 0.25),
	};
}

/** Share of the reach out to which every tuft is drawn; past it, fewer, down to FAR_SHARE at its end. */
const NEAR = 0.38;
const FAR_SHARE = 0.6;
/** Share of the reach at its end over which a tuft sinks into the ground. */
const SINK = 0.06;
/** How wide, in rank, a tuft's growing out of the ground is. */
const GROW = 0.08;
/** How far the camera moves before the rows are written again at rest, studs. */
const MOVE = 0.25;
/** How far past the reach a node's tufts are made ahead of the camera, studs. */
const AHEAD = 48;
/** The page's time a frame spends making tufts at most, ms. */
const MAKE_MS = 2;

/** A run of rows for the renderers' culling: where they are, and the box round them. */
export interface GrassRun {
	first: number;
	count: number;
	min: number[];
	max: number[];
}

/** What a renderer is given to draw: the rows, how many, and each node's run. */
export interface GrassRows {
	rows: Float32Array;
	count: number;
	runs: GrassRun[];
}

/**
 * What a renderer holds of the grass: the ground's nodes and the grass's
 * look as it was given them, and the rows each frame draws.
 */
export class GrassState {
	look: GrassLook | null = null;
	/** Workspace.GlobalWind, studs a second. */
	wind: [number, number, number] = [0, 0, 0];
	/** Whether the GlobalWind preview is on: grass sways only then. */
	preview = false;
	quality: GrassQuality | null = null;
	/** Set for a capture: the time, seconds, the grass sways at. */
	clock: number | null = null;
	private blocks: TerrainBlock[] = [];
	private readonly tufts = new WeakMap<TerrainBlock, { perStud: number; tufts: GrassTufts }>();
	/** The node whose tufts are being made, a few a frame: see make. */
	private making: {
		block: TerrainBlock;
		perStud: number;
		work: ReturnType<typeof grassTuftsOver>;
	} | null = null;
	/** Nodes near the camera whose tufts are still to be made, as make last found: draw again for them. */
	waiting = 0;
	/** The page's time a frame spends making tufts at most, ms: a test's own, to have them at once. */
	makeMs = MAKE_MS;
	private madeFrom = "";
	private meshFor: { key: string; mesh: TuftMesh } | null = null;
	private rowsOut = new Float32Array(0);
	private wordsOut = new Uint32Array(0);
	/** Each row's distance from the camera, and the rows farthest first: see farFirst. */
	private distOut = new Float32Array(0);
	private farOut = new Float32Array(0);
	private readonly farStarts = new Uint32Array(257);
	/** What the last rows were written for: see rows. */
	private wrote: string | null = null;
	private readonly start = typeof performance === "undefined" ? 0 : performance.now();
	/** Tufts drawn in the last rows, for Properties. */
	drawn = 0;
	/** Whether the blades take the Grass material's texture: Rendering's Textured grass. */
	textured = false;

	/** The ground's nodes as given the view: the finest level's carry grass. */
	setBlocks(blocks: readonly TerrainBlock[]): void {
		this.blocks = blocks.filter((b) => b.level === 0);
		this.wrote = null;
		this.madeFrom = "";
	}

	/** Whether grass is to be drawn at all: Decoration on, and the level draws it. */
	get on(): boolean {
		return !!this.look?.on && !!this.quality && this.blocks.length > 0;
	}

	/** Whether the grass sways, so each frame differs from the last. */
	swaying(): boolean {
		return this.on && this.preview && (this.wind[0] !== 0 || this.wind[2] !== 0) && this.drawn > 0;
	}

	/** Seconds since this view began, or the capture's. */
	time(): number {
		if (this.clock !== null) return this.clock;
		return ((typeof performance === "undefined" ? 0 : performance.now()) - this.start) / 1000;
	}

	/** The tuft's shape for the grass's colour; null before any node with Grass is near. */
	mesh(): TuftMesh | null {
		return this.meshFor?.mesh ?? null;
	}

	private tuftsOf(block: TerrainBlock, perStud: number): GrassTufts | null {
		const had = this.tufts.get(block);
		return had && had.perStud === perStud ? had.tufts : null;
	}

	/**
	 * The tufts of the nodes round `eye` made, the nearest first and those
	 * AHEAD of the reach too, for makeMs of this frame at most: made whole as
	 * a node came within reach, a flat one's 36,000 held the page for tens of
	 * milliseconds. Whether one within reach was finished, so the rows are
	 * written again.
	 */
	private make(eye: readonly number[], q: GrassQuality): boolean {
		// Nothing left to make round here: looked for again once the camera has moved a few studs.
		const from = `${q.reach},${q.perStud},${eye.map((v) => Math.round(v / 4)).join()}`;
		if (this.waiting === 0 && this.madeFrom === from) return false;
		this.madeFrom = from;
		const near: { b: TerrainBlock; d: number }[] = [];
		for (const b of this.blocks) {
			const d = boxDistance(b.min, b.max, eye);
			if (d < q.reach + AHEAD && !this.tuftsOf(b, q.perStud)) near.push({ b, d });
		}
		near.sort((a, b) => a.d - b.d);
		this.waiting = near.length;
		if (near.length === 0) return false;
		// One begun and still wanted is finished first, wherever the camera went since.
		const m = this.making;
		const begun = m?.perStud === q.perStud ? near.findIndex((n) => n.b === m?.block) : -1;
		if (begun > 0) near.unshift(...near.splice(begun, 1));
		else if (begun < 0) this.making = null;
		const until = performance.now() + this.makeMs;
		let made = false;
		for (const { b, d } of near) {
			this.making ??= { block: b, perStud: q.perStud, work: grassTuftsOver(b, q.perStud) };
			const { work } = this.making;
			let step = work.next();
			while (!step.done && performance.now() < until) step = work.next();
			if (!step.done) return made;
			this.tufts.set(b, { perStud: q.perStud, tufts: step.value });
			this.making = null;
			this.waiting--;
			made ||= d < q.reach;
			if (performance.now() >= until) return made;
		}
		return made;
	}

	/**
	 * The rows to draw from `eye`, or undefined where those last given still
	 * stand (the camera has not moved, nothing sways, nothing changed); null
	 * for none at all. Nearest node first; under a SketchbookEffect's page
	 * (`paged`), farthest tuft first, as they are drawn there with no depth
	 * of their own.
	 */
	rows(eye: readonly number[], paged = false): GrassRows | null | undefined {
		if (!this.on) {
			if (this.wrote === "") return undefined;
			this.wrote = "";
			this.drawn = 0;
			return null;
		}
		const q = this.quality!;
		const look = this.look!;
		const sway = this.preview && (this.wind[0] !== 0 || this.wind[2] !== 0);
		const t = sway ? this.time() : 0;
		if (this.make(eye, q)) this.wrote = null;
		const at = this.wrote?.split("|");
		const settings = `${q.reach},${q.perStud},${q.most},${look.length},${this.wind.join()},${sway},${paged},${this.textured}`;
		if (
			at &&
			at[1] === settings &&
			!sway &&
			Math.hypot(eye[0] - Number(at[2]), eye[1] - Number(at[3]), eye[2] - Number(at[4])) < MOVE
		)
			return undefined;
		this.wrote = `|${settings}|${eye[0]}|${eye[1]}|${eye[2]}`;
		// The nodes within reach, nearest first.
		const reach = q.reach;
		const near = this.blocks
			.map((b) => ({ b, d: boxDistance(b.min, b.max, eye) }))
			.filter((x) => x.d < reach)
			.sort((a, b) => a.d - b.d);
		const most = q.most;
		if (this.rowsOut.length < most * SCENE_STRIDE) {
			this.rowsOut = new Float32Array(most * SCENE_STRIDE);
			this.wordsOut = new Uint32Array(this.rowsOut.buffer);
		}
		if (paged && this.distOut.length < most) this.distOut = new Float32Array(most);
		const dists = paged ? this.distOut : null;
		const rows = this.rowsOut;
		const words = this.wordsOut;
		const runs: GrassRun[] = [];
		const studs = bladeStuds(look.length);
		const grassMaterial = Math.max(
			0,
			MATERIALS.findIndex((m) => m.name === "Grass"),
		);
		// The wind across the ground, and how far it bends a blade's tip for each unit of height.
		const wx = this.wind[0];
		const wz = this.wind[2];
		const speed = Math.hypot(wx, wz);
		const bend = sway ? Math.min(0.5, speed * 0.035) : 0;
		const dx = speed > 0 ? wx / speed : 0;
		const dz = speed > 0 ? wz / speed : 0;
		let n = 0;
		let colour: [number, number, number] | null = null;
		for (const { b } of near) {
			if (n >= most) break;
			const tufts = this.tuftsOf(b, q.perStud);
			if (!tufts || tufts.count === 0) continue;
			colour ??= tufts.colour;
			const first = n;
			const d = tufts.data;
			for (let k = 0; k < tufts.count && n < most; k++) {
				const o = k * TUFT_FLOATS;
				const x = d[o];
				const y = d[o + 1];
				const z = d[o + 2];
				// Not Math.hypot, which is several times as slow: this is asked of every tuft of the nodes near.
				const ex = x - eye[0];
				const ey = y - eye[1];
				const ez = z - eye[2];
				const far = ex * ex + ey * ey + ez * ez;
				if (far >= reach * reach) continue;
				const dist = Math.sqrt(far);
				const f = dist / reach;
				const share = f <= NEAR ? 1 : 1 - ((1 - FAR_SHARE) * (f - NEAR)) / (1 - NEAR);
				const rank = d[o + 6];
				if (rank >= share) continue;
				// Grown out as its rank comes in, sunk back toward the reach's end.
				const grow = Math.min(1, (share - rank) / GROW) * Math.min(1, (1 - f) / SINK);
				const h = studs * d[o + 5] * grow;
				if (h <= 0.01) continue;
				const c = d[o + 3];
				const s = d[o + 4];
				const phase = d[o + 7];
				// Its own lean at rest, and the wind's bend over it, in gusts running downwind.
				let lx = d[o + 8];
				let lz = d[o + 9];
				if (bend > 0) {
					const gust = 0.55 + 0.45 * Math.sin(t * 2.2 + phase * 0.35 - (x * dx + z * dz) * 0.12);
					lx += dx * bend * gust;
					lz += dz * bend * gust;
				}
				const r = n * SCENE_STRIDE;
				rows[r] = c;
				rows[r + 1] = 0;
				rows[r + 2] = -s;
				rows[r + 3] = h * lx;
				rows[r + 4] = h;
				rows[r + 5] = h * lz;
				rows[r + 6] = s;
				rows[r + 7] = 0;
				rows[r + 8] = c;
				rows[r + 9] = x;
				rows[r + 10] = y;
				rows[r + 11] = z;
				words[r + 12] = 0xffffffff;
				words[r + 13] = TERRAIN_ID;
				words[r + 14] = grassMaterial;
				if (dists) dists[n] = dist;
				n++;
			}
			if (n > first) {
				// The tallest blade, its own lean and the wind's bend over it, and how far its tuft spreads.
				const top = studs * (SHARE_LEAST + SHARE_SPREAD);
				const out = TUFT_REACH + top * 0.6;
				runs.push({
					first,
					count: n - first,
					min: [tufts.min[0] - out, tufts.min[1] - 0.5, tufts.min[2] - out],
					max: [tufts.max[0] + out, tufts.max[1] + top, tufts.max[2] + out],
				});
			}
		}
		this.drawn = n;
		if (n === 0) return null;
		if (colour) {
			const key = `${colour.join()},${this.textured}`;
			if (this.meshFor?.key !== key) this.meshFor = { key, mesh: tuftMesh(colour, this.textured) };
		}
		return paged ? this.farFirst(runs, n, reach) : { rows, count: n, runs };
	}

	/**
	 * The rows just written, farthest first: the nodes, whose boxes lie on one
	 * grid, so none hides one nearer; then each node's tufts, by their
	 * distance in steps of a 256th of the reach.
	 */
	private farFirst(near: readonly GrassRun[], count: number, reach: number): GrassRows {
		const from = this.rowsOut;
		if (this.farOut.length < from.length) this.farOut = new Float32Array(from.length);
		// Copied as words: a row's packed colour may be a NaN as a float.
		const src = this.wordsOut;
		const out = new Uint32Array(this.farOut.buffer);
		const dists = this.distOut;
		const step = (i: number) => Math.min(255, Math.floor((dists[i] / reach) * 256));
		const starts = this.farStarts;
		const runs: GrassRun[] = [];
		let at = 0;
		for (let k = near.length - 1; k >= 0; k--) {
			const { first, count: tufts, min, max } = near[k];
			starts.fill(0);
			for (let i = first; i < first + tufts; i++) starts[255 - step(i) + 1]++;
			for (let s = 1; s < 257; s++) starts[s] += starts[s - 1];
			for (let i = first; i < first + tufts; i++) {
				const to = (at + starts[255 - step(i)]++) * SCENE_STRIDE;
				const o = i * SCENE_STRIDE;
				for (let w = 0; w < SCENE_STRIDE; w++) out[to + w] = src[o + w];
			}
			runs.push({ first: at, count: tufts, min, max });
			at += tufts;
		}
		return { rows: this.farOut, count, runs };
	}
}

/** Studs from `p` to the box `min`–`max`; 0 inside it. */
function boxDistance(min: readonly number[], max: readonly number[], p: readonly number[]): number {
	let d2 = 0;
	for (let a = 0; a < 3; a++) {
		const d = p[a] < min[a] ? min[a] - p[a] : p[a] > max[a] ? p[a] - max[a] : 0;
		d2 += d * d;
	}
	return Math.sqrt(d2);
}
