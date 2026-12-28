/**
 * A second view changes nothing, and here is why it cannot: of the host's
 * routes it may ask these few, each of which only reads, and every other is
 * refused before it is sent. The website's worker holds what comes from one to
 * the same list (`src/web/looked.ts`).
 *
 * What it would keep in the browser is kept from that as well: its settings
 * are its own while it is open, and the editor's stay as they are.
 */

import type { Answered, ApiInit, Transport } from "../api.js";

/** By method and path below `/api`. */
export const READS: ReadonlySet<string> = new Set([
	"GET /place",
	"GET /place/scene",
	"GET /place/terrain",
	"GET /roblox",
	"GET /roblox/asset",
	"POST /roblox/assets/held",
]);

export const isRead = (method: string, path: string): boolean =>
	READS.has(`${method.toUpperCase()} ${path}`);

export const NOT_FROM_HERE = "A second view changes nothing. Do it in the editor's window.";

const refused = (): Answered => ({
	ok: false,
	status: 403,
	statusText: "",
	payload: async () => ({ error: NOT_FROM_HERE }),
});

/**
 * `to`, for the second view `view`: reads alone. What an editor would download
 * for the project is asked for as what it has already, and the host is told
 * which window asks for a scene, to know what that one was sent last.
 */
export function readsOnly(to: Transport, view: string): Transport {
	return async (url, init: ApiInit) => {
		const [at, query = ""] = url.split("?");
		let path = at.replace(/^\/api/, "");
		const method = init.method ?? "GET";
		if (method === "POST" && path === "/roblox/assets") path = "/roblox/assets/held";
		if (!isRead(method, path)) return refused();
		const asks = path === "/place/scene" ? `${query}&viewer=${view}` : query;
		return to(`/api${path}${asks ? `?${asks}` : ""}`, init);
	};
}

/** What a second view may keep for itself. */
export const OWN_KEY = "roswaal.secondView";

/** What a hand on a device of its own keeps there: the tools it draws with. Only once it is one: in the editor's browser they are the editor's. */
const TOOLS = ["roswaal.sketches", "roswaal.shapes"];
const also: string[] = [];
export function keepsTools(): void {
	if (also.length === 0) also.push(...TOOLS);
}
const keeps = (key: string): boolean =>
	key === OWN_KEY || key.startsWith(`${OWN_KEY}.`) || also.some((one) => key.startsWith(one));

/**
 * This window's writes to the browser's store go nowhere, but for its own
 * settings: the display's pace, the overlay, a build's shaders and the rest
 * are the editor's to keep. Answers the way back, for tests.
 */
export function keepsToItself(
	proto: Pick<Storage, "setItem" | "removeItem" | "clear"> = Storage.prototype,
): () => void {
	const { setItem, removeItem, clear } = proto;
	proto.setItem = function (this: Storage, key: string, value: string) {
		if (keeps(key)) setItem.call(this, key, value);
	};
	proto.removeItem = function (this: Storage, key: string) {
		if (keeps(key)) removeItem.call(this, key);
	};
	proto.clear = () => undefined;
	return () => Object.assign(proto, { setItem, removeItem, clear });
}
