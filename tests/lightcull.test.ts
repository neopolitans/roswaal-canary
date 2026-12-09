/**
 * The culling step, made faster with its output unchanged (1.1.0, Dec 2026):
 * each chunk tested once (testChunks), groups of chunks first, and no list
 * made a light-against-chunk test. The runs it leaves each draw, its groups'
 * runs (grid-only, no light, the rest), the parts' lit marks and the light
 * tests it spends a frame are compared with cull as it was at
 * 1.1.0-canary.303, kept here as it was, frame after frame, on a large
 * place (about 10,000 parts, 522 lights, a 2048-stud baseplate's
 * SurfaceLight) and on random ones, the camera, the lights and the
 * switches changing between frames.
 */

import { describe, expect, it } from "vitest";
import {
	boxHidden,
	boxInView,
	type Chunk,
	chunkRows,
	type DepthImage,
	depthFits,
	EyeTrack,
	occlusionTests,
	rowRuns,
	sameView,
	sidePlanes,
	visibleRuns,
	WEBGL2_RUN_GAP,
} from "../src/extensions/placeEditor/app/viewport/culling.js";
import { lookAt, multiply, perspective } from "../src/extensions/placeEditor/app/viewport/math.js";
import {
	FEATURE_BIT,
	featureBits,
	featureOn,
	passesOf,
} from "../src/extensions/placeEditor/app/viewport/renderFeatures.js";
import {
	boundsExtent,
	boundsReach,
	boxBeyond,
	DEFAULT_RENDER,
	FOV,
	fingerprint,
	GridFillPlan,
	LIGHT_BOUNDS_STRIDE,
	LIGHT_GRID_CELLS,
	lightBounds,
	lightGridCascades,
	lightsOfKinds,
} from "../src/extensions/placeEditor/app/viewport/view.js";
import {
	CHUNK_OUT_OF_VIEW,
	CHUNK_SHOWN,
	testChunks,
	WebGpuView,
} from "../src/extensions/placeEditor/app/viewport/webgpu.js";
import { LIGHT_STRIDE, SCENE_STRIDE } from "../src/extensions/placeEditor/core/scene.js";

// -- cull as it was at 1.1.0-canary.303, kept as it was ----------------------------------

const OLD_LIT_TESTS_A_FRAME = 400_000;
const OLD_LIGHTS_SETTLE_MS = 400;
const OLD_DARK_BITS =
	FEATURE_BIT.pointLights |
	FEATURE_BIT.spotLights |
	FEATURE_BIT.surfaceLights |
	FEATURE_BIT.lightHighlights |
	FEATURE_BIT.halfLamps;
const OLD_NO_RUNS: number[] = [];

function oldAddRun(runs: number[], first: number, count: number): void {
	const n = runs.length;
	if (n > 0 && runs[n - 2] + runs[n - 1] === first) runs[n - 1] += count;
	else runs.push(first, count);
}

function oldBoxHolds(
	box: { min: readonly number[]; max: readonly number[] },
	min: readonly number[],
	max: readonly number[],
): boolean {
	return (
		min[0] >= box.min[0] &&
		min[1] >= box.min[1] &&
		min[2] >= box.min[2] &&
		max[0] <= box.max[0] &&
		max[1] <= box.max[1] &&
		max[2] <= box.max[2]
	);
}

