/**
 * Sculpt in the place editor's own chrome: what the bar, the row above it, the
 * panel and the View card have of it. `NextBar.tsx` puts each in its place.
 * What each does is the session's (`session.ts`).
 */

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { keyFor as actionKey, hint, keysFor, withKey } from "../../../../app/actions/keys.js";
import { VIEW } from "../../../../app/actions/place.js";
import { SCULPT } from "../../../../app/actions/sculpt.js";
import { rgbOfHexText } from "../../../../app/colourMath.js";
import { cx } from "../../../../app/cx.js";
import { Icon, type IconName } from "../../../../app/icons.jsx";
import { Menu } from "../../../../app/Menu.jsx";
import type { MenuEntry, MenuSection } from "../../../../app/menuModel.js";
import { usePops } from "../../../../app/motionHooks.jsx";
import { gradientCss } from "../../../../app/sequenceMath.js";
import type { ColourStop } from "../../../../core/flow/recipe.js";
import { type Corner, over, SnapChip } from "../BarChips.jsx";
import type { Tool } from "../rooms/Tool.jsx";
import { AFTER_USE, type AfterUse } from "../sketches/used.js";
import { SnapFields, Tile, useViewport } from "../Viewport.jsx";
import type { ViewportController } from "../viewport/controller.js";
import { useSaidAtHand, useSessionSaid } from "./AtHand.jsx";
import { KeyMark } from "./alone.jsx";
import { BrushLibrary } from "./BrushLibrary.jsx";
import { BrushStudio } from "./BrushStudio.jsx";
import { isLine } from "./brushHand.js";
import { type Follow, isForAir } from "./drawing.js";
import { useDrawnBox } from "./drawnBox.js";
import { keyFor } from "./gestures.js";
import { HandTools, type RingPart } from "./HandTools.jsx";
import { keepDye, useLastDyes } from "./lastDyes.js";
import { useHand, useModeForm, useSides, useTwoRows } from "./modeForm.js";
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
	type Way,
} from "./modeParts.jsx";
import { levelOf } from "./picking.js";
import { RUBBERS } from "./rubHand.js";
import {
	BrushFace,
	brushName,
	Changed,
	Colours,
	MODES,
	ROUND,
	useBrushFiles,
} from "./SculptParts.jsx";
import { PickedBody, ShapesCard, useCardPlace } from "./ShapesCard.jsx";
import { PenSettings, ShapesPanel } from "./ShapesPanel.jsx";
import { SizeNumber, type SizeOf, type TallSize } from "./SizeNumber.jsx";
import type { ShapesSession, ShapesState } from "./session.js";
import { colourKeys, colourStops, nameAmong, nameOfShape, withColours } from "./settings.js";
import { ACROSS, THICKS, WIDTHS } from "./sizes.js";
import { isWater } from "./water.js";

interface Of {
	session: ShapesSession;
}
const useSession = (session: ShapesSession): ShapesState =>
	useSyncExternalStore(session.subscribe, session.getState);

/** What a drag in the view does. */
function useTools({ session }: Of) {
	const { tool, looping } = useSession(session);
	const of = (
		id: "draw" | "rub" | "loop",
		icon: IconName,
		label: string,
		title: string,
		on: boolean,
		run: () => void,
	) => ({ id, icon, label, title: withKey(title, keyFor(id)), keys: keyFor(id), on, run });
	return [
		of("draw", "shapesDraw", "Draw", "Draw lines", tool === "draw" && !looping, () =>
			session.tool("draw"),
		),
		of("rub", "shapesRub", "Rub Out", "Take away parts of a line", tool === "rub", () =>
			session.tool("rub"),
		),
		of("loop", "shapesLoop", "Loop", "Tie a loop round what is tapped", looping, () =>
			session.loop(!looping),
		),
	];
}

/**
 * The bar's first group. With the drawing tools in the row over it, it has
 * Build's own four, which edit what is drawn.
 */
export function SculptTools({ session }: Of) {
	const { tool, mode, making } = useSession(session);
	const [draw, ...others] = useTools({ session });
	const edit = {
		id: "edit",
		icon: "vpSelect" as const,
		label: "Edit",
		title: withKey("Pick, move, rotate and scale", keyFor("pick")),
		keys: keyFor("pick"),
		on: tool === "edit",
		run: () => session.tool("edit"),
	};
	const tiles = useTwoRows()
		? MODES.filter(([id]) => id !== "pivot").map(([id, label, icon, title]) => ({
				id,
				icon,
				label,
				title: withKey(`${label}: ${title}`, keyFor(id)),
				keys: keyFor(id),
				on: tool === "edit" && mode === id,
				run: () => session.mode(id),
			}))
		: [draw, edit, ...others];
	return tiles.map(({ id, on, run, ...tile }) => (
		<Tile
			key={id}
			{...tile}
			on={on}
			role="radio"
			aria-checked={on}
			disabled={making}
			onClick={run}
		/>
	));
}

