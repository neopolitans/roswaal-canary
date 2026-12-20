/**
 * A place's Terrain into the 3D view: its grid asked of the host once for
 * each key the scene names it by, meshed in the terrain worker a node at a
 * time (`terrainWorker.ts`), nearest the camera first, and handed to the
 * view as they come. An edit elsewhere in the place keeps the scene's key,
 * so nothing is asked or meshed again.
 *
 * The whole place is drawn, coarser the farther it is (terrainLod.ts): the
 * voxels' own near the camera, then each level's ring about twice as far
 * as the one before, held to a triangle budget sized for the device. As the
 * camera moves on, the levels are chosen again; a node gives way to its
 * children, or they to it, only once they are all meshed (heldNodes), so
 * the ground never opens while they are.
 */

import {
	chooseNodes,
	heldNodes,
	LOD_LEVELS,
	type NodeInfo,
	nodeDistance,
	nodeKey,
	REACH_MOST,
	sameGround,
} from "../../core/terrainLod.js";
import {
	listLevels,
	packTerrainLook,
	type SceneTerrain,
	type TerrainBlock,
	type TerrainData,
	TerrainMesher,
	terrainLooks,
} from "../../core/terrainScene.js";
import { lowMemory, touchScreen } from "../../touch.js";
import { type ChunkFill, TerrainFill } from "./terrainFill.js";
import type { TerrainAnswer, TerrainJob } from "./terrainWorker.js";

/**
 * Triangles of terrain drawn at most: on a tablet or a device short of
 * memory, what an iPad's GPU draws in its several passes a frame (the sun's
 * cascades and the depth pass draw each one again) with room for the place;
 * on a desktop, more.
 */
export const TERRAIN_TRIANGLES_TOUCH = 400_000;
export const TERRAIN_TRIANGLES_DESKTOP = 1_500_000;
/** Terrain's draws at most, each a node, drawn again in each pass as the triangles are. */
export const TERRAIN_DRAWS_TOUCH = 128;
export const TERRAIN_DRAWS_DESKTOP = 320;
/** Bytes of meshes kept on the page, drawn or lately drawn, before the oldest not drawn are let go. */
export const TERRAIN_KEPT_TOUCH = 48e6;
export const TERRAIN_KEPT_DESKTOP = 192e6;

const small = () => touchScreen() || lowMemory();

export function terrainBudget(): number {
	return small() ? TERRAIN_TRIANGLES_TOUCH : TERRAIN_TRIANGLES_DESKTOP;
}

/** What the view is told of the terrain, for Properties. */
export interface TerrainState {
	kind: SceneTerrain["kind"];
	/** Chunks with a surface, and how many nodes, of any level, are drawn. */
	blocks: number;
	drawn: number;
	triangles: number;
	/** Whether some was left undrawn for the budget, even at the coarsest. */
	overBudget: boolean;
	/** Still meshing. */
	busy: boolean;
	/** Why it could not be drawn, where it could not. */
	failed?: string;
	/** The rows in MATERIALS its materials are drawn as, for their textures. */
	rows: number[];
}

/**
 * The view's side: nodes to draw, given whole each time; `swap` where they
 * draw the same ground as before at other levels only (sameGround).
 */
export interface TerrainTarget {
	setTerrain?(blocks: readonly TerrainBlock[], swap?: boolean): void;
	/** What terrain fills of the light grid's cells: see terrainFill.ts. */
	setTerrainFill?(fill: TerrainFill | null): void;
	terrainFillChanged?(): void;
}

