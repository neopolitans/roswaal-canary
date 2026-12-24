/**
 * What the memory bar says: the system's memory in use, the 3D view's part and
 * the total, each only as far as it is known. Apart from the bar that draws it
 * (`MemoryUsage.tsx`), so every case can be tested.
 *
 * - **In use** and an exact total come from the daemon, on this computer.
 * - A browser alone gives at most a rough total: `navigator.deviceMemory`,
 *   Chromium's, a power of two and no higher than 8 or, since 2026, 32.
 * - **The 3D view's part** is the Profiler's estimate (`gpuMemory.ts`). The
 *   page's own memory is not in it: the one figure a browser gives without
 *   isolation, `performance.memory`, is rounded, up to 20 minutes old, and
 *   leaves out what is not JavaScript's.
 */

import type { PageSystem, SystemMemory } from "../../app/api.js";

const GB = 1024 ** 3;
const MB = 1024 ** 2;

/** The share of the memory in use past which the bar says so in words. */
export const NEARLY_FULL = 0.9;

export interface MemoryFacts {
	/** The daemon's figures; null where there are none; undefined while they are asked for. */
	system: SystemMemory | null | undefined;
	/** navigator.deviceMemory, in GB; null where the browser does not say. */
	rough: number | null;
	/** The 3D view's estimate, in bytes; null with no view open. */
	view: number | null;
}

export interface MemoryFigures {
	/** The bar's filled shares, 0 to 1, `view` a part of `used`; null where the use is not known. */
	bar: { used: number; view: number } | null;
	/** Beside the heading: how full, in words. Empty where that is not known. */
	state: string;
	full: boolean;
	parts: { id: "used" | "view" | "total"; label: string; value: string }[];
	/** The bar's value as a screen reader says it. */
	spoken: string;
}

/** Bytes in GB to one place, `16` rather than `16.0`. */
export function gbText(bytes: number): string {
	return `${Number((bytes / GB).toFixed(1))} GB`;
}

/** The view's estimate: "about 330 MB", and in GB from one up. To 10 MB, as it is an estimate. */
export function viewText(bytes: number | null): string {
	if (bytes === null) return "closed";
	const mb = Math.round(bytes / MB / 10) * 10;
	if (mb < 10) return "under 10 MB";
	return mb < 1000 ? `about ${mb} MB` : `about ${gbText(bytes)}`;
}

/** A browser's rough total. From 8 up it may be the most the browser says, whatever there is. */
export function roughText(gb: number | null): string {
	if (gb === null) return "not known";
	return gb === 8 || gb >= 32 ? `${gb} GB or more` : `about ${gb} GB`;
}

const within = (n: number) => Math.min(1, Math.max(0, n));

export function memoryFigures({ system, rough, view }: MemoryFacts): MemoryFigures {
	const seen = view !== null && Number.isFinite(view) && view >= 0 ? view : null;
	const viewPart = { id: "view", label: "Roswaal's 3D view", value: viewText(seen) } as const;
	if (system === undefined)
		return {
			bar: { used: 0, view: 0 },
			state: "",
			full: false,
			parts: [
				{ id: "used", label: "In use", value: "checking" },
				viewPart,
				{ id: "total", label: "Total", value: "checking" },
			],
			spoken: "Checking",
		};
	if (system === null || system.used === null)
		return {
			bar: null,
			state: "",
			full: false,
			parts: [
				viewPart,
				{ id: "total", label: "Total", value: system ? gbText(system.total) : roughText(rough) },
			],
			spoken: "",
		};
	const used = Math.min(system.total, Math.max(0, system.used));
	const share = within(used / system.total);
	const full = share >= NEARLY_FULL;
	return {
		bar: { used: share, view: Math.min(share, within((seen ?? 0) / system.total)) },
		state: full ? "Nearly full" : `${Math.round(share * 100)}% in use`,
		full,
		parts: [
			{ id: "used", label: "In use", value: gbText(used) },
			viewPart,
			{ id: "total", label: "Total", value: gbText(system.total) },
		],
		spoken: `${full ? "Nearly full: " : ""}${gbText(used)} of ${gbText(system.total)} in use`,
	};
}

/** What the browser says of the device's memory, in GB, or null. */
export function roughMemory(
	gb: unknown = (globalThis.navigator as { deviceMemory?: unknown } | undefined)?.deviceMemory,
): number | null {
	return typeof gb === "number" && Number.isFinite(gb) && gb > 0 ? gb : null;
}

/**
 * The kind of system the page is on, as the daemon names its own, where the
 * page can be on the daemon's computer at all: opened at a loopback address,
 * on Windows, a Mac or Linux. Null for any other -- a tablet, a phone, a
 * Chromebook -- and then the daemon is not asked.
 */
export function pageSystem(
	host: string,
	platform: string,
	touchPoints: number,
	agent = "",
): PageSystem | null {
	if (!/^(localhost|127\.0\.0\.1|\[?::1\]?)$/i.test(host)) return null;
	if (/\bCrOS\b|Android|iPhone|iPad|iPod/i.test(agent)) return null;
	if (/^Win/i.test(platform)) return "win32";
	// An iPad says it is a Mac; no Mac has a touch screen.
	if (/^mac/i.test(platform)) return touchPoints > 1 ? null : "darwin";
	return /^Linux/i.test(platform) ? "linux" : null;
}

/**
 * Whether the daemon's total can be this device's, by what the browser says
 * of it: within twice either way, as its power of two is rounded, and any
 * amount above where the browser may have stopped counting. True where the
 * browser says nothing.
 */
export function sameMachine(total: number, rough: number | null): boolean {
	if (rough === null) return true;
	const gb = total / GB;
	// A tenth under: a system's total leaves out what the hardware keeps.
	if (gb < (rough / 2) * 0.9) return false;
	return rough === 8 || rough >= 32 || gb <= rough * 2;
}
