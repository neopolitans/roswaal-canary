/**
 * Sculpt in the place editor's own chrome: its tools, once, for the room to put
 * in their places (`rooms/`), and what opens over the scene. What each does is
 * the session's (`session.ts`).
 */

import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { keyFor as actionKey, hint, withKey } from "../../../../app/actions/keys.js";
import { VIEW } from "../../../../app/actions/place.js";
import { SCULPT } from "../../../../app/actions/sculpt.js";
import { hexOfRgb, rgbOfHexText } from "../../../../app/colourMath.js";
import { useColourPrefs } from "../../../../app/colourPrefs.js";
import { cx } from "../../../../app/cx.js";
import type { IconName } from "../../../../app/icons.jsx";
import type { MenuSection } from "../../../../app/menuModel.js";
import { gradientCss } from "../../../../app/sequenceMath.js";
import type { AnyBrush } from "../../../../core/flow/brushFile.js";
import { mayFollow } from "../../../../core/flow/hang.js";
import type { ColourStop } from "../../../../core/flow/recipe.js";
import { Dyes } from "../rooms/Dyes.jsx";
import type { ModeParts } from "../rooms/parts.js";
import { PEN_SETUP } from "../rooms/penSetup.jsx";
import { bareTool, lookTool, modeSteps } from "../rooms/shared.js";
import type { Tool } from "../rooms/Tool.jsx";
import { useToolMenus } from "../rooms/toolMenu.jsx";
import { useDataModelTool } from "../sketches/besideTool.js";
import { COLOURS } from "../sketches/session.js";
import { AFTER_USE, type AfterUse } from "../sketches/used.js";
import { useViewport } from "../Viewport.jsx";
import type { ViewportController } from "../viewport/controller.js";
import { sayAtHand, useSaidAtHand, useSessionSaid } from "./AtHand.jsx";
import { BrushLibrary } from "./BrushLibrary.jsx";
import { BrushPicture } from "./BrushPicture.jsx";
import { BrushStudio } from "./BrushStudio.jsx";
import { setBrushTaker } from "./brushAsk.js";
import { isLine } from "./brushHand.js";
import { type Follow, isForAir } from "./drawing.js";
import { useDrawnBox } from "./drawnBox.js";
import { keyFor } from "./gestures.js";
import { keepDye, useLastDyes } from "./lastDyes.js";
import { useHand, useModeForm } from "./modeForm.js";
import { Bare, Choice, FlatChip, ModePanel, RowChip, type Way } from "./modeParts.jsx";
import { levelOf } from "./picking.js";
import { useRingTold } from "./ringTold.js";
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
import { following } from "./studio.js";
import { isWater } from "./water.js";

interface Of {
	session: ShapesSession;
}
const useSession = (session: ShapesSession): ShapesState =>
	useSyncExternalStore(session.subscribe, session.getState);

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

