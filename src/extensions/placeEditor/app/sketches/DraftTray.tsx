/** The drafting tools beside each other, while one of them lies in the place: which are out, how they lie, and how they behave. */

import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Action } from "../../../../app/actions/action.js";
import { SKETCH } from "../../../../app/actions/sculpt.js";
import { cx } from "../../../../app/cx.js";
import { Icon, type IconName } from "../../../../app/icons.jsx";
import { roomChanged, roomLater } from "../../../../app/room.js";
import type { DraftKind } from "../../../../core/sketches/drafting.js";
import type { Lies } from "../../../../core/sketches/laid.js";
import { SettingGroup, TickRow } from "../shapes/SettingRow.jsx";
import type { DraftMode } from "./draftHandles.js";
import type { DraftWays, Glass } from "./draftWays.js";
import type { SketchSession, SketchState } from "./session.js";

export const DRAFTS: readonly (readonly [DraftKind, Action, string])[] = [
	["arm", SKETCH.arm, "Turn it by its round head"],
	["ruler", SKETCH.ruler, "Pull its end to make it longer"],
	["square", SKETCH.angle, "Press again for the one of 30 and 60 degrees"],
	["protractor", SKETCH.protractor, "Pull its hand to an angle, and draw along it"],
	["compass", SKETCH.compass, "Hold it by its top. Pull the pencil round"],
];
/** How they lie, and what a line drawn then does. */
export const LAID: readonly (readonly [Lies, string, IconName, string])[] = [
	["facing", "Facing", "vpAxes", "Square to you, as you look now"],
	["level", "Level", "tileGrid", "Flat, as on a table"],
	["upright", "Upright", "note", "As on a wall, facing you"],
	["surface", "Surface", "sketchWash", "Against what is there. Lines land on it"],
];
/** The handles, as they are everywhere. */
export const HANDLED: readonly (readonly [DraftMode, Action, string, IconName, string])[] = [
	["move", SKETCH.move, "Move", "vpMove", "Along an arrow, or by the middle"],
	["turn", SKETCH.turn, "Rotate", "vpRotate", "Round a ring: turned, or leant"],
	["size", SKETCH.scale, "Scale", "vpScale", "The middle for all of it. An arrow for its length"],
];
const GLASS: readonly (readonly [Glass, string])[] = [
	["clear", "Clear"],
	["soft", "Soft"],
	["full", "Dark"],
];
const studs = (v: number): string => `${Math.round(v * 1000) / 1000}`;

const Press = ({
	on,
	title,
	onClick,
	children,
	open,
}: {
	on?: boolean;
	open?: boolean;
	title: string;
	onClick: () => void;
	children: ReactNode;
}) => (
	<button
		type="button"
		className={cx("draft-word", (on || open) && "on")}
		aria-pressed={on}
		aria-expanded={open}
		title={title}
		onClick={onClick}
	>
		{children}
	</button>
);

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
	const isShown = isOut && draft.ways.bar;
	// The row of keys goes round it.
	useLayoutEffect(() => {
		if (!isShown) return;
		roomChanged();
		return roomLater;
	}, [isShown]);
	if (!draft?.ways.bar) return null;
	const { ways, out, kind: own } = draft;
	const tick = (label: string, which: Exclude<keyof DraftWays, "glass" | "lies" | "handles">) => (
		<TickRow
			label={label}
			on={ways[which]}
			set={(on) => session.draftSet({ [which]: on } as Partial<DraftWays>)}
		/>
	);
	return (
		<div ref={tray} className="draft-tray" role="toolbar" aria-label="Drafting tools">
			<span className="draft-group">
				{DRAFTS.map(([kind, { name, icon }, title]) => (
					<button
						key={kind}
						type="button"
						className={cx(own === kind ? "on" : out.includes(kind) && "out")}
						aria-pressed={out.includes(kind)}
						aria-label={name}
						title={`${name}. ${title}`}
						onClick={() => session.draftWith(kind)}
					>
						<Icon name={icon} size={22} />
					</button>
				))}
			</span>
			<span className="draft-group" role="group" aria-label="Handles">
				{HANDLED.map(([mode, , name, icon, title]) => (
					<button
						key={mode}
						type="button"
						className={cx(ways.handles === mode && "on")}
						aria-pressed={ways.handles === mode}
						aria-label={name}
						title={`${name}. ${title}. Again for none`}
						onClick={() => session.draftBy(mode)}
					>
						<Icon name={icon} size={20} />
					</button>
				))}
			</span>
			{state.on !== "paper" && (
				<span className="draft-group" role="group" aria-label="How it lies">
					{LAID.map(([lies, name, icon, title]) => (
						<Press
							key={lies}
							on={ways.lies === lies}
							title={`${name}. ${title}. Press again to lay it anew`}
							onClick={() => session.draftLies(lies)}
						>
							<Icon name={icon} size={18} />
							{name}
						</Press>
					))}
				</span>
			)}
			<span className="draft-group">
				<Press
					title="Brings the tool in hand to what you look at now"
					onClick={() => session.draftHere()}
				>
					<Icon name="vpCapture" size={18} />
					To My View
				</Press>
				<Press title="Takes you to where you put the tool from" onClick={() => session.draftLook()}>
					<Icon name="vpRiseCamera" size={18} />
					To Its View
				</Press>
				<Press open={open} title="Steps, joining, marks and glass" onClick={() => setOpen(!open)}>
					Options
				</Press>
				<Press title="Esc" onClick={() => session.draftAway()}>
					Put Away
				</Press>
			</span>
			{open && (
				<div className="draft-options" role="group" aria-label="Drafting options">
					<SettingGroup name="By Steps">
						{tick("Move on a grid", "move")}
						{tick("Turn and lean by 15°", "turn")}
						{tick("Lengths of half a mark", "line")}
						<p className="draft-said">Shift does it the other way.</p>
					</SettingGroup>
					<SettingGroup name="On the Sheet">
						<TickRow
							label="Join ends and corners"
							on={state.joins}
							set={(on) => session.join(on)}
						/>
						{tick("Lines go on from edge to edge", "follows")}
						{tick("New tools lie as the last one", "beside")}
						{tick("One tool at a time", "single")}
						{tick("Undo moves tools too", "undoes")}
					</SettingGroup>
					<SettingGroup name="In the Place">
						<div className="draft-row">
							<span>Distance</span>
							<span className="draft-size">
								<button type="button" aria-label="Nearer" onClick={() => session.draftPush(-2)}>
									<Icon name="minus" size={16} />
								</button>
								<output>Nearer, further</output>
								<button type="button" aria-label="Further" onClick={() => session.draftPush(2)}>
									<Icon name="plus" size={16} />
								</button>
							</span>
						</div>
						<p className="draft-said">Or by its handles, or G and a scroll.</p>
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
						{tick("Show this bar", "bar")}
						<p className="draft-said">Off, the Tool Plaza brings it back.</p>
					</SettingGroup>
				</div>
			)}
		</div>
	);
}
