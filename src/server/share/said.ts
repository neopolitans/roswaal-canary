/**
 * What a device may say to the editor, and what it is told, word by word.
 *
 * Nothing a device sends is passed on as it came: each message is made anew
 * from the fields named here, with the view, the camera and the project it
 * says it is written in by this side. So a device cannot speak for another's
 * view or for a window of the editor's own, and what is not named does not
 * arrive. Likewise what the editor says: a device is told no folder's name.
 */

import type { Eye, FromEditor, FromView, Topic } from "../../app/secondView/messages.js";

/** What a device takes the project's folder to be: it is never told the name. */
export const ROOT_THERE = "Shared";

/** What is told to devices. Not what has to do with working on the place, which they never do. */
export const TOPICS: ReadonlySet<unknown> = new Set<Topic>([
	...(["place", "eye", "picks", "sketch", "shapes", "assets"] as const),
]);

type Loose = Readonly<Record<string, unknown>>;
export const fieldsOf = (value: unknown): Loose =>
	typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Loose) : {};
const isNumber = (v: unknown, most = 1e9): v is number =>
	typeof v === "number" && Math.abs(v) <= most;
const isCount = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0;
/** The name an editor's window has: letters and digits. */
const isName = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9]{1,40}$/.test(v);

/** A camera with the numbers it needs and no others; null for none, or for one that is not whole. */
export function eyeOf(value: unknown): Eye | null {
	const { pose, fov, aspect } = fieldsOf(value);
	const { position, rotation, orbit } = fieldsOf(pose);
	const are = (list: unknown, length: number) =>
		Array.isArray(list) && list.length === length && list.every((n) => isNumber(n));
	if (!are(position, 3) || !are(rotation, 2)) return null;
	if (!isNumber(orbit) || !isNumber(fov) || !isNumber(aspect)) return null;
	const [x, y, z] = position as number[];
	const [up, round] = rotation as number[];
	return { pose: { position: [x, y, z], rotation: [up, round], orbit }, fov, aspect };
}

/** Who says it, as this side knows it. */
export interface Speaker {
	/** Its view, as the editor knows it. */
	view: string;
	/** Which camera it is, whichever page of it this is. */
	as: string;
	draws: boolean;
}

/**
 * `said` by a device, as the editor is told it; null for what a device may not
 * say. That it leaves is not passed on: the editor would greet it as new each
 * time it looks again, and tell it everything. It is told so from here as the
 * device is let go, and notices one that sleeps by itself.
 */
export function fromDevice(said: unknown, by: Speaker, root: string): FromView | null {
	const { t, editor, eye, topic, n, act } = fieldsOf(said);
	const { view } = by;
	if (t === "look") {
		if (editor !== null && !isName(editor)) return null;
		return { t, view, root, editor, eye: eyeOf(eye), as: by.as };
	}
	if (!isName(editor)) return null;
	if (t === "seen") {
		const seen = eyeOf(eye);
		return seen && { t, view, editor, eye: seen };
	}
	if (t === "again") return TOPICS.has(topic) ? { t, view, editor, topic: topic as Topic } : null;
	if (t !== "act" || !by.draws || !isCount(n)) return null;
	const drawn = drawnBy(act);
	return drawn && { t, view, editor, n, act: drawn };
}

/** What a hand did in Sketch, and nothing else a hand can do: what is in it the editor reads with care (`drawnThere.ts`). */
function drawnBy(act: unknown): Loose | null {
	const { kind, of, seq, oldest, change, hand } = fieldsOf(act);
	if (typeof of !== "string" || of.length > 2000) return null;
	if (kind === "hand") return { kind, of, hand: hand ?? null };
	if (kind === "change") return { kind, of, seq, oldest, change };
	return null;
}

/** What the editor's page says a message is, beside the message itself. */
export interface Header {
	/** Whose window says it. */
	editor?: unknown;
	view?: string;
	topic?: Topic;
	/** Of the topic `place`: which one it is. */
	place?: unknown;
}

/** Why something was not done, unless a file or folder of this computer may be named in it. */
const withoutPlaces = (why: string): string =>
	/[\\/]/.test(why) ? "The editor could not do that." : why.slice(0, 300);

/** `here`, `done` and `closed` as a device is told them; null for any other. */
export function toDevice(said: unknown, to: Speaker): FromEditor | null {
	const { t, editor, view, number, told, n, ok, why } = fieldsOf(said);
	if (!isName(editor)) return null;
	if (t === "closed") return { t, editor };
	if (view !== to.view) return null;
	if (t === "done" && isCount(n))
		return {
			...{ t, editor, view: to.view, n, ok: ok === true },
			...(typeof why === "string" ? { why: withoutPlaces(why) } : {}),
		};
	if (t !== "here") return null;
	const heard = Object.entries(fieldsOf(told)).filter(
		([topic, count]) => TOPICS.has(topic) && typeof count === "number",
	);
	return {
		...{ t, editor, view: to.view, root: ROOT_THERE },
		...(isCount(number) ? { number } : {}),
		...(to.draws ? { draws: true } : {}),
		...(told ? { told: Object.fromEntries(heard) } : {}),
	};
}
