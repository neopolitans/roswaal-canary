/**
 * The gestures of a graph, a node map and Node Design's logic canvas, made by
 * asking `graphPresses.ts` what each press does with each modifier, as the
 * canvases themselves do.
 */

import {
	addsToGraph,
	addsToMap,
	type CanvasPress,
	clearsPin,
	cutsWire,
	dropsOther,
	type GraphKey,
	graphDrag,
	graphKey,
	mapDrag,
	mapKey,
	picksByPicture,
	type SurfaceDrag,
	snapsMove,
	wheelZooms,
} from "../graphPresses.js";
import { heldMove } from "../heldView.js";
import {
	type Ask,
	byMods,
	commandMod,
	flagsOf,
	type Gesture,
	heldGestures,
	type Mod,
} from "./gestures.js";

/** What a graph canvas is, as its gestures are asked for. */
export interface GraphWhere {
	/** Node Design's canvas takes the editing keys, and only while it has the focus. */
	logic: boolean;
	/** Its keys reach it now. */
	keys: boolean;
	/** A compile holds it: reading only. */
	locked: boolean;
	selected: number;
	undoes: boolean;
	redoes: boolean;
	/** What the pointer has hold of that a key changes. */
	doing: "node" | "wire" | null;
	wheel: "zoom" | "pan";
	/** There is a picker that draws each node. */
	pictures: boolean;
}

const DRAGS: Record<Exclude<SurfaceDrag, null>, string> = {
	pan: "Move the view",
	box: "Select in a box",
	addBox: "Add with a box",
};

const press = (button: number, ask: Ask, flags: ReturnType<typeof flagsOf>): CanvasPress => ({
	button,
	pointerType: ask.hand,
	...flags,
});

/** A drag from empty canvas with each button the hand has, best first. */
function canvasDrags(ask: Ask, drag: (p: CanvasPress) => SurfaceDrag): Gesture[] {
	const say = (button: number) => (flags: ReturnType<typeof flagsOf>) => {
		const does = drag(press(button, ask, flags));
		return does && DRAGS[does];
	};
	const middle = ask.hand === "mouse" ? byMods(ask.mac, [{ act: "middleDrag" }], say(1)) : [];
	const left = byMods(ask.mac, [{ act: "drag" }], say(0));
	// Moving the view is what is hardest to find: ahead of the boxes.
	const pans = left.filter((g) => g.say === DRAGS.pan);
	const does = { turn: DRAGS.pan, move: DRAGS.pan, zoom: "Zoom" };
	const held = heldGestures(ask, does);
	// A pen's button is held as Space is.
	const button =
		ask.hand === "pen"
			? byMods(ask.mac, [{ act: "rightDrag" }], (f) => does[heldMove(f)]).map((g) => ({
					...g,
					quiet: true,
				}))
			: [];
	const boxes = left.filter((g) => g.say !== DRAGS.pan);
	return ask.hand === "pen"
		? [...held, ...pans, ...button, ...boxes]
		: [...middle, ...pans, ...held, ...boxes];
}

/** What moves the view, one way for each, and the rest after everything else. */
function movesFirst(drags: readonly Gesture[]): [first: Gesture[], rest: Gesture[]] {
	const first = drags.filter(
		(g, i) => !g.quiet && g.say !== DRAGS.box && drags.findIndex((d) => d.say === g.say) === i,
	);
	const moves = first.filter((g) => g.say !== DRAGS.addBox);
	return [moves, drags.filter((g) => !moves.includes(g))];
}

const KEYS: Record<GraphKey, { say: string; key: string; shift?: boolean; ctrl?: boolean }> = {
	align: { say: "Line them up", key: "A" },
	connect: { say: "Wire them in order", key: "Q", shift: true },
	duplicate: { say: "Duplicate", key: "D", ctrl: true },
	comment: { say: "Comment", key: "C" },
	preview: { say: "Preview the Luau", key: "P" },
	copy: { say: "Copy", key: "C", ctrl: true },
	cut: { say: "Cut", key: "X", ctrl: true },
	paste: { say: "Paste", key: "V", ctrl: true },
	undo: { say: "Undo", key: "Z", ctrl: true },
	compile: { say: "Compile", key: "S", ctrl: true },
	selectAll: { say: "Select everything", key: "A", ctrl: true },
	redo: { say: "Redo", key: "Z", ctrl: true, shift: true },
	realign: { say: "Realign the graph", key: "L", ctrl: true, shift: true },
	export: { say: "Export", key: "E", ctrl: true, shift: true },
	docs: { say: "Search the docs", key: "K", ctrl: true },
	delete: { say: "Delete", key: "Delete" },
};

/** Named as they are pressed, and not otherwise: known, or seldom wanted. */
const RARE: ReadonlySet<GraphKey> = new Set(["redo", "export", "docs", "paste", "cut"]);

/** The keys said at rest, where there is what they need; the others wait for Ctrl or Shift. */
const AT_REST: ReadonlySet<GraphKey> = new Set(["align", "connect", "duplicate", "comment"]);

function keysOf(
	ask: Ask,
	map: typeof graphKey,
	works: (key: GraphKey) => boolean,
	selected: number,
): Gesture[] {
	const out: Gesture[] = [];
	for (const [id, k] of Object.entries(KEYS) as [GraphKey, (typeof KEYS)[GraphKey]][]) {
		const mods: Mod[] = [];
		if (k.ctrl) mods.push(commandMod(ask.mac));
		if (k.shift) mods.push("shift");
		if (map({ key: k.key, ...flagsOf(mods) }) !== id || !works(id)) continue;
		const quiet = !AT_REST.has(id) || selected === 0;
		const say = id === "comment" && selected > 0 ? "Comment round them" : k.say;
		out.push({ mods, caps: [{ key: k.key }], say, taken: true, quiet, rare: RARE.has(id) });
	}
	return out;
}