/** Meshing on the page, a node a turn, where there is no worker. */
class PageMesher {
	private mesher: TerrainMesher | null = null;
	async grid(grid: Uint8Array, packed: Uint32Array) {
		this.mesher = new TerrainMesher(grid, packed);
		return {
			chunks: this.mesher.chunks,
			materials: this.mesher.materials(),
			levels: listLevels(this.mesher),
		};
	}
	async block(key: string): Promise<TerrainBlock | null> {
		// A turn of its own, so the page answers between blocks.
		await new Promise((wait) => setTimeout(wait, 0));
		return this.mesher?.mesh(key) ?? null;
	}
	async fill(chunks: number[]): Promise<ChunkFill[]> {
		await new Promise((wait) => setTimeout(wait, 0));
		const out: ChunkFill[] = [];
		for (let i = 0; i < chunks.length; i += 3)
			out.push(this.mesher?.fill(chunks[i], chunks[i + 1], chunks[i + 2]) ?? 0);
		return out;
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
	async fill(chunks: number[]): Promise<ChunkFill[]> {
		const a = await this.ask({ id: ++this.jobs, type: "fill", chunks });
		if ("failed" in a) throw new Error(a.failed);
		if (a.type !== "fill") throw new Error("the terrain worker answered out of turn");
		return a.fills;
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

/** How far the camera moves from where the nodes were chosen before they are chosen again, studs. */
export const TERRAIN_REFOCUS = 16;

/** How often, at most, what is drawn is given the view again while nodes are meshed, ms. */
const SHOW_EVERY = 120;

/**
 * Terrain for one view: told the scene's terrain (`show`) and where the
 * camera is (`look`), it keeps the view's nodes as they should be.
 */
export class TerrainLoader {
	private key: string | null = null;
	private run = 0;
	private mesher: Mesher | null = null;
	/** Each level's nodes, by key. */
	private levels: Map<string, NodeInfo>[] = [];
	/** Meshes kept, by key, most lately used last; null for a node with no surface. */
	private readonly meshes = new Map<string, TerrainBlock | null>();
	private kept = 0;
	/** Triangles of each node meshed, kept once its mesh is let go, for choosing again. */
	private readonly triangles = new Map<string, number>();
	/** The nodes chosen for the camera where it is, and those given the view. */
	private chosen: NodeInfo[] = [];
	private shown = new Set<string>();
	private over = false;
	/** The last choice's eye and reach (chooseNodes): see rings. */
	private choice: { eye: number[]; reach: number } | null = null;
	private focus: number[] | null = null;
	private meshing = false;
	private state: TerrainState | null = null;
	private rows: number[] = [];
	/** What the grid fills of the light grid's cells, given the view once the grid is read. */
	private fillCells: TerrainFill | null = null;
	private surfaceChunks = 0;

	constructor(
		private readonly target: () => TerrainTarget | null,
		private readonly fetch: (stamp: string) => Promise<TerrainData | null>,
		private readonly told: (state: TerrainState | null) => void,
		readonly budget = terrainBudget(),
		readonly draws = small() ? TERRAIN_DRAWS_TOUCH : TERRAIN_DRAWS_DESKTOP,
		readonly keep = small() ? TERRAIN_KEPT_TOUCH : TERRAIN_KEPT_DESKTOP,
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
				blocks: this.surfaceChunks,
				drawn: this.blocksShown().length,
				triangles: this.total(),
				overBudget: false,
				busy: false,
				rows: this.rows,
				failed: String(err instanceof Error ? err.message : err),
			});
		});
	}

	/** The camera is at `eye`: the nodes are chosen again once it has moved far enough. */
	look(eye: readonly number[]): void {
		if (!this.focus || this.levels.length === 0) return;
		const f = this.focus;
		if (Math.hypot(eye[0] - f[0], eye[1] - f[1], eye[2] - f[2]) < TERRAIN_REFOCUS) return;
		this.focus = [...eye];
		if (!this.meshing) void this.fill(this.run);
	}

	/** Everything let go: the view's nodes too. */
	stop(): void {
		this.run++;
		this.mesher?.stop();
		this.mesher = null;
		this.levels = [];
		this.meshes.clear();
		this.kept = 0;
		this.triangles.clear();
		this.chosen = [];
		this.shown = new Set();
		this.over = false;
		this.choice = null;
		this.focus = null;
		this.meshing = false;
		this.key = null;
		this.surfaceChunks = 0;
		this.fillCells = null;
		this.target()?.setTerrain?.([]);
		this.target()?.setTerrainFill?.(null);
	}

	/** The view's nodes given again: a new view, or one that was given none. */
	reshow(): void {
		const view = this.target();
		view?.setTerrain?.(this.blocksShown());
		view?.setTerrainFill?.(this.fillCells);
	}

	private blocksShown(): TerrainBlock[] {
		const out: TerrainBlock[] = [];
		for (const key of this.shown) {
			const b = this.meshes.get(key);
			if (b) out.push(b);
		}
		return out;
	}

	private total(): number {
		let t = 0;
		for (const key of this.shown) t += this.triangles.get(key) ?? 0;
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

	/**
	 * Where the levels were last chosen from and how far each level's ring
	 * reached (in its nodes' sides): for another surface drawn in rings of
	 * its own (water), to choose with the same reach as its most
	 * (`chooseNodes(its levels, eye, its budget, its known, reach)`), so
	 * its rings fall where the ground's do. Null before the first choice.
	 */
	rings(): { eye: readonly number[]; reach: number } | null {
		return this.choice;
	}

	/** The nodes drawn now, by level: for the tests and the numbers. */
	shownKeys(): string[] {
		return [...this.shown];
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
		this.levels = listed.levels.map((list, level) => {
			const nodes = new Map<string, NodeInfo>();
			for (let i = 0; i < list.length; i += 4) {
				const at: [number, number, number] = [list[i], list[i + 1], list[i + 2]];
				const key = nodeKey(level, ...at);
				nodes.set(key, { key, level, at, chunks: list[i + 3] });
			}
			return nodes;
		});
		this.surfaceChunks = this.levels[0]?.size ?? 0;
		// Its voxels in the light grid's paths to lights, asked for as the window reaches them.
		const mesher = this.mesher;
		const cells: TerrainFill = new TerrainFill(
			(chunks) => {
				void mesher.fill(chunks).then(
					(fills) => {
						if (run === this.run) cells.put(chunks, fills);
					},
					() => undefined,
				);
			},
			() => {
				if (run === this.run) this.target()?.terrainFillChanged?.();
			},
		);
		this.fillCells = cells;
		this.target()?.setTerrainFill?.(cells);
		this.focus = [...eye];
		await this.fill(run);
	}

	/** A node's mesh kept, the oldest not drawn nor chosen let go past the bytes kept. */
	private store(key: string, block: TerrainBlock | null): void {
		this.meshes.set(key, block);
		this.triangles.set(key, block?.triangles ?? 0);
		if (!block) return;
		this.kept += block.vertices.byteLength + block.blend.byteLength + block.indices.byteLength;
		if (this.kept <= this.keep) return;
		const wanted = new Set(this.chosen.map((n) => n.key));
		for (const [k, b] of this.meshes) {
			if (this.kept <= this.keep) break;
			if (!b || this.shown.has(k) || wanted.has(k)) continue;
			this.meshes.delete(k);
			this.kept -= b.vertices.byteLength + b.blend.byteLength + b.indices.byteLength;
		}
	}

	/** What is drawn, as heldNodes has it for the nodes chosen and those meshed: given the view where it changed. */
	private showNow(): void {
		const next = heldNodes(
			this.chosen.map((n) => n.key),
			this.shown,
			(k) => this.meshes.has(k),
		);
		// Only those with a surface are drawn; those with none stand ready all the same.
		if (next.size === this.shown.size && [...next].every((k) => this.shown.has(k))) return;
		const swap = sameGround(this.shown, next);
		this.shown = next;
		// Most lately used last: drawn ones are the last let go.
		for (const k of next) {
			const b = this.meshes.get(k);
			if (b === undefined) continue;
			this.meshes.delete(k);
			this.meshes.set(k, b);
		}
		this.target()?.setTerrain?.(this.blocksShown(), swap);
	}

	/** The nodes for the camera where it is: the nearest missing meshed, then drawn in place of what stood for them. */
	private async fill(run: number): Promise<void> {
		if (this.meshing) return;
		this.meshing = true;
		try {
			for (let round = 0; round < 64; round++) {
				const eye = this.focus;
				if (!eye || run !== this.run) return;
				const pick = chooseNodes(
					this.levels,
					eye,
					this.budget,
					this.triangles,
					REACH_MOST,
					this.draws,
				);
				this.chosen = pick.nodes;
				this.over = pick.over;
				this.choice = { eye: [...eye], reach: pick.reach };
				this.showNow();
				const missing = pick.nodes
					.filter((n) => !this.meshes.has(n.key))
					.map((n) => ({ n, d: nodeDistance(n, eye) }))
					.sort((a, b) => a.d - b.d || b.n.level - a.n.level)
					.map((x) => x.n);
				this.report(missing.length > 0);
				if (missing.length === 0) return;
				let shown = performance.now();
				let meshed = 0;
				for (const n of missing) {
					const block = await this.mesher!.block(n.key);
					if (run !== this.run) return;
					this.store(n.key, block);
					meshed++;
					const now = performance.now();
					if (now - shown > SHOW_EVERY) {
						shown = now;
						this.showNow();
						this.report(true);
					}
					// The camera moved on meanwhile: choose again from where it is.
					if (this.focus !== eye) break;
					// The guesses so far were well off: choose again with what is known.
					if (meshed >= 16 && meshed === missing.length >> 1) break;
				}
				this.showNow();
			}
		} finally {
			if (run === this.run) this.meshing = false;
		}
	}

	private report(busy: boolean): void {
		this.tell({
			kind: "voxels",
			blocks: this.surfaceChunks,
			drawn: this.blocksShown().length,
			triangles: this.total(),
			overBudget: this.over,
			busy,
			rows: this.rows,
		});
	}
}

/** The levels of detail drawn, for the tests: how many there are. */
export const TERRAIN_LEVELS = LOD_LEVELS;
