/**
 * Sketch in the place editor's own chrome, as `shapes/SculptBar.tsx` has
 * Sculpt. There is no Done: what is sketched is kept as it is drawn.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { keysFor, withKey } from "../../../../app/actions/keys.js";
import { SKETCH } from "../../../../app/actions/sculpt.js";
import { hexOfRgb, luminance, rgbOfHexText } from "../../../../app/colourMath.js";
import { useColourPrefs } from "../../../../app/colourPrefs.js";
import { cx } from "../../../../app/cx.js";
import type { IconName } from "../../../../app/icons.jsx";
import { Menu } from "../../../../app/Menu.jsx";
import type { MenuEntry } from "../../../../app/menuModel.js";
import { useMedia } from "../../../../app/Popout.jsx";
import { type Corner, over } from "../BarChips.jsx";
import type { Tool } from "../rooms/Tool.jsx";
import { useSaidAtHand, useSessionSaid } from "../shapes/AtHand.jsx";
import { useDrawnBox } from "../shapes/drawnBox.js";
import { HandTools, type RingPart } from "../shapes/HandTools.jsx";
import { useModeForm, useSides, useTwoRows } from "../shapes/modeForm.js";
import {
	Bare,
	Choice,
	ColourChips,
	FlatChip,
	HandChip,
	Joined,
	ModePanel,
	PlacesTile,
	RowChip,
	SideDyes,
	SideLine,
	Sides,
	SideTile,
	ViewMore,
} from "../shapes/modeParts.jsx";
import { RUBBERS } from "../shapes/rubHand.js";
import { ModeSteps } from "../shapes/SculptBar.jsx";
import { PenSettings } from "../shapes/ShapesPanel.jsx";
import { SizeNumber, type SizeOf, type TallSize } from "../shapes/SizeNumber.jsx";
import { Tile } from "../Viewport.jsx";
import { type SketchKey, sketchKeyFor } from "./gestures.js";
import { Layers } from "./Layers.jsx";
import { Papers, PencilColour, SHEETS, TOOLS } from "./SketchParts.jsx";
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
			title={withKey(title, sketchKeyFor(tool))}
			keys={sketchKeyFor(tool)}
			on={now === tool}
			role="radio"
			aria-checked={now === tool}
			onClick={() => session.take(tool)}
		/>
	);
}
/**
 * The bar's first group is what draws; the rubber is the tile past Undo and
 * Redo, which stay where they are. Where the bar is short the rubber is among
 * the four, and a wash is in More: in hand, it is there in the highlighter's place.
 */
export function SketchTools({ session }: Of) {
	const { small } = useModeForm();
	const { tool: now } = useSession(session);
	const aside = now === "wash" ? "highlight" : "wash";
	return TOOLS.filter(([tool]) => (small ? tool !== aside : tool !== "rub")).map((of) => (
		<ToolTile key={of[0]} session={session} of={of} />
	));
}
export const SketchPut = ({ session }: Of) =>
	TOOLS.filter(([tool]) => tool === "rub").map((of) => (
		<ToolTile key={of[0]} session={session} of={of} />
	));

/** What More has of Sketch's, where the bar has no room for it. */
export const sketchMore = (session: SketchSession): MenuEntry[] => {
	const aside = session.getState().tool === "wash" ? "highlight" : "wash";
	return [
		...TOOLS.filter(([tool]) => tool === aside).map(([tool, icon, label, title]) => ({
			label,
			title,
			icon,
			run: () => session.take(tool),
		})),
		{ label: "Layers", icon: "layers", run: () => session.setOpen("layers") },
		{ label: "Pen", icon: "sketchInk", run: () => session.setOpen("pen") },
	];
};

export function SketchSteps({ session }: Of) {
	const { canUndo, canRedo } = useSession(session);
	return <ModeSteps canUndo={canUndo} canRedo={canRedo} step={(which) => session.step(which)} />;
}

