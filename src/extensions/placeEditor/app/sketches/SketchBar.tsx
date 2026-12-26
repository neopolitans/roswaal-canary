/**
 * Sketch in the place editor's own chrome, as `shapes/SculptBar.tsx` has
 * Sculpt. There is no Done: what is sketched is kept as it is drawn.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { hexOfRgb } from "../../../../app/colourMath.js";
import { useColourPrefs } from "../../../../app/colourPrefs.js";
import type { IconName } from "../../../../app/icons.jsx";
import { Menu } from "../../../../app/Menu.jsx";
import { type Corner, over } from "../BarChips.jsx";
import {
	Bare,
	ColourChips,
	FlatChip,
	HandChip,
	Joined,
	ModePanel,
	RowChip,
	ViewMore,
} from "../shapes/modeParts.jsx";
import { RUBBERS } from "../shapes/rubHand.js";
import { ModeSteps } from "../shapes/SculptBar.jsx";
import { PenSettings } from "../shapes/ShapesPanel.jsx";
import { SizeNumber, type SizeOf } from "../shapes/SizeNumber.jsx";
import { Tile } from "../Viewport.jsx";
import { type SketchKey, sketchKeyFor } from "./gestures.js";
import { Layers } from "./Layers.jsx";
import { Papers, PencilColour, SHEETS, TOOLS } from "./SketchesMode.jsx";
import { COLOURS, type DrawnOn, type SketchSession, type SketchState } from "./session.js";
import type { Pencil } from "./stroke.js";
import { SIZES, STRENGTHS } from "./tools.js";

interface Of {
	session: SketchSession;
}
const useSession = (session: SketchSession): SketchState =>
	useSyncExternalStore(session.subscribe, session.getState);

function ToolTile({ session, of }: Of & { of: (typeof TOOLS)[number] }) {
	const [tool, icon, label, title] = of;
	const { tool: now } = useSession(session);
	return (
		<Tile
			icon={icon}
			label={label}
			title={`${title} (${sketchKeyFor(tool)})`}
			keys={sketchKeyFor(tool)}
			on={now === tool}
			role="radio"
			aria-checked={now === tool}
			onClick={() => session.take(tool)}
		/>
	);
}
/** The bar's first group is what draws; the rubber is the tile past Undo and Redo, which stay where they are. */
export const SketchTools = ({ session }: Of) =>
	TOOLS.filter(([tool]) => tool !== "rub").map((of) => (
		<ToolTile key={of[0]} session={session} of={of} />
	));
export const SketchPut = ({ session }: Of) =>
	TOOLS.filter(([tool]) => tool === "rub").map((of) => (
		<ToolTile key={of[0]} session={session} of={of} />
	));

export function SketchSteps({ session }: Of) {
	const { canUndo, canRedo } = useSession(session);
	return <ModeSteps canUndo={canUndo} canRedo={canRedo} step={(which) => session.step(which)} />;
}

/** A line of the pencil in hand, as large as its chip has room for. */
function PencilFace({ colour, size, strong, kind }: Pencil) {
	const width = Math.min(12, Math.max(1.5, size / (kind === "wash" ? 8 : 2)));
	return (
		<svg className="vp-sample" width="46" height="24" viewBox="0 0 46 24" aria-hidden="true">
			<path
				d="M8 15c4-8 9-9 12-3s7 6 10 0 5-5 8-3"
				stroke={colour}
				strokeWidth={width}
				strokeOpacity={kind === "wash" ? strong * 0.45 : strong}
				strokeLinecap={kind === "highlight" ? "butt" : "round"}
			/>
		</svg>
	);
}

/** The most of the last colours shown. */
const DYES = 3;

