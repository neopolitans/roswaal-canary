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
 * the ground never opens while they are. The water is drawn the same way,
 * within its own budget, its rings no wider than the ground's.
 */

import { hexOfRgb } from "../../../../app/colourMath.js";
import { readPreferences } from "../../../../app/preferences.js";
import type { GrassLook } from "../../core/terrainGrass.js";
import {
	chooseNodes,
	heldNodes,
	LOD_LEVELS,
	type NodeInfo,
	nodeDistance,
	nodeKey,
	nodeStuds,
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
import {
	coarserSides,
	stitchWater,
	type WaterBlock,
	type WaterLook,
	WaterMesher,
} from "../../core/terrainWater.js";
import { type WaterMap, waterMap, waterMapBytes } from "../../core/waterMap.js";
import { lowMemory, touchScreen } from "../../touch.js";
import { DrawnLand } from "./drawnLand.js";
import { type Box, boxesTogether } from "./fitBox.js";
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

/**
 * Terrain's detail at a quality level. To Level 21 it is as it was. Levels
 * 22 to 25, Roswaal's own, draw each finer level farther out (`reach`, in a
 * node's sides; see chooseNodes) and allow as many times the triangles,
 * draws and kept meshes (`scale`): a lake bed seen from above it was drawn
 * coarse enough to show its facets through the water on an M2 iPad at Level
 * 25, until the camera came down near it (rc.19, 22 Dec 2026).
 */
export function terrainAtLevel(level: number): { reach: number; scale: number } {
	const past = Math.max(0, Math.min(4, Math.round(level) - 21));
	return { reach: REACH_MOST + 0.25 * past, scale: 1 + 0.375 * past };
}

/** Triangles of water drawn at most, apart from the ground's: blended, each costs more. */
export const WATER_TRIANGLES_TOUCH = 150_000;
export const WATER_TRIANGLES_DESKTOP = 600_000;

export function waterTriangles(): number {
	return small() ? WATER_TRIANGLES_TOUCH : WATER_TRIANGLES_DESKTOP;
}
/** The water's draws at most, each a node, apart from the ground's. */
export const WATER_DRAWS_TOUCH = 96;
export const WATER_DRAWS_DESKTOP = 256;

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
	/**
	 * Its water: the chunks it shows in, how many nodes of any level are
	 * drawn, and their triangles; none with no water.
	 */
	water?: { blocks: number; drawn: number; triangles: number; overBudget: boolean };
	/**
	 * Its grass, where Decoration is on: how many tufts are drawn and how far
	 * they reach, or off where the Quality level draws none.
	 */
	grass?: { tufts: number; reach: number } | "off";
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
	/** The water's blocks, as setTerrain's (see terrainWater.ts). */
	setWater?(blocks: readonly WaterBlock[]): void;
	/** Where the grid's water is, voxel by voxel, for whether the eye is in it (see waterMap.ts); null with none. */
	setWaterMap?(map: WaterMap | null): void;
	/** Terrain's water properties, or none with no Terrain. */
	setWaterLook?(look: WaterLook | null): void;
	/**
	 * Terrain's grass (terrainGrass.ts), or none with no Terrain; GlobalWind,
	 * and whether the preview sways the grass with it.
	 */
	setGrass?(look: GrassLook | null, wind: [number, number, number], preview: boolean): void;
	/** How many tufts of grass were drawn last, and how far from the camera they reach; null for none. */
	grassShown?(): { tufts: number; reach: number } | null;
}