/** The tools that draw, first in the row where the bar has the others. */
function DrawTools({ session }: Of) {
	const { making } = useSession(session);
	return (
		<Joined label="Draw">
			{useTools({ session }).map(({ id, run, ...chip }) => (
				<RowChip
					key={id}
					{...chip}
					keys={undefined}
					named={false}
					disabled={making}
					onClick={run}
				/>
			))}
		</Joined>
	);
}

/** Undo and Redo, of what is sculpted. */
export function ModeSteps({
	canUndo,
	canRedo,
	step,
}: {
	canUndo: boolean;
	canRedo: boolean;
	step: (which: "undo" | "redo") => void;
}) {
	return (
		<>
			<Tile
				icon="undo"
				label="Undo"
				title={hint("Undo", SCULPT.undo)}
				disabled={!canUndo}
				onClick={() => step("undo")}
			/>
			<Tile
				icon="redo"
				label="Redo"
				title={hint("Redo", SCULPT.redo)}
				disabled={!canRedo}
				onClick={() => step("redo")}
			/>
		</>
	);
}
export function SculptSteps({ session }: Of) {
	const { canUndo, canRedo, making } = useSession(session);
	return (
		<ModeSteps
			canUndo={canUndo && !making}
			canRedo={canRedo && !making}
			step={(which) => session.step(which)}
		/>
	);
}

export function SculptPut({ session }: Of) {
	const { making } = useSession(session);
	return (
		<Tile
			icon="shapesRings"
			label="Rings"
			title="Put in rings, for a skirt, a vase or a dome"
			disabled={making}
			onClick={() => session.addRings()}
		/>
	);
}

/** How wide, and how thick, what is in hand is. */
function sizesOf(session: ShapesSession, state: ShapesState): readonly [SizeOf, SizeOf] {
	const { wide, thick, making, shapes, pick } = state;
	const of = { unit: "studs", disabled: making, onEnd: () => session.sizeSet() };
	return [
		{
			...of,
			label: "Width",
			value: wide,
			range: shapes[pick]?.type === "rings" ? ACROSS : WIDTHS,
			onChange: (v) => session.setWide(v),
		},
		{
			...of,
			label: "Thickness",
			value: thick,
			range: THICKS,
			onChange: (v) => session.setThick(v),
		},
	];
}

/** The one row above the bar: what is in hand or what is picked, what can be set of it, and Done while work waits. */
export function SculptRow({ session, controller }: Of & { controller: ViewportController }) {
	const state = useSession(session);
	const { tool, looping, tidy, round } = state;
	const { phone, rails } = useModeForm();
	const two = useTwoRows();
	const compact = phone || rails || two;
	// With a bar at each side the row is there for the choices of a moment alone.
	if (useSides(state.penSeen)) {
		if (tool !== "draw") return null;
		if (tidy) return <TidyChips session={session} tidy={tidy} />;
		return round && !looping ? <RoundChips session={session} round={round} /> : null;
	}
	return (
		<>
			{two && <DrawTools session={session} />}
			{tool === "edit" ? (
				<EditRow session={session} state={state} controller={controller} />
			) : tool === "rub" ? (
				<RubRow session={session} state={state} />
			) : (
				<DrawRow session={session} state={state} looping={looping} />
			)}
			{!phone && !rails && !two && <PlacesTile />}
			{state.much && !compact && (
				<span className="vp-chip vp-much" title={MUCH}>
					{state.count.toLocaleString("en-GB")} pieces
				</span>
			)}
			<Done session={session} state={state} />
		</>
	);
}

function DrawRow({ session, state, looping }: Of & { state: ShapesState; looping: boolean }) {
	const { open, making, tidy, round } = state;
	const { phone } = useModeForm();
	const [width, thickness] = sizesOf(session, state);
	const hand = (
		<HandChip
			name={brushName(state)}
			face={<BrushFace session={session} state={state} />}
			size={width}
			open={open === "brushes" || open === "studio" || open === "pen"}
			disabled={making}
			onOpen={() => session.setOpen(open && open !== "colour" ? null : "brushes")}
		/>
	);
	// What the last line may be instead stands in for the sizes, for the moment there is.
	if (tidy)
		return (
			<>
				{!phone && hand}
				<TidyChips session={session} tidy={tidy} />
			</>
		);
	return (
		<>
			{hand}
			{round && !looping ? (
				<RoundChips session={session} round={round} />
			) : (
				!phone && (
					<>
						<SizeNumber {...width} icon="sizeWidth" keys={keysFor(SCULPT.narrower, SCULPT.wider)} />
						<SizeNumber
							{...thickness}
							icon="sizeThick"
							keys={keysFor(SCULPT.thinner, SCULPT.thicker)}
						/>
					</>
				)
			)}
			<Dyes session={session} state={state} />
			<LandsChip session={session} state={state} />
		</>
	);
}

