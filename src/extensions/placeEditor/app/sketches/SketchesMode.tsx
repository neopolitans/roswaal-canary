/**
 * Sketching as a mode of its own, as Shapes is one: every panel of the place
 * put away and the view edge to edge, the tools by the hand that draws, the
 * line's size and Undo at the other's, and the way out at the top. What each
 * does is the session's (`session.ts`).
 */

import { type ReactNode, useRef, useState, useSyncExternalStore } from "react";
import { hint } from "../../../../app/actions/keys.js";
import { SKETCH } from "../../../../app/actions/sculpt.js";
import { ColourPicker } from "../../../../app/ColourPicker.jsx";
import { hexOfRgb, rgbOfHexText } from "../../../../app/colourMath.js";
import { cx } from "../../../../app/cx.js";
import { Icon, type IconName } from "../../../../app/icons.jsx";
import { useMedia } from "../../../../app/Popout.jsx";
import { FINGER, KeyMark, PHONE, useAlone } from "../shapes/alone.jsx";
import { GridFar } from "../shapes/GridFar.jsx";
import { useHand } from "../shapes/modeForm.js";
import { RUBBERS } from "../shapes/rubHand.js";
import { PenSettings } from "../shapes/ShapesPanel.jsx";
import { SizeSlider } from "../shapes/SideSliders.jsx";
import { type SketchKey, sketchKeyFor } from "./gestures.js";
import { Layers } from "./Layers.jsx";
import { PAPER_WAYS } from "./papers.js";
import { COLOURS, type SketchOpen, type SketchSession, type SketchState } from "./session.js";
import { SIZES, type SketchTool, STRENGTHS } from "./tools.js";

/** What the hand can do now, in a line. */
function hintOf(state: SketchState, finger: boolean): string {
	const { placing, looking, hidden, on, pages, penSeen, fingersDraw } = state;
	if (placing) return "Tap a wall, a floor or a part to put a paper on it.";
	if (looking)
		return finger ? "Drag to turn the view. Two fingers move it." : "Drag to turn the view.";
	if (hidden) return "The sketches are hidden. Draw to show them.";
	if (state.tool === "rub")
		return state.rubber.whole
			? "Touch a line to take it away."
			: "Rub over a line. Tap it twice to take all of it.";
	if (state.teach && on !== "note") return "Keep still at the end of a line to make it clean.";
	if (on === "paper" && !pages.some(({ paper, hidden: away }) => paper && !away))
		return "Draw, and a paper is put in front of you.";
	const where = {
		air: "Draw anywhere, or from a corner. ",
		note: "Write anywhere. It faces you. ",
		paper: "Draw on the paper. ",
		surface: "Draw on what is here. ",
	}[on];
	if (penSeen && !fingersDraw)
		return (
			where +
			(finger
				? "One finger turns the view, two move it."
				: "Pen button turns the view, with Shift moves it, with Ctrl zooms.")
		);
	return (
		where +
		(finger
			? "Two fingers move the view, a tap of two undoes."
			: "Space turns the view, Shift moves it, Ctrl zooms.")
	);
}

/** The tools, each with its key's name in the table and its icon. */
export const TOOLS: readonly (readonly [SketchTool, IconName, string, string])[] = [
	["pencil", "shapesDraw", "Pencil", "Draw"],
	["ink", "sketchInk", "Ink", "A smooth line, thin to thick"],
	["highlight", "sketchHighlight", "Highlight", "Mark what is there"],
	["wash", "sketchWash", "Wash", "A soft, wide shade"],
	["rub", "shapesRub", "Rub out", "Take away what is on this layer"],
];

export const SHEETS: Record<Exclude<SketchOpen, "colour" | null>, string> = {
	papers: "Papers",
	layers: "Layers",
	pen: "Pen",
};

