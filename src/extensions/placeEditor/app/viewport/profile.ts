/**
 * Profiling a frame, stage by stage, where the browser has no GPU timers.
 *
 * Safari, the iPad's included, has no timer queries for WebGL2, and its
 * WebGPU may not offer timestamps either. So a profile measures what it can
 * on any device:
 *
 * - **Stages.** While profiling, the renderer waits for the GPU at the end of
 *   each stage of the frame and the time each wait ends is noted: WebGL2's
 *   `finish`, or WebGPU's queue, each stage submitted on its own. Waiting
 *   stops the CPU and GPU overlapping, so the frame is slower than usual;
 *   what it buys is each stage's share.
 * - **Steps.** The free-running frame with the Rendering panel's steps added
 *   one at a time: each step's cost is how much slower the frame got.
 * - **Resolution.** The same at a half and a quarter of the pixels. A frame
 *   that gets much faster is bound by filling pixels; one that does not, by
 *   the work per part or the page.
 *
 * Pure, apart from the clocks reading `performance.now`, so the sums and the
 * report are tested without a GPU.
 */

import { type AssetGaps, notLoadedText } from "./assetProgress.js";
import { type MemoryUse, memoryItemLines, memoryLine } from "./gpuMemory.js";
import type { EffectSteps } from "./view.js";

/** A frame's stages, in the order they are drawn. Not every renderer has every one. */
export const STAGES = [
	"skyMaps",
	"skyOpen",
	"shadows",
	"lightGrid",
	"reflections",
	"skyCells",
	"lamps",
	"glowSources",
	"glowBlur",
	"occlusion",
	"sky",
	"place",
	"effects",
	"ssrFrame",
	"depthOfField",
	"composite",
	"sketchbook",
	"painterly",
	"upscale",
	"marks",
] as const;

export type Stage = (typeof STAGES)[number];

export const STAGE_LABELS: Record<Stage, string> = {
	skyMaps: "Sky maps",
	skyOpen: "Thin parts opened",
	shadows: "Sun shadows",
	lightGrid: "Light object grid",
	reflections: "Reflection cube",
	skyCells: "Lighting cells",
	lamps: "Half-size lights",
	glowSources: "Glow sources",
	glowBlur: "Glow blur",
	occlusion: "Occlusion depth",
	sky: "Sky",
	place: "Parts and images",
	effects: "Beams and particles",
	ssrFrame: "Frame kept for SSR",
	depthOfField: "Depth of field",
	composite: "Glow, bloom and post",
	sketchbook: "Sketchbook page",
	painterly: "Painterly strokes",
	upscale: "Upscaling",
	marks: "Selection and handles",
};

/** A stage's name as a column of the per-level table: short. */
export const STAGE_SHORT: Record<Stage, string> = {
	skyMaps: "Sky maps",
	skyOpen: "Thin parts",
	shadows: "Shadows",
	lightGrid: "Light grid",
	reflections: "Reflections",
	skyCells: "Cells",
	lamps: "Half light",
	glowSources: "Glow src",
	glowBlur: "Glow blur",
	occlusion: "Occlusion",
	sky: "Sky",
	place: "Parts",
	effects: "Effects",
	ssrFrame: "SSR frame",
	depthOfField: "Depth",
	composite: "Post",
	sketchbook: "Sketchbook",
	painterly: "Painterly",
	upscale: "Upscale",
	marks: "Marks",
};

/** What each stage draws, for the row's hover. */
export const STAGE_HINTS: Record<Stage, string> = {
	skyMaps:
		"The sun's and the sky's maps: drawn when the place, the sun or the camera's area changes.",
	shadows: "The sun's shadow cascades, and a share of the near sky maps as the camera moves on.",
	lightGrid:
		"The light object grid's cells filled: the slices the camera newly reaches, or a whole grid when it goes up or down.",
	reflections: "Faces of the reflection cube drawn: a new one as the camera reaches a new cell.",
	skyCells: "The lighting cells around the camera, found again from the near sky maps.",
	skyOpen:
		"The near sky maps with what is thinner than a window strut taken out, over the part of each map that is read: half a map a step as the camera moves on.",
	lamps:
		"Light objects, and the sky's light below Full, worked out at half or a quarter size: every part in view drawn again. Only with Light object grid Off.",
	glowSources:
		"Neon and CrackedLava drawn for their glow, inside the glow's rectangle. With the place's depth copied for it on the lean depth path; on the full one, the solid parts' depth drawn first with it, which the place's pass takes up.",
	glowBlur:
		"The glow's source made small and blurred, narrow then wide: five passes inside the glow's rectangle.",
	occlusion: "The solid parts' depth, for occlusion culling.",
	sky: "The sky behind the place.",
	place:
		"Solid parts, Decals and Textures, and see-through parts. On WebGPU, with the sky, beams and particles: one pass; while the camera moves, the glow laid over it at the pass's end as well.",
	effects: "Beams and ParticleEmitters.",
	ssrFrame:
		"An SSREffect: the frame as drawn, kept with each pixel's distance and made smaller level by level, for the next frame's reflections. Following the reflections is in Parts and images.",
	depthOfField:
		"A DepthOfFieldEffect: the frame made half size with each pixel's blur from its depth, then blurred by it. Laid over the frame in the composite.",
	composite:
		"Neon's glow laid over the frame inside its rectangle, post effects, and the finished frame onto the screen.",
	sketchbook:
		"A SketchbookEffect: the finished frame's edges, its washes and the picked parts' mask, then the page drawn over the frame, with the selection and handles drawn on it.",
	painterly:
		"A PainterlyEffect: the finished frame's surfaces and colours found at half size, its strokes scattered and painted, then the paint laid over the frame, with the selection and handles drawn on it.",
	upscale:
		"The frame drawn at the render scale brought up to the screen's pixels: still frames' samples gathered, a moving one stretched.",
	marks: "The selection, handles and lines drawn over the place.",
};

/** A profile's base measurements: the frame cleared and nothing drawn, or the parts' depth alone. */
export type Probe = "empty" | "depth";

/** One profiled frame: milliseconds by stage, for the stages it drew. */
export type StageFrame = Partial<Record<Stage, number>>;

/** Where a renderer hands each profiled frame, once its stages are timed. */
export type StageSink = (frame: StageFrame) => void;