/** For a moment after a line went over a post or a beam: how it goes by that. */
const RoundChips = ({ session, round }: Of & { round: NonNullable<ShapesState["round"]> }) => (
	<Choice
		label="How it goes by that"
		ways={ROUND.map(([way, label, title]) => ({
			label,
			title,
			on: round === way,
			run: () => session.goRound(way),
		}))}
	/>
);

/** For a moment after a line was made clean: what else it may be. */
function TidyChips({ session, tidy }: Of & { tidy: NonNullable<ShapesState["tidy"]> }) {
	const even: Way = {
		label: "Perfect",
		title: withKey("Make it even", "Shift while it is held"),
		run: () => session.tidyTo(null),
	};
	if (tidy.edit)
		return (
			<>
				<RowChip label={even.label} title={even.title} onClick={even.run} />
				<RowChip
					icon="check"
					label="That's it"
					title="Leave the points as they are"
					onClick={() => session.tidyEdit(false)}
				/>
			</>
		);
	const rings: Way = {
		label: "Make rings",
		title: "Its outline as a stack of rings",
		run: () => session.tidyRings(),
	};
	return (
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
				even,
				{ label: "Edit points", title: "Drag its points", run: () => session.tidyEdit(true) },
				...(tidy.closed ? [rings] : []),
			]}
		/>
	);
}

/** The most of the last colours shown. */
const DYES = 3;
const keysOf = (stops: readonly ColourStop[]) =>
	stops.map(({ t, c }): [number, number, number, number, number] => {
		const [r, g, b] = (rgbOfHexText(c) ?? [0, 0, 0]).map((v) => v / 255);
		return [t, r, g, b, 0];
	});

/** The colour in hand, and the last ones but that, each to be taken again. */
function useDyes(session: ShapesSession) {
	const styled = session.styled();
	const last = useLastDyes();
	const now = styled ? JSON.stringify(colourStops(colourKeys(styled))) : "";
	return {
		styled,
		face: styled ? gradientCss(colourKeys(styled)) : undefined,
		last: last
			.filter((stops) => JSON.stringify(stops) !== now)
			.slice(0, DYES)
			.map((stops) => ({
				key: stops.map(({ c }) => c).join(" to "),
				paint: gradientCss(keysOf(stops)),
				take: () => {
					session.restyle((was) => withColours(was, [...stops]));
					session.settle();
				},
			})),
	};
}

function Dyes({ session, state }: Of & { state: ShapesState }) {
	const { styled, face, last } = useDyes(session);
	return (
		<ColourChips
			action={SCULPT.colour}
			face={face}
			last={last}
			open={state.open === "colour"}
			disabled={!styled || state.making}
			onOpen={() => session.openNext("colour")}
		/>
	);
}

const LANDS: readonly [Follow, string, string, IconName][] = [
	["auto", "Follows", "A line begun on something lies on it", "landsFollow"],
	["on", "Lies on", "A line lies on whatever is under it", "landsOn"],
	["off", "In the air", "A line faces you, and lies on nothing", "landsAir"],
];

const AFTER: Readonly<Record<AfterUse, readonly [string, string]>> = {
	fades: ["Fades Back", "Under what was made along it"],
	stays: ["Stays", "As it was drawn"],
	goes: ["Goes", "Undo brings it back with what was made"],
};
/** Whether taps follow what is sketched here, and what becomes of that. */
const sketchedMenu = (session: ShapesSession, { sketched }: ShapesState): MenuSection[] =>
	sketched
		? [
				{
					entries: [
						{
							label: "Sketched Lines",
							icon: "sketch",
							submenu: [
								{
									entries: [
										{
											label: SCULPT.followSketch.name,
											title: "A tap on one makes the brush along it",
											checked: sketched.follow,
											run: () => session.followSketch(!sketched.follow),
										},
									],
								},
								{
									label: "Once used",
									entries: [
										...AFTER_USE.map((id) => ({
											label: AFTER[id][0],
											title: AFTER[id][1],
											current: sketched.after === id,
											run: () => session.afterSketch(id),
										})),
										{
											label:
												sketched.used > 0
													? `${SCULPT.clearSketched.name} (${sketched.used})`
													: SCULPT.clearSketched.name,
											disabled: sketched.used === 0,
											run: () => session.clearSketched(),
										},
									],
								},
							],
						},
					],
				},
			]
		: [];

