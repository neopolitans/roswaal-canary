/**
 * Sketch in the place editor's own chrome, as `shapes/SculptBar.tsx` has
 * Sculpt. There is no Done: what is sketched is kept as it is drawn.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { withKey } from "../../../../app/actions/keys.js";
import { SKETCH } from "../../../../app/actions/sculpt.js";
import { hexOfRgb } from "../../../../app/colourMath.js";
import { useColourPrefs } from "../../../../app/colourPrefs.js";
import { cx } from "../../../../app/cx.js";
import { Icon, type IconName } from "../../../../app/icons.jsx";
import type { MenuAnchor } from "../../../../app/menuPlace.js";
import { steadySaid } from "../../../../core/sketches/steady.js";
import { everyTool, type ModeParts } from "../rooms/parts.js";
import { PEN_SETUP } from "../rooms/penSetup.jsx";
import { bareTool, lookTool, modeSteps } from "../rooms/shared.js";
import { toolButton } from "../rooms/Tool.jsx";
import { useSaidAtHand, useSessionSaid } from "../shapes/AtHand.jsx";
import { useDrawnBox } from "../shapes/drawnBox.js";
import { handAt } from "../shapes/handAsks.js";
import { useModeForm } from "../shapes/modeForm.js";
import { Bare, Choice, FlatChip, ModePanel, RowChip } from "../shapes/modeParts.jsx";
import { useRingTold } from "../shapes/ringTold.js";
import { RUBBERS } from "../shapes/rubHand.js";
import { SettingGroup, TickRow } from "../shapes/SettingRow.jsx";
import { PenSettings } from "../shapes/ShapesPanel.jsx";
import type { SizeOf } from "../shapes/SizeNumber.jsx";
import { useDataModelTool } from "./besideTool.js";
import { DraftTray } from "./DraftTray.jsx";
import { sketchKeyFor } from "./gestures.js";
import { Layers } from "./Layers.jsx";
import { Papers, PencilColour, SHEETS, TOOLS } from "./SketchParts.jsx";
import { SteadyMenu } from "./SteadyMenu.jsx";
import { COLOURS, type DrawnOn, type SketchSession, type SketchState } from "./session.js";
import type { Pencil } from "./stroke.js";
import { draws, SIZES, type SketchTool, STRENGTHS } from "./tools.js";

interface Of {
	session: SketchSession;
}
const useSession = (session: SketchSession): SketchState =>
	useSyncExternalStore(session.subscribe, session.getState);

/** What the pencil in hand, or the rubber, has of size and strength. */
function sizesOf(session: SketchSession, { pencil, rubber, tool, edit }: SketchState): SizeOf[] {
	// Of the line picked, and of nothing till there is one.
	if (edit && !edit.line) return [];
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
const DYES = 7;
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

export function SketchMoment({ session }: Of) {
	const { tidy, tool, goesBack } = useSession(session);
	if (tidy && draws(tool)) return <TidyChips session={session} tidy={tidy} />;
	return goesBack ? (
		<RowChip
			label="Go Back"
			title="To where you were before. Draw, and you stay here"
			onClick={() => session.goBack()}
		/>
	) : null;
}

const WHERE: readonly [DrawnOn, string, string, IconName][] = [
	["note", "Note", "Write anywhere. It faces you, and is always seen", "note"],
	["air", "In 3D", "In the air, on walls and from corner to corner", "instance"],
	["paper", "Paper", "On a paper", "document"],
	["surface", "Surface", "On what is here", "landsOn"],
];

/** What the buttons show, said at the hand as it changes: see `SculptTold`. */
export function SketchTold({ session }: Of) {
	const state = useSession(session);
	const { tool, pencil, rubber, on, square, hidden, looking, placing, problem, pages } = state;
	const { open, edit } = state;
	useSessionSaid(state.said);
	useRingTold();
	useSaidAtHand(tool, (now) =>
		now === "rub"
			? rubber.whole
				? "Rub out: all of what it touches"
				: "Rub out"
			: now === "edit"
				? edit?.line
					? "Edit: drag a point, or the line"
					: "Edit: press a line"
				: { words: TOOLS.find(([id]) => id === now)?.[2] ?? "", paint: pencil.colour },
	);
	useSaidAtHand(`${tool}/${pencil.colour}`, (now, was) =>
		now.split("/")[0] === was.split("/")[0] && draws(tool) && !open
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

const RUBS = [
	[false, "rubPart", "Part of it", "What it is on goes. Twice on a line takes all of it"],
	[true, "rubAll", "All of it", "All of any line it touches goes"],
] as const;
/** Two by two where they stand so: what draws, what changes a line, what marks. */
const ORDER: readonly SketchTool[] = ["pencil", "ink", "edit", "rub", "highlight", "wash"];
/** What a drag does to the line picked in Edit. */
const MODES = [
	[
		"pick",
		"edit",
		"Points",
		"vpSelect",
		"Drag a point, or the line. Twice puts a point, or takes it",
	],
	["move", "move", "Move", "vpMove", "Drag an arrow, or the middle"],
	["turn", "turn", "Rotate", "vpRotate", "Drag a ring"],
	["size", "scale", "Scale", "vpScale", "Drag an end for one way, the middle for all"],
] as const;
/** What there is of one that is chosen already. */
const AGAIN: Partial<Record<DrawnOn, string>> = { note: "for a new note", paper: "for the papers" };
/** The most layers the shelf has beside each other. */
const LAYERS = 3;

/**
 * Sketch's tools, once, for whichever room they stand in (`rooms/parts.ts`): a
 * new one is added here and nowhere else.
 */
export function useSketchParts({ session }: Of) {
	const state = useSession(session);
	const { tool, pencil, rubber, on, square, flat, open, hidden, looking, edit } = state;
	const last = useDyes(session, pencil);
	const dataModel = useDataModelTool("sketches");
	/** What was drawn with last, to be taken up again after the rubber. */
	const drew = useRef<SketchTool>("pencil");
	if (draws(tool)) drew.current = tool;
	const shut = (which: SketchState["open"]) => session.setOpen(open === which ? null : which);
	const page = state.pages.find(({ id, paper }) => (on === "paper" ? id === state.page : !paper));
	// The uppermost first, as their panel has them, and the one drawn on among them.
	const layers = [...(page?.layers ?? [])].reverse();
	const from = Math.max(0, layers.findIndex(({ id }) => id === state.layer) - LAYERS + 1);
	const isFlat = on === "paper" || (on === "air" && flat !== null);
	const { steady } = state.pen;
	const [steadyAt, setSteadyAt] = useState<MenuAnchor | null>(null);
	const severalTool = {
		id: "edit.several",
		icon: "selectAdd" as const,
		label: "Several",
		title: "Each tap adds, and a drag draws round several",
		on: edit?.several ?? false,
		run: () => session.pickSeveral(!edit?.several),
	};
	const parts: ModeParts = {
		tools: ORDER.flatMap((id) => TOOLS.filter(([one]) => one === id)).map(
			([id, icon, label, title]) => ({
				id,
				icon,
				label,
				title: tool === id && draws(id) ? "Press again for how the pen draws" : title,
				keys: sketchKeyFor(id),
				on: tool === id,
				run: () =>
					id === "edit"
						? session.edit("pick")
						: tool === id && draws(id)
							? shut("pen")
							: session.take(id),
			}),
		),
		on: WHERE.map(([id, label, title, icon]) => {
			const now = id === on;
			return {
				id: `on.${id}`,
				icon,
				label,
				title: now && AGAIN[id] ? `Press again ${AGAIN[id]}` : title,
				keys: id === "note" ? sketchKeyFor("note") : undefined,
				on: now,
				run: () => {
					if (now && id === "note") return session.turnFlat();
					if (now && id === "paper") return shut("papers");
					session.drawOn(id);
				},
			};
		}),
		now:
			tool === "rub"
				? RUBS.map(([whole, icon, label, title]) => ({
						id: whole ? "rub.all" : "rub.part",
						icon,
						label,
						title,
						on: rubber.whole === whole,
						run: () => session.setRubber({ whole }),
					}))
				: edit?.line
					? [
							severalTool,
							...MODES.map(([mode, key, label, icon, title]) => ({
								id: `edit.${mode}`,
								icon,
								label,
								title,
								keys: sketchKeyFor(key),
								on: edit.mode === mode,
								run: () => session.edit(mode),
							})),
							{
								id: "edit.duplicate",
								icon: "duplicate",
								label: "Duplicate",
								title:
									edit.many > 1
										? "The same lines again, beside them"
										: "The same line again, beside it",
								keys: sketchKeyFor("duplicate"),
								run: () => session.duplicateLines(),
							},
							{
								id: "edit.delete",
								icon: "remove",
								label: "Delete",
								title:
									edit.point && edit.mode === "pick"
										? "Take the point away. With none picked, the line"
										: edit.many > 1
											? "Take the lines away"
											: "Take the line away",
								keys: sketchKeyFor("delete"),
								run: () => session.deleteLine(),
							},
						]
					: edit
						? [severalTool]
						: [],
		lies: [
			{
				id: "draft",
				icon: "draftRuler",
				label: "Drafting",
				title: state.draft
					? `Put the drafting tools away (${state.draft.out.length} out)`
					: "A ruler, a right angle, a compass and more",
				on: state.draft !== null,
				run: () => session.draftAll(),
			},
		],
		panels: [
			{
				...PEN_SETUP,
				more: true,
				on: open === "pen",
				run: () => shut("pen"),
			},
			...dataModel,
		],
		sizes: sizesOf(session, state).map((size) => ({
			...size,
			icon: size.percent ? "sizeStrong" : "sizeWidth",
		})),
		// Of what draws alone: a hand that rubs out or picks goes by itself.
		steady: draws(tool)
			? {
					id: "steady",
					icon: "steady",
					face: (
						<span className="vp-steady-now">
							<Icon name="steady" size={18} />
							<b>{steadySaid(steady)}</b>
						</span>
					),
					tells: true,
					label: `Stabiliser: ${steadySaid(steady)}`,
					short: "Stabiliser",
					title: "The line comes after your hand, and is evener for it",
					more: true,
					run: (from) => {
						// From a shelf at the foot it goes up; from a column, beside that. Pressed again, it closes.
						const side = from?.closest(".vp-shelf") ? "above" : "beside";
						setSteadyAt(steadyAt ? null : from ? { element: from, side } : handAt());
					},
				}
			: undefined,
		colours: {
			tool: {
				id: "colour",
				icon: "palette",
				face: <i className="vp-side-paint" style={{ background: pencil.colour }} />,
				tells: true,
				label: "Colour",
				title: "What it draws in",
				keys: sketchKeyFor("colour"),
				more: true,
				on: open === "colour",
				run: () => shut("colour"),
			},
			last,
		},
		layers: {
			tool: {
				id: "layers",
				icon: "layers",
				label: "Layers",
				title: "Its layers, and how far the scene fades",
				more: true,
				on: open === "layers",
				run: () => shut("layers"),
			},
			rows: layers.slice(from, from + LAYERS).map(({ id, name }) => ({
				id: String(id),
				name,
				on: id === state.layer,
				take: () => session.book.pickLayer(id),
			})),
		},
		steps: modeSteps({
			canUndo: state.canUndo,
			canRedo: state.canRedo,
			step: (which) => session.step(which),
		}),
		done: null,
		view: [
			{
				id: "square",
				icon: "straighten",
				label: "Square on",
				title: square ? "Back to where you were" : "Look square at what you draw on",
				keys: sketchKeyFor("square"),
				on: square,
				why: isFlat ? null : "In 3D on a plane, or on a paper: what faces you is square already",
				run: () => session.lookSquare(),
			},
		],
		card: [
			{
				id: "hidden",
				icon: "eyeOff",
				label: "Hide the Sketches",
				title: "And leave the tools",
				keys: sketchKeyFor("hidden"),
				on: hidden,
				run: () => session.hide(!hidden),
			},
			lookTool(session, looking, sketchKeyFor("look")),
			bareTool(session, sketchKeyFor("bare")),
		],
		// What Sculpt has too is in the same place there.
		mode: "sketch",
		ring: ["pencil", "rub", "ink", "colour", "highlight", "on.note", "size"],
		near: [],
	};
	const near = [drew.current, "rub", "edit", "on.note", "layers"];
	parts.near = near.flatMap((id) => everyTool(parts).find((one) => one.id === id) ?? []);
	const menus = steadyAt && (
		<SteadyMenu
			at={steadyAt}
			level={steady}
			hand={state.hand}
			onTake={(level) => session.setPen({ steady: level })}
			onClose={() => setSteadyAt(null)}
		/>
	);
	return { parts, menus };
}

export function SketchOver({ session }: Of) {
	const state = useSession(session);
	const { open, bare, on, flat, square } = state;
	const { finger, phone, rails } = useModeForm();
	useDrawnBox();
	useEffect(() => {
		session.roomy = !phone && !rails;
		return () => {
			session.roomy = false;
		};
	}, [session, phone, rails]);
	if (bare) return <Bare onShow={() => session.setBare(false)} />;
	return (
		<div className={cx("shapes-mode shapes-mode--desk", finger && "shapes-mode--finger")}>
			{open === "colour" && (
				<PencilColour
					session={session}
					colour={state.pencil.colour}
					anchor={toolButton("colour")}
					form={finger ? "compact" : "full"}
				/>
			)}
			{open && open !== "colour" && (
				<ModePanel title={SHEETS[open]} onClose={() => session.setOpen(null)}>
					{open === "papers" && <Papers session={session} state={state} />}
					{open === "layers" && <Layers session={session} state={state} />}
					{open === "pen" && (
						<PenSettings session={session} state={state} hand={state.hand}>
							<SettingGroup name="Going On">
								<TickRow
									label="Join lines that you draw from"
									on={state.joins}
									set={(on) => session.join(on)}
								/>
							</SettingGroup>
						</PenSettings>
					)}
				</ModePanel>
			)}
			<DraftTray session={session} state={state} />
			{on === "air" && flat && !state.draft && (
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
