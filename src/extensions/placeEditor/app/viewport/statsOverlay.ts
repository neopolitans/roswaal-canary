/**
 * The stats overlay over the place's view, as Studio's Shift+F2 shows its
 * render stats, and a recorder that logs it over a flight for export.
 *
 * The controller hands over a snapshot of what the renderer already measures
 * (statsSnapshot), four times a second. This formats it, works out what was
 * drawn again and what happened between two snapshots, and keeps the
 * recording. Nothing here asks the renderer for more than it measures anyway:
 * showing the overlay changes neither what is drawn nor how often the GPU is
 * timed, so the numbers are the view's as it is used. Pure, so it is tested
 * without a GPU or a page.
 */

import { BROWSER_CAP_HINT } from "./browserCap.js";
import { shortCount } from "./heaviest.js";
import { STAGE_SHORT, STAGES, type StageFrame, spread } from "./profile.js";
import { RENDER_MODES, type RenderMode } from "./view.js";

/**
 * The views the overlay switches between, with the short name on each
 * button. The short name is a word of the full one (RENDER_MODES'), which is
 * the button's accessible name, so a spoken "Shadow" finds it.
 */
export const OVERLAY_VIEWS: readonly (readonly [RenderMode, string])[] = [
	["lit", "Final"],
	["lights", "Light"],
	["skyPath", "Sky"],
	["reflections", "Reflect"],
	["glowArea", "Glow"],
	["haze", "Haze"],
	["sunMaps", "Shadow"],
];

/** A switcher button: its view, its short and full names, and whether it is the view shown. */
export interface OverlayViewButton {
	mode: RenderMode;
	short: string;
	label: string;
	pressed: boolean;
}

/** The overlay's view buttons for the view chosen: the same mode Inspect's tiles show. */
export function overlayViewButtons(chosen: RenderMode): OverlayViewButton[] {
	const names = new Map(RENDER_MODES);
	return OVERLAY_VIEWS.map(([mode, short]) => ({
		mode,
		short,
		label: names.get(mode) ?? short,
		pressed: mode === chosen,
	}));
}

/** How often the overlay reads the view, and the recorder takes a sample. */
export const STATS_TICK_MS = 250;
/** The longest recording: ten minutes, about 2,400 samples. */
export const RECORD_MAX_MS = 10 * 60_000;
export const RECORD_MAX_SAMPLES = RECORD_MAX_MS / STATS_TICK_MS;
/** A stage's GPU time older than this was not timed in the last second: shown, marked stale. */
export const STAGE_FRESH_MS = 1000;
/** How long the camera stays put before the steady-view hint shows. */
export const STILL_HINT_MS = 10_000;
/** Where the overlay's being shown is kept between visits. */
export const STATS_OVERLAY_KEY = "roswaal.statsOverlay";

/**
 * What the view has done since it was made, counted: the renderer's own
 * counts (see view.ts's Redrawn) and the controller's. Differences between
 * two snapshots are what happened between them.
 */
export interface WorkCounts {
	/** Near sky maps redrawn: a refill finished. */
	nearMaps: number;
	/** Near sky map refills begun, where the renderer counts them (WebGPU). */
	nearBegun: number;
	/** The whole place's sky maps redrawn. */
	farMaps: number;
	/** The sun's maps redrawn. */
	sunMaps: number;
	/** Light object grid cells filled. */
	lightGrid: number;
	/** Lighting cells and coarse cells found again. */
	cells: number;
	/** Reflection cube faces drawn. */
	probeFaces: number;
	/** Display frames let go because the GPU was two frames behind: see GpuQueue. */
	behind: number;
}

/** No work yet: what a view without counts says. */
export const NO_WORK: WorkCounts = {
	nearMaps: 0,
	nearBegun: 0,
	farMaps: 0,
	sunMaps: 0,
	lightGrid: 0,
	cells: 0,
	probeFaces: 0,
	behind: 0,
};