/** What the next line lies on: what is there, nothing, or the grid. */
function LandsChip({ session, state, side }: Of & { state: ShapesState; side?: boolean }) {
	const [at, setAt] = useState<Corner | null>(null);
	const { follow, brush, grid, making } = state;
	const { phone, rails, finger } = useModeForm();
	const two = useTwoRows();
	const line = isLine(brush);
	// A brush for the air lies on nothing unless it is told to.
	const hangs = follow === "auto" && line && isForAir(brush);
	const [, says, does, icon] = LANDS.find(([id]) => id === follow) ?? LANDS[0];
	if (!line && !grid) return null;
	const Chip = side ? SideTile : phone || rails || finger ? RowGlyph : RowChip;
	return (
		<>
			<Chip
				icon={grid ? "landsGrid" : icon}
				label={grid ? "On the grid" : hangs ? "Hangs" : says}
				title={
					grid
						? "Lines lie on the grid"
						: hangs
							? "From what it begins on to what it ends on"
							: does
				}
				{...(two ? { menu: true } : { more: true })}
				disabled={making}
				onClick={(e) => setAt(over(e.currentTarget))}
			/>
			{at && (
				<Menu
					at={at}
					label="What lines lie on"
					onClose={() => setAt(null)}
					sections={[
						{
							entries: [
								...LANDS.map(([id, label, title, icon]) => ({
									label: id === "auto" && line && isForAir(brush) ? "Hangs" : label,
									title,
									icon,
									current: !grid && follow === id,
									run: () => {
										session.grid.set(false);
										session.setFollow(id);
									},
								})),
								{
									label: "On the grid",
									title: "A flat you can turn and move",
									icon: "landsGrid" as const,
									hint: keyFor("grid"),
									current: grid !== null,
									run: () => session.grid.set(true),
								},
							],
						},
						...sketchedMenu(session, state),
						...(state.through === null
							? []
							: [
									{
										entries: [
											{
												label: "Through the water",
												title: "Lines lie on what is under it",
												current: state.through,
												run: () => session.throughWater(!state.through),
											},
										],
									},
								]),
					]}
				/>
			)}
		</>
	);
}

/** A chip of the row with its icon alone, where there is little room. */
const RowGlyph = (props: Parameters<typeof RowChip>[0]) => <RowChip {...props} named={false} />;

/** How large the rubber is. */
const rubberOf = (session: ShapesSession, { rubber, making }: ShapesState): SizeOf => ({
	label: "Rubber",
	value: rubber.size,
	range: RUBBERS,
	unit: "pixels",
	disabled: making,
	onChange: (size) => session.setRubber({ size }),
	onEnd: () => undefined,
});

function RubRow({ session, state }: Of & { state: ShapesState }) {
	const { whole } = state.rubber;
	const { phone } = useModeForm();
	return (
		<>
			<Joined label="What goes">
				<RowChip
					label="Part of it"
					title="What it is on goes. Twice on a line takes all of it"
					on={!whole}
					onClick={() => session.setRubber({ whole: false })}
				/>
				<RowChip
					label="All of it"
					title="All of anything it touches goes"
					on={whole}
					onClick={() => session.setRubber({ whole: true })}
				/>
			</Joined>
			{!phone && (
				<SizeNumber
					{...rubberOf(session, state)}
					icon="sizeWidth"
					keys={keysFor(SCULPT.narrower, SCULPT.wider)}
				/>
			)}
		</>
	);
}

function EditRow({
	session,
	state,
	controller,
}: Of & { state: ShapesState; controller: ViewportController }) {
	const { shapes, pick, pickCount, mode, making, at, several, softly, every } = state;
	const { snap, space } = useViewport(controller);
	const { phone, rails } = useModeForm();
	const compact = phone || rails;
	const two = useTwoRows();
	const [card, putCard] = useCardPlace();
	const beside = useBeside(state);
	const shown = beside ? card.open : state.open === "picked";
	const f = shapes[pick];
	const whole = levelOf(at) === "shape";
	const world = space === "world";
	const count = `${pickCount.toLocaleString("en-GB")} ${pickCount === 1 ? "piece" : "pieces"}`;
	return (
		<>
			{f && (
				<span className="vp-picked">
					<button
						type="button"
						className={cx("vp-chip vp-pick", shown && "on")}
						title="What is picked: its numbers, and what can be done with it"
						aria-expanded={shown}
						disabled={making}
						onClick={() =>
							beside
								? putCard({ ...card, open: !card.open })
								: session.setOpen(shown ? null : "picked")
						}
					>
						{!compact && (
							<span className="vp-hand-face">
								<BrushFace session={session} state={state} />
							</span>
						)}
						<span className="vp-pick-said">
							<b>{nameOfShape(f)}</b>
							{!compact && <small>{count}</small>}
						</span>
						<Icon name="chevron" size={12} />
					</button>
					<button
						type="button"
						className="vp-chip"
						title={withKey("Clear the selection", "Esc")}
						aria-label="Clear"
						disabled={making}
						onClick={() => session.act((s) => s.choose(-1))}
					>
						<Icon name="close" size={18} />
					</button>
				</span>
			)}
			{!two && (
				<Choice
					label="How"
					named={compact}
					disabled={making}
					ways={MODES.map(([id, label, icon, title]) => ({
						icon,
						label,
						title: `${label}: ${title}`,
						keys: keyFor(id),
						on: mode === id,
						run: () => session.mode(id),
					}))}
				/>
			)}
			{mode === "pivot" && f && (
				<Joined label="The pivot">
					<RowChip
						label="Middle"
						title="The pivot in the middle"
						onClick={() => session.setPivot("middle")}
					/>
					{whole && (
						<RowChip
							label="Foot"
							title="The pivot under it"
							onClick={() => session.setPivot("foot")}
						/>
					)}
				</Joined>
			)}
			<SnapChip state={{ tool: mode === "turn" ? "rotate" : "move", snap }}>
				<SnapFields snap={snap} controller={controller} plane={false} />
				<RowChip
					icon={world ? "vpGlobe" : "instance"}
					label={world ? "Global" : "Object"}
					title={`${world ? "The world's" : "Its own"} axes`}
					keys={actionKey(VIEW.space)}
					onClick={() => controller.setSpace(world ? "object" : "world")}
				/>
				{two && (
					<RowChip
						icon="vpPivot"
						label="Edit Pivot"
						title="What it turns and scales about"
						on={mode === "pivot"}
						onClick={() => session.mode(mode === "pivot" ? "move" : "pivot")}
					/>
				)}
				<RowChip
					label="All points"
					title="Every point of the line, and not only its ends, its bends and its corners"
					on={every}
					onClick={() => session.picks({ every: !every })}
				/>
				<RowChip
					icon="selectAdd"
					label="Several"
					title={withKey("Each tap adds, and a drag draws round several", "Shift")}
					on={several}
					onClick={() => session.picks({ several: !several })}
				/>
				<RowChip
					icon="sketchWash"
					label="Soft"
					title="What is near a picked point follows: drag the circle for how near"
					on={softly}
					onClick={() => session.picks({ softly: !softly })}
				/>
			</SnapChip>
			{f && !compact && (
				<>
					<RowChip
						icon="duplicate"
						label="Duplicate"
						title={hint("Duplicate", SCULPT.duplicate)}
						named={false}
						disabled={making}
						onClick={() => session.duplicate()}
					/>
					<RowChip
						icon="remove"
						label="Delete"
						title={hint("Delete", SCULPT.delete)}
						named={false}
						disabled={making}
						onClick={() => session.remove()}
					/>
				</>
			)}
		</>
	);
}