/**
 * For a renderer that can wait for its GPU: `wait` returns once everything
 * asked of the GPU so far is done. Each mark waits, then charges the time
 * since the last mark to its stage.
 */
export class WaitingClock {
	private last = 0;
	private frame: StageFrame = {};

	constructor(
		private readonly wait: () => void,
		private readonly sink: StageSink,
	) {}

	start(): void {
		this.wait();
		this.last = performance.now();
		this.frame = {};
	}

	mark(stage: Stage): void {
		this.wait();
		const now = performance.now();
		this.frame[stage] = (this.frame[stage] ?? 0) + (now - this.last);
		this.last = now;
	}

	end(): void {
		this.sink(this.frame);
	}
}

/**
 * For a renderer whose GPU work is submitted and finishes later: each stage is
 * submitted on its own, and the queue says when it is done. A stage's time
 * runs from when it could start -- submitted, and the stage before it done --
 * to when it is done, so the queue's own order does the sums.
 */
export class QueueClock {
	private entries: { stage: Stage; at: number; done: number }[] = [];
	private waiting = 0;
	private ended = false;

	constructor(private readonly sink: StageSink) {}

	start(): void {
		this.entries = [];
		this.waiting = 0;
		this.ended = false;
	}

	submitted(stage: Stage, done: Promise<unknown>): void {
		const entry = { stage, at: performance.now(), done: Number.NaN };
		this.entries.push(entry);
		this.waiting++;
		const settle = () => {
			entry.done = performance.now();
			this.waiting--;
			this.flush();
		};
		done.then(settle, settle);
	}

	end(): void {
		this.ended = true;
		this.flush();
	}

	private flush(): void {
		if (!this.ended || this.waiting > 0) return;
		this.ended = false;
		this.sink(queueStages(this.entries));
	}
}

/** The longest a frame's GPU work is believed to take, in ms: a longer span is a stale stamp. */
export const STAMP_SPAN = 1000;

/**
 * Each pass's GPU time, in ms, from its pair of stamps (begin, end; ns) in
 * the order the passes were encoded: from where the pass before it ended
 * (or its own begin, if later) to its own end. A tile-based GPU (Apple's)
 * overlaps one pass with the next, and Safari leaves some passes' begin
 * unwritten, so each pass's own begin-to-end summed counts time twice or
 * from a stale value; this shares the frame's timeline out once. A pass
 * whose end is before the last end, or far past the first, is stale: NaN.
 */
export function passTimes(stamps: ArrayLike<bigint>): number[] {
	const n = Math.floor(stamps.length / 2);
	const out: number[] = new Array(n).fill(Number.NaN);
	let base: bigint | null = null;
	let last = 0;
	for (let j = 0; j < n; j++) {
		const b = stamps[j * 2];
		const e = stamps[j * 2 + 1];
		if (e === 0n) continue;
		if (base === null) {
			// The first pass sets the frame's start: its own pair has to be sound.
			if (e < b || Number(e - b) / 1e6 > STAMP_SPAN) continue;
			base = b;
		}
		const end = Number(e - base) / 1e6;
		if (!(end >= last) || end > STAMP_SPAN) continue;
		const begin = Number(b - base) / 1e6;
		out[j] = end - Math.max(last, Math.min(begin, end));
		last = end;
	}
	return out;
}

/** Each stage's time from when it was submitted and when it was done, in queue order. */
export function queueStages(
	entries: readonly { stage: Stage; at: number; done: number }[],
): StageFrame {
	const frame: StageFrame = {};
	let before = Number.NEGATIVE_INFINITY;
	for (const { stage, at, done } of entries) {
		if (!Number.isFinite(done)) continue;
		const took = Math.max(0, done - Math.max(at, before));
		frame[stage] = (frame[stage] ?? 0) + took;
		before = done;
	}
	return frame;
}

/** The middle of a list, and the time 95 frames in 100 come in under. */
export function spread(values: readonly number[]): { median: number; p95: number } {
	const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
	if (sorted.length === 0) return { median: Number.NaN, p95: Number.NaN };
	const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
	const mid = sorted.length / 2;
	const median =
		sorted.length % 2 === 1 ? sorted[Math.floor(mid)] : (sorted[mid - 1] + sorted[mid]) / 2;
	return { median, p95: at(0.95) };
}

/**
 * The middle of a set of times that a coarse clock has rounded: the mean of
 * the middle 80%, so one hitch at either end does not move it. A median of
 * rounded times is itself a rounded time: Safari counts the page's time in
 * whole milliseconds, and Chrome's GPU timer in steps of about 0.067 ms,
 * where a mean of many falls between the steps.
 */
export function steady(values: readonly number[]): number {
	const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
	if (sorted.length === 0) return Number.NaN;
	const cut = sorted.length >= 10 ? Math.floor(sorted.length * 0.1) : 0;
	const middle = sorted.slice(cut, sorted.length - cut);
	return middle.reduce((a, b) => a + b, 0) / middle.length;
}

/** A stage's row in the profile: in how many frames it was drawn, and its times. */
export interface StageRow {
	stage: Stage;
	frames: number;
	median: number;
	p95: number;
}

/** Each stage drawn in the frames, in drawing order, with its median and slow-frame times. */
export function stageRows(frames: readonly StageFrame[], centre?: typeof steady): StageRow[] {
	const rows: StageRow[] = [];
	for (const stage of STAGES) {
		const times = frames.map((f) => f[stage]).filter((t): t is number => t !== undefined);
		if (times.length === 0) continue;
		const s = spread(times);
		rows.push({ stage, frames: times.length, ...s, ...(centre ? { median: centre(times) } : {}) });
	}
	return rows;
}

/** A frame's stages added up, for the total under the rows. */
export function stagesTotal(
	frames: readonly StageFrame[],
	centre?: typeof steady,
): { median: number; p95: number } {
	const totals = frames.map((f) => Object.values(f).reduce((a, b) => a + (b ?? 0), 0));
	const s = spread(totals);
	return centre ? { ...s, median: centre(totals) } : s;
}

/** One measurement of the free-running frame: the setting, and its frame times. */
/**
 * The page's own time for a frame drawn at the display's pace, as means
 * (see `steady`: Safari's clock reads whole ms, so medians of it are whole
 * ms too). `callback`: the frame's whole turn, the renderer's draw among it
 * (`renderer`) and the controller's overlays (`overlays`: handles, gizmos,
 * the pivot and the corner's readouts, drawn into the page); `before`: from
 * the display's frame to the turn starting, other work ahead of it;
 * `after`: from the turn ending to the page's next moment, about the
 * browser's style, layout and paint for it.
 */
