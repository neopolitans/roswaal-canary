/**
 * The Profiler's A/B: the view as it was marked (A) and as it is now (B),
 * measured in turns at one camera -- A then B, then B then A, and so on --
 * so a tablet warming as it runs falls on both alike. Each round's B less
 * its A is a difference measured minutes apart from none; a difference is
 * called only where every round says the same way and it is more than the
 * timers' grain. See ViewportController.runAb. Here: what is compared, the
 * maths and the words, tested without a GPU.
 */

import { benchmarkSettings } from "../benchmark/result.js";
import {
	type CameraPose,
	msText,
	STAGE_LABELS,
	STAGES,
	type Stage,
	type StageFrame,
	stageRows,
	type Timed,
} from "./profile.js";
import { FEATURES, type RenderFeatures } from "./renderFeatures.js";

/** Rounds of an A/B: each A and B once, the order turned about each round. */
export const AB_ROUNDS = 6;
/** Frames timed in each turn. */
export const AB_FRAMES = 30;
/** Frames drawn after a turn's change and before its timing, for maps refilled and caches warmed. */
export const AB_SETTLE_FRAMES = 20;
/** The least difference called, in milliseconds: a fast GPU's timer steps are about 0.067. */
export const AB_FLOOR_MS = 0.15;

/** The view as one side has it: the Rendering panel's settings and Settings' Graphics. */
export interface AbSnapshot {
	render: { mode?: string; features: RenderFeatures } & Record<string, unknown>;
	options: object;
	/** "Automatic, Level 12" or "Level 21". */
	quality: string;
}

/** What B changed from A, each as "Light object grid: 4 → Off", Settings' first, then the switches. */
export function abChanges(a: AbSnapshot, b: AbSnapshot): string[] {
	const out: string[] = [];
	const sa = benchmarkSettings(a.options);
	const sb = benchmarkSettings(b.options);
	for (const name of Object.keys(sb))
		if (sa[name] !== sb[name]) out.push(`${name}: ${sa[name]} → ${sb[name]}`);
	if (a.quality !== b.quality && sa.Quality === sb.Quality)
		out.push(`Level drawn: ${a.quality} → ${b.quality}`);
	for (const info of FEATURES) {
		const was = !!a.render.features[info.key];
		const now = !!b.render.features[info.key];
		if (was !== now) out.push(`${info.label}: ${was ? "on" : "off"} → ${now ? "on" : "off"}`);
	}
	for (const key of Object.keys(b.render)) {
		if (key === "features" || key === "preset") continue;
		const was = a.render[key];
		const now = b.render[key];
		if (typeof now !== "object" && was !== now) out.push(`${key}: ${String(was)} → ${String(now)}`);
	}
	return out;
}

/** One side's turn at the camera: its frames as timed, and each stage's GPU time (the median of its frames). */
export interface AbTurn {
	side: "A" | "B";
	timed: Timed;
	stages: Partial<Record<Stage, number>>;
}

export function stageMedians(frames: readonly StageFrame[]): Partial<Record<Stage, number>> {
	return Object.fromEntries(stageRows(frames).map((r) => [r.stage, r.median]));
}

/** Each side as it was measured: its level, Graphics' settings, and switches changed from its level. */
export interface AbSide {
	quality: string;
	settings: Record<string, string>;
	switches: string[];
}

/** A finished A/B. */
export interface AbResult {
	facts: {
		version: string;
		renderer: string;
		gpu: string;
		gpuTimers: boolean;
		/** Whether the GPU reads ASTC, so Decals and Textures compressed (test) can work: from canary.297. */
		astc?: boolean;
		/** Whether the GPU draws into rg11b10ufloat, so 32-bit HDR targets (test) can work. */
		hdr32?: boolean;
		canvas: { width: number; height: number };
		camera: string;
		pose: CameraPose;
		/** When A was marked, and when the run began: ISO times. */
		markedAt: string;
		takenAt: string;
		userAgent: string;
	};
	/** What B changed from A: see abChanges. */
	changes: string[];
	a: AbSide;
	b: AbSide;
	rounds: number;
	frames: number;
	/** In the order measured: A B, B A, A B, ... */
	turns: AbTurn[];
	/** GPU errors seen during the run. */
	gpuErrors?: string[];
}

/** One thing compared: A's and B's typical times, B less A in each round, and what that says. */
export interface AbMeasure {
	label: string;
	a: number;
	b: number;
	/** B less A, the median over the rounds: negative where B is faster. */
	diff: number;
	/** The least and most of B less A over the rounds. */
	low: number;
	high: number;
	verdict: "B saves" | "B costs" | "no clear difference";
}

