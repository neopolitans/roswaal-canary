/**
 * The 3D view's gestures, as Show Keys says them: made by asking the
 * functions the controller asks (`dragMode`, `clickAdds`, `clickReach`,
 * `wheelScroll`), with each button and each modifier; and its keys from the
 * list the controller hears them by.
 */

import type { Action } from "../../../../app/actions/action.js";
import { keysOf } from "../../../../app/actions/keys.js";
import { flyCode, HOLD, TURNS, VIEW, type ViewKey } from "../../../../app/actions/place.js";
import { refPicking } from "../../../../app/refPick.js";
import {
	type Ask,
	byMods,
	type Cap,
	commandMod,
	type flagsOf,
	type Gesture,
	heldGestures,
	pressOf,
} from "../../../../app/showkeys/gestures.js";
import { type PlaceWhere, placeKeys, placeNow } from "../../../../app/showkeys/placeGestures.js";
import { touchScreen } from "../../touch.js";
import type { ViewportController } from "./controller.js";
import {
	clickAdds,
	clickReach,
	type DragMode,
	dragMode,
	picks,
	type ScrollRead,
	type Tool,
	wheelScroll,
} from "./tools.js";

/** What the view is doing, as its gestures are asked for. */
export interface ViewWhere extends PlaceWhere {
	tool: Tool | null;
	boxSelect: boolean;
	editable: boolean;
	/** Scale's handles move both sides already. */
	scaleBoth: boolean;
	/** Edit Pivot is on, or could be turned on for what is picked; null where it cannot. */
	pivot: "on" | "off" | null;
	dragging: "part" | "handle" | null;
	/** What is picked is being tiled; `making` once Make is pressed. */
	tiling: boolean;
	isolated: boolean;
	altSteps: boolean;
	/** It was sketched or sculpted: Focus goes to where that was. */
	made?: boolean;
	/** A click does something else: the pixel probe, or a reference being picked. */
	clickTaken: boolean;
	/** The last scroll here, by which the next is told; null before one. */
	scrolled: ScrollRead | null;
}

/** The view as it is, from its controller. */
export function viewWhere(controller: ViewportController): ViewWhere {
	const state = controller.getState();
	const items = controller.pickedIn()?.items ?? [];
	return {
		tool: state.tool,
		boxSelect: state.boxSelect,
		editable: state.editable,
		scaleBoth: state.scaleBoth,
		pivot: state.pivotEdit
			? "on"
			: state.editable && items.length > 0 && state.pivotNote === null
				? "off"
				: null,
		tiling: state.tiling !== null,
		isolated: state.isolated !== null,
		clickTaken: state.probe.armed || refPicking() !== null,
		picked: items.length,
		made: controller.madePicked(),
		renames: (controller.pickedLast()?.path.length ?? 0) > 1,
		ungroups: items.length > 0 && controller.ungroups(items),
		touch: touchScreen(),
		...placeNow(),
		...controller.keysNow(),
	};
}

const DRAGS: Record<DragMode, string | null> = {
	orbit: "Orbit",
	look: "Look around",
	pan: "Move the view",
	zoom: "Zoom",
	box: "Select in a box",
	none: null,
};

type Flags = ReturnType<typeof flagsOf>;

function drags(where: ViewWhere, ask: Ask, button: number, cap: Cap): Gesture[] {
	return byMods(ask.mac, [cap], (f: Flags) => {
		const press = { button, pointerType: ask.hand, ...f };
		const does = dragMode(press, where.tool, where.boxSelect);
		if (does === "box" && clickAdds(press, where.boxSelect)) return "Add with a box";
		return DRAGS[does];
	});
}

function clicks(where: ViewWhere, ask: Ask): Gesture[] {
	if (!picks(where.tool) || where.clickTaken) return [];
	return byMods(ask.mac, [{ act: "click" }], (f) => {
		const reach = clickReach(f.altKey, f.ctrlKey || f.metaKey, where.altSteps);
		if (clickAdds({ pointerType: ask.hand, ...f }, where.boxSelect))
			return reach === "part" ? "Add the part itself" : "Add to what is picked";
		if (reach === "part") return "Pick the part itself";
		return reach === "down" ? "Pick one Model further in" : null;
	});
}

function scrolls({ scrolled }: ViewWhere, ask: Ask): Gesture[] {
	if (!scrolled) return [];
	const { e, pans, way } = scrolled;
	const say = { zoom: "Zoom", orbit: "Orbit", pan: "Move the view", speed: "Flying speed" };
	return byMods(ask.mac, [{ act: "scroll" }], (f) => {
		const { deltaX, deltaY, deltaMode } = e;
		return say[wheelScroll({ deltaX, deltaY, deltaMode, ...f }, 1, pans, way).kind];
	});
}

/** What flies, by the place of each key, as whichever hand has them. */
const flying = (action: Action) => keysOf(action).map((key) => ({ key, code: `Key${key}` }));

