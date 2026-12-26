/**
 * The bar while shapes are drawn: the tools, what the one in hand can do to
 * the shape picked in the row above them, Undo, Redo and Make, and the
 * settings of the shape in a panel at the side. What each does is the
 * session's: `session.ts`.
 */

import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { cx } from "../../../../app/cx.js";
import { Icon, type IconName } from "../../../../app/icons.jsx";
import { useMedia } from "../../../../app/Popout.jsx";
import { Tile, useKeyboardOver, useViewport } from "../Viewport.jsx";
import type { ViewportController } from "../viewport/controller.js";
import { ShapesPanel } from "./ShapesPanel.jsx";
import type { ArrangeMode, SculptTool } from "./sculpture.js";
import { SHAPES_MOST, type ShapesSession, type ShapesState } from "./session.js";

/** As the bar's own: too narrow for words beside the icons, and a phone. */
const SMALL = "(max-width: 979px)";
const PHONE = "(max-width: 699px)";
const FINGER = "(hover: none) and (pointer: coarse)";

const TOOLS: readonly [SculptTool, string, IconName, string][] = [
	["draw", "Draw", "shapesDraw", "Draw lines (1)"],
	["shape", "Shape", "shapesShape", "Drag the points of a path, or rings (2)"],
	["arrange", "Arrange", "vpMove", "Move, rotate and scale (3)"],
	["look", "Look", "shapesLook", "Turn the view (4)"],
];
const MODES: readonly [ArrangeMode, string, IconName][] = [
	["move", "Move", "vpMove"],
	["turn", "Rotate", "vpRotate"],
	["size", "Scale", "vpScale"],
	["pivot", "Pivot", "vpPivot"],
];

interface ShapesProps {
	controller: ViewportController;
	session: ShapesSession;
}

/** What the tool in hand does, in a line. */
function hintOf(state: ShapesState, finger: boolean): string {
	const { tool, looping, penSeen, mode, shapes, pick, fingersDraw } = state;
	const f = shapes[pick];
	if (tool === "draw") {
		if (looping) return "Tap anything to tie a loop round it at that height.";
		if (penSeen && !fingersDraw)
			return finger
				? "The pen draws. One finger turns the view, two move it."
				: "The pen draws. Its side button or Space turns the view.";
		return finger
			? "Draw a line, on anything or in the air. Two fingers move the view."
			: "Draw a line, on anything or in the air. Right-drag turns the view.";
	}
	if (tool === "look") return finger ? "Drag to turn the view." : "Drag to turn. Shift moves.";
	if (!f) return "Draw a line or add rings first.";
	if (tool === "arrange")
		return {
			move: "Drag an arrow, or the middle.",
			turn: "Drag a ring.",
			size: "Drag an end for one way, the middle for all.",
			pivot: "Drag the pivot. Turning and scaling go round it.",
		}[mode];
	if (f.type === "blocks") return "Tap a path or rings.";
	return f.type === "rings"
		? "Drag a square to move a ring, a dot to widen it."
		: "Drag the points. Tap the line to add one.";
}

/** The dock's buttons, whichever way they are laid out. */
function useShapes({ controller, session }: ShapesProps) {
	const { snap, isolated } = useViewport(controller);
	const state = useSyncExternalStore(session.subscribe, session.getState);
	const { tool, making, shapes, pick, mode } = state;
	const f = shapes[pick];
	const chip = (
		icon: IconName | null,
		label: string,
		run: () => void,
		{
			on,
			disabled,
			title,
			named = true,
		}: { on?: boolean; disabled?: boolean; title?: string; named?: boolean } = {},
	) => (
		<button
			key={label}
			type="button"
			className={cx("vp-chip", on && "on")}
			title={title ?? label}
			aria-label={label}
			aria-pressed={on}
			disabled={making || disabled}
			onClick={run}
		>
			{icon && <Icon name={icon} size={18} />}
			{(named || !icon) && <span>{label}</span>}
		</button>
	);
	const snaps = snap.moveOn || snap.rotateOn;
	const snapChip = chip(
		"vpSnap",
		"Snap",
		() => controller.setSnap({ moveOn: !snaps, rotateOn: !snaps }),
		{ on: snaps, title: `Move snap ${snap.move}, Rotate snap ${snap.rotate}°`, named: false },
	);
	/** What the tool in hand can do to what is picked. */
	const row = (small: boolean): ReactNode[] => {
		if (tool === "draw")
			return [
				chip("shapesLoop", "Loop", () => session.loop(!state.looping), {
					on: state.looping,
					title: "Tie a loop round what is tapped next (L)",
				}),
				chip("shapesRings", "Rings", () => session.addRings(), {
					title: "Add rings, for a skirt, a vase or a dome",
				}),
			];
		if (tool === "arrange" && f)
			return [
				...MODES.map(([id, label, icon]) =>
					chip(icon, label, () => session.mode(id), { on: mode === id, named: !small }),
				),
				snapChip,
				chip("duplicate", "Duplicate", () => session.duplicate(), {
					title: "Duplicate (Ctrl+D)",
					named: false,
				}),
				chip("vpBothSides", "Mirror", () => session.mirror(), {
					title: "Add its mirror image",
					named: false,
				}),
			];
		return [];
	};
	return {
		state,
		f,
		chip,
		row,
		making,
		isolate: {
			on: isolated !== null,
			title: isolated ? "The whole place again (/)" : "Show only the shapes, on a grid (/)",
			flip: () => controller.act("isolate"),
		},
		make: {
			disabled: making || state.count === 0 || state.count > SHAPES_MOST,
			label: making ? "Making…" : "Make",
			title:
				state.count > SHAPES_MOST
					? `${SHAPES_MOST.toLocaleString("en-GB")} pieces is the most`
					: "Make them parts of the place (Enter)",
		},
	};
}