export interface PageTime {
	frames: number;
	callback: number;
	renderer: number;
	overlays: number;
	before: number;
	after: number;
}

/** One frame's page time, as the controller notes it: see PageTime. */
export interface PageSample {
	callback: number;
	renderer: number;
	overlays: number;
	before: number;
	after: number;
}

/** PageTime from the frames noted. */
export function pageTime(samples: readonly PageSample[]): PageTime | undefined {
	if (samples.length === 0) return undefined;
	const mean = (k: keyof PageSample) => steady(samples.map((s) => s[k]));
	return {
		frames: samples.length,
		callback: mean("callback"),
		renderer: mean("renderer"),
		overlays: mean("overlays"),
		before: mean("before"),
		after: mean("after"),
	};
}

export interface Timed {
	label: string;
	median: number;
	p95: number;
	/**
	 * Means (see `steady`), where a coarse clock makes medians whole ms: the
	 * frame, the GPU's time and the renderer's draw call. What is left of the
	 * frame past the two is in neither: the browser's own work for it.
	 */
	means?: { wall: number; gpu?: number; cpu?: number };
	/** The page's own time for each frame, on the display-paced rows: see PageTime. */
	page?: PageTime;
	/**
	 * Frames timed, of them those that drew the glow's source
	 * (Redrawn.glowSources), and those that took the place as held
	 * (Redrawn.placesHeld), where counted.
	 */
	glowSources?: { drawn: number; frames: number; placesHeld?: number };
	/** Frames timed, and of them those that drew beams and particles at half size (Redrawn.particlesHalf). */
	particlesHalf?: { half: number; frames: number };
	/**
	 * The GPU's own time for the frame, by its timers, where it has them: the
	 * waited time can run to the next screen refresh (Safari's often does).
	 */
	gpuMs?: number;
	/** The page's own work for the frame, where the renderer times it: the draw call's time. */
	cpuMs?: number;
	/** Of that, effects simulated and sent, and parts culled: see RenderStats.cpuSteps. */
	cpuSteps?: { effects: number; culling: number; fx?: EffectSteps };
	/** What reached the screen, in a Smoothness run: see shownFrames. */
	shown?: ShownFrames;
}

/**
 * What reached the screen over a run of frames paced by the display (a
 * Smoothness run): frames a second, the longest gap between two, the
 * refreshes that showed no new frame, and the refresh they were counted
 * against, the shortest gap most frames keep (60 Hz's 16.7 ms; 33.3 ms
 * where Low Power Mode holds Safari to 30). Nothing on the GPU is timed.
 */
export interface ShownFrames {
	fps: number;
	worst: number;
	missed: number;
	refresh: number;
	/**
	 * The slowest frame's own: the page's time drawing it and the one before,
	 * and what they drew again (see Redrawn), a frame in flight landing a
	 * frame late. Absent where the run did not say.
	 */
	slowest?: { page: number; redrawn: Record<string, number> };
}

/** A shown frame's own, as shownFrameGaps notes it: the page's time, and what it drew again. */
export interface ShownWork {
	page: number;
	redrawn: Record<string, number>;
}

/** shownFrames, with the slowest frame's work where the run noted it. */
export function shownWithSlowest(
	run: { gaps: readonly number[]; work: readonly ShownWork[] },
	measured?: number,
): ShownFrames | undefined {
	const shown = shownFrames(run.gaps, measured);
	const slowest = slowestWork(run.gaps, run.work);
	return shown && slowest ? { ...shown, slowest } : shown;
}

/** The slowest gap's work: the frame that opened it and the one before, added. */
export function slowestWork(
	gaps: readonly number[],
	work: readonly ShownWork[],
): ShownFrames["slowest"] {
	if (gaps.length === 0 || work.length === 0) return undefined;
	let at = 0;
	for (let i = 1; i < gaps.length; i++) if (gaps[i] > gaps[at]) at = i;
	const redrawn: Record<string, number> = {};
	let page = 0;
	for (const w of work.slice(Math.max(0, at - 1), at + 1)) {
		page = Math.max(page, w.page);
		for (const [k, v] of Object.entries(w.redrawn)) redrawn[k] = (redrawn[k] ?? 0) + v;
	}
	return { page, redrawn };
}

/**
 * What a run of gaps between shown frames comes to, the refresh as measured
 * with nothing drawn (see the controller's idleRefresh); undefined with too
 * few to say. Without one, a tenth of the way up the gaps: right where most
 * frames keep the refresh, but where most are late it takes their gap for
 * the refresh and counts them on time (an iPad's 100 lights, 42 ms).
 */
export function shownFrames(gaps: readonly number[], measured?: number): ShownFrames | undefined {
	const sorted = gaps.filter((g) => Number.isFinite(g) && g > 0).sort((a, b) => a - b);
	if (sorted.length < 5) return undefined;
	// No shorter than a 500 Hz screen's, against a clock's jitter.
	const refresh = Math.max(
		2,
		measured !== undefined && Number.isFinite(measured) && measured > 0
			? measured
			: sorted[Math.floor(sorted.length / 10)],
	);
	const total = sorted.reduce((a, b) => a + b, 0);
	const missed = sorted.reduce((n, g) => n + Math.max(0, Math.round(g / refresh) - 1), 0);
	return { fps: (sorted.length * 1000) / total, worst: sorted[sorted.length - 1], missed, refresh };
}

/** A row's GPU time as a column, or nothing where the GPU has no timers. */
export function gpuColumn(r: { gpuMs?: number }): string {
	return r.gpuMs !== undefined && Number.isFinite(r.gpuMs)
		? `   GPU ${msText(r.gpuMs).padStart(9)}`
		: "";
}

/** Whether every row has the GPU's own time, so sums and verdicts can use it. */
function allTimed(rows: readonly Timed[]): boolean {
	return rows.length > 0 && rows.every((r) => r.gpuMs !== undefined && Number.isFinite(r.gpuMs));
}