function oldBoundsReach(
	bounds: Float32Array,
	k: number,
	min: ArrayLike<number>,
	max: ArrayLike<number>,
	spread: number,
): boolean {
	const b = k * LIGHT_BOUNDS_STRIDE;
	if (bounds[b + 15] === 0) {
		const r = bounds[b + 3] + spread;
		let d = 0;
		for (let a = 0; a < 3; a++) {
			const v = bounds[b + a];
			const out = v < min[a] ? min[a] - v : v > max[a] ? v - max[a] : 0;
			d += out * out;
		}
		return d <= r * r;
	}
	const dx = (min[0] + max[0]) / 2 - bounds[b];
	const dy = (min[1] + max[1]) / 2 - bounds[b + 1];
	const dz = (min[2] + max[2]) / 2 - bounds[b + 2];
	const ex = (max[0] - min[0]) / 2;
	const ey = (max[1] - min[1]) / 2;
	const ez = (max[2] - min[2]) / 2;
	const d = [dx, dy, dz];
	const e = [ex, ey, ez];
	for (let w = 0; w < 3; w++)
		if (Math.abs(d[w]) > e[w] + boundsExtent(bounds, k, w) + spread) return false;
	for (let i = 0; i < 3; i++) {
		const ax = b + 6 + i * 3;
		const along = dx * bounds[ax] + dy * bounds[ax + 1] + dz * bounds[ax + 2];
		const r =
			ex * Math.abs(bounds[ax]) + ey * Math.abs(bounds[ax + 1]) + ez * Math.abs(bounds[ax + 2]);
		if (Math.abs(along) > bounds[b + 3 + i] + r + spread) return false;
	}
	return true;
}

// biome-ignore lint/suspicious/noExplicitAny: the view's private state, as cull reads it.
type View = any;
type Cam = { eye: number[]; at: number[]; near: number; far: number; fovY?: number };

function oldChunksLit(this: View, chunks: readonly Chunk[], key: number): Uint8Array | null {
	const kept = this.chunksLitKept.get(chunks);
	if (kept && kept.key === key) return kept.lit;
	const spheres = this.lightSpheres;
	if (!spheres) return null;
	const n = spheres.length / LIGHT_BOUNDS_STRIDE;
	if (this.litBudget < chunks.length * n) return null;
	this.litBudget -= chunks.length * n;
	const cell = this.gridCell;
	const spread =
		cell === null ? 0 : cell * 2 ** (lightGridCascades(cell, this.gridFar) - 1) * 2 + cell;
	const lit = new Uint8Array(chunks.length);
	for (let i = 0; i < chunks.length; i++) {
		const { min, max } = chunks[i];
		for (let k = 0; k < n; k++) {
			if (oldBoundsReach(spheres, k, min, max, spread)) {
				lit[i] = 1;
				break;
			}
		}
	}
	this.chunksLitKept.set(chunks, { key, lit });
	return lit;
}

function oldJoinRuns(
	this: View,
	draw: { chunks?: Chunk[] },
	shown: (chunk: Chunk) => boolean,
	outOfView: (min: readonly number[], max: readonly number[]) => boolean,
	darkKey: number | null,
): number[] {
	const chunks = draw.chunks ?? [];
	const every = this.gridOnlyAll || this.gridOnlyForced;
	const box = every ? null : this.gridOnlyBox;
	const lit = darkKey !== null ? this.chunksLit(chunks, darkKey) : null;
	let kept = this.splitKept.get(draw);
	if (!kept) this.splitKept.set(draw, (kept = { all: [], grid: [], dark: [], rest: [] }));
	const lists = kept;
	lists.all.length = 0;
	lists.grid.length = 0;
	lists.dark.length = 0;
	lists.rest.length = 0;
	const split = !!box || !!lit;
	const last: Record<string, number> = { all: -1, grid: -1, dark: -1, rest: -1 };
	let hard = -1;
	let any = -1;
	const add = (runs: number[], after: number, brk: number, c: Chunk) => {
		const n = runs.length;
		if (after >= 0 && brk <= after && c.first - (runs[n - 2] + runs[n - 1]) <= WEBGL2_RUN_GAP)
			runs[n - 1] = c.first + c.count - runs[n - 2];
		else oldAddRun(runs, c.first, c.count);
	};
	for (let i = 0; i < chunks.length; i++) {
		const c = chunks[i];
		if (!shown(c)) {
			if (!outOfView(c.min, c.max)) {
				hard = i;
				any = i;
			}
			continue;
		}
		add(lists.all, last.all, hard, c);
		last.all = i;
		if (split) {
			const group: "grid" | "dark" | "rest" =
				lit && lit[i] === 0
					? "dark"
					: every || (box && oldBoxHolds(box, c.min, c.max))
						? "grid"
						: "rest";
			add(lists[group], last[group], any, c);
			last[group] = i;
		}
		any = i;
	}
	if (split) {
		this.runsGrid.set(draw, lists.grid);
		this.runsDark.set(draw, lists.dark);
		this.runsRest.set(draw, lists.rest);
	} else if (this.gridOnlyForced) {
		this.runsGrid.set(draw, lists.all);
		this.runsRest.set(draw, OLD_NO_RUNS);
	} else this.runsRest.set(draw, lists.all);
	return lists.all;
}