export function ShapesDock(props: ShapesProps) {
	const { session } = props;
	const { state, f, chip, row, making, isolate, make } = useShapes(props);
	const small = useMedia(SMALL);
	const phone = useMedia(PHONE);
	const finger = useMedia(FINGER);
	const [panel, setPanel] = useState(!small);
	useEffect(() => setPanel(!small), [small]);
	const dock = useRef<HTMLDivElement>(null);
	const keyboard = useKeyboardOver(dock);
	const tools = TOOLS.map(([id, label, icon, title]) => (
		<Tile
			key={id}
			icon={icon}
			label={label}
			title={title}
			on={state.tool === id}
			disabled={making}
			onClick={() => session.tool(id)}
			role="radio"
			aria-checked={state.tool === id}
		/>
	));
	return (
		<>
			<ShapesSaid state={state} finger={finger} quiet={phone && panel} />
			{panel && (
				<ShapesPanel
					session={session}
					state={state}
					className={cx(small && "shapes-panel--sheet", finger && "shapes-panel--finger")}
					onClose={() => setPanel(false)}
				/>
			)}
			<div
				className={cx("vp-dock vp-dock--next shapes", finger && "vp-dock--finger")}
				ref={dock}
				style={
					keyboard > 0 ? ({ "--vp-keyboard": `${keyboard}px` } as React.CSSProperties) : undefined
				}
			>
				<div className="vp-row" role="toolbar" aria-label="What the tool can do">
					{row(small)}
					{chip("vpProperties", "Settings", () => setPanel(!panel), {
						on: panel,
						named: !small,
						title: "The shape's settings",
					})}
					{f &&
						chip("remove", "Delete", () => session.remove(), {
							title: "Delete the shape (Del)",
							named: false,
						})}
					{chip("isolate", "Isolate", isolate.flip, {
						on: isolate.on,
						title: isolate.title,
						named: false,
					})}
					{chip("close", "Close", () => session.close(), {
						title: "Close. The shapes are kept (Esc)",
						named: false,
					})}
				</div>
				<div
					className="side-strip tool-group vp-bar vp-bar--next"
					role="toolbar"
					aria-label="Shapes"
				>
					<span className="vp-group" role="radiogroup" aria-label="Tool">
						{tools}
					</span>
					<span className="vp-group">
						<Tile
							icon="undo"
							label="Undo"
							title="Undo (Ctrl+Z)"
							disabled={making || !state.canUndo}
							onClick={() => session.step("undo")}
						/>
						<Tile
							icon="redo"
							label="Redo"
							title="Redo (Ctrl+Y)"
							disabled={making || !state.canRedo}
							onClick={() => session.step("redo")}
						/>
					</span>
					<button
						type="button"
						className="tiled-make shapes-make"
						title={make.title}
						disabled={make.disabled}
						onClick={() => void session.make()}
					>
						<Icon name="check" size={18} />
						<span>{make.label}</span>
					</button>
				</div>
			</div>
		</>
	);
}

/** What the tool does, and the pieces it has come to: at the top, clear of the bar and the sticks. */
function ShapesSaid({
	state,
	finger,
	quiet,
}: {
	state: ShapesState;
	finger: boolean;
	quiet: boolean;
}) {
	const { count, said } = state;
	const over = count > SHAPES_MOST;
	if (quiet && !said && !over) return null;
	return (
		<div className="tiled-said shapes-said" role="status">
			<span>
				{count > 0 && (
					<b className={cx(over && "tiled-warning")}>
						{count.toLocaleString("en-GB")} pieces
						{over && `, ${SHAPES_MOST.toLocaleString("en-GB")} is the most`}
						{" · "}
					</b>
				)}
				{said ?? hintOf(state, finger)}
			</span>
		</div>
	);
}