/** Whether what is picked has its card beside it: for a mouse. A pen or a finger has it off the hand. */
const useBeside = ({ penSeen }: ShapesState): boolean => !useModeForm().finger && !penSeen;

const MUCH = "A lot for this device: it may be slow";

/** There only while something is not in the place yet. */
function Done({ session, state, side }: Of & { state: ShapesState; side?: boolean }) {
	const { waits, making, shapes, points } = state;
	const { phone, rails, finger } = useModeForm();
	const chip = useRef<HTMLButtonElement>(null);
	usePops(chip, (waits || making) && !side);
	if (!waits && !making) return null;
	const what = shapes.length === 1 ? "the shape" : `the ${shapes.length} shapes`;
	const title = hint(`Put ${what} in the place, and go back to Build`, SCULPT.make);
	if (side)
		return (
			<SideTile
				icon="check"
				label={making ? "Making…" : "Done"}
				title={title}
				done
				disabled={making}
				onClick={() => void session.make()}
			/>
		);
	return (
		<button
			ref={chip}
			type="button"
			className="vp-chip vp-done"
			aria-label={making ? "Making…" : "Done"}
			title={title}
			disabled={making}
			onClick={() => void session.make()}
		>
			<Icon name="check" size={18} />
			{!phone && !rails && !finger && <span>{making ? "Making…" : "Done"}</span>}
			{/* Enter ends the line that is put down point by point first. */}
			{points === 0 && <KeyMark keys={keyFor("make")} />}
		</button>
	);
}

/**
 * What the buttons show, said at the hand as it changes, by a key or by a
 * press: nobody who draws should have to look at the bars to know it.
 */