/** One reading of the view: what the overlay shows, and the recorder keeps. */
export interface StatsSnapshot {
	/** performance.now() when it was read. */
	at: number;
	/** The page was hidden when it was read. */
	hidden: boolean;
	/** The browser held frames at 30 Hz, as Low Power Mode does: see browserCap.ts. Absent in older recordings. */
	browserCap?: boolean;
	renderer: "WebGPU" | "WebGL2" | null;
	frame: {
		/** Frames drawn in the last second. */
		fps: number;
		/** Their times, in ms: median and 95th percentile. */
		median: number;
		p95: number;
		/** The page's time issuing a frame, median. */
		cpu: number;
		/** The GPU's time for a frame, median; NaN where it is not timed. */
		gpu: number;
	};
	/** How often the GPU is timed now: see RenderView.setTimers. "none": the renderer has no timers. */
	timers: "every" | "sampled" | "off" | "none";
	/** The frame rate setting, as Settings names it: "VSync", "Steady ÷2", "30". */
	cap: string;
	/** Render scale Dynamic's share of the pixels across, and Dynamic optimization's savings taken; null with both off. */
	dynamic: { share: number; savings: number } | null;
	level: number;
	auto: boolean;
	/** The share of the screen's own pixels across the place is drawn at. */
	scale: number;
	/** Drawn smaller for a fast move now: see motionScale.ts. */
	moving?: boolean;
	/** The size the place is drawn at, in pixels. */
	resolution: [number, number];
	/** "full" or "lean", or WebGL2's depth kind. */
	depth: string;
	/** Sky light reach, in studs; 0, unlimited. */
	skyReach: number;
	antialias: string;
	/** The last timed frame's GPU time by stage, and how long ago it was read; null, none timed. */
	stages: StageFrame | null;
	stagesAge: number;
	work: WorkCounts;
	/** Pipelines still building; null where the renderer does not say. */
	building: number | null;
	draws: number;
	triangles: number;
	instances: number;
	/** The glow rectangle's share of the screen; null where nothing glows. */
	glowArea: number | null;
	/** Assets: waiting, on the GPU, failed; null while the place needs none. */
	assets: { queued: number; live: number; failed: number } | null;
	/** GPU memory the view holds, estimated, in bytes; null where it is not estimated. */
	memory: number | null;
	camera: { position: [number, number, number]; rotation: [number, number] };
}

/** `now`'s counts less `was`'s: what was done between them. */
export function workSince(was: WorkCounts, now: WorkCounts): WorkCounts {
	const out = { ...NO_WORK };
	for (const key of Object.keys(NO_WORK) as (keyof WorkCounts)[])
		out[key] = Math.max(0, now[key] - was[key]);
	return out;
}

/** The frame times over the last second, from the frames' intervals and timers. */
export function frameFigures(
	samples: readonly { interval: number; page: number; gpu: number }[],
): Omit<StatsSnapshot["frame"], "fps"> {
	const times = spread(samples.map((s) => s.interval));
	return {
		median: times.median,
		p95: times.p95,
		cpu: spread(samples.map((s) => s.page)).median,
		gpu: spread(samples.map((s) => s.gpu)).median,
	};
}

/** One line of the overlay; `stale` lines are drawn dimmed. */
export interface OverlayLine {
	text: string;
	stale?: boolean;
}

export interface OverlayGroup {
	title: string;
	lines: OverlayLine[];
}

/** The steady-view hint: how long the camera has been still, and the GPU's change since its first still second. */
export interface StillHint {
	stillMs: number;
	drift: number;
}

const ms = (v: number) => (Number.isFinite(v) ? v.toFixed(1) : "–");
const join = (parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" · ");

/** Why there are no GPU times, in a few words. */
function untimed(s: StatsSnapshot): string {
	if (s.timers === "none")
		return s.renderer === "WebGL2" ? "not timed in WebGL2" : "not timed here";
	if (s.timers === "off") return "timers off";
	return "none yet";
}

