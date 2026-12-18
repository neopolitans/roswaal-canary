/**
 * One request to the worker, answered as a message: the route's answer packed
 * (`src/core/wire.ts`), or the error's, as the daemon would answer it.
 *
 * Apart from `worker.ts`, which runs when it is loaded and needs a browser,
 * so that what crosses between the page and its worker can be held to what
 * crosses between a page and a daemon without one.
 */

import { fromMessage, toMessage } from "../core/wire.js";
import { errorResponse } from "../server/errors.js";
import type { RouteRequest } from "../server/request.js";
import type { ApiRequestMessage, ApiResponseMessage } from "./protocol.js";

/** A request's reply, the buffers to move with it, and what the request was found to be. */
export interface Answer {
	reply: ApiResponseMessage;
	/** `postMessage`'s transfer list: the binary in the answer, moved and not copied. */
	transfer: ArrayBuffer[];
	/** The request's body as it was read; undefined for none, or one that could not be read. */
	body: unknown;
	/** Whether the route answered; false for an error's answer. */
	ok: boolean;
}

/**
 * Answers `message` through `handle`, the session's. Never throws: an error
 * is its own answer, with the status `errorResponse` gives it -- the same
 * mapping `app.ts` makes for Express, so a failure reads the same whichever
 * host answered it. A body another version of the editor packed is one.
 */
export async function answerRequest(
	handle: (method: string, path: string, req: RouteRequest) => Promise<unknown>,
	message: ApiRequestMessage,
): Promise<Answer> {
	let body: unknown;
	try {
		// Read here, off the page.
		body = message.body === undefined ? undefined : fromMessage(message.body);
		const payload = await handle(message.method, message.path, { query: message.query, body });
		const { message: packed, transfer } = toMessage(payload);
		return {
			reply: { kind: "response", id: message.id, status: 200, packed },
			transfer,
			body,
			ok: true,
		};
	} catch (err) {
		const { status, body: said } = errorResponse(err);
		const { message: packed, transfer } = toMessage(said);
		return {
			reply: { kind: "response", id: message.id, status, packed },
			transfer,
			body,
			ok: false,
		};
	}
}
