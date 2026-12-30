/** The drafting tools beside each other, while one of them lies in the place, and how they behave. */

import { useEffect, useRef, useState } from "react";
import type { Action } from "../../../../app/actions/action.js";
import { SKETCH } from "../../../../app/actions/sculpt.js";
import { cx } from "../../../../app/cx.js";
import { Icon } from "../../../../app/icons.jsx";
import type { DraftKind } from "../../../../core/sketches/drafting.js";
import { SettingGroup, TickRow } from "../shapes/SettingRow.jsx";
import type { DraftWays, Glass } from "./draftWays.js";
import type { SketchSession, SketchState } from "./session.js";

export const DRAFTS: readonly (readonly [DraftKind, Action, string])[] = [
	["arm", SKETCH.arm, "Turn it by its round head"],
	["ruler", SKETCH.ruler, "Pull its end to make it longer"],
	["square", SKETCH.angle, "Press again for the other one"],
	["protractor", SKETCH.protractor, "Pull its hand to an angle, and draw along it"],
	["compass", SKETCH.compass, "Open it by its top. Pull the pencil round"],
];
const GLASS: readonly (readonly [Glass, string])[] = [
	["clear", "Clear"],
	["soft", "Soft"],
	["full", "Dark"],
];
const studs = (v: number): string => `${Math.round(v * 1000) / 1000}`;

export function DraftTray({ session, state }: { session: SketchSession; state: SketchState }) {
	const { draft } = state;
	const [open, setOpen] = useState(false);
	const tray = useRef<HTMLDivElement>(null);
	const isOut = draft !== null;
	useEffect(() => {
		if (!open) return;
		// It goes as one draws on.
		const away = (e: PointerEvent) => {
			if (!(e.target instanceof Node && tray.current?.contains(e.target))) setOpen(false);
		};
		addEventListener("pointerdown", away, true);
		return () => removeEventListener("pointerdown", away, true);
	}, [open]);
	useEffect(() => {
		if (!isOut) setOpen(false);
	}, [isOut]);
	if (!draft) return null;
	const { ways, out, kind: own } = draft;
	const tick = (label: string, which: Exclude<keyof DraftWays, "glass">) => (
		<TickRow
			label={label}
			on={ways[which]}
			set={(on) => session.draftSet({ [which]: on } as Partial<DraftWays>)}
		/>
	);
	return (
		<div ref={tray} className="draft-tray" role="toolbar" aria-label="Drafting tools">
			{DRAFTS.map(([kind, { name, icon }, title]) => (
				<button
					key={kind}
					type="button"
					className={cx(own === kind ? "on" : out.includes(kind) && "out")}
					aria-pressed={out.includes(kind)}
					aria-label={name}
					title={`${name}. ${title}`}
					// One is always out here: Put Away is what takes it.
					onClick={() =>
						(own !== kind || kind === "square" || out.length > 1) && session.draftWith(kind)
					}
				>
					<Icon name={icon} size={22} />
				</button>
			))}
			<span className="draft-line" />
			<button
				type="button"
				className={cx("draft-word", open && "on")}
				aria-expanded={open}
				title="Steps, joining, size and how clear they are"
				onClick={() => setOpen(!open)}
			>
				Options
			</button>
			<button
				type="button"
				className="draft-word"
				title="On what you look at now"
				onClick={() => session.draftHere()}
			>
				Lay Here
			</button>
			<button type="button" className="draft-word" onClick={() => session.draftAway()}>
				Put Away
			</button>
			{open && (
				<div className="draft-options" role="group" aria-label="Drafting options">
					<SettingGroup name="By Steps">
						{tick("Move on a grid", "move")}
						{tick("Turn by 15°", "turn")}
						{tick("Lines of half a mark", "line")}
						<p className="draft-said">Shift does it the other way.</p>
					</SettingGroup>
					<SettingGroup name="On the Sheet">
						<TickRow
							label="Join ends and corners"
							on={state.joins}
							set={(on) => session.join(on)}
						/>
						{tick("Keep each tool out", "keeps")}
						{tick("Undo moves tools too", "undoes")}
					</SettingGroup>
					<SettingGroup name="Look">
						<div className="draft-row">
							<span>One mark</span>
							<span className="draft-size">
								<button type="button" aria-label="Finer" onClick={() => session.draftSize(-1)}>
									<Icon name="minus" size={16} />
								</button>
								<output>{studs(draft.size)} studs</output>
								<button type="button" aria-label="Coarser" onClick={() => session.draftSize(1)}>
									<Icon name="plus" size={16} />
								</button>
							</span>
						</div>
						<div className="draft-row">
							<span>Glass</span>
							<span className="draft-ways" role="radiogroup" aria-label="Glass">
								{GLASS.map(([glass, name]) => (
									<label key={glass} className={cx(ways.glass === glass && "on")}>
										<input
											type="radio"
											name="draft-glass"
											checked={ways.glass === glass}
											onChange={() => session.draftSet({ glass })}
										/>
										{name}
									</label>
								))}
							</span>
						</div>
					</SettingGroup>
				</div>
			)}
		</div>
	);
}