function viewKeys(where: ViewWhere, ask: Ask): { near: Gesture[]; quiet: Gesture[] } {
	const { picked, tiling, isolated } = where;
	const key = (id: ViewKey, say = VIEW[id].say ?? VIEW[id].name): Gesture[] => {
		const written = keysOf(VIEW[id])[0];
		if (!written) return [];
		const { mods, cap } = pressOf(written, ask.mac);
		return [{ mods, caps: [cap], say }];
	};
	const near = [
		...(where.made && !tiling
			? key("focus", "Go to where it was made")
			: picked > 0 && !tiling
				? key("focus", "Bring it near")
				: []),
		...(isolated ? key("isolate", "Show the whole place") : []),
	];
	const tools = tiling
		? []
		: [
				...key("select", where.tool === "select" ? "Put Select down" : "Select"),
				...(where.editable ? [...key("move"), ...key("rotate"), ...key("scale")] : []),
				...(where.pivot
					? key("pivot", where.pivot === "on" ? "Put Edit Pivot down" : "Edit Pivot")
					: []),
			];
	const quiet = [
		...(picked > 0 && !isolated ? key("isolate", "Show it alone") : []),
		...key("fit", "Show everything"),
		...tools,
		...key("space"),
		...key("stats").map((g) => ({ ...g, rare: true })),
	];
	return { near, quiet: quiet.map((g) => ({ ...g, quiet: true })) };
}

/** The camera's on the number pad, in every mode: named as they are pressed. */
export const turnGestures = ({ mac, typing }: Ask): Gesture[] => {
	if (typing) return [];
	const near = { ...VIEW.focus, say: "Bring it near" };
	return [...Object.values(TURNS), near].flatMap((action: Action) =>
		keysOf(action)
			.filter((written) => written.includes("Num "))
			.map((written) => {
				const { mods, cap } = pressOf(written, mac);
				return { mods, caps: [cap], say: action.say ?? action.name, quiet: true, rare: true };
			}),
	);
};

/** What works in the view now, the most useful first. */
export function viewGestures(where: ViewWhere, ask: Ask): Gesture[] {
	const { mac, hand, holding, typing } = ask;
	const alone = (k: string, say: string, code?: string): Gesture => ({
		mods: [],
		caps: [code ? { key: k, code } : { key: k }],
		say,
	});
	if (ask.dropping) return [];
	if (where.dragging) {
		const back = alone("Escape", "Put it back");
		return where.dragging === "handle"
			? [back]
			: [alone("R", "Turn it", "KeyR"), alone("T", "Tilt it", "KeyT"), back];
	}

	const fly: Gesture = { mods: [], caps: flying(HOLD.fly), say: "Fly" };
	const rise: Gesture = { mods: [], caps: flying(HOLD.rise), say: "Down and up" };
	const scroll = scrolls(where, ask);
	const flies = !typing && holding.codes.some((code) => flyCode(code) !== null);
	if (flies && !ask.holding.mods.includes("alt"))
		// The flying keys take Shift with them.
		return holding.mods.length === 0
			? [fly, rise, ...scroll.filter((g) => g.say === "Flying speed")]
			: [
					{ ...fly, mods: holding.mods },
					{ ...rise, mods: holding.mods },
					...scroll.filter((g) => g.say === "Flying speed"),
				];

	// A part under the press moves: any of them by a mouse, and by a pen or a finger what is picked.
	const finger = hand !== "mouse";
	const moves =
		where.editable && picks(where.tool) && !where.tiling && (where.picked > 0 || !finger)
			? [{ act: "drag" as const, on: finger ? "what is picked" : "a part" }]
			: [];
	const main = drags(where, ask, 0, { act: "drag" }).map((g) =>
		moves.length > 0 && g.mods.length === 0
			? { ...g, caps: [{ act: "drag" as const, on: "elsewhere" }] }
			: g,
	);
	const second = hand === "touch" ? [] : drags(where, ask, 2, { act: "rightDrag" });
	const middle = hand === "mouse" ? drags(where, ask, 1, { act: "middleDrag" }) : [];
	const move = [...middle, ...main, ...second].filter((g) => g.say === DRAGS.pan);
	const looks = second.filter((g) => g.say === DRAGS.look);
	const orbits = main.filter((g) => g.say === DRAGS.orbit);
	const nears = main.filter((g) => g.say === DRAGS.zoom);
	const boxes = main.filter((g) => ![DRAGS.orbit, DRAGS.pan, DRAGS.zoom].includes(g.say));
	const zooms = second.filter((g) => g.say === DRAGS.zoom).map((g) => ({ ...g, quiet: true }));
	const held = heldGestures(ask, { turn: "Orbit", move: "Move the view", zoom: "Zoom" });
	const camera = [
		// A hand with no wheel looks for the zoom first of all.
		...(hand === "mouse"
			? [...looks, ...move, ...orbits, ...nears]
			: [...nears, ...move, ...orbits, ...looks]),
		...held,
		...zooms,
	];
	const own = typing ? { near: [], quiet: [] } : viewKeys(where, ask);

	const both: Gesture[] =
		where.tool === "scale" &&
		where.editable &&
		where.picked > 0 &&
		!where.scaleBoth &&
		!where.tiling
			? [
					{
						mods: [commandMod(mac)],
						caps: [{ act: "drag", on: "a handle" }],
						say: "Scale both sides",
					},
				]
			: [];
	// Enter and Esc are heard before the view's own keys while tiling (tiling.ts).
	const tile = where.tiling && !typing ? [alone("Enter", "Make"), alone("Escape", "Cancel")] : [];
	return [
		...tile,
		...both,
		...camera,
		...own.near,
		...(typing ? [] : [fly]),
		...moves.map((cap) => ({ mods: [], caps: [cap], say: "Move it" })),
		...clicks(where, ask),
		...boxes,
		...scroll.map((g) => (g.say === "Zoom" ? { ...g, quiet: true } : g)),
		...(where.tiling ? [] : placeKeys(where, ask)),
		...own.quiet,
	];
}