export function SketchesMode({ session }: { session: SketchSession }) {
	const state = useSyncExternalStore(session.subscribe, session.getState);
	const phone = useMedia(PHONE);
	const finger = useMedia(FINGER);
	const [hand, setHand] = useHand();
	const swap = () => setHand(hand === "right" ? "left" : "right");
	useAlone();
	const { open, looking, hidden, on, pencil } = state;
	const dye = useRef<HTMLElement>(null);
	const keyed = !finger || state.penSeen || state.keys;

	if (state.bare)
		return (
			<div className={cx("shapes-mode shapes-mode--bare", `shapes-mode--${hand}`)}>
				<button
					type="button"
					className="shapes-show"
					title={hint("Show the tools", SKETCH.bare)}
					aria-label="Show the tools"
					onClick={() => session.setBare(false)}
				>
					<Icon name="collapseContent" size={20} />
				</button>
			</div>
		);

	const round = (icon: IconName, label: string, title: string, run: () => void, down?: boolean) => (
		<button
			type="button"
			className={cx("shapes-round", down && "on")}
			title={title}
			aria-label={label}
			aria-pressed={down}
			onClick={run}
		>
			<Icon name={icon} size={20} />
		</button>
	);
	const drawer = (which: NonNullable<SketchOpen>) => () =>
		session.setOpen(open === which ? null : which);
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
					title={hint("Back to the place. The sketches stay", SKETCH.done)}
					onClick={() => session.close()}
				>
					<Icon name="check" size={20} />
					<span>Done</span>
				</button>
				{round(
					hidden ? "eyeOff" : "eye",
					hidden ? "Show the sketches" : "Hide the sketches",
					hint(`${hidden ? "Show" : "Hide"} the sketches`, SKETCH.hidden),
					() => session.hide(!hidden),
				)}
				{round(
					"expandContent",
					"Hide the tools",
					hint("Hide everything but the drawing", SKETCH.bare),
					() => session.setBare(true),
				)}
				{round("vpBothSides", "Swap sides", "The tools on the other side", swap)}
			</div>

			<div className={cx("shapes-hand", open && open !== "colour" && "shapes-hand--open")}>
				<div className="shapes-tools" role="toolbar" aria-label="Tools">
					{TOOLS.map(([tool, icon, label, title]) => (
						<Tool
							key={tool}
							keys={tool}
							label={label}
							title={title}
							on={state.tool === tool && !looking && !state.placing}
							run={() => session.take(tool)}
						>
							<Icon name={icon} size={24} />
						</Tool>
					))}
					<Tool
						keys="colour"
						label="Colour"
						title="What it draws in"
						on={open === "colour"}
						run={drawer("colour")}
					>
						<i ref={dye} className="shapes-dye" style={{ background: pencil.colour }} />
					</Tool>
				</div>
				<ToolRow
					session={session}
					state={state}
					onPapers={drawer("papers")}
					onPen={drawer("pen")}
					onLayers={drawer("layers")}
				/>
				{open === "colour" && (
					<PencilColour
						session={session}
						colour={pencil.colour}
						anchor={dye.current?.closest("button") ?? null}
					/>
				)}
				{open && open !== "colour" && (
					<section className="shapes-drawer" aria-label={SHEETS[open]}>
						<header>
							<b>{SHEETS[open]}</b>
							<button type="button" className="tb" onClick={() => session.setOpen(null)}>
								Done
							</button>
						</header>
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
					</section>
				)}
			</div>

			<div className="shapes-side" role="group" aria-label="The size in hand, and undo">
				{state.tool === "rub" ? (
					<SizeSlider
						label="Size"
						value={state.rubber.size}
						range={RUBBERS}
						unit=" pixels"
						disabled={false}
						onChange={(size) => session.setRubber({ size })}
						onEnd={() => undefined}
					/>
				) : (
					<>
						<SizeSlider
							label="Size"
							value={pencil.size}
							range={SIZES}
							unit=" pixels"
							disabled={false}
							onChange={(size) => session.setPencil({ size })}
							onEnd={() => session.settle()}
						/>
						<SizeSlider
							label="Strength"
							value={pencil.strong}
							range={STRENGTHS}
							shown={(v) => `${Math.round(v * 100)}%`}
							unit=""
							disabled={false}
							onChange={(strong) => session.setPencil({ strong })}
							onEnd={() => session.settle()}
						/>
					</>
				)}
				{(
					[
						["undo", "Undo", "Undo (Ctrl+Z, or two fingers)", state.canUndo],
						["redo", "Redo", "Redo (Ctrl+Y, or three fingers)", state.canRedo],
					] as const
				).map(([which, label, title, can]) => (
					<button
						key={which}
						type="button"
						className="shapes-step"
						title={title}
						aria-label={label}
						disabled={!can}
						onClick={() => session.step(which)}
					>
						<Icon name={which} size={24} />
					</button>
				))}
				<button
					type="button"
					className={cx("shapes-step", looking && "on")}
					title={hint("Every drag turns the view, until pressed again", SKETCH.look)}
					aria-label="View"
					aria-pressed={looking}
					onClick={() => session.look(!looking)}
				>
					<Icon name="instance" size={24} />
					<KeyMark keys={sketchKeyFor("look")} />
				</button>
			</div>

			<span
				className={cx("shapes-hint", (state.said || state.problem) && "said")}
				role="status"
				key={on}
			>
				{state.said ?? state.problem ?? hintOf(state, finger)}
			</span>
		</div>
	);
}

function Tool({
	keys,
	label,
	title,
	on,
	run,
	children,
}: {
	keys: SketchKey;
	label: string;
	title: string;
	on: boolean;
	run: () => void;
	children: ReactNode;
}) {
	return (
		<button
			type="button"
			className={cx("shapes-tool", on && "on")}
			title={title}
			aria-label={label}
			aria-pressed={on}
			aria-keyshortcuts={sketchKeyFor(keys)}
			onClick={run}
		>
			{children}
			<span>{label}</span>
			<KeyMark keys={sketchKeyFor(keys)} />
		</button>
	);
}