/** What is known of the device and the view, for the report's head. */
export interface ProfileFacts {
	renderer: string;
	gpu: string;
	gpuTimers: boolean;
	canvas: { width: number; height: number };
	css: { width: number; height: number };
	pixelRatio: number;
	samples: number;
	frameRate: string;
	/** Settings' render scale, and the share of the screen's pixels across it comes to here. */
	renderScale: string;
	/** The depth path drawn: "full" or "lean", or "" where the renderer has one. */
	depthPath: string;
	/** The level the view was at when the profile began: "Automatic, Level 12", say. */
	quality: string;
	/** The place's assets not in the view when it was profiled: see notLoadedText. */
	assets?: AssetGaps;
	/** GPU memory the view held then, estimated: see gpuMemory.ts. */
	memory?: MemoryUse;
	/** The antialiasing drawn then, by name. */
	antialias: string;
	/** Where the camera was, so two profiles can be taken from the same spot. */
	camera: string;
	/** The same as numbers, for the Profiler's camera fields; absent before 1.1.0-canary.156. */
	pose?: CameraPose;
	/** When the profile was taken, as an ISO time; absent before 1.1.0-canary.156. */
	takenAt?: string;
	/** Graphics' settings, by their names in Settings; absent before 1.1.0-canary.159. */
	settings?: Record<string, string>;
	/** Each Rendering panel switch changed from the level: "8-bit light grid on". Absent before 1.1.0-canary.159. */
	switches?: string[];
	draws: number;
	instances: number;
	triangles: number;
	beams: number;
	particles: number;
	userAgent: string;
	version: string;
}

/** A finished profile. */
export interface ProfileResult {
	facts: ProfileFacts;
	/** The frame on screen, at the display's pace, before anything changed. */
	baseline: Timed;
	/** One frame drawn and waited for: what it costs, the GPU's part included. */
	frame: Timed;
	stages: StageRow[];
	stageTotal: { median: number; p95: number };
	/** The same frames' stages by the GPU's own timers, where it has them: no waits in them. */
	gpuStages: StageRow[];
	gpuStageTotal: { median: number; p95: number };
	/** Frames profiled stage by stage: slower than free running, since each stage is waited for. */
	stageFrames: number;
	/**
	 * The share of the screen, 0 to 1, the glow's rectangle covered in the
	 * stages' frames (see glowRect.ts); absent where nothing glowed or the
	 * glow was off, or the profile is older than 1.1.0-canary.262.
	 */
	glowArea?: number;
	steps: Timed[];
	/** The frame with nothing drawn, the parts' depth alone, and the parts shaded with nothing on. */
	base: Timed[];
	/** Each switch of a group turned off alone: the frame without it, and what that saves. */
	without: { title: string; rows: (Timed & { saves: number })[] }[];
	/** The frame as set, measured just before the switches are turned off, which they are compared with. */
	asSet: Timed | null;
	resolution: Timed[];
	/** One frame with the view built at one sample a pixel, and at four. */
	antialias: Timed[];
	/** One frame with each depth path, where the renderer has two: full, and lean. */
	depthPath: Timed[];
	/**
	 * One frame with the place and the glow's source held as a still frame drawn for moving
	 * particles holds it, where the renderer does (WebGPU): what a still view
	 * costs at rest. Against "As set", what holding saves.
	 */
	glowHeld?: Timed;
	/** One frame with WebGPU's shader in half precision, and in full, where the device has half. */
	precision: Timed[];
	/** The camera moved each way the controls move it, from where it was: see MovingRow. */
	moving: MovingRow[];
	/** Each quality level, 1 to 21, with its own scale and antialiasing: its frame, its stages, what it set. */
	quality: LevelRow[];
	/** The smallest step the page's clock takes, measured: Safari's is coarse. */
	clock: number;
	/** What did not settle in time, each with the phase it was in: see viewSettledWithin. */
	stalls?: string[];
	/** The GPU's errors while the profile ran, each once: see WebGpuView.gpuErrors. */
	gpuErrors?: string[];
}

/** The camera moved as a drag, a pinch or a stick moves it: its frames, and what was drawn again. */
export interface MovingRow extends Timed {
	frames: number;
	stages: StageRow[];
	/** Its stages by the GPU's own timers, where it has them. */
	gpu: StageRow[];
	gpuTotal: { median: number; p95: number };
	/** The page's own time drawing each frame (encoding, culling, uploads), where it was waited for. */
	cpu?: { median: number; p95: number };
	/** What was drawn again over the frames, where the renderer counts it. */
	redrawn: { probeFaces: number; nearMaps: number; sunMaps: number } | null;
	/**
	 * Lower resolution while moving, where it was on: the share across it
	 * draws at, and the share of the row's frames it drew smaller.
	 */
	lowered?: { scale: number; share: number };
}

/** One quality level as the sweep drew it: its frame and stages, and what it set. */
export interface LevelRow extends Timed {
	level: number;
	canvas: { width: number; height: number };
	/** The antialiasing drawn, by name. */
	antialias: string;
	/** Each sun shadow map's side, in texels. */
	shadowMap: number;
	/** How far the sun's sharp shadows reach, in studs. */
	reach: number;
	/** The soft stand-in below Level 10 rather than sharp shadows. */
	blobs: boolean;
	/** How far parts are drawn, in studs; null, all of them. */
	distance: number | null;
	/** Neon's glow: not drawn, found at half the view's size, or at its size. */
	glow: "off" | "half" | "full";
	/** The switches this level turns on that the level below has off, by name. */
	adds: string[];
	stages: StageRow[];
	stageTotal: { median: number; p95: number };
	/** Its stages by the GPU's own timers, where it has them. */
	gpu: StageRow[];
	gpuTotal: { median: number; p95: number };
	draws: number;
	instances: number;
	triangles: number;
}

/** What a level draws, in a line: for the panel and the report. */
export function levelSettings(r: LevelRow): string {
	return [
		`${r.canvas.width}×${r.canvas.height}`,
		r.antialias,
		r.blobs ? `soft shadows, map ${r.shadowMap}` : `sun map ${r.shadowMap}, reach ${r.reach}`,
		`glow ${r.glow}`,
		r.distance === null ? "every distance" : `to ${r.distance.toLocaleString("en")} studs`,
		`${r.draws.toLocaleString("en")} draws`,
		`${Math.round(r.triangles).toLocaleString("en")} triangles`,
	].join(" · ");
}