export function SketchRow({ session }: Of) {
	const state = useSession(session);
	const { tool, pencil, rubber, tidy, on, square, flat, open } = state;
	const dye = useRef<HTMLButtonElement>(null);
	const { recent } = useColourPrefs();
	const size: SizeOf = {
		label: "Size",
		value: pencil.size,
		range: SIZES,
		unit: "pixels",
		onChange: (v) => session.setPencil({ size: v }),
		onEnd: () => session.settle(),
	};
	const where = <WhereChip session={session} on={on} />;
	const layers = (
		<RowChip
			icon="layers"
			label="Layers"
			title="Its layers, and how far the scene fades"
			named={false}
			on={open === "layers"}
			onClick={() => session.setOpen(open === "layers" ? null : "layers")}
		/>
	);
	if (tool === "rub")
		return (
			<>
				<Joined label="What goes">
					<RowChip
						label="Part of it"
						title="What it is on goes. Twice on a line takes all of it"
						on={!rubber.whole}
						onClick={() => session.setRubber({ whole: false })}
					/>
					<RowChip
						label="All of it"
						title="All of any line it touches goes"
						on={rubber.whole}
						onClick={() => session.setRubber({ whole: true })}
					/>
				</Joined>
				<SizeNumber
					label="Rubber"
					value={rubber.size}
					range={RUBBERS}
					unit="pixels"
					keys="[ ]"
					onChange={(v) => session.setRubber({ size: v })}
					onEnd={() => undefined}
				/>
				{where}
				{layers}
			</>
		);
	const hand = (
		<HandChip
			name={TOOLS.find(([one]) => one === tool)?.[2] ?? ""}
			face={<PencilFace {...pencil} />}
			size={size}
			open={open === "pen"}
			onOpen={() => session.setOpen(open === "pen" ? null : "pen")}
		/>
	);
	if (tidy)
		return (
			<>
				{hand}
				<Joined label="What it is">
					<RowChip label={tidy.name} title="What the line was made" on onClick={() => undefined} />
					{tidy.also.map((other) => (
						<RowChip
							key={other}
							label={other}
							title="Make it that"
							on={false}
							onClick={() => session.tidyTo(other)}
						/>
					))}
					<RowChip
						label="As drawn"
						title="The line as you drew it"
						on={false}
						onClick={() => session.tidyUndo()}
					/>
				</Joined>
				<RowChip
					label="Perfect"
					title="Make it even (Shift while it is held)"
					onClick={() => session.tidyTo(null)}
				/>
			</>
		);
	const last = [...new Set([...recent.map((rgb) => hexOfRgb(rgb)), ...COLOURS])]
		.filter((hex) => hex !== pencil.colour)
		.slice(0, DYES);
	return (
		<>
			{hand}
			<SizeNumber {...size} keys="[ ]" />
			<SizeNumber
				label="Strength"
				value={pencil.strong}
				range={STRENGTHS}
				unit=""
				percent
				keys="{ }"
				onChange={(strong) => session.setPencil({ strong })}
				onEnd={() => session.settle()}
			/>
			<ColourChips
				anchor={dye}
				face={pencil.colour}
				last={last.map((hex) => ({
					key: hex,
					paint: hex,
					take: () => {
						session.setPencil({ colour: hex });
						session.settle();
					},
				}))}
				open={open === "colour"}
				onOpen={() => session.setOpen(open === "colour" ? null : "colour")}
			/>
			{open === "colour" && (
				<PencilColour session={session} colour={pencil.colour} anchor={dye.current} form="full" />
			)}
			{where}
			{on === "note" && (
				<RowChip
					label="New note"
					title="What you write next is by itself"
					keys={sketchKeyFor("flat")}
					onClick={() => session.turnFlat()}
				/>
			)}
			{on === "air" && flat && (
				<RowChip
					icon="vpAxes"
					label={flat.name}
					title="The plane it is on. Press for the next"
					keys={sketchKeyFor("flat")}
					on={flat.chosen}
					onClick={() => session.turnFlat()}
				/>
			)}
			{(on === "paper" || (on === "air" && flat)) && (
				<RowChip
					icon="straighten"
					label={square ? "Back" : "Square on"}
					title={square ? "Where you were" : "Look square at it"}
					keys={sketchKeyFor("square")}
					on={square}
					onClick={() => session.lookSquare()}
				/>
			)}
			{layers}
		</>
	);
}

