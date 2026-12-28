/**
 * What Show Keys says in a second window: while it only looks, what else can
 * be done there, which nothing on the picture gives away.
 */

import type { Action } from "../../../../app/actions/action.js";
import { keysOf } from "../../../../app/actions/keys.js";
import { PLACE, VIEW } from "../../../../app/actions/place.js";
import { SCULPT } from "../../../../app/actions/sculpt.js";
import { type Ask, type Gesture, pressOf } from "../../../../app/showkeys/gestures.js";
import type { KeySurface } from "../../../../app/showkeys/surfaces.js";
import { sketchGestures } from "../sketches/gestures.js";
import type { ViewportController } from "../viewport/controller.js";
import { turnGestures, viewGestures, viewWhere } from "../viewport/viewGestures.js";

/** What the window may do, and does. */
export interface SecondMay {
	draws: boolean;
	builds: boolean;
	building: boolean;
}

const key = (action: Action, say: string, { mac }: Ask): Gesture[] =>
	keysOf(action, mac)
		.slice(0, 1)
		.map((written) => {
			const { mods, cap } = pressOf(written, mac);
			return { mods, caps: [cap], say };
		});

export function secondGestures(
	controller: ViewportController,
	{ draws, builds, building }: SecondMay,
	ask: Ask,
): readonly Gesture[] {
	const pad = turnGestures(ask);
	if (controller.getState().sketching) return [...pad, ...sketchGestures(ask, controller.keysSaid)];
	const ways = ask.typing
		? []
		: [
				...(draws ? key(VIEW.sketches, "Sketch", ask) : []),
				...(builds && !building ? key(VIEW.select, "Build", ask) : []),
				...key(SCULPT.bare, "Minimal View", ask),
			];
	// Nothing here is done with DataModel's rows, whose keys are said for what is picked.
	const where = { ...viewWhere(controller), renames: false, ungroups: false, picked: 0 };
	const view = viewGestures(where, ask).filter(({ taken }) => !taken);
	const picked = controller.pickedIn() !== null;
	const tree = [
		...(picked ? key(PLACE.duplicate, "Duplicate", ask) : []),
		...(picked ? key(PLACE.delete, "Delete", ask) : []),
		...key(PLACE.insert, "Insert", ask),
	];
	return building
		? [...pad, ...view, ...[...tree, ...ways].map((g) => ({ ...g, quiet: true }))]
		: [...pad, ...ways, ...view];
}

export const secondSurface = (
	controller: ViewportController,
	element: () => Element | null,
	may: () => SecondMay,
): KeySurface => ({
	element,
	main: true,
	subscribe: controller.subscribe,
	doing: () => controller.keysNow().dragging !== null,
	stays: (hand) => hand !== "touch" && !may().building,
	gestures: (ask) => secondGestures(controller, may(), ask),
});