/** "12.3 ms", or a dash for what was not measured. */
export const msText = (ms: number): string =>
	Number.isFinite(ms) ? `${ms < 10 ? ms.toFixed(2) : ms.toFixed(1)} ms` : "–";

/** "12.5% of the screen", for the glow's rectangle's share. */
export const areaText = (share: number): string =>
	Number.isFinite(share) ? `${(share * 100).toFixed(share < 0.1 ? 1 : 0)}% of the screen` : "–";

/** "60 fps" from a frame's milliseconds. */
export const fpsText = (ms: number): string =>
	Number.isFinite(ms) && ms > 0 ? `${Math.round(1000 / ms)} fps` : "–";

/**
 * What the sweeps say, in a sentence or two: whether filling pixels is what
 * costs, and which step costs most.
 */
export function profileVerdict(result: ProfileResult): string[] {
	const out: string[] = [];
	const byGpu = allTimed(result.resolution);
	const time = (r: Timed | undefined) =>
		r ? (byGpu ? (r.gpuMs ?? Number.NaN) : r.median) : Number.NaN;
	const full = time(result.resolution[0]);
	const quarter = time(result.resolution.at(-1));
	if (Number.isFinite(full) && Number.isFinite(quarter) && quarter > 0) {
		const gain = full / quarter;
		out.push(
			gain >= 1.6
				? `Bound by filling pixels: at a quarter of the pixels the frame is ${gain.toFixed(1)}× as fast.`
				: `Not bound by filling pixels: a quarter of the pixels is only ${gain.toFixed(1)}× as fast, so the cost is per frame or per part.`,
		);
	}
	const costs = stepCosts(result.steps)
		.map((c) => (c.gpuCost !== undefined ? { ...c, cost: c.gpuCost } : c))
		.filter((c) => Number.isFinite(c.cost));
	const worst = costs.reduce<(typeof costs)[number] | null>(
		(a, b) => (a === null || b.cost > a.cost ? b : a),
		null,
	);
	if (worst && worst.cost > 1)
		out.push(`The costliest step is ${worst.label}: ${msText(worst.cost)} a frame.`);
	const rows = result.without.flatMap((g) => g.rows).filter((r) => Number.isFinite(r.saves));
	const most = rows.reduce<(typeof rows)[number] | null>(
		(a, b) => (a === null || b.saves > a.saves ? b : a),
		null,
	);
	if (most && most.saves > 1)
		out.push(
			`Of the switches tried alone, ${most.label} off saves the most: ${msText(most.saves)} a frame.`,
		);
	return out;
}

/** Each step's cost: how much slower the frame got when it was added. */
export function stepCosts(
	steps: readonly Timed[],
): { label: string; frame: number; cost: number; gpu?: number; gpuCost?: number }[] {
	const timed = allTimed(steps);
	return steps.map((s, i) => ({
		label: s.label,
		frame: s.median,
		cost: i === 0 ? Number.NaN : s.median - steps[i - 1].median,
		...(timed
			? {
					gpu: s.gpuMs,
					gpuCost: i === 0 ? Number.NaN : (s.gpuMs ?? 0) - (steps[i - 1].gpuMs ?? 0),
				}
			: {}),
	}));
}