/** What each key needs to do anything. */
function graphKeyWorks(where: GraphWhere): (key: GraphKey) => boolean {
	const { selected, locked, logic } = where;
	const needs: Partial<Record<GraphKey, number>> = {
		align: 2,
		connect: 2,
		copy: 1,
		cut: 1,
		duplicate: 1,
		delete: 1,
	};
	const reads = new Set<GraphKey>(["selectAll", "copy", "preview"]);
	const outside = new Set<GraphKey>(["compile", "export", "comment", "preview", "connect", "docs"]);
	return (key) =>
		where.keys &&
		selected >= (needs[key] ?? 0) &&
		(!locked || reads.has(key)) &&
		(key !== "undo" || where.undoes) &&
		(key !== "redo" || where.redoes) &&
		(!logic || !outside.has(key));
}

/** The gestures of a graph's canvas. */
export function graphGestures(where: GraphWhere, ask: Ask): Gesture[] {
	const { mac } = ask;
	if (ask.dropping) return dropGestures(ask);
	if (where.doing === "node")
		return byMods(mac, [{ act: "drag" }], (f) => (snapsMove(f) ? "Snap to the grid" : null));
	if (where.doing === "wire")
		return where.pictures
			? byMods(mac, [{ act: "letGo", on: "on empty canvas" }], (f) =>
					picksByPicture(f) ? "Pick the node by its picture" : null,
				)
			: [];

	const drags = canvasDrags(ask, graphDrag);
	const click = (on: string | undefined, does: (f: ReturnType<typeof flagsOf>) => string | null) =>
		byMods(mac, [{ act: "click", ...(on ? { on } : {}) }], does);
	const adds = click("a node", (f) => (addsToGraph(f) ? "Add to the selection" : null));
	const edits = where.locked
		? []
		: [
				...(ask.hand === "touch"
					? []
					: byMods(mac, [{ act: "rightClick" }], (f) =>
							!picksByPicture(f)
								? "Add a node"
								: where.pictures
									? "Pick a node by its picture"
									: null,
						)),
				...click("a wire", (f) => (cutsWire(f) ? "Remove it" : null)),
				...click("a pin", (f) => (clearsPin(f) ? "Remove its wires" : null)),
			];
	const quietly = (g: Gesture): Gesture => ({ ...g, quiet: true });
	const [moves, boxes] = movesFirst(drags);
	return [
		...moves,
		...edits.filter((g) => g.mods.length === 0),
		...keysOf(ask, graphKey, graphKeyWorks(where), where.selected).filter((g) => !g.quiet),
		...adds,
		...edits.filter((g) => g.mods.length > 0).map((g) => (g.mods[0] === "shift" ? g : quietly(g))),
		...boxes,
		...scrolls(ask, where.wheel),
		...keysOf(ask, graphKey, graphKeyWorks(where), where.selected).filter((g) => g.quiet),
	];
}

function scrolls(ask: Ask, wheel: "zoom" | "pan"): Gesture[] {
	if (ask.hand !== "mouse") return [];
	return byMods(ask.mac, [{ act: "scroll" }], (f) =>
		wheelZooms(f, wheel, 0) ? "Zoom" : "Move the view",
	);
}

/** What Ctrl makes of something dragged in from a panel, by its kind. */
const DROPS: Readonly<Record<string, string>> = {
	"application/x-roswaal-variable": "Set it, not Get",
	// Or an attribute. One scripts only read is placed as its Get either way.
	"application/x-roswaal-property": "Set it, if scripts can",
	"application/x-roswaal-type": "Cast to it",
};

function dropGestures(ask: Ask): Gesture[] {
	const kind = Object.keys(DROPS).find((k) => ask.dropping?.includes(k));
	if (!kind) return [];
	// Ctrl itself, on a Mac as well: a drop does not read Cmd.
	return dropsOther(flagsOf(["ctrl"]))
		? [{ mods: ["ctrl"], caps: [{ act: "letGo" }], say: DROPS[kind] }]
		: [];
}

export interface MapWhere {
	keys: boolean;
	selected: number;
	undoes: boolean;
	redoes: boolean;
	wheel: "zoom" | "pan";
}

/** The gestures of a node map. */
export function mapGestures(where: MapWhere, ask: Ask): Gesture[] {
	if (ask.dropping) return [];
	const needs: Partial<Record<GraphKey, number>> = { align: 2, delete: 1 };
	const works = (key: GraphKey) =>
		where.keys &&
		where.selected >= (needs[key] ?? 0) &&
		(key !== "undo" || where.undoes) &&
		(key !== "redo" || where.redoes);
	const keys = keysOf(ask, mapKey, works, where.selected).map((g) =>
		g.say === KEYS.realign.say ? { ...g, say: "Realign the map" } : g,
	);
	const [moves, boxes] = movesFirst(canvasDrags(ask, mapDrag));
	return [
		...moves,
		...(ask.hand === "touch"
			? []
			: [{ mods: [], caps: [{ act: "rightClick" as const }], say: "Add here" }]),
		...keys.filter((g) => !g.quiet),
		...byMods(ask.mac, [{ act: "click", on: "a card" }], (f) =>
			addsToMap(f) ? "Add to the selection" : null,
		),
		...boxes,
		...scrolls(ask, where.wheel),
		...keys.filter((g) => g.quiet),
	];
}
