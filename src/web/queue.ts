/**
 * The order the website's worker handles messages in: see `worker.ts`.
 *
 * One at a time, in the order they came, so a request is never half-way
 * through the project when a mount or a zip replaces it. Except downloads
 * from Roblox: they keep to the browser's own storage, never the project,
 * and can take minutes. Queued, every edit, undo, Properties and project
 * opened waited behind them (the author, on an iPad, 16 Dec 2026).
 */

import type { ToWorker } from "./protocol.js";

/** Requests answered as they come, beside the queue, as the daemon answers every request. */
export const ALONGSIDE: ReadonlySet<string> = new Set(["POST /roblox/assets"]);

/** Whether a message is answered beside the queue rather than in it. */
export function runsAlongside(message: ToWorker | { kind: "look" }): boolean {
	return (
		message.kind === "request" && ALONGSIDE.has(`${message.method.toUpperCase()} ${message.path}`)
	);
}

/**
 * Hands each message to `handle`: in turn, or at once for one that runs
 * alongside. `failed` hears a handler's bug, which must not stop the queue.
 */
export function messageQueue<Message extends Parameters<typeof runsAlongside>[0] = ToWorker>(
	handle: (message: Message) => Promise<void>,
	failed: (err: unknown) => void,
): (message: Message) => void {
	let queue: Promise<void> = Promise.resolve();
	return (message) => {
		if (runsAlongside(message)) {
			void handle(message).catch(failed);
			return;
		}
		queue = queue.then(() => handle(message)).catch(failed);
	};
}