/** The whole profile as text, to paste into an issue or a message. */
export function profileReport(result: ProfileResult): string {
	const { facts } = result;
	const lines: string[] = [];
	lines.push(`Roswaal ${facts.version}, Place Editor profile`);
	lines.push(
		`Renderer: ${facts.renderer} · GPU: ${facts.gpu} · GPU timers: ${facts.gpuTimers ? "yes" : "no"}`,
	);
	lines.push(
		`Canvas: ${facts.canvas.width}×${facts.canvas.height} px (${facts.css.width}×${facts.css.height} at ${Number(facts.pixelRatio.toFixed(2))}×) · Antialiasing: ${facts.antialias || `${facts.samples}×`} · Frame rate: ${facts.frameRate} · Render scale: ${facts.renderScale}${facts.depthPath ? ` · Depth: ${facts.depthPath}` : ""}`,
	);
	lines.push(
		`Last frame: ${facts.draws.toLocaleString("en")} draw calls, ${facts.instances.toLocaleString("en")} instances, ${Math.round(facts.triangles).toLocaleString("en")} triangles, ${facts.beams} beams, ${facts.particles.toLocaleString("en")} particles`,
	);
	const notLoaded = notLoadedText(facts.assets);
	if (notLoaded) lines.push(notLoaded);
	if (facts.memory) lines.push(memoryLine(facts.memory));
	if (facts.memory) lines.push(...memoryItemLines(facts.memory));
	if (facts.quality) lines.push(`Quality: ${facts.quality}`);
	if (facts.camera) lines.push(`Camera: ${facts.camera}`);
	if (facts.switches?.length)
		lines.push(`Switches changed from the level: ${facts.switches.join(", ")}`);
	if (facts.settings)
		lines.push(
			`Settings: ${Object.entries(facts.settings)
				.map(([k, v]) => `${k} ${v}`)
				.join("; ")}`,
		);
	lines.push(`Clock step: ${msText(result.clock)}`);
	for (const stall of result.stalls ?? []) lines.push(`Did not settle: ${stall}`);
	for (const error of result.gpuErrors ?? []) lines.push(`GPU error: ${error}`);
	lines.push(`Browser: ${facts.userAgent}`);
	lines.push("");
	lines.push(
		`On screen: ${msText(result.baseline.median)} (${fpsText(result.baseline.median)}), slow frames ${msText(result.baseline.p95)}`,
	);
	const page = result.baseline.page;
	if (page)
		lines.push(
			`The page a frame on screen (means of ${page.frames}): its turn ${msText(page.callback)} (the renderer ${msText(page.renderer)}, overlays ${msText(page.overlays)}, the rest ${msText(Math.max(0, page.callback - page.renderer - page.overlays))}); before it ${msText(page.before)}; after it, style, layout and paint ${msText(page.after)}`,
		);
	lines.push(
		`One frame, waited for: ${msText(result.frame.median)}, slow frames ${msText(result.frame.p95)}`,
	);
	if (result.glowHeld)
		lines.push(
			`One frame held as at rest (the place and the glow's source kept, the effects drawn): ${msText(result.glowHeld.median)}${result.glowHeld.gpuMs !== undefined ? `, GPU ${msText(result.glowHeld.gpuMs)}` : ""}${result.glowHeld.glowSources ? ` (glow source drawn in ${result.glowHeld.glowSources.drawn} of ${result.glowHeld.glowSources.frames} frames, place held in ${result.glowHeld.glowSources.placesHeld ?? 0})` : ""}`,
		);
	const means = result.frame.means;
	if (means && means.gpu !== undefined && means.cpu !== undefined)
		lines.push(
			`Means: the frame ${msText(means.wall)}, the GPU ${msText(means.gpu)}, the renderer's draw ${msText(means.cpu)}, in neither ${msText(Math.max(0, means.wall - means.gpu - means.cpu))}`,
		);
	for (const line of profileVerdict(result)) lines.push(line);
	if (result.frame.cpuMs !== undefined) {
		const steps = result.frame.cpuSteps;
		lines.push(
			`The page's own work a frame: ${msText(result.frame.cpuMs)}${steps ? ` (effects ${msText(steps.effects)}, culling ${msText(steps.culling)}, the rest ${msText(Math.max(0, result.frame.cpuMs - steps.effects - steps.culling))})` : ""}`,
		);
	}
	if (result.frame.gpuMs !== undefined)
		lines.push(
			"Rows give the frame waited for, then the GPU's own time: a wait can run to the next screen refresh.",
		);
	lines.push("");
	lines.push(
		`Stages, waited for one at a time (${result.stageFrames} frames; median, slow frames):`,
	);
	if (result.gpuStages.length > 0)
		lines.push(
			"  A stage waited for alone takes the wait for the whole frame with it: trust the GPU's rows below.",
		);
	for (const row of result.stages)
		lines.push(
			`  ${STAGE_LABELS[row.stage].padEnd(24)} ${msText(row.median).padStart(9)} ${msText(row.p95).padStart(9)}${row.frames < result.stageFrames ? `  (${row.frames} frames)` : ""}`,
		);
	lines.push(
		`  ${"All stages".padEnd(24)} ${msText(result.stageTotal.median).padStart(9)} ${msText(result.stageTotal.p95).padStart(9)}`,
	);
	if (result.gpuStages.length > 0) {
		lines.push("");
		lines.push(
			"The same stages by the GPU's own timers, sun maps drawn every frame (median, slow frames):",
		);
		for (const row of result.gpuStages)
			lines.push(
				`  ${STAGE_LABELS[row.stage].padEnd(24)} ${msText(row.median).padStart(9)} ${msText(row.p95).padStart(9)}`,
			);
		lines.push(
			`  ${"All stages".padEnd(24)} ${msText(result.gpuStageTotal.median).padStart(9)} ${msText(result.gpuStageTotal.p95).padStart(9)}`,
		);
	}
	if (result.glowArea !== undefined)
		lines.push(`Glow area: ${areaText(result.glowArea)}, where the glow's passes ran`);
	lines.push("");
	lines.push("Base, every feature off (frame):");
	for (const b of result.base)
		lines.push(
			`  ${b.label.padEnd(24)} ${Number.isFinite(b.median) ? `${msText(b.median).padStart(9)}${gpuColumn(b)}` : "  not here"}`,
		);
	lines.push("");
	if (result.asSet)
		lines.push(
			`As set, just before the switches below: ${msText(result.asSet.median)}${gpuColumn(result.asSet)}`,
		);
	for (const group of result.without) {
		lines.push(`${group.title}, each switch off alone (frame, saved):`);
		for (const r of group.rows)
			lines.push(
				`  ${`Without ${r.label}`.padEnd(30)} ${msText(r.median).padStart(9)} ${msText(r.saves).padStart(9)}${gpuColumn(r)}`,
			);
		lines.push("");
	}
	lines.push("Steps added one at a time (frame, cost of the step):");
	for (const s of stepCosts(result.steps))
		lines.push(
			`  ${s.label.padEnd(24)} ${msText(s.frame).padStart(9)} ${(Number.isFinite(s.cost) ? `${s.cost >= 0 ? "+" : ""}${msText(s.cost)}` : "").padEnd(9)}${s.gpu !== undefined ? `${gpuColumn({ gpuMs: s.gpu })} ${s.gpuCost !== undefined && Number.isFinite(s.gpuCost) ? `${s.gpuCost >= 0 ? "+" : ""}${msText(s.gpuCost)}` : ""}` : ""}`,
		);
	lines.push("");
	lines.push("Resolution:");
	for (const r of result.resolution)
		lines.push(
			`  ${r.label.padEnd(24)} ${msText(r.median).padStart(9)} ${fpsText(r.median).padStart(8)}${gpuColumn(r)}`,
		);
	if (result.antialias.length > 0) {
		lines.push("");
		lines.push("Antialiasing, the view built again for each:");
		for (const r of result.antialias)
			lines.push(
				`  ${r.label.padEnd(24)} ${msText(r.median).padStart(9)} ${fpsText(r.median).padStart(8)}${gpuColumn(r)}`,
			);
	}
	if (result.precision.length > 0) {
		lines.push("");
		lines.push("Shader precision, the view built again for each:");
		for (const r of result.precision)
			lines.push(
				`  ${r.label.padEnd(24)} ${msText(r.median).padStart(9)} ${fpsText(r.median).padStart(8)}${gpuColumn(r)}`,
			);
	}
	if (result.depthPath.length > 0) {
		lines.push("");
		lines.push("Depth path:");
		for (const r of result.depthPath)
			lines.push(
				`  ${r.label.padEnd(24)} ${msText(r.median).padStart(9)} ${fpsText(r.median).padStart(8)}${gpuColumn(r)}`,
			);
	}
	if (result.moving.length > 0) {
		lines.push("");
		lines.push(
			"Camera moving, each from where it began, sun maps drawn as in use (frame; the page's time; then the GPU's stages):",
		);
		for (const r of result.moving) {
			const total = r.gpu.length > 0 ? `   GPU ${msText(r.gpuTotal.median).padStart(9)}` : "";
			const page = r.cpu
				? `   page ${msText(r.cpu.median).padStart(9)} (slow ${msText(r.cpu.p95)})`
				: "";
			lines.push(
				`  ${r.label.padEnd(24)} ${msText(r.median).padStart(9)} ${fpsText(r.median).padStart(8)}${page}${total}`,
			);
			const rows = r.gpu.length > 0 ? r.gpu : r.stages;
			if (rows.length > 0)
				lines.push(
					`      ${rows.map((s) => `${STAGE_SHORT[s.stage]} ${msText(s.median)}`).join(" · ")}`,
				);
			if (r.redrawn)
				lines.push(
					`      over ${r.frames} frames, drawn again: ${r.redrawn.probeFaces} reflection faces, ${r.redrawn.nearMaps} near sky maps`,
				);
			if (r.lowered)
				lines.push(
					`      lower resolution while moving: ${Math.round(r.lowered.share * 100)}% of frames at ${Math.round(r.lowered.scale * 100)}%`,
				);
		}
	}
	if (result.quality.length > 0) {
		lines.push("");
		lines.push("Quality levels, each with its own scale and antialiasing:");
		for (const r of result.quality)
			lines.push(
				`  ${r.label.padEnd(24)} ${msText(r.median).padStart(9)} ${fpsText(r.median).padStart(8)}${gpuColumn(r)}`,
			);
		// The GPU's own times where it has them: the waited times charge a
		// stage for waiting on the screen.
		const timers = result.quality.some((r) => r.gpu.length > 0);
		const rowsOf = (r: LevelRow) => (timers ? r.gpu : r.stages);
		const totalOf = (r: LevelRow) => (timers ? r.gpuTotal : r.stageTotal);
		const shown = STAGES.filter((s) =>
			result.quality.some((r) => rowsOf(r).some((x) => x.stage === s)),
		);
		if (shown.length > 0) {
			lines.push("");
			lines.push(
				timers
					? "Each level's stages by the GPU's own timers, sun maps drawn every frame as when the camera moves (medians):"
					: "Each level's stages, waited for one at a time (medians):",
			);
			lines.push(
				`  ${"Level".padEnd(7)}${"Frame".padStart(9)}${shown.map((s) => STAGE_SHORT[s].padStart(10)).join("")}${"Total".padStart(9)}`,
			);
			for (const r of result.quality) {
				const cells = shown.map((s) => {
					const x = rowsOf(r).find((y) => y.stage === s);
					return (x ? msText(x.median) : "–").padStart(10);
				});
				lines.push(
					`  ${String(r.level).padEnd(7)}${msText(r.median).padStart(9)}${cells.join("")}${msText(totalOf(r).median).padStart(9)}`,
				);
			}
		}
		lines.push("");
		lines.push("What each level draws:");
		for (const r of result.quality) {
			lines.push(`  Level ${String(r.level).padEnd(3)} ${levelSettings(r)}`);
			if (r.adds.length > 0) lines.push(`            adds ${r.adds.join(", ")}`);
		}
	}
	return lines.join("\n");
}