function oldCull(
	this: View,
	camera: Cam,
	draws: readonly { chunks?: Chunk[]; count: number; indexCount: number }[],
): void {
	this.runs.clear();
	this.runsGrid.clear();
	this.runsDark.clear();
	this.runsRest.clear();
	this.litBudget = OLD_LIT_TESTS_A_FRAME;
	this.gridOnlyForced =
		!this.gridOnlyAll &&
		this.gridOnlyBox !== null &&
		featureOn(this.render.features, "gridOnlyTest");
	this.eyeMoving = this.eyes.moved(camera.eye);
	const dark =
		(this.litBits() & OLD_DARK_BITS) !== 0 &&
		this.lightSpheres !== null &&
		performance.now() - this.lightsMovedAt > OLD_LIGHTS_SETTLE_MS;
	const darkKey = this.lightKey * 31 + (this.gridCell ?? 0);
	const passes = passesOf(this.render.features);
	const distance = this.quality.distance;
	if (!passes.frustum && !passes.occlusion && distance === null) {
		this.culled = null;
		this.occlusionStale = false;
		return;
	}
	const vp = multiply(
		perspective(camera.fovY ?? FOV, this.width / this.height, camera.near, camera.far, true, true),
		lookAt(camera.eye, camera.at),
	);
	const planes = sidePlanes(vp);
	this.occludable = passes.occlusion && draws.some((d) => d.chunks && occlusionTests(d.indexCount));
	const depth = this.occludable && depthFits(this.depthImage, camera.eye) ? this.depthImage : null;
	this.cullView = { vp, eye: [...camera.eye] };
	this.occlusionStale = this.occludable && !sameView(depth?.viewProj, vp);
	const seen = (min: readonly number[], max: readonly number[], occlude = true) =>
		(distance === null || !boxBeyond(camera.eye, min, max, distance)) &&
		(!passes.frustum || boxInView(planes, min, max)) &&
		!(occlude && depth && boxHidden(depth, min, max));
	const join = featureOn(this.render.features, "runsJoinedTest");
	const outOfView = (min: readonly number[], max: readonly number[]) =>
		passes.frustum &&
		(distance === null || !boxBeyond(camera.eye, min, max, distance)) &&
		!boxInView(planes, min, max);
	let drawn = 0;
	let of = 0;
	for (const draw of draws) {
		of += draw.count;
		if (!draw.chunks) {
			drawn += draw.count;
			continue;
		}
		const occlude = occlusionTests(draw.indexCount);
		if (join) {
			const runs = this.joinRuns(
				draw,
				(c: Chunk) => seen(c.min, c.max, occlude),
				outOfView,
				dark ? darkKey : null,
			);
			this.runs.set(draw, runs);
			for (let i = 1; i < runs.length; i += 2) drawn += runs[i];
			continue;
		}
		const every = this.gridOnlyAll || this.gridOnlyForced;
		const box = every ? null : this.gridOnlyBox;
		const lit = dark ? this.chunksLit(draw.chunks, darkKey) : null;
		let runs: number[];
		if (!box && !lit) {
			runs = visibleRuns(draw.chunks, (c) => seen(c.min, c.max, occlude));
			if (this.gridOnlyForced) {
				this.runsGrid.set(draw, runs);
				this.runsRest.set(draw, OLD_NO_RUNS);
			} else this.runsRest.set(draw, runs);
		} else {
			let kept = this.splitKept.get(draw);
			if (!kept) this.splitKept.set(draw, (kept = { all: [], grid: [], dark: [], rest: [] }));
			kept.all.length = 0;
			kept.grid.length = 0;
			kept.dark.length = 0;
			kept.rest.length = 0;
			const chunks = draw.chunks;
			for (let i = 0; i < chunks.length; i++) {
				const c = chunks[i];
				if (!seen(c.min, c.max, occlude)) continue;
				oldAddRun(kept.all, c.first, c.count);
				const group =
					lit && lit[i] === 0
						? kept.dark
						: every || (box && oldBoxHolds(box, c.min, c.max))
							? kept.grid
							: kept.rest;
				oldAddRun(group, c.first, c.count);
			}
			runs = kept.all;
			this.runsGrid.set(draw, kept.grid);
			this.runsDark.set(draw, kept.dark);
			this.runsRest.set(draw, kept.rest);
		}
		this.runs.set(draw, runs);
		for (let i = 1; i < runs.length; i += 2) drawn += runs[i];
	}
	this.sortClear(camera.eye);
	for (const c of this.clear) {
		of += c.count;
		const runs = rowRuns(c.sorted, c.count, seen);
		this.runs.set(c, runs);
		for (let i = 1; i < runs.length; i += 2) drawn += runs[i];
	}
	this.culled = { drawn, of };
}

