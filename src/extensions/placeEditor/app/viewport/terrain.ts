/**
 * A place's Terrain into the 3D view: its grid asked of the host once for
 * each key the scene names it by, meshed in the terrain worker a block of
 * chunks at a time (`terrainWorker.ts`), nearest the camera first, and each
 * block handed to the view as it comes. An edit elsewhere in the place keeps
 * the scene's key, so nothing is asked or meshed again.
 *
 * What is drawn is held to a triangle budget sized for the device: past it,
 * the blocks farthest from the camera are not drawn, and the view says so.
 * As the camera moves on, the nearest blocks are drawn again within the
 * budget, those left behind let go. Coarser blocks far off, rather than
 * none, are for a later release.
 */

import {
	BLOCK_STUDS,
	packTerrainLook,
	type SceneTerrain,
	type TerrainBlock,
	type TerrainData,
	TerrainMesher,
	terrainLooks,
} from "../../core/terrainScene.js";
import { lowMemory, touchScreen } from "../../touch.js";
import type { TerrainAnswer, TerrainJob } from "./terrainWorker.js";

/**
 * Triangles of terrain drawn at most: on a tablet or a device short of
 * memory, what an iPad's GPU draws in its several passes a frame (the sun's
 * cascades and the depth pass draw each one again) with room for the place;
 * on a desktop, more.
 */
export const TERRAIN_TRIANGLES_TOUCH = 400_000;
export const TERRAIN_TRIANGLES_DESKTOP = 1_500_000;

export function terrainBudget(): number {
	return touchScreen() || lowMemory() ? TERRAIN_TRIANGLES_TOUCH : TERRAIN_TRIANGLES_DESKTOP;
}

/** What the view is told of the terrain, for Properties. */
export interface TerrainState {
	kind: SceneTerrain["kind"];
	/** Blocks with a surface, and how many are drawn. */
	blocks: number;
	drawn: number;
	triangles: number;
	/** Whether blocks were left undrawn for the budget. */
	overBudget: boolean;
	/** Still meshing. */
	busy: boolean;
	/** Why it could not be drawn, where it could not. */
	failed?: string;
	/** The rows in MATERIALS its materials are drawn as, for their textures. */
	rows: number[];
}

/** The view's side: blocks to draw, by key; given again whole each time. */
export interface TerrainTarget {
	setTerrain?(blocks: readonly TerrainBlock[]): void;
}

/** One block the grid has, as the worker listed it. */
export interface BlockInfo {
	key: string;
	centre: [number, number, number];
	chunks: number;
}

/** Meshing on the page, a block a turn, where there is no worker. */
class PageMesher {
	private mesher: TerrainMesher | null = null;
	async grid(grid: Uint8Array, packed: Uint32Array) {
		this.mesher = new TerrainMesher(grid, packed);
		return {
			chunks: this.mesher.chunks,
			materials: this.mesher.materials(),
			blocks: [...this.mesher.blocks].map(([key, b]) => ({
				key,
				at: b.at,
				chunks: b.chunks.length / 3,
			})),
		};
	}
	async block(key: string): Promise<TerrainBlock | null> {
		// A turn of its own, so the page answers between blocks.
		await new Promise((wait) => setTimeout(wait, 0));
		return this.mesher?.mesh(key) ?? null;
	}
	stop() {
		this.mesher = null;
	}
}

/** Meshing in the terrain worker. */
class WorkerMesher {
	private jobs = 0;
	private readonly waiting = new Map<number, (a: TerrainAnswer) => void>();
	constructor(private readonly worker: Worker) {
		worker.onmessage = (e: MessageEvent<TerrainAnswer>) => {
			this.waiting.get(e.data.id)?.(e.data);
			this.waiting.delete(e.data.id);
		};
		worker.onerror = () => {
			for (const [id, resolve] of this.waiting)
				resolve({ id, failed: "the terrain worker stopped" });
			this.waiting.clear();
		};
	}
	private ask(job: TerrainJob, transfer: Transferable[] = []): Promise<TerrainAnswer> {
		return new Promise((resolve) => {
			this.waiting.set(job.id, resolve);
			this.worker.postMessage(job, transfer);
		});
	}
	async grid(grid: Uint8Array, packed: Uint32Array) {
		const a = await this.ask({ id: ++this.jobs, type: "grid", grid, packed }, [grid.buffer]);
		if ("failed" in a) throw new Error(a.failed);
		if (a.type !== "grid") throw new Error("the terrain worker answered out of turn");
		return a;
	}
	async block(key: string): Promise<TerrainBlock | null> {
		const a = await this.ask({ id: ++this.jobs, type: "block", key });
		if ("failed" in a) throw new Error(a.failed);
		if (a.type !== "block") throw new Error("the terrain worker answered out of turn");
		return a.block;
	}
	stop() {
		this.worker.terminate();
		for (const [id, resolve] of this.waiting) resolve({ id, failed: "stopped" });
		this.waiting.clear();
	}
}