/**
 * Where the camera stands and which way it looks, as the view's corner shows
 * it. This camera never rolls.
 */
export interface CameraPose {
	/** The eye, in studs. */
	position: [number, number, number];
	/**
	 * In degrees. X: above level (+) or below it (-). Y: turned left about the
	 * vertical, 0 looking down -Z, as Roblox's camera does.
	 */
	rotation: [number, number];
	/** How far ahead of the eye the point it orbits is, in studs. */
	orbit: number;
}

/** A turn in degrees, from -180 (left out) to 180. */
function wrapDegrees(d: number): number {
	let y = d % 360;
	if (y > 180) y -= 360;
	if (y <= -180) y += 360;
	return y;
}

/** The pose of a camera at `eye` looking at `at`: the orbit is the distance between them. */
export function poseFromEyeAt(eye: readonly number[], at: readonly number[]): CameraPose {
	const d = [eye[0] - at[0], eye[1] - at[1], eye[2] - at[2]];
	const orbit = Math.max(1e-3, Math.hypot(d[0], d[1], d[2]));
	const pitch = Math.asin(Math.max(-1, Math.min(1, d[1] / orbit)));
	const yaw = Math.atan2(d[0], d[2]);
	return {
		position: [eye[0], eye[1], eye[2]],
		rotation: [(-pitch * 180) / Math.PI, wrapDegrees((yaw * 180) / Math.PI)],
		orbit,
	};
}

/** One decimal, and no "-0.0". */
const tenth = (v: number) => (Math.abs(v) < 0.05 ? 0 : v).toFixed(1);

/** A pose as a report's camera line says it, which `parseCameraPose` reads back. */
export function poseText(p: CameraPose): string {
	return `position ${p.position.map(tenth).join(", ")}; rotation X ${tenth(p.rotation[0])}°, Y ${tenth(p.rotation[1])}°; ${tenth(p.orbit)} studs from what it orbits`;
}

const NUM = String.raw`(-?\d+(?:\.\d+)?)`;
const SEP = String.raw`\s*,\s*`;
const TRIPLE = `${NUM}${SEP}${NUM}${SEP}${NUM}`;
/** "position x, y, z; rotation X a°, Y b°; d studs": a report's camera line, and Copy report's. */
const AS_REPORT = new RegExp(
	String.raw`position\s*\(?\s*${TRIPLE}\s*\)?\s*[;,]?\s*rotation\s*X\s*${NUM}\s*°?\s*,?\s*Y\s*${NUM}\s*°?(?:\s*,?\s*Z\s*-?[\d.]+\s*°?)?(?:\s*;\s*${NUM}\s*studs)?`,
	"i",
);
/** "eye (x, y, z) · looking at (x, y, z)": profiles before 1.1.0-canary.156. */
const AS_EYE_AT = new RegExp(
	String.raw`eye\s*\(\s*${TRIPLE}\s*\)\s*·?\s*looking at\s*\(\s*${TRIPLE}\s*\)`,
	"i",
);
/** "X a°  Y b°  Z 0.0°" then "x, y, z": the view's corner, copied. */
const AS_CORNER = new RegExp(
	String.raw`X\s*${NUM}\s*°\s*Y\s*${NUM}\s*°(?:\s*Z\s*-?[\d.]+\s*°)?\s*${TRIPLE}`,
	"i",
);

/**
 * A pose from text pasted in: a report's camera line, old or new, or the
 * view's corner. Null where none of them is in it. The orbit is `orbit`
 * where the text does not give one.
 */