// -- places, and a view with only what cull reads ------------------------------------

function rng(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

type Rows = { data: number[]; count: number };
type Draw = { chunks: Chunk[]; count: number; indexCount: number };
interface Place {
	draws: Draw[];
	lights: number[];
	eye: number[];
	at: number[];
}

function put(rows: Rows, pos: number[], size: number[], yaw = 0): void {
	const c = Math.cos(yaw);
	const s = Math.sin(yaw);
	const row = new Array(SCENE_STRIDE).fill(0);
	row.splice(
		0,
		12,
		c * size[0],
		0,
		-s * size[0],
		0,
		size[1],
		0,
		s * size[2],
		0,
		c * size[2],
		...pos,
	);
	rows.data.push(...row);
	rows.count++;
}

function drawOf(rows: Rows, indexCount: number): Draw {
	const { chunks } = chunkRows(new Float32Array(rows.data), rows.count);
	return { chunks, count: rows.count, indexCount };
}

/** A look from `eye`, `pitch` and `yaw` in degrees. */
function lookFrom(eye: number[], pitch: number, yaw: number): number[] {
	const p = (pitch * Math.PI) / 180;
	const y = (yaw * Math.PI) / 180;
	const dir = [-Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p)];
	return eye.map((v, a) => v + dir[a] * 10);
}