/** For a moment after a line: what it may be instead, or how it goes by what it went over. */
export function SculptMoment({ session }: Of) {
	const { tool, looping, tidy, round } = useSession(session);
	if (tool !== "draw") return null;
	if (tidy) return <TidyChips session={session} tidy={tidy} />;
	return round && !looping ? <RoundChips session={session} round={round} /> : null;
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
const DYES = 7;
const keysOf = (stops: readonly ColourStop[]) =>
	stops.map(({ t, c }): [number, number, number, number, number] => {
		const [r, g, b] = (rgbOfHexText(c) ?? [0, 0, 0]).map((v) => v / 255);
		return [t, r, g, b, 0];
	});

/** The colour in hand, and the last ones but that, each to be taken again. */
function useDyes(session: ShapesSession) {
	const styled = session.styled();
	const own = useLastDyes();
	const { recent } = useColourPrefs();
	// After those of lines, the colours Sketch has there: never none.
	const plain = [...new Set([...recent.map((rgb) => hexOfRgb(rgb)), ...COLOURS])].map((c) => [
		{ t: 0, c },
		{ t: 1, c },
	]);
	const last = [...own, ...plain];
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

/** Whether what is picked has its card beside it: for a mouse. A pen or a finger has it off the hand. */
const useBeside = ({ penSeen }: ShapesState): boolean => !useModeForm().finger && !penSeen;

const MUCH = "A lot for this device: it may be slow";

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
	useRingTold();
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

/**
 * Sculpt's tools, once, for whichever room they stand in (`rooms/parts.ts`): a
 * new one is added here and nowhere else.
 */
export function useSculptParts({ session, controller }: Of & { controller: ViewportController }) {
	const state = useSession(session);
	const { snap, space, isolated } = useViewport(controller);
	const { styled, face, last } = useDyes(session);
	useEffect(() => setBrushTaker((id) => session.takeBrush(id)), [session]);
	const dataModel = useDataModelTool("sculptures");
	const { tool, looping, looking, making, mode, open, shapes, pick, grid, follow, brush } = state;
	const { several, softly, every, rubber, waits, points } = state;
	const f = shapes[pick];
	const draws = tool === "draw";
	const edits = tool === "edit";
	const world = space === "world";
	const brushing = open === "brushes" || open === "studio";
	const { opens, menus } = useToolMenus({
		lies: () => ({ label: "What lines lie on", sections: liesMenu(session, state) }),
		snap: () => ({
			label: "How it is moved",
			sections: [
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
						{
							label: "All points",
							title: "And not only its ends, its bends and its corners",
							current: every,
							run: () => session.picks({ every: !every }),
						},
					],
				},
				...(mode === "pivot" && f
					? [
							{
								label: "The pivot",
								entries: [
									{ label: "In the middle", run: () => session.setPivot("middle") },
									levelOf(state.at) === "shape" && {
										label: "At its foot",
										run: () => session.setPivot("foot"),
									},
								],
							},
						]
					: []),
			],
		}),
	});
	const snaps = mode === "turn" ? snap.rotateOn : snap.moveOn;
	const cards = brushCards(session.brushes, BRUSHES);
	const line = isLine(brush);
	const hangs = follow === "auto" && line && isForAir(brush);
	const [, says, does, liesIcon] = LANDS.find(([id]) => id === follow) ?? LANDS[0];
	const what = shapes.length === 1 ? "the shape" : `the ${shapes.length} shapes`;
	const inHand = draws && !looping;
	const style = f ? (f.type === "path" ? f.s : null) : line ? brush.s : null;
	/** Whether what is on the line turns with it: of the line picked, else of the brush. */
	const details: Tool[] =
		style && mayFollow(style)
			? [
					{
						id: "details",
						icon: style.follow ? "detailsFollow" : "detailsStraight",
						label: style.follow ? "Details Follow the Line" : "Details Straight",
						short: style.follow ? "Follow Line" : "Straight",
						title: style.follow
							? "Flags, lanterns and posts turn with the line. Press to have them straight up or down"
							: "Flags, lanterns and posts go straight up or down. Press to turn them with the line",
						on: !!style.follow,
						disabled: making,
						run: () => {
							session.restyle((was) =>
								was.type === "path" ? { ...was, s: following(was.s, !was.s.follow) } : was,
							);
							session.settle();
							sayAtHand({ words: style.follow ? "Straight up and down" : "Turning with the line" });
						},
					},
				]
			: [];
	const library = () => session.setOpen(brushing ? null : "brushes");
	const tools: Tool[] = [
		{
			id: "draw",
			icon: "shapesDraw",
			label: "Draw",
			title: draws ? "Press again for the brushes" : "Draw lines",
			keys: keyFor("draw"),
			on: inHand,
			disabled: making,
			run: () => (inHand ? library() : session.tool("draw")),
		},
		{
			id: "edit",
			icon: "vpSelect",
			label: "Edit",
			title: "Pick, move, rotate and scale",
			keys: keyFor("pick"),
			on: edits,
			disabled: making,
			run: () => session.tool("edit"),
		},
		{
			id: "rub",
			icon: "shapesRub",
			label: "Rub Out",
			title: "Take away parts of a line",
			keys: keyFor("rub"),
			on: tool === "rub",
			disabled: making,
			run: () => session.tool("rub"),
		},
		{
			id: "loop",
			icon: "shapesLoop",
			label: "Loop",
			title: "Tie a loop round what is tapped",
			keys: keyFor("loop"),
			on: looping,
			disabled: making,
			run: () => session.loop(!looping),
		},
		{
			id: "rings",
			icon: "shapesRings",
			label: "Rings",
			title: "Put in rings, for a skirt, a vase or a dome",
			disabled: making,
			run: () => session.addRings(),
		},
	];
	const brushTool: Tool = {
		id: "brush",
		icon: "shapesBrush",
		face: <BrushFace session={session} state={state} />,
		label: brushName(state),
		short: "Brushes",
		title: "The brush: every one there is",
		keys: keyFor("brush"),
		more: true,
		holds: true,
		on: brushing,
		disabled: making,
		run: library,
	};
	const [, edit, rub] = tools;
	const parts: ModeParts = {
		mode: "sculpt",
		tools,
		on: [],
		now: edits
			? [
					...MODES.map(([id, label, icon, title]) => ({
						id: `edit.${id}`,
						icon,
						label,
						title,
						keys: keyFor(id),
						on: mode === id,
						disabled: making,
						run: () => session.mode(id),
					})),
					{
						id: "edit.snap",
						icon: "vpSnap",
						label: !snaps ? "Snap off" : mode === "turn" ? `${snap.rotate}°` : `Snap ${snap.move}`,
						title: "Snapping, the axes, Several and Soft",
						more: true,
						run: opens("snap"),
					},
					...(f ? details : []),
					...(f
						? ([
								{
									id: "edit.numbers",
									icon: "vpProperties",
									label: "Numbers",
									title: "Its numbers, and what can be done with it",
									more: true,
									on: open === "picked",
									disabled: making,
									run: () => session.setOpen(open === "picked" ? null : "picked"),
								},
								{
									id: "edit.delete",
									icon: "remove",
									label: "Delete",
									title: hint("Delete", SCULPT.delete),
									disabled: making,
									run: () => session.remove(),
								},
							] satisfies Tool[])
						: []),
				]
			: tool === "rub"
				? RUBS.map(([whole, icon, label, title]) => ({
						id: whole ? "rub.all" : "rub.part",
						icon,
						label,
						title,
						on: rubber.whole === whole,
						run: () => session.setRubber({ whole }),
					}))
				: [],
		lies:
			edits || (!line && !grid)
				? []
				: [
						{
							id: "lies",
							icon: grid ? "landsGrid" : liesIcon,
							label: grid ? "On the grid" : hangs ? "Hangs" : says,
							short: grid ? "On Grid" : undefined,
							title: grid
								? "Lines lie on the grid"
								: hangs
									? "From what it begins on to what it ends on"
									: does,
							more: true,
							disabled: making,
							run: opens("lies"),
						},
						...details,
					],
		panels: [
			{
				...PEN_SETUP,
				more: true,
				on: open === "pen",
				run: () => session.setOpen(open === "pen" ? null : "pen"),
			},
			...dataModel,
		],
		sizes: edits && !f ? [] : tallOf(session, state),
		brushes: edits
			? undefined
			: {
					tool: brushTool,
					liked: session.brushes.liked.length > 0,
					cards: cards.map((one) => ({
						id: one.id,
						name: one.name,
						picture: <BrushPicture brush={one} width={300} height={112} />,
						on: one.id === brush.id,
						take: () => session.takeBrush(one.id),
					})),
				},
		colours: {
			tool: {
				id: "colour",
				icon: "palette",
				face: <i className="vp-side-paint" style={{ background: face }} />,
				tells: true,
				label: "Colour",
				title: "The colours along it",
				keys: keyFor("colour"),
				more: true,
				on: open === "colour",
				disabled: !styled || making,
				run: () =>
					open === "colour" ? session.setOpen(null) : session.setOpen("colour", edits && !!f),
			},
			last,
		},
		steps: modeSteps({
			canUndo: state.canUndo && !making,
			canRedo: state.canRedo && !making,
			step: (which) => session.step(which),
		}),
		done:
			waits || making
				? {
						id: "done",
						icon: "check",
						label: making ? "Making…" : "Done",
						title: `Put ${what} in the place, and go back to Build`,
						// Enter ends the line that is put down point by point first.
						keys: points === 0 ? keyFor("make") : undefined,
						done: true,
						disabled: making,
						run: () => void session.make(),
					}
				: null,
		view: [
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
				why: draws ? null : "With Draw in hand",
				run: () => session.squareGrid(),
			},
		],
		card: [
			{
				id: "alone",
				icon: "isolate",
				label: "Only the shapes",
				title: "Put the rest of the place out of sight",
				keys: actionKey(VIEW.isolate),
				on: isolated !== null && !isolated.file,
				run: () => controller.act("isolate"),
			},
			lookTool(session, looking, keyFor("look")),
			bareTool(session, keyFor("bare")),
		],
		ring: ["draw", "rub", "brush", "colour", "edit", "grid", "size"],
		// There it is the way back to drawing too, and pressed again what there is to draw with.
		near: [
			{
				...(edits ? tools[0] : brushTool),
				icon: "shapesBrush",
				label: "Brush",
				more: false,
				on: inHand,
				run: tools[0].run,
			},
			rub,
			edit,
		],
	};
	return { parts, menus };
}