export function parseCameraPose(text: string, orbit = 60): CameraPose | null {
	const n = Number;
	const report = AS_REPORT.exec(text);
	if (report) {
		const [, x, y, z, rx, ry, d] = report;
		return {
			position: [n(x), n(y), n(z)],
			rotation: [n(rx), wrapDegrees(n(ry))],
			orbit: d !== undefined ? Math.max(1e-3, n(d)) : orbit,
		};
	}
	const eyeAt = AS_EYE_AT.exec(text);
	if (eyeAt) {
		const v = eyeAt.slice(1).map(n);
		return poseFromEyeAt(v.slice(0, 3), v.slice(3, 6));
	}
	const corner = AS_CORNER.exec(text);
	if (corner) {
		const [, rx, ry, x, y, z] = corner;
		return { position: [n(x), n(y), n(z)], rotation: [n(rx), wrapDegrees(n(ry))], orbit };
	}
	return null;
}

/** A profile's pose: its own numbers, or read from its camera line where it is older. */
export function profilePose(result: ProfileResult): CameraPose | null {
	return result.facts.pose ?? parseCameraPose(result.facts.camera ?? "");
}

/** What a results file says it holds. */
const PROFILE_FILE = "roswaal-profile";

/** A profile as a results file: JSON, its unmeasured numbers kept as "NaN" and the like. */
export function profileJson(result: ProfileResult): string {
	return JSON.stringify(
		{ kind: PROFILE_FILE, format: 1, result },
		(_k, v) => (typeof v === "number" && !Number.isFinite(v) ? String(v) : v),
		1,
	);
}

/** A profile's file name, to the second, as two can be taken in a minute: roswaal-profile-webgpu-2026-12-01T13-40-12.json. */
export function profileFileName(result: ProfileResult): string {
	const renderer = result.facts.renderer.replace(/[^A-Za-z0-9]+/g, "").toLowerCase();
	const at = (result.facts.takenAt ?? new Date().toISOString()).slice(0, 19).replace(/:/g, "-");
	return `roswaal-profile${renderer ? `-${renderer}` : ""}-${at}.json`;
}

/** A results file read back, or why it cannot be. */
export function readProfileFile(text: string): { result: ProfileResult } | { error: string } {
	let file: unknown;
	try {
		file = JSON.parse(text, (_k, v) =>
			v === "NaN" ? Number.NaN : v === "Infinity" ? Infinity : v === "-Infinity" ? -Infinity : v,
		);
	} catch {
		return { error: "It is not JSON." };
	}
	const f = file as { kind?: unknown; result?: Partial<ProfileResult> } | null;
	if (f?.kind !== PROFILE_FILE)
		return {
			error:
				(file as { benchmark?: unknown } | null)?.benchmark !== undefined
					? "It is a Benchmark's results, not a profile's."
					: f?.kind === "roswaal-ab"
						? "It is an A/B's results, not a profile's: its report is in the file."
						: f?.kind === "roswaal-settings-profile"
							? "It is a settings profile: import it from Settings › Benchmark."
							: "It is not a Roswaal profile.",
		};
	const r = f.result;
	if (
		!r ||
		typeof r.facts !== "object" ||
		!r.baseline ||
		!r.frame ||
		!Array.isArray(r.stages) ||
		!Array.isArray(r.steps)
	)
		return { error: "The profile in it is not whole." };
	// Rows a later version added, empty where an older file has none.
	const lists = [
		"gpuStages",
		"base",
		"without",
		"resolution",
		"antialias",
		"depthPath",
		"precision",
		"moving",
		"quality",
	] as const;
	const whole = { ...r } as ProfileResult;
	for (const key of lists) if (!Array.isArray(whole[key])) (whole[key] as unknown[]) = [];
	whole.asSet ??= null;
	whole.stageTotal ??= { median: Number.NaN, p95: Number.NaN };
	whole.gpuStageTotal ??= { median: Number.NaN, p95: Number.NaN };
	if (typeof whole.clock !== "number") whole.clock = Number.NaN;
	return { result: whole };
}

/**
 * A profile's trail: each step it reaches, saved as it goes, so a page that
 * Safari closes mid-profile ("A problem repeatedly occurred") says on its
 * next load where it stopped, and how much GPU memory the view held then.
 */
export interface ProfileTrail {
	/** When the profile began (ISO). */
	started: string;
	/** Roswaal's version it ran on. */
	version: string;
	/** Views built since it began: the sweeps build the view again. */
	views: number;
	/** The steps reached, the last one last; at most TRAIL_STEPS. */
	steps: { step: string; done: number; of: number; ms: number; mb: number | null }[];
}

/** Where the trail is kept between page loads. */
export const TRAIL_KEY = "roswaal.profileTrail";
/** The steps a trail keeps: the latest. */
export const TRAIL_STEPS = 160;

/** `trail` with `step` reached `ms` after it began, the view holding `mb` MB then. */
export function trailStep(
	trail: ProfileTrail,
	step: string,
	done: number,
	of: number,
	ms: number,
	mb: number | null,
): ProfileTrail {
	const steps = [...trail.steps, { step, done, of, ms: Math.round(ms), mb }];
	return { ...trail, steps: steps.slice(-TRAIL_STEPS) };
}

/** A kept trail read back; null for none or one not understood. */
export function readTrail(text: string | null): ProfileTrail | null {
	if (!text) return null;
	try {
		const t = JSON.parse(text) as ProfileTrail;
		if (typeof t?.started !== "string" || !Array.isArray(t.steps) || t.steps.length === 0)
			return null;
		return t;
	} catch {
		return null;
	}
}

/** The last step a trail reached, as the Profiler says it. */
export function trailLast(trail: ProfileTrail): string {
	const last = trail.steps[trail.steps.length - 1];
	const mb = last.mb === null ? "" : `, ${last.mb} MB of GPU memory`;
	return `${last.step} (${last.done} of ${last.of}, ${Math.round(last.ms / 1000)} s in${mb})`;
}

/** A trail as text to copy: its head, then each step with its time and memory. */
export function trailText(trail: ProfileTrail): string {
	return [
		`Profile stopped: began ${trail.started} on ${trail.version}, ${trail.views} views built`,
		...trail.steps.map(
			(s) =>
				`${(s.ms / 1000).toFixed(1)} s  ${s.done}/${s.of}  ${s.step}${s.mb === null ? "" : `  ${s.mb} MB`}`,
		),
	].join("\n");
}