const median = (v: readonly number[]): number => {
	const s = [...v].sort((x, y) => x - y);
	const m = s.length >> 1;
	return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** The rounds' pairs: each round's A and B, whichever went first. */
function pairs(result: AbResult): [AbTurn, AbTurn][] {
	const out: [AbTurn, AbTurn][] = [];
	for (let i = 0; i + 1 < result.turns.length; i += 2) {
		const one = result.turns[i];
		const two = result.turns[i + 1];
		if (one.side === two.side) continue;
		out.push(one.side === "A" ? [one, two] : [two, one]);
	}
	return out;
}

function measure(
	label: string,
	ps: [AbTurn, AbTurn][],
	read: (t: AbTurn) => number | undefined,
): AbMeasure | null {
	const a: number[] = [];
	const b: number[] = [];
	const d: number[] = [];
	for (const [ta, tb] of ps) {
		const va = read(ta);
		const vb = read(tb);
		if (va === undefined || vb === undefined || !Number.isFinite(va) || !Number.isFinite(vb))
			return null;
		a.push(va);
		b.push(vb);
		d.push(vb - va);
	}
	if (d.length === 0) return null;
	const diff = median(d);
	const low = Math.min(...d);
	const high = Math.max(...d);
	// Called where every round went the same way, by more than the timers' grain.
	const clear = (low > 0 || high < 0) && Math.abs(diff) >= AB_FLOOR_MS;
	return {
		label,
		a: median(a),
		b: median(b),
		diff,
		low,
		high,
		verdict: !clear ? "no clear difference" : diff < 0 ? "B saves" : "B costs",
	};
}

/**
 * What the run found: the GPU's time (where it has timers), the frame, the
 * page's own time, then each stage either side drew.
 */
export function abMeasures(result: AbResult): AbMeasure[] {
	const ps = pairs(result);
	const out: (AbMeasure | null)[] = [];
	if (result.facts.gpuTimers) out.push(measure("GPU", ps, (t) => t.timed.gpuMs));
	out.push(measure("Frame", ps, (t) => t.timed.means?.wall ?? t.timed.median));
	out.push(measure("Page", ps, (t) => t.timed.cpuMs));
	for (const stage of STAGES) {
		// A stage one side has and the other has not: none the less, as 0 there.
		if (!result.turns.some((t) => t.stages[stage] !== undefined)) continue;
		out.push(measure(STAGE_LABELS[stage], ps, (t) => t.stages[stage] ?? 0));
	}
	return out.filter((m): m is AbMeasure => m !== null);
}

/** "B saves 1.10 ms (0.90 to 1.30 over 6 rounds)", or "no clear difference (−0.10 to +0.20)". */
export function abWords(m: AbMeasure, rounds: number): string {
	const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${msText(Math.abs(v))}`;
	if (m.verdict === "no clear difference")
		return `No clear difference (${signed(m.low)} to ${signed(m.high)} over ${rounds} rounds)`;
	const lo = Math.min(Math.abs(m.low), Math.abs(m.high));
	const hi = Math.max(Math.abs(m.low), Math.abs(m.high));
	return `${m.verdict} ${msText(Math.abs(m.diff))} (${msText(lo)} to ${msText(hi)} over ${rounds} rounds)`;
}

/** The A/B as text, for a report pasted anywhere. */
export function abReport(result: AbResult): string {
	const f = result.facts;
	const lines: string[] = [
		`Roswaal ${f.version} · A/B · ${f.renderer} · ${f.gpu} · ${f.canvas.width}×${f.canvas.height}`,
		`Camera: ${f.camera}`,
		...(f.astc === undefined
			? []
			: [`ASTC images: ${f.astc ? "read by this GPU" : "not read by this GPU"}`]),
		...(f.hdr32 === undefined
			? []
			: [`32-bit HDR targets: ${f.hdr32 ? "drawn by this GPU" : "not drawn by this GPU"}`]),
		`A, marked ${f.markedAt}: ${result.a.quality}`,
		`B, run ${f.takenAt}: ${result.b.quality}`,
		"B changes:",
		...result.changes.map((c) => `  ${c}`),
		`${result.rounds} rounds of ${result.frames} frames each side, A and B taking turns (A B, B A, ...); ${f.gpuTimers ? "times by the GPU's own timers where marked GPU" : "no GPU timers: frame times only"}.`,
		"",
		`  ${"".padEnd(24)}${"A".padStart(10)}${"B".padStart(10)}  B against A`,
	];
	for (const m of abMeasures(result))
		lines.push(
			`  ${m.label.padEnd(24)}${msText(m.a).padStart(10)}${msText(m.b).padStart(10)}  ${abWords(m, result.rounds)}`,
		);
	const half = abHalfFrames(result);
	if (half) lines.push("", half);
	if (result.gpuErrors?.length)
		lines.push("", "GPU errors:", ...result.gpuErrors.map((e) => `  ${e}`));
	return lines.join("\n");
}

/**
 * "Particles at half size: A 0 of 180 frames · B 180 of 180", where either
 * side drew any at half size (Particle resolution Half or Automatic), so a
 * run of Automatic shows whether it took half size at the camera. Null where neither did.
 */
export function abHalfFrames(result: AbResult): string | null {
	const sum = { A: { half: 0, frames: 0 }, B: { half: 0, frames: 0 } };
	for (const t of result.turns) {
		const h = t.timed.particlesHalf;
		if (!h) continue;
		sum[t.side].half += h.half;
		sum[t.side].frames += h.frames;
	}
	if (sum.A.half === 0 && sum.B.half === 0) return null;
	const side = (s: "A" | "B") => `${s} ${sum[s].half} of ${sum[s].frames} frames`;
	return `Particles at half size: ${side("A")} · ${side("B")}`;
}

const AB_FILE = "roswaal-ab";

/** An A/B as a results file: JSON, its unmeasured numbers kept as "NaN" and the like. */
export function abJson(result: AbResult): string {
	return JSON.stringify(
		{ kind: AB_FILE, format: 1, result },
		(_k, v) => (typeof v === "number" && !Number.isFinite(v) ? String(v) : v),
		1,
	);
}

/** roswaal-ab-webgpu-2026-12-03T12-40-12.json */
export function abFileName(result: AbResult): string {
	const renderer = result.facts.renderer.replace(/[^A-Za-z0-9]+/g, "").toLowerCase();
	const at = result.facts.takenAt.slice(0, 19).replace(/:/g, "-");
	return `roswaal-ab${renderer ? `-${renderer}` : ""}-${at}.json`;
}