/** A large place: a town round a 2048-stud baseplate with its SurfaceLight, and an auditorium high above it. */
function largePlace(): Place {
	const r = rng(1);
	const R = (a: number, b: number) => a + (b - a) * r();
	const blocks: Rows = { data: [], count: 0 };
	const wedges: Rows = { data: [], count: 0 };
	const meshes: Rows[] = Array.from({ length: 20 }, () => ({ data: [], count: 0 }));
	const lights: number[] = [];
	const surface = (at: number[], out: number[], u: number[], v: number[], range: number) =>
		lights.push(...at, range, 1, 1, 1, 2, ...out, 0, ...u, 1, ...v, 0);
	const other = (at: number[], range: number, kind: number) =>
		lights.push(...at, range, 1, 1, 1, kind, 0, -1, 0, 0.7, 0, 0, 0, 0, 0, 0, 0, 0);
	put(blocks, [0, -8, 0], [2048, 16, 2048]);
	surface([0, 0, 0], [0, 1, 0], [1024, 0, 0], [0, 0, 1024], 60);
	for (let i = 0; i < 4500; i++) {
		const big = r() < 0.05;
		const size = big ? [R(20, 120), R(2, 60), R(20, 120)] : [R(1, 16), R(1, 16), R(1, 16)];
		const at = [R(-1000, 1000), size[1] / 2 + (r() < 0.2 ? R(0, 80) : 0), R(-1000, 1000)];
		put(r() < 0.85 ? blocks : wedges, at, size, R(0, 6.28));
	}
	for (let i = 0; i < 1500; i++)
		put(
			meshes[10 + (i % 10)],
			[R(-1000, 1000), R(0, 40), R(-1000, 1000)],
			[R(2, 12), R(2, 12), R(2, 12)],
		);
	const room = { x: [-800, -300], y: [1560, 1700], z: [-700, -150] };
	const inRoom = () => [R(room.x[0], room.x[1]), R(room.y[0], room.y[1]), R(room.z[0], room.z[1])];
	for (let i = 0; i < 1800; i++) put(blocks, inRoom(), [R(1, 30), R(0.5, 6), R(1, 30)]);
	for (let i = 0; i < 2200; i++) put(meshes[i % 10], inRoom(), [3, 4, 3]);
	for (let i = 0; i < 40; i++) {
		const w = R(100, 549) / 2;
		const d = R(20, 120) / 2;
		const at = [R(room.x[0], room.x[1]), 1698, R(room.z[0], room.z[1])];
		put(blocks, [at[0], at[1] + 0.5, at[2]], [w * 2, 1, d * 2]);
		surface(at, [0, -1, 0], [w, 0, 0], [0, 0, d], 60);
	}
	for (let i = 0; i < 363; i++) {
		const at = i % 2 ? [R(-1000, 1000), R(2, 60), R(-1000, 1000)] : inRoom();
		const face = R(0.5, 5);
		surface(at, [0, r() < 0.5 ? -1 : 1, 0], [face, 0, 0], [0, 0, face], R(8, 30));
	}
	for (let i = 0; i < 92; i++)
		other(i % 2 ? [R(-1000, 1000), R(10, 60), R(-1000, 1000)] : inRoom(), R(16, 60), 1);
	for (let i = 0; i < 26; i++)
		other(i % 2 ? [R(-1000, 1000), R(2, 40), R(-1000, 1000)] : inRoom(), R(8, 40), 0);
	const draws = [
		drawOf(blocks, 36),
		drawOf(wedges, 24),
		...meshes.map((m, i) => drawOf(m, 300 + i * 30)),
	];
	const eye = [-586.6, 1627.4, -405.4];
	return { draws, lights, eye, at: lookFrom(eye, -21.6, -159.5) };
}

function randomPlace(seed: number): Place {
	const r = rng(seed);
	const R = (a: number, b: number) => a + (b - a) * r();
	const draws: Draw[] = [];
	for (let d = 0, n = 1 + Math.floor(r() * 6); d < n; d++) {
		const rows: Rows = { data: [], count: 0 };
		const spread = R(50, 1500);
		for (let i = 0, count = 1 + Math.floor(r() * 1200); i < count; i++) {
			const size =
				r() < 0.03 ? [R(30, 600), R(1, 40), R(30, 600)] : [R(0.5, 20), R(0.5, 20), R(0.5, 20)];
			put(rows, [R(-spread, spread), R(-50, 200), R(-spread, spread)], size, R(0, 6.28));
		}
		draws.push(drawOf(rows, r() < 0.5 ? 36 : 300));
	}
	const lights: number[] = [];
	for (let i = 0, n = Math.floor(r() * 400); i < n; i++) {
		const kind = Math.floor(r() * 3);
		const at = [R(-1500, 1500), R(-50, 200), R(-1500, 1500)];
		const range = R(0, 60);
		if (kind === 2) {
			const a = R(0, 6.28);
			const hu = R(0, r() < 0.1 ? 1200 : 8);
			const hv = R(0, 8);
			const up = r() < 0.5;
			const out = up ? [0, 1, 0] : [Math.cos(a), 0, Math.sin(a)];
			const u = up ? [hu * Math.cos(a), 0, hu * Math.sin(a)] : [0, hu, 0];
			const v = [-hv * Math.sin(a), 0, hv * Math.cos(a)];
			lights.push(...at, range, 1, 1, 1, 2, ...out, 0, ...u, 1, ...v, 0);
		} else lights.push(...at, range, 1, 1, 1, kind, 0, -1, 0, 0.5, 0, 0, 0, 0, 0, 0, 0, 0);
	}
	const eye = [R(-800, 800), R(0, 150), R(-800, 800)];
	return { draws, lights, eye, at: lookFrom(eye, R(-60, 30), R(-180, 180)) };
}

