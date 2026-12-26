/**
 * Insert Object, as Studio's Ctrl+I: `Ctrl` + `I`, `Cmd` + `I` on a Mac,
 * opens Add Instance… under the instance picked, or under Workspace with none
 * picked. A part or a Model made from it goes in front of the 3D view's
 * camera (the Place Editor's insertSpot.ts) rather than at the origin.
 *
 * Only where the place has the keys: the last click or focus went to
 * DataModel's rows or the 3D view, and not into a field, a dialog, the code
 * editor or a graph. Not on a touch screen, which has the Add buttons.
 * The editor listens, not the tree: from the 3D view with DataModel never
 * opened, the press waits while the tree is brought out and reads the
 * place (`requestInsert`). Add Instance… from a row's menu places the same way
 * while the place's 3D view is open. The 3D view's menu on empty space asks
 * the same way, for Workspace, aimed where it was opened (`InsertAsk`).
 *
 * Apart from the panel that runs it, so each decision can be tested without
 * a page.
 */

import { defaultsOf } from "../core/rbx/classDefaults.js";
import { isSubclassOf } from "../core/roblox.js";
import { asks } from "./actions/keys.js";
import { PLACE } from "./actions/place.js";
import type { KeyPress } from "./keys.js";

/** A touch screen, which adds with its Add buttons rather than Ctrl+I (see panels.ts's COMPACT_QUERY). */
export const TOUCH_SCREEN = "(hover: none) and (pointer: coarse)";

/** Where a click or focus gives Insert Object the keys: DataModel's rows, the 3D view and its bar. */
export const INSERT_SURFACES = ".place-browser, .viewport, .vp-dock";

/** Whether `target` is in one of `INSERT_SURFACES`: Properties, beside the rows, is not. */
export function inInsertSurface(target: EventTarget | null): boolean {
	const element = typeof Element !== "undefined" && target instanceof Element ? target : null;
	return Boolean(element?.closest(INSERT_SURFACES) && !element.closest(".place-properties"));
}

/** Where the key was pressed, for whether it inserts. */
export interface InsertWhere {
	/** The last click or focus went to one of `INSERT_SURFACES`, and the page is in front. */
	inSurface: boolean;
	/** In a field that takes typing: see `isTextEntry`. */
	typing: boolean;
	/** A dialog is open over the page. */
	dialog: boolean;
	/** A touch screen: its Add buttons insert. */
	touch: boolean;
}

/** Whether a key press is Insert Object's: `I` with Ctrl or Cmd alone, where the place has the keys. */
export function insertKey(e: KeyPress, where: InsertWhere): boolean {
	if (!asks(e, PLACE.insert)) return false;
	return where.inSurface && !where.typing && !where.dialog && !where.touch;
}

/**
 * The instance Insert Object adds to: the one picked, the last of several
 * (the one Properties shows), or Workspace with none. Null where there is
 * neither. `nodes` are the outline's rows, each with its parent third.
 */
export function insertParent(
	nodes: readonly (readonly [number, string, number, ...unknown[]])[],
	classOf: (index: number) => string,
	picked: number | null,
): number | null {
	if (picked !== null && nodes[picked]) return picked;
	const workspace = nodes.findIndex((n, i) => n[2] === -1 && classOf(i) === "Workspace");
	return workspace === -1 ? null : workspace;
}

/** Whether a new instance of `className` is put in front of the camera: a part, or a Model by its pivot. */
export function placedInFront(className: string): boolean {
	return (
		isSubclassOf(className, "BasePart") ||
		(isSubclassOf(className, "Model") && !isSubclassOf(className, "WorldRoot"))
	);
}

/** A new `className`'s size, X Y Z, as it is made (`classDefaults.ts`): a point for a Model, 4 by 1 by 2 unknown. */
export function insertSize(className: string): number[] {
	if (!isSubclassOf(className, "BasePart")) return [0, 0, 0];
	const size = defaultsOf(className).get("size")?.value;
	return Array.isArray(size) && size.length === 3 ? [...(size as number[])] : [4, 1, 2];
}

/**
 * Where Add Instance… puts a new `className`: for a part or a Model, the spot
 * `inFront` gives for its size (the 3D view's camera, while the place's
 * view is open); null for anything else, with no view, or where asking fails,
 * and it is made where a fresh one is.
 */
export async function spotFor(
	className: string,
	inFront?: (size: readonly number[]) => Promise<number[] | null>,
): Promise<number[] | null> {
	if (!inFront || !placedInFront(className)) return null;
	try {
		return await inFront(insertSize(className));
	} catch {
		return null;
	}
}

// -- who opens the picker --------------------------------------------------------

/**
 * A ray into the place, from the camera's `eye` along unit `dir`: where the
 * 3D view's menu was opened, which what it adds is put on.
 */
export interface InsertAim {
	eye: readonly number[];
	dir: readonly number[];
}

/**
 * The instance the 3D view's menu for what is picked was opened on, which
 * what it adds goes in: its number, and the place's version that number is of.
 */
export interface InsertUnder {
	index: number;
	stamp: string;
}

/**
 * The instance an add from the 3D view's menu goes in, at the place's version
 * `stamp` with `count` instances: its number, or "changed" where the place
 * changed while the menu was open, and the number may be another's.
 */
export function parentUnder(under: InsertUnder, stamp: string, count: number): number | "changed" {
	return under.stamp === stamp && under.index >= 0 && under.index < count ? under.index : "changed";
}

/** What else an insert asks, from the 3D view's menus. */
export interface InsertAsk {
	/** Into Workspace, whatever is picked: the menu on empty space. */
	workspace?: boolean;
	/** Into this instance, whatever is picked: the menu for what is picked. */
	under?: InsertUnder;
	/** On what this ray meets, rather than in front of the camera. */
	aim?: InsertAim;
	/** This class at once, rather than the picker: Add Part. */
	className?: string;
}

/**
 * Opens Add Instance… for Insert Object under the row picked, else under
 * `picked` (the 3D view's pick, the last), else Workspace, or as `ask`
 * says: false where it cannot yet, its place not read.
 */
export type PlaceInserter = (picked: number | null, ask?: InsertAsk) => boolean;

let inserter: PlaceInserter | null = null;
let pending: { picked: number | null; at: number; ask?: InsertAsk } | null = null;

/** How long a press waits for DataModel to read the place, in ms; past it, it is dropped. */
export const INSERT_WAIT = 10_000;

/** DataModel's tree opens the picker: set while one is mounted, until the returned function. */
export function setPlaceInserter(open: PlaceInserter): () => void {
	inserter = open;
	return () => {
		if (inserter === open) inserter = null;
	};
}

/**
 * Insert Object pressed, from DataModel or the 3D view: the picker opens
 * now, or waits for a tree to mount and read the place ("waiting"), which
 * the caller brings out. A second press while one waits replaces it.
 */
export function requestInsert(
	picked: number | null,
	now = Date.now(),
	ask?: InsertAsk,
): "opened" | "waiting" {
	if (inserter?.(picked, ask)) {
		pending = null;
		return "opened";
	}
	pending = { picked, at: now, ...(ask ? { ask } : {}) };
	return "waiting";
}

/** The press waiting for a tree to read the place, taken once; none past `INSERT_WAIT`. */
export function takePendingInsert(
	now = Date.now(),
): { picked: number | null; ask?: InsertAsk } | null {
	const was = pending;
	pending = null;
	if (!was || now - was.at > INSERT_WAIT) return null;
	return { picked: was.picked, ...(was.ask ? { ask: was.ask } : {}) };
}