/** The overlay's groups, as Studio's render stats group theirs. `secondAgo`: the snapshot about a second before, for the work done since. */
export function overlayGroups(
	s: StatsSnapshot,
	secondAgo: StatsSnapshot | null,
	still: StillHint | null = null,
): OverlayGroup[] {
	const f = s.frame;
	const work = secondAgo ? workSince(secondAgo.work, s.work) : NO_WORK;
	const timed = Number.isFinite(f.gpu);
	const frame: OverlayLine[] = [
		f.fps === 0
			? { text: "Idle: nothing drawn", stale: true }
			: { text: `${f.fps} fps · ${ms(f.median)} ms · p95 ${ms(f.p95)}` },
		{ text: `CPU ${ms(f.cpu)} · GPU ${timed ? `${ms(f.gpu)} ms` : untimed(s)}` },
		{
			text: join([
				s.cap,
				s.dynamic &&
					`Dynamic ${Math.round(s.dynamic.share * 100)}%${s.dynamic.savings > 0 ? `, ${s.dynamic.savings} saving${s.dynamic.savings === 1 ? "" : "s"}` : ""}`,
			]),
		},
	];
	if (s.browserCap && f.fps > 0) frame.push({ text: BROWSER_CAP_HINT });
	if (work.behind > 0) frame.push({ text: `GPU behind: ${work.behind} frames let go` });
	if (still)
		frame.push({
			text: `Still ${Math.floor(still.stillMs / 1000)} s: GPU ${still.drift >= 0 ? "+" : ""}${ms(still.drift)} ms (throttling hint)`,
		});

	const config: OverlayLine[] = [
		{
			text: join([s.renderer ?? "No renderer", `Level ${s.level}${s.auto ? " (Automatic)" : ""}`]),
		},
		{
			text: join([
				`Scale ${Math.round(s.scale * 100)}%${s.moving ? " (moving)" : ""}`,
				`${s.resolution[0]}×${s.resolution[1]}`,
				s.antialias,
			]),
		},
		{
			text: join([
				s.depth && `Depth ${s.depth}`,
				`Sky reach ${s.skyReach > 0 ? s.skyReach : "Unlimited"}`,
			]),
		},
	];

	const stages: OverlayLine[] = [];
	const shown = s.stages ? STAGES.filter((k) => s.stages?.[k] !== undefined) : [];
	if (shown.length === 0) stages.push({ text: untimed(s), stale: true });
	else {
		const stale = s.stagesAge > STAGE_FRESH_MS;
		const parts = shown.map((k) => `${STAGE_SHORT[k]} ${ms(s.stages?.[k] ?? Number.NaN)}`);
		// Two a line, so the card stays narrow.
		for (let i = 0; i < parts.length; i += 2)
			stages.push({ text: join(parts.slice(i, i + 2)), stale });
		if (stale) stages.push({ text: `stale: ${Math.round(s.stagesAge / 1000)} s old`, stale: true });
	}

	const drawn: OverlayLine[] = [
		{
			text: join([
				`Near maps ${work.nearMaps}${work.nearBegun > 0 ? ` (${work.nearBegun} begun)` : ""}`,
				`Far maps ${work.farMaps}`,
			]),
		},
		{ text: join([`Sun maps ${work.sunMaps}`, `Light grid ${shortCount(work.lightGrid)}`]) },
		{ text: join([`Cells ${work.cells}`, `Reflections ${work.probeFaces}`]) },
		{ text: `Pipelines building ${s.building ?? "–"}` },
	];

	const scene: OverlayLine[] = [
		{
			text: join([
				`${shortCount(s.draws)} draws`,
				`${shortCount(s.triangles)} tris`,
				`${shortCount(s.instances)} inst`,
			]),
		},
		...(s.glowArea !== null
			? [{ text: `Glow ${(s.glowArea * 100).toFixed(s.glowArea < 0.1 ? 1 : 0)}%` }]
			: []),
	];

	const assets: OverlayLine[] = [
		s.assets
			? {
					text: join([
						`${s.assets.queued} queued`,
						`${s.assets.live} live`,
						`${s.assets.failed} failed`,
					]),
				}
			: { text: "None needed", stale: true },
		...(s.memory !== null ? [{ text: `GPU memory ${mb(s.memory)} MB` }] : []),
	];

	return [
		{ title: "Frame", lines: frame },
		{ title: "Config", lines: config },
		{ title: "GPU stages", lines: stages },
		{ title: "This second", lines: drawn },
		{ title: "Scene", lines: scene },
		{ title: "Assets", lines: assets },
	];
}

