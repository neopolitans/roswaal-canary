/**
 * Shapes as a mode of its own: every panel and bar of the place put away and
 * the view edge to edge, with the tools by the hand that draws, the line's
 * size and Undo at the other's, and the way out at the top. What each does is
 * the session's (`session.ts`).
 *
 * The parts stand by themselves: the brushes (`BrushLibrary.tsx`), their
 * settings (`ShapesPanel.tsx`), the sliders (`SideSliders.tsx`). The rest of
 * the page is hidden and not taken down, by the mark this leaves on it
 * (shapes.css), so it is all as it was when the mode is left.
 */

import { type ReactNode, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { cx } from "../../../../app/cx.js";
import { GradientEditor } from "../../../../app/GradientEditor.jsx";
import { Icon, type IconName } from "../../../../app/icons.jsx";
import { useMedia } from "../../../../app/Popout.jsx";
import { SequencePopover } from "../../../../app/SequencePopover.jsx";
import { gradientCss } from "../../../../app/sequenceMath.js";
import type { ColorKeypoint } from "../../../../core/rbx/dom.js";
import { useViewport } from "../Viewport.jsx";
import type { ViewportController } from "../viewport/controller.js";
import { BrushLibrary } from "./BrushLibrary.jsx";
import type { Follow } from "./drawing.js";
import { areSharp, levelOf } from "./picking.js";
import { ShapesPanel } from "./ShapesPanel.jsx";
import { SideSliders } from "./SideSliders.jsx";
import type { ArrangeMode } from "./sculpture.js";
import { type Asking, SHAPES_MOST, type ShapesSession, type ShapesState } from "./session.js";
import { colourKeys, colourStops, withColours } from "./settings.js";

const PHONE = "(max-width: 699px), (max-height: 499px)";
const FINGER = "(hover: none) and (pointer: coarse)";

const MODES: readonly [ArrangeMode, string, IconName, string][] = [
	["move", "Move", "vpMove", "Drag an arrow, or the middle (2)"],
	["turn", "Rotate", "vpRotate", "Drag a ring (3)"],
	["size", "Scale", "vpScale", "Drag an end for one way, the middle for all (4)"],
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

const HAND = "roswaal.shapes.hand";
/** Which hand draws, kept in this browser: the tools are on its side. */
function useHand(): ["right" | "left", () => void] {
	const [hand, setHand] = useState<"right" | "left">(() => {
		try {
			return localStorage.getItem(HAND) === "left" ? "left" : "right";
		} catch {
			return "right";
		}
	});
	const swap = () => {
		const next = hand === "right" ? "left" : "right";
		setHand(next);
		try {
			localStorage.setItem(HAND, next);
		} catch {
			// Storage that refuses: it lasts as long as the page.
		}
	};
	return [hand, swap];
}

/** Marks the page for as long as this is on it: shapes.css puts the rest away. */
function useAlone(): void {
	useLayoutEffect(() => {
		const { dataset } = document.documentElement;
		dataset.shapes = "";
		return () => {
			delete dataset.shapes;
		};
	}, []);
}

/** What the tool in hand does, in a line. */
function hintOf(state: ShapesState, finger: boolean): string {
	const { tool, looping, penSeen, mode, shapes, pick, fingersDraw } = state;
	if (tool === "rub") return "Rub over a line to take it away.";
	if (tool === "draw") {
		if (looping) return "Tap anything to tie a loop round it at that height.";
		if (penSeen && !fingersDraw)
			return finger
				? "The pen draws. One finger turns the view, two move it."
				: "Pen button turns the view, with Shift moves it.";
		return finger
			? "One finger draws. Two move the view, a tap of two undoes."
			: "Space turns the view, Shift moves it.";
	}
	const f = shapes[pick];
	if (!f) return shapes.length ? "Tap a shape." : "Draw a line or add rings first.";
	if (state.several) return "Tap to add, or draw round the ones you want.";
	const does = {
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
	const [hand, swap] = useHand();
	const colour = useRef<HTMLButtonElement>(null);
	useAlone();
	const { tool, making, pick, bare, open } = state;
	// A model file by itself is on a grid, and none of it is hidden.
	const only = isolated !== null && !isolated.file;
	const styled = session.styled();
	const over = state.count > SHAPES_MOST;

	if (bare)
		return (
			<div className={cx("shapes-mode shapes-mode--bare", `shapes-mode--${hand}`)}>
				<button
					type="button"
					className="shapes-show"
					title="Show the tools (H)"
					aria-label="Show the tools"
					onClick={() => session.setBare(false)}
				>
					<Icon name="collapseContent" size={20} />
				</button>
			</div>
		);

	const toolButton = (
		icon: IconName,
		label: string,
		title: string,
		on: boolean,
		run: () => void,
	) => (
		<button
			key={label}
			type="button"
			className={cx("shapes-tool", on && "on")}
			title={title}
			aria-label={label}
			aria-pressed={on}
			disabled={making}
			onClick={run}
		>
			<Icon name={icon} size={24} />
			<span>{label}</span>
		</button>
	);
	const use = (to: "draw" | "edit" | "rub") => () => session.tool(to);
	return (
		<div
			className={cx(
				"shapes-mode",
				`shapes-mode--${hand}`,
				phone && "shapes-mode--phone",
				finger && "shapes-mode--finger",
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
								? "Make them parts of the place (Enter)"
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
					title="Leave without making. The shapes are kept (Esc)"
					aria-label="Leave"
					disabled={making}
					onClick={() => session.close()}
				>
					<Icon name="close" size={20} />
				</button>
				<button
					type="button"
					className={cx("shapes-round", only && "on")}
					title={only ? "Show all of it again (/)" : "Show only the shapes, on a grid (/)"}
					aria-label="Isolate"
					aria-pressed={only}
					disabled={making}
					onClick={() => controller.act("isolate")}
				>
					<Icon name="isolate" size={20} />
				</button>
				{state.count > 0 && (
					<span className={cx("shapes-count", over && "over")} role="status">
						{state.count.toLocaleString("en-GB")}
						{over && ` of ${SHAPES_MOST.toLocaleString("en-GB")}`} pieces
					</span>
				)}
			</div>

			<div className="shapes-hand">
				<div className="shapes-tools" role="toolbar" aria-label="Tools">
					{toolButton("shapesDraw", "Draw", "Draw lines (1)", tool === "draw", use("draw"))}
					{toolButton(
						"vpSelect",
						"Edit",
						"Move, rotate and scale what is picked (2, 3, 4)",
						tool === "edit",
						use("edit"),
					)}
					{toolButton(
						"shapesRub",
						"Rub out",
						"Take away parts of a line (R)",
						tool === "rub",
						use("rub"),
					)}
					{toolButton(
						"shapesBrush",
						"Brush",
						open === "brushes" ? "This brush's settings (B)" : "Brushes (B)",
						open === "brushes" || open === "studio",
						() => session.openNext("brushes"),
					)}
					<button
						ref={colour}
						type="button"
						className={cx("shapes-tool", open === "colour" && "on")}
						title="Colours (C)"
						aria-label="Colours"
						aria-haspopup="dialog"
						aria-expanded={open === "colour"}
						disabled={making || !styled}
						onClick={() => session.openNext("colour")}
					>
						<i
							className="shapes-dye"
							style={styled ? { backgroundImage: gradientCss(colourKeys(styled)) } : undefined}
						/>
						<span>Colours</span>
					</button>
				</div>
				<ToolRow
					controller={controller}
					session={session}
					state={state}
					snap={snap}
					world={space === "world"}
				/>
				{(open === "brushes" || open === "studio") && (
					<div className="shapes-drawer">
						{open === "brushes" ? (
							<BrushLibrary brush={state.brush} onPick={(brush) => session.brush(brush)} />
						) : (
							<ShapesPanel session={session} state={state} />
						)}
						<button
							type="button"
							className="tb"
							onClick={() => session.setOpen(open === "brushes" ? "studio" : "brushes")}
						>
							{open === "brushes" ? "Settings" : "Brushes"}
						</button>
					</div>
				)}
			</div>

			<SideSliders session={session} state={state} />
			{state.asking && <Changed asking={state.asking} answer={session.answer} />}

			<div className="shapes-foot">
				<button
					type="button"
					className="shapes-small"
					title="Hide everything but the drawing (H)"
					aria-label="Hide the tools"
					onClick={() => session.setBare(true)}
				>
					<Icon name="expandContent" size={18} />
				</button>
				<button
					type="button"
					className="shapes-small"
					title="The tools on the other side"
					aria-label="Swap sides"
					onClick={swap}
				>
					<Icon name="vpBothSides" size={18} />
				</button>
				<span className={cx("shapes-hint", state.said && "said")} role="status">
					{state.said ?? hintOf(state, finger)}
				</span>
			</div>

			{open === "colour" && styled && (
				<SequencePopover
					title="Colours"
					anchor={colour.current}
					onClose={() => session.setOpen(null)}
				>
					<GradientEditor
						key={pick}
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
				</SequencePopover>
			)}
		</div>
	);
}

/** One made before was changed by hand since: what making it again would lose, and what else can be done. */
function Changed({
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
}: {
	controller: ViewportController;
	session: ShapesSession;
	state: ShapesState;
	snap: { move: number; moveOn: boolean; rotate: number; rotateOn: boolean };
	world: boolean;
}) {
	const { tool, mode, shapes, pick, at, making } = state;
	const f = shapes[pick];
	const chip = (
		icon: IconName | null,
		label: string,
		run: () => void,
		{ on, disabled, title }: { on?: boolean; disabled?: boolean; title?: string } = {},
	) => (
		<button
			key={label}
			type="button"
			className={cx("shapes-chip", on && "on", !icon && "shapes-chip--word")}
			title={title ?? label}
			aria-label={label}
			aria-pressed={on}
			disabled={making || disabled}
			onClick={run}
		>
			{icon ? <Icon name={icon} size={20} /> : <span>{label}</span>}
		</button>
	);
	const row = (label: string, of: ReactNode[]) => (
		<div className="shapes-row" role="toolbar" aria-label={label}>
			{of}
		</div>
	);
	if (tool === "rub") return null;
	if (tool === "draw") {
		const [label, title, next] = FOLLOW[state.follow];
		return row("Drawing", [
			chip(null, label, () => session.setFollow(next), { title }),
			chip("shapesLoop", "Loop", () => session.loop(!state.looping), {
				on: state.looping,
				title: "Tie a loop round what is tapped next (L)",
			}),
			chip("shapesRings", "Rings", () => session.addRings(), {
				title: "Add rings, for a skirt, a vase or a dome",
			}),
		]);
	}
	const level = levelOf(at);
	const whole = level === "shape";
	const parts = f && f.type !== "blocks";
	const snaps = snap.moveOn || snap.rotateOn;
	const sharp = !!f && areSharp(f, at);
	return (
		<>
			{row("How", [
				...MODES.map(([id, label, icon, title]) =>
					chip(icon, label, () => session.mode(id), { on: mode === id, title }),
				),
				chip("vpSnap", "Snap", () => controller.setSnap({ moveOn: !snaps, rotateOn: !snaps }), {
					on: snaps,
					title: `Move snap ${snap.move}, Rotate snap ${snap.rotate}°`,
				}),
				chip(world ? "vpGlobe" : "instance", world ? "Global" : "Object", () =>
					controller.setSpace(world ? "object" : "world"),
				),
			])}
			{f &&
				row("What is picked", [
					mode === "pivot" && chip(null, "Middle", () => session.setPivot("middle")),
					mode === "pivot" && whole && chip(null, "Foot", () => session.setPivot("foot")),
					parts &&
						chip(null, "Several", () => session.picks({ several: !state.several }), {
							on: state.several,
							title: "Each tap adds, and a drag draws round several (Shift)",
						}),
					!whole &&
						chip(null, "Soft", () => session.picks({ softly: !state.softly }), {
							on: state.softly,
							title: "What is near follows: drag the circle for how near",
						}),
					!whole &&
						chip(
							null,
							sharp ? "Smooth" : f.type === "rings" && level === "part" ? "Crease" : "Sharp",
							() => session.sharp(),
						),
					f.type === "path" &&
						chip(null, f.closed ? "Open" : "Join", () => session.closed(!f.closed), {
							disabled: f.pts.length < 3,
							title: f.closed ? "Open the loop" : "Join its end to its start",
						}),
					f.type === "rings" && level !== "dot" && chip(null, "Add ring", () => session.addRing()),
					whole &&
						chip("duplicate", "Duplicate", () => session.duplicate(), {
							title: "Duplicate (Ctrl+D)",
						}),
					whole &&
						chip("vpBothSides", "Mirror", () => session.mirror(), {
							title: "Add its mirror image",
						}),
					chip("remove", "Delete", () => session.remove(), {
						title: "Delete what is picked (Del)",
					}),
				])}
		</>
	);
}
