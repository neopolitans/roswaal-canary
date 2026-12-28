/**
 * DataModel as a tool of Sculpt and Sketch: one press has it beside the view,
 * where it stays, with what is made in the mode in view first (`BesideRows.tsx`).
 */

import { useHasPanels, useWorkspaceControls } from "../../../../app/Workspace.jsx";
import type { Tool } from "../rooms/Tool.jsx";
import type { Root } from "./rows.js";

/** So long a panel may take to come, in milliseconds. */
const COMES = 1500;

/** Brings the rows of `root` to the top of DataModel, once they are there. */
function showRoot(root: Root): void {
	const until = performance.now() + COMES;
	const look = () => {
		const row = document.querySelector<HTMLElement>(`[data-beside="${root}"]`);
		if (row && row.offsetHeight > 0) row.scrollIntoView({ block: "start" });
		else if (performance.now() < until) requestAnimationFrame(look);
	};
	requestAnimationFrame(look);
}

/** None where there are no panels: a second view. */
export function useDataModelTool(root: Root): Tool[] {
	const has = useHasPanels();
	const { cardShown, toggleCard } = useWorkspaceControls();
	if (!has) return [];
	const on = cardShown("datamodel");
	return [
		{
			id: "datamodel",
			icon: "vpExplorer",
			label: "DataModel",
			title:
				root === "sketches"
					? "The sketch's layers and notes, and all of the place"
					: "The sculptures, and all of the place",
			on,
			run: () => {
				toggleCard("datamodel");
				if (!on) showRoot(root);
			},
		},
	];
}