type Mesher = PageMesher | WorkerMesher;

function newMesher(): Mesher {
	if (typeof Worker !== "function") return new PageMesher();
	try {
		return new WorkerMesher(
			new Worker(new URL("./terrainWorker.js", import.meta.url), {
				type: "module",
				name: "roswaal-terrain",
			}),
		);
	} catch {
		return new PageMesher();
	}
}

/** How far the camera moves from where the blocks were chosen before they are chosen again, studs. */
export const TERRAIN_REFOCUS = BLOCK_STUDS / 2;

/** Triangles a surface chunk is guessed to hold before any is meshed: about the author's terrain place's. */
export const GUESS_PER_CHUNK = 2200;

/**
 * The blocks to draw from `eye`: nearest first while their triangles, known
 * (`known`, by key; 0 for a block with no surface) or guessed from those known
 * so far, fit `budget`. The nearest is always drawn.
 */
export function blocksWithin(
	blocks: readonly BlockInfo[],
	eye: readonly number[],
	budget: number,
	known: ReadonlyMap<string, number>,
): BlockInfo[] {
	let triangles = 0;
	let chunks = 0;
	for (const b of blocks) {
		const t = known.get(b.key);
		if (t === undefined) continue;
		triangles += t;
		chunks += b.chunks;
	}
	const perChunk = chunks > 0 ? triangles / chunks : GUESS_PER_CHUNK;
	const by = blocks
		.map((b) => ({
			b,
			d: Math.hypot(b.centre[0] - eye[0], b.centre[1] - eye[1], b.centre[2] - eye[2]),
		}))
		.sort((x, y) => x.d - y.d || (x.b.key < y.b.key ? -1 : 1));
	const out: BlockInfo[] = [];
	let total = 0;
	for (const { b } of by) {
		const t = known.get(b.key) ?? perChunk * b.chunks;
		if (total + t > budget && out.length > 0) break;
		total += t;
		out.push(b);
	}
	return out;
}

/**
 * Terrain for one view: told the scene's terrain (`show`) and where the
 * camera is (`look`), it keeps the view's blocks as they should be.
 */
export class TerrainLoader {
	private key: string | null = null;
	private run = 0;
	private mesher: Mesher | null = null;
	private blocks: BlockInfo[] = [];
	private readonly drawn = new Map<string, TerrainBlock>();
	/** Triangles of each block meshed, kept once its mesh is let go, for choosing again. */
	private readonly triangles = new Map<string, number>();
	private focus: number[] | null = null;
	private meshing = false;
	private state: TerrainState | null = null;
	private rows: number[] = [];

	constructor(
		private readonly target: () => TerrainTarget | null,
		private readonly fetch: (stamp: string) => Promise<TerrainData | null>,
		private readonly told: (state: TerrainState | null) => void,
		readonly budget = terrainBudget(),
	) {}

	/** The scene's terrain now, from the place at `stamp`; `eye` where the camera is. */
	show(terrain: SceneTerrain | undefined, stamp: string | undefined, eye: readonly number[]): void {
		const key = terrain && terrain.kind === "voxels" ? terrain.key : null;
		if (terrain && terrain.kind !== "voxels")
			this.tell({
				kind: terrain.kind,
				blocks: 0,
				drawn: 0,
				triangles: 0,
				overBudget: false,
				busy: false,
				rows: [],
			});
		if (!terrain) this.tell(null);
		if (key === this.key) return;
		this.stop();
		this.key = key;
		if (!key || !stamp) return;
		const run = ++this.run;
		this.rows = [];
		this.tell({
			kind: "voxels",
			blocks: 0,
			drawn: 0,
			triangles: 0,
			overBudget: false,
			busy: true,
			rows: [],
		});
		void this.start(run, stamp, eye).catch((err) => {
			if (run !== this.run) return;
			this.tell({
				kind: "voxels",
				blocks: this.blocks.length,
				drawn: this.drawn.size,
				triangles: this.total(),
				overBudget: false,
				busy: false,
				rows: this.rows,
				failed: String(err instanceof Error ? err.message : err),
			});
		});
	}

