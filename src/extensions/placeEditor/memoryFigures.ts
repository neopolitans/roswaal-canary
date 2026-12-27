/**
 * What the memory bar says: a line with the 3D view's part and the total, and
 * the bar's parts, each only as far as it is known. Apart from what draws it
 * (`MemoryUsage.tsx`), so every case can be tested.
 *
 * - **In use** and an exact total come from the daemon, on this computer.
 * - A browser alone gives at most a rough total: `navigator.deviceMemory`,
 *   Chromium's, a power of two and no higher than 8 or, since 2026, 32.
 * - **The 3D view's parts** are the Profiler's (`gpuMemory.ts`), by its kinds
 *   gathered in four: every texture and buffer it asked for. A floor: the
 *   browser and the driver add their own.
 * - **The rest** is what each holder says it holds (`src/core/heldMemory.ts`).
 *
 * The bar is shares of all those together, and never of the total: graphics
 * memory is the same as the rest on a tablet and a card's own on a desktop,
 * and a page is not told which. Nor is it told all it uses, which the open
 * list says (COUNTED); `performance.memory` is rounded, up to 20 minutes old,
 * and leaves out what is not JavaScript's.
 */

import type { PageSystem, SystemMemory } from "../../app/api.js";
import { HELD_PARTS, type HeldMemory, type HeldPart } from "../../core/heldMemory.js";
import type { MemoryKind, MemoryUse } from "./app/viewport/gpuMemory.js";

const GB = 1024 ** 3;
const MB = 1024 ** 2;

/** The share of the memory in use past which the line says so in words. */
export const NEARLY_FULL = 0.9;

/** The 3D view's parts, in the bar's order: first in it. */
export const VIEW_PARTS = {
	meshes: "Meshes and Parts",
	images: "Images and Materials",
	frame: "Frame",
	shadows: "Shadows and Reflections",
} as const;
export type MemoryPart = keyof typeof VIEW_PARTS | HeldPart;
const LABELS: Record<MemoryPart, string> = { ...VIEW_PARTS, ...HELD_PARTS };
const PART_OF: Record<MemoryKind, keyof typeof VIEW_PARTS> = {
	frame: "frame",
	buffers: "frame",
	canvas: "frame",
	shadows: "shadows",
	reflections: "shadows",
	images: "images",
	meshes: "meshes",
};

/** Under the open list. */
export const COUNTED = "Counted by Roswaal. The browser uses more for itself.";

export interface MemoryFacts {
	/** The daemon's figures; null where there are none; undefined while they are asked for. */
	system: SystemMemory | null | undefined;
	/** navigator.deviceMemory, in GB; null where the browser does not say. */
	rough: number | null;
	/** What the 3D view holds; null with no view open. */
	view: Pick<MemoryUse, "total" | "kinds"> | null;
	/** What is held beside it, by the page and by the host. */
	held: HeldMemory;
}

export interface MemoryFigures {
	/** The line: "3D View (~350 MB), Total (32 GB+)". */
	line: { id: "view" | "used" | "total"; label: string; value: string }[];
	/** The same as a screen reader says it. */
	spoken: string;
	full: boolean;
	/** What is held, in the bar's order, which never changes: its share of it all, 0 to 1. */
	parts: { id: MemoryPart; view: boolean; label: string; value: string; share: number }[];
	/** The parts by size, for the list: their ids, the largest first. */
	largest: MemoryPart[];
	/** All of it: "~620 MB". */
	sum: string;
}

/** Bytes in GB to one place, `16` rather than `16.0`. */
export function gbText(bytes: number): string {
	return `${Number((bytes / GB).toFixed(1))} GB`;
}

/** An estimate: "~330 MB", and in GB from one up. To 10 MB, and to 1 under 100. */
export function aboutText(bytes: number): string {
	const mb = bytes / MB;
	if (mb < 1) return "under 1 MB";
	const near = mb < 100 ? Math.round(mb) : Math.round(mb / 10) * 10;
	return near < 1000 ? `~${near} MB` : `~${gbText(bytes)}`;
}

/** A browser's rough total. From 8 up it may be the most the browser says, whatever there is. */
export function roughText(gb: number | null): string {
	if (gb === null) return "";
	return gb === 8 || gb >= 32 ? `${gb} GB+` : `~${gb} GB`;
}

/** Short words as they are said: "~4 GB" is "about 4 GB", and "8 GB+" is "8 GB or more". */
const aloud = (text: string): string => text.replace("~", "about ").replace(/\+$/, " or more");

const real = (n: number | undefined): number => (n !== undefined && n > 0 && n < 1e15 ? n : 0);

export function memoryFigures({ system, rough, view, held }: MemoryFacts): MemoryFigures {
	const bytes = new Map<MemoryPart, number>();
	const add = (id: MemoryPart, n: number | undefined) =>
		bytes.set(id, (bytes.get(id) ?? 0) + real(n));
	for (const { kind, bytes: n } of view?.kinds ?? []) add(PART_OF[kind], n);
	for (const id of Object.keys(HELD_PARTS) as HeldPart[]) add(id, held[id]);
	const all = [...bytes.values()].reduce((n, b) => n + b, 0);
	const parts = (Object.keys(LABELS) as MemoryPart[]).flatMap((id) => {
		const n = bytes.get(id) ?? 0;
		return n > 0
			? [{ id, view: id in VIEW_PARTS, label: LABELS[id], value: aboutText(n), share: n / all }]
			: [];
	});

	const known = system && system.used !== null ? system : null;
	const used = known ? Math.min(known.total, Math.max(0, known.used ?? 0)) : 0;
	const full = known !== null && used / known.total >= NEARLY_FULL;
	const shown = view ? aboutText(real(view.total)) : "closed";
	const total = system ? gbText(system.total) : system === null ? roughText(rough) : "";
	const line: MemoryFigures["line"] = [{ id: "view", label: "3D View", value: shown }];
	if (known)
		line.push({
			id: "used",
			label: "In Use",
			value: `${gbText(used)}${full ? ", nearly full" : ""}`,
		});
	if (total) line.push({ id: "total", label: "Total", value: total });

	const said = [view ? `The 3D view uses ${aloud(shown)}.` : "The 3D view is closed."];
	if (known)
		said.push(
			`${gbText(used)} of ${gbText(known.total)} is in use${full ? ", nearly all of it" : ""}.`,
		);
	else if (total) said.push(`This device has ${aloud(total)} in total.`);
	return {
		line,
		spoken: `Memory. ${said.join(" ")}`,
		full,
		parts,
		largest: [...parts].sort((a, b) => b.share - a.share).map(({ id }) => id),
		sum: aboutText(all),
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
