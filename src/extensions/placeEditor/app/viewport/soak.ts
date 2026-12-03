/**
 * The Profiler's soak: the view drawn without a break at one camera for
 * minutes, timed in windows, so a device that slows itself as it warms
 * shows when and by how much. See ViewportController.runSoak. Here: the
 * result, its summary and its words, tested without a GPU.
 */

import { type CameraPose, msText, STAGE_LABELS, type Stage, type Timed } from "./profile.js";

/** The lengths a soak is offered in, in minutes. */
export const SOAK_MINUTES = [5, 10, 20] as const;
/** Frames timed in each window: about a second at 60 a second. Windows follow one another with no gap. */
export const SOAK_FRAMES = 60;
/** How much slower than its first minute a minute must be to be called slower: 10%. */
export const SOAK_SLOWER = 0.1;

/** One window: when it began (seconds from the start), its frames as timed, its stages, and the level drawn. */
export interface SoakWindow {
	at: number;
	timed: Timed;
	stages: Partial<Record<Stage, number>>;
	level: number;
}

export interface SoakResult {
	facts: {
		version: string;
		renderer: string;
		gpu: string;
		gpuTimers: boolean;
		canvas: { width: number; height: number };
		camera: string;
		pose: CameraPose;
		takenAt: string;
		userAgent: string;
		quality: string;
		settings: Record<string, string>;
		switches: string[];
	};
	/** The length asked for, in minutes, and how long it ran, in seconds: less where it was stopped. */
	minutes: number;
	ran: number;
	windows: SoakWindow[];
	gpuErrors?: string[];
}

/** One minute of a soak: its windows' medians. */
export interface SoakMinute {
	minute: number;
	gpu?: number;
	frame: number;
	/** The lowest level drawn in it, where Automatic moved. */
	level: number;
	stages: Partial<Record<Stage, number>>;
}