/** Bytes as whole megabytes. */
const mb = (bytes: number) => Math.round(bytes / (1024 * 1024));

/** Where the camera is, rounded so a still camera reads the same each time. */
function poseKey(c: StatsSnapshot["camera"]): string {
	return [...c.position, ...c.rotation].map((v) => v.toFixed(1)).join(",");
}

/**
 * The steady-view hint. Safari says nothing of the device's temperature; what
 * can be seen is the same view getting slower. Once the camera has been
 * still for STILL_HINT_MS while frames are drawn and the GPU is timed, the
 * GPU's time now against its time over the first still second. A hint that
 * throttling may be setting in, not a measurement of it: particles or a
 * refill finishing move it too.
 */
export class StillWatch {
	private key = "";
	private since = 0;
	private base = Number.NaN;

	feed(s: StatsSnapshot): StillHint | null {
		const key = poseKey(s.camera);
		if (key !== this.key) {
			this.key = key;
			this.since = s.at;
			this.base = Number.NaN;
			return null;
		}
		const stillMs = s.at - this.since;
		const gpu = s.frame.fps > 0 ? s.frame.gpu : Number.NaN;
		if (!Number.isFinite(gpu)) return null;
		// The median over the second that ends a second after the camera stopped.
		if (Number.isNaN(this.base)) {
			if (stillMs >= 1000) this.base = gpu;
			return null;
		}
		return stillMs >= STILL_HINT_MS ? { stillMs, drift: gpu - this.base } : null;
	}
}

/** What happened between two snapshots, in words: the recorder's events column. */
export function eventsBetween(was: StatsSnapshot, now: StatsSnapshot): string[] {
	const out: string[] = [];
	const w = workSince(was.work, now.work);
	const times = (n: number) => (n > 1 ? ` ×${n}` : "");
	if (w.nearBegun > 0) out.push(`near refill started${times(w.nearBegun)}`);
	if (w.nearMaps > 0) out.push(`near refill finished${times(w.nearMaps)}`);
	if (w.cells > 0) out.push(`cells refill${times(w.cells)}`);
	// The sun's maps and the light grid are redrawn on most moving frames:
	// their counts are columns of their own, not events.
	if (was.level !== now.level || was.auto !== now.auto)
		out.push(`level ${was.level} → ${now.level}${now.auto ? " (Automatic)" : ""}`);
	const share = (s: StatsSnapshot) => s.dynamic?.share ?? 1;
	const savings = (s: StatsSnapshot) => s.dynamic?.savings ?? 0;
	if (share(was) !== share(now))
		out.push(`Dynamic step ${Math.round(share(was) * 100)}% → ${Math.round(share(now) * 100)}%`);
	if (savings(was) !== savings(now)) out.push(`Dynamic savings ${savings(was)} → ${savings(now)}`);
	const live = (s: StatsSnapshot) => s.assets?.live ?? 0;
	if (live(now) > live(was)) out.push(`assets arrived +${live(now) - live(was)}`);
	if (was.building !== null && now.building !== null && now.building < was.building)
		out.push(`pipelines built ${was.building - now.building}`);
	if (was.hidden !== now.hidden) out.push(now.hidden ? "page hidden" : "page shown");
	if (!!was.browserCap !== !!now.browserCap)
		out.push(now.browserCap ? "capped at 30 Hz by the browser" : "browser cap gone");
	return out;
}