/** The most brushes that a room shows, and the widest shelf has. */
const BRUSHES = 9;
/** The favourites first, then those used last, then the set of the one in hand: never an empty shelf. */
export function brushCards(
	hand: Pick<ShapesSession["brushes"], "liked" | "recent" | "sets" | "brush">,
	most: number,
): AnyBrush[] {
	const { liked, recent, sets, brush } = hand;
	const own = sets.find(({ brushes }) => brushes.some(({ id }) => id === brush.id));
	const all = [...liked, ...recent, ...(own?.brushes ?? []), ...sets.flatMap((s) => s.brushes)];
	return all.filter(({ id }, i) => all.findIndex((one) => one.id === id) === i).slice(0, most);
}

const RUBS = [
	[false, "rubPart", "Part of it", "What it is on goes. Twice on a line takes all of it"],
	[true, "rubAll", "All of it", "All of anything it touches goes"],
] as const;

/** What the next line lies on: what is there, nothing, or the grid. */
function liesMenu(session: ShapesSession, state: ShapesState): MenuSection[] {
	const { follow, brush, grid, through } = state;
	const hangs = isLine(brush) && isForAir(brush);
	return [
		{
			entries: [
				...LANDS.map(([id, label, title, icon]) => ({
					label: id === "auto" && hangs ? "Hangs" : label,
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
		...(through === null
			? []
			: [
					{
						entries: [
							{
								label: "Through the water",
								title: "Lines lie on what is under it",
								current: through,
								run: () => session.throughWater(!through),
							},
						],
					},
				]),
	];
}

const TABS = [
	["brushes", "Library"],
	["studio", "Stroke"],
	["pen", "Pen"],
] as const;

/** What stands over the view: the panel, the card beside what is picked, the grid's chip, and what is asked. */
export function SculptOver({ session }: Of) {
	const state = useSession(session);
	const { open, tool, shapes, pick, making, asking, bare, grid, ofPick } = state;
	const [card, putCard] = useCardPlace();
	const { finger, phone, rails } = useModeForm();
	const beside = useBeside(state);
	const { last } = useDyes(session);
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
	return (
		<div className={cx("shapes-mode shapes-mode--desk", finger && "shapes-mode--finger")}>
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
					<Colours session={session} state={state}>
						<Dyes last={last} />
					</Colours>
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
