/** How a second view on the website reaches the worker that has the project: see `looked.ts`. */

import type { Transport } from "../app/api.js";
import { answersChannel, readsChannel } from "../app/secondView/messages.js";
import type { ViewSide } from "../app/secondView/viewSide.js";
import type { LookedMessage } from "./looked.js";
import type { ApiResponseMessage } from "./protocol.js";
import { answered, requestOf } from "./transport.js";

export function lookTransport(side: ViewSide): Transport {
	let nextId = 1;
	const pending = new Map<
		number,
		{ to: string; answer: (reply: ApiResponseMessage) => void; fail: (err: Error) => void }
	>();
	new BroadcastChannel(answersChannel(side.id)).onmessage = ({
		data,
	}: MessageEvent<ApiResponseMessage>) => {
		pending.get(data.id)?.answer(data);
		pending.delete(data.id);
	};
	let asks: { editor: string; channel: BroadcastChannel } | null = null;
	const gone = () => new Error("The editor's window is closed.");
	// An editor that is closed answers nothing any more.
	side.subscribe(() => {
		const now = side.getState().editor?.id;
		for (const [id, { to, fail }] of pending) {
			if (to === now) continue;
			pending.delete(id);
			fail(gone());
		}
	});
	return (url, init) => {
		const { editor } = side.getState();
		if (!editor) return Promise.reject(gone());
		if (asks?.editor !== editor.id) {
			asks?.channel.close();
			asks = { editor: editor.id, channel: new BroadcastChannel(readsChannel(editor.id)) };
		}
		const { channel } = asks;
		const request = requestOf(nextId++, url, init).message;
		return new Promise((resolve, reject) => {
			pending.set(request.id, {
				to: editor.id,
				answer: (reply) => resolve(answered(reply)),
				fail: reject,
			});
			channel.postMessage({ view: side.id, root: editor.root, request } satisfies LookedMessage);
		});
	};
}
