/**
 * Shapes as a mode of its own: every panel and bar of the place put away and
 * the view edge to edge, with the tools by the hand that draws, the line's
 * size and Undo at the other's, and the way out at the top. What each does is
 * the session's (`session.ts`).
 *
 * The parts stand by themselves: the brushes (`BrushLibrary.tsx`), what one is
 * made of (`BrushStudio.tsx`), the sliders (`SideSliders.tsx`), and the card
 * beside what is picked (`ShapesCard.tsx`). The rest of
 * the page is hidden and not taken down, by the mark this leaves on it
 * (shapes.css), so it is all as it was when the mode is left.
 */

import { type ReactNode, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { hint, withKey } from "../../../../app/actions/keys.js";
import { VIEW } from "../../../../app/actions/place.js";
import { SCULPT } from "../../../../app/actions/sculpt.js";
import { cx } from "../../../../app/cx.js";
import { GradientEditor } from "../../../../app/GradientEditor.jsx";
import { Icon, type IconName } from "../../../../app/icons.jsx";
import { useMedia } from "../../../../app/Popout.jsx";
import { gradientCss } from "../../../../app/sequenceMath.js";
import { type AnyBrush, NEW_BRUSH } from "../../../../core/flow/brushFile.js";
import type { Way } from "../../../../core/flow/wind.js";
import type { ColorKeypoint } from "../../../../core/rbx/dom.js";
import { useViewport } from "../Viewport.jsx";
import type { ViewportController } from "../viewport/controller.js";
import { FINGER, KeyMark, PHONE, useAlone } from "./alone.jsx";
import { addBrushes, BrushLibrary, brushTexts } from "./BrushLibrary.jsx";
import { BrushPicture } from "./BrushPicture.jsx";
import { BrushStudio } from "./BrushStudio.jsx";
import { isLine } from "./brushHand.js";
import { type Follow, isForAir } from "./drawing.js";
import { GridFar } from "./GridFar.jsx";
import { keyFor, type ShapeKey } from "./gestures.js";
import { useHand } from "./modeForm.js";
import { levelOf } from "./picking.js";
import { type CardPlace, ShapesCard, useCardPlace } from "./ShapesCard.jsx";
import { PenSettings, ShapesPanel } from "./ShapesPanel.jsx";
import { SideSliders } from "./SideSliders.jsx";
import type { ArrangeMode } from "./sculpture.js";
import {
	type Asking,
	type Open,
	SHAPES_MOST,
	type ShapesSession,
	type ShapesState,
} from "./session.js";
import { colourKeys, colourStops, nameOfShape, withColours } from "./settings.js";
import { isWater } from "./water.js";

export const MODES: readonly [ArrangeMode & ShapeKey, string, IconName, string][] = [
	["pick", "Select", "vpSelect", "Pick shapes, rings and points"],
	["move", "Move", "vpMove", "Drag an arrow, or the middle"],
	["turn", "Rotate", "vpRotate", "Drag a ring"],
	["size", "Scale", "vpScale", "Drag an end for one way, the middle for all"],
	["pivot", "Pivot", "vpPivot", "What it turns and scales about"],
];
const FOLLOW: Record<Follow, readonly [label: string, title: string, next: Follow]> = {
	auto: [
		"Follows",
		"A line begun on something lies on it. Off its edge it goes on in the air",
		"on",
	],
	on: ["Lies on", "A line lies on whatever is under it", "off"],
	off: ["In the air", "A line faces you, and lies on nothing", "auto"],
};

/** What the tool in hand does, in a line. */
function hintOf(state: ShapesState, finger: boolean): string {
	const { tool, looping, looking, penSeen, mode, shapes, pick, fingersDraw } = state;
	if (looking)
		return finger ? "Drag to turn the view. Two fingers move it." : "Drag to turn the view.";
	if (tool === "rub")
		return state.rubber.whole
			? "Touch a shape to take it away."
			: "Rub over a line. Tap it twice to take all of it.";
	if (tool === "draw") {
		if (state.tidy?.edit) return "Drag the points.";
		if (state.teach) return "Keep still at the end of a line to make it clean.";
		if (looping) return "Tap anything to tie a loop round it at that height.";
		if (penSeen && !fingersDraw)
			return finger
				? "The pen draws. One finger turns the view, two move it."
				: "Pen button turns the view, with Shift moves it, with Ctrl zooms.";
		return finger
			? "One finger draws. Two move the view, a tap of two undoes."
			: "Space turns the view, Shift moves it, Ctrl zooms.";
	}
	const f = shapes[pick];
	if (!f) return shapes.length ? "Tap a shape." : "Draw a line or add rings first.";
	if (state.several) return "Tap to add, or draw round the ones you want.";
	const does = {
		pick: "Drag a point to move it.",
		move: "Drag an arrow, or the middle.",
		turn: "Drag a ring.",
		size: "Drag an end for one way, the middle for all.",
		pivot: "Drag the pivot. Turning and scaling go round it.",
	}[mode];
	if (f.type === "blocks" || mode === "pivot") return does;
	const level = levelOf(state.at);
	const next =
		level === "dot" || (level === "part" && f.type !== "rings")
			? "Tap beside it to go back."
			: level === "part"
				? "Tap again for a point of the ring."
				: f.type === "rings"
					? "Tap it for one ring."
					: "Tap it for one point.";
	return `${does} ${next}`;
}

export function ShapesMode({
	controller,
	session,
}: {
	controller: ViewportController;
	session: ShapesSession;
}) {
	const state = useSyncExternalStore(session.subscribe, session.getState);
	const { snap, isolated, space } = useViewport(controller);
	const phone = useMedia(PHONE);
	const finger = useMedia(FINGER);
	const [hand, setHand] = useHand();
	const swap = () => setHand(hand === "right" ? "left" : "right");
	const [card, putCard] = useCardPlace();
	useAlone();
	useBrushFiles(session);
	const { tool, making, shapes, pick, bare, open, looking } = state;
	const f = shapes[pick];
	// A model file by itself is on a grid, and none of it is hidden.
	const only = isolated !== null && !isolated.file;
	const over = state.count > SHAPES_MOST;
	const keyed = !finger || state.penSeen || state.keys;

	if (bare)
		return (
			<div className={cx("shapes-mode shapes-mode--bare", `shapes-mode--${hand}`)}>
				<button
					type="button"
					className="shapes-show"
					title={hint("Show the tools", SCULPT.bare)}
					aria-label="Show the tools"
					onClick={() => session.setBare(false)}
				>
					<Icon name="collapseContent" size={20} />
				</button>
			</div>
		);

	const toolButton = (
		key: ShapeKey,
		face: ReactNode,
		label: string,
		title: string,
		on: boolean,
		run: () => void,
		more: { disabled?: boolean; sheet?: boolean } = {},
	) => (
		<button
			key={key}
			type="button"
			className={cx("shapes-tool", on && "on")}
			title={title}
			aria-label={label}
			aria-pressed={more.sheet ? undefined : on}
			aria-expanded={more.sheet ? on : undefined}
			aria-keyshortcuts={keyFor(key)}
			disabled={making || more.disabled}
			onClick={run}
		>
			{face}
			<span>{label}</span>
			<KeyMark keys={keyFor(key)} />
		</button>
	);
	const icon = (name: IconName) => <Icon name={name} size={24} />;
	const use = (to: "draw" | "edit" | "rub") => () => session.tool(to);
	const is = (one: typeof tool) => tool === one && !looking;
	const sheet = open && SHEETS[open];
	return (
		<div
			className={cx(
				"shapes-mode",
				`shapes-mode--${hand}`,
				phone && "shapes-mode--phone",
				finger && "shapes-mode--finger",
				keyed && "shapes-mode--keyed",
			)}
		>
			<div className="shapes-out" role="toolbar" aria-label="Out">
				<button
					type="button"
					className="shapes-done"
					title={
						over
							? `${SHAPES_MOST.toLocaleString("en-GB")} pieces is the most`
							: state.some
								? hint("Make them parts of the place", SCULPT.make)
								: "Back to the place"
					}
					disabled={making || over}
					onClick={() => (state.some ? void session.make() : session.close())}
				>
					<Icon name="check" size={20} />
					<span>{making ? "Making…" : "Done"}</span>
				</button>
				<button
					type="button"
					className="shapes-round"
					title={hint("Leave without making. The shapes are kept", SCULPT.back)}
					aria-label="Leave"
					disabled={making}
					onClick={() => session.close()}
				>
					<Icon name="close" size={20} />
				</button>
				<button
					type="button"
					className={cx("shapes-round", only && "on")}
					title={
						only
							? hint("Show all of it again", VIEW.isolate)
							: hint("Show only the shapes, on a grid", VIEW.isolate)
					}
					aria-label="Isolate"
					aria-pressed={only}
					disabled={making}
					onClick={() => controller.act("isolate")}
				>
					<Icon name="isolate" size={20} />
				</button>
				<button
					type="button"
					className="shapes-round"
					title={hint("Hide everything but the drawing", SCULPT.bare)}
					aria-label="Hide the tools"
					onClick={() => session.setBare(true)}
				>
					<Icon name="expandContent" size={20} />
				</button>
				<button
					type="button"
					className="shapes-round"
					title="The tools on the other side"
					aria-label="Swap sides"
					onClick={swap}
				>
					<Icon name="vpBothSides" size={20} />
				</button>
				{state.count > 0 && (
					<span className={cx("shapes-count", over && "over")} role="status">
						{state.count.toLocaleString("en-GB")}
						{over && ` of ${SHAPES_MOST.toLocaleString("en-GB")}`} pieces
					</span>
				)}
			</div>

			<div className={cx("shapes-hand", open && "shapes-hand--open")}>
				<div className="shapes-tools" role="toolbar" aria-label="Tools">
					{toolButton("draw", icon("shapesDraw"), "Draw", "Draw lines", is("draw"), use("draw"))}
					{toolButton(
						"pick",
						icon("vpSelect"),
						"Edit",
						"Pick, move, rotate and scale (1 to 4)",
						is("edit"),
						use("edit"),
					)}
					{toolButton(
						"rub",
						icon("shapesRub"),
						"Rub out",
						"Take away parts of a line, or a shape",
						is("rub"),
						use("rub"),
					)}
					{toolButton(
						"brush",
						<BrushFace session={session} state={state} />,
						brushName(state),
						open === "brushes" ? "What it is made of" : "Brushes",
						open === "brushes" || open === "studio",
						() => session.openNext("brushes"),
						{ sheet: true },
					)}
					{toolButton(
						"colour",
						<ColourFace session={session} />,
						"Colour",
						"Colours along it",
						open === "colour",
						() => session.openNext("colour"),
						{ disabled: !session.styled(), sheet: true },
					)}
				</div>
				<ToolRow
					controller={controller}
					session={session}
					state={state}
					snap={snap}
					world={space === "world"}
					card={card}
					onCard={putCard}
				/>
				{sheet && (
					<section className="shapes-drawer" aria-label={sheet.title}>
						<header>
							<b>{sheet.title}</b>
							{sheet.next && (
								<button
									type="button"
									className="tb"
									onClick={() => session.setOpen(sheet.next ?? null)}
								>
									{SHEETS[sheet.next].title}
								</button>
							)}
							<button type="button" className="tb" onClick={() => session.setOpen(null)}>
								Done
							</button>
						</header>
						{open === "brushes" && (
							<BrushLibrary session={session} onStudio={() => session.setOpen("studio")} />
						)}
						{open === "studio" &&
							(f && !isWater(f) && f.type !== "path" ? (
								<ShapesPanel session={session} state={state} />
							) : (
								<BrushStudio session={session} state={state} />
							))}
						{open === "colour" && <Colours session={session} state={state} />}
						{open === "pen" && <PenSettings session={session} state={state} />}
					</section>
				)}
			</div>

			<SideSliders session={session} state={state} />
			{card.open && tool === "edit" && f && !making && !(phone && sheet) && (
				<ShapesCard session={session} state={state} card={card} fixed={phone} onCard={putCard} />
			)}
			{state.asking && <Changed asking={state.asking} answer={session.answer} />}

			<span className={cx("shapes-hint", state.said && "said")} role="status">
				{state.said ?? hintOf(state, finger)}
			</span>
		</div>
	);
}

export const ROUND: readonly (readonly [Way, string, string])[] = [
	["over", "Over", "In front of it, as you drew it"],
	["behind", "Behind", "Along the back of it"],
	["once", "Round once", "Once about it, and on"],
	["twice", "Round twice", "Twice about it, and on"],
];

/** What opens under the tools, and the one a press goes on to from it. */
const SHEETS: Record<NonNullable<Open>, { title: string; next?: NonNullable<Open> }> = {
	brushes: { title: "Brushes", next: "studio" },
	studio: { title: "Studio", next: "brushes" },
	colour: { title: "Colours" },
	pen: { title: "Pen" },
	picked: { title: "Picked" },
};

/** What the brush's button is called: the brush, or the kind of shape that is picked. */
export function brushName({ shapes, pick, brush }: ShapesState): string {
	const f = shapes[pick];
	return f ? nameOfShape(f) : brush.name;
}

export function BrushFace({ session, state }: { session: ShapesSession; state: ShapesState }) {
	const f = state.shapes[state.pick];
	if (f && f.type !== "path" && !isWater(f)) return <Icon name="shapesRings" size={24} />;
	const { brush } = session.brushes;
	const shown = !f
		? brush
		: isWater(f)
			? ({ ...NEW_BRUSH, kind: f.type, s: f.s } as unknown as AnyBrush)
			: { ...(isLine(brush) ? brush : NEW_BRUSH), s: f.s };
	return <BrushPicture brush={shown} width={132} height={52} />;
}

function ColourFace({ session }: { session: ShapesSession }) {
	const styled = session.styled();
	return (
		<i
			className="shapes-dye"
			style={styled ? { backgroundImage: gradientCss(colourKeys(styled)) } : undefined}
		/>
	);
}

/** The colours by themselves, of what is picked or the brush. */
export function Colours({ session, state }: { session: ShapesSession; state: ShapesState }) {
	const styled = session.styled();
	if (!styled) return <p>This has no colours to set.</p>;
	return (
		<GradientEditor
			key={state.pick < 0 ? state.brush.id : state.pick}
			label="Colours"
			value={colourKeys(styled)}
			onChange={(keys: ColorKeypoint[]) =>
				session.restyle((was) => withColours(was, colourStops(keys)))
			}
			onCommit={(keys: ColorKeypoint[]) => {
				session.restyle((was) => withColours(was, colourStops(keys)));
				session.settle();
			}}
		/>
	);
}

/** Text that is a brush file's. */
const BRUSHES_IN = /^\s*\{[\s\S]*"brushes"/;

/** Brushes come as files dropped on the page, or as text pasted anywhere but in a field. */
export function useBrushFiles(session: ShapesSession): void {
	useEffect(() => {
		const ours = (e: DragEvent) =>
			[...(e.dataTransfer?.files ?? [])].filter(({ name }) => /\.(json|txt)$/i.test(name));
		const over = (e: DragEvent) => {
			if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
		};
		const drop = (e: DragEvent) => {
			const files = ours(e);
			if (files.length === 0) return;
			e.preventDefault();
			e.stopImmediatePropagation();
			void brushTexts(files).then((texts) => addBrushes(session, texts));
		};
		const paste = (e: ClipboardEvent) => {
			const text = e.clipboardData?.getData("text") ?? "";
			const field = e.target instanceof Element && e.target.matches("input, textarea");
			if (field || !BRUSHES_IN.test(text)) return;
			e.preventDefault();
			e.stopImmediatePropagation();
			addBrushes(session, [text]);
		};
		addEventListener("dragover", over, true);
		addEventListener("drop", drop, true);
		addEventListener("paste", paste, true);
		return () => {
			removeEventListener("dragover", over, true);
			removeEventListener("drop", drop, true);
			removeEventListener("paste", paste, true);
		};
	}, [session]);
}

/** One made before was changed by hand since: what making it again would lose, and what else can be done. */
export function Changed({
	asking: { name, changes },
	answer,
}: {
	asking: Asking;
	answer: ShapesSession["answer"];
}) {
	const first = useRef<HTMLButtonElement>(null);
	useLayoutEffect(() => first.current?.focus(), []);
	return (
		<div
			className="shapes-ask"
			role="dialog"
			aria-label={`${name} was changed`}
			onKeyDown={(e) => {
				if (e.key !== "Escape") return;
				e.stopPropagation();
				answer(null);
			}}
		>
			<strong>{name} was changed since it was made</strong>
			<ul>
				{changes.map((change) => (
					<li key={change}>{change}</li>
				))}
			</ul>
			<p>Editing its shape makes it again without that.</p>
			<div>
				<button ref={first} type="button" className="tb" onClick={() => answer("again")}>
					Edit it anyway
				</button>
				<button type="button" className="tb" onClick={() => answer("beside")}>
					Make another beside it
				</button>
				<button type="button" className="tb" onClick={() => answer(null)}>
					Cancel
				</button>
			</div>
		</div>
	);
}

/** Under the tools: what the one in hand can do, to what is picked. */
function ToolRow({
	controller,
	session,
	state,
	snap,
	world,
	card,
	onCard,
}: {
	controller: ViewportController;
	session: ShapesSession;
	state: ShapesState;
	snap: { move: number; moveOn: boolean; rotate: number; rotateOn: boolean };
	world: boolean;
	card: CardPlace;
	onCard: (card: CardPlace) => void;
}) {
	const { tool, mode, shapes, pick, at, making, looking } = state;
	const f = shapes[pick];
	const chip = (
		icon: IconName | null,
		label: string,
		run: () => void,
		{
			on,
			disabled,
			title,
			key,
		}: { on?: boolean; disabled?: boolean; title?: string; key?: ShapeKey } = {},
	) => (
		<button
			key={label}
			type="button"
			className={cx("shapes-chip", on && "on", !icon && "shapes-chip--word")}
			title={title ?? label}
			aria-label={label}
			aria-pressed={on}
			aria-keyshortcuts={key && keyFor(key)}
			disabled={making || disabled}
			onClick={run}
		>
			{icon ? <Icon name={icon} size={20} /> : <span>{label}</span>}
			{key && <KeyMark keys={keyFor(key)} />}
		</button>
	);
	const row = (label: string, of: ReactNode[]) => (
		<div className="shapes-row" role="toolbar" aria-label={label}>
			{of}
		</div>
	);
	if (looking) return null;
	if (tool === "rub")
		return row(
			"Rubbing out",
			(
				[
					[false, "Stroke", "What it is on goes. Twice on a line takes all of it"],
					[true, "Whole", "All of anything it touches goes"],
				] as const
			).map(([whole, label, title]) =>
				chip(null, label, () => session.setRubber({ whole }), {
					on: state.rubber.whole === whole,
					title,
				}),
			),
		);
	/** For a moment after a line was made clean: what else it may be. */
	const shapeRow = () => {
		if (!state.tidy) return null;
		const { name, also, closed, edit } = state.tidy;
		const even = chip(null, "Perfect", () => session.tidyTo(null), {
			title: withKey("Make it even", "Shift while it is held"),
		});
		if (edit) return row("The shape", [even, chip(null, "Done", () => session.tidyEdit(false))]);
		return row("The shape", [
			chip(null, name, () => undefined, { on: true, title: "What the line was made" }),
			...also.map((other) => chip(null, other, () => session.tidyTo(other))),
			even,
			closed &&
				chip(null, "Make rings", () => session.tidyRings(), {
					title: "Its outline as a stack of rings",
				}),
			chip(null, "Edit points", () => session.tidyEdit(true)),
			chip(null, "As drawn", () => session.tidyUndo(), { title: "The line as you drew it" }),
		]);
	};
	/** While the grid is out: the way it faces, how far off it is, and back to where a line would be by itself. */
	const gridRow = () => {
		if (!state.grid) return null;
		const { name, put, far, square } = state.grid;
		return row("The grid", [
			chip(null, name, () => session.turnGrid(), {
				on: put,
				title: hint("The next way it faces", SCULPT.pivot),
			}),
			<GridFar key="far" far={far} onFar={(to) => session.grid.setFar(to)} />,
			chip(null, square ? "Back" : "Square on", () => session.squareGrid(), {
				on: square,
				title: square ? "Where you were" : "Look square at it",
				key: "square",
			}),
			put &&
				chip(null, "Automatic", () => session.grid.free(), {
					title: "Wherever a line would be by itself",
				}),
		]);
	};
	/** For a moment after a line went over a post or a beam: how it goes by that. */
	const roundRow = () =>
		state.round &&
		row(
			"Round it",
			ROUND.map(([way, label, title]) =>
				chip(null, label, () => session.goRound(way), { on: state.round === way, title }),
			),
		);
	if (tool === "draw") {
		const [says, does, next] = FOLLOW[state.follow];
		// A brush for the air lies on nothing unless it is told to.
		const hangs = state.follow === "auto" && isLine(state.brush) && isForAir(state.brush);
		const label = hangs ? "Hangs" : says;
		const title = hangs ? "From what it begins on to what it ends on" : does;
		const ways = row("Drawing", [
			isLine(state.brush) && chip(null, label, () => session.setFollow(next), { title }),
			isLine(state.brush) &&
				chip("shapesLoop", "Loop", () => session.loop(!state.looping), {
					on: state.looping,
					title: "Tie a loop round what is tapped next",
					key: "loop",
				}),
			chip(null, "Grid", () => session.grid.set(!state.grid), {
				on: state.grid !== null,
				title: "The flat a line is drawn on. Hold G and scroll to move it",
				key: "grid",
			}),
			chip("shapesRings", "Rings", () => session.addRings(), {
				title: "Add rings, for a skirt, a vase or a dome",
			}),
			chip(null, "Pen", () => session.setOpen(state.open === "pen" ? null : "pen"), {
				on: state.open === "pen",
				title: "What of the pen is used, and how long to keep still for a clean shape",
			}),
		]);
		return (
			<>
				{ways}
				{gridRow()}
				{shapeRow() ?? roundRow()}
			</>
		);
	}
	const level = levelOf(at);
	const whole = level === "shape";
	const parts = f && f.type !== "blocks";
	const snaps = snap.moveOn || snap.rotateOn;
	const ring = f?.type === "rings" && !whole;
	return (
		<>
			{row(
				"How",
				MODES.map(([id, label, icon, title]) =>
					chip(icon, label, () => session.mode(id), { on: mode === id, title, key: id }),
				),
			)}
			{row("What is picked", [
				mode === "pivot" && f && chip(null, "Middle", () => session.setPivot("middle")),
				mode === "pivot" && f && whole && chip(null, "Foot", () => session.setPivot("foot")),
				parts &&
					chip(null, "Several", () => session.picks({ several: !state.several }), {
						on: state.several,
						title: withKey("Each tap adds, and a drag draws round several", "Shift"),
					}),
				!whole &&
					chip(null, "Soft", () => session.picks({ softly: !state.softly }), {
						on: state.softly,
						title: "What is near follows: drag the circle for how near",
					}),
				chip("vpSnap", "Snap", () => controller.setSnap({ moveOn: !snaps, rotateOn: !snaps }), {
					on: snaps,
					title: `Move snap ${snap.move}, Rotate snap ${snap.rotate}°`,
				}),
				chip(
					world ? "vpGlobe" : "instance",
					world ? "Global" : "Object",
					() => controller.setSpace(world ? "object" : "world"),
					{ title: hint(`${world ? "The world's" : "Its own"} axes`, VIEW.space) },
				),
				f &&
					chip(null, ring ? "Outline" : "Card", () => onCard({ ...card, open: !card.open }), {
						on: card.open,
						title: "Its numbers, and what can be done with it",
					}),
			])}
		</>
	);
}