/** A line of the pencil in hand, as large as its chip has room for. */
function PencilFace({ colour, size, strong, kind }: Pencil) {
	const width = Math.min(12, Math.max(1.5, size / (kind === "wash" ? 8 : 2)));
	return (
		// A light one on dark paper, or its line would not be seen.
		<svg
			className={cx("vp-sample", luminance(rgbOfHexText(colour) ?? []) > 0.55 && "dark")}
			width="46"
			height="24"
			viewBox="0 0 46 24"
			aria-hidden="true"
		>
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

/** What the pencil in hand, or the rubber, has of size and strength. */
function sizesOf(session: SketchSession, { pencil, rubber, tool }: SketchState): SizeOf[] {
	if (tool === "rub")
		return [
			{
				label: "Rubber",
				value: rubber.size,
				range: RUBBERS,
				unit: "pixels",
				onChange: (size) => session.setRubber({ size }),
				onEnd: () => undefined,
			},
		];
	const onEnd = () => session.settle();
	return [
		{
			label: "Size",
			value: pencil.size,
			range: SIZES,
			unit: "pixels",
			onChange: (size) => session.setPencil({ size }),
			onEnd,
		},
		{
			label: "Strength",
			value: pencil.strong,
			range: STRENGTHS,
			unit: "",
			percent: true,
			onChange: (strong) => session.setPencil({ strong }),
			onEnd,
		},
	];
}

/** The most of the last colours shown. */
const DYES = 3;
/** The last colours picked but the one in hand, and those there are to start with. */
function useDyes(session: SketchSession, { colour }: Pencil) {
	const { recent } = useColourPrefs();
	return [...new Set([...recent.map((rgb) => hexOfRgb(rgb)), ...COLOURS])]
		.filter((hex) => hex !== colour)
		.slice(0, DYES)
		.map((hex) => ({
			key: hex,
			paint: hex,
			take: () => {
				session.setPencil({ colour: hex });
				session.settle();
			},
		}));
}

/** For a moment after a line was made clean: what else it may be. */
const TidyChips = ({ session, tidy }: Of & { tidy: NonNullable<SketchState["tidy"]> }) => (
	<Choice
		label="What it is"
		ways={[
			{ label: tidy.name, title: "What the line was made", on: true, run: () => undefined },
			...tidy.also.map((other) => ({
				label: other,
				title: "Make it that",
				on: false,
				run: () => session.tidyTo(other),
			})),
			{
				label: "As drawn",
				title: "The line as you drew it",
				on: false,
				run: () => session.tidyUndo(),
			},
			{
				label: "Perfect",
				title: withKey("Make it even", "Shift while it is held"),
				run: () => session.tidyTo(null),
			},
		]}
	/>
);

export function SketchRow({ session }: Of) {
	const state = useSession(session);
	const { tool, pencil, rubber, tidy, on, square, flat, open } = state;
	const sides = useSides(state.penSeen);
	const { finger, phone, rails } = useModeForm();
	const two = useTwoRows();
	const compact = phone || rails || two;
	const dye = useRef<HTMLButtonElement>(null);
	const last = useDyes(session, pencil);
	const [size, strength] = sizesOf(session, state);
	if (sides) return tidy && tool !== "rub" ? <TidyChips session={session} tidy={tidy} /> : null;
	const where = <Where session={session} on={on} />;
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
				{where}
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
				{!phone && (
					<SizeNumber {...size} icon="sizeWidth" keys={keysFor(SKETCH.smaller, SKETCH.larger)} />
				)}
				{(!compact || two) && layers}
				{!compact && <PlacesTile />}
			</>
		);
	const hand = (
		<HandChip
			name={TOOLS.find(([one]) => one === tool)?.[2] ?? ""}
			face={<PencilFace {...pencil} />}
			size={size}
			open={open === "pen"}
			gives
			onOpen={() => session.setOpen(open === "pen" ? null : "pen")}
		/>
	);
	if (tidy)
		return (
			<>
				{!phone && hand}
				<TidyChips session={session} tidy={tidy} />
			</>
		);
	return (
		<>
			{where}
			{hand}
			{!phone && (
				<>
					<SizeNumber {...size} icon="sizeWidth" keys={keysFor(SKETCH.smaller, SKETCH.larger)} />
					<SizeNumber
						{...strength}
						icon="sizeStrong"
						keys={keysFor(SKETCH.lighter, SKETCH.stronger)}
					/>
				</>
			)}
			<ColourChips
				action={SKETCH.colour}
				anchor={dye}
				face={pencil.colour}
				last={last}
				open={open === "colour"}
				onOpen={() => session.setOpen(open === "colour" ? null : "colour")}
			/>
			{open === "colour" && (
				<PencilColour
					session={session}
					colour={pencil.colour}
					anchor={dye.current}
					form={finger ? "compact" : "full"}
				/>
			)}
			{on === "note" && (
				<RowChip
					icon="plus"
					named={!compact}
					gives
					label="New note"
					title="What you write next is by itself"
					keys={sketchKeyFor("flat")}
					onClick={() => session.turnFlat()}
				/>
			)}
			{on === "air" && flat && (!compact || two) && (
				<RowChip
					icon="vpAxes"
					named={!compact}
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
					named={!compact}
					label={square ? "Back" : "Square on"}
					title={square ? "Where you were" : "Look square at it"}
					keys={sketchKeyFor("square")}
					on={square}
					onClick={() => session.lookSquare()}
				/>
			)}
			{(!compact || two) && layers}
			{!compact && <PlacesTile />}
		</>
	);
}

const WHERE: readonly [DrawnOn, string, string, IconName][] = [
	["note", "Note", "Write anywhere. It faces you, and is always seen", "note"],
	["air", "In 3D", "In the air, on walls and from corner to corner", "instance"],
	["paper", "Paper", "On a paper", "document"],
	["surface", "Surface", "On what is here", "landsOn"],
];

/** What the next line is drawn on: a note or 3D a press away, and behind them a paper, a surface and the papers there are. */
function Where({ session, on, side }: Of & { on: DrawnOn; side?: boolean }) {
	const [at, setAt] = useState<Corner | null>(null);
	const { phone, rails } = useModeForm();
	const rest = WHERE.slice(2);
	const other = rest.find(([id]) => id === on);
	const named = !phone && !rails;
	const chips = (
		<>
			{WHERE.slice(0, 2).map(([id, label, title, icon]) => {
				const what = {
					label,
					title,
					icon,
					on: id === on,
					onClick: () => session.drawOn(id),
					...(id === "note" ? { keys: sketchKeyFor("note") } : {}),
				};
				return side ? (
					<SideTile key={id} {...what} named />
				) : (
					<RowChip key={id} {...what} named={named} gives={id !== on} />
				);
			})}
			{side ? (
				<SideTile
					icon={other?.[3] ?? "document"}
					label={other?.[1] ?? "Paper or Surface"}
					title={other?.[2] ?? "On a paper, or on what is here"}
					more
					named={!!other}
					on={!!other}
					onClick={(e) => setAt(over(e.currentTarget))}
				/>
			) : (
				<RowChip
					icon={other?.[3] ?? "document"}
					label={other?.[1] ?? "Paper or Surface"}
					title={other?.[2] ?? "On a paper, or on what is here"}
					named={named && !!other}
					more={named}
					menu
					on={!!other}
					onClick={(e) => setAt(over(e.currentTarget))}
				/>
			)}
		</>
	);
	return (
		<>
			{side ? chips : <Joined label="What it is drawn on">{chips}</Joined>}
			{at && (
				<Menu
					at={at}
					label="What it is drawn on"
					onClose={() => setAt(null)}
					sections={[
						{
							entries: rest.map(([id, name, does, face]) => ({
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

/** What the buttons show, said at the hand as it changes: see `SculptTold`. */
export function SketchTold({ session }: Of) {
	const state = useSession(session);
	const { tool, pencil, rubber, on, square, hidden, looking, placing, problem, pages } = state;
	const { open } = state;
	useSessionSaid(state.said);
	useSaidAtHand(tool, (now) =>
		now === "rub"
			? rubber.whole
				? "Rub out: all of what it touches"
				: "Rub out"
			: { words: TOOLS.find(([id]) => id === now)?.[2] ?? "", paint: pencil.colour },
	);
	useSaidAtHand(`${tool}/${pencil.colour}`, (now, was) =>
		now.split("/")[0] === was.split("/")[0] && tool !== "rub" && !open
			? { words: "Colour", paint: pencil.colour, ms: 900 }
			: null,
	);
	useSaidAtHand(rubber.whole, (whole) => (whole ? "All of what it touches" : "Part of it"));
	useSaidAtHand(on, (now) => WHERE.find(([id]) => id === now)?.[2] ?? null);
	useSaidAtHand(square, (now) => (now ? "Square on. O goes back" : null));
	useSaidAtHand(hidden, (now) =>
		now ? "The sketches are hidden. Draw to show them" : "The sketches are shown",
	);
	useSaidAtHand(looking, (now) => (now ? "Every drag turns the view" : "The view keeps still"));
	useSaidAtHand(placing, (now) =>
		now ? { words: "Tap a wall, a floor or a part to put a paper on it", ms: 12_000 } : null,
	);
	const layer = pages.flatMap(({ layers }) => layers).find(({ id }) => id === state.layer);
	// The first line makes the first layer: that is nothing to be told.
	useSaidAtHand(state.layer, (_, was) => (layer && was ? `On ${layer.name}` : null));
	useSaidAtHand(problem, (now) => (now ? { words: now, warns: true, ms: 9000 } : null));
	return null;
}

export function SketchView({ session }: Of) {
	const { hidden, looking } = useSession(session);
	const key = (id: SketchKey) => sketchKeyFor(id);
	return (
		<ViewMore
			of={[
				{
					label: "Hide the Sketches",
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
				{ label: "Hide the Tools", keys: key("bare"), run: () => session.setBare(true) },
			]}
		/>
	);
}

/** Square on to what is drawn on: under the view's ball. */
export function sketchViewTools(session: SketchSession): Tool[] {
	const { on, flat, square } = session.getState();
	return [
		{
			id: "square",
			icon: "straighten",
			label: "Square on",
			title: square ? "Back to where you were" : "Look square at what you draw on",
			keys: sketchKeyFor("square"),
			on: square,
			disabled: on !== "paper" && !(on === "air" && flat),
			run: () => session.lookSquare(),
		},
	];
}

export function SketchOver({ session }: Of) {
	const state = useSession(session);
	const { open, bare, on, flat, square } = state;
	const { finger, phone, rails } = useModeForm();
	const sides = useSides(state.penSeen);
	useDrawnBox();
	useEffect(() => {
		session.roomy = !phone && !rails;
		return () => {
			session.roomy = false;
		};
	}, [session, phone, rails]);
	if (bare) return <Bare onShow={() => session.setBare(false)} />;
	const { tool, looking } = state;
	const of = (which: (typeof TOOLS)[number][0]): RingPart[] =>
		TOOLS.filter(([id]) => id === which).map(([id, icon, label]) => ({
			icon,
			label,
			on: tool === id,
			run: () => session.take(id),
		}));
	// What Sculpt has too is in the same place there.
	const ring: RingPart[] = [
		...of("pencil"),
		...of("rub"),
		...of("ink"),
		{ icon: "palette", label: "Colour", run: () => session.setOpen("colour") },
		...of("highlight"),
		{ icon: "note", label: "Note", on: on === "note", run: () => session.drawOn("note") },
		...of("wash"),
		{ icon: "panToolAlt", label: "Turn view", on: looking, run: () => session.look(!looking) },
	];
	return (
		<div className={cx("shapes-mode shapes-mode--desk", finger && "shapes-mode--finger")}>
			<HandTools parts={ring} sizes={sizesOf(session, state)} />
			{sides && <SketchSides session={session} state={state} />}
			{phone && !open && <Sides label="Sizes" sizes={tallOf(session, state)} />}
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
					actions={{ next: SKETCH.flat, square: SKETCH.square, away: SKETCH.on }}
					onNext={() => session.turnFlat()}
					onFar={(far) => session.setFar(far)}
					onFree={() => session.freeFlat()}
					onSquare={() => session.lookSquare()}
					through={state.through}
					onThrough={(on) => session.throughWater(on)}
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

const tallOf = (session: SketchSession, state: SketchState): TallSize[] =>
	sizesOf(session, state).map((size) => ({
		...size,
		icon: size.percent ? "sizeStrong" : "sizeWidth",
	}));

/** A tablet's view too low for the bar with all the last colours over the sticks. */
const LOW = "(max-height: 814px)";

/** For a pen or a finger: the sizes at one side, and at the other what is in hand and what it draws on. */
function SketchSides({ session, state }: Of & { state: SketchState }) {
	const { tool, pencil, rubber, on, square, flat, open } = state;
	const { finger } = useModeForm();
	const dye = useRef<HTMLButtonElement>(null);
	const low = useMedia(LOW);
	const last = useDyes(session, pencil).slice(0, finger && low ? 1 : DYES);
	const drawer = (which: "pen" | "layers") => () => session.setOpen(open === which ? null : which);
	return (
		<Sides label="What is in hand" sizes={tallOf(session, state)}>
			<Where session={session} on={on} side />
			<SideLine />
			{tool === "rub" ? (
				(
					[
						[false, "rubPart", "Part of it", "What it is on goes. Twice on a line takes all of it"],
						[true, "rubAll", "All of it", "All of any line it touches goes"],
					] as const
				).map(([whole, icon, label, title]) => (
					<SideTile
						key={label}
						icon={icon}
						label={label}
						title={title}
						on={rubber.whole === whole}
						onClick={() => session.setRubber({ whole })}
					/>
				))
			) : (
				<>
					<SideTile
						anchor={dye}
						face={<i className="vp-side-paint" style={{ background: pencil.colour }} />}
						label="Colour"
						title="What it draws in"
						keys={sketchKeyFor("colour")}
						more
						on={open === "colour"}
						onClick={() => session.setOpen(open === "colour" ? null : "colour")}
					/>
					<SideDyes last={last} />
					{open === "colour" && (
						<PencilColour session={session} colour={pencil.colour} anchor={dye.current} />
					)}
				</>
			)}
			<SideLine />
			{on === "note" && tool !== "rub" && (
				<SideTile
					icon="plus"
					label="New note"
					title="What you write next is by itself"
					keys={sketchKeyFor("flat")}
					onClick={() => session.turnFlat()}
				/>
			)}
			{(on === "paper" || (on === "air" && flat)) && (
				<SideTile
					icon="straighten"
					label={square ? "Back" : "Square on"}
					title={square ? "Where you were" : "Look square at it"}
					keys={sketchKeyFor("square")}
					on={square}
					onClick={() => session.lookSquare()}
				/>
			)}
			<SideLine />
			<SideTile
				icon="layers"
				label="Layers"
				title="Its layers, and how far the scene fades"
				more
				on={open === "layers"}
				onClick={drawer("layers")}
			/>
			<SideTile
				icon="sketchInk"
				label="Pen"
				title="What of the pen is used"
				more
				on={open === "pen"}
				onClick={drawer("pen")}
			/>
			<PlacesTile side />
		</Sides>
	);
}