const WHERE: readonly [DrawnOn, string, string, IconName][] = [
	["air", "In 3D", "In the air, on walls and from corner to corner", "instance"],
	["note", "Note", "Write anywhere. It faces you, and is always seen", "rename"],
	["paper", "Paper", "On a paper", "document"],
	["surface", "Surface", "On what is here", "tile"],
];

/** What the next line is drawn on, and the papers there are. */
function WhereChip({ session, on }: Of & { on: DrawnOn }) {
	const [at, setAt] = useState<Corner | null>(null);
	const [, label, title, icon] = WHERE.find(([id]) => id === on) ?? WHERE[0];
	return (
		<>
			<RowChip
				icon={icon}
				label={label}
				title={title}
				more
				onClick={(e) => setAt(over(e.currentTarget))}
			/>
			{at && (
				<Menu
					at={at}
					label="What it is drawn on"
					onClose={() => setAt(null)}
					sections={[
						{
							entries: WHERE.map(([id, name, does, face]) => ({
								label: name,
								title: does,
								icon: face,
								current: id === on,
								run: () => session.drawOn(id),
							})),
						},
						{
							entries: [
								{
									label: "Papers…",
									title: "Add a paper, or take one",
									icon: "plus" as const,
									run: () => {
										session.drawOn("paper");
										session.setOpen("papers");
									},
								},
							],
						},
					]}
				/>
			)}
		</>
	);
}

/** Over the bar: what was just said, or why nothing is kept, or what the next tap is. */
export function SketchSaid({ session }: Of) {
	const { said, problem, placing, hidden } = useSession(session);
	const say =
		said ??
		problem ??
		(placing
			? "Tap a wall, a floor or a part to put a paper on it."
			: hidden
				? "The sketches are hidden. Draw to show them."
				: null);
	if (!say) return null;
	return (
		<div className="vp-mode-said" role="status">
			{say}
		</div>
	);
}

export function SketchView({ session }: Of) {
	const { hidden, looking } = useSession(session);
	const key = (id: SketchKey) => sketchKeyFor(id);
	return (
		<ViewMore
			of={[
				{
					label: "Hide the sketches",
					keys: key("hidden"),
					on: hidden,
					run: () => session.hide(!hidden),
				},
				{
					label: "Any drag turns the view",
					keys: key("look"),
					on: looking,
					run: () => session.look(!looking),
				},
				{ label: "Hide the tools", keys: key("bare"), run: () => session.setBare(true) },
			]}
		/>
	);
}

export function SketchOver({ session }: Of) {
	const state = useSession(session);
	const { open, bare, on, flat, square } = state;
	useEffect(() => {
		session.roomy = true;
		return () => {
			session.roomy = false;
		};
	}, [session]);
	if (bare) return <Bare onShow={() => session.setBare(false)} />;
	return (
		<div className="shapes-mode shapes-mode--desk">
			{open && open !== "colour" && (
				<ModePanel title={SHEETS[open]} onClose={() => session.setOpen(null)}>
					{open === "papers" && <Papers session={session} state={state} />}
					{open === "layers" && <Layers session={session} state={state} />}
					{open === "pen" && (
						<PenSettings
							session={session}
							state={state}
							press="Press for darker"
							tilt="Tilt to shade"
						/>
					)}
				</ModePanel>
			)}
			{on === "air" && flat && (
				<FlatChip
					name={flat.name}
					far={flat.far}
					put={flat.chosen}
					square={square}
					onNext={() => session.turnFlat()}
					onFar={(far) => session.setFar(far)}
					onFree={() => session.freeFlat()}
					onSquare={() => session.lookSquare()}
				>
					{flat.moves && (
						<RowChip
							label="Move last line"
							title="Put the last line on this plane"
							onClick={() => session.moveLast()}
						/>
					)}
				</FlatChip>
			)}
		</div>
	);
}
