/**
 * A second view's readings, answered by the worker of the editor it looks at.
 *
 * The website's project is in the memory of one window's worker, and a second
 * view (`src/app/secondView/`) has none of its own: it asks this one. From
 * worker to window, so that a place on its way is nothing to the editor's own
 * page. Only what `isRead` allows is answered, nothing is ever kept of it,
 * and it takes its turn with the editor's own requests (`queue.ts`), so none
 * is half-way through a project as another takes its place.
 */

import { answersChannel, readsChannel } from "../app/secondView/messages.js";
import { isRead, NOT_FROM_HERE } from "../app/secondView/reads.js";
import { HttpError } from "../server/errors.js";
import type { RouteRequest } from "../server/request.js";
import { answerRequest } from "./answer.js";
import type { ApiRequestMessage } from "./protocol.js";

/** What a second view asks: a request as the page sends one, and who asks of which project. */
export interface LookedMessage {
	view: string;
	root: string;
	request: ApiRequestMessage;
}

type Handle = (method: string, path: string, req: RouteRequest) => Promise<unknown>;

/** Answers the readings of `editor`'s second views from now on. Once for each editor. */
export function answerLooks(
	editor: string,
	host: {
		handle: Handle;
		/** The project open here; null for none. */
		root: () => string | null;
		/** `work`, in its turn. */
		inTurn: (work: () => Promise<void>) => void;
	},
): () => void {
	const asked = new BroadcastChannel(readsChannel(editor));
	const answers = new Map<string, BroadcastChannel>();
	asked.onmessage = ({ data }: MessageEvent<LookedMessage>) => {
		const { view, root, request } = data ?? {};
		if (typeof view !== "string" || !request || typeof request.path !== "string") return;
		host.inTurn(async () => {
			const { reply } = await answerRequest(async (method, path, req) => {
				if (!isRead(method, path)) throw new HttpError(403, NOT_FROM_HERE);
				if (host.root() !== root)
					throw new HttpError(409, "Another project is open there now.", {
						code: "project-changed",
					});
				return host.handle(method, path, req);
			}, request);
			let to = answers.get(view);
			if (!to) {
				to = new BroadcastChannel(answersChannel(view));
				answers.set(view, to);
			}
			to.postMessage(reply);
		});
	};
	return () => {
		asked.close();
		for (const one of answers.values()) one.close();
	};
}