const DARK =
	FEATURE_BIT.pointLights |
	FEATURE_BIT.spotLights |
	FEATURE_BIT.surfaceLights |
	FEATURE_BIT.lightHighlights;

/** A WebGpuView with only the state cull reads, the grid's cascades round the eye. */
function viewFor(
	place: Place,
	lights: readonly number[] | undefined,
	features: typeof DEFAULT_RENDER.features,
	cell: number,
): View {
	const v: View = Object.create(WebGpuView.prototype);
	const has = !!lights && lights.length > 0;
	const spheres = has ? lightBounds(lights) : null;
	let reach: { min: number[]; max: number[] } | null = null;
	if (spheres) {
		reach = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
		for (let k = 0; k < spheres.length / LIGHT_BOUNDS_STRIDE; k++)
			for (let a = 0; a < 3; a++) {
				const mid = spheres[k * LIGHT_BOUNDS_STRIDE + a];
				const e = boundsExtent(spheres, k, a);
				reach.min[a] = Math.min(reach.min[a], mid - e);
				reach.max[a] = Math.max(reach.max[a], mid + e);
			}
	}
	Object.assign(v, {
		render: { ...DEFAULT_RENDER, features },
		runs: new Map(),
		runsGrid: new Map(),
		runsDark: new Map(),
		runsRest: new Map(),
		splitKept: new WeakMap(),
		chunksLitKept: new WeakMap(),
		chunkFlags: new Uint8Array(0),
		litBudget: 0,
		gridOnlyAll: false,
		gridOnlyForced: false,
		gridOnlyBox: null,
		eyes: new EyeTrack(),
		hasLights: has,
		lightSpheres: spheres,
		lightReach: reach,
		lightKey: has ? fingerprint(lights) : -1,
		lightsMovedAt: Number.NEGATIVE_INFINITY,
		gridCell: cell,
		gridFar: true,
		quality: { distance: null },
		width: 2732,
		height: 1876,
		depthImage: null,
		occludable: false,
		clear: [],
		clearEye: null,
		culled: null,
		gridOrigins: [],
		gridHidden: [],
		gridRefill: [],
		gridPlan: new GridFillPlan(),
		gridEpoch: [],
		gridFadeUntil: [],
		gridFadeShown: false,
		gridClock: () => 0,
		gridUniform: {},
		lighting: { soft: false },
		device: {
			queue: {
				writeBuffer() {
					/* nothing to the GPU here */
				},
			},
		},
	});
	const bits = featureBits(features) & (has ? ~0 : ~DARK);
	v.litBits = () => bits;
	for (let k = 0; k < lightGridCascades(cell, true); k++) {
		const size = cell * 2 ** k;
		v.gridOrigins[k] = place.eye.map((e) => Math.floor(e / size) - LIGHT_GRID_CELLS / 2);
		v.gridHidden[k] = false;
	}
	v.writeGridUniform();
	return v;
}

/** Everything cull leaves that a frame reads, and what it keeps for the next. */
function outputs(v: View, draws: readonly object[]): string {
	const maps = ["runs", "runsGrid", "runsDark", "runsRest"].map((m) =>
		draws.map((d) => {
			const runs = v[m].get(d);
			return runs === undefined ? null : [...runs];
		}),
	);
	const lit = draws.map((d) => {
		const kept = v.chunksLitKept.get((d as Draw).chunks);
		return kept ? [kept.key, ...kept.lit] : null;
	});
	return JSON.stringify({
		maps,
		lit,
		culled: v.culled,
		occludable: v.occludable,
		stale: v.occlusionStale,
		moving: v.eyeMoving,
		budget: v.litBudget,
		forced: v.gridOnlyForced,
		vp: v.cullView ? [...v.cullView.vp] : null,
	});
}

