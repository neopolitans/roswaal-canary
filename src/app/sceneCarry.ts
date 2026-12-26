/**
 * The 3D view's scene, carried by the answer to a change to the place.
 *
 * A change was a request, and the scene it left a second: the view asked for
 * it once it heard of the change, and waited again. The host knows the scene
 * when it answers the change, so the change asks for it (`scene` in the
 * request's query, naming the version whose scene the view holds) and the
 * answer carries it (`carried`): see `carrying` in the Place Editor's routes.
 *
 * Every change to the place is sent through `api.ts`, which asks here; the
 * view, while one is open, says what it holds and takes what comes. With no
 * view, nothing is asked and nothing carried. The view still asks for a scene
 * itself whenever it finds it does not hold the place's version, so an answer
 * that carried nothing, or one it could not use, costs only the request it
 * always made.
 */

import { stampFile } from "../core/rbx/modelName.js";

/** What the view is given of an answer: the version it made, and what it carried. */
export interface CarriedScene {
	/** The version of the place the change made. */
	stamp: string;
	/** The version the request named: what `scene` is the changes since, where it is a patch. */
	since: string;
	/** What `GET /place/scene` would have answered: the view's to read. */
	scene: unknown;
	/** The place's outline as it now is; absent where it is as it was. */
	outline?: unknown;
}

/** The 3D view, as a change's request and answer meet it. */
export interface SceneTaker {
	/** The version whose scene the view holds, or will once what it took is drawn; null to ask for none. */
	held(): string | null;
	/** An answer's scene. Never throws, and waits for nothing: the answer goes on to whoever asked. */
	take(carried: CarriedScene): void;
}

let taker: SceneTaker | null = null;

/** The view that takes carried scenes, while it is open: the function answered closes it. */
export function setSceneTaker(next: SceneTaker): () => void {
	taker = next;
	return () => {
		// Another view opened meanwhile keeps its own.
		if (taker === next) taker = null;
	};
}

/**
 * `url` for a change to the place, asking for the scene after it where a view
 * holds one: of the same file, where the change is made on the version `stamp`.
 */
export function askingForScene(url: string, stamp?: string): { url: string; since: string | null } {
	const since = taker?.held() ?? null;
	if (since === null || (stamp !== undefined && stampFile(stamp) !== stampFile(since)))
		return { url, since: null };
	return {
		url: `${url}${url.includes("?") ? "&" : "?"}scene=${encodeURIComponent(since)}`,
		since,
	};
}

/**
 * A change's answer as its asker reads it, the scene it carried given to the
 * view: `carried` is the view's alone, and is not handed on.
 */
export function sceneTaken<T extends object>(answer: T, since: string | null): T {
	if (!("carried" in answer)) return answer;
	const { carried, ...rest } = answer as T & { carried?: unknown };
	const { stamp, outline: own } = rest as { stamp?: unknown; outline?: unknown };
	const { scene, outline } = (carried ?? {}) as { scene?: unknown; outline?: unknown };
	if (since !== null && typeof stamp === "string" && scene !== undefined && scene !== null)
		taker?.take({ stamp, since, scene, outline: own ?? outline });
	return rest as T;
}