export function SculptTold({ session, controller }: Of & { controller: ViewportController }) {
	const state = useSession(session);
	const { tool, looping, looking, follow, grid, brush, rubber, several, softly, making } = state;
	const { open } = state;
	const { snap } = useViewport(controller);
	useSessionSaid(state.said);
	useSaidAtHand(state.much, (much) =>
		much
			? { words: `${state.count.toLocaleString("en-GB")} pieces. ${MUCH}`, warns: true, ms: 6000 }
			: null,
	);
	useSaidAtHand(rubber.whole, (whole) => (whole ? "All of what it touches" : "Part of it"));
	// Where the panel it is picked in is out, that shows it.
	useSaidAtHand(paintOf(session), (paint) =>
		paint && !open ? { words: "Colour", paint, ms: 900 } : null,
	);
	useSaidAtHand(brush.id, () => (open ? null : { words: brush.name, paint: paintOf(session) }));
	useSaidAtHand(looping ? "loop" : tool, (now) =>
		// Taken up to go on with a line: that is said already.
		now === "draw" && state.points > 0
			? null
			: now === "loop"
				? "Tap what to tie it round"
				: now === "rub"
					? rubber.whole
						? "Rub out: all of what it touches"
						: "Rub out"
					: now === "edit"
						? state.shapes.length > 0
							? "Edit"
							: "Edit: nothing is drawn yet"
						: { words: `Draw: ${brush.name}`, paint: paintOf(session) },
	);
	useSaidAtHand(follow, (now) => LANDS.find(([id]) => id === now)?.[2] ?? null);
	useSaidAtHand(grid !== null, (on) =>
		on ? "Lines lie on the grid. Hold G and scroll to move it" : "The grid is put away",
	);
	useSaidAtHand(looking, (on) => (on ? "Every drag turns the view" : "The view keeps still"));
	useSaidAtHand(several, (on) => (on ? "Each tap adds" : "One at a time"));
	useSaidAtHand(softly, (on) => (on ? "What is near follows" : "Only what is picked moves"));
	useSaidAtHand(`${snap.moveOn}/${snap.rotateOn}`, () =>
		snap.moveOn || snap.rotateOn ? "Snap on" : "Snap off",
	);
	useSaidAtHand(making, (on) => (on ? "Putting it in the place…" : null));
	return null;
}
const paintOf = (session: ShapesSession): string | undefined => {
	const styled = session.styled();
	return styled ? gradientCss(colourKeys(styled)) : undefined;
};

/** What the View card has more of in Sculpt. */
export function SculptView({ session, controller }: Of & { controller: ViewportController }) {
	const { looking } = useSession(session);
	const { isolated } = useViewport(controller);
	return (
		<ViewMore
			of={[
				{
					label: "Only the shapes",
					keys: actionKey(VIEW.isolate) ?? "",
					on: isolated !== null && !isolated.file,
					run: () => controller.act("isolate"),
				},
				{
					label: "Any drag turns the view",
					keys: keyFor("look"),
					on: looking,
					run: () => session.look(!looking),
				},
				{ label: "Hide the Tools", keys: keyFor("bare"), run: () => session.setBare(true) },
			]}
		/>
	);
}

/** The grid, and square on to it: under the view's ball. */
export function sculptViewTools(session: ShapesSession): Tool[] {
	const { grid, tool } = session.getState();
	return [
		{
			id: "grid",
			icon: "landsGrid",
			label: "Grid",
			title: grid ? "Put the grid away" : "Draw on a flat you can turn and move",
			keys: keyFor("grid"),
			on: grid !== null,
			run: () => session.grid.set(!grid),
		},
		{
			id: "square",
			icon: "straighten",
			label: "Square on",
			title: grid?.square ? "Back to where you were" : "Look square at the grid",
			keys: actionKey(SCULPT.square),
			on: grid?.square ?? false,
			disabled: tool !== "draw",
			run: () => session.squareGrid(),
		},
	];
}

const TABS = [
	["brushes", "Library"],
	["studio", "Stroke"],
	["pen", "Pen"],
] as const;

