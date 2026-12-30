/** Whether the menu at the hand is there, and how one goes from one way of working to another. */

import { APP } from "../../../../app/actions/more.js";
import { offered } from "../../../../app/actions/offers.js";
import { kept } from "../../../../app/drawRoom.js";
import type { ViewportController } from "../viewport/controller.js";
import type { RowMode } from "./menuRows.js";

/** Whether its key opens it. */
export const useHandMenu = kept<"on" | "off">("roswaal.hand.menu", ["on", "off"], () => "on");

/** Whether the words have their icons, and whether the rows of the other ways of working are there. */
export const useMenuIcons = kept<"on" | "off">("roswaal.hand.menuIcons", ["on", "off"], () => "on");
export const useMenuRows = kept<"all" | "one">(
	"roswaal.hand.menuRows",
	["all", "one"],
	() => "all",
);

/** From the place: to another way of working in it, or to its scripts. */
export const goFrom =
	(controller: Pick<ViewportController, "goTo">) =>
	(mode: RowMode): void => {
		if (mode === "script") offered().get(APP.script.id)?.run({});
		else void controller.goTo(mode);
	};
