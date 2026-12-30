/** The drafting tools beside each other, while one of them lies in the place: which are out, how they lie, and how they behave. */

import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Action } from "../../../../app/actions/action.js";
import { SKETCH } from "../../../../app/actions/sculpt.js";
import { cx } from "../../../../app/cx.js";
import { Icon, type IconName } from "../../../../app/icons.jsx";
import { roomChanged, roomLater } from "../../../../app/room.js";
import { StepSlider } from "../../../../app/StepSlider.jsx";
import { type DraftKind, PLAIN_SIZES } from "../../../../core/sketches/drafting.js";
import type { Lies } from "../../../../core/sketches/laid.js";
import { SettingGroup, SettingRow, TickRow } from "../shapes/SettingRow.jsx";
import type { DraftMode } from "./draftHandles.js";
import type { DraftWays, Glass } from "./draftWays.js";
import type { SketchSession, SketchState } from "./session.js";

export const DRAFTS: readonly (readonly [DraftKind, Action, string])[] = [
	["arm", SKETCH.arm, "Turn it by its round head. Swing a ruler by its end"],
	["ruler", SKETCH.ruler, "Pull its end to make it longer"],
	["square", SKETCH.angle, "Press again for the one of 30 and 60 degrees"],
	["protractor", SKETCH.protractor, "Pull its hand to an angle. Press again for all 360°"],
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
const ANGLE = {
	...{ min: -180, max: 180, step: 1, unit: "°" as const },
	limits: [-180, 180] as readonly [number, number],
};
const OVER = { ...ANGLE, min: -90, max: 90, limits: [-90, 90] as readonly [number, number] };
const GLASS: { value: Glass; text: string }[] = [
	{ value: "clear", text: "Clear" },
	{ value: "soft", text: "Soft" },
	{ value: "full", text: "Dark" },
];
/** What a mark may be, and what it is where that is none of those. */
const marksOf = (size: number): { value: number; text: string }[] =>
	[...new Set([...PLAIN_SIZES, size])]
		.sort((a, b) => a - b)
		.map((value) => ({ value, text: `${studs(value)} studs` }));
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
				<Press open={open} title="Rotation, lines, steps and glass" onClick={() => setOpen(!open)}>
					Options
				</Press>
				<Press title="Esc" onClick={() => session.draftAway()}>
					Put Away
				</Press>
			</span>
			{open && (
				<div
					className="draft-options shapes-panel shapes-panel--groups"
					role="group"
					aria-label="Drafting options"
				>
					{draft.turned && (
						<SettingGroup name="Rotation">
							{(["X", "Y", "Z"] as const).map((axis, i) => (
								<SettingRow
									key={axis}
									label={axis}
									// Past a quarter over, the other two say it: as in Orientation.
									{...(i === 0 ? OVER : ANGLE)}
									value={draft.turned?.[i] ?? 0}
									onChange={(v) => {
										const to = [...(draft.turned ?? [0, 0, 0])] as [number, number, number];
										to[i] = v;
										session.draftTurn(to);
									}}
									onEnd={() => session.draftTurned()}
								/>
							))}
							{own === "arm" && (
								<SettingRow
									label="Between rulers"
									{...{ ...ANGLE, min: 0, limits: [0, 180] as const }}
									value={draft.swing}
									onChange={(v) => session.draftSwing(v)}
									onEnd={() => session.draftTurned()}
								/>
							)}
						</SettingGroup>
					)}
					<SettingGroup name="Lines">
						{tick("Go on from edge to edge", "follows")}
						<TickRow
							label="Join ends and corners"
							on={state.joins}
							set={(on) => session.join(on)}
						/>
						{tick("Lengths of half a mark", "line")}
					</SettingGroup>
					<SettingGroup name="Look">
						<div className="shapes-number">
							<span className="shapes-name">One mark</span>
							<StepSlider<number>
								label="Studs to a mark"
								stops={marksOf(Math.round(draft.size * 1000) / 1000)}
								value={Math.round(draft.size * 1000) / 1000}
								onChange={(size) => session.draftMark(size)}
							/>
						</div>
						<div className="shapes-number">
							<span className="shapes-name">Glass</span>
							<StepSlider<Glass>
								label="Glass"
								stops={GLASS}
								value={ways.glass}
								onChange={(glass) => session.draftSet({ glass })}
							/>
						</div>
						<TickRow
							label="Show this bar"
							on={ways.bar}
							set={(bar) => {
								session.draftSet({ bar });
								if (!bar) session.say("The Tool Plaza brings it back: Drafting, Show Their Bar");
							}}
						/>
					</SettingGroup>
					<SettingGroup name="Tools">
						{tick("New ones lie beside the last", "beside")}
						{tick("One at a time", "single")}
						{tick("Move on a grid", "move")}
						{tick("Turn by 15°", "turn")}
						{tick("Undo moves them too", "undoes")}
					</SettingGroup>
				</div>
			)}
		</div>
	);
}
