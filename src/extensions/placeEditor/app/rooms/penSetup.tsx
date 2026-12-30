/** What of the pen is used, in Sculpt and in Sketch. A pen with a gear: by itself it was taken for a tool that draws (May, 29 Dec 2026). */

import { Icon } from "../../../../app/icons.jsx";
import type { Tool } from "./Tool.jsx";

export const PEN_SETUP = {
	id: "pen",
	icon: "sketchInk",
	face: (
		<span className="vp-pen-setup">
			<Icon name="sketchInk" size={20} />
			<Icon name="settings" size={13} />
		</span>
	),
	label: "Pen Settings",
	short: "Pen Setup",
	title: "What of the pen is used, and when a line is made clean",
} satisfies Partial<Tool>;