const median = (v: readonly number[]): number => {
	const s = [...v].sort((x, y) => x - y);
	const m = s.length >> 1;
	return s.length === 0 ? Number.NaN : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** The soak a minute at a time: the GPU's time (where timed), the frame, and each stage, by their windows' medians. */
export function soakMinutes(result: SoakResult): SoakMinute[] {
	const by = new Map<number, SoakWindow[]>();
	for (const w of result.windows) {
		const m = Math.floor(w.at / 60);
		const list = by.get(m) ?? [];
		list.push(w);
		by.set(m, list);
	}
	return [...by.entries()]
		.sort(([a], [b]) => a - b)
		.map(([minute, ws]) => {
			const gpu = ws.map((w) => w.timed.gpuMs).filter((v): v is number => v !== undefined);
			const stageKeys = new Set(ws.flatMap((w) => Object.keys(w.stages) as Stage[]));
			return {
				minute,
				...(gpu.length > 0 ? { gpu: median(gpu) } : {}),
				frame: median(ws.map((w) => w.timed.means?.wall ?? w.timed.median)),
				level: Math.min(...ws.map((w) => w.level)),
				stages: Object.fromEntries(
					[...stageKeys].map((k) => [k, median(ws.map((w) => w.stages[k] ?? 0))]),
				),
			};
		});
}

/** What the soak found: the first minute against the last, and when it first ran 10% slower than its first. */
export interface SoakFinding {
	/** The GPU's time where timed, otherwise the frame's. */
	by: "GPU" | "frame";
	first: number;
	last: number;
	worst: number;
	/** The first minute 10% slower than the first, or null. */
	slowerFrom: number | null;
	/** The minutes Automatic drew a lower level than at the start, where it moved. */
	levelDropped: number | null;
}

export function soakFinding(result: SoakResult): SoakFinding | null {
	const minutes = soakMinutes(result);
	if (minutes.length === 0) return null;
	const gpu = result.facts.gpuTimers && minutes.every((m) => m.gpu !== undefined);
	const value = (m: SoakMinute) => (gpu ? (m.gpu ?? Number.NaN) : m.frame);
	const first = value(minutes[0]);
	const slower = minutes.find((m) => m.minute > 0 && value(m) > first * (1 + SOAK_SLOWER));
	const dropped = minutes.find((m) => m.level < minutes[0].level);
	return {
		by: gpu ? "GPU" : "frame",
		first,
		last: value(minutes[minutes.length - 1]),
		worst: Math.max(...minutes.map(value)),
		slowerFrom: slower ? slower.minute : null,
		levelDropped: dropped ? dropped.minute : null,
	};
}

const clock = (seconds: number) =>
	`${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/** The finding in a sentence or two. */
export function soakWords(result: SoakResult): string[] {
	const f = soakFinding(result);
	if (!f) return ["Nothing was measured."];
	const share = (v: number) =>
		`${v >= f.first ? "+" : "−"}${Math.abs(Math.round((v / f.first - 1) * 100))}%`;
	const out = [
		`${f.by === "GPU" ? "GPU" : "Frame"}: ${msText(f.first)} in the first minute, ${msText(f.last)} in the last (${share(f.last)}), ${msText(f.worst)} at worst.`,
		f.slowerFrom === null
			? "No minute was 10% slower than the first."
			: `First 10% slower than the first minute in minute ${f.slowerFrom + 1}.`,
	];
	if (f.levelDropped !== null)
		out.push(`Automatic drew a lower level from minute ${f.levelDropped + 1}.`);
	if (result.ran < result.minutes * 60 - 1)
		out.push(`Stopped after ${clock(result.ran)} of ${result.minutes}:00.`);
	return out;
}

/** The soak as text, a row a minute. */
export function soakReport(result: SoakResult): string {
	const f = result.facts;
	const minutes = soakMinutes(result);
	const stages = [...new Set(minutes.flatMap((m) => Object.keys(m.stages) as Stage[]))];
	const lines = [
		`Roswaal ${f.version} · Soak · ${f.renderer} · ${f.gpu} · ${f.canvas.width}×${f.canvas.height}`,
		`Camera: ${f.camera}`,
		`Taken ${f.takenAt}, ${result.minutes} minutes asked, ${clock(result.ran)} run: ${f.quality}${f.switches.length > 0 ? `, ${f.switches.join(", ")}` : ""}`,
		...soakWords(result),
		"",
		`  ${"Minute".padEnd(8)}${(f.gpuTimers ? "GPU" : "").padStart(10)}${"Frame".padStart(10)}${"Level".padStart(7)}${stages.map((s) => STAGE_LABELS[s].slice(0, 14).padStart(16)).join("")}`,
	];
	for (const m of minutes)
		lines.push(
			`  ${String(m.minute + 1).padEnd(8)}${(m.gpu !== undefined ? msText(m.gpu) : "").padStart(10)}${msText(m.frame).padStart(10)}${String(m.level).padStart(7)}${stages.map((s) => msText(m.stages[s] ?? 0).padStart(16)).join("")}`,
		);
	if (result.gpuErrors?.length)
		lines.push("", "GPU errors:", ...result.gpuErrors.map((e) => `  ${e}`));
	return lines.join("\n");
}

const SOAK_FILE = "roswaal-soak";

export function soakJson(result: SoakResult): string {
	return JSON.stringify(
		{ kind: SOAK_FILE, format: 1, result },
		(_k, v) => (typeof v === "number" && !Number.isFinite(v) ? String(v) : v),
		1,
	);
}

/** roswaal-soak-webgpu-2026-12-03T12-40-12.json */
export function soakFileName(result: SoakResult): string {
	const renderer = result.facts.renderer.replace(/[^A-Za-z0-9]+/g, "").toLowerCase();
	const at = result.facts.takenAt.slice(0, 19).replace(/:/g, "-");
	return `roswaal-soak${renderer ? `-${renderer}` : ""}-${at}.json`;
}