/** Under the tools: what it is drawn on, and what there is to do with that; or, for a moment after a line was made clean, what else it may be. */
function ToolRow({
	session,
	state,
	onPapers,
	onPen,
	onLayers,
}: {
	session: SketchSession;
	state: SketchState;
	onPapers: () => void;
	onPen: () => void;
	onLayers: () => void;
}) {
	const chip = (
		label: string,
		title: string,
		run: () => void,
		{ on, keys }: { on?: boolean; keys?: SketchKey } = {},
	) => (
		<button
			key={label}
			type="button"
			className={cx("shapes-chip shapes-chip--word", on && "on")}
			title={title}
			aria-pressed={on}
			aria-keyshortcuts={keys && sketchKeyFor(keys)}
			onClick={run}
		>
			<span>{label}</span>
			{keys && <KeyMark keys={sketchKeyFor(keys)} />}
		</button>
	);
	const { tidy, on, open, flat } = state;
	return (
		<>
			<div className="shapes-row" role="toolbar" aria-label="What it is drawn on">
				{chip(
					"3D",
					hint("Draw in the air, on walls and from corner to corner", SKETCH.on),
					() => session.drawOn("air"),
					{
						on: on === "air",
					},
				)}
				{chip(
					"Note",
					hint("Write: it faces you, and is always seen", SKETCH.on),
					() => session.drawOn("note"),
					{
						on: on === "note",
					},
				)}
				{chip("Paper", hint("Draw on a paper", SKETCH.on), () => session.drawOn("paper"), {
					on: on === "paper",
				})}
				{chip("Surface", hint("Draw on what is here", SKETCH.on), () => session.drawOn("surface"), {
					on: on === "surface",
				})}
				{chip("Layers", "Its layers, and how far the scene fades", onLayers, {
					on: open === "layers",
				})}
				{chip("Pen", "What of the pen is used, and how long to keep still", onPen, {
					on: open === "pen",
				})}
			</div>
			{state.tool === "rub" && (
				<div className="shapes-row" role="toolbar" aria-label="Rubbing out">
					{chip(
						"Stroke",
						"What it is on goes. Twice on a line takes all of it",
						() => session.setRubber({ whole: false }),
						{ on: !state.rubber.whole },
					)}
					{chip(
						"Whole",
						"All of any line it touches goes",
						() => session.setRubber({ whole: true }),
						{ on: state.rubber.whole },
					)}
				</div>
			)}
			{tidy && (
				<div className="shapes-row" role="toolbar" aria-label="The shape">
					{chip(tidy.name, "What the line was made", () => undefined, { on: true })}
					{tidy.also.map((other) => chip(other, `Make it that`, () => session.tidyTo(other)))}
					{chip("Perfect", "Make it even (Shift while it is held)", () => session.tidyTo(null))}
					{chip("As drawn", "The line as you drew it", () => session.tidyUndo())}
				</div>
			)}
			{!tidy && on === "air" && flat && state.tool !== "rub" && (
				<div className="shapes-row" role="toolbar" aria-label="The plane">
					{chip(flat.name, "The next plane to draw on", () => session.turnFlat(), {
						on: flat.chosen,
						keys: "flat",
					})}
					<GridFar far={flat.far} onFar={(to) => session.setFar(to)} />
					{flat.moves &&
						chip("Move last line", "Put the last line on this plane", () => session.moveLast())}
					{flat.chosen &&
						chip("Automatic", "Find the plane by what you draw", () => session.freeFlat())}
					{chip(
						state.square ? "Back" : "Square on",
						state.square ? "Where you were" : "Look square at the plane",
						() => session.lookSquare(),
						{ on: state.square, keys: "square" },
					)}
				</div>
			)}
			{on === "note" && state.tool !== "rub" && (
				<div className="shapes-row" role="toolbar" aria-label="Notes">
					{chip("New note", "What you write next is by itself", () => session.turnFlat(), {
						keys: "flat",
					})}
				</div>
			)}
			{!tidy && on === "paper" && (
				<div className="shapes-row" role="toolbar" aria-label="Papers">
					{chip("Papers", "Add a paper, or take one", onPapers, { on: open === "papers" })}
					{chip(
						state.square ? "Back" : "Square on",
						state.square ? "Where you were" : "Look square at the paper",
						() => session.lookSquare(),
						{ on: state.square, keys: "square" },
					)}
				</div>
			)}
		</>
	);
}

export function Papers({ session, state }: { session: SketchSession; state: SketchState }) {
	const papers = state.pages.filter(({ paper }) => paper);
	return (
		<div className="sketch-papers">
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
