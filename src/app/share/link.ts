/**
 * The two ways between a page and whoever serves it, for Share View: a stream
 * that is read for as long as it lasts, and what is said, sent in order.
 * `src/core/shareWire.ts` is how a message looks on them.
 */

import { opener, sealed } from "../../core/shareWire.js";

/** A stream where nobody was heard for so long is taken to be broken: whoever serves it says that it is there every four seconds. */
const SILENT = 11_000;
const AGAIN = 900;
/** One message at most: a whole place's sketch may be one. */
const MOST = 400_000_000;
/** So much goes in one request, and no more requests than one to a picture, in milliseconds. */
const BATCH = 4_000_000;
const MESSAGES = 100;
const PACE = 16;

export type LinkIs =
	| "open"
	/** Broken off: it is tried again. */
	| "lost"
	/** The key is nobody's any more, or the other side said that it is over. */
	| "over";

export interface Listening {
	/** It is over from this side. */
	stop(): void;
	/** Tries at once where it has not heard for a little while, as when a tablet wakes. */
	wake(): void;
}

/** Hears the stream at `url` until it is stopped, or refused: again each time it breaks off. */
export function listen(
	url: string,
	headers: Readonly<Record<string, string>>,
	each: (value: unknown) => void,
	is: (now: LinkIs, status?: number) => void,
): Listening {
	let over = false;
	let heard = 0;
	let reading: AbortController | null = null;
	let wakes: (() => void) | null = null;
	const watch = setInterval(() => {
		if (reading && Date.now() - heard > SILENT) reading.abort();
	}, 1000);
	const run = async () => {
		while (!over) {
			reading = new AbortController();
			heard = Date.now();
			try {
				const { signal } = reading;
				const answer = await fetch(url, { headers, signal, cache: "no-store" });
				if ([401, 403, 409].includes(answer.status)) {
					stop();
					return is("over", answer.status);
				}
				if (!answer.ok || !answer.body) throw new Error(String(answer.status));
				is("open");
				const open = opener(each, MOST);
				const reader = answer.body.getReader();
				for (;;) {
					const { done, value } = await reader.read();
					if (done) break;
					heard = Date.now();
					open(value);
				}
			} catch {
				// Broken off, or not there: below.
			}
			reading = null;
			if (over) return;
			is("lost");
			await new Promise<void>((resolve) => {
				wakes = resolve;
				setTimeout(resolve, AGAIN);
			});
		}
	};
	const stop = () => {
		over = true;
		clearInterval(watch);
		reading?.abort();
	};
	void run();
	return {
		stop,
		wake() {
			if (Date.now() - heard > 5000) reading?.abort();
			wakes?.();
		},
	};
}

/**
 * Sends in order, and what gathers meanwhile together. `kind`: of messages of
 * one kind that wait, only the last goes: a camera's next place makes up for
 * the one before it. What cannot be sent is let go of: whoever hears this
 * notices what it misses, and what must not be lost is sent again by those
 * who said it (`drawnHere.ts`).
 */
export function sender(
	url: string,
	headers: Readonly<Record<string, string>>,
): (value: unknown, kind?: string) => void {
	let waiting: { pieces: Uint8Array[]; kind: string | undefined }[] = [];
	let busy = false;
	const run = async () => {
		if (busy) return;
		busy = true;
		while (waiting.length > 0) {
			let size = 0;
			let count = 0;
			while (count < waiting.length && count < MESSAGES && (count === 0 || size < BATCH))
				for (const { length } of waiting[count++].pieces) size += length;
			const now = waiting.slice(0, count);
			waiting = waiting.slice(count);
			const pace = new Promise((resolve) => setTimeout(resolve, PACE));
			const body = new Blob(now.flatMap(({ pieces }) => pieces) as BlobPart[]);
			try {
				await fetch(url, {
					...{ method: "POST", body },
					headers: { ...headers, "Content-Type": "application/octet-stream" },
				});
			} catch {
				await new Promise((resolve) => setTimeout(resolve, 500));
			}
			await pace;
		}
		busy = false;
	};
	return (value, kind) => {
		if (kind !== undefined) waiting = waiting.filter((one) => one.kind !== kind);
		waiting.push({ pieces: sealed(value), kind });
		void run();
	};
}