/** What stands over the view: the panel, the card beside what is picked, the grid's chip, and what is asked. */
export function SculptOver({ session, controller }: Of & { controller: ViewportController }) {
	const state = useSession(session);
	const { open, tool, shapes, pick, making, asking, bare, grid, ofPick } = state;
	const [card, putCard] = useCardPlace();
	const { finger, phone, rails } = useModeForm();
	const sides = useSides(state.penSeen);
	const beside = useBeside(state);
	const [hand] = useHand();
	// Its numbers open away from what they are of, and stay there while it moves.
	const showsPicked = open === "picked";
	const off = useMemo(() => {
		const box = showsPicked ? session.pickedBox() : null;
		if (!box) return hand === "right" ? "left" : "right";
		return box[0] + box[2] < innerWidth ? "right" : "left";
	}, [session, showsPicked, hand]);
	useDrawnBox(() => {
		const box = session.pickedBox();
		return box && { left: box[0], top: box[1], right: box[2], bottom: box[3] };
	});
	useBrushFiles(session);
	useDyesKept(session, state);
	useEffect(() => {
		// Where the panel is in nobody's way, it stays while a hand draws.
		session.roomy = !phone && !rails;
		return () => {
			session.roomy = false;
		};
	}, [session, phone, rails]);
	if (bare) return <Bare onShow={() => session.setBare(false)} />;
	const f = shapes[pick];
	const { looping, looking } = state;
	const draws = tool === "draw";
	const ring: RingPart[] = [
		{ icon: "shapesDraw", label: "Draw", on: draws && !looping, run: () => session.tool("draw") },
		{ icon: "shapesRub", label: "Rub Out", on: tool === "rub", run: () => session.tool("rub") },
		{ icon: "shapesBrush", label: "Brushes", run: () => session.setOpen("brushes") },
		{ icon: "palette", label: "Colour", run: () => session.setOpen("colour") },
		{ icon: "vpSelect", label: "Edit", on: tool === "edit", run: () => session.tool("edit") },
		{ icon: "landsGrid", label: "Grid", on: !!grid, run: () => session.grid.set(!grid) },
		{ icon: "shapesLoop", label: "Loop", on: looping, run: () => session.loop(!looping) },
		{ icon: "panToolAlt", label: "Turn view", on: looking, run: () => session.look(!looking) },
	];
	return (
		<div className={cx("shapes-mode shapes-mode--desk", finger && "shapes-mode--finger")}>
			{!making && (
				<HandTools
					parts={ring}
					sizes={tool === "rub" ? [rubberOf(session, state)] : sizesOf(session, state)}
				/>
			)}
			{sides && <SculptSides session={session} state={state} controller={controller} />}
			{phone && !open && tool !== "edit" && <Sides label="Sizes" sizes={tallOf(session, state)} />}
			{open === "picked" ? (
				f && (
					<ModePanel
						title={nameOfShape(f)}
						sub={`${state.pickCount.toLocaleString("en-GB")} pieces`}
						at={off}
						onClose={() => session.setOpen(null)}
					>
						<div className="mode-body">
							<PickedBody session={session} state={state}>
								<PickedMore session={session} state={state} />
							</PickedBody>
						</div>
					</ModePanel>
				)
			) : open === "colour" ? (
				<ModePanel
					title={ofPick ? `Colour for ${nameAmong(shapes, pick)}` : "Colour"}
					sub={ofPick ? undefined : "Along the line"}
					onClose={() => session.setOpen(null)}
				>
					<Colours session={session} state={state} />
				</ModePanel>
			) : (
				open && (
					<ModePanel
						title={ofPick ? `Brush for ${nameAmong(shapes, pick)}` : "Brush"}
						sub={ofPick ? undefined : state.brush.name}
						tabs={TABS}
						tab={open}
						onTab={(tab) => session.setOpen(tab, ofPick)}
						wide={!state.pinned && !phone && !rails}
						pin={
							open === "brushes" && !phone && !rails
								? { on: state.pinned, set: (on) => session.pin(on) }
								: undefined
						}
						onClose={() => session.setOpen(null)}
					>
						{open === "brushes" && (
							<BrushLibrary session={session} onStudio={() => session.setOpen("studio", ofPick)} />
						)}
						{open === "studio" &&
							(f && !isWater(f) && f.type !== "path" ? (
								<ShapesPanel session={session} state={state} />
							) : (
								<BrushStudio session={session} state={state} />
							))}
						{open === "pen" && <PenSettings session={session} state={state} />}
					</ModePanel>
				)
			)}
			{grid && (
				<FlatChip
					name={grid.name}
					far={grid.far}
					put={grid.put}
					square={grid.square}
					actions={{ next: SCULPT.nextPlane, square: SCULPT.square, away: SCULPT.grid }}
					onNext={() => session.turnGrid()}
					onFar={(far) => session.grid.setFar(far)}
					onFree={() => session.grid.free()}
					onSquare={() => session.squareGrid()}
					onAway={() => session.grid.set(false)}
					through={state.through}
					onThrough={(on) => session.throughWater(on)}
				/>
			)}
			{/* What its Brush or Colour opened is in its place until that is shut: both would cover the line. */}
			{beside && card.open && !(open && ofPick) && tool === "edit" && f && !making && (
				<ShapesCard session={session} state={state} card={card} onCard={putCard}>
					<PickedMore session={session} state={state} />
				</ShapesCard>
			)}
			{asking && <Changed asking={asking} answer={session.answer} />}
		</div>
	);
}

/** The sizes of what is picked, and its brush and colour. */
function PickedMore({ session, state }: Of & { state: ShapesState }) {
	return (
		<>
			{sizesOf(session, state).map(
				(size) => size.value !== null && <SizeNumber key={size.label} {...size} keys="" />,
			)}
			<div className="shapes-acts">
				<button type="button" className="tb" onClick={() => session.setOpen("brushes", true)}>
					Brush
				</button>
				<button
					type="button"
					className="tb"
					disabled={!session.styled()}
					onClick={() => session.setOpen("colour", true)}
				>
					Colour
				</button>
			</div>
		</>
	);
}

/** Those of what is in hand, to stand at a side. */
function tallOf(session: ShapesSession, state: ShapesState): TallSize[] {
	if (state.tool === "rub") return [{ ...rubberOf(session, state), icon: "sizeWidth" }];
	const [width, thickness] = sizesOf(session, state);
	return [
		{ ...width, icon: "sizeWidth" as const },
		{ ...thickness, icon: "sizeThick" as const },
	].filter(({ value }) => value !== null);
}

/** What More has of Sculpt's, where the bar has no room for it. */
export const sculptMore = (session: ShapesSession): MenuEntry[] => [
	{
		label: "Rings",
		title: "For a skirt, a vase or a dome",
		icon: "shapesRings",
		run: () => session.addRings(),
	},
];