/** Old cull and new, frame after frame on one place, each frame's outputs alike; the frames compared. */
function compare(place: Place, seed: number, frames: number): number {
	const r = rng(seed);
	const features = {
		...DEFAULT_RENDER.features,
		runsJoinedTest: r() < 0.6,
		frustumCulling: r() < 0.9,
		occlusionCulling: r() < 0.5,
		gridOnlyTest: r() < 0.2,
	};
	const sets = [
		place.lights,
		lightsOfKinds(place.lights, { point: true, spot: true, surface: false }),
		undefined,
	];
	let lights = sets[Math.floor(r() * 3)];
	const cell = r() < 0.8 ? 4 : r() < 0.5 ? 8 : 16;
	const old = viewFor(place, lights, features, cell);
	old.cull = oldCull;
	old.joinRuns = oldJoinRuns;
	old.chunksLit = oldChunksLit;
	const now = viewFor(place, lights, features, cell);
	const distance = r() < 0.5 ? null : 100 + r() * 2000;
	for (const v of [old, now]) v.quality = { distance };
	let camera: Cam = { eye: place.eye, at: place.at, near: 0.1, far: 10000, fovY: FOV };
	for (let f = 0; f < frames; f++) {
		if (r() < 0.25) {
			const eye = camera.eye.map((e) => e + (r() - 0.5) * 40);
			camera = { ...camera, eye, at: camera.at.map((x, a) => x + eye[a] - camera.eye[a]) };
		}
		if (r() < 0.2) camera = { ...camera, at: lookFrom(camera.eye, r() * 120 - 60, r() * 360) };
		if (r() < 0.15) {
			lights = sets[Math.floor(r() * 3)];
			// Still a while (told dark), or just changed (drawn as lit).
			const moved = r() < 0.5 ? Number.NEGATIVE_INFINITY : performance.now() + 1e9;
			for (const v of [old, now]) {
				v.lightSpheres = lights && lights.length > 0 ? lightBounds(lights) : null;
				v.lightKey = lights && lights.length > 0 ? fingerprint(lights) : -1;
				v.lightsMovedAt = moved;
			}
		}
		if (r() < 0.3) {
			const vp = multiply(
				perspective(FOV, 2732 / 1876, camera.near, camera.far, true, true),
				lookAt(camera.eye, camera.at),
			);
			const cols = 160;
			const rows = 110;
			const far = new Float32Array(cols * rows);
			for (let i = 0; i < far.length; i++) far[i] = r() < 0.1 ? Infinity : 5 + r() * 400;
			const depth: DepthImage = { cols, rows, far, viewProj: vp, eye: [...camera.eye] };
			for (const v of [old, now]) v.depthImage = depth;
		}
		old.cull(camera, [...place.draws]);
		now.cull(camera, [...place.draws]);
		expect(outputs(now, place.draws)).toBe(outputs(old, place.draws));
	}
	return frames;
}

