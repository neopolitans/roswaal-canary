/** What of a place can be done now, for the search for an action (`src/app/actions/offers.ts`). */

import { PLACE_MORE } from "../../../app/actions/more.js";
import { type Offer, type Offers, offersOf } from "../../../app/actions/offers.js";
import { PLACE, TURNS, type TurnKey, VIEW } from "../../../app/actions/place.js";
import {
	copyPlaceJson,
	editAsModel,
	requestTreeAction,
	saveModelFile,
	type TreeRequest,
} from "../../../app/placeActions.js";
import { isSubclassOf } from "../../../core/roblox.js";
import { askHand } from "./shapes/handAsks.js";
import type { ViewportController } from "./viewport/controller.js";
import { type ActionView, type ViewActionId, viewAction } from "./viewport/viewActions.js";

interface Doing {
	controller: ViewportController;
	view: ActionView;
	/** As the bar's own button: with editing off, it asks to turn it on. */
	press: (id: ViewActionId, needsEditing: boolean) => void;
	onTreeWanted?: () => void;
	onEditingWanted: () => Promise<boolean>;
}

const PICK = "Pick something first";

export function placeOffers({
	controller,
	view,
	press,
	onTreeWanted,
	onEditingWanted,
}: Doing): Offers {
	const state = controller.getState();
	const picked = controller.pickedIn();

	/** An action of the view's, or the bar's, as its button has it. */
	const own = (id: ViewActionId, switches = false): Offer => {
		const shown = viewAction(id, view);
		const why = () => {
			if (id === "focus") return controller.focusOff()?.replace(/\.$/, "");
			if (view.picked === 0 && ["clear", "isolate", "tile", "pivot"].includes(id)) return PICK;
			if (!shown.disabled || shown.needsEditing) return undefined;
			if (id === "undo" || id === "redo") return `Nothing to ${id}`;
			// What a greyed one's hint says after its name.
			return shown.title.replace(/^[^.]*\. /, "");
		};
		return {
			why: why(),
			...(switches ? { on: shown.on } : {}),
			run: () => press(id, shown.needsEditing),
		};
	};
	/** The view's own, which are there in Sculpt and Sketch as well. */
	const turns = Object.keys(TURNS) as TurnKey[];
	const always = {
		...offersOf(
			TURNS,
			Object.fromEntries(
				turns.map((turn) => [
					turn,
					{
						...(turn === "ortho" ? { on: state.ortho } : {}),
						run: () => controller.turnView(turn),
					},
				]),
			),
		),
		...offersOf(VIEW, {
			shapes: own("shapes"),
			sketches: own("sketches"),
			space: own("space"),
			focus: own("focus"),
			fit: own("fit"),
			isolate: own("isolate"),
			stats: own("stats", true),
		}),
	};
	// Those have the view, and the place waits under them.
	if (state.shaping || state.sketching) return always;

	const withPicked = (run: (stamp: string, indexes: number[]) => void, why?: string): Offer => ({
		why: picked ? why : PICK,
		run: () => picked && run(picked.stamp, [...picked.items]),
	});
	const tree = (action: TreeRequest["action"], why?: string) =>
		withPicked((stamp, indexes) => {
			if (requestTreeAction({ action, stamp, indexes }) === "waiting") onTreeWanted?.();
		}, why);
	const hierarchy = (
		action: "selectChildren" | "selectDescendants" | "selectParent" | "selectAncestors",
	) => tree(action, (picked && controller.hierarchyProblem(picked.items, action)) || undefined);

	const { pick } = state;
	const notPart = () => {
		if (!pick) return PICK;
		if (pick.count > 1) return "Pick one part by itself";
		return isSubclassOf(pick.className, "BasePart") ? undefined : "Pick a part";
	};
	/** Written as Properties would, and with editing off it is asked for first. */
	const write = (name: string, to: (was: unknown) => unknown) =>
		void onEditingWanted().then((on) => {
			if (on) void controller.setProperty(name, to);
		});
	const flips = (name: string): Offer => ({
		why: notPart(),
		run: () => write(name, (was) => !was),
	});

	return {
		...always,
		...offersOf(PLACE, {
			undo: own("undo"),
			redo: own("redo"),
			insert: own("insert"),
			duplicate: own("duplicate"),
			delete: own("delete"),
			rename: withPicked(() => controller.onRename?.()),
			group: tree("group"),
			groupFolder: tree("groupFolder"),
			ungroup: tree(
				"ungroup",
				picked && !controller.ungroups(picked.items) ? "Pick a Model or a Folder" : undefined,
			),
		}),
		...offersOf(VIEW, {
			select: own("select"),
			move: own("move"),
			rotate: own("rotate"),
			scale: own("scale"),
			pivot: own("pivot", true),
			clear: own("clear"),
		}),
		...offersOf(PLACE_MORE, {
			ring: { run: () => askHand({ what: "ring" }) },
			hand: { run: () => askHand({ what: "menu" }) },
			tile: own("tile"),
			inPlace: tree("duplicateInPlace"),
			children: hierarchy("selectChildren"),
			descendants: hierarchy("selectDescendants"),
			parent: hierarchy("selectParent"),
			ancestors: hierarchy("selectAncestors"),
			copyJson: withPicked((stamp, indexes) => void copyPlaceJson(stamp, indexes)),
			saveModel: withPicked((stamp, indexes) => void saveModelFile(stamp, indexes)),
			editModel: withPicked((stamp, indexes) => void editAsModel(stamp, indexes)),
			box: own("box", true),
			bothSides: own("bothSides", true),
			transparency: {
				why: notPart(),
				run: ({ value }) => {
					if (value !== undefined) write("Transparency", () => value);
				},
			},
			moveSnap: {
				run: ({ value }) => value && controller.setSnap({ move: value, moveOn: true }),
			},
			turnSnap: {
				run: ({ value }) => value && controller.setSnap({ rotate: value, rotateOn: true }),
			},
			anchored: flips("Anchored"),
			canCollide: flips("CanCollide"),
			locked: flips("Locked"),
			castShadow: flips("CastShadow"),
		}),
	};
}