/** For a pen or a finger: the sizes at one side, and at the other what is in hand, with Done at its foot. */
function SculptSides({
	session,
	state,
	controller,
}: Of & { state: ShapesState; controller: ViewportController }) {
	const { tool, open, making, shapes, pick, mode, rubber } = state;
	const { face, last, styled } = useDyes(session);
	const f = shapes[pick];
	const brushing = open === "brushes" || open === "studio" || open === "pen";
	return (
		<Sides
			label={tool === "edit" ? "What is picked" : "What is in hand"}
			sizes={tool === "edit" && !f ? [] : tallOf(session, state)}
		>
			{tool === "draw" && (
				<>
					<SideTile
						face={<BrushFace session={session} state={state} />}
						label={brushName(state)}
						title="The brush"
						keys={keyFor("brush")}
						more
						holds
						on={brushing}
						disabled={making}
						onClick={() => session.setOpen(brushing ? null : "brushes")}
					/>
					<SideTile
						face={<i className="vp-side-paint" style={{ background: face }} />}
						label="Colour"
						title="The colours along it"
						keys={keyFor("colour")}
						more
						on={open === "colour"}
						disabled={!styled || making}
						onClick={() => session.openNext("colour")}
					/>
					<SideDyes last={last} />
					<SideLine />
					<LandsChip session={session} state={state} side />
				</>
			)}
			{tool === "rub" &&
				(
					[
						[false, "rubPart", "Part of it", "What it is on goes. Twice on a line takes all of it"],
						[true, "rubAll", "All of it", "All of anything it touches goes"],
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
				))}
			{tool === "edit" && (
				<>
					{MODES.map(([id, label, icon, title]) => (
						<SideTile
							key={id}
							icon={icon}
							label={label}
							title={title}
							keys={keyFor(id)}
							on={mode === id}
							disabled={making}
							onClick={() => session.mode(id)}
						/>
					))}
					<SideLine />
					<SideSnap session={session} state={state} controller={controller} />
					{f && (
						<>
							<SideTile
								icon="vpProperties"
								label="Numbers"
								title="Its numbers, and what can be done with it"
								more
								on={open === "picked"}
								disabled={making}
								onClick={() => session.setOpen(open === "picked" ? null : "picked")}
							/>
							<SideTile
								icon="remove"
								label="Delete"
								title={hint("Delete", SCULPT.delete)}
								disabled={making}
								onClick={() => session.remove()}
							/>
						</>
					)}
				</>
			)}
			<Done session={session} state={state} side />
			{/* Edit's are many, and it is a press away in Draw. */}
			{tool !== "edit" && <PlacesTile side />}
		</Sides>
	);
}

/** Snapping, the axes, Several and Soft, behind one tile. */
function SideSnap({
	session,
	state,
	controller,
}: Of & { state: ShapesState; controller: ViewportController }) {
	const { snap, space } = useViewport(controller);
	const [at, setAt] = useState<Corner | null>(null);
	const { several, softly, mode } = state;
	const on = mode === "turn" ? snap.rotateOn : snap.moveOn;
	const world = space === "world";
	return (
		<>
			<SideTile
				icon="vpSnap"
				label={!on ? "Snap off" : mode === "turn" ? `${snap.rotate}°` : `Snap ${snap.move}`}
				title="Snapping, the axes, Several and Soft"
				more
				onClick={(e) => setAt(over(e.currentTarget))}
			/>
			{at && (
				<Menu
					at={at}
					label="How it is moved"
					className="vp-context-menu--touch"
					onClose={() => setAt(null)}
					sections={[
						{
							entries: [
								{
									label: `Snap moves, ${snap.move} studs`,
									icon: "vpSnap",
									current: snap.moveOn,
									run: () => controller.setSnap({ moveOn: !snap.moveOn }),
								},
								{
									label: `Snap turns, ${snap.rotate}°`,
									icon: "vpRotate",
									current: snap.rotateOn,
									run: () => controller.setSnap({ rotateOn: !snap.rotateOn }),
								},
								{
									label: world ? "The world's axes" : "Its own axes",
									icon: world ? "vpGlobe" : "instance",
									run: () => controller.setSpace(world ? "object" : "world"),
								},
							],
						},
						{
							entries: [
								{
									label: "Several",
									title: "Each tap adds, and a drag draws round several",
									icon: "selectAdd",
									current: several,
									run: () => session.picks({ several: !several }),
								},
								{
									label: "Soft",
									title: "What is near a picked point follows",
									icon: "sketchWash",
									current: softly,
									run: () => session.picks({ softly: !softly }),
								},
							],
						},
					]}
				/>
			)}
		</>
	);
}

/** What was drawn in is among the last colours, once a line is there in it. */
function useDyesKept(session: ShapesSession, { shapes }: ShapesState): void {
	const had = useRef(shapes.length);
	useEffect(() => {
		const more = shapes.length > had.current;
		had.current = shapes.length;
		const styled = more ? session.styled() : null;
		if (styled) keepDye(colourStops(colourKeys(styled)));
	}, [session, shapes]);
}