	/** The camera is at `eye`: the blocks are chosen again once it has moved far enough. */
	look(eye: readonly number[]): void {
		if (!this.focus || this.blocks.length === 0) return;
		const f = this.focus;
		if (Math.hypot(eye[0] - f[0], eye[1] - f[1], eye[2] - f[2]) < TERRAIN_REFOCUS) return;
		// Everything is drawn already: nothing to choose.
		if (this.drawn.size === this.blocks.length) return;
		this.focus = [...eye];
		if (!this.meshing) void this.fill(this.run);
	}

	/** Everything let go: the view's blocks too. */
	stop(): void {
		this.run++;
		this.mesher?.stop();
		this.mesher = null;
		this.blocks = [];
		this.drawn.clear();
		this.triangles.clear();
		this.focus = null;
		this.meshing = false;
		this.key = null;
		this.target()?.setTerrain?.([]);
	}

	/** The view's blocks given again: a new view, or one that was given none. */
	reshow(): void {
		this.target()?.setTerrain?.([...this.drawn.values()]);
	}

	private total(): number {
		let t = 0;
		for (const b of this.drawn.values()) t += b.triangles;
		return t;
	}

	private tell(state: TerrainState | null): void {
		this.state = state;
		this.told(state);
	}

	/** What Properties shows of the terrain. */
	now(): TerrainState | null {
		return this.state;
	}

	private async start(run: number, stamp: string, eye: readonly number[]): Promise<void> {
		const data = await this.fetch(stamp);
		if (run !== this.run || !data) return;
		const looks = terrainLooks(data.colors, data.materials);
		const packed = Uint32Array.from(looks, packTerrainLook);
		this.mesher = newMesher();
		let listed: Awaited<ReturnType<Mesher["grid"]>>;
		try {
			listed = await this.mesher.grid(data.grid, packed);
		} catch (err) {
			// The worker could not: on the page instead.
			if (run !== this.run || this.mesher instanceof PageMesher) throw err;
			this.mesher = new PageMesher();
			const again = await this.fetch(stamp);
			if (run !== this.run || !again) return;
			listed = await this.mesher.grid(again.grid, packed);
		}
		if (run !== this.run) return;
		this.rows = [...new Set(listed.materials.map((id) => looks[id]?.row ?? 0))].sort(
			(a, b) => a - b,
		);
		this.blocks = listed.blocks.map((b) => ({
			key: b.key,
			centre: [0, 1, 2].map((a) => (b.at[a] + 0.5) * BLOCK_STUDS) as [number, number, number],
			chunks: b.chunks,
		}));
		this.focus = [...eye];
		await this.fill(run);
	}

	/** The blocks for the camera where it is: those left behind let go, the nearest missing meshed. */
	private async fill(run: number): Promise<void> {
		if (this.meshing) return;
		this.meshing = true;
		try {
			for (;;) {
				const eye = this.focus;
				if (!eye || run !== this.run) return;
				const want = blocksWithin(this.blocks, eye, this.budget, this.triangles);
				const keep = new Set(want.map((b) => b.key));
				let dropped = false;
				for (const key of [...this.drawn.keys()])
					if (!keep.has(key)) {
						this.drawn.delete(key);
						dropped = true;
					}
				if (dropped) this.target()?.setTerrain?.([...this.drawn.values()]);
				const missing = want.filter(
					(b) => !this.drawn.has(b.key) && this.triangles.get(b.key) !== 0,
				);
				this.report(want.length < this.blocks.length, missing.length > 0);
				if (missing.length === 0) return;
				// A few at a time, then shown: the nearest are on the screen soonest.
				let shown = performance.now();
				for (const b of missing) {
					const block = await this.mesher!.block(b.key);
					if (run !== this.run) return;
					if (block) {
						this.drawn.set(b.key, block);
						this.triangles.set(b.key, block.triangles);
					} else this.triangles.set(b.key, 0);
					const now = performance.now();
					if (now - shown > 120) {
						shown = now;
						this.target()?.setTerrain?.([...this.drawn.values()]);
						this.report(want.length < this.blocks.length, true);
					}
					// The camera moved on meanwhile: choose again from where it is.
					if (this.focus !== eye) break;
					if (this.total() > this.budget) break;
				}
				this.target()?.setTerrain?.([...this.drawn.values()]);
				if (this.focus === eye) {
					this.report(want.length < this.blocks.length || this.total() > this.budget, false);
					return;
				}
			}
		} finally {
			if (run === this.run) this.meshing = false;
		}
	}

	private report(over: boolean, busy: boolean): void {
		this.tell({
			kind: "voxels",
			blocks: this.blocks.length,
			drawn: this.drawn.size,
			triangles: this.total(),
			overBudget: over,
			busy,
			rows: this.rows,
		});
	}
}