/** Meshing on the page, a node a turn, where there is no worker. */
class PageMesher {
	private mesher: TerrainMesher | null = null;
	async grid(grid: Uint8Array, packed: Uint32Array) {
		this.mesher = new TerrainMesher(grid, packed);
		const { source, cache, pyramid } = this.mesher;
		this.water = new WaterMesher(source, cache, pyramid);
		return {
			chunks: this.mesher.chunks,
			materials: this.mesher.materials(),
			levels: listLevels(this.mesher),
			water: this.water.list(),
			waterMap: waterMap(source, this.water.states),
		};
	}
	private water: WaterMesher | null = null;
	async waterBlock(key: string): Promise<WaterBlock | null> {
		await new Promise((wait) => setTimeout(wait, 0));
		return this.water?.mesh(key) ?? null;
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
	async held(): Promise<number> {
		return (this.mesher?.bytes ?? 0) + (this.water?.pyramidBytes ?? 0);
	}
	stop() {
		this.mesher = null;
		this.water = null;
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
	async waterBlock(key: string): Promise<WaterBlock | null> {
		const a = await this.ask({ id: ++this.jobs, type: "water", key });
		if ("failed" in a) throw new Error(a.failed);
		if (a.type !== "water") throw new Error("the terrain worker answered out of turn");
		return a.water;
	}
	async fill(chunks: number[]): Promise<ChunkFill[]> {
		const a = await this.ask({ id: ++this.jobs, type: "fill", chunks });
		if ("failed" in a) throw new Error(a.failed);
		if (a.type !== "fill") throw new Error("the terrain worker answered out of turn");
		return a.fills;
	}
	/** The bytes the worker holds, once it is free to say. */
	async held(): Promise<number> {
		const a = await this.ask({ id: ++this.jobs, type: "held" });
		return "bytes" in a ? a.bytes : 0;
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

/**
 * Whether the "Preview GlobalWind" preference is on: grass sways with the
 * wind only then, as Studio's editor shows it still. Off where the
 * preferences have no such setting.
 */
function previewGlobalWind(): boolean {
	return (readPreferences() as { previewGlobalWind?: boolean }).previewGlobalWind ?? false;
}

/** How far the camera moves from where the nodes were chosen before they are chosen again, studs. */
export const TERRAIN_REFOCUS = 16;

/** How often, at most, what is drawn is given the view again while nodes are meshed, ms. */
const SHOW_EVERY = 120;

/** Each level's nodes, by key, from the worker's lists: x, y, z and chunks, four numbers a node. */
function nodeLevels(lists: readonly Int32Array[]): Map<string, NodeInfo>[] {
	return lists.map((list, level) => {
		const nodes = new Map<string, NodeInfo>();
		for (let i = 0; i < list.length; i += 4) {
			const at: [number, number, number] = [list[i], list[i + 1], list[i + 2]];
			const key = nodeKey(level, ...at);
			nodes.set(key, { key, level, at, chunks: list[i + 3] });
		}
		return nodes;
	});
}

/** What the loader holds of terrain's water: its nodes as the ground's, and what is drawn of them. */
interface WaterNodes {
	/** Each level's nodes, by key. */
	levels: Map<string, NodeInfo>[];
	/** Where it is, voxel by voxel: the grid's, whatever is drawn. */
	map: WaterMap | null;
	/** Meshes kept, by key, most lately used last; null for a node with no surface. */
	meshes: Map<string, WaterBlock | null>;
	kept: number;
	/** Triangles of each node meshed, kept once its mesh is let go. */
	triangles: Map<string, number>;
	chosen: NodeInfo[];
	shown: Set<string>;
	/** Each node drawn, stitched to its sides' (stitchWater), and from what. */
	stitched: Map<string, { sides: string; from: WaterBlock; block: WaterBlock }>;
	/** What the view was given last. */
	given: WaterBlock[];
	over: boolean;
	meshing: boolean;
}

const emptyWater = (): WaterNodes => ({
	levels: [],
	map: null,
	meshes: new Map(),
	kept: 0,
	triangles: new Map(),
	chosen: [],
	shown: new Set(),
	stitched: new Map(),
	given: [],
	over: false,
	meshing: false,
});

/**
 * Terrain for one view: told the scene's terrain (`show`) and where the
 * camera is (`look`), it keeps the view's nodes as they should be.
 */
export class TerrainLoader {
	/** What is drawn of it, for a ray to be asked of. */
	readonly land = new DrawnLand();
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
	/** The quality level's detail (terrainAtLevel): how far each level reaches, and the budgets' scale. */
	private detail = terrainAtLevel(21);

	constructor(
		private readonly target: () => TerrainTarget | null,
		private readonly fetch: (stamp: string) => Promise<TerrainData | null>,
		private readonly told: (state: TerrainState | null) => void,
		readonly budget = terrainBudget(),
		readonly draws = small() ? TERRAIN_DRAWS_TOUCH : TERRAIN_DRAWS_DESKTOP,
		readonly keep = small() ? TERRAIN_KEPT_TOUCH : TERRAIN_KEPT_DESKTOP,
		readonly waterBudget: number = waterTriangles(),
		readonly waterDraws = small() ? WATER_DRAWS_TOUCH : WATER_DRAWS_DESKTOP,
	) {}

	/** The colour of its water, as text; null where it has none. */
	get waterColour(): string | null {
		const { waterLook: look } = this;
		return look && this.land.hasWater ? hexOfRgb(look.colour.map((v) => v * 255)) : null;
	}

	/** The scene's terrain now, from the place at `stamp`; `eye` where the camera is. */
	show(terrain: SceneTerrain | undefined, stamp: string | undefined, eye: readonly number[]): void {
		// The water's look as the scene has it: its colour and waves change with no meshing.
		const look = terrain?.water ?? null;
		if (JSON.stringify(look) !== JSON.stringify(this.waterLook)) {
			this.waterLook = look;
			this.target()?.setWaterLook?.(look);
		}
		this.grassNow(terrain);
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
		this.grassCheck();
		if (!this.focus || this.levels.length === 0) return;
		const f = this.focus;
		if (Math.hypot(eye[0] - f[0], eye[1] - f[1], eye[2] - f[2]) < TERRAIN_REFOCUS) return;
		this.focus = [...eye];
		if (!this.meshing) void this.fill(this.run);
		if (this.water.levels.length > 0) void this.fillWater(this.run);
	}

	/** A quality level's detail: chosen again, finer or coarser, where it changed. */
	setDetail(detail: { reach: number; scale: number }): void {
		if (detail.reach === this.detail.reach && detail.scale === this.detail.scale) return;
		this.detail = detail;
		if (!this.focus || this.levels.length === 0) return;
		if (!this.meshing) void this.fill(this.run);
		if (this.water.levels.length > 0) void this.fillWater(this.run);
	}

	/** Everything let go: the view's nodes too. */
	/**
	 * The bytes held for it, here and by its mesher: the meshes kept, counted
	 * as they come and go, and what the mesher last said, asked again each
	 * time for the next.
	 */
	held(): number {
		const { mesher } = this;
		if (mesher && !this.asking) {
			this.asking = true;
			void mesher.held().then((bytes) => {
				this.asking = false;
				if (this.mesher === mesher) this.mesherHolds = bytes;
			});
		}
		const water = this.water.kept + waterMapBytes(this.water.map);
		return this.kept + water + (mesher ? this.mesherHolds : 0);
	}
	private asking = false;
	/** What the mesher said it holds. */
	private mesherHolds = 0;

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
		this.water = emptyWater();
		this.target()?.setTerrain?.([]);
		this.target()?.setTerrainFill?.(null);
		this.target()?.setWater?.([]);
		this.target()?.setWaterMap?.(null);
		this.land.setGround([]);
		this.land.setWater([]);
	}

	/** Everything taken out of `view` and kept here, for `reshow`: something is shown without it. */
	hideFrom(view: TerrainTarget): void {
		view.setTerrain?.([]);
		view.setTerrainFill?.(null);
		view.setWater?.([]);
		view.setWaterMap?.(null);
		view.setGrass?.(null, [0, 0, 0], false);
	}

	/** The view's nodes given again: a new view, or one that was given none. */
	reshow(): void {
		const view = this.target();
		view?.setTerrain?.(this.blocksShown());
		view?.setTerrainFill?.(this.fillCells);
		view?.setWaterLook?.(this.waterLook);
		view?.setWaterMap?.(this.water.map);
		if (this.grass) view?.setGrass?.(this.grass.look, this.grass.wind, this.grass.preview);
		view?.setWater?.(this.water.given);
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
		const water = this.water;
		if (state && water.levels.length > 0) {
			let triangles = 0;
			for (const b of water.given) triangles += b.triangles;
			state = {
				...state,
				water: {
					blocks: water.levels[0]?.size ?? 0,
					drawn: water.given.length,
					triangles,
					overBudget: water.over,
				},
			};
		}
		if (state && this.grass?.look?.on) {
			const shown = this.target()?.grassShown?.();
			state = { ...state, grass: shown ?? "off" };
		}
		// Chosen again as the camera moves, to the same nodes most often: the page is not drawn again for that.
		const same = JSON.stringify(state) === JSON.stringify(this.state);
		this.state = state;
		if (!same) this.told(state);
	}

	/** Terrain's grass as the view was last given it. */
	private grass: {
		look: GrassLook | null;
		wind: [number, number, number];
		preview: boolean;
		checked: number;
		shown: string;
	} | null = null;

	/** The scene's grass and wind given the view where they changed, with the preview as the preferences have it. */
	private grassNow(terrain: SceneTerrain | undefined): void {
		const look = terrain?.grass ?? null;
		const wind = terrain?.wind ?? [0, 0, 0];
		const preview = previewGlobalWind();
		const had = this.grass;
		if (
			had &&
			JSON.stringify(had.look) === JSON.stringify(look) &&
			had.wind.join() === wind.join() &&
			had.preview === preview
		)
			return;
		this.grass = { look, wind, preview, checked: Date.now(), shown: had?.shown ?? "" };
		this.target()?.setGrass?.(look, wind, preview);
	}

	/**
	 * Once a second: the preview read again from the preferences, and the
	 * grass drawn told to Properties where it changed by a tenth or more.
	 */
	private grassCheck(): void {
		const g = this.grass;
		if (!g?.look?.on) return;
		const now = Date.now();
		if (now - g.checked < 1000) return;
		g.checked = now;
		const preview = previewGlobalWind();
		if (preview !== g.preview) {
			g.preview = preview;
			this.target()?.setGrass?.(g.look, g.wind, preview);
		}
		const shown = this.target()?.grassShown?.() ?? null;
		const key = shown ? `${Math.round(Math.log2(shown.tufts + 1) * 8)},${shown.reach}` : "off";
		if (key === g.shown) return;
		g.shown = key;
		if (this.state) this.tell({ ...this.state });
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

	/** The box round every block with ground or water in it; null before the terrain is read, or with none. */
	bounds(): Box | null {
		let box: Box | null = null;
		for (const levels of [this.levels, this.water.levels])
			for (const { level, at } of levels[0]?.values() ?? []) {
				const side = nodeStuds(level);
				const own = { low: at.map((v) => v * side), high: at.map((v) => (v + 1) * side) };
				box = box ? boxesTogether(box, own) : own;
			}
		return box;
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
		this.levels = nodeLevels(listed.levels);
		this.surfaceChunks = this.levels[0]?.size ?? 0;
		this.water.levels = nodeLevels(listed.water ?? []);
		this.water.map = listed.waterMap;
		this.target()?.setWaterMap?.(listed.waterMap);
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
		await this.fillWater(run);
	}

	/** Terrain's water, drawn in levels of detail as the ground is: see fillWater. */
	private water: WaterNodes = emptyWater();
	private waterLook: WaterLook | null = null;

	/**
	 * The water's nodes for the camera where it is: chosen as the ground's
	 * are (chooseNodes), within the water's own budget and draws, its rings
	 * reaching no farther than the ground's (rings), so the two change level
	 * at about the same places; the nearest missing meshed, then drawn in
	 * place of what stood for them (heldNodes), each one's sides stitched to
	 * any coarser node beside it (stitchWater).
	 */
	private async fillWater(run: number): Promise<void> {
		const water = this.water;
		if (water.meshing || water.levels.length === 0) return;
		water.meshing = true;
		try {
			for (let round = 0; round < 64; round++) {
				const eye = this.focus;
				const mesher = this.mesher;
				if (!eye || run !== this.run || !mesher) return;
				const pick = chooseNodes(
					water.levels,
					eye,
					this.waterBudget * this.detail.scale,
					water.triangles,
					this.choice?.reach ?? this.detail.reach,
					Math.round(this.waterDraws * this.detail.scale),
				);
				water.chosen = pick.nodes;
				water.over = pick.over;
				this.showWater();
				const missing = pick.nodes
					.filter((n) => !water.meshes.has(n.key))
					.map((n) => ({ n, d: nodeDistance(n, eye) }))
					.sort((a, b) => a.d - b.d || b.n.level - a.n.level)
					.map((x) => x.n);
				if (missing.length === 0) {
					if (this.state) this.tell({ ...this.state });
					return;
				}
				let shown = performance.now();
				let meshed = 0;
				for (const n of missing) {
					const block = await mesher.waterBlock(n.key).catch((err: unknown) => {
						// Stopped with its place: another run has taken over, or none.
						if (run !== this.run) return null;
						throw err;
					});
					if (run !== this.run) return;
					this.storeWater(n.key, block);
					meshed++;
					const now = performance.now();
					if (now - shown > SHOW_EVERY) {
						shown = now;
						this.showWater();
					}
					if (this.focus !== eye) break;
					if (meshed >= 16 && meshed === missing.length >> 1) break;
				}
				this.showWater();
			}
		} finally {
			if (run === this.run) water.meshing = false;
		}
	}

	/** A water node's mesh kept, the oldest not drawn nor chosen let go past half the bytes the ground keeps. */
	private storeWater(key: string, block: WaterBlock | null): void {
		const water = this.water;
		water.meshes.set(key, block);
		water.triangles.set(key, block?.triangles ?? 0);
		if (!block) return;
		const size = (b: WaterBlock) => b.vertices.byteLength + b.indices.byteLength;
		water.kept += size(block);
		if (water.kept <= (this.keep * this.detail.scale) / 2) return;
		const wanted = new Set(water.chosen.map((n) => n.key));
		for (const [k, b] of water.meshes) {
			if (water.kept <= (this.keep * this.detail.scale) / 2) break;
			if (!b || water.shown.has(k) || wanted.has(k)) continue;
			water.meshes.delete(k);
			water.kept -= size(b);
		}
	}

	/** The water drawn now (heldNodes), its sides stitched: given the view where it changed. */
	private showWater(): void {
		const water = this.water;
		const next = heldNodes(
			water.chosen.map((n) => n.key),
			water.shown,
			(k) => water.meshes.has(k),
		);
		water.shown = next;
		// The nodes drawn with a surface: those beside a node are stitched to it.
		const drawn = new Set<string>();
		for (const k of next) if (water.meshes.get(k)) drawn.add(k);
		const given: WaterBlock[] = [];
		const stitched = new Map<string, { sides: string; from: WaterBlock; block: WaterBlock }>();
		for (const key of drawn) {
			const from = water.meshes.get(key)!;
			// Most lately used last: drawn ones are the last let go.
			water.meshes.delete(key);
			water.meshes.set(key, from);
			const sides = coarserSides(key, drawn);
			const sig = sides.join();
			const had = water.stitched.get(key);
			let block: WaterBlock;
			if (had && had.from === from && had.sides === sig) block = had.block;
			else {
				const indices = stitchWater(from, sides);
				block =
					indices === from.indices ? from : { ...from, indices, triangles: indices.length / 3 };
			}
			stitched.set(key, { sides: sig, from, block });
			given.push(block);
		}
		water.stitched = stitched;
		const same = given.length === water.given.length && given.every((b, i) => b === water.given[i]);
		if (same) return;
		water.given = given;
		this.target()?.setWater?.(given);
		this.land.setWater(given);
		if (this.state) this.tell({ ...this.state });
	}

	/** A node's mesh kept, the oldest not drawn nor chosen let go past the bytes kept. */
	private store(key: string, block: TerrainBlock | null): void {
		this.meshes.set(key, block);
		this.triangles.set(key, block?.triangles ?? 0);
		if (!block) return;
		this.kept += block.vertices.byteLength + block.blend.byteLength + block.indices.byteLength;
		if (this.kept <= this.keep * this.detail.scale) return;
		const wanted = new Set(this.chosen.map((n) => n.key));
		for (const [k, b] of this.meshes) {
			if (this.kept <= this.keep * this.detail.scale) break;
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
		const swap = sameGround(this.shown, next, (k) => this.meshes.get(k) === null);
		const before = new Set(this.blocksShown());
		this.shown = next;
		// Most lately used last: drawn ones are the last let go.
		for (const k of next) {
			const b = this.meshes.get(k);
			if (b === undefined) continue;
			this.meshes.delete(k);
			this.meshes.set(k, b);
		}
		const shown = this.blocksShown();
		// Only nodes with nothing in them came or went, as they do under a sea's bed: nothing to draw anew.
		if (before.size > 0 && shown.length === before.size && shown.every((b) => before.has(b)))
			return;
		this.target()?.setTerrain?.(shown, swap);
		this.land.setGround(shown);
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
					this.budget * this.detail.scale,
					this.triangles,
					this.detail.reach,
					Math.round(this.draws * this.detail.scale),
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