describe("the culling step", () => {
	it("leaves every draw the same runs, groups, lit marks and tests as before, on a large place", () => {
		const place = largePlace();
		expect(place.lights.length / LIGHT_STRIDE).toBe(522);
		let frames = 0;
		for (let seed = 0; seed < 16; seed++) frames += compare(place, 1000 + seed, 10);
		expect(frames).toBe(160);
	});

	it("and on random places", () => {
		let frames = 0;
		for (let seed = 0; seed < 120; seed++) frames += compare(randomPlace(seed), seed, 8);
		expect(frames).toBe(960);
	});

	it("tests each chunk as boxInView, boxBeyond and boxHidden do, NaN and Infinity included", () => {
		const r = rng(7);
		const R = (a: number, b: number) => a + (b - a) * r();
		const odd = [Number.NaN, Infinity, -Infinity, 0, -0, 1e300, -1e300];
		let tested = 0;
		for (let trial = 0; trial < 2000; trial++) {
			const n = 1 + Math.floor(r() * 80);
			const spread = R(5, 400);
			// Clusters of small boxes, so groups lie wholly inside, wholly out and across.
			const centres = [0, 1, 2].map(() => [0, 1, 2].map(() => R(-spread, spread)));
			const chunks: Chunk[] = [];
			for (let i = 0; i < n; i++) {
				const c = centres[Math.floor(i / 27) % 3];
				const near = spread / R(2, 40);
				const at = c.map((v) => v + R(-near, near));
				const h = [R(0, near), R(0, near), R(0, near)];
				const min = at.map((c, a) => c - h[a]) as [number, number, number];
				const max = at.map((c, a) => c + h[a]) as [number, number, number];
				if (r() < 0.05) (r() < 0.5 ? min : max)[Math.floor(r() * 3)] = odd[Math.floor(r() * 7)];
				chunks.push({ first: i, count: 1, min, max });
			}
			const eye = [R(-spread, spread), R(-spread, spread), R(-spread, spread)];
			const at = [R(-spread, spread), R(-spread, spread), R(-spread, spread)];
			const vp = multiply(
				perspective(R(0.2, 2.5), R(0.5, 3), 0.1, 5000, true, true),
				lookAt(eye, at),
			);
			const planes = r() < 0.9 ? sidePlanes(vp) : null;
			if (planes && r() < 0.1) planes[Math.floor(r() * 16)] = odd[Math.floor(r() * 3)];
			const distance = r() < 0.5 ? null : R(10, 600);
			let depth: DepthImage | null = null;
			if (r() < 0.3) {
				const far = new Float32Array(32 * 20);
				for (let i = 0; i < far.length; i++) far[i] = r() < 0.2 ? Infinity : R(1, 300);
				depth = { cols: 32, rows: 20, far, viewProj: vp, eye };
			}
			const out = new Uint8Array(n);
			testChunks(chunks, out, eye, distance, planes, depth);
			chunks.forEach((c, i) => {
				const beyond = distance !== null && boxBeyond(eye, c.min, c.max, distance);
				const inView = !planes || boxInView(planes, c.min, c.max);
				const want = beyond
					? 0
					: !inView
						? CHUNK_OUT_OF_VIEW
						: depth && boxHidden(depth, c.min, c.max)
							? 0
							: CHUNK_SHOWN;
				expect(out[i]).toBe(want);
				tested++;
			});
		}
		expect(tested).toBeGreaterThan(5000);
	});

	it("finds where a light can reach as before, with no list made a test", () => {
		const r = rng(11);
		const place = randomPlace(3);
		const lights = place.lights.length > 0 ? place.lights : largePlace().lights;
		const bounds = lightBounds(lights) as Float32Array;
		let tests = 0;
		for (let i = 0; i < 20000; i++) {
			const k = Math.floor(r() * (bounds.length / LIGHT_BOUNDS_STRIDE));
			const at = [r() * 3000 - 1500, r() * 300 - 60, r() * 3000 - 1500];
			const h = [r() * 50, r() * 50, r() * 50];
			const min = at.map((c, a) => c - h[a]);
			const max = at.map((c, a) => c + h[a]);
			const spread = r() < 0.3 ? 0 : r() * 200;
			expect(boundsReach(bounds, k, min, max, spread)).toBe(
				oldBoundsReach(bounds, k, min, max, spread),
			);
			tests++;
		}
		expect(tests).toBe(20000);
	});

	it("gives the same lights list for the same switches, so its grid is made once", () => {
		const place = largePlace();
		const v: View = Object.create(WebGpuView.prototype);
		Object.assign(v, { sceneLights: place.lights, kindKept: null });
		const off = { ...DEFAULT_RENDER.features, surfaceLights: false };
		const a = v.kindLights(off);
		expect(v.kindLights(DEFAULT_RENDER.features)).toBe(place.lights);
		expect(v.kindLights(off)).toBe(a);
		expect(a).toEqual(lightsOfKinds(place.lights, { point: true, spot: true, surface: false }));
		// Another place's lights: made again for it.
		const other = [...place.lights];
		v.sceneLights = other;
		const b = v.kindLights(off);
		expect(b).not.toBe(a);
		expect(b).toEqual(a);
		// A place with no lights, asked first.
		const none: View = Object.create(WebGpuView.prototype);
		Object.assign(none, { sceneLights: undefined, kindKept: null });
		expect(none.kindLights(off)).toBeUndefined();
		expect(none.kindLights(DEFAULT_RENDER.features)).toBeUndefined();
	});
});