/** One recorded sample: the snapshot's numbers, the work done since the last, and what happened. */
export interface RecordedSample {
	/** Milliseconds since the recording began. */
	t: number;
	camera: StatsSnapshot["camera"];
	hidden: boolean;
	fps: number;
	frameMedian: number;
	frameP95: number;
	cpu: number;
	gpu: number;
	timers: StatsSnapshot["timers"];
	cap: string;
	dynamicShare: number | null;
	dynamicSavings: number | null;
	level: number;
	auto: boolean;
	scale: number;
	width: number;
	height: number;
	depth: string;
	skyReach: number;
	antialias: string;
	/** The GPU's stage times, where the last timed frame is under STAGE_FRESH_MS old; otherwise empty. */
	stages: StageFrame;
	stagesAge: number;
	/** Work done since the sample before. */
	work: WorkCounts;
	building: number | null;
	draws: number;
	triangles: number;
	instances: number;
	glowArea: number | null;
	queued: number | null;
	live: number | null;
	failed: number | null;
	memory: number | null;
	events: string[];
}

/** What a recording's file says it holds. */
export const RECORDING_KIND = "roswaal-stats-recording";

/**
 * A recording of the overlay's numbers: a sample each STATS_TICK_MS, up to
 * RECORD_MAX_MS. Notes (the page hidden or shown, said by the page's own
 * event as it happens) go with the next sample, as a timer stops while the
 * page is hidden.
 */
export class StatsRecorder {
	readonly samples: RecordedSample[] = [];
	/** When it began: performance.now(), and the wall clock as an ISO time. */
	private from = Number.NaN;
	started = "";
	private last: StatsSnapshot | null = null;
	private notes: string[] = [];
	/** It stopped by itself at the cap. */
	capped = false;

	constructor(readonly maxSamples = RECORD_MAX_SAMPLES) {}

	begin(first: StatsSnapshot, wall: string): void {
		this.from = first.at;
		this.started = wall;
		this.last = null;
		this.add(first);
	}

	/** Something the page said happened, for the next sample. */
	note(event: string): void {
		this.notes.push(event);
	}

	/** Milliseconds from the first sample to the last. */
	get elapsed(): number {
		const last = this.samples.at(-1);
		return last ? last.t : 0;
	}

	/** The sample for `s`; false once the recording is full, when nothing more is kept. */
	add(s: StatsSnapshot): boolean {
		if (this.samples.length >= this.maxSamples) {
			this.capped = true;
			return false;
		}
		const was = this.last;
		const events = was ? eventsBetween(was, s) : ["recording started"];
		// A page event already said what the snapshots show: once is enough.
		for (const n of this.notes.splice(0)) if (!events.includes(n)) events.push(n);
		const fresh = s.stages && s.stagesAge <= STAGE_FRESH_MS ? s.stages : {};
		this.samples.push({
			t: Math.round(s.at - this.from),
			camera: s.camera,
			hidden: s.hidden,
			fps: s.frame.fps,
			frameMedian: s.frame.median,
			frameP95: s.frame.p95,
			cpu: s.frame.cpu,
			gpu: s.frame.gpu,
			timers: s.timers,
			cap: s.cap,
			dynamicShare: s.dynamic?.share ?? null,
			dynamicSavings: s.dynamic?.savings ?? null,
			level: s.level,
			auto: s.auto,
			scale: s.scale,
			width: s.resolution[0],
			height: s.resolution[1],
			depth: s.depth,
			skyReach: s.skyReach,
			antialias: s.antialias,
			stages: { ...fresh },
			stagesAge: s.stagesAge,
			work: was ? workSince(was.work, s.work) : { ...NO_WORK },
			building: s.building,
			draws: s.draws,
			triangles: s.triangles,
			instances: s.instances,
			glowArea: s.glowArea,
			queued: s.assets?.queued ?? null,
			live: s.assets?.live ?? null,
			failed: s.assets?.failed ?? null,
			memory: s.memory,
			events,
		});
		this.last = s;
		if (this.samples.length >= this.maxSamples) this.capped = true;
		return true;
	}

	/** The recording as a file: JSON, which writes unmeasured numbers (NaN, a stage never timed) as null. */
	toJson(head: { version: string; userAgent: string }): string {
		return JSON.stringify({
			kind: RECORDING_KIND,
			format: 1,
			...head,
			started: this.started,
			tickMs: STATS_TICK_MS,
			capped: this.capped,
			samples: this.samples,
		});
	}

