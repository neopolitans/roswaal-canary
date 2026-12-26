/**
 * The modes of the place editor: what a drag in the view works on. In one
 * list, which the tabs in the top row are drawn from (`ModeTabs.tsx`).
 */

import type { IconName } from "../../../../app/icons.jsx";

export type ViewMode = "build" | "sculpt" | "sketch";

export interface ViewModeLook {
	id: ViewMode;
	label: string;
	icon: IconName;
	title: string;
}

export const VIEW_MODES: readonly ViewModeLook[] = [
	{ id: "build", label: "Build", icon: "instance", title: "Pick, move and change what is here" },
	{
		id: "sculpt",
		label: "Sculpt",
		icon: "shapes",
		title: "Draw paths, ropes and rings out of parts",
	},
	{
		id: "sketch",
		label: "Sketch",
		icon: "sketch",
		title: "Draw on papers and on what is here. It is never part of the place",
	},
];

/** The mode a view with these out is in. */
export const modeOf = ({
	shaping,
	sketching,
}: {
	shaping: unknown;
	sketching: unknown;
}): ViewMode => (shaping ? "sculpt" : sketching ? "sketch" : "build");
