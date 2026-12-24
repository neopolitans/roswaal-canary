/**
 * This computer's memory, for the memory bar: how much there is, and how much
 * of it is in use. Two totals from the system, and nothing about any program.
 *
 * The page showing them may be on another computer: the daemon listens on
 * loopback alone, but a port can be forwarded (over SSH, out of WSL or a
 * container), and its figures would then be shown as the wrong machine's. So
 * they are given only to a page on the same kind of system, and never by a
 * daemon started over SSH; the page checks the rest (`memoryFigures.ts`).
 */

import os from "node:os";

import type { PageSystem, SystemMemory } from "./routes.js";

/**
 * The totals, or null for a page on another kind of system than this. `used`
 * is null on macOS: what Node reads as free there leaves out the memory macOS
 * fills with files and gives back when asked, so a Mac would always look full.
 */
export function systemMemory(
	page: PageSystem,
	from: { platform: string; total: number; free: number } = {
		platform: process.platform,
		total: os.totalmem(),
		free: os.freemem(),
	},
): SystemMemory | null {
	if (page !== from.platform || !(from.total > 0)) return null;
	const used = Math.min(from.total, Math.max(0, from.total - from.free));
	return { total: from.total, used: from.platform === "darwin" ? null : used };
}

/** Whether the daemon was started over SSH, so its page is most likely on another computer. */
export function startedOverSsh(env: NodeJS.ProcessEnv = process.env): boolean {
	return Boolean(env.SSH_CONNECTION || env.SSH_CLIENT || env.SSH_TTY);
}
