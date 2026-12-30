/** What Sketch's bars and panels are made of: its tools, its papers, and the pencil's colour. */

import { useState } from "react";
import { ColourPicker } from "../../../../app/ColourPicker.jsx";
import { hexOfRgb, rgbOfHexText } from "../../../../app/colourMath.js";
import { cx } from "../../../../app/cx.js";
import { Icon, type IconName } from "../../../../app/icons.jsx";
import { PAPER_WAYS } from "./papers.js";
import { COLOURS, type SketchOpen, type SketchSession, type SketchState } from "./session.js";
import type { SketchTool } from "./tools.js";

/** The tools, each with its key's name in the table and its icon. */
export const TOOLS: readonly (readonly [SketchTool, IconName, string, string])[] = [
	["pencil", "shapesDraw", "Pencil", "Draw"],
	["ink", "sketchInk", "Ink", "A smooth line, thin to thick"],
	["edit", "vpSelect", "Edit", "Press a line, and drag its points"],
	["highlight", "sketchHighlight", "Highlight", "Mark what is there"],
	["wash", "sketchWash", "Wash", "A soft, wide shade"],
	["rub", "shapesRub", "Rub Out", "Take away what is on this layer"],
];

export const SHEETS: Record<Exclude<SketchOpen, "colour" | null>, string> = {
	papers: "Papers",
	layers: "Layers",
	pen: "Pen Settings",
};

export function Papers({ session, state }: { session: SketchSession; state: SketchState }) {
	const papers = state.pages.filter(({ paper }) => paper);
	return (
		<div className="shapes-panel sketch-papers">
			<div className="sketch-ways" role="group" aria-label="New paper">
				{PAPER_WAYS.map(([way, label]) => (
					<button key={way} type="button" className="tb" onClick={() => session.addPaper(way)}>
						{label}
					</button>
				))}
				<button type="button" className="tb" onClick={() => session.placePaper(true)}>
					On a wall
				</button>
			</div>
			{papers.map(({ id, name, hidden }) => {
				const picked = id === state.page && state.on === "paper";
				return (
					<div key={id} className={cx("sketch-paper", picked && "on")}>
						{picked ? (
							<input
								key={name}
								aria-label="Name"
								defaultValue={name}
								onBlur={(e) => e.target.value !== name && session.renamePage(id, e.target.value)}
								onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
							/>
						) : (
							<button type="button" className="sketch-name" onClick={() => session.pickPage(id)}>
								{name}
							</button>
						)}
						<button
							type="button"
							className="tb icon-only"
							aria-label={hidden ? `Show ${name}` : `Hide ${name}`}
							onClick={() => session.hidePage(id)}
						>
							<Icon name={hidden ? "eyeOff" : "eye"} size={18} />
						</button>
						<button
							type="button"
							className="tb icon-only"
							aria-label={`Delete ${name}`}
							onClick={() => session.removePage(id)}
						>
							<Icon name="remove" size={18} />
						</button>
					</div>
				);
			})}
		</div>
	);
}

/** The pencil's colour, in the picker beside its button; its own twelve are its swatches. */
export function PencilColour({
	session,
	colour,
	anchor,
	form = "compact",
}: {
	session: SketchSession;
	colour: string;
	anchor: HTMLElement | null;
	form?: "full" | "compact";
}) {
	const [was] = useState(colour);
	const close = (to: string) => {
		session.setPencil({ colour: to });
		session.settle();
		session.setOpen(null);
	};
	return (
		<ColourPicker
			value={rgbOfHexText(was) ?? [35, 40, 47]}
			label="Pencil"
			anchor={anchor}
			form={form}
			swatches={PENCIL_SWATCHES}
			onChange={(rgb) => session.setPencil({ colour: hexOfRgb(rgb) })}
			onCancel={() => close(was)}
			onCommit={(rgb) => close(hexOfRgb(rgb))}
		/>
	);
}
const PENCIL_SWATCHES = {
	label: "Pencil",
	colours: COLOURS.flatMap((one) => (rgbOfHexText(one) ? [rgbOfHexText(one)!] : [])),
};