	/** The numeric columns as CSV, a row a sample; unmeasured cells empty. */
	toCsv(): string {
		const rows = [CSV_COLUMNS.map(([name]) => name).join(",")];
		for (const s of this.samples)
			rows.push(
				CSV_COLUMNS.map(([, get]) => {
					const v = get(s);
					return v === null || !Number.isFinite(v) ? "" : String(round(v));
				}).join(","),
			);
		return `${rows.join("\n")}\n`;
	}
}

/** Three decimals at most: a CSV of 2,400 rows stays readable. */
const round = (v: number) => Math.round(v * 1000) / 1000;
const flag = (b: boolean) => (b ? 1 : 0);

/** The CSV's columns: a name, and the number it takes from a sample. */
const CSV_COLUMNS: [string, (s: RecordedSample) => number | null][] = [
	["t_ms", (s) => s.t],
	["cam_x", (s) => s.camera.position[0]],
	["cam_y", (s) => s.camera.position[1]],
	["cam_z", (s) => s.camera.position[2]],
	["rot_x", (s) => s.camera.rotation[0]],
	["rot_y", (s) => s.camera.rotation[1]],
	["hidden", (s) => flag(s.hidden)],
	["fps", (s) => s.fps],
	["frame_median_ms", (s) => s.frameMedian],
	["frame_p95_ms", (s) => s.frameP95],
	["cpu_ms", (s) => s.cpu],
	["gpu_ms", (s) => s.gpu],
	["level", (s) => s.level],
	["auto", (s) => flag(s.auto)],
	["scale", (s) => s.scale],
	["width", (s) => s.width],
	["height", (s) => s.height],
	["sky_reach", (s) => s.skyReach],
	["dynamic_share", (s) => s.dynamicShare],
	["dynamic_savings", (s) => s.dynamicSavings],
	...STAGES.map((k): [string, (s: RecordedSample) => number | null] => [
		`gpu_${k}_ms`,
		(s) => s.stages[k] ?? null,
	]),
	["stages_age_ms", (s) => s.stagesAge],
	["near_maps", (s) => s.work.nearMaps],
	["near_begun", (s) => s.work.nearBegun],
	["far_maps", (s) => s.work.farMaps],
	["sun_maps", (s) => s.work.sunMaps],
	["light_grid", (s) => s.work.lightGrid],
	["cells", (s) => s.work.cells],
	["reflections", (s) => s.work.probeFaces],
	["gpu_behind", (s) => s.work.behind],
	["building", (s) => s.building],
	["draws", (s) => s.draws],
	["triangles", (s) => s.triangles],
	["instances", (s) => s.instances],
	["glow_area", (s) => s.glowArea],
	["queued", (s) => s.queued],
	["live", (s) => s.live],
	["failed", (s) => s.failed],
	["memory_mb", (s) => (s.memory === null ? null : s.memory / (1024 * 1024))],
	["events", (s) => s.events.length],
];

/** A recording's file name, to the second: roswaal-stats-2026-12-05T13-40-12.json. */
export function recordingFileName(started: string, ext: "json" | "csv"): string {
	return `roswaal-stats-${started.slice(0, 19).replace(/:/g, "-")}.${ext}`;
}

/** "1:05" for the overlay's recording line. */
export function clockText(ms: number): string {
	const s = Math.floor(ms / 1000);
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Whether the overlay was left shown, where the browser keeps it. */
export function overlayKept(): boolean {
	try {
		return localStorage.getItem(STATS_OVERLAY_KEY) === "on";
	} catch {
		return false;
	}
}

export function keepOverlay(on: boolean): void {
	try {
		if (on) localStorage.setItem(STATS_OVERLAY_KEY, "on");
		else localStorage.removeItem(STATS_OVERLAY_KEY);
	} catch {
		// Not kept: hidden at the next visit.
	}
}
